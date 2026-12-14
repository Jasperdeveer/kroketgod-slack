// Tests voor de service worker van De Tempel (app/sw.js), in een vm met een nep-`self`, nep-caches en een nep-fetch.
// Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BRON = fs.readFileSync(path.join(__dirname, '..', 'app', 'sw.js'), 'utf8');
const OORSPRONG = 'https://kroket.voorbeeld';
const SCOPE = `${OORSPRONG}/app/`;
const TS = '1765400000.000100';

// (Objecten uit de vm hebben een ander Object-prototype: vergelijk een kopie.)
// Laadt sw.js zoals een browser: zonder `module`, met self, caches, fetch en timers uit de proef.
function laad({ fetch: nepFetch } = {}) {
  const luisteraars = {};
  const opslag = new Map(); // cachenaam → Map(sleutel → Response)
  const timers = [];
  const meldingen = [];
  const ramen = [];
  const geopend = [];
  const cacheVan = (naam) => {
    if (!opslag.has(naam)) opslag.set(naam, new Map());
    const m = opslag.get(naam);
    return {
      match: async (k) => m.get(k)?.clone(),
      put: async (k, res) => { m.set(k, res); },
      addAll: async () => {},
    };
  };
  const self = {
    registration: { scope: SCOPE, showNotification: async (titel, opties) => { meldingen.push({ titel, opties }); } },
    location: { origin: OORSPRONG },
    addEventListener: (soort, fn) => { luisteraars[soort] = fn; },
    skipWaiting: async () => {},
    clients: {
      claim: async () => {},
      matchAll: async () => ramen,
      openWindow: async (url) => { geopend.push(url); },
    },
  };
  const context = vm.createContext({
    self, URL, Response, Promise, console,
    caches: { open: async (naam) => cacheVan(naam), keys: async () => [...opslag.keys()], delete: async (k) => opslag.delete(k) },
    fetch: (...a) => nepFetch(...a),
    setTimeout: (fn, ms, ...a) => { timers.push({ fn: () => fn(...a), ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = () => {}; },
  });
  vm.runInContext(BRON, context, { filename: 'sw.js' });
  const versie = [...BRON.matchAll(/const VERSIE = '([^']+)'/g)][0][1];
  return { luisteraars, opslag, timers, meldingen, ramen, geopend, cache: () => cacheVan(versie), versie };
}

// Stuurt een fetch-gebeurtenis en kijkt of respondWith en waitUntil meteen (synchroon) werden aangeroepen.
function haal(sw, pad, mode = 'cors') {
  const ev = {
    request: { method: 'GET', url: `${OORSPRONG}${pad}`, mode },
    antwoord: null, wachten: [],
    respondWith(p) { this.antwoord = p; },
    waitUntil(p) { this.wachten.push(p); },
  };
  sw.luisteraars.fetch(ev);
  return ev;
}
const rust = () => new Promise((r) => { setImmediate(r); });

test('sw: verhoog VERSIE bij elke wijziging aan de schil staat bovenaan, en meldingen.js hoort bij de schil', () => {
  assert.match(BRON.split('\n').slice(0, 12).join('\n'), /verhoog VERSIE bij elke wijziging/i);
  const { SCHIL } = require('../app/sw.js');
  assert.ok(SCHIL.includes('meldingen.js'));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8'), /<script src="meldingen\.js" defer><\/script>/);
});

test('sw: de bloklaag hoort bij de schil en laadt na blokken.js; VERSIE is tempel-schil-9 of hoger', () => {
  const { SCHIL } = require('../app/sw.js');
  assert.ok(SCHIL.includes('tempellaag.js'));
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  const blokken = html.indexOf('<script src="blokken.js" defer></script>');
  const laag = html.indexOf('<script src="tempellaag.js" defer></script>');
  assert.ok(blokken > 0 && laag > blokken, 'tempellaag.js na blokken.js');
  assert.ok(Number(/VERSIE = 'tempel-schil-(\d+)'/.exec(BRON)[1]) >= 9);
});

test('sw: netwerk eerst; het verse antwoord gaat ook in de cache, en waitUntil komt meteen in de fetch-handler', async () => {
  const sw = laad({ fetch: async (k, o) => { assert.deepEqual({ ...o }, { cache: 'no-cache' }); return new Response(`vers ${k}`); } });
  const ev = haal(sw, '/app/app.js');
  assert.ok(ev.antwoord, 'respondWith synchroon');
  assert.equal(ev.wachten.length, 1, 'waitUntil synchroon');
  assert.equal(await (await ev.antwoord).text(), 'vers app.js');
  await Promise.all(ev.wachten);
  assert.equal(await (await sw.cache().match('app.js')).text(), 'vers app.js');
  // Een navigatie naar /app/ of /app/welkom is de schil (index.html).
  const nav = haal(sw, '/app/welkom', 'navigate');
  assert.equal(await (await nav.antwoord).text(), 'vers index.html');
  // De API, een lid, of iets van buiten de schil: de worker bemoeit zich er niet mee.
  for (const p of ['/app/api/home', '/app/api/push/sleutel', '/app/emoji/kroket']) {
    const e = haal(sw, p);
    assert.equal(e.antwoord, null, p);
    assert.equal(e.wachten.length, 0, p);
  }
});

test('sw: zonder netwerk, bij een serverfout of na 3 seconden de bewaarde schil', async () => {
  let gedrag = 'goed';
  let laat;
  const sw = laad({
    fetch: async (k) => {
      if (gedrag === 'goed') return new Response(`vers ${k}`);
      if (gedrag === 'fout') throw new TypeError('Failed to fetch');
      if (gedrag === '503') return new Response('even niet', { status: 503 });
      return new Promise((r) => { laat = () => r(new Response(`laat ${k}`)); });
    },
  });
  await Promise.all(haal(sw, '/app/kanaal.js').wachten);
  gedrag = 'fout';
  let ev = haal(sw, '/app/kanaal.js');
  assert.equal(await (await ev.antwoord).text(), 'vers kanaal.js');
  await Promise.all(ev.wachten);
  gedrag = '503';
  ev = haal(sw, '/app/kanaal.js');
  assert.equal(await (await ev.antwoord).text(), 'vers kanaal.js');
  await Promise.all(ev.wachten);
  assert.equal(await (await sw.cache().match('kanaal.js')).text(), 'vers kanaal.js', 'een 503 komt niet in de cache');
  // Traag netwerk: na WACHT_MS (3 s) de bewaarde; komt het verse later toch, dan staat het klaar voor de volgende keer.
  gedrag = 'traag';
  ev = haal(sw, '/app/kanaal.js');
  await rust();
  const wekker = sw.timers.at(-1);
  assert.equal(wekker.ms, 3000);
  wekker.fn();
  assert.equal(await (await ev.antwoord).text(), 'vers kanaal.js');
  laat();
  await Promise.all(ev.wachten);
  assert.equal(await (await sw.cache().match('kanaal.js')).text(), 'laat kanaal.js');
  // Niets bewaard en traag: dan toch wachten op het netwerk.
  ev = haal(sw, '/app/aanmelden.js');
  await rust();
  sw.timers.at(-1).fn();
  await rust();
  laat();
  assert.equal(await (await ev.antwoord).text(), 'laat aanmelden.js');
});

test('sw: een push toont de melding met het icoon; vreemde inhoud wordt de neutrale melding naar Vandaag', async () => {
  const sw = laad({ fetch: async () => new Response('') });
  const push = (data) => {
    const ev = { data, wachten: [], waitUntil(p) { this.wachten.push(p); } };
    sw.luisteraars.push(ev);
    assert.equal(ev.wachten.length, 1);
    return Promise.all(ev.wachten);
  };
  await push({ json: () => ({ titel: 'De Kroket God', tekst: 'U ontving uw zakgeld: 5 punten', soort: 'winst', scherm: 'heiligdom' }) });
  await push({ json: () => ({ titel: 'De Kroket God', tekst: 'De Kroket God heeft iets voor u', soort: 'persoonlijk', scherm: 'kanaal', ts: TS }) });
  await push({ json: () => ({ scherm: 'javascript:alert(1)', ts: '<b>', soort: 'reclame', tekst: 7 }) });
  await push({ json: () => { throw new SyntaxError('geen json'); } });
  await push(null);
  const icoon = `${SCOPE}icoon-180.png`;
  assert.deepEqual(JSON.parse(JSON.stringify(sw.meldingen)), [
    { titel: 'De Kroket God', opties: { body: 'U ontving uw zakgeld: 5 punten', icon: icoon, data: { scherm: 'vandaag', ts: null } } },
    { titel: 'De Kroket God', opties: { body: 'De Kroket God heeft iets voor u', icon: icoon, tag: 'persoonlijk', renotify: true, data: { scherm: 'kanaal', ts: TS } } },
    ...Array.from({ length: 3 }, () => (
      { titel: 'De Kroket God', opties: { body: 'De Kroket God heeft iets voor u', icon: icoon, tag: 'persoonlijk', renotify: true, data: { scherm: 'vandaag', ts: null } } })),
  ]);
});

test('sw: een tik op de melding haalt de open Tempel naar voren met het scherm, of opent hem op dat scherm', async () => {
  const sw = laad({ fetch: async () => new Response('') });
  const tik = (data) => {
    let dicht = false;
    const ev = { notification: { data, close: () => { dicht = true; } }, wachten: [], waitUntil(p) { this.wachten.push(p); } };
    sw.luisteraars.notificationclick(ev);
    assert.ok(dicht);
    assert.equal(ev.wachten.length, 1);
    return Promise.all(ev.wachten);
  };
  await tik({ scherm: 'kanaal', ts: TS });
  await tik({ scherm: 'postvak', ts: null });
  await tik({ scherm: 'elders' });
  assert.deepEqual(sw.geopend, [`/app/#kanaal/${TS}`, '/app/#postvak', '/app/#vandaag']);
  const post = [];
  let gefocust = 0;
  sw.ramen.push({ url: `${OORSPRONG}/dashboard`, postMessage: () => assert.fail('niet de Tempel'), focus: async () => assert.fail('niet de Tempel') });
  sw.ramen.push({ url: `${SCOPE}`, postMessage: (b) => post.push({ ...b }), focus: async () => { gefocust += 1; } });
  await tik({ scherm: 'kanaal', ts: TS });
  assert.deepEqual(post, [{ soort: 'tempel:scherm', scherm: 'kanaal', ts: TS }]);
  assert.equal(gefocust, 1);
  assert.equal(sw.geopend.length, 3);
  // Mag de browser niet focussen (iOS soms), dan nog steeds geen tweede venster.
  sw.ramen[1].focus = async () => { throw new Error('niet toegestaan'); };
  await tik({ scherm: 'ik' });
  assert.deepEqual(post.at(-1), { soort: 'tempel:scherm', scherm: 'ik', ts: null });
  assert.equal(sw.geopend.length, 3);
});

// De Tempel 2.0 (spec §1): het Heiligdom en het postvak zijn geen tabs meer. De server stuurt die namen nog (zakgeld:
// heiligdom; een nieuw privébericht: postvak). Het Heiligdom wordt Vandaag; postvak blijft het doel "het belletje", en
// de app opent dan Vandaag met het postvak-vel (doelUit in app/navigatie.js, getest in lib/appnavigatie.test.js).
test('sw: een tik op een push met scherm heiligdom of postvak opent vandaag', async () => {
  const sw = laad({ fetch: async () => new Response('') });
  const tik = (data) => {
    const ev = { notification: { data, close: () => {} }, wachten: [], waitUntil(p) { this.wachten.push(p); } };
    sw.luisteraars.notificationclick(ev);
    return Promise.all(ev.wachten);
  };
  // Geen Tempel open: openen op het juiste scherm.
  for (const scherm of ['heiligdom', 'postvak', 'vandaag', 'spelen', 'rijk', 'ik', 'onbekend']) await tik({ scherm });
  assert.deepEqual(sw.geopend, ['/app/#vandaag', '/app/#postvak', '/app/#vandaag', '/app/#spelen', '/app/#rijk', '/app/#ik', '/app/#vandaag']);
  // De Tempel is open: het bericht noemt Vandaag, of het belletje.
  const post = [];
  sw.ramen.push({ url: SCOPE, postMessage: (b) => post.push({ ...b }), focus: async () => {} });
  await tik({ scherm: 'heiligdom' });
  await tik({ scherm: 'postvak', ts: TS });
  assert.deepEqual(post, [{ soort: 'tempel:scherm', scherm: 'vandaag', ts: null }, { soort: 'tempel:scherm', scherm: 'postvak', ts: TS }]);
  assert.equal(sw.geopend.length, 7);
  // Een push van de server met scherm heiligdom draagt Vandaag in zijn gegevens.
  const ev = { data: { json: () => ({ scherm: 'heiligdom', soort: 'winst', tekst: 'zakgeld' }) }, wachten: [], waitUntil(p) { this.wachten.push(p); } };
  sw.luisteraars.push(ev);
  await Promise.all(ev.wachten);
  assert.deepEqual({ ...sw.meldingen.at(-1).opties.data }, { scherm: 'vandaag', ts: null });
});

// M4 (eindreview): De Tempel draait ook op Android. Waar de schil een passkey belooft, noemt hij de vingerafdruk ook,
// zoals de groepsvoet van Ik al deed ("Face ID of uw vingerafdruk"). De knop "Log in met Face ID" is de naam uit de spec.
test('de schil belooft Android geen Face ID: "met Face ID" staat er alleen met "of uw vingerafdruk"', () => {
  for (const naam of ['app.js', 'installeren.js']) {
    const bron = fs.readFileSync(path.join(__dirname, '..', 'app', naam), 'utf8');
    assert.deepEqual([...bron.matchAll(/met Face ID(?! of uw vingerafdruk)[^'`]{0,30}/g)].map((m) => m[0]), [], naam);
  }
});

// ── De Tempel 3 (F3): elke soort van de server; ingehaald en seintje vervangen hun vorige, de rest stapelt ──
test('sw: de worker kent dezelfde elf pushsoorten als de server', () => {
  const { SOORTEN } = require('../app/sw.js');
  assert.deepEqual(SOORTEN, require('./apppush.js').SOORTEN);
});

test('sw: een push van elke soort toont zijn tekst; persoonlijk blijft neutraal; ingehaald en seintje vervangen hun vorige', async () => {
  const sw = laad({ fetch: async () => new Response('') });
  const push = (data) => {
    const ev = { data: { json: () => data }, wachten: [], waitUntil(p) { this.wachten.push(p); } };
    sw.luisteraars.push(ev);
    return Promise.all(ev.wachten);
  };
  const { SOORTEN } = require('./apppush.js');
  for (const soort of SOORTEN) await push({ titel: 'De Kroket God', tekst: `🔔 Over ${soort}`, soort, scherm: soort === 'fluister' ? 'postvak' : 'kanaal' });
  const per = Object.fromEntries(JSON.parse(JSON.stringify(sw.meldingen)).map((m, i) => [SOORTEN[i], m.opties]));
  assert.equal(per.persoonlijk.body, 'De Kroket God heeft iets voor u');
  for (const soort of SOORTEN.filter((s) => s !== 'persoonlijk')) assert.equal(per[soort].body, `🔔 Over ${soort}`, soort);
  assert.deepEqual(per.fluister.data, { scherm: 'postvak', ts: null }, 'een tik op een fluistering opent het postvak');
  assert.deepEqual([per.persoonlijk.tag, per.persoonlijk.renotify], ['persoonlijk', true]);
  assert.deepEqual([per.ingehaald.tag, per.ingehaald.renotify], ['ingehaald', true]);
  assert.deepEqual([per.seintje.tag, per.seintje.renotify], ['seintje', true]);
  for (const soort of ['fluister', 'eer', 'aanval', 'troon', 'titel', 'moment', 'winst', 'weekvijand']) {
    assert.equal(per[soort].tag, undefined, `${soort} stapelt`);
  }
});
