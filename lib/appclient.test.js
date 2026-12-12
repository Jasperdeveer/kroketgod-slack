// Tests voor de nep-Slack-client van de iPhone-app. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { maakNepClient, nieuwViewId, vangtOp } = require('./appclient.js');

// Echte client die elke aanroep onthoudt; controleert dat `this` de echte namespace is.
function maakEchte() {
  const calls = [];
  const rec = (naam, ret) => function (args) {
    assert.ok(this && this.naam, `${naam}: this moet de echte namespace zijn`);
    calls.push([naam, args]);
    return Promise.resolve(ret || { ok: true, van: naam });
  };
  return {
    calls,
    views: { naam: 'views', open: rec('views.open'), push: rec('views.push'), update: rec('views.update'), publish: rec('views.publish') },
    chat: { naam: 'chat', postMessage: rec('chat.postMessage'), postEphemeral: rec('chat.postEphemeral') },
    reactions: { naam: 'reactions', add: rec('reactions.add') },
    conversations: { naam: 'conversations', members: rec('conversations.members', { ok: true, members: ['U1'] }) },
    oauth: { v2: { naam: 'v2', access: rec('oauth.v2.access') } },
  };
}

const view = { type: 'modal', title: { type: 'plain_text', text: 'x' }, blocks: [] };

test('views.open wordt opgevangen en geeft een V-app-id', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  const res = await client.views.open({ trigger_id: 't', view });
  assert.equal(res.ok, true);
  assert.ok(res.view.id.startsWith('V-app-'));
  assert.deepEqual(effecten, [{ soort: 'open', id: res.view.id, view }]);
  assert.equal(echt.calls.length, 0);
});

test('views.push idem met soort push', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  const res = await client.views.push({ trigger_id: 't', view });
  assert.deepEqual(effecten, [{ soort: 'push', id: res.view.id, view }]);
  assert.equal(echt.calls.length, 0);
});

test('views.update met V-app-id wordt opgevangen, met ander id doorgegeven', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  const res = await client.views.update({ view_id: 'V-app-1', view });
  assert.deepEqual(res, { ok: true, view: { id: 'V-app-1' } });
  assert.deepEqual(effecten, [{ soort: 'update', id: 'V-app-1', view }]);
  assert.equal(echt.calls.length, 0);
  await client.views.update({ view_id: 'V123', view });
  await client.views.update({ external_id: 'e', view });
  assert.equal(effecten.length, 1);
  assert.equal(echt.calls.length, 2);
  assert.equal(echt.calls[0][0], 'views.update');
});

test('views.publish voor deze gebruiker = home-effect, voor een ander naar Slack', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  assert.deepEqual(await client.views.publish({ user_id: 'U1', view }), { ok: true });
  assert.deepEqual(effecten, [{ soort: 'home', view }]);
  assert.equal(echt.calls.length, 0);
  await client.views.publish({ user_id: 'U2', view });
  assert.equal(effecten.length, 1);
  assert.equal(echt.calls.length, 1);
});

test('chat.postEphemeral aan deze gebruiker = melding, aan een ander naar Slack', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  const res = await client.chat.postEphemeral({ channel: 'C', user: 'U1', text: 'hoi', blocks: [{ type: 'divider' }] });
  assert.deepEqual(res, { ok: true, message_ts: '0' });
  assert.deepEqual(effecten, [{ soort: 'melding', text: 'hoi', blocks: [{ type: 'divider' }] }]);
  assert.equal(echt.calls.length, 0);
  await client.chat.postEphemeral({ channel: 'C', user: 'U2', text: 'psst' });
  assert.equal(effecten.length, 1);
  assert.equal(echt.calls.length, 1);
});

// "Alles wat in de app gebeurt, moet ook via Slack": na een tik krijgt Slack wat een tik in Slack zou geven.
test('met een Slack-rij gaat het privé-antwoord voor dit lid óók naar Slack, zonder dat de app wacht; Home en vensters niet', async () => {
  const echt = maakEchte();
  const rij = [];
  // Een rij die nooit afloopt: de handler mag er niet op wachten.
  const { client, effecten } = maakNepClient(echt, 'U1', (fn) => { rij.push(fn); return new Promise(() => {}); });
  const ephemeral = { channel: 'C', user: 'U1', text: 'hoi' };
  const publish = { user_id: 'U1', view };
  assert.deepEqual(await client.chat.postEphemeral(ephemeral), { ok: true, message_ts: '0' });
  assert.deepEqual(await client.views.publish(publish), { ok: true });
  await client.views.open({ trigger_id: 't', view });
  await client.views.update({ view_id: 'V-app-1', view });
  assert.deepEqual(effecten.map((e) => e.soort), ['melding', 'home', 'open', 'update']);
  await new Promise(setImmediate);
  assert.equal(echt.calls.length, 0, 'pas als de rij aan de beurt is');
  await Promise.all(rij.map((fn) => fn()));
  // De Home stuurt appserver na afloop via de echte publiceerHome (met terugval), niet deze ruwe publish.
  assert.deepEqual(echt.calls, [['chat.postEphemeral', ephemeral]]);
});

