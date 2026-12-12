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

const maxTekens = ({ type, e }) => (type === 'plain_text_input' && e.max_length) || SLACK_MAX_TEKST;

// Wat Slack bij Verstuur toetst (min_length, max_length, getal, http(s), max_selected_items): de fouttekst
// die de app onder het veld toont, of null. Alleen voor waarden van de goede vorm.
function grensFout(r, w) {
  const { type, e } = r;
  if (type === 'multi_static_select' || type === 'checkboxes') {
    const n = e.max_selected_items;
    return n != null && Array.isArray(w.selected_options) && w.selected_options.length > n ? `Kies er hoogstens ${n}.` : null;
  }
  const { value } = w;
  if (!VRIJ.has(type) || type === 'users_select' || typeof value !== 'string') return null;
  if (type === 'number_input') {
    if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(value.trim())) return 'Vul een getal in.'; // .5 mag, 5. niet
    const n = Number(value);
    if (!e.is_decimal_allowed && !Number.isInteger(n)) return 'Vul een heel getal in.';
    if (e.min_value != null && n < Number(e.min_value)) return `Minimaal ${e.min_value}.`;
    if (e.max_value != null && n > Number(e.max_value)) return `Hoogstens ${e.max_value}.`;
    return null;
  }
  if (value.length > maxTekens(r)) return `Hoogstens ${maxTekens(r)} tekens.`;
  if (type === 'url_text_input' && !(/^https?:\/\//i.test(value) && URL.canParse(value))) return 'Vul een webadres in dat begint met http:// of https://.';
  if (value !== '' && e.min_length != null && value.length < e.min_length) return `Minimaal ${e.min_length} tekens.`;
  return null;
}

// Een vrij veld: altijd de vorm en de lengte waar Slacks invoerveld niet voorbij komt; bij versturen ook
// wat Slack dan toetst, zodat een handler nooit iets krijgt dat Slack niet zou sturen. Tussendoor (een
// knop in een venster) stuurt Slack de ruwe invoer. Leeg (null) mag; een users_select alleen bij indienen.
function vrijOk(r, w, leegToegestaan, opVersturen) {
  const { value, selected_option, selected_options, selected_user } = w;
  if (selected_option !== undefined || selected_options !== undefined) return false;
  if (r.type === 'users_select') {
    return value === undefined && (selected_user === null ? leegToegestaan : typeof selected_user === 'string' && SLACK_ID.test(selected_user));
  }
  if (value == null) return true;
  if (typeof value !== 'string' || value.length > maxTekens(r)) return false;
  return !opVersturen || !grensFout(r, w);
}

// Precies één vorm per type, alleen strings. leegToegestaan: een indiening mag `selected_option: null` hebben (optioneel veld).
// opVersturen: ook de grenzen die Slack pas bij Verstuur toetst.
function waardenOk(r, w, leegToegestaan = false, opVersturen = false) {
  if (w.selected_user !== undefined && r.type !== 'users_select') return false;
  if (!r.waarden) return vrijOk(r, w, leegToegestaan, opVersturen);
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

// De regels per action_id van alle interactieve elementen in `blocks`.
function regelsVan(blocks) {
  const gevonden = [];
  verzamel(blocks, gevonden);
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
  return { acties, inputs };
}

// Past de actie op een getoond element (dezelfde action_id, block_id als die er is, en een getoonde waarde)?
function pastActie(acties, { action_id, block_id, value, selected_option, selected_options, selected_user } = {}) {
  const regels = acties.get(action_id);
  if (!regels) return false;
  return regels.some((r) => (block_id == null || r.blockId == null || r.blockId === block_id)
    && waardenOk(r, { value, selected_option, selected_options, selected_user }));
}

// Voor een knop onder een kanaalbericht of in het postvak: mag deze actie, gegeven de blokken van dat bericht?
// Dezelfde regels als magActie, zonder sessie.
function actieInBlokken(blocks, action) {
  if (!Array.isArray(blocks) || !action || typeof action !== 'object') return false;
  return pastActie(regelsVan(blocks).acties, action);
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
      const { acties, inputs } = regelsVan(view && view.blocks);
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
    magActie(sessie, schermId, action = {}) {
      const s = levend(sessie, schermId);
      return !!s && pastActie(s.acties, action || {});
    },
    // opVersturen false: de state die een knop in een venster meestuurt (zie vrijOk).
    magIndienen(sessie, schermId, stateValues, opVersturen = true) {
      const s = levend(sessie, schermId);
      if (!s || !stateValues || typeof stateValues !== 'object') return false;
      for (const [blockId, acties] of Object.entries(stateValues)) {
        if (!acties || typeof acties !== 'object') return false;
        for (const [actionId, w] of Object.entries(acties)) {
          const r = s.inputs.get(`${blockId}\0${actionId}`);
          if (!r || !w || typeof w !== 'object' || !waardenOk(r, w, true, opVersturen)) return false;
        }
      }
      return true;
    },
    // Bij Verstuur: { blockId: fouttekst } voor getoonde velden met een waarde buiten hun grenzen, of null.
    veldFouten(sessie, schermId, stateValues) {
      const s = levend(sessie, schermId);
      if (!s || !stateValues || typeof stateValues !== 'object') return null;
      const fouten = {};
      for (const [blockId, acties] of Object.entries(stateValues)) {
        for (const [actionId, w] of Object.entries(acties && typeof acties === 'object' ? acties : {})) {
          const r = s.inputs.get(`${blockId}\0${actionId}`);
          const fout = r && w && typeof w === 'object' && grensFout(r, w);
          if (fout) fouten[blockId] = fout;
        }
      }
      return Object.keys(fouten).length ? fouten : null;
    },
  };
}

module.exports = { maakSchermen, actieInBlokken };
