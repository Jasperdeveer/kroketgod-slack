# Zonder Slack: wat je zelf doet

De Kroketgod kan nu ook zonder Slack draaien. De leden praten en spelen dan in De Tempel, de app op hun telefoon.
Hieronder staat wat er gebouwd is, wat je zelf doet voordat het live gaat, en hoe de proef van 12 december uitpakte.
Het ontwerp staat in `docs/superpowers/specs/2026-12-11-zonder-slack-design.md`.

## Wat er gebouwd is

| Onderdeel | Wat het doet |
|---|---|
| Twee standen | In stand `slack` draait de bot zoals nu. In stand `app` maakt hij geen enkele verbinding met Slack en loopt alles via De Tempel. |
| De spiegel | In stand `slack` komen berichten, draden, reacties, bestanden, emoji en profielfoto's ook in de eigen opslag (`kanaal/`), met de oude geschiedenis die Slack nog toont. |
| De Tempel | Een webapp voor iPhone en Android, op het beginscherm te zetten. Vier tabbladen: Het Kanaal, Het Heiligdom (de Home), Voor uw ogen alleen (wat de Kroket God alleen aan jou zegt) en Ik. |
| Inloggen | Met een passkey: Face ID of vingerafdruk. Een nieuw lid krijgt een welkomstlink die 7 dagen geldig is en één keer werkt. |
| Leden zonder Slack | In stand `app` maak je in het dashboard een lid aan met alleen een naam, en stuur je hem de welkomstlink. |
| Meldingen | Een melding als de Kroket God je iets toevertrouwt, als iemand je noemt, bij winst en bij wraak van de weekvijand. Hoogstens drie per dag, nooit tussen 22:00 en 08:00. |
| Dashboard | De kaart Stand (overstappen en terug) en de kaart Emojikluis (eigen emoji voor stand `app`). |
| Cloudflare Tunnel | Een extra container in `compose.yml` die De Tempel op internet zet. Hij start pas als je het profiel `tempel` aanzet. |
| Nachtfrituur | De uitstraling sinds 14 december: altijd donker, zwart met gloeiend goud. De app geeft de blokken van de bot zelf vorm: een profielkaart, tegels, lijsten, menu's als eigen schermen, een ranglijst met medailles, echte balken, en Het Kanaal als chat met ballonnen. In Slack verandert niets. |

## Een nieuwe functie toevoegen

Je bouwt een functie alleen in de bot, zoals altijd: blokken in de Home, een venster, een bericht. De app neemt hem
vanzelf over, want hij tekent wat de bot stuurt. Herkent hij een vorm niet, dan tekent hij de blokken gewoon zoals
ze zijn. Er gaat dus nooit een knop verloren.

Kijk daarna of de app alles heeft:

```bash
node scripts/rooktest/app-pariteit.js
```

Die test bouwt de klassieke Home en Home 2.0, met en zonder voortgang, en vergelijkt ze met wat de app tekent. Mist
de app een knop, keuze, veld of woord, dan zegt hij welke en waar die vandaan kwam. Groen betekent: elke knop, keuze,
veld en elk woord van de Home en zijn menu's staat ook in de app. Vensters, het postvak en berichten tekent de app met
dezelfde onderdelen, maar die toetst deze test niet; kijk een nieuw venster dus ook even na op je telefoon.

De grapjes van de app (bij het laden, bij trekken om te verversen, onder het Heiligdom, en als je op je eigen
paneerbal tikt) staan in `app/grapjes.js`. Voeg er gerust een toe; de test `lib/appgrapjes.test.js` let op lengte en
dubbele. Verander je iets aan de app, zet dan `VERSIE` in `app/sw.js` één omhoog, zodat telefoons de nieuwe versie
ophalen.

## Wat je zelf doet

In deze volgorde. Stap 1 tot en met 4 kunnen terwijl de bot gewoon in Slack draait.

### 1. De Slack-app

Op api.slack.com, bij de app van de Kroket God:

