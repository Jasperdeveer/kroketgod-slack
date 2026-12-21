// Tests voor de regisseur: de kiezer, de plafonds en de Schatkist. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const R = require('./regie.js');
const { REGIEBOEK, kiesIngreep, ruimte, effectActief, voegEffectToe, ruimOp, betaal, stort, boek, boekNawerking, amsMoment, nieuweStaat } = R;

const UUR = 3_600_000;
const DAG = 24 * UUR;
// Amsterdam in november = UTC+1. Dag 16 = maandag, 18 = woensdag, 21 = zaterdag.
const ams = (dag, uur, min = 0) => Date.UTC(2026, 10, dag, uur - 1, min);
const NU = ams(18, 10); // woensdag 10:00

// Een rng die de gegeven waarden na elkaar geeft en daarna de laatste blijft herhalen.
const rngVan = (...w) => { let i = 0; return () => w[Math.min(i++, w.length - 1)]; };
// Trekkingen per tik: verrassing, ingreep, praatje. Daarna 0.
const ROL_INGREEP = () => rngVan(0.99, 0, 0.99, 0);

const lid = (id, o = {}) => ({
  id, score: 10, actiefVandaag: false, werkdagenStil: 0, verbannen: false, afwezig: false, gast: false,
  zegen: false, goudenKorst: false, geleKaartDezeWeek: false, vergrijpVandaag: false,
  casino: { spellen: 0, netto: 0, winreeks: 0 }, duelGewonnenVandaag: false, ...o,
});
const stand = (o = {}) => ({
  leden: [lid('A'), lid('B'), lid('C'), lid('D')],
  casino: { spellenVandaag: 0, open: true },
  raid: { actief: false, hp: 0, maxHp: 0, weekdag: 3, strijders: 0, leden: 4, extraAanvalVandaag: false },
  kanaal: { laatsteLidBerichtMs: NU - 1000 },
  archiefKandidaat: false,
  ...o,
});
const metLid = (id, o) => stand({ leden: stand().leden.map((l) => (l.id === id ? { ...l, ...o } : l)) });
const rij = (o) => ({ ts: NU - 5 * UUR, id: 'x', laag: 'ingreep', doel: null, punten: 0, soort: 'geven', ...o });
const staatMet = (...log) => ({ ...nieuweStaat(), log });
const kies = (st, staat, o = {}) => kiesIngreep(st, staat, { nu: NU, rng: ROL_INGREEP(), niveau: 'normaal', ...o });
const alleen = (id, st, staat, o = {}) => kies(st, staat, { beschikbaar: [id], ...o });

test('niveau uit geeft altijd null', () => {
  assert.equal(kies(stand(), nieuweStaat(), { niveau: 'uit', rng: () => 0 }), null);
  assert.ok(kies(stand(), nieuweStaat(), { niveau: 'normaal' }));
});

test('buiten het venster (weekend, 18:00) geen ingreep, tenzij forceer', () => {
  const zaterdag = ams(21, 10);
  const avond = ams(18, 18);
  assert.equal(kies(stand(), nieuweStaat(), { nu: zaterdag }), null);
  assert.equal(kies(stand(), nieuweStaat(), { nu: avond }), null);
  assert.equal(kies(stand(), nieuweStaat(), { nu: ams(18, 8, 29) }), null);
  assert.ok(kies(stand(), nieuweStaat(), { nu: zaterdag, forceer: true }));
  assert.ok(kies(stand(), nieuweStaat(), { nu: avond, forceer: true }));
});

test('amsMoment: Amsterdamse dag, weekdag, minuut en week, ook over de wintertijdgrens', () => {
  // Zomertijd eindigt zondag 25 oktober 2026 om 01:00 UTC.
  const voor = amsMoment(Date.UTC(2026, 9, 24, 22, 30)); // 00:30 CEST
  const na = amsMoment(Date.UTC(2026, 9, 25, 22, 30)); // 23:30 CET
  assert.deepEqual(voor, { dag: '2026-10-25', weekdag: 7, minuut: 30, week: '2026-W43' });
  assert.deepEqual(na, { dag: '2026-10-25', weekdag: 7, minuut: 23 * 60 + 30, week: '2026-W43' });
  assert.equal(amsMoment(Date.UTC(2026, 9, 25, 23, 30)).dag, '2026-10-26');
  assert.equal(amsMoment(Date.UTC(2026, 9, 26, 7, 0)).weekdag, 1);
});

test('tempo: binnen 45 minuten na de laatste ingreep niets', () => {
  assert.equal(alleen('duelverbod', stand(), staatMet(rij({ ts: NU - 30 * 60_000 })), {}), null);
  assert.ok(alleen('duelverbod', stand(), staatMet(rij({ ts: NU - 50 * 60_000 })), {}));
});

test('dagbudget: 4 ingrepen bij normaal, de vijfde is null; wild laat meer toe', () => {
  const rijen = (n) => Array.from({ length: n }, (_, i) => rij({ ts: NU - (6 - i) * UUR, id: `x${i}` }));
  assert.ok(alleen('duelverbod', stand(), staatMet(...rijen(3))));
  assert.equal(alleen('duelverbod', stand(), staatMet(...rijen(4))), null);
  assert.ok(alleen('duelverbod', stand(), staatMet(...rijen(4)), { niveau: 'wild' }));
  assert.equal(alleen('duelverbod', stand(), staatMet(...rijen(2)), { niveau: 'laag' }), null);
});

test('forceer slaat tempo, budget en niveau uit over', () => {
  const rijen = Array.from({ length: 4 }, (_, i) => rij({ ts: NU - (30 - i) * 60_000, id: `x${i}` }));
  const k = alleen('duelverbod', stand(), staatMet(...rijen), { forceer: true, niveau: 'uit', rng: () => 0 });
  assert.equal(k.ingreep.id, 'duelverbod');
});

