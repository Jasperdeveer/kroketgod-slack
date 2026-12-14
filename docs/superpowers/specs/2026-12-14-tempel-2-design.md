# De Tempel 2.0: een echte app, zonder commando's te typen

Vervolg op `docs/superpowers/specs/2026-12-13-tempel-als-app-design.md` (Nachtfrituur). Wat daar staat, geldt nog,
tenzij dit document het vervangt. Mockups: `.superpowers/brainstorm/13554-1797238559/content/richtingen.html`
(richting C) en `richting-c-verder.html` (de rest van de app in C). Die map is lokaal en staat niet in git.

## Waarom

De Tempel ziet er sinds 13 december uit als een app, maar werkt nog als Slack:
- Het Heiligdom is één lange kolom.
- Menu's openen menu's.
- Vensters hebben keuzelijsten met het draaiwieltje.
- Veel functies kan je alleen gebruiken door `/kroketgod …` te typen in Het Kanaal.

Jasper wil een app die native aanvoelt, met dit als kern (in zijn woorden):

> "eigenlijk moet er een soort vertaallaag tussen de app en slack zitten, zodat je in de app gewoon de functies native
> kunt gebruiken, maar dat het in het slack kanaal via de commando's binnenkomt."

Zijn eis van de vorige ronde blijft staan: alles werkt altijd op allebei, "ook als ik iets nieuws toevoeg".

## Wat Jasper besliste

- **Vijf tabs:** Vandaag · Spelen · Het Kanaal · Het Rijk · Ik. "Voor uw ogen alleen" wordt een belletje rechtsboven.
- **Stijl C, "Verhaal en spektakel":**
  - De Kroket God staat groot in beeld.
  - Opdrachten en spellen zijn kaarten om opzij door te vegen.
  - De weekvijand is een eindbaas.
  - Leden zijn speelkaarten of gezichten.
  - De uitslag komt groot in beeld.
  - De kleuren blijven die van Nachtfrituur.
- **Aanpak B: elk scherm met de hand gebouwd in de app**, niet gegenereerd uit een beschrijving.
- **Na de tweede mockup akkoord gegeven op:**
  - het vangnet "Overig" plus een test;
  - cijfers die van de bot zelf komen;
  - Het Kanaal dat blijft zoals het is;
  - alles in één keer bouwen.

## Doelen

1. **Geen commando's meer typen.** Elke functie uit de commandolijst van de bot heeft in de app een eigen scherm.
   - Leden kies je op gezicht, getallen met plus en min, en keuzes met knoppen of kaarten.
   - Alleen echte tekst typ je nog: een reden, een vraag, een beschrijving, een zoekterm, een decreet of bewijs.
2. **De app maakt er onder water het gewone commando of de gewone actie van.**
   - De bot handelt het af zoals uit Slack, en het kanaal ziet hetzelfde.
   - Er komt geen zichtbare `/kroketgod …`-regel in het kanaal. Die zie je in Slack ook niet.
3. **Geen keuzelijsten meer**, ook niet in de vensters van de bot (zie ontwerp §7).
4. **Een overzichtelijke indeling** in vijf tabs met secties en veel beeld: podium, ringen, kaarten, eindbaas, uitslag.
5. **Pariteit blijft gegarandeerd.**
   - Een nieuw commando of een nieuwe Home-knop zonder plek in de app laat een test falen.
   - Tot er een eigen scherm is, werkt hij in "Overig".

## Geen doel

- Spelregels of spellogica veranderen. De bot blijft de enige die rekent en beslist.
- Iets aan Slack veranderen: de Home, de berichten, de commando's.
- Het Kanaal ombouwen. Dat blijft de chat met de Kroket God van 13 december, inclusief typen van `/kroketgod`.
- Inloggen, push, installeren en de zwarte-balkfix (b7ef81d) veranderen.

## Wat het niet mag worden

- **Een app die zelf spelregels narekent**, zoals "max helft van uw bezit" of "1× per dag".
  - Dan lopen app en Slack uit elkaar.
  - Grenzen en status komen altijd van de bot.
