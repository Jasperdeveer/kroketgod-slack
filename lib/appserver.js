// ── iPhone-app: de tweede ingang op poort 3002 ──────────────────────────────────
// Een eigen http-listener in het botproces, alleen voor de app: de statische bestanden uit app/,
// inloggen met Slack (/app/oauth/*) en de app-API (/app/api/*). Het dashboard (3001) is hier niet
// bereikbaar. Via Tailscale Funnel staat deze poort op het open internet, daarom: een vaste lijst
// bestanden, Origin-controle op elke POST, bodies van hoogstens 64 KB, een limiet op inlogpogingen
// per IP, en een user token gaat nooit naar de telefoon. Een fout hier geeft 500 en wordt gelogd;
// het proces en het Slack-verkeer lopen gewoon door.

'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_BODY = 64 * 1024;
const MAX_STARTS = 20; // inlogpogingen per IP per uur
const UUR = 3600 * 1000;
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';

const STATISCH = {
  'index.html': 'text/html; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'blokken.js': 'text/javascript; charset=utf-8',
  'app.css': 'text/css; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json',
  'icoon-180.png': 'image/png',
  'icoon-512.png': 'image/png',
};

const VASTE_KOPPEN = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const VLAGGEN = 'HttpOnly; Secure; SameSite=Lax';
const sessieCookie = (waarde, maxAge = 7776000) => `kg_sessie=${waarde}; ${VLAGGEN}; Path=/app; Max-Age=${maxAge}`;
const pogingCookie = (waarde, maxAge = 600) => `kg_poging=${waarde}; ${VLAGGEN}; Path=/app/oauth; Max-Age=${maxAge}`;

// ── Pagina's na de Slack-callback, in de stem van de Kroket God ──
const pagina = (titel, inhoud) => '<!doctype html><html lang="nl"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + `<title>${titel}</title><link rel="stylesheet" href="/app/app.css"></head>`
  + `<body><main><h1>${titel}</h1>${inhoud}<p><em>De Almachtige Kroket God</em></p></main></body></html>`;

const GEBONDEN = pagina('Gezegend', '<p>De Hoge Frituurraad heeft uw komst bekrachtigd. Keer terug naar de app: daar wacht de frituurmand.</p>');
const codePagina = (code) => pagina('Uw heilige code', '<p>Dit venster is niet de app. Tik deze code in de app in:</p>'
  + `<p class="code"><strong>${code}</strong></p>`
  + '<p>Geef deze code aan niemand, ook niet aan wie zich op de Kroket God beroept. Wie hem kent, meldt zich in uw naam bij de frituurmand. Over tien minuten vervalt hij.</p>');
const DICHT = pagina('De poort is nog dicht', '<p>Deze app is voorlopig alleen voor de Opperkroket. Uw koppeling is niet bewaard. Wacht op het decreet dat de poort opent.</p>');
const VERLOPEN = pagina('Verlopen', '<p>Deze inlogpoging is verlopen of al gebruikt. Begin opnieuw in de app.</p>');
const AFGEBROKEN = pagina('Afgebroken', '<p>Slack gaf geen toestemming. Wilt u alsnog aansluiten, begin dan opnieuw in de app.</p>');
const MISLUKT = pagina('De frituur hapert', '<p>Slack antwoordde niet zoals het hoort. Probeer het straks opnieuw vanuit de app.</p>');

function stuur(res, status, inhoud, type, koppen = {}) {
  res.writeHead(status, { ...VASTE_KOPPEN, 'Content-Type': type, ...koppen });
  res.end(inhoud);
}
const json = (res, status, data, koppen) => stuur(res, status, JSON.stringify(data), 'application/json; charset=utf-8', koppen);
const html = (res, status, inhoud) => stuur(res, status, inhoud, 'text/html; charset=utf-8');
// Kaal, zonder naam of opmaak: een buitenstaander hoort niet te weten wat hier draait.
const nietBeschikbaar = (res) => stuur(res, 403, NIET_BESCHIKBAAR, 'text/plain; charset=utf-8');

function koekje(req, naam) {
  for (const deel of (req.headers.cookie || '').split(';')) {
    const i = deel.indexOf('=');
    if (i > 0 && deel.slice(0, i).trim() === naam) return deel.slice(i + 1).trim();
  }
  return undefined;
}

// Tailscale zet het echte adres achteraan in X-Forwarded-For; wat ervoor staat, kiest de client zelf.
function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  return xff ? xff.split(',').pop().trim() : req.socket.remoteAddress;
}

// Leest de body; null als hij groter is dan MAX_BODY (de rest wordt weggegooid).
function leesBody(req) {
  return new Promise((resolve, reject) => {
    const delen = [];
    let grootte = 0;
    req.on('data', (d) => { grootte += d.length; if (grootte > MAX_BODY) resolve(null); else delen.push(d); });
    req.on('end', () => resolve(Buffer.concat(delen).toString('utf8')));
    req.on('error', reject);
  });
}

