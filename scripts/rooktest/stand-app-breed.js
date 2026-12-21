// Brede rooktest in stand 'app' (zonder Slack): elke app.action-constraint uit het register één keer, met een klik
// van seedlid UA, zoals de app-server hem draait (lib/appserver.js dispatch: de nep-client van fase 1 rond de eigen
// client, een body zoals Slack hem stuurt). Waar een handler een bord of state nodig heeft, mag hij netjes weigeren.
// Ook een cron-tik van de regie en de opstart-inhaalslagen (backfillActiviteitUitSlack, backfillArchiefUitSlack)
// tegen de eigen client.
// Wat de test eist: geen onafgevangen fouten (een handler die gooit, een uncaughtException of unhandledRejection),
// geen unknown_method en geen channel_not_found, in de log en in de antwoorden van de eigen client. Een
// channel_not_found mag alleen bij een functie voor het testkanaal (bruin-schaap bestaat alleen in Slack).
// Draaien: `node scripts/rooktest/stand-app-breed.js` (vanuit de repo-root). Niet naast een andere rooktest in stand
// app: de LokaleApp luistert op poort 3001.
'use strict';

const fs = require('fs');
const path = require('path');
const util = require('util');

const repo = path.join(__dirname, '..', '..');

// ── Alles wat er gelogd wordt, en wat er ongevangen misgaat ──
const log = [];
for (const niveau of ['log', 'info', 'warn', 'error']) {
  const echt = console[niveau].bind(console);
  console[niveau] = (...a) => { log.push(util.format(...a)); echt(...a); };
}
const ongevangen = [];
process.on('uncaughtException', (err) => { ongevangen.push(`uncaughtException: ${err?.stack || err}`); });
process.on('unhandledRejection', (err) => { ongevangen.push(`unhandledRejection: ${err?.stack || err}`); });

// ── Elke fout die de eigen client geeft, met de methode en het kanaal (ook als een handler hem stil wegvangt) ──
const clientFouten = []; // { methode, code, kanaal, stapel }
function wikkelClient(client) {
  const naamruimte = (ns, doel) => new Proxy(doel, {
    get(t, methode) {
      const f = t[methode];
      if (typeof f !== 'function') return f;
      return (args = {}) => {
        const stapel = new Error().stack.split('\n').slice(2, 9).join('\n');
        return Promise.resolve().then(() => f(args)).catch((err) => {
          clientFouten.push({ methode: `${ns}.${String(methode)}`, code: err?.data?.error || err?.message, kanaal: args?.channel ?? args?.channel_id, stapel });
          throw err;
        });
      };
    },
  });
  return new Proxy(client, {
    get(t, ns) {
      const doel = t[ns];
      return doel && typeof doel === 'object' && typeof ns === 'string' ? naamruimte(ns, doel) : doel;
    },
  });
}

// ── Een voorbeeld-action_id voor elke RegExp-constraint. Een nieuwe RegExp zonder voorbeeld laat de test falen. ──
const VOORBEELD = {
  [/^(wissel_|ambt_|beurs_koop_)/]: 'wissel_1',
  [/^verbond_(accepteer|weiger)$/]: 'verbond_weiger',
  [/^rk_keuken_(ranzig|greep|gerucht|handlanger|vervalsing|evenement|groot|intrekken)$/]: 'rk_keuken_ranzig',
  [/^rk_deal_(ja|nee)$/]: 'rk_deal_nee',
  [/^gast_vasthouden_\d+$/]: 'gast_vasthouden_0',
  [/^regie_zaak_(boete|titel|vrij)$/]: 'regie_zaak_vrij',
  [/^casino_(naar|inzet|zet)_/]: 'casino_naar_hogerlager',
  [/^claim_(vergeven|vergelden|laten)_/]: 'claim_vergeven_UB',
  [/^handdruk_/]: 'handdruk_UB',
  [/^naslag_/]: 'naslag_ranglijst',
  [/^home_menu_(spel|recht|status|rijk|commandos)$/]: 'home_menu_rijk',
  [/^daag_uit_/]: 'daag_uit_UB',
  [/^bede_(inwillig|weiger)$/]: 'bede_weiger',
  [/^wapen_koop_/]: 'wapen_koop_vliegenmepper',
  [/^home_cmd_kies_\d+$/]: 'home_cmd_kies_0',
  [/^verhoor_gok_/]: 'verhoor_gok_UB',
};

