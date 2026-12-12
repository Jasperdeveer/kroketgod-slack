// ── Spiegeltaken: herstel, import en de dagelijkse sync (stand 'slack') ──────
// Wat de live spiegel (lib/spiegel.js) mist, haalt deze module bij Slack op. Alles gaat met dezelfde upsert de
// kanaalopslag in, dus niets overschrijft wat het schrijfpunt al wist (persona, blokken):
//   - herstel({ vanaf }): conversations.history na `vanaf` (zonder: de laatste 3 uur), met de draden die daarin
//     bewogen. Bij de start vanaf de laatste Slack-ts van vóór die start, daarna elke 10 minuten.
//   - importeer(): alles wat Slack nog geeft, op de achtergrond en te hervatten via meta.import.
//   - syncLeden(), syncEmoji() en syncAvatars(leden): elke dag om 04:30.
//   - voerGeweerdUit(kick): wie tijdens stand 'app' geweerd werd, gaat ook uit het Slack-kanaal.
// Hoogstens één conversations.history per minuut, over herstel en import samen (de tijdbewaker hieronder). Een
// ratelimited-fout wacht retryAfter en probeert opnieuw; elke andere fout stopt die ronde met één logregel en
// gooit nooit, zodat de bot doordraait. Elke Slack-aanroep loopt via `rij` (de slackLimiter); het wachten gebeurt
// erbuiten, zodat de rij van de bot nooit een minuut stilstaat. Zie spec §3.

'use strict';

const { uitSlack, legVast, NIEUW } = require('./spiegel.js');
const { vergelijkTs } = require('./kanaalopslag.js');

const MINUUT_MS = 60_000;
const HERSTEL_UREN_MS = 3 * 3600_000;
const PAGINA = 200;
const MAX_BESTAND = 10 * 1024 * 1024;
const MAX_POGINGEN = 5;              // per aanroep, bij ratelimited
const NIET_BEWAARD = '📎 bestand uit Slack, niet bewaard';
const TS_RE = /^\d{10}\.\d{6}$/;
const FOTO_MIME = /^image\/(jpeg|png|gif|webp)$/;

const geldigeTs = (ts) => TS_RE.test(String(ts));
const tsVan = (ms) => `${Math.floor(ms / 1000)}.000000`;
const foutCode = (e) => e?.data?.error || e?.message || String(e);
const volgende = (res) => res?.response_metadata?.next_cursor || null;
const echteSlaap = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });

// Een foto aan de eerste bytes: jpeg, png, gif of webp (geen SVG, geen inlogpagina van Slack).
function isFoto(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  const hex = buf.subarray(0, 8).toString('hex');
  const kop = buf.subarray(0, 12).toString('latin1');
  return hex.startsWith('ffd8ff') || hex === '89504e470d0a1a0a' || /^GIF8[79]a/.test(kop)
    || (kop.startsWith('RIFF') && kop.slice(8) === 'WEBP');
}

// Seconden om te wachten na een ratelimited-fout, of null voor elke andere fout. Met rejectRateLimitedCalls geeft
// @slack/web-api zelf retryAfter; Bolts eigen client wacht op een 429 zelf en komt hier dus zelden.
function wachtNaRatelimit(e) {
  if (e?.code !== 'slack_webapi_rate_limited_error' && e?.data?.error !== 'ratelimited') return null;
  const s = Number(e.retryAfter ?? e.data?.response_metadata?.retryAfter);
  return Number.isFinite(s) ? Math.max(1, s) : 60;
}

// download(url, { metToken }) met node-fetch. De bot-token gaat alleen in de header mee, en alleen naar https op
// slack.com (url_private_download); nooit in de URL of de log. Hoogstens 10 MB, net als de opslag.
function maakDownload({ fetch, token, timeout = 20_000 }) {
  return async function download(url, { metToken = false } = {}) {
    const u = new URL(String(url));
    if (u.protocol !== 'https:') throw new Error('geen https-adres');
    const headers = {};
    if (metToken) {
      if (!/(^|\.)slack\.com$/.test(u.hostname)) throw new Error('de token gaat alleen naar Slack');
      headers.Authorization = `Bearer ${token}`;
    }
    const r = await fetch(u.href, { headers, size: MAX_BESTAND, timeout });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.buffer();
  };
}

