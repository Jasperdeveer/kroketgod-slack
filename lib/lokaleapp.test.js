// Tests voor LokaleApp: de Bolt-vervanger in stand 'app' (geen Slack, wel dezelfde registratie-API). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LokaleApp } = require('./lokaleapp.js');

const BOT = 'UKROKETGOD';
const nepClient = () => {
  const posts = [];
  return { posts, chat: { postMessage: async (args) => { posts.push(args); return { ok: true, ts: '1765000000.000001' }; } } };
};
// Stil: de standaardafhandeling van fouten logt, en dat hoort niet in de testuitvoer.
const stilApp = (opties = {}) => new LokaleApp({ client: nepClient(), botUserId: () => BOT, ...opties });

test('customRoutes: exact pad en methode, anders 404', async () => {
  const route = (naam) => (req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(`${naam} ${req.method}`); };
  const app = stilApp({
    port: 0,
    host: '127.0.0.1',
    customRoutes: [
      { path: '/health', method: ['GET'], handler: route('health') },
      { path: '/api/x', method: 'post', handler: route('x') },
      { path: '/health', method: ['POST'], handler: route('health-post') },
      { path: '/kapot', method: ['GET'], handler: async () => { throw new Error('kapotte route'); } },
    ],
  });
  const fouten = [];
  const echteError = console.error;
  console.error = (...a) => fouten.push(a.join(' '));
  const server = await app.start();
  try {
    const basis = `http://127.0.0.1:${server.address().port}`;
    const vraag = async (pad, method = 'GET') => {
      const r = await fetch(basis + pad, { method });
      return [r.status, await r.text()];
    };
    assert.deepEqual(await vraag('/health'), [200, 'health GET']);
    assert.deepEqual(await vraag('/health?x=1'), [200, 'health GET']); // de query telt niet
    assert.deepEqual(await vraag('/health', 'POST'), [200, 'health-post POST']);
    assert.deepEqual(await vraag('/api/x', 'POST'), [200, 'x POST']);
    assert.equal((await vraag('/api/x'))[0], 404); // goede pad, verkeerde methode
    assert.equal((await vraag('/health/'))[0], 404); // niet exact
    assert.equal((await vraag('/HEALTH'))[0], 404);
    assert.equal((await vraag('/onbekend'))[0], 404);
    // Een route die gooit, geeft 500 en het proces loopt door.
    assert.equal((await vraag('/kapot'))[0], 500);
    assert.deepEqual(await vraag('/health'), [200, 'health GET']);
    assert.ok(fouten.some((f) => f.includes('kapotte route')));
  } finally {
    console.error = echteError;
    await app.stop();
  }
  assert.equal(server.listening, false);
});

