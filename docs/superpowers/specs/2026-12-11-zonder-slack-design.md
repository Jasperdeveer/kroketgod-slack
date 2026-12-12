# De Kroketgod zonder Slack

11 december 2026. De eigenaar: "er is een serieuze dreiging dat de slack versie van kroket-god op een keer gaat verdwijnen. ik wil dat je een modus bouwt die niet afhankelijk is van slack, en beschikbaar is op iphone en android. eventueel als webapp. ik wil dat deze versie dezelfde functies heeft en dat alle data onderling gedeeld is, dus puntenwinst in de app is ook puntenwinst in slack." En later: "het mag dan wel een kroket interface hebben."

Gekozen (met de eigenaar, 11 december 2026):
- **Eén gesprek, twee ramen.** Zolang Slack bestaat, staat wat in Slack gezegd wordt ook in de app, en andersom. Valt Slack weg, dan gaat het gesprek in de app door.
- **Inloggen met een uitnodigingslink en Face ID** (passkey). Geen e-mail, geen extra dienst.
- **Aanpak A: een eigen nep-Slack.** De spellogica blijft ongemoeid. Er komt een eigen kanaal en een laag die doet wat Slack doet.
- **Een PWA die als app voelt**, "op iphone echt wel als een echte iphone app". Hij wordt zo gebouwd dat er later een native schil (Capacitor, via TestFlight) omheen kan, maar die komt er nu niet.

Dit bouwt voort op de iPhone-app (fase 1, branch `iphone-app`, ontwerp `2026-12-04-iphone-app-design.md`). Die is nog niet gedeployd.

## Waarom

Slack kan verdwijnen: de werkruimte, het abonnement of de bot. Nu draait de hele Kroketgod op Slack. Zonder Slack is er geen kanaal, geen login, geen knoppen en geen meldingen. Op een gratis Slack-abonnement is de geschiedenis ouder dan 90 dagen bovendien onzichtbaar. Het doel is dat het genootschap op elk moment kan overstappen zonder iets te verliezen: geen punten, geen spellen, geen gesprek, geen geschiedenis.

## Doelen

- **Twee standen** van dezelfde bot. In stand `slack` (zoals nu) is Slack de bron en spiegelt de app alles. In stand `app` draait de bot zonder enige verbinding met Slack, met precies dezelfde spellen, crons, persona's, LLM-antwoorden, Home en dashboard.
- **Alle data gedeeld.** Er is één proces en één set JSON-bestanden. Wat in de app gebeurt, gebeurt in de bot zelf. Punten uit de app zijn dus dezelfde punten als in Slack.
- **Het kanaal in de app.** Meelezen, praten, reageren met emoji, draden, foto's, `/kroketgod`-commando's, en knoppen onder berichten (veiling, tribunaal, raidbord, dubbel of niks). In stand `slack` gaat een bericht uit de app als het lid zelf naar Slack.
- **Inloggen zonder Slack.** Met een persoonlijke uitnodigingslink uit het dashboard, en daarna Face ID of vingerafdruk. Leden die nu via Slack inloggen, zetten alvast een passkey klaar.
- **iPhone en Android** als webapp op het beginscherm (PWA). Pushmeldingen, spaarzaam.
- **De geschiedenis veiligstellen.** De volledige kanaalgeschiedenis die Slack nog toont, de eigen werkruimte-emoji en de profielfoto's komen in de eigen opslag.
- **Eén knop om over te stappen**, in het dashboard, en ook weer terug.
- **Een eigen kroket-uiterlijk.** De app hoeft niet op Slack te lijken.

## Niet-doelen

- Een native app in de App Store of Play Store.
- Privéberichten tussen leden, of meer kanalen dan het genootschapskanaal. Het testkanaal `bruin-schaap` bestaat alleen in Slack.
- Zoeken door het hele kanaal. De bestaande zoekfuncties van de bot (het Grote Archief) blijven werken.
- De zes eigen schermen uit fase 1 §4 (Kroket van de Dag, Aflatenhandel en de rest). Die blijven een volgende stap. Alles kan nu al via de Home en de vensters.
- Automatisch overstappen bij een storing. Zie §10.
- Spelregels veranderen.

## Anti-doelen

- **Twee schrijvers op de JSON-bestanden.** Alles blijft in het ene botproces.
- **Een gesplitst gesprek.** In stand `slack` mag er niets in de app staan dat niet in Slack staat, behalve privéberichten aan het lid zelf.
- **Iets kwijtraken bij de overstap**: punten, berichten, borden die de bot later bijwerkt, emoji of leden.
- **Een bot die zich in stand `app` anders gedraagt.** Handlers merken niet in welke stand ze draaien.
- **Een lid dat via de app iets kan wat in Slack niet mag** (fase 1, blijft gelden).
- **Iets van het genootschap dat uitlekt.** De app staat op het open internet.
- **Een stille gat in de dekking.** Een Slack-methode die de bot aanroept en die de eigen laag niet kent, moet in de tests falen en niet pas in productie.

## Randvoorwaarden

Uit het onderzoek van de live code (branch `emoji-live`, `index.js` 24.105 regels, 11 december 2026):

- **Alle Slack-aanroepen staan in `index.js`.** `lib/` doet geen enkele Slack-aanroep. Gebruikt worden:
  - `chat.postMessage`, `update`, `delete` en `postEphemeral`
  - `reactions.add` en `get`
  - `conversations.history`, `replies`, `members`, `info`, `list`, `setTopic` en `kick`
  - `pins.add`
  - `files.uploadV2` en `files.info`
  - `emoji.list`
  - `users.info`
  - `auth.test`
  - `views.open`, `update`, `push` en `publish`

  Daarnaast is er één `fetch` naar een `response_url` (het perkament van de Verborgen Hand), en één `fetch` met de bottoken naar `url_private_download` (de avatar van een gast).
- **Bolt maakt per verzoek een eigen Slack-client** (`pool.getOrCreate`). Handlers krijgen dus niet `app.client`. Elke Web API-aanroep van elke client loopt wel via `WebClient.prototype.apiCall`. Bij het aanmaken wordt die aan de methodes gebonden (`self.apiCall.bind(self, method)`), en `files.uploadV2` loopt via `WebClient.prototype.filesUploadV2`. Dat is het ene punt waar alle aanroepen langskomen.
- **Gebeurtenissen:**
  - `message`: dedup, kanaalfilter, bot- en subtype-filter, archief, persona's, missies.
  - `app_mention`: de LLM-route.
  - `reaction_added`: Gouden Kroket, vetpapier, missie-emoji, zegen.
  - `app_home_opened`.
  - `/kroketgod`: ±38 subcommando's.
  - Verder ±52 `app.action` en 20 `app.view`.
  - `reaction_removed`, `message_changed` en `message_deleted` worden niet afgehandeld.
