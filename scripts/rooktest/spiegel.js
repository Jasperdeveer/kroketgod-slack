// Rooktest: de spiegel in stand 'slack' (lib/spiegel.js), met de echte bedrading in index.js.
// - Terug naar Slack: een raidbord uit stand 'app' wordt bijgewerkt en krijgt een draadpost, zonder dat Slack
//   wordt aangeroepen (Review Focus 2).
// - Elk privébericht aan een lid met de app komt precies één keer in zijn postvak: via de postEphemeral-helper,
//   via een rechtstreekse client.chat.postEphemeral, en niet nog eens als de app het al zelf toont.
// - Een upload van de bot komt met zijn bytes in de opslag.
// Draaien: `node scripts/rooktest/spiegel.js` (vanuit de repo-root).
'use strict';
const path = require('path');
const { maakNepClient } = require(path.join(__dirname, '..', '..', 'lib', 'appclient.js'));

// Een raidbord uit een periode in stand 'app' (bron 'app', een ts van een uur geleden), met de verwijzing in bamischijf.json.
const APP_TS = `${Math.floor(Date.now() / 1000) - 3600}.000100`;
const DAG = new Date(Number(APP_TS.split('.')[0]) * 1000).toISOString().slice(0, 10);

function voorStart({ schrijf }) {
  schrijf(`kanaal/${DAG}.json`, { berichten: { [APP_TS]: {
    ts: APP_TS, kanaal: 'CKANAAL', user: 'UKROKETGOD', bot: { id: 'BKG', naam: 'Kroket God', icoon: null },
    text: 'Het raidbord, uit de app', blocks: null, thread_ts: null, antwoorden: [], reacties: [], bestanden: [],
    subtype: null, bewerkt: null, weg: false, bron: 'app',
  } } });
  schrijf('bamischijf.json', {
    actief: true, hp: 40, maxHp: 51, vijand: { naam: 'De Proefbamischijf' }, berichtTs: APP_TS, kanaal: 'CKANAAL',
    deadlineTs: Date.now() + 2 * 24 * 3600 * 1000, arsenaal: {}, strijders: {}, log: [],
  });
  // UA heeft de app (een gekoppelde user token, de regel van fase 1); UB niet.
  schrijf('appsleutels.json', { leden: { UA: { token: 'xoxp-nep-ua', gekoppeld: Date.now() } } });
  schrijf('instellingen.json', { weekendRust: false, stilModus: false });
}

require('./harnas.js')(async (h) => {
  const opslag = h.index.kanaalOpslag;
  const postvak = (id) => { try { return h.lees('appberichten.json')[id] || []; } catch { return []; } };
  h.ok(h.stand === 'slack', 'de bot draait in stand slack');
  h.schrijf('scores.json', { UA: 40, UB: 40, UC: 10, UD: 10, UE: 10, UF: 10 });

  // ── Terug naar Slack: het bord uit de app wordt bijgewerkt zonder Slack ──
  const tekstVoor = opslag.haal(APP_TS).text;
  await h.klik('wapen_kies', 'UA', { selected_option: { value: 'vliegenmepper' } });
  const bord = opslag.haal(APP_TS);
  h.ok(h.lees('bamischijf.json').arsenaal?.UA?.inHand === 'vliegenmepper', 'UA heeft de Vliegenmepper in de hand');
  h.ok(bord.text !== tekstVoor && /HP/.test(bord.text) && !!bord.bewerkt, `het bord uit de app is bijgewerkt in de opslag (${bord.text})`);
  h.ok(opslag.draad(APP_TS).some((m) => m.bot && m.bron === 'app' && /Vliegenmepper/.test(m.text)), 'de aankoop staat als draadpost onder het bord, met bron app');
  // (Het wereldbord is een gewoon Slack-bericht; dat mag Slack wel bijwerken.)
  h.ok(!h.updates.some((u) => u.ts === APP_TS) && !h.posts.some((p) => p.thread === APP_TS), 'Slack kreeg voor het bord geen chat.update en geen draadpost');
  const knopBericht = h.ephemeral.filter((e) => e.user === 'UA');
  h.ok(knopBericht.length === 1 && postvak('UA').length === 1 && postvak('UA')[0].text === knopBericht[0].text,
    `het privébericht van de knop ging naar Slack en staat precies één keer in het postvak van UA (${postvak('UA').length})`);

  // ── Het postvak: precies één keer ──
  // Rechtstreeks: zegKnop roept client.chat.postEphemeral aan (een verlopen gunst).
  await h.klik('regie_gunst', 'UA', { value: 'bestaat-niet' });
  h.ok(h.ephemeral.length === 2 && postvak('UA').length === 2 && /verlopen/.test(postvak('UA')[0].text),
    `een rechtstreekse postEphemeral komt één keer in het postvak (${postvak('UA').length})`);
  // Via de postEphemeral-helper: dubbel of niks zonder kans (meldKnopTerug).
  await h.klik('vetbad_dubbel', 'UA', {}, { actions: [{ value: 'bestaat-niet' }] });
  h.ok(h.ephemeral.length === 3 && postvak('UA').length === 3, `de postEphemeral-helper geeft één postvakbericht, niet twee (${postvak('UA').length})`);
  // Een lid zonder app: wel naar Slack, niet in een postvak.
  await h.klik('regie_gunst', 'UB', { value: 'bestaat-niet' });
  h.ok(h.ephemeral.length === 4 && postvak('UB').length === 0, 'een lid zonder app krijgt het in Slack, niet in een postvak');
  // Via de app (de nep-client van fase 1): de app toont het zelf en Slack krijgt een kopie, het postvak niet.
  const { client, effecten } = maakNepClient(h.client, 'UA', (fn) => fn());
  const gunst = h.handlers.action.find(([k]) => k === 'regie_gunst')[1];
  await gunst({ ack: async () => {}, client, action: { action_id: 'regie_gunst', value: 'bestaat-niet' },
    body: { user: { id: 'UA' }, channel: { id: 'CKANAAL' }, container: { type: 'message' }, actions: [{}] } });
  await h.wacht(50);
  h.ok(effecten.length === 1 && effecten[0].soort === 'melding', 'de app toont het privébericht zelf');
  h.ok(h.ephemeral.length === 5 && postvak('UA').length === 3, `Slack kreeg de kopie, het postvak niet nog eens (${postvak('UA').length})`);

  // ── Een upload van de bot: de bytes in de opslag, onder de id van Slack ──
  const gif = Buffer.from('474946383961010001000000002c00000000010001000002', 'hex');
  await h.client.files.uploadV2({ channel_id: 'CKANAAL', file: gif, filename: 'proef.gif', initial_comment: 'Proef' });
  const id = h.uploads.at(-1).id;
  const pad = opslag.bestandPad(id);
  h.ok(!!pad && require('fs').readFileSync(pad).equals(gif) && opslag.bestandInfo(id).mime === 'image/gif', `de upload staat in de opslag als ${id}`);
}, { voorStart });
