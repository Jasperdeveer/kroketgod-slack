// Tests voor de kanaalacties (wat een lid in de app met het kanaal doet), in beide standen. De opslag is een
// echte kanaalopslag; Slack (de user token van het lid) en de gebeurtenissen zijn nep. KROKET_STATE_DIR wijst
// naar een tijdelijke map VOORDAT de modules geladen worden.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-kanaalacties-'));
process.env.KROKET_STATE_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { maakKanaalOpslag } = require('./kanaalopslag');
const { maakKanaalActies } = require('./kanaalacties');

const K = 'CKANAAL';
const BOT = 'UBOT';
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(16)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const NEP_JPEG = Buffer.from('dit is gewoon tekst, al heet het foto.jpg');

function slackFout(code) {
  const e = new Error(`An API error occurred: ${code}`);
  e.code = 'slack_webapi_platform_error';
  e.data = { ok: false, error: code };
  return e;
}

// Slack via de user token van een lid: onthoudt elke aanroep in `log`; `fouten[methode]` laat hem gooien.
// Slack markeert een bericht dat een app namens een lid plaatst soms als botbericht; dat doet deze ook.
function nepSlack(log) {
  let n = 0;
  const fouten = {};
  const roep = (methode, args, antwoord) => {
    log.push([methode, args]);
    if (fouten[methode]) throw slackFout(fouten[methode]);
    return antwoord;
  };
  return {
    fouten,
    chat: {
      postMessage: async (a) => {
        const ts = `1765500000.${String(++n).padStart(6, '0')}`;
        return roep('chat.postMessage', a, {
          ok: true, channel: a.channel, ts,
          message: { type: 'message', subtype: 'bot_message', bot_id: 'BAPP', user: 'UA', text: a.text, ts, ...(a.thread_ts && { thread_ts: a.thread_ts }) },
        });
      },
      update: async (a) => roep('chat.update', a, { ok: true, channel: a.channel, ts: a.ts, text: a.text, message: { text: a.text } }),
      delete: async (a) => roep('chat.delete', a, { ok: true, channel: a.channel, ts: a.ts }),
    },
    reactions: {
      add: async (a) => roep('reactions.add', a, { ok: true }),
      remove: async (a) => roep('reactions.remove', a, { ok: true }),
    },
    files: {
      uploadV2: async (a) => roep('files.uploadV2', a, { ok: true, files: [{ ok: true, files: [{ id: 'FSLACK1', name: a.filename }] }] }),
    },
  };
}

let teller = 0;
function opzet({ stand = 'app', metToken = true, gebeurtenis, ...over } = {}) {
  teller += 1;
  const opslag = maakKanaalOpslag({ map: path.join(TMP, `k${teller}`), kanaalId: K });
  const log = []; // Slack-aanroepen en verwachtingen, in volgorde
  const gebeurtenissen = [];
  let klok = 1_765_400_000_000;
  const slack = nepSlack(log);
  const acties = maakKanaalActies({
    stand, opslag, kanaalId: K, botUserId: () => BOT,
    gebeurtenis: gebeurtenis ?? (async (naam, event) => { gebeurtenissen.push([naam, event]); }),
    slackAlsLid: () => (metToken ? slack : null),
    verwachting: { zet: (userId, tekst) => log.push(['verwachting', { userId, tekst }]) },
    emojiBestaat: (naam) => ['fire', '+1', 'thumbsup', 'kroketje', '+1::skin-tone-3'].includes(naam),
    nu: () => klok,
    ...over,
  });
  return { opslag, acties, gebeurtenissen, log, slack, tik: (ms) => { klok += ms; } };
}

const botBericht = (opslag, extra = {}) => opslag.zet({
  ts: opslag.nieuweTs(), bron: 'app', user: BOT, bot: { id: 'BKG', naam: 'Kroket God', icoon: null }, text: 'Het raidbord', ...extra,
}).ts;

