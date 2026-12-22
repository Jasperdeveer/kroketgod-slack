# Kroketpunt 2: overboeken in de wallet-app, verbondskas en een munt-pagina

Datum: 15 december 2026 · branch `zonder-slack` · status: ontwerp, ter goedkeuring
Bouwt voort op: `docs/superpowers/specs/2026-12-15-kroketmunt-design.md` (KROK op Base Sepolia, live sinds vandaag).

## Waarom

KROK staat live: elke nacht om 05:10 zet de bot de kroketpunten uit het spel als saldo op de blockchain. Jasper wil
verder, in zijn woorden: "ik wil dat de blockchain automatisch geupdate wordt met de stand van de kroketpunten. ik
wil dus wel kunnen overboeken met kroketpunten. zo kun je beter samenwerken met je alliantie. daar kunnen we dan
ook weer een doel van maken om samen te sparen voor extra powerups etc. maak ook een mooie overzichtspagina in het
dashboard met grafiekjes en statistieken."

En over hoe overboeken moet gaan: "ik wil dat het via een wallet app gaat". Over hoe snel: "de blockchain moet
altijd up to date zijn. kroketpunten zijn namelijk ook altijd inzichtelijk dus dat maakt geen verschil." En over
wat er op de blockchain staat: "een transactie is dus ook een crypto transactie op de blockchain", en daarna de
keuze dat ook betalingen in het spel als echte overboekingen op de blockchain komen. Het idee van de munt was al dat elk lid
een eigen wallet koppelt; overboeken in MetaMask geeft die wallet iets te doen.

## Doelen

1. De blockchain is altijd bij: hij volgt de spelstand binnen een halve minuut, niet pas 's nachts.
2. Elke betaling in het spel is een eigen transactie op de blockchain, van wie betaalt naar wie ontvangt: lid aan
   lid (roof, duel, gun), of tussen een lid en de Kroket God (casino, winkel, zakgeld, beloningen).
3. Een lid met een eigen wallet boekt kroketpunten over in zijn wallet-app (MetaMask) naar een bondgenoot of naar
   de kas van zijn verbond, en het spel neemt dat over.
4. Een verbond spaart samen in een verbondskas die de maandagreset overleeft, voor vier beloningen die alleen
   verbonden kunnen krijgen.
5. Leden hoeven niets van gas of faucets te weten: de bot zorgt dat zij en hijzelf genoeg test-ETH hebben.
6. Het dashboard krijgt een eigen pagina "Kroketpunt" met tegels, grafieken en de laatste overboekingen.

## Niet-doelen

- Overboeken via De Tempel of Slack. Jasper koos: alleen in de wallet-app. Wie geen eigen wallet koppelt, kan wel
  ontvangen maar niet versturen.
- Overboeken buiten het eigen verbond, en geld uit de kas halen.
- Mainnet, echte waarde, handel, een koers of een beurs.
- Overboekingen laten meetellen voor de Gunst (roem voor gulheid). Dat blijft `/kroketgod gun`.

## Anti-doelen (dan is het mislukt, ook al werkt het)

- MetaMask zegt "verzonden" en het spel negeert het zonder dat het lid hoort waarom.
- De kas wordt een spaarrekening waarmee een verbond de maandagreset omzeilt.
- Een lid moet test-ETH gaan halen of uitzoeken wat gas is.
- De bot raakt stil zonder test-ETH en de blockchain loopt dagen achter zonder dat iemand het ziet.
- Een sleutel of zaadzin komt in git, in een log, op het dashboard of in een bericht.
- Een lid komt aan extra kroketpunten door vals te spelen: nep-KROK, een eigen wallet "opladen", of trucs met
  verbonden en adressen. Jasper: "zorg er wel voor dat leden niet vals kunnen gaan spelen en hun eigen wallets
  kunnen opladen met nep crypto etc". Zie het hoofdstuk Valsspelen.

## Randvoorwaarden

- Alleen het testnetwerk Base Sepolia (chain 84532). KROK heeft geen waarde, en zo heet het ook in elke tekst.
- Het spel blijft de baas. De ranglijst beslist; de blockchain volgt. Een overboeking is het enige dat op de
  blockchain begint, en het spel keurt hem achteraf goed of draait hem terug.
- De zaadzin (`MUNT_ZAADZIN`) en de Coinbase-sleutel staan alleen in de `.env` op de server. Nooit in git, logs,
  tests (behalve de openbare testzin), berichten, de app-stand of het dashboard. Claude ziet en typt ze nooit.
