# De Emojigieterij: de Kroket God maakt Slack-emoji op verzoek

Ontwerp, 10 december 2026. Branch `kroket-emoji`, vanaf `rottekroket` (e01f8d6).

## Waarom

Het genootschap heeft zeventien eigen Slack-emoji (`lib/emojireacties.js`, `EIGEN_EMOJI`). Ze zijn gemaakt van zinnen die de groep zelf vaak zegt, in een vaste werkwijze (de skill "meme-stickers-emoji", 8 december). Leden willen er meer. Met deze functie vraagt een lid de Kroket God om een nieuwe emoji van een eigen zin. De bot maakt de GIF in dezelfde stijl als de set, en een mens voegt hem daarna zelf toe in Slack.

De bot kan een emoji niet zelf toevoegen. `admin.emoji.add` werkt alleen voor beheerders van een Enterprise Grid-organisatie. De onofficiële webroute met de sessietoken van de eigenaar valt af, omdat die te riskant is.

## Wat de eigenaar besliste

- **Invoer**: de letterlijke zin. `/kroketgod emoji dit gaat naar HR`. De zin is de grap; de Kroket God kiest alleen de vorm.
- **Wie**: alle leden. Buitenstaanders krijgen zoals overal `NIET_BESCHIKBAAR`.
- **Kosten en limiet**: 1 per dag per lid, 3 kroketpunten.
- **Stijl**: aansluiten bij de set van de zeventien (zie "De stijl"). Alle twaalf genres in de eerste versie.
- **Genre**: kiest altijd de Kroket God, niet het lid.
- **Eigen lijst**: verschijnt de voorgestelde naam later echt in Slack, dan neemt de bot hem pas op in de eigen lijst na een OK van de eigenaar op het dashboard.

## Doelen

- Een lid krijgt binnen enkele seconden een GIF van 128×128, kleiner dan 128 KB, die eindeloos herhaalt, met een voorgestelde naam en een downloadlink.
- De GIF lijkt op de zeventien: de zin woord voor woord, groot en leesbaar, dan een kort grapje, dan een pauze.
- Opeenvolgende emoji verschillen van elkaar (ander genre).
- Gratis en voorspelbaar: geen LLM-aanroep, geen beeld-AI, geen dagbudget.

## Wat het niet is (non-goals)

- De bot voegt geen emoji toe aan Slack en probeert dat ook niet.
- Geen AI-beeld (Workers AI of Gemini). Dat kan geen strakke tekst, levert elke keer een andere stijl en kost het beeldbudget van de visioenen.
- Geen WhatsApp-stickers (WebP 512), geen doorzichtige achtergrond, geen vrije omschrijving die de Kroket God zelf tot een zin maakt.
- Het lid kiest geen genre. Een genrewoord in de zin is gewoon een woord van de zin.

## Wat het nooit mag worden (anti-goals)

- Een emoji met de echte naam van een collega erop. Een emoji is zichtbaar voor de hele werkruimte, ook voor de 127 collega's buiten het genootschap, en R2 is openbaar.
- Een kanaal vol emoji-berichten. Het antwoord gaat alleen naar de aanvrager.
- Een emoji die er anders uitziet dan de set: netjes, gelijkvormig, of met afgekapte woorden.

## Beperkingen

- Node 20, Bolt, Docker op jsprsuperserver (`compose.yml`, `node:20-bookworm-slim`, 800 MB). Geen Python in de image.
- Tekenen met wat er al is: `@resvg/resvg-js` 2.6.2 en `gifenc` 1.0.3. Geen nieuwe npm-afhankelijkheden.
- De repo is publiek: geen echte namen, Slack-ids of tokens in code, tests, commits of plaatjes.
- De systeemprompt (`lib/systeemprompt.js`) zit tegen Groqs plafond van 8.000 tokens. Deze functie voegt daar niets aan toe.
- DM's staan sinds juni uit en de bot heeft geen `im:write`. Berichten aan één lid gaan als ephemeral in het kanaal (alleen `chat:write`). Ephemerals verdwijnen als de gebruiker Slack herlaadt.
- De bot heeft `emoji:read` (`client.emoji.list`, al gebruikt door de gokkast in `casinoPlaatjes`).
- Beelden komen op Cloudflare R2 (`lib/r2.js`, `zetOpR2`). De bucket is openbaar.
- `deploy.sh` kopieert `lib/*.js` en `fonts/*` (alleen bestanden, geen submappen). Een nieuwe map moet erbij in `deploy.sh`.
- Invoer van `/kroketgod` gaat in `voerKroketCommandoUit` door `vervangNamen` (voornaam wordt bijnaam). De emoji-tak gebruikt de **ruwe** `command.text`, anders staat er een bijnaam in de zin die het lid niet typte.

## De stijl: twaalf genres

Bron: de skill "meme-stickers-emoji" en de twaalf originele GIF's (`~/Downloads/slack/`, alleen op de Mac van de eigenaar; contactvellen gemaakt op 10 december). Gemeenschappelijk:

- De zin in HOOFDLETTERS, **één woord tegelijk, groot in beeld**, elk woord 2 beelden van samen 250 tot 400 ms (het tweede beeld licht anders: een tikje groter, verschoven of geflikkerd, zoals in de originelen).
- Daarna **het grapje**: zo'n 6 tot 12 beelden van 80 tot 150 ms.
- Dan **een pauze** van 300 tot 900 ms op het laatste beeld.
- Totaal onder de 10 seconden (de originelen: 1,8 tot 5,7 s, 12 tot 20 beelden).
- Elk genre heeft zijn eigen achtergrond, lettertype, kleuren en tempo.
- Figuren: Fluent Emoji van Microsoft (MIT) en een getekende kroket met gezicht die in meer genres terugkomt.

