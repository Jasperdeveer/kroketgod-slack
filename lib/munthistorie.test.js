// Kroketpunt: historie voor het dashboard. Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { legVast, telBij, reeksen } = require('./munthistorie.js');

test('legVast en telBij tellen op en passen de invoer niet aan', () => {
  const h0 = {};
  const h1 = legVast(h0, '2026-12-15', { omloop: 40, perLid: { UA: 40 }, kassen: { 1: 5 }, botEth: 0.01, gas: 0.002 });
  const h2 = telBij(telBij(h1, '2026-12-15', 'transacties.lidLid', 2), '2026-12-15', 'transacties.lidLid');
  assert.deepEqual(h0, {});
  assert.equal(h1['2026-12-15'].tellers['transacties.lidLid'], undefined);
  assert.equal(h2['2026-12-15'].tellers['transacties.lidLid'], 3);
  assert.equal(h2['2026-12-15'].opname.omloop, 40, 'tellen wist de opname niet');
  const h3 = legVast(h2, '2026-12-15', { omloop: 50 });
  assert.equal(h3['2026-12-15'].tellers['transacties.lidLid'], 3, 'opname vervangen wist de tellers niet');
  assert.equal(h3['2026-12-15'].opname.omloop, 50);
});

test('hoogstens 90 dagen blijven bewaard (de nieuwste)', () => {
  let h = {};
  for (let i = 0; i < 100; i++) h = telBij(h, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 'runs');
  const dagen = Object.keys(h).sort();
  assert.equal(dagen.length, 90);
  assert.equal(dagen[0], '2026-01-11');
  assert.equal(dagen[89], '2026-04-10');
  let g = {};
  for (let i = 0; i < 95; i++) g = legVast(g, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), { omloop: i });
  assert.equal(Object.keys(g).length, 90);
});

test('reeksen vult ontbrekende dagen met 0, oudste eerst', () => {
  let h = legVast({}, '2026-12-14', { omloop: 10, kassen: { 1: 4 }, botEth: 0.5, gas: 0.1 });
  h = legVast(h, '2026-12-15', { omloop: 12, kassen: { 1: 6, 2: 3 }, botEth: 0.4, gas: 0.1 });
  h = telBij(h, '2026-12-15', 'transacties.metamask', 2);
  h = telBij(h, '2026-12-15', 'faucet');
  h = telBij(h, '2026-12-13', 'runs', 4);
  const r = reeksen(h, 4, '2026-12-15');
  assert.deepEqual(r.labels, ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
  assert.deepEqual(r.omloop, [0, 0, 10, 12]);
  assert.deepEqual(r.transacties.metamask, [0, 0, 0, 2]);
  assert.deepEqual(r.transacties.lidLid, [0, 0, 0, 0]);
  assert.deepEqual(r.kassen, { 1: [0, 0, 4, 6], 2: [0, 0, 0, 3] });
  assert.deepEqual(r.botEth, [0, 0, 0.5, 0.4]);
  assert.deepEqual(r.faucet, [0, 0, 0, 1]);
  assert.deepEqual(r.runs, [0, 4, 0, 0]);
  assert.deepEqual(r.gas, [0, 0, 0.1, 0.1]);
  assert.deepEqual(reeksen({}, 2, '2026-03-01').labels, ['2026-02-28', '2026-03-01']);
});
