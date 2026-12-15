'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DAGGRENS, VERBOND_RIJP_MS, keurOverboeking, redenTekst, telOp, vandaagOvergeboekt, sleutel } = require('./muntoverboeking');

const ADR = { A: '0xa1', B: '0xb1', B2: '0xb2', C: '0xc1', KAS: '0xca5', VREEMD: '0xff' };
// UA en UB zijn bondgenoten, UC is een lid zonder verbond; UA heeft kas 1.
function maakCtx(extra = {}) {
  return {
    aan: true, overboekenAan: true, alliantiesActief: true,
    lidVanEigen: (a) => ({ [ADR.A]: 'UA', [ADR.B]: 'UB', [ADR.C]: 'UC' })[a] || null,
    lidVanAdres: (a) => ({ [ADR.A]: 'UA', [ADR.B]: 'UB', [ADR.C]: 'UC' })[a] || null,
    kasVanAdres: (a) => (a === ADR.KAS ? { nummer: 1, leden: ['UA', 'UB'] } : null),
    bondgenoten: (id) => (id === 'UA' ? ['UB'] : id === 'UB' ? ['UA'] : []),
    rijp: () => true,
    verbannen: () => false,
    score: () => 20,
    vandaag: () => 0,
    ...extra,
  };
}
const o = (extra = {}) => ({ van: ADR.A, naar: ADR.B, bedrag: 5, txHash: '0xt', logIndex: 0, blok: 1, ...extra });

test('constanten', () => {
  assert.strictEqual(DAGGRENS, 10);
  assert.strictEqual(VERBOND_RIJP_MS, 86_400_000);
});

test('geldig naar bondgenoot', () => {
  assert.deepStrictEqual(keurOverboeking(o(), maakCtx()), { telt: true, van: 'UA', naar: 'UB', kas: null });
});

test('geldig naar eigen kas zonder 24 uur', () => {
  const r = keurOverboeking(o({ naar: ADR.KAS }), maakCtx({ rijp: () => false }));
  assert.deepStrictEqual(r, { telt: true, van: 'UA', naar: null, kas: 1 });
});

test('bedrag 0 negeren', () => {
  assert.deepStrictEqual(keurOverboeking(o({ bedrag: 0 }), maakCtx()), { negeer: true });
});

test('vreemde afzender negeren', () => {
  assert.deepStrictEqual(keurOverboeking(o({ van: ADR.VREEMD }), maakCtx()), { negeer: true });
});

test('oud adres van een lid na opnieuw koppelen: negeren', () => {
  const ctx = maakCtx({ lidVanEigen: (a) => (a === ADR.A ? null : null), lidVanAdres: (a) => (a === ADR.A ? 'UA' : null) });
  assert.deepStrictEqual(keurOverboeking(o(), ctx), { negeer: true });
});

test('naar vreemd adres: geen-bondgenoot', () => {
  assert.deepStrictEqual(keurOverboeking(o({ naar: ADR.VREEMD }), maakCtx()), { telt: false, van: 'UA', reden: 'geen-bondgenoot' });
});

test('naar lid dat geen bondgenoot is: geen-bondgenoot', () => {
  assert.strictEqual(keurOverboeking(o({ naar: ADR.C }), maakCtx()).reden, 'geen-bondgenoot');
});

test('naar tweede (niet huidig gekoppeld) adres van bondgenoot: geen-bondgenoot', () => {
  assert.strictEqual(keurOverboeking(o({ naar: ADR.B2 }), maakCtx()).reden, 'geen-bondgenoot');
});

test('naar kas van een ander verbond: geen-bondgenoot', () => {
  const ctx = maakCtx({ kasVanAdres: () => ({ nummer: 2, leden: ['UC', 'UD'] }) });
  assert.strictEqual(keurOverboeking(o({ naar: ADR.KAS }), ctx).reden, 'geen-bondgenoot');
});

test('uit', () => {
  assert.strictEqual(keurOverboeking(o(), maakCtx({ overboekenAan: false })).reden, 'uit');
  assert.strictEqual(keurOverboeking(o(), maakCtx({ aan: false })).reden, 'uit');
});

test('pauze', () => {
  assert.strictEqual(keurOverboeking(o(), maakCtx({ alliantiesActief: false })).reden, 'pauze');
});

test('verbannen afzender en ontvanger', () => {
  assert.strictEqual(keurOverboeking(o(), maakCtx({ verbannen: (id) => id === 'UB' })).reden, 'verbannen');
  assert.strictEqual(keurOverboeking(o(), maakCtx({ verbannen: (id) => id === 'UA' })).reden, 'verbannen');
});

