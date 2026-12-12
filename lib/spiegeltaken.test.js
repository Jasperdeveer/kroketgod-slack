// Tests voor de spiegeltaken (stand 'slack'): herstel, import, de dagelijkse sync en de geweerden. Een echte
// WebClient praat met de nep-Slack van lib/nepslackserver.js, de opslag is een echte kanaalopslag. De tijd is nep:
// `slaap` schuift de nep-klok op, dus geen test wacht echt een minuut.
// KROKET_STATE_DIR wijst naar een tijdelijke map VOORDAT de modules geladen worden.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-spiegeltaken-'));
process.env.KROKET_STATE_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { WebClient, LogLevel } = require('@slack/web-api');
const { maakKanaalOpslag, vergelijkTs } = require('./kanaalopslag');
const { maakEmojiKluis } = require('./emojikluis');
const { startNepSlack, metHttp } = require('./nepslackserver');
const { maakSpiegelTaken, maakDownload, openGat, NIET_BEWAARD } = require('./spiegeltaken');

const K = 'CKANAAL';
const BOT = 'xoxb-nep-bot';
const BASIS = 1765400000;                       // de laatste Slack-ts vóór het gat
const NU_MS = (BASIS + 2 * 86400 + 3600) * 1000; // twee dagen later
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const BLOKKEN = [{ type: 'section', text: { type: 'mrkdwn', text: '*Bami* spreekt' } }];
const MINUUT = 60_000;

const ts = (sec, us = 100) => `${sec}.${String(us).padStart(6, '0')}`;
const oplopend = (a, b) => vergelijkTs(a.ts, b.ts);

// Een nep-kanaal in de nep-Slack: history (oldest exclusief, nieuwste eerst) en replies (de kop eerst), met een
// cursor per `pagina` berichten. Koppen krijgen reply_count en latest_reply uit hun antwoorden. `tijden` houdt de
// nep-tijd van elke history-aanroep bij. Met `scopes` stuurt Slack x-oauth-scopes mee.
function nepKanaal(o, berichten, { pagina = 2, scopes } = {}) {
  const tijden = [];
  const vorm = (a) => (scopes ? metHttp(a, { headers: { 'x-oauth-scopes': scopes.join(',') } }) : a);
  const antwoordenVan = (kop) => berichten.filter((m) => m.thread_ts === kop && m.ts !== kop).sort(oplopend);
  const kopVorm = (m) => {
    const a = antwoordenVan(m.ts);
    return a.length ? { ...m, thread_ts: m.ts, reply_count: a.length, latest_reply: a.at(-1).ts } : m;
  };
  const na = (oldest) => (m) => !oldest || vergelijkTs(m.ts, oldest) > 0;
  const blad = (lijst, args) => {
    const start = args.cursor ? Number(String(args.cursor).slice(1)) : 0;
    const verder = start + pagina < lijst.length;
    return vorm({
      ok: true, messages: lijst.slice(start, start + pagina), has_more: verder,
      response_metadata: { next_cursor: verder ? `c${start + pagina}` : '' },
    });
  };
  const history = (args) => {
    tijden.push(o.klok.ms);
    const koppen = berichten.filter((m) => !m.thread_ts || m.thread_ts === m.ts).filter(na(args.oldest));
    return blad(koppen.sort((a, b) => oplopend(b, a)).map(kopVorm), args);
  };
  const replies = (args) => {
    const kop = berichten.find((m) => m.ts === args.ts);
    return blad([kopVorm(kop), ...antwoordenVan(args.ts).filter(na(args.oldest))], args);
  };
  o.nep.zet('conversations.history', history);
  o.nep.zet('conversations.replies', replies);
  return { tijden, history, replies };
}

const tsVan = (ms) => `${Math.floor(ms / 1000)}.000000`;
const ZEVEN_DAGEN_TERUG = tsVan(NU_MS - 7 * 86400_000);

// Alle berichten in de opslag (koppen en antwoorden), op ts.
function alles(opslag) {
  const uit = [];
  let cursor;
  do {
    const g = opslag.geschiedenis({ limit: 999, cursor });
    for (const m of g.berichten) uit.push(...opslag.draad(m.ts));
    cursor = g.volgende;
  } while (cursor);
  return uit.sort(oplopend);
}

// Elke history-aanroep minstens een minuut na de vorige.
function eenPerMinuut(tijden) {
  return tijden.every((t, i) => i === 0 || t - tijden[i - 1] >= MINUUT);
}

let teller = 0;
async function opzet(t, extra = {}) {
  teller += 1;
  const map = path.join(TMP, `k${teller}`);
  const opslag = maakKanaalOpslag({ map, kanaalId: K });
  const emojiKluis = maakEmojiKluis({ map: path.join(map, 'emoji') });
  const nep = await startNepSlack();
  t.after(() => nep.stop());
  const klok = { ms: NU_MS };
  // foutBijDownload(url): een fout om te gooien in plaats van de PNG (null: gewoon de PNG).
  const o = { map, opslag, emojiKluis, nep, klok, slapen: [], logs: [], audits: [], downloads: [], foutBijDownload: () => null };
  // rejectRateLimitedCalls: de WebClient wacht dan niet zelf op een 429, maar geeft retryAfter aan de spiegeltaken.
  o.client = new WebClient(BOT, { slackApiUrl: nep.url, retryConfig: { retries: 0 }, rejectRateLimitedCalls: true, logLevel: LogLevel.ERROR });
  o.maak = (meer = {}) => maakSpiegelTaken({
    client: o.client, opslag, kanaalId: K, emojiKluis,
    rij: (fn) => fn(),
    download: async (url, opties = {}) => {
      o.downloads.push({ url, ...opties });
      const fout = o.foutBijDownload(url);
      if (fout) throw fout;
      return PNG;
    },
    nu: () => klok.ms,
    slaap: async (ms) => { o.slapen.push(ms); klok.ms += ms; },
    log: (regel) => o.logs.push(regel),
    audit: (regel) => o.audits.push(regel),
    ...extra, ...meer,
  });
  o.taken = o.maak();
  return o;
}

// ── Herstel ──────────────────────────────────────────────────────────────────

