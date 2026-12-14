// De Tempel 2.0: het register van schermen (één definitie per commando of Home-knop) en het vangnet dat laat zien wat
// nog geen eigen scherm heeft. De definities van Vandaag staan hieronder (Taak 12); Spelen, Het Rijk en Ik komen in Taak 13 en 14.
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

  // ── Vandaag (Taak 12). Elke grammatica is bevestigd in index.js (regelnummers bij het commando). ──
  // Een reden of wens staat in één regel in het commando: regeleinden worden spaties. Een bijnaam gaat nooit door deze
  // functie: ctx.naam(id) letterlijk, want vervangNamen (index.js) schermt hele bijnamen af en getMemberByNaam zoekt op de volle naam.
  const eenRegel = (t) => String(t == null ? '' : t).replace(/\s*[\r\n]+\s*/g, ' ').trim();
  const heeft = (t) => eenRegel(t) !== '';
  const lijstVan = (w) => (Array.isArray(w) ? w : w == null || w === '' ? [] : [w]);

  ACTIES.push(
    // Slack-grens: de parser van de bot splitst namen op " en ", "," en " voor " (index.js:7554 en 7573); een bijnaam met zo'n stuk gaat dus ook in Slack mis.
    // eer: index.js:7548. Eerst de reden na het eerste " voor " (verplicht), dan de namen gesplitst op " en " of ",".
    // De Home-knop open_eer (modal_eer) roept voerEer aan met dezelfde invoer.
    {
      id: 'eer', titel: 'Eer geven', icoon: '🙏', tab: 'vandaag', knop: 'Eer geven',
      sleutels: ['cmd:eer', 'knop:open_eer'],
      velden: [
        { naam: 'leden', soort: 'leden', label: 'Wie eert u?' },
        { naam: 'reden', soort: 'tekst', label: 'Waarom?', hint: 'Wat deed die volgeling? Hoe concreter, hoe zwaarder de Raad weegt.', max: 300 },
      ],
      naar(w, ctx) {
        const leden = lijstVan(w.leden);
        if (!leden.length) throw new Error('leden');
        if (!heeft(w.reden)) throw new Error('reden');
        return { commando: `eer ${leden.map((id) => ctx.naam(id)).join(' en ')} voor ${eenRegel(w.reden)}` };
      },
    },

    // raadpleeg: index.js:7085 met lib/raadpleeg.js parseRaadpleeg: het eerste woord na raadpleeg is het ritueel
    // (horoscoop, biecht, orakel, canoniseer), de rest is de zonde, de vraag of de naam. open_raadpleeg opent hetzelfde
    // rituelenvenster (bouwCommandoModal met RAADPLEEG_SJABLOON) dat dit commando intypt.
    {
      id: 'raadpleeg', titel: 'Raadpleeg de Kroket God', icoon: '🔮', tab: 'vandaag', knop: 'Raadpleeg',
      sleutels: ['cmd:raadpleeg', 'knop:open_raadpleeg'],
      velden: [
        { naam: 'ritueel', soort: 'keuze', label: 'Welk ritueel?', opties: [
          { waarde: 'horoscoop', tekst: 'Horoscoop' }, { waarde: 'biecht', tekst: 'Biecht' },
          { waarde: 'orakel', tekst: 'Orakel' }, { waarde: 'canoniseer', tekst: 'Canoniseer' }] },
        { naam: 'rest', soort: 'tekst', label: 'Uw zonde, vraag of naam', optioneel: true, max: 300,
          hint: 'Biecht: uw zonde. Orakel: uw vraag. Canoniseer: de naam van een lid. Horoscoop: leeg laten.' },
      ],
      naar(w) {
        const ritueel = String(w.ritueel || '');
        if (!['horoscoop', 'biecht', 'orakel', 'canoniseer'].includes(ritueel)) throw new Error('ritueel');
        if (ritueel === 'horoscoop') return { commando: 'raadpleeg horoscoop' };
        if (!heeft(w.rest)) throw new Error('rest');
        return { commando: `raadpleeg ${ritueel} ${eenRegel(w.rest)}` };
      },
    },

    // frituur: index.js:7986 -> ontleedVisioenWens (index.js:16678). "portret van <naam>" voor een lid (naam hoogstens 40
    // tekens), anders de wens zelf, en achter een | de stijl (een deel van een stijlnaam volstaat). Leeg is het standaardvisioen.
    // open_visioen (modal_visioen) smeedt dezelfde tekst: "portret van <bijnaam>" of de wens, " | " stijl.
    {
      id: 'frituur', titel: 'Frituur-visioen', icoon: '🔮', tab: 'vandaag', knop: 'Laat het fritueren',
      sleutels: ['cmd:frituur', 'knop:open_visioen'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u zien?', waarde: 'gewoon', opties: [
          { waarde: 'gewoon', tekst: 'Verras mij' }, { waarde: 'wens', tekst: 'Een eigen wens' }, { waarde: 'portret', tekst: 'Een staatsieportret' }] },
        { naam: 'wens', soort: 'tekst', label: 'Wat moet de Kroket God tonen?', optioneel: true, max: 300,
          hint: 'Alleen bij "Een eigen wens", bijvoorbeeld de almachtige Kroket God op zijn troon.' },
        { naam: 'lid', soort: 'lid', label: 'Een portret van wie?', optioneel: true, metZelf: true },
        { naam: 'stijl', soort: 'tekst', label: 'Stijl', optioneel: true, max: 40,
          hint: 'Bijvoorbeeld tarot, ukiyo-e of risograph. Leeg laten: de Raad kiest.' },
      ],
      naar(w, ctx) {
        const pijp = (t) => eenRegel(t).replace(/\|/g, '/'); // een | in de wens zou als stijlscheiding gelezen worden
        // soort bepaalt alles: een lid of wens die bij een andere soort hoort, wordt genegeerd, en wat de soort nodig heeft is verplicht.
        let onderwerp = '';
        if (w.soort === 'portret') {
          if (!w.lid) throw new Error('lid');
          onderwerp = `portret van ${ctx.naam(w.lid)}`;
        } else if (w.soort === 'wens') {
          onderwerp = pijp(w.wens);
          if (!onderwerp) throw new Error('wens');
        } else if (w.soort !== 'gewoon') throw new Error('soort');
        const stijl = pijp(w.stijl);
        return { commando: ['frituur', stijl ? `${onderwerp ? `${onderwerp} ` : ''}| ${stijl}` : onderwerp].filter(Boolean).join(' ') };
      },
    },

    // gun: index.js:7536. "gun <naam>" (of "gunst <naam>"). open_gunst opent een venster met één keuze (modal_gunst) dat
    // voerGunst aanroept, net als dit commando: dezelfde weg dus, ook al is er geen Home-actie nodig.
    {
      id: 'gunnen', titel: 'Een gunst', icoon: '🎁', tab: 'vandaag', knop: 'Gunnen',
      sleutels: ['cmd:gun', 'knop:open_gunst'],
      velden: [{ naam: 'lid', soort: 'lid', label: 'Aan wie?', weergave: 'kaarten' }],
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: `gun ${ctx.naam(w.lid)}` };
      },
    },

    // opdrachten (index.js:8262), verhoor (index.js:8324) en missie (index.js:7212): alleen lezen, dus het antwoord staat
    // meteen op het scherm.
    { id: 'opdrachten', titel: 'Uw opdrachten', icoon: '📜', tab: 'vandaag', sleutels: ['cmd:opdrachten'], naar: () => ({ toon: 'opdrachten' }) },
    { id: 'verhoor', titel: 'Het Verhoor', icoon: '🕯️', tab: 'vandaag', sleutels: ['cmd:verhoor'], naar: () => ({ toon: 'verhoor' }) },
    { id: 'missie', titel: 'Stille Missie', icoon: '🤫', tab: 'vandaag', sleutels: ['cmd:missie'], naar: () => ({ toon: 'missie' }) },

    // bede: index.js:8557, "bede <punt|vloek|vrede>" (BEDEN, index.js:13878). open_bede (modal_bede) roept legBede aan met
    // dezelfde keuze.
    {
      id: 'bede', titel: 'De bede', icoon: '🕳️', tab: 'vandaag', knop: 'Bede leggen',
      sleutels: ['cmd:bede', 'knop:open_bede'],
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Wat vraagt u?', opties: [
        { waarde: 'punt', tekst: '🤲 Sta mij één kroketpunt af' },
        { waarde: 'vloek', tekst: '🧹 Haal de vloek van mij af' },
        { waarde: 'vrede', tekst: '🪵 Wis onze kerfstok' }] }],
      naar(w) {
        if (!['punt', 'vloek', 'vrede'].includes(w.soort)) throw new Error('soort');
        return { commando: `bede ${w.soort}` };
      },
    },

    // sus: index.js:8550 ("sus", "vrede" of "sus vete"); de Home-knop sus_vete roept dezelfde susVete aan. Het kost een
    // punt, dus geen { toon }: pas na de tik op de grote knop.
    {
      id: 'sus', titel: 'De vete sussen', icoon: '🕊️', tab: 'vandaag', knop: 'Vrede stichten',
      sleutels: ['cmd:sus', 'knop:sus_vete'],
      naar: () => ({ commando: 'sus' }),
    },
  );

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
