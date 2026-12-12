// Tests voor de eigen client. KROKET_STATE_DIR wijst naar een tijdelijke map VOORDAT de modules
// geladen worden. De opslag is een echte kanaalopslag, geen mock.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-eigenclient-'));
process.env.KROKET_STATE_DIR = TMP;

const { maakKanaalOpslag } = require('./kanaalopslag');
const standaardEmoji = require('./standaardemoji');
const { maakEmojiKluis } = require('./emojikluis');
const { maakEigenClient, slackFout, GEBRUIKTE_METHODES_PATROON } = require('./eigenclient');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
let teller = 0;

function maak(extra = {}) {
  teller += 1;
  const map = path.join(TMP, `k${teller}`);
  const opslag = maakKanaalOpslag({ map, kanaalId: 'CKANAAL' });
  const emojiKluis = maakEmojiKluis({ map: path.join(map, 'emoji') });
  const ledenLijst = ['UA', 'UB'];
  const postvak = [];
  const kicks = [];
  const c = maakEigenClient({
    opslag, kanaalId: 'CKANAAL', kanaalNaam: 'genootschap',
    botUserId: () => 'UBOT', botId: () => 'BBOT',
    leden: () => ledenLijst.slice(),
    lid: (id) => (id === 'UA' ? { naam: 'Anna Test', bijnaam: 'Annie' } : null),
    postvak: (u, b) => postvak.push([u, b]),
    naKick: (u) => { kicks.push(u); const i = ledenLijst.indexOf(u); if (i >= 0) ledenLijst.splice(i, 1); },
    emojiKluis, standaardEmoji, basisIntern: 'http://127.0.0.1:3002', procesGeheim: 'geheim',
    ...extra,
  });
  return { c, opslag, emojiKluis, postvak, kicks };
}

async function foutCode(belofte) {
  try { await belofte; } catch (e) {
    assert.equal(e.code, 'slack_webapi_platform_error');
    assert.equal(e.data.ok, false);
    return e.data.error;
  }
  assert.fail('verwachtte een fout');
}

test('slackFout heeft de vorm van WebClient', () => {
  const e = slackFout('iets');
  assert.ok(e instanceof Error);
  assert.equal(e.code, 'slack_webapi_platform_error');
  assert.deepEqual(e.data, { ok: false, error: 'iets' });
});

test('dekt elke client-methode die index.js aanroept', () => {
  const { c } = maak();
  const bron = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const methodes = new Set(['files.uploadV2', 'reactions.remove']);
  for (const m of bron.matchAll(GEBRUIKTE_METHODES_PATROON)) methodes.add(`${m[1]}.${m[2]}`);
  assert.ok(methodes.size >= 20, `te weinig methodes gevonden: ${methodes.size}`);
  const mist = [...methodes].filter((k) => { const [ns, m] = k.split('.'); return typeof c[ns]?.[m] !== 'function'; });
  assert.deepEqual(mist, []);
});

test('postMessage met username en icon_url wordt een persona; een ander kanaal geeft channel_not_found', async () => {
  const { c, opslag } = maak();
  const r = await c.chat.postMessage({ channel: 'CKANAAL', text: 'hap', username: 'Bami', icon_url: 'https://x.test/b.png' });
  assert.equal(r.ok, true);
  assert.equal(r.channel, 'CKANAAL');
  assert.match(r.ts, /^\d{10}\.\d{6}$/);
  const opgeslagen = opslag.haal(r.ts);
  assert.deepEqual(opgeslagen.bot, { id: 'BBOT', naam: 'Bami', icoon: 'https://x.test/b.png' });
  assert.equal(opgeslagen.bron, 'app');
  assert.equal(r.message.username, 'Bami');
  assert.equal(r.message.bot_id, 'BBOT');
  assert.equal(r.message.user, 'UBOT');

  const gewoon = await c.chat.postMessage({ channel: 'CKANAAL', text: 'hoi', blocks: [{ type: 'divider' }] });
  assert.equal(opslag.haal(gewoon.ts).bot.naam, 'Kroket God');
  assert.deepEqual(gewoon.message.blocks, [{ type: 'divider' }]);

  assert.equal(await foutCode(c.chat.postMessage({ channel: 'CANDER', text: 'x' })), 'channel_not_found');
  assert.equal(await foutCode(c.chat.postMessage({ channel: 'CKANAAL' })), 'no_text');
});

