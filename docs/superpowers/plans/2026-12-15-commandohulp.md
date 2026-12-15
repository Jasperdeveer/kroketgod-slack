# Commandohulp in Het Kanaal — implementatieplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een `/`-knop en een voorspellende, stap-voor-stap commandolijst in het invoerveld van Het Kanaal en van een draad.

**Architecture:**
- De server stuurt in de stand een nieuw veld `commandoregels` mee: alle sjablonen, met dezelfde bronnen en filters als
  `commandos`, maar niet samengevoegd per eerste woord.
- Een pure UMD-module `app/commandohulp.js` rekent uit wat er op de plek van de cursor past.
- `app/kanaal-invoer.js` tekent de lijst in het bestaande `.noemlijst`-element en zet de keuze neer.

**Tech Stack:** Node (CommonJS, `node --test`), vanilla JS UMD in `app/`, de rooktest-harnas.

**Spec:** `docs/superpowers/specs/2026-12-15-commandohulp-design.md`

## Global Constraints

- CSP `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`: geen inline script,
  geen `style=`. In `kanaal-invoer.js` geen innerHTML: DOM met `textContent`.
- Een nieuw schilbestand gaat in SCHIL (`app/sw.js`), in STATISCH (`lib/appserver.js`) en als `<script … defer>` in
  `app/index.html`, vóór `kanaal-invoer.js`. VERSIE gaat naar `tempel-schil-18`.
