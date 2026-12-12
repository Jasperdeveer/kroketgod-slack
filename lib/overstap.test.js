// Tests voor het overstappen tussen stand 'slack' en stand 'app' (spec §10): de bevestiging, de blokkades, de
// volgording van afscheid, instelling en exit, de geweerden en de kaart Stand van het dashboard. Alles met spies:
// geen Slack, geen echte instellingen, geen echte exit. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { maakOverstap, omgevingVan, moetUitSlack, afscheidTekst, BEVESTIGING } = require('./overstap.js');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-overstap-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const NAMEN = { UA1: 'Bitterbal', UA2: 'Kaassouflé', UKGAAAAAAAA: 'Frikandel', UKGBBBBBBBB: 'Bamibal' };
const TOKENS = { SLACK_BOT_TOKEN: 'xoxb-nep', SLACK_APP_TOKEN: 'xapp-nep', SLACK_SIGNING_SECRET: 'nep', SLACK_CHANNEL_ID: 'CKANAAL' };
const GEEN_OMGEVING = { stand: null, uitleg: null, slackMist: [] };

// Een overstap met spies. `log` houdt de volgorde bij; `gepland` de functies die `later` kreeg (de exit na 1 s).
function maak(over = {}) {
  const log = [];
  const gepland = [];
  // st.instelling: wat zet() schreef. De instelling kanaalModus is dat, anders over.kanaalModus, anders 'slack'.
  const st = { meta: { geweerd: {}, ...over.meta } };
  const begin = over.kanaalModus || 'slack';
  delete over.meta;
  delete over.kanaalModus;
  const o = maakOverstap({
    stand: 'slack',
    omgeving: GEEN_OMGEVING,
    basisUrl: 'https://tempel.voorbeeld.nl/',
    kanaalLeden: () => ['UA1', 'UA2'],
    passkeyLeden: () => ['UA1'],
    naam: (id) => NAMEN[id] || id,
    meta: () => structuredClone(st.meta),
    zetMeta: (v) => { log.push('zetMeta'); Object.assign(st.meta, structuredClone(v)); },
    emojiAantal: () => 0,
    kanaalMap: path.join(TMP, 'leeg'),
    slack: {
      bereikbaar: async () => { log.push('auth.test'); return { ok: true }; },
      afscheid: async (tekst) => { log.push('afscheid'); st.afscheid = tekst; },
    },
    zet: (naar) => { log.push(`zet ${naar}`); st.instelling = naar; },
    instelling: () => st.instelling ?? begin,
    audit: (tekst) => { log.push('audit'); (st.audit ||= []).push(tekst); },
    exit: () => log.push('exit'),
    later: (fn, ms) => { log.push(`later ${ms}`); gepland.push(fn); },
    nu: () => 0,
    ...over,
  });
  return { o, log, st, gepland };
}

const stap = (o, naar, bevestiging = BEVESTIGING) => o.stapOver({ naar, bevestiging });

test('bevestiging anders dan OVERSTAPPEN geeft 400', async () => {
  for (const fout of [undefined, null, '', 'overstappen', 'OVERSTAPPEN ', ' OVERSTAPPEN', 'OVERSTAP', 123, ['OVERSTAPPEN']]) {
    const { o, log } = maak();
    const [status, data] = await o.stapOver({ naar: 'app', bevestiging: fout }); // niet via stap(): die vult undefined in
    assert.equal(status, 400, JSON.stringify(fout));
    assert.equal(data.ok, false);
    assert.match(data.error, /OVERSTAPPEN/);
    assert.deepEqual(log, [], 'niets gedaan, ook niet in de auditlog');
  }
  // Een onbekende stand of geen body: ook 400.
  const { o, log } = maak();
  assert.equal((await stap(o, 'teams'))[0], 400);
  assert.equal((await o.stapOver(undefined))[0], 400);
  assert.equal((await o.stapOver(null))[0], 400);
  assert.deepEqual(log, []);
});