test('een doelwit van vandaag wordt niet nog eens gekozen', () => {
  const st = metLid('A', { casino: { spellen: 3, netto: 12, winreeks: 0 } });
  assert.equal(alleen('beslag', st, nieuweStaat()).doel, 'A');
  assert.equal(alleen('beslag', st, staatMet(rij({ doel: 'A', id: 'gunst_stil' }))), null);
});

test('wie gisteren gestraft werd, krijgt vandaag geen straf (een geschenk mag wel)', () => {
  const st = metLid('A', { casino: { spellen: 3, netto: 12, winreeks: 0 } });
  const gisteren = NU - DAG;
  assert.equal(alleen('beslag', st, staatMet(rij({ ts: gisteren, id: 'beslag', doel: 'A', soort: 'nemen', punten: -3 }))), null);
  assert.ok(alleen('beslag', st, staatMet(rij({ ts: gisteren, id: 'gunst_stil', doel: 'A', soort: 'geven' }))));
});

test('plafond: na 10 genomen punten geen nemen-ingreep meer', () => {
  const st = metLid('A', { casino: { spellen: 3, netto: 12, winreeks: 0 } });
  assert.equal(alleen('beslag', st, staatMet(rij({ laag: 'nawerking', doel: 'Z', punten: -10, soort: 'nemen' }))), null);
  // Bij 9 genomen is er nog 1 ruimte: beslag wordt hooguit 1.
  const k = alleen('beslag', st, staatMet(rij({ laag: 'nawerking', doel: 'Z', punten: -9, soort: 'nemen' })));
  assert.equal(k.punten, -1);
});

test('plafond per lid: hoogstens 5 per dag, en nooit onder nul', () => {
  const leider = stand({ leden: [lid('A', { score: 40 }), lid('B', { score: 20 }), lid('C'), lid('D')] });
  assert.equal(alleen('belasting', leider, nieuweStaat()).punten, -4); // 10% van 40
  const k = alleen('belasting', leider, staatMet(rij({ laag: 'nawerking', doel: 'A', punten: -4, soort: 'nemen' })));
  assert.equal(k.punten, -1); // 5 per lid max, 4 al genomen
  const arm = metLid('A', { score: 3, casino: { spellen: 1, netto: 12, winreeks: 0 } });
  assert.equal(alleen('beslag', arm, nieuweStaat()).punten, -3); // 3 punten: neemt hoogstens 3
  assert.equal(alleen('beslag', metLid('A', { score: 2, casino: { spellen: 1, netto: 12, winreeks: 0 } }), nieuweStaat()).punten, -2);
  assert.equal(alleen('beslag', metLid('A', { score: 0, casino: { spellen: 1, netto: 12, winreeks: 0 } }), nieuweStaat()), null);
});

test('plafond: hoogstens 15 punten per dag weggegeven', () => {
  const donderdag = ams(19, 10);
  const geefRij = (p) => rij({ ts: donderdag - 5 * UUR, id: 'x', punten: p, laag: 'nawerking', doel: 'Z' });
  assert.equal(alleen('loterij_gevuld', stand(), staatMet(geefRij(13)), { nu: donderdag }), null);
  assert.equal(alleen('loterij_gevuld', stand(), staatMet(geefRij(12)), { nu: donderdag }).punten, 3);
});

test('plafond: na één schorsing geen tweede', () => {
  const st = metLid('A', { geleKaartDezeWeek: true });
  const k = alleen('schorsing', st, nieuweStaat());
  assert.equal(k.doel, 'A');
  assert.equal(k.duurMinuten, 60);
  const s = boek(nieuweStaat(), k, { nu: NU - 2 * UUR });
  assert.equal(s.log[0].schorsing, true);
  assert.equal(ruimte(s, NU).schorsing, 0);
  assert.equal(alleen('schorsing', metLid('B', { geleKaartDezeWeek: true }), s), null);
  // ook een schorsing als nawerking telt
  const n = boekNawerking(nieuweStaat(), { nu: NU - 2 * UUR, id: 'stadhouder', doel: 'B', schorsing: true });
  assert.equal(ruimte(n, NU).schorsing, 0);
});

test('ballingen, afwezigen en gasten zijn nooit doelwit', () => {
  const netto = { spellen: 3, netto: 12, winreeks: 0 };
  for (const vlag of ['verbannen', 'afwezig', 'gast']) {
    assert.equal(alleen('beslag', metLid('A', { casino: netto, [vlag]: true }), nieuweStaat()), null, vlag);
  }
  const leider = stand({ leden: [lid('A', { score: 60, gast: true }), lid('B', { score: 40 }), lid('C', { score: 10 }), lid('D')] });
  // De gast telt niet mee: B is koploper (40 tegen 10) en wordt belast.
  assert.equal(alleen('belasting', leider, nieuweStaat()).doel, 'B');
});

test('verrassingen: hoogstens 2 per week, niet op dezelfde dag, dezelfde niet binnen 21 dagen', () => {
  const verr = (ts, id) => rij({ ts, id, laag: 'verrassing', soort: 'verrassing' });
  const rolV = () => rngVan(0, 0.99, 0.99, 0);
  const proef = (...log) => alleen('puntenregen', stand(), staatMet(...log), { rng: rolV() });
  assert.equal(proef().ingreep.laag, 'verrassing');
  // Maandag en dinsdag al een verrassing: de week zit vol.
  assert.equal(proef(verr(ams(16, 10), 'raadsel'), verr(ams(17, 10), 'flitsopdracht')), null);
  // Eén eerder deze week mag nog.
  assert.ok(proef(verr(ams(17, 10), 'raadsel')));
  // Vandaag al een verrassing.
  assert.equal(proef(verr(NU - 4 * UUR, 'raadsel')), null);
  // Dezelfde (afkoel 72 uur voor de kleintjes, 21 dagen voor de rest).
  const groot = (...log) => alleen('raadsel', stand(), staatMet(...log), { rng: rolV() });
  assert.equal(groot(verr(NU - 20 * DAG, 'raadsel')), null);
  assert.ok(groot(verr(NU - 22 * DAG, 'raadsel')));
});

