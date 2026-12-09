# De Rotte Kroket (Kroketgod 6.0): ontwerp

4 december 2026. Status: concept, wacht op goedkeuring van Jasper.

## Waarom

Jasper wil met 6.0 drie dingen tegelijk: de sleur doorbreken (het spel is voorspelbaar geworden), meer
samen doen (nu speelt vooral ieder voor zich: casino, offers, kroketgok, duels) en een moment waar
iedereen naar uitkijkt.

Gebruik van 11 november tot 4 december (commando's, van de server): casino 92, offer 78, gok 48, troon 34,
raadpleeg 30, duel 19; winkel en roof elk 3. Alle zes leden doen mee, vrijwel alleen op werkdagen (50 tot
100 gebeurtenissen per werkdag, in het weekend bijna niets).

De Rotte Kroket is een sociaal deductiespel. Om de week zit er een verrader onder de leden, die in het
geheim een doel nastreeft en het genootschap saboteert. De rest zoekt uit wie het is en stemt op vrijdag.
De naam: een rotte kroket bederft de hele schaal.

## Doelen

- Een ronde levert gesprek op in het kanaal: wie was dat, wanneer gebeurde die sabotage, wie liegt er.
- Met de aanwijzingen en sporen is de verrader te vinden, maar niet in één oogopslag.
- Het loopt vanzelf, zonder beheerder. Jasper speelt zelf mee.

## Niet-doelen

- Geen eliminaties, geen leden die "eruit liggen".
- Geen nieuw puntensysteem, geen winkelitems.
- Geen nabouw van een tv-format: geen vragentest, geen executiescherm, geen kandidatenrondes.
- Geen extra tekst in de systeemprompt en zo weinig mogelijk nieuwe LLM-calls.

## Anti-doelen (mislukt, ook als het technisch werkt)

- De verrader lekt uit voor de onthulling: via kanaal, logs, dashboard, archief, LLM, puntenstand of een
  foutmelding.
- Stemmen wordt gokken omdat er niets te zien of af te leiden is.
- Eén lid wordt hard geraakt (veel punten kwijt) of de stemming wordt een pestmoment.
- Het wordt zelf een nieuwe sleur.

## Beperkingen

- `index.js` is ~22.600 regels. Nieuw werk gaat als pure regels in `lib/` met tests, met een dunne
  koppeling in `index.js`. Dat is het patroon van `lib/verborgenhand.js` en `lib/loterij.js`.
- De systeemprompt staat op ~7.000 tokens, tegen het Groq-plafond van 8.000. Daar komt niets bij.
- Het dagelijkse LLM-quotum is de bottleneck. Berichten zijn templated; een LLM-call mag alleen als kleur,
  met templated vangnet (`kroketResponseMetVangnet`).
- DM's staan uit. Geheime informatie gaat via een ephemeral en de App Home, zoals het perkament van de
  Verborgen Hand.
- Geplande momenten via de bestaande cron-wrapper (`CRON_LABELS`, Europe/Amsterdam). Alles moet de
  nachtelijke herstart om 03:00 en een downtime overleven: geen `setTimeout`, state in een bestand.
- State-bestand via `registreerFeature`, zodat het in de backup zit. `deploy.sh` kopieert `lib/` al
  helemaal.
- Rooktests draaien offline, zonder LLM-netwerk.

## Aanpak

Drie manieren overwogen:

1. **Eigen module `lib/rottekroket.js` met koppeling in `index.js` (gekozen).** Volgt de bestaande opbouw.
   De spelregels (keuze, doelen, aanwijzingen, telling, uitbetaling) zijn puur en zonder Slack of klok te
   testen.
2. Als verrassing van de regisseur. Valt af: de regisseur grijpt willekeurig in, hooguit twee verrassingen
   per week, en dat botst met een vast ritme om de week.
3. Inbouwen in de Verborgen Hand. Valt af: die kiest elke dag een ander lid, alleen uit Opperkroket en
   hoger, en twee geheime rollen door elkaar maakt beide onduidelijk. Wel overnemen: de geheimhoudingsregels
   en de tekstcontrole (`toetsDecreet`-stijl) voor vrije tekst.

Jasper liet de bouwwijze over aan Claude.

## Besluiten van Jasper

1. De Mol (in het spel: De Rotte Kroket) is het hart van 6.0.
2. De verrader heeft een geheim doel en daarnaast sabotages die zichtbare sporen achterlaten.
3. Om de week een ronde.
4. De verrader is altijd iemand die die dag al iets gezegd heeft: wie nog niets zei, kan afwezig zijn.
5. Jasper kan vanuit het dashboard de trekking starten. De bot kiest dan zelf; Jasper weet daarna nog
   steeds niet wie het is en speelt gewoon mee (geen keuzelijst om zelf iemand aan te wijzen).

Alles hieronder dat niet uit deze besluiten volgt, is een voorstel van Claude. Jasper heeft de spelronde
zoals in het gesprek beschreven niet tegengesproken (twee aanwijzingen, stemmen vrijdag, +3/-5/+10/+5,
titel Meesterverrader, de naam). De rest staat als "Claude's keuze" gemarkeerd.

## Het spel

### Ritme

> **Gewijzigd op 9 december 2026** (eigenaar): de trekking is op dinsdag, het aanwijzen op donderdag en de
> onthulling donderdag om 15:00. Aanwijzingen woensdag 11:05 en donderdag 09:05, stembord donderdag 09:10,
> saboteren tot donderdag 14:00 (zodat elke melding vóór de onthulling valt). Het weekvijand-doel wordt
> gemeten bij de onthulling: de vijand is donderdag 15:00 nog niet verslagen. De dashboardknop blijft
> maandag tot en met woensdag. De tabel hieronder volgt het nieuwe ritme; elders in dit document staat nog
> het oorspronkelijke ontwerp (maandag en vrijdag).

Een ronde loopt van de trekking op dinsdag tot donderdag 15:00, in een rondeweek. Rondeweken gaan om de week, gerekend
vanaf een ankermaandag in de instellingen: rondeweek als `(weken sinds anker) % 2 === 0`. De eerste ronde is
de maandag na de deploy; die maandag wordt het anker.

Instelling `rotteKroket` (aan/uit) in het dashboard, zodat Jasper rond de kerst kan pauzeren. Uitzetten
voorkomt een nieuwe ronde; een lopende ronde loopt gewoon af (Claude's keuze).

| Moment | Wat |
|---|---|
| di 11:00 t/m 16:00 | trekking, alleen op dinsdag, elk heel uur een poging: verrader en doel kiezen, momentopname van de tellers, aankondiging in het kanaal, ephemeral en App Home-kaart voor de verrader (lukt het niet, zie "Wie meedoet") |
| na de trekking t/m do 14:00 | de verrader kan saboteren (elke melding valt dan vóór de onthulling) |
| wo 11:05 | eerste aanwijzing |
| do 09:05 | tweede aanwijzing |
| do 09:10 | stembord in het kanaal |
| do 15:00 | stemming dicht, onthulling, doel-check, uitbetaling |

Gemiste momenten (bot was down) worden ingehaald: de fase volgt uit klok plus state, en elke stap heeft een
vlag in de state (`aangekondigd`, `aanwijzing1`, `aanwijzing2`, `stembord`, `onthuld`), zodat inhalen nooit
dubbel gebeurt. Hetzelfde idee als de weekreset-inhaalslag. Haalt de bot donderdag na 15:00 achterstand in,
dan slaat hij de aanwijzing en het stembord over en volgt meteen de onthulling.

### Wie meedoet

Twee groepen:

- **Verdachten:** elk lid dat niet verbannen is, niet met vakantie is (`isAfwezig`) en in de laatste
  14 dagen iets deed (zelfde drempel als `STIL_NA_MS` in de Verborgen Hand). Op hen wordt gestemd en de
  aanwijzingen gaan over hen. De lijst wordt bij de trekking vastgelegd in de state en verandert tijdens
  de ronde niet meer. Bij minder dan 4 verdachten is er die week geen ronde, met één korte regel in het
  kanaal (Claude's keuze).
- **Trekkingspool:** de verdachten die vandaag (sinds 00:00 Amsterdam) al een bericht stuurden of een daad
  deden (`markeerActiviteit`, soort bericht of daad). Wie nog niets deed, kan afwezig zijn en wordt niet
  gekozen (besluit 4).

De trekking gaat pas door als er minstens 3 leden in de trekkingspool zitten (Claude's keuze). Anders weet
de groep meteen wie het is: "hij was de enige die maandagochtend online was". Lukt het dinsdag om 11:00 niet,
dan probeert de bot het elk heel uur opnieuw tot 16:00. Lukt het dinsdag niet, dan is er die week geen ronde
(gewijzigd 9 december; eerst maandag en dinsdag). Dat iemand die maandagochtend al
actief was verdacht is, is een bewust spoor.

De keuze is een gewogen lot (Claude's keuze): gewicht `1 / (1 + keren verrader geweest)`. Wie het vaak
was, wordt minder waarschijnlijk, maar niemand is uitgesloten. Een strikte beurtregel ("wie het minst vaak
was, gaat voor") valt af: de onthullingen zijn openbaar, dus na een paar rondes weet iedereen wie er nog
over is, en bij de zesde ronde staat de verrader vast voordat er een aanwijzing is. De telling staat in de
state. Jasper kan net zo goed gekozen worden als ieder ander.

Als de verrader tijdens de ronde met vakantie gaat of verbannen wordt (Claude's keuze): de ronde loopt
door, hij blijft op de stemlijst en zijn sabotages zijn zolang geblokkeerd. Bij de onthulling krijgt hij
geen beloning en geen straf (geen +10, +5 of titel, geen -5). Wie goed stemde, krijgt wel +3. Zo levert
"donderdag op vakantie" niets op, en verliest niemand punten terwijl hij op de camping staat.

De verrader hoort het bij de trekking via een ephemeral in het kanaal (komt alleen aan als hij online is)
en via een kaart bovenaan zijn App Home. Mist hij de ephemeral, dan volgt één herinnering bij zijn eerste
bericht, zoals bij de Verborgen Hand. De aankondiging in het kanaal ("er is een verrader opgestaan") komt
op het moment van de trekking.

### Trekking vanuit het dashboard

Een knop "Trekking nu starten" in het dashboard (besluit 5). Die doet dezelfde trekking, met dezelfde
regels: minstens 4 verdachten, minstens 3 leden in de trekkingspool, één ronde tegelijk. De respons van
het dashboard noemt nooit een naam, alleen "trekking gedaan" of de reden van weigering (bijvoorbeeld
"pas 2 leden actief vandaag, minimaal 3 nodig").

Claude's keuzes hierbij:

- De knop werkt van maandag tot en met woensdag, zodat er nog minstens één aanwijzing komt. De ronde
  eindigt zoals altijd vrijdag 16:00; aanwijzingsmomenten die al voorbij zijn, worden niet ingehaald.
- In een rondeweek vóór de automatische trekking: de knop haalt de trekking naar voren. Is de trekking
  al gedaan, dan weigert de knop.
- In een week zonder ronde: de knop start een extra ronde. Het ritme om de week verschuift daardoor niet
  (het anker blijft staan).

### Het geheime doel

Eén per ronde, getrokken uit een pool. De bot controleert het bij de onthulling, gemeten als verschil met
de momentopname bij de trekking. Elk doel moet uit bestaande state te meten zijn en iets zijn waar de
verrader aan kan sleutelen zonder het hardop te zeggen. Voorstel voor de pool:

- De weekvijand is vrijdag 16:00 nog niet verslagen (`bamischijf.json`).
- Het genootschap verliest deze week samen minstens N punten aan het casino (`casinostats.json`).
- De anderen offeren deze week samen minder dan N keer in het Vetbad (`tellers.json`).
- Minstens één ander lid krijgt deze week een gele kaart.

De bouwer bepaalt de N's op basis van een gewone week, zodat een doel haalbaar maar niet vanzelfsprekend
is, en mag de pool aanvullen. Een doel dat in een week niet kan (geen weekvijand actief) wordt niet
getrokken.

### Sabotages

Hooguit 3 per ronde en 1 per werkdag, via knoppen op de geheime App Home-kaart. Geen nieuw commando.

- **Ranzig vet.** De eerstvolgende aanval op de weekvijand, van wie dan ook en ook van de verrader zelf,
  doet 0 schade. Alleen mogelijk als er een weekvijand actief is. Hook in `voerBamischijfAanval`.
- **Greep in de Vetpot.** 5 punten verdwijnen uit de Vetpot. Ze gaan nergens heen: punten naar de
  verrader zouden in de stand te zien zijn. Alleen mogelijk als de pot groot genoeg is. De punten gaan er
  pas af op het moment van de melding, niet bij de klik: anders verraadt de stand van de pot het exacte
  tijdstip.
- **Gerucht.** De verrader schrijft hooguit 140 tekens en de Kroket God plaatst het als gerucht dat door
  de frituur fluistert. Getoetst zoals het decreet: injectiepogingen geweigerd, Slack-menties eruit. Namen
  van leden mogen, zodat de verrader iemand erin kan luizen. Geen LLM nodig.

Het spoor (Claude's keuze): de melding van een sabotage komt niet direct, maar op het eerstvolgende hele uur
tussen 09:00 en 18:00. De groep krijgt zo een tijdvenster om op te puzzelen, geen exact moment. Ranzig vet
krijgt daarnaast een tweede melding op het moment dat een aanval erop stukloopt.

### Aanwijzingen

Woensdag en donderdag om 11:00, templated, geen LLM. Bronnen:

- het verschil sinds de trekking in `tellers.json` (deze week al een duel gewonnen, de weekvijand
  aangevallen, geofferd) en in `casinostats.json` (in het casino gespeeld; casino zit niet in de tellers);
- vaste feiten: rang, wel of geen verbond, wel of geen titel, weekstand boven of onder het midden.

Regel: een aanwijzing klopt altijd voor de verrader en is ook waar voor minstens één andere verdachte. Kies
bij voorkeur een aanwijzing die op 2 of 3 verdachten past. De twee aanwijzingen samen wijzen de verrader
niet uniek aan als dat te vermijden is; de sporen van de sabotages en de geruchten doen de rest. Bestaat er
geen geschikte aanwijzing, dan de beste die wel klopt.

### Stemming en onthulling

Vrijdag 09:00 komt er een stembord in het kanaal met een knop Stem, die een modal opent met de vastgelegde
verdachten, zonder jezelf. Niet `medeledenOpties`: die leest ballingen live weg, en dan ontsnapt een
verrader die midden in de ronde verbannen werd vanzelf. Iedereen behalve ballingen stemt, de verrader ook.
Een stem wijzigen kan tot 16:00. Het bord toont alleen hoeveel er gestemd hebben, niet op wie (`chat.update`).
De stemmer krijgt een ephemeral bevestiging.

Vrijdag 16:00 sluit de stemming. De verrader is ontmaskerd als hij strikt de meeste stemmen heeft;
gelijkspel of geen stemmen betekent dat hij ontsnapt.

| Uitkomst | Punten |
|---|---|
| goed gestemd | +3 per stemmer |
| verrader ontmaskerd | -5 voor de verrader, niet onder 0 (Claude's keuze) |
| verrader ontsnapt | +10, en +5 extra als het doel gehaald is |

De +10 en +15 liggen boven het plafond van +5 in `pasScoreAanMetCheck`; de bouwer kiest de boekingsroute.

Een ontsnapte verrader krijgt de titel **Meesterverrader** tot de volgende onthulling (nieuwe entry in
`TITELS`). Na de onthulling is alles openbaar: wie het was, het doel, welke sabotages op welk moment en of
het doel gehaald is. Pas dan mag het in `logGebeurtenis` met naam. De onthulling mag één LLM-call als kleur
gebruiken, met templated vangnet.

### Wat iedereen ziet tijdens een ronde

Iedereen krijgt in de App Home een kaart dat er een Rotte Kroket onder hen zit, met de fase (aanwijzingen
tot nu toe; op vrijdag de stemknop). De verrader ziet in die kaart daarnaast zijn doel, zijn resterende
sabotages en de knoppen. Home 2.0 neemt de klassieke bovenkant over via een regex
(`/^top_(kop|melding|extra|wie|voortgang|perkament)_/` in `bouwAppHome2Blocks`); de nieuwe groep moet daar
ook in.

## Geheimhouding (harde eis)

Tot de onthulling weet alleen `rottekroket.json` wie de verrader is. Niet in:

- het kanaal, ook niet indirect (een "u heeft gesaboteerd"-bericht hoort ephemeral of in de Home);
- `logGebeurtenis` (userId `null`, beschrijving zonder naam) en het weekoverzicht of de kroniek;
- `logAudit`, het dashboard, de testconsole en de statistieken;
- `console.log` en foutmeldingen in de containerlog;
- de systeemprompt en elke LLM-prompt (de Kroket God weet zelf niet wie het is en kan het dus niet
  verklappen);
- de puntenstand: tijdens de ronde boekt het spel niets op of af bij de verrader.

Sabotages gaan niet via `telActie`. Die voedt opdrachten, relikwieën, de Dubbele Korst en het seizoen, en
die sturen kanaalberichten die naar de verrader wijzen.

Jasper speelt mee. Het dashboard toont daarom alleen: aan/uit, ankermaandag, fase, aantal stemmen, eerdere
(onthulde) rondes en de knop "Trekking nu starten". Ook Claude noemt de verrader niet tegenover Jasper. Jasper kan `rottekroket.json` op de
server lezen; dat is aanvaard, net als bij `verborgenhand.json`.

Beheer: een knop "ronde afblazen" in het dashboard voor als er iets vastloopt. Afblazen zonder naam en
zonder punten (Claude's keuze).

## Verklikken

De Kroket God zet een Duitse vlag bij berichten die een ander lid beschuldigen (`VERKLIK_CUES`; woorden als
verrader, ontmasker, beschuldig). Tijdens een ronde is raden het spel, dus van de trekking tot vrijdag
16:00 staat die vlag uit (Claude's keuze).

## De aankondiging van 6.0

Het grote moment: op de dag van de deploy een gepland bericht (`geplandeberichten.json`, annuleerbaar,
zoals de V5.0-aankondiging) dat Kroketgod 6.0 en De Rotte Kroket aankondigt, de regels kort uitlegt en de
eerste ronde noemt. Het tijdstip spreekt Claude met Jasper af bij de deploy.

## Koppelpunten

- `lib/rottekroket.js` plus `lib/rottekroket.test.js`: verdachten, trekkingspool, keuze, doelenpool en doel-check,
  aanwijzingskeuze, stemtelling, uitbetaling, rondeweek-berekening, faselogica. Puur, met meegegeven klok
  en `rng`.
- `index.js`:
  - `registreerFeature({ naam: 'rotte kroket', state: ['rottekroket.json'] })`;
  - crons voor de momenten in de tabel, plus het uurlijkse moment voor uitgestelde sabotagemeldingen
    (of het bestaande minuutritme);
  - App Home-groep in `bouwAppHomeBlocks` en de regex in `bouwAppHome2Blocks`;
  - ranzig vet in `voerBamischijfAanval`, greep in de Vetpot via `loadVetpot`/`saveVetpot`;
  - knop- en modal-handlers (stem, sabotage, gerucht), met fouten via `meldFout`;
  - de verklik-uitzondering;
  - `meesterverrader` in `TITELS`;
  - instellingen, een kaart en de acties "Trekking nu starten" en "ronde afblazen" in het dashboard
    (`voerDashboardActie`, achter het Bearer-token zoals de andere schrijfacties);
- Een offline rooktest voor een hele ronde, met de klok-preload (`KROKET_STATE_DIR` en een vaste klok).
- Load-test en opstartcontrole groen.

## Aan de bouwer

- De teksten, in de stem van de Kroket God (plechtig, zoals de rest).
- De N's in de doelen en eventuele extra doelen.
- Welke aanwijzingstypen er precies komen, binnen de regel hierboven.
- Of de titel Meesterverrader een klein voorrecht krijgt.
- De exacte inhaallogica voor gemiste momenten.
