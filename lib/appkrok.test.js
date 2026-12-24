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

test('metamaskLink: de deeplink die de pagina in de MetaMask-app opent', () => {
  assert.equal(Krok.metamaskLink('tempel.jspr.media', C), `https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html?c=${C}`);
});

// ── Phantom: zelfde pagina, kortere ronde ──
test('phantomLink: de deeplink die de pagina in de Phantom-app opent, met de hele pagina als één gecodeerd stuk', () => {
  const pagina = `https://tempel.jspr.media/app/krok.html?c=${C}`;
  assert.equal(Krok.phantomLink('tempel.jspr.media', C), `https://phantom.com/ul/browse/${encodeURIComponent(pagina)}?ref=${encodeURIComponent('https://tempel.jspr.media')}`);
  const met = new URL(Krok.phantomLink('tempel.jspr.media', C, '3.abc.' + 'x'.repeat(32)));
  assert.equal(decodeURIComponent(met.pathname.slice('/ul/browse/'.length)), `${pagina}&k=3.abc.${'x'.repeat(32)}`);
});

test('walletUit: Phantom gaat voor, ook als een andere wallet window.ethereum bezet; zonder wallet null', () => {
  const phantom = { isPhantom: true, request: async () => null };
  const metamask = { isMetaMask: true, request: async () => null };
  assert.deepEqual(Krok.walletUit({ phantom: { ethereum: phantom }, ethereum: metamask }), { eth: phantom, app: 'Phantom' });
  assert.deepEqual(Krok.walletUit({ ethereum: phantom }), { eth: phantom, app: 'Phantom' });
  assert.deepEqual(Krok.walletUit({ ethereum: metamask }), { eth: metamask, app: 'MetaMask' });
  for (const leeg of [{}, { ethereum: {} }, { phantom: {} }]) assert.equal(Krok.walletUit(leeg), null);
});

test('krok.html: geen inline script of style=, laadt app.css en krok.js; de server serveert beide', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'krok.html'), 'utf8');
  assert.match(html, /<script src="\/app\/krok\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/app\/app\.css\?v=[0-9a-f]{8}">/);
  assert.doesNotMatch(html, /<script>(?!<)|<script(?![^>]*src=)[^>]*>[^<]/, 'geen inline script');
  assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=/i, 'geen style= of on...=');
  for (const id of ['krok-knop', 'krok-open', 'krok-melding', 'krok-klaar', 'krok-adres', 'krok-kopieer', 'krok-koppel-regel', 'krok-handmatig', 'krok-open-phantom', 'krok-phantom']) assert.ok(html.includes(`id="${id}"`), id);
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

// ── De hele ronde: verbinden, koppelen, netwerk, munt. Koppelen eerst: het hangt niet van het netwerk of de munt af ──
const VREEMD_NETWERK = { code: -32603, message: 'This token is not supported on this network' }; // MetaMask/metamask-mobile#40155
const ronde = (eth, over = {}) => Krok.doorloop(eth, over.haal || nepHaal().haal, { contract: C, code: 'code' in over ? over.code : CODE, staat: over.staat });
const methoden = (eth) => eth.vragen.map((v) => v.method);

test('doorloop: verbinden, ondertekenen en koppelen, dan Base Sepolia en KROK', async () => {
  const eth = nepMetaMask({ personal_sign: '0x1' });
  const s = await ronde(eth);
  assert.deepEqual(methoden(eth), ['eth_requestAccounts', 'personal_sign', 'wallet_switchEthereumChain', 'wallet_watchAsset']);
  assert.deepEqual(eth.vragen[2].params, [{ chainId: '0x14a34' }]);
  assert.deepEqual(eth.vragen[3].params, { type: 'ERC20', options: { address: C, symbol: 'KROK', decimals: 0 } });
  assert.deepEqual([s.adres, s.gekoppeld, s.netwerk, s.munt, s.fout], [ADRES, true, true, true, null]);
});

test('doorloop: weigert MetaMask de munt (verkeerd netwerk in de wallet), dan is de wallet toch gekoppeld', async () => {
  const { haal, verzoeken } = nepHaal();
  const s = await ronde(nepMetaMask({ personal_sign: '0x1', wallet_watchAsset: VREEMD_NETWERK }), { haal });
  assert.equal(verzoeken.length, 1);
  assert.deepEqual([s.gekoppeld, s.netwerk, s.munt, s.fout.stap], [true, true, false, 'munt']);
  assert.match(Krok.foutTekst(s.fout), /Base Sepolia/);
  assert.match(Krok.foutTekst(s.fout), /-32603/, 'de code van MetaMask staat erbij');
  assert.match(Krok.foutTekst(s.fout), /This token is not supported on this network/);
});

