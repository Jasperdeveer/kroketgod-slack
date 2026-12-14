// De bouwstenen voor invoer van De Tempel 2.0 (spec §4): geen keuzelijsten, maar een ledenraster, ledenkaarten, een
// grote plus-min-kiezer, 2 tot 4 grote keuzeknoppen, een lijst om aan te tikken en een tekstvak. Allemaal puur: HTML
// als string, geen DOM. Alleen koppel() en leesWaarden() raken de DOM, en alleen in de browser (window.Invoer, na
// opmaak.js). De vensters van de bot gebruiken dezelfde bouwstenen (app/blokken.js, spec §7).
// Beveiligingsgrens: geen style= en geen inline script. Elke naam en elk attribuut gaat door esc().
// Contract voor leden (raster én kaarten): een knop met data-lid="<id>" en aria-pressed; zo leest één stuk code beide.
// Voor keuzes (knoppen én lijst) hetzelfde met data-waarde.

(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js')) : fabriek(root.Opmaak);
  if (node) module.exports = api;
  else {
    root.Invoer = api;
    if (typeof document !== 'undefined') api.koppel(document);
  }
}(typeof self !== 'undefined' ? self : this, function (Opmaak) {
  'use strict';

  const { esc } = Opmaak;
  // Per tekenpunt (Array.from), niet per UTF-16-eenheid: een emoji of astrale letter vooraan blijft heel (eindreview M3).
  const initialen = (naam) => Array.from(String(naam).trim().split(/\s+/).map((w) => Array.from(w)[0] || '').join('')).slice(0, 2).join('').toUpperCase() || '?';
  const lijstVan = (g) => (Array.isArray(g) ? g : (g == null || g === '' ? [] : [g])).map(String);

  // Eén stap op de getalkiezer: de ondergrens geldt altijd, de bovengrens alleen als die er is.
  function stap(waarde, delta, { min = 1, max = null } = {}) {
    let n = (Number(waarde) || 0) + (Number(delta) || 0);
    if (max != null && n > max) n = max;
    if (n < min) n = min;
    return n;
  }

  // De grenzen uit de data-attributen: min is 1 als hij ontbreekt of onleesbaar is (0 blijft 0), max is null zonder bovengrens.
  const getalOf = (v) => (v == null || String(v).trim() === '' ? NaN : Number(v));
  function grenzenUit({ min, max } = {}) {
    const lo = getalOf(min);
    const hi = getalOf(max);
    return { min: Number.isFinite(lo) ? lo : 1, max: Number.isFinite(hi) ? hi : null };
  }

  // Extra haken op de buitenste doos, voor de bloklaag (app/blokken.js): data: { actie, scherm, type, … } wordt
  // data-actie="…" enzovoort, elke waarde door esc(). naam en soort horen bij de bouwsteen zelf en gaan niet over.
  const SLEUTEL = /^[a-z][a-z0-9-]*$/;
  const extra = (data) => Object.entries(data || {})
    .filter(([k, v]) => SLEUTEL.test(k) && k !== 'naam' && k !== 'soort' && v != null)
    .map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');

  const ledenKnop = (l, gekozen, kaart) => {
    const aan = gekozen.includes(String(l.id));
    const naam = String(l.naam == null ? l.id : l.naam);
    const delen = kaart ? `<span class="inv-av" aria-hidden="true">${esc(initialen(naam))}</span>`
      + `<span class="inv-naam">${esc(naam)}</span>`
      + (l.rang ? `<span class="inv-rang">${esc(l.rang)}</span>` : '')
      + (l.punten != null ? `<span class="inv-punten"><b>${esc(l.punten)}</b><small>punten</small></span>` : '')
      : `<span class="inv-av" aria-hidden="true">${esc(initialen(naam))}</span><span class="inv-naam">${esc(naam)}</span>`;
    return `<button type="button" class="inv-knop ${kaart ? 'inv-lidkaart' : 'inv-lid'}" data-lid="${esc(l.id)}" aria-pressed="${aan}">${delen}</button>`;
  };

  // Een raster van gezichten. meer: meerdere leden mogelijk (vinkje-badge), anders precies één.
  // Elke bouwsteen: naam is de sleutel in leesWaarden, label (een vraag als "Wie eert u?") de toegankelijke naam.
  function ledenRaster(leden, { naam, meer = false, gekozen = [], label, data } = {}) {
    const g = lijstVan(gekozen);
    return `<div class="inv inv-raster${meer ? ' inv-meer' : ''}" role="group" aria-label="${esc(label || naam)}" data-naam="${esc(naam)}" data-soort="${meer ? 'lijst' : 'een'}"${extra(data)}>`
      + (leden || []).map((l) => ledenKnop(l, g, false)).join('') + '</div>';
  }

  // Kaarten met rang en punten, als raster van twee, zoals het Duel. Altijd één lid.
  function lidKaarten(leden, { naam, gekozen = [], label } = {}) {
    const g = lijstVan(gekozen);
    return `<div class="inv inv-kaarten tl-raster" role="group" aria-label="${esc(label || naam)}" data-naam="${esc(naam)}" data-soort="een">`
      + (leden || []).map((l) => ledenKnop(l, g, true)).join('') + '</div>';
  }

  // Een grote plus-min-kiezer met een Tempel-cijfer. data-max staat er alleen als er een bovengrens is. waarde null (of
  // '') is bewust leeg: dan staat er een streepje, leesWaarden geeft geen getal (de knop van het scherm blijft uit), en de
  // eerste tik op plus of min begint bij het minimum (stap).
  function getalKiezer({ naam, waarde = 1, min = 1, max = null, uitleg = '', label, data } = {}) {
    const cijfer = waarde == null || waarde === '' ? '–' : waarde;
    return `<div class="inv inv-getal" role="group" aria-label="${esc(label || naam)}" data-naam="${esc(naam)}" data-soort="getal" data-min="${esc(min)}"`
      + `${max != null ? ` data-max="${esc(max)}"` : ''}${extra(data)}>`
      + '<div class="inv-teller">'
      + '<button type="button" class="inv-knop inv-rond" data-stap="-1" aria-label="Min">−</button>'
      + `<output class="inv-cijfer" aria-live="polite">${esc(cijfer)}</output>`
      + '<button type="button" class="inv-knop inv-rond" data-stap="1" aria-label="Plus">+</button>'
      + '</div>' + (uitleg ? `<p class="inv-uitleg">${esc(uitleg)}</p>` : '') + '</div>';
  }

  // 2 tot 4 grote knoppen, één te kiezen. Opties: { waarde, tekst } of een kale tekst.
  function keuzeKnoppen(opties, { naam, gekozen = '', label, data } = {}) {
    const g = lijstVan(gekozen);
    const lijst = (opties || []).slice(0, 4).map((o) => (o && typeof o === 'object' ? o : { waarde: o, tekst: o }));
    return `<div class="inv inv-keuzes" role="group" aria-label="${esc(label || naam)}" data-naam="${esc(naam)}" data-soort="een"${extra(data)}>`
      + lijst.map((o) => `<button type="button" class="inv-knop inv-keuze" data-waarde="${esc(o.waarde)}" aria-pressed="${g.includes(String(o.waarde))}">${esc(o.tekst)}</button>`).join('')
      + '</div>';
  }

  // Een lijst om aan te tikken, voor meer dan 4 opties (spec §7): rijen met de tekst en eventueel een uitleg. Eén tik
  // kiest; met meer zet elke tik een vinkje aan of uit. Een { kop } in de opties is een tussenkop (een optiegroep).
  // zoek: een zoekveld boven de rijen, voor een lange lijst; koppel() verbergt wat niet past terwijl u typt.
  function keuzeLijst(opties, { naam, meer = false, gekozen = [], label, zoek = false, data } = {}) {
    const g = lijstVan(gekozen);
    const rij = (o) => {
      if (o && typeof o === 'object' && o.kop != null) return `<p class="inv-lijst-kop">${esc(o.kop)}</p>`;
      const { waarde, tekst, uitleg } = o && typeof o === 'object' ? o : { waarde: o, tekst: o };
      return `<button type="button" class="inv-knop inv-rij" data-waarde="${esc(waarde)}" aria-pressed="${g.includes(String(waarde))}">`
        + `<span class="inv-rij-tekst">${esc(tekst)}</span>${uitleg ? `<small class="inv-rij-uitleg">${esc(uitleg)}</small>` : ''}</button>`;
    };
    const veld = zoek ? `<input type="search" class="inv-zoek" placeholder="Zoeken" aria-label="Zoek in ${esc(label || naam)}" autocomplete="off" enterkeyhint="search">` : '';
    return `<div class="inv inv-lijst${meer ? ' inv-meer' : ''}" role="group" aria-label="${esc(label || naam)}" data-naam="${esc(naam)}" data-soort="${meer ? 'lijst' : 'een'}"${extra(data)}>`
      + veld + (opties || []).map(rij).join('') + '</div>';
  }

  // Past een rij bij wat er in het zoekveld staat? Zonder hoofdletters en accenten; een leeg zoekveld past altijd.
  const kaal = (s) => String(s).toLocaleLowerCase('nl').normalize('NFD').replace(/\p{M}/gu, '');
  const zoekPast = (tekst, zoek) => !String(zoek).trim() || kaal(tekst).includes(kaal(String(zoek).trim()));

  function tekstVak({ naam, hint = '', max = 2000, label } = {}) {
    return `<div class="inv inv-tekst"><textarea class="inv-vak" rows="3" name="${esc(naam)}" data-naam="${esc(naam)}" data-soort="tekst"`
      + ` maxlength="${esc(max)}" placeholder="${esc(hint)}" aria-label="${esc(label || hint || naam)}"></textarea></div>`;
  }

  // Pure samenvoeging: lijst van { naam, soort, waarde } naar { naam: string | string[] | number }.
  function waardenUit(items) {
    const uit = {};
    for (const { naam, soort, waarde } of items || []) {
      if (soort === 'lijst') (uit[naam] ||= []).push(String(waarde));
      else if (soort === 'getal') uit[naam] = Number(waarde);
      else uit[naam] = String(waarde);
    }
    return uit;
  }

  // DOM, alleen in de browser: leest alle invoer onder wortel.
  function leesWaarden(wortel) {
    const items = [];
    const lijsten = [];
    for (const el of wortel.querySelectorAll('[data-naam]')) {
      const naam = el.dataset.naam;
      const soort = el.dataset.soort;
      if (soort === 'tekst') items.push({ naam, soort, waarde: el.value });
      else if (soort === 'getal') items.push({ naam, soort, waarde: (el.querySelector('output') || {}).textContent });
      else {
        if (soort === 'lijst') lijsten.push(naam);
        for (const k of el.querySelectorAll('[aria-pressed="true"]')) {
          items.push({ naam, soort, waarde: k.dataset.lid != null ? k.dataset.lid : k.dataset.waarde });
        }
      }
    }
    const uit = waardenUit(items);
    for (const n of lijsten) if (!uit[n]) uit[n] = [];
    return uit;
  }

  // Eén luisteraar voor alle bouwstenen: tikken wisselt aria-pressed, plus en min gebruiken stap().
  function koppel(doc) {
    doc.addEventListener('click', (e) => {
      const knop = e.target && e.target.closest && e.target.closest('.inv-knop');
      const doos = knop && knop.closest('.inv');
      if (!doos) return;
      if (knop.dataset.stap != null) {
        const uit = doos.querySelector('output');
        uit.textContent = String(stap(uit.textContent, Number(knop.dataset.stap), grenzenUit({ min: doos.dataset.min, max: doos.dataset.max })));
      } else if (doos.dataset.soort === 'lijst') {
        knop.setAttribute('aria-pressed', knop.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      } else {
        for (const k of doos.querySelectorAll('.inv-knop')) k.setAttribute('aria-pressed', String(k === knop));
      }
      doos.dispatchEvent(new CustomEvent('invoer', { bubbles: true }));
    });
    // Het zoekveld van een lange lijst: rijen die niet passen gaan weg, en een tussenkop zonder rijen ook.
    doc.addEventListener('input', (e) => {
      const veld = e.target && e.target.closest && e.target.closest('.inv-zoek');
      const doos = veld && veld.closest('.inv');
      if (!doos) return;
      let kop = null;
      let iets = false;
      const sluitKop = () => { if (kop) kop.hidden = !iets; };
      for (const el of doos.children) {
        if (el.classList.contains('inv-lijst-kop')) { sluitKop(); kop = el; iets = false; }
        else if (el.classList.contains('inv-rij')) { el.hidden = !zoekPast(el.textContent, veld.value); iets = iets || !el.hidden; }
      }
      sluitKop();
    });
  }

  return { ledenRaster, lidKaarten, getalKiezer, keuzeKnoppen, keuzeLijst, tekstVak, leesWaarden, waardenUit, stap, grenzenUit, zoekPast, koppel };
}));