- **Een app waarin een functie stilletjes ontbreekt**, of waarin de fortuincode zichtbaar wordt.
  - Het enige echte geheim onder de commando's is de code van het Gefluisterde Voorrecht (`FORTUIN_CODE`, bewaakt door
    `lib/geheim.js`).
  - Let op: `geheimeCommandos()` is ondanks de naam geen geheime lijst. Het is het hele register uit
    `lib/commandoregister.js`, dat de Home al aan iedereen toont onder "Alle commando's".
- **Een app die de Verborgen Hand of de verrader van Rotte Kroket verraadt.** Geen naam, geen hint, ook niet in data
  die de app ophaalt maar niet toont.
- **Iets dat de CSP breekt.** De bestaande regels blijven:
  - geen `style=` in HTML-strings en geen inline `<style>`;
  - `el.style` vanuit JS mag wel.

## Aanpakken

| | Aanpak | Gevolg |
|---|---|---|
| A | Eén commandokaart voor bot en app; de app bouwt schermen uit de kaart. | Nieuwe commando's krijgen vanzelf een scherm; schermen lijken meer op elkaar. |
| **B** | **Elk scherm met de hand bouwen in de app.** | **Per scherm het mooist; een nieuw commando verschijnt niet vanzelf (daarom het vangnet in §8).** |
| C | Alleen de vensters van de bot mooier tekenen. | Snel, maar commando's zonder knop blijven typwerk. |

Jasper koos B. Het risico van B is dat een nieuwe functie in de app ontbreekt. Het vangnet in §8 (test plus "Overig")
dekt dat af.

## Ontwerp

### 1. Navigatie

- **Tabbalk:** Vandaag (zon) · Spelen (dobbelsteen) · Het Kanaal (twee ballonnen) · Het Rijk (tempel) · Ik (persoon).
  - De start-tab is Vandaag.
  - Het Kanaal is de huidige chat, zonder wijzigingen.
- **Belletje rechtsboven** op Vandaag, Spelen, Het Rijk en Ik.
  - Er staat een rode teller op voor ongelezen berichten. Dat is de bestaande teller van het postvak.
  - Tikken opent "Voor uw ogen alleen" als vel dat van onderen omhoog komt. Het gebruikt de bestaande vel-laag in
    `navigatie.js`.
  - Nieuwe berichten gloeien. De knoppen in een bericht werken direct, zoals nu.
- **Een scherm erin duwen** (het detail van een spel of een actie) gaat met de bestaande `navigatie.js`: terug-link
  linksboven en veeg vanaf de rand.

### 2. Vandaag

Van boven naar beneden, zoals de mockup:
1. **Kop met de Kroket God.** Het beeld uit `app/icoon-512.png`, of het beeld dat de bot al gebruikt, groot bovenaan
   en wegvloeiend naar zwart.
   - Er staan de datum op en wat de Home nu onder VANDAAG zet. Dat zijn tot vier statusregels: de eerste groot als
     uitspraak, de rest kleiner eronder.
   - Rechtsboven: het belletje en uw avatar, die naar Ik gaat.
2. **Uw beurt.** Een carrousel van opdrachtkaarten met icoon, titel, beloning en voortgang (`+2 · 0/2`).
   - De kaarten komen uit de beurt-data van de bot: wat de Home nu onder UW BEURT laat zien, plus Raadpleeg.
   - Tik op een kaart en het bijbehorende actiescherm opent, bijvoorbeeld Eer geven of Raadplegen.
   - "alles ›" opent de opdrachtenlijst (`opdrachten`).
3. **Weekvijand als eindbaas.** Een rode kaart met beeld, naam, HP-balk, uw schade, het aantal strijders, en hoeveel
   aanvallen er vandaag nog over zijn.
   - Knoppen: "Val aan" en "Offer-aanval". Dat zijn de bestaande acties `bamischijf_aanval` en `bamischijf_offer`.
   - Is er deze week geen vijand, dan is de kaart er niet.
