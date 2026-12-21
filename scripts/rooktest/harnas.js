// Rooktest-harnas: de echte index.js met een nep-Slack, een nep-R2 en een eigen tijdelijke statemap.
// Gebruik, in een eigen script (zie regie-geraamte.js en README.md):
//   require('./harnas.js')(async (h) => { ... h.ok(voorwaarde, 'omschrijving'); });
// Het harnas start de bot, wacht tot de opstart klaar is, draait jouw functie en sluit af met exitcode
// 0 als elke `ok` slaagde, anders 1. Ook 1: index.js laden of opstarten faalt, of de test controleert niets.
// Met { stand: 'app' } draait de bot zonder Slack (LokaleApp en de eigen client); zie README.md.
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

// Een vaste klok: het proces begint op `moment` (een ISO-tijd) en loopt daarna gewoon door. new Date() en Date.now()
// volgen hem, timers niet (die meten verstreken tijd). Intl.DateTimeFormat#format() zonder datum volgt hem niet.
function zetKlok(moment) {
  const Echte = Date;
  const doel = Echte.parse(moment);
  if (!Number.isFinite(doel)) throw new Error(`ongeldige klok: ${moment}`);
  const verschil = doel - Echte.now();
  const now = () => Echte.now() + verschil;
  globalThis.Date = new Proxy(Echte, {
    construct: (t, args, nt) => Reflect.construct(t, args.length ? args : [now()], nt),
    apply: () => new Echte(now()).toString(),
    get: (t, k, r) => (k === 'now' ? now : Reflect.get(t, k, r)),
  });
}