test('herstel vult een gat van 2 dagen, inclusief een draad die in het gat bewoog', async (t) => {
  const o = await opzet(t);
  const T0 = ts(BASIS);
  o.opslag.zet({ ts: T0, bron: 'slack', user: 'UA', text: 'Vlak voor het gat' });
  const vanaf = o.opslag.hoogsteSlackTs();

  const G1 = ts(BASIS + 3600);
  const G2 = ts(BASIS + 7200);
  const R1 = ts(BASIS + 7300);
  const R2 = ts(BASIS + 86400 + 100);
  const G3 = ts(BASIS + 86400 + 500);
  const G4 = ts(BASIS + 2 * 86400 - 600);
  const JOIN = ts(BASIS + 2 * 86400 - 300);
  // G3 kende de live spiegel al, mét persona en blokken (het schrijfpunt); history geeft hem kaal terug.
  o.opslag.zet({ ts: G3, bron: 'slack', user: 'UBOT', text: 'Bami spreekt', blocks: BLOKKEN, bot: { id: 'BKG', naam: 'Bami', icoon: 'https://beeld.voorbeeld.nl/bami.png' } });
  const { tijden } = nepKanaal(o, [
    { type: 'message', ts: T0, user: 'UA', text: 'Vlak voor het gat' },
    { type: 'message', ts: G1, user: 'UA', text: 'Is daar iemand?' },
    { type: 'message', ts: G2, user: 'UB', text: 'Een draad over bitterballen', thread_ts: G2 },
    { type: 'message', ts: R1, user: 'UC', text: 'Met mosterd', thread_ts: G2 },
    { type: 'message', ts: R2, user: 'UA', text: 'Zonder!', thread_ts: G2 },
    { type: 'message', ts: G3, subtype: 'bot_message', bot_id: 'BKG', user: 'UBOT', text: 'Bami spreekt' },
    { type: 'message', ts: G4, user: 'UB', text: 'Goedemorgen', reactions: [{ name: '+1', count: 1, users: ['UA'] }] },
    { type: 'message', ts: JOIN, subtype: 'channel_join', user: 'UD', text: '<@UD> is erbij gekomen' },
  ]);

  const uit = await o.taken.herstel({ vanaf });

  assert.deepEqual(uit, { berichten: 5, draden: 1 });
  assert.deepEqual(alles(o.opslag).map((m) => m.ts), [T0, G1, G2, R1, R2, G3, G4]);
  assert.deepEqual(o.opslag.draad(G2).map((m) => m.text), ['Een draad over bitterballen', 'Met mosterd', 'Zonder!']);
  assert.equal(o.opslag.haal(G1).bron, 'slack');
  assert.deepEqual(o.opslag.haal(G4).reacties, [{ name: '+1', users: ['UA'] }]);
  assert.equal(o.opslag.haal(JOIN), null, 'een channel_join hoort niet in het gesprek');
  // Niets van wat de spiegel al wist, ging verloren.
  const g3 = o.opslag.haal(G3);
  assert.equal(g3.bot.naam, 'Bami');
  assert.equal(g3.bot.icoon, 'https://beeld.voorbeeld.nl/bami.png');
  assert.deepEqual(g3.blocks, BLOKKEN);
  // Koppen van 7 dagen terug (een gat van 2 dagen is korter), gepagineerd; de draad alleen vanaf `vanaf`.
  const history = o.nep.aanroepen.filter((a) => a.methode === 'conversations.history');
  assert.ok(history.length >= 3 && history.every((a) => a.args.oldest === ZEVEN_DAGEN_TERUG && a.args.channel === K));
  assert.ok(eenPerMinuut(tijden), `history hoogstens één keer per minuut (${tijden.map((x) => x - NU_MS)})`);
  assert.deepEqual(o.nep.aanroepen.filter((a) => a.methode === 'conversations.replies').map((a) => [a.args.ts, a.args.oldest, a.args.cursor]),
    [[G2, vanaf, undefined], [G2, vanaf, 'c2']], 'de draad, ook gepagineerd');
  assert.ok(o.nep.aanroepen.every((a) => a.token === BOT));
  assert.deepEqual(o.logs, ['Spiegel: herstel bracht 5 gemiste berichten binnen.']);

  // Een tweede ronde over hetzelfde gat: niets nieuws, en de draad die de opslag al helemaal kent, niet opnieuw.
  const replies = o.nep.tel('conversations.replies');
  assert.deepEqual(await o.taken.herstel({ vanaf }), { berichten: 0, draden: 0 });
  assert.equal(o.nep.tel('conversations.replies'), replies);
  assert.equal(alles(o.opslag).length, 7);
});

test('herstel zonder vanaf en zonder open gat neemt de laatste 3 uur', async (t) => {
  const o = await opzet(t);
  nepKanaal(o, []);
  await o.taken.herstel();
  assert.equal(o.nep.aanroepen[0].args.oldest, `${NU_MS / 1000 - 3 * 3600}.000000`);
});

test('een open gat blijft in meta.herstelOpen tot een ronde zonder fout klaar is, ook over een herstart', async (t) => {
  const o = await opzet(t);
  const T0 = ts(BASIS);
  o.opslag.zet({ ts: T0, bron: 'slack', user: 'UA', text: 'Vlak voor het gat' });
  assert.equal(openGat(o.opslag), T0);
  assert.equal(o.opslag.meta().herstelOpen, T0);
  const gat = Array.from({ length: 5 }, (_, i) => ({ type: 'message', ts: ts(BASIS + (i + 1) * 3600), user: 'UB', text: `In het gat ${i}` }));
  const kanaal = nepKanaal(o, [{ type: 'message', ts: T0, user: 'UA', text: 'Vlak voor het gat' }, ...gat]);
  let n = 0;
  o.nep.zet('conversations.history', (a) => (++n === 2 ? { ok: false, error: 'internal_error' } : kanaal.history(a)));

  // De tweede bladzijde faalt: twee van de vijf binnen, het gat blijft open.
  assert.deepEqual(await o.taken.herstel(), { berichten: 2, draden: 0 });
  assert.equal(o.opslag.meta().herstelOpen, T0);
  assert.deepEqual(o.logs, ['Spiegel: herstel gestopt (internal_error).']);

  // Een herstart: de opslag opnieuw van schijf, het gat blijft het vroegste begin, en de nieuwe ronde vult de rest.
  const opslag = maakKanaalOpslag({ map: o.map, kanaalId: K });
  assert.equal(openGat(opslag), T0);
  const taken = o.maak({ opslag });
  assert.deepEqual(await taken.herstel(), { berichten: 3, draden: 0 });
  assert.equal(opslag.meta().herstelOpen, null);
  assert.deepEqual(alles(opslag).map((m) => m.text), ['Vlak voor het gat', ...gat.map((m) => m.text)]);

  // Dicht is dicht: de volgende tik neemt weer de laatste 3 uur (gerekend vanaf de start van de tik).
  const tik = o.klok.ms;
  await taken.herstel();
  assert.equal(o.nep.aanroepen.at(-1).args.oldest, tsVan(tik - 3 * 3600_000));
  assert.equal(openGat(opslag), gat.at(-1).ts, 'zonder open gat begint het volgende gat bij de laatste Slack-ts');
});