test('naar slack met UKG-leden geeft 409 met namen', async () => {
  const { o, log, st } = maak({ stand: 'app', kanaalLeden: () => ['UA1', 'UKGAAAAAAAA', 'UKGBBBBBBBB'] });
  const [status, data] = await stap(o, 'slack');
  assert.equal(status, 409);
  assert.equal(data.ok, false);
  assert.deepEqual(data.namen, ['Bamibal', 'Frikandel']);
  assert.match(data.error, /Bamibal/);
  assert.match(data.error, /Frikandel/);
  assert.equal(st.instelling, undefined, 'de instelling blijft staan');
  assert.deepEqual(log, ['audit'], 'alleen de weigering in de auditlog: geen meta, geen instelling, geen exit');
  assert.match(st.audit[0], /geweigerd/);
  // De kaart noemt dezelfde leden, met hun naam.
  assert.deepEqual(o.overzicht().ukgLeden, [{ id: 'UKGBBBBBBBB', naam: 'Bamibal' }, { id: 'UKGAAAAAAAA', naam: 'Frikandel' }]);
  assert.match(o.overzicht().blokkade, /Frikandel/);
});

test('naar app plaatst eerst het afscheid, dan de instelling, dan exit', async () => {
  const { o, log, st, gepland } = maak();
  const [status, data] = await stap(o, 'app');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.naar, 'app');
  assert.equal(data.afscheid, 'geplaatst');
  assert.equal(st.afscheid, '⚜️ De Kroket God verhuist naar De Tempel. Wie zijn sleutel heeft, vindt Hem hier: https://tempel.voorbeeld.nl/app/');
  assert.equal(st.instelling, 'app');
  // De exit staat 1 seconde na het antwoord gepland, en is nog niet gebeurd: eerst gaat de 200 de deur uit.
  assert.deepEqual(log, ['auth.test', 'afscheid', 'zet app', 'audit', 'later 1000']);
  assert.equal(gepland.length, 1);
  gepland[0]();
  assert.equal(log.at(-1), 'exit');
  assert.match(st.audit[0], /app/);
});

test('naar slack zet nogUitSlack voor de geweerden', async () => {
  const geweerd = {
    UA3: { sinds: '2026-12-10T10:00:00.000Z', nogUitSlack: true },  // in de app-periode geweerd (naKick)
    UA4: { sinds: '2026-12-10T11:00:00.000Z' },                     // zonder vlag: ook nog uit Slack
    UA5: { sinds: '2026-11-01T10:00:00.000Z', nogUitSlack: false }, // al eerder uit Slack gehaald
    UKGCCCCCCCC: { sinds: '2026-12-10T12:00:00.000Z', nogUitSlack: true }, // zonder Slack: daar valt niets te kicken
  };
  const { o, log, st, gepland } = maak({ stand: 'app', meta: { geweerd } });
  const [status, data] = await stap(o, 'slack');
  assert.equal(status, 200);
  assert.equal(data.geweerden, 2);
  assert.deepEqual(st.meta.geweerd, {
    UA3: { sinds: '2026-12-10T10:00:00.000Z', nogUitSlack: true },
    UA4: { sinds: '2026-12-10T11:00:00.000Z', nogUitSlack: true },
    UA5: { sinds: '2026-11-01T10:00:00.000Z', nogUitSlack: false },
    UKGCCCCCCCC: { sinds: '2026-12-10T12:00:00.000Z', nogUitSlack: false },
  });
  assert.equal(st.instelling, 'slack');
  // Geen afscheid en geen auth.test op de weg naar Slack; de geweerden staan vast vóór de instelling.
  assert.deepEqual(log, ['zetMeta', 'zet slack', 'audit', 'later 1000']);
  gepland[0]();
  assert.equal(log.at(-1), 'exit');
  assert.equal(o.overzicht().geweerdNogUitSlack, 2);
  // Een lid zonder Slack hoeft nooit uit Slack; een Slack-lid wel (naKick in index.js).
  assert.equal(moetUitSlack('UKGCCCCCCCC'), false);
  assert.equal(moetUitSlack('UA3'), true);
});

