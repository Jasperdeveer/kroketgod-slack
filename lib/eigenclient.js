// ── Eigen client: de Slack Web API zonder Slack (stand 'app') ─────────────────
// Dezelfde vorm als WebClient voor de methodes die index.js aanroept. Elke methode werkt tegen de
// kanaalopslag, geeft de antwoordvelden die de bot leest en gooit fouten zoals WebClient dat doet bij
// ok:false (err.code 'slack_webapi_platform_error', err.data.error = de Slack-code). Elke methode
// geeft een promise, ook een onbekende (handlers doen `.catch(() => {})` op het resultaat).
// Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §4.

'use strict';

const { reageer } = require('./standaardemoji.js');

const GEBRUIKTE_METHODES_PATROON = /client\.([a-z]+)\.([a-zA-Z]+)\(/g;

const STANDAARD_BOTNAAM = 'Kroket God';
const MIME_PER_EXT = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  mp3: 'audio/mpeg', mp4: 'video/mp4', txt: 'text/plain', json: 'application/json',
};

// Het mime-type bij een bestandsnaam (ook de spiegel gebruikt dit voor de uploads van de bot).
function mimeVan(naam) {
  const ext = String(naam || '').split('.').pop().toLowerCase();
  return MIME_PER_EXT[ext] || 'application/octet-stream';
}

function slackFout(code) {
  const e = new Error(`An API error occurred: ${code}`);
  e.code = 'slack_webapi_platform_error';
  e.data = { ok: false, error: code };
  return e;
}

function nuTs() {
  return `${Math.floor(Date.now() / 1000)}.000000`;
}

