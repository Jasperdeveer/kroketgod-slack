// Tests voor de uitnodigingen van de app (inloggen zonder Slack, spec §6 en §7). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { maakUitnodigingen, LID_ZONDER_SLACK } = require('./uitnodigingen.js');

const DAG = 24 * 3600 * 1000;
const START = Date.parse('2026-12-12T10:00:00Z');

// Een opslag in het geheugen, met een klok die de test verzet.
function maak() {
  let bestand = {};
  let klok = START;
  const u = maakUitnodigingen({
    lees: () => structuredClone(bestand),
    schrijf: (w) => { bestand = structuredClone(w); },
    nu: () => klok,
  });
  return { u, bestand: () => bestand, zet: (ms) => { klok = ms; } };
}

test('eenmalig', () => {
  const { u } = maak();
  const { geheim } = u.maak('UKGABCDEFGH', { naam: 'Bitterbal' });
  assert.match(geheim, /^[A-Za-z0-9_-]{43}$/); // 32 bytes base64url
  assert.deepEqual(u.lees(geheim), { userId: 'UKGABCDEFGH', naam: 'Bitterbal' });
  assert.equal(u.gebruik(geheim), true);
  assert.equal(u.gebruik(geheim), false);
  assert.equal(u.lees(geheim), null);
  assert.deepEqual(u.open(), []);
});

test('verloopt na 7 dagen', () => {
  const { u, zet } = maak();
  const { geheim } = u.maak('U1');
  assert.deepEqual(u.open(), [{ userId: 'U1', tot: new Date(START + 7 * DAG).toISOString() }]);
  zet(START + 7 * DAG - 1);
  assert.deepEqual(u.lees(geheim), { userId: 'U1', naam: null });
  zet(START + 7 * DAG);
  assert.equal(u.lees(geheim), null);
  assert.equal(u.gebruik(geheim), false);
  assert.deepEqual(u.open(), []);
});

test('alleen de hash staat in het bestand', () => {
  const { u, bestand } = maak();
  const { geheim } = u.maak('U1', { naam: 'Kroketje' });
  const tekst = JSON.stringify(bestand());
  assert.ok(!tekst.includes(geheim));
  const hash = crypto.createHash('sha256').update(geheim).digest('hex');
  assert.deepEqual(Object.keys(bestand()), [hash]);
  assert.equal(bestand()[hash].userId, 'U1');
});

test('een nieuwe uitnodiging voor hetzelfde lid vervangt de oude', () => {
  const { u } = maak();
  const oud = u.maak('U1').geheim;
  const ander = u.maak('U2').geheim;
  const nieuw = u.maak('U1').geheim;
  assert.equal(u.lees(oud), null);
  assert.equal(u.lees(nieuw).userId, 'U1');
  assert.equal(u.lees(ander).userId, 'U2');
  assert.deepEqual(u.open().map((x) => x.userId).sort(), ['U1', 'U2']);
});

test('vreemde geheimen gooien niet en passen nooit', () => {
  const { u } = maak();
  u.maak('U1');
  for (const x of [undefined, null, '', 42, {}, '__proto__', 'constructor', 'a'.repeat(43), 'x'.repeat(5000)]) {
    assert.equal(u.lees(x), null);
    assert.equal(u.gebruik(x), false);
  }
});

test('nieuwLidId past op /^UKG[A-Z0-9]{8}$/ en botst niet', () => {
  const { u } = maak();
  const bestaand = new Set();
  for (let i = 0; i < 300; i += 1) {
    const id = u.nieuwLidId(bestaand);
    assert.match(id, /^UKG[A-Z0-9]{8}$/);
    assert.ok(LID_ZONDER_SLACK.test(id));
    assert.ok(!bestaand.has(id));
    bestaand.add(id);
  }
  // Botst de eerste trekking, dan volgt een andere.
  const echt = crypto.randomInt;
  let teller = 0;
  crypto.randomInt = (max) => (teller++ < 8 ? 0 : echt(max));
  try {
    const id = u.nieuwLidId(new Set(['UKGAAAAAAAA']));
    assert.notEqual(id, 'UKGAAAAAAAA');
    assert.match(id, /^UKG[A-Z0-9]{8}$/);
  } finally { crypto.randomInt = echt; }
});
