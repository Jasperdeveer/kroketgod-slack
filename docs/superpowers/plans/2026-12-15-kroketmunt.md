# Kroketpunt (KROK) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De kroketpunten verschijnen elke nacht als memecoin Kroketpunt (KROK) op het testnetwerk van Base, zichtbaar in De Tempel, in Slack en (met een gekoppelde eigen wallet) in MetaMask.

**Architecture:** Een eigen minimaal ERC-20-contract (eigenaar = bot) met `zetSaldi` en een on-chain houderslijst. Pure logica (taal, adressen, plan van wijzigingen, teksten) in `lib/munt.js`; netwerk via ethers in `lib/muntketen.js`; de nachtrun in `lib/muntsync.js` met een ingespoten keten, getest tegen een nagebootste EVM. `index.js` koppelt het aan commando, stand, dashboard en cron; `scores.json` blijft de bron.

**Tech Stack:** Node (CommonJS, node:test), ethers 6.17.0 (runtime), solc 0.9.0 + @ethereumjs/vm 10.1.3 (alleen dev/tests), Solidity, vanilla JS-PWA.

**Spec:** `docs/superpowers/specs/2026-12-15-kroketmunt-design.md`

## Global Constraints

- Netwerk: Base Sepolia, netwerknummer `84532`, RPC `https://sepolia.base.org` (te overschrijven met env `MUNT_RPC`), verkenner `https://sepolia.basescan.org`, valuta `ETH`.
- Munt: naam `Kroketpunt`, symbool `KROK`, `0` decimalen; 1 KROK = 1 kroketpunt.
- `scores.json` blijft de enige bron. Geen enkele aanroep van `pasScoreAan`/`verplaatsPunten` verandert.
- De keten toont nooit namen en nooit losse betalingen: alleen naamloze adressen, bijgewerkt in de nachtrun (05:10 Amsterdam, cron `'10 5 * * *'`) of via de dashboardknop.
- Wie een wallet krijgt: precies `ledenScores()` (scores van wie in `loadMembers()` staat). Een nummer per lid wordt nooit hergebruikt.
- Geheim: de zaadzin staat alleen als `MUNT_ZAADZIN` in de `.env` op de server; nooit in git, logs, foutmeldingen, tests (behalve de openbare testzin `test test test test test test test test test test test junk`), stand, dashboard of berichten.
- Taal (spec §Taal): "1 kroketpunt", "0 kroketpunten", "2 kroketpunten" via één functie `kroketpuntenTekst(n)`; leden worden aangesproken met "u/uw", nooit "je/jouw"; "KROK" heeft geen meervoud. Alle ledenteksten in `lib/munt.js`.
- De Tempel: CSP ongewijzigd (`default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`); geen `style=`, geen inline script, alles via `esc()`/DOM; bij een gewijzigd schilbestand VERSIE in `app/sw.js` omhoog (`tempel-schil-19`).
- Nieuw lidcommando gaat door de buitenstaanderspoort (index.js `isBuitenstaander`, r.~6826) en krijgt een scherm in `app/acties.js` (eis van `app-vangnet`).
- Munt staat standaard uit (`muntAan: false` in `lib/instellingen.js`).
- Repo is publiek: geen tokens, echte namen, Slack-ID's of e-mails. Testleden UA..UF; eigenaar via `OPPERKROKET_ID`.
- Commits: "Kroketgod: …" of "De Tempel: …", lege regel, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; committen per pad.

## Review Focus

1. **Lekken van de zaadzin**: een foutmelding van ethers, een log van de nachtrun, het dashboard of de stand bevat nooit `MUNT_ZAADZIN` of een privésleutel. Tests zoeken de testzin in elke uitvoer.
2. **Koppelen met rare invoer**: hoofd/kleine letters, fout controlecijfer, `0x` zonder 40 tekens, spaties eromheen, het adres van een ander lid, een botwallet, het contract, het nuladres, twee keer hetzelfde adres, ontkoppelen zonder koppeling. Elk geval een duidelijke u-zin, nooit een crash.
3. **Halve nachtrun**: portie 1 lukt, portie 2 faalt; een transactie staat nog open; de bot is geen eigenaar; het netwerk is plat. Verwacht: spel onaangetast, `laatsteSync` alleen na volledige bevestiging, volgende run herstelt.
4. **Overboeking buiten het spel**: een gekoppelde wallet stuurt KROK naar een vreemd adres; de volgende run zet de afzender terug op zijn ranglijststand en het vreemde adres op 0 (via de on-chain houderslijst).
5. **Taal**: 0/1/2/groot getal, u/uw in elke nieuwe zin, ook in foutzinnen en op het dashboard.

