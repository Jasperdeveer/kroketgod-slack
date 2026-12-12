// Tests voor de kanaalleden in stand 'app' en het app-beheer van het dashboard (uitnodigen, nieuw lid, sleutels
// intrekken, weer toelaten). De routes van welkom en login staan in lib/appserver.test.js. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAP = fs.mkdtempSync(path.join(os.tmpdir(), 'applogin-'));
process.env.KROKET_STATE_DIR = MAP;
const sessies = require('./appsessies.js');
const { kanaalLeden, maakKanaalLeden, maakAppBeheer } = require('./applogin.js');
const { maakPasskeys } = require('./passkeys.js');
const { maakUitnodigingen } = require('./uitnodigingen.js');
const { maakNepPasskey } = require('./neppasskey.js');

const OORSPRONG = 'https://tempel.voorbeeld.nl';
test.afterEach(() => fs.rmSync(path.join(MAP, 'appsleutels.json'), { force: true }));

test('kanaalleden in stand app: members.json, open uitnodigingen en leden zonder Slack met een sleutel, min wie geweerd is', () => {
  const uit = kanaalLeden({
    leden: ['U1', 'U2'],
    open: ['U3', 'UKGAAAAAAAA'],
    metSleutel: ['UKGBBBBBBBB', 'U9', 'U1', 'UKGCCCCCCCC'],
    geweerd: { U2: { sinds: 'x' }, UKGAAAAAAAA: { sinds: 'x' }, UKGCCCCCCCC: { sinds: 'x' } },
  });
  // U9: een Slack-lid met alleen een sleutel telt niet (wie niet in members.json staat, is daar niet zomaar uit).
  assert.deepEqual(uit.sort(), ['U1', 'U3', 'UKGBBBBBBBB']);
  assert.deepEqual(kanaalLeden({ leden: ['U1'], open: [], metSleutel: [] }), ['U1']);
});

test('kanaalleden: wie weer is toegelaten telt met zijn passkey mee; een oud lid met alleen een passkey niet', () => {
  const uit = kanaalLeden({
    leden: ['UA1'],
    open: [],
    metSleutel: ['UA2', 'UA3', 'UA5'],
    toegelaten: ['UA2', 'UA4', 'UA5'],
    geweerd: { UA5: { sinds: 'x' } },
  });
  // UA3: nooit toegelaten. UA4: toegelaten, maar (nog) zonder passkey of open uitnodiging. UA5: weer geweerd.
  assert.deepEqual(uit.sort(), ['UA1', 'UA2']);
});

// Het beheer met echte appsessies, uitnodigingen en passkeys; members.json en meta.geweerd in het geheugen.
function maak({ stand = 'app', leden = { UA1: { bijnaam: 'Bitterbal' } }, geweerd = {} } = {}) {
  const st = { geweerd: structuredClone(geweerd), gesloten: [], vergeten: [], zonderPush: [], audit: [] };
  const passkeys = maakPasskeys({ rpId: 'tempel.voorbeeld.nl', oorsprong: OORSPRONG, ...sessies.deel('passkeys', []) });
  const uitnodigingen = maakUitnodigingen(sessies.deel('uitnodigingen', {}));
  const beheer = maakAppBeheer({
    stand, oorsprong: OORSPRONG, passkeys, uitnodigingen, sessies,
    leden: () => leden,
    geweerd: () => structuredClone(st.geweerd),
    zetGeweerd: (g) => { st.geweerd = structuredClone(g); },
    sluitStromen: (w) => st.gesloten.push(w),
    vergeet: (id) => st.vergeten.push(id),
    vergeetPush: (id) => st.zonderPush.push(id),
    audit: (t) => st.audit.push(t),
  });
  return { beheer, passkeys, uitnodigingen, st };
}

const geheimUit = (link) => link.split('#')[1];

test('nieuw lid: alleen in stand app; in stand slack 409 met een duidelijke reden', () => {
  const { beheer, st } = maak({ stand: 'slack' });
  const [status, data] = beheer.nieuwLid('Kroketje');
  assert.equal(status, 409);
  assert.equal(data.ok, false);
  assert.match(data.error, /stand app/);
  assert.deepEqual(sessies.ledenZonderSlack(), []);
  assert.deepEqual(st.audit, []);
});

