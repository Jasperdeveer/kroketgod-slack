// Tests voor de app-server van de iPhone-app (deel 1: bestanden en inloggen; deel 2: Home, knoppen,
// vensters en postvak). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { once } = require('node:events');

const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'appserver-'));
process.env.KROKET_STATE_DIR = STATE;
const sessies = require('./appsessies.js');
const postvak = require('./apppostvak.js');
const { maakRegister } = require('./appregister.js');
const { maakSchermen } = require('./appschermen.js');
const { startAppServer, clientIp, maakEmojiKaart } = require('./appserver.js');
const { maakKanaalOpslag } = require('./kanaalopslag.js');
const { maakEmojiKluis } = require('./emojikluis.js');
const { maakKanaalActies } = require('./kanaalacties.js');

const APP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'appserver-app-'));
const INDEX = '<!doctype html><title>Kroketgod</title>';
fs.writeFileSync(path.join(APP_DIR, 'index.html'), INDEX);
const ECHTE_APP = path.join(__dirname, '..', 'app');

const BASIS = 'https://kroket.voorbeeld.ts.net';
const TOKEN = 'xoxp-GEHEIM';
const TEAM = 'T-KROKET';
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';

const echteNu = Date.now;
test.afterEach(() => {
  Date.now = echteNu;
  for (const f of ['appsleutels.json', 'appberichten.json']) fs.rmSync(path.join(STATE, f), { force: true });
});

// Nep-deps; `ingetrokken` en `vergeten` houden bij wat de server deed.
function nepDeps(over = {}) {
  const ingetrokken = [];
  const vergeten = [];
  const deps = {
    sessies,
    schermen: { vergeet: (s) => vergeten.push(s) },
    magApp: async () => 'ja',
    teamId: TEAM,
    appStand: (id) => ({ ik: { id } }),
    ...over,
    oauth: {
      authorizeUrl: (state) => `https://slack.com/oauth/v2/authorize?state=${state}`,
      wissel: async () => ({ userId: 'U1', teamId: TEAM, token: TOKEN, scope: 'chat:write,reactions:write' }),
      trekIn: async (t) => { ingetrokken.push(t); },
      ...over.oauth,
    },
  };
  return { deps, ingetrokken, vergeten };
}

// Start een server op een vrije poort, draait fn(vraag, rauw) en sluit hem altijd weer. appDir: standaard een map met
// alleen een kale index.html; ECHTE_APP voor de echte schil uit app/.
async function metServer(deps, fn, appDir = APP_DIR) {
  // Op 127.0.0.1 binden: met poort 0 op alle adressen kon macOS een poort geven waar een andere app al
  // op 127.0.0.1 luisterde, en dan kwam de fetch daar uit.
  const server = startAppServer({ poort: 0, host: '127.0.0.1', basisUrl: BASIS, deps, appDir });
  await once(server, 'listening');
  const { port } = server.address();
  const basis = `http://127.0.0.1:${port}`;
  const antwoorden = [];
  async function vraag(pad, { method = 'GET', body, cookie, origin = method === 'POST' ? BASIS : undefined, headers = {} } = {}) {
    const res = await fetch(basis + pad, {
      method,
      headers: { ...(origin && { origin }), ...(cookie && { cookie }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
      redirect: 'manual',
    });
    const a = { status: res.status, headers: res.headers, tekst: await res.text(), cookies: res.headers.getSetCookie() };
    antwoorden.push(a);
    return a;
  }
  // Zonder fetch, zodat paden als /app/../index.js niet vooraf worden opgeschoond.
  const rauw = (pad) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pad }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  try { return await fn(vraag, { rauw, antwoorden, basis, server }); }
  finally { server.closeAllConnections(); server.close(); }
}

// Waarde van een Set-Cookie uit een antwoord.
const koekje = (a, naam) => {
  const c = a.cookies.find((x) => x.startsWith(`${naam}=`));
  return c && c.slice(naam.length + 1).split(';')[0];
};
const json = (a) => JSON.parse(a.tekst);

// Een volledige login waarbij de callback het pogingcookie meekrijgt; geeft de sessie terug.
async function login(vraag) {
  const start = await vraag('/app/oauth/start', { method: 'POST' });
  const { poging } = json(start);
  const kg = `kg_poging=${koekje(start, 'kg_poging')}`;
  await vraag(`/app/oauth/callback?code=c&state=${poging}`, { cookie: kg });
  const status = await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg });
  return koekje(status, 'kg_sessie');
}

test('serveert index.html en weigert paden buiten de whitelist', async () => {
  await metServer(nepDeps().deps, async (vraag, { rauw }) => {
    const a = await vraag('/app/');
    assert.equal(a.status, 200);
    assert.equal(a.tekst, INDEX);
    assert.match(a.headers.get('content-type'), /^text\/html/);
    assert.equal((await vraag('/app/index.html')).tekst, INDEX);
    for (const pad of ['/app/../index.js', '/app/%2e%2e/index.js', '/app/lib/x', '/app//index.html', '/app/appserver.js', '/dashboard', '/health']) {
      assert.equal(await rauw(pad), 404, pad);
    }
    // op de whitelist maar (nog) niet aanwezig: 404, geen crash
    assert.equal((await vraag('/app/app.js')).status, 404);
    assert.equal((await vraag('/app/')).status, 200);
  });
});

test('/ en /app sturen door naar /app/', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    for (const pad of ['/', '/app']) {
      const a = await vraag(pad);
      assert.equal(a.status, 302, pad);
      assert.equal(a.headers.get('location'), '/app/', pad);
    }
  });
});

// ── De Tempel: de echte schil uit app/ (Taak 10) ──
const SCHIL_CACHE = 'no-cache';
const VAST_CACHE = 'public, max-age=86400';
// Of een PNG nergens doorzichtig is: resvg tekent hem op ware grootte, elke pixel moet alfa 255 hebben.
function ondoorzichtig(bestand) {
  const { Resvg } = require('@resvg/resvg-js');
  const png = fs.readFileSync(bestand);
  const b = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}"><image href="data:image/png;base64,${png.toString('base64')}" width="${b}" height="${h}"/></svg>`;
  const px = new Resvg(svg).render().pixels;
  for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) return false;
  return true;
}

// Alle src- en href-waarden in een html-tekst.
const bronnenIn = (htmlTekst) => [...htmlTekst.matchAll(/\b(?:src|href)\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1]);

test('manifest heet De Tempel, standalone, met iconen 180 en 512', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const a = await vraag('/app/manifest.webmanifest');
    assert.equal(a.status, 200);
    assert.match(a.headers.get('content-type'), /^application\/manifest\+json/);
    const m = JSON.parse(a.tekst);
    assert.equal(m.name, 'De Tempel');
    assert.equal(m.short_name, 'De Tempel');
    assert.equal(m.display, 'standalone');
    assert.deepEqual(m.icons.map((i) => i.sizes).sort(), ['180x180', '512x512', '512x512']);
    for (const i of m.icons) {
      const pad = new URL(i.src, `${BASIS}/app/manifest.webmanifest`).pathname;
      const b = await vraag(pad);
      assert.equal(b.status, 200, pad);
      assert.equal(b.headers.get('content-type'), 'image/png', pad);
    }
    // Een maskable icoon voor Android en de rest, ondoorzichtig tot in de hoeken.
    const maskable = m.icons.filter((i) => i.purpose === 'maskable');
    assert.deepEqual(maskable.map((i) => [i.src, i.sizes]), [['icoon-maskable-512.png', '512x512']]);
    assert.ok(ondoorzichtig(path.join(ECHTE_APP, 'icoon-maskable-512.png')), 'maskable: geen doorzichtige pixels');
    // Ook de iPhone kent de naam, en de statusbalk is doorzichtig.
    const index = (await vraag('/app/')).tekst;
    // Het icoon op het beginscherm van de iPhone is ondoorzichtig: iOS vult doorzichtig anders zwart.
    const appleIcoon = index.match(/<link rel="apple-touch-icon" href="([^"]+)">/);
    assert.ok(appleIcoon, 'apple-touch-icon');
    assert.equal((await vraag(`/app/${appleIcoon[1]}`)).status, 200);
    assert.ok(ondoorzichtig(path.join(ECHTE_APP, appleIcoon[1])), `${appleIcoon[1]}: geen doorzichtige pixels`);
    assert.match(index, /<meta name="apple-mobile-web-app-title" content="De Tempel">/);
    assert.match(index, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
    assert.match(index, /viewport-fit=cover/);
  }, ECHTE_APP);
});

test('sw.js wordt geserveerd met Service-Worker-Allowed /app/', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const a = await vraag('/app/sw.js');
    assert.equal(a.status, 200);
    assert.match(a.headers.get('content-type'), /^text\/javascript/);
    assert.equal(a.headers.get('service-worker-allowed'), '/app/');
    assert.equal(a.headers.get('cache-control'), SCHIL_CACHE);
    // Alleen sw.js krijgt die kop.
    assert.equal((await vraag('/app/app.js')).headers.get('service-worker-allowed'), null);
  }, ECHTE_APP);
});

test('index.html laadt geen externe bronnen', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const index = (await vraag('/app/')).tekst;
    const bronnen = bronnenIn(index);
    assert.ok(bronnen.length >= 8, 'index.html noemt zijn bestanden');
    for (const b of bronnen) {
      assert.doesNotMatch(b, /^(https?:)?\/\//i, b);
      const u = new URL(b, `${BASIS}/app/`);
      assert.equal(u.origin, BASIS, b);
      assert.ok(u.pathname.startsWith('/app/'), b);
      assert.equal((await vraag(u.pathname)).status, 200, `${b} wordt geserveerd`);
    }
    assert.doesNotMatch(index, /<script(?![^>]*\bsrc=)[^>]*>/i, 'geen inline scripts');
    assert.doesNotMatch(index, /\sstyle=|<style/i, 'geen inline stijl (de CSP staat hem niet toe)');
    // Ook de stijl haalt niets van buiten: alleen eigen lettertypen.
    const css = (await vraag('/app/app.css')).tekst;
    assert.doesNotMatch(css, /@import/i);
    const urls = [...css.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]).filter((u) => !u.startsWith('data:'));
    assert.ok(urls.some((u) => /fonts\/.+\.(woff2|ttf)$/.test(u)), 'een eigen lettertype');
    for (const u of urls) {
      const v = new URL(u, `${BASIS}/app/app.css`);
      assert.equal(v.origin, BASIS, u);
      assert.equal((await vraag(v.pathname)).status, 200, `${u} wordt geserveerd`);
    }
  }, ECHTE_APP);
});

test('cachekoppen: de schil no-cache, lettertypen, iconen en opstartschermen een dag, de rest private no-store', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const index = (await vraag('/app/')).tekst;
    for (const p of ['/app/', '/app/index.html', '/app/welkom', '/app/sw.js', '/app/manifest.webmanifest', '/app/app.js',
      '/app/app.css', '/app/blokken.js', '/app/invoer.js', '/app/tempellaag.js', '/app/acties.js', '/app/uitslag.js', '/app/uitkomst.js', '/app/actiescherm.js', '/app/vandaag.js', '/app/spelen.js', '/app/rijk.js', '/app/ik-tab.js', '/app/grapjes.js', '/app/instellingen.js']) {
      const a = await vraag(p);
      assert.equal(a.status, 200, p);
      assert.equal(a.headers.get('cache-control'), SCHIL_CACHE, p);
    }
    const opstart = bronnenIn(index).filter((b) => b.startsWith('opstart/'));
    assert.ok(opstart.length >= 9, 'opstartschermen per iPhone-formaat');
    // De Tempel is altijd donker (Nachtfrituur): per formaat één opstartscherm, zonder kleurschema in de media-query.
    const links = [...index.matchAll(/<link rel="apple-touch-startup-image" href="([^"]+)" media="([^"]+)">/g)];
    assert.equal(links.length, opstart.length);
    assert.equal(links.filter(([, , m]) => /prefers-color-scheme/.test(m)).length, 0);
    assert.ok(links.every(([, href]) => !href.includes('-licht')));
    assert.equal(new Set(links.map(([, , m]) => m)).size, links.length, 'één plaatje per formaat');
    const lettertype = bronnenIn(index).find((b) => b.startsWith('fonts/'));
    assert.ok(lettertype, 'het lettertype wordt vooraf geladen');
    for (const b of ['icoon-180.png', 'icoon-512.png', 'icoon-apple-180.png', 'icoon-maskable-512.png', lettertype, ...opstart]) {
      const a = await vraag(`/app/${b}`);
      assert.equal(a.status, 200, b);
      assert.equal(a.headers.get('cache-control'), VAST_CACHE, b);
    }
    for (const p of ['/app/bestaat-niet', '/app/opstart/1x1.png', '/app/opstart/1179x2556-donker.png', '/app/fonts/geheim.ttf', '/app/welkom/x', '/app/stand']) {
      assert.equal((await vraag(p)).headers.get('cache-control'), 'private, no-store', p);
    }
  }, ECHTE_APP);
});

test('/app/welkom geeft de schil zonder sessie, en /app/stand zegt de stand', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const welkom = await vraag('/app/welkom');
    assert.equal(welkom.status, 200);
    assert.equal(welkom.tekst, INDEX);
    assert.match(welkom.headers.get('content-type'), /^text\/html/);
    assert.equal((await vraag('/app/welkom/x')).status, 404);
    // Met Slack-login (en zonder stand in de deps) is het stand slack.
    const stand = await vraag('/app/stand');
    assert.equal(stand.status, 200);
    assert.deepEqual(json(stand), { stand: 'slack' });
    assert.equal((await vraag('/app/stand', { method: 'POST' })).status, 404);
  });
  await metServer({ ...nepDeps().deps, oauth: null, stand: 'app' }, async (vraag) => {
    assert.deepEqual(json(await vraag('/app/stand')), { stand: 'app' });
  });
});

test('de service worker bewaart alleen de schil, nooit de API of iets van een lid', async () => {
  const { SCHIL, schilSleutel } = require('../app/sw.js');
  for (const p of ['/app/api/home', '/app/api/stand', '/app/api/stroom', '/app/api/postvak', '/app/api/ik', '/app/api/kanaal/berichten',
    '/app/api/bestand/abc', '/app/api/avatar/U1', '/app/emoji/kroket', '/app/oauth/callback', '/app/oauth/status',
    '/app/stand', '/app/intern/bestand/x', '/app/opstart/1179x2556.png', '/dashboard', '/app/../app.js']) {
    assert.equal(schilSleutel(p, false, '/app/'), null, p);
    assert.equal(schilSleutel(p, true, '/app/'), null, `${p} (navigatie)`);
  }
  for (const p of ['/app/', '/app/welkom', '/app/index.html']) assert.equal(schilSleutel(p, true, '/app/'), 'index.html', p);
  assert.equal(schilSleutel('/app/app.js', false, '/app/'), 'app.js');
  assert.equal(schilSleutel('/app/fonts/DMSerifDisplay-Italic.ttf', false, '/app/'), 'fonts/DMSerifDisplay-Italic.ttf');
  // Alles wat hij vooraf bewaart, bestaat echt en is openbaar.
  await metServer(nepDeps().deps, async (vraag) => {
    for (const p of SCHIL) {
      const a = await vraag(`/app/${p}`);
      assert.equal(a.status, 200, p);
      assert.ok([SCHIL_CACHE, VAST_CACHE].includes(a.headers.get('cache-control')), p);
    }
  }, ECHTE_APP);
});

test('zet CSP, nosniff en no-referrer op elk antwoord', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const antwoorden = [
      await vraag('/app/'),
      await vraag('/app/bestaat-niet'),
      await vraag('/app/oauth/start', { method: 'POST', origin: 'https://boef.example' }),
      await vraag('/app/api/home'),
      await vraag('/app/oauth/callback?error=access_denied&state=x'),
    ];
    for (const a of antwoorden) {
      assert.equal(a.headers.get('content-security-policy'), "default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'");
      assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(a.headers.get('referrer-policy'), 'no-referrer');
    }
  });
});

test('POST zonder of met vreemde Origin → 403', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    // '' = geen Origin-header
    for (const origin of ['', 'https://boef.example', 'null', `${BASIS}:8443`, 'http://kroket.voorbeeld.ts.net']) {
      const a = await vraag('/app/oauth/start', { method: 'POST', origin });
      assert.equal(a.status, 403, String(origin));
      assert.equal(a.cookies.length, 0);
    }
    assert.equal((await vraag('/app/oauth/start', { method: 'POST' })).status, 200);
  });
});

test('body boven 64 KB → 413', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const groot = await vraag('/app/oauth/code', { method: 'POST', body: 'x'.repeat(64 * 1024 + 1) });
    assert.equal(groot.status, 413);
    // net onder de grens wordt gewoon gelezen
    const net = await vraag('/app/oauth/code', { method: 'POST', body: { poging: 'p', code: '1'.repeat(60 * 1024) } });
    assert.equal(net.status, 200);
    assert.deepEqual(json(net), { status: 'onbekend' });
  });
});

test('401 zonder geldige sessie op /app/api/*', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    assert.equal((await vraag('/app/api/uitloggen', { method: 'POST' })).status, 401);
    assert.equal((await vraag('/app/api/ontkoppel', { method: 'POST', cookie: 'kg_sessie=nep' })).status, 401);
    assert.equal((await vraag('/app/api/home')).status, 401);
    assert.equal((await vraag('/app/api/stand')).status, 401);
  });
});

test('volledige login met cookie: start → callback met kg_poging → status klaar met kg_sessie', async () => {
  const { deps, vergeten } = nepDeps();
  await metServer(deps, async (vraag) => {
    const start = await vraag('/app/oauth/start', { method: 'POST' });
    assert.equal(start.status, 200);
    const { url, poging } = json(start);
    assert.equal(url, `https://slack.com/oauth/v2/authorize?state=${poging}`);
    const pogingCookie = start.cookies.find((c) => c.startsWith('kg_poging='));
    assert.match(pogingCookie, /^kg_poging=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Lax; Path=\/app\/oauth; Max-Age=600$/);
    const kg = `kg_poging=${koekje(start, 'kg_poging')}`;

    assert.deepEqual(json(await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg })), { status: 'wacht' });
    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`, { cookie: kg });
    assert.equal(cb.status, 200);
    assert.match(cb.headers.get('content-type'), /^text\/html/);
    assert.doesNotMatch(cb.tekst, /\d{6}/); // geen code nodig
    assert.equal(sessies.userToken('U1'), null, 'gekoppeld pas bij het afgeven van de sessie');

    const status = await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg });
    assert.deepEqual(json(status), { status: 'klaar' });
    assert.ok(status.cookies.some((c) => /^kg_sessie=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Lax; Path=\/app; Max-Age=7776000$/.test(c)));
    assert.ok(status.cookies.includes('kg_poging=; HttpOnly; Secure; SameSite=Lax; Path=/app/oauth; Max-Age=0'));
    const sessie = koekje(status, 'kg_sessie');
    assert.equal(sessies.zoekSessie(sessie).userId, 'U1');

    // uitloggen beëindigt alleen deze sessie
    const andere = await login(vraag);
    const uit = await vraag('/app/api/uitloggen', { method: 'POST', cookie: `kg_sessie=${sessie}` });
    assert.equal(uit.status, 200);
    assert.ok(uit.cookies.includes('kg_sessie=; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=0'));
    assert.equal(sessies.zoekSessie(sessie), null);
    assert.equal(sessies.zoekSessie(andere).userId, 'U1');
    assert.deepEqual(vergeten, [sessie]);
  });
});

test('login zonder cookie: callback toont 6 cijfers, status=code, code wisselen geeft sessie', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const start = await vraag('/app/oauth/start', { method: 'POST' });
    const { poging } = json(start);
    const kg = `kg_poging=${koekje(start, 'kg_poging')}`;

    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`); // in Safari: geen cookie
    assert.equal(cb.status, 200);
    const code = cb.tekst.match(/\b(\d{6})\b/)[1];
    assert.match(cb.tekst, /aan niemand/);

    assert.deepEqual(json(await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg })), { status: 'code' });
    const fout = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    assert.deepEqual(json(await vraag('/app/oauth/code', { method: 'POST', cookie: kg, body: { poging, code: fout } })), { status: 'fout', over: 4 });
    // zonder pogingcookie helpt de juiste code niet
    assert.deepEqual(json(await vraag('/app/oauth/code', { method: 'POST', body: { poging, code } })), { status: 'fout', over: 3 });

    // spaties en streepjes uit het intikken worden genegeerd
    const goed = await vraag('/app/oauth/code', { method: 'POST', cookie: kg, body: { poging, code: ` ${code.slice(0, 3)} - ${code.slice(3)} ` } });
    assert.deepEqual(json(goed), { status: 'klaar' });
    assert.equal(sessies.zoekSessie(koekje(goed, 'kg_sessie')).userId, 'U1');
  });
});

test('afgebroken of verlopen callback: geen sessie, en een losse token wordt ingetrokken', async () => {
  let gewisseld = 0;
  let tijdensWissel = () => {};
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => { gewisseld += 1; tijdensWissel(); return { userId: 'U1', teamId: TEAM, token: TOKEN, scope: '' }; } } });
  // de poging verloopt terwijl Slack de code wisselt
  const verloop = () => { const later = echteNu() + 11 * 60 * 1000; Date.now = () => later; };
  await metServer(deps, async (vraag) => {
    assert.equal((await vraag('/app/oauth/callback?error=access_denied&state=x')).status, 400);
    assert.equal(gewisseld, 0);

    let { poging } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    tijdensWissel = verloop;
    assert.equal((await vraag(`/app/oauth/callback?code=c&state=${poging}`)).status, 400);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), null);

    // is het lid al gekoppeld, dan geeft Slack dezelfde token: die blijft staan
    Date.now = echteNu;
    tijdensWissel = () => {};
    await login(vraag);
    ({ poging } = json(await vraag('/app/oauth/start', { method: 'POST' })));
    tijdensWissel = verloop;
    assert.equal((await vraag(`/app/oauth/callback?code=c&state=${poging}`)).status, 400);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), TOKEN);
  });
});

test('callback met onbekende, verlopen of gebruikte state roept wissel niet aan', async () => {
  let gewisseld = 0;
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => { gewisseld += 1; return { userId: 'U1', teamId: TEAM, token: TOKEN, scope: '' }; } } });
  await metServer(deps, async (vraag) => {
    await login(vraag); // wisselt één keer; daarna is die poging gebruikt
    assert.equal(gewisseld, 1);
    const { poging: gebruikt } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    await vraag(`/app/oauth/callback?code=c&state=${gebruikt}`); // geeft een code, poging staat niet meer op 'wacht'
    assert.equal(gewisseld, 2);
    const { poging: oud } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    const later = echteNu() + 11 * 60 * 1000;
    Date.now = () => later;
    for (const state of ['bestaat-niet', gebruikt, oud]) {
      const a = await vraag(`/app/oauth/callback?code=c&state=${state}`);
      assert.equal(a.status, 400, state);
      assert.match(a.tekst, /verlopen/);
    }
    assert.equal(gewisseld, 2);
    assert.deepEqual(ingetrokken, []);
  });
});

test('na één wissel (gelukt of mislukt) gaat dezelfde poging nooit nog eens naar Slack', async () => {
  let gewisseld = 0;
  let houdVast = false; // de eerstvolgende wissel wacht op laatGaan
  let laatGaan;
  let gestart;
  const poort = new Promise((r) => { laatGaan = r; });
  const tweedeWissel = new Promise((r) => { gestart = r; }); // vervuld zodra de vastgehouden wissel loopt
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => {
    gewisseld += 1;
    if (houdVast) { houdVast = false; gestart(); await poort; }
    throw Object.assign(new Error('nee'), { data: { error: 'invalid_code' } });
  } } });
  await stil(() => metServer(deps, async (vraag) => {
    const { poging } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    const eerst = await vraag(`/app/oauth/callback?code=c&state=${poging}`);
    assert.equal(eerst.status, 502);
    assert.match(eerst.tekst, /hapert/);
    const nogEens = await vraag(`/app/oauth/callback?code=c&state=${poging}`);
    assert.equal(nogEens.status, 400);
    assert.match(nogEens.tekst, /verlopen/);
    assert.equal(gewisseld, 1);
    // twee callbacks tegelijk: de tweede wacht niet op de eerste en gaat niet naar Slack
    const { poging: p2 } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    houdVast = true;
    const lopend = vraag(`/app/oauth/callback?code=c&state=${p2}`);
    await tweedeWissel;
    assert.equal((await vraag(`/app/oauth/callback?code=c&state=${p2}`)).status, 400);
    laatGaan();
    assert.equal((await lopend).status, 502);
    assert.equal(gewisseld, 2);
    assert.deepEqual(ingetrokken, []);
  }));
});

