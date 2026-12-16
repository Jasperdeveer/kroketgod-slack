// ── Pushmeldingen voor De Tempel (spec §8) ─────────────────────────────────────
// maakPush bewaart de VAPID-sleutels, de abonnementen (per lid hoogstens 10 toestellen) en de voorkeuren per soort via
// lees/schrijf (in index.js: apppush.json, mode 0o600, niet in git en niet in de backup), en verstuurt met web-push.
// De regels (De Tempel 3, F3):
//   - twaalf soorten (SOORTEN; munt, Kroketpunt, is de twaalfde), elk aan of uit per lid; standaard alles aan behalve
//     ingehaald (STANDAARD). Een bewaarde voorkeur van vóór F3 blijft gelden, een nieuwe soort krijgt zijn standaard.
//   - persoonlijk en fluister zijn altijd neutraal: persoonlijk is de ene vaste tekst (NEUTRAAL), fluister een van de
//     vaste fluisterzinnen (lib/pushteksten.js, FLUISTER); wat de aanroeper anders meegeeft, gaat niet de deur uit. Wat
//     het is, ziet het lid pas in de Tempel. De andere soorten hebben de echte tekst (index.js maakt hem met
//     lib/pushteksten.js; hoogstens 180 tekens).
//   - hoogstens 8 per lid per Amsterdamse dag, hoeveel toestellen hij ook heeft, en per soort de kap van KAP
//   - niets tussen 22:00 en 08:00 Amsterdam, en niets nagestuurd: de pushdienst bewaart een melding ook hoogstens tot 22:00
//     (de seintjesplanner in index.js probeert een seintje na de nacht zelf opnieuw, zolang het nog zin heeft)
//   - een 404 of 410 van de pushdienst: dat toestel is weg. Een andere fout: één logregel, het abonnement blijft.
// In de log komen nooit sleutels, endpoints of auth-geheimen, en ook niet welk lid het was: alleen een foutcode.
// De Amsterdamse dag en het uur komen uit Intl (het proces draait op TZ=UTC).
//
// maakTikken onthoudt in het geheugen wanneer een lid zelf iets deed (een knop, venster, commando, eigen bericht of
// reactie, in Slack of in de app). Een postvakbericht of noeming binnen 2 minuten daarna is een antwoord op die tik,
// geen melding. koppelPersoonlijk hangt de persoonlijke meldingen aan het postvak (bijNieuw) en aan nieuwe, verse
// kanaalberichten met <@lid> (opslag.op('wijziging')). Geïmporteerde, herstelde of bewerkte berichten sturen niets.
//
// DEMPING (één gebeurtenis, één push): een gebeurtenis met een eigen soort (een roof: aanval; een eerbewijs: eer; een
// fluistering: fluister) noemt het lid vaak ook in het kanaal, of zet een kopie in zijn postvak. Die mag dan niet óók
// nog een neutrale persoonlijke push geven. Elke stuur() van een andere soort dan persoonlijk legt per lid het moment
// vast, ook als hij uit staat, op de kap stuit of 's nachts valt: de gebeurtenis heeft dan haar eigen soort, en
// "uit" betekent uit. Seintje en ingehaald zijn geen gebeurtenis maar komen uit de ronde van vijf minuten (en worden op
// de kap of 's nachts steeds opnieuw geprobeerd): die dempen alleen als ze echt verstuurd zijn (DEMPT_PAS_NA_VERSTUREN).
// push.gedempt(lid, t) zegt of er sinds t − DEMP_MS zo'n push was. koppelPersoonlijk kijkt dat
// meteen na (de themapush kwam eerst) en nog eens na WACHT_MS (de themapush kwam vlak erna: de postvakkopie van een
// fluistering ontstaat bijvoorbeeld al tijdens het bezorgen, vóór de push van de fluistering zelf).

'use strict';

const { FLUISTER } = require('./pushteksten.js');

