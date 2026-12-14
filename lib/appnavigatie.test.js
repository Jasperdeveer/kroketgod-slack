'use strict';

// De tabkeuze van De Tempel (app/navigatie.js): welke tab er getekend wordt, en wanneer het een herhaalde tik is.
const test = require('node:test');
const assert = require('node:assert/strict');
const { maakTabkeuze, TAB_ALIAS, doelUit } = require('../app/navigatie.js');

const TABS = ['vandaag', 'spelen', 'kanaal', 'rijk', 'ik'];
const bestaat = (naam) => TABS.includes(naam);
const nieuw = () => maakTabkeuze(bestaat);
const TS = '1765400000.000100';

test('uitloggen en weer inloggen op dezelfde pagina tekent Ik opnieuw', () => {
  const k = nieuw();
  assert.deepEqual(k.kies('ik'), { naam: 'ik', herhaal: false }); // binnen() na het eerste inloggen
  // Uitloggen staat in Ik; uitgelogd() zet elke tab naar het begin (naarBegin), en vergeet zo de huidige.
  k.vergeet();
  assert.equal(k.huidig(), null);
  // Het volgende lid logt in op dezelfde pagina: binnen() kiest weer 'ik' uit kg_tab, en die moet getekend worden.
  assert.deepEqual(k.kies('ik'), { naam: 'ik', herhaal: false });
  assert.equal(k.huidig(), 'ik');
});

test('kiest de code de tab die al open is, dan wordt hij toch getekend', () => {
  const k = nieuw();
  k.kies('spelen');
  // bijvoorbeeld binnen() zonder dat er uitgelogd is: geen herhaling, dus geen schermen weg en geen sprong naar boven
  assert.deepEqual(k.kies('spelen'), { naam: 'spelen', herhaal: false });
});

test('alleen een tik op de tab die al open is, is een herhaling', () => {
  const k = nieuw();
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: false }); // eerste keer: tekenen
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: true });
  assert.equal(k.huidig(), 'kanaal');
  assert.deepEqual(k.kies('ik', { tik: true }), { naam: 'ik', herhaal: false });
  assert.equal(k.huidig(), 'ik');
});

test('tabkeuze: standaard vandaag', () => {
  const k = nieuw();
  assert.equal(k.kies('onbekend').naam, 'vandaag');
  for (const gevraagd of ['bestaat-niet', '', null, undefined, '__proto__', 'constructor', 'toString']) {
    assert.deepEqual(k.kies(gevraagd), { naam: 'vandaag', herhaal: false });
  }
});

test('tabkeuze: heiligdom en postvak worden vandaag', () => {
  assert.deepEqual({ ...TAB_ALIAS }, { heiligdom: 'vandaag', postvak: 'vandaag' });
  // Ook met een andere standaard: de oude namen gaan via TAB_ALIAS, niet via de terugval.
  const k = maakTabkeuze(bestaat, 'kanaal');
  assert.deepEqual(k.kies('onbekend'), { naam: 'kanaal', herhaal: false });
  assert.deepEqual(k.kies('heiligdom'), { naam: 'vandaag', herhaal: false });
  assert.deepEqual(k.kies('postvak'), { naam: 'vandaag', herhaal: false });
  // Een tik op een oude naam terwijl Vandaag al open is, is een herhaling van Vandaag.
  assert.deepEqual(k.kies('heiligdom', { tik: true }), { naam: 'vandaag', herhaal: true });
});

test('doel: een push of oude link naar heiligdom opent Vandaag, naar postvak Vandaag met het belletje', () => {
  assert.deepEqual(doelUit('heiligdom'), { scherm: 'vandaag', ts: null, bel: false });
  assert.deepEqual(doelUit('postvak'), { scherm: 'vandaag', ts: null, bel: true });
  assert.deepEqual(doelUit('postvak', TS), { scherm: 'vandaag', ts: null, bel: true });
  for (const tab of TABS) assert.deepEqual(doelUit(tab), { scherm: tab, ts: null, bel: false });
});

test('doel: een draad alleen in Het Kanaal en alleen met een ts in de vorm van Slack; onbekend is geen doel', () => {
  assert.deepEqual(doelUit('kanaal', TS), { scherm: 'kanaal', ts: TS, bel: false });
  assert.deepEqual(doelUit('kanaal', '<b>'), { scherm: 'kanaal', ts: null, bel: false });
  assert.deepEqual(doelUit('spelen', TS), { scherm: 'spelen', ts: null, bel: false });
  for (const vreemd of ['elders', '', null, undefined, '__proto__', 'constructor', 'javascript:alert(1)']) {
    assert.equal(doelUit(vreemd), null, String(vreemd));
  }
});

test('zoomUit houdt knijpen tegen: drie gesture-soorten, niet passief, met preventDefault', () => {
  const { zoomUit } = require('../app/navigatie.js');
  const gezet = [];
  zoomUit({ addEventListener: (soort, fn, opties) => gezet.push({ soort, fn, opties }) });
  assert.deepEqual(gezet.map((g) => g.soort).sort(), ['gesturechange', 'gestureend', 'gesturestart']);
  for (const g of gezet) {
    assert.equal(g.opties && g.opties.passive, false);
    let tegen = 0;
    g.fn({ preventDefault: () => { tegen += 1; } });
    assert.equal(tegen, 1);
  }
});
