// De Tempel 2.0, Spelen (spec §5): de tab met de spellen. Bovenaan één uitgelichte kaart (op vrijdagmiddag de veiling,
// anders het casino, anders het eerste gevecht), daaronder rasters met kaarten per sectie (Strijd, Geluk, Handel) in de
// volgorde van ACTIES, en de rij Overig: elke functie van de bot zonder eigen scherm (het vangnet dat app en Slack gelijk
// houdt, acties.js overig()). Elke kaart toont de statusregel van de bot, anders "klaar" of "—".
// Daartussen "Naslag": de opties van de keuzelijst home_menu_spel als rijen (zoals in rijk.js); een tik opent het venster van de
// bot in één tik (Actiescherm.stuurHomeKeuze). Een kaart met een definitie opent het actiescherm. Een Overig-kaart: een commando krijgt een scherm met één tekstvak
// (gebruik en verwacht als hint) dat als /kroketgod <naam> <tekst> gaat (Actiescherm.openDef); een Home-knop gaat zoals
// Slack hem stuurt (stuurHomeActie); een keuzelijst toont het blok uit de Home via de bloklaag.
// Geheime rollen (spec §2 punt 5, §9): de knoppen van de Verborgen Hand (verborgenhand_open) en de verrader (rk_sabotage_*)
// staan alleen in "Ook vandaag" van de eigen Home. Spelen laat alles wat Ook vandaag toont uit Overig (getoondDoorVandaag),
// altijd, ook als een aanroeper een eigen getoond meegeeft: Spelen is de tab die leden aan elkaar laten zien.
// De Tempel 3 (F5): onder een kaart staat de uitkomst van vandaag (uitkomst.js regelHtml, per definitie; een Overig-kaart
// per sleutel); een kaart met een uitkomst die niet meer in de beurt staat ("—"), heet "gedaan".
// Het pure deel (uitgelicht, statusVan, overigKaart, spelenHtml) draait ook in Node (lib/appspelen.test.js).
// Beveiliging: alle tekst en elk attribuut door esc(); geen style= in de HTML.
// Laadt na opmaak.js, acties.js, uitkomst.js en vandaag.js; Tempel, Tempellaag, Actiescherm en Navigatie pas bij gebruik.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./acties.js'), require('./vandaag.js'), require('./uitkomst.js'))
    : fabriek(root.Opmaak, root.Acties, root.Vandaag, root.Uitkomst);
  if (node) module.exports = api;
  else root.Spelen = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Acties, Vandaag, Uitkomst) {
  'use strict';

  const { esc } = Opmaak;

  const SECTIES = [['strijd', 'Strijd'], ['geluk', 'Geluk'], ['handel', 'Handel']];
  const MENU_SPEL = 'home_menu_spel'; // 🎮 Spellen (index.js MENU_VENSTERS)
  const OVERIG_ZICHTBAAR = 12;
  const lijst = (l) => (Array.isArray(l) ? l.filter((x) => x != null) : []);
  const platTekst = (t) => (t && typeof t === 'object' ? String(t.text || '') : String(t == null ? '' : t));

  // Een teken vooraan (🎁 Zomaar) wordt het beeld van de kaart (zoals in vandaag.js).
  const TEKEN = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;
  function splitTeken(tekst) {
    const m = TEKEN.exec(tekst);
    return m && m[0].length < tekst.length ? { teken: m[1], rest: tekst.slice(m[0].length) } : { teken: '', rest: tekst };
  }

  // ── Tijd: altijd Europe/Amsterdam, ook als het toestel in een andere zone staat ──
  function amsterdam(nu) {
    const delen = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Amsterdam', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(new Date(nu));
    const d = (t) => (delen.find((x) => x.type === t) || {}).value;
    return { dag: d('weekday'), minuten: Number(d('hour')) * 60 + Number(d('minute')) };
  }
  const vrijdagMiddag = (nu) => {
    const { dag, minuten } = amsterdam(nu);
    return dag === 'Fri' && minuten >= 9 * 60 + 30 && minuten < 14 * 60 + 45;
  };

  // ── Wat er in de Home en de stand staat ──
  function homeKnoppen(homeBlocks) {
    return Acties.homeElementen(homeBlocks).map((x) => x.element).filter((e) => e.type === 'button');
  }
  const heeftSleutel = (sleutels, s) => (s.endsWith('*')
    ? [...sleutels].some((k) => k.startsWith(s.slice(0, -1)))
    : sleutels.has(s));
  const defStaat = (d, sleutels) => (d.sleutels || []).some((s) => heeftSleutel(sleutels, s));
  const beurtActies = (stand) => lijst(stand && stand.beurt && stand.beurt.acties).filter((a) => typeof a === 'object' && a.action_id);

  // De spellen van deze tab (tab 'spelen'), in de volgorde van ACTIES, zonder wat de stand verbergt.
  const spelDefs = (stand, acties) => acties.filter((d) => d && d.tab === 'spelen' && (typeof d.zichtbaar !== 'function' || d.zichtbaar(stand)));

  // De sleutels die Vandaag zelf toont: die komen niet in Overig. Uit de stand zijn beurtkaarten, wacht-op-u-knoppen en de
  // eindbaas; uit de Home elke knop en menu-optie in "Ook vandaag" (Vandaag.homeDelen(home, stand).ook), dus ook het
  // perkament van de Verborgen Hand en de sabotage van de verrader, die de stand nooit noemt.
  function getoondDoorVandaag(stand, homeBlocks = []) {
    const uit = beurtActies(stand).map((a) => `knop:${a.action_id}`);
    for (const d of lijst(stand && stand.beurt && stand.beurt.deadlines)) for (const k of lijst(d && d.knoppen)) if (k.action_id) uit.push(`knop:${k.action_id}`);
    for (const k of lijst(stand && stand.vijand && stand.vijand.knoppen)) if (k.action_id) uit.push(`knop:${k.action_id}`);
    uit.push(...Acties.sleutelsVanBlokken(Vandaag.homeDelen(homeBlocks, stand).ook));
    return uit;
  }

  // De statusregel van een kaart: de tekst die de bot bij de knop zet (beurt.acties[].status, of een tekst per action_id
  // in beurt.status als dat een object is); staat de knop er zonder tekst, dan "klaar"; staat hij er niet, dan "—". Een knop
  // die niet in beurt.acties staat maar wel in de Home (veiling_bied_*, de bieden-knoppen van de veiling) is ook "klaar":
  // homeBlocks is die Home.
  function statusVan(d, stand, homeBlocks = []) {
    const sleutels = (d.sleutels || []).filter((s) => s.startsWith('knop:'));
    const acties = beurtActies(stand);
    const kaart = stand && stand.beurt && stand.beurt.status;
    const perActie = kaart && typeof kaart === 'object' && !Array.isArray(kaart) ? kaart : null;
    for (const s of sleutels) {
      const id = s.slice(5);
      const exact = !s.endsWith('*');
      const a = acties.find((x) => (exact ? x.action_id === id : x.action_id.startsWith(id.slice(0, -1))));
      const tekst = (perActie && exact && Object.hasOwn(perActie, id) && perActie[id]) || (a && a.status);
      if (tekst) return String(tekst);
      if (a) return 'klaar';
    }
    // naslag_<optie> (Home 2.0) is pure navigatie naar een venster en zegt niets over de toestand: geen "klaar".
    const inHome = homeKnoppen(homeBlocks).filter((k) => !String(k.action_id).startsWith('naslag_')).map((k) => `knop:${k.action_id}`);
    for (const s of sleutels) {
      if (s.endsWith('*') ? inHome.some((k) => k.startsWith(s.slice(0, -1))) : inHome.includes(s)) return 'klaar';
    }
    return '—';
  }

  // De uitgelichte kaart: de id van een definitie, of '' als er niets is.
  //   Vrijdag 09:30 tot 14:45 (Amsterdam): de veiling, als er een knop veiling_bied_* in de Home staat.
  //   Anders het casino, als knop:open_casino in beurt.acties staat.
  //   Anders de eerste actie van Strijd die er staat.
  function uitgelicht(stand, nu, { homeBlocks = [], acties = Acties.ACTIES } = {}) {
    if (vrijdagMiddag(nu)) {
      const bod = homeKnoppen(homeBlocks).find((k) => String(k.action_id).startsWith('veiling_bied_'));
      const d = bod && Acties.plekVan(`knop:${bod.action_id}`, acties);
      if (d) return d.id;
    }
    if (beurtActies(stand).some((a) => a.action_id === 'open_casino')) {
      const d = Acties.plekVan('knop:open_casino', acties);
      if (d) return d.id;
    }
    const sleutels = new Set(Acties.sleutelsVan(stand, homeBlocks));
    const eerste = spelDefs(stand, acties).find((d) => d.sectie === 'strijd' && defStaat(d, sleutels));
    return eerste ? eerste.id : '';
  }

  // ── Overig: een sleutel (cmd:, knop:, menu:) wordt een kaart ──
  // → { sleutel, soort, titel, icoon, ... }: cmd met def (een definitie voor Actiescherm.openDef), knop met actie
  // { action_id, value? }, menu met blok (het blok uit de Home met die optie).
  function overigKaart(sleutel, stand, homeBlocks = []) {
    const s = String(sleutel);
    const i = s.indexOf(':');
    const soort = s.slice(0, i);
    const naam = s.slice(i + 1);
    if (soort === 'cmd') {
      const c = lijst(stand && stand.commandos).find((x) => x && x.woord === naam) || {};
      const hint = [c.gebruik, c.verwacht].filter(Boolean).map(String).join(' · ') || `/kroketgod ${naam}`;
      const def = {
        id: `overig:${naam}`, titel: naam, icoon: '💬', knop: 'Verstuur',
        velden: [{ naam: 'tekst', soort: 'tekst', label: naam, hint, optioneel: true, max: 400 }],
        naar: (w) => ({ commando: `${naam} ${String((w && w.tekst) || '').trim()}`.trim() }),
      };
      return { sleutel: s, soort, titel: naam, icoon: '💬', hint, def };
    }
    if (soort === 'knop') {
      const el = homeKnoppen(homeBlocks).find((k) => k.action_id === naam);
      const { teken, rest } = splitTeken(el ? platTekst(el.text) : naam);
      const actie = { action_id: naam };
      if (el && el.value != null) actie.value = String(el.value);
      return { sleutel: s, soort, titel: rest || naam, icoon: teken || '✨', actie };
    }
    if (soort === 'menu') {
      let blok = null;
      let optie = null;
      for (const b of lijst(homeBlocks)) {
        for (const e of [...lijst(b.elements), ...(b.accessory ? [b.accessory] : [])]) {
          if (!e || e.type !== 'static_select') continue;
          const alle = [...lijst(e.options), ...lijst(e.option_groups).flatMap((g) => lijst(g.options))];
          const o = alle.find((x) => x && String(x.value) === naam);
          if (o && !blok) { blok = b; optie = o; }
        }
      }
      const { teken, rest } = splitTeken(optie ? platTekst(optie.text) : naam);
      return { sleutel: s, soort, titel: rest || naam, icoon: teken || '📜', blok };
    }
    return { sleutel: s, soort: '', titel: s, icoon: '✨' };
  }

  // ── HTML ──
  // De status met de uitkomst van vandaag (u, of undefined): staat de kaart niet meer in de beurt ("—") maar is er een
  // uitkomst, dan "gedaan"; de uitkomst zelf als regel eronder (Uitkomst.regelHtml, dezelfde als op Vandaag).
  const statusHtml = (status, u) => {
    const s = u && status === '—' ? 'gedaan' : status;
    return `<span class="sp-status${s === 'klaar' ? ' sp-status--klaar' : ''}">${esc(s)}</span>${u ? Uitkomst.regelHtml(u) : ''}`;
  };
  const kaartHtml = (d, stand, home, extra = '', sectie = d.sectie, u) => `<button type="button" class="sp-kaart sp-kaart--${esc(sectie || 'overig')}${extra}" data-sp-open="${esc(d.id)}">`
    + `<span class="sp-icoon" aria-hidden="true">${esc(d.icoon || '🎲')}</span>`
    + `<span class="sp-titel">${esc(d.titel || d.id)}</span>`
    + `${statusHtml(statusVan(d, stand, home), u)}</button>`;

  // spelenHtml(stand, homeBlokken, { nu, acties, getoond, alles, overigLeeg, uitkomsten }). getoond: nog meer sleutels die elders al
  // staan; wat Vandaag toont (getoondDoorVandaag, met Ook vandaag) blijft altijd uit Overig. alles: alle Overig-kaarten,
  // anders de eerste twaalf. overigLeeg: het grapje als Overig leeg is (grapjes.js, 'overig-leeg'); zonder grapje dan geen Overig.
  // uitkomsten: { [def.id of Overig-sleutel]: uitkomst } van vandaag (Uitkomst.alle()).
  function spelenHtml(stand, homeBlokken, opties = {}) {
    if (!stand || typeof stand !== 'object') return '';
    const o = opties || {};
    const uitkomsten = o.uitkomsten && typeof o.uitkomsten === 'object' ? o.uitkomsten : {};
    const uitkomstVan = (k) => (Object.hasOwn(uitkomsten, k) ? uitkomsten[k] : undefined);
    const acties = o.acties || Acties.ACTIES;
    const home = Array.isArray(homeBlokken) ? homeBlokken : [];
    const nu = o.nu == null ? Date.now() : o.nu;
    let html = '';

    const uit = uitgelicht(stand, nu, { homeBlocks: home, acties });
    const ud = uit && acties.find((d) => d.id === uit);
    if (ud) {
      const veiling = vrijdagMiddag(nu) && ud.sectie === 'handel';
      html += '<section class="sp-uitgelicht-wrap" aria-label="Uitgelicht">'
        + `<button type="button" class="sp-uitgelicht sp-kaart--${esc(ud.sectie || 'overig')}" data-sp-open="${esc(ud.id)}">`
        + `<span class="sp-uitgelicht-label">${veiling ? 'Nu te koop' : 'Uitgelicht'}</span>`
        + `<span class="sp-uitgelicht-kop"><span class="sp-icoon sp-icoon--groot" aria-hidden="true">${esc(ud.icoon || '🎲')}</span>`
        + `<span class="sp-uitgelicht-titel">${esc(ud.titel || ud.id)}</span></span>`
        + `${statusHtml(statusVan(ud, stand, home), uitkomstVan(ud.id))}</button></section>`;
    }

    for (const [sleutel, titel] of SECTIES) {
      // Een definitie hoort bij haar eigen sectie, of via ook: [{ tab: 'spelen', sectie }] bij een andere tab (gunnen).
      const rij = acties.filter((d) => d && (typeof d.zichtbaar !== 'function' || d.zichtbaar(stand))
        && ((d.tab === 'spelen' && d.sectie === sleutel) || lijst(d.ook).some((x) => x && x.tab === 'spelen' && x.sectie === sleutel)));
      if (!rij.length) continue;
      html += `<section class="sp-sectie" aria-label="${esc(titel)}"><h2 class="tl-kop">${esc(titel)}</h2>`
        + `<ul class="sp-rij tl-raster" data-sp-sectie="${esc(sleutel)}">${rij.map((d) => `<li>${kaartHtml(d, stand, home, '', sleutel, uitkomstVan(d.id))}</li>`).join('')}</ul></section>`;
    }

    // Naslag: de opties van home_menu_spel als rijen (de menu's van Het Rijk en Ik laten hun eigen tab zien).
    const naslag = Acties.menuOpties(home, MENU_SPEL);
    if (naslag.length) {
      html += '<section class="sp-sectie sp-naslag" aria-label="Naslag"><h2 class="tl-kop">Naslag</h2><ul class="rj-acties kaart">'
        + naslag.map((n) => {
          const { teken, rest: titel } = splitTeken(n.tekst);
          return `<li><button type="button" class="rj-actie" data-sp-nmenu="${esc(MENU_SPEL)}" data-sp-nkeuze="${esc(n.value)}">`
            + `<span class="rj-actie-icoon" aria-hidden="true">${esc(teken || '📜')}</span>`
            + `<span class="rj-actie-tx"><span class="rj-actie-titel">${esc(titel || n.tekst)}</span></span>`
            + '<span class="rj-pijl" aria-hidden="true">›</span></button></li>';
        }).join('') + '</ul></section>';
    }

    const alGetoond = [...lijst(o.getoond), ...getoondDoorVandaag(stand, home), ...naslag.flatMap((n) => [`menu:${n.value}`, `knop:naslag_${n.value}`])];
    const rest = Acties.overig(stand, home, { getoond: alGetoond, acties });
    if (rest.length) {
      const zicht = o.alles ? rest : rest.slice(0, OVERIG_ZICHTBAAR);
      html += '<section class="sp-sectie sp-overig" aria-label="Overig"><div class="vd-sectiekop"><h2 class="tl-kop">Overig</h2>'
        + (rest.length > OVERIG_ZICHTBAAR ? `<button type="button" class="vd-alles" data-sp-alles="1" aria-expanded="${o.alles ? 'true' : 'false'}">${o.alles ? 'minder' : `toon alles (${rest.length})`}</button>` : '')
        + '</div>'
        + `<ul class="sp-rij tl-raster" data-sp-sectie="overig">${zicht.map((s) => {
          const k = overigKaart(s, stand, home);
          const u = uitkomstVan(k.def ? k.def.id : k.sleutel);
          return `<li><button type="button" class="sp-kaart sp-kaart--overig" data-sp-overig="${esc(s)}">`
            + `<span class="sp-icoon" aria-hidden="true">${esc(k.icoon)}</span>`
            + `<span class="sp-titel">${esc(k.titel)}</span>`
            + `<span class="sp-status">${k.soort === 'cmd' ? 'commando' : k.soort === 'menu' ? 'keuze' : 'knop'}</span>${u ? Uitkomst.regelHtml(u) : ''}</button></li>`;
        }).join('')}</ul></section>`;
    } else if (o.overigLeeg) {
      html += '<section class="sp-sectie sp-overig sp-overig--leeg" aria-label="Overig"><h2 class="tl-kop">Overig</h2>'
        + `<p class="sp-leeg">${esc(o.overigLeeg)}</p></section>`;
    }
    return html;
  }

  const api = { SECTIES, uitgelicht, statusVan, overigKaart, getoondDoorVandaag, spelenHtml, statusHtml };
  if (typeof document === 'undefined') return api;

  // ── In de browser: tekenen bij een nieuwe stand of Home, en de tikken ──
  const $ = (id) => document.getElementById(id);
  let vorige = '';
  let alles = false;
  let overigGrap = ''; // één keer gekozen, zodat een verversing hetzelfde tekent (en dus niets opnieuw doet)
  // kaart-veer (app.css): de tegels veren binnen tot de beweging één keer begon. De tab tekent meestal nog verborgen
  // (display: none houdt een animatie tegen): dan speelt hij bij het eerste bezoek. Daarna gaat de klasse eraf, anders
  // speelt hij bij elk tabbezoek en elke verversing opnieuw.
  let veerGespeeld = false;

  function teken() {
    const el = $('spelen');
    const T = window.Tempel;
    if (!el || !T) return;
    // Nog geen stand: het grapje dat wacht, of na een mislukte lading de uitleg (grapjes.js, wachtSoort).
    if (window.Grapjes && window.Grapjes.toonWacht(el, window.Grapjes.wachtSoort(T))) return;
    if (!T.stand) return;
    if (!overigGrap && window.Grapjes) overigGrap = window.Grapjes.kies('overig-leeg');
    const uitkomsten = window.Uitkomst && window.Uitkomst.alle ? window.Uitkomst.alle() : {};
    const html = spelenHtml(T.stand, T.homeBlokken, { nu: Date.now(), alles, overigLeeg: overigGrap, uitkomsten });
    if (html === vorige) return;
    const rol = el.closest('.rol');
    const boven = rol ? rol.scrollTop : 0;
    const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
    const focus = !f ? null
      : f.dataset.spOpen ? `[data-sp-open="${CSS.escape(f.dataset.spOpen)}"]`
      : f.dataset.spOverig ? `[data-sp-overig="${CSS.escape(f.dataset.spOverig)}"]`
      : f.dataset.spNkeuze != null ? `[data-sp-nmenu="${CSS.escape(f.dataset.spNmenu || '')}"][data-sp-nkeuze="${CSS.escape(f.dataset.spNkeuze)}"]` : null;
    el.innerHTML = html;
    vorige = html;
    if (!veerGespeeld) el.querySelectorAll('.sp-rij').forEach((r) => r.classList.add('veer-in'));
    if (rol && rol.scrollTop !== boven) rol.scrollTop = boven;
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
  }

  document.addEventListener('animationstart', (ev) => {
    if (ev.animationName === 'kaart-veer' && ev.target.closest && ev.target.closest('#spelen')) veerGespeeld = true;
  });
  // De laatste kaart van een rij wacht het langst: als die staat, gaat de klasse van die rij eraf.
  document.addEventListener('animationend', (ev) => {
    if (ev.animationName !== 'kaart-veer' || !ev.target.closest) return;
    const rij = ev.target.closest('#spelen .sp-rij.veer-in');
    if (rij && rij.lastElementChild === ev.target) rij.classList.remove('veer-in');
  });

  function tikOverig(sleutel) {
    const T = window.Tempel;
    const k = overigKaart(sleutel, T.stand, T.homeBlokken);
    if (k.soort === 'cmd') { window.Actiescherm.openDef(k.def, {}); return; }
    if (k.soort === 'knop') {
      const ik = T.stand && T.stand.ik;
      window.Actiescherm.stuurHomeActie(k.actie.action_id, {
        value: k.actie.value, vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Spelen', titel: k.titel,
      });
      return;
    }
    if (k.soort === 'menu' && k.blok && window.Tempellaag && window.Navigatie) {
      const inhoud = document.createElement('div');
      inhoud.className = 'inhoud melding-inhoud vd-blokken';
      // De bloklaag escapet alles; de keuzelijst stuurt via de gewone actie-afhandeling (schermId home).
      inhoud.innerHTML = window.Tempellaag.tempelNaarHtml([k.blok], { ...(T.ctx || {}), schermId: 'home', home: true });
      window.Navigatie.duw({ titel: k.titel, inhoud });
      return;
    }
    T.toast(T.fout('hapert'));
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('#spelen [data-sp-open], #spelen [data-sp-overig], #spelen [data-sp-alles], #spelen [data-sp-nkeuze]');
    if (!t || t.disabled) return;
    if (t.dataset.spOpen) window.Actiescherm.open(t.dataset.spOpen, {});
    else if (t.dataset.spNkeuze) {
      const ik = window.Tempel.stand && window.Tempel.stand.ik;
      window.Actiescherm.stuurHomeKeuze(t.dataset.spNmenu, t.dataset.spNkeuze, { vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Spelen' });
    }
    else if (t.dataset.spOverig) tikOverig(t.dataset.spOverig);
    else { alles = !alles; teken(); }
  });

  const bijNieuws = () => { if (!(window.Tempel && window.Tempel.verversing)) teken(); };
  document.addEventListener('tempel:stand', bijNieuws);
  document.addEventListener('tempel:home', bijNieuws);
  document.addEventListener('tempel:ververst', teken);
  document.addEventListener('tempel:uitkomst', teken); // een nieuwe uitkomst onder een kaart (uitkomst.js)
  document.addEventListener('tempel:uit', () => {
    vorige = '';
    alles = false;
    overigGrap = '';
    veerGespeeld = false;
    if ($('spelen')) $('spelen').innerHTML = '';
    teken(); // het wachten, voor wie straks weer inlogt
  });

  return { ...api, teken };
}));
