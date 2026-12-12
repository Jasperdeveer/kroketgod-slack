// Tests voor inlogpogingen, sessies en tokens van de iPhone-app. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAP = fs.mkdtempSync(path.join(os.tmpdir(), 'appsessies-'));
process.env.KROKET_STATE_DIR = MAP;
const A = require('./appsessies.js');

const BESTAND = path.join(MAP, 'appsleutels.json');
const DAG = 24 * 3600 * 1000;
const echteNu = Date.now;
test.afterEach(() => { Date.now = echteNu; fs.rmSync(BESTAND, { force: true }); });
const klok = (ms) => { Date.now = () => ms; };

const lid = { userId: 'U1', token: 'xoxp-geheim-token', scope: 'chat:write' };

test('poging met juist cookie wordt gebonden en levert een sessie op', () => {
  const { pogingId, geheim } = A.startPoging();
  assert.deepEqual(A.haalSessie(pogingId, geheim), { status: 'wacht' });
  assert.deepEqual(A.voltooiPoging(pogingId, lid, geheim), { status: 'gebonden' });
  const r = A.haalSessie(pogingId, geheim);
  assert.equal(r.status, 'klaar');
  assert.equal(r.userId, 'U1');
  assert.equal(A.zoekSessie(r.sessie).userId, 'U1');
  assert.equal(A.userToken('U1'), lid.token);
  // een poging levert maar één sessie op
  assert.deepEqual(A.haalSessie(pogingId, geheim), { status: 'onbekend' });
});

test('haalSessie met verkeerd geheim geeft geen sessie', () => {
  const { pogingId, geheim } = A.startPoging();
  A.voltooiPoging(pogingId, lid, geheim);
  assert.deepEqual(A.haalSessie(pogingId, 'fout'), { status: 'onbekend' });
  assert.equal(A.haalSessie(pogingId, geheim).status, 'klaar');
});

test('herhaalde callback op een afgeronde poging is onbekend', () => {
  const { pogingId, geheim } = A.startPoging();
  A.voltooiPoging(pogingId, lid, geheim);
  assert.deepEqual(A.voltooiPoging(pogingId, { ...lid, userId: 'U2' }, geheim), { status: 'onbekend' });
  assert.deepEqual(A.voltooiPoging('bestaat-niet', lid, geheim), { status: 'onbekend' });
});

test('poging zonder cookie geeft code; haalSessie blijft op code staan', () => {
  const { pogingId, geheim } = A.startPoging();
  const r = A.voltooiPoging(pogingId, lid);
  assert.equal(r.status, 'code');
  assert.match(r.code, /^\d{6}$/);
  assert.deepEqual(A.haalSessie(pogingId, geheim), { status: 'code' });
  const p2 = A.startPoging();
  assert.equal(A.voltooiPoging(p2.pogingId, lid, 'ander-cookie').status, 'code');
  assert.deepEqual(A.haalSessie(p2.pogingId, p2.geheim), { status: 'code' });
});

test('wisselCode met juiste code én geheim geeft sessie; met juiste code en verkeerd geheim niet', () => {
  const { pogingId, geheim } = A.startPoging();
  const { code } = A.voltooiPoging(pogingId, lid);
  assert.deepEqual(A.wisselCode(pogingId, 'fout', code), { status: 'fout', over: 4 });
  const r = A.wisselCode(pogingId, geheim, code);
  assert.equal(r.status, 'klaar');
  assert.equal(r.userId, 'U1');
  assert.equal(A.zoekSessie(r.sessie).userId, 'U1');
  assert.deepEqual(A.wisselCode(pogingId, geheim, code), { status: 'onbekend' });
});

test('na 5 foute codes is de poging onbekend', () => {
  const { pogingId, geheim } = A.startPoging();
  const { code } = A.voltooiPoging(pogingId, lid);
  const fout = code === '000000' ? '000001' : '000000';
  for (let over = 4; over >= 1; over--) assert.deepEqual(A.wisselCode(pogingId, geheim, fout), { status: 'fout', over });
  assert.deepEqual(A.wisselCode(pogingId, geheim, fout), { status: 'onbekend' }); // de vijfde misser sloopt de poging
  assert.deepEqual(A.wisselCode(pogingId, geheim, code), { status: 'onbekend' });
  assert.deepEqual(A.haalSessie(pogingId, geheim), { status: 'onbekend' });
});

