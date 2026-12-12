// ── iPhone-app: de tweede ingang op poort 3002 ──────────────────────────────────
// Een eigen http-listener in het botproces, alleen voor de app: de statische bestanden uit app/,
// inloggen met Slack (/app/oauth/*) en de app-API (/app/api/*). Het dashboard (3001) is hier niet
// bereikbaar. Via Tailscale Funnel staat deze poort op het open internet, daarom: een vaste lijst
// bestanden, Origin-controle op elke POST, bodies van hoogstens 64 KB, limieten op inlogpogingen (per
// IP en in totaal) en op acties per lid, alleen getoonde knoppen mogen, en een user token gaat nooit naar de
// telefoon. Een fout hier geeft 500 en wordt gelogd; het proces en het Slack-verkeer lopen door.

'use strict';

const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { maakNepClient, nieuwViewId } = require('./appclient.js');
const { draaiKeten } = require('./appregister.js');

const MAX_BODY = 64 * 1024;
const MAX_STARTS = 20; // inlogpogingen per IP (IPv6: per /64) per uur
const MAX_STARTS_TOTAAL = 120; // inlogpogingen per uur van heel internet samen
const UUR = 3600 * 1000;
const MAX_TIKKEN = 30; // acties, indieningen, sluitingen en postvak-ladingen per lid per minuut
const MAX_HOME = 10; // Home-ladingen per lid per minuut (elke lading draait de echte publiceerHome)
const MINUUT = 60 * 1000;
const USER_SCOPE = 'chat:write,reactions:write'; // wat de app bij Slack vraagt; een token met meer wordt geweigerd
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';
const POORT_DICHT = 'Deze app is voorlopig alleen voor de Opperkroket. Wacht op het decreet dat de poort opent.';
const ZWIJGT = 'De Kroket God zwijgt. Probeer het zo nog eens.'; // Home en sluiten: opnieuw kan daar geen kwaad
// Geen "probeer opnieuw": de handler loopt nog, en een tweede tik zou hem nog eens draaien.
const IN_BERAAD = 'De Kroket God is nog in beraad. Zijn antwoord verschijnt in uw postvak.';
const OVERGEKOOKT = 'Het heilige vet is overgekookt. De Kroket God kon uw verzoek niet zegenen. Probeer het straks opnieuw.';
const TIJD_OP = Symbol('tijd op');
const SLACK_SOORT = { actie: 'block_actions', venster: 'view_submission', dicht: 'view_closed' };
const SPELROUTES = {
  'GET /app/api/home': 'home',
  'GET /app/api/postvak': 'postvak',
  'POST /app/api/actie': 'actie',
  'POST /app/api/venster': 'venster',
  'POST /app/api/venster/dicht': 'dicht',
};

const STATISCH = {
  'index.html': 'text/html; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'blokken.js': 'text/javascript; charset=utf-8',
  'app.css': 'text/css; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json',
  'icoon-180.png': 'image/png',
  'icoon-512.png': 'image/png',
};

const VASTE_KOPPEN = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const VLAGGEN = 'HttpOnly; Secure; SameSite=Lax';
const sessieCookie = (waarde, maxAge = 7776000) => `kg_sessie=${waarde}; ${VLAGGEN}; Path=/app; Max-Age=${maxAge}`;
const pogingCookie = (waarde, maxAge = 600) => `kg_poging=${waarde}; ${VLAGGEN}; Path=/app/oauth; Max-Age=${maxAge}`;

// ── Pagina's na de Slack-callback, in de stem van de Kroket God ──
const pagina = (titel, inhoud) => '<!doctype html><html lang="nl"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + `<title>${titel}</title><link rel="stylesheet" href="/app/app.css"></head>`
  + `<body><main><h1>${titel}</h1>${inhoud}<p><em>De Almachtige Kroket God</em></p></main></body></html>`;

const GEBONDEN = pagina('Gezegend', '<p>De Hoge Frituurraad heeft uw komst bekrachtigd. Keer terug naar de app: daar wacht de frituurmand.</p>');
const codePagina = (code) => pagina('Uw heilige code', '<p>Dit venster is niet de app. Tik deze code in de app in:</p>'
  + `<p class="code"><strong>${code}</strong></p>`
  + '<p>Geef deze code aan niemand, ook niet aan wie zich op de Kroket God beroept. Wie hem kent, meldt zich in uw naam bij de frituurmand. Over tien minuten vervalt hij.</p>');
