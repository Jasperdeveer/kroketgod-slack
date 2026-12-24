# Kroketpunt (KROK)

De kroketpunten van het genootschap staan ook als munt op een testnetwerk: Kroketpunt, symbool KROK, op Base
Sepolia. De munt heeft geen waarde en is niet te kopen of te verkopen. `scores.json` blijft de bron: de keten volgt
de ranglijst, ook bij de weekreset (dan staat alles op 0).

Hoe snel de keten volgt, hangt af van de versie van het contract:

- Versie 1: de bot zet de keten elke nacht om 05:10 gelijk, en als je op het dashboard op "Nu synchroniseren"
  drukt. Het zakgeld van maandag staat er dus pas in de nacht van dinsdag.
- Versie 2 (zie "Overstap naar versie 2" hieronder): de keten is binnen een minuut bij. Elke betaling in het spel
  staat als eigen overboeking op de keten, een overboeking in MetaMask naar een bondgenoot of de verbondskas telt in
  het spel, en de bot vult zelf test-ETH bij. De nachtrun van 05:10 en "Nu synchroniseren" draaien dan gewoon een
  extra ronde.

Elk lid krijgt een botwallet die de Kroket God beheert. Wie de munt in een eigen wallet-app wil zien, koppelt een
eigen adres. Doorsturen kan in een wallet-app. Met versie 1 zet de bot bij de volgende synchronisatie alles terug
naar de stand van de ranglijst. Met versie 2 (en het vinkje "Overboeken" aan) telt een overboeking naar een
bondgenoot of de verbondskas; de rest draait de bot binnen een minuut terug.

## Eenmalig door de eigenaar

Alle commando's draaien op de server (`ssh jspr@100.101.216.108`).

1. Zaadzin voor de botwallet maken en in de `.env` zetten:

   ```bash
   docker exec kroketgod node scripts/munt-sleutel.js
   ```

   Het script toont alleen het adres van de botwallet, nooit de zin. Staat er al een `MUNT_ZAADZIN` in de `.env`,
   dan doet het niets. Herstart daarna de bot, zodat hij de zin inleest:

   ```bash
   docker restart kroketgod
   ```

2. Test-ETH naar de botwallet laten sturen, met de faucet van Coinbase (de maker van Base): log in op
   https://portal.cdp.coinbase.com, open links in het menu "Onchain Tools" en daaronder "Faucet" (of meteen
   https://portal.cdp.coinbase.com/onchain-tools/faucet), kies Base Sepolia en ETH, plak het adres uit stap 1 en klik
   op claimen. Inloggen en een eventuele CAPTCHA zijn handwerk. Elke claim geeft 0,0001 test-ETH; dat is genoeg om te
   beginnen (in december 2026 kostte het contract ongeveer 0,000007), en het dashboard toont later hoeveel er nog is.
   Lukt Coinbase niet, dan werkt https://faucet.chainstack.com (inloggen, één keer per 24 uur). De faucets van
   Alchemy en QuickNode werken hier niet: die eisen dat het adres al echte ETH op het hoofdnetwerk heeft.

3. Het contract op het testnetwerk zetten:

   ```bash
   docker exec kroketgod node scripts/munt-uitrol.js
   ```

   Het script controleert eerst of er test-ETH is, zet het contract neer met de botwallet als eigenaar, doet een
   zelftest (1 kroketpunt op de botwallet en weer terug naar 0) en schrijft het contractadres in `munt.json`.
   Daarna toont het een link naar de munt op de verkenner.

4. Op het dashboard, kaart Kroketpunt (KROK): het vinkje aanzetten en eenmaal op "Nu synchroniseren" drukken.
   Ververs de kaart na een minuut; onder "Laatste poging" staat dan de uitkomst.

### Opnieuw beginnen

Is de zaadzin kwijt of op straat geraakt, dan is de schade een testmunt zonder waarde. Haal de regel
`MUNT_ZAADZIN` uit de `.env`, doe stap 1 en 2 opnieuw, en daarna:

```bash
docker exec kroketgod node scripts/munt-uitrol.js --opnieuw
```

Gekoppelde wallets en de nummers van de botwallets blijven staan. Leden die KROK in hun wallet-app hebben, moeten de
munt daar opnieuw importeren met het nieuwe contractadres.

### Als het misgaat

- Op het dashboard staat "Het contract hoort niet bij deze botwallet": het contract in `munt.json` hoort niet bij
  de huidige zaadzin. Rol opnieuw uit met `--opnieuw`.
