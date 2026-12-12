// ── App-server: de kanaalroutes ───────────────────────────────────────────────
// Lezen (berichten, draad, sinds, leden), schrijven (via lib/kanaalacties.js), bestanden en avatars, de live
// stroom (SSE), en de openbare emoji en de interne bestandsroute. Alles onder /app/api/ staat achter de sessie en
// magApp (`toegang`, in lib/appserver.js); de emoji zijn openbaar, /app/intern/ werkt alleen van binnen met het
// procesgeheim. Een bestand gaat alleen inline als de bytes een beeld zijn, met nosniff en een CSP die niets toestaat.
// Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §5, §12 en §13.

'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { beeldType } = require('./beeldtype.js');
const { vergelijkTs } = require('./kanaalopslag.js');
const { MAX_FOTO } = require('./kanaalacties.js');

const TS_RE = /^\d{10}\.\d{6}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const EMOJI_RE = /^[a-z0-9_+-]{1,64}$/;
const PAGINA = 50;
const MAX_FOTO_KOP = 32 * 1024; // de JSON-regel vóór de bytes van een foto
const HARTSLAG_MS = 25_000;
const MAX_STROMEN = 3; // per sessie; een vierde sluit de oudste
const MAX_SCHRIJVEN = 60; // bewerken, weghalen, reageren en gelezen per lid per minuut
const MINUUT = 60_000;
const ONJUIST = { fout: 'onjuist verzoek' };
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const PROXYKOPPEN = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'];

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isTs = (x) => typeof x === 'string' && TS_RE.test(x);

// Van binnen: van loopback en niet via een proxy (Tailscale zet X-Forwarded-For; de tunnel komt ook van 127.0.0.1).
function vanBinnen(req) {
  return LOOPBACK.has(req.socket.remoteAddress) && PROXYKOPPEN.every((k) => req.headers[k] === undefined);
}