const DICHT = pagina('De poort is nog dicht', '<p>Deze app is voorlopig alleen voor de Opperkroket. Uw koppeling is niet bewaard. Wacht op het decreet dat de poort opent.</p>');
const VERLOPEN = pagina('Verlopen', '<p>Deze inlogpoging is verlopen of al gebruikt. Begin opnieuw in de app.</p>');
const AFGEBROKEN = pagina('Afgebroken', '<p>Slack gaf geen toestemming. Wilt u alsnog aansluiten, begin dan opnieuw in de app.</p>');
const MISLUKT = pagina('De frituur hapert', '<p>Slack antwoordde niet zoals het hoort. Probeer het straks opnieuw vanuit de app.</p>');

function stuur(res, status, inhoud, type, koppen = {}) {
  res.writeHead(status, { ...VASTE_KOPPEN, 'Content-Type': type, ...koppen });
  res.end(inhoud);
}
const json = (res, status, data, koppen) => stuur(res, status, JSON.stringify(data), 'application/json; charset=utf-8', koppen);
const html = (res, status, inhoud) => stuur(res, status, inhoud, 'text/html; charset=utf-8');
// Kaal, zonder naam of opmaak: een buitenstaander hoort niet te weten wat hier draait.
const nietBeschikbaar = (res) => stuur(res, 403, NIET_BESCHIKBAAR, 'text/plain; charset=utf-8');

function koekje(req, naam) {
  for (const deel of (req.headers.cookie || '').split(';')) {
    const i = deel.indexOf('=');
    if (i > 0 && deel.slice(0, i).trim() === naam) return deel.slice(i + 1).trim();
  }
  return undefined;
}

// Tailscale zet het echte adres achteraan in X-Forwarded-For; wat ervoor staat, kiest de client zelf.
function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  return xff ? xff.split(',').pop().trim() : req.socket.remoteAddress;
}

