// Slack Block Kit -> HTML-tekst voor de iPhone-app. Puur: geen DOM, geen netwerk.
// Beveiligingsgrens: alle tekst en attributen gaan door esc(); mrkdwn wordt eerst
// geescaped, daarna pas opgemaakt. Werkt in de browser (window.Blokken) en in Node.

(function (root, fabriek) {
  'use strict';
  const api = fabriek();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Blokken = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const veiligeUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
  const ontEsc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const NIET_IN_SLACK = '<p class="kg-niet-in-slack">Dit kan alleen in Slack.</p>';

  // ── mrkdwn ────────────────────────────────────────────────────────────────────
  // Stukken die al af zijn (code, links, emoji) gaan als plaatsaanduiding \u0001N\u0002 opzij,
  // zodat de opmaakregels er niet in kunnen knoeien.
  function mrkdwnNaarHtml(text, ctx) {
    const c = ctx || {};
    const opzij = [];
    const zet = (html) => `\u0001${opzij.push(html) - 1}\u0002`;
    let t = String(text == null ? '' : text).replace(/[\u0001\u0002]/g, '');

    t = t.replace(/```([\s\S]*?)```/g, (_, code) => zet(`<pre class="kg-code"><code>${esc(ontEsc(code.replace(/^\n/, '')))}</code></pre>`));
    t = t.replace(/`([^`\n]+)`/g, (_, code) => zet(`<code>${esc(ontEsc(code))}</code>`));

    t = t.replace(/<([^<>\n]*)>/g, (heel, inhoud) => {
      const [doel, ...rest] = inhoud.split('|');
      const label = rest.join('|');
      if (/^https?:\/\//i.test(doel)) {
        const url = ontEsc(doel);
        return zet(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(ontEsc(label || doel))}</a>`);
      }
      if (/^(javascript|data|vbscript):/i.test(doel.trim())) return zet(esc(ontEsc(label || doel)));
      if (doel[0] === '@') {
        const id = doel.slice(1);
        const naam = (c.namen && c.namen[id]) || ontEsc(label || id);
        return zet(`<span class="kg-noemer">@${esc(naam)}</span>`);
      }
      if (doel[0] === '!') return zet(`<span class="kg-noemer">@${esc(doel.slice(1).split('^')[0])}</span>`);
      if (doel[0] === '#') return zet(`#${esc(ontEsc(label || doel.slice(1)))}`);
      return zet(esc(heel));
    });

    t = t.replace(/:([a-z0-9_+-]+):/gi, (heel, naam) => {
      const url = c.emoji && c.emoji[naam];
      return veiligeUrl(url) ? zet(`<img class="kg-emoji" src="${esc(url)}" alt="${esc(heel)}">`) : heel;
    });

    t = esc(ontEsc(t)); // Slack-entiteiten eerst terug naar tekens, esc maakt er weer veilige tekst van (&gt; aan het regelbegin blijft een citaat)
    t = t.replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, '$1<strong>$2</strong>');
    t = t.replace(/(^|[^\w])_(?!\s)([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
    t = t.replace(/(^|[^\w~])~(?!\s)([^~\n]+?)~(?![\w~])/g, '$1<del>$2</del>');

    // citaten (een regel die met > begint, na het escapen &gt;) en regeleinden
    const regels = t.split('\n');
    const uit = [];
    for (let i = 0; i < regels.length; i++) {
      if (/^&gt; ?/.test(regels[i])) {
        const quote = [];
        while (i < regels.length && /^&gt; ?/.test(regels[i])) quote.push(regels[i++].replace(/^&gt; ?/, ''));
        i--;
        uit.push(`<blockquote class="kg-citaat">${quote.join('<br>')}</blockquote>`);
      } else uit.push(regels[i]);
    }
    t = uit.join('\n').replace(/(<\/blockquote>)\n/g, '$1').replace(/\n(<blockquote)/g, '$1').replace(/\n/g, '<br>');

    return t.replace(/\u0001(\d+)\u0002/g, (_, n) => opzij[Number(n)]);
  }

  // ── bouwstenen ────────────────────────────────────────────────────────────────
  const platTekst = (t) => String(t && typeof t === 'object' ? t.text : (t == null ? '' : t));
  const plat = (t) => esc(platTekst(t)).replace(/\n/g, '<br>');
  const tekstHtml = (t, ctx) => {
    if (!t) return '';
    if (typeof t === 'object' && t.type === 'mrkdwn') return mrkdwnNaarHtml(t.text, ctx);
    return plat(t);
  };
  const beeld = (url, alt, klasse) => (veiligeUrl(url)
    ? `<img class="${klasse}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy">` : '');

  function actieAttrs(el, blockId, ctx) {
    const d = { action_id: el.action_id };
    if (blockId != null) d.block_id = blockId;
    d.type = el.type;
    if (el.value != null) d.value = String(el.value);
    return ` data-actie="${esc(JSON.stringify(d))}" data-scherm="${esc((ctx && ctx.schermId) || '')}" data-type="${esc(el.type)}"`;
  }

  const optieHtml = (o, gekozen) => `<option value="${esc(o.value)}"${gekozen.has(String(o.value)) ? ' selected' : ''}>${plat(o.text)}</option>`;
  const gekozenSet = (el) => new Set([el.initial_option, ...(el.initial_options || [])].filter(Boolean).map((o) => String(o.value)));

  function selectHtml(el, attrs, opties, meer) {
    const gekozen = gekozenSet(el);
    const groepen = (el.option_groups || []).map((g) => `<optgroup label="${esc(platTekst(g.label))}">${(g.options || []).map((o) => optieHtml(o, gekozen)).join('')}</optgroup>`).join('');
    const kop = meer ? '' : `<option value=""${gekozen.size ? '' : ' selected'} disabled>${plat(el.placeholder) || '&hellip;'}</option>`;
    return `<select class="kg-keuze"${attrs}${meer ? ' multiple' : ''}>${kop}${(opties || []).map((o) => optieHtml(o, gekozen)).join('')}${groepen}</select>`;
  }

  function groepHtml(el, attrs, soort, naam, legend) {
    const gekozen = gekozenSet(el);
    const items = (el.options || []).map((o) => `<label class="kg-optie"><input type="${soort}" name="${esc(naam)}" value="${esc(o.value)}"${gekozen.has(String(o.value)) ? ' checked' : ''}> <span>${plat(o.text)}</span>${o.description ? ` <small>${plat(o.description)}</small>` : ''}</label>`);
    return `<fieldset class="kg-groep"${attrs}>${legend ? `<legend class="kg-label">${legend}</legend>` : ''}${items.join('')}</fieldset>`;
  }

  // inInput: veld in een input-blok (name + data-type, geen data-actie); anders een actie met data-actie.
  function elementHtml(el, blockId, ctx, inInput) {
    if (!el || typeof el !== 'object') return '';
    const naam = `${blockId == null ? '' : blockId}.${el.action_id}`;
    const attrs = inInput
      ? ` name="${esc(naam)}" data-type="${esc(el.type)}"`
      : actieAttrs(el, blockId, ctx);
    const groepAttrs = inInput ? ` data-type="${esc(el.type)}"` : actieAttrs(el, blockId, ctx);
    const ph = ` placeholder="${esc(platTekst(el.placeholder))}"`;
    switch (el.type) {
      case 'button': {
        if (!el.action_id) {
          return veiligeUrl(el.url) ? `<a class="kg-knop" href="${esc(el.url)}" target="_blank" rel="noopener">${plat(el.text)}</a>` : '';
        }
        const stijl = el.style === 'primary' || el.style === 'danger' ? ` kg-knop--${el.style}` : '';
        const bev = el.confirm && el.confirm.text ? ` data-bevestig="${esc(platTekst(el.confirm.text))}"` : '';
        return `<button type="button" class="kg-knop${stijl}"${actieAttrs(el, blockId, ctx)}${bev}>${plat(el.text)}</button>`;
      }
      case 'static_select': return selectHtml(el, attrs, el.options, false);
      case 'multi_static_select': return selectHtml(el, attrs, el.options, true);
      case 'overflow': {
        const kop = '<option value="" selected disabled>&#8943;</option>';
        return `<select class="kg-keuze kg-overflow"${attrs}>${kop}${(el.options || []).map((o) => optieHtml(o, new Set())).join('')}</select>`;
      }
      case 'users_select': {
        const namen = (ctx && ctx.namen) || {};
        const opties = Object.keys(namen).map((id) => ({ value: id, text: namen[id] }));
        return selectHtml({ ...el, initial_option: el.initial_user ? { value: el.initial_user } : undefined }, attrs, opties, false);
      }
      case 'radio_buttons': return groepHtml(el, groepAttrs, 'radio', naam);
      case 'checkboxes': return groepHtml(el, groepAttrs, 'checkbox', naam);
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
      case 'header': return `<h2 class="kg-kop">${plat(b.text)}</h2>`;
      case 'image': {
        const img = beeld(b.image_url, b.alt_text, 'kg-beeld');
        return img ? `<figure class="kg-figuur">${img}${b.title ? `<figcaption>${plat(b.title)}</figcaption>` : ''}</figure>` : '';
      }
      case 'input': {
        if (b.block_id == null || !b.element || b.element.type === 'file_input') return NIET_IN_SLACK; // de server neemt dit niet aan
        const hint = b.hint ? `<small class="kg-hint">${plat(b.hint)}</small>` : '';
        const titel = `${plat(b.label)}${b.optional ? '' : ' *'}`;
        const soort = { radio_buttons: 'radio', checkboxes: 'checkbox' }[b.element.type];
        if (soort) { // geen omliggend label: dat zou optie 1 activeren
          const naam = `${b.block_id}.${b.element.action_id}`;
          return `<div class="kg-veld">${groepHtml(b.element, ` data-type="${esc(b.element.type)}"`, soort, naam, titel)}${hint}</div>`;
        }
        return `<div class="kg-veld"><label class="kg-label"><span>${plat(b.label)}${b.optional ? '' : ' *'}</span>${elementHtml(b.element, b.block_id, ctx, true)}</label>${hint}</div>`;
      }
      case 'card': return kaartHtml(b, ctx);
      case 'carousel': return `<div class="kg-carrousel">${(b.elements || []).map((e) => blokHtml(e, ctx)).join('')}</div>`;
      case 'container': {
        const kind = (b.child_blocks || []).map((k) => blokHtml(k, ctx)).join('');
        if (b.is_collapsible) return `<details class="kg-container"${b.default_collapsed ? '' : ' open'}><summary>${tekstHtml(b.title, ctx)}</summary>${kind}</details>`;
        return `<div class="kg-container">${b.title ? `<div class="kg-container-titel">${tekstHtml(b.title, ctx)}</div>` : ''}${kind}</div>`;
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

  return { blokkenNaarHtml, mrkdwnNaarHtml };
}));
