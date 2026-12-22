// Tests voor lib/appopenstaand.js: "Wat openstaat" op Vandaag (Tempel 3, F4). Een pure lijst uit ruwe feiten, met een
// vaste klok. Alleen de seedleden UA..UF.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bouwOpenstaand, volgendMoment, middernacht, plusDagen, SOORTEN, DRINGEND_MS, MAX_ITEMS } = require('./appopenstaand.js');
const { amsMoment } = require('./rottekroket.js');

const MIN = 60_000;
const UUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
// December 2026 (wintertijd, UTC+1): ma 14, di 15, wo 16, do 17, vr 18, za 19, zo 20, ma 21.
const OP = (dag, uur, min = 0) => amsMoment(dag, uur, min);

const bron = (extra = {}) => ({ speelt: true, deadlines: [], vijand: null, loterij: null, zakgeld: null, stembord: null, gokpauze: null, ...extra });
const vijand = (extra = {}) => ({ naam: 'De Airfryer-Kroket', hp: 20, maxHp: 51, aanvallenOver: 1, deadlineTs: OP('2026-12-18', 14, 50), laatsteBeurt: null, aanvalKnop: true, ...extra });
const sleutels = (lijst) => lijst.map((x) => x.sleutel);
const van = (lijst, begin) => lijst.find((x) => x.sleutel.startsWith(begin));

// ── De klok ──

test('openstaand: volgendMoment is het eerstvolgende moment in Amsterdam, strikt later dan nu', () => {
  const trekking = { weekdagen: [1], uur: 9, minuut: 2 };
  assert.equal(iso(volgendMoment(trekking, OP('2026-12-15', 10))), '2026-12-21T08:02:00.000Z');
  assert.equal(iso(volgendMoment(trekking, OP('2026-12-14', 9))), '2026-12-14T08:02:00.000Z', 'zelfde dag, nog niet voorbij');
  assert.equal(iso(volgendMoment(trekking, OP('2026-12-14', 9, 2))), '2026-12-21T08:02:00.000Z', 'precies op het moment: volgende week');
  assert.equal(iso(volgendMoment({ weekdagen: [2, 3, 4, 5], uur: 12, minuut: 40 }, OP('2026-12-18', 13))), '2026-12-22T11:40:00.000Z', 'vrijdag na 12:40: dinsdag');
  assert.equal(iso(volgendMoment({ weekdagen: [7], uur: 23, minuut: 59 }, OP('2026-12-20', 23, 58))), '2026-12-20T22:59:00.000Z');
});

test('openstaand: volgendMoment rond de zomertijd (maart) en de wintertijd (oktober)', () => {
  const zakgeld = { weekdagen: [1], uur: 8 };
  // Zomertijd begint zondag 29 maart 2026: maandag 08:00 is dan 06:00 UTC.
  assert.equal(iso(volgendMoment(zakgeld, OP('2026-03-28', 12))), '2026-03-30T06:00:00.000Z');
  // Wintertijd begint zondag 25 oktober 2026: maandag 08:00 is dan 07:00 UTC.
  assert.equal(iso(volgendMoment(zakgeld, OP('2026-10-24', 12))), '2026-10-26T07:00:00.000Z');
  // De nacht van de wissel zelf: zondag 02:30 bestaat niet in maart, maar een moment ná de wissel klopt.
  assert.equal(iso(volgendMoment({ weekdagen: [7], uur: 12 }, OP('2026-03-29', 1))), '2026-03-29T10:00:00.000Z');
});

test('openstaand: middernacht is het einde van de Amsterdamse dag, ook rond de wissel', () => {
  assert.equal(iso(middernacht(OP('2026-12-15', 10))), '2026-12-15T23:00:00.000Z');
  assert.equal(iso(middernacht(OP('2026-12-15', 23, 59))), '2026-12-15T23:00:00.000Z');
  assert.equal(iso(middernacht(OP('2026-03-28', 10))), '2026-03-28T23:00:00.000Z', 'zaterdag voor de zomertijd');
  assert.equal(iso(middernacht(OP('2026-03-29', 10))), '2026-03-29T22:00:00.000Z', 'de zondag van de wissel');
  assert.equal(iso(middernacht(OP('2026-10-25', 10))), '2026-10-25T23:00:00.000Z', 'de zondag terug naar wintertijd');
  assert.equal(plusDagen('2026-12-31', 1), '2027-01-01');
  assert.equal(plusDagen('2026-03-30', -1), '2026-03-29');
});

