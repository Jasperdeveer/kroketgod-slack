// Ketenlaag: alleen afleiding en vorm, geen netwerk (maakKeten doet bij het maken geen verzoek).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { adresDeriveerder, maakKeten, KAS_PAD, BOT_PAD, LEDEN_PAD } = require('./muntketen.js');

const TESTZIN = 'test test test test test test test test test test test junk';
const ADRES = /^0x[0-9a-fA-F]{40}$/;

test('KAS_PAD is een eigen tak naast bot en leden', () => {
  assert.equal(KAS_PAD, "44'/60'/2'/0");
  assert.notEqual(KAS_PAD, LEDEN_PAD);
  assert.notEqual(KAS_PAD, BOT_PAD);
});

test('kasAdres geeft een stabiel checksum-adres, anders dan bot en leden', () => {
  const d = adresDeriveerder(TESTZIN);
  const kas = d.kasAdres(0);
  assert.match(kas, ADRES);
  assert.notEqual(kas, d.botAdres);
  assert.notEqual(kas, d(0));
  assert.equal(adresDeriveerder(TESTZIN).kasAdres(0), kas);
  assert.notEqual(d.kasAdres(1), kas);
  // checksum: een tweede ronde door ethers verandert niets
  assert.equal(require('ethers').getAddress(kas), kas);
});

test('kasAdres weigert ongeldige nummers', () => {
  const d = adresDeriveerder(TESTZIN);
  assert.throws(() => d.kasAdres(-1), /ongeldig nummer/);
  assert.throws(() => d.kasAdres(1.5), /ongeldig nummer/);
  assert.throws(() => d.kasAdres('0'), /ongeldig nummer/);
});

test('maakKeten heeft de nieuwe methoden', () => {
  const keten = maakKeten({ zaadzin: TESTZIN, contractAdres: adresDeriveerder(TESTZIN).kasAdres(0) });
  for (const naam of ['boek', 'overboekingen', 'blokNummer', 'ethSaldo', 'txAfzender']) {
    assert.equal(typeof keten[naam], 'function', naam);
  }
});
