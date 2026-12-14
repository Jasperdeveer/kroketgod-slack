'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toon, kanaalVanActie, uitslagKaarten, splits } = require('../app/uitslag.js');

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
