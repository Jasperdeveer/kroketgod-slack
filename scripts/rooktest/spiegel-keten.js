// Rooktest: stand 'slack' van Slack tot de handlers, en wie het kanaal uit gaat (de eindreview van Zonder Slack).
// - De keten: een lid plaatst een bericht in de app (kanaalActies.plaats, met zijn user token via de nep-WebClient).
//   Slack stuurt het terug als `message` met de markering van de app (bot_id). Die gebeurtenis gaat door de echte
//   middleware van index.js (spiegel, tikken, Bolts ignoreSelf) naar de echte handlers. Verwacht: één bericht in de
//   opslag, zonder markering; de handler ziet een lid; geen dubbel; de live stroom krijgt de wijziging; en één
//   pushmelding, alleen voor het genoemde lid.
// - Weg uit het kanaal: een kick door de bot (conversations.kick) en een lid dat zelf vertrekt (member_left_channel).
//   magApp zegt meteen 'buitenstaander', niet pas na tien minuten. Zijn live stroom gaat dicht en zijn
//   pushabonnementen zijn weg. Zijn volgende vraag aan de app krijgt de kale melding, ook een nieuw pushabonnement.
//   Een ledenlijst die Slack nog aan het ophalen was toen iemand vertrok, wordt daarna niet bewaard.
// Draaien: `node scripts/rooktest/spiegel-keten.js` (vanuit de repo-root).
'use strict';