---

### Task 1: Het contract, compileren en contracttests

**Files:**
- Create: `contracts/Kroketpunt.sol`, `scripts/munt-compileer.js`, `lib/munt/Kroketpunt.json` (gegenereerd), `lib/muntcontract.test.js`
- Modify: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: artefact `lib/munt/Kroketpunt.json` = `{ naam: 'Kroketpunt', solc: string, evmVersion: 'cancun', abi: [...], bytecode: '0x…' }`.
- Contract: `name()`, `symbol()`, `decimals()`, `totalSupply()`, `balanceOf(address)`, `allowance(address,address)`, `eigenaar()`, `alleHouders() returns (address[])`, `zetSaldi(address[] wie, uint256[] saldo)` (alleen eigenaar), `transfer`, `approve`, `transferFrom`; events `Transfer`, `Approval`. Elk adres dat ooit iets ontvangt, komt één keer in de houderslijst.

- [ ] **Step 1: Afhankelijkheden**
Run: `npm install --save-exact ethers@6.17.0` en `npm install --save-dev --save-exact solc@0.9.0 @ethereumjs/vm@10.1.3 @ethereumjs/util` (util op de versie die bij vm 10.1.3 hoort).
Expected: `package.json` heeft `ethers` onder dependencies en de drie onder devDependencies.

- [ ] **Step 2: Schrijf de falende contracttest** `lib/muntcontract.test.js`
Compileert `contracts/Kroketpunt.sol` met solc (evmVersion `cancun`, optimizer aan, 200 runs) en rolt het uit in een `createVM()` via `vm.evm.runCall` (patroon uit de verkenning: `createAddressFromString`, `hexToBytes`, ethers `Interface` voor coderen). Tests:
  - `'artefact is gelijk aan de broncode'`: abi en bytecode uit de compilatie === `lib/munt/Kroketpunt.json`.
  - `'naam, symbool, decimalen en eigenaar'`: `Kroketpunt`, `KROK`, `0n`, de uitrollende afzender.
  - `'zetSaldi maakt bij en verbrandt, met Transfer-events'`: [a,b]→[5,1] geeft saldi 5/1, totaal 6, 2 events van het nuladres; daarna [2,0] geeft 2/0, totaal 2, events naar het nuladres.
  - `'alleen de eigenaar zet saldi'` en `'ongelijke lijsten worden geweigerd'`: revert.
  - `'houderslijst: elk ontvangend adres één keer'`: na twee keer zetten en een `transfer` naar c is `alleHouders()` `[a,b,c]`.
  - `'transfer werkt en zetSaldi zet het terug'`: a stuurt 1 naar c; `zetSaldi([a,c],[2,0])` herstelt 2/0.

- [ ] **Step 3: Run test to verify it fails**
Run: `node --test lib/muntcontract.test.js`
Expected: FAIL (bron of artefact ontbreekt).

- [ ] **Step 4: Schrijf `contracts/Kroketpunt.sol`** (pragma `>=0.8.20 <0.10.0`, revert-teksten in het Nederlands) en `scripts/munt-compileer.js` (zelfde instellingen als de test, schrijft het artefact met 2 spaties inspringing). Run `node scripts/munt-compileer.js`.

- [ ] **Step 5: Run test to verify it passes**
Run: `node --test lib/muntcontract.test.js`
Expected: PASS, geen solc-waarschuwingen.

- [ ] **Step 6: Commit** (`package.json`, `package-lock.json`, `contracts/`, `scripts/munt-compileer.js`, `lib/munt/`, `lib/muntcontract.test.js`)

### Task 2: Pure logica en taal in `lib/munt.js`

**Files:**
- Create: `lib/munt.js`, `lib/munt.test.js`

