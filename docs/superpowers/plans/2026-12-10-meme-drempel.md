# Meme van de Dag: drempel en weekmaximum. Bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De Meme van de Dag post alleen als een keurmeester hem grappig genoeg vindt (instelbare drempel) en hooguit zo vaak per week als ingesteld.

**Architecture:** Pure regels (weekteller, drempel, keurmeesterprompt, cijfer lezen) in `lib/meme.js`; twee instellingen in `lib/instellingen.js`; de keurmeester-aanroep en het overslaan in `index.js` (`maakEnPlaatsMeme`, `memeVanDeDag`); keuzes en cijfers op de dashboardkaart.

**Tech Stack:** Node 20, `node --test`, rooktest-harnas (`scripts/rooktest/harnas.js`), dashboard.html (vanilla JS).

**Spec:** `docs/superpowers/specs/2026-12-10-meme-drempel-design.md`

## Global Constraints

- Drempels: soepel = 6, normaal = 7, streng = 8 (cijfer moet minstens zo hoog zijn). Standaard `normaal`.
- Maximaal per week: 1, 2, 3 of 5. Standaard 3. Week = maandag tot en met zondag op de Amsterdamse datum (de `dag`-sleutels in meme.json).
- Alleen `cron` en `inhaal` worden door drempel en weekmaximum tegengehouden. `handmatig` en `proef` niet; die krijgen wel een cijfer.
- Keurmeester faalt of geeft onzin: bij `cron`/`inhaal` de dag overslaan (niet posten). Bij `proef`/`handmatig` gewoon plaatsen, zonder cijfer.
- Een geplaatste meme telt mee voor de week, ook als hij handmatig was. Proeven tellen nooit mee.
- Onvertrouwde tekst in de keurmeesterprompt in een fence via `wrapOnvertrouwd` (prompt-safety.js).
- Repo is publiek: geen echte namen of Slack-id's in tests (gebruik Alfa, Bravo, ...).

## Review Focus

1. Keurmeester geeft geen JSON of een cijfer buiten 1–10: cron slaat over met reden "keurmeester gaf geen cijfer", proef plaatst wel (Task 3, rooktest).
2. Weekgrens: zondag hoort bij de week van de maandag ervoor; een meme van vorige week telt niet (Task 1, `weekVan`, `geplaatstInWeek`).
3. Een dag die op het weekmaximum is overgeslagen blokkeert het inhalen na een herstart, maar niet de knop "Meme nu maken" (Task 1 `magMaken`, Task 3 rooktest).
4. Oude records in meme.json zonder `cijfer`: de dashboardkaart toont dan geen cijfer en breekt niet (Task 3, `memeDashboard` met `cijfer: r.cijfer ?? null`).
5. Een oud dashboard dat `memeDrempel`/`memePerWeek` niet meestuurt, laat de huidige waarden staan; een ongeldige waarde ook (Task 2).

---

### Task 1: Pure regels in lib/meme.js

**Files:**
- Modify: `lib/meme.js` (constanten bovenaan, `magMaken`, `leesMemeKeuze`, nieuw blok "Keurmeester", exports)
- Test: `lib/meme.test.js`

**Interfaces:**
- Produces:
  - `DREMPELS = { soepel: 6, normaal: 7, streng: 8 }`, `PER_WEEK = [1, 2, 3, 5]`
  - `drempelCijfer(naam: string) -> number` (onbekend → 7)
  - `weekVan(dag: 'YYYY-MM-DD') -> 'YYYY-MM-DD'` (de maandag van die week)
  - `geplaatstInWeek(staat, dag) -> number` (dagen met `status === 'geplaatst'` in dezelfde week)
  - `magMaken({ ..., perWeek = 5 })`: bij `cron`/`inhaal`, na de bestaande controles en vóór `return { ok: true }`: als `geplaatstInWeek >= perWeek` → `{ ok: false, reden: 'weekmaximum (N van M)', dag, vastleggen: true }`
  - `leesMemeKeuze` geeft daarnaast `reacties`, `antwoorden` (getallen, standaard 0) en `context` (array) van de kandidaat terug
  - `keurmeesterVraag(keuze) -> { systeem, vraag }`
  - `leesCijfer(tekst) -> { cijfer: 1..10 (geheel), waarom: string (≤ 200) } | null`