function maakSpiegelTaken({
  client, opslag, kanaalId, emojiKluis, rij = (fn) => fn(), download,
  nu = Date.now, slaap = echteSlaap, log = console.log, audit = () => {},
}) {
  let laatsteHistory = -Infinity;
  let historyKeten = Promise.resolve();
  let bestandenLezen = false;        // files:read, uit de scopes van het laatste history/replies-antwoord
  let herstelBezig = false;
  let importBezig = null;

  // ── Slack ────────────────────────────────────────────────────────────────────
  // De tijdbewaker: de history-beurten staan in één keten, en elke beurt begint pas een minuut na de vorige.
  function historyBeurt(args) {
    const beurt = historyKeten.then(async () => {
      const wacht = laatsteHistory + MINUUT_MS - nu();
      if (wacht > 0) await slaap(wacht);
      return rij(() => { laatsteHistory = nu(); return client.apiCall('conversations.history', args); });
    });
    historyKeten = beurt.catch(() => {});
    return beurt;
  }

  async function roep(methode, args) {
    for (let poging = 1; ; poging += 1) {
      try {
        const res = methode === 'conversations.history' ? await historyBeurt(args) : await rij(() => client.apiCall(methode, args));
        if (methode === 'conversations.history' || methode === 'conversations.replies') {
          const scopes = res?.response_metadata?.scopes;
          bestandenLezen = Array.isArray(scopes) && scopes.includes('files:read');
        }
        return res;
      } catch (e) {
        const s = wachtNaRatelimit(e);
        if (s === null || poging >= MAX_POGINGEN) throw e;
        await slaap(s * 1000);
      }
    }
  }

  // ── Berichten ────────────────────────────────────────────────────────────────
  async function haalBestand(f) {
    const url = f.url_private_download || f.url_private;
    if (!url || !FOTO_MIME.test(f.mimetype || '') || (f.size || 0) > MAX_BESTAND) return false;
    try {
      const buf = await download(url, { metToken: true });
      if (!isFoto(buf)) return false;
      opslag.bewaarBestand({ id: f.id, naam: f.name || f.title || 'bestand', mime: f.mimetype, buf });
      return true;
    } catch (_) {
      return false;
    }
  }

  // Een bericht uit history of replies de opslag in. Een bestand komt mee als zijn bytes er al zijn of als het een
  // foto is die met files:read binnenkomt; anders komt er een tekstregel voor in de plaats (spec §3). Geeft true
  // als het bericht nieuw was.
  async function bewaar(m) {
    if (!m || !geldigeTs(m.ts)) return false;
    if (m.subtype === 'tombstone') { opslag.markeerWeg(m.ts); return false; }
    if (!NIEUW.has(m.subtype)) return false;
    const nieuw = !opslag.haal(m.ts);
    const b = uitSlack(m, kanaalId);
    const files = (Array.isArray(m.files) ? m.files : []).filter((f) => f?.id);
    const bewaard = new Set();
    for (const f of files) {
      if (opslag.bestandPad(f.id) || (bestandenLezen && await haalBestand(f))) bewaard.add(f.id);
    }
    const mist = bewaard.size < files.length;
    if (mist) {
      b.bestanden = b.bestanden.filter((f) => bewaard.has(f.id));
      b.text = b.text ? `${b.text}\n${NIET_BEWAARD}` : NIET_BEWAARD;
    }
    legVast(opslag, b);
    // Een bestand zonder bytes kan de app niet tonen; noemde de live spiegel het al, dan vervangt de regel het.
    if (mist && opslag.haal(m.ts)?.bestanden.some((f) => !bewaard.has(f.id))) opslag.werkBij(m.ts, { bestanden: b.bestanden });
    return nieuw;
  }

  // Een draad die bewoog (antwoorden, of een laatste antwoord na `vanaf`) en die de opslag nog niet helemaal kent.
  function draadNodig(m, vanaf) {
    const bewogen = m.reply_count > 0 || (geldigeTs(m.latest_reply) && (!vanaf || vergelijkTs(m.latest_reply, vanaf) > 0));
    if (!bewogen || !geldigeTs(m.ts)) return false;
    const kop = opslag.haal(m.ts);
    return !(kop && kop.antwoorden.includes(m.latest_reply) && kop.antwoorden.length >= (m.reply_count || 0));
  }

  async function haalDraad(kopTs, vanaf) {
    let nieuw = 0;
    let cursor = null;
    do {
      const res = await roep('conversations.replies', { channel: kanaalId, ts: kopTs, limit: PAGINA, ...(vanaf && { oldest: vanaf }), ...(cursor && { cursor }) });
      for (const m of res.messages || []) if (await bewaar(m)) nieuw += 1;
      cursor = volgende(res);
    } while (cursor);
    return nieuw;
  }

  // Een bladzijde uit history: eerst de berichten, dan de draden. `gezien` telt de koppen met hun reply_count.
  async function bewaarPagina(res, vanaf) {
    const uit = { nieuw: 0, draden: 0, gezien: 0 };
    const berichten = res.messages || [];
    for (const m of berichten) {
      if (await bewaar(m)) uit.nieuw += 1;
      uit.gezien += 1 + (m.reply_count || 0);
    }
    for (const m of berichten) {
      if (!draadNodig(m, vanaf)) continue;
      uit.nieuw += await haalDraad(m.ts, vanaf);
      uit.draden += 1;
    }
    return uit;
  }

  // ── Herstel en import ────────────────────────────────────────────────────────
  // Loopt er nog een ronde, dan slaat deze over (een tik van 10 minuten stapelt niet op).
  async function herstel({ vanaf } = {}) {
    if (herstelBezig) return { berichten: 0, draden: 0, overgeslagen: true };
    herstelBezig = true;
    const uit = { berichten: 0, draden: 0 };
    const van = geldigeTs(vanaf) ? vanaf : tsVan(nu() - HERSTEL_UREN_MS);
    try {
      let cursor = null;
      do {
        const res = await roep('conversations.history', { channel: kanaalId, oldest: van, limit: PAGINA, ...(cursor && { cursor }) });
        const p = await bewaarPagina(res, van);
        uit.berichten += p.nieuw;
        uit.draden += p.draden;
        cursor = volgende(res);
      } while (cursor);
      if (uit.berichten) log(`Spiegel: herstel bracht ${uit.berichten} gemiste berichten binnen.`);
    } catch (e) {
      log(`Spiegel: herstel gestopt (${foutCode(e)}).`);
    } finally {
      herstelBezig = false;
    }
    return uit;
  }

  // De hele geschiedenis, nieuwste eerst. Na elke bladzijde staat de cursor in meta.import; een onderbroken
  // bladzijde komt bij de volgende start opnieuw, en de upsert maakt daar geen dubbele berichten van. `berichten`
  // telt wat de import doorliep (elke vastgelegde bladzijde één keer). Klaar is klaar: daarna doet hij niets meer.
  async function importRonde() {
    let stand = { cursor: null, klaar: false, berichten: 0, ...opslag.meta().import };
    if (stand.klaar) return stand;
    try {
      do {
        const res = await roep('conversations.history', { channel: kanaalId, limit: PAGINA, ...(stand.cursor && { cursor: stand.cursor }) });
        const p = await bewaarPagina(res, null);
        const cursor = volgende(res);
        stand = { cursor, klaar: !cursor, berichten: stand.berichten + p.gezien };
        opslag.zetMeta({ import: stand });
      } while (!stand.klaar);
      log(`Spiegel: de import uit Slack is klaar (${stand.berichten} berichten).`);
    } catch (e) {
      log(`Spiegel: import gestopt (${foutCode(e)}); bij de volgende start gaat hij verder.`);
    }
    return stand;
  }

  function importeer() {
    if (!importBezig) importBezig = importRonde().finally(() => { importBezig = null; });
    return importBezig;
  }

  // ── Dagelijks: leden, emoji en profielfoto's ─────────────────────────────────
  // conversations.members naar meta.slackLeden (alleen ter informatie). Geeft de lijst, of null.
  async function syncLeden() {
    try {
      const leden = [];
      let cursor = null;
      do {
        const res = await roep('conversations.members', { channel: kanaalId, limit: PAGINA, ...(cursor && { cursor }) });
        leden.push(...(res.members || []));
        cursor = volgende(res);
      } while (cursor);
      const uniek = [...new Set(leden)];
      opslag.zetMeta({ slackLeden: uniek });
      return uniek;
    } catch (e) {
      log(foutCode(e) === 'missing_scope' ? 'Spiegel: geen groups:read, de ledenlijst uit Slack blijft zoals hij was.'
        : `Spiegel: leden ophalen gestopt (${foutCode(e)}).`);
      return null;
    }
  }

  // emoji.list in de emojikluis; die vult alleen aan. De plaatjes zijn openbaar: geen token.
  async function syncEmoji() {
    try {
      const res = await roep('emoji.list', {});
      return await emojiKluis.syncVanSlack(res.emoji || {}, (url) => download(url));
    } catch (e) {
      log(foutCode(e) === 'missing_scope' ? 'Spiegel: geen emoji:read, de emojikluis blijft zoals hij was.'
        : `Spiegel: emoji ophalen gestopt (${foutCode(e)}).`);
      return null;
    }
  }

  // users.info per lid, de foto als avatars/<id>.jpg. Een onbekend lid of een mislukte download telt als mislukt.
  async function syncAvatars(leden) {
    const uit = { nieuw: 0, mislukt: 0 };
    try {
      for (const id of new Set(leden || [])) {
        let res;
        try { res = await roep('users.info', { user: id }); }
        catch (e) { if (foutCode(e) !== 'user_not_found') throw e; uit.mislukt += 1; continue; }
        const p = res.user?.profile || {};
        const url = p.image_192 || p.image_512 || p.image_72;
        if (!url) continue;
        try {
          const buf = await download(url);
          if (!isFoto(buf)) throw new Error('geen foto');
          if (opslag.bewaarAvatar(id, buf)) uit.nieuw += 1;
        } catch (_) {
          uit.mislukt += 1;
        }
      }
    } catch (e) {
      log(foutCode(e) === 'missing_scope' ? "Spiegel: geen users:read, de profielfoto's blijven zoals ze waren."
        : `Spiegel: profielfoto's ophalen gestopt (${foutCode(e)}).`);
    }
    return uit;
  }

  // ── Geweerden ────────────────────────────────────────────────────────────────
  // meta.geweerd schrijft naKick (stand 'app'); hier alleen de vlag nogUitSlack terug op false na de kick.
  async function voerGeweerdUit(kick) {
    const gekickt = [];
    try {
      for (const [id, g] of Object.entries(opslag.meta().geweerd || {})) {
        if (g?.nogUitSlack !== true) continue;
        try { await kick(id); }
        catch (e) { if (!['not_in_channel', 'cant_kick_self'].includes(foutCode(e))) throw e; }
        const geweerd = opslag.meta().geweerd || {};
        opslag.zetMeta({ geweerd: { ...geweerd, [id]: { ...geweerd[id], nogUitSlack: false } } });
        audit(`${id} uit het Slack-kanaal gehaald (geweerd tijdens stand app)`);
        gekickt.push(id);
      }
    } catch (e) {
      log(`Spiegel: geweerden uit Slack halen gestopt (${foutCode(e)}).`);
    }
    return { gekickt };
  }

  return { herstel, importeer, syncLeden, syncEmoji, syncAvatars, voerGeweerdUit };
}

module.exports = { maakSpiegelTaken, maakDownload, NIET_BEWAARD };
