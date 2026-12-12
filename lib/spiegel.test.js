// Tests voor de spiegel (stand 'slack'): het schrijfpunt op een echte WebClient tegen de nep-Slack van
// lib/nepslackserver.js, de middleware en een echte Bolt-App. De opslag is een echte kanaalopslag.
// KROKET_STATE_DIR wijst naar een tijdelijke map VOORDAT de modules geladen worden.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-spiegel-'));
process.env.KROKET_STATE_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { WebClient, LogLevel } = require('@slack/web-api');
const { App, ignoreSelf } = require('@slack/bolt');
const { maakKanaalOpslag } = require('./kanaalopslag');
const { maakEmojiKluis } = require('./emojikluis');
const standaardEmoji = require('./standaardemoji');
const { maakEigenClient } = require('./eigenclient');
const { maakNepClient } = require('./appclient');
const { startNepSlack } = require('./nepslackserver');
const spiegel = require('./spiegel');

const K = 'CKANAAL';
const BOT = 'xoxb-nep-bot';
const LID = 'xoxp-nep-lid';
const T1 = '1765400000.000100';
const T2 = '1765400001.000200';
const T3 = '1765400002.000300';
const T4 = '1765400003.000400';
const GIF = Buffer.from('474946383961010001000000002c00000000010001000002', 'hex');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const BLOKKEN = [{ type: 'section', text: { type: 'mrkdwn', text: '*Bami* spreekt' } }];

const foutMet = (code) => (e) => e.code === 'slack_webapi_platform_error' && e.data?.error === code;

async function wachtTot(voorwaarde, ms = 2000) {
  const tot = Date.now() + ms;
  while (!voorwaarde()) {
    if (Date.now() > tot) assert.fail('voorwaarde werd niet waar');
    await new Promise((r) => setTimeout(r, 5));
  }
}

// Vangt console.error op (de spiegel logt fouten bij het vastleggen), zodat de uitvoer schoon blijft.
function vangFouten(t) {
  const regels = [];
  const oud = console.error;
  console.error = (...a) => regels.push(a.join(' '));
  t.after(() => { console.error = oud; });
  return regels;
}

let teller = 0;
function maakOpslag() {
  teller += 1;
  const map = path.join(TMP, `k${teller}`);
  const opslag = maakKanaalOpslag({ map, kanaalId: K });
  opslag.zetMeta({ botUserId: 'UBOT' });
  const emojiKluis = maakEmojiKluis({ map: path.join(map, 'emoji') });
  return { opslag, emojiKluis };
}

// Een opslag, de eigen client, de nep-Slack en het schrijfpunt; na de test weer weg.
async function opzet(t, extra = {}) {
  const { opslag, emojiKluis } = maakOpslag();
  const eigen = maakEigenClient({
    opslag, kanaalId: K, botUserId: () => 'UBOT', botId: () => 'BKG',
    leden: () => ['UA', 'UB', 'UC'], emojiKluis, standaardEmoji,
  });
  const nep = await startNepSlack();
  const postvak = [];
  const handvat = spiegel.installeerSchrijfpunt(WebClient, {
    opslag, kanaalId: K, eigen, botToken: BOT,
    postvak: (userId, msg) => postvak.push([userId, msg]),
    heeftApp: (userId) => userId === 'UA' || userId === 'UC',
    bewaarBestandVanSlack: (f) => opslag.bewaarBestand(f),
    ...extra,
  });
  t.after(async () => { handvat.verwijder(); await nep.stop(); });
  const client = (token = BOT) => new WebClient(token, { slackApiUrl: nep.url, retryConfig: { retries: 0 }, logLevel: LogLevel.ERROR });
  return { opslag, emojiKluis, eigen, nep, postvak, client, handvat };
}

// Een bericht dat alleen in de app staat (uit een periode in stand 'app').
const appBord = (opslag) => opslag.zet({
  ts: opslag.nieuweTs(), bron: 'app', user: 'UBOT', bot: { id: 'BKG', naam: 'Kroket God', icoon: null }, text: 'Bamischijf: 51/51 HP',
}).ts;

// Draait de middleware zoals Bolt: met body.event en event als hetzelfde object, en telt next().
function middleware(opslag, opties = {}) {
  const mw = spiegel.maakSpiegelMiddleware({ opslag, kanaalId: K, verwachting: spiegel.maakVerwachting(), ...opties });
  const stats = { next: 0 };
  const stuur = async (event, body = { type: 'event_callback', event }) => {
    await mw({ body, event, next: async () => { stats.next += 1; } });
  };
  return { mw, stuur, stats };
}

// Wat Slack teruggeeft op een chat.postMessage van de bot met een persona.
const postAntwoord = (ts) => (a) => ({
  ok: true, channel: a.channel, ts,
  message: {
    type: 'message', subtype: 'bot_message', text: a.text, username: a.username, icons: a.icon_url ? { image_48: a.icon_url } : undefined,
    bot_id: 'BKG', user: 'UBOT', blocks: a.blocks, ts, ...(a.thread_ts ? { thread_ts: a.thread_ts } : {}),
  },
});

