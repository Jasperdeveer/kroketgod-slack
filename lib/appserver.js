// ── iPhone-app: de tweede ingang op poort 3002 ──────────────────────────────────
// Een eigen http-listener in het botproces, alleen voor de app: de statische bestanden uit app/,
// inloggen met Slack (/app/oauth/*) en de app-API (/app/api/*). Het dashboard (3001) is hier niet
// bereikbaar. Via de Cloudflare Tunnel (cloudflared, compose.yml) staat deze poort op het open internet, daarom: een
// vaste lijst bestanden, Origin-controle op elke POST, bodies van hoogstens 64 KB, limieten op inlogpogingen (per
// IP en in totaal) en op acties per lid, alleen getoonde knoppen mogen, en een user token gaat nooit naar de
// telefoon. Een fout hier geeft 500 en wordt gelogd; het proces en het Slack-verkeer lopen door.
// Het kanaal (lezen, schrijven, bestanden, de live stroom) staat in lib/appkanaalroutes.js; /kroketgod uit de app,
// knoppen onder kanaalberichten en in het postvak, en hun response_url (/app/intern/antwoord) staan hier, want ze
// gaan door dezelfde dispatch. Elk antwoord is `private, no-store`, behalve de app-schil (`no-cache`) en de openbare,
// vaste bestanden: lettertypen, iconen, opstartschermen en de emoji (spec §13). Dat staat op één plek (cacheVoor),
// voor elk antwoord dat de server verlaat: ook dat van de kanaal- en pushroutes, de stroom en Nodes eigen 400 en 431.
// Inloggen zonder Slack (een uitnodiging plus een passkey, /app/welkom/*, /app/login/* en een paar /app/api/-routes)
// staat in lib/applogin.js. Eindigt de toegang van een lid, dan gaan zijn live stromen dicht (sluitStromen).

'use strict';

const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { maakNepClient, nieuwViewId } = require('./appclient.js');
const { draaiKeten } = require('./appregister.js');
const { actieInBlokken } = require('./appschermen.js');
const { zonderPostvak } = require('./spiegel.js');
const { maakKanaalRoutes, vanBinnen, geheimOk } = require('./appkanaalroutes.js');
const { maakLoginRoutes } = require('./applogin.js');
const { maakPushRoutes } = require('./apppushroutes.js');
const { MAX_TEKENS } = require('./kanaalacties.js');

const MAX_BODY = 64 * 1024;
const MAX_STARTS = 20; // inlogpogingen per IP (IPv6: per /64) per uur
const MAX_STARTS_TOTAAL = 120; // inlogpogingen per uur van heel internet samen
const UUR = 3600 * 1000;
const MAX_TIKKEN = 30; // acties, indieningen, sluitingen en postvakladingen per lid per minuut
const MAX_HOME = 10; // Home-ladingen per lid per minuut (elke lading draait de echte publiceerHome)
// Standladingen per lid per minuut, een eigen teller: de app laadt de stand na elke actie met effecten, dus op de
// teller van de tikken kostte één actie er twee of drie (eindreview I2). De stand leest alleen.
const MAX_STAND = 30;
const MINUUT = 60 * 1000;
const MAX_MUNT_KOPPEL = 10; // koppelpogingen vanuit de pagina in MetaMask per IP per minuut (zonder sessie)
// Wat de app bij Slack vraagt (files:write voor een foto in stand 'slack'); een token met meer wordt geweigerd.
const USER_SCOPE = 'chat:write,reactions:write,files:write';
const ANTWOORD_MS = 30 * MINUUT; // een response_url van een knop in de app: eenmalig, een halfuur
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';
const POORT_DICHT = 'Deze app is voorlopig alleen voor de Opperkroket. Wacht op het decreet dat de poort opent.';
const ZWIJGT = 'De Kroket God zwijgt. Probeer het zo nog eens.'; // Home en sluiten: opnieuw kan daar geen kwaad
// Geen "probeer opnieuw": de handler loopt nog, en een tweede tik zou hem nog eens draaien.
const IN_BERAAD = 'De Kroket God is nog in beraad. Zijn antwoord verschijnt in uw postvak.';
const OVERGEKOOKT = 'Het heilige vet is overgekookt. De Kroket God kon uw verzoek niet zegenen. Probeer het straks opnieuw.';
const TIJD_OP = Symbol('tijd op');
// De Rotte Kroket: een knop in de keuken of onder een deal drukt alleen de verrader, zijn handlanger of wie een deal kreeg. Een
// foutregel die zo'n knop noemt, geeft de minuut van zijn klik. Al deze knoppen en vensters heten in de log dus hetzelfde als de
// snipperknop die ieder lid heeft, en hun fout komt er zonder stack in (die noemt de functies van de keuken), alleen met de code.
const RK_VENSTER = /^(modal_)?rk_(snipper|keuken|deal)(_|$)/;
const rkFoutcode = (err) => err?.data?.error || err?.code || err?.name || 'onbekend';
// Een tik met een idempotentieSleutel: tien minuten onthouden per sessie, hoogstens de laatste 200.
const EENMALIG_MS = 10 * MINUUT;
const MAX_EENMALIG = 200;
const SLEUTEL_RE = /^[A-Za-z0-9_-]{8,64}$/;
const SLACK_SOORT = { actie: 'block_actions', venster: 'view_submission', dicht: 'view_closed' };
const SPELROUTES = {
  'GET /app/api/home': 'home',
  'GET /app/api/postvak': 'postvak',
  'GET /app/api/stand': 'stand',
  'POST /app/api/actie': 'actie',
  'POST /app/api/venster': 'venster',
  'POST /app/api/venster/dicht': 'dicht',
  'POST /app/api/kanaal/commando': 'commando',
};