| Sleutel | Genre | Woordbeeld | Grapje | Origineel |
|---|---|---|---|---|
| `windows` | Windows-foutmelding | Grijs venster "Fout" met blauwe titelbalk en ✕, het woord zwart en vet, knop OK, op teal bureaublad | Meldingen "Taak mislukt." stapelen zich op tot het scherm vol staat | nuttigbestede |
| `nieuws` | Breaking news | Wit woord (Anton) op een rode balk, blauwe schuine strepen erboven | "KRKT NIEUWS": nieuwslezer (Fluent 👨‍💼) naast een foto van de kroket met "VERDACHTE", balk "SPOEDBERICHT", lopende tekstregel onderin | naarhr |
| `vechtspel` | 8-bit vechtspel | Geel pixelwoord (Press Start 2P) met donkere rand op een zonsondergang in strepen, gras eronder | Levensbalken "VS", de Fluent 💪 stoot de kroket weg, balk loopt leeg, "K.O." | tavernehoekladen |
| `gameover` | Arcade GAME OVER | Groen pixelwoord (VT323) op zwart | "PUNTEN 09000" telt af, kroket valt om, rood "GAME OVER", "DOORGAAN? 9…0" | krokethaatmij |
| `neon` | Neonreclame | Roze neonwoord met gloed (Tilt Neon) op donker, rand van gele lampjes die om en om branden | Fluent 🎰 wiebelt en schudt | ffcasino |
| `wordart` | WordArt jaren 90 | Regenboogletters (Shrikhand) met diepe paarse schaduw op een teal dambord | De kroket met verveelde blik kantelt heen en weer | watplezier |
| `koortsdroom` | Koortsdroom | Witte druiplettters (Nosifer) met zwarte rand op een draaiende tunnel van gekleurde vierkanten | Fluent 👀, ✋ en 🥖 en de kroket draaien rond in de tunnel | watnouweer |
| `bewaking` | Bewakingscamera | Wit pixelwoord (VT323) op korrelig groengrijs beeld met scanlijnen, rode opnamestip | Rood kader "ONBEKEND" zoomt in op een figuur (Fluent 🧍 of 👤) | wiebenjij |
| `soap` | Zwart-wit soapdrama | Wit cursief schreefwoord (Playfair Display Italic) met zwarte rand, zwarte balken boven en onder, gestreepte achtergrond | Langzame inzoom op de kroket met hangende ogen, een traan rolt | nietzotriest |
| `presentatie` | Saaie presentatie | Donker vet woord (DejaVu Sans Bold) op een witte dia | Dia "Kwartaaloverzicht Q4", "dia 47 van 112", staafgrafiek en Fluent 👨‍💼; grijze tape met het eerste woord van de zin plakt alles dicht | shhhbenito |
| `paint` | MS Paint-kindertekening | Blauw woord (Comic Relief) met rode streep eronder op wit | Wiebelige tekening: poppetje zwaait, zonnetje, "hihi" (zoals de paardenstal en de "HI") | paardenstal |
| `zonnestraal` | Gekke kroket | Wit woord (Anton) met dikke zwarte rand onderin, over een kroket met kulogen en pootjes op een rood-gele zonnestraal | Inzoomen op de ogen, daarna laserogen | dameenjijnie |

De bouwer mag per genre details kiezen (precieze kleuren, aantal beelden, tempo), zolang het eerste woordbeeld herkenbaar op het origineel lijkt.

## Hoe het werkt

### Het commando

`/kroketgod emoji <zin>` in het besloten kanaal of via de App Home (het register maakt daar vanzelf een formulier van).