test('afscheid mislukt (Slack onbereikbaar): overstap gaat door', async () => {
  // auth.test faalt: geen afscheid, wel de overstap.
  const a = maak({ slack: { bereikbaar: async () => { throw new Error('fatal_error'); }, afscheid: async () => { throw new Error('mag niet'); } } });
  const [s1, d1] = await stap(a.o, 'app');
  assert.equal(s1, 200);
  assert.equal(d1.afscheid, 'onbereikbaar');
  assert.equal(a.st.instelling, 'app');
  assert.deepEqual(a.log, ['zet app', 'audit', 'later 1000']);
  assert.match(a.st.audit[0], /onbereikbaar/);

  // auth.test lukt, het afscheid niet: ook door.
  const b = maak({ slack: { bereikbaar: async () => ({ ok: true }), afscheid: async () => { throw new Error('ratelimited'); } } });
  const [s2, d2] = await stap(b.o, 'app');
  assert.equal(s2, 200);
  assert.equal(d2.afscheid, 'mislukt');
  assert.equal(b.st.instelling, 'app');

  // auth.test blijft hangen: na de wachttijd (in de bot 5 s) door, zonder afscheid.
  let afscheid = false;
  const c = maak({ slackWachtMs: 20, slack: { bereikbaar: () => new Promise(() => {}), afscheid: async () => { afscheid = true; } } });
  const start = Date.now();
  const [s3, d3] = await stap(c.o, 'app');
  assert.equal(s3, 200);
  assert.equal(d3.afscheid, 'onbereikbaar');
  assert.equal(afscheid, false);
  assert.ok(Date.now() - start < 1000, 'wacht niet langer dan de wachttijd');
  assert.equal(c.st.instelling, 'app');
});

test('naar de huidige stand, een stand die .env afdwingt of zonder APP_BASIS_URL: 409 en niets veranderd', async () => {
  const zelfde = maak({ stand: 'app' });
  const [s1, d1] = await stap(zelfde.o, 'app');
  assert.equal(s1, 409);
  assert.match(d1.error, /al in stand app/);

  const omgeving = omgevingVan({ ...TOKENS, KROKET_MODUS: 'slack' });
  const env = maak({ omgeving });
  const [s2, d2] = await stap(env.o, 'app');
  assert.equal(s2, 409);
  assert.match(d2.error, /KROKET_MODUS/);
  assert.equal(env.o.overzicht().omgeving, 'slack');

  const zonderUrl = maak({ basisUrl: '' });
  const [s3, d3] = await stap(zonderUrl.o, 'app');
  assert.equal(s3, 409);
  assert.match(d3.error, /APP_BASIS_URL/);
  assert.equal(zonderUrl.o.overzicht().appUrl, null);

  // Een halve Slack-config: terug naar Slack zou bij de start op REQUIRED_ENV stoppen, en dan opnieuw, en opnieuw.
  const half = maak({ stand: 'app', omgeving: omgevingVan({ ...TOKENS, SLACK_APP_TOKEN: '' }) });
  const [s4, d4] = await stap(half.o, 'slack');
  assert.equal(s4, 409);
  assert.match(d4.error, /SLACK_APP_TOKEN/);

  for (const m of [zelfde, env, zonderUrl, half]) {
    assert.equal(m.st.instelling, undefined);
    assert.equal(m.gepland.length, 0);
  }
});

test('een tweede overstap terwijl de eerste loopt geeft 409', async () => {
  let laat;
  const { o, st } = maak({ slack: { bereikbaar: () => new Promise((r) => { laat = r; }), afscheid: async () => {} } });
  const eerste = stap(o, 'app');
  const [s2, d2] = await stap(o, 'app');
  assert.equal(s2, 409);
  assert.match(d2.error, /loopt al/);
  laat({ ok: true });
  assert.equal((await eerste)[0], 200);
  assert.equal(st.instelling, 'app');
  // Na een geslaagde overstap blijft hij dicht: het proces stopt zo.
  assert.equal((await stap(o, 'app'))[0], 409);
});

test('een instelling die niet weg te schrijven is: 500, en daarna mag het opnieuw', async () => {
  let keer = 0;
  const { o, gepland } = maak({ zet: () => { keer += 1; if (keer === 1) throw new Error('schijf vol'); } });
  const [s1, d1] = await stap(o, 'app');
  assert.equal(s1, 500);
  assert.match(d1.error, /schijf vol/);
  assert.equal(gepland.length, 0, 'geen exit zonder instelling');
  assert.equal((await stap(o, 'app'))[0], 200);
});