4. **Wat de Home verder per dag toont**, zoals de meme van de dag, een veiling die loopt of de troon. Dat komt als
   losse kaarten onder de eindbaas, alleen als het er die dag is. De bouwer inventariseert dit uit de Home-blokken.
5. **Wat geen eigen kaart heeft, komt onder "Ook vandaag".** Dat zijn de Home-blokken waarvoor 2.0 geen kaart met de
   hand heeft, getekend door de bloklaag in 2.0-stijl. Voorbeelden:
   - "er loopt een tribunaal tegen u" en de stemming over een gele kaart;
   - de aanwijzingen van Rotte Kroket en de premie;
   - de perkamentkaart van de Verborgen Hand (`verborgenhand_open`) en de sabotageknoppen (`rk_sabotage_*`). Die staan
     alleen in de Home van wie het betreft, dus alleen die ziet ze.

   Zo blijft elk woord en elke knop van de Home zichtbaar (§8).

Trek omlaag om te verversen. Dat vervangt de knop 🔄 Verversen.

### 3. Spelen

- **Bovenaan "Vandaag uitgelicht":** één grote kaart. De bouwer kiest de regel, bijvoorbeeld wat vandaag open is en
  nog kan (casino, veiling op vrijdag, kroket van de dag).
- **Daaronder rijen om opzij door te vegen**, elk met een kop en "alles ›":
  - **Strijd:** Duel, Roof, Troon, Tribunaal, Gele kaart.
  - **Geluk:** Casino, Vetbad (offer), Kroket van de Dag (gok), Loterij, Bingo.
  - **Handel:** Veiling (bied), Aflatenhandel (winkel), Gunnen (gun), Gasten.
  - **Overig:** alles wat nog geen eigen scherm heeft (§8). Is die rij leeg, dan is hij er niet.
- **Elke spelkaart** heeft een plaatje (emoji op een gloeiende kleurvlak), een naam en een statusregel van de bot:
  "klaar", "3 offers", "10 rondes", "ma 09:02", "dicht".
- **De kleur per soort:** strijd rood, geluk groen, handel goud en rijk paars. Het zijn tinten binnen Nachtfrituur.

### 4. Het Rijk

- **Podium voor de top drie:** de nummer 1 in het midden en hoger, met een kroon en een gouden gloed. Daaronder de rest
  van de ranglijst als rijen met plaats, avatar, naam, rang en punten.
- **Het seizoen als paarse kaart:** naam, week, voortgang en uw bijdrage (`seizoen`).
- **Een veegrij met Zegezaal, Galerij en Weefsel.** Daaronder rijen voor de rest van het Rijk:
  - Titels, Kroniek, Archief, Bladzijde en Kerfstok;
  - het Decreet, alleen voor de Opperkroket;
  - Vetgeschrift.

### 5. Ik

- **Portret:** avatar in een roemring, naam in Tempel-letter, en de rang met wat er nog nodig is voor de volgende.
  Daaronder drie cijfertegels: punten, roem en positie.
- **Titels als verzamelkaarten in een veegrij.** Nog niet behaalde titels zijn grijs.
- **Rijen:**
  - Relikwieën, Voorrechten, Actief op u, Sinds uw laatste bezoek, Verbonden en Afwezig melden;
  - Instellingen (meldingen, Face ID, uitloggen en ontkoppelen; de bestaande schermen).

### 6. Actieschermen: de vertaallaag

**De opbouw.** Elk actiescherm is met de hand gebouwd, met een kop, de invoer en één grote knop onderaan. Wat de
knop doet, staat in een kleine, pure functie per actie in een nieuw bestand `app/acties.js`:
- de functie maakt van de invoer de commandotekst, bijvoorbeeld `{ tegen: 'UB' } → "duel Bravo"`;
- of hij maakt er een bestaande actie van: een `action_id` met een `value`, zoals de knoppen van de Home die nu sturen.

**Hoe het binnenkomt.** De app stuurt de commandotekst naar de bestaande route `POST /app/api/kanaal/commando`. Een
actie stuurt hij naar `POST /app/api/actie`. Beide lopen door dezelfde afhandeling als in Slack (`lib/appserver.js`,
`dispatch`). Een naam in de commandotekst is de bijnaam van het lid, zoals een mens hem zou typen. Het lid zelf kies je
altijd op gezicht.