test('nieuw lid in stand app: een UKG-id, de naam blijft bewaard, en een link naar welkom', () => {
  const { beheer, uitnodigingen, st } = maak();
  const [status, data] = beheer.nieuwLid('  Kroketje\u0007 ');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.match(data.userId, /^UKG[A-Z0-9]{8}$/);
  assert.match(data.link, /^https:\/\/tempel\.voorbeeld\.nl\/app\/welkom#[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(uitnodigingen.lees(geheimUit(data.link)), { userId: data.userId, naam: 'Kroketje' });
  assert.equal(sessies.lidZonderSlack(data.userId).naam, 'Kroketje');
  assert.deepEqual(st.vergeten, [data.userId]);
  assert.equal(st.audit.length, 1);
  assert.ok(!st.audit[0].includes(geheimUit(data.link)), 'het geheim staat niet in het audit-log');
  assert.deepEqual(beheer.nieuwLid('   ')[0], 400);
});

test('uitnodigen: een link voor een bestaand lid, met zijn naam; een geweerd lid eerst weer toelaten', () => {
  const { beheer, uitnodigingen, st } = maak({ geweerd: { UA2: { sinds: 'x' } } });
  const [status, data] = beheer.uitnodiging('UA1');
  assert.equal(status, 200);
  assert.deepEqual(uitnodigingen.lees(geheimUit(data.link)), { userId: 'UA1', naam: 'Bitterbal' });
  assert.ok(!st.audit.join(' ').includes(geheimUit(data.link)));
  const [s2, d2] = beheer.uitnodiging('UA2');
  assert.equal(s2, 409);
  assert.match(d2.error, /toelaten/i);
  for (const slecht of [undefined, '', 'u1', '__proto__', 42]) assert.equal(beheer.uitnodiging(slecht)[0], 400);
});

test('sleutels intrekken: alle sleutels en sessies van het lid weg, zijn live stromen dicht en zijn pushabonnementen weg', () => {
  const { beheer, passkeys, st } = maak();
  sessies.deel('passkeys', []).schrijf([
    { id: 'k1', userId: 'UA1', gemaakt: '2026-12-01T10:00:00.000Z', toestel: 'iPhone' },
    { id: 'k2', userId: 'UA1', gemaakt: '2026-12-02T10:00:00.000Z', toestel: 'Mac' },
    { id: 'k3', userId: 'UA2', gemaakt: '2026-12-02T10:00:00.000Z', toestel: 'Mac' },
  ]);
  const a = sessies.maakSessie('UA1').sessie;
  const b = sessies.maakSessie('UA2').sessie;
  assert.deepEqual(beheer.intrekken('UA1'), [200, { ok: true, ingetrokken: 2 }]);
  assert.deepEqual(passkeys.vanLid('UA1'), []);
  assert.equal(passkeys.vanLid('UA2').length, 1);
  assert.equal(sessies.zoekSessie(a), null);
  assert.equal(sessies.zoekSessie(b).userId, 'UA2');
  assert.deepEqual(st.gesloten, [{ userId: 'UA1' }]);
  assert.deepEqual(st.zonderPush, ['UA1']);
  assert.equal(st.audit.length, 1);
  assert.equal(beheer.intrekken('nee')[0], 400);
  assert.deepEqual(st.zonderPush, ['UA1']);
});

test('weer toelaten: uit geweerd, en een nieuwe link', () => {
  const { beheer, uitnodigingen, st } = maak({ geweerd: { UKGABCDEFGH: { sinds: 'x' }, UA2: { sinds: 'y' } } });
  sessies.voegLidZonderSlackToe('UKGABCDEFGH', 'Frikandel');
  const [status, data] = beheer.toelaten('UKGABCDEFGH');
  assert.equal(status, 200);
  assert.deepEqual(st.geweerd, { UA2: { sinds: 'y' } });
  assert.deepEqual(uitnodigingen.lees(geheimUit(data.link)), { userId: 'UKGABCDEFGH', naam: 'Frikandel' });
  assert.deepEqual(st.vergeten, ['UKGABCDEFGH']);
  // Nu mag uitnodigen weer.
  assert.equal(beheer.uitnodiging('UKGABCDEFGH')[0], 200);
});

// Het welkom zoals /app/welkom/klaar het doet (lib/applogin.js): de echte bibliotheek met een nep-passkey, en de
// uitnodiging wordt pas na de verificatie gebruikt.
async function welkomVia(passkeys, uitnodigingen, link) {
  const geheim = geheimUit(link);
  const { userId } = uitnodigingen.lees(geheim);
  const { opties, challengeId } = await passkeys.registratieOpties(userId, userId, { doel: 'welkom' });
  const sleutel = maakNepPasskey({ oorsprong: OORSPRONG });
  return passkeys.verifieerRegistratie(challengeId, userId, sleutel.registreer(opties), { alsGeldig: () => uitnodigingen.gebruik(geheim) });
}

test('weer toegelaten Slack-lid: na het welkom kanaallid, ook vóór zijn intake', async () => {
  const leden = { UA1: { bijnaam: 'Bitterbal' } };
  const { beheer, passkeys, uitnodigingen, st } = maak({ leden, geweerd: { UA2: { sinds: 'x' } } });
  const kanaal = maakKanaalLeden({ leden: () => leden, geweerd: () => st.geweerd, uitnodigingen, passkeys, sessies });
  assert.deepEqual(kanaal(), ['UA1']);
  const [status, { link }] = beheer.toelaten('UA2');
  assert.equal(status, 200);
  assert.deepEqual(sessies.toegelaten(), ['UA2']);
  assert.deepEqual(kanaal().sort(), ['UA1', 'UA2'], 'met de open uitnodiging');
  assert.equal(await welkomVia(passkeys, uitnodigingen, link), true);
  assert.deepEqual(uitnodigingen.open(), [], 'de uitnodiging is gebruikt');
  assert.deepEqual(kanaal().sort(), ['UA1', 'UA2'], 'na het welkom, vóór de intake');
  // De intake zet hem weer in members.json: dan is 'toegelaten' niet meer nodig.
  leden.UA2 = { bijnaam: 'Frikandel' };
  assert.deepEqual(kanaal().sort(), ['UA1', 'UA2']);
  assert.deepEqual(sessies.toegelaten(), []);
});

test('weer toegelaten en opnieuw gekickt: geen kanaallid meer, ook niet na het opheffen van geweerd', async () => {
  const leden = { UA1: { bijnaam: 'Bitterbal' } };
  const { beheer, passkeys, uitnodigingen, st } = maak({ leden, geweerd: { UA2: { sinds: 'x' } } });
  const kanaal = maakKanaalLeden({ leden: () => leden, geweerd: () => st.geweerd, uitnodigingen, passkeys, sessies });
  const [, { link }] = beheer.toelaten('UA2');
  assert.equal(await welkomVia(passkeys, uitnodigingen, link), true);
  assert.deepEqual(kanaal().sort(), ['UA1', 'UA2']);
  st.geweerd = { UA2: { sinds: 'y' } }; // naKick
  assert.deepEqual(kanaal(), ['UA1']);
  assert.deepEqual(sessies.toegelaten(), [], 'opgeruimd bij het lezen');
  // Zonder nieuw "Weer toelaten" telt zijn passkey niet meer, ook als hij niet meer geweerd is.
  st.geweerd = {};
  assert.deepEqual(kanaal(), ['UA1']);
});

test('een oud lid met een passkey dat nooit is toegelaten en niet in members.json staat, is geen kanaallid', () => {
  const leden = { UA1: { bijnaam: 'Bitterbal' } };
  const { passkeys, uitnodigingen, st } = maak({ leden });
  // In stand slack door het tribunaal uit members.json gehaald (geen geweerd); zijn passkey van vroeger staat er nog.
  sessies.deel('passkeys', []).schrijf([{ id: 'k9', userId: 'UA9', gemaakt: '2026-11-01T10:00:00.000Z', toestel: 'iPhone' }]);
  const kanaal = maakKanaalLeden({ leden: () => leden, geweerd: () => st.geweerd, uitnodigingen, passkeys, sessies });
  assert.deepEqual(passkeys.leden(), ['UA9']);
  assert.deepEqual(kanaal(), ['UA1']);
});

test('overzicht: per lid sleutels en sinds wanneer, een open uitnodiging, zonder Slack en geweerd', () => {
  const { beheer, uitnodigingen } = maak({ leden: { UA1: { bijnaam: 'Bitterbal' }, UA2: { bijnaam: 'Frikandel' } }, geweerd: { UA3: { sinds: 'x' } } });
  sessies.deel('passkeys', []).schrijf([
    { id: 'k1', userId: 'UA1', gemaakt: '2026-12-02T10:00:00.000Z', toestel: 'iPhone' },
    { id: 'k2', userId: 'UA1', gemaakt: '2026-12-01T10:00:00.000Z', toestel: 'Mac' },
  ]);
  const [, nieuw] = beheer.nieuwLid('Kroketje');
  uitnodigingen.maak('UA2');
  const o = beheer.overzicht();
  const per = Object.fromEntries(o.map((x) => [x.userId, x]));
  assert.deepEqual(per.UA1, { userId: 'UA1', naam: 'Bitterbal', zonderSlack: false, passkeys: 2, sinds: '2026-12-01T10:00:00.000Z', uitnodiging: null, geweerd: false });
  assert.equal(per.UA2.passkeys, 0);
  assert.equal(per.UA2.sinds, null);
  assert.match(per.UA2.uitnodiging, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual([per[nieuw.userId].naam, per[nieuw.userId].zonderSlack], ['Kroketje', true]);
  assert.equal(per.UA3.geweerd, true);
  assert.deepEqual(o.map((x) => x.naam), ['Bitterbal', 'Frikandel', 'Kroketje', 'UA3']);
});
