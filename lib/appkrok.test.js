// De pagina app/krok.html + app/krok.js: De Tempel opent hem in de browser van de Phantom-app. Eén knop verbindt, laat het
// lid één bericht ondertekenen en koppelt zo de wallet. Phantom toont KROK daarna vanzelf. Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Wallet, getBytes } = require('ethers');
const { maakKoppelKluis, koppelBericht, toetsHandtekening } = require('./muntkoppelcode.js');
const Krok = require('../app/krok.js');

const ADRES = '0x52908400098527886E0F7030069857D2E4169EE7';
const TESTZIN = 'test test test test test test test test test test test junk'; // openbaar, beheert niets van waarde
const proefWallet = Wallet.fromPhrase(TESTZIN);
const CODE = maakKoppelKluis({ geheim: 'proef' }).geef(2);
const lees = (n) => fs.readFileSync(path.join(__dirname, '..', 'app', n), 'utf8');

// Een nagebootste Phantom (EIP-1193): legt elke vraag vast; `gedrag[methode]` gooit (object met code) of geeft een waarde.
function nepPhantom(gedrag = {}) {
  const vragen = [];
  return {
    isPhantom: true,
    vragen,
    async request({ method, params }) {
      vragen.push({ method, params });
      const g = gedrag[method];
      if (g && typeof g === 'object' && 'code' in g) throw g;
      if (typeof g === 'function') return g(params);
      if (g !== undefined) return g;
      return method === 'eth_requestAccounts' ? [ADRES] : '0xhandtekening';
    },
  };
}

// Een nagebootste fetch: legt het verzoek vast en geeft `antwoord` terug.
function nepHaal(status = 200, antwoord = { ok: true, tekst: 'Gekoppeld: `' + ADRES + '`. Binnen een minuut...' }) {
  const verzoeken = [];
  const haal = async (url, opties) => { verzoeken.push({ url, ...opties, body: JSON.parse(opties.body) }); return { ok: status >= 200 && status < 300, status, json: async () => antwoord }; };
  return { haal, verzoeken };
}
const methoden = (eth) => eth.vragen.map((v) => v.method);

test('phantomLink: de deeplink die de pagina in de Phantom-app opent, met de hele pagina als één gecodeerd stuk', () => {
  const pagina = `https://tempel.jspr.media/app/krok.html?k=${CODE}`;
  assert.equal(Krok.phantomLink('tempel.jspr.media', CODE), `https://phantom.com/ul/browse/${encodeURIComponent(pagina)}?ref=${encodeURIComponent('https://tempel.jspr.media')}`);
});

test('phantomUit: alleen Phantom telt, ook als een andere wallet window.ethereum bezet', () => {
  const phantom = nepPhantom();
  const ander = { isMetaMask: true, request: async () => null };
  assert.equal(Krok.phantomUit({ phantom: { ethereum: phantom }, ethereum: ander }), phantom);
  assert.equal(Krok.phantomUit({ ethereum: phantom }), phantom);
  for (const geen of [{}, { ethereum: ander }, { ethereum: {} }, { phantom: {} }]) assert.equal(Krok.phantomUit(geen), null);
});

test('codeUit: alleen een code in de vorm van lib/muntkoppelcode.js uit ?k=', () => {
  assert.equal(Krok.codeUit(`?k=${CODE}`), CODE);
  assert.equal(Krok.codeUit(`?c=0x1&k=${CODE}`), CODE, 'een oude knop met ?c= werkt ook');
  assert.equal(Krok.codeUit(''), null);
  assert.equal(Krok.codeUit('?k=%22%3E%3Cb%3E'), null);
});

test('het bericht om te ondertekenen is precies dat van de server', () => {
  assert.equal(Krok.koppelBericht(CODE), koppelBericht(CODE));
});