- [ ] **Step 1: Write the failing tests** in `lib/meme.test.js`:

```js
test('weekVan en geplaatstInWeek', () => {
  assert.equal(M.weekVan('2026-12-10'), '2026-12-07');
  assert.equal(M.weekVan('2026-12-07'), '2026-12-07');
  assert.equal(M.weekVan('2026-12-13'), '2026-12-07'); // zondag hoort bij de week ervoor
  const staat = { dagen: {
    '2026-12-04': { status: 'geplaatst' },   // vorige week
    '2026-12-07': { status: 'geplaatst' },
    '2026-12-08': { status: 'overgeslagen' },
    '2026-12-09': { status: 'geplaatst' },
  }, recent: [] };
  assert.equal(M.geplaatstInWeek(staat, '2026-12-10'), 2);
});

test('magMaken: weekmaximum alleen voor cron en inhaal', () => {
  const staat = { dagen: { '2026-12-07': { status: 'geplaatst' }, '2026-12-08': { status: 'geplaatst' } }, recent: [] };
  const do1530 = op('2026-12-10', 15, 30);
  assert.deepEqual(M.magMaken({ nu: do1530, staat, perWeek: 2 }), { ok: false, reden: 'weekmaximum (2 van 2)', dag: '2026-12-10', vastleggen: true });
  assert.equal(M.magMaken({ nu: do1530, staat, perWeek: 3 }).ok, true);
  assert.equal(M.magMaken({ nu: do1530, staat, perWeek: 2, modus: 'handmatig' }).ok, true);
  assert.equal(M.magMaken({ nu: do1530, staat, perWeek: 2, modus: 'proef' }).ok, true);
  assert.equal(M.magMaken({ nu: do1530, staat }).ok, true, 'zonder perWeek: geen maximum onder de 5');
});

test('drempelCijfer', () => {
  assert.equal(M.drempelCijfer('soepel'), 6);
  assert.equal(M.drempelCijfer('streng'), 8);
  assert.equal(M.drempelCijfer('onzin'), 7);
});

test('keurmeesterVraag en leesCijfer', () => {
  const keuze = { spreker: 'Alfa', citaat: 'de printer heeft me weer verraden', woorden: 'DE PRINTER WINT', caption: 'Alfa verliest weer van de printer', reacties: 4, antwoorden: 2, context: ['Bravo: wie heeft papier'] };
  const { systeem, vraag } = M.keurmeesterVraag(keuze);
  assert.match(systeem, /4 tot 6/);
  assert.match(systeem, /JSON/);
  assert.match(vraag, /de printer heeft me weer verraden/);
  assert.match(vraag, /DE PRINTER WINT/);
  assert.match(vraag, /4 reacties/);
  assert.match(vraag, /Bravo: wie heeft papier/);
  assert.match(vraag, /⟦ONVERTROUWDE_DATA⟧ De meme/); // fence van wrapOnvertrouwd
  assert.deepEqual(M.leesCijfer('{"cijfer":7,"waarom":"leuk"}'), { cijfer: 7, waarom: 'leuk' });
  assert.deepEqual(M.leesCijfer('```json\n{"cijfer":"8","waarom":"x"}\n```'), { cijfer: 8, waarom: 'x' });
  for (const fout of ['{"cijfer":0}', '{"cijfer":11}', '{"cijfer":"hoog"}', 'geen json', '']) assert.equal(M.leesCijfer(fout), null, fout);
});
```

