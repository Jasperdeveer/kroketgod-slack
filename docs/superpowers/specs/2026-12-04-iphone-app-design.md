# De Kroketgod op de iPhone

4 december 2026. De eigenaar: "is er een manier hoe we dit ook kunnen porten naar iphone? Zonder daar slack voor nodig te hebben? maar wel met dezelfde database?" Gekozen richting: **een webapp op het beginscherm die de bestaande Slack-blokken toont (aanpak A), met eigen visuele schermen voor zes onderdelen, en alles wat in de app gebeurt via het eigen Slack-account van het lid.**

## Waarom

Leden willen spelen en kijken zonder Slack te openen. **Slack blijft (voorlopig) het hoofdkanaal**: de app is een tweede ingang voor bestaande leden, geen vervanging. Daarom moet alles wat iemand in de app doet ook in Slack zichtbaar zijn ("alles wat in de iphone app gebeurt moet wel via slack gecommuniceerd worden"), en een chatbericht aan de Kroket God moet "echt via jouw slack account gestuurd worden".

## Doelen

- Elk lid van het genootschap kan op zijn iPhone de Kroketgod-app openen (via "Zet op beginscherm") en alles doen wat de Slack-Home biedt: stand bekijken, alle spellen en vensters, knoppen, invoervelden.
- Zes onderdelen krijgen een eigen, visueler scherm: **Kroket van de Dag** (stemmen en voorspellen), **de Heilige Aflatenhandel**, **het Casino**, **de weekvijand met het Frituurarsenaal**, **het Vetbad met de Frituurloterij**, en **Mijn status met de ranglijst**.
- Leden kunnen het kanaal meelezen en de Kroket God aanspreken. Hun bericht wordt als henzelf gepost.
- Spaarzame pushmeldingen: iets voor jou persoonlijk, iets gewonnen, de weekvijand slaat toe.
- Dezelfde data: de bot blijft de enige die de JSON-bestanden schrijft.

## Niet-doelen

- Slack vervangen of het kanaal verlaten.
- Een native iOS-app (SwiftUI, TestFlight, App Store).
- Mensen zonder Slack-account of buiten het genootschapskanaal toelaten.
- Het beheerdashboard (poort 3001) in de app of op het publieke internet.
- Vrij chatten in het kanaal vanuit de app. Het invoerveld spreekt altijd de Kroket God aan (zie Kanaal).
- Spelregels veranderen. Limieten, prijzen en kansen blijven waar ze nu zijn.

## Anti-doelen

- **Twee schrijvers op de JSON-bestanden.** Punten raken kwijt als een tweede proces ze ook schrijft.
- **Iets dat in de app gebeurt en niet in Slack te zien is.**
- **Een lid dat via de app iets kan wat in Slack niet mag**, zoals een knop indrukken die hem nooit getoond is, een andere waarde invullen of een limiet omzeilen.
- **Een kapot of leeg scherm.** Faalt een eigen scherm, dan valt het terug op het blokkenvenster van hetzelfde onderdeel.
- **De bot die stilvalt door de app.** Een fout of overbelasting in het app-deel mag Slack-verkeer en cronjobs niet raken.
- **Meldingen die gaan irriteren** ("niet te vaak").
- **Iets van het genootschap dat uitlekt** naar de ruim honderd collega's in de werkruimte of naar het open internet.

## Randvoorwaarden

- De bot (`index.js`, ±22.500 regels, Bolt in Socket Mode) draait in Docker op jsprsuperserver. Alle state staat in ±45 JSON-bestanden in `/home/jspr/kroketgod`, met Slack-ID's (`U08…`) als sleutel.
- Poort 3001 (Bolt `customRoutes`: `/health`, dashboard, `/api/*` achter een Bearer-token) is alleen via Tailscale bereikbaar. Dat blijft zo.
- De spellogica zit in Slack-handlers: 49× `app.action`, `app.view`, 4 events en 1 command. Wat een speler te zien krijgt, gaat via maar een paar aanroepen: `views.open` (15×), `views.update` (6×), `views.publish` (4×), `views.push` (1×) en `chat.postEphemeral` (3×).
- De Home 2.0 gebruikt ook de nieuwe Slack-blokken: `card`, `carousel`, `container`, `alert`, `table`, `data_table`, `data_visualization`.
- Wie geen lid is van het kanaal, krijgt "Deze app is niet beschikbaar." (`isBuitenstaander`).
- Stemmen op de Kroket van de Dag en de gele kaart gaan met emoji-reacties onder een kanaalbericht. De bot telt die bij sluiting met `reactions.get`.
- De eigenaar installeerde de Slack-app zelf. Rechten toevoegen kan zonder goedkeuring van een beheerder.
- De repo is **publiek**. Tokens en sessies mogen nooit in git.
- Container: `node:20-bookworm-slim`, 800 MB geheugen, nachtelijke herstart om 03:00.
- Parallel werk: De Rotte Kroket (6.0) staat op branch `wereld-tribunaal-weekvijand`, met lopende wijzigingen in `index.js`.