test('token met een andere scope dan chat:write en reactions:write → ingetrokken, niet bewaard', async () => {
  let scope = 'chat:write,reactions:write,channels:history';
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => ({ userId: 'U1', teamId: TEAM, token: TOKEN, scope }) } });
  await metServer(deps, async (vraag) => {
    const { poging } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`);
    assert.equal(cb.status, 403);
    assert.equal(cb.tekst, NIET_BESCHIKBAAR);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), null);
    // volgorde en spaties tellen niet; minder mag
    for (const goed of [' reactions:write , chat:write ', 'chat:write']) {
      scope = goed;
      const start = await vraag('/app/oauth/start', { method: 'POST' });
      const { poging: p } = json(start);
      const kg = `kg_poging=${koekje(start, 'kg_poging')}`;
      assert.equal((await vraag(`/app/oauth/callback?code=c&state=${p}`, { cookie: kg })).status, 200, goed);
      assert.deepEqual(json(await vraag(`/app/oauth/status?poging=${p}`, { cookie: kg })), { status: 'klaar' }, goed);
      assert.equal(sessies.userToken('U1'), TOKEN);
    }
    assert.deepEqual(ingetrokken, [TOKEN]);
  });
});

test('callback van ander team → niet beschikbaar en token ingetrokken', async () => {
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => ({ userId: 'U1', teamId: 'T-ANDER', token: TOKEN, scope: '' }) } });
  await metServer(deps, async (vraag) => {
    const { poging } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`);
    assert.equal(cb.status, 403);
    assert.equal(cb.tekst, NIET_BESCHIKBAAR);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), null);
  });
});

