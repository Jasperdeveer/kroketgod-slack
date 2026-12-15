// Tests voor de verbondskas: kassen volgen de verbonden, storten, doel kiezen, inwisselen en de 24-uursregel.
// Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  BELONINGEN, LEGE_STAAT, koppelAanGroepen, kasVan, rijp, stort, kiesDoel, teInwisselen, wisselIn, kasVoorLid, kasTekst,
} = require('./verbondskas.js');

const NU = 1_800_000_000_000;
const DAG = 86_400_000;
const bijnaam = (id) => ({ UA: 'Bitterbal', UB: 'Frikandel', UC: 'Kaassouffle' }[id] || id);

const start = (groepen = [['UA', 'UB']], nu = NU) => koppelAanGroepen(LEGE_STAAT, groepen, nu);

test('beloningen: sleutels, prijzen en duur', () => {
  assert.deepEqual(Object.values(BELONINGEN).map(b => [b.sleutel, b.naam, b.prijs, b.duurUren]), [
    ['verbondskanon', 'Verbondskanon', 24, null], ['verbondseer', 'Verbondseer', 25, 24],
    ['verbondsschild', 'Verbondsschild', 30, 24], ['gouden_verbond', 'Gouden Verbond', 60, 48],
  ]);
  assert.ok(Object.values(BELONINGEN).every(b => b.icoon));
});

test('elke groep krijgt meteen een kas, en de invoer blijft onaangeraakt', () => {
  const { staat, opgeheven } = start([['UA', 'UB'], ['UC', 'UD']]);
  assert.deepEqual(opgeheven, []);
  assert.deepEqual(Object.keys(staat.kassen), ['0', '1']);
  assert.deepEqual(kasVan(staat, 'UD').leden, ['UC', 'UD']);
  assert.equal(staat.volgendNummer, 2);
  assert.equal(kasVan(staat, 'UE'), null);
  assert.equal(LEGE_STAAT.gestart, false);
  assert.deepEqual(LEGE_STAAT.kassen, {});
});

test('de kas volgt een paar dat een derde krijgt (zelfde nummer)', () => {
  const eerst = start().staat;
  const { staat } = koppelAanGroepen(eerst, [['UA', 'UB', 'UC']], NU + 1000);
  assert.equal(kasVan(staat, 'UC').nummer, 0);
  assert.deepEqual(staat.kassen[0].leden, ['UA', 'UB', 'UC']);
  assert.equal(staat.volgendNummer, 1);
});

test('vertrekt een lid uit drie, dan houden de twee de kas en blijft de inleg staan', () => {
  let s = start([['UA', 'UB', 'UC']]).staat;
  s = stort(s, 0, 'UC', 5, NU);
  s = stort(s, 0, 'UA', 2, NU);
  const { staat, opgeheven } = koppelAanGroepen(s, [['UA', 'UB']], NU + 1000);
  assert.deepEqual(opgeheven, []);
  assert.deepEqual(staat.kassen[0].leden, ['UA', 'UB']);
  assert.equal(staat.kassen[0].saldo, 7);
  assert.deepEqual(staat.kassen[0].inleg, { UC: 5, UA: 2 });
  assert.equal(kasVan(staat, 'UC'), null);
});

test('een paar dat uit elkaar valt: kas weg en saldo in opgeheven', () => {
  let s = start().staat;
  s = stort(s, 0, 'UA', 9, NU);
  const { staat, opgeheven } = koppelAanGroepen(s, [], NU + 1000);
  assert.deepEqual(opgeheven, [{ nummer: 0, saldo: 9, leden: ['UA', 'UB'] }]);
  assert.deepEqual(staat.kassen, {});
  assert.deepEqual(staat.sinds, {});
});

test('de eerste keer zijn bestaande paren meteen rijp; een nieuw paar daarna pas na 24 uur', () => {
  const eerst = start([['UA', 'UB']]).staat;
  assert.equal(eerst.gestart, true);
  assert.equal(rijp(eerst, 'UA', 'UB', NU), true);
  assert.equal(rijp(eerst, 'UB', 'UA', NU), true);
  const { staat } = koppelAanGroepen(eerst, [['UA', 'UB'], ['UC', 'UD']], NU);
  assert.equal(rijp(staat, 'UC', 'UD', NU + DAG - 60_000), false);   // 23:59
  assert.equal(rijp(staat, 'UC', 'UD', NU + DAG), true);             // 24:00
  assert.equal(rijp(staat, 'UA', 'UE', NU + 10 * DAG), false);       // onbekend paar
});

test('sinds krijgt alle paren van een verbond van drie en verliest paren die geen bondgenoot meer zijn', () => {
  const eerst = start([['UA', 'UB', 'UC']]).staat;
  assert.deepEqual(Object.keys(eerst.sinds).sort(), ['UA|UB', 'UA|UC', 'UB|UC']);
  const { staat } = koppelAanGroepen(eerst, [['UA', 'UB']], NU + 1);
  assert.deepEqual(Object.keys(staat.sinds), ['UA|UB']);
});

test('stort telt op saldo en inleg, en een onbekend nummer laat de staat ongewijzigd', () => {
  const s0 = start().staat;
  const s1 = stort(s0, 0, 'UA', 3, NU);
  assert.equal(s1.kassen[0].saldo, 3);
  assert.deepEqual(s1.kassen[0].inleg, { UA: 3 });
  assert.equal(s0.kassen[0].saldo, 0);
  assert.equal(stort(s1, 42, 'UA', 3, NU), s1);
  assert.equal(s1.kassen[0].log.at(-1).soort, 'storting');
});

