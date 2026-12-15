# Rooktest-harnas: de echte bot met een nep-Slack

`harnas.js` is een module die `index.js` (uit de repo-root) laadt met:
- een nep-`@slack/bolt` (via `require.cache`), dat elke `chat.*`-aanroep vastlegt in `posts` en `updates`;
- een nep-`node-fetch`, dat alleen een PUT naar R2 laat lukken en de rest laat falen, en `GROQ_BASE_URL` naar een geweigerde localhost-poort (groq-sdk gebruikt zijn eigen HTTP-laag, niet node-fetch). Alle andere providers hebben geen sleutel of gaan via node-fetch, dus de LLM-keten faalt snel zonder netwerk en de bot valt terug op vaste teksten;
- een eigen tijdelijke statemap (`KROKET_STATE_DIR`), gevuld uit `seed-state/` (6 leden UA..UF, Alfa..Foxtrot, allemaal verzonnen).

Elk rooktest-script is een eigen bestand in deze map en roept het harnas zo aan:

```js
require('./harnas.js')(async (h) => {
  h.schrijf('instellingen.json', { stilModus: false });
  await h.klik('bamischijf_aanval', 'UA');
  h.ok(h.posts.length > 0, 'er is iets gepost');
});
```

Draaien (vanuit de repo-root): `node scripts/rooktest/<script>.js`. Het harnas sluit zelf af met exitcode 0 als elke `ok` slaagde en 1 als er een faalde of de test een fout gooide. Ook 1: `index.js` laden gooit, de opstart faalt (een unhandled rejection in de opstartwachttijd, bv. een bezette poort 3001 in stand `app`), of de test deed geen enkele `ok`. Rooktests heten bewust geen `*.test.js`, dus `npm test` draait ze niet.

## Wat `h` bevat

- `klik(actionId, userId, extra)`: drukt een knop in, bijvoorbeeld `klik('wapen_kies', 'UA', { selected_option: { value: 'kroketmes' } })`.
- `commando(userId, tekst)`: draait `/kroketgod <tekst>` en geeft het antwoord als tekst terug.
- `antwoorden`: elk `respond`-argument van `commando`, als `{ text, blocks, response_type }` (de laatste is `h.antwoorden.at(-1)`), voor efemere antwoorden met blokken.
- `schakel.emoji`: wat `emoji.list` teruggeeft (`{ naam: url }`, standaard leeg), of een functie die zo'n object teruggeeft of gooit (`() => { throw new Error('missing_scope'); }`). De bot onthoudt de lijst tien minuten; `index.vergeetEmojiLijst()` laat een nieuwe waarde meteen gelden.
- `verstuur(callbackId, userId, values)`: dient een modal in (`app.view`) met `view.state.values` = `values` en geeft het argument van `ack` terug (`undefined` bij succes, `{ response_action: 'errors', errors }` bij een weigering), bijvoorbeeld `verstuur('modal_rk_stem', 'UA', { rk_stem: { rk_stem_keuze: { selected_option: { value: 'UB' } } } })`.
- `gebeurtenis(naam, event)`: draait elke handler die met `app.event(naam, fn)` is geregistreerd met `{ event, client }`, bijvoorbeeld `gebeurtenis('reaction_added', { user, reaction, item, item_user, event_ts })`.
- `lees(bestand)` en `schrijf(bestand, data)`: de JSON-state in de tijdelijke map.
- `posts` (alle `chat.postMessage`, met `text`, `blocks`, `thread`, `ts`) en `updates` (alle `chat.update`).
- `ok(voorwaarde, omschrijving)`: print ✔ of ✖ en zet de exitcode op 1 bij een falende voorwaarde.
- `gebeurtenis(naam, event)`: vuurt een Slack-event af (`app.event`), bijvoorbeeld `gebeurtenis('message', { user, text, channel: 'CKANAAL', ts })`.
- `wacht(ms)`, `client` (de nep-Slack-client), `index` (wat `index.js` exporteert onder `KROKET_ROOKTEST`: `regieTik`, `bouwRegieStand`, `voerIngreepUit`, `UITVOERDERS`, `regieStaat`, `bewaarRegie`, `mogAutonoomPosten`, `werkdagenStil`), `state` en `uitmap` (de paden), `r2` (de nep-uploads), `handlers`, `schakel.faalPost` (zet op `true` en `chat.postMessage` gooit, om een mislukte post te testen).
- `uploads` (alle `files.uploadV2`, met `kanaal`, `thread`, `filename`, `buf`, `tekst`, `id`, `ts`). `conversations.history` en `conversations.replies` geven die uploads standaard terug als berichten (nieuwste eerst), zodat code het bericht van een upload kan terugvinden. `schakel.historie = (fn, args) => ({ ok: true, messages: [...] })` geeft een eigen antwoord (geef niets terug voor het standaardantwoord); `schakel.faalUpload` werkt als `faalPost`, maar voor uploads.