test('stand app: plaats zet het bericht en stuurt message en app_mention tegelijk', async () => {
  // De message-handler hangt; komt app_mention toch, dan startten ze tegelijk en niet na elkaar.
  const gestart = [];
  const o = opzet({ gebeurtenis: (naam, event) => { gestart.push([naam, event]); return new Promise(() => {}); } });
  const tekst = `<@${BOT}> hallo &amp; welkom`;
  const r = await o.acties.plaats('UA', { tekst });
  assert.equal(r.ok, true);
  assert.match(r.ts, /^\d{10}\.\d{6}$/);
  const m = o.opslag.haal(r.ts);
  assert.equal(m.user, 'UA');
  assert.equal(m.bron, 'app');
  assert.equal(m.text, tekst);
  assert.equal(m.bot, null);

  assert.deepEqual(gestart.map(([naam]) => naam), ['message', 'app_mention']);
  const [[, event], [, mention]] = gestart;
  assert.deepEqual(Object.keys(event).sort(), ['channel', 'channel_type', 'client_msg_id', 'event_ts', 'text', 'ts', 'type', 'user']);
  assert.equal(event.type, 'message');
  assert.equal(event.channel, K);
  assert.equal(event.user, 'UA');
  assert.equal(event.text, tekst);
  assert.equal(event.ts, r.ts);
  assert.equal(event.event_ts, r.ts);
  assert.equal(event.channel_type, 'group');
  assert.match(event.client_msg_id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(mention, { ...event, type: 'app_mention' });

  // Zonder mention alleen message; in een draad met thread_ts naar het hoofdbericht.
  const hoofd = botBericht(o.opslag);
  gestart.length = 0;
  const antw = await o.acties.plaats('UB', { tekst: 'ik doe mee', draad: hoofd });
  assert.deepEqual(gestart.map(([naam]) => naam), ['message']);
  assert.equal(gestart[0][1].thread_ts, hoofd);
  assert.equal(o.opslag.haal(antw.ts).thread_ts, hoofd);
  assert.deepEqual(o.opslag.haal(hoofd).antwoorden, [antw.ts]);
  // Een antwoord op een antwoord gaat naar dezelfde draad.
  const nogEen = await o.acties.plaats('UB', { tekst: 'en nog eens', draad: antw.ts });
  assert.equal(o.opslag.haal(nogEen.ts).thread_ts, hoofd);
  assert.deepEqual(await o.acties.plaats('UB', { tekst: 'waar?', draad: '1700000000.000000' }), { ok: false, fout: 'niet_gevonden', status: 404 });
  assert.deepEqual(await o.acties.plaats('UB', { tekst: '   ' }), { ok: false, fout: 'leeg', status: 400 });
});

test('stand app: foto is file_share', async () => {
  const o = opzet();
  const r = await o.acties.foto('UA', { buf: PNG, mime: 'image/jpeg', naam: '../../kroket.jpg', tekst: `kijk <@${BOT}>` });
  assert.equal(r.ok, true);
  const m = o.opslag.haal(r.ts);
  assert.equal(m.subtype, 'file_share');
  assert.equal(m.user, 'UA');
  assert.equal(m.text, `kijk <@${BOT}>`);
  assert.equal(m.bestanden.length, 1);
  const [f] = m.bestanden;
  assert.equal(f.mime, 'image/png', 'het type komt uit de bytes, niet uit de opgegeven mime');
  assert.equal(f.bytes, PNG.length);
  assert.ok(!f.naam.includes('/'), 'geen pad in de bestandsnaam');
  assert.ok(fs.readFileSync(o.opslag.bestandPad(f.id)).equals(PNG));

  assert.deepEqual(o.gebeurtenissen.map(([naam]) => naam), ['message', 'app_mention']);
  const event = o.gebeurtenissen[0][1];
  assert.equal(event.subtype, 'file_share');
  assert.deepEqual(event.files, [{ id: f.id, name: f.naam, mimetype: 'image/png', size: PNG.length }]);

  for (const buf of [SVG, NEP_JPEG, Buffer.alloc(0)]) {
    assert.deepEqual(await o.acties.foto('UA', { buf, mime: 'image/jpeg', naam: 'x.jpg' }), { ok: false, fout: 'geen_beeld', status: 415 });
  }
  assert.deepEqual(await o.acties.foto('UA', { buf: Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]) }), { ok: false, fout: 'te_groot', status: 413 });
});

