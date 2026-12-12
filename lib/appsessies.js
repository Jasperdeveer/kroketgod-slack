// ── iPhone-app: inlogpogingen, sessies en Slack-tokens ──────────────────────────
// Een poging is vastgemaakt aan het toestel dat 'm startte (geheim in een HttpOnly-cookie). Komt de
// Slack-callback in een andere browser terecht (iOS houdt cookies van de beginscherm-app apart van
// Safari), dan toont de callbackpagina een 6-cijferige code die in de app wordt ingetikt.
// Geheimen, codes, pogingId's en sessies staan alleen als sha256 in appsleutels.json; alleen de
// Slack-token van een lid staat leesbaar (die moet gebruikt kunnen worden). Bestand: mode 0600.
// De token van een poging komt pas in het bestand als de sessie wordt afgegeven (haalSessie of wisselCode): tot
// dan staat hij alleen in het geheugen, en een poging die nooit wordt afgegeven, laat er niets van achter.
// Inloggen zonder Slack (spec §6 en §7) bewaart in hetzelfde bestand zijn eigen delen (`deel`): de uitnodigingen
// (lib/uitnodigingen.js), de passkeys (lib/passkeys.js) en de namen van de leden zonder Slack.

'use strict';

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./state');
const { LID_ZONDER_SLACK } = require('./uitnodigingen');

const BESTAND = 'appsleutels.json';
const POGING_MS = 10 * 60 * 1000;
const SESSIE_MS = 90 * 24 * 3600 * 1000;
const VERLENG_MS = 24 * 3600 * 1000;
const MAX_FOUT = 5;
const MAX_POGINGEN = 50;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const isTekst = (x) => typeof x === 'string' && x.length > 0;
// Vergelijkt een ruwe invoer met een opgeslagen sha256; false bij niet-tekst. Constante tijd.
const klopt = (invoer, hash) => isTekst(invoer) && crypto.timingSafeEqual(Buffer.from(sha(invoer), 'hex'), Buffer.from(hash, 'hex'));

// sha(pogingId) → { token, scope, gemaakt }: de token tussen de Slack-callback en het afgeven van de sessie. Na een
// herstart is hij weg; het lid begint dan opnieuw.
const wachtend = new Map();

// Kopie, zodat een pad zonder write de gecachete staat niet verandert. De andere delen (passkeys, uitnodigingen,
// ledenZonderSlack) blijven erin staan, zodat een sessie die schrijft ze niet wist.
const laad = () => {
  const d = structuredClone(readJSON(BESTAND, {}));
  return { ...d, pogingen: d.pogingen || {}, sessies: d.sessies || {}, leden: d.leden || {} };
};

// Schrijft en ruimt verlopen pogingen en sessies op (en de wachtende tokens van pogingen die weg zijn).
function bewaar(d) {
  const nu = Date.now();
  for (const [k, p] of Object.entries(d.pogingen)) if (nu - p.gemaakt > POGING_MS) delete d.pogingen[k];
  for (const [k, s] of Object.entries(d.sessies)) if (nu - s.laatst > SESSIE_MS) delete d.sessies[k];
  for (const [k, t] of wachtend) if (nu - t.gemaakt > POGING_MS || !Object.hasOwn(d.pogingen, k)) wachtend.delete(k);
  writeJSON(BESTAND, d, 0o600);
}

// Sleutels zijn hex-hashes, dus 'constructor' of '__proto__' als invoer wordt een andere sleutel.
function zoekPoging(d, pogingId) {
  if (!isTekst(pogingId)) return null;
  const p = d.pogingen[sha(pogingId)];
  return p && Date.now() - p.gemaakt <= POGING_MS ? p : null;
}

function nieuweSessie(d, userId) {
  const sessie = crypto.randomBytes(32).toString('hex');
  d.sessies[sha(sessie)] = { userId, laatst: Date.now() };
  return sessie;
}

// Het afgeven van de sessie: nu pas wordt het lid gekoppeld. Zonder token in het geheugen (een herstart sinds de
// callback) geen sessie; de poging is dan op.
function uitgifte(d, pogingId, p) {
  const k = sha(pogingId);
  const t = wachtend.get(k);
  delete d.pogingen[k];
  if (!t) { bewaar(d); return { status: 'onbekend' }; }
  const eerder = d.leden[p.userId];
  d.leden[p.userId] = { token: t.token, scope: t.scope, gekoppeld: eerder ? eerder.gekoppeld : Date.now() };
  const sessie = nieuweSessie(d, p.userId);
  bewaar(d); // ruimt ook de token uit `wachtend` op, want de poging is weg
  return { status: 'klaar', sessie, userId: p.userId };
}

