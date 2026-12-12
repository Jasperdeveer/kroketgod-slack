# De Kroketgod zonder Slack: bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dezelfde bot draait in stand `slack` (Slack is de bron, de app spiegelt) of in stand `app` (helemaal zonder Slack), met één gedeeld kanaal, inloggen met passkeys en een PWA die als echte app voelt.

**Architecture:**
- **Eigen kanaalopslag.** `kanaal/` bevat dagbestanden met een gedeelde `ts`.
- **Spiegel in stand `slack`.** Een schrijfpunt op `WebClient.prototype.apiCall`, plus Bolt-middleware vóór `ignoreSelf` en herstelrondes.
- **Stand `app`.** Een eigen client met dezelfde Web API-methodes, en een `LokaleApp` met dezelfde registratie-API als Bolt.
- **Handlers in `index.js` blijven ongewijzigd.** De app-server van fase 1 krijgt een kanaal-API, passkey-login en push.

**Tech Stack:** Node 20 CommonJS, @slack/bolt 4.7.2 (@slack/web-api 7.15.2), `node --test`, `@simplewebauthn/server` 13.3.3, `web-push` 4.0.0, vanilla JS/CSS PWA in `app/` (geen bouwstap).

**Spec:** `docs/superpowers/specs/2026-12-11-zonder-slack-design.md`. Die bouwt voort op `docs/superpowers/specs/2026-12-04-iphone-app-design.md` (fase 1). Lees bij twijfel de spec. Daarin staat waarom.

## Global Constraints

**Werkplek en veiligheid**
- Werk alleen in de worktree `/Users/jasperdeveer/Projects/kroketgod slack/.claude/worktrees/iphone-app`, op branch `zonder-slack`. Raak de hoofdcheckout nooit aan.
- Niet deployen, niet pushen, geen SSH en geen echte Slack-aanroepen. Gebruik geen `git stash` zonder tag.
- Start `index.js` nooit, behalve via het harnas (`scripts/rooktest/harnas.js`) of `scripts/appmodus-proef.js`. Beide forceren `KROKET_MODUS=app` of nep-Slack.
- De repo is **publiek**: geen tokens, echte namen of echte Slack-ID's in tests, seeds of scripts. De vaste ID's die al in `index.js` staan, mogen blijven.
- `npm test` moet na elke taak volledig groen zijn. Bestaande rooktests (`node scripts/rooktest/<naam>.js`) blijven werken.

**Afhankelijkheden**
- Alleen deze nieuwe runtime-dependencies, exact vastgezet: `"@simplewebauthn/server": "13.3.3"` en `"web-push": "4.0.0"`.
- `emoji-datasource` mag alleen tijdelijk (`npm i --no-save`) worden gebruikt om `app/emoji-namen.json` te genereren.

**Standen**
- Stand: `kanaalModus` is `'slack'` (standaard) of `'app'`. `KROKET_MODUS` gaat voor de instelling.
- Ontbreken `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` én `SLACK_SIGNING_SECRET` alle drie (leeg telt als ontbrekend), dan is de stand `app`. Ontbreken er één of twee, dan blijft de stand wat `KROKET_MODUS`/`kanaalModus` zegt; in stand `slack` stopt de bot dan zoals vroeger met `exit 1` op de ontbrekende variabelen (een halve config schakelt nooit stil naar `app`). In stand `app` wordt `@slack/bolt`'s `App` niet aangemaakt.
- `SLACK_CHANNEL_ID` blijft de kanaal-ID. In stand `app` komt hij uit de omgeving, anders uit `kanaal/meta.json` `kanaalId`. Ontbreken beide, dan stopt de bot met `exit 1` en de melding `Geen kanaal-ID: zet SLACK_CHANNEL_ID.`
- De logregel bij het opstarten is exact `Stand: app, zonder Slack` of `Stand: slack`.

**Opslag**
- Dagbestanden: `kanaal/<JJJJ-MM-DD>.json` (de UTC-datum van de seconden van de `ts`). Verder `kanaal/meta.json`, `kanaal/bestanden/<id>`, `kanaal/emoji/<naam>.<ext>` en `kanaal/avatars/<userId>.jpg`.
- Een `ts` heeft altijd de vorm `/^\d{10}\.\d{6}$/`. Een lokale `ts` is altijd groter dan elke bekende `ts`. Vergelijk numeriek, niet als tekst.
- 14 dagen in het geheugen, 50 berichten per pagina.

**Grenzen**
- 4.000 tekens per bericht, 20 berichten per minuut per lid, 10 foto's per uur per lid.
- Bestanden tot 10 MB. Foto's: jpeg, png, gif of webp, herkend aan de eerste bytes. Geen SVG.
- Emoji in de kluis: png of gif tot 128 KB, met een naam die past op `/^[a-z0-9_+-]{1,64}$/`.

**Spiegel**
- Herstel bij elke start in stand `slack` vanaf de laatste gespiegelde Slack-`ts`, daarna elke 10 minuten de laatste 3 uur.
- Hoogstens één `conversations.history`-aanroep per minuut voor herstel en import samen. `Retry-After` wordt gevolgd.
- Elke dag om 04:30 (Amsterdam): leden, emoji en avatars.

**Inloggen**
- Een uitnodiging is 7 dagen geldig, werkt één keer en wordt bewaard als sha256. Het geheim staat in `#`.
- Een challenge vervalt na 5 minuten.
- Hoogstens 10 pogingen per uur per IP (IPv6 per /64) op `welkom`/`login`.
- De RP-ID is de hostnaam van `APP_BASIS_URL`. `userVerification: 'required'`, met vindbare sleutels (`residentKey: 'required'`).

**Leden zonder Slack**
- ID `UKG` plus 8 tekens `[A-Z0-9]`, gecontroleerd op botsingen.
- Alleen aan te maken in stand `app`. "Terug naar Slack" is geblokkeerd zolang zulke leden bestaan.

**Push**
- Hoogstens 3 per lid per dag. Niets tussen 22:00 en 08:00 Europe/Amsterdam, en niets nagestuurd.
- Soorten: `persoonlijk`, `winst` en `weekvijand`. Bij `persoonlijk` en geheim is de tekst exact `De Kroket God heeft iets voor u`.

**Live**
- SSE-hartslag elke 25 seconden. De app valt terug op vragen elke 5 seconden, alleen als hij zichtbaar is.

**Bereikbaarheid (spec §13)**
- De app-server staat achter een Cloudflare Tunnel: `cloudflared` in `compose.yml`, profiel `tempel`. Poort 3002 is op de host alleen `127.0.0.1`.
- Elk antwoord van de app-server, ook een fout of 404, heeft een expliciete `Cache-Control`:
  - `private, no-store`: alles achter een sessie of van een lid (API, `stroom`, bestanden, avatars, postvak)
  - `no-cache`: de app-schil (`/app/`, `index.html`, `sw.js`, manifest)
  - `public, max-age=86400`: alleen openbare, vaste bestanden (lettertypen, iconen, `/app/emoji/<naam>`)
- Het IP van de bezoeker: `CF-Connecting-IP`, anders het laatste adres in `X-Forwarded-For`, anders `req.socket.remoteAddress`.

**Tekst en uiterlijk**
- Alle tekst die gebruikers zien is Nederlands, in de toon van de Kroket God ("U", plechtig). Het dashboard is gewoon Nederlands.
- Lettertypen staan in de repo. Geen externe fonts, scripts of CDN's.

## Review Focus

1. **Gebeurtenis en antwoord in willekeurige volgorde.** Slack kan de `message`-gebeurtenis van een bericht van de bot afleveren vóórdat `chat.postMessage` terugkomt, of erna. Allebei moet precies één bericht opleveren, met de persona (`bot.naam`/`icoon`), `blocks` en reacties intact. De test staat in Taak 6.
2. **Wisselen van stand met lopende borden.** Een bord dat in stand `slack` is geplaatst, wordt in stand `app` bijgewerkt. Een bord uit stand `app` wordt na de terugkeer naar Slack bijgewerkt en krijgt een draadpost, zonder dat Slack wordt aangeroepen. De tests staan in Taak 5 en Taak 6.
3. **Randen van dag en pagina.** Berichten rond middernacht UTC, antwoorden in een draad die op een andere dag vallen, en `oldest`/`latest` (exclusief en inclusief) en `cursor` over dagen heen. De tests staan in Taak 2 en Taak 4.
4. **Kwaadaardige of rare tekst van leden.**
   - `<script>`, `<img onerror>`, `javascript:`-links en `<!channel>`
   - een vervalste `<@U123|naam>`
   - dubbel ontsnappen van `&amp;`
   - emoji met huidskleur (`:+1::skin-tone-3:`)
   - 4.001 tekens

   De tests staan in Taak 8 (server) en Taak 11 (weergave).
5. **Twee toestellen van hetzelfde lid tegelijk.** Twee keer dezelfde reactie geeft één reactie, en de tweede geeft `already_reacted`. Een app die na uren terugkomt met een verouderde `volg`, krijgt `410` en laadt opnieuw. De tests staan in Taak 8.

---

### Task 1: Basis: de live branch samenvoegen

**Files:**
- Modify (conflicten): `index.js`, `dashboard.html`, `deploy.sh`, `lib/instellingen.js`, `lib/instellingen.test.js`

**Interfaces:**
- Produces: branch `zonder-slack`, met `emoji-live` (de live code) plus fase 1 (`iphone-app`) plus de spec. Alle latere taken bouwen hierop.

- [ ] **Step 1:** `git merge emoji-live` (vanaf branch `zonder-slack`). De verwachte conflicten zitten in de vijf bestanden hierboven.
- [ ] **Step 2:** Los elk conflict op door **beide** kanten te behouden.
  - `index.js`: de app-bedrading van fase 1 (requires, `appRegister.spiegel(app)`, `magApp`, `appEmoji`, `startIPhoneApp`, de kopie in `postEphemeral`, de `app`-sectie in de stats) plus alles uit `emoji-live`.
  - `dashboard.html`: de kaart van de iPhone-app plus de wijzigingen uit `emoji-live`, zoals de vinkjes die zichzelf opslaan en de Emojigieterij als raster.
  - `deploy.sh`: het kopiëren van `app/` plus de wijzigingen uit `emoji-live`.
  - `lib/instellingen*.js`: `appToegang` plus de nieuwe instellingen uit `emoji-live`.