## Aanpakken

1. **Gekozen: A, de Slack-blokken in een eigen webapp.** De app vraagt dezelfde blokken op die de bot nu naar Slack stuurt en tekent ze zelf. Een tik op een knop draait de bestaande handler. Alles wat op de Home staat komt in één keer mee, en toekomstige features ook. Voor de zes visuele schermen komt er een eigen laag bovenop, die dezelfde handlers aanroept.
2. Afgevallen: **B, eigen schermen voor elk spel.** Mooier, maar elk spel zou twee keer bestaan en elke nieuwe feature zou apart in de app moeten. Wel gebruikt voor de zes onderdelen die de eigenaar koos.
3. Afgevallen: **C, een native SwiftUI-app.** Kost een Apple-ontwikkelaarsaccount (€99 per jaar) en installatie via TestFlight voor elk lid. Een webapp op het beginscherm kan sinds iOS 16.4 pushmeldingen ontvangen, dus het voordeel is klein.
4. Afgevallen: **een losse server die de JSON-bestanden zelf leest en schrijft.** Dat geeft twee schrijvers op dezelfde bestanden (anti-doel).

## Ontwerp

### 1. Een tweede ingang in hetzelfde proces

- Een aparte HTTP-listener op **poort 3002**, in het botproces zelf. Daar staan alleen de app-routes (statische app-bestanden, `/app/api/*`, `/app/oauth/*`). Het dashboard op 3001 is van hieruit niet bereikbaar.
- `compose.yml` publiceert 3002 alleen op `127.0.0.1` van de host.
- **Tailscale Funnel** op de host maakt `https://<host>.<tailnet>.ts.net` publiek en stuurt het door naar `127.0.0.1:3002`. Er is geen eigen domein of extra dienst nodig. De eigenaar zet Funnel en HTTPS-certificaten aan in de Tailscale-beheeromgeving.
- Elke request in het app-deel draait in een eigen try/catch. Een fout geeft 500 aan de app en wordt gelogd, maar stopt het proces niet. Bodies hebben een maximale grootte (64 KB).
- De code komt in een eigen module (bijvoorbeeld `lib/appserver.js`), zodat `index.js` er maar weinig regels bij krijgt. De app zelf staat in `app/` als statische bestanden: HTML, JS, CSS, `manifest.webmanifest`, service worker en iconen. Geen framework en geen bouwstap, in dezelfde stijl als `dashboard.html`.

### 2. Inloggen met Slack (user token)