function maakEigenClient(opts = {}) {
  const {
    opslag, kanaalId, kanaalNaam = 'kroketgod',
    botUserId = () => 'UBOT', botId = () => 'BKG',
    leden = () => [], lid = () => null,
    postvak = () => {}, naKick = () => {},
    emojiKluis, standaardEmoji,
    basisIntern = 'http://127.0.0.1:3002', procesGeheim = '',
  } = opts;

  // ── gedeelde hulpen ─────────────────────────────────────────────────────────
  const controleerKanaal = (kanaal) => { if (kanaal !== kanaalId) throw slackFout('channel_not_found'); };
  const slackVorm = (b) => opslag.slackVorm(b);
  const meta = () => opslag.meta();
  const isLid = (id) => leden().includes(id);

  // Een persona (username/icon_*) of de gewone bot; beide hebben `bot`, anders mag de bot ze niet bewerken.
  function botVan(args) {
    const naam = args.username || STANDAARD_BOTNAAM;
    const icoon = args.icon_url || args.icon_emoji || null;
    return { id: botId(), naam, icoon };
  }

  function eigenBericht(ts) {
    const m = opslag.haal(ts);
    if (!m || m.weg) throw slackFout('message_not_found');
    return m;
  }

  function reactieNaam(naam) {
    const n = String(naam || '').replace(/^:|:$/g, '');
    if (!n || !(standaardEmoji.bestaat(n) || emojiKluis.bestaat(n))) throw slackFout('invalid_name');
    return n;
  }

  function reactie(args, aan) {
    controleerKanaal(args.channel);
    const naam = reactieNaam(args.name);
    const r = reageer(opslag, args.timestamp, naam, args.user || botUserId(), aan);
    if (!r.ok) throw slackFout(r.fout);
    return { ok: true };
  }

  function kanaalInfo() {
    return {
      id: kanaalId, name: kanaalNaam, is_channel: false, is_group: true, is_private: true,
      topic: { value: meta().onderwerp || '' },
    };
  }

  const bestandUrl = (id) => `${basisIntern}/app/intern/bestand/${id}?k=${encodeURIComponent(procesGeheim)}`;

  // ── namespaces ──────────────────────────────────────────────────────────────
  const chat = {
    async postMessage(args = {}) {
      controleerKanaal(args.channel);
      if (!args.text && !args.blocks && !args.attachments) throw slackFout('no_text');
      const velden = {
        ts: opslag.nieuweTs(), bron: 'app', user: botUserId(), bot: botVan(args),
        text: args.text || '', blocks: args.blocks || null,
      };
      if (args.thread_ts) {
        const hoofd = opslag.haal(args.thread_ts);
        if (!hoofd) throw slackFout('thread_not_found');
        velden.thread_ts = hoofd.thread_ts || hoofd.ts;
        // Zoals Slack: een antwoord dat ook naar het kanaal gaat, is een thread_broadcast (en staat in history).
        if (args.reply_broadcast) { velden.reply_broadcast = true; velden.subtype = 'thread_broadcast'; }
      }
      const m = opslag.zet(velden);
      return { ok: true, channel: kanaalId, ts: m.ts, message: slackVorm(m) };
    },

    async update(args = {}) {
      controleerKanaal(args.channel);
      const m = eigenBericht(args.ts);
      if (!m.bot) throw slackFout('cant_update_message');
      const velden = { bewerkt: nuTs() };
      if (args.text !== undefined) velden.text = args.text;
      if (args.blocks !== undefined) velden.blocks = args.blocks;
      else if (args.text !== undefined) velden.blocks = null;   // Slack: alleen tekst vervangt ook de blokken
      const bij = opslag.werkBij(args.ts, velden);
      return { ok: true, channel: kanaalId, ts: args.ts, text: bij.text, message: slackVorm(bij) };
    },

    async delete(args = {}) {
      controleerKanaal(args.channel);
      const m = eigenBericht(args.ts);
      if (!m.bot) throw slackFout('cant_delete_message');
      opslag.markeerWeg(args.ts);
      return { ok: true, channel: kanaalId, ts: args.ts };
    },

    async postEphemeral(args = {}) {
      controleerKanaal(args.channel);
      if (!isLid(args.user)) throw slackFout('user_not_in_channel');
      postvak(args.user, { text: args.text, blocks: args.blocks, thread_ts: args.thread_ts });
      return { ok: true, message_ts: nuTs() };
    },
  };

  const reactions = {
    async add(args = {}) { return reactie(args, true); },
    async remove(args = {}) { return reactie(args, false); },
    async get(args = {}) {
      controleerKanaal(args.channel);
      const m = eigenBericht(args.timestamp);
      return { ok: true, type: 'message', channel: kanaalId, message: slackVorm(m) };
    },
  };

  const conversations = {
    async history(args = {}) {
      controleerKanaal(args.channel);
      const g = opslag.geschiedenis({
        oldest: args.oldest, latest: args.latest, inclusive: !!args.inclusive,
        limit: args.limit, cursor: args.cursor,
      });
      return {
        ok: true, messages: g.berichten.map(slackVorm), has_more: g.meer,
        response_metadata: { next_cursor: g.meer ? g.volgende : '' },
      };
    },

    async replies(args = {}) {
      controleerKanaal(args.channel);
      const draad = opslag.draad(args.ts);
      if (!draad.length) throw slackFout('thread_not_found');
      return { ok: true, messages: draad.map(slackVorm), has_more: false };
    },

    async members(args = {}) {
      controleerKanaal(args.channel);
      return { ok: true, members: leden(), response_metadata: { next_cursor: '' } };
    },

    async info(args = {}) {
      controleerKanaal(args.channel);
      return { ok: true, channel: kanaalInfo() };
    },

    async list() {
      return { ok: true, channels: [kanaalInfo()], response_metadata: { next_cursor: '' } };
    },

    async setTopic(args = {}) {
      controleerKanaal(args.channel);
      const onderwerp = String(args.topic ?? '');
      opslag.zetMeta({ onderwerp });
      return { ok: true, channel: { ...kanaalInfo(), topic: { value: onderwerp } } };
    },

    async kick(args = {}) {
      controleerKanaal(args.channel);
      if (args.user === botUserId()) throw slackFout('cant_kick_self');
      if (!isLid(args.user)) throw slackFout('not_in_channel');
      naKick(args.user);                 // naKick zet meta.geweerd (alleen het dashboard haalt er iemand uit)
      return { ok: true };
    },
  };

  const pins = {
    async add(args = {}) {
      controleerKanaal(args.channel);
      eigenBericht(args.timestamp);
      const vast = meta().pins || [];
      if (vast.includes(args.timestamp)) throw slackFout('already_pinned');
      opslag.zetMeta({ pins: [...vast, args.timestamp] });
      return { ok: true };
    },
  };

  const files = {
    async uploadV2(args = {}) {
      const kanaal = args.channel_id || args.channel;
      if (kanaal) controleerKanaal(kanaal);
      if (!Buffer.isBuffer(args.file)) throw slackFout('invalid_arguments');
      const naam = args.filename || 'bestand';
      let b;
      try {
        b = opslag.bewaarBestand({ buf: args.file, naam, mime: mimeVan(naam) });
      } catch (e) {
        throw slackFout(e.code === 'te_groot' ? 'file_too_large' : 'invalid_arguments');
      }
      if (kanaal) {
        const velden = {
          ts: opslag.nieuweTs(), bron: 'app', user: botUserId(), bot: botVan(args),
          text: args.initial_comment || '', bestanden: [{ id: b.id, naam: b.naam, mime: b.mime, bytes: b.bytes }],
        };
        if (args.thread_ts) {
          const hoofd = opslag.haal(args.thread_ts);
          if (!hoofd) throw slackFout('thread_not_found');
          velden.thread_ts = hoofd.thread_ts || hoofd.ts;
        }
        opslag.zet(velden);
      }
      return { ok: true, files: [{ ok: true, files: [{ id: b.id, name: b.naam, permalink: `${basisIntern}/app/intern/bestand/${b.id}` }] }] };
    },

    async info(args = {}) {
      const b = opslag.bestandInfo(args.file);
      if (!b) throw slackFout('file_not_found');
      return {
        ok: true,
        file: {
          id: b.id, name: b.naam, mimetype: b.mime, size: b.bytes,
          url_private: bestandUrl(b.id), url_private_download: bestandUrl(b.id),
        },
      };
    },
  };

  const emoji = {
    async list() {
      const uit = {};
      for (const [naam, w] of Object.entries(emojiKluis.lijst())) {
        uit[naam] = typeof w === 'string' && w.startsWith('alias:') ? w : `${basisIntern}/app/emoji/${naam}`;
      }
      return { ok: true, emoji: uit };
    },
  };

  const users = {
    async info(args = {}) {
      const l = lid(args.user);
      if (!l) throw slackFout('user_not_found');
      return {
        ok: true,
        user: {
          id: args.user, name: l.bijnaam, real_name: l.naam,
          profile: { real_name: l.naam, display_name: l.bijnaam },
        },
      };
    },
  };

  const auth = {
    async test() {
      return { ok: true, user_id: botUserId(), bot_id: botId(), response_metadata: { scopes: [] } };
    },
  };

  const verlopen = async () => { throw slackFout('expired_trigger_id'); };
  const views = {
    async publish() { return { ok: true, view: { id: `VKG${Date.now()}` } }; },
    open: verlopen, push: verlopen, update: verlopen,
  };

  // ── Proxy: een onbekende methode of namespace gooit unknown_method en logt één keer ─
  const gelogd = new Set();
  const stil = (naam) => typeof naam !== 'string' || naam === 'then' || naam === 'toJSON' || naam === 'constructor';

  function onbekend(ns, methode) {
    return async () => {
      const sleutel = `${ns}.${methode}`;
      if (!gelogd.has(sleutel)) { gelogd.add(sleutel); console.warn(`⚠️ Eigen client kent ${sleutel} niet`); }
      throw slackFout('unknown_method');
    };
  }

  function namespace(ns, doel) {
    return new Proxy(doel, {
      get(t, p) {
        if (Object.prototype.hasOwnProperty.call(t, p)) return t[p];
        if (stil(p)) return undefined;
        return onbekend(ns, p);
      },
    });
  }

  const namespaces = { chat, reactions, conversations, pins, files, emoji, users, auth, views };
  const gewikkeld = {};
  for (const [ns, doel] of Object.entries(namespaces)) gewikkeld[ns] = namespace(ns, doel);

  return new Proxy(gewikkeld, {
    get(t, p) {
      if (Object.prototype.hasOwnProperty.call(t, p)) return t[p];
      if (stil(p)) return undefined;
      return namespace(p, {});
    },
  });
}

module.exports = { maakEigenClient, slackFout, mimeVan, GEBRUIKTE_METHODES_PATROON };