test('twee toestellen: dezelfde reactie tweemaal geeft één reactie', async () => {
  const o = opzet();
  const ts = botBericht(o.opslag);
  // Toestel 1 zegt thumbsup, toestel 2 tegelijk +1: hetzelfde teken, dus één reactie.
  assert.deepEqual(await o.acties.reageer('UA', ts, 'thumbsup', true), { ok: true });
  assert.deepEqual(await o.acties.reageer('UA', ts, ':+1:', true), { ok: true, al: 'already_reacted' });
  assert.deepEqual(o.opslag.haal(ts).reacties, [{ name: 'thumbsup', users: ['UA'] }]);
  // Eén gebeurtenis: de tweede veranderde niets.
  assert.equal(o.gebeurtenissen.length, 1);
  const [naam, event] = o.gebeurtenissen[0];
  assert.equal(naam, 'reaction_added');
  assert.deepEqual({ ...event, event_ts: undefined }, {
    type: 'reaction_added', user: 'UA', reaction: 'thumbsup', item: { type: 'message', channel: K, ts }, item_user: BOT, event_ts: undefined,
  });
  assert.match(event.event_ts, /^\d{10}\.\d{6}$/);

  // Een tweede lid telt erbij onder dezelfde naam; weghalen werkt één keer.
  assert.deepEqual(await o.acties.reageer('UB', ts, '+1', true), { ok: true });
  assert.deepEqual(o.opslag.haal(ts).reacties, [{ name: 'thumbsup', users: ['UA', 'UB'] }]);
  assert.deepEqual(await o.acties.reageer('UA', ts, '+1', false), { ok: true });
  assert.deepEqual(await o.acties.reageer('UA', ts, 'thumbsup', false), { ok: true, al: 'no_reaction' });
  assert.equal(o.gebeurtenissen.at(-1)[0], 'reaction_removed');
  assert.equal(o.gebeurtenissen.at(-1)[1].reaction, 'thumbsup');
  assert.equal(o.gebeurtenissen.length, 3);

  // Een onbekende of kapotte naam, en een onbekend bericht.
  assert.deepEqual(await o.acties.reageer('UA', ts, 'bestaat_echt_niet', true), { ok: false, fout: 'ongeldige_naam', status: 400 });
  assert.deepEqual(await o.acties.reageer('UA', ts, '<script>', true), { ok: false, fout: 'ongeldige_naam', status: 400 });
  assert.deepEqual(await o.acties.reageer('UA', '1700000000.000000', 'fire', true), { ok: false, fout: 'niet_gevonden', status: 404 });

  // In stand slack: Slack zegt already_reacted (het andere toestel was eerst), en dat telt als gelukt.
  const s = opzet({ stand: 'slack' });
  s.opslag.zet({ ts: '1765400000.000100', bron: 'slack', user: 'UB', text: 'Kroket?' });
  assert.deepEqual(await s.acties.reageer('UA', '1765400000.000100', 'fire', true), { ok: true });
  s.slack.fouten['reactions.add'] = 'already_reacted';
  assert.deepEqual(await s.acties.reageer('UA', '1765400000.000100', 'fire', true), { ok: true, al: 'already_reacted' });
  assert.deepEqual(s.opslag.haal('1765400000.000100').reacties, [{ name: 'fire', users: ['UA'] }]);
  s.slack.fouten['reactions.remove'] = 'no_reaction';
  assert.deepEqual(await s.acties.reageer('UA', '1765400000.000100', 'kroketje', false), { ok: true, al: 'no_reaction' });
  assert.deepEqual(s.gebeurtenissen, [], 'in stand slack stuurt Slack de gebeurtenis');
});