test('postMessage in een draad, met reply_broadcast', async () => {
  const { c, opslag } = maak();
  const hoofd = await c.chat.postMessage({ channel: 'CKANAAL', text: 'hoofd' });
  const antw = await c.chat.postMessage({ channel: 'CKANAAL', text: 'antw', thread_ts: hoofd.ts, reply_broadcast: true });
  assert.equal(opslag.haal(antw.ts).thread_ts, hoofd.ts);
  assert.equal(opslag.haal(antw.ts).reply_broadcast, true);
  assert.deepEqual(opslag.haal(hoofd.ts).antwoorden, [antw.ts]);
  assert.equal(await foutCode(c.chat.postMessage({ channel: 'CKANAAL', text: 'x', thread_ts: '1.000000' })), 'thread_not_found');
  const r = await c.conversations.replies({ channel: 'CKANAAL', ts: hoofd.ts });
  assert.deepEqual(r.messages.map((m) => m.ts), [hoofd.ts, antw.ts]);
  assert.equal(r.messages[0].reply_count, 1);
  assert.equal(await foutCode(c.conversations.replies({ channel: 'CKANAAL', ts: '1.000000' })), 'thread_not_found');
});

test('update van een ledenbericht geeft cant_update_message; een onbekende ts geeft message_not_found', async () => {
  const { c, opslag } = maak();
  const lid = opslag.zet({ ts: opslag.nieuweTs(), bron: 'app', user: 'UA', text: 'van een lid' });
  assert.equal(await foutCode(c.chat.update({ channel: 'CKANAAL', ts: lid.ts, text: 'x' })), 'cant_update_message');
  assert.equal(await foutCode(c.chat.delete({ channel: 'CKANAAL', ts: lid.ts })), 'cant_delete_message');
  assert.equal(await foutCode(c.chat.update({ channel: 'CKANAAL', ts: '1700000000.000000', text: 'x' })), 'message_not_found');
  assert.equal(await foutCode(c.chat.delete({ channel: 'CKANAAL', ts: '1700000000.000000' })), 'message_not_found');

  const eigen = await c.chat.postMessage({ channel: 'CKANAAL', text: 'oud', blocks: [{ type: 'divider' }], username: 'Bami' });
  const bij = await c.chat.update({ channel: 'CKANAAL', ts: eigen.ts, text: 'nieuw' });
  assert.equal(bij.ok, true);
  assert.equal(bij.ts, eigen.ts);
  const na = opslag.haal(eigen.ts);
  assert.equal(na.text, 'nieuw');
  assert.equal(na.blocks, null);
  assert.equal(na.bot.naam, 'Bami');
  assert.ok(na.bewerkt);
  const bij2 = await c.chat.update({ channel: 'CKANAAL', ts: eigen.ts, text: 'derde', blocks: [{ type: 'divider' }] });
  assert.deepEqual(bij2.message.blocks, [{ type: 'divider' }]);

  const del = await c.chat.delete({ channel: 'CKANAAL', ts: eigen.ts });
  assert.deepEqual(del, { ok: true, channel: 'CKANAAL', ts: eigen.ts });
  assert.equal(opslag.haal(eigen.ts), null);
  assert.equal(await foutCode(c.chat.delete({ channel: 'CKANAAL', ts: eigen.ts })), 'message_not_found');
});