test('praatjes: hoogstens 1 per dag, en ze tellen niet voor het dagbudget', () => {
  const rolP = () => rngVan(0.99, 0.99, 0, 0);
  const alleenPraatje = (staat) => alleen('kroketfeitje', stand(), staat, { rng: rolP() });
  assert.equal(alleenPraatje(nieuweStaat()).ingreep.laag, 'praatje');
  assert.equal(alleenPraatje(staatMet(rij({ id: 'gedachte', laag: 'praatje', soort: 'praatje' }))), null);
  // Een praatje in het log eet het dagbudget niet op: 3 ingrepen + 1 praatje, dan nog een ingreep.
  const log = [0, 1, 2].map((i) => rij({ ts: NU - (6 - i) * UUR, id: `x${i}` }));
  log.push(rij({ ts: NU - 2 * UUR, id: 'gedachte', laag: 'praatje', soort: 'praatje' }));
  assert.equal(alleen('duelverbod', stand(), staatMet(...log)).ingreep.id, 'duelverbod');
  // Een vol dagbudget houdt het praatje niet tegen.
  const vol = [0, 1, 2, 3].map((i) => rij({ ts: NU - (6 - i) * UUR, id: `x${i}` }));
  assert.equal(kies(stand(), staatMet(...vol), { beschikbaar: ['kroketfeitje'], rng: rngVan(0.99, 0, 0, 0) }).ingreep.id, 'kroketfeitje');
});

test('forceer zonder ingreep valt terug op een praatje (max 1 per dag), anders null', () => {
  const geen = metLid('A', {});
  const k = kies(geen, nieuweStaat(), { forceer: true, beschikbaar: ['beslag', 'kroketfeitje'], rng: () => 0 });
  assert.equal(k.ingreep.id, 'kroketfeitje');
  const al = staatMet(rij({ id: 'kroketfeitje', laag: 'praatje', soort: 'praatje' }));
  assert.equal(kies(geen, al, { forceer: true, beschikbaar: ['beslag', 'kroketfeitje'], rng: () => 0 }), null);
});

test('forceer slaat de verrassingslaag over', () => {
  const k = kies(stand(), nieuweStaat(), { forceer: true, beschikbaar: ['puntenregen'], rng: () => 0 });
  assert.equal(k, null);
});

test('beschikbaar (array of Set) beperkt de kandidaten', () => {
  const k = (b) => kies(stand(), nieuweStaat(), { forceer: true, beschikbaar: b, rng: () => 0 });
  assert.equal(k(['inflatie']).ingreep.id, 'inflatie');
  assert.equal(k(new Set(['uitverkoop'])).ingreep.id, 'uitverkoop');
});

test('gewogen keuze: rng 0 kiest de eerste, 0,999 de laatste kandidaat', () => {
  const b = ['duelverbod', 'inflatie', 'dubbele_eer'];
  const k = (r) => kies(stand(), nieuweStaat(), { forceer: true, beschikbaar: b, rng: () => r }).ingreep.id;
  assert.equal(k(0), 'duelverbod');
  assert.equal(k(0.999), 'dubbele_eer');
});

test('na een straf krijgen geef-ingrepen dubbel gewicht', () => {
  const dertien = ams(18, 13);
  const b = ['huis_geeft', 'duelverbod']; // gewicht 2 en 1
  const k = (staat) => kies(stand(), staat, { nu: dertien, forceer: true, beschikbaar: b, rng: () => 0.7 }).ingreep.id;
  assert.equal(k(nieuweStaat()), 'duelverbod'); // 0,7 * 3 = 2,1
  assert.equal(k(staatMet(rij({ ts: dertien - 3 * UUR, id: 'beslag', soort: 'nemen', punten: -3, doel: 'Z' }))), 'huis_geeft'); // 0,7 * 5 = 3,5 < 4
});

test('afkoeltijd en maximum per dag per ingreep', () => {
  const eerder = rij({ ts: NU - 3 * UUR, id: 'duelverbod', soort: 'gril' });
  assert.equal(alleen('duelverbod', stand(), staatMet(eerder)), null); // afkoel 12 uur
  assert.ok(alleen('duelverbod', stand(), staatMet({ ...eerder, ts: NU - 13 * UUR })));
});

test('effecten: een lopend effect blokkeert een tweede en een botsend effect', () => {
  const duel = voegEffectToe(nieuweStaat(), { id: 'e1', soort: 'duelverbod', tot: NU + UUR, data: {} });
  assert.equal(alleen('duelverbod', stand(), duel), null);
  const inflatie = voegEffectToe(nieuweStaat(), { id: 'e2', soort: 'inflatie', tot: NU + UUR, data: {} });
  assert.equal(alleen('uitverkoop', stand(), inflatie), null);
});

test('Schatkist: betaal haalt eerst uit de kist en schept de rest; stort verhoogt', () => {
  const s = stort(nieuweStaat(), 4);
  assert.equal(s.schatkist, 4);
  const r = betaal(s, 6);
  assert.deepEqual([r.uitSchatkist, r.geschapen, r.staat.schatkist], [4, 2, 0]);
  const r2 = betaal(s, 3);
  assert.deepEqual([r2.uitSchatkist, r2.geschapen, r2.staat.schatkist], [3, 0, 1]);
  assert.equal(s.schatkist, 4); // geen mutatie
});

test('effectActief en ruimOp', () => {
  let s = voegEffectToe(nieuweStaat(), { id: 'a', soort: 'dicht', tot: NU + 1000, data: { x: 1 } });
  assert.equal(effectActief(s, 'dicht', NU).id, 'a');
  assert.equal(effectActief(s, 'dicht', NU + 1000), null);
  assert.equal(effectActief(s, 'hogeTafel', NU), null);
  s = { ...s, log: [rij({ ts: NU - 20 * DAG }), rij({ ts: NU - 22 * DAG })] };
  const op = ruimOp(s, NU + 2000);
  assert.deepEqual(op.effecten, []);
  assert.equal(op.log.length, 1);
  assert.equal(op.log[0].ts, NU - 20 * DAG);
});