const BASIS = 'http://127.0.0.1:3002';
const HERKOMST = 'http://localhost:3002';
const NIET_BESCHIKBAAR = 'Deze app is niet beschikbaar.';
// Een vaste klok: een dinsdag om 08:30, na de nacht en vóór de luide inhaalslagen van 09:00. Op de echte klok deelt de
// opstart na 09:00 het zakgeld van de week uit (de seed staat op 16 november), met een winst-push per lid. Die dempt de
// persoonlijke push voor UB een minuut lang (DEMP_MS), en dan faalt de controle op de keten.
const KLOK = '2026-12-15T08:30:00+01:00';
const TEKST = 'Zie ik u straks bij de vergadering, <@UB>?';
// De markering die Slack een bericht geeft dat een app met de user token van een lid plaatste.
const MARKERING = { bot_id: 'BBOT', app_id: 'ATEMPEL', bot_profile: { id: 'BBOT', app_id: 'ATEMPEL', name: 'Kroket God' } };
// Een abonnement in de vorm van een echte pushdienst (lib/apppush.js); appPush.stuur is hieronder vervangen, er gaat niets heen.
const abonnement = (n) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/rooktest-${n}`,
  keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') },
});

function voorStart({ schrijf }) {
  // UA heeft de app met een Slack-koppeling: zijn user token plaatst zijn berichten.
  schrijf('appsleutels.json', { leden: { UA: { token: 'xoxp-nep-ua', gekoppeld: Date.now() } } });
  // appToegang 'iedereen': magApp laat elk lid toe, niet alleen de Opperkroket.
  schrijf('instellingen.json', { weekendRust: false, stilModus: false, appToegang: 'iedereen' });
}

require('./harnas.js')(async (h) => {
  const LID_TS = `${Math.floor(Date.now() / 1000)}.000100`; // op de vaste klok (KLOK)
  const opslag = h.index.kanaalOpslag;
  const sessies = require('../../lib/appsessies.js');
  h.ok(h.stand === 'slack', 'de bot draait in stand slack');

  // Pushmeldingen worden vastgelegd, niet verstuurd. stuurPush roept appPush.stuur aan.
  const pushes = [];
  h.index.appPush.stuur = async (userId, soort) => { pushes.push({ userId, soort }); };
  const persoonlijk = () => pushes.filter((p) => p.soort === 'persoonlijk').map((p) => p.userId);
  const abonnementen = () => h.lees('apppush.json').abonnementen || {};
  ['UA', 'UB', 'UC'].forEach((id, i) => h.index.appPush.abonneer(id, abonnement(i + 1)));
  h.ok(['UA', 'UB', 'UC'].every((id) => abonnementen()[id]?.length === 1), 'UA, UB en UC hebben elk een pushabonnement');

  // Per lid een sessie en een live stroom van de app-server.
  const sessie = Object.fromEntries(['UA', 'UB', 'UC'].map((id) => [id, sessies.maakSessie(id).sessie]));
  const koekje = (id) => ({ cookie: `kg_sessie=${sessie[id]}` });
  async function openStroom(id) {
    const r = await fetch(`${BASIS}/app/api/stroom`, { headers: koekje(id) });
    const st = { status: r.status, tekst: '', dicht: false };
    const lezer = r.body.getReader();
    (async () => {
      try {
        for (;;) {
          const { done, value } = await lezer.read();
          if (done) break;
          st.tekst += Buffer.from(value).toString('utf8');
        }
      } catch { /* afgebroken: ook dicht */ }
      st.dicht = true;
    })();
    return st;
  }
  const stroom = {};
  for (const id of ['UA', 'UB', 'UC']) stroom[id] = await openStroom(id);
  await h.wacht(200);
  h.ok(['UA', 'UB', 'UC'].every((id) => stroom[id].status === 200 && stroom[id].tekst.includes(': verbonden')),
    'UA, UB en UC hebben een open live stroom');

  // ── De keten: app → Slack → spiegel → tikken → ignoreSelf → handlers ──
  const wijzigingen = [];
  opslag.op('wijziging', (w) => { if (w.bericht?.ts === LID_TS) wijzigingen.push(w); });
  h.schakel.slack = (ns, fn, args) => (ns === 'chat' && fn === 'postMessage' && args.text === TEKST
    ? { ok: true, channel: 'CKANAAL', ts: LID_TS, message: { type: 'message', user: 'UA', text: TEKST, ts: LID_TS, team: 'TNEP', ...MARKERING } }
    : null);
  const geplaatst = await h.index.kanaalActies.plaats('UA', { tekst: TEKST });
  h.ok(geplaatst.ok && geplaatst.ts === LID_TS && h.posts.some((p) => p.text === TEKST),
    `kanaalActies.plaats gaat met de user token van UA naar Slack (${JSON.stringify(geplaatst)})`);
  const meteen = opslag.haal(LID_TS);
  h.ok(meteen?.user === 'UA' && !meteen.bot && meteen.text === TEKST, 'het bericht staat meteen in de opslag, als bericht van UA');

  const activiteitVoor = h.lees('activiteit.json').UA?.laatsteBericht || 0;
  const gezien = await h.viaBolt({
    type: 'message', channel: 'CKANAAL', channel_type: 'group', user: 'UA', text: TEKST, ts: LID_TS, event_ts: LID_TS,
    team: 'TNEP', ...structuredClone(MARKERING),
  });
  h.ok(!!gezien && gezien.user === 'UA' && !('bot_id' in gezien) && !('bot_profile' in gezien),
    'de echo komt door spiegel, tikken en ignoreSelf bij de handlers, zonder de markering van de app');
  h.ok((h.lees('activiteit.json').UA?.laatsteBericht || 0) > activiteitVoor, 'de message-handler ziet een bericht van een lid (UA telt als actief)');
  const nu = opslag.haal(LID_TS);
  const metDezeTekst = opslag.geschiedenis({ limit: 999 }).berichten.filter((m) => m.text === TEKST);
  h.ok(metDezeTekst.length === 1 && nu.user === 'UA' && !nu.bot && nu.bron === 'slack', 'één bericht in de opslag, zonder bot, van UA');
  const berichtWijzigingen = wijzigingen.filter((w) => w.soort === 'bericht');
  h.ok(berichtWijzigingen.length === 1 && berichtWijzigingen[0].nieuw === true,
    `de echo verandert niets meer: één wijziging voor het bericht, geen dubbel (${berichtWijzigingen.length})`);
  await h.wacht(200);
  const volg = berichtWijzigingen[0]?.volg;
  h.ok(volg !== undefined && stroom.UB.tekst.includes(`event: kanaal\ndata: ${JSON.stringify({ volg })}\n`),
    `de live stroom van UB kreeg de wijziging (volg ${volg})`);
  // Een persoonlijke push wacht bewust WACHT_MS (De Tempel 3, F3: de demping), of de gebeurtenis nog een eigen push geeft.
  const { WACHT_MS } = require('../../lib/apppush.js');
  for (let t = 0; t < WACHT_MS + 2000 && !persoonlijk().length; t += 250) await h.wacht(250);
  h.ok(JSON.stringify(persoonlijk()) === '["UB"]', `één persoonlijke pushmelding, alleen voor het genoemde lid UB (${JSON.stringify(persoonlijk())})`);

  // ── Een kick door de bot ──
  let leden = ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'];
  h.schakel.slack = (ns, fn) => (ns === 'conversations' && fn === 'members' ? { ok: true, members: [...leden], response_metadata: {} } : null);
  h.ok(await h.index.magApp('UA') === 'ja', 'voor de kick mag UA de app gebruiken (en dat wordt tien minuten bewaard)');
  leden = leden.filter((id) => id !== 'UA'); // Slack heeft hem eruit gehaald
  await h.client.conversations.kick({ channel: 'CKANAAL', user: 'UA' });
  h.ok(await h.index.magApp('UA') === 'buitenstaander', 'na de kick zegt magApp meteen buitenstaander');
  await h.wacht(200);
  h.ok(stroom.UA.dicht, 'de live stroom van UA is dicht');
  h.ok(!abonnementen().UA, 'de pushabonnementen van UA zijn weg');
  h.ok(!stroom.UB.dicht && abonnementen().UB?.length === 1, 'UB houdt zijn stroom en zijn pushabonnement');
  const opnieuw = await fetch(`${BASIS}/app/api/push/abonneer`, {
    method: 'POST', headers: { ...koekje('UA'), origin: HERKOMST, 'content-type': 'application/json' }, body: JSON.stringify(abonnement(9)),
  });
  h.ok(opnieuw.status === 403 && await opnieuw.text() === NIET_BESCHIKBAAR && !abonnementen().UA,
    `een nieuw pushabonnement van UA wordt geweigerd, met de kale melding (${opnieuw.status})`);
  h.ok(sessies.zoekSessie(sessie.UA) === null && sessies.userToken('UA') === null, 'daarbij zijn de sessie en de Slack-koppeling van UA weg');

  // ── Een lid dat het kanaal verlaat ──
  h.ok(await h.index.magApp('UB') === 'ja', 'voor zijn vertrek mag UB de app gebruiken');
  leden = leden.filter((id) => id !== 'UB');
  const vertrek = await h.viaBolt({ type: 'member_left_channel', user: 'UB', channel: 'CKANAAL', channel_type: 'G', team: 'TNEP', event_ts: LID_TS });
  h.ok(!!vertrek, 'member_left_channel komt door de middleware');
  h.ok(await h.index.magApp('UB') === 'buitenstaander', 'na zijn vertrek zegt magApp meteen buitenstaander');
  await h.wacht(200);
  h.ok(stroom.UB.dicht && !abonnementen().UB, 'de live stroom van UB is dicht en zijn pushabonnementen zijn weg');
  const sinds = await fetch(`${BASIS}/app/api/kanaal/sinds?volg=${volg}`, { headers: koekje('UB') });
  h.ok(sinds.status === 403 && await sinds.text() === NIET_BESCHIKBAAR, `de volgende /sinds van UB krijgt de kale melding (${sinds.status})`);
  h.ok(!stroom.UC.dicht && abonnementen().UC?.length === 1 && await h.index.magApp('UC') === 'ja', 'UC merkt er niets van');

  // ── Een ledenlijst die onderweg was tijdens een vertrek, wordt niet bewaard ──
  // De kick van UE leegt de bewaarde lijst. UD vraagt dan iets, en Slack is traag met de ledenlijst; intussen gaat UD
  // eruit. Het late antwoord bevat UD nog: dat mag zijn vraag van vóór de kick beantwoorden, maar niet blijven staan.
  let los;
  const traag = new Promise((r) => { los = r; });
  const oudeLeden = [...leden]; // nog met UD (en UE)
  h.schakel.slack = async (ns, fn) => (ns === 'conversations' && fn === 'members'
    ? (await traag, { ok: true, members: oudeLeden, response_metadata: {} }) : null);
  leden = leden.filter((id) => id !== 'UE');
  await h.client.conversations.kick({ channel: 'CKANAAL', user: 'UE' });
  const onderweg = h.index.magApp('UD');
  await h.wacht(50);
  leden = leden.filter((id) => id !== 'UD');
  await h.client.conversations.kick({ channel: 'CKANAAL', user: 'UD' });
  los();
  h.ok(await onderweg === 'ja', 'de vraag van UD van vóór zijn kick krijgt nog ja');
  h.schakel.slack = (ns, fn) => (ns === 'conversations' && fn === 'members' ? { ok: true, members: [...leden], response_metadata: {} } : null);
  h.ok(await h.index.magApp('UD') === 'buitenstaander', 'daarna zegt magApp buitenstaander: de lijst van onderweg is niet bewaard');
}, { voorStart, klok: KLOK, env: { APP_BASIS_URL: 'http://localhost:3002', SLACK_CLIENT_ID: 'nep', SLACK_CLIENT_SECRET: 'nep' } });
