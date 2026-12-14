# De Tempel: raster in plaats van veegrijen, en geen zoom (kort ontwerp)

Datum: 14 december 2026. Branch: `zonder-slack`. Bouwt voort op De Tempel 2.0 (`docs/superpowers/specs/2026-12-14-tempel-2-design.md`).

## Waarom

De eigenaar wil dat De Tempel voelt als een app en niet als een website. Twee dingen staan dat nu in de weg:

1. Een dubbele tik zoomt in (en knijpen ook). Dat doet alleen een website.
2. Op vijf plekken staan rijen die je opzij moet vegen. Je ziet daarin maar 2 à 3 kaarten tegelijk; in Spelen staan er bij Strijd 8, bij Handel 7. Wat je kunt doen, moet je zoeken. Hij wil in één oogopslag zien wat er is.

## Doelen

- Nergens in de app nog een rij die opzij scrolt. Alles wat nu in zo'n rij staat, staat in een **raster van twee kolommen** (keuze eigenaar: "B: raster van twee"), onder elkaar, volledig zichtbaar.
- Geen zoom: geen dubbele-tik-zoom, geen knijpzoom, geen automatisch inzoomen bij een tekstveld (keuze eigenaar: "Dubbele tik én knijpen").

## Wat waar verandert (goedgekeurd door de eigenaar, schets `.superpowers/brainstorm/25879-1797277763/content/overige-plekken.html`, niet in git)

| Plek | Nu | Straks |
|---|---|---|
| Spelen: Strijd, Geluk, Handel, Overig (`app/spelen.js`, `.sp-rij`) | veegrij per groep | raster van twee; volgorde vast (eigen keuze: een spel staat altijd op dezelfde plek); Het Casino blijft bovenaan uitgelicht |
| Vandaag: Uw beurt (`app/vandaag.js`, `.vd-carrousel`) | veegrij met opdrachten en acties | raster van twee; open eerst, klaar gedimd onderaan (de huidige volgorde) |
| Vandaag: Ook vandaag, bot-carrousels (`app/blokken.js` `case 'carousel'`, `.kg-carrousel`) | veegrij | kaarten volle breedte onder elkaar (eigen keuze: kaarten met meerdere knoppen worden te smal in twee kolommen) |
| Ik: Titels (`app/ik-tab.js`, `.ik-titels`) | veegrij | raster van twee; behaald eerst in goud, de rest gedimd |
| Het Rijk: Zegezaal & galerij (`app/rijk.js`, `.sp-rij`) | veegrij | raster van twee |
| Lid kiezen in een actiescherm, o.a. duel (`app/invoer.js` `inv-kaarten`, `lidKaarten`) | veegkaarten | raster van twee met avatar, naam, punten; aantikken = gekozen (goud omrand), dan de knop |

Tegels van de bloklaag (`.tl-tegels`) zijn al een raster en blijven zoals ze zijn.

## Zoom uit

- Viewport: `maximum-scale=1, user-scalable=no` naast wat er al staat.
- `touch-action: manipulation` op de hele app (html/body), en overal waar nu `pan-x pan-y` staat voor een veegrij vervalt die regel; `.rol` (pan-y) en `.vel-kop` (none) blijven.
- Een vangnet tegen knijpen in WebKit, overal (de viewport zet zoom ook overal uit): `gesturestart`, `gesturechange` en `gestureend` met `preventDefault`, dus met `passive: false`. Ook de scrollhouders buiten de tabs (`.vel-inhoud`, `.aanmelden`) krijgen `touch-action: manipulation`.
- Tekstvelden staan al op minstens 16 px (`app/app.css:90`); dat blijft zo en krijgt een test.

## Hoe (één verstandige manier, eigen keuze)

Eén gedeelde rasterklasse in `app/app.css` (twee gelijke kolommen, dezelfde tussenruimte als nu) die alle vijf plekken gebruiken. De veegrij-CSS (`overflow-x`, `scroll-snap`, negatieve marges) en de JS die er alleen voor bestaat (scrollLeft bewaren en terugzetten, de `opRij`/`opCarrousel`-wachters die voorkomen dat een veeg in een rij de tab wisselt, de "veeg opzij"-labels) gaat weg. Het tab-vegen zelf blijft.

Overwogen en afgevallen: elke rij apart van `flex` naar `grid` zetten (vijf varianten die uit elkaar gaan lopen); een lijst in plaats van tegels (koos de eigenaar niet).

## Grenzen

- Slack-gedrag verandert niet; `index.js` en `lib/` blijven ongemoeid, tenzij een test een export nodig heeft.
- Elke functie blijft op dezelfde plek bereikbaar: de pariteitswacht (`scripts/rooktest/app-pariteit.js`), het vangnet (`app-vangnet.js`) en `app-stand.js` blijven groen.
- CSP blijft: geen `style=` in HTML-tekst, geen inline stijl of script.
- Aanraakdoelen minstens 44 px, zichtbare focus, `prefers-reduced-motion` gerespecteerd (de veer-in-animatie van de rijen mag mee als hij zonder scroll werkt, anders vervalt hij).
- `app/sw.js` VERSIE naar `tempel-schil-9` (de schil verandert).
- Lange titels breken met koppelteken (bestaande regel uit 046950d) en passen in een halve breedte.

## Niet-doelen

- Geen nieuwe functies, geen nieuwe schermen, geen andere tabs.
- Geen lijstweergave; geen schuifknop voor groepen.

## Aan de bouwer

Exacte tussenruimte en minimale tegelhoogte, of de uitgelichte kaart in Spelen een volle rij blijft (ja, als `grid-column: 1 / -1`), hoe een oneven laatste tegel staat (gewoon links), en welke bestaande tests over veegrijen vervangen moeten worden (onder andere de S3-test uit 046950d voor `inv-kaarten`).
