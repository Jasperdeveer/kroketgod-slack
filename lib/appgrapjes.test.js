// Tests voor app/grapjes.js: de grapjes van de schil (laden, verversen, de voet, de kroket op het profiel). Alleen tekst
// van de app zelf; de bot-tekst blijft zoals hij is.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../app/grapjes.js');

test('grapjes: elke soort heeft er een paar, kort en in het Nederlands', () => {
  for (const soort of ['laden', 'trek', 'voet', 'kroket']) {
    const lijst = G.GRAPJES[soort];
    assert.ok(Array.isArray(lijst) && lijst.length >= 3, soort);
    for (const g of lijst) {
      assert.equal(typeof g, 'string');
      assert.ok(g.length >= 8 && g.length <= 64, `${soort}: "${g}"`);
      assert.doesNotMatch(g, /slack|\bthe\b|\byou\b|[<>]/i, g);
    }
    assert.equal(new Set(lijst).size, lijst.length, `${soort}: geen dubbele`);
  }
});

test('kies: nooit twee keer hetzelfde na elkaar, en voorspelbaar met een eigen toeval', () => {
  const lijst = G.GRAPJES.trek;
  assert.equal(G.kies('trek', null, () => 0), lijst[0]);
  assert.equal(G.kies('trek', lijst[0], () => 0), lijst[1]);
  assert.equal(G.kies('trek', null, () => 0.9999), lijst[lijst.length - 1]);
  assert.equal(G.kies('trek', lijst[lijst.length - 1], () => 0.9999), lijst[0]);
  for (let i = 0; i < 50; i++) {
    const vorige = lijst[i % lijst.length];
    assert.notEqual(G.kies('trek', vorige), vorige);
  }
  assert.equal(G.kies('bestaat-niet'), '');
});

test('de grapjes horen bij de schil en laden vóór navigatie.js', () => {
  const { SCHIL } = require('../app/sw.js');
  assert.ok(SCHIL.includes('grapjes.js'));
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  const grap = html.indexOf('<script src="grapjes.js" defer></script>');
  assert.ok(grap > 0 && grap < html.indexOf('<script src="navigatie.js" defer></script>'));
});