// ── Schrijfpunt ──────────────────────────────────────────────────────────────

test('het schrijfpunt ziet een aanroep van een WebClient die ná installeren is gemaakt, en ook files.uploadV2', async (t) => {
  const o = await opzet(t);
  o.nep.zet('chat.postMessage', postAntwoord(T1));
  const c = o.client();

  const res = await c.chat.postMessage({ channel: K, text: 'Hallo genootschap' });
  assert.equal(res.ts, T1);
  assert.equal(res.message.text, 'Hallo genootschap');
  const m = o.opslag.haal(T1);
  assert.equal(m.text, 'Hallo genootschap');
  assert.equal(m.bron, 'slack');
  assert.equal(m.user, 'UBOT');
  assert.equal(m.bot.id, 'BKG');

  const up = await c.files.uploadV2({ channel_id: K, file: GIF, filename: 'raid.gif', initial_comment: 'Klap!' });
  const id = up.files[0].files[0].id;
  assert.deepEqual(fs.readFileSync(o.opslag.bestandPad(id)), GIF);
  assert.equal(o.opslag.bestandInfo(id).mime, 'image/gif');
  assert.equal(o.opslag.bestandInfo(id).naam, 'raid.gif');

  // Via apiCall('files.uploadV2') loopt het ook langs het schrijfpunt, en maar één keer.
  const up2 = await c.apiCall('files.uploadV2', { channel_id: K, file: PNG, filename: 'kroket.png' });
  assert.ok(o.opslag.bestandPad(up2.files[0].files[0].id));
  assert.equal(o.nep.tel('files.completeUploadExternal'), 2);
});

test('installeren is idempotent en verwijder() zet het origineel terug', async (t) => {
  const voor = WebClient.prototype.apiCall;
  const voorUpload = WebClient.prototype.filesUploadV2;
  const o = await opzet(t);
  const tweede = spiegel.installeerSchrijfpunt(WebClient, { opslag: o.opslag, kanaalId: K, eigen: o.eigen, botToken: BOT });
  assert.equal(tweede, o.handvat);
  o.nep.zet('chat.postMessage', postAntwoord(T1));
  await o.client().chat.postMessage({ channel: K, text: 'Eén keer' });
  assert.equal(o.nep.tel('chat.postMessage'), 1);
  assert.equal(o.opslag.geschiedenis({}).berichten.length, 1);
  o.handvat.verwijder();
  assert.equal(WebClient.prototype.apiCall, voor);
  assert.equal(WebClient.prototype.filesUploadV2, voorUpload);
});

test('postMessage van de bot: één bericht met persona, ook als de gebeurtenis eerst binnenkomt', async (t) => {
  const ICOON = 'https://beeld.voorbeeld.nl/bami.png';
  // Zoals Slack hem kan sturen, hier in het ergste geval: zonder de persona (alleen de naam van de app).
  const gebeurtenis = () => ({
    type: 'message', subtype: 'bot_message', channel: K, ts: T1, text: 'Bami spreekt', bot_id: 'BKG',
    bot_profile: { id: 'BKG', name: 'Kroket God' }, blocks: BLOKKEN,
  });
  const reactie = () => ({ type: 'reaction_added', user: 'UA', reaction: 'fire', item: { type: 'message', channel: K, ts: T1 }, item_user: 'UBOT' });

  for (const volgorde of ['gebeurtenis eerst', 'antwoord eerst']) {
    await t.test(volgorde, async (t2) => {
      const o = await opzet(t2);
      o.nep.zet('chat.postMessage', postAntwoord(T1));
      const { stuur, stats } = middleware(o.opslag);
      const post = () => o.client().chat.postMessage({ channel: K, text: 'Bami spreekt', blocks: BLOKKEN, username: 'Bami', icon_url: ICOON });

      if (volgorde === 'gebeurtenis eerst') {
        await stuur(gebeurtenis());
        await stuur(reactie());
        await post();
      } else {
        await post();
        await stuur(gebeurtenis());
        await stuur(reactie());
      }

      assert.equal(stats.next, 2);
      assert.equal(o.opslag.geschiedenis({}).berichten.length, 1);
      const m = o.opslag.haal(T1);
      assert.equal(m.bot.naam, 'Bami');
      assert.equal(m.bot.icoon, ICOON);
      assert.ok(m.blocks);
      assert.deepEqual(m.blocks, BLOKKEN);
      assert.deepEqual(m.reacties, [{ name: 'fire', users: ['UA'] }]);
    });
  }
});