- user scope `files:write`, voor foto's uit de app
- bot scopes `files:read` (foto's uit Slack bewaren), `groups:read` (wie er in het kanaal zit) en `users:read`
  (profielfoto's), voor zover ze er nog niet zijn
- de gebeurtenissen `reaction_removed`, `emoji_changed` en `member_left_channel` (die laatste zorgt dat wie uit het
  kanaal gaat of gezet wordt, meteen ook De Tempel kwijt is)
- "Manage Distribution" uit laten, want een verspreide app krijgt van Slack strengere grenzen op de geschiedenis
- wat uit fase 1 nog openstaat: de redirect-URL (zie stap 2), de user scopes `chat:write` en `reactions:write`,
  `groups:history`, `emoji:read`, de client-ID en het client-secret
- daarna de app opnieuw installeren

Leden die De Tempel al aan Slack gekoppeld hebben, missen de nieuwe scope `files:write`. Zolang de bot in stand
`slack` draait, kunnen zij pas een foto plaatsen als ze opnieuw koppelen. De app toont dan zelf een knop daarvoor.

### 2. Het adres en de tunnel

**Kies eerst het definitieve adres**, bijvoorbeeld `tempel.<jouw domein>`, en nodig pas daarna iemand uit. De
passkeys hangen aan die hostnaam. Verander je hem later, dan werkt geen enkele sleutel meer en krijgt iedereen een
nieuwe uitnodiging.

In Cloudflare:

- in Zero Trust een tunnel aanmaken, met een public hostname (het adres hierboven) naar `http://kroketgod:3002`
- voor die hostnaam Rocket Loader en Email Obfuscation uitzetten (die herschrijven de pagina, en dan werkt de app
  niet meer), met een Configuration Rule op `Hostname equals <adres>`
- staat er Cloudflare Access op het domein (bijvoorbeeld een regel voor `*.<jouw domein>`), maak dan in Zero Trust
  een eigen Access-app voor alleen deze hostnaam, met een policy `Bypass` voor `Everyone`. Anders krijgen de leden
  het inlogscherm van Access en werken installeren, passkeys en meldingen niet. De Tempel heeft zelf een slot
  (uitnodiging en passkey).

Op de server:

| Bestand | Regel | Waarvoor |
|---|---|---|
| `~/docker/kroketgod/.env` | `COMPOSE_PROFILES=tempel` | zet de tunnelcontainer aan |
| `~/docker/kroketgod/.env` | `TUNNEL_TOKEN=<token uit Cloudflare>` | de sleutel van de tunnel |
| `.env` van de bot | `APP_BASIS_URL=https://tempel.<jouw domein>` | het adres van De Tempel |
| `.env` van de bot | `SLACK_CLIENT_ID` en `SLACK_CLIENT_SECRET` | inloggen met Slack (uit fase 1) |
| `.env` van de bot | `PUSH_CONTACT=mailto:<jouw mailadres>` | het contact voor de pushdiensten |

Zonder `PUSH_CONTACT` krijgen de pushdiensten `mailto:beheer@localhost`. Apple kan meldingen met dat adres weigeren.

In de Slack-app komt als redirect-URL `https://tempel.<jouw domein>/app/oauth/callback`.

**Controleer de firewall.** `compose.yml` zet het dashboard (poort 3001) open op alle netwerkkaarten van de server,
niet alleen op Tailscale. Of er van buiten Tailscale iemand bij kan, hangt af van de firewall van de server. Test het:
open op een toestel zonder Tailscale (bijvoorbeeld je telefoon op 4G) `http://<adres van de server>:3001/health`. Dat
mag niet laden.

### 3. Deployen

- `bash deploy.sh`, de eerste keer in stand `slack`. De spiegel start, en de import van de geschiedenis loopt op de
  achtergrond. De kaart Stand in het dashboard laat de voortgang zien.
- Zorg voor een kopie buiten de server: in stand `app` staat het gesprek nergens anders meer. De bot bewaart elke
  nacht om 03:15 zelf een back-up in `backups/` (zeven dagen), maar op dezelfde schijf. `scripts/backup-naar-dropbox.sh`
  zet die elke nacht met rclone op Dropbox, met de plaatjes, emoji en avatars van het kanaal erbij. De uitleg voor
  installeren en terugzetten staat bovenin het script. Pushabonnementen en inlogsleutels gaan bewust niet mee: na
  terugzetten zet een lid de meldingen zelf weer aan, en wie geen sleutel meer heeft, krijgt een nieuwe uitnodiging.

### 4. Op echte telefoons proberen

Op een iPhone en op een Android-toestel. Dit kon de proef op de Mac niet laten zien:

| Wat | Hoe | Goed als |
|---|---|---|
| Op het beginscherm | iPhone: Safari, Deel, Zet op beginscherm. Android: Chrome, menu, App installeren. | het icoon is de Kroket God, op Android zonder witte rand |
| Opstartscherm | De Tempel openen vanaf het beginscherm, met het toestel in licht en in donker | een kort opstartscherm in de goede kleur, geen wit vlak |
| Passkey | een welkomstlink openen, Maak mijn sleutel, de app sluiten, opnieuw openen, Log in met Face ID | je komt binnen in Het Heiligdom |
| Zonder netwerk | De Tempel één keer openen, dan vliegtuigmodus aan en opnieuw openen | de app opent met wat hij al had, en meldt dat er geen verbinding is |
| Meldingen | Ik, Meldingen, Laat de Kroket God u roepen, toestaan. Laat dan iemand anders je noemen in Het Kanaal terwijl De Tempel dicht is (tussen 08:00 en 22:00). | er komt een melding, en een tik opent de app |
| Lang indrukken | een bericht lang indrukken | er komt een menu met reacties, Antwoord in een draad, Kopieer tekst (en bij je eigen bericht Bewerk en Haal weg), geen tekstselectie |
| Terugknop | op Android een draad of venster openen en de terugknop gebruiken | het venster sluit, de app blijft open |

Er is geen knop voor een proefmelding. De iPhone toont meldingen alleen als De Tempel op het beginscherm staat, met
iOS 16.4 of nieuwer.

Werkt dit, zet dan in het dashboard bij Instellingen de App-toegang op `iedereen` (`appToegang`), zodat de leden hun
passkey klaarzetten.

### 5. Overstappen

Als Slack echt weg moet, of als oefening op een rustige dag (en weer terug):

1. Dashboard, Systeem, kaart Stand. Typ `OVERSTAPPEN` en kies "Overstappen op de app".
2. Is Slack bereikbaar, dan plaatst de Kroket God daar eerst een afscheid met de link naar De Tempel.
3. De bot stopt en Docker start hem opnieuw, nu zonder Slack.

Terug naar Slack gaat met dezelfde kaart. Dat kan niet zolang er leden zonder Slack zijn: de kaart noemt wie dat zijn.

**Noodschakelaar.** Start de bot niet meer (bijvoorbeeld omdat de Slack-tokens niet meer werken), dan werkt het
dashboard ook niet. Dan:

1. Op de server in de `.env` van de bot de regel `KROKET_MODUS=app` zetten en de bot herstarten
   (`docker restart kroketgod`). Hij start zonder Slack.
2. In het dashboard, kaart Stand: typ `OVERSTAPPEN` en kies "Stand app vastleggen". De bot maakt in stand `app`
   geen verbinding met Slack, dus hij plaatst geen afscheid. De kaart geeft de tekst die je zelf in Slack kunt
   plaatsen, als Slack nog bestaat.
3. Haal `KROKET_MODUS=app` weer weg uit de `.env`. De bot blijft in stand `app`.

Sla stap 2 niet over. Zonder vastleggen zou de bot na het weghalen van de regel bij de volgende start terug naar Slack
gaan, zonder de controles van de kaart.

## De proef van 12 december

Alles draaide op de Mac, zonder Slack en zonder internet: `npm test`, de rooktests en een rondgang door De Tempel en
het dashboard met `scripts/appmodus-proef.js`.

| Wat | Uitkomst |
|---|---|
| `npm test` | 1570 van 1570 groen |
| Rooktests | 39 scripts: 21 helemaal groen, 18 met fouten. Diezelfde 18 falen vandaag ook op de code van vóór deze bouw, met precies dezelfde fouten. Het was zaterdag (weekendrust), en drie lopen tegen de tijdslimiet van 3 minuten. |
| Alle knoppen in stand `app` | `stand-app-breed.js`: alle 58 knoppen één keer geklikt, plus de regie en de inhaalslagen bij het opstarten, zonder fouten (68 controles) |
| Stand `app` van begin tot eind | `stand-app.js`: 52 controles groen |
| De weg van een appbericht door Slack terug naar de bot | `spiegel-keten.js`: 26 controles groen, ook dat iemand die uit het kanaal wordt gezet meteen de app kwijt is |

De rondgang door De Tempel, in licht en donker en op iPhone- en Android-formaat: inloggen, de welkomstpagina tot aan
de vraag om een passkey, berichten, een draad, reacties met de emojikiezer, lang indrukken en bewerken,
`/kroketgod status`, de knop Val aan onder de weekvijand, een venster (Casino) vanuit Het Heiligdom, Voor uw ogen
alleen, Ik en Meldingen, en de installatiehulp. In het dashboard de kaarten Stand en Emojikluis. Alles werkte.

Wat de proef niet kon: echt een passkey maken (de browser op de Mac heeft geen sleutel), echt een melding ontvangen,
en De Tempel echt installeren. Dat is stap 4.

Kleine dingen die opvielen, en die na de eindreview zijn aangepast:

- In een vaste tekst van de Kroket God stond "zweigt" in plaats van "zwijgt".
- De installatiekaart en de installatiehulp zeiden ook op Android "met Face ID". Nu staat er "Face ID of uw
  vingerafdruk".
- De kaart Stand zei "Geschiedenis uit Slack: bezig" als de bot nooit in stand `slack` had gedraaid. Nu staat er dan
  "nog niet gestart".

## Schermafdrukken

Gemaakt met `scripts/schermafdrukken.js` (headless Chrome) terwijl de proef draaide. Ze staan in
`.superpowers/schermen-zonder-slack/`, niet in git. Ze zijn van vóór Nachtfrituur: sinds 14 december is De Tempel
altijd donker en ziet hij er anders uit.

| Bestand | Wat |
|---|---|
| `01-kanaal-iphone-licht.png` | Het Kanaal: berichten, reacties, een draad met 3 antwoorden |
| `02-kanaal-iphone-donker.png` | hetzelfde, donker |
| `03-kanaal-knoppen-iphone-licht.png` | de weekvijand met de knoppen Val aan, Koop een wapen en Laad het kanon |
| `04-draad-iphone-licht.png` | een draad als vel van onderen |
| `05-emojikiezer-iphone-licht.png` | de emojikiezer, met een eigen emoji uit de kluis bovenaan |
| `06-heiligdom-iphone-licht.png` | Het Heiligdom met de installatiekaart |
| `07-heiligdom-iphone-donker.png` | hetzelfde, donker |
| `08-installatiehulp-iphone-licht.png` | de stappen om De Tempel op het beginscherm van een iPhone te zetten |
| `09-postvak-iphone-licht.png` | Voor uw ogen alleen |
| `10-ik-iphone-licht.png` | Ik: sleutels, meldingen, uitloggen |
| `11-meldingen-android-licht.png` | Meldingen op Android: Laat de Kroket God u roepen |
| `12-meldingen-iphone-donker.png` | Meldingen op een iPhone in de browser: eerst op het beginscherm |
| `13-welkom-iphone-licht.png` | de welkomstpagina van een uitnodiging |
| `14-inloggen-iphone-donker.png` | het inlogscherm |
| `15-kanaal-android-licht.png` | Het Kanaal op Android-formaat |
| `16-heiligdom-android-donker.png` | Het Heiligdom op Android-formaat, donker |
| `17-dashboard-stand.png` | dashboard, kaart Stand |
| `18-dashboard-emojikluis.png` | dashboard, kaart Emojikluis |

De twee iPhone-afdrukken van de installatiehulp en de meldingen tonen wat Safari laat zien. Chrome op de Mac doet zich
anders voor; voor afdruk 08 is de Android-knop "Installeer" daarom met de hand op "Toon hoe" gezet.

## De Tempel 2.0

De Tempel heeft sinds 14 december vijf tabs: Vandaag, Spelen, Het Kanaal, Het Rijk en Ik. Elk commando en elke knop van de
Slack-Home heeft een eigen scherm in de app, of wordt zoals in Slack rechtstreeks vanuit de tab verstuurd (een knop zonder
invoer, zoals een deadline of een stem), en het belletje bovenaan toont wat er op u wacht. De regel is "app = Slack":
wat een lid in Slack ziet of kan doen, ziet of kan het ook in de app, op beide Home-versies (klassiek en Home 2.0).
Na elke nieuwe functie van de bot controleert `node scripts/rooktest/app-pariteit.js` dat die regel nog klopt, en
`node scripts/rooktest/app-vangnet.js` meldt een commando of knop zonder scherm; wat er ontbreekt staat in de uitvoer.
`node scripts/rooktest/app-stand.js` bewaakt dat een geheime rol (het perkament van de Verborgen Hand, de sabotage van de verrader) alleen onder "Ook vandaag" staat en nooit als kaart in Spelen.
