// Rooktest: de bot in stand 'app', zonder Slack (LokaleApp, de eigen client en het eigen kanaal).
// Een mention, een reactie, een commando, een knop op een raidbord, het postvak, en de overstap:
// een bord dat nog in stand 'slack' is geplaatst, wordt in stand 'app' bijgewerkt. Daarna de kanaal-API van de
// app-server (poort 3002): een mention via de kanaalacties en een knop onder het raidbord via /app/api/actie.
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

function voorStart({ schrijf }) {
  schrijf(`kanaal/${DAG}.json`, { berichten: { [SLACK_TS]: {
    ts: SLACK_TS, kanaal: 'CKANAAL', user: 'UKROKETGOD', bot: { id: 'BKG', naam: 'Kroket God', icoon: null },
    text: 'Het raidbord, nog uit Slack', blocks: null, thread_ts: null, antwoorden: [], reacties: [], bestanden: [],
    subtype: null, bewerkt: null, weg: false, bron: 'slack',
  } } });
  schrijf('bamischijf.json', raid(SLACK_TS));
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
}, { stand: 'app', voorStart, env: { APP_BASIS_URL: 'http://localhost:3002' } });