- localStorage-sleutel `kg_cmd_recent` komt in VAN_HET_LID (`app/app.js`).
- `commandoregels` laat nooit een beheerregel zien aan een niet-beheerder, en nooit een regel met de fortuincode.
- Nooit vanzelf versturen. Enter verstuurt zoals nu, tenzij er met de pijltjes een suggestie actief is.
- Alleen seedleden UA..UF in tests. Geen echte namen of ID's.
- Commits: `De Tempel: …` of `Kroketgod: …`, met `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, per pad.

## Review Focus

1. **Tik op een suggestie op de iPhone.** Het toetsenbord blijft open en de cursor staat achter de ingevoegde tekst.
   Daarvoor krijgen de lijst en de `/`-knop `mousedown` → `preventDefault`, en elke keuze roept `ta.focus()` aan. Een
   bronstest in Taak 3 legt dit vast.
2. **Vrije tekst.** `/kroketgod wat vind jij van frikandellen` mag nooit een lijst openhouden of Enter kapen
   (Taak 2-test "vrije vraag").
3. **Namen.** Namen met spaties, hoofdletters en accenten ("De Grote Bal", "Zoë") en een `@` vooraan worden gevonden
   en goed ingevuld (Taak 2-tests).
4. **Geheimen.** Geen beheer- of fortuinregel voor een gewoon lid (Taak 1: unit, stand en rooktest app-stand).
5. **Halverwege bewerken.** Staat de cursor midden in de tekst, dan wordt alleen het woord onder de cursor vervangen
   en blijft de rest staan (Taak 2-test "kies midden in de tekst").

---

### Task 1: `commandoregels` op de server

**Files:**
- Create: `lib/commandoregels.js`, `lib/commandoregels.test.js`
- Modify: `lib/appstand.js`, `lib/appstand.test.js`, `index.js` (appStand), `scripts/rooktest/app-stand.js`

**Interfaces:**
- Produces: `normaliseerGebruik(gebruik: string) → string` en
  `bouwCommandoRegels({ register, help, fortuinCode }) → Array<{ gebruik: string, uitleg: string, admin: boolean }>`.
  - `register`: de uitvoer van `commandoRegister()`. `help`: `[{ cmd, uitleg }]`.
  - In de stand: `stand.commandoregels: Array<{ gebruik, uitleg }>`.

- [ ] **Stap 1: falende unit-tests** in `lib/commandoregels.test.js`:
  - `normaliseerGebruik('/kroketgod duel @lid') === 'duel [naam]'`
  - `normaliseerGebruik('/kroketgod klacht <tekst>') === 'klacht [tekst]'`
  - `normaliseerGebruik('  eer  [namen] voor [reden] ') === 'eer [namen] voor [reden]'`
  - `bouwCommandoRegels`:
    - houdt de registervolgorde aan, zonder categorieën;
    - laat een help-regel vallen als het eerste woord al in het register staat (`klacht <tekst>` naast
      `klacht [naam] [beschrijving]`);
    - laat dubbele regels na normaliseren vallen (`duel @lid` + `duel [naam]` → één);
    - laat `[tekst]` als eerste woord vallen (`/kroketgod [tekst]`);
    - laat een regel met de fortuincode in het sjabloon of de uitleg vallen (hoofdletterongevoelig);
    - geeft `admin: true` volgens `isAdminCommando`;
    - laat een lege `fortuinCode` niets wegfilteren.
- [ ] **Stap 2:** `node --test lib/commandoregels.test.js` → FAIL (module ontbreekt).
- [ ] **Stap 3:** `lib/commandoregels.js` maken (gebruikt `isAdminCommando` uit `./commandoregister.js`).
- [ ] **Stap 4:** dezelfde test → PASS.
- [ ] **Stap 5: falende stand-test** in `lib/appstand.test.js`:
  - `commandoregels` staat in TOEGESTAAN;
  - een gewoon lid krijgt geen regel met `admin: true`, de beheerder wel;
  - alleen de velden `gebruik` en `uitleg` gaan mee (geen `admin`);
  - een niet-array wordt `[]`.

  Run → FAIL.
- [ ] **Stap 6:** in `lib/appstand.js`:
  - `'commandoregels'` toevoegen aan TOEGESTAAN;
  - in bouwStand toevoegen: `commandoregels: lijst(bron.commandoregels).filter((c) => beheerder || !c.admin).map((c) => ({ gebruik: String(c.gebruik), uitleg: String(c.uitleg || '') }))`.

  Run → PASS.
- [ ] **Stap 7:** in `index.js` appStand, naast `commandos`:
  `commandoregels: bouwCommandoRegels({ register: geheimeCommandos(userId), help: alleCommandos().map((c) => ({ cmd: c.gebruik, uitleg: c.verwacht })), fortuinCode: FORTUIN_CODE })`.

  Voeg de require toe bovenaan, bij de andere app-requires.
- [ ] **Stap 8: rooktest `scripts/rooktest/app-stand.js` uitbreiden**, vóór de bestaande fortuinblokken:
  - UA heeft `troon uitdagen`, `alliantie verbreek` en `fluister anoniem [naam] [tekst]`;
  - UA heeft geen enkele beheerregel uit `geheimeCommandos('UA')`, en de eigenaar wel;
  - bij het fortuinblok: geen `commandoregels`-regel bevat de fortuincode.

  Eerst draaien met Stap 7 uitgezet (RED), dan aan (GREEN): `node scripts/rooktest/app-stand.js` → exit 0.
- [ ] **Stap 9:** commit `Kroketgod: de stand geeft De Tempel alle commandosjablonen mee (commandoregels)`.

### Task 2: `app/commandohulp.js`, het pure rekenwerk

**Files:**
- Create: `app/commandohulp.js` (UMD: Node `module.exports`, browser `window.CommandoHulp`), `lib/appcommandohulp.test.js`

**Interfaces:**
- Consumes: `stand.commandoregels` (`{ gebruik, uitleg }`) en `stand.leden` (`{ id, naam }`).
- Produces (zo gebruikt in Taak 3):
  - `parseSjabloon(s)`: dezelfde uitvoer als `lib/homecommandos.parseSjabloon`.
  - `normaal(s) → string`: kleine letters, zonder accenten.
  - `afstand(a, b) → number`: optimal string alignment.
  - `analyseer(tekst, cursor, { regels, leden, recent }) → { items }`:
    - `items` is een array van:
      - `{ soort: 'kop', tekst }`;
      - `{ soort: 'hint', tekst }`;
      - `{ soort: 'keuze', rol: 'slash'|'commando'|'woord'|'optie'|'lid'|'en', label, uitleg?, invoeg, van, tot, noeming? }`;
    - elke keuze heeft een eigen `van` en `tot`: bij "De Grote B" vervangt een lid het hele stuk, en een woord na
      het ingevulde lid "De Grote" alleen de "B";
    - `noeming` is `{ naam, id }`, alleen bij een lid in een `MET_NOEMING`-commando;
    - een lege `items` betekent: lijst dicht.
  - `kies(tekst, item) → { tekst, cursor }`.
  - `sjabloonVan(tekst, regels) → string|null`: het sjabloon van een verstuurd commando.
  - `onthoud(recent, gebruik, max = 6) → string[]`.
  - Constanten `MET_NOEMING` (`['fluister']`) en `RECENT_SLEUTEL` (`'kg_cmd_recent'`).

**Gedrag van `analyseer`.** Het kijkt alleen naar `voor = tekst.slice(0, cursor)`. Begint de tekst niet met `/`, dan
is de lijst dicht. Wat open is, hangt van `voor` af:

1. **`voor` is `/` met letters erachter, zonder spatie, en die letters zijn een begin van `kroketgod`.**
   - Eén keuze, rol `slash`, invoeg `/kroketgod `.
   - Het bereik is van 0 tot `tot` (zie punt 4).
2. **`/kroketgod ` met de cursor in het eerste woord.**
   - Commando's, en `van` is het begin van dat woord.
   - **Leeg woord:** eerst de kop `Laatst gebruikt` met de regels uit `recent` (in die volgorde, alleen als ze nog in
     `regels` staan). Dan de kop `Alle commando's` met de rest, in registervolgorde.
   - **Woord getypt:** de rangorde is
     1. het eerste woord van het sjabloon begint met het getypte;
     2. het eerste woord bevat het;
     3. tikfout: `afstand ≤ 1`, of `≤ 2` vanaf 6 tekens;
     4. de uitleg bevat het (vanaf 3 tekens).

     Binnen dezelfde rang gaan recente regels voor, daarna de registervolgorde.
   - **Niets gevonden:** de hint `Geen commando: de Kroket God leest dit als vrije vraag.`
   - **Invoeg:** de vaste woorden van het sjabloon tot het eerste veld, met een spatie als er nog delen volgen.
   - **Label en uitleg:** het label is het sjabloon, de uitleg is die van de regel.