test('boek en boekNawerking schrijven logregels; nawerking telt niet voor het budget', () => {
  const k = alleen('beslag', metLid('A', { casino: { spellen: 3, netto: 12, winreeks: 0 } }), nieuweStaat());
  const s = boek(nieuweStaat(), k, { nu: NU });
  assert.deepEqual(s.log[0], { ts: NU, id: 'beslag', laag: 'ingreep', doel: 'A', punten: -3, soort: 'nemen' });
  const n = boekNawerking(s, { nu: NU, id: 'gunst_stil', doel: 'B', punten: 2 });
  assert.deepEqual(n.log[1], { ts: NU, id: 'gunst_stil', laag: 'nawerking', doel: 'B', punten: 2, soort: 'geven' });
  const r = ruimte(n, NU);
  assert.deepEqual([r.geven, r.nemen, r.nemenVan('A'), r.nemenVan('B')], [13, 7, 2, 5]);
  // Vier nawerkingen vullen het dagbudget niet.
  let m = nieuweStaat();
  for (let i = 0; i < 4; i++) m = boekNawerking(m, { nu: NU - (5 - i) * UUR, id: `n${i}`, punten: 1 });
  assert.ok(alleen('duelverbod', stand(), m));
});

// ── Voorwaarden: per ingreep een ja en een nee ──
const VOORWAARDEN = {
  huis_geeft: { ja: { nu: ams(18, 13) }, nee: [{ nu: ams(18, 13), stand: stand({ casino: { spellenVandaag: 3, open: true } }) }, { nu: ams(18, 11) }] },
  gunst_stil: { ja: { stand: metLid('C', { werkdagenStil: 3 }) }, nee: { stand: metLid('C', { werkdagenStil: 2 }) } },
  loterij_gevuld: { ja: [{ nu: ams(19, 10) }, { nu: ams(20, 15) }], nee: [{ nu: ams(20, 16, 30) }, { nu: ams(18, 10) }] },
  belasting: {
    ja: { stand: stand({ leden: [lid('A', { score: 40 }), lid('B', { score: 25 }), lid('C'), lid('D')] }) },
    nee: { stand: stand({ leden: [lid('A', { score: 40 }), lid('B', { score: 26 }), lid('C'), lid('D')] }) },
  },
  beslag: { ja: { stand: metLid('A', { casino: { spellen: 3, netto: 10, winreeks: 0 } }) }, nee: { stand: metLid('A', { casino: { spellen: 3, netto: 9, winreeks: 0 } }) } },
  schorsing: { ja: [{ stand: metLid('A', { geleKaartDezeWeek: true }) }, { stand: metLid('A', { vergrijpVandaag: true }) }], nee: { stand: stand() } },
  hoge_tafel: {
    ja: [{ stand: stand({ casino: { spellenVandaag: 10, open: true } }) }, { stand: metLid('A', { casino: { spellen: 3, netto: 0, winreeks: 3 } }) }],
    nee: { stand: stand({ casino: { spellenVandaag: 9, open: true } }) },
  },
  casino_dicht: {
    ja: [{ stand: stand({ casino: { spellenVandaag: 15, open: true } }) }, { stand: metLid('A', { casino: { spellen: 3, netto: -10, winreeks: 0 } }) }],
    nee: [{ stand: stand({ casino: { spellenVandaag: 14, open: true } }) }, { nu: ams(18, 16, 45), stand: stand({ casino: { spellenVandaag: 15, open: true } }) }],
  },
  gouden_uur: { ja: {}, nee: { stand: stand({ casino: { spellenVandaag: 0, open: false } }) } },
  duelverbod: { ja: {}, nee: { staat: voegEffectToe(nieuweStaat(), { id: 'e', soort: 'duelverbod', tot: NU + UUR, data: {} }) } },
  inflatie: { ja: {}, nee: { staat: voegEffectToe(nieuweStaat(), { id: 'e', soort: 'uitverkoop', tot: NU + UUR, data: {} }) } },
  uitverkoop: { ja: {}, nee: { staat: voegEffectToe(nieuweStaat(), { id: 'e', soort: 'inflatie', tot: NU + UUR, data: {} }) } },
  dubbele_eer: { ja: {}, nee: { staat: voegEffectToe(nieuweStaat(), { id: 'e', soort: 'dubbeleEer', tot: NU + UUR, data: {} }) } },
  koploper_uitdagen: { ja: {}, nee: { stand: stand({ leden: [lid('A'), lid('B')] }) } },
  extra_aanvalsdag: {
    ja: { stand: stand({ raid: { actief: true, hp: 70, maxHp: 100, strijders: 1, leden: 4, extraAanvalVandaag: false } }) },
    nee: [
      { nu: ams(17, 10), stand: stand({ raid: { actief: true, hp: 70, maxHp: 100, strijders: 1, leden: 4 } }) },
      { stand: stand({ raid: { actief: true, hp: 60, maxHp: 100, strijders: 1, leden: 4 } }) },
      { stand: stand({ raid: { actief: true, hp: 70, maxHp: 100, strijders: 2, leden: 4 } }) },
      { stand: stand({ raid: { actief: true, hp: 70, maxHp: 100, strijders: 1, leden: 4, extraAanvalVandaag: true } }) },
    ],
  },
  hete_kroket: { ja: { stand: stand({ leden: ['A', 'B', 'C', 'D'].map((id, i) => lid(id, { actiefVandaag: i < 3 })) }) }, nee: [{ nu: ams(18, 16, 30), stand: stand({ leden: ['A', 'B', 'C', 'D'].map((id, i) => lid(id, { actiefVandaag: i < 3 })) }) }, { stand: stand({ leden: ['A', 'B', 'C', 'D'].map((id, i) => lid(id, { actiefVandaag: i < 2 })) }) }] }, // M3: niet meer na 16:00
  flitsopdracht: { ja: { stand: stand({ leden: ['A', 'B', 'C'].map((id, i) => lid(id, { actiefVandaag: i < 2 })) }) }, nee: { stand: stand({ leden: ['A', 'B', 'C'].map((id, i) => lid(id, { actiefVandaag: i < 1 })) }) } },
  raadsel: { ja: {}, nee: { staat: staatMet(rij({ ts: NU - 2 * DAG, id: 'raadsel', laag: 'verrassing', soort: 'verrassing' })) } },
  stadhouder: { ja: { stand: metLid('B', { actiefVandaag: true }) }, nee: { stand: stand() } },
  herverdeling: {
    ja: { stand: stand({ leden: [lid('A', { score: 60 }), lid('B', { score: 30 }), lid('C', { score: 20 }), lid('D', { score: 19 })] }) },
    nee: { stand: stand({ leden: [lid('A', { score: 60 }), lid('B', { score: 30 }), lid('C', { score: 20 }), lid('D', { score: 20 })] }) },
  },
  archief_spreekt: { ja: { stand: stand({ archiefKandidaat: { tekst: 'x' } }) }, nee: { stand: stand() } },
  bliksem: { ja: { stand: stand({ raid: { actief: true, hp: 50, maxHp: 100, strijders: 1, leden: 4 } }) }, nee: { stand: stand() } },
  omgekeerd_uur: { ja: {}, nee: { staat: voegEffectToe(nieuweStaat(), { id: 'e', soort: 'omgekeerdUur', tot: NU + UUR, data: {} }) } },
  puntenregen: { ja: {}, nee: { staat: staatMet(rij({ ts: NU - DAG, id: 'puntenregen', laag: 'verrassing', soort: 'verrassing' })) } },
  woede_bij_stilte: {
    ja: { nu: ams(18, 12), stand: stand({ kanaal: { laatsteLidBerichtMs: ams(18, 12) - 3 * UUR } }) },
    nee: [{ nu: ams(18, 12), stand: stand({ kanaal: { laatsteLidBerichtMs: ams(18, 12) - 2 * UUR } }) }, { stand: stand({ kanaal: { laatsteLidBerichtMs: null } }) },
      // I2: de nacht telt niet als stilte: 08:40 (stil sinds gisteren) en 11:00 (venster pas 150 minuten open) zijn nog geen drie uur stilte
      { nu: ams(18, 8, 40), stand: stand({ kanaal: { laatsteLidBerichtMs: ams(17, 18) } }) },
      { nu: ams(18, 11), stand: stand({ kanaal: { laatsteLidBerichtMs: ams(17, 18) } }) }],
  },
  casinoroddel: { ja: { stand: stand({ casino: { spellenVandaag: 1, open: true } }) }, nee: { stand: stand() } },
  kroketfeitje: { ja: {}, nee: { staat: staatMet(rij({ ts: NU - 2 * UUR, id: 'kroketfeitje', laag: 'praatje', soort: 'praatje' })) } },
  gedachte: { ja: {}, nee: { staat: staatMet(rij({ ts: NU - 2 * UUR, id: 'gedachte', laag: 'praatje', soort: 'praatje' })) } },
  // ── deel B ──
  premie: {
    ja: [{}, { stand: metLid('C', { ontsnapt: true, score: 0 }) }],
    nee: [
      { stand: stand({ leden: ['A', 'B', 'C', 'D'].map((id) => lid(id, { score: 0 })) }) },
      { nu: ams(20, 10) },
      { stand: stand({ premieDezeWeek: true }) },
      { staat: staatMet(rij({ id: 'x', doel: 'A', soort: 'gril' })) },
    ],
  },
  stille_missie: { ja: { stand: metLid('B', { actiefVandaag: true }) }, nee: [{ stand: stand() }, { stand: stand({ missieLoopt: true, leden: [lid('A', { actiefVandaag: true })] }) }] },
  ketter_voordracht: {
    ja: { stand: metLid('C', { ketterij: 'ketchup op mijn kroket' }) },
    nee: [
      { stand: stand() },
      { stand: metLid('C', { ketterij: 'x', geleKaartDezeWeek: true }) },
      { stand: { ...metLid('C', { ketterij: 'x' }), raad: { pollLoopt: true } } },
      { stand: metLid('C', { ketterij: 'x' }), staat: staatMet(rij({ id: 'schorsing', schorsing: true, soort: 'nemen' })) },
    ],
  },
  licht_tribunaal: {
    ja: [{ stand: metLid('C', { ketterij: 'air fryer' }) }, { stand: metLid('C', { kaarten30: 2 }) }],
    nee: [
      { stand: stand() },
      { stand: metLid('C', { kaarten30: 1 }) },
      { stand: { ...metLid('C', { ketterij: 'x' }), zaakLoopt: true } },
      { stand: stand({ leden: [lid('A'), lid('B'), lid('C', { ketterij: 'x' })] }) },
      { stand: metLid('C', { ketterij: 'x' }), staat: staatMet(rij({ ts: ams(17, 10), id: 'belasting', doel: 'C', soort: 'nemen', punten: -2 })) },
    ],
  },
  genade: {
    ja: { stand: metLid('D', { verbannen: true, berouw: true }) },
    nee: [{ stand: metLid('D', { verbannen: true }) }, { stand: metLid('D', { berouw: true }) }, { stand: stand() }],
  },
  zegendag: { ja: {}, nee: { stand: stand({ leden: [lid('A'), lid('B')] }) } },
  verbondsdag: {
    ja: { stand: stand({ verbondenAan: true }) },
    nee: [{ stand: stand() }, { stand: stand({ verbondenAan: true, leden: [lid('A'), lid('B', { inVerbond: true }), lid('C', { inVerbond: true })] }) }],
  },
  klachtenuur: { ja: {}, nee: [{ nu: ams(18, 11) }, { stand: stand({ raad: { pollLoopt: true } }) }] },
  vrijgevige_bui: {
    ja: { stand: stand({ leden: ['A', 'B', 'C'].map((id, i) => lid(id, { actiefVandaag: i < 2 })) }) },
    nee: { stand: stand({ leden: ['A', 'B', 'C'].map((id, i) => lid(id, { actiefVandaag: i < 1 })) }) },
  },
  seizoensdag: {
    ja: { stand: stand({ seizoen: { actief: true, dreiging: 'zuurvet' } }) },
    nee: [{ stand: stand() }, { stand: stand({ seizoen: { actief: false, dreiging: 'zuurvet' } }) }, { stand: stand({ seizoen: { actief: true, dreiging: 'onbekend' } }) }],
  },
};