test('poging ouder dan 10 minuten is onbekend', () => {
  klok(1_000_000);
  const { pogingId, geheim } = A.startPoging();
  klok(1_000_000 + 10 * 60 * 1000 + 1);
  assert.deepEqual(A.voltooiPoging(pogingId, lid, geheim), { status: 'onbekend' });
  klok(2_000_000);
  const p = A.startPoging();
  A.voltooiPoging(p.pogingId, lid, p.geheim);
  klok(2_000_000 + 11 * 60 * 1000);
  assert.deepEqual(A.haalSessie(p.pogingId, p.geheim), { status: 'onbekend' });
});

test('sessie geldt 90 dagen en verlengen is true na een dag', () => {
  klok(10 * DAG);
  const { pogingId, geheim } = A.startPoging();
  A.voltooiPoging(pogingId, lid, geheim);
  const { sessie } = A.haalSessie(pogingId, geheim);
  klok(10 * DAG + 1000);
  assert.deepEqual(A.zoekSessie(sessie), { userId: 'U1', verlengen: false });
  klok(11 * DAG + 5000);
  assert.deepEqual(A.zoekSessie(sessie), { userId: 'U1', verlengen: true });
  assert.equal(A.zoekSessie(sessie).verlengen, false); // laatst is zojuist bijgewerkt
  klok(11 * DAG + 5000 + 89 * DAG);
  assert.equal(A.zoekSessie(sessie).userId, 'U1'); // schuivend: verlengd, dus weer 90 dagen
  klok(11 * DAG + 5000 + 89 * DAG + 91 * DAG);
  assert.equal(A.zoekSessie(sessie), null);
});

test('vreemde invoer gooit nooit en matcht nooit', () => {
  for (const x of [undefined, null, 5, {}, [], '', 'onzin', '__proto__', 'constructor']) {
    assert.equal(A.zoekSessie(x), null);
    assert.deepEqual(A.haalSessie(x, x), { status: 'onbekend' });
    assert.deepEqual(A.wisselCode(x, x, x), { status: 'onbekend' });
    assert.deepEqual(A.voltooiPoging(x, lid, x), { status: 'onbekend' });
    A.beeindigSessie(x);
  }
  assert.equal(A.userToken(undefined), null);
  assert.equal(A.ontkoppel({}), null);
});

test('beeindigSessie sluit de sessie maar laat de koppeling staan', () => {
  const { pogingId, geheim } = A.startPoging();
  A.voltooiPoging(pogingId, lid, geheim);
  const { sessie } = A.haalSessie(pogingId, geheim);
  A.beeindigSessie(sessie);
  assert.equal(A.zoekSessie(sessie), null);
  assert.equal(A.userToken('U1'), lid.token);
});

test('ontkoppel geeft de token terug en wist alle sessies van dat lid', () => {
  const sessies = [];
  for (let i = 0; i < 2; i++) {
    const { pogingId, geheim } = A.startPoging();
    A.voltooiPoging(pogingId, lid, geheim);
    sessies.push(A.haalSessie(pogingId, geheim).sessie);
  }
  assert.equal(A.ontkoppel('U1'), lid.token);
  for (const s of sessies) assert.equal(A.zoekSessie(s), null);
  assert.equal(A.userToken('U1'), null);
  assert.equal(A.ontkoppel('U1'), null);
  assert.deepEqual(A.gekoppeld(), []);
});

test('gekoppeld toont leden met token en het laatste sessiegebruik', () => {
  klok(Date.parse('2026-12-01T10:00:00Z'));
  const a = A.startPoging();
  A.voltooiPoging(a.pogingId, lid, a.geheim);
  assert.deepEqual(A.gekoppeld(), [], 'nog niet afgegeven: nog niet gekoppeld');
  klok(Date.parse('2026-12-01T10:01:00Z'));
  A.haalSessie(a.pogingId, a.geheim);
  klok(Date.parse('2026-12-01T12:00:00Z'));
  assert.deepEqual(A.gekoppeld(), [{ userId: 'U1', gekoppeld: '2026-12-01T10:01:00.000Z', laatst: '2026-12-01T10:01:00.000Z' }]);
  // Opnieuw inloggen houdt de eerste koppeldatum.
  const b = A.startPoging();
  A.voltooiPoging(b.pogingId, lid, b.geheim);
  A.haalSessie(b.pogingId, b.geheim);
  assert.equal(A.gekoppeld()[0].gekoppeld, '2026-12-01T10:01:00.000Z');
});