- **De bot bewaart verwijzingen naar berichten als `{kanaal, ts}`.** Dat geldt voor het wereldbord, het raidbord, veiling, poll, tribunaal, verhoor, gele kaart en hete kroket. Later werkt hij ze bij met `chat.update`, telt hij met `reactions.get`, of pint hij ze vast.
- **Opstarten:** Slack-tokens zijn verplicht (anders `exit 1`), daarna `app.start()` (Socket Mode), `auth.test` (`BOT_USER_ID`), en de inhaalslagen via `conversations.history`. Bolt serveert ook poort 3001 (`customRoutes`: `/health`, dashboard en `/api/*`). Een waakhond doet elke minuut `auth.test` en stopt het proces na 5 fouten.
- **Leden** staan in `members.json`, met Slack-ID's (`U…`) als sleutel. Drie ID's staan vast in de code (beheerder en twee leden). Mentions worden herkend met `/<@[A-Z0-9]+>/` en `/<@([UW][A-Z0-9]+)/`. Namen komen uit `members.json` (`bijnaam`), niet uit Slack.
- `slackLimiter` (Bottleneck, `minTime` 1200, `maxConcurrent` 1) zet bijna alle Slack-aanroepen achter elkaar.
- **Het rooktest-harnas** (`scripts/rooktest/harnas.js`) draait de echte `index.js` al met een nep-Slack. Het idee werkt dus.
- **Fase 1** (branch `iphone-app`, 994 tests groen) heeft:
  - app-server op 3002, toen gepland achter Tailscale Funnel; nu achter een Cloudflare Tunnel (§13)
  - Slack-login
  - nep-client en register voor `app.action`/`app.view`
  - controle op getoonde acties
  - blokkenweergave
  - postvak (`appberichten.json`, 50 per lid, 7 dagen)
- **Parallel werk:** andere sessies werken in `index.js` (Emojigieterij op `kroket-emoji`). De wijzigingen in `index.js` moeten dus klein blijven en op vaste plekken staan.
- Node 20 in Docker (`node:20-bookworm-slim`), 800 MB geheugen. De repo is **publiek**.

## Aanpakken

1. **Gekozen: A, een eigen nep-Slack.** Er komt een eigen kanaalopslag, een client die dezelfde Web API-methodes aanbiedt, en een Bolt-vervanger die de handlers aanroept. In stand `slack` vult een spiegel de opslag vanuit Slack. Handlers blijven ongewijzigd. Wat er nu werkt, blijft werken, en elke nieuwe feature werkt in beide standen.
2. Afgevallen: **B, de spellogica losmaken van Slack.** Dat is netter op lange termijn, maar dan moeten ±24.000 regels herschreven worden, terwijl andere sessies erin werken. Het risico op fouten is het grootst.
3. Afgevallen: **C, Mattermost of een andere chatserver.** Daar zijn kant-en-klare apps voor, maar de Home, de vensters en de knoppen zouden opnieuw gebouwd moeten worden, met nog een server ernaast.

## Ontwerp

### 1. Twee standen

- De instelling `kanaalModus` heeft de waarde `slack` (standaard) of `app`. Ze wordt **bij het opstarten** gelezen. Volgorde: de omgevingsvariabele `KROKET_MODUS` (voor noodgevallen) gaat voor de instelling. Ontbreken de Slack-tokens, dan is het altijd `app`.
- **Stand `slack`:**
  - De bot draait zoals nu.
  - Een spiegel (§3) houdt de eigen opslag bij.
  - Leden in de app praten via hun eigen Slack-token.
  - Wat de app toont, komt uit de eigen opslag. Er komen dus geen extra Slack-aanroepen per lezer bij.
- **Stand `app`:**
  - Er wordt geen Bolt-App gemaakt. Er is geen Socket Mode, en er gaan geen tokens naar Slack.
  - Een `LokaleApp` (§4) biedt dezelfde registratie-API (`action`, `view`, `command`, `event`, `error`, `start`, `client`) en serveert dezelfde `customRoutes` op 3001.
  - `app.client` is de eigen client (§4).
- In stand `app` zijn `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` en `SLACK_SIGNING_SECRET` niet verplicht. Zijn ze er wel (bijvoorbeeld via `.env`), dan worden ze niet gebruikt: in stand `app` wordt Bolt niet eens gemaakt.
- **`SLACK_CHANNEL_ID` blijft in beide standen de identiteit van het kanaal.** De bot filtert er overal op: `KANAAL()`, de berichtroute en de reacties. In stand `app` komt hij uit de omgeving, en anders uit `kanaal/meta.json` (`kanaalId`, door de spiegel vastgelegd). Ontbreken beide, dan start de bot niet, met een duidelijke melding.
- Bij het opstarten logt de bot zijn stand op een eigen regel ("Stand: app, zonder Slack").
- `slackLimiter` krijgt `minTime: 0` (`maxConcurrent` blijft 1, zodat de volgorde gelijk blijft). De Home-publicatie bij het opstarten en `laadTestKanaalIds` worden overgeslagen.
- `index.js` krijgt hiervoor één blok bovenaan, plus de keuze bij `new App`. De rest zit in nieuwe modules in `lib/`.

### 2. Het eigen kanaal (`lib/kanaalopslag.js`)

- **Berichten** staan per dag in `kanaal/<JJJJ-MM-DD>.json`, met de UTC-datum van de `ts`. Elke wijziging schrijft het dagbestand atomair weg met `writeJSON`. Er gaat dus niets verloren bij een crash. De laatste 14 dagen blijven in het geheugen; oudere dagen worden geladen als ze nodig zijn.
- Een bericht heeft deze velden:

  ```
  { ts, kanaal, user|null, bot: { id, naam, icoon }|null, text, blocks|null,
    thread_ts|null, antwoorden: [ts], reacties: [{ name, users: [] }],
    bestanden: [{ id, naam, mime, bytes }], subtype|null, bewerkt: ts|null,
    weg: false, bron: 'slack'|'app' }
  ```

  Een persona-post bewaart haar naam en icoon in `bot`.
- **De `ts` is gedeeld.** In stand `slack` krijgt elk bericht de `ts` die Slack gaf. In stand `app` maakt de opslag zelf een `ts` in dezelfde vorm (`seconden.microseconden`, zes cijfers). Die is altijd hoger dan elke `ts` die al bestaat. Daardoor blijft elke `{kanaal, ts}` die de bot bewaart geldig bij de overstap, in beide richtingen.
- `kanaal/meta.json` bevat:
  - het onderwerp
  - de vastgepinde berichten
  - het kanaal-ID (`kanaalId`) en het bot-ID uit Slack (`botUserId`)
  - wie geweerd is (`geweerd: { userId: { sinds, nogUitSlack } }`, §4 en §10)
  - de kanaalleden volgens Slack (`slackLeden`), alleen ter informatie in het dashboard
  - per lid `laatstGelezen`
  - de voortgang van de import
- **Bestanden** komen in `kanaal/bestanden/<id>`, met een begrenzing van 10 MB per bestand. Dat zijn GIF's en mp3's van de bot, foto's van leden en gespiegelde Slack-bestanden. Emoji staan in `kanaal/emoji/` (§3) en profielfoto's in `kanaal/avatars/`.
- Elke wijziging (nieuw, bijgewerkt, weg, reactie) gaat ook als gebeurtenis naar de app-server, zodat open apps meteen bijwerken (§5).

### 3. De spiegel in stand `slack` (`lib/spiegel.js`)

Drie lagen die elkaar dekken. Elke laag schrijft met *upsert op ts*, dus dubbel binnenkomen kan geen kwaad.

