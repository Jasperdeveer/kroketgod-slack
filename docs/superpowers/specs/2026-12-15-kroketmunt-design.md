# Kroketpunt (KROK): de kroketpunten als memecoin

Datum: 15 december 2026 · branch `zonder-slack` · status: ontwerp, ter goedkeuring

## Waarom

Jasper wil dat de kroketpunten een memecoin worden: een munt op een echte blockchain, voor de grap en het
gevoel, zonder waarde. Zijn woorden: "ik wil dat het een memecoin wordt. heeft niks met gokken te maken, het
heeft geen waarde." De lol zit erin dat je saldo als munt op een echte blockchain-verkenner staat, met een
naam, een symbool en een lijst houders.

## Doelen

- Elk lid heeft een wallet waarin zijn kroketpunten als munten staan, zichtbaar op een openbare
  blockchain-verkenner.
- Leden hoeven niets te installeren, geen sleutels te bewaren en niets te betalen.
- Je ziet je wallet in De Tempel én in Slack (Jaspers regel: elke functie op beide).
- Wie wil, koppelt zijn eigen wallet (bijv. MetaMask op de iPhone) en ziet zijn KROK in die app. Jaspers
  woorden: "kun je die wallet ook laden in een crypto app op je iphone? dat wil ik namelijk".
- Het spel verandert niet: de spellen, het casino, de reset en het zakgeld werken precies zoals nu.

## Niet-doelen

- Handelen, verkopen, ruilen of een koers. De Beurs is in november 2026 bewust geschrapt en komt niet terug.
- Leden die zelf munten naar elkaar sturen buiten het spel om.
- Sleutels van botwallets aan leden geven. Wie de munt in een app wil, koppelt zijn eigen wallet.
- Koppelen met één tik via MetaMask (netwerk en munt automatisch toevoegen, handtekening). Kan later bovenop
  het koppelen met een geplakt adres.
- Een echt netwerk (mainnet).

## Anti-doelen (dan is het mislukt, ook al werkt het)

- De munt krijgt waarde of wordt verhandelbaar. Daarom alleen een testnetwerk.
- De blockchain verraadt iets wat het spel geheim houdt: wie anoniem fluisterde, wie de Verborgen Hand is, wie
  de Rotte Kroket-verrader is, of namen van leden. Op de keten staan nooit namen en nooit losse betalingen,
  alleen naamloze adressen met hun stand per nacht.
- Een storing van de blockchain of een lege gastank legt het spel stil of laat punten verdwijnen.
- Een sleutel belandt in git, in een log, in een test of in een bericht (de repo is publiek).

## Randvoorwaarden

- Netwerk: het testnetwerk van Base (Base Sepolia), netwerknummer 84532, openbare RPC
  `https://sepolia.base.org`, verkenner `https://sepolia.basescan.org`. Op 15 dec gecontroleerd: de RPC geeft
  `0x14a34` (= 84532).
- `scores.json` blijft de enige bron van waarheid voor kroketpunten. De keten is een spiegel.
- Alle punten lopen nu via `pasScoreAan` (74 aanroepen) en `verplaatsPunten` in `index.js`. De munt mag geen
  van die aanroepen veranderen.
- De bot draait in Docker. Bij elke start draait `npm install --omit=dev`, dus een nieuwe runtime-afhankelijkheid
  komt mee via `package.json` en de lockfile. Dev-afhankelijkheden komen niet op de server.
- Het proces draait op UTC; `planCron` plant in Europe/Amsterdam. Bezette nachttijden: 00:05, 03:15, 03:40,
  04:30, 06:15, zondag 23:45/23:55/23:59 (de weekreset). De back-up naar Dropbox draait om 04:00 (host-crontab).
- Nieuwe statusbestanden moeten in de back-up geregistreerd worden (bij een feature of in `BACKUP_BASIS`),
  anders waarschuwt de bot bij opstart.
- De Tempel: CSP blijft `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors
  'none'`. Geen `style=`, geen inline script, alles via esc()/DOM. Nieuwe schilbestanden in SCHIL (`app/sw.js`),
  `lib/appserver.js` STATISCH en de script-tag in `index.html`, en VERSIE omhoog.
- Na elke nieuwe functie: `app-pariteit`, `app-vangnet` en `app-stand` (rooktests) groen. `app-vangnet` eist
  dat elk commando ook een scherm in de app heeft.