In stand `slack` is `client` een nep-`WebClient` met de bot-token: elke `client.<ns>.<fn>(args)` loopt via `WebClient.prototype.apiCall` (en `client.files.uploadV2` via `prototype.filesUploadV2`), net als bij de echte. Daardoor gaat elke aanroep langs het schrijfpunt van de spiegel (`lib/spiegel.js`), dat `index.js` vóór `new App` installeert. Een bericht dat alleen in de app staat (`bron: 'app'` in `kanaal/`), gaat naar de eigen client en komt niet in `posts`/`updates`. Een ephemeral aan een lid met een gekoppelde app (`appsleutels.json`) komt ook in `appberichten.json`. Voorbeeld: `spiegel.js`.

De nep-App bewaart de middleware van `app.use()` (de spiegel, de tikken en Bolts echte `ignoreSelf`), maar alleen `viaBolt` draait hem; `gebeurtenis`, `klik` en de andere helpers roepen de handlers rechtstreeks aan.
- `viaBolt(event)` (alleen stand `slack`): een gebeurtenis zoals Bolt hem aflevert. Eerst de middleware in volgorde, met `context` `{ botId: 'BBOT', botUserId: 'UBOT' }`; roept elke laag `next()` aan, dan de handlers van `app.event(event.type)`. Geeft de gebeurtenis zoals de handlers hem kregen (de spiegel haalt bijvoorbeeld de markering van een ledenbericht uit de app weg), of `null` als de middleware hem tegenhield.
- `route(methode, pad, { headers, body })` (alleen stand `slack`): draait een `customRoute` van `index.js` (het dashboard op poort 3001) zonder poort, met een nep-`req`/`res`. Geeft `{ status, data }`, bijvoorbeeld `await h.route('GET', '/api/fluisteringen')` → `{ status: 401, … }` en met `{ headers: { authorization: 'Bearer nep' } }` de gegevens (het harnas zet `DASHBOARD_TOKEN=nep`). Voorbeeld: `fluister.js`.
- `schakel.slack = (ns, fn, args) => antwoord`: een eigen antwoord voor een aanroep die anders het standaardantwoord krijgt, bijvoorbeeld een geldige `ts` voor `chat.postMessage` of `conversations.members` zonder een gekickt lid. Geef niets terug voor het standaardantwoord; een belofte mag ook (een trage Slack).

Voorbeeld: `spiegel-keten.js` (met de app-server erbij: `env: { APP_BASIS_URL, SLACK_CLIENT_ID, SLACK_CLIENT_SECRET }`).

