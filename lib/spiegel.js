// ── Spiegel: het eigen kanaal bijhouden in stand 'slack' ─────────────────────
// Slack blijft de bron. Twee lagen schrijven met upsert op ts in de kanaalopslag, zodat de app hetzelfde
// gesprek toont en verder kan als Slack wegvalt (het herstel komt in de spiegeltaken):
//   1. Het schrijfpunt: WebClient.prototype.apiCall en filesUploadV2, omwikkeld vóór `new App` (WebClient
//      bindt zijn methodes bij het maken). Een aanroep met de bot-token gaat eerst naar Slack; lukt die, dan
//      legt de spiegel de uitkomst vast. Gaat de aanroep over een bericht dat alleen in de app staat, dan
//      voert de eigen client hem uit en hoort Slack er niets van.
//   2. De middleware: alles wat Slack stuurt, ook de eigen berichten van de bot. Bolt draait daarvoor met
//      ignoreSelf: false, en Bolts eigen ignoreSelf komt direct na deze middleware.
// Een fout bij het vastleggen wordt alleen gelogd: het antwoord van Slack gaat altijd ongewijzigd terug, en
// de middleware roept altijd next() aan. Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §3.

'use strict';

const { slackFout, mimeVan } = require('./eigenclient.js');
const { reageer } = require('./standaardemoji.js');

const TS_RE = /^\d{10}\.\d{6}$/;
const VERWACHTING_MS = 30_000;
const GEINSTALLEERD = Symbol.for('kroketgod.spiegel.schrijfpunt');

// Args van een postEphemeral die de app al zelf toont (de app-client stuurt een kopie naar Slack): geen postvak.
const zonderPostvak = new WeakSet();

// Welk veld van de args naar een bestaand bericht wijst, voor elke methode die over een bericht uit de app kan gaan.
const DOEL = {
  'chat.update': 'ts', 'chat.delete': 'ts', 'conversations.replies': 'ts',
  'reactions.add': 'timestamp', 'reactions.get': 'timestamp', 'reactions.remove': 'timestamp', 'pins.add': 'timestamp',
  'chat.postMessage': 'thread_ts', 'files.uploadV2': 'thread_ts',
};

// De message-subtypes die een nieuw bericht zijn (message_changed en message_deleted apart).
const NIEUW = new Set([undefined, 'bot_message', 'thread_broadcast', 'file_share', 'channel_topic']);

const geldigeTs = (ts) => TS_RE.test(String(ts));
const nuTs = () => `${Math.floor(Date.now() / 1000)}.000000`;
const kanaalVan = (args) => args.channel_id || args.channel;
const fout = (wat, e) => console.error(`Spiegel: ${wat} vastleggen mislukt:`, e?.message || e);

// ── Omzetting ────────────────────────────────────────────────────────────────
function botVan(m) {
  if (!m.bot_id && !m.bot_profile && m.subtype !== 'bot_message') return null;
  const i = m.icons || {};
  return {
    id: m.bot_id || m.bot_profile?.id || null,
    naam: m.username || m.bot_profile?.name || null,
    icoon: i.image_48 || i.image_64 || i.image_72 || i.image_36 || i.emoji || null,
  };
}

// Een Slack-bericht (gebeurtenis of history) in de opslagvorm. `antwoorden` en `weg` beheert de opslag zelf.
function uitSlack(msg, kanaalId) {
  const m = msg || {};
  return {
    ts: m.ts,
    kanaal: kanaalId,
    user: m.user || null,
    bot: botVan(m),
    text: m.text ?? '',
    blocks: Array.isArray(m.blocks) && m.blocks.length ? m.blocks : null,
    thread_ts: m.thread_ts && m.thread_ts !== m.ts ? m.thread_ts : null,
    reacties: (m.reactions || []).map((r) => ({ name: r.name, users: [...(r.users || [])] })),
    bestanden: (m.files || []).map((f) => ({ id: f.id, naam: f.name || f.title || null, mime: f.mimetype || null, bytes: f.size ?? null })),
    subtype: m.subtype || null,
    bewerkt: m.edited?.ts || null,
    bron: 'slack',
  };
}

