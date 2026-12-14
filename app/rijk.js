// De Tempel 2.0, Het Rijk (spec §5): een podium voor de top drie (volgorde 2-1-3, kroon op de eerste), de rest van de
// ranglijst als rijen, de seizoenskaart, een veegrij Zegezaal / Galerij / Weefsel, de rijen voor de andere Rijk-acties
// (ACTIES met tab 'rijk', alleen als zichtbaar(stand) waar is) en de Naslag: de overige opties van de Home-keuzelijsten
// home_menu_rijk en home_menu_recht. Een naslag-optie of veegkaart opent het venster van de bot in één tik
// (Actiescherm.stuurHomeKeuze); een Rijk-actie met definitie opent het actiescherm.
// Het pure deel (podium, rijkHtml) draait ook in Node (lib/apprijk.test.js).
// Beveiliging: alle tekst en elk attribuut door esc(); geen style= in de HTML.
// Laadt na opmaak.js en acties.js; Tempel en Actiescherm pas bij gebruik.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./acties.js')) : fabriek(root.Opmaak, root.Acties);
  if (node) module.exports = api;
  else root.Rijk = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Acties) {
  'use strict';

  const { esc } = Opmaak;
  const lijst = (l) => (Array.isArray(l) ? l.filter((x) => x != null) : []);
  const getal = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
  const initialen = (naam) => String(naam == null ? '' : naam).trim().split(/\s+/).map((w) => Array.from(w)[0] || '').join('').slice(0, 2).toUpperCase() || '?';

  // De veegrij: de opties van home_menu_rijk die een eigen kaart krijgen, met beeld en tint.
  const VEEG = [['zegezaal', '🏛️', 'handel'], ['galerij', '🖼️', 'rijk'], ['weefsel', '🕸️', 'strijd']];
  const MENU_RIJK = 'home_menu_rijk';
  const MENU_RECHT = 'home_menu_recht';

  // Een teken vooraan (🏛️ Zegezaal) wordt het beeld van de kaart (zoals in spelen.js).
  const TEKEN = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;
  function splitTeken(tekst) {
    const m = TEKEN.exec(tekst);
    return m && m[0].length < tekst.length ? { teken: m[1], rest: tekst.slice(m[0].length) } : { teken: '', rest: tekst };
  }

  // [tweede, eerste, derde] uit de leden (al gesorteerd, gelijkspel houdt de volgorde van de stand). Bij minder dan drie
  // leden vallen de lege plekken weg: met twee leden [tweede, eerste], met één [eerste].
  function podium(leden) {
    const l = lijst(leden);
    return [l[1], l[0], l[2]].filter(Boolean);
  }

  const wieIk = (stand) => (stand && stand.ik && stand.ik.id) || null;

  function podiumHtml(stand) {
    const leden = lijst(stand.leden);
    const ik = wieIk(stand);
    const NAMEN = ['Eerste', 'Tweede', 'Derde'];
    const plekken = podium(leden).map((lid) => {
      const nr = leden.indexOf(lid) + 1;
      const zelf = ik != null && lid.id === ik;
      const naam = String(lid.naam || '');
      return `<li class="rj-plek rj-plek--${nr}${zelf ? ' rj-ik' : ''}" aria-label="${esc(`${NAMEN[nr - 1]} plek: ${naam}${zelf ? ' (u)' : ''}, ${getal(lid.punten)} punten`)}">`
        + (nr === 1 ? '<span class="rj-kroon" aria-hidden="true">👑</span>' : '')
        + `<span class="rj-av" aria-hidden="true">${esc(initialen(naam))}</span>`
        + `<span class="rj-naam" aria-hidden="true">${esc(naam)}${zelf ? ' <span class="rj-u">u</span>' : ''}</span>`
        + `<span class="rj-pt" aria-hidden="true">${esc(getal(lid.punten))} pt</span>`
        + `<span class="rj-sokkel" aria-hidden="true">${nr}</span></li>`;
    });
    return plekken.length ? `<section class="rj-sectie" aria-label="De top drie"><ol class="rj-podium">${plekken.join('')}</ol></section>` : '';
  }

  function rangHtml(stand) {
    const leden = lijst(stand.leden);
    const rest = leden.slice(3);
    if (!rest.length) return '';
    const ik = wieIk(stand);
    return '<section class="rj-sectie" aria-label="De rest van de ranglijst"><ol class="rj-lijst kaart" start="4">'
      + rest.map((lid, i) => {
        const zelf = ik != null && lid.id === ik;
        const naam = String(lid.naam || '');
        return `<li class="rj-rij${zelf ? ' rj-ik' : ''}"><span class="rj-nr">${i + 4}</span>`
          + `<span class="rj-av rj-av--klein" aria-hidden="true">${esc(initialen(naam))}</span>`
          + `<span class="rj-tx"><span class="rj-rijnaam">${esc(naam)}${zelf ? ' <span class="rj-u">u</span>' : ''}</span>`
          + (lid.rang ? `<small>${lid.emoji ? `${esc(lid.emoji)} ` : ''}${esc(lid.rang)}</small>` : '') + '</span>'
          + `<span class="rj-rijpt">${esc(getal(lid.punten))}</span></li>`;
      }).join('') + '</ol></section>';
  }

  function seizoenHtml(stand) {
    const s = stand.seizoen;
    if (!s || typeof s !== 'object') return '';
    let v = getal(s.voortgang);
    if (v > 1) v /= 100;
    const pct = Math.round(Math.min(1, Math.max(0, v)) * 100);
    const label = [s.nummer != null ? `Seizoen ${s.nummer}` : 'Seizoen', s.week != null ? `week ${s.week}` : ''].filter(Boolean).join(' · ');
    return '<section class="rj-sectie rj-seizoen kaart" aria-label="Het seizoen">'
      + `<p class="rj-seizoen-label">${esc(label)}</p>`
      + `<p class="rj-seizoen-naam">${esc(s.naam || '')}</p>`
      + `<progress class="kg-balk" value="${pct}" max="100" aria-label="${esc(`Het seizoen is voor ${pct}% bevrijd`)}">${pct}%</progress>`
      + `<small>${s.fase ? `${esc(s.fase)} · ` : ''}${pct}% bevrijd${s.bijdrage ? ` · uw bijdrage ${esc(getal(s.bijdrage))}` : ''}</small></section>`;
  }

  const rijHtml = (attrs, icoon, titel, sub = '') => `<li><button type="button" class="rj-actie" ${attrs}>`
    + `<span class="rj-actie-icoon" aria-hidden="true">${esc(icoon)}</span>`
    + `<span class="rj-actie-tx"><span class="rj-actie-titel">${esc(titel)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
    + '<span class="rj-pijl" aria-hidden="true">›</span></button></li>';

  // Een zichtbaar() dat gooit (bijv. stand.rollen ontbreekt) verbergt de rij.
  const zichtbaar = (d, stand) => { try { return !!d.zichtbaar(stand); } catch (e) { return false; } };

  // rijkHtml(stand, homeBlokken, { acties }): homeBlokken (Tempel.homeBlokken) levert de naslag-opties; zonder Home
  // vallen die weg (de rest staat er dan wel).
  function rijkHtml(stand, homeBlokken, opties) {
    if (!stand || typeof stand !== 'object') return '';
    const acties = (opties && opties.acties) || Acties.ACTIES;
    const home = Array.isArray(homeBlokken) ? homeBlokken : [];
    let html = podiumHtml(stand) + rangHtml(stand) + seizoenHtml(stand);

    const rijk = Acties.menuOpties(home, MENU_RIJK);
    const veeg = VEEG.map(([sleutel, beeld, tint]) => {
      const o = rijk.find((x) => x.value === sleutel);
      if (!o) return null;
      const { teken, rest } = splitTeken(o.tekst);
      return { sleutel, beeld: teken || beeld, tint, titel: rest || o.tekst };
    }).filter(Boolean);
    if (veeg.length) {
      html += '<section class="rj-sectie" aria-label="Zegezaal, galerij en weefsel"><h2 class="tl-kop">Zegezaal &amp; galerij</h2>'
        + `<ul class="sp-rij">${veeg.map((k) => `<li><button type="button" class="sp-kaart sp-kaart--${esc(k.tint)}" data-rj-menu="${esc(MENU_RIJK)}" data-rj-keuze="${esc(k.sleutel)}">`
          + `<span class="sp-icoon" aria-hidden="true">${esc(k.beeld)}</span><span class="sp-titel">${esc(k.titel)}</span></button></li>`).join('')}</ul></section>`;
    }

    const defs = acties.filter((d) => d && d.tab === 'rijk' && d.sectie !== 'naslag' && (typeof d.zichtbaar !== 'function' || zichtbaar(d, stand)));
    if (defs.length) {
      html += '<section class="rj-sectie" aria-label="Acties van het rijk"><h2 class="tl-kop">Uit naam van het rijk</h2>'
        + `<ul class="rj-acties kaart">${defs.map((d) => rijHtml(`data-rj-open="${esc(d.id)}"`, d.icoon || '🏛️', d.titel || d.id)).join('')}</ul></section>`;
    }

    const eigen = new Set(VEEG.map((v) => v[0]));
    const naslag = [
      ...rijk.filter((o) => !eigen.has(o.value)).map((o) => ({ menu: MENU_RIJK, ...o })),
      ...Acties.menuOpties(home, MENU_RECHT).map((o) => ({ menu: MENU_RECHT, ...o })),
    ];
    if (naslag.length) {
      html += '<section class="rj-sectie" aria-label="Naslag"><h2 class="tl-kop">Naslag</h2>'
        + `<ul class="rj-acties kaart">${naslag.map((o) => {
          const { teken, rest } = splitTeken(o.tekst);
          return rijHtml(`data-rj-nmenu="${esc(o.menu)}" data-rj-nkeuze="${esc(o.value)}"`, teken || '📜', rest || o.tekst, o.menu === MENU_RECHT ? 'Recht & Raad' : '');
        }).join('')}</ul></section>`;
    }
    return html;
  }

  const api = { VEEG, podium, rijkHtml };
  if (typeof document === 'undefined') return api;

  // ── In de browser: tekenen bij een nieuwe stand of Home, en de tikken ──
  const $ = (id) => document.getElementById(id);
  let vorige = '';
  let vinger = false; // een vinger op de veegrij: dan niet onder hem weg tekenen
  let later = false;

  const FOCUS = '[data-rj-open], [data-rj-nkeuze], [data-rj-keuze]';
  function focusKiezer(f) {
    const d = f.dataset;
    const q = (s) => CSS.escape(s);
    if (d.rjOpen != null) return `[data-rj-open="${q(d.rjOpen)}"]`;
    if (d.rjNkeuze != null) return `[data-rj-nmenu="${q(d.rjNmenu || '')}"][data-rj-nkeuze="${q(d.rjNkeuze)}"]`;
    if (d.rjKeuze != null) return `[data-rj-menu="${q(d.rjMenu || '')}"][data-rj-keuze="${q(d.rjKeuze)}"]`;
    return null;
  }

  // Het podium rijst alleen bij de eerste tekening van een top drie, of als die verandert (wie waar staat); niet bij
  // elke verversing. De klasse gaat erop tot de animatie klaar is: een verborgen tab (display: none) speelt pas als hij
  // in beeld komt, en daarna gaat de klasse eraf, anders speelt hij bij elk tabbezoek opnieuw. Wat al begon te spelen,
  // telt als gezien.
  let podiumNu = null;
  let podiumGezien = null;
  function podiumOp(el, stand) {
    podiumNu = podium(stand.leden).map((l) => l.id).join(' ');
    const ol = el.querySelector('.rj-podium');
    if (ol && podiumNu !== podiumGezien) ol.classList.add('rj-podium--op');
  }

  function teken() {
    const el = $('rijk');
    const T = window.Tempel;
    if (!el || !T) return;
    // Nog geen stand: het grapje dat wacht, of na een mislukte lading de uitleg (grapjes.js, wachtSoort).
    if (window.Grapjes && window.Grapjes.toonWacht(el, window.Grapjes.wachtSoort(T))) return;
    if (!T.stand) return;
    if (vinger) { later = true; return; }
    const html = rijkHtml(T.stand, T.homeBlokken);
    if (html === vorige) return;
    const rol = el.closest('.rol');
    const boven = rol ? rol.scrollTop : 0;
    const opzij = [...el.querySelectorAll('.sp-rij')].map((c) => c.scrollLeft);
    const f = document.activeElement && el.contains(document.activeElement) && document.activeElement.matches(FOCUS) ? document.activeElement : null;
    const focus = f ? focusKiezer(f) : null;
    el.innerHTML = html;
    vorige = html;
    podiumOp(el, T.stand);
    el.querySelectorAll('.sp-rij').forEach((c, i) => { if (opzij[i]) c.scrollLeft = opzij[i]; });
    if (rol && rol.scrollTop !== boven) rol.scrollTop = boven;
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
  }

  function stuurKeuze(menu, keuze) {
    const T = window.Tempel;
    const ik = T.stand && T.stand.ik;
    window.Actiescherm.stuurHomeKeuze(menu, keuze, { vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Het Rijk' });
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('#rijk [data-rj-open], #rijk [data-rj-nkeuze], #rijk [data-rj-keuze]');
    if (!t || t.disabled) return;
    if (t.dataset.rjOpen) window.Actiescherm.open(t.dataset.rjOpen, {});
    else if (t.dataset.rjNkeuze) stuurKeuze(t.dataset.rjNmenu, t.dataset.rjNkeuze);
    else stuurKeuze(t.dataset.rjMenu, t.dataset.rjKeuze);
  });
  document.addEventListener('animationstart', (ev) => {
    if (ev.animationName === 'podium-op' && ev.target.closest && ev.target.closest('#rijk')) podiumGezien = podiumNu;
  });
  // De eerste plek wacht het langst (app.css): als die klaar is, staan ze er alle drie.
  document.addEventListener('animationend', (ev) => {
    if (ev.animationName !== 'podium-op' || !ev.target.classList || !ev.target.classList.contains('rj-plek--1')) return;
    const ol = ev.target.closest('.rj-podium');
    if (ol) ol.classList.remove('rj-podium--op');
  });
  const opRij = (ev) => !!(ev.target && ev.target.closest && ev.target.closest('#rijk .sp-rij'));
  document.addEventListener('touchstart', (ev) => { if (opRij(ev)) vinger = true; }, { passive: true });
  const los = () => {
    if (!vinger) return;
    vinger = false;
    if (later) { later = false; setTimeout(teken, 350); } // even wachten tot hij uitgegleden is
  };
  document.addEventListener('touchend', los, { passive: true });
  document.addEventListener('touchcancel', los, { passive: true });

  const bijNieuws = () => { if (!(window.Tempel && window.Tempel.verversing)) teken(); };
  document.addEventListener('tempel:stand', bijNieuws);
  document.addEventListener('tempel:home', bijNieuws);
  document.addEventListener('tempel:ververst', teken);
  document.addEventListener('tempel:uit', () => {
    vorige = '';
    vinger = false;
    later = false;
    podiumNu = null;
    podiumGezien = null;
    if ($('rijk')) $('rijk').innerHTML = '';
    teken(); // het wachten, voor wie straks weer inlogt
  });

  return { ...api, teken };
}));