// MetaMask/metamask-mobile#40127: voor een netwerk dat de pagina zelf toevoegde, is de lijst toegestane accounts leeg en
// weigert MetaMask elke handtekening. Loskoppelen en opnieuw verbinden vult hem.
const GEEN_TOESTEMMING = { code: -32602, message: 'Invalid parameters: must provide an Ethereum address.' };

test('doorloop: weigert MetaMask de handtekening om de toestemming, dan opnieuw verbinden en nog eens ondertekenen', async () => {
  const ANDER = '0x8617E340B3D01FA5F11F306F4090FD50E238070D';
  let los = false;
  const { haal, verzoeken } = nepHaal();
  const eth = nepMetaMask({
    wallet_revokePermissions: () => { los = true; return null; },
    eth_requestAccounts: () => [los ? ANDER : ADRES],
    personal_sign: () => { if (!los) throw GEEN_TOESTEMMING; return '0x1'; },
  });
  const s = await ronde(eth, { haal });
  assert.deepEqual(methoden(eth), ['eth_requestAccounts', 'personal_sign', 'wallet_revokePermissions', 'eth_requestAccounts', 'personal_sign', 'wallet_switchEthereumChain', 'wallet_watchAsset']);
  assert.deepEqual(eth.vragen[2].params, [{ eth_accounts: {} }]);
  assert.equal(eth.vragen[4].params[1], ANDER, 'ondertekenen met het adres van de nieuwe verbinding');
  assert.equal(verzoeken.length, 1, 'één keer koppelen');
  assert.deepEqual([s.gekoppeld, s.adres, s.fout], [true, ANDER, null]);
});

test('doorloop: helpt opnieuw verbinden niet, dan één poging en de fout van MetaMask; intrekken mag mislukken', async () => {
  const eth = nepMetaMask({ personal_sign: GEEN_TOESTEMMING, wallet_revokePermissions: { code: -32601 } });
  const s = await ronde(eth);
  assert.equal(methoden(eth).filter((m) => m === 'personal_sign').length, 2);
  assert.equal(s.gekoppeld, false);
  assert.match(s.koppelTekst, /-32602/);
});

test('doorloop: een andere fout of een weigering bij ondertekenen trekt de toestemming niet in', async () => {
  for (const fout of [{ code: 4001 }, { code: -32000, message: 'iets raars' }]) {
    const eth = nepMetaMask({ personal_sign: fout });
    await ronde(eth);
    assert.ok(!methoden(eth).includes('wallet_revokePermissions'), String(fout.code));
  }
});

test('doorloop: een tweede tik doet alleen wat nog niet lukte', async () => {
  const s1 = await ronde(nepMetaMask({ personal_sign: '0x1', wallet_watchAsset: VREEMD_NETWERK }));
  const eth = nepMetaMask();
  const s2 = await ronde(eth, { staat: s1 });
  assert.ok(!methoden(eth).includes('personal_sign'), 'niet nog eens ondertekenen');
  assert.deepEqual([s2.gekoppeld, s2.munt, s2.fout], [true, true, null]);
});

test('doorloop: kent MetaMask Base Sepolia niet, dan voegt hij het netwerk toe', async () => {
  for (const fout of [{ code: 4902 }, { code: -32603, data: { originalError: { code: 4902 } } }]) {
    const eth = nepMetaMask({ personal_sign: '0x1', wallet_switchEthereumChain: fout });
    await ronde(eth);
    assert.deepEqual(methoden(eth).slice(2), ['wallet_switchEthereumChain', 'wallet_addEthereumChain', 'wallet_watchAsset']);
    assert.deepEqual(eth.vragen[3].params, [{
      chainId: '0x14a34', chainName: 'Base Sepolia', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: ['https://sepolia.base.org'], blockExplorerUrls: ['https://sepolia.basescan.org'],
    }]);
  }
});

test('doorloop: een weigering van het lid (4001) stopt de ronde, zonder volgende vraag', async () => {
  for (const [methode, verwacht, stap] of [['eth_requestAccounts', 1, 'verbinden'], ['personal_sign', 2, 'koppelen'], ['wallet_switchEthereumChain', 3, 'netwerk'], ['wallet_watchAsset', 4, 'munt']]) {
    const eth = nepMetaMask({ personal_sign: '0x1', [methode]: { code: 4001 } });
    const s = await ronde(eth);
    assert.equal(eth.vragen.length, verwacht, methode);
    assert.equal(s.fout.stap, stap);
    assert.match(Krok.foutTekst(s.fout), /geweigerd/, methode);
  }
});

