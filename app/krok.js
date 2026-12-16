// De MetaMask-hulp van Kroketpunt (KROK). De knop "Zet KROK in MetaMask" op de KROK-kaart in De Tempel (app/ik-tab.js)
// opent app/krok.html in de browser van de MetaMask-app, met het contract in ?c=. Daar doet één knop drie vragen aan
// MetaMask: verbinden, het netwerk Base Sepolia kiezen (of toevoegen als MetaMask het niet kent) en de munt KROK
// toevoegen. Daarna staat het MetaMask-adres op de pagina met een kopieerknop, om in De Tempel te koppelen.
// Niets gaat naar de server; de pagina leest alleen ?c=. Geen inline script (CSP), tekst alleen via textContent.
// Het pure deel draait ook in Node (lib/appkrok.test.js); NETWERK en MUNT moeten gelijk blijven aan lib/munt.js.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = fabriek();
  if (node) module.exports = api;
  else root.Krok = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NETWERK = { id: 84532, naam: 'Base Sepolia', rpc: 'https://sepolia.base.org', verkenner: 'https://sepolia.basescan.org', valuta: 'ETH' };
  const MUNT = { symbool: 'KROK', decimalen: 0 };
  const KETEN_HEX = '0x' + NETWERK.id.toString(16);
  const ADRES = /^0x[0-9a-fA-F]{40}$/;

  function contractUit(search) {
    let c = null;
    try { c = new URLSearchParams(search || '').get('c'); } catch { c = null; }
    return c && ADRES.test(c) ? c : null;
  }

  const metamaskLink = (host, contract) => `https://metamask.app.link/dapp/${host}/app/krok.html?c=${contract}`;

  // MetaMask kent het netwerk niet: 4902, op de telefoon soms verpakt in een -32603.
  const onbekendNetwerk = (e) => !!e && (e.code === 4902 || !!(e.data && e.data.originalError && e.data.originalError.code === 4902));

  // De drie vragen, op volgorde. Een weigering (4001) of andere fout gaat door naar de aanroeper.
  async function zetInMetaMask(eth, contract) {
    const accounts = await eth.request({ method: 'eth_requestAccounts' });
    try {
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: KETEN_HEX }] });
    } catch (e) {
      if (!onbekendNetwerk(e)) throw e;
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: KETEN_HEX, chainName: NETWERK.naam, nativeCurrency: { name: 'Ether', symbol: NETWERK.valuta, decimals: 18 },
          rpcUrls: [NETWERK.rpc], blockExplorerUrls: [NETWERK.verkenner],
        }],
      });
    }
    const toegevoegd = await eth.request({
      method: 'wallet_watchAsset',
      params: { type: 'ERC20', options: { address: contract, symbol: MUNT.symbool, decimals: MUNT.decimalen } },
    });
    const adres = Array.isArray(accounts) && typeof accounts[0] === 'string' && ADRES.test(accounts[0]) ? accounts[0] : null;
    return { adres, toegevoegd: toegevoegd !== false };
  }

  function foutTekst(e) {
    if (e && e.code === 4001) return 'U hebt het in MetaMask geweigerd. Tik nog eens op de knop om het opnieuw te proberen.';
    return 'Dat lukte niet. Tik nog eens op de knop. Lukt het dan nog niet, gebruik dan de gegevens op de KROK-kaart in De Tempel.';
  }

  // ── In de browser ───────────────────────────────────────────────────────────────────────────────────
  function start(doc, win) {
    const $ = (id) => doc.getElementById(id);
    const knop = $('krok-knop');
    const open = $('krok-open');
    const melding = $('krok-melding');
    const klaar = $('krok-klaar');
    const toon = (tekst) => { melding.textContent = tekst; melding.hidden = !tekst; };

    const contract = contractUit(win.location.search);
    if (!contract) {
      knop.hidden = true;
      toon('Open deze pagina met de knop "Zet KROK in MetaMask" op de KROK-kaart in De Tempel.');
      return;
    }
    if (!win.ethereum || typeof win.ethereum.request !== 'function') {
      knop.hidden = true;
      open.href = metamaskLink(win.location.host, contract);
      open.hidden = false;
      toon('Deze pagina werkt in de MetaMask-app. Tik hieronder om hem daar te openen.');
      return;
    }
    knop.addEventListener('click', async () => {
      knop.disabled = true;
      toon('');
      try {
        const u = await zetInMetaMask(win.ethereum, contract);
        $('krok-adres').textContent = u.adres || '';
        $('krok-kopieer').hidden = !u.adres;
        $('krok-klaar-regel').textContent = u.toegevoegd
          ? 'Klaar. MetaMask staat op Base Sepolia en KROK staat bij uw tokens.'
          : 'MetaMask staat op Base Sepolia, maar KROK is niet toegevoegd. Tik nog eens op de knop om het opnieuw te proberen.';
        klaar.hidden = false;
      } catch (e) {
        toon(foutTekst(e));
      } finally {
        knop.disabled = false;
      }
    });
    $('krok-kopieer').addEventListener('click', async () => {
      const adres = $('krok-adres').textContent;
      try { await win.navigator.clipboard.writeText(adres); $('krok-kopieer').textContent = 'Gekopieerd'; }
      catch { toon('Kopiëren lukte niet. Houd het adres ingedrukt om het te kopiëren.'); }
    });
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start(document, window));
    else start(document, window);
  }

  return { NETWERK, MUNT, KETEN_HEX, contractUit, metamaskLink, zetInMetaMask, foutTekst, start };
}));