test('koppel: verbinden, één bericht ondertekenen, één POST naar /app/munt/koppel; verder vraagt hij niets', async () => {
  const eth = nepPhantom();
  const { haal, verzoeken } = nepHaal();
  const u = await Krok.koppel(eth, haal, CODE);
  assert.deepEqual(methoden(eth), ['eth_requestAccounts', 'personal_sign']);
  const [hex, adres] = eth.vragen[1].params;
  assert.equal(Buffer.from(hex.slice(2), 'hex').toString('utf8'), koppelBericht(CODE), 'het bericht als hex van UTF-8');
  assert.equal(adres, ADRES);
  assert.equal(verzoeken.length, 1);
  assert.equal(verzoeken[0].url, '/app/munt/koppel');
  assert.equal(verzoeken[0].method, 'POST');
  assert.equal(verzoeken[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(verzoeken[0].body, { code: CODE, adres: ADRES, handtekening: '0xhandtekening' });
  assert.deepEqual(u, { adres: ADRES, gekoppeld: true, tekst: `Gekoppeld: ${ADRES}. Binnen een minuut...` }, 'zonder Slack-codetekens');
});

test('koppel: de handtekening die de wallet zet, keurt de server goed', async () => {
  const eth = nepPhantom({ eth_requestAccounts: [proefWallet.address], personal_sign: ([hex]) => proefWallet.signMessage(getBytes(hex)) });
  const { haal, verzoeken } = nepHaal();
  await Krok.koppel(eth, haal, CODE);
  assert.equal(toetsHandtekening(CODE, proefWallet.address, verzoeken[0].body.handtekening), true);
});

test('koppel: een weigering (4001) is een gewone zin en geen verzoek', async () => {
  for (const [stap, vragen] of [['eth_requestAccounts', 1], ['personal_sign', 2]]) {
    const eth = nepPhantom({ [stap]: { code: 4001, message: 'User rejected' } });
    const { haal, verzoeken } = nepHaal();
    const u = await Krok.koppel(eth, haal, CODE);
    assert.equal(u.gekoppeld, false);
    assert.match(u.tekst, /in Phantom geweigerd/);
    assert.equal(eth.vragen.length, vragen);
    assert.equal(verzoeken.length, 0);
  }
});

test('koppel: een andere fout toont hoogstens 160 tekens van wat Phantom zei', async () => {
  for (const stap of ['eth_requestAccounts', 'personal_sign']) {
    const u = await Krok.koppel(nepPhantom({ [stap]: { code: -32603, message: 'x'.repeat(500) } }), nepHaal().haal, CODE);
    assert.match(u.tekst, /lukte niet.*Phantom: -32603/);
    assert.ok(u.tekst.includes('x'.repeat(100)) && !u.tekst.includes('x'.repeat(161)));
  }
  const geen = await Krok.koppel(nepPhantom({ eth_requestAccounts: () => [] }), nepHaal().haal, CODE);
  assert.deepEqual([geen.adres, geen.gekoppeld], [null, false]);
});

test('koppel: wat de server weigert, staat er als gewone zin; het adres blijft voor koppelen met de hand', async () => {
  const gevallen = [
    [nepHaal(200, { ok: false, tekst: 'Deze knop is verlopen.' }).haal, /^Deze knop is verlopen\.$/],
    [nepHaal(429, { fout: 'te_snel' }).haal, /te vaak/],
    [nepHaal(500, {}).haal, /lukte niet/],
    [async () => { throw new Error('netwerk'); }, /niet te bereiken/],
  ];
  for (const [haal, zin] of gevallen) {
    const u = await Krok.koppel(nepPhantom(), haal, CODE);
    assert.deepEqual([u.adres, u.gekoppeld], [ADRES, false]);
    assert.match(u.tekst, zin);
  }
});

test('krok.html: geen inline script of style=, laadt app.css en krok.js; de server serveert beide', () => {
  const html = lees('krok.html');
  assert.match(html, /<script src="\/app\/krok\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/app\/app\.css\?v=[0-9a-f]{8}">/);
  assert.doesNotMatch(html, /<script>(?!<)|<script(?![^>]*src=)[^>]*>[^<]/, 'geen inline script');
  assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=/i, 'geen style= of on...=');
  for (const id of ['krok-knop', 'krok-open', 'krok-melding', 'krok-phantom', 'krok-handmatig', 'krok-adres', 'krok-kopieer']) assert.ok(html.includes(`id="${id}"`), id);
  const server = fs.readFileSync(path.join(__dirname, 'appserver.js'), 'utf8');
  assert.match(server, /'krok\.html': \['text\/html; charset=utf-8', SCHIL\],/);
  assert.match(server, /'krok\.js': \[JS, SCHIL\],/);
});

test('MetaMask staat nergens meer op de pagina of in De Tempel', () => {
  for (const n of ['krok.html', 'krok.js', 'ik-tab.js']) assert.doesNotMatch(lees(n), /metamask/i, n);
});

// Cloudflare geeft .js en .css aan browsers mee met vier uur cache, ook al zegt onze server no-cache. De Tempel zelf
// omzeilt dat in de service worker; de browser van een wallet-app heeft die niet en draaide zo een oud script bij een
// nieuwe pagina. Daarom hangt de inhoud van krok.js aan beide adressen.
test('krok.html: ?v= is de inhoud van krok.js, zodat een wallet-app nooit een oud script draait', () => {
  const v = require('node:crypto').createHash('sha256').update(lees('krok.js')).digest('hex').slice(0, 8);
  const gevonden = [...lees('krok.html').matchAll(/\/app\/(krok\.js|app\.css)(?:\?v=([0-9a-f]*))?"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(gevonden, [['app.css', v], ['krok.js', v]], `krok.js is gewijzigd: zet ?v=${v} in app/krok.html`);
});