const SOORTEN = ['persoonlijk', 'fluister', 'eer', 'aanval', 'troon', 'ingehaald', 'titel', 'seintje', 'moment', 'winst', 'weekvijand', 'munt'];
// Standaard aan, behalve ingehaald (die kan vaak vallen; wie hem wil, zet hem aan).
const STANDAARD = Object.freeze(Object.fromEntries(SOORTEN.map((s) => [s, s !== 'ingehaald'])));
// Hoogstens zoveel per soort per lid per Amsterdamse dag, binnen het totaal van MAX_PER_DAG.
const KAP = Object.freeze({
  persoonlijk: 3, fluister: 3, eer: 2, aanval: 3, troon: 1, ingehaald: 1, titel: 1, seintje: 2, moment: 2, winst: 2, weekvijand: 2, munt: 3,
});
const SCHERMEN = ['kanaal', 'heiligdom', 'postvak', 'ik'];
const NEUTRAAL = 'De Kroket God heeft iets voor u';
// De enige teksten die een neutrale soort mag hebben; de eerste is de standaard.
const NEUTRALE_TEKSTEN = { persoonlijk: [NEUTRAAL], fluister: FLUISTER };
const TITEL = 'De Kroket God';
const MAX_PER_DAG = 8;
const NACHT_VAN = 22; // uur, Amsterdam
const NACHT_TOT = 8;
const MAX_TOESTELLEN = 10;
const MAX_ENDPOINT = 1024;
const MAX_TEKST = 180;
const TTL_MAX = 4 * 3600; // s: zo lang mag de pushdienst een melding voor een toestel zonder bereik bewaren
const PUSH_TIMEOUT_MS = 10_000;
const TIK_MS = 2 * 60_000; // een eigen tik telt zo lang
const VERS_MS = 10 * 60_000; // een kanaalbericht is zo lang vers genoeg voor een melding
const SAMEN_MS = 60_000; // persoonlijk: hoogstens één per minuut per lid (de tekst is toch steeds dezelfde)
const DEMP_MS = 60_000; // na een themapush zo lang geen persoonlijke push voor dat lid
const WACHT_MS = 5000; // een persoonlijke push wacht zo lang of er nog een themapush voor dezelfde gebeurtenis komt
const DEMPT_PAS_NA_VERSTUREN = new Set(['seintje', 'ingehaald']); // zie DEMPING hierboven
const TS_RE = /^\d{10}\.\d{6}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
const NOEMING_RE = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/g;
// De pushdiensten van Apple, Google (Chrome en Android), Mozilla en Microsoft. Naar een ander adres post de server
// nooit: een lid kan hem zo niet naar een willekeurige plek op internet (of naar binnen) laten posten.
const PUSHDIENSTEN = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const geldigLid = (id) => typeof id === 'string' && id !== '';