const kan = (id, { stand: st = stand(), nu = NU, staat = nieuweStaat() } = {}) => {
  const laag = REGIEBOEK.find((i) => i.id === id).laag;
  const rng = rngVan(...{ verrassing: [0, 0.99, 0.99], ingreep: [0.99, 0, 0.99], praatje: [0.99, 0.99, 0] }[laag], 0);
  return kiesIngreep(st, staat, { nu, rng, niveau: 'wild', beschikbaar: [id] })?.ingreep.id === id;
};
const lijst = (x) => (Array.isArray(x) ? x : [x]);

for (const [id, { ja, nee }] of Object.entries(VOORWAARDEN)) {
  test(`voorwaarde ${id}`, () => {
    lijst(ja).forEach((o, i) => assert.ok(kan(id, o), `${id} ja #${i}`));
    lijst(nee).forEach((o, i) => assert.equal(kan(id, o), false, `${id} nee #${i}`));
  });
}

test('elke regel in het regieboek heeft een voorwaarde-test en de vereiste velden', () => {
  assert.deepEqual(REGIEBOEK.map((i) => i.id).filter((id) => !VOORWAARDEN[id]), []);
  for (const i of REGIEBOEK) {
    assert.ok(['ingreep', 'verrassing', 'praatje'].includes(i.laag), i.id);
    assert.equal(typeof i.voorwaarde, 'function', i.id);
    assert.equal(typeof i.kiesDoel, 'function', i.id);
    assert.ok(i.gewicht > 0 && i.afkoelUren >= 0 && i.maxPerDag >= 1, i.id);
    assert.equal(typeof i.opdracht, 'string', i.id);
  }
});

