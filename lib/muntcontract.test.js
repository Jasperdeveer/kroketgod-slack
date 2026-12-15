// Het contract van Kroketpunt (KROK), getest in een nagebootste blockchain (geen netwerk).
// Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { compileer, ARTEFACT_PAD, BRON_PAD } = require('../scripts/munt-compileer.js');
const { maakEvm } = require('./munt/evmproef.js');

const ARTEFACT = JSON.parse(fs.readFileSync(ARTEFACT_PAD, 'utf8'));
const A = '0x' + '22'.repeat(20);
const B = '0x' + '33'.repeat(20);
const C = '0x' + '44'.repeat(20);

test('artefact is gelijk aan de broncode', () => {
  const vers = compileer(fs.readFileSync(BRON_PAD, 'utf8'));
  assert.deepEqual(vers.abi, ARTEFACT.abi);
  assert.equal(vers.bytecode, ARTEFACT.bytecode);
  assert.equal(ARTEFACT.naam, 'Kroketpunt');
  assert.equal(ARTEFACT.evmVersion, 'cancun');
  assert.match(ARTEFACT.solc, /^0\.9\.0/);
});

test('naam, symbool, decimalen en eigenaar', async () => {
  const evm = await maakEvm(ARTEFACT);
  assert.equal(await evm.lees('name'), 'Kroketpunt');
  assert.equal(await evm.lees('symbol'), 'KROK');
  assert.equal(await evm.lees('decimals'), 0n);
  assert.equal((await evm.lees('eigenaar')).toLowerCase(), evm.god.toLowerCase());
});

test('zetSaldi maakt bij en verbrandt, met Transfer-events', async () => {
  const evm = await maakEvm(ARTEFACT);
  let r = await evm.roep('zetSaldi', [[A, B], [5, 1]]);
  assert.equal(r.fout, null);
  assert.equal(await evm.lees('balanceOf', [A]), 5n);
  assert.equal(await evm.lees('balanceOf', [B]), 1n);
  assert.equal(await evm.lees('totalSupply'), 6n);
  assert.deepEqual(r.transfers, [
    { van: evm.NUL, naar: A.toLowerCase(), bedrag: 5n },
    { van: evm.NUL, naar: B.toLowerCase(), bedrag: 1n },
  ]);
  r = await evm.roep('zetSaldi', [[A, B], [2, 0]]);
  assert.equal(r.fout, null);
  assert.equal(await evm.lees('balanceOf', [A]), 2n);
  assert.equal(await evm.lees('balanceOf', [B]), 0n);
  assert.equal(await evm.lees('totalSupply'), 2n);
  assert.deepEqual(r.transfers, [
    { van: A.toLowerCase(), naar: evm.NUL, bedrag: 3n },
    { van: B.toLowerCase(), naar: evm.NUL, bedrag: 1n },
  ]);
  r = await evm.roep('zetSaldi', [[A], [2]]);
  assert.deepEqual(r.transfers, [], 'een ongewijzigd saldo geeft geen event');
});

test('alleen de eigenaar zet saldi', async () => {
  const evm = await maakEvm(ARTEFACT);
  const r = await evm.roep('zetSaldi', [[A], [9]], B);
  assert.notEqual(r.fout, null);
  assert.equal(await evm.lees('balanceOf', [A]), 0n);
});

test('ongelijke lijsten worden geweigerd', async () => {
  const evm = await maakEvm(ARTEFACT);
  const r = await evm.roep('zetSaldi', [[A, B], [1]]);
  assert.notEqual(r.fout, null);
  assert.equal(await evm.lees('totalSupply'), 0n);
});

test('houderslijst: elk ontvangend adres één keer', async () => {
  const evm = await maakEvm(ARTEFACT);
  await evm.roep('zetSaldi', [[A, B], [3, 1]]);
  await evm.roep('zetSaldi', [[A, B], [4, 0]]);
  await evm.roep('transfer', [C, 1], A);
  const houders = (await evm.lees('alleHouders')).map((x) => x.toLowerCase());
  assert.deepEqual(houders, [A, B, C].map((x) => x.toLowerCase()));
});