- Buitenstaanders (niet-leden) zien geen Kroketgod-inhoud; het nieuwe commando valt onder dezelfde poort.

## Aanpakken

1. **Echt netwerk (Base of Solana mainnet).** Voelt het echtst, maar kost echt geld om live te zetten, iemand
   kan een handelspool openen en dan heeft de munt waarde, en dan spelen het casino en de loterij met iets van
   waarde. Valt af op de anti-doelen.
2. **Testnetwerk, elke puntenwijziging meteen op de keten.** Levendig, maar elke betaling wordt een openbare
   transactie met tijdstip: een anonieme fluistering van 1 punt is dan terug te vinden. Ook veel transacties en
   een kwetsbare koppeling met elke spelactie. Valt af.
3. **Testnetwerk, één keer per nacht alle saldi tegelijk (gekozen door Jasper).** De bot beheert alle wallets en
   zet elke nacht in één transactie de saldi gelijk aan `scores.json`. De keten toont alleen eindstanden per dag,
   nooit losse betalingen, en dus niet meer dan de ranglijst. Spel en keten zijn los: valt de keten weg, dan
   speelt iedereen door.

## Ontwerp

### De munt (contract)

- Een eigen, minimaal ERC-20-contract met 0 decimalen (1 munt = 1 kroketpunt). Naam `Kroketpunt`, symbool
  `KROK` (keuze van Jasper).
- Alleen de eigenaar (de bot) kan saldi zetten, met één functie die een lijst adressen en een lijst saldi
  krijgt en per adres het verschil bijmaakt of verbrandt. Bijmaken en verbranden geven de gewone ERC-20
  `Transfer`-events van en naar het nuladres, zodat de verkenner het als token met houders toont.
- Geen handel: overboeken tussen wallets hoeft niet te werken. Het contract mag `transfer`/`approve` hebben of
  weglaten, zolang de verkenner het als token herkent (keuze van de bouwer).
- Het gecompileerde contract (ABI en bytecode) gaat als bestand in de repo, zodat de server geen compiler nodig
  heeft. De broncode staat ernaast.

### Wallets van de bot

- De bot heeft één geheime zaadzin (mnemonic) in de `.env` op de server. Daaruit komt de botwallet (eigenaar
  van het contract, betaalt het gas) en per lid een eigen afgeleide wallet.
- Welk lid welk afleidingsnummer heeft, staat in een nieuw statusbestand (`munt.json`), samen met het
  contractadres en de laatste synchronisatie. Een nummer wordt nooit hergebruikt.
- Op de keten staan geen namen, alleen adressen. Botwallets ondertekenen nooit iets.

### Eigen wallet koppelen