// De vaste lijst bestanden uit app/: [type, Cache-Control] (spec §13). De schil (html, js, css, sw.js en het manifest)
// is `no-cache`, zodat een deploy meteen doorkomt; lettertypen, iconen en opstartschermen zijn openbaar en een dag
// houdbaar. /app/welkom (de uitnodiging, het geheim staat achter #) is dezelfde schil.
const SCHIL = 'no-cache';
const VAST = 'public, max-age=86400';
const JS = 'text/javascript; charset=utf-8';
const STATISCH = {
  'index.html': ['text/html; charset=utf-8', SCHIL],
  'app.js': [JS, SCHIL],
  'aanmelden.js': [JS, SCHIL],
  'navigatie.js': [JS, SCHIL],
  'installeren.js': [JS, SCHIL],
  'instellingen.js': [JS, SCHIL],
  'blokken.js': [JS, SCHIL],
  'tempellaag.js': [JS, SCHIL],
  'acties.js': [JS, SCHIL],
  'uitslag.js': [JS, SCHIL],
  'uitkomst.js': [JS, SCHIL],
  'actiescherm.js': [JS, SCHIL],
  'vandaag.js': [JS, SCHIL],
  'spelen.js': [JS, SCHIL],
  'rijk.js': [JS, SCHIL],
  'ik-tab.js': [JS, SCHIL],
  'grapjes.js': [JS, SCHIL],
  'opmaak.js': [JS, SCHIL],
  'invoer.js': [JS, SCHIL],
  'kanaal.js': [JS, SCHIL],
  'commandohulp.js': [JS, SCHIL],
  'kanaal-invoer.js': [JS, SCHIL],
  'meldingen.js': [JS, SCHIL],
  'emojikiezer.js': [JS, SCHIL],
  // De MetaMask-hulp (app/krok.html): opent in de browser van de MetaMask-app, niet in De Tempel, dus niet in de schil van sw.js.
  'krok.html': ['text/html; charset=utf-8', SCHIL],
  'krok.js': [JS, SCHIL],
  'sw.js': [JS, SCHIL],
  'app.css': ['text/css; charset=utf-8', SCHIL],
  'manifest.webmanifest': ['application/manifest+json', SCHIL],
  'icoon-180.png': ['image/png', VAST],
  'icoon-512.png': ['image/png', VAST],
  'icoon-apple-180.png': ['image/png', VAST], // ondoorzichtig, voor het beginscherm van de iPhone
  'icoon-maskable-512.png': ['image/png', VAST], // ondoorzichtig, purpose maskable in het manifest
  'fonts/DMSerifDisplay-Italic.ttf': ['font/ttf', VAST],
  'emoji-namen.json': ['application/json; charset=utf-8', VAST], // de standaard-emoji (121 KB): Het Kanaal na zijn eerste beeld, of de kiezer
};
// De opstartschermen per iPhone-formaat, altijd donker (scripts/maak-opstartschermen.js).
const OPSTART = /^opstart\/\d{3,4}x\d{3,4}\.png$/;
const statisch = (naam) => (Object.hasOwn(STATISCH, naam) ? STATISCH[naam] : OPSTART.test(naam) ? ['image/png', VAST] : null);

// Cache-Control per routeklasse, op één plek: AppAntwoord zet hem vlak voor de koppen de deur uitgaan, dus een route
// zet hem nooit zelf. Openbaar is alleen een geslaagde GET van de schil, een vast bestand of een emoji; al het andere
// (de API, de stroom, elke fout, elke POST) is `private, no-store`.
const PRIVE = 'private, no-store';
function cacheVoor(req, status) {
  if (status !== 200 || req.method !== 'GET') return PRIVE;
  let pad;
  try { pad = new URL(req.url, 'http://app').pathname; } catch { return PRIVE; }
  if (pad.startsWith('/app/emoji/')) return VAST;
  if (!pad.startsWith('/app/')) return PRIVE;
  return statisch(pad === '/app/welkom' ? 'index.html' : pad.slice(5) || 'index.html')?.[1] ?? PRIVE;
}
class AppAntwoord extends http.ServerResponse {
  writeHead(status, ...rest) {
    if (!this.headersSent) this.setHeader('Cache-Control', cacheVoor(this.req, status));
    return super.writeHead(status, ...rest);
  }
}
// Wat Node zelf zou sturen bij een verzoek dat niet te lezen is (te grote koppen, kapotte HTTP, een time-out), maar
// met dezelfde Cache-Control.
const CLIENTFOUT = { HPE_HEADER_OVERFLOW: '431 Request Header Fields Too Large', HPE_CHUNK_EXTENSIONS_OVERFLOW: '413 Payload Too Large', ERR_HTTP_REQUEST_TIMEOUT: '408 Request Timeout' };

const VASTE_KOPPEN = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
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

// Set-Cookie erbij, zonder weg te gooien wat er al staat (de verlengde sessie uit sessieVan). Een cookie met een naam
// die er al is, vervangt die (uitloggen na een verlenging: alleen de lege kg_sessie).
function cookieErbij(res, ...cookies) {
  const perNaam = new Map();
  for (const c of [res.getHeader('Set-Cookie') ?? [], cookies].flat(2)) perNaam.set(String(c).slice(0, String(c).indexOf('=')), c);
  res.setHeader('Set-Cookie', [...perNaam.values()]);
}