test('een kapot verzoekdoel geeft 400 en de server blijft draaien', async () => {
  const app = stilApp({
    port: 0,
    host: '127.0.0.1',
    customRoutes: [{ path: '/health', method: 'GET', handler: (req, res) => { res.writeHead(200); res.end('ok'); } }],
  });
  const server = await app.start();
  const poort = server.address().port;
  // Rechtstreeks over een socket: fetch stuurt zo'n doel nooit. `//[` is geen geldige URL.
  const rauw = (doel) => new Promise((resolve, reject) => {
    const s = require('node:net').connect(poort, '127.0.0.1', () => s.write(`GET ${doel} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let data = '';
    s.setTimeout(2000, () => { s.destroy(); reject(new Error(`geen antwoord op ${doel}`)); });
    s.on('data', (d) => { data += d; });
    s.on('close', () => resolve(data));
    s.on('error', reject);
  });
  let uncaught = null;
  const vang = (e) => { uncaught = e; };
  process.on('uncaughtException', vang);
  try {
    assert.match(await rauw('//['), /^HTTP\/1\.1 400 /);
    assert.equal(uncaught, null);
    assert.match(await rauw('/health'), /^HTTP\/1\.1 200 [\s\S]*\r\nok\r\n/); // chunked: '2\r\nok\r\n0\r\n\r\n'
    const r = await fetch(`http://127.0.0.1:${poort}/health`);
    assert.equal(r.status, 200);
  } finally {
    process.off('uncaughtException', vang);
    await app.stop();
  }
});

test('gebeurtenis draait alle ketens; een fout in de ene stopt de andere niet en gaat naar error', async () => {
  const client = nepClient();
  const app = new LokaleApp({ client, botUserId: () => BOT });
  const volgorde = [];
  const gezien = [];
  const fouten = [];
  app.use(async ({ event, next }) => { volgorde.push(`use:${event.type}`); await next(); });
  app.event('reaction_added', async (args) => { volgorde.push('eerste'); gezien.push(args); throw new Error('eerste faalt'); });
  app.event('reaction_added', async ({ next }) => { volgorde.push('mw'); await next(); }, async (args) => {
    volgorde.push('tweede');
    gezien.push(args);
    await args.ack();
    await args.say('Gezegend');
  });
  app.event(/^reaction_/, async () => { volgorde.push('regex'); });
  app.event('message', async () => { volgorde.push('verkeerd'); });
  app.error(async ({ error, body, context }) => { fouten.push({ error, body, context }); });

  const event = { type: 'reaction_added', user: 'UB', reaction: 'lekker_kroketje', item: { type: 'message', channel: 'CKANAAL', ts: '1765000000.000100' }, item_user: BOT, event_ts: '1765000001.000000' };
  await app.gebeurtenis('reaction_added', event);

  assert.equal(volgorde[0], 'use:reaction_added'); // de globale middleware eerst, één keer
  assert.equal(volgorde.filter((v) => v.startsWith('use')).length, 1);
  assert.deepEqual(volgorde.slice(1).sort(), ['eerste', 'mw', 'regex', 'tweede']);
  assert.ok(volgorde.indexOf('eerste') < volgorde.indexOf('mw'), 'ketens starten in volgorde van registratie');
  assert.ok(!volgorde.includes('verkeerd'));

  assert.equal(fouten.length, 1);
  assert.match(fouten[0].error.message, /eerste faalt/);
  assert.equal(fouten[0].body.event, event);
  assert.equal(fouten[0].context.botUserId, BOT);

  const args = gezien[1];
  assert.equal(args.event, event);
  assert.equal(args.payload, event);
  assert.deepEqual(args.body, { type: 'event_callback', event });
  assert.equal(args.client, client);
  assert.equal(args.context.botUserId, BOT);
  assert.equal(args.logger, console);
  assert.deepEqual(client.posts, [{ channel: 'CKANAAL', text: 'Gezegend' }]);
});

test('gebeurtenis: middleware zonder next() houdt alle ketens tegen; zonder error-handler wordt de fout gelogd', async () => {
  const app = stilApp();
  const volgorde = [];
  app.use(async ({ event, next }) => { if (event.text !== 'stil') await next(); });
  app.event('message', async () => { volgorde.push('bericht'); });
  await app.gebeurtenis('message', { type: 'message', user: 'UA', text: 'stil', channel: 'CKANAAL' });
  assert.deepEqual(volgorde, []);

  app.event('message', async () => { throw new Error('niemand vangt mij'); });
  const gelogd = [];
  const echteError = console.error;
  console.error = (...a) => gelogd.push(a.map((x) => x?.message || x).join(' '));
  try { await app.gebeurtenis('message', { type: 'message', user: 'UA', text: 'hallo', channel: 'CKANAAL' }); }
  finally { console.error = echteError; }
  assert.deepEqual(volgorde, ['bericht']);
  assert.ok(gelogd.some((r) => r.includes('niemand vangt mij')));
});

test('gebeurtenis van de bot zelf wordt overgeslagen', async () => {
  const app = stilApp();
  const volgorde = [];
  app.use(async ({ next }) => { volgorde.push('use'); await next(); });
  app.event('message', async ({ event }) => { volgorde.push(`bericht:${event.user}`); });
  app.event('member_joined_channel', async ({ event }) => { volgorde.push(`erbij:${event.user}`); });
  await app.gebeurtenis('message', { type: 'message', user: BOT, text: 'mijn eigen woord', channel: 'CKANAAL' });
  assert.deepEqual(volgorde, []);
  await app.gebeurtenis('message', { type: 'message', user: 'UA', text: 'hallo', channel: 'CKANAAL' });
  assert.deepEqual(volgorde, ['use', 'bericht:UA']);
  // Zoals Bolt's ignoreSelf: de bot die zelf een kanaal in- of uitgaat, telt wel.
  await app.gebeurtenis('member_joined_channel', { type: 'member_joined_channel', user: BOT, channel: 'CKANAAL' });
  assert.deepEqual(volgorde, ['use', 'bericht:UA', 'use', `erbij:${BOT}`]);
});

test('message(patroon) luistert alleen naar berichten waar het patroon in staat', async () => {
  const app = stilApp();
  const gehoord = [];
  app.message('kroket', async ({ event }) => { gehoord.push(`tekst:${event.text}`); });
  app.message(/^bami/i, async ({ event }) => { gehoord.push(`regex:${event.text}`); });
  app.message(async ({ event }) => { gehoord.push(`alles:${event.text}`); });
  await app.gebeurtenis('message', { type: 'message', user: 'UA', text: 'een kroketje graag', channel: 'CKANAAL' });
  await app.gebeurtenis('message', { type: 'message', user: 'UA', text: 'Bamischijf!', channel: 'CKANAAL' });
  assert.deepEqual(gehoord.sort(), ['alles:Bamischijf!', 'alles:een kroketje graag', 'regex:Bamischijf!', 'tekst:een kroketje graag']);
});

test('dezelfde registratiemethodes als Bolt, en client', () => {
  const client = nepClient();
  const app = new LokaleApp({ client, botUserId: () => BOT });
  assert.equal(app.client, client);
  for (const m of ['action', 'view', 'command', 'event', 'shortcut', 'options', 'message', 'use', 'error', 'start', 'stop', 'gebeurtenis']) {
    assert.equal(typeof app[m], 'function', m);
  }
  // Registreren geeft geen fout, ook niet voor wat in stand 'app' nooit binnenkomt.
  app.action('x', () => {});
  app.view('v', () => {});
  app.command('/kroketgod', () => {});
  app.shortcut('s', () => {});
  app.options('o', () => {});
});
