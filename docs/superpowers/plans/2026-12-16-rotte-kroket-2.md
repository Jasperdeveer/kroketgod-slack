# De Rotte Kroket 2: bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De Rotte Kroket krijgt hints met namen en eigen snippers, een stemming met inzet waarbij een meerderheid nodig is, en een keuken waaruit de verrader organiseert en saboteert.

**Architecture:** Alle regels puur in `lib/rottehints.js` (nieuw), `lib/rottekeuken.js` (nieuw) en `lib/rottekroket.js`, met klok en `rng` als argument. `index.js` koppelt: één state-bestand `rottekroket.json`, één klok (`rotteKroketTik` met `dueStappen`), één venster dat voor ieder lid achter dezelfde knop zit.

**Tech Stack:** Node 20 (CommonJS), `@slack/bolt` 4, `node-cron` 4, `node:test`. Geen nieuwe dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-rotte-kroket-2-design.md`. Lees die eerst; hij gaat voor op dit plan.

## Global Constraints

- Rol, kring, snippers, deals, handlanger, vervalste hint en organisator staan tot de onthulling alleen in `rottekroket.json`. Nooit in kanaal, `logGebeurtenis` (userId `null`), `logAudit`, console, dashboard, push, app-stand of LLM-prompt. Ook geen id of bijnaam van wie klikt.
- De Home (`rotteKroketHomeBlocks`) is voor elk lid byte-gelijk. Alles wat van een rol afhangt, staat in het venster achter `rk_snipper_open`.
- Geen ephemeral, push of postvakbericht dat maar één lid krijgt vanwege zijn rol.
- Lezen, toetsen en bewaren zonder `await` ertussen. Eerst vastleggen, dan boeken, dan posten. Punten hoogstens één keer.
- Een actie ververst alle Homes (`rkVerversHomes`) of geen enkele.
- Geen `setTimeout` voor spelmomenten: alles volgt uit klok plus state.
- Tijden in Europe/Amsterdam via `amsDelen` en `amsMoment`.
- Teksten zijn sjablonen in de stem van de Kroket God (plechtig, "u", geen Engels). De enige LLM-aanroep blijft de slotzin bij de onthulling.
- Getallen: minimaal 5 verdachten, 3 in de pool, kring 3, 6 bederf, 2 acties per dag, tot donderdag 14:00; waarde 3/2/1; inzet 1; nodig `floor((n - 1) / 2) + 1`; ontmaskerd -5; ontsnapt 5 plus inzetten; doel 5; handlanger -3; evenement +2 / -3, 30 minuten, minimaal 3 deelnemers.
- De repo is publiek: geen echte namen, Slack-ids of tokens.
- Na elke taak `npm test` groen. Commits in het Nederlands, eindigend met `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Alleen gewone `git`-opdrachten in deze worktree, nooit `git stash`.

## Beslissingen in dit plan (bovenop de spec)

- **Altijd één aangebrande snipper.** Bij vijf verdachten ontstaat die vanzelf. Bij zes of meer wordt er één geloot onder de gewone leden. Anders kan iedereen die de code leest, weten dat "aangebrand" een leugen is.
- **Het vervalste doelwit en de donderdaghint.** Is de geplande donderdagnaam woensdag al vrijgesproken door een vervalsing, dan spreekt donderdag de geplande woensdagnaam vrij.
- **Dezelfde stem nog eens** kost niets en verandert niets, ook niet de waarde.
- **`omgekeerd uur` duurt 60 minuten**, zoals bij de regisseur. Casino dicht en dubbele prijzen duren 120 minuten.
- **De rooktest krijgt een vaste klok** (`klok: '2026-12-07T10:00:00+01:00'`). Nu valt hij om: de opstart-tik leest de echte datum en onthult de testronde.

## State

```js
// rottekroket.json: { telling, overgeslagen, hintgeheugen: [sleutel, hoogstens 12], ronde, geschiedenis }
ronde = {
  maandag, getrokkenTs, handmatig, verrader, doel, verdachten: [id],
  kring: [id, id, id],                         // ontbreekt = een ronde volgens de oude regels
  hints: { 3: id, 4: id|null },                // geplande vrijspraak per weekdag
  snippers: { [id]: { soort: 'niet', over: id } | { soort: 'aangebrand' } | { soort: 'leeg' } },
  aanwijzingen: [{ dag: 3|4, vrij: id|null, tekst, vervalst: bool }],
  geopend: [id], herinnerd: [id],
  stembord: null | { kanaal, ts },
  stemmen: { [kiezer]: { op: id, waarde: 3|2|1, inzet: 0|1, ts } }, // de geldende stem
  inzetten: { [kiezer]: totaal },               // alles wat hij inzette, ook van gewisselde stemmen
  tussenstanden: [weekdag],
  sabotages: [{ soort, door: 'verrader'|'handlanger', kosten, ts, meldTs, gemeld, vervallen?, tekst?, keuze? }],
  ranzigVet: bool, geleKaarten: [id],
  deals: [{ aan: id, ts, status: 'open'|'ja'|'nee'|'ingetrokken' }], handlanger: id|null, handlangerUit: bool,
  vervalsing: null | { dag: 3|4, vrij: id },
  evenement: null | { vorm, startTs, gepost: bool, ts, tot, deelnemers: [id], afgerond: bool, rot: id|null },
  momentopname, uitgesloten, onthuld, afgeblazen, onthullingTekst, onthullingGepost,
}
```

## Review Focus

- Een dubbelklik op stemmen, doe mee of een keukenknop: één inzet, één deelname, één actie.
- Een lid dat midden in de ronde verbannen wordt of vertrekt: het spel loopt door, zijn naam wordt "een vergeten lid", `nodig` blijft gelijk.
- De bot ligt plat over het evenement, een hint of de tussenstand heen: wat nog zin heeft, wordt ingehaald, en een tussenstand van gisteren niet.
- Een lid met 0 punten stemt gratis en wisselt later met 1 punt: de pot klopt tot op de punt.
- Een `rottekroket.json` van vóór deze versie (geen `kring`, geen `hintgeheugen`) laat niets omvallen.

