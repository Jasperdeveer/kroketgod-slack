# De Tempel als echte app (Nachtfrituur)

Datum: 13 december 2026. Branch: `zonder-slack`. Bouwt voort op `2026-12-11-zonder-slack-design.md`.

## Waarom

Jasper, letterlijk:

- "ik vind de interface nog niet zo mooi hoor"
- "maak het allemaal maar wat mooier"
- "zorg ervoor dat de app echt gaat voelen als een app, niet als een doorvertaling van slack. Maar wel alle
  functionaliteiten moeten altijd gesynchroniseerd zijn en op beide werken. ook als ik iets nieuws toevoeg."

Uit de drie stijlvoorbeelden (`docs/ontwerp/tempel-stijlrichtingen.html`) koos hij **B · Nachtfrituur**: altijd
donker, zwart met gloeiend goud.

## Wat er nu mis is

De Tempel tekent de Slack-blokken van de bot vrijwel één op één (`app/blokken.js`, `app/opmaak.js`). Daardoor ziet
het eruit als Slack in een ander jasje:

- voortgang als tekstblokjes (`` `▓▓▓░░` *19/30* ``);
- kopjes in vette HOOFDLETTERS (`*VANDAAG*`, `*UW BEURT*`, `👑 *DE WEEKKAMPIOEN* 👑`);
- een muur van knopjes (twaalf knoppen in één `actions`-blok);
- vijf uitklapmenu's (`static_select`) of inklapbare groepen met overal een knop "Open";
- de ranglijst als kale tabel;
- Het Kanaal als Slack-lijst: naam, tijd en tekst onder elkaar, berichten van de Kroket God als zware perkamentkaarten.

## Doelen

1. De app voelt als een app: eigen onderdelen (profielkaart, voortgangsbalken, takenlijst, tegels, menulijsten
   die een scherm induwen, chatballonnen), geen zichtbare Slack-opmaak.
2. Stijl Nachtfrituur, altijd donker, op elk scherm van De Tempel.
3. Elke functie werkt in Slack en in de app, uit één bron. Een nieuwe functie die Jasper aan de bot toevoegt, staat
   zonder extra werk ook in de app en werkt daar meteen.

## Geen doel

- Iets veranderen aan wat Slack laat zien of doet. De bot blijft dezelfde blokken maken.
- Het dashboard (`dashboard.html`): dat is een ander scherm, voor de eigenaar.
- Een native iOS- of Android-app. Het blijft de PWA.
- Een licht thema. Nachtfrituur is altijd donker, ook als de telefoon op licht staat.

## Wat het niet mag worden

- Een functie die in Slack werkt maar in de app ontbreekt of niet te bereiken is.
- Een app die voor elke nieuwe functie apart werk nodig heeft.
- Een vertaling die kapotgaat zodra de bot een zin anders formuleert. Herkent de app iets niet, dan valt het terug
  op een nette algemene weergave. Inhoud of knoppen raken nooit kwijt.

## Aanpakken

1. **Gekozen: een app-laag in de app zelf.** De bot blijft de enige bron: dezelfde blokken, dezelfde handlers (de
   app draait elke actie al via `lib/appregister.js` en de nep-client). De app herkent bekende vormen en tekent die
   als eigen onderdelen. Al het andere krijgt een algemene app-weergave in dezelfde stijl. Een nieuwe functie
   werkt zo meteen, in de algemene weergave. Wil Jasper hem later net zo mooi als de rest, dan is dat een kleine
   herkenningsregel erbij. Een vaste test bewaakt dat er nooit een knop of keuze verdwijnt.
2. **Afgewezen: een aparte app-Home vanuit de data.** De bot stuurt de app een eigen gegevensmodel, de app heeft
   eigen schermen. Dit geeft het mooiste resultaat, maar elke nieuwe functie moet dan twee keer gebouwd worden. Dat
   botst met "ook als ik iets nieuws toevoeg".
3. **Afgewezen: alleen een nieuwe CSS.** Snel, maar de blokjesbalken, HOOFDLETTERS en knoppenmuur blijven. Het
   blijft dan een doorvertaling.