// ── Vorm en sortering ──

test('openstaand: wie niet speelt (geen lid, verbannen) heeft niets openstaan', () => {
  const nu = OP('2026-12-15', 10);
  assert.deepEqual(bouwOpenstaand(bron({ speelt: false, vijand: vijand(), zakgeld: { bedrag: 5 } }), nu), []);
  assert.deepEqual(bouwOpenstaand(null, nu), []);
  assert.deepEqual(bouwOpenstaand(bron(), nu), []);
});

test('openstaand: elk item heeft precies de afgesproken velden, met een ISO-tijd of null', () => {
  const nu = OP('2026-12-15', 10);
  const lijst = bouwOpenstaand(bron({
    vijand: vijand(), loterij: { mijnLoten: 2, pot: 14, kanKopen: true }, gokpauze: { tot: '2026-12-15' },
    deadlines: [{ sleutel: 'veiling:2026-12-14', titel: 'Grote Veiling', kort: 'Bied mee', tot: nu + 30 * MIN, knoppen: [{ action_id: 'veiling_bied_1', value: 'x' }] },
      { sleutel: 'tribunaal-tegen-u:1', titel: 'Er loopt een tribunaal tegen u', kort: 'Zeg iets.', knoppen: [] }],
  }), nu);
  assert.ok(lijst.length >= 5);
  for (const x of lijst) {
    const sleutelsVanItem = Object.keys(x).filter((k) => !['actie', 'value'].includes(k));
    assert.deepEqual(sleutelsVanItem, ['sleutel', 'soort', 'titel', 'wanneer', 'tekst', 'dringend'], x.sleutel);
    assert.ok(SOORTEN.includes(x.soort), x.soort);
    assert.equal(typeof x.titel, 'string');
    assert.equal(typeof x.tekst, 'string');
    assert.equal(typeof x.dringend, 'boolean');
    assert.ok(x.wanneer === null || iso(Date.parse(x.wanneer)) === x.wanneer, x.wanneer);
    if ('value' in x) assert.ok('actie' in x);
  }
});

test('openstaand: eerst met tijd (vroegste eerst), dan zonder tijd op volgorde van binnenkomst', () => {
  const nu = OP('2026-12-15', 10);
  const d = (sleutel, tot) => ({ sleutel, titel: sleutel, kort: 'x', tot, knoppen: [] });
  const lijst = bouwOpenstaand(bron({ deadlines: [d('a', null), d('b', nu + 5 * UUR), d('c', nu + UUR), d('e', undefined), d('f', nu + 5 * UUR)] }), nu);
  assert.deepEqual(sleutels(lijst), ['c', 'b', 'f', 'a', 'e']);
});

test(`openstaand: hoogstens ${MAX_ITEMS} items, de vroegste blijven`, () => {
  const nu = OP('2026-12-15', 10);
  const deadlines = Array.from({ length: MAX_ITEMS + 4 }, (_, i) => ({ sleutel: `claim:U${i}`, titel: 'x', kort: 'x', tot: nu + (MAX_ITEMS + 4 - i) * UUR, knoppen: [] }));
  const lijst = bouwOpenstaand(bron({ deadlines }), nu);
  assert.equal(lijst.length, MAX_ITEMS);
  assert.equal(lijst[0].sleutel, `claim:U${MAX_ITEMS + 3}`);
  assert.ok(!sleutels(lijst).includes('claim:U0'));
});

// ── A. De deadlines uit uwBeurtDelen, nu met een echte tijd ──

