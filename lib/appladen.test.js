'use strict';

// Laden zonder stapelen (app/app.js): maakSamenloop voegt ladingen die tegelijk komen samen, en maakHomeZorg zegt of
// er een verse Home is vóór een actie uit een eigen scherm (De Tempel 2.0, Taak 4; Taak 6 rekent op die boolean).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { maakSamenloop, maakHomeZorg } = require('../app/app.js');

// Een werk dat pas klaar is als de test dat zegt: werk.klaar(waarde) of werk.faal(fout) voor de oudste open lading.
function nepWerk() {
  const open = [];
  const werk = () => new Promise((ok, nee) => { open.push({ ok, nee }); });
  werk.open = open;
  werk.klaar = (w) => open.shift().ok(w);
  werk.faal = (f) => open.shift().nee(f);
  return werk;
}
const rust = () => new Promise((r) => { setImmediate(r); });

test('samenloop: wie laadt terwijl er een lading loopt, krijgt die; er komt hoogstens één achteraan', async () => {
  const werk = nepWerk();
  let keer = 0;
  const laad = maakSamenloop(() => { keer += 1; return werk(); });
  const a = laad();
  const b = laad();
  const c = laad();
  assert.equal(a, b);
  assert.equal(b, c);
  assert.equal(keer, 1);
  werk.klaar('eerste');
  await rust();
  assert.equal(keer, 2, 'één lading achteraan, niet twee');
  werk.klaar('tweede');
  assert.deepEqual(await Promise.all([a, b, c]), ['tweede', 'tweede', 'tweede']);
  // Daarna begint een nieuwe lading gewoon opnieuw.
  const d = laad();
  assert.notEqual(d, a);
  assert.equal(keer, 3);
  werk.klaar('derde');
  assert.equal(await d, 'derde');
  assert.equal(keer, 3);
});

test('samenloop zonder achteraan: iedereen deelt alleen de lopende lading', async () => {
  const werk = nepWerk();
  let keer = 0;
  const laad = maakSamenloop(() => { keer += 1; return werk(); }, { achteraan: false });
  const a = laad();
  const b = laad();
  werk.klaar('home');
  assert.deepEqual(await Promise.all([a, b]), ['home', 'home']);
  await rust();
  assert.equal(keer, 1);
  assert.equal(werk.open.length, 0);
});

test('samenloop: een mislukte lading faalt voor iedereen, en de volgende begint schoon', async () => {
  const werk = nepWerk();
  let keer = 0;
  const laad = maakSamenloop(() => { keer += 1; return werk(); });
  const a = laad();
  const b = laad(); // vraagt er een achteraan, maar de eerste faalt
  werk.faal(new Error('kapot'));
  await assert.rejects(a, /kapot/);
  await assert.rejects(b, /kapot/);
  assert.equal(keer, 1, 'na een fout geen lading achteraan');
  const c = laad();
  assert.equal(keer, 2);
  werk.klaar('weer goed');
  assert.equal(await c, 'weer goed');
  await rust();
  assert.equal(keer, 2, 'de oude vraag om een lading achteraan is vergeten');
});

const MIN = 60_000;
const HOUDBAAR = 25 * MIN;

function nepHome({ laatste = 0, nu = 1_000 * MIN, lukt = true } = {}) {
  const h = { laatste, nu, lukt, ladingen: 0 };
  const werk = async () => {
    h.ladingen += 1;
    await rust();
    if (h.lukt === 'gooit') throw new Error('kapot');
    if (h.lukt) h.laatste = h.nu;
  };
  h.laad = maakSamenloop(werk, { achteraan: false });
  h.zorg = maakHomeZorg({ laatste: () => h.laatste, laad: h.laad, houdbaar: HOUDBAAR, klok: () => h.nu });
  return h;
}

test('homezorg: een verse Home is meteen goed, zonder lading', async () => {
  const h = nepHome({ laatste: 1_000 * MIN - (HOUDBAAR - 1) });
  assert.equal(await h.zorg(), true);
  assert.equal(h.ladingen, 0);
});

test('homezorg: nog geen Home, of precies 25 minuten oud: eerst een lading, en true als die lukte', async () => {
  const nooit = nepHome();
  assert.equal(await nooit.zorg(), true);
  assert.equal(nooit.ladingen, 1);
  const oud = nepHome({ laatste: 1_000 * MIN - HOUDBAAR });
  assert.equal(await oud.zorg(), true);
  assert.equal(oud.ladingen, 1);
});

test('homezorg: mislukt de lading (geen netwerk, te vaak, een serverfout), dan false', async () => {
  const mislukt = nepHome({ laatste: 1_000 * MIN - 40 * MIN, lukt: false });
  assert.equal(await mislukt.zorg(), false);
  assert.equal(mislukt.ladingen, 1);
  const nooit = nepHome({ lukt: false });
  assert.equal(await nooit.zorg(), false);
  const gooit = nepHome({ lukt: 'gooit' });
  assert.equal(await gooit.zorg(), false);
});

test('homezorg: gebruikt een Home-lading die al loopt (bijv. trekken om te verversen), geen tweede', async () => {
  const h = nepHome();
  const trek = h.laad(); // doe(laadHome) van trekken om te verversen
  const [a, b] = await Promise.all([h.zorg(), h.zorg(), trek]);
  assert.equal(a, true);
  assert.equal(b, true);
  assert.equal(h.ladingen, 1);
});

test('homezorg: opnieuw laadt altijd, ook een verse Home, en is alleen true als die lading lukte', async () => {
  const vers = nepHome({ laatste: 1_000 * MIN - MIN });
  assert.equal(await vers.zorg({ opnieuw: true }), true);
  assert.equal(vers.ladingen, 1, 'ook een verse Home laadt opnieuw');
  const mislukt = nepHome({ laatste: 1_000 * MIN - MIN, lukt: false });
  assert.equal(await mislukt.zorg({ opnieuw: true }), false, 'de oude Home telt dan niet');
  assert.equal(mislukt.ladingen, 1);
  const gooit = nepHome({ laatste: 1_000 * MIN - MIN, lukt: 'gooit' });
  assert.equal(await gooit.zorg({ opnieuw: true }), false);
  const zonder = nepHome({ laatste: 1_000 * MIN - MIN });
  assert.equal(await zonder.zorg(), true);
  assert.equal(zonder.ladingen, 0, 'zonder opnieuw blijft het zoals het was');
});

test('homezorg: 25 minuten in de instellingen, binnen het halfuur dat de server een Home onthoudt', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'instellingen.js'), 'utf8'), { window });
  assert.equal(window.TempelInstellingen.homeHoudbaar, HOUDBAAR);
  const schermen = fs.readFileSync(path.join(__dirname, 'appschermen.js'), 'utf8');
  const server = Number(/maxLeeftijdMs = ([\d_]+)/.exec(schermen)[1].replace(/_/g, ''));
  assert.ok(HOUDBAAR < server, `de server onthoudt een Home ${server} ms`);
});