**De soorten invoer** (de bouwstenen, elk één keer gemaakt):

| Soort | Hoe het eruitziet | Voorbeeld |
|---|---|---|
| één lid | gezichtenraster, of speelkaarten om door te vegen (Duel, zoals de mockup) | duel, roof, gun, zegen, tribunaal |
| meerdere leden | kaartjes met gezicht en een vinkje | eer |
| getal | plus en min met een groot getal; grenzen en uitleg van de bot | offer, bied, afwezig |
| keuze | twee tot vier grote knoppen of kaarten | gok krokant/slap, raadpleeg-soort |
| tekst | één tekstvak; het enige wat getypt wordt | reden, frituur, archief, decreet, gelekaart-reden |
| tonen | geen invoer: het scherm toont wat de bot terugstuurt | ranglijst, kerfstok, titels, zegezaal … |

**Bestaande keuzes uit de commandotekst** worden knoppen of kaarten in het scherm. Voorbeelden:
- `troon uitdagen`;
- `aanval offer`;
- `frituur portret van [naam] | [stijl]`;
- `bingo [nummer] [bewijs]`;
- `kroniek [nummer]`;
- `vetgeschrift rangen`;
- `decreet wis`.

**De indeling van de commando's.** Het gaat om de 37 uit de hulplijst (`alleCommandos()`), plus de ongeveer 42 uit het
register (`lib/commandoregister.js`). Die lijsten overlappen. De tabel is voorlopig: de bouwer bevestigt per commando
de argumenten in de code, en zet wat hier niet staat op de plek die de uitleg in het register aangeeft.

| Tab / sectie | Commando's |
|---|---|
| Vandaag | eer, raadpleeg, frituur (Visioen), opdrachten, verhoor, bede, sus, missie |
| Spelen · Strijd | duel, roof, troon, tribunaal, gelekaart, aanval, zondebok, alliantie (+ verbreek, overzicht) |
| Spelen · Geluk | offer, gok, bingo, casino |
| Spelen · Handel | bied, winkel, gun, gasten, invite, paneer |
| Het Rijk | ranglijst, rijk, seizoen, zegezaal, galerij, weefsel, kroniek, archief, bladzijde, kerfstok, titels, vetgeschrift, decreet, zegen, weekoverzicht, klacht, beroep, begenade |
| Ik | afwezig, status, dossier, streaks, uitbreken |
| Ik · Beheer | de register-commando's met `admin: true`, alleen voor de Opperkroket, zoals de Home ze nu onder 🛠️ Beheer zet |
| Het Kanaal | `[tekst]` (de vrije vraag; blijft de chat) |
| Nergens | aanmelden (in de app al gebeurd bij het inloggen) |

**Wie wat ziet.** Commando's die alleen voor iemand gelden, ziet alleen die persoon:
- `decreet` alleen de Opperkroket;
- `zegen` alleen de Profeet van de Week;
- `bede` alleen de drager van de Zwarte Korst.

Of iemand dat is, staat in de stand van de bot (§9). De app beslist het nooit zelf.

**De Home-knoppen en -menu's** krijgen ook hun eigen scherm:
- de beurtknoppen: Raadpleeg, Duelleren, Beroven, Offeren, Casino, Eer geven, Gunnen en Visioen;
- de vier menu's: Spellen, Recht & Raad, Mijn status en Het Rijk;
- Alle commando's.

Waar een knop nu een venster van de bot opent (`open_duel` …), stuurt het eigen scherm de uitkomst als commando of als
de bestaande actie. De bouwer kiest per functie de weg die in de code hetzelfde resultaat geeft als Slack, en legt dat
vast met een test.

