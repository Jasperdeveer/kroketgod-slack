// Rooktest: de bot in stand 'app', zonder Slack (LokaleApp, de eigen client en het eigen kanaal).
// Een mention, een reactie, een commando, een knop op een raidbord, het postvak, en de overstap:
// een bord dat nog in stand 'slack' is geplaatst, wordt in stand 'app' bijgewerkt. Daarna de kanaal-API van de
// app-server (poort 3002): een mention via de kanaalacties en een knop onder het raidbord via /app/api/actie.
// Tot slot het dashboard (poort 3001): de kaart Stand (de overstap wordt alleen geweigerd: een echte overstap stopt
// het proces) en de emojikluis (uploaden, opnemen, en daarna meteen in emoji.list en reactions.add). Tot slot wie de app
// uit gaat: ontkoppelen in het dashboard en een kick (magApp, pushabonnementen).
// Draaien: `node scripts/rooktest/stand-app.js` (vanuit de repo-root).
'use strict';

// Een raidbord dat in stand 'slack' is geplaatst (bron 'slack', een Slack-ts van een uur geleden), met
// de verwijzing ernaar in bamischijf.json. Staat er al vóór de start, zoals na een overstap.
const SLACK_TS = `${Math.floor(Date.now() / 1000) - 3600}.000100`;
const DAG = new Date(Number(SLACK_TS.split('.')[0]) * 1000).toISOString().slice(0, 10);
const raid = (berichtTs) => ({
  actief: true, hp: 40, maxHp: 51, vijand: { naam: 'De Proefbamischijf' }, berichtTs, kanaal: 'CKANAAL',
  deadlineTs: Date.now() + 2 * 24 * 3600 * 1000, arsenaal: {}, strijders: {}, log: [],
});

// Een gegoten emoji van de Emojigieterij, met zijn GIF op (nep-)R2: de kandidaat voor de emojikluis.
const KANDIDAAT_URL = 'https://beeld.voorbeeld.nl/emoji/kroketdans-ab12.gif';
const VUUR_URL = 'https://beeld.voorbeeld.nl/emoji/fire-cd34.gif';
const GIF = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'); // 1×1

function voorStart({ schrijf }) {
  schrijf(`kanaal/${DAG}.json`, { berichten: { [SLACK_TS]: {
    ts: SLACK_TS, kanaal: 'CKANAAL', user: 'UKROKETGOD', bot: { id: 'BKG', naam: 'Kroket God', icoon: null },
    text: 'Het raidbord, nog uit Slack', blocks: null, thread_ts: null, antwoorden: [], reacties: [], bestanden: [],
    subtype: null, bewerkt: null, weg: false, bron: 'slack',
  } } });
  schrijf('bamischijf.json', raid(SLACK_TS));
  schrijf('emojigieterij.json', { voorstellen: [{ id: 'ab12', userId: 'UA', zin: 'kroket dans', naam: 'kroketdans', genre: 'stijl',
    url: KANDIDAAT_URL, ts: Date.now(), status: 'voorgesteld' },
  // Een gegoten emoji met de naam van een standaard-emoji: net als bij de upload geen kandidaat voor de kluis.
  { id: 'cd34', userId: 'UA', zin: 'vuur', naam: 'fire', genre: 'stijl', url: VUUR_URL, ts: Date.now(), status: 'voorgesteld' }] });
  // kortafKans 1: een mention van één woord krijgt altijd het vaste korte antwoord (geen LLM). Gaat een
  // mention wel naar de LLM, dan valt die om (geen netwerk) en komt de vaste terugvaltekst privé, in het postvak.
  // appToegang 'iedereen': de app-server laat elk lid toe, niet alleen de Opperkroket.
  schrijf('instellingen.json', { weekendRust: false, stilModus: false, kortafKans: 1, appToegang: 'iedereen' });
}