test('update en reactie op een bericht dat alleen in de app staat raken Slack niet', async (t) => {
  const o = await opzet(t);
  const bord = appBord(o.opslag);
  const c = o.client();

  const upd = await c.chat.update({ channel: K, ts: bord, text: 'Bamischijf: 40/51 HP' });
  assert.equal(upd.ok, true);
  assert.equal(o.opslag.haal(bord).text, 'Bamischijf: 40/51 HP');

  await c.reactions.add({ channel: K, timestamp: bord, name: 'fire' });
  assert.deepEqual(o.opslag.haal(bord).reacties, [{ name: 'fire', users: ['UBOT'] }]);
  const get = await c.reactions.get({ channel: K, timestamp: bord });
  assert.equal(get.message.reactions[0].name, 'fire');
  await c.reactions.remove({ channel: K, timestamp: bord, name: 'fire' });
  assert.deepEqual(o.opslag.haal(bord).reacties, []);
  await c.pins.add({ channel: K, timestamp: bord });
  assert.deepEqual(o.opslag.meta().pins, [bord]);

  // Een draadpost en een GIF onder het bord komen als antwoord in de opslag, met bron 'app'.
  const regel = await c.chat.postMessage({ channel: K, thread_ts: bord, text: 'UA sloeg 11 HP' });
  const antwoord = o.opslag.haal(regel.ts);
  assert.equal(antwoord.thread_ts, bord);
  assert.equal(antwoord.bron, 'app');
  await c.files.uploadV2({ channel_id: K, thread_ts: bord, file: GIF, filename: 'klap.gif', initial_comment: 'Klap!' });
  const draad = await c.conversations.replies({ channel: K, ts: bord });
  assert.equal(draad.messages.length, 3);
  assert.deepEqual(o.opslag.haal(bord).antwoorden.length, 2);
  await c.chat.delete({ channel: K, ts: regel.ts });
  assert.equal(o.opslag.haal(regel.ts), null);

  assert.equal(o.nep.aanroepen.length, 0);
});

test('een user token op een app-only ts geeft message_not_found', async (t) => {
  const o = await opzet(t);
  const bord = appBord(o.opslag);
  const lid = o.client(LID);

  await assert.rejects(lid.chat.update({ channel: K, ts: bord, text: 'x' }), foutMet('message_not_found'));
  await assert.rejects(lid.chat.delete({ channel: K, ts: bord }), foutMet('message_not_found'));
  await assert.rejects(lid.reactions.add({ channel: K, timestamp: bord, name: 'fire' }), foutMet('message_not_found'));
  await assert.rejects(lid.chat.postMessage({ channel: K, thread_ts: bord, text: 'x' }), foutMet('message_not_found'));
  await assert.rejects(lid.files.uploadV2({ channel_id: K, thread_ts: bord, file: GIF, filename: 'x.gif' }), foutMet('message_not_found'));
  // Ook een token in de args van de botclient telt als een andere token.
  await assert.rejects(o.client().chat.update({ channel: K, ts: bord, text: 'x', token: LID }), foutMet('message_not_found'));
  assert.equal(o.nep.aanroepen.length, 0);
  assert.equal(o.opslag.haal(bord).text, 'Bamischijf: 51/51 HP');
  assert.deepEqual(o.opslag.haal(bord).reacties, []);

  // Een gewoon bericht met een user token gaat ongewijzigd naar Slack; het schrijfpunt legt het niet vast.
  o.nep.zet('chat.postMessage', (a) => ({ ok: true, channel: a.channel, ts: T2, message: { type: 'message', user: 'UA', text: a.text, ts: T2 } }));
  const res = await lid.chat.postMessage({ channel: K, text: 'Hoi' });
  assert.equal(res.ts, T2);
  assert.equal(o.nep.aanroepen.at(-1).token, LID);
  assert.equal(o.opslag.haal(T2), null);
});

test('postEphemeral gaat naar het postvak, maar niet als de args in zonderPostvak zitten of het lid geen app heeft', async (t) => {
  const o = await opzet(t);
  const c = o.client();

  await c.chat.postEphemeral({ channel: K, user: 'UA', text: 'Alleen voor u', blocks: BLOKKEN });
  assert.equal(o.postvak.length, 1);
  assert.equal(o.postvak[0][0], 'UA');
  assert.equal(o.postvak[0][1].text, 'Alleen voor u');
  assert.deepEqual(o.postvak[0][1].blocks, BLOKKEN);

  const gemerkt = { channel: K, user: 'UA', text: 'De app toont dit al' };
  spiegel.zonderPostvak.add(gemerkt);
  await c.chat.postEphemeral(gemerkt);
  await c.chat.postEphemeral({ channel: K, user: 'UB', text: 'UB heeft geen app' });
  await c.chat.postEphemeral({ channel: 'CTEST', user: 'UA', text: 'In een testkanaal' });
  assert.equal(o.postvak.length, 1);
  assert.equal(o.nep.tel('chat.postEphemeral'), 4);

  // De app-client van fase 1 toont het privé-antwoord zelf en stuurt het ook naar Slack: geen tweede kopie.
  const vanUA = maakNepClient(c, 'UA', (fn) => fn());
  await vanUA.client.chat.postEphemeral({ channel: K, user: 'UA', text: 'Via de app' });
  await wachtTot(() => o.nep.tel('chat.postEphemeral') === 5);
  assert.equal(vanUA.effecten.length, 1);
  assert.equal(o.postvak.length, 1);

  // Via de app-client van UC naar UA: een gewone ephemeral, die in het postvak van UA hoort.
  const vanUC = maakNepClient(c, 'UC', (fn) => fn());
  await vanUC.client.chat.postEphemeral({ channel: K, user: 'UA', text: 'Voor UA, door UC' });
  assert.equal(o.postvak.length, 2);
  assert.equal(o.postvak[1][1].text, 'Voor UA, door UC');
});

