// Tests voor de keuze tussen stand 'slack' en stand 'app' bij het opstarten. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bepaalStand, STANDEN } = require('./standen.js');

const TOKENS = { SLACK_BOT_TOKEN: 'xoxb-nep', SLACK_APP_TOKEN: 'xapp-nep', SLACK_SIGNING_SECRET: 'nep' };

test('KROKET_MODUS gaat voor kanaalModus', () => {
  assert.equal(bepaalStand({ env: { ...TOKENS, KROKET_MODUS: 'app' }, kanaalModus: 'slack' }).stand, 'app');
  assert.equal(bepaalStand({ env: { ...TOKENS, KROKET_MODUS: 'slack' }, kanaalModus: 'app' }).stand, 'slack');
  assert.equal(bepaalStand({ env: { ...TOKENS }, kanaalModus: 'app' }).stand, 'app');
  assert.equal(bepaalStand({ env: { ...TOKENS }, kanaalModus: 'slack' }).stand, 'slack');
  // Zonder modus en zonder instelling: stand 'slack', zoals altijd.
  assert.equal(bepaalStand({ env: { ...TOKENS } }).stand, 'slack');
  assert.match(bepaalStand({ env: { ...TOKENS, KROKET_MODUS: 'app' }, kanaalModus: 'slack' }).reden, /KROKET_MODUS/);
  assert.deepEqual(STANDEN, ['slack', 'app']);
});

test('alle drie Slack-tokens weg geeft app, ook tegen KROKET_MODUS en kanaalModus in', () => {
  // Een lege waarde telt als ontbrekend: zo houdt het harnas een echte .env buiten de deur.
  for (const leeg of [undefined, '']) {
    const env = { SLACK_BOT_TOKEN: leeg, SLACK_APP_TOKEN: leeg, SLACK_SIGNING_SECRET: leeg, KROKET_MODUS: 'slack' };
    const s = bepaalStand({ env, kanaalModus: 'slack' });
    assert.equal(s.stand, 'app', `leeg=${String(leeg)}`);
    assert.match(s.reden, /alle drie/);
  }
  assert.equal(bepaalStand({ env: {} }).stand, 'app');
});

test('een of twee Slack-tokens weg schakelt niet naar app: de stand blijft wat modus en instelling zeggen', () => {
  for (const weg of Object.keys(TOKENS)) {
    for (const leeg of [undefined, '']) {
      // Eén weg, instelling slack: stand slack, en de reden noemt wat ontbreekt (REQUIRED_ENV stopt de bot daarna).
      const s = bepaalStand({ env: { ...TOKENS, [weg]: leeg }, kanaalModus: 'slack' });
      assert.equal(s.stand, 'slack', `${weg}=${String(leeg)}`);
      assert.match(s.reden, new RegExp(weg));
      assert.match(s.reden, /niet naar app/);
    }
  }
  // Zonder modus en instelling ook: een halve config schakelt nooit stil naar app.
  assert.equal(bepaalStand({ env: { SLACK_BOT_TOKEN: 'xoxb-nep' } }).stand, 'slack');
  // Twee weg, KROKET_MODUS=app: stand app, omdat de modus dat zegt.
  const twee = bepaalStand({ env: { SLACK_BOT_TOKEN: 'xoxb-nep', SLACK_APP_TOKEN: '', KROKET_MODUS: 'app' }, kanaalModus: 'slack' });
  assert.equal(twee.stand, 'app');
  assert.match(twee.reden, /KROKET_MODUS=app/);
  // Twee weg, instelling app: stand app.
  assert.equal(bepaalStand({ env: { SLACK_APP_TOKEN: 'xapp-nep' }, kanaalModus: 'app' }).stand, 'app');
});

test('kanaalId uit env, anders uit meta, anders null', () => {
  assert.equal(bepaalStand({ env: { SLACK_CHANNEL_ID: 'CENV' }, metaKanaalId: 'CMETA' }).kanaalId, 'CENV');
  assert.equal(bepaalStand({ env: { SLACK_CHANNEL_ID: '' }, metaKanaalId: 'CMETA' }).kanaalId, 'CMETA');
  assert.equal(bepaalStand({ env: {}, metaKanaalId: 'CMETA' }).kanaalId, 'CMETA');
  assert.equal(bepaalStand({ env: {} }).kanaalId, null);
  assert.equal(bepaalStand({ env: { ...TOKENS }, metaKanaalId: '' }).kanaalId, null);
});

test('onbekende waarde van KROKET_MODUS wordt genegeerd met reden', () => {
  const s = bepaalStand({ env: { ...TOKENS, KROKET_MODUS: 'teams' }, kanaalModus: 'app' });
  assert.equal(s.stand, 'app'); // de instelling beslist
  assert.match(s.reden, /KROKET_MODUS=teams/);
  assert.match(s.reden, /genegeerd/);
  const t = bepaalStand({ env: { ...TOKENS, KROKET_MODUS: 'APP' } });
  assert.equal(t.stand, 'slack');
  assert.match(t.reden, /genegeerd/);
  // Een lege KROKET_MODUS is gewoon niet gezet.
  assert.doesNotMatch(bepaalStand({ env: { ...TOKENS, KROKET_MODUS: '' } }).reden, /genegeerd/);
  // Een onbekende instelling telt ook niet.
  assert.equal(bepaalStand({ env: { ...TOKENS }, kanaalModus: 'onzin' }).stand, 'slack');
});
