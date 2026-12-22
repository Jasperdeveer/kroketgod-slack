// Brede rooktest in stand 'app' (zonder Slack): elke app.action-constraint uit het register één keer, met een klik
// van seedlid UA, zoals de app-server hem draait (lib/appserver.js dispatch: de nep-client van fase 1 rond de eigen
// client, een body zoals Slack hem stuurt). Waar een handler een bord of state nodig heeft, mag hij netjes weigeren.
// Ook een cron-tik van de regie en de opstart-inhaalslagen (backfillActiviteitUitSlack, backfillArchiefUitSlack)
// tegen de eigen client.
// Wat de test eist: geen onafgevangen fouten (een handler die gooit, een uncaughtException of unhandledRejection),
// geen unknown_method en geen channel_not_found, in de log en in de antwoorden van de eigen client. Een
// channel_not_found mag alleen bij een functie voor het testkanaal (bruin-schaap bestaat alleen in Slack).
// Tot slot een wandeling door de keuken van de Rotte Kroket in De Tempel, via de app-server (poort 3002) zoals de telefoon
// hem doet: het venster openen vanaf de Home of een kanaalbericht, elke keukenactie met zijn knop en (waar hij er een
// heeft) zijn formulier, het antwoord als effect `update` van hetzelfde venster, en in appberichten.json geen bericht dat
// alleen de verrader of de handlanger kreeg.
// Draaien: `node scripts/rooktest/stand-app-breed.js` (vanuit de repo-root). Niet naast een andere rooktest in stand
// app: de LokaleApp luistert op poort 3001, de app-server op 3002.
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

  // ── De keuken van de Rotte Kroket in De Tempel: UA is de verrader, UB wordt zijn handlanger ──
  // De keuken staat open van maandag tot donderdag 14:00 van de week van de ronde. De klok springt daarom naar maandag
  // 10:00 van volgende week en gaat daarna alleen vooruit (achteruit zou de limiter laten wachten): dit staat als laatste.
  {
    const { amsMoment, maandagVan } = require(path.join(repo, 'lib', 'rottekroket.js'));
    const Echte = Date;
    const maandag = maandagVan(Echte.now() + 7 * 86_400_000);
    let verschil = amsMoment(maandag, 10, 0) - Echte.now();
    const nu = () => Echte.now() + verschil;
    globalThis.Date = new Proxy(Echte, {
      construct: (t, args, nt) => Reflect.construct(t, args.length ? args : [nu()], nt),
      apply: () => new Echte(nu()).toString(),
      get: (t, k, r) => (k === 'now' ? nu : Reflect.get(t, k, r)),
    });
    const naar = (dag, uur, minuut) => {
      const doel = amsMoment(dag, uur, minuut);
      if (doel > nu()) verschil += doel - nu();
    };
    const dinsdag = new Echte(Date.parse(`${maandag}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const LEDEN = ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'];
    // Een ronde zoals de trekking hem maakt, met UA als verrader; elke actie begint met een verse ronde (anders zijn het
    // bederf en de twee acties per dag snel op).
    const verseRonde = () => h.index.rkBewaar({ telling: {}, overgeslagen: null, hintgeheugen: [], geschiedenis: [], ronde: {
      maandag, getrokkenTs: amsMoment(maandag, 9, 0), handmatig: true, verrader: 'UA', doel: 'gele-kaart', verdachten: LEDEN,
      kring: ['UA', 'UC', 'UD'], hints: { 3: 'UE', 4: 'UF' },
      snippers: { UA: { soort: 'leeg' }, UB: { soort: 'aangebrand' }, UC: { soort: 'niet', over: 'UF' }, UD: { soort: 'niet', over: 'UF' }, UE: { soort: 'niet', over: 'UF' }, UF: { soort: 'niet', over: 'UE' } },
      aanwijzingen: [], geopend: [], herinnerd: [], stembord: null, stemmen: {}, inzetten: {}, tussenstanden: [],
      sabotages: [], ranzigVet: false, geleKaarten: [], deals: [], handlanger: null, handlangerUit: false, vervalsing: null, evenement: null,
      momentopname: { tellers: {}, vijandActief: true }, uitgesloten: false, onthuld: false, afgeblazen: false, onthullingTekst: null, onthullingGepost: false,
    } });
    h.schrijf('vetpot.json', { pot: 30, geopend: true });
    h.schrijf('verbanning.json', {});
    h.schrijf('bamischijf.json', raid(bord.ts));
    const sessies = Object.fromEntries(['UA', 'UB'].map((id) => [id, require(path.join(repo, 'lib', 'appsessies.js')).maakSessie(id).sessie]));
    const api = async (id, pad, body) => {
      const r = await fetch(`http://127.0.0.1:3002/app/api/${pad}`, body === undefined ? { headers: { cookie: `kg_sessie=${sessies[id]}` } } : {
        method: 'POST', headers: { origin: 'http://localhost:3002', cookie: `kg_sessie=${sessies[id]}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: r.status, ...(await r.json().catch(() => ({}))) };
    };
    // Elk interactief element in een view, met het block_id van zijn blok.
    const elementen = (blocks) => {
      const uit = [];
      const loop = (x, blockId) => {
        if (Array.isArray(x)) { x.forEach((y) => loop(y, blockId)); return; }
        if (!x || typeof x !== 'object') return;
        const id = x.block_id ?? blockId;
        if (typeof x.action_id === 'string') uit.push({ ...x, block_id: id });
        for (const v of Object.values(x)) if (v && typeof v === 'object') loop(v, id);
      };
      loop(blocks);
      return uit;
    };
    const tekst = (view) => JSON.stringify(view?.blocks || []);
    const knop = (view, id) => elementen(view?.blocks).find((e) => e.action_id === id);
    const druk = (e) => ({ action_id: e.action_id, type: e.type, ...(e.block_id && { block_id: e.block_id }), ...(e.value !== undefined && { value: e.value }) });
    const effect = (antwoord, soort) => (antwoord.effecten || []).find((e) => e.soort === soort);
    // Het venster vanaf de Home: de knop "Uw snipper" uit de Home zoals de app-server hem toonde.
    const openVanafHome = async (id) => {
      const home = await api(id, 'home');
      const homeView = effect(home, 'home')?.view;
      const e = knop(homeView, 'rk_snipper_open');
      const a = e ? await api(id, 'actie', { schermId: 'home', action: druk(e) }) : {};
      return effect(a, 'open');
    };
    const leesPostvak = () => { try { return h.lees('appberichten.json') || {}; } catch { return {}; } }; // nog geen bericht: nog geen bestand
    const postvakVoor = leesPostvak();
    const ids = (lid) => new Set((postvakVoor[lid] || []).map((b) => b.id));

    // Een actie met alleen een knop (ranzig vet, een greep), of met knop en formulier. Geeft wat er misging, of null.
    const keukenActie = async (actie, waarden) => {
      verseRonde();
      const venster = await openVanafHome('UA');
      if (!venster?.schermId || !tekst(venster.view).includes('*De keuken*')) return `geen venster met de keuken (${tekst(venster?.view).slice(0, 200)})`;
      const e = knop(venster.view, `rk_keuken_${actie}`);
      if (!e) return `geen knop rk_keuken_${actie} (${elementen(venster.view.blocks).map((x) => x.action_id)})`;
      const klik = await api('UA', 'actie', { schermId: venster.schermId, action: druk(e) });
      const na = effect(klik, 'update');
      if (!na || na.schermId !== venster.schermId || (klik.effecten || []).some((x) => ['open', 'melding', 'push'].includes(x.soort))) return `de klik gaf geen update van hetzelfde venster (${klik.status} ${JSON.stringify(klik.effecten?.map((x) => x.soort))})`;
      if (!waarden) return tekst(na.view).includes('Het is gedaan') ? null : `de klik deed niets (${tekst(na.view).slice(0, 300)})`;
      if (na.view?.callback_id !== `modal_rk_keuken_${actie}`) return `de klik toonde geen formulier (${na.view?.callback_id})`;
      const state = waarden(na.view);
      const verstuurd = await api('UA', 'venster', { schermId: venster.schermId, state });
      const klaar = effect(verstuurd, 'update');
      if (!klaar || klaar.schermId !== venster.schermId || klaar.view?.callback_id !== 'modal_rk_snipper' || !tekst(klaar.view).includes('Het is gedaan')) {
        return `het formulier gaf geen update met "Het is gedaan" (${verstuurd.status} ${JSON.stringify(verstuurd.fouten || verstuurd.fout || '')} ${tekst(klaar?.view).slice(0, 300)})`;
      }
      return null;
    };
    const kies = (blok, kiesOptie = (opties) => opties[0]) => (view) => {
      const veld = elementen(view.blocks).find((x) => x.action_id === blok);
      return { [veld.block_id]: { [blok]: { type: veld.type, selected_option: kiesOptie(veld.options) } } };
    };
    const tikst = (blok, value) => (view) => ({ [elementen(view.blocks).find((x) => x.action_id === blok).block_id]: { [blok]: { type: 'plain_text_input', value } } });
    const GERUCHT = 'Het vet borrelt verdacht vandaag.';
    const stappen = [
      ['ranzig', null],
      ['greep', null],
      ['gerucht', tikst('rk_gerucht_tekst', GERUCHT)],
      ['vervalsing', kies('rk_keuken_keuze', (o) => o.find((x) => x.value === 'UC'))],
      ['evenement', (view) => ({ ...kies('rk_keuken_uur')(view), ...kies('rk_keuken_vorm')(view) })],
      ['groot', kies('rk_keuken_keuze', (o) => o.find((x) => x.value === 'winkel'))],
    ];
    let minuut = 0;
    for (const [actie, waarden] of stappen) {
      naar(maandag, 10, (minuut += 5));
      const fout = await keukenActie(actie, waarden);
      h.ok(fout === null, `De Tempel, de keuken: ${actie} met knop${waarden ? ' en formulier' : ''}, beantwoord als update van het venster${fout ? ` (${fout})` : ''}`);
    }
    // Een deal: aanbieden (knop en formulier), intrekken (een knop), en opnieuw; om 12:00 meldt de klok hem.
    naar(maandag, 11, 0);
    const dealFout = await keukenActie('handlanger', kies('rk_keuken_keuze', (o) => o.find((x) => x.value === 'UB')));
    h.ok(dealFout === null, `De Tempel, de keuken: een deal voor UB met knop en formulier${dealFout ? ` (${dealFout})` : ''}`);
    const vIn = await openVanafHome('UA');
    const intrekken = knop(vIn?.view, 'rk_keuken_intrekken');
    const ingetrokken = intrekken ? await api('UA', 'actie', { schermId: vIn.schermId, action: druk(intrekken) }) : {};
    h.ok(effect(ingetrokken, 'update')?.schermId === vIn?.schermId && h.index.rkStaat().ronde.deals[0]?.status === 'ingetrokken',
      'De Tempel, de keuken: de deal intrekken met zijn knop, beantwoord als update van het venster');
    const opnieuw = await keukenActie('handlanger', kies('rk_keuken_keuze', (o) => o.find((x) => x.value === 'UB')));
    h.ok(opnieuw === null, `De Tempel, de keuken: de deal opnieuw, op een verse ronde${opnieuw ? ` (${opnieuw})` : ''}`);
    naar(maandag, 12, 0);
    const melding = await h.index.rotteKroketTik(h.client, { nu: amsMoment(maandag, 12, 0) });
    const post = h.botBerichten().filter((m) => /Onder één snipper ligt een deal/.test(m.text || '')).at(-1);
    h.ok(melding.includes('melding') && !!post, `om 12:00 de melding in het kanaal (${JSON.stringify(melding)}; de verse ronde had nog geen stembord)`);
    // UB opent zijn venster vanaf die post, zegt ja, en gebruikt zijn ene gunst: een gerucht.
    const knopInPost = post && elementen(h.opslag.haal(post.ts).blocks).find((e) => e.action_id === 'rk_snipper_open');
    const vUB = effect(knopInPost ? await api('UB', 'actie', { bron: 'bericht', ts: post.ts, action: druk(knopInPost) }) : {}, 'open');
    const ja = knop(vUB?.view, 'rk_deal_ja');
    const naJa = effect(ja ? await api('UB', 'actie', { schermId: vUB.schermId, action: druk(ja) }) : {}, 'update');
    h.ok(naJa?.schermId === vUB?.schermId && tekst(naJa.view).includes('U bent handlanger van de Rotte Kroket') && h.index.rkStaat().ronde.handlanger === 'UB',
      'De Tempel: UB opent zijn venster vanaf de melding en zegt ja; het antwoord is een update van dat venster');
    const geruchtKnop = knop(naJa?.view, 'rk_keuken_gerucht');
    const form = effect(geruchtKnop ? await api('UB', 'actie', { schermId: vUB.schermId, action: druk(geruchtKnop) }) : {}, 'update');
    const gunst = form?.view?.callback_id === 'modal_rk_keuken_gerucht'
      ? effect(await api('UB', 'venster', { schermId: vUB.schermId, state: tikst('rk_gerucht_tekst', GERUCHT)(form.view) }), 'update') : null;
    h.ok(gunst?.schermId === vUB?.schermId && tekst(gunst.view).includes('Uw ene gunst is gebruikt.') && h.index.rkStaat().ronde.sabotages.some((x) => x.door === 'handlanger'),
      'De Tempel: de handlanger strooit een gerucht met knop en formulier, beantwoord als update van zijn venster');
    // Het postvak: wat de verrader of de handlanger erbij kreeg, kreeg een gewoon lid ook; en niets noemt de keuken.
    await h.wacht(1000);
    const postvak = leesPostvak();
    const nieuw = (lid) => (postvak[lid] || []).filter((b) => !ids(lid).has(b.id)).map((b) => b.text);
    const alleenRol = ['UA', 'UB'].flatMap((lid) => nieuw(lid).filter((t) => !nieuw('UC').includes(t)).map((t) => `${lid}: ${t}`));
    const keukenWoorden = LEDEN.flatMap((lid) => nieuw(lid).filter((t) => /keuken|handlanger|Het is gedaan|deal voor|gunst/i.test(t)).map((t) => `${lid}: ${t}`));
    h.ok(alleenRol.length === 0 && keukenWoorden.length === 0,
      `De Tempel: in appberichten.json geen bericht dat alleen de verrader of de handlanger kreeg, en geen bericht over de keuken${[...alleenRol, ...keukenWoorden].map((x) => `\n  ${x.slice(0, 200)}`).join('')}`);
  }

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
}, { stand: 'app', voorStart, env: { APP_BASIS_URL: 'http://localhost:3002' } });