test('doorloop: lukt koppelen niet, dan gaan netwerk en munt door en blijft de reden staan', async () => {
  const nee = await ronde(nepMetaMask({ personal_sign: '0x1' }), { haal: nepHaal(200, { ok: false, tekst: 'Deze knop is verlopen.' }).haal });
  assert.deepEqual([nee.gekoppeld, nee.koppelTekst, nee.netwerk, nee.munt], [false, 'Deze knop is verlopen.', true, true]);
  const stuk = await ronde(nepMetaMask({ personal_sign: { code: -32000, message: 'iets raars' } }));
  assert.deepEqual([stuk.gekoppeld, stuk.munt], [false, true]);
  assert.match(stuk.koppelTekst, /iets raars/);
});

test('doorloop: zonder code geen handtekening; munt niet toegevoegd (false) is geen succes', async () => {
  const eth = nepMetaMask({ wallet_watchAsset: false });
  const s = await ronde(eth, { code: null });
  assert.deepEqual(methoden(eth), ['eth_requestAccounts', 'wallet_switchEthereumChain', 'wallet_watchAsset']);
  assert.deepEqual([s.gekoppeld, s.munt, s.fout.stap], [false, false, 'munt']);
});

test('doorloop in Phantom: alleen verbinden, ondertekenen en koppelen; Phantom vindt KROK zelf', async () => {
  const eth = nepMetaMask({ personal_sign: '0x1', wallet_watchAsset: { code: -32601 }, wallet_switchEthereumChain: { code: -32603 } });
  const s = await Krok.doorloop(eth, nepHaal().haal, { contract: C, code: CODE, app: 'Phantom' });
  assert.deepEqual(methoden(eth), ['eth_requestAccounts', 'personal_sign']);
  assert.deepEqual([s.adres, s.gekoppeld, s.fout], [ADRES, true, null]);
});

test('foutTekst noemt de wallet-app waarin het misging', () => {
  for (const e of [{ code: 4001 }, { code: -32603, message: 'stuk' }]) {
    const z = Krok.foutTekst({ stap: 'verbinden', e }, 'Phantom');
    assert.ok(z.includes('Phantom') && !z.includes('MetaMask'), z);
  }
});

test('doorloop in Phantom: gaat ondertekenen mis, dan noemt de reden Phantom', async () => {
  const eth = nepMetaMask({ personal_sign: { code: -32603, message: 'stuk' } });
  const s = await Krok.doorloop(eth, nepHaal().haal, { contract: C, code: CODE, app: 'Phantom' });
  assert.equal(s.gekoppeld, false);
  assert.ok(s.koppelTekst.includes('Phantom: -32603 stuk') && !s.koppelTekst.includes('MetaMask'), s.koppelTekst);
});

test('foutTekst: per stap een gewone zin, met hoogstens 160 tekens van wat MetaMask zei', () => {
  for (const stap of ['verbinden', 'koppelen', 'netwerk', 'munt']) {
    const z = Krok.foutTekst({ stap, e: { code: -1, message: 'x'.repeat(500) } });
    assert.match(z, /lukte niet/, stap);
    assert.ok(z.includes('x'.repeat(100)) && !z.includes('x'.repeat(161)), stap);
  }
  assert.match(Krok.foutTekst({ stap: 'netwerk', e: undefined }), /lukte niet/);
});

// Cloudflare geeft .js en .css aan browsers mee met vier uur cache, ook al zegt onze server no-cache. De Tempel zelf
// omzeilt dat in de service worker; de browser van MetaMask heeft die niet en draaide zo een oud script bij een nieuwe
// pagina. Daarom hangt de inhoud van krok.js aan beide adressen.
// ── Overboeken: dezelfde pagina met ?naar= en ?van= (de knop Stuur op de kaart Overboeken) ──
const NAAR = '0x1A2b000000000000000000000000000000009f3C';
const KETEN = '0x14a34';
const TX = '0x' + 'ab'.repeat(32);
const opKeten = (over = {}) => nepMetaMask({ eth_chainId: KETEN, eth_sendTransaction: TX, ...over });
const methodes = (mm) => mm.vragen.map((v) => v.method);