**Interfaces:**
- Consumes: ethers `getAddress` (controlecijfers).
- Produces:
  - `NETWERK = { naam: 'Base Sepolia', id: 84532, rpc: 'https://sepolia.base.org', verkenner: 'https://sepolia.basescan.org', valuta: 'ETH' }`, `MUNT = { naam: 'Kroketpunt', symbool: 'KROK', decimalen: 0 }`, `PORTIE = 50`.
  - `LEGE_STAAT = { contract: null, eigenaar: null, volgendNummer: 0, leden: {}, laatsteSync: null, laatsteRun: null }` (vorm van `munt.json`; `leden[userId] = { nummer, eigen: string|null }`; `laatsteSync = { tijd: ISO, txs: string[], perLid: { [userId]: number }, gas: string }` alleen na een volledig bevestigde run; `laatsteRun = { tijd: ISO, status, reden: string|null }` na elke run, voor het dashboard).
  - `kroketpuntenTekst(n: number): string`
  - `normaliseerAdres(tekst: string): string|null` (checksum-vorm; spaties weg; alleen kleine letters is goed; gemengd met fout controlecijfer → null)
  - `wijsNummersToe(staat, ledenIds: string[]): staat` (nieuw object; bestaande nummers blijven; nieuwe krijgen `volgendNummer++`)
  - `doelAdres(staat, userId, ledenAdres: (nummer) => string): string` (eigen adres, anders botwallet)
  - `toetsKoppeling(staat, userId, tekst, { botAdres, contractAdres, ledenAdres }): { adres } | { fout: 'ongeldig'|'nuladres'|'contract'|'bot'|'botwallet'|'bezet'|'zelfde' }`
  - `maakPlan({ staat, ledenScores, ledenAdres, houders: string[], ketenSaldi: { [adres]: number } }): Array<{ adres, saldo }>` (doel per lid = score ≥ 0, afgerond naar beneden; elke houder die geen doeladres is → 0; alleen adressen waar keten ≠ doel)
  - `porties(lijst, grootte = PORTIE): Array<Array>`
  - `muntVoorLid(staat, userId, { aan: boolean, scoreNu: number, ledenAdres }): object` voor de stand: `{ status: 'uit'|'geen-contract'|'actief', titel: 'Kroketpunt (KROK)', regels: string[], adres, eigen: boolean, verkennerUrl, gegevens: Array<{ label, waarde }>, tip: string|null }` (gegevens en tip alleen bij `eigen`)
  - `walletTekst(info)` (Slack-mrkdwn uit hetzelfde object), `koppelTekst(uitkomst)`, `ontkoppelTekst(uitkomst)`

- [ ] **Step 1: Schrijf de falende tests** `lib/munt.test.js`:
  - `'kroketpuntenTekst: enkelvoud en meervoud'`: 0 → `0 kroketpunten`, 1 → `1 kroketpunt`, 2 → `2 kroketpunten`, 1250 → `1250 kroketpunten`.
  - `'normaliseerAdres'`: kleine letters → checksum-vorm; met spaties eromheen → idem; fout controlecijfer, `0x123`, `hallo`, `''`, `null` → null.
  - `'wijsNummersToe hergebruikt nooit een nummer'`: UA,UB → 0,1; UA weg en UC erbij → UC 2, UA houdt 0 in `leden`.
  - `'toetsKoppeling'`: één assert per fout uit de lijst, plus een geldig adres → `{ adres }` in checksum-vorm; hetzelfde adres als zijn huidige eigen → `zelfde`.
  - `'maakPlan'`: lid met eigen adres krijgt zijn score daar en zijn botwallet 0; een vreemde houder → 0; ongewijzigde adressen ontbreken; negatieve of kommagetal-score → 0 of naar beneden.
  - `'porties'`: 120 → 50/50/20.
  - `'muntVoorLid'`: uit → status `uit`; geen contract → `geen-contract`; actief met `laatsteSync.perLid.UA = 1` → een regel met `1 kroketpunt`; eigen wallet → `gegevens` met precies netwerknaam, RPC, netwerknummer, valuta, verkenner, contractadres, symbool, decimalen, en een tip.
  - `'taal: u/uw, nooit je/jouw'`: verzamel alle teksten uit `muntVoorLid`/`walletTekst`/`koppelTekst`/`ontkoppelTekst` voor alle statussen en fouten; geen woord `je`, `jouw`, `jij`; geen `KROKs`; elke `/\d+ kroketpunt(en)?/` klopt met het getal.

- [ ] **Step 2: Run** `node --test lib/munt.test.js` → Expected: FAIL (module ontbreekt).
- [ ] **Step 3: Implementeer `lib/munt.js`** (geen netwerk, geen fs). Teksten in de toon van de Kroket God, kort, met u/uw; voorbeeldtoon: `Uw kroketpunten staan nu ook op de blockchain: 5 kroketpunten (stand van vannacht 05:10).`
- [ ] **Step 4: Run** `node --test lib/munt.test.js` → Expected: PASS.
- [ ] **Step 5: Commit** (`lib/munt.js`, `lib/munt.test.js`)