Plus in de bestaande `leesMemeKeuze`-test: `assert.equal(keuze.reacties, <reacties van die kandidaat>)` en `assert.ok(Array.isArray(keuze.context))`.

- [ ] **Step 2: Run** `node --test lib/meme.test.js` → de nieuwe tests falen (functies bestaan niet).

- [ ] **Step 3: Implement** in `lib/meme.js`:
  - `weekVan`: `Date.UTC` van de dag, terug naar maandag met `(getUTCDay() + 6) % 7`.
  - Keurmeester-systeemprompt (vaste tekst): je bent een strenge keurmeester van memes voor een Slack-groep collega's; geef een cijfer van 1 tot 10 voor hoe grappig deze meme is voor wie het gesprek van vandaag meemaakte; een gewone werkdag geeft 4 tot 6; een 7 betekent dat collega's echt lachen; 8 is een moment waar later nog over gepraat wordt; 9 of 10 is legendarisch; een flauwe woordgrap, een meme die het moment niet snapt of een grap die je moet uitleggen krijgt hooguit 5; reacties en antwoorden van anderen zijn een teken dat het moment leefde; antwoord ALLEEN met JSON `{"cijfer": <1-10>, "waarom": "<één korte zin>"}`. Daarna `DEFENSIEVE_INSTRUCTIE`.
  - Keurmeester-vraag: `wrapOnvertrouwd('De meme', ...)` met citaat (met bijnaam), context, drukte ("N reacties, M antwoorden"), tekst in beeld, onderschrift.
  - `leesCijfer`: zelfde JSON-uitsnede als `leesMemeKeuze` (fences weg, eerste `{` tot laatste `}`), `Number(obj.cijfer)`, geheel getal 1–10, `waarom` door `schoneZin(…, 200)`.

- [ ] **Step 4: Run** `node --test lib/meme.test.js` → alles groen.

- [ ] **Step 5: Commit** `git add lib/meme.js lib/meme.test.js && git commit -m "Meme van de Dag: weekteller, drempels en keurmeester (pure regels)"`

### Task 2: Instellingen memeDrempel en memePerWeek

**Files:**
- Modify: `lib/instellingen.js` (STANDAARD_INSTELLINGEN na `memeVanDeDag`; validatie in `saveInstellingen`)
- Test: `lib/instellingen.test.js`

**Interfaces:**
- Consumes: `DREMPELS`, `PER_WEEK` uit `./meme.js` (geen kringverwijzing: meme.js laadt alleen tekst, prompt-safety, rottekroket)
- Produces: `instelling('memeDrempel') -> 'soepel'|'normaal'|'streng'` (standaard `'normaal'`), `instelling('memePerWeek') -> 1|2|3|5` (standaard 3)

- [ ] **Step 1: Write the failing test** in `lib/instellingen.test.js`, in de stijl van de bestaande memeVanDeDag-test:
  - standaard: `memeDrempel === 'normaal'`, `memePerWeek === 3`
  - `saveInstellingen({ memeDrempel: 'streng', memePerWeek: '2' })` → `'streng'` en `2` (getal)
  - daarna `saveInstellingen({ memeDrempel: 'extreem', memePerWeek: 4 })` → blijft `'streng'` en `2`

- [ ] **Step 2: Run** `node --test lib/instellingen.test.js` → faalt.

- [ ] **Step 3: Implement**: twee sleutels met commentaar; in `saveInstellingen` twee regels in de stijl van `regieNiveau`: `memeDrempel` alleen als `Object.hasOwn(DREMPELS, v)`, `memePerWeek` alleen als `PER_WEEK.includes(Number(v))` (opslaan als getal).

- [ ] **Step 4: Run** `node --test lib/instellingen.test.js` → groen.

- [ ] **Step 5: Commit** `git add lib/instellingen.js lib/instellingen.test.js && git commit -m "Meme van de Dag: instellingen voor drempel en maximum per week"`

