# De Tempel: raster in plaats van veegrijen, en geen zoom — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In De Tempel (de iPhone-app in `app/`) zoomt niets meer in, en elke rij die nu opzij scrolt staat als raster van twee kolommen (of, bij de botkaarten van Ook vandaag, volle breedte onder elkaar).

**Architecture:** Eén gedeelde klasse `.tl-raster` in `app/app.css` (twee gelijke kolommen) die de lijsten in Spelen, Het Rijk, Vandaag, Ik en de ledenkiezer krijgen naast hun eigen klasse. De veeg-CSS (`overflow-x`, `scroll-snap`, negatieve marges, `touch-action: pan-x pan-y`) en de JS die alleen voor vegen bestaat (scrollLeft bewaren, de vinger-wachters) gaan weg. Zoom gaat uit via de viewport, `touch-action: manipulation` en een gesture-vangnet in `app/navigatie.js`.

**Tech Stack:** vanilla JS (UMD-modules in `app/`), CSS, `node:test` (`npm test`), rooktests in `scripts/rooktest/`.

**Spec:** `docs/superpowers/specs/2026-12-14-tempel-raster-design.md`

## Global Constraints

- Branch `zonder-slack`, worktree `/Users/jasperdeveer/Projects/kroketgod slack/.claude/worktrees/iphone-app`. Nooit de hoofdcheckout `/Users/jasperdeveer/Projects/kroketgod slack` aanraken.
- Slack-gedrag verandert niet: `index.js` en `lib/*.js` (behalve tests) blijven ongemoeid.
- CSP blijft `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`: geen `style=` in HTML-strings, geen inline `<style>` of `<script>`; elke attribuutwaarde door `esc()`.
- `app/sw.js`: `const VERSIE = 'tempel-schil-9'` (nu `tempel-schil-8`).
- Raster: `.tl-raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }`.
- Aanraakdoelen minstens 44 px; zichtbare focus; animaties alleen binnen `@media (prefers-reduced-motion: no-preference)`.
- Testdata alleen seedleden UA..UF (Alfa..Foxtrot); geen echte namen, Slack-ID's, e-mailadressen of tokens in bestanden.
- Na de laatste taak groen: `npm test`, `node scripts/rooktest/app-pariteit.js`, `node scripts/rooktest/app-vangnet.js`, `node scripts/rooktest/app-stand.js`.
- Commitberichten in het Nederlands, beginnend met "De Tempel: ", eindigend met een lege regel en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Git-commando's één tegelijk; nooit een kale `git stash`. Niet pushen, niet deployen.
- Klassenamen (`sp-rij`, `vd-carrousel`, `ik-titels`, `inv-kaarten`, `kg-carrousel`) blijven bestaan als haak; alleen hun veeg-CSS verdwijnt.

## Review Focus

1. Lange titels in een halve breedte ("De Troon van de Frituur", "Kampioen van het Frituurduel"): ze breken met een koppelteken en lopen nooit buiten de tegel, ook niet midden in een woord (Task 2 en 3 testen `.sp-titel` en `.vd-kaart-titel`).
2. Een oneven of enkel aantal tegels (Handel 7, Zegezaal 1, Overig 1): de laatste staat links op halve breedte, niets rekt uit of verspringt; de uitgelichte kaart in Spelen blijft de volle breedte.
3. Vegen voor een andere tab dat óp een tegel begint: wisselt nu gewoon van tab (de rijen hielden dat eerst tegen), en een tik op een tegel opent nog steeds het scherm.
4. Botkaarten van Ook vandaag met een grote afbeelding op volle breedte: de afbeelding houdt haar verhouding en de knoppen blijven leesbaar (Task 3 test dat `.kg-carrousel` een kolom is zonder vaste kaartbreedte).
5. Toetsenbord en voorlezen: zonder `tabindex="0"` op de titellijst blijft elke knop met Tab bereikbaar met zichtbare focus, en geen `aria-label` zegt nog "veeg opzij" (Task 4 test dat).

---

### Task 1: Zoom uit