---

### Task 1: kring, snippers en alibi's

**Files:**
- Create: `lib/rottehints.js`, `lib/rottehints.test.js`

**Interfaces:**
- Produces:
  - `maakHintplan({ verrader, verdachten, rng }) -> { kring, hints, snippers }` (vormen zoals onder State)
  - `hintVoor(ronde, weekdag) -> { vrij: id|null, vervalst: bool }`
  - `vrijgesproken(ronde) -> [id]` en `nogVerdacht(ronde) -> [id]` (volgorde van `verdachten`)
  - `kiesAlibi({ feiten, geheugen, rng }) -> { sleutel, zin }`; `feiten` is `{ [feit]: boolean }` van één lid, `zin` bevat nog `{naam}`
  - `onthoud(geheugen, sleutel) -> [sleutel]` (hoogstens `GEHEUGEN = 12`, nieuwste achteraan)
  - `HINTZINNEN`, `ALIBI_TELLERS = { visioen: 'visioen', roofGepleegd: 'roof_poging', geboden: 'veiling_bod', gegund: 'gunst' }`

- [ ] **Step 1: Schrijf de tests**

```js
const rij = (n) => Array.from({ length: n }, (_, i) => `U${i}`);
// een eenvoudige vaste rng: mulberry32(seed) in het testbestand

test('kring: de verrader plus twee anderen; geen hint of snipper noemt ze, 1000 rondes met 5 t/m 12 verdachten', () => {
  for (let s = 0; s < 1000; s++) {
    const verdachten = rij(5 + (s % 8)); const rng = mulberry32(s); const verrader = verdachten[s % verdachten.length];
    const p = maakHintplan({ verrader, verdachten, rng });
    assert.equal(p.kring.length, 3); assert.ok(p.kring.includes(verrader)); assert.equal(new Set(p.kring).size, 3);
    const genoemd = [p.hints[3], p.hints[4], ...Object.values(p.snippers).map((x) => x.over)].filter(Boolean);
    assert.ok(genoemd.every((id) => !p.kring.includes(id)));
    assert.deepEqual(Object.keys(p.snippers).sort(), [...verdachten].sort());
    assert.equal(p.snippers[verrader].soort, 'leeg');
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'leeg').length, 1);
    for (const [id, x] of Object.entries(p.snippers)) if (x.soort === 'niet') { assert.notEqual(x.over, id); assert.notEqual(x.over, p.hints[3]); }
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'aangebrand').length, 1);
    assert.notEqual(p.hints[3], p.hints[4]); assert.ok(p.hints[4]);
    assert.ok(Object.values(p.snippers).some((x) => x.over === p.hints[4])); // donderdag bevestigt een snipper
  }
});
test('snippers: zo gelijk mogelijk verdeeld (verschil hoogstens 2 tussen de meest en minst genoemde)', …);
test('hintVoor: volgens plan, vervalst, en de donderdag na een vervalsing die de donderdagnaam al vrijsprak', () => {
  const ronde = { verdachten: rij(6), hints: { 3: 'U3', 4: 'U4' }, aanwijzingen: [], vervalsing: null };
  assert.deepEqual(hintVoor(ronde, 3), { vrij: 'U3', vervalst: false });
  assert.deepEqual(hintVoor({ ...ronde, vervalsing: { dag: 3, vrij: 'U0' } }, 3), { vrij: 'U0', vervalst: true });
  const na = { ...ronde, vervalsing: { dag: 3, vrij: 'U4' }, aanwijzingen: [{ dag: 3, vrij: 'U4', vervalst: true }] };
  assert.deepEqual(hintVoor(na, 4), { vrij: 'U3', vervalst: false });
});
test('nogVerdacht: nooit korter dan drie, ook niet met elke mogelijke vervalsing', …); // 5 t/m 12 verdachten, elk doelwit, elke dag
test('kiesAlibi: alleen zinnen die bij het feit passen, slaat het geheugen over, liefst een daad die wel gebeurde', () => {
  const feiten = { geofferd: true, duelGewonnen: false };
  const { sleutel } = kiesAlibi({ feiten, geheugen: [], rng: () => 0 });
  assert.match(sleutel, /^geofferd:waar:\d$/);
  const vol = [0, 1, 2].map((i) => `geofferd:waar:${i}`);
  assert.match(kiesAlibi({ feiten, geheugen: vol, rng: () => 0 }).sleutel, /^duelGewonnen:onwaar:\d$/);
  // alles al gebruikt: dan toch een zin, nooit null
});
test('HINTZINNEN: per feit en vorm minstens drie zinnen, elke zin noemt {naam}, geen zin noemt de verrader, geen dubbele', …);
```

- [ ] **Step 2:** `node --test lib/rottehints.test.js` → FAIL (module ontbreekt).
- [ ] **Step 3: Implementeer.** Buitenstaanders = verdachten buiten de kring, geschud met `rng`. `hints[3]` is de eerste, `hints[4]` een die daarna op minstens één snipper staat. Verdeel de snippers over de overige buitenstaanders: steeds de minst genoemde die niet het lid zelf is. Is er bij zes of meer nog niemand aangebrand, loot dan één gewoon lid, maar nooit het enige dat `hints[4]` noemt. `kiesAlibi`: eerst de ware feiten, dan pas de onware; binnen die groep loten uit alle zinnen die niet in `geheugen` staan.

De zinnen, letterlijk (`[onwaar, waar]` per feit):

