// De Tempel: het enige bestand met paden en instellingen (spec §9, "later een native schil"). Alle paden zijn relatief
// aan de app-map (/app/). Zet een Capacitor-schil er later omheen, dan verandert alleen `server` hier: daar draait de
// app van het toestel zelf en gaan de verzoeken naar de echte Tempel.

'use strict';

window.TempelInstellingen = Object.freeze({
  // Leeg: dezelfde server als de pagina. In een native schil bijvoorbeeld 'https://tempel.<domein>/app/'.
  server: '',
  serviceWorker: 'sw.js',
  stroom: 'api/stroom', // Server-Sent Events: `kanaal` en `postvak`
  homeCache: 'tempel-home', // de laatst geladen Home, voor zonder netwerk; weg bij uitloggen en bij een 401
  homeSleutel: 'laatste-home',
  wachttijd: 30_000, // ms, daarna geeft een verzoek het op
  fotoWachttijd: 120_000, // ms voor een foto naar Het Kanaal (een trage verbinding); daarna niet vanzelf opnieuw
  kanaalPeilen: 5_000, // ms: zonder live stroom vraagt Het Kanaal zo vaak wat er nieuw is (alleen in beeld)
  homeVerversen: 50_000, // ms: de Home ververst vanzelf als hij in beeld komt en minstens zo oud is
  homeHoudbaar: 25 * 60 * 1000, // ms: ouder laadt Tempel.zorgVoorHome hem opnieuw (de server neemt knoppen tot 30 min aan)
  faceIdVraag: 7 * 24 * 3600 * 1000, // "Zet Face ID klaar": hoogstens één keer per week
  installKaartRust: 14 * 24 * 3600 * 1000, // na "Later" komt de installatiekaart zo lang niet terug
  randVeeg: 24, // px van de linkerrand waarbinnen terugvegen begint
});