test('mislukt Slack, dan wordt niets vastgelegd en gooit de aanroep', async (t) => {
  const o = await opzet(t);
  const c = o.client();

  o.nep.zet('chat.postMessage', { ok: false, error: 'channel_not_found' });
  await assert.rejects(c.chat.postMessage({ channel: K, text: 'x' }), foutMet('channel_not_found'));
  assert.equal(o.opslag.geschiedenis({}).berichten.length, 0);

  o.opslag.zet({ ts: T1, bron: 'slack', user: 'UBOT', bot: { id: 'BKG', naam: 'Kroket God', icoon: null }, text: 'Blijft' });
  o.nep.zet('chat.update', { ok: false, error: 'cant_update_message' });
  await assert.rejects(c.chat.update({ channel: K, ts: T1, text: 'Anders' }), foutMet('cant_update_message'));
  o.nep.zet('chat.delete', { ok: false, error: 'cant_delete_message' });
  await assert.rejects(c.chat.delete({ channel: K, ts: T1 }), foutMet('cant_delete_message'));
  o.nep.zet('reactions.add', { ok: false, error: 'invalid_name' });
  await assert.rejects(c.reactions.add({ channel: K, timestamp: T1, name: 'fire' }), foutMet('invalid_name'));
  const m = o.opslag.haal(T1);
  assert.equal(m.text, 'Blijft');
  assert.equal(m.weg, false);
  assert.deepEqual(m.reacties, []);

  o.nep.zet('chat.postEphemeral', { ok: false, error: 'user_not_in_channel' });
  await assert.rejects(c.chat.postEphemeral({ channel: K, user: 'UA', text: 'x' }), foutMet('user_not_in_channel'));
  assert.equal(o.postvak.length, 0);

  o.nep.zet('files.completeUploadExternal', { ok: false, error: 'invalid_channel' });
  await assert.rejects(c.files.uploadV2({ channel_id: K, file: GIF, filename: 'x.gif' }), foutMet('invalid_channel'));
  assert.equal(o.nep.tel('files.getUploadURLExternal'), 1);
  assert.equal(o.opslag.bestandInfo('FNEP1'), null); // de eerste upload-id van deze nep-Slack
});

test('een fout bij het vastleggen wordt gelogd, en het antwoord van Slack komt ongewijzigd terug', async (t) => {
  const fouten = vangFouten(t);
  const { opslag } = maakOpslag();
  const kapot = new Proxy(opslag, {
    get: (doel, naam) => (['zet', 'werkBij', 'markeerWeg', 'reageer', 'zetMeta'].includes(naam) ? () => { throw new Error('schijf vol'); } : doel[naam]),
  });
  const o = await opzet(t, { opslag: kapot, bewaarBestandVanSlack: () => { throw new Error('schijf vol'); } });
  const antwoord = postAntwoord(T1)({ channel: K, text: 'Toch verstuurd' });
  o.nep.zet('chat.postMessage', antwoord);
  const c = o.client();

  const res = await c.chat.postMessage({ channel: K, text: 'Toch verstuurd' });
  assert.deepEqual({ ...res, response_metadata: undefined }, { ...JSON.parse(JSON.stringify(antwoord)), response_metadata: undefined });
  const up = await c.files.uploadV2({ channel_id: K, file: GIF, filename: 'x.gif' });
  assert.equal(up.ok, true);
  assert.equal(fouten.length, 2);
  assert.match(fouten[0], /schijf vol/);
});