- Er komen user scopes bij in de Slack-app: `chat:write` en `reactions:write`. **In dezelfde herinstallatie krijgt de bot `groups:history`**, want het genootschapskanaal is besloten en `conversations.history` faalt nu op `missing_scope` (zie de archief-backfill). Als redirect-URL komt de Funnel-URL in de Slack-config: `…/app/oauth/callback`.
- De app toont "Log in met Slack". Slack OAuth v2 (`user_scope`) levert de user token en het Slack-ID van het lid op.
- **iOS bewaart cookies van een beginscherm-app apart van Safari**, en een OAuth-redirect kan in Safari landen in plaats van in de app. Daarom: de app maakt eerst een inlogpoging met een willekeurig id, opent Slack met dat id als `state`, en vraagt daarna steeds aan de server of die poging klaar is. Lukt de callback (in welke browser dan ook), dan krijgt de app bij de volgende vraag zijn sessie.
- **De poging zit vast aan het toestel dat hem begon.** Anders zou wie een inloglink doorstuurt de sessie krijgen van wie hem afmaakt. Daarom zet de app bij het begin een geheim cookie voor de poging. Komt de callback binnen mét dat cookie, dan is de koppeling meteen rond. Komt hij binnen zonder (in Safari in plaats van in de app), dan toont de callbackpagina een code van 6 cijfers, die het lid in de app intypt voordat de sessie wordt afgegeven. De code is 10 minuten geldig, en na 5 foute pogingen vervalt de poging.
- Na de callback wordt gecontroleerd of de gebruiker lid is (`isBuitenstaander`). Een buitenstaander krijgt dezelfde kale melding als in Slack, en zijn token wordt meteen ingetrokken (`auth.revoke`) en niet bewaard.
- De sessie is een cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) die 90 dagen geldig is en bij gebruik wordt verlengd. Bij elke POST wordt de `Origin`-header gecontroleerd.
- User tokens en sessies staan in een nieuw bestand `appsleutels.json`, alleen leesbaar voor de eigenaar van het bestand, in `.gitignore`. Een token gaat **nooit** naar de telefoon; de server gebruikt hem namens het lid.
- Uitloggen trekt de sessie in. "Ontkoppel Slack" trekt ook de token in. In het dashboard ziet de eigenaar wie gekoppeld is en kan hij dat intrekken.
- Toegang wordt gefaseerd geopend via de instelling `appToegang`: `eigenaar` (standaard na deploy) of `iedereen`, instelbaar in het dashboard. Dat werkt net als de bèta van Home 2.0.

### 3. Het blokkenscherm (de basis)

**Een nep-Slack-client.** De app-server roept bestaande code aan met een `client` die naar buiten gewoon Slack is, op één ding na. `views.open`, `views.update`, `views.push`, `views.publish` en `chat.postEphemeral` worden opgevangen en als scherm naar de app teruggestuurd. Na een tik gaan het privé-antwoord (`chat.postEphemeral`) en de Home daarnaast óók naar Slack, via de gewone Slack-rij en zonder dat de app daarop wacht: Slack krijgt zo wat een tik in Slack zelf zou geven (besluit van de eigenaar, 8 december 2026). De Home gaat één keer per tik, na afloop, via de echte `publiceerHome` met zijn terugval (zonder beelden, klassiek); een privé-antwoord dat pas na de 504 komt, staat dan zowel in Slack als in het postvak. Alleen de Home bekijken in de app stuurt niets naar Slack. Vensters blijven in de app, want Slack opent die alleen met een echte `trigger_id`. Al het andere (`chat.postMessage` in het kanaal, `chat.update`, `reactions.*`, `conversations.*`) gaat ongewijzigd door naar de echte Slack-client. Daardoor blijven kanaalmeldingen precies zoals ze nu zijn.

- **Home:** `publiceerHome(nepClient, userId)` aanroepen en de opgevangen `views.publish` teruggeven. Er is geen tweede Home-bouwer nodig.
- **Acties:** de registraties van `app.action` en `app.view` gaan ook naar een eigen register. Dat gebeurt op één plek, voordat de handlers worden geregistreerd. Er hoeft dus geen enkele handler te veranderen. Een tik in de app wordt een Bolt-achtige `body` met `user.id`, `actions`, `view.state.values` en `private_metadata`, plus een `ack` die `response_action` (`errors`, `update`, `push`, `clear`) opvangt. Daarna roept de server de passende handler aan met de nep-client.
- **Alleen wat getoond is, mag ingedrukt worden.** Slack garandeert dat een knop echt in een view van dat lid stond; de app moet dat zelf doen. De server onthoudt per sessie welke `action_id`'s en waarden in de laatste schermen stonden, en voert alleen acties uit die daarbij horen. Invoervelden worden nog steeds door de handlers zelf gecontroleerd, zoals nu. Wat Slack bij Verstuur zelf toetst (min_length, max_length, getalgrenzen, http(s), max_selected_items), toetst de app-server ook: de app toont dan de foutregel onder het veld en de handler draait niet. Een knop in een venster stuurt, net als in Slack, de ruwe invoer mee.
- **Knoppen onder kanaalberichten** (veiling bieden, tribunaal stemmen, dubbel of niks) werken in de kanaalweergave ook. De `body` krijgt dan het echte `message` en `channel` mee, zodat `chat.update` op het echte bericht in Slack landt.
- **Alleen in Slack** (uit de handlerronde van 4 december 2026):
  - Tot de kanaalweergave er is, werken de knoppen die alleen onder kanaalberichten staan alleen in Slack: `verbond_accepteer`/`verbond_weiger`, `vetbad_dubbel`, `bede_inwillig`/`bede_weiger`, `tribunaal_kick`, `verhoor_gok_*`, `wapen_kies` en `kanon_inleg` (raidbord), `regie_stad_*`, en `gast_nieuw_open`/`gast_bekend_open` onder een uitlichting. Verbond en dubbel of niks halen hun knop weg met `chat.update` op `body.message.ts`; zonder het echte `message` en `channel` slaan ze dat stil over.
  - De proef van het perkament (`/kroketgod perkament proef`) kan alleen in een testkanaal. De Home-commando's draaien in het hoofdkanaal en weigeren hem.
  - Een eigen plaatje uploaden als gastavatar (`file_input`). De app toont dat veld niet; leeg gelaten schildert de Raad een portret.
  - Knoppen in oude berichten van weggehaalde functies (`wissel_`, `ambt_`, `beurs_koop_`). Ze doen ook in Slack niets.
