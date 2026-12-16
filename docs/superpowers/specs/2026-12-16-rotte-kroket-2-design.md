# De Rotte Kroket 2: snippers, inzet en de keuken

16 december 2026. Status: goedgekeurd door Jasper. Nagelezen door een tweede lezer die de code erbij had.

Vervolg op `2026-12-04-rotte-kroket-design.md`. Wat hier niet staat, blijft zoals het daar staat.

## Waarom

De hints zijn droog en herhalen zich. Een lid zei na de tweede ronde: "dat was vorige keer ook al de hint, wat
hebben we daar nou aan". Jasper wil hints die gesprek losmaken, waarbij altijd meerdere verdachten overblijven, een
verrader die vanuit De Tempel dingen kan organiseren en saboteren, en een stemming waarbij je moet samenwerken.

Oorzaken in de code:

- `kiesAanwijzing` kiest uit zeven feiten, met een vaste volgorde, en neemt het feit waar de minste verdachten op
  passen. Er bestaan maar vier titels, dus zodra de verrader er een draagt, wint dat feit bijna altijd. Eerdere
  rondes tellen niet mee.
- De keuze mag terugvallen op een groep van één. Dan is het spel op donderdagochtend uit.
- De hint noemt geen namen. Wie iets wil afleiden, moet eerst opzoeken wie een titel heeft.
- De verrader heeft drie knoppen en mag er één per dag gebruiken.

## Doelen

- Na elke hint is er iets te zeggen in het kanaal, en iemand liegt.
- Er blijven altijd minstens drie verdachten over, ook als iedereen eerlijk alles deelt.
- Alleen een groep die samen optrekt, ontmaskert de verrader.
- De verrader heeft elke dag een keuze te maken, vanuit De Tempel en net zo goed vanuit Slack.
- Dezelfde hintzin komt niet in twee rondes achter elkaar voor.

## Niet-doelen

- Geen eliminaties en geen nieuwe winkelitems.
- Geen extra LLM-aanroepen. Alle teksten zijn sjablonen; het dagquotum is de bottleneck.
- Geen ander weekritme. Dinsdag trekking, donderdag 15:00 onthulling.

## Anti-doelen

- De verrader, zijn handlanger of de vervalste hint lekt voor de onthulling uit: kanaal, log, dashboard, push, stand
  van de app, LLM-prompt, foutmelding of een Home die er anders uitziet. Jasper speelt mee.
- Iemand verliest punten zonder er zelf voor te kiezen. Enige uitzondering: de verrader die ontmaskerd wordt (-5).

## Besluiten van Jasper

1. Snippers: twee openbare hints met namen, plus voor elk lid een eigen ware snipper. De verrader krijgt een lege en
   moet liegen.
2. De verrader kan een handlanger werven, een hint vervalsen, een rot evenement uitroepen en een grotere sabotage doen.
3. Elke dag kunnen stemmen. Een goede stem is dinsdag 3 waard, woensdag 2, donderdag 1.
4. Eén stem per lid. Hij blijft staan en houdt de waarde van de dag waarop hij gezet is. Wisselen mag, maar kost
   opnieuw inzet en geeft de waarde van die dag.
5. Een stem kost vast 1 punt inzet.
6. Alleen een meerderheid ontmaskert. Bij een minderheid ontsnapt de verrader en krijgt hij de inzetten.

Alles wat niet uit deze besluiten volgt, is een voorstel van Claude.

## Aanpak

Drie manieren voor de hints, alle drie met een kring van drie (zie onder):

1. **Snippers (gekozen door Jasper).** Meeste werk, meeste gesprek.
2. Alleen openbare hints. Minder werk, maar er valt niets te delen.
3. Hints alleen na een daad van de verrader. Een stille verrader geeft dan een stille week.

## De kring van drie

Bij de trekking kiest de bot naast de verrader twee willekeurige andere verdachten. Die drie vormen de kring. De rest
heet buitenstaander. **Geen enkele ware hint of snipper noemt een lid van de kring.** Daarmee staat vast dat er drie
verdachten overblijven, welke informatie de groep ook combineert. De aankondiging zegt dat er altijd drie overblijven;
wie er in de kring zit, weet niemand, ook de verrader niet. De onthulling noemt de kring.

Het minimum gaat van vier naar vijf verdachten. Met vier is er maar één buitenstaander: die wordt woensdag al
vrijgesproken en dan valt er niets meer te delen.

## De hints

Woensdag 11:05 en donderdag 09:05, zoals nu. Een hint spreekt één buitenstaander vrij, met een alibi uit zijn echte
spel en de lijst van wie er nog over is:

> De frituur spreekt **Bravo** vrij.
> Bravo offerde sinds de trekking in het Vetbad. Wie offert, heeft een schoon geweten.
> Nog verdacht: Alfa, Charlie, Delta, Echo en Foxtrot.
> Eén hint per ronde kan vervalst zijn.

Het alibi is een waar feit over het vrijgesproken lid en zegt niets over wat de verrader wel of niet deed. De feiten
komen uit `rkFeiten` (duel, weekvijand, offer, casino, verbond, titel, plek in de stand), in de ware en de onware vorm,
aangevuld met tellers die de bot al bijhoudt (visioen, roof, bod op de veiling, gunst). Per feit en vorm minstens drie
zinnen. De bot onthoudt de laatste twaalf gebruikte zinnen in de state en slaat die over.

## De snippers

Vanaf woensdag 11:05 heeft elke verdachte een snipper: "Het is niet Delta." Regels:

- Een snipper noemt een buitenstaander, nooit degene die de woensdaghint volgens plan vrijspreekt en nooit het lid zelf.
- De buitenstaanders worden zo gelijk mogelijk verdeeld.
- Eén gewoon lid krijgt een aangebrande snipper: "Hier stond iets, maar het vet was te heet." Bij vijf verdachten is dat
  het lid voor wie niemand over is, bij zes of meer wordt het geloot. Zo is "de mijne was aangebrand" altijd een mogelijke
  leugen.
- De snipper van de verrader is leeg: "Verzin er zelf een. Aangebrande snippers bestaan ook."
- Hints en snippers liggen vast bij de trekking. Een vervalste hint verandert de snippers niet.

Donderdag spreekt de tweede hint iemand vrij die al op snippers stond. Wie dat woensdag al riep, blijkt dan te kloppen.
De verrader kan dat nadoen door even te wachten en een ander na te praten. Wie alle snippers naast de hints legt, kan
een vervalste hint soms herkennen. Dat mag: het beloont delen, en de kring van drie blijft heel.

## Eén knop, voor iedereen gelijk

De Rotte Kroket-kaart in de Home (Slack en De Tempel) is voor elk lid hetzelfde, met twee knoppen: **🥀 Uw snipper** en
**Wijs de verrader aan**. Ze staan ook onder de berichten in het kanaal. "Uw snipper" opent een venster:

- een gewoon lid ziet zijn snipper;
- de verrader ziet zijn opdracht, zijn lege snipper en daaronder zijn keuken;
- wie een deal kreeg of handlanger is, ziet dat onder zijn snipper.

De knop staat er vanaf de trekking. Voor woensdag 11:05 zegt het venster dat de snipper nog in het vet ligt; de keuken
werkt dan al. De sabotageknoppen op de Home van de verrader verdwijnen. Wie over een schouder meekijkt of een scherm
deelt, ziet aan de Home niets.

**De verrader hoort zijn rol in dit venster.** De aankondiging zegt: "Open uw snipper. Eén van u leest daar slecht
nieuws." De aparte fluistering aan de verrader vervalt. Wie zijn venster nog niet opende, krijgt bij zijn eerstvolgende
bericht één herinnering, voor iedereen dezelfde tekst. Zo ontvangt de verrader nooit iets wat een ander niet krijgt.

## De keuken

De verrader heeft per ronde **6 bederf** en mag twee dingen per dag doen, tot donderdag 14:00. Dit vervangt de oude
grens van drie sabotages en één per dag.

| Actie | Bederf | Hoe vaak | Wat er gebeurt |
|---|---|---|---|
| Ranzig vet | 1 | | zoals nu |
| Greep in de Vetpot | 1 | | zoals nu, 5 punten |
| Gerucht | 1 | | zoals nu |
| Handlanger werven | 1 | 2 aanbiedingen | zie onder |
| Hint vervalsen | 2 | 1 | zie onder |
| Rot evenement | 2 | 1 | zie onder |
| Grote sabotage | 2 | 1 | zie onder |

Meldingen in het kanaal komen op het eerstvolgende hele uur, zonder naam, zoals nu. Na een klik verandert alleen het
venster van de verrader; zijn Home blijft gelijk.