test('buitenstaander → exact "Deze app is niet beschikbaar." en trekIn aangeroepen', async () => {
  const { deps, ingetrokken } = nepDeps({ magApp: async () => 'buitenstaander' });
  await metServer(deps, async (vraag) => {
    const start = await vraag('/app/oauth/start', { method: 'POST' });
    const { poging } = json(start);
    const kg = `kg_poging=${koekje(start, 'kg_poging')}`;
    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`, { cookie: kg });
    assert.equal(cb.status, 403);
    assert.equal(cb.tekst, NIET_BESCHIKBAAR);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), null);
    assert.deepEqual(json(await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg })), { status: 'wacht' });
  });
});

test('dicht voor niet-eigenaar → vriendelijke weigering, token ingetrokken', async () => {
  const { deps, ingetrokken } = nepDeps({ magApp: async () => 'dicht' });
  await metServer(deps, async (vraag) => {
    const { poging } = json(await vraag('/app/oauth/start', { method: 'POST' }));
    const cb = await vraag(`/app/oauth/callback?code=c&state=${poging}`);
    assert.equal(cb.status, 403);
    assert.match(cb.headers.get('content-type'), /^text\/html/);
    assert.match(cb.tekst, /Opperkroket/);
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.equal(sessies.userToken('U1'), null);
  });
});

test('meer dan 20 starts per uur van één IP → 429', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    // Het echte adres staat achteraan in X-Forwarded-For; wat ervoor staat, verzint de client zelf.
    const start = (ip, links) => vraag('/app/oauth/start', { method: 'POST', headers: { 'x-forwarded-for': `${links}, ${ip}` } });
    for (let i = 0; i < 20; i++) assert.equal((await start('203.0.113.9', `10.0.0.${i}`)).status, 200);
    assert.equal((await start('203.0.113.9', '10.0.0.99')).status, 429);
    assert.equal((await start('198.51.100.1', '10.0.0.1')).status, 200);
    const later = echteNu() + 61 * 60 * 1000;
    Date.now = () => later;
    assert.equal((await start('203.0.113.9', '10.0.0.1')).status, 200);
  });
});

// Een nep-startPoging, zodat de tests de grenzen van de route meten en niet die van het bestand.
const losseStart = () => ({ ...sessies, startPoging: () => ({ pogingId: 'p', geheim: 'g' }) });

test('meer dan 120 starts per uur in totaal → 429, ook voor een nieuw IP', async () => {
  await metServer(nepDeps({ sessies: losseStart() }).deps, async (vraag) => {
    const start = (ip) => vraag('/app/oauth/start', { method: 'POST', headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < 120; i++) assert.equal((await start(`203.0.113.${i}`)).status, 200, String(i));
    assert.equal((await start('198.51.100.1')).status, 429);
    const later = echteNu() + 61 * 60 * 1000;
    Date.now = () => later;
    assert.equal((await start('198.51.100.1')).status, 200);
  });
});

test('IPv6 telt per /64; IPv4 en IPv4-in-IPv6 per adres', async () => {
  await metServer(nepDeps({ sessies: losseStart() }).deps, async (vraag) => {
    const start = (ip) => vraag('/app/oauth/start', { method: 'POST', headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < 20; i++) assert.equal((await start(`2001:db8:1:2::${i.toString(16)}`)).status, 200);
    // hetzelfde /64, anders geschreven
    assert.equal((await start('2001:0db8:0001:0002:ffff:0:0:1')).status, 429);
    assert.equal((await start('2001:DB8:1:2:a:b:1.2.3.4')).status, 429);
    assert.equal((await start('2001:db8:1:3::1')).status, 200);
    for (let i = 0; i < 20; i++) assert.equal((await start('::ffff:203.0.113.9')).status, 200);
    assert.equal((await start('::ffff:203.0.113.9')).status, 429);
    assert.equal((await start('::ffff:203.0.113.10')).status, 200);
    assert.equal((await start('203.0.113.9')).status, 200);
  });
});

// Eerst het budget per IP; alleen wat daar doorkomt, telt voor het totaal. Anders maakt één IP met 120 pogingen (20
// doorgelaten, 100 geweigerd) het totaal op, en kan niemand een uur lang inloggen.
test('pogingen van IP A boven zijn eigen budget blokkeren IP B niet', async () => {
  await metServer(nepDeps({ sessies: losseStart() }).deps, async (vraag) => {
    const start = (ip) => vraag('/app/oauth/start', { method: 'POST', headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < 200; i++) assert.equal((await start('203.0.113.66')).status, i < 20 ? 200 : 429, `A ${i}`);
    for (let i = 0; i < 20; i++) assert.equal((await start('198.51.100.7')).status, 200, `B ${i}`);
    assert.equal((await start('198.51.100.7')).status, 429, 'B heeft nu zijn eigen budget op');
    // Het totaal telt alleen de doorgelaten starts: 40 van de 120.
    for (let i = 0; i < 80; i++) assert.equal((await start(`192.0.2.${i}`)).status, 200, `C ${i}`);
    assert.equal((await start('192.0.2.200')).status, 429, 'het totaal is op');
  });
});

// ── Het IP van de bezoeker achter de Cloudflare Tunnel (spec §13) ──
// De koppen tellen alleen van een vertrouwde buur: loopback of een privé-adres (cloudflared over het docker-netwerk).
test('clientIp: CF-Connecting-IP, anders het laatste in X-Forwarded-For, anders de socket; koppen alleen van een vertrouwde buur', () => {
  const ip = (remoteAddress, headers = {}) => clientIp({ headers, socket: { remoteAddress } });
  const XFF = '198.51.100.1, 198.51.100.9';
  for (const buur of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '10.1.2.3', '172.16.0.1', '172.18.0.5', '172.31.255.254',
    '192.168.1.20', '::ffff:172.18.0.5', '::ffff:10.0.0.9', 'fc00::1', 'fd12:3456::7']) {
    assert.equal(ip(buur, { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': XFF }), '203.0.113.7', buur);
    assert.equal(ip(buur, { 'x-forwarded-for': XFF }), '198.51.100.9', buur);
    assert.equal(ip(buur), buur, buur);
  }
  // Een buur op het open internet (of buiten de privé-blokken): zijn koppen tellen niet.
  for (const vreemd of ['203.0.113.50', '::ffff:203.0.113.50', '172.15.0.1', '172.32.0.1', '11.0.0.1', '192.169.0.1', '2001:db8::5', 'fe80::1']) {
    assert.equal(ip(vreemd, { 'cf-connecting-ip': '1.2.3.4' }), vreemd, vreemd);
    assert.equal(ip(vreemd, { 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': XFF }), vreemd, vreemd);
  }
  // Een kop die geen IP-adres is: de volgende bron.
  assert.equal(ip('127.0.0.1', { 'cf-connecting-ip': 'onzin', 'x-forwarded-for': XFF }), '198.51.100.9');
  assert.equal(ip('127.0.0.1', { 'cf-connecting-ip': '', 'x-forwarded-for': '198.51.100.1, onzin' }), '127.0.0.1');
  assert.equal(ip('127.0.0.1', { 'cf-connecting-ip': '1.2.3.4, 5.6.7.8' }), '127.0.0.1');
  assert.equal(ip('127.0.0.1', { 'cf-connecting-ip': ' 2001:db8::1 ' }), '2001:db8::1');
  assert.equal(ip('127.0.0.1', { 'x-forwarded-for': '198.51.100.1,' }), '127.0.0.1');
});

test('de grens per IP telt op CF-Connecting-IP; zonder die kop op het laatste adres in X-Forwarded-For', async () => {
  await metServer(nepDeps({ sessies: losseStart() }).deps, async (vraag) => {
    const start = (headers) => vraag('/app/oauth/start', { method: 'POST', headers });
    const XFF = { 'x-forwarded-for': '198.51.100.1, 198.51.100.9' };
    for (let i = 0; i < 20; i++) assert.equal((await start({ 'cf-connecting-ip': '203.0.113.7', ...XFF })).status, 200, String(i));
    assert.equal((await start({ 'cf-connecting-ip': '203.0.113.7', ...XFF })).status, 429);
    assert.equal((await start({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' })).status, 429, 'hetzelfde IP, via X-Forwarded-For');
    for (let i = 0; i < 20; i++) assert.equal((await start(XFF)).status, 200, `xff ${i}`);
    assert.equal((await start(XFF)).status, 429);
    assert.equal((await start({ 'cf-connecting-ip': '198.51.100.9' })).status, 429, '198.51.100.9 is op');
    assert.equal((await start({ 'cf-connecting-ip': '198.51.100.1' })).status, 200, 'wat ervoor staat, telt niet');
  });
});

test('startPoging vol (te veel levende pogingen) → 429 zonder cookie', async () => {
  await metServer(nepDeps({ sessies: { ...sessies, startPoging: () => null } }).deps, async (vraag) => {
    const a = await vraag('/app/oauth/start', { method: 'POST' });
    assert.equal(a.status, 429);
    assert.equal(a.cookies.length, 0);
  });
});

test('geen enkel antwoord bevat ooit de user token', async () => {
  await metServer(nepDeps().deps, async (vraag, { antwoorden }) => {
    const sessie = await login(vraag);
    // ook de route via de code
    const start = await vraag('/app/oauth/start', { method: 'POST' });
    const { poging } = json(start);
    const kg = `kg_poging=${koekje(start, 'kg_poging')}`;
    const code = (await vraag(`/app/oauth/callback?code=c&state=${poging}`)).tekst.match(/\b(\d{6})\b/)[1];
    await vraag(`/app/oauth/status?poging=${poging}`, { cookie: kg });
    await vraag('/app/oauth/code', { method: 'POST', cookie: kg, body: { poging, code } });
    await vraag('/app/api/uitloggen', { method: 'POST', cookie: `kg_sessie=${sessie}` });
    await vraag('/app/api/ontkoppel', { method: 'POST', cookie: `kg_sessie=${await login(vraag)}` });
    assert.ok(antwoorden.length >= 12);
    for (const a of antwoorden) {
      assert.ok(!a.tekst.includes(TOKEN));
      for (const [k, v] of a.headers) assert.ok(!v.includes(TOKEN), k);
    }
  });
});

test('ontkoppel wist sessies en roept trekIn aan met de token', async () => {
  const { deps, ingetrokken, vergeten } = nepDeps();
  await metServer(deps, async (vraag) => {
    const a = await login(vraag);
    const b = await login(vraag);
    const r = await vraag('/app/api/ontkoppel', { method: 'POST', cookie: `kg_sessie=${a}` });
    assert.equal(r.status, 200);
    assert.ok(r.cookies.includes('kg_sessie=; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=0'));
    assert.deepEqual(ingetrokken, [TOKEN]);
    assert.deepEqual(vergeten, [a]);
    assert.equal(sessies.zoekSessie(a), null);
    assert.equal(sessies.zoekSessie(b), null);
    assert.equal(sessies.userToken('U1'), null);
  });
});

// Een lid met een Slack-koppeling uit stand 'slack', zonder de OAuth-route (die is er zonder oauth niet).
function gekoppeldeSessie(userId) {
  const { pogingId, geheim } = sessies.startPoging();
  sessies.voltooiPoging(pogingId, { userId, token: TOKEN, scope: 'chat:write' }, geheim);
  return sessies.haalSessie(pogingId, geheim).sessie;
}

test('zonder oauth (stand app): geen Slack-login, en ontkoppelen of een buitenstaander raakt Slack niet', async () => {
  let mag = 'ja';
  const { deps, vergeten } = nepDeps({ magApp: async () => mag });
  deps.oauth = null;
  await metServer(deps, async (vraag) => {
    assert.equal((await vraag('/app/oauth/start', { method: 'POST' })).status, 404);
    assert.equal((await vraag('/app/oauth/callback?code=c&state=s')).status, 404);
    assert.equal((await vraag('/app/oauth/status?poging=p')).status, 404);
    assert.equal((await vraag('/app/oauth/code', { method: 'POST', body: { poging: 'p', code: '123456' } })).status, 404);
    assert.equal((await vraag('/app/')).status, 200);

    const a = gekoppeldeSessie('U1');
    const r = await vraag('/app/api/ontkoppel', { method: 'POST', cookie: `kg_sessie=${a}` });
    assert.equal(r.status, 200);
    assert.deepEqual(vergeten, [a]);
    assert.equal(sessies.userToken('U1'), null);

    const b = gekoppeldeSessie('U2');
    mag = 'buitenstaander';
    const n = await vraag('/app/api/postvak', { cookie: `kg_sessie=${b}` });
    assert.equal(n.status, 403);
    assert.equal(n.tekst, NIET_BESCHIKBAAR);
    assert.equal(sessies.userToken('U2'), null);
  });
});

test('ontkoppel zonder Slack-koppeling beëindigt alle sessies van het lid, net als met een koppeling', async () => {
  const { deps, ingetrokken, vergeten } = nepDeps();
  await metServer(deps, async (vraag) => {
    const { sessie } = sessies.maakSessie('U1'); // passkey-sessies: geen token
    const { sessie: ander } = sessies.maakSessie('U1'); // een tweede toestel
    const { sessie: vreemd } = sessies.maakSessie('U2');
    const r = await vraag('/app/api/ontkoppel', { method: 'POST', cookie: `kg_sessie=${sessie}` });
    assert.equal(r.status, 200);
    assert.ok(r.cookies.includes('kg_sessie=; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=0'));
    assert.equal(sessies.zoekSessie(sessie), null, 'de sessie is ook op de server weg');
    assert.equal(sessies.zoekSessie(ander), null, 'en die van het andere toestel (dat ook zijn meldingen kwijt is)');
    assert.equal(sessies.zoekSessie(vreemd)?.userId, 'U2', 'een ander lid blijft binnen');
    assert.deepEqual(vergeten, [sessie]);
    assert.deepEqual(ingetrokken, [], 'zonder token valt er bij Slack niets in te trekken');
    for (const s of [sessie, ander]) assert.equal((await vraag('/app/api/ik', { cookie: `kg_sessie=${s}` })).status, 401);
  });
});

// M2 (eindreview): sessies.ontkoppel doet niets zonder Slack-koppeling, en dan bleven passkey-sessies staan tot ze
// verliepen. Een buitenstaander verliest ze nu allemaal, net als met een koppeling en net als bij /app/api/ontkoppel.
test('een buitenstaander met alleen passkey-sessies verliest ze allemaal, op elk toestel', async () => {
  let mag = 'ja';
  const { deps, ingetrokken, vergeten } = nepDeps({ magApp: async () => mag });
  await metServer(deps, async (vraag) => {
    const { sessie } = sessies.maakSessie('U1'); // passkey-sessies: geen token
    const { sessie: ander } = sessies.maakSessie('U1'); // een tweede toestel
    const { sessie: vreemd } = sessies.maakSessie('U2');
    mag = 'buitenstaander';
    const r = await vraag('/app/api/postvak', { cookie: `kg_sessie=${sessie}` });
    assert.equal(r.status, 403);
    assert.equal(r.tekst, NIET_BESCHIKBAAR);
    assert.equal(sessies.zoekSessie(sessie), null, 'de sessie van deze vraag is weg');
    assert.equal(sessies.zoekSessie(ander), null, 'en die van het andere toestel');
    assert.equal(sessies.zoekSessie(vreemd)?.userId, 'U2', 'een ander lid blijft binnen');
    assert.deepEqual(vergeten, [sessie]);
    assert.deepEqual(ingetrokken, [], 'zonder token valt er bij Slack niets in te trekken');
    assert.equal((await vraag('/app/api/postvak', { cookie: `kg_sessie=${ander}` })).status, 401);
  });
});

test('verlengt de sessiecookie na een dag gebruik', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    const sessie = await login(vraag);
    assert.equal((await vraag('/app/api/bestaat-niet', { cookie: `kg_sessie=${sessie}` })).cookies.length, 0);
    const later = echteNu() + 25 * 3600 * 1000;
    Date.now = () => later;
    const a = await vraag('/app/api/bestaat-niet', { cookie: `kg_sessie=${sessie}` });
    assert.equal(a.status, 404);
    assert.ok(a.cookies.includes(`kg_sessie=${sessie}; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=7776000`));
  });
});

test('een gooiende route geeft 500 en de server blijft luisteren', async () => {
  const deps = nepDeps({ sessies: { ...sessies, startPoging: () => { throw new Error('boem'); } } }).deps;
  const fouten = [];
  const echteError = console.error;
  console.error = (...args) => fouten.push(args);
  try {
    await metServer(deps, async (vraag) => {
      assert.equal((await vraag('/app/oauth/start', { method: 'POST' })).status, 500);
      assert.equal((await vraag('/app/')).status, 200);
    });
  } finally { console.error = echteError; }
  assert.equal(fouten.length, 1);
  assert.equal(fouten[0][0], '⚠️ App:');
});

// ── Deel 2: Home, knoppen, vensters en postvak ────────────────────────────────

const KANAAL = 'C-GENOOTSCHAP';
const knop = (action_id, value) => ({ type: 'button', action_id, value, text: { type: 'plain_text', text: action_id } });
const HOME = {
  type: 'home',
  blocks: [{ type: 'actions', block_id: 'rij', elements: ['open_venster', 'gooi', 'hang', 'kanaal', 'melding', 'traag'].map((id) => knop(id, 'v1')) }],
};
const VENSTER = {
  type: 'modal',
  callback_id: 'modal_test',
  private_metadata: 'meta-van-de-server',
  title: { type: 'plain_text', text: 'Test' },
  blocks: [
    { type: 'input', block_id: 'naam', element: { type: 'plain_text_input', action_id: 'veld' } },
    { type: 'input', block_id: 'keuze', element: { type: 'static_select', action_id: 'kies', options: [{ text: { type: 'plain_text', text: 'Kroket' }, value: 'kroket' }] } },
  ],
};
const MELDING_KNOPPEN = [{ type: 'actions', block_id: 'm', elements: [knop('melding_knop', 'ja')] }];
// De 504-tekst (ruling T11-a): na de time-out gaan late effecten naar het postvak.
const IN_BERAAD = 'De Kroket God is nog in beraad. Zijn antwoord verschijnt in uw postvak.';

// Register zoals index.js het vult: registreer(app) roept app.action/app.view aan.
function registerMet(registreer) {
  const app = { action() {}, view() {}, command() {}, event() {} };
  const register = maakRegister();
  register.spiegel(app);
  registreer(app);
  return register;
}

// Echte Slack-client die alleen onthoudt wat hij krijgt.
function nepSlack() {
  const calls = [];
  const rec = (naam) => async (args) => { calls.push([naam, args]); return { ok: true }; };
  return {
    calls,
    client: {
      views: { open: rec('views.open'), push: rec('views.push'), update: rec('views.update'), publish: rec('views.publish') },
      chat: { postMessage: rec('chat.postMessage'), postEphemeral: rec('chat.postEphemeral') },
    },
  };
}

// De standaardhandlers; `gezien` houdt per action_id / callback_id de ontvangen argumenten bij.
function standaardHandlers(gezien, extra = () => {}) {
  const zie = (sleutel, args) => (gezien[sleutel] ||= []).push(args);
  return registerMet((app) => {
    app.action('open_venster', async (args) => {
      await args.ack();
      zie('open_venster', args);
      await args.client.views.open({ trigger_id: args.body.trigger_id, view: VENSTER });
    });
    app.action('kanaal', async ({ ack, client }) => {
      await ack();
      await client.chat.postMessage({ channel: KANAAL, text: 'Gehoord in het genootschap' });
    });
    app.view('modal_test', async (args) => {
      zie('modal_test', args);
      const tekst = args.view.state.values.naam?.veld?.value;
      if (tekst === 'fout') return args.ack({ response_action: 'errors', errors: { naam: 'Dat is geen kroketnaam.' } });
      if (tekst === 'update') return args.ack({ response_action: 'update', view: { ...VENSTER, private_metadata: 'bijgewerkt' } });
      if (tekst === 'push') return args.ack({ response_action: 'push', view: VENSTER });
      if (tekst === 'clear') return args.ack({ response_action: 'clear' });
      await args.ack();
      await args.client.views.publish({ user_id: args.body.user.id, view: HOME });
    });
    extra(app);
  });
}

// Deps voor het spelgedeelte; extra registreert handlers bij, over vult aan of vervangt.
function spelDeps({ extra, ...over } = {}) {
  const slack = nepSlack();
  const gezien = {};
  const { deps } = nepDeps({
    register: standaardHandlers(gezien, extra),
    echteClient: slack.client,
    schermen: maakSchermen(),
    postvak,
    publiceerHome: async (client, userId) => { await client.views.publish({ user_id: userId, view: HOME }); },
    kanaalId: KANAAL,
    botUserId: 'U-BOT',
    namen: () => ({ U1: 'Bitterbal' }),
    emoji: async () => ({ kroket: 'https://emoji.voorbeeld/kroket.png' }),
    timeoutMs: 50,
    ...over,
  });
  return { deps, slack, gezien };
}

// Logt in en geeft api(pad, body?) → { status, data }: GET zonder body, POST met.
async function metSpel(over, fn) {
  const spel = spelDeps(over);
  await metServer(spel.deps, async (vraag, { basis, rauw, server }) => {
    const cookie = `kg_sessie=${await login(vraag)}`;
    const api = async (pad, body) => {
      const a = await vraag(pad, body === undefined ? { cookie } : { method: 'POST', cookie, body });
      let data = a.tekst;
      try { data = JSON.parse(a.tekst); } catch { /* platte tekst */ }
      return { status: a.status, data };
    };
    await fn({ ...spel, api, vraag, basis, cookie, rauw, server });
  });
}

// Vangt console.error op tijdens fn en geeft de regels terug.
async function stil(fn) {
  const echte = console.error;
  const regels = [];
  console.error = (...args) => regels.push(args.map(String).join(' '));
  try { await fn(); } finally { console.error = echte; }
  return regels;
}

// Een lijst waarop je kunt wachten: push() vervult wie op `tot(n)` wacht zodra er n items zijn. Na 2 s faalt het wachten.
function afwachtbaar() {
  const lijst = [];
  const wachters = [];
  return {
    lijst,
    push(x) {
      lijst.push(x);
      for (const w of [...wachters]) if (lijst.length >= w.n) { wachters.splice(wachters.indexOf(w), 1); clearTimeout(w.timer); w.r(); }
    },
    tot(n) {
      if (lijst.length >= n) return Promise.resolve();
      return new Promise((r, f) => {
        const w = { n, r };
        w.timer = setTimeout(() => f(new Error(`wachtte op ${n}, kreeg ${lijst.length}`)), 2000);
        wachters.push(w);
      });
    },
  };
}

const tik = (action_id, extra = {}) => ({ schermId: 'home', action: { action_id, block_id: 'rij', type: 'button', value: 'v1', ...extra } });

// Opent het testvenster vanaf de Home en geeft zijn schermId terug.
async function openVenster(api) {
  await api('/app/api/home');
  const r = await api('/app/api/actie', tik('open_venster'));
  assert.equal(r.status, 200);
  return r.data.effecten[0].schermId;
}

test('na een tik gaan privé-antwoord en Home ook naar Slack (Home één keer, ook na een 504); alleen de Home bekijken niet', async () => {
  let open;
  const poort = new Promise((r) => { open = r; });
  const extra = (app) => {
    app.action('melding', async ({ ack, body, client }) => {
      await ack();
      await client.chat.postEphemeral({ channel: KANAAL, user: body.user.id, text: 'Gehoord' });
      await client.views.publish({ user_id: body.user.id, view: HOME });
      await client.views.publish({ user_id: body.user.id, view: HOME });
    });
    app.action('traag', async ({ ack, body, client }) => { await ack(); await poort; await client.views.publish({ user_id: body.user.id, view: HOME }); });
  };
  // Geen slaapjes: elke doorzending naar Slack en elke Home naar Slack vervult een belofte waarop de test wacht. Wat er
  // niet hoort te komen, zou vóór de volgende verwachte aanroep landen, en valt dan op in de exacte lijsten.
  const naarSlack = afwachtbaar();
  const naarHome = afwachtbaar();
  const slackRij = (fn) => Promise.resolve(fn()).then((r) => { naarSlack.push(1); return r; });
  await metSpel({ extra, slackRij, homeNaarSlack: (u) => naarHome.push(u) }, async ({ api, slack }) => {
    await api('/app/api/home');
    assert.deepEqual([slack.calls, naarHome.lijst], [[], []]);
    assert.equal((await api('/app/api/actie', tik('melding'))).status, 200);
    await Promise.all([naarSlack.tot(1), naarHome.tot(1)]);
    assert.deepEqual(slack.calls.map(([m, a]) => [m, a.user]), [['chat.postEphemeral', 'U1']], 'de Home bekijken stuurde niets');
    assert.deepEqual(naarHome.lijst, ['U1'], 'twee publicaties, één Home naar Slack; de Home bekijken stuurde er geen');
    const schermId = await openVenster(api);
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 200);
    await naarHome.tot(2);
    assert.deepEqual(naarHome.lijst, ['U1', 'U1']);
    await stil(async () => assert.equal((await api('/app/api/actie', tik('traag'))).status, 504));
    open();
    await naarHome.tot(3);
    assert.deepEqual(naarHome.lijst, ['U1', 'U1', 'U1'], 'ook na de 504');
    assert.equal(slack.calls.length, 1, 'geen ruwe views.publish naar Slack');
  });
});

test('venster met een te korte tekst: foutregel onder het veld, handler draait niet; een knop in dat venster mag gewoon', async () => {
  const KORT = {
    type: 'modal',
    callback_id: 'modal_kort',
    title: { type: 'plain_text', text: 'Eer' },
    blocks: [
      { type: 'input', block_id: 'reden', element: { type: 'plain_text_input', action_id: 'tekst', min_length: 10 } },
      { type: 'actions', block_id: 'rij', elements: [knop('in_venster', '1')] },
    ],
  };
  const gedraaid = [];
  const extra = (app) => {
    app.action('melding', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: KORT }); });
    app.action('in_venster', async ({ ack }) => { await ack(); gedraaid.push('knop'); });
    app.view('modal_kort', async ({ ack }) => { await ack(); gedraaid.push('venster'); });
  };
  await metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const schermId = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    const state = (tekst) => ({ reden: { tekst: { type: 'plain_text_input', value: tekst } } });
    const knopIn = await api('/app/api/actie', { schermId, action: { action_id: 'in_venster', block_id: 'rij', type: 'button', value: '1' }, state: state('goed') });
    assert.equal(knopIn.status, 200);
    const r = await api('/app/api/venster', { schermId, state: state('goed werk') });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { effecten: [], fouten: { reden: 'Minimaal 10 tekens.' } });
    assert.deepEqual(gedraaid, ['knop']);
    assert.equal((await api('/app/api/venster', { schermId, state: state('bleef tot acht uur') })).status, 200);
    assert.deepEqual(gedraaid, ['knop', 'venster']);
  });
});

test('home geeft het opgevangen home-effect en onthoudt het scherm', async () => {
  await metSpel({}, async ({ api, slack }) => {
    postvak.bewaarBericht('U1', { text: 'Voor uw ogen alleen' });
    const r = await api('/app/api/home');
    assert.equal(r.status, 200);
    assert.match(r.data.ctx.emojiVersie, /^[0-9a-f]{16}$/);
    assert.deepEqual(r.data, {
      effecten: [{ soort: 'home', view: HOME, schermId: 'home' }],
      ctx: { namen: { U1: 'Bitterbal' }, emoji: { kroket: 'https://emoji.voorbeeld/kroket.png' }, emojiVersie: r.data.ctx.emojiVersie },
      ongelezen: 1,
    });
    assert.deepEqual(slack.calls, []); // de Home ging niet naar Slack
    // onthouden: een knop van de Home mag nu
    assert.equal((await api('/app/api/actie', tik('open_venster'))).status, 200);
  });
});

test('home laadt ook als de emoji niet op te halen zijn', async () => {
  await metSpel({ emoji: async () => { throw new Error('emoji.list faalt'); } }, async ({ api }) => {
    const r = await api('/app/api/home');
    assert.equal(r.status, 200);
    // Geen kaart en geen versie: de app houdt de emoji die hij al had.
    assert.deepEqual(r.data.ctx, { namen: { U1: 'Bitterbal' } });
  });
});

test('maakEmojiKaart: een mislukte emoji.list geeft null (de app houdt zijn emoji), één logregel, en over een uur opnieuw', async () => {
  let t = 1_000_000;
  const logs = [];
  let antwoord = () => { throw Object.assign(new Error('Een fout\r\nvals'), { data: { error: 'ratelimited' } }); };
  let keer = 0;
  const kaart = maakEmojiKaart({ lijst: async () => { keer++; return antwoord(); }, nu: () => t, log: (...a) => logs.push(a.join(' ')) });
  assert.equal(await kaart.haal(), null);
  assert.deepEqual(logs, ['⚠️ Emoji ophalen mislukt: ratelimited']);
  t += 59 * 60_000;
  assert.equal(await kaart.haal(), null, 'binnen het uur: dezelfde mislukte poging');
  assert.equal(keer, 1);
  antwoord = () => ({ emoji: {
    kroket: 'https://emoji.voorbeeld/kroket.png', ook: 'alias:kroket', wees: 'alias:weg',
    lokaal: 'http://127.0.0.1:3000/app/emoji/lokaal', vreemd: 'http://boef.example/x.png', raar: 42,
  } });
  t += 2 * 60_000;
  const goed = { kroket: 'https://emoji.voorbeeld/kroket.png', ook: 'https://emoji.voorbeeld/kroket.png', lokaal: 'http://127.0.0.1:3000/app/emoji/lokaal' };
  assert.deepEqual(await kaart.haal(), goed);
  assert.equal(keer, 2);
  t += 23 * 3600_000;
  assert.deepEqual(await kaart.haal(), goed, 'een dag bewaard');
  assert.equal(keer, 2);
  kaart.vergeet(); // na een wijziging in de kluis
  antwoord = () => ({ emoji: {} });
  assert.deepEqual(await kaart.haal(), {}, 'een echt lege lijst is wel een kaart');
  assert.equal(keer, 3);
  // Een mislukking van een oude poging zet de klok van een nieuwere niet terug.
  let laat;
  antwoord = () => new Promise((_, nee) => { laat = nee; });
  kaart.vergeet();
  const oud = kaart.haal();
  kaart.vergeet();
  antwoord = () => ({ emoji: { vet: 'https://emoji.voorbeeld/vet.gif' } });
  assert.deepEqual(await kaart.haal(), { vet: 'https://emoji.voorbeeld/vet.gif' });
  laat(new Error('te laat'));
  assert.equal(await oud, null);
  assert.deepEqual(await kaart.haal(), { vet: 'https://emoji.voorbeeld/vet.gif' });
  assert.equal(keer, 5);
});

test('home met de echte emojikaart en een falende emoji.list: geen kaart en geen versie, de app houdt wat hij had', async () => {
  const kaart = maakEmojiKaart({ lijst: async () => { throw new Error('emoji.list faalt'); }, log: () => {} });
  await metSpel({ emoji: () => kaart.haal() }, async ({ api }) => {
    const r = await api('/app/api/home?emojiVersie=abcdef0123456789');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.ctx, { namen: { U1: 'Bitterbal' } });
  });
});

// De emojikaart (honderden namen) gaat alleen mee als de app hem nog niet heeft. De versie volgt de inhoud.
test('de tweede Home-lading met dezelfde emojiVersie bevat geen emoji; een andere kaart geeft een nieuwe versie', async () => {
  let kaart = { kroket: 'https://emoji.voorbeeld/kroket.png', vet: 'https://emoji.voorbeeld/vet.gif' };
  await metSpel({ emoji: async () => kaart }, async ({ api }) => {
    const eerst = await api('/app/api/home');
    assert.deepEqual(eerst.data.ctx.emoji, kaart);
    const v = eerst.data.ctx.emojiVersie;
    assert.match(v, /^[0-9a-f]{16}$/);
    const tweede = await api(`/app/api/home?emojiVersie=${v}`);
    assert.equal(tweede.status, 200);
    assert.deepEqual(tweede.data.ctx, { namen: { U1: 'Bitterbal' }, emojiVersie: v });
    assert.deepEqual(tweede.data.effecten, eerst.data.effecten);
    // Een onbekende of oude versie: de kaart gaat mee.
    for (const oud of ['', 'onzin', '0'.repeat(16)]) assert.deepEqual((await api(`/app/api/home?emojiVersie=${oud}`)).data.ctx.emoji, kaart, oud);
    // Dezelfde inhoud in een andere volgorde: dezelfde versie.
    kaart = { vet: kaart.vet, kroket: kaart.kroket };
    assert.deepEqual((await api(`/app/api/home?emojiVersie=${v}`)).data.ctx, { namen: { U1: 'Bitterbal' }, emojiVersie: v });
    // Een nieuwe emoji in de kluis: een nieuwe versie, en de kaart gaat mee.
    kaart = { ...kaart, bitterbal: 'https://emoji.voorbeeld/bitterbal.png' };
    const derde = await api(`/app/api/home?emojiVersie=${v}`);
    assert.deepEqual(derde.data.ctx.emoji, kaart);
    assert.match(derde.data.ctx.emojiVersie, /^[0-9a-f]{16}$/);
    assert.notEqual(derde.data.ctx.emojiVersie, v);
  });
});

test('actie draait de handler met nep-client en geeft zijn views.open terug', async () => {
  await metSpel({}, async ({ api, slack, gezien }) => {
    await api('/app/api/home');
    const r = await api('/app/api/actie', tik('open_venster'));
    assert.equal(r.status, 200);
    const [effect] = r.data.effecten;
    assert.equal(r.data.effecten.length, 1);
    assert.equal(effect.soort, 'open');
    assert.match(effect.schermId, /^V-app-/);
    assert.equal(effect.id, effect.schermId);
    assert.deepEqual(effect.view, VENSTER);
    assert.deepEqual(slack.calls, []);

    const { body, action, client, context, logger } = gezien.open_venster[0];
    assert.equal(client.isAppClient, true);
    assert.deepEqual(context, { botUserId: 'U-BOT', teamId: TEAM });
    assert.equal(logger, console);
    assert.equal(body.type, 'block_actions');
    assert.deepEqual(body.user, { id: 'U1' });
    assert.deepEqual(body.team, { id: TEAM });
    assert.match(body.trigger_id, /^app\./);
    assert.deepEqual(body.container, { type: 'view', view_id: 'home' });
    assert.equal(body.view.id, 'home');
    assert.equal(body.view.type, 'home');
    assert.deepEqual(body.view.blocks, HOME.blocks);
    assert.equal(body.channel, undefined);
    assert.deepEqual(body.actions, [action]);
    assert.match(action.action_ts, /^\d+\.\d{6}$/);

    // het venster is onthouden: indienen mag
    assert.equal((await api('/app/api/venster', { schermId: effect.schermId, state: {} })).status, 200);
  });
});

test('handler krijgt alleen gewhiteliste velden, en de view uit het opgeslagen scherm', async () => {
  await metSpel({}, async ({ api, gezien }) => {
    await api('/app/api/home');
    const r = await api('/app/api/actie', {
      ...tik('open_venster', { extra: 'boef', selected_user: 7, response_url: 'https://boef.example' }),
      view: { private_metadata: 'boef', callback_id: 'boef' },
      private_metadata: 'boef',
    });
    assert.equal(r.status, 200);
    const { body, action } = gezien.open_venster[0];
    assert.deepEqual(Object.keys(action).sort(), ['action_id', 'action_ts', 'block_id', 'type', 'value']);
    assert.equal(body.view.private_metadata, undefined);
    assert.equal(body.view.callback_id, undefined);

    // in het venster: private_metadata en callback_id komen van de server, de state alleen na controle
    const schermId = r.data.effecten[0].schermId;
    const state = { naam: { veld: { type: 'plain_text_input', value: 'Bitterbal' } } };
    await api('/app/api/venster', { schermId, state, view: { private_metadata: 'boef', callback_id: 'boef' } });
    const { view } = gezien.modal_test[0];
    assert.equal(view.id, schermId);
    assert.equal(view.callback_id, 'modal_test');
    assert.equal(view.private_metadata, 'meta-van-de-server');
    assert.deepEqual(view.state.values, state);
  });
});

test('ketens met next en meerdere registraties draaien na elkaar', async () => {
  const volgorde = [];
  const extra = (app) => {
    app.action('traag', async ({ next }) => { volgorde.push('a1'); await next(); volgorde.push('a1 klaar'); }, async ({ ack }) => { await ack(); volgorde.push('a2'); });
    app.action(/^tra/, async () => { volgorde.push('b'); });
  };
  await metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('traag'))).status, 200);
    assert.deepEqual(volgorde, ['a1', 'a2', 'a1 klaar', 'b']);
  });
});

test('niet-getoonde action_id of value → 403, handler niet aangeroepen', async () => {
  let gedraaid = 0;
  const extra = (app) => app.action('verborgen', async () => { gedraaid += 1; });
  await metSpel({ extra }, async ({ api, gezien }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('verborgen'))).status, 403);
    assert.equal((await api('/app/api/actie', tik('open_venster', { value: 'v2' }))).status, 403);
    assert.equal((await api('/app/api/actie', tik('open_venster', { value: 1 }))).status, 403);
    assert.equal(gedraaid, 0);
    assert.equal(gezien.open_venster, undefined);
  });
});

test('actie op onbekend scherm geeft verlopen (410)', async () => {
  await metSpel({}, async ({ api, gezien }) => {
    // zonder eerst de Home op te halen
    assert.deepEqual(await api('/app/api/actie', tik('open_venster')), { status: 410, data: { fout: 'verlopen' } });
    assert.equal((await api('/app/api/actie', { ...tik('open_venster'), schermId: 'V-app-999' })).status, 410);
    assert.equal((await api('/app/api/venster', { schermId: 'V-app-999', state: {} })).status, 410);
    await api('/app/api/home');
    // de Home is geen venster
    assert.equal((await api('/app/api/venster', { schermId: 'home', state: {} })).status, 410);
    assert.equal(gezien.open_venster, undefined);
  });
});

test('gelijktijdige actie krijgt bezig; handler draait één keer', async () => {
  let gedraaid = 0;
  let laatGaan;
  let gestart;
  const poort = new Promise((r) => { laatGaan = r; });
  const begonnen = new Promise((r) => { gestart = r; });
  const extra = (app) => app.action('traag', async ({ ack }) => { await ack(); gedraaid += 1; gestart(); await poort; });
  await metSpel({ extra, timeoutMs: 5000 }, async ({ api }) => {
    await api('/app/api/home');
    const eerste = api('/app/api/actie', tik('traag'));
    await Promise.race([begonnen, eerste]);
    assert.equal(gedraaid, 1);
    assert.deepEqual(await api('/app/api/actie', tik('traag')), { status: 409, data: { fout: 'bezig' } });
    assert.equal((await api('/app/api/home')).status, 409);
    laatGaan();
    assert.equal((await eerste).status, 200);
    assert.equal(gedraaid, 1);
    assert.equal((await api('/app/api/home')).status, 200); // het slot is weer vrij
  });
});

test('handler die gooit → 500-melding in de stem van de Kroket God, server leeft', async () => {
  const extra = (app) => app.action('gooi', async ({ ack }) => { await ack(); throw new Error('frituur ontploft'); });
  const regels = await stil(() => metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const r = await api('/app/api/actie', tik('gooi'));
    assert.equal(r.status, 500);
    assert.match(r.data.fout, /Kroket God/);
    assert.doesNotMatch(r.data.fout, /frituur ontploft/);
    assert.equal((await api('/app/api/home')).status, 200);
    assert.equal((await api('/app/api/actie', tik('open_venster'))).status, 200);
  }));
  assert.equal(regels.length, 1);
  assert.match(regels[0], /frituur ontploft/);
});

test('handler die hangt → 504 na de timeout (in de test 50 ms via deps)', async () => {
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  let laatId;
  let klaar;
  const gedaan = new Promise((r) => { klaar = r; });
  const extra = (app) => app.action('hang', async ({ ack, client }) => {
    await ack();
    await poort;
    laatId = (await client.views.open({ trigger_id: 'x', view: VENSTER })).view.id;
    klaar();
  });
  const regels = await stil(() => metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const begin = Date.now();
    assert.deepEqual(await api('/app/api/actie', tik('hang')), { status: 504, data: { fout: IN_BERAAD } });
    assert.ok(Date.now() - begin >= 45);
    // het slot is vrij, ook al hangt de handler nog
    assert.equal((await api('/app/api/actie', tik('open_venster'))).status, 200);
    // wat de handler na de 504 nog toont, wordt niet onthouden als scherm (het gaat naar het postvak)
    laatGaan();
    await gedaan;
    assert.match(laatId, /^V-app-/);
    assert.equal((await api('/app/api/venster', { schermId: laatId, state: {} })).status, 410);
  }));
  assert.equal(regels.length, 1);
  assert.match(regels[0], /hang/);
});

// De Rotte Kroket: een knop in de keuken of onder een deal drukt alleen de verrader, zijn handlanger of wie een deal kreeg. Een
// foutregel die die knop noemt, gaf de minuut van zijn klik. Al die knoppen en vensters staan in de log onder één naam, die
// van de snipperknop die ieder lid heeft, en zonder stack (die noemt de functies van de keuken).
test('Rotte Kroket: een knop of formulier van de keuken of een deal die faalt of hangt, logt hetzelfde als de snipperknop', async () => {
  const knoppen = ['rk_snipper_open', 'rk_keuken_greep', 'rk_deal_ja'];
  const SNIPPER = { type: 'modal', callback_id: 'modal_rk_snipper', title: { type: 'plain_text', text: 'Uw snipper' },
    blocks: [{ type: 'actions', block_id: 'rk', elements: knoppen.map((id) => knop(id, '0')) }] };
  const FORMULIER = { type: 'modal', callback_id: 'modal_rk_keuken_gerucht', title: { type: 'plain_text', text: 'Een gerucht' },
    submit: { type: 'plain_text', text: 'Doe het' }, blocks: [] };
  let modus = 'gooi';
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const doe = async () => {
    if (modus === 'hang') return poort;
    throw new TypeError('rkKeukenFormulier: geen keuken voor U0VERRADER');
  };
  const extra = (app) => {
    app.action('melding', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: SNIPPER }); });
    app.action('traag', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: FORMULIER }); });
    for (const id of knoppen) app.action(id, async ({ ack }) => { await ack(); await doe(); });
    app.view('modal_rk_keuken_gerucht', doe);
  };
  const regels = await stil(() => metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const snipper = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    const ronde = async (status) => {
      for (const action_id of knoppen) {
        assert.equal((await api('/app/api/actie', { schermId: snipper, action: { action_id, block_id: 'rk', type: 'button', value: '0' } })).status, status, action_id);
      }
      const formulier = (await api('/app/api/actie', tik('traag'))).data.effecten[0].schermId;
      assert.equal((await api('/app/api/venster', { schermId: formulier, state: {} })).status, status, 'het formulier');
    };
    await ronde(500);
    modus = 'hang';
    await ronde(504);
    laatGaan();
  }));
  assert.deepEqual(regels, [...Array(4).fill('⚠️ App: rk_venster faalde: TypeError'), ...Array(4).fill('⚠️ App: rk_venster gaf na 50 ms nog geen antwoord.')]);
});

// Knop 'hang' die na de time-out pas `staart(args)` draait; verder() laat hem gaan en wacht tot alles is afgehandeld.
function laatNaTimeout(staart) {
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  let klaar;
  const gedaan = new Promise((r) => { klaar = r; });
  return {
    extra: (app) => app.action('hang', async (args) => {
      await args.ack();
      await poort;
      try { await staart(args); } finally { klaar(); }
    }),
    verder: async () => { laatGaan(); await gedaan; await new Promise((r) => setImmediate(r)); },
  };
}

test('na de 504 komt een late fluistering aan het eigen lid in het postvak', async () => {
  const laat = laatNaTimeout(({ client, body }) => client.chat.postEphemeral({ channel: KANAAL, user: body.user.id, text: 'Het vet heeft gesproken.', blocks: MELDING_KNOPPEN }));
  const regels = await stil(() => metSpel({ extra: laat.extra }, async ({ api, slack }) => {
    await api('/app/api/home');
    assert.deepEqual(await api('/app/api/actie', tik('hang')), { status: 504, data: { fout: IN_BERAAD } });
    assert.deepEqual(postvak.postvak('U1'), []);
    await laat.verder();
    const berichten = postvak.postvak('U1');
    assert.equal(berichten.length, 1);
    assert.equal(berichten[0].text, 'Het vet heeft gesproken.');
    assert.deepEqual(berichten[0].blocks, MELDING_KNOPPEN);
    assert.equal(slack.calls.length, 0); // opgevangen, niet naar Slack
  }));
  assert.equal(regels.length, 1); // alleen de time-out zelf
});

test('na de 504 wordt een laat geopend venster één postvakbericht met titel en blokken', async () => {
  const laat = laatNaTimeout(({ client }) => client.views.open({ trigger_id: 'x', view: VENSTER }));
  await stil(() => metSpel({ extra: laat.extra }, async ({ api }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('hang'))).status, 504);
    await laat.verder();
    const berichten = postvak.postvak('U1');
    assert.equal(berichten.length, 1);
    assert.equal(berichten[0].text, 'Test');
    assert.deepEqual(berichten[0].blocks, VENSTER.blocks);
  }));
});

test('na de 504 landt een late Home nergens', async () => {
  const laat = laatNaTimeout(({ client, body }) => client.views.publish({ user_id: body.user.id, view: HOME }));
  await stil(() => metSpel({ extra: laat.extra }, async ({ api, slack }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('hang'))).status, 504);
    await laat.verder();
    assert.deepEqual(postvak.postvak('U1'), []);
    assert.equal(slack.calls.length, 0);
  }));
});

test('na de 504: een gooiend postvak wordt alleen gelogd, de server leeft', async () => {
  const laat = laatNaTimeout(({ client, body }) => client.chat.postEphemeral({ channel: KANAAL, user: body.user.id, text: 'Te laat.' }));
  const kapot = { ...postvak, bewaarBericht: () => { throw new Error('postvak vol vet'); } };
  let onopgevangen = null;
  const vang = (err) => { onopgevangen = err; };
  process.on('unhandledRejection', vang);
  try {
    const regels = await stil(() => metSpel({ extra: laat.extra, postvak: kapot }, async ({ api }) => {
      await api('/app/api/home');
      assert.equal((await api('/app/api/actie', tik('hang'))).status, 504);
      await laat.verder();
      assert.equal((await api('/app/api/home')).status, 200);
    }));
    assert.equal(onopgevangen, null);
    assert.ok(regels.some((r) => /postvak vol vet/.test(r)), regels.join('\n'));
  } finally { process.off('unhandledRejection', vang); }
});

// Ruling T11-b: een late Home brengt de melding bovenaan (homeMelding) naar het postvak, als die in deze dispatch is gezet.
const UITSLAG = [{ type: 'section', text: { type: 'mrkdwn', text: '*+3* kroketpunten' } }];

test('na de 504 komt de verse melding van een late Home in het postvak', async () => {
  let stand = null;
  const laat = laatNaTimeout(async ({ client, body }) => {
    stand = { melding: 'Het vet heeft beslist.', extraBlocks: UITSLAG, gezet: Date.now() };
    await client.views.publish({ user_id: body.user.id, view: HOME });
  });
  await stil(() => metSpel({ extra: laat.extra, homeMelding: () => stand }, async ({ api }) => {
    await api('/app/api/home');
    assert.deepEqual(await api('/app/api/actie', tik('hang')), { status: 504, data: { fout: IN_BERAAD } });
    await laat.verder();
    const berichten = postvak.postvak('U1');
    assert.equal(berichten.length, 1);
    assert.equal(berichten[0].text, 'Het vet heeft beslist.');
    assert.deepEqual(berichten[0].blocks, UITSLAG);
  }));
});

test('twee late Home-publicaties met dezelfde melding geven één postvakbericht', async () => {
  let stand = null;
  const laat = laatNaTimeout(async ({ client, body }) => {
    stand = { melding: 'Dit duurt even.', extraBlocks: [], gezet: Date.now() };
    await client.views.publish({ user_id: body.user.id, view: HOME });
    await client.views.publish({ user_id: body.user.id, view: HOME });
  });
  await stil(() => metSpel({ extra: laat.extra, homeMelding: () => stand }, async ({ api }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('hang'))).status, 504);
    await laat.verder();
    assert.deepEqual(postvak.postvak('U1').map((b) => b.text), ['Dit duurt even.']);
  }));
});

test('een Home-melding van vóór de dispatch komt niet in het postvak', async () => {
  const stand = { melding: 'Oud nieuws.', extraBlocks: [], gezet: Date.now() - 10_000 };
  const laat = laatNaTimeout(({ client, body }) => client.views.publish({ user_id: body.user.id, view: HOME }));
  await stil(() => metSpel({ extra: laat.extra, homeMelding: () => stand }, async ({ api }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('hang'))).status, 504);
    await laat.verder();
    assert.deepEqual(postvak.postvak('U1'), []);
  }));
});

test('een Home-lading die vastloopt geeft de oude zwijgt-tekst', async () => {
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const publiceerHome = async (client, userId) => { await poort; await client.views.publish({ user_id: userId, view: HOME }); };
  await stil(() => metSpel({ publiceerHome }, async ({ api }) => {
    assert.deepEqual(await api('/app/api/home'), { status: 504, data: { fout: 'De Kroket God zwijgt. Probeer het zo nog eens.' } });
    laatGaan();
  }));
});

test('venster indienen met ack errors geeft fouten en houdt het venster open', async () => {
  await metSpel({}, async ({ api }) => {
    const schermId = await openVenster(api);
    const fout = { naam: { veld: { type: 'plain_text_input', value: 'fout' } } };
    assert.deepEqual(await api('/app/api/venster', { schermId, state: fout }), {
      status: 200,
      data: { effecten: [], fouten: { naam: 'Dat is geen kroketnaam.' } },
    });
    // nog open: opnieuw indienen mag, en zonder response_action gaat het dicht
    const goed = { naam: { veld: { type: 'plain_text_input', value: 'Bitterbal' } }, keuze: { kies: { type: 'static_select', selected_option: { value: 'kroket' } } } };
    const r = await api('/app/api/venster', { schermId, state: goed });
    assert.deepEqual(r.data, { effecten: [{ soort: 'dicht', schermId }, { soort: 'home', view: HOME, schermId: 'home' }] });
    assert.equal((await api('/app/api/venster', { schermId, state: goed })).status, 410);
  });
});

test('ack update, push en clear worden effecten op de juiste schermen', async () => {
  await metSpel({}, async ({ api }) => {
    const state = (value) => ({ naam: { veld: { type: 'plain_text_input', value } } });
    const schermId = await openVenster(api);

    const upd = await api('/app/api/venster', { schermId, state: state('update') });
    assert.deepEqual(upd.data, { effecten: [{ soort: 'update', id: schermId, view: { ...VENSTER, private_metadata: 'bijgewerkt' }, schermId }] });

    const push = await api('/app/api/venster', { schermId, state: state('push') });
    const [p] = push.data.effecten;
    assert.equal(p.soort, 'push');
    assert.match(p.schermId, /^V-app-/);
    assert.notEqual(p.schermId, schermId);
    assert.equal(p.id, p.schermId);

    // clear sluit alles; het ingediende venster is daarna onbekend
    assert.deepEqual((await api('/app/api/venster', { schermId: p.schermId, state: state('clear') })).data, { effecten: [{ soort: 'allesDicht' }] });
    assert.equal((await api('/app/api/venster', { schermId: p.schermId, state: {} })).status, 410);
  });
});

test('venster indienen met select-waarde buiten de opties → 403', async () => {
  await metSpel({}, async ({ api, gezien }) => {
    const schermId = await openVenster(api);
    const kies = (selected_option) => ({ schermId, state: { keuze: { kies: { type: 'static_select', selected_option } } } });
    assert.equal((await api('/app/api/venster', kies({ value: 'frikandel' }))).status, 403);
    assert.equal((await api('/app/api/venster', kies({ value: 'kroket', text: { type: 'plain_text', text: 'Frikandel' } }))).status, 403);
    assert.equal((await api('/app/api/venster', { schermId, state: { verzonnen: { veld: { value: 'x' } } } })).status, 403);
    assert.equal(gezien.modal_test, undefined);
  });
});

test('venster/dicht sluit altijd, en draait view_closed alleen bij notify_on_close', async () => {
  const gesloten = [];
  const extra = (app) => {
    app.action('melding', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: { ...VENSTER, callback_id: 'modal_melden', notify_on_close: true } }); });
    app.view({ callback_id: /^modal_/, type: 'view_closed' }, async ({ ack, body, client }) => {
      await ack();
      gesloten.push(body);
      await client.views.publish({ user_id: body.user.id, view: HOME });
    });
  };
  await metSpel({ extra }, async ({ api }) => {
    const zonder = await openVenster(api);
    assert.deepEqual((await api('/app/api/venster/dicht', { schermId: zonder })).data, { effecten: [{ soort: 'dicht', schermId: zonder }] });
    assert.equal(gesloten.length, 0);

    const met = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    const r = await api('/app/api/venster/dicht', { schermId: met });
    assert.deepEqual(r.data, { effecten: [{ soort: 'dicht', schermId: met }, { soort: 'home', view: HOME, schermId: 'home' }] });
    assert.equal(gesloten.length, 1);
    assert.equal(gesloten[0].type, 'view_closed');
    assert.equal(gesloten[0].view.callback_id, 'modal_melden');
    // dicht is dicht: indienen kan niet meer, nog eens sluiten mag
    assert.equal((await api('/app/api/venster', { schermId: met, state: {} })).status, 410);
    assert.equal((await api('/app/api/venster/dicht', { schermId: met })).status, 200);
    assert.equal(gesloten.length, 1);
  });
});

test('meldingen: met knoppen een E-scherm, respond vervangt of verwijdert', async () => {
  const bodies = [];
  const extra = (app) => {
    app.action('melding', async ({ ack, body, client, respond }) => {
      await ack();
      await client.chat.postEphemeral({ channel: KANAAL, user: body.user.id, text: 'Kies', blocks: MELDING_KNOPPEN });
      await client.chat.postEphemeral({ channel: KANAAL, user: body.user.id, text: 'Alleen tekst' });
      await respond('Uit respond');
    });
    app.action('melding_knop', async ({ ack, body, respond }) => {
      await ack();
      bodies.push(body);
      await respond(bodies.length === 1 ? { replace_original: true, text: 'Vervangen', blocks: MELDING_KNOPPEN } : { delete_original: true });
    });
  };
  await metSpel({ extra }, async ({ api, slack }) => {
    await api('/app/api/home');
    const r = await api('/app/api/actie', tik('melding'));
    const [knoppen, tekst, antwoord] = r.data.effecten;
    assert.equal(knoppen.soort, 'melding');
    assert.match(knoppen.schermId, /^E-/);
    assert.deepEqual(tekst, { soort: 'melding', text: 'Alleen tekst' });
    assert.deepEqual(antwoord, { soort: 'melding', text: 'Uit respond' });
    assert.deepEqual(slack.calls, []);

    const druk = { schermId: knoppen.schermId, action: { action_id: 'melding_knop', block_id: 'm', type: 'button', value: 'ja' } };
    const vervangen = await api('/app/api/actie', druk);
    assert.deepEqual(vervangen.data, { effecten: [{ soort: 'melding', text: 'Vervangen', blocks: MELDING_KNOPPEN, schermId: knoppen.schermId }] });
    assert.deepEqual(bodies[0].container, { type: 'message', is_ephemeral: true });
    assert.deepEqual(bodies[0].channel, { id: KANAAL });
    assert.equal(bodies[0].view, undefined);

    assert.deepEqual((await api('/app/api/actie', druk)).data, { effecten: [{ soort: 'dicht', schermId: knoppen.schermId }] });
    assert.equal((await api('/app/api/actie', druk)).status, 410);
  });
});

test('kanaalbericht via chat.postMessage gaat naar de echte client', async () => {
  await metSpel({}, async ({ api, slack }) => {
    await api('/app/api/home');
    const r = await api('/app/api/actie', tik('kanaal'));
    assert.deepEqual(r.data, { effecten: [] });
    assert.deepEqual(slack.calls, [['chat.postMessage', { channel: KANAAL, text: 'Gehoord in het genootschap' }]]);
  });
});

test('postvak geeft berichten en zet ongelezen op 0', async () => {
  await metSpel({}, async ({ api }) => {
    postvak.bewaarBericht('U1', { text: 'De Verborgen Hand wenkt' });
    postvak.bewaarBericht('U2', { text: 'Niet voor U1' });
    const r = await api('/app/api/postvak');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.berichten.map((b) => [b.text, b.gelezen]), [['De Verborgen Hand wenkt', false]]);
    assert.ok(r.data.berichten.every((b) => !('schermId' in b)));
    assert.equal(postvak.ongelezen('U1'), 0);
    assert.equal(postvak.ongelezen('U2'), 1);
    assert.equal((await api('/app/api/home')).data.ongelezen, 0);
  });
});

test('stand: geeft de stand van het ingelogde lid', async () => {
  const gevraagd = [];
  await metSpel({ appStand: (id) => { gevraagd.push(id); return { ik: { id } }; } }, async ({ api }) => {
    const r = await api('/app/api/stand');
    assert.equal(r.status, 200);
    assert.equal(r.data.stand.ik.id, 'U1');
    assert.deepEqual(gevraagd, ['U1']);
  });
});

test('stand: zonder sessie 401', async () => {
  let gevraagd = 0;
  await metServer(spelDeps({ appStand: () => { gevraagd += 1; return {}; } }).deps, async (vraag) => {
    assert.equal((await vraag('/app/api/stand')).status, 401);
    assert.equal((await vraag('/app/api/stand', { cookie: 'kg_sessie=nep' })).status, 401);
  });
  assert.equal(gevraagd, 0);
});

test('stand: te vaak geeft 429', async () => {
  await metSpel({}, async ({ api }) => {
    for (let i = 0; i < 30; i++) assert.equal((await api('/app/api/stand')).status, 200, String(i));
    assert.deepEqual(await api('/app/api/stand'), { status: 429, data: { fout: 'te_snel' } });
    // Eindreview I2: de stand heeft een eigen teller (zoals de Home); het postvak en de acties zijn er niet door op.
    assert.equal((await api('/app/api/postvak')).status, 200);
    const later = echteNu() + 61 * 1000;
    Date.now = () => later;
    assert.equal((await api('/app/api/stand')).status, 200);
  });
});

// Eindreview I2: één actie mag niet drie of vier keer van de 30 tikken per minuut kosten. De stand (die na elke actie
// met effecten herlaadt) telt daarom apart, 30 per minuut, net als de Home zijn eigen 10 heeft.
test('stand: eigen teller; standladingen kosten geen tikken, en tikken geen standladingen (I2)', async () => {
  await metSpel({}, async ({ api }) => {
    await api('/app/api/home');
    for (let i = 0; i < 30; i++) assert.equal((await api('/app/api/stand')).status, 200, `stand ${i}`);
    assert.deepEqual(await api('/app/api/stand'), { status: 429, data: { fout: 'te_snel' } });
    // De 30 tikken voor acties, sluitingen en het postvak zijn nog helemaal over.
    for (let i = 0; i < 14; i++) {
      assert.equal((await api('/app/api/actie', tik('kanaal'))).status, 200, `actie ${i}`);
      assert.equal((await api('/app/api/venster/dicht', { schermId: 'V-app-weg' })).status, 200, `dicht ${i}`);
    }
    assert.equal((await api('/app/api/postvak')).status, 200);
    assert.equal((await api('/app/api/postvak')).status, 200);
    assert.deepEqual(await api('/app/api/actie', tik('kanaal')), { status: 429, data: { fout: 'te_snel' } });
  });
  await metSpel({}, async ({ api }) => {
    for (let i = 0; i < 30; i++) assert.equal((await api('/app/api/postvak')).status, 200, `postvak ${i}`);
    assert.equal((await api('/app/api/postvak')).status, 429);
    assert.equal((await api('/app/api/stand')).status, 200, 'de tikken zijn op, de stand laadt nog');
  });
});

test('stand: geen eigen tik voor de pushmeldingen', async () => {
  const tikken = [];
  await metSpel({ tik: (id) => tikken.push(id) }, async ({ api }) => {
    assert.equal((await api('/app/api/stand')).status, 200);
    assert.deepEqual(tikken, []);
  });
});

const SPELROUTES = [['/app/api/home'], ['/app/api/postvak'], ['/app/api/stand'], ['/app/api/actie', tik('open_venster')], ['/app/api/venster', { schermId: 'V-app-1', state: {} }], ['/app/api/venster/dicht', { schermId: 'V-app-1' }]];

test('magApp dicht → 403 met de Opperkroket-zin; de sessie blijft', async () => {
  let mag = 'ja';
  await metSpel({ magApp: async () => mag }, async ({ api }) => {
    await api('/app/api/home');
    // de sessie overleeft het dichtgaan van de poort; elke vraag kijkt opnieuw
    mag = 'dicht';
    for (const [pad, body] of SPELROUTES) {
      const r = await api(pad, body);
      assert.equal(r.status, 403, pad);
      assert.match(r.data.fout, /Opperkroket/);
    }
    mag = 'ja';
    assert.equal((await api('/app/api/home')).status, 200);
  });
});

test('magApp buitenstaander → 403 met de kale melding, koppeling weg en token ingetrokken', async () => {
  let mag = 'ja';
  const ingetrokken = [];
  await metSpel({ magApp: async () => mag, oauth: { trekIn: async (t) => { ingetrokken.push(t); } } }, async ({ vraag }) => {
    for (const [pad, body] of SPELROUTES) {
      mag = 'ja';
      const cookie = `kg_sessie=${await login(vraag)}`;
      const andere = `kg_sessie=${await login(vraag)}`;
      mag = 'buitenstaander';
      const opties = body === undefined ? { cookie } : { method: 'POST', cookie, body };
      const a = await vraag(pad, opties);
      assert.equal(a.status, 403, pad);
      assert.equal(a.tekst, NIET_BESCHIKBAAR, pad);
      assert.equal(ingetrokken.at(-1), TOKEN, pad);
      assert.equal(sessies.userToken('U1'), null, pad);
      assert.equal((await vraag('/app/api/home', { cookie: andere })).status, 401, pad);
      assert.equal((await vraag(pad, opties)).status, 401, pad);
    }
    assert.equal(ingetrokken.length, SPELROUTES.length);
  });
});

test('meer dan 30 acties per minuut → 429', async () => {
  await metSpel({}, async ({ api }) => {
    await api('/app/api/home');
    for (let i = 0; i < 15; i++) {
      assert.equal((await api('/app/api/actie', tik('kanaal'))).status, 200);
      assert.equal((await api('/app/api/venster/dicht', { schermId: 'V-app-weg' })).status, 200);
    }
    assert.deepEqual(await api('/app/api/actie', tik('kanaal')), { status: 429, data: { fout: 'te_snel' } });
    assert.equal((await api('/app/api/home')).status, 200); // de Home telt niet mee
    const later = echteNu() + 61 * 1000;
    Date.now = () => later;
    assert.equal((await api('/app/api/actie', tik('kanaal'))).status, 200);
  });
});

test('postvak-ladingen tellen bij de acties: na 30 per minuut → 429', async () => {
  await metSpel({}, async ({ api }) => {
    for (let i = 0; i < 30; i++) assert.equal((await api('/app/api/postvak')).status, 200, String(i));
    assert.deepEqual(await api('/app/api/postvak'), { status: 429, data: { fout: 'te_snel' } });
    assert.equal((await api('/app/api/actie', tik('kanaal'))).status, 429);
  });
});

test('meer dan 10 Home-ladingen per minuut → 429, los van de acties', async () => {
  await metSpel({}, async ({ api }) => {
    for (let i = 0; i < 10; i++) assert.equal((await api('/app/api/home')).status, 200);
    assert.deepEqual(await api('/app/api/home'), { status: 429, data: { fout: 'te_snel' } });
    assert.equal((await api('/app/api/actie', tik('kanaal'))).status, 200); // acties hebben hun eigen teller
    const later = echteNu() + 61 * 1000;
    Date.now = () => later;
    assert.equal((await api('/app/api/home')).status, 200);
  });
});

// Venster 'modal_offer' dat eerst ackt en daarna gooit (zonder poort) of hangt; teller.n telt de runs.
function ackDanMis(teller, poort) {
  return (app) => {
    app.action('melding', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: { ...VENSTER, callback_id: 'modal_offer' } }); });
    app.view('modal_offer', async ({ ack }) => {
      await ack();
      teller.n += 1;
      if (!poort) throw new Error('frituur ontploft');
      await poort;
    });
  };
}

test('ge-ackt venster en dan een gooiende handler (500): opnieuw indienen geeft 410, handler draaide één keer', async () => {
  const teller = { n: 0 };
  const regels = await stil(() => metSpel({ extra: ackDanMis(teller) }, async ({ api }) => {
    await api('/app/api/home');
    const schermId = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 500);
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 410);
    assert.equal(teller.n, 1);
  }));
  assert.equal(regels.length, 1);
});

test('ge-ackt venster en dan een hangende handler (504): opnieuw indienen geeft 410, handler draaide één keer', async () => {
  const teller = { n: 0 };
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const regels = await stil(() => metSpel({ extra: ackDanMis(teller, poort) }, async ({ api }) => {
    await api('/app/api/home');
    const schermId = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 504);
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 410);
    assert.equal(teller.n, 1);
  }));
  laatGaan();
  assert.equal(regels.length, 1);
});

test('misvormde verzoeken → 400', async () => {
  await metSpel({}, async ({ api }) => {
    await api('/app/api/home');
    for (const [pad, body] of [
      ['/app/api/actie', []],
      ['/app/api/actie', 'null'],
      ['/app/api/actie', { action: { action_id: 'open_venster' } }],
      ['/app/api/actie', { schermId: 'home' }],
      ['/app/api/actie', { schermId: 'home', action: { block_id: 'rij' } }],
      ['/app/api/actie', { ...tik('open_venster'), state: 'kapot' }],
      ['/app/api/venster', { schermId: 7, state: {} }],
      ['/app/api/venster', { schermId: 'home', state: [] }],
      ['/app/api/venster/dicht', {}],
    ]) assert.equal((await api(pad, body)).status, 400, `${pad} ${JSON.stringify(body)}`);
  });
});

test('ack update en dan een hangende handler (504): het oude formulier mag niet meer, het bijgewerkte wel', async () => {
  const teller = { n: 0 };
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const NIEUW = { ...VENSTER, callback_id: 'modal_traag', blocks: [{ type: 'input', block_id: 'nieuw', element: { type: 'plain_text_input', action_id: 'veld' } }] };
  const extra = (app) => {
    app.action('melding', async ({ ack, client }) => { await ack(); await client.views.open({ trigger_id: 'x', view: { ...VENSTER, callback_id: 'modal_traag' } }); });
    app.view('modal_traag', async ({ ack }) => {
      teller.n += 1;
      await ack({ response_action: 'update', view: NIEUW });
      await poort;
    });
  };
  await stil(() => metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const schermId = (await api('/app/api/actie', tik('melding'))).data.effecten[0].schermId;
    const oud = { naam: { veld: { type: 'plain_text_input', value: 'Bitterbal' } } };
    assert.equal((await api('/app/api/venster', { schermId, state: oud })).status, 504);
    assert.equal((await api('/app/api/venster', { schermId, state: oud })).status, 403);
    assert.equal(teller.n, 1);
    const nieuw = { nieuw: { veld: { type: 'plain_text_input', value: 'Kroket' } } };
    assert.equal((await api('/app/api/venster', { schermId, state: nieuw })).status, 504);
    assert.equal(teller.n, 2);
  }));
  laatGaan();
});

// ── Deel 3: het kanaal (zonder Slack, Taak 8) ─────────────────────────────────

const GEHEIM = 'procesgeheim-van-de-test';
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(16)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const NEP_JPEG = Buffer.from('dit is tekst, al zegt de app image/jpeg');
const BOTNAAM = { id: 'BKG', naam: 'Kroket God', icoon: null };

// Een echte opslag, emojikluis en kanaalacties (stand app, de gebeurtenissen alleen onthouden) en een nep-klok voor
// de hartslag. `over` gaat naar metSpel; `stand` en de rest kunnen vervangen worden.
let kanaalTeller = 0;
function kanaalDeps(over = {}) {
  kanaalTeller += 1;
  const map = path.join(STATE, `kanaal${kanaalTeller}`);
  const opslag = maakKanaalOpslag({ map, kanaalId: KANAAL });
  const emojiKluis = maakEmojiKluis({ map: path.join(map, 'emoji') });
  const gebeurtenissen = [];
  const kanaalActies = maakKanaalActies({
    stand: 'app', opslag, kanaalId: KANAAL, botUserId: () => 'U-BOT',
    gebeurtenis: async (naam, event) => { gebeurtenissen.push([naam, event]); },
    slackAlsLid: () => null, verwachting: { zet() {} }, emojiBestaat: (naam) => naam === 'fire',
  });
  const hartslagen = new Map(); // id → { fn, ms }
  let volgnummer = 0;
  const klok = {
    setInterval: (fn, ms) => { volgnummer += 1; hartslagen.set(volgnummer, { fn, ms }); return volgnummer; },
    clearInterval: (id) => { hartslagen.delete(id); },
  };
  return {
    map, opslag, emojiKluis, gebeurtenissen, hartslagen,
    over: {
      opslag, emojiKluis, kanaalActies, stand: 'app', procesGeheim: GEHEIM, kanaalNaam: 'genootschap', klok, timeoutMs: 2000,
      lidInfo: (id) => ({ U1: { naam: 'Bitterbal' }, U2: { naam: 'Frikandel' } })[id] ?? null,
      kanaalLeden: async () => ['U1', 'U2', 'U-BOT', 'U-ONBEKEND'],
      ...over,
    },
  };
}
const zetBericht = (opslag, extra = {}) => opslag.zet({ ts: opslag.nieuweTs(), bron: 'app', user: 'U2', text: 'Kroket?', ...extra }).ts;

// Wacht (kort) tot de voorwaarde waar is: voor wat de server na een gesloten verbinding afhandelt.
async function wachtTot(voorwaarde, ms = 2000) {
  const tot = Date.now() + ms;
  while (!voorwaarde()) {
    if (Date.now() > tot) assert.fail('voorwaarde werd niet waar');
    await new Promise((r) => { setImmediate(r); });
  }
}

test('berichten pagineert met voor', async () => {
  const k = kanaalDeps();
  const tsen = [];
  for (let i = 0; i < 60; i++) tsen.push(zetBericht(k.opslag, { text: `bericht ${i}` }));
  const antwoord = zetBericht(k.opslag, { text: 'antwoord', thread_ts: tsen[59] });
  // Een antwoord dat ook in het kanaal moet (thread_broadcast) staat in de lijst, zoals in Slack; een gewoon antwoord niet.
  const breed = zetBericht(k.opslag, { bron: 'slack', text: 'ook in het kanaal', thread_ts: tsen[59], subtype: 'thread_broadcast' });
  k.opslag.zetMeta({ laatstGelezen: { U1: tsen[40], U2: tsen[1] } });
  await metSpel(k.over, async ({ api, vraag, cookie }) => {
    const r = await api('/app/api/kanaal/berichten');
    assert.equal(r.status, 200);
    assert.equal(r.data.berichten.length, 50);
    assert.deepEqual(r.data.berichten.slice(0, 2).map((b) => b.ts), [breed, tsen[59]]);
    assert.equal(r.data.berichten[0].subtype, 'thread_broadcast');
    assert.equal(r.data.berichten[0].thread_ts, tsen[59]);
    assert.equal(r.data.berichten[1].reply_count, 2);
    assert.ok(!r.data.berichten.some((b) => b.ts === antwoord));
    assert.equal(r.data.berichten[49].ts, tsen[11]);
    assert.equal(r.data.meer, true);
    assert.equal(r.data.volg, k.opslag.volg());
    assert.equal(r.data.laatstGelezen, tsen[40]);
    assert.equal(r.data.botUserId, 'U-BOT');
    const ouder = await api(`/app/api/kanaal/berichten?voor=${tsen[11]}`);
    assert.deepEqual(ouder.data.berichten.map((b) => b.ts), tsen.slice(0, 11).reverse());
    assert.equal(ouder.data.meer, false);
    assert.equal((await api('/app/api/kanaal/berichten?voor=kapot')).status, 400);

    // De draad: hoofdbericht en antwoorden, oudste eerst.
    const draad = await api(`/app/api/kanaal/draad?ts=${tsen[59]}`);
    assert.deepEqual(draad.data.berichten.map((b) => b.text), ['bericht 59', 'antwoord', 'ook in het kanaal']);
    assert.equal((await api('/app/api/kanaal/draad?ts=1700000000.000000')).status, 404);
    assert.equal((await api('/app/api/kanaal/draad?ts=x')).status, 400);

    // gelezen schuift alleen vooruit, en alleen voor dit lid.
    assert.deepEqual((await api('/app/api/kanaal/gelezen', { ts: tsen[50] })).data, { ok: true });
    assert.deepEqual(k.opslag.meta().laatstGelezen, { U1: tsen[50], U2: tsen[1] });
    await api('/app/api/kanaal/gelezen', { ts: tsen[45] });
    assert.equal(k.opslag.meta().laatstGelezen.U1, tsen[50]);
    assert.equal((await api('/app/api/kanaal/gelezen', { ts: 'nu' })).status, 400);

    // Privé, ook een 401 en een 404 onder /app/api.
    const a = await vraag('/app/api/kanaal/berichten', { cookie });
    assert.equal(a.headers.get('cache-control'), 'private, no-store');
    for (const n of [await vraag('/app/api/kanaal/berichten'), await vraag('/app/api/kanaal/bestaat-niet', { cookie })]) {
      assert.ok([401, 404].includes(n.status));
      assert.equal(n.headers.get('cache-control'), 'private, no-store');
    }
  });
});

test('sinds met een verouderde volg geeft 410', async () => {
  const k = kanaalDeps();
  await metSpel(k.over, async ({ api }) => {
    const { volg } = (await api('/app/api/kanaal/berichten')).data;
    const eerste = (await api('/app/api/kanaal/bericht', { tekst: 'Eerste' })).data.ts;
    const hoofd = zetBericht(k.opslag, { text: 'Hoofd' });
    const breed = zetBericht(k.opslag, { bron: 'slack', text: 'Ook in het kanaal', thread_ts: hoofd, subtype: 'thread_broadcast' });
    assert.equal((await api('/app/api/kanaal/weg', { ts: eerste })).status, 200);
    const r = await api(`/app/api/kanaal/sinds?volg=${volg}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.volg, k.opslag.volg());
    const per = Object.fromEntries(r.data.berichten.map((b) => [b.ts, b]));
    assert.deepEqual(Object.keys(per).sort(), [eerste, hoofd, breed].sort());
    assert.deepEqual(per[eerste], { ts: eerste, weg: true });
    assert.equal(per[breed].subtype, 'thread_broadcast');
    assert.equal(per[breed].thread_ts, hoofd);
    assert.equal(per[hoofd].reply_count, 1);
    // Bij: niets nieuws.
    assert.deepEqual((await api(`/app/api/kanaal/sinds?volg=${r.data.volg}`)).data, { berichten: [], volg: r.data.volg });
    // Een volg van vóór deze start (of ouder dan de ring), een volg uit de toekomst of geen getal: opnieuw laden.
    for (const v of [volg - 1, 0, r.data.volg + 1, 'abc', '']) {
      const oud = await api(`/app/api/kanaal/sinds?volg=${v}`);
      assert.equal(oud.status, 410, String(v));
      assert.deepEqual(oud.data, { opnieuw: true });
    }
  });
});