module.exports = async function harnas(test, { opstartMs = 2500, stand = 'slack', open = false, env = {}, voorStart, klok } = {}) {
  if (!['slack', 'app'].includes(stand)) throw new Error(`onbekende stand: ${stand}`);
  if (klok) zetKlok(klok);
  const zonderSlack = stand === 'app';
  const repo = path.join(__dirname, '..', '..');
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'rooktest-state-'));
  const uitmap = fs.mkdtempSync(path.join(os.tmpdir(), 'rooktest-uit-'));
  process.on('exit', () => { for (const d of [state, uitmap]) fs.rmSync(d, { recursive: true, force: true }); });
  const seed = path.join(__dirname, 'seed-state');
  for (const f of fs.readdirSync(seed)) fs.copyFileSync(path.join(seed, f), path.join(state, f));

  Object.assign(process.env, {
    KROKET_STATE_DIR: state, KROKET_ROOKTEST: '1', SLACK_BOT_TOKEN: 'xoxb-nep', SLACK_APP_TOKEN: 'xapp-nep', SLACK_SIGNING_SECRET: 'nep',
    KROKET_ARCHIEF_PAD: path.join(state, 'grootarchief.ndjson'), SLACK_CHANNEL_ID: 'CKANAAL', KROKET_EMOJI_VERTRAGING_MS: '0',
    GROQ_BASE_URL: 'http://127.0.0.1:9', // groq-sdk leest dit: verbinding geweigerd, geen netwerk
    GEMINI_API_KEY: '', GEMINI_API_KEYS: '', GROQ_API_KEY: 'gsk-nep-ongeldig', OPENROUTER_API_KEY: '', CEREBRAS_API_KEY: '',
    SAMBANOVA_API_KEY: '', HF_API_TOKEN: '', IMGBB_API_KEY: '', CLOUDFLARE_API_TOKEN: '', CF_AI_TOKEN: '', DASHBOARD_TOKEN: 'nep',
    R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'geheim', R2_BUCKET: 'emmer', R2_PUBLIC_URL: 'https://beeld.voorbeeld.nl',
    APP_BASIS_URL: '', // de iPhone-app (poort 3002) blijft uit
    KROKET_MODUS: stand,
  }, env);
  // Stand 'app': de Slack-tokens leeg, nooit gewist. Een gewiste variabele laat dotenv een echte .env inlezen.
  if (zonderSlack) Object.assign(process.env, { SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: '', SLACK_SIGNING_SECRET: '', KROKET_MODUS: 'app' });

  // Nep-R2: elke PUT naar *.r2.cloudflarestorage.com lukt, en het bestand komt in de uitmap. De rest faalt.
  const r2 = [];
  const fetchPad = require.resolve('node-fetch', { paths: [repo] });
  const nepFetch = async (url, opts = {}) => {
    if (schakel.fetch) { const r = await schakel.fetch(String(url), opts); if (r) return r; } // per test een eigen antwoord
    if (/r2\.cloudflarestorage\.com/.test(String(url)) && opts.method === 'PUT') {
      r2.push({ url: String(url), bytes: opts.body.length });
      fs.writeFileSync(path.join(uitmap, `r2-${r2.length}.gif`), opts.body);
      return { ok: true, status: 200, headers: { get: () => '' }, json: async () => ({}), text: async () => '' };
    }
    throw new Error('geen netwerk in de rooktest');
  };
  require.cache[fetchPad] = { id: fetchPad, filename: fetchPad, loaded: true, exports: Object.assign(nepFetch, { default: nepFetch }) };

  // Geen echte crons: een minuut-cron (poll sluiten, regieKlok) die midden in een test afgaat, gaf de zeldzame fout in regie-macht.
  const cronPad = require.resolve('node-cron', { paths: [repo] });
  const nepTaak = { start() {}, stop() {}, destroy() {}, getNextRun: () => null };
  require.cache[cronPad] = { id: cronPad, filename: cronPad, loaded: true, exports: { schedule: () => nepTaak, validate: () => true } };

  const posts = [];
  const updates = [];
  const ephemeral = []; // chat.postEphemeral: { user, text }
  const views = []; // client.views.* aanroepen: { fn, args }
  const reactiesGezet = []; // reactions.add aanroepen: { name, timestamp, ... }
  const uploads = []; // files.uploadV2: { kanaal, thread, filename, buf, tekst, id, ts }
  const handlers = { action: [], command: {}, event: {}, view: [] };
  let tsTeller = 1000;
  const schakel = { faalPost: false, faalUpload: false, reacties: [], historie: null, emoji: null, slack: null }; // reacties: [{ name, users }] voor reactions.get
  // emoji: wat emoji.list teruggeeft (naam → URL), of een functie die zo'n object geeft of gooit (een kapotte emoji.list).
  // faalPost true: chat.postMessage gooit (een mislukte Slack-post); een functie: gooit als die voor deze args true geeft.
  const faalt = (args) => (typeof schakel.faalPost === 'function' ? schakel.faalPost(args) : schakel.faalPost);
  // faalUpload: hetzelfde voor files.uploadV2. historie(fn, args): eigen antwoord voor conversations.history/replies
  // (geef niets terug voor het standaardantwoord: de uploads van het harnas als berichten, nieuwste eerst).
  // slack(ns, fn, args): een eigen antwoord voor een aanroep die anders het standaardantwoord krijgt (bv. een geldige ts
  // voor chat.postMessage, of conversations.members zonder een gekickt lid); geef niets terug voor het standaardantwoord.
  const faaltUpload = (args) => (typeof schakel.faalUpload === 'function' ? schakel.faalUpload(args) : schakel.faalUpload);
  const nepSlack = async (ns, fn, args = {}) => {
    if (ns === 'chat' && fn === 'postMessage' && faalt(args)) throw new Error('nep-429: post mislukt');
    if (ns === 'chat' && fn === 'postMessage') posts.push({ text: args.text, blocks: args.blocks, thread: args.thread_ts || null, ts: String(++tsTeller), kanaal: args.channel });
    if (ns === 'chat' && fn === 'update') updates.push(args);
    if (ns === 'chat' && fn === 'postEphemeral') ephemeral.push({ user: args.user, text: args.text });
    if (ns === 'views') views.push({ fn, args });
    if (ns === 'reactions' && fn === 'add') reactiesGezet.push(args);
    if (ns === 'reactions' && fn === 'get') return { ok: true, message: { reactions: schakel.reacties || [] } };
    if (ns === 'emoji' && fn === 'list') return { ok: true, emoji: (typeof schakel.emoji === 'function' ? schakel.emoji() : schakel.emoji) || {} };
    if (ns === 'files' && fn === 'uploadV2') {
      if (faaltUpload(args)) throw new Error('nep-500: upload mislukt');
      const u = { kanaal: args.channel_id, thread: args.thread_ts || null, filename: args.filename, buf: args.file, tekst: args.initial_comment || '', id: `F${uploads.length + 1}`, ts: String(++tsTeller) };
      uploads.push(u);
      return { ok: true, files: [{ ok: true, files: [{ id: u.id, name: u.filename }] }] };
    }
    if (ns === 'conversations' && (fn === 'history' || fn === 'replies')) {
      const eigen = schakel.historie ? await schakel.historie(fn, args) : null;
      if (eigen) return eigen;
      const messages = uploads.filter((u) => u.kanaal === args.channel && (fn === 'replies' ? u.thread === args.ts : !u.thread))
        .map((u) => ({ ts: u.ts, bot_id: 'BBOT', text: u.tekst, files: [{ id: u.id, name: u.filename }] })).reverse();
      return { ok: true, messages, response_metadata: {} };
    }
    if (schakel.slack) { const eigen = await schakel.slack(ns, fn, args); if (eigen) return eigen; }
    return { ok: true, ts: String(tsTeller), channel: 'CKANAAL', user_id: 'UBOT', view: { id: 'V1' }, members: ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'], channels: [], user: { profile: {} }, response_metadata: {} };
  };
  // Zoals de echte WebClient: client.<ns>.<fn>(args) loopt via prototype.apiCall en client.files.uploadV2 via
  // prototype.filesUploadV2, zodat het schrijfpunt van de spiegel (lib/spiegel.js) elke aanroep ziet. Zonder token
  // is het de client van de iPhone-app voor inloggen en intrekken: die heeft hier geen netwerk.
  const naamruimte = (client, ns) => new Proxy({}, { get: (_, fn) => (ns === 'files' && fn === 'uploadV2'
    ? (args) => client.filesUploadV2(args)
    : (args) => client.apiCall(`${ns}.${fn}`, args)) });
  class WebClient {
    constructor(token) {
      this.token = token;
      if (!token) {
        const nee = async () => { throw new Error('geen netwerk in de rooktest'); };
        this.auth = { revoke: nee };
        this.oauth = { v2: { access: nee } };
        return;
      }
      return new Proxy(this, { get: (doel, naam, ontvanger) => (typeof naam !== 'string' || naam in doel
        ? Reflect.get(doel, naam, ontvanger) : naamruimte(ontvanger, naam)) });
    }
    async apiCall(methode, args = {}) { const i = methode.indexOf('.'); return nepSlack(methode.slice(0, i), methode.slice(i + 1), args); }
    async filesUploadV2(args = {}) { return nepSlack('files', 'uploadV2', args); }
  }
  const nepClient = new WebClient(process.env.SLACK_BOT_TOKEN);
  // De globale middleware van index.js (app.use), in volgorde. Alleen viaBolt (hieronder) draait hem; de andere helpers
  // roepen de handlers rechtstreeks aan, zoals altijd.
  const middleware = [];
  const routes = []; // de customRoutes van new App (het dashboard, /health): alleen in stand 'slack', zie route()
  class App {
    constructor(opties = {}) { this.client = nepClient; routes.push(...(opties.customRoutes || [])); }
    action(id, fn) { handlers.action.push([id, fn]); }
    command(naam, fn) { handlers.command[naam] = fn; }
    event(naam, fn) { (handlers.event[naam] ||= []).push(fn); }
    view(id, fn) { handlers.view.push([id, fn]); }
    use(mw) { middleware.push(mw); }
    shortcut() {} options() {} message() {} error() {}
    async start() {} async stop() {}
  }
  // Stand 'app': wie toch een Bolt-App of WebClient maakt, laat de opstart falen (er hoort geen Slack te zijn).
  const verboden = (wat) => class { constructor() { throw new Error(`${wat} in stand app: daar hoort geen Slack-verbinding te zijn`); } };
  const boltPad = require.resolve('@slack/bolt', { paths: [repo] });
  // ignoreSelf: Bolts eigen middleware (index.js zet hem na de spiegel). In stand 'slack' de echte, uit Bolts
  // middleware-bestand (dat alleen Bolts foutklassen laadt), zodat viaBolt dezelfde keten draait als Bolt.
  const ignoreSelf = zonderSlack ? async ({ next }) => next()
    : require(path.join(path.dirname(boltPad), 'middleware', 'builtin.js')).ignoreSelf;
  require.cache[boltPad] = { id: boltPad, filename: boltPad, loaded: true, exports: zonderSlack
    ? { App: verboden('new App'), LogLevel: {}, webApi: { WebClient: verboden('new WebClient') }, ignoreSelf }
    : { App, LogLevel: {}, webApi: { WebClient }, ignoreSelf } };

  const lees = (f) => JSON.parse(fs.readFileSync(path.join(state, f), 'utf8'));
  const schrijf = (f, d) => { fs.mkdirSync(path.dirname(path.join(state, f)), { recursive: true }); fs.writeFileSync(path.join(state, f), JSON.stringify(d)); };
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  let controles = 0;
  const ok = (cond, wat) => { controles += 1; console.log(`${cond ? '✔' : '✖'} ${wat}`); if (!cond) process.exitCode = 1; };

  if (voorStart) await voorStart({ lees, schrijf, state });

  // index.js exporteert alleen onder KROKET_ROOKTEST (zie het eind van het regie-blok). Een fout bij het laden
  // of tijdens de opstart (een async opstart-IIFE die faalt, geeft een unhandled rejection) laat de rooktest falen.
  const opstartFouten = [];
  const vangOpstart = (reden) => opstartFouten.push(reden);
  process.on('unhandledRejection', vangOpstart);
  let index;
  try { index = require(path.join(repo, 'index.js')); }
  catch (err) { console.error('FOUT: index.js laden mislukt:', err); process.exit(1); }
  await wacht(opstartMs);
  process.off('unhandledRejection', vangOpstart);
  if (opstartFouten.length) { console.error('FOUT: index.js opstarten mislukt:', opstartFouten[0]); process.exit(1); }

  // De client van de handlers: in stand 'slack' de nep-client hierboven, in stand 'app' de eigen client van de bot.
  const client = zonderSlack ? index.app.client : nepClient;
  const opslag = zonderSlack ? index.kanaalOpslag : undefined;
  const botUserId = zonderSlack ? (await client.auth.test()).user_id : 'UBOT';
  const { draaiKeten } = require(path.join(repo, 'lib', 'appregister.js'));
  const context = { botUserId };
  // Stand 'app': alle passende ketens via het register, zoals de app-server ze draait.
  const draaiAlle = async (ketens, wat, args) => {
    if (!ketens.length) throw new Error(`geen handler voor ${wat}`);
    for (const keten of ketens) await draaiKeten(keten, { context, logger: console, ...args });
  };

  const actie = (id) => handlers.action.find(([k]) => (k instanceof RegExp ? k.test(id) : k === id))[1];
  const body = (user, extra = {}) => ({ user: { id: user }, channel: { id: 'CKANAAL' }, container: { type: 'message' }, actions: [{}], ...extra });
  const klik = (id, user, extra = {}, bodyExtra = {}) => {
    const args = { ack: async () => {}, body: body(user, bodyExtra), action: { action_id: id, ...extra }, client };
    return zonderSlack ? draaiAlle(index.appRegister.acties(id, extra.block_id), `actie ${id}`, { ...args, payload: args.action }) : actie(id)(args);
  };
  // Draait `/kroketgod <tekst>` als dit lid en geeft het antwoord terug (een commando werkt alleen in kroket-illuminati).
  // Elk respond-argument komt ook als { text, blocks, response_type } in `antwoorden`.
  const antwoorden = [];
  async function commando(user, text) {
    let antwoord = '';
    const command = { user_id: user, text, channel_id: 'CKANAAL', channel_name: 'kroket-illuminati', trigger_id: 't' };
    const args = { command, ack: async () => {}, respond: async (r) => {
      antwoorden.push(typeof r === 'string' ? { text: r, blocks: undefined, response_type: undefined } : { text: r.text, blocks: r.blocks, response_type: r.response_type });
      antwoord += (typeof r === 'string' ? r : r.text) + '\n';
    }, client };
    if (zonderSlack) await draaiAlle(index.appRegister.commando('/kroketgod'), '/kroketgod', { ...args, body: command, payload: command });
    else await handlers.command['/kroketgod'](args);
    return antwoord;
  }
  // Stand 'slack': draait elke handler die met `app.event(naam, fn)` is geregistreerd, met { event, client, ack }.
  // Stand 'app': via LokaleApp.gebeurtenis (alle ketens, fouten naar app.error, gebeurtenissen van de bot overgeslagen).
  const gebeurtenis = async (naam, event) => {
    if (zonderSlack) return index.app.gebeurtenis(naam, event);
    for (const fn of handlers.event[naam] || []) await fn({ event, client, ack: async () => {} });
  };
  // Dient een modal in als dit lid (`app.view(callbackId, fn)`) en geeft terug waarmee de handler `ack` aanriep, bv. { response_action: 'errors', ... }.
  // `extra`: velden van het venster zelf, zoals Slack ze meestuurt (bv. { id, private_metadata }).
  async function verstuur(callbackId, user, values, extra = {}) {
    let antwoord;
    const args = { ack: async (r) => { antwoord = r; return r; }, body: { user: { id: user }, view: { callback_id: callbackId, state: { values }, private_metadata: '', ...extra } },
      view: { callback_id: callbackId, state: { values }, ...extra }, client };
    if (zonderSlack) await draaiAlle(index.appRegister.views(callbackId, 'view_submission'), `venster ${callbackId}`, { ...args, payload: args.view });
    else await handlers.view.find(([k]) => (k instanceof RegExp ? k.test(callbackId) : k === callbackId))[1](args);
    return antwoord;
  }

  // Stand 'slack': een gebeurtenis zoals Bolt hem aflevert. Eerst de middleware van index.js (de spiegel, de tikken en
  // Bolts eigen ignoreSelf), in volgorde, met de context van de bot (botId BBOT, botUserId UBOT); alleen als elke laag
  // next() aanroept, daarna de handlers van app.event voor event.type. Geeft de gebeurtenis zoals de handlers hem
  // kregen, of null als de middleware hem tegenhield.
  async function viaBolt(event) {
    if (zonderSlack) throw new Error('viaBolt bestaat alleen in stand slack');
    const args = {
      body: { type: 'event_callback', event }, event, payload: event, ...(event.type === 'message' && { message: event }),
      context: { botId: 'BBOT', botUserId: 'UBOT' }, client, logger: console, ack: async () => {},
    };
    let door = false;
    const volgende = async (i) => {
      if (i < middleware.length) return middleware[i]({ ...args, next: () => volgende(i + 1) });
      door = true;
      for (const fn of handlers.event[event.type] || []) await fn(args);
      return undefined;
    };
    await volgende(0);
    return door ? args.event : null;
  }

  // Stand 'slack': een customRoute van index.js (dashboard) zonder poort. Geeft { status, data } (data: de JSON, anders de
  // tekst). Headers in kleine letters, zoals Node ze geeft; body (een object) gaat als JSON mee.
  async function route(methode, pad, { headers = {}, body } = {}) {
    const r = routes.find((x) => x.path === pad && [].concat(x.method).includes(methode));
    if (!r) throw new Error(`geen route ${methode} ${pad}`);
    const { Readable } = require('stream');
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method: methode, url: pad, headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    });
    let status = 200;
    let uit = '';
    const res = { writeHead(st) { status = st; return this; }, setHeader() {}, end(d) { if (d != null) uit += d; } };
    await r.handler(req, res);
    let data = uit;
    try { data = JSON.parse(uit); } catch (_) { /* geen JSON */ }
    return { status, data };
  }

  // ── Alleen in stand 'app' ──
  // Een lid plaatst een bericht in de app: het komt in de opslag (bron 'app') en de bot krijgt `message`, plus
  // `app_mention` als de bot genoemd wordt, tegelijk, zoals Slack ze stuurt. Wacht tot de handlers klaar zijn; geeft de ts.
  async function lidZegt(user, tekst, { draad } = {}) {
    if (!zonderSlack) throw new Error('lidZegt bestaat alleen in stand app');
    const ts = opslag.nieuweTs();
    opslag.zet({ ts, bron: 'app', user, text: tekst, ...(draad && { thread_ts: draad }) });
    const event = { type: 'message', channel: 'CKANAAL', user, text: tekst, ts, ...(draad && { thread_ts: draad }),
      channel_type: 'group', client_msg_id: crypto.randomUUID(), event_ts: ts };
    const klaar = [index.app.gebeurtenis('message', event)];
    if (tekst.includes(`<@${botUserId}>`)) klaar.push(index.app.gebeurtenis('app_mention', { ...event, type: 'app_mention' }));
    await Promise.all(klaar);
    return ts;
  }
  // Alle berichten in de opslag (hoofdberichten, nieuwste eerst, met hun antwoorden), en die van de bot.
  function alleBerichten() {
    const uit = [];
    let cursor;
    do {
      const g = opslag.geschiedenis({ limit: 999, cursor });
      for (const m of g.berichten) uit.push(m, ...(m.antwoorden?.length ? opslag.draad(m.ts).slice(1) : []));
      cursor = g.volgende;
    } while (cursor);
    return uit;
  }
  const botBerichten = () => alleBerichten().filter((m) => m.bot);

  try {
    await test({ klik, verstuur, commando, antwoorden, lees, schrijf, posts, updates, ephemeral, views, reactiesGezet, uploads, ok, wacht, client, index, state, uitmap, r2, handlers, schakel, gebeurtenis,
      viaBolt, stand, opslag, botUserId, lidZegt, botBerichten, route });
  } catch (err) { console.error('FOUT', err); process.exit(1); }
  if (open) return; // het proces blijft draaien (appmodus-proef); stoppen met Ctrl-C of kill
  if (controles === 0) { console.error('✖ De test deed geen enkele controle (h.ok).'); process.exitCode = 1; }
  process.exit();
};