test('een antwoord in het gat onder een kop die 2 dagen ouder is dan vanaf, komt binnen', async (t) => {
  const o = await opzet(t);
  const vanaf = ts(BASIS);
  const KOP = ts(BASIS - 2 * 86400);       // een raidbord van twee dagen voor het gat
  const R0 = ts(BASIS - 2 * 86400 + 60);   // al gespiegeld
  const R1 = ts(BASIS + 3600);             // in het gat
  const OUD = ts(BASIS - 3 * 86400);       // een draad die niet bewoog
  const OR = ts(BASIS - 3 * 86400 + 60);
  o.opslag.zet({ ts: KOP, bron: 'slack', user: 'UBOT', text: 'Het raidbord' });
  o.opslag.zet({ ts: R0, bron: 'slack', user: 'UA', text: 'Klap!', thread_ts: KOP });
  o.opslag.zet({ ts: OUD, bron: 'slack', user: 'UB', text: 'Oude draad' });
  o.opslag.zet({ ts: OR, bron: 'slack', user: 'UC', text: 'Oud antwoord', thread_ts: OUD });
  const berichten = [
    { type: 'message', ts: OUD, user: 'UB', text: 'Oude draad', thread_ts: OUD },
    { type: 'message', ts: OR, user: 'UC', text: 'Oud antwoord', thread_ts: OUD },
    { type: 'message', ts: KOP, user: 'UBOT', text: 'Het raidbord', thread_ts: KOP },
    { type: 'message', ts: R0, user: 'UA', text: 'Klap!', thread_ts: KOP },
    { type: 'message', ts: R1, user: 'UB', text: 'Nog een klap, tijdens de uitval', thread_ts: KOP },
  ];
  nepKanaal(o, berichten);

  assert.deepEqual(await o.taken.herstel({ vanaf }), { berichten: 1, draden: 1 });
  assert.deepEqual(o.opslag.draad(KOP).map((m) => m.ts), [KOP, R0, R1]);
  const replies = () => o.nep.aanroepen.filter((a) => a.methode === 'conversations.replies').map((a) => [a.args.ts, a.args.oldest]);
  assert.deepEqual(replies(), [[KOP, vanaf]], 'alleen de draad die na vanaf bewoog');

  // De tik van 10 minuten: een draad in de laatste 3 uur die bewoog, met replies vanaf 3 uur geleden.
  const H = ts(NU_MS / 1000 - 3600);
  berichten.push({ type: 'message', ts: H, user: 'UA', text: 'Net', thread_ts: H }, { type: 'message', ts: ts(NU_MS / 1000 - 1800), user: 'UB', text: 'Ja', thread_ts: H });
  const tik = o.klok.ms;
  await o.taken.herstel();
  assert.deepEqual(replies().slice(1), [[H, tsVan(tik - 3 * 3600_000)]]);
  assert.equal(o.opslag.draad(H).length, 2);
});

test('tikken over ongewijzigde berichten schrijven niets, en een lid-bericht uit de app blijft een lid-bericht', async (t) => {
  const o = await opzet(t);
  const s = NU_MS / 1000;
  const T1 = ts(s - 600);
  const T2 = ts(s - 500);
  const T3 = ts(s - 400);
  const R3 = ts(s - 300);
  // De middleware haalde de botmarkering weg van T1 (de app plaatste het namens UA): bot null.
  o.opslag.zet({ ts: T1, bron: 'slack', user: 'UA', text: 'Hallo uit de app', bot: null });
  o.opslag.zet({ ts: T2, bron: 'slack', user: 'UB', text: 'Gewoon', reacties: [{ name: 'fire', users: ['UA'] }] });
  o.opslag.zet({ ts: T3, bron: 'slack', user: 'UC', text: 'Een draad' });
  o.opslag.zet({ ts: R3, bron: 'slack', user: 'UA', text: 'Erin', thread_ts: T3 });
  nepKanaal(o, [
    { type: 'message', ts: T1, user: 'UA', text: 'Hallo uit de app', bot_id: 'BAPP', bot_profile: { name: 'Tempel' }, subtype: 'bot_message' },
    { type: 'message', ts: T2, user: 'UB', text: 'Gewoon', reactions: [{ name: 'fire', count: 1, users: ['UA'] }] },
    { type: 'message', ts: T3, user: 'UC', text: 'Een draad', thread_ts: T3 },
    { type: 'message', ts: R3, user: 'UA', text: 'Erin', thread_ts: T3 },
  ], { pagina: 10 });
  const volg = o.opslag.volg();
  let meldingen = 0;
  o.opslag.op('wijziging', () => { meldingen += 1; });

  for (let i = 0; i < 3; i++) assert.deepEqual(await o.taken.herstel(), { berichten: 0, draden: 0 });

  assert.equal(o.opslag.volg(), volg, 'geen volg-stap');
  assert.equal(meldingen, 0, 'geen melding');
  assert.equal(o.nep.tel('conversations.replies'), 0, 'de draad is al helemaal bekend');
  const m = o.opslag.haal(T1);
  assert.equal(m.bot, null);
  assert.equal(m.subtype, null);
});

