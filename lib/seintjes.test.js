// Tests voor de seintjesplanner (lib/seintjes.js): het pure deel, met een vaste `nu` en een nep-stuur. Run: `npm test`.
// Alleen de seedleden UA..UF.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { seintjesRonde, kandidaten, ruimOp, seintjeTekst, VENSTER_MS } = require('./seintjes.js');

const NU = Date.parse('2026-12-15T10:00:00Z'); // dinsdag 11:00 Amsterdam
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60_000;

// Een item zoals lib/appopenstaand.js het geeft.
const item = (sleutel, overMin, extra = {}) => ({
  sleutel, soort: 'deadline', titel: `Titel ${sleutel}`, wanneer: overMin === null ? null : iso(NU + overMin * MIN),
  tekst: `Tekst ${sleutel}.`, actie: 'een_knop', dringend: overMin !== null && overMin <= 120, ...extra,
});

// Een nep-stuur dat per aanroep de status uit `antwoorden` geeft (standaard 'verstuurd') en alles onthoudt.
function nepStuur(antwoorden = {}) {
  const gestuurd = [];
  const stuur = async (userId, tekst, it) => {
    gestuurd.push({ userId, tekst, sleutel: it.sleutel });
    const a = antwoorden[`${userId}:${it.sleutel}`] ?? antwoorden[userId] ?? 'verstuurd';
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a() : a;
  };
  return { stuur, gestuurd };
}

test('kandidaten: binnen het uur, nog niet voorbij, dringend en met een actie', () => {
  assert.equal(VENSTER_MS, 60 * MIN);
  const lijst = [
    item('a', 30),
    item('b', 60), // precies een uur: telt mee
    item('c', 61), // net te laat
    item('d', -1), // al voorbij
    item('e', 20, { actie: undefined }), // niets aan te doen
    item('f', 20, { dringend: false }),
    item('g', null),
    item('h', 10, { wanneer: 'morgen' }),
    { sleutel: '', wanneer: iso(NU + 5 * MIN), dringend: true, actie: 'x' },
    null, 'tekst',
  ];
  assert.deepEqual(kandidaten(lijst, NU).map((x) => x.sleutel), ['a', 'b']);
  assert.deepEqual(kandidaten(undefined, NU), []);
  // Een deadline met meer knoppen (de veiling: +1 of +3) heeft geen actie, maar wel iets te doen: index.js zet dan
  // kanHandelen. Iets wat alleen kanHandelen zegt maar geen true is, telt niet.
  assert.deepEqual(kandidaten([item('v', 30, { actie: undefined, kanHandelen: true }), item('w', 30, { actie: undefined, kanHandelen: 'ja' })], NU)
    .map((x) => x.sleutel), ['v']);
});

test('seintjesRonde: één seintje per lid per sleutel; de volgende ronde niet nog eens', async () => {
  const { stuur, gestuurd } = nepStuur();
  const openstaand = { UA: [item('stembord:2026-12-14', 40)], UB: [item('claim:UA:1765790000', 50)] };
  let r = await seintjesRonde({ leden: ['UA', 'UB'], openstaandVan: (id) => openstaand[id], stuur, staat: {}, nu: NU });
  assert.deepEqual(gestuurd.map((g) => [g.userId, g.sleutel]), [['UA', 'stembord:2026-12-14'], ['UB', 'claim:UA:1765790000']]);
  assert.deepEqual(r.staat, { UA: { 'stembord:2026-12-14': NU + 40 * MIN }, UB: { 'claim:UA:1765790000': NU + 50 * MIN } });
  assert.deepEqual(r.verstuurd, [{ userId: 'UA', sleutel: 'stembord:2026-12-14', status: 'verstuurd' }, { userId: 'UB', sleutel: 'claim:UA:1765790000', status: 'verstuurd' }]);
  r = await seintjesRonde({ leden: ['UA', 'UB'], openstaandVan: (id) => openstaand[id], stuur, staat: r.staat, nu: NU + 5 * MIN });
  assert.equal(gestuurd.length, 2, 'niet nog eens');
  assert.deepEqual(r.verstuurd, []);
});

test('seintjesRonde: na nacht, dagmax of mislukt de volgende ronde opnieuw; na uit of geen-abonnement niet', async () => {
  const antwoorden = { UA: 'nacht', UB: 'dagmax', UC: 'mislukt', UD: 'uit', UE: 'geen-abonnement', UF: new Error('web-push kapot') };
  const { stuur, gestuurd } = nepStuur(antwoorden);
  const leden = ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'];
  const openstaandVan = () => [item('weekvijand-zet:2026-12-15', 30)];
  let r = await seintjesRonde({ leden, openstaandVan, stuur, staat: {}, nu: NU });
  assert.equal(gestuurd.length, 6);
  assert.deepEqual(Object.keys(r.staat).sort(), ['UD', 'UE']);
  // Volgende ronde: de nacht is voorbij, de kap is weer vrij, het toestel bereikbaar.
  for (const id of ['UA', 'UB', 'UC', 'UF']) antwoorden[id] = 'verstuurd';
  r = await seintjesRonde({ leden, openstaandVan, stuur, staat: r.staat, nu: NU + 5 * MIN });
  assert.deepEqual(gestuurd.slice(6).map((g) => g.userId), ['UA', 'UB', 'UC', 'UF']);
  assert.deepEqual(Object.keys(r.staat).sort(), leden);
});