// ── Vastleggen ───────────────────────────────────────────────────────────────
// Upsert op ts zonder iets te wissen wat er al staat: lege velden gaan niet mee. `bot` en `blocks` van een
// bestaand bericht vervangt alleen het schrijfpunt (`gezag`): de args van de bot dragen de persona, de
// gebeurtenis van Slack hoeft die niet te hebben. Zo maakt de volgorde niet uit (Review Focus 1).
// Ook een bestaand bericht zonder bot (bot: null) wordt zonder gezag geen botbericht, en krijgt geen subtype
// bot_message: de middleware haalt de markering weg van een bericht dat de app namens een lid plaatste, en history
// draagt die markering nog. Verandert er niets, dan schrijft legVast niets (het herstel komt elke 10 minuten langs
// dezelfde berichten).
function legVast(opslag, b, { gezag = false } = {}) {
  if (!geldigeTs(b.ts)) return;
  const oud = opslag.haal(b.ts);
  if (!oud) { opslag.zet(b); return; }
  const velden = { ts: b.ts };
  let anders = false;
  for (const [k, v] of Object.entries(b)) {
    if (k === 'bron' || v == null || (Array.isArray(v) && !v.length)) continue;
    if (!gezag && k === 'blocks' && oud.blocks) continue;
    if (!gezag && k === 'bot') continue; // de bot van een bestaand bericht verandert alleen met gezag
    if (!gezag && k === 'subtype' && v === 'bot_message' && !oud.bot) continue;
    velden[k] = v;
    if (JSON.stringify(v) !== JSON.stringify(oud[k])) anders = true;
  }
  if (anders) opslag.zet(velden);
}

function pin(opslag, ts) {
  if (!geldigeTs(ts)) return;
  const pins = opslag.meta().pins || [];
  if (!pins.includes(ts)) opslag.zetMeta({ pins: [...pins, ts] });
}

// meta.slackLeden is alleen ter informatie; zonder lijst (nog geen ledensync) blijft hij weg.
function werkLedenBij(opslag, userId, erbij) {
  const leden = opslag.meta().slackLeden;
  if (!Array.isArray(leden) || !userId || leden.includes(userId) === erbij) return;
  opslag.zetMeta({ slackLeden: erbij ? [...leden, userId] : leden.filter((id) => id !== userId) });
}