test('het schrijfpunt legt update, delete, reactie, pin, onderwerp en kick vast', async (t) => {
  const o = await opzet(t);
  const c = o.client();
  o.opslag.zet({ ts: T1, bron: 'slack', user: 'UBOT', bot: { id: 'BKG', naam: 'Bami', icoon: null }, text: 'Oud', blocks: BLOKKEN });
  o.opslag.zet({ ts: T2, bron: 'slack', user: 'UA', text: 'Weg ermee' });
  o.opslag.zetMeta({ slackLeden: ['UA', 'UB', 'UBOT'] });

  o.nep.zet('chat.update', (a) => ({ ok: true, channel: K, ts: a.ts, text: a.text, message: { type: 'message', text: a.text, user: 'UBOT', bot_id: 'BKG', edited: { user: 'UBOT', ts: T3 } } }));
  await c.chat.update({ channel: K, ts: T1, text: 'Nieuw' });
  const m = o.opslag.haal(T1);
  assert.equal(m.text, 'Nieuw');
  assert.equal(m.blocks, null); // alleen tekst vervangt ook de blokken, zoals in Slack
  assert.equal(m.bewerkt, T3);
  assert.equal(m.bot.naam, 'Bami');

  await c.reactions.add({ channel: K, timestamp: T1, name: 'fire' });
  assert.deepEqual(o.opslag.haal(T1).reacties, [{ name: 'fire', users: ['UBOT'] }]);
  await c.pins.add({ channel: K, timestamp: T1 });
  await c.pins.add({ channel: K, timestamp: T1 });
  assert.deepEqual(o.opslag.meta().pins, [T1]);
  await c.conversations.setTopic({ channel: K, topic: 'Frituren tot het einde' });
  assert.equal(o.opslag.meta().onderwerp, 'Frituren tot het einde');
  await c.conversations.kick({ channel: K, user: 'UB' });
  assert.deepEqual(o.opslag.meta().slackLeden, ['UA', 'UBOT']);
  await c.chat.delete({ channel: K, ts: T2 });
  assert.equal(o.opslag.haal(T2), null);

  // Een ander kanaal (een DM of een testkanaal) legt niets vast.
  o.nep.zet('chat.postMessage', postAntwoord(T4));
  await c.chat.postMessage({ channel: 'DLID', text: 'Een DM' });
  await c.conversations.setTopic({ channel: 'CTEST', topic: 'Test' });
  assert.equal(o.opslag.haal(T4), null);
  assert.equal(o.opslag.meta().onderwerp, 'Frituren tot het einde');
});

test('een kick door de bot meldt het vertrek van dat lid meteen (naVertrek); een mislukte kick of een ander kanaal niet', async (t) => {
  const vertrokken = [];
  const o = await opzet(t, { naVertrek: (id) => vertrokken.push(id) });
  const c = o.client();
  await c.conversations.kick({ channel: K, user: 'UB' });
  assert.deepEqual(vertrokken, ['UB']);
  await c.conversations.kick({ channel: 'CTEST', user: 'UC' });
  o.nep.zet('conversations.kick', () => ({ ok: false, error: 'cant_kick_self' }));
  await assert.rejects(c.conversations.kick({ channel: K, user: 'UA' }), foutMet('cant_kick_self'));
  // Een kick met de token van een lid (niet de bot) legt niets vast, en is dus ook geen vertrek.
  o.nep.zet('conversations.kick', () => ({ ok: true }));
  await o.client(LID).conversations.kick({ channel: K, user: 'UA' });
  assert.deepEqual(vertrokken, ['UB']);
});

test('een reactie met een alias (thumbsup) en Slacks eigen naam (+1) is één reactie, in beide volgordes', async (t) => {
  const bot = (ts) => ({ type: 'reaction_added', user: 'UBOT', reaction: '+1', item: { type: 'message', channel: K, ts }, item_user: 'UA' });
  const o = await opzet(t);
  const { stuur } = middleware(o.opslag);
  const c = o.client();
  o.opslag.zet({ ts: T1, bron: 'slack', user: 'UA', text: 'Kroket?' });
  o.opslag.zet({ ts: T2, bron: 'slack', user: 'UA', text: 'Frikandel?' });

  // Het schrijfpunt eerst (args.name), dan de gebeurtenis van Slack (event.reaction).
  await c.reactions.add({ channel: K, timestamp: T1, name: 'thumbsup' });
  await stuur(bot(T1));
  assert.deepEqual(o.opslag.haal(T1).reacties, [{ name: 'thumbsup', users: ['UBOT'] }]);
  // Een lid met dezelfde emoji telt erbij, en weghalen werkt op dezelfde reactie.
  await stuur({ ...bot(T1), user: 'UA' });
  assert.deepEqual(o.opslag.haal(T1).reacties, [{ name: 'thumbsup', users: ['UBOT', 'UA'] }]);
  await stuur({ ...bot(T1), type: 'reaction_removed', user: 'UA' });
  assert.deepEqual(o.opslag.haal(T1).reacties, [{ name: 'thumbsup', users: ['UBOT'] }]);

  // Andersom: de gebeurtenis eerst, dan het schrijfpunt.
  await stuur(bot(T2));
  await c.reactions.add({ channel: K, timestamp: T2, name: ':thumbsup:' });
  assert.deepEqual(o.opslag.haal(T2).reacties, [{ name: '+1', users: ['UBOT'] }]);
  // Een andere emoji blijft een eigen reactie.
  await c.reactions.add({ channel: K, timestamp: T2, name: 'thumbsdown' });
  assert.deepEqual(o.opslag.haal(T2).reacties.map((r) => r.name), ['+1', 'thumbsdown']);
});