test('seintjesRonde: niet meer na wanneer; opruimen zodra wanneer voorbij is', async () => {
  const { stuur, gestuurd } = nepStuur({ UA: 'nacht' });
  const openstaandVan = () => [item('hete-kroket:1765793400000', 10)];
  let r = await seintjesRonde({ leden: ['UA'], openstaandVan, stuur, staat: {}, nu: NU });
  assert.equal(gestuurd.length, 1);
  // Tien minuten later is het moment voorbij: geen nieuwe poging, ook al gaf de vorige 'nacht'.
  r = await seintjesRonde({ leden: ['UA'], openstaandVan, stuur, staat: r.staat, nu: NU + 10 * MIN });
  assert.equal(gestuurd.length, 1);
  // Opruimen: wat voorbij is, verdwijnt uit de administratie; een lid zonder sleutels ook.
  const staat = { UA: { oud: NU - 1, nu: NU, later: NU + MIN }, UB: { oud: NU - 5 }, UC: 'kapot', UD: { raar: 'x' } };
  assert.deepEqual(ruimOp(staat, NU), { UA: { later: NU + MIN } });
  assert.deepEqual(ruimOp(null, NU), {});
  // De ronde ruimt zelf ook op, ook voor leden zonder abonnement meer.
  r = await seintjesRonde({ leden: [], openstaandVan, stuur, staat: { UB: { x: NU - 1, y: NU + MIN } }, nu: NU });
  assert.deepEqual(r.staat, { UB: { y: NU + MIN } });
});

test('seintjesRonde: hoogstens één seintje per lid per ronde, het vroegste eerst; de rest een ronde later', async () => {
  const { stuur, gestuurd } = nepStuur();
  const openstaandVan = () => [item('later', 50), item('eerst', 20), item('rustig', 200, { dringend: false })];
  let r = await seintjesRonde({ leden: ['UA'], openstaandVan, stuur, staat: {}, nu: NU });
  assert.deepEqual(gestuurd.map((g) => g.sleutel), ['eerst']);
  r = await seintjesRonde({ leden: ['UA'], openstaandVan, stuur, staat: r.staat, nu: NU + 5 * MIN });
  assert.deepEqual(gestuurd.map((g) => g.sleutel), ['eerst', 'later']);
  // Werd het eerste niet gemeld (dagmax), dan krijgt een later item niet zijn plek: er wordt niet om de beurt geprobeerd.
  const n2 = nepStuur({ 'UA:eerst': 'dagmax' });
  await seintjesRonde({ leden: ['UA'], openstaandVan, stuur: n2.stuur, staat: {}, nu: NU });
  assert.deepEqual(n2.gestuurd.map((g) => g.sleutel), ['eerst']);
});

test('seintjesRonde: een lid waarvan de lijst niet te maken is, slaat de ronde over; de anderen niet', async () => {
  const { stuur, gestuurd } = nepStuur();
  const openstaandVan = (id) => { if (id === 'UA') throw new Error('kapot'); return [item('x', 30)]; };
  const r = await seintjesRonde({ leden: ['UA', 'UB'], openstaandVan, stuur, staat: {}, nu: NU });
  assert.deepEqual(gestuurd.map((g) => g.userId), ['UB']);
  assert.deepEqual(Object.keys(r.staat), ['UB']);
});

test('seintjeTekst: de titel en tekst van het item, met de minuten tot wanneer, binnen 180 tekens', () => {
  const t = seintjeTekst(item('stembord:2026-12-14', 45, { titel: 'Het stembord', tekst: 'Wijs aan wie u verdenkt.' }), NU, () => 0);
  assert.equal(t, '⏳ Nog 45 min: Het stembord. Wijs aan wie u verdenkt.');
  // Naar boven afgerond: nooit "nog 0 minuten".
  assert.match(seintjeTekst(item('x', 0.2), NU, () => 0), /Nog 1 min/);
  assert.ok(seintjeTekst(item('x', 30, { tekst: 'y'.repeat(500) }), NU, () => 0.9).length <= 180);
});

test('seintjes: een stemming zet nooit de tekst van het item op het vergrendelscherm (een eigen stem is geheim)', () => {
  const nu = Date.parse('2026-12-15T12:00:00Z');
  const it = { sleutel: 'tribunaal:1', soort: 'stemming', titel: 'Tribunaal der Vergetelheid', dringend: true, kanHandelen: true,
    wanneer: new Date(nu + 40 * 60_000).toISOString(), tekst: 'Beschuldigde Delta. U stemde *voor* (wijzigbaar, en geheim).' };
  for (let k = 0; k < 3; k++) {
    const t = seintjeTekst(it, nu, () => k / 3);
    assert.match(t, /Tribunaal der Vergetelheid/);
    assert.match(t, /40 min/);
    assert.doesNotMatch(t, /stemde|Delta|geheim/);
    assert.match(t, /Uw stem telt nog\./);
  }
  // Een ander soort item houdt zijn tekst.
  const veiling = { ...it, sleutel: 'veiling:1', soort: 'deadline', titel: 'Grote Veiling', tekst: 'Nog geen biedingen' };
  assert.match(seintjeTekst(veiling, nu, () => 0), /Nog geen biedingen/);
});