Opties: `harnas(test, { opstartMs, stand, open, env, voorStart, klok })`.
- `opstartMs`: wacht standaard 2500 ms op de opstart van de bot.
- `stand`: `'slack'` (standaard, de nep-Slack hierboven) of `'app'` (zie hieronder). Het harnas zet `KROKET_MODUS` op de stand.
- `env`: extra omgevingsvariabelen na de standaardwaarden, bv. `{ APP_BASIS_URL: 'http://localhost:3002' }`. In stand `app` blijven de Slack-tokens altijd leeg.
- `voorStart({ lees, schrijf, state })`: draait vóór `index.js` laadt, voor state die er al bij de start moet zijn (bv. een dagbestand in `kanaal/`). `schrijf` maakt ontbrekende mappen aan.
- `klok`: een ISO-tijd, bv. `'2026-12-15T08:30:00+01:00'`. Het proces begint dan op dat moment en loopt daarna gewoon door (`new Date()` en `Date.now()`, vóór `voorStart` en het laden van `index.js`). Zonder `klok` draait de opstart op de echte tijd, en wat hij inhaalt hangt daarvan af: na 09:00 deelt hij het zakgeld van de week uit, met een `winst`-push per lid, en die dempt een minuut lang de persoonlijke pushes. Voorbeeld: `spiegel-keten.js`.
- `open: true`: na de test blijft het proces draaien (voor `scripts/appmodus-proef.js`); stoppen met Ctrl-C of `kill`.

## Stand `app`: zonder Slack

`harnas(test, { stand: 'app' })` laadt de bot zoals hij zonder Slack draait: `KROKET_MODUS=app` en `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` en `SLACK_SIGNING_SECRET` leeg (leeg, niet gewist: anders leest dotenv een echte `.env` in). `app` is dan een `LokaleApp` (lib/lokaleapp.js) en `client` de eigen client (lib/eigenclient.js), die tegen het eigen kanaal in `kanaal/` werkt. Het nep-`@slack/bolt` gooit hier bij `new App` en `new WebClient`: in stand `app` hoort er geen Slack-verbinding te bestaan. De LokaleApp luistert echt op poort 3001 (dashboard en `/health`), dus draai zulke rooktests niet naast elkaar.

- `klik`, `verstuur` en `commando` draaien elke passende keten uit `index.appRegister`, zoals de app-server; `gebeurtenis` gaat via `index.app.gebeurtenis` (alle ketens, een fout gaat naar `app.error`, gebeurtenissen van de bot zelf worden overgeslagen).
- `stand` (`'app'`), `opslag` (`index.kanaalOpslag`) en `botUserId` (uit `auth.test`, standaard `UKROKETGOD`).
- `lidZegt(userId, tekst, { draad })`: het lid plaatst een bericht. Het komt in de opslag (`bron: 'app'`), en de bot krijgt `message`, plus `app_mention` als `<@botUserId>` erin staat, tegelijk. Wacht tot de handlers klaar zijn en geeft de `ts`.
- `botBerichten()`: alle berichten van de bot in de opslag, ook in draden.
- `posts`, `updates`, `ephemeral` en `uploads` blijven hier leeg: kijk in `opslag` en in `appberichten.json` (het postvak, waar `postEphemeral` heen gaat).

Voorbeeld: `stand-app.js`.

## Valkuilen

- `GROQ_API_KEY` moet niet leeg zijn. Het harnas zet een nepwaarde plus een onbereikbare `GROQ_BASE_URL`; LLM-aanroepen falen dan meteen (connection refused). De tijdelijke `rooktest-*`-mappen worden bij het afsluiten opgeruimd.
- Een commando werkt alleen met `channel_name: 'kroket-illuminati'` (daar zorgt `commando` voor).
- Zet de state die je test zelf neer (`schrijf`) voordat je klikt; bij het opstarten krijgt iedereen 5 punten zakgeld.
- `casinobonus.json` en andere dagsleutels gebruiken de echte klok (`dagSleutel()`), ook als je een tik met een eigen `nu` draait.
- macOS heeft geen `timeout`-commando; het harnas doet zelf `process.exit()`.
- De repo is publiek: zet geen echte namen, Slack-ids of tokens in `seed-state/` of in een script.