// Een handler die zijn args na de aanroep hergebruikt (een blok aanvult, de tekst vervangt): wat de app en Slack
// krijgen, is wat er op het moment van de aanroep stond.
test('de args van een ephemeral worden bij het opvangen gekopieerd: later veranderen raakt melding en Slack-kopie niet', async () => {
  const echt = maakEchte();
  const rij = [];
  const { client, effecten } = maakNepClient(echt, 'U1', (fn) => { rij.push(fn); return Promise.resolve(); });
  const args = { channel: 'C', user: 'U1', text: 'Eerst', blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'Eerst' } }] };
  await client.chat.postEphemeral(args);
  args.text = 'Later';
  args.blocks[0].text.text = 'Later';
  args.blocks.push({ type: 'divider' });
  assert.deepEqual(effecten, [{ soort: 'melding', text: 'Eerst', blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'Eerst' } }] }]);
  await new Promise(setImmediate);
  await Promise.all(rij.map((fn) => fn()));
  assert.deepEqual(echt.calls, [['chat.postEphemeral', { channel: 'C', user: 'U1', text: 'Eerst', blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'Eerst' } }] }]]);
  // Ook een venster en de Home: wat de handler daarna met zijn view doet, verandert het effect niet.
  const v = { type: 'modal', title: { type: 'plain_text', text: 'Eerst' }, blocks: [] };
  await client.views.open({ trigger_id: 't', view: v });
  await client.views.publish({ user_id: 'U1', view: v });
  v.title.text = 'Later';
  v.blocks.push({ type: 'divider' });
  assert.deepEqual(effecten.slice(1).map((e) => [e.soort, e.view.title.text, e.view.blocks.length]), [['open', 'Eerst', 0], ['home', 'Eerst', 0]]);
});

test('een mislukte doorzending naar Slack raakt de app niet', async () => {
  const echt = { chat: { postEphemeral: () => Promise.reject(new Error('channel_not_found')) }, views: {} };
  const { client, effecten } = maakNepClient(echt, 'U1', (fn) => fn());
  const echteWarn = console.warn;
  const regels = [];
  console.warn = (...a) => regels.push(a.join(' '));
  try {
    await client.chat.postEphemeral({ channel: 'C', user: 'U1', text: 'hoi' });
    await new Promise(setImmediate);
  } finally { console.warn = echteWarn; }
  assert.equal(effecten.length, 1);
  assert.match(regels.join('\n'), /channel_not_found/);
});

test('al het andere gaat ongewijzigd door', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  const arg = { channel: 'C', text: 'hoi' };
  assert.deepEqual(await client.chat.postMessage(arg), { ok: true, van: 'chat.postMessage' });
  await client.reactions.add({ name: 'x' });
  assert.deepEqual(await client.conversations.members({ channel: 'C' }), { ok: true, members: ['U1'] });
  await client.oauth.v2.access({ code: 'c' });
  assert.deepEqual(echt.calls.map((c) => c[0]), ['chat.postMessage', 'reactions.add', 'conversations.members', 'oauth.v2.access']);
  assert.equal(echt.calls[0][1], arg);
  assert.equal(effecten.length, 0);
});

test('isAppClient is true en nieuwViewId geeft unieke V-app-ids', () => {
  const { client } = maakNepClient(maakEchte(), 'U1');
  assert.equal(client.isAppClient, true);
  assert.equal(client.appUserId, 'U1');
  assert.notEqual(nieuwViewId(), nieuwViewId());
  assert.ok(nieuwViewId().startsWith('V-app-'));
});

test('view-ids herhalen niet na een herstart: elk proces een eigen voorvoegsel', () => {
  const a = nieuwViewId();
  delete require.cache[require.resolve('./appclient.js')];
  const b = require('./appclient.js').nieuwViewId();
  assert.match(b, /^V-app-/);
  assert.notEqual(a.slice(0, a.lastIndexOf('-')), b.slice(0, b.lastIndexOf('-')));
});

// Bepaalt in index.js of een ephemeral in de Slack-rij en in het postvak hoort: een fluistering die
// via de app-client naar een ánder lid gaat, landt echt in Slack en hoort dus ook in diens postvak.
test('vangtOp: alleen de app-client voor zijn eigen lid; een ander lid en de echte client gaan naar Slack', async () => {
  const echt = maakEchte();
  const { client, effecten } = maakNepClient(echt, 'U1');
  assert.equal(vangtOp(client, 'U1'), true);
  assert.equal(vangtOp(client, 'U2'), false);
  assert.equal(vangtOp(echt, 'U1'), false);
  assert.equal(vangtOp(undefined, 'U1'), false);
  // En dat klopt met wat de client werkelijk doet.
  await client.chat.postEphemeral({ channel: 'C', user: 'U2', text: 'psst' });
  assert.equal(effecten.length, 0);
  assert.equal(echt.calls.length, 1);
});