// Wat het lid kiest of meestuurt, als de knop dat heeft (anders een kale knop met value '1').
const KEUZE = {
  wapen_kies: { type: 'static_select', selected_option: { value: 'vliegenmepper' } },
  kanon_inleg: { type: 'static_select', selected_option: { value: '2' } },
  gast_wens: { type: 'static_select', selected_option: { value: 'onbekende_gast' } },
  gast_bekend_kies: { type: 'static_select', selected_option: { value: 'onbekende_gast' } },
  regie_hete_kroket_kies: { type: 'users_select', selected_user: 'UB' },
  home_menu_rijk: { type: 'static_select', selected_option: { value: 'ranglijst' } },
  home_cmd_kies_0: { type: 'static_select', selected_option: { value: 'punten' } },
  daag_uit_UB: { value: 'UB' },
  verhoor_gok_UB: { value: 'UB' },
  gast_vasthouden_0: { value: 'onbekende_gast' },
};

// Waar de knop staat: onder een kanaalbericht (een bord, een stemming, een bede), in een venster, of (de rest) op de Home.
const IN_BERICHT = /^(bamischijf_|veiling_|tribunaal_|wapen_kies$|kanon_inleg$|vetbad_dubbel$|verborgenhand_open$|regie_|verbond_|bede_|verhoor_gok_|claim_|rk_stem_open$|rk_evenement_mee$)/;
const IN_VENSTER = { casino_naar_hogerlager: 'modal_casino', gast_bekend_kies: 'naslag_gasten', rk_keuken_ranzig: 'modal_rk_snipper', rk_deal_nee: 'modal_rk_snipper', rk_snipper_terug: 'modal_rk_keuken_gerucht' };

// Een raidbord dat in de opslag staat, zodat de bordknoppen iets te doen hebben.
const raid = (berichtTs) => ({
  actief: true, hp: 40, maxHp: 51, vijand: { naam: 'De Proefbamischijf' }, berichtTs, kanaal: 'CKANAAL',
  deadlineTs: Date.now() + 2 * 24 * 3600 * 1000, arsenaal: {}, strijders: {}, log: [],
});

// Gisteren een paar berichten in het kanaal: de opstart-inhaalslagen lezen ze via conversations.history.
const GISTER = Math.floor(Date.now() / 1000) - 26 * 3600;
const DAG = new Date(GISTER * 1000).toISOString().slice(0, 10);
const bericht = (sec, user, text, bot = null) => ({
  ts: `${sec}.000100`, kanaal: 'CKANAAL', user, bot, text, blocks: null, thread_ts: null, antwoorden: [], reacties: [],
  bestanden: [], subtype: null, bewerkt: null, weg: false, bron: 'app',
});
const ZAAD = [
  bericht(GISTER, 'UA', 'De kroketten van vandaag waren goud waard'),
  bericht(GISTER + 60, 'UB', 'Mosterd erbij, anders telt het niet'),
  bericht(GISTER + 120, 'UKROKETGOD', 'De Kroket God heeft het gehoord.', { id: 'BKG', naam: 'Kroket God', icoon: null }),
  bericht(GISTER + 180, 'UC', 'Wie gaat er mee naar de frituur?'),
];

const constraints = [];
function voorStart({ schrijf }) {
  // Elke app.action-constraint die index.js registreert (LokaleApp.action is leeg; het register spiegelt hem).
  const { LokaleApp } = require(path.join(repo, 'lib', 'lokaleapp.js'));
  const origineel = LokaleApp.prototype.action;
  LokaleApp.prototype.action = function action(constraint, ...listeners) {
    constraints.push(constraint);
    return origineel.call(this, constraint, ...listeners);
  };
  // De eigen client, gewikkeld: elke fout wordt vastgelegd en daarna gewoon gegooid.
  const eigen = require(path.join(repo, 'lib', 'eigenclient.js'));
  const maak = eigen.maakEigenClient;
  eigen.maakEigenClient = (opts) => wikkelClient(maak(opts));

  schrijf(`kanaal/${DAG}.json`, { berichten: Object.fromEntries(ZAAD.map((m) => [m.ts, m])) });
  schrijf('instellingen.json', { weekendRust: false, stilModus: false, kortafKans: 1, appToegang: 'iedereen' });
}

