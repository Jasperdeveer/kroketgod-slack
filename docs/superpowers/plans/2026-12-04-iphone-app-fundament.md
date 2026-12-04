# iPhone-app, stap 1: het fundament — bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** De eigenaar logt op zijn iPhone in met Slack en speelt via een webapp op zijn beginscherm alles wat de Slack-Home biedt (Home, vensters, knoppen, invoer, privéberichten), op dezelfde data en met dezelfde kanaalmeldingen.

**Architecture:** Een tweede HTTP-listener (poort 3002) in het botproces, via Tailscale Funnel publiek. De app vraagt de Slack-blokken op die de bot nu al bouwt en tekent ze zelf. Een tik draait de bestaande Bolt-handler, uit een register dat `app.action`/`app.view` spiegelt, met een nep-client die views en ephemerals opvangt en de rest naar Slack doorgeeft. Alleen knoppen die de sessie echt getoond kreeg, mogen worden uitgevoerd.

**Tech Stack:** Node 20 (CommonJS), `@slack/bolt` 4 (bestaand), `node:http`, `node:crypto`, `node:test`. Frontend: losse HTML/JS/CSS zonder framework of bouwstap.

**Spec:** `docs/superpowers/specs/2026-12-04-iphone-app-design.md` (§1, §2, §3 en §7; stappen 2-5 krijgen eigen plannen).

## Global Constraints

- Alleen het botproces schrijft state; de app schrijft nooit rechtstreeks een bestaand JSON-bestand.
- Poort 3002 serveert alleen app-routes; het dashboard (3001) blijft alleen via Tailscale. `compose.yml`: `"127.0.0.1:3002:3002"`.
- User scopes: `chat:write`, `reactions:write`. Extra bot scope in dezelfde herinstallatie: `groups:history`.
- Inlogpoging 10 minuten geldig; koppelcode 6 cijfers, hoogstens 5 pogingen; sessie 90 dagen, verlengd bij gebruik.
- Sessiecookie `kg_sessie`: `HttpOnly; Secure; SameSite=Lax; Path=/app; Max-Age=7776000`. Pogingcookie `kg_poging`: zelfde vlaggen, `Path=/app/oauth; Max-Age=600`.
- Elke POST: `Origin` gelijk aan de origin van `APP_BASIS_URL`, anders 403. Body hoogstens 64 KB, anders 413.
- Getoonde schermen per sessie: laatste 10, hoogstens 30 minuten oud.
- Postvak: hoogstens 50 berichten per lid, niets ouder dan 7 dagen.
- User tokens gaan nooit naar de telefoon, staan alleen in `appsleutels.json` (mode 0600), dat niet in git en niet in `backups/` mag.
- Instelling `appToegang`: `eigenaar` (standaard) of `iedereen`. Eigenaar = `OPPERKROKET_ID`.
- Buitenstaander (`isBuitenstaander`) krijgt exact `Deze app is niet beschikbaar.` en zijn token wordt ingetrokken (`auth.revoke`).
- Een fout in het app-deel stopt nooit het proces en raakt Slack-verkeer niet.
- Teksten in de app: Nederlands, in de stem van de Kroket God waar het een melding aan een lid is.
- Bouwen op een nieuwe branch `iphone-app` vanaf `wereld-tribunaal-weekvijand`, in een eigen worktree (de hoofdmap heeft lopend werk in `index.js`).

## Review Focus

1. **Sessie verlopen of ingetrokken terwijl de app open staat** → de app toont het inlogscherm, geen leeg scherm of foutlus. (Task 6, test `401 zonder geldige sessie`; Task 9, handmatige check)
2. **Tik op een knop van een oud scherm** (na herstart of na 30 minuten) → de server weigert met `verlopen`, de app haalt de Home opnieuw op. (Task 7, test `actie op onbekend scherm geeft verlopen`)
3. **Een handler die gooit of blijft hangen** → de app krijgt binnen 20 s een melding, de bot draait door. (Task 7, test `handler die gooit` en `handler die hangt`)
4. **Namen, citaten en gasten met HTML of `<script>` erin** → alles wordt geëscaped weergegeven. (Task 8, test `escapet html in mrkdwn en plain_text`)
5. **Dubbel tikken** → de tweede actie van dezelfde sessie terwijl de eerste loopt krijgt `bezig`, de handler draait één keer. (Task 7, test `gelijktijdige actie krijgt bezig`)

---

### Task 1: Het register van handlers

