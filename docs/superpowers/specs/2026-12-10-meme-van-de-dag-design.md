# Meme van de Dag: ontwerp

10 december 2026. Status: gebouwd en getest op branch `claude/meme-van-de-dag-0e5da3`, nog niet gedeployd.

## Wat het doet

Elke werkdag om 15:30 kiest de Kroket God een moment uit het gesprek van die dag en plaatst er een
geanimeerde meme van in het hoofdkanaal: een GIF van 480 px met een onderschrift dat de collega bij zijn
bijnaam noemt, zonder tag. In de draad eronder staat dezelfde meme als emoji (128 px, onder 128 KB), met
een voorgestelde emojinaam. Wie hem als emoji wil, slaat hem op en voegt hem toe via Emoji toevoegen.

Keuzes van Jasper: een stille dag slaan we over, de bijnaam staat in het onderschrift zonder tag, de
emoji komt in de draad, en na een herstart halen we de meme in tot 17:00.

## Wanneer wel en niet

- Werkdagen, cron `30 15 * * 1-5`, label "Meme van de Dag" (staat in de takenlijst en is over te slaan).
- Niet in het weekend, niet op een Nederlandse feestdag (de Nager.at-cache), niet als de instelling
  `memeVanDeDag` uit staat, niet in stille modus of alleen-testkanaal.
- Stille dag: minder dan 8 ledenberichten voor 15:30. Dan geen bericht, wel `stil` in `meme.json`.
- Inhalen: start de bot op een werkdag tussen 15:30 en 17:00 en is er vandaag nog niets geprobeerd, dan
  maakt hij hem alsnog. Voor 15:30 wacht hij op de cron, na 17:00 niet meer.
- Eén per dag: de dag wordt eerst geclaimd (`bezig` in `meme.json`), daarna pas getekend. Elke latere
  start ziet de claim. Een mislukte dag probeert de klok niet opnieuw; de dashboardknop mag dat wel.
  Blijft een claim door een crash op `bezig` staan, dan mag de knop hem na 15 minuten overnemen.
- Drempel en weekmaximum (aanvulling van dezelfde dag, zie `2026-12-10-meme-drempel-design.md`): een
  keurmeester geeft elke meme een cijfer; de klok post alleen bij minstens de drempel
  (`memeDrempel`: soepel 6, normaal 7, streng 8) en hooguit `memePerWeek` keer per week (1, 2, 3 of 5).

## Bron

- Alleen het Grote Archief: ledenberichten (`soort: 'lid'`) van vandaag tot 15:30. Daar staan alleen
  berichten uit het hoofdkanaal in, dus nooit het testkanaal of DM's.
- Reacties en draden komen uit Slack (`conversations.history`, plus `conversations.replies` voor de vijf
  drukste draden), via de `slackLimiter`. Reacties van de bot zelf en van de schrijver op zijn eigen
  bericht tellen niet. Faalt dit, dan gaat de meme door zonder reacties.
- Geen staatbestanden van de spellen. Berichten over de verrader, de Rotte Kroket, de Verborgen Hand,
  decreten of sabotage vallen eruit, net als gezondheid, verlies, geld, werk en privéleven, en berichten
  die alleen uit emoji of een link bestaan.

## Moment kiezen (`lib/meme.js`, puur)

1. `koppelSlack` plakt de reacties op de archiefregels (zelfde spreker, binnen drie minuten, zelfde
   begin van de tekst; het archief slaat de logtijd op, niet de Slack-tijd).
2. `kiesKandidaten` weegt: 1 + 3 per reactie (max 10) + 1,5 per antwoord (max 12) + 0,4 per bericht in
   dezelfde draad (max 20) + 2,5 als iemand anders binnen vijf minuten lacht. Heel kort of heel lang
   telt minder. Hooguit 30 kandidaten, hooguit 8 per spreker, elk met twee regels context.
3. `bouwMemePrompt` is een eigen korte prompt (rond de 5.000 tekens), niet `lib/systeemprompt.js`: die
   zit al tegen het plafond van Groq. De berichten staan in een fence (`wrapOnvertrouwd`). Het model
   krijgt de genres die nu mogen en de onderschriften van de laatste memes.
4. Het model antwoordt met JSON: `bron`, `moment`, `waarom`, `genre`, `woorden` (3 tot 8, elk hooguit
   14 letters), `caption`. Of `{"geen":true}`; dan slaan we de dag over.
5. `leesMemeKeuze` keurt streng: bestaande bron, aantal en lengte van de woorden, onderschrift tot 200
   tekens, geen links, geen tags of @, geen woorden over uiterlijk, werk, gezondheid of privéleven.
6. Herhaling: niet dezelfde bron, hetzelfde onderschrift of dezelfde woorden als een van de laatste 20,
   en geen onderschrift dat volgens `herhaaltZich` te veel op een eerdere lijkt. Een genre mag pas terug
   na drie andere memes. "Niet hetzelfde genre als de laatste twintig" kan niet met acht genres; dit is
   de haalbare variant.
