// De Tempel 2.0, Spelen (spec §5): de tab met de spellen. Bovenaan één uitgelichte kaart (op vrijdagmiddag de veiling,
// anders het casino, anders het eerste gevecht), daaronder de groepskaarten en de rij Overig: elke functie van de bot
// zonder eigen scherm (het vangnet dat app en Slack gelijk houdt, acties.js overig()).
// De Tempel 3 (F6, "te veel spellen"): in plaats van een raster per sectie vijf groepskaarten (GROEPEN: Strijd, Geluk,
// Handel, Samen, Oordeel). Een groepskaart heeft een titel, één regel stand (de eerste statusregel van de bot in de
// groep, anders de vaste regel van de groep) en de spellen als modusknoppen (chips); een chip opent het actievel van
// precies zijn definitie (Actiescherm.open, F5). De zelden gespeelde spellen (zondebok, alliantie, tribunaal) staan in
// hun groep achter "meer" (een knop met aria-expanded): ze staan wel in de HTML, alleen verborgen tot de tik. Alleen
// presentatie: de definities en hun naar() (acties.js) blijven gelijk, dus ook elk commando, elke Home-knop en elke
// telActie-sleutel. Een spel-definitie die in geen groep staat, valt bij de groep van haar sectie (nooit weg).
// Naslag: de opties van de keuzelijst home_menu_spel staan niet meer als rijen in de tab maar achter één ingang
// "Naslag", die een scherm duwt (Tempel.duw) met die rijen; een tik op een rij opent het venster van de bot in één tik
// (Actiescherm.stuurHomeKeuze). Een Overig-kaart: een commando krijgt een scherm met één tekstvak (gebruik en verwacht
// als hint) dat als /kroketgod <naam> <tekst> gaat (Actiescherm.openDef); een Home-knop gaat zoals Slack hem stuurt
// (stuurHomeActie); een keuzelijst toont het blok uit de Home via de bloklaag.
// Geheime rollen (spec §2 punt 5, §9): de knop van de Verborgen Hand (verborgenhand_open) staat alleen in "Ook vandaag" van
// de eigen Home. De verrader heeft geen eigen knop in de Home: zijn keuken staat in het venster achter "Uw snipper".
// Spelen laat alles wat Ook vandaag toont uit Overig (getoondDoorVandaag), altijd, ook als een aanroeper een eigen getoond
// meegeeft: Spelen is de tab die leden aan elkaar laten zien.
// De Tempel 3 (F5): op een chip staat de uitkomst van vandaag (uitkomst.js regelHtml, per definitie; een Overig-kaart
// per sleutel); een chip met een uitkomst die niet meer in de beurt staat ("—"), heet "gedaan".
// Het pure deel (uitgelicht, statusVan, overigKaart, groepenVan, spelenHtml, naslagHtml) draait ook in Node
// (lib/appspelen.test.js, lib/appspelgroepen.test.js).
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

  // De vijf groepen (F6, de brief: .superpowers/tempel-3/briefs/f6-spellen.md). spellen: de id's van de definities in
  // volgorde; meer: wat achter "meer" staat (bijna nooit gespeeld, lees .superpowers/tempel-3/onderzoek/gebruik.md);
  // alleenMetKnop: een chip die er alleen staat als de bot zijn knop toont (statusVan geeft geen "—"); regel: de stand als
  // geen spel van de groep een statusregel heeft, in de stem van de Kroket God. klacht is een definitie van Het Rijk (tab
  // rijk), maar start dezelfde stemming als de gele kaart: hij staat bij Oordeel en daarom niet meer in Het Rijk (rijk.js).
  const GROEPEN = [
    { id: 'strijd', titel: 'Strijd', icoon: '⚔️', regel: 'Daag uit, beroof, grijp de kroon.', spellen: ['duel', 'roof', 'troon'] },
    { id: 'geluk', titel: 'Geluk', icoon: '🍀', regel: 'Het vet beslist, de Kroket God kijkt toe.', spellen: ['casino', 'offer', 'gok'] },
    { id: 'handel', titel: 'Handel', icoon: '🪙', regel: 'Alles in het Rijk heeft zijn prijs.',
      spellen: ['winkel', 'bied', 'veiling_bod', 'gunnen', 'invite', 'gasten', 'paneer'], alleenMetKnop: ['veiling_bod'] },
    { id: 'samen', titel: 'Samen', icoon: '🛡️', regel: 'Schouder aan schouder tegen het gefrituurde kwaad.', spellen: ['aanval', 'bingo', 'alliantie'], meer: ['alliantie'] },
    { id: 'oordeel', titel: 'Oordeel', icoon: '⚖️', regel: 'De Raad weegt, de Kroket God oordeelt.',
      spellen: ['gelekaart', 'klacht', 'tribunaal', 'zondebok'], meer: ['tribunaal', 'zondebok'] },
  ];
  // De naam op een chip: kort, want de kaart noemt de groep al. Het actievel toont de volle titel van de definitie.
  const KORT = {
    duel: 'Duel', roof: 'Roof', troon: 'Troon', casino: 'Casino', offer: 'Vetbad', gok: 'Kroketgok', winkel: 'Winkel',
    bied: 'Veiling', veiling_bod: 'Snel bieden', gunnen: 'Gunnen', invite: 'Uitnodigen', gasten: 'Gasten', paneer: 'Paneren',
    aanval: 'Weekvijand', bingo: 'Bingo', alliantie: 'Verbond', gelekaart: 'Gele kaart', klacht: 'Klacht', tribunaal: 'Tribunaal',
    zondebok: 'Zondebok',
  };
  const chipNaam = (d) => (d && Object.hasOwn(KORT, d.id) ? KORT[d.id] : String((d && (d.titel || d.id)) || ''));
  // Daden waarvan de afzender verborgen blijft (index.js): Spelen is de tab die leden aan elkaar laten zien, dus daar geen
  // uitkomstregel en geen "gedaan" voor deze definities (ook niet als uitgelichte kaart of achter meer). Uitkomst.js bewaart
  // ze wel op het eigen toestel; alleen Spelen toont ze niet.
  // klacht: "Een anonieme klacht" (de bot noemt de aanklager niet). gelekaart: een anonieme voordracht (startGeleKaartPoll
  // noemt de aanklager nergens in het kanaal). tribunaal: de voordracht noemt nooit wie hem aandroeg (startTribunaal).
  // zondebok: de Kroket God wijst aan "uit eigen goddelijke wil", wie het vroeg blijft geheim.
  const ANONIEM = new Set(['klacht', 'gelekaart', 'tribunaal', 'zondebok']);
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

  // ── De groepen (F6) ──
  // Een zichtbaar() dat gooit (bijv. stand.rollen ontbreekt) verbergt de chip (zoals in rijk.js).
  const magZien = (d, stand) => { if (typeof d.zichtbaar !== 'function') return true; try { return !!d.zichtbaar(stand); } catch (e) { return false; } };
  // Is dit een spel van deze tab (zoals de oude rasters ze toonden)? De naslag (sectie naslag) is geen spel.
  const isSpel = (d) => !!d && ((d.tab === 'spelen' && d.sectie !== 'naslag') || lijst(d.ook).some((x) => x && x.tab === 'spelen' && x.sectie !== 'naslag'));
  const sectieVan = (d) => (d.tab === 'spelen' ? d.sectie : (lijst(d.ook).find((x) => x && x.tab === 'spelen') || {}).sectie);

  // groepenVan(stand, homeBlokken, acties) → [{ groep, chips: [{ def, status, meer }] }] in de volgorde van GROEPEN, alleen
  // groepen met minstens één chip. Een spel-definitie die in geen groep staat, komt achteraan in de groep van haar sectie
  // (een onbekende sectie: de laatste groep), zodat een nieuw spel nooit verdwijnt.
  function groepenVan(stand, homeBlokken = [], acties = Acties.ACTIES) {
    const perId = new Map(acties.filter(Boolean).map((d) => [d.id, d]));
    const genoemd = new Set(GROEPEN.flatMap((g) => g.spellen));
    const los = acties.filter((d) => isSpel(d) && !genoemd.has(d.id));
    return GROEPEN.map((g, i) => {
      const extra = los.filter((d) => (GROEPEN.some((x) => x.id === sectieVan(d)) ? sectieVan(d) === g.id : i === GROEPEN.length - 1));
      const defs = [...g.spellen.map((id) => perId.get(id)).filter(Boolean), ...extra];
      const chips = defs.filter((d) => magZien(d, stand)).map((d) => ({ def: d, status: statusVan(d, stand, homeBlokken), meer: lijst(g.meer).includes(d.id) }))
        .filter((c) => !(lijst(g.alleenMetKnop).includes(c.def.id) && c.status === '—'));
      return { groep: g, chips };
    }).filter((x) => x.chips.length);
  }

  // De stand van een groep: de chip met de eerste statusregel van de bot (geen "klaar" en geen "—"), ook achter meer.
  const standVan = (chips) => chips.find((c) => c.status !== 'klaar' && c.status !== '—') || null;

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
  // uitkomst, dan "gedaan"; de uitkomst zelf als regel eronder (Uitkomst.regelHtml, dezelfde als op Vandaag). "klaar"
  // (de knop staat er, zonder tekst van de bot) heet in beeld "open": "klaar" las als "al gedaan" naast een uitkomst.
  const statusHtml = (status, u) => {
    const s = u && status === '—' ? 'gedaan' : status;
    return `<span class="sp-status${s === 'klaar' ? ' sp-status--klaar' : ''}">${esc(s === 'klaar' ? 'open' : s)}</span>${u ? Uitkomst.regelHtml(u) : ''}`;
  };
  // Een chip (F6): icoon en korte naam, dan de status en de uitkomst zoals op de oude kaart (statusHtml). sp-chip--kop: de
  // kop van de groep toont de statusregel van deze chip al (niet twee keer in beeld); sp-chip--stil: geen stand, dus geen
  // pil in beeld: zonder uitkomst geen streepje, met een uitkomst alleen de uitkomstregel (niet "gedaan" én "Gedaan").
  // In de HTML staat de status altijd (de app.css verbergt hem; de uitkomstregel van F5 blijft gelijk).
  function chipHtml(c, isKop, u) {
    const extra = c.status === '—' ? ' sp-chip--stil' : isKop ? ' sp-chip--kop' : '';
    return `<li><button type="button" class="sp-chip${extra}" data-sp-open="${esc(c.def.id)}">`
      + `<span class="sp-chip-kop"><span class="sp-icoon" aria-hidden="true">${esc(c.def.icoon || '🎲')}</span>`
      + `<span class="sp-titel">${esc(chipNaam(c.def))}</span></span>`
      + `${statusHtml(c.status, u)}</button></li>`;
  }

  // Een groepskaart: titel, één regel stand, de chips, en (als de groep ze heeft) "meer" met de zeldzame chips. open: staat
  // meer open? De zeldzame chips staan altijd in de HTML, dicht met hidden.
  function groepHtml({ groep: g, chips }, uitkomstVan, open) {
    const kop = standVan(chips);
    const gewoon = chips.filter((c) => !c.meer);
    const zelden = chips.filter((c) => c.meer);
    const lijstHtml = (cs) => cs.map((c) => chipHtml(c, c === kop, uitkomstVan(c.def.id))).join('');
    const id = `sp-meer-${g.id}`;
    return `<section class="sp-groep sp-groep--${esc(g.id)} kaart" aria-labelledby="sp-groep-${esc(g.id)}" data-sp-groep="${esc(g.id)}">`
      + `<div class="sp-groep-kop"><span class="sp-groep-icoon" aria-hidden="true">${esc(g.icoon)}</span>`
      + `<div class="sp-groep-tx"><h2 class="sp-groep-titel" id="sp-groep-${esc(g.id)}">${esc(g.titel)}</h2>`
      + `<p class="sp-groep-stand">${esc(kop ? kop.status : g.regel)}</p></div></div>`
      + (gewoon.length ? `<ul class="sp-chips sp-rij tl-raster">${lijstHtml(gewoon)}</ul>` : '')
      + (zelden.length
        ? `<button type="button" class="sp-meer" data-sp-meer="${esc(g.id)}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="${esc(id)}">`
          + `<span class="sp-meer-tekst">${open ? 'Minder' : `Meer · ${zelden.length}`}</span><span class="sp-meer-pijl" aria-hidden="true">⌄</span></button>`
          + `<ul class="sp-chips sp-chips--meer tl-raster" id="${esc(id)}"${open ? '' : ' hidden'}>${lijstHtml(zelden)}</ul>`
        : '')
      + '</section>';
  }

  // De ingang van een naslag (Spelen en Het Rijk): één rij die een scherm met de lijst duwt. namen: wat erin staat; de
  // ondertitel noemt er hoogstens drie.
  function naslagIngangHtml(attrs, namen, klasse) {
    const n = namen.length;
    const sub = `${n} ${n === 1 ? 'venster' : 'vensters'}: ${namen.slice(0, 3).join(', ')}${n > 3 ? ' …' : ''}`;
    return `<li><button type="button" class="rj-actie ${klasse}" ${attrs}>`
      + '<span class="rj-actie-icoon" aria-hidden="true">📚</span>'
      + `<span class="rj-actie-tx"><span class="rj-actie-titel">Naslag</span><small>${esc(sub)}</small></span>`
      + '<span class="rj-pijl" aria-hidden="true">›</span></button></li>';
  }

  // De opties van home_menu_spel als { value, teken, titel } (de menu's van Het Rijk en Ik laten hun eigen tab zien).
  const naslagOpties = (home) => Acties.menuOpties(home, MENU_SPEL).map((n) => {
    const { teken, rest } = splitTeken(n.tekst);
    return { value: n.value, teken: teken || '📜', titel: rest || n.tekst };
  });

  // naslagHtml(stand, homeBlokken): de inhoud van het scherm achter Naslag: de opties van home_menu_spel als rijen met menu
  // en keuze in twee attributen. Zonder opties: ''.
  function naslagHtml(stand, homeBlokken) {
    const opties = naslagOpties(Array.isArray(homeBlokken) ? homeBlokken : []);
    if (!opties.length) return '';
    return '<section class="sp-sectie sp-naslag" aria-label="Naslag van de spellen"><ul class="rj-acties kaart">'
      + opties.map((n) => `<li><button type="button" class="rj-actie" data-sp-nmenu="${esc(MENU_SPEL)}" data-sp-nkeuze="${esc(n.value)}">`
        + `<span class="rj-actie-icoon" aria-hidden="true">${esc(n.teken)}</span>`
        + `<span class="rj-actie-tx"><span class="rj-actie-titel">${esc(n.titel)}</span></span>`
        + '<span class="rj-pijl" aria-hidden="true">›</span></button></li>').join('')
      + '</ul></section>';
  }

  // spelenHtml(stand, homeBlokken, { nu, acties, getoond, alles, meer, overigLeeg, uitkomsten }). getoond: nog meer sleutels die
  // elders al staan; wat Vandaag toont (getoondDoorVandaag, met Ook vandaag) blijft altijd uit Overig. alles: alle Overig-kaarten
  // (anders de eerste twaalf; "meer" blijft zoals het staat). meer: de id's van de groepen waarvan "meer" open staat (dicht
  // staan de chips er ook, met hidden). overigLeeg: het grapje als Overig leeg is (grapjes.js, 'overig-leeg'); zonder grapje
  // dan geen Overig. uitkomsten: { [def.id of Overig-sleutel]: uitkomst } van vandaag (Uitkomst.alle()).
  function spelenHtml(stand, homeBlokken, opties = {}) {
    if (!stand || typeof stand !== 'object') return '';
    const o = opties || {};
    const uitkomsten = o.uitkomsten && typeof o.uitkomsten === 'object' ? o.uitkomsten : {};
    const acties = o.acties || Acties.ACTIES;
    // Geen spoor van een anonieme daad (ANONIEM): niet op de chip, niet uitgelicht, en ook niet als Overig-kaart van een
    // van hun sleutels.
    const anoniem = new Set([...ANONIEM, ...acties.filter((d) => d && ANONIEM.has(d.id)).flatMap((d) => lijst(d.sleutels))]);
    const uitkomstVan = (k) => (!anoniem.has(k) && Object.hasOwn(uitkomsten, k) ? uitkomsten[k] : undefined);
    const home = Array.isArray(homeBlokken) ? homeBlokken : [];
    const nu = o.nu == null ? Date.now() : o.nu;
    const meerOpen = new Set(lijst(o.meer).map(String));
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

    for (const g of groepenVan(stand, home, acties)) html += groepHtml(g, uitkomstVan, meerOpen.has(g.groep.id));

    // Naslag: één ingang; het scherm erachter heeft de opties van home_menu_spel als rijen (naslagHtml).
    const naslag = naslagOpties(home);
    if (naslag.length) {
      html += `<section class="sp-sectie sp-naslag-wrap" aria-label="Naslag"><ul class="rj-acties kaart">${naslagIngangHtml('data-sp-naslag="1"', naslag.map((n) => n.titel), 'sp-naslag-ingang')}</ul></section>`;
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

  const api = { GROEPEN, ANONIEM, chipNaam, uitgelicht, statusVan, overigKaart, getoondDoorVandaag, groepenVan, spelenHtml, naslagHtml, statusHtml };
  if (typeof document === 'undefined') return api;

  // ── In de browser: tekenen bij een nieuwe stand of Home, en de tikken ──
  const $ = (id) => document.getElementById(id);
  let vorige = '';
  let alles = false;
  const meer = new Set(); // de groepen waarvan "meer" open staat (tot uitloggen)
  let overigGrap = ''; // één keer gekozen, zodat een verversing hetzelfde tekent (en dus niets opnieuw doet)
  // kaart-veer (app.css): de tegels veren binnen tot de beweging één keer begon. De tab tekent meestal nog verborgen
  // (display: none houdt een animatie tegen): dan speelt hij bij het eerste bezoek. Daarna gaat de klasse eraf, anders
  // speelt hij bij elk tabbezoek en elke verversing opnieuw.
  let veerGespeeld = false;
  // Het geduwde scherm Naslag (de inhoud), zolang het er is: een nieuwe Home tekent mee. Verdwijnt het menu uit de Home,
  // dan houdt het scherm zijn oude lijst (zoals de menuschermen van app.js).
  let naslagScherm = null;
  let naslagVorige = '';

  // De focus na hertekenen: dezelfde knop. Een definitie staat soms twee keer (uitgelicht en als chip): de klasse kiest.
  function focusKiezer(f) {
    const d = f.dataset;
    const q = (x) => CSS.escape(x);
    if (d.spOpen) return `${f.classList && f.classList.contains('sp-chip') ? '.sp-chip' : '.sp-uitgelicht'}[data-sp-open="${q(d.spOpen)}"]`;
    if (d.spMeer) return `[data-sp-meer="${q(d.spMeer)}"]`;
    if (d.spNaslag) return '[data-sp-naslag]';
    if (d.spOverig) return `[data-sp-overig="${q(d.spOverig)}"]`;
    if (d.spAlles) return '[data-sp-alles]';
    return null;
  }

  function tekenNaslag(T) {
    if (!naslagScherm || !naslagScherm.isConnected) { naslagScherm = null; return; }
    const html = naslagHtml(T.stand, T.homeBlokken);
    if (!html || html === naslagVorige) return;
    naslagScherm.innerHTML = html;
    naslagVorige = html;
  }

  function teken() {
    const el = $('spelen');
    const T = window.Tempel;
    if (!el || !T) return;
    // Nog geen stand: het grapje dat wacht, of na een mislukte lading de uitleg (grapjes.js, wachtSoort).
    if (window.Grapjes && window.Grapjes.toonWacht(el, window.Grapjes.wachtSoort(T))) return;
    if (!T.stand) return;
    tekenNaslag(T);
    if (!overigGrap && window.Grapjes) overigGrap = window.Grapjes.kies('overig-leeg');
    const uitkomsten = window.Uitkomst && window.Uitkomst.alle ? window.Uitkomst.alle() : {};
    const html = spelenHtml(T.stand, T.homeBlokken, { nu: Date.now(), alles, meer: [...meer], overigLeeg: overigGrap, uitkomsten });
    if (html === vorige) return;
    const rol = el.closest('.rol');
    const boven = rol ? rol.scrollTop : 0;
    const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
    const focus = f && f.dataset ? focusKiezer(f) : null;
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

  // Naslag: een scherm van rechts (Tempel.duw) met de rijen van home_menu_spel; terug met de terugknop of terugvegen.
  function openNaslag() {
    const T = window.Tempel;
    const inhoud = document.createElement('div');
    inhoud.className = 'inhoud spelen sp-naslag-scherm';
    naslagVorige = naslagHtml(T.stand, T.homeBlokken);
    inhoud.innerHTML = naslagVorige;
    T.duw({ titel: 'Naslag', inhoud });
    naslagScherm = inhoud;
  }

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
    const t = ev.target.closest('#spelen [data-sp-open], #spelen [data-sp-overig], #spelen [data-sp-alles], #spelen [data-sp-meer], '
      + '#spelen [data-sp-naslag], .sp-naslag-scherm [data-sp-nkeuze]');
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.spOpen) window.Actiescherm.open(d.spOpen, {});
    else if (d.spMeer) {
      if (meer.has(d.spMeer)) meer.delete(d.spMeer);
      else meer.add(d.spMeer);
      teken();
    } else if (d.spNaslag) openNaslag();
    else if (d.spNkeuze) {
      const ik = window.Tempel.stand && window.Tempel.stand.ik;
      window.Actiescherm.stuurHomeKeuze(d.spNmenu, d.spNkeuze, { vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Spelen' });
    } else if (d.spOverig) tikOverig(d.spOverig);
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
    meer.clear();
    overigGrap = '';
    veerGespeeld = false;
    naslagScherm = null;
    naslagVorige = '';
    if ($('spelen')) $('spelen').innerHTML = '';
    teken(); // het wachten, voor wie straks weer inlogt
  });

  return { ...api, teken };
}));