**Files:**
- Create: `lib/appregister.js`
- Test: `lib/appregister.test.js`
- Modify: `index.js` — direct na de afsluitende `});` van `const app = new App({` (regel 732), vóór de eerste `app.action` (regel 2870)

**Interfaces:**
- Produces: `maakRegister() → { spiegel(app): void, acties(actionId: string, blockId?: string): Function[][], views(callbackId: string, type: 'view_submission'|'view_closed'): Function[][], aantal(): { acties: number, views: number } }`. Elke treffer is de lijst listeners van één registratie, in registratievolgorde. In `index.js`: `const appRegister = maakRegister(); appRegister.spiegel(app);`

- [ ] **Step 1: Write the failing tests**

```js
test('string-constraint matcht alleen exact action_id', () => { /* registreer 'open_offer'; acties('open_offer').length === 1; acties('open_offer2').length === 0 */ });
test('regex-constraint matcht', () => { /* /^casino_(naar|inzet|zet)_/ → acties('casino_zet_3').length === 1 */ });
test('object-constraint matcht op action_id én block_id', () => { /* {action_id:'x', block_id:'b'}: acties('x','b') 1, acties('x','c') 0 */ });
test('alle passende registraties komen terug, in volgorde', () => { /* /^beurs_/ en 'beurs_koop_1' → 2 treffers, eerste is de regex */ });
test('app.view string = view_submission, object met type view_closed', () => { /* views('modal_offer','view_submission') 1; views('modal_casino','view_closed') 1; views('modal_casino','view_submission') 0 */ });
test('spiegel roept het origineel nog steeds aan', () => { /* nep-app met action/view die tellen; na spiegel + registratie is het origineel 1× aangeroepen met dezelfde argumenten */ });
```

- [ ] **Step 2: Run** `node --test lib/appregister.test.js` — Expected: FAIL (`Cannot find module './appregister.js'`)
- [ ] **Step 3: Implement `maakRegister()` in `lib/appregister.js`** — `spiegel` vervangt `app.action`/`app.view` door een wrapper die `{constraint, listeners}` bewaart en het origineel aanroept. Matching zoals Bolt: string exact, RegExp `.test`, object: elke opgegeven sleutel (`action_id`, `block_id`, `callback_id`, `type`) moet passen. Voor `app.view` betekent een string of RegExp `type: 'view_submission'`, en een object zonder `type` ook.
- [ ] **Step 4: Run** `node --test lib/appregister.test.js` — Expected: PASS
- [ ] **Step 5: Hook in `index.js`** — `require('./lib/appregister.js')` bij de andere lib-requires; de twee regels na regel 732. Run `node -e "require('./lib/appregister.js')"` en `npm test` — Expected: alle bestaande tests PASS.
- [ ] **Step 6: Commit** — `git add lib/appregister.js lib/appregister.test.js index.js && git commit -m "iPhone-app: register dat app.action en app.view spiegelt"`

### Task 2: De nep-Slack-client

**Files:**
- Create: `lib/appclient.js`
- Test: `lib/appclient.test.js`

**Interfaces:**
- Produces: `maakNepClient(echteClient, userId: string) → { client, effecten: Effect[] }` en `nieuwViewId() → string` (prefix `V-app-`).
  `Effect = { soort: 'home', view } | { soort: 'open'|'push', id, view } | { soort: 'update', id, view } | { soort: 'melding', text, blocks }`.
  `client.isAppClient === true`.

- [ ] **Step 1: Write the failing tests**

```js
test('views.open wordt opgevangen en geeft een V-app-id', async () => { /* res.view.id begint met 'V-app-'; effecten[0] = {soort:'open', id: res.view.id, view}; echte views.open nooit aangeroepen */ });
test('views.push idem met soort push', async () => {});
test('views.update met V-app-id wordt opgevangen, met ander id doorgegeven', async () => { /* view_id 'V-app-1' → effect update; view_id 'V123' → echte views.update 1× */ });
test('views.publish voor deze gebruiker = home-effect, voor een ander naar Slack', async () => {});
test('chat.postEphemeral aan deze gebruiker = melding, aan een ander naar Slack', async () => {});
test('al het andere gaat ongewijzigd door', async () => { /* chat.postMessage, reactions.add, conversations.members: echte functie aangeroepen met dezelfde args, returnwaarde doorgegeven */ });
test('isAppClient is true', () => {});
```

