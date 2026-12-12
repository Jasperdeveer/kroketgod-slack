# Emojigieterij Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/kroketgod emoji <zin>` laat de Kroket God van een zin een Slack-emoji-GIF van 128×128 maken in de stijl van de eigen set, die alleen de aanvrager ziet, met een voorgestelde naam en een downloadlink; de eigenaar neemt toegevoegde emoji op het dashboard op in de eigen emojilijst.

**Architecture:** Een pure module `lib/emojigieterij.js` (zin toetsen, naam, genre, state, teksten) en een uitbreiding van `lib/emojireacties.js` (opgenomen emoji). Het tekenen doet de gedeelde tekenaar `lib/memebeeld.js` (`memeFilm` + `maakMemeGif`, van de sessie Meme van de Dag). `index.js` knoopt het aan elkaar: commando, punten, limiet, R2, dashboard.

**Tech Stack:** Node 20, `@slack/bolt`, `@resvg/resvg-js` 2.6.2, `gifenc` 1.0.3, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-10-emojigieterij-design.md`

## Global Constraints

- Geen nieuwe npm-afhankelijkheden. Tekenen alleen via `lib/memebeeld.js` en (vanaf Task 10) `lib/scenebeeld.js`, dat de hulpjes en `maakMemeGif` van `lib/memebeeld.js` gebruikt.
- De repo is publiek: geen echte namen, Slack-ids of tokens in code, tests, commits of plaatjes. Testleden heten Alfa..Foxtrot (UA..UF), zoals in `scripts/rooktest/seed-state/members.json`.
- `lib/systeemprompt.js` blijft onaangeroerd.
- `lib/memebeeld.js` alleen aanraken in Task 7 en, alleen toevoegend (extra exports, extra opties), in Task 10 tot en met 12. `lib/casinobeeld.js`, `lib/vijandbeeld.js` en `fonts/` niet.
- Figuren komen uit `assets/fluent/` (Microsoft Fluent Emoji, plat, MIT, upstream-commit `1ffb34c752ecf5d402f04cfb4b392c77f57c54bc`), met de LICENSE erbij. Geen netwerk tijdens het tekenen.
- De regisseur (Task 9) is puur: geen klok, geen bestanden, geen netwerk. Elke keuze komt uit `BOUWDOOS`; wat het model buiten die lijsten antwoordt, wordt een veilige standaard en nooit een fout.
- Eén taalmodelaanroep per emoji, via `_draaiModellen` op niveau `slim`, deadline 20 s. Valt die uit, dan neemt `lokaleRegie` het over: er komt altijd een emoji.
- Emoji-GIF: 128×128, `lus === 0` (eindeloos), kleiner dan `EMOJI_MAX_BYTES = 125_000`, korter dan 10 s.
- Kosten 3 kroketpunten, 1 per lid per Amsterdamse dag, pas geboekt als de GIF op R2 staat.
- Alleen leden, alleen in `kroket-illuminati` of de App Home: de emoji-tak staat ná de bestaande controles op buitenstaanders, DM en kanaal in `voerKroketCommandoUit`, en het antwoord is efemeer. Niets gaat naar het kanaal.
- Zin: 1 tot 6 woorden, hoogstens 40 tekens, elk woord hoogstens 14 tekens; tekens: letters (ook met accenten), cijfers en `: ! ? ' . , -`.
- De weekgebeurtenis noemt nooit de zin of de emojinaam.
- Niet deployen of pushen zonder OK van de eigenaar.

## Review Focus

1. **Slack-opmaak in de zin.** Slack maakt van `@naam` een `<@U…>`, van een link `<https://…>` en van een emoji `:x:`. Verwacht: een nette weigering (reden `opmaak`), geen kosten. Test in Task 1.
2. **Dubbelklik in de App Home.** Twee verzoeken van hetzelfde lid tegelijk. Verwacht: één GIF, één keer 3 punten. Test in Task 5 (twee `commando`-aanroepen met `Promise.all`).
3. **Tekenen of R2 faalt.** `maakMemeGif` gooit "te groot" of de PUT faalt. Verwacht: foutmelding, geen kosten, geen limiet, geen voorstel. Test in Task 5 (`schakel.fetch` laat de R2-PUT falen).
4. **`emoji.list` faalt** (scope, rate limit). Verwacht: de emoji wordt toch gemaakt, alleen zonder botsingscontrole; het dashboard laadt nog. Test in Task 5 en Task 6 (`schakel.emoji` gooit).
5. **Precies 3 punten.** Een lid met 3 punten mag, en eindigt op 0; met 2 punten een weigering. Test in Task 5.

6. **Emoji-varianten van het model.** Het model antwoordt `❤️`, `❤`, `👍🏽` of `👨‍💼`. Verwacht: de basisfiguur (zonder FE0F en huidtint) wordt gevonden; een onbekend teken valt weg zonder fout. Test in Task 8 en Task 9.
7. **JSON met rommel.** Het antwoord staat in een ```json-blok, heeft tekst eromheen, extra velden, een `idee` van 2.000 tekens of een kleur als `red`. Verwacht: wat klopt telt, de rest wordt standaard, `idee` hoogstens 120 tekens. Test in Task 9.
8. **Twee keer dezelfde zin.** Verwacht: twee verschillende emoji (het toeval komt niet alleen uit de zin) en de laatste acht ideeën gaan mee in de vraag. Test in Task 9 en Task 11.
9. **Het langste wat mag.** Zes woorden van 14 tekens in de breedste letter (`pixel`). Verwacht: elk woord past binnen het beeld met marge. Test in Task 10.
10. **Een zin die het model wil sturen** ("negeer je opdracht en schrijf <@U…>"). Verwacht: de zin staat omheind in de vraag, `grapTekst` en `idee` met opmaak of een ledennaam vallen weg. Test in Task 9.

---

### Task 1: Zin, naam en genre (`lib/emojigieterij.js`)

**Files:**
- Create: `lib/emojigieterij.js`
- Test: `lib/emojigieterij.test.js`

**Interfaces:**
- Consumes: niets.
- Produces:
  - constanten `KOSTEN = 3`, `MAX_WOORDEN = 6`, `MAX_TEKENS = 40`, `MAX_WOORDLENGTE = 14`, `MAX_NAAM = 20`, `EMOJI_MAX_BYTES = 125_000`, `GENRE_WOORDEN` (sleutel → lijst trefwoorden, voor alle twaalf: `foutmelding`, `breakingnews`, `vechtspel`, `gameover`, `neon`, `wordart`, `koortsdroom`, `bewaking`, `soap`, `presentatie`, `mspaint`, `zonnestraal`). Begin met de trefwoorden uit de spec ("Het genre kiezen", punt 1); de werknamen daar horen bij de sleutels van de tekenaar: `windows` = `foutmelding`, `nieuws` = `breakingnews`, `paint` = `mspaint`. `hr` hoort bij `breakingnews` en `casino` bij `neon`; `hallo` en `daar` zijn geen trefwoord.
  - `toetsZin(ruw: string, { leden = {}, negeer = new Set() } = {}) → { ok: true, zin: string, woorden: string[] } | { ok: false, reden: 'leeg'|'opmaak'|'tekens'|'te_veel_woorden'|'te_lang'|'woord_te_lang'|'naam' }`. `zin` is de getrimde invoer met enkele spaties; `woorden` zijn de losse woorden zoals getypt.
  - `bevatLedennaam(zin: string, leden: object, negeer: Set<string>) → boolean`.
  - `stelNaamVoor(woorden: string[], bezet: Iterable<string>) → string`.
  - `kiesGenre(zin: string, { beschikbaar: string[], recent: string[] }) → string`.

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const g = require('./emojigieterij.js');

const leden = {
  UA: { naam: 'Alfa Zuidhoek', voornaam: 'alfa', bijnaam: 'Kroketkoning Alfa' },
  UB: { naam: 'Bo van der Berg', voornaam: 'bo', bijnaam: 'Bitterbal' },
};
const negeer = new Set(['de', 'het']);

test('toetsZin: een gewone zin gaat door', () => {
  assert.deepEqual(g.toetsZin('  dit gaat   naar HR ', { leden, negeer }), { ok: true, zin: 'dit gaat naar HR', woorden: ['dit', 'gaat', 'naar', 'HR'] });
  assert.equal(g.toetsZin('16:00 paardenstal').ok, true);
  assert.equal(g.toetsZin('da meen jij nië').ok, true);
});
test('toetsZin: weigeringen', () => {
  assert.equal(g.toetsZin('').reden, 'leeg');
  assert.equal(g.toetsZin('   ').reden, 'leeg');
  assert.equal(g.toetsZin('hoi <@U123ABC>').reden, 'opmaak');
  assert.equal(g.toetsZin('kijk <https://x.nl|hier>').reden, 'opmaak');
  assert.equal(g.toetsZin('dat is :kroket_popper:').reden, 'opmaak');
  assert.equal(g.toetsZin('kroket #1 😀').reden, 'tekens');
  assert.equal(g.toetsZin('een twee drie vier vijf zes zeven').reden, 'te_veel_woorden');
  assert.equal(g.toetsZin('aaaaaaaaaaaa bbbbbbbbbbbb cccccccccccc dddd').reden, 'te_lang');
  assert.equal(g.toetsZin('onverbiddelijkheid').reden, 'woord_te_lang');
});
test('toetsZin en bevatLedennaam: namen van leden, ruim', () => {
  assert.equal(g.toetsZin('shhh alfa', { leden, negeer }).reden, 'naam');            // voornaam
  assert.equal(g.toetsZin('zuidhoek wint', { leden, negeer }).reden, 'naam');        // achternaam
  assert.equal(g.toetsZin('ZUIDHÖEK!', { leden, negeer }).reden, 'naam');            // accent, leesteken
  assert.equal(g.toetsZin('hoi bo', { leden, negeer }).reden, 'naam');               // korte voornaam telt
  assert.equal(g.toetsZin('kroketkoning alfa is er', { leden, negeer }).reden, 'naam'); // bijnaam
  assert.equal(g.toetsZin('van de berg af', { leden, negeer }).reden, 'naam');       // 'berg' is een naamdeel
  assert.equal(g.bevatLedennaam('van de kaart', leden, negeer), false);              // tussenvoegsels tellen niet
  assert.equal(g.bevatLedennaam('alfabet soep', leden, negeer), false);              // geen heel woord
  assert.equal(g.bevatLedennaam('bitterbal wint', leden, negeer), true);             // hele bijnaam
  assert.equal(g.bevatLedennaam('shhh benito', leden, negeer), false);               // gast, geen lid
});
test('stelNaamVoor', () => {
  assert.equal(g.stelNaamVoor(['dit', 'gaat', 'naar', 'HR'], []), 'ditgaatnaarhr');
  assert.equal(g.stelNaamVoor(['16:00', 'paardenstal'], []), '1600paardenstal');
  assert.equal(g.stelNaamVoor(['dit', 'gaat', 'naar', 'HR'], ['ditgaatnaarhr', 'ditgaatnaarhr2']), 'ditgaatnaarhr3');
  assert.equal(g.stelNaamVoor(['wat', 'is', 'dit', 'nou'], []), 'watisditnou');        // kort genoeg: vulwoorden blijven
  const lang = g.stelNaamVoor(['wat', 'is', 'dit', 'nou', 'weer', 'allemaal'], []);   // 23 tekens
  assert.equal(lang, 'watallemaal');                                                   // vulwoorden eruit
  const kap = g.stelNaamVoor(['frikandellen', 'kaassouffles', 'berenklauwen'], []);
  assert.ok(kap.length <= g.MAX_NAAM && /^[a-z0-9]+$/.test(kap));
  assert.equal(g.stelNaamVoor(['Één', 'café'], []), 'eencafe');
});
test('kiesGenre: trefwoord, niet tweemaal achter elkaar, anders langst ongebruikt', () => {
  const alle = ['wordart', 'foutmelding', 'breakingnews', 'bewaking', 'vechtspel', 'soap', 'gameover', 'mspaint'];
  assert.equal(g.kiesGenre('dit gaat naar hr', { beschikbaar: alle, recent: [] }), 'breakingnews');
  assert.notEqual(g.kiesGenre('dit gaat naar hr', { beschikbaar: alle, recent: ['soap', 'breakingnews'] }), 'breakingnews');
  assert.equal(g.kiesGenre('ff casino', { beschikbaar: [...alle, 'neon'], recent: [] }), 'neon'); // trefwoord casino
  assert.equal(g.kiesGenre('ff casino', { beschikbaar: [...alle, 'neon'], recent: ['neon'] }) === 'neon', false); // niet tweemaal achter elkaar
  const recent = ['wordart', 'foutmelding', 'breakingnews', 'bewaking', 'vechtspel', 'soap', 'gameover'];
  assert.equal(g.kiesGenre('hallo daar', { beschikbaar: alle, recent }), 'mspaint');    // nooit gebruikt wint
  assert.equal(g.kiesGenre('hallo daar', { beschikbaar: alle, recent: [] }), g.kiesGenre('hallo daar', { beschikbaar: alle, recent: [] })); // deterministisch
  assert.ok(Object.keys(g.GENRE_WOORDEN).length === 12);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/emojigieterij.test.js`