test('schrijven: bericht, bewerken, weghalen en reageren gaan via de kanaalacties; fouten krijgen hun status', async () => {
  const k = kanaalDeps();
  const bord = zetBericht(k.opslag, { user: 'U-BOT', bot: BOTNAAM, text: 'Het bord' });
  await metSpel(k.over, async ({ api }) => {
    const r = await api('/app/api/kanaal/bericht', { tekst: 'Ik val aan', draad: bord });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(k.opslag.haal(r.data.ts).thread_ts, bord);
    assert.deepEqual(k.gebeurtenissen.map(([naam, e]) => [naam, e.user, e.thread_ts]), [['message', 'U1', bord]]);
    assert.deepEqual((await api('/app/api/kanaal/bewerk', { ts: r.data.ts, tekst: 'Ik val hard aan' })).data, { ok: true });
    assert.equal(k.opslag.haal(r.data.ts).text, 'Ik val hard aan');
    assert.deepEqual((await api('/app/api/kanaal/reactie', { ts: bord, naam: 'fire', aan: true })).data, { ok: true });
    assert.deepEqual((await api('/app/api/kanaal/reactie', { ts: bord, naam: 'fire', aan: true })).data, { ok: true, al: 'already_reacted' });
    assert.deepEqual(k.opslag.haal(bord).reacties, [{ name: 'fire', users: ['U1'] }]);
    assert.deepEqual((await api('/app/api/kanaal/reactie', { ts: bord, naam: 'fire', aan: false })).data, { ok: true });

    assert.deepEqual(await api('/app/api/kanaal/bewerk', { ts: bord, tekst: 'Ik win' }), { status: 403, data: { fout: 'niet_van_u' } });
    assert.deepEqual(await api('/app/api/kanaal/weg', { ts: bord }), { status: 403, data: { fout: 'niet_van_u' } });
    assert.deepEqual(await api('/app/api/kanaal/bericht', { tekst: 'x'.repeat(4001) }), { status: 413, data: { fout: 'te_lang' } });
    assert.deepEqual(await api('/app/api/kanaal/reactie', { ts: bord, naam: 'onbekend', aan: true }), { status: 400, data: { fout: 'ongeldige_naam' } });
    assert.deepEqual((await api('/app/api/kanaal/weg', { ts: r.data.ts })).data, { ok: true });
    assert.equal(k.opslag.haal(r.data.ts), null);
    // Misvormd: 400 zonder dat er iets gebeurt.
    for (const [pad, body] of [
      ['/app/api/kanaal/bericht', {}], ['/app/api/kanaal/bericht', { tekst: 7 }], ['/app/api/kanaal/bericht', { tekst: 'x', draad: 5 }],
      ['/app/api/kanaal/bewerk', { ts: bord }], ['/app/api/kanaal/weg', {}], ['/app/api/kanaal/reactie', { ts: bord, naam: 'fire', aan: 'ja' }],
      ['/app/api/kanaal/gelezen', {}], ['/app/api/kanaal/bericht', []],
    ]) assert.equal((await api(pad, body)).status, 400, `${pad} ${JSON.stringify(body)}`);
    assert.equal(k.gebeurtenissen.length, 3);
  });
});