require('./harnas.js')(async (h) => {
  const { maakNepClient, nieuwViewId } = require(path.join(repo, 'lib', 'appclient.js'));
  const { draaiKeten } = require(path.join(repo, 'lib', 'appregister.js'));
  h.ok(h.stand === 'app' && h.index.app.constructor.name === 'LokaleApp', 'de bot draait in stand app, met een LokaleApp');
  h.schrijf('scores.json', { UA: 60, UB: 40, UC: 10, UD: 10, UE: 10, UF: 10 });

  // ── De opstart-inhaalslagen tegen de eigen client ──
  // backfillActiviteitUitSlack liep al bij de start (de seed heeft geseede klokken), en draait hier nog eens via het dashboard.
  const wachtOpLog = async (re, ms = 20_000) => {
    const start = Date.now();
    while (Date.now() - start < ms) { const r = log.find((l) => re.test(l)); if (r) return r; await h.wacht(200); }
    return null;
  };
  const activiteit = await wachtOpLog(/Activiteit-backfill uit \d+ berichten/);
  h.ok(!!activiteit && Number(activiteit.match(/uit (\d+) berichten/)[1]) >= ZAAD.length,
    `backfillActiviteitUitSlack bij de start leest het eigen kanaal (${activiteit?.trim() || 'niets gelogd'})`);
  const klok = h.lees('activiteit.json');
  const verwacht = Object.fromEntries(ZAAD.filter((m) => !m.bot).map((m) => [m.user, Math.round(parseFloat(m.ts) * 1000)]));
  h.ok(Object.entries(verwacht).every(([id, ms]) => !klok[id]?.geseed && klok[id]?.laatsteBericht === ms),
    `de activiteitsklok van ${Object.keys(verwacht).join(', ')} komt uit hun berichten in het eigen kanaal`);
  const opnieuw = await h.index.voerDashboardActie('activiteitBackfill');
  h.ok(/^Klok herbouwd uit \d+ berichten/.test(opnieuw), `de dashboardactie activiteitBackfill tegen de eigen client (${opnieuw.split('\n')[0]})`);
  // backfillArchiefUitSlack draait alleen bij een leeg archief; bij de start stonden de eerste posts van de bot er al
  // in. Dus: het archief leeg, en de inhaalslag nog eens.
  const archief = require(path.join(repo, 'lib', 'archief.js'));
  fs.writeFileSync(process.env.KROKET_ARCHIEF_PAD, '');
  archief.laadArchief({ stil: true });
  const uitArchief = await h.index.backfillArchiefUitSlack(h.client);
  const archiefTekst = fs.readFileSync(process.env.KROKET_ARCHIEF_PAD, 'utf8');
  h.ok(uitArchief?.opgetekend >= ZAAD.length && ZAAD.every((m) => archiefTekst.includes(m.text)),
    `backfillArchiefUitSlack vult een leeg archief uit conversations.history van de eigen client (${uitArchief?.opgetekend ?? 'niets'} uitspraken)`);

  // ── Een cron-tik van de regie, tegen de eigen client ──
  const keuze = await h.index.regieTik(h.client, { forceer: true });
  h.ok(true, `regieTik (geforceerd) liep: ${keuze ? keuze.ingreep.id : 'geen ingreep binnen de plafonds'}`);

  // ── Elke app.action-constraint, één klik van UA ──
  h.ok(constraints.length > 0 && constraints.length === h.index.appRegister.aantal().acties,
    `alle ${constraints.length} app.action-registraties staan in het register (${h.index.appRegister.aantal().acties})`);
  const bord = await h.client.chat.postMessage({ channel: 'CKANAAL', text: 'Het raidbord, voor de brede test' });
  h.schrijf('bamischijf.json', raid(bord.ts));
  const berichtBody = () => {
    const m = h.opslag.slackVorm(h.opslag.haal(bord.ts));
    return { channel: { id: 'CKANAAL' }, message: m, container: { type: 'message', message_ts: m.ts, channel_id: 'CKANAAL', is_ephemeral: false } };
  };
  const vensterBody = (type, callbackId = '') => {
    const id = nieuwViewId();
    return { view: { id, type, callback_id: callbackId, private_metadata: '', blocks: [], hash: `h-${id}`, state: { values: {} } },
      container: { type: 'view', view_id: id } };
  };

  const geklikt = new Set();
  for (const c of constraints) {
    const id = typeof c === 'string' ? c : c instanceof RegExp ? VOORBEELD[c] : c.action_id;
    if (!id || (c instanceof RegExp && !c.test(id))) { h.ok(false, `geen passend voorbeeld voor de constraint ${String(c)}`); continue; }
    if (geklikt.has(id)) continue; // dubbele registratie van dezelfde id: de ketens draaien hieronder allemaal
    geklikt.add(id);
    const action = { action_id: id, block_id: 'brede_test', type: 'button', value: '1', action_ts: `${Date.now() / 1000}`, ...KEUZE[id] };
    const plek = IN_VENSTER[id] ? vensterBody('modal', IN_VENSTER[id]) : IN_BERICHT.test(id) ? berichtBody() : vensterBody('home');
    const body = { type: 'block_actions', user: { id: 'UA' }, team: { id: 'TKG' }, trigger_id: `app.${id}`, ...plek, actions: [action] };
    const { client, effecten } = maakNepClient(h.client, 'UA');
    const respond = async (m) => { effecten.push({ soort: 'melding', ...(typeof m === 'string' ? { text: m } : m) }); };
    const args = { ack: async () => {}, body, action, payload: action, view: body.view, client, respond,
      context: { botUserId: h.botUserId, teamId: 'TKG' }, logger: console };
    const voor = { log: log.length, client: clientFouten.length, ongevangen: ongevangen.length };
    const ketens = h.index.appRegister.acties(id, action.block_id);
    let fout = null;
    let traag = false;
    const klaar = (async () => { for (const keten of ketens) await draaiKeten(keten, args); })().catch((err) => { fout = err; });
    await Promise.race([klaar, h.wacht(20_000).then(() => { traag = true; })]);
    const nieuweLog = log.slice(voor.log).filter((l) => /unknown_method|channel_not_found|kent \S+ niet/.test(l));
    const nieuweClient = clientFouten.slice(voor.client).filter((f) => ['unknown_method', 'channel_not_found'].includes(f.code));
    const soorten = [...new Set(effecten.map((e) => e.soort))].join(', ') || 'stil';
    h.ok(!fout && !nieuweLog.length && !nieuweClient.length && ongevangen.length === voor.ongevangen,
      `${id}${typeof c === 'string' ? '' : ` (${String(c)})`}: ${fout ? `gooit ${fout?.stack || fout}` : traag ? 'loopt nog na 20 s' : soorten}`
      + `${nieuweLog.length ? ` · log: ${nieuweLog.join(' | ')}` : ''}${nieuweClient.length ? ` · client: ${nieuweClient.map((f) => `${f.methode} ${f.code}`).join(', ')}` : ''}`);
  }

  // Wat de handlers nog op de achtergrond doen (een fluistering, een Home), krijgt even de tijd.
  await h.wacht(3000);

  // ── Over de hele run ──
  h.ok(ongevangen.length === 0, `geen uncaughtException of unhandledRejection${ongevangen.length ? `: ${ongevangen.join(' || ')}` : ''}`);
  const onbekend = log.filter((l) => /unknown_method|Eigen client kent \S+ niet/.test(l));
  h.ok(onbekend.length === 0 && !clientFouten.some((f) => f.code === 'unknown_method'),
    `geen unknown_method in de log of van de eigen client${onbekend.length ? `: ${onbekend.join(' | ')}` : ''}`);
  // Een functie voor het testkanaal (bruin-schaap, alleen in Slack) mag channel_not_found krijgen.
  const testkanaal = (f) => /TestKanaal|testkanaal|proef/i.test(f.stapel);
  const kanaalFouten = clientFouten.filter((f) => f.code === 'channel_not_found' && !testkanaal(f));
  const kanaalLog = log.filter((l) => /channel_not_found/.test(l));
  h.ok(kanaalFouten.length === 0 && kanaalLog.length === 0,
    `geen channel_not_found buiten het testkanaal${kanaalFouten.length || kanaalLog.length
      ? `: ${[...kanaalLog, ...kanaalFouten.map((f) => `${f.methode} (${f.kanaal}) ${f.stapel.split('\n')[0].trim()}`)].join(' | ')}` : ''}`);
  const overig = clientFouten.filter((f) => !['unknown_method', 'channel_not_found'].includes(f.code));
  if (overig.length) {
    const tel = {};
    for (const f of overig) tel[`${f.methode} ${f.code}`] = (tel[`${f.methode} ${f.code}`] || 0) + 1;
    console.log(`   (andere fouten van de eigen client, ter info: ${Object.entries(tel).map(([k, n]) => `${k} ×${n}`).join(', ')})`);
  }
}, { stand: 'app', voorStart });