- Een lid kan in plaats van zijn botwallet een eigen adres koppelen: in De Tempel (Ik → kaart "Kroketpunt (KROK)" → "Koppel uw
  eigen wallet", adres plakken) of in Slack met `/kroketgod wallet koppel [adres]`. `/kroketgod wallet
  ontkoppel` (of de knop in De Tempel) zet hem terug op zijn botwallet.
- Het adres moet een geldig EVM-adres zijn (met controlecijfers gecontroleerd). Geweigerd: het nuladres, het
  contract, de botwallet, de botwallet van een lid, en een adres dat al bij een ander lid hoort. Eén adres
  hoort bij hooguit één lid.
- Geen handtekening als bewijs van eigendom: plakt iemand een verkeerd adres, dan gaan alleen zijn eigen
  waardeloze munten daarheen, en hij kan het zelf weer veranderen.
- De volgende nacht staat het saldo op het nieuwe adres en gaat het oude adres naar 0.
- Het lid houdt zijn eigen sleutel; de bot ziet die nooit. Heeft het lid zelf test-ETH, dan kan hij KROK
  overboeken, maar de nachtelijke synchronisatie zet elk saldo weer gelijk aan de ranglijst (het contract laat
  de eigenaar ook van een gekoppeld adres verbranden). De Kroket God mag daar iets van vinden.
- De Tempel en Slack tonen bij een gekoppelde wallet de gegevens om KROK in de app te zetten, elk met een
  kopieerknop (in Slack als code om te kopiëren): netwerknaam `Base Sepolia`, RPC `https://sepolia.base.org`,
  netwerknummer `84532`, valuta `ETH`, verkenner `https://sepolia.basescan.org`, en voor de munt het
  contractadres, symbool `KROK` en `0` decimalen. Plus één regel tip: gebruik hier een nieuwe, aparte wallet,
  anders kan iemand uw adres aan uw andere crypto koppelen.
- Gecontroleerd op 15 dec 2026: MetaMask op iOS kan een eigen netwerk toevoegen en een munt importeren via het
  contractadres. Een adres alleen bekijken (watch-only) kan MetaMask op de telefoon niet; daarom koppelen met
  een eigen wallet.

### Synchronisatie

- Elke nacht om 05:10 (Amsterdam), alleen als de munt aan staat en er een contract is: de bot leest
  `scores.json`, bepaalt per lid het gewenste saldo, vergelijkt met de keten en stuurt alleen de verschillen in
  één transactie.
- Wie geen lid meer is, gaat één keer naar 0.
- Weekreset: zondag 23:59 gaan de punten naar 0, dus maandagnacht 05:10 verbrandt de keten alles; het zakgeld
  van maandag 08:00 verschijnt in de nacht van dinsdag. Dat is de bedoeling: de munt volgt de kroketpunten.
- Lukt het niet (netwerk plat, geen gas, fout), dan logt de bot het, probeert het de volgende nacht opnieuw en
  verandert er niets aan het spel. Geen eigen herhaallus die het netwerk bestookt.
- De eigenaar kan op het dashboard een synchronisatie meteen starten.

### Wat leden zien

- **De Tempel, tab Ik:** een kaart "Kroketpunt (KROK)" met het saldo zoals het nu op de keten staat (en wanneer
  dat was), het wallet-adres (botwallet of eigen wallet), een knop "Bekijk op de blockchain" naar de verkenner
  en het koppelen/ontkoppelen van een eigen wallet. Leden zien alleen hun eigen wallet.
- **Slack:** `/kroketgod wallet` geeft (alleen voor jou) hetzelfde, in de toon van de Kroket God, plus
  `wallet koppel [adres]` en `wallet ontkoppel`. Het commando
  komt in het commandoregister, zodat het vanzelf in `/kroketgod help`, kroketprompts en de commandohulp van
  De Tempel staat, en krijgt een scherm in De Tempel (eis van `app-vangnet`).
- Staat de munt uit of is er nog geen contract, dan zegt de kaart/het commando dat de munt nog geslagen moet
  worden, zonder fout.

### Dashboard (alleen eigenaar)

- Een kaart "Kroketpunt (KROK)": aan/uit-vinkje (slaat zichzelf op, zoals de andere vinkjes; standaard uit), het
  contractadres met link, het adres en gas-saldo van de botwallet, de laatste synchronisatie met link naar de
  transactie, en een knop "Nu synchroniseren". Schrijfacties achter het bestaande Bearer-token.

### Eigenaarsstappen (eenmalig, Jasper)

1. Op de server een script draaien dat een zaadzin maakt en in de `.env` zet zonder hem te tonen; het toont
   alleen het adres van de botwallet. Herstart.
2. Bij een kraan (faucet) gratis test-ETH naar dat adres laten sturen. Daar zit een CAPTCHA: dat doet Jasper.
3. Een script draaien dat het contract op het testnetwerk zet en het adres in `munt.json` schrijft.
4. Op het dashboard de munt aanzetten en eenmaal "Nu synchroniseren".

### Geheimen

- De zaadzin staat alleen in de `.env` op de server: nooit in git, logs, tests, berichten of het dashboard.
  Tests gebruiken een vaste, openbaar bekende testzaadzin of een nepketen.
- Wordt de zaadzin ooit gelekt, dan is de schade een testmunt zonder waarde; een nieuwe zaadzin en een nieuw
  contract lossen het op.

## Taal (eis van Jasper: "1 kroketpunt, 2 kroketpunten. zorg dat taalgebruik allemaal klopt")

- **Enkelvoud en meervoud:** een bedrag in een zin is altijd "1 kroketpunt", "0 kroketpunten", "2 kroketpunten",
  ook in Slack, in De Tempel, op het dashboard en in logregels die een lid kan zien. Eén functie in
  `lib/munt.js` maakt die tekst (bijv. `kroketpuntenTekst(n)`), getest met 0, 1, 2 en een groot getal; Slack en
  De Tempel krijgen hun teksten van de server, dus nergens een tweede variant.
- **Naam en symbool:** de munt heet "Kroketpunt", het symbool is "KROK" (hoofdletters, onveranderlijk: "5 KROK",
  nooit "KROKs"). In onze eigen zinnen schrijven we het bedrag als kroketpunten; het symbool staat in titels en
  bij de gegevens voor de wallet-app. Op de keten heet het contract `Kroketpunt` met symbool `KROK`; de
  wallet-app toont daar zelf "5 KROK" van.
- **Aanspreekvorm:** De Tempel en de Kroket God spreken leden aan met "u" en "uw" (zoals "Zet De Tempel op uw
  beginscherm"). Dus "Koppel uw eigen wallet", "uw adres", nooit "je" of "jouw".
- **Woorden:** "wallet", "blockchain" en "contractadres" blijven zo (zo heten ze ook in MetaMask). Verder gewoon
  Nederlands, correct gespeld, zonder Engelse tussenwoorden waar een Nederlands woord bestaat.
- **Controle:** alle nieuwe teksten voor leden staan bij elkaar in `lib/munt.js` (of één apart tekstbestand),
  zodat ze in één keer na te lezen zijn. Een test controleert de meervoudsvormen, en de eindreview leest
  spelling, enkelvoud/meervoud en u/uw na.

## Aan de bouwer

- De bibliotheek voor de keten (bijv. ethers v6 of viem) en hoe het contract gecompileerd wordt (dev-tool,
  resultaat in de repo).
- Of het contract `transfer` heeft of niet, zolang de verkenner het als token ziet.
- De vorm van `munt.json` en waar de pure logica komt (bijv. `lib/munt.js` met "gewenste saldi en verschillen"
  als pure, geteste functies, los van de netwerkcode).
- Hoe tests de keten nabootsen (geen echt netwerk in `npm test`).
- De precieze teksten in de toon van de Kroket God.

## Keuzes na de bouwerscheck (keuze van Claude, ter controle voor Jasper)

1. **Wie een wallet krijgt:** precies de mensen in `ledenScores()` (scores van wie in `loadMembers()` staat),
   dus dezelfde lijst als de ranglijst. Gasten (personas) niet. Wie uit de ledenlijst verdwijnt, gaat één keer
   naar 0. Het afleidingsnummer per lid blijft voor altijd: wie terugkomt, krijgt hetzelfde adres terug.
   `/kroketgod wallet` zit achter dezelfde poort als de andere commando's.
2. **De buitenwereld:** de verkenner is voor iedereen open. Daar staan alleen naamloze adressen en hun stand per
   nacht. Een lid ziet in De Tempel en Slack zijn volledige adres en de link naar de verkenner (dat is de lol);
   wie dat zelf deelt, kiest daar zelf voor.
3. **Saldo in De Tempel en Slack:** de momentopname die de bot bij de laatste synchronisatie in `munt.json`
   schreef, met het tijdstip. Geen netwerkverzoek per keer dat iemand kijkt.
4. **Adressen en omvang:** bij de eerste synchronisatie krijgt elk lid op de ranglijst een nummer, ook met 0
   punten (een saldo van 0 staat dan gewoon niet op de keten). Eén transactie per nacht is de bedoeling; boven
   50 adressen gaat het in porties, direct na elkaar in dezelfde nacht en uit dezelfde momentopname.
5. **Als het misgaat:** de verschillen worden altijd tegen de keten zelf berekend, dus een mislukte nacht
   herstelt zichzelf de volgende nacht. "Laatste synchronisatie" wordt pas geschreven als de transactie
   bevestigd is. Staat er nog een transactie van de bot open, dan slaat de run deze nacht over.
6. **Zaadzin kwijt:** een nieuwe zaadzin en een nieuw contract zijn dan goed genoeg (de munt heeft geen
   waarde). `munt.json` bewaart het eigenaarsadres; is de botwallet niet de eigenaar van het contract, dan
   synchroniseert de bot niet en meldt het dashboard dat.
7. **Geen broncode-verificatie** op de verkenner (dat vraagt een API-sleutel); de verkenner herkent de munt aan
   de Transfer-events.

## Open vragen (voor Jasper)

Geen. Naam en symbool (Kroketpunt, KROK) en het koppelen van een eigen wallet zijn door Jasper gekozen.
