# Kroketpunt 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De blockchain is altijd bij, elke spelbetaling is een eigen KROK-transactie, leden boeken over in MetaMask
naar bondgenoten en de verbondskas, de bot regelt test-ETH, en het dashboard krijgt een pagina Kroketpunt.

**Architecture:** Pure modules in `lib/` met de regels (boekingen, overboekingen keuren, verbondskas, gasbeleid,
historie), één orkestratiemodule `lib/muntmotor.js` die een ronde draait tegen een ingespoten keten en een
ingespoten spel, en dunne bedrading in `index.js` (inplannen, commando's, beloningen). Het contract krijgt versie 2
met een `boek`-functie. Scenario's draaien op de bestaande EVM-proef (`lib/munt/evmproef.js`), zonder netwerk.

**Tech Stack:** Node (CommonJS, `node --test`), ethers 6.17.0, solc 0.9.0 via `scripts/munt-compileer.js`,
`@ethereumjs/vm` via `lib/munt/evmproef.js`, Node `crypto` (Ed25519) voor de faucet-JWT.

**Spec:** `docs/superpowers/specs/2026-12-15-kroketmunt-overboeken-design.md` (bouwt voort op
`docs/superpowers/specs/2026-12-15-kroketmunt-design.md`).

## Global Constraints

- Alleen Base Sepolia (chain 84532), RPC uit `munt.NETWERK`. KROK: naam `Kroketpunt`, symbool `KROK`, 0 decimalen.
- Ritme: synchronisatie 30 s na de eerste vuile wijziging (`SYNC_WACHT_MS = 30_000`), overboekingen lezen elke 20 s
  (`POLL_MS = 20_000`), lezen tot 2 blokken onder de laatste (`BEVESTIGINGEN = 2`). Nachtrun 05:10 blijft.
- Overboeken: hoogstens 10 per lid per Amsterdamse dag (`DAGGRENS = 10`), bondgenoot pas na 24 uur verbond
  (`VERBOND_RIJP_MS = 86_400_000`), bestaande verbonden bij de livegang tellen meteen. Bedrag 0 wordt genegeerd.
- Kasadressen: pad `m/44'/60'/2'/0/<n>` (`KAS_PAD = "44'/60'/2'/0"`). Botwallet blijft `44'/60'/0'/0/0`, leden `44'/60'/1'/0/<n>`.
- Beloningen (sleutel → naam, prijs, duur): `verbondskanon` Verbondskanon 24 (eenmalig per vijand); `verbondseer`
  Verbondseer 25, 24 uur; `verbondsschild` Verbondsschild 30, 24 uur; `gouden_verbond` Gouden Verbond 60, 48 uur
  (teken tot de maandagreset).
- Faucet: `POST https://api.cdp.coinbase.com/platform/v2/evm/faucet`, body `{ address, network: 'base-sepolia', token: 'eth' }`.
  Bot: onder 0,0002 ETH, hoogstens 1 per 10 min en 60 per dag. Lid: bij koppelen onder 0,00005, daarna onder
  0,00002; hoogstens 1 per lid per dag, 3 nieuwe adressen per lid per 30 dagen, 50 per dag voor alle leden samen.
- Geheimen: `MUNT_ZAADZIN`, `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET` alleen in de server-`.env`. Nooit in git, logs,
  tests (behalve de openbare testzin `test test test test test test test test test test test junk`), berichten,
  app-stand of dashboard. Het dashboard toont alleen aanwezig/afwezig.
- Repo is openbaar: in tests en seeds alleen leden UA..UF en verzonnen bijnamen.
- Taal: "1 kroketpunt", "2 kroketpunten", ook "0 kroketpunten"; leden "u/uw"; "test-ETH" en "teruggedraaid", nooit
  "gas", "tokens", "coins" of Engelse ethers/Coinbase-teksten bij leden. Beloningen met hoofdletter.
- De Tempel: CSP gelijk, geen `style=`, geen inline script, alles door `esc()`. `VERSIE` in `app/sw.js` naar
  `tempel-schil-20`. Pushsoort `munt` wordt de 12e in `lib/apppush.js` `SOORTEN`.
- Instellingen (zelfopslaand op het dashboard): `muntOverboeken` en `muntFaucet`, standaard uit. `muntAan` bestaat al.
- Spelregels die blijven: wroklaag, Verborgen Hand anoniem, geen beheercommando's in kroketprompts.
- Commits per pad met expliciete bestandsnamen, bericht begint met `Kroketgod: ` of `De Tempel: `, eindigt met
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nooit `index.js` starten buiten de rooktest-harness.
- Klaar = `npm test` groen en de rooktests `munt`, `app-pariteit`, `app-vangnet`, `app-stand` groen
  (`node scripts/rooktest/<naam>.js`).

## Review Focus

1. **Herstart midden in een ronde.** Een overboeking telt nooit twee keer: de verwerkte sleutels en `laatsteBlok`
   staan in `munt.json` vóórdat de spelstand verandert. Liever één keer niet tellen (de keten draait hem dan terug)
   dan dubbel. Test in Task 9.
2. **RPC weg of traag.** Het spel merkt niets, er loopt nooit meer dan één ronde tegelijk, een fout geeft geen
   onafgevangen rejection en de volgende tik probeert opnieuw. Test in Task 9 en Task 11.
3. **Maandagreset tijdens een overboeking.** Een overboeking van vóór de reset die erna wordt verwerkt, telt niet
   (stand 0) en de keten eindigt op 0 voor iedereen, ook de Kroket God. Test in Task 9.
4. **Wallet wisselen tijdens overboeken.** Een overboeking vanaf een oud adres telt niet, en de daggrens loopt per lid
   door. Test in Task 4.
5. **Adressen van bondgenoten.** Alleen bondgenoten zien elkaars adres; wie geen bondgenoot is, ziet het nergens in de
   app-stand. Test in Task 14 (rooktest `munt`).

---

## Bestanden

| Bestand | Verantwoordelijk voor |
|---|---|
| `contracts/Kroketpunt.sol`, `lib/munt/Kroketpunt.json` | contract versie 2 (`boek`) en het gecompileerde artefact |
| `lib/muntketen.js` | praten met de keten: erbij `boek`, `overboekingen`, `blokNummer`, `ethSaldo`, kasadressen |
| `lib/muntboeking.js` (nieuw) | boekingen maken, bewaren en naar adressen vertalen |
| `lib/muntoverboeking.js` (nieuw) | een overboeking uit MetaMask keuren, redenteksten, daggrens-boek |
| `lib/verbondskas.js` (nieuw) | kassen bij verbonden, storten, doel, inwisselen, opheffen, 24-uursregel |
| `lib/cdpfaucet.js` (nieuw) | JWT tekenen en test-ETH aanvragen |
| `lib/muntgas.js` (nieuw) | wie wanneer test-ETH krijgt |
| `lib/munthistorie.js` (nieuw) | dagelijkse momentopnamen en reeksen voor het dashboard |
| `lib/muntsync.js`, `lib/munt.js` | gelijkzetten met kassen en de Kroket God; teksten, koppelen, kaartgegevens |
| `lib/muntmotor.js` (nieuw) | één ronde: lezen, keuren, boeken, gelijkzetten, test-ETH, historie |
| `lib/munt/evmketen.js` (nieuw, alleen tests) | een keten-object bovenop `maakEvm` voor scenario's |
| `index.js` | bedrading: boekingen in `pasScoreAan`, motor inplannen, commando's, beloningen, API |
| `dashboard.html` | sectie `munt` |
| `app/ik-tab.js`, `app/sw.js`, `lib/apppush.js`, `lib/pushteksten.js` | kaarten, versie, pushsoort, teksten |
| `scripts/munt-uitrol.js`, `scripts/munt-faucetsleutel.js` (nieuw), `deploy.sh`, `docs/kroketpunt-eigenaar.md` | overstap naar versie 2 en de eigenaarsstappen |
| `scripts/rooktest/munt.js` | rooktest uitgebreid |

---

### Task 1: Contract versie 2 met `boek`

**Files:**
- Modify: `contracts/Kroketpunt.sol`, `lib/munt/Kroketpunt.json` (opnieuw gecompileerd)
- Test: `lib/muntcontract.test.js`

**Interfaces:**
- Produces: `function boek(address[] calldata van, address[] calldata naar, uint256[] calldata bedrag) external`.
  Alleen `eigenaar` ("alleen de Kroket God"), lijsten even lang ("lijsten ongelijk"). Per regel: bedrag 0 overslaan;
  `van` of `naar` nuladres → revert "nuladres"; heeft `van` minder dan `bedrag`, dan eerst het tekort bijmaken
  (`totalSupply += tekort`, `Transfer(0, van, tekort)`, houder noteren); daarna `_verplaats(van, naar, bedrag)`.

- [ ] **Step 1: Tests schrijven** in `lib/muntcontract.test.js`, met `maakEvm` zoals de bestaande tests:
  - `boek: verplaatst en geeft één Transfer per regel`: A heeft 5 (via `zetSaldi`), `boek([A],[B],[3])` → saldi A 2,
    B 3, `transfers` is precies `[{ from: A, to: B, value: 3n }]`, `totalSupply` 5.
  - `boek: maakt het tekort eerst bij`: A heeft 1, `boek([A],[B],[4])` → transfers `[0→A 3, A→B 4]`, A 0, B 4,
    `totalSupply` 4.
  - `boek: bedrag 0 slaat hij over`: geen transfers, geen fout.
  - `boek: alleen de eigenaar` → fout bevat "alleen de Kroket God"; `boek: lijsten ongelijk` → "lijsten ongelijk";
    `boek: nuladres` → "nuladres".
  - `boek: nieuwe ontvanger staat in alleHouders`.
- [ ] **Step 2: Draaien, zien falen.** `node --test lib/muntcontract.test.js` → FAIL (functie bestaat niet), plus
  "artefact is gelijk aan de broncode" blijft groen.
- [ ] **Step 3: `boek` toevoegen aan `contracts/Kroketpunt.sol`**, kopcommentaar bijwerken ("zet saldi gelijk én boekt
  elke betaling"). Artefact opnieuw maken met `node scripts/munt-compileer.js` (schrijft `lib/munt/Kroketpunt.json`).
- [ ] **Step 4: Draaien.** `node --test lib/muntcontract.test.js` → PASS, inclusief de artefacttest.
- [ ] **Step 5: Commit** `contracts/Kroketpunt.sol lib/munt/Kroketpunt.json lib/muntcontract.test.js`:
  "Kroketgod: KROK-contract versie 2 boekt elke betaling als eigen overboeking".

### Task 2: Ketenlaag

**Files:**
- Modify: `lib/muntketen.js`
- Test: `lib/muntketen.test.js` (nieuw; geen netwerk: alleen afleiding en vorm)

**Interfaces:**
- Produces:
  - `KAS_PAD = "44'/60'/2'/0"`; `adresDeriveerder(zaadzin)` geeft naast `.botAdres` nu ook `.kasAdres(nummer) → string`
    (zelfde foutregels als `ledenAdres`).
  - Op het keten-object: `boek(van, naar, bedrag) → { hash }` (wacht zoals `zetSaldi`), `overboekingen(vanBlok, totBlok)
    → [{ blok, logIndex, txHash, van, naar, bedrag }]` (alleen `Transfer` van dit contract, `bedrag` als Number,
    gesorteerd op blok en logIndex), `blokNummer() → number`, `ethSaldo(adres) → string` (formatEther).
  - Exports: `{ adresDeriveerder, maakKeten, laadArtefact, BOT_PAD, LEDEN_PAD, KAS_PAD }`.

- [ ] **Step 1: Tests**: met de testzin is `kasAdres(0)` een geldig checksum-adres, verschilt van `botAdres` en van
  `ledenAdres(0)`, en is stabiel; `kasAdres(-1)` gooit "ongeldig nummer"; `maakKeten` heeft de vier nieuwe methoden.
- [ ] **Step 2: Falen zien**: `node --test lib/muntketen.test.js` → FAIL.
- [ ] **Step 3: Implementeren** in `lib/muntketen.js`. `overboekingen` met `contract.queryFilter(contract.filters.Transfer(), vanBlok, totBlok)`.
- [ ] **Step 4: Groen**: `node --test lib/muntketen.test.js lib/muntdeploy.test.js` → PASS.
- [ ] **Step 5: Commit** "Kroketgod: ketenlaag leest overboekingen, boekt betalingen en kent kasadressen".

### Task 3: Boekingen

**Files:**
- Create: `lib/muntboeking.js`, `lib/muntboeking.test.js`

**Interfaces:**
- Produces:
  - `GOD = 'kroketgod'`; partijen zijn een userId, `GOD`, of `'kas:<nummer>'`.
  - `uitDelta(userId, delta, tegenpartij = GOD, soort = 'spel') → boeking | null`: delta > 0 → `{ van: tegenpartij, naar: userId, bedrag: delta, soort }`;
    delta < 0 → `{ van: userId, naar: tegenpartij, bedrag: -delta, soort }`; 0 of geen getal → null.
  - `voegToe(rij, boeking) → rij` (nieuwe array, hoogstens `MAX_RIJ = 2000`, oudste eraf; null wordt genegeerd).
  - `naarKeten(rij, adresVan) → { van: string[], naar: string[], bedrag: number[], meegenomen: number }`:
    `adresVan(partij) → adres | null`; een boeking met een onbekende partij valt weg (gelijkzetten vangt hem op);
    `meegenomen` = hoeveel boekingen van de rij verwerkt zijn (ook de weggevallen), zodat de motor ze kan wissen.
  - `SOORTEN = ['spel', 'lid', 'kas', 'beloning']`.

- [ ] **Step 1: Tests** voor elk van de drie functies, met de waarden hierboven, inclusief: `voegToe` laat er bij 2001
  boekingen 2000 over met de nieuwste achteraan; `naarKeten` met een partij die `null` geeft laat die regel weg maar
  telt hem in `meegenomen`.
- [ ] **Step 2: Falen zien**: `node --test lib/muntboeking.test.js`.
- [ ] **Step 3: Implementeren** (puur: geen I/O, geen klok).
- [ ] **Step 4: Groen.**
- [ ] **Step 5: Commit** "Kroketgod: boekingen voor elke betaling (puur)".

### Task 4: Overboekingen keuren

**Files:**
- Create: `lib/muntoverboeking.js`, `lib/muntoverboeking.test.js`

**Interfaces:**
- Produces:
  - `DAGGRENS = 10`, `VERBOND_RIJP_MS = 86_400_000`.
  - `keurOverboeking(o, ctx) → { negeer: true } | { telt: true, van, naar, kas } | { telt: false, van, reden }`.
    `o = { van, naar, bedrag, txHash, logIndex, blok }` (adressen). `ctx = { aan, overboekenAan, lidVanEigen(adres) → userId|null,
    lidVanAdres(adres) → userId|null, kasVanAdres(adres) → { nummer, leden } | null, bondgenoten(id) → ids,
    rijp(a, b) → bool, alliantiesActief, verbannen(id) → bool, score(id) → number, vandaag(id) → number }`.
    Volgorde: bedrag 0 → negeer; afzender is geen huidig eigen adres van een lid → negeer (geen lid om te melden; de
    keten zet het recht); dan in deze volgorde de redenen `uit`, `geen-bondgenoot`, `pauze`, `verbannen`,
    `te-vroeg`, `te-weinig`, `daggrens`. Kas: `naar` is het kasadres van een kas waar `van` lid van is (geen `te-vroeg`).
  - `redenTekst(reden, { bedrag, vandaag, score }) → string` (u-vorm). Vast:
    - basis: `Uw overboeking van ${pt(bedrag)} telt niet: … De Kroket God zet ze binnen een minuut terug in uw wallet.`
    - `geen-bondgenoot`: "u kunt alleen overboeken naar uw bondgenoten en de kas van uw verbond."
    - `daggrens`: `u heeft vandaag al ${vandaag} van de 10 kroketpunten overgeboekt.`
    - `te-weinig`: `u heeft nu ${pt(score)} in het spel. Uw wallet liep nog achter.`
    - `te-vroeg`: "u bent nog geen 24 uur bondgenoten."
    - `pauze`: "verbonden staan nu op pauze." · `verbannen`: "u of de ontvanger is verbannen." · `uit`: "overboeken staat nu uit."
  - Daggrens-boek: `telOp(boek, dag, userId, bedrag) → boek` en `vandaagOvergeboekt(boek, dag, userId) → number`;
    `boek = { [dag]: { [userId]: n } }`, alleen de laatste 2 dagen blijven.
  - `sleutel(o) → \`${txHash}:${logIndex}\``.

- [ ] **Step 1: Tests**, één per uitkomst: geldig naar bondgenoot; geldig naar eigen kas zonder 24 uur; bedrag 0 →
  negeer; vreemde afzender → negeer; **oud adres van een lid na opnieuw koppelen → negeer** (Review Focus 4);
  naar vreemd adres → `geen-bondgenoot`; naar eigen tweede adres → `geen-bondgenoot`; pauze; verbannen ontvanger;
  `te-vroeg`; `te-weinig` (score 3, bedrag 5); `daggrens` (vandaag 8, bedrag 3) en precies op de grens (vandaag 7,
  bedrag 3 → telt); **daggrens per lid: na koppelen van een ander adres blijft `vandaag(id)` gelden**; elke
  `redenTekst` met "1 kroketpunt" en "2 kroketpunten"; het boek houdt 2 dagen.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren** (puur). **Step 4: Groen.**
- [ ] **Step 5: Commit** "Kroketgod: regels voor overboekingen uit MetaMask (puur)".

### Task 5: Verbondskas

**Files:**
- Create: `lib/verbondskas.js`, `lib/verbondskas.test.js`

**Interfaces:**
- Consumes: groepen zoals `lib/verbond.js` ze geeft (gesorteerde id-lijsten van 2 of 3).
- Produces:
  - `BELONINGEN` met sleutels, namen, prijzen en duur uit de Global Constraints, plus `icoon` per beloning.
  - Staat (`verbondskas.json`): `{ volgendNummer: 0, kassen: { [nummer]: { nummer, leden, saldo, doel, inleg, log } }, sinds: { 'a|b': ms }, gestart: bool }`.
    `log` hoogstens 30 regels `{ ts, soort: 'storting'|'doel'|'inwisseling'|'opgeheven', wie, bedrag, beloning }`.
  - `koppelAanGroepen(staat, groepen, nu) → { staat, opgeheven: [{ nummer, saldo, leden }] }`: elke kas hoort bij de
    groep met minstens 2 van zijn leden (`leden` wordt die groep); geen groep → kas weg, in `opgeheven`. Elke groep
    zonder kas krijgt er een (volgend nummer). `sinds` krijgt nieuwe paren met `nu`; bij `gestart === false` krijgen
    alle huidige paren 0 (bestaande verbonden tellen meteen) en wordt `gestart` true. Paren die geen bondgenoot meer
    zijn, verdwijnen uit `sinds`.
  - `kasVan(staat, userId) → kas | null`, `rijp(staat, a, b, nu) → bool` (`sinds` ≤ nu − 24 uur).
  - `stort(staat, nummer, userId, bedrag, nu) → staat`; `kiesDoel(staat, nummer, userId, sleutel, nu) → { staat } | { fout: 'onbekend' | 'geen-kas' }`
    (sleutel ook via naam, hoofdletterongevoelig, "gouden verbond" → `gouden_verbond`).
  - `teInwisselen(kas, { kanonKan }) → sleutel | null`; `wisselIn(staat, nummer, nu) → { staat, sleutel, prijs }`
    (saldo − prijs; doel blijft staan).
  - `kasVoorLid(staat, userId, naam) → { nummer, saldo, doel, prijs, beloningen: [{ sleutel, naam, prijs, gekozen }], inleg: [{ naam, bedrag }], laatst: string|null } | null`.
  - `kasTekst(kaart) → string` voor `/kroketgod kas` (u-vorm, "kroketpunt(en)" goed).

- [ ] **Step 1: Tests**: kas volgt een paar dat een derde krijgt (zelfde nummer); vertrekt één uit drie, dan houden de
  andere twee de kas en blijft de inleg staan; paar valt uit elkaar → `opgeheven` met het saldo; eerste keer: bestaande
  paren zijn meteen rijp; nieuw paar daarna pas na 24 uur (23:59 nee, 24:00 ja); `kiesDoel` op naam en sleutel;
  `teInwisselen` bij precies de prijs → sleutel, één eronder → null; Verbondskanon met `kanonKan: false` → null;
  `wisselIn` laat de rest staan en houdt het doel; `kasTekst` met 1 en 18 kroketpunten.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren** (puur). **Step 4: Groen.**
- [ ] **Step 5: Commit** "Kroketgod: verbondskas met doel en vier beloningen (puur)".

### Task 6: Test-ETH (faucet, beleid, sleutelscript)

**Files:**
- Create: `lib/cdpfaucet.js`, `lib/cdpfaucet.test.js`, `lib/muntgas.js`, `lib/muntgas.test.js`, `scripts/munt-faucetsleutel.js`
- Modify: `lib/muntscripts.test.js`

**Interfaces:**
- Produces:
  - `FAUCET_URL`; `maakJwt({ sleutelId, geheim, methode = 'POST', host = 'api.cdp.coinbase.com', pad = '/platform/v2/evm/faucet', nu = Date.now(), nonce }) → string`.
    Header `{ alg: 'EdDSA', typ: 'JWT', kid: sleutelId, nonce }`; claims `{ sub: sleutelId, iss: 'cdp', aud: ['cdp_service'], nbf, exp: nbf + 120, uri: \`${methode} ${host}${pad}\` }`;
    geheim = base64 van 64 bytes, de eerste 32 zijn de seed (PKCS8-prefix `302e020100300506032b657004220420`); base64url zonder opvulling.
  - `vraagTestEth({ adres, sleutelId, geheim, fetch, nu }) → { ok: true, hash } | { ok: false, reden: 'limiet' | 'sleutel' | 'ongeldig' | 'netwerk' | 'fout' }`
    (429 → limiet, 401/403 → sleutel, 400 → ongeldig, gooit → netwerk). De reden bevat nooit het geheim of de JWT.
  - `muntgas.GRENZEN` (waarden uit de Global Constraints) en `wieKrijgt({ bot: { adres, eth }, leden: [{ id, adres, eth, nieuwGekoppeld }], log, nu }) → [{ wie: 'bot' | userId, adres }]`;
    `log = [{ ts, wie, adres }]`, `ruimLog(log, nu)` houdt 30 dagen.
  - `scripts/munt-faucetsleutel.js`: vraagt id en geheim (geheim zonder echo), doet één `vraagTestEth` voor het
    botadres (uit `MUNT_ZAADZIN`), schrijft alleen bij `ok` de regels `CDP_API_KEY_ID=` en `CDP_API_KEY_SECRET=`
    achter de `.env` (zelfde manier als `munt-sleutel.js`: bestand blijft 600, bestaande regels worden niet
    overschreven, al aanwezig → stoppen met uitleg). Uitvoer bevat het geheim nooit.

- [ ] **Step 1: Tests**:
  - `maakJwt` met een in de test gemaakt Ed25519-sleutelpaar: drie delen, header en claims precies zoals hierboven,
    handtekening klopt met `crypto.verify` op de publieke sleutel.
  - `vraagTestEth` met een nep-`fetch`: 200 met `transactionHash` → `{ ok, hash }`; body en `Authorization: Bearer`
    kloppen; 429/401/400/gooien → de vier redenen; geen uitkomst bevat het geheim.
  - `wieKrijgt`: bot onder 0,0002 → bot; bot binnen 10 minuten al geholpen → niet; 60 per dag; nieuw gekoppeld lid
    onder 0,00005 → lid; lid onder 0,00002 maar vandaag al geholpen → niet; vierde nieuw adres in 30 dagen → niet;
    51e lidaanvraag op een dag → niet.
  - In `lib/muntscripts.test.js`: het script schrijft niets bij een mislukte test-aanvraag, schrijft bij succes twee
    regels, en het geheim staat niet in stdout of stderr (nep-`fetch` via een omgevingsvariabele of injectie, zoals
    de bestaande scripttests doen).
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen.**
- [ ] **Step 5: Commit** "Kroketgod: test-ETH via de faucet van Coinbase, met grenzen en een sleutelscript".

### Task 7: Gelijkzetten met kassen en de Kroket God, en de historie

**Files:**
- Modify: `lib/munt.js` (`maakPlan`), `lib/muntsync.js`, `lib/muntsync.test.js`, `lib/munt.test.js`
- Create: `lib/munthistorie.js`, `lib/munthistorie.test.js`

**Interfaces:**
- Produces:
  - `maakPlan({ staat, ledenScores, ledenAdres, houders, ketenSaldi, kassen = [], godAdres = null, godNaarNul = false })`:
    `kassen = [{ adres, saldo }]` zijn doelen zoals leden; een kasadres en `godAdres` worden nooit als "houder buiten
    het spel" op 0 gezet, behalve `godAdres` als `godNaarNul`.
  - `synchroniseer({ keten, staat, ledenScores, ledenAdres, kassen, godNaarNul, nu })` geeft de nieuwe velden door;
    `laatsteSync` krijgt `kassen: { [nummer]: saldo }`. Verder ongewijzigd.
  - `munthistorie.legVast(h, dag, opname) → h` (90 dagen), `telBij(h, dag, veld, n) → h`, `reeksen(h, dagen = 30, vandaag) → { labels, omloop, transacties: { lidLid, aanGod, vanGod, metamask, teruggedraaid }, kassen: { [nummer]: [] }, botEth, faucet, runs, gas }`.
    Opname: `{ omloop, perLid, kassen, botEth, gas }`; tellers: `transacties.<soort>`, `faucet`, `runs`.

- [ ] **Step 1: Tests**: `maakPlan` zet een kas op zijn saldo, laat een kas met afwijkend saldo nooit op 0 vallen
  omdat hij "niet in het spel" is, laat de Kroket God staan en zet hem met `godNaarNul` op 0; `synchroniseer` met een
  nepketen bewaart `kassen` in `laatsteSync`; historie houdt 90 dagen, telt op, en `reeksen` vult ontbrekende dagen met 0.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen** (`npm test`).
- [ ] **Step 5: Commit** "Kroketgod: gelijkzetten kent kassen en de Kroket God; historie voor het dashboard".

### Task 8: Teksten, koppelen en kaartgegevens

**Files:**
- Modify: `lib/munt.js`, `lib/munt.test.js`

**Interfaces:**
- Produces:
  - `toetsKoppeling(..., { kasAdressen = [] })` → nieuwe fout `kas`: "Dat is het adres van een verbondskas. Koppel uw eigen wallet."
  - `overboekVoorLid({ aan, overboekenAan, eigen, ethOk, faucetAan, vandaag, bondgenoten: [{ naam, adres }], kasAdres, contract, nieuweKrok }) → null | { kan, melding, vandaagNog, adressen: [{ naam, adres }], contract, nieuweKrok }`.
    `null` zonder verbond. Meldingen exact uit de spec: botwallet → "Koppel uw eigen wallet om over te boeken.
    Ontvangen kan altijd."; geen test-ETH met faucet → "De Kroket God stuurt u test-ETH om over te boeken. Dat duurt
    een paar minuten."; zonder faucet → "Overboeken kan zodra de Kroket God test-ETH heeft."; `nieuweKrok` →
    "KROK heeft een nieuw contract. Voeg KROK opnieuw toe in MetaMask met dit adres." en "Ziet u in MetaMask een
    tweede KROK? Die is nep en telt niet." staat altijd bij `contract`.
  - Lid-veld `kroketVoorContract` (contractadres bij het koppelen); `nieuweKrok` = `staat.vorigContract` en dat veld
    is gelijk aan `vorigContract`.

- [ ] **Step 1: Tests** per melding, voor `kas`-fout, en dat `vandaagNog` = 10 − vandaag (nooit onder 0).
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen.**
- [ ] **Step 5: Commit** "Kroketgod: teksten en kaartgegevens voor overboeken".

### Task 9: De motor

**Files:**
- Create: `lib/muntmotor.js`, `lib/muntmotor.test.js`, `lib/munt/evmketen.js` (alleen voor tests, gaat niet mee met deploy)

**Interfaces:**
- Consumes: Tasks 2-8.
- Produces: `draaiRonde({ keten, staat, kasStaat, spel, nu, opties }) → { staat, kasStaat, gebeurd: [...] }`.
  - `staat` = `munt.json` met erbij `boekingen`, `laatsteBlok`, `verwerkt` (hoogstens 500 sleutels), `overgeboekt`
    (daggrens-boek), `gaslog`, `laatsteWeek`, `vorigContract`, en `overboekingen`: een log van hoogstens 500
    `{ tijd, van, naar, bedrag, telt, reden, txHash }` (namen, geen adressen; voor het dashboard).
  - `spel = { scores() , verplaatsKaal(a, b, n), haalAfKaal(id, n), groepen(), alliantiesActief(), verbannen(id),
    dag(nu), week(), bewaar(staat, kasStaat), meld(userId, geval, gegevens), faucet(adres) → uitkomst | null, instellingen: { aan, overboekenAan, faucetAan } }`.
    `verplaatsKaal`/`haalAfKaal` veranderen alleen de spelstand en maken geen boeking (de keten bewoog al).
  - Volgorde in één ronde:
    1. Overboekingen lezen van `laatsteBlok + 1` tot `blokNummer() − 2`; per gebeurtenis die nog niet in `verwerkt`
       staat: eerst sleutel en `laatsteBlok` vastleggen en `spel.bewaar` aanroepen, dán keuren en toepassen
       (telt → `verplaatsKaal` of `haalAfKaal` + `verbondskas.stort`, telOp daggrens, `meld(naar, 'munt-ontvangen')`;
       telt niet → `meld(van, 'munt-teruggedraaid', { reden })`, hoogstens 5 meldingen per lid per dag).
    2. Boekingen: `naarKeten` in porties van 50 → `keten.boek`; daarna de meegenomen boekingen uit de rij.
    3. Gelijkzetten: `synchroniseer` met kassen en `godNaarNul = (spel.week() !== staat.laatsteWeek)`; daarna `laatsteWeek`.
    4. Test-ETH: als `faucetAan`, `wieKrijgt` → `spel.faucet(adres)` per regel, `gaslog` bijwerken.
    5. `gebeurd` voor de historie (aantallen per soort, runs, faucet).
  - Een fout in stap 1-4 stopt de ronde netjes: alles wat al vastlag blijft, `laatsteRun` krijgt de geschoonde reden.
- `lib/munt/evmketen.js`: `maakEvmKeten(evm, { botAdres }) → keten` met dezelfde methoden als `maakKeten`
  (`zetSaldi`, `boek`, `saldi`, `houders`, `eigenaar`, `heeftOpenstaand → false`, `gasSaldo`, `ethSaldo`,
  `blokNummer`, `overboekingen`), plus `lidStuurt(vanAdres, naarAdres, bedrag)` om een MetaMask-overboeking na te
  doen; elke aanroep is één blok.

- [ ] **Step 1: Scenariotests** op `maakEvm` + `maakEvmKeten` met leden UA, UB (verbond), UC (los), testzin-adressen:
  - geldige overboeking UA→UB telt: spelstanden verplaatst, keten gelijk aan spel, `munt-ontvangen` voor UB;
  - UA→vreemd adres: spel onveranderd, na de ronde heeft UA zijn KROK terug en het vreemde adres 0, `munt-teruggedraaid` met reden;
  - storting in de kas: kas +n, UA −n, keten gelijk (inwisselen hoort bij Task 12);
  - een spelbetaling (roof UA→UC als boeking `uitDelta`-paar en een casinoverlies naar `GOD`) staat op de keten als
    `Transfer(UA→UC)` en `Transfer(UA→bot)`;
  - **dubbel tellen kan niet**: een ronde die na stap 1 een fout gooit en opnieuw draait, telt de overboeking één keer (Review Focus 1);
  - **RPC weg**: `blokNummer` gooit → ronde eindigt met reden, spelstanden onveranderd, geen rejection (Review Focus 2);
  - **maandagreset**: overboeking vóór de reset, verwerkt na scores = 0 → `te-weinig`, en na de ronde staan alle leden
    én de Kroket God op 0 (Review Focus 3);
  - nep-KROK: een tweede contract met naam Kroketpunt en symbool KROK in dezelfde EVM; een overboeking daarop verandert niets;
  - overboeking van 0 via `transferFrom` → genegeerd, geen melding.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen** (`npm test`).
- [ ] **Step 5: Commit** "Kroketgod: de munt-motor (lezen, keuren, boeken, gelijkzetten, test-ETH)".

### Task 10: Elke spelbetaling een boeking

**Files:**
- Modify: `index.js`
- Test: `scripts/rooktest/munt.js`

**Interfaces:**
- Consumes: `muntboeking.uitDelta`, `muntboeking.voegToe`, `GOD`.
- Produces: `pasScoreAan(userId, delta, tegenpartij)` (derde argument optioneel, standaard de Kroket God) en
  `verplaatsPunten(vanId, naarId, gewenst)` boeken het bedrag dat echt veranderde (na de ondergrens) via
  `muntBoek(boeking)`, dat alleen bewaart als `instelling('muntAan')` en dan `muntVuil()` aanroept (Task 11 vult
  `muntVuil`; tot dan een lege functie). Bij `verplaatsPunten` één boeking lid→lid. De maandagreset (`saveScores` met
  nullen) boekt niets: gelijkzetten verbrandt.

- [ ] **Step 1: Rooktest uitbreiden**: met KROK aan in de harness: na een roof staat in `munt.json` `boekingen` een
  lid→lid-boeking met het echte bedrag; na een casinoverlies een boeking naar `kroketgod`; na zakgeld een van
  `kroketgod`; met KROK uit worden geen boekingen bewaard.
- [ ] **Step 2: Falen zien**: `node scripts/rooktest/munt.js`.
- [ ] **Step 3: Implementeren.** Zoek elke plek waar één handeling twee leden tegengesteld verandert (bekend: roof,
  duel, `/kroketgod gun`, de inzet tegen de koning en de zondebok via `verplaatsPunten`, premies) en maak er
  `verplaatsPunten` of een `pasScoreAan` met tegenpartij van; houd hun berichten en bedragen gelijk. Noteer de lijst
  in het commitbericht.
- [ ] **Step 4: Groen**: `node scripts/rooktest/munt.js` en `npm test`.
- [ ] **Step 5: Commit** "Kroketgod: elke spelbetaling wordt een boeking voor de blockchain".

### Task 11: De motor inplannen, instellingen en meldingen

**Files:**
- Modify: `index.js`, `lib/apppush.js`, `lib/pushteksten.js`, `lib/apppush.test.js`, `lib/pushteksten.test.js`
- Test: `scripts/rooktest/munt.js`

**Interfaces:**
- Consumes: `draaiRonde` (Task 9).
- Produces:
  - `muntVuil()`: zet één timer van 30 s als er geen loopt; `muntRonde(bron)`: één tegelijk (vlag), bouwt `spel` uit
    index.js-functies en roept `draaiRonde`; `muntSyncNu` (knop en 05:10) loopt via `muntRonde`.
  - Elke 20 s een tik die `muntRonde('poll')` draait als `muntAan`, contract en zaadzin er zijn; niets als KROK uit
    staat (lost M2 op).
  - Instellingen `muntOverboeken` en `muntFaucet` (standaard uit); `spel.faucet` gebruikt `vraagTestEth` met
    `CDP_API_KEY_ID`/`CDP_API_KEY_SECRET` en geeft null zonder sleutel.
  - Koppelen (`voerWalletUit` en het app-commando) zet `kroketVoorContract`, weigert kasadressen, en roept `muntVuil()`.
  - Pushsoort `munt` (12e) met gevallen `munt-ontvangen` ("U kreeg 5 kroketpunten van Bitterbal."),
    `munt-teruggedraaid` (de `redenTekst`), `munt-doel`, `munt-beloning`, `munt-testeth` ("De Kroket God stuurde u
    test-ETH. U kunt nu overboeken.").
  - Historie: na elke ronde `telBij`/`legVast` in `munthistorie.json`, en om 23:55 samen met de puntenhistorie.

- [ ] **Step 1: Tests**: `apppush` kent 12 soorten en `munt` staat standaard aan; elke nieuwe pushtekst met 1 en 2
  kroketpunten; rooktest: met KROK aan en een dichte RPC-poort draait een ronde, faalt netjes, spelstanden blijven,
  en een tweede `muntRonde` tijdens de eerste geeft "bezig" (Review Focus 2); met KROK uit start de tik geen ronde;
  koppelen van een kasadres geeft de `kas`-tekst; de faucet-sleutel staat nergens in uitvoer of logs.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen** (`npm test`, `node scripts/rooktest/munt.js`).
- [ ] **Step 5: Commit** "Kroketgod: de blockchain is altijd bij (ronde elke 30 s na een wijziging, overboekingen elke 20 s)".

### Task 12: Verbondskas en beloningen in het spel

**Files:**
- Modify: `index.js`
- Test: `scripts/rooktest/munt.js`

**Interfaces:**
- Consumes: `lib/verbondskas.js`, `lib/verbond.js` groepen, `geefPowerup`, `heeftPowerup`, de Vetpot, `kanonSchade`.
- Produces:
  - `verbondskas.json` als feature-state; `koppelAanGroepen` bij opstart en na elk sluiten, aansluiten, vertrekken en
    verbreken van een verbond; `opgeheven` → saldo naar de Vetpot, boeking `kas:<n>` → `kroketgod`, één vaste regel
    in het kanaal ("🔗 De kas van het verbond van X en Y gaat naar de Vetpot: 12 kroketpunten.").
  - Commando's `/kroketgod kas` en `/kroketgod kas doel [naam]` (help-regels via `registreerFeature`), werken ook vanuit
    Het Kanaal in De Tempel. Doel kiezen → `meld(bondgenoten, 'munt-doel')`.
  - Na elke storting en doelkeuze: `teInwisselen` (met `kanonKan` = er is een weekvijand en `raid.verbondskanon?.[nummer]`
    is niet deze vijand) → `wisselIn` → effect, boeking `kas:<n>` → `kroketgod` (`soort: 'beloning'`), `meld(…, 'munt-beloning')`,
    vaste kanaalregel ("🔗 Het verbond van X en Y spaarde samen 30 kroketpunten voor het Verbondsschild.").
  - Effecten (nieuwe powerup-sleutels staan niet in `WINKEL_ITEMS`; de Aflatenhandel en lijsten tonen ze met een eigen naam):
    - Verbondskanon: een schot met `kanonSchade(raid.maxHp)` op de vijand, gelogd zoals het Frituurkanon, en `raid.verbondskanon[nummer] = vijandsleutel`.
    - Verbondseer: `dubbele_eer` 24 uur en `verbondszegen_zeker` 24 uur; `kenAlliantiePuntenBonus` slaat de 80%-worp over als de gekozen bondgenoot `verbondszegen_zeker` heeft.
    - Verbondsschild: `zegen`, `vloekvrij` en `terugslagvrij`, elk 24 uur; de vloek legt niets op wie `vloekvrij` heeft (koop geweigerd met uitleg, geen punten afgeschreven), de terugslag van de weekvijand slaat wie `terugslagvrij` heeft over.
    - Gouden Verbond: `korstverstevig`, `zegen`, `dubbele_eer`, `gouden_korst` 48 uur, en `gouden_verbond` tot de maandagreset (teken in de ranglijst).
  - De app-stand krijgt `kas` (uit `kasVoorLid`) en `overboeken` (uit `overboekVoorLid`) per lid; adressen alleen van de eigen bondgenoten.

- [ ] **Step 1: Rooktest uitbreiden**: UA en UB vormen een verbond; `/kroketgod kas` toont een kas met 0 kroketpunten;
  `kas doel verbondsschild` → doel staat, UB krijgt `munt-doel`; storting (via de harness als verwerkte overboeking)
  tot 30 → beide hebben `zegen`, `vloekvrij`, `terugslagvrij`, saldo 0, kanaalregel exact; een vloek op UA wordt
  geweigerd zonder afschrijving; Verbondskanon zonder vijand wacht; verbond verbreken → Vetpot + kanaalregel;
  kroketprompts bevatten geen kas-beheercommando's.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren.** **Step 4: Groen** (`npm test`, rooktest munt).
- [ ] **Step 5: Commit** "Kroketgod: verbondskas met doel en de vier verbondsbeloningen in het spel".

### Task 13: Dashboardpagina Kroketpunt

**Files:**
- Modify: `index.js` (`muntDashboard`, `/api/stats`), `dashboard.html`, `lib/muntdashboard.test.js`

**Interfaces:**
- Consumes: `munthistorie.reeksen`, `verbondskas`, `munt.json`.
- Produces: `/api/stats` → `munt` met erbij `reeksen` (Task 7), `kassen: [{ nummer, leden: [bijnaam], saldo, doel, prijs }]`,
  `overboekingen: [laatste 20 { tijd, van, naar, bedrag, telt, reden, txHash }]`, `faucetSleutel: bool`,
  `botEth`, `dagenGas` (botEth / gemiddeld gebruik laatste 7 dagen, null zonder gebruik). Witte lijst: geen
  zaadzin, sleutel, JWT of geheim.

- [ ] **Step 0: Lees de dataviz-skill** (Skill `dataviz`) vóór de eerste grafiekregel, en gebruik de bestaande hulpen
  in `dashboard.html` (`svg`, sparkline, `grafieken`, `card`, `kpis`, `panel`).
- [ ] **Step 1: Tests** in `lib/muntdashboard.test.js`: de witte lijst laat geen geheimveld door (ook niet als
  `munt.json` er per ongeluk een heeft); `dagenGas` bij 0 gebruik is null; overboekingen hoogstens 20, nieuwste eerst.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren**:
  - `SECS` krijgt `['munt','🪙','Kroketpunt','KROK','munt, overboekingen en kassen']`, `SKEL.munt` met de tegels, de zes
    grafieken uit de spec (omloop met maandagen gemarkeerd; transacties per dag gestapeld per soort; kassen als
    voortgangsbalk plus saldo per dag; spelstand naast keten per lid; test-ETH lijn plus faucet-staven; runs en gas),
    de tabel met Basescan-links (`https://sepolia.basescan.org/tx/<hash>`), en het bestaande KROK-paneel met de
    vinkjes `muntOverboeken` en `muntFaucet` (zelfopslaand, zoals `ZELF_OPSLAAN`).
  - Het KROK-paneel verdwijnt van zijn oude plek.
- [ ] **Step 4: Groen** (`npm test`) en visueel nakijken via de lokale preview-truc (dashboard zonder token) met een
  nep-`munthistorie.json` van 30 dagen: schermafdruk op 1440 en 390 breed.
- [ ] **Step 5: Commit** "Kroketgod: dashboardpagina Kroketpunt met tegels, grafieken en overboekingen".

### Task 14: De Tempel

**Files:**
- Modify: `app/ik-tab.js`, `app/sw.js`, `app/meldingen.js` (label pushsoort), `scripts/rooktest/munt.js`
- Test: rooktests `munt`, `app-pariteit`, `app-vangnet`, `app-stand`

**Interfaces:**
- Consumes: `stand.munt.overboeken`, `stand.munt.kas` (Task 12); commando's via de bestaande kanaal-route.
- Produces: kaarten "Overboeken" en "Verbondskas" onder de KROK-kaart, volgens de schetsen in de spec: kopieerknoppen
  (bestaande kopieerhulp), "vandaag nog x van 10", de vier beloningen met "Kies als doel" (stuurt
  `/kroketgod kas doel <sleutel>`), voortgangsbalk zonder inline style (breedteklassen in stappen van 5% in `app.css`),
  inleg en laatste regel; pushsoort "Kroketpunt" in het meldingenscherm; `VERSIE = 'tempel-schil-20'`.

- [ ] **Step 1: Rooktest `munt` aanpassen en uitbreiden**: de oude bewering "een ander lid ziet zijn gekoppelde adres
  nergens" wordt: **een bondgenoot ziet het adres op de Overboeken-kaart, een lid zonder verbond met hem nergens**
  (Review Focus 5); een lid zonder verbond krijgt geen Overboeken- en geen Verbondskas-kaart; een lid met botwallet
  krijgt de koppelmelding.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren** (CSP gelijk, `esc()` overal).
- [ ] **Step 4: Groen**: `node scripts/rooktest/munt.js`, `node scripts/rooktest/app-pariteit.js`,
  `node scripts/rooktest/app-vangnet.js`, `node scripts/rooktest/app-stand.js`, `npm test`. Visueel op 375×812 in de
  browser met een gerenderde stand (zoals bij KROK 1): beide kaarten, kopieerknop, doelknop.
- [ ] **Step 5: Commit** "De Tempel: kaarten Overboeken en Verbondskas, pushsoort Kroketpunt".

### Task 15: Overstap naar versie 2, handboek en deploy

**Files:**
- Modify: `scripts/munt-uitrol.js`, `lib/muntscripts.test.js`, `deploy.sh`, `lib/muntdeploy.test.js` (alleen als nodig), `docs/kroketpunt-eigenaar.md`

**Interfaces:**
- Produces: `node scripts/munt-uitrol.js --nieuwe-versie`: weigert zonder de vlag als `munt.json` al een contract
  heeft; slaat versie 2; zet op het oude contract alle houders op 0 (porties van 50); schrijft `vorigContract`,
  het nieuwe `contract`, `laatsteBlok` = blok van de uitrol, leegt `boekingen` en `verwerkt`; laat `leden` staan.
  Zelftest zoals bij versie 1, plus één `boek` van 0 regels.

- [ ] **Step 1: Tests** in `lib/muntscripts.test.js` met de EVM-keten: zonder vlag → weigert en verandert niets; met
  vlag → nieuw contract met `boek`, oud contract heeft `totalSupply` 0, `leden` en koppelingen gelijk, `vorigContract` gezet.
  `lib/muntdeploy.test.js` moet groen blijven: `deploy.sh` stuurt `scripts/munt-faucetsleutel.js` mee, en
  `lib/munt/evmketen.js` blijft net als `evmproef.js` thuis.
- [ ] **Step 2: Falen zien.** **Step 3: Implementeren**, en `docs/kroketpunt-eigenaar.md` aanvullen met de stappen uit
  de spec (akkoord versie 2, Secret API Key maken met de exacte portal-route, `ssh -t` + `docker exec -it kroketgod
  node scripts/munt-faucetsleutel.js`, op het dashboard KROK, Overboeken en Test-ETH aanzetten), en wat te doen als
  een transactie blijft hangen (kanttekening M8).
- [ ] **Step 4: Groen**: `npm test` en alle vier rooktests.
- [ ] **Step 5: Commit** "Kroketgod: overstap naar KROK versie 2 en het handboek voor overboeken en test-ETH".

## Afronding (na Task 15)

- [ ] Hele suite en rooktests nog één keer: `npm test` → exit 0; `node scripts/rooktest/munt.js`, `app-pariteit`,
  `app-vangnet`, `app-stand` → exit 0.
- [ ] Geheimenscan over de branch-diff vóór elke push: geen zaadzin (behalve de testzin), geen `CDP_API_KEY_SECRET=`
  met waarde, geen echte Slack-ID's of e-mailadressen.
- [ ] Deploy, push, versie 2 slaan en de eigenaarsstappen alleen met Jasper's akkoord, via de bekende deployprocedure
  met de 8000-regel.
