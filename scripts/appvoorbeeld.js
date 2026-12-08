// Voorbeeld van de iPhone-app zonder Slack: de echte app-server (login, schermen, postvak, register)
// met nep-Slack en een vaste Home. Start: node scripts/appvoorbeeld.js → http://localhost:3002/app/
// Inloggen loopt de echte route: start → (nep-)Slack → callback → status. Niets gaat het netwerk op.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Vóór elke lib-module: lib/state.js leest KROKET_STATE_DIR bij het laden, anders schrijft dit de echte spelstaat.
const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kroketgod-appvoorbeeld-'));
process.env.KROKET_STATE_DIR = stateDir;

const { startAppServer } = require('../lib/appserver.js');
const sessies = require('../lib/appsessies.js');
const postvak = require('../lib/apppostvak.js');
const { maakSchermen } = require('../lib/appschermen.js');
const { maakRegister } = require('../lib/appregister.js');

const BASIS = 'http://localhost:3002';
const TEAM = 'T0VOORBEELD';
const LID = 'U0VOORBEELD';
const KANAAL = 'C0VOORBEELD';

const tekst = (t) => ({ type: 'plain_text', text: t });
const mrkdwn = (t) => ({ type: 'mrkdwn', text: t });
const knop = (t, action_id, value, style) => ({ type: 'button', text: tekst(t), action_id, value, ...(style && { style }) });
const kaart = (titel, body, actions) => ({ type: 'card', title: tekst(titel), body: mrkdwn(body), ...(actions && { actions }) });

let laatsteOffer = null;
let ververst = 0;
let gesloten = 0;

function home() {
  return {
    type: 'home',
    blocks: [
      { type: 'header', text: tekst('Het Heilig Genootschap') },
      { type: 'section', text: mrkdwn(`Welkom, <@${LID}>. *Vet* is _heilig_ en ~ketchup~ verboden. :kroketgod:`) },
      { type: 'card', block_id: 'offer', title: tekst('Het Vetbad'), body: mrkdwn(laatsteOffer ? `Laatste offer: *${laatsteOffer}*` : 'Nog geen offer vandaag.'),
        actions: [knop('Breng een offer', 'voorbeeld_open', 'offer', 'primary')] },
      { type: 'carousel', elements: [
        kaart('Kroket', 'De eerste onder de snacks.'),
        kaart('Bitterbal', 'Rond, maar niet minder heilig.'),
        kaart('Frikandel', 'Weekvijand. *Wees waakzaam.*'),
      ] },
      { type: 'actions', block_id: 'ververs', elements: [knop('Ververs de Home', 'voorbeeld_ververs', 'ververs')] },
      { type: 'context', elements: [mrkdwn(`Ververst: ${ververst} keer · venster gesloten: ${gesloten} keer`)] },
    ],
  };
}

const VENSTER = {
  type: 'modal',
  callback_id: 'voorbeeld_offer',
  title: tekst('Breng een offer'),
  submit: tekst('Offer'),
  close: tekst('Terug'),
  notify_on_close: true, // zoals het casino: sluiten draait een handler die de Home ververst
  blocks: [
    { type: 'section', text: mrkdwn('Wat legt u in het heilige vet?') },
    { type: 'actions', block_id: 'rad', elements: [knop('Draai het rad (5 s)', 'voorbeeld_rad', 'rad')] },
    { type: 'input', block_id: 'naam', label: tekst('Naam van het offer'), hint: tekst('Minstens drie letters.'),
      element: { type: 'plain_text_input', action_id: 'tekst', min_length: 3, placeholder: tekst('bijv. Goulashkroket') } },
    { type: 'input', block_id: 'snack', label: tekst('Soort'),
      element: { type: 'static_select', action_id: 'kies', placeholder: tekst('Kies een snack'), options: [
        { text: tekst('Kroket'), value: 'kroket' },
        { text: tekst('Bitterbal'), value: 'bitterbal' },
        { text: tekst('Frikandel'), value: 'frikandel' },
      ] } },
  ],
};

async function publiceerHome(client, userId) {
  await client.views.publish({ user_id: userId, view: home() });
}

// Register zoals index.js het vult, via een nep-app met action/view.
const register = maakRegister();
const nepApp = { action() {}, view() {} };
register.spiegel(nepApp);