**Handlanger werven.** De verrader kiest een verdachte. Op het hele uur meldt de Kroket God in het kanaal: "Onder één
snipper ligt een deal. Kijk of het de uwe is." Het gekozen lid krijgt niets persoonlijks; hij vindt de deal in zijn
venster. De deal: ontsnapt de verrader, dan deelt u de inzetten met hem; wordt hij ontmaskerd, dan kost het u 3 punten.
Het lid hoort niet van wie de deal komt, ook niet na ja. De verrader ziet ja, nee of nog geen antwoord, en mag een
openstaande deal intrekken voor een tweede poging. Donderdag 12:00 vervalt een open deal. De handlanger mag één keer
zelf ranzig vet, een greep of een gerucht gebruiken, zonder bederf. Verklikken doet hij gewoon in het kanaal.

**Hint vervalsen.** De verrader kiest wie de eerstvolgende hint vrijspreekt, ook zichzelf. De hint ziet er hetzelfde
uit, met een waar alibi over dat lid. De echte hint van dat moment vervalt. Kan niet als de lijst "Nog verdacht"
daardoor onder drie komt, en niet voor wie al is vrijgesproken.

**Rot evenement.** De verrader kiest een heel uur (woensdag 10:00 tot en met 16:00, donderdag 10:00 tot en met 13:00)
en een van drie aankleedvormen: Gratis Vetronde, Heilige Proeverij of Verloting van de Laatste Kroket. De Kroket God
roept het uit met een knop "Doe mee", die 30 minuten open staat. De tekst waarschuwt: "Gratis is zelden gratis." Bij het
sluiten krijgt elke deelnemer 2 punten, behalve één geloot lid: die trekt de rotte kroket en verliest er 3 (niet onder
0). Met minder dan drie deelnemers krijgt niemand iets. De verrader mag meedoen en loot eerlijk mee.

**Grote sabotage.** De verrader kiest er een: het casino twee uur dicht, twee uur dubbele winkelprijzen of een omgekeerd
uur. Alleen het effect van de regisseur wordt hergebruikt (`dicht`, `inflatie`, `omgekeerdUur`, met de bestaande
dagplafonds), niet zijn aankondiging, want die schrijft een auditregel en roept de LLM aan. Het effect gaat pas in op
het hele uur, samen met de melding. Loopt er dan een effect dat botst (casino: `dicht`, `hogeTafel`, `goudenUur`,
`omgekeerdUur`; winkel: `inflatie`, `uitverkoop`; duel: `duelverbod`, `omgekeerdUur`, `goudenUur`, `dicht`), dan schuift
het een uur op, tot uiterlijk donderdag 14:00. De laatste twee horen bij het duel, omdat een omgekeerd uur ook in het
casino geldt: een gouden uur zet het daar uit, en in een dicht casino valt er niets om te keren.

## Doelen van de verrader

Naast de drie bestaande doelen:

- werf een handlanger;
- zorg dat minstens drie leden meedoen aan uw rotte evenement;
- zorg dat een onschuldig lid bij de onthulling minstens twee stemmen heeft.

Niet twee rondes achter elkaar hetzelfde doel.

## Stemmen

Het stembord gaat open bij de trekking en sluit donderdag 15:00. Stemmen mogen de verdachten van deze ronde.

- **Waarde.** Een stem van donderdag is 1 waard, van woensdag 2, van dinsdag of eerder 3.
- **Inzet.** Elke keer dat u een stem zet of wisselt, gaat er 1 punt in de pot. Het venster toont dat vooraf. Wie 0
  punten heeft, stemt gratis: elke stem is nodig.
- **Nodig.** Meer dan de helft van de andere verdachten moet de verrader aanwijzen: `floor((n - 1) / 2) + 1`. Met vijf
  of zes verdachten zijn dat 3 stemmen, met zeven of acht 4. Dat aantal staat vanaf de trekking op het bord. Niet
  stemmen helpt dus de verrader.
- **Tussenstand.** Dinsdag en woensdag 17:00 en donderdag 12:00: hoeveel stemmen elke naam heeft en hoeveel er nodig
  zijn, niet wie er stemde. Bij minder dan drie stemmen staat er alleen hoeveel er gestemd hebben.
- **Openlijk stemmen.** In het stemvenster staat een vinkje "Zet mijn stem in het kanaal". Dan meldt de Kroket God:
  "Alfa wijst openlijk Delta aan." Zo kun je anderen meekrijgen. De verrader kan het ook.

## Punten

| Wie | Ontmaskerd | Ontsnapt |
|---|---|---|
| Stemde op de verrader | inzet van die stem terug, plus 3, 2 of 1 | inzet kwijt |
| Stemde op een ander | inzet kwijt | inzet kwijt |
| Verrader | -5 | 5, plus alle inzetten |
| Verrader met handlanger | -5 | 5, plus de helft van de inzetten (naar boven afgerond) |
| Handlanger | -3 | de andere helft |
| Verrader die zijn doel haalde | niets extra | 5 erbij |