function startAppServer({ poort = 3002, basisUrl, deps, appDir = path.join(__dirname, '..', 'app') }) {
  const herkomst = new URL(basisUrl).origin;
  const starts = new Map(); // ip → tijdstippen van starts in het afgelopen uur

  function teVeelStarts(ip) {
    const nu = Date.now();
    for (const [k, t] of starts) if (nu - t[t.length - 1] > UUR) starts.delete(k);
    const t = (starts.get(ip) || []).filter((x) => nu - x <= UUR);
    const teVeel = t.length >= MAX_STARTS;
    if (!teVeel) t.push(nu);
    starts.set(ip, t);
    return teVeel;
  }

  // { sessie, userId } of null; verlengt de cookie als de sessie net is verlengd.
  function sessieVan(req, res) {
    const sessie = koekje(req, 'kg_sessie');
    const s = deps.sessies.zoekSessie(sessie);
    if (!s) return null;
    if (s.verlengen) res.setHeader('Set-Cookie', sessieCookie(sessie));
    return { sessie, userId: s.userId };
  }

  const geefSessie = (res, sessie) => json(res, 200, { status: 'klaar' }, { 'Set-Cookie': [sessieCookie(sessie), pogingCookie('', 0)] });

  async function callback(req, res, q) {
    const code = q.get('code');
    const pogingId = q.get('state');
    if (!code || !pogingId) return html(res, 400, AFGEBROKEN);
    // Eerst de poging: een losse callback van internet mag nooit een call naar Slack opleveren.
    if (!deps.sessies.pogingWacht(pogingId)) return html(res, 400, VERLOPEN);
    let r;
    try { r = await deps.oauth.wissel(code); }
    catch (err) {
      console.error('⚠️ App: Slack-login mislukt:', err.data?.error || err.message);
      return html(res, 502, MISLUKT);
    }
    if (!r.teamId || r.teamId !== deps.teamId) { await deps.oauth.trekIn(r.token); return nietBeschikbaar(res); }
    const mag = await deps.magApp(r.userId);
    if (mag === 'buitenstaander') { await deps.oauth.trekIn(r.token); return nietBeschikbaar(res); }
    if (mag !== 'ja') { await deps.oauth.trekIn(r.token); return html(res, 403, DICHT); }
    const v = deps.sessies.voltooiPoging(pogingId, r, koekje(req, 'kg_poging'));
    if (v.status === 'gebonden') return html(res, 200, GEBONDEN);
    if (v.status === 'code') return html(res, 200, codePagina(v.code));
    // Een lid dat al gekoppeld is, krijgt van Slack dezelfde token terug: die niet intrekken.
    if (deps.sessies.userToken(r.userId) !== r.token) await deps.oauth.trekIn(r.token);
    return html(res, 400, VERLOPEN);
  }

  async function behandel(req, res) {
    const url = new URL(req.url, 'http://app');
    const pad = url.pathname;
    const { method } = req;
    let body;
    if (method === 'POST') {
      if (req.headers.origin !== herkomst) return json(res, 403, { fout: 'herkomst' });
      const ruw = await leesBody(req);
      if (ruw === null) return json(res, 413, { fout: 'te groot' });
      try { body = ruw ? JSON.parse(ruw) : {}; } catch { return json(res, 400, { fout: 'geen json' }); }
    }

    if (method === 'GET' && pad.startsWith('/app/')) {
      const naam = pad.slice(5) || 'index.html';
      if (Object.hasOwn(STATISCH, naam)) {
        try { return stuur(res, 200, await fs.readFile(path.join(appDir, naam)), STATISCH[naam]); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
      }
    }

    if (method === 'POST' && pad === '/app/oauth/start') {
      if (teVeelStarts(clientIp(req))) return json(res, 429, { fout: 'te vaak' });
      const { pogingId, geheim } = deps.sessies.startPoging();
      return json(res, 200, { url: deps.oauth.authorizeUrl(pogingId), poging: pogingId }, { 'Set-Cookie': pogingCookie(geheim) });
    }
    if (method === 'GET' && pad === '/app/oauth/callback') return callback(req, res, url.searchParams);
    if (method === 'GET' && pad === '/app/oauth/status') {
      const r = deps.sessies.haalSessie(url.searchParams.get('poging'), koekje(req, 'kg_poging'));
      return r.status === 'klaar' ? geefSessie(res, r.sessie) : json(res, 200, { status: r.status });
    }
    if (method === 'POST' && pad === '/app/oauth/code') {
      const { poging, code } = body ?? {};
      const r = deps.sessies.wisselCode(poging, koekje(req, 'kg_poging'), String(code ?? '').replace(/\D/g, ''));
      if (r.status === 'klaar') return geefSessie(res, r.sessie);
      return json(res, 200, r.status === 'fout' ? { status: 'fout', over: r.over } : { status: r.status });
    }

    if (pad.startsWith('/app/api/')) {
      const s = sessieVan(req, res);
      if (!s) return json(res, 401, { fout: 'niet ingelogd' });
      if (method === 'POST' && pad === '/app/api/uitloggen') {
        deps.sessies.beeindigSessie(s.sessie);
        deps.schermen.vergeet(s.sessie);
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
      if (method === 'POST' && pad === '/app/api/ontkoppel') {
        const token = deps.sessies.ontkoppel(s.userId);
        if (token) await deps.oauth.trekIn(token);
        deps.schermen.vergeet(s.sessie);
        return json(res, 200, { ok: true }, { 'Set-Cookie': sessieCookie('', 0) });
      }
    }
    return json(res, 404, { fout: 'niet gevonden' });
  }

  const server = http.createServer((req, res) => {
    behandel(req, res).catch((err) => {
      console.error('⚠️ App:', err?.stack || err);
      if (res.headersSent) res.destroy();
      else json(res, 500, { fout: 'intern' });
    });
  });
  server.on('error', (err) => console.error('⚠️ App-server:', err.message));
  server.listen(poort);
  return server;
}

module.exports = { startAppServer };