function stuur(res, status, inhoud, type, koppen = {}) {
  const { 'Set-Cookie': cookies, ...rest } = koppen;
  if (cookies !== undefined) cookieErbij(res, cookies);
  res.writeHead(status, { ...VASTE_KOPPEN, 'Content-Type': type, ...rest });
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

// Achter de Cloudflare Tunnel zet cloudflared het adres van de bezoeker in CF-Connecting-IP (en achteraan in
// X-Forwarded-For; wat daarvóór staat, kiest de bezoeker zelf). Die koppen tellen alleen als de verbinding van een
// vertrouwde buur komt: loopback of een privé-adres, zoals cloudflared over het compose-netwerk. Wie de poort
// rechtstreeks bereikt, kan de koppen zelf invullen; dan telt de socket. Een kop die geen IP-adres is, telt niet.
const BUREN = new net.BlockList();
for (const [adres, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]]) BUREN.addSubnet(adres, prefix, 'ipv4');
BUREN.addAddress('::1', 'ipv6');
BUREN.addSubnet('fc00::', 7, 'ipv6');
const alsIp = (x) => { const a = typeof x === 'string' ? x.trim() : ''; return net.isIP(a) ? a : null; };
function vertrouwdeBuur(ip) {
  const a = typeof ip === 'string' ? ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '') : '';
  const v = net.isIP(a);
  return v !== 0 && BUREN.check(a, v === 4 ? 'ipv4' : 'ipv6');
}
function clientIp(req) {
  const buur = req.socket.remoteAddress;
  if (!vertrouwdeBuur(buur)) return buur;
  const xff = req.headers['x-forwarded-for'];
  return alsIp(req.headers['cf-connecting-ip']) ?? alsIp(typeof xff === 'string' ? xff.split(',').pop() : undefined) ?? buur;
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

// De versie van een emojikaart: volgt de inhoud (niet de volgorde), dus een nieuwe emoji in de kluis of in Slack
// geeft vanzelf een nieuwe. Per kaart één keer uitgerekend; index.js maakt na een wijziging een nieuwe kaart.
const emojiVersies = new WeakMap();
function emojiVersie(kaart) {
  if (!emojiVersies.has(kaart)) {
    const rijen = Object.entries(kaart).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    emojiVersies.set(kaart, crypto.createHash('sha256').update(JSON.stringify(rijen)).digest('hex').slice(0, 16));
  }
  return emojiVersies.get(kaart);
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

// Leest de body als Buffer; null als hij groter is dan `max` (de rest wordt weggegooid).
function leesBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const delen = [];
    let grootte = 0;
    req.on('data', (d) => { grootte += d.length; if (grootte > max) resolve(null); else delen.push(d); });
    req.on('end', () => resolve(Buffer.concat(delen)));
    req.on('error', reject);
  });
}