3. **Na het eerste woord.**
   - De kandidaten zijn de sjablonen met dat eerste woord. Elk sjabloon loopt deel voor deel over de tekst tot de
     cursor. Sjablonen die niet meer passen vallen af. Van de rest worden de suggesties samengevoegd, en een `invoeg`
     die al voorkomt valt weg.
   - **Een vast woord of `|`:** een helemaal getypt woord moet gelijk zijn. Een half woord geeft `woord` als het er het
     begin van is.
   - **Een keuze:** een helemaal getypt woord moet een van de opties zijn. Een half woord geeft de opties die ermee
     beginnen.
   - **Een lid:**
     - Een `@` vooraan wordt overgeslagen.
     - Is de langste ledennaam waar de tekst mee begint gevolgd door een spatie, dan is het lid ingevuld.
     - Anders is het bereik tot de cursor de deeltekst, die spaties mag bevatten. Dat geeft de leden waarvan de naam
       ermee begint, dan die waarvan de naam het bevat, in alfabetische volgorde voor `nl`.
     - Past er niets, dan valt dit sjabloon af.
     - Bij een `MET_NOEMING`-commando is de invoeg `@Naam` en heeft de keuze een `noeming`.
     - De kop is `Leden`.
   - **Meer leden:** na een ingevuld lid mag `en` met nog een lid volgen. Na een ingevuld lid komt er een keuze bij,
     rol `en`, label `en … (nog iemand)`, invoeg `en `, naast de suggesties voor het volgende deel.
   - **Tekst (verplicht of optioneel):**
     - Is er voor dit veld nog niets getypt, dan komt er de hint `Typ zelf: <label>`, bij een optioneel veld met
       ` (mag leeg)` erachter. Is er een voorvoegsel, dan is dat een keuze, rol `woord`.
     - Is er al tekst getypt, dan is de lijst dicht.
   - Sjablonen die helemaal ingevuld zijn, geven niets.
   - Na een ingevoegd woord komt er alleen een spatie als dat sjabloon nog delen heeft.
4. **`tot` is altijd de cursor plus de tekens zonder spatie direct erna.** Bij een lid is het de cursor.

