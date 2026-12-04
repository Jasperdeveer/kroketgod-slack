// Rooktest: een hele ronde van De Rotte Kroket (ma 7 t/m vr 11 dec 2026), met een vaste klok per tik:
// trekking, Home-kaart, sabotages met hun meldingen, aanwijzing, stembord, drie stemmen en de onthulling. Run: `node scripts/rooktest/rotte-kroket.js`.
'use strict';
const harnas = require('./harnas.js');
const { amsMoment } = require('../../lib/rottekroket.js');

const LEDEN = ['UA', 'UB', 'UC', 'UD']; // actief op maandag; UE en UF niet, dus geen verdachten

harnas(async (h) => {
  const { rotteKroketTik, rkStaat, rkBewaar, saveInstellingen } = h.index;
  const tik = (dag, uur, minuut) => rotteKroketTik(h.client, { nu: amsMoment(dag, uur, minuut) });
  const stemKeuze = (id) => ({ rk_stem: { rk_stem_keuze: { selected_option: { value: id } } } });
  const bord = () => h.updates.filter((u) => /STEMBORD/.test(u.text || '')).at(-1)?.text || '';
  saveInstellingen({ rotteKroket: true, rotteKroketAnker: '2026-12-07', stilModus: false, alleenTestkanaal: false });
  h.schrijf('activiteit.json', Object.fromEntries(LEDEN.map((id) => [id, { laatsteBericht: amsMoment('2026-12-07', 10, 0) }])));

  // Verklikken: voor de ronde krijgt een beschuldiging de Duitse vlag (controle), tijdens de ronde niet.
  const bnUB = h.lees('members.json').UB.bijnaam;
  const beschuldig = async (ts) => {
    await h.gebeurtenis('message', { user: 'UA', text: `volgens mij is ${bnUB} de verrader`, channel: 'CKANAAL', ts });
    await h.wacht(50);
    return h.reactiesGezet.some((r) => r.name === 'flag-de' && r.timestamp === ts);
  };
  h.ok(await beschuldig('1800000001.000100'), 'voor de ronde krijgt een beschuldiging de Duitse vlag (controle)');

  // Dashboard: de knop trekt met de hand (de klok van de test staat op maandag 11:02) en noemt niemand.
  const { voerDashboardActie, rotteKroketDashboard } = h.index;
  // De actie leest de klok synchroon aan het begin; daarna moet Date.now weer echt zijn (de limiter hangt anders).
  const opMaandag = (actie) => {
    const echteNu = Date.now;
    Date.now = () => amsMoment('2026-12-07', 11, 2);
    try { return voerDashboardActie(actie); } finally { Date.now = echteNu; }
  };
  // UC en UD deden vrijdag nog iets (verdacht), maar vandaag niet: de pool telt dus twee.
  h.schrijf('activiteit.json', Object.fromEntries(LEDEN.map((id, i) => [id, { laatsteBericht: i < 2 ? amsMoment('2026-12-07', 10, 0) : amsMoment('2026-12-04', 10, 0) }])));
  const trek2 = await opMaandag('rotteKroketTrek');
  h.schrijf('activiteit.json', Object.fromEntries(LEDEN.map((id) => [id, { laatsteBericht: amsMoment('2026-12-07', 10, 0) }])));
  const trek4 = await opMaandag('rotteKroketTrek');
  h.ok(trek2 === 'Pas 2 leden actief vandaag, minimaal 3 nodig.', `dashboard-trekking met twee actieven geeft de reden (${trek2})`);
  h.ok(trek4 === 'Trekking gedaan.', `dashboard-trekking met vier actieven (${trek4})`);
  const ronde = rkStaat().ronde;
  h.ok(!!ronde && LEDEN.includes(ronde.verrader) && ronde.verdachten.length === 4, 'maandag 11:02: verrader getrokken uit de vier actieven');
  const { verrader } = ronde;
  const dash = JSON.stringify(rotteKroketDashboard());
  h.ok(rotteKroketDashboard().fase === 'loopt' && !dash.includes(`"${verrader}"`) && !dash.includes(h.lees('members.json')[verrader].bijnaam), 'het dashboard noemt de verrader niet tijdens de ronde');
  h.ok(!(await beschuldig('1800000002.000100')), 'tijdens de ronde krijgt dezelfde beschuldiging geen vlag');
  const [a, b, c] = LEDEN.filter((id) => id !== verrader);
  const bijnaam = h.lees('members.json')[verrader].bijnaam;

  // De Home-kaart: iedereen ziet hem, alleen de verrader ziet zijn doel en de sabotages.
  const { rkSaboteer, bouwAppHomeBlocks, bouwAppHome2Blocks } = h.index;
  const kaart = (id) => JSON.stringify(bouwAppHomeBlocks(id).filter((bl) => /^top_rottekroket_/.test(bl.block_id || '')));
  h.ok(kaart(a).includes('DE ROTTE KROKET') && !kaart(a).includes('Zorg dat') && !kaart(a).includes('rk_sabotage_'), 'een gewoon lid ziet de kaart zonder doel en zonder knoppen');
  h.ok(kaart(verrader).includes('Zorg dat') && kaart(verrader).includes('3 van 3'), 'de verrader ziet zijn doel en drie sabotages');
  h.ok(bouwAppHome2Blocks(a).some((bl) => /^top_rottekroket_/.test(bl.block_id || '')), 'Home 2.0 neemt de kaart over');

  // Een klik van een ander lid (een oude Home): geen post, geen ephemeral, geen venster, geen sabotage.
  const sporen = () => [h.posts.length, h.ephemeral.length, h.views.filter((v) => v.fn === 'open').length].join();
  const voor = sporen();
  for (const knop of ['rk_sabotage_ranzig', 'rk_sabotage_greep', 'rk_sabotage_gerucht']) await h.klik(knop, a);
  h.ok(sporen() === voor && rkStaat().ronde.sabotages.length === 0, 'een klik van een ander lid laat geen enkel spoor na');

  // Dinsdag 12:20 een greep; de melding (en de 5 punten eraf) pas om 13:00.
  h.schrijf('vetpot.json', { pot: 20, geopend: true });
  const pot = () => h.lees('vetpot.json').pot;
  const greep = rkSaboteer(verrader, 'greep', { nu: amsMoment('2026-12-08', 12, 20) });
  h.ok(greep?.ok && greep.sabotage.meldTs === amsMoment('2026-12-08', 13, 0) && pot() === 20, 'dinsdag 12:20: greep vastgelegd, melding om 13:00, de pot nog heel');
  h.ok(rkSaboteer(verrader, 'gerucht', { nu: amsMoment('2026-12-08', 14, 0), tekst: 'nog een' })?.ok === false, 'een tweede sabotage op dezelfde dag wordt geweigerd');
  // Alleen de meldingen tellen: posts van de opstart (de weekvijand) lopen tijdens de test nog binnen.
  const meldingen = () => h.posts.filter((p) => /ROTTE KROKET WAS HIER/.test(p.text || ''));
  const n = h.posts.length;
  h.ok((await tik('2026-12-08', 12, 55)).length === 0 && pot() === 20 && h.posts.length === n, 'dinsdag 12:55: geen post, de pot onveranderd');
  h.ok((await tik('2026-12-08', 13, 0)).includes('melding') && pot() === 15, `dinsdag 13:00: melding en de pot precies 5 lager (${pot()})`);
  const melding = meldingen().map((p) => p.text).join('\n');
  h.ok(meldingen().length === 1 && /verdampten uit de Vetpot/.test(melding) && !melding.includes(bijnaam) && !melding.includes(`<@${verrader}>`), 'één melding, zonder de verrader');
  h.ok((await tik('2026-12-08', 13, 5)).length === 0 && pot() === 15 && meldingen().length === 1, 'de volgende tik meldt niets opnieuw');

  // De echte knop en het venster: een geblokkeerde verrader hoort de weigering in zijn eigen Home, een te kort gerucht wordt geweigerd.
  h.schrijf('verbanning.json', { [verrader]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const [p0, e0] = [h.posts.length, h.ephemeral.length];
  await h.klik('rk_sabotage_ranzig', verrader);
  const home = h.views.filter((v) => v.fn === 'publish' && v.args.user_id === verrader).at(-1);
  h.ok(h.ephemeral.length === e0 && !h.posts.slice(p0).some((p) => /in het oog|WAS HIER/.test(p.text || '')) && JSON.stringify(home?.args.view.blocks || '').includes('in het oog') && rkStaat().ronde.sabotages.length === 1,
    'een geblokkeerde verrader krijgt de weigering in zijn Home, niet in het kanaal');
  h.schrijf('verbanning.json', {});
  const kort = await h.verstuur('modal_rk_gerucht', verrader, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: 'ja' } } });
  h.ok(kort?.response_action === 'errors' && !!kort.errors.rk_gerucht_tekst, 'een te kort gerucht wordt geweigerd op rk_gerucht_tekst');

  // Woensdag 09:30 een gerucht over een ander; om 11:05 komen aanwijzing en gerucht samen.
  const gerucht = `${h.lees('members.json')[b].bijnaam} at stiekem de laatste kroket op.`;
  h.ok(rkSaboteer(verrader, 'gerucht', { nu: amsMoment('2026-12-09', 9, 30), tekst: gerucht })?.ok, 'woensdag 09:30: gerucht vastgelegd');

  // De verrader en a winnen na de trekking een duel: die aanwijzing past op precies twee verdachten.
  const tellers = h.lees('tellers.json');
  for (const id of [verrader, a]) tellers[id] = { ...tellers[id], duel_gewonnen: 1 };
  h.schrijf('tellers.json', tellers);
  const woensdag = await tik('2026-12-09', 11, 5);
  h.ok(woensdag.includes('aanwijzing') && woensdag.includes('melding'), 'woensdag 11:05: aanwijzing en de melding van het gerucht');
  h.ok(h.posts.some((p) => (p.text || '').includes(gerucht)), 'het gerucht staat letterlijk in het kanaal');
  const aw = rkStaat().ronde.aanwijzingen[0];
  h.ok(aw?.feit === 'duelGewonnen' && aw.waarde === true && aw.past.length === 2, `de aanwijzing gaat over het duel en past op twee (${JSON.stringify(aw)})`);
  h.ok((await tik('2026-12-09', 11, 10)).length === 0, 'een tweede tik op woensdag doet niets');

  // Donderdag: ranzig vet. Na de melding doet de eerstvolgende aanval 0 schade, met wapen in de hand en HP onaangeroerd; de daaropvolgende doet weer schade.
  h.ok(rkSaboteer(verrader, 'ranzig', { nu: amsMoment('2026-12-10', 9, 30) })?.ok, 'donderdag 09:30: ranzig vet vastgelegd');
  h.ok((await tik('2026-12-10', 11, 5)).includes('melding') && rkStaat().ronde.ranzigVet === true, 'donderdag 11:05: melding, het vet ligt klaar');
  h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: { [a]: { inHand: 'vetbom' }, [b]: { inHand: 'vetbom' } } });
  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
  const ranzigPosts = h.posts.length;
  const [r1, r2] = await Promise.all([h.index.voerBamischijfAanval(h.client, a, true), h.index.voerBamischijfAanval(h.client, b, false)]);
  const na1 = h.lees('bamischijf.json');
  const ranzig = [r1, r2].filter((r) => /ranzig vet/.test(r.tekst));
  h.ok(ranzig.length === 1, `van twee gelijktijdige aanvallen krijgt er precies een het ranzige vet (${ranzig.length})`);
  const slachtoffer = /ranzig vet/.test(r1.tekst) ? a : b;
  h.ok(!ranzig[0].tekst.includes(bijnaam) && !ranzig[0].tekst.includes(verrader), 'de ranzige zin noemt niemand');
  h.ok(na1.strijders[slachtoffer]?.schade === 0 && na1.strijders[slachtoffer].laatsteAanval && na1.arsenaal[slachtoffer].inHand === 'vetbom', 'ranzige aanval: 0 schade, telt als poging, wapen blijft in de hand');
  h.ok(!h.posts.slice(ranzigPosts).some((p) => /offert/.test(p.text || '')), 'ranzige aanval: het offer is niet gebracht (geen offerpost)');
  h.ok(na1.hp === 40 - (na1.strijders[slachtoffer === a ? b : a].schade || 0) && rkStaat().ronde.ranzigVet === false, 'HP daalde alleen door de andere aanval en het vet is op');
  h.ok(!h.posts.slice(ranzigPosts).some((p) => /ranzig/.test(p.text || '')), 'de ranzige aanval post niets over ranzig vet');
  const nogEen = await h.index.voerBamischijfAanval(h.client, c, false);
  h.ok(/deed −\d+ HP|miste/.test(nogEen.tekst) && !/ranzig/.test(nogEen.tekst) && h.lees('bamischijf.json').strijders[c].schade >= 0, 'de volgende aanval is weer gewoon');

  // Een gele kaart via de bestaande stemming komt in de ronde (ook de lijst van geleKaarten blijft los van de verrader).
  h.schrijf('geleKaarten.json', {}); h.schrijf('verbanning.json', {}); h.schakel.reacties = [{ name: 'large_yellow_square', users: LEDEN.filter((id) => id !== b).slice(0, 2) }];
  await h.index.startGeleKaartPoll(h.client, b, a, 'voor de test', 'CKANAAL');
  h.schrijf('gelekaartpoll.json', { ...h.lees('gelekaartpoll.json'), godStem: 'terecht', sluitTs: Date.now() - 1 });
  await h.index.sluitGeleKaartPoll(h.client, { rng: () => 0.9 });
  h.ok(h.lees('gelekaartpoll.json').uitkomst === 'terecht' && rkStaat().ronde.geleKaarten.includes(b), `een gele kaart via de stemming staat in ronde.geleKaarten (${JSON.stringify(rkStaat().ronde.geleKaarten)})`);
  h.schrijf('verbanning.json', {}); h.schakel.reacties = [];

  h.ok((await tik('2026-12-11', 9, 10)).includes('stembord'), 'vrijdag 09:10: stembord');
  h.ok(!!rkStaat().ronde.stembord?.ts, 'het stembord heeft zijn ts');

  await h.klik('rk_stem_open', a);
  const modal = h.views.filter((v) => v.fn === 'open').at(-1)?.args?.view;
  const opties = (modal?.blocks || []).find((bl) => bl.block_id === 'rk_stem')?.element.options.map((o) => o.value) || [];
  h.ok(modal?.callback_id === 'modal_rk_stem' && opties.length === 3 && !opties.includes(a), 'de modal toont de verdachten zonder de kiezer');
  for (const [kiezer, keuze] of [[a, verrader], [b, verrader], [c, a]]) {
    h.ok(await h.verstuur('modal_rk_stem', kiezer, stemKeuze(keuze)) === undefined, `stem van ${kiezer} aangenomen`);
  }
  h.ok(/3 van 6 hebben gestemd/.test(bord()), 'het bord toont alleen het aantal: 3 van 6');
  h.ok(!bord().includes(bijnaam), 'het bord noemt niemand');
  h.ok((await h.verstuur('modal_rk_stem', a, stemKeuze(a)))?.response_action === 'errors', 'op uzelf stemmen wordt geweigerd');

  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, id === verrader ? 3 : 10])));
  h.ok((await tik('2026-12-11', 16, 0)).includes('onthulling'), 'vrijdag 16:00: onthulling');
  h.ok((await tik('2026-12-11', 16, 5)).length === 0, 'geen tweede onthulling');
  const scores = h.lees('scores.json');
  h.ok(scores[a] === 13 && scores[b] === 13 && scores[c] === 10 && scores[verrader] === 0,
    `goede stemmers +3, de verrader -3 (geklemd op 0), de rest niets (${JSON.stringify(scores)})`);

  const plek = [/ROTTE KROKET IS OPGESTAAN/, /AANWIJZING PRIJS/, /HET STEMBORD/, /ROTTE KROKET IS ONTMASKERD/]
    .map((re) => h.posts.findIndex((p) => re.test(p.text || '')));
  h.ok(plek.every((i, k) => i >= 0 && (k === 0 || i > plek[k - 1])), `posts in volgorde: aankondiging, aanwijzing, bord, onthulling (${plek})`);
  h.ok(plek.slice(0, 3).every((i) => !h.posts[i].text.includes(bijnaam) && !h.posts[i].text.includes(`<@${verrader}>`)), 'vóór de onthulling noemt geen post de verrader');
  h.ok(h.posts[plek[3]]?.text.includes(bijnaam), 'de onthulling noemt de bijnaam van de verrader');
  h.ok(/GESLOTEN/.test(bord()), 'het stembord is gesloten');
  const staat = rkStaat();
  h.ok(staat.ronde.onthuld && staat.geschiedenis.length === 1 && staat.geschiedenis[0].ontmaskerd === true, 'de ronde staat onthuld in de geschiedenis');

  // Dashboard na de onthulling en afblazen: een onthulde ronde valt niet af te blazen; een lopende ronde wel, zonder de verrader te tonen.
  h.ok(rotteKroketDashboard().fase === 'onthuld' && rotteKroketDashboard().rondes.length === 1 && rotteKroketDashboard().rondes[0].verraderNaam === bijnaam, 'dashboard: fase onthuld, de onthulde ronde staat in de lijst');
  h.ok(await voerDashboardActie('rotteKroketAfblazen') === 'Er loopt geen ronde.', 'afblazen zonder lopende ronde doet niets');
  rkBewaar({ ...staat, ronde: { ...staat.ronde, onthuld: false }, geschiedenis: [] });
  h.ok(rotteKroketDashboard().fase === 'stemming' && rotteKroketDashboard().stemmen === 3, 'dashboard: stemming met drie stemmen, zonder wie op wie');
  const postsVoor = h.posts.length;
  const uitAfblazen = await voerDashboardActie('rotteKroketAfblazen');
  const na = rkStaat();
  const dashNa = JSON.stringify(rotteKroketDashboard());
  h.ok(uitAfblazen === 'Ronde afgeblazen.' && na.ronde.afgeblazen === true && rotteKroketDashboard().fase === 'afgeblazen' && rotteKroketDashboard().stemmen === 0, 'afblazen zet de ronde op afgeblazen');
  h.ok(!dashNa.includes(`"${verrader}"`) && !dashNa.includes(bijnaam) && na.geschiedenis.length === 0, 'na afblazen toont het dashboard de verrader niet en blijft de geschiedenis ongewijzigd');
  const afPosts = h.posts.slice(postsVoor);
  h.ok(afPosts.length === 1 && !JSON.stringify(afPosts).includes(bijnaam) && !JSON.stringify(afPosts).includes(verrader), 'afblazen post één regel zonder naam');
  h.ok(/GESLOTEN/.test(bord()) && scores[a] === h.lees('scores.json')[a], 'het stembord sluit en er worden geen punten geboekt');
});
