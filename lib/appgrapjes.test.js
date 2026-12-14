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

// De Tempel 2.0 (Taak 17): de stand laden, een lege Overig, een uitslag zonder punten en een gevelde eindbaas. Droog en
// plechtig, zoals de rest: geen uitroeptekens, geen emoji.
test('grapjes: nieuwe soorten met minstens vijf regels', () => {
  for (const soort of ['stand-laden', 'overig-leeg', 'uitslag-neutraal', 'eindbaas-geveld', 'eindbaas-raak']) {
    const lijst = G.GRAPJES[soort];
    assert.ok(Array.isArray(lijst) && lijst.length >= 5, `${soort}: minstens vijf`);
    assert.ok(Object.isFrozen(lijst), `${soort}: bevroren`);
    for (const g of lijst) {
      assert.equal(typeof g, 'string');
      assert.ok(g.length >= 8 && g.length <= 64, `${soort}: "${g}"`);
      assert.doesNotMatch(g, /slack|\bthe\b|\byou\b|[<>!]/i, g);
      assert.doesNotMatch(g, /\p{Extended_Pictographic}/u, `${soort}: geen emoji in "${g}"`);
    }
    assert.equal(new Set(lijst).size, lijst.length, `${soort}: geen dubbele`);
    assert.ok(lijst.includes(G.kies(soort)), `${soort}: kies geeft er een uit de lijst`);
  }
});

test('grapjes: het Heiligdom heet nu Vandaag', () => {
  for (const [soort, lijst] of Object.entries(G.GRAPJES)) {
    for (const g of lijst) assert.doesNotMatch(g, /heiligdom/i, `${soort}: "${g}"`);
  }
});

// Fix-ronde 1: zolang er geen stand is, een grapje in een role="status" (de tekst in de DOM, niet alleen in ::after);
// na een mislukte lading de uitleg hoe het opnieuw kan, in plaats van een lader die eeuwig blijft.
test('grapjes: standWachtHtml, laden en fout in een role="status"', () => {
  const laden = G.standWachtHtml({ grap: 'De <punten> worden nageteld…' });
  assert.match(laden, /^<div class="stand-wacht" role="status" data-wacht="laden"><p class="stand-wacht-grap">De &#60;punten&#62; worden nageteld…<\/p><\/div>$/);
  assert.ok(G.GRAPJES['stand-laden'].some((g) => G.standWachtHtml().includes(g)), 'zonder grapje het eerste van stand-laden');
  const fout = G.standWachtHtml({ fout: true, grap: 'iets' });
  assert.match(fout, /role="status" data-wacht="fout"/);
  assert.ok(fout.includes(G.STAND_FOUT[0]) && fout.includes(G.STAND_FOUT[1]));
  assert.match(G.STAND_FOUT[1], /omlaag/);
  assert.ok(!fout.includes('iets') && !fout.includes('stand-wacht'), 'de fout is geen lader');
  for (const h of [laden, fout]) assert.doesNotMatch(h, /style=/);
});

// Welke wachttoestand een tab krijgt. Spelen, Het Rijk en Ik: laden tot de stand er is, fout na een mislukte lading.
// Vandaag: laden alleen zolang er niets is, fout alleen als #home zelf geen uitleg toont.
test('grapjes: wachtSoort, laden tot de stand er is en na een fout de uitleg', () => {
  const stand = { ik: { punten: 3 } };
  assert.equal(G.wachtSoort({ stand }), '');
  assert.equal(G.wachtSoort({ stand, standFout: true }), '', 'een stand wint altijd');
  assert.equal(G.wachtSoort({}), 'laden');
  assert.equal(G.wachtSoort({ standFout: true }), 'fout');
  assert.equal(G.wachtSoort({ standFout: true, homeFout: ['a', 'b'] }), 'fout', 'de andere tabs tonen hem altijd');
  const v = { vandaag: true };
  assert.equal(G.wachtSoort({ stand }, v), '');
  assert.equal(G.wachtSoort({}, v), 'laden');
  assert.equal(G.wachtSoort({ homeBlokken: [] }, v), '', 'de Home staat er al');
  assert.equal(G.wachtSoort({ homeFout: ['a', 'b'] }, v), '', 'de uitleg staat al in #home');
  assert.equal(G.wachtSoort({ standFout: true }, v), 'fout');
  assert.equal(G.wachtSoort({ standFout: true, homeBlokken: [] }, v), 'fout', 'boven de oude weergave');
  assert.equal(G.wachtSoort({ standFout: true, homeFout: ['a', 'b'] }, v), '', 'niet twee keer dezelfde uitleg');
  assert.equal(G.wachtSoort(), 'laden');
});