// IPv6 telt per /64 (zoveel krijgt één aansluiting); IPv4 en ::ffff:-adressen blijven zoals ze zijn.
function ipSleutel(ip) {
  if (!net.isIPv6(ip) || /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) return ip;
  // Een IPv4-staart beslaat twee groepen; hun waarde doet er voor de eerste vier niet toe.
  const [kop, staart] = ip.replace(/\d+\.\d+\.\d+\.\d+$/, '0:0').split('::');
  const links = kop ? kop.split(':') : [];
  const rechts = staart ? staart.split(':') : [];
  const groepen = staart === undefined ? links : [...links, ...Array(8 - links.length - rechts.length).fill('0'), ...rechts];
  return `${groepen.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

// true als `sleutel` binnen `venster` ms al `max` keer telde; anders telt deze keer mee. Ruimt oude sleutels op.
function teVaak(kaart, sleutel, max, venster) {
  const nu = Date.now();
  for (const [k, t] of kaart) if (nu - t[t.length - 1] > venster) kaart.delete(k);
  const t = (kaart.get(sleutel) || []).filter((x) => nu - x <= venster);
  const teVeel = t.length >= max;
  if (!teVeel) t.push(nu);
  kaart.set(sleutel, t);
  return teVeel;
}

// ── Wat van de telefoon komt, eerst schoonmaken ──
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const tekst = (x) => (typeof x === 'string' ? x : undefined);
const optie = (o) => (isObject(o) && typeof o.value === 'string' ? { text: tekst(o.text), value: o.value } : undefined);
const kopie = (x) => JSON.parse(JSON.stringify(x)); // ook: weg met undefined
// Alleen deze velden, alleen strings; een kapotte optie wordt null en valt dan door magActie.
const schoneActie = (a) => kopie({
  action_id: tekst(a.action_id),
  block_id: tekst(a.block_id),
  type: tekst(a.type),
  value: tekst(a.value),
  selected_option: optie(a.selected_option),
  selected_options: Array.isArray(a.selected_options) ? a.selected_options.map(optie) : undefined,
  selected_user: tekst(a.selected_user),
  action_ts: (Date.now() / 1000).toFixed(6),
});
// Een sleutel "action_id" kan alleen in een interactief element staan; in tekst wordt de quote ge-escaped.
const heeftKnoppen = (blocks) => JSON.stringify(blocks ?? null).includes('"action_id":');
const willekeurig = () => crypto.randomBytes(8).toString('hex');
// Kreeg de token van Slack niets meer dan USER_SCOPE? Volgorde en spaties tellen niet.
const alleenOnzeScope = (scope) => String(scope ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  .every((s) => USER_SCOPE.split(',').includes(s));

// Leest de body; null als hij groter is dan MAX_BODY (de rest wordt weggegooid).
function leesBody(req) {
  return new Promise((resolve, reject) => {
    const delen = [];
    let grootte = 0;
    req.on('data', (d) => { grootte += d.length; if (grootte > MAX_BODY) resolve(null); else delen.push(d); });
    req.on('end', () => resolve(Buffer.concat(delen).toString('utf8')));
    req.on('error', reject);
  });
}

// host: standaard alle adressen (in de container); de tests binden 127.0.0.1, zodat poort 0 daar echt vrij is.
function startAppServer({ poort = 3002, host, basisUrl, deps, appDir = path.join(__dirname, '..', 'app') }) {
  const herkomst = new URL(basisUrl).origin;
  const starts = new Map(); // ip → tijdstippen van starts in het afgelopen uur
  const tikken = new Map(); // userId → tijdstippen van acties in de afgelopen minuut
  const homeTikken = new Map(); // userId → tijdstippen van Home-ladingen in de afgelopen minuut
  const bezig = new Set(); // sessies met een lopende dispatch

  // { sessie, userId } of null; verlengt de cookie als de sessie net is verlengd.
  function sessieVan(req, res) {
    const sessie = koekje(req, 'kg_sessie');
    const s = deps.sessies.zoekSessie(sessie);
    if (!s) return null;
    if (s.verlengen) res.setHeader('Set-Cookie', sessieCookie(sessie));
    return { sessie, userId: s.userId };
  }

  const geefSessie = (res, sessie) => json(res, 200, { status: 'klaar' }, { 'Set-Cookie': [sessieCookie(sessie), pogingCookie('', 0)] });

  async function callback(req, res, q) {
    const code = q.get('code');
    const pogingId = q.get('state');
    if (!code || !pogingId) return html(res, 400, AFGEBROKEN);
    // Eerst de poging: een losse callback van internet mag nooit een call naar Slack opleveren, en een
    // poging maar één (de code van Slack is eenmalig; een mislukte wissel sluit de poging ook).
    if (!deps.sessies.neemPoging(pogingId)) return html(res, 400, VERLOPEN);
    let r;
    try { r = await deps.oauth.wissel(code); }
    catch (err) {
      console.error('⚠️ App: Slack-login mislukt:', err.data?.error || err.message);
      return html(res, 502, MISLUKT);
    }
    if (!r.teamId || r.teamId !== deps.teamId || !alleenOnzeScope(r.scope)) { await deps.oauth.trekIn(r.token); return nietBeschikbaar(res); }
    const mag = await deps.magApp(r.userId);
    if (mag === 'buitenstaander') { await deps.oauth.trekIn(r.token); return nietBeschikbaar(res); }
    if (mag !== 'ja') { await deps.oauth.trekIn(r.token); return html(res, 403, DICHT); }
    const v = deps.sessies.voltooiPoging(pogingId, r, koekje(req, 'kg_poging'));
    if (v.status === 'gebonden') return html(res, 200, GEBONDEN);
    if (v.status === 'code') return html(res, 200, codePagina(v.code));
    // Een lid dat al gekoppeld is, krijgt van Slack dezelfde token terug: die niet intrekken.
    if (deps.sessies.userToken(r.userId) !== r.token) await deps.oauth.trekIn(r.token);
    return html(res, 400, VERLOPEN);
  }

  // ── Spelen: de bestaande Slack-handlers draaien met een nep-client ──
  // soort: 'home' | 'actie' | 'venster' | 'dicht'. Geeft [status, data]. Wat een handler het lid
  // toont, komt terug als effecten; elk scherm daarin wordt onthouden, zodat alleen getoonde knoppen
  // later mogen. Eén dispatch tegelijk per sessie; na timeoutMs geeft hij 504, en bij een actie of
  // venster gaat wat de handler daarna nog toont naar het postvak (rulings T11-a en T11-b).
  async function dispatch(sessie, userId, soort, schermId, invoer = {}) {
    if (bezig.has(sessie)) return [409, { fout: 'bezig' }];
    const start = Date.now();
    const { schermen } = deps;
    const view = soort === 'home' ? null : schermen.scherm(sessie, schermId);
    if (soort === 'dicht') {
      schermen.sluit(sessie, schermId);
      // Zoals Slack: view_closed alleen voor een venster dat erom vroeg.
      if (!view?.notify_on_close) return [200, { effecten: [{ soort: 'dicht', schermId }] }];
    } else if (soort !== 'home' && (!view || (soort === 'venster' && view.type !== 'modal'))) {
      return [410, { fout: 'verlopen' }];
    }
    const action = soort === 'actie' ? schoneActie(invoer.action) : undefined;
    if (action && !schermen.magActie(sessie, schermId, action)) return [403, { fout: 'niet getoond' }];
    const state = soort === 'venster' ? invoer.state ?? {} : soort === 'actie' ? invoer.state : undefined;
    if (soort === 'venster') {
      // Een waarde buiten de grenzen van een getoond veld: de foutregel onder dat veld, zoals Slack hem bij
      // Verstuur zelf geeft. De handler draait niet.
      const veldFouten = schermen.veldFouten(sessie, schermId, state);
      if (veldFouten) return [200, { effecten: [], fouten: veldFouten }];
    }
    if (state !== undefined && !schermen.magIndienen(sessie, schermId, state, soort === 'venster')) return [403, { fout: 'niet getoond' }];

    // De body zoals Slack hem stuurt; view-velden alleen uit het opgeslagen scherm, nooit van de telefoon.
    const melding = soort !== 'home' && schermId.startsWith('E-');
    const body = { type: SLACK_SOORT[soort], user: { id: userId }, team: { id: deps.teamId }, trigger_id: `app.${willekeurig()}` };
    if (melding) body.channel = { id: deps.kanaalId };
    else if (view) {
      const { type, callback_id, private_metadata, blocks, notify_on_close } = view;
      body.view = kopie({ id: schermId, type, callback_id, private_metadata, blocks, notify_on_close, state: { values: state ?? {} } });
    }
    if (action) {
      body.container = melding ? { type: 'message', is_ephemeral: true } : { type: 'view', view_id: schermId };
      body.actions = [action];
    }

    // Na een tik krijgt ook Slack het privé-antwoord (en hieronder de Home); alleen de Home bekijken stuurt niets.
    const { client, effecten } = maakNepClient(deps.echteClient, userId, soort === 'home' ? undefined : deps.slackRij);
    if (soort === 'dicht') effecten.push({ soort: 'dicht', schermId }); // al gesloten; de handler volgt
    let geackt = false;
    let fouten;
    // Alleen bij indienen zegt ack iets; de eerste telt. Sluit de ack het venster, dan meteen: zoals in
    // Slack, ook als de handler daarna gooit of hangt (anders kan een tweede tik hem nog eens draaien).
    const ack = async (a) => {
      if (geackt || soort !== 'venster') return;
      geackt = true;
      const r = a?.response_action;
      if (r === 'errors') fouten = a.errors ?? {};
      else if (r === 'update') {
        // Meteen onthouden: komt er een 504, dan mag het oude formulier niet meer ingediend worden.
        schermen.onthoud(sessie, schermId, a.view);
        effecten.push({ soort: 'update', id: schermId, view: a.view });
      }
      else if (r === 'push') effecten.push({ soort: 'push', id: nieuwViewId(), view: a.view });
      else {
        schermen.sluit(sessie, schermId);
        effecten.push(r === 'clear' ? { soort: 'allesDicht' } : { soort: 'dicht', schermId });
      }
    };
    const respond = async (bericht) => {
      const m = typeof bericht === 'string' ? { text: bericht } : bericht ?? {};
      if (m.delete_original) { if (melding) effecten.push({ soort: 'dicht', schermId }); return; }
      effecten.push({ soort: 'melding', text: m.text, blocks: m.blocks, ...(melding && m.replace_original && { schermId }) });
    };
    const args = { ack, body, action, payload: action ?? body.view, view: body.view, client, respond, context: { botUserId: deps.botUserId, teamId: deps.teamId }, logger: console };
    // Zoals Bolt: listeners van één registratie aaneen via next; registraties na elkaar.
    const ketens = soort === 'home' ? [] : action ? deps.register.acties(action.action_id, action.block_id) : deps.register.views(view.callback_id, body.type);
    const werk = soort === 'home' ? async () => deps.publiceerHome(client, userId) : async () => {
      for (const keten of ketens) await draaiKeten(keten, args);
      await ack(); // nooit ge-ackt telt als een kale ack: het venster gaat dicht
    };

    const wat = soort === 'home' ? 'Home' : `${soort} ${action?.action_id ?? view.callback_id}`;
    const ms = deps.timeoutMs ?? 20_000;
    bezig.add(sessie);
    let timer;
    const klaar = werk().then(() => false, (err) => { console.error(`⚠️ App: ${wat} faalde:`, err?.stack || err); return true; });
    // Toonde de handler een Home, dan krijgt Slack er na afloop één, via de echte publiceerHome (met zijn
    // terugval naar een Home zonder beelden en de klassieke Home), ook als de app intussen een 504 kreeg.
    if (soort !== 'home') {
      klaar.then(() => { if (effecten.some((e) => e.soort === 'home')) return deps.homeNaarSlack?.(userId); })
        .catch((err) => console.error('⚠️ App: Home naar Slack mislukt:', err?.message || err));
    }
    const uitkomst = await Promise.race([klaar, new Promise((r) => { timer = setTimeout(r, ms, TIJD_OP); })]);
    clearTimeout(timer);
    bezig.delete(sessie);
    if (uitkomst === TIJD_OP) {
      console.error(`⚠️ App: ${wat} gaf na ${ms} ms nog geen antwoord.`);
      if (soort === 'home' || soort === 'dicht') return [504, { fout: ZWIJGT }];
      // Wat de handler hierna nog toont, wordt een postvakbericht (ruling T11-a). Van een late Home
      // alleen de melding bovenaan, en alleen als die in deze dispatch is gezet: één keer, ook als er
      // meer publicaties volgen (T11-b). Een fout hier wordt alleen gelogd.
      const n = effecten.length;
      klaar.then(() => {
        let bewaardGezet;
        for (const e of effecten.slice(n)) {
          try {
            let bericht = null;
            if (e.soort === 'melding') bericht = { text: e.text, blocks: e.blocks };
            else if (['open', 'push', 'update'].includes(e.soort)) bericht = { text: e.view?.title?.text, blocks: e.view?.blocks };
            else if (e.soort === 'home') {
              const m = deps.homeMelding?.(userId);
              if (m && m.gezet >= start && m.gezet !== bewaardGezet) {
                bewaardGezet = m.gezet;
                bericht = { text: m.melding, blocks: m.extraBlocks };
              }
            }
            if (bericht) deps.postvak.bewaarBericht(userId, bericht);
          } catch (err) { console.error('⚠️ App: laat antwoord niet in het postvak:', err?.message || err); }
        }
      });
      return [504, { fout: IN_BERAAD }];
    }
    if (uitkomst) return [500, { fout: OVERGEKOOKT }];

    for (const e of effecten) {
      if (e.soort === 'home') e.schermId = 'home';
      else if (e.soort === 'open' || e.soort === 'push' || e.soort === 'update') e.schermId = e.id;
      else if (e.soort === 'melding' && !e.schermId && heeftKnoppen(e.blocks)) e.schermId = `E-${willekeurig()}`;
      if (e.soort === 'dicht') schermen.sluit(sessie, e.schermId);
      else if (e.soort === 'allesDicht') schermen.sluit(sessie, schermId);
      else if (e.schermId) schermen.onthoud(sessie, e.schermId, e.soort === 'melding' ? { blocks: e.blocks } : e.view);
    }
    return [200, { effecten, ...(fouten && { fouten }) }];
  }

  // De spelroutes: elke vraag opnieuw langs magApp, want een sessie overleeft het verlies van toegang.
  async function spel(res, s, soort, body) {
    const mag = await deps.magApp(s.userId);
    if (mag === 'buitenstaander') {
      // Geen lid meer: koppeling en sessies weg en de token ingetrokken, niet pas bij een volgende login.
      // Zonder oauth (stand 'app') gaat er niets naar Slack.
      const token = deps.sessies.ontkoppel(s.userId);
      if (token) await deps.oauth?.trekIn(token);
      deps.schermen.vergeet(s.sessie);
      return nietBeschikbaar(res);
    }
    if (mag !== 'ja') return json(res, 403, { fout: POORT_DICHT });
    if (soort === 'postvak') {
      if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      const berichten = deps.postvak.postvak(s.userId);
      deps.postvak.markeerGelezen(s.userId);
      return json(res, 200, { berichten });
    }
    if (soort === 'home') {
      if (teVaak(homeTikken, s.userId, MAX_HOME, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      const [status, data] = await dispatch(s.sessie, s.userId, 'home');
      if (status !== 200) return json(res, status, data);
      let emoji = {};
      try { emoji = await deps.emoji(); } catch { /* de Home laadt ook zonder eigen emoji */ }
      return json(res, 200, { ...data, ctx: { namen: deps.namen(), emoji }, ongelezen: deps.postvak.ongelezen(s.userId) });
    }
    if (!isObject(body) || typeof body.schermId !== 'string' || !body.schermId
      || (soort === 'actie' && !(isObject(body.action) && typeof body.action.action_id === 'string'))
      || (body.state !== undefined && !isObject(body.state))) return json(res, 400, { fout: 'onjuist verzoek' });
    if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
    return json(res, ...(await dispatch(s.sessie, s.userId, soort, body.schermId, body)));
  }

  async function behandel(req, res) {
    const url = new URL(req.url, 'http://app');
    const pad = url.pathname;
    const { method } = req;
    let body;
    if (method === 'POST') {
      if (req.headers.origin !== herkomst) return json(res, 403, { fout: 'herkomst' });
      const ruw = await leesBody(req);
      if (ruw === null) return json(res, 413, { fout: 'te groot' });
      try { body = ruw ? JSON.parse(ruw) : {}; } catch { return json(res, 400, { fout: 'geen json' }); }
    }

    if (method === 'GET' && (pad === '/' || pad === '/app')) return stuur(res, 302, '', 'text/plain; charset=utf-8', { Location: '/app/' });
    if (method === 'GET' && pad.startsWith('/app/')) {
      const naam = pad.slice(5) || 'index.html';
      if (Object.hasOwn(STATISCH, naam)) {
        try { return stuur(res, 200, await fs.readFile(path.join(appDir, naam)), STATISCH[naam]); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
      }
    }

    // Zonder oauth (stand 'app') bestaat inloggen met Slack niet: die paden geven 404.
    const slackLogin = !!deps.oauth;
    if (slackLogin && method === 'POST' && pad === '/app/oauth/start') {
      // Eerst het totaal: een start die daar strandt, laat geen IP-sleutel achter, dus `starts` blijft klein.
      if (teVaak(starts, '*', MAX_STARTS_TOTAAL, UUR) || teVaak(starts, ipSleutel(clientIp(req)), MAX_STARTS, UUR)) return json(res, 429, { fout: 'te vaak' });
      const poging = deps.sessies.startPoging();
      if (!poging) return json(res, 429, { fout: 'te vaak' });
      const { pogingId, geheim } = poging;
      return json(res, 200, { url: deps.oauth.authorizeUrl(pogingId), poging: pogingId }, { 'Set-Cookie': pogingCookie(geheim) });
    }
    if (slackLogin && method === 'GET' && pad === '/app/oauth/callback') return callback(req, res, url.searchParams);
    if (slackLogin && method === 'GET' && pad === '/app/oauth/status') {
      const r = deps.sessies.haalSessie(url.searchParams.get('poging'), koekje(req, 'kg_poging'));
      return r.status === 'klaar' ? geefSessie(res, r.sessie) : json(res, 200, { status: r.status });
    }
    if (slackLogin && method === 'POST' && pad === '/app/oauth/code') {
      const { poging, code } = body ?? {};
      const r = deps.sessies.wisselCode(poging, koekje(req, 'kg_poging'), String(code ?? '').replace(/\D/g, ''));
      if (r.status === 'klaar') return geefSessie(res, r.sessie);
      return json(res, 200, r.status === 'fout' ? { status: 'fout', over: r.over } : { status: r.status });
    }

    if (pad.startsWith('/app/api/')) {
      const s = sessieVan(req, res);
      if (!s) return json(res, 401, { fout: 'niet ingelogd' });
      if (method === 'POST' && pad === '/app/api/uitloggen') {
        deps.sessies.beeindigSessie(s.sessie);
        deps.schermen.vergeet(s.sessie);
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
      if (method === 'POST' && pad === '/app/api/ontkoppel') {
        const token = deps.sessies.ontkoppel(s.userId);
        if (token) await deps.oauth?.trekIn(token);
        deps.schermen.vergeet(s.sessie);
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
      const soort = SPELROUTES[`${method} ${pad}`];
      if (soort) return spel(res, s, soort, body);
    }
    return json(res, 404, { fout: 'niet gevonden' });
  }

  const server = http.createServer((req, res) => {
    behandel(req, res).catch((err) => {
      console.error('⚠️ App:', err?.stack || err);
      if (res.headersSent) res.destroy();
      else json(res, 500, { fout: 'intern' });
    });
  });
  server.on('error', (err) => console.error('⚠️ App-server:', err.message));
  server.listen(poort, host);
  return server;
}

module.exports = { startAppServer, USER_SCOPE };