test('te-vroeg naar bondgenoot', () => {
  assert.strictEqual(keurOverboeking(o(), maakCtx({ rijp: () => false })).reden, 'te-vroeg');
});

test('te-weinig', () => {
  const r = keurOverboeking(o({ bedrag: 5 }), maakCtx({ score: () => 3 }));
  assert.deepStrictEqual(r, { telt: false, van: 'UA', reden: 'te-weinig' });
});

test('daggrens en precies op de grens', () => {
  assert.strictEqual(keurOverboeking(o({ bedrag: 3 }), maakCtx({ vandaag: () => 8 })).reden, 'daggrens');
  assert.strictEqual(keurOverboeking(o({ bedrag: 3 }), maakCtx({ vandaag: () => 7 })).telt, true);
});

test('daggrens per lid blijft gelden na andere wallet', () => {
  const ctx = maakCtx({ vandaag: (id) => (id === 'UA' ? 9 : 0) });
  assert.strictEqual(keurOverboeking(o({ bedrag: 2 }), ctx).reden, 'daggrens');
});

test('daggrens telt stortingen in de kas mee', () => {
  assert.strictEqual(keurOverboeking(o({ naar: ADR.KAS, bedrag: 3 }), maakCtx({ vandaag: () => 8 })).reden, 'daggrens');
});

test('volgorde: geen-bondgenoot vóór pauze', () => {
  const ctx = maakCtx({ alliantiesActief: false });
  assert.strictEqual(keurOverboeking(o({ naar: ADR.VREEMD }), ctx).reden, 'geen-bondgenoot');
});

test('redenTekst in u-vorm met enkelvoud en meervoud', () => {
  const eind = 'De Kroket God zet ze binnen een minuut terug in uw wallet.';
  const een = redenTekst('geen-bondgenoot', { bedrag: 1, vandaag: 0, score: 0 });
  const twee = redenTekst('geen-bondgenoot', { bedrag: 2, vandaag: 0, score: 0 });
  assert.ok(een.startsWith('Uw overboeking van 1 kroketpunt telt niet: u kunt alleen overboeken naar uw bondgenoten en de kas van uw verbond.'));
  assert.ok(twee.includes('2 kroketpunten'));
  assert.ok(een.endsWith(eind));
  assert.ok(redenTekst('daggrens', { bedrag: 3, vandaag: 8, score: 0 }).includes('u heeft vandaag al 8 van de 10 kroketpunten overgeboekt.'));
  assert.ok(redenTekst('te-weinig', { bedrag: 5, vandaag: 0, score: 1 }).includes('u heeft nu 1 kroketpunt in het spel. Uw wallet liep nog achter.'));
  assert.ok(redenTekst('te-weinig', { bedrag: 5, vandaag: 0, score: 3 }).includes('3 kroketpunten in het spel'));
  assert.ok(redenTekst('te-vroeg', { bedrag: 2 }).includes('u bent nog geen 24 uur bondgenoten.'));
  assert.ok(redenTekst('pauze', { bedrag: 2 }).includes('verbonden staan nu op pauze.'));
  assert.ok(redenTekst('verbannen', { bedrag: 2 }).includes('u of de ontvanger is verbannen.'));
  assert.ok(redenTekst('uit', { bedrag: 2 }).includes('overboeken staat nu uit.'));
  for (const r of ['uit', 'pauze', 'verbannen', 'te-vroeg', 'te-weinig', 'daggrens', 'geen-bondgenoot']) {
    assert.ok(redenTekst(r, { bedrag: 2, vandaag: 1, score: 1 }).endsWith(eind), r);
  }
});

test('boek houdt twee dagen en telt per lid', () => {
  let b = {};
  b = telOp(b, '2026-12-13', 'UA', 2);
  b = telOp(b, '2026-12-14', 'UA', 3);
  b = telOp(b, '2026-12-15', 'UA', 4);
  b = telOp(b, '2026-12-15', 'UA', 1);
  assert.deepStrictEqual(Object.keys(b).sort(), ['2026-12-14', '2026-12-15']);
  assert.strictEqual(vandaagOvergeboekt(b, '2026-12-15', 'UA'), 5);
  assert.strictEqual(vandaagOvergeboekt(b, '2026-12-15', 'UB'), 0);
  assert.strictEqual(vandaagOvergeboekt(b, '2026-12-13', 'UA'), 0);
  assert.strictEqual(vandaagOvergeboekt(undefined, '2026-12-15', 'UA'), 0);
});

test('sleutel', () => {
  assert.strictEqual(sleutel({ txHash: '0xabc', logIndex: 3 }), '0xabc:3');
});