```js
const HINTZINNEN = {
  duelGewonnen: [[
    '{naam} won sinds de trekking geen enkel duel. De frituur ziet een slachtoffer, geen complot.',
    '{naam} heeft sinds de trekking geen duel op zijn naam. Zo weinig dreiging ziet het vet zelden.',
    'Van {naam} is sinds de trekking geen duelzege bekend. Het vet haalde er zijn schouders over op.',
  ], [
    '{naam} won sinds de trekking een duel, in het volle licht. Wie zo opvalt, sluipt niet.',
    '{naam} sloeg sinds de trekking een medelid in het stof. Luidruchtig, plomp en volkomen eerlijk.',
    'Sinds de trekking won {naam} een duel. Het vet rook zweet, maar geen bederf.',
  ]],
  weekvijandAangevallen: [[
    '{naam} liet de weekvijand sinds de trekking met rust. Lui is het wel, rot is het niet.',
    '{naam} hief sinds de trekking geen wapen tegen de weekvijand. Het vet noteert lafheid en spreekt vrij.',
    'De weekvijand heeft {naam} sinds de trekking niet gezien. De frituur wel: slapend, en onschuldig.',
  ], [
    '{naam} ging sinds de trekking de weekvijand te lijf. De korst zat scheef, het hart zat goed.',
    '{naam} sloeg sinds de trekking op de weekvijand in. Het vet telde de spetters en vond ze zuiver.',
    'Sinds de trekking stond {naam} oog in oog met de weekvijand. Daar ruikt men een verrader meteen.',
  ]],
  geofferd: [[
    '{naam} offerde sinds de trekking niets. Gierig, oordeelt het vet, en verder niets.',
    'Het Vetbad wacht sinds de trekking vergeefs op {naam}. Een krent dus. Geen verrader.',
    '{naam} hield sinds de trekking de hand op de knip. Het vet kent dat soort, en het is ongevaarlijk.',
  ], [
    '{naam} offerde sinds de trekking in het Vetbad. Wie offert, heeft een schoon geweten.',
    '{naam} wierp sinds de trekking kroketpunten in het vet. Het vet onthoudt wie het voedt.',
    'Sinds de trekking druipt er een offer van {naam} in het Vetbad. Het smaakte naar onschuld en een beetje naar mosterd.',
  ]],
  casinoGespeeld: [[
    '{naam} is deze ronde het casino niet binnengegaan. Zoveel deugd is verdacht, maar niet strafbaar.',
    'De croupier heeft {naam} deze ronde niet gezien. Het vet noemt dat saai en spreekt vrij.',
    '{naam} bleef deze ronde weg van de speeltafels. Wie zo voorzichtig leeft, bederft niets.',
  ], [
    '{naam} zat deze ronde in het casino. Iemand met een geheim plan had betere dingen te doen.',
    'De croupier zweert dat {naam} deze ronde aan zijn tafel zat. Het vet gelooft de croupier.',
    '{naam} gokte deze ronde in het casino. Dwaas, meent het vet, maar niet bedorven.',
  ]],
  heeftVerbond: [[
    '{naam} staat in geen enkel verbond. Eenzaam, zegt het vet, en dat is geen misdaad.',
    'Niemand deelt een verbond met {naam}. Het vet heeft medelijden en geen argwaan.',
    '{naam} heeft geen bondgenoten. Het vet zocht naar een complot en vond een lege stoel.',
  ], [
    '{naam} heeft een verbond. De bondgenoten staan in, en het vet neemt daar genoegen mee.',
    'Er staat een verbond op naam van {naam}. Wie al zoveel namen moet onthouden, houdt geen geheim vol.',
    '{naam} is gebonden aan een verbond. Het vet woog de eed en vond hem knapperig.',
  ]],
  heeftTitel: [[
    '{naam} draagt geen titel van het Rijk. Voor verraad is enige ambitie vereist.',
    'In het register der titels ontbreekt {naam}. Het vet bladerde twee keer en sloeg het boek dicht.',
    '{naam} bezit geen titel. Het vet zag een gewone kroket, en die was gaar.',
  ], [
    '{naam} draagt een titel van het Rijk. Het vet controleerde de oorkonde: vlekken, maar echt.',
    'Het Rijk gaf {naam} een titel. Wie zo graag bewonderd wordt, werkt niet in het donker.',
    '{naam} loopt rond met een titel. Het vet hoorde hem al van ver aankomen.',
  ]],
  bovenMidden: [[
    '{naam} staat niet in de bovenste helft van de verdachten. Zo weinig buit past bij geen enkel plan.',
    'De buidel van {naam} is niet zwaarder dan die van de meesten. Het vet voelde eraan en gaf hem terug.',
    '{naam} bungelt niet bovenaan. Het vet herkent pech als het pech ziet.',
  ], [
    '{naam} staat in de bovenste helft van de verdachten. Wie wint, hoeft niet te bederven.',
    'De buidel van {naam} is zwaarder dan die van de meesten. Het vet telde na en vond geen vreemde munt.',
    '{naam} doet het beter dan de helft van de verdachten. Het vet is jaloers, niet achterdochtig.',
  ]],
  visioen: [[
    '{naam} vroeg sinds de trekking geen visioen aan de frituur. Geen fantasie, geen verraad.',
    'De frituur toonde {naam} sinds de trekking geen enkel visioen. Er werd ook niet om gevraagd.',
    '{naam} liet de visioenen sinds de trekking aan anderen over. Het vet waardeert een nuchter lid.',
  ], [
    '{naam} riep sinds de trekking een visioen op. Het vet keek mee en zag niets verdachts, wel iets lelijks.',
    'Sinds de trekking staarde {naam} in het vet en kreeg een visioen. Het vet staarde terug en was gerust.',
    '{naam} vroeg de frituur sinds de trekking om een visioen. Wie iets verbergt, klopt niet bij het vet aan.',
  ]],
  roofGepleegd: [[
    '{naam} beroofde sinds de trekking niemand. Netjes. Bijna te netjes, maar het vet laat het erbij.',
    'Er is sinds de trekking geen kluis geplunderd door {naam}. De frituur zag schone handen.',
    '{naam} waagde sinds de trekking geen rooftocht. Het vet noemt dat braaf en kijkt verder.',
  ], [
    '{naam} ging sinds de trekking op rooftocht, met naam en toenaam. Een dief dus. Geen verrader.',
    'Sinds de trekking stond {naam} met een koevoet bij andermans kluis. Het vet kent het verschil tussen gulzig en rot.',
    '{naam} waagde sinds de trekking een roof. Wie zo openlijk steelt, heeft voor de rest geen tijd.',
  ]],
  geboden: [[
    '{naam} bood sinds de trekking op geen enkele veiling. Het vet zag een dichte beurs en een open gezicht.',
    'De veilingmeester hoorde sinds de trekking niets van {naam}. Het vet hoorde ook niets, en dat is een goed teken.',
    '{naam} liet de veiling sinds de trekking voorbijgaan. Geen hebzucht, geen motief.',
  ], [
    '{naam} bood sinds de trekking mee op de veiling. Het vet zag begeerte, en die was eerlijk.',
    'Sinds de trekking stak {naam} de hand op bij de veiling. Die hand was vet, maar niet van bederf.',
    '{naam} deed sinds de trekking een bod. Wie koopt, is van plan te blijven.',
  ]],
  gegund: [[
    '{naam} gunde sinds de trekking niemand een punt. Krenterig, en dat is al straf genoeg.',
    'Sinds de trekking gaf {naam} niets weg. Het vet had een verrader guller verwacht.',
    'Geen gunst van {naam} sinds de trekking. Het vet zucht, en spreekt vrij.',
  ], [
    '{naam} gunde sinds de trekking een medelid een punt uit eigen beurs. Het vet kreeg er een brok van in de keel.',
    'Sinds de trekking gaf {naam} een kroketpunt weg. Het vet zocht naar de bijbedoeling en vond er geen.',
    '{naam} was sinds de trekking vrijgevig. Verraders tellen hun punten, weggeven doen ze niet.',
  ]],
};
```