// Een nieuwe sessie voor dit lid, zoals na een geslaagde login, maar zonder Slack-koppeling of token.
// null bij een ongeldig id.
function maakSessie(userId) {
  if (!isTekst(userId)) return null;
  const d = laad();
  const sessie = nieuweSessie(d, userId);
  bewaar(d);
  return { sessie };
}

// null als er al MAX_POGINGEN levende pogingen zijn: zo blijft het bestand klein, ook onder een stormloop.
function startPoging() {
  const d = laad();
  const nu = Date.now();
  if (Object.values(d.pogingen).filter((p) => nu - p.gemaakt <= POGING_MS).length >= MAX_POGINGEN) return null;
  const pogingId = crypto.randomBytes(16).toString('hex');
  const geheim = crypto.randomBytes(32).toString('hex');
  d.pogingen[sha(pogingId)] = { geheim: sha(geheim), gemaakt: Date.now(), status: 'wacht', fout: 0 };
  bewaar(d);
  return { pogingId, geheim };
}

// true precies één keer per poging die nog op de Slack-callback wacht: een Slack-code is eenmalig, dus
// na de eerste wissel (gelukt of niet) gaat deze poging nooit meer naar Slack. Zo niet, dan hoeft er niets heen.
function neemPoging(pogingId) {
  const d = laad();
  const p = zoekPoging(d, pogingId);
  if (!p || p.status !== 'wacht' || p.gewisseld) return false;
  p.gewisseld = true;
  bewaar(d);
  return true;
}

