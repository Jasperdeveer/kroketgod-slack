// De MetaMask-hulp van Kroketpunt (KROK). De knop "Zet KROK in MetaMask" op de KROK-kaart in De Tempel (app/ik-tab.js)
// opent app/krok.html in de browser van de MetaMask-app, met het contract in ?c= en de eenmalige koppelcode in ?k=. Daar
// doet één knop de vragen aan MetaMask: verbinden, het netwerk Base Sepolia kiezen (of toevoegen als MetaMask het niet
// kent), de munt KROK toevoegen en, met een code, één bericht ondertekenen. Code, adres en handtekening gaan dan naar
// POST /app/munt/koppel (lib/muntkoppelcode.js, index.js muntKoppelViaMetaMask), en de wallet is gekoppeld. Kopiëren is
// niet nodig: dat werkt in de browser van MetaMask niet. Zonder code (of als koppelen mislukt) staat het adres er met een
// kopieerknop. Geen inline script (CSP), tekst alleen via textContent.
// Het pure deel draait ook in Node (lib/appkrok.test.js); NETWERK en MUNT moeten gelijk blijven aan lib/munt.js, CODE en
// koppelBericht aan lib/muntkoppelcode.js.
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
  const CODE = /^\d{1,6}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32}$/;

  function uitZoek(search, naam, vorm) {
    let w = null;
    try { w = new URLSearchParams(search || '').get(naam); } catch { w = null; }
    return w && vorm.test(w) ? w : null;
  }
  const contractUit = (search) => uitZoek(search, 'c', ADRES);
  const codeUit = (search) => uitZoek(search, 'k', CODE);

  const metamaskLink = (host, contract, code) => `https://metamask.app.link/dapp/${host}/app/krok.html?c=${contract}${code ? `&k=${code}` : ''}`;
  const koppelBericht = (code) => `De Tempel vraagt u deze wallet te koppelen aan uw kroketpunten (KROK). Ondertekenen kost niets.\n\nCode: ${code}`;
  const alsHex = (tekst) => '0x' + Array.from(new TextEncoder().encode(tekst), (b) => b.toString(16).padStart(2, '0')).join('');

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

  // Het bericht ondertekenen in MetaMask (een weigering gaat door naar de aanroeper), dan één POST. Wat de server zegt,
  // komt terug als { ok, tekst } zonder de codetekens van Slack.
  async function koppelVanuitMetaMask(eth, haal, { code, adres }) {
    const handtekening = await eth.request({ method: 'personal_sign', params: [alsHex(koppelBericht(code)), adres] });
    let r;
    try {
      r = await haal('/app/munt/koppel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, adres, handtekening }),
      });
    } catch {
      return { ok: false, tekst: 'Koppelen lukte niet: De Tempel is even niet te bereiken. Tik nog eens op de knop.' };
    }
    if (r.status === 429) return { ok: false, tekst: 'U hebt het te vaak geprobeerd. Wacht een minuut en tik dan nog eens op de knop.' };
    let u = null;
    try { u = await r.json(); } catch { u = null; }
    if (!r.ok || !u || typeof u.tekst !== 'string') return { ok: false, tekst: 'Koppelen lukte niet. Tik nog eens op de knop.' };
    return { ok: u.ok === true, tekst: u.tekst.replace(/`/g, '') };
  }

  function foutTekst(e) {
    if (e && e.code === 4001) return 'U hebt het in MetaMask geweigerd. Tik nog eens op de knop om het opnieuw te proberen.';
    return 'Dat lukte niet. Tik nog eens op de knop. Lukt het dan nog niet, gebruik dan de gegevens op de KROK-kaart in De Tempel.';
  }
  function ondertekenFout(e) {
    if (e && e.code === 4001) return 'U hebt het ondertekenen geweigerd, dus uw wallet is nog niet gekoppeld. Tik nog eens op de knop om te koppelen.';
    return 'Ondertekenen lukte niet, dus uw wallet is nog niet gekoppeld. Tik nog eens op de knop.';
  }

  // ── In de browser ───────────────────────────────────────────────────────────────────────────────────
  function start(doc, win) {
    const $ = (id) => doc.getElementById(id);
    const knop = $('krok-knop');
    const melding = $('krok-melding');
    const toon = (tekst) => { melding.textContent = tekst; melding.hidden = !tekst; };
    const handmatig = (aan) => { $('krok-handmatig').hidden = !aan; $('krok-tip').hidden = !aan; };

    const contract = contractUit(win.location.search);
    const code = codeUit(win.location.search);
    if (!contract) {
      knop.hidden = true;
      toon('Open deze pagina met de knop "Zet KROK in MetaMask" op de KROK-kaart in De Tempel.');
      return;
    }
    if (!win.ethereum || typeof win.ethereum.request !== 'function') {
      knop.hidden = true;
      $('krok-open').href = metamaskLink(win.location.host, contract, code);
      $('krok-open').hidden = false;
      toon('Deze pagina werkt in de MetaMask-app. Tik hieronder om hem daar te openen.');
      return;
    }

    let ingesteld = null; // { adres, toegevoegd } na de eerste geslaagde ronde: een tweede tik koppelt alleen nog
    let gekoppeld = false;
    knop.addEventListener('click', async () => {
      knop.disabled = true;
      toon('');
      try {
        if (!ingesteld) {
          ingesteld = await zetInMetaMask(win.ethereum, contract);
          $('krok-adres').textContent = ingesteld.adres || '';
          $('krok-klaar-regel').textContent = ingesteld.toegevoegd
            ? 'MetaMask staat op Base Sepolia en KROK staat bij uw tokens.'
            : 'MetaMask staat op Base Sepolia, maar KROK is niet toegevoegd. Tik nog eens op de knop om het opnieuw te proberen.';
          if (!ingesteld.toegevoegd) ingesteld = null;
          $('krok-klaar').hidden = false;
        }
        if (ingesteld && ingesteld.adres && code && !gekoppeld) {
          const regel = $('krok-koppel-regel');
          regel.hidden = false;
          regel.textContent = 'Nu koppelen: MetaMask vraagt u een bericht te ondertekenen. Dat kost niets.';
          let u;
          try { u = await koppelVanuitMetaMask(win.ethereum, win.fetch.bind(win), { code, adres: ingesteld.adres }); }
          catch (e) { u = { ok: false, tekst: ondertekenFout(e) }; }
          gekoppeld = u.ok;
          regel.textContent = u.ok ? `${u.tekst} U kunt terug naar De Tempel.` : u.tekst;
          handmatig(!u.ok);
          if (u.ok) knop.hidden = true;
        } else if (ingesteld) {
          handmatig(!gekoppeld);
        }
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

  return { NETWERK, MUNT, KETEN_HEX, CODE, contractUit, codeUit, metamaskLink, koppelBericht, zetInMetaMask, koppelVanuitMetaMask, foutTekst, ondertekenFout, start };
}));