test('de belasting noemt de reden en rekent 10% met minimum 2 en maximum 5', () => {
  const k = (score) => alleen('belasting', stand({ leden: [lid('A', { score }), lid('B', { score: 0 }), lid('C', { score: 0 })] }), nieuweStaat());
  assert.equal(k(20).punten, -2);
  assert.equal(k(100).punten, -5);
  assert.match(k(20).reden, /20 punten voor/);
});

test('isoWeek via amsMoment: 4 jan 2027 is week 1, een gewone datum klopt ook', () => {
  assert.equal(amsMoment(Date.UTC(2027, 0, 4, 10)).week, '2027-W01');
  assert.equal(amsMoment(Date.UTC(2026, 10, 18, 10)).week, '2026-W47');
  assert.equal(amsMoment(Date.UTC(2027, 0, 3, 10)).week, '2026-W53');
});

test('woede_bij_stilte blijft kandidaat bij meer dan 10 leden', () => {
  const leden = Array.from({ length: 12 }, (_, i) => lid(`L${i}`));
  assert.ok(kan('woede_bij_stilte', { nu: ams(18, 12), stand: stand({ leden, kanaal: { laatsteLidBerichtMs: ams(18, 12) - 3 * UUR } }) }));
});

test('M3: een schorsing via de overrule (nawerking) gisteren houdt een straf van vandaag tegen', () => {
  const gisteren = rij({ ts: NU - DAG, id: 'overrule', laag: 'nawerking', doel: 'A', punten: 0, schorsing: true });
  const k = alleen('belasting', stand({ leden: [lid('A', { score: 40 }), lid('B', { score: 10 }), lid('C', { score: 5 })] }), staatMet(gisteren));
  assert.ok(!k || k.doel !== 'A', 'A is gisteren geschorst en wordt vandaag niet belast');
});

test('M4: gouden_uur is geen kandidaat zonder ruimte om te geven', () => {
  const vol = staatMet(rij({ ts: NU - 5 * UUR, id: 'puntenregen', laag: 'nawerking', doel: 'A', punten: 15 }));
  assert.equal(alleen('gouden_uur', stand(), vol), null);
  assert.ok(alleen('gouden_uur', stand(), nieuweStaat()));
});

test('M8: duelverbod botst met een lopende uitdaging', () => {
  const staat = { ...nieuweStaat(), effecten: [{ id: 'u1', soort: 'uitdaging', tot: NU + UUR, data: {} }] };
  assert.equal(alleen('duelverbod', stand(), staat), null);
});

test('T6: casinoroddel wacht als het casino dicht is', () => {
  const dicht = stand({ casino: { spellenVandaag: 5, open: false } });
  assert.equal(alleen('casinoroddel', dicht, nieuweStaat(), { forceer: true }), null);
  assert.ok(alleen('casinoroddel', stand({ casino: { spellenVandaag: 5, open: true } }), nieuweStaat(), { forceer: true }));
});

