// De Tempel 2.0: het register van schermen (één definitie per commando of Home-knop) en het vangnet dat laat zien wat
// nog geen eigen scherm heeft. De definities komen in Taak 12 t/m 14; hier alleen de vorm en het vangnet.
// Een definitie: { id, titel, icoon, tab, sectie, sleutels: ['cmd:duel', 'knop:open_duel', 'menu:casino'], velden: [...],
//   naar(waarden, ctx) → { commando } | { actie: { action_id, value? } } | { toon }, zichtbaar?(stand) }.
//   ctx (actiescherm.js, maakCtx): { naam(id) → de bijnaam, stand }. naar mag gooien (bijv. Error('reden')): de knop
//   blijft dan uit.
// Een sleutel mag op * eindigen: voorvoegsel ('knop:claim_*'). Een exacte sleutel wint van een voorvoegsel.
// Optioneel in een definitie: knop (de tekst op de grote knop, anders de titel). Optioneel in een veld: label (de kop en
// de toegankelijke naam, anders de titel), optioneel: true (mag leeg), en per soort: lid weergave: 'kaarten' en metZelf;
// getal min, max, waarde, uitleg; keuze opties; tekst hint en max. verzendVorm maakt van de uitkomst het verzoek.
// Draait in de browser (window.Acties) en in Node (module.exports).
'use strict';