- [ ] **Step 3:** Run `node --check index.js && npm test`. Verwacht: alles groen (fase 1 had 994 tests, `emoji-live` heeft er meer).
- [ ] **Step 4:** Run `node scripts/rooktest/emojigieterij.js` en `node scripts/rooktest/home2.js`. Verwacht: exitcode 0.
- [ ] **Step 5:** Commit: `git commit` met als bericht `Zonder Slack: live (emoji-live) samengevoegd met de iPhone-app`.

### Task 2: Kanaalopslag

**Files:**
- Create: `lib/kanaalopslag.js`
- Create: `lib/kanaalopslag.test.js`
- Modify: `lib/backup.js` (dagbestanden en `meta.json` van `kanaal/` in de backup, en de dekkingscontrole kent `kanaal/`)
- Modify: `.gitignore` (`kanaal/`)

**Interfaces:**
- Produces: `maakKanaalOpslag({ map = path.join(stateDir, 'kanaal'), kanaalId, nu = Date.now, cacheDagen = 14 })`. Dat geeft een opslag `o` met:
  - `o.nieuweTs(): string`: strikt stijgend en groter dan `meta.hoogsteTs`. De vorm is `${sec}.${µs zes cijfers}`. Is de `ts` die uit `nu()` volgt niet groter, dan wordt het de hoogste `ts` plus 1 µs.
  - `o.zet(bericht): Bericht`: een upsert op `ts`. Alleen de velden die zijn meegegeven, overschrijven het bestaande bericht. Een nieuw antwoord (`thread_ts !== ts`) wordt aan `antwoorden` van het hoofdbericht toegevoegd, ook als dat op een andere dag staat. Het bericht wordt atomair geschreven, `meta.hoogsteTs` wordt bijgewerkt en de wijziging gaat naar de luisteraars.
  - `o.haal(ts): Bericht|null`
  - `o.werkBij(ts, velden): Bericht|null`
  - `o.markeerWeg(ts): boolean`
  - `o.reageer(ts, naam, userId, aan): { ok: true } | { ok: false, fout: 'message_not_found'|'already_reacted'|'no_reaction' }`. De volgorde van de reacties blijft die van de eerste keer.
  - `o.geschiedenis({ oldest, latest, inclusive = false, limit = 100, cursor }): { berichten: Bericht[], meer: boolean, volgende: string|null }`
    - Alleen hoofdberichten, nieuwste eerst.
    - Een bericht dat weg is maar antwoorden heeft, wordt een "grafsteen": `subtype: 'tombstone'`, met de tekst `Dit bericht is verwijderd.`
    - `limit` hoogstens 999.
  - `o.draad(ts): Bericht[]`: het hoofdbericht plus de antwoorden, oudste eerst. Bij een `ts` van een antwoord geeft het de hele draad van dat hoofdbericht.
  - `o.wijzigingenSinds(volg): { berichten: Bericht[], volg: number } | null`. Geeft `null` als `volg` ouder is dan de ringbuffer van 2.000 wijzigingen. `o.volg()` geeft de huidige teller.
  - `o.meta(): object` en `o.zetMeta(velden): object` (`kanaal/meta.json`, atomair).
  - `o.bewaarBestand({ buf, naam, mime, id? }): { id, naam, mime, bytes }`. Weigert boven 10 MB met de fout `te_groot`. Het `id` is standaard `F` plus 10 tekens `[A-Z0-9]`.
  - `o.bestandPad(id)` en `o.bestandInfo(id)`
  - `o.op('wijziging', fn)`: `fn({ soort: 'bericht'|'weg'|'reactie', bericht, volg })`
  - `o.hoogsteSlackTs(): string|null`: de hoogste `ts` met `bron: 'slack'`.
  - `o.alleenApp(ts): boolean`: of `bron === 'app'`.
  - `o.slackVorm(bericht): object`: de vorm die Slack in `conversations.history` geeft:
    - `type: 'message'`, `ts`, `text`, `user`, `blocks`, `thread_ts`, `subtype`
    - voor een botbericht: `bot_id`, `bot_profile: { name }`, `username`, `icons`
    - `reply_count`, `reply_users` en `latest_reply` als er antwoorden zijn
    - `reactions: [{ name, count, users }]`
    - `files: [{ id, name, mimetype, size }]`
    - `edited: { ts }`
- Export ook `vergelijkTs(a, b): -1|0|1` en `dagVan(ts): 'JJJJ-MM-DD'`.
- Het `Bericht` heeft de velden van spec §2. `bron` is verplicht.

- [ ] **Step 1: Write the failing tests** (`lib/kanaalopslag.test.js`). Gebruik een tijdelijke map, zoals de andere tests met `KROKET_STATE_DIR` doen.
  - `nieuweTs is strikt stijgend, ook bij dezelfde ms en na een geïmporteerde hogere Slack-ts`:
    ```js
    const o = maak({ nu: () => 1765400000000 });
    o.zet({ ts: '1765400000.999999', bron: 'slack', text: 'x' });
    const a = o.nieuweTs(), b = o.nieuweTs();
    assert.equal(vergelijkTs(a, '1765400000.999999'), 1);
    assert.equal(vergelijkTs(b, a), 1);
    assert.match(a, /^\d{10}\.\d{6}$/);
    ```
  - `zet is een upsert: velden die ontbreken blijven staan`: zet `{ts, bot:{naam:'Bami'}, blocks:[…]}`, daarna `{ts, text:'nieuw'}`. Daarna is `haal(ts).bot.naam === 'Bami'` en zijn de `blocks` nog aanwezig.
  - `antwoord op een andere dag komt in antwoorden van het hoofdbericht`: het hoofdbericht op `2026-12-10T23:59:59Z`, het antwoord op `2026-12-11T00:00:01Z`. `draad(hoofd)` geeft er 2. Het dagbestand `2026-12-11.json` bevat het antwoord.
  - `geschiedenis: nieuwste eerst, zonder antwoorden, oldest en latest exclusief tenzij inclusive, cursor over dagen`: 120 berichten over 3 dagen, met `limit: 50`. Dat geeft 50, 50 en 20, zonder dubbele en met `meer` `true`, `true`, `false`. Met `inclusive: true` doet de grens mee.
  - `weg met antwoorden wordt een grafsteen, zonder antwoorden verdwijnt het`
  - `reageer: already_reacted, no_reaction en de volgorde van de eerste keer`
  - `wijzigingenSinds geeft null als volg buiten de ringbuffer valt`
  - `herladen uit de bestanden geeft dezelfde berichten` (een nieuwe opslag op dezelfde map)
  - `bewaarBestand weigert boven 10 MB`
  - `slackVorm van een persona-bericht`:
    ```js
    assert.deepEqual(pick(o.slackVorm(b), ['bot_id', 'username']), { bot_id: 'BKG', username: 'Bami' });
    assert.deepEqual(o.slackVorm(b).bot_profile, { name: 'Bami' });
    ```
  - `backupBestanden bevat kanaal/meta.json en de dagbestanden, niet kanaal/bestanden`. Zet deze in `lib/backup.test.js` als die bestaat, anders in deze testfile.
- [ ] **Step 2:** Run `node --test lib/kanaalopslag.test.js`. Verwacht: FAIL (module bestaat niet).
- [ ] **Step 3:** Implementeer `lib/kanaalopslag.js`.
  - Schrijf met `writeJSON` uit `lib/state.js`. Maak `kanaal/` en de submappen aan met `fs.mkdirSync(…, { recursive: true })`.
  - Een dagbestand heeft de vorm `{ berichten: { [ts]: Bericht } }`.
  - Een LRU van `cacheDagen` dagen in het geheugen. Oudere dagen worden geladen als ze nodig zijn.
  - Breid `lib/backup.js` uit met `kanaal/*.json`.
- [ ] **Step 4:** Run `node --test lib/kanaalopslag.test.js && npm test`. Verwacht: PASS.
- [ ] **Step 5:** Commit: `Zonder Slack: kanaalopslag met gedeelde ts`.

### Task 3: Emoji: standaardkaart en emojikluis

**Files:**
- Create: `scripts/maak-emoji-namen.js`
- Create: `app/emoji-namen.json` (gegenereerd)
- Create: `lib/standaardemoji.js`
- Create: `lib/emojikluis.js`
- Create: `lib/emojikluis.test.js`

**Interfaces:**
- Produces:
  - `app/emoji-namen.json`: `{ "<slack-shortcode>": "<teken>" }`, inclusief de huidskleuren (`"+1::skin-tone-3"` en dergelijke), plus alle `short_names` van `emoji-datasource`.
  - `lib/standaardemoji.js`: `bestaat(naam): boolean` en `teken(naam): string|null`.
  - `lib/emojikluis.js`: `maakEmojiKluis({ map })`. Dat geeft:
    - `lijst(): { [naam]: 'bestand.ext' | 'alias:doel' }`
    - `bestaat(naam)`
    - `pad(naam)`: de absolute bestandsnaam, met aliassen opgelost
    - `zet(naam, buf, ext)`: weigert namen die niet aan de naamregel voldoen (fout `ongeldige_naam`), types die geen png/gif zijn (`ongeldig_type`, herkend aan de magische bytes) en bestanden boven 128 KB (`te_groot`)
    - `alias(naam, doel)`
    - `async syncVanSlack(emojiLijst, download)`: `emojiLijst` is de uitvoer van `emoji.list` (`{naam: url|'alias:x'}`) en `download(url) → Buffer`. Een plaatje dat al in de kluis staat, wordt niet opnieuw gedownload. Een naam die Slack niet meer heeft, blijft in de kluis staan (de kluis vult alleen aan).

- [ ] **Step 1:** Write the failing tests (`lib/emojikluis.test.js`):
  - `standaardemoji kent joy, +1, flag-de, large_yellow_square en de huidskleuren`
  - `zet weigert svg, een te grote gif en de naam Bad Name`
  - `alias wordt opgelost in pad`
  - `syncVanSlack downloadt alleen wat nieuw is en laat een verdwenen naam staan`