test('de log houdt hoogstens 30 regels', () => {
  let s = start().staat;
  for (let i = 0; i < 40; i++) s = stort(s, 0, 'UA', 1, NU + i);
  assert.equal(s.kassen[0].log.length, 30);
  assert.equal(s.kassen[0].log.at(-1).ts, NU + 39);
});

test('kiesDoel op sleutel en op naam, en de foutgevallen', () => {
  const s = start().staat;
  assert.equal(kiesDoel(s, 0, 'UA', 'verbondsschild', NU).staat.kassen[0].doel, 'verbondsschild');
  assert.equal(kiesDoel(s, 0, 'UB', 'Verbondseer', NU).staat.kassen[0].doel, 'verbondseer');
  assert.equal(kiesDoel(s, 0, 'UA', 'gouden verbond', NU).staat.kassen[0].doel, 'gouden_verbond');
  assert.equal(kiesDoel(s, 0, 'UA', 'GOUDEN VERBOND', NU).staat.kassen[0].doel, 'gouden_verbond');
  assert.deepEqual(kiesDoel(s, 0, 'UA', 'gratis geld', NU), { fout: 'onbekend' });
  assert.deepEqual(kiesDoel(s, 0, 'UE', 'verbondseer', NU), { fout: 'geen-kas' });
  assert.deepEqual(kiesDoel(s, 9, 'UA', 'verbondseer', NU), { fout: 'geen-kas' });
  assert.equal(s.kassen[0].doel, null);
});

test('teInwisselen: precies de prijs wel, een eronder niet, kanon alleen als het kan', () => {
  const kas = (saldo, doel) => ({ saldo, doel });
  assert.equal(teInwisselen(kas(25, 'verbondseer'), { kanonKan: false }), 'verbondseer');
  assert.equal(teInwisselen(kas(24, 'verbondseer'), { kanonKan: false }), null);
  assert.equal(teInwisselen(kas(99, null), { kanonKan: true }), null);
  assert.equal(teInwisselen(kas(24, 'verbondskanon'), { kanonKan: true }), 'verbondskanon');
  assert.equal(teInwisselen(kas(24, 'verbondskanon'), { kanonKan: false }), null);
  assert.equal(teInwisselen(kas(23, 'verbondskanon'), { kanonKan: true }), null);
});

test('wisselIn laat de rest staan en houdt het doel; zonder genoeg blijft alles gelijk', () => {
  let s = start().staat;
  s = kiesDoel(s, 0, 'UA', 'verbondsschild', NU).staat;
  s = stort(s, 0, 'UA', 35, NU);
  const r = wisselIn(s, 0, NU + 5);
  assert.equal(r.sleutel, 'verbondsschild');
  assert.equal(r.prijs, 30);
  assert.equal(r.staat.kassen[0].saldo, 5);
  assert.equal(r.staat.kassen[0].doel, 'verbondsschild');
  assert.equal(r.staat.kassen[0].log.at(-1).soort, 'inwisseling');
  assert.equal(s.kassen[0].saldo, 35);
  const nee = wisselIn(r.staat, 0, NU + 6);
  assert.deepEqual({ sleutel: nee.sleutel, prijs: nee.prijs }, { sleutel: null, prijs: 0 });
  assert.equal(nee.staat, r.staat);
});

test('kasVoorLid geeft de kaart met namen, inleg en laatste regel', () => {
  let s = start().staat;
  assert.equal(kasVoorLid(s, 'UE', bijnaam), null);
  s = kiesDoel(s, 0, 'UB', 'verbondseer', NU).staat;
  s = stort(s, 0, 'UA', 3, NU);
  const k = kasVoorLid(s, 'UB', bijnaam);
  assert.equal(k.nummer, 0);
  assert.equal(k.saldo, 3);
  assert.equal(k.doel, 'verbondseer');
  assert.equal(k.prijs, 25);
  assert.equal(k.laatst, 'Bitterbal stortte 3 kroketpunten.');
  assert.deepEqual(k.inleg, [{ naam: 'Bitterbal', bedrag: 3 }]);
  assert.equal(k.beloningen.length, 4);
  assert.deepEqual(k.beloningen.filter(b => b.gekozen).map(b => b.sleutel), ['verbondseer']);
  const zonder = kasVoorLid(start().staat, 'UA', bijnaam);
  assert.equal(zonder.doel, null);
  assert.equal(zonder.prijs, null);
  assert.equal(zonder.laatst, null);
});

test('kasTekst: enkelvoud, meervoud, adres en geen verbond', () => {
  let s = start().staat;
  s = kiesDoel(s, 0, 'UA', 'verbondseer', NU).staat;
  s = stort(s, 0, 'UA', 1, NU);
  const een = kasTekst(kasVoorLid(s, 'UA', bijnaam));
  assert.match(een, /1 kroketpunt\b(?!en)/);
  assert.match(een, /Verbondseer/);
  assert.match(een, /nog 24 kroketpunten te gaan/);
  assert.doesNotMatch(een, /0x/);
  s = stort(s, 0, 'UB', 17, NU);
  const achttien = kasTekst(kasVoorLid(s, 'UA', bijnaam), '0xABC');
  assert.match(achttien, /18 kroketpunten/);
  assert.match(achttien, /0xABC/);
  assert.match(kasTekst(null), /geen verbond/);
});
