// De service worker van De Tempel.
// REGEL: verhoog VERSIE bij elke wijziging aan de schil (een bestand in SCHIL, of deze worker zelf). De browser haalt
// deze worker dan opnieuw op, en de nieuwe gooit de oude cache weg.
//
// De schil (html, css, js, lettertype, iconen) gaat netwerk eerst: vers van de server, en alleen zonder netwerk, bij
// een serverfout of na WACHT_MS de bewaarde kopie. Zo komt een deploy bij de volgende keer openen meteen op elke
// telefoon, zonder herladen midden in het gebruik; de prijs is hoogstens drie seconden wachten op een slecht netwerk.
// Elk goed antwoord gaat ook in de cache, voor de keer dat er geen netwerk is.
// Nooit iets van een lid: de API, de live stroom, bestanden, avatars, emoji en het postvak gaan altijd naar het
// netwerk en komen nooit in deze cache. Alleen de laatst geladen Home bewaart de app zelf (app.js, cache
// 'tempel-home'), en die gaat weg bij uitloggen en bij een 401; deze worker raakt hem niet aan.
// Pushmeldingen (lib/apppush.js): de worker toont ze met het icoon, en een tik opent de Tempel op het juiste scherm.
// In Node (de tests) geeft dit bestand alleen SCHIL, schilSleutel en SOORTEN.