require('./harnas.js')(async (h) => {
  h.ok(h.stand === 'app', 'de bot draait in stand app');
  h.ok(h.index.app.constructor.name === 'LokaleApp', 'app is een LokaleApp, geen Bolt-App');
  h.ok(h.botUserId === 'UKROKETGOD', `auth.test geeft de standaard-bot-ID (${h.botUserId})`);
  h.schrijf('scores.json', { UA: 40, UB: 40, UC: 10, UD: 10, UE: 10, UF: 10 });

  // ── Een mention: binnen 10 seconden een botbericht in de opslag ──
  const voor = new Set(h.botBerichten().map((m) => m.ts));
  const start = Date.now();
  const ts = await h.lidZegt('UA', `<@${h.botUserId}> hallo`);
  h.ok(h.opslag.haal(ts)?.user === 'UA' && h.opslag.haal(ts).bron === 'app', 'het bericht van het lid staat in de opslag');
  let antwoord;
  while (!antwoord && Date.now() - start < 10_000) {
    antwoord = h.botBerichten().find((m) => !voor.has(m.ts) && Number(m.ts) > Number(ts));
    if (!antwoord) await h.wacht(200);
  }
  h.ok(!!antwoord, `de bot antwoordt binnen 10 s in de opslag (${antwoord ? `${Date.now() - start} ms` : 'niets'})`);
  if (antwoord) console.log(`   antwoord: ${antwoord.text.slice(0, 90).replace(/\n/g, ' ')}`);

  // Een mention die naar de LLM gaat: die is onbereikbaar, dus de vaste terugvaltekst, privé naar het postvak.
  const start2 = Date.now();
  await h.lidZegt('UC', `<@${h.botUserId}> wat vindt de Hoge Frituurraad van bitterballen met mosterd?`);
  let terugval;
  while (!terugval && Date.now() - start2 < 10_000) {
    terugval = (h.lees('appberichten.json').UC || []).find((b) => b.text.startsWith('⚜️ _De'));
    if (!terugval) await h.wacht(200);
  }
  h.ok(!!terugval, `zonder LLM komt de vaste terugvaltekst binnen 10 s in het postvak (${terugval ? `${Date.now() - start2} ms` : 'niets'})`);

  // ── Een reactie: de Gouden Kroket ──
  const gk = await h.client.chat.postMessage({ channel: 'CKANAAL', text: '⚡ *DE GOUDEN KROKET IS VERSCHENEN* ⚡' });
  h.schrijf('goudenkroket.json', { ts: gk.ts, kanaal: 'CKANAAL', geplaatst: true, gepakt: false, geplaatstOp: Date.now() });
  h.opslag.reageer(gk.ts, 'lekker_kroketje', 'UB', true);
  await h.gebeurtenis('reaction_added', { type: 'reaction_added', user: 'UB', reaction: 'lekker_kroketje',
    item: { type: 'message', channel: 'CKANAAL', ts: gk.ts }, item_user: h.botUserId, event_ts: `${Math.floor(Date.now() / 1000)}.000200` });
  const gepakt = h.lees('goudenkroket.json');
  h.ok(gepakt.gepakt === true && gepakt.winnaar === 'UB', 'reaction_added: UB grijpt de Gouden Kroket');
  // Een reactie van de bot zelf komt niet bij de handlers (zoals Bolt's ignoreSelf).
  h.schrijf('goudenkroket.json', { ts: gk.ts, kanaal: 'CKANAAL', geplaatst: true, gepakt: false, geplaatstOp: Date.now() });
  await h.gebeurtenis('reaction_added', { type: 'reaction_added', user: h.botUserId, reaction: 'lekker_kroketje',
    item: { type: 'message', channel: 'CKANAAL', ts: gk.ts }, item_user: h.botUserId, event_ts: `${Math.floor(Date.now() / 1000)}.000300` });
  h.ok(h.lees('goudenkroket.json').gepakt === false, 'de eigen reactie van de bot wordt overgeslagen');

  // ── Een commando ──
  const punten = await h.commando('UA', 'punten');
  h.ok(punten.trim() !== '' && !punten.includes('Deze app is niet beschikbaar.'), `/kroketgod punten antwoordt (${punten.trim().slice(0, 60).replace(/\n/g, ' ')})`);
  const status = await h.commando('UA', 'status');
  h.ok(status.includes('Alfa') && status.includes('Bravo'), '/kroketgod status toont het genootschap');

  // ── Overstap: het bord uit stand 'slack' wordt in stand 'app' bijgewerkt ──
  const slackBord = h.opslag.haal(SLACK_TS);
  h.ok(slackBord?.bron === 'slack', 'het bord uit Slack staat in de opslag');
  const tekstVoor = slackBord?.text;
  await h.klik('wapen_kies', 'UA', { selected_option: { value: 'vliegenmepper' } });
  const naKlik = h.opslag.haal(SLACK_TS);
  h.ok(!!naKlik.bewerkt && naKlik.text !== tekstVoor && /HP/.test(naKlik.text), `wapen_kies werkt het bord uit Slack bij met chat.update (${naKlik.text})`);
  h.ok(Array.isArray(naKlik.blocks) && JSON.stringify(naKlik.blocks).includes('Vliegenmepper'), 'het bijgewerkte bord toont het wapen in de hand');
  h.ok(h.lees('bamischijf.json').arsenaal?.UA?.inHand === 'vliegenmepper', 'UA heeft de Vliegenmepper in de hand');
  h.ok(h.opslag.draad(SLACK_TS).some((m) => m.bot && /Vliegenmepper/.test(m.text)), 'de aankoop staat als draadpost onder het bord');

  // ── Het postvak: de knop gaf UA een privébericht (postEphemeral) ──
  const postvak = h.lees('appberichten.json').UA || [];
  h.ok(postvak.some((b) => /Vliegenmepper/.test(b.text)), 'het privébericht van de knop staat in appberichten.json');

  // ── Een bord dat in stand 'app' is geplaatst, werkt ook ──
  const appBord = await h.client.chat.postMessage({ channel: 'CKANAAL', text: 'Het raidbord, uit de app' });
  h.schrijf('bamischijf.json', { ...h.lees('bamischijf.json'), berichtTs: appBord.ts });
  const tekstVoorApp = h.opslag.haal(appBord.ts).text;
  await h.klik('wapen_kies', 'UB', { selected_option: { value: 'frietvork' } });
  const naApp = h.opslag.haal(appBord.ts);
  h.ok(naApp.bron === 'app' && naApp.text !== tekstVoorApp && /HP/.test(naApp.text), `wapen_kies werkt ook een bord uit de app bij (${naApp.text})`);

  // ── De kanaal-API: een mention zoals de app hem plaatst (kanaalActies.plaats), en het antwoord van de bot ──
  const voorApi = new Set(h.botBerichten().map((m) => m.ts));
  const startApi = Date.now();
  const geplaatst = await h.index.kanaalActies.plaats('UD', { tekst: `<@${h.botUserId}> hallo` });
  h.ok(geplaatst.ok && h.opslag.haal(geplaatst.ts)?.user === 'UD' && h.opslag.haal(geplaatst.ts).bron === 'app',
    'kanaalActies.plaats zet het bericht van het lid in de opslag');
  let antwoordApi;
  while (!antwoordApi && Date.now() - startApi < 10_000) {
    antwoordApi = h.botBerichten().find((m) => !voorApi.has(m.ts) && Number(m.ts) > Number(geplaatst.ts));
    if (!antwoordApi) await h.wacht(200);
  }
  h.ok(!!antwoordApi, `de bot antwoordt op een mention via de kanaalacties binnen 10 s (${antwoordApi ? `${Date.now() - startApi} ms` : 'niets'})`);

  // ── Een knop onder het raidbord, via de route van de app-server, met een sessie van UC ──
  const { sessie } = require('../../lib/appsessies.js').maakSessie('UC');
  const druk = (action) => fetch('http://127.0.0.1:3002/app/api/actie', {
    method: 'POST',
    headers: { origin: 'http://localhost:3002', cookie: `kg_sessie=${sessie}`, 'content-type': 'application/json' },
    body: JSON.stringify({ bron: 'bericht', ts: appBord.ts, action }),
  });
  const elementen = (h.opslag.haal(appBord.ts).blocks || []).flatMap((b) => [b.accessory, ...(b.elements || [])]).filter(Boolean);
  const kanon = elementen.find((e) => e.action_id === 'kanon_inleg');
  h.ok(!!kanon?.options?.length, 'het raidbord uit de app toont de keuze voor het Frituurkanon');
  const keuze = kanon?.options?.[0]?.value;
  const scoreVoor = h.lees('scores.json').UC;
  const r = await druk({ action_id: 'kanon_inleg', type: 'static_select', selected_option: { value: keuze } });
  const data = await r.json().catch(() => ({}));
  const melding = (data.effecten || []).find((e) => e.soort === 'melding');
  h.ok(r.status === 200 && /kanon/i.test(melding?.text || ''), `de knop onder het bord geeft een melding (${r.status}: ${melding?.text || JSON.stringify(data)})`);
  h.ok(h.lees('bamischijf.json').kanon?.inleg?.UC === Number(keuze) && h.lees('scores.json').UC === scoreVoor - Number(keuze),
    `UC legde ${keuze} pt in het kanon`);
  const nep = await druk({ action_id: 'kanon_inleg', type: 'static_select', selected_option: { value: '3' } });
  h.ok(nep.status === 403, `een waarde die het bord niet toont, wordt geweigerd (${nep.status})`);

  // ── Het dashboard: de kaart Stand (lib/overstap.js) ──
  const dash = (pad, body) => fetch(`http://127.0.0.1:3001${pad}`, body === undefined
    ? { headers: { authorization: 'Bearer nep' } }
    : { method: 'POST', headers: { authorization: 'Bearer nep', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const stand = await (await dash('/api/stand')).json();
  h.ok(stand.stand === 'app' && stand.naar === 'slack' && stand.omgeving === 'app' && /SLACK_BOT_TOKEN/.test(stand.omgevingUitleg),
    `GET /api/stand: stand app, en .env dwingt app af (${stand.stand}, omgeving ${stand.omgeving})`);
  h.ok(stand.import?.klaar === false && typeof stand.passkeys?.totaal === 'number' && typeof stand.opslag?.tekstMB === 'number'
    && Array.isArray(stand.ukgLeden) && stand.appUrl === 'http://localhost:3002/app/',
    `GET /api/stand geeft import, passkeys (${stand.passkeys?.met} van ${stand.passkeys?.totaal}), opslag (${stand.opslag?.tekstMB} MB tekst) en de app-link`);
  h.ok((await fetch('http://127.0.0.1:3001/api/stand')).status === 401, 'GET /api/stand zonder token: 401');
  const verkeerd = await dash('/api/stand/overstappen', { naar: 'slack', bevestiging: 'overstappen' });
  h.ok(verkeerd.status === 400, `een verkeerde bevestiging geeft 400 (${verkeerd.status})`);
  const zelfde = await dash('/api/stand/overstappen', { naar: 'app', bevestiging: 'OVERSTAPPEN' });
  h.ok(zelfde.status === 409, `naar de stand waarin de bot al staat geeft 409 (${zelfde.status})`);
  // Een lid zonder Slack (alleen in stand app): de kaart noemt hem, en terug naar Slack weigert met zijn naam.
  await dash('/api/app/lid', { naam: 'Frikandel' });
  const metUkg = await (await dash('/api/stand')).json();
  h.ok(metUkg.ukgLeden.some((l) => l.naam === 'Frikandel' && /^UKG[A-Z0-9]{8}$/.test(l.id)), 'GET /api/stand noemt het lid zonder Slack');
  const terug = await dash('/api/stand/overstappen', { naar: 'slack', bevestiging: 'OVERSTAPPEN' });
  const terugData = await terug.json();
  h.ok(terug.status === 409 && terugData.namen?.includes('Frikandel'), `terug naar Slack met een lid zonder Slack: 409 met zijn naam (${terug.status})`);
  // kanaalModus gaat niet via de gewone instellingen-route: die zou de bevestiging en de blokkades overslaan.
  const viaInstellingen = await dash('/api/instellingen', { kanaalModus: 'slack' });
  h.ok(viaInstellingen.status === 400 && /kaart Stand/.test((await viaInstellingen.json()).error), `POST /api/instellingen met kanaalModus geeft 400 (${viaInstellingen.status})`);
  h.ok((h.lees('instellingen.json').kanaalModus ?? 'slack') === 'slack', 'de instelling kanaalModus is niet veranderd');
  // De harnas heeft geen Slack-tokens: .env dwingt app af, terwijl de instelling nog op slack staat. Zet iemand de
  // tokens terug, dan start de bot zonder controles in Slack. De kaart zegt dat; Vastleggen zet de instelling op app.
  h.ok(metUkg.instelling === 'slack' && metUkg.naWeghalen === 'slack' && /dan start de bot na de herstart in stand slack/.test(metUkg.omgevingUitleg),
    `GET /api/stand meldt dat de instelling (${metUkg.instelling}) afwijkt van wat .env afdwingt`);
  const vastFout = await dash('/api/stand/vastleggen', { bevestiging: 'ja' });
  h.ok(vastFout.status === 400, `vastleggen met een verkeerde bevestiging geeft 400 (${vastFout.status})`);
  const vast = await dash('/api/stand/vastleggen', { bevestiging: 'OVERSTAPPEN' });
  const naVast = await (await dash('/api/stand')).json();
  h.ok(vast.status === 200 && h.lees('instellingen.json').kanaalModus === 'app' && naVast.naWeghalen === null && naVast.instelling === 'app',
    `vastleggen zet kanaalModus op app, zonder herstart (${vast.status}, instelling ${naVast.instelling})`);

  // ── Het dashboard: de emojikluis ──
  // De Home van de app stuurt de emoji alleen bij een andere emojiVersie; een nieuwe emoji in de kluis geeft er een.
  const home = (versie) => fetch(`http://127.0.0.1:3002/app/api/home${versie ? `?emojiVersie=${versie}` : ''}`, { headers: { cookie: `kg_sessie=${sessie}` } })
    .then((x) => x.json()).then((d) => d.ctx || {});
  const voorKluis = await home();
  h.ok(/^[0-9a-f]{16}$/.test(voorKluis.emojiVersie || '') && !('emoji' in await home(voorKluis.emojiVersie)),
    `de Home stuurt de emoji niet nog eens bij dezelfde emojiVersie (${voorKluis.emojiVersie})`);
  const up = await dash('/api/emojikluis', { naam: 'proefgif', data: GIF.toString('base64'), type: 'image/gif' });
  h.ok(up.status === 200, `POST /api/emojikluis met een kleine gif (${up.status})`);
  h.ok(Object.hasOwn((await h.client.emoji.list()).emoji, 'proefgif'), 'emoji.list kent de nieuwe emoji meteen');
  const naKluis = await home(voorKluis.emojiVersie);
  h.ok(naKluis.emojiVersie !== voorKluis.emojiVersie && Object.hasOwn(naKluis.emoji || {}, 'proefgif'),
    `na de upload stuurt de volgende Home de emoji mee, met proefgif en een nieuwe emojiVersie (${naKluis.emojiVersie})`);
  const doel = await h.client.chat.postMessage({ channel: 'CKANAAL', text: 'Een bericht voor de emoji uit de kluis' });
  const reactie = await h.client.reactions.add({ channel: 'CKANAAL', timestamp: doel.ts, name: 'proefgif' }).then(() => 'ok', (e) => e.data?.error || e.message);
  h.ok(reactie === 'ok' && h.opslag.haal(doel.ts).reacties.some((r) => r.name === 'proefgif'), `reactions.add met :proefgif: lukt (${reactie})`);
  const alsPng = await dash('/api/emojikluis', { naam: 'proefpng', data: GIF.toString('base64'), type: 'image/png' });
  h.ok(alsPng.status === 400, `een gif die zich png noemt, wordt geweigerd (${alsPng.status})`);
  const tweede = await dash('/api/emojikluis', { naam: 'proefgif', data: GIF.toString('base64'), type: 'image/gif' });
  h.ok(tweede.status === 409, `een naam die al in de kluis staat, wordt geweigerd (${tweede.status})`);
  const groot = await dash('/api/emojikluis', { naam: 'te_groot', data: 'A'.repeat(300 * 1024), type: 'image/gif' });
  h.ok(groot.status === 413, `een body boven de grens geeft 413 (${groot.status})`);
  const beeld = await fetch('http://127.0.0.1:3001/emojikluis/beeld?naam=proefgif');
  h.ok(beeld.status === 200 && beeld.headers.get('content-type') === 'image/gif' && beeld.headers.get('x-content-type-options') === 'nosniff',
    `het plaatje voor de kaart (${beeld.status}, ${beeld.headers.get('content-type')})`);
  // Een gegoten emoji opnemen: de GIF komt van R2 (hier een nep-antwoord) in de kluis.
  h.schakel.fetch = async (url) => ([KANDIDAAT_URL, VUUR_URL].includes(url) ? { ok: true, status: 200, buffer: async () => GIF, headers: { get: () => 'image/gif' } } : null);
  const kluis = await (await dash('/api/emojikluis')).json();
  h.ok(kluis.emoji.some((e) => e.naam === 'proefgif') && kluis.kandidaten.some((k) => k.naam === 'kroketdans' && k.url === KANDIDAAT_URL),
    'GET /api/emojikluis toont de kluis en de gegoten kandidaat');
  const vuur = await dash('/api/emojikluis/opnemen', { naam: 'fire' });
  const vuurTekst = (await vuur.json()).error;
  h.ok(!kluis.kandidaten.some((k) => k.naam === 'fire') && vuur.status === 409 && /standaard-emoji/.test(vuurTekst) && !Object.hasOwn((await h.client.emoji.list()).emoji, 'fire'),
    `een gegoten emoji met de naam van een standaard-emoji is geen kandidaat, en opnemen geeft 409 (${vuur.status}, ${vuurTekst})`);
  const op = await dash('/api/emojikluis/opnemen', { naam: 'kroketdans' });
  const naOp = await (await dash('/api/emojikluis')).json();
  h.ok(op.status === 200 && Object.hasOwn((await h.client.emoji.list()).emoji, 'kroketdans') && !naOp.kandidaten.some((k) => k.naam === 'kroketdans'),
    `opnemen zet de gegoten emoji in de kluis, en emoji.list kent hem (${op.status})`);
  const audit = h.lees('auditlog.json').items || [];
  h.ok(audit.some((a) => a.endpoint === 'emojikluis' && a.samenvatting.includes(':proefgif:')) && audit.some((a) => a.endpoint === 'stand' && a.samenvatting.includes('geweigerd'))
    && audit.some((a) => a.endpoint === 'stand' && a.samenvatting.includes('vastgelegd')),
    'de auditlog noemt de emojikluis, de geweigerde overstap en het vastleggen');

  // ── Weg uit de app (de eindreview): ontkoppelen in het dashboard en een kick door het tribunaal ──
  // Elke uitgang gaat langs dezelfde functie (lidWeg in index.js): magApp vraagt het opnieuw, de live stromen gaan dicht
  // en de pushabonnementen gaan weg. Pushmeldingen worden hier vastgelegd, niet verstuurd.
  h.index.appPush.stuur = async () => {};
  const abonnementen = () => h.lees('apppush.json').abonnementen || {};
  const abonnement = (n) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/rooktest-${n}`,
    keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') },
  });
  // Een lid dat Slack nog koppelde in stand slack (een user token in appsleutels.json), met een pushabonnement.
  const appSessies = require('../../lib/appsessies.js');
  const { pogingId, geheim } = appSessies.startPoging();
  appSessies.voltooiPoging(pogingId, { userId: 'UTEMPEL1', token: 'xoxp-nep-tempel', scope: 'chat:write' }, geheim);
  appSessies.haalSessie(pogingId, geheim); // de koppeling en een sessie, zoals na "Log in met Slack"
  h.index.appPush.abonneer('UTEMPEL1', abonnement(5));
  h.ok(appSessies.userToken('UTEMPEL1') === 'xoxp-nep-tempel' && abonnementen().UTEMPEL1?.length === 1, 'het gekoppelde lid heeft een pushabonnement');
  const ontkoppeld = await dash('/api/app/ontkoppel', { userId: 'UTEMPEL1' });
  const ontkoppeldData = await ontkoppeld.json();
  h.ok(ontkoppeld.status === 200 && ontkoppeldData.ontkoppeld === true && appSessies.userToken('UTEMPEL1') === null && !abonnementen().UTEMPEL1,
    `ontkoppelen in het dashboard haalt ook zijn pushabonnementen weg (${ontkoppeld.status}, ${JSON.stringify(ontkoppeldData)})`);
  // Een kick door het tribunaal (conversations.kick van de eigen client, naKick): magApp zegt meteen buitenstaander.
  h.index.appPush.abonneer('UF', abonnement(6));
  h.ok(await h.index.magApp('UF') === 'ja', 'voor de kick mag UF de app gebruiken (en dat wordt tien minuten bewaard)');
  await h.client.conversations.kick({ channel: 'CKANAAL', user: 'UF' });
  h.ok(await h.index.magApp('UF') === 'buitenstaander' && !abonnementen().UF,
    'na een kick zegt magApp meteen buitenstaander, en de pushabonnementen van UF zijn weg');
}, { stand: 'app', voorStart, env: { APP_BASIS_URL: 'http://localhost:3002' } });
