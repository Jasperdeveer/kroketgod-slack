'use strict';

// Het tikgeheugen van De Tempel (app/app.js, maakTikgeheugen): welke idempotentieSleutel een tik krijgt. Dezelfde tik
// (zelfde pad en body) houdt zijn sleutel zolang er geen eindantwoord kwam: geen verbinding (0), een time-out of 504,
// of 409 nog_bezig. Elk eindantwoord (2xx, een andere 4xx, 500) laat hem los: de volgende tik is nieuw.
const test = require('node:test');
const assert = require('node:assert/strict');
const { maakTikgeheugen } = require('../app/app.js');

function nieuw() {
  let n = 0;
  let nu = 1_000_000;
  const geheugen = maakTikgeheugen(() => `sleutel-${++n}`, () => nu);
  // Zoals Tempel.tik: sleutel kiezen, versturen (hier: het gegeven antwoord), het antwoord laten wegen.
  const tik = (afdruk, antwoord) => {
    const sleutel = geheugen.sleutelVoor(afdruk);
    geheugen.na(afdruk, sleutel, antwoord);
    return sleutel;
  };
  return { tik, geheugen, verstrijk: (ms) => { nu += ms; } };
}
const TIJD_OP = { status: 504, data: { fout: 'hapert' }, tijdOp: true };
const NOG_BEZIG = { status: 409, data: { fout: 'nog_bezig' } };
const OK = { status: 200, data: { effecten: [] } };

test('time-out, dan 409 nog_bezig, dan 200: steeds dezelfde sleutel; daarna een nieuwe', () => {
  const { tik } = nieuw();
  const sleutels = [TIJD_OP, NOG_BEZIG, OK, OK].map((a) => tik('api/actie {"x":1}', a));
  assert.deepEqual(sleutels, ['sleutel-1', 'sleutel-1', 'sleutel-1', 'sleutel-2']);
});

test('geen verbinding en een 504 van de server houden de sleutel; elk eindantwoord laat hem los', () => {
  for (const onzeker of [{ status: 0, data: {} }, { status: 504, data: { fout: 'De Kroket God is nog in beraad.' } }, NOG_BEZIG]) {
    const { tik } = nieuw();
    assert.deepEqual([tik('a', onzeker), tik('a', OK)], ['sleutel-1', 'sleutel-1'], JSON.stringify(onzeker));
  }
  const eind = [OK, { status: 400, data: {} }, { status: 403, data: {} }, { status: 409, data: { fout: 'bezig' } },
    { status: 410, data: {} }, { status: 429, data: {} }, { status: 401, data: {} }, { status: 500, data: { fout: 'intern' } }];
  for (const a of eind) {
    const { tik } = nieuw();
    assert.deepEqual([tik('a', a), tik('a', OK)], ['sleutel-1', 'sleutel-2'], JSON.stringify(a));
  }
});

test('na geeft terug of het antwoord nog onbeslist is', () => {
  const { geheugen } = nieuw();
  assert.equal(geheugen.na('a', 'k', TIJD_OP), true);
  assert.equal(geheugen.na('a', 'k', NOG_BEZIG), true);
  assert.equal(geheugen.na('a', 'k', OK), false);
});

test('een andere tik (ander pad of andere body) krijgt zijn eigen sleutel, ook als de eerste nog onbeslist is', () => {
  const { tik } = nieuw();
  assert.equal(tik('api/actie {"x":1}', TIJD_OP), 'sleutel-1');
  assert.equal(tik('api/actie {"x":2}', OK), 'sleutel-2');
  assert.equal(tik('api/kanaal/commando {"x":1}', OK), 'sleutel-3');
  assert.equal(tik('api/actie {"x":1}', OK), 'sleutel-1');
});

test('na tien minuten vergeet de app de sleutel, net als de server', () => {
  const { tik, verstrijk } = nieuw();
  assert.equal(tik('a', TIJD_OP), 'sleutel-1');
  verstrijk(10 * 60 * 1000 - 1);
  assert.equal(tik('a', NOG_BEZIG), 'sleutel-1');
  verstrijk(10 * 60 * 1000);
  assert.equal(tik('a', OK), 'sleutel-2');
});