**Toestemming voor acties blijft zoals hij is.** `POST /app/api/actie` neemt alleen een knop aan die in een scherm
staat dat de server voor die sessie onthoudt (`schermen.magActie`, `lib/appschermen.js`). Daar verandert niets.
- 2.0 blijft de Home op de achtergrond laden met `GET /app/api/home`, net als nu. Die Home is `schermId 'home'`.
- Een eigen scherm dat een Home-actie stuurt, gebruikt de knop zoals die in die Home staat.
- Is de Home verlopen (30 minuten, of verdrongen na 10 schermen), dan laadt de app hem eerst opnieuw. Dat valt binnen
  de grens van 10 per minuut.
- Acties die alleen als knop bestaan, zoals `claim_*`, `handdruk_*`, `regie_*`, `rk_sabotage_*` en
  `gast_vasthouden_*`, gaan zo ook.
- Commando's lopen via de commandoroute, die deze controle niet nodig heeft.

### 7. Vensters en meerstapsspellen van de bot

**Wat het venster van de bot blijft.** Sommige functies zijn een reeks schermen met eigen regels en beelden van de
bot: de vijf casinospellen, het veilingbord, de Aflatenhandel, de bingokaart, stemmen in het tribunaal en de
Verborgen Hand. Het eigen scherm uit §6 is het begin. Wat daarna komt, blijft het venster van de bot.

**Hoe dat venster eruitziet.** Het venster wordt getekend in de 2.0-stijl, met dezelfde bouwstenen als §6. Een keuzelijst
bestaat niet meer:
- `users_select` → gezichtenraster;
- `static_select`/`overflow` met hoogstens 4 opties → grote knoppen, met meer opties → een lijst om aan te tikken;
- `multi_*` → kaartjes met vinkje;
- `number_input` → plus en min;
- `radio_buttons` en `checkboxes` → knoppen of kaartjes.

Dat zit in `app/blokken.js` en `app/tempellaag.js`, zodat ook een nieuw venster van de bot meteen zonder keuzelijst
verschijnt.

**Waarom niet alles met de hand.** Dit is mijn keuze; Jasper ziet hem in de lijst onderaan. Zo'n reeks overbouwen
herhaalt de regels van de bot in de app, en dat breekt de pariteit.

### 8. Vangnet: altijd in sync, ook bij iets nieuws

**De registratie.** `app/acties.js` exporteert een lijst van alles wat de app een eigen plek geeft:
- per commando het eerste woord;
- per Home-knop de `action_id`;
- per menu-optie de `value`.

**De test** (`lib/`-unit plus een rooktest naast `scripts/rooktest/app-pariteit.js`) faalt met de naam van wat ontbreekt
als een van deze dingen geen plek heeft:
- een commando uit `alleCommandos()` of uit het register (`commandoRegister(…)`, ook de `admin`-regels): het eerste
  woord. `alleCommandos` moet daarvoor in de rooktest-export van `index.js`; verder verandert er niets;
- een knop of menu-optie in de Home-blokken: klassiek en Home 2.0, op een lege en op een volle dag, zoals de rooktest
  nu al bouwt.

**"Overig".** Wat geen eigen scherm heeft, staat automatisch in de rij Overig van Spelen. Het werkt daar zoals nu:
- een commando met een tekstvak, met de `gebruik`- en `verwacht`-tekst als hint;
- een knop of menu-optie via de huidige bloklaag.

Zo werkt een nieuwe functie meteen, en de test zegt dat er nog een eigen scherm moet komen.

**De fortuincode.** Die komt nergens in de app. De registratie wordt alleen gevuld uit de openbare lijsten hierboven,
en de app stuurt alleen wat een lid zelf in een tekstvak typt. De afhandeling in `lib/geheim.js` blijft dus werken
zoals in Slack.

**Woordpariteit met de Home blijft.** `scripts/rooktest/app-pariteit.js` blijft controleren dat elk woord, elke knop
en elke keuze van de Home in de app staat. "In de app" betekent nu: in de kaarten die met de hand gebouwd zijn
(Vandaag, Spelen, Het Rijk, Ik), plus wat de bloklaag tekent onder "Ook vandaag" (§2) en in Overig. De bouwer past de
rooktest daarop aan. Hij mag geen woord of knop meer laten missen dan nu.