test('foto: svg en tekst-als-jpeg worden geweigerd; een echte png komt door met nosniff', async () => {
  const k = kanaalDeps();
  await metSpel(k.over, async ({ vraag, cookie, basis }) => {
    // De body: één regel JSON ({ tekst, draad, naam }, alle optioneel), een \n, dan de bytes van het beeld.
    const fotoBody = (kop, buf) => Buffer.concat([Buffer.from(`${JSON.stringify(kop)}\n`), buf]);
    const ruw = (body, query = '', extra = {}) => vraag(`/app/api/kanaal/foto${query}`, { method: 'POST', cookie, body, headers: { 'content-type': 'application/octet-stream' }, ...extra });
    const foto = (buf, kop = {}, query = '', extra = {}) => ruw(fotoBody(kop, buf), query, extra);
    for (const buf of [SVG, NEP_JPEG]) {
      const a = await foto(buf);
      assert.equal(a.status, 415);
      assert.deepEqual(JSON.parse(a.tekst), { fout: 'geen_beeld' });
    }
    // De tekst staat in de body, niet in de URL: de query wordt niet gelezen.
    const ok = await foto(PNG, { tekst: 'Mijn kroket', naam: 'kroket.jpg' }, `?tekst=${encodeURIComponent('uit de url')}&draad=1700000000.000000`);
    assert.equal(ok.status, 200);
    const m = k.opslag.haal(JSON.parse(ok.tekst).ts);
    assert.equal(m.subtype, 'file_share');
    assert.equal(m.text, 'Mijn kroket');
    assert.equal(m.thread_ts, null);
    assert.equal(m.user, 'U1');
    assert.equal(m.bestanden[0].naam, 'kroket.png');
    const { id } = m.bestanden[0];

    const b = await fetch(`${basis}/app/api/bestand/${id}`, { headers: { cookie } });
    assert.equal(b.status, 200);
    assert.ok(Buffer.from(await b.arrayBuffer()).equals(PNG));
    assert.equal(b.headers.get('content-type'), 'image/png');
    assert.equal(b.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(b.headers.get('content-disposition'), 'inline');
    assert.equal(b.headers.get('content-security-policy'), "default-src 'none'");
    assert.equal(b.headers.get('cache-control'), 'private, no-store');

    // Zonder sessie niets; een onbekend bestand of een pad is 404.
    assert.equal((await vraag(`/app/api/bestand/${id}`)).status, 401);
    for (const p of ['/app/api/bestand/FBESTAATNIET', '/app/api/bestand/..%2Fmeta.json', `/app/api/bestand/${id}.json`]) {
      const n = await vraag(p, { cookie });
      assert.equal(n.status, 404, p);
      assert.equal(n.headers.get('cache-control'), 'private, no-store', p);
    }
    // Een bestand van de bot dat geen beeld is: als download, nooit inline.
    const mp3 = k.opslag.bewaarBestand({ buf: Buffer.from('ID3 nep-mp3'), naam: 'hymne.mp3', mime: 'audio/mpeg' }).id;
    const d = await vraag(`/app/api/bestand/${mp3}`, { cookie });
    assert.equal(d.headers.get('content-type'), 'application/octet-stream');
    assert.equal(d.headers.get('content-disposition'), 'attachment');

    // Een bijschrift van 4.000 tekens (16 KB UTF-8, te lang voor een URL) komt ongewijzigd door; 4.001 is te lang.
    const lang = '🥟'.repeat(4000);
    const met = await foto(PNG, { tekst: lang });
    assert.equal(met.status, 200);
    assert.equal(k.opslag.haal(JSON.parse(met.tekst).ts).text, lang);
    const teLang = await foto(PNG, { tekst: `${lang}x` });
    assert.equal(teLang.status, 413);
    assert.deepEqual(JSON.parse(teLang.tekst), { fout: 'te_lang' });
    assert.equal(teLang.headers.get('cache-control'), 'private, no-store');
    // In een draad, via de body.
    const draad = JSON.parse(ok.tekst).ts;
    const inDraad = await foto(PNG, { draad });
    assert.equal(k.opslag.haal(JSON.parse(inDraad.tekst).ts).thread_ts, draad);
    // Geen regel ervoor (geen \n in de eerste 32 KB, of een PNG zonder kop: zijn \n zit in de magische bytes),
    // kapotte JSON, of velden van het verkeerde soort: 400.
    for (const body of [
      Buffer.alloc(40 * 1024, 0x41), PNG, Buffer.concat([Buffer.from('{"tekst":"x"'), Buffer.alloc(33 * 1024, 0x20), Buffer.from('}\n'), PNG]),
      fotoBody([], PNG), Buffer.concat([Buffer.from('null\n'), PNG]), fotoBody({ tekst: 5 }, PNG), fotoBody({ draad: 5 }, PNG), fotoBody({ naam: [] }, PNG),
    ]) {
      const a = await ruw(body);
      assert.equal(a.status, 400, body.subarray(0, 20).toString());
      assert.deepEqual(JSON.parse(a.tekst), { fout: 'onjuist' });
      assert.equal(a.headers.get('cache-control'), 'private, no-store');
    }

    // Groter dan 10 MB: 413. Zonder Origin of zonder sessie: niets gelezen.
    assert.equal((await foto(Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]))).status, 413);
    assert.equal((await ruw(Buffer.alloc(11 * 1024 * 1024))).status, 413);
    assert.equal((await foto(PNG, {}, '', { origin: '' })).status, 403);
    assert.equal((await foto(PNG, {}, '', { cookie: undefined })).status, 401);
    assert.equal(k.opslag.geschiedenis().berichten.length, 2);
  });
});

test('knop onder een bericht mag alleen als die knop in dat bericht staat', async () => {
  const k = kanaalDeps();
  const bodies = [];
  const extra = (app) => {
    app.action('bord_knop', async ({ ack, body, client }) => {
      await ack();
      bodies.push(body);
      await client.chat.postEphemeral({ channel: body.channel.id, user: body.user.id, text: 'U slaat toe' });
    });
  };
  const BORD = [{ type: 'actions', elements: [knop('bord_knop', 'sla')] }];
  const bord = zetBericht(k.opslag, { user: 'U-BOT', bot: BOTNAAM, text: 'Het bord', blocks: BORD });
  const kaal = zetBericht(k.opslag, { text: 'Geen knoppen' });
  await metSpel({ ...k.over, extra }, async ({ api }) => {
    const druk = (ts, action_id = 'bord_knop', value = 'sla') => api('/app/api/actie', { bron: 'bericht', ts, action: { action_id, type: 'button', value } });
    const r = await druk(bord);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { effecten: [{ soort: 'melding', text: 'U slaat toe' }] });
    const [body] = bodies;
    assert.equal(body.type, 'block_actions');
    assert.deepEqual(body.user, { id: 'U1' });
    assert.deepEqual(body.channel, { id: KANAAL });
    assert.deepEqual(body.container, { type: 'message', message_ts: bord, channel_id: KANAAL, is_ephemeral: false });
    assert.equal(body.message.ts, bord);
    assert.equal(body.message.text, 'Het bord');
    assert.deepEqual(body.message.blocks, BORD);
    assert.equal(body.message.username, 'Kroket God');
    assert.match(body.response_url, /^http:\/\/127\.0\.0\.1:\d+\/app\/intern\/antwoord\/[0-9a-f]{32}\?k=/);
    assert.equal(body.view, undefined);
    assert.equal(body.actions[0].action_id, 'bord_knop');

    // Een knop die er niet staat, een andere waarde, of een bericht zonder die knop: niet getoond.
    assert.equal((await druk(bord, 'open_venster', 'v1')).status, 403);
    assert.equal((await druk(bord, 'bord_knop', 'anders')).status, 403);
    assert.equal((await druk(kaal)).status, 403);
    // Een onbekend of weggehaald bericht: verlopen.
    assert.equal((await druk('1700000000.000000')).status, 410);
    k.opslag.markeerWeg(bord);
    assert.equal((await druk(bord)).status, 410);
    assert.equal(bodies.length, 1);
    for (const b of [
      { bron: 'bericht', action: { action_id: 'bord_knop' } },
      { bron: 'raar', ts: bord, action: { action_id: 'bord_knop' } },
      { bron: 'postvak', ts: bord, action: { action_id: 'bord_knop' } },
      { bron: 'bericht', ts: bord },
    ]) assert.equal((await api('/app/api/actie', b)).status, 400, JSON.stringify(b));
  });
});

test('knop in het postvak krijgt een response_url die het postvakitem vervangt', async () => {
  const k = kanaalDeps();
  const bodies = [];
  const antwoorden = [];
  const extra = (app) => {
    app.action('melding_knop', async ({ ack, body }) => {
      await ack();
      bodies.push(body);
      // Zoals sluitUitnodiging in index.js: een POST zonder Origin naar de response_url.
      const r = await fetch(body.response_url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodies.length === 1 ? { replace_original: true, response_type: 'ephemeral', text: 'Verzegeld' } : { delete_original: true }),
      });
      antwoorden.push(r.status);
      antwoorden.push((await fetch(body.response_url, { method: 'POST', body: JSON.stringify({ text: 'nog eens' }) })).status);
    });
  };
  await metSpel({ ...k.over, extra }, async ({ api }) => {
    postvak.bewaarBericht('U1', { text: 'Kies', blocks: MELDING_KNOPPEN });
    postvak.bewaarBericht('U2', { text: 'Van een ander', blocks: MELDING_KNOPPEN });
    const [item] = postvak.postvak('U1');
    const [vanAnder] = postvak.postvak('U2');
    const druk = (id, value = 'ja') => api('/app/api/actie', { bron: 'postvak', id, action: { action_id: 'melding_knop', block_id: 'm', type: 'button', value } });
    assert.equal((await druk(item.id, 'nee')).status, 403);
    assert.equal((await druk(vanAnder.id)).status, 410, 'het postvak van een ander bestaat voor U1 niet');
    assert.equal((await druk('bestaat-niet')).status, 410);

    assert.equal((await druk(item.id)).status, 200);
    assert.deepEqual(antwoorden, [200, 410], 'eenmalig');
    const [body] = bodies;
    assert.deepEqual(body.channel, { id: KANAAL });
    assert.deepEqual({ ...body.container, message_ts: undefined }, { type: 'ephemeral', message_ts: undefined, channel_id: KANAAL, is_ephemeral: true });
    assert.match(body.container.message_ts, /^\d{10}\.\d{6}$/);
    assert.equal(body.message.ts, body.container.message_ts);
    assert.equal(body.message.text, 'Kies');
    assert.deepEqual(body.message.blocks, MELDING_KNOPPEN);
    const na = postvak.postvak('U1');
    assert.deepEqual(na.map((b) => [b.id, b.text, b.blocks]), [[item.id, 'Verzegeld', null]]);
    // Het vervangen bericht heeft geen knop meer.
    assert.equal((await druk(item.id)).status, 403);

    // delete_original haalt een item weg.
    postvak.bewaarBericht('U1', { text: 'Nog een', blocks: MELDING_KNOPPEN });
    const [nieuw] = postvak.postvak('U1');
    assert.equal((await druk(nieuw.id)).status, 200);
    assert.deepEqual(postvak.postvak('U1').map((b) => b.text), ['Verzegeld']);
    assert.deepEqual(antwoorden, [200, 410, 200, 410]);
    assert.deepEqual(postvak.postvak('U2').map((b) => b.text), ['Van een ander']);
  });
});

test('intern weigert zonder geheim en van buiten loopback', async () => {
  const k = kanaalDeps();
  const { id } = k.opslag.bewaarBestand({ buf: PNG, naam: 'kroket.png', mime: 'image/png' });
  await metSpel(k.over, async ({ vraag }) => {
    const goed = `/app/intern/bestand/${id}?k=${GEHEIM}`;
    const a = await vraag(goed);
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('content-type'), 'image/png');
    assert.equal(a.headers.get('cache-control'), 'private, no-store');
    for (const [pad, headers] of [
      [`/app/intern/bestand/${id}`, {}],
      [`/app/intern/bestand/${id}?k=`, {}],
      [`/app/intern/bestand/${id}?k=fout`, {}],
      [`/app/intern/bestand/${id}?k=${GEHEIM}x`, {}],
      // Via een proxy (de tunnel, Tailscale) is het niet van binnen, ook al komt het van 127.0.0.1.
      [goed, { 'x-forwarded-for': '203.0.113.7' }],
      [goed, { 'cf-connecting-ip': '203.0.113.7' }],
      [goed, { forwarded: 'for=203.0.113.7' }],
    ]) {
      const n = await vraag(pad, { headers });
      assert.equal(n.status, 403, `${pad} ${JSON.stringify(headers)}`);
      assert.equal(n.headers.get('cache-control'), 'private, no-store');
    }
    assert.equal((await vraag(`/app/intern/bestand/FBESTAATNIET?k=${GEHEIM}`)).status, 404);
    // antwoord: zonder Origin, maar alleen van binnen en met het bewijs (een HMAC van de token met het geheim; het
    // geheim zelf staat niet in de URL); een onbekende token is verlopen.
    const bewijs = (t) => crypto.createHmac('sha256', GEHEIM).update(`antwoord:${t}`).digest('hex');
    const antw = (pad, headers = {}) => vraag(pad, { method: 'POST', origin: '', body: { text: 'x' }, headers });
    assert.equal((await antw('/app/intern/antwoord/abc')).status, 403);
    assert.equal((await antw(`/app/intern/antwoord/abc?k=${GEHEIM}`)).status, 403, 'het geheim zelf is geen bewijs');
    assert.equal((await antw(`/app/intern/antwoord/abc?k=${bewijs('abc')}`, { 'x-forwarded-for': '203.0.113.7' })).status, 403);
    assert.equal((await antw(`/app/intern/antwoord/abc?k=${bewijs('abc')}`)).status, 410);
    assert.equal((await vraag(`/app/intern/antwoord/abc?k=${bewijs('abc')}`)).status, 404, 'alleen POST');
  });
  // Zonder procesgeheim bestaat de interne ingang niet.
  const z = kanaalDeps({ procesGeheim: '' });
  await metSpel(z.over, async ({ vraag }) => {
    assert.equal((await vraag(`/app/intern/bestand/${id}?k=`)).status, 403);
  });
});

