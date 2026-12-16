// De pagina app/krok.html + app/krok.js: De Tempel opent hem in de browser van de MetaMask-app. Eén knop zet het netwerk
// Base Sepolia en de munt KROK in MetaMask en toont daarna het MetaMask-adres om in De Tempel te koppelen. Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { NETWERK, MUNT } = require('./munt.js');
const Krok = require('../app/krok.js');

const C = '0x5954b4D813Cc427F6D18e44c80AFCd5d61a76910';
const ADRES = '0x52908400098527886E0F7030069857D2E4169EE7';

// Een nagebootste MetaMask (EIP-1193): legt elke vraag vast; `gedrag[methode]` gooit of geeft een waarde.
function nepMetaMask(gedrag = {}) {
  const vragen = [];
  return {
    vragen,
    async request({ method, params }) {
      vragen.push({ method, params });
      const g = gedrag[method];
      if (g instanceof Error || (g && typeof g === 'object' && 'code' in g)) throw g;
      if (typeof g === 'function') return g(params);
      if (g !== undefined) return g;
      if (method === 'eth_requestAccounts') return [ADRES];
      if (method === 'wallet_watchAsset') return true;
      return null;
    },
  };
}

test('contractUit: alleen een geldig adres uit ?c=', () => {
  assert.equal(Krok.contractUit(`?c=${C}`), C);
  assert.equal(Krok.contractUit(''), null);
  assert.equal(Krok.contractUit('?c=0x123'), null);
  assert.equal(Krok.contractUit('?c=javascript:alert(1)'), null);
});

test('de netwerkgegevens van de pagina zijn die van de bot (lib/munt.js)', () => {
  assert.deepEqual(Krok.NETWERK, { id: NETWERK.id, naam: NETWERK.naam, rpc: NETWERK.rpc, verkenner: NETWERK.verkenner, valuta: NETWERK.valuta });
  assert.deepEqual(Krok.MUNT, { symbool: MUNT.symbool, decimalen: MUNT.decimalen });
  assert.equal(Krok.KETEN_HEX, '0x14a34');
});

test('zetInMetaMask: verbinden, Base Sepolia kiezen, KROK toevoegen; geeft het adres', async () => {
  const eth = nepMetaMask();
  const u = await Krok.zetInMetaMask(eth, C);
  assert.deepEqual(eth.vragen.map((v) => v.method), ['eth_requestAccounts', 'wallet_switchEthereumChain', 'wallet_watchAsset']);
  assert.deepEqual(eth.vragen[1].params, [{ chainId: '0x14a34' }]);
  assert.deepEqual(eth.vragen[2].params, { type: 'ERC20', options: { address: C, symbol: 'KROK', decimals: 0 } });
  assert.deepEqual(u, { adres: ADRES, toegevoegd: true });
});

test('zetInMetaMask: kent MetaMask Base Sepolia niet, dan voegt hij het netwerk toe', async () => {
  for (const fout of [{ code: 4902 }, { code: -32603, data: { originalError: { code: 4902 } } }]) {
    const eth = nepMetaMask({ wallet_switchEthereumChain: fout });
    await Krok.zetInMetaMask(eth, C);
    assert.deepEqual(eth.vragen.map((v) => v.method), ['eth_requestAccounts', 'wallet_switchEthereumChain', 'wallet_addEthereumChain', 'wallet_watchAsset']);
    assert.deepEqual(eth.vragen[2].params, [{
      chainId: '0x14a34', chainName: 'Base Sepolia', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: ['https://sepolia.base.org'], blockExplorerUrls: ['https://sepolia.basescan.org'],
    }]);
  }
});

test('zetInMetaMask: weigert het lid, dan stopt het daar (geen volgende vraag)', async () => {
  for (const [methode, verwacht] of [['eth_requestAccounts', 1], ['wallet_switchEthereumChain', 2]]) {
    const eth = nepMetaMask({ [methode]: { code: 4001 } });
    await assert.rejects(Krok.zetInMetaMask(eth, C), (e) => e.code === 4001);
    assert.equal(eth.vragen.length, verwacht, methode);
  }
  const nee = await Krok.zetInMetaMask(nepMetaMask({ wallet_watchAsset: false }), C);
  assert.equal(nee.toegevoegd, false, 'munt niet toegevoegd');
});

test('foutTekst: geweigerd of iets anders, in gewone taal', () => {
  assert.match(Krok.foutTekst({ code: 4001 }), /geweigerd/);
  assert.match(Krok.foutTekst(new Error('x')), /lukte niet/);
});

test('metamaskLink: de deeplink die de pagina in de MetaMask-app opent', () => {
  assert.equal(Krok.metamaskLink('tempel.jspr.media', C), `https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html?c=${C}`);
});

test('krok.html: geen inline script of style=, laadt app.css en krok.js; de server serveert beide', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'krok.html'), 'utf8');
  assert.match(html, /<script src="\/app\/krok\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/app\/app\.css">/);
  assert.doesNotMatch(html, /<script>(?!<)|<script(?![^>]*src=)[^>]*>[^<]/, 'geen inline script');
  assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=/i, 'geen style= of on...=');
  for (const id of ['krok-knop', 'krok-open', 'krok-melding', 'krok-klaar', 'krok-adres', 'krok-kopieer', 'krok-koppel-regel', 'krok-handmatig']) assert.ok(html.includes(`id="${id}"`), id);
  const server = fs.readFileSync(path.join(__dirname, 'appserver.js'), 'utf8');
  assert.match(server, /'krok\.html': \['text\/html; charset=utf-8', SCHIL\],/);
  assert.match(server, /'krok\.js': \[JS, SCHIL\],/);
});