// ── De Amsterdamse klok ──
const klokken = new Map();
function amsterdamseKlok(ms, tijdzone = 'Europe/Amsterdam') {
  let f = klokken.get(tijdzone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tijdzone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    klokken.set(tijdzone, f);
  }
  const d = Object.fromEntries(f.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { dag: `${d.year}-${d.month}-${d.day}`, uur: Number(d.hour), minuut: Number(d.minute), seconde: Number(d.second) };
}

// Het VAPID-onderwerp uit PUSH_CONTACT: een mailadres (met of zonder mailto:) of een https-adres. Leeg: de
// plaatshouder. Iets anders zou web-push bij elke melding weigeren: dan één logregel bij de start, en de plaatshouder.
const PLAATSHOUDER = 'mailto:beheer@localhost';
const MAILADRES_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function vapidOnderwerp(contact, { log = console.warn } = {}) {
  const waarde = String(contact ?? '').trim();
  if (!waarde) return PLAATSHOUDER;
  if (/^https:/i.test(waarde)) {
    try { if (new URL(waarde).hostname) return waarde; } catch { /* hieronder */ }
  } else {
    const adres = waarde.replace(/^mailto:/i, '');
    if (MAILADRES_RE.test(adres)) return `mailto:${adres}`;
  }
  log(`⚠️ PUSH_CONTACT in .env is geen mailadres (mailto:) of https-adres; de pushdiensten krijgen ${PLAATSHOUDER}.`);
  return PLAATSHOUDER;
}

// Een abonnement zoals PushSubscription.toJSON() het geeft, streng nagekeken: een https-adres van een bekende
// pushdienst (zonder poort of inlog) en base64url-sleutels van de juiste lengte. Geeft alleen { endpoint, keys }, of null.
function schoonAbonnement(sub) {
  if (!isObject(sub) || !isObject(sub.keys)) return null;
  const { endpoint } = sub;
  const { p256dh, auth } = sub.keys;
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT) return null;
  let u;
  try { u = new URL(endpoint); } catch { return null; }
  const host = u.hostname;
  if (u.protocol !== 'https:' || u.port || u.username || u.password
    || !PUSHDIENSTEN.some((d) => host === d || host.endsWith(`.${d}`))) return null;
  const sleutel = (x, max, past) => typeof x === 'string' && x.length <= max && B64URL_RE.test(x)
    && past(Buffer.from(x.replace(/=+$/, ''), 'base64url').length);
  if (!sleutel(p256dh, 100, (n) => n === 65) || !sleutel(auth, 44, (n) => n >= 16)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

// { scherm, ts? } voor de service worker: een bekend scherm (anders het Heiligdom) en een ts alleen in de vorm van Slack.
function bestemming(s) {
  const naam = typeof s === 'string' ? s : s?.naam;
  const ts = isObject(s) && typeof s.ts === 'string' && TS_RE.test(s.ts) ? s.ts : undefined;
  return { scherm: SCHERMEN.includes(naam) ? naam : 'heiligdom', ...(ts && { ts }) };
}

// Een foutcode die niets verraadt: de HTTP-status van de pushdienst (een WebPushError); bij een fout met een code
// (DNS, verbinding: ENOTFOUND, ECONNREFUSED, ...) alleen die code, want hun melding noemt de host of het adres van de
// pushdienst. Anders de naam van de fout met zijn melding, op één regel (stuurtekens worden een spatie) en zonder
// adressen, hostnamen, IP-adressen of lange sleutelachtige waarden: een endpoint komt zo nooit in de log.
const opEenRegel = (t) => String(t).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');
const zonderAdressen = (t) => t
  .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, '…') // URL's
  .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?\b/gi, '…') // hostnamen en IPv4, met poort
  .replace(/\b[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}\b/gi, '…') // IPv6
  .replace(/[A-Za-z0-9_-]{20,}/g, '…');
function foutcode(err) {
  if (err?.statusCode) return `HTTP ${err.statusCode}`;
  if (err?.code) return opEenRegel(err.code).slice(0, 40);
  const naam = opEenRegel(err?.name || 'onbekend').slice(0, 40);
  const melding = typeof err?.message === 'string' ? zonderAdressen(opEenRegel(err.message)).trim().slice(0, 200) : '';
  return melding ? `${naam}: ${melding}` : naam;
}