test('stand slack: plaats gebruikt de user token en zet verwachting; zonder token geen_slack', async () => {
  const o = opzet({ stand: 'slack' });
  const tekst = 'Kroket &amp; friet voor <@UB>';
  const r = await o.acties.plaats('UA', { tekst });
  assert.equal(r.ok, true);
  assert.equal(r.ts, '1765500000.000001');
  // Eerst de verwachting, dan Slack.
  assert.deepEqual(o.log, [
    ['verwachting', { userId: 'UA', tekst }],
    ['chat.postMessage', { channel: K, text: tekst }],
  ]);
  // Het antwoord staat meteen in de opslag, als ledenbericht: Slacks botmarkering gaat er niet in mee.
  const m = o.opslag.haal(r.ts);
  assert.equal(m.bron, 'slack');
  assert.equal(m.user, 'UA');
  assert.equal(m.text, tekst);
  assert.equal(m.bot, null);
  assert.equal(m.subtype, null);
  assert.deepEqual(o.gebeurtenissen, [], 'Slack stuurt de gebeurtenis zelf');

  // In een Slack-draad: thread_ts naar Slack.
  const hoofd = r.ts;
  await o.acties.plaats('UA', { tekst: 'in de draad', draad: hoofd });
  assert.deepEqual(o.log.at(-1), ['chat.postMessage', { channel: K, text: 'in de draad', thread_ts: hoofd }]);

  // Bewerken en weghalen van een eigen bericht gaan ook via Slack.
  assert.deepEqual(await o.acties.bewerk('UA', hoofd, 'Kroket &amp; frikandel'), { ok: true });
  assert.deepEqual(o.log.at(-1), ['chat.update', { channel: K, ts: hoofd, text: 'Kroket &amp; frikandel' }]);
  assert.equal(o.opslag.haal(hoofd).text, 'Kroket &amp; frikandel');
  assert.ok(o.opslag.haal(hoofd).bewerkt);
  const los = (await o.acties.plaats('UA', { tekst: 'weg ermee' })).ts;
  assert.deepEqual(await o.acties.verwijder('UA', los), { ok: true });
  assert.deepEqual(o.log.at(-1), ['chat.delete', { channel: K, ts: los }]);
  assert.equal(o.opslag.haal(los), null);

  // Een foto gaat via files.uploadV2; de bytes komen onder Slacks id in de opslag (de gebeurtenis brengt het bericht).
  assert.deepEqual(await o.acties.foto('UA', { buf: PNG, naam: 'kroket.png', tekst: 'kijk' }), { ok: true });
  const [, upload] = o.log.at(-1);
  assert.equal(upload.channel_id, K);
  assert.equal(upload.initial_comment, 'kijk');
  assert.ok(upload.file.equals(PNG));
  assert.ok(fs.readFileSync(o.opslag.bestandPad('FSLACK1')).equals(PNG));

  // Een Slack-fout over de token: opnieuw koppelen. Een andere fout: 502, en niets in de opslag.
  o.slack.fouten['chat.postMessage'] = 'token_revoked';
  assert.deepEqual(await o.acties.plaats('UA', { tekst: 'hallo?' }), { ok: false, fout: 'geen_slack', status: 409 });
  o.slack.fouten['chat.postMessage'] = 'internal_error';
  const fouten = [];
  const echteWarn = console.warn;
  console.warn = (...a) => fouten.push(a.join(' '));
  try {
    assert.deepEqual(await o.acties.plaats('UA', { tekst: 'hallo?' }), { ok: false, fout: 'slack', status: 502 });
  } finally { console.warn = echteWarn; }
  assert.equal(fouten.length, 1);

  // Zonder token: niet naar Slack, geen verwachting.
  const z = opzet({ stand: 'slack', metToken: false });
  const ts = '1765400000.000100';
  z.opslag.zet({ ts, bron: 'slack', user: 'UA', text: 'Kroket?' });
  assert.deepEqual(await z.acties.plaats('UA', { tekst: 'hallo' }), { ok: false, fout: 'geen_slack', status: 409 });
  assert.deepEqual(await z.acties.bewerk('UA', ts, 'hallo'), { ok: false, fout: 'geen_slack', status: 409 });
  assert.deepEqual(await z.acties.verwijder('UA', ts), { ok: false, fout: 'geen_slack', status: 409 });
  assert.deepEqual(await z.acties.reageer('UA', ts, 'fire', true), { ok: false, fout: 'geen_slack', status: 409 });
  assert.deepEqual(await z.acties.foto('UA', { buf: PNG }), { ok: false, fout: 'geen_slack', status: 409 });
  assert.deepEqual(z.log, []);
});