- Gas op: de synchronisatie mislukt. Met versie 1 probeert de bot het de volgende nacht opnieuw (of meteen, met "Nu
  synchroniseren"), met versie 2 elke ronde. Stuur nieuw test-ETH naar de botwallet.
- Netwerk plat: idem. Het spel merkt er niets van.

De zaadzin staat alleen in de `.env` op de server: niet in git, logs, het dashboard of berichten.

## Overstap naar versie 2: overboeken en test-ETH

Met versie 1 kan de bot alleen saldi gelijkzetten. Met versie 2 boekt hij ook elke betaling als eigen overboeking, en
pas dan werken overboeken in MetaMask, de verbondskas en het bijvullen van test-ETH. Leden, nummers en gekoppelde
wallets blijven; KROK krijgt wel een nieuw contractadres.

Voordat je begint:

- De bot met Kroketpunt 2 staat op de server (de deploy is gedaan).
- Er staat test-ETH op de botwallet: dashboard, pagina Kroketpunt, tegel "Test-ETH van de bot". De overstap kost rond
  0,00001.

Stappen:

1. Besluit dat je overstapt. Niemand anders start het script; jij draait het in stap 3.

2. Zet KROK uit: dashboard, pagina Kroketpunt, paneel "Kroketpunt (KROK)", vinkje "Kroketpunt (KROK) aan" uit. Het
   vinkje slaat zichzelf op. Met KROK uit raakt de bot het contract van versie 1 niet meer aan: "Nu synchroniseren"
   zegt dan "KROK staat uit; er is niets gesynchroniseerd." en de nachtrun van 05:10 slaat over. Een synchronisatie
   die al liep, maakt zich wel af: staat er bovenaan het paneel nog "er loopt nu een ronde", ververs de pagina dan
   tot dat weg is.

3. Sla versie 2 op de server:

   ```bash
   ssh jspr@100.101.216.108
   docker exec kroketgod node scripts/munt-uitrol.js --nieuwe-versie
   ```

   Het script slaat het nieuwe contract met de botwallet als eigenaar, doet een zelftest, zet op het oude contract
   alle saldi op 0 en schrijft daarna in één keer `munt.json` bij. Dat duurt hooguit een paar minuten. Aan het eind
   staat er "Gelukt. munt.json staat op versie 2 met het nieuwe contract." met een link naar de nieuwe munt.

   - Staat er "Zet KROK eerst uit op het dashboard; daarna kan de overstap.": doe eerst stap 2.
   - Staat er "Overstap mislukt bij ...; munt.json is niet veranderd": er is niets kapot, de bot draait nog op
     versie 1. Draai hetzelfde commando later opnieuw. Een nieuw contract dat al geslagen was, blijft ongebruikt
     staan; dat kost alleen wat test-ETH.

4. Maak een Secret API Key bij Coinbase: ga naar https://portal.cdp.coinbase.com/api-keys/secret, kies het project,
   open het tabblad Secret API Keys, klik op Create API key en kies het algoritme Ed25519. Het venster toont het id en
   het geheim maar één keer, dus laat het open tot stap 5 klaar is.

5. Zet de sleutel op de server. Gebruik `ssh -t`, want het script vraagt om invoer:

   ```bash
   ssh -t jspr@100.101.216.108 docker exec -it kroketgod node scripts/munt-faucetsleutel.js
   ```

   Plak eerst het id en dan het geheim. Het geheim zie je niet terwijl je het plakt. Het script vraagt als proef één
   keer test-ETH aan voor de botwallet en schrijft de sleutel pas in de `.env` als dat lukt. Zegt het "er is niets
   geschreven", controleer dan id en geheim of probeer het later opnieuw. Lukt het wel, herstart dan de bot zodat hij
   de sleutel inleest:

   ```bash
   ssh jspr@100.101.216.108 docker restart kroketgod
   ```

6. Zet op het dashboard, paneel "Kroketpunt (KROK)", drie vinkjes aan: "Kroketpunt (KROK) aan", "Overboeken" en
   "Test-ETH automatisch bijvullen". Binnen een minuut draait de eerste ronde; die zet alle saldi op het nieuwe
   contract gelijk aan de ranglijst. Klopt alles, dan staat bij "Faucet-sleutel" aanwezig en bij "Laatste poging"
   klaar.

Wie KROK al in MetaMask had, moet de munt daar opnieuw toevoegen met het nieuwe contractadres. De Tempel zegt dat twee
weken lang op de wallet-kaart, met het adres erbij.

### Als een transactie van de bot blijft hangen

Normaal is een transactie van de bot binnen een paar seconden bevestigd. De bot wacht per transactie hoogstens twee
minuten. Staat er daarna nog een transactie van de botwallet open, dan doet elke ronde alleen het lezen van
overboekingen uit MetaMask. Boeken, gelijkzetten en test-ETH aanvragen wachten tot de transactie bevestigd is of door
het netwerk is weggegooid. Het spel merkt er niets van: nieuwe boekingen wachten in de rij, en de eerste ronde daarna
zet alle saldi recht.

Waar je het ziet, op de pagina Kroketpunt van het dashboard:

- Paneel "Kroketpunt (KROK)", rij "Laatste poging": "klaar" met de reden "openstaand" zolang er een transactie
  open staat. Bij een fout staat daar "fout" met de reden.
- Geeft de bot drie rondes op rij dezelfde fout, dan staat er in rood "Vastgelopen: dezelfde fout 3 rondes op rij",
  met de reden, bijvoorbeeld als de test-ETH op is of het netwerk niet bereikbaar is. De bot blijft het elke ronde
  proberen.
- Staat er langer dan een kwartier "er loopt nu een ronde" bovenaan het paneel, dan zit de bot zelf vast.

Wat je kunt doen, in deze volgorde:

1. Wacht een kwartier. Base Sepolia is een testnetwerk en kan traag zijn.
2. Open de botwallet op Basescan: klik in het paneel op het adres bij "Botwallet". Daar zie je of er een transactie
   wacht (pending) of mislukt is.
3. Kijk naar de tegel "Test-ETH van de bot". Staat er "onder 0,0002", stuur dan zelf test-ETH naar de botwallet met
   de faucet van Coinbase (stap 2 van "Eenmalig door de eigenaar"). Met Test-ETH aan en een faucet-sleutel vraagt de
   bot het binnen tien minuten zelf aan, maar niet zolang er een transactie van hem open staat.
4. Pas als laatste: herstart de bot.

   ```bash
   ssh jspr@100.101.216.108 docker restart kroketgod
   ```

   Een herstart haalt een hangende transactie niet weg, want die staat bij het netwerk en niet bij de bot. Hij helpt
   wel als de bot zelf vastzit. Zodra hij weer draait, volgt binnen een halve minuut de volgende ronde.

## Voor leden: overboeken met MetaMask (aanbevolen)

1. In De Tempel: tab Ik, kaart Kroketpunt (KROK), "Zet KROK in MetaMask". Tik in MetaMask op de knop en bevestig de
   vragen. Dat koppelt de wallet en zet Base Sepolia en KROK erin.
2. Wacht tot de kaart Overboeken knoppen "Stuur" toont (de Kroket God zet eerst test-ETH in de wallet).
3. Tik op "Stuur" naast een bondgenoot of de Verbondskas, kies een aantal en bevestig in MetaMask.

De knop Stuur opent app/krok.html met ?naar= en ?van= (alleen adressen, geen namen). De pagina stuurt alleen als de wallet
op Base Sepolia staat en de gekoppelde wallet verbonden is. In Phantom lukt overboeken niet (getest op 24 december 2026).

## Voor leden: KROK alleen bekijken in Phantom op de iPhone

1. Installeer Phantom uit de App Store en maak een nieuwe wallet aan. Gebruik liever een aparte wallet en niet een die u
   al voor andere crypto gebruikt. Schrijf de herstelzin op papier en deel hem met niemand, ook niet met de Kroket God.
2. Zet Base aan: profielplaatje linksboven, instellingen, actieve netwerken, Base.
3. Zet bij Ontwikkelaarsinstellingen de testnetmodus aan en kies onder EVM Base Sepolia. Ontbreekt Base Sepolia, zet de
   testnetmodus dan uit, doe stap 2 en zet hem weer aan.
4. In De Tempel: tab Ik, kaart Kroketpunt (KROK), "Zet KROK in Phantom". Phantom opent een pagina van De Tempel. Tik daar
   op de knop, verbind en onderteken één bericht (dat kost niets). Binnen een minuut staat KROK bij uw tokens.

Met de hand kan ook: in Phantom op het beginscherm Storten, crypto ontvangen, het adres bij Base kopiëren (het begint met
0x; een adres zonder 0x is van Solana en werkt niet) en plakken in De Tempel bij "Koppel uw eigen wallet".

Voor de beheerder: Phantom vindt KROK zelf en kent geen verzoek om een munt toe te voegen. De pagina vraagt daar dus geen
netwerk en geen munt, alleen verbinden en ondertekenen. Dat Phantom KROK op Base Sepolia toont, is op 16 december 2026 op
een iPhone gezien; de documentatie van Phantom belooft het niet.

## Voor leden: KROK in MetaMask op de iPhone

De kortste weg:

1. Installeer MetaMask uit de App Store en maak een nieuwe wallet aan. Gebruik liever een aparte wallet en niet een
   die u al voor andere crypto gebruikt: wie uw adres kent, kan het anders aan die andere crypto koppelen. Schrijf
   de herstelzin op papier en deel hem met niemand, ook niet met de Kroket God.
2. In De Tempel: tab Ik, kaart Kroketpunt (KROK), "Zet KROK in MetaMask". MetaMask opent een pagina van De Tempel.
   Tik daar op "Zet KROK in MetaMask" en keur in MetaMask alles goed: verbinden, één bericht ondertekenen (dat kost
   niets), netwerk Base Sepolia en de munt KROK. Daarna is uw wallet gekoppeld en staan uw kroketpunten binnen een
   minuut in MetaMask. Kopiëren en plakken is niet nodig: kopiëren werkt in de browser van MetaMask niet.

Zegt de pagina dat de knop verlopen of al gebruikt is, tik dan in De Tempel opnieuw op "Zet KROK in MetaMask". Lukt
koppelen zo niet, dan staat uw adres op de pagina en kunt u het in De Tempel ("Koppel uw eigen wallet") of in Slack
(`/kroketgod wallet koppel 0x...`) invullen.

Zegt de pagina dat KROK toevoegen niet lukte, dan bent u wel gekoppeld. Ga in MetaMask naar uw tokens, tik op "Popular
networks", dan "Custom", en kies Base Sepolia. Staat KROK daar nog niet, ga dan terug naar de pagina en tik nog eens.

Voor de beheerder: de knop draagt een eenmalige code (lib/muntkoppelcode.js), 30 minuten geldig en na een herstart van
de bot niet meer. De code zegt welk lid, de handtekening bewijst dat het lid de wallet beheert; samen koppelen ze via
POST /app/munt/koppel (app/krok.html, app/krok.js). Koppelen gaat voor het netwerk en de munt, zodat een weigering
daar het koppelen niet tegenhoudt: MetaMask weigert een munt als in de wallet zelf een ander netwerk aanstaat
(MetaMask/metamask-mobile#40155). Op een netwerk dat de pagina eerder zelf toevoegde, weigert MetaMask elke
handtekening (#40127); de pagina verbreekt dan de verbinding en verbindt opnieuw. Bij een fout toont de pagina wat MetaMask zei. Wijzigt app/krok.js, pas dan ?v= in
app/krok.html aan (lib/appkrok.test.js zegt welke waarde): Cloudflare laat browsers scripts vier uur bewaren.

Met de hand, als de knop niet werkt (de menu's in MetaMask kunnen per versie iets anders heten; de kaart Kroketpunt
(KROK) heeft na het koppelen bij elk gegeven een kopieerknop):

1. Kopieer het adres van de wallet: tik bovenaan op de naam van de rekening. Het adres begint met 0x. Koppel het in De
   Tempel: tab Ik, kaart Kroketpunt (KROK), "Koppel uw eigen wallet". In Slack: `/kroketgod wallet koppel 0x...`.
2. Voeg in MetaMask het netwerk toe (Netwerken, Netwerk toevoegen, handmatig):
   - Netwerknaam: Base Sepolia
   - RPC-URL: https://sepolia.base.org
   - Netwerknummer (chain ID): 84532
   - Valuta: ETH
   - Blokverkenner: https://sepolia.basescan.org
3. Kies het netwerk Base Sepolia en importeer de munt (Tokens, Token importeren) met het contractadres van de
   kaart. Symbool KROK en 0 decimalen vult MetaMask meestal zelf in.

Met versie 2 van de munt staan uw kroketpunten binnen een minuut als KROK in MetaMask. Met versie 1 gebeurt dat in
de eerstvolgende nacht, om 05:10. Terug naar de botwallet kan altijd: "Terug naar de botwallet" in De Tempel, of
`/kroketgod wallet ontkoppel`.