**Files:**
- Modify: `app/index.html` (viewport-meta, regel 5)
- Modify: `app/app.css` (regel `html` ~71, `body` ~81, `.vel-inhoud` ~611, `.aanmelden` ~418)
- Modify: `app/navigatie.js` (nieuwe pure functie, export op regel 50, aanroep in het browserdeel)
- Modify: `app/sw.js` (VERSIE)
- Test: `lib/appschil.test.js`, `lib/appnavigatie.test.js`, `lib/appsw.test.js`

**Interfaces:**
- Produces: `zoomUit(doel: { addEventListener(soort, fn, opties) }): void` in `app/navigatie.js`, geëxporteerd in de Node-tak naast `maakTabkeuze, TAB_ALIAS, TABS, doelUit`; in de browser één keer aangeroepen met `document`.
- Produces: `VERSIE = 'tempel-schil-9'` in `app/sw.js` (latere taken bumpen niet opnieuw).

- [ ] **Step 1: Write the failing tests**

In `lib/appschil.test.js` (gebruik de bestaande `regel()` en `css`; lees `app/index.html` met `fs`):

```js
test('geen zoom: de viewport staat vast op schaal 1', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  const vp = /<meta name="viewport" content="([^"]+)">/.exec(index)[1];
  assert.match(vp, /maximum-scale=1(\D|$)/);
  assert.match(vp, /user-scalable=no/);
  assert.match(vp, /viewport-fit=cover/);
  assert.match(vp, /interactive-widget=resizes-content/);
});

test('geen zoom: een dubbele tik zoomt nergens in', () => {
  for (const sel of ['html', 'body', '.vel-inhoud', '.aanmelden']) {
    assert.match(regel(sel), /touch-action:\s*manipulation/, `${sel} zonder touch-action: manipulation`);
  }
  assert.match(regel('.rol'), /touch-action:\s*pan-y/);
});

test('geen zoom: tekstvakken blijven minstens 16 px, anders zoomt iOS in', () => {
  assert.match(css, /input,\s*textarea,\s*select\s*\{[^}]*font-size:\s*max\(16px,\s*1em\)/);
});
```

In `lib/appnavigatie.test.js`:

```js
test('zoomUit houdt knijpen tegen: drie gesture-soorten, niet passief, met preventDefault', () => {
  const { zoomUit } = require('../app/navigatie.js');
  const gezet = [];
  zoomUit({ addEventListener: (soort, fn, opties) => gezet.push({ soort, fn, opties }) });
  assert.deepEqual(gezet.map((g) => g.soort).sort(), ['gesturechange', 'gestureend', 'gesturestart']);
  for (const g of gezet) {
    assert.equal(g.opties && g.opties.passive, false);
    let tegen = 0;
    g.fn({ preventDefault: () => { tegen += 1; } });
    assert.equal(tegen, 1);
  }
});
```

In `lib/appsw.test.js` regel 78-85: de naam wordt `… VERSIE is tempel-schil-9 of hoger` en de grens `>= 9`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test lib/appschil.test.js lib/appnavigatie.test.js lib/appsw.test.js`
Expected: FAIL op vier tests (geen `maximum-scale`, geen `manipulation`, `zoomUit` is geen functie, VERSIE 8 < 9); de 16-px-test slaagt meteen, want die regel bestaat al (hij bewaakt hem).

- [ ] **Step 3: Implement**

- `app/index.html` regel 5 wordt `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">`.
- `app/app.css`: `touch-action: manipulation;` in de regels `html`, `body`, `.vel-inhoud` en `.aanmelden`, met één regel commentaar boven `html` (dubbel tikken zoomt niet in; knijpen houdt navigatie.js tegen).
- `app/navigatie.js`: `zoomUit(doel)` vóór de Node-export, met per soort `'gesturestart'`, `'gesturechange'`, `'gestureend'` een handler die `ev.preventDefault()` aanroept, opties `{ passive: false }`. Export toevoegen; in het browserdeel `zoomUit(document);`.
- `app/sw.js`: `const VERSIE = 'tempel-schil-9';`.

- [ ] **Step 4: Run them to verify they pass**

Run: `node --test lib/appschil.test.js lib/appnavigatie.test.js lib/appsw.test.js`
Expected: PASS, 0 fail.

- [ ] **Step 5: Run the full suite**