- [ ] **Stap 1: falende tests** in `lib/appcommandohulp.test.js`. Gebruik `commandoRegister` uit
  `lib/commandoregister.js` met getallen erin, plus `bouwCommandoRegels`, als echte `regels`. De leden zijn UA..UF
  met de namen `Alfa`, `Bravo`, `Charlie`, `De Grote Bal`, `Zoë` en `Foxtrot`. De tests:
  - parseSjabloon is gelijk aan `lib/homecommandos.parseSjabloon` voor elk `gebruik` in de echte regels;
  - `MET_NOEMING` is gelijk aan die in `lib/homecommandos.js` (bronstest);
  - `/`, `/k` en `/KROK` geven één keuze met invoeg `/kroketgod `, en `/x` geeft een lege lijst;
  - een niet-commandotekst (`hallo /kroketgod`) geeft een lege lijst;
  - `/kroketgod ` met `recent: ['eer [namen] voor [reden]', 'weg [x]']`:
    - kop `Laatst gebruikt`, dan eer;
    - een onbekende recente regel valt weg;
    - kop `Alle commando's`, zonder eer nog eens;
  - `/kroketgod ran` → eerst `ranglijst`, invoeg `ranglijst`, zonder spatie;
  - `/kroketgod rnglijst` → `ranglijst` (tikfout), en `/kroketgod ofer` → `offer [aantal]` met invoeg `offer `;
  - `/kroketgod punten` → treffers op de uitleg (een regel waarvan de uitleg "kroketpunten" bevat);
  - `/kroketgod zxqv` → alleen de hint "vrije vraag", en `/kroketgod wat vind jij van frikandellen` → leeg
    ("vrije vraag");
  - `/kroketgod troon ` → woord `uitdagen`;
  - `/kroketgod alliantie ` → woorden `verbreek` en `overzicht`, plus kop `Leden` met alle leden;
  - `/kroketgod fluister ` → woord `anoniem`, plus leden met invoeg `@Alfa ` en noeming `{ naam: 'Alfa', id: 'UA' }`;
  - `/kroketgod eer de gr` → `De Grote Bal`, invoeg `De Grote Bal `, `van` op het begin van `de gr`;
  - `/kroketgod eer @zo` → `Zoë`, invoeg `Zoë ` zonder `@`;
  - `/kroketgod eer De Grote Bal ` → keuze `en` en woord `voor`;
  - `/kroketgod eer Alfa en ` → leden;
  - `/kroketgod eer Alfa voor ` → hint `Typ zelf: reden`, en `/kroketgod eer Alfa voor goed werk` → leeg;
  - `/kroketgod raadpleeg ` → opties `horoscoop`, `biecht`, `orakel`, `canoniseer`;
  - `/kroketgod raadpleeg orakel ` → hint met `(mag leeg)`;
  - `/kroketgod ranglijst ` → leeg;
  - **kies midden in de tekst:** `tekst = '/kroketgod rang Alfa'`, cursor na `rang` → `kies` vervangt alleen `rang` en
    laat ` Alfa` staan;
  - met de leden `De Grote` en `De Grote Bal` geeft `/kroketgod eer De Grote B` `De Grote Bal` (vervangt
    `De Grote B`) en geen `voor`; `/kroketgod eer De Grote v` geeft `voor` (vervangt alleen `v`);
  - `sjabloonVan` kiest bij gelijke eerste woorden het sjabloon met de meeste vaste woorden die kloppen;
  - `kies` zet de cursor achter de invoeg;
  - `sjabloonVan`:
    - `'/kroketgod troon uitdagen'` → `troon uitdagen`;
    - `'/kroketgod troon'` → `troon`;
    - `'/kroketgod eer Alfa voor x'` → `eer [namen] voor [reden]`;
    - `'/kroketgod wat is dit'` → null;
  - `onthoud`: nieuwste voorop, geen dubbele, hoogstens `max`, onzin in `recent` (geen array, geen strings) wordt
    genegeerd;
  - `afstand('rnglijst', 'ranglijst') === 1`, `afstand('ab', 'ba') === 1`, en `normaal('Zoë') === 'zoe'`.
