// Tests voor het postvak van de iPhone-app. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAP = fs.mkdtempSync(path.join(os.tmpdir(), 'apppostvak-'));
process.env.KROKET_STATE_DIR = MAP;
const P = require('./apppostvak.js');

const BESTAND = path.join(MAP, 'appberichten.json');
const DAG = 24 * 3600 * 1000;
const echteNu = Date.now;
test.afterEach(() => { Date.now = echteNu; fs.rmSync(BESTAND, { force: true }); });

test('bewaart en geeft nieuwste eerst', () => {
  P.bewaarBericht('U1', { text: 'eerste' });
  Date.now = () => echteNu() + 1000;
  P.bewaarBericht('U1', { text: 'tweede', blocks: [{ type: 'divider' }] });
  const lijst = P.postvak('U1');
  assert.deepEqual(lijst.map(b => b.text), ['tweede', 'eerste']);
  assert.equal(lijst[0].gelezen, false);
  assert.equal(lijst[1].blocks, null);
  assert.deepEqual(lijst[0].blocks, [{ type: 'divider' }]);
  assert.notEqual(lijst[0].id, lijst[1].id);
});

test('hoogstens 50 per lid, oudste valt weg', () => {
  const start = echteNu();
  for (let i = 0; i < 55; i++) { Date.now = () => start + i * 1000; P.bewaarBericht('U1', { text: `b${i}` }); }
  const lijst = P.postvak('U1');
  assert.equal(lijst.length, 50);
  assert.equal(lijst[0].text, 'b54');
  assert.equal(lijst[49].text, 'b5');
});

test('ouder dan 7 dagen verdwijnt', () => {
  const start = echteNu();
  Date.now = () => start;
  P.bewaarBericht('U1', { text: 'oud' });
  Date.now = () => start + 6 * DAG;
  assert.equal(P.postvak('U1').length, 1);
  Date.now = () => start + 8 * DAG;
  assert.deepEqual(P.postvak('U1'), []);
  assert.equal(P.ongelezen('U1'), 0);
});

test('ongelezen telt tot markeerGelezen', () => {
  P.bewaarBericht('U1', { text: 'a' });
  P.bewaarBericht('U1', { text: 'b' });
  assert.equal(P.ongelezen('U1'), 2);
  P.markeerGelezen('U1');
  assert.equal(P.ongelezen('U1'), 0);
  assert.equal(P.postvak('U1').length, 2);
});

test('markeerGelezen schrijft niet als er niets ongelezen is', () => {
  P.bewaarBericht('U1', { text: 'a' });
  P.markeerGelezen('U1');
  const vroeger = new Date(echteNu() - DAG);
  fs.utimesSync(BESTAND, vroeger, vroeger);
  P.markeerGelezen('U1');
  P.markeerGelezen('U2');
  assert.equal(fs.statSync(BESTAND).mtimeMs, vroeger.getTime());
  assert.equal(P.ongelezen('U1'), 0);
});

test('leden zien elkaars postvak niet', () => {
  P.bewaarBericht('U1', { text: 'voor één' });
  assert.deepEqual(P.postvak('U2'), []);
  assert.equal(P.ongelezen('U2'), 0);
});

test('ongeldige invoer gooit niet', () => {
  assert.doesNotThrow(() => P.bewaarBericht(undefined, { text: 'x' }));
  assert.doesNotThrow(() => P.bewaarBericht({}, { text: 'x' }));
  assert.deepEqual(P.postvak(null), []);
  assert.equal(P.ongelezen(42), 0);
  assert.doesNotThrow(() => P.markeerGelezen(null));
  assert.equal(fs.existsSync(BESTAND), false);
});

test('vervang en verwijder werken op id en alleen in het eigen postvak; op meldt wijzigingen', () => {
  const gezien = [];
  const af = P.op((e) => gezien.push([e.userId, e.soort]));
  const id = P.bewaarBericht('U1', { text: 'Kies', blocks: [{ type: 'divider' }] });
  assert.equal(typeof id, 'string');
  assert.equal(P.postvak('U1')[0].id, id);
  assert.equal(P.vervang('U2', id, { text: 'Gestolen' }), false);
  assert.equal(P.vervang('U1', 'bestaat-niet', { text: 'x' }), false);
  assert.equal(P.vervang('U1', id, { text: 'Verzegeld' }), true);
  const [b] = P.postvak('U1');
  assert.deepEqual([b.id, b.text, b.blocks], [id, 'Verzegeld', null]);
  assert.equal(P.vervang('U1', id, { text: 'Met knop', blocks: [{ type: 'divider' }] }), true);
  assert.deepEqual(P.postvak('U1')[0].blocks, [{ type: 'divider' }]);
  assert.equal(P.verwijder('U2', id), false);
  assert.equal(P.verwijder('U1', id), true);
  assert.deepEqual(P.postvak('U1'), []);
  assert.equal(P.verwijder('U1', id), false);
  assert.deepEqual(gezien, [['U1', 'nieuw'], ['U1', 'vervangen'], ['U1', 'vervangen'], ['U1', 'weg']]);
  af();
  P.bewaarBericht('U1', { text: 'na afmelden' });
  assert.equal(gezien.length, 4);
});

test('bijNieuw hoort elk nieuw bericht met lid en bericht, niet vervangen of weg; een gooiende haak breekt niets', () => {
  const gezien = [];
  const af = P.bijNieuw((userId, bericht) => gezien.push([userId, bericht.text, bericht.id]));
  const afKapot = P.bijNieuw(() => { throw new Error('kapot'); });
  const echteFout = console.error;
  console.error = () => {};
  try {
    const id = P.bewaarBericht('U1', { text: 'Een gunst' });
    P.vervang('U1', id, { text: 'Vervangen' });
    P.verwijder('U1', id);
    P.bewaarBericht(undefined, { text: 'niemand' });
    assert.deepEqual(gezien, [['U1', 'Een gunst', id]]);
    assert.equal(P.postvak('U1').length, 0);
  } finally {
    console.error = echteFout;
    afKapot();
  }
  af();
  P.bewaarBericht('U1', { text: 'na afmelden' });
  assert.equal(gezien.length, 1);
});