test('herstel en import doen samen hoogstens één history-aanroep per minuut', async (t) => {
  const o = await opzet(t);
  const berichten = Array.from({ length: 7 }, (_, i) => ({ type: 'message', ts: ts(BASIS + i * 7200), user: 'UA', text: `Bericht ${i}` }));
  const { tijden } = nepKanaal(o, berichten);

  const [herstel, imp] = await Promise.all([o.taken.herstel({ vanaf: ts(BASIS + 3 * 7200 - 1) }), o.taken.importeer()]);

  assert.ok(herstel.berichten <= 7);
  assert.deepEqual(imp, { cursor: null, klaar: true, berichten: 7 });
  assert.deepEqual(o.opslag.meta().import, imp);
  assert.deepEqual(alles(o.opslag).map((m) => m.text), berichten.map((m) => m.text));
  assert.equal(tijden.length, 8, 'herstel 4 bladzijden (7 dagen terug), import 4');
  assert.ok(eenPerMinuut(tijden), `hoogstens één history per minuut (${tijden.map((x) => x - NU_MS)})`);
  assert.ok(o.slapen.every((ms) => ms > 0 && ms <= MINUUT));
});

test('ratelimited met retryAfter 2 wacht en gaat door', async (t) => {
  const o = await opzet(t);
  const G1 = ts(BASIS + 60);
  let eerste = true;
  o.nep.zet('conversations.history', () => {
    if (eerste) { eerste = false; return metHttp({ ok: false, error: 'ratelimited' }, { status: 429, headers: { 'Retry-After': '2' } }); }
    return { ok: true, messages: [{ type: 'message', ts: G1, user: 'UA', text: 'Na de file' }], response_metadata: { next_cursor: '' } };
  });

  const uit = await o.taken.herstel({ vanaf: ts(BASIS) });

  assert.deepEqual(uit, { berichten: 1, draden: 0 });
  assert.equal(o.opslag.haal(G1).text, 'Na de file');
  assert.equal(o.slapen[0], 2000, 'eerst de 2 seconden van Retry-After');
  assert.equal(o.nep.tel('conversations.history'), 2);
  // De tweede poging is ook een history-aanroep: de tijdbewaker houdt de minuut vol.
  assert.equal(o.slapen.reduce((a, b) => a + b, 0), MINUUT);
  assert.ok(!o.logs.some((r) => /gestopt/.test(r)));
});

test('een herstelronde die nog loopt, wordt overgeslagen; een andere fout stopt de ronde met één logregel', async (t) => {
  let laat;
  const poort = new Promise((r) => { laat = r; });
  const o = await opzet(t, { rij: (fn) => poort.then(fn) });
  nepKanaal(o, [{ type: 'message', ts: ts(BASIS + 60), user: 'UA', text: 'Hallo' }]);

  const eerste = o.taken.herstel({ vanaf: ts(BASIS) });
  assert.deepEqual(await o.taken.herstel({ vanaf: ts(BASIS) }), { berichten: 0, draden: 0, overgeslagen: true });
  laat();
  assert.deepEqual(await eerste, { berichten: 1, draden: 0 });
  assert.equal(o.nep.tel('conversations.history'), 1);

  // Daarna mag hij weer, en een gewone fout gooit niet maar logt één regel.
  o.nep.zet('conversations.history', { ok: false, error: 'channel_not_found' });
  o.logs.length = 0;
  assert.deepEqual(await o.taken.herstel({ vanaf: ts(BASIS) }), { berichten: 0, draden: 0 });
  assert.deepEqual(o.logs, ['Spiegel: herstel gestopt (channel_not_found).']);
  assert.equal(o.nep.tel('conversations.history'), 2, 'geen nieuwe poging na een gewone fout');
});

// ── Import ───────────────────────────────────────────────────────────────────

test('importeer hervat na een onderbreking vanaf de cursor, zonder dubbele berichten', async (t) => {
  const o = await opzet(t);
  const koppen = Array.from({ length: 5 }, (_, i) => ({ type: 'message', ts: ts(BASIS + (5 - i) * 3600), user: 'UA', text: `Kop ${i}` }));
  // Kop 2 (op de tweede bladzijde) heeft een draad; de eerste keer faalt replies daar.
  const kop2 = koppen[2].ts;
  const antwoorden = [1, 2].map((n) => ({ type: 'message', ts: ts(BASIS + 3 * 3600 + n * 60), user: 'UB', text: `Antwoord ${n}`, thread_ts: kop2 }));
  koppen[2].thread_ts = kop2;
  nepKanaal(o, [...koppen, ...antwoorden]);
  let faal = true;
  o.nep.zet('conversations.replies', () => {
    if (faal) { faal = false; return { ok: false, error: 'internal_error' }; }
    return { ok: true, messages: [{ ...koppen[2], reply_count: 2, latest_reply: antwoorden[1].ts }, ...antwoorden], response_metadata: { next_cursor: '' } };
  });

  // De eerste bladzijde is binnen en vastgelegd; op de tweede valt hij om, na het opslaan van de koppen.
  const eerste = await o.taken.importeer();
  assert.deepEqual(eerste, { cursor: 'c2', klaar: false, berichten: 2 });
  assert.deepEqual(o.opslag.meta().import, { cursor: 'c2', klaar: false, berichten: 2 });
  assert.deepEqual(o.logs, ['Spiegel: import gestopt (internal_error); bij de volgende tik gaat hij verder.']);

  // Een nieuwe start: verder vanaf de cursor, niet van voren af aan.
  const voor = o.nep.aanroepen.length;
  const opnieuw = o.maak();
  const tweede = await opnieuw.importeer();
  const history = o.nep.aanroepen.slice(voor).filter((a) => a.methode === 'conversations.history');
  assert.equal(history[0].args.cursor, 'c2');
  assert.deepEqual(tweede, { cursor: null, klaar: true, berichten: 7 });
  assert.deepEqual(o.opslag.meta().import, tweede);
  const opgeslagen = alles(o.opslag).map((m) => m.ts);
  assert.equal(opgeslagen.length, 7);
  assert.equal(new Set(opgeslagen).size, 7);
  assert.deepEqual(o.opslag.haal(kop2).antwoorden, antwoorden.map((a) => a.ts));
  assert.equal(o.logs.at(-1), 'Spiegel: de import uit Slack is klaar (7 berichten).');

  // Klaar is klaar: een volgende start doet niets meer.
  const daarna = o.nep.aanroepen.length;
  assert.deepEqual(await o.maak().importeer(), tweede);
  assert.equal(o.nep.aanroepen.length, daarna);
});

