'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toon, kanaalVanActie, uitslagKaarten, splits, grapSoort } = require('../app/uitslag.js');

test('uitslag: meer punten is feest', () => {
  assert.deepEqual(toon(5, 8), { soort: 'feest', verschil: 3 });
});

test('uitslag: minder is somber, gelijk is neutraal', () => {
  assert.deepEqual(toon(8, 5), { soort: 'somber', verschil: -3 });
  assert.deepEqual(toon(8, 8), { soort: 'neutraal', verschil: 0 });
});

test('uitslag: onbekende punten is neutraal', () => {
  assert.equal(toon(null, 8).soort, 'neutraal');
  assert.equal(toon(8, undefined).soort, 'neutraal');
  assert.equal(toon('x', 8).soort, 'neutraal');
  assert.equal(toon(NaN, 8).soort, 'neutraal');
  assert.equal(toon(null, 8).verschil, 0);
});

// ts is een Slack-tijd in seconden ("1765701234.000100"); vanaf en tot zijn milliseconden (Date.now()).
test('uitslag: kanaalVanActie neemt alleen botberichten binnen het venster', () => {
  const vanaf = 1765701234000;
  const tot = vanaf + 6000;
  const lijst = [
    { ts: '1765701233.900000', bot: true, text: 'te vroeg' },
    { ts: '1765701234.000100', bot: true, text: 'binnen' },
    { ts: '1765701235.500000', bot: false, user: 'UB', text: 'een lid' },
    { ts: '1765701239.999000', bot: true, text: 'laatste' },
    { ts: '1765701240.100000', bot: true, text: 'te laat' },
    { ts: 'kapot', bot: true, text: 'ongeldig' },
    null,
    { ts: '1765701236.000000', bot: true, weg: true },
  ];
  assert.deepEqual(kanaalVanActie(lijst, { vanaf, tot }).map((m) => m.text), ['binnen', 'laatste']);
  assert.deepEqual(kanaalVanActie(null, { vanaf, tot }), []);
});

test('uitslag: kanaalVanActie sorteert op tijd en laat een open einde toe', () => {
  const lijst = [{ ts: '1765701236.000000', bot: true, text: 'b' }, { ts: '1765701235.000000', bot: true, text: 'a' }];
  assert.deepEqual(kanaalVanActie(lijst, { vanaf: 1765701234000 }).map((m) => m.text), ['a', 'b']);
});

test('uitslag: een weigering van de bot is gewoon de tekst', () => {
  const kaarten = uitslagKaarten([{ soort: 'melding', text: 'U mag hoogstens 2 offeren' }]);
  assert.deepEqual(kaarten, [{ text: 'U mag hoogstens 2 offeren', blocks: null }]);
  assert.equal(toon(10, 10).soort, 'neutraal');
});

test('uitslag: uitslagKaarten neemt alleen meldingen met inhoud, met blocks als die er zijn', () => {
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'x' } }];
  const kaarten = uitslagKaarten([
    { soort: 'open', view: {} }, { soort: 'melding', text: '', }, { soort: 'melding', text: 'hallo', blocks }, { soort: 'home' },
  ]);
  assert.deepEqual(kaarten, [{ text: 'hallo', blocks }]);
});

test('uitslag: open en push gaan naar pasToe, en alleen open of push geeft geen uitslag', () => {
  const venster = { soort: 'open', schermId: 'a', view: {} };
  const push = { soort: 'push', schermId: 'b', view: {} };
  const melding = { soort: 'melding', text: 'hoi' };
  assert.equal(splits([venster, push]).tonen, false);
  assert.deepEqual(splits([venster, push]).overig, [venster, push]);
  const s = splits([venster, melding]);
  assert.equal(s.tonen, true);
  assert.deepEqual(s.overig, [venster]);
  assert.deepEqual(s.kaarten, [{ text: 'hoi', blocks: null }]);
  // geen effecten: de bot kan alleen in het kanaal gepost hebben (duel), dan is er toch een uitslag
  assert.equal(splits([]).tonen, true);
  assert.equal(splits(undefined).tonen, true);
});

// Taak 17: welk grapje de uitslag krijgt. De stand zegt niet waarom de weekvijand weg is (verslagen of ontsnapt): stond
// hij er vóór deze actie met HP en is hij in de verse stand erna weg, dan viel hij door deze klap (de ontsnapping is
// vrijdag 14:50, niet midden in een aanval). Geen punten veranderd en een verse stand: het neutrale grapje.
test('uitslag: grapSoort, eindbaas geveld of niets veranderd', () => {
  const vijand = { naam: 'De Bamischijf', hp: 3, maxHp: 60 };
  const voor = { ik: { punten: 5 }, vijand };
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 7 }, vijand: null } }), 'eindbaas-geveld');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: null } }), 'eindbaas-geveld', 'geveld gaat voor neutraal');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: { ...vijand, hp: 1 } } }), 'uitslag-neutraal');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 7 }, vijand } }), '', 'feest heeft geen grapje nodig');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 3 }, vijand } }), '');
  // Geen vijand vóór de actie (of zonder HP), geen verse stand, of onbekende punten: niets.
  assert.equal(grapSoort({ vorigePunten: 5, voor: { ik: { punten: 5 }, vijand: null }, na: { ik: { punten: 7 }, vijand: null } }), '');
  assert.equal(grapSoort({ vorigePunten: 5, voor: { ik: { punten: 5 }, vijand: { ...vijand, hp: 0 } }, na: { ik: { punten: 7 }, vijand: null } }), '');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: voor }), '', 'de stand laadde niet opnieuw');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: null }), '');
  assert.equal(grapSoort({ vorigePunten: undefined, voor: null, na: { ik: { punten: 5 }, vijand: null } }), '');
  assert.equal(grapSoort(), '');
});