### Task 3: Keten en nachtrun

**Files:**
- Create: `lib/muntketen.js`, `lib/muntsync.js`, `lib/muntsync.test.js`

**Interfaces:**
- Consumes: Task 1-artefact, Task 2 (`maakPlan`, `porties`, `wijsNummersToe`).
- Produces:
  - `lib/muntketen.js`: `adresDeriveerder(zaadzin): (nummer) => adres` (wortel één keer via `HDNodeWallet.fromPhrase(zin, '', 'm')`, botwallet `m/44'/60'/0'/0/0`, leden `m/44'/60'/1'/0/<nummer>`; cache); `maakKeten({ zaadzin, rpc, contractAdres }): { botAdres, eigenaar(), houders(), saldi(adressen), heeftOpenstaand(), zetSaldi(adressen, saldi) → Promise<{ hash }>, gasSaldo() → Promise<string> }` (JsonRpcProvider met `staticNetwork`, netwerk 84532; `zetSaldi` wacht op 1 bevestiging en gooit bij revert). Fouten worden doorgegeven zonder zaadzin of sleutel in de tekst.
  - `lib/muntsync.js`: `synchroniseer({ keten, staat, ledenScores, ledenAdres, nu = Date.now() }): Promise<{ status: 'klaar'|'overgeslagen'|'fout', reden?: string, staat, txs: string[], wijzigingen: number }>`. Volgorde: eigenaar ≠ botAdres → `fout`/`geen-eigenaar`; openstaand → `overgeslagen`/`openstaand`; nummers toewijzen; houders + doeladressen lezen; plan; porties één voor één; faalt een portie → `fout` met `staat` zonder nieuwe `laatsteSync`; alles bevestigd → `laatsteSync = { tijd, txs, perLid, gas }`. Niets te doen → `klaar` met 0 wijzigingen en wel een nieuwe `laatsteSync`. Elke uitkomst zet `laatsteRun`.

- [ ] **Step 1: Schrijf de falende tests** `lib/muntsync.test.js`:
  - Een testketen-adapter in het testbestand die hetzelfde interface als `maakKeten` biedt, bovenop de nagebootste EVM uit Task 1 (uitrollen met de testzin-botwallet als afzender).
  - `'eerste run zet elk lid op zijn score'`, `'tweede run zonder verandering stuurt niets'`, `'koppelen verplaatst het saldo naar het eigen adres en zet de botwallet op 0'`, `'overboeking naar een vreemd adres wordt teruggezet'` (Review Focus 4), `'120 leden gaan in drie porties'`.
  - Met een nepketen: `'portie 2 faalt: geen nieuwe laatsteSync, volgende run herstelt'`, `'openstaande transactie: overgeslagen'`, `'bot is geen eigenaar: fout geen-eigenaar'`.
  - `'geen zaadzin in uitvoer'`: een nepketen gooit een fout met daarin een privésleutel-achtige tekst; de uitkomst en alles wat gelogd wordt (console onderschept) bevat noch de testzin noch die sleutel.
  - `'adresDeriveerder is vast'`: de testzin geeft voor nummer 0 en 1 steeds dezelfde, verschillende adressen, en de botwallet is geen ledenadres.
- [ ] **Step 2: Run** `node --test lib/muntsync.test.js` → FAIL.
- [ ] **Step 3: Implementeer** `lib/muntketen.js` en `lib/muntsync.js`.
- [ ] **Step 4: Run** `node --test lib/muntsync.test.js lib/munt.test.js lib/muntcontract.test.js` → PASS.
- [ ] **Step 5: Commit**

### Task 4: De bot: commando, stand, cron, dashboard-API, back-up

**Files:**
- Modify: `index.js`, `lib/instellingen.js`, `lib/appstand.js`, `lib/appstand.test.js`, `lib/commandoregister.js` (+ zijn test als die het register telt)
- Create: `scripts/rooktest/munt.js`

**Interfaces:**
- Consumes: Tasks 2-3.
- Produces in `index.js`: `muntStaat()`/`muntBewaar(s)` (`munt.json`, `LEGE_STAAT` als terugval); `muntKeten()` (null zonder `MUNT_ZAADZIN` of contract); `ledenAdres` uit `adresDeriveerder(process.env.MUNT_ZAADZIN)` (zonder zaadzin: null en status `geen-contract`); `muntSyncNu(bron: 'nacht'|'dashboard'): Promise<string>` (u-zin met uitkomst; logt zonder geheimen); `voerWalletUit({ command, respond })`; stand-veld `munt` via `muntVoorLid`.