// ── Bestanden ────────────────────────────────────────────────────────────────

test('zonder files:read komt er een tekstregel in plaats van het plaatje', async (t) => {
  const G1 = ts(BASIS + 60);
  const bestand = { id: 'F0KROKET', name: 'kroket.png', mimetype: 'image/png', size: PNG.length, url_private_download: 'https://files.slack.com/files-pri/T0-F0KROKET/download/kroket.png' };
  const bericht = { type: 'message', subtype: 'file_share', ts: G1, user: 'UA', text: 'Kijk', files: [bestand] };

  await t.test('zonder files:read', async (t2) => {
    const o = await opzet(t2);
    // De live spiegel noemde het bestand al (zonder bytes).
    o.opslag.zet({ ts: G1, bron: 'slack', user: 'UA', text: 'Kijk', bestanden: [{ id: 'F0KROKET', naam: 'kroket.png', mime: 'image/png', bytes: PNG.length }] });
    nepKanaal(o, [bericht], { scopes: ['channels:history', 'groups:history'] });
    await o.taken.herstel({ vanaf: ts(BASIS) });
    const m = o.opslag.haal(G1);
    assert.equal(m.text, `Kijk\n${NIET_BEWAARD}`);
    assert.deepEqual(m.bestanden, []);
    assert.equal(o.opslag.bestandPad('F0KROKET'), null);
    assert.deepEqual(o.downloads, [], 'niets gedownload');
    // Nog een ronde: de regel komt er niet twee keer.
    await o.taken.herstel({ vanaf: ts(BASIS) });
    assert.equal(o.opslag.haal(G1).text, `Kijk\n${NIET_BEWAARD}`);
  });

  await t.test('met files:read', async (t2) => {
    const o = await opzet(t2);
    nepKanaal(o, [bericht], { scopes: ['channels:history', 'files:read'] });
    await o.taken.importeer();
    const m = o.opslag.haal(G1);
    assert.equal(m.text, 'Kijk');
    assert.deepEqual(m.bestanden, [{ id: 'F0KROKET', naam: 'kroket.png', mime: 'image/png', bytes: PNG.length }]);
    assert.deepEqual(fs.readFileSync(o.opslag.bestandPad('F0KROKET')), PNG);
    assert.deepEqual(o.downloads, [{ url: bestand.url_private_download, metToken: true }]);
    // Al bewaard: geen tweede download.
    await o.taken.herstel({ vanaf: ts(BASIS) });
    assert.equal(o.downloads.length, 1);
  });
});

test('een tijdelijke downloadfout laat de importcursor vóór die bladzijde staan; de volgende start haalt de foto', async (t) => {
  const o = await opzet(t);
  const koppen = Array.from({ length: 4 }, (_, i) => ({ type: 'message', ts: ts(BASIS + (4 - i) * 3600), user: 'UA', text: `Kop ${i}` }));
  const bestand = { id: 'F0FRIET', name: 'friet.png', mimetype: 'image/png', size: PNG.length, url_private_download: 'https://files.slack.com/files-pri/T0-F0FRIET/download/friet.png' };
  Object.assign(koppen[3], { subtype: 'file_share', files: [bestand] }); // op de tweede bladzijde
  nepKanaal(o, koppen, { scopes: ['channels:history', 'files:read'] });
  o.foutBijDownload = () => Object.assign(new Error('HTTP 503'), { status: 503 });

  assert.deepEqual(await o.taken.importeer(), { cursor: 'c2', klaar: false, berichten: 2 });
  assert.deepEqual(o.opslag.meta().import, { cursor: 'c2', klaar: false, berichten: 2 });
  assert.deepEqual(o.logs, ['Spiegel: import gestopt (HTTP 503); bij de volgende tik gaat hij verder.']);
  assert.equal(o.opslag.haal(koppen[3].ts), null, 'geen tekstregel voor een foto die later nog kan komen');
  assert.deepEqual(o.opslag.meta().bestandFouten, { F0FRIET: 1 });

  o.foutBijDownload = () => null;
  assert.deepEqual(await o.maak().importeer(), { cursor: null, klaar: true, berichten: 4 });
  const m = o.opslag.haal(koppen[3].ts);
  assert.equal(m.text, 'Kop 3');
  assert.deepEqual(m.bestanden.map((f) => f.id), ['F0FRIET']);
  assert.deepEqual(fs.readFileSync(o.opslag.bestandPad('F0FRIET')), PNG);
  assert.deepEqual(o.opslag.meta().bestandFouten, {}, 'gelukt: de teller is weg');
});

