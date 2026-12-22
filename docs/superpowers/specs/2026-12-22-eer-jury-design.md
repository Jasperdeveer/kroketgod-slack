# Eer-jury: daad, band en vondst

Goedgekeurd door de eigenaar op 22 december 2026 ("Jury en toon").

## Waarom

In december kregen 50 van de 78 eerbewijzen (64%) het oordeel "schraal". De jury vroeg alleen of er een daad in
de reden stond, terwijl het genootschap vaak eert met een grap, een compliment of een groet aan het verbond. De
Kroket God riep dat oordeel daarna om in het kanaal, dus een aardig gebaar eindigde in een sneer naar de gever.

## Doel

- Een grap of een warm woord telt net zo goed als een daad.
- Het kanaal maakt een gewone reden niet meer belachelijk.
- De gever hoort privé wat er ontbrak.

Geen doel: de punten per klasse, de daglimiet, de herhaalregel en de verbondsterugslag blijven zoals ze zijn.

## Ontwerp

1. De jury beantwoordt drie ja/nee-vragen in één aanroep:
   - **daad**: deed of doorstond de ander iets?
   - **band**: gaat het echt over die persoon, of over de band met de gever?
   - **vondst**: zit er een grap, beeld of woordspeling in? Alleen "kroket", hoofdletters of uitroeptekens telt niet.
   Vragen om punten, of dat de gever zelf iets wil, levert nergens een ja op.
2. Nul keer ja is `groet` (1-2 punten, de oude verdeling van `zwak`), één keer `degelijk`, twee of drie keer `sterk`.
3. Legendarisch blijft een aparte toets bovenop `sterk`, en blijft zeldzaam: er moet een daad zijn.
4. In het kanaal: bij `groet` geen woord over de reden. Bij de andere klassen noemt de aankondiging wat de Raad
   goed vond. Bij een herhaalde reden mag de spot blijven.
5. Privé aan de gever: bij `groet` een tip in plaats van een verwijt.
6. De hulpteksten zeggen niet langer "beschrijf de daad, niet het gevoel".

## Approaches

- **Jury en toon (gekozen).** Pakt beide oorzaken aan. Een eerbewijs levert gemiddeld iets meer op.
- **Alleen de jury.** Naar schatting blijft vier op de tien redenen onderaan, en die krijgen dan nog de sneer.
- **Alleen de toon.** Kleinste ingreep, maar grappen en complimenten blijven laag scoren.

Eén cijfer of klasse laten kiezen is al twee keer bijgesteld (september, oktober) en bleef scheef. Losse
ja/nee-vragen zijn betrouwbaarder en leveren meteen op wát er goed was.

## Klaar als

- De nieuwe jury de decemberredenen heeft gewogen, en de uitkomst naast de oude ligt (zie IJking).
- Unit-tests en rooktests groen zijn.
- De eigenaar akkoord is met de deploy.

## IJking (22 december)

36 van de 78 redenen gewogen met het echte model, op dezelfde redenen als de oude jury:

| | oud | nieuw |
|---|---|---|
| onderaan (`zwak` / `groet`) | 25 | 13 |
| degelijk | 9 | 11 |
| sterk | 1 | 12 |
| legendarisch | 1 | 0 |
| verwachte punten per eerbewijs | 1,7 | 2,2 |

- Negen van de 36 zijn met de hand gekozen lastige gevallen, dus dit is geen zuivere steekproef.
- De laatste aanscherping (een compliment telt ook als er "puntje" bij staat) is op zes redenen nagemeten.
- Gestopt omdat Groq voor gpt-oss-120b 100 aanvragen per dag en 10 per minuut toestaat, en de bot die limiet deelt.
  Een volgende ijking dus gespreid over dagen, of met een eigen sleutel.