De zin "Verraders tellen hun punten, weggeven doen ze niet." is een spreuk en geen feit over deze verrader; de test op "geen zin noemt de verrader" zoekt naar `/de verrader/i`.

- [ ] **Step 4:** `node --test lib/rottehints.test.js` → PASS; `npm test` → groen.
- [ ] **Step 5: Commit** `Kroketgod: regels voor de kring, de snippers en de alibi's van Rotte Kroket 2`

---

### Task 2: stemmen met inzet, de uitslag, de doelen en de klok

**Files:**
- Modify: `lib/rottekroket.js`, `lib/rottekroket.test.js`

**Interfaces:**
- Consumes: niets uit Task 1.
- Produces (naast wat er staat):
  - `MIN_VERDACHTEN = 5`, `INZET = 1`
  - `nodig(aantalVerdachten) -> number`
  - `stemWaarde(nuMs) -> 3|2|1` (weekdag ≤ 2 → 3, woensdag → 2, later → 1)
  - `pot(ronde) -> number` (som van `inzetten`)
  - `telling(ronde) -> { [id]: aantal }`
  - `stemMetInzet(ronde, kiezerId, opId, nuMs, saldo) -> { ok: false, reden } | { ok: true, ronde, betaald: 0|1, gewijzigd: bool }`
  - `uitslag2(ronde, { doelGehaald, uitgesloten }) -> { ontmaskerd, nodig, telling, pot, boekingen: { [id]: delta }, winst: { [id]: n }, naarVetpot, titel }`; `winst` is `boekingen` zonder de eigen teruggekregen inzet, alleen positieve waarden (voor roem)
  - `terugbetaling(ronde) -> { [id]: n }` (alle inzetten, voor afblazen)
  - `DOELEN` met drie nieuwe ids `werf-handlanger`, `druk-evenement`, `valse-verdenking`; `kiesDoel(ctx, rng, vorig)` slaat `vorig` over
  - `doelGehaald(doelId, meting)` met extra velden `handlanger: bool`, `evenementVol: bool`, `meesteStemmenAnderen: number`
  - `magHandmatig(nuMs) -> bool`: maandag tot en met woensdag 11:00
  - `AANWIJZING_MOMENTEN` en `donderdagVan(maandagIso) -> iso` worden geëxporteerd (Task 3 gebruikt ze)
  - `dueStappen` geeft voor een ronde met `kring` ook `evenementStart`, `evenementSluit` en `tussenstand`; voor een ronde zonder `kring` alleen nog `onthulling` en `onthullingPost`
- Blijft bestaan voor oude rondes: `uitslag` (ongewijzigd), `PUNTEN`. `kiesAanwijzing`, `stem`, `magSaboteren` en `MAX_SABOTAGES` blijven tot Task 5 en 6 ze uit `index.js` halen.

- [ ] **Step 1: Schrijf de tests**

```js
test('nodig: meer dan de helft van de anderen', () => {
  assert.deepEqual([5, 6, 7, 8, 9].map(nodig), [3, 3, 4, 4, 5]);
});
test('stemWaarde: dinsdag of eerder 3, woensdag 2, donderdag 1', …); // amsMoment 2026-12-21, 22, 23, 24 om 12:00
test('stemMetInzet: inzet, wisselen, dezelfde stem, gratis bij 0 punten', () => {
  // eerste stem dinsdag, saldo 10: betaald 1, waarde 3, pot 1
  // dezelfde naam nog eens op donderdag: betaald 0, gewijzigd false, waarde blijft 3
  // wisselen op woensdag: betaald 1, waarde 2, inzetten[kiezer] === 2, stemmen[kiezer].inzet === 1
  // saldo 0: betaald 0, stem telt wel, inzet 0
  // op uzelf, op een niet-verdachte, of door een niet-verdachte: ok false met reden
});
test('uitslag2: de tabel uit de spec', () => {
  // zes verdachten V,A,B,C,D,E; nodig 3
  // A (di, 3), B (wo, 2), C (do, 1) op V; D op A; pot 4; ontmaskerd:
  //   boekingen A 4, B 3, C 2, V -5, D 0 of afwezig; naarVetpot 1; winst A 3, B 2, C 1
  // alleen A en B op V, D op A; pot 3; ontsnapt: V 5 + 3 = 8, met doel 13; titel true; naarVetpot 0
  // ontsnapt met handlanger en pot 3: V 5 + 2, handlanger 1; ontmaskerd: handlanger -3 bovenop zijn stem
  // handlangerUit: V krijgt alles
});
test('uitslag2: een uitgevallen verrader', () => {
  // niet ontmaskerd: iedereen zijn hele inzet terug, V 0, titel false; wel ontmaskerd: stemmers uitbetaald, V 0
});
test('de inzetten tellen op: 1000 willekeurige rondes', () => {
  // willekeurige stemmen, wissels, saldo 0, handlanger, uitval:
  // pot === teruggegeven eigen inzetten + wat naar verrader en handlanger gaat + naarVetpot
});
test('kiesDoel: nooit twee keer hetzelfde achter elkaar', …);
test('doelGehaald: handlanger, evenement, valse verdenking (2 stemmen op een onschuldige)', …);
test('dueStappen: het nieuwe ritme', () => {
  // trekking di 11:00; stembord meteen daarna (stembord null); tussenstand di 17:00, wo 17:00, do 12:00, elk één keer
  // een gemiste tussenstand van dinsdag komt woensdag niet alsnog
  // aanwijzing wo 11:05 en do 09:05; evenementStart op startTs, evenementSluit op tot, en vóór 'onthulling' in de rij
  // geen evenementStart meer vanaf donderdag 14:30
  // na do 15:00 alleen evenementSluit (als er een open staat), onthulling en onthullingPost
});
test('dueStappen: een ronde zonder kring krijgt alleen nog de onthulling', …);
test('magHandmatig: wo 10:59 wel, wo 11:00 niet, do niet', …);
```

