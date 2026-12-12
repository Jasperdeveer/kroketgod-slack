// ── Spiegeltaken: herstel, import en de dagelijkse sync (stand 'slack') ──────
// Wat de live spiegel (lib/spiegel.js) mist, haalt deze module bij Slack op. Alles gaat met dezelfde upsert de
// kanaalopslag in, dus niets overschrijft wat het schrijfpunt al wist (persona, blokken):
//   - openGat(opslag): vóór de start van Slack het gat sinds de laatste Slack-ts vastleggen in meta.herstelOpen.
//   - herstel(): een open gat eerst (tot een ronde het zonder fout dichtmaakt, ook over herstarts heen), anders de
//     laatste 3 uur; met de draden die daarin bewogen. Bij de start en daarna elke 10 minuten.
//   - importeer(): alles wat Slack nog geeft, op de achtergrond en te hervatten via meta.import.
//   - tik(): elke 10 minuten het herstel, en een import die nog niet klaar is weer op gang.
//   - syncAlles(): de leden, de emoji en de profielfoto's; elke dag om 04:30, en eersteSync() één keer na de start
//     tot hij een keer helemaal gelukt is (meta.eersteSync).
//   - voerGeweerdUit(kick): wie tijdens stand 'app' geweerd werd, gaat ook uit het Slack-kanaal.
// Hoogstens één conversations.history per minuut, over herstel en import samen (de tijdbewaker hieronder). Een
// ratelimited-fout wacht retryAfter en probeert opnieuw; elke andere fout stopt die ronde met één logregel en
// gooit nooit, zodat de bot doordraait. Een gestopte ronde legt zijn bladzijde niet vast: het gat blijft open en de
// importcursor blijft staan. Elke Slack-aanroep loopt via `rij` (de slackLimiter); het wachten gebeurt erbuiten,
// zodat de rij van de bot nooit een minuut stilstaat. Zie spec §3.

'use strict';

const { uitSlack, legVast, NIEUW } = require('./spiegel.js');
const { vergelijkTs } = require('./kanaalopslag.js');

const MINUUT_MS = 60_000;
const HERSTEL_UREN_MS = 3 * 3600_000;
// Na een gat kijkt het herstel 7 dagen terug naar koppen, ook als het gat korter is: een antwoord in het gat kan
// onder een ouder bord hangen (een raidbord of veiling loopt dagen), en history geeft alleen koppen. Een week dekt
// de borden van de bot (die lopen hoogstens een week); oudere draden die in het gat bewogen, mist het herstel.
// Opnieuw langskomen kost niets: een ongewijzigd bericht schrijft de opslag niet.
const KOPPEN_TERUG_MS = 7 * 86400_000;
const PAGINA = 200;
const MAX_BESTAND = 10 * 1024 * 1024;
const MAX_POGINGEN = 5;              // per aanroep, bij ratelimited
const MAX_BESTANDRONDES = 3;         // rondes die één bestand tijdelijk mag laten mislukken, daarna de tekstregel
const NIET_BEWAARD = '📎 bestand uit Slack, niet bewaard';
const TS_RE = /^\d{10}\.\d{6}$/;
const FOTO_MIME = /^image\/(jpeg|png|gif|webp)$/;

const geldigeTs = (ts) => TS_RE.test(String(ts));
const tsVan = (ms) => `${Math.floor(ms / 1000)}.000000`;
const foutCode = (e) => e?.data?.error || e?.message || String(e);
const volgende = (res) => res?.response_metadata?.next_cursor || null;
const echteSlaap = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });
const vroegste = (a, b) => (vergelijkTs(a, b) <= 0 ? a : b);
const blijvend = (tekst) => Object.assign(new Error(tekst), { blijvend: true });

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
// Een fout draagt wat de beller nodig heeft: `status` en `retryAfter` (seconden) bij een HTTP-fout, `blijvend` als
// opnieuw proberen niet helpt (een fout adres, meer dan 10 MB). Een netwerkfout noemt de URL niet.
function maakDownload({ fetch, token, timeout = 20_000 }) {
  return async function download(url, { metToken = false } = {}) {
    let u;
    try { u = new URL(String(url)); } catch (_) { throw blijvend('geen geldig adres'); }
    if (u.protocol !== 'https:') throw blijvend('geen https-adres');
    const headers = {};
    if (metToken) {
      if (!/(^|\.)slack\.com$/.test(u.hostname)) throw blijvend('de token gaat alleen naar Slack');
      headers.Authorization = `Bearer ${token}`;
    }
    let r;
    try {
      r = await fetch(u.href, { headers, size: MAX_BESTAND, timeout });
      if (r.ok) return await r.buffer();
    } catch (e) {
      if (e?.type === 'max-size') throw blijvend('groter dan 10 MB');
      throw new Error(`download mislukt (${e?.code || e?.type || 'netwerk'})`);
    }
    const kop = r.headers?.get?.('retry-after');
    const retryAfter = kop == null ? NaN : Number(kop);
    throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status, ...(Number.isFinite(retryAfter) && { retryAfter }) });
  };
}

