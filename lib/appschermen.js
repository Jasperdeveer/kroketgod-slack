// Onthoudt per login-sessie welke schermen (views) zijn getoond en welke acties
// en waarden daarin staan. Veiligheidsgrens: wat niet getoond is, mag niet.
// In geheugen; een herstart wist alles (de app haalt dan de Home opnieuw op).

'use strict';

const KEUZE = new Set(['static_select', 'multi_static_select', 'overflow', 'radio_buttons', 'checkboxes']);
const VRIJ = new Set(['users_select', 'plain_text_input', 'number_input', 'url_text_input']);
const SLACK_MAX_TEKST = 3000; // Slacks eigen grens voor tekst- en url-velden zonder max_length
const SLACK_ID = /^[UW][A-Z0-9]{2,}$/;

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

const tekstVan = (t) => (t && typeof t === 'object' ? t.text : t);

// Map van getoonde optiewaarde -> getoonde tekst.
function optieWaarden(e) {
  const opties = [...(e.options || []), ...(e.option_groups || []).flatMap((g) => g.options || [])];
  return new Map(opties.map((o) => [String(o.value), tekstVan(o.text)]));
}

// Maakt van een element een regel: { blockId, type, waarden, e } (knop: Set met de value, keuze: Map, vrij: null;
// e is het getoonde element, voor zijn grenzen).
function regel({ blockId, element: e }) {
  if (e.type === 'button') return { blockId, type: e.type, waarden: new Set([e.value == null ? '' : String(e.value)]) };
  if (KEUZE.has(e.type)) return { blockId, type: e.type, waarden: optieWaarden(e), e };
  if (VRIJ.has(e.type)) return { blockId, type: e.type, waarden: null, e };
  return null; // onbekend of file_input: nooit toegestaan
}

// Een gekozen optie: object, value is een getoonde string, en een eventuele text klopt met het label.
function optieOk(waarden, o) {
  if (!o || typeof o !== 'object' || typeof o.value !== 'string' || !waarden.has(o.value)) return false;
  return o.text === undefined || tekstVan(o.text) === waarden.get(o.value);
}

// Een vrij veld: wat Slack zelf afdwingt (lengte, getal, http(s), Slack-id), zodat een handler nooit iets krijgt
// dat Slack niet zou sturen. Leeg (null) mag; een users_select alleen bij indienen.
function vrijOk({ type, e }, { value, selected_option, selected_options, selected_user }, leegToegestaan) {
  if (selected_option !== undefined || selected_options !== undefined) return false;
  if (type === 'users_select') {
    return value === undefined && (selected_user === null ? leegToegestaan : typeof selected_user === 'string' && SLACK_ID.test(selected_user));
  }
  if (value == null) return true;
  if (typeof value !== 'string') return false;
  if (type === 'number_input') {
    const n = value.trim() === '' ? NaN : Number(value);
    return Number.isFinite(n) && (e.is_decimal_allowed || Number.isInteger(n))
      && (e.min_value == null || n >= Number(e.min_value)) && (e.max_value == null || n <= Number(e.max_value));
  }
  if (value.length > ((type === 'plain_text_input' && e.max_length) || SLACK_MAX_TEKST)) return false;
  if (type === 'url_text_input') return /^https?:\/\//i.test(value) && URL.canParse(value);
  return value === '' || e.min_length == null || value.length >= e.min_length;
}

// Precies één vorm per type, alleen strings. leegToegestaan: een indiening mag `selected_option: null` hebben (optioneel veld).
function waardenOk(r, w, leegToegestaan = false) {
  if (w.selected_user !== undefined && r.type !== 'users_select') return false;
  if (!r.waarden) return vrijOk(r, w, leegToegestaan);
  const { value, selected_option, selected_options } = w;
  if (r.type === 'button') {
    return selected_option === undefined && selected_options === undefined
      && (value === undefined || typeof value === 'string') && r.waarden.has(value === undefined ? '' : value);
  }
  if (value !== undefined) return false;
  if (r.type === 'multi_static_select' || r.type === 'checkboxes') {
    return selected_option === undefined && Array.isArray(selected_options) && selected_options.every((o) => optieOk(r.waarden, o))
      && (r.e.max_selected_items == null || selected_options.length <= r.e.max_selected_items);
  }
  if (selected_options !== undefined) return false;
  if (selected_option === null && leegToegestaan) return true;
  return optieOk(r.waarden, selected_option);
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
    magActie(sessie, schermId, { action_id, block_id, value, selected_option, selected_options, selected_user } = {}) {
      const s = levend(sessie, schermId);
      const regels = s && s.acties.get(action_id);
      if (!regels) return false;
      return regels.some((r) => (block_id == null || r.blockId == null || r.blockId === block_id)
        && waardenOk(r, { value, selected_option, selected_options, selected_user }));
    },
    magIndienen(sessie, schermId, stateValues) {
      const s = levend(sessie, schermId);
      if (!s || !stateValues || typeof stateValues !== 'object') return false;
      for (const [blockId, acties] of Object.entries(stateValues)) {
        if (!acties || typeof acties !== 'object') return false;
        for (const [actionId, w] of Object.entries(acties)) {
          const r = s.inputs.get(`${blockId}\0${actionId}`);
          if (!r || !w || typeof w !== 'object' || !waardenOk(r, w, true)) return false;
        }
      }
      return true;
    },
  };
}

module.exports = { maakSchermen };