test('een bestand dat elke ronde een 503 geeft, houdt twee rondes op; de derde schrijft de tekstregel en gaat door', async (t) => {
  const bestand = { id: 'F0KAAS', name: 'kaas.png', mimetype: 'image/png', size: PNG.length, url_private_download: 'https://files.slack.com/files-pri/T0-F0KAAS/download/kaas.png' };
  const altijd503 = () => Object.assign(new Error('HTTP 503'), { status: 503 });
  // Vier koppen, nieuwste eerst; het bestand zit in de tweede nieuwste, dus de twee oudste komen pas daarna.
  const maakKoppen = () => {
    const koppen = Array.from({ length: 4 }, (_, i) => ({ type: 'message', ts: ts(BASIS + (4 - i) * 3600), user: 'UA', text: `Kop ${i}` }));
    Object.assign(koppen[1], { subtype: 'file_share', files: [bestand] });
    return koppen;
  };

  await t.test('import', async (t2) => {
    const o = await opzet(t2);
    const koppen = maakKoppen();
    nepKanaal(o, koppen, { scopes: ['files:read'] });
    o.foutBijDownload = altijd503;
    for (const ronde of [1, 2]) {
      assert.deepEqual(await o.maak().importeer(), { cursor: null, klaar: false, berichten: 0 }, `ronde ${ronde} stopt`);
      assert.deepEqual(o.opslag.meta().bestandFouten, { F0KAAS: ronde });
      assert.equal(o.opslag.haal(koppen[3].ts), null);
    }
    assert.deepEqual(await o.maak().importeer(), { cursor: null, klaar: true, berichten: 4 });
    assert.equal(o.opslag.haal(koppen[1].ts).text, `Kop 1\n${NIET_BEWAARD}`);
    assert.deepEqual(o.opslag.haal(koppen[1].ts).bestanden, []);
    assert.ok(o.opslag.haal(koppen[3].ts), 'de oudere berichten komen nu wel');
    assert.deepEqual(o.opslag.meta().bestandFouten, {});
    assert.equal(o.downloads.length, 3);
    assert.ok(o.logs.includes('Spiegel: bestand F0KAAS na 3 rondes opgegeven (HTTP 503).'));
  });

  await t.test('herstel met een open gat', async (t2) => {
    const o = await opzet(t2);
    const T0 = ts(BASIS);
    o.opslag.zet({ ts: T0, bron: 'slack', user: 'UA', text: 'Vlak voor het gat' });
    openGat(o.opslag);
    const koppen = maakKoppen();
    nepKanaal(o, koppen, { scopes: ['files:read'], pagina: 10 });
    o.foutBijDownload = altijd503;
    for (const ronde of [1, 2]) {
      // De bladzijde stopt bij het bestand: de nieuwste staat al in de opslag, maar de bladzijde telt niet mee.
      assert.deepEqual(await o.taken.herstel(), { berichten: 0, draden: 0 }, `ronde ${ronde} stopt`);
      assert.ok(o.opslag.haal(koppen[0].ts));
      assert.equal(o.opslag.meta().herstelOpen, T0);
      assert.equal(o.opslag.haal(koppen[2].ts), null);
    }
    assert.deepEqual(await o.taken.herstel(), { berichten: 3, draden: 0 });
    assert.equal(o.opslag.meta().herstelOpen, null);
    assert.equal(o.opslag.haal(koppen[1].ts).text, `Kop 1\n${NIET_BEWAARD}`);
    assert.ok(o.opslag.haal(koppen[2].ts) && o.opslag.haal(koppen[3].ts));
    assert.deepEqual(o.opslag.meta().bestandFouten, {});
  });
});

test('na een import die op een tijdelijke fout stopte, zet de volgende tik hem weer op gang, zonder herstart', async (t) => {
  const o = await opzet(t);
  const bestand = { id: 'F0SOEP', name: 'soep.png', mimetype: 'image/png', size: PNG.length, url_private_download: 'https://files.slack.com/files-pri/T0-F0SOEP/download/soep.png' };
  const koppen = Array.from({ length: 4 }, (_, i) => ({ type: 'message', ts: ts(BASIS + (4 - i) * 3600), user: 'UA', text: `Kop ${i}` }));
  Object.assign(koppen[3], { subtype: 'file_share', files: [bestand] });
  nepKanaal(o, koppen, { scopes: ['files:read'] });
  let n = 0;
  o.foutBijDownload = () => (++n === 1 ? Object.assign(new Error('HTTP 503'), { status: 503 }) : null);

  assert.deepEqual(await o.taken.importeer(), { cursor: 'c2', klaar: false, berichten: 2 });
  // Dezelfde taken (geen herstart): de tik doet het herstel en zet de import weer op gang.
  assert.deepEqual(await o.taken.tik(), { berichten: 0, draden: 0 });
  assert.deepEqual(await o.taken.importeer(), { cursor: null, klaar: true, berichten: 4 }, 'de lopende import, niet een nieuwe');
  assert.deepEqual(o.opslag.haal(koppen[3].ts).bestanden.map((f) => f.id), ['F0SOEP']);
  const history = o.nep.aanroepen.filter((a) => a.methode === 'conversations.history');
  assert.equal(history.filter((a) => a.args.cursor === 'c2').length, 2, 'de import ging verder vanaf c2');

  // Klaar is klaar: de volgende tik start geen import meer.
  const voor = o.nep.tel('conversations.history');
  await o.taken.tik();
  assert.equal(o.nep.tel('conversations.history'), voor + 1, 'alleen het herstel');
});

test('een blijvende downloadfout wordt de tekstregel; een 429 wacht eerst Retry-After', async (t) => {
  const G1 = ts(BASIS + 60);
  const bestand = { id: 'F0SATE', name: 'sate.png', mimetype: 'image/png', size: PNG.length, url_private_download: 'https://files.slack.com/files-pri/T0-F0SATE/download/sate.png' };
  const bericht = { type: 'message', subtype: 'file_share', ts: G1, user: 'UA', text: 'Kijk', files: [bestand] };
  const fouten = {
    404: Object.assign(new Error('HTTP 404'), { status: 404 }),
    'te groot': Object.assign(new Error('groter dan 10 MB'), { blijvend: true }),
  };
  for (const [naam, fout] of Object.entries(fouten)) {
    await t.test(naam, async (t2) => {
      const o = await opzet(t2);
      nepKanaal(o, [bericht], { scopes: ['files:read'] });
      o.foutBijDownload = () => fout;
      assert.deepEqual(await o.taken.herstel({ vanaf: ts(BASIS) }), { berichten: 1, draden: 0 });
      assert.equal(o.opslag.haal(G1).text, `Kijk\n${NIET_BEWAARD}`);
      assert.equal(o.downloads.length, 1, 'niet opnieuw geprobeerd');
      assert.equal(o.opslag.meta().herstelOpen, null);
    });
  }

  await t.test('429', async (t2) => {
    const o = await opzet(t2);
    nepKanaal(o, [bericht], { scopes: ['files:read'] });
    let n = 0;
    o.foutBijDownload = () => (++n === 1 ? Object.assign(new Error('HTTP 429'), { status: 429, retryAfter: 3 }) : null);
    assert.deepEqual(await o.taken.herstel({ vanaf: ts(BASIS) }), { berichten: 1, draden: 0 });
    assert.ok(o.slapen.includes(3000), `eerst 3 seconden (${o.slapen})`);
    assert.equal(o.downloads.length, 2);
    assert.equal(o.opslag.haal(G1).text, 'Kijk');
    assert.ok(o.opslag.bestandPad('F0SATE'));
  });
});