- [ ] **Stap 2:** `node --test lib/appcommandohulp.test.js` → FAIL (module ontbreekt).
- [ ] **Stap 3:** `app/commandohulp.js` schrijven volgens het gedrag hierboven. Het is puur: geen DOM, geen
  localStorage.
- [ ] **Stap 4:** dezelfde test → PASS, daarna `npm test` → exit 0.
- [ ] **Stap 5:** commit `De Tempel: commandohulp rekent uit wat er na /kroketgod past (puur, getest)`.

### Task 3: de `/`-knop en de lijst in het invoerveld

**Files:**
- Modify: `app/index.html`, `app/kanaal-invoer.js`, `app/app.css`, `app/sw.js`, `lib/appserver.js`, `app/app.js`
- Test: `lib/appkanaalinvoer.test.js` (nieuw, bronstests)

**Interfaces:**
- Consumes: `window.CommandoHulp` (Taak 2), `Tempel.stand.commandoregels` en `Tempel.stand.leden` (Taak 1). Zonder
  stand zijn er geen regels en geen leden.
- De leden voor de hulp komen uit `stand.leden` (de bijnamen, die de handlers vinden), zonder het lid zelf
  (`stand.ik.id`) en zonder lege namen. De avatar komt uit `leden()` als dat lid daar een avatar heeft.

- [ ] **Stap 1: falende bronstests** in `lib/appkanaalinvoer.test.js`:
  - het sjabloon `sjabloon-invoer` in index.html heeft
    `<button type="button" class="invoer-knop invoer-commandoknop" aria-label="Commando voor de Kroket God">` tussen de
    fotoknop en de textarea;
  - de textarea heeft `aria-autocomplete="list"`;
  - index.html laadt `commandohulp.js` (defer) vóór `kanaal-invoer.js`;
  - `commandohulp.js` staat in SCHIL en STATISCH, en `VERSIE` is `tempel-schil-18`;
  - VAN_HET_LID bevat `kg_cmd_recent`;
  - `kanaal-invoer.js`:
    - bevat geen `innerHTML`;
    - zet een `mousedown`-luisteraar met `preventDefault` op de lijst en op de commandoknop;
    - roept `CommandoHulp.analyseer` en `CommandoHulp.kies` aan;
    - houdt `Enter` alleen bij een actieve suggestie, door te testen op de index van de actieve suggestie;
  - in app.css hebben `.hulp` en `.invoer-commandoknop` een `min-height` of `height` van minstens 40 px.

  Run → FAIL.
- [ ] **Stap 2: index.html.**
  - De knop invoegen: een `<svg>` met een schuine streep, `aria-hidden`.
  - Op de textarea `aria-autocomplete="list"`.
  - `<script src="commandohulp.js" defer></script>` vóór `kanaal-invoer.js`.
  - Op de `.noemlijst` een `id` die de JS per invoerveld uniek maakt, voor `aria-controls` en `aria-activedescendant`.
- [ ] **Stap 3: kanaal-invoer.js.**
  - **Wanneer de lijst bijwerkt.** `werkLijstBij()` vervangt `zoekNoem` bij `input` en `click`:
    - begint `ta.value` met `/` en is er geen selectie, dan `toonHulp()`;
    - anders `zoekNoem()`, zoals nu.
  - **`toonHulp()`.**
    - Het roept `CommandoHulp.analyseer(ta.value, ta.selectionStart, { regels, leden, recent })` aan. `recent` komt
      uit localStorage `kg_cmd_recent`, veilig gelezen.
    - Het tekent de items als:
      - `li.hulp-kop` (`role="presentation"`);
      - `li.hulp-hint`;
      - `li > button.hulp[role=option][id]`, met een `span.hulp-label` en een `span.hulp-uitleg`.
    - Het onthoudt `{ van, tot, items }` en zet `aria-expanded` op de textarea.
    - Zijn er geen items, dan `sluitLijst()`.
  - **`kiesHulp(i)`.**
    - Het roept `CommandoHulp.kies` aan en zet de waarde en de selectie.
    - Bij een `noeming` gaat die in `gekozen`.
    - Daarna `groei()`, `werkKnoppenBij()`, `ta.focus()` en `toonHulp()`, zodat de volgende stap verschijnt.
  - **Toetsen.**
    - De pijltjes verplaatsen `actief` en zetten `aria-activedescendant`.
    - Tab kiest de actieve of de eerste keuze, als de hulplijst open is.
    - Enter kiest alleen als `actief >= 0`. Anders blijft het gedrag zoals nu: op een telefoon een nieuwe regel, op
      een computer versturen.
    - Escape sluit.
    - De @-lijst houdt zijn huidige gedrag.
  - **De commandoknop.**
    - Leeg veld, of een veld dat alleen uit een begonnen `/woord` bestaat: `'/kroketgod '`.
    - Al een commando: niets wijzigen.
    - Andere tekst: `'/kroketgod '` ervoor.
    - Daarna de cursor aan het eind, `ta.focus()`, `groei()`, `werkKnoppenBij()` en `toonHulp()`.
    - Verborgen in bewerkmodus en als de invoerrij verborgen is.
  - **Na een gelukt commando:** `sjabloonVan` geeft het sjabloon, en `onthoud` bewaart het in `kg_cmd_recent`.
  - **`invoer-alleen-commando`** opent na het neerzetten ook de hulp.
  - **De lijst houdt de focus vast:** `lijst.addEventListener('mousedown', (e) => e.preventDefault())`, en hetzelfde
    op de commandoknop.