test('openstaand: een deadline krijgt zijn echte tijd, een hoofdletter, en dringend onder twee uur', () => {
  const nu = OP('2026-12-15', 10);
  const lijst = bouwOpenstaand(bron({ deadlines: [
    { sleutel: 'hete-kroket:1', soort: 'deadline', titel: 'Hete Kroket', kort: 'u houdt hem vast. Geef hem door vóór 10:30, anders ontploft hij.', tot: nu + 30 * MIN,
      knoppen: [{ action_id: 'regie_hete_kroket', value: 'hete' }] },
    { sleutel: 'licht-tribunaal:z1', soort: 'stemming', titel: 'Licht tribunaal', kort: 'over *Bravo* (ketterij), stem vóór 13:00.', tot: nu + 3 * UUR,
      knoppen: [{ action_id: 'regie_zaak_boete', value: 'z1' }, { action_id: 'regie_zaak_vrij', value: 'z1' }] },
  ] }), nu);
  const [hete, zaak] = lijst;
  assert.deepEqual(hete, { sleutel: 'hete-kroket:1', soort: 'deadline', titel: 'Hete Kroket', wanneer: iso(nu + 30 * MIN),
    tekst: 'U houdt hem vast. Geef hem door vóór 10:30, anders ontploft hij.', actie: 'regie_hete_kroket', value: 'hete', dringend: true });
  // Meer dan één knop: geen eigen actie (de app tekent de knoppen van de deadline), en drie uur is niet dringend.
  assert.deepEqual(zaak, { sleutel: 'licht-tribunaal:z1', soort: 'stemming', titel: 'Licht tribunaal', wanneer: iso(nu + 3 * UUR),
    tekst: 'Over *Bravo* (ketterij), stem vóór 13:00.', dringend: false });
});

test('openstaand: precies twee uur is dringend, een tijd die voorbij is wordt null en nooit dringend', () => {
  const nu = OP('2026-12-15', 10);
  const lijst = bouwOpenstaand(bron({ deadlines: [
    { sleutel: 'a', titel: 'A', kort: 'a', tot: nu + DRINGEND_MS, knoppen: [] },
    { sleutel: 'b', titel: 'B', kort: 'b', tot: nu - MIN, knoppen: [] },
    { sleutel: 'c', titel: 'C', kort: 'c', tot: 'kapot', knoppen: [] },
  ] }), nu);
  assert.deepEqual(lijst.map((x) => [x.sleutel, x.wanneer, x.dringend]), [['a', iso(nu + DRINGEND_MS), true], ['b', null, false], ['c', null, false]]);
});

test('openstaand: een deadline zonder sleutel komt er niet in (die blijft onder "Wacht op u"), een onbekende soort wordt deadline', () => {
  const nu = OP('2026-12-15', 10);
  const lijst = bouwOpenstaand(bron({ deadlines: [
    { titel: 'Zonder', kort: 'x', tot: nu + UUR, knoppen: [] },
    { sleutel: 'gast-afscheid:2026-12-15', soort: 'onzin', titel: 'Een gast neemt afscheid', kort: 'houd hem vast.', tot: nu + UUR, knoppen: [{ action_id: 'gast_vasthouden_0', value: 'g1' }] },
  ] }), nu);
  assert.deepEqual(sleutels(lijst), ['gast-afscheid:2026-12-15']);
  assert.equal(lijst[0].soort, 'deadline');
  assert.equal(lijst[0].actie, 'gast_vasthouden_0');
  assert.equal(lijst[0].value, 'g1');
});

// ── B. De weekvijand ──