test('omgevingVan: KROKET_MODUS of geen Slack-tokens dwingen een stand af', () => {
  assert.deepEqual(omgevingVan(TOKENS), { stand: null, uitleg: null, opheffen: null, slackMist: [] });
  const modus = omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' });
  assert.equal(modus.stand, 'app');
  assert.match(modus.uitleg, /KROKET_MODUS=app/);
  const zonder = omgevingVan({ SLACK_CHANNEL_ID: 'CKANAAL', KROKET_MODUS: 'app' });
  assert.equal(zonder.stand, 'app');
  assert.match(zonder.uitleg, /SLACK_BOT_TOKEN/);
  assert.deepEqual(zonder.slackMist, ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_SIGNING_SECRET']);
  // Een onbekende KROKET_MODUS telt niet (lib/standen.js negeert hem ook).
  assert.equal(omgevingVan({ ...TOKENS, KROKET_MODUS: 'teams' }).stand, null);
  assert.deepEqual(omgevingVan({ ...TOKENS, SLACK_CHANNEL_ID: '' }).slackMist, ['SLACK_CHANNEL_ID']);
});

test('afscheidTekst: APP_BASIS_URL zonder slash aan het eind, dan /app/', () => {
  const verwacht = '⚜️ De Kroket God verhuist naar De Tempel. Wie zijn sleutel heeft, vindt Hem hier: https://tempel.voorbeeld.nl/app/';
  assert.equal(afscheidTekst('https://tempel.voorbeeld.nl'), verwacht);
  assert.equal(afscheidTekst('https://tempel.voorbeeld.nl//'), verwacht);
});

test('overzicht: stand, import, sleutels, laatste spiegel en de opslag in MB, een minuut bewaard', () => {
  const map = path.join(TMP, 'kanaal');
  const schrijf = (rel, bytes) => { fs.mkdirSync(path.dirname(path.join(map, rel)), { recursive: true }); fs.writeFileSync(path.join(map, rel), Buffer.alloc(bytes)); };
  schrijf('2026-12-01.json', 1024 * 1024);
  schrijf('meta.json', 512 * 1024);
  schrijf('bestanden/F1', 2 * 1024 * 1024);
  schrijf('bestanden/F1.json', 0);
  schrijf('emoji/kroket.gif', 256 * 1024);
  schrijf('emoji/index.json', 0);
  schrijf('avatars/UA1.jpg', 100 * 1024);
  schrijf('avatars/UA2.jpg', 100 * 1024);
  let nu = 1_000_000;
  const { o } = maak({
    kanaalMap: map,
    nu: () => nu,
    emojiAantal: () => 7,
    kanaalLeden: () => ['UA1', 'UA2', 'UKGAAAAAAAA'],
    passkeyLeden: () => ['UA1', 'UKGAAAAAAAA', 'U_OUD'],
    meta: { import: { cursor: 'x', klaar: false, berichten: 1234 }, hoogsteSlackTs: '1765400000.000100',
      geweerd: { UA9: { sinds: 'x', nogUitSlack: true }, UA8: { sinds: 'y', nogUitSlack: false } } },
  });
  const d = o.overzicht();
  assert.equal(d.stand, 'slack');
  assert.equal(d.naar, 'app');
  assert.equal(d.omgeving, null);
  assert.equal(d.appUrl, 'https://tempel.voorbeeld.nl/app/');
  assert.deepEqual(d.import, { berichten: 1234, klaar: false, begonnen: true });
  assert.equal(d.emoji, 7);
  assert.equal(d.avatars, 2);
  assert.deepEqual(d.passkeys, { met: 2, totaal: 3 }, 'alleen kanaalleden tellen, ook in "met"');
  assert.equal(d.laatsteSpiegel, '2025-12-10T20:53:20.000Z');
  assert.deepEqual(d.opslag, { tekstMB: 1.5, bestandenMB: 2, emojiMB: 0.25, avatarsMB: 0.2 });
  assert.deepEqual(d.ukgLeden, [{ id: 'UKGAAAAAAAA', naam: 'Frikandel' }]);
  assert.equal(d.geweerdNogUitSlack, 1);
  assert.equal(d.blokkade, null, 'naar app mag: Slack-leden met UKG erbij blokkeren alleen de weg terug');

  // Binnen de minuut dezelfde getallen; daarna opnieuw geteld.
  schrijf('avatars/UA3.jpg', 100 * 1024);
  nu += 30_000;
  assert.equal(o.overzicht().avatars, 2);
  nu += 31_000;
  assert.equal(o.overzicht().avatars, 3);

  // Een lege of ontbrekende map: nullen, geen fout.
  const leeg = maak({ kanaalMap: path.join(TMP, 'bestaat-niet') }).o.overzicht();
  assert.deepEqual(leeg.opslag, { tekstMB: 0, bestandenMB: 0, emojiMB: 0, avatarsMB: 0 });
  // Zonder meta.import is de import nooit begonnen (de bot draaide nooit in stand slack): de kaart zegt dan niet "bezig".
  assert.deepEqual(leeg.import, { berichten: 0, klaar: false, begonnen: false });
  assert.equal(leeg.laatsteSpiegel, null);
});

// ── Fixronde 1: een override in .env die van de instelling afwijkt ──
// KROKET_MODUS (of het weghalen van de Slack-tokens) zet de stand zonder knop. Staat de instelling kanaalModus nog
// op de andere stand, dan zou het weghalen van die override de bot zonder de controles van §10 laten overstappen.

test('een override die van de instelling afwijkt: /api/stand zegt wat het weghalen doet', () => {
  const modus = maak({ stand: 'app', omgeving: omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' }) }).o.overzicht();
  assert.equal(modus.omgeving, 'app');
  assert.equal(modus.instelling, 'slack');
  assert.equal(modus.naWeghalen, 'slack');
  assert.match(modus.omgevingUitleg, /KROKET_MODUS=app/);
  assert.match(modus.omgevingUitleg, /Haal je KROKET_MODUS weg, dan start de bot na de herstart in stand slack/);
  assert.match(modus.omgevingUitleg, /Leg daarom eerst stand app vast/);
  assert.equal(modus.blokkade, modus.omgevingUitleg, 'de knop zegt hetzelfde');

  // Slack-tokens weg terwijl de instelling nog op slack staat: terugzetten zou meteen naar Slack gaan.
  const tokens = maak({ stand: 'app', omgeving: omgevingVan({ SLACK_CHANNEL_ID: 'CKANAAL' }) }).o.overzicht();
  assert.equal(tokens.naWeghalen, 'slack');
  assert.match(tokens.omgevingUitleg, /Zet je de Slack-tokens terug, dan start de bot na de herstart in stand slack/);

  // De omgekeerde kant: KROKET_MODUS=slack terwijl de instelling op app staat (dan geen afscheid).
  const terug = maak({ kanaalModus: 'app', omgeving: omgevingVan({ ...TOKENS, KROKET_MODUS: 'slack' }) }).o.overzicht();
  assert.equal(terug.naWeghalen, 'app');
  assert.match(terug.omgevingUitleg, /in stand app/);

  // Klopt de instelling met de override, dan verandert het weghalen niets: geen waarschuwing, alleen de weg.
  const gelijk = maak({ stand: 'app', kanaalModus: 'app', omgeving: omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' }) }).o.overzicht();
  assert.equal(gelijk.instelling, 'app');
  assert.equal(gelijk.naWeghalen, null);
  assert.match(gelijk.omgevingUitleg, /blijft hij in stand app/);
  assert.doesNotMatch(gelijk.omgevingUitleg, /vast/);

  // Zonder override: geen naWeghalen.
  assert.equal(maak().o.overzicht().naWeghalen, null);
  assert.equal(maak().o.overzicht().instelling, 'slack');
});

test('vastleggen schrijft de afgedwongen stand en stopt niet', async () => {
  const m = maak({ stand: 'app', omgeving: omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' }) });
  for (const fout of [undefined, '', 'overstappen']) {
    const [s, d] = await m.o.legVast({ bevestiging: fout });
    assert.equal(s, 400);
    assert.match(d.error, /OVERSTAPPEN/);
  }
  assert.deepEqual(m.log, []);

  const [status, data] = await m.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.instelling, 'app');
  assert.match(data.bericht, /KROKET_MODUS/);
  assert.deepEqual(m.log, ['zet app', 'audit'], 'geen auth.test: stand app maakt geen verbinding met Slack');
  assert.equal(m.gepland.length, 0, 'geen exit: de bot draait al in deze stand');
  assert.match(m.st.audit[0], /vastgelegd/);
  assert.equal(m.o.overzicht().naWeghalen, null);
  assert.match(m.o.overzicht().omgevingUitleg, /blijft hij in stand app/);

  // Nog een keer: staat al vast.
  const [s2, d2] = await m.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(s2, 409);
  assert.match(d2.error, /staat al op app/);

  // Zonder override valt er niets vast te leggen: daarvoor is de overstapknop.
  const geen = maak();
  const [s3, d3] = await geen.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(s3, 409);
  assert.match(d3.error, /overstapknop/);
  assert.equal(geen.st.instelling, undefined);
});

test('vastleggen naar app vraagt Slack niets en geeft altijd het afscheid om zelf te plaatsen, voorwaardelijk verwoord', async () => {
  const omgeving = omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' });
  // Stand app maakt geen verbinding met Slack (spec: geen tokens naar Slack): bereikbaar en afscheid mogen niet.
  const verboden = [];
  const slack = {
    bereikbaar: () => { verboden.push('bereikbaar'); return Promise.resolve({ ok: true }); },
    afscheid: () => { verboden.push('afscheid'); return Promise.resolve(); },
  };
  const m = maak({ stand: 'app', omgeving, slack });
  const [status, data] = await m.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(status, 200);
  assert.deepEqual(verboden, [], 'geen enkele Slack-aanroep');
  assert.ok(data.bericht.includes(`Er is geen afscheid in Slack geplaatst. Bestaat Slack nog, plaats daar dan zelf: ${afscheidTekst('https://tempel.voorbeeld.nl')}`),
    data.bericht);
  assert.match(m.st.audit[0], /geen afscheid in Slack geplaatst/);
  assert.equal(m.st.instelling, 'app');
});

test('vastleggen naar app zonder APP_BASIS_URL: vastgelegd, maar geen afscheid met een kale /app/-link', async () => {
  const omgeving = omgevingVan({ ...TOKENS, KROKET_MODUS: 'app' });
  for (const basisUrl of ['', undefined, '   ']) {
    const m = maak({ stand: 'app', omgeving, basisUrl });
    const [status, data] = await m.o.legVast({ bevestiging: BEVESTIGING });
    assert.equal(status, 200, String(basisUrl));
    assert.equal(m.st.instelling, 'app');
    assert.doesNotMatch(data.bericht, /\/app\//, 'geen link zonder adres');
    assert.doesNotMatch(data.bericht, /verhuist naar De Tempel/, 'geen afscheidstekst zonder link');
    assert.match(data.bericht, /Er is geen afscheid in Slack geplaatst/);
    assert.match(data.bericht, /APP_BASIS_URL ontbreekt in \.env/);
  }
});

test('vastleggen naar slack markeert de geweerden: ze gaan bij de volgende start uit Slack, en de tekst zegt dat', async () => {
  const omgeving = omgevingVan({ ...TOKENS, KROKET_MODUS: 'slack' });
  const geweerd = {
    UA2: { sinds: '2026-12-01T10:00:00.000Z' }, // nog niet uit Slack
    UA3: { sinds: '2026-12-02T10:00:00.000Z', nogUitSlack: false }, // al gedaan
    UKGAAAAAAAA: { sinds: '2026-12-03T10:00:00.000Z', nogUitSlack: true }, // bestaat niet in Slack
  };
  const m = maak({ kanaalModus: 'app', omgeving, meta: { geweerd } });
  const [status, data] = await m.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.geweerden, 1);
  assert.deepEqual(m.st.meta.geweerd, {
    UA2: { ...geweerd.UA2, nogUitSlack: true }, UA3: geweerd.UA3, UKGAAAAAAAA: { ...geweerd.UKGAAAAAAAA, nogUitSlack: false },
  });
  assert.match(data.bericht, /1 geweerde\(n\) gaan bij de volgende start uit het Slack-kanaal/);
  assert.deepEqual(m.log, ['zetMeta', 'zet slack', 'audit']);
  assert.match(m.st.audit[0], /1 geweerde/);
  assert.equal(m.gepland.length, 0, 'geen herstart: de kick wacht op de volgende start');
  // Niemand meer uit Slack te halen: daar zegt de tekst niets over.
  const leeg = maak({ kanaalModus: 'app', omgeving });
  const [, d2] = await leeg.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(d2.geweerden, 0);
  assert.doesNotMatch(d2.bericht, /geweerde/);
});

test('vastleggen naar slack met UKG-leden geeft 409', async () => {
  const omgeving = omgevingVan({ ...TOKENS, KROKET_MODUS: 'slack' });
  const m = maak({ kanaalModus: 'app', omgeving, kanaalLeden: () => ['UA1', 'UKGAAAAAAAA'] });
  const [status, data] = await m.o.legVast({ bevestiging: BEVESTIGING });
  assert.equal(status, 409);
  assert.deepEqual(data.namen, ['Frikandel']);
  assert.equal(m.st.instelling, undefined);
  assert.deepEqual(m.log, ['audit']);
  assert.match(m.st.audit[0], /geweigerd/);

  // Zonder leden zonder Slack mag het wel.
  const goed = maak({ kanaalModus: 'app', omgeving });
  assert.equal((await goed.o.legVast({ bevestiging: BEVESTIGING }))[0], 200);
  assert.equal(goed.st.instelling, 'slack');
  assert.equal(goed.gepland.length, 0);
});
