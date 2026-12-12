// ── Kanaalacties: wat een lid in de app met het kanaal doet ───────────────────
// Plaatsen, bewerken, weghalen, reageren en een foto plaatsen, in beide standen:
//   - stand 'app': alles in de kanaalopslag (bron 'app'), en de bot hoort het via `gebeurtenis` (de LokaleApp),
//     zoals Slack het hem zou sturen;
//   - stand 'slack': via Slack met de user token van het lid (`slackAlsLid`), zodat het bericht van hem is. Het
//     antwoord van Slack gaat meteen in de opslag; de gebeurtenis komt van Slack zelf. Een bericht of draad die
//     alleen in de app bestaat (`opslag.alleenApp`), gaat lokaal zoals in stand 'app'.
// Elke methode geeft { ok: true, ts? } of { ok: false, fout, status }; de app-server zet dat om in HTTP.
// Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §5 en §8.

'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

const { beeldType } = require('./beeldtype.js');
const standaardEmoji = require('./standaardemoji.js');
const { legVast, uitSlack } = require('./spiegel.js');

const MAX_TEKENS = 4000;
const MAX_FOTO = 10 * 1024 * 1024;
const BERICHTEN_PER_MINUUT = 20;
const FOTO_PER_UUR = 10;
const MINUUT = 60_000;
const UUR = 3_600_000;
const TS_RE = /^\d{10}\.\d{6}$/;

// De Slack-fouten die betekenen: de koppeling van dit lid werkt niet (meer), koppel Slack (geen_slack). Een token
// zonder de nodige scope (missing_scope, bijv. files:write van een koppeling van vóór de foto's) werkt wel, maar moet
// opnieuw gekoppeld worden: opnieuw_koppelen, zodat de app een gekoppeld lid niet vraagt om "Koppel Slack".
const GEEN_KOPPELING = new Set(['not_authed', 'invalid_auth', 'token_revoked', 'token_expired', 'account_inactive', 'not_allowed_token_type', 'no_permission']);
const SLACK_FOUTEN = {
  message_not_found: ['niet_gevonden', 404], thread_not_found: ['niet_gevonden', 404],
  cant_update_message: ['niet_van_u', 403], cant_delete_message: ['niet_van_u', 403], edit_window_closed: ['niet_van_u', 403],
  msg_too_long: ['te_lang', 413], invalid_name: ['ongeldige_naam', 400], ratelimited: ['te_vaak', 429], rate_limited: ['te_vaak', 429],
};

const mis = (fout, status) => ({ ok: false, fout, status });
const tekens = (t) => [...t].length; // tekens, geen UTF-16-eenheden

// Een kale, veilige bestandsnaam met de extensie van het echte type.
function schoneNaam(naam, ext) {
  const kaal = path.basename(String(naam || '')).replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9 _-]/g, '_').slice(0, 80).trim();
  return `${kaal || 'foto'}.${ext}`;
}

