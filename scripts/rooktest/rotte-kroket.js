// Rooktest: De Rotte Kroket, met een vaste klok per tik. Run: `node scripts/rooktest/rotte-kroket.js`.
// Ronde 1 (7-10 dec 2026): trekking, Home-kaart, sabotages met hun meldingen, aanwijzingen, stembord, stemmen,
// de geheimhoudingsproef net vóór 15:00 en de onthulling. Ronde 2 (21-24 dec): de verrader op vakantie.
// Ronde 3 (4-7 jan 2027): downtime, de verrader ontsnapt. 18 jan: te weinig leden, geen ronde. Ronde 4 (1-4 feb):
// afgeblazen terwijl de bordpost onderweg is. Ronde 1 laat ook een bordpost en de onthullingspost één keer mislukken.
// Het weekritme: trekking dinsdag, aanwijzingen wo 11:05 en do 09:05, stembord do 09:10, onthulling do 15:00.
'use strict';
const util = require('util');
const harnas = require('./harnas.js');
const { amsDelen, amsMoment, doelGehaald } = require('../../lib/rottekroket.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');

const LEDEN = ['UA', 'UB', 'UC', 'UD']; // actief op maandag; UE en UF niet, dus geen verdachten
// Bijnamen die nergens anders voorkomen: een treffer in de lekscan is dan altijd de verrader zelf.
const BIJNAMEN = { UA: 'Zompelbaard', UB: 'Knarsmuts', UC: 'Pruttelpiet', UD: 'Walmwachter' };

// Alles wat op de console komt, vanaf de start: de lekscan leest het terug.
const logRegels = [];
for (const soort of ['log', 'warn', 'error']) {
  const echt = console[soort].bind(console);
  console[soort] = (...args) => { logRegels.push(util.format(...args)); echt(...args); };
}