// ── Het schrijfpunt ──────────────────────────────────────────────────────────
function installeerSchrijfpunt(WebClient, opties) {
  const proto = WebClient.prototype;
  if (proto.apiCall?.[GEINSTALLEERD]) return proto.apiCall[GEINSTALLEERD];
  const {
    opslag, kanaalId, eigen, botToken,
    postvak = () => {}, heeftApp = () => false, bewaarBestandVanSlack = () => {}, vergeetPush = () => {},
  } = opties;
  const origApiCall = proto.apiCall;
  const origUpload = proto.filesUploadV2;

  const vanBot = (client, args) => !!botToken && (args.token || client?.token) === botToken;
  const veilig = (wat, fn) => { try { fn(); } catch (e) { fout(wat, e); } };

  // Gaat de aanroep over een bericht dat alleen in de app staat? Kan dat niet bepaald worden, dan naar Slack.
  function overAppBericht(methode, args) {
    const veld = DOEL[methode];
    if (!veld || kanaalVan(args) !== kanaalId || !args[veld]) return false;
    try { return opslag.alleenApp(args[veld]); }
    catch (e) { fout(`${methode} (toets op app-bericht)`, e); return false; }
  }

  function postVast(args, res) {
    const m = res?.message || {};
    const ts = res?.ts || m.ts;
    if (!geldigeTs(ts)) return;
    const draad = m.thread_ts || (args.thread_ts && (opslag.haal(args.thread_ts)?.thread_ts || args.thread_ts));
    const b = uitSlack({ ...m, ts, thread_ts: draad || undefined }, kanaalId);
    b.bot = {
      id: b.bot?.id || null,
      naam: args.username || b.bot?.naam || null,
      icoon: args.icon_url || args.icon_emoji || b.bot?.icoon || null,
    };
    if (!b.blocks && Array.isArray(args.blocks) && args.blocks.length) b.blocks = args.blocks;
    if (!b.text && args.text) b.text = String(args.text);
    legVast(opslag, b, { gezag: true });
  }

  function updateVast(args, res) {
    const ts = res?.ts || args.ts;
    const oud = geldigeTs(ts) && opslag.haal(ts);
    if (!oud) return; // message_changed brengt het
    const m = res?.message || {};
    const velden = { bewerkt: m.edited?.ts || nuTs() };
    const text = m.text ?? args.text;
    if (text !== undefined) velden.text = String(text);
    if (Array.isArray(m.blocks) && m.blocks.length) velden.blocks = m.blocks;
    else if (args.blocks !== undefined) velden.blocks = args.blocks;
    else if (args.text !== undefined) velden.blocks = null; // Slack: alleen tekst vervangt ook de blokken
    if (args.username || args.icon_url || args.icon_emoji) {
      velden.bot = {
        id: oud.bot?.id || null,
        naam: args.username || oud.bot?.naam || null,
        icoon: args.icon_url || args.icon_emoji || oud.bot?.icoon || null,
      };
    }
    opslag.werkBij(ts, velden);
  }

  function legUitkomstVast(methode, args, res) {
    switch (methode) {
      case 'chat.postMessage': return postVast(args, res);
      case 'chat.update': return updateVast(args, res);
      case 'chat.delete': return opslag.markeerWeg(args.ts);
      case 'reactions.add': {
        const botUser = opslag.meta().botUserId;
        if (botUser) reageer(opslag, args.timestamp, String(args.name || '').replace(/^:|:$/g, ''), botUser, true);
        return undefined;
      }
      case 'pins.add': return pin(opslag, args.timestamp);
      case 'conversations.setTopic': return opslag.zetMeta({ onderwerp: String(args.topic ?? '') });
      case 'conversations.kick': // en geen pushmeldingen meer op zijn toestellen, niet pas bij zijn volgende vraag aan de app
        werkLedenBij(opslag, args.user, false);
        return vergeetPush(args.user);
      case 'chat.postEphemeral':
        if (!zonderPostvak.has(args) && heeftApp(args.user)) {
          postvak(args.user, { text: args.text, blocks: args.blocks, thread_ts: args.thread_ts });
        }
        return undefined;
      default: return undefined;
    }
  }

  async function apiCall(methode, options) {
    // files.uploadV2 via apiCall: de originele apiCall roept this.filesUploadV2 aan, en die is hieronder omwikkeld.
    if (methode === 'files.uploadV2') return origApiCall.call(this, methode, options);
    const args = options && typeof options === 'object' ? options : {};
    const bot = vanBot(this, args);
    if (overAppBericht(methode, args)) {
      if (!bot) throw slackFout('message_not_found');
      const [ns, naam] = methode.split('.');
      return eigen[ns][naam](args);
    }
    const res = await origApiCall.call(this, methode, options);
    if (bot && kanaalVan(args) === kanaalId) veilig(methode, () => legUitkomstVast(methode, args, res));
    return res;
  }

  async function filesUploadV2(options) {
    const args = options && typeof options === 'object' ? options : {};
    const bot = vanBot(this, args);
    if (overAppBericht('files.uploadV2', args)) {
      if (!bot) throw slackFout('message_not_found');
      return eigen.files.uploadV2(args);
    }
    const res = await origUpload.call(this, options);
    // De bytes komen in de opslag, onder de id van Slack; het bericht zelf brengt de middleware (files[].id).
    if (bot && kanaalVan(args) === kanaalId && Buffer.isBuffer(args.file)) {
      veilig('files.uploadV2', () => {
        const f = res?.files?.[0]?.files?.[0];
        if (!f?.id) return;
        const naam = args.filename || f.name || 'bestand';
        bewaarBestandVanSlack({ id: f.id, naam, mime: mimeVan(naam), buf: args.file });
      });
    }
    return res;
  }

  const handvat = {
    verwijder() {
      if (proto.apiCall === apiCall) proto.apiCall = origApiCall;
      if (proto.filesUploadV2 === filesUploadV2) proto.filesUploadV2 = origUpload;
    },
  };
  apiCall[GEINSTALLEERD] = handvat;
  proto.apiCall = apiCall;
  proto.filesUploadV2 = filesUploadV2;
  return handvat;
}

// ── Verwachting: berichten die de app net namens een lid plaatste ─────────────
// Dezelfde user en dezelfde tekst binnen 30 seconden. Slack schrijft de tekst van de gebeurtenis om: een link wordt
// <https://…> of <https://…|label> (een mailadres <mailto:…|…>) en &, < en > worden ontsnapt. Beide kanten gaan
// daarom door dezelfde vorm: een link wordt zijn label (of het adres), en entiteiten worden opgelost tot er niets
// meer verandert. Zonder lid (een lege userId) is er geen verwachting.
const LINK_RE = /<((?:https?|mailto):[^|>\s]*)(?:\|([^>]*))?>/g;
function vergelijkVorm(t) {
  let uit = String(t ?? '').replace(LINK_RE, (_, adres, label) => label ?? adres.replace(/^mailto:/, ''));
  for (let i = 0; i < 5; i++) {
    const volgende = uit.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    if (volgende === uit) break;
    uit = volgende;
  }
  return uit.trim();
}