## Ontwerp

### 1. Stijl: Nachtfrituur (altijd donker)

- Achtergrond bijna zwart met een warme gloed bovenaan (`#0d0905` naar `#2a1a08`). Kaarten donkerbruin met een
  goudrand van ongeveer 28% en een lichte binnenrand. Goud `#e8b75a` en `#f0c060` voor accenten. Tekst warm wit
  `#f3e6c8`, gedempt `#b89c72`.
- Hoofdknop: goudverloop met donkere tekst en een zachte gloed. Andere knoppen: donker met goudrand.
- Letters: DM Serif Display Italic (staat al in `app/fonts`) voor schermtitels, kopjes, namen en grote cijfers. De
  systeemletter voor al het andere.
- `color-scheme: dark`, één `theme-color`, het manifest en de opstartschermen alleen donker. De lichte varianten
  in `app/opstart/` en de `media`-regels voor licht in `index.html` gaan weg. `scripts/maak-opstartschermen.js`
  maakt alleen nog donker.
- Toegankelijk blijft: contrast minstens AA, tikdoelen minstens 44 pt, zichtbare focus, `prefers-reduced-motion`.

### 2. De tekstlaag: bot-tekst als app-tekst

In `app/opmaak.js`, alleen voor tekst van de bot (een nieuwe vlag `ctx.sier`; Home, vensters, postvak, meldingen
en berichten van de Kroket God in Het Kanaal). Tekst van leden blijft zoals hij is.

- Een inline code van alleen balktekens (`▓`, `░`, ook `█`, `▒`) wordt een echte balk:
  `<progress class="kg-balk" value=… max=…>`. Gevuld = aantal volle tekens, max = alle tekens. (Geen inline stijl:
  de CSP verbiedt die.)
- Een regel die helemaal uit `*HOOFDLETTERS*` bestaat, eventueel met emoji ervoor of erna, wordt een kopje in
  zinsletters: "UW BEURT" wordt "Uw beurt", "WEEK 4 — DE BELEGERING" wordt "Week 4 — de belegering".
- Een regel in de vorm `` `▓░░` *n/m* tekst — *+N* rest `` (zo maakt de bot opdrachten) wordt een taakrij: de tekst,
  daaronder "n van m" en de rest gedempt, een dunne balk, en rechts een beloningslabel "+N".
- Een korte cursieve regel (hoogstens vier woorden) direct voor een citaat wordt een klein tussenkopje ("Vandaag",
  "Deze week").
- Citaten krijgen een rustige weergave zonder dikke mosterdstreep.

### 3. De bloklaag: de Home en vensters als app-onderdelen

Een nieuwe, pure module `app/tempellaag.js` (geen DOM, ook in Node te testen, net als `blokken.js`). Hij krijgt de
blokken en geeft de app-weergave. Wat hij niet herkent, geeft hij door aan `blokken.js`. Herkenning gaat op vorm en
op de vaste `block_id`'s van de Home (`top_<groep>_<n>`), niet op letterlijke zinnen.

- **Profielkaart.** De kop van de Home (`top_kop`), de regel met rang en cijfers (`top_wie`) en de voortgang
  (`top_voortgang`) worden één kaart: paneerbal, naam, rang, drie cijfertegels (kroketpunten, roem, plek) en de
  voortgangsbalk met "nog 11 tot Frituurridder". Ontbreekt een deel, dan blijft de rest staan.
- **Secties.** Een groep (`container`) met een titel, of een sectie die met een kopje begint, wordt een kopje in de
  sierletter met een gouden lijn erachter, en de inhoud in een kaart. Open groepen blijven open.
- **Tegels.** Een carrousel van kaarten met elk één knop, en een rij met vier of meer knoppen, wordt een raster van
  tegels: emoji als icoon, de naam, en bij een kaart de tekst klein eronder ("Nog 1 duel vandaag"). Een tik op de tegel doet precies wat de knop doet. Een knop met stijl `primary` wordt de gouden tegel.
  Een, twee of drie knoppen blijven gewone knoppen.