- Nooit onder nul. Wat bij een ontmaskering in de pot overblijft, gaat naar de Vetpot.
- De vaste 10 punten voor ontsnappen vervallen; de inzetten komen ervoor in de plaats. De +3 voor wie goed stemde terwijl
  de verrader ontsnapt, vervalt ook.
- Was de verrader tijdens de ronde op een controlemoment afwezig of verbannen, dan speelt hij niet meer mee, zoals nu. Hij
  krijgt en verliest niets. Haalt de groep de meerderheid, dan wordt gewoon uitbetaald; anders krijgt iedereen zijn inzet
  terug. Voor de handlanger geldt hetzelfde: hij valt af, en de verrader krijgt dan alle inzetten.
- Bij afblazen krijgt iedereen zijn inzet terug.

## De onthulling

Zoals nu, met erbij: hoeveel stemmen er nodig waren, de kring, de vervalste hint, de handlanger, hoeveel deals er zijn
geweigerd (zonder namen), het evenement en alle snippers op een rij. Aan dat lijstje ziet iedereen wie er loog.

## Geheimhouding

Rol, kring, snippers, deals, handlanger, vervalste hint en organisator staan tot de onthulling alleen in
`rottekroket.json`. Dat bestand gaat mee in de nachtelijke back-up. Wie op de server of in de back-up gaat zoeken, kan
het dus vinden; het komt nooit vanzelf in beeld. Dat was al zo.

- Geen ephemeral, push of postvakbericht dat maar één lid krijgt vanwege zijn rol. Een ephemeral blijft namelijk zeven
  dagen met id en tekst in `appberichten.json` staan, en de mislukte push daarbij logt het id.
- `lib/apppush.js` logt bij een mislukte push voortaan geen id meer.
- Alle Rotte Kroket-knoppen en vensters gaan langs `rkKnopBody` en `rkFluister`, want de gewone foutpaden loggen een
  bijnaam of id.
- De fluisterfunctie van De Tempel wordt niet gebruikt: die toont de eigenaar wie er fluisterde.
- Het dashboard toont na de onthulling ook de handlanger, verder niets nieuws.

## Invoering

- Live zetten als er geen ronde loopt, dus na de onthulling van donderdag 17 december, 15:00. Treft de code toch een oude
  ronde (zonder kring), dan voert hij alleen nog de onthulling uit volgens de oude regels.
- Met het anker op 14 december is de volgende trekking dinsdag 29 december. Eerder kan ook: met het anker op 21 december,
  of met de knop Nu trekken in het dashboard.
- Met de hand trekken kan voortaan tot woensdag 11:00, want daarna komt er die woensdag geen hint meer.
- Bouwen vanaf `zonder-slack` (962dff8, de live code). De regel van 8.000 tekens gaat bij de deploy opnieuw mee.

## Bouw

- `lib/rottehints.js` (nieuw, puur): kring, snippers, vrijspraak, alibizinnen en het geheugen daarvan.
- `lib/rottekeuken.js` (nieuw, puur): bederf, daggrens, toetsing van elke actie, deal, evenement, botslijst.
- `lib/rottekroket.js`: klokstappen voor de tussenstanden en het begin en einde van het evenement, stemmen met inzet en
  de nieuwe uitslag.
- `index.js`: de koppeling, het ene venster, de meldingen.

Tests die er zeker moeten zijn:

- over duizend willekeurige rondes met 5 tot 12 verdachten noemt geen ware hint of snipper iemand uit de kring;
- "Nog verdacht" wordt nooit korter dan drie, ook niet met een vervalste hint;
- de inzetten tellen op: wat er de pot in ging, komt er precies uit, ook na wisselen, afblazen, een stem zonder punten
  en een uitgevallen verrader of handlanger;
- dezelfde ronde met een andere verrader geeft voor alle andere leden precies dezelfde berichten, Homes, pushes en logs
  (de oude lekscan zoekt naar de naam van de verrader, en die staat nu terecht onder "Nog verdacht" en in de
  tussenstand);
- een dubbele tik, een dubbelklik of een herstart midden in het evenement of de onthulling betaalt één keer uit.

Deze tests eisen nu nog sabotageknoppen op de Home van de verrader en gaan mee: `rotte-kroket.js`, `app-stand.js`,
`app-vangnet.js`, `stand-app-breed.js`.