test('de token komt pas bij het afgeven van de sessie in appsleutels.json; een verlopen poging laat er geen achter', () => {
  const inBestand = () => fs.readFileSync(BESTAND, 'utf8').includes(lid.token);
  klok(1_000_000);
  const gebonden = A.startPoging();
  assert.deepEqual(A.voltooiPoging(gebonden.pogingId, lid, gebonden.geheim), { status: 'gebonden' });
  const metCode = A.startPoging();
  const { code } = A.voltooiPoging(metCode.pogingId, lid);
  assert.equal(inBestand(), false, 'na de callback, vóór het afgeven');
  assert.equal(A.userToken('U1'), null);
  assert.equal(A.heeftApp('U1'), false);
  // Nooit afgegeven: de pogingen verlopen, en er blijft niets van de token over.
  klok(1_000_000 + 10 * 60 * 1000 + 1);
  assert.deepEqual(A.haalSessie(gebonden.pogingId, gebonden.geheim), { status: 'onbekend' });
  assert.deepEqual(A.wisselCode(metCode.pogingId, metCode.geheim, code), { status: 'onbekend' });
  A.startPoging(); // een schrijfbeurt ruimt de verlopen pogingen op
  assert.equal(inBestand(), false, 'na het verlopen');
  assert.equal(A.userToken('U1'), null);
  // Met de code afgegeven: nu pas gekoppeld.
  const p = A.startPoging();
  const c = A.voltooiPoging(p.pogingId, lid).code;
  assert.equal(inBestand(), false);
  assert.equal(A.wisselCode(p.pogingId, p.geheim, c).status, 'klaar');
  assert.equal(inBestand(), true);
  assert.equal(A.userToken('U1'), lid.token);
});

test('bestand bevat geen geheim, code of sessie in leesbare vorm', () => {
  const { pogingId, geheim } = A.startPoging();
  const { code } = A.voltooiPoging(pogingId, lid);
  const { sessie } = A.wisselCode(pogingId, geheim, code);
  const p2 = A.startPoging();
  A.voltooiPoging(p2.pogingId, { userId: 'U2', token: 'xoxp-ander', scope: '' }, p2.geheim);
  const tekst = fs.readFileSync(BESTAND, 'utf8');
  for (const s of [pogingId, geheim, sessie, p2.pogingId, p2.geheim]) assert.ok(!tekst.includes(s), 'leesbare waarde in bestand');
  assert.ok(!tekst.includes(`"${code}"`), 'code leesbaar in bestand');
});

test('bestand heeft mode 0600', () => {
  const { pogingId, geheim } = A.startPoging();
  assert.equal(fs.statSync(BESTAND).mode & 0o777, 0o600);
  A.voltooiPoging(pogingId, lid, geheim);
  assert.equal(fs.statSync(BESTAND).mode & 0o777, 0o600);
});

test('neemPoging: één keer per levende poging die nog op de Slack-callback wacht', () => {
  const { pogingId, geheim } = A.startPoging();
  assert.equal(A.neemPoging('bestaat-niet'), false);
  assert.equal(A.neemPoging(undefined), false);
  assert.equal(A.neemPoging(pogingId), true);
  assert.equal(A.neemPoging(pogingId), false); // een Slack-code is eenmalig
  assert.deepEqual(A.haalSessie(pogingId, geheim), { status: 'wacht' });
  assert.deepEqual(A.voltooiPoging(pogingId, lid, geheim), { status: 'gebonden' });
  assert.equal(A.neemPoging(pogingId), false);
  const tweede = A.startPoging();
  klok(Date.now() + 10 * 60 * 1000 + 1);
  assert.equal(A.neemPoging(tweede.pogingId), false);
});