function maakVerwachting({ nu = Date.now } = {}) {
  let lijst = [];
  const ruimOp = () => { const t = nu(); lijst = lijst.filter((v) => t - v.op <= VERWACHTING_MS); };
  return {
    zet(userId, tekst) {
      if (!userId || typeof userId !== 'string') return;
      ruimOp();
      lijst.push({ userId, tekst: vergelijkVorm(tekst), op: nu() });
    },
    pastEnHaalWeg(event) {
      if (!event?.user) return false;
      ruimOp();
      const tekst = vergelijkVorm(event.text);
      const i = lijst.findIndex((v) => v.userId === event.user && v.tekst === tekst);
      if (i < 0) return false;
      lijst.splice(i, 1);
      return true;
    },
  };
}

// ── De middleware ────────────────────────────────────────────────────────────
async function haalPlaatje(url) {
  if (!/^https:\/\//.test(url)) throw new Error('geen https-adres');
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// vergeetPush(userId): wie het kanaal verlaat, krijgt geen pushmeldingen meer (lib/apppush.js).
function maakSpiegelMiddleware({ opslag, kanaalId, verwachting, emojiKluis, download = haalPlaatje, vergeetPush = () => {} }) {
  // Een bericht dat de app namens een lid plaatste en dat Slack als botbericht markeerde: de handlers en de
  // opslag zien het als een getypt bericht.
  function haalBotmarkeringWeg(...events) {
    for (const e of new Set(events)) {
      if (!e) continue;
      delete e.bot_id;
      delete e.bot_profile;
      if (e.subtype === 'bot_message') delete e.subtype;
    }
  }

  function gewijzigd(m) {
    if (!m || !geldigeTs(m.ts)) return;
    if (m.subtype === 'tombstone') { opslag.markeerWeg(m.ts); return; }
    const b = uitSlack(m, kanaalId);
    if (!opslag.haal(m.ts)) { opslag.zet(b); return; }
    const velden = { text: b.text, blocks: b.blocks };
    if (b.bewerkt) velden.bewerkt = b.bewerkt;
    if (b.bestanden.length) velden.bestanden = b.bestanden;
    opslag.werkBij(m.ts, velden);
  }

  function bericht(event, body) {
    if (event.channel !== kanaalId) return;
    if (event.subtype === 'message_changed') { gewijzigd(event.message); return; }
    if (event.subtype === 'message_deleted') { opslag.markeerWeg(event.deleted_ts); return; }
    if (!NIEUW.has(event.subtype)) return;
    if ((event.bot_id || event.bot_profile) && verwachting?.pastEnHaalWeg(event)) haalBotmarkeringWeg(event, body?.event);
    legVast(opslag, uitSlack(event, kanaalId));
    if (event.subtype === 'channel_topic') opslag.zetMeta({ onderwerp: String(event.topic ?? '') });
  }

  function reactie(event, aan) {
    const item = event.item || {};
    if (item.type !== 'message' || item.channel !== kanaalId) return;
    reageer(opslag, item.ts, event.reaction, event.user, aan);
  }

  // Op de achtergrond: een download mag de handlers niet ophouden.
  function emoji(event) {
    const naam = event.subtype === 'rename' ? event.new_name : event.name;
    if (!emojiKluis || !['add', 'rename'].includes(event.subtype) || !naam || typeof event.value !== 'string') return;
    emojiKluis.syncVanSlack({ [naam]: event.value }, download)
      .then((uit) => { if (uit.mislukt) console.error(`Spiegel: emoji :${naam}: niet bewaard`); })
      .catch((e) => fout(`emoji :${naam}:`, e));
  }

  function verwerk(event, body) {
    switch (event.type) {
      case 'message': return bericht(event, body);
      case 'reaction_added': return reactie(event, true);
      case 'reaction_removed': return reactie(event, false);
      case 'pin_added': return event.channel_id === kanaalId ? pin(opslag, event.item?.message?.ts) : undefined;
      case 'member_joined_channel': return event.channel === kanaalId ? werkLedenBij(opslag, event.user, true) : undefined;
      case 'member_left_channel':
        if (event.channel !== kanaalId) return undefined;
        werkLedenBij(opslag, event.user, false);
        return vergeetPush(event.user);
      case 'emoji_changed': return emoji(event);
      default: return undefined;
    }
  }

  return async function spiegelMiddleware({ body, event, next }) {
    if (event) {
      try { verwerk(event, body); }
      catch (e) { fout(`${event.type}${event.subtype ? `/${event.subtype}` : ''}`, e); }
    }
    await next();
  };
}

// legVast en NIEUW deelt de spiegel met de spiegeltaken (herstel en import), zodat die dezelfde upsert gebruiken.
module.exports = { installeerSchrijfpunt, uitSlack, legVast, NIEUW, maakSpiegelMiddleware, maakVerwachting, zonderPostvak };