- [ ] **Step 2:** Run `node --test lib/emojikluis.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Genereer de standaardkaart.
  - Schrijf `scripts/maak-emoji-namen.js`. Het leest `require('emoji-datasource/emoji.json')` en schrijft een compacte JSON (ruwweg ≤120 KB).
  - Draai het met `npm i --no-save emoji-datasource@15 && node scripts/maak-emoji-namen.js`.
  - Commit alleen de uitvoer. `package.json` blijft ongewijzigd.
- [ ] **Step 4:** Implementeer `lib/standaardemoji.js` (leest `app/emoji-namen.json` één keer) en `lib/emojikluis.js`.
- [ ] **Step 5:** Run `node --test lib/emojikluis.test.js && npm test`. Verwacht: PASS.
- [ ] **Step 6:** Commit: `Zonder Slack: standaard-emoji en emojikluis`.

### Task 4: Eigen client (stand `app`)

**Files:**
- Create: `lib/eigenclient.js`
- Create: `lib/eigenclient.test.js`

**Interfaces:**
- Consumes:
  - `maakKanaalOpslag` (Taak 2)
  - `standaardemoji.bestaat` en `maakEmojiKluis` (Taak 3)
- Produces: `maakEigenClient(opts)`. Dit is een client met dezelfde vorm als `WebClient` voor de methodes uit spec §4, plus `reactions.remove`. De opties:
  - `opslag`, `kanaalId`, `kanaalNaam`
  - `botUserId: () => string`, `botId: () => string`
  - `leden: () => string[]`: de kanaalleden
  - `lid: (id) => ({ naam, bijnaam }|null)`
  - `postvak: (userId, { text, blocks, thread_ts }) => void`
  - `emojiKluis`, `standaardEmoji`
  - `basisIntern = 'http://127.0.0.1:3002'`, `procesGeheim`
  - `naKick: (userId) => void`

  Gedrag:
  - **Fouten:** `slackFout(code)` geeft een `Error` met `code = 'slack_webapi_platform_error'` en `data = { ok: false, error: code }`. Die functie wordt ook geëxporteerd.
  - **Onbekende methode:** een Proxy gooit `unknown_method` en logt `⚠️ Eigen client kent <ns>.<methode> niet`.
  - **Wat de client teruggeeft**, per methode (zie de tabel in spec §4):
    - `chat.postMessage` geeft `{ ok, channel, ts, message }`.
    - `files.uploadV2` geeft `{ ok, files: [{ ok, files: [{ id, name, permalink }] }] }`.
    - `auth.test` geeft `{ ok, user_id: botUserId(), bot_id: botId(), response_metadata: { scopes: [] } }`.
    - `emoji.list` geeft `{ ok, emoji: { naam: `${basisIntern}/app/emoji/${naam}` } }`, met aliassen als `alias:x`.
    - `files.info` geeft `url_private` en `url_private_download` als `${basisIntern}/app/intern/bestand/${id}?k=${procesGeheim}`.
  - **De bot mag alleen zijn eigen berichten bijwerken en weghalen.** Bij een bericht zonder `bot`: `cant_update_message` / `cant_delete_message`.
  - **`views.*`:** `views.publish` geeft `{ ok, view: { id } }` en doet verder niets. `views.open`, `views.push` en `views.update` gooien `expired_trigger_id`.
- Export ook `GEBRUIKTE_METHODES_PATROON = /client\.([a-z]+)\.([a-zA-Z]+)\(/g`.

- [ ] **Step 1:** Write the failing tests (`lib/eigenclient.test.js`):
  - **`dekt elke client-methode die index.js aanroept`**: lees `index.js`, zoek alle matches van `GEBRUIKTE_METHODES_PATROON` plus `files.uploadV2`, en controleer voor elke methode `typeof c[ns][m] === 'function'`. Een gemiste methode moet hier falen.
  - `postMessage met username en icon_url wordt een persona; een ander kanaal geeft channel_not_found`
  - `update van een ledenbericht geeft cant_update_message; een onbekende ts geeft message_not_found`
  - `reactions.add met onbekende naam geeft invalid_name; tweemaal geeft already_reacted; get geeft count en users`
  - `conversations.history volgt oldest/latest/inclusive/limit/cursor en geeft has_more en next_cursor` (zelfde verdeling als Taak 2, nu via de Slack-vorm)
  - `postEphemeral gaat naar het postvak; een niet-lid geeft user_not_in_channel`
  - `kick roept naKick aan; members bevat het lid daarna niet meer` (`leden()` is in deze test een stub die `naKick` respecteert)
  - `files.uploadV2 bewaart de buffer en geeft de vorm die index.js uitpakt (files[0].files[0].id)`
  - `views.open gooit expired_trigger_id; views.publish geeft ok`
  - `onbekende methode gooit unknown_method`
- [ ] **Step 2:** Run `node --test lib/eigenclient.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer `lib/eigenclient.js` volgens spec §4.
  - `conversations.info` geeft `{ channel: { id: kanaalId, name: kanaalNaam, topic: { value } } }`.
  - `conversations.list` geeft alleen dat kanaal.
  - `users.info` geeft `{ user: { id, name: bijnaam, real_name: naam, profile: { real_name: naam, display_name: bijnaam } } }`, of `user_not_found`.
- [ ] **Step 4:** Run `node --test lib/eigenclient.test.js && npm test`. Verwacht: PASS.
- [ ] **Step 5:** Commit: `Zonder Slack: eigen client met dekkingstest`.

### Task 5: `LokaleApp`, register en opstarten in stand `app`

**Files:**
- Create: `lib/standen.js` en `lib/standen.test.js`
- Create: `lib/lokaleapp.js` en `lib/lokaleapp.test.js`
- Modify: `lib/appregister.js` en `lib/appregister.test.js` (`command` en `event`, plus de gedeelde ketenloper)
- Modify: `lib/appserver.js` (gebruikt `draaiKeten` uit het register)
- Modify: `lib/instellingen.js` (instelling `kanaalModus`, standaard `'slack'`, toegestaan `['slack', 'app']`)
- Modify: `index.js`:
  - het blok bovenaan vóór `new App`
  - de verplichte variabelen
  - `slackLimiter`
  - de opstart-IIFE
  - `startIPhoneApp`
  - de rooktest-exports
- Modify: `lib/appsessies.js` (export `maakSessie(userId): { sessie }`: een nieuwe sessie, zoals fase 1 die na een login afgeeft; met een test in `lib/appsessies.test.js`)
- Modify: `scripts/rooktest/harnas.js` en `scripts/rooktest/README.md` (de optie `stand: 'app'`)
- Create: `scripts/rooktest/stand-app.js` (rooktest)
- Create: `scripts/appmodus-proef.js`

**Interfaces:**
- Consumes: de eigen client (Taak 4), de opslag (Taak 2) en de emojikluis (Taak 3).
- Produces:
  - **`lib/standen.js`:** `bepaalStand({ env, kanaalModus, metaKanaalId })`. Geeft `{ stand: 'slack'|'app', kanaalId: string|null, reden: string }`.
  - **`lib/appregister.js`:**
    - `maakRegister()` geeft ook `commando(naam): Listener[][]` en `gebeurtenissen(naam): Listener[][]`.
    - `spiegel(app)` wikkelt nu ook `app.command` en `app.event`.
    - Een nieuwe export `draaiKeten(listeners, args): Promise`: draait een Bolt-keten (middleware met `next`) met dezelfde semantiek als de ketenloper die nu in `lib/appserver.js` staat. Die verhuist hierheen.
  - **`lib/lokaleapp.js`:** `class LokaleApp`.
    - `constructor({ client, port = 3001, customRoutes = [], botUserId: () => string })`
    - Dezelfde methodes als de nep-`App` in het harnas: `action`, `view`, `command`, `event`, `shortcut`, `options`, `message`, `use`, `error`, `start`, `stop`, plus `client`.
    - `start()` start een `http`-server op `port` voor `customRoutes`: een exact pad en een methode (een string of een array). Anders 404.
    - `async gebeurtenis(naam, event)`:
      - Draait alle `app.event(naam)`-ketens met `{ event, payload: event, body: { type: 'event_callback', event }, client, context: { botUserId }, logger: console, ack: async () => {}, say }`.
      - Elke keten in een eigen try/catch. Fouten gaan naar de `error`-handlers.
      - Gebeurtenissen van de bot zelf (`event.user === botUserId()`) worden overgeslagen, zoals Bolt's `ignoreSelf`.
  - **`index.js`:** in stand `app` maakt het `const app = new LokaleApp(...)`. De rooktest-exports krijgen `app`, `kanaalOpslag`, `appRegister` en `stand`.
  - **Harnas:** `harnas(test, { stand: 'app' })`. Dat zet `KROKET_MODUS=app` en leegt de Slack-tokens. Het geeft:
    - `h.stand`
    - `h.opslag`
    - `h.lidZegt(userId, tekst, { draad } = {})`: zet het bericht met `bron: 'app'` en `user` in de opslag, en stuurt `message` (plus `app_mention` als `<@botUserId>` erin staat) via `index.app.gebeurtenis`. Geeft de `ts`.
    - `h.botBerichten()`: de berichten in de opslag met `bot`.

    `klik`, `verstuur`, `commando` en `gebeurtenis` gaan in deze stand via `index.appRegister` en `index.app`.
  - **`scripts/appmodus-proef.js`:**
    - Start het harnas in stand `app` met de optie `open: true`. Het proces blijft draaien, de nep-crons blijven, en `startIPhoneApp` krijgt `APP_BASIS_URL=http://localhost:3002`.
    - Het zet `appToegang` op `'iedereen'` in de proefstate.
    - Het start een hulpserver op `http://localhost:3099/?lid=UA`. Die maakt een sessie voor dat seedlid (`appSessies.maakSessie`), zet het sessiecookie (`Path=/`) en stuurt door naar `http://localhost:3002/app/`. Deze hulpserver staat alleen in `scripts/` en nooit in productiecode.
    - Het stopt met `exit 1` als de log niet `Stand: app, zonder Slack` bevat.

- [ ] **Step 1:** Write the failing tests.
  - **`standen.test.js`:**
    - `KROKET_MODUS gaat voor kanaalModus`
    - `ontbrekende Slack-tokens geven app`
    - `kanaalId uit env, anders uit meta, anders null`
    - `onbekende waarde van KROKET_MODUS wordt genegeerd met reden`
  - **`appregister.test.js`:**
    - `command en event worden gespiegeld en blijven bij het origineel geregistreerd`
    - `draaiKeten met middleware die next() aanroept en een die dat niet doet`
  - **`lokaleapp.test.js`:**
    - `customRoutes: exact pad en methode, anders 404`
    - `gebeurtenis draait alle ketens; een fout in de ene stopt de andere niet en gaat naar error`
    - `gebeurtenis van de bot zelf wordt overgeslagen`
- [ ] **Step 2:** Run `node --test lib/standen.test.js lib/appregister.test.js lib/lokaleapp.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer de modules en de bedrading in `index.js`.
  - **Bovenaan, vóór `new App`:**
    - `bepaalStand`
    - de log `Stand: …`
    - de opslag, emojikluis en eigen client
    - in stand `app`: de `LokaleApp`
  - **In stand `slack`:** Bolt zoals nu. De spiegel volgt in Taak 6.
  - **De verplichte variabelen (regel 29–38 op `emoji-live`):** in stand `app` alleen `GROQ_API_KEY` en de kanaal-ID.
  - **`slackLimiter`:** in stand `app` `minTime: 0`.
  - **De kanaalleden in stand `app`** (de `leden()` van de eigen client, spec §4): `Object.keys(loadMembers())`, plus de `userId`'s met een open uitnodiging (tot Taak 9 een lege lijst), min `meta.geweerd`. `naKick(userId)` zet `meta.geweerd[userId] = { sinds, nogUitSlack: false }`.
  - **In de opstart-IIFE, in stand `app`:**
    - geen Home-publicatie na 15 seconden
    - geen `laadTestKanaalIds`
    - `BOT_USER_ID` komt uit `auth.test` (via de eigen client, die `meta.botUserId` geeft, standaard `'UKROKETGOD'`)
  - **`startIPhoneApp` in stand `app`:**
    - start zonder `SLACK_CLIENT_ID`/`SECRET`, met `oauth: null`. De app-server toont dan geen Slack-login (Taak 9).
    - `echteClient` is de eigen client.
    - `slackRij` en `homeNaarSlack` zijn `undefined`.
    - `kanaalId` is de kanaal-ID uit `bepaalStand`.
- [ ] **Step 4:** Schrijf `scripts/rooktest/stand-app.js` (harnas `{ stand: 'app' }`). Wat het controleert:
  - `h.lidZegt('UA', '<@UKROKETGOD> hallo')` geeft binnen 10 seconden een botbericht in de opslag (de vaste terugvaltekst, want de LLM is onbereikbaar).
  - `h.gebeurtenis('reaction_added', { user: 'UB', reaction: 'lekker_kroketje', item: { type: 'message', channel: 'CKANAAL', ts: <ts van de Gouden Kroket-post> }, item_user: '<bot>', event_ts })` laat `goudenkroket.json` veranderen. Zet de state daarvoor zelf klaar (zie de bestaande rooktests).
  - `h.commando('UA', 'punten')` antwoordt niet met `Deze app is niet beschikbaar.`
  - `h.klik('wapen_kies', 'UA', …)` op een raidbord dat in de opslag staat, werkt dat bord bij met `chat.update`. Daarna is de `text` van dat bericht in de opslag anders.
  - Een `postEphemeral` (bijvoorbeeld via een commando dat er een geeft) staat in `appberichten.json`.
  - **Overstap:** schrijf vóór de start een bord in de opslag met `bron: 'slack'`, en de verwijzing ernaar in de state van dat bord. Een klik werkt het in stand `app` bij.
- [ ] **Step 5:** Run de tests en `node scripts/rooktest/stand-app.js`. Daarna `npm test` en twee bestaande rooktests (`home2.js` en `emojigieterij.js`). Verwacht: alles groen.
- [ ] **Step 6:** Run `node scripts/appmodus-proef.js`.
  - Verwacht: de log `Stand: app, zonder Slack` en `📱 iPhone-app luistert op poort 3002`.
  - `curl -s -o /dev/null -w '%{http_code}' http://localhost:3002/app/` geeft 200.
  - Stop het daarna met Ctrl-C of `kill`.
- [ ] **Step 7:** Commit: `Zonder Slack: LokaleApp en opstarten in stand app`.

### Task 6: Spiegel: schrijfpunt en middleware (stand `slack`)

**Files:**
- Create: `lib/spiegel.js` en `lib/spiegel.test.js`
- Create: `lib/nepslackserver.js`. Een testhulp: een `http`-server die zich als `https://slack.com/api/` gedraagt, voor `WebClient({ slackApiUrl })`. Hij geeft per methode een antwoord dat je zelf instelt.
- Modify: `index.js`:
  - `installeerSchrijfpunt` vóór `new App`
  - `new App({ …, ignoreSelf: false })`, gevolgd door `app.use(spiegelMiddleware)` en `app.use(ignoreSelf())` (uit `@slack/bolt`), en pas daarna de rest
  - de kopie naar het postvak in de `postEphemeral`-helper weghalen (het schrijfpunt doet het nu)
- Modify: `lib/appclient.js` (het doorsturen markeert zijn args met `spiegel.zonderPostvak`)

**Interfaces:**
- Consumes: de opslag, de eigen client en de emojikluis.
- Produces:
  - `installeerSchrijfpunt(WebClient, { opslag, kanaalId, eigen, botToken, postvak: (userId, msg) => void, heeftApp: (userId) => boolean, bewaarBestandVanSlack: (file) => void })`
    - Wikkelt `WebClient.prototype.apiCall` en `filesUploadV2`.
    - Is idempotent: een tweede keer installeren doet niets.
    - Geeft `{ verwijder() }` terug, voor tests.
  - `uitSlack(msg, kanaalId): Bericht`. Pure omzetting van een Slack-bericht (gebeurtenis of `history`) naar de opslagvorm, met `bron: 'slack'`.
  - `maakSpiegelMiddleware({ opslag, kanaalId, verwachting })`. Geeft een Bolt-middleware `async ({ body, event, next }) => …`.
  - `maakVerwachting({ nu })`. Geeft `{ zet(userId, tekst), pastEnHaalWeg(event): boolean }`, met een venster van 30 seconden.
  - `zonderPostvak`: een WeakSet van args-objecten.
- **Regels van het schrijfpunt** (alleen voor `this.token === botToken`, behalve waar anders staat):
  - **`alleenApp` (spec §3).** Gaat het om `chat.update`/`delete`, `reactions.add`/`get`/`remove` of `pins.add` met een `ts`/`timestamp` uit de app, of om `chat.postMessage`/`files.uploadV2` met een `thread_ts` uit de app, of om `conversations.replies` op zo'n `ts`? Dan roept het schrijfpunt `eigen` aan en niet Slack. Komt zo'n aanroep van een andere token, dan gooit het `message_not_found`.
  - **Anders gaat de aanroep eerst naar Slack.** Daarna legt het schrijfpunt vast in de opslag:
    - `postMessage` en `update` met `res.ts` of `res.message`, plus `username` en `icon_*` uit de args
    - `delete`
    - `reactions.add` (met de bot als gebruiker)
    - `pins.add` en `setTopic` in de meta
    - `kick` in de meta (`slackLeden`)
  - **`postEphemeral`:** gaat naar het postvak als `heeftApp(user)` en de args niet in `zonderPostvak` zitten. In deze taak geeft `index.js` hiervoor `(id) => !!appSessies.userToken(id)` mee (de regel "gekoppelde leden" van fase 1). Taak 9 vervangt dat door `appSessies.heeftApp`.
  - **`filesUploadV2`:** de buffer komt in de opslag. Het bericht volgt via de middleware (met `files[].id`).
  - **Fouten bij het vastleggen** worden gelogd. Het antwoord van Slack gaat altijd ongewijzigd terug.
- **Regels van de middleware:**
  - Alleen gebeurtenissen in `kanaalId`.
  - `message`, met de subtypes `message_changed`, `message_deleted`, `file_share`, `thread_broadcast`, `channel_topic` en `bot_message`.
  - `reaction_added` en `reaction_removed`, `pin_added`, `member_joined_channel`/`member_left_channel` en `emoji_changed`. Ze worden vastgelegd met upsert.
  - **De markering van de bot.** Heeft een bericht `bot_id`/`bot_profile` en geeft `verwachting.pastEnHaalWeg(event)` `true`, dan worden `bot_id`, `bot_profile` en `subtype === 'bot_message'` uit `event` (en `body.event`) gehaald. Dat gebeurt vóór `next()`.
  - Altijd `await next()`, ook als het vastleggen faalt.

- [ ] **Step 1:** Write the failing tests (`lib/spiegel.test.js`). Gebruik een echte `WebClient` van `@slack/web-api` met `slackApiUrl` naar `nepslackserver`.
  - **`het schrijfpunt ziet een aanroep van een WebClient die ná installeren is gemaakt, en ook files.uploadV2`.** Dit is de wachter bij een upgrade van `@slack/web-api`.
  - **`postMessage van de bot: één bericht met persona, ook als de gebeurtenis eerst binnenkomt`** (Review Focus 1, beide volgordes):
    ```js
    // volgorde A: middleware(event) daarna client.chat.postMessage(...)
    // volgorde B: omgekeerd
    assert.equal(opslag.geschiedenis({}).berichten.length, 1);
    assert.equal(opslag.haal(ts).bot.naam, 'Bami');
    assert.ok(opslag.haal(ts).blocks);
    ```
  - **`update en reactie op een bericht dat alleen in de app staat raken Slack niet`** (Review Focus 2): de nepserver telt 0 aanroepen. Een `postMessage` met die `thread_ts` komt in de opslag als antwoord, met `bron: 'app'`.
  - `een user token op een app-only ts geeft message_not_found`
  - `postEphemeral gaat naar het postvak, maar niet als de args in zonderPostvak zitten of het lid geen app heeft`
  - `mislukt Slack, dan wordt niets vastgelegd en gooit de aanroep`
  - `middleware: message_changed, message_deleted, reaction_added/removed en file_share komen in de opslag; next wordt altijd aangeroepen`
  - `middleware haalt de botmarkering weg bij een verwacht ledenbericht en laat een gewoon botbericht met rust`
  - **`ignoreSelf blijft werken voor handlers`.** Maak een Bolt-`App` met `ignoreSelf: false`, plus de middleware en `ignoreSelf()`, en een nep-receiver. Stuur een `message`-gebeurtenis van de bot. De handler wordt niet aangeroepen, maar de opslag heeft het bericht wel.
- [ ] **Step 2:** Run `node --test lib/spiegel.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer `lib/spiegel.js` en `lib/nepslackserver.js`, plus de bedrading in `index.js` en `lib/appclient.js`.
- [ ] **Step 4:** Run `node --test lib/spiegel.test.js && npm test`, en een paar bestaande rooktests. Het harnas vervangt `@slack/bolt`. Zorg dat `installeerSchrijfpunt` en `ignoreSelf` het harnas niet breken: het harnas exporteert een nep-`ignoreSelf`, en de echte `@slack/web-api` mag ongewijzigd geladen worden.
- [ ] **Step 5:** Commit: `Zonder Slack: spiegel met schrijfpunt en middleware`.

### Task 7: Spiegeltaken: herstel, import, emoji, avatars en leden

**Files:**
- Create: `lib/spiegeltaken.js` en `lib/spiegeltaken.test.js`
- Modify: `index.js`:
  - het plannen in stand `slack`: herstel bij de start, `planCron` elke 10 minuten en om 04:30
  - de import op de achtergrond
  - `kanaal/meta.json` krijgt `kanaalId` en `botUserId` bij de start in stand `slack`
  - de kicks voor `geweerd` bij de eerste start in stand `slack`

**Interfaces:**
- Consumes: `uitSlack` (Taak 6), de opslag, de emojikluis en `slackLimiter`.
- Produces: `maakSpiegelTaken({ client, opslag, kanaalId, emojiKluis, rij: (fn) => Promise, download: (url, { metToken }) => Buffer, nu, log })`. Dat geeft:
  - `herstel({ vanaf }): Promise<{ berichten, draden }>`. Haalt `conversations.history` op vanaf `vanaf` tot nu, met paginering, plus `conversations.replies` voor elk bericht met `reply_count > 0` of `latest_reply > vanaf`.
    - Hoogstens één `history`-aanroep per minuut over herstel en import samen. Dat is een gedeelde tijdbewaker in de module.
    - Een `ratelimited`-fout wacht `retryAfter` en probeert opnieuw.
  - `importeer(): Promise`. Te hervatten via `meta.import = { cursor, klaar, berichten }`. Plaatjes worden gedownload als de bot `files:read` heeft, anders komt er een tekstregel (spec §3).
  - `syncEmoji()`, `syncAvatars(leden)` en `syncLeden()` (`conversations.members` naar `meta.slackLeden`, alleen ter informatie).
  - `voerGeweerdUit(kick)`. Voor elk `meta.geweerd[id].nogUitSlack === true`: `kick` aanroepen en de vlag op `false` zetten. In de auditlog via een callback.

- [ ] **Step 1:** Write the failing tests (met de nepserver uit Taak 6):
  - `herstel vult een gat van 2 dagen, inclusief een draad die in het gat bewoog`
  - `herstel en import doen samen hoogstens één history-aanroep per minuut` (met een nep-`nu` die oploopt)
  - `ratelimited met retryAfter 2 wacht en gaat door`
  - `importeer hervat na een onderbreking vanaf de cursor, zonder dubbele berichten`
  - `zonder files:read komt er een tekstregel in plaats van het plaatje`
  - `voerGeweerdUit kickt alleen wie nogUitSlack heeft`
- [ ] **Step 2:** Run `node --test lib/spiegeltaken.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer de module en de bedrading. In stand `app` wordt niets van deze taken gepland.
- [ ] **Step 4:** Run `node --test lib/spiegeltaken.test.js && npm test`. Verwacht: PASS.
- [ ] **Step 5:** Commit: `Zonder Slack: herstel, import, emoji, avatars en leden`.

### Task 8: Kanaal-API in de app-server (beide standen)

**Files:**
- Create: `lib/kanaalacties.js` en `lib/kanaalacties.test.js`
- Create: `lib/beeldtype.js` (herkent het type aan de magische bytes: jpeg/png/gif/webp, en voor de emojikluis png/gif)
- Modify: `lib/appserver.js` en `lib/appserver.test.js`
- Modify: `lib/appschermen.js` (export een pure `actieInBlokken(blocks, action): boolean`, met dezelfde regels als `magActie`)
- Modify: `index.js` (`startIPhoneApp`-deps: `opslag`, `kanaalActies`, `stand`, `emojiKluis`, `lidInfo`, `heeftApp`)

**Interfaces:**
- Consumes:
  - de opslag (Taak 2)
  - `LokaleApp.gebeurtenis` (Taak 5)
  - `maakVerwachting` (Taak 6)
  - `appSessies.userToken(userId)` (fase 1)
- Produces: `maakKanaalActies({ stand, opslag, kanaalId, botUserId: () => string, gebeurtenis: (naam, event) => Promise, slackAlsLid: (userId) => WebClient|null, verwachting, nu })`.
  - De methodes:
    - `plaats(userId, { tekst, draad })`
    - `bewerk(userId, ts, tekst)`
    - `verwijder(userId, ts)`
    - `reageer(userId, ts, naam, aan)`
    - `foto(userId, { buf, mime, naam, tekst, draad })`
  - Elke methode geeft `{ ok: true, ts? }` of `{ ok: false, fout, status }`.
  - **Grenzen** (Global Constraints): `te_lang` (413), `te_vaak` (429), `geen_slack` (409, in stand `slack` zonder user token) en `niet_van_u` (403, bij bewerken of weghalen van andermans bericht).
  - **Stand `slack`:**
    - `plaats` doet eerst `verwachting.zet(userId, tekst)` en daarna `chat.postMessage` via de user token. Het antwoord gaat meteen in de opslag (`bron: 'slack'`, `user`).
    - Bewerken en weghalen gaan via `chat.update`/`chat.delete`.
    - Een reactie gaat via `reactions.add`/`remove`. `already_reacted` en `no_reaction` tellen als gelukt.
    - Een foto gaat via `files.uploadV2`.
    - **Is het doel-bericht of de draad een bericht uit de app** (`opslag.alleenApp`), dan gebeurt het lokaal, net als in stand `app`, met de gebeurtenis via `gebeurtenis`.
  - **Stand `app`:**
    - `opslag.zet` met `bron: 'app'`.
    - Daarna `gebeurtenis('message', …)`, en als `<@botUserId>` in de tekst staat ook `gebeurtenis('app_mention', …)`. Beide tegelijk, niet na elkaar.
    - Een foto krijgt `subtype: 'file_share'` en `files`.
    - Een reactie geeft `reaction_added`/`reaction_removed` met `item_user`.
- **Routes in `lib/appserver.js`.** Allemaal achter een sessie plus `magApp === 'ja'`, en POST met de `Origin`-controle:
  - `GET /app/api/kanaal/berichten?voor=<ts>`: geeft `{ berichten (slackVorm, 50, nieuwste eerst), meer, volg, laatstGelezen, botUserId }`.
  - `GET /app/api/kanaal/draad?ts=`
  - `GET /app/api/kanaal/sinds?volg=`: geeft `{ berichten, volg }`, of `410 { opnieuw: true }`.
  - `POST /app/api/kanaal/bericht` met `{ tekst, draad? }`
  - `POST /app/api/kanaal/bewerk`
  - `POST /app/api/kanaal/weg`
  - `POST /app/api/kanaal/reactie` met `{ ts, naam, aan }`
  - `POST /app/api/kanaal/foto?draad=&tekst=`: een ruwe body tot 10 MB, apart van de grens van 64 KB.
  - `POST /app/api/kanaal/gelezen` met `{ ts }`
  - `GET /app/api/kanaal/leden`: geeft `[{ id, naam, avatar: bool }]`, plus de Kroket God.
  - `POST /app/api/kanaal/commando` met `{ tekst }`: draait `/kroketgod` via `register.commando('/kroketgod')`, met de nep-client van fase 1. De `respond`-uitvoer komt terug als effect `{ soort: 'melding' }`. In stand `slack` gaat die ook als ephemeral naar Slack (`slackRij`).
  - `GET /app/api/bestand/<id>` en `GET /app/api/avatar/<userId>`. Beide met de headers van spec §12 (`nosniff`, `inline`, het herkende type, `Content-Security-Policy: default-src 'none'`).
  - `GET /app/emoji/<naam>`: openbaar, met cache.
  - `GET /app/intern/bestand/<id>?k=` en `POST /app/intern/antwoord/<token>`. Alleen vanaf loopback en met het procesgeheim. `antwoord` verwerkt `replace_original`/`delete_original` op het postvakbericht.
  - `GET /app/api/stroom` (SSE):
    - stuurt `kanaal` (met `volg`) bij elke wijziging in de opslag
    - stuurt `postvak` (met `ongelezen`) bij een nieuw postvakbericht voor dit lid
    - stuurt elke 25 seconden een hartslag (`: hartslag`)
    - hoogstens 3 open stromen per sessie; de oudste wordt gesloten
  - **Knoppen:** de bestaande actieroute krijgt `{ bron: 'bericht', ts }` en `{ bron: 'postvak', id }`.
    - Toegestaan alleen als `actieInBlokken(<blocks van dat bericht of postvakitem>, action)`.
    - De `body` krijgt `message` (`slackVorm`), `channel: { id: kanaalId }`, `container: { type: 'message'|'ephemeral', message_ts, channel_id }` en `response_url` (intern, eenmalig, 30 minuten geldig).
- **Het postvak** (`lib/apppostvak.js`) houdt een `id` per bericht bij, plus `blocks`, en ondersteunt `vervang(userId, id, msg)` en `verwijder(userId, id)`.
- **`magApp` in stand `app`** gebruikt de eigen client, dus de kanaalleden van spec §4.

- [ ] **Step 1:** Write the failing tests.
  - **`kanaalacties.test.js`:**
    - `stand app: plaats zet het bericht en stuurt message en app_mention tegelijk`
    - `stand app: foto is file_share`
    - **`twee toestellen: dezelfde reactie tweemaal geeft één reactie`** (Review Focus 5)
    - `stand slack: plaats gebruikt de user token en zet verwachting; zonder token geen_slack`
    - `stand slack: reactie op een app-only bericht gaat lokaal en geeft reaction_added`
    - **`4.001 tekens geeft te_lang; 21e bericht binnen een minuut geeft te_vaak; 11e foto binnen een uur geeft te_vaak`** (Review Focus 4)
    - `bewerken van andermans bericht geeft niet_van_u`
  - **`appserver.test.js`:**
    - `berichten pagineert met voor`
    - **`sinds met een verouderde volg geeft 410`** (Review Focus 5)
    - `foto: svg en tekst-als-jpeg worden geweigerd; een echte png komt door met nosniff`
    - `knop onder een bericht mag alleen als die knop in dat bericht staat`
    - `knop in het postvak krijgt een response_url die het postvakitem vervangt`
    - `intern weigert zonder geheim en van buiten loopback`
    - `stroom stuurt kanaal na opslag.zet en een hartslag` (met een nep-timer)
    - `commando: respond komt terug als melding`
    - `buitenstaander krijgt op elke kanaalroute de kale melding`
    - **`tekst met <script>, <!channel> en een vervalste <@U1|naam> wordt ongewijzigd opgeslagen; de server voegt geen HTML toe`** (Review Focus 4, de server-kant)
- [ ] **Step 2:** Run `node --test lib/kanaalacties.test.js lib/appserver.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer de module, de routes en de bedrading.
- [ ] **Step 4:** Breid `scripts/rooktest/stand-app.js` uit:
  - via `kanaalActies.plaats` (niet via `h.lidZegt`) een mention, gevolgd door een antwoord van de bot
  - een knop onder het raidbord via de actieroute van de app-server (met `fetch` naar localhost en een sessie uit `appSessies`)
- [ ] **Step 5:** Run `npm test` en `node scripts/rooktest/stand-app.js`. Verwacht: groen.
- [ ] **Step 6:** Commit: `Zonder Slack: kanaal-API voor beide standen`.

### Task 9: Inloggen zonder Slack en leden zonder Slack

**Files:**
- Modify: `package.json` en `package-lock.json` (`"@simplewebauthn/server": "13.3.3"`, exact)
- Create: `lib/passkeys.js` en `lib/passkeys.test.js`
- Create: `lib/uitnodigingen.js` en `lib/uitnodigingen.test.js`
- Modify: `lib/appsessies.js`. Export:
  - `leesSleutels()` en `bewaarSleutels(d)`: de bestaande `laad`/`bewaar` van `appsleutels.json`, met mode `0o600`
  - `heeftApp(userId)`: een sessie, een token of een passkey. `index.js` geeft dit voortaan mee aan het schrijfpunt (Taak 6) in plaats van `userToken`.

  `maakSessie` bestaat al (Taak 5).
- Modify: `lib/appserver.js`. Nieuwe routes:
  - `POST /app/welkom/opties` en `/app/welkom/klaar`
  - `POST /app/login/opties` en `/app/login/klaar`
  - `POST /app/api/passkey/opties` en `/app/api/passkey/klaar`: een sleutel toevoegen als je ingelogd bent
  - `POST /app/api/uitnodiging`: een link voor een eigen tweede toestel
  - `GET /app/api/ik`: geeft `{ userId, naam, passkeys: [{ id, gemaakt, toestel }], stand, slackGekoppeld }`

  In stand `app` (`oauth: null`) zijn `/app/oauth/*` 404.
- Modify: `index.js`:
  - dashboardroutes achter `dashboardAuth`:
    - `POST /api/app/uitnodiging { userId }`: geeft `{ link }`
    - `POST /api/app/lid { naam }`: alleen in stand `app`, geeft `{ userId, link }`
    - `POST /api/app/passkeys/intrekken { userId }`
    - `POST /api/app/toelaten { userId }`: haalt het lid uit `geweerd` en geeft een nieuwe link
  - de `app`-sectie van `/api/stats`: per lid passkeys ja/nee, sinds wanneer, en een open uitnodiging
- Modify: `dashboard.html`. De app-kaart krijgt per lid "Uitnodigen" (de link met een kopieerknop), "Sleutels intrekken", en in stand `app` "Nieuw lid" en "Weer toelaten".

**Interfaces:**
- Consumes: `appSessies` (fase 1) en de opslag-meta (`geweerd`, Taak 5).
- Produces:
  - **`lib/uitnodigingen.js`:** `maakUitnodigingen({ lees, schrijf, nu })`. Geeft:
    - `maak(userId, { naam } = {}): { geheim }`: 32 bytes base64url. Alleen de sha256 wordt bewaard, met een geldigheid van 7 dagen. Een nieuwe uitnodiging voor hetzelfde lid vervangt de oude.
    - `lees(geheim): { userId, naam }|null`
    - `gebruik(geheim): boolean`: eenmalig
    - `open(): [{ userId, tot }]`
    - `nieuwLidId(bestaand: Set): string`: `UKG` plus 8 tekens `[A-Z0-9]`, zonder botsing
  - **`lib/passkeys.js`:** `maakPasskeys({ rpId, rpNaam: 'De Tempel', oorsprong, lees, schrijf, nu })`. Geeft:
    - `registratieOpties(userId, naam): Promise<{ opties, challengeId }>`
    - `verifieerRegistratie(challengeId, userId, antwoord): Promise<boolean>`
    - `loginOpties(): Promise<{ opties, challengeId }>`
    - `verifieerLogin(challengeId, antwoord): Promise<userId|null>`
    - `vanLid(userId)`
    - `trekIn(userId)`

    Een challenge staat 5 minuten in het geheugen, met het `challengeId` in het cookie `kg_challenge` (`HttpOnly`, `Secure`, `SameSite=Strict`, 300 seconden). De teller volgt `verifyAuthenticationResponse`, dus 0 gevolgd door 0 mag.
- **Wat de app-server doet:**
  - `welkom/klaar` gebruikt de uitnodiging pas na een geslaagde verificatie. Daarna `maakSessie` en het cookie van fase 1.
  - `login/klaar` controleert `magApp(userId) === 'ja'` voordat de sessie wordt afgegeven.
  - Hoogstens 10 pogingen per uur per IP, met de `ipSleutel` van fase 1.
  - `trekIn` beëindigt ook alle sessies van dat lid.
- **`users.info`** in de eigen client gebruikt voor een `UKG`-lid de naam uit de uitnodiging, via `lid(id)` in `index.js`.

- [ ] **Step 1:** `npm install --save-exact @simplewebauthn/server@13.3.3`
- [ ] **Step 2:** Write the failing tests.
  - **`uitnodigingen.test.js`:**
    - `eenmalig`
    - `verloopt na 7 dagen`
    - `alleen de hash staat in het bestand`
    - `nieuwLidId past op /^UKG[A-Z0-9]{8}$/ en botst niet`
  - **`passkeys.test.js`:** de verificatiefuncties van SimpleWebAuthn worden vervangen door stubs (injecteer `{ verifyRegistrationResponse, verifyAuthenticationResponse, generate* }`).
    - `challenge verloopt na 5 minuten`
    - `challenge is eenmalig`
    - `teller 0 → 0 mag, 5 → 3 niet`
    - `trekIn verwijdert alle sleutels van het lid`
  - **`appserver.test.js`:**
    - `welkom met verbruikte uitnodiging geeft 410`
    - `welkom/klaar geeft een sessiecookie`
    - `login van een buitenstaander geeft geen sessie`
    - `11e poging binnen het uur geeft 429`
    - `oauth-routes zijn 404 in stand app`
- [ ] **Step 3:** Run `node --test lib/uitnodigingen.test.js lib/passkeys.test.js lib/appserver.test.js`. Verwacht: FAIL.
- [ ] **Step 4:** Implementeer de modules, de routes, de dashboardroutes en de dashboardkaart.
- [ ] **Step 5:** Run `npm test`. Verwacht: groen.
- [ ] **Step 6:** Commit: `Zonder Slack: inloggen met uitnodiging en passkey, leden zonder Slack`.

### Task 10: App-schil: kroket-uiterlijk, navigatie en inloggen

**Files:**
- Modify: `app/index.html`, `app/app.css`, `app/app.js`, `app/manifest.webmanifest`
- Create: `app/sw.js` (service worker), `app/fonts/` (een OFL-display-lettertype als woff2, met licentiebestand), `app/opstart/` (opstartschermen per iPhone-formaat) en `app/instellingen.js` (één bestand met de paden en instellingen, voor een latere Capacitor-schil)
- Modify: `lib/appserver.js` (serveert `sw.js` met `Service-Worker-Allowed: /app/` en de juiste cachekoppen)
- Modify: `app/blokken.js` (de bestaande blokweergave, nu in de nieuwe stijl)

**Interfaces:**
- Consumes: de routes van fase 1, plus `/app/welkom/*`, `/app/login/*` en `/app/api/ik` (Taak 9).
- Produces:
  - **De schil met vier tabs:** **Het Kanaal**, **Het Heiligdom** (de Home), **Voor uw ogen alleen** (het postvak, met teller) en **Ik**. Het kanaalscherm zelf komt in Taak 11. Hier staat alleen de plek.
  - **JS-koppelvlak voor Taak 11:**
    - `window.Tempel = { api(pad, opties), toonVel(view), duw(scherm), terug(), toast(tekst), zetTeller(tab, n) }`
    - een element `#kanaal` als container
- **Besluiten van de eigenaar:**
  - De naam op het beginscherm is **De Tempel**. Dat staat in `manifest.name`, `short_name` en `apple-mobile-web-app-title`.
  - De sfeer **volgt de telefoon** (`prefers-color-scheme`): licht is perkament, donker is "frituurvet bij nacht".
- **Wat de app moet hebben** (spec §9):
  - `display: standalone` en `apple-mobile-web-app-status-bar-style: black-translucent`
  - `safe-area-inset` overal
  - grote titels die bij scrollen klein worden
  - schermen die van rechts inschuiven, met terugvegen vanaf de linkerrand (een gebaar binnen 24 px van de rand)
  - vellen van onderen die je omlaag wegveegt
  - trekken om te verversen in het Heiligdom en het postvak
  - View Transitions waar `document.startViewTransition` bestaat
  - 16 px in invoervelden en geen tik-highlight
  - `overscroll-behavior: contain` op vellen
  - `user-select: none` behalve in berichttekst
  - de service worker cachet de schil (HTML/CSS/JS/fonts/iconen). Is er geen netwerk, dan toont de app de laatst geladen Home met de balk "Geen verbinding met de Tempel".
  - `navigator.setAppBadge(ongelezen)` waar dat bestaat
  - de installatiehulp: herkent iOS Safari, iOS-standalone en Android Chrome, en toont stap voor stap "Zet op beginscherm" (Android: het `beforeinstallprompt`-gebeurtenis). Hij verdwijnt in standalone.
- **Inlogschermen:**
  - **"Welkom"** (`/app/welkom#geheim`): "Maak mijn sleutel", met Face ID. Lukt het niet, dan staat er een uitleg in de toon van de Kroket God.
  - **"Log in met Face ID"**, en in stand `slack` daarnaast "Log in met Slack" (fase 1).
  - Na een Slack-login zonder passkey: hoogstens één keer per week de vraag "Zet Face ID klaar, voor als Slack verdwijnt" (bewaard in `localStorage`).
- **Tab Ik:**
  - de sleutels (toevoegen, en "Link voor een ander toestel")
  - de meldingen (de plek voor Taak 12)
  - uitloggen, en in stand `slack` "Ontkoppel Slack"
  - de installatiehulp

- [ ] **Step 1:** Write the failing tests.
  - `lib/appblokken.test.js` en de bestaande weergavetests blijven groen.
  - Nieuw in `lib/appserver.test.js`:
    - `manifest heet De Tempel, standalone, met iconen 180 en 512`
    - `sw.js wordt geserveerd met Service-Worker-Allowed /app/`
    - `index.html laadt geen externe bronnen` (geen `http(s)://` in `src`/`href`, behalve het eigen pad)
- [ ] **Step 2:** Run `node --test lib/appserver.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Bouw de schil.
  - Werk mobiel eerst, op 375×812 en 390×844, plus Android 412×915.
  - Gebruik voor de vormgeving de skill `impeccable` of `fudge-design-md` als dat helpt.
  - Het dashboardpalet en de iconen zijn het vertrekpunt.
- [ ] **Step 4:** Run `npm test`. Verwacht: groen.
- [ ] **Step 5:** Controleer in de browser: start `node scripts/appmodus-proef.js` en open `http://localhost:3099/?lid=UA`. Gebruik `preview_start` met de url, `resize_window` op `mobile`, en controleer:
  - de vier tabs werken
  - een venster opent als vel en veegt weg
  - terug-vegen werkt
  - donker en licht (`resize_window` `colorScheme`)
  - de installatiehulp verschijnt
  - geen fouten in de console

  Maak per tab een schermafbeelding in licht en in donker, voor het eindverslag. Stop het proefscript daarna.
- [ ] **Step 6:** Commit: `Zonder Slack: De Tempel, het kroket-uiterlijk en inloggen met Face ID`.

### Task 11: Het kanaalscherm in de app

**Files:**
- Create: `app/kanaal.js` en `app/opmaak.js`. `opmaak.js` zet mrkdwn om naar veilige DOM en wordt gedeeld met `blokken.js`, waar de bestaande opmaakcode naartoe verhuist.
- Modify: `app/app.css`, `app/app.js` (de tab Het Kanaal), `app/blokken.js`
- Create: `lib/appopmaak.test.js`. Test `app/opmaak.js` in Node, met een minimale DOM-stub of als functie die een HTML-tekst geeft na ontsnappen. Kies wat `blokken.js` nu doet.

**Interfaces:**
- Consumes: de kanaal-API (Taak 8), `window.Tempel` (Taak 10) en `app/emoji-namen.json` (Taak 3).
- Produces:
  - **De lijst:**
    - 50 berichten, verder scrollen laadt ouder
    - een streep "ongelezen" vanaf `laatstGelezen`
    - berichten van dezelfde afzender binnen 5 minuten worden gegroepeerd
  - **Wie er spreekt:**
    - de Kroket God en decreten als perkament met zijn icoon
    - een persona met haar naam en icoon (een URL of `:emoji:`)
    - een lid met zijn avatar (`/app/api/avatar/<id>`), of een paneerbal met initialen
    - bot-blokken via `blokken.js`
  - **Onder een bericht:**
    - reacties als knoppen met een teller; je eigen reactie is gemarkeerd
    - lang indrukken of de knop "+" opent een emoji-kiezer (standaard plus de kluis, met de laatst gebruikte bovenaan, en zoeken)
    - "N antwoorden" opent de draad als vel
  - **Invoer:**
    - `@` geeft een lijst van leden en de Kroket God, die `<@ID>` invoegt
    - een tekst die begint met `/kroketgod` gaat naar `kanaal/commando`
    - de knop foto opent de fotorol of camera (`accept="image/*"`)
    - in stand `slack` zonder Slack-koppeling staat er in plaats van het invoerveld de knop "Koppel Slack om mee te praten"
  - **Je eigen bericht:** lang indrukken geeft bewerken en weghalen.
  - **Live:** SSE, met een terugval op vragen elke 5 seconden (alleen zichtbaar). Bij `visibilitychange` en na het herverbinden haalt de app `sinds` op. Een `410` herlaadt de lijst.
  - **Gelezen:** `POST gelezen` als het nieuwste bericht in beeld komt.
  - **Uit de app-periode:** in stand `slack` krijgt een bericht met `bron: 'app'` het label "alleen in de app". De API geeft daarvoor het veld `alleenApp`.
  - **Opmaak** (`app/opmaak.js`):
    - eerst alles ontsnappen, daarna opmaken
    - opmaak: `*vet*`, `_cursief_`, `~doorgestreept~`, `` `code` ``, ```` ``` ````-blokken, `>` citaten
    - `<https://…|tekst>` en kale links: alleen `http(s)` en `mailto`, met `rel="noopener noreferrer"` en `target="_blank"`
    - `<@ID>` wordt `@bijnaam`. Het deel `|naam` in een mention wordt genegeerd: de naam komt altijd uit de ledenlijst.
    - `<!here>` en dergelijke worden `@iedereen`
    - `:naam:` en `:naam::skin-tone-N:` worden een teken of een plaatje uit de kluis
    - emoji-URL's naar `127.0.0.1:3002/app/emoji/` worden herschreven naar `/app/emoji/`

- [ ] **Step 1:** Write the failing tests (`lib/appopmaak.test.js`), voor Review Focus 4:
  ```js
  assert.ok(!opmaak('<script>x</script>').includes('<script'));
  assert.ok(!opmaak('<javascript:alert(1)|klik>').includes('href="javascript'));
  assert.equal(opmaak('<@U1|Nep>', { namen: { U1: 'Bami' } }).includes('@Bami'), true);
  assert.equal(opmaak('&amp;').includes('&amp;amp;'), false);
  assert.ok(opmaak(':+1::skin-tone-3:').includes('👍🏽'));
  ```
  Verder:
  - `kale link wordt een a met rel noopener`
  - `code wordt niet verder opgemaakt`
  - `onbekende :emoji: blijft tekst`
- [ ] **Step 2:** Run `node --test lib/appopmaak.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer het kanaalscherm.
- [ ] **Step 4:** Run `npm test`. Verwacht: groen.
- [ ] **Step 5:** Controleer in de browser (`node scripts/appmodus-proef.js`, mobiel):
  - een bericht met `@Kroket God` plaatsen; het antwoord verschijnt zonder te verversen
  - een reactie zetten en weghalen
  - een draad openen en daarin antwoorden
  - `/kroketgod punten`
  - een knop onder het raidbord indrukken (zet een raid klaar in de proefstate)
  - een foto plaatsen (een kleine png)
  - je eigen bericht bewerken en weghalen
  - in donker en licht

  Maak schermafbeeldingen voor het eindverslag.
- [ ] **Step 6:** Commit: `Zonder Slack: het kanaal in De Tempel`.

### Task 12: Pushmeldingen

**Files:**
- Modify: `package.json` en `package-lock.json` (`"web-push": "4.0.0"`, exact)
- Create: `lib/apppush.js` en `lib/apppush.test.js`
- Modify: `app/sw.js` (`push` en `notificationclick` openen het juiste scherm) en `app/app.js` (de tab Ik: meldingen aan per soort, toestemming met een tik, abonneren)
- Modify: `lib/appserver.js` (routes `GET /app/api/push/sleutel`, `POST /app/api/push/abonneer`, `POST /app/api/push/afmelden`, `POST /app/api/push/voorkeur`)
- Modify: `lib/apppostvak.js` (een haak `bijNieuw(userId, bericht)`)
- Modify: `index.js`:
  - `stuurPush` aanroepen in `deelZakgeldUit` (winst, "U ontving uw zakgeld: 5 punten") en in `weekvijandBeurt` (weekvijand, per geraakt lid)
  - en bij de trekking van de Frituurloterij en de Vetbad-jackpot. Zoek die met `grep -n "jackpot\|trekking"`, en kies de plek waar de winnaar vaststaat.

**Interfaces:**
- Produces: `maakPush({ webpush, lees, schrijf, nu, tijdzone: 'Europe/Amsterdam' })`. Dat bewaart de VAPID-sleutels en abonnementen in `apppush.json` (mode `0o600`, in `.gitignore`, niet in de backup), en geeft:
  - `publiekeSleutel()`
  - `abonneer(userId, sub)` en `afmelden(userId, endpoint)`
  - `voorkeuren(userId)` en `zetVoorkeur(userId, soort, aan)`
  - `async stuur(userId, soort, tekst, scherm): 'verstuurd'|'nacht'|'dagmax'|'uit'|'geen-abonnement'`
- **Regels:** zie Global Constraints. De dagteller hoort bij de Amsterdamse datum. Een `404`/`410` van de pushdienst verwijdert dat abonnement.
- **Persoonlijk:**
  - `postvak.bijNieuw` stuurt een `persoonlijk`-melding.
  - Een nieuw kanaalbericht van een ander met `<@userId>` stuurt een `persoonlijk`-melding aan dat lid (`opslag.op('wijziging')`).
  - De tekst is altijd `De Kroket God heeft iets voor u`.
- **Winst en weekvijand:** met de echte tekst.

- [ ] **Step 1:** `npm install --save-exact web-push@4.0.0`
- [ ] **Step 2:** Write the failing tests (`lib/apppush.test.js`, met een stub voor `webpush`):
  - `vierde melding op een dag geeft dagmax`
  - `om 22:30 en 07:59 Amsterdam geeft nacht; om 08:00 verstuurd`
  - `dagteller loopt over de Amsterdamse middernacht, ook rond de zomertijd` (nep-`nu` op 29 maart 2026)
  - `persoonlijk krijgt altijd de neutrale tekst`
  - `soort uit geeft uit`
  - `410 van de pushdienst verwijdert het abonnement`
  - `vapid-sleutels worden één keer gemaakt en daarna hergebruikt`
- [ ] **Step 3:** Run `node --test lib/apppush.test.js`. Verwacht: FAIL.
- [ ] **Step 4:** Implementeer de module, de routes, de service worker, de tab Ik en de haken.
- [ ] **Step 5:** Run `npm test`. Verwacht: groen.
- [ ] **Step 6:** Commit: `Zonder Slack: pushmeldingen`.

### Task 13: Overstappen en de emojikluis in het dashboard

**Files:**
- Modify: `index.js` (dashboardroutes, zie hieronder)
- Modify: `dashboard.html`: de kaarten **Stand** en **Emojikluis**
- Create: `lib/overstap.js` en `lib/overstap.test.js` (de pure controles en de volgorde)

**Interfaces:**
- Consumes: de opslag-meta, `instelling`/`zetInstelling` (`kanaalModus`), `appSessies`/passkeys, de emojikluis en `postToChannel`.
- Produces:
  - **`GET /api/stand`** geeft:
    - `stand`
    - `import: { berichten, klaar }`
    - `emoji` (aantal) en `avatars` (aantal)
    - `passkeys: { met, totaal }`
    - `laatsteSpiegel`
    - `opslag: { tekstMB, bestandenMB, emojiMB, avatarsMB }`
    - `ukgLeden: [{ id, naam }]`
    - `geweerdNogUitSlack`
  - **`POST /api/stand/overstappen { naar: 'app'|'slack', bevestiging }`.** `bevestiging` moet exact `OVERSTAPPEN` zijn. `naar === huidige` geeft 409.
    - **Naar `app`:** is Slack bereikbaar (`auth.test` binnen 5 seconden), dan plaatst de bot het afscheid in Slack. Daarna `kanaalModus` op `'app'`, een 200, en na 1 seconde `process.exit(0)`.
    - **Naar `slack`:** geeft 409 met de namen zolang er `UKG`-leden zijn. Anders `kanaalModus` op `'slack'`, voor wie in de app-periode geweerd is `nogUitSlack: true`, en daarna `exit` zoals hierboven.
    - Alles komt in de auditlog.
    - De tekst van het afscheid: `⚜️ De Kroket God verhuist naar De Tempel. Wie zijn sleutel heeft, vindt Hem hier: <APP_BASIS_URL>/app/`
  - **`GET /api/emojikluis`:** geeft `{ emoji: [{ naam, url }], kandidaten: [{ naam, url }] }`. De kandidaten zijn gegoten emoji die nog niet in de kluis staan. Lees ze op dezelfde plek uit waar het dashboard van de Emojigieterij ze nu vandaan haalt (zoek op `emojiGieterijDashboard`).
  - **`POST /api/emojikluis { naam, data (base64), type }`** en **`POST /api/emojikluis/opnemen { naam }`.** Beide gaan via `emojiKluis.zet`. Daarna weet `emoji.list` het meteen.

- [ ] **Step 1:** Write the failing tests (`lib/overstap.test.js`):
  - `bevestiging anders dan OVERSTAPPEN geeft 400`
  - `naar slack met UKG-leden geeft 409 met namen`
  - `naar app plaatst eerst het afscheid, dan de instelling, dan exit` (volgorde met spies)
  - `naar slack zet nogUitSlack voor de geweerden`
  - `afscheid mislukt (Slack onbereikbaar): overstap gaat door`
- [ ] **Step 2:** Run `node --test lib/overstap.test.js`. Verwacht: FAIL.
- [ ] **Step 3:** Implementeer de module, de routes en de dashboardkaarten. De knop vraagt om de bevestiging te typen.
- [ ] **Step 4:** Rooktest (`scripts/rooktest/stand-app.js`, uitbreiding): `POST /api/emojikluis` met een kleine gif, daarna `client.emoji.list()` die hem bevat, en `reactions.add` met die naam die lukt.
- [ ] **Step 5:** Run `npm test` en de rooktest. Verwacht: groen.
- [ ] **Step 6:** Commit: `Zonder Slack: overstapknop en emojikluis in het dashboard`.

### Task 14: De uitgestelde punten van fase 1

**Files:**
- Modify: `lib/appserver.js`, `lib/appsessies.js`, `lib/appschermen.js`, `lib/appclient.js`, `app/app.js`, `index.js` (`appEmoji`), `compose.yml` en de bijbehorende tests
- Create: `lib/compose.test.js`

**Interfaces:**
- Consumes: alles van fase 1. Er komen geen nieuwe koppelvlakken bij.

Repareer elk punt met een test die eerst faalt:
1. **Eén IP kan alle logins een uur blokkeren**, omdat het algemene budget eerst wordt gecontroleerd.
   - Fix: eerst het budget per IP, en alleen geslaagde controles per IP tellen mee voor het algemene budget.
   - Test: 20 pogingen van IP A blokkeren IP B niet.
2. **Na de client-time-out van 30 seconden toont de app "probeer opnieuw" terwijl de actie misschien nog loopt.** Dat geeft het risico op een dubbele actie.
   - Fix: de app stuurt een `idempotentieSleutel` per tik. De server onthoudt die 10 minuten per sessie en geeft bij herhaling het eerste antwoord terug (of 409 "nog bezig"). De tekst wordt "Uw verzoek is mogelijk nog onderweg. Kijk eerst in het Heiligdom."
   - Test: dezelfde sleutel tweemaal geeft één uitvoering.
3. **De token wordt bewaard bij `voltooiPoging` in plaats van bij het afgeven van de sessie.**
   - Fix: bewaren in `haalSessie`/`wisselCode`, op het moment van afgeven. Een poging die nooit wordt afgegeven, laat geen token achter.
   - Test: een verlopen poging zonder afgifte laat geen token in `appsleutels.json`.
4. **De emojikaart wordt bij elke Home-laad opgehaald.**
   - Fix: de app-server stuurt de emoji alleen mee als de app ze niet al heeft (`?emojiVersie=`). De versie volgt de inhoud van de kluis/`emoji.list`.
   - Test: de tweede Home-laad met dezelfde versie bevat geen `emoji`.
5. **`.5` wordt geweigerd in decimale velden.**
   - Fix: de regex `/^-?(\d+(\.\d+)?|\.\d+)$/`.
   - Test: `.5` en `-.5` zijn toegestaan, `5.` niet.
6. **De slaapjes van 10 ms in een servertest.** Vervang ze door wachten op een belofte of gebeurtenis.
7. **De args van een ephemeral kunnen laat nog veranderen.**
   - Fix: een diepe kopie (`structuredClone`) op het moment van opvangen in `lib/appclient.js`.
   - Test: de args na de aanroep veranderen, waarna het effect gelijk blijft.
8. **Een actiehandler die `respond()` gebruikt, zou alleen in de app antwoorden.**
   - Fix: in stand `slack` stuurt `respond` in de app-server ook een ephemeral naar Slack (`slackRij`), net als bij een commando. In stand `app` alleen naar de app.
   - Test: `respond` geeft in stand `slack` één melding in de app plus één aanroep op de `slackRij`.

De Cloudflare Tunnel (spec §13, besluit van de eigenaar na het plan):

9. **`cloudflared` in `compose.yml`.**
   - Een nieuwe service `cloudflared`:
     - image `cloudflare/cloudflared:<tag>`, met de nieuwste release van https://github.com/cloudflare/cloudflared/releases als vaste tag, nooit `latest`. Noteer de tag in het rapport.
     - `container_name: kroketgod-tunnel` en `restart: unless-stopped`
     - `profiles: ["tempel"]`
     - `command: tunnel --no-autoupdate run`
     - `environment: - TUNNEL_TOKEN=${TUNNEL_TOKEN:-}`
     - `mem_limit: 128m` en `logging: *logging`
   - Het commentaar bij `127.0.0.1:3002:3002` zegt dat `cloudflared` de poort over het compose-netwerk bereikt, en niet meer dat het via Tailscale Funnel gaat. Het commentaar bovenaan noemt de tunnel en het profiel. `deploy.sh` hoeft niet te veranderen: `docker compose up -d` leest `COMPOSE_PROFILES` uit de `.env` naast `compose.yml`.
   - Test (`lib/compose.test.js`, tekstcontroles zonder YAML-dependency):
     - `cloudflared` heeft `profiles:` met `tempel`
     - de image-tag is niet `latest`
     - `TUNNEL_TOKEN` komt alleen als `${TUNNEL_TOKEN...}` voor en heeft nergens een letterlijke waarde
     - `127.0.0.1:3002:3002` staat er nog
     - `3002` staat nergens zonder `127.0.0.1:` ervoor
10. **Het IP van de bezoeker achter Cloudflare.**
    - Fix: `clientIp` in `lib/appserver.js` neemt `CF-Connecting-IP`, anders het laatste adres in `X-Forwarded-For`, anders het socketadres. Het commentaar noemt Cloudflare, niet Tailscale.
    - Test: met `CF-Connecting-IP: 203.0.113.7` en `X-Forwarded-For: 198.51.100.1, 198.51.100.9` telt de grens per IP op `203.0.113.7`. Zonder `CF-Connecting-IP` geldt `198.51.100.9`.
11. **`Cache-Control` op elk antwoord** (Global Constraints, Bereikbaarheid).
    - Fix: één plek in `lib/appserver.js` die de header zet voordat een antwoord vertrekt, per routeklasse.
    - Test: een tabel van routes met hun klasse loopt alles af en vergelijkt de header exact:
      - schil: `/app/`, `/app/sw.js` en het manifest
      - openbaar: een lettertype, een icoon en `/app/emoji/<naam>`
      - privé: `/app/api/kanaal/berichten`, `/app/api/stroom`, `/app/api/bestand/<id>`, `/app/api/avatar/<userId>` en de postvak-route van fase 1
      - ook een 401 en een 404

- [ ] **Step 1:** Write the 11 failing tests in de bestaande testbestanden (en `lib/compose.test.js`).
- [ ] **Step 2:** Run `npm test`. Verwacht: de 11 nieuwe tests falen.
- [ ] **Step 3:** Repareer.
- [ ] **Step 4:** Run `npm test`. Verwacht: groen.
- [ ] **Step 5:** Commit: `Zonder Slack: uitgestelde punten van fase 1 opgelost`.

### Task 15: Eindcontrole

**Files:**
- Create: `scripts/rooktest/stand-app-breed.js`
- Modify: `docs/superpowers/specs/2026-12-11-zonder-slack-design.md` (alleen de afwijkingen, onder "Bij de bouw")
- Create: `docs/zonder-slack-eigenaar.md` (de stappen voor de eigenaar uit spec "Wat de eigenaar zelf doet", plus de uitkomst van de proef)

**Interfaces:**
- Consumes: alles.

- [ ] **Step 1:** Schrijf `stand-app-breed.js`.
  - Loop in stand `app` elke `app.action`-constraint uit het register één keer af met een klik van seedlid `UA`, met een plausibele `action`. Waar een handler een bord of state nodig heeft, mag hij netjes weigeren.
  - Wat de test vereist:
    - geen onafgevangen fouten
    - geen `unknown_method` in de log
    - geen `channel_not_found` in de log, behalve voor testkanaalfuncties
  - Draai ook een cron-tik van de regie (zoals bestaande rooktests via `index.regieTik`) en de opstart-inhaalslagen (`backfillActiviteitUitSlack`, `backfillArchiefUitSlack`) tegen de eigen client.
- [ ] **Step 2:** Run `npm test`, alle rooktests in `scripts/rooktest/` en de nieuwe brede test. Verwacht: alles groen. Leg de aantallen vast.
- [ ] **Step 3:** Doorloop alles in de browser via `node scripts/appmodus-proef.js`:
  - mobiel licht en donker, en Android-formaat
  - inloggen via welkom (alleen tot de passkey-prompt, want die kan niet worden afgerond zonder toestel)
  - kanaal, draad, reactie, commando, knop, postvak en Heiligdom
  - de installatiehulp
  - het dashboard (`http://localhost:3001/dashboard` met het nep-token), met de kaarten Stand en Emojikluis

  Maak schermafbeeldingen voor de eigenaar.
- [ ] **Step 4:** Schrijf `docs/zonder-slack-eigenaar.md` en werk de spec bij met wat anders is gegaan.
- [ ] **Step 5:** Commit: `Zonder Slack: eindcontrole`.
