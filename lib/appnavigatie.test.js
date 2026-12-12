'use strict';

// De tabkeuze van De Tempel (app/navigatie.js): welke tab er getekend wordt, en wanneer het een herhaalde tik is.
const test = require('node:test');
const assert = require('node:assert/strict');
const { maakTabkeuze } = require('../app/navigatie.js');

const TABS = ['kanaal', 'heiligdom', 'postvak', 'ik'];
const nieuw = () => maakTabkeuze((naam) => TABS.includes(naam));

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
  k.kies('postvak');
  // bijvoorbeeld binnen() zonder dat er uitgelogd is: geen herhaling, dus geen schermen weg en geen sprong naar boven
  assert.deepEqual(k.kies('postvak'), { naam: 'postvak', herhaal: false });
});

test('alleen een tik op de tab die al open is, is een herhaling', () => {
  const k = nieuw();
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: false }); // eerste keer: tekenen
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: true });
  assert.equal(k.huidig(), 'kanaal');
  assert.deepEqual(k.kies('ik', { tik: true }), { naam: 'ik', herhaal: false });
  assert.equal(k.huidig(), 'ik');
});

test('een onbekende, lege of vreemde tab wordt het Heiligdom', () => {
  const k = nieuw();
  for (const gevraagd of ['bestaat-niet', '', null, undefined, '__proto__']) {
    assert.deepEqual(k.kies(gevraagd), { naam: 'heiligdom', herhaal: false });
  }
});