test('startPoging weigert bij 50 levende pogingen; verlopen pogingen tellen niet mee', () => {
  klok(5_000_000);
  for (let i = 0; i < 50; i++) assert.ok(A.startPoging(), `poging ${i}`);
  assert.equal(A.startPoging(), null);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(BESTAND, 'utf8')).pogingen).length, 50);
  klok(5_000_000 + 10 * 60 * 1000 + 1);
  assert.ok(A.startPoging());
});

test('ontkoppelLid: ongeldig id geeft geldig:false en raakt niets', async () => {
  const p = A.startPoging();
  A.voltooiPoging(p.pogingId, lid, p.geheim);
  A.haalSessie(p.pogingId, p.geheim);
  const ingetrokken = [];
  for (const slecht of [undefined, null, 42, '', 'u123', '__proto__', 'U1; drop']) {
    assert.deepEqual(await A.ontkoppelLid(slecht, async (t) => ingetrokken.push(t)), { geldig: false });
  }
  assert.equal(A.gekoppeld().length, 1);
  assert.deepEqual(ingetrokken, []);
});

test('ontkoppelLid: wist lid en sessies, trekt de token in, geeft ontkoppeld:true', async () => {
  const echt = { userId: 'U01ABC', token: 'xoxp-echt', scope: '' };
  const p = A.startPoging();
  A.voltooiPoging(p.pogingId, echt, p.geheim);
  const { sessie } = A.haalSessie(p.pogingId, p.geheim);
  const ingetrokken = [];
  assert.deepEqual(await A.ontkoppelLid(echt.userId, async (t) => ingetrokken.push(t)), { geldig: true, ontkoppeld: true });
  assert.deepEqual(ingetrokken, [echt.token]);
  assert.deepEqual(A.gekoppeld(), []);
  assert.equal(A.zoekSessie(sessie), null);
});

test('ontkoppelLid: onbekend lid geeft ontkoppeld:false zonder intrekking', async () => {
  const ingetrokken = [];
  assert.deepEqual(await A.ontkoppelLid('U999', async (t) => ingetrokken.push(t)), { geldig: true, ontkoppeld: false });
  assert.deepEqual(ingetrokken, []);
});

test('maakSessie geeft een nieuwe sessie zoals na een login, zonder koppeling of token', () => {
  const r = A.maakSessie('UA');
  assert.deepEqual(Object.keys(r), ['sessie']);
  assert.match(r.sessie, /^[0-9a-f]{64}$/);
  assert.deepEqual(A.zoekSessie(r.sessie), { userId: 'UA', verlengen: false });
  assert.notEqual(A.maakSessie('UA').sessie, r.sessie);
  assert.equal(A.userToken('UA'), null);
  assert.ok(!fs.readFileSync(BESTAND, 'utf8').includes(r.sessie), 'de sessie staat alleen als hash in het bestand');
  A.beeindigSessie(r.sessie);
  assert.equal(A.zoekSessie(r.sessie), null);
  for (const slecht of ['', null, undefined, 5, {}]) assert.equal(A.maakSessie(slecht), null);
});

// ── Inloggen zonder Slack (Taak 9) ──

test('leesSleutels en bewaarSleutels: andere delen (passkeys, uitnodigingen) blijven staan als een sessie schrijft', () => {
  const d = A.leesSleutels();
  assert.deepEqual(d, { pogingen: {}, sessies: {}, leden: {} });
  d.passkeys = [{ id: 'k1', userId: 'UA' }];
  A.bewaarSleutels(d);
  assert.equal(fs.statSync(BESTAND).mode & 0o777, 0o600);
  const { sessie } = A.maakSessie('UA');
  A.beeindigSessie(sessie);
  assert.deepEqual(A.leesSleutels().passkeys, [{ id: 'k1', userId: 'UA' }]);
  // Een kopie: wie hem verandert zonder te bewaren, verandert niets.
  A.leesSleutels().passkeys.push('x');
  assert.equal(A.leesSleutels().passkeys.length, 1);
});