test('openstaand: weekvijand, dinsdag vóór 12:40 en nog niet aangevallen: zijn zet om 12:40, en de ontsnapping op vrijdag', () => {
  const nu = OP('2026-12-15', 10);
  const lijst = bouwOpenstaand(bron({ vijand: vijand() }), nu);
  assert.deepEqual(sleutels(lijst), ['weekvijand-zet:2026-12-15', 'weekvijand-ontsnapt:2026-12-18']);
  const [zet, ontsnapt] = lijst;
  assert.equal(zet.wanneer, iso(OP('2026-12-15', 12, 40)));
  assert.equal(zet.soort, 'beurt');
  assert.equal(zet.actie, 'bamischijf_aanval');
  assert.equal(zet.dringend, false, 'twee uur en veertig minuten');
  assert.match(zet.tekst, /12:40/);
  assert.equal(ontsnapt.wanneer, '2026-12-18T13:50:00.000Z');
  assert.equal(ontsnapt.soort, 'deadline');
  assert.equal(ontsnapt.titel, 'De Airfryer-Kroket ontsnapt');
  assert.match(ontsnapt.tekst, /20 van 51/);
  assert.equal(ontsnapt.actie, 'bamischijf_aanval');
});

test('openstaand: weekvijand na 12:40, op maandag, of als hij vandaag al zijn zet deed: uw aanval vervalt om middernacht', () => {
  for (const [nu, waarom] of [[OP('2026-12-15', 13), 'dinsdag na 12:40'], [OP('2026-12-14', 10), 'maandag: geen zet']]) {
    const lijst = bouwOpenstaand(bron({ vijand: vijand() }), nu);
    const aanval = van(lijst, 'weekvijand-aanval:');
    assert.ok(aanval, waarom);
    assert.ok(!van(lijst, 'weekvijand-zet:'), waarom);
    assert.equal(aanval.wanneer, iso(middernacht(nu)), waarom);
    assert.equal(aanval.actie, 'bamischijf_aanval');
  }
  const gedaan = bouwOpenstaand(bron({ vijand: vijand({ laatsteBeurt: '2026-12-15' }) }), OP('2026-12-15', 10));
  assert.ok(van(gedaan, 'weekvijand-aanval:2026-12-15') && !van(gedaan, 'weekvijand-zet:'));
});

test('openstaand: weekvijand, al aangevallen: alleen de ontsnapping, en zonder knop als de Home er geen heeft', () => {
  const nu = OP('2026-12-16', 10);
  const lijst = bouwOpenstaand(bron({ vijand: vijand({ aanvallenOver: 0, aanvalKnop: false }) }), nu);
  assert.deepEqual(sleutels(lijst), ['weekvijand-ontsnapt:2026-12-18']);
  assert.ok(!('actie' in lijst[0]));
});

test('openstaand: weekvijand, vrijdag: de zet om 12:40 en de ontsnapping om 14:50, die op het laatst dringend wordt', () => {
  const ochtend = bouwOpenstaand(bron({ vijand: vijand() }), OP('2026-12-18', 10));
  assert.deepEqual(sleutels(ochtend), ['weekvijand-zet:2026-12-18', 'weekvijand-ontsnapt:2026-12-18']);
  const middag = bouwOpenstaand(bron({ vijand: vijand({ aanvallenOver: 0 }) }), OP('2026-12-18', 13));
  assert.equal(middag[0].dringend, true);
  // Na de deadline is hij weg (of ontsnapt): niets meer.
  assert.deepEqual(bouwOpenstaand(bron({ vijand: vijand() }), OP('2026-12-18', 15)), []);
  // Een aanval die pas na de ontsnapping zou vervallen, vervalt bij de ontsnapping.
  const laat = bouwOpenstaand(bron({ vijand: vijand() }), OP('2026-12-18', 13));
  assert.equal(van(laat, 'weekvijand-aanval:').wanneer, iso(OP('2026-12-18', 14, 50)));
});

test('openstaand: weekvijand zonder deadlineTs: de ontsnapping uit de cron (vrijdag 14:50), een dode vijand niets', () => {
  const lijst = bouwOpenstaand(bron({ vijand: vijand({ deadlineTs: undefined }) }), OP('2026-12-16', 10));
  assert.equal(van(lijst, 'weekvijand-ontsnapt:').wanneer, '2026-12-18T13:50:00.000Z');
  assert.deepEqual(bouwOpenstaand(bron({ vijand: vijand({ hp: 0 }) }), OP('2026-12-16', 10)), []);
});

// ── C. De loterij, D. het zakgeld ──