### Task 3: Keurmeester en weekmaximum in de bot, dashboard en rooktest

**Files:**
- Modify: `index.js` (`vraagMemeKeuze`-buurt: nieuwe `keurMeme`; `maakEnPlaatsMeme`; `memeVanDeDag`; `memeDashboard`)
- Modify: `dashboard.html` (`f-meme`, opslaan-POST, `r-meme`)
- Modify: `scripts/rooktest/meme-van-de-dag.js`

**Interfaces:**
- Consumes: alles uit Task 1 en 2.
- Produces:
  - `async function keurMeme(keuze) -> { cijfer, waarom } | null`: `_draaiModellen([system, user], 300, 'slim', { keurKarakter: false, fallback: null, temperatuur: 0.2, deadlineMs: 30_000, valideer: (t) => !!meme.leesCijfer(t) })`, daarna `meme.leesCijfer`; een fout van de keten → `null`.
  - `maakEnPlaatsMeme(client, { nu, dag, modus, staat, drempel })`, met `drempel` het getal uit de instelling. Alleen bij `cron`/`inhaal` houdt het cijfer tegen.
  - Record krijgt `cijfer` (getal of null), `drempel` (het getal), `keurWaarom`.
  - `memeDashboard()` krijgt bovenaan `drempel` (naam), `drempelCijfer`, `perWeek`, `dezeWeek` (`geplaatstInWeek` van vandaag); `kaart` krijgt `cijfer`, `drempel`, `keurWaarom`; `week`-regels krijgen `cijfer`.

- [ ] **Step 1: Rooktest eerst uitbreiden** (`scripts/rooktest/meme-van-de-dag.js`):
  - De nep-LLM herkent de keurmeesterprompt (systeem bevat `keurmeester`) en antwoordt `{"cijfer": keurCijfer, "waarom": "nep"}`; `keurCijfer` is een variabele in de test, standaard 8; `keurOnzin = true` laat hem `"geen idee"` antwoorden. Tel de keurmeester-aanroepen.
  - Begin van de test: `memePerWeek: 5` in de instellingen erbij, zodat de bestaande dagen (16–23 nov) niet op het maximum stuiten.
  - Bestaande geslaagde dagen: `memeVan(dag).cijfer === 8` en `drempel === 7`.
  - Nieuw, di 24 nov (vul de dag met `vulDag`): `keurCijfer = 5` → cron geeft `status 'overgeslagen'`, reden bevat `te flauw` en `drempel 7`, geen nieuwe upload, twee keurmeester-aanroepen, de tweede keuzeprompt bevat `te flauw`.
  - wo 25 nov: `keurOnzin = true` → `overgeslagen`, reden bevat `geen cijfer`, geen upload.
  - do 26 nov: `keurCijfer = 8` → `geplaatst` (de eerste van die week; 23 was mislukt).
  - Dan `saveInstellingen({ memePerWeek: 1 })`. Vr 27 nov cron → `overgeslagen`, reden `weekmaximum (1 van 1)`, geen keuzeprompt en geen keurmeester-aanroep, het record staat in meme.json. Inhalen om 16:00 die dag → `al overgeslagen`. Handmatig daarna met `keurCijfer = 3` → `geplaatst` met `cijfer 3`.
  - Proef met `keurCijfer = 5`: geplaatst in het testkanaal, tekst bevat `cijfer 5/10` en `niet geplaatst`.
  - Dashboard: `d.meme.perWeek`, `d.meme.drempel === 'normaal'`, `d.meme.laatste.cijfer` is een getal.

- [ ] **Step 2: Run** `node scripts/rooktest/meme-van-de-dag.js` → de nieuwe controles falen.