Pas bestaande tests aan waar `MIN_VERDACHTEN` of het stembordmoment verandert; haal geen dekking weg van gedrag dat blijft.

- [ ] **Step 2:** `node --test lib/rottekroket.test.js` → de nieuwe tests FAIL.
- [ ] **Step 3: Implementeer** volgens de puntentabel in de spec. Afronden: verrader `Math.ceil(pot / 2)`, handlanger `Math.floor(pot / 2)`. Geen klem op 0 in de pure laag. `lib/appopenstaand.js` en `lib/meme.js` gebruiken `amsDelen`/`amsMoment` uit dit bestand: die exports blijven.
- [ ] **Step 4:** `npm test` → groen.
- [ ] **Step 5: Commit** `Kroketgod: stemmen met inzet, meerderheid en het nieuwe ritme voor Rotte Kroket 2`

---

### Task 3: de regels van de keuken

**Files:**
- Create: `lib/rottekeuken.js`, `lib/rottekeuken.test.js`

**Interfaces:**
- Consumes: `amsDelen`, `amsMoment`, `maandagVan`, `meldMoment`, `GREEP_PUNTEN`, `RK_UITGESLOTEN`, `AANWIJZING_MOMENTEN`, `donderdagVan` uit `./rottekroket.js`; `nogVerdacht`, `vrijgesproken` uit `./rottehints.js`.
- Produces:
  - `BEDERF = 6`, `PER_DAG = 2`, `ACTIES = { ranzig, greep, gerucht, handlanger: {kosten: 1}, vervalsing: {kosten: 2}, evenement: {kosten: 2}, groot: {kosten: 2} }` (de eerste drie kosten 1; `max`: handlanger 2, vervalsing, evenement en groot 1)
  - `bederfOver(ronde) -> number`, `actiesVandaag(ronde, nuMs) -> number` (alleen `door: 'verrader'`)
  - `rolVan(ronde, userId) -> 'verrader'|'handlanger'|null`
  - `keukenReden(ronde, rol, actie, nuMs, ctx) -> string|null`; `ctx = { vijandActief, vetpot, geblokkeerd, casinoAan }`
  - `volgendeHint(ronde, nuMs) -> 3|4|null` (woensdag tot 11:05, donderdag tot 09:05, niet als die hint er al is)
  - `vervalsDoelen(ronde) -> [id]` (nog verdacht, ook de verrader zelf; leeg als de lijst onder drie zou komen)
  - `evenementUren(ronde, nuMs) -> [startTs]` (wo 10 t/m 16, do 10 t/m 13, alleen in de toekomst)
  - `EVENEMENTEN = { vetronde, proeverij, verloting }` met `{ naam, oproep }`
  - `rondEvenementAf(evenement, rng) -> { rot: id|null, punten: { [id]: 2|-3 } }` (onder drie deelnemers: `rot` null, `punten` leeg)
  - `openDeal(ronde, nuMs) -> deal|null` (status open en vóór donderdag 12:00)
  - `antwoordDeal(ronde, userId, ja, nuMs) -> { ok, reden? , ronde? }`, `trekDealIn(ronde, nuMs) -> { ok, reden?, ronde? }`
  - `GROOT = { casino: { effect: 'dicht', minuten: 120, botst: ['dicht','hogeTafel','goudenUur','omgekeerdUur'] }, winkel: { effect: 'inflatie', minuten: 120, botst: ['inflatie','uitverkoop'] }, duel: { effect: 'omgekeerdUur', minuten: 60, botst: ['duelverbod','omgekeerdUur','goudenUur','dicht'] } }`
  - `schuifGroot(meldTs, donderdagIso) -> nieuwe ts | null` (een uur later; null na donderdag 14:00)
  - `doeActie(ronde, rol, actie, nuMs, ctx, opties) -> { ok: false, reden } | { ok: true, ronde, sabotage }`; `opties` per actie: gerucht `{ tekst }`, handlanger `{ aan }`, vervalsing `{ vrij }`, evenement `{ startTs, vorm }`, groot `{ keuze }`. Een evenement krijgt als `meldTs` zijn eigen `startTs` en `gemeld: true` (het roept zichzelf uit); een vervalsing ook `gemeld: true` (wordt nooit gemeld).

- [ ] **Step 1: Schrijf de tests**, één per regel uit de spec:

```js
test('bederf: 6 per ronde, acties van de handlanger kosten niets', …);
test('twee acties per dag, de derde wordt geweigerd, morgen weer', …);
test('tot donderdag 14:00, niet in een andere week, niet als uitgesloten of geblokkeerd', …);
test('handlanger: één keer ranzig, greep of gerucht; nooit een andere actie', …);
test('deal: tweede aanbod pas na nee of intrekken, hoogstens twee, niet aan uzelf of een niet-verdachte, vervalt do 12:00', …);
test('deal: ja maakt de handlanger, een tweede ja of een ja na intrekken doet niets', …);
test('vervalsing: alleen de eerstvolgende hint, niet voor wie al vrij is, ook voor de verrader zelf', …);
test('evenement: uren in de toekomst, één per ronde; dinsdag kiest u al voor woensdag', …);
test('rondEvenementAf: twee deelnemers niets; drie: één -3, twee +2; de rotte kroket is geloot, ook de verrader kan hem trekken', …);
test('groot: één per ronde, casino dicht als het casino uit staat wordt geweigerd', …);
test('schuifGroot: do 13:00 -> 14:00, do 14:00 -> null', …);
test('doeActie: verandert de meegegeven ronde niet (nieuwe objecten)', …);
```

- [ ] **Step 2:** FAIL. **Step 3: Implementeer.** Weigeringen in de stem van de Kroket God; neem de bestaande zinnen van `magSaboteren` over waar ze passen. Teksten van de evenementen:

```js
const EVENEMENTEN = {
  vetronde: { naam: 'de Gratis Vetronde', oproep: 'Het vet is heet en de Kroket God trakteert. Wie nu aanschuift, krijgt een kroket van het huis.' },
  proeverij: { naam: 'de Heilige Proeverij', oproep: 'Op het altaar ligt een schaal gewijde kroketten. De Kroket God zoekt proevers met een sterke maag.' },
  verloting: { naam: 'de Verloting van de Laatste Kroket', oproep: 'Er is nog één kroket over, en niemand weet waarom. Wie meeloot, maakt kans. Wie niet meeloot, houdt honger.' },
};
```

- [ ] **Step 4:** `npm test` → groen. **Step 5: Commit** `Kroketgod: regels voor de keuken van de Rotte Kroket`

---

### Task 4: trekking, venster, hints en de gelijke Home

**Files:**
- Modify: `index.js` (blok "De Rotte Kroket", ±4125-4695; import ±359; `herinnerRotteKroket`), `lib/apppush.js:313`, `lib/apppush.test.js`
- Modify: `scripts/rooktest/rotte-kroket.js` (opnieuw opzetten; blijft groeien in Task 5 en 6)

**Interfaces:**
- Consumes: Task 1 (`maakHintplan`, `hintVoor`, `nogVerdacht`, `kiesAlibi`, `onthoud`, `ALIBI_TELLERS`), Task 2 (`magHandmatig`, `kiesDoel` met vorig doel, `dueStappen`).
- Produces in `index.js`:
  - `rkVenster(userId, melding = '') -> view` (`type: 'modal'`, `callback_id: 'modal_rk_snipper'`, sluitknop "Dicht", geen submit). Voor wie geen verdachte is of als er geen ronde loopt: één regel uitleg.
  - `rkVensterDelen(staat, userId) -> blocks`: de plek waar Task 6 de keuken toevoegt
  - `RK_KNOPPEN = [snipperknop, stemknop]` (`rk_snipper_open` "🥀 Uw snipper", `rk_stem_open` "Wijs de verrader aan")
  - `rkMeldFout(client, body, wat, err)`: logt alleen `⚠️ Rotte Kroket: <wat> mislukte: <code>`, zonder lid en zonder stack, en antwoordt via `rkFluister`
  - `rkNaam(id)`: bijnaam of "een vergeten lid"

- [ ] **Step 1: Zet de rooktest opnieuw op** met `klok: '2026-12-07T10:00:00+01:00'`, zes actieve leden (`UA`..`UF`, met bijnamen die nergens anders voorkomen), en deze controles voor deze taak:
  - vier actieven: geen trekking ("minimaal 5"); zes: wel. De ronde heeft `kring`, `hints`, `snippers`.
  - na de trekking: één aankondiging met beide knoppen; geen enkele ephemeral, geen enkele `views.publish` die per lid verschilt: `bouwAppHomeBlocks` gefilterd op `top_rottekroket_` is voor verrader en alle anderen gelijk.
  - `klik('rk_snipper_open', lid)` geeft een venster: een gewoon lid voor woensdag "ligt nog in het vet", daarna zijn snipper; de verrader zijn rol, zijn doel en "Verzin er zelf een".
  - de console en `rottekroket.json` apart: geen logregel noemt een id of bijnaam sinds de trekking.
  - woensdag 11:05: een hint met een vrijgesproken naam, een alibi en "Nog verdacht" zonder die naam; donderdag 09:05 de tweede; een tweede tik doet niets; de sleutel staat in `hintgeheugen`.
  - de herinnering: een lid dat zijn venster niet opende en meer dan 30 minuten na de trekking een bericht plaatst, krijgt één ephemeral met voor iedereen dezelfde tekst; wie het venster opende niet.
  - een oude ronde zonder `kring`: een tik op woensdag doet niets, donderdag 15:00 volgt de oude onthulling.
