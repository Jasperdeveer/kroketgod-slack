// De grapjes van De Tempel, in de stem van de Kroket God: tekst van de app zelf (laden, verversen, de voet van het
// Heiligdom, en wie op zijn eigen paneerbal tikt; sinds 2.0 ook de stand laden, een lege Overig, een uitslag zonder
// punten en een gevelde eindbaas). Nooit in de tekst van de bot. Puur; werkt in de browser (window.Grapjes) en in Node
// (de tests).

(function (root, fabriek) {
  'use strict';
  const api = fabriek();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Grapjes = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GRAPJES = Object.freeze({
    // Vandaag (vroeger het Heiligdom), zolang de Home nog onderweg is
    laden: Object.freeze([
      'De frituur warmt op…',
      'Vandaag wordt gepaneerd…',
      'De Kroket God stijgt op uit het vet…',
      'Even de mandjes schudden…',
    ]),
    // Trekken om te verversen
    trek: Object.freeze([
      'Het vet wordt opgewarmd…',
      'Vers paneermeel wordt gestrooid…',
      'De ragout wordt geroerd…',
      'De olie wordt ververst…',
      'Krokant maken, één moment…',
      'De mandjes gaan het vet in…',
    ]),
    // Onder het Heiligdom
    voet: Object.freeze([
      'Gebakken in De Tempel, op 180 graden',
      'Vers uit het vet, nooit uit de magnetron',
      'Met mosterd, zonder spijt',
      'Geen kroket werd gekwetst bij het maken van deze app',
      'Buiten krokant, binnen een mysterie',
    ]),
    // Wie op zijn eigen paneerbal tikt
    kroket: Object.freeze([
      'Krokant aan beide kanten.',
      'Nog drie minuten op 180 graden.',
      'Gepaneerd, gefrituurd en gezegend.',
      'Niet aanraken, hij is nog heet.',
      'Goudbruin. De Kroket God is tevreden.',
      'De binnenkant blijft een mysterie.',
    ]),
    // Spelen, Het Rijk en Ik, zolang de stand nog onderweg is (die tabs komen helemaal uit de stand)
    'stand-laden': Object.freeze([
      'De punten worden nageteld…',
      'De Hoge Frituurraad slaat het register open…',
      'De ranglijst ligt nog even in het vet…',
      'De Kroket God telt op zijn vingers…',
      'De kerfstok wordt erbij gehaald…',
      'Uw stand wordt opgediend…',
    ]),
    // Spelen, als Overig leeg is: alles van de bot heeft een eigen scherm
    'overig-leeg': Object.freeze([
      'Geen restjes. Alles heeft een eigen plek gekregen.',
      'Het restbakje is leeg. Er is niets blijven liggen.',
      'Hier lag het restant. Het is opgegeten.',
      'Niets overgebleven. De frituur werkt grondig.',
      'De onderste la is leeg. Zelfs de bitterbal is op.',
      'Alles is al gebakken. Er valt niets meer te scheppen.',
    ]),
    // De uitslag, als de punten gelijk bleven (en de eindbaas niet viel)
    'uitslag-neutraal': Object.freeze([
      'Geen punt erbij, geen punt eraf. Het vet blijft kalm.',
      'De weegschaal van de Kroket God staat stil.',
      'Uw stand is ongewijzigd. Lauw, maar niet koud.',
      'Niets gewonnen, niets verloren. Een kroket zonder mosterd.',
      'Onbeslist. Het vet borrelt nog even na.',
      'De Kroket God knikt en zegt verder niets.',
    ]),
    // De uitslag van een klap die raak was, terwijl de weekvijand er nog staat
    'eindbaas-raak': Object.freeze([
      'Raak. Er bladdert een stuk korst van hem af.',
      'De weekvijand wankelt, maar staat nog in het vet.',
      'Een deuk in de paneerlaag. Hij voelt het.',
      'Hij kreunt in zijn frituurmand. Nog niet genoeg.',
      'Er ligt kruim op de vloer. Het is van hem.',
      'Het vet spat op. De snack is geraakt, niet geveld.',
    ]),
    // De uitslag van de klap waarna de weekvijand weg is
    'eindbaas-geveld': Object.freeze([
      'De weekvijand ligt in het vet en komt niet meer boven.',
      'Gevallen. De Zegezaal krijgt er een snack bij.',
      'Wat overblijft is paneermeel en een herinnering.',
      'De mandjes mogen omhoog. Deze week is gewonnen.',
      'Van eindbaas tot kruimels. Zo gaat dat hier.',
      'De Illuminati heeft gesproken. De snack is niet meer.',
    ]),
  });

  // Een grapje van deze soort, nooit hetzelfde als het vorige. rnd: een eigen toeval (de tests), anders Math.random.
  function kies(soort, vorige = null, rnd = Math.random) {
    const lijst = Object.hasOwn(GRAPJES, soort) ? GRAPJES[soort] : [];
    if (!lijst.length) return '';
    let i = Math.min(lijst.length - 1, Math.floor(rnd() * lijst.length));
    if (lijst.length > 1 && lijst[i] === vorige) i = (i + 1) % lijst.length;
    return lijst[i];
  }

  // Wat de tabs tonen zolang er geen stand is. Spelen, Het Rijk en Ik komen helemaal uit de stand: een grapje onder de
  // zwevende Kroket God (laden) of, na een mislukte lading (Tempel.standFout), de uitleg hoe het opnieuw kan (fout).
  // Vandaag heeft ook de Home: laden alleen zolang er nog niets is (de oude weergave in #home staat er anders al), en
  // geen fout als de Home ook niet lukte (dan staat die uitleg al in #home). '' als er niets hoeft.
  function wachtSoort({ stand, standFout, homeBlokken, homeFout } = {}, { vandaag = false } = {}) {
    if (stand) return '';
    if (!vandaag) return standFout ? 'fout' : 'laden';
    if (standFout) return homeFout ? '' : 'fout';
    return homeBlokken || homeFout ? '' : 'laden';
  }

  // De html daarvan. De tekst staat in de DOM, in een role="status", zodat een schermlezer hem vindt en voorleest; de
  // Kroket God erboven is versiering (app.css). data-wacht: wat er staat (toonWacht tekent het niet nog eens).
  const STAND_FOUT = Object.freeze(['De stand laat even op zich wachten', 'Trek het scherm omlaag om het opnieuw te proberen.']);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  function standWachtHtml({ fout = false, grap = '' } = {}) {
    if (fout) {
      return `<div class="leeg perkament stand-fout" role="status" data-wacht="fout"><p class="leeg-titel">${esc(STAND_FOUT[0])}</p><p>${esc(STAND_FOUT[1])}</p></div>`;
    }
    return `<div class="stand-wacht" role="status" data-wacht="laden"><p class="stand-wacht-grap">${esc(grap || GRAPJES['stand-laden'][0])}</p></div>`;
  }

  const api = { GRAPJES, kies, STAND_FOUT, wachtSoort, standWachtHtml };
  if (typeof document === 'undefined') return api;

  // In de browser: zet de wachttoestand (wachtSoort) in el, met het grapje uit el.dataset.grap (app.js kiest het);
  // staat hij er al, dan niets. Geeft true als el nu wacht (de tab tekent dan niets anders), false bij ''.
  api.toonWacht = (el, soort) => {
    if (!soort) {
      if (el.querySelector(':scope > [data-wacht]')) el.textContent = '';
      return false;
    }
    const nu = el.childElementCount === 1 && el.firstElementChild.dataset.wacht;
    if (nu !== soort) el.innerHTML = standWachtHtml({ fout: soort === 'fout', grap: el.dataset.grap });
    return true;
  };
  return api;
}));