test('maakDownload: de token alleen in de header en alleen naar Slack, hoogstens 10 MB', async () => {
  const verzoeken = [];
  const fetch = async (url, opties) => { verzoeken.push({ url, ...opties }); return { ok: true, status: 200, buffer: async () => PNG }; };
  const download = maakDownload({ fetch, token: BOT });

  assert.deepEqual(await download('https://files.slack.com/files-pri/T0-F1/download/a.png', { metToken: true }), PNG);
  assert.equal(verzoeken[0].headers.Authorization, `Bearer ${BOT}`);
  assert.ok(!verzoeken[0].url.includes(BOT));
  assert.equal(verzoeken[0].size, 10 * 1024 * 1024);
  await download('https://emoji.slack-edge.com/T0/kroket/abc.png');
  assert.equal(verzoeken[1].headers.Authorization, undefined, 'een openbaar plaatje krijgt geen token');
  await assert.rejects(download('https://files.slack.com.voorbeeld.nl/a.png', { metToken: true }));
  await assert.rejects(download('http://files.slack.com/a.png', { metToken: true }));
  assert.equal(verzoeken.length, 2);
  const nee = maakDownload({ fetch: async () => ({ ok: false, status: 403 }), token: BOT });
  await assert.rejects(nee('https://files.slack.com/a.png', { metToken: true }), (e) => e.status === 403 && /403/.test(e.message));
});

test('maakDownload: een fout zegt of opnieuw proberen helpt, en noemt de URL niet', async () => {
  const url = 'https://files.slack.com/files-pri/T0-F1/download/geheim-plan.png';
  const met = (fetch) => maakDownload({ fetch, token: BOT })(url, { metToken: true });
  await assert.rejects(met(async () => ({ ok: false, status: 429, headers: { get: (h) => (h === 'retry-after' ? '7' : null) } })),
    (e) => e.status === 429 && e.retryAfter === 7);
  await assert.rejects(met(async () => ({ ok: false, status: 503, headers: { get: () => null } })),
    (e) => e.status === 503 && e.retryAfter === undefined && !e.blijvend);
  await assert.rejects(met(async () => { throw Object.assign(new Error(`request to ${url} failed, reason: socket hang up`), { type: 'system', code: 'ECONNRESET' }); }),
    (e) => e.message === 'download mislukt (ECONNRESET)' && !e.blijvend && !e.status);
  await assert.rejects(met(async () => ({ ok: true, status: 200, buffer: async () => { throw Object.assign(new Error(`content size at ${url} over limit`), { type: 'max-size' }); } })),
    (e) => e.blijvend === true && !e.message.includes('geheim'));
  await assert.rejects(maakDownload({ fetch: async () => ({}), token: BOT })('geen adres'), (e) => e.blijvend === true);
  await assert.rejects(maakDownload({ fetch: async () => ({}), token: BOT })('https://elders.voorbeeld.nl/a.png', { metToken: true }), (e) => e.blijvend === true);
});

// ── Dagelijks: leden, emoji en profielfoto's ─────────────────────────────────

test('syncLeden, syncEmoji en syncAvatars; zonder scope één logregel', async (t) => {
  const o = await opzet(t);
  o.nep.zet('conversations.members', (args) => (args.cursor
    ? { ok: true, members: ['UC'], response_metadata: { next_cursor: '' } }
    : { ok: true, members: ['UA', 'UB'], response_metadata: { next_cursor: 'verder' } }));
  o.nep.zet('emoji.list', { ok: true, emoji: { kroket: 'https://emoji.slack-edge.com/T0/kroket/a.png', frikandel: 'alias:kroket' } });
  o.nep.zet('users.info', (args) => (args.user === 'UB'
    ? { ok: false, error: 'user_not_found' }
    : { ok: true, user: { id: args.user, profile: { image_192: `https://avatars.slack-edge.com/${args.user}_192.jpg` } } }));

  assert.deepEqual(await o.taken.syncLeden(), ['UA', 'UB', 'UC']);
  assert.deepEqual(o.opslag.meta().slackLeden, ['UA', 'UB', 'UC']);
  assert.deepEqual(await o.taken.syncEmoji(), { nieuw: 2, overgeslagen: 0, mislukt: 0 });
  assert.ok(o.emojiKluis.bestaat('kroket') && o.emojiKluis.bestaat('frikandel'));
  assert.deepEqual(await o.taken.syncAvatars(['UA', 'UB', 'UC']), { nieuw: 2, mislukt: 1 });
  assert.deepEqual(fs.readFileSync(path.join(TMP, `k${teller}`, 'avatars', 'UA.jpg')), PNG);
  assert.ok(o.downloads.every((d) => !d.metToken), 'emoji en profielfoto\'s zijn openbaar: geen token');
  // Dezelfde foto nog eens: niets nieuws.
  assert.deepEqual(await o.taken.syncAvatars(['UA']), { nieuw: 0, mislukt: 0 });

  // Zonder scope: één regel, en niet verder proberen.
  o.logs.length = 0;
  for (const m of ['conversations.members', 'emoji.list', 'users.info']) o.nep.zet(m, { ok: false, error: 'missing_scope' });
  const info = o.nep.tel('users.info');
  assert.equal(await o.taken.syncLeden(), null);
  assert.equal(await o.taken.syncEmoji(), null);
  assert.deepEqual(await o.taken.syncAvatars(['UA', 'UB', 'UC']), { nieuw: 0, mislukt: 0, gestopt: true });
  assert.equal(o.nep.tel('users.info'), info + 1);
  assert.deepEqual(o.logs, [
    'Spiegel: geen groups:read, de ledenlijst uit Slack blijft zoals hij was.',
    'Spiegel: geen emoji:read, de emojikluis blijft zoals hij was.',
    "Spiegel: geen users:read, de profielfoto's blijven zoals ze waren.",
  ]);
  assert.deepEqual(o.opslag.meta().slackLeden, ['UA', 'UB', 'UC'], 'de oude lijst blijft staan');
});

