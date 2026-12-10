# Meme van de Dag: drempel en weekmaximum

Datum: 10 december 2026. Uitbreiding op `2026-12-10-meme-van-de-dag-design.md`.

## Waarom

Jasper wil dat de meme alleen komt als hij echt grappig is en er goed materiaal is. Liever een week zonder meme dan een flauwe. Hoe vaak en hoe streng stelt hij zelf in.

Nu komt er op elke werkdag met minstens 8 berichten een meme. Het model mag "geen" zeggen, maar alleen als niets grappig kan zonder iemand te kwetsen. Een flauw moment haalt het dus altijd.

## Aanpak

Overwogen:

1. **Drempel + maximum per week (gekozen door Jasper).** Elke werkdag om 15:30 kijken, alleen posten bij een cijfer boven de drempel en zolang het weekmaximum niet bereikt is. Het moment blijft vers en het wordt nooit te veel.
2. Alleen een drempel. Eenvoudiger, maar in een drukke grappige week kan hij dan vijf keer komen.
3. Beste van de week: dagelijks de beste kandidaat bewaren en op een vaste dag de allerbeste posten. Hoogste kwaliteit, maar het moment is dan soms dagen oud en er komt een wachtrij bij.

## Werking

1. **Weekmaximum eerst.** Telt de geplaatste memes van deze kalenderweek (maandag tot en met vrijdag, Amsterdamse tijd). Is het maximum bereikt, dan slaat hij de dag over zonder modelaanroep.
2. **Zoals nu:** kandidaten kiezen, het model kiest een moment en schrijft de tekst, de veiligheidskeuring keurt.
3. **Nieuw: de keurmeester.** Een aparte aanroep krijgt het gekozen moment (citaat, twee contextregels, aantal reacties en antwoorden) met de memetekst en het onderschrift, en geeft JSON terug: `{"cijfer": 1-10, "waarom": "..."}`. De prompt ijkt de schaal: een gewone werkdag is 4 tot 6, een 7 betekent dat collega's echt lachen, een 9 of 10 is legendarisch. Lage temperatuur. De invoer staat in een fence, net als de rest (prompt-safety.js).
4. **Te laag:** één nieuwe poging met een ander moment, waarbij de keuzeprompt hoort waarom de vorige niet doorging ("te flauw, cijfer 5"). Is die ook te laag, dan wordt de dag overgeslagen, met cijfer en reden op het dashboard en in het auditlog. Geeft de keurmeester geen bruikbaar antwoord, dan geldt de dag als overgeslagen (bij twijfel niet posten).

## Instellingen (dashboard, paneel Meme van de Dag)

- **Drempel:** soepel (6 of hoger), normaal (7 of hoger), streng (8 of hoger). Standaard normaal.
- **Maximaal per week:** 1, 2, 3 of 5 (5 is elke werkdag). Standaard 3.

## Knoppen

- **Meme nu maken** (hoofdkanaal) is Jaspers eigen keuze: geen drempel en geen weekmaximum, maar hij telt wel mee voor de week. De regel van één per dag blijft.
- **Proef in testkanaal** plaatst altijd, en zet het cijfer erbij met of hij bij de huidige drempel geplaatst zou zijn.

## Dashboardkaart

Per dag het cijfer. Overgeslagen dagen tonen de reden, bijvoorbeeld "te flauw (5, drempel 7)" of "weekmaximum (3 van 3)".

## Niet

- Geen wachtrij of "beste van de week".
- Het aantal reacties is geen harde drempel. De keurmeester ziet het wel en weegt het mee.

## Kosten

Hooguit twee extra modelaanroepen per werkdag (keurmeester, eventueel nog een keer na een tweede poging).

## Aan de bouwer

Waar de keurmeester precies in `maakEnPlaatsMeme` zit, de vorm van het record in `meme.json` (veld `cijfer`, `drempel`), en de namen van de instellingen (`memeDrempel`, `memePerWeek`). De meme van vandaag (10 dec, nog zonder drempel) telt mee voor het weekmaximum als de nieuwe versie deze week live gaat.