nepApp.action('voorbeeld_open', async ({ ack, body, client }) => {
  await ack();
  await client.views.open({ trigger_id: body.trigger_id, view: VENSTER });
});
nepApp.action('voorbeeld_ververs', async ({ ack, body, client }) => {
  await ack();
  await new Promise((r) => setTimeout(r, 1000)); // even wachten: dan is te zien dat de knoppen uit staan
  ververst += 1;
  await publiceerHome(client, body.user.id);
});
// Zoals een casinodraai: lang bezig; sluit het lid intussen het venster, dan moet view_closed toch komen.
nepApp.action('voorbeeld_rad', async ({ ack }) => {
  await ack();
  await new Promise((r) => setTimeout(r, 5000));
});
nepApp.view({ callback_id: 'voorbeeld_offer', type: 'view_closed' }, async ({ ack, body, client }) => {
  await ack();
  gesloten += 1;
  await publiceerHome(client, body.user.id);
});
nepApp.action('voorbeeld_amen', async ({ ack, respond }) => {
  await ack();
  await respond({ replace_original: true, text: 'Amen. De Kroket God heeft het gehoord.' });
});
nepApp.view('voorbeeld_offer', async ({ ack, body, view, client }) => {
  const naam = (view.state.values.naam?.tekst?.value || '').trim();
  if (naam.length < 3) return ack({ response_action: 'errors', errors: { naam: 'Een offer zonder naam smaakt naar niets.' } });
  await ack();
  laatsteOffer = naam;
  const snack = view.state.values.snack?.kies?.selected_option?.value || 'snack';
  await client.chat.postEphemeral({
    channel: KANAAL, user: body.user.id, text: `Uw offer "${naam}" is aanvaard.`,
    blocks: [
      { type: 'section', text: mrkdwn(`Uw ${snack} *${naam}* sist in het heilige vet.`) },
      { type: 'actions', block_id: 'amen', elements: [knop('Amen', 'voorbeeld_amen', 'amen')] },
    ],
  });
  await publiceerHome(client, body.user.id);
});

// Echte Slack-client die nooit het netwerk opgaat: elke call wordt alleen gelogd.
const echteClient = new Proxy({}, {
  get: (_, ns) => (typeof ns !== 'string' || ns === 'then' ? undefined : new Proxy({}, {
    get: (__, m) => (typeof m !== 'string' || m === 'then' ? undefined : async (args) => {
      console.log(`[nep-Slack] ${ns}.${m}`, JSON.stringify(args ?? {}).slice(0, 200));
      return { ok: true };
    }),
  })),
});

postvak.bewaarBericht(LID, {
  text: 'De Verborgen Hand nodigt u uit.',
  blocks: [
    { type: 'section', text: mrkdwn('*De Verborgen Hand* nodigt u uit voor het decreet van vandaag.') },
    { type: 'actions', elements: [knop('Aanvaard', 'voorbeeld_postvak', 'ja')] },
  ],
});

const server = startAppServer({
  poort: 3002,
  host: '127.0.0.1',
  basisUrl: BASIS,
  deps: {
    register,
    echteClient,
    sessies,
    schermen: maakSchermen(),
    postvak,
    publiceerHome,
    magApp: async () => 'ja',
    oauth: {
      // Slack overgeslagen: meteen terug naar de eigen callback.
      authorizeUrl: (state) => `${BASIS}/app/oauth/callback?code=voorbeeld&state=${encodeURIComponent(state)}`,
      wissel: async () => ({ userId: LID, token: 'nep-token', scope: 'chat:write,reactions:write', teamId: TEAM }),
      trekIn: async () => {},
    },
    teamId: TEAM,
    kanaalId: KANAAL,
    botUserId: 'U0KROKETGOD',
    namen: () => ({ [LID]: 'Broeder Bitterbal', U0ANDER: 'Zuster Frikandel' }),
    emoji: async () => ({ kroketgod: `${BASIS}/app/icoon-180.png` }),
  },
});

server.on('listening', () => console.log(`Voorbeeld: ${BASIS}/app/ (state in ${stateDir})`));
const stop = () => { fs.rmSync(stateDir, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