// webpush: het web-push-module (of een belofte ervan: web-push 4 is een ES-module, index.js laadt hem met import()).
// lees() geeft wat schrijf(data) bewaarde. log: voor de ene regel bij een fout van de pushdienst.
function maakPush({
  webpush, lees, schrijf, nu = Date.now, tijdzone = 'Europe/Amsterdam', onderwerp = vapidOnderwerp(), log = console.error,
}) {
  const module = Promise.resolve(webpush);
  module.catch(() => {}); // een mislukte import meldt stuur zelf; hier geen onafgehandelde afwijzing
  const themas = new Map(); // userId → ms van de laatste push van een eigen soort (de demping, zie boven)

  // Een eigen kopie, zodat een mislukte schrijfbeurt de gelezen staat (en de cache van readJSON) niet raakt.
  function laad() {
    let d;
    try { d = JSON.parse(JSON.stringify(lees() ?? {})); } catch { d = {}; }
    if (!isObject(d)) d = {};
    for (const k of ['abonnementen', 'voorkeuren', 'teller']) if (!isObject(d[k])) d[k] = {};
    return d;
  }

  // ── VAPID: één keer gemaakt, daarna altijd dezelfde ──
  const geldigeVapid = (v) => isObject(v) && typeof v.publicKey === 'string' && typeof v.privateKey === 'string';
  let maken = null;
  async function vapid() {
    const bewaard = laad().vapid;
    if (geldigeVapid(bewaard)) return bewaard;
    maken ||= module.then((wp) => {
      const d = laad();
      if (geldigeVapid(d.vapid)) return d.vapid;
      const { publicKey, privateKey } = wp.generateVAPIDKeys();
      d.vapid = { publicKey, privateKey };
      schrijf(d);
      return d.vapid;
    }).finally(() => { maken = null; });
    return maken;
  }

  async function publiekeSleutel() {
    return (await vapid()).publicKey;
  }

  // ── Abonnementen ──
  // Een endpoint hoort bij één lid (logt een ander in op hetzelfde toestel, dan verhuist het). Een bekend toestel
  // schuift achteraan; boven de 10 valt het oudste af.
  function abonneer(userId, sub) {
    const schoon = schoonAbonnement(sub);
    if (!geldigLid(userId) || !schoon) return false;
    const d = laad();
    for (const [id, lijst] of Object.entries(d.abonnementen)) {
      const rest = (Array.isArray(lijst) ? lijst : []).filter((a) => a?.endpoint !== schoon.endpoint);
      if (rest.length) d.abonnementen[id] = rest;
      else delete d.abonnementen[id];
    }
    d.abonnementen[userId] = [...(d.abonnementen[userId] || []), { ...schoon, sinds: new Date(nu()).toISOString() }].slice(-MAX_TOESTELLEN);
    schrijf(d);
    return true;
  }

  // Haalt toestellen (endpoints) van één lid weg; geeft het aantal.
  function haalWeg(userId, endpoints) {
    const d = laad();
    const lijst = Array.isArray(d.abonnementen[userId]) ? d.abonnementen[userId] : [];
    const rest = lijst.filter((a) => !endpoints.includes(a?.endpoint));
    if (rest.length === lijst.length) return 0;
    if (rest.length) d.abonnementen[userId] = rest;
    else delete d.abonnementen[userId];
    schrijf(d);
    return lijst.length - rest.length;
  }

  const afmelden = (userId, endpoint) => geldigLid(userId) && typeof endpoint === 'string' && haalWeg(userId, [endpoint]) > 0;

  // De leden met minstens één toestel (voor de seintjesplanner: alleen voor hen loont het om te kijken).
  const metAbonnement = () => Object.entries(laad().abonnementen)
    .filter(([, lijst]) => Array.isArray(lijst) && lijst.length).map(([id]) => id);

  // Alle toestellen van een lid weg: een buitenstaander, ingetrokken sleutels, of ontkoppeld op alle toestellen.
  function vergeet(userId) {
    const d = laad();
    const n = Array.isArray(d.abonnementen[userId]) ? d.abonnementen[userId].length : 0;
    if (!Object.hasOwn(d.abonnementen, userId)) return 0;
    delete d.abonnementen[userId];
    schrijf(d);
    return n;
  }

  // ── Voorkeuren: wat het lid bewaarde, anders de standaard (STANDAARD) ──
  function voorkeurenUit(d, userId) {
    const bewaard = isObject(d.voorkeuren[userId]) ? d.voorkeuren[userId] : {};
    return Object.fromEntries(SOORTEN.map((s) => [s, typeof bewaard[s] === 'boolean' ? bewaard[s] : STANDAARD[s]]));
  }
  const voorkeuren = (userId) => voorkeurenUit(laad(), userId);

  function zetVoorkeur(userId, soort, aan) {
    if (!geldigLid(userId) || !SOORTEN.includes(soort) || typeof aan !== 'boolean') return null;
    const d = laad();
    d.voorkeuren[userId] = { ...voorkeurenUit(d, userId), [soort]: aan };
    schrijf(d);
    return voorkeurenUit(d, userId);
  }

  // ── De dagteller: per lid, op de Amsterdamse dag, in totaal (n) en per soort (per); tellers van andere dagen vallen
  // weg. Een teller van vóór F3 ({ dag, n }) telt gewoon mee in het totaal.
  function tel(userId, dag, soort, stap) {
    const d = laad();
    for (const [id, t] of Object.entries(d.teller)) if (t?.dag !== dag) delete d.teller[id];
    const oud = d.teller[userId] || {};
    const per = isObject(oud.per) ? { ...oud.per } : {};
    const n = (oud.n || 0) + stap;
    per[soort] = Math.max(0, (per[soort] || 0) + stap);
    if (!per[soort]) delete per[soort];
    if (n > 0) d.teller[userId] = { dag, n, per };
    else delete d.teller[userId];
    schrijf(d);
  }

  // Een themapush (elke soort behalve persoonlijk) in de `venster` ms vóór `sinds` (standaard DEMP_MS), of erna?
  const THEMA_BEWAAR_MS = 10 * 60_000; // langer dan elk venster dat gevraagd wordt
  function gedempt(userId, sinds, venster = DEMP_MS) {
    const t = themas.get(userId);
    return t !== undefined && t >= sinds - venster;
  }
  function onthoudThema(userId) {
    const t = nu();
    themas.set(userId, t);
    if (themas.size > 500) for (const [id, v] of themas) if (t - v > THEMA_BEWAAR_MS) themas.delete(id);
  }

  // 'verstuurd' | 'nacht' | 'dagmax' | 'uit' | 'geen-abonnement', of 'mislukt' als geen enkel toestel hem aannam
  // (dan telt hij ook niet mee). 'dagmax': het totaal van 8 of de kap van deze soort is vandaag bereikt. Gooit alleen
  // bij een onbekende soort of als web-push niet te laden is.
  async function stuur(userId, soort, tekst, scherm) {
    if (!SOORTEN.includes(soort)) throw new TypeError(`Onbekende soort melding: ${soort}`);
    if (soort !== 'persoonlijk' && !DEMPT_PAS_NA_VERSTUREN.has(soort) && geldigLid(userId)) onthoudThema(userId);
    const d = laad();
    const toestellen = Array.isArray(d.abonnementen[userId]) ? d.abonnementen[userId] : [];
    if (!toestellen.length) return 'geen-abonnement';
    if (!voorkeurenUit(d, userId)[soort]) return 'uit';
    const k = amsterdamseKlok(nu(), tijdzone);
    if (k.uur >= NACHT_VAN || k.uur < NACHT_TOT) return 'nacht';
    const t = d.teller[userId]?.dag === k.dag ? d.teller[userId] : {};
    if ((t.n || 0) >= MAX_PER_DAG || ((isObject(t.per) && t.per[soort]) || 0) >= KAP[soort]) return 'dagmax';
    // De plek vasthouden vóór het wachten: meldingen die tegelijk lopen, komen samen niet over de kap.
    tel(userId, k.dag, soort, 1);
    let gelukt = 0;
    let verlopen = [];
    try {
      const wp = await module;
      const { publicKey, privateKey } = await vapid();
      const opties = {
        vapidDetails: { subject: onderwerp, publicKey, privateKey },
        TTL: Math.min(TTL_MAX, (NACHT_VAN - k.uur) * 3600 - k.minuut * 60 - k.seconde),
        urgency: 'normal',
        timeout: PUSH_TIMEOUT_MS,
      };
      const neutraal = NEUTRALE_TEKSTEN[soort];
      const inhoud = JSON.stringify({
        titel: TITEL,
        tekst: neutraal ? (neutraal.includes(tekst) ? tekst : neutraal[0]) : String(tekst ?? '').slice(0, MAX_TEKST) || NEUTRAAL,
        soort,
        ...bestemming(scherm),
      });
      const fouten = await Promise.all(toestellen.map((a) => wp.sendNotification({ endpoint: a.endpoint, keys: a.keys }, inhoud, opties)
        .then(() => null, (err) => err || new Error('onbekend'))));
      fouten.forEach((err, i) => {
        if (!err) gelukt += 1;
        else if (err.statusCode === 404 || err.statusCode === 410) verlopen.push(toestellen[i].endpoint);
        else log(`⚠️ Push mislukt: ${foutcode(err)}`); // zonder id: ook een push die maar één lid krijgt, wijst zo niemand aan
      });
    } catch (err) {
      tel(userId, k.dag, soort, -1);
      throw err;
    }
    if (verlopen.length) haalWeg(userId, verlopen);
    if (gelukt) {
      if (DEMPT_PAS_NA_VERSTUREN.has(soort)) onthoudThema(userId);
      return 'verstuurd';
    }
    tel(userId, k.dag, soort, -1);
    return verlopen.length === toestellen.length ? 'geen-abonnement' : 'mislukt';
  }

  return { publiekeSleutel, abonneer, afmelden, vergeet, metAbonnement, voorkeuren, zetVoorkeur, stuur, gedempt };
}