1. **Het schrijfpunt.** Vóór `new App` wordt `WebClient.prototype.apiCall` (en `filesUploadV2`) omwikkeld. Daarna gaat elke aanroep eerst naar Slack. Lukt die, dan legt de spiegel de uitkomst vast:
   - `chat.postMessage`: het bericht met de `ts` van Slack.
   - `chat.update` en `chat.delete`.
   - `reactions.add`.
   - `pins.add`, `setTopic` en `kick`.
   - `files.uploadV2`: de bytes komen in de opslag.
   - `chat.postEphemeral`: een kopie in het postvak van het lid. Dat vervangt de kopie in de `postEphemeral`-helper uit fase 1, zodat ook de drie directe aanroepen meegaan.

   Mislukt Slack, dan wordt er niets vastgelegd en gooit de aanroep zoals nu.

   **Uitzondering: berichten die alleen in de app bestaan** (`bron: 'app'`, van een periode in stand `app`). Gaat een aanroep over zo'n bericht, dan gaat hij niet naar Slack. De eigen client voert hem uit, met hetzelfde antwoord als in stand `app`. Dat geldt voor:
   - `chat.update`, `chat.delete`, `reactions.add`/`get`/`remove` en `pins.add` met die `ts`
   - `chat.postMessage` en `files.uploadV2` met die `thread_ts` (raidregels en GIF's onder een raidbord uit de app-periode)
   - `conversations.replies` op die `ts`

   Dit is één regel in het schrijfpunt, op basis van de `ts`. Er is geen code per bord. Hoe het verder gaat met zulke berichten na de terugkeer naar Slack, staat in §10.
2. **Gebeurtenissen.** Een globale middleware (`app.use`) ziet alles wat Slack stuurt:
   - berichten van leden, met hun bestanden
   - `message_changed` en `message_deleted`
   - `reaction_added` en `reaction_removed`
   - pin, onderwerp, en leden die in- of uitstappen

   De middleware legt het vast en roept daarna `next()` aan. De bestaande handlers zien precies hetzelfde als nu.

   **Ook de eigen gebeurtenissen van de bot.** Bolt zet `ignoreSelf` als eerste globale middleware. Daardoor zou de spiegel de eigen berichten, uploads en reacties van de bot niet zien, en een `files.uploadV2` geeft geen `ts` terug. Daarom draait de app met `ignoreSelf: false`, gevolgd door `app.use(spiegel)` en daarna Bolts eigen `ignoreSelf()`-middleware. Voor de handlers verandert er niets. Een test bewijst dat ze nog steeds geen gebeurtenissen van de bot zelf krijgen.

   **Berichten die de app namens een lid plaatst.** Is zo'n bericht door Slack gemarkeerd als botbericht (`bot_id`/`bot_profile`), dan zou de berichtroute het negeren. In dat geval haalt de middleware die markering eraf voordat de handlers het zien. Het bericht moet daarvoor herkend worden als een bericht dat de app-server net voor dat lid plaatste: dezelfde `user` en dezelfde tekst, binnen 30 seconden. Zo behandelt de bot het als een getypt bericht. Of Slack die markering zet, is nog niet getest (fase 1, risico 3). Dat is de eerste proef na de deploy.
3. **Herstel.**
   - **Bij elke start in stand `slack`** haalt de spiegel `conversations.history` op vanaf de laatste gespiegelde Slack-`ts`, met de draden die daarin bewogen. Zo komen ook berichten uit een langere uitval binnen, of uit een periode in stand `app` terwijl Slack nog bestond. Ze staan dan op hun eigen tijd tussen de berichten die alleen in de app staan.
   - **Daarna elke 10 minuten** de laatste 3 uur. Zo komt een gemiste gebeurtenis (bijvoorbeeld bij het herverbinden van Socket Mode) vanzelf goed.
   - Een herstelronde doet hoogstens één `history`-aanroep per minuut en volgt `Retry-After`. Ook als Slack de geschiedenis voor deze app strenger begrenst, loopt alles dan nog, alleen langzamer.
   - Elke dag om 04:30 haalt hij de kanaalleden op met `conversations.members` (als `groups:read` er is), en de profielfoto's.

Eenmalig, op de achtergrond en te hervatten:
- **Geschiedenis:** alle berichten die Slack nog geeft, met hun draden. Bestanden: plaatjes tot 10 MB worden gedownload als de bot `files:read` heeft. Anders komt er "📎 bestand uit Slack, niet bewaard".
- **Emojikluis:** `emoji.list` met de plaatjes in `kanaal/emoji/`. Ook bijgewerkt bij `emoji_changed` en elke dag.
- **Profielfoto's:** via `users.info`, als `kanaal/avatars/<id>.jpg`.

Dit alles loopt via `slackLimiter`, zodat het niet botst met het gewone verkeer.

### 4. De eigen Slack in stand `app`

**`lib/lokaleapp.js`**
- Een klasse met dezelfde registratie-API als Bolt, en een HTTP-server op 3001 voor de `customRoutes`: exacte paden, onbekend geeft 404.
- De bot krijgt geen gebeurtenissen over zijn eigen berichten. Dat doet Bolt ook (`ignoreSelf`).
- Een lid dat in de app een bericht plaatst, levert een `message`-gebeurtenis op, met dezelfde velden als Slack: `type`, `channel`, `user`, `text`, `ts`, `thread_ts`, `channel_type: 'group'`, `client_msg_id` en `event_ts`. Een foto gaat als `subtype: 'file_share'` met `files`, net als in Slack. De berichtroute laat zo'n bericht buiten een draad vallen, dus ook in stand `app` telt een losse foto niet als activiteit en krijgt hij geen emoji-reactie. Staat `<@botUserId>` in de tekst, dan volgt daarnaast `app_mention`. Beide starten tegelijk, zoals bij Slack. Een reactie levert `reaction_added`/`reaction_removed` op, met `user`, `reaction`, `item {type, channel, ts}`, `item_user` en `event_ts`.
- Elke handler draait in een eigen try/catch. Fouten gaan naar de `app.error`-handler.

**`lib/eigenclient.js`**
- Dezelfde methodes, met de antwoordvelden die de bot echt leest, en de foutcodes van Slack als `err.data.error`.
- Een methode die niet bestaat, gooit `unknown_method` en logt dat. Een test leest alle `client.x.y(`-aanroepen uit `index.js` en eist dat elke methode bestaat.
- De client handelt als de bot: hij mag alleen zijn eigen berichten bijwerken en weghalen (`cant_update_message`, `cant_delete_message`).

| Methode | Gedrag in stand `app` |
|---|---|
| `chat.postMessage` | In het hoofdkanaal: bericht met nieuwe `ts`, met `username`/`icon_*` als persona in `bot`. Antwoord `{ok, channel, ts, message}`. Een ander kanaal geeft `channel_not_found`. |
| `chat.update` / `chat.delete` | Op `ts`. Fouten: `message_not_found`, `cant_update_message`. |
| `chat.postEphemeral` | Naar het postvak van het lid, en live naar zijn app. Een niet-lid geeft `user_not_in_channel`. |
| `reactions.add` / `get` | Namen: standaard-emoji en de emojikluis. Anders `invalid_name`. Ook `already_reacted` en `message_not_found`. `get` geeft `{message: {ts, text, reactions: [{name, count, users}]}}`. |
| `conversations.history` | Hoofdberichten, nieuwste eerst, met `oldest`/`latest`/`inclusive`/`limit`/`cursor`. Velden: `ts`, `text`, `user`, `bot_id`, `bot_profile`, `subtype`, `thread_ts`, `reply_count`, `reactions` en `files`. Plus `has_more` en `response_metadata.next_cursor`. |
| `conversations.replies` | Het hoofdbericht plus de antwoorden, oudste eerst. |
| `conversations.members` / `info` / `list` | De kanaalleden (zie onder de tabel), het kanaal met de naam `ALLOWED_CHANNELS[0]`, en alleen dat kanaal. |
| `conversations.setTopic` / `kick` / `pins.add` | Naar `meta.json`. `already_pinned` werkt zoals in Slack. Na een kick is het lid buitenstaander. |
| `files.uploadV2` | Het bestand komt in de opslag, met een bericht met `initial_comment`. Antwoord in de vorm die de bot uitpakt (`files[0].files[0]`). |
| `files.info` | Met `url_private(_download)` naar een interne route op 127.0.0.1:3002 met een procesgeheim. |
| `emoji.list` | De emojikluis, met interne URL's (`http://127.0.0.1:3002/app/emoji/<naam>`). De gokkast haalt emoji-plaatjes binnen de container op, en via de tunnel zou dat naar buiten en weer terug gaan. De app herschrijft zulke URL's naar `/app/emoji/<naam>`. |
| `users.info` | Uit `members.json` of de uitnodiging. Anders `user_not_found`. |
| `auth.test` | `{ok, user_id: botUserId, bot_id}`, met lege scopes. Het gastvenster biedt dan geen upload aan, en de app kan dat veld toch niet tonen. |
| `views.publish` | Doet niets en geeft `ok`, want de app bouwt de Home zelf. `views.open`/`push`/`update` buiten een app-tik geven `expired_trigger_id`. Binnen een tik vangt de nep-client uit fase 1 ze op, zoals nu. |

- **Kanaalleden in stand `app`** zijn de leden in `members.json`, plus de leden met een openstaande uitnodiging (§7), min wie geweerd is (`meta.json`, `geweerd`). Het tribunaal haalt een lid al uit `members.json`, en `kick` zet het daarnaast op `geweerd`. De lijst kan dus nooit leeg of half zijn, zolang `members.json` dat niet is. De spiegel hoeft hem niet te vullen, en `groups:read` is geen voorwaarde om over te stappen.
- **De emojikluis in stand `app`.** Nu wordt een gegoten emoji pas "opgenomen" als de eigenaar hem in Slack toevoegt en `emoji.list` hem ziet. In stand `app` krijgt de Emojigieterij in het dashboard daarom een knop "Opnemen in de emojikluis". Die zet de GIF onder zijn naam in `kanaal/emoji/`, en daarna ziet `emoji.list` hem net zoals nu. In het dashboard kan de eigenaar ook zelf een emoji toevoegen (naam en plaatje, png/gif tot 128 KB). Zo blijft het Slack-werk van de eigenaar mogelijk zonder Slack. In stand `slack` verandert er niets.
- **Fase 1 in stand `app`:** de nep-client wikkelt de eigen client in plaats van de Slack-client. `slackRij` en `homeNaarSlack` vallen weg, want er is geen Slack. Een `response_url` wordt een interne route die het bericht in het postvak vervangt.
- **Het register** (`lib/appregister.js`) volgt naast `action` en `view` ook `command` en `event`. In beide standen voert de app-server daarmee `/kroketgod` uit. In stand `app` stuurt `LokaleApp` ook de gebeurtenissen erlangs.

### 5. Het kanaal in de app

**Lezen**
- Per pagina 50 hoofdberichten, verder scrollen naar ouder.
- Draden openen.
- Reacties als knoppen met een teller.
- Bot-blokken via de blokkenweergave van fase 1.
- Persona's met hun eigen naam en icoon.
- Foto's en GIF's.
- Een streep "ongelezen" vanaf `laatstGelezen`.
- **Live bijwerken** via Server-Sent Events (`/app/api/stroom`). Elke 25 seconden gaat er een hartslag. Na het opnieuw verbinden of het terugkomen in beeld haalt de app alles op wat sinds de laatste `ts` veranderd is. Lukt SSE niet, dan valt de app terug op elke 5 seconden vragen, zolang hij in beeld is.

**Schrijven**
- Eén invoerveld onderaan. In een draad gaat het antwoord in die draad.
- `@` opent een lijst van leden en de Kroket God. Een keuze wordt `<@ID>`. `&`, `<` en `>` worden ontsnapt zoals Slack doet.
- Tekst die begint met `/kroketgod` gaat als commando via het register. Het antwoord komt als privéregel "alleen voor u", en in stand `slack` ook als ephemeral in Slack (besluit van 8 december).
- Foto plaatsen: jpeg, png, gif of webp, tot 10 MB. Het type wordt aan de eerste bytes herkend, niet aan de naam.
- Je eigen bericht bewerken of weghalen.
- Grenzen:
  - 4.000 tekens per bericht
  - 20 berichten per minuut per lid
  - 10 foto's per uur per lid

**Waar het heen gaat**
- **Stand `slack`:**
  - Bericht, bewerking, weghalen en reactie gaan via de Slack-token van het lid: `chat.postMessage`/`update`/`delete` en `reactions.add`/`remove`. Een foto gaat via `files.uploadV2` en vraagt de nieuwe user scope `files:write`.
  - Slack stuurt de gebeurtenis, en de bot reageert zoals op een getypt bericht.
  - De app zet het bericht meteen in de opslag met de `ts` van Slack. De gebeurtenis die daarna binnenkomt, valt samen.
  - **Zonder gekoppeld Slack-account kan een lid in stand `slack` niet praten of reageren**, wel spelen. De app toont dan "Koppel Slack om mee te praten". Anders zou er een gesprek in de app staan dat niet in Slack staat (anti-doel).
- **Stand `app`:** het gaat naar de opslag, met de gebeurtenis via `LokaleApp`.

**Knoppen**
- Knoppen onder kanaalberichten en in het postvak werken. De `body` krijgt het echte `message`, `channel` en `container` uit de opslag. In stand `slack` landt een `chat.update` dus op het echte Slack-bericht.
- De controle op getoonde acties uit fase 1 geldt ook hier. Een knop mag alleen als hij in dat bericht in de opslag staat, of in het postvak van dat lid.
- De lijst "Alleen in Slack" uit fase 1 §3 vervalt, op twee na:
  - de proef van het perkament, die een testkanaal nodig heeft
  - in stand `slack` het eigen plaatje als gastavatar (`file_input`, alleen aangeboden als de bot `files:read` heeft). In stand `app` wordt dat veld niet aangeboden (§4, `auth.test`).

**Postvak**
- Ephemerals komen in "Voor uw ogen alleen", zoals in fase 1. Het gaat nu om alle ephemerals en in beide standen, via het schrijfpunt (§3) of de eigen client (§4).
- In stand `app` geldt de beperking "alleen gekoppelde leden" niet meer.

### 6. Inloggen zonder Slack

- **Uitnodiging:**
  - In het dashboard maakt de eigenaar per lid een link `<APP_BASIS_URL>/app/welkom#<geheim>`. Het geheim staat achter het `#`, zodat het niet in serverlogs belandt.
  - De link is 7 dagen geldig en werkt één keer. Alleen de sha256-hash wordt bewaard, in `appsleutels.json`.
  - Het lid opent de link en tikt "Maak mijn sleutel". Het toestel maakt een passkey met Face ID of vingerafdruk, en daarna start de sessie (zoals in fase 1: cookie, 90 dagen).
- **Daarna** tikt het lid "Log in met Face ID". Dat gebruikt een vindbare passkey (`userVerification: required`).
- **Passkeys op de server:**
  - `@simplewebauthn/server` op versie **13.3.3** precies. Versie 14 vraagt Node 22.
  - De RP-ID is de hostnaam van `APP_BASIS_URL`.
  - Publieke sleutels en tellers staan in `appsleutels.json`.
  - Verandert het adres van de app, dan werken de passkeys niet meer en volgt een nieuwe uitnodiging.
- **In stand `slack`** blijft "Log in met Slack" bestaan. Wie zo inlogt en nog geen passkey heeft, krijgt één keer per week "Zet Face ID klaar, voor als Slack verdwijnt". Een ingelogd lid kan altijd zelf een sleutel toevoegen of een link voor een tweede toestel maken.
- **In het dashboard:**
  - per lid: heeft hij een passkey, en sinds wanneer
  - uitnodiging maken
  - sleutels intrekken (dat stopt ook zijn sessies)
- **Grenzen:** 10 pogingen per uur per IP op `welkom`/`login`, met het IPv6-/64-blok als sleutel (zoals fase 1).

### 7. Leden zonder Slack

- **Alleen in stand `app`** kan de eigenaar in het dashboard een nieuw lid aanmaken (naam) en uitnodigen.
  - Het ID wordt `UKG` plus 8 tekens `[A-Z0-9]`, en wordt gecontroleerd op botsingen. Zo blijven de bestaande mention-patronen werken.
  - Het lid komt in de kanaalleden, zodat het niet als buitenstaander telt. Bij de eerste keer openen ziet het in de Home het gewone aanmeldvenster (`intake_modal`). `users.info` geeft de naam uit de uitnodiging.
- In stand `slack` kan dat niet. Slack zou `<@UKG…>` als onbekende gebruiker tonen.
- Na een kick door het tribunaal kan de eigenaar iemand in het dashboard weer toelaten. Dat haalt hem uit `geweerd` en maakt een nieuwe uitnodiging. Zijn aanmelding doet hij daarna zelf, net als in Slack.

### 8. Pushmeldingen

Zoals fase 1 §6, met `web-push` 4.0.0 en VAPID-sleutels die bij de eerste start in `apppush.json` komen (niet in git):

- **Soorten:**
  - **persoonlijk:** een nieuw postvakbericht dat niet door je eigen tik kwam, of een kanaalbericht van een ander waarin jij genoemd wordt (`<@jou>`)
  - **winst:** loterij, Vetbad-jackpot, zakgeld
  - **weekvijand:** de dagbeurt, en of hij jou raakt
- **Tekst:** bij persoonlijk en alles wat geheim is alleen "De Kroket God heeft iets voor u". Bij winst en weekvijand staat de echte tekst erin.
- **Regels:**
  - hoogstens 3 per lid per dag
  - niets tussen 22:00 en 08:00 (Amsterdam), en ook niets nagestuurd
  - per soort aan of uit te zetten
  - een tik opent het passende scherm
- **Aanroepen in `index.js`:** winst en weekvijand worden expliciet aangeroepen met `stuurPush(userId, soort, tekst, scherm)` op die paar plekken. Persoonlijk volgt vanzelf uit het postvak en uit mentions.

### 9. Het kroket-uiterlijk

Een eigen gezicht, geen Slack-kloon:
- warme frituurkleuren (goudbruine korst, mosterd, paneermeel)
- een nachtstand als "frituurvet bij nacht"
- decreten en berichten van de Kroket God als perkament met zijn icoon
- persona's met hun eigen icoon
- leden met hun profielfoto (of een paneerbal met initialen)
- de tone of voice van de Kroket God in alle teksten ("U", plechtig)

**De app heet "De Tempel"** (besluit van de eigenaar, 11 december 2026), op het beginscherm en in het manifest. **De sfeer volgt de telefoon** (besluit van de eigenaar): licht is perkament, donker is "frituurvet bij nacht".

Vier tabs:
- **Het Kanaal**
- **Het Heiligdom** (de Home; niet "De Tempel", want zo heet de app al)
- **Voor uw ogen alleen** (het postvak, met teller)
- **Ik** (passkeys, meldingen, uitloggen, installatiehulp voor iPhone en Android)

Lettertypen staan in de repo, er worden geen externe fonts geladen. De vensters uit fase 1 blijven vellen van onderen, in de nieuwe stijl.

**Voelt als een echte app** (besluit van de eigenaar: een PWA, "op iphone echt wel als een echte iphone app"):
- **Opstarten:**
  - volledig scherm vanaf het beginscherm (`display: standalone`, statusbalk doorzichtig)
  - een eigen icoon, en opstartschermen per iPhone-formaat
  - de app-schil uit de service worker, zodat hij meteen opent, ook zonder netwerk, met de laatst bekende stand en een melding "geen verbinding"
- **Bewegen als iOS:**
  - grote titels die bij scrollen klein worden
  - schermen die van rechts inschuiven, met terugvegen vanaf de linkerrand
  - vellen van onderen die je omlaag wegveegt
  - tabwissels zonder flits
  - trekken om te verversen
  - View Transitions waar Safari ze kan
- **Gedrag als een app:**
  - de notch en de thuisbalk ontzien (`safe-area-inset`)
  - geen inzoomen op invoervelden (16 px)
  - geen blauwe tikvlakken
  - tekst alleen selecteerbaar in berichten
  - het invoerveld blijft boven het toetsenbord (`visualViewport`)
  - de scroll stuitert niet door achter een vel
- **Telefoonfuncties:**
  - een rood getal op het app-icoon voor het postvak en ongelezen mentions (`setAppBadge`)
  - Face ID via passkeys
  - foto's uit de fotorol of de camera
  - delen via het deelmenu van iOS en Android (Web Share)
  - een installatiehulp die per toestel laat zien hoe "Zet op beginscherm" werkt, en die verdwijnt zodra de app geïnstalleerd is
- **Grenzen van een PWA op de iPhone**, eerlijk in de installatiehulp:
  - installeren via Delen → "Zet op beginscherm"
  - meldingen pas na die installatie (iOS 16.4 of nieuwer)
  - geen trilfeedback
- **Later een native schil.** De app gebruikt alleen relatieve paden en één bestand voor de instellingen. Zo kan Capacitor er later omheen zonder dat er iets herschreven hoeft te worden.

### 10. Overstappen

- In het dashboard komt een kaart **Stand**. Daarop staan:
  - de huidige stand
  - de voortgang van de geschiedenisimport, de emoji en de avatars
  - hoeveel leden kunnen inloggen zonder Slack ("9 van 12 hebben een passkey")
  - de laatste spiegeltijd
- **"Overstappen op de app"**: de eigenaar typt OVERSTAPPEN ter bevestiging. Is Slack bereikbaar, dan plaatst de bot eerst een afscheid in Slack met de link naar de app. Daarna komt `kanaalModus: app` in de instellingen, en stopt het proces netjes. Docker start het opnieuw, nu zonder Slack.
- **"Terug naar Slack"** werkt hetzelfde, met deze regels:
  - **Geblokkeerd zolang er leden zonder Slack zijn** (`UKG…`). Slack kent ze niet. Ze zouden buitenstaander worden en hun mentions zouden in Slack als onbekende gebruiker staan. Het dashboard zegt dat en noemt wie het zijn.
  - **Wat in stand `app` gezegd is, komt niet in Slack.** Borden en berichten uit die periode blijven in de app staan, met het label "alleen in de app". De bot werkt ze bij, telt ze en post in hun draad via de uitzondering van §3. Een reactie die een lid in de app op zo'n bericht zet, blijft lokaal en gaat als `reaction_added` naar de handlers, zoals in stand `app`. Leden die alleen Slack gebruiken, zien die borden niet tot ze aflopen. Meestal is dat binnen een week.
  - **Wat in Slack gezegd is terwijl de bot in stand `app` stond,** haalt de herstelronde bij de eerste start binnen (§3).
  - **Wie in stand `app` geweerd is,** wordt bij de eerste start in stand `slack` ook uit het Slack-kanaal gehaald (`conversations.kick`, in de auditlog). Zo voert de bot het vonnis van het tribunaal ook in Slack uit.
- **Niet automatisch.** Een korte Slack-storing zou anders het gesprek splitsen: berichten in de app die nooit in Slack komen. Slack-storingen zijn kort. Als Slack echt weg is, is één tik genoeg. Kan het dashboard zelf niet, dan werkt ook `KROKET_MODUS=app` in `.env`.

### 11. Data, backups en privacy

- **Nieuw:** `kanaal/` (berichten, `meta.json`, bestanden, emoji, avatars). Ook `appsleutels.json` krijgt er velden bij (passkeys, uitnodigingen) en `apppush.json` komt erbij. Alles in de statemap en in `.gitignore`.
- **Backups.** Na de overstap is `kanaal/` de enige kopie van het gesprek.
  - De dagelijkse backup van `lib/backup.js` (7 dagen, zelfde schijf) neemt de tekst mee: de dagbestanden en `meta.json`.
  - `bestanden/`, `emoji/` en `avatars/` gaan niet zeven keer mee. Die mappen worden alleen aangevuld en nooit overschreven, dus een kopie buiten de server is genoeg.
  - De controle op de backupdekking kent de nieuwe map. Het dashboard toont de grootte van elk deel.
  - Bij de deploy wordt gecontroleerd of de rclone-taak op de server de botmap, met `kanaal/`, buiten de server bewaart. Zo niet, dan komt dat erbij (stap van de eigenaar).
  - `appsleutels.json` en `apppush.json` gaan niet mee (fase 1 §7).
- **Toegang:**
  - Foto's en bestanden alleen met een sessie.
  - Emoji zijn openbaar (`/app/emoji/<naam>`), want de bot gebruikt ze in openbare plaatjes.
  - Profielfoto's alleen met een sessie.
- **Wat buitenstaanders zien:** niets. Ze zien geen kanaal, geen ledenlijst en geen namen. Elke route controleert eerst de sessie en `magApp`.

### 12. Veiligheid

Alles uit fase 1 blijft:
- aparte poort
- `Origin`-controle
- controle op getoonde acties
- grenzen per sessie
- 64 KB voor gewone verzoeken

Daarbovenop:
- **Weergave zonder HTML van buiten.** Tekst wordt eerst ontsnapt en daarna opgemaakt. Links alleen met `http(s)`/`mailto`.
- **Foto's:**
  - geen SVG
  - het type wordt aan de bytes herkend
  - geserveerd met `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, het herkende `Content-Type` en een strikte CSP
- **De interne routes** (`/app/intern/*`) werken alleen op 127.0.0.1 en met het procesgeheim.
- **Uitnodiging en passkey:** de uitnodiging werkt één keer en de challenge vervalt na 5 minuten. Voor de teller van de passkey geldt de controle van SimpleWebAuthn: een teller die steeds 0 blijft mag. Dat doen passkeys uit iCloud-sleutelhanger en Google Wachtwoordmanager altijd. Een teller die terugloopt wordt geweigerd.
- **De uitgestelde punten uit fase 1** worden opgelost voordat `appToegang` op `iedereen` gaat:
  - één IP kan alle logins blokkeren
  - dubbele actie na de time-out van de client
  - token bewaard vóór het afgeven
  - emoji-lijst bij elke Home
  - `.5` als getal
  - slaapjes in een test
  - ephemeral-args die laat veranderen
  - `respond()` in actiehandlers

### 13. Bereikbaar via een Cloudflare Tunnel

Besluit van de eigenaar (11 dec): De Tempel draait op jsprsuperserver in hetzelfde proces als de bot (poort 3002). Telefoons bereiken hem via een Cloudflare Tunnel op een eigen (sub)domein, bijvoorbeeld `tempel.<domein>`. Dit vervangt Tailscale Funnel uit fase 1.

- **`cloudflared` is een container in `compose.yml`**, naast de bot en de waakhond:
  - een vaste image-versie
  - `tunnel --no-autoupdate run`
  - `TUNNEL_TOKEN` uit `~/docker/kroketgod/.env` (nooit in git)
  - `restart: unless-stopped`
  - het compose-profiel `tempel`, zodat hij pas start als de eigenaar dat profiel in die `.env` aanzet. Zonder token draait er dus geen container die steeds opnieuw opstart.

  De tunnel stuurt de hostnaam over het compose-netwerk naar `http://kroketgod:3002`.
- **Poort 3002 blijft op de host aan `127.0.0.1`.** Alleen `cloudflared` en de host zelf bereiken de app-server. Het dashboard (3001) gaat niet door de tunnel en blijft alleen via Tailscale bereikbaar.
- **`APP_BASIS_URL` is `https://tempel.<domein>`.** De RP-ID van de passkeys is die hostnaam. Het domein kiezen we bij de deploy, want de code hangt er verder niet van af.
- **Het IP van de bezoeker** komt uit `CF-Connecting-IP`. Cloudflare zet die header zelf en overschrijft wat de bezoeker stuurt. Ontbreekt hij, dan het laatste adres in `X-Forwarded-For`, en anders het socketadres. Dat is veilig omdat alleen `cloudflared` de poort bereikt.
- **Niets van leden in de cache van Cloudflare.** Cloudflare bewaart bestanden met een statische extensie (`.js`, `.css`, `.jpg` en dergelijke) standaard aan de rand. Daarom krijgt elk antwoord van de app-server een expliciete `Cache-Control`:
  - `private, no-store` voor alles achter een sessie of van een lid: API, stroom, foto's, avatars en postvak
  - `no-cache` voor de app-schil (`/app/`, `index.html`, `sw.js` en het manifest), zodat een deploy meteen doorkomt
  - `public, max-age=86400` alleen voor openbare, vaste bestanden: lettertypen, iconen en `/app/emoji/<naam>`
- **De live verbinding:** de SSE-hartslag van 25 seconden blijft ruim onder de 100 seconden waarna Cloudflare een stille verbinding sluit.
- **Uploads** tot 10 MB blijven ver onder de grens van Cloudflare (100 MB per verzoek).
- **In het Cloudflare-dashboard** staan Rocket Loader en Email Obfuscation uit voor deze hostnaam. Die herschrijven HTML en scripts. De strikte CSP blokkeert dat toch, en dan werkt de app niet meer.

## Bouwvolgorde

1. **Basis:** de live branch `emoji-live` samenvoegen in `zonder-slack`. Conflicten in `index.js`, `dashboard.html`, `deploy.sh` en `lib/instellingen*.js` oplossen. Alle tests groen.
2. **Kanaalopslag** (§2).
3. **Eigen client** (§4) met de dekkingstest.
4. **`LokaleApp`, het register voor `command`/`event`, en het opstarten in stand `app`.** Het harnas krijgt een stand `app`, met de eerste rooktests van begin tot eind.
5. **Spiegel** (§3), getest met een echte `WebClient` tegen een nep-Slack-server op localhost (`slackApiUrl`).
6. **Kanaal-API** in de app-server (§5) voor beide standen, met knoppen onder berichten en in het postvak.
7. **Inloggen zonder Slack en leden zonder Slack** (§6, §7), met het dashboard.
8. **De app:** kroket-uiterlijk, kanaalscherm, postvak, Tempel, inlogschermen en installatiehulp (§9, §5).
9. **Pushmeldingen** (§8).
10. **Overstappen** (§10): de kaart in het dashboard.
11. **De uitgestelde punten van fase 1** (§12).
12. **Eindcontrole:** brede rooktests in stand `app`, de app in stand `app` lokaal in de browser doorlopen, en schermafbeeldingen voor de eigenaar.

## Controle

- **Unit-tests** in de bestaande `node --test`-opzet voor elke nieuwe module.
- **Rooktests in stand `app`** met de echte `index.js`:
  - een mention aan de Kroket God krijgt antwoord (de vaste tekst als terugval, want de LLM is in de proef onbereikbaar)
  - `lekker_kroketje` geeft de Gouden Kroket
  - een `/kroketgod`-commando antwoordt
  - een knop op het raidbord werkt het bord bij
  - een ephemeral komt in het postvak
  - de GIF van `files.uploadV2` komt in de opslag
  - een kick door het tribunaal maakt iemand buitenstaander
  - een persona-post
  - een cron die post
  - de overstap: borden die in stand `slack` zijn geplaatst, worden in stand `app` nog bijgewerkt
- **Spiegeltests:** Slack-gebeurtenissen en schrijfacties komen met de juiste `ts` in de opslag. Dubbel binnenkomen geeft één bericht. Een update van een bericht dat alleen in de app bestaat, gaat niet naar Slack. Het herstel vult een gat.
- **Proefdraaien in de browser:** een script start `index.js` op de Mac. Het zet expliciet:
  - `KROKET_MODUS=app`
  - de Slack-tokens leeg
  - `SLACK_CHANNEL_ID=CKANAAL`
  - een proefmap met de seed van het harnas
  - nep-sleutels voor de LLM en R2

  Dat expliciet zetten is nodig omdat `dotenv` een `.env` kan inladen. In stand `app` wordt Bolt niet gemaakt, dus er wordt niet met Slack verbonden. Het script stopt als de log iets anders meldt dan "Stand: app". Dit is een bewuste uitzondering op de regel "`index.js` nooit lokaal starten", die bestond omdat de bot dan met de echte Slack verbond.
- **Eerste proef na de deploy (stand `slack`):** een bericht uit de app met een mention van de Kroket God moet een antwoord krijgen, en de spiegel moet het met de `ts` van Slack bewaren. Lukt dat niet, dan gaat de app niet open voor iedereen.

## Wat de eigenaar zelf doet

1. **In de Slack-app-config:**
   - user scope `files:write` (foto's uit de app)
   - bot scopes `files:read` (foto's uit Slack bewaren), `groups:read` (kanaalleden) en `users:read` (profielfoto's), voor zover ze er nog niet zijn
   - de gebeurtenissen `reaction_removed` en `emoji_changed`
   - de app **niet** verspreiden ("Manage Distribution" uit laten), want een verspreide app krijgt van Slack strengere grenzen op de geschiedenis
   - opnieuw installeren
   - de punten uit fase 1 die nog openstaan: redirect-URL, `chat:write` en `reactions:write`, `groups:history`, `emoji:read`, client-ID en -secret
2. **De Cloudflare Tunnel (§13)**, in plaats van Tailscale Funnel uit fase 1:
   - in Cloudflare Zero Trust een tunnel aanmaken, met een public hostname (bijvoorbeeld `tempel.<domein>`) naar `http://kroketgod:3002`
   - in `~/docker/kroketgod/.env` op de server: `TUNNEL_TOKEN=<token>` en `COMPOSE_PROFILES=tempel`
   - Rocket Loader en Email Obfuscation uitzetten voor die hostnaam
   - in de `.env` van de bot: `APP_BASIS_URL=https://tempel.<domein>`, en uit fase 1 `SLACK_CLIENT_ID` en `SLACK_CLIENT_SECRET`
   - als redirect-URL in de Slack-app: `https://tempel.<domein>/app/oauth/callback`
3. Deployen met `bash deploy.sh` (de eerste keer in stand `slack`). De spiegel start, en de import loopt op de achtergrond. Controleren of de rclone-taak op de server `kanaal/` buiten de server bewaart (§11).
4. Op een echte iPhone en een Android-toestel inloggen, een passkey maken, meldingen aanzetten en praten. Daarna `appToegang: iedereen`, zodat de leden hun passkey klaarzetten.
5. Overstappen als het moet, of als oefening op een rustige dag en weer terug.

## Beslissingen na de bouwerscheck

Een reviewer las dit ontwerp als bouwer, met de live code ernaast. Dit is daaruit beslist:

- **Besluit van de eigenaar:** een PWA die als app voelt, gebouwd zodat er later een native schil omheen kan (§9).
- **Besluit van de eigenaar:** bereikbaar via een Cloudflare Tunnel op een eigen domein, niet via Tailscale Funnel (§13).
- *Claude:* `cloudflared` staat achter het compose-profiel `tempel`, zodat een deploy vóór het instellen van de tunnel niets breekt (§13).
- *Claude:* elk antwoord van de app-server heeft een expliciete `Cache-Control`, zodat Cloudflare nooit iets van een lid aan de rand bewaart (§13).
- *Claude:* na "Terug naar Slack" blijven berichten uit de app-periode in de app staan. De bot werkt ze bij, post in hun draad en verwerkt reacties via één `ts`-regel in het schrijfpunt. Zo is er geen code per bord nodig (§3, §10). Borden opnieuw in Slack plaatsen zou voor elk bord eigen code vragen.
- *Claude:* in stand `app` volgen de kanaalleden uit `members.json`, uitnodigingen en `geweerd` (§4). Zo kan een lege of halve lijst uit Slack niemand buitensluiten.
- *Claude:* "Terug naar Slack" is geblokkeerd zolang er leden zonder Slack zijn. Wie in stand `app` geweerd is, wordt daarna ook uit het Slack-kanaal gehaald (§10).
- *Claude:* in stand `app` neemt de eigenaar gegoten of eigen emoji op in de emojikluis via het dashboard (§4).
- *Claude:* bij elke start in stand `slack` herstelt de spiegel vanaf de laatste gespiegelde `ts`, met hoogstens één `history`-aanroep per minuut (§3).
- *Claude:* de spiegel draait vóór Bolts `ignoreSelf`, zodat hij ook de eigen uploads van de bot ziet (§3).
- *Claude:* berichten die de app namens een lid plaatst en die Slack als botbericht markeert, worden voor de handlers ontdaan van die markering (§3). De eerste proef na de deploy laat zien of dat nodig is.
- *Claude:* `SLACK_CHANNEL_ID` blijft de identiteit van het kanaal, ook in stand `app` (§1).
- *Claude:* in stand `app` geeft `emoji.list` interne URL's (§4).
- *Claude:* een foto is `file_share`, net als in Slack (§4).
- *Claude:* de tekst van het kanaal gaat in de dagelijkse backups, de bestanden alleen in de kopie buiten de server (§11).
- *Claude:* de teller van de passkey volgt de controle van SimpleWebAuthn (§12).

## Bij de bouw

Waar de bouw afwijkt van dit ontwerp, of iets toevoegt. De redenen staan in de taakverslagen.

- **Stand (§1):** stand `app` alleen als alle drie Slack-tokens ontbreken. Met een halve set blijft het `slack`, en dan stopt de bot op de ontbrekende variabelen, zoals vroeger.
- **Namen (§6, §9):** het tabblad van de Home heet Het Heiligdom, en de passkey-dialoog noemt de dienst De Tempel (`rpNaam`).
- **Bolt (§3):** in Bolt 4.7.2 is `ignoreSelf` zelf de middleware, dus `app.use(ignoreSelf)` en niet `ignoreSelf()`.
- **Testkanaal (§3, §5):** een ephemeral in een testkanaal komt niet in het postvak.
- **Herstelronde (§3):** bij de start en na een gat haalt de spiegel hoofdberichten vanaf het vroegste van `vanaf` en zeven dagen terug, en antwoorden alleen in draden met een `latest_reply` na `vanaf`. De gewone tikken houden hun venster van 3 uur.
- **Profielfoto's (§3, §11):** een gewijzigde profielfoto overschrijft de oude in `kanaal/avatars/`. Alleen `bestanden/` en `emoji/` worden nooit overschreven.
- **Bestanden (§3):** een bestand dat drie rondes op rij niet binnenkomt, wordt de tekstregel "bestand uit Slack, niet bewaard".
- **Foto uit de app (§5):** één verzoek. De body is eerst één regel JSON (`tekst`, `draad`, hoogstens 32 KB), dan een regeleinde, dan de bytes van het plaatje. Niets in de querystring.
- **`files:write` (§5):** een lid dat vóór deze bouw gekoppeld was, mist die scope. Slack zegt dan `missing_scope`, de foto geeft 409 `opnieuw_koppelen`, en de app toont de knop "Koppel Slack opnieuw". `geen_slack` blijft voor een lid zonder werkende koppeling.
- **Grenzen (§5):** naast de 20 berichten per minuut ook hoogstens 60 keer bewerken, weghalen, reageren of gelezen melden per minuut per lid.
- **`response_url` (§4):** het bewijs in de URL is een HMAC van het token, niet het procesgeheim zelf.
- **Knop in een venster (§5, §12):** de route neemt van de telefoon alleen `action` en `state`. De plek van het venster komt van de server.
- **Dubbele tikken (§5, §12):** een actie of commando kan een `idempotentieSleutel` meesturen. Een herhaling binnen 10 minuten krijgt 409 `nog_bezig` zolang de eerste loopt, en daarna het antwoord van de eerste. Een time-out (504) is geen eindantwoord; een fout na de start wel (500), zonder tweede uitvoering.
- **Kanaalleden in stand `app` (§4, §7):** `members.json`, plus open uitnodigingen, plus leden zonder Slack (`UKG…`) met een passkey, plus weer toegelaten leden met een passkey, min `geweerd`. Zonder de passkey-regels is een nieuw lid tussen zijn welkom en zijn aanmelding een buitenstaander.
- **Weg uit het kanaal (§4, §7, §8):** in beide standen loopt elke uitgang langs dezelfde functie (`lidWeg` in `index.js`): een kick, een lid dat in Slack het kanaal verlaat, ontkoppelen in het dashboard en sleutels intrekken. `magApp` vraagt het lidmaatschap dan meteen opnieuw, de live stromen gaan dicht en de pushabonnementen weg. Na een kick of vertrek blijven de sessies staan tot de volgende vraag: dan weigert `toegang` het lid en haalt koppeling en sessies weg.
- **Inloggrens (§6):** een poging telt één keer per ronde, bij `*/opties`, en een geslaagd `klaar` geeft hem terug. De grens blijft 10 per uur per IP-sleutel, welkom en login samen.
- **Pushmeldingen (§8):** een bericht dat de herstelronde na een gat binnenhaalt, geeft nog een persoonlijke melding als het hoogstens 10 minuten oud is. Geen melding voor oudere berichten, voor bewerkingen, of als iemand zichzelf noemt.
- **Pushmeldingen (§8):** een mislukte verzending telt niet mee voor de 3 per dag, en persoonlijk is hoogstens één per minuut per lid.
- **Vastleggen (§10):** dwingt `.env` een stand af (`KROKET_MODUS`, of geen Slack-tokens) terwijl `kanaalModus` op de andere stand staat, dan zet "Vastleggen" op de kaart Stand de instelling gelijk, zonder herstart. Daarna kan de override weg.
- **Geen Slack in stand `app` (§1, §10):** ook bij Vastleggen naar `app` maakt de bot geen verbinding met Slack. Er komt geen afscheid in Slack; de kaart geeft de tekst om zelf te plaatsen.
- **Instellingen (§10):** `kanaalModus` is niet te zetten via `/api/instellingen`, alleen via de kaart Stand met OVERSTAPPEN.
- **IP van de bezoeker (§13):** `CF-Connecting-IP` en `X-Forwarded-For` tellen alleen als de verbinding van loopback of een privé-adres komt (`cloudflared`, de host). Anders geldt het socketadres.
- **Dashboardpoort (§13):** `compose.yml` publiceert poort 3001 nog steeds op alle interfaces van de host. Of alleen Tailscale erbij kan, hangt af van de firewall van de server.
- **Lettertype (§9):** TTF in plaats van woff2.

## Aan de bouwer

- De indeling van de nieuwe modules en van `app/`, en de exacte vormgeving van het kroket-uiterlijk (gebruik de bestaande iconen en het dashboardpalet als vertrekpunt).
- Hoe de spiegel bij het opstarten de opslag vult als die nog leeg is (eerst de laatste 3 uur, daarna de import).
- De standaard-emoji. Een compacte kaart van Slack-shortcodes naar tekens, één keer gegenereerd uit `emoji-datasource` (MIT) en in de repo gezet. Geen runtime-dependency.
- Welke `index.js`-plekken `stuurPush` voor winst en weekvijand krijgen. Neem het kleinste aantal dat de soorten dekt.
- Het harnas niet breken. Bestaande rooktests draaien zoals nu, en stand `app` is een optie.
- `deploy.sh`: nieuwe bestanden in `lib/` en `app/` gaan al mee. `package.json` krijgt `@simplewebauthn/server` 13.3.3 en `web-push` 4.0.0, en de container installeert die bij het starten.

## Risico's

- **Het omwikkelen van `WebClient.prototype`** hangt af van de interne opbouw van `@slack/web-api` 7.15.2. Een test controleert met een echte `WebClient` dat het schrijfpunt elke aanroep ziet. Een upgrade van Bolt moet die test halen.
- **Kleine verschillen tussen echte en nagebootste gebeurtenissen** kunnen een handler anders laten lopen. Daarom de veldenlijst in §4 en de rooktests van begin tot eind.
- **iOS en passkeys of push in een beginscherm-app** gedragen zich per versie anders. Dit moet op echte toestellen getest worden.
- **Het adres van de app** (`tempel.<domein>`) is de RP-ID van de passkeys. Een nieuw domein betekent nieuwe uitnodigingen.
- **De cache van Cloudflare.** Een antwoord zonder `Cache-Control` kan aan de rand blijven staan, en dan ziet de volgende bezoeker het ook. Een test loopt daarom alle routes af (Taak 14).
- **Opslaggroei.** Foto's en GIF's vullen de schijf. De begrenzing per bestand en de dashboardkaart met de grootte maken dat zichtbaar.
- **Andere sessies in `index.js`.** De wijzigingen blijven klein en staan op vaste plekken. Samenvoegen gebeurt per stap.
