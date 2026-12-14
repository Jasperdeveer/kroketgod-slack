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

  return { GRAPJES, kies };
}));
