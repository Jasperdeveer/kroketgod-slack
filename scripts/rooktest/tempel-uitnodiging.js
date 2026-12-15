// Rooktest: de uitnodiging naar De Tempel bovenaan de Slack-Home (lib/tempeluitnodiging.js), in de klassieke Home en
// in Home 2.0: wie hem ziet (lid zonder app, de eigenaar als voorbeeld), wie niet (lid met app, geen lid, in De Tempel
// zelf, uit in het dashboard), de knop en het dashboard. Run: `node scripts/rooktest/tempel-uitnodiging.js`.
'use strict';
const harnas = require('./harnas.js');
const { maakNepClient } = require('../../lib/appclient.js');

const ADRES = 'https://tempel.proef.test/app/';

harnas(async (h) => {
  const { bouwAppHomeBlocks, bouwAppHome2Blocks, publiceerHome, bouwDashboardData, OPPERKROKET_ID } = h.index;
  const tempel = (bl) => bl.filter((b) => String(b.block_id || '').startsWith('top_tempel_'));
  const knop = (bl) => tempel(bl).map((b) => b.accessory).find((a) => a?.action_id === 'tempel_openen');
  const idx = (bl, prefix) => bl.findIndex((b) => String(b.block_id || '').startsWith(prefix));
  const tekst = (bl) => JSON.stringify(bl);

  h.schrijf('instellingen.json', { weekendRust: false });
  // UB gebruikt de app al (een Slack-koppeling); UA en de rest niet.
  h.schrijf('appsleutels.json', { leden: { UB: { token: 'xoxp-nep', gekoppeld: Date.now() } }, sessies: {}, pogingen: {} });

  // 1. Een lid zonder app: de uitnodiging direct onder de kop, boven wie u bent, met de knop naar /app/.
  let bl = bouwAppHomeBlocks('UA');
  h.ok(tempel(bl).length >= 2, `UA ziet de uitnodiging in de klassieke Home (${tempel(bl).length} blokken)`);
  const [iKop, iTempel, iWie] = ['top_kop', 'top_tempel', 'top_wie'].map((p) => idx(bl, p));
  h.ok(iKop < iTempel && iTempel < iWie, `volgorde kop < uitnodiging < wie u bent (${iKop},${iTempel},${iWie})`);
  h.ok(knop(bl)?.url === ADRES, `de knop gaat naar ${ADRES} (${knop(bl)?.url})`);
  h.ok(/iPhone/.test(tekst(tempel(bl))) && /Android/.test(tekst(tempel(bl))), 'stappen voor iPhone en Android');
  h.ok(!/voorbeeld/i.test(tekst(tempel(bl))), 'een gewoon lid ziet geen voorbeeldregel');

  // 2. Home 2.0 neemt hem over, ook bovenaan.
  bl = bouwAppHome2Blocks('UA');
  h.ok(knop(bl)?.url === ADRES, 'UA ziet de uitnodiging ook in Home 2.0');
  const plek = idx(bl, 'top_tempel');
  h.ok(plek >= 0 && plek <= 2, `in Home 2.0 bovenaan (plek ${plek})`);

  // 3. Een lid dat de app al gebruikt: niets, in beide Homes.
  h.ok(tempel(bouwAppHomeBlocks('UB')).length === 0, 'UB (gebruikt de app) ziet geen uitnodiging in de klassieke Home');
  h.ok(tempel(bouwAppHome2Blocks('UB')).length === 0, 'UB ziet ook geen uitnodiging in Home 2.0');

  // 4. Geen lid: de korte tekst van de klassieke Home, geen uitnodiging.
  h.ok(!tekst(bouwAppHomeBlocks('UZZZ')).includes('tempel_openen'), 'een niet-lid krijgt geen uitnodiging');

  // 5. De eigenaar ziet hem als voorbeeld, ook als hij de app al gebruikt.
  const leden = h.lees('members.json');
  h.schrijf('members.json', { ...leden, [OPPERKROKET_ID]: { ...leden.UA } });
  h.schrijf('appsleutels.json', { leden: { UB: { token: 'xoxp-nep', gekoppeld: Date.now() }, [OPPERKROKET_ID]: { token: 'xoxp-nep2', gekoppeld: Date.now() } }, sessies: {}, pogingen: {} });
  bl = bouwAppHomeBlocks(OPPERKROKET_ID);
  h.ok(knop(bl)?.url === ADRES, 'de eigenaar ziet de uitnodiging');
  h.ok(/voorbeeld/i.test(tekst(tempel(bl))), 'met een voorbeeldregel');

  // 6. In De Tempel zelf (de Home via de app-client) nooit, ook niet voor de eigenaar.
  for (const wie of ['UA', OPPERKROKET_ID]) {
    const { client, effecten } = maakNepClient(h.client, wie);
    await publiceerHome(client, wie);
    const home = effecten.find((e) => e.soort === 'home');
    h.ok(home && !tekst(home.view.blocks).includes('tempel_openen'), `in De Tempel geen uitnodiging (${wie === 'UA' ? 'lid' : 'eigenaar'})`);
  }

  // 7. Via Slack wel: publiceerHome met de gewone client.
  h.views.length = 0;
  await publiceerHome(h.client, 'UA');
  const gepubliceerd = h.views.find((v) => v.fn === 'publish' && v.args.user_id === 'UA');
  h.ok(gepubliceerd && tekst(gepubliceerd.args.view.blocks).includes('tempel_openen'), 'de Slack-Home van UA heeft de uitnodiging');

  // 8. De knop zelf: stil bevestigd (anders toont Slack een foutje), en niets in het kanaal.
  const voor = h.posts.length + h.ephemeral.length;
  await h.klik('tempel_openen', 'UA');
  h.ok(h.posts.length + h.ephemeral.length === voor, 'de knop zegt niets in het kanaal');

  // 9. Uit in het dashboard: voor niemand, ook niet voor de eigenaar, en de Homes verversen meteen. Eerst de
  // verversing na de opstart afwachten (15 s na de start, dan 1,2 s per lid door de Slack-rij), anders telt die mee.
  const iedereen = Object.keys(h.lees('members.json'));
  const ververst = () => iedereen.filter((id) => h.views.some((v) => v.fn === 'publish' && v.args.user_id === id));
  for (let t = 0; t < 800 && ververst().length < iedereen.length; t++) await h.wacht(50);
  h.ok(ververst().length === iedereen.length, `de verversing na de opstart is klaar (${ververst().length}/${iedereen.length})`);
  await h.wacht(1500);
  h.views.length = 0;
  const r = await h.route('POST', '/api/instellingen', { headers: { authorization: 'Bearer nep' }, body: { tempelUitnodiging: false } });
  h.ok(r.status === 200, `het dashboard zet de uitnodiging uit (${r.status})`);
  for (let t = 0; t < 400 && ververst().length < iedereen.length; t++) await h.wacht(50);
  h.ok(ververst().length === iedereen.length, `na uitzetten krijgt elk lid meteen een verse Home (${ververst().length}/${iedereen.length})`);
  h.ok(!h.views.some((v) => v.fn === 'publish' && tekst(v.args.view.blocks).includes('tempel_openen')), 'en daarin staat geen uitnodiging meer');
  h.ok(tempel(bouwAppHomeBlocks('UA')).length === 0, 'uit: UA ziet niets');
  h.ok(tempel(bouwAppHomeBlocks(OPPERKROKET_ID)).length === 0, 'uit: de eigenaar ziet niets');

  // 10. Het dashboard kent de schakelaar.
  const d = await bouwDashboardData();
  const inst = d.instellingen || {};
  h.ok(inst.tempelUitnodiging === false, `het dashboard leest de schakelaar (${inst.tempelUitnodiging})`);
}, { env: { APP_BASIS_URL: 'https://tempel.proef.test' } });
