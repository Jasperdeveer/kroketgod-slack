// De wallet-hulp van Kroketpunt (KROK). De knoppen "Zet KROK in Phantom" en "Zet KROK in MetaMask" op de KROK-kaart in
// De Tempel (app/ik-tab.js) openen app/krok.html in de browser van die app, met het contract in ?c= en de eenmalige
// koppelcode in ?k=. In Phantom verbindt en koppelt de knop alleen: Phantom toont KROK vanzelf zodra het lid daar Base
// Sepolia aanzet (de pagina legt uit hoe), en kent geen verzoek om een munt toe te voegen. In MetaMask loopt één
// knop alle stappen af (doorloop): verbinden, met een code één bericht ondertekenen en koppelen (POST
// /app/munt/koppel, lib/muntkoppelcode.js, index.js muntKoppelViaMetaMask), het netwerk Base Sepolia kiezen of toevoegen,
// en de munt KROK toevoegen. Koppelen gaat voor: MetaMask weigert de munt als in de wallet zelf een ander netwerk
// aanstaat dan de pagina koos (MetaMask/metamask-mobile#40155), en dat mag het koppelen niet tegenhouden. En het weigert
// elke handtekening op een netwerk dat de pagina eerder zelf toevoegde (#40127): dan verbindt de pagina opnieuw. Een tweede tik
// doet alleen wat nog niet lukte. Bij een fout staat erbij wat MetaMask zei. Koppelt het niet, dan staat het adres er met
// een kopieerknop (die werkt niet in elke versie van MetaMask).
// Overboeken: met ?naar= en ?van= (de knop Stuur op de kaart Overboeken) kiest het lid een aantal en zet de pagina de
// overboeking klaar (stuurKrok); het lid bevestigt in de wallet-app. Er gaat alleen iets uit als de wallet echt op Base
// Sepolia staat en de gekoppelde wallet verbonden is.
// Geen inline script (CSP), tekst alleen via textContent. Het pure deel draait ook in Node (lib/appkrok.test.js);
// NETWERK en MUNT moeten gelijk blijven aan lib/munt.js, CODE en koppelBericht aan lib/muntkoppelcode.js.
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
  // Een overboeking klaarzetten: naar wie, vanuit welke (gekoppelde) wallet, en hoeveel er vandaag nog mag (?max=, zonder
  // geldig getal de daggrens; de server telt zelf en draait terug wat te veel is). Anders null.
  function stuurUit(search) {
    const naar = uitZoek(search, 'naar', ADRES);
    const van = uitZoek(search, 'van', ADRES);
    return naar && van ? { naar, van, max: bedragUit(uitZoek(search, 'max', /^\d{1,2}$/) || '') || DAGGRENS } : null;
  }

  const zoekdeel = (contract, code, stuur) => `?c=${contract}${code ? `&k=${code}` : ''}${stuur ? `&naar=${stuur.naar}&van=${stuur.van}&max=${stuur.max}` : ''}`;

  const metamaskLink = (host, contract, code, stuur) => `https://metamask.app.link/dapp/${host}/app/krok.html${zoekdeel(contract, code, stuur)}`;
  const phantomLink = (host, contract, code, stuur) => {
    const pagina = `https://${host}/app/krok.html${zoekdeel(contract, code, stuur)}`;
    return `https://phantom.com/ul/browse/${encodeURIComponent(pagina)}?ref=${encodeURIComponent(`https://${host}`)}`;
  };

  // De wallet-app waarin de pagina draait: { eth, app }, of null in een gewone browser. Phantom zet zich ook op
  // window.ethereum, maar daar kan een andere wallet voor gaan.
  function walletUit(win) {
    const p = win.phantom && win.phantom.ethereum;
    const eth = p && p.isPhantom ? p : win.ethereum;
    if (!eth || typeof eth.request !== 'function') return null;
    return { eth, app: eth.isPhantom ? 'Phantom' : 'MetaMask' };
  }

  const koppelBericht = (code) => `De Tempel vraagt u deze wallet te koppelen aan uw kroketpunten (KROK). Ondertekenen kost niets.\n\nCode: ${code}`;
  const alsHex = (tekst) => '0x' + Array.from(new TextEncoder().encode(tekst), (b) => b.toString(16).padStart(2, '0')).join('');

  // MetaMask kent het netwerk niet: 4902, op de telefoon soms verpakt in een -32603.
  const onbekendNetwerk = (e) => !!e && (e.code === 4902 || !!(e.data && e.data.originalError && e.data.originalError.code === 4902));

  async function verbind(eth) {
    const accounts = await eth.request({ method: 'eth_requestAccounts' });
    const adres = Array.isArray(accounts) ? accounts[0] : null;
    if (typeof adres !== 'string' || !ADRES.test(adres)) throw new Error('geen adres');
    return adres;
  }

  // MetaMask kent voor dit netwerk geen toegestaan account ("must provide an Ethereum address"), ook al is er verbonden.
  const geenToestemming = (e) => !!e && e.code === -32602 && /Ethereum address/i.test(e.message || '');

  async function trekIn(eth) {
    try { await eth.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }); } catch { /* dan blijft de oude verbinding */ }
  }
  async function verbindOpnieuw(eth) {
    await trekIn(eth);
    return verbind(eth);
  }

  async function kiesNetwerk(eth) {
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
  }

  async function voegMuntToe(eth, contract) {
    const ja = await eth.request({
      method: 'wallet_watchAsset',
      params: { type: 'ERC20', options: { address: contract, symbol: MUNT.symbool, decimals: MUNT.decimalen } },
    });
    if (ja === false) throw new Error('niet toegevoegd');
  }

  // Het bericht ondertekenen in de wallet-app (een weigering gaat door naar de aanroeper), dan één POST. Wat de server zegt,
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

  const geweigerd = (e) => !!e && e.code === 4001;
  const STAPPEN = {
    verbinden: ['Verbinden', 'om te verbinden'],
    koppelen: ['Ondertekenen', 'om uw wallet te koppelen'],
    netwerk: ['Het netwerk Base Sepolia kiezen', 'om het netwerk te kiezen'],
    munt: ['KROK toevoegen', 'om KROK toe te voegen'],
    versturen: ['Versturen', 'om over te boeken'],
  };

  // Een fout { stap, e } in gewone taal, met wat de wallet-app zelf zei erachter (hoogstens 160 tekens).
  function foutTekst({ stap, e }, app = 'MetaMask') {
    const [wat, waarvoor] = STAPPEN[stap];
    if (geweigerd(e)) return `U hebt het in ${app} geweigerd. Tik nog eens op de knop ${waarvoor}.`;
    const zei = [e && e.code, e && e.message].filter((x) => x !== undefined && x !== null && x !== '').join(' ').slice(0, 160);
    const raad = stap === 'munt' && /not supported on this network/i.test(zei)
      ? 'In de wallet zelf staat nog een ander netwerk aan. Ga in MetaMask naar uw tokens, tik op "Popular networks", dan "Custom", en kies Base Sepolia. Staat KROK daar al, dan bent u klaar. Anders: kom terug en tik nog eens op de knop.'
      : 'Tik nog eens op de knop.';
    return `${wat} lukte niet. ${raad}${zei ? ` (${app}: ${zei})` : ''}`;
  }

  // Alle stappen, op volgorde. `staat` is de uitkomst van de vorige tik: wat toen lukte, gebeurt niet nog eens. Geeft
  // { adres, gekoppeld, koppelTekst, netwerk, munt, fout: null | { stap, e } }. Een weigering van het lid stopt de ronde;
  // lukt koppelen om een andere reden niet, dan gaan netwerk en munt door.
  async function doorloop(eth, haal, { contract, code, staat, app = 'MetaMask' }) {
    const s = { adres: null, gekoppeld: false, koppelTekst: '', netwerk: false, munt: false, ...staat, fout: null };
    const probeer = async (stap, doe) => {
      try { await doe(); return true; } catch (e) { s.fout = { stap, e }; return false; }
    };
    if (!(await probeer('verbinden', async () => { s.adres = await verbind(eth); }))) return s;
    if (code && !s.gekoppeld) {
      const gelukt = await probeer('koppelen', async () => {
        const koppel = () => koppelVanuitMetaMask(eth, haal, { code, adres: s.adres });
        let u;
        try { u = await koppel(); } catch (e) {
          if (!geenToestemming(e)) throw e;
          s.adres = await verbindOpnieuw(eth);
          u = await koppel();
        }
        s.gekoppeld = u.ok;
        s.koppelTekst = u.tekst;
      });
      if (!gelukt) {
        if (geweigerd(s.fout.e)) { s.koppelTekst = ''; return s; }
        s.koppelTekst = foutTekst(s.fout, app);
        s.fout = null;
      }
    }
    if (app === 'Phantom') return s;
    // Het netwerk altijd opnieuw: na een wissel in MetaMask staat de pagina anders nog verkeerd. Staat het al goed, dan
    // vraagt MetaMask niets.
    s.netwerk = await probeer('netwerk', () => kiesNetwerk(eth));
    if (s.netwerk && !s.munt) s.munt = await probeer('munt', () => voegMuntToe(eth, contract));
    return s;
  }

  // ── Overboeken ──
  const DAGGRENS = 10; // lib/muntoverboeking.js DAGGRENS (een test kijkt)
  const kroketpunten = (n) => `${n} ${n === 1 ? 'kroketpunt' : 'kroketpunten'}`;
  const kort = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

  function bedragUit(tekst, max = DAGGRENS) {
    const s = String(tekst).trim();
    const n = /^\d{1,2}$/.test(s) ? Number(s) : 0;
    return n >= 1 && n <= max ? n : null;
  }

  // transfer(address,uint256): KROK heeft 0 decimalen, dus het aantal is het bedrag.
  const stuurData = (naar, bedrag) => '0xa9059cbb' + naar.slice(2).toLowerCase().padStart(64, '0') + bedrag.toString(16).padStart(64, '0');

  // Eén overboeking. Geeft { ok, tekst }. Alleen als de wallet-app zegt dat zij voor dit netwerk geen toestemming heeft
  // (er is dan niets verstuurd), verbindt de pagina opnieuw en vraagt zij het nog één keer; na elke andere fout nooit.
  async function stuurKrok(eth, { contract, naar, van, bedrag }, app = 'MetaMask') {
    let stap = 'verbinden';
    const zelfde = (a) => typeof a === 'string' && a.toLowerCase() === van.toLowerCase();
    const poging = async (accounts) => {
      const from = accounts.find(zelfde);
      if (!from) {
        return { ok: false, tekst: `Dit is niet de wallet die aan uw kroketpunten is gekoppeld (${kort(van)}). Kies die wallet in ${app}, of tik in De Tempel op de KROK-kaart op "Zet KROK in ${app}" om deze te koppelen.` };
      }
      stap = 'netwerk';
      await kiesNetwerk(eth);
      if (String(await eth.request({ method: 'eth_chainId' })).toLowerCase() !== KETEN_HEX) {
        return { ok: false, tekst: `Er is niets verstuurd: ${app} staat nog op een ander netwerk. Kies in ${app} het netwerk Base Sepolia en tik nog eens op de knop.` };
      }
      stap = 'versturen';
      await eth.request({ method: 'eth_sendTransaction', params: [{ from, to: contract, value: '0x0', data: stuurData(naar, bedrag), chainId: KETEN_HEX }] });
      return { ok: true, tekst: `${kroketpunten(bedrag)} onderweg naar ${kort(naar)}. Binnen een paar minuten staat het in De Tempel. U kunt terug.` };
    };
    const rekeningen = async () => {
      const a = await eth.request({ method: 'eth_requestAccounts' });
      return Array.isArray(a) ? a : [];
    };
    try {
      try { return await poging(await rekeningen()); } catch (e) {
        if (stap !== 'versturen' || !geenToestemming(e)) throw e;
        await trekIn(eth);
        stap = 'verbinden';
        return await poging(await rekeningen());
      }
    } catch (e) {
      return { ok: false, tekst: foutTekst({ stap, e }, app) };
    }
  }

  const UITLEG = {
    Phantom: 'Eén tik koppelt deze wallet aan uw kroketpunten. Phantom vraagt u om te verbinden en om één bericht te ondertekenen. Het kost niets.',
    MetaMask: 'Eén tik koppelt deze wallet aan uw kroketpunten en zet het netwerk Base Sepolia en de munt Kroketpunt (KROK) in MetaMask. MetaMask vraagt u een paar keer om te bevestigen. Het kost niets.',
  };

  // ── In de browser ───────────────────────────────────────────────────────────────────────────────────
  function start(doc, win) {
    const $ = (id) => doc.getElementById(id);
    const knop = $('krok-knop');
    const melding = $('krok-melding');
    const toon = (tekst) => { melding.textContent = tekst; melding.hidden = !tekst; };
    const handmatig = (aan) => { $('krok-handmatig').hidden = !aan; $('krok-tip').hidden = !aan; };

    const contract = contractUit(win.location.search);
    const code = codeUit(win.location.search);
    const stuur = stuurUit(win.location.search);
    if (!contract) {
      knop.hidden = true;
      toon('Open deze pagina met de knop op de KROK-kaart in De Tempel.');
      return;
    }
    const wallet = walletUit(win);
    if (!wallet) {
      knop.hidden = true;
      $('krok-open-phantom').href = phantomLink(win.location.host, contract, code, stuur);
      $('krok-open').href = metamaskLink(win.location.host, contract, code, stuur);
      $('krok-open').hidden = false;
      if (stuur) {
        $('krok-titel').textContent = '🪙 KROK overboeken';
        $('krok-uitleg').textContent = `Deze pagina zet een overboeking klaar naar ${kort(stuur.naar)}.`;
        toon('Overboeken gaat in MetaMask. Tik op de knop om de pagina daar te openen.');
        return;
      }
      $('krok-open-phantom').hidden = false;
      toon('Deze pagina werkt in uw wallet-app. Open hem daar met een van de knoppen.');
      return;
    }
    const { eth, app } = wallet;
    if (stuur) { startStuur({ $, doc, eth, app, contract, stuur, toon }); return; }
    const inPhantom = app === 'Phantom';
    doc.title = `KROK in ${app}`;
    $('krok-titel').textContent = `🪙 KROK in ${app}`;
    $('krok-uitleg').textContent = UITLEG[app];
    knop.textContent = `Zet KROK in ${app}`;

    let staat;
    knop.addEventListener('click', async () => {
      knop.disabled = true;
      toon('');
      try { staat = await doorloop(eth, win.fetch.bind(win), { contract, code, staat, app }); } finally { knop.disabled = false; }
      const klaar = inPhantom || (staat.netwerk && staat.munt);
      $('krok-klaar').hidden = !staat.adres;
      $('krok-adres').textContent = staat.adres || '';
      $('krok-koppel-regel').textContent = staat.koppelTekst;
      $('krok-koppel-regel').hidden = !staat.koppelTekst;
      $('krok-klaar-regel').textContent = klaar && !inPhantom ? `MetaMask staat op Base Sepolia en KROK staat bij uw tokens.${staat.gekoppeld ? ' U kunt terug naar De Tempel.' : ''}` : '';
      $('krok-klaar-regel').hidden = !klaar || inPhantom;
      $('krok-phantom').hidden = !(inPhantom && staat.gekoppeld);
      handmatig(!!staat.adres && !staat.gekoppeld);
      if (staat.fout) toon(foutTekst(staat.fout, app));
      knop.hidden = klaar && staat.gekoppeld;
    });
    $('krok-kopieer').addEventListener('click', async () => {
      const adres = $('krok-adres').textContent;
      try { await win.navigator.clipboard.writeText(adres); $('krok-kopieer').textContent = 'Gekopieerd'; }
      catch { toon('Kopiëren lukte niet. Houd het adres ingedrukt om het te kopiëren.'); }
    });
  }

  function startStuur({ $, doc, eth, app, contract, stuur, toon }) {
    const knop = $('krok-knop');
    doc.title = 'KROK overboeken';
    $('krok-titel').textContent = '🪙 KROK overboeken';
    const mag = `U kunt vandaag nog ${kroketpunten(stuur.max)} overboeken.`;
    $('krok-uitleg').textContent = `Naar ${kort(stuur.naar)}. ${mag} Kies hoeveel; daarna bevestigt u het in ${app}.`;
    $('krok-bedrag').max = String(stuur.max);
    $('krok-stuur').hidden = false;
    knop.textContent = 'Stuur KROK';
    knop.addEventListener('click', async () => {
      const bedrag = bedragUit($('krok-bedrag').value, stuur.max);
      if (!bedrag) { toon(`${mag} ${stuur.max === 1 ? 'Vul 1 in.' : `Vul een heel getal in van 1 tot en met ${stuur.max}.`}`); return; }
      knop.disabled = true;
      toon('');
      const u = await stuurKrok(eth, { contract, ...stuur, bedrag }, app);
      knop.disabled = false;
      knop.hidden = u.ok;
      $('krok-stuur').hidden = u.ok;
      toon(u.tekst);
    });
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start(document, window));
    else start(document, window);
  }

  return { NETWERK, MUNT, KETEN_HEX, CODE, contractUit, codeUit, metamaskLink, phantomLink, walletUit, koppelBericht, koppelVanuitMetaMask, doorloop, foutTekst, stuurUit, stuurData, bedragUit, stuurKrok, DAGGRENS, start };
}));