- [ ] **Step 2: Run** `node --test lib/appclient.test.js` — Expected: FAIL
- [ ] **Step 3: Implement `maakNepClient` in `lib/appclient.js`** — een `Proxy` over `echteClient`; alleen de namespaces `views` en `chat` krijgen een eigen proxy die de vijf methoden onderschept en de rest (gebonden aan de echte namespace) doorgeeft. Returnwaarden: open/push `{ ok: true, view: { id } }`, update `{ ok: true, view: { id: view_id } }`, publish `{ ok: true }`, postEphemeral `{ ok: true, message_ts: '0' }`.
- [ ] **Step 4: Run** `node --test lib/appclient.test.js` — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: nep-client die views en ephemerals opvangt"`

### Task 3: Getoonde schermen en de actiecontrole

**Files:**
- Create: `lib/appschermen.js`
- Test: `lib/appschermen.test.js`

**Interfaces:**
- Produces: `maakSchermen({ maxSchermen = 10, maxLeeftijdMs = 1_800_000, nu = Date.now } = {}) → { onthoud(sessie: string, schermId: string, view): void, scherm(sessie, schermId): view|null, sluit(sessie, schermId): void, vergeet(sessie): void, magActie(sessie, schermId, { action_id, block_id, value, selected_option, selected_options }): boolean, magIndienen(sessie, schermId, stateValues): boolean }`. Home heeft `schermId` `'home'`; een ephemeral krijgt `'E-' + random`.

- [ ] **Step 1: Write the failing tests**

```js
test('knop uit een getoonde Home mag, met andere value niet', () => {});
test('knoppen in section.accessory, actions, card.actions, carousel-kaarten en container.child_blocks tellen mee', () => {});
test('static_select: alleen een getoonde optie mag', () => {});
test('users_select en multi_static_select: users_select vrij, multi alleen getoonde opties', () => {});
test('actie op onbekend of gesloten scherm mag niet', () => {});
test('scherm ouder dan 30 minuten telt niet meer', () => { /* nu() verschuiven */ });
test('elfde scherm duwt het oudste eruit', () => {});
test('magIndienen: radio/select-waarde buiten de opties wordt geweigerd, vrije tekst mag', () => {});
test('sessies zien elkaars schermen niet', () => {});
```

- [ ] **Step 2: Run** `node --test lib/appschermen.test.js` — Expected: FAIL
- [ ] **Step 3: Implement `maakSchermen` in `lib/appschermen.js`** — loop recursief door `blocks` (section.accessory, actions.elements, input.element, card.actions, carousel.elements, container.child_blocks) en bewaar per scherm per `action_id` de toegestane waarden: knop `value ?? ''`, select/radio/checkboxes/overflow de optiewaarden (ook uit `option_groups`), `users_select`/tekstinvoer = vrij. In geheugen; een herstart wist alles (de app haalt dan de Home opnieuw op).
- [ ] **Step 4: Run** `node --test lib/appschermen.test.js` — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: alleen getoonde knoppen mogen worden ingedrukt"`

### Task 4: Inlogpogingen, sessies en tokens

**Files:**
- Create: `lib/appsessies.js`
- Test: `lib/appsessies.test.js`
- Modify: `lib/instellingen.js` (default `appToegang: 'eigenaar'`, `APP_TOEGANG = ['eigenaar','iedereen']`, whitelist in `saveInstellingen` zoals `homeVersie`), `lib/instellingen.test.js`
- Modify: `.gitignore` (`appsleutels.json`, `appberichten.json`, `apppush.json`), `lib/backup.js` (`appsleutels.json` in `BACKUP_NEGEER`, met de reden in één regel)

**Interfaces:**
- Produces (bestand `appsleutels.json`, geschreven met `writeJSON` en daarna `fs.chmodSync(pad, 0o600)`):
  - `startPoging() → { pogingId: string, geheim: string }`
  - `voltooiPoging(pogingId, { userId, token, scope }, geheimUitCookie?: string) → { status: 'gebonden' } | { status: 'code', code: string } | { status: 'onbekend' }`
  - `haalSessie(pogingId, geheim) → { status: 'klaar', sessie: string, userId } | { status: 'wacht'|'code'|'onbekend' }`
  - `wisselCode(pogingId, geheim, code) → { status: 'klaar', sessie, userId } | { status: 'fout', over: number } | { status: 'onbekend' }`
  - `zoekSessie(sessie) → { userId, verlengen: boolean } | null`
  - `beeindigSessie(sessie): void`
  - `ontkoppel(userId) → string|null` (de ingetrokken token, voor `auth.revoke`)
  - `gekoppeld() → Array<{ userId, gekoppeld: string, laatst: string|null }>`
  - `userToken(userId) → string|null`
  - Geheimen, codes en sessies staan alleen als sha256 in het bestand; vergelijken met `crypto.timingSafeEqual`.

