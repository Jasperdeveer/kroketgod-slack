// Tests voor De Rotte Kroket (puur): ritme, verdachten en trekking. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { amsDelen, amsMoment, maandagVan, isRondeweek, verdachten, trekkingspool, kiesVerrader } = require('./rottekroket.js');

test('isRondeweek: om de week vanaf het anker, ook over de zomertijd heen', () => {
  assert.equal(isRondeweek('2026-12-07', '2026-12-07'), true);
  assert.equal(isRondeweek('2026-12-14', '2026-12-07'), false);
  assert.equal(isRondeweek('2026-12-21', '2026-12-07'), true);
  assert.equal(isRondeweek('2027-03-29', '2027-03-15'), true);   // over de DST-wissel van 28 maart
  assert.equal(isRondeweek('2026-11-30', '2026-12-07'), false);  // vóór het anker
  assert.equal(isRondeweek('2026-12-07', ''), false);            // geen anker = geen rondes
});

test('amsDelen en amsMoment: Amsterdamse tijd, winter en zomer', () => {
  assert.deepEqual(amsDelen(Date.UTC(2026, 11, 7, 10, 3)), { dag: '2026-12-07', weekdag: 1, uur: 11, minuut: 3 });
  assert.equal(amsMoment('2027-06-07', 11, 0), Date.UTC(2027, 5, 7, 9, 0));
  assert.equal(maandagVan(Date.UTC(2026, 11, 13, 22, 30)), '2026-12-07'); // zondag 23:30 Amsterdam
});

test('verdachten: niet verbannen, niet op vakantie, actief in de laatste 14 dagen', () => {
  const nu = Date.UTC(2026, 11, 7, 10);
  const leden = [
    { id: 'A', verbannen: false, afwezig: false, laatsteActiviteit: nu - 1000 },
    { id: 'B', verbannen: true,  afwezig: false, laatsteActiviteit: nu - 1000 },
    { id: 'C', verbannen: false, afwezig: true,  laatsteActiviteit: nu - 1000 },
    { id: 'D', verbannen: false, afwezig: false, laatsteActiviteit: nu - 15 * 86_400_000 },
    { id: 'E', verbannen: false, afwezig: false, laatsteActiviteit: nu - 3 * 86_400_000 },
  ];
  assert.deepEqual(verdachten(leden, nu), ['A', 'E']);
  assert.deepEqual(trekkingspool(leden, nu), ['A']); // E deed vandaag niets
});

test('kiesVerrader: gewogen lot, wie vaak was krijgt minder kans maar blijft mogelijk', () => {
  // gewichten A=1, B=1/2, C=1/3; totaal 11/6. rng 0 -> A, rng 0.6 -> B (grens A = 6/11 = 0,545), rng 0.99 -> C
  assert.equal(kiesVerrader(['A', 'B', 'C'], { B: 1, C: 2 }, () => 0), 'A');
  assert.equal(kiesVerrader(['A', 'B', 'C'], { B: 1, C: 2 }, () => 0.6), 'B');
  assert.equal(kiesVerrader(['A', 'B', 'C'], { B: 1, C: 2 }, () => 0.99), 'C');
});