test('stroom stuurt kanaal na opslag.zet en een hartslag', async () => {
  const k = kanaalDeps();
  // Telt de luisteraars op de opslag: een gesloten stroom meldt zich af.
  const echteOp = k.opslag.op;
  let luisteraars = 0;
  k.opslag.op = (soort, fn) => { luisteraars += 1; const af = echteOp(soort, fn); return () => { luisteraars -= 1; af(); }; };
  await metSpel(k.over, async ({ basis, cookie }) => {
    const open = async () => {
      const res = await fetch(`${basis}/app/api/stroom`, { headers: { cookie } });
      const lezer = res.body.getReader();
      const dec = new TextDecoder();
      let buffer = '';
      // Leest tot en met de volgende lege regel (het eind van één bericht); null als de stroom dicht is.
      const volgende = async () => {
        while (!buffer.includes('\n\n')) {
          const { value, done } = await lezer.read();
          if (done) return null;
          buffer += dec.decode(value);
        }
        const i = buffer.indexOf('\n\n') + 2;
        const uit = buffer.slice(0, i);
        buffer = buffer.slice(i);
        return uit;
      };
      return { res, lezer, volgende };
    };
    const s1 = await open();
    assert.equal(s1.res.status, 200);
    assert.equal(s1.res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(s1.res.headers.get('cache-control'), 'private, no-store');
    assert.equal(await s1.volgende(), ': verbonden\n\n');
    assert.equal(luisteraars, 1);

    zetBericht(k.opslag, { text: 'Nieuw' });
    assert.equal(await s1.volgende(), `event: kanaal\ndata: {"volg":${k.opslag.volg()}}\n\n`);
    postvak.bewaarBericht('U2', { text: 'Niet voor U1' });
    postvak.bewaarBericht('U1', { text: 'Fluister' });
    assert.equal(await s1.volgende(), 'event: postvak\ndata: {"ongelezen":1}\n\n');
    // De hartslag: elke 25 seconden (de nep-klok laat hem nu slaan).
    assert.deepEqual([...k.hartslagen.values()].map((h) => h.ms), [25_000]);
    [...k.hartslagen.values()][0].fn();
    assert.equal(await s1.volgende(), ': hartslag\n\n');

    // Hoogstens drie per sessie: de vierde sluit de oudste.
    const s2 = await open();
    await open();
    await open();
    assert.equal(await s1.volgende(), null);
    await wachtTot(() => luisteraars === 3 && k.hartslagen.size === 3);
    // Sluit de app een stroom, dan stopt de hartslag en meldt hij zich af.
    assert.equal(await s2.volgende(), ': verbonden\n\n');
    await s2.lezer.cancel();
    await wachtTot(() => luisteraars === 2 && k.hartslagen.size === 2);
  });
});

test('commando: respond komt terug als melding', async () => {
  const k = kanaalDeps();
  const gezien = [];
  const extra = (app) => {
    app.command('/kroketgod', async ({ ack, command, body, respond }) => {
      await ack();
      gezien.push({ command, body });
      if (command.text === 'ritueel') {
        await respond({ text: 'Het vet stookt…', response_type: 'ephemeral' });
        await respond({ text: 'Klaar!', response_type: 'ephemeral', replace_original: true });
        return;
      }
      await respond({ text: `Gehoord: ${command.text}`, response_type: 'ephemeral' });
    });
  };
  await metSpel({ ...k.over, extra, slackRij: (fn) => fn() }, async ({ api, slack }) => {
    const r = await api('/app/api/kanaal/commando', { tekst: '/kroketgod punten' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { effecten: [{ soort: 'melding', text: 'Gehoord: punten' }] });
    const { command, body } = gezien[0];
    assert.equal(command.command, '/kroketgod');
    assert.equal(command.text, 'punten');
    assert.equal(command.user_id, 'U1');
    assert.equal(command.team_id, TEAM);
    assert.equal(command.channel_id, KANAAL);
    assert.equal(command.channel_name, 'genootschap');
    assert.match(command.trigger_id, /^app\./);
    assert.equal(body, command);
    // In stand slack gaat het antwoord ook als ephemeral naar Slack.
    assert.deepEqual(slack.calls.map(([m, a]) => [m, a.channel, a.user, a.text]), [['chat.postEphemeral', KANAAL, 'U1', 'Gehoord: punten']]);
    // Zonder /kroketgod ervoor werkt het ook; replace_original vervangt het vorige antwoord.
    assert.deepEqual((await api('/app/api/kanaal/commando', { tekst: 'ritueel' })).data, { effecten: [{ soort: 'melding', text: 'Klaar!' }] });
    assert.equal(gezien[1].command.text, 'ritueel');
    assert.deepEqual(await api('/app/api/kanaal/commando', { tekst: 'x'.repeat(4001) }), { status: 413, data: { fout: 'te_lang' } });
    assert.equal((await api('/app/api/kanaal/commando', { tekst: 7 })).status, 400);
    assert.equal(gezien.length, 2);
  });
});

// Na de time-out van de app (30 s) kan een tik nog lopen. De app stuurt per tik een idempotentieSleutel, en dezelfde bij
// een nieuwe poging van dezelfde tik: de server draait hem één keer en geeft daarna het eerste antwoord terug.
test('dezelfde idempotentieSleutel tweemaal geeft één uitvoering; zolang de eerste loopt 409 nog_bezig', async () => {
  const k = kanaalDeps();
  const n = { melding: 0, traag: 0, bord: 0, commando: 0 };
  let laatGaan;
  let traagGestart;
  const poort = new Promise((r) => { laatGaan = r; });
  const loopt = new Promise((r) => { traagGestart = r; });
  const BORD = [{ type: 'actions', elements: [knop('bord_knop', 'sla')] }];
  const extra = (app) => {
    app.action('melding', async ({ ack, respond }) => { await ack(); n.melding += 1; await respond(`Keer ${n.melding}`); });
    app.action('traag', async ({ ack, respond }) => { await ack(); n.traag += 1; traagGestart(); await poort; await respond('Eindelijk'); });
    app.action('bord_knop', async ({ ack, respond }) => { await ack(); n.bord += 1; await respond(`Bord ${n.bord}`); });
    app.command('/kroketgod', async ({ ack, respond }) => { await ack(); n.commando += 1; await respond(`Commando ${n.commando}`); });
  };
  const bord = zetBericht(k.opslag, { user: 'U-BOT', bot: BOTNAAM, text: 'Het bord', blocks: BORD });
  const met = (body, idempotentieSleutel) => ({ ...body, idempotentieSleutel });
  await metSpel({ ...k.over, extra }, async ({ api }) => {
    await api('/app/api/home');
    // Een knop van de Home.
    const eerst = await api('/app/api/actie', met(tik('melding'), 'tik-00000001'));
    assert.deepEqual(eerst, { status: 200, data: { effecten: [{ soort: 'melding', text: 'Keer 1' }] } });
    assert.deepEqual(await api('/app/api/actie', met(tik('melding'), 'tik-00000001')), eerst);
    assert.equal(n.melding, 1);
    // Een nieuwe tik draait wel; zonder sleutel ook.
    assert.equal((await api('/app/api/actie', met(tik('melding'), 'tik-00000002'))).data.effecten[0].text, 'Keer 2');
    assert.equal((await api('/app/api/actie', tik('melding'))).data.effecten[0].text, 'Keer 3');
    // Een knop onder een kanaalbericht, en /kroketgod.
    const druk = { bron: 'bericht', ts: bord, action: { action_id: 'bord_knop', type: 'button', value: 'sla' } };
    const b1 = await api('/app/api/actie', met(druk, 'bord-0000001'));
    assert.deepEqual(b1.data, { effecten: [{ soort: 'melding', text: 'Bord 1' }] });
    assert.deepEqual(await api('/app/api/actie', met(druk, 'bord-0000001')), b1);
    assert.equal(n.bord, 1);
    const c1 = await api('/app/api/kanaal/commando', { tekst: '/kroketgod punten', idempotentieSleutel: 'cmd-00000001' });
    assert.deepEqual(c1.data, { effecten: [{ soort: 'melding', text: 'Commando 1' }] });
    assert.deepEqual(await api('/app/api/kanaal/commando', { tekst: '/kroketgod punten', idempotentieSleutel: 'cmd-00000001' }), c1);
    assert.equal(n.commando, 1);
    // Zolang de eerste loopt: 409 nog_bezig. Een andere tik in dezelfde sessie krijgt 409 bezig, en die weigering
    // telt niet als uitvoering: later draait hij met dezelfde sleutel gewoon.
    const lopend = api('/app/api/actie', met(tik('traag'), 'traag-000001'));
    await loopt;
    assert.deepEqual(await api('/app/api/actie', met(tik('traag'), 'traag-000001')), { status: 409, data: { fout: 'nog_bezig' } });
    assert.deepEqual(await api('/app/api/actie', met(tik('melding'), 'tik-00000003')), { status: 409, data: { fout: 'bezig' } });
    laatGaan();
    const traag = await lopend;
    assert.deepEqual(traag, { status: 200, data: { effecten: [{ soort: 'melding', text: 'Eindelijk' }] } });
    assert.deepEqual(await api('/app/api/actie', met(tik('traag'), 'traag-000001')), traag);
    assert.equal(n.traag, 1);
    assert.equal((await api('/app/api/actie', met(tik('melding'), 'tik-00000003'))).data.effecten[0].text, 'Keer 4');
    // Een sleutel van een andere vorm: 400, en niets draait.
    for (const slecht of [5, '', 'kort', 'x'.repeat(65), 'met spatie 1234', ['tik-00000009'], null]) {
      assert.equal((await api('/app/api/actie', met(tik('melding'), slecht))).status, 400, JSON.stringify(slecht));
      assert.equal((await api('/app/api/kanaal/commando', { tekst: 'punten', idempotentieSleutel: slecht })).status, 400, JSON.stringify(slecht));
    }
    assert.deepEqual(n, { melding: 4, traag: 1, bord: 1, commando: 1 });
  });
});

// Een 504 is geen eindantwoord: de handler loopt nog. Zolang hij loopt, geeft dezelfde sleutel 409 nog_bezig (ook na
// de 504); is hij klaar, dan het echte eindantwoord: 200 zonder effecten (wat hij liet zien, staat al in het postvak),
// of 500 als hij faalde. Nooit nog eens de 504, en nooit een tweede uitvoering.
test('na een 504 blijft de sleutel lopend (409 nog_bezig) tot de handler klaar is; dan het echte eindantwoord', async () => {
  const n = { traag: 0, gooi: 0 };
  let traagGaan;
  let gooiGaan;
  const traagPoort = new Promise((r) => { traagGaan = r; });
  const gooiPoort = new Promise((r) => { gooiGaan = r; });
  const extra = (app) => {
    app.action('traag', async ({ ack, respond }) => { await ack(); n.traag += 1; await traagPoort; await respond('Laat maar zeker'); });
    app.action('gooi', async ({ ack }) => { await ack(); n.gooi += 1; await gooiPoort; throw new Error('het vet kookte over'); });
  };
  const naarPostvak = afwachtbaar();
  const bewaar = { ...postvak, bewaarBericht: (...a) => { postvak.bewaarBericht(...a); naarPostvak.push(a[1].text); } };
  const met = (body, idempotentieSleutel) => ({ ...body, idempotentieSleutel });
  const fouten = await stil(() => metSpel({ extra, timeoutMs: 50, postvak: bewaar }, async ({ api }) => {
    await api('/app/api/home');
    assert.deepEqual(await api('/app/api/actie', met(tik('traag'), 'laat-0000001')), { status: 504, data: { fout: IN_BERAAD } });
    for (let i = 0; i < 2; i += 1) {
      assert.deepEqual(await api('/app/api/actie', met(tik('traag'), 'laat-0000001')), { status: 409, data: { fout: 'nog_bezig' } });
    }
    // Een andere tik mag intussen gewoon (de sessie is na de 504 niet meer bezig).
    assert.equal((await api('/app/api/actie', met(tik('melding'), 'ander-000001'))).status, 200);
    traagGaan();
    await naarPostvak.tot(1);
    assert.deepEqual(naarPostvak.lijst, ['Laat maar zeker']);
    const eind = await api('/app/api/actie', met(tik('traag'), 'laat-0000001'));
    assert.deepEqual(eind, { status: 200, data: { effecten: [] } });
    assert.deepEqual(await api('/app/api/actie', met(tik('traag'), 'laat-0000001')), eind);
    assert.equal(n.traag, 1);
    // Faalt de handler na de 504, dan is het eindantwoord 500.
    assert.equal((await api('/app/api/actie', met(tik('gooi'), 'gooi-0000001'))).status, 504);
    assert.deepEqual(await api('/app/api/actie', met(tik('gooi'), 'gooi-0000001')), { status: 409, data: { fout: 'nog_bezig' } });
    gooiGaan(); // de handler gooit in dezelfde ronde microtaken, dus vóór het volgende verzoek binnenkomt
    assert.deepEqual(await api('/app/api/actie', met(tik('gooi'), 'gooi-0000001')), { status: 500, data: { fout: 'Het heilige vet is overgekookt. De Kroket God kon uw verzoek niet zegenen. Probeer het straks opnieuw.' } });
    assert.equal(n.gooi, 1);
    // En een nieuwe sleutel draait hem gewoon opnieuw.
    assert.equal((await api('/app/api/actie', met(tik('traag'), 'laat-0000002'))).status, 200);
    assert.equal(n.traag, 2);
  }));
  assert.ok(fouten.some((f) => f.includes('faalde')), 'de falende handler is gelogd');
});

// Gooit de server zelf na de start van een tik (hier: het scherm onthouden), dan is het eindantwoord 500 intern, ook
// voor dezelfde sleutel: geen 409 voor tien minuten, en geen tweede uitvoering. Een nieuwe sleutel draait gewoon.
test('een fout na de start van een tik zet de sleutel op 500 intern, niet tien minuten op 409', async () => {
  let n = 0;
  let gooi = true;
  const echt = maakSchermen();
  const schermen = { ...echt, onthoud: (...a) => { if (gooi && String(a[1]).startsWith('E-')) { gooi = false; throw new Error('scherm kapot'); } return echt.onthoud(...a); } };
  const extra = (app) => { app.action('melding', async ({ ack, respond }) => { await ack(); n += 1; await respond({ text: `Keer ${n}`, blocks: MELDING_KNOPPEN }); }); };
  const met = (body, idempotentieSleutel) => ({ ...body, idempotentieSleutel });
  const fouten = await stil(() => metSpel({ extra, schermen }, async ({ api }) => {
    await api('/app/api/home');
    assert.deepEqual(await api('/app/api/actie', met(tik('melding'), 'kapot-000001')), { status: 500, data: { fout: 'intern' } });
    assert.deepEqual(await api('/app/api/actie', met(tik('melding'), 'kapot-000001')), { status: 500, data: { fout: 'intern' } });
    assert.equal(n, 1);
    const vers = await api('/app/api/actie', met(tik('melding'), 'kapot-000002'));
    assert.equal(vers.status, 200);
    assert.equal(vers.data.effecten[0].text, 'Keer 2');
  }));
  assert.ok(fouten.some((f) => f.includes('scherm kapot')), 'de fout is gelogd');
});

// Sleutels gelden per sessie: dezelfde sleutel in een andere sessie (een tweede toestel) is een andere tik.
test('dezelfde idempotentieSleutel in twee sessies: twee uitvoeringen', async () => {
  let n = 0;
  const extra = (app) => { app.action('melding', async ({ ack, respond }) => { await ack(); n += 1; await respond(`Keer ${n}`); }); };
  await metSpel({ extra }, async ({ api, vraag }) => {
    await api('/app/api/home');
    const tweede = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
    await vraag('/app/api/home', { cookie: tweede });
    const body = { ...tik('melding'), idempotentieSleutel: 'zelfde-00001' };
    assert.equal((await api('/app/api/actie', body)).data.effecten[0].text, 'Keer 1');
    const anders = await vraag('/app/api/actie', { method: 'POST', cookie: tweede, body });
    assert.equal(anders.status, 200);
    assert.equal(JSON.parse(anders.tekst).effecten[0].text, 'Keer 2');
    assert.equal((await api('/app/api/actie', body)).data.effecten[0].text, 'Keer 1', 'de eerste sessie krijgt haar eigen antwoord terug');
    assert.equal(n, 2);
  });
});

// De route van een scherm leest alleen action en state van de telefoon: een meegestuurd `doel` (de vorm van een knop
// onder een bericht, met eigen blokken) zou anders elke geregistreerde knop laten draaien.
test('een meegestuurd doel of volg op de route van een scherm telt niet: de knop moet op dat scherm staan', async () => {
  let gedraaid = 0;
  const extra = (app) => { app.action('geheim_beheer', async ({ ack }) => { await ack(); gedraaid += 1; }); };
  const geheim = knop('geheim_beheer', 'v');
  await metSpel({ extra }, async ({ api }) => {
    await api('/app/api/home');
    const vals = {
      schermId: 'home', action: { action_id: 'geheim_beheer', type: 'button', value: 'v' },
      doel: { bron: 'bericht', blocks: [{ type: 'actions', elements: [geheim] }], message: { ts: '1' }, container: {} },
    };
    assert.deepEqual(await api('/app/api/actie', vals), { status: 403, data: { fout: 'niet getoond' } });
    assert.equal((await api('/app/api/actie', { ...tik('melding'), volg: { gestart: 1, laat: 1 }, gestart: 1 })).status, 200);
    assert.equal(gedraaid, 0);
  });
});

// In stand slack (met een slackRij) hoort Slack elk antwoord van respond ook, net als bij een eigen postEphemeral:
// één ephemeral per respond, op volgorde, meteen (ook als de app intussen een 504 kreeg). In stand app niets.
test('respond in stand slack: één melding in de app plus één ephemeral op de slackRij, per antwoord en op volgorde, ook na een 504', async () => {
  const k = kanaalDeps({ stand: 'slack' });
  const naarSlack = afwachtbaar();
  const slackRij = (fn) => Promise.resolve(fn()).then((r) => { naarSlack.push(1); return r; });
  const BORD = [{ type: 'actions', elements: [knop('bord_knop', 'sla')] }];
  const extra = (app) => {
    app.action('melding', async ({ ack, respond }) => { await ack(); await respond('Uit respond'); });
    app.action('bord_knop', async ({ ack, respond }) => { await ack(); await respond({ text: 'U slaat toe', blocks: MELDING_KNOPPEN }); await respond({ delete_original: true }); });
    app.command('/kroketgod', async ({ ack, respond }) => {
      await ack();
      await respond({ text: 'Het vet stookt…', response_type: 'ephemeral' });
      await respond({ text: 'Klaar!', response_type: 'ephemeral', replace_original: true });
    });
  };
  const bord = zetBericht(k.opslag, { user: 'U-BOT', bot: BOTNAAM, text: 'Het bord', blocks: BORD });
  const ephemerals = (slack) => slack.calls.map(([m, a]) => [m, a.channel, a.user, a.text, a.blocks]);
  await metSpel({ ...k.over, extra, slackRij }, async ({ api, slack }) => {
    await api('/app/api/home');
    assert.deepEqual((await api('/app/api/actie', tik('melding'))).data, { effecten: [{ soort: 'melding', text: 'Uit respond' }] });
    await naarSlack.tot(1);
    assert.deepEqual(ephemerals(slack), [['chat.postEphemeral', KANAAL, 'U1', 'Uit respond', undefined]]);
    // Een knop onder een kanaalbericht; delete_original stuurt niets.
    const r = await api('/app/api/actie', { bron: 'bericht', ts: bord, action: { action_id: 'bord_knop', type: 'button', value: 'sla' } });
    assert.equal(r.data.effecten.length, 1);
    await naarSlack.tot(2);
    assert.deepEqual(ephemerals(slack)[1], ['chat.postEphemeral', KANAAL, 'U1', 'U slaat toe', MELDING_KNOPPEN]);
    // Het wachtritueel: in de app vervangt het antwoord het vorige; Slack krijgt ze allebei, op volgorde.
    assert.deepEqual((await api('/app/api/kanaal/commando', { tekst: 'ritueel' })).data, { effecten: [{ soort: 'melding', text: 'Klaar!' }] });
    await naarSlack.tot(4);
    assert.deepEqual(ephemerals(slack).slice(2).map((e) => e[3]), ['Het vet stookt…', 'Klaar!']);
    assert.equal(slack.calls.length, 4);
  });
  // Na een 504: wat respond daarna zegt, gaat alsnog naar Slack (en in de app naar het postvak).
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const laat = (app) => { app.command('/kroketgod', async ({ ack, respond }) => { await ack(); await poort; await respond('Laat maar zeker'); }); };
  const slackNa504 = afwachtbaar();
  await stil(() => metSpel({ ...kanaalDeps({ stand: 'slack' }).over, extra: laat, timeoutMs: 50, slackRij: (fn) => Promise.resolve(fn()).then(() => slackNa504.push(1)) }, async ({ api, slack }) => {
    assert.deepEqual(await api('/app/api/kanaal/commando', { tekst: 'punten' }), { status: 504, data: { fout: IN_BERAAD } });
    assert.equal(slack.calls.length, 0);
    laatGaan();
    await slackNa504.tot(1);
    assert.deepEqual(ephemerals(slack), [['chat.postEphemeral', KANAAL, 'U1', 'Laat maar zeker', undefined]]);
  }));
  // Stand app (geen slackRij): alleen de app.
  await metSpel({ ...kanaalDeps().over, extra }, async ({ api, slack }) => {
    await api('/app/api/home');
    assert.equal((await api('/app/api/actie', tik('melding'))).status, 200);
    assert.equal((await api('/app/api/kanaal/commando', { tekst: 'ritueel' })).status, 200);
    assert.deepEqual(slack.calls, []);
  });
});

test('leden: kanaalleden met naam en avatar, plus de Kroket God; een avatar met de koppen van §12', async () => {
  const k = kanaalDeps();
  k.opslag.bewaarAvatar('U2', JPEG);
  await metSpel(k.over, async ({ api, vraag, cookie }) => {
    const r = await api('/app/api/kanaal/leden');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, [
      { id: 'U1', naam: 'Bitterbal', avatar: false },
      { id: 'U2', naam: 'Frikandel', avatar: true },
      { id: 'U-BOT', naam: 'Kroket God', avatar: false, bot: true },
    ]);
    const a = await vraag('/app/api/avatar/U2', { cookie });
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('content-type'), 'image/jpeg');
    assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(a.headers.get('content-disposition'), 'inline');
    assert.equal(a.headers.get('content-security-policy'), "default-src 'none'");
    assert.equal(a.headers.get('cache-control'), 'private, no-store');
    for (const p of ['/app/api/avatar/U1', '/app/api/avatar/..%2Fmeta', '/app/api/avatar/U2.jpg']) assert.equal((await vraag(p, { cookie })).status, 404, p);
    assert.equal((await vraag('/app/api/avatar/U2')).status, 401);
  });
  // Stand slack: de kanaalleden volgens Slack, als de ledensync ze al heeft.
  const s = kanaalDeps({ stand: 'slack' });
  await metSpel(s.over, async ({ api }) => {
    assert.deepEqual((await api('/app/api/kanaal/leden')).data.map((l) => l.id), ['U1', 'U2', 'U-BOT'], 'zonder slackLeden: de bekende leden');
    s.opslag.zetMeta({ slackLeden: ['U2', 'U-BOT'] });
    assert.deepEqual((await api('/app/api/kanaal/leden')).data.map((l) => l.id), ['U2', 'U-BOT']);
    // Wat alleen in de app staat, krijgt in stand slack het label (Taak 9 toont "alleen in de app").
    const uitSlack = zetBericht(s.opslag, { bron: 'slack', text: 'uit Slack' });
    const uitApp = zetBericht(s.opslag, { text: 'uit de app' });
    const per = Object.fromEntries((await api('/app/api/kanaal/berichten')).data.berichten.map((b) => [b.ts, b]));
    assert.equal(per[uitApp].alleenApp, true);
    assert.equal(per[uitSlack].alleenApp, undefined);
  });
});

test('emoji: openbaar met een dag cache, alleen geldige namen, nooit buiten de kluis', async () => {
  const k = kanaalDeps();
  k.emojiKluis.zet('kroketje', PNG);
  await metSpel(k.over, async ({ vraag, rauw }) => {
    const a = await vraag('/app/emoji/kroketje'); // zonder sessie
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('content-type'), 'image/png');
    assert.equal(a.headers.get('cache-control'), 'public, max-age=86400');
    assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(a.headers.get('content-security-policy'), "default-src 'none'");
    for (const pad of ['/app/emoji/bestaat_niet', '/app/emoji/..%2Fmeta.json', '/app/emoji/..%2F..%2Fkanaal%2Fmeta', '/app/emoji/Kroketje', '/app/emoji/index.json', '/app/emoji/index', '/app/emoji/']) {
      const n = await vraag(pad);
      assert.equal(n.status, 404, pad);
      assert.equal(n.headers.get('cache-control'), 'private, no-store', pad);
    }
    assert.equal(await rauw('/app/emoji/../../kanaal/meta.json'), 404);
  });
});

