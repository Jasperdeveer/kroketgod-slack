// De Tempel 2.0, Vandaag (spec §2): de eerste tab, met de hand gebouwd uit de stand (lib/appstand.js). Van boven naar
// beneden: de kop met de Kroket God, de datum en de regels van vandaag (de eerste groot), hoe u ervoor staat (punten,
// plaats, roem, en de beweging sinds gisteren), "Wat openstaat" (Tempel 3, F4: wat sluit of gebeurt, met een aftelling
// die elke 30 s bijwerkt zonder netwerk), "Uw beurt" als raster van kaarten (opdrachten en acties), wat verder op u
// wacht, de eindbaas (alleen als er een weekvijand is) en
// "Ook vandaag": alles van de Home dat Vandaag niet zelf toont, in de volgorde van de Home (perkament, sabotage, …).
// De Home blijft laden (de server neemt alleen knoppen aan uit een Home die hij toonde); zodra Vandaag er staat, gaat
// de oude weergave (#home) uit beeld.
// Een kaart of knop van Vandaag (data-vd-actie) gaat naar het actiescherm: met een eigen scherm (Acties.plekVan) opent
// dat, anders gaat de Home-actie zoals Slack hem stuurt (Actiescherm.stuurHomeActie). De app weigert nooit zelf: een
// kaart is alleen rustig (geen knop) als de bot zelf zegt dat de actie gedaan is.
// De Tempel 3 (F5): onder een tegel van Uw beurt staat de uitkomst van vandaag (uitkomst.js, "Gewonnen · +3"); valt de
// tegel uit de beurt omdat de daglimiet op is, dan blijft hij als gedaan staan, met die uitkomst. Een item van Wat
// openstaat waarvan de tijd voorbij is, gloeit niet meer en zijn knop staat uit; de stand wordt dan één keer opnieuw
// gevraagd.
// Het pure deel (GEDEKT, homeDelen, ookVandaag, vandaagHtml, aftelTekst, focusKiezer) draait ook in Node (lib/appvandaag.test.js).
// Beveiliging: tekst van de bot door Opmaak.opmaak, de blokken van de Home door de bloklaag; elk attribuut door esc().
// Laadt na opmaak.js en uitkomst.js; Tempel, Tempellaag, Acties en Actiescherm pas bij gebruik.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./uitkomst.js')) : fabriek(root.Opmaak, root.Uitkomst);
  if (node) module.exports = api;
  else root.Vandaag = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Uitkomst) {
  'use strict';

  const { esc } = Opmaak;

  // De groepen van de Home (block_id top_<groep>_<n>) die Vandaag met de hand toont. Daarnaast tellen het menu
  // (home_menus, of in Home 2.0 de ingeklapte naslag), de verversknop en de laatste context-regel (de voet) als gedekt.
  const GEDEKT = ['kop', 'wie', 'voortgang', 'vandaag', 'beurt', 'weekvijand', 'melding', 'extra'];

  const groepVan = (b) => {
    const m = /^top_([a-z0-9]+)_\d+$/.exec(String((b && b.block_id) || ''));
    return m ? m[1] : null;
  };
  const platTekst = (t) => (t && typeof t === 'object' ? String(t.text || '') : String(t || ''));
  const isVerversen = (e) => !!e && e.type === 'button' && e.action_id === 'home_verversen';
  const isMenuGroep = (b) => b.type === 'container' && !!b.is_collapsible && !!b.default_collapsed;
  // Home 2.0 toont de beurt, vandaag en de weekvijand in eigen blokken zonder block_id. Vandaag laat ze alleen weg als de
  // stand toont wat erin staat; anders (een nieuw soort waarschuwing, carrousel of kaart) komen ze in Ook vandaag.
  const BEURT_2 = /^[^\p{L}]*(UW BEURT|VANDAAG|UW OPDRACHTEN)\b/u;
  function gedektIn2(b, stand) {
    const s = stand && typeof stand === 'object' ? stand : {};
    const beurt = s.beurt && typeof s.beurt === 'object' ? s.beurt : {};
    const heeft = (l) => Array.isArray(l) && l.length > 0;
    // de deadlines; een fout (verbannen) blijft altijd staan
    if (b.type === 'alert') return b.level === 'warning' && heeft(beurt.deadlines);
    if (b.type === 'container') {
      const m = BEURT_2.exec(platTekst(b.title));
      if (!m) return false;
      if (m[1] === 'UW BEURT') return heeft(beurt.deadlines);
      if (m[1] === 'VANDAAG') return heeft(s.vandaag);
      return heeft(beurt.opdrachten) || heeft(beurt.acties) || heeft(beurt.status);
    }
    if (b.type === 'carousel') return heeft(beurt.acties); // de actiekaarten
    if (b.type === 'card') return !!s.vijand && /\bHP$/.test(platTekst(b.subtitle).trim()); // de weekvijand
    return false;
  }

  // De Home in delen: { ook, melding, menus, wieExtra, voet }. ook: wat Vandaag niet zelf toont, op volgorde. melding:
  // de blokken van top_melding en top_extra (het antwoord op een knop of commando). wieExtra: de regels van top_wie na
  // de eerste (de bondgenoten). menus: het menu (Vandaag toont het niet; het hoort bij Spelen, Het Rijk en Ik, en blijft uit Ook vandaag). voet: de tekst van de laatste context-regel. stand: wat Vandaag zelf
  // toont (de blokken van Home 2.0 zonder block_id vallen alleen weg als de stand ze heeft).
  function homeDelen(blocks, stand) {
    const uit = { ook: [], melding: [], menus: [], wieExtra: '', voet: '' };
    if (!Array.isArray(blocks)) return uit;
    const lijst = blocks.filter((b) => b && typeof b === 'object');
    const laatste = lijst[lijst.length - 1];
    const voet = laatste && laatste.type === 'context' && !groepVan(laatste) ? laatste : null;
    if (voet) uit.voet = (Array.isArray(voet.elements) ? voet.elements : []).map((e) => platTekst(e)).filter(Boolean).join(' ');
    for (const b of lijst) {
      if (b === voet) continue;
      const groep = groepVan(b);
      if (groep === 'melding' || groep === 'extra') { uit.melding.push(b); continue; }
      if (groep === 'wie') {
        const extra = platTekst(b.text).split('\n').slice(1).join('\n').trim();
        if (extra) uit.wieExtra = uit.wieExtra ? `${uit.wieExtra}\n${extra}` : extra;
        continue;
      }
      if (groep) { if (!GEDEKT.includes(groep)) uit.ook.push(b); continue; }
      if (b.block_id === 'home_menus' || isMenuGroep(b)) { uit.menus.push(b); continue; }
      if (b.type === 'actions' && Array.isArray(b.elements) && b.elements.some(isVerversen)) {
        const rest = b.elements.filter((e) => !isVerversen(e));
        if (rest.length) uit.ook.push({ ...b, elements: rest });
        continue;
      }
      if (gedektIn2(b, stand)) continue;
      uit.ook.push(b);
    }
    return uit;
  }

  const ookVandaag = (blocks, stand) => homeDelen(blocks, stand).ook;

  // ── HTML ──
  const getal = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const meervoud = (n, een, meer) => (n === 1 ? een : meer);
  // Een teken vooraan (⚔️ Duelleren) wordt het beeld van de kaart.
  const TEKEN = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;
  function splitTeken(tekst) {
    const m = TEKEN.exec(tekst);
    return m && m[0].length < tekst.length ? { teken: m[1], rest: tekst.slice(m[0].length) } : { teken: '', rest: tekst };
  }
  // Zegt de bot dat een actie gedaan is ("Nog 0 duels vandaag", "✅ …", "al gedaan"), dan is de kaart rustig.
  const GEDAAN = /^\s*✅|\bal gedaan\b|^\s*nog\s+(?:0|-\d+)\b/i;

  function datum(nu) {
    const d = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'long', day: 'numeric', month: 'long' })
      .format(new Date(nu));
    return d.charAt(0).toLocaleUpperCase('nl') + d.slice(1);
  }

  const knopAttrs = (k) => ` data-vd-actie="${esc(k.action_id)}"${k.value != null ? ` data-vd-value="${esc(k.value)}"` : ''}`;

  // ── De aftelling van Wat openstaat (puur: `nu` komt van buiten) ──
  const MIN = 60_000;
  const DRINGEND_MS = 2 * 60 * MIN; // zoals lib/appopenstaand.js: onder twee uur gloeit een item
  const RELATIEF_MS = 3 * 60 * MIN; // daaronder "nog 2 u 14 m", daarboven de klok
  // Wat alleen gebeurt (een trekking, het zakgeld) of alleen zegt wat niet kan (de gokpauze), gloeit nooit.
  const STIL = ['komt', 'beperking'];
  const AMS = 'Europe/Amsterdam';
  const dagVan = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: AMS, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  const klokVan = (ms) => new Intl.DateTimeFormat('nl-NL', { timeZone: AMS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  // "nog 2 u 14 m" onder drie uur (minuten naar boven: "nog 1 m" tot het moment er is), dan "middernacht" (het einde van
  // vandaag), "vandaag 12:40", "morgen 09:02", de weekdag binnen zes dagen ("vrijdag 14:50"), anders "22 dec 09:02".
  // Alles in Amsterdamse wandkloktijd, ook rond de zomer- en wintertijd. Geen geldige tijd: ''.
  function aftelTekst(wanneer, nu) {
    const t = typeof wanneer === 'number' ? wanneer : NaN;
    if (!Number.isFinite(t) || !Number.isFinite(nu)) return '';
    const over = t - nu;
    if (over <= 0) return 'nu';
    if (over < RELATIEF_MS) {
      const m = Math.ceil(over / MIN);
      const u = Math.floor(m / 60);
      return `nog ${[u ? `${u} u` : '', m % 60 ? `${m % 60} m` : ''].filter(Boolean).join(' ')}`;
    }
    const dagen = Math.round((Date.parse(dagVan(t)) - Date.parse(dagVan(nu))) / 86_400_000);
    const klok = klokVan(t);
    if (dagen === 1 && klok === '00:00') return 'middernacht';
    if (dagen === 0) return `vandaag ${klok}`;
    if (dagen === 1) return `morgen ${klok}`;
    if (dagen < 7) return `${new Intl.DateTimeFormat('nl-NL', { timeZone: AMS, weekday: 'long' }).format(new Date(t))} ${klok}`;
    return `${new Intl.DateTimeFormat('nl-NL', { timeZone: AMS, day: 'numeric', month: 'short' }).format(new Date(t)).replace('.', '')} ${klok}`;
  }
  const VOORBIJ = 'voorbij';
  // Gloeit een item? Wat de server zei, of (de stand is van even geleden) of het intussen binnen twee uur valt.
  const gloeit = (soort, tot, nu, dringend) => !STIL.includes(soort) && (!!dringend || (Number.isFinite(tot) && tot - nu <= DRINGEND_MS));

  // De emoji van de weekvijand: een teken blijft staan, een :naam: wordt teken of plaatje uit de kluis, nooit rauwe tekst.
  function eindbaasEmoji(e, ctx) {
    const m = typeof e === 'string' ? /^:([^:\s]+(?:::skin-tone-[2-6])?):$/.exec(e) : null;
    if (!m) return esc(e || '🐉');
    return Opmaak.emojiHtml(m[1], ctx || {}) || '🐉';
  }

  function vandaagHtml(stand, opties = {}) {
    if (!stand || typeof stand !== 'object') return '';
    const o = opties || {};
    const opm = (t) => Opmaak.opmaak(String(t == null ? '' : t), { ...(o.ctx || {}), sier: true });
    const lijst = (l) => (Array.isArray(l) ? l.filter((x) => x != null) : []);
    const sectie = (klasse, titel, binnen) => `<section class="${klasse}" aria-label="${esc(titel)}"><h2 class="tl-kop">${esc(titel)}</h2>${binnen}</section>`;
    let html = '';

    // 1. De kop: de Kroket God, de datum, en de regels van vandaag (de eerste groot).
    const [eerste, ...rest] = lijst(stand.vandaag).map(String);
    html += '<div class="vd-held"><img class="vd-god" src="icoon-512.png" alt="" width="512" height="512">'
      + `<div class="vd-held-tekst"><p class="vd-datum">${esc(datum(o.nu == null ? Date.now() : o.nu))}</p>`
      + (eerste ? `<p class="vd-uitspraak">${opm(eerste)}</p>` : '') + '</div></div>';
    if (rest.length) html += `<ul class="vd-regels">${rest.map((r) => `<li class="vd-regel">${opm(r)}</li>`).join('')}</ul>`;
    if (o.meldingHtml) html += `<div class="vd-melding vd-blokken">${o.meldingHtml}</div>`;

    // Hoe u ervoor staat: punten, plaats en roem, met de beweging sinds gisteren als de server die kent (ik.beweging,
    // uit de dagstand van de puntenhistorie; niets verzonnen, en een beweging van nul zegt niets), en de balk naar de
    // volgende rang.
    const ik = stand.ik;
    if (ik && typeof ik === 'object') {
      const punten = getal(ik.punten);
      const roem = getal(ik.roem);
      const bw = ik.beweging && typeof ik.beweging === 'object' ? ik.beweging : null;
      const beweging = (n, tekst) => (n ? `<span class="vd-beweging vd-beweging--${n > 0 ? 'op' : 'neer'}">${tekst}</span>` : '');
      const dp = bw ? getal(bw.punten) : 0;
      const dpl = bw ? getal(bw.plaats) : 0;
      const sinds = bw && bw.sinds === 'gisteren' ? 'sinds gisteren' : '';
      const cijfer = (b, s, extra = '') => `<div class="tl-cijfer"><b>${esc(b)}</b><span>${esc(s)}</span>${extra}</div>`;
      const vol = ik.volgende && typeof ik.volgende === 'object' ? ik.volgende : null;
      const doel = vol ? roem + getal(vol.nog) : 0;
      html += '<section class="vd-wie kaart" aria-label="Hoe u ervoor staat">'
        + `<p class="vd-wie-naam">${esc(ik.naam || '')}</p>`
        + `<p class="vd-wie-rang">${esc(`${ik.emoji || ''} ${ik.rang || ''}`.trim())}</p>`
        + '<div class="tl-cijfers">'
        + cijfer(punten, `kroketpunt${meervoud(punten, '', 'en')}`, beweging(dp, esc(`${dp > 0 ? '+' : '−'}${Math.abs(dp)} ${sinds}`.trim())))
        + (ik.positie ? cijfer(`#${getal(ik.positie)}`, `van ${getal(ik.van)}`, beweging(dpl, `<span aria-hidden="true">${dpl > 0 ? '▲' : '▼'}</span> `
          + esc(`${Math.abs(dpl)} ${meervoud(Math.abs(dpl), 'plaats', 'plaatsen')} ${dpl > 0 ? 'gestegen' : 'gezakt'}`))) : '')
        + `${cijfer(roem, 'roem')}</div>`
        + (vol ? `<div class="tl-voortgang"><progress class="kg-balk" value="${roem}" max="${Math.max(doel, 1)}" aria-label="${esc(`Roem tot ${vol.kort || 'de volgende rang'}`)}">${roem}/${doel}</progress>`
          + `<div class="tl-balk-uitleg"><span><b>${roem}/${doel}</b> roem</span><span>nog ${getal(vol.nog)} tot ${esc(vol.kort || '')}</span></div></div>` : '')
        + (o.wieExtra ? `<p class="vd-wie-extra">${opm(o.wieExtra)}</p>` : '')
        + '</section>';
    }

    // Wat openstaat (Tempel 3, F4): wat sluit of gebeurt, vroegste eerst (lib/appopenstaand.js sorteert al). Een item
    // met dezelfde sleutel als een deadline van de beurt is die deadline: de kaart krijgt de tekst door opmaak en alle
    // knoppen van de bot, en de deadline staat niet nog eens onder "Wacht op u" (ruling: één plek voor deadlines). Een
    // ander item met een actie is zelf de knop (die opent de bestaande actie). Geen lijst (een oudere server): geen sectie.
    const beurt = stand.beurt && typeof stand.beurt === 'object' ? stand.beurt : {};
    const nu = o.nu == null ? Date.now() : o.nu;
    const deadlines = lijst(beurt.deadlines).filter((x) => typeof x === 'object');
    const open = Array.isArray(stand.openstaand) ? stand.openstaand.filter((x) => x && typeof x === 'object' && x.sleutel) : null;
    const gekoppeld = new Map(deadlines.filter((d) => d.sleutel && open && open.some((x) => x.sleutel === d.sleutel)).map((d) => [d.sleutel, d]));
    if (open) {
      const item = (x) => {
        const soort = String(x.soort || '');
        const tot = x.wanneer ? Date.parse(x.wanneer) : NaN;
        // Voorbij (F5): de stand is van even geleden en de tijd is om. Geen gloed en geen knop die de server toch weigert.
        const voorbij = Number.isFinite(tot) && tot <= nu;
        const klasse = `vd-open kaart vd-open--${esc(soort)}${voorbij ? ' vd-open--voorbij' : gloeit(soort, tot, nu, x.dringend) ? ' vd-open--dringend' : ''}`;
        const klok = Number.isFinite(tot) ? `<time class="vd-afteller" datetime="${esc(x.wanneer)}" data-vd-tot="${tot}">${esc(voorbij ? VOORBIJ : aftelTekst(tot, nu))}</time>` : '';
        const boven = `<span class="vd-open-boven"><span class="vd-open-titel">${esc(x.titel || '')}</span>${klok}</span>`;
        const d = gekoppeld.get(x.sleutel);
        if (!d && x.actie) {
          return `<li><button type="button" class="${klasse}"${voorbij ? ' disabled' : ''} data-vd-sleutel="${esc(x.sleutel)}"${knopAttrs({ action_id: x.actie, value: x.value })}>`
            + `${boven}<span class="vd-open-tekst">${esc(x.tekst || '')}</span></button></li>`;
        }
        // Een gekoppelde deadline: voorbij staan ook de knoppen van de bot uit (fixronde 1).
        const knoppen = d ? lijst(d.knoppen).filter((k) => typeof k === 'object' && k.action_id) : [];
        return `<li><article class="${klasse}" data-vd-sleutel="${esc(x.sleutel)}">${boven}<p class="vd-open-tekst">${opm(x.tekst)}</p>`
          + (knoppen.length ? `<div class="vd-knoppen">${knoppen.map((k) => `<button type="button" class="knop vd-knop"${voorbij ? ' disabled' : ''}${knopAttrs(k)}>${esc(k.tekst || k.action_id)}</button>`).join('')}</div>` : '')
          + '</article></li>';
      };
      html += sectie('vd-open-sectie', 'Wat openstaat', open.length
        ? `<ul class="vd-open-lijst">${open.map(item).join('')}</ul>`
        : '<p class="vd-open-leeg">Niets wacht op u. De frituur borrelt rustig na, en de Kroket God waakt.</p>');
    }

    // 2. Uw beurt: de open opdrachten, de acties, en wat al geïnd is, als kaarten naast elkaar.
    const opdrachten = lijst(beurt.opdrachten).filter((x) => typeof x === 'object');
    const acties = lijst(beurt.acties).filter((x) => typeof x === 'object' && x.action_id);
    const opdrachtKaart = (x) => {
      const nu = getal(x.nu);
      const doel = getal(x.doel);
      const bel = getal(x.beloning);
      return `<li><article class="vd-kaart vd-kaart--opdracht${x.klaar ? ' vd-kaart--klaar' : ''}">`
        + `<span class="vd-kaart-wanneer">${x.wanneer === 'week' ? 'Deze week' : 'Vandaag'}</span>`
        + `<span class="vd-kaart-titel">${opm(x.tekst)}</span>`
        + (x.klaar ? '' : `<progress class="kg-balk kg-balk--mini" value="${Math.min(nu, doel)}" max="${Math.max(doel, 1)}" aria-label="Voortgang van de opdracht">${nu}/${doel}</progress>`)
        + `<span class="vd-chip${x.klaar ? ' vd-chip--groen' : ''}">${x.klaar ? `+${bel} geïnd` : `+${bel} · ${nu}/${doel}`}</span>`
        + (x.noot ? `<span class="vd-kaart-noot">${esc(x.noot)}</span>` : '')
        + '</article></li>';
    };
    // De uitkomst van vandaag onder de tegel (F5, o.uitkomsten: { [action_id]: uitkomst }, Uitkomst.voorTegels).
    const uitkomsten = o.uitkomsten && typeof o.uitkomsten === 'object' ? o.uitkomsten : {};
    const regel = (id) => (Object.hasOwn(uitkomsten, id) ? Uitkomst.regelHtml(uitkomsten[id]) : '');
    const kaartBinnen = (tekst, extra) => {
      const { teken, rest: titel } = splitTeken(tekst);
      return (teken ? `<span class="vd-kaart-teken" aria-hidden="true">${esc(teken)}</span>` : '<img class="vd-kaart-god" src="icoon-180.png" alt="">')
        + `<span class="vd-kaart-titel">${esc(titel)}</span>${extra}`;
    };
    const actieKaart = (a) => {
      const status = String(a.status || '');
      const binnen = kaartBinnen(String(a.tekst || a.action_id), (status ? `<span class="vd-kaart-status">${opm(status)}</span>` : '') + regel(a.action_id));
      return GEDAAN.test(status)
        ? `<li><article class="vd-kaart vd-kaart--actie vd-kaart--gedaan">${binnen}</article></li>`
        : `<li><button type="button" class="vd-kaart vd-kaart--actie"${knopAttrs(a)}>${binnen}</button></li>`;
    };
    // Een tegel die uit de beurt viel (de daglimiet is op) maar vandaag een uitkomst heeft: rustig, als gedaan.
    const geesten = Object.entries(uitkomsten).filter(([id, u]) => u && u.geest && u.tegel && !acties.some((a) => a.action_id === id))
      .map(([id, u]) => `<li><article class="vd-kaart vd-kaart--actie vd-kaart--gedaan">${kaartBinnen(String(u.tegel.tekst || id), regel(id))}</article></li>`);
    const kaarten = [
      ...opdrachten.filter((x) => !x.klaar).map(opdrachtKaart),
      ...acties.filter((a) => !GEDAAN.test(String(a.status || ''))).map(actieKaart),
      ...acties.filter((a) => GEDAAN.test(String(a.status || ''))).map(actieKaart),
      ...geesten,
      ...opdrachten.filter((x) => x.klaar).map(opdrachtKaart),
    ];
    const info = lijst(beurt.status).map(String);
    if (kaarten.length || info.length) {
      html += '<section class="vd-beurt" aria-label="Uw beurt"><div class="vd-sectiekop"><h2 class="tl-kop">Uw beurt</h2>'
        + (o.opdrachtenId ? `<button type="button" class="vd-alles" data-vd-open="${esc(o.opdrachtenId)}">alles<span class="tl-vh"> opdrachten</span> <span aria-hidden="true">›</span></button>` : '')
        + '</div>'
        + (kaarten.length ? `<ul class="vd-carrousel tl-raster">${kaarten.join('')}</ul>` : '')
        + (info.length ? `<div class="vd-info">${info.map((r) => `<p>${opm(r)}</p>`).join('')}</div>` : '')
        + '</section>';
    }

    // Wat verder op u wacht: elke deadline die niet al in Wat openstaat staat, met de knoppen van de bot.
    const wacht = deadlines.filter((d) => !gekoppeld.has(d.sleutel));
    if (wacht.length) {
      html += sectie('vd-wacht', 'Wacht op u', wacht.map((d) => {
        const knoppen = lijst(d.knoppen).filter((k) => typeof k === 'object' && k.action_id);
        return `<article class="vd-wacht-kaart kaart"><p class="vd-wacht-tekst">${opm(d.tekst)}</p>`
          + (knoppen.length ? `<div class="vd-knoppen">${knoppen.map((k) => `<button type="button" class="knop vd-knop"${knopAttrs(k)}>${esc(k.tekst || k.action_id)}</button>`).join('')}</div>` : '')
          + '</article>';
      }).join(''));
    }

    // 3. De eindbaas: alleen als er een weekvijand is.
    const v = stand.vijand;
    if (v && typeof v === 'object') {
      const hp = getal(v.hp);
      const max = Math.max(getal(v.maxHp), 1);
      const over = getal(v.aanvallenOver);
      const strijders = getal(v.strijders);
      const beeld = Opmaak.beeldUrl(v.beeld);
      const knoppen = lijst(v.knoppen).filter((k) => typeof k === 'object' && k.action_id);
      html += `<section class="eindbaas kaart${v.razend ? ' eindbaas--razend' : ''}" aria-label="Weekvijand">`
        + '<div class="eindbaas-boven"><div class="eindbaas-wie"><span class="eindbaas-label">Weekvijand</span>'
        + `<h2 class="eindbaas-naam">${esc(v.naam || '')}</h2>`
        + (v.razend ? '<span class="eindbaas-razend">😡 razend</span>' : '') + '</div>'
        + (beeld ? `<img class="eindbaas-beeld" src="${esc(beeld)}" alt="">` : `<span class="eindbaas-emoji" aria-hidden="true">${eindbaasEmoji(v.emoji, o.ctx)}</span>`)
        + '</div>'
        + `<progress class="eindbaas-balk" value="${Math.min(hp, max)}" max="${max}" aria-label="${esc(`Levenspunten van ${v.naam || 'de weekvijand'}`)}">${hp}/${max}</progress>`
        + `<p class="eindbaas-cijfers"><span><b>${hp}</b> / ${max} HP</span><span>${strijders} ${meervoud(strijders, 'strijder', 'strijders')}</span></p>`
        + `<p class="eindbaas-stand">uw schade: <b>${getal(v.schade)}</b> · ${over > 0 ? `nog ${over} ${meervoud(over, 'aanval', 'aanvallen')} vandaag` : 'vandaag aangevallen'}</p>`
        + lijst(v.regels).map((r) => `<p class="eindbaas-regel">${opm(r)}</p>`).join('')
        + (knoppen.length ? `<div class="eindbaas-knoppen">${knoppen.map((k, i) => `<button type="button" class="knop ${i === 0 ? 'knop--hoofd' : 'eindbaas-stil'}"${knopAttrs(k)}>${esc(k.tekst || k.action_id)}</button>`).join('')}</div>` : '')
        + '</section>';
    }

    // 4. Ook vandaag: de rest van de Home, door de bloklaag getekend; lukte de Home niet, dan op die plek de uitleg
    // (zoals in #home, dat dan verborgen is). Dan de voet. De menu's van de Home staan bij hun eigen tab (Spelen, Het Rijk, Ik).
    if (Array.isArray(o.homeFout) && o.homeFout.length) {
      const [titel, tekst = ''] = o.homeFout.map((t) => String(t == null ? '' : t));
      html += `<div class="leeg perkament vd-homefout" role="status"><p class="leeg-titel">${esc(titel)}</p>${tekst ? `<p>${esc(tekst)}</p>` : ''}</div>`;
    }
    if (o.ookVandaagHtml) html += sectie('vd-ook', 'Ook vandaag', `<div class="vd-blokken">${o.ookVandaagHtml}</div>`);
    html += '<footer class="vd-voet"><button type="button" class="tl-voet-knop" data-doe="ververs">🔄 Verversen</button>'
      + (o.voet ? `<p class="vd-voetregel">${opm(o.voet)}</p>` : '') + '</footer>';
    return html;
  }

  // De knop met de focus terugvinden na hertekenen (F5, uit de review van F4): dezelfde actie kan vaker op het scherm
  // staan (bamischijf_aanval: in Wat openstaat, op de eindbaas, in Uw beurt). f: { actie, value, sleutel (het item zelf),
  // binnenSleutel (de knop staat in dat item), open, plek (eindbaas, vd-beurt of vd-wacht) }; css: CSS.escape.
  function focusKiezer(f, css) {
    if (!f || typeof f !== 'object') return null;
    const at = (naam, w) => `[${naam}="${css(String(w))}"]`;
    if (f.open != null) return at('data-vd-open', f.open);
    if (f.sleutel != null) return at('data-vd-sleutel', f.sleutel);
    if (f.actie == null) return null;
    const knop = at('data-vd-actie', f.actie) + (f.value != null ? at('data-vd-value', f.value) : '');
    if (f.binnenSleutel != null) return `${at('data-vd-sleutel', f.binnenSleutel)} ${knop}`;
    return f.plek ? `.${f.plek} ${knop}` : knop;
  }

  const api = { GEDEKT, homeDelen, ookVandaag, vandaagHtml, aftelTekst, focusKiezer };
  if (typeof document === 'undefined') return api;

  // ── In de browser: tekenen bij een nieuwe stand of Home, en de tikken ──
  const $ = (id) => document.getElementById(id);
  let vorige = '';
  let opkomstSinds = 0; // de eerste tekening: daar begint de binnenkomst (app.css, .opkomst en kaart-veer)
  // Zolang de eindbaas schudt, wacht een nieuwe tekening: het antwoord op de aanval (een nieuwe Home, de stand) komt
  // vaak binnen een halve seconde en zou de beweging anders afbreken.
  let schudTot = 0;
  let naSchud = null;

  function teken() {
    const el = $('vandaag');
    const T = window.Tempel;
    if (!el || !T) return;
    // Nog geen stand: het grapje dat wacht, of na een mislukte lading de uitleg (grapjes.js, wachtSoort).
    if (window.Grapjes && window.Grapjes.toonWacht(el, window.Grapjes.wachtSoort(T, { vandaag: true }))) return;
    if (!T.stand) return;
    const wachten = schudTot - Date.now();
    if (wachten > 0) { clearTimeout(naSchud); naSchud = setTimeout(teken, wachten); return; }
    const L = window.Tempellaag;
    const ctx = T.ctx || {};
    const blok = (bl) => (bl.length && L ? L.tempelNaarHtml(bl, { ...ctx, schermId: 'home', home: true }) : '');
    const d = homeDelen(T.homeBlokken, T.stand);
    const def = window.Acties && window.Acties.plekVan('cmd:opdrachten');
    const U = window.Uitkomst;
    const beurt = T.stand.beurt && typeof T.stand.beurt === 'object' ? T.stand.beurt : {};
    const uitkomsten = U && U.alle ? U.voorTegels(U.alle(), beurt.acties, (id) => U.sleutelVoorKnop(id, window.Acties)) : {};
    const html = vandaagHtml(T.stand, {
      ctx, wieExtra: d.wieExtra, voet: d.voet, opdrachtenId: def ? def.id : '', homeFout: T.homeFout,
      meldingHtml: blok(d.melding), ookVandaagHtml: blok(d.ook), uitkomsten,
    });
    if (html === vorige) { startAftellen(); return; }
    const eerste = !vorige;
    // Een tweede tekening terwijl de binnenkomst nog loopt (bij het inloggen eerst de stand, dan de Home): de nieuwe
    // kaarten krijgen de verstreken tijd als negatieve vertraging (--al) en lopen verder waar de oude waren. Zo speelt
    // niets twee keer.
    if (eerste) {
      opkomstSinds = Date.now();
      el.style.removeProperty('--al');
    } else if (el.classList.contains('opkomst')) el.style.setProperty('--al', `${opkomstSinds - Date.now()}ms`);
    // Waar u was: de scrollplek en de knop met de focus.
    const rol = el.closest('.rol');
    const boven = rol ? rol.scrollTop : 0;
    const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
    const binnen = f && f.dataset.vdSleutel == null ? f.closest('[data-vd-sleutel]') : null;
    const focus = f ? focusKiezer({
      actie: f.dataset.vdActie, value: f.dataset.vdValue, sleutel: f.dataset.vdSleutel, open: f.dataset.vdOpen,
      binnenSleutel: binnen ? binnen.dataset.vdSleutel : undefined,
      plek: ['eindbaas', 'vd-beurt', 'vd-wacht'].find((c) => f.closest(`.${c}`)),
    }, CSS.escape) : null;
    el.innerHTML = html;
    vorige = html;
    if (rol && rol.scrollTop !== boven) rol.scrollTop = boven;
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
    if ($('home')) $('home').hidden = true; // ruling R11: de oude weergave uit beeld, de Home zelf blijft laden
    if (eerste) {
      el.classList.add('opkomst');
      setTimeout(() => { el.classList.remove('opkomst'); el.style.removeProperty('--al'); }, 1400);
    }
    startAftellen();
  }

  // De aftelling van Wat openstaat: elke 30 s de tekst en de gloed bij, zonder netwerk en zonder hertekenen. Alleen
  // zolang Vandaag in beeld is: de app op de achtergrond of een andere tab zet de klok stil, terugkomen zet hem meteen
  // weer gelijk.
  const AFTEL_MS = 30_000;
  let aftelKlok = null;
  const inBeeld = () => {
    const el = $('vandaag');
    return !!el && !document.hidden && !el.closest('[hidden]') && !!el.querySelector('.vd-afteller');
  };
  function stopAftellen() { clearInterval(aftelKlok); aftelKlok = null; }
  // Een item waarvan de tijd om is: geen gloed, en elke knop uit, het item zelf (een knop) of de knoppen van de bot erin
  // (een gekoppelde deadline, een artikel). Zoals vandaagHtml het tekent als het al voorbij is.
  function zetVoorbij(kaart) {
    kaart.classList.remove('vd-open--dringend');
    kaart.classList.add('vd-open--voorbij');
    if (kaart.tagName === 'BUTTON') kaart.disabled = true;
    for (const k of kaart.querySelectorAll('button')) k.disabled = true;
  }

  // Is de tijd van een item om, dan gloeit het niet meer, de knop gaat uit, en de stand wordt één keer opnieuw gevraagd
  // (per tijdstip: komt het item met de nieuwe stand toch terug, dan geen tweede keer; de server telt standladingen).
  const nagevraagd = new Set();
  function werkAftellersBij() {
    if (!inBeeld()) { stopAftellen(); return; }
    const nu = Date.now();
    let opnieuw = false;
    for (const t of $('vandaag').querySelectorAll('.vd-afteller[data-vd-tot]')) {
      const tot = Number(t.dataset.vdTot);
      const voorbij = Number.isFinite(tot) && tot <= nu;
      const tekst = voorbij ? VOORBIJ : aftelTekst(tot, nu);
      if (t.textContent !== tekst) t.textContent = tekst;
      const kaart = t.closest('.vd-open');
      if (!kaart) continue;
      if (voorbij) {
        zetVoorbij(kaart);
        if (!nagevraagd.has(tot)) { nagevraagd.add(tot); opnieuw = true; }
        continue;
      }
      // Wat intussen binnen twee uur valt, gaat gloeien (STIL: de trekking en de gokpauze nooit).
      if (!STIL.some((x) => kaart.classList.contains(`vd-open--${x}`)) && gloeit('', tot, nu, false)) kaart.classList.add('vd-open--dringend');
    }
    if (opnieuw && window.Tempel) Promise.resolve(window.Tempel.laadStand()).catch(() => null);
  }
  function startAftellen() {
    if (!inBeeld()) { stopAftellen(); return; }
    werkAftellersBij();
    if (!aftelKlok) aftelKlok = setInterval(werkAftellersBij, AFTEL_MS);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAftellen(); else startAftellen(); });
  // De tab wordt pas na dit bericht zichtbaar: daarom een tel later kijken.
  document.addEventListener('tempel:tab', (ev) => { if (ev.detail === 'vandaag') setTimeout(startAftellen, 0); else stopAftellen(); });

  // De eindbaas schudt bij een aanval (app.css: alleen zonder prefers-reduced-motion; dan wacht er ook niets).
  function schud(baas) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    baas.classList.remove('eindbaas--schud');
    void baas.offsetWidth;
    baas.classList.add('eindbaas--schud');
    schudTot = Date.now() + 550; // de animatie duurt 0,5 s
    setTimeout(() => baas.classList.remove('eindbaas--schud'), 700);
  }

  function tik(t) {
    if (t.dataset.vdOpen) { window.Actiescherm.open(t.dataset.vdOpen); return; }
    const id = t.dataset.vdActie;
    const baas = t.closest('.eindbaas');
    if (baas) schud(baas);
    const value = t.dataset.vdValue; // undefined zonder value
    const def = window.Acties && window.Acties.plekVan(`knop:${id}`);
    // Een eigen scherm krijgt de knop mee (ctx.knop in naar): bij een voorvoegsel (knop:claim_*) is dat het enige spoor.
    // De knoppen op de eindbaas (aanvallen) gaan altijd in één tik, ook al heeft de aanval een scherm (Spelen): dat scherm
    // is voor wie een keuze wil, de kaart zelf blijft één tik (en schudt).
    if (def && !baas) { window.Actiescherm.open(def.id, { knop: value === undefined ? { action_id: id } : { action_id: id, value } }); return; }
    const T = window.Tempel;
    const ik = T && T.stand && T.stand.ik;
    // De kop van de bevestiging: de titel van de tegel of het item, anders de tekst van de knop.
    const titel = ((t.querySelector('.vd-kaart-titel, .vd-open-titel') || t).textContent || '').trim();
    t.disabled = true;
    Promise.resolve(window.Actiescherm.stuurHomeActie(id, {
      value, vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Vandaag', titel,
    })).finally(() => { t.disabled = false; });
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('#vandaag [data-vd-actie], #vandaag [data-vd-open]');
    if (t && !t.disabled) tik(t);
  });

  // Verversen de Home en de stand samen (Tempel.verversing), dan één keer tekenen als beide binnen zijn.
  const bijNieuws = () => { if (!(window.Tempel && window.Tempel.verversing)) teken(); };
  document.addEventListener('tempel:stand', bijNieuws);
  document.addEventListener('tempel:home', bijNieuws);
  document.addEventListener('tempel:ververst', teken);
  document.addEventListener('tempel:uitkomst', teken); // een nieuwe uitkomst onder een tegel (uitkomst.js)
  document.addEventListener('tempel:uit', () => {
    vorige = '';
    schudTot = 0;
    nagevraagd.clear();
    stopAftellen();
    clearTimeout(naSchud);
    if ($('vandaag')) {
      $('vandaag').innerHTML = '';
      $('vandaag').classList.remove('opkomst');
      $('vandaag').style.removeProperty('--al');
    }
    if ($('home')) $('home').hidden = false;
    teken(); // het wachten, voor wie straks weer inlogt
  });

  return { ...api, teken, zetVoorbij };
}));