// ── Middleware ───────────────────────────────────────────────────────────────

test('middleware: message_changed, message_deleted, reaction_added/removed en file_share komen in de opslag; next wordt altijd aangeroepen', async (t) => {
  const { opslag } = maakOpslag();
  const { stuur, stats } = middleware(opslag);

  await stuur({ type: 'message', channel: K, user: 'UA', text: 'Eerste', ts: T1 });
  assert.equal(opslag.haal(T1).text, 'Eerste');
  assert.equal(opslag.haal(T1).user, 'UA');
  assert.equal(opslag.haal(T1).bot, null);

  await stuur({
    type: 'message', subtype: 'message_changed', channel: K, ts: T4,
    message: { type: 'message', user: 'UA', text: 'Eerste (bewerkt)', ts: T1, edited: { user: 'UA', ts: T4 } },
    previous_message: { type: 'message', user: 'UA', text: 'Eerste', ts: T1 },
  });
  assert.equal(opslag.haal(T1).text, 'Eerste (bewerkt)');
  assert.equal(opslag.haal(T1).bewerkt, T4);

  for (const [type, user] of [['reaction_added', 'UB'], ['reaction_added', 'UC'], ['reaction_removed', 'UB']]) {
    await stuur({ type, user, reaction: 'fire', item: { type: 'message', channel: K, ts: T1 }, item_user: 'UA' });
  }
  assert.deepEqual(opslag.haal(T1).reacties, [{ name: 'fire', users: ['UC'] }]);

  await stuur({
    type: 'message', subtype: 'file_share', channel: K, user: 'UA', text: 'Kijk', ts: T2,
    files: [{ id: 'F1', name: 'kroket.png', mimetype: 'image/png', size: 1234 }],
  });
  assert.deepEqual(opslag.haal(T2).bestanden, [{ id: 'F1', naam: 'kroket.png', mime: 'image/png', bytes: 1234 }]);
  assert.equal(opslag.haal(T2).subtype, 'file_share');

  await stuur({ type: 'message', channel: K, user: 'UB', text: 'Een antwoord', ts: T3, thread_ts: T1 });
  assert.deepEqual(opslag.haal(T1).antwoorden, [T3]);

  await stuur({ type: 'message', subtype: 'message_deleted', channel: K, ts: T4, deleted_ts: T2, previous_message: { ts: T2 } });
  assert.equal(opslag.haal(T2), null);

  // Een ander kanaal en een knop (geen gebeurtenis) laten de opslag met rust.
  await stuur({ type: 'message', channel: 'CANDERS', user: 'UA', text: 'Elders', ts: '1765400009.000900' });
  assert.equal(opslag.haal('1765400009.000900'), null);
  const { mw } = middleware(opslag);
  let knop = 0;
  await mw({ body: { type: 'block_actions' }, next: async () => { knop += 1; } });
  assert.equal(knop, 1);

  assert.equal(stats.next, 9);

  // Ook als het vastleggen faalt, gaat next() door.
  const fouten = vangFouten(t);
  const kapot = new Proxy({}, { get: () => () => { throw new Error('kapot'); } });
  const k = middleware(kapot);
  await k.stuur({ type: 'message', channel: K, user: 'UA', text: 'Toch door', ts: T1 });
  await k.stuur({ type: 'reaction_added', user: 'UA', reaction: 'fire', item: { type: 'message', channel: K, ts: T1 } });
  assert.equal(k.stats.next, 2);
  assert.equal(fouten.length, 2);
});

test('middleware: pin, onderwerp, leden en emoji', async (t) => {
  const { opslag, emojiKluis } = maakOpslag();
  const gedownload = [];
  const { stuur } = middleware(opslag, { emojiKluis, download: async (url) => { gedownload.push(url); return PNG; } });
  opslag.zet({ ts: T1, bron: 'slack', user: 'UA', text: 'Vastpinnen' });

  await stuur({ type: 'pin_added', user: 'UA', channel_id: K, item: { type: 'message', channel: K, message: { ts: T1, text: 'Vastpinnen' } } });
  assert.deepEqual(opslag.meta().pins, [T1]);

  await stuur({ type: 'message', subtype: 'channel_topic', channel: K, user: 'UA', text: '<@UA> set the channel topic: Frituur', topic: 'Frituur', ts: T2 });
  assert.equal(opslag.meta().onderwerp, 'Frituur');

  opslag.zetMeta({ slackLeden: ['UA', 'UB'] });
  await stuur({ type: 'member_joined_channel', user: 'UC', channel: K });
  await stuur({ type: 'member_left_channel', user: 'UA', channel: K });
  await stuur({ type: 'member_joined_channel', user: 'UD', channel: 'CANDERS' });
  assert.deepEqual(opslag.meta().slackLeden, ['UB', 'UC']);

  await stuur({ type: 'emoji_changed', subtype: 'add', name: 'kroket', value: 'https://emoji.voorbeeld.nl/kroket.png' });
  await stuur({ type: 'emoji_changed', subtype: 'add', name: 'krokje', value: 'alias:kroket' });
  await wachtTot(() => emojiKluis.bestaat('kroket') && emojiKluis.bestaat('krokje'));
  assert.deepEqual(gedownload, ['https://emoji.voorbeeld.nl/kroket.png']);
  assert.equal(emojiKluis.lijst().krokje, 'alias:kroket');
});