- [ ] **Step 1: Write the failing tests** (`KROKET_STATE_DIR` naar een tijdelijke map, zoals `lib/instellingen.test.js`)

```js
test('poging met juist cookie wordt gebonden en levert een sessie op', () => {});
test('poging zonder cookie geeft code; haalSessie blijft op code staan', () => {});
test('wisselCode met juiste code én geheim geeft sessie; met juiste code en verkeerd geheim niet', () => {});
test('na 5 foute codes is de poging onbekend', () => {});
test('poging ouder dan 10 minuten is onbekend', () => {});
test('sessie geldt 90 dagen en verlengen is true na een dag', () => {});
test('ontkoppel geeft de token terug en wist alle sessies van dat lid', () => {});
test('bestand bevat geen geheim, code of sessie in leesbare vorm', () => { /* JSON.stringify(bestand) bevat geen van de teruggegeven strings */ });
test('bestand heeft mode 0600', () => {});
test('appToegang: standaard eigenaar, accepteert iedereen, weigert onzin', () => {}); // in instellingen.test.js
```

- [ ] **Step 2: Run** `node --test lib/appsessies.test.js lib/instellingen.test.js` — Expected: FAIL
- [ ] **Step 3: Implement `lib/appsessies.js` en de instelling** — willekeur met `crypto.randomBytes(32)` (geheim, sessie) en `crypto.randomInt(0, 1_000_000)` met voorloopnullen (code); tijd injecteerbaar via een optionele `nu`-parameter of `Date.now` stubben in de test.
- [ ] **Step 4: Run** `node --test lib/appsessies.test.js lib/instellingen.test.js` — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: inlogpogingen met toestelbinding, sessies en tokens"`

### Task 5: Het postvak "Voor uw ogen alleen"

**Files:**
- Create: `lib/apppostvak.js`
- Test: `lib/apppostvak.test.js`
- Modify: `index.js:4874` (`postEphemeral`)

**Interfaces:**
- Produces (bestand `appberichten.json`): `bewaarBericht(userId, { text, blocks }): void`, `postvak(userId) → Array<{ id, tijd, text, blocks, gelezen }>` (nieuwste eerst), `markeerGelezen(userId): void`, `ongelezen(userId) → number`.
- In `postEphemeral`: na een geslaagde `client.chat.postEphemeral`, `if (!client.isAppClient) bewaarBericht(userId, { text: payload.text, blocks: payload.blocks })`, in een eigen try/catch die alleen logt.

- [ ] **Step 1: Write the failing tests**

```js
test('bewaart en geeft nieuwste eerst', () => {});
test('hoogstens 50 per lid, oudste valt weg', () => {});
test('ouder dan 7 dagen verdwijnt', () => {});
test('ongelezen telt tot markeerGelezen', () => {});
test('leden zien elkaars postvak niet', () => {});
```

- [ ] **Step 2: Run** `node --test lib/apppostvak.test.js` — Expected: FAIL
- [ ] **Step 3: Implement `lib/apppostvak.js` en de regel in `postEphemeral`**
- [ ] **Step 4: Run** `npm test` — Expected: PASS (ook alle bestaande tests)
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: privéberichten bewaren voor het postvak"`

### Task 6: App-server, deel 1: listener, statische app en inloggen

