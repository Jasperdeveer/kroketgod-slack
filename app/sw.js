// De service worker van De Tempel: bewaart alleen de app-schil (html, css, js, lettertype, iconen), zodat de app meteen
// opent, ook zonder netwerk. Eerst uit de cache, en tegelijk vers van de server voor de volgende keer.
// Nooit iets van een lid: de API, de live stroom, bestanden, avatars, emoji en het postvak gaan altijd naar het
// netwerk en komen nooit in deze cache. Alleen de laatst geladen Home bewaart de app zelf (app.js, cache
// 'tempel-home'), en die gaat weg bij uitloggen en bij een 401; deze worker raakt hem niet aan.
// Een nieuwe VERSIE haalt bij de volgende start de hele schil opnieuw op en gooit de oude weg.
// In Node (de tests) geeft dit bestand alleen SCHIL en schilSleutel.

(function () {
  'use strict';

  const VERSIE = 'tempel-schil-2';
  // Relatief aan de app-map. Houd dit gelijk met app/index.html (de test kijkt of alles bestaat).
  // app/emoji-namen.json (121 KB) hoort er niet bij: Het Kanaal haalt hem na zijn eerste beeld, of de emoji-kiezer
  // als die eerder opengaat (emojikiezer.js laad). De browser bewaart hem een dag (max-age in lib/appserver.js).
  const SCHIL = [
    'index.html', 'app.css', 'instellingen.js', 'opmaak.js', 'blokken.js', 'navigatie.js', 'installeren.js', 'app.js',
    'aanmelden.js', 'emojikiezer.js', 'kanaal-invoer.js', 'kanaal.js',
    'manifest.webmanifest', 'icoon-180.png', 'icoon-512.png', 'fonts/DMSerifDisplay-Italic.ttf',
  ];
  const PAGINAS = ['', 'index.html', 'welkom']; // navigaties die de schil zijn

  // De sleutel in de cache voor dit pad, of null: dan gaat het verzoek gewoon naar het netwerk.
  function schilSleutel(pad, navigatie, basis) {
    if (!pad.startsWith(basis)) return null;
    const naam = pad.slice(basis.length);
    if (navigatie) return PAGINAS.includes(naam) ? 'index.html' : null;
    return SCHIL.includes(naam) ? naam : null;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { SCHIL, schilSleutel };
    return;
  }

  const basis = new URL('./', self.registration.scope).pathname;

  self.addEventListener('install', (ev) => {
    ev.waitUntil((async () => {
      const cache = await caches.open(VERSIE);
      await cache.addAll(SCHIL.map((p) => new Request(p, { cache: 'reload' })));
      await self.skipWaiting();
    })());
  });

  self.addEventListener('activate', (ev) => {
    ev.waitUntil((async () => {
      for (const k of await caches.keys()) if (k.startsWith('tempel-schil-') && k !== VERSIE) await caches.delete(k);
      await self.clients.claim();
    })());
  });

  self.addEventListener('fetch', (ev) => {
    const req = ev.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const sleutel = schilSleutel(url.pathname, req.mode === 'navigate', basis);
    if (sleutel) ev.respondWith(uitSchil(sleutel, ev));
  });

  async function uitSchil(sleutel, ev) {
    const cache = await caches.open(VERSIE);
    const bewaard = await cache.match(sleutel);
    const vers = fetch(sleutel, { cache: 'no-cache' }).then((res) => {
      if (res.ok) return cache.put(sleutel, res.clone()).then(() => res);
      return res;
    });
    if (!bewaard) return vers;
    ev.waitUntil(vers.catch(() => {})); // geen netwerk: de bewaarde blijft
    return bewaard;
  }
}());
