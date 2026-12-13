// De grapjes van De Tempel, in de stem van de Kroket God: tekst van de app zelf (laden, verversen, de voet van het
// Heiligdom, en wie op zijn eigen paneerbal tikt). Nooit in de tekst van de bot. Puur; werkt in de browser
// (window.Grapjes) en in Node (de tests).

(function (root, fabriek) {
  'use strict';
  const api = fabriek();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Grapjes = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GRAPJES = Object.freeze({
    // Het Heiligdom, zolang de Home nog onderweg is
    laden: Object.freeze([
      'De frituur warmt op…',
      'Het Heiligdom wordt gepaneerd…',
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