test('reactions.add met onbekende naam geeft invalid_name; tweemaal geeft already_reacted; get geeft count en users', async () => {
  const { c, emojiKluis } = maak();
  emojiKluis.zet('kroketje', PNG);
  const m = await c.chat.postMessage({ channel: 'CKANAAL', text: 'x' });
  const basis = { channel: 'CKANAAL', timestamp: m.ts };
  assert.equal(await foutCode(c.reactions.add({ ...basis, name: 'bestaat_echt_niet' })), 'invalid_name');
  assert.equal(await foutCode(c.reactions.add({ ...basis, name: '' })), 'invalid_name');
  assert.deepEqual(await c.reactions.add({ ...basis, name: 'fire' }), { ok: true });
  assert.equal(await foutCode(c.reactions.add({ ...basis, name: ':fire:' })), 'already_reacted');
  await c.reactions.add({ ...basis, name: 'kroketje' });
  await c.reactions.add({ ...basis, name: '+1::skin-tone-3' });
  assert.equal(await foutCode(c.reactions.add({ channel: 'CKANAAL', timestamp: '1700000000.000000', name: 'fire' })), 'message_not_found');
  assert.equal(await foutCode(c.reactions.add({ channel: 'CANDER', timestamp: m.ts, name: 'fire' })), 'channel_not_found');

  const g = await c.reactions.get({ ...basis, full: true });
  assert.equal(g.ok, true);
  assert.equal(g.message.ts, m.ts);
  assert.equal(g.message.text, 'x');
  const vuur = g.message.reactions.find((r) => r.name === 'fire');
  assert.deepEqual(vuur, { name: 'fire', count: 1, users: ['UBOT'] });
  assert.ok(g.message.reactions.some((r) => r.name === 'kroketje'));
  assert.ok(g.message.reactions.some((r) => r.name === '+1::skin-tone-3'));

  assert.deepEqual(await c.reactions.remove({ ...basis, name: 'fire' }), { ok: true });
  assert.equal(await foutCode(c.reactions.remove({ ...basis, name: 'fire' })), 'no_reaction');
});

test('conversations.history volgt oldest/latest/inclusive/limit/cursor en geeft has_more en next_cursor', async () => {
  const { c, opslag } = maak();
  const tsen = [];
  for (let i = 0; i < 5; i++) tsen.push(`${1700000000 + i * 43200}.00000${i}`);   // over drie dagen
  for (const ts of tsen) opslag.zet({ ts, bron: 'slack', user: 'UA', text: `t${ts}` });
  const nieuwsteEerst = [...tsen].reverse();

  const alles = await c.conversations.history({ channel: 'CKANAAL' });
  assert.equal(alles.ok, true);
  assert.deepEqual(alles.messages.map((m) => m.ts), nieuwsteEerst);
  assert.equal(alles.has_more, false);
  assert.equal(alles.response_metadata.next_cursor, '');
  assert.equal(alles.messages[0].type, 'message');
  assert.equal(alles.messages[0].user, 'UA');

  const p1 = await c.conversations.history({ channel: 'CKANAAL', limit: 2 });
  assert.deepEqual(p1.messages.map((m) => m.ts), nieuwsteEerst.slice(0, 2));
  assert.equal(p1.has_more, true);
  const p2 = await c.conversations.history({ channel: 'CKANAAL', limit: 2, cursor: p1.response_metadata.next_cursor });
  assert.deepEqual(p2.messages.map((m) => m.ts), nieuwsteEerst.slice(2, 4));
  const p3 = await c.conversations.history({ channel: 'CKANAAL', limit: 2, cursor: p2.response_metadata.next_cursor });
  assert.deepEqual(p3.messages.map((m) => m.ts), nieuwsteEerst.slice(4));
  assert.equal(p3.has_more, false);
  assert.equal(p3.response_metadata.next_cursor, '');

  const excl = await c.conversations.history({ channel: 'CKANAAL', oldest: tsen[1], latest: tsen[3] });
  assert.deepEqual(excl.messages.map((m) => m.ts), [tsen[2]]);
  const incl = await c.conversations.history({ channel: 'CKANAAL', oldest: tsen[1], latest: tsen[3], inclusive: true });
  assert.deepEqual(incl.messages.map((m) => m.ts), [tsen[3], tsen[2], tsen[1]]);
  const een = await c.conversations.history({ channel: 'CKANAAL', latest: tsen[2], inclusive: true, limit: 1 });
  assert.deepEqual(een.messages.map((m) => m.ts), [tsen[2]]);

  assert.equal(await foutCode(c.conversations.history({ channel: 'CANDER' })), 'channel_not_found');
});