test('stuurUit: alleen met twee geldige adressen uit ?naar= en ?van=', () => {
  assert.deepEqual(Krok.stuurUit(`?c=${C}&naar=${NAAR}&van=${ADRES}`), { naar: NAAR, van: ADRES, max: 10 });
  assert.deepEqual(Krok.stuurUit(`?c=${C}&naar=${NAAR}&van=${ADRES}&max=4`), { naar: NAAR, van: ADRES, max: 4 });
  for (const max of ['0', '11', '-1', '3.5', 'x', '']) assert.equal(Krok.stuurUit(`?c=${C}&naar=${NAAR}&van=${ADRES}&max=${max}`).max, 10, `max=${max}: gewoon de daggrens`);
  assert.equal(Krok.stuurUit(`?c=${C}`), null);
  assert.equal(Krok.stuurUit(`?c=${C}&naar=${NAAR}`), null);
  assert.equal(Krok.stuurUit(`?c=${C}&naar=0x12&van=${ADRES}`), null);
});

test('stuurData: precies de transfer die ethers maakt, voor 1 tot en met 10', () => {
  const { Interface } = require('ethers');
  const abi = new Interface(['function transfer(address,uint256) returns (bool)']);
  for (const n of [1, 7, 10]) assert.equal(Krok.stuurData(NAAR, n), abi.encodeFunctionData('transfer', [NAAR.toLowerCase(), n]));
});

test('bedragUit: hele getallen van 1 tot en met 10, anders null; de grens is die van het spel', () => {
  for (const [in_, uit] of [['1', 1], [' 10 ', 10], ['0', null], ['11', null], ['2,5', null], ['1e1', null], ['-3', null], ['', null]]) assert.equal(Krok.bedragUit(in_), uit, in_);
  assert.equal(Krok.DAGGRENS, require('./muntoverboeking.js').DAGGRENS);
  assert.deepEqual([Krok.bedragUit('4', 4), Krok.bedragUit('5', 4)], [4, null], 'nooit meer dan er vandaag nog mag');
});

test('stuurKrok: verbinden, netwerk, dan één transactie op Base Sepolia naar het contract', async () => {
  const mm = opKeten();
  const u = await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
  assert.equal(u.ok, true);
  assert.match(u.tekst, /3 kroketpunten/);
  assert.deepEqual(methodes(mm), ['eth_requestAccounts', 'wallet_switchEthereumChain', 'eth_chainId', 'eth_sendTransaction']);
  assert.deepEqual(mm.vragen.at(-1).params, [{ from: ADRES, to: C, value: '0x0', data: Krok.stuurData(NAAR, 3), chainId: KETEN }]);
});

test('stuurKrok: 1 kroketpunt in enkelvoud; het gekoppelde account mag het tweede van de wallet zijn', async () => {
  const mm = opKeten({ eth_requestAccounts: [NAAR, ADRES.toLowerCase()] });
  const u = await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 1 });
  assert.match(u.tekst, /1 kroketpunt /);
  assert.equal(mm.vragen.at(-1).params[0].from, ADRES.toLowerCase());
});

test('stuurKrok: een andere wallet dan de gekoppelde stuurt niets en zegt wat te doen', async () => {
  const mm = opKeten({ eth_requestAccounts: [NAAR] });
  const u = await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
  assert.equal(u.ok, false);
  assert.match(u.tekst, /Zet KROK in MetaMask/);
  assert.deepEqual(methodes(mm), ['eth_requestAccounts']);
});

test('stuurKrok: staat de wallet toch op een ander netwerk (echt geld), dan gaat er niets uit', async () => {
  for (const keten of ['0x1', '0x2105', null]) {
    const mm = opKeten({ eth_chainId: () => keten });
    const u = await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
    assert.equal(u.ok, false);
    assert.match(u.tekst, /Base Sepolia/);
    assert.ok(!methodes(mm).includes('eth_sendTransaction'), String(keten));
  }
});

