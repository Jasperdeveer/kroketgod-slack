# Commandohulp in Het Kanaal: `/kroketgod` met minder typen

Goedgekeurd door Jasper op 15 december 2026.

## Wat en waarom

Jasper wil `/kroketgod [commando]` met veel minder typen kunnen geven. Dat betekent twee dingen: één knop die
`/kroketgod ` neerzet, en een voorspellende lijst. Slack laat een app geen tekst in het berichtveld zetten en geeft
geen voorspelling na een slash-commando. Daarom komt dit in De Tempel, in het invoerveld van Het Kanaal en van een
draad. In Slack doen de commandomenu's op de Home dat werk al.

## Doelen

- Een `/`-knop in de invoerbalk. Eén tik zet `/kroketgod ` neer, houdt het toetsenbord open en toont meteen de lijst.
- Een voorspellende lijst boven het invoerveld:
  - Na `/`, `/k` en zo verder: `/kroketgod`.
  - Na `/kroketgod `: de commando's. Bij een leeg veld eerst "Laatst gebruikt", dan de rest.
  - Typen filtert de lijst, ook met een tikfout ("rnglijst" vindt "ranglijst").
  - Elke regel toont het sjabloon en een korte uitleg.
- Stap voor stap invullen. Na het kiezen van een commando toont de lijst meteen wat er nu moet komen:
  - een lid bij `[naam]` en `[namen]`;
  - de opties bij een keuze (`krokant|slap`);
  - een vast woord (`voor`, `uitdagen`, `verbreek`);
  - een hint bij vrije tekst ("typ zelf: reden").
  - Bij `[namen]`, na een naam, komt er ook "en …" bij voor nog een lid.
- Een gekozen lid komt erin zoals de Home-formulieren het doen. Meestal is dat de bijnaam, want de handlers zoeken op
  naam. Alleen bij `fluister` wordt het een echte noeming (`@Naam`, die bij versturen `<@ID>` wordt). Dit lost ook de
  bestaande fout op dat een lid uit de @-lijst in een commando als `<@ID>` aankwam, wat de handlers niet vinden.
- Nooit vanzelf versturen: het lid tikt zelf op verstuur. Sommige commando's kosten punten.
- Toetsenbord op een computer: pijltjes kiezen, Tab vult aan, Enter kiest alleen als er met de pijltjes iets
  geselecteerd is (anders verstuurt Enter zoals nu), Escape sluit.

## Niet-doelen

- Niets in Slack zelf (geen `/kg`, geen tekst in het berichtveld).
- Geen nieuwe commando's, en geen andere afhandeling van commando's op de server.
- Geen correctie van tikfouten op de server. Een onbekend woord blijft een vrije vraag aan de Kroket God.

## Anti-doelen: dit maakt het mislukt, ook als het werkt

- De lijst toont iets wat dit lid niet hoort te zien: een beheercommando aan een gewoon lid, een regel met de
  fortuincode, of iets wat een geheime rol verraadt. Bron en filters blijven daarom die van de huidige
  `stand.commandos`. Er komt niets bij wat de app nu niet al krijgt, alleen zonder samenvoegen per eerste woord.
- Een tik verstuurt per ongeluk iets.
- Het toetsenbord klapt dicht of springt bij elke tik op een suggestie.
- Een gewoon bericht typen wordt lastiger. De lijst verschijnt alleen als de tekst met `/` begint. Enter verstuurt
  zoals nu, tenzij er met de pijltjes iets gekozen is.

## Randvoorwaarden

- De CSP blijft `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`: geen
  inline script, geen `style=`. In dit bestand geen innerHTML, alleen DOM met `textContent`.
- Een nieuw schilbestand gaat in SCHIL (sw.js), in `lib/appserver.js` STATISCH en als scripttag in index.html, en
  VERSIE gaat omhoog.
- Een nieuwe localStorage-sleutel komt in VAN_HET_LID (app.js), zodat hij bij uitloggen verdwijnt.
- Raakvlakken van minstens 44 px, `role="listbox"` en `role="option"`, `aria-activedescendant`, reduced motion.

## Aanpak

Er waren drie manieren:
1. **De bestaande `stand.commandos` uitbreiden.** Gekozen niet: Spelen gebruikt die lijst per eerste woord voor zijn
   chips, en meer regels per woord zou daar alles breken.
2. **Een eigen API-route voor de lijst.** Gekozen niet: een extra lading, een extra teller en een eigen cache, terwijl
   de stand al geladen en ververst wordt.
3. **Gekozen: een nieuw veld `commandoregels` in de stand.**
   - Het veld heeft dezelfde bronnen en filters als `commandos`: eerst het register, dan de help, waarbij een
     help-regel waarvan het eerste woord al in het register staat afvalt. Regels met de fortuincode vallen weg, en
     beheerregels ziet alleen de beheerder.
   - Help-vormen als `@lid` en `<tekst>` worden op de server `[naam]` en `[tekst]`, zodat er één sjabloontaal is.
   - Een pure module in de app (`app/commandohulp.js`, ook in Node te testen) rekent uit wat er op de plek van de
     cursor past. `app/kanaal-invoer.js` tekent de lijst en zet de gekozen tekst neer.
   - Het ontleden van een sjabloon is in de app een kopie van `parseSjabloon` uit `lib/homecommandos.js`. Een test
     houdt de twee voor elk echt sjabloon gelijk.

## Wat de bouwer zelf mag beslissen

- De precieze rangorde binnen dezelfde soort treffer en de grens voor tikfouten. Afstand 1 tot 2 is redelijk; korte
  woorden zijn strenger.
- Het aantal laatst gebruikte commando's (rond de zes) en de vormgeving binnen de stijl van Nachtfrituur.
