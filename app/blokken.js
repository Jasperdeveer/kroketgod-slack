// Slack Block Kit -> HTML-tekst voor De Tempel. Puur: geen DOM, geen netwerk.
// Beveiligingsgrens: alle tekst en attributen gaan door esc(); mrkdwn gaat door app/opmaak.js (eerst escapen, dan
// opmaken), dat ook de URL van een plaatje en een link toetst. Keuzes tekent hij met de bouwstenen van app/invoer.js:
// geen keuzelijst (spec §7). Werkt in de browser (window.Blokken, na opmaak.js en invoer.js) en in Node.

(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./invoer.js')) : fabriek(root.Opmaak, root.Invoer);
  if (node) module.exports = api;
  else root.Blokken = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Invoer) {
  'use strict';

  const { esc } = Opmaak;
  const NIET_IN_SLACK = '<p class="kg-niet-in-slack">Dit kan alleen in Slack.</p>';

  // mrkdwn: zie app/opmaak.js. Blokken komen van de bot, dus de tekstlaag staat aan (ctx.sier), tenzij sier: false.
  const metSier = (ctx) => (ctx && ctx.sier === false ? ctx : { ...(ctx || {}), sier: true });
  const mrkdwnNaarHtml = (text, ctx) => Opmaak.opmaak(text, metSier(ctx));

  // ── bouwstenen ────────────────────────────────────────────────────────────────
  const platTekst = (t) => String(t && typeof t === 'object' ? t.text : (t == null ? '' : t));
  const plat = (t) => esc(platTekst(t)).replace(/\n/g, '<br>');
  const tekstHtml = (t, ctx) => {
    if (!t) return '';
    if (typeof t === 'object' && t.type === 'mrkdwn') return mrkdwnNaarHtml(t.text, ctx);
    return plat(t);
  };
  // Een kop (header, de titel van een container): HOOFDLETTERS worden zinsletters, tenzij sier: false.
  const kopTekst = (t, ctx) => {
    if (t && typeof t === 'object' && t.type === 'mrkdwn') return mrkdwnNaarHtml(t.text, ctx);
    return ctx && ctx.sier === false ? plat(t) : esc(Opmaak.zinsletters(platTekst(t))).replace(/\n/g, '<br>');
  };
  const beeld = (url, alt, klasse) => {
    const src = Opmaak.beeldUrl(url);
    return src ? `<img class="${klasse}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : '';
  };

  // Wat een knop of keuze buiten een input-blok meedraagt (data-actie, data-scherm, data-type); app.js stuurt het als
  // actie, met de keuze erbij.
  function actieData(el, blockId, ctx) {
    const d = { action_id: el.action_id };
    if (blockId != null) d.block_id = blockId;
    d.type = el.type;
    if (el.value != null) d.value = String(el.value);
    return { actie: JSON.stringify(d), scherm: (ctx && ctx.schermId) || '', type: el.type };
  }
  function actieAttrs(el, blockId, ctx) {
    const d = actieData(el, blockId, ctx);
    return ` data-actie="${esc(d.actie)}" data-scherm="${esc(d.scherm)}" data-type="${esc(d.type)}"`;
  }

  // ── Keuzes zonder keuzelijst (spec §7) ──
  // Hoogstens KNOPPEN_TOT opties: grote knoppen; meer, een optiegroep of een uitleg bij een optie: een lijst om aan te
  // tikken, met een zoekveld boven ZOEKEN_BOVEN opties. Meer dan één te kiezen: altijd kaartjes met een vinkje.
  // users_select: het ledenraster, met iedereen uit ctx.namen (zoals Slack iedereen toont). Het contract is dat van
  // app/invoer.js: een doos met data-naam (de sleutel <block_id>.<action_id>) en knoppen met data-waarde of data-lid en
  // aria-pressed. Op de doos zet blokken.js data-type, en buiten een input-blok ook data-actie en data-scherm.
  const KNOPPEN_TOT = 4;
  const ZOEKEN_BOVEN = 12;
  const KEUZE = new Set(['static_select', 'multi_static_select', 'overflow', 'users_select', 'radio_buttons', 'checkboxes']);
  const MEER = new Set(['multi_static_select', 'checkboxes']);
  const ALTIJD_OPEN = new Set(['radio_buttons', 'checkboxes']); // ook in Slack zichtbaar, zonder plaatshouder

  // De opties, ook uit option_groups (met de naam van de groep als tussenkop ervoor). Een kapotte optie gooit: dan wordt
  // dat blok "alleen in Slack" (blokHtml), zoals met de keuzelijst.
  function keuzeOpties(el) {
    const optie = (o) => ({ waarde: String(o.value), tekst: platTekst(o.text), uitleg: o.description ? platTekst(o.description) : '' });
    const uit = (el.options || []).map(optie);
    for (const g of el.option_groups || []) uit.push({ kop: platTekst(g.label) }, ...(g.options || []).map(optie));
    return uit;
  }
  const gekozenVan = (el) => (el.type === 'users_select'
    ? (el.initial_user ? [String(el.initial_user)] : [])
    : [el.initial_option, ...(el.initial_options || [])].filter(Boolean).map((o) => String(o.value)));

  function keuzeHtml(el, { naam, label, data }, ctx) {
    const gekozen = gekozenVan(el);
    if (el.type === 'users_select') {
      const namen = (ctx && ctx.namen) || {};
      return Invoer.ledenRaster(Object.keys(namen).map((id) => ({ id, naam: namen[id] })), { naam, gekozen, label, data });
    }
    const opties = keuzeOpties(el);
    const keuzes = opties.filter((o) => o.kop == null);
    const meer = MEER.has(el.type);
    if (!meer && el.type !== 'overflow' && keuzes.length <= KNOPPEN_TOT && opties.every((o) => o.kop == null && !o.uitleg)) {
      return Invoer.keuzeKnoppen(keuzes, { naam, gekozen, label, data });
    }
    return Invoer.keuzeLijst(opties, { naam, meer, gekozen, label, data, zoek: keuzes.length > ZOEKEN_BOVEN });
  }

  // Een keuze in een actions-blok, een accessory of een kaart: een tik stuurt meteen de actie (app.js, bij 'invoer'),
  // zoals de keuzelijst in Slack. Een keuzelijst staat achter een knop met de plaatshouder (of wat er gekozen is), even
  // klein als in Slack; overflow achter ⋯. Radio en vinkjes staan in Slack open, hier ook. Een confirm vraagt app.js
  // vóór de keuze (data-bevestig).
  function keuzeActieHtml(el, blockId, ctx) {
    const naam = `${blockId == null ? '' : blockId}.${el.action_id}`;
    const data = actieData(el, blockId, ctx);
    if (el.confirm && el.confirm.text) data.bevestig = platTekst(el.confirm.text);
    const ph = platTekst(el.placeholder);
    if (ALTIJD_OPEN.has(el.type)) return keuzeHtml(el, { naam, label: ph || 'Keuze', data }, ctx);
    if (el.type === 'overflow') {
      return `<details class="kg-uitklap"><summary class="kg-uitklap-kop kg-uitklap-meer" aria-label="Meer">&#8943;</summary>${keuzeHtml(el, { naam, label: 'Meer', data }, ctx)}</details>`;
    }
    // De kop toont de beginkeuze, anders de plaatshouder; na een tik zet app.js hem met uitklapKop (data-plaatshouder).
    const namen = (ctx && ctx.namen) || {};
    const nu = el.type === 'users_select'
      ? (el.initial_user && Object.hasOwn(namen, el.initial_user) ? [String(namen[el.initial_user])] : [])
      : [el.initial_option, ...(el.initial_options || [])].filter(Boolean).map((o) => platTekst(o.text));
    return `<details class="kg-uitklap"><summary class="kg-uitklap-kop" data-plaatshouder="${esc(ph)}">${esc(uitklapKop(nu, ph))}</summary>`
      + `${keuzeHtml(el, { naam, label: ph || 'Keuze', data }, ctx)}</details>`;
  }
  // De tekst op de kop van een uitklap: wat er gekozen is (de teksten, met komma's), zoals Slack de keuzelijst toont;
  // niets gekozen: de plaatshouder, of … zonder plaatshouder. Platte tekst: wie hem in html zet, escapet hem.
  function uitklapKop(teksten, plaatshouder) {
    return (teksten || []).filter((t) => t != null && String(t) !== '').map(String).join(', ') || String(plaatshouder || '') || '\u2026';
  }

  // number_input in een input-blok: plus en min (spec §7), binnen de grenzen van Slack. Zonder ondergrens is die 0; een
  // beginwaarde buiten de grenzen gaat erbinnen, zonder beginwaarde de ondergrens. Decimalen kan plus en min niet: dan
  // blijft het een getalveld (elementHtml).
  const getalUit = (v) => (v == null || String(v).trim() === '' ? NaN : Number(v));
  function getalHtml(el, naam, label) {
    const lo = getalUit(el.min_value);
    const hi = getalUit(el.max_value);
    const min = Number.isFinite(lo) ? lo : 0;
    const max = Number.isFinite(hi) ? hi : null;
    const begin = getalUit(el.initial_value);
    const waarde = Invoer.stap(Number.isFinite(begin) ? begin : min, 0, { min, max });
    return Invoer.getalKiezer({ naam, label, waarde, min, max, data: { type: el.type } });
  }
  // Een veld dat een bouwsteen van invoer.js wordt (en dus geen <label> om zich heen mag hebben).
  const isBouwsteen = (el) => !!el && (KEUZE.has(el.type) || (el.type === 'number_input' && !el.is_decimal_allowed));

  // inInput: veld in een input-blok (name of data-naam, en data-type; geen data-actie); anders een actie met data-actie.
  // label: de vraag van het input-blok, de toegankelijke naam van een bouwsteen.
  function elementHtml(el, blockId, ctx, inInput, label) {
    if (!el || typeof el !== 'object') return '';
    const naam = `${blockId == null ? '' : blockId}.${el.action_id}`;
    if (KEUZE.has(el.type)) return inInput ? keuzeHtml(el, { naam, label, data: { type: el.type } }, ctx) : keuzeActieHtml(el, blockId, ctx);
    if (inInput && isBouwsteen(el)) return getalHtml(el, naam, label);
    const attrs = inInput
      ? ` name="${esc(naam)}" data-type="${esc(el.type)}"`
      : actieAttrs(el, blockId, ctx);
    const ph = ` placeholder="${esc(platTekst(el.placeholder))}"`;
    switch (el.type) {
      case 'button': {
        if (!el.action_id) {
          const url = Opmaak.linkUrl(el.url);
          return url ? `<a class="kg-knop" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${plat(el.text)}</a>` : '';
        }
        const stijl = el.style === 'primary' || el.style === 'danger' ? ` kg-knop--${el.style}` : '';
        const bev = el.confirm && el.confirm.text ? ` data-bevestig="${esc(platTekst(el.confirm.text))}"` : '';
        return `<button type="button" class="kg-knop${stijl}"${actieAttrs(el, blockId, ctx)}${bev}>${plat(el.text)}</button>`;
      }
      case 'plain_text_input': {
        const gem = `${ph}${el.max_length ? ` maxlength="${esc(el.max_length)}"` : ''}${el.min_length ? ` minlength="${esc(el.min_length)}"` : ''}`;
        if (el.multiline) return `<textarea class="kg-invoer" rows="4"${attrs}${gem}>${esc(el.initial_value)}</textarea>`;
        return `<input class="kg-invoer" type="text"${attrs}${gem} value="${esc(el.initial_value)}">`;
      }
      case 'number_input': {
        const grens = `${el.min_value != null ? ` min="${esc(el.min_value)}"` : ''}${el.max_value != null ? ` max="${esc(el.max_value)}"` : ''}`;
        return `<input class="kg-invoer" type="number" inputmode="${el.is_decimal_allowed ? 'decimal' : 'numeric'}" step="${el.is_decimal_allowed ? 'any' : '1'}"${attrs}${grens}${ph} value="${esc(el.initial_value)}">`;
      }
      case 'url_text_input':
        return `<input class="kg-invoer" type="url"${attrs}${ph} value="${esc(el.initial_value)}">`;
      default: return NIET_IN_SLACK;
    }
  }

  const celTekst = (cel) => {
    if (cel == null) return '';
    if (typeof cel !== 'object') return String(cel);
    if (typeof cel.text === 'string') return cel.text;
    return (cel.elements || []).map(celTekst).join('');
  };
  const tabelHtml = (kop, rijen) => `<div class="kg-tabel-wrap"><table class="kg-tabel">${kop && kop.length ? `<thead><tr>${kop.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rijen.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  function grafiekHtml(b) {
    const grafiek = b.chart || {};
    const reeksen = Array.isArray(grafiek.series) ? grafiek.series : [];
    const cats = (grafiek.axis_config && grafiek.axis_config.categories) || ((reeksen[0] && reeksen[0].data) || []).map((p) => p.label);
    const rijen = cats.map((cat, i) => [cat, ...reeksen.map((s) => { const p = (s.data || [])[i]; return p ? p.value : ''; })]);
    const titel = b.title ? `<div class="kg-grafiek-titel">${plat(b.title)}</div>` : '';
    return `<div class="kg-grafiek">${titel}${tabelHtml(['', ...reeksen.map((s) => s.name)], rijen)}</div>`;
  }

  function kaartHtml(b, ctx) {
    const hero = b.hero_image ? beeld(b.hero_image.image_url, b.hero_image.alt_text, 'kg-kaart-beeld') : '';
    const acties = (b.actions || []).map((e) => elementHtml(e, b.block_id, ctx, false)).join('');
    return `<div class="kg-kaart">${hero}<div class="kg-kaart-titel">${tekstHtml(b.title, ctx)}</div>`
      + (b.subtitle ? `<div class="kg-kaart-subtitel">${tekstHtml(b.subtitle, ctx)}</div>` : '')
      + (b.body ? `<div class="kg-kaart-tekst">${tekstHtml(b.body, ctx)}</div>` : '')
      + (acties ? `<div class="kg-acties">${acties}</div>` : '') + '</div>';
  }

  // Een kapot blok mag het scherm niet leegmaken: dat blok wordt de "alleen in Slack"-regel.
  function blokHtml(b, ctx) {
    try { return blokBinnen(b, ctx); } catch (e) { return NIET_IN_SLACK; }
  }

  function blokBinnen(b, ctx) {
    if (!b || typeof b !== 'object') return '';
    switch (b.type) {
      case 'section': {
        const velden = (b.fields || []).map((f) => `<div class="kg-veldtekst">${tekstHtml(f, ctx)}</div>`).join('');
        let acc = '';
        if (b.accessory) acc = b.accessory.type === 'image' ? beeld(b.accessory.image_url, b.accessory.alt_text, 'kg-beeld-klein') : `<div class="kg-bijlage">${elementHtml(b.accessory, b.block_id, ctx, false)}</div>`;
        return `<div class="kg-sectie">${b.text ? `<div class="kg-tekst">${tekstHtml(b.text, ctx)}</div>` : ''}${velden ? `<div class="kg-velden">${velden}</div>` : ''}${acc}</div>`;
      }
      case 'actions': return `<div class="kg-acties">${(b.elements || []).map((e) => elementHtml(e, b.block_id, ctx, false)).join('')}</div>`;
      case 'context': return `<div class="kg-context">${(b.elements || []).map((e) => (e && e.type === 'image' ? beeld(e.image_url, e.alt_text, 'kg-beeld-klein') : `<span>${tekstHtml(e, ctx)}</span>`)).join('')}</div>`;
      case 'divider': return '<hr class="kg-scheiding">';
      case 'header': return `<h2 class="kg-kop">${kopTekst(b.text, ctx)}</h2>`;
      case 'image': {
        const img = beeld(b.image_url, b.alt_text, 'kg-beeld');
        return img ? `<figure class="kg-figuur">${img}${b.title ? `<figcaption>${plat(b.title)}</figcaption>` : ''}</figure>` : '';
      }
      case 'input': {
        if (b.block_id == null || !b.element || b.element.type === 'file_input') return NIET_IN_SLACK; // de server neemt dit niet aan
        const hint = b.hint ? `<small class="kg-hint">${plat(b.hint)}</small>` : '';
        const titel = `${plat(b.label)}${b.optional ? '' : ' *'}`;
        const veld = elementHtml(b.element, b.block_id, ctx, true, platTekst(b.label));
        // Geen <label> om knoppen heen: een tik op de titel zou de eerste knop kiezen. De vraag is hun aria-label.
        if (isBouwsteen(b.element)) return `<div class="kg-veld"><span class="kg-label">${titel}</span>${veld}${hint}</div>`;
        return `<div class="kg-veld"><label class="kg-label"><span>${titel}</span>${veld}</label>${hint}</div>`;
      }
      case 'card': return kaartHtml(b, ctx);
      case 'carousel': return `<div class="kg-carrousel">${(b.elements || []).map((e) => blokHtml(e, ctx)).join('')}</div>`;
      case 'container': {
        const kind = (b.child_blocks || []).map((k) => blokHtml(k, ctx)).join('');
        if (b.is_collapsible) return `<details class="kg-container"${b.default_collapsed ? '' : ' open'}><summary>${kopTekst(b.title, ctx)}</summary>${kind}</details>`;
        return `<div class="kg-container">${b.title ? `<div class="kg-container-titel">${kopTekst(b.title, ctx)}</div>` : ''}${kind}</div>`;
      }
      case 'alert': {
        const niveau = ['info', 'warning', 'error', 'success'].includes(b.level) ? b.level : 'info';
        return `<div class="kg-melding kg-melding--${niveau}" role="alert">${tekstHtml(b.text, ctx)}</div>`;
      }
      case 'table': case 'data_table': {
        const rijen = (b.rows || []).map((r) => (Array.isArray(r) ? r : []).map(celTekst));
        return tabelHtml(rijen[0], rijen.slice(1));
      }
      case 'data_visualization': return grafiekHtml(b);
      default: return NIET_IN_SLACK;
    }
  }

  function blokkenNaarHtml(blocks, ctx) {
    return (Array.isArray(blocks) ? blocks : []).map((b) => blokHtml(b, ctx || {})).join('');
  }

  // ── De state van een venster: Slack's view.state.values ──
  // keuzeUit(type, waarden): wat een keuze stuurt, uit de waarden die aan staan (aria-pressed, gelezen in app.js):
  // selected_option (of null), selected_options of selected_user (of null), zonder de optietekst, zoals de keuzelijst.
  // stateUit(velden): [{ naam: '<block_id>.<action_id>', type, waarden }] voor een keuze, [{ naam, type, waarde }] voor
  // plus en min of een tekstveld → { block_id: { action_id: { type, … } } }. Een getal gaat als string, leeg als null.
  function keuzeUit(type, waarden) {
    const lijst = (waarden || []).map(String);
    if (type === 'users_select') return { selected_user: lijst[0] || null };
    if (MEER.has(type)) return { selected_options: lijst.map((value) => ({ value })) };
    return { selected_option: lijst.length ? { value: lijst[0] } : null };
  }
  function stateUit(velden) {
    const state = {};
    for (const v of velden || []) {
      const naam = String(v.naam);
      const i = naam.indexOf('.');
      if (i < 0) continue;
      const w = v.waarden ? keuzeUit(v.type, v.waarden) : { value: v.waarde == null || v.waarde === '' ? null : String(v.waarde) };
      (state[naam.slice(0, i)] ||= {})[naam.slice(i + 1)] = { type: v.type, ...w };
    }
    return state;
  }

  return { blokkenNaarHtml, mrkdwnNaarHtml, blokHtml, actieAttrs, stateUit, keuzeUit, uitklapKop, KEUZE };
}));