// ── Taak 8a: verrassingen (puur) ──
test('8a: de kiezer kiest geen tweede verrassing zolang er een loopt (ook niet geforceerd)', () => {
  const lopend = { ...nieuweStaat(), verrassing: { id: 'raadsel', start: NU, tot: NU + UUR, data: {} } };
  const verr = () => ({ rng: rngVan(0, 0.99, 0.99) }); // trekking 1 = verrassing
  assert.ok(alleen('raadsel', stand(), nieuweStaat(), verr()));
  assert.equal(alleen('raadsel', stand(), lopend, verr()), null);
  assert.equal(alleen('puntenregen', stand(), lopend, verr()), null);
  // een vastgelopen staat (ruim voorbij `tot`) blokkeert niet eeuwig
  const oud = { ...nieuweStaat(), verrassing: { id: 'raadsel', start: NU - 9 * UUR, tot: NU - 8 * UUR, data: {} } };
  assert.ok(alleen('raadsel', stand(), oud, verr()));
});

test('8a: normaliseer en raadselGoed: hoofdletters, accenten en leestekens tellen niet', () => {
  assert.equal(R.normaliseer('  Frikándel, SPECIAAL!! '), 'frikandel speciaal');
  assert.ok(R.RAADSELS.length >= 8 && R.RAADSELS.length <= 12);
  for (const r of R.RAADSELS) assert.ok(r.vraag && r.antwoorden.length >= 1, r.vraag);
  const r = R.RAADSELS[0];
  assert.ok(R.raadselGoed(0, `Ik denk: ${r.antwoorden[0].toUpperCase()}!`));
  assert.ok(!R.raadselGoed(0, 'geen idee'));
  assert.ok(!R.raadselGoed(0, ''));
  assert.ok(!R.raadselGoed(99, 'x'));
});

test('8a: bevatWoord: heel woord, genormaliseerd', () => {
  assert.ok(R.bevatWoord('Een KROKET voor mij', 'kroket'));
  assert.ok(!R.bevatWoord('kroketten', 'kroket'));
  assert.ok(!R.bevatWoord('', 'kroket'));
});

test('8a: hete kroket: doorgeven verlengt met 10 minuten tot hoogstens 90, alleen de houder geeft door', () => {
  const d0 = R.heteKroketStart('A', NU);
  assert.equal(d0.deadline, NU + 30 * 60_000);
  assert.equal(d0.einde, NU + 90 * 60_000);
  assert.equal(R.heteKroketGeefDoor(d0, 'B', 'C'), null);
  assert.equal(R.heteKroketGeefDoor(d0, 'A', 'A'), null);
  const d1 = R.heteKroketGeefDoor(d0, 'A', 'B');
  assert.equal(d1.houder, 'B');
  assert.equal(d1.deadline, NU + 40 * 60_000);
  let d = d1;
  for (let i = 0; i < 20; i++) d = R.heteKroketGeefDoor(d, d.houder, d.houder === 'A' ? 'B' : 'A');
  assert.equal(d.deadline, NU + 90 * 60_000);
  assert.ok(R.heteKroketOntploft(d0, NU + 30 * 60_000));
  assert.ok(!R.heteKroketOntploft(d0, NU + 29 * 60_000));
});

test('8a: hete kroket: de vaakste doorgever (gelijk: de eerste)', () => {
  let d = R.heteKroketStart('A', NU);
  assert.equal(R.heteKroketTopDoorgever(d), null);
  d = R.heteKroketGeefDoor(d, 'A', 'B');
  d = R.heteKroketGeefDoor(d, 'B', 'C');
  assert.equal(R.heteKroketTopDoorgever(d), 'A');
  d = R.heteKroketGeefDoor(d, 'C', 'B');
  d = R.heteKroketGeefDoor(d, 'B', 'A');
  assert.equal(R.heteKroketTopDoorgever(d), 'B');
});

test('I1c: raadselGoed accepteert het antwoord alleen als (bijna) heel bericht: geen hagel, geen ontkenning', () => {
  const idx = (w) => R.RAADSELS.findIndex((r) => r.antwoorden.includes(w));
  const kr = idx('kroket');
  assert.ok(R.raadselGoed(kr, 'ik denk de kroket!'));
  const hagel = R.RAADSELS.flatMap((r) => r.antwoorden.slice(0, 1)).join(' ');
  for (let i = 0; i < R.RAADSELS.length; i++) assert.ok(!R.raadselGoed(i, hagel), `hagel wint raadsel ${i}`);
  assert.ok(!R.raadselGoed(kr, 'dat is zeker niet de kroket'));
  assert.ok(!R.raadselGoed(kr, 'wat een mooie kroket heb ik daar gisteren gegeten met mosterd'));
  // de drie slechte raadsels zijn vervangen: geen losse getalsantwoorden meer, en geen "driehonderd keer gefrituurd"
  for (const r of R.RAADSELS) assert.ok(!r.antwoorden.some((a) => /^\d+$/.test(a)) && !/driehonderd/.test(r.vraag), r.vraag);
  assert.ok(!R.RAADSELS.some((r) => r.antwoorden.includes('koploper')));
});

test('I4: de verrassingskans is 0,008 (ongeveer een per week)', () => {
  assert.equal(R.VERRASSING_KANS, 0.008);
});

// ── Spoor 3 deel B ──
test('deel B: de tien nieuwe regels staan na de bestaande ingrepen, ketter_voordracht met schorsing', () => {
  const ids = REGIEBOEK.map((i) => i.id);
  const nieuw = ['premie', 'stille_missie', 'ketter_voordracht', 'licht_tribunaal', 'genade', 'zegendag', 'verbondsdag', 'klachtenuur', 'vrijgevige_bui', 'seizoensdag'];
  assert.deepEqual(ids.filter((id) => nieuw.includes(id)), nieuw);
  const eerste = ids.indexOf('premie');
  assert.ok(ids.slice(0, eerste).every((id) => !nieuw.includes(id)));
  assert.equal(REGIEBOEK.find((i) => i.id === 'ketter_voordracht').schorsing, true);
  for (const id of nieuw) assert.equal(REGIEBOEK.find((i) => i.id === id).maxPerDag, 1, id);
});

