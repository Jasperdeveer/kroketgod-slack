// Rooktest-harnas: de echte index.js met een nep-Slack, een nep-R2 en een eigen tijdelijke statemap.
// Gebruik, in een eigen script (zie regie-geraamte.js en README.md):
//   require('./harnas.js')(async (h) => { ... h.ok(voorwaarde, 'omschrijving'); });
// Het harnas start de bot, wacht tot de opstart klaar is, draait jouw functie en sluit af met exitcode
// 0 als elke `ok` slaagde, anders 1.
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');

module.exports = async function harnas(test, { opstartMs = 2500 } = {}) {
  const repo = path.join(__dirname, '..', '..');
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'rooktest-state-'));
  const uitmap = fs.mkdtempSync(path.join(os.tmpdir(), 'rooktest-uit-'));
  process.on('exit', () => { for (const d of [state, uitmap]) fs.rmSync(d, { recursive: true, force: true }); });
  const seed = path.join(__dirname, 'seed-state');
  for (const f of fs.readdirSync(seed)) fs.copyFileSync(path.join(seed, f), path.join(state, f));

  Object.assign(process.env, {
    KROKET_STATE_DIR: state, KROKET_ROOKTEST: '1', SLACK_BOT_TOKEN: 'xoxb-nep', SLACK_APP_TOKEN: 'xapp-nep', SLACK_SIGNING_SECRET: 'nep',
    KROKET_ARCHIEF_PAD: path.join(state, 'grootarchief.ndjson'), SLACK_CHANNEL_ID: 'CKANAAL', KROKET_EMOJI_VERTRAGING_MS: '0',
    GROQ_BASE_URL: 'http://127.0.0.1:9', // groq-sdk leest dit: verbinding geweigerd, geen netwerk
    GEMINI_API_KEY: '', GEMINI_API_KEYS: '', GROQ_API_KEY: 'gsk-nep-ongeldig', OPENROUTER_API_KEY: '', CEREBRAS_API_KEY: '',
    SAMBANOVA_API_KEY: '', HF_API_TOKEN: '', IMGBB_API_KEY: '', CLOUDFLARE_API_TOKEN: '', CF_AI_TOKEN: '', DASHBOARD_TOKEN: 'nep',
    R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'geheim', R2_BUCKET: 'emmer', R2_PUBLIC_URL: 'https://beeld.voorbeeld.nl',
    APP_BASIS_URL: '', // de iPhone-app (poort 3002) blijft uit
  });

  // Nep-R2: elke PUT naar *.r2.cloudflarestorage.com lukt, en het bestand komt in de uitmap. De rest faalt.
  const r2 = [];
  const fetchPad = require.resolve('node-fetch', { paths: [repo] });
  const nepFetch = async (url, opts = {}) => {
    if (schakel.fetch) { const r = await schakel.fetch(String(url), opts); if (r) return r; } // per test een eigen antwoord
    if (/r2\.cloudflarestorage\.com/.test(String(url)) && opts.method === 'PUT') {
      r2.push({ url: String(url), bytes: opts.body.length });
      fs.writeFileSync(path.join(uitmap, `r2-${r2.length}.gif`), opts.body);
      return { ok: true, status: 200, headers: { get: () => '' }, json: async () => ({}), text: async () => '' };
    }
    throw new Error('geen netwerk in de rooktest');
  };
  require.cache[fetchPad] = { id: fetchPad, filename: fetchPad, loaded: true, exports: Object.assign(nepFetch, { default: nepFetch }) };

  // Geen echte crons: een minuut-cron (poll sluiten, regieKlok) die midden in een test afgaat, gaf de zeldzame fout in regie-macht.
  const cronPad = require.resolve('node-cron', { paths: [repo] });
  const nepTaak = { start() {}, stop() {}, destroy() {}, getNextRun: () => null };
  require.cache[cronPad] = { id: cronPad, filename: cronPad, loaded: true, exports: { schedule: () => nepTaak, validate: () => true } };

  const posts = [];
  const updates = [];
  const ephemeral = []; // chat.postEphemeral: { user, text }
  const views = []; // client.views.* aanroepen: { fn, args }
  const reactiesGezet = []; // reactions.add aanroepen: { name, timestamp, ... }
  const uploads = []; // files.uploadV2: { kanaal, thread, filename, buf, tekst, id, ts }
  const handlers = { action: [], command: {}, event: {}, view: [] };
  let tsTeller = 1000;
  const schakel = { faalPost: false, faalUpload: false, reacties: [], historie: null, emoji: null }; // reacties: [{ name, users }] voor reactions.get
  // emoji: wat emoji.list teruggeeft (naam → URL), of een functie die zo'n object geeft of gooit (een kapotte emoji.list).
  // faalPost true: chat.postMessage gooit (een mislukte Slack-post); een functie: gooit als die voor deze args true geeft.
  const faalt = (args) => (typeof schakel.faalPost === 'function' ? schakel.faalPost(args) : schakel.faalPost);
  // faalUpload: hetzelfde voor files.uploadV2. historie(fn, args): eigen antwoord voor conversations.history/replies
  // (geef niets terug voor het standaardantwoord: de uploads van het harnas als berichten, nieuwste eerst).
  const faaltUpload = (args) => (typeof schakel.faalUpload === 'function' ? schakel.faalUpload(args) : schakel.faalUpload);
  const client = new Proxy({}, { get: (_, ns) => new Proxy({}, { get: (_, fn) => async (args = {}) => {
    if (ns === 'chat' && fn === 'postMessage' && faalt(args)) throw new Error('nep-429: post mislukt');
    if (ns === 'chat' && fn === 'postMessage') posts.push({ text: args.text, blocks: args.blocks, thread: args.thread_ts || null, ts: String(++tsTeller), kanaal: args.channel });
    if (ns === 'chat' && fn === 'update') updates.push(args);
    if (ns === 'chat' && fn === 'postEphemeral') ephemeral.push({ user: args.user, text: args.text });
    if (ns === 'views') views.push({ fn, args });
    if (ns === 'reactions' && fn === 'add') reactiesGezet.push(args);
    if (ns === 'reactions' && fn === 'get') return { ok: true, message: { reactions: schakel.reacties || [] } };
    if (ns === 'emoji' && fn === 'list') return { ok: true, emoji: (typeof schakel.emoji === 'function' ? schakel.emoji() : schakel.emoji) || {} };
    if (ns === 'files' && fn === 'uploadV2') {
      if (faaltUpload(args)) throw new Error('nep-500: upload mislukt');
      const u = { kanaal: args.channel_id, thread: args.thread_ts || null, filename: args.filename, buf: args.file, tekst: args.initial_comment || '', id: `F${uploads.length + 1}`, ts: String(++tsTeller) };
      uploads.push(u);
      return { ok: true, files: [{ ok: true, files: [{ id: u.id, name: u.filename }] }] };
    }
    if (ns === 'conversations' && (fn === 'history' || fn === 'replies')) {
      const eigen = schakel.historie ? await schakel.historie(fn, args) : null;
      if (eigen) return eigen;
      const messages = uploads.filter((u) => u.kanaal === args.channel && (fn === 'replies' ? u.thread === args.ts : !u.thread))
        .map((u) => ({ ts: u.ts, bot_id: 'BBOT', text: u.tekst, files: [{ id: u.id, name: u.filename }] })).reverse();
      return { ok: true, messages, response_metadata: {} };
    }
    return { ok: true, ts: String(tsTeller), channel: 'CKANAAL', user_id: 'UBOT', view: { id: 'V1' }, members: ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'], channels: [], user: { profile: {} }, response_metadata: {} };
  } }) });
  class App {
    constructor() { this.client = client; }
    action(id, fn) { handlers.action.push([id, fn]); }
    command(naam, fn) { handlers.command[naam] = fn; }
    event(naam, fn) { (handlers.event[naam] ||= []).push(fn); }
    view(id, fn) { handlers.view.push([id, fn]); }
    shortcut() {} options() {} message() {} use() {} error() {}
    async start() {} async stop() {}
  }
  // De iPhone-app maakt bij het laden een eigen WebClient (inloggen, token intrekken); hier zonder netwerk.
  class WebClient {
    constructor() {
      const nee = async () => { throw new Error('geen netwerk in de rooktest'); };
      this.auth = { revoke: nee };
      this.oauth = { v2: { access: nee } };
    }
  }
  const boltPad = require.resolve('@slack/bolt', { paths: [repo] });
  require.cache[boltPad] = { id: boltPad, filename: boltPad, loaded: true, exports: { App, LogLevel: {}, webApi: { WebClient } } };

  const lees = (f) => JSON.parse(fs.readFileSync(path.join(state, f), 'utf8'));
  const schrijf = (f, d) => fs.writeFileSync(path.join(state, f), JSON.stringify(d));
  const actie = (id) => handlers.action.find(([k]) => (k instanceof RegExp ? k.test(id) : k === id))[1];
  const body = (user, extra = {}) => ({ user: { id: user }, channel: { id: 'CKANAAL' }, container: { type: 'message' }, actions: [{}], ...extra });
  const klik = (id, user, extra = {}, bodyExtra = {}) => actie(id)({ ack: async () => {}, body: body(user, bodyExtra), action: { action_id: id, ...extra }, client });
  // Draait `/kroketgod <tekst>` als dit lid en geeft het antwoord terug (een commando werkt alleen in kroket-illuminati).
  // Elk respond-argument komt ook als { text, blocks, response_type } in `antwoorden`.
  const antwoorden = [];
  async function commando(user, text) {
    let antwoord = '';
    await handlers.command['/kroketgod']({ command: { user_id: user, text, channel_id: 'CKANAAL', channel_name: 'kroket-illuminati', trigger_id: 't' },
      ack: async () => {}, respond: async (r) => {
        antwoorden.push(typeof r === 'string' ? { text: r, blocks: undefined, response_type: undefined } : { text: r.text, blocks: r.blocks, response_type: r.response_type });
        antwoord += (typeof r === 'string' ? r : r.text) + '\n';
      }, client });
    return antwoord;
  }
  // Draait elke handler die met `app.event(naam, fn)` is geregistreerd, met { event, client, ack } (gebeurtenis('message', { user, text, channel, ts })).
  const gebeurtenis = async (naam, event) => { for (const fn of handlers.event[naam] || []) await fn({ event, client, ack: async () => {} }); };
  // Dient een modal in als dit lid (`app.view(callbackId, fn)`) en geeft terug waarmee de handler `ack` aanriep, bv. { response_action: 'errors', ... }.
  async function verstuur(callbackId, user, values) {
    const fn = handlers.view.find(([k]) => (k instanceof RegExp ? k.test(callbackId) : k === callbackId))[1];
    let antwoord;
    await fn({ ack: async (r) => { antwoord = r; return r; }, body: { user: { id: user }, view: { callback_id: callbackId, state: { values }, private_metadata: '' } },
      view: { callback_id: callbackId, state: { values } }, client });
    return antwoord;
  }
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  const ok = (cond, wat) => { console.log(`${cond ? '✔' : '✖'} ${wat}`); if (!cond) process.exitCode = 1; };

  // index.js exporteert alleen onder KROKET_ROOKTEST (zie het eind van het regie-blok).
  const index = require(path.join(repo, 'index.js'));
  await wacht(opstartMs);
  try {
    await test({ klik, verstuur, commando, antwoorden, lees, schrijf, posts, updates, ephemeral, views, reactiesGezet, uploads, ok, wacht, client, index, state, uitmap, r2, handlers, schakel, gebeurtenis });
  } catch (err) { console.error('FOUT', err); process.exitCode = 1; }
  process.exit();
};