test('stand slack: een token zonder de scope (missing_scope) geeft opnieuw_koppelen, geen geen_slack', async () => {
  // Een gekoppeld lid van vóór files:write: zijn token werkt, maar een foto mag hij er niet mee plaatsen.
  const o = opzet({ stand: 'slack' });
  o.slack.fouten['files.uploadV2'] = 'missing_scope';
  assert.deepEqual(await o.acties.foto('UA', { buf: PNG, tekst: 'kijk' }), { ok: false, fout: 'opnieuw_koppelen', status: 409 });
  o.slack.fouten['chat.postMessage'] = 'missing_scope';
  assert.deepEqual(await o.acties.plaats('UA', { tekst: 'hallo' }), { ok: false, fout: 'opnieuw_koppelen', status: 409 });
  // Ingetrokken of ongeldig: wel geen_slack, zoals zonder token.
  for (const code of ['token_revoked', 'invalid_auth', 'not_authed', 'account_inactive']) {
    o.slack.fouten['files.uploadV2'] = code;
    assert.deepEqual(await o.acties.foto('UA', { buf: PNG }), { ok: false, fout: 'geen_slack', status: 409 }, code);
  }
  assert.equal(o.opslag.geschiedenis().berichten.length, 0, 'niets in de opslag');
});

test('stand slack: reactie op een app-only bericht gaat lokaal en geeft reaction_added', async () => {
  // Ook zonder Slack-koppeling: het bericht bestaat alleen in de app.
  for (const metToken of [true, false]) {
    const o = opzet({ stand: 'slack', metToken });
    const ts = botBericht(o.opslag);
    assert.deepEqual(await o.acties.reageer('UA', ts, 'fire', true), { ok: true });
    assert.deepEqual(o.opslag.haal(ts).reacties, [{ name: 'fire', users: ['UA'] }]);
    assert.equal(o.log.length, 0, 'niets naar Slack');
    assert.equal(o.gebeurtenissen.length, 1);
    const [naam, event] = o.gebeurtenissen[0];
    assert.equal(naam, 'reaction_added');
    assert.equal(event.user, 'UA');
    assert.equal(event.reaction, 'fire');
    assert.deepEqual(event.item, { type: 'message', channel: K, ts });
    assert.equal(event.item_user, BOT);

    // Een antwoord in die draad ook: lokaal, met de message-gebeurtenis.
    const r = await o.acties.plaats('UA', { tekst: 'ik val aan', draad: ts });
    assert.equal(o.opslag.haal(r.ts).bron, 'app');
    assert.equal(o.opslag.haal(r.ts).thread_ts, ts);
    assert.equal(o.gebeurtenissen.at(-1)[0], 'message');
    assert.equal(o.gebeurtenissen.at(-1)[1].thread_ts, ts);
    assert.equal(o.log.length, 0);
  }
});