- [ ] **Stap 4: app.css.**
  - `.invoer-commandoknop` met de vorm van `.invoer-knop`.
  - `.hulp`: twee regels, `min-height: 44px`, en actief met `aria-selected="true"` of `:focus-visible`.
  - `.hulp-label` met een tabulaire of mono-achtige stijl uit de app.
  - `.hulp-uitleg`, klein en gedempt, op één regel met een ellips.
  - `.hulp-kop`, kleine kapitalen in goud, zoals de bestaande koppen.
  - `.hulp-hint`, gedempt en cursief.
  - Geen nieuwe animaties.
- [ ] **Stap 5: de schil.**
  - `app/sw.js`: `commandohulp.js` in SCHIL, VERSIE `tempel-schil-18`.
  - `lib/appserver.js` STATISCH: `'commandohulp.js': [JS, SCHIL]`.
  - `app/app.js` VAN_HET_LID: `'kg_cmd_recent'`.
- [ ] **Stap 6:** `node --test lib/appkanaalinvoer.test.js` → PASS, en `npm test` → exit 0.
- [ ] **Stap 7:** commit `De Tempel: /-knop en voorspellende commandolijst in Het Kanaal (schil 18)`.

### Task 4: in de browser en in de simulator nagaan

- [ ] **Stap 1:** `preview_start appmodus-proef` (stand app, seedleden). Inloggen als UA via de proefhelper, Het
  Kanaal openen, mobiel formaat.
- [ ] **Stap 2:** het pad nalopen:
  - tik `/` → `/kroketgod ` plus de lijst;
  - tik `eer` → leden;
  - tik `Bravo` → `en` en `voor`;
  - tik `voor` → de hint;
  - typ een reden en tik op verstuur → antwoord van de Kroket God;
  - open de lijst opnieuw → `eer` staat onder "Laatst gebruikt".
  - Ook: `fluister` (de noeming wordt `<@UB>` in het verzoek), `raadpleeg`, een tikfout, een vrije vraag met Enter op
    desktopformaat, en een gewoon bericht met `@`.
  - Na elke stap `read_page` en de console zonder fouten.
- [ ] **Stap 3:** de iOS-simulator met Safari op de proefhelper. Daar het toetsenbord en de focus na een tik op een
  suggestie nagaan, plus schermafdrukken voor Jasper.
- [ ] **Stap 4:** de rooktests draaien: app-pariteit, app-vangnet, app-stand, stand-app, stand-app-breed, fluister,
  spiegel-keten, push-soorten en tempel-uitnodiging. Alles exit 0.

## Afronding

- Een frisse review van de hele branch (bb73a23..HEAD minus de uitnodiging, dus vanaf `a6b10db`), op het sterkste
  model, met deze Review Focus.
- Daarna de geheimenscan, pushen en live zetten volgens de vaste procedure: back-up, stage met de 8000-regel, md5
  vergelijken, kopiëren en herstarten, controleren.
