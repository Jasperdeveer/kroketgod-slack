// De bloklaag van De Tempel (spec §3): tekent de blokken van de bot als eigen app-onderdelen. Een profielkaart, kaarten
// per groep van de Home, tegels voor knoppen, lijsten met rijen, menu's die een scherm induwen en een ranglijst.
// Wat hij niet herkent, gaat naar app/blokken.js (de algemene weergave). Zo werkt een nieuwe functie van de bot meteen,
// en gaat er nooit een knop of tekst verloren (de pariteitstest: lib/apppariteit.js, scripts/rooktest/app-pariteit.js).
// Puur: geen DOM, geen netwerk. Werkt in de browser (window.Tempellaag, na opmaak.js en blokken.js) en in Node.
// Beveiligingsgrens: zoals blokken.js. Alle tekst gaat door Opmaak.opmaak of esc(), elk attribuut door esc().

(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./blokken.js')) : fabriek(root.Opmaak, root.Blokken);
  if (node) module.exports = api;
  else root.Tempellaag = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Blokken) {
  'use strict';

  const { esc } = Opmaak;
  const sier = (ctx) => ({ ...(ctx || {}), sier: true });
  const opmaak = (t, ctx) => Opmaak.opmaak(t, sier(ctx));
  const platTekst = (t) => String(t && typeof t === 'object' ? t.text : (t == null ? '' : t));
  const tekstVan = (t, ctx) => (t && typeof t === 'object' && t.type === 'mrkdwn' ? opmaak(t.text, ctx) : esc(platTekst(t)));
  const DOOR = '<svg class="tl-door" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>';

  // Het pictogram vooraan een tekst ("⚔️ Duelleren" → ⚔️ en "Duelleren"), of een :emoji: van de werkruimte.
  const PICTO = /^((?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}️‍⃣])+)\s*/u;
  function splitIcoon(tekst, ctx) {
    const s = String(tekst == null ? '' : tekst).trim();
    const m = PICTO.exec(s);
    if (m) return { icoon: esc(m[1]), rest: s.slice(m[0].length) };
    const e = /^:([a-z0-9_+-]{1,64}):\s*/i.exec(s);
    const html = e ? Opmaak.emojiHtml(e[1], ctx) : null;
    if (html) return { icoon: html, rest: s.slice(e[0].length) };
    return { icoon: '', rest: s };
  }
  const zonderIcoon = (t) => splitIcoon(t).rest;

  const bevestig = (el) => (el.confirm && el.confirm.text ? ` data-bevestig="${esc(platTekst(el.confirm.text))}"` : '');
  const stijlKlas = (el, basis) => (el.style === 'primary' ? ` ${basis}--hoofd` : el.style === 'danger' ? ` ${basis}--gevaar` : '');
  const isKnop = (el) => !!el && el.type === 'button' && !!el.action_id;
  const groepVan = (b) => { const m = /^top_([a-z0-9]+)_\d+$/.exec((b && b.block_id) || ''); return m ? m[1] : null; };
  const kaart = (html) => `<div class="kaart tl-kaart">${html}</div>`;
  const ontSlack = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); // Slack-mrkdwn → tekst
  const isObject = (x) => !!x && typeof x === 'object';

  // ── Profielkaart: top_kop (de naam), top_wie (rang en cijfers), top_voortgang (de balk naar de volgende rang) ──
  // De eerste regel geeft rang en cijfers; wat eronder staat (een bondgenoot …) komt onder de tegels.
  function cijfers(tekst, ctx) {
    const [regel, ...meer] = String(tekst).split('\n');
    const delen = regel.split(' · ');
    const tegels = [];
    for (const d of delen.slice(1)) {
      const m = /^\*?(#?\d[\d.,]*)\*?\s+(.+)$/.exec(d.trim());
      if (!m) return null;
      tegels.push(`<div class="tl-cijfer"><b>${esc(m[1])}</b><span>${opmaak(m[2], ctx)}</span></div>`);
    }
    if (tegels.length < 2) return null;
    const extra = meer.join('\n').trim();
    return { rang: `<span class="tl-rang">${opmaak(delen[0], ctx)}</span>`,
      cijfers: `<div class="tl-cijfers">${tegels.join('')}</div>${extra ? `<div class="tl-profiel-extra">${opmaak(extra, ctx)}</div>` : ''}` };
  }
  function voortgang(b, ctx) {
    const e = (b.elements || [])[0];
    const t = e && e.type === 'mrkdwn' ? e.text : null;
    const m = t ? /^`[▓░█▒]{1,40}` \*(\d+)\/(\d+)\*\s*(.*)$/.exec(t) : null;
    if (!m || (b.elements || []).length !== 1) return `<div class="tl-profiel-tekst">${Blokken.blokHtml(b, ctx)}</div>`;
    const [links, ...rechts] = m[3].split(' — ');
    return `<div class="tl-voortgang"><progress class="kg-balk" value="${m[1]}" max="${m[2]}">${m[1]}/${m[2]}</progress>`
      + `<div class="tl-balk-uitleg"><span><b>${m[1]}/${m[2]}</b> ${opmaak(links, ctx)}</span>`
      + (rechts.length ? `<span>${opmaak(rechts.join(' — '), ctx)}</span>` : '') + '</div></div>';
  }
  function profiel(kop, wie, verder, ctx) {
    const { icoon, rest } = splitIcoon(platTekst(kop.text), ctx);
    const letter = (rest.match(/\p{L}/u) || ['?'])[0].toLocaleUpperCase('nl');
    let onder = '';
    let rang = '';
    if (wie) {
      const c = wie.text && wie.text.type === 'mrkdwn' && !wie.accessory && !wie.fields ? cijfers(wie.text.text, ctx) : null;
      if (c) { rang = c.rang; onder += c.cijfers; } else onder += `<div class="tl-profiel-tekst">${Blokken.blokHtml(wie, ctx)}</div>`;
    }
    for (const b of verder) onder += voortgang(b, ctx);
    return '<section class="tl-profiel kaart"><div class="tl-profiel-kop">'
      + `<span class="tl-avatar"><span class="paneerbal paneerbal--groot" aria-hidden="true">${esc(letter)}</span>`
      + `${icoon ? `<span class="tl-teken">${icoon}</span>` : ''}</span>`
      + `<div class="tl-profiel-wie"><h2 class="tl-naam">${esc(rest)}</h2>${rang}</div>`
      + `</div>${onder}</section>`;
  }

  // ── Tegels: een carrousel van kaarten met één knop, of een rij van minstens vier knoppen ──
  function tegel({ el, blockId, titel, body, foto, ctx }) {
    const naamBron = titel != null ? titel : platTekst(el.text);
    const { icoon, rest: naam } = splitIcoon(naamBron, ctx);
    const knopIcoon = splitIcoon(platTekst(el.text), ctx);
    let beeld = icoon || knopIcoon.icoon;
    beeld = foto ? `<img class="tl-tegel-foto" src="${esc(foto)}" alt="" loading="lazy" decoding="async">`
      : beeld ? `<span class="tl-tegel-icoon">${beeld}</span>`
        : el.style === 'primary' ? '<img class="tl-tegel-beeld" src="icoon-180.png" alt="">' : '<span class="tl-tegel-icoon tl-punt" aria-hidden="true"></span>';
    const knopNaam = knopIcoon.rest;
    return `<button type="button" class="tl-tegel${stijlKlas(el, 'tl-tegel')}"${Blokken.actieAttrs(el, blockId, ctx)}${bevestig(el)}>`
      + `${beeld}<span class="tl-tegel-naam">${esc(naam)}</span>`
      + (body ? `<span class="tl-tegel-tekst">${tekstVan(body, ctx)}</span>` : '')
      + (titel != null && knopNaam.toLocaleLowerCase('nl') !== naam.toLocaleLowerCase('nl') ? `<span class="tl-tegel-knop">${esc(knopNaam)}</span>` : '')
      + '</button>';
  }
  // Een kaart met een plaatje (homeBeelden in productie) mag ook: het plaatje komt op de tegel. Een ondertitel niet,
  // want die heeft op een tegel geen plek (er gaat niets weg).
  const tegelKaart = (k) => isObject(k) && k.type === 'card' && !k.subtitle && Array.isArray(k.actions) && k.actions.length === 1
    && isKnop(k.actions[0]) && !(k.body && /[<\n]/.test(platTekst(k.body)));
  const fotoVan = (k) => (isObject(k.hero_image) ? Opmaak.beeldUrl(k.hero_image.image_url) : null);
  function tegels(b, ctx) {
    if (b.type === 'carousel' && (b.elements || []).length && b.elements.every(tegelKaart)) {
      return `<div class="tl-tegels">${b.elements.map((k) => tegel({ el: k.actions[0], blockId: k.block_id, titel: platTekst(k.title), body: k.body, foto: fotoVan(k), ctx })).join('')}</div>`;
    }
    if (b.type === 'actions' && (b.elements || []).length >= 4 && b.elements.every(isKnop)) {
      return `<div class="tl-tegels">${b.elements.map((el) => tegel({ el, blockId: b.block_id, ctx })).join('')}</div>`;
    }
    return null;
  }

  // ── Lijst: secties met alleen tekst en een knop ernaast worden rijen ──
  // Niet met een link in de tekst: een <a> in de rij-knop zou de link openen én de knop indrukken.
  const lijstSectie = (b) => isObject(b) && b.type === 'section' && isObject(b.text) && !b.fields && isKnop(b.accessory)
    && !/<(?:https?:|mailto:)/i.test(platTekst(b.text));
  function rij(b, ctx) {
    const el = b.accessory;
    const ruw = b.text.type === 'mrkdwn' ? b.text.text : platTekst(b.text);
    const { icoon, rest } = splitIcoon(ruw, ctx);
    const knopTekst = platTekst(el.text);
    const label = `${Opmaak.vanSlack ? Opmaak.vanSlack(ruw, ctx.namen).tekst.replace(/[*_~`]/g, '') : ruw} — ${knopTekst}`;
    const tekst = b.text.type === 'mrkdwn' ? opmaak(rest, ctx) : esc(rest);
    return `<button type="button" class="tl-rij${stijlKlas(el, 'tl-rij')}"${Blokken.actieAttrs(el, b.block_id, ctx)}${bevestig(el)} aria-label="${esc(label)}">`
      + `<span class="tl-icoon">${icoon || '<span class="tl-punt" aria-hidden="true"></span>'}</span><span class="tl-rij-tekst">${tekst}</span>`
      + (/^open$/i.test(knopTekst.trim()) ? '' : `<span class="tl-rij-knop">${esc(zonderIcoon(knopTekst))}</span>`)
      + `${DOOR}</button>`;
  }

  // ── Ranglijst: een tabel waarvan de eerste kolom # heet ──
  const cel = (c) => (c == null ? '' : typeof c !== 'object' ? String(c) : typeof c.text === 'string' ? c.text : (c.elements || []).map(cel).join(''));
  const MEDAILLE = { 1: '🥇', 2: '🥈', 3: '🥉' };
  function ranglijst(b) {
    const rijen = (b.rows || []).map((r) => (Array.isArray(r) ? r : []).map(cel));
    if (!rijen.length || rijen[0][0] !== '#' || rijen[0].length < 3) return null;
    const [kop, ...data] = rijen;
    const li = data.map((r) => {
      const ik = /\(u\)\s*$/.test(r[1] || '');
      const plek = String(r[0] || '').trim();
      const medaille = Object.hasOwn(MEDAILLE, plek) ? MEDAILLE[plek] : null;
      // De kopregel is voor schermlezers verborgen: de eenheid staat daarom onzichtbaar achter elke waarde.
      return `<li class="tl-ranglijst-rij${ik ? ' tl-ranglijst-ik' : ''}">`
        + (medaille ? `<span class="tl-plek" role="img" aria-label="Plek ${esc(plek)}">${medaille}</span>` : `<span class="tl-plek">${esc(plek)}</span>`)
        + `<span class="tl-naam-rij">${esc(r[1])}</span>`
        + r.slice(2).map((w, j) => `<span class="tl-waarde">${esc(w)}${kop[j + 2] ? `<span class="tl-vh"> ${esc(kop[j + 2])}</span>` : ''}</span>`).join('')
        + '</li>';
    });
    return `<ol class="tl-ranglijst kaart"><li class="tl-ranglijst-kop" aria-hidden="true">${kop.map((h) => `<span>${esc(h)}</span>`).join('')}</li>${li.join('')}</ol>`;
  }

  // ── Menu's (alleen de Home): een ingeklapte groep of een keuzelijst wordt een rij die een scherm induwt ──
  const groepSleutel = (b) => `groep:${platTekst(b.title).toLocaleLowerCase('nl')}`;
  const keuzeSleutel = (b, el) => `keuze:${b.block_id || ''}.${el.action_id}`;
  const isMenuGroep = (b) => b && b.type === 'container' && b.is_collapsible && b.default_collapsed && b.title;
  const isMenuKeuzes = (b) => b && b.type === 'actions' && (b.elements || []).length && b.elements.every((e) => e && e.type === 'static_select' && e.action_id);
  function menurij(sleutel, titel, icoon, aantal) {
    return `<button type="button" class="tl-menurij" data-menu="${esc(sleutel)}">`
      + `<span class="tl-icoon">${icoon || '<span class="tl-punt" aria-hidden="true"></span>'}</span>`
      + `<span class="tl-menurij-naam">${esc(Opmaak.zinsletters(titel))}</span>`
      + (aantal ? `<span class="tl-aantal">${aantal}</span>` : '') + `${DOOR}</button>`;
  }
  function groepRij(b, ctx) {
    const t = splitIcoon(platTekst(b.title), ctx);
    let icoon = t.icoon;
    for (const k of b.child_blocks || []) {
      if (icoon) break;
      if (k && k.type === 'section' && k.text) icoon = splitIcoon(platTekst(k.text), ctx).icoon;
    }
    return menurij(groepSleutel(b), t.rest, icoon, (b.child_blocks || []).filter(lijstSectie).length);
  }
  function keuzeRij(b, el, ctx) {
    const t = splitIcoon(platTekst(el.placeholder), ctx);
    const aantal = opties(el.options).length + opties(el.option_groups).reduce((n, g) => n + opties(g.options).length, 0);
    return menurij(keuzeSleutel(b, el), t.rest || el.action_id, t.icoon, aantal);
  }

  const opties = (l) => (Array.isArray(l) ? l.filter(isObject) : []); // een kapotte optie (null …) valt weg
  function keuzeLijst(b, el, ctx) {
    const gekozen = el.initial_option ? String(el.initial_option.value) : null;
    const optieRij = (o) => {
      const tekst = platTekst(o.text);
      const { icoon, rest } = splitIcoon(tekst, ctx);
      const aan = gekozen !== null && String(o.value) === gekozen;
      return `<button type="button" class="tl-rij${aan ? ' tl-rij--gekozen' : ''}"${Blokken.actieAttrs(el, b.block_id, ctx)}`
        + ` data-keuze="${esc(JSON.stringify({ selected_option: { value: String(o.value) } }))}" aria-label="${esc(tekst)}"${aan ? ' aria-current="true"' : ''}>`
        + `<span class="tl-icoon">${icoon || '<span class="tl-punt" aria-hidden="true"></span>'}</span><span class="tl-rij-tekst">${esc(rest)}</span>`
        + (o.description ? `<small class="tl-rij-sub">${esc(platTekst(o.description))}</small>` : '')
        + `${aan ? '<span class="tl-vink" aria-hidden="true">✓</span>' : ''}${DOOR}</button>`;
    };
    const lijst = (opties) => `<div class="tl-lijst kaart">${opties.map(optieRij).join('')}</div>`;
    let html = opties(el.options).length ? lijst(opties(el.options)) : '';
    for (const g of opties(el.option_groups)) html += `<div class="kg-tussenkop">${esc(platTekst(g.label))}</div>${lijst(opties(g.options))}`;
    return html;
  }

  // ── Onderdelen ──
  // Elk blok (of een reeks blokken) wordt een onderdeel { html, eigen, menu }. eigen: een onderdeel met zijn eigen
  // vorm (tegels, lijst, kaart …) dat niet in de kaart van een groep hoeft. menu: een menurij (die komen samen).
  function onderdelen(blocks, ctx) {
    const lijst = Array.isArray(blocks) ? blocks.filter((b) => b && typeof b === 'object') : [];
    const uit = [];
    const thuis = !!ctx.home;
    for (let i = 0; i < lijst.length; i++) {
      const voor = uit.length;
      try {
        i = onderdeel(lijst, i, uit, ctx, thuis);
      } catch (e) {
        // Een kapot blok mag het scherm niet leegmaken (zoals in blokken.js): het gaat zoals het is, en de blokken die
        // het meenam, komen elk weer langs.
        uit.length = voor;
        uit.push({ html: Blokken.blokHtml(lijst[i], ctx), eigen: false });
      }
    }
    return uit;
  }

  // Eén onderdeel vanaf lijst[i] in uit; geeft de index van het laatste blok dat het gebruikte.
  function onderdeel(lijst, i, uit, ctx, thuis) {
    const b = lijst[i];
    const groep = thuis ? groepVan(b) : null;

    if (thuis && b.type === 'header' && groep === 'kop') {
      const wie = lijst[i + 1] && groepVan(lijst[i + 1]) === 'wie' ? lijst[++i] : null;
      const verder = [];
      while (lijst[i + 1] && groepVan(lijst[i + 1]) === 'voortgang') verder.push(lijst[++i]);
      uit.push({ html: profiel(b, wie, verder, ctx), eigen: true });
      return i;
    }
    if (groep && !['kop', 'wie', 'voortgang'].includes(groep)) {
      const leden = [b];
      while (lijst[i + 1] && groepVan(lijst[i + 1]) === groep) leden.push(lijst[++i]);
      const html = groepKaart(leden, ctx);
      if (html) uit.push({ html, eigen: true });
      return i;
    }
    if (thuis && b.type === 'actions' && (b.elements || []).length === 1 && isKnop(b.elements[0]) && b.elements[0].action_id === 'home_verversen') {
      let voet = `<button type="button" class="tl-voet-knop"${Blokken.actieAttrs(b.elements[0], b.block_id, ctx)}>${esc(platTekst(b.elements[0].text))}</button>`;
      while (lijst[i + 1] && lijst[i + 1].type === 'context') voet += Blokken.blokHtml(lijst[++i], ctx);
      uit.push({ html: `<footer class="tl-voet">${voet}</footer>`, eigen: true });
      return i;
    }
    if (thuis && isMenuGroep(b)) { uit.push({ html: groepRij(b, ctx), eigen: true, menu: true }); return i; }
    if (thuis && isMenuKeuzes(b)) { for (const el of b.elements) uit.push({ html: keuzeRij(b, el, ctx), eigen: true, menu: true }); return i; }

    if (b.type === 'container') { uit.push({ html: container(b, ctx), eigen: true }); return i; }
    if (lijstSectie(b)) {
      const rijen = [rij(b, ctx)];
      while (lijstSectie(lijst[i + 1])) rijen.push(rij(lijst[++i], ctx));
      uit.push({ html: `<div class="tl-lijst kaart">${rijen.join('')}</div>`, eigen: true });
      return i;
    }
    const t = tegels(b, ctx);
    if (t) { uit.push({ html: t, eigen: true }); return i; }
    const r = (b.type === 'table' || b.type === 'data_table') ? ranglijst(b) : null;
    if (r) { uit.push({ html: r, eigen: true }); return i; }

    uit.push({ html: Blokken.blokHtml(b, ctx), eigen: false });
    return i;
  }

  // Onderdelen aan elkaar; menurijen samen in één kaart, en met inKaart ook de losse onderdelen.
  function rijg(delen, inKaart) {
    let html = '';
    for (let i = 0; i < delen.length; i++) {
      if (delen[i].menu) {
        let rijen = '';
        while (delen[i] && delen[i].menu) rijen += delen[i++].html;
        i--;
        html += `<nav class="tl-menu kaart" aria-label="Menu">${rijen}</nav>`;
      } else if (inKaart && !delen[i].eigen) {
        let los = '';
        while (delen[i] && !delen[i].eigen && !delen[i].menu) los += delen[i++].html;
        i--;
        html += kaart(los);
      } else html += delen[i].html;
    }
    return html;
  }

  const kopje = (titel) => `<h3 class="tl-kop">${titel}</h3>`;
  function container(b, ctx) {
    const binnen = { ...ctx, home: false };
    const titel = b.title ? tekstVan({ ...b.title, text: Opmaak.zinsletters(platTekst(b.title)) }, binnen) : '';
    const kind = rijg(onderdelen(b.child_blocks, binnen), true);
    if (b.is_collapsible && b.default_collapsed) {
      return `<details class="tl-uitklap kaart"><summary class="tl-uitklap-kop">${titel}${DOOR}</summary><div class="tl-uitklap-inhoud">${rijg(onderdelen(b.child_blocks, binnen), false)}</div></details>`;
    }
    return `<section class="tl-groep">${titel ? kopje(titel) : ''}${kind}</section>`;
  }

  // Een groep van de Home (top_<groep>_<n>): een kop uit een eerste regel in *HOOFDLETTERS*, de rest in een kaart.
  const KOPREGEL = /^((?:[\p{Extended_Pictographic}\p{Emoji_Modifier}️‍]|\s)*)\*([^*\n]+)\*((?:[\p{Extended_Pictographic}\p{Emoji_Modifier}️‍]|\s)*)$/u;
  function groepKaart(leden, ctx) {
    const blokken = leden.filter((b) => b.type !== 'divider');
    if (!blokken.length) return '';
    let titel = '';
    const eerste = blokken[0];
    if (eerste.type === 'header') {
      titel = esc(Opmaak.zinsletters(platTekst(eerste.text)));
      blokken.shift();
    } else if (eerste.type === 'section' && eerste.text && eerste.text.type === 'mrkdwn' && !eerste.fields && !eerste.accessory) {
      const [regel, ...rest] = eerste.text.text.split('\n');
      const m = KOPREGEL.exec(regel);
      if (m && Opmaak.zinsletters(m[2]) !== m[2]) {
        titel = esc(`${m[1]}${Opmaak.zinsletters(ontSlack(m[2]), ctx.namen)}${m[3]}`.trim());
        if (rest.join('\n').trim()) blokken[0] = { ...eerste, text: { ...eerste.text, text: rest.join('\n') } };
        else blokken.shift();
      }
    }
    const binnen = { ...ctx, home: false };
    return `<section class="tl-groep">${titel ? kopje(titel) : ''}${rijg(onderdelen(blokken, binnen), true)}</section>`;
  }

  // ── De ingang ──
  // ctx: die van blokken.js, plus home (alleen de Home: profielkaart, groepen, menu's en de voet).
  function tempelNaarHtml(blocks, ctx) {
    return rijg(onderdelen(blocks, ctx || {}), false);
  }

  // Het scherm achter een menurij: { titel, html }, of null als dat menu er niet (meer) is.
  function menuScherm(blocks, sleutel, ctx) {
    try { return menuSchermBinnen(blocks, sleutel, ctx); } catch (e) { return null; } // kapot: dan "Dat menu is er niet meer."
  }
  function menuSchermBinnen(blocks, sleutel, ctx) {
    const c = { ...(ctx || {}), home: false };
    const lijst = Array.isArray(blocks) ? blocks : [];
    if (String(sleutel).startsWith('groep:')) {
      const b = lijst.find((x) => isMenuGroep(x) && groepSleutel(x) === sleutel);
      return b ? { titel: Opmaak.zinsletters(zonderIcoon(platTekst(b.title))), html: rijg(onderdelen(b.child_blocks, c), false) } : null;
    }
    if (String(sleutel).startsWith('keuze:')) {
      for (const b of lijst) {
        if (!isMenuKeuzes(b)) continue;
        const el = b.elements.find((e) => keuzeSleutel(b, e) === sleutel);
        if (el) return { titel: Opmaak.zinsletters(zonderIcoon(platTekst(el.placeholder))) || el.action_id, html: keuzeLijst(b, el, c) };
      }
    }
    return null;
  }

  return { tempelNaarHtml, menuScherm };
}));