// ── Eigen tikken ──
// Wie tikte er? Een knop, venster of commando (Bolt-body), of een eigen bericht of reactie (gebeurtenis). Een
// bewerking (message_changed) of een bericht van een bot telt niet.
const TIK_BODY = new Set(['block_actions', 'view_submission', 'view_closed', 'shortcut', 'message_action']);
const TIK_EVENT = new Set(['message', 'app_mention', 'reaction_added', 'reaction_removed']);
function tikkerUit(body, event) {
  if (event) {
    if (!TIK_EVENT.has(event.type) || event.bot_id || (event.type === 'message' && event.subtype === 'message_changed')) return null;
    return geldigLid(event.user) ? event.user : null;
  }
  if (typeof body?.command === 'string') return geldigLid(body.user_id) ? body.user_id : null;
  return TIK_BODY.has(body?.type) && geldigLid(body.user?.id) ? body.user.id : null;
}

function maakTikken({ nu = Date.now, venster = TIK_MS } = {}) {
  const laatst = new Map(); // userId → ms
  function tik(userId) {
    if (!geldigLid(userId)) return;
    const t = nu();
    laatst.set(userId, t);
    if (laatst.size > 500) for (const [id, v] of laatst) if (t - v >= venster) laatst.delete(id);
  }
  const recent = (userId) => laatst.has(userId) && nu() - laatst.get(userId) < venster;
  // Voor Bolt (stand slack) en de LokaleApp (stand app): telt de tik en laat alles door.
  async function middleware({ body, event, next }) {
    tik(tikkerUit(body, event));
    await next();
  }
  return { tik, recent, middleware };
}