- **Weergave:** alle bloktypes die de bot gebruikt, inclusief die van Home 2.0. Een `data_visualization` mag een eenvoudige grafiek of tabel worden. Voor tekst: vet, cursief, doorgestreept, code, links, `<@U…>` als naam en `:emoji:`, met de eigen werkruimte-emoji uit `emoji.list` (gecachet). Een onbekend bloktype wordt een nette regel "bekijk dit in Slack", nooit een crash.
- Vensters openen als een vel van onderen, met terug, sluiten en versturen zoals in Slack.
- **Berichten voor u.** De bot stuurt veel privéberichten als ephemeral, op 24 plekken via de ene helper `postEphemeral`, en vaak vanuit cron of events: de uitnodiging van de Verborgen Hand, verlopen beurten, straks de geheime trekking van 6.0. Wie alleen de app gebruikt, zou die missen. Daarom bewaart die helper een kopie per lid in `appberichten.json`, en de app toont die in een postvak "Voor uw ogen alleen" met een teller. Ephemerals die de app zelf opriep, verschijnen meteen in beeld en niet nog eens in het postvak. Komt het antwoord op een knop of venster pas na de time-out van 20 seconden (de app kreeg dan een 504), dan gaat het wél naar het postvak: een late melding, een laat venster als bericht, en de melding bovenaan een late Home. Bewaard worden hoogstens 50 per lid, en niets ouder dan 7 dagen. In Slack verandert er niets.

### 4. Zes eigen schermen

Elk eigen scherm leest zijn gegevens via een klein leesendpoint, dat de bestaande `load*`-functies gebruikt. Het **voert acties uit via hetzelfde register als hierboven**, dus regels, limieten en kanaalmeldingen blijven op één plek. Lukt het eigen scherm niet (fout, ontbrekende data), dan toont de app het blokkenvenster van hetzelfde onderdeel.

1. **Kroket van de Dag.** Grote kaart met de kroket van vandaag en twee grote knoppen: 🍞 krokant en 💀 slap korstje. Stemmen = een **echte reactie van het lid** onder het pollbericht, via de user token (`reactions.add`). Wisselen = de oude reactie weghalen en de nieuwe plaatsen. De telling bij sluiting blijft ongewijzigd. Daaronder het voorspellen (de bestaande gok-actie), en na de uitslag de uitslag zelf.
2. **De Heilige Aflatenhandel.** Een etalage met een kaart per power-up: plaatje of icoon, prijs (met korting voor rang of titel), wat het doet, en of je hem al hebt. Kopen gebeurt via de bestaande `winkel_koop_*`-actie, dus het kanaal ziet het zoals nu.
3. **Het Casino.** De vijf spellen, groot, met de bestaande plaatjes (resvg, op R2/imgbb) en een korte onthul-animatie. Inzet, limieten en gokpauze komen uit de bestaande handlers.
4. **Weekvijand + Frituurarsenaal.** De vijand met portret, HP-balk, je aanvallen en de GIF per klap (van R2). Daaronder het arsenaal met wapens kopen, kiezen en de kanon-inleg, via de bestaande acties.
5. **Vetbad + Frituurloterij.** Offeren met een inzet-schuif die tot je echte plafond loopt, de Vetpot-teller, dubbel of niks na een winst, en je loten voor de maandagtrekking.
6. **Mijn status + ranglijst.** Punten, rang, titels, relikwieën en voorrechten als echt scherm, en de ranglijst met jou gemarkeerd.

