// Boekingen van kroketpunten: pure logica (geen netwerk).
// Run: `node --test lib/muntboeking.test.js`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { GOD, SOORTEN, MAX_RIJ, uitDelta, voegToe, naarKeten } = require('./muntboeking.js');

test('vaste gegevens', () => {
  assert.equal(GOD, 'kroketgod');
  assert.equal(MAX_RIJ, 2000);
  assert.deepEqual(SOORTEN, ['spel', 'lid', 'kas', 'beloning']);
});

test('uitDelta: winst komt van de tegenpartij, verlies gaat ernaartoe', () => {
  assert.deepEqual(uitDelta('UA', 5), { van: GOD, naar: 'UA', bedrag: 5, soort: 'spel' });
  assert.deepEqual(uitDelta('UA', -3), { van: 'UA', naar: GOD, bedrag: 3, soort: 'spel' });
  assert.deepEqual(uitDelta('UA', 4, 'UB', 'lid'), { van: 'UB', naar: 'UA', bedrag: 4, soort: 'lid' });
  assert.deepEqual(uitDelta('UA', -4, 'kas:2', 'kas'), { van: 'UA', naar: 'kas:2', bedrag: 4, soort: 'kas' });
});

test('uitDelta: 0 of geen getal geeft null', () => {
  assert.equal(uitDelta('UA', 0), null);
  assert.equal(uitDelta('UA', NaN), null);
  assert.equal(uitDelta('UA', '5'), null);
  assert.equal(uitDelta('UA', undefined), null);
});

test('voegToe: nieuwe array, null genegeerd', () => {
  const rij = [];
  const b = uitDelta('UA', 1);
  const nieuw = voegToe(rij, b);
  assert.notEqual(nieuw, rij);
  assert.deepEqual(rij, []);
  assert.deepEqual(nieuw, [b]);
  assert.deepEqual(voegToe(nieuw, null), [b]);
  assert.notEqual(voegToe(nieuw, null), nieuw);
});

test('voegToe: hoogstens 2000, oudste eraf, nieuwste achteraan', () => {
  let rij = [];
  for (let i = 1; i <= 2001; i++) rij = voegToe(rij, uitDelta('UA', i));
  assert.equal(rij.length, 2000);
  assert.equal(rij[0].bedrag, 2);
  assert.equal(rij[1999].bedrag, 2001);
});

test('naarKeten: vertaalt in volgorde naar adressen', () => {
  const adres = { UA: '0xA', UB: '0xB', [GOD]: '0xG', 'kas:1': '0xK' };
  const rij = [uitDelta('UA', 5), uitDelta('UB', -2, 'kas:1', 'kas')];
  assert.deepEqual(naarKeten(rij, (p) => adres[p] || null), {
    van: ['0xG', '0xB'], naar: ['0xA', '0xK'], bedrag: [5, 2], meegenomen: 2,
  });
});

test('naarKeten: onbekende partij valt weg maar telt mee', () => {
  const adres = { UA: '0xA', [GOD]: '0xG' };
  const rij = [uitDelta('UA', 5), uitDelta('UZ', 3), uitDelta('UA', -1)];
  const r = naarKeten(rij, (p) => adres[p] || null);
  assert.deepEqual(r, { van: ['0xG', '0xA'], naar: ['0xA', '0xG'], bedrag: [5, 1], meegenomen: 3 });
});

test('naarKeten: ongeldig bedrag en gelijk adres vallen weg maar tellen mee', () => {
  const rij = [
    { van: GOD, naar: 'UA', bedrag: 0, soort: 'spel' },
    { van: GOD, naar: 'UA', bedrag: 1.5, soort: 'spel' },
    { van: GOD, naar: 'UA', bedrag: -2, soort: 'spel' },
    { van: 'UA', naar: 'UA2', bedrag: 3, soort: 'spel' },
    uitDelta('UA', 7),
  ];
  const adres = { UA: '0xA', UA2: '0xA', [GOD]: '0xG' };
  assert.deepEqual(naarKeten(rij, (p) => adres[p] || null), { van: ['0xG'], naar: ['0xA'], bedrag: [7], meegenomen: 5 });
});

test('naarKeten: lege rij', () => {
  assert.deepEqual(naarKeten([], () => '0x1'), { van: [], naar: [], bedrag: [], meegenomen: 0 });
});