test('openstaand: de loterij met loten in de pot, trekking maandag 09:02', () => {
  const nu = OP('2026-12-16', 10);
  const [lot] = bouwOpenstaand(bron({ loterij: { mijnLoten: 2, pot: 14, kanKopen: true } }), nu);
  assert.equal(lot.sleutel, 'loterij:2026-12-21');
  assert.equal(lot.soort, 'komt');
  assert.equal(lot.wanneer, '2026-12-21T08:02:00.000Z');
  assert.match(lot.tekst, /2 loten/);
  assert.match(lot.tekst, /14/);
  assert.equal(lot.actie, 'open_casino');
  const zonderKopen = bouwOpenstaand(bron({ loterij: { mijnLoten: 1, pot: 4, kanKopen: false } }), nu)[0];
  assert.match(zonderKopen.tekst, /1 lot\b/);
  assert.ok(!('actie' in zonderKopen));
  // Zonder lot alleen als hij er vandaag een kan kopen.
  assert.equal(bouwOpenstaand(bron({ loterij: { mijnLoten: 0, pot: 6, kanKopen: true } }), nu)[0].actie, 'open_casino');
  assert.deepEqual(bouwOpenstaand(bron({ loterij: { mijnLoten: 0, pot: 6, kanKopen: false } }), nu), []);
  // Een trekking binnen twee uur is niet dringend: een trekking wacht niet op u.
  assert.equal(bouwOpenstaand(bron({ loterij: { mijnLoten: 1, pot: 4, kanKopen: false } }), OP('2026-12-21', 8)).at(0).dringend, false);
});

test('openstaand: het zakgeld alleen in het laatste etmaal ervoor', () => {
  const zondag = bouwOpenstaand(bron({ zakgeld: { bedrag: 5 } }), OP('2026-12-20', 10));
  assert.deepEqual(zondag.map((x) => [x.sleutel, x.soort, x.wanneer, x.dringend]), [['zakgeld:2026-12-21', 'komt', '2026-12-21T07:00:00.000Z', false]]);
  assert.match(zondag[0].tekst, /5 kroketpunten/);
  assert.ok(!('actie' in zondag[0]));
  assert.deepEqual(bouwOpenstaand(bron({ zakgeld: { bedrag: 5 } }), OP('2026-12-18', 10)), [], 'vrijdag: nog te ver');
  assert.deepEqual(bouwOpenstaand(bron({ zakgeld: { bedrag: 5 } }), OP('2026-12-21', 8, 1)), [], 'maandag na 08:00: uitgedeeld');
  assert.equal(bouwOpenstaand(bron({ zakgeld: { bedrag: 5 } }), OP('2026-12-21', 7)).length, 1, 'maandag 07:00');
});

// ── E. Het stembord, F. de gokpauze ──

test('openstaand: het stembord, neutraal, tot donderdag 15:00, alleen als u nog niet stemde', () => {
  const nu = OP('2026-12-17', 10);
  const [s] = bouwOpenstaand(bron({ stembord: { maandag: '2026-12-14', gestemd: false } }), nu);
  assert.deepEqual(s, { sleutel: 'stembord:2026-12-14', soort: 'stemming', titel: 'Het stembord', wanneer: '2026-12-17T14:00:00.000Z',
    tekst: s.tekst, actie: 'rk_stem_open', dringend: false });
  // Wat het kost, zoals het bord het zegt: stemmen 1 punt, en elke wissel opnieuw 1. De eerste zin is ook het seintje.
  assert.equal(s.tekst, 'Wijs aan wie u verdenkt. Niemand ziet op wie u stemt. Stemmen kost 1 punt, en tot de sluiting kunt u nog wisselen, voor opnieuw 1 punt.');
  assert.equal(bouwOpenstaand(bron({ stembord: { maandag: '2026-12-14', gestemd: false } }), OP('2026-12-17', 13, 30))[0].dringend, true);
  assert.deepEqual(bouwOpenstaand(bron({ stembord: { maandag: '2026-12-14', gestemd: true } }), nu), [], 'al gestemd');
  assert.deepEqual(bouwOpenstaand(bron({ stembord: { maandag: '2026-12-14', gestemd: false } }), OP('2026-12-17', 15)), [], 'gesloten');
  assert.deepEqual(bouwOpenstaand(bron({ stembord: { maandag: 'kapot', gestemd: false } }), nu), []);
});