function maakKanaalActies({
  stand, opslag, kanaalId, botUserId = () => null,
  gebeurtenis = async () => {}, slackAlsLid = () => null, verwachting = { zet() {} },
  emojiBestaat = (naam) => standaardEmoji.bestaat(naam), nu = Date.now,
} = {}) {
  const pogingen = new Map(); // 'soort:userId' → tijden binnen het venster

  function teVaak(soort, userId, max, venster) {
    const sleutel = `${soort}:${userId}`;
    const t = nu();
    const lijst = (pogingen.get(sleutel) || []).filter((x) => t - x < venster);
    if (lijst.length >= max) { pogingen.set(sleutel, lijst); return true; }
    lijst.push(t);
    pogingen.set(sleutel, lijst);
    return false;
  }

  const tsNu = () => { const ms = nu(); return `${Math.floor(ms / 1000)}.${String((ms % 1000) * 1000).padStart(6, '0')}`; };

  // Lokaal (stand app, of app-only in stand slack): de bot hoort het meteen, zonder dat het lid wacht.
  function meld(naam, event) {
    try {
      Promise.resolve(gebeurtenis(naam, event)).catch((e) => console.error(`⚠️ Kanaal: ${naam} afhandelen mislukt:`, e?.stack || e));
    } catch (e) { console.error(`⚠️ Kanaal: ${naam} afhandelen mislukt:`, e?.stack || e); }
  }

  // Een Slack-fout als { ok: false }. Een onbekende fout wordt gelogd, alleen de code (nooit een token).
  function slackMis(methode, e) {
    const code = e?.data?.error || e?.code || 'onbekend';
    if (code === 'missing_scope') return mis('opnieuw_koppelen', 409);
    if (GEEN_KOPPELING.has(code)) return mis('geen_slack', 409);
    if (e?.code === 'slack_webapi_rate_limited_error') return mis('te_vaak', 429);
    if (SLACK_FOUTEN[code]) return mis(...SLACK_FOUTEN[code]);
    console.warn(`⚠️ Kanaal: Slack weigerde ${methode} (${code})`);
    return mis('slack', 502);
  }

  // Het bericht waar een lid iets mee doet; null als het niet (meer) bestaat.
  function bestaand(ts) {
    const m = TS_RE.test(String(ts)) ? opslag.haal(ts) : null;
    return m && !m.weg ? m : null;
  }

  // Gaat deze actie lokaal? In stand app altijd; in stand slack als het bericht (of de draad) alleen in de app staat.
  const lokaal = (ts) => stand !== 'slack' || (!!ts && opslag.alleenApp(ts));

  // De draad van `draad` (een hoofdbericht of een antwoord erin): de ts van het hoofdbericht, of een fout.
  function draadVan(draad) {
    if (draad === undefined || draad === null || draad === '') return { root: null };
    const hoofd = bestaand(draad);
    if (!hoofd) return { fout: mis('niet_gevonden', 404) };
    return { root: hoofd.thread_ts || hoofd.ts };
  }

  function tekstFout(tekst, { leegMag = false } = {}) {
    if (typeof tekst !== 'string') return mis('onjuist', 400);
    if (tekens(tekst) > MAX_TEKENS) return mis('te_lang', 413);
    if (!leegMag && !tekst.trim()) return mis('leeg', 400);
    return null;
  }

  function lokaalBericht(userId, { tekst, root, extra = {}, eventExtra = {} }) {
    const ts = opslag.nieuweTs();
    opslag.zet({ ts, bron: 'app', user: userId, text: tekst, ...(root && { thread_ts: root }), ...extra });
    const event = {
      type: 'message', channel: kanaalId, user: userId, text: tekst, ts, event_ts: ts,
      channel_type: 'group', client_msg_id: crypto.randomUUID(), ...(root && { thread_ts: root }), ...eventExtra,
    };
    meld('message', event);
    const bot = botUserId();
    if (bot && tekst.includes(`<@${bot}>`)) meld('app_mention', { ...event, type: 'app_mention' });
    return { ok: true, ts };
  }

  // Een eigen bericht: bestaat het, en is het van dit lid (geen bot of persona)?
  function eigen(userId, ts) {
    const m = bestaand(ts);
    if (!m) return { fout: mis('niet_gevonden', 404) };
    if (m.bot || m.user !== userId) return { fout: mis('niet_van_u', 403) };
    return { m };
  }

  async function plaats(userId, { tekst, draad } = {}) {
    const f = tekstFout(tekst);
    if (f) return f;
    const { root, fout } = draadVan(draad);
    if (fout) return fout;
    if (lokaal(root)) {
      if (teVaak('bericht', userId, BERICHTEN_PER_MINUUT, MINUUT)) return mis('te_vaak', 429);
      return lokaalBericht(userId, { tekst, root });
    }
    const slack = slackAlsLid(userId);
    if (!slack) return mis('geen_slack', 409);
    if (teVaak('bericht', userId, BERICHTEN_PER_MINUUT, MINUUT)) return mis('te_vaak', 429);
    verwachting.zet(userId, tekst);
    let res;
    try {
      res = await slack.chat.postMessage({ channel: kanaalId, text: tekst, ...(root && { thread_ts: root }) });
    } catch (e) { return slackMis('chat.postMessage', e); }
    // Meteen in de opslag, als ledenbericht: de markering die Slack een app-bericht soms geeft, gaat er niet in mee.
    const msg = { ...(res.message || {}), ts: res.ts, user: userId, text: res.message?.text ?? tekst };
    if (root) msg.thread_ts = root;
    for (const k of ['bot_id', 'bot_profile', 'username', 'icons', 'app_id']) delete msg[k];
    if (msg.subtype === 'bot_message') delete msg.subtype;
    try { legVast(opslag, uitSlack(msg, kanaalId)); } catch (e) { console.error('⚠️ Kanaal: vastleggen mislukt:', e.message); }
    return { ok: true, ts: res.ts };
  }

  async function bewerk(userId, ts, tekst) {
    const f = tekstFout(tekst);
    if (f) return f;
    const { fout } = eigen(userId, ts);
    if (fout) return fout;
    if (!lokaal(ts)) {
      const slack = slackAlsLid(userId);
      if (!slack) return mis('geen_slack', 409);
      try { await slack.chat.update({ channel: kanaalId, ts, text: tekst }); } catch (e) { return slackMis('chat.update', e); }
    }
    // De oude rich_text-blokken van Slack horen bij de oude tekst.
    opslag.werkBij(ts, { text: tekst, blocks: null, bewerkt: tsNu() });
    return { ok: true };
  }

  async function verwijder(userId, ts) {
    const { fout } = eigen(userId, ts);
    if (fout) return fout;
    if (!lokaal(ts)) {
      const slack = slackAlsLid(userId);
      if (!slack) return mis('geen_slack', 409);
      try { await slack.chat.delete({ channel: kanaalId, ts }); } catch (e) { return slackMis('chat.delete', e); }
    }
    opslag.markeerWeg(ts);
    return { ok: true };
  }

  // Twee toestellen die tegelijk dezelfde reactie zetten: de tweede is geen fout, maar { ok: true, al }.
  async function reageer(userId, ts, naam, aan) {
    naam = typeof naam === 'string' ? naam.replace(/^:|:$/g, '') : '';
    if (!naam || naam.length > 100 || !emojiBestaat(naam)) return mis('ongeldige_naam', 400);
    const m = bestaand(ts);
    if (!m) return mis('niet_gevonden', 404);
    if (!lokaal(ts)) {
      const slack = slackAlsLid(userId);
      if (!slack) return mis('geen_slack', 409);
      let al;
      try {
        await slack.reactions[aan ? 'add' : 'remove']({ channel: kanaalId, timestamp: ts, name: naam });
      } catch (e) {
        const code = e?.data?.error;
        if (code !== 'already_reacted' && code !== 'no_reaction') return slackMis(`reactions.${aan ? 'add' : 'remove'}`, e);
        al = code;
      }
      standaardEmoji.reageer(opslag, ts, naam, userId, aan);
      return al ? { ok: true, al } : { ok: true };
    }
    const r = standaardEmoji.reageer(opslag, ts, naam, userId, aan);
    if (!r.ok) return r.fout === 'message_not_found' ? mis('niet_gevonden', 404) : { ok: true, al: r.fout };
    meld(aan ? 'reaction_added' : 'reaction_removed', {
      type: aan ? 'reaction_added' : 'reaction_removed', user: userId, reaction: r.naam,
      item: { type: 'message', channel: kanaalId, ts }, ...(m.user && { item_user: m.user }), event_ts: tsNu(),
    });
    return { ok: true };
  }

  async function foto(userId, { buf, naam, tekst = '', draad } = {}) {
    const f = tekstFout(tekst ?? '', { leegMag: true });
    if (f) return f;
    if (Buffer.isBuffer(buf) && buf.length > MAX_FOTO) return mis('te_groot', 413);
    const type = beeldType(buf);
    if (!type) return mis('geen_beeld', 415);
    const { root, fout } = draadVan(draad);
    if (fout) return fout;
    const bestandsnaam = schoneNaam(naam, type.ext);
    if (lokaal(root)) {
      if (teVaak('foto', userId, FOTO_PER_UUR, UUR)) return mis('te_vaak', 429);
      const b = opslag.bewaarBestand({ buf, naam: bestandsnaam, mime: type.mime });
      return lokaalBericht(userId, {
        tekst, root,
        extra: { subtype: 'file_share', bestanden: [b] },
        eventExtra: { subtype: 'file_share', files: [{ id: b.id, name: b.naam, mimetype: b.mime, size: b.bytes }] },
      });
    }
    const slack = slackAlsLid(userId);
    if (!slack) return mis('geen_slack', 409);
    if (teVaak('foto', userId, FOTO_PER_UUR, UUR)) return mis('te_vaak', 429);
    if (tekst) verwachting.zet(userId, tekst);
    let res;
    try {
      res = await slack.files.uploadV2({
        channel_id: kanaalId, file: buf, filename: bestandsnaam,
        ...(tekst && { initial_comment: tekst }), ...(root && { thread_ts: root }),
      });
    } catch (e) { return slackMis('files.uploadV2', e); }
    // De bytes onder Slacks id, zodat de app de foto toont zonder Slack; het bericht brengt de gebeurtenis.
    const id = res?.files?.[0]?.files?.[0]?.id || res?.files?.[0]?.id || null;
    if (id) {
      try { opslag.bewaarBestand({ id, buf, naam: bestandsnaam, mime: type.mime }); } catch (e) { console.error('⚠️ Kanaal: foto bewaren mislukt:', e.message); }
    }
    return { ok: true };
  }

  return { plaats, bewerk, verwijder, reageer, foto };
}

module.exports = { maakKanaalActies, MAX_TEKENS, MAX_FOTO };