test('deel: een eigen stuk van appsleutels.json, met een lege waarde als er nog niets is', () => {
  const u = A.deel('uitnodigingen', {});
  assert.deepEqual(u.lees(), {});
  u.lees().x = 1; // een kopie
  assert.deepEqual(u.lees(), {});
  u.schrijf({ abc: { userId: 'UA', tot: 1 } });
  assert.deepEqual(A.deel('uitnodigingen', {}).lees(), { abc: { userId: 'UA', tot: 1 } });
  assert.deepEqual(A.deel('passkeys', []).lees(), []);
  A.maakSessie('UB');
  assert.deepEqual(u.lees(), { abc: { userId: 'UA', tot: 1 } });
});

test('heeftApp: een sessie, een token of een passkey', () => {
  assert.equal(A.heeftApp('UA'), false);
  const { sessie } = A.maakSessie('UA');
  assert.equal(A.heeftApp('UA'), true);
  A.beeindigSessie(sessie);
  assert.equal(A.heeftApp('UA'), false);
  const p = A.startPoging();
  A.voltooiPoging(p.pogingId, { ...lid, userId: 'UB' }, p.geheim);
  A.beeindigSessie(A.haalSessie(p.pogingId, p.geheim).sessie); // alleen de token blijft
  assert.equal(A.heeftApp('UB'), true);
  A.deel('passkeys', []).schrijf([{ id: 'k1', userId: 'UC' }]);
  assert.equal(A.heeftApp('UC'), true);
  for (const x of ['UD', '', undefined, '__proto__', 'constructor']) assert.equal(A.heeftApp(x), false);
});

test('beeindigSessiesVan: alle sessies van één lid weg, koppeling en andere leden blijven', () => {
  const p = A.startPoging();
  A.voltooiPoging(p.pogingId, lid, p.geheim);
  const a = A.haalSessie(p.pogingId, p.geheim).sessie;
  const b = A.maakSessie('U1').sessie;
  const c = A.maakSessie('U2').sessie;
  assert.equal(A.beeindigSessiesVan('U1'), 2);
  assert.equal(A.zoekSessie(a), null);
  assert.equal(A.zoekSessie(b), null);
  assert.equal(A.zoekSessie(c).userId, 'U2');
  assert.equal(A.userToken('U1'), lid.token);
  assert.equal(A.beeindigSessiesVan('U1'), 0);
});

test('leden zonder Slack: de naam blijft bewaard; alleen UKG-id\'s', () => {
  klok(Date.parse('2026-12-12T09:00:00Z'));
  assert.equal(A.voegLidZonderSlackToe('UKGABCDEFGH', 'Bitterbal'), true);
  assert.equal(A.voegLidZonderSlackToe('U1', 'Slacklid'), false);
  assert.equal(A.voegLidZonderSlackToe('UKGABCDEFGI', ''), false);
  assert.deepEqual(A.lidZonderSlack('UKGABCDEFGH'), { naam: 'Bitterbal', bijnaam: 'Bitterbal', sinds: '2026-12-12T09:00:00.000Z' });
  assert.deepEqual(A.ledenZonderSlack(), ['UKGABCDEFGH']);
  for (const x of ['U1', 'UKGONBEKEND', '__proto__', undefined, 5]) assert.equal(A.lidZonderSlack(x), null);
});

test('toegelaten: laatToe bewaart wie weer mag, en wie klaar is valt er bij het lezen uit', () => {
  klok(Date.parse('2026-12-12T09:00:00Z'));
  assert.equal(A.laatToe('UA2'), true);
  assert.equal(A.laatToe('UA3'), true);
  assert.equal(A.laatToe(''), false);
  assert.equal(A.voegLidZonderSlackToe('UKGABCDEFGH', 'Bitterbal'), true);
  assert.deepEqual(A.toegelaten().sort(), ['UA2', 'UA3']);
  assert.deepEqual(A.leesSleutels().toegelaten.UA2, { sinds: '2026-12-12T09:00:00.000Z' });
  // UA2 staat weer in members.json (of is opnieuw geweerd): weg uit het bestand, niet alleen uit het antwoord.
  assert.deepEqual(A.toegelaten((id) => id === 'UA2'), ['UA3']);
  assert.deepEqual(A.toegelaten(), ['UA3']);
  assert.deepEqual(A.ledenZonderSlack(), ['UKGABCDEFGH'], 'de andere delen blijven staan');
  assert.equal(fs.statSync(BESTAND).mode & 0o777, 0o600);
});