- De repo is openbaar: geen echte namen, Slack-ID's of e-mailadressen in tests of commits.
- Taal: "1 kroketpunt, 2 kroketpunten", "u/uw" in teksten voor leden, het symbool is KROK. Geen Engelse
  foutmeldingen van ethers of Coinbase bij leden.
- De Tempel: CSP blijft gelijk, geen `style=` en geen inline script, alles door `esc()`. Een nieuw schilbestand gaat
  in SCHIL, STATISCH en index.html, met een VERSIE-ophoging.
- Spelregels die blijven: de wroklaag, de Verborgen Hand anoniem, geen beheercommando's in kroketprompts.
- Na de bouw draaien de rooktests munt, app-pariteit, app-vangnet en app-stand groen.

## Aanpakken

**Overboeken.** Drie manieren bekeken:

- A. In de wallet-app; de bot leest de overboeking van de blockchain en keurt hem in het spel goed of af.
  **Gekozen door Jasper.** Het voelt als een echte munt en leert leden hun wallet gebruiken. Het kost wel een
  terugdraai-mechaniek, en elk lid heeft test-ETH nodig (de bot regelt dat).
- B. Via De Tempel en Slack; de bot zet het als overboeking op de blockchain. Werkt voor iedereen zonder gas, maar
  de wallet-app blijft dan een kijkvenster. Afgewezen door Jasper.
- C. Allebei. Twee wegen met dezelfde regels, meer om te bouwen en uit te leggen. Valt af met B.

**De blockchain bijwerken.** Bekeken: elke nacht plus overboekingen live (geheimen blijven geheim), of binnen
2 minuten met anonieme uitgaven pas zichtbaar na de maandagreset, of altijd bij. Het eerste KROK-ontwerp koos één
keer per nacht, zodat de blockchain nooit met tijdstip toont wie iets anoniems betaalde. **Jasper koos: altijd
bij.** De ranglijst is ook altijd te zien, dus de blockchain verraadt niets wat de ranglijst niet al laat zien.
Elke wijziging als eigen transactie loopt vast op openstaande transacties, dus de bot bundelt: na de eerste
wijziging wacht hij 30 seconden en schrijft dan alles in één keer weg (keuze van Claude). Dat is hooguit één
transactie per halve minuut, meestal veel minder.

**Wat er op de blockchain staat.** Alleen bijgewerkte saldi (bijmaken en verbranden, zoals versie 1), of elke
betaling als overboeking van wie betaalt naar wie ontvangt. **Jasper koos: elke betaling als overboeking.** Dat
vraagt een nieuwe versie van het contract, en daar zijn we vroeg genoeg voor: KROK staat nog uit.

**Gas voor leden.** De bot regelt het via de faucet-API van Coinbase (**gekozen door Jasper**), of leden halen het
zelf bij de faucet. Zelf halen vraagt een Coinbase-account en een CAPTCHA, en dat is precies de drempel die we niet
willen.

## Ontwerp

### Overboeken in de wallet-app

Een lid met een eigen gekoppelde wallet opent MetaMask, kiest KROK, Verzenden, en plakt het adres van een
bondgenoot of van de verbondskas. Die adressen staan met een kopieerknop in De Tempel (zie verderop). Een
bondgenoot met een botwallet kan gewoon ontvangen.

Elke 20 seconden leest de bot de nieuwe `Transfer`-gebeurtenissen van het KROK-contract (alleen het adres uit
`munt.json`; een ander contract met dezelfde naam bestaat voor de bot niet) waarbij afzender en ontvanger
allebei geen nuladres zijn. Gebeurtenissen met het nuladres zijn de bot's eigen `zetSaldi`. Hij verwerkt ze op
volgorde (blok, logindex), elk precies één keer: de sleutel is `txHash:logIndex`. Hij leest tot 2 blokken onder de
laatste, zodat een herschikte keten niets dubbel laat tellen.

**Een overboeking telt** als alles hieronder klopt op het moment dat de bot hem verwerkt:

1. KROK staat aan en overboeken staat aan (nieuw vinkje op het dashboard).
2. De afzender is het huidige gekoppelde eigen adres van een lid (lid A). Een oud, ontkoppeld adres telt niet.
3. De ontvanger is het huidige adres (botwallet of eigen wallet) van een bondgenoot van A, of het adres van de kas
   van A's verbond.