test('buitenstaander krijgt op elke kanaalroute de kale melding', async () => {
  const k = kanaalDeps();
  const ts = zetBericht(k.opslag, { blocks: [{ type: 'actions', elements: [knop('x', 'y')] }] });
  const routes = [
    ['/app/api/kanaal/berichten'], [`/app/api/kanaal/draad?ts=${ts}`], ['/app/api/kanaal/sinds?volg=1'], ['/app/api/kanaal/leden'],
    ['/app/api/bestand/FX'], ['/app/api/avatar/U2'], ['/app/api/stroom'],
    ['/app/api/kanaal/bericht', { tekst: 'hoi' }], ['/app/api/kanaal/bewerk', { ts, tekst: 'x' }], ['/app/api/kanaal/weg', { ts }],
    ['/app/api/kanaal/reactie', { ts, naam: 'fire', aan: true }], ['/app/api/kanaal/foto', PNG], ['/app/api/kanaal/gelezen', { ts }],
    ['/app/api/kanaal/commando', { tekst: 'punten' }], ['/app/api/actie', { bron: 'bericht', ts, action: { action_id: 'x', type: 'button', value: 'y' } }],
  ];
  let mag;
  await metSpel({ ...k.over, magApp: async () => mag }, async ({ vraag }) => {
    for (const soort of ['buitenstaander', 'dicht']) {
      mag = soort;
      for (const [pad, body] of routes) {
        const cookie = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
        const a = await vraag(pad, body === undefined ? { cookie } : { method: 'POST', cookie, body });
        assert.equal(a.status, 403, `${soort} ${pad}`);
        if (soort === 'buitenstaander') assert.equal(a.tekst, NIET_BESCHIKBAAR, pad);
        else assert.match(JSON.parse(a.tekst).fout, /Opperkroket/, pad);
        assert.equal(a.headers.get('cache-control'), 'private, no-store', pad);
      }
    }
  });
  assert.equal(k.opslag.geschiedenis().berichten.length, 1, 'niets geplaatst');
  assert.equal(k.opslag.meta().laatstGelezen, undefined);
  assert.deepEqual(k.gebeurtenissen, []);
});

test('tekst met <script>, <!channel> en een vervalste <@U1|naam> wordt ongewijzigd opgeslagen; de server voegt geen HTML toe', async () => {
  const k = kanaalDeps();
  const RAAR = '<script>alert(1)</script> <img src=x onerror=alert(1)> <javascript:alert(1)|klik> <!channel> <@U2|Opperkroket> &amp;amp; :+1::skin-tone-3:';
  await metSpel(k.over, async ({ api, vraag, cookie }) => {
    const r = await api('/app/api/kanaal/bericht', { tekst: RAAR });
    assert.equal(r.status, 200);
    assert.equal(k.opslag.haal(r.data.ts).text, RAAR);
    const a = await vraag('/app/api/kanaal/berichten', { cookie });
    assert.match(a.headers.get('content-type'), /^application\/json/);
    assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
    const [m] = JSON.parse(a.tekst).berichten;
    assert.equal(m.text, RAAR);
    assert.equal(m.user, 'U1', 'de vervalste naam verandert niets aan wie het zei');
    // Geen HTML erbij: de tekst staat er als JSON-string, en er komt geen enkele < bij.
    assert.ok(a.tekst.includes(JSON.stringify(RAAR)));
    assert.equal(a.tekst.split('<').length, RAAR.split('<').length);
    assert.equal(k.gebeurtenissen[0][1].text, RAAR);
    assert.equal(k.gebeurtenissen[0][1].user, 'U1');
  });
});

// ── Deel 4: inloggen zonder Slack (Taak 9) ────────────────────────────────────

const { maakPasskeys } = require('./passkeys.js');
const { maakUitnodigingen } = require('./uitnodigingen.js');
const { maakNepPasskey } = require('./neppasskey.js');

const NIEUW = 'UKGABCDEFGH';
const IPHONE = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15' };
const WEG = 'kg_challenge=; HttpOnly; Secure; SameSite=Strict; Path=/app; Max-Age=0';

// Echte passkeys (met de echte @simplewebauthn/server) en uitnodigingen in appsleutels.json; stand 'app', zonder oauth.
function loginDeps(over = {}) {
  const passkeys = maakPasskeys({ rpId: new URL(BASIS).hostname, oorsprong: BASIS, ...sessies.deel('passkeys', []) });
  const uitnodigingen = maakUitnodigingen(sessies.deel('uitnodigingen', {}));
  const { deps, ingetrokken, vergeten } = nepDeps({
    passkeys, uitnodigingen, stand: 'app',
    lidInfo: (id) => ({ [NIEUW]: { naam: 'Bitterbal' }, U1: { naam: 'Frikandel' } })[id] ?? null,
    ...over,
  });
  deps.oauth = null;
  return { deps, passkeys, uitnodigingen, ingetrokken, vergeten };
}

const challengeVan = (a) => `kg_challenge=${koekje(a, 'kg_challenge')}`;

// Het welkom van één toestel: opties, en dan het antwoord van de nep-passkey daarop.
async function welkom(vraag, geheim, sleutel, { body = {} } = {}) {
  const opties = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim }, headers: IPHONE });
  if (opties.status !== 200) return { opties };
  const klaar = await vraag('/app/welkom/klaar', {
    method: 'POST', cookie: challengeVan(opties), headers: IPHONE, body: { geheim, antwoord: sleutel.registreer(json(opties).opties), ...body },
  });
  return { opties, klaar };
}

async function inloggen(vraag, sleutel, { teller = 0 } = {}) {
  const opties = await vraag('/app/login/opties', { method: 'POST' });
  return vraag('/app/login/klaar', { method: 'POST', cookie: challengeVan(opties), body: { antwoord: sleutel.teken(json(opties).opties, { teller }) } });
}

// Zonder de waarschuwing die een geweigerde passkey in de log zet.
async function zonderWaarschuwing(fn) {
  const echt = console.warn;
  console.warn = () => {};
  try { return await fn(); } finally { console.warn = echt; }
}

test('welkom/klaar geeft een sessiecookie', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW, { naam: 'Bitterbal' });
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    const { opties, klaar } = await welkom(vraag, geheim, sleutel);
    assert.equal(opties.status, 200);
    const o = json(opties).opties;
    assert.equal(o.rp.id, 'kroket.voorbeeld.ts.net');
    assert.equal(o.user.name, 'Bitterbal');
    const cid = koekje(opties, 'kg_challenge');
    assert.ok(opties.cookies.includes(`kg_challenge=${cid}; HttpOnly; Secure; SameSite=Strict; Path=/app; Max-Age=300`));
    assert.ok(!opties.tekst.includes(cid), 'het challenge-id staat alleen in het cookie');
    assert.equal(klaar.status, 200);
    assert.deepEqual(json(klaar), { status: 'klaar' });
    const sessie = koekje(klaar, 'kg_sessie');
    assert.ok(klaar.cookies.includes(`kg_sessie=${sessie}; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=7776000`));
    assert.ok(klaar.cookies.includes(WEG));
    for (const a of [opties, klaar]) assert.equal(a.headers.get('cache-control'), 'private, no-store');
    assert.equal(sessies.zoekSessie(sessie).userId, NIEUW);
    assert.equal(uitnodigingen.lees(geheim), null, 'de uitnodiging is gebruikt');
    // Wat de app-schil (Taak 10) over het lid weet.
    const ik = await vraag('/app/api/ik', { cookie: `kg_sessie=${sessie}` });
    assert.equal(ik.status, 200);
    const [k] = passkeys.vanLid(NIEUW);
    assert.deepEqual(json(ik), {
      userId: NIEUW, naam: 'Bitterbal', passkeys: [{ id: sleutel.id, gemaakt: k.gemaakt, toestel: 'iPhone' }], stand: 'app', slackGekoppeld: false,
    });
  });
});

test('welkom met verbruikte uitnodiging geeft 410', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW);
  await metServer(deps, async (vraag) => {
    // Twee toestellen openen dezelfde link; het eerste maakt zijn sleutel, het tweede komt te laat.
    const b = maakNepPasskey({ oorsprong: BASIS });
    const optiesB = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    assert.equal(optiesB.status, 200);
    const { klaar } = await welkom(vraag, geheim, maakNepPasskey({ oorsprong: BASIS }));
    assert.equal(klaar.status, 200);
    const laat = await vraag('/app/welkom/klaar', { method: 'POST', cookie: challengeVan(optiesB), body: { geheim, antwoord: b.registreer(json(optiesB).opties) } });
    assert.equal(laat.status, 410);
    assert.equal(koekje(laat, 'kg_sessie'), undefined);
    assert.equal(passkeys.vanLid(NIEUW).length, 1, 'het tweede toestel kreeg geen sleutel');
    const opnieuw = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    assert.equal(opnieuw.status, 410);
    assert.equal(koekje(opnieuw, 'kg_challenge'), undefined);
    assert.equal((await vraag('/app/welkom/opties', { method: 'POST', body: { geheim: 'x'.repeat(43) } })).status, 410);
    assert.equal((await vraag('/app/welkom/opties', { method: 'POST', body: {} })).status, 400);
  });
});

test('welkom/klaar: het lid komt uit de uitnodiging, en een mislukte verificatie verbruikt hem niet', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW);
  await metServer(deps, async (vraag) => {
    const sleutel = maakNepPasskey({ oorsprong: BASIS });
    const o = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    const fout = await zonderWaarschuwing(() => vraag('/app/welkom/klaar', {
      method: 'POST', cookie: challengeVan(o), body: { geheim, antwoord: sleutel.registreer(json(o).opties, { origin: 'https://boef.example' }) },
    }));
    assert.equal(fout.status, 400);
    assert.equal(koekje(fout, 'kg_sessie'), undefined);
    assert.ok(fout.cookies.includes(WEG));
    assert.equal(uitnodigingen.lees(geheim).userId, NIEUW, 'de uitnodiging staat nog open');
    assert.deepEqual(passkeys.vanLid(NIEUW), []);
    // Zonder challenge-cookie: geen sleutel.
    const zonder = await vraag('/app/welkom/klaar', { method: 'POST', body: { geheim, antwoord: sleutel.registreer(json(o).opties) } });
    assert.equal(zonder.status, 400);
    // Een userId van de client telt niet.
    const { klaar } = await welkom(vraag, geheim, sleutel, { body: { userId: 'U-OPPERKROKET' } });
    assert.equal(klaar.status, 200);
    assert.equal(sessies.zoekSessie(koekje(klaar, 'kg_sessie')).userId, NIEUW);
    assert.equal(passkeys.vanLid('U-OPPERKROKET').length, 0);
  });
});

test('welkom voor een buitenstaander of een lid voor wie de poort dicht is: geen sleutel, geen sessie', async () => {
  let mag = 'buitenstaander';
  const { deps, uitnodigingen, passkeys } = loginDeps({ magApp: async () => mag });
  const { geheim } = uitnodigingen.maak(NIEUW);
  await metServer(deps, async (vraag) => {
    const sleutel = maakNepPasskey({ oorsprong: BASIS });
    const a = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    assert.equal(a.status, 403);
    assert.equal(a.tekst, NIET_BESCHIKBAAR);
    assert.equal(koekje(a, 'kg_challenge'), undefined);
    mag = 'ja';
    const o = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    mag = 'dicht';
    const k = await vraag('/app/welkom/klaar', { method: 'POST', cookie: challengeVan(o), body: { geheim, antwoord: sleutel.registreer(json(o).opties) } });
    assert.equal(k.status, 403);
    assert.match(json(k).fout, /Opperkroket/);
    assert.equal(koekje(k, 'kg_sessie'), undefined);
    assert.deepEqual(passkeys.vanLid(NIEUW), []);
    assert.equal(uitnodigingen.lees(geheim).userId, NIEUW);
  });
});

test('login/klaar: het lid komt uit de bewaarde sleutel, en een challenge geldt één keer', async () => {
  const { deps, uitnodigingen } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW);
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    await welkom(vraag, geheim, sleutel);
    const opties = await vraag('/app/login/opties', { method: 'POST' });
    assert.equal(opties.status, 200);
    assert.equal(json(opties).opties.userVerification, 'required');
    assert.ok(opties.cookies.includes(`${challengeVan(opties)}; HttpOnly; Secure; SameSite=Strict; Path=/app; Max-Age=300`));
    const body = { antwoord: sleutel.teken(json(opties).opties), userId: 'U-OPPERKROKET' };
    const a = await vraag('/app/login/klaar', { method: 'POST', cookie: challengeVan(opties), body });
    assert.equal(a.status, 200);
    assert.deepEqual(json(a), { status: 'klaar' });
    assert.equal(sessies.zoekSessie(koekje(a, 'kg_sessie')).userId, NIEUW);
    assert.ok(a.cookies.includes(WEG));
    const nogEens = await vraag('/app/login/klaar', { method: 'POST', cookie: challengeVan(opties), body });
    assert.equal(nogEens.status, 401);
    assert.equal(koekje(nogEens, 'kg_sessie'), undefined);
  });
});

test('de stand komt van één plek: /app/stand en api/ik zeggen hetzelfde, ook zonder stand in de deps', async () => {
  for (const [metSlack, verwacht] of [[true, 'slack'], [false, 'app']]) {
    const { deps } = loginDeps({ stand: undefined });
    if (metSlack) deps.oauth = nepDeps().deps.oauth;
    await metServer(deps, async (vraag) => {
      assert.deepEqual(json(await vraag('/app/stand')), { stand: verwacht });
      const ik = await vraag('/app/api/ik', { cookie: `kg_sessie=${sessies.maakSessie('U1').sessie}` });
      assert.equal(ik.status, 200);
      assert.equal(json(ik).stand, verwacht, metSlack ? 'met Slack-login' : 'zonder');
    });
  }
});

test('login/klaar: een sleutel die wordt ingetrokken terwijl magApp nog loopt, geeft geen sessie', async () => {
  const h = { intrekken: false };
  const { deps, uitnodigingen, passkeys } = loginDeps({
    // Het dashboard trekt de sleutel in precies terwijl de server op magApp wacht (in stand slack: conversations.members).
    magApp: async (id) => { if (h.intrekken) h.passkeys.trekIn(id); return 'ja'; },
  });
  h.passkeys = passkeys;
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    await welkom(vraag, uitnodigingen.maak(NIEUW).geheim, sleutel);
    const voor = Object.keys(sessies.leesSleutels().sessies).length;
    h.intrekken = true;
    const a = await inloggen(vraag, sleutel);
    assert.equal(a.status, 401);
    assert.equal(json(a).fout, 'onbekend');
    assert.equal(koekje(a, 'kg_sessie'), undefined);
    assert.ok(a.cookies.includes(WEG));
    assert.equal(Object.keys(sessies.leesSleutels().sessies).length, voor, 'geen sessie erbij');
    assert.deepEqual(passkeys.vanLid(NIEUW), []);
  });
});

test('passkey/opties en /klaar houden de verlengde sessiecookie: beide Set-Cookie-waarden komen mee', async () => {
  const { deps } = loginDeps();
  await metServer(deps, async (vraag) => {
    const DAG = 24 * 3600 * 1000;
    const begin = echteNu();
    const { sessie } = sessies.maakSessie('U1');
    const verlengd = `kg_sessie=${sessie}; HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=7776000`;
    const cookie = `kg_sessie=${sessie}`;
    const op = (ms) => { Date.now = () => begin + ms; };
    // Na een dag verlengt zoekSessie de sessie; opties zet daarnaast de challenge.
    op(DAG + 60_000);
    const o = await vraag('/app/api/passkey/opties', { method: 'POST', cookie });
    assert.equal(o.status, 200);
    assert.ok(o.cookies.includes(verlengd), 'opties: de verlengde sessie');
    assert.ok(koekje(o, 'kg_challenge'), 'opties: de challenge');
    // Opties net vóór de volgende verlenging, klaar twee minuten later (de challenge geldt nog, de sessie wordt verlengd).
    op(2 * DAG);
    const o2 = await vraag('/app/api/passkey/opties', { method: 'POST', cookie });
    assert.equal(o2.cookies.length, 1, 'geen verlenging binnen de dag');
    op(2 * DAG + 120_000);
    const k = await vraag('/app/api/passkey/klaar', {
      method: 'POST', cookie: `${cookie}; ${challengeVan(o2)}`, body: { antwoord: maakNepPasskey({ oorsprong: BASIS }).registreer(json(o2).opties) },
    });
    assert.equal(k.status, 200);
    assert.ok(k.cookies.includes(verlengd), 'klaar: de verlengde sessie');
    assert.ok(k.cookies.includes(WEG), 'klaar: de challenge weg');
    assert.equal(k.cookies.length, 2);
  });
});

test('login van een buitenstaander geeft geen sessie', async () => {
  let mag = 'ja';
  const { deps, uitnodigingen } = loginDeps({ magApp: async () => mag });
  const { geheim } = uitnodigingen.maak(NIEUW);
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    await welkom(vraag, geheim, sleutel);
    const voor = Object.keys(sessies.leesSleutels().sessies).length;
    mag = 'buitenstaander'; // ook een geweerd lid: dat staat niet meer in de kanaalleden
    const a = await inloggen(vraag, sleutel);
    assert.equal(a.status, 403);
    assert.equal(a.tekst, NIET_BESCHIKBAAR);
    assert.equal(koekje(a, 'kg_sessie'), undefined);
    mag = 'dicht';
    const b = await inloggen(vraag, sleutel);
    assert.equal(b.status, 403);
    assert.match(json(b).fout, /Opperkroket/);
    assert.equal(koekje(b, 'kg_sessie'), undefined);
    mag = 'ja';
    const c = await inloggen(vraag, maakNepPasskey({ oorsprong: BASIS }));
    assert.equal(c.status, 401);
    assert.equal(koekje(c, 'kg_sessie'), undefined);
    assert.equal(Object.keys(sessies.leesSleutels().sessies).length, voor, 'geen enkele sessie erbij');
  });
});

test('een challenge geldt alleen in zijn eigen stroom: welkom, login of een sleutel erbij', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    const { klaar } = await welkom(vraag, uitnodigingen.maak(NIEUW).geheim, sleutel);
    const cookie = `kg_sessie=${koekje(klaar, 'kg_sessie')}`;
    const { geheim } = uitnodigingen.maak(NIEUW);
    const ander = maakNepPasskey({ oorsprong: BASIS });
    const w = json(await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } }));
    const wOpties = await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } });
    const lOpties = await vraag('/app/login/opties', { method: 'POST' });
    // Een welkom-challenge bij login, ondertekend over die challenge.
    const a = await vraag('/app/login/klaar', {
      method: 'POST', cookie: challengeVan(wOpties), body: { antwoord: sleutel.teken({ challenge: json(wOpties).opties.challenge, rpId: 'kroket.voorbeeld.ts.net' }) },
    });
    assert.equal(a.status, 401);
    // Een login-challenge bij welkom.
    const b = await vraag('/app/welkom/klaar', {
      method: 'POST', cookie: challengeVan(lOpties), body: { geheim, antwoord: ander.registreer({ ...w.opties, challenge: json(lOpties).opties.challenge }) },
    });
    assert.equal(b.status, 400);
    // Een erbij-challenge (ingelogd) bij welkom.
    const e = await vraag('/app/api/passkey/opties', { method: 'POST', cookie });
    const c = await vraag('/app/welkom/klaar', {
      method: 'POST', cookie: challengeVan(e), body: { geheim, antwoord: ander.registreer(json(e).opties) },
    });
    assert.equal(c.status, 400);
    assert.equal(passkeys.vanLid(NIEUW).length, 1);
    assert.equal(uitnodigingen.lees(geheim).userId, NIEUW);
  });
});

test('11e poging binnen het uur geeft 429', async () => {
  const { deps } = loginDeps();
  await metServer(deps, async (vraag) => {
    for (let i = 0; i < 6; i += 1) assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
    for (let i = 0; i < 4; i += 1) assert.equal((await vraag('/app/welkom/opties', { method: 'POST', body: { geheim: 'x' } })).status, 410);
    const elfde = await vraag('/app/login/opties', { method: 'POST' });
    assert.equal(elfde.status, 429);
    assert.equal(koekje(elfde, 'kg_challenge'), undefined);
    assert.equal((await vraag('/app/welkom/opties', { method: 'POST', body: { geheim: 'x' } })).status, 429);
    // klaar telt en remt niet: zonder geldige, eenmalige challenge komt het nergens.
    assert.equal((await vraag('/app/welkom/klaar', { method: 'POST', body: {} })).status, 400);
    assert.equal((await vraag('/app/login/klaar', { method: 'POST', body: {} })).status, 400);
    // Een ander IP heeft zijn eigen tien; IPv6 telt per /64.
    const v6 = (ip) => ({ method: 'POST', headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < 10; i += 1) assert.equal((await vraag('/app/login/opties', v6(`2001:db8:1:2::${i + 1}`))).status, 200);
    assert.equal((await vraag('/app/login/opties', v6('2001:db8:1:2:ffff::1'))).status, 429);
    assert.equal((await vraag('/app/login/opties', v6('2001:db8:1:3::1'))).status, 200);
    // Na een uur weer.
    const later = echteNu() + 3600 * 1000 + 1;
    Date.now = () => later;
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
  });
});

test('10 mislukte stromen, dan geeft de 11e opties 429', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW);
  const zonderFaceId = maakNepPasskey({ oorsprong: BASIS, uv: false });
  const onbekend = maakNepPasskey({ oorsprong: BASIS }); // nooit geregistreerd
  await metServer(deps, async (vraag) => {
    await zonderWaarschuwing(async () => {
      for (let i = 0; i < 5; i += 1) assert.equal((await welkom(vraag, geheim, zonderFaceId)).klaar.status, 400, `welkom ${i + 1}`);
    });
    for (let i = 0; i < 5; i += 1) assert.equal((await inloggen(vraag, onbekend)).status, 401, `login ${i + 1}`);
    assert.deepEqual(passkeys.vanLid(NIEUW), []);
    assert.equal(uitnodigingen.lees(geheim).userId, NIEUW, 'de uitnodiging is niet gebruikt');
    const elfde = await vraag('/app/login/opties', { method: 'POST' });
    assert.equal(elfde.status, 429);
    assert.equal(koekje(elfde, 'kg_challenge'), undefined);
    assert.equal((await vraag('/app/welkom/opties', { method: 'POST', body: { geheim } })).status, 429);
  });
});

test('klaar zonder geldige challenge telt niet als poging', async () => {
  const { deps } = loginDeps();
  await metServer(deps, async (vraag) => {
    for (let i = 0; i < 25; i += 1) {
      assert.equal((await vraag('/app/login/klaar', { method: 'POST', cookie: 'kg_challenge=nep', body: { antwoord: { id: 'x' } } })).status, 401);
    }
    for (let i = 0; i < 10; i += 1) assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 429);
  });
});

test('15 geslaagde logins van één IP binnen het uur werken allemaal', async () => {
  const { deps, uitnodigingen } = loginDeps();
  const { geheim } = uitnodigingen.maak(NIEUW);
  const sleutel = maakNepPasskey({ oorsprong: BASIS });
  await metServer(deps, async (vraag) => {
    assert.equal((await welkom(vraag, geheim, sleutel)).klaar.status, 200);
    for (let i = 0; i < 15; i += 1) {
      const klaar = await inloggen(vraag, sleutel);
      assert.equal(klaar.status, 200, `login ${i + 1}`);
      assert.equal(sessies.zoekSessie(koekje(klaar, 'kg_sessie')).userId, NIEUW);
    }
    // Het welkom en de vijftien logins telden niet: negen mislukte stromen, en de tiende loopt nog.
    for (let i = 0; i < 9; i += 1) assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
    const tiende = await vraag('/app/login/opties', { method: 'POST' });
    assert.equal(tiende.status, 200);
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 429);
    // Die lopende stroom mag nog afmaken, en geeft zijn poging dan terug.
    const klaar = await vraag('/app/login/klaar', { method: 'POST', cookie: challengeVan(tiende), body: { antwoord: sleutel.teken(json(tiende).opties) } });
    assert.equal(klaar.status, 200);
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 429);
  });
});