test('eersteSync draait tot hij een keer helemaal lukt, daarna niet meer; zonder ledenlijst de terugval', async (t) => {
  const o = await opzet(t);
  o.nep.zet('conversations.members', { ok: false, error: 'missing_scope' });
  o.nep.zet('emoji.list', { ok: false, error: 'internal_error' });
  o.nep.zet('users.info', (args) => ({ ok: true, user: { id: args.user, profile: { image_192: `https://avatars.slack-edge.com/${args.user}.jpg` } } }));
  const terugval = () => ['UA', 'UB'];

  // Emoji faalt: niet klaar. De profielfoto's komen er wel, voor de leden uit de terugval.
  assert.equal(await o.taken.eersteSync(terugval), false);
  assert.equal(o.opslag.meta().eersteSync, undefined);
  assert.deepEqual(o.nep.aanroepen.filter((a) => a.methode === 'users.info').map((a) => a.args.user), ['UA', 'UB']);
  assert.ok(fs.existsSync(path.join(o.map, 'avatars', 'UB.jpg')));

  // De volgende start: alles lukt.
  o.nep.zet('conversations.members', { ok: true, members: ['UA'], response_metadata: { next_cursor: '' } });
  o.nep.zet('emoji.list', { ok: true, emoji: { kroket: 'https://emoji.slack-edge.com/T0/kroket/a.png' } });
  assert.equal(await o.maak().eersteSync(terugval), true);
  assert.deepEqual(o.opslag.meta().eersteSync, { klaar: true, op: new Date(NU_MS).toISOString() });
  assert.ok(o.emojiKluis.bestaat('kroket'));

  // Daarna niet meer.
  const voor = o.nep.aanroepen.length;
  assert.equal(await o.maak().eersteSync(terugval), null);
  assert.equal(o.nep.aanroepen.length, voor);
});

// ── Geweerden ────────────────────────────────────────────────────────────────

test('voerGeweerdUit kickt alleen wie nogUitSlack heeft', async (t) => {
  const o = await opzet(t);
  o.opslag.zetMeta({ geweerd: {
    UA: { sinds: '2026-12-01T10:00:00.000Z', nogUitSlack: true },
    UB: { sinds: '2026-12-01T10:00:00.000Z', nogUitSlack: false },
    UC: { sinds: '2026-12-01T10:00:00.000Z' },
    UD: { sinds: '2026-12-02T10:00:00.000Z', nogUitSlack: true },
  } });
  o.nep.zet('conversations.kick', (args) => (args.user === 'UD' ? { ok: false, error: 'not_in_channel' } : { ok: true }));
  const kick = (user) => o.client.conversations.kick({ channel: K, user });

  assert.deepEqual(await o.taken.voerGeweerdUit(kick), { gekickt: ['UA', 'UD'] });
  assert.deepEqual(o.nep.aanroepen.map((a) => [a.methode, a.args.user]), [['conversations.kick', 'UA'], ['conversations.kick', 'UD']]);
  const g = o.opslag.meta().geweerd;
  assert.deepEqual(g.UA, { sinds: '2026-12-01T10:00:00.000Z', nogUitSlack: false });
  assert.deepEqual(g.UB, { sinds: '2026-12-01T10:00:00.000Z', nogUitSlack: false });
  assert.deepEqual(g.UC, { sinds: '2026-12-01T10:00:00.000Z' });
  assert.deepEqual(g.UD, { sinds: '2026-12-02T10:00:00.000Z', nogUitSlack: false });
  assert.equal(o.audits.length, 2);
  assert.ok(o.audits[0].includes('UA') && o.audits[1].includes('UD'));

  // Een tweede start kickt niemand meer.
  assert.deepEqual(await o.taken.voerGeweerdUit(kick), { gekickt: [] });
  assert.equal(o.nep.tel('conversations.kick'), 2);

  // Een andere fout: de vlag blijft staan, één logregel, en de rest wacht op de volgende start.
  o.opslag.zetMeta({ geweerd: { ...o.opslag.meta().geweerd, UE: { sinds: 'x', nogUitSlack: true }, UF: { sinds: 'x', nogUitSlack: true } } });
  o.nep.zet('conversations.kick', { ok: false, error: 'restricted_action' });
  assert.deepEqual(await o.taken.voerGeweerdUit(kick), { gekickt: [] });
  assert.equal(o.opslag.meta().geweerd.UE.nogUitSlack, true);
  assert.equal(o.nep.tel('conversations.kick'), 3);
  assert.deepEqual(o.logs, ['Spiegel: geweerden uit Slack halen gestopt (restricted_action).']);
});

test('voerGeweerdUit: wie weer is toegelaten terwijl zijn kick in de rij staat, wordt niet gekickt en niet opnieuw geweerd', async (t) => {
  const o = await opzet(t);
  const sinds = '2026-12-01T10:00:00.000Z';
  o.opslag.zetMeta({ geweerd: { UA: { sinds, nogUitSlack: true }, UB: { sinds, nogUitSlack: true }, UC: { sinds, nogUitSlack: true } } });
  o.nep.zet('conversations.kick', { ok: true });
  const toelaten = (id) => { const g = o.opslag.meta().geweerd; delete g[id]; o.opslag.zetMeta({ geweerd: g }); }; // zoals appBeheer.toelaten
  // De rij van de bot (slackLimiter): de kick zelf draait pas later. UA wordt toegelaten vóór zijn beurt, UC terwijl
  // zijn kick al onderweg is (dan is Slack niet meer tegen te houden, maar komt hij niet terug in geweerd).
  const kick = async (user, nogGeweerd) => {
    if (user === 'UA') toelaten('UA');
    await new Promise((r) => setImmediate(r));
    if (!nogGeweerd()) return null;
    const r = await o.client.conversations.kick({ channel: K, user });
    if (user === 'UC') toelaten('UC');
    return r;
  };

  assert.deepEqual(await o.taken.voerGeweerdUit(kick), { gekickt: ['UB', 'UC'] });
  assert.deepEqual(o.nep.aanroepen.map((a) => a.args.user), ['UB', 'UC'], 'UA niet gekickt');
  const g = o.opslag.meta().geweerd;
  assert.equal(Object.hasOwn(g, 'UA'), false, 'UA niet opnieuw geweerd');
  assert.equal(Object.hasOwn(g, 'UC'), false, 'UC niet opnieuw geweerd');
  assert.deepEqual(g.UB, { sinds, nogUitSlack: false });
  assert.ok(o.audits.some((a) => a.includes('UC') && /weer toegelaten/.test(a)), 'de eigenaar hoort dat UC in Slack opnieuw uitgenodigd moet worden');
});