// ── Koppelen vanuit MetaMask (de eenmalige code uit De Tempel, lib/muntkoppelcode.js) ──
const { Wallet, getBytes } = require('ethers');
const { maakKoppelKluis, koppelBericht, toetsHandtekening } = require('./muntkoppelcode.js');
const TESTZIN = 'test test test test test test test test test test test junk'; // openbaar, beheert niets van waarde
const proefWallet = Wallet.fromPhrase(TESTZIN);
const CODE = maakKoppelKluis({ geheim: 'proef' }).geef(2);

// Een nagebootste fetch: legt het verzoek vast en geeft `antwoord` terug.
function nepHaal(status = 200, antwoord = { ok: true, tekst: 'Gekoppeld: `' + ADRES + '`. Binnen een minuut...' }) {
  const verzoeken = [];
  const haal = async (url, opties) => { verzoeken.push({ url, ...opties, body: JSON.parse(opties.body) }); return { ok: status >= 200 && status < 300, status, json: async () => antwoord }; };
  return { haal, verzoeken };
}

test('codeUit: alleen een code in de vorm van lib/muntkoppelcode.js uit ?k=', () => {
  assert.equal(Krok.codeUit(`?c=${C}&k=${CODE}`), CODE);
  assert.equal(Krok.codeUit(`?c=${C}`), null);
  assert.equal(Krok.codeUit(`?c=${C}&k=%22%3E%3Cb%3E`), null);
});

test('het bericht om te ondertekenen is precies dat van de server', () => {
  assert.equal(Krok.koppelBericht(CODE), koppelBericht(CODE));
});

test('koppelVanuitMetaMask: ondertekenen in MetaMask, dan één POST naar /app/munt/koppel', async () => {
  const eth = nepMetaMask({ personal_sign: '0xhandtekening' });
  const { haal, verzoeken } = nepHaal();
  const u = await Krok.koppelVanuitMetaMask(eth, haal, { code: CODE, adres: ADRES });
  assert.deepEqual(eth.vragen.map((v) => v.method), ['personal_sign']);
  const [hex, adres] = eth.vragen[0].params;
  assert.equal(Buffer.from(hex.slice(2), 'hex').toString('utf8'), koppelBericht(CODE), 'het bericht als hex van UTF-8');
  assert.equal(adres, ADRES);
  assert.equal(verzoeken.length, 1);
  assert.equal(verzoeken[0].url, '/app/munt/koppel');
  assert.equal(verzoeken[0].method, 'POST');
  assert.equal(verzoeken[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(verzoeken[0].body, { code: CODE, adres: ADRES, handtekening: '0xhandtekening' });
  assert.equal(u.ok, true);
  assert.ok(!u.tekst.includes('`'), 'zonder Slack-codetekens');
});

test('koppelVanuitMetaMask: de handtekening die MetaMask zet, keurt de server goed', async () => {
  const eth = nepMetaMask({ personal_sign: ([hex]) => proefWallet.signMessage(getBytes(hex)) });
  const { haal, verzoeken } = nepHaal();
  await Krok.koppelVanuitMetaMask(eth, haal, { code: CODE, adres: proefWallet.address });
  assert.equal(toetsHandtekening(CODE, proefWallet.address, verzoeken[0].body.handtekening), true);
});

test('koppelVanuitMetaMask: geweigerd in MetaMask is geen verzoek; een fout van de server is een gewone zin', async () => {
  const geweigerd = nepHaal();
  await assert.rejects(Krok.koppelVanuitMetaMask(nepMetaMask({ personal_sign: { code: 4001 } }), geweigerd.haal, { code: CODE, adres: ADRES }), (e) => e.code === 4001);
  assert.equal(geweigerd.verzoeken.length, 0);
  const nee = await Krok.koppelVanuitMetaMask(nepMetaMask({ personal_sign: '0x1' }), nepHaal(200, { ok: false, tekst: 'Deze knop is verlopen.' }).haal, { code: CODE, adres: ADRES });
  assert.deepEqual(nee, { ok: false, tekst: 'Deze knop is verlopen.' });
  const vaak = await Krok.koppelVanuitMetaMask(nepMetaMask({ personal_sign: '0x1' }), nepHaal(429, { fout: 'te_snel' }).haal, { code: CODE, adres: ADRES });
  assert.equal(vaak.ok, false);
  assert.match(vaak.tekst, /te vaak/);
  const stuk = await Krok.koppelVanuitMetaMask(nepMetaMask({ personal_sign: '0x1' }), async () => { throw new Error('netwerk'); }, { code: CODE, adres: ADRES });
  assert.equal(stuk.ok, false);
  assert.match(stuk.tekst, /lukte niet/);
});

test('ondertekenFout: geweigerd ondertekenen in gewone taal', () => {
  assert.match(Krok.ondertekenFout({ code: 4001 }), /geweigerd/);
  assert.match(Krok.ondertekenFout(new Error('x')), /lukte niet/);
});