(function () {
  const ACTIES = [];

  const NIET_TELLEN = new Set(['knop:home_verversen']);

  function plekVan(sleutel, acties = ACTIES) {
    let voorvoegsel = null;
    for (const d of acties) {
      for (const s of d.sleutels || []) {
        if (s === sleutel) return d;
        if (!voorvoegsel && s.endsWith('*') && sleutel.startsWith(s.slice(0, -1))) voorvoegsel = d;
      }
    }
    return voorvoegsel;
  }

  // Alle sleutels die de bot nu kent: commando's uit de stand, knoppen en menu-opties uit de Home-blokken.
  function sleutelsVan(stand, homeBlocks) {
    const uit = new Set();
    for (const c of (stand && stand.commandos) || []) if (c && c.woord) uit.add(`cmd:${c.woord}`);
    const optie = (o) => { if (o && o.value != null) uit.add(`menu:${o.value}`); };
    const loop = (lijst) => {
      for (const b of lijst || []) {
        if (!b || typeof b !== 'object') continue;
        for (const e of [...(b.elements || []), ...(b.accessory ? [b.accessory] : [])]) {
          if (!e || typeof e !== 'object') continue;
          if (e.type === 'button' && e.action_id) uit.add(`knop:${e.action_id}`);
          if (e.type === 'static_select' && String(e.action_id || '').startsWith('home_menu_')) {
            (e.options || []).forEach(optie);
            for (const g of e.option_groups || []) (g.options || []).forEach(optie);
          }
          if (Array.isArray(e.child_blocks)) loop(e.child_blocks);
        }
        loop(b.child_blocks);
      }
    };
    loop(homeBlocks);
    for (const s of NIET_TELLEN) uit.delete(s);
    return [...uit];
  }

  // Alles zonder eigen definitie. getoond: sleutels die een ander deel van de app al toont (telt niet mee).
  function overig(stand, homeBlocks, { getoond = [], acties = ACTIES } = {}) {
    const skip = new Set(getoond);
    return sleutelsVan(stand, homeBlocks).filter((s) => !skip.has(s) && !plekVan(s, acties));
  }

  // Alle elementen met een action_id zoals de server ze telt (lib/appschermen.js, verzamel): de kaarten van een carousel
  // en de blokken in een container doen mee. Geeft [{ blockId, element }].
  function homeElementen(blocks, uit = []) {
    for (const b of Array.isArray(blocks) ? blocks : []) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'carousel') { homeElementen(b.elements, uit); continue; }
      if (b.type === 'container') { homeElementen(b.child_blocks, uit); continue; }
      for (const e of [b.accessory, b.elements, b.actions].flat()) {
        if (e && typeof e === 'object' && e.action_id) uit.push({ blockId: b.block_id, element: e });
      }
    }
    return uit;
  }

  // De vertaallaag (spec §6): van de uitkomst van naar() het verzoek, zoals Slack het zou sturen.
  //   { commando } → /kroketgod plus de tekst, via de commandoroute;
  //   { toon }     → hetzelfde, met toon: true (het actiescherm toont het antwoord ter plekke);
  //   { actie }    → de Home-knop met die action_id: block_id en (zonder eigen value) de value komen uit de Home, want
  //                  de server neemt alleen een knop aan die in de Home staat (schermen.magActie). Een eigen value kiest
  //                  de knop met die value. Staat hij er niet: { fout: 'niet_in_home' } (de Home is verlopen of anders).
  // { actie: { action_id, keuze } } op een keuzelijst (static_select) geeft selected_option, alleen als keuze een optie is.
  // Een keuzelijst zonder keuze, een knop met keuze, ander niet-knop-element, of iets anders: { fout: 'onbekend' }.
  function verzendVorm(uit, homeBlokken) {
    const commando = (tekst) => ({ pad: 'api/kanaal/commando', body: { tekst: `/kroketgod ${tekst}` } });
    if (uit && typeof uit.commando === 'string') return commando(uit.commando);
    if (uit && typeof uit.toon === 'string') return { ...commando(uit.toon), toon: true };
    const a = uit && uit.actie;
    if (!a || typeof a.action_id !== 'string') return { fout: 'onbekend' };
    const eigen = a.value != null;
    const daar = homeElementen(homeBlokken).filter(({ element: e }) => e.action_id === a.action_id);
    // Een keuzelijst wil selected_option, geen value (schermen.waardenOk): alleen met een keuze die een optie is.
    const lijstEl = daar.find(({ element: e }) => e.type === 'static_select');
    if (daar.some(({ element: e }) => e.type !== 'button' && e.type !== 'static_select')) return { fout: 'onbekend' };
    if (daar.length && (lijstEl || a.keuze != null)) {
      if (!lijstEl || daar.some(({ element: e }) => e.type !== 'static_select') || typeof a.keuze !== 'string' || a.value != null) return { fout: 'onbekend' };
      if (!optiesVan(lijstEl.element).some((o) => String(o.value) === a.keuze)) return { fout: 'onbekend' };
      const body = { action_id: a.action_id, selected_option: { value: a.keuze } };
      if (lijstEl.blockId != null) body.block_id = lijstEl.blockId;
      return { pad: 'api/actie', body: { schermId: 'home', action: body } };
    }
    const plek = daar.find(({ element: e }) => !eigen || String(e.value == null ? '' : e.value) === String(a.value));
    if (!plek) return { fout: 'niet_in_home' };
    const action = { action_id: a.action_id };
    const value = eigen ? a.value : plek.element.value;
    if (value != null) action.value = String(value);
    if (plek.blockId != null) action.block_id = plek.blockId;
    return { pad: 'api/actie', body: { schermId: 'home', action } };
  }

  const optiesVan = (e) => [...(e.options || []), ...(e.option_groups || []).flatMap((g) => g.options || [])].filter((o) => o && o.value != null);
  const platTekst = (t) => (t && typeof t === 'object' ? String(t.text || '') : String(t == null ? '' : t));

  // De opties van de keuzelijst met die action_id in de Home: [{ value, tekst }] (tekst = de gewone tekst van de optie).
  function menuOpties(homeBlokken, actionId) {
    const plek = homeElementen(homeBlokken).find(({ element: e }) => e.type === 'static_select' && e.action_id === actionId);
    return plek ? optiesVan(plek.element).map((o) => ({ value: String(o.value), tekst: platTekst(o.text) || String(o.value) })) : [];
  }

  const api = { ACTIES, plekVan, sleutelsVan, overig, verzendVorm, homeElementen, menuOpties };
  if (typeof window === 'undefined') { module.exports = api; return; }
  window.Acties = api;
})();
