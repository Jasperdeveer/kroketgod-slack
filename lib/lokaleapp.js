// ── LokaleApp: de Bolt-App van stand 'app' ────────────────────────────────────
// Dezelfde registratie-API als @slack/bolt's App, zodat index.js zijn handlers ongewijzigd registreert,
// maar zonder Slack: geen Socket Mode, geen tokens. `client` is de eigen client (lib/eigenclient.js).
// Wat hier binnenkomt:
//   - HTTP op `port` voor de customRoutes (het dashboard en /health), zoals Bolt's receiver;
//   - gebeurtenissen via gebeurtenis(naam, event): een lid dat in de app iets plaatst of reageert.
// Knoppen, vensters en /kroketgod komen via het register (lib/appregister.js) van de app-server.
// Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §4.

'use strict';

const http = require('node:http');
const { draaiKeten, past } = require('./appregister.js');

// Zoals Bolt's ignoreSelf: deze gebeurtenissen van de bot zelf tellen wel.
const OOK_VAN_DE_BOT = ['member_joined_channel', 'member_left_channel'];

const antwoord = (res, status) => { res.writeHead(status, {}); res.end(); };

class LokaleApp {
  // host: standaard alle adressen, zoals Bolt (in de container); de tests binden 127.0.0.1.
  constructor({ client, port = 3001, host, customRoutes = [], botUserId = () => null } = {}) {
    this.client = client;
    this._poort = port;
    this._host = host;
    this._botUserId = botUserId;
    this._routes = new Map(); // pad → { METHODE: handler }
    for (const r of customRoutes) {
      const methodes = Array.isArray(r.method) ? r.method : [r.method];
      const perMethode = this._routes.get(r.path) || {};
      for (const m of methodes) perMethode[String(m).toUpperCase()] = r.handler;
      this._routes.set(r.path, perMethode);
    }
    this._gebeurtenissen = []; // { naam, listeners }
    this._middleware = [];
    this._foutHandlers = [];
    this._server = null;
  }

  // Knoppen, vensters en commando's komen nooit hier binnen: de app-server vindt ze via het register,
  // dat deze methodes spiegelt (appRegister.spiegel(app) in index.js). Snelkoppelingen en externe
  // keuzelijsten bestaan zonder Slack niet.
  action() {}
  view() {}
  command() {}
  shortcut() {}
  options() {}
  event(naam, ...listeners) { this._gebeurtenissen.push({ naam, listeners }); }
  use(middleware) { this._middleware.push(middleware); }
  error(handler) { this._foutHandlers.push(handler); }

  // Zoals Bolt: app.message([patroon,] ...listeners) is een 'message'-luisteraar; een string moet in de
  // tekst staan, een RegExp moet passen.
  message(...args) {
    const patroon = typeof args[0] === 'string' || args[0] instanceof RegExp ? args.shift() : null;
    const filter = async ({ event, next }) => {
      const tekst = typeof event?.text === 'string' ? event.text : '';
      if (typeof patroon === 'string' ? tekst.includes(patroon) : patroon.test(tekst)) await next();
    };
    this.event('message', ...(patroon === null ? [] : [filter]), ...args);
  }

  // Start de HTTP-server voor de customRoutes; geeft de server terug. Een bezette poort laat start() falen, zoals bij Bolt.
  async start() {
    if (this._server) return this._server;
    const server = http.createServer((req, res) => this._route(req, res));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(this._poort, this._host, () => { server.off('error', reject); resolve(); });
    });
    server.on('error', (err) => console.error('⚠️ LokaleApp-server:', err.message));
    this._server = server;
    return server;
  }

  async stop() {
    const server = this._server;
    if (!server) return;
    this._server = null;
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  // Exact pad (de query telt niet) en methode, anders 404. Een verzoekdoel dat geen URL is, geeft 400; een
  // route die gooit, 500. Niets hierin mag gooien buiten de belofteketen: een uncaughtException stopt de bot.
  _route(req, res) {
    let pad;
    Promise.resolve().then(() => {
      try { pad = new URL(req.url, 'http://lokaal').pathname; }
      catch { return antwoord(res, 400); }
      const handler = this._routes.get(pad)?.[String(req.method).toUpperCase()];
      if (!handler) return antwoord(res, 404);
      req.params = {};
      return handler(req, res);
    }).catch((err) => {
      console.error(`⚠️ LokaleApp: route ${req.method} ${pad} faalde:`, err?.stack || err);
      if (res.headersSent) res.destroy();
      else antwoord(res, 500);
    });
  }

  // Een gebeurtenis zoals Slack hem zou sturen. Eerst de globale middleware (één keer); laat die door,
  // dan starten alle ketens voor `naam` in volgorde van registratie en lopen ze naast elkaar, zoals in
  // Bolt. Elke keten heeft een eigen vangnet: een fout gaat naar de error-handlers. Gebeurtenissen van de
  // bot zelf worden overgeslagen (Bolt's ignoreSelf). Wacht tot alle ketens klaar zijn.
  async gebeurtenis(naam, event) {
    const botUserId = this._botUserId();
    if (event?.user && event.user === botUserId && !OOK_VAN_DE_BOT.includes(naam)) return;
    const { client } = this;
    const say = (bericht) => client.chat.postMessage({
      channel: event.channel || event.item?.channel,
      ...(typeof bericht === 'string' ? { text: bericht } : bericht),
    });
    const args = {
      event, payload: event, body: { type: 'event_callback', event }, client,
      context: { botUserId }, logger: console, ack: async () => {}, say,
    };

    let door = false;
    try {
      await draaiKeten([...this._middleware, async () => { door = true; }], args);
    } catch (error) {
      await this._meldFout(error, args);
      return;
    }
    if (!door) return;
    const ketens = this._gebeurtenissen.filter((r) => past(r.naam, naam)).map((r) => r.listeners);
    await Promise.all(ketens.map((keten) => draaiKeten(keten, args).catch((error) => this._meldFout(error, args))));
  }

  // De error-handlers krijgen { error, logger, context, body } (Bolt's extendedErrorHandler-vorm: index.js
  // leest `({ error })`). Zonder handler, of als een handler zelf gooit, wordt de fout gelogd.
  async _meldFout(error, { logger, context, body }) {
    if (!this._foutHandlers.length) {
      console.error('⚠️ LokaleApp: handler faalde:', error?.stack || error);
      return;
    }
    for (const handler of this._foutHandlers) {
      try { await handler({ error, logger, context, body }); }
      catch (err) { console.error('⚠️ LokaleApp: error-handler faalde:', err?.stack || err, 'bij', error); }
    }
  }
}

module.exports = { LokaleApp };