- [ ] **Step 2:** `node scripts/rooktest/rotte-kroket.js` → FAIL op de nieuwe controles.
- [ ] **Step 3: Koppel.** Teksten:
  - Aankondiging: kop "🥀 *DE ROTTE KROKET IS OPGESTAAN* 🥀"; daaronder als citaat: "Er ligt een rotte kroket tussen de goede. Open uw snipper: één van u leest daar slecht nieuws." / "Woensdag en donderdag spreekt de frituur iemand vrij, en woensdag ligt er voor ieder van u een eigen snipper klaar. Deel hem, of houd hem voor u." / "Er blijven altijd drie verdachten over. Alleen samen krijgt u hem te pakken." / "Wie hem nu al aanwijst, verdient 3 punten. Woensdag 2, donderdag nog maar 1."
  - Hint: kop "🥀 *DE FRITUUR SPREEKT IEMAND VRIJ* 🥀", het alibi met de naam vet, "Nog verdacht: …", "Eén hint per ronde kan vervalst zijn.", woensdag ook "Uw eigen snipper ligt klaar." Zonder vrijspraak: kop "DE FRITUUR ZWIJGT".
  - Venster, per snipper: "Uw snipper: *het is niet Delta.* Vertel het, of houd het voor u." / "Uw snipper is aangebrand. Hier stond iets, maar het vet was te heet." / verrader: "*U bent deze week de Rotte Kroket.* Niemand weet het, en zo moet het blijven." plus "*Uw doel:* …" plus "Uw snipper is leeg. Verzin er zelf een, en wees overtuigend. Aangebrande snippers bestaan ook."
  - Herinnering: "🥀 _Er ligt een snipper van de Rotte Kroket voor u klaar. Open hem in uw Home of in De Tempel._"
  - Doelen: de drie bestaande zinnen, plus "Werf een handlanger." / "Zorg dat minstens drie leden meedoen aan uw rotte evenement." / "Zorg dat een onschuldig lid bij de onthulling minstens twee stemmen heeft."
  - `rk_snipper_open` noteert het lid in `geopend` (zonder await tussen lezen en bewaren) en opent dan het venster.
  - `rkFeiten` voegt de vier `ALIBI_TELLERS` toe; de momentopname bewaart ook die tellers.
  - Alle `meldFout` in dit blok worden `rkMeldFout`. `lib/apppush.js:313` logt `⚠️ Push mislukt: <code>` zonder id; pas de drie tests in `lib/apppush.test.js` aan.
  - Weg: `rkFluistering`, `RK_FEIT_ZIN`, `rkAanwijzingPost` oud, het verradersdeel van `rotteKroketHomeBlocks`, `kiesAanwijzing` (ook uit de lib en zijn tests).
- [ ] **Step 4:** `npm test` en de rooktest (de controles van deze taak) → groen. **Step 5: Commit** `Kroketgod: Rotte Kroket 2 met snippers, vrijspraak en één gelijk venster voor iedereen`

---

### Task 5: het stembord met inzet, de tussenstand en de onthulling

**Files:**
- Modify: `index.js` (hetzelfde blok; `openstaandVoor` ±21590; dashboardkaart `rotteKroketDashboard`), `dashboard.html` (`r-rotte`), `scripts/rooktest/rotte-kroket.js`

**Interfaces:**
- Consumes: Task 2 (`stemMetInzet`, `stemWaarde`, `nodig`, `pot`, `telling`, `uitslag2`, `terugbetaling`, `uitslag` voor oude rondes), Task 4 (`RK_KNOPPEN`, `rkMeldFout`, `rkNaam`).
- Produces: `rkPostBord(client)` (aangeroepen na de aankondiging en door de stap `stembord`, met de bestaande terugval als de post mislukt); `rkOnthul` voor beide soorten rondes; `rkBoek(boekingen)` dat per lid klemt op 0 en de echte delta teruggeeft.

- [ ] **Step 1: Breid de rooktest uit:**
  - het bord staat er direct na de trekking en noemt "3 van de 5 anderen" bij zes verdachten, de pot en de waarde van vandaag;
  - drie stemmen op dinsdag: elk -1 punt, pot 3; wisselen op woensdag: nog -1; dezelfde stem opnieuw: niets; een lid met 0 punten: gratis;
  - twee gelijktijdige inzendingen van hetzelfde lid: één inzet;
  - het vinkje "Zet mijn stem in het kanaal" geeft één post "*Alfa* wijst openlijk *Delta* aan."; zonder vinkje geen post;
  - tussenstand dinsdag 17:00 met twee stemmen: alleen het aantal; woensdag 17:00 met drie: aantallen per naam en hoeveel er nodig zijn, nooit wie stemde;
  - ontmaskerd: saldi en roem precies volgens Task 2, rest naar de Vetpot (niet boven `VETPOT_MAX`); de onthulling toont nodig, stemmen, kring, snippers, punten;
  - ontsnapt met één stem te weinig: de verrader krijgt 5 plus de pot en de titel;
  - afblazen: ieders inzet terug, één post zonder naam;
  - een uitgevallen verrader zonder meerderheid: inzetten terug;
  - een mislukte onthullingspost boekt niet opnieuw.
- [ ] **Step 2:** FAIL. **Step 3: Koppel.**
  - Stemmen mogen alleen de verdachten van de ronde die nu geen balling zijn; anders: "U staat deze ronde niet op de lijst en wijst dus niemand aan."
  - Het stemvenster: keuzelijst, een regel "Uw stem kost 1 punt en is vandaag N waard als u gelijk hebt. Wisselen kan, maar kost opnieuw 1 punt." (bij 0 punten: "U heeft niets om in te zetten. Uw stem is gratis, en telt even zwaar."), en `checkboxes` (`block_id: 'rk_openlijk'`, optioneel).
  - Volgorde in de handler: lezen, `stemMetInzet`, bewaren, `pasScoreAan(userId, -1)`, `ack`, dan pas posten.
  - Roem: `pasRoemAan` met `winst`, niet met de teruggekregen inzet.
  - `openstaandVoor`: het stembord staat open zolang er een ronde met `kring` loopt en dit lid een verdachte is. De uitkomst blijft voor de verrader byte-gelijk.
  - Weg: `stem` uit de lib en zijn tests. Dashboard: `fase` is `geen ronde`, `loopt`, `onthuld` of `afgeblazen`; per onthulde ronde ook `handlangerNaam` (of null), en `dashboard.html` toont die achter de verrader.
- [ ] **Step 4:** `npm test`, de rooktest, `node scripts/rooktest/app-stand.js` → groen (pas in `app-stand.js` de nagemaakte rondes aan op de nieuwe state). **Step 5: Commit** `Kroketgod: stemmen kost inzet en alleen een meerderheid ontmaskert de Rotte Kroket`

---

### Task 6: de keuken

**Files:**
- Modify: `index.js` (hetzelfde blok en de stap `melding`), `scripts/rooktest/rotte-kroket.js`

**Interfaces:**
- Consumes: alles uit Task 3; `rkVensterDelen` en `rkVenster` uit Task 4; `regieEffect`, `casinoEffect`, `regieStaat`, `loadVetpot`.
- Produces: action-ids `rk_keuken_<ranzig|greep|gerucht|handlanger|vervalsing|evenement|groot|intrekken>`, `rk_snipper_terug`, `rk_deal_<ja|nee>`, `rk_evenement_mee`; venster-ids `modal_rk_keuken_<gerucht|handlanger|vervalsing|evenement|groot>`.