- **Menu's.** Een inklapbare groep waarvan de kinderen allemaal "tekst plus knop" zijn (Spellen, Recht & Raad,
  Mijn status, Het Rijk, Alle commando's), wordt één rij op de Home: icoon, naam, pijltje. Een tik duwt een scherm
  in (`Tempel.duw`) met een lijst van de onderdelen; een tik op een onderdeel doet wat de knop "Open" doet. In de
  klassieke Home zijn de menu's uitklapmenu's (`static_select`): elke keuze wordt dan een rij in het ingeduwde
  scherm, en een tik stuurt dezelfde keuze als het uitklapmenu.
- **Ranglijst.** Een tabel met kolommen "#", "Lid" en een getal wordt een lijst met plek, naam en punten. Het eigen
  lid ("(u)") licht op. Andere tabellen blijven tabellen, in de nieuwe stijl.
- **Voetregel en Verversen.** De voetregel klein en gedempt onderaan. Verversen blijft een kleine knop onderaan
  (naast trekken om te verversen).
- **Vensters.** Het venster blijft een vel van onderen. Titel in de sierletter, velden in donkere groepen, de
  verstuurknop bovenaan rechts zoals nu. Een venster gebruikt dezelfde tekst- en bloklaag.
- **De rest.** Elk ander blok (ook een nieuw soort) gaat door de bestaande weergave van `blokken.js`, in de
  Nachtfrituur-stijl. Nooit "Dit kan alleen in Slack" voor iets wat nu wel werkt.

### 4. Het Kanaal als chat

- Berichten van leden als ballonnen: van anderen links met avatar en naam, eigen berichten rechts in een
  goudbruine ballon zonder avatar. Opeenvolgende berichten van dezelfde spreker plakken aan elkaar.
- Een bericht van de Kroket God wordt een decreetkaart over de volle breedte: zijn icoon, naam in de sierletter, de
  tekstlaag (kopjes, balken), een goudrand.
- Datumstrepen als pilletje in het midden. Reacties, draden, lang indrukken, het menu en de emoji-kiezer werken
  zoals nu; alleen hun uiterlijk wordt Nachtfrituur.
- Het invoerveld als glazen balk onderaan, de verstuurknop goud.

### 5. De andere schermen

Inloggen en welkom, Ik, Voor uw ogen alleen, de installatiehulp, meldingen bovenaan, toasts, de tabbalk en de
vellen krijgen de Nachtfrituur-stijl. De tabbalk houdt zijn vier tabs; de gekozen tab gloeit goud.

### 6. Altijd in sync, ook bij iets nieuws

- De bron blijft één: de bot maakt de blokken, en elke tik in de app gaat naar dezelfde handler als in Slack. De app
  heeft geen eigen logica per functie. Daardoor werkt een nieuwe functie meteen op beide.
- **Pariteitstest.** Een nieuwe rooktest (`scripts/rooktest/app-pariteit.js`) bouwt met het harnas de klassieke Home
  en Home 2.0, ook op een "volle dag" (zoals `home2.js`). Hij legt elke bedienbare plek in de Slack-blokken vast:
  elke knop (`action_id` met `value`), elke keuze van elk uitklapmenu, elk invoerveld. Daarna kijkt hij of die in de
  app-weergave terugkomt, ingeduwde menuschermen meegeteld. Ontbreekt er één, dan faalt de test met de naam erbij.
  Hij controleert ook dat alle tekst uit de blokken ergens in de app-weergave staat.
- Dezelfde controle als unit-test (`lib/apptempellaag.test.js`) op vaste voorbeelden, zodat `npm test` hem ook
  draait.
- Na `bouwAppHomeBlocks` of `bouwAppHome2Blocks` hoeft niemand iets aan de app te doen. De herkenning is een
  extraatje voor het uiterlijk, nooit een voorwaarde om te werken.

### 7. Uitrol