test('4.001 tekens geeft te_lang; 21e bericht binnen een minuut geeft te_vaak; 11e foto binnen een uur geeft te_vaak', async () => {
  const o = opzet();
  assert.deepEqual(await o.acties.plaats('UA', { tekst: 'x'.repeat(4001) }), { ok: false, fout: 'te_lang', status: 413 });
  assert.equal((await o.acties.plaats('UA', { tekst: 'x'.repeat(4000) })).ok, true);
  // Tekens, geen UTF-16-eenheden: 4.000 emoji mogen.
  assert.equal((await o.acties.plaats('UA', { tekst: '🥟'.repeat(4000) })).ok, true);
  assert.deepEqual(await o.acties.foto('UA', { buf: PNG, tekst: 'x'.repeat(4001) }), { ok: false, fout: 'te_lang', status: 413 });
  const eigen = (await o.acties.plaats('UB', { tekst: 'kort' })).ts;
  assert.deepEqual(await o.acties.bewerk('UB', eigen, 'x'.repeat(4001)), { ok: false, fout: 'te_lang', status: 413 });

  // UA plaatste er al 2; nog 18 mogen, de 21e niet. Een ander lid heeft zijn eigen teller.
  for (let i = 0; i < 18; i++) assert.equal((await o.acties.plaats('UA', { tekst: `nr ${i}` })).ok, true, String(i));
  assert.deepEqual(await o.acties.plaats('UA', { tekst: 'te veel' }), { ok: false, fout: 'te_vaak', status: 429 });
  assert.equal((await o.acties.plaats('UC', { tekst: 'ik wel' })).ok, true);
  o.tik(60_001);
  assert.equal((await o.acties.plaats('UA', { tekst: 'weer mogen' })).ok, true);

  for (let i = 0; i < 10; i++) assert.equal((await o.acties.foto('UA', { buf: PNG })).ok, true, String(i));
  assert.deepEqual(await o.acties.foto('UA', { buf: PNG }), { ok: false, fout: 'te_vaak', status: 429 });
  o.tik(59 * 60_000);
  assert.deepEqual(await o.acties.foto('UA', { buf: PNG }), { ok: false, fout: 'te_vaak', status: 429 });
  o.tik(60_001);
  assert.equal((await o.acties.foto('UA', { buf: PNG })).ok, true);
});

test('bewerken van andermans bericht geeft niet_van_u', async () => {
  const o = opzet();
  const ts = (await o.acties.plaats('UA', { tekst: 'Mijn kroket' })).ts;
  assert.deepEqual(await o.acties.bewerk('UB', ts, 'Gestolen kroket'), { ok: false, fout: 'niet_van_u', status: 403 });
  assert.deepEqual(await o.acties.verwijder('UB', ts), { ok: false, fout: 'niet_van_u', status: 403 });
  assert.equal(o.opslag.haal(ts).text, 'Mijn kroket');
  const bord = botBericht(o.opslag);
  assert.deepEqual(await o.acties.bewerk('UA', bord, 'Ik win'), { ok: false, fout: 'niet_van_u', status: 403 });
  assert.deepEqual(await o.acties.verwijder('UA', bord), { ok: false, fout: 'niet_van_u', status: 403 });

  assert.deepEqual(await o.acties.bewerk('UA', ts, 'Mijn betere kroket'), { ok: true });
  assert.equal(o.opslag.haal(ts).text, 'Mijn betere kroket');
  assert.match(o.opslag.haal(ts).bewerkt, /^\d{10}\.\d{6}$/);
  assert.deepEqual(await o.acties.verwijder('UA', ts), { ok: true });
  assert.equal(o.opslag.haal(ts), null);
  assert.deepEqual(await o.acties.bewerk('UA', ts, 'nog eens'), { ok: false, fout: 'niet_gevonden', status: 404 });
  assert.deepEqual(await o.acties.verwijder('UA', 'geen-ts'), { ok: false, fout: 'niet_gevonden', status: 404 });
});