Run: `npm test 2>&1 | tail -5`
Expected: `fail 0`. (`lib/appserver.test.js` checkt `viewport-fit=cover` in de geserveerde index; die blijft staan.)

- [ ] **Step 6: Commit**

```bash
git add app/index.html app/app.css app/navigatie.js app/sw.js lib/appschil.test.js lib/appnavigatie.test.js lib/appsw.test.js
git commit -m "De Tempel: geen zoom meer, niet met een dubbele tik en niet met knijpen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Het raster, in Spelen en Het Rijk

**Files:**
- Modify: `app/app.css` (`.sp-rij` ~1602-1609, `.sp-titel` ~1618, kaart-veer-blok ~1560-1576; nieuwe `.tl-raster` bij de gedeelde tl-regels, na `.tl-tegels` ~878)
- Modify: `app/spelen.js` (rijen ~201 en ~224, `teken()` ~251-276, animationend ~286, vingerwacht ~323-330, `tempel:uit` ~340)
- Modify: `app/rijk.js` (zegezaal-rij ~118, `teken()` ~186-192, vingerwacht ~219 en wat erbij hoort)
- Test: `lib/appspelen.test.js`, `lib/apprijk.test.js`, `lib/appschil.test.js`

**Interfaces:**
- Consumes: niets uit Task 1.
- Produces: CSS-klasse `.tl-raster` (exacte regel in Global Constraints) en `.tl-raster > * { min-width: 0; }`, `.tl-raster > li { display: flex; }`; Tasks 3 en 4 zetten die klasse op hun lijsten.

- [ ] **Step 1: Write the failing tests**

In `lib/appspelen.test.js` (met de bestaande `stand()`, `ACTIES`-fixture en de manier waarop de file `spelenHtml` aanroept):

```js
test('spelen: elke rij is een raster van twee, ook Overig, en niet meer opzij', () => {
  const h = spelenHtml(/* stand met kaarten in Strijd, Geluk en Overig, zoals de bestaande tests */);
  const rijen = h.match(/<ul class="sp-rij[^"]*"/g) || [];
  assert.ok(rijen.length >= 2);
  for (const r of rijen) assert.match(r, /\bsp-rij tl-raster"/);
  assert.doesNotMatch(h, /sp-rij--raster/);
});
```

In `lib/apprijk.test.js`:

```js
test('rijk: zegezaal en galerij staan als raster van twee', () => {
  const h = rijkHtml(/* stand en home met minstens één VEEG-optie, zoals de bestaande tests */);
  assert.match(h, /<ul class="sp-rij tl-raster">/);
});
```

In `lib/appschil.test.js`:

```js
test('raster: twee gelijke kolommen, en de spellenrij scrolt niet meer opzij', () => {
  assert.match(regel('.tl-raster'), /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(regel('.tl-raster > *'), /min-width:\s*0/);
  const rij = regel('.sp-rij');
  assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1/.test(rij), `.sp-rij veegt nog: ${rij}`);
});

test('spellentitels breken met een koppelteken, nooit midden in het woord', () => {
  const r = regel('.sp-titel');
  assert.match(r, /(^|[\s;])hyphens:\s*auto/);
  assert.match(r, /-webkit-hyphens:\s*auto/);
  assert.ok(!/anywhere|break-all/.test(r), r);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test lib/appspelen.test.js lib/apprijk.test.js lib/appschil.test.js`
Expected: FAIL op deze vier tests (geen `tl-raster`, `.sp-rij` heeft `overflow-x`, `.sp-titel` heeft `anywhere`).

- [ ] **Step 3: Implement**

- CSS: `.tl-raster`, `.tl-raster > *` en `.tl-raster > li` zoals in Interfaces. `.sp-rij` blijft bestaan als `.sp-rij { padding: 2px 0 6px; }` (lucht voor de schaduw); eruit gaan display flex, negatieve marges, `overflow-x`, `scroll-snap-type`, `scroll-padding`, `scrollbar-width`, `touch-action`; de `::-webkit-scrollbar`-regel en `.sp-rij--raster` vervallen; de regel `.sp-rij > li` vervalt (`.tl-raster > li` doet dat nu; de kaart blijft `width: 100%`). `.sp-titel`: `overflow-wrap: break-word; -webkit-hyphens: auto; hyphens: auto;`.
- kaart-veer blijft (naam en selectors `.sp-rij.veer-in > li`, `#vandaag.opkomst .vd-carrousel > li`, de `--veer-i`-trap), maar komt van onder: `from { transform: translateY(14px) scale(.97); opacity: 0; }`, `60% { transform: translateY(-2px); opacity: 1; }`, `to { transform: none; opacity: 1; }`. Pas het commentaar erboven aan (tegels die binnenveren, geen rij die net geveegd is).
- `app/spelen.js`: beide `<ul>`'s krijgen `class="sp-rij tl-raster"`; de `o.alles`-modifier `sp-rij--raster` gaat eruit (de knop "toon alles" en `OVERIG_ZICHTBAAR` blijven). In `teken()` gaan `opzij`/`scrollLeft` weg en de `if (vinger) …`-regel; `opRij`, de touchstart/touchend/touchcancel-luisteraars, `los`, `vinger` en `later` (ook in `tempel:uit`) verdwijnen. `veer-in`, `veerGespeeld`, scrollTop en focus herstellen blijven.
- `app/rijk.js`: de zegezaal-`<ul>` wordt `class="sp-rij tl-raster"`; dezelfde opruiming van `opzij`/`scrollLeft`, `opRij`, `vinger`, `later`, `los` en hun luisteraars.

- [ ] **Step 4: Run them to verify they pass**

Run: `node --test lib/appspelen.test.js lib/apprijk.test.js lib/appschil.test.js`
Expected: PASS, 0 fail (ook de bestaande kaart-veer-test `schil: podium, ring en veegkaarten …`).

- [ ] **Step 5: Check that the swipe code is gone from these two files**

Run: `grep -n "scrollLeft\|opRij\|vinger\|sp-rij--raster" app/spelen.js app/rijk.js app/app.css`
Expected: geen uitvoer.

- [ ] **Step 6: Run the full suite, then commit**

Run: `npm test 2>&1 | tail -5` → `fail 0`.

```bash
git add app/app.css app/spelen.js app/rijk.js lib/appspelen.test.js lib/apprijk.test.js lib/appschil.test.js
git commit -m "De Tempel: spellen en zegezaal als raster van twee in plaats van veegrijen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Vandaag — Uw beurt als raster, Ook vandaag onder elkaar

**Files:**
- Modify: `app/vandaag.js` (lijst ~191, `vinger` ~248, `teken()` ~284-292, vingerwacht ~335 en wat erbij hoort; kopcommentaar regel 3)
- Modify: `app/app.css` (`.vd-carrousel` ~1466-1479, `.vd-kaart-titel` ~1507, `.kg-carrousel` ~713-726)
- Test: `lib/appvandaag.test.js`, `lib/appschil.test.js`

**Interfaces:**
- Consumes: `.tl-raster` uit Task 2.
- Produces: niets nieuws.

- [ ] **Step 1: Write the failing tests**

In `lib/appvandaag.test.js` (met een stand die opdrachten of acties heeft, zoals de bestaande Uw-beurt-tests):

```js
test('vandaag: Uw beurt is een raster van twee', () => {
  const h = vandaagHtml(/* stand met minstens één opdracht en één actie */);
  assert.match(h, /<ul class="vd-carrousel tl-raster">/);
});
```

In `lib/appschil.test.js`:

```js
test('Uw beurt en Ook vandaag scrollen niet meer opzij', () => {
  for (const sel of ['.vd-carrousel', '.kg-carrousel']) {
    const r = regel(sel);
    assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1/.test(r), `${sel} veegt nog: ${r}`);
  }
  assert.ok(!/scroll-snap|flex:\s*0 0/.test(regel('.vd-carrousel > li')));
  assert.match(regel('.kg-carrousel'), /flex-direction:\s*column/);
  assert.ok(!/78%|scroll-snap/.test(regel('.kg-carrousel > *')), 'kaart van Ook vandaag heeft nog een veegbreedte');
  assert.match(regel('.kg-carrousel > *'), /min-width:\s*0/);
});

test('opdrachttitels breken met een koppelteken, nooit midden in het woord', () => {
  const r = regel('.vd-kaart-titel');
  assert.match(r, /(^|[\s;])hyphens:\s*auto/);
  assert.ok(!/anywhere|break-all/.test(r), r);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test lib/appvandaag.test.js lib/appschil.test.js`
Expected: FAIL op deze drie tests.

- [ ] **Step 3: Implement**

- `app/vandaag.js`: de Uw-beurt-lijst wordt `<ul class="vd-carrousel tl-raster">`; de volgorde van `kaarten` blijft (open eerst, klaar onderaan). `opzij`/`scrollLeft`, `vinger`, `later`, `opCarrousel`, `los` en hun luisteraars gaan weg; scrollTop- en focusherstel blijven. In het kopcommentaar wordt "carrousel van kaarten" "raster van kaarten".
- CSS `.vd-carrousel`: alleen wat het raster niet al doet blijft (bijv. `padding: 2px 0 6px`); weg zijn flex, negatieve marges, `overflow-x`, `scroll-snap-*`, `scrollbar-width`, `touch-action` en de `::-webkit-scrollbar`-regel. `.vd-carrousel > li`: `display: flex`, zonder `flex` en `scroll-snap-align`. `.vd-kaart-titel`: `overflow-wrap: break-word; -webkit-hyphens: auto; hyphens: auto;`.
- CSS `.kg-carrousel`: `display: flex; flex-direction: column; gap: 10px;`, de rest van de veeg-CSS en de `::-webkit-scrollbar`-regel weg; `.kg-carrousel > *` wordt `.kg-carrousel > * { min-width: 0; }` (zonder `flex: 0 0 78%` en `scroll-snap-align`).

- [ ] **Step 4: Run them to verify they pass**

Run: `node --test lib/appvandaag.test.js lib/appschil.test.js lib/appblokken.test.js`
Expected: PASS, 0 fail.

- [ ] **Step 5: Check, run the suite, commit**

Run: `grep -n "scrollLeft\|opCarrousel\|vinger" app/vandaag.js` → geen uitvoer. Run: `npm test 2>&1 | tail -5` → `fail 0`.

```bash
git add app/vandaag.js app/app.css lib/appvandaag.test.js lib/appschil.test.js
git commit -m "De Tempel: Uw beurt als raster, kaarten van Ook vandaag onder elkaar" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Ik-titels en de ledenkiezer als raster; nergens nog vegen

**Files:**
- Modify: `app/ik-tab.js` (titellijst ~92, `teken()` ~167-173, vingerwacht ~191-199)
- Modify: `app/invoer.js` (`lidKaarten` ~69-73 en het commentaar erboven)
- Modify: `app/app.css` (`.ik-titels`/`.ik-titel` ~1715-1722, `.inv-kaarten`/`.inv-lidkaart` ~1325-1331)
- Test: `lib/appiktab.test.js`, `lib/appinvoer.test.js`, `lib/appschil.test.js` (de test "de veegkaarten van een lid beginnen op de rand van de pagina" ~147-152 wordt vervangen)

**Interfaces:**
- Consumes: `.tl-raster` uit Task 2.
- Produces: `lidKaarten(leden, { naam, gekozen, label })` houdt dezelfde handtekening en dezelfde `data-naam`/`data-soort="een"`/`aria-pressed`; alleen de klasse van de buitenste `div` krijgt `tl-raster` erbij. `Invoer.leesWaarden` en `actiescherm.js` veranderen niet.

- [ ] **Step 1: Write the failing tests**

In `lib/appiktab.test.js` (met een stand die titels heeft, zoals de bestaande titeltest):

```js
test('ik: titels als raster van twee, zonder veeg-uitleg en zonder eigen tabstop', () => {
  const h = ikHtml(/* stand met minstens één behaalde en één niet-behaalde titel */);
  assert.match(h, /<ul class="ik-titels tl-raster" aria-label="Titels">/);
  assert.doesNotMatch(h, /veeg/i);
  assert.doesNotMatch(h, /class="ik-titels[^"]*" tabindex/);
});
```

In `lib/appinvoer.test.js`:

```js
test('invoer: lidKaarten is een raster van twee met één keuze', () => {
  const h = Invoer.lidKaarten([{ id: 'UB', naam: 'Bravo', punten: 6 }, { id: 'UC', naam: 'Charlie', punten: 5 }], { naam: 'tegen', gekozen: ['UB'] });
  assert.match(h, /class="inv inv-kaarten tl-raster"/);
  assert.match(h, /data-soort="een"/);
  assert.match(h, /data-lid="UB" aria-pressed="true"/);
});
```

In `lib/appschil.test.js`, in plaats van de oude S3-test:

```js
test('de ledenkaarten en de titels scrollen niet meer opzij', () => {
  for (const sel of ['.inv-kaarten', '.ik-titels', '.inv-lidkaart', '.ik-titel']) {
    const r = regel(sel);
    assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1|flex:\s*0 0/.test(r), `${sel} veegt nog: ${r}`);
  }
});

test('nergens in de app nog een veegrij', () => {
  assert.doesNotMatch(css, /scroll-snap/);
  assert.doesNotMatch(css, /pan-x/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test lib/appiktab.test.js lib/appinvoer.test.js lib/appschil.test.js`
Expected: FAIL op deze vier tests.

- [ ] **Step 3: Implement**

- `app/ik-tab.js`: `<ul class="ik-titels tl-raster" aria-label="Titels">` (geen `tabindex`); `opzij`/`scrollLeft`, `opRij`, `vinger`, `later`, `los` en hun luisteraars weg.
- `app/invoer.js`: buitenste `div` van `lidKaarten` krijgt `class="inv inv-kaarten tl-raster"`; het commentaar zegt "Kaarten met rang en punten, als raster van twee" in plaats van veegkaarten/scroll-snap.
- CSS: `.ik-titels` wordt `.ik-titels { padding: 2px 0 6px; }` (de `::-webkit-scrollbar`- en `:focus-visible`-regels vervallen, de lijst is geen tabstop meer); `.ik-titel` verliest `flex: 0 0 112px` en `scroll-snap-align`. `.inv-kaarten` wordt `.inv-kaarten { padding: 6px 0; }` (alle veeg-CSS en de `::-webkit-scrollbar`-regel weg) en het commentaar "veegkaarten: scroll-snap doet het vegen" wordt "ledenkaarten: raster van twee"; `.inv-lidkaart` verliest `flex` en `scroll-snap-align`; in een halve breedte wordt `.inv-lidkaart .inv-av` 56 px (font-size 22px) en `.inv-lidkaart .inv-naam` 19px, met `max-width: 100%` en ellips zoals `.inv-naam` al heeft.

- [ ] **Step 4: Run them to verify they pass**

Run: `node --test lib/appiktab.test.js lib/appinvoer.test.js lib/appschil.test.js lib/appacties.test.js`
Expected: PASS, 0 fail (`appacties.test.js:108` zoekt alleen `inv-kaarten` en blijft groen).

- [ ] **Step 5: Check that no swipe code is left anywhere**

Run: `grep -n "scrollLeft\|opRij\|opCarrousel\|veeg opzij" app/*.js`
Expected: geen uitvoer.

- [ ] **Step 6: Run the full suite, then commit**

Run: `npm test 2>&1 | tail -5` → `fail 0`.

```bash
git add app/ik-tab.js app/invoer.js app/app.css lib/appiktab.test.js lib/appinvoer.test.js lib/appschil.test.js
git commit -m "De Tempel: titels en ledenkaarten als raster; nergens nog een veegrij" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Na de laatste taak

- [ ] `npm test 2>&1 | tail -5` → `fail 0`.
- [ ] `node scripts/rooktest/app-pariteit.js`, `node scripts/rooktest/app-vangnet.js`, `node scripts/rooktest/app-stand.js` → elk exit 0 en `0 ✖`.
- [ ] In de simulator (toestel 9C387FC3-DFEE-4996-96F0-B3D4649F8ECD) via de lokale proefserver (`scripts/appmodus-proef.js`): Spelen, Vandaag, Ik, Het Rijk en een duel-ledenkiezer tonen rasters zonder horizontale scroll; een dubbele tik op een titel en op de tabbalk zoomt niet in; vegen dat op een tegel begint wisselt van tab; een tik op een tegel opent het scherm. Schermafdrukken als bewijs.