4. Verbonden staan niet op pauze (`alliantiesActief`), en A en de ontvanger zijn niet verbannen.
5. A heeft het bedrag nu in het spel (weekscore ≥ bedrag). De blockchain kan achterlopen, bijvoorbeeld net na de
   maandagreset of na een casinospel. Dan geldt de spelstand.
6. Met dit bedrag erbij boekt A vandaag (Amsterdamse dag) hoogstens 10 kroketpunten over, naar bondgenoten en kas
   samen. Een overboeking die over de grens gaat, telt helemaal niet. Er wordt niets half meegenomen. De grens
   hoort bij het lid, niet bij het adres: een andere wallet koppelen begint niet opnieuw bij 10.
7. Bij een overboeking naar een bondgenoot zijn A en de ontvanger al minstens 24 uur bondgenoten. Verbonden die
   er bij de livegang al zijn, tellen meteen. Storten in de eigen kas mag vanaf de eerste minuut.

**Telt hij**, dan gaat het bedrag in het spel van A naar de ontvanger (of de kas) met de kale `pasScoreAan`. Een
overboeking is verplaatsen, geen puntenwinst, dus geen verbondszegen, geen vloek, geen Dubbele Eer en geen Gunst.
Het staat in de audit-log als `overboeking`. De ontvanger krijgt een privébericht ("U kreeg 5 kroketpunten van
Bitterbal."). De afzender krijgt niets: MetaMask liet het al zien.

**Telt hij niet**, dan verandert er niets in het spel. De volgende synchronisatie zet de blockchain weer gelijk aan
het spel: A krijgt het bedrag terug in zijn wallet, en de ontvanger of het vreemde adres raakt het kwijt. A krijgt
een privébericht met de reden, bijvoorbeeld:

- "Uw overboeking van 5 kroketpunten telt niet: u kunt alleen overboeken naar uw bondgenoten en de kas van uw
  verbond. De Kroket God zet ze binnen een paar minuten terug in uw wallet."
- "… telt niet: u heeft vandaag al 8 van de 10 kroketpunten overgeboekt."
- "… telt niet: u heeft nu 3 kroketpunten in het spel. Uw wallet liep nog achter."

Er komt geen bericht in het kanaal per overboeking. Op de blockchain is alles toch openbaar te zien.

### Elke betaling een eigen transactie

Jasper wil op de blockchain zien wie wie betaalde, niet alleen bijgewerkte saldi. Daarvoor komt er een nieuwe
versie van het contract (zie Contract, versie 2).

- **Boekingen.** Elke wijziging van een spelstand wordt een boeking `{ van, naar, bedrag, soort }`, met het bedrag
  dat echt veranderde (na de ondergrens van 0). De bot bundelt ze elke 30 seconden in één transactie.
- **Tussen leden.** Waar het spel punten bij het ene lid afhaalt en bij het andere bijschrijft, wordt dat één
  boeking van lid naar lid. Bekend: roof, duel, `/kroketgod gun`, de inzet tegen de koning en de zondebok
  (`verplaatsPunten`), en premies. De bouwer zoekt de rest op: elke plek waar in één handeling twee leden
  tegengesteld veranderen.
- **Met de Kroket God.** Al het andere is een betaling aan of van de Kroket God: inzet en winst in het casino,
  winkel en wapens, zakgeld, ingrepen van de regisseur, beloningen. Op de blockchain is de Kroket God het adres van
  de botwallet. Heeft dat adres te weinig, dan maakt het contract het tekort eerst bij. `pasScoreAan` krijgt
  daarvoor een optionele tegenpartij; zonder tegenpartij is het de Kroket God.
- **Maandagreset.** Wat leden en de Kroket God aan het eind van de week over hebben, wordt verbrand (naar het
  nuladres): de punten gaan op nul.
- **Verbondskas.** Storten is een overboeking in MetaMask. Inwisselen is een betaling van de kas aan de Kroket God.
  Een opgeheven kas gaat ook naar de Kroket God (in het spel naar de Vetpot).
- **Gelijkzetten.** Na elke bundel vergelijkt de bot de blockchain met het spel. Wat nog afwijkt (een wijziging
  zonder boeking, een herstart met een verloren wachtrij, een teruggedraaide overboeking), zet hij recht met
  `zetSaldi`. De blockchain klopt zo altijd met het spel, ook als een boeking ontbreekt.
- Staat KROK uit, dan worden er geen boekingen bewaard. Bij het aanzetten zet één run alles gelijk.

### Contract, versie 2

- Alles van versie 1 blijft: naam Kroketpunt, symbool KROK, 0 decimalen, `transfer`, `approve`, `transferFrom`,
  `zetSaldi`, `alleHouders`, een vaste eigenaar.
- Nieuw: `boek(address[] van, address[] naar, uint256[] bedrag)`, alleen voor de eigenaar. Per regel een
  `Transfer(van, naar, bedrag)`. Heeft `van` te weinig, dan maakt het contract het tekort eerst bij
  (`Transfer(0, van, tekort)`). Een bundel mag nooit omvallen omdat de blockchain achterliep. Regels met bedrag 0
  slaat hij over.
- Overstappen: de bot slaat versie 2 met een aangepast `munt-uitrol.js` (met Jasper's akkoord, zoals bij versie 1),
  zet daarna op versie 1 alle saldi op 0 en bewaart het oude adres als `vorigContract`. Gekoppelde wallets blijven
  gekoppeld. Wie KROK al in MetaMask had, voegt de nieuwe KROK toe; De Tempel zegt dat op de wallet-kaart, met het
  nieuwe contractadres.

### Automatisch bijwerken

- Elke boeking, en elke wijziging die een saldo op de blockchain raakt (een kas, een gekoppelde wallet), maakt de
  munt "vuil".
- 30 seconden na de eerste vuile wijziging sinds de vorige run draait de synchronisatie. Loopt er nog een
  transactie, dan wacht hij tot die bevestigd is. De bestaande
  run schrijft eerst de boekingen (`boek`) en zet daarna met de bestaande `synchroniseer` recht wat nog afwijkt.
- Vlak voor elke run verwerkt de bot eerst de nieuwe overboekingen, zodat een run geen overboeking wist die nog
  niet verwerkt is. Mist hij er toch een (de overboeking komt in een blok tussen lezen en schrijven), dan maakt dat
  niet uit. De gebeurtenis staat in de logs en wordt bij de volgende ronde alsnog verwerkt, waarna de run daarop
  het rechtzet.
- De nachtrun van 05:10 blijft als vangnet. Die ruimt ook houders op die niet in het spel zitten.
- Alles alleen als KROK aan staat, het contract geslagen is en de zaadzin er is. Staat KROK uit, dan draait er niets
  automatisch. Dat lost ook de uitgestelde kanttekening M2 op ("synchronisatie werkt terwijl uit").
- De maandagreset (zondag 23:59 naar 0) geeft binnen een minuut één grote run. Zakgeld op maandag 08:00 ook.

### Test-ETH automatisch (faucet van Coinbase)

De bot vraagt test-ETH aan bij de faucet-API van het Coinbase Developer Platform:

- `POST https://api.cdp.coinbase.com/platform/v2/evm/faucet` met `{ "address", "network": "base-sepolia",
  "token": "eth" }`. Het antwoord bevat `transactionHash`.
- Inloggen met `Authorization: Bearer <JWT>`. De JWT is EdDSA (Ed25519) getekend met een Secret API Key van Jasper.
  Header: `alg EdDSA`, `kid <sleutel-id>`, `nonce`. Claims: `iss "cdp"`, `sub <sleutel-id>`, `aud ["cdp_service"]`,
  `nbf`, `exp` (+120 s), `uri "POST api.cdp.coinbase.com/platform/v2/evm/faucet"`. Bouwen met Node's `crypto`, geen
  nieuwe afhankelijkheid. Het geheim is base64 van 64 bytes; de eerste 32 zijn de ondertekensleutel. Het exacte
  `uri`-formaat volgt het patroon uit de documentatie maar staat er niet letterlijk; de livetest (eigenaarsstap 2)
  bevestigt het.
- Per aanvraag 0,0001 ETH. Grens: 1000 aanvragen per 24 uur, per Coinbase-account en per adres. HTTP 429
  (`faucet_limit_exceeded`) betekent wachten.

Wanneer de bot aanvraagt:

- **Botwallet:** onder 0,0002 ETH. Hoogstens 1 aanvraag per 10 minuten en 60 per dag. Een synchronisatie kost bij
  een paar gewijzigde saldi rond 0,000001 ETH, dus 0,0001 is ruim 50 runs.
- **Eigen wallet van een lid:** bij koppelen, als het adres minder dan 0,00005 ETH heeft. Daarna als het onder
  0,00002 ETH zakt. Hoogstens 1 aanvraag per wallet per dag (tot 16 dec 2026: per lid), alleen voor het huidige
  gekoppelde adres. Eén
  KROK-overboeking kost rond 0,0000005 ETH, dus 0,0001 is ruim 100 overboekingen.

Zonder sleutel werkt alles behalve het bijvullen. Het dashboard waarschuwt dan, en de wallet-kaart van een lid
zonder test-ETH zegt dat overboeken pas lukt als de Kroket God test-ETH heeft gestuurd.

De sleutel komt in de `.env` als `CDP_API_KEY_ID` en `CDP_API_KEY_SECRET`, via een nieuw script
`scripts/munt-faucetsleutel.js` dat werkt als `munt-sleutel.js`. Jasper plakt id en geheim zelf in een terminal; het
script tekent één testaanvraag voor de botwallet en schrijft pas bij succes. Het geheim komt nooit op het scherm,
in een log of op het dashboard. Het dashboard laat alleen "faucet-sleutel: aanwezig/afwezig" zien.

### Verbondskas

- Elk verbond (2 of 3 leden) krijgt bij de eerste storting of doelkeuze één kas met een eigen adres op Base Sepolia.
  Het adres komt uit de zaadzin van de bot, pad `m/44'/60'/2'/0/<n>`. Alleen de bot zou het kunnen bewegen, en dat
  doet hij nooit. Het saldo zet hij met `zetSaldi`, net als bij leden.
- **Storten:** een bondgenoot met een eigen wallet stuurt KROK naar het kasadres in MetaMask. Dezelfde regels als
  bij overboeken gelden, inclusief de 10 per dag.
- **Bewaren:** het kassaldo staat in `verbondskas.json`, net als de Vetpot buiten de weekscores, en overleeft de
  maandagreset. Per kas: nummer, adres, leden, saldo, doel, inleg per lid, en de laatste stortingen en beloningen.
- **Doel:** elke bondgenoot kiest een van de vier beloningen als doel, met een knop in De Tempel of
  `/kroketgod kas doel [naam]`. Het doel mag altijd wijzigen. De kas toont een voortgangsbalk saldo/prijs.
- **Bereikt:** zodra het saldo de prijs van het doel haalt, wisselt de bot meteen in. Het saldo gaat omlaag met de
  prijs, de beloning gaat naar alle huidige bondgenoten, en er komt één vaste regel in het kanaal (geen LLM),
  bijvoorbeeld: "🔗 Het verbond van Bitterbal en Frikandel spaarde samen 30 kroketpunten voor het Verbondsschild." Het
  doel blijft staan, zodat het verbond er weer voor kan sparen. Wat overblijft, blijft in de kas.
- **Niet nu:** staan verbonden op pauze, dan tellen stortingen niet en wisselt er niets in. Het saldo blijft staan.
  Het Verbondskanon wacht als er geen weekvijand is, of als dit verbond deze vijand al beschoten heeft.
- **Verbond verandert:** de kas hoort bij de groep die nog minstens 2 van zijn leden heeft. Sluit iemand aan, dan
  blijft het dezelfde kas. Vertrekt er één uit een verbond van drie, dan houden de andere twee hem; de inleg van wie
  vertrekt blijft in de kas.
- **Verbond houdt op** (geen groep met 2 van zijn leden): het saldo gaat naar de Vetpot, met één regel in het kanaal.
  Uitkeren kan niet: dan kun je weken sparen en het verbond op zaterdag opheffen, en zo de maandagreset omzeilen.
- **Opnemen kan niet.** Het kasadres verstuurt nooit iets. Een overboeking vanaf het kasadres kan niet voorkomen.

### De vier verbondsbeloningen

Ze bestaan alleen voor verbonden, niet in de Aflatenhandel. De prijzen keurde Jasper goed.

| Beloning | Prijs | Wat het doet, voor elke bondgenoot |
|---|---|---|
| Verbondskanon | 24 | Het verbond vuurt een eigen schot op de weekvijand, met dezelfde schade als het Frituurkanon. Eén keer per verbond per vijand, los van het gezamenlijke Frituurkanon. |
| Verbondseer | 25 | 24 uur: Dubbele Eer, en de verbondszegen valt altijd (in plaats van 80% kans). |
| Verbondsschild | 30 | 24 uur: de Zegen van de Paneerlaag (geen roof, geen puntenstraf, geen zondebok), geen vloek, en de terugslag van de weekvijand slaat het verbond over. |
| Gouden Verbond | 60 | 48 uur: Korstverstevig, Zegen, Dubbele Eer en Gouden Korst, en tot het einde van de week een gouden verbondsteken in de ranglijst. |

Waar het kan, hergebruikt een beloning bestaande powerups via `geefPowerup`. Voor vloek-immuniteit, het overslaan van
de terugslag en de verbondszegen van 100% komt één nieuwe powerup-sleutel per effect, die de bestaande controles
(`heeftPowerup`) opvragen.

### Valsspelen

Uitgangspunt: **alleen het spel maakt kroketpunten**. Overboeken verplaatst ze, maakt ze nooit bij: wat A kwijtraakt,
krijgt B, en het totaal blijft gelijk. Alles wat op een wallet staat en niet in het spel, wist de volgende run.

| Truc | Wat er gebeurt |
|---|---|
| Een eigen nep-token "Kroketpunt (KROK)" maken en naar zichzelf of anderen sturen | De bot leest alleen het echte contract. Nep-KROK telt nergens. De Tempel toont het echte contractadres en waarschuwt: "Ziet u in MetaMask een tweede KROK? Die is nep en telt niet." |
| Zelf KROK bijmaken | Kan niet. Alleen de eigenaar van het contract (de bot) kan saldi zetten, en het contract heeft geen functie om de eigenaar te wisselen. |
| Een eigen wallet "opladen", bijvoorbeeld vanuit een tweede wallet of via iemand van buiten | Telt niet. Alleen overboekingen tussen gekoppelde adressen van bondgenoten tellen. De run zet elk saldo terug op de spelstand en zet adressen buiten het spel op 0. |
| Meer overboeken dan je in het spel hebt (de blockchain loopt achter, net na de maandagreset of na een uitgave) | Telt niet: de spelstand op het moment van verwerken beslist (regel 5). |
| Een andere wallet koppelen om de daggrens van 10 te omzeilen | De grens hoort bij het lid, niet bij het adres. |
| Snel verbonden wisselen om van veel leden 10 per dag te krijgen | Een overboeking telt pas als je al 24 uur bondgenoten bent (regel 7). |
| Het adres van een ander lid, een botwallet, de bot, het contract of een verbondskas koppelen | Kan niet. Koppelen weigert al de bot, het contract, botwallets en adressen van andere leden. Kasadressen komen op die lijst. |
| Kas vullen en het verbond opheffen om de punten na de maandagreset terug te krijgen | De kas gaat dan naar de Vetpot. Opnemen kan nooit. |
| Heen en weer schuiven voor een bonus | Een overboeking is geen puntenwinst: geen verbondszegen, geen Dubbele Eer, geen Gunst. Elke keer telt mee voor de daggrens. |
| Overboekingen van 0 KROK, die iedereen namens elk adres kan laten zien (`transferFrom` met bedrag 0) | Genegeerd: telt niet, geen bericht, en niet als poging op het dashboard. Anders kan iemand een ander als valsspeler laten lijken. |
| Dezelfde overboeking twee keer laten tellen | Elke gebeurtenis telt één keer (`txHash:logIndex`). De bot leest 2 blokken achter de laatste, zodat een herschikte keten niets dubbel laat tellen. |
| Veel wallets koppelen om gratis test-ETH te halen | Test-ETH is niets waard en levert geen kroketpunten op. Toch hoogstens 1 aanvraag per wallet per dag, hoogstens 3 nieuwe adressen per lid per 30 dagen en hoogstens 50 aanvragen per dag voor alle leden samen. Zo blijft Jasper's limiet van 1000 per dag ver weg. |
| Spammen met overboekingen die worden teruggedraaid | Alles gaat mee in dezelfde gebundelde run van hoogstens één per halve minuut. Na 5 teruggedraaide overboekingen op een dag krijgt het lid geen berichten meer, maar het dashboard telt door. |

Wat er wel kan: iemand koppelt een adres waar hij de sleutel niet van heeft. Wie die sleutel wel heeft, kan dan de
punten van dat lid naar diens bondgenoten sturen, binnen dezelfde regels. Daar wint de koppelaar niets mee, en
niemand kan andermans adres koppelen. Een handtekening als eigendomsbewijs bij het koppelen lijkt daarom niet nodig;
die zou koppelen vanuit Safari zonder MetaMask-browser veel lastiger maken.

Het dashboard toont elke teruggedraaide overboeking met de reden, zodat Jasper pogingen tot valsspelen ziet.

**Bewust toegestaan (keuze van Jasper: "Gewone punten").** Ontvangen kroketpunten zijn gewone punten. Ze tellen
mee voor de weekkampioen en de relikwieën, en mogen verder (binnen de regels) of terug. Een verbond mag dus samen
één lid naar de titel duwen, en punten bij een bondgenoot parkeren om roof of een duel te ontlopen. De daggrens van
10 en de 24-uursregel blijven de enige remmen.

### Wat leden zien in De Tempel

Onder de KROK-kaart in het tabblad Ik:

**Kaart "Overboeken"**, alleen voor leden in een verbond:

```
Overboeken                                   vandaag nog 10 van 10
Stuur KROK in MetaMask: Verzenden → KROK → plak een adres.
  Frikandel   0x1a2b…9f3c   [Kopieer]
  Verbondskas 0x7d8e…21aa   [Kopieer]
Alleen naar uw bondgenoten en uw kas, hoogstens 10 per dag.
```

- Met een botwallet: "Koppel uw eigen wallet om over te boeken. Ontvangen kan altijd." met de bestaande koppelknop.
- Zonder test-ETH op de eigen wallet: "De Kroket God stuurt u test-ETH om over te boeken. Dat duurt een paar
  minuten." Zonder faucet-sleutel: "Overboeken kan zodra de Kroket God test-ETH heeft."
- Geen verbond: de kaart staat er niet.

**Kaart "Verbondskas"**, voor elk lid van een verbond, ook met een botwallet:

```
Verbondskas                                         18 kroketpunten
Doel: Verbondsschild (30)   ██████████░░░░░░░  18/30
  Verbondskanon 24 · Verbondseer 25 · Verbondsschild 30 · Gouden Verbond 60   [Kies als doel]
Inleg: u 10 · Frikandel 8
Laatst: Frikandel stortte 3 (vandaag 14:12)
```

**Meldingen:** een nieuwe pushsoort "Kroketpunt" (aan/uit zoals de andere 11): ontvangen, teruggedraaid, doel
gekozen, beloning ingewisseld, test-ETH ontvangen.

**Slack en Het Kanaal (pariteit):** `/kroketgod kas` toont de kas, `/kroketgod kas doel [naam]` kiest het doel. De
commandohulp in De Tempel kent beide.

### Dashboard: pagina "Kroketpunt"

Een nieuwe sectie in de zijbalk: `['munt','🪙','Kroketpunt','KROK','munt, overboekingen en kassen']`. Het bestaande
KROK-paneel (aan/uit, nu synchroniseren) verhuist hierheen, met twee nieuwe vinkjes die zichzelf opslaan:
"Overboeken" en "Test-ETH automatisch bijvullen".

**Tegels:** KROK in omloop (som van de saldi op de keten) · overboekingen vandaag (geteld / teruggedraaid) · eigen
wallets (x van n leden) · in de kassen (totaal) · test-ETH van de bot (en hoeveel dagen dat nog reikt bij het
gebruik van de laatste 7 dagen) · laatste synchronisatie (tijd en status).

**Grafieken** (30 dagen, tenzij anders):

1. KROK in omloop per dag: een lijn, met de maandagreset als zaagtand en de maandagen gemarkeerd.
2. Transacties per dag in kroketpunten, gestapeld per soort: lid aan lid, aan de Kroket God, van de Kroket God,
   overboekingen in MetaMask (geteld), teruggedraaid.
3. Verbondskassen: per kas een voortgangsbalk saldo/doel, en eronder het kassaldo per dag.
4. Per lid nu: spelstand naast saldo op de keten. Laat zien of de blockchain bij is.
5. Test-ETH: saldo van de botwallet per dag (lijn) en faucet-aanvragen per dag (staven).
6. Synchronisaties per dag en gas per dag.

**Tabel:** de laatste 20 overboekingen: tijd, van, naar, bedrag, geteld of teruggedraaid met reden, en een link naar
de transactie op `sepolia.basescan.org`.

**Gegevens:** een nieuw `munthistorie.json` met per Amsterdamse dag een momentopname (omloop, saldo per lid op de
keten, kassen, gas van de bot, aantallen overboekingen geteld/teruggedraaid, faucet-aanvragen, runs, gas). Bijwerken
na elke run en om 23:55 met de puntenhistorie; 90 dagen bewaren. De overboekingen zelf in een log van de laatste
500. `/api/stats` krijgt dit onder `munt`, met dezelfde witte lijst van velden als nu: nooit een sleutel of zaadzin.
De grafieken volgen de bestaande grafiekhulpen in `dashboard.html` en de dataviz-richtlijnen.

### Eigenaarsstappen (Jasper)

0. Akkoord geven op het slaan van versie 2 van het contract (kost rond 0,00001 test-ETH; de bot doet het).
1. Een Secret API Key maken bij Coinbase: https://portal.cdp.coinbase.com/api-keys/secret, project kiezen, tabblad
   Secret API Keys, Create API key, algoritme Ed25519. Het venster toont id en geheim één keer.
2. In een terminal `ssh -t` naar de server en `docker exec -it kroketgod node scripts/munt-faucetsleutel.js`
   draaien, id en geheim plakken. Het script test de sleutel met één aanvraag voor de botwallet.
3. Op het dashboard KROK aanzetten (de eerdere stap 4) en de vinkjes Overboeken en Test-ETH aanzetten.

Deploy en push alleen met Jasper's akkoord, met de 8000-regel en de bekende deployprocedure.

## Taal

- Altijd "1 kroketpunt", "2 kroketpunten", ook bij 0 ("0 kroketpunten"). KROK alleen als symbool of in "KROK
  versturen". Geen "tokens", "coins", "transactie mislukt" of Engelse ethers- of Coinbase-teksten bij leden.
- Leden: "u/uw". De vier beloningen met hoofdletter, zoals de winkelartikelen.
- "Teruggedraaid", niet "gerevert". "Test-ETH", niet "gas", in teksten voor leden.

## Aan de bouwer

Vrij in te vullen, zolang het ontwerp klopt:

- Indeling: pure modules met tests, de I/O in index.js, zoals bij de eerste KROK-bouw. Voorstel:
  - `lib/muntoverboeking.js`: keurt een overboeking (regels 1-6), geeft `{ telt, reden }`.
  - `lib/verbondskas.js`: kas bij groep zoeken, storten, doel, inwisselen, opheffen.
  - `lib/cdpfaucet.js`: JWT en aanvraag, met `fetch` en klok van buiten.
  - `lib/munthistorie.js`: momentopnamen.
- Ketenlaag (`lib/muntketen.js`): erbij komen overboekingen tussen twee blokken lezen, het bloknummer, en het
  ETH-saldo van een adres.
- `synchroniseer` krijgt de kassen als extra doelen, en `maakPlan` mag een kasadres nooit op 0 zetten omdat het
  "niet in het spel" zit.
- Precieze teksten, de pushsoort-naam en de plek van de kaarten binnen het tabblad Ik.
- Contract versie 2: tests op de lokale EVM-proef voor `boek` (gewone regel, tekort bijmaken, bedrag 0, alleen
  eigenaar) en dat versie 1 en 2 dezelfde naam, symbool en decimalen hebben.
- Tests: een scenario op de lokale EVM-proef (`evmproef.js`): een geldige overboeking telt; een overboeking naar een
  vreemde wordt teruggezet; een storting in de kas; een doel dat inwisselt; een overboeking die net na de
  maandagreset wordt afgewezen. Daarnaast een test per regel uit de tabel Valsspelen, met een tweede contract met
  dezelfde naam en hetzelfde symbool dat de bot moet negeren.
- Waar de 24-uursregel bijhoudt sinds wanneer twee leden bondgenoten zijn (er is nu geen tijdstip in
  `allianties.json`).

## Keuzes van Claude, ter controle voor Jasper

- 30 seconden bundelen voor het bijwerken; elke 20 seconden overboekingen lezen.
- De Kroket God is op de blockchain het adres van de botwallet; heeft hij te weinig, dan maakt het contract het
  tekort bij. Bij de maandagreset wordt wat over is verbrand.
- Een betaling zonder bekende tegenpartij gaat naar of komt van de Kroket God.
- Een overboeking over de daggrens telt helemaal niet.
- Een ontvanger krijgt een privébericht; een afzender alleen als het teruggedraaid wordt.
- Geen kanaalbericht per overboeking; wel één vaste regel bij een ingewisselde beloning of een opgeheven kas.
- Valt een verbond uit elkaar, dan gaat de kas naar de Vetpot, niet naar de leden.
- Het doel blijft na inwisselen staan; het verbond spaart er zo opnieuw voor.
- Wat de vier beloningen precies doen (tabel hierboven).
- Grenzen voor test-ETH (bot onder 0,0002, lid onder 0,00002, hoogstens 1 per wallet per dag).
- Overboeken naar een bondgenoot telt pas na 24 uur verbond.
- Geen handtekening als eigendomsbewijs bij het koppelen van een wallet.
