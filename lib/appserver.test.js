// Tests voor de app-server van de iPhone-app (deel 1: bestanden en inloggen). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');

const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'appserver-'));
process.env.KROKET_STATE_DIR = STATE;
const sessies = require('./appsessies.js');
const { startAppServer } = require('./appserver.js');

const APP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'appserver-app-'));
const INDEX = '<!doctype html><title>Kroketgod</title>';
fs.writeFileSync(path.join(APP_DIR, 'index.html'), INDEX);

const BASIS = 'https://kroket.voorbeeld.ts.net';
const TOKEN = 'xoxp-GEHEIM';
const TEAM = 'T-KROKET';
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';

const echteNu = Date.now;
test.afterEach(() => { Date.now = echteNu; fs.rmSync(path.join(STATE, 'appsleutels.json'), { force: true }); });

// Nep-deps; `ingetrokken` en `vergeten` houden bij wat de server deed.
function nepDeps(over = {}) {
  const ingetrokken = [];
  const vergeten = [];
  const deps = {
    sessies,
    schermen: { vergeet: (s) => vergeten.push(s) },
    magApp: async () => 'ja',
    teamId: TEAM,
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

// Start een server op een vrije poort, draait fn(vraag, rauw) en sluit hem altijd weer.
async function metServer(deps, fn) {
  const server = startAppServer({ poort: 0, basisUrl: BASIS, deps, appDir: APP_DIR });
  await once(server, 'listening');
  const { port } = server.address();
  const basis = `http://127.0.0.1:${port}`;
  const antwoorden = [];
  async function vraag(pad, { method = 'GET', body, cookie, origin = method === 'POST' ? BASIS : undefined, headers = {} } = {}) {
    const res = await fetch(basis + pad, {
      method,
      headers: { ...(origin && { origin }), ...(cookie && { cookie }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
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
  try { return await fn(vraag, { rauw, antwoorden }); }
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
    for (const pad of ['/app/../index.js', '/app/%2e%2e/index.js', '/app/lib/x', '/app//index.html', '/app/appserver.js', '/dashboard', '/health', '/']) {
      assert.equal(await rauw(pad), 404, pad);
    }
    // op de whitelist maar (nog) niet aanwezig: 404, geen crash
    assert.equal((await vraag('/app/app.js')).status, 404);
    assert.equal((await vraag('/app/')).status, 200);
  });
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
    // Tailscale zet het echte adres achteraan; wat ervoor staat, verzint de client zelf.
    const start = (ip, links) => vraag('/app/oauth/start', { method: 'POST', headers: { 'x-forwarded-for': `${links}, ${ip}` } });
    for (let i = 0; i < 20; i++) assert.equal((await start('203.0.113.9', `10.0.0.${i}`)).status, 200);
    assert.equal((await start('203.0.113.9', '10.0.0.99')).status, 429);
    assert.equal((await start('198.51.100.1', '10.0.0.1')).status, 200);
    const later = echteNu() + 61 * 60 * 1000;
    Date.now = () => later;
    assert.equal((await start('203.0.113.9', '10.0.0.1')).status, 200);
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
