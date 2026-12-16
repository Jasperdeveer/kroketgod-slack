// De wallet-hulp van Kroketpunt (KROK). De knop "Zet KROK in Phantom" op de KROK-kaart in De Tempel (app/ik-tab.js) opent
// app/krok.html in de browser van de Phantom-app, met de eenmalige koppelcode in ?k=. Eén knop verbindt, laat het lid één
// bericht ondertekenen en koppelt de wallet (POST /app/munt/koppel, lib/muntkoppelcode.js, index.js muntKoppelViaKnop).
// Meer vraagt de pagina niet: Phantom toont KROK vanzelf zodra het lid daar Base Sepolia aanzet (de pagina legt uit hoe),
// en kent geen verzoek om een munt toe te voegen. Lukt koppelen niet, dan staat het adres er om met de hand te koppelen.
// Geen inline script (CSP), tekst alleen via textContent. Het pure deel draait ook in Node (lib/appkrok.test.js);
// CODE en koppelBericht moeten gelijk blijven aan lib/muntkoppelcode.js.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = fabriek();
  if (node) module.exports = api;
  else root.Krok = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ADRES = /^0x[0-9a-fA-F]{40}$/;
  const CODE = /^\d{1,6}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32}$/;

  function codeUit(search) {
    let w = null;
    try { w = new URLSearchParams(search || '').get('k'); } catch { w = null; }
    return w && CODE.test(w) ? w : null;
  }

  const phantomLink = (host, code) => `https://phantom.com/ul/browse/${encodeURIComponent(`https://${host}/app/krok.html?k=${code}`)}?ref=${encodeURIComponent(`https://${host}`)}`;

  // De wallet van Phantom, of null in een andere browser. Phantom zet zich ook op window.ethereum, maar daar kan een
  // andere wallet voor gaan.
  function phantomUit(win) {
    const p = (win.phantom && win.phantom.ethereum) || win.ethereum;
    return p && p.isPhantom && typeof p.request === 'function' ? p : null;
  }

  const koppelBericht = (code) => `De Tempel vraagt u deze wallet te koppelen aan uw kroketpunten (KROK). Ondertekenen kost niets.\n\nCode: ${code}`;
  const alsHex = (tekst) => '0x' + Array.from(new TextEncoder().encode(tekst), (b) => b.toString(16).padStart(2, '0')).join('');

  // Een fout van Phantom in gewone taal, met wat Phantom zelf zei erachter (hoogstens 160 tekens).
  function foutTekst(wat, e) {
    if (e && e.code === 4001) return 'U hebt het in Phantom geweigerd. Tik nog eens op de knop om uw wallet te koppelen.';
    const zei = [e && e.code, e && e.message].filter((x) => x !== undefined && x !== null && x !== '').join(' ').slice(0, 160);
    return `${wat} lukte niet. Tik nog eens op de knop.${zei ? ` (Phantom: ${zei})` : ''}`;
  }

  // Eén POST. Wat de server zegt, komt terug als { ok, tekst } zonder de codetekens van Slack.
  async function stuur(haal, inhoud) {
    let r;
    try {
      r = await haal('/app/munt/koppel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inhoud) });
    } catch {
      return { ok: false, tekst: 'Koppelen lukte niet: De Tempel is even niet te bereiken. Tik nog eens op de knop.' };
    }
    if (r.status === 429) return { ok: false, tekst: 'U hebt het te vaak geprobeerd. Wacht een minuut en tik dan nog eens op de knop.' };
    let u = null;
    try { u = await r.json(); } catch { u = null; }
    if (!r.ok || !u || typeof u.tekst !== 'string') return { ok: false, tekst: 'Koppelen lukte niet. Tik nog eens op de knop.' };
    return { ok: u.ok === true, tekst: u.tekst.replace(/`/g, '') };
  }

  // Verbinden, ondertekenen, koppelen. Geeft { adres (of null), gekoppeld, tekst }.
  async function koppel(eth, haal, code) {
    let adres = null;
    let wat = 'Verbinden';
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' });
      const eerste = Array.isArray(accounts) ? accounts[0] : null;
      if (typeof eerste !== 'string' || !ADRES.test(eerste)) throw new Error('geen adres');
      adres = eerste;
      wat = 'Ondertekenen';
      const handtekening = await eth.request({ method: 'personal_sign', params: [alsHex(koppelBericht(code)), adres] });
      const u = await stuur(haal, { code, adres, handtekening });
      return { adres, gekoppeld: u.ok, tekst: u.tekst };
    } catch (e) {
      return { adres, gekoppeld: false, tekst: foutTekst(wat, e) };
    }
  }

  // ── In de browser ───────────────────────────────────────────────────────────────────────────────────
  function start(doc, win) {
    const $ = (id) => doc.getElementById(id);
    const knop = $('krok-knop');
    const toon = (tekst) => { $('krok-melding').textContent = tekst; $('krok-melding').hidden = !tekst; };

    const code = codeUit(win.location.search);
    const eth = phantomUit(win);
    if (!code || !eth) {
      knop.hidden = true;
      if (code) $('krok-open').href = phantomLink(win.location.host, code);
      $('krok-open').hidden = !code;
      toon(code ? 'Deze pagina werkt in de Phantom-app. Tik op de knop om hem daar te openen.' : 'Open deze pagina met de knop "Zet KROK in Phantom" op de KROK-kaart in De Tempel.');
      return;
    }

    knop.addEventListener('click', async () => {
      knop.disabled = true;
      toon('');
      const u = await koppel(eth, win.fetch.bind(win), code);
      knop.disabled = false;
      knop.hidden = u.gekoppeld;
      toon(u.tekst);
      $('krok-phantom').hidden = !u.gekoppeld;
      $('krok-adres').textContent = u.adres || '';
      $('krok-handmatig').hidden = u.gekoppeld || !u.adres;
    });
    $('krok-kopieer').addEventListener('click', async () => {
      try { await win.navigator.clipboard.writeText($('krok-adres').textContent); $('krok-kopieer').textContent = 'Gekopieerd'; }
      catch { toon('Kopiëren lukte niet. Houd het adres ingedrukt om het te kopiëren.'); }
    });
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start(document, window));
    else start(document, window);
  }

  return { CODE, codeUit, phantomLink, phantomUit, koppelBericht, koppel, start };
}));