test('conversations.history laat antwoorden uit de lijst en toont reply_count', async () => {
  const { c } = maak();
  const h = await c.chat.postMessage({ channel: 'CKANAAL', text: 'hoofd' });
  await c.chat.postMessage({ channel: 'CKANAAL', text: 'antw', thread_ts: h.ts });
  const r = await c.conversations.history({ channel: 'CKANAAL' });
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0].reply_count, 1);
});

test('postEphemeral gaat naar het postvak; een niet-lid geeft user_not_in_channel', async () => {
  const { c, postvak, opslag } = maak();
  const r = await c.chat.postEphemeral({ channel: 'CKANAAL', user: 'UA', text: 'psst', blocks: [{ type: 'divider' }], thread_ts: '1.000000' });
  assert.equal(r.ok, true);
  assert.match(r.message_ts, /^\d{10}\.\d{6}$/);
  assert.deepEqual(postvak, [['UA', { text: 'psst', blocks: [{ type: 'divider' }], thread_ts: '1.000000' }]]);
  assert.equal(await foutCode(c.chat.postEphemeral({ channel: 'CKANAAL', user: 'UZ', text: 'x' })), 'user_not_in_channel');
  assert.equal(postvak.length, 1);
  assert.deepEqual(opslag.geschiedenis().berichten, []);
});

test('kick roept naKick aan; members bevat het lid daarna niet meer', async () => {
  const { c, kicks, opslag } = maak();
  assert.deepEqual((await c.conversations.members({ channel: 'CKANAAL' })).members, ['UA', 'UB']);
  assert.deepEqual(await c.conversations.kick({ channel: 'CKANAAL', user: 'UB' }), { ok: true });
  assert.deepEqual(kicks, ['UB']);
  const m = await c.conversations.members({ channel: 'CKANAAL' });
  assert.deepEqual(m.members, ['UA']);
  assert.equal(m.response_metadata.next_cursor, '');
  assert.equal(opslag.meta().geweerd, undefined);   // de client schrijft zelf niets in geweerd
  assert.equal(await foutCode(c.conversations.kick({ channel: 'CKANAAL', user: 'UB' })), 'not_in_channel');
  assert.equal(await foutCode(c.conversations.kick({ channel: 'CKANAAL', user: 'UBOT' })), 'cant_kick_self');
});

test('files.uploadV2 bewaart de buffer en geeft de vorm die index.js uitpakt (files[0].files[0].id)', async () => {
  const { c, opslag } = maak();
  const r = await c.files.uploadV2({ channel_id: 'CKANAAL', file: PNG, filename: 'plaatje.png', initial_comment: 'kijk' });
  assert.equal(r.ok, true);
  const f = r.files[0].files[0];
  assert.equal(r.files[0].ok, true);
  assert.equal(f.name, 'plaatje.png');
  assert.ok(f.id && f.permalink);
  assert.deepEqual(fs.readFileSync(opslag.bestandPad(f.id)), PNG);
  const lijst = opslag.geschiedenis().berichten;
  assert.equal(lijst.length, 1);
  assert.equal(lijst[0].text, 'kijk');
  assert.equal(lijst[0].bestanden[0].id, f.id);
  assert.equal(lijst[0].bestanden[0].mime, 'image/png');
  assert.ok(lijst[0].bot);

  const info = await c.files.info({ file: f.id });
  assert.equal(info.file.id, f.id);
  assert.equal(info.file.mimetype, 'image/png');
  assert.equal(info.file.size, PNG.length);
  assert.equal(info.file.url_private, `http://127.0.0.1:3002/app/intern/bestand/${f.id}?k=geheim`);
  assert.equal(info.file.url_private_download, info.file.url_private);
  assert.equal(await foutCode(c.files.info({ file: 'FONBEKEND' })), 'file_not_found');

  const draadHoofd = await c.chat.postMessage({ channel: 'CKANAAL', text: 'h' });
  await c.files.uploadV2({ channel_id: 'CKANAAL', file: PNG, filename: 'b.gif', thread_ts: draadHoofd.ts });
  assert.equal(opslag.haal(draadHoofd.ts).antwoorden.length, 1);

  assert.equal(await foutCode(c.files.uploadV2({ channel_id: 'CANDER', file: PNG, filename: 'x.png' })), 'channel_not_found');
  assert.equal(await foutCode(c.files.uploadV2({ channel_id: 'CKANAAL', file: Buffer.alloc(10 * 1024 * 1024 + 1), filename: 'x.png' })), 'file_too_large');
  assert.equal(await foutCode(c.files.uploadV2({ channel_id: 'CKANAAL', file: 'pad', filename: 'x.png' })), 'invalid_arguments');
});