### 5. Kanaal en de Kroket God

- Een tab **Kanaal** toont de laatste ±50 berichten van het genootschapskanaal (bot-token, `conversations.history`, mogelijk door `groups:history` uit §2), met namen en avatars uit `members.json`.
- **Reacties onder een bericht zijn knoppen**, zoals in Slack. Een tik zet of haalt de reactie van het lid weg, via de user token (`reactions.add`/`reactions.remove`). Zo werken alle emoji-stemmingen vanuit de app, zoals de voordracht voor de gele kaart en het gastendebat, zonder dat aan de telling iets verandert. Een draad opent met `conversations.replies`. De server cachet dit kort (±15 seconden) om binnen de Slack-limieten te blijven. Plaatjes van de bot (publieke R2/imgbb-URL's) worden getoond. Privé-uploads van leden worden in versie 1 een regel "📎 bijlage, bekijk in Slack".
- Onderaan staat **één invoerveld dat altijd de Kroket God aanspreekt.** De server post namens het lid (user token) `<@Kroketgod> …` in het kanaal. Slack ziet een gewone mention, dus de bestaande `app_mention`-route (met prompt-veiligheid, cooldowns en de LLM-keten) antwoordt zoals altijd. De app ververst tot het antwoord er staat. Hoogstens een paar berichten per minuut per lid.

### 6. Pushmeldingen

- Web Push met VAPID-sleutels, via het npm-pakket `web-push`. Dat is een nieuwe dependency, maar de versleuteling en ondertekening zelf schrijven is het risico niet waard. Abonnementen staan in `apppush.json` (`.gitignore`). Op iOS werkt dit alleen vanaf het beginscherm, en het lid geeft zelf toestemming met een tik.
- Eén functie `stuurPush(userId, soort, tekst, scherm)`, aangeroepen op de plekken waar het nu al gebeurt:
  - **persoonlijk:** je wordt uitgedaagd tot een duel; een verbond- of bede-verzoek aan jou; je staat voor het tribunaal.
  - **winst:** loterij gewonnen, Vetbad-jackpot, zakgeld op maandag.
  - **weekvijand:** de dagbeurt van de weekvijand, en of hij jou raakt.
- **Tekst op het vergrendelscherm, per soort** (besluit van de eigenaar): bij **winst** en **weekvijand** staat de echte tekst erin ("U won de Frituurloterij: 23 punten"). Bij **persoonlijk** en alles wat geheim is (tribunaal, verzoeken, Verborgen Hand, geheime rollen) staat alleen "De Kroket God heeft iets voor u". Wat het is, zie je pas in de app. Twijfel je bij een nieuwe meldingsplek, kies dan neutraal.
- Regels: **hoogstens 3 per lid per dag**. **Tussen 22:00 en 08:00 (Amsterdam) wordt niets verstuurd**, en ook niets nagestuurd, want het staat toch in Slack. Per soort aan of uit te zetten in de app. Een tik op de melding opent het passende scherm.

### 7. Data en bestanden

- Nieuw: `appsleutels.json` (user tokens en sessies), `apppush.json` (abonnementen en de dagteller) en `appberichten.json` (het postvak). Alle drie in `.gitignore`.
- `appsleutels.json` gaat **niet** mee in `backups/`. Een gelekte backup mag geen tokens bevatten waarmee iemand namens leden kan posten. Na een herstel logt iedereen gewoon opnieuw in.
- Alle bestaande bestanden blijven ongewijzigd. De app schrijft niets rechtstreeks: alles gaat via bestaande functies in hetzelfde proces.

## Bouwvolgorde

1. **Fundament:** de listener op 3002, Funnel, Slack-login, de nep-client met het register en de controle op getoonde acties, en het blokkenscherm voor de Home en alle vensters. Eerst alleen voor de eigenaar (`appToegang: eigenaar`). Na deze stap kan de eigenaar alles spelen vanaf zijn iPhone.
2. **Kanaal en de Kroket God.**
3. **Eigen schermen**, in deze volgorde: Kroket van de Dag, Aflatenhandel, Casino, Weekvijand + arsenaal, Vetbad + loterij, Status + ranglijst. Elk scherm is los op te leveren.
4. **Pushmeldingen.**
5. **Openzetten voor iedereen** (`appToegang: iedereen`), met een korte verkondiging in het kanaal.

**Branch:** een nieuwe branch vanaf `wereld-tribunaal-weekvijand`, want dat is wat live draait. `master` loopt 96 commits achter en mist onder meer Home 2.0 en de Frituurloterij. Stap 1 en 2 kunnen meteen beginnen. Ze raken `index.js` maar op een paar plekken (het register vóór de handlers, de listener bij het opstarten, de kopie in `postEphemeral`), dus herbaseren op De Rotte Kroket (6.0) blijft klein. 6.0-handlers komen via het register vanzelf in de app. Het eigen weekvijandscherm (stap 3) wordt pas gebouwd als 6.0 live staat, zodat de sabotage ("Ranzig vet") er meteen in zit.

## Beslissingen na de bouwerscheck

Een reviewer las dit ontwerp als bouwer. Wat daaruit kwam, is zo beslist:

- **Pushtekst per soort.** Besluit van de eigenaar, zie §6.
- *Claude:* de inlogpoging zit vast aan het toestel, met een code van 6 cijfers als de callback in Safari landt (§2). Dit is een beveiliging, geen optie.
- *Claude:* de bot krijgt `groups:history` in dezelfde herinstallatie (§2), anders kan de app het kanaal niet tonen.
- *Claude:* reacties in de kanaalweergave zijn tikbaar, zodat alle emoji-stemmingen vanuit de app werken (§5).
- *Claude:* het postvak "Voor uw ogen alleen" voor ephemerals die de app niet zelf opriep (§3), zodat wie alleen de app gebruikt de Verborgen Hand niet mist.
- *Claude:* bouwen vanaf de live branch, met het weekvijandscherm na 6.0 (Bouwvolgorde).
- *Claude:* tokens niet in de backups (§7).

## Aan de bouwer

- De precieze bestandsindeling van `lib/appserver.js` en `app/`, en de vormgeving van de schermen. Gebruik de bestaande kroket-uitstraling: de iconen, de kleuren van het dashboard en de tone of voice van de Kroket God.
- Hoe het register de matchers van Bolt nabootst (strings en regexen, zoals `/^casino_(naar|inzet|zet)_/`).
- Hoeveel schermen per sessie in de controle op getoonde acties blijven (voorstel: de laatste 10, en hoogstens 30 minuten).
- Welke `body`-velden handlers echt lezen (`trigger_id`, `container`, `view.id`, `response_url`). Die worden zo goed mogelijk nagebootst. Een handler die `respond` gebruikt, krijgt een `respond` die het antwoord als melding in de app toont.
- Rooktests: het register, de nep-client, de controle op getoonde acties en de pushregels (daglimiet, nachtrust) krijgen elk een kleine test in de bestaande `node --test`-opzet.
- Na de eerste deploy wordt de app toegevoegd aan de JSPR-hub.

## Risico's

- **iOS en OAuth:** het gedrag van een beginscherm-app bij een externe login verschilt per iOS-versie. Daar is de inlogpoging met polling voor bedoeld, en dat moet op een echte iPhone getest worden.
- **Handlers die op Slack-details leunen:** een handler die bijvoorbeeld `body.channel` gebruikt om een testkanaal te herkennen, kan in de app anders reageren. Tijdens stap 1 alle 49 handlers één keer langslopen.
- **Een mention met een user token:** nog niet getest of `app_mention` en de filters in de berichtroute (bot-berichten, `subtype`) een via de API geplaatst gebruikersbericht precies zo behandelen als een getypt bericht. Dat is de eerste proef in stap 2.
- **Slack-limieten:** het kanaal meelezen en de Home vaak verversen kosten API-calls. Daarom de cache, en geen automatisch verversen als de app op de achtergrond staat.
- **Publiek internet:** het botproces is voor het eerst van buitenaf bereikbaar, al is het alleen het app-deel. Daarom staan alle bovenstaande maatregelen (aparte poort, sessies, controle op getoonde acties, limieten, Origin-controle) vast en zijn ze niet optioneel.