test('premie: een ontsnapte balling gaat voor de koploper', () => {
  const st = stand({ leden: [lid('A', { score: 40 }), lid('B'), lid('C', { ontsnapt: true, score: 2 }), lid('D')] });
  assert.equal(alleen('premie', st, nieuweStaat()).doel, 'C');
  assert.equal(alleen('premie', stand({ leden: [lid('A', { score: 40 }), lid('B'), lid('C'), lid('D')] }), nieuweStaat()).doel, 'A');
});

test('ketter_voordracht: boeken geeft een logregel met schorsing: true', () => {
  const k = alleen('ketter_voordracht', metLid('C', { ketterij: 'x' }), nieuweStaat());
  assert.equal(k.doel, 'C');
  assert.equal(k.duurMinuten, 15);
  assert.equal(boek(nieuweStaat(), k, { nu: NU }).log[0].schorsing, true);
});

test('licht_tribunaal: ketterij gaat voor kaarten', () => {
  const st = stand({ leden: [lid('A', { kaarten30: 3 }), lid('B', { ketterij: 'magnetron' }), lid('C'), lid('D')] });
  const k = alleen('licht_tribunaal', st, nieuweStaat());
  assert.equal(k.doel, 'B');
  assert.equal(k.duurMinuten, 30);
});

test('een verbannen lid zonder berouw is nooit doelwit van welke ingreep dan ook', () => {
  const st = metLid('D', { verbannen: true, ketterij: 'x', kaarten30: 5, ontsnapt: true, werkdagenStil: 9, actiefVandaag: true, geleKaartDezeWeek: true });
  for (const i of REGIEBOEK.filter((x) => x.laag === 'ingreep')) {
    const k = kiesIngreep({ ...st, verbondenAan: true }, nieuweStaat(), { nu: NU, rng: () => 0, forceer: true, beschikbaar: [i.id] });
    assert.notEqual(k?.doel, 'D', i.id);
  }
});

test('uitlokken: de actie van de ingreep triplet het gewicht (zegendag 1 / verbondsdag 3 van 4)', () => {
  const rng = rngVan(0.99, 0, 0.99, 0.3);
  const rng2 = rngVan(0.99, 0, 0.99, 0.3);
  const basis = { verbondenAan: true };
  const kiesMet = (st, r) => kiesIngreep(st, nieuweStaat(), { nu: NU, rng: r, niveau: 'normaal', beschikbaar: ['zegendag', 'verbondsdag'] }).ingreep.id;
  assert.equal(R.UITLOK_FACTOR, 3);
  assert.equal(kiesMet(stand({ ...basis, opdrachtActies: ['verbond_gesloten'] }), rng), 'verbondsdag');
  assert.equal(kiesMet(stand(basis), rng2), 'zegendag');
});

test('isKetterij: airfryer, magnetron, hete lucht en ketchup op de kroket', () => {
  for (const t of ['ketchup op mijn kroket', 'mijn Air Fryer is kapot', 'heteluchtoven', 'magnetronkroket', 'AIRFRYER!']) assert.equal(R.isKetterij(t), true, t);
  for (const t of ['ketchup bij de friet', 'een goudbruine kroket', '', null, 'De Ketchup-Vloedgolf valt de kroket aan', 'ketchupkroket']) assert.equal(R.isKetterij(t), false, String(t));
});

test('restVanDag: minuten tot 24:00 Amsterdamse tijd, ook over de wintertijdgrens', () => {
  assert.equal(R.restVanDag(ams(18, 10)), 840);
  assert.equal(R.restVanDag(ams(18, 23, 30)), 30);
  assert.equal(R.restVanDag(Date.UTC(2026, 9, 25, 22, 30)), 30); // 23:30 CET, zondag van de wintertijd
});

test('zaak: nieuweStaat heeft zaak null en ruimOp laat een zaak staan', () => {
  assert.equal(nieuweStaat().zaak, null);
  const zaak = { id: 'z1', doel: 'C', grond: 'ketterij', citaat: 'x', titel: 'Ketter van de Dag', stemmen: {}, sluitTs: NU - 3 * DAG, kanaal: 'K' };
  assert.deepEqual(ruimOp({ ...nieuweStaat(), zaak }, NU + 10 * DAG).zaak, zaak);
});

test('SEIZOENSDAGEN: een regel voor verkilling, zuurvet en ketchupvloed', () => {
  const S = R.SEIZOENSDAGEN;
  assert.deepEqual(Object.keys(S).sort(), ['ketchupvloed', 'verkilling', 'zuurvet']);
  assert.deepEqual([S.verkilling.actie, S.zuurvet.actie, S.ketchupvloed.actie], ['offer', 'eer_gegeven', 'duel']);
  for (const d of Object.values(S)) assert.ok(d.naam && d.uitleg);
});

test('zegendag en seizoensdag duren tot het einde van de dag', () => {
  const z = alleen('zegendag', stand(), nieuweStaat());
  assert.equal(z.duurMinuten, 840);
});

test('een afkoeling (casino dicht van buiten de regie) telt voor afkoeltijd en dagmaximum, niet als ingreep', () => {
  const vol = stand({ casino: { spellenVandaag: 15, open: true } });
  const dicht = { ingreep: { id: 'casino_dicht', laag: 'afkoeling', soort: 'casino' } };
  const st = boek(nieuweStaat(), dicht, { nu: NU - 3 * UUR, punten: 0 });
  assert.deepEqual(st.log, [{ ts: NU - 3 * UUR, id: 'casino_dicht', laag: 'afkoeling', doel: null, punten: 0, soort: 'casino' }]);
  assert.equal(kan('casino_dicht', { stand: vol, staat: st }), false, 'binnen 24 uur sluit de regisseur het casino niet nog eens');
  assert.equal(kan('casino_dicht', { stand: vol, staat: st, nu: NU + DAG }), true, 'na 24 uur weer wel');
  assert.equal(kan('hoge_tafel', { stand: vol, staat: st }), true, 'het telt niet voor het tempo of het dagbudget van de regisseur');
  assert.equal(ruimte(st, NU).geven, 15);
});