test('middleware: wie het kanaal verlaat, meldt zijn vertrek meteen (naVertrek); een ander kanaal of een nieuw lid niet', async () => {
  const { opslag } = maakOpslag();
  const vertrokken = [];
  const { stuur, stats } = middleware(opslag, { naVertrek: (id) => vertrokken.push(id) });
  await stuur({ type: 'member_left_channel', user: 'UA', channel: K });
  await stuur({ type: 'member_left_channel', user: 'UB', channel: 'CANDERS' });
  await stuur({ type: 'member_joined_channel', user: 'UC', channel: K });
  assert.deepEqual(vertrokken, ['UA']);
  assert.equal(stats.next, 3);
});

test('middleware haalt de botmarkering weg bij een verwacht ledenbericht en laat een gewoon botbericht met rust', async () => {
  const { opslag } = maakOpslag();
  let klok = 1_000_000;
  const verwachting = spiegel.maakVerwachting({ nu: () => klok });
  const mw = spiegel.maakSpiegelMiddleware({ opslag, kanaalId: K, verwachting });
  const zien = [];
  const stuur = (event, body = { event }) => mw({ body, event, next: async () => { zien.push({ ...event }); } });
  const gemarkeerd = (ts, user, text) => ({
    type: 'message', subtype: 'bot_message', channel: K, user, text, ts, bot_id: 'BKG', bot_profile: { id: 'BKG', name: 'Kroket God' },
  });

  // De app plaatste net voor UA; Slack ontsnapt & als &amp;.
  verwachting.zet('UA', 'Ik sla de bamischijf & win');
  const event = gemarkeerd(T1, 'UA', 'Ik sla de bamischijf &amp; win');
  const body = { event: { ...event } }; // body.event kan een eigen object zijn
  await stuur(event, body);
  assert.equal(zien[0].bot_id, undefined);
  assert.equal(zien[0].bot_profile, undefined);
  assert.equal(zien[0].subtype, undefined);
  assert.equal(body.event.bot_id, undefined);
  assert.equal(body.event.subtype, undefined);
  assert.equal(opslag.haal(T1).user, 'UA');
  assert.equal(opslag.haal(T1).bot, null);

  // De verwachting geldt maar één keer.
  await stuur(gemarkeerd(T2, 'UA', 'Ik sla de bamischijf &amp; win'));
  assert.equal(zien[1].bot_id, 'BKG');
  // Wie zelf &lt; typt, krijgt van Slack &amp;lt; terug.
  verwachting.zet('UA', 'kleiner dan &lt;');
  await stuur(gemarkeerd('1765400004.000500', 'UA', 'kleiner dan &amp;lt;'));
  assert.equal(zien[2].bot_id, undefined);

  // Een gewoon botbericht blijft gemarkeerd.
  await stuur(gemarkeerd(T3, 'UBOT', 'De Kroket God spreekt'));
  assert.equal(zien[3].bot_id, 'BKG');
  assert.equal(zien[3].subtype, 'bot_message');
  assert.ok(opslag.haal(T3).bot);

  // Na 30 seconden is de verwachting verlopen.
  verwachting.zet('UB', 'Te laat');
  klok += 30_001;
  await stuur(gemarkeerd(T4, 'UB', 'Te laat'));
  assert.equal(zien[4].bot_id, 'BKG');
});