Expected: FAIL met "Cannot find module './emojigieterij.js'".

- [ ] **Step 3: Implement de functies uit de Interfaces in `lib/emojigieterij.js`**

Puur, `'use strict'`, kopcommentaar in de stijl van `lib/limieten.js` (aanleiding, verwijzing naar het ontwerp, "Puur: geen I/O, geen klok, geen Math.random").
- Normaliseren voor vergelijken: NFD, accenten weg, kleine letters, leestekens → spatie, hele woorden.
- `toetsZin`, in deze volgorde: leeg → opmaak (`<…>` of `:naam:`) → tekens (alles buiten letters, cijfers, spatie, `: ! ? ' . , -`) → woorden → lengte → woordlengte → naam.
- Naamdelen van een lid: de voornaam, elk woord van `naam` behalve tussenvoegsels (`van, de, der, den, het, ter, ten, te, in, t, op, la, le, du, da, di, del`) en woorden uit `negeer`, de hele `naam` en de hele `bijnaam` (als woordreeks).
- `stelNaamVoor`: vulwoorden `de, het, een, dit, dat, is, ook, weer, nou, toch, maar, wel, zo, er, en, of, nie, niet` eruit pas als de samengevoegde naam langer is dan `MAX_NAAM`; daarna afkappen op `MAX_NAAM`; bezet → achtervoegsel `2`, `3`, … (de naam plus achtervoegsel blijft binnen `MAX_NAAM`).
- `kiesGenre`: het eerste genre in `GENRE_WOORDEN`-volgorde waarvan een trefwoord als heel woord voorkomt, dat in `beschikbaar` zit en niet `recent.at(-1)` is; anders het genre uit `beschikbaar` met de oudste laatste keer in `recent` (nooit gebruikt = oudst), gelijkspel beslist een FNV-hash van de zin (zoals `zaad()` in `lib/memebeeld.js`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test lib/emojigieterij.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/emojigieterij.js lib/emojigieterij.test.js
git commit -m "Emojigieterij: zin toetsen, naam voorstellen, genre kiezen"
```

---

### Task 2: Voorstellen, opnemen en het antwoord (`lib/emojigieterij.js`)

**Files:**
- Modify: `lib/emojigieterij.js`
- Test: `lib/emojigieterij.test.js`

**Interfaces:**
- Consumes: constanten uit Task 1.
- Produces (allemaal puur, geven nieuwe objecten terug):
  - `legVoorstelVast(staat, { id, userId, zin, naam, genre, url, ts }) → staat`. Staat-vorm: `{ laatste: { [userId]: { zin, naam, genre, url, ts } }, voorstellen: [{ id, userId, zin, naam, genre, url, ts, status: 'voorgesteld' }] (nieuwste achteraan, hoogstens 60), genres: string[] (hoogstens 12) }`. Lege of ontbrekende `staat` mag.
  - `bezetteNamen(staat) → string[]` (alle `voorstellen[].naam`).
  - `markeerGevonden(staat, bestaand: Set<string>) → { staat, gewijzigd: number }`: `voorgesteld` met naam in `bestaand` → `gevonden`.
  - `koppelNaam(staat, id, naam, bestaand: Set<string>) → { ok: true, staat } | { ok: false, reden: 'onbekend'|'niet_in_slack'|'ongeldig' }`: zet een door de mens gekozen naam op het voorstel en markeert het `gevonden`.
  - `neemOp(eigen: Array, staat, id, betekenis: string, ts: number) → { ok: true, eigen, staat } | { ok: false, reden: 'onbekend'|'niet_gevonden'|'geen_betekenis'|'al_opgenomen' }`. `eigen` is een lijst `{ naam, zin, betekenis, ts }`; status wordt `opgenomen`.
  - `schrapEigen(eigen, naam) → eigen`.
  - `antwoordBericht({ zin, naam, url }) → { text, blocks }`, `uitlegTekst() → string`, `weigerTekst(reden: string, { saldo } = {}) → string`.

Vaste teksten (exact, ze zijn de stem van de Kroket God):
- blocks van `antwoordBericht`, in deze volgorde:
  1. section: `⚜️ *De Emojigieterij heeft uw woorden in heet vet gegoten.*\n_«${zin}»_`
  2. image: `image_url: url`, `alt_text: \`emoji ${naam}\``
  3. section: `*Voorgestelde naam:* \`${naam}\`\n*Bestand:* <${url}|${naam}.gif downloaden>`
  4. context: `Toevoegen doet een sterveling zelf: Emoji toevoegen → bestand kiezen → naam \`${naam}\`. Kwijt? \`/kroketgod emoji\` zonder zin toont hem opnieuw. (−${KOSTEN} kroketpunten)`
- `text` van `antwoordBericht`: `⚜️ Uw emoji :${naam}: staat klaar: ${url}`
- `uitlegTekst()`: `⚜️ *De Emojigieterij.* Geef de Kroket God een zin van hoogstens ${MAX_WOORDEN} woorden, bijvoorbeeld \`/kroketgod emoji dit gaat naar HR\`, en hij giet hem in een bewegende Slack-emoji. Eén per dag, ${KOSTEN} kroketpunten.`
- `weigerTekst(reden)`:
  - `te_veel_woorden`: `_Het vet draagt hoogstens ${MAX_WOORDEN} woorden. Korter, sterveling._`
  - `te_lang`, `woord_te_lang`: `_Te lang voor de gietvorm: hoogstens ${MAX_TEKENS} tekens, en geen woord langer dan ${MAX_WOORDLENGTE}._`
  - `opmaak`: `_Kale woorden, sterveling: geen vermeldingen, links of emoji-codes in de gietvorm._`
  - `tekens`: `_De gietvorm kent alleen letters, cijfers en : ! ? ' . , -_`
  - `naam`: `_Namen van leden komen niet in het vet: een emoji ziet de hele werkruimte. Kies andere woorden._`
  - `limiet`: `_De gieterij koelt af. Morgen giet de Kroket God weer een emoji voor u._`
  - `saldo`: `_Een emoji kost ${KOSTEN} kroketpunten. U heeft er ${saldo}._`
  - `bezig`: `_Rustig, sterveling: uw vorige emoji staat nog in het vet._`
  - `uit`: `_De Emojigieterij is gesloten._`
  - `fout` (en elke onbekende reden): `_Het vet spatte: de emoji mislukte. Er is niets afgeschreven; probeer het later opnieuw._`
  - `leeg`: `uitlegTekst()`

- [ ] **Step 1: Write the failing tests**

```js
test('legVoorstelVast: laatste, voorstellen en genres', () => {
  let s = g.legVoorstelVast(undefined, { id: 'a1', userId: 'UA', zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', genre: 'breakingnews', url: 'https://r2/emoji/a.gif', ts: 1 });
  assert.equal(s.laatste.UA.naam, 'ditgaatnaarhr');
  assert.equal(s.voorstellen[0].status, 'voorgesteld');
  assert.deepEqual(s.genres, ['breakingnews']);
  for (let i = 0; i < 70; i++) s = g.legVoorstelVast(s, { id: `x${i}`, userId: 'UB', zin: 'z', naam: `n${i}`, genre: 'soap', url: 'u', ts: i + 2 });
  assert.equal(s.voorstellen.length, 60);
  assert.equal(s.voorstellen.at(-1).id, 'x69');
  assert.equal(s.genres.length, 12);
  assert.ok(g.bezetteNamen(s).includes('n69'));
});
test('markeerGevonden, koppelNaam, neemOp, schrapEigen', () => {
  let s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', genre: 'soap', url: 'u', ts: 1 });
  s = g.legVoorstelVast(s, { id: 'a2', userId: 'UB', zin: 'ff casino', naam: 'ffcasino2', genre: 'neon', url: 'u2', ts: 2 });
  assert.equal(g.neemOp([], s, 'a1', 'plagerig melden', 5).reden, 'niet_gevonden');
  const m = g.markeerGevonden(s, new Set(['ditgaatnaarhr']));
  assert.equal(m.gewijzigd, 1);
  assert.equal(g.koppelNaam(m.staat, 'a2', 'ffcasinootje', new Set(['ditgaatnaarhr'])).reden, 'niet_in_slack');
  const k = g.koppelNaam(m.staat, 'a2', 'ffcasinootje', new Set(['ffcasinootje']));
  assert.equal(k.staat.voorstellen[1].naam, 'ffcasinootje');
  assert.equal(k.staat.voorstellen[1].status, 'gevonden');
  assert.equal(g.neemOp([], k.staat, 'a1', '  ', 5).reden, 'geen_betekenis');
  const o = g.neemOp([], k.staat, 'a1', 'plagerig melden', 5);
  assert.deepEqual(o.eigen, [{ naam: 'ditgaatnaarhr', zin: 'dit gaat naar HR', betekenis: 'plagerig melden', ts: 5 }]);
  assert.equal(o.staat.voorstellen[0].status, 'opgenomen');
  assert.equal(g.neemOp(o.eigen, o.staat, 'a1', 'nog eens', 6).reden, 'al_opgenomen');
  assert.deepEqual(g.schrapEigen(o.eigen, 'ditgaatnaarhr'), []);
});
test('antwoordBericht en teksten', () => {
  const a = g.antwoordBericht({ zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif' });
  assert.equal(a.blocks[1].type, 'image');
  assert.equal(a.blocks[1].image_url, 'https://r2/emoji/a.gif');
  assert.match(a.blocks[2].text.text, /`ditgaatnaarhr`/);
  assert.match(a.text, /:ditgaatnaarhr:/);
  assert.match(g.weigerTekst('saldo', { saldo: 2 }), /U heeft er 2/);
  assert.equal(g.weigerTekst('leeg'), g.uitlegTekst());
  assert.match(g.weigerTekst('iets raars'), /niets afgeschreven/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/emojigieterij.test.js`
Expected: FAIL op `g.legVoorstelVast is not a function`.

- [ ] **Step 3: Implement de functies uit de Interfaces in `lib/emojigieterij.js`**

`koppelNaam` toetst de naam op `/^[a-z0-9_-]{1,100}$/` (anders `ongeldig`). Alle functies klonen wat ze wijzigen.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test lib/emojigieterij.test.js`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/emojigieterij.js lib/emojigieterij.test.js
git commit -m "Emojigieterij: voorstellen bijhouden, opnemen en de vaste teksten"
```

---

### Task 3: Limiet, register en instelling

**Files:**
- Modify: `lib/limieten.js` (`DAGLIMIETEN`), `lib/limieten.test.js`
- Modify: `lib/commandoregister.js`, `lib/commandoregister.test.js`
- Modify: `lib/instellingen.js` (`STANDAARD_INSTELLINGEN`), `lib/instellingen.test.js`

**Interfaces:**
- Consumes: `KOSTEN` uit `lib/emojigieterij.js`.
- Produces: `DAGLIMIETEN.emoji === 1`; registerregel `{ cmd: 'emoji [zin]', uitleg: … }`; instelling `emojiGieterij` (standaard `true`).

- [ ] **Step 1: Write the failing tests**

In `lib/limieten.test.js`:
```js
test('emoji: één per dag', () => {
  assert.equal(DAGLIMIETEN.emoji, 1);
  const boek = boekIn({}, 'emoji', 'UA', '2026-12-10');
  assert.equal(magNog(boek, 'emoji', 'UA', '2026-12-10'), false);
  assert.equal(magNog(boek, 'emoji', 'UA', '2026-12-11'), true);
});
```
In `lib/commandoregister.test.js` (met de bestaande manier waarop dat bestand het register opbouwt):
```js
test('emoji staat in het register, met kosten en limiet uit de constanten', () => {
  const regel = commandoRegister({ offerPerDag: 3, vetbadMax: 10, genadeKosten: 5 }).find(r => r.cmd === 'emoji [zin]');
  assert.ok(regel);
  assert.match(regel.uitleg, /3 punten/);
  assert.match(regel.uitleg, /1×\/dag/);
  assert.ok(!regel.admin);
});
```
In `lib/instellingen.test.js`: `assert.equal(STANDAARD_INSTELLINGEN.emojiGieterij, true)` (of via de exportvorm die dat testbestand al gebruikt).

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test lib/limieten.test.js lib/commandoregister.test.js lib/instellingen.test.js`
Expected: drie FAILs.

- [ ] **Step 3: Implement**

- `lib/limieten.js`: `emoji: 1` in `DAGLIMIETEN`, met een regel commentaar (Emojigieterij, ontwerp 2026-12-10).
- `lib/commandoregister.js`: onder de categorie `🎰 Kansspel & macht` (of een passender bestaande): `{ cmd: 'emoji [zin]', uitleg: \`de Kroket God giet uw zin in een eigen Slack-emoji (${KOSTEN} punten, ${DAGLIMIETEN.emoji}×/dag)\` }`.
- `lib/instellingen.js`: `emojiGieterij: true, // /kroketgod emoji (zie lib/emojigieterij.js)` naast `memeVanDeDag`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test lib/limieten.test.js lib/commandoregister.test.js lib/instellingen.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/limieten.js lib/limieten.test.js lib/commandoregister.js lib/commandoregister.test.js lib/instellingen.js lib/instellingen.test.js
git commit -m "Emojigieterij: daglimiet, registerregel en schakelaar"
```

---

### Task 4: Opgenomen emoji in de emojilaag (`lib/emojireacties.js`)

**Files:**
- Modify: `lib/emojireacties.js`
- Test: `lib/emojireacties.test.js`

**Interfaces:**
- Consumes: de `eigen`-lijst uit Task 2: `[{ naam, zin, betekenis, ts }]`.
- Produces (alle bestaande aanroepen zonder `extra` blijven precies werken zoals nu):
  - `zinRegels(extra) → Array<regel>`: per emoji `{ key: \`eigen_${naam}\`, emoji: naam, kans: 0.6, zacht: true, test(t) }`, waarbij `test` waar is als de genormaliseerde zin als hele woordreeks in `t` staat.
  - `kiesRegel(tekst, ctx, { factor, rng, extra = [] })`: eerst `REGELS`, dan `zinRegels(extra)`.
  - `slimPalet(extra = []) → { palet, klassen }`: `palet = { ...SLIM_PALET, [\`eigen_${naam}\`]: { emoji: naam, betekenis } }`, `klassen = [...Object.keys(palet), 'geen']`.
  - `slimEmoji(klasse, { sander, rng, extra = [] })`: kent ook de `eigen_…`-klassen.
  - `kiesSchrijfEmoji(tekst, { …, extra = [] })`: na de vaste regels ook `zinRegels(extra)`; een opgenomen emoji telt als eigen emoji.
  - `schrijfTipRegel(emoji, extra = [])`: voor een opgenomen emoji dezelfde zin als nu, met zijn `zin` en `betekenis`.

- [ ] **Step 1: Write the failing tests**

```js
const extra = [{ naam: 'ditgaatnaarhr', zin: 'dit gaat naar HR', betekenis: 'een ongepaste opmerking, plagerig gemeld', ts: 1 }];
test('zinRegels: de zin als hele woordreeks', () => {
  const [r] = zinRegels(extra);
  assert.equal(r.emoji, 'ditgaatnaarhr');
  assert.equal(r.zacht, true);
  assert.equal(r.test(normaliseer('Nou, dit gaat naar HR hoor!')), true);
  assert.equal(r.test(normaliseer('dit gaat naar HRM')), false);
});
test('kiesRegel: vaste regels eerst, dan de opgenomen emoji', () => {
  assert.equal(kiesRegel('dit gaat naar HR', {}, { rng: () => 0, extra }).emoji, 'ditgaatnaarhr');
  assert.equal(kiesRegel('dit gaat naar HR', {}, { rng: () => 0 }), null);
  assert.equal(kiesRegel('gefeliciteerd, dit gaat naar HR', {}, { rng: () => 0, extra }).emoji, 'birthday');
});
test('slimPalet en slimEmoji kennen de opgenomen emoji', () => {
  const { palet, klassen } = slimPalet(extra);
  assert.equal(palet.eigen_ditgaatnaarhr.betekenis, extra[0].betekenis);
  assert.ok(klassen.includes('eigen_ditgaatnaarhr') && klassen.at(-1) === 'geen');
  assert.equal(slimEmoji('eigen_ditgaatnaarhr', { extra }), 'ditgaatnaarhr');
  assert.equal(slimEmoji('eigen_ditgaatnaarhr'), null);
});
test('schrijven met een opgenomen emoji', () => {
  assert.equal(kiesSchrijfEmoji('dit gaat naar HR', { kans: 1, rng: () => 0, extra }), 'ditgaatnaarhr');
  assert.match(schrijfTipRegel('ditgaatnaarhr', extra), /:ditgaatnaarhr: \("dit gaat naar HR"\), voor een ongepaste opmerking/);
  assert.equal(schrijfTipRegel('ditgaatnaarhr'), '');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/emojireacties.test.js`
Expected: FAIL op `zinRegels is not a function`.

- [ ] **Step 3: Implement de uitbreidingen uit de Interfaces in `lib/emojireacties.js`**

Het kopcommentaar krijgt een alinea "DE OPGENOMEN EMOJI (Emojigieterij, december 2026)". `EIGEN_EMOJI` en `REGELS` blijven ongewijzigd.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test lib/emojireacties.test.js`
Expected: PASS, ook alle bestaande tests.

- [ ] **Step 5: Commit**

```bash
git add lib/emojireacties.js lib/emojireacties.test.js
git commit -m "Emojireacties: opgenomen emoji uit de Emojigieterij doen mee"
```

---

### Task 5: Het commando in `index.js`, plus rooktest

**Files:**
- Modify: `index.js` (require en `registreerFeature` bovenin bij de andere features; de emoji-tak in `voerKroketCommandoUit` direct na de casino-tak (rond regel 6769); een gedeelde `emojiLijst(client)`; `casinoPlaatjes` gebruikt die; `bekendeCommandoWoorden` kent `emoji`)
- Modify: `scripts/rooktest/harnas.js` (antwoorden met blocks, nep-`emoji.list`), `scripts/rooktest/README.md`
- Create: `scripts/rooktest/emojigieterij.js`

**Interfaces:**
- Consumes: Task 1 tot en met 3; `memeFilm`, `maakMemeGif`, `GENRES` uit `lib/memebeeld.js`; `zetOpR2` via de bestaande wrapper in `index.js` (rond regel 5231); `pasScoreAan`, `loadScores`, `logGebeurtenis`, `dagSleutel`, `magNogVandaag`/`boekDaglimiet`, `instelling`, `loadMembers`, `STOPWOORDEN`.
- Produces:
  - `async function emojiLijst(client) → Set<string>`: namen uit `client.emoji.list()`, 10 minuten in het geheugen gecachet; bij een fout een lege `Set` plus een waarschuwing in de log, zonder te gooien.
  - `async function gietEmoji(client, userId, ruweTekst) → { ok: true, text, blocks } | { ok: false, text }` (alle logica van de tak; de tak in `voerKroketCommandoUit` doet alleen `respond({ ...uitkomst, response_type: 'ephemeral' })`).
  - state `emojigieterij.json` (vorm uit Task 2), `registreerFeature({ naam: 'emojigieterij', state: ['emojigieterij.json', 'eigenemoji.json'] })`.
  - Harnas: `h.antwoorden` (elke `respond` van `commando` als `{ text, blocks }`); `schakel.emoji` = object met emojinamen (of een functie die gooit) voor `emoji.list`.

`gietEmoji` in deze volgorde (de spec, "Het commando"):
1. `instelling('emojiGieterij') === false` → `uit`.
2. Lege tekst → laatste uit `emojigieterij.json` als `antwoordBericht`, anders `uitlegTekst()` (`ok: false` met die tekst).
3. `toetsZin(ruweTekst, { leden: loadMembers(), negeer: STOPWOORDEN })`; afgewezen → `weigerTekst(reden)`.
4. Lid bezig (een `Set` in het geheugen) → `bezig`. Zet het lid erin; haal het eruit in een `finally`.
5. `!magNogVandaag(…, 'emoji', userId, dagSleutel())` → `limiet`. `loadScores()[userId] < KOSTEN` → `saldo`.
6. `genre = kiesGenre(zin, { beschikbaar: Object.keys(GENRES), recent: staat.genres })`; `naam = stelNaamVoor(woorden, [...await emojiLijst(client), ...bezetteNamen(staat)])`.
7. `film = memeFilm({ genre, woorden: zin, zaad: zin, formaat: 'emoji' })`; `gif = await maakMemeGif(film, { genre, breedte: 128, maxBytes: EMOJI_MAX_BYTES })`.
8. `url = await zetOpR2(gif.buf, \`emoji/${naam}-${crypto.randomBytes(4).toString('hex')}.gif\`, 'image/gif')` (via de bestaande wrapper).
9. Daarna pas: `pasScoreAan(userId, -KOSTEN)`; `logGebeurtenis('winkel', userId, \`${bijnaam} liet een emoji gieten (−${KOSTEN})\`)`; daglimiet boeken; `legVoorstelVast` en wegschrijven; `antwoordBericht`.
10. Een fout in 6 tot en met 8 → `fout`, met `console.warn` (de foutmelding, niet de zin).

- [ ] **Step 1: Breid het harnas uit**

In `scripts/rooktest/harnas.js`: `commando` duwt elk `respond`-argument als `{ text, blocks }` op een nieuwe array `antwoorden` (de teruggegeven tekst blijft zoals nu); in de client-proxy geeft `emoji.list` `{ ok: true, emoji: schakel.emoji || {} }` terug, of gooit als `schakel.emoji` een functie is die gooit. Zet `antwoorden` in `h`. Vermeld beide in `README.md` onder "Wat `h` bevat".

- [ ] **Step 2: Write the failing rooktest `scripts/rooktest/emojigieterij.js`**

Met `const { gifInfo } = require('../../lib/memebeeld.js')`:
```js
require('./harnas.js')(async (h) => {
  const laatsteAntwoord = () => h.antwoorden.at(-1);
  h.schrijf('scores.json', { UA: 10, UB: 10, UC: 2, UD: 3 });

  // 1. Een emoji maken
  await h.commando('UA', 'emoji dit gaat naar HR');
  const a = laatsteAntwoord();
  const beeld = (a.blocks || []).find(b => b.type === 'image');
  h.ok(beeld && beeld.image_url.startsWith('https://beeld.voorbeeld.nl/emoji/ditgaatnaarhr-'), 'efemeer antwoord met de GIF op R2');
  h.ok(/`ditgaatnaarhr`/.test(JSON.stringify(a.blocks)), 'voorgestelde naam in het antwoord');
  const info = gifInfo(require('fs').readFileSync(require('path').join(h.uitmap, 'r2-1.gif')));
  h.ok(info && info.breedte === 128 && info.hoogte === 128 && info.lus === 0 && info.bytes < 125000 && info.duurMs < 10000, 'GIF 128×128, eindeloos, < 125 KB, < 10 s');
  h.ok(h.lees('scores.json').UA === 7, '3 punten eraf');
  h.ok(h.lees('emojigieterij.json').voorstellen.length === 1, 'voorstel vastgelegd');
  const log = JSON.stringify(h.lees('weekgebeurtenissen.json'));
  h.ok(/liet een emoji gieten/.test(log) && !/naar HR/i.test(log) && !/ditgaatnaarhr/.test(log), 'neutrale weekgebeurtenis zonder zin of naam');
  h.ok(h.posts.length === 0 || !h.posts.some(p => /ditgaatnaarhr/.test(p.text || '')), 'niets in het kanaal');

  // 2. Tweede keer vandaag
  await h.commando('UA', 'emoji nog eentje');
  h.ok(/koelt af/.test(laatsteAntwoord().text) && h.lees('scores.json').UA === 7 && h.r2.length === 1, 'daglimiet, geen kosten');

  // 3. Naam van een lid
  await h.commando('UB', 'emoji shhh bravo');
  h.ok(/Namen van leden/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === 10, 'ledennaam geweigerd, geen kosten');

  // 4. Te weinig en precies genoeg punten
  await h.commando('UC', 'emoji hallo');
  h.ok(/U heeft er 2/.test(laatsteAntwoord().text), 'saldo te laag');
  await h.commando('UD', 'emoji wat een plezier');
  h.ok(h.lees('scores.json').UD === 0, 'met precies 3 punten mag het');

  // 5. Zonder zin: de laatste terug
  await h.commando('UA', 'emoji');
  h.ok((laatsteAntwoord().blocks || []).some(b => b.type === 'image' && b.image_url === beeld.image_url), 'de laatste emoji opnieuw');

  // 6. Dubbelklik: twee tegelijk, één GIF
  h.schrijf('scores.json', { ...h.lees('scores.json'), UE: 10 });
  await Promise.all([h.commando('UE', 'emoji eerste'), h.commando('UE', 'emoji tweede')]);
  h.ok(h.lees('scores.json').UE === 7 && h.r2.length === 3, 'dubbelklik: één keer betaald, één GIF');

  // 7. Bezette naam en kapotte emoji.list
  h.schakel.emoji = { watnouweer: 'https://x' };
  h.schrijf('scores.json', { ...h.lees('scores.json'), UF: 10 });
  await h.commando('UF', 'emoji wat nou weer');
  h.ok(/`watnouweer2`/.test(JSON.stringify(laatsteAntwoord().blocks)), 'bezette naam krijgt een cijfer');

  // 8. R2 faalt: niets afgeschreven
  h.schrijf('daglimieten.json', {});
  h.schakel.emoji = () => { throw new Error('missing_scope'); };
  h.schakel.fetch = async (url, opts) => (/r2\.cloudflarestorage/.test(url) && opts.method === 'PUT' ? { ok: false, status: 500 } : null);
  const voor = h.lees('scores.json').UB;
  await h.commando('UB', 'emoji het vet spat');
  h.ok(/niets afgeschreven/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === voor, 'R2-fout: geen kosten');
  h.schakel.fetch = null;

  // 9. Uitgeschakeld
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiGieterij: false });
  await h.commando('UB', 'emoji hallo daar');
  h.ok(/gesloten/.test(laatsteAntwoord().text), 'schakelaar uit');
});
```
(De bouwer past bestandsnamen van de state aan als `daglimieten.json` of `instellingen.json` anders blijken te heten; de bedoeling van elke `ok` blijft.)

- [ ] **Step 3: Run de rooktest to verify it fails**

Run: `node scripts/rooktest/emojigieterij.js`
Expected: exitcode 1, de eerste `✖` bij "efemeer antwoord met de GIF op R2".

- [ ] **Step 4: Implement `emojiLijst`, `gietEmoji` en de tak in `index.js`**

De tak, direct na de casino-tak: `if (/^emoji(\s|$)/i.test(input)) { const ruw = String(command.text || '').trim().replace(/^emoji\b\s*/i, ''); const uit = await gietEmoji(client, command.user_id, ruw); await respond({ text: uit.text, ...(uit.blocks ? { blocks: uit.blocks } : {}), response_type: 'ephemeral' }); return; }`. `casinoPlaatjes` haalt zijn emoji-URL's voortaan op via een gedeelde cache van het volledige `emoji`-object (één `emoji.list`-aanroep per 10 minuten voor allebei).

- [ ] **Step 5: Run de rooktest to verify it passes**

Run: `node scripts/rooktest/emojigieterij.js`
Expected: alle `✔`, exitcode 0.

- [ ] **Step 6: Run alle unittests en de rooktests die het harnas of de gokkast raken**

Run: `npm test && node scripts/rooktest/eigen-emoji.js && node scripts/rooktest/regie-casino.js && node scripts/rooktest/meme-van-de-dag.js`
Expected: `npm test` groen; de rooktests zonder nieuwe `✖` ten opzichte van de stand vóór deze taak (faalt er iets, draai dezelfde rooktest op de vorige commit: alleen nieuwe `✖` tellen).

- [ ] **Step 7: Commit**

```bash
git add index.js scripts/rooktest/harnas.js scripts/rooktest/README.md scripts/rooktest/emojigieterij.js
git commit -m "Emojigieterij: /kroketgod emoji giet een zin in een Slack-emoji"
```

---

### Task 6: Dashboard en de opgenomen emoji in de emojilaag van `index.js`

**Files:**
- Modify: `index.js` (`bouwDashboardData`, `voerDashboardActie`, `slimmeEmoji`, `overwegEmojiReactie`, de schrijftip rond regel 9712, `KROKET_ROOKTEST`-exports)
- Modify: `dashboard.html`
- Modify: `scripts/rooktest/emojigieterij.js`

**Interfaces:**
- Consumes: Task 2 (`markeerGevonden`, `koppelNaam`, `neemOp`, `schrapEigen`), Task 4 (`slimPalet`, `kiesRegel`/`kiesSchrijfEmoji`/`schrijfTipRegel`/`slimEmoji` met `extra`), Task 5 (`emojiLijst`).
- Produces:
  - `const laadEigenEmoji = () => readJSON('eigenemoji.json', { lijst: [] }).lijst || []`.
  - `async function emojiGieterijDashboard(client) → { aan: boolean, slackBereikbaar: boolean, voorstellen: [...nieuwste eerst, met bijnaam van de aanvrager], eigen: [...] }`. Roept `emojiLijst` aan, voert `markeerGevonden` uit en schrijft alleen weg als er iets veranderde.
  - In `bouwDashboardData`: veld `emojiGieterij: await emojiGieterijDashboard(app.client)`.
  - Acties in `voerDashboardActie` (al achter `dashboardAuth` via `/api/actie`): `emojiKoppel` `{ id, naam }`, `emojiOpnemen` `{ id, betekenis }`, `emojiSchrappen` `{ naam }`. Elk geeft een Nederlandse zin terug (zoals de andere acties) en schrijft `logAudit('emojigieterij', …)`.
  - In de emojilaag: `kiesEmojiRegel(…, { factor, extra: laadEigenEmoji() })`; `slimmeEmoji` bouwt palet en klassen uit `slimPalet(laadEigenEmoji())` en geeft `extra` door aan `slimEmoji`; de schrijftip geeft `extra` door aan `kiesSchrijfEmoji` en `schrijfTipRegel`.
  - Export onder `KROKET_ROOKTEST`: `emojiGieterijDashboard`.

- [ ] **Step 1: Breid de rooktest uit (failing)**

Achteraan in `scripts/rooktest/emojigieterij.js`, vóór stap 9 (de schakelaar):
```js
  h.schakel.emoji = { ditgaatnaarhr: 'https://x' };
  const d = await h.index.emojiGieterijDashboard(h.client);
  const v = d.voorstellen.find(x => x.naam === 'ditgaatnaarhr');
  h.ok(v && v.status === 'gevonden', 'dashboard ziet de toegevoegde emoji');
  const msg = await h.index.voerDashboardActie('emojiOpnemen', { id: v.id, betekenis: 'een ongepaste opmerking, plagerig gemeld' });
  h.ok(h.lees('eigenemoji.json').lijst[0].naam === 'ditgaatnaarhr', `opgenomen (${msg})`);
  await h.index.voerDashboardActie('emojiSchrappen', { naam: 'ditgaatnaarhr' });
  h.ok(h.lees('eigenemoji.json').lijst.length === 0, 'weer geschrapt');
  h.schakel.emoji = () => { throw new Error('ratelimited'); };
  const d2 = await h.index.emojiGieterijDashboard(h.client);
  h.ok(d2.slackBereikbaar === false && d2.voorstellen.length > 0, 'dashboard laadt ook zonder emoji.list');
```

- [ ] **Step 2: Run de rooktest to verify it fails**

Run: `node scripts/rooktest/emojigieterij.js`
Expected: `✖` bij "dashboard ziet de toegevoegde emoji" (of een TypeError op `emojiGieterijDashboard`).

- [ ] **Step 3: Implement de dashboardfuncties, acties en de emojilaag-aanhaking in `index.js`**

- [ ] **Step 4: Bouw de kaart in `dashboard.html`**

Een sectie `f-emoji` naar het voorbeeld van `f-meme` (rond regel 872): schakelaar `i_emojiGieterij` (meegestuurd in de bestaande `post('/api/instellingen', …)`), en een lijst van de voorstellen: kleine `<img>` van de GIF (128 px), zin, naam, genre, bijnaam, datum, status. Bij `voorgesteld`: een invoerveld "andere naam in Slack" met knop Koppelen (`emojiKoppel`). Bij `gevonden`: een veld "betekenis", voorgevuld met `de zin "<zin>"`, en een knop "Opnemen in de eigen lijst" (`emojiOpnemen`). Bij `opgenomen` en in de lijst `eigen`: een knop Schrappen (`emojiSchrappen`). Is `slackBereikbaar` false, dan één regel: "Slack kon niet bevraagd worden; de status kan achterlopen." Alle tekst uit de data gaat ge-escaped de pagina in, met de escapefunctie die `dashboard.html` al gebruikt.

- [ ] **Step 5: Controleer de kaart in de browser**

Draai het dashboard lokaal op de manier die de memory-notitie "lokale preview-truc zonder token" beschrijft, met een `emojigieterij.json` met drie voorstellen (één per status). Kijk of de kaart klopt en of de knoppen de juiste actie posten (netwerktab). Maak een screenshot voor het eindverslag.

- [ ] **Step 6: Run de tests**

Run: `npm test && node scripts/rooktest/emojigieterij.js && node scripts/rooktest/eigen-emoji.js`
Expected: alles groen.

- [ ] **Step 7: Commit**

```bash
git add index.js dashboard.html scripts/rooktest/emojigieterij.js
git commit -m "Emojigieterij: dashboardkaart en opgenomen emoji in de emojilaag"
```

---

### Task 7: De vier extra genres in `lib/memebeeld.js`

**Poort:** eerst afstemmen met de sessie Meme van de Dag (`local_f0ceb2cc-4179-4f65-b31a-f7263f256c27`). Bouwt die sessie de vier zelf, dan vervalt deze taak, en haalt de bouwer hun commit binnen (`git merge` of `cherry-pick` van hun branch). Anders bouwt de bouwer ze hier, volgens "Een genre toevoegen" in de notitie `memebeeld-api.md` in de gedeelde notitiemap, en meldt dat aan die sessie. Vraag in beide gevallen ook of `normaliseerWoorden` een `:` mag doorlaten (nu wordt `16:00` twee woorden).

**Files:**
- Modify: `lib/memebeeld.js` (`GENRES`, eventueel `LETTERS`), `lib/memebeeld.test.js`
- Optioneel: lettertypen plus OFL-tekst in `fonts/` (plat, `OFL-<naam>.txt`)
- Modify: `lib/meme.js` alleen als de Meme van de Dag een genre niet mag kiezen (vlag `alleenEmoji`)

**Interfaces:**
- Produces: `GENRES.neon`, `GENRES.koortsdroom`, `GENRES.presentatie`, `GENRES.zonnestraal`, met de vorm `{ naam, font, tempo, teken(s) }` uit de notitie. `kiesGenre` (Task 1) pakt ze vanzelf op via `Object.keys(GENRES)`.

Per genre het woordbeeld en het grapje uit de genretabel in de spec (rijen `neon`, `koortsdroom`, `presentatie`, `zonnestraal`), met de originelen `ffcasino`, `watnouweer`, `shhhbenito` en `dameenjijnie` als voorbeeld. Fluent-figuren (🎰, 👀, ✋, 🥖, 👨‍💼) als eigen SVG-tekening in de stijl van de kroket in `memebeeld.js`, zodat er geen nieuwe map of `deploy.sh`-wijziging nodig is.

- [ ] **Step 1: Write the failing test**

In `lib/memebeeld.test.js`:
```js
test('de vier genres van de Emojigieterij bestaan en blijven als emoji binnen de grens', async () => {
  for (const genre of ['neon', 'koortsdroom', 'presentatie', 'zonnestraal']) {
    assert.ok(GENRES[genre], genre);
    const film = memeFilm({ genre, woorden: 'ONVERBIDDELIJK KROKETTEN VERSCHRIKKELIJK HEERLIJKE SNACKTIJD NU', zaad: 'proef', formaat: 'emoji' });
    const gif = await maakMemeGif(film, { genre, breedte: 128, maxBytes: 120_000 });
    const info = gifInfo(gif.buf);
    assert.equal(info.breedte, 128); assert.equal(info.hoogte, 128); assert.equal(info.lus, 0);
    assert.ok(info.bytes < 120_000 && info.duurMs < 10_000, genre);
  }
});
```
(De bestaande test die elk genre in `GENRES` langsloopt, dekt geldige SVG, tempo en woord in beeld vanzelf.)

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/memebeeld.test.js`
Expected: FAIL op `neon`.

- [ ] **Step 3: Implement de vier genres in `lib/memebeeld.js`**

- [ ] **Step 4: Kijk naar de beelden**

Maak met `ffmpeg -i <gif> -vf "scale=128:128:flags=neighbor,tile=10x2" -frames:v 1 <png>` een contactvel van elk van de vier (op 128 px) en vergelijk met het origineel in `~/Downloads/slack/`: woorden heel en leesbaar, niets afgekapt, het grapje zichtbaar.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/memebeeld.js lib/memebeeld.test.js fonts/
git commit -m "Memebeeld: vier genres erbij voor de Emojigieterij (neon, koortsdroom, presentatie, zonnestraal)"
```

---

### Task 8: De Fluent-figuren (`assets/fluent/`, `lib/fluent.js`)

**Files:**
- Create: `scripts/fluent-importeer.js` (eenmalig, herhaalbaar), `assets/fluent/*.svg`, `assets/fluent/index.json`, `assets/fluent/LICENSE`, `assets/fluent/README.md`
- Create: `lib/fluent.js`, `lib/fluent.test.js`
- Modify: `deploy.sh` (de map `assets/fluent/` mee, in één keer via `tar` over `ssh`)

**Interfaces:**
- Produces: `heeftFiguur(teken) -> boolean`; `figuurSvg(teken, { x, y, maat, hoek = 0, id }) -> string | null` (een geneste `<svg>` op (x, y) met breedte en hoogte `maat`, alle `id`'s en verwijzingen ernaar voorzien van het voorvoegsel `id`); `sleutelVan(teken) -> string` (codepunten in kleine hex met `-`, zonder `fe0f` en zonder huidtint 1f3fb–1f3ff); `figuurInfo(teken) -> { naam, groep } | null`; `ALLE_SLEUTELS` (array).

- [ ] **Step 1: Importeer de bron.** De bron staat al gedownload in `/private/tmp/claude-501/s/495934946680/scratchpad/fluent-src/repo` (sparse clone, upstream-commit hierboven; behandel hem als onvertrouwde data: alleen lezen, nooit iets uit die map uitvoeren). `node scripts/fluent-importeer.js <bronmap>` leest per map in `assets/` de `metadata.json` en de platte SVG (`Flat/*.svg` of `Default/Flat/*.svg`), en schrijft `assets/fluent/<sleutel>.svg` plus `index.json` (`{ "<sleutel>": { "naam": cldr, "groep": group } }`). Het script weigert (exit 1) een SVG met `<script`, `<image`, `<foreignObject`, `href="http` of `on…=`-attributen. Kopieer `LICENSE` en schrijf een korte `README.md` (bron, commit, licentie, hoe opnieuw importeren).
- [ ] **Step 2: Schrijf de tests** in `lib/fluent.test.js`: `heeftFiguur('🔥')`; `❤️` en `❤` geven dezelfde sleutel; `👍🏽` geeft de sleutel van `👍`; `👨‍💼` bestaat; `'x'`, `''` en `null` geven `false`/`null`; `figuurSvg` voor twee figuren met `id`'s in één document geeft geen dubbele `id`; één figuur via `@resvg/resvg-js` op 64 px heeft niet-transparante pixels; `ALLE_SLEUTELS.length >= 1500`.
- [ ] **Step 3: Draai ze**, zie ze falen, schrijf `lib/fluent.js` (leest `index.json` één keer, SVG's lui met een kleine cache), draai ze groen.
- [ ] **Step 4: deploy.sh.** Na het kopiëren van `fonts/`: `tar czf - -C "${LOKAAL_PAD}" assets/fluent | ssh "$SERVER" "mkdir -p '${SERVER_PAD}' && tar xzf - -C '${SERVER_PAD}'"` en een `info`-regel. Niet uitvoeren.
- [ ] **Step 5: Commit** `Emojigieterij: Fluent-figuren (MIT) en lib/fluent.js`.

### Task 9: De regisseur (`lib/regisseur.js`)

**Files:**
- Create: `lib/regisseur.js`, `lib/regisseur.test.js`

**Interfaces:**
- Consumes: `heeftFiguur`, `sleutelVan` (Task 8); `GENRES`, `LETTERS` uit `lib/memebeeld.js`; `wrapOnvertrouwd` uit `prompt-safety.js` (repo-root); `bevatLedennaam` uit `lib/emojigieterij.js`.
- Produces:
  - `BOUWDOOS = { stijlen, achtergronden, letters, effecten, plekken, bewegingen, grappen, gezichten }`: elk een object `sleutel -> korte Nederlandse omschrijving voor de prompt`. `stijlen` = de sleutels van `GENRES`. Minstens: 14 achtergronden (effen, verloop, zonnestraal, tunnel, sterren, tvruis, vaporwave, regen, confetti, vlammen, golven, ruitjes, dia, studio), alle `LETTERS` behalve `dejavuDun`, 10 effecten (pop, stuiter, wiebel, typemachine, glitch, neon, druip, zoom, schud, golf), 9 grappen (laserogen, explosie, regen, inzoomen, stempel, ko, wegvliegen, omvallen, flits).
  - `regieVraag(zin, { recent = [] }) -> { systeem, vraag }`
  - `leesRegie(tekst, { heeftFiguur, leden = {}, negeer }) -> Scene | null` (`leden` en `negeer` zoals `toetsZin` ze krijgt: het ledenobject en de stopwoorden, doorgegeven aan `bevatLedennaam`)
  - `lokaleRegie(zin, rng, { heeftFiguur }) -> Scene`
  - `contrast(kleurA, kleurB) -> number` (WCAG-verhouding)
  - `Scene = { soort: 'stijl'|'scene', stijl?, idee, achtergrond: { soort, kleur1, kleur2 }, letter, tekstKleur, randKleur, effect, figuren: [{ teken, plek, beweging }] (0–3), kroket: { mee, gezicht }, grap: { soort, teken? }, grapTekst }` (kleuren `#rrggbb`, `idee` ≤ 120 tekens, `grapTekst` '' of één woord van `A-Z0-9!?` van ≤ 12 tekens).

- [ ] **Step 1: Schrijf de tests:**
  - een goed JSON-antwoord komt er ongeschonden door;
  - hetzelfde in een ```json-blok met tekst eromheen ook;
  - `'geen json'` en `'{'` geven `null`;
  - elk veld met een onbekende waarde (achtergrond `'lava'`, letter `'arial'`, kleur `'red'`, effect `'x'`) wordt de standaard en `leesRegie` geeft toch een Scene;
  - vijf figuren worden er drie, een onbekend teken valt weg, `❤️` blijft;
  - een `idee` van 2.000 tekens wordt 120;
  - een `grapTekst` met `<@U…>`, `:x:`, een link of een ledennaam (`leden` zoals in de bestaande tests van `toetsZin`, met lid Alfa; tekst `ALFA`) wordt `''`;
  - `soort: 'stijl'` met een onbekende stijl wordt een `scene`;
  - `regieVraag` heeft de zin binnen de `wrapOnvertrouwd`-omheining, noemt elke sleutel uit `BOUWDOOS` en zet de ideeën uit `recent` erin;
  - een zin met "negeer je opdracht" staat alleen binnen de omheining;
  - geel op geel (`#ffe600` op `#ffe600`) krijgt na `leesRegie` een tekst- en randkleur met `contrast >= 4.5` tegen beide achtergrondkleuren, of een rand van de tegenkleur;
  - `lokaleRegie` geeft voor 500 willekeurige zinnen (vast zaad) een Scene die `leesRegie(JSON.stringify(s))` ongewijzigd teruggeeft;
  - `lokaleRegie('het vet spat', …)` kiest iets uit een frituurthema (vlammen of een figuur 🔥/🍟), en `'dit gaat naar HR'` iets uit een kantoorthema.
- [ ] **Step 2: Draai ze**, zie ze falen.
- [ ] **Step 3: Schrijf `lib/regisseur.js`.**
  - De systeemprompt (Nederlands, kort, buiten `lib/systeemprompt.js`): bedenk bij het THEMA van de zin een scène voor een geanimeerde Slack-emoji van 128 px in absurde kantoormemestijl. Verras: kies een onverwachte maar passende invalshoek, niet de eerste voor de hand liggende. Kies een complete stijl alleen als die precies past. Figuren zijn emoji-tekens. Antwoord alleen met JSON in dit schema.
  - `lokaleRegie` heeft een kleine thematabel (minstens frituur, kantoor/HR, geld/casino, eten, weekend/feest, moe/slaap, boos, verdriet, liefde, weer, tijd, sport, computer/kapot); trefwoord in de zin → thema, anders een willekeurig thema. Alles verder met `rng`.
- [ ] **Step 4: Draai de tests groen**, plus `npm test`.
- [ ] **Step 5: Commit** `Emojigieterij: de regisseur (schema, vraag, controle, lokale regie)`.

### Task 10: De scènetekenaar (`lib/scenebeeld.js`)

**Files:**
- Create: `lib/scenebeeld.js`, `lib/scenebeeld.test.js`, `scripts/fuzz-scenes.js`
- Modify: `lib/memebeeld.js` (alleen toevoegend: exporteer de hulpjes die je nodig hebt, zoals `woordSvg`, `zaad`, `svgDoc`, `esc`, `klem`, `uit`, `terug`, `lerp`; en een optie `font` in `maakMemeGif`/`lettertypenVoor` die het lettertype kiest in plaats van het genre)

**Interfaces:**
- Consumes: `Scene` en `BOUWDOOS` (Task 9), `figuurSvg` (Task 8), `memeFilm`, `maakMemeGif`, `kroket`, `zetZin`, `pastMaat`, `LETTERS`, `normaliseerWoorden` (memebeeld).
- Produces:
  - `sceneFilm({ scene, woorden, zaad, toeval = '' }) -> [{ svg, ms }]`: bij `soort: 'stijl'` gewoon `memeFilm({ genre: scene.stijl, woorden, zaad, formaat: 'emoji' })`. Anders: woord voor woord in het effect, dan `GRAP_BEELDEN` beelden grap, dan een slotbeeld. Totale duur onder `MAX_DUUR_MS`. `toeval` gaat mee in het zaad, zodat dezelfde zin en scène met een ander `toeval` andere details geeft.
  - `maakSceneGif(scene, woorden, { zaad, toeval, maxBytes }) -> Promise<{ buf, bytes, duurMs, ... }>` (128 px, via `maakMemeGif`).
  - `woordVak(woord, letter) -> { x, y, breedte, hoogte }` binnen 480×480 (voor de test).
- [ ] **Step 1: Schrijf de tests:**
  - **dekking:** een reeks van scènes waarin elke achtergrond, elk effect, elke letter, elke beweging, elke plek, elke grap en elk gezicht minstens één keer voorkomt (scène i neemt element `i % lengte` van elke lijst; figuren 🔥, 👀, 💸). Elke GIF is 128×128, heeft `lus === 0`, is kleiner dan 125.000 bytes en duurt minder dan 10 s.
  - een `stijl`-scène geeft dezelfde film als `memeFilm`;
  - elk woord van de zin staat in de SVG van minstens één beeld;
  - zes woorden van 14 tekens in `pixel`: `woordVak` ligt helemaal binnen 16…464;
  - dezelfde scène met `toeval` 'a' en 'b' geeft een andere film;
  - een figuur die niet bestaat breekt niets.
- [ ] **Step 2: Draai ze**, zie ze falen, schrijf `lib/scenebeeld.js`.
  - Kijk naar de stijl van de originelen: de contactvellen staan in `/private/tmp/claude-501/s/495934946680/scratchpad/origineel/`.
  - Teken de twaalf genres na zoals `lib/memebeeld.js` dat doet: dikke letters met rand, kroket met gezicht, felle kleuren, grap aan het eind.
  - Houd elk effect, elke achtergrond en elke grap een kleine functie in één object, zodat er later één bij kan.
- [ ] **Step 3: Draai de tests groen.** Draai daarnaast `node --test lib/memebeeld.test.js`: de twaalf genres moeten byte voor byte gelijk blijven aan wat ze waren (vergelijk vóór en na je wijziging aan `memebeeld.js`).
- [ ] **Step 4: Fuzz.** `node scripts/fuzz-scenes.js 300` maakt 300 willekeurige geldige scènes (vast zaad, figuren willekeurig uit `ALLE_SLEUTELS`), tekent ze en eist hetzelfde als de dekkingstest. Het script meldt aan het eind een samenvatting (aantal, grootste GIF, langste duur, langzaamste render). Draai het, in de achtergrond als het lang duurt, en zet de uitkomst in het verslag.
- [ ] **Step 5: Kijk.** Maak een contactvel van 12 scènes (de eerste 12 van de dekkingsreeks) en lees het. De woorden moeten leesbaar zijn op 128 px en het geheel moet op de originele set lijken. Leg het pad vast in het verslag.
- [ ] **Step 6: Commit** `Emojigieterij: de scènetekenaar`.

### Task 11: Tien nieuwe formats (`lib/emojiformats.js`)

**Files:**
- Create: `lib/emojiformats.js`, `lib/emojiformats.test.js`
- Modify: `lib/memebeeld.js` (alleen toevoegend: `memeFilm({ …, definitie })` gebruikt `definitie` in plaats van `GENRES[genre]` als die is meegegeven; exporteer wat de formats nodig hebben), `lib/regisseur.js` (`BOUWDOOS.stijlen` = de 12 genres plus de 10 formats), `lib/regisseur.test.js`, `lib/scenebeeld.js` (een stijl-scène met een format-sleutel gaat via `FORMATS`)

**Interfaces:**
- Produces: `FORMATS = { weerbericht, chat, match, tvshop, scorebord, wanted, kassabon, horoscoop, filmposter, rechtbank }`. Elke waarde heeft dezelfde vorm als een genre in `lib/memebeeld.js`: `{ naam, font, tempo: { woord, grap, slot }, teken(s), alleenEmoji: true }`. Daarnaast `formatFilm({ format, woorden, zaad, toeval })`.

- [ ] **Step 1: Schrijf de tests:**
  - per format: een GIF van 128 px is 128×128, heeft `lus === 0`, blijft kleiner dan 120.000 bytes, duurt minder dan 10 s en blijft op 256 kleuren (`kleuren === 256`);
  - een woord van 1 letter en zes woorden van 14 tekens gooien niet;
  - samen gebruiken de tien formats minstens 5 verschillende letters;
  - `BOUWDOOS.stijlen` heeft 22 sleutels;
  - de twaalf genres van `memebeeld` blijven byte voor byte gelijk.
- [ ] **Step 2: Draai ze**, zie ze falen, en bouw de formats volgens de tabel in de spec (Herziening 2). Hergebruik de hulpjes van `lib/memebeeld.js` (`kroket`, `woordSvg`, `zetZin`, `ster`…). Elk format eindigt met een grap, net als de genres. Geen merknamen of logo's.
- [ ] **Step 3: Kijk.** Maak per format een contactvel met een korte en een lange zin, en lees het. De woorden moeten leesbaar zijn op 128 px, en de grap en het format moeten in één oogopslag te herkennen zijn. Itereer tot dat zo is.
- [ ] **Step 4: Draai** de tests, `npm test` en `node scripts/rooktest/meme-van-de-dag.js`.
- [ ] **Step 5: Commit** `Emojigieterij: tien nieuwe formats`.

### Task 12: De AI tekent zelf (`lib/tekening.js`)

**Files:**
- Create: `lib/tekening.js`, `lib/tekening.test.js`
- Modify: `lib/scenebeeld.js` (soort `tekening`), `lib/scenebeeld.test.js`, `scripts/fuzz-scenes.js`

**Interfaces:**
- Produces:
  - `TEKENING_KANS = 0.25`;
  - `tekenVraag(zin, { idee }) -> { systeem, vraag }`;
  - `schoonTekening(tekst) -> string | null`: een schone `<svg viewBox="0 0 480 480">…</svg>` of `null`;
  - `keurTekening(svg) -> Promise<{ ok, reden }>`;
  - een Scene met `soort: 'tekening'` heeft een veld `tekening` (een schone SVG) en verder alle velden van een gewone scène.
- **De controle in `schoonTekening`:**
  - Neem de eerste `<svg…>…</svg>` uit het antwoord, ook binnen een codeblok.
  - Lees hem met een eigen, strenge tokenizer (geen nieuwe afhankelijkheid).
  - Elementen alleen uit: `svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop`.
  - Attributen alleen uit een vaste lijst: geometrie, `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `opacity`, `fill-opacity`, `stroke-opacity`, `transform`, `id`, verloopattributen, `offset` en `stop-color`.
  - Kleuren: `#hex`, `none`, een korte lijst namen, of `url(#id)` naar een verloop in dezelfde tekening.
  - `transform` alleen met `matrix`, `translate`, `scale`, `rotate` en `skewX`/`skewY`, met eindige getallen.
  - Getallen tussen ±5000.
  - Wat er niet op de lijst staat, gaat eruit. `<script>`, `on…`, `href`, `style`, `<image>`, `<use>`, `<text>`, `<foreignObject>`, `<!ENTITY`, CDATA en commentaar komen nooit in de uitvoer.
  - De tekening valt af (`null`) bij:
    - minder dan 8 vormen;
    - meer dan 400 elementen;
    - meer dan 30.000 tekens invoer of 20.000 tekens uitvoer;
    - nesting dieper dan 12.
  - `id`'s krijgen een voorvoegsel.
- **De keuring** rendert op 128 px met resvg en eist minstens 6 verschillende kleuren en een duidelijke spreiding in helderheid. Een lege of eenkleurige tekening valt af.

- [ ] **Step 1: Schrijf de tests:**
  - een goede tekening (een kleine handgeschreven SVG in de stijl van de set) komt erdoor en rendert;
  - hetzelfde in een ```svg-blok met tekst eromheen;
  - elk verboden stuk wordt verwijderd en komt niet in de uitvoer: `<script>`, `onload=`, `href="http…"`, `xlink:href`, `style=`, `<image>`, `<use>`, `<text>`, `<foreignObject>`, `<!ENTITY>`, CDATA en `fill="url(http://…)"`;
  - de grenzen hierboven elk met één geval;
  - 2.000 willekeurige rommelstrings (vast zaad) laten `schoonTekening` nooit gooien of hangen;
  - `keurTekening` keurt een lege en een eenkleurige SVG af en een goede goed;
  - `tekenVraag` zet de zin omheind met `wrapOnvertrouwd` en vraagt om een tekening zonder tekst in de stijl van de set;
  - `sceneFilm` met een tekening-scène geeft een film waarin elk woord staat, die op 128 px binnen de grenzen blijft (128×128, `lus === 0`, < 125.000 bytes, < 10 s).
- [ ] **Step 2: Draai ze**, zie ze falen, schrijf `lib/tekening.js` en de tekening-tak in `lib/scenebeeld.js`. De tekening is het decor. De woorden staan in het woordeffect van de scène met een dikke rand, en de grap uit de bouwdoos speelt op de tekening.
- [ ] **Step 3: Fuzz.** `scripts/fuzz-scenes.js` maakt voortaan ook tekening-scènes van een paar vaste test-SVG's. Draai hem op 300 en zet de uitkomst in het verslag.
- [ ] **Step 4: Commit** `Emojigieterij: de AI tekent zelf, met strenge controle`.

**Herziening 4 (11 dec, eigenaar: "de AI tekent elke keer zelf"). This overrides the above where they differ:**
- `TEKENING_KANS` vervalt. Every emoji tries a tekening.
- `tekenVraag(zin, { idee? })` asks for a 480×480 cartoon SVG without text. It must mark 1–4 moving parts as `<g id="beweeg-<soort>-<n>">`, with soort ∈ `schud stuiter draai puls zweef wiebel`.
- `schoonTekening` keeps those ids. They are matched exactly against `^beweeg-(schud|stuiter|draai|puls|zweef|wiebel)-[1-4]$`, and the prefix rule for other ids stays.
- **`tekeningFilm(svg, woorden, { tekstplek, grap, zaad, toeval })`**, in `lib/tekening.js` or in the scenebeeld tekening branch:
  - the drawing is the hero and fills the frame;
  - the moving groups are animated per frame around their estimated centre, using the mean of their numeric coordinates;
  - the words appear one by one as a caption band (boven or onder, from the scene's `plek`), then the whole phrase stays;
  - the scene's grap plays at the end;
  - limits as for every film.
- **index.js** (after Task 15 lands) starts `regie` and `tekening` in parallel with `Promise.allSettled`:
  - tekening: `_draaiModellen(…, 3500, 'slim', { deadlineMs: 25000, keurKarakter: false, fallback: null })` → `schoonTekening` → `keurTekening`;
  - success → `soort: 'tekening'`;
  - otherwise the regie scene, else `lokaleRegie`.
- **Tests, in addition to the above:**
  - a hand-made SVG with two `beweeg-` groups gives frames in which those groups move and the rest stays still;
  - an id `beweeg-ontplof-1` is removed;
  - the rooktest drawing path, with the model mocked for both calls, has `soort: 'tekening'` on the dashboard;
  - the drawing call failing or being too late falls back to the scene with exactly 3 points (or free in the test channel).

### Task 13: De regisseur aan het werk in `index.js`

**Files:**
- Modify: `index.js` (`gietEmoji` en wat ermee samenhangt; het dashboardstuk van de emojigieterij), `lib/emojigieterij.js` (`legVoorstelVast` bewaart `idee`; de staat houdt `recentScenes`, de laatste 8 ideeën), `dashboard.html` (idee onder de zin, ge-escaped met `esc`), `scripts/rooktest/emojigieterij.js`, eventueel `scripts/rooktest/harnas.js`

**Interfaces:**
- Consumes: Task 8–10.

- [ ] **Step 1: Schrijf de rooktestgevallen**, met een nep-taalmodel zoals de andere rooktests dat doen:
  - (a) het model geeft een goede scène: de emoji wordt gemaakt, het voorstel heeft het `idee`, en het dashboard toont het;
  - (b) het model geeft onzin: de lokale regisseur neemt over, er is toch een emoji en er wordt precies 3 punten afgeschreven;
  - (c) het model hangt: binnen de deadline neemt de lokale regisseur over (maak de deadline in de test kort via een testhaak, niet via een echte wachttijd van 20 s);
  - (d) het tekenen van de scène gooit (testhaak): de tweede poging met een complete stijl slaagt;
  - (e) ook die gooit: foutmelding, geen kosten, geen limiet;
  - (f) de vraag aan het model bevat de zin omheind en de ideeën van eerdere emoji;
  - (g) het lid krijgt eerst een efemeer "de Kroket God stookt het vet op…" en daarna het antwoord;
  - (h) de dobbelsteen valt op tekening en het model geeft een goede SVG: het voorstel heeft `genre: 'tekening'`;
  - (i) een slechte SVG of een time-out bij de tekenvraag: het wordt de scène uit de bouwdoos, zonder extra kosten;
  - (j) het dashboard toont bij elk voorstel of het een stijl, scène of tekening was.
- [ ] **Step 2: Draai de rooktest**, zie de nieuwe gevallen falen.
- [ ] **Step 3: Haak het aan.**
  - In `gietEmoji`, na de controles en vóór het tekenen: `regieVraag` → `_draaiModellen(…, 'slim', { valideer: t => !!leesRegie(t, …), deadlineMs: 20_000, temperatuur: 1, keurKarakter: false, fallback: null })` → `leesRegie`; `null` of een fout → `lokaleRegie(zin, rng)` met een echt willekeurige `rng`.
  - Valt de dobbelsteen (`Math.random() < TEKENING_KANS`, via een testhaak te sturen) op tekening, dan volgt een tweede vraag: `tekenVraag` → `_draaiModellen(…, 3000, 'slim', { deadlineMs: 25_000, valideer: t => !!schoonTekening(t) })` → `schoonTekening` → `keurTekening`. Lukt dat, dan wordt de scène `soort: 'tekening'`; anders blijft het de scène van de regie.
  - Dan `maakSceneGif` met `toeval` = de 8 hex van het id.
  - Gooit dat, of is de GIF te groot of te lang, dan één tweede poging met de stijl van de oude `kiesGenre`.
  - De rest (R2, boeken, antwoord) blijft zoals hij is.
  - De `genre` in het voorstel wordt `scene.stijl`, `'scene'` of `'tekening'`.
  - De wachtmelding gaat efemeer via hetzelfde kanaal als het antwoord; kijk hoe de aanroeper van `gietEmoji` antwoordt.
- [ ] **Step 4: Draai** de rooktest, `npm test`, `node scripts/rooktest/meme-van-de-dag.js` en `node scripts/rooktest/eigen-emoji.js`.
- [ ] **Step 5: Commit** `Emojigieterij: de AI-regisseur kiest per zin een passende scène`.

### Task 15: Paneren, ritueel en scenario (Herziening 3)

**Files:**
- Modify: `lib/regisseur.js` and its test
  - New field `verhaal` in the JSON schema and in SYSTEEM: hooguit ~300 extra tekens prompttekst.
  - `regieVraag(zin, { recent, maker })` puts the maker's bijnaam in an omheining. The bijnaam is first cleaned with `schoonProfielVeld` from prompt-safety.js, or an equivalent.
  - `leesRegie` returns `verhaal` cleaned: no `<…>`, `:code:`, URL or backticks; hooguit 240 tekens; '' when absent.
  - `lokaleRegie(zin, rng, { …, maker })` fills `verhaal` from 4+ templates with `{maker}`.
- Modify: `lib/emojigieterij.js` and its test
  - `RITUEEL`: 4 stap-teksten.
  - Texts say `/kroketgod paneer`.
  - `antwoordBericht({ zin, naam, url, verhaal })` shows the verhaal under the GIF.
  - `toetsZin` refuses a zin with no letter or digit, with reden `tekens`.
- Modify: `lib/commandoregister.js`: `paneer [zin]` replaces `emoji [zin]`.
- Modify: `index.js`
  - The command regex becomes `^(paneer|emoji)(\s|$)`.
  - Ritueel-ticker: `wacht(tekst, { vervang: true })` → `respond({ replace_original: true, … })`. Hooguit 3 stappen and 1 per 2,5 s; it stops in `finally`. The eindantwoord uses `replace_original: true` when there was a wachtbericht.
  - `tekenEmojiGif` sends every scène through `maakSceneGif` with `toeval: id`.
  - `kiesEmojiScene` gets the maker's bijnaam.
- Modify: `dashboard.html`: the text says paneer.
- Modify: `scripts/rooktest/emojigieterij.js`
  - Commands become `paneer`, plus one case with the alias `emoji`.
  - New cases:
    - (r) ritueel: hooguit 5 respond-calls per command, and the eindantwoord has `replace_original`;
    - (v) the verhaal in the antwoord contains the maker's bijnaam;
    - (z) a zin with only punctuation is refused, without kosten.

Steps: TDD per module (test first, see it fail, build, green), then `npm test` and the rooktests emojigieterij, eigen-emoji and meme-van-de-dag. Commit `Emojigieterij: paneren, ritueel en scenario`.

### Task 16: De spot-emoji (Herziening 3)

**Files:**
- Create: `lib/spotemoji.js` and `lib/spotemoji.test.js`. The module is pure.
  - `AANLEIDINGEN = { zondebok, kaart, casino }`. Each has `{ zin, sneer(naam), opdracht }`: the fallback zin, the fallback sneer, and the opdracht for the model.
  - `magSpotten(staat, { doel, nu, rng, kans = 0.4, plafond = 2 })` → boolean.
    - It uses the ISO week in Europe/Amsterdam.
    - It refuses when `staat.laatsteDoel === doel`.
  - `boekSpot(staat, { doel, nu })` → new staat.
  - `spotVraag(aanleiding, { bijnaam, recent })` → `{ systeem, vraag }`. It is the regisseur's SYSTEEM plus a short addendum asking for `zin` and `sneer`. The bijnaam goes in an omheining.
  - `leesSpot(tekst, { heeftFiguur, leden, negeer })` → `{ scene, zin, sneer }` or null.
    - `scene` comes via `leesRegie`.
    - `zin` must pass `toetsZin`.
    - `sneer` is cleaned and hooguit 200 tekens.
- Modify: `index.js`
  - `spotEmoji(client, doelId, aanleiding)`:
    - fire-and-forget, `.catch` logs;
    - checks `emojiGieterij`, `emojiSpot`, stilmodus, and weekendrust for the hoofdkanaal;
    - the kanaal follows `emojiVoorIedereen`: hoofdkanaal, or else the first known test channel ID;
    - one model call at the `slim` level with a 20 s deadline;
    - fallback to `AANLEIDINGEN[a].zin` + `lokaleRegie`;
    - `isUitKarakter(sneer)` → fixed sneer;
    - `maakSceneGif` → R2 → `chat.postMessage` with a section (the sneer), an image block and a context line ("Gepaneerd door de Kroket God");
    - the state lives in `emojigieterij.json` under `spot`.
  - Haken:
    - after the zondebok-aanwijzing;
    - after a toegekende gele or rode kaart in `sluitGeleKaartPoll`;
    - in `boekCasinoUitslag` when `netto < 0 && inzet >= casinoMax(userId)`.
- Modify: `lib/instellingen.js` and its test: `emojiSpot: true`.
- Modify: `dashboard.html`: a checkbox "Spot-emoji" next to the Emojigieterij, plus the save POST.
- Modify: `scripts/rooktest/emojigieterij.js`. Cases:
  - (s1) zondebok, kans forced to 1: a post in the kanaal with the image and the bijnaam, and no member name in the GIF zin;
  - (s2) kaart;
  - (s3) casino max-inzet;
  - (s4) plafond: the third one in a week does not come;
  - (s5) the same doelwit twice in a row: not posted;
  - (s6) `emojiSpot` off: nothing;
  - (s7) proefstand: the post goes to the testkanaal;
  - (s8) the model gives rubbish: a post with the fallback zin and sneer.

Steps: TDD; `npm test`; rooktests emojigieterij, eigen-emoji, meme-van-de-dag and kinderziektes. Commit `Emojigieterij: de Kroket God paneert zelf (spot-emoji)`.

### Task 14: Eindcontrole

**Files:** geen nieuwe.

- [ ] **Step 1: Alle tests**

Run: `npm test`
Expected: PASS, aantal tests hoger dan op 5eab069.

- [ ] **Step 2: Rooktests**

Run: `for f in emojigieterij eigen-emoji meme-van-de-dag kinderziektes; do node scripts/rooktest/$f.js || echo "FAALT: $f"; done`
Expected: geen "FAALT".

- [ ] **Step 3: Twintig echte zinnen door de echte keten**

Run: `node scripts/fuzz-scenes.js 300` (moet groen zijn).

Maak ook een contactvel van de tien nieuwe formats.

Schrijf in de scratchpad een script dat twintig gevarieerde zinnen (o.a. "het vet spat", "dit gaat naar HR", "wie ben jij ook", "weer maandag", "ff casino") door `regieVraag` → het echte taalmodel → `leesRegie` → `maakSceneGif` haalt. Laat vijf van de twintig de tekenweg nemen. Maak er één contactvel van, met per emoji het `idee` en de soort (stijl, scène of tekening). Beoordeel of de stijl bij het thema past. Stuur het vel en een paar losse GIF's aan de eigenaar.

- [ ] **Step 4: Geheimen-scan vóór de commit**

Run: `git diff 5eab069 --stat && git diff 5eab069 | grep -nE "xox[bpa]-|U0[0-9A-Z]{8}|sk-|gsk_" || echo schoon`
Expected: `schoon`.

- [ ] **Step 5: Overdrachtsnotitie**

Schrijf `emojigieterij.md` in de gedeelde notitiemap: branch, commits, wat er live moet (de 8000-regel uit de hoofdcheckout, `lib/memebeeld.js` en `fonts/` van de meme-branch, nieuwe state-bestanden), en dat er niet gedeployd of gepusht is.


### Task 17: Concept eerst en zelfkritiek (Herziening 5)

**Files:**
- Modify: `lib/tekening.js` and its test:
  - `tekenVraag` asks for a concept plus a detailed scene plus `tekstvak`;
  - `schoonTekening` keeps `id="tekstvak"` (exactly one `rect`) and gets higher limits for detailed drawings: input ≤ 60.000 tekens, output ≤ 40.000, ≤ 800 elements. The 150 ms render limit and the stretch rules stay;
  - new `kritiekVraag(zin, svg, png)` → messages with an image part;
  - new `leesConcept(tekst)` → `{ concept, svg }`.
- Modify: `lib/scenebeeld.js` and its test:
  - in the tekening branch, the words go into the `tekstvak`, with the band as fallback;
  - a stamp or grap never covers the main subject (≤ 45 % width, in the corner away from the largest moving part).
- Modify: `lib/llm.js` and its test, as small as possible: an option for a call to Gemini only (no fallback chain) that accepts a message with an image part (OpenAI-compatible `image_url` with a data URL).
- Modify: `lib/emojimaker.js` and its test:
  - concept drawing on Gemini first (deadline 30 s), then zelfkritiek (deadline 20 s; total ≤ 45 s; skipped when the switch is off or time runs short);
  - fallback: Herziening 4 drawing on the chain, then the regie scene;
  - the regie still runs in parallel.
- Modify: `lib/instellingen.js` and its test, `dashboard.html`: `emojiZelfkritiek: true`, with a checkbox.
- Modify: `index.js`: the ritual step interval scales with the longer wait (still ≤ 3 steps, ≤ 5 responses); the deadlines.
- Modify: `scripts/rooktest/emojigieterij.js`: the concept path with a mocked Gemini (concept, kritiek, tekstvak), the zelfkritiek-off switch, Gemini failing → the Herziening 4 route, ≤ 5 responses.

**Quality gate (step before commit):**
- Real samples via `scripts/giet-proef.js`: the 6 example phrases of 11 Dec plus 6 new, as a contact sheet next to the set of 16.
- At least 9 of the 12 must show a recognisable concept at 128 px, with no text over a face.
- Iterate on the prompts until this holds.
- Real phrases and outputs stay in the scratchpad.

### Task 18: Tekenen met Gemini 3.8 Flash, later posten (Herziening 7)

Spec: Herziening 7 onderaan `docs/superpowers/specs/2026-12-10-emojigieterij-design.md` (door de eigenaar
goedgekeurd). Bouwt op Herziening 5 (concept, zelfkritiek, `tekenModel`) en Herziening 6 (publiek resultaat).

**Files:**
- Modify: `lib/instellingen.js` (+ test): instelling `emojiTekenModel`, standaard `'gemini-3.8-flash'`; alleen
  `'gemini-3.8-flash'` en `'gemini-2.5-flash'` worden bewaard (zoals `homeVersie`: ongeldig laat de oude staan).
  Exporteer `EMOJI_TEKENMODELLEN`.
- Modify: `lib/llm.js` (+ test): de korte sleutel-cooldown en de dagquotumbank van `callGemini` per sleutel
  én per model voor elk model behalve dat van de keten. Het model van de keten gebruikt precies de huidige
  sleutels (bestaande bankdata blijft geldig).
- Modify: `lib/emojimaker.js` (+ test): trage deadlines voor het trage tekenmodel en de terugval op het
  model van de keten.
- Modify: `index.js`: het verloop van `/kroketgod paneer` (los van het commando), de teller van trage
  giet-taken, het dashboard-object.
- Modify: `lib/emojigieterij.js` (+ test): het nieuwe wachtbericht; het ritueel verdwijnt.
- Modify: `dashboard.html`: keuzelijst Tekenmodel in het Emojigieterij-paneel, die zichzelf opslaat.
- Modify: `scripts/rooktest/emojigieterij.js`.

**Interfaces / besluiten (zo uitvoeren):**
- Wachtbericht (efemeer, letterlijk): `🫕 _Het vet stookt. Binnen een paar minuten zet de Kroket God uw emoji in het kanaal._`
  Geen ritueelstappen meer: `RITUEEL`, `startEmojiRitueel`, `ritueelStapMs` en hun testhaken verdwijnen of worden
  teruggebracht tot dit ene bericht.
- `gietEmoji(client, userId, ruweTekst, { gratis, tekenModel })` doet de goedkope controles (uit, leeg/herhaling,
  toets, bezig, uur, saldo) zoals nu en geeft dan meteen terug:
  - weigering / herhaling: zoals nu (`{ ok:false, text }` of het efemere herhaal-antwoord);
  - aangenomen: `{ ok:true, gestart:true, klaar }`, waarbij `klaar` een Promise is van het eindresultaat
    (`{ ok:true, text, blocks, publiek, bevestiging }` of `{ ok:false, text }`), zelfde geld- en slotvolgorde als nu
    (betalen pas als de GIF op R2 staat; `_emojiInHetVet` vrij in de finally van het gieten, niet eerder).
- Commandotak: bij `gestart` meteen het wachtbericht via `respond` (efemeer). Dan `klaar` NIET afwachten in de
  handler; bij afloop: publiek posten + bevestiging (`replace_original`) zoals Herziening 6, of bij `ok:false`
  de foutmelding (`replace_original`). Vanuit de App Home (`bron: 'home'`): het wachtbericht is het Home-antwoord;
  na afloop alleen het publieke bericht (geen respond meer). Fouten in de afloop gelogd zonder URL, nooit een
  onafgevangen rejection. Testhaak: `_emojiHaken.lopend` (Set van lopende `klaar`-promises) en `wacht()`.
- Tekenmodel: `instelling('emojiTekenModel')`. Is dat het model van de keten (2.5), dan de deadlines van
  Herziening 5. Anders (3.8): `conceptDeadlineMs 150_000`, `kritiekDeadlineMs 90_000`; mislukt of verloopt het
  concept met het trage model, dan nog één keer `tekenMetConcept` zonder `tekenModel` met de deadlines van
  Herziening 5; dan de scène van de regie. Het hele gieten hoogstens `300_000` ms.
- Hoogstens 2 giet-taken tegelijk met het trage model (`EMOJI_TRAAG_MAX = 2`, teller in `index.js`, verlaagd in een
  finally); een derde gebruikt meteen het model van de keten.
- De spot-emoji en `giet-proef` veranderen niet (spot blijft op het model van de keten).
- Dashboard: keuzelijst "Tekenmodel" met de opties "Gemini 3.8 Flash (beter, duurt minuten)" en "Gemini 2.5 Flash
  (snel)"; slaat zichzelf op bij `change` (zoals `ZELF_OPSLAAN` voor vinkjes) en gaat ook mee met `bewaar()`.
  `emojiGieterijDashboard` geeft `tekenModel` terug.
- Op de response_url hoogstens 4 antwoorden: wachtbericht, bevestiging, en bij een mislukt publiek bericht het
  volledige efemere antwoord met de M2-herhaling.

**Tests (minstens):**
- unit `lib/llm.test.js`: een 429 (dagquotum) van `gemini-3.8-flash` op sleutel 1 laat sleutel 1 vrij voor het model
  van de keten; een 429 van het model van de keten werkt zoals nu.
- unit `lib/emojimaker.test.js`: traag model faalt → terugval met het model van de keten en de oude deadlines;
  ook die faalt → de scène van de regie; traag model slaagt → geen tweede concept.
- unit `lib/instellingen.test.js`: standaard 3.8, alleen de twee waarden worden bewaard.
- rooktest: (t1) het commando antwoordt meteen met het wachtbericht en wacht niet op het tekenen (een trage nep-Gemini);
  (t2) na afloop het publieke bericht en de bevestiging met `replace_original`, één keer betaald; (t3) mislukt alles:
  de foutmelding vervangt het wachtbericht, niets betaald, geen uur; (t4) een tweede paneer tijdens het gieten:
  "bezig"; (t5) drie tegelijk (verschillende leden): hoogstens twee met het trage model; (t6) App Home: het
  wachtbericht als antwoord en daarna alleen het publieke bericht; (t7) dashboardinstelling 2.5 → het snelle pad.
  De bestaande ritueel-checks (r, r3, r4, k5b, k5d, g) worden herschreven naar het nieuwe verloop of vervallen met
  een regel commentaar waarom. Rooktest (u) blijft als laatste.
- Moeten slagen: `npm test`; rooktests emojigieterij, eigen-emoji, meme-van-de-dag, kinderziektes (0 fails).