test('views.open gooit expired_trigger_id; views.publish geeft ok', async () => {
  const { c } = maak();
  for (const m of ['open', 'push', 'update']) assert.equal(await foutCode(c.views[m]({ trigger_id: 'T', view: {} })), 'expired_trigger_id');
  const r = await c.views.publish({ user_id: 'UA', view: { type: 'home', blocks: [] } });
  assert.equal(r.ok, true);
  assert.ok(r.view.id);
});

test('onbekende methode gooit unknown_method, ook in een onbekende namespace, en logt één keer', async () => {
  const { c } = maak();
  const logs = [];
  const orig = console.warn;
  console.warn = (...a) => logs.push(a.join(' '));
  try {
    assert.equal(await foutCode(c.chat.scheduleMessage({})), 'unknown_method');
    assert.equal(await foutCode(c.chat.scheduleMessage({})), 'unknown_method');
    assert.equal(await foutCode(c.foo.bar()), 'unknown_method');
  } finally { console.warn = orig; }
  assert.deepEqual(logs, ['⚠️ Eigen client kent chat.scheduleMessage niet', '⚠️ Eigen client kent foo.bar niet']);
});

test('de client is veilig om te awaiten en te inspecteren', async () => {
  const { c } = maak();
  assert.equal(c.then, undefined);
  assert.equal(typeof c.chat.postMessage, 'function');
  assert.equal(c.chat.then, undefined);
  assert.equal(await c, c);
  const p = c.chat.postMessage({ channel: 'CANDER', text: 'x' });
  assert.ok(p instanceof Promise);
  await p.catch(() => {});
});

test('info, list, setTopic, pins.add, users.info, auth.test en emoji.list', async () => {
  const { c, opslag, emojiKluis } = maak();
  const info = await c.conversations.info({ channel: 'CKANAAL' });
  assert.equal(info.channel.id, 'CKANAAL');
  assert.equal(info.channel.name, 'genootschap');
  assert.equal(info.channel.topic.value, '');
  assert.equal(await foutCode(c.conversations.info({ channel: 'CANDER' })), 'channel_not_found');
  const lijst = await c.conversations.list({ types: 'private_channel' });
  assert.deepEqual(lijst.channels.map((k) => k.id), ['CKANAAL']);

  const t = await c.conversations.setTopic({ channel: 'CKANAAL', topic: 'frituur' });
  assert.equal(t.ok, true);
  assert.equal((await c.conversations.info({ channel: 'CKANAAL' })).channel.topic.value, 'frituur');
  assert.equal(opslag.meta().onderwerp, 'frituur');

  const m = await c.chat.postMessage({ channel: 'CKANAAL', text: 'bord' });
  assert.deepEqual(await c.pins.add({ channel: 'CKANAAL', timestamp: m.ts }), { ok: true });
  assert.equal(await foutCode(c.pins.add({ channel: 'CKANAAL', timestamp: m.ts })), 'already_pinned');
  assert.equal(await foutCode(c.pins.add({ channel: 'CKANAAL', timestamp: '1700000000.000000' })), 'message_not_found');
  assert.deepEqual(opslag.meta().pins, [m.ts]);

  const u = await c.users.info({ user: 'UA' });
  assert.deepEqual(u.user, {
    id: 'UA', name: 'Annie', real_name: 'Anna Test', profile: { real_name: 'Anna Test', display_name: 'Annie' },
  });
  assert.equal(await foutCode(c.users.info({ user: 'UZ' })), 'user_not_found');

  assert.deepEqual(await c.auth.test(), { ok: true, user_id: 'UBOT', bot_id: 'BBOT', response_metadata: { scopes: [] } });

  emojiKluis.zet('kroketje', PNG);
  emojiKluis.alias('krok', 'kroketje');
  const e = await c.emoji.list();
  assert.equal(e.ok, true);
  assert.equal(e.emoji.kroketje, 'http://127.0.0.1:3002/app/emoji/kroketje');
  assert.equal(e.emoji.krok, 'alias:kroketje');
});

