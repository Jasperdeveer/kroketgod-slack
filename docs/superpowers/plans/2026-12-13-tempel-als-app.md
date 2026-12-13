# De Tempel als echte app (Nachtfrituur): implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De Tempel voelt als een eigen app in de stijl Nachtfrituur (altijd donker). De bot blijft de enige bron: elke knop en keuze uit Slack werkt in de app, ook bij nieuwe functies.

**Architecture:** Twee pure lagen in de browser, ook in Node te testen. De tekstlaag (`app/opmaak.js`, vlag `ctx.sier`) maakt van bot-mrkdwn echte balken, kopjes en taakrijen. De bloklaag (nieuw: `app/tempellaag.js`) herkent vormen in de blokken (Home-groepen, tegels, lijsten, ranglijst, profielkaart, menu's) en geeft al het andere door aan `app/blokken.js`. Een pariteitshulp (`lib/apppariteit.js`) en een rooktest bewaken dat geen knop, keuze of tekst verdwijnt.

**Tech Stack:** Node 20 CommonJS, `node --test`, vanilla JS (UMD-modules zoals `blokken.js`), CSS zonder build, rooktest-harnas (`scripts/rooktest/harnas.js`), headless Chrome via `scripts/schermafdrukken.js`.

**Spec:** `docs/superpowers/specs/2026-12-13-tempel-als-app-design.md` (lees ook "Beslissingen na de bouwerscheck").

## Global Constraints

- Slack verandert niet: geen wijziging in `index.js` en niet in wat de bot naar Slack stuurt.
- De CSP blijft `default-src 'self'`: geen inline `style=`-attributen in HTML-strings. Breedtes gaan via `<progress>` of klassen.
- Alle tekst en attributen gaan door `Opmaak.esc()`. Elke link via `Opmaak.linkUrl`, elk plaatje via `Opmaak.beeldUrl`.
- Tekst van leden wordt nooit door de tekstlaag veranderd (alleen met `ctx.sier === true`).
- Nooit "Dit kan alleen in Slack" voor een bloksoort die `blokken.js` nu wel tekent.
- Tikdoelen minstens 44 pt. Contrast minstens WCAG AA. `prefers-reduced-motion` blijft gerespecteerd.
- Altijd donker: `color-scheme: dark`, één `theme-color` `#0d0905`, geen lichte opstartschermen.
- Bij elke wijziging aan de schil: `VERSIE` in `app/sw.js` omhoog (nu `tempel-schil-5`, wordt `tempel-schil-6`).
- Start nooit `index.js` zelf. Alleen via het rooktest-harnas of `scripts/appmodus-proef.js` (launch-config `appmodus-proef`).
- Geen echte namen, Slack-ID's, tokens of e-mailadressen in tests of fixtures. Seedleden heten UA..UF / Alfa..Foxtrot.
- Kleuren van Nachtfrituur: achtergrond `#0d0905` met gloed `#2a1a08`, goud `#e8b75a` en `#f0c060`, tekst `#f3e6c8`, gedempt `#b89c72`. Letters: `'Tempel'` (DM Serif Display Italic) voor titels, kopjes, namen en grote cijfers; de systeemletter voor de rest.

## Review Focus

1. Een vet woord in HOOFDLETTERS midden in een zin (`Dit is *NU* geldig`) blijft vet. Alleen een hele regel wordt een kopje. Test in Taak 2.
2. Een lid typt in Het Kanaal `` `▓▓░` `` of een regel `*HALLO*`. Dat blijft gewone tekst (geen `sier`). Test in Taak 2.
3. Een knop met `confirm` die een tegel of lijstrij wordt, vraagt nog steeds om bevestiging (`data-bevestig`). Test in Taak 4.
4. De Home ververst terwijl een menuscherm open is. Het scherm tekent zich opnieuw, of houdt zijn oude lijst als het menu weg is. Test (`menuScherm` geeft `null`) in Taak 4, nakijken in de browser in Taak 5.
5. Een lange naam op een tegel of rij, op een smal scherm (320 pt). Tekst breekt af en loopt niet uit de tegel. Fixture met een lange naam in Taak 4, schermafdruk in Taak 8.

---

### Task 1: De Nachtfrituur-basis (altijd donker)

**Files:**
- Modify: `app/app.css` (tokens en alle bestaande onderdelen), `app/index.html` (meta en opstart-links), `lib/appserver.js` (regex `OPSTART`), `scripts/maak-opstartschermen.js`
- Delete: `app/opstart/*-licht.png`
- Test: `lib/appserver.test.js`

**Interfaces:**
- Produces: CSS-variabelen die alle latere taken gebruiken: `--bg`, `--gloed`, `--kaart`, `--kaart-rand`, `--kaart-glans`, `--goud`, `--goud-licht`, `--goud-zacht` (goud op 8 tot 16%), `--tekst`, `--dim`, `--zacht`, `--lijn`, `--knop-hoofd`, `--tint-tekst`, `--rood`, `--groen`, `--balk`, `--schaduw`, `--laag`, plus de bestaande `--sier`, `--systeem`, `--r` en de safe-area-variabelen. De klasse `.kaart` (donkere kaart met goudrand) vervangt `.perkament` als oppervlak; `.perkament` blijft bestaan als alias, zodat oude markup werkt.

- [ ] **Step 1: Pas de test voor de opstartschermen aan.** In `lib/appserver.test.js` (test "cachekoppen", rond regel 237): verwacht per formaat precies één link, met een `media` zonder `prefers-color-scheme`. `assert.equal(links.filter(([, , m]) => /prefers-color-scheme/.test(m)).length, 0)` en `assert.ok(links.every(([, href]) => !href.includes('-licht')))`. In de tabel rond regel 3151 wordt `/app/opstart/1179x2556-licht.png` een 404 met `PRIVE`.
- [ ] **Step 2: Draai de test.** Run: `node --test lib/appserver.test.js`. Expected: FAIL op de opstart-asserties.
- [ ] **Step 3: Maak alles donker.**
  - `scripts/maak-opstartschermen.js` maakt alleen nog `<b>x<h>.png` in Nachtfrituur. Drukt `<link>`-regels af zonder `prefers-color-scheme`.
  - Draai het script. Vervang de 18 regels in `app/index.html` door de 9 nieuwe. Verwijder de `-licht.png`-bestanden.
  - `OPSTART` in `lib/appserver.js` wordt `/^opstart\/\d{3,4}x\d{3,4}\.png$/`.
  - `index.html`: `<meta name="color-scheme" content="dark">`, één `<meta name="theme-color" content="#0d0905">`, en `apple-mobile-web-app-status-bar-style` blijft `black-translucent`.
  - `app/app.css`: één `:root` met de Nachtfrituur-tokens, zonder `@media (prefers-color-scheme)`. Daarna `color-scheme: dark`, en de body met een warme gloed bovenaan via `.tempel` (radiale gradiënt van `--gloed` naar `--bg`).
  - Restyle met de tokens: navbalk, grote titel (goud met zachte gloed), tabbalk (de gekozen tab goud met gloed), `.knop` en `.knop--hoofd` (goudverloop, donkere tekst), `.kaart`/`.perkament`, `.groep` en `.rij` (tab Ik), `.schakel` (aan = goud), vellen, toasts, meldingen, het inlogscherm (`.poort`, met de gloed achter het icoon), `.leeg`, de installatiehulp en de postvak-kaarten.
  - Zichtbaar resultaat: elk scherm ziet eruit als voorbeeld B in `docs/ontwerp/tempel-stijlrichtingen.html`.
- [ ] **Step 4: Draai de tests.** Run: `npm test`. Expected: alles PASS.
- [ ] **Step 5: Kijk het na.** Start launch-config `appmodus-proef`. Maak een draaiboek met `/private/tmp/claude-501/s/746283312416/scratchpad/ontwerp/maak-draaiboek.js` en draai `node scripts/schermafdrukken.js <draaiboek> <uitmap>`. Bekijk het inlogscherm, Ik, het postvak en de tabbalk: donker, goud, leesbaar.
- [ ] **Step 6: Commit.** `git commit -m "De Tempel: Nachtfrituur-basis, altijd donker"` (met de Co-Authored-By-regel). Neem `app/opstart` mee, ook de verwijderde bestanden.

### Task 2: De tekstlaag (bot-tekst als app-tekst)

**Files:**
- Modify: `app/opmaak.js`, `app/blokken.js`, `app/app.css`
- Test: `lib/appopmaak.test.js`, `lib/appblokken.test.js`

**Interfaces:**
- Consumes: de tokens uit Taak 1.
- Produces:
  - `Opmaak.opmaak(text, ctx)` met `ctx.sier === true` zet de tekstlaag aan.
  - Nieuwe export `Opmaak.zinsletters(tekst: string) -> string`. Is de tekst helemaal hoofdletters (minstens twee letters, `t === t.toLocaleUpperCase('nl')`), dan komt hij terug in zinsletters: alles klein, de eerste letter groot, en "ij" aan het begin wordt "IJ". Anders komt hij ongewijzigd terug.
  - Nieuwe exports in `blokken.js`: `blokHtml(b, ctx) -> string` en `actieAttrs(el, blockId, ctx) -> string` (bestaan al intern), voor Taak 4.
  - HTML-vormen, met precies deze klassen:
    - balk: `<progress class="kg-balk" value="V" max="M">V/M</progress>`;
    - kopje: `<span class="kg-kopje" role="heading" aria-level="3">…</span>`;
    - taakrij: `<span class="kg-taak"><span class="kg-taak-tekst"><span class="kg-taak-naam">…</span><small class="kg-taak-sub">n/m …rest</small><progress class="kg-balk kg-balk--mini" value="n" max="m"></progress></span><span class="kg-beloning">+N</span></span>` (geen `kg-beloning` als er geen `+N` is);
    - tussenkopje: `<span class="kg-tussenkop">…</span>`;
    - een citaat met alleen taakrijen: `<blockquote class="kg-citaat kg-citaat--taken">`.

- [ ] **Step 1: Schrijf de falende tests** in `lib/appopmaak.test.js`:
  - `sier: balk wordt progress`:
    - `opmaak('`▓▓▓▓▓▓▓▓░░░░` *19/30* roem', { sier: true })` bevat `<progress class="kg-balk" value="8" max="12">`, en geen `<code>`.
    - Zonder `sier` blijft het `<code>▓▓▓▓▓▓▓▓░░░░</code>`.
    - Code met een ander teken (`` `▓a░` ``) blijft altijd `<code>`.
  - `sier: hele regel in hoofdletters wordt een kopje`:
    - `opmaak('*UW BEURT*\n_Vandaag_', { sier: true })` begint met `<span class="kg-kopje" role="heading" aria-level="3">Uw beurt</span>`.
    - `opmaak('👑 *DE WEEKKAMPIOEN* 👑', { sier: true })` bevat `kg-kopje` met `👑 De weekkampioen 👑`.
    - `opmaak('🌍 *WEEK 4 — DE BELEGERING* 🌍', …)` bevat `Week 4 — de belegering`.
  - `sier: hoofdletters midden in een zin blijven vet` (Review Focus 1): `opmaak('Dit is *NU* geldig', { sier: true })` is `Dit is <strong>NU</strong> geldig`.
  - `sier: taakrij`:
    - `opmaak('> `░░░░░` *0/3* Drijf de Grote Verkilling terug — *+1* _(herkansing)_', { sier: true })` bevat `class="kg-citaat kg-citaat--taken"`, `<span class="kg-taak-naam">Drijf de Grote Verkilling terug</span>`, `0/3`, `<em>(herkansing)</em>`, `<progress class="kg-balk kg-balk--mini" value="0" max="3">` en `<span class="kg-beloning">+1</span>`.
    - Een taakrij zonder `— *+N*` heeft geen `kg-beloning`.
    - De naam gaat door de gewone opmaak: `<script>` in de naam wordt `&lt;script&gt;`.
  - `sier: tussenkopje`:
    - `opmaak('_Vandaag_\n> `░` *0/1* Eer een medelid — *+1*', { sier: true })` begint met `<span class="kg-tussenkop">Vandaag</span>`.
    - `opmaak('_De Belegering: de dreiging staat aan de poort_\n> x', { sier: true })` (meer dan vier woorden) blijft `<em>`.
  - `zonder sier verandert er niets` (Review Focus 2): voor alle invoer hierboven is `opmaak(x, {})` gelijk aan de uitvoer van vóór deze taak. Leg de verwachte strings letterlijk vast.
  - `zinsletters`:
    - `zinsletters('UW OPDRACHTEN') === 'Uw opdrachten'`
    - `zinsletters('IJZEREN WET') === 'IJzeren wet'`
    - `zinsletters('Ranglijst') === 'Ranglijst'`
    - `zinsletters('A') === 'A'`
  - In `lib/appblokken.test.js`: `blokken geeft sier door`. `blokkenNaarHtml([{ type: 'section', text: mrk('*VANDAAG*\nx') }], ctx)` bevat `kg-kopje`. Een `header` met `VANDAAG` en een `container` met titel `UW OPDRACHTEN` tonen `Vandaag` en `Uw opdrachten`. Met `ctx.sier === false` komt er geen `kg-kopje`.
- [ ] **Step 2: Draai de tests.** Run: `node --test lib/appopmaak.test.js lib/appblokken.test.js`. Expected: FAIL op de nieuwe tests.
- [ ] **Step 3: Bouw de tekstlaag in `app/opmaak.js`.**
  - Stuurtekens `\u0003` tot `\u0006` gaan net als `\u0001`/`\u0002` uit de invoer. Gebruik ze als interne markers voor taakrij en tussenkopje: herken op de ruwe regels, en laat de tekstdelen door de gewone opmaak gaan.
  - Een balk zijn alleen `[▓░█▒]{3,40}` in één inline code. Gevuld telt `▓` en `█`.
  - Een pictogram rond een kopje is `\p{Extended_Pictographic}`, `️`, `‍` of een placeholder `\u0001N\u0002`.
  - De taakrij-regex op een regel na `> `: `` `[balk]` *n/m* naam[ — *+N*][rest] ``.
  - `blokken.js`: `tekstHtml` geeft `{ ...ctx, sier: ctx.sier !== false }` aan de opmaak. `header` en de titel van een `container` gaan door `zinsletters` als `sier` aan staat. Exporteer `blokHtml` en `actieAttrs`.
  - CSS in `app/app.css`: `.kg-balk` (8 px hoog, rond, goudverloop met gloed via `::-webkit-progress-value` en `::-moz-progress-bar`, spoor `--goud-zacht`, `appearance: none`); `.kg-balk--mini` (4 px); `.kg-kopje` (block, sierletter 21 px, goud, gouden lijn erachter via `::after`); `.kg-taak` (flex, rij met scheidingslijn); `.kg-beloning` (goudlabel); `.kg-tussenkop` (klein, hoofdletters, letterspatiëring, gedempt); `.kg-citaat` (geen mosterdstreep, alleen inspringen en `--dim`); `.kg-citaat--taken` (geen inspringing).
- [ ] **Step 4: Draai de tests.** Run: `npm test`. Expected: PASS. Bestaande tests die op de oude uitvoer leunden, passen alleen aan waar `sier` nu terecht aan staat.
- [ ] **Step 5: Commit.** `git commit -m "De Tempel: tekstlaag voor bot-tekst (balken, kopjes, taken)"`.

### Task 3: De pariteitshulp

**Files:**
- Create: `lib/apppariteit.js`
- Test: `lib/apppariteit.test.js`

**Interfaces:**
- Produces (CommonJS, alleen voor Node):
  - `bedieningVanBlokken(blocks: object[]) -> string[]`. Sleutels:
    - `knop:<action_id>:<value of ''>` voor elke knop met `action_id`;
    - `link:<url>` voor een knop met alleen `url`;
    - `keuze:<action_id>:<value>` voor elke optie van `static_select`, `multi_static_select`, `overflow`, `radio_buttons` en `checkboxes` (ook in `option_groups`);
    - `lid:<action_id>` voor `users_select`;
    - `veld:<block_id>.<action_id>` voor het element van een `input`-blok.
    - Zoek overal: `section.accessory`, `actions.elements`, `card.actions`, `carousel.elements`, `container.child_blocks` en `input.element`.
  - `bedieningVanHtml(html: string) -> string[]`. Dezelfde sleutels, uit de uitvoer van de app:
    - `data-actie` (HTML-ontsnapt JSON) met `type: button` geeft `knop:`;
    - een `<select data-actie…>` met zijn `<option value>` (niet de lege plaatshouder) geeft `keuze:`;
    - een element met `data-actie` en `data-keuze='{"selected_option":{"value":"x"}}'` geeft `keuze:`;
    - een `<fieldset data-actie>` met inputs geeft `keuze:`;
    - `name="b.a"` geeft `veld:`;
    - `<a class="kg-knop" href>` geeft `link:`.
  - `woordenVanBlokken(blocks, ctx) -> Map<string, string>`: elk woord (minstens 2 tekens, na normaliseren) met de brontekst erbij.
  - `woordenVanHtml(html: string) -> Set<string>`: woorden uit de tekst zonder tags, met de waarden van `aria-label` erbij.
  - Normaliseren gebeurt aan beide kanten:
    - kleine letters (`nl`);
    - Slack-links `<url|label>` worden het label, `<@ID>` wordt de naam uit `ctx.namen`;
    - `:shortcode:` gaat weg, net als pictogrammen, balktekens, `*_~` en backticks, `>` aan het begin van een regel en de leestekens `—·()[],.:;!?"'`;
    - HTML-entiteiten terug naar tekens;
    - splitsen op witruimte.
  - `vergelijk(blocks, htmls: string[], ctx) -> { bedieningOntbreekt: string[], tekstOntbreekt: string[] }`. `tekstOntbreekt` bevat regels in de vorm `"woord" (uit: brontekst)`.

- [ ] **Step 1: Schrijf de falende tests** in `lib/apppariteit.test.js`:
  - `bediening uit blokken`: een fixture met elk soort element hierboven, ook een `container` met een `carousel` en een `static_select` met `option_groups`, geeft precies de verwachte sleutels (`assert.deepEqual` op de gesorteerde lijst).
  - `bediening uit html`: `bedieningVanHtml(blokkenNaarHtml(fixture, ctx))` is gelijk aan `bedieningVanBlokken(fixture)`. Dit is de nulmeting: de huidige weergave verliest niets.
  - `data-keuze telt als keuze`: `bedieningVanHtml('<button data-actie="{&quot;action_id&quot;:&quot;m&quot;,&quot;type&quot;:&quot;static_select&quot;}" data-keuze="{&quot;selected_option&quot;:{&quot;value&quot;:&quot;x&quot;}}">')` is `['keuze:m:x']`.
  - `vergelijk vindt wat ontbreekt`: met de html zonder één knop staat die sleutel in `bedieningOntbreekt`. Met de html zonder een zin staan de woorden ervan in `tekstOntbreekt`.
  - `vergelijk is blind voor de tekstlaag`: `*UW BEURT*` tegen `Uw beurt`, en `` `▓▓░` *0/3* `` tegen `<progress …>0/3`, geven geen ontbrekende woorden.
- [ ] **Step 2: Draai de test.** Run: `node --test lib/apppariteit.test.js`. Expected: FAIL (module bestaat niet).
- [ ] **Step 3: Implementeer `lib/apppariteit.js`.** De HTML lees je met regexen. Het is onze eigen uitvoer, dus geen nieuwe afhankelijkheid.
- [ ] **Step 4: Draai de tests.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "De Tempel: pariteitshulp (geen knop of tekst kwijt)"`.

### Task 4: De bloklaag `app/tempellaag.js`

**Files:**
- Create: `app/tempellaag.js` (UMD zoals `blokken.js`: `window.Tempellaag` in de browser, `module.exports` in Node; in Node laadt hij `./opmaak.js` en `./blokken.js`)
- Modify: `app/app.css` (klassen `tl-*`)
- Test: `lib/apptempellaag.test.js`

**Interfaces:**
- Consumes: `Opmaak.opmaak`, `Opmaak.zinsletters`, `Opmaak.esc`, `Opmaak.emojiHtml`, `Blokken.blokHtml`, `Blokken.actieAttrs` (Taak 2); `apppariteit.vergelijk` (Taak 3, alleen in de test).
- Produces:
  - `tempelNaarHtml(blocks: object[], ctx: object) -> string`. `ctx` is de ctx van `blokken.js`, plus `home: boolean`. Alleen de Home zet `home: true`. Dat zet de profielkaart en de duwrijen aan.
  - `menuScherm(blocks: object[], sleutel: string, ctx: object) -> { titel: string, html: string } | null`. Bestaat het menu niet meer, dan `null`.
  - Een duwrij op de Home: `<button type="button" class="tl-menurij" data-menu="SLEUTEL">` met `<span class="tl-icoon">`, `<span class="tl-menurij-naam">` en een chevron-svg. Er zijn twee soorten sleutel:
    - `groep:<titel in kleine letters>` voor een `container` met `is_collapsible` en `default_collapsed`;
    - `keuze:<block_id>.<action_id>` voor elke `static_select` in een `actions`-blok.
  - Een lijstrij: `<button type="button" class="tl-rij" …actieAttrs… aria-label="<tekst> — <knoptekst>">`, met daarin icoon, tekst en chevron. Een rij voor een optie uit een uitklapmenu heeft dezelfde `actieAttrs` als het uitklapmenu, plus `data-keuze` met de HTML-ontsnapte JSON `{"selected_option":{"value":"…"}}`. Een `initial_option` krijgt `tl-rij--gekozen` en `aria-current="true"`.

**Herkenningsregels.** Eerste regel die past, wint. Anders gaat het blok naar `Blokken.blokHtml(b, { ...ctx, sier: true })`.

1. **Profielkaart** (alleen bij `home`). Een `header` met `block_id` die begint met `top_kop_` neemt de directe opvolgers met `top_wie_` en `top_voortgang_` mee in `<section class="tl-profiel kaart">`. Daarin:
   - de paneerbal (`.paneerbal paneerbal--groot`), met de eerste letter van de naam zonder emoji;
   - de naam (header-tekst zonder voorloop-emoji);
   - de wie-regel: splitsen op ` · `. Deel 1 wordt de rang. Elk volgend deel met een cijfer wordt een `.tl-cijfer` met `<b>` voor het getal (`0`, `19`, `#1`) en `<span>` voor de rest (`kroketpunten`, `roem`, `van 6`). Komt dit niet uit (minder dan twee cijferdelen), dan gaat de hele regel met de opmaak in de kaart;
   - de voortgang: `` `balk` *n/m* rest `` wordt een `kg-balk` met daaronder `.tl-balk-uitleg`. Links staat `n/m` plus de tekst voor ` — `, rechts de tekst erna. Anders gaat hij met de opmaak in de kaart.
2. **Groepkaart** (Home). Opeenvolgende blokken met dezelfde groep in `top_<groep>_<n>` (behalve `kop`, `wie` en `voortgang`) worden één `<section class="tl-groep">`.
   - Begint het eerste blok met een kopregel (`*HOOFDLETTERS*` als hele eerste regel), dan komt die als `<h3 class="tl-kop">` (zinsletters) boven een `<div class="kaart tl-kaart">`. De rest van het blok en de volgende blokken gaan in die kaart, elk weer door deze regels (dus ook tegels).
   - `divider`-blokken binnen of tussen groepen vallen weg.
3. **Container zonder duw.** Een container die niet ingeklapt start, of elke container buiten de Home, wordt `<h3 class="tl-kop">` plus een kaart met de kinderen. Ingeklapt buiten de Home: `<details class="tl-uitklap kaart">` met een `<summary>` als rij met chevron.
4. **Duwrij** (alleen bij `home`). Een container die ingeklapt start, wordt een `tl-menurij`. Het icoon komt van de voorloop-emoji van de titel, anders van het eerste kind, anders een goudpunt (`.tl-punt`). Een `actions`-blok met alleen `static_select`'s wordt één `tl-menurij` per select. De naam is de placeholder.
5. **Lijst.** Opeenvolgende `section`-blokken met alleen tekst plus een `button`-accessory (met `action_id`) worden samen één `<div class="tl-lijst kaart">` met `tl-rij`'s.
6. **Tegels.** Een `carousel` waarvan elke `card` precies één knop met `action_id` heeft, en een body zonder `<` (geen link of mention), wordt `<div class="tl-tegels">` met per kaart een `<button class="tl-tegel …actieAttrs…">`. Daarin:
   - `.tl-tegel-icoon` (voorloop-emoji van de titel);
   - `.tl-tegel-naam` (de titel zonder emoji);
   - `.tl-tegel-tekst` (de body, met de opmaak);
   - `.tl-tegel-knop`, alleen als de knoptekst zonder emoji anders is dan de titel zonder emoji.
   - Een knop met stijl `primary` wordt de tegel `tl-tegel--hoofd`. `confirm` wordt `data-bevestig`, zoals in `blokken.js`.
   - Een `actions`-blok met minstens vier knoppen (alleen knoppen met `action_id`) wordt hetzelfde raster: naam = knoptekst, zonder tekst.
   - Andere kaarten in een carrousel: de bestaande weergave.
7. **Voet** (alleen bij `home`). Een `actions`-blok met precies één knop (`home_verversen`) en de `context`-blokken daarna worden samen `<footer class="tl-voet">`: een kleine tekstknop en kleine gedempte tekst, gecentreerd.
8. **Ranglijst.** Een `table` waarvan de eerste rij begint met `#` en minstens drie kolommen heeft, wordt `<ol class="tl-ranglijst kaart">`. Elke rij heeft `.tl-plek`, `.tl-naam` en `.tl-waarde`. Een rij met `(u)` in de naam krijgt `tl-ranglijst-ik`.

`menuScherm(blocks, sleutel, ctx)`:
- Voor `groep:`: zoek de container met die titel, ook in de Home 2.0-blokken. Geef `{ titel: <titel>, html: tempelNaarHtml(child_blocks, { ...ctx, home: false }) }`.
- Voor `keuze:`: zoek het `actions`-blok en de select. Geef `{ titel: <placeholder zonder emoji>, html: <div class="tl-lijst kaart"> }` met een rij per optie. Een optiegroep krijgt een `.kg-tussenkop` met het label.
- Niets gevonden: `null`.

- [ ] **Step 1: Schrijf de falende tests** in `lib/apptempellaag.test.js`. Bouw de fixtures na uit wat de proef echt stuurt (namen Alfa..Foxtrot):
  - `profielkaart`: een klassieke kop (`top_kop_0` header `⚜️ Alfa`, `top_wie_1` section `🥩 Paneerknecht · *0* kroketpunten · 19 roem · #1 van 6`, `top_voortgang_2` context `` `▓▓▓▓▓▓▓▓░░░░` *19/30* roem — nog 11 tot Frituurridder ``) met `home: true` geeft:
    - één `tl-profiel`;
    - `<b>0</b>`, `<b>19</b>` en `<b>#1</b>`;
    - `value="8" max="12"` (de balk telt de tekens);
    - `nog 11 tot Frituurridder` en `19/30`.
    - Zonder `home` geen `tl-profiel`.
  - `profielkaart valt netjes terug`: een `top_wie_1` met de tekst `Verbannen` geeft nog steeds één `tl-profiel`, met `Verbannen` erin en zonder `tl-cijfer`.
  - `groepkaart`: `top_beurt_5` divider, `top_beurt_6` section `*UW BEURT*\n_Vandaag_\n> …`, `top_beurt_8` actions met 12 knoppen geven:
    - `<h3 class="tl-kop">Uw beurt</h3>`;
    - één `tl-kaart`, met daarin `tl-tegels`;
    - geen `kg-scheiding`.
  - `tegels uit een carrousel`: twee kaarten (`Raadpleeg` primary en `⚔️ Duelleren` met body `Nog 1 duel vandaag`) geven `tl-tegel--hoofd`, `<span class="tl-tegel-icoon">⚔️</span>`, `Nog 1 duel vandaag` en geen `tl-tegel-knop`. Een kaart met titel `Het Vetbad` en knop `Breng een offer` geeft `tl-tegel-knop` met `Breng een offer`.
  - `tegel houdt confirm` (Review Focus 3): een knop met `confirm.text` `Zeker?` in een rij van vier geeft `data-bevestig="Zeker?"` op de tegel.
  - `lange naam` (Review Focus 5): een tegel `🤝 Broeder Bitterbalbewaarder van de Achterste Frituur` staat er heel in.
  - `drie knoppen blijven knoppen`: een `actions` met 3 knoppen geeft `kg-knop`, geen `tl-tegel`.
  - `duwrij en menuScherm (Home 2.0)`: de container `Spellen` (ingeklapt, zes sections met knop `Open`) geeft met `home: true` één `tl-menurij data-menu="groep:spellen"` met icoon `🎰`.
    - `menuScherm(blocks, 'groep:spellen', ctx)` geeft de titel `Spellen` en zes `tl-rij`, met `aria-label="🎰 Casino — Open"` (de emoji mag in de aria-label) en de `actieAttrs` van `naslag_casino`.
    - `menuScherm(blocks, 'groep:bestaat-niet', ctx)` is `null` (Review Focus 4).
  - `duwrij en menuScherm (klassiek)`: een `actions`-blok `home_menus` met twee `static_select`'s (een met `option_groups`, een met `initial_option`) geeft twee `tl-menurij`'s. `menuScherm(…, 'keuze:home_menus.<action_id>', ctx)` geeft:
    - per optie een rij met `data-keuze`;
    - `kg-tussenkop` voor de groepen;
    - `tl-rij--gekozen` voor de begin-optie.
  - `ranglijst`: de tabel `#`/`Lid`/`Punten` met `Alfa (u)` geeft `tl-ranglijst`, zes `<li>` en één `tl-ranglijst-ik`.
  - `onbekend blok gaat door blokken.js`: een `input`-blok en een `image` geven precies `Blokken.blokHtml` met `sier: true`.
  - `pariteit op de fixtures`: voor elke fixture is `vergelijk(blocks, [html, ...alle menuScherm-html's voor elke data-menu in html], ctx)` leeg in beide lijsten.
  - `veiligheid`: `<script>` in een titel, een rang, een tegel en een tabelcel wordt overal ontsnapt. De uitvoer bevat geen `style=` (CSP).
- [ ] **Step 2: Draai de test.** Run: `node --test lib/apptempellaag.test.js`. Expected: FAIL (module bestaat niet).
- [ ] **Step 3: Implementeer `app/tempellaag.js`** volgens de regels hierboven. Voeg de CSS toe in `app/app.css`:
  - `.tl-profiel`: paneerbal met gouden ring en gloed, naam in de sierletter, drie cijfertegels (`.tl-cijfer`), balk met uitleg.
  - `.tl-groep`, `.tl-kop` (sierletter, goud, lijn erachter), `.tl-kaart`.
  - `.tl-tegels`: raster `repeat(auto-fill, minmax(104px, 1fr))`, gap 10 px. `.tl-tegel`: min-hoogte 82 px, donker met goudrand, `overflow-wrap: anywhere`. `.tl-tegel--hoofd`: goudverloop met gloed. Icoon 26 px.
  - `.tl-menurij` en `.tl-rij`: min-hoogte 52 en 48 px, icoon 22 px, chevron rechts, scheidingslijn tussen rijen in `.tl-lijst`. `.tl-rij--gekozen`: een gouden vinkje.
  - `.tl-ranglijst`: plek goud in de sierletter, eigen rij oplichtend.
  - `.tl-uitklap`: chevron draait bij `[open]`.
- [ ] **Step 4: Draai de tests.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "De Tempel: bloklaag met profielkaart, tegels, menu's en ranglijst"`.

### Task 5: Inbouwen in de app

**Files:**
- Modify: `app/index.html` (script `tempellaag.js`, na `blokken.js`), `app/sw.js` (`SCHIL` plus `tempellaag.js`, `VERSIE` `tempel-schil-6`), `lib/appserver.js` (`tempellaag.js` in de lijst met statische bestanden, als `[JS, SCHIL]`), `app/app.js`, `app/kanaal.js`
- Test: `lib/appsw.test.js`, `lib/appserver.test.js`

**Interfaces:**
- Consumes: `Tempellaag.tempelNaarHtml`, `Tempellaag.menuScherm` (Taak 4); `N.duw`, `N.huidigeTab` (`app/navigatie.js`).
- Produces: in `app.js` de variabele `laatsteHomeBlokken` (de blokken van de laatst getekende Home).

- [ ] **Step 1: Schrijf de falende tests.**
  - In `lib/appsw.test.js`: `SCHIL` bevat `tempellaag.js`, en `index.html` laadt `<script src="tempellaag.js" defer>` na `blokken.js`.
  - In `lib/appserver.test.js`, in de test "cachekoppen": `/app/tempellaag.js` geeft 200 met `SCHIL_CACHE`.
- [ ] **Step 2: Draai de tests.** Run: `node --test lib/appsw.test.js lib/appserver.test.js`. Expected: FAIL.
- [ ] **Step 3: Bouw het in.**
  - `app.js`, `teken(el, blocks, schermId)`: gebruikt `window.Tempellaag.tempelNaarHtml(blocks, { ...ctx, schermId, home: el.id === 'home' })`. Bij `el.id === 'home'` bewaart hij `laatsteHomeBlokken = blocks` en ververst hij elk open menuscherm. `duwMenu` bewaart elk geduwd menuscherm in een `Set` `menuSchermen` (schermen die niet meer `isConnected` zijn, gaan eruit). Geeft `menuScherm` voor de sleutel van zo'n scherm iets terug, vervang dan de inhoud van zijn `.rol` en zijn `.navbalk-titel`. Geeft hij `null`, laat het scherm dan staan.
  - `postvak` (regel ~550) en `meld` gaan ook door `teken`/`Tempellaag`, met `home: false`. Het bewaarde-Home-pad (`toonBewaardeHome`) gaat al via `pasToe`/`teken`.
  - Klik-handler (regel ~809):
    - Een `button` met `data-menu` roept `duwMenu(t.dataset.menu)` aan. Die doet `menuScherm(laatsteHomeBlokken, sleutel, { ...ctx, schermId: 'home', home: false })`. Bij `null` komt de toast `Dat menu is er niet meer.`. Anders `const s = N.duw({ titel, inhoud: <div class="inhoud">html</div> })`, `s._menu = sleutel` en `menuSchermen.add(s)`.
    - Een `button` met `data-actie` en `data-keuze` stuurt `actie(t, JSON.parse(t.dataset.keuze))`. Bevestigen met `data-bevestig` werkt zoals bij knoppen.
    - De bestaande voorwaarde `t.dataset.scherm || t.closest('[data-bron]')` blijft gelden: rijen in een menuscherm hebben `data-scherm="home"`.
  - `kanaal.js`, `inhoud(m, wortel)`:
    - De tekst van een bericht van de Kroket God (`spreker(m).soort === 'god'`) gaat door `O.opmaak(m.text, { ...c, sier: true })`. Leden zonder `sier`.
    - De blokken van elk bericht gaan door `window.Tempellaag.tempelNaarHtml(overig, { ...c, schermId: '', home: false })`.
- [ ] **Step 4: Draai de tests.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Kijk het na in de browser.**
  - Start `appmodus-proef`. Open in het browserpaneel `http://127.0.0.1:3099/?lid=UA`. Ga dan naar `127.0.0.1:3002/app/`. Acties lukken alleen op `localhost` (Origin-controle). Op `127.0.0.1` kijk je alleen.
  - Controleer met `read_page`:
    - de Home heeft `tl-profiel`, `tl-tegels` en `tl-menurij`;
    - een tik op een menurij duwt een scherm in met `tl-rij`'s;
    - terug werkt.
  - Een actie (een rij die een venster opent) test je headless op `localhost` met `scripts/schermafdrukken.js`, stap `{ "klik": ".tl-menurij" }` gevolgd door `{ "klik": ".tl-rij" }`. De schermafdruk toont het vel.
  - Draai de proef ook met `homeVersie` op `iedereen` (POST naar `http://127.0.0.1:3001/api/instellingen` met `Authorization: Bearer nep`). Zo zie je Home 2.0.
- [ ] **Step 6: Commit.** `git commit -m "De Tempel: de bloklaag in de Home, vensters, postvak en Het Kanaal"`.

### Task 6: Rooktest pariteit op de echte Homes

**Files:**
- Create: `scripts/rooktest/app-pariteit.js`

**Interfaces:**
- Consumes: `harnas`; `h.index.bouwAppHomeBlocks(userId)` en `h.index.bouwAppHome2Blocks(userId)`; `Tempellaag.tempelNaarHtml` en `Tempellaag.menuScherm`; `apppariteit.vergelijk`.

- [ ] **Step 1: Schrijf de rooktest.**
  - Neem de opbouw `schoon()` en `vol()` over uit `scripts/rooktest/home2.js`. Doe dat door de vorm te kopiëren, niet door dat bestand te importeren.
  - Voor elk van de vier gevallen (klassiek of 2.0, schoon of vol), voor lid `UA`:
    - `html = tempelNaarHtml(blocks, { namen, home: true, schermId: 'home' })`;
    - `menus = [...html.matchAll(/data-menu="([^"]+)"/g)].map(…)`;
    - `extra = menus.map((s) => menuScherm(blocks, s, ctx).html)`;
    - `const v = vergelijk(blocks, [html, ...extra], ctx)`;
    - `h.ok(!v.bedieningOntbreekt.length, …)` en `h.ok(!v.tekstOntbreekt.length, …)`, met de ontbrekende sleutels en woorden in de melding.
  - Controleer ook dat elke `menuScherm` niet `null` is.
- [ ] **Step 2: Draai hem.** Run: `node scripts/rooktest/app-pariteit.js`. Expected: alle `ok`, exit 0. Faalt er iets, dan herstel je het in `app/tempellaag.js` of `app/opmaak.js`, nooit door de test af te zwakken.
- [ ] **Step 3: Draai de bestaande Home-rooktests.** Run: `node scripts/rooktest/home2.js` en `node scripts/rooktest/home-indeling.js`. Expected: exit 0 (Slack is niet veranderd).
- [ ] **Step 4: Commit.** `git commit -m "Rooktest: elke knop en tekst van de Home ook in de app"`.

### Task 7: Het Kanaal als chat

**Files:**
- Modify: `app/kanaal.js` (klasse van het lijf van de Kroket God), `app/app.css` (blok "Het Kanaal")

**Interfaces:**
- Consumes: de bestaande klassen `bericht--eigen`, `bericht--god`, `bericht--vervolg`, `bericht--noemt-mij`, `bericht--prive`, `bericht-lijf` en `reacties` (`app/kanaal.js`).

- [ ] **Step 1: Pas `kanaal.js` aan.** Het lijf van een bericht van de Kroket God krijgt `bericht-lijf decreet` in plaats van `bericht-lijf perkament`. Verder verandert er geen markup.
- [ ] **Step 2: Schrijf de CSS.**
  - Leden: het lijf is een ballon (`--kaart`, radius 18 px, hoek linksboven 6 px bij het eerste bericht van een reeks).
  - `bericht--eigen`: geen avatar en geen naam. De ballon staat rechts in goudbruin (`color-mix` van goud 22% in `--kaart`), met de hoek rechtsboven 6 px. Reacties en de draadknop staan rechts uitgelijnd.
  - `bericht--god`: decreetkaart over de volle breedte. Goudrand, het icoon en de naam in de sierletter boven de kaart, en de tekstlaag binnenin.
  - `bericht--noemt-mij`: een gouden gloed rond de ballon in plaats van de mosterdstreep.
  - Datumstreep: een pilletje in het midden (`.dagstreep span`).
  - Het invoerveld: een glazen balk, de verstuurknop goud.
  - Reacties: donkere pillen, eigen reactie met goudrand.
  - Het lang-indrukken-menu, de emoji-kiezer en de draad (vel) in de Nachtfrituur-stijl.
- [ ] **Step 3: Draai de tests.** Run: `npm test`. Expected: PASS.
- [ ] **Step 4: Kijk het na.** Maak schermafdrukken van Het Kanaal met de proef. Kijk naar ballonnen links en rechts, een decreetkaart en de datumstreep.
- [ ] **Step 5: Commit.** `git commit -m "De Tempel: Het Kanaal als chat"`.

### Task 8: Nakijken, bijschaven en afronden

**Files:**
- Modify: wat de schermafdrukken nodig maken (vooral `app/app.css`), `docs/zonder-slack-eigenaar.md` (een regel over de nieuwe uitstraling en de pariteitstest)

- [ ] **Step 1: Maak schermafdrukken.** Zelfde draaiboek als de nulmeting in `/private/tmp/claude-501/s/746283312416/scratchpad/ontwerp/voor`. Uitmap `na`, iPhone, donker. Maak ze zowel met klassieke Home als met Home 2.0. Neem ook een draaiboek met breedte 320 (Review Focus 5) en een geopend menu en venster.
- [ ] **Step 2: Vergelijk voor en na.** Herstel wat lelijk, onleesbaar of kapot is. Controleer:
  - contrast (goud op donker, gedempte tekst);
  - tikdoelen;
  - niets wat uit beeld loopt;
  - de tabbalk boven de thuisbalk.
- [ ] **Step 3: Draai alle tests.** Run: `npm test`. Daarna `node scripts/rooktest/app-pariteit.js`, `node scripts/rooktest/home2.js` en `node scripts/rooktest/kinderziektes.js`. Expected: alles groen.
- [ ] **Step 4: Werk de eigenaarsuitleg bij.** In `docs/zonder-slack-eigenaar.md`: dat de app de blokken van de bot zelf vormgeeft, en dat `node scripts/rooktest/app-pariteit.js` na een nieuwe functie laat zien of er in de app iets ontbreekt.
- [ ] **Step 5: Commit.** `git commit -m "De Tempel: nagekeken en bijgeschaafd"`. Pushen en deployen alleen na Jaspers ja. Deployen doet Jasper zelf, met de 8000-regel.