- [ ] **Step 3: Implement in index.js**:
  - In de keuzelus van `maakEnPlaatsMeme`, ná de veiligheidskeuring: `const oordeel = await keurMeme(k)`. Bij `cron`/`inhaal`: geen oordeel → meteen `return { ok: false, status: 'overgeslagen', reden: 'keurmeester gaf geen cijfer', ... }`; cijfer < drempel → `afgekeurd.push(\`te flauw (cijfer ${c}, drempel ${drempel}): ${waarom}\`)`, bron uitsluiten, `beste = Math.max(beste, c)`, `continue`. Na de lus zonder keuze: is er een `beste`, dan `return { ok: false, status: 'overgeslagen', reden: \`te flauw (beste cijfer ${beste}, drempel ${drempel})\`, cijfer: beste, drempel, ... }`, anders zoals nu `throw`.
  - Proefnotitie: `_(proef: alleen in het testkanaal · cijfer ${c}/10: bij drempel ${drempel} ${c >= drempel ? 'wel' : 'niet'} geplaatst)_`, of `· geen cijfer` als de keurmeester faalde.
  - `memeVanDeDag`: `perWeek: instelling('memePerWeek')` naar `magMaken`, `drempel: meme.drempelCijfer(instelling('memeDrempel'))` naar `maakEnPlaatsMeme`. Is `besluit.vastleggen` en de modus `cron`/`inhaal`: `memeBewaar(meme.legVast(staat, dag, { status: 'overgeslagen', reden: besluit.reden, klaar: Date.now(), modus }))` en `logAudit('meme', \`overgeslagen (${modus}): ${besluit.reden}\`)`.
  - `voerDashboardActie('memeNu')` geeft geen `perWeek` door (handmatig negeert het al in `magMaken`).

- [ ] **Step 4: Implement in dashboard.html**:
  - `f-meme`: twee selects naast de schakelaar, in het patroon van `i_emojiFreq`: `i_memeDrempel` (opties `soepel` "soepel (6+)", `normaal` "normaal (7+)", `streng` "streng (8+)", waarde uit `s.memeDrempel || 'normaal'`) en `i_memePerWeek` (1, 2, 3, 5 met "5 (elke werkdag)", waarde uit `s.memePerWeek || 3`), elk met een `tip(...)` die in één zin uitlegt wat het doet.
  - Opslaan-POST: `memeDrempel: document.getElementById('i_memeDrempel').value, memePerWeek: +document.getElementById('i_memePerWeek').value`.
  - `r-meme`: in de hint "Drempel normaal (7+), hooguit 3 per week, deze week 1". In `kaart`: `cijfer X/10` achter de status en `keurWaarom` als kleine regel; in de weeklijst het cijfer achter de status als dat er is.

- [ ] **Step 5: Run** `node scripts/rooktest/meme-van-de-dag.js` → groen; `node --check index.js`; beide scriptblokken van dashboard.html met `node --check` (zoals bij de eerste bouw).

- [ ] **Step 6: Commit** `git add index.js dashboard.html scripts/rooktest/meme-van-de-dag.js && git commit -m "Meme van de Dag: keurmeester met drempel en weekmaximum, instelbaar op het dashboard"`

### Task 4: Alles nalopen

**Files:**
- Modify: `docs/superpowers/specs/2026-12-10-meme-van-de-dag-design.md` (één alinea die naar het drempelontwerp verwijst)

- [ ] **Step 1: Run** `npm test` → alles groen (was 918).
- [ ] **Step 2: Run** de rooktests `meme-van-de-dag`, `dashboard-indeling`, `kinderziektes` met een tijdslimiet → groen.
- [ ] **Step 3: Geheimenscan** op de diff (`xox`, Slack-id-patronen, `AIza`, e-mail) → niets.
- [ ] **Step 4: Commit** spec-alinea en plan: `git add docs && git commit -m "Meme van de Dag: spec en plan voor drempel en weekmaximum"`
- [ ] **Step 5:** Push en deploy pas na Jaspers OK (gefaseerd, op de live stand e2a1681 + 8000-regel), daarna een proef in het testkanaal.