test('ignoreSelf blijft werken voor handlers', async (t) => {
  const { opslag } = maakOpslag();
  const verwachting = spiegel.maakVerwachting();
  const ontvanger = { init(app) { this.app = app; }, start: async () => {}, stop: async () => {} };
  const app = new App({
    token: 'xoxb-nep', receiver: ontvanger, ignoreSelf: false, botId: 'BKG', botUserId: 'UBOT',
    tokenVerificationEnabled: false, logLevel: LogLevel.ERROR,
  });
  app.use(spiegel.maakSpiegelMiddleware({ opslag, kanaalId: K, verwachting }));
  app.use(ignoreSelf);
  const gezien = [];
  app.message(async ({ message }) => { gezien.push(message.ts); });
  app.event('reaction_added', async ({ event }) => { gezien.push(`reactie van ${event.user}`); });

  let n = 0;
  const stuur = (event) => app.processEvent({
    body: { type: 'event_callback', team_id: 'T1', api_app_id: 'A1', event_id: `Ev${++n}`, event_time: 1765400000, event },
    ack: async () => {},
  });
  await stuur({ type: 'message', subtype: 'bot_message', channel: K, bot_id: 'BKG', user: 'UBOT', text: 'Van de bot', ts: T1 });
  await stuur({ type: 'reaction_added', user: 'UBOT', reaction: 'fire', item: { type: 'message', channel: K, ts: T1 }, item_user: 'UBOT' });
  await stuur({ type: 'message', channel: K, user: 'UA', text: 'Van een lid', ts: T2 });
  verwachting.zet('UA', 'Via de app');
  await stuur({ type: 'message', subtype: 'bot_message', channel: K, bot_id: 'BKG', user: 'UA', text: 'Via de app', ts: T3 });
  await stuur({ type: 'reaction_added', user: 'UA', reaction: 'fire', item: { type: 'message', channel: K, ts: T1 }, item_user: 'UBOT' });

  assert.deepEqual(gezien, [T2, T3, 'reactie van UA']);
  assert.equal(opslag.haal(T1).text, 'Van de bot');
  assert.deepEqual(opslag.haal(T1).reacties, [{ name: 'fire', users: ['UBOT', 'UA'] }]);
  assert.equal(opslag.haal(T2).text, 'Van een lid');
  assert.equal(opslag.haal(T3).bot, null);
});

// ── uitSlack ─────────────────────────────────────────────────────────────────

test('uitSlack zet een Slack-bericht om naar de opslagvorm', () => {
  assert.deepEqual(spiegel.uitSlack({
    type: 'message', subtype: 'bot_message', ts: T2, thread_ts: T1, text: 'Hoi', username: 'Bami', bot_id: 'BKG',
    icons: { emoji: ':kroket:' }, blocks: BLOKKEN, reactions: [{ name: 'fire', count: 1, users: ['UA'] }],
    files: [{ id: 'F1', name: 'a.gif', mimetype: 'image/gif', size: 9 }], edited: { user: 'UBOT', ts: T3 },
  }, K), {
    ts: T2, kanaal: K, user: null, bot: { id: 'BKG', naam: 'Bami', icoon: ':kroket:' }, text: 'Hoi', blocks: BLOKKEN,
    thread_ts: T1, reacties: [{ name: 'fire', users: ['UA'] }], bestanden: [{ id: 'F1', naam: 'a.gif', mime: 'image/gif', bytes: 9 }],
    subtype: 'bot_message', bewerkt: T3, bron: 'slack',
  });
  const lid = spiegel.uitSlack({ type: 'message', user: 'UA', text: 'x', ts: T1, thread_ts: T1 }, K);
  assert.equal(lid.thread_ts, null); // een hoofdbericht met draad is geen antwoord
  assert.equal(lid.bot, null);
  assert.equal(lid.blocks, null);
});

test('verwachting: zonder lid geen verwachting; links, & en < worden aan beide kanten gelijk gemaakt', () => {
  const v = spiegel.maakVerwachting();
  for (const leeg of ['', null, undefined, 0]) v.zet(leeg, 'hallo');
  assert.equal(v.pastEnHaalWeg({ text: 'hallo' }), false);
  assert.equal(v.pastEnHaalWeg({ user: '', text: 'hallo' }), false);
  assert.equal(v.pastEnHaalWeg({ user: null, text: 'hallo' }), false);

  // Slack maakt van een kale link <https://…> en ontsnapt de & erin.
  v.zet('UA', 'kijk https://kroket.voorbeeld.nl/menu?a=1&b=2');
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'kijk <https://kroket.voorbeeld.nl/menu?a=1&amp;b=2>' }), true);
  // Een link met een label blijft <url|label>; een mailadres wordt <mailto:…|…>.
  v.zet('UA', 'lees <https://kroket.voorbeeld.nl|het menu>');
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'lees <https://kroket.voorbeeld.nl|het menu>' }), true);
  v.zet('UA', 'mail kok@voorbeeld.nl');
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'mail <mailto:kok@voorbeeld.nl|kok@voorbeeld.nl>' }), true);
  // &, < en >.
  v.zet('UA', 'friet & mayo <3 > ketchup');
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'friet &amp; mayo &lt;3 &gt; ketchup' }), true);
  // Mentions blijven staan zoals ze zijn.
  v.zet('UA', '<@UB> en <!here>');
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: '<@UB> en <!here>' }), true);
  // Andere tekst of een ander lid: niet.
  v.zet('UA', 'kroket');
  assert.equal(v.pastEnHaalWeg({ user: 'UB', text: 'kroket' }), false);
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'kroketten' }), false);
  assert.equal(v.pastEnHaalWeg({ user: 'UA', text: 'kroket' }), true);
});
