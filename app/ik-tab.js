// De Tempel 2.0, Ik (spec §5): uw portret met de roemring naar de volgende rang, drie cijfertegels (punten, positie,
// roem), uw titels als raster (nog niet behaalde gedimd), de KROK-kaart met daaronder (alleen in een verbond) de kaarten
// Overboeken en Verbondskas, de rijen "Van u" (de opties van de Home-keuzelijsten
// home_menu_status en home_menu_commandos, plus de ACTIES met tab 'ik') en de rij Instellingen, die het bestaande Ik-scherm
// (meldingen, Face ID, uitloggen, in app.js) erin duwt. De sectie Beheer (ACTIES met tab 'ik' en sectie 'beheer') staat er
// alleen voor de beheerder; staat er nog niets in, dan een rustige regel. Een Home-optie opent het venster van de bot in
// één tik (Actiescherm.stuurHomeKeuze); een actie met definitie opent het actiescherm.
// Het pure deel (ringBoog, ikHtml) draait ook in Node (lib/appiktab.test.js).
// Beveiliging: alle tekst en elk attribuut door esc(); geen style= in de HTML (de ring zet de lengte als SVG-attribuut).
// Laadt na opmaak.js en acties.js; Tempel en Actiescherm pas bij gebruik.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./acties.js')) : fabriek(root.Opmaak, root.Acties);
  if (node) module.exports = api;
  else root.IkTab = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Acties) {
  'use strict';

  const { esc, linkUrl } = Opmaak;
  const lijst = (l) => (Array.isArray(l) ? l.filter((x) => x != null) : []);
  const getal = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
  const initialen = (naam) => String(naam == null ? '' : naam).trim().split(/\s+/).map((w) => Array.from(w)[0] || '').join('').slice(0, 2).toUpperCase() || '?';

  const MENU_STATUS = 'home_menu_status';
  const MENU_COMMANDOS = 'home_menu_commandos';
  const OMTREK = 2 * Math.PI * 16.5; // de ring heeft straal 16,5 in een kader van 36

  // Een teken vooraan (🏺 Relikwieën) wordt het beeld van de rij (zoals in rijk.js en spelen.js).
  const TEKEN = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;
  function splitTeken(tekst) {
    const m = TEKEN.exec(tekst);
    return m && m[0].length < tekst.length ? { teken: m[1], rest: tekst.slice(m[0].length) } : { teken: '', rest: tekst };
  }

  // De boog van de roemring: roem tegenover roem + nog (volgende.nog). Zonder volgende rang is hij vol; ook als er niets
  // meer te halen valt (nog 0).
  function ringBoog(roem, volgende) {
    const nog = volgende && Number.isFinite(Number(volgende.nog)) ? Math.max(0, Number(volgende.nog)) : null;
    if (nog == null) return { gevuld: 1, totaal: 1 };
    const r = Math.max(0, getal(roem));
    const totaal = r + nog;
    return totaal > 0 ? { gevuld: r, totaal } : { gevuld: 1, totaal: 1 };
  }

  // Een zichtbaar() dat gooit (bijv. stand.rollen ontbreekt) verbergt de rij.
  const zichtbaar = (d, stand) => { try { return typeof d.zichtbaar !== 'function' || !!d.zichtbaar(stand); } catch (e) { return false; } };

  const rijHtml = (attrs, icoon, titel, sub = '') => `<li><button type="button" class="ik-rij" ${attrs}>`
    + `<span class="ik-rij-icoon" aria-hidden="true">${esc(icoon)}</span>`
    + `<span class="ik-rij-tx"><span class="ik-rij-titel">${esc(titel)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
    + '<span class="ik-pijl" aria-hidden="true">›</span></button></li>';

  function portretHtml(ik) {
    const boog = ringBoog(ik.roem, ik.volgende);
    const lengte = Math.round((boog.gevuld / boog.totaal) * OMTREK * 10) / 10;
    const v = ik.volgende && Number.isFinite(Number(ik.volgende.nog)) ? ik.volgende : null;
    const naam = String(ik.naam || '');
    const rang = ik.rang ? `${ik.emoji ? `${ik.emoji} ` : ''}${ik.rang}` : '';
    const stap = v ? `nog ${getal(v.nog)} roem${v.kort ? ` tot ${v.kort}` : ''}` : 'Hoogste rang bereikt';
    return '<section class="ik-kop" aria-label="Uw portret">'
      + '<div class="ik-ringdoos">'
      + '<svg class="ik-ring" width="110" height="110" viewBox="0 0 36 36" aria-hidden="true" focusable="false">'
      + '<defs><linearGradient id="ik-goudring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d27a"/><stop offset="1" stop-color="#c98a2c"/></linearGradient></defs>'
      + '<circle class="ik-ring-spoor" cx="18" cy="18" r="16.5" fill="none" stroke-width="1.6"/>'
      // Bij 0 roem geen boog: een boog van lengte 0 met ronde uiteinden tekent een stip.
      + (lengte > 0 ? `<circle class="ik-ring-boog" cx="18" cy="18" r="16.5" fill="none" stroke="url(#ik-goudring)" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="${lengte} ${Math.round(OMTREK * 10) / 10}"/>` : '')
      + `</svg><span class="ik-av" aria-hidden="true">${esc(initialen(naam))}</span></div>`
      + `<h2 class="ik-naam">${esc(naam)}</h2>`
      + `<p class="ik-rang">${rang ? `${esc(rang)} · ` : ''}${esc(stap)}</p></section>`;
  }

  function tegelsHtml(ik) {
    const pos = ik.positie != null && Number.isFinite(Number(ik.positie)) ? `${getal(ik.positie)}e` : '–';
    const tegel = (waarde, label, sub) => `<li class="ik-tegel"><b>${esc(waarde)}</b><small>${esc(label)}</small>${sub ? `<small class="ik-tegel-sub">${esc(sub)}</small>` : ''}</li>`;
    return '<ul class="ik-tegels" aria-label="Uw cijfers">'
      + tegel(getal(ik.punten), 'punten')
      + tegel(pos, ik.van != null ? `van ${getal(ik.van)}` : 'positie')
      + tegel(getal(ik.roem), 'roem', ik.volgende && ik.volgende.kort ? `→ ${ik.volgende.kort}` : '')
      + '</ul>';
  }

  function titelsHtml(stand) {
    const titels = lijst(stand.titels).filter((t) => t && typeof t === 'object');
    if (!titels.length) return '';
    const aan = titels.filter((t) => t.behaald);
    const uit = titels.filter((t) => !t.behaald);
    const kaart = (t) => `<li class="ik-titel${t.behaald ? '' : ' ik-titel--dicht'}">`
      + `<span class="ik-titel-em" aria-hidden="true">${esc(t.emoji || '🏅')}</span><span class="ik-titel-naam">${esc(t.naam)}</span>`
      + `<small>${t.behaald ? 'behaald' : 'nog niet'}</small></li>`;
    return '<section class="ik-sectie" aria-label="Uw titels">'
      + `<h2 class="tl-kop">Titels <span class="ik-aantal">${aan.length} van ${titels.length}</span></h2>`
      + `<ul class="ik-titels tl-raster" aria-label="Titels">${[...aan, ...uit].map(kaart).join('')}</ul></section>`;
  }

  // De kopieerknop van de munt-kaarten; de klik staat onderaan (data-munt-kopieer).
  const kopieer = (waarde, wat) => `<button type="button" class="knop knop--klein munt-kopieer" data-munt-kopieer="${esc(waarde)}" aria-label="Kopieer ${esc(wat)}">Kopieer</button>`;
  const KOPPELKNOP = '<button type="button" class="knop knop--breed munt-koppel" data-munt-koppel="1">Koppel uw eigen wallet</button>';
  // De knoppen "Zet KROK in Phantom" en "Zet KROK in MetaMask": openen app/krok.html in de browser van die app. Met de
  // eenmalige koppelcode (&k=, lib/muntkoppelcode.js) koppelt de pagina de wallet na één handtekening; in MetaMask zet hij
  // ook het netwerk en de munt erin. De deeplinks staan ook in app/krok.js (phantomLink, metamaskLink).
  const CONTRACT = /^0x[0-9a-fA-F]{40}$/;
  const KOPPELCODE = /^\d{1,6}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32}$/;
  const appHost = () => (typeof location !== 'undefined' && location.host ? location.host : 'tempel.jspr.media');
  function walletKnoppen(contract, code) {
    const k = typeof code === 'string' && KOPPELCODE.test(code) ? `&k=${code}` : '';
    const pagina = `${appHost()}/app/krok.html?c=${contract}${k}`;
    const knop = (app, link) => `<a class="knop knop--breed munt-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Zet KROK in ${app}</a>`;
    return knop('Phantom', `https://phantom.com/ul/browse/${encodeURIComponent(`https://${pagina}`)}?ref=${encodeURIComponent(`https://${appHost()}`)}`)
      + knop('MetaMask', `https://metamask.app.link/dapp/${pagina}`);
  }

  // Kroketpunt (KROK, lib/munt.js muntVoorLid via de stand): het eigen saldo, het adres met kopieerknop, de link naar de
  // verkenner en bij een eigen wallet de gegevens voor de wallet-app. Alle tekst komt van de server (taal op één plek).
  // Uit of nog geen contract: alleen de zin, geen knoppen. Kopiëren en koppelen gaan via data-munt-* (zie onder).
  function muntHtml(stand) {
    const m = stand && stand.munt;
    if (!m || typeof m !== 'object' || !m.titel) return '';
    let binnen = lijst(m.regels).map((r) => `<p class="munt-regel">${esc(r)}</p>`).join('');
    if (m.status === 'actief' && typeof m.adres === 'string' && m.adres) {
      binnen += `<div class="munt-adres"><small>${m.eigen ? 'Uw eigen wallet' : 'Uw botwallet'}</small><code>${esc(m.adres)}</code>${kopieer(m.adres, 'uw adres')}</div>`;
      if (typeof m.contract === 'string' && CONTRACT.test(m.contract)) binnen += walletKnoppen(m.contract, m.koppelcode);
      const url = typeof m.verkennerUrl === 'string' && m.verkennerUrl.startsWith('https://') ? linkUrl(m.verkennerUrl) : null;
      if (url) binnen += `<a class="knop knop--breed munt-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Bekijk op de blockchain</a>`;
      const gegevens = lijst(m.gegevens).filter((g) => g && typeof g.label === 'string' && typeof g.waarde === 'string');
      if (m.eigen && gegevens.length) {
        binnen += '<h3 class="munt-kop">Zo zet u KROK in uw wallet-app</h3><ul class="munt-gegevens">'
          + gegevens.map((g) => `<li><small>${esc(g.label)}</small><code>${esc(g.waarde)}</code>${kopieer(g.waarde, g.label)}</li>`).join('')
          + '</ul>';
      }
      if (m.tip) binnen += `<p class="munt-tip">${esc(m.tip)}</p>`;
      binnen += m.eigen ? '<button type="button" class="knop knop--breed munt-koppel" data-munt-koppel="1">Andere wallet koppelen</button>' : KOPPELKNOP;
    }
    return `<section class="ik-sectie munt" aria-label="${esc(m.titel)}"><h2 class="tl-kop">🪙 ${esc(m.titel)}</h2><div class="kaart munt-kaart">${binnen}</div></section>`;
  }

  // ── Kroketpunt 2: de kaarten Overboeken en Verbondskas onder de KROK-kaart (spec "Wat leden zien in De Tempel") ──
  // De gegevens komen uit de stand (lib/munt.js overboekVoorLid en lib/verbondskas.js kasVoorLid, door de witte lijst van
  // lib/appstand.js). Wie in geen verbond zit, krijgt null en dus geen kaart. De adressen in de stand zijn alleen die van de
  // eigen bondgenoten en de eigen kas: deze kaarten tonen niets anders (Review Focus 5).
  const DAGGRENS = 10; // lib/muntoverboeking.js DAGGRENS: zoveel kroketpunten boekt een lid per dag hoogstens over
  const kroketpunten = (n) => `${n} ${n === 1 ? 'kroketpunt' : 'kroketpunten'}`;
  const tekstVan = (x) => (typeof x === 'string' && x ? x : '');
  // In beeld kort (0x1a2b…9f3c, zoals MetaMask het toont); de kopieerknop geeft het hele adres.
  const kortAdres = (a) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

  // De knop Stuur: opent app/krok.html in MetaMask met het adres al ingevuld (app/krok.js stuurKrok). Alleen adressen in de
  // link, geen naam: hij loopt langs de linkserver van MetaMask. Niet voor Phantom: overboeken lukt daar niet (24 dec 2026).
  // `nog` is wat het lid vandaag nog mag overboeken; is dat op, dan is er geen knop.
  function stuurKnop(m, naam, naar, nog) {
    if (!nog) return '';
    if (![m.contract, m.adres, naar].every((a) => typeof a === 'string' && CONTRACT.test(a))) return '';
    const link = `https://metamask.app.link/dapp/${appHost()}/app/krok.html?c=${m.contract}&naar=${naar}&van=${m.adres}&max=${nog}`;
    return `<a class="knop knop--klein munt-link munt-kopieer" href="${esc(link)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`Stuur KROK naar ${naam} in MetaMask`)}">Stuur</a>`;
  }

  // Overboeken: de adressen van de bondgenoten en de kas met kopieerknop en "vandaag nog x van 10". Kan het (nog) niet,
  // dan de reden van de server (melding) in plaats van de uitleg voor MetaMask; met een botwallet ook de koppelknop.
  function overboekenHtml(stand) {
    const m = stand && stand.munt;
    const o = m && typeof m === 'object' ? m.overboeken : null;
    if (!o || typeof o !== 'object') return '';
    const nog = Math.max(0, Math.min(DAGGRENS, getal(o.vandaagNog)));
    let binnen = '';
    if (o.nieuweKrok && tekstVan(o.nieuweKrokTekst)) {
      binnen += `<p class="munt-melding">${esc(o.nieuweKrokTekst)}</p>`;
      if (tekstVan(o.contract)) binnen += `<div class="munt-adres"><small>Het contract van KROK</small><code>${esc(o.contract)}</code>${kopieer(o.contract, 'het contractadres van KROK')}</div>`;
    }
    if (o.kan && !nog) binnen += `<p class="munt-melding">U hebt vandaag al ${kroketpunten(DAGGRENS)} overgeboekt. Morgen kunt u weer overboeken.</p>`;
    else if (o.kan) binnen += '<p class="munt-regel">Tik op Stuur: MetaMask opent en zet de overboeking klaar. In Phantom lukt overboeken niet.</p>';
    else if (tekstVan(o.melding)) binnen += `<p class="munt-melding">${esc(o.melding)}</p>`;
    const rijen = lijst(o.adressen).filter((a) => a && typeof a.naam === 'string' && tekstVan(a.adres)).map((a) => [a.naam, a.adres, `het adres van ${a.naam}`]);
    if (tekstVan(o.kasAdres)) rijen.push(['Verbondskas', o.kasAdres, 'het adres van uw verbondskas']);
    if (rijen.length) {
      binnen += `<ul class="munt-adressen" aria-label="Adressen om naar over te boeken">${rijen.map(([naam, adres, wat]) => `<li><span class="munt-adressen-naam">${esc(naam)}</span>`
        + `<code>${esc(kortAdres(adres))}</code><span class="munt-adressen-knoppen">${kopieer(adres, wat)}${o.kan && m.eigen ? stuurKnop(m, naam, adres, nog) : ''}</span></li>`).join('')}</ul>`;
    }
    binnen += `<p class="munt-tip">Alleen naar uw bondgenoten en uw kas, hoogstens ${DAGGRENS} per dag.</p>`;
    if (tekstVan(o.contractTekst)) binnen += `<p class="munt-tip">${esc(o.contractTekst)}</p>`;
    if (!m.eigen) binnen += KOPPELKNOP;
    return '<section class="ik-sectie overboeken" aria-label="Overboeken">'
      + `<h2 class="tl-kop"><span aria-hidden="true">📤</span> Overboeken <span class="ik-aantal">vandaag nog ${nog} van ${DAGGRENS}</span></h2>`
      + `<div class="kaart munt-kaart">${binnen}</div></section>`;
  }

  // Verbondskas: saldo, het doel met een voortgangsbalk (<progress>, zoals elders in De Tempel: geen style=), de vier
  // beloningen met "Kies als doel" (opent het scherm kas met dat doel al gekozen: dezelfde weg als /kroketgod kas doel),
  // de inleg (het eigen deel als "u") en de laatste regel.
  function kasHtml(stand) {
    const m = stand && stand.munt;
    const k = m && typeof m === 'object' ? m.kas : null;
    if (!k || typeof k !== 'object') return '';
    const saldo = Math.max(0, getal(k.saldo));
    const beloningen = lijst(k.beloningen).filter((b) => b && typeof b.sleutel === 'string' && b.sleutel);
    const doel = beloningen.find((b) => b.sleutel === k.doel) || null;
    const prijs = getal(k.prijs) > 0 ? getal(k.prijs) : null;
    let binnen = '';
    if (doel && prijs) {
      binnen += `<p class="munt-regel">Doel: <b>${esc(doel.naam)}</b> (${prijs})</p>`
        + `<div class="tl-voortgang"><progress class="kg-balk" value="${Math.min(saldo, prijs)}" max="${prijs}" aria-label="Voortgang naar het doel">${saldo}/${prijs}</progress>`
        + `<div class="tl-balk-uitleg"><span><b>${saldo}/${prijs}</b></span><span>${saldo >= prijs ? 'het saldo is genoeg' : `nog ${prijs - saldo} te gaan`}</span></div></div>`;
    } else binnen += '<p class="munt-regel">U hebt nog geen doel gekozen. Kies er hieronder een.</p>';
    if (beloningen.length) {
      binnen += `<ul class="kas-beloningen" aria-label="De beloningen">${beloningen.map((b) => {
        const gekozen = !!doel && b.sleutel === doel.sleutel;
        return `<li${gekozen ? ' class="kas-beloning--doel"' : ''}><span class="kas-beloning-naam">${esc(b.naam)}</span><small class="kas-beloning-prijs">${kroketpunten(getal(b.prijs))}</small>`
          + (gekozen ? '<span class="kas-beloning-doel">Uw doel</span>'
            : `<button type="button" class="knop knop--klein kas-kies" data-kas-doel="${esc(b.sleutel)}" aria-label="${esc(`Kies als doel: ${b.naam}`)}">Kies als doel</button>`)
          + '</li>';
      }).join('')}</ul>`;
    }
    const ik = stand.ik && typeof stand.ik.naam === 'string' ? stand.ik.naam : null;
    const inleg = lijst(k.inleg).filter((i) => i && typeof i.naam === 'string');
    if (inleg.length) binnen += `<p class="munt-tip">Inleg: ${inleg.map((i) => `${esc(i.naam === ik ? 'u' : i.naam)} ${getal(i.bedrag)}`).join(' · ')}</p>`;
    if (tekstVan(k.laatst)) binnen += `<p class="munt-tip">Laatst: ${esc(k.laatst)}</p>`;
    return '<section class="ik-sectie kas" aria-label="Verbondskas">'
      + `<h2 class="tl-kop"><span aria-hidden="true">🔗</span> Verbondskas <span class="ik-aantal">${kroketpunten(saldo)}</span></h2>`
      + `<div class="kaart munt-kaart kas-kaart">${binnen}</div></section>`;
  }

  // ikHtml(stand, homeBlokken, { acties }): homeBlokken (Tempel.homeBlokken) levert de rijen uit de Home-keuzelijsten;
  // zonder Home vallen die weg (de rest staat er dan wel).
  function ikHtml(stand, homeBlokken, opties) {
    if (!stand || typeof stand !== 'object' || !stand.ik || typeof stand.ik !== 'object') return '';
    const acties = (opties && opties.acties) || Acties.ACTIES;
    const home = Array.isArray(homeBlokken) ? homeBlokken : [];
    let html = portretHtml(stand.ik) + tegelsHtml(stand.ik) + titelsHtml(stand) + muntHtml(stand) + overboekenHtml(stand) + kasHtml(stand);

    const eigen = [];
    for (const [menu, standaard] of [[MENU_STATUS, '📖'], [MENU_COMMANDOS, '⌨️']]) {
      for (const o of Acties.menuOpties(home, menu)) {
        const { teken, rest } = splitTeken(o.tekst);
        eigen.push(rijHtml(`data-ik-menu="${esc(menu)}" data-ik-keuze="${esc(o.value)}"`, teken || standaard, rest || o.tekst, menu === MENU_STATUS ? 'Mijn status' : ''));
      }
    }
    const defs = acties.filter((d) => d && d.tab === 'ik' && d.sectie !== 'beheer' && d.sectie !== 'naslag' && zichtbaar(d, stand));
    for (const d of defs) eigen.push(rijHtml(`data-ik-open="${esc(d.id)}"`, d.icoon || '🔧', d.titel || d.id));
    eigen.push(rijHtml('data-doe="instellingen"', '⚙️', 'Instellingen', 'meldingen · Face ID · uitloggen'));
    html += `<section class="ik-sectie" aria-label="Van u"><h2 class="tl-kop">Van u</h2><ul class="ik-rijen kaart">${eigen.join('')}</ul></section>`;

    // Beheer: alleen voor de beheerder (de eigenaar), niet voor wie de Opperkroket is (dat is een rang-recht).
    if (stand.rollen && stand.rollen.beheerder) {
      const beheer = acties.filter((d) => d && d.tab === 'ik' && d.sectie === 'beheer' && zichtbaar(d, stand));
      html += '<section class="ik-sectie" aria-label="Beheer"><h2 class="tl-kop">Beheer</h2>'
        + (beheer.length
          ? `<ul class="ik-rijen kaart">${beheer.map((d) => rijHtml(`data-ik-open="${esc(d.id)}"`, d.icoon || '🛠️', d.titel || d.id)).join('')}</ul>`
          : '<p class="ik-leeg">Nog niets te beheren.</p>')
        + '</section>';
    }
    return html;
  }

  const api = { ringBoog, ikHtml, muntHtml, overboekenHtml, kasHtml };
  if (typeof document === 'undefined') return api;

  // ── In de browser: tekenen bij een nieuwe stand of Home, en de tikken ──
  const $ = (id) => document.getElementById(id);
  let vorige = '';

  const FOCUS = '[data-ik-open], [data-ik-keuze], [data-doe="instellingen"]';
  function focusKiezer(f) {
    const d = f.dataset;
    const q = (s) => CSS.escape(s);
    if (d.ikOpen != null) return `[data-ik-open="${q(d.ikOpen)}"]`;
    if (d.ikKeuze != null) return `[data-ik-menu="${q(d.ikMenu || '')}"][data-ik-keuze="${q(d.ikKeuze)}"]`;
    if (d.doe === 'instellingen') return '[data-doe="instellingen"]';
    return null;
  }

  // De ring loopt alleen vol bij de eerste tekening van een waarde, of als die verandert; niet bij elke verversing. De
  // klasse gaat erop tot de animatie klaar is: een verborgen tab (display: none) speelt pas als hij in beeld komt, en
  // daarna gaat de klasse eraf, anders speelt hij bij elk tabbezoek opnieuw. Wat al begon te spelen, telt als gezien.
  let ringGezien = null;
  function ringIn(el) {
    const boog = el.querySelector('.ik-ring-boog');
    if (boog && boog.getAttribute('stroke-dasharray') !== ringGezien) boog.classList.add('ik-ring-boog--in');
  }

  function teken() {
    const el = $('ik');
    const T = window.Tempel;
    if (!el || !T) return;
    // Nog geen stand: het grapje dat wacht, of na een mislukte lading de uitleg (grapjes.js, wachtSoort).
    if (window.Grapjes && window.Grapjes.toonWacht(el, window.Grapjes.wachtSoort(T))) return;
    if (!T.stand) return;
    const html = ikHtml(T.stand, T.homeBlokken);
    if (html === vorige) return;
    const rol = el.closest('.rol');
    const boven = rol ? rol.scrollTop : 0;
    const f = document.activeElement && el.contains(document.activeElement) && document.activeElement.matches(FOCUS) ? document.activeElement : null;
    const focus = f ? focusKiezer(f) : null;
    el.innerHTML = html;
    vorige = html;
    ringIn(el);
    if (rol && rol.scrollTop !== boven) rol.scrollTop = boven;
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('#ik [data-ik-open], #ik [data-ik-keuze]');
    if (!t || t.disabled) return;
    if (t.dataset.ikOpen) { window.Actiescherm.open(t.dataset.ikOpen, {}); return; }
    const ik = window.Tempel.stand && window.Tempel.stand.ik;
    window.Actiescherm.stuurHomeKeuze(t.dataset.ikMenu, t.dataset.ikKeuze, { vorigePunten: ik ? ik.punten : undefined, terugNaar: 'Ik' });
  });
  // Kroketpunt: een adres of gegeven kopiëren; koppelen opent het walletscherm (app/acties.js) met koppelen gekozen.
  // Kies als doel opent het scherm kas met dat doel al gekozen; de grote knop stuurt daar /kroketgod kas doel <sleutel>
  // (dezelfde weg als het menu, en één tik extra omdat een kas met genoeg saldo meteen inwisselt).
  document.addEventListener('click', async (ev) => {
    const k = ev.target.closest('#ik [data-munt-kopieer]');
    if (k) {
      const T = window.Tempel;
      try { await navigator.clipboard.writeText(k.dataset.muntKopieer); T.toast('Gekopieerd.'); }
      catch { T.toast('Kopiëren lukte niet. Houd de tekst ingedrukt om hem zelf te kopiëren.'); }
      return;
    }
    if (ev.target.closest('#ik [data-munt-koppel]')) { window.Actiescherm.open('wallet', { vooraf: { soort: 'koppelen' } }); return; }
    const d = ev.target.closest('#ik [data-kas-doel]');
    if (d) window.Actiescherm.open('kas', { vooraf: { soort: 'doel', doel: d.dataset.kasDoel } });
  });
  document.addEventListener('animationstart', (ev) => {
    if (ev.animationName === 'ik-ring-in' && ev.target.closest && ev.target.closest('#ik')) ringGezien = ev.target.getAttribute('stroke-dasharray');
  });
  document.addEventListener('animationend', (ev) => {
    if (ev.animationName === 'ik-ring-in' && ev.target.classList) ev.target.classList.remove('ik-ring-boog--in');
  });

  const bijNieuws = () => { if (!(window.Tempel && window.Tempel.verversing)) teken(); };
  document.addEventListener('tempel:stand', bijNieuws);
  document.addEventListener('tempel:home', bijNieuws);
  document.addEventListener('tempel:ververst', teken);
  document.addEventListener('tempel:uit', () => {
    vorige = '';
    ringGezien = null;
    if ($('ik')) $('ik').innerHTML = '';
    teken(); // het wachten, voor wie straks weer inlogt
  });

  return { ...api, teken };
}));