test('openstaand: de gokpauze zegt tot wanneer, zonder actie en nooit dringend', () => {
  const [g] = bouwOpenstaand(bron({ gokpauze: { tot: '2026-12-15' } }), OP('2026-12-15', 22, 30));
  assert.deepEqual([g.sleutel, g.soort, g.titel, g.wanneer, g.dringend], ['gokpauze:2026-12-15', 'beperking', 'Gokpauze', '2026-12-15T23:00:00.000Z', false]);
  assert.ok(!('actie' in g));
  const lang = bouwOpenstaand(bron({ gokpauze: { tot: '2026-12-21' } }), OP('2026-12-18', 10))[0];
  assert.equal(lang.wanneer, '2026-12-21T23:00:00.000Z', 'vrijdag en maandag verboden: tot en met maandag');
  assert.deepEqual(bouwOpenstaand(bron({ gokpauze: { tot: 'kapot' } }), OP('2026-12-15', 10)), []);
});

// ── Privacy ──

const VERBODEN = ['verrader', 'rotte kroket', 'perkament', 'rk_sabotage', 'keuken', 'handlanger', 'deal', 'verborgen', 'missie', 'sabotage', 'vloek', 'gouden kroket', 'kroket-event', 'uq9geheim'];

test('openstaand: geheime velden in de bron komen er nooit uit (Verborgen Hand, Stille Missie, sabotage, verrader, vloek, verrassingen, andermans stemmen)', () => {
  const nu = OP('2026-12-17', 10);
  const geheim = {
    verborgenHand: { userId: 'UA', perkament: 'Het perkament' }, stilleMissie: { doel: 'missie geheim' }, missie: 'Stille Missie',
    sabotages: [{ soort: 'ranzig', ts: nu }], verrader: 'UA', doel: 'gele-kaart', vloek: { tot: nu + UUR }, goudenKroket: { geplandVoor: nu + UUR },
    kroketEvent: { doelTs: nu + UUR }, gebeurtenissen: ['Gouden Kroket'], stemmen: { UB: 'UQ9GEHEIM', UC: 'UQ9GEHEIM' }, inzetten: { UB: 9 },
    handlanger: 'UQ9GEHEIM', deals: [{ aan: 'UQ9GEHEIM', status: 'open' }], keuken: { bederf: 6 }, vervalsing: { dag: 4, vrij: 'UQ9GEHEIM' },
  };
  const lijst = bouwOpenstaand(bron({
    ...geheim,
    vijand: vijand({ ...geheim, extraAanval: '17-12-2026' }),
    stembord: { maandag: '2026-12-14', gestemd: false, ...geheim },
    loterij: { mijnLoten: 1, pot: 4, kanKopen: true, ...geheim },
    zakgeld: { bedrag: 5, ...geheim },
    gokpauze: { tot: '2026-12-18', ...geheim },
    deadlines: [{ sleutel: 'veiling:2026-12-14', titel: 'Grote Veiling', kort: 'Bied mee.', tot: nu + UUR, knoppen: [{ action_id: 'veiling_bied_1' }, { action_id: 'veiling_bied_3' }], ...geheim }],
  }), nu);
  assert.ok(lijst.length >= 4);
  const json = JSON.stringify(lijst).toLowerCase();
  for (const w of VERBODEN) assert.ok(!json.includes(w.toLowerCase()), w);
});

test('openstaand: het stembord is voor de verrader byte-gelijk aan dat van een ander lid (alleen "al gestemd" telt)', () => {
  const nu = OP('2026-12-17', 10);
  const als = (stembord) => JSON.stringify(bouwOpenstaand(bron({ stembord }), nu));
  const gewoon = als({ maandag: '2026-12-14', gestemd: false });
  assert.equal(als({ maandag: '2026-12-14', gestemd: false, verrader: true, sabotagesOver: 2, doel: 'vijand-ontsnapt' }), gewoon);
  for (const w of ['verrader', 'rotte kroket', 'sabotage']) assert.ok(!gewoon.toLowerCase().includes(w), w);
});