test('reactions: thumbsup en +1 worden één reactie, zoals in de spiegel', async () => {
  const { c, opslag } = maak();
  const m = await c.chat.postMessage({ channel: 'CKANAAL', text: 'x' });
  const basis = { channel: 'CKANAAL', timestamp: m.ts };
  assert.deepEqual(await c.reactions.add({ ...basis, name: 'thumbsup' }), { ok: true });
  assert.equal(await foutCode(c.reactions.add({ ...basis, name: '+1' })), 'already_reacted');
  assert.deepEqual(opslag.haal(m.ts).reacties, [{ name: 'thumbsup', users: ['UBOT'] }]);
  assert.deepEqual(await c.reactions.remove({ ...basis, name: '+1' }), { ok: true });
  assert.deepEqual(opslag.haal(m.ts).reacties, []);
});

test('reply_broadcast wordt een thread_broadcast en staat ook in conversations.history', async () => {
  const { c, opslag } = maak();
  const hoofd = await c.chat.postMessage({ channel: 'CKANAAL', text: 'hoofd' });
  const breed = await c.chat.postMessage({ channel: 'CKANAAL', text: 'breed', thread_ts: hoofd.ts, reply_broadcast: true });
  await c.chat.postMessage({ channel: 'CKANAAL', text: 'stil', thread_ts: hoofd.ts });
  assert.equal(opslag.haal(breed.ts).subtype, 'thread_broadcast');
  const h = await c.conversations.history({ channel: 'CKANAAL' });
  assert.deepEqual(h.messages.map((x) => x.text), ['breed', 'hoofd']);
  assert.equal(h.messages[0].subtype, 'thread_broadcast');
  assert.equal(h.messages[0].thread_ts, hoofd.ts);
});

test('users.info van een lid zonder Slack: de naam uit appsleutels.json, ook na de uitnodiging (zoals index.js lid() bedraadt)', async () => {
  const appSessies = require('./appsessies');
  const { maakUitnodigingen } = require('./uitnodigingen');
  const uitnodigingen = maakUitnodigingen(appSessies.deel('uitnodigingen', {}));
  const leden = { UA: { naam: 'Anna Test', bijnaam: 'Annie' } };
  const { c } = maak({ lid: (id) => leden[id] || appSessies.lidZonderSlack(id) });
  appSessies.voegLidZonderSlackToe('UKGTEST0001', 'Bitterbal');
  const { geheim } = uitnodigingen.maak('UKGTEST0001', { naam: 'Bitterbal' });
  assert.equal(uitnodigingen.gebruik(geheim), true);
  const u = await c.users.info({ user: 'UKGTEST0001' });
  assert.deepEqual(u.user, {
    id: 'UKGTEST0001', name: 'Bitterbal', real_name: 'Bitterbal', profile: { real_name: 'Bitterbal', display_name: 'Bitterbal' },
  });
  assert.equal((await c.users.info({ user: 'UA' })).user.name, 'Annie');
  assert.equal(await foutCode(c.users.info({ user: 'UKGTEST0002' })), 'user_not_found');
});