- [ ] **Step 1: Schrijf de falende tests**
  - `lib/appstand.test.js`: `TOEGESTAAN` bevat `munt`; `bouwStand` geeft voor UA alleen zijn eigen `munt` door (veld voor veld: status, titel, regels, adres, eigen, verkennerUrl, gegevens, tip) en laat onbekende velden weg.
  - `scripts/rooktest/munt.js` (harnas, env `MUNT_RPC=http://127.0.0.1:9`, `MUNT_ZAADZIN` = testzin, `munt.json` met een nepcontract, `muntAan` aan): buitenstaander krijgt de gewone weigering; UA `wallet` → antwoord met `0 kroketpunten` of "nog niet bijgewerkt" en zijn botadres; `wallet koppel <kleine letters>` → bewaard in checksum-vorm met u-zin; UB koppelt hetzelfde adres → `bezet`-zin; `wallet koppel hallo` → `ongeldig`-zin; `wallet ontkoppel` → terug; hetzelfde via `POST /app/api/kanaal/commando`; dashboardactie `muntSync` → een u-zin over een mislukte run, `laatsteSync` onveranderd, scores onveranderd; `/kroketgod help` en kroketprompts noemen `wallet`; nergens de testzin in uitvoer of logs.
- [ ] **Step 2: Run** `node --test lib/appstand.test.js` en `node scripts/rooktest/munt.js` → FAIL.
- [ ] **Step 3: Implementeer**:
  - `lib/instellingen.js`: `muntAan: false` met commentaar.
  - `lib/commandoregister.js`: nieuwe categorie `{ categorie: '🪙 Kroketpunt (KROK)' }` met `wallet`, `wallet koppel [adres]`, `wallet ontkoppel` (uitleg met u/uw).
  - `index.js`: `registreerFeature({ naam: 'munt', state: ['munt.json'], help: [{ gebruik: '/kroketgod wallet', verwacht: … }] })`; `isWallet = /^wallet(?:\s|$)/i.test(command.text)` naast `isFluister` (r.~6856), injectietoets overslaan zoals bij fluister, tak direct na de fluistertak (r.~7098) op de ruwe tekst; `wallet` bij `PASSIEVE_COMMANDO_S`; `CRON_LABELS['10 5 * * *'] = { label: 'Kroketpunt (KROK) op de blockchain' }` en `planCron('10 5 * * *', …)` die alleen draait met `instelling('muntAan')` en een keten; `case 'muntSync':` in `voerDashboardActie`; `munt: muntDashboard()` in `bouwDashboardData` (contract, botadres, gas uit `laatsteSync`, laatste sync, `laatsteRun` met reden, aantal gekoppelde wallets; geen netwerkverzoek); `munt: muntVoorLid(...)` in de `bouwStand`-aanroep.
  - `lib/appstand.js`: `'munt'` in `TOEGESTAAN` en een eigen witte-lijstsleutel.
- [ ] **Step 4: Run** `node --test lib/appstand.test.js lib/commandoregister.test.js` en `node scripts/rooktest/munt.js` → PASS; daarna `npm test` → alles groen.
- [ ] **Step 5: Commit**

### Task 5: De Tempel: kaart op Ik en het walletscherm

**Files:**
- Modify: `app/ik-tab.js`, `app/acties.js`, `app/app.css`, `app/sw.js`, `lib/appiktab.test.js`, `lib/appacties.test.js`

**Interfaces:**
- Consumes: `stand.munt` uit Task 4.
- Produces: `muntHtml(stand)` in `app/ik-tab.js` (na `titelsHtml`); actie `{ id: 'wallet', tab: 'ik', sleutels: ['cmd:wallet'], … }` in `app/acties.js` met een keuzeveld (bekijken / eigen wallet koppelen / terug naar de botwallet) en een optioneel tekstveld `adres` (max 42, hint "begint met 0x"); `naar` gooit bij koppelen zonder `/^0x[0-9a-fA-F]{40}$/` en geeft anders `{ commando: 'wallet' | 'wallet koppel <adres>' | 'wallet ontkoppel' }`.

