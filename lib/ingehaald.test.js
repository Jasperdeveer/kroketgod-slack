// Tests voor "ingehaald op de ranglijst" (lib/ingehaald.js). Run: `npm test`. Alleen de seedleden UA..UF.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ingehaald, plaatsVan } = require('./ingehaald.js');

const IDS = ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'];

test('plaatsVan: zoals de ranglijst, bij gelijke stand in de volgorde van de leden', () => {
  const punten = { UA: 5, UB: 9, UC: 5, UD: 0 };
  assert.equal(plaatsVan(IDS, punten, 'UB'), 1);
  assert.equal(plaatsVan(IDS, punten, 'UA'), 2);
  assert.equal(plaatsVan(IDS, punten, 'UC'), 3);
  assert.equal(plaatsVan(IDS, punten, 'UF'), 6);
  assert.equal(plaatsVan(IDS, punten, 'UQ'), null);
});

test('ingehaald: iemand die u voorbijgaat, met uw nieuwe plaats', () => {
  const vorig = { UA: 10, UB: 8, UC: 6, UD: 1 };
  const nu = { UA: 10, UB: 8, UC: 9, UD: 1 }; // Charlie wint 3 en gaat Bravo voorbij
  assert.deepEqual(ingehaald({ ids: IDS, vorig, nu }), [{ userId: 'UB', door: ['UC'], plaats: 3 }]);
});

test('ingehaald: wie zelf zakt door uitgeven, is niet ingehaald', () => {
  // Bravo geeft 5 uit en zakt onder Charlie, die niets deed.
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 8, UC: 6 }, nu: { UB: 3, UC: 6 } }), []);
  // Bravo geeft uit én Charlie wint, maar Charlie komt niet boven Bravo's oude stand: dan zakte Bravo zelf.
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 8, UC: 6 }, nu: { UB: 5, UC: 7 } }), []);
  // Komt Charlie wel boven Bravo's oude stand, dan is Bravo echt ingehaald.
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 8, UC: 6 }, nu: { UB: 5, UC: 9 } }), [{ userId: 'UB', door: ['UC'], plaats: 1 + 1 }]);
});

test('ingehaald: gelijk komen of van gelijk naar boven telt niet; de weekreset en het zakgeld ook niet', () => {
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 8, UC: 6 }, nu: { UB: 8, UC: 8 } }), [], 'gelijk is niet voorbij');
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 0, UC: 0 }, nu: { UB: 0, UC: 5 } }), [], 'stonden gelijk');
  // De week begint: iedereen op nul, dan zakgeld voor iedereen behalve wie op vakantie is.
  const zondag = { UA: 30, UB: 20, UC: 10, UD: 5, UE: 2, UF: 0 };
  const reset = Object.fromEntries(IDS.map((id) => [id, 0]));
  assert.deepEqual(ingehaald({ ids: IDS, vorig: zondag, nu: reset }), []);
  assert.deepEqual(ingehaald({ ids: IDS, vorig: reset, nu: { ...reset, UA: 5, UB: 5, UC: 5, UD: 5, UE: 5 } }), []);
});

test('ingehaald: meer leden tegelijk voorbij; de hoogste eerst', () => {
  const vorig = { UA: 10, UB: 3, UC: 2, UD: 1 };
  const nu = { UA: 10, UB: 3, UC: 12, UD: 11 };
  assert.deepEqual(ingehaald({ ids: IDS, vorig, nu }), [
    { userId: 'UA', door: ['UC', 'UD'], plaats: 3 },
    { userId: 'UB', door: ['UC', 'UD'], plaats: 4 },
  ]);
});

test('ingehaald: een lid dat er eerst niet in stond telt als 0; ontbrekende of kapotte standen ook', () => {
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UB: 1 }, nu: { UB: 1, UF: 4 } }), [{ userId: 'UB', door: ['UF'], plaats: 2 }]);
  assert.deepEqual(ingehaald({ ids: IDS, vorig: null, nu: { UA: 3 } }), []);
  assert.deepEqual(ingehaald({ ids: IDS, vorig: { UA: 'x', UB: 2 }, nu: { UA: 3, UB: 2 } }), [{ userId: 'UB', door: ['UA'], plaats: 2 }]);
});