- `VERSIE` in `app/sw.js` omhoog, zodat elke telefoon de nieuwe schil haalt.
- Deployen doet Jasper zelf met `bash deploy.sh`, met de 8000-regel erbij. Daarna een telefooncheck: Home,
  een menu, een venster, Het Kanaal.

## Beslissingen na de bouwerscheck

Een tweede lezer las dit ontwerp als bouwer. Zijn vragen, met het antwoord:

1. **Tekst van een kaart die een tegel wordt.** Een tegel toont de titel en de hele tekst van de kaart, klein
   eronder; de tegel wordt zo hoog als nodig. Is de knoptekst anders dan de titel, dan staat die als klein goud
   label onderaan. Er gaat niets weg. *(Mijn keuze.)*
2. **Een ingeduwd menuscherm terwijl de Home ververst.** Het scherm blijft staan en tekent zijn lijst opnieuw uit de
   nieuwe Home, herkend aan de titel van de groep (of de `action_id` van het uitklapmenu). Bestaat het menu niet meer,
   dan blijft de oude lijst staan tot het lid teruggaat. Een tik op een onderdeel laat het scherm staan; het venster
   komt er als vel overheen, zoals nu boven de Home. *(Mijn keuze.)*
3. **Een rij uit een uitklapmenu (klassieke Home).** De rij draagt dezelfde `data-actie` als het uitklapmenu nu
   (`type`, `action_id`, `block_id`) en stuurt bij een tik `selected_option: { value }`, precies wat het
   change-event van de `<select>` nu stuurt. De server krijgt dus niets nieuws. `option_groups` worden tussenkopjes in
   de lijst; een `initial_option` krijgt een vinkje. *(Volgt uit `app/app.js`.)*
4. **Welke Home telt.** Allebei. `homeVersie` staat op `beta`: de eigenaar krijgt Home 2.0, alle andere leden de
   klassieke Home. De herkenning en de pariteitstest dekken beide even goed. *(Volgt uit `lib/instellingen.js`.)*
5. **"Alle tekst staat er" terwijl de tekstlaag tekst verandert.** De test vergelijkt na normaliseren aan beide
   kanten: kleine letters, zonder mrkdwn-tekens (`*_~` en backticks), zonder balktekens, zonder `>` aan het begin,
   witruimte samengevoegd. Tekst in `aria-label` telt mee. Uitzondering: de knoptekst van een menurij ("Open") staat
   in de `aria-label` van de rij. Verder geen uitzonderingen. *(Mijn keuze.)*
6. **De profielkaart.** De groepen bestaan echt: `topGroep('kop')`, `topGroep('wie')` en `topGroep('voortgang')` in
   `index.js` geven `top_kop_0`, `top_wie_1` en `top_voortgang_2`. De kaart komt er alleen als `top_kop` er is. Een
   deel dat niet in de verwachte vorm is, gaat met de algemene weergave binnen de kaart. Een half gebouwde kaart is er
   dus nooit. *(Volgt uit de code.)*
7. **Wanneer is het mooi genoeg.** Voorbeeld B in `docs/ontwerp/tempel-stijlrichtingen.html` geeft de sfeer, geen
   pixels. Ik kijk elk scherm na met schermafdrukken van de lokale proef (`scripts/schermafdrukken.js`, iPhone,
   voor en na). Het eindoordeel is Jaspers telefooncheck na de deploy. *(Mijn keuze.)*
8. **De lichte opstartschermen.** Die mogen weg. Zonder `prefers-color-scheme` in de `media` kiest iOS per formaat
   het ene donkere plaatje. Een al geïnstalleerde app houdt zijn oude plaatje tot hij opnieuw wordt toegevoegd; dat is
   geen probleem. *(Mijn keuze.)*

## Wat aan de bouwer is

Precieze tinten, afstanden, schaduwen en animaties binnen de stijl hierboven. De iconen van de menurijen (de emoji
uit de bot-tekst, anders een goudpunt). Hoe `tempellaag.js` intern is opgedeeld. Welke bestaande tests mee moeten
veranderen.