- [ ] **Step 1: Schrijf de falende tests**:
  - `lib/appiktab.test.js`: `'muntHtml: uit en geen contract'` (één zin, geen knoppen); `'muntHtml: actief met botwallet'` (titel `Kroketpunt (KROK)`, regel met kroketpunten, volledig adres, link naar de verkenner met `target="_blank" rel="noopener noreferrer"`, kopieerknop `data-munt-kopieer`); `'muntHtml: eigen wallet'` (de acht gegevens elk met kopieerknop, plus de tip); `'muntHtml ontsnapt alles'` (een adres met `<script>` komt ontsnapt terug); geen `style=`.
  - `lib/appacties.test.js`: `wallet`-actie geeft de drie commando's; koppelen met `hallo` gooit.
- [ ] **Step 2: Run** `node --test lib/appiktab.test.js lib/appacties.test.js` → FAIL.
- [ ] **Step 3: Implementeer**: kaart en gedelegeerde klik op `[data-munt-kopieer]` (patroon `navigator.clipboard.writeText` + toast "Gekopieerd." uit `app/app.js:928`); link via `linkHtml` uit `app/opmaak.js`; CSS-klassen `.munt-*` in `app/app.css`; `VERSIE = 'tempel-schil-19'`.
- [ ] **Step 4: Run** de twee tests → PASS; `node scripts/rooktest/app-vangnet.js`, `app-pariteit.js`, `app-stand.js` → exit 0.
- [ ] **Step 5: Commit**

### Task 6: Dashboardkaart

**Files:**
- Modify: `dashboard.html` (+ de dashboardtest die `ZELF_OPSLAAN` of panelen controleert, als die bestaat)

- [ ] **Step 1: Schrijf de falende test** (bronstest zoals bij andere dashboardkaarten): `ZELF_OPSLAAN` bevat `i_muntAan: 'muntAan'`; er is een paneel `Kroketpunt (KROK)` met `chk('i_muntAan', …)` en een knop `data-actie="muntSync"`; de kaart toont contract (link), botadres, gas, laatste sync en aantal gekoppelde wallets uit `d.munt`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implementeer.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**

### Task 7: Eigenaarsscripts en handleiding

**Files:**
- Create: `scripts/munt-sleutel.js`, `scripts/munt-uitrol.js`, `lib/muntscripts.test.js`, `docs/kroketpunt-eigenaar.md`

**Interfaces:**
- `scripts/munt-sleutel.js [pad-naar-.env]` (standaard de `.env` naast `index.js`): weigert als `MUNT_ZAADZIN` er al staat; voegt één regel toe zonder de zin te tonen; behoudt de bestandsrechten; drukt alleen het botadres af. Pure helper `voegZaadzinToe(envTekst, zin): string` geëxporteerd (`require.main`-wacht).
- `scripts/munt-uitrol.js`: leest `MUNT_ZAADZIN` via dotenv; weigert zonder gas of als `munt.json` al een contract heeft (behalve met `--opnieuw`); rolt het artefact uit; zelftest `zetSaldi([bot],[1])` → saldo 1 → `zetSaldi([bot],[0])` → 0; schrijft `contract` en `eigenaar` in `munt.json` (bestaande koppelingen blijven); drukt contractadres en verkennerlink af.

- [ ] **Step 1: Falende tests** `lib/muntscripts.test.js`: `voegZaadzinToe` voegt precies één regel toe, laat de rest staan, weigert als de sleutel er al is; beide scripts bevatten geen `console.log` van de zin (bronstest) en gebruiken `require.main`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implementeer** + `docs/kroketpunt-eigenaar.md`: de vier eigenaarsstappen uit de spec (met de exacte `docker exec kroketgod node scripts/…`-regels en een herstart na stap 1), en voor leden: MetaMask op de iPhone → nieuwe wallet → adres kopiëren → De Tempel → netwerk toevoegen met de gegevens → munt importeren via het contractadres.
- [ ] **Step 4: Run** → PASS; `npm test` → alles groen.
- [ ] **Step 5: Commit**

## Afronding

- `npm test` volledig groen; rooktests `munt`, `app-pariteit`, `app-vangnet`, `app-stand`, `stand-app`, `stand-app-breed`, `fluister`, `spiegel-keten` exit 0.
- Simulator: kaart op Ik (uit, en met een nep-`laatsteSync`), het walletscherm koppelen/ontkoppelen, kopiëren.
- Taalronde: alle ledenteksten uit `lib/munt.js` in één lijst naast elkaar gelegd en nagelezen op spelling, enkelvoud/meervoud en u/uw.
- Geheimenscan van de hele diff (incl. de testzin alleen in tests).
- Daarna pas, met Jaspers toestemming per stap: push, livegang, zaadzin, kraan, uitrol, aanzetten.