// ── Persoonlijk ──
// Wie een nieuw, vers kanaalbericht noemt: alleen een bericht dat nieuw is voor de opslag (geen bewerking of herhaalde
// upsert), hoogstens 10 minuten oud (de import en het herstel schrijven oude berichten), en nooit de schrijver zelf.
function genoemd({ soort, bericht, nieuw }, nuMs) {
  if (soort !== 'bericht' || nieuw !== true || !isObject(bericht) || bericht.weg || !TS_RE.test(String(bericht.ts))) return [];
  if (Number(bericht.ts.split('.')[0]) * 1000 < nuMs - VERS_MS) return [];
  const tekst = `${typeof bericht.text === 'string' ? bericht.text : ''} ${bericht.blocks ? JSON.stringify(bericht.blocks) : ''}`;
  const ids = new Set([...tekst.matchAll(NOEMING_RE)].map((m) => m[1]));
  ids.delete(bericht.user);
  return [...ids];
}

// stuur(userId, 'persoonlijk', NEUTRAAL, scherm): index.js geeft stuurPush (gooit nooit, wacht nergens op).
// gedempt(userId, sinds): push.gedempt (de demping, zie boven). later(fn, ms): een timer (in de tests met de hand).
// Geeft een afmelder terug.
const nietLater = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); };
function koppelPersoonlijk({ stuur, opslag, postvak, tikken, nu = Date.now, gedempt = () => false, later = nietLater }) {
  const laatste = new Map(); // userId → ms van de laatste persoonlijke melding
  function meld(userId, scherm) {
    if (!geldigLid(userId) || tikken.recent(userId)) return;
    const begin = nu();
    if (gedempt(userId, begin)) return; // de gebeurtenis gaf al een eigen push
    later(() => {
      if (gedempt(userId, begin)) return; // de eigen push kwam vlak erna
      const t = nu();
      if (laatste.has(userId) && t - laatste.get(userId) < SAMEN_MS) return;
      laatste.set(userId, t);
      if (laatste.size > 500) for (const [id, v] of laatste) if (t - v >= SAMEN_MS) laatste.delete(id);
      stuur(userId, 'persoonlijk', NEUTRAAL, scherm);
    }, WACHT_MS);
  }
  const af = [
    postvak.bijNieuw((userId) => meld(userId, 'postvak')),
    opslag.op('wijziging', (w) => {
      const b = w.bericht;
      const draad = b?.thread_ts && b.thread_ts !== b.ts ? b.thread_ts : null;
      for (const id of genoemd(w, nu())) meld(id, { naam: 'kanaal', ...(draad && { ts: draad }) });
    }),
  ];
  return () => { for (const f of af) f(); };
}

module.exports = {
  maakPush, maakTikken, koppelPersoonlijk, schoonAbonnement, amsterdamseKlok, vapidOnderwerp,
  SOORTEN, STANDAARD, KAP, MAX_PER_DAG, SCHERMEN, NEUTRAAL, WACHT_MS, DEMP_MS,
};