// host: standaard alle adressen (in de container); de tests binden 127.0.0.1, zodat poort 0 daar echt vrij is.
function startAppServer({ poort = 3002, host, basisUrl, deps, appDir = path.join(__dirname, '..', 'app') }) {
  const herkomst = new URL(basisUrl).origin;
  // De stand, voor /app/stand (het inlogscherm) en api/ik (de tab Ik): van één plek, zodat die twee nooit verschillen.
  const stand = deps.stand ?? (deps.oauth ? 'slack' : 'app');
  const starts = new Map(); // ip → tijdstippen van starts in het afgelopen uur
  const startsTotaal = new Map(); // '*' → tijdstippen van alle starts die hun IP-budget doorkwamen
  const tikken = new Map(); // userId → tijdstippen van acties in de afgelopen minuut
  const homeTikken = new Map(); // userId → tijdstippen van Home-ladingen in de afgelopen minuut
  const standTikken = new Map(); // userId → tijdstippen van standladingen in de afgelopen minuut
  const bezig = new Set(); // sessies met een lopende dispatch
  const antwoordTokens = new Map(); // token → { userId, doel, tot }: de response_url's van knoppen in de app
  const eenmalig = new Map(); // sessie → Map(idempotentieSleutel → { tot, antwoord }), oudste eerst
  const muntKoppelTikken = new Map(); // IP → tijdstippen van POST /app/munt/koppel in de afgelopen minuut

  // Eerst het budget van het IP; alleen een start die daar door mag, telt mee voor het totaal. Zo houdt één IP de
  // rest niet een uur buiten. Strandt een start op het totaal, dan telt hij ook voor zijn IP niet.
  function startTeVaak(req) {
    const ip = ipSleutel(clientIp(req));
    if (teVaak(starts, ip, MAX_STARTS, UUR)) return true;
    if (!teVaak(startsTotaal, '*', MAX_STARTS_TOTAAL, UUR)) return false;
    const t = starts.get(ip);
    t.pop();
    if (!t.length) starts.delete(ip);
    return true;
  }

  // Een tik die de app opnieuw stuurt (na een uitgebleven antwoord, met dezelfde idempotentieSleutel): zolang de
  // eerste loopt 409 nog_bezig, daarna zijn eindantwoord. Alleen een tik die echt draaide (dispatch roept
  // volg.gestart), wordt onthouden; een weigering vooraf (bezig, verlopen, niet getoond) niet, die mag later gewoon.
  // Alles tussen het opzoeken en gestart is synchroon, dus twee gelijke tikken kunnen niet allebei draaien.
  // Een 504 is geen eindantwoord: dispatch geeft via volg.laat het antwoord van zodra de handler klaar is, en tot dan
  // blijft de tik lopend (409 nog_bezig). Gooit dispatch zelf na de start, dan is het eindantwoord 500 intern: geen
  // tweede uitvoering, en de app laat de sleutel los.
  async function eenmaal(sessie, sleutel, voerUit) {
    if (sleutel === undefined) return voerUit(undefined);
    const nu = Date.now();
    for (const [s, lijst] of eenmalig) {
      for (const [k, v] of lijst) { if (v.tot > nu) break; lijst.delete(k); }
      if (!lijst.size) eenmalig.delete(s);
    }
    const eerder = eenmalig.get(sessie)?.get(sleutel);
    if (eerder) return eerder.antwoord ?? [409, { fout: 'nog_bezig' }];
    let item;
    let later = false;
    const volg = {
      gestart() {
        item = { tot: nu + EENMALIG_MS, antwoord: null };
        if (!eenmalig.has(sessie)) eenmalig.set(sessie, new Map());
        const lijst = eenmalig.get(sessie).set(sleutel, item);
        if (lijst.size > MAX_EENMALIG) lijst.delete(lijst.keys().next().value);
      },
      laat(eind) {
        later = true;
        const it = item;
        eind.then((a) => { if (it) it.antwoord = a; }, () => { if (it) it.antwoord = [500, { fout: OVERGEKOOKT }]; });
      },
    };
    let r;
    try { r = await voerUit(volg); } catch (err) {
      if (item) item.antwoord = [500, { fout: 'intern' }]; // zoals behandel hem zo meteen geeft
      throw err;
    }
    if (item && !later) item.antwoord = r;
    return r;
  }

  // ── response_url: een interne route op loopback ──
  // Het bewijs in de URL is een HMAC van de token met het procesgeheim, niet het geheim zelf: de URL kan in
  // private_metadata van een venster naar de telefoon gaan.
  const bewijs = (token) => crypto.createHmac('sha256', String(deps.procesGeheim || '')).update(`antwoord:${token}`).digest('hex');
  function antwoordUrl(userId, doel) {
    const nu = Date.now();
    for (const [t, a] of antwoordTokens) if (a.tot <= nu) antwoordTokens.delete(t);
    const token = crypto.randomBytes(16).toString('hex');
    antwoordTokens.set(token, { userId, doel: { bron: doel.bron, id: doel.id }, tot: nu + ANTWOORD_MS });
    return `http://127.0.0.1:${server.address().port}/app/intern/antwoord/${token}?k=${bewijs(token)}`;
  }

  // Wat een handler via respond of de response_url terugstuurt. In het postvak vervangt replace_original het item
  // en haalt delete_original het weg. Een kanaalbericht verandert niet door de knop van één lid: daar wordt het
  // antwoord een nieuw postvakbericht, en delete_original doet niets.
  function beantwoord(userId, doel, m) {
    const bericht = { text: m.text, blocks: m.blocks };
    if (m.delete_original) {
      if (doel.bron === 'postvak') deps.postvak.verwijder(userId, doel.id);
      return;
    }
    if (m.replace_original && doel.bron === 'postvak') { deps.postvak.vervang(userId, doel.id, bericht); return; }
    if (m.text || m.blocks) deps.postvak.bewaarBericht(userId, bericht);
  }

  // Een antwoord van respond ook naar Slack (stand 'slack'), zoals een eigen postEphemeral via de nep-client: meteen,
  // één per respond en op volgorde, ook als de app intussen een 504 kreeg. Gemarkeerd zodat het niet nog eens in het
  // postvak komt. De app wacht er niet op.
  function antwoordNaarSlack(userId, m) {
    if (!deps.slackRij) return;
    const args = structuredClone({ channel: deps.kanaalId, user: userId, text: m.text, ...(m.blocks && { blocks: m.blocks }) });
    zonderPostvak.add(args);
    Promise.resolve().then(() => deps.slackRij(() => deps.echteClient.chat.postEphemeral(args)))
      .catch((err) => console.warn('App → Slack (antwoord van respond) mislukt:', err.data?.error || err.message));
  }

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
  // soort: 'home' | 'actie' | 'venster' | 'dicht' | 'commando'. Een actie met `invoer.doel` komt van een knop onder
  // een kanaalbericht of in het postvak: die mag als hij in de blokken van dat bericht staat. Geeft [status, data]. Wat een handler het lid
  // toont, komt terug als effecten; elk scherm daarin wordt onthouden, zodat alleen getoonde knoppen
  // later mogen. Eén dispatch tegelijk per sessie; na timeoutMs geeft hij 504, en bij een actie of
  // venster gaat wat de handler daarna nog toont naar het postvak (rulings T11-a en T11-b).
  async function dispatch(sessie, userId, soort, schermId, invoer = {}) {
    if (bezig.has(sessie)) return [409, { fout: 'bezig' }];
    const start = Date.now();
    const { schermen } = deps;
    const { doel } = invoer;
    const zonderScherm = soort === 'home' || soort === 'commando' || !!doel;
    const view = zonderScherm ? null : schermen.scherm(sessie, schermId);
    if (soort === 'dicht') {
      schermen.sluit(sessie, schermId);
      // Zoals Slack: view_closed alleen voor een venster dat erom vroeg.
      if (!view?.notify_on_close) return [200, { effecten: [{ soort: 'dicht', schermId }] }];
    } else if (!zonderScherm && (!view || (soort === 'venster' && view.type !== 'modal'))) {
      return [410, { fout: 'verlopen' }];
    }
    const action = soort === 'actie' ? schoneActie(invoer.action) : undefined;
    if (action && !(doel ? actieInBlokken(doel.blocks, action) : schermen.magActie(sessie, schermId, action))) return [403, { fout: 'niet getoond' }];
    const state = doel ? undefined : soort === 'venster' ? invoer.state ?? {} : soort === 'actie' ? invoer.state : undefined;
    if (soort === 'venster') {
      // Een waarde buiten de grenzen van een getoond veld: de foutregel onder dat veld, zoals Slack hem bij
      // Verstuur zelf geeft. De handler draait niet.
      const veldFouten = schermen.veldFouten(sessie, schermId, state);
      if (veldFouten) return [200, { effecten: [], fouten: veldFouten }];
    }
    if (state !== undefined && !schermen.magIndienen(sessie, schermId, state, soort === 'venster')) return [403, { fout: 'niet getoond' }];

    // De body zoals Slack hem stuurt; view-velden alleen uit het opgeslagen scherm, nooit van de telefoon.
    const melding = !zonderScherm && schermId.startsWith('E-');
    const body = soort === 'commando' ? invoer.command
      : { type: SLACK_SOORT[soort], user: { id: userId }, team: { id: deps.teamId }, trigger_id: `app.${willekeurig()}` };
    if (doel) {
      // Zoals Slack bij een knop onder een bericht: het bericht, het kanaal, de container en een response_url.
      body.channel = { id: deps.kanaalId };
      body.message = doel.message;
      body.container = doel.container;
      body.response_url = antwoordUrl(userId, doel);
    } else if (melding) body.channel = { id: deps.kanaalId };
    else if (view) {
      const { type, callback_id, private_metadata, blocks, notify_on_close } = view;
      body.view = kopie({ id: schermId, type, callback_id, private_metadata, blocks, notify_on_close, state: { values: state ?? {} } });
    }
    if (action) {
      if (!doel) body.container = melding ? { type: 'message', is_ephemeral: true } : { type: 'view', view_id: schermId };
      body.actions = [action];
    }

    // Na een tik krijgt ook Slack het privé-antwoord (en hieronder de Home); alleen de Home bekijken stuurt niets.
    const { client, effecten } = maakNepClient(deps.echteClient, userId, soort === 'home' ? undefined : deps.slackRij);
    if (soort === 'dicht') effecten.push({ soort: 'dicht', schermId }); // al gesloten; de handler volgt
    let geackt = false;
    let fouten;
    const vervangen = new Set(); // respond-meldingen die een latere replace_original of delete_original wegnam
    let vorigRespond = null;
    // Alleen bij indienen zegt ack iets; de eerste telt. Sluit de ack het venster, dan meteen: zoals in
    // Slack, ook als de handler daarna gooit of hangt (anders kan een tweede tik hem nog eens draaien).
    // Een commando met een tekst in ack: zoals Slack, een privé-antwoord.
    const ack = async (a) => {
      if (geackt) return;
      if (soort === 'commando') { geackt = true; if (a) await respond(a); return; }
      if (soort !== 'venster') return;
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
      if (!m.delete_original) antwoordNaarSlack(userId, m);
      if (doel) {
        if (doel.bron === 'postvak' && (m.delete_original || m.replace_original)) { beantwoord(userId, doel, m); return; }
        if (!m.delete_original) effecten.push({ soort: 'melding', text: m.text, blocks: m.blocks });
        return;
      }
      if (soort === 'commando') {
        // Het wachtritueel: een volgend antwoord met replace_original vervangt het vorige.
        if ((m.replace_original || m.delete_original) && vorigRespond) vervangen.add(vorigRespond);
        vorigRespond = null;
        if (m.delete_original) return;
        vorigRespond = { soort: 'melding', text: m.text, blocks: m.blocks };
        effecten.push(vorigRespond);
        return;
      }
      if (m.delete_original) { if (melding) effecten.push({ soort: 'dicht', schermId }); return; }
      effecten.push({ soort: 'melding', text: m.text, blocks: m.blocks, ...(melding && m.replace_original && { schermId }) });
    };
    const say = (m) => client.chat.postMessage({ channel: deps.kanaalId, ...(typeof m === 'string' ? { text: m } : m) });
    const args = soort === 'commando'
      ? { ack, command: body, body, payload: body, client, respond, say, context: { botUserId: deps.botUserId, teamId: deps.teamId }, logger: console }
      : { ack, body, action, payload: action ?? body.view, view: body.view, client, respond, context: { botUserId: deps.botUserId, teamId: deps.teamId }, logger: console };
    // Zoals Bolt: listeners van één registratie aaneen via next; registraties na elkaar.
    const ketens = soort === 'home' ? [] : soort === 'commando' ? deps.register.commando(body.command)
      : action ? deps.register.acties(action.action_id, action.block_id) : deps.register.views(view.callback_id, body.type);
    const werk = soort === 'home' ? async () => deps.publiceerHome(client, userId) : async () => {
      for (const keten of ketens) await draaiKeten(keten, args);
      await ack(); // nooit ge-ackt telt als een kale ack: het venster gaat dicht
    };

    const id = soort === 'home' || soort === 'commando' ? null : action?.action_id ?? view.callback_id;
    const rk = RK_VENSTER.test(id ?? '');
    const wat = soort === 'home' ? 'Home' : soort === 'commando' ? body.command : rk ? 'rk_venster' : `${soort} ${id}`;
    const ms = deps.timeoutMs ?? 20_000;
    bezig.add(sessie);
    invoer.volg?.gestart(); // vanaf hier draait de tik (zie eenmaal)
    let timer;
    const klaar = werk().then(() => false, (err) => { console.error(`⚠️ App: ${wat} faalde:`, rk ? rkFoutcode(err) : err?.stack || err); return true; });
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
          if (vervangen.has(e)) continue;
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
      // Het eindantwoord voor een herhaling met dezelfde sleutel, zodra de handler klaar is (na het postvak hierboven):
      // wat hij liet zien, staat al in het postvak, dus geen effecten; faalde hij, dan 500.
      invoer.volg?.laat(klaar.then((faalde) => (faalde ? [500, { fout: OVERGEKOOKT }] : [200, { effecten: [] }])));
      return [504, { fout: IN_BERAAD }];
    }
    if (uitkomst) return [500, { fout: OVERGEKOOKT }];

    const zichtbaar = effecten.filter((e) => !vervangen.has(e));
    for (const e of zichtbaar) {
      if (e.soort === 'home') e.schermId = 'home';
      else if (e.soort === 'open' || e.soort === 'push' || e.soort === 'update') e.schermId = e.id;
      else if (e.soort === 'melding' && !e.schermId && heeftKnoppen(e.blocks)) e.schermId = `E-${willekeurig()}`;
      if (e.soort === 'dicht') schermen.sluit(sessie, e.schermId);
      else if (e.soort === 'allesDicht') schermen.sluit(sessie, schermId);
      else if (e.schermId) schermen.onthoud(sessie, e.schermId, e.soort === 'melding' ? { blocks: e.blocks } : e.view);
    }
    return [200, { effecten: zichtbaar, ...(fouten && { fouten }) }];
  }

  // Alles van een lid weg, op al zijn toestellen: een buitenstaander (toegang) en ontkoppelen in de app. De koppeling en
  // al zijn sessies, en de token ingetrokken (zonder oauth, stand 'app', gaat er niets naar Slack). Zonder koppeling
  // (alleen passkey-sessies) doet ontkoppel niets: dan de sessies apart. Daarna de schermen van deze sessie, al zijn
  // stromen en al zijn pushabonnementen.
  async function allesWeg(s) {
    const token = deps.sessies.ontkoppel(s.userId);
    if (token) await deps.oauth?.trekIn(token);
    else deps.sessies.beeindigSessiesVan(s.userId);
    deps.schermen.vergeet(s.sessie);
    sluitStromen({ userId: s.userId });
    deps.push?.vergeet(s.userId);
  }

  // Elke vraag achter de sessie opnieuw langs magApp, want een sessie overleeft het verlies van toegang. Geeft
  // true als het mag; anders is het antwoord al gestuurd.
  async function toegang(res, s) {
    const mag = await deps.magApp(s.userId);
    if (mag === 'buitenstaander') {
      // Geen lid meer: alles weg, niet pas bij een volgende login.
      await allesWeg(s);
      nietBeschikbaar(res);
      return false;
    }
    if (mag !== 'ja') { json(res, 403, { fout: POORT_DICHT }); return false; }
    return true;
  }

  // Een knop onder een kanaalbericht ({ bron: 'bericht', ts }) of in het postvak ({ bron: 'postvak', id }): het
  // bericht moet er (nog) zijn, en de knop moet in zijn blokken staan (dat toetst dispatch).
  async function knopOnderBericht(res, s, body, sleutel) {
    const goed = isObject(body.action) && typeof body.action.action_id === 'string'
      && ((body.bron === 'bericht' && typeof body.ts === 'string') || (body.bron === 'postvak' && typeof body.id === 'string'));
    if (!goed) return json(res, 400, { fout: 'onjuist verzoek' });
    if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
    let doel;
    if (body.bron === 'bericht') {
      const m = deps.opslag?.haal(body.ts);
      if (!m || m.weg) return json(res, 410, { fout: 'verlopen' });
      doel = {
        bron: 'bericht', blocks: m.blocks, message: deps.opslag.slackVorm(m),
        container: { type: 'message', message_ts: m.ts, channel_id: deps.kanaalId, is_ephemeral: false },
      };
    } else {
      const item = deps.postvak.bericht(s.userId, body.id);
      if (!item) return json(res, 410, { fout: 'verlopen' });
      const ms = Date.parse(item.tijd);
      const ts = `${Math.floor(ms / 1000)}.${String((ms % 1000) * 1000).padStart(6, '0')}`;
      doel = {
        bron: 'postvak', id: item.id, blocks: item.blocks,
        message: { type: 'message', ts, text: item.text, ...(item.blocks && { blocks: item.blocks }) },
        container: { type: 'ephemeral', message_ts: ts, channel_id: deps.kanaalId, is_ephemeral: true },
      };
    }
    return json(res, ...(await eenmaal(s.sessie, sleutel, (volg) => dispatch(s.sessie, s.userId, 'actie', null, { action: body.action, doel, volg }))));
  }

  // /kroketgod uit de app, door dezelfde handler als in Slack; respond komt terug als melding.
  async function commando(res, s, body, sleutel) {
    if (!isObject(body) || typeof body.tekst !== 'string') return json(res, 400, { fout: 'onjuist verzoek' });
    if ([...body.tekst].length > MAX_TEKENS) return json(res, 413, { fout: 'te_lang' });
    if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
    const command = {
      command: '/kroketgod', text: body.tekst.trim().replace(/^\/kroketgod(\s+|$)/i, ''),
      user_id: s.userId, team_id: deps.teamId, channel_id: deps.kanaalId, channel_name: deps.kanaalNaam,
      trigger_id: `app.${willekeurig()}`,
    };
    return json(res, ...(await eenmaal(s.sessie, sleutel, (volg) => dispatch(s.sessie, s.userId, 'commando', null, { command, volg }))));
  }

  // De spelroutes.
  async function spel(res, s, soort, body, url) {
    if (!(await toegang(res, s))) return undefined;
    // Een eigen tik: wat de handler het lid daarna in het postvak legt, is een antwoord, geen pushmelding.
    if (soort !== 'home' && soort !== 'postvak' && soort !== 'stand') deps.tik?.(s.userId);
    // Een actie of /kroketgod kan een idempotentieSleutel meekrijgen (één per tik, zie eenmaal).
    const sleutel = soort === 'actie' || soort === 'commando' ? body?.idempotentieSleutel : undefined;
    if (sleutel !== undefined && !(typeof sleutel === 'string' && SLEUTEL_RE.test(sleutel))) return json(res, 400, { fout: 'onjuist verzoek' });
    if (soort === 'commando') return commando(res, s, body, sleutel);
    if (soort === 'actie' && isObject(body) && body.bron !== undefined) return knopOnderBericht(res, s, body, sleutel);
    if (soort === 'postvak') {
      if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      const berichten = deps.postvak.postvak(s.userId);
      deps.postvak.markeerGelezen(s.userId);
      return json(res, 200, { berichten });
    }
    // De stand van het lid voor De Tempel 2.0 (lib/appstand.js): alleen lezen, dus geen dispatch en geen scherm.
    if (soort === 'stand') {
      if (teVaak(standTikken, s.userId, MAX_STAND, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      return json(res, 200, { stand: deps.appStand(s.userId) });
    }
    if (soort === 'home') {
      if (teVaak(homeTikken, s.userId, MAX_HOME, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      const [status, data] = await dispatch(s.sessie, s.userId, 'home');
      if (status !== 200) return json(res, status, data);
      // De emojikaart alleen als de app een andere versie heeft (?emojiVersie=). Lukt het ophalen niet, dan geen
      // kaart en geen versie: de app houdt wat hij had.
      let emoji = null;
      try { emoji = await deps.emoji(); } catch { /* de Home laadt ook zonder eigen emoji */ }
      const ctx = { namen: deps.namen() };
      if (isObject(emoji)) {
        ctx.emojiVersie = emojiVersie(emoji);
        if (ctx.emojiVersie !== url.searchParams.get('emojiVersie')) ctx.emoji = emoji;
      }
      return json(res, 200, { ...data, ctx, ongelezen: deps.postvak.ongelezen(s.userId) });
    }
    if (!isObject(body) || typeof body.schermId !== 'string' || !body.schermId
      || (soort === 'actie' && !(isObject(body.action) && typeof body.action.action_id === 'string'))
      || (body.state !== undefined && !isObject(body.state))) return json(res, 400, { fout: 'onjuist verzoek' });
    if (teVaak(tikken, s.userId, MAX_TIKKEN, MINUUT)) return json(res, 429, { fout: 'te_snel' });
    // Alleen wat dispatch van de telefoon mag lezen: een meegestuurd `doel` of `volg` telt niet.
    const invoer = { action: body.action, state: body.state };
    return json(res, ...(await eenmaal(s.sessie, sleutel, (volg) => dispatch(s.sessie, s.userId, soort, body.schermId, { ...invoer, volg }))));
  }

  const kanaal = deps.opslag && deps.kanaalActies
    ? maakKanaalRoutes({ deps, json, stuur, vasteKoppen: VASTE_KOPPEN, toegang, leesBody, teVaak })
    : null;
  const sluitStromen = kanaal ? kanaal.sluitStromen : () => {};
  const login = deps.passkeys && deps.uitnodigingen
    ? maakLoginRoutes({
      deps, json, toegang, teVaak, koekje, sessieCookie, cookieErbij, nietBeschikbaar,
      ipVan: (req) => ipSleutel(clientIp(req)), poortDicht: POORT_DICHT, oorsprong: herkomst, stand,
    })
    : null;
  const push = deps.push ? maakPushRoutes({ deps, json, toegang, teVaak }) : null;

  // De response_url van een knop in de app: alleen van binnen, met het bewijs, en maar één keer.
  function antwoord(req, res, token, k, body) {
    if (!vanBinnen(req) || !deps.procesGeheim || !geheimOk(k, bewijs(token))) return json(res, 403, { fout: 'verboden' });
    const a = antwoordTokens.get(token);
    antwoordTokens.delete(token);
    if (!a || a.tot <= Date.now()) return json(res, 410, { fout: 'verlopen' });
    if (!isObject(body)) return json(res, 400, { fout: 'onjuist verzoek' });
    beantwoord(a.userId, a.doel, body);
    return json(res, 200, { ok: true });
  }

  async function behandel(req, res) {
    const url = new URL(req.url, 'http://app');
    const pad = url.pathname;
    const { method } = req;
    const intern = pad.startsWith('/app/intern/');
    let body;
    // De foto leest zijn eigen (grotere) body, pas na sessie en toegang.
    if (method === 'POST' && !(kanaal && pad === '/app/api/kanaal/foto')) {
      // Een POST van binnen (de response_url) heeft geen Origin; daar toetst het bewijs.
      if (!intern && req.headers.origin !== herkomst) return json(res, 403, { fout: 'herkomst' });
      const ruw = await leesBody(req);
      if (ruw === null) return json(res, 413, { fout: 'te groot' });
      try { body = ruw.length ? JSON.parse(ruw.toString('utf8')) : {}; } catch { return json(res, 400, { fout: 'geen json' }); }
    } else if (method === 'POST' && req.headers.origin !== herkomst) return json(res, 403, { fout: 'herkomst' });

    if (method === 'POST' && pad.startsWith('/app/intern/antwoord/')) {
      return antwoord(req, res, pad.slice('/app/intern/antwoord/'.length), url.searchParams.get('k'), body);
    }
    // Kroketpunt: koppelen vanuit de pagina in MetaMask (app/krok.html). Zonder sessie (de browser van MetaMask heeft er
    // geen): de eenmalige code en de handtekening bewijzen wie het is (index.js muntKoppelViaMetaMask). Per IP begrensd.
    if (method === 'POST' && pad === '/app/munt/koppel' && deps.muntKoppel) {
      if (teVaak(muntKoppelTikken, ipSleutel(clientIp(req)), MAX_MUNT_KOPPEL, MINUUT)) return json(res, 429, { fout: 'te_snel' });
      if (!isObject(body)) return json(res, 400, { fout: 'onjuist verzoek' });
      const u = await deps.muntKoppel({ code: body.code, adres: body.adres, handtekening: body.handtekening });
      return json(res, 200, { ok: !!(u && u.ok), tekst: String((u && u.tekst) || '') });
    }
    if (kanaal && await kanaal.openbaar(req, res, method, pad, url)) return undefined;

    if (method === 'GET' && (pad === '/' || pad === '/app')) return stuur(res, 302, '', 'text/plain; charset=utf-8', { Location: '/app/' });
    // De stand voor wie nog niet ingelogd is: het inlogscherm toont "Log in met Slack" alleen in stand slack.
    if (method === 'GET' && pad === '/app/stand') return json(res, 200, { stand });
    if (method === 'GET' && pad.startsWith('/app/')) {
      const naam = pad === '/app/welkom' ? 'index.html' : pad.slice(5) || 'index.html';
      const bestand = statisch(naam);
      if (bestand) {
        const [type] = bestand; // de Cache-Control zet cacheVoor
        const koppen = naam === 'sw.js' ? { 'Service-Worker-Allowed': '/app/' } : {};
        try { return stuur(res, 200, await fs.readFile(path.join(appDir, naam)), type, koppen); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
      }
    }

    // Zonder oauth (stand 'app') bestaat inloggen met Slack niet: die paden geven 404.
    const slackLogin = !!deps.oauth;
    if (slackLogin && method === 'POST' && pad === '/app/oauth/start') {
      if (startTeVaak(req)) return json(res, 429, { fout: 'te vaak' });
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

    if (login && await login.openbaar(req, res, method, pad, body)) return undefined;

    if (pad.startsWith('/app/api/')) {
      const s = sessieVan(req, res);
      if (!s) return json(res, 401, { fout: 'niet ingelogd' });
      if (method === 'POST' && pad === '/app/api/uitloggen') {
        deps.sessies.beeindigSessie(s.sessie);
        deps.schermen.vergeet(s.sessie);
        sluitStromen({ sessie: s.sessie });
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
      if (method === 'POST' && pad === '/app/api/ontkoppel') {
        await allesWeg(s); // ook zonder koppeling alle sessies, want alle stromen en alle toestellen gaan mee
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
      if (login && await login.api(req, res, s, method, pad, body)) return undefined;
      if (push && await push.api(req, res, s, method, pad, body)) return undefined;
      const soort = SPELROUTES[`${method} ${pad}`];
      if (soort && (soort !== 'commando' || kanaal)) return spel(res, s, soort, body, url);
      if (kanaal && await kanaal.api(req, res, s, method, pad, url, body)) return undefined;
    }
    return json(res, 404, { fout: 'niet gevonden' });
  }

  const server = http.createServer({ ServerResponse: AppAntwoord }, (req, res) => {
    behandel(req, res).catch((err) => {
      console.error('⚠️ App:', err?.stack || err);
      if (res.headersSent) res.destroy();
      else json(res, 500, { fout: 'intern' });
    });
  });
  server.on('clientError', (err, socket) => {
    if (!socket.writable || socket.bytesWritten > 0) { socket.destroy(); return; }
    socket.end(`HTTP/1.1 ${CLIENTFOUT[err.code] ?? '400 Bad Request'}\r\nCache-Control: ${PRIVE}\r\nConnection: close\r\n\r\n`);
  });
  server.on('error', (err) => console.error('⚠️ App-server:', err.message));
  server.listen(poort, host);
  server.sluitStromen = sluitStromen; // voor het dashboard: sleutels intrekken, ontkoppelen, een kick
  return server;
}

// De eigen emoji van de werkruimte voor deps.emoji, als { naam: url } met aliassen opgelost: https (Slack), of in stand
// 'app' de kluis van de eigen client (app/opmaak.js maakt daar /app/emoji/<naam> van). Een dag bewaard. Mislukt
// lijst() (emoji.list), dan null: de Home stuurt dan geen kaart en geen versie, en de app houdt de emoji die hij al
// had. Na een uur opnieuw. vergeet() na een wijziging in de kluis.
function maakEmojiKaart({ lijst, nu = Date.now, log = console.warn }) {
  let poging = null; // { tot, belofte }
  function haal() {
    if (poging && nu() < poging.tot) return poging.belofte;
    const mijn = { tot: nu() + 24 * UUR };
    mijn.belofte = new Promise((klaar) => klaar(lijst())).then(({ emoji = {} } = {}) => {
      const uit = {};
      for (const [naam, w] of Object.entries(emoji)) {
        const url = String(w).startsWith('alias:') ? emoji[w.slice(6)] : w;
        if (typeof url === 'string' && (url.startsWith('https://') || /^http:\/\/127\.0\.0\.1:\d+\/app\/emoji\//.test(url))) uit[naam] = url;
      }
      return uit;
    }).catch((err) => {
      log(`⚠️ Emoji ophalen mislukt: ${String(err?.data?.error || err?.message || err).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')}`);
      mijn.tot = Math.min(mijn.tot, nu() + UUR);
      return null;
    });
    poging = mijn;
    return mijn.belofte;
  }
  return { haal, vergeet: () => { poging = null; } };
}

module.exports = { startAppServer, USER_SCOPE, leesBody, clientIp, maakEmojiKaart };