- [ ] **Step 1: Breid de rooktest uit:**
  - de verrader ziet in zijn venster "Bederf: 6 van 6" en zeven knoppen; een gewoon lid geen enkele `rk_keuken_`;
  - een klik van een gewoon lid op elke `rk_keuken_`-knop verandert niets aan de state en laat geen post, ephemeral of logregel achter;
  - greep en ranzig vet werken zoals nu, met de melding op het hele uur; de tweede actie op een dag mag, de derde niet;
  - elk formulier vervangt het venster (`views.update`), "Terug" brengt het venster terug, en versturen antwoordt met `response_action: 'update'`;
  - deal: op het hele uur één post zonder naam; alleen het gekozen lid ziet de deal in zijn venster, en pas na de melding; ja en nee staan in het venster van de verrader; de handlanger mag één keer;
  - vervalste hint: de hint van woensdag spreekt het gekozen lid vrij en ziet er verder hetzelfde uit; donderdag volgt een ware;
  - evenement: post op het gekozen uur met "Doe mee", een dubbelklik telt één keer, na 30 minuten de uitslag; met twee deelnemers niets; een herstart ertussen betaalt één keer;
  - grote sabotage: het effect staat pas in `regie.json` op het hele uur en loopt 120 minuten; met een botsend effect schuift de melding een uur op;
  - de onthulling noemt de vervalste hint, de handlanger, het aantal geweigerde deals en het evenement.
- [ ] **Step 2:** FAIL. **Step 3: Koppel.**
  - Het venster van de verrader: rol, doel, snipper, dan "*De keuken* · Bederf: N van 6 · vandaag nog M", knoppen met de kosten in de tekst ("Ranzig vet (1)"), alleen wat nu mag; daaronder één regel met de reden als er niets mag, en een lijst van wat hij al deed.
  - Meldingen, naast de drie bestaande: handlanger "Onder één snipper ligt een deal. Kijk of het de uwe is."; casino "De frituur van het casino is bedorven. De tafels zijn twee uur dicht."; winkel "Iemand rommelde met de prijskaartjes. In de Aflatenhandel kost alles twee uur lang het dubbele."; duel "De wereld staat op zijn kop: een uur lang wint wie verliest."
  - Deal, in het venster: "*Er ligt een deal onder uw snipper.* De Rotte Kroket zoekt een handlanger. Ontsnapt hij, dan deelt u de inzetten met hem. Wordt hij ontmaskerd, dan kost het u 3 punten. Wie het is, hoort u niet." met "Ik doe mee" en "Nooit".
  - Evenement: kop in hoofdletters met `naam`, de `oproep`, "Meedoen kan tot HH:MM en levert 2 punten op. Gratis is zelden gratis: één van u trekt de rotte kroket en verliest er 3." Uitslag: "*Bravo* beet in de rotte kroket en verliest 3 punten. De anderen smullen: Alfa en Charlie krijgen er 2." Te weinig deelnemers: "Er kwamen te weinig eters. De schaal gaat terug in het vet, en niemand krijgt iets."
  - Meedoen mag elk lid dat geen balling is. De punten: eerst `afgerond` en `rot` bewaren, dan `pasScoreAan` (klem op 0), dan posten.
  - Weg: `rkSaboteer` oud, de `rk_sabotage_*`-handlers, `magSaboteren`, `MAX_SABOTAGES` (ook uit de lib en zijn tests).
- [ ] **Step 4:** `npm test` en de rooktest → groen. **Step 5: Commit** `Kroketgod: de keuken van de Rotte Kroket, met handlanger, vervalste hint, rot evenement en grote sabotage`

---

### Task 7: de geheimhoudingsproef en De Tempel

**Files:**
- Modify: `scripts/rooktest/rotte-kroket.js`, `scripts/rooktest/app-stand.js`, `scripts/rooktest/app-vangnet.js`, `scripts/rooktest/stand-app-breed.js`, `lib/appspelen.test.js`, `lib/appvandaag.test.js`, commentaar in `app/spelen.js` en `lib/appopenstaand.js`
- Alleen als een test het eist: `app/*.js`, `lib/app*.js`, `index.js`

- [ ] **Step 1: De vergelijkingsproef** in `rotte-kroket.js`: draai dezelfde ronde twee keer met een vaste `Math.random` en dezelfde kring, hints en snippers voor de anderen, één keer met verrader X en één keer met verrader Y uit die kring. Beide keren: de verrader opent de keuken, biedt een deal aan, vervalst een hint, plant een evenement en stemt. Eis dat alles wat elk ander lid ziet of krijgt (posts, updates, ephemerals, `views.publish`, hun venster), de console, `auditlog.json`, `weekgebeurtenissen.json` en `rotteKroketDashboard()` gelijk is. Vergelijk na het wegfilteren van tijdstempels en `ts`.
- [ ] **Step 2:** Pas de vier rooktests aan die nog `rk_sabotage_` op de Home eisen. De controle wordt: de Home van de verrader is gelijk aan die van een ander lid, het venster toont de keuken, en Spelen, de stand en "Wat openstaat" noemen hem niet.
- [ ] **Step 3: De Tempel echt doorlopen** in `stand-app-breed.js`: open het venster via de app-server, gebruik per keukenactie de knop en het formulier, en controleer dat het venster bijwerkt (`update`-effect) en dat `appberichten.json` geen enkel bericht bevat dat alleen de verrader of de handlanger kreeg.
- [ ] **Step 4:** Draai `npm test` en deze rooktests: `rotte-kroket`, `app-stand`, `app-vangnet`, `app-pariteit`, `stand-app-breed`, `home-indeling`, `home2`, `push-soorten`, `spiegel`, `fluister`. Alles groen. (`regie-casino` en `dashboard-indeling` waren vóór dit werk al stuk; vergelijk met de nulmeting.)
- [ ] **Step 5: Commit** `Kroketgod: geheimhoudingsproef voor Rotte Kroket 2, in Slack en De Tempel`