test('transfer werkt en zetSaldi zet het terug', async () => {
  const evm = await maakEvm(ARTEFACT);
  await evm.roep('zetSaldi', [[A], [2]]);
  let r = await evm.roep('transfer', [C, 1], A);
  assert.equal(r.fout, null);
  assert.equal(await evm.lees('balanceOf', [A]), 1n);
  assert.equal(await evm.lees('balanceOf', [C]), 1n);
  r = await evm.roep('transfer', [C, 5], A);
  assert.notEqual(r.fout, null, 'meer overboeken dan u hebt kan niet');
  await evm.roep('zetSaldi', [[A, C], [2, 0]]);
  assert.equal(await evm.lees('balanceOf', [A]), 2n);
  assert.equal(await evm.lees('balanceOf', [C]), 0n);
  assert.equal(await evm.lees('totalSupply'), 2n);
});

test('boek: verplaatst en geeft één Transfer per regel', async () => {
  const evm = await maakEvm(ARTEFACT);
  await evm.roep('zetSaldi', [[A], [5]]);
  const r = await evm.roep('boek', [[A], [B], [3]]);
  assert.equal(r.fout, null);
  assert.equal(await evm.lees('balanceOf', [A]), 2n);
  assert.equal(await evm.lees('balanceOf', [B]), 3n);
  assert.equal(await evm.lees('totalSupply'), 5n);
  assert.deepEqual(r.transfers, [{ van: A.toLowerCase(), naar: B.toLowerCase(), bedrag: 3n }]);
});

test('boek: maakt het tekort eerst bij', async () => {
  const evm = await maakEvm(ARTEFACT);
  await evm.roep('zetSaldi', [[A], [1]]);
  const r = await evm.roep('boek', [[A], [B], [4]]);
  assert.equal(r.fout, null);
  assert.deepEqual(r.transfers, [
    { van: evm.NUL, naar: A.toLowerCase(), bedrag: 3n },
    { van: A.toLowerCase(), naar: B.toLowerCase(), bedrag: 4n },
  ]);
  assert.equal(await evm.lees('balanceOf', [A]), 0n);
  assert.equal(await evm.lees('balanceOf', [B]), 4n);
  assert.equal(await evm.lees('totalSupply'), 4n);
});

test('boek: bedrag 0 slaat hij over', async () => {
  const evm = await maakEvm(ARTEFACT);
  const r = await evm.roep('boek', [[A], [B], [0]]);
  assert.equal(r.fout, null);
  assert.deepEqual(r.transfers, []);
});

test('boek: alleen de eigenaar', async () => {
  const evm = await maakEvm(ARTEFACT);
  const r = await evm.roep('boek', [[A], [B], [1]], B);
  assert.match(String(r.fout), /alleen de Kroket God/);
});

test('boek: lijsten ongelijk', async () => {
  const evm = await maakEvm(ARTEFACT);
  const r = await evm.roep('boek', [[A, B], [C], [1]]);
  assert.match(String(r.fout), /lijsten ongelijk/);
});

test('boek: nuladres', async () => {
  const evm = await maakEvm(ARTEFACT);
  let r = await evm.roep('boek', [[A], [evm.NUL], [1]]);
  assert.match(String(r.fout), /nuladres/);
  r = await evm.roep('boek', [[evm.NUL], [A], [1]]);
  assert.match(String(r.fout), /nuladres/);
});

test('boek: nieuwe ontvanger staat in alleHouders', async () => {
  const evm = await maakEvm(ARTEFACT);
  await evm.roep('zetSaldi', [[A], [2]]);
  await evm.roep('boek', [[A], [C], [1]]);
  const houders = (await evm.lees('alleHouders')).map((x) => x.toLowerCase());
  assert.deepEqual(houders, [A, C].map((x) => x.toLowerCase()));
});