// Tijdconstante vergelijking; een leeg verwacht geheim past nooit.
function geheimOk(gegeven, verwacht) {
  if (typeof gegeven !== 'string' || typeof verwacht !== 'string' || !verwacht) return false;
  const a = Buffer.from(gegeven);
  const b = Buffer.from(verwacht);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Koppen voor een bestand: een beeld inline met zijn echte type, al het andere als download (§12).
function bestandKoppen(buf) {
  const t = beeldType(buf);
  return {
    type: t ? t.mime : 'application/octet-stream',
    koppen: { 'Content-Disposition': t ? 'inline' : 'attachment', 'Content-Security-Policy': "default-src 'none'" },
  };
}

function maakKanaalRoutes({ deps, json, stuur, vasteKoppen, toegang, leesBody, teVaak }) {
  const { opslag, kanaalActies } = deps;
  const botUserId = () => (typeof deps.botUserId === 'function' ? deps.botUserId() : deps.botUserId);
  const klok = deps.klok || { setInterval, clearInterval };
  const schrijfTikken = new Map();
  const stromen = new Map(); // sessie → [{ sluit, res, userId }]

  // Een bericht zoals de app het krijgt: de Slack-vorm, en in stand 'slack' het label voor wat alleen in de app staat.
  const vorm = (m) => ({ ...opslag.slackVorm(m), ...(deps.stand === 'slack' && m.bron === 'app' && { alleenApp: true }) });

  // Een uitkomst van de kanaalacties als HTTP.
  function uitkomst(res, r) {
    const { ok, status, fout, ...rest } = r;
    return ok ? json(res, 200, { ok: true, ...rest }) : json(res, status, { fout });
  }

  async function stuurBestand(res, pad, { alleenBeeld = false, cache } = {}) {
    let buf;
    try { buf = await fs.readFile(pad); } catch (e) { if (e.code === 'ENOENT') return json(res, 404, { fout: 'niet gevonden' }); throw e; }
    const { type, koppen } = bestandKoppen(buf);
    if (alleenBeeld && type === 'application/octet-stream') return json(res, 404, { fout: 'niet gevonden' });
    return stuur(res, 200, buf, type, { ...koppen, ...(cache && { 'Cache-Control': cache }) });
  }

  // ── lezen ──
  function berichten(req, res, s, url) {
    const voor = url.searchParams.get('voor');
    if (voor !== null && !isTs(voor)) return json(res, 400, ONJUIST);
    const volg = opslag.volg(); // eerst: wat hierna verandert, komt via sinds
    const g = opslag.geschiedenis({ latest: voor || undefined, limit: PAGINA });
    return json(res, 200, {
      berichten: g.berichten.map(vorm), meer: g.meer, volg,
      laatstGelezen: opslag.meta().laatstGelezen?.[s.userId] ?? null, botUserId: botUserId() ?? null,
    });
  }

  function draad(req, res, s, url) {
    const ts = url.searchParams.get('ts');
    if (!isTs(ts)) return json(res, 400, ONJUIST);
    const lijst = opslag.draad(ts);
    if (!lijst.length) return json(res, 404, { fout: 'niet gevonden' });
    return json(res, 200, { berichten: lijst.map(vorm) });
  }

  // Wat sinds `volg` veranderde. Bij een antwoord ook zijn hoofdbericht (de teller van de antwoorden). Een volg van
  // vóór deze start, uit de toekomst of buiten de ring: 410, de app laadt de lijst opnieuw.
  function sinds(req, res, s, url) {
    const ruw = url.searchParams.get('volg');
    const w = /^\d{1,16}$/.test(ruw ?? '') ? opslag.wijzigingenSinds(Number(ruw)) : null;
    if (!w) return json(res, 410, { opnieuw: true });
    const per = new Map();
    for (const b of w.berichten) {
      per.set(b.ts, b.bron ? vorm(b) : { ts: b.ts, weg: true });
      if (b.thread_ts && b.thread_ts !== b.ts && !per.has(b.thread_ts)) {
        const hoofd = opslag.haal(b.thread_ts);
        if (hoofd) per.set(hoofd.ts, vorm(hoofd));
      }
    }
    return json(res, 200, { berichten: [...per.values()], volg: w.volg });
  }

  // De kanaalleden met naam en of er een avatar is, plus de Kroket God (voor @ in de invoer). In stand 'slack' de
  // leden volgens Slack, als de ledensync ze heeft; anders de bekende leden.
  async function leden(req, res) {
    const bot = botUserId();
    const slackLeden = deps.stand === 'slack' ? opslag.meta().slackLeden : null;
    const ids = Array.isArray(slackLeden) ? slackLeden : await deps.kanaalLeden();
    const uit = [];
    for (const id of new Set(ids)) {
      if (typeof id !== 'string' || id === bot) continue;
      const info = deps.lidInfo(id);
      if (info) uit.push({ id, naam: String(info.naam ?? id), avatar: !!opslag.avatarPad(id) });
    }
    if (bot) uit.push({ id: bot, naam: 'Kroket God', avatar: !!opslag.avatarPad(bot), bot: true });
    return json(res, 200, uit);
  }

  function bestand(req, res, s, url, id) {
    const pad = ID_RE.test(id) ? opslag.bestandPad(id) : null;
    return pad ? stuurBestand(res, pad) : json(res, 404, { fout: 'niet gevonden' });
  }

  function avatar(req, res, s, url, id) {
    const pad = ID_RE.test(id) ? opslag.avatarPad(id) : null;
    return pad ? stuurBestand(res, pad, { alleenBeeld: true }) : json(res, 404, { fout: 'niet gevonden' });
  }

  // ── schrijven ──
  function bericht(req, res, s, url, body) {
    if (!isObject(body) || typeof body.tekst !== 'string' || (body.draad !== undefined && typeof body.draad !== 'string')) return json(res, 400, ONJUIST);
    return kanaalActies.plaats(s.userId, { tekst: body.tekst, draad: body.draad }).then((r) => uitkomst(res, r));
  }

  function bewerk(req, res, s, url, body) {
    if (!isObject(body) || !isTs(body.ts) || typeof body.tekst !== 'string') return json(res, 400, ONJUIST);
    if (teVaak(schrijfTikken, s.userId, MAX_SCHRIJVEN, MINUUT)) return json(res, 429, { fout: 'te_vaak' });
    return kanaalActies.bewerk(s.userId, body.ts, body.tekst).then((r) => uitkomst(res, r));
  }

  function weg(req, res, s, url, body) {
    if (!isObject(body) || !isTs(body.ts)) return json(res, 400, ONJUIST);
    if (teVaak(schrijfTikken, s.userId, MAX_SCHRIJVEN, MINUUT)) return json(res, 429, { fout: 'te_vaak' });
    return kanaalActies.verwijder(s.userId, body.ts).then((r) => uitkomst(res, r));
  }

  function reactie(req, res, s, url, body) {
    if (!isObject(body) || !isTs(body.ts) || typeof body.naam !== 'string' || typeof body.aan !== 'boolean') return json(res, 400, ONJUIST);
    if (teVaak(schrijfTikken, s.userId, MAX_SCHRIJVEN, MINUUT)) return json(res, 429, { fout: 'te_vaak' });
    return kanaalActies.reageer(s.userId, body.ts, body.naam, body.aan).then((r) => uitkomst(res, r));
  }

  // POST /app/api/kanaal/foto, Content-Type: application/octet-stream. De body (Taak 11 bouwt hem):
  //   één regel UTF-8-JSON {"tekst":"…","draad":"<ts>","naam":"…"} (alle velden optioneel; schrijf hem met
  //   JSON.stringify, dus zonder \u-ontsnapping, en hoogstens 32 KB), dan "\n", dan de ruwe bytes van het beeld.
  // De tekst staat niet in de URL: een bijschrift van 4.000 tekens past niet in de 16 KB die Node en de tunnel voor de
  // kop toestaan. Geen "\n" in de eerste 32 KB, of kapotte JSON: 400. Het beeld mag 10 MB zijn (kanaalacties toetst
  // het, met de magische bytes, de lengte van de tekst en de limiet per uur); de body hoogstens 10 MB plus de kop.
  async function foto(req, res, s) {
    const body = await leesBody(req, MAX_FOTO + MAX_FOTO_KOP);
    if (body === null) return json(res, 413, { fout: 'te_groot' });
    const eind = body.subarray(0, MAX_FOTO_KOP).indexOf(0x0a);
    let kop;
    try { kop = eind < 0 ? null : JSON.parse(body.subarray(0, eind).toString('utf8')); } catch { kop = null; }
    const veld = (k) => kop[k] === undefined || typeof kop[k] === 'string';
    if (!isObject(kop) || !veld('tekst') || !veld('draad') || !veld('naam')) return json(res, 400, { fout: 'onjuist' });
    const r = await kanaalActies.foto(s.userId, {
      buf: body.subarray(eind + 1), naam: kop.naam || undefined, tekst: kop.tekst ?? '', draad: kop.draad || undefined,
    });
    return uitkomst(res, r);
  }

  // Schuift alleen vooruit.
  function gelezen(req, res, s, url, body) {
    if (!isObject(body) || !isTs(body.ts)) return json(res, 400, ONJUIST);
    if (teVaak(schrijfTikken, s.userId, MAX_SCHRIJVEN, MINUUT)) return json(res, 429, { fout: 'te_vaak' });
    const alle = opslag.meta().laatstGelezen || {};
    const oud = alle[s.userId];
    if (!isTs(oud) || vergelijkTs(body.ts, oud) > 0) opslag.zetMeta({ laatstGelezen: { ...alle, [s.userId]: body.ts } });
    return json(res, 200, { ok: true });
  }

  // ── live ──
  // `kanaal` (met volg) bij elke wijziging in de opslag, `postvak` (met ongelezen) bij een wijziging in het postvak
  // van dit lid, en elke 25 seconden een hartslag. Een gesloten verbinding meldt zich overal af.
  function stroom(req, res, s) {
    res.writeHead(200, { ...vasteKoppen, 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
    let dicht = false;
    const schrijf = (t) => { if (!dicht) res.write(t); };
    schrijf(': verbonden\n\n');
    const afOpslag = opslag.op('wijziging', ({ volg }) => schrijf(`event: kanaal\ndata: ${JSON.stringify({ volg })}\n\n`));
    const afPostvak = deps.postvak.op?.(({ userId }) => {
      if (userId === s.userId) schrijf(`event: postvak\ndata: ${JSON.stringify({ ongelezen: deps.postvak.ongelezen(s.userId) })}\n\n`);
    }) || (() => {});
    const hart = klok.setInterval(() => schrijf(': hartslag\n\n'), HARTSLAG_MS);
    const lijst = stromen.get(s.sessie) || [];
    const deze = { res, sluit, userId: s.userId };
    function sluit() {
      if (dicht) return;
      dicht = true;
      klok.clearInterval(hart);
      afOpslag();
      afPostvak();
      const i = lijst.indexOf(deze);
      if (i >= 0) lijst.splice(i, 1);
      if (!lijst.length && stromen.get(s.sessie) === lijst) stromen.delete(s.sessie);
    }
    res.on('close', sluit);
    lijst.push(deze);
    stromen.set(s.sessie, lijst);
    while (lijst.length > MAX_STROMEN) {
      const oud = lijst[0];
      oud.sluit();
      oud.res.end();
    }
  }

  // Sluit de live stromen van één sessie ({ sessie }) of van alle sessies van een lid ({ userId }), als de toegang
  // eindigt: uitloggen, ontkoppelen, sleutels intrekken, of een lid dat buitenstaander werd. Een stroom die openblijft,
  // zou anders tot de app hem zelf sluit nog meldingen sturen.
  function sluitStromen({ sessie, userId } = {}) {
    for (const [k, lijst] of [...stromen]) {
      for (const st of [...lijst]) {
        if ((sessie !== undefined && k === sessie) || (userId !== undefined && st.userId === userId)) {
          st.sluit();
          st.res.end();
        }
      }
    }
  }

  const LEZEN = { berichten, draad, sinds, leden };
  const SCHRIJVEN = { bericht, bewerk, weg, reactie, foto, gelezen };

  // Achter de sessie. true als de route hier hoort (ook als toegang hem weigerde).
  async function api(req, res, s, method, pad, url, body) {
    const uit = (tabel, k) => (Object.hasOwn(tabel, k) ? tabel[k] : undefined);
    let route;
    let id;
    if (method === 'GET' && pad.startsWith('/app/api/kanaal/')) route = uit(LEZEN, pad.slice(16));
    else if (method === 'POST' && pad.startsWith('/app/api/kanaal/')) route = uit(SCHRIJVEN, pad.slice(16));
    else if (method === 'GET' && pad === '/app/api/stroom') route = stroom;
    else if (method === 'GET' && pad.startsWith('/app/api/bestand/')) { route = bestand; id = pad.slice(17); }
    else if (method === 'GET' && pad.startsWith('/app/api/avatar/')) { route = avatar; id = pad.slice(16); }
    if (!route) return false;
    if (!(await toegang(res, s))) return true;
    // Een eigen bericht, bewerking of reactie is een tik: een noeming of postvakbericht vlak daarna is geen pushmelding.
    if (method === 'POST' && route !== gelezen) deps.tik?.(s.userId);
    await route(req, res, s, url, id ?? body);
    return true;
  }

  // Zonder sessie: de emoji (openbaar, een dag in de cache) en het interne bestand. true als afgehandeld.
  async function openbaar(req, res, method, pad, url) {
    if (method === 'GET' && pad.startsWith('/app/emoji/')) {
      const naam = pad.slice(11);
      const p = EMOJI_RE.test(naam) ? deps.emojiKluis?.pad(naam) : null;
      if (!p) json(res, 404, { fout: 'niet gevonden' });
      else await stuurBestand(res, p, { alleenBeeld: true, cache: 'public, max-age=86400' });
      return true;
    }
    if (method === 'GET' && pad.startsWith('/app/intern/bestand/')) {
      if (!vanBinnen(req) || !geheimOk(url.searchParams.get('k'), deps.procesGeheim)) json(res, 403, { fout: 'verboden' });
      else await bestand(req, res, null, url, pad.slice(20));
      return true;
    }
    return false;
  }

  return { api, openbaar, sluitStromen };
}

module.exports = { maakKanaalRoutes, vanBinnen, geheimOk };