test('openstaand: soorten liggen vast; geen soort voor geheimen', () => {
  assert.deepEqual(SOORTEN, ['deadline', 'stemming', 'beurt', 'komt', 'beperking']);
  for (const s of SOORTEN) assert.ok(!/verborgen|missie|sabotage|verrader|vloek|gebeurtenis|goud/.test(s));
});

// ── F3 (de seintjes lezen deze tijden): elk vast moment moet echt in de cron-tabel van index.js staan ──
// MOMENT en STEMBORD_SLUIT zijn met de hand overgenomen; verschuift een cron, dan zou een seintje stil een verkeerde tijd
// melden. Deze test leest index.js en lib/rottekroket.js en breekt bij elk verschil.
test('openstaand: elk MOMENT staat als planCron in index.js, het stembord sluit op ONTHUL_MOMENT', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { MOMENT } = require('./appopenstaand.js');
  const index = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const dagen = (w) => {
    const oplopend = w.every((d, i) => i === 0 || d === w[i - 1] + 1);
    return w.length > 1 && oplopend ? `${w[0]}-${w.at(-1)}` : w.join(',');
  };
  assert.deepEqual(Object.keys(MOMENT).sort(), ['loterij', 'veiling', 'vijandOntsnapt', 'vijandZet', 'zakgeld']);
  for (const [naam, m] of Object.entries(MOMENT)) {
    const expr = `${m.minuut} ${m.uur} * * ${dagen(m.weekdagen)}`;
    assert.ok(index.includes(`planCron('${expr}'`), `${naam}: planCron('${expr}' staat niet in index.js`);
  }
  const rk = fs.readFileSync(path.join(__dirname, 'rottekroket.js'), 'utf8');
  const sluit = /const ONTHUL_MOMENT = \[(\d+), (\d+)\];/.exec(rk);
  assert.ok(sluit, 'ONTHUL_MOMENT staat in lib/rottekroket.js');
  // Het stembord sluit donderdag (maandag + 3) op ONTHUL_MOMENT: 15:00 in de wintertijd is 14:00 UTC.
  const [item] = bouwOpenstaand(bron({ stembord: { maandag: '2026-12-14', gestemd: false } }), OP('2026-12-14', 10));
  assert.equal(item.wanneer, iso(OP('2026-12-17', Number(sluit[1]), Number(sluit[2]))));
});

test('openstaand: de gokpauze noemt alles wat verboden is, ook de aandelen (zoals lib/gokpauze.js)', () => {
  const [g] = bouwOpenstaand(bron({ gokpauze: { tot: '2026-12-15' } }), OP('2026-12-15', 10));
  for (const woord of ['casino', 'Vetbad', 'gok', 'duel', 'roof', 'troon', 'aandelen']) assert.ok(g.tekst.includes(woord), `${woord} in "${g.tekst}"`);
});

// F3 "ook meenemen" (c): een veiling zonder sluitTs sluit vrijdag 14:45 van HAAR week; is dat moment al voorbij, dan geen
// datum (en niet die van volgende week).
test('openstaand: volgendMomentInWeek geeft het moment in de eigen week, anders null', () => {
  const { volgendMomentInWeek, MOMENT } = require('./appopenstaand.js');
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-16', 10), '2026-12-14'), OP('2026-12-18', 14, 45));
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-18', 14, 44), '2026-12-14'), OP('2026-12-18', 14, 45));
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-18', 14, 46), '2026-12-14'), null, 'vrijdag na de hamer');
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-19', 10), '2026-12-14'), null, 'zaterdag');
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-16', 10), '2026-12-07'), null, 'een veiling van vorige week');
  assert.equal(volgendMomentInWeek(MOMENT.veiling, OP('2026-12-16', 10), 'kapot'), null);
});