### 9. Wat de app van de bot weet: de stand

De schermen hebben cijfers nodig die nu alleen als tekst in de Home staan. Er komt één nieuwe, alleen-lezen route
`GET /app/api/stand`.

**Waar de stand vandaan komt.** `index.js` geeft één functie door aan `startAppServer`, bijvoorbeeld
`deps.appStand(userId)`. Die bouwt de stand uit de functies die de bot al heeft om de Home te maken, bijvoorbeeld
`uwBeurtDelen().status` voor de beurtknoppen. Er komt geen nieuwe spellogica bij; aan Slack verandert niets.

**De handlers blijven zoals ze zijn.** Een grens die nu alleen binnen een handler wordt uitgerekend, wordt niet naar
buiten getild. Voorbeelden: het offermaximum in `voerOffer`, de grenzen voor bied en afwezig, de casinogrenzen. Voor
zo'n scherm geldt:
- de plus-minknop heeft alleen een ondergrens van 1;
- vraagt een lid te veel, dan komt de weigering van de bot met uitleg als uitslag (§10);
- waar de bot een eigen info-uitvoer heeft (`offer` zonder getal toont maximum en offers over), mag het scherm die
  bij het openen ophalen en tonen.

Zo blijft de aanpassing aan `index.js` klein en raakt hij geen live Slack-code.

**Wat erin staat:**

| Onderwerp | Velden |
|---|---|
| U | naam, rang (emoji en titel), punten, roem, positie en aantal leden, roem tot de volgende rang |
| Leden | id, bijnaam, rang en punten; voor het podium, de ranglijst en elke ledenkeuze |
| Uw beurt | de opdrachten met titel, beloning en voortgang |
| Weekvijand | naam, beeld (url of emoji), hp en max, uw schade, strijders, aanvallen over |
| Status per spel | of het kan en de korte regel ("klaar", "3 offers"); voor getallen ook min en max |
| Seizoen | naam, week, voortgang en uw bijdrage |
| Titels | behaald en niet behaald |
| Rollen | Opperkroket, Profeet van de Week, drager van de Zwarte Korst; alleen over uzelf, en nooit een geheime rol |

De velden voor het seizoen en de titels mogen weg als het tonen-scherm het al laat zien.

**Wat er nooit in staat:** wie de Verborgen Hand is, wie de verrader van Rotte Kroket is, en de fortuincode.
- Dat geldt ook voor het lid zelf: de stand zegt nooit "u bent het".
- Wat zo'n lid zelf kan doen (de perkamentkaart, de sabotageknoppen), komt alleen uit de eigen Home-blokken. Het
  verschijnt onder "Ook vandaag" (§2).

**Na een actie** haalt de app de stand opnieuw op.

**Livegang.** Dit raakt `index.js`. Bij de livegang moet de bot dus één keer herstarten, en daarna gaat de server-only
8000-regel er opnieuw op (zie de deploy-notities).

### 10. De uitslag

**Wat er verschijnt.** Na elke actie komt het antwoord van de bot groot in beeld, als vel of over het hele scherm:
- Wat de bot het lid laat zien (`melding`-effecten), staat in een kaart "De Kroket God".
- Veel uitslagen, zoals het duel, zet de bot alleen in het kanaal en niet in een privéantwoord. Het uitslagscherm
  toont daarom ook de berichten die de bot tijdens deze actie in het kanaal zette, uit de kanaalopslag die Het Kanaal
  al gebruikt. Hoe die berichten aan de actie gekoppeld worden, bepaalt de bouwer.
- Opent de bot een venster, dan gaat dat venster gewoon open (§7).

**De toon** volgt uit de punten in de stand, vóór en na de actie:
- meer punten: feestelijk, met confetti en "+3 kroketpunten" in groen;
- minder punten: somber, met een rode tint en "−3";
- gelijk: neutraal, alleen de tekst.

De app leest de uitkomst nooit uit de tekst.

**Afsluiten.** Eén knop "Terug naar …" brengt u naar het scherm waar u vandaan kwam.

