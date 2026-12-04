// Onthoudt per login-sessie welke schermen (views) zijn getoond en welke acties
// en waarden daarin staan. Veiligheidsgrens: wat niet getoond is, mag niet.
// In geheugen; een herstart wist alles (de app haalt dan de Home opnieuw op).

'use strict';

const KEUZE = new Set(['static_select', 'multi_static_select', 'overflow', 'radio_buttons', 'checkboxes']);
const VRIJ = new Set(['users_select', 'plain_text_input', 'number_input', 'url_text_input']);

// Verzamelt alle interactieve elementen als { blockId, element, uitInput }.
function verzamel(blocks, uit) {
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'carousel') { verzamel(b.elements, uit); continue; } // elementen zijn kaarten
    if (b.type === 'container') { verzamel(b.child_blocks, uit); continue; }
    for (const e of [b.accessory, b.elements, b.actions].flat()) {
      if (e && typeof e === 'object' && e.action_id) uit.push({ blockId: b.block_id, element: e, uitInput: false });
    }
    if (b.type === 'input' && b.element && b.element.action_id) uit.push({ blockId: b.block_id, element: b.element, uitInput: true });
  }
}

function optieWaarden(e) {
  const opties = [...(e.options || []), ...(e.option_groups || []).flatMap((g) => g.options || [])];
  return new Set(opties.map((o) => String(o.value)));
}

// Maakt van een element een regel: { blockId, type, waarden: Set|null (null = vrij) }.
function regel({ blockId, element: e }) {
  if (e.type === 'button') return { blockId, type: e.type, waarden: new Set([e.value == null ? '' : String(e.value)]) };
  if (KEUZE.has(e.type)) return { blockId, type: e.type, waarden: optieWaarden(e) };
  if (VRIJ.has(e.type)) return { blockId, type: e.type, waarden: null };
  return null; // onbekend of file_input: nooit toegestaan
}

function waardenOk(r, { value, selected_option, selected_options }) {
  if (r.type === 'button') return (value == null ? '' : String(value)) === [...r.waarden][0];
  if (!r.waarden) return true;
  const gekozen = [];
  if (selected_option) gekozen.push(selected_option.value);
  else if (value != null) gekozen.push(value);
  for (const o of Array.isArray(selected_options) ? selected_options : []) gekozen.push(o && o.value);
  return gekozen.every((w) => r.waarden.has(String(w)));
}

function maakSchermen({ maxSchermen = 10, maxLeeftijdMs = 1_800_000, nu = Date.now } = {}) {
  const sessies = new Map(); // sessie -> Map(schermId -> { view, tijd, acties, inputs })

  function levend(sessie, schermId) {
    const m = sessies.get(sessie);
    const s = m && m.get(schermId);
    if (!s) return null;
    if (nu() - s.tijd > maxLeeftijdMs) { m.delete(schermId); return null; }
    return s;
  }

  return {
    onthoud(sessie, schermId, view) {
      const gevonden = [];
      verzamel(view && view.blocks, gevonden);
      const acties = new Map();
      const inputs = new Map();
      for (const g of gevonden) {
        const r = regel(g);
        if (!r) continue;
        const id = g.element.action_id;
        if (!acties.has(id)) acties.set(id, []);
        acties.get(id).push(r);
        if (g.uitInput) inputs.set(`${g.blockId}\0${id}`, r);
      }
      const m = sessies.get(sessie) || new Map();
      sessies.set(sessie, m);
      m.delete(schermId); // opnieuw tonen telt als nieuwste
      m.set(schermId, { view, tijd: nu(), acties, inputs });
      for (const [id, s] of m) if (nu() - s.tijd > maxLeeftijdMs) m.delete(id);
      while (m.size > maxSchermen) m.delete(m.keys().next().value);
    },
    scherm(sessie, schermId) {
      const s = levend(sessie, schermId);
      return s ? s.view : null;
    },
    sluit(sessie, schermId) {
      const m = sessies.get(sessie);
      if (m) m.delete(schermId);
    },
    vergeet(sessie) {
      sessies.delete(sessie);
    },
    magActie(sessie, schermId, { action_id, block_id, value, selected_option, selected_options } = {}) {
      const s = levend(sessie, schermId);
      const regels = s && s.acties.get(action_id);
      if (!regels) return false;
      return regels.some((r) => (block_id == null || r.blockId == null || r.blockId === block_id)
        && waardenOk(r, { value, selected_option, selected_options }));
    },
    magIndienen(sessie, schermId, stateValues) {
      const s = levend(sessie, schermId);
      if (!s || !stateValues || typeof stateValues !== 'object') return false;
      for (const [blockId, acties] of Object.entries(stateValues)) {
        if (!acties || typeof acties !== 'object') return false;
        for (const [actionId, w] of Object.entries(acties)) {
          const r = s.inputs.get(`${blockId}\0${actionId}`);
          if (!r || !w || typeof w !== 'object' || !waardenOk(r, w)) return false;
        }
      }
      return true;
    },
  };
}

module.exports = { maakSchermen };