7. Tweede keuring: een JA/NEE-vraag via `classificeer`, zoals bij `isSarcasme`. Vangnet JA: draait de
   keuring niet, dan geen meme.

Een afgekeurd voorstel krijgt één herkansing, zonder die bron en met de reden erbij in de prompt.

## Tekenen (`lib/memebeeld.js`, puur)

Geen I/O, geen klok, geen `Math.random`: hetzelfde zaad (`dag|bron`) geeft dezelfde GIF. Acht genres,
elk met een eigen lettertype, kleuren en tempo:

| sleutel | genre | letter |
|---|---|---|
| wordart | WordArt uit de jaren 90 | Shrikhand |
| foutmelding | stapel Windows-foutmeldingen, eindigt in een blauw scherm | DejaVu Sans |
| breakingnews | nieuwszender met breaking-newsbalk | Anton |
| bewaking | beveiligingscamera met datum en rood kader | VT323 |
| vechtspel | 8-bit vechtspel met levensbalken | Press Start 2P |
| soap | zwart-wit soapdrama met trage zoom | DM Serif Display |
| gameover | GAME OVER met aftellende punten | Silkscreen |
| mspaint | MS Paint-kindertekening | Comic Relief |

De kroket met gezicht komt in elk genre terug. Nooit foto's of gelijkenissen van echte mensen.
Animatie: de tekst woord voor woord, groot (zo leesbaar op 128 px), dan tien grapbeelden en een slot van
600 tot 900 ms. Samen onder de 10 seconden, één gedeeld palet, eindeloze lus. De lettertypen zijn
Google Fonts onder de OFL, met licentie in `fonts/` (de Docker-image heeft geen lettertypen; `deploy.sh`
kopieert `fonts/*`).

`maakMemeGif` past zich aan de grens aan: eerst minder kleuren (256, 128, 64, 40, 24, 16), daarna minder
beelden. Past het dan nog niet, dan gooit hij een fout. Gemeten: kanaal-GIF's 90 tot 480 KB, emoji 20 tot
70 KB.

Dezelfde tekenaar dient ook de emojigieterij (`/kroketgod emoji`, een andere sessie): die roept
`memeFilm(..., formaat: 'emoji')` en `maakMemeGif` aan en voegt vier genres toe.

## Plaatsen

- `files.uploadV2` rechtstreeks naar Slack, niet via R2: R2 is openbaar en dit gaat over collega's.
- Voor het plaatsen controleren we elke GIF (`gifInfo`): maat, bytes, aantal beelden, duur, lus.
- Na het plaatsen: Slack moet een bestand teruggeven. Het bericht zoeken we op in de historie (uploadV2
  geeft geen ts), daarna komt de emoji in de draad.
- Faalt een upload: één herkansing, maar eerst kijken of de eerste toch is aangekomen. Liever geen meme
  dan twee. Faalt ook de herkansing, dan komt er niets (geen noodmeme) en staat de fout in `meme.json`,
  in het auditlog en op het dashboard. Faalt alleen de emoji, dan blijft de meme staan als geplaatst.

## Dashboard

Op de pagina Regisseur, onder de Rotte Kroket: de schakelaar (opslaan via Instellingen), "Meme nu maken"
(hoofdkanaal, telt als de meme van vandaag, met bevestiging), "Proef in testkanaal" (claimt niets) en een
kaart met de laatste dag, de laatste proef en de week.

## Staat

`meme.json`, geregistreerd als feature en dus in de backup: `dagen` (per dag status, bron, genre,
woorden, onderschrift, bytes, fout), `recent` (de laatste 20 geplaatste memes, voor de herhaling) en
`proef`.

## Tests

- `lib/meme.test.js`: wanneer wel en niet, koppelen, kandidaten, prompt en budget, JSON-controle,
  herhaling, genrekeuze, onderschrift en emojinaam.
- `lib/memebeeld.test.js`: elk genre geldige SVG, woord voor woord, tien grapbeelden, slot 300 tot
  900 ms, onder 10 s; GIF's binnen de maten van Slack; te groot wordt kleiner of een fout.
- `scripts/rooktest/meme-van-de-dag.js` (nep-Groq via een eigen `fetch`): één upload plus de draad,
  geen tweede bij een herstart, niets in het weekend, op een feestdag, op een stille dag of als het uit
  staat, inhalen tussen 15:30 en 17:00, herkansing na een mislukte upload, een fout na twee, afkeuring
  door de tweede keuring.

## Open

- Nog niet in Slack zelf getest: eerst een proef in het testkanaal, dan deployen.
- Het bericht van de upload terugvinden leunt op `conversations.history`. Lukt dat niet, dan blijft de
  meme staan en ontbreekt alleen de emoji in de draad (met de fout op het dashboard).
