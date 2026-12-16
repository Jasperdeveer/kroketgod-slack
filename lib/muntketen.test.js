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

// Final review, deel 2: gelijkzetten vergelijkt de stand op de kop met die op het blok tot waar de motor las. saldi
// leest met een blok de stand van toen (blockTag), zonder blok de kop. Geen netwerk: de JSON-RPC-laag van ethers is
// hier nagebootst (_send), dus er gaat geen verzoek de deur uit.
test('saldi leest met een blok de stand van dat blok (blockTag), zonder blok de kop', async () => {
  const { JsonRpcProvider } = require('ethers');
  const calls = [];
  const echt = JsonRpcProvider.prototype._send;
  JsonRpcProvider.prototype._send = async function nep(payload) {
    return (Array.isArray(payload) ? payload : [payload]).map((p) => {
      if (p.method === 'eth_chainId') return { id: p.id, result: '0x14a34' };
      if (p.method !== 'eth_call') return { id: p.id, error: { code: -32601, message: 'onbekend' } };
      calls.push(p.params[1]);
      return { id: p.id, result: '0x' + (p.params[1] === 'latest' ? 7 : 3).toString(16).padStart(64, '0') };
    });
  };
  try {
    const d = adresDeriveerder(TESTZIN);
    const keten = maakKeten({ zaadzin: TESTZIN, rpc: 'http://127.0.0.1:9', contractAdres: d.kasAdres(0) });
    assert.deepEqual(await keten.saldi([d(0), d(1)]), { [d(0)]: 7, [d(1)]: 7 });
    assert.deepEqual(await keten.saldi([d(0)], 1234), { [d(0)]: 3 });
    assert.deepEqual(calls, ['latest', 'latest', '0x4d2']);
  } finally {
    JsonRpcProvider.prototype._send = echt;
  }
});