test('stuurKrok: geweigerd door het lid is een gewone zin; een andere fout laat zien wat de app zei', async () => {
  const nee = await Krok.stuurKrok(opKeten({ eth_sendTransaction: { code: 4001, message: 'User rejected' } }), { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
  assert.deepEqual([nee.ok, /geweigerd/.test(nee.tekst)], [false, true]);
  const fout = await Krok.stuurKrok(opKeten({ eth_sendTransaction: { code: -32000, message: 'insufficient funds' } }), { contract: C, naar: NAAR, van: ADRES, bedrag: 3 }, 'Phantom');
  assert.match(fout.tekst, /Versturen lukte niet.*\(Phantom: -32000 insufficient funds\)/);
});

test('stuurKrok: geen toestemming op het netwerk (-32602): één keer opnieuw verbinden, dan nog eens versturen', async () => {
  let keer = 0;
  const mm = opKeten({ eth_sendTransaction: () => { if (++keer === 1) throw Object.assign(new Error('must provide an Ethereum address.'), { code: -32602 }); return TX; } });
  const u = await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
  assert.equal(u.ok, true);
  assert.equal(methodes(mm).filter((m) => m === 'eth_sendTransaction').length, 2);
  assert.ok(methodes(mm).includes('wallet_revokePermissions'));
  assert.equal(methodes(mm).at(-2), 'eth_chainId', 'ook de tweede keer eerst het netwerk nagekeken');
});

test('stuurKrok: na elke andere fout nooit vanzelf nog een transactie', async () => {
  const mm = opKeten({ eth_sendTransaction: { code: -32603, message: 'Internal error' } });
  await Krok.stuurKrok(mm, { contract: C, naar: NAAR, van: ADRES, bedrag: 3 });
  assert.equal(methodes(mm).filter((m) => m === 'eth_sendTransaction').length, 1);
});

test('de pagina bij overboeken: zegt hoeveel er vandaag nog mag en stuurt niet meer', async () => {
  const pagina = (max) => {
    const el = {};
    const maak = (id) => (el[id] = el[id] || { hidden: true, textContent: '', value: '1', addEventListener(_, f) { this.klik = f; } });
    const mm = opKeten({ eth_requestAccounts: [ADRES] });
    Krok.start({ title: '', getElementById: maak }, { location: { search: `?c=${C}&naar=${NAAR}&van=${ADRES}&max=${max}`, host: 'tempel.jspr.media' }, ethereum: { isMetaMask: true, request: (v) => mm.request(v) } });
    return { el, mm };
  };
  const { el, mm } = pagina(4);
  assert.match(el['krok-uitleg'].textContent, /vandaag nog 4 kroketpunten/);
  assert.equal(el['krok-bedrag'].max, '4');
  el['krok-bedrag'].value = '5';
  await el['krok-knop'].klik();
  assert.equal(el['krok-melding'].textContent, 'U kunt vandaag nog 4 kroketpunten overboeken. Vul een heel getal in van 1 tot en met 4.');
  assert.deepEqual(mm.vragen, [], 'MetaMask is niets gevraagd');
  el['krok-bedrag'].value = '4';
  await el['krok-knop'].klik();
  assert.ok(methodes(mm).includes('eth_sendTransaction'));
  const een = pagina(1).el;
  assert.match(een['krok-uitleg'].textContent, /vandaag nog 1 kroketpunt overboeken/);
});

test('de pagina in een gewone browser: bij overboeken alleen MetaMask, met een tekst over overboeken', () => {
  const pagina = (search) => {
    const el = {};
    const doc = { title: '', getElementById: (id) => (el[id] = el[id] || { hidden: true, textContent: '', addEventListener() {} }) };
    el['krok-knop'] = { hidden: false, textContent: '', addEventListener() {} };
    Krok.start(doc, { location: { search, host: 'tempel.jspr.media' } });
    return el;
  };
  const stuur = pagina(`?c=${C}&naar=${NAAR}&van=${ADRES}`);
  assert.deepEqual([stuur['krok-open'].hidden, stuur['krok-knop'].hidden], [false, true]);
  assert.ok(!stuur['krok-open-phantom'] || stuur['krok-open-phantom'].hidden, 'niet naar Phantom');
  assert.match(stuur['krok-open'].href, /&naar=/);
  assert.match(stuur['krok-uitleg'].textContent, /overboeking/);
  const koppel = pagina(`?c=${C}`);
  assert.deepEqual([koppel['krok-open'].hidden, koppel['krok-open-phantom'].hidden], [false, false]);
});

test('de deeplinks nemen naar en van mee', () => {
  const zoek = `?c=${C}&naar=${NAAR}&van=${ADRES}&max=4`;
  assert.equal(Krok.metamaskLink('tempel.jspr.media', C, null, { naar: NAAR, van: ADRES, max: 4 }), `https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html${zoek}`);
  assert.ok(decodeURIComponent(Krok.phantomLink('tempel.jspr.media', C, null, { naar: NAAR, van: ADRES, max: 4 })).includes(zoek));
});

test('krok.html: ?v= is de inhoud van krok.js, zodat MetaMask nooit een oud script draait', () => {
  const lees = (n) => fs.readFileSync(path.join(__dirname, '..', 'app', n), 'utf8');
  const v = require('node:crypto').createHash('sha256').update(lees('krok.js')).digest('hex').slice(0, 8);
  const gevonden = [...lees('krok.html').matchAll(/\/app\/(krok\.js|app\.css)(?:\?v=([0-9a-f]*))?"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(gevonden, [['app.css', v], ['krok.js', v]], `krok.js is gewijzigd: zet ?v=${v} in app/krok.html`);
});