harnas(async (h) => {
  const { rotteKroketTik, rkStaat, rkBewaar, saveInstellingen } = h.index;
  const tik = (dag, uur, minuut) => rotteKroketTik(h.client, { nu: amsMoment(dag, uur, minuut) });
  const stemKeuze = (id) => ({ rk_stem: { rk_stem_keuze: { selected_option: { value: id } } } });
  const bord = () => h.updates.filter((u) => /STEMBORD/.test(u.text || '')).at(-1)?.text || '';
  // Wie op dat moment actief is; de rest deed al weken niets. Zo is die geen verdachte, en heeft niemand een lege
  // klok die de opstart vult (en daarna met alle namen in de log terugzoekt).
  const activiteit = (actief, ms) => h.schrijf('activiteit.json', Object.fromEntries(['UA', 'UB', 'UC', 'UD', 'UE', 'UF']
    .map((id) => [id, { laatsteBericht: actief.includes(id) ? ms : amsMoment('2026-10-01', 10, 0) }])));
  saveInstellingen({ rotteKroket: true, rotteKroketAnker: '2026-12-07', stilModus: false, alleenTestkanaal: false });
  const members = h.lees('members.json');
  for (const [id, naam] of Object.entries(BIJNAMEN)) members[id] = { ...members[id], naam, bijnaam: naam, voornaam: naam.toLowerCase() };
  h.schrijf('members.json', members);
  // Het wereldbord noemt titeldragers, de profeet (die de opstart kroont) en de grootste seizoensbijdragers:
  // in deze test alleen wie de vijand aanvalt.
  h.schrijf('titels.json', {});
  h.schrijf('profeet.json', {});
  h.schrijf('seizoen.json', { ...h.lees('seizoen.json'), bijdragen: {} });
  activiteit(LEDEN, amsMoment('2026-12-07', 10, 0));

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
  // De lekscan kijkt naar alles vanaf hier: vóór de trekking is er niemand om te verraden.
  h.schrijf('weekgebeurtenissen.json', { weekStart: getMondayOfWeek(), events: [] });
  const vanaf = { posts: h.posts.length, updates: h.updates.length, ephemeral: h.ephemeral.length, views: h.views.length, log: logRegels.length };
  // UC en UD deden vrijdag nog iets (verdacht), maar vandaag niet: de pool telt dus twee.
  activiteit(LEDEN, amsMoment('2026-12-04', 10, 0));
  h.schrijf('activiteit.json', { ...h.lees('activiteit.json'), UA: { laatsteBericht: amsMoment('2026-12-07', 10, 0) }, UB: { laatsteBericht: amsMoment('2026-12-07', 10, 0) } });
  const trek2 = await opMaandag('rotteKroketTrek');
  activiteit(LEDEN, amsMoment('2026-12-07', 10, 0));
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

  // De verrader opent zijn Home (om te saboteren): de log noemt dan geen naam.
  const regels0 = logRegels.length;
  await h.gebeurtenis('app_home_opened', { user: verrader, tab: 'home' });
  h.ok(logRegels.slice(regels0).includes('🏠 App Home geopend door een lid'), 'tijdens de ronde logt het openen van een Home geen naam');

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

  // Donderdag 09:05 de tweede aanwijzing, 09:10 het stembord.
  h.ok((await tik('2026-12-10', 9, 0)).length === 0, 'donderdag 09:00: nog niets');
  const pAanwijzing = h.posts.length;
  h.ok(JSON.stringify(await tik('2026-12-10', 9, 5)) === '["aanwijzing"]' && rkStaat().ronde.aanwijzingen.length === 2, 'donderdag 09:05: de tweede aanwijzing');
  h.ok(h.posts.slice(pAanwijzing).some((p) => /Zo meteen gaat het stembord open/.test(p.text || '')), 'de tweede aanwijzing kondigt het stembord aan');
  // De eerste bordpost mislukt (Slack hapert): het bord staat weer op null en de volgende tik post het, één keer.
  const faalEenKeer = (re) => { let gefaald = false; h.schakel.faalPost = (args) => !gefaald && re.test(args.text || '') && (gefaald = true); };
  const borden = () => h.posts.filter((p) => /HET STEMBORD/.test(p.text || '')).length;
  faalEenKeer(/HET STEMBORD/);
  h.ok(JSON.stringify(await tik('2026-12-10', 9, 10)) === '[]' && rkStaat().ronde.stembord === null && borden() === 0, 'donderdag 09:10: de bordpost mislukt, het bord staat weer op null');
  h.ok(JSON.stringify(await tik('2026-12-10', 9, 15)) === '["stembord"]' && borden() === 1, 'donderdag 09:15: de volgende tik post het stembord, één keer');
  h.ok(!!rkStaat().ronde.stembord?.ts, 'het stembord heeft zijn ts');
  h.ok((await tik('2026-12-10', 9, 20)).length === 0 && borden() === 1, 'daarna geen tweede bord');
  h.schakel.faalPost = false;

  // Donderdag 09:30: ranzig vet, gemeld om 10:00. Daarna doet de eerstvolgende aanval 0 schade, met wapen in de hand en HP onaangeroerd; de daaropvolgende doet weer schade.
  // Ranzig vet kan alleen als er een weekvijand rondwaart: zet hem zelf neer, niet afhankelijk van wat de opstart deed.
  h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: { [a]: { inHand: 'vetbom' }, [b]: { inHand: 'vetbom' } } });
  h.ok(rkSaboteer(verrader, 'ranzig', { nu: amsMoment('2026-12-10', 9, 30) })?.ok, 'donderdag 09:30: ranzig vet vastgelegd');
  const donderdag = await tik('2026-12-10', 10, 0);
  h.ok(JSON.stringify(donderdag) === '["melding"]' && rkStaat().ronde.ranzigVet === true, 'donderdag 10:00: de melding, het vet ligt klaar');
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
  const ranzigMelding = h.posts.slice(ranzigPosts).filter((p) => /ranzig/i.test(p.text || ''));
  const slachtofferNaam = h.lees('members.json')[slachtoffer].bijnaam;
  h.ok(ranzigMelding.length === 1 && /HET VET WAS RANZIG/.test(ranzigMelding[0].text) && !/<@|\d{1,2}:\d{2}/.test(ranzigMelding[0].text)
    && !ranzigMelding[0].text.includes(bijnaam) && !ranzigMelding[0].text.includes(slachtofferNaam),
    'de ranzige aanval meldt het kanaal één keer, zonder aanvaller, verrader of tijdstip');
  const nogEen = await h.index.voerBamischijfAanval(h.client, c, false);
  h.ok(/deed −\d+ HP|miste/.test(nogEen.tekst) && !/ranzig/.test(nogEen.tekst) && h.lees('bamischijf.json').strijders[c].schade >= 0, 'de volgende aanval is weer gewoon');

  // Een gele kaart via de bestaande stemming komt in de ronde (ook de lijst van geleKaarten blijft los van de verrader).
  h.schrijf('geleKaarten.json', {}); h.schrijf('verbanning.json', {}); h.schakel.reacties = [{ name: 'large_yellow_square', users: LEDEN.filter((id) => id !== b).slice(0, 2) }];
  await h.index.startGeleKaartPoll(h.client, b, a, 'voor de test', 'CKANAAL');
  h.schrijf('gelekaartpoll.json', { ...h.lees('gelekaartpoll.json'), godStem: 'terecht', sluitTs: Date.now() - 1 });
  await h.index.sluitGeleKaartPoll(h.client, { rng: () => 0.9 });
  h.ok(h.lees('gelekaartpoll.json').uitkomst === 'terecht' && rkStaat().ronde.geleKaarten.includes(b), `een gele kaart via de stemming staat in ronde.geleKaarten (${JSON.stringify(rkStaat().ronde.geleKaarten)})`);
  h.schrijf('verbanning.json', {}); h.schakel.reacties = [];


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
  h.ok((await tik('2026-12-10', 14, 55)).length === 0 && rkStaat().ronde.aanwijzingen.length === 2 && rkStaat().ronde.sabotages.length === 3,
    'donderdag 14:55, na twee aanwijzingen en drie sabotages: nog geen onthulling');

  // De geheimhoudingsproef: alles wat een ander dan de verrader sinds de trekking kon zien of lezen.
  // Drie plekken noemen hem terecht en gaan er hier uit: de stemmodal (alle verdachten behalve de kiezer,
  // hierboven getoetst), de handdrukknoppen in de Home (elk ander lid, do 17:00 tot zo 23:00 op de echte
  // klok) en de stembevestiging aan wie op hem stemde (diens eigen keuze).
  // views.open legt geen gebruiker vast; de verrader opent in deze ronde geen venster.
  const stemmen = rkStaat().ronde.stemmen;
  const zonderLedenlijst = (_, v) => (v?.block_id === 'rk_stem' || /^handdruk_/.test(v?.action_id || '') ? undefined : v);
  const leesOf = (f) => { try { return h.lees(f); } catch (_) { return null; } };
  const zichtbaar = [
    ...h.posts.slice(vanaf.posts).map((p) => ['post', JSON.stringify(p)]),
    ...h.updates.slice(vanaf.updates).map((u) => ['update', JSON.stringify(u)]),
    ...h.ephemeral.slice(vanaf.ephemeral).filter((e) => e.user !== verrader)
      .map((e) => ['ephemeral', stemmen[e.user] === verrader ? e.text.replace(`u wijst *${bijnaam}* aan`, '') : e.text]),
    ...h.views.slice(vanaf.views).filter((v) => !(v.fn === 'publish' && v.args.user_id === verrader))
      .map((v) => [`views.${v.fn}`, JSON.stringify(v.args, zonderLedenlijst)]),
    ...logRegels.slice(vanaf.log).filter((r) => !/^[✔✖] /.test(r)).map((r) => ['console', r]), // zonder de regels van h.ok zelf
    ['weekgebeurtenissen.json', JSON.stringify(h.lees('weekgebeurtenissen.json'))],
    ['auditlog.json', JSON.stringify(leesOf('auditlog.json'))],
    ['dashboard', JSON.stringify(rotteKroketDashboard())],
  ];
  const plekVan = (tekst) => [new RegExp(`\\b${verrader}\\b`), new RegExp(`\\b${bijnaam}\\b`, 'i')].map((re) => tekst.search(re)).find((i) => i >= 0);
  const lekken = zichtbaar.filter(([, tekst]) => plekVan(tekst) !== undefined)
    .map(([bron, tekst]) => `${bron}: …${tekst.slice(Math.max(0, plekVan(tekst) - 80), plekVan(tekst) + 40)}…`);
  const elkeBron = ['post', 'update', 'ephemeral', 'views.publish', 'views.open', 'console'].every((b) => zichtbaar.some(([x]) => x === b));
  h.ok(elkeBron && lekken.length === 0,
    `geheimhouding: ${zichtbaar.length} sporen van elke soort, geen noemt de verrader${lekken.length ? `\n  ${lekken.join('\n  ')}` : ''}`);

  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, id === verrader ? 3 : 10])));
  h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
  // De onthullingspost mislukt: punten en roem zijn geboekt, de tekst ligt in de ronde, en de volgende tik post hem.
  const onthullingen = () => h.posts.filter((p) => /ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/.test(p.text || '')).length;
  faalEenKeer(/ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/);
  h.ok((await tik('2026-12-10', 15, 0)).includes('onthulling') && onthullingen() === 0 && rkStaat().ronde.onthuld === true && rkStaat().ronde.onthullingGepost === false,
    'donderdag 15:00: onthulling geboekt, maar de post mislukt');
  const roem = h.lees('roem.json');
  h.ok(roem[a] === 53 && roem[b] === 53 && roem[c] === 50 && roem[verrader] === 50,
    `roem: goede stemmers +3, verloren punten kosten geen roem (${JSON.stringify(roem)})`);
  const scores = h.lees('scores.json');
  h.ok(scores[a] === 13 && scores[b] === 13 && scores[c] === 10 && scores[verrader] === 0,
    `goede stemmers +3, de verrader -3 (geklemd op 0), de rest niets (${JSON.stringify(scores)})`);
  h.ok(JSON.stringify(await tik('2026-12-10', 15, 5)) === '["onthullingPost"]' && onthullingen() === 1 && rkStaat().ronde.onthullingGepost === true,
    'donderdag 15:05: de volgende tik post de onthulling, één keer');
  h.ok(JSON.stringify(h.lees('scores.json')) === JSON.stringify(scores) && JSON.stringify(h.lees('roem.json')) === JSON.stringify(roem),
    'het opnieuw posten boekt geen punten en geen roem');
  h.ok((await tik('2026-12-10', 15, 10)).length === 0 && onthullingen() === 1, 'geen tweede onthulling');
  h.schakel.faalPost = false;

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
  h.ok(Object.keys(rotteKroketDashboard().rondes[0]).sort().join() === 'doel,doelGehaald,maandag,ontmaskerd,uitgesloten,verraderNaam',
    `dashboard: een onthulde ronde toont geen stemmen en geen sabotages (${Object.keys(rotteKroketDashboard().rondes[0])})`);
  h.ok(await voerDashboardActie('rotteKroketAfblazen') === 'Er loopt geen ronde.', 'afblazen zonder lopende ronde doet niets');
  rkBewaar({ ...staat, ronde: { ...staat.ronde, onthuld: false }, geschiedenis: [] });
  h.ok(rotteKroketDashboard().fase === 'stemming' && rotteKroketDashboard().stemmen === 3, 'dashboard: stemming met drie stemmen, zonder wie op wie');
  const postsVoor = h.posts.length;
  const uitAfblazen = await voerDashboardActie('rotteKroketAfblazen');
  const na = rkStaat();
  const dashNa = JSON.stringify(rotteKroketDashboard());
  h.ok(uitAfblazen === 'Ronde afgeblazen.' && na.ronde.afgeblazen === true && rotteKroketDashboard().fase === 'afgeblazen' && rotteKroketDashboard().stemmen === 0, 'afblazen zet de ronde op afgeblazen');
  h.ok(!dashNa.includes(`"${verrader}"`) && !dashNa.includes(bijnaam) && na.geschiedenis.length === 0, 'na afblazen toont het dashboard de verrader niet en blijft de geschiedenis ongewijzigd');
  h.ok(staat.telling[verrader] === 1 && na.telling[verrader] === 0, `afblazen zet de telling van de verrader terug (${staat.telling[verrader]} -> ${na.telling[verrader]})`);
  const afPosts = h.posts.slice(postsVoor);
  h.ok(afPosts.length === 1 && !JSON.stringify(afPosts).includes(bijnaam) && !JSON.stringify(afPosts).includes(verrader), 'afblazen post één regel zonder naam');
  h.ok(/GESLOTEN/.test(bord()) && scores[a] === h.lees('scores.json')[a], 'het stembord sluit en er worden geen punten geboekt');

  // Buiten een ronde noemt dezelfde log de naam wel.
  const regels1 = logRegels.length;
  await h.gebeurtenis('app_home_opened', { user: a, tab: 'home' });
  h.ok(logRegels.slice(regels1).includes(`🏠 App Home geopend door ${BIJNAMEN[a]}`), 'buiten een ronde logt het openen van een Home de naam');

  // Elke volgende ronde begint schoon: niets uit een eerdere ronde telt mee. De klok trekt (dinsdag 11:02), niet het dashboard.
  const onthulling = /ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/;
  const nieuweRonde = async (maandag) => {
    const dinsdag = amsDelen(amsMoment(maandag, 12, 0) + 86_400_000).dag;
    rkBewaar({ telling: {}, overgeslagen: null, ronde: null, geschiedenis: [] });
    activiteit(LEDEN, amsMoment(dinsdag, 10, 0));
    h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
    h.schrijf('verbanning.json', {});
    h.schrijf('titels.json', {});
    h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: {} });
    const p = h.posts.length;
    h.ok((await tik(maandag, 11, 2)).length === 0 && !rkStaat().ronde, `${maandag} 11:02: op maandag trekt de klok niet`);
    const uit = await tik(dinsdag, 11, 2);
    const r = rkStaat().ronde;
    h.ok(uit.includes('trekking') && r?.maandag === maandag && r.handmatig === false && h.posts.slice(p).some((x) => /ROTTE KROKET IS OPGESTAAN/.test(x.text || '')),
      `${dinsdag} 11:02: de klok trekt een verrader en kondigt de ronde aan`);
    return r;
  };

  // ── Ronde 2 (21-24 dec): de verrader gaat woensdag op vakantie. Een tie bij de stemming: zonder vakantie was hij ontsnapt. ──
  const { verrader: v2 } = await nieuweRonde('2026-12-21');
  const [a2, b2] = LEDEN.filter((id) => id !== v2);
  const act2 = h.lees('activiteit.json');
  h.schrijf('activiteit.json', { ...act2, [v2]: { ...act2[v2], afwezigTot: Date.now() + 3_600_000 } }); // isAfwezig leest de echte klok
  const p2 = h.posts.length;
  await h.klik('rk_sabotage_greep', v2);
  const home2 = h.views.filter((v) => v.fn === 'publish' && v.args.user_id === v2).at(-1);
  h.ok(JSON.stringify(home2?.args.view.blocks || '').includes('in het oog') && rkStaat().ronde.sabotages.length === 0 && !h.posts.slice(p2).some((p) => /WAS HIER/.test(p.text || '')),
    'op vakantie wordt een sabotageklik geweigerd');
  h.ok((await tik('2026-12-24', 9, 10)).includes('stembord') && rkStaat().ronde.uitgesloten === true, 'donderdag 09:10: stembord, de verrader is uitgesloten');
  // Terug van vakantie blijft hij buitenspel: geen sabotage, en alleen zijn eigen kaart zegt het, in één regel.
  const act2b = h.lees('activiteit.json');
  h.schrijf('activiteit.json', { ...act2b, [v2]: { ...act2b[v2], afwezigTot: 0 } });
  await h.klik('rk_sabotage_greep', v2);
  const home2b = h.views.filter((v) => v.fn === 'publish' && v.args.user_id === v2).at(-1);
  h.ok(JSON.stringify(home2b?.args.view.blocks || '').includes('buitenspel') && rkStaat().ronde.sabotages.length === 0, 'terug van vakantie saboteert de uitgesloten verrader niet');
  h.ok(kaart(v2).includes('buitenspel') && !kaart(v2).includes('rk_sabotage_') && !kaart(a2).includes('buitenspel'), 'alleen de kaart van de uitgesloten verrader zegt dat hij buitenspel staat');
  h.ok(await h.verstuur('modal_rk_stem', a2, stemKeuze(v2)) === undefined && await h.verstuur('modal_rk_stem', b2, stemKeuze(a2)) === undefined, 'een stem op de verrader en een op een ander');
  h.ok((await tik('2026-12-24', 15, 0)).includes('onthulling'), 'donderdag 24 dec 15:00: onthulling');
  const s2 = h.lees('scores.json');
  const post2 = h.posts.filter((p) => onthulling.test(p.text || '')).at(-1)?.text || '';
  h.ok(s2[a2] === 13 && LEDEN.every((id) => id === a2 || s2[id] === 10), `vakantie: de goede stemmer +3, de verrader 0 (${JSON.stringify(s2)})`);
  h.ok(/ONTSNAPT/.test(post2) && /niet uitspelen/.test(post2) && !h.lees('titels.json').meesterverrader, 'vakantie: ontsnapt, maar zonder titel');

  // ── Ronde 3 (4-7 jan 2027): de bot ligt donderdag plat. Niemand stemde, dus de verrader ontsnapt. ──
  const r3 = await nieuweRonde('2027-01-04');
  const v3 = r3.verrader;
  // Elk doel is gehaald: de vijand leeft, niemand offert, en een ander kreeg een gele kaart (het echte pad zit in ronde 1).
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, geleKaarten: [LEDEN.find((id) => id !== v3)] } });
  const gehaald = doelGehaald(r3.doel, { vijandVerslagen: false, offersAnderen: 0, geleKaartenAnderen: 1 });
  const p3 = h.posts.length;
  h.ok((await tik('2027-01-11', 9, 0)).includes('onthulling'), 'maandag 11 jan 09:00: de gemiste onthulling volgt alsnog');
  h.ok((await tik('2027-01-11', 9, 5)).length === 0, 'de volgende tik onthult niet nog eens');
  const post3 = h.posts.slice(p3).filter((p) => onthulling.test(p.text || ''));
  const tekst3 = post3[0]?.text || '';
  h.ok(post3.length === 1 && /ONTSNAPT/.test(tekst3) && tekst3.includes(BIJNAMEN[v3]) && /niemand stemde/.test(tekst3), 'precies één onthulling: ontsnapt, met naam');
  h.ok(gehaald && rkStaat().geschiedenis.at(-1)?.doelGehaald === true && /\*Gehaald\.\*/.test(tekst3), `het doel (${r3.doel}) is gehaald`);
  h.ok(h.lees('scores.json')[v3] === 10 + 10 + 5, `ontsnapt met doel: +10 en +5 (${h.lees('scores.json')[v3]})`);
  h.ok(h.lees('titels.json').meesterverrader?.houderId === v3 && h.posts.slice(p3).some((p) => /Meesterverrader/.test(p.text || '')), 'de ontsnapte verrader krijgt de titel Meesterverrader');

  // ── 18 jan 2027: een rondeweek met maar twee actieve leden. Geen trekking; dinsdag 17:00 één regel, ook na een tweede tik. ──
  rkBewaar({ telling: {}, overgeslagen: null, ronde: null, geschiedenis: [] });
  activiteit(['UA', 'UB'], amsMoment('2027-01-18', 10, 0));
  const p4 = h.posts.length;
  const geenRonde = () => h.posts.slice(p4).filter((p) => (p.text || '').includes('Deze week sluipt er geen Rotte Kroket rond')).length;
  for (const [dag, uur, min] of [['2027-01-18', 11, 2], ['2027-01-19', 11, 2], ['2027-01-19', 16, 55]]) await tik(dag, uur, min);
  h.ok(!rkStaat().ronde && geenRonde() === 0, 'twee actieve leden: geen trekking, en vóór dinsdag 17:00 nog geen regel');
  await tik('2027-01-19', 17, 0);
  h.ok(geenRonde() === 1, 'dinsdag 17:00: één regel dat er geen ronde is');
  await tik('2027-01-19', 17, 5);
  await tik('2027-01-20', 11, 5);
  h.ok(geenRonde() === 1 && h.posts.slice(p4).filter((p) => /🥀/.test(p.text || '')).length === 1, 'een tweede tik meldt het niet opnieuw');
  const handNaGeenRonde = await h.index.voerTrekkingUit(h.client, { handmatig: true, nu: amsMoment('2027-01-20', 11, 30) });
  h.ok(!handNaGeenRonde.ok && /geen ronde/.test(handNaGeenRonde.reden) && !rkStaat().ronde, `na "geen ronde" ook geen trekking met de hand (${handNaGeenRonde.reden})`);

  // ── Ronde 4 (1-4 feb 2027): de ronde wordt afgeblazen terwijl de bordpost onderweg is. Het bord sluit alsnog. ──
  await nieuweRonde('2027-02-01');
  let afblazen = null;
  h.schakel.faalPost = (args) => { if (!afblazen && /HET STEMBORD/.test(args.text || '')) afblazen = h.index.rotteKroketAfblazen(h.client); return false; };
  const uit4 = await tik('2027-02-04', 9, 10);
  await afblazen;
  h.schakel.faalPost = false;
  const bord4 = rkStaat().ronde.stembord;
  const laatste4 = h.updates.filter((u) => u.ts === bord4?.ts).at(-1);
  h.ok(uit4.includes('stembord') && rkStaat().ronde.afgeblazen === true && !!bord4?.ts && /GESLOTEN/.test(laatste4?.text || ''),
    'afgeblazen tijdens de bordpost: het bord krijgt zijn ts en sluit alsnog');
});