1. Buitenstaander: `NIET_BESCHIKBAAR` (al geregeld bovenaan `voerKroketCommandoUit`).
2. Functie uit via de instelling `emojiGieterij` (dashboard, standaard aan): een korte efemere melding.
3. Geen zin (`/kroketgod emoji`): de laatste emoji van dit lid nog eens (beeld, naam, link) plus een regel uitleg. Nog nooit een gemaakt: alleen de uitleg.
4. Zin toetsen (puur, zie hieronder). Afgewezen: een efemere melding in de stem van de Kroket God met de reden. Dat kost niets.
5. Al een emoji vandaag (`DAGLIMIETEN.emoji = 1`, Amsterdamse dag) of minder dan 3 punten: efemere melding, kost niets.
6. Is er al een verzoek van dit lid bezig, dan weigert de bot een tweede (dubbelklik in de Home).
7. Genre kiezen, naam voorstellen (met de bestaande namen uit `emoji.list`), GIF tekenen, op R2 zetten.
8. Pas als dat gelukt is: 3 punten eraf met `pasScoreAan(userId, -3)`, plus een neutrale regel in de weekgebeurtenissen, zoals de Aflatenhandel dat doet (`logGebeurtenis('winkel' of een eigen soort, userId, '<bijnaam> liet een emoji gieten (−3)')`), **zonder de zin en zonder de naam van de emoji** (keuze van de eigenaar). Daarna de daglimiet boeken en het voorstel vastleggen in `emojigieterij.json`.
9. Efemeer antwoord (alleen voor de aanvrager), met de vaste tekst in de stem van de Kroket God, zonder LLM:
   - een image-blok met de GIF (R2-URL; Slack speelt GIF's in een image-blok af);
   - de voorgestelde naam als code: `nuttigbestede`;
   - de downloadlink;
   - in één regel hoe toevoegen werkt: Emoji toevoegen, bestand kiezen, deze naam;
   - dat `/kroketgod emoji` zonder zin hem later nog eens laat zien.
10. Mislukt het tekenen of uploaden, dan een efemere foutmelding, geen kosten en geen limiet geboekt.

### De zin toetsen

- Na het weghalen van witruimte aan de randen: 1 tot 6 woorden, samen hoogstens 40 tekens, elk woord hoogstens 14 tekens.
- Toegestaan: letters (ook met accenten), cijfers en `: ! ? ' . , -`. Slack-opmaak (`<@…>`, `<#…>`, links), `:emoji:`-codes en andere tekens: afwijzen met uitleg.
- **Echte namen** (keuze van de eigenaar: "leden ruim"): afwijzen als de zin een naam van een lid uit `members.json` bevat: de voornaam, elk deel van de volledige `naam` (dus ook de achternaam), de volledige naam en de bijnaam. Telkens als heel woord of hele woordreeks, hoofdletterongevoelig, met accenten weggehaald. Ook korte voornamen tellen. Alleen `STOPWOORDEN` en tussenvoegsels (van, de, der, den, het, ter, ten, in 't…) tellen niet als naam. Collega's buiten het genootschap worden niet gecontroleerd: de mens die de emoji toevoegt, is daar de laatste controle. Gastnamen zoals Benito mogen; dat zijn verzonnen figuren.
- Tekst gaat altijd ge-escaped in de SVG.
- Een teken dat het lettertype van het genre niet heeft (geen tofu-blokjes): de bouwer kiest, bijvoorbeeld accenten weghalen voor de pixellettertypen. De diaeresis van "NÏE" in het origineel laat zien dat accenten waar het kan mogen blijven.

### Het genre kiezen

> **Vervangen door de AI-regisseur** (zie "Herziening: de AI-regisseur" onderaan). De eigenaar vond de keuze op trefwoord en volgorde onlogisch. Wat hieronder staat, blijft alleen als vangnet voor als het taalmodel uitvalt.

Puur en deterministisch, zonder LLM:

1. **Trefwoorden** in de genormaliseerde zin wijzen een genre aan. Voorbeelden (de bouwer vult aan): fout, mislukt, kapot, werkt niet → `windows`; hr, nieuws, schandaal, verdacht → `nieuws`; klap, hoek, vecht, ko → `vechtspel`; haat, pech, verloren, punten → `gameover`; casino, gok, geld, jackpot → `neon`; plezier, gezellig, hoera, saai → `wordart`; wat, huh, raar, nou → `koortsdroom`; wie, onbekend, nieuw, camera → `bewaking`; triest, zielig, huil, drama → `soap`; vergadering, meeting, q4, shh, stil → `presentatie`; uur, tijd, cijfers met een dubbele punt, hihi → `paint`; meen, echt, serieus, nie → `zonnestraal`.
2. Een trefwoordgenre telt niet als het het genre van de vorige emoji was (over alle leden samen).
3. Geen bruikbaar trefwoord: het genre dat het langst niet gebruikt is (de laatste 12 keuzes staan in `emojigieterij.json`), bij gelijkspel het eerste volgens een hash van de zin.

### De naam

- Van de zin: kleine letters, accenten weg, alleen `a-z0-9`, woorden aan elkaar.
- Langer dan 20 tekens: eerst vulwoorden weg (de, het, een, dit, is, ook, weer, nou, toch, maar en dergelijke), dan afkappen op 20.
- Bestaat de naam al (in `emoji.list`, of eerder voorgesteld in `emojigieterij.json`), dan een cijfer erachter (`naarhr2`).
- `emoji.list` wordt 10 minuten gecachet, gedeeld met de gokkast. Faalt de aanroep, dan gaat het door zonder die controle.

### Eén tekenaar: `lib/memebeeld.js`

Tegelijk bouwt de sessie "Meme van de Dag" (branch `claude/meme-van-de-dag-0e5da3`, ook vanaf `rottekroket`) een dagelijkse meme-GIF. Die sessie maakt de gedeelde pure tekenaar `lib/memebeeld.js`: de genres, de tekst woord voor woord, de lettertypen en het coderen, met een formaat `'emoji'` (128×128, onder 128 KB). Afgesproken op 10 december: **er komt één tekenaar**. De Emojigieterij tekent niet zelf en raakt `lib/memebeeld.js`, `lib/casinobeeld.js`, `lib/vijandbeeld.js` en `fonts/` niet aan, behalve in overleg met die sessie.

Voorlopige API (die sessie legt hem vast in een overdrachtsnotitie):

- `GENRES`: de genresleutels, elk met een eigen lettertype, kleuren en tempo;
- `memeFrames({ genre, woorden, zaad, formaat })` → `[{ svg, ms }]`;
- `maakMemeGif(spec, { breedte, maxBytes, kleurtrappen })` → `{ buffer, breedte, hoogte, frames, bytes, kleuren }`.

De Emojigieterij bouwt voort op die branch. De genresleutels hieronder (`windows`, `nieuws`…) zijn werknamen: de echte komen uit `GENRES`. De eerste versie van de tekenaar heeft acht genres. De vier die de eigenaar daarnaast wil (`neon`, `koortsdroom`, `presentatie`, `zonnestraal`) zijn bij die sessie aangevraagd. Wat hieronder over de GIF staat, zijn de eisen van de Emojigieterij aan de tekenaar.

### De GIF

- Elk genre is een functie in de tekenaar die een film geeft: een lijst `{ svg, ms }` op 128×128, net als `vijandbeeld.js` en de casinofilms.
- Tekenen gebeurt direct op 128 px (`fitTo` breedte 128), niet groot en dan verkleinen.
- Woorden passen altijd: lettergrootte naar lengte, en voor lange woorden `textLength` met `lengthAdjust="spacingAndGlyphs"` (getest op 10 december: resvg 2.6.2 drukt het woord in de breedte samen).
- Toeval (korrel, kruimels, tunnelkleuren) komt uit een vast zaad van de zin, zoals `zaad()` in `vijandbeeld.js`: dezelfde zin geeft dezelfde GIF, en de tests zijn stabiel.
- Coderen met gifenc, één gedeeld palet over alle beelden, **eindeloos herhalen** (gifenc `repeat: 0`). `naarGif` in `lib/casinobeeld.js` speelt één keer af (`repeat: -1`) en kent geen kleurenaantal; de bouwer breidt hem uit met opties (`herhaal`, `kleuren`, lettertypen) of schrijft een zusje. De casino- en weekvijand-GIF's mogen niet veranderen.
- **Onder 128 KB**: past het niet, dan opnieuw met minder kleuren (255, 128, 64, 32), daarna met de helft van de grapbeelden. Past het dan nog niet, dan geldt het als fout (stap 10). In de tests moet elk genre met de langst toegestane zin onder de 120 KB blijven.

### Lettertypen en figuren

Deze horen bij de tekenaar (sessie "Meme van de Dag"). Die heeft al Anton, Comic Relief, DM Serif Display Italic, Press Start 2P, Shrikhand, Silkscreen en VT323 in `fonts/`, met OFL-licenties. Wat volgt, was het oorspronkelijke voorstel en dient nu als lijst van wensen:

- **Lettertypen** in `fonts/`, uit github.com/google/fonts (OFL), met hun `OFL.txt`: Anton, Press Start 2P, VT323, Tilt Neon, Nosifer, Playfair Display Italic, Shrikhand, Comic Relief. DejaVu Sans Bold is er al. De emojimodule laadt zijn eigen lijst (resvg `fontFiles`, `loadSystemFonts: false`), naast die van `casinobeeld.js`. Playfair Display staat er alleen als variabel lettertype; de bouwer kijkt of resvg de cursieve versie goed tekent en kiest anders een andere schreefletter.
- **Fluent Emoji**, de 3D-PNG's (256×256) uit github.com/microsoft/fluentui-emoji, MIT, met hun `LICENSE`: man op kantoor 👨‍💼, gespierde arm 💪, gokkast 🎰, ogen 👀, opgestoken hand ✋, stokbrood 🥖, staande persoon 🧍 (of silhouet 👤). Samen ruwweg 0,5 tot 1 MB. Ze komen in een nieuwe map (voorstel `beelden/fluent/`), die `deploy.sh` moet meenemen. Ze gaan als `data:`-URL in de SVG, net zoals de gokkast de Slack-emoji inleest.
- **De kroket** wordt in SVG getekend, in de stijl van de originelen: goudbruine capsule met verloop en kruimelstippen, met een paar gezichten (verveeld, verdrietig met traan, kulogen, bang). Eén tekenfunctie, die meer genres gebruiken.

### Wat er bewaard wordt

`emojigieterij.json` (state, via `registreerFeature`):

- `laatste`: per lid de laatst gemaakte emoji `{ zin, naam, genre, url, ts }`, voor `/kroketgod emoji` zonder zin.
- `voorstellen`: lijst van `{ id, zin, naam, genre, url, doorId, ts, status }`, de nieuwste 60. Status `voorgesteld`, `gevonden` (de naam staat in Slack) of `opgenomen`.
- `genres`: de laatste 12 gekozen genres.

`eigenemoji.json`: de emoji die de eigenaar heeft opgenomen, `{ naam, zin, betekenis, ts }`.

Op R2 komen de GIF's onder `emoji/` met een willekeurig stuk in de sleutel (`emoji/<naam>-<8 tekens>.gif`), zonder lifecycle-regel. Klein genoeg om te laten staan. De eigenaar kan er later een regel op zetten.

### De eigen lijst, na OK op het dashboard

- Een nieuwe dashboardkaart "Emojigieterij" toont de voorstellen: voorbeeld (R2-URL), zin, naam, genre, door wie (bijnaam), datum en status.
- Bij het openen van de kaart vraagt de server `emoji.list` op (dezelfde cache) en zet voorstellen waarvan de naam bestaat op `gevonden`. Er is geen cron voor nodig.
- Heeft de mens een andere naam gekozen bij het toevoegen, dan kan de eigenaar die naam bij het voorstel invullen. De server controleert of hij in `emoji.list` staat.
- Bij `gevonden`: een veld "betekenis" (voorgevuld met "de zin ...") en een knop "Opnemen in de eigen lijst". Dit is een schrijfactie, dus achter het bestaande Bearer-token. Opnemen schrijft naar `eigenemoji.json` en zet de status op `opgenomen`. Er is ook een knop om een opgenomen emoji weer te verwijderen.
- `lib/emojireacties.js` krijgt de opgenomen emoji als extra invoer, puur, zonder eigen I/O:
  - **reactieregel**: staat de zin van de emoji (genormaliseerd, hele woorden) in een bericht, dan is dat een zachte regel met kans 0,6, ná de vaste `REGELS`;
  - **slimme laag**: een extra klasse met de betekenis van de eigenaar in het palet;
  - **schrijven**: `kiesSchrijfEmoji` en `schrijfTipRegel` kennen hem, met de zin en de betekenis.
  - De vaste zeventien in `EIGEN_EMOJI` blijven zoals ze zijn.

### Register en uitleg

- `lib/commandoregister.js`: `{ cmd: 'emoji [zin]', uitleg: 'de Kroket God giet uw zin in een eigen Slack-emoji (3 punten, 1×/dag)' }` in een passende categorie. De getallen komen uit de constanten, niet hardcoded.
- `DAGLIMIETEN.emoji = 1` in `lib/limieten.js`; de kosten als constante in de nieuwe module.
- `bekendeCommandoWoorden` kent `emoji`, zodat de commandoteller hem meetelt.

## Aanpakken die zijn overwogen

1. **Getekende genresjablonen in de bot (gekozen).** SVG per genre, resvg, gifenc. Er is alles al voor in huis (`vijandbeeld.js`, `casinobeeld.js`). Het is gratis en testbaar en lijkt het meest op de set. Nadeel: het meeste werk, twaalf genres met elk een eigen grapje, en zo'n 1,5 tot 2 MB aan lettertypen en plaatjes in de repo. De sjablonen komen in de gedeelde tekenaar `lib/memebeeld.js`, niet in een eigen kopie (zie "Eén tekenaar").
2. **Python met PIL, zoals de skill.** Dat is de werkwijze waarmee de set gemaakt is, maar dan moet Python in de Docker-image en komt er een tweede taal in de bot. Afgevallen.
3. **Workers AI-beeld met tekst eroverheen.** Dan maakt elk verzoek een ander soort plaatje, een volle foto wordt op 128 px een vlek, en het kost het dagbudget dat de visioenen nodig hebben. Afgevallen.

Het genre kiezen met een klein LLM is ook overwogen. De keten zit vaak tegen zijn dagquotum aan, en trefwoorden plus het langst-niet-gebruikte genre geven al genoeg variatie. Daarom zonder LLM.

## Keuzes van de bouwer (door mij ingevuld, de eigenaar kan ze terugdraaien)

- Het antwoord is efemeer, met een R2-link. Niet in het kanaal en niet als DM.
- `/kroketgod emoji` zonder zin laat de laatste weer zien, in plaats van een plek in de App Home.
- Zinnen met echte namen van leden worden geweigerd.
- Kosten en limiet worden pas geboekt als de GIF er is.
- De instelling `emojiGieterij` (aan/uit) staat op het dashboard.
- De vaste teksten zijn zonder LLM.
- De naam van de functie: de Emojigieterij.
- De emoji-tak staat in `voerKroketCommandoUit` naast de vensters (invite, casino): na de controles op buitenstaanders, DM, kanaal, weekendrust en verbanning, en vóór de echo "uw verzoek is ontvangen". Hij werkt met de ruwe `command.text`, niet met `input`. De prompt-injectiecontrole die eerder komt, blijft gewoon gelden: een zin die op een injectie lijkt, wordt daar al afgewezen.
- Het rooktestharnas krijgt waar nodig een `respond` die ook blocks bewaart, zodat de rooktest het image-blok kan zien.
- Licentiebestanden staan plat in `fonts/` (zoals `OFL-anton.txt`), zodat `deploy.sh` ze met `fonts/*` meeneemt.

## Aan de bouwer gelaten

- Precieze kleuren, beeldaantallen en tempo per genre, binnen de tabel en de grenzen hierboven.
- De API van de pure module en hoe `naarGif` wordt uitgebreid.
- De volledige trefwoordenlijst en de vulwoorden voor de naam.
- De vorm van de dashboardkaart, binnen de stijl van `dashboard.html`.
- Welke Fluent-figuur waar precies komt.

## Klaar betekent

- Een pure, geteste module `lib/emojigieterij.js` (met `lib/emojigieterij.test.js`): zin toetsen, naam voorstellen, genre kiezen, state bijwerken. In de tests geeft elk genre van de tekenaar met formaat `'emoji'` een GIF van 128×128 die eindeloos herhaalt, onder 128 KB (in de tests onder 120 KB), korter dan 10 s.
- Aanhaking in `index.js`: commando, kosten, limiet, R2, efemeer antwoord, state, dashboard-API en -kaart, en de extra emoji in de emojilaag.
- `lib/emojireacties.js` uitgebreid met de opgenomen emoji, met tests.
- Een rooktest `scripts/rooktest/emojigieterij.js`: emoji maken (efemeer antwoord met beeld, 3 punten eraf), tweede keer dezelfde dag geweigerd, zin met een ledennaam geweigerd zonder kosten, zonder zin de laatste terug.
- `deploy.sh` neemt een eventuele nieuwe map met Fluent-PNG's mee (afstemmen met de tekenaar: wie ze toevoegt, regelt ook `deploy.sh`).
- `npm test` groen, een commit op `kroket-emoji`. Niet deployen of pushen zonder OK van de eigenaar.

## Overdracht voor de deploy

- Live draait `rottekroket` plus één ongecommitte regel uit de hoofdcheckout van de eigenaar (de profielprompt-substring van 8000). Die regel moet bij een deploy mee.
- De harnas-klokfix voor de rooktests (ad81f4b) zit niet in `rottekroket`. Zie de notitie `rooktests-testklok.md` in de gedeelde notitiemap.

## Herziening: de AI-regisseur (10 december 2026)

### Waarom
De eigenaar zag de eerste emoji en vond de stijlkeuze onlogisch. "Het vet spat" werd een Windows-foutmelding. Zijn wens: de stijl moet bij het thema van de zin passen, er mogen nieuwe stijlen bij komen, alles moet kunnen en hij wil elke keer weer verrast worden. Fouten mogen er niet in zitten. Hij koos de **AI-regisseur**, boven een AI-plaatje per zin en boven een mix van die twee.

### Hoe het werkt
1. Na het toetsen van de zin (en vóór het tekenen) vraagt de Kroket God een taalmodel om een **scène** die bij het thema van de zin past. Het model krijgt de zin, de bouwdoos en de laatste acht scènes, zodat het zich niet herhaalt. De opdracht is: verras, kies een onverwachte maar passende invalshoek, en blijf in memestijl.
2. Het model antwoordt met JSON in een vast schema. Elk veld is een keuze uit een vaste lijst, behalve twee: `idee` (één zin uitleg, alleen voor het dashboard) en `grapTekst` (hoogstens één kort woord in beeld).
3. Een pure module controleert elk veld. Een onbekende waarde gaat naar een veilige standaard en niet naar een fout. Een `grapTekst` met een ledennaam, opmaak of verboden tekens valt weg.
4. De tekenaar maakt de scène: de zin woord voor woord in het gekozen woordeffect, dan de grap, dan een slotbeeld, in een eindeloze lus van 128×128.
5. Het model zelf kiest wat bij de zin past. Kleine details krijgen elke keer een nieuw toeval (een zaad uit de zin plus een willekeurig getal). Dezelfde zin twee keer geeft dus twee verschillende emoji.

### De bouwdoos
- **Complete stijlen**: de twaalf genres uit de tabel hierboven. Het model kiest er een als die precies past, zoals breaking news bij "dit gaat naar HR".
- **Vrije scène**: het model stelt zelf samen:
  - een achtergrond (onder meer effen, verloop, zonnestraal, tunnel, sterren, tv-ruis, vaporwave-raster, regen, confetti, vlammen, golven, ruitjes, dia, nieuwsstudio, met twee kleuren);
  - een letter (uit `fonts/`);
  - tekst- en randkleur;
  - een woordeffect (pop, stuiter, wiebel, typemachine, glitch, neon, druip, zoom, schud, golf);
  - hoogstens drie figuren met plek en beweging;
  - of de kroket meedoet en met welk gezicht;
  - een grap voor het einde (onder meer laserogen, explosie, regen van een figuur, inzoomen, stempel, K.O., wegvliegen, omvallen, flits).
- **Figuren**: elke emoji uit Microsofts Fluent-set, plat ontwerp (MIT), dezelfde familie als de figuren in de originele set. Het model noemt een figuur met het emoji-teken zelf, bijvoorbeeld 🔥 of 💸. Een teken zonder bestand valt weg.
- De bouwdoos mag groeien: een nieuwe achtergrond, effect of grap is één object erbij. De validatie en de fuzztest pakken die vanzelf op.

### Geen fouten
- **Leesbaarheid.** Tekst en achtergrond moeten genoeg contrast hebben. Lukt dat niet met de kleuren van het model, dan wordt de tekst wit of zwart met een dikke rand.
- **Taalmodel valt uit.** Bij een time-out (20 s) of onbruikbare JSON neemt een lokale regisseur het over. Die kiest een thema uit de trefwoorden en stelt met het toeval een vrije scène samen. Er komt altijd een emoji.
- **Tekenen mislukt.** Faalt het tekenen of is de GIF te groot of te lang, dan volgt één nieuwe poging met een complete stijl. Pas als ook die faalt, komt de foutmelding, zonder kosten.
- **Fuzztest.** Een test tekent honderden willekeurige scènes en eist van elke GIF: 128×128, eindeloze lus, onder 125 KB, korter dan 10 s, en elk woord in beeld.
- **Prompt-injectie.** De zin gaat omheind als onvertrouwde data naar het model. Het antwoord is alleen JSON uit vaste lijsten, dus een kwaadaardige zin kan hoogstens een vreemde scène opleveren.
- **Wachten.** Het lid krijgt meteen een efemeer "de Kroket God stookt het vet op…". Het taalmodel en het tekenen samen duren tot een halve minuut.

### Wat er verandert aan het eerdere ontwerp
- De trefwoorden- en volgordekeuze is nu alleen het vangnet.
- Elk voorstel bewaart ook `idee` en de scène. Het dashboard toont het idee onder de zin.
- Per emoji is er één taalmodelaanroep (hoogstens één per lid per dag), op het niveau `slim` via `_draaiModellen`, met `valideer` zoals bij de Meme van de Dag.
- Nieuwe bestanden:
  - `lib/regisseur.js`: schema, prompt, controle, lokale regisseur; puur en getest;
  - `lib/scenebeeld.js`: de vrije scène tekenen, met de hulpjes van `lib/memebeeld.js`;
  - `lib/fluent.js` met de map `assets/fluent/`: de platte Fluent-SVG's met licentie en een index van teken naar bestand;
  - `deploy.sh` kopieert die map mee.

### Klaar betekent (aanvulling)
- De fuzztest is groen: elke willekeurige scène levert een geldige emoji.
- De rooktest dekt drie gevallen met een nep-taalmodel: een goede scène, onzin-JSON (de lokale regisseur neemt over) en een time-out.
- Een contactvel van twintig echte zinnen door de echte keten laat zien dat de stijl bij het thema past. De eigenaar ziet dat vel.

## Herziening 2: nieuwe stijlen (10 december 2026)

De eigenaar zag de demo van de twaalf stijlen en bevestigde de AI-regisseur. Daarna gaf hij aan dat er ook nieuwe stijlen bedacht mogen worden. Hij koos **allebei**: extra complete formats én soms een tekening die de AI zelf maakt.

### Tien nieuwe formats
Ze komen als complete stijlen naast de twaalf, in dezelfde memestijl: dikke letters met rand, felle kleuren, de kroket als hoofdpersoon en een grap aan het eind. Het zijn algemene formats, geen namaak van een bestaand merk of programma.

| Sleutel | Format | Beeld en grap |
|---|---|---|
| `weerbericht` | Weerbericht | Kaartje met zon en wolken en een temperatuur, de woorden als weertekst; aan het eind valt er frituurvet of iets uit de zin uit de lucht |
| `chat` | Chatgesprek | Telefoonscherm met chatballonnen, de woorden verschijnen als getypte berichten met "…aan het typen"; aan het eind "gelezen ✓✓" en een kroket die blokkeert |
| `match` | Datingmatch | Twee profielkaartjes (de kroket en een snack), de woorden op de kaart; aan het eind "IT'S A MATCH" met hartjes, of een veeg naar links |
| `tvshop` | Telewinkel | Glimmend product op een draaischijf, de woorden als aanbieding; aan het eind "BEL NU" en een korting die doorgestreept wordt |
| `scorebord` | Scorebord | Stadionscorebord met lampjes, de woorden in lichtletters; aan het eind "GOAL" met confetti |
| `wanted` | Wanted-poster | Oud papier met de kroket als boef, de woorden als misdaad; aan het eind een beloning en een stempel |
| `kassabon` | Kassabon | Een bon die uit de printer rolt, de woorden als artikelen met prijzen; aan het eind "TOTAAL" en een ondraaglijk bedrag |
| `horoscoop` | Horoscoop | Sterrenhemel met een sterrenbeeldkaart, de woorden als voorspelling; aan het eind een vallende ster |
| `filmposter` | Filmposter | Dramatische poster met spotlights, de woorden als titel; aan het eind "BINNENKORT" en sterren van recensenten |
| `rechtbank` | Rechtbank | Rechtersbank met een hamer, de woorden als vonnis; aan het eind valt de hamer met "SCHULDIG" |

### De AI tekent zelf
- In één op de vier emoji vraagt de Kroket God het taalmodel om zelf een tekening te maken: een SVG van 480×480 in de stijl van de set, zonder tekst. Dat gebeurt met een tweede vraag, ná de regie. De code beslist dat met toeval, niet het model.
- De tekening is het decor. De woorden, het woordeffect en de grap komen van de regie en de scènetekenaar. Zo blijft de tekst leesbaar en loopt de animatie altijd.
- **Strenge controle.**
  - Alleen eenvoudige vormen mogen erin (paden, rechthoeken, cirkels, ellipsen, lijnen, veelhoeken, groepen, verlopen), met een vaste lijst attributen. Scripts, links, afbeeldingen, `<use>`, stijlen, entiteiten en tekst gaan eruit.
  - Een tekening met te weinig of te veel vormen, te veel tekens, of die leeg of eenkleurig rendert, valt af.
- **Terugval.** Valt de tekening af, of antwoordt het model niet binnen 25 seconden, dan wordt het gewoon de scène uit de bouwdoos. Er komt altijd een emoji.
- Het dashboard toont bij elk voorstel of het een stijl, een scène of een tekening was.

### Wat er verandert
- De bouwdoos krijgt 22 complete stijlen: de 12 uit de set plus de 10 nieuwe.
- Nieuwe bestanden:
  - `lib/emojiformats.js`: de tien formats, in dezelfde vorm als de genres van `lib/memebeeld.js`;
  - `lib/tekening.js`: de tekenvraag, de controle en de keuring; puur, op de keuring met resvg na.
- `lib/memebeeld.js` krijgt alleen toevoegingen: `memeFilm` kan een genre-definitie van buiten aannemen, zodat de formats dezelfde filmmachine gebruiken.
- Wachttijd: met een tekening kan het tot ongeveer een minuut duren. Het lid ziet eerst "de Kroket God stookt het vet op…".

## Herziening 3: paneren, het ritueel en de spot-emoji (11 december 2026)

### Waarom
De eigenaar probeerde de proefversie in het testkanaal. Zijn oordeel: "het werkt wel, maar het moet leuker". Hij koos vier dingen:
- een leuker commando;
- een ritueel tijdens het wachten;
- een grappig scenario van de Kroket God met de maker erin;
- de Kroket God die de gieterij zelf gebruikt om iemand aan te pakken.

### Wat de eigenaar koos
1. **Commando `/kroketgod paneer <zin>`.** `emoji` blijft stil werken: het staat niet meer in de hulp of in teksten, maar geeft nooit een foutmelding.
2. **Wachtritueel.**
   - Het efemere wachtbericht verandert ongeveer elke 2,5 seconde: "Het vet borrelt…", "De ragout wordt gekneed…", "Het paneermeel valt…", "Sssss…".
   - Het eindantwoord vervangt het wachtbericht (`replace_original`).
   - Slack staat hooguit vijf antwoorden per response_url toe. Dat geeft: het wachtbericht, hooguit drie stappen en het eindantwoord.
   - De App Home krijgt geen ritueel, want die publiceert pas aan het eind.
3. **Scenario.**
   - Het eindantwoord krijgt een kort, grappig scenario van de Kroket God: één of twee zinnen, hooguit 240 tekens.
   - De maker is de hoofdpersoon. Hij wordt genoemd met zijn bijnaam.
   - Het scenario komt uit dezelfde regisseur-aanroep, in het nieuwe veld `verhaal`. Valt het model uit, dan komt het uit een lokaal sjabloon.
   - De naam staat alleen in de tekst, nooit in de GIF.
4. **Spot-emoji.**
   - De Kroket God giet soms zelf een emoji over het doelwit en plaatst die in het kanaal met een sneer erbij.
   - Aanleidingen: een zondebok-aanwijzing, een toegekende gele of rode kaart, en een casinoverlies op de maximale inzet.
   - Hooguit 2 per ISO-week, en nooit twee keer achter elkaar hetzelfde doelwit.
   - De naam staat alleen in het bericht, als bijnaam en zonder ping.
   - Tijdens de proef (`emojiVoorIedereen` uit) komt hij in het testkanaal, anders in het hoofdkanaal.
   - Op het dashboard staat hij aan of uit met `emojiSpot`. Standaard staat hij aan.

### Keuzes van de bouwer (door mij ingevuld)
- **Kans en plafond.** Bij elke aanleiding is de kans 40 %, binnen het weekplafond. Zo blijft het een verrassing.
- **Eén modelaanroep per spot-emoji.** Hij levert:
  - de scène;
  - de emojizin: hooguit 4 woorden, geen namen, door `toetsZin`;
  - de sneer: hooguit 200 tekens.
- **Valt het model uit,** dan heeft elke aanleiding een vaste zin ("ZONDEBOK!", "GEEL!", "HET HUIS WINT") met `lokaleRegie`, en een vaste sneer.
- **Een sneer uit het model gaat door de karaktercontrole** (`isUitKarakter`). Valt hij buiten het karakter, dan wordt het de vaste sneer.
- **Geen kosten en geen daglimiet** voor het lid. De spot-emoji komt niet als voorstel op het dashboard.
- **De spot-emoji respecteert de instellingen:**
  - stilmodus;
  - weekendrust, alleen voor het hoofdkanaal;
  - de schakelaar van de Emojigieterij.
- **Hij draait los van de aanleiding** (fire-and-forget). Het antwoord op de aanleiding wacht nergens op.
- **Tijdens de proef zonder bekend testkanaal-ID:** geen spot-emoji.
- **Alle tekst van het model (verhaal en sneer) gaat door een saneerder:**
  - geen vermeldingen, links, kanaal- of emoji-codes en backticks;
  - hooguit de afgesproken lengte.
- **Twee meegenomen herstelpunten uit de reviews:**
  - alle scènes lopen via `maakSceneGif`, zodat formats en toeval ook in productie werken;
  - `toetsZin` weigert een zin zonder letter of cijfer.

### Klaar betekent (aanvulling)
- `/kroketgod paneer` werkt in het kanaal, in het testkanaal en in de App Home. `emoji` werkt ook. De hulp noemt alleen `paneer`.
- De rooktest dekt het volgende:
  - het ritueel: hooguit 5 antwoorden, en het laatste vervangt het wachtbericht;
  - het verhaal noemt de bijnaam van de maker;
  - de spot-emoji bij elk van de drie aanleidingen;
  - het plafond van 2 per week;
  - niet twee keer achter elkaar hetzelfde doelwit;
  - de uit-schakelaar;
  - tijdens de proef komt hij in het testkanaal.

## Herziening 4: de AI tekent elke keer zelf (11 december 2026)

### Waarom
De eigenaar probeerde de scènes. Zijn oordeel: "het blijft hangen in vaste formats, het zou elke keer iets toepasselijks bij het thema moeten zijn". Zijn drie emoji van die ochtend volgden alle drie hetzelfde ritme:
- een groot woord na woord;
- een klein figuurtje;
- een stempel aan het eind.

Het thema zelf was nauwelijks te zien. Hij koos: **de AI tekent elke keer zelf**.

### Hoe het werkt
1. **Elke emoji krijgt een poging tot een eigen tekening.** De kans van één op vier (Herziening 2) vervalt.
2. **Twee modelvragen lopen tegelijk:**
   - de regie (Task 9): scène, idee en verhaal;
   - de tekening: een SVG van 480×480 die precies over de zin gaat.
   
   Zo duurt het niet langer dan de traagste van de twee. Deadlines: regie 20 s, tekening 25 s.
3. **De tekening is de hoofdrol, geen decor meer.**
   - Ze vult het hele beeld.
   - Het model markeert 1 tot 4 bewegende delen als `<g id="beweeg-<soort>-<n>">`. Er zijn zes soorten: `schud`, `stuiter`, `draai`, `puls`, `zweef` en `wiebel`.
   - Onze code animeert die delen in elk frame rond hun eigen, geschatte middelpunt.
4. **De tekst is een ondertitel** in een band boven of onder, zoals de regie kiest.
   - De woorden komen één voor één op. Daarna blijft de hele zin staan.
   - Aan het eind speelt de grap van de regie op de tekening.
   - De tekst komt uit onze code, dus hij is altijd leesbaar. De tekening zelf bevat geen tekst.
5. **Stijl van de tekening:**
   - een cartoon met dikke donkere contouren en warme kleuren, zoals de set;
   - de kroket of een frituurwereld mag erin;
   - geen merken, logo's of echte personen.
6. **Strenge controle,** zoals in Herziening 2: de whitelist-tokenizer en de keuring op 128 px, met minstens 6 kleuren en spreiding in helderheid. Valt de tekening af of komt ze te laat, dan wordt het de scène van de regie. Is die er ook niet, dan de lokale regie. Er komt altijd een emoji.
7. **De spot-emoji** (Herziening 3) gebruikt dezelfde tekenroute.

### Wat er verandert
- **Task 12** wordt de hoofdroute:
  - `TEKENING_KANS` vervalt;
  - de tekening-tak in `scenebeeld` maakt de tekening de held, met bewegende delen en een ondertitel;
  - index.js stelt de twee vragen tegelijk.
- **Stijlen, formats en scènes** blijven alleen als terugval.
- Het wachtritueel (Herziening 3) vult de wachttijd.

## Herziening 5: concept eerst, en de AI kijkt naar zijn eigen werk (11 december 2026)

### Waarom
De eigenaar zag de eerste AI-tekeningen live. Zijn oordeel: "de kwaliteit nog niet heel sterk, bij die set van 16 heb je echt veel beter je best gedaan, dit voelt als half werk". Dat klopt. Elk van de 16 eigen emoji heeft een concept dat de grap vertelt: een arcadespel met GAME OVER, een nieuwsuitzending met de kroket als verdachte, Windows-foutmeldingen, een kindertekening, een kwartaalpresentatie vol SHHH-stempels. De AI tekende in één keer een figuurtje met een rekwisiet, en de eis was alleen "past bij het thema". De eigenaar koos **concept + zelfkritiek**.

### Hoe het werkt
1. **Eerst een concept.** De tekenvraag vraagt om een herkenbare wereld of vorm die de grap vertelt, in de geest van de 16. Het model kiest die vrij; er is geen vaste lijst. Het antwoord begint met één regel `CONCEPT: …` en daarna de SVG. De tekening is gedetailleerd:
   - een achtergrond en decor met rekwisieten;
   - één duidelijke hoofdrolspeler met een expressief gezicht;
   - 60 tot 250 vormen, nog steeds in de huisstijl (dikke contouren, warme kleuren, geen merken, logo's of echte personen).
2. **De tekst staat ín de scène.**
   - Het model markeert één `<rect id="tekstvak">` op de plek waar tekst in die wereld hoort, zoals de nieuwsbalk, de foutmelding, het scorebord, het bord of de dia-titel.
   - Onze code zet de woorden daarin: geëscaped, passend gemaakt, met een letter uit de set die bij de wereld past.
   - Ontbreekt het tekstvak of is het onbruikbaar (te klein of buiten beeld), dan komt de ondertitelband zoals in Herziening 4.
3. **Zelfkritiek.**
   - Een tweede vraag krijgt de gerenderde tekening (PNG van 480 px), de SVG en de zin.
   - Het model beoordeelt: is het concept op 128 px meteen duidelijk, is de hoofdrol groot genoeg, klopt er iets niet.
   - Het geeft een volledige, verbeterde SVG terug. Die wordt alleen gebruikt als hij door de schoonmaak en de keuring komt. Anders blijft de eerste versie.
   - De zelfkritiek is uit te zetten met de schakelaar `emojiZelfkritiek` (standaard aan).
4. **Alleen op Gemini.** Het concept en de zelfkritiek draaien alleen op Gemini, vanwege het lange antwoord en het beeld als invoer.
   - Is Gemini er niet, dan tekent de keten zoals in Herziening 4.
   - Lukt dat ook niet, dan wordt het de scène van de regie.
   - Er komt altijd een emoji.
5. **De film.**
   - De woorden komen één voor één in het tekstvak. Daarna bewegen de `beweeg-`delen.
   - Een stempel of grap bedekt nooit de hoofdrol: hooguit 45 % van de breedte, in een hoek weg van het grootste bewegende deel. Een grap zonder stempel, zoals flits, schud of camera, mag altijd.
6. **Tijd.** De tekening mag tot ongeveer 30 seconden duren en de zelfkritiek tot ongeveer 20 seconden, met een totaal van hooguit 45 seconden. Dreigt het totaal te lang te worden, dan vervalt de zelfkritiek. Het wachtritueel spreidt zijn stappen over die tijd, nog steeds hooguit 3 stappen.
7. **Kwaliteitseis vóór livegang.**
   - Maak een contactvel van 12 zinnen: de 6 voorbeeldzinnen van 11 december en 6 nieuwe. Leg het naast de set van 16.
   - Minstens 9 van de 12 moeten een concept hebben dat op 128 px meteen te herkennen is.
   - De tekst bedekt nergens het gezicht van de hoofdrol.

## Herziening 6 (11 dec 2026): het resultaat publiek

De eigenaar: "het eindresultaat moet dus niet meer 'Only visible to you' zijn, maar gewoon door de kroketgod gestuurd worden."

- Een geslaagde nieuwe emoji (niet de herhaling zonder zin, niet een weigering of fout) zet de Kroket God zelf in het kanaal van het commando, via `chat.postMessage` met het bottoken. Geen username- of icon-override. Vanuit de App Home is dat het hoofdkanaal.
- Het bericht is voor iedereen geschreven: de maker staat bij zijn bijnaam (geen vermelding), daaronder de zin, de GIF, het verhaal, de voorgestelde naam met downloadlink en een regel hoe je hem toevoegt. Geen kostenregel en geen "Kwijt?". De pure bouwer is `publiekBericht` in `lib/emojigieterij.js`.
- De maker krijgt een korte efemere bevestiging (`bevestigTekst`: kosten, of "gratis en onbeperkt" in het testkanaal). Die vervangt het wachtbericht; in de App Home is ze het antwoord.
- Mislukt het posten met blokken, dan nog één keer alleen de tekst. Lukt het helemaal niet, dan krijgt de maker het volledige efemere antwoord zoals voorheen, met de M2-herhaling. Het totaal op de response_url blijft hooguit vijf.
- Geld- en slotvolgorde in `gietEmoji` zijn ongewijzigd. De proefpoort (`emojiVoorIedereen`) ook. Commando's kijken niet naar `stilModus`; een commando is een bewuste actie van een lid, net als bij de andere publieke commando-antwoorden.

## Herziening 7 (11 dec 2026): tekenen met Gemini 3.8 Flash, later posten

De eigenaar zag de proef met sterkere modellen (Task 17, ronde 2) en koos "3.8 Flash, later posten".
Gemini 3.8 Flash bedenkt duidelijk betere concepten (woordgrappen, de held in kostuum), maar doet er rond
100 s over waar de bot 30 s gaf, en is vaak overbelast. Daarom wacht de maker niet meer op het antwoord:
de Kroket God zet de emoji in het kanaal zodra hij klaar is (het resultaat is sinds Herziening 6 publiek).

Verloop:

1. `/kroketgod paneer <zin>`: dezelfde goedkope controles als nu (toets, uur, saldo, al bezig). Gaan die
   goed, dan meteen één efemeer bericht: `🫕 _Het vet stookt. Binnen een paar minuten zet de Kroket God uw
   emoji in het kanaal._` Geen ritueelstappen meer.
2. Het gieten loopt los van het commando door, ook vanuit de App Home (die anders minutenlang niets toont).
3. Concept en zelfkritiek met het tekenmodel van het dashboard, standaard `gemini-3.8-flash`, met ruime
   deadlines: concept 150 s, kritiek 90 s, het hele gieten hoogstens 5 minuten. De regie loopt zoals nu
   tegelijk via de keten.
4. Valt het tekenmodel uit (overbelast, dagquotum op, te laat), dan tekent `gemini-2.5-flash` met de
   deadlines van Herziening 5; lukt ook dat niet, dan de scène van de regie, zoals nu.
5. Staat de GIF op R2: betalen, vastleggen, het uur boeken en publiek posten (Herziening 6). De maker
   krijgt via de response_url de bevestiging, die het wachtbericht vervangt. Vanuit de App Home is het
   publieke bericht de bevestiging.
6. Mislukt alles, dan vervangt de foutmelding (niets afgeschreven) het wachtbericht. Geen kosten, geen uur.

Huishouding:

- Eén emoji tegelijk per lid, zoals nu. Hoogstens twee giet-taken tegelijk met het trage tekenmodel; een
  derde tekent meteen met 2.5 Flash.
- De afkoeltijd en de dagquotumbank gelden per sleutel én per model. Een 429 van 3.8 Flash zet die sleutel
  alleen voor 3.8 Flash uit, niet voor 2.5 Flash in de keten van de rest van de bot.
- Herstart de bot tijdens het gieten, dan is die emoji weg. Er is dan niets betaald en het lid kan opnieuw.
- Dashboard: een keuzelijst "Tekenmodel" met Gemini 3.8 Flash (beter, duurt minuten) en Gemini 2.5 Flash
  (snel). Standaard 3.8. Het verloop (wachtbericht, later posten) is voor beide hetzelfde.
- De spot-emoji blijft op 2.5 Flash. Het testkanaal volgt hetzelfde verloop, gratis en onbeperkt.
- Op de response_url: wachtbericht, bevestiging, en bij een mislukt publiek bericht het volledige efemere
  antwoord met de M2-herhaling: hoogstens vier, binnen Slacks vijf en de 30 minuten.

## Herziening 8 (14 dec 2026): grote tekst voor op emoji-formaat

Als emoji staat de GIF in Slack op 22 à 32 pt: 44 à 64 px op een retina-scherm. Op een tekening-scène
stond de tekst in een smalle band of in het tekstvak (een hoofdletter van zo'n 15 % van de hoogte), en aan
het eind de hele zin op twee of drie regels. Op die maat waren de woorden nauwelijks te lezen en de hele
zin helemaal niet. De eigenaar koos uit drie proeven "groot + laatste woord":

- Elk woord zo groot als in de handgemaakte stijlen (`WOORD_BREEDTE`, `MAX_KAP`), over de tekening heen:
  op het tekstvak als de tekening er een heeft, anders tegen de onder- of bovenrand (`tekstplek`, of bij
  `vrij` de kant weg van de hoofdrol). Altijd helemaal in beeld.
- De hele zin komt niet meer in beeld. Na de woorden blijft het laatste woord staan terwijl de tekening
  beweegt (1,2 s), en in de grap en het slot is het laatste woord het onderschrift, zoals bij de gewone
  scènes. Het tekstvak blijft leeg; de veilige grappen bij een tekstvak (stempel, flits) blijven.
- Stempel en grapwoorden blijven weg van het onderschrift.
- Lange woorden (FRITUURMEESTER) vullen de breedte en blijven daardoor kleiner, net als in de handgemaakte
  stijlen.