**Files:**
- Create: `lib/appserver.js`
- Test: `lib/appserver.test.js`
- Modify: `index.js` — na `await app.start()` (regel 22491): `startAppServer(...)` met de echte deps; `compose.yml` (poort), `.env.example` (`SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `APP_BASIS_URL` met één regel uitleg), `deploy.sh` (de map `app/` kopiëren zoals `lib/`)

**Interfaces:**
- Consumes: Task 4 (`lib/appsessies.js`), Task 3, Task 2, Task 1, Task 5.
- Produces: `startAppServer({ poort = 3002, basisUrl: string, deps }) → http.Server` met
  `deps = { register, echteClient, sessies, schermen, postvak, publiceerHome(client, userId): Promise<void>, magApp(userId) → Promise<'ja'|'buitenstaander'|'dicht'>, oauth: { authorizeUrl(state) → string, wissel(code) → Promise<{ userId, teamId, token, scope }>, trekIn(token) → Promise<void> }, teamId: string, kanaalId: string, botUserId: string, namen() → Record<string,string>, emoji() → Promise<Record<string,string>>, timeoutMs?: number }`.
- Routes in dit deel: `GET /app/` + statische whitelist (`index.html`, `app.js`, `blokken.js`, `app.css`, `manifest.webmanifest`, `icoon-180.png`, `icoon-512.png`); `POST /app/oauth/start → { url }` + `kg_poging`; `GET /app/oauth/callback?code&state → HTML`; `GET /app/oauth/status?poging= → { status }` (+ `kg_sessie` bij klaar); `POST /app/oauth/code { poging, code } → { status, over? }`; `POST /app/api/uitloggen` (alleen deze sessie); `POST /app/api/ontkoppel` (alle sessies plus de token, via `sessies.ontkoppel` + `oauth.trekIn`).
- `namen()` = `bijnaam` per lid uit `loadMembers()`; `emoji()` = `app.client.emoji.list()` → `{ naam: url }`, 24 uur gecachet (aliassen `alias:x` opgelost).
- In `index.js`: `magApp` = buitenstaander via `isBuitenstaander(app.client, userId)` (10 minuten cache), anders `'dicht'` als `instelling('appToegang') === 'eigenaar' && userId !== OPPERKROKET_ID`, anders `'ja'`. `oauth.wissel` via `app.client.oauth.v2.access({ client_id, client_secret, code, redirect_uri })` → `authed_user.id`, `authed_user.access_token`, `authed_user.scope`, `team.id`. Authorize-URL: `https://slack.com/oauth/v2/authorize?client_id=…&user_scope=chat:write,reactions:write&redirect_uri=<APP_BASIS_URL>/app/oauth/callback&state=<pogingId>`. Ontbreekt `APP_BASIS_URL` of `SLACK_CLIENT_SECRET`, dan start de app-server niet en logt hij één regel.

- [ ] **Step 1: Write the failing tests** (server op poort 0 met nep-deps; requests met `fetch`)

```js
test('serveert index.html en weigert paden buiten de whitelist', async () => { /* /app/../index.js en /app/lib/x → 404 */ });
test('zet CSP, nosniff en no-referrer op elk antwoord', async () => {});
test('POST zonder of met vreemde Origin → 403', async () => {});
test('body boven 64 KB → 413', async () => {});
test('401 zonder geldige sessie op /app/api/*', async () => {});
test('volledige login met cookie: start → callback met kg_poging → status klaar met kg_sessie', async () => {});
test('login zonder cookie: callback toont 6 cijfers, status=code, code wisselen geeft sessie', async () => {});
test('callback van ander team → niet beschikbaar en token ingetrokken', async () => {});
test('buitenstaander → exact "Deze app is niet beschikbaar." en trekIn aangeroepen', async () => {});
test('dicht voor niet-eigenaar → vriendelijke weigering, token ingetrokken', async () => {});
test('meer dan 20 starts per uur van één IP → 429', async () => {});
test('geen enkel antwoord bevat ooit de user token', async () => { /* nep-token 'xoxp-GEHEIM' door de hele login; geen body of header bevat hem */ });
test('ontkoppel wist sessies en roept trekIn aan met de token', async () => {});
test('een gooiende route geeft 500 en de server blijft luisteren', async () => {});
```

- [ ] **Step 2: Run** `node --test lib/appserver.test.js` — Expected: FAIL
- [ ] **Step 3: Implement deel 1 van `lib/appserver.js`** — `node:http`; statische bestanden uit `path.join(__dirname, '..', 'app')` via een vaste map naam→content-type; elke request in try/catch met `console.error('⚠️ App:', …)`; `server.on('error')` logt alleen. CSP: `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`. Callbackpagina's zijn kleine HTML-strings in de stem van de Kroket God; de codepagina zegt erbij dat je de code aan niemand geeft.
- [ ] **Step 4: Run** `node --test lib/appserver.test.js` — Expected: PASS
- [ ] **Step 5: Wire in `index.js`, `compose.yml`, `.env.example`, `deploy.sh`** — Run `npm test` — Expected: PASS
- [ ] **Step 6: Commit** — `git commit -m "iPhone-app: app-server met Slack-login en toestelbinding"`

### Task 7: App-server, deel 2: Home, acties, vensters en postvak

**Files:**
- Modify: `lib/appserver.js`
- Test: `lib/appserver.test.js`

**Interfaces:**
- Consumes: Task 1-6.
- Produces (routes, allemaal met sessie, `magApp === 'ja'`, anders 401/403):
  - `GET /app/api/home → { effecten: Effect[], ctx: { namen, emoji }, ongelezen: number }` — roept `deps.publiceerHome(nepClient, userId)` aan.
  - `POST /app/api/actie { schermId, action: { action_id, block_id, type, value?, selected_option?, selected_options?, selected_user? }, state? } → { effecten }`
  - `POST /app/api/venster { schermId, state } → { effecten, fouten?: Record<blockId, string> }`
  - `POST /app/api/venster/dicht { schermId } → { effecten }`
  - `GET /app/api/postvak → { berichten }` (en `markeerGelezen`)
  - Foutantwoorden: `409 { fout: 'bezig' }`, `410 { fout: 'verlopen' }`, `429 { fout: 'te_snel' }` (meer dan 30 acties per minuut), `504 { fout: 'De Kroket God zwijgt. Probeer het zo nog eens.' }` na 20 s.
  - Elk teruggegeven home-, venster- en meldingseffect gaat via `schermen.onthoud`. Een `view` uit `views.open/push/update` krijgt als `schermId` zijn `V-app-`-id; een melding met knoppen `'E-' + random`.
- De `body` voor een handler bootst Slack na: `block_actions` met `user: { id }`, `team: { id: teamId }`, `trigger_id: 'app.' + random`, `container` (`{ type: 'view', view_id }` voor Home en vensters, `{ type: 'message', is_ephemeral: true }` voor meldingen), `view` (opgeslagen view met `id`, `type`, `callback_id`, `private_metadata`, `blocks`, `state: { values }`), `channel: { id: kanaalId }` bij meldingen, `actions: [action + action_ts]`. Bij `view_submission`/`view_closed` idem met `type` en `view`. Handler-argumenten: `{ ack, body, action, payload, view, client, respond, context: { botUserId, teamId }, logger: console, next }`. `ack({ response_action })` wordt vertaald: `errors` → `fouten`, `update` → update-effect op hetzelfde scherm, `push` → push-effect, `clear` → alle vensters dicht, geen → het bovenste venster dicht. `respond(msg)` → melding-effect. Meerdere listeners in één registratie worden met `next` aan elkaar geregen; meerdere registraties draaien na elkaar.

- [ ] **Step 1: Write the failing tests** (nep-register met kleine handlers, nep-`publiceerHome`)

```js
test('home geeft het opgevangen home-effect en onthoudt het scherm', async () => {});
test('actie draait de handler met nep-client en geeft zijn views.open terug', async () => {});
test('niet-getoonde action_id of value → 403, handler niet aangeroepen', async () => {});
test('actie op onbekend scherm geeft verlopen (410)', async () => {});
test('gelijktijdige actie krijgt bezig; handler draait één keer', async () => {});
test('handler die gooit → 500-melding in de stem van de Kroket God, server leeft', async () => {});
test('handler die hangt → 504 na de timeout (in de test 50 ms via deps)', async () => {});
test('venster indienen met ack errors geeft fouten en houdt het venster open', async () => {});
test('venster indienen met select-waarde buiten de opties → 403', async () => {});
test('kanaalbericht via chat.postMessage gaat naar de echte client', async () => {});
test('postvak geeft berichten en zet ongelezen op 0', async () => {});
test('magApp buitenstaander → 403 met de kale melding', async () => {});
```

- [ ] **Step 2: Run** `node --test lib/appserver.test.js` — Expected: FAIL op de nieuwe tests
- [ ] **Step 3: Implement de routes en `dispatch(sessie, userId, soort, schermId, invoer)` in `lib/appserver.js`** — timeout injecteerbaar via `deps.timeoutMs` (standaard 20 000).
- [ ] **Step 4: Run** `npm test` — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: Home, knoppen, vensters en postvak via de app-server"`

### Task 8: De blokken-renderer

**Files:**
- Create: `app/blokken.js` (in de browser `window.Blokken`, in Node `module.exports`)
- Test: `lib/appblokken.test.js`

**Interfaces:**
- Produces: `blokkenNaarHtml(blocks, ctx) → string`, `mrkdwnNaarHtml(text, ctx) → string`, met `ctx = { namen: Record<userId,string>, emoji: Record<naam,url>, schermId: string }`. Interactieve elementen krijgen `data-actie='<json van action_id, block_id, type, value>'` en `data-scherm`; invoervelden `name="<block_id>.<action_id>"` plus `data-type`.
- Ondersteund: `section` (text, fields, accessory), `actions`, `context`, `divider`, `header`, `image`, `input` (plain_text_input incl. multiline, number_input, url_text_input, static_select, multi_static_select, radio_buttons, users_select als keuzelijst uit `ctx.namen`), elementen `button` (style primary/danger), `static_select`, `overflow`, en Home 2.0: `card` (hero_image, title, subtitle, body, actions), `carousel`, `container` (`title`, `child_blocks`, `is_collapsible`, `default_collapsed` → `<details>`), `alert` (level), `table`/`data_table` (`<table>`), `data_visualization` (als tabel). Onbekend type, en `file_input`: één regel "Dit kan alleen in Slack." *(shortcut: geen uploads in de app; upgraden als gasten-uploads vanaf de telefoon gevraagd worden.)*
- mrkdwn: `*vet*`, `_cursief_`, `~door~`, `` `code` ``, ```` ``` ````-blokken, `<url|tekst>` (alleen http/https, `target=_blank rel=noopener`), `<@U…>` → `@naam`, `<!here>`, regeleinden, `&gt;`-citaten, `:naam:` via `ctx.emoji`, anders letterlijk *(shortcut: geen tabel met standaard-shortcodes; de bot schrijft zelf unicode. Upgraden in stap 2, als kanaalberichten van leden erbij komen)*.

- [ ] **Step 1: Write the failing tests**

```js
test('escapet html in mrkdwn en plain_text', () => { /* '<script>x</script>' en '"><img onerror=1>' komen nooit ongeëscaped terug, ook niet in alt_text, title of option-tekst */ });
test('mrkdwn: vet, cursief, doorgestreept, code, link, mention', () => {});
test('link met javascript: wordt platte tekst', () => {});
test('knop krijgt data-actie met action_id, block_id en value', () => {});
test('container wordt <details>, ingeklapt volgens default_collapsed', () => {});
test('card, carousel, alert en data_table renderen zonder fout', () => { /* gebruik een uitsnede van bouwAppHome2Blocks-uitvoer als fixture */ });
test('onbekend bloktype en file_input geven "Dit kan alleen in Slack."', () => {});
```

- [ ] **Step 2: Run** `node --test lib/appblokken.test.js` — Expected: FAIL
- [ ] **Step 3: Implement `app/blokken.js`** — één `esc()` voor alle tekst en attributen; mrkdwn eerst escapen, dan pas opmaak toepassen.
- [ ] **Step 4: Run** `node --test lib/appblokken.test.js` — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "iPhone-app: renderer voor Slack-blokken"`

### Task 9: De app-schil

**Files:**
- Create: `app/index.html`, `app/app.js`, `app/app.css`, `app/manifest.webmanifest`, `app/icoon-180.png`, `app/icoon-512.png` (uit `kroketgod.png` met `sips -z 180 180` en `sips -z 512 512`)
- Create: `scripts/appvoorbeeld.js` — start `startAppServer` op poort 3002 met nep-deps (vaste Home met een kaart, een carrousel, een venster met invoer, een melding met knop) en een nep-login die meteen klaar is, zonder Slack
- Modify: `.claude/launch.json` (configuratie `appvoorbeeld`: `node scripts/appvoorbeeld.js`, poort 3002)

**Interfaces:**
- Consumes: de routes uit Task 6 en 7, `window.Blokken` uit Task 8.
- Gedrag:
  - **Inlogscherm:** knop "Log in met Slack" → `POST /app/oauth/start`, opent `url` met `window.open`, pollt `status` elke 2 s. Bij `code` toont het een invoer voor 6 cijfers. Elke 401 brengt de app hier terug.
  - **Menu:** "Uitloggen" (dit toestel) en "Ontkoppel Slack" (alle toestellen; vraagt eerst om bevestiging).
  - **Home:** tekent het home-effect. Bovenaan een postvakknop met teller. Trek omlaag of een verversknop haalt de Home opnieuw op. Niet automatisch verversen als `document.hidden`.
  - **Vensters:** een stapel vellen van onderen (open/push/update/sluit volgens de effecten), met titel, sluiten- en verstuurknop uit de view. Bij `fouten` staat de tekst onder het juiste invoerveld.
  - **Meldingen:** als kaart bovenaan die blijft staan tot hij wordt weggetikt; knoppen erin werken.
  - **Tijdens een actie:** knoppen uitgeschakeld (tegen dubbeltikken). 410 → Home opnieuw ophalen. 409/429/5xx → de meegegeven tekst als melding.
  - **Manifest:** `display: standalone`, `start_url: /app/`, `scope: /app/`, naam "Kroketgod", iconen. In `index.html` de `apple-touch-icon` en `apple-mobile-web-app-capable`.
  - Vormgeving: de kleuren en lettertypen van `dashboard.html`, en zo plat en eenvoudig als het kan. Geen inline scripts of styles (CSP).

- [ ] **Step 1: Bouw `scripts/appvoorbeeld.js` en start hem met preview_start `appvoorbeeld`**
- [ ] **Step 2: Implement de schil**
- [ ] **Step 3: Verifieer in de preview op mobiel formaat (375×812):** inloggen → Home zichtbaar; kaart-knop → venster open; invoer met fout → foutregel onder het veld; versturen → venster dicht en melding; postvakteller; console zonder fouten; screenshot.
- [ ] **Step 4: Commit** — `git commit -m "iPhone-app: de app-schil met login, Home, vensters en postvak"`

### Task 10: Dashboard: wie is gekoppeld, ontkoppelen, toegang

**Files:**
- Modify: `index.js` — `bouwDashboardData` (regel 21666): `app: { toegang: instelling('appToegang'), gekoppeld: gekoppeld() met bijnaam erbij }`; nieuwe customRoute `POST /api/app/ontkoppel { userId }` achter `dashboardAuth`, die `ontkoppel(userId)` aanroept, de token intrekt (`app.client.auth.revoke({ token })`, fout alleen loggen) en `logAudit('app', …)` schrijft
- Modify: `dashboard.html` — select `i_appToegang` naast `i_homeVersie` (en in de `post('/api/instellingen', …)`-regel), plus een lijstje gekoppelde leden met een knop "Ontkoppel"

- [ ] **Step 1: Implement** volgens het patroon van `/api/ban` en `i_homeVersie`
- [ ] **Step 2: Verifieer** met de lokale dashboard-preview (de truc zonder token uit de dashboard-aantekeningen): het blok is zichtbaar, de toegang opslaan werkt, en ontkoppelen geeft `ok`. `npm test` PASS.
- [ ] **Step 3: Commit** — `git commit -m "iPhone-app: koppelingen en toegang in het dashboard"`

### Task 11: Live zetten en op de iPhone testen

**Files:**
- Modify: geen code, tenzij de handlerronde iets vindt

- [ ] **Step 1: Handlerronde.** Loop alle `app.action`/`app.view`-registraties langs (`grep -n "app\.\(action\|view\)(" index.js`) en noteer welke `body`-velden ze lezen buiten wat Task 7 nabootst (`response_url`, `message`, `body.channel` voor testkanaalcontrole). Pas waar nodig de body-opbouw in Task 7 aan, of noteer het onderdeel als "alleen in Slack" in de spec. Commit.
- [ ] **Step 2: Eigenaar, in de Slack-appconfig:** OAuth & Permissions → redirect-URL `<APP_BASIS_URL>/app/oauth/callback`; User Token Scopes `chat:write`, `reactions:write`; Bot Token Scopes `groups:history`; Reinstall to Workspace. Basic Information → Client ID en Client Secret.
- [ ] **Step 3: Eigenaar, in Tailscale:** Funnel en HTTPS-certificaten aanzetten voor jsprsuperserver. Daarna op de server: `sudo tailscale funnel --bg 3002`; de getoonde `https://…ts.net`-URL is `APP_BASIS_URL`.
- [ ] **Step 4: `.env` op de server** aanvullen met `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` en `APP_BASIS_URL`. Nooit in git.
- [ ] **Step 5: Deploy** volgens de deploy-aantekeningen (eerst controleren of de server ander lopend werk draait; deploys gaan niet in auto-modus): `bash deploy.sh`. Verwacht: health ok, en in de log één regel dat de app-server op 3002 luistert.
- [ ] **Step 6: Test op de iPhone van de eigenaar:** URL openen in Safari → Zet op beginscherm → openen → Log in met Slack → terug in de app (met of zonder code) → Home → een spel spelen (bijvoorbeeld een offer aan het Vetbad) → het kanaalbericht staat in Slack → postvak. Een niet-eigenaar die inlogt, krijgt de weigering.
- [ ] **Step 7: Afronden:** de app in de JSPR-hub zetten (jspr-hub-skill); de branch pushen naar GitHub na een scan op geheimen (de repo is publiek).

---

**Na dit plan:** stap 2 (kanaal en de Kroket God, met de user token), stap 3 (de zes schermen), stap 4 (pushmeldingen) en stap 5 (openzetten) krijgen elk een eigen plan, geschreven tegen de code zoals die er dan staat.