### 11. Beweging en grapjes

- **Overgangen:**
  - kaarten veren bij het vegen;
  - een scherm schuift in vanaf rechts, een vel komt van onderen;
  - de eindbaas schudt als u aanvalt;
  - de confetti valt bij winst.
- **`grapjes.js` blijft,** met een paar nieuwe regels voor de nieuwe schermen (lege staten, wachten).
- **Alles respecteert `prefers-reduced-motion`.**
- **Raakvlakken zijn minstens 44 punten.** Het contrast haalt WCAG AA.

### 12. Wat blijft zoals het is

- **Ongewijzigd:** inloggen, uitnodigen, passkeys, push en het postvak (nu achter het belletje), installeren, Het Kanaal
  en de emojikiezer.
- **Uit `app.css`:** de Nachtfrituur-kleuren en de Tempel-letter (DM Serif Display Italic).
- **Blijft gelden:**
  - de zwarte-balkfix (`--onder`, body `--bg`);
  - de CSP;
  - bij elke wijziging aan de schil gaat `VERSIE` in `sw.js` omhoog (nu `tempel-schil-7`).

## Uitrol

1. Bouwen op de branch `zonder-slack` in deze worktree, met tests bij elk onderdeel. `npm test` moet groen zijn.
2. Testen:
   - `node scripts/rooktest/app-pariteit.js` en de nieuwe vangnet-rooktest;
   - proeven in de iPhone-simulator via `scripts/appmodus-proef.js`, met de seedleden UA..UF.
3. Pushen en live zetten alleen met het OK van Jasper, en stap voor stap.
   - Eerst de bot: `index.js` en `lib/`, met een herstart en de 8000-regel opnieuw erop. Dat voegt alleen de route
     voor de stand toe; de huidige app merkt er niets van.
   - Dan de appbestanden, met een nieuwe `VERSIE` in `sw.js`.
   - Na elke stap controleren.

## Wat aan de bouwer is

- De precieze regel voor "Vandaag uitgelicht".
- Of het Duel speelkaarten gebruikt (mockup) en de rest een gezichtenraster, of overal hetzelfde.
- Per commando: commando of bestaande actie, zolang de uitkomst gelijk is aan Slack (§6).
- De vorm van `GET /app/api/stand`, zolang hij de velden van §9 dekt en niets geheims bevat.
- Hoe de schermen over bestanden verdeeld worden. Kleine bestanden per tab hebben de voorkeur boven één groot `app.js`.

## Keuzes die ik maakte (ter controle voor Jasper)

1. Meerstapsspellen van de bot blijven het venster van de bot, getekend in 2.0-stijl zonder keuzelijst (§7). Ze worden
   niet nagebouwd.
2. De stand komt van de bot via één nieuwe alleen-lezen route. Daarvoor is één aanpassing in `index.js` en een herstart
   bij de livegang nodig (§9).
3. De toon van de uitslag volgt uit de punten vóór en na, niet uit de tekst (§10).
4. Postvak achter het belletje; de tab "Voor uw ogen alleen" verdwijnt (§1).
5. `aanmelden` krijgt geen scherm, `[tekst]` blijft in Het Kanaal (§6).
6. Ook de commando's uit het register krijgen een scherm, niet alleen de 37 uit de hulplijst. De beheercommando's
   staan onder Ik · Beheer, alleen voor de Opperkroket (§6).
7. Wat de Home toont en 2.0 geen eigen kaart geeft, staat onder "Ook vandaag". De woordpariteitstest blijft (§2, §8).
8. Toestemming voor acties blijft zoals hij is. 2.0 laadt de Home op de achtergrond, zodat knoppen werken zoals nu
   (§6).
9. Geheime rollen staan nooit in de stand, ook niet over uzelf. De kaarten van die rollen komen uit de eigen Home
   (§9).
10. Grenzen die nu in een handler zitten, worden niet naar buiten getild. Bij te veel antwoordt de bot met zijn eigen
    uitleg (§9).
11. Live zetten in de volgorde: eerst de bot, dan de app (Uitrol).