(function () {
  'use strict';

  const VERSIE = 'tempel-schil-22';
  const WACHT_MS = 3000;
  // Relatief aan de app-map. Houd dit gelijk met app/index.html (de test kijkt of alles bestaat).
  // app/emoji-namen.json (121 KB) hoort er niet bij: Het Kanaal haalt hem na zijn eerste beeld, of de emoji-kiezer
  // als die eerder opengaat (emojikiezer.js laad). De browser bewaart hem een dag (max-age in lib/appserver.js).
  const SCHIL = [
    'index.html', 'app.css', 'instellingen.js', 'opmaak.js', 'invoer.js', 'blokken.js', 'tempellaag.js', 'acties.js', 'uitslag.js', 'uitkomst.js', 'actiescherm.js', 'vandaag.js', 'spelen.js', 'rijk.js', 'ik-tab.js', 'grapjes.js',
    'navigatie.js', 'installeren.js', 'app.js', 'meldingen.js', 'aanmelden.js', 'emojikiezer.js', 'commandohulp.js', 'kanaal-invoer.js', 'kanaal.js',
    'manifest.webmanifest', 'icoon-180.png', 'icoon-512.png', 'fonts/DMSerifDisplay-Italic.ttf',
  ];
  const PAGINAS = ['', 'index.html', 'welkom']; // navigaties die de schil zijn
  // De tabs van De Tempel 2.0, plus postvak: het belletje (de app opent dan Vandaag met het postvak-vel). De server
  // noemt de Home nog heiligdom: dat is nu Vandaag. Houd dit gelijk met TABS en TAB_ALIAS in app/navigatie.js.
  const SCHERMEN = ['vandaag', 'spelen', 'kanaal', 'rijk', 'ik', 'postvak'];
  const OUDE_SCHERMEN = { heiligdom: 'vandaag' };
  const TS_RE = /^\d{10}\.\d{6}$/;
  const NEUTRAAL = 'De Kroket God heeft iets voor u';
  // De soorten van de server (lib/apppush.js, De Tempel 3 F3; een test houdt ze gelijk). Een onbekende soort wordt
  // persoonlijk, met de neutrale tekst. Een melding van een soort in VERVANGT vervangt de vorige van die soort op het
  // vergrendelscherm (alleen de laatste telt: wie u voorbij ging, wat het eerst afloopt); de andere stapelen.
  const SOORTEN = ['persoonlijk', 'fluister', 'eer', 'aanval', 'troon', 'ingehaald', 'titel', 'seintje', 'moment', 'winst', 'weekvijand', 'munt'];
  const VERVANGT = ['persoonlijk', 'ingehaald', 'seintje'];

  // De sleutel in de cache voor dit pad, of null: dan gaat het verzoek gewoon naar het netwerk.
  function schilSleutel(pad, navigatie, basis) {
    if (!pad.startsWith(basis)) return null;
    const naam = pad.slice(basis.length);
    if (navigatie) return PAGINAS.includes(naam) ? 'index.html' : null;
    return SCHIL.includes(naam) ? naam : null;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { SCHIL, schilSleutel, SOORTEN };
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

  // respondWith en waitUntil allebei meteen, in de handler zelf: later mag de browser waitUntil weigeren.
  self.addEventListener('fetch', (ev) => {
    const req = ev.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const sleutel = schilSleutel(url.pathname, req.mode === 'navigate', basis);
    if (!sleutel) return;
    const net = vanNetwerk(sleutel);
    ev.waitUntil(net.bewaard);
    ev.respondWith(netwerkEerst(sleutel, net.antwoord));
  });

  // antwoord: het verse antwoord van de server (of een fout zonder netwerk). bewaard: klaar zodra een goed antwoord in
  // de cache staat; faalt nooit. De kopie voor de cache wordt gemaakt voordat iemand de body leest.
  function vanNetwerk(sleutel) {
    let klaar;
    const bewaard = new Promise((r) => { klaar = r; });
    const antwoord = fetch(sleutel, { cache: 'no-cache' }).then((res) => {
      if (res.ok) {
        const kopie = res.clone();
        klaar(caches.open(VERSIE).then((c) => c.put(sleutel, kopie)).catch(() => {}));
      } else klaar();
      return res;
    }, (err) => { klaar(); throw err; });
    return { antwoord, bewaard };
  }

  async function netwerkEerst(sleutel, antwoord) {
    let wekker;
    const teLaat = new Promise((r) => { wekker = setTimeout(r, WACHT_MS, null); });
    const opTijd = await Promise.race([antwoord.catch(() => null), teLaat]);
    clearTimeout(wekker);
    if (opTijd && opTijd.ok) return opTijd;
    const bewaard = await (await caches.open(VERSIE)).match(sleutel);
    if (bewaard) return bewaard;
    return opTijd || antwoord; // niets bewaard: dan het antwoord van de server, ook als het laat is of een fout
  }

  // ── Pushmeldingen ──
  // De server stuurt { titel, tekst, soort, scherm, ts? }. Alles wordt nagekeken: het Heiligdom en een onbekend
  // scherm worden Vandaag, een ts alleen in de vorm van Slack, een onbekende soort persoonlijk. Persoonlijk heeft altijd
  // de neutrale tekst; de server houdt ook een fluistering neutraal (zonder afzender of inhoud).
  function melding(data) {
    const d = data && typeof data === 'object' ? data : {};
    const gevraagd = typeof d.scherm === 'string' && Object.hasOwn(OUDE_SCHERMEN, d.scherm) ? OUDE_SCHERMEN[d.scherm] : d.scherm;
    const scherm = SCHERMEN.includes(gevraagd) ? gevraagd : 'vandaag';
    const soort = SOORTEN.includes(d.soort) ? d.soort : 'persoonlijk';
    return {
      titel: typeof d.titel === 'string' && d.titel ? d.titel.slice(0, 60) : 'De Kroket God',
      tekst: soort !== 'persoonlijk' && typeof d.tekst === 'string' && d.tekst ? d.tekst.slice(0, 200) : NEUTRAAL,
      soort,
      scherm,
      ts: typeof d.ts === 'string' && TS_RE.test(d.ts) ? d.ts : null,
    };
  }

  self.addEventListener('push', (ev) => {
    let data = null;
    try { data = ev.data ? ev.data.json() : null; } catch { data = null; }
    const m = melding(data);
    ev.waitUntil(self.registration.showNotification(m.titel, {
      body: m.tekst,
      icon: new URL('icoon-180.png', self.registration.scope).href,
      ...(VERVANGT.includes(m.soort) && { tag: m.soort, renotify: true }),
      data: { scherm: m.scherm, ts: m.ts },
    }));
  });

  // Een tik: is de Tempel al open, dan naar voren met het scherm (app.js luistert naar het bericht); anders openen op
  // /app/#scherm of /app/#kanaal/<ts> (app.js leest de hash; doelUit in navigatie.js maakt van postvak het belletje).
  self.addEventListener('notificationclick', (ev) => {
    ev.notification.close();
    const { scherm, ts } = melding(ev.notification.data);
    ev.waitUntil((async () => {
      const ramen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const raam = ramen.find((c) => new URL(c.url).pathname.startsWith(basis));
      if (raam) {
        raam.postMessage({ soort: 'tempel:scherm', scherm, ts });
        try { await raam.focus(); } catch { /* de browser mag weigeren; het bericht is er al */ }
        return;
      }
      await self.clients.openWindow(`${basis}#${scherm}${ts ? `/${ts}` : ''}`);
    })());
  });
}());