// Helpt later opnieuw proberen? Nee bij een fout adres, te groot of een 4xx (behalve 429); ja bij een netwerkfout,
// een time-out, een 5xx of een 429.
function tijdelijk(e) {
  if (e?.blijvend) return false;
  if (e?.status) return e.status === 429 || e.status >= 500;
  return true;
}

// Vóór de start van Slack (dus vóór de live spiegel iets schrijft): het gat sinds de laatste Slack-ts in
// meta.herstelOpen. Staat er al een open gat (een vorige start kwam er niet doorheen), dan blijft dat staan: het is
// het vroegste. Een lege opslag heeft geen gat. Geeft het begin van het open gat, of null.
function openGat(opslag, vanaf = opslag.hoogsteSlackTs()) {
  const open = opslag.meta().herstelOpen;
  if (geldigeTs(open) && !(geldigeTs(vanaf) && vergelijkTs(vanaf, open) < 0)) return open;
  if (!geldigeTs(vanaf)) return null;
  opslag.zetMeta({ herstelOpen: vanaf });
  return vanaf;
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
  // true: de foto is bewaard. false: hij komt nooit (geen foto, te groot, een 4xx zoals een ontbrekende files:read);
  // dan wordt het de tekstregel. Een tijdelijke fout (netwerk, 5xx, 429 na de pogingen) gooit: de ronde stopt
  // zonder de bladzijde vast te leggen, en de volgende ronde probeert het opnieuw. Een 429 wacht eerst Retry-After.
  // Mislukt hetzelfde bestand zo drie rondes, dan telt het als blijvend (meta.bestandFouten houdt de rondes bij per
  // bestand-id): anders zou één bestand dat steeds een 5xx geeft het herstel en de import voor altijd ophouden.
  async function haalBestand(f) {
    const fouten = () => opslag.meta().bestandFouten || {};
    const rondes = () => (Object.hasOwn(fouten(), f.id) ? Number(fouten()[f.id]) || 0 : 0);
    const zetRondes = (n) => {
      const rest = Object.entries(fouten()).filter(([id]) => id !== f.id);
      opslag.zetMeta({ bestandFouten: Object.fromEntries(n ? [...rest, [f.id, n]] : rest) });
    };
    try {
      const gelukt = await probeerBestand(f);
      if (rondes()) zetRondes(0);
      return gelukt;
    } catch (e) {
      const n = rondes() + 1;
      if (n < MAX_BESTANDRONDES) { zetRondes(n); throw e; }
      zetRondes(0);
      log(`Spiegel: bestand ${f.id} na ${n} rondes opgegeven (${foutCode(e)}).`);
      return false;
    }
  }

  async function probeerBestand(f) {
    const url = f.url_private_download || f.url_private;
    if (!url || !FOTO_MIME.test(f.mimetype || '') || (f.size || 0) > MAX_BESTAND) return false;
    for (let poging = 1; ; poging += 1) {
      let buf;
      try {
        buf = await download(url, { metToken: true });
      } catch (e) {
        if (!tijdelijk(e)) return false;
        if (e.status !== 429 || poging >= MAX_POGINGEN) throw e;
        await slaap(Math.max(1, Number(e.retryAfter) || 60) * 1000);
        continue;
      }
      if (!isFoto(buf)) return false;
      try {
        opslag.bewaarBestand({ id: f.id, naam: f.name || f.title || 'bestand', mime: f.mimetype, buf });
      } catch (e) {
        // Een id of buffer die de opslag weigert, blijft geweigerd; een volle schijf niet.
        if (['ongeldig_id', 'te_groot', 'geen_buffer'].includes(e.code)) return false;
        throw e;
      }
      return true;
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

  // Een draad die bewoog en die de opslag nog niet helemaal kent. Met `vanaf` (herstel): alleen als het laatste
  // antwoord daarna kwam. Zonder (import): elke draad.
  function draadNodig(m, vanaf) {
    if (!geldigeTs(m.ts)) return false;
    const bewogen = vanaf ? geldigeTs(m.latest_reply) && vergelijkTs(m.latest_reply, vanaf) > 0
      : m.reply_count > 0 || geldigeTs(m.latest_reply);
    if (!bewogen) return false;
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

  // Een bladzijde uit history: eerst de berichten, dan de draden die na `vanaf` bewogen (zonder: alle draden), met
  // alleen de antwoorden van daarna. `gezien` telt de koppen met hun reply_count.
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
  // Is er een open gat (meta.herstelOpen, of `vanaf`, dat er dan een opent): koppen van 7 dagen terug (of van het gat,
  // als dat ouder is), en de draden die na het gat bewogen. Anders de laatste 3 uur, met de draden die daarin
  // bewogen. Het gat gaat pas dicht als de hele ronde lukt; een gestopte ronde laat het open voor de volgende tik of
  // start. Loopt er nog een ronde, dan slaat deze over (een tik van 10 minuten stapelt niet op).
  async function herstel({ vanaf } = {}) {
    if (herstelBezig) return { berichten: 0, draden: 0, overgeslagen: true };
    herstelBezig = true;
    const uit = { berichten: 0, draden: 0 };
    try {
      const start = nu();
      const venster = tsVan(start - HERSTEL_UREN_MS);
      const gat = geldigeTs(vanaf) ? openGat(opslag, vanaf) : opslag.meta().herstelOpen;
      const open = geldigeTs(gat) ? gat : null;
      const koppenVan = open ? vroegste(open, tsVan(start - KOPPEN_TERUG_MS)) : venster;
      const dradenVan = open ? vroegste(open, venster) : venster;
      let cursor = null;
      do {
        const res = await roep('conversations.history', { channel: kanaalId, oldest: koppenVan, limit: PAGINA, ...(cursor && { cursor }) });
        const p = await bewaarPagina(res, dradenVan);
        uit.berichten += p.nieuw;
        uit.draden += p.draden;
        cursor = volgende(res);
      } while (cursor);
      if (open && opslag.meta().herstelOpen === open) opslag.zetMeta({ herstelOpen: null });
      if (uit.berichten) log(`Spiegel: herstel bracht ${uit.berichten} gemiste berichten binnen.`);
    } catch (e) {
      log(`Spiegel: herstel gestopt (${foutCode(e)}).`);
    } finally {
      herstelBezig = false;
    }
    return uit;
  }

  // De hele geschiedenis, nieuwste eerst. Na elke bladzijde staat de cursor in meta.import; een onderbroken
  // bladzijde komt bij de volgende tik of start opnieuw, en de upsert maakt daar geen dubbele berichten van.
  // `berichten` telt wat de import doorliep (elke vastgelegde bladzijde één keer). Klaar is klaar: daarna doet hij
  // niets meer.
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
      log(`Spiegel: import gestopt (${foutCode(e)}); bij de volgende tik gaat hij verder.`);
    }
    return stand;
  }

  function importeer() {
    if (!importBezig) importBezig = importRonde().finally(() => { importBezig = null; });
    return importBezig;
  }

  // De tik van 10 minuten: het herstel, en een import die nog niet klaar is weer op gang, zodat een fout hem niet tot
  // de volgende herstart stillegt. importBezig voorkomt een tweede import; de tijdbewaker houdt history op één per
  // minuut. De tik wacht niet op de import. Geeft de uitkomst van het herstel.
  function tik() {
    if (!opslag.meta().import?.klaar) importeer().catch(() => {});
    return herstel();
  }

  // ── Leden, emoji en profielfoto's: elke dag, en één keer na de eerste start ──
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

  // users.info per lid, de foto als avatars/<id>.jpg. Een onbekend lid of een mislukte download telt als mislukt;
  // stopt de hele ronde (geen users:read, Slack weg), dan staat er gestopt: true bij.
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
      uit.gestopt = true;
      log(foutCode(e) === 'missing_scope' ? "Spiegel: geen users:read, de profielfoto's blijven zoals ze waren."
        : `Spiegel: profielfoto's ophalen gestopt (${foutCode(e)}).`);
    }
    return uit;
  }

  // De drie na elkaar; zonder ledenlijst uit Slack de leden van `terugval()`. Lukken ze alle drie zonder te stoppen,
  // dan staat dat in meta.eersteSync. Geeft true als alles lukte.
  async function syncAlles(terugval = () => []) {
    const leden = await syncLeden();
    const emoji = await syncEmoji();
    const avatars = await syncAvatars(leden || terugval());
    const gelukt = leden !== null && emoji !== null && !avatars.gestopt;
    if (gelukt) opslag.zetMeta({ eersteSync: { klaar: true, op: new Date(nu()).toISOString() } });
    return gelukt;
  }

  // Eén keer na de start, zodat emoji, profielfoto's en leden er niet pas na de eerste 04:30 zijn. Tot het een keer
  // helemaal gelukt is, probeert elke start het opnieuw. Geeft null als het al eens lukte.
  async function eersteSync(terugval) {
    if (opslag.meta().eersteSync?.klaar) return null;
    return syncAlles(terugval);
  }

  // ── Geweerden ────────────────────────────────────────────────────────────────
  // meta.geweerd schrijft naKick (stand 'app'); hier alleen de vlag nogUitSlack terug op false na de kick.
  // De kick wacht in de rij van de bot (slackLimiter), en intussen kan "Weer toelaten" de regel weghalen. Daarom krijgt
  // kick(id, nogGeweerd) een tweede argument: de rij vraagt nogGeweerd() vlak voor de Slack-aanroep en slaat de kick
  // over als het false geeft. Na de kick wordt alleen een regel bijgewerkt die er nog is: wie weer is toegelaten, komt
  // nooit terug in geweerd. (Gebeurt het toelaten terwijl de kick al onderweg is, dan is Slack niet meer tegen te
  // houden; de auditlog zegt dan dat hij in Slack opnieuw uitgenodigd moet worden.)
  async function voerGeweerdUit(kick) {
    const gekickt = [];
    try {
      for (const [id, g] of Object.entries(opslag.meta().geweerd || {})) {
        if (g?.nogUitSlack !== true) continue;
        let overgeslagen = false;
        const nogGeweerd = () => {
          const ja = opslag.meta().geweerd?.[id]?.nogUitSlack === true;
          if (!ja) overgeslagen = true;
          return ja;
        };
        if (!nogGeweerd()) continue;
        try { await kick(id, nogGeweerd); }
        catch (e) { if (!['not_in_channel', 'cant_kick_self'].includes(foutCode(e))) throw e; }
        if (overgeslagen) continue;
        const geweerd = opslag.meta().geweerd || {};
        if (!Object.hasOwn(geweerd, id)) {
          audit(`${id} uit het Slack-kanaal gehaald, maar intussen weer toegelaten: nodig hem in Slack opnieuw uit`);
          gekickt.push(id);
          continue;
        }
        opslag.zetMeta({ geweerd: { ...geweerd, [id]: { ...geweerd[id], nogUitSlack: false } } });
        audit(`${id} uit het Slack-kanaal gehaald (geweerd tijdens stand app)`);
        gekickt.push(id);
      }
    } catch (e) {
      log(`Spiegel: geweerden uit Slack halen gestopt (${foutCode(e)}).`);
    }
    return { gekickt };
  }

  return { herstel, importeer, tik, syncLeden, syncEmoji, syncAvatars, syncAlles, eersteSync, voerGeweerdUit };
}

module.exports = { maakSpiegelTaken, maakDownload, openGat, NIET_BEWAARD };
