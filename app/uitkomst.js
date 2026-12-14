// De Tempel 3 (F5): de uitkomst van een actie blijft in de tegel staan. Na elke uitslag bewaart de app per actie de laatste
// uitkomst ({ tekst, toon, tijd }, in localStorage kg_uitkomst met de Amsterdamse dag erbij: een nieuwe dag begint
// leeg), en Vandaag ("Uw beurt") en Spelen zetten er een korte regel onder de tegel van ("Gewonnen · +3", "Verloren · −2",
// "Gedaan"). Een tegel die uit de beurt valt omdat de daglimiet op is, blijft zo als "gedaan" staan.
// De sleutel van een uitkomst is de id van de definitie (acties.js) die de actie opent, anders knop:<action_id>; zo
// hoort een duel vanaf Vandaag (open_duel) en vanaf Spelen (duel) bij dezelfde tegel.
// Het pure deel (uitkomstVan, lees, metUitkomst, regelHtml, sleutelVoorKnop, tegelVoor, voorTegels) draait ook in Node
// (lib/appactievel.test.js). regelHtml is de enige plek die de regel tekent: elke tab (ook Spelen na F6) gebruikt hem.
// Beveiliging: alle tekst door esc(); geen style=. kg_uitkomst staat in VAN_HET_LID (app.js): weg bij uitloggen.
// Laadt na opmaak.js.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js')) : fabriek(root.Opmaak);
  if (node) module.exports = api;
  else root.Uitkomst = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak) {
  'use strict';

  const { esc } = Opmaak;
  const SLEUTEL = 'kg_uitkomst';
  const TONEN = ['winst', 'verlies', 'neutraal'];
  const AMS = 'Europe/Amsterdam';
  const dagVan = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: AMS, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  const getal = (n) => typeof n === 'number' && Number.isFinite(n);

  // Van de toon van de uitslag (Uitslag.toon: { soort: feest|somber|neutraal, verschil }) naar de regel. Alleen een echt
  // spel (Uitslag.isSpel: duel, roof, troon uitdagen, offer, de weekvijand) wint of verliest; de rest is gedaan, ook
  // als het een punt kostte (een gunst, een anonieme fluistering).
  function uitkomstVan({ spel = false, soort = 'neutraal', verschil = 0 } = {}) {
    const n = getal(verschil) ? verschil : 0;
    if (spel && soort === 'feest' && n > 0) return { tekst: `Gewonnen · +${n}`, toon: 'winst' };
    if (spel && soort === 'somber' && n < 0) return { tekst: `Verloren · −${-n}`, toon: 'verlies' };
    if (spel && soort === 'raak') return { tekst: 'Raak', toon: 'neutraal' }; // een klap op de eindbaas (Uitslag.toonNaKlap)
    return { tekst: 'Gedaan', toon: 'neutraal' };
  }

  // Eén bewaarde uitkomst, veld voor veld; wat niet klopt is null.
  function schoon(u) {
    if (!u || typeof u !== 'object' || typeof u.tekst !== 'string' || !u.tekst || !TONEN.includes(u.toon) || !getal(u.tijd)) return null;
    const uit = { tekst: u.tekst.slice(0, 80), toon: u.toon, tijd: u.tijd };
    const t = u.tegel;
    if (t && typeof t === 'object' && typeof t.actie === 'string' && t.actie && typeof t.tekst === 'string') {
      uit.tegel = { actie: t.actie, tekst: t.tekst.slice(0, 120) };
    }
    return uit;
  }

  function ontleed(ruw) {
    if (typeof ruw !== 'string') return ruw && typeof ruw === 'object' ? ruw : null;
    try { return JSON.parse(ruw); } catch (e) { return null; }
  }

  // De uitkomsten van vandaag (Amsterdam) uit wat er bewaard staat (tekst of object): { [sleutel]: uitkomst }.
  function lees(ruw, nu = Date.now()) {
    const o = ontleed(ruw);
    if (!o || o.dag !== dagVan(nu) || !o.items || typeof o.items !== 'object') return {};
    const uit = {};
    for (const [k, v] of Object.entries(o.items)) {
      const u = schoon(v);
      if (u) uit[k] = u;
    }
    return uit;
  }

  // Wat er na een nieuwe uitkomst bewaard wordt: { dag, items }. Een andere dag begint opnieuw.
  function metUitkomst(ruw, sleutel, uitkomst, nu = Date.now()) {
    const items = { ...lees(ruw, nu) };
    const u = schoon(uitkomst);
    if (u && sleutel) items[String(sleutel)] = u;
    return { dag: dagVan(nu), items };
  }

  // De regel onder een tegel, of '' als er geen uitkomst is.
  function regelHtml(u) {
    if (!u || typeof u !== 'object' || typeof u.tekst !== 'string' || !u.tekst) return '';
    const toon = TONEN.includes(u.toon) ? u.toon : 'neutraal';
    return `<span class="uk-regel uk-regel--${toon}">${esc(u.tekst)}</span>`;
  }

  // De sleutel van een Home-knop: de id van de definitie die hem opent (Acties.plekVan), anders knop:<id>.
  function sleutelVoorKnop(actionId, Acties) {
    const d = Acties && typeof Acties.plekVan === 'function' ? Acties.plekVan(`knop:${actionId}`) : null;
    return d ? d.id : `knop:${actionId}`;
  }

  // De tegel van Vandaag waar deze uitkomst bij hoort: de actie uit de beurt van vóór de tik met dezelfde sleutel, of
  // null. Alleen zo'n tegel blijft staan als hij daarna uit de beurt valt (de daglimiet is op).
  function tegelVoor(sleutel, acties, sleutelVan) {
    for (const a of Array.isArray(acties) ? acties : []) {
      if (a && a.action_id && sleutelVan(a.action_id) === sleutel) return { actie: String(a.action_id), tekst: String(a.tekst || a.action_id) };
    }
    return null;
  }

  // Voor Vandaag: { [action_id]: uitkomst } voor elke knop van de beurt met een uitkomst van vandaag, plus (met geest:
  // true) de tegel van een uitkomst wiens knop intussen uit de beurt viel.
  function voorTegels(items, acties, sleutelVan) {
    const uit = {};
    const lijst = (Array.isArray(acties) ? acties : []).filter((a) => a && a.action_id);
    for (const a of lijst) {
      const u = items && items[sleutelVan(a.action_id)];
      if (u) uit[a.action_id] = u;
    }
    // Een geest alleen als geen knop van de beurt die uitkomst al draagt (dezelfde actie kan onder een andere knop terug zijn).
    const gedragen = new Set(lijst.map((a) => sleutelVan(a.action_id)));
    for (const [k, u] of Object.entries(items || {})) {
      const t = u && u.tegel;
      if (!t || gedragen.has(k) || Object.hasOwn(uit, t.actie) || lijst.some((a) => a.action_id === t.actie)) continue;
      uit[t.actie] = { ...u, geest: true };
    }
    return uit;
  }

  const api = { SLEUTEL, uitkomstVan, lees, metUitkomst, regelHtml, sleutelVoorKnop, tegelVoor, voorTegels, dagVan };
  if (typeof document === 'undefined') return api;

  // ── In de browser: localStorage en het bericht 'tempel:uitkomst' (Vandaag en Spelen tekenen dan opnieuw) ──
  function alle(nu = Date.now()) {
    try { return lees(localStorage.getItem(SLEUTEL), nu); } catch (e) { return {}; }
  }
  function bewaar(sleutel, uitkomst, nu = Date.now()) {
    try { localStorage.setItem(SLEUTEL, JSON.stringify(metUitkomst(localStorage.getItem(SLEUTEL), sleutel, uitkomst, nu))); } catch (e) { /* vol of privé: dan niet */ }
    try { document.dispatchEvent(new Event('tempel:uitkomst')); } catch (e) { /* geen document */ }
  }

  return { ...api, alle, bewaar };
}));
