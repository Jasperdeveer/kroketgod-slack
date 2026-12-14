// De Tempel 2.0: het register van schermen (één definitie per commando of Home-knop) en het vangnet dat laat zien wat
// nog geen eigen scherm heeft. De definities komen in Taak 12 t/m 14; hier alleen de vorm en het vangnet.
// Een definitie: { id, titel, icoon, tab, sectie, sleutels: ['cmd:duel', 'knop:open_duel', 'menu:casino'], velden: [...],
//   naar(waarden, ctx) → { commando } | { actie: { action_id, value? } } | { toon }, zichtbaar?(stand) }.
// Een sleutel mag op * eindigen: voorvoegsel ('knop:claim_*'). Een exacte sleutel wint van een voorvoegsel.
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

  const api = { ACTIES, plekVan, sleutelsVan, overig };
  if (typeof window === 'undefined') { module.exports = api; return; }
  window.Acties = api;
})();