test('oauth-routes zijn 404 in stand app', async () => {
  const { deps } = loginDeps();
  await metServer(deps, async (vraag) => {
    assert.equal((await vraag('/app/oauth/start', { method: 'POST' })).status, 404);
    assert.equal((await vraag('/app/oauth/callback?code=c&state=s')).status, 404);
    assert.equal((await vraag('/app/oauth/status?poging=p')).status, 404);
    assert.equal((await vraag('/app/oauth/code', { method: 'POST', body: { poging: 'p', code: '123456' } })).status, 404);
    // Inloggen zonder Slack is er wel.
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 200);
  });
});

test('welkom en login: Origin-controle, geen GET, en een 404 zonder passkeys', async () => {
  const { deps } = loginDeps();
  await metServer(deps, async (vraag) => {
    for (const pad of ['/app/welkom/opties', '/app/welkom/klaar', '/app/login/opties', '/app/login/klaar']) {
      assert.equal((await vraag(pad, { method: 'POST', origin: 'https://boef.example', body: {} })).status, 403, pad);
      assert.equal((await vraag(pad, { method: 'POST', origin: null, body: {} })).status, 403, pad);
      assert.equal((await vraag(pad)).status, 404, pad);
    }
  });
  await metServer(nepDeps().deps, async (vraag) => {
    assert.equal((await vraag('/app/login/opties', { method: 'POST' })).status, 404);
  });
});

test('passkey/*, uitnodiging en ik vragen een sessie en magApp ja', async () => {
  let mag = 'ja';
  const { deps } = loginDeps({ magApp: async () => mag });
  const routes = [['/app/api/passkey/opties', {}], ['/app/api/passkey/klaar', { antwoord: {} }], ['/app/api/uitnodiging', {}], ['/app/api/ik']];
  await metServer(deps, async (vraag) => {
    for (const [pad, body] of routes) assert.equal((await vraag(pad, body ? { method: 'POST', body } : {})).status, 401, pad);
    for (const soort of ['dicht', 'buitenstaander']) {
      mag = soort;
      for (const [pad, body] of routes) {
        const cookie = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
        const a = await vraag(pad, body ? { method: 'POST', cookie, body } : { cookie });
        assert.equal(a.status, 403, `${soort} ${pad}`);
        if (soort === 'buitenstaander') assert.equal(a.tekst, NIET_BESCHIKBAAR, pad);
        assert.equal(koekje(a, 'kg_challenge'), undefined, pad);
        assert.equal(a.headers.get('cache-control'), 'private, no-store', pad);
      }
    }
  });
});

test('een ingelogd lid voegt een sleutel toe en maakt een link voor een tweede toestel', async () => {
  const { deps, uitnodigingen, passkeys } = loginDeps();
  await metServer(deps, async (vraag) => {
    const cookie = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
    const sleutel = maakNepPasskey({ oorsprong: BASIS });
    const o = await vraag('/app/api/passkey/opties', { method: 'POST', cookie, headers: IPHONE });
    assert.equal(o.status, 200);
    assert.equal(json(o).opties.user.name, 'Frikandel');
    assert.ok(o.cookies.includes(`${challengeVan(o)}; HttpOnly; Secure; SameSite=Strict; Path=/app; Max-Age=300`));
    const k = await vraag('/app/api/passkey/klaar', {
      method: 'POST', cookie: `${cookie}; ${challengeVan(o)}`, headers: IPHONE, body: { antwoord: sleutel.registreer(json(o).opties) },
    });
    assert.equal(k.status, 200);
    assert.deepEqual(json(k), { ok: true });
    assert.ok(k.cookies.includes(WEG));
    assert.deepEqual(passkeys.vanLid('U1').map((x) => [x.id, x.toestel]), [[sleutel.id, 'iPhone']]);
    // Met die sleutel inloggen.
    const l = await inloggen(vraag, sleutel);
    assert.equal(sessies.zoekSessie(koekje(l, 'kg_sessie')).userId, 'U1');
    // Een mislukte toevoeging: 400, geen sleutel erbij.
    const o2 = await vraag('/app/api/passkey/opties', { method: 'POST', cookie });
    const k2 = await zonderWaarschuwing(() => vraag('/app/api/passkey/klaar', {
      method: 'POST', cookie: `${cookie}; ${challengeVan(o2)}`, body: { antwoord: maakNepPasskey({ oorsprong: 'https://boef.example' }).registreer(json(o2).opties) },
    }));
    assert.equal(k2.status, 400);
    assert.equal(passkeys.vanLid('U1').length, 1);
    // Een link voor een tweede toestel.
    const u = await vraag('/app/api/uitnodiging', { method: 'POST', cookie });
    assert.equal(u.status, 200);
    const { link } = json(u);
    assert.match(link, /^https:\/\/kroket\.voorbeeld\.ts\.net\/app\/welkom#[A-Za-z0-9_-]{43}$/);
    assert.equal(uitnodigingen.lees(link.split('#')[1]).userId, 'U1');
  });
});

// Opent /app/api/stroom; dicht() wordt true zodra de server hem sluit.
async function openStroom(basis, cookie) {
  const res = await fetch(`${basis}/app/api/stroom`, { headers: { cookie } });
  assert.equal(res.status, 200);
  const lezer = res.body.getReader();
  let dicht = false;
  (async () => {
    try { for (;;) { const { done } = await lezer.read(); if (done) break; } } catch { /* afgebroken */ }
    dicht = true;
  })();
  return { dicht: () => dicht };
}

test('als de toegang eindigt, gaan de live stromen dicht: uitloggen, ontkoppelen, buitenstaander en sluitStromen', async () => {
  const k = kanaalDeps();
  let mag = 'ja';
  await metSpel({ ...k.over, magApp: async () => mag }, async ({ basis, vraag, server }) => {
    const sessieVan = (id) => `kg_sessie=${sessies.maakSessie(id).sessie}`;
    const a1 = sessieVan('U1');
    const a2 = sessieVan('U1');
    const b1 = sessieVan('U2');
    const s = { a1: await openStroom(basis, a1), a2: await openStroom(basis, a2), b1: await openStroom(basis, b1) };
    // Uitloggen: alleen de stroom van die sessie.
    assert.equal((await vraag('/app/api/uitloggen', { method: 'POST', cookie: a1 })).status, 200);
    await wachtTot(() => s.a1.dicht());
    assert.ok(!s.a2.dicht() && !s.b1.dicht());
    // Wat het dashboard bij "Sleutels intrekken" doet: alle stromen van dat lid.
    s.a3 = await openStroom(basis, sessieVan('U1'));
    server.sluitStromen({ userId: 'U1' });
    await wachtTot(() => s.a2.dicht() && s.a3.dicht());
    assert.ok(!s.b1.dicht());
    // Ontkoppelen (een lid met een Slack-koppeling): alle stromen van dat lid, ook van zijn andere sessies.
    const b2 = `kg_sessie=${gekoppeldeSessie('U2')}`;
    s.b2 = await openStroom(basis, b2);
    assert.equal((await vraag('/app/api/ontkoppel', { method: 'POST', cookie: b2 })).status, 200);
    await wachtTot(() => s.b1.dicht() && s.b2.dicht());
    // Een buitenstaander: bij zijn volgende vraag gaan al zijn stromen dicht.
    const c1 = sessieVan('U3');
    s.c1 = await openStroom(basis, c1);
    s.c2 = await openStroom(basis, sessieVan('U3'));
    s.d = await openStroom(basis, sessieVan('U4'));
    mag = 'buitenstaander';
    assert.equal((await vraag('/app/api/postvak', { cookie: c1 })).status, 403);
    await wachtTot(() => s.c1.dicht() && s.c2.dicht());
    assert.ok(!s.d.dicht());
    server.sluitStromen({ sessie: 'bestaat-niet' });
    server.sluitStromen({});
    assert.ok(!s.d.dicht());
  });
});

// ── Deel 5: pushmeldingen (Taak 12) ──────────────────────────────────────────

const { maakPush, STANDAARD: PUSH_STANDAARD } = require('./apppush.js');

// Een echte push met de opslag in het geheugen en een stub voor web-push (er gaat nooit iets naar een pushdienst).
function nepPush() {
  let data;
  const verstuurd = [];
  const push = maakPush({
    webpush: {
      generateVAPIDKeys: () => ({ publicKey: 'BPubliekeSleutelVanDeTest', privateKey: 'prive-van-de-test' }),
      sendNotification: async (sub, inhoud) => { verstuurd.push([sub.endpoint, JSON.parse(inhoud)]); },
    },
    lees: () => data,
    schrijf: (d) => { data = JSON.parse(JSON.stringify(d)); },
    nu: () => Date.parse('2026-12-14T09:00:00Z'),
  });
  const toestellen = (id) => (data?.abonnementen?.[id] ?? []).map((a) => a.endpoint);
  return { push, verstuurd, toestellen };
}
const PUSH_SUB = (n = 1) => ({
  endpoint: `https://web.push.apple.com/toestel-${n}`,
  keys: { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 7).toString('base64url') },
  expirationTime: null,
});

test('push: sleutel, abonneren, voorkeur en afmelden; alles private, no-store en streng nagekeken', async () => {
  const p = nepPush();
  const { deps } = nepDeps({ push: p.push });
  await metServer(deps, async (vraag) => {
    const cookie = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
    const api = async (pad, body) => {
      const a = await vraag(pad, body === undefined ? { cookie } : { method: 'POST', cookie, body });
      assert.equal(a.headers.get('cache-control'), 'private, no-store', pad);
      return { status: a.status, data: JSON.parse(a.tekst) };
    };
    assert.deepEqual(await api('/app/api/push/sleutel'), {
      status: 200, data: { sleutel: 'BPubliekeSleutelVanDeTest', voorkeuren: PUSH_STANDAARD },
    });
    assert.equal((await api('/app/api/push/abonneer', PUSH_SUB(1))).status, 200);
    assert.deepEqual(p.toestellen('U1'), [PUSH_SUB(1).endpoint]);
    for (const slecht of [
      {}, [], { ...PUSH_SUB(2), endpoint: 'https://boef.voorbeeld/x' }, { ...PUSH_SUB(2), endpoint: 'http://web.push.apple.com/x' },
      { ...PUSH_SUB(2), keys: { p256dh: 'kort', auth: 'kort' } },
    ]) assert.deepEqual(await api('/app/api/push/abonneer', slecht), { status: 400, data: { fout: 'onjuist verzoek' } });
    assert.deepEqual(p.toestellen('U1'), [PUSH_SUB(1).endpoint]);

    assert.deepEqual(await api('/app/api/push/voorkeur', { soort: 'winst', aan: false }), {
      status: 200, data: { ok: true, voorkeuren: { ...PUSH_STANDAARD, winst: false } },
    });
    for (const slecht of [{ soort: 'reclame', aan: true }, { soort: 'winst', aan: 'nee' }, {}, []]) {
      assert.equal((await api('/app/api/push/voorkeur', slecht)).status, 400);
    }
    assert.equal((await api('/app/api/push/afmelden', {})).status, 400);
    assert.equal((await api('/app/api/push/afmelden', { endpoint: 'x'.repeat(1025) })).status, 400);
    assert.deepEqual(await api('/app/api/push/afmelden', { endpoint: PUSH_SUB(1).endpoint }), { status: 200, data: { ok: true } });
    assert.deepEqual(p.toestellen('U1'), []);
    // Geen GET op een schrijfroute, geen POST op de sleutel.
    assert.equal((await vraag('/app/api/push/abonneer', { cookie })).status, 404);
    assert.equal((await vraag('/app/api/push/sleutel', { method: 'POST', cookie, body: {} })).status, 404);
    // Zonder of met een vreemde Origin: 403, en er verandert niets.
    assert.equal((await vraag('/app/api/push/abonneer', { method: 'POST', cookie, body: PUSH_SUB(3), origin: 'https://boef.voorbeeld' })).status, 403);
    assert.equal((await vraag('/app/api/push/abonneer', { method: 'POST', cookie, body: PUSH_SUB(3), origin: null })).status, 403);
    assert.deepEqual(p.toestellen('U1'), []);
    // Te vaak: 429.
    let laatste;
    for (let i = 0; i < 21; i++) laatste = await api('/app/api/push/voorkeur', { soort: 'winst', aan: true });
    assert.deepEqual(laatste, { status: 429, data: { fout: 'te_snel' } });
    assert.equal(p.verstuurd.length, 0);
  });
});

test('push: zonder sessie 401, poort dicht 403; een buitenstaander verliest al zijn toestellen, ontkoppelen ook', async () => {
  const p = nepPush();
  let mag = 'ja';
  const { deps } = nepDeps({ push: p.push, magApp: async () => mag });
  await metServer(deps, async (vraag) => {
    for (const [pad, body] of [['/app/api/push/sleutel'], ['/app/api/push/abonneer', PUSH_SUB(1)], ['/app/api/push/voorkeur', { soort: 'winst', aan: false }], ['/app/api/push/afmelden', { endpoint: 'x' }]]) {
      const a = await vraag(pad, body ? { method: 'POST', body } : {});
      assert.equal(a.status, 401, pad);
      assert.equal(a.headers.get('cache-control'), 'private, no-store');
    }
    p.push.abonneer('U2', PUSH_SUB(1));
    p.push.abonneer('U2', PUSH_SUB(2));
    p.push.abonneer('U3', PUSH_SUB(3));
    mag = 'dicht';
    const cookie2 = `kg_sessie=${sessies.maakSessie('U2').sessie}`;
    const d = await vraag('/app/api/push/abonneer', { method: 'POST', cookie: cookie2, body: PUSH_SUB(4) });
    assert.equal(d.status, 403);
    assert.match(JSON.parse(d.tekst).fout, /Opperkroket/);
    assert.equal(p.toestellen('U2').length, 2, 'een dichte poort laat de toestellen staan');
    mag = 'buitenstaander';
    const b = await vraag('/app/api/push/sleutel', { cookie: cookie2 });
    assert.equal(b.status, 403);
    assert.equal(b.tekst, NIET_BESCHIKBAAR);
    assert.deepEqual(p.toestellen('U2'), []);
    assert.equal(p.toestellen('U3').length, 1);
    // Ontkoppelen sluit alle sessies van het lid, dus ook al zijn toestellen.
    mag = 'ja';
    const cookie3 = `kg_sessie=${sessies.maakSessie('U3').sessie}`;
    assert.equal((await vraag('/app/api/ontkoppel', { method: 'POST', cookie: cookie3 })).status, 200);
    assert.deepEqual(p.toestellen('U3'), []);
  });
});

test('push: een tik in de app (knop, venster, commando, eigen bericht of reactie) telt; Home, postvak en gelezen niet', async () => {
  const k = kanaalDeps();
  const tikken = [];
  const extra = (app) => {
    app.command('/kroketgod', async ({ ack, respond }) => { await ack(); await respond({ text: 'Gehoord' }); });
  };
  await metSpel({ ...k.over, extra, tik: (id) => tikken.push(id) }, async ({ api }) => {
    await api('/app/api/home');
    await api('/app/api/postvak');
    const bord = zetBericht(k.opslag);
    assert.equal((await api('/app/api/kanaal/gelezen', { ts: bord })).status, 200);
    assert.deepEqual(tikken, []);
    const schermId = await openVenster(api);
    assert.deepEqual(tikken, ['U1']);
    await api('/app/api/venster', { schermId, state: {} });
    await api('/app/api/kanaal/commando', { tekst: 'punten' });
    await api('/app/api/kanaal/bericht', { tekst: 'Ik val aan' });
    await api('/app/api/kanaal/reactie', { ts: bord, naam: 'fire', aan: true });
    assert.deepEqual(tikken, ['U1', 'U1', 'U1', 'U1', 'U1']);
  });
});

// ── Cache-Control op elk antwoord (spec §13, Taak 14) ─────────────────────────
// Achter de Cloudflare Tunnel kan een antwoord zonder Cache-Control aan de rand blijven staan, en dan ziet de volgende
// bezoeker het ook. Een tabel van routes per klasse; de header moet exact kloppen, ook bij een fout.

// Een ruw verzoek over een eigen socket; geeft de statusregel en de koppen (kleine letters) van het antwoord.
function ruwVerzoek(port, tekst) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', () => s.end(tekst));
    let data = '';
    s.setEncoding('latin1');
    s.on('data', (d) => { data += d; });
    s.on('error', (err) => (err.code === 'ECONNRESET' && data ? undefined : reject(err)));
    s.on('close', () => {
      const [kop] = data.split('\r\n\r\n');
      const [status, ...regels] = kop.split('\r\n');
      resolve({ status, koppen: Object.fromEntries(regels.map((r) => [r.slice(0, r.indexOf(':')).toLowerCase(), r.slice(r.indexOf(':') + 1).trim()])) });
    });
  });
}

test('Cache-Control: elke routeklasse exact, ook 401, 404, de stroom, push en Nodes eigen 400 en 431', async () => {
  const k = kanaalDeps();
  k.emojiKluis.zet('kroketje', PNG);
  k.opslag.bewaarAvatar('U2', JPEG);
  const { id } = k.opslag.bewaarBestand({ buf: PNG, naam: 'kroket.png', mime: 'image/png' });
  const { deps } = spelDeps({ ...k.over, push: nepPush().push });
  const PRIVE = 'private, no-store';
  await metServer(deps, async (vraag, { basis, server }) => {
    const cookie = `kg_sessie=${sessies.maakSessie('U1').sessie}`;
    const tabel = [
      // de schil
      ['/app/', 200, SCHIL_CACHE], ['/app/index.html', 200, SCHIL_CACHE], ['/app/welkom', 200, SCHIL_CACHE],
      ['/app/sw.js', 200, SCHIL_CACHE], ['/app/manifest.webmanifest', 200, SCHIL_CACHE],
      // openbaar en vast
      ['/app/fonts/DMSerifDisplay-Italic.ttf', 200, VAST_CACHE], ['/app/icoon-180.png', 200, VAST_CACHE], ['/app/emoji/kroketje', 200, VAST_CACHE],
      ['/app/icoon-apple-180.png', 200, VAST_CACHE], ['/app/icoon-maskable-512.png', 200, VAST_CACHE],
      ['/app/opstart/1179x2556.png', 200, VAST_CACHE], ['/app/opstart/1179x2556-licht.png', 404, PRIVE],
      // privé: van een lid of achter de sessie
      ['/app/api/kanaal/berichten', 200, PRIVE, cookie], [`/app/api/bestand/${id}`, 200, PRIVE, cookie], ['/app/api/avatar/U2', 200, PRIVE, cookie],
      ['/app/api/postvak', 200, PRIVE, cookie], ['/app/api/push/sleutel', 200, PRIVE, cookie], ['/app/api/home', 200, PRIVE, cookie],
      ['/app/stand', 200, PRIVE],
      // fouten: nooit openbaar, ook niet op een pad van een openbaar bestand
      ['/app/api/postvak', 401, PRIVE], ['/app/api/kanaal/berichten', 401, PRIVE], ['/app/api/bestaat-niet', 404, PRIVE, cookie],
      ['/app/bestaat-niet', 404, PRIVE], ['/app/emoji/bestaat_niet', 404, PRIVE], ['/app/opstart/1x1.png', 404, PRIVE],
      ['/app/opstart/1179x2556-donker.png', 404, PRIVE], ['/app/opstart/1x1-licht.png', 404, PRIVE],
      [`/app/api/bestand/${id}`, 401, PRIVE], ['/', 302, PRIVE],
    ];
    for (const [pad, status, cache, c] of tabel) {
      const a = await vraag(pad, { cookie: c });
      assert.equal(a.status, status, pad);
      assert.equal(a.headers.get('cache-control'), cache, `${pad} (${status})`);
    }
    for (const [pad, body, status] of [['/app/oauth/start', {}, 403], ['/app/api/kanaal/bericht', 'x'.repeat(64 * 1024 + 1), 413]]) {
      const a = await vraag(pad, { method: 'POST', cookie, body, origin: status === 403 ? 'https://boef.voorbeeld' : undefined });
      assert.deepEqual([a.status, a.headers.get('cache-control')], [status, PRIVE], pad);
    }
    // De live stroom (SSE).
    const stroom = await fetch(`${basis}/app/api/stroom`, { headers: { cookie } });
    assert.equal(stroom.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(stroom.headers.get('cache-control'), PRIVE);
    await stroom.body.cancel();
    // Wat Node zelf afwijst, voordat er een route is: een te grote kop (431) en een kapot verzoek (400).
    const { port } = server.address();
    const groot = await ruwVerzoek(port, `GET /app/ HTTP/1.1\r\nHost: x\r\nX-Groot: ${'k'.repeat(20 * 1024)}\r\n\r\n`);
    assert.match(groot.status, /^HTTP\/1\.1 431 /);
    assert.equal(groot.koppen['cache-control'], PRIVE);
    const kapot = await ruwVerzoek(port, 'DIT IS GEEN HTTP\r\n\r\n');
    assert.match(kapot.status, /^HTTP\/1\.1 400 /);
    assert.equal(kapot.koppen['cache-control'], PRIVE);
    assert.equal((await vraag('/app/')).status, 200, 'de server luistert nog');
  }, ECHTE_APP);
});

// ── Kroketpunt: koppelen vanuit de pagina in MetaMask (app/krok.html), zonder sessie: de code en de handtekening
// bewijzen wie het is (lib/muntkoppelcode.js, index.js muntKoppelViaMetaMask) ──
test('POST /app/munt/koppel: zonder sessie, met herkomst, alleen code, adres en handtekening naar deps.muntKoppel', async () => {
  const gekregen = [];
  const { deps } = nepDeps({ muntKoppel: async (v) => { gekregen.push(v); return { ok: true, tekst: 'Gekoppeld.', geheim: 'nooit' }; } });
  await metServer(deps, async (vraag) => {
    const body = { code: '1.a.' + 'x'.repeat(32), adres: '0x' + 'ab'.repeat(20), handtekening: '0x12', extra: 'weg' };
    const a = await vraag('/app/munt/koppel', { method: 'POST', body });
    assert.equal(a.status, 200);
    assert.deepEqual(json(a), { ok: true, tekst: 'Gekoppeld.' });
    assert.deepEqual(gekregen, [{ code: body.code, adres: body.adres, handtekening: body.handtekening }]);
    assert.equal(a.headers.get('cache-control'), 'private, no-store');
    assert.equal((await vraag('/app/munt/koppel', { method: 'POST', body, origin: 'https://boef.example' })).status, 403, 'andere herkomst');
    assert.equal((await vraag('/app/munt/koppel', { method: 'POST', body: '[1]' })).status, 400, 'geen object');
    assert.equal((await vraag('/app/munt/koppel')).status, 404, 'GET');
    assert.equal(gekregen.length, 1);
  });
});

test('POST /app/munt/koppel: hoogstens 10 per minuut per IP', async () => {
  let n = 0;
  const { deps } = nepDeps({ muntKoppel: async () => { n += 1; return { ok: false, tekst: 'Nee.' }; } });
  await metServer(deps, async (vraag) => {
    const body = { code: 'x', adres: 'y', handtekening: 'z' };
    const statussen = [];
    for (let i = 0; i < 12; i += 1) statussen.push((await vraag('/app/munt/koppel', { method: 'POST', body })).status);
    assert.deepEqual(statussen, [...Array(10).fill(200), 429, 429]);
    assert.equal(n, 10);
  });
});

test('POST /app/munt/koppel bestaat niet zonder deps.muntKoppel', async () => {
  await metServer(nepDeps().deps, async (vraag) => {
    assert.equal((await vraag('/app/munt/koppel', { method: 'POST', body: { code: 'x' } })).status, 404);
  });
});