function voltooiPoging(pogingId, { userId, token, scope } = {}, geheimUitCookie) {
  const d = laad();
  const p = zoekPoging(d, pogingId);
  if (!p || p.status !== 'wacht' || !isTekst(userId) || !isTekst(token)) return { status: 'onbekend' };
  wachtend.set(sha(pogingId), { token, scope: typeof scope === 'string' ? scope : '', gemaakt: p.gemaakt });
  p.userId = userId;
  if (klopt(geheimUitCookie, p.geheim)) {
    p.status = 'gebonden';
    bewaar(d);
    return { status: 'gebonden' };
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  p.status = 'code';
  p.code = sha(code);
  bewaar(d);
  return { status: 'code', code };
}

function haalSessie(pogingId, geheim) {
  const d = laad();
  const p = zoekPoging(d, pogingId);
  if (!p || !klopt(geheim, p.geheim)) return { status: 'onbekend' };
  if (p.status === 'gebonden') return uitgifte(d, pogingId, p);
  return { status: p.status }; // 'wacht' of 'code'
}

function wisselCode(pogingId, geheim, code) {
  const d = laad();
  const p = zoekPoging(d, pogingId);
  if (!p) return { status: 'onbekend' };
  // Beide controles altijd uitvoeren (geen vroege exit), en elke misser telt mee.
  const geheimOk = klopt(geheim, p.geheim);
  const codeOk = p.status === 'code' && klopt(code, p.code);
  if (geheimOk && codeOk) return uitgifte(d, pogingId, p);
  p.fout += 1;
  if (p.fout >= MAX_FOUT) delete d.pogingen[sha(pogingId)];
  bewaar(d);
  return p.fout >= MAX_FOUT ? { status: 'onbekend' } : { status: 'fout', over: MAX_FOUT - p.fout };
}

function zoekSessie(sessie) {
  if (!isTekst(sessie)) return null;
  const d = laad();
  const s = d.sessies[sha(sessie)];
  const nu = Date.now();
  if (!s || nu - s.laatst > SESSIE_MS) return null;
  const verlengen = nu - s.laatst > VERLENG_MS;
  if (verlengen) { s.laatst = nu; bewaar(d); }
  return { userId: s.userId, verlengen };
}

function beeindigSessie(sessie) {
  if (!isTekst(sessie)) return;
  const d = laad();
  if (delete d.sessies[sha(sessie)]) bewaar(d);
}

// Wist de koppeling en alle sessies van een lid; geeft de token terug zodat de aanroeper 'm bij Slack kan intrekken.
function ontkoppel(userId) {
  if (!isTekst(userId)) return null;
  const d = laad();
  const lid = Object.hasOwn(d.leden, userId) ? d.leden[userId] : null;
  if (!lid) return null;
  delete d.leden[userId];
  for (const [k, s] of Object.entries(d.sessies)) if (s.userId === userId) delete d.sessies[k];
  for (const [k, p] of Object.entries(d.pogingen)) if (p.userId === userId) delete d.pogingen[k];
  bewaar(d);
  return lid.token;
}

// Dashboard: valideert het Slack-id, wist de koppeling en laat de aanroeper de token intrekken (trekIn gooit niet).
async function ontkoppelLid(userId, trekIn) {
  if (typeof userId !== 'string' || !/^[UW][A-Z0-9]{2,}$/.test(userId)) return { geldig: false };
  const token = ontkoppel(userId);
  if (token) await trekIn(token);
  return { geldig: true, ontkoppeld: token !== null };
}

function gekoppeld() {
  const d = laad();
  const iso = (ms) => new Date(ms).toISOString();
  return Object.entries(d.leden).map(([userId, l]) => {
    const laatsten = Object.values(d.sessies).filter(s => s.userId === userId).map(s => s.laatst);
    return { userId, gekoppeld: iso(l.gekoppeld), laatst: laatsten.length ? iso(Math.max(...laatsten)) : null };
  });
}

function userToken(userId) {
  if (!isTekst(userId)) return null;
  const d = laad();
  return Object.hasOwn(d.leden, userId) ? d.leden[userId].token : null;
}

// Heeft dit lid de app: een levende sessie, een Slack-koppeling of een passkey? Het schrijfpunt (lib/spiegel.js)
// zet dan een privé-antwoord van de bot ook in zijn postvak.
function heeftApp(userId) {
  if (!isTekst(userId)) return false;
  const d = laad();
  const nu = Date.now();
  return Object.hasOwn(d.leden, userId)
    || Object.values(d.sessies).some((s) => s.userId === userId && nu - s.laatst <= SESSIE_MS)
    || (Array.isArray(d.passkeys) && d.passkeys.some((k) => k.userId === userId));
}

// Alle sessies van één lid weg (sleutels intrekken); de Slack-koppeling blijft. Geeft het aantal.
function beeindigSessiesVan(userId) {
  if (!isTekst(userId)) return 0;
  const d = laad();
  let n = 0;
  for (const [k, s] of Object.entries(d.sessies)) if (s.userId === userId) { delete d.sessies[k]; n += 1; }
  if (n) bewaar(d);
  return n;
}

// Een eigen deel van dit bestand voor een andere module: lees geeft een kopie (of `leeg`), schrijf vervangt het deel.
function deel(naam, leeg) {
  return {
    lees: () => laad()[naam] ?? structuredClone(leeg),
    schrijf: (waarde) => { const d = laad(); d[naam] = waarde; bewaar(d); },
  };
}

// ── Leden zonder Slack (stand 'app', spec §7) ──
// Hun naam blijft hier staan, ook nadat de uitnodiging gebruikt of verlopen is: users.info van de eigen client
// valt erop terug (via lid() in index.js) zolang het lid nog niet in members.json staat.
function voegLidZonderSlackToe(userId, naam) {
  if (typeof userId !== 'string' || !LID_ZONDER_SLACK.test(userId) || !isTekst(naam)) return false;
  const d = laad();
  d.ledenZonderSlack = { ...d.ledenZonderSlack, [userId]: { naam, sinds: new Date(Date.now()).toISOString() } };
  bewaar(d);
  return true;
}

// { naam, bijnaam, sinds } in de vorm van een lid uit members.json, of null.
function lidZonderSlack(userId) {
  if (typeof userId !== 'string' || !LID_ZONDER_SLACK.test(userId)) return null;
  const l = laad().ledenZonderSlack?.[userId];
  return l ? { naam: l.naam, bijnaam: l.naam, sinds: l.sinds } : null;
}

const ledenZonderSlack = () => Object.keys(laad().ledenZonderSlack || {});

// ── Weer toegelaten (spec §7) ──
// "Weer toelaten" in het dashboard zet een lid hier, zodat hij na het welkom met zijn passkey kanaallid is tot zijn
// intake hem weer in members.json zet (zie kanaalLeden in lib/applogin.js).
function laatToe(userId) {
  if (!isTekst(userId)) return false;
  const d = laad();
  d.toegelaten = { ...d.toegelaten, [userId]: { sinds: new Date(Date.now()).toISOString() } };
  bewaar(d);
  return true;
}

// De toegelaten leden. Wie `klaar(id)` is (weer in members.json, of opnieuw geweerd), gaat er bij het lezen uit.
function toegelaten(klaar = () => false) {
  const d = laad();
  const t = d.toegelaten || {};
  const weg = Object.keys(t).filter((id) => klaar(id));
  if (weg.length) {
    for (const id of weg) delete t[id];
    d.toegelaten = t;
    bewaar(d);
  }
  return Object.keys(t);
}

module.exports = {
  startPoging, neemPoging, voltooiPoging, haalSessie, wisselCode, zoekSessie, beeindigSessie, ontkoppel, ontkoppelLid, gekoppeld,
  userToken, maakSessie, heeftApp, beeindigSessiesVan, deel, voegLidZonderSlackToe, lidZonderSlack, ledenZonderSlack,
  laatToe, toegelaten,
  leesSleutels: laad, bewaarSleutels: bewaar,
};
