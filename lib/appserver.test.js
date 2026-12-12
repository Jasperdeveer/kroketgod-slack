// Tests voor de app-server van de iPhone-app (deel 1: bestanden en inloggen; deel 2: Home, knoppen,
// vensters en postvak). Run: `npm test`.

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
const postvak = require('./apppostvak.js');
const { maakRegister } = require('./appregister.js');
const { maakSchermen } = require('./appschermen.js');
const { startAppServer } = require('./appserver.js');

const APP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'appserver-app-'));
const INDEX = '<!doctype html><title>Kroketgod</title>';
fs.writeFileSync(path.join(APP_DIR, 'index.html'), INDEX);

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
  // Op 127.0.0.1 binden: met poort 0 op alle adressen kon macOS een poort geven waar een andere app al
  // op 127.0.0.1 luisterde, en dan kwam de fetch daar uit.
  const server = startAppServer({ poort: 0, host: '127.0.0.1', basisUrl: BASIS, deps, appDir: APP_DIR });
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

test('na één wissel (gelukt of mislukt) gaat dezelfde poging nooit nog eens naar Slack', async () => {
  let gewisseld = 0;
  let houdVast = false; // de eerstvolgende wissel wacht op laatGaan
  let laatGaan;
  const poort = new Promise((r) => { laatGaan = r; });
  const { deps, ingetrokken } = nepDeps({ oauth: { wissel: async () => {
    gewisseld += 1;
    if (houdVast) { houdVast = false; await poort; }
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
    while (gewisseld < 2) await new Promise((r) => { setTimeout(r, 5); });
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
      const { poging: p } = json(await vraag('/app/oauth/start', { method: 'POST' }));
      assert.equal((await vraag(`/app/oauth/callback?code=c&state=${p}`)).status, 200, goed);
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
  const app = { action() {}, view() {} };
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
  await metServer(spel.deps, async (vraag) => {
    const cookie = `kg_sessie=${await login(vraag)}`;
    const api = async (pad, body) => {
      const a = await vraag(pad, body === undefined ? { cookie } : { method: 'POST', cookie, body });
      let data = a.tekst;
      try { data = JSON.parse(a.tekst); } catch { /* platte tekst */ }
      return { status: a.status, data };
    };
    await fn({ ...spel, api, vraag });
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
  const naarHome = [];
  await metSpel({ extra, slackRij: (fn) => fn(), homeNaarSlack: (u) => naarHome.push(u) }, async ({ api, slack }) => {
    const rust = () => new Promise((r) => setTimeout(r, 10));
    await api('/app/api/home');
    await rust();
    assert.deepEqual([slack.calls, naarHome], [[], []]);
    assert.equal((await api('/app/api/actie', tik('melding'))).status, 200);
    await rust();
    assert.deepEqual(slack.calls.map(([m, a]) => [m, a.user]), [['chat.postEphemeral', 'U1']]);
    assert.deepEqual(naarHome, ['U1'], 'twee publicaties, één Home naar Slack');
    const schermId = await openVenster(api);
    assert.equal((await api('/app/api/venster', { schermId, state: {} })).status, 200);
    await rust();
    assert.deepEqual(naarHome, ['U1', 'U1']);
    assert.equal((await api('/app/api/actie', tik('traag'))).status, 504);
    open();
    await rust();
    assert.deepEqual(naarHome, ['U1', 'U1', 'U1'], 'ook na de 504');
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
    assert.deepEqual(r.data, {
      effecten: [{ soort: 'home', view: HOME, schermId: 'home' }],
      ctx: { namen: { U1: 'Bitterbal' }, emoji: { kroket: 'https://emoji.voorbeeld/kroket.png' } },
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
    assert.deepEqual(r.data.ctx.emoji, {});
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

const SPELROUTES = [['/app/api/home'], ['/app/api/postvak'], ['/app/api/actie', tik('open_venster')], ['/app/api/venster', { schermId: 'V-app-1', state: {} }], ['/app/api/venster/dicht', { schermId: 'V-app-1' }]];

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
