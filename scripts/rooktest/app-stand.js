// Rooktest: de stand van De Tempel 2.0 (GET /app/api/stand) uit de echte bot. appStand(userId) vult lib/appstand.js
// met de delen die de Home al gebruikt. De stand noemt nooit de Verborgen Hand, de verrader van de Rotte Kroket of de
// fortuincode, ook niet aan het lid zelf (spec §9). Alleen de beheerder ziet de beheerregels uit het register.
// Run: `node scripts/rooktest/app-stand.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { TOEGESTAAN } = require('../../lib/appstand.js');

// Een bestaand commando als nep-fortuincode: de stand moet het dan weglaten, zoals de kroketprompts.
const FORTUIN = 'zondebok';

harnas(async (h) => {
  const { appStand, alleCommandos, geheimeCommandos, dagSleutel, rkStaat, rkBewaar, bouwAppHomeBlocks, bouwAppHome2Blocks, OPPERKROKET_ID } = h.index;
  h.ok(typeof appStand === 'function' && typeof alleCommandos === 'function' && typeof geheimeCommandos === 'function',
    'appStand, alleCommandos en geheimeCommandos staan in de rooktest-export');

  const week = getMondayOfWeek();
  h.schrijf('instellingen.json', { weekendRust: false });
  h.schrijf('verbanning.json', {});
  // Een razende vijand (20 van 51) die voor de tweede week terug is en punten van UA in zijn buit heeft.
  h.schrijf('bamischijf.json', { actief: true, hp: 20, maxHp: 51, wrok: 1, strijders: { UA: { schade: 3, verloren: 2 }, UB: { schade: 2 } },
    vijand: { key: 'airfryer_kroket', naam: 'De Airfryer-Kroket' } });

  // ── De stand van UA ──
  const s = appStand('UA');
  h.ok(s.ik.id === 'UA' && s.ik.naam === 'Alfa', `ik is Alfa (${s.ik.naam})`);
  h.ok(s.leden.length === 6 && s.leden.every((l) => /^U[A-F]$/.test(l.id) && l.naam), `zes leden met naam (${s.leden.length})`);
  h.ok(Object.keys(s).every((k) => TOEGESTAAN.includes(k)), `alleen toegestane sleutels (${Object.keys(s).join(', ')})`);
  // De opstart boekt al punten (zakgeld, weekreset): vergelijk met scores.json zoals hij nu is.
  h.ok(s.ik.punten === h.lees('scores.json').UA && s.ik.roem === 19 && s.ik.van === 6 && Number.isInteger(s.ik.positie),
    `punten, roem, positie en van (${s.ik.punten}, ${s.ik.roem}, ${s.ik.positie}/${s.ik.van})`);
  h.ok(s.ik.rang === 'Paneerknecht' && s.ik.emoji === '🥩', `rang en emoji apart (${s.ik.emoji} ${s.ik.rang})`);
  h.ok(s.ik.volgende?.kort === 'Frituurridder' && s.ik.volgende.nog === 11, `roem tot de volgende rang (${JSON.stringify(s.ik.volgende)})`);
  h.ok(s.beurt.opdrachten.some((o) => o.wanneer === 'dag') && s.beurt.opdrachten.some((o) => o.wanneer === 'week')
    && s.beurt.opdrachten.every((o) => o.tekst && !o.tekst.includes('{') && Number.isFinite(o.doel) && Number.isFinite(o.beloning)),
  `opdrachten van vandaag en deze week, met tekst, doel en beloning (${s.beurt.opdrachten.length})`);
  const duel = s.beurt.acties.find((a) => a.action_id === 'open_duel');
  h.ok(duel?.tekst === '⚔️ Duelleren', `de actieknoppen met hun tekst (${s.beurt.acties.map((a) => a.action_id).join(', ')})`);
  h.ok(s.beurt.status.length > 0 && s.beurt.status.every((r) => typeof r === 'string'), `de inforegels als status (${s.beurt.status.length})`);
  h.ok(Array.isArray(s.beurt.deadlines), 'deadlines is een lijst');
  h.ok(s.vijand?.naam === 'De Airfryer-Kroket' && s.vijand.hp === 20 && s.vijand.maxHp === 51 && s.vijand.schade === 3
    && s.vijand.strijders === 2 && s.vijand.knoppen.some((k) => k.action_id === 'bamischijf_aanval'),
  `de weekvijand met hp, schade, strijders en knoppen (${JSON.stringify(s.vijand)})`);
  // ── R10: alles wat top_beurt en top_weekvijand van de Home tonen ──
  // Elke statusregel van een actieknop staat letterlijk op de kaart van Home 2.0.
  const home2 = JSON.stringify(bouwAppHome2Blocks('UA'));
  const inJson = (json, tekst) => json.includes(JSON.stringify(tekst).slice(1, -1));
  h.ok(s.beurt.acties.every((a) => typeof a.status === 'string'), 'elke actieknop heeft een statusregel (tekst)');
  h.ok(/^Nog \d+ duels? vandaag$/.test(duel?.status) && s.beurt.acties.find((a) => a.action_id === 'open_roof')?.status === 'Eén roof per week',
    `de statusregels van duel en roof (${duel?.status})`);
  const metStatus = s.beurt.acties.filter((a) => a.status);
  h.ok(metStatus.length > 0 && metStatus.every((a) => inJson(home2, a.status)), `de statusregels staan zo op de kaarten van Home 2.0 (${metStatus.length})`);
  h.ok(s.beurt.opdrachten.every((o) => ['', 'herkansing', 'vandaag niet haalbaar'].includes(o.noot)), 'elke opdracht heeft een noot (tekst)');
  // De boetedoening uit de biecht: een extra dag-opdracht na de andere, zoals in opdrachtRegelsCompact.
  const biecht = (voldaan) => h.schrijf('raadpleeg.json', { datum: dagSleutel(), heilige: null,
    leden: { UA: { biecht: { uitkomst: 'boete', boete: { actie: 'offer', tekst: 'breng een offer' }, voldaan } } } });
  const dagEnBoete = () => {
    const o = appStand('UA').beurt.opdrachten;
    const laatsteDag = o.filter((x) => x.wanneer === 'dag').at(-1);
    return { o, laatsteDag, opPlek: o.indexOf(laatsteDag) === o.findIndex((x) => x.wanneer === 'week') - 1 };
  };
  biecht(false);
  const open = dagEnBoete();
  h.ok(open.opPlek && JSON.stringify(open.laatsteDag) === JSON.stringify({ tekst: 'Boetedoening: breng een offer', nu: 0, doel: 1, beloning: 1, klaar: false, wanneer: 'dag', noot: '' }),
    `de boetedoening is de laatste dag-opdracht (${JSON.stringify(open.laatsteDag)})`);
  biecht(true);
  const voldaan = dagEnBoete().laatsteDag;
  h.ok(voldaan.tekst === 'Boetedoening: breng een offer' && voldaan.klaar === true && voldaan.nu === 1, 'een voldane boetedoening is klaar');
  h.schrijf('raadpleeg.json', { datum: dagSleutel(), heilige: null, leden: {} });
  h.ok(!appStand('UA').beurt.opdrachten.some((o) => o.tekst.startsWith('Boetedoening')), 'zonder boete geen boetedoening');
  // De weekvijand: de extra regels en razend, zoals de sectie WEEKVIJAND van de klassieke Home ze toont.
  const vijandBlok = JSON.stringify(bouwAppHomeBlocks('UA').filter((b) => /^top_weekvijand_/.test(b.block_id || '')));
  h.ok(s.vijand.regels.some((r) => r.includes('In zijn buit: 2')) && s.vijand.regels.some((r) => r.includes('Voor de 2e week terug')),
    `de vijand heeft zijn extra regels (${JSON.stringify(s.vijand.regels)})`);
  h.ok(s.vijand.regels.every((r) => inJson(vijandBlok, r)), 'elke extra regel staat zo in de Home');
  h.ok(s.vijand.razend === true && vijandBlok.includes('😡 razend'), 'razend, net als in de Home');
  // Het seizoen: de week en de eigen bijdrage, zoals het seizoensblok van de Home ze toont.
  const sz = h.lees('seizoen.json');
  h.ok(s.seizoen.week === sz.fase && s.seizoen.bijdrage === (sz.bijdragen?.UA || 0) && s.seizoen.bijdrage > 0,
    `seizoen: week ${s.seizoen.week} en bijdrage ${s.seizoen.bijdrage}`);

  h.ok(s.vandaag.length >= 1 && s.vandaag.length <= 4 && s.vandaag.every((r) => !r.includes('VANDAAG') && !r.startsWith('>')),
    `vandaag: één tot vier losse regels (${JSON.stringify(s.vandaag)})`);
  // Een drukke dag: een licht tribunaal en de Hete Kroket bij UA. Elke regel van VANDAAG wordt een eigen regel.
  const nu = Date.now();
  const MIN = 60_000;
  h.schrijf('regie.json', { schatkist: 0, effecten: [], log: [], zaak: { id: `zaak-${nu}`, doel: 'UB', grond: 'kaarten', stemmen: {}, sluitTs: nu + 30 * MIN },
    verrassing: { id: 'hete_kroket', start: nu, tot: nu + 90 * MIN, kanaal: 'CKANAAL', ts: null, data: { houder: 'UA', deadline: nu + 30 * MIN, einde: nu + 90 * MIN, doorgaven: [] } } });
  const druk = appStand('UA');
  h.ok(druk.vandaag.length === 2 && druk.vandaag[0].startsWith('🔥') && druk.vandaag[1].startsWith('⚖️'),
    `vandaag: twee losse regels zonder citaatteken (${JSON.stringify(druk.vandaag)})`);
  const hete = druk.beurt.deadlines.find((x) => x.knoppen.some((k) => k.action_id === 'regie_hete_kroket'));
  h.ok(hete && hete.tekst.includes('Hete Kroket') && hete.knoppen[0].value === 'hete', 'een deadline met tekst en knop, de value gaat mee');
  h.schrijf('regie.json', { schatkist: 0, zaak: null, effecten: [], log: [], verrassing: null });
  h.ok(s.seizoen?.naam === 'De Grote Verkilling' && s.seizoen.voortgang > 0 && s.seizoen.voortgang < 1 && typeof s.seizoen.fase === 'string',
    `het seizoen (${JSON.stringify(s.seizoen)})`);
  h.ok(s.titels.length > 1 && s.titels.every((t) => t.naam && t.emoji && t.behaald === false), 'alle titels, geen behaald door UA');
  h.ok(appStand('UD').titels.some((t) => t.naam === 'Slachter der Weekvijand' && t.behaald), 'UD heeft de Slachter behaald');

  // ── Commando's ──
  const woorden = s.commandos.map((c) => c.woord);
  h.ok(['duel', 'eer', 'offer'].every((w) => woorden.includes(w)), 'commandos bevat duel, eer en offer');
  h.ok(new Set(woorden).size === woorden.length, 'geen dubbele woorden');
  h.ok(s.commandos.every((c) => /^[a-z]/.test(c.woord) && !c.gebruik.startsWith('/kroketgod') && c.gebruik.split(' ')[0] === c.woord),
    'elk woord is het eerste woord van zijn gebruik, zonder /kroketgod');
  const beheer = geheimeCommandos('UA').filter((i) => i.cmd && i.admin === true).map((i) => i.cmd);
  h.ok(beheer.length > 0, `controle: het register heeft beheerregels (${beheer.length})`);
  h.ok(s.rollen.beheerder === false && !s.commandos.some((c) => beheer.includes(c.gebruik)), 'UA is geen beheerder en ziet geen beheerregel');
  h.ok(woorden.includes('missie'), 'missie (voor iedereen) blijft, ook al is missie starten een beheerregel');
  const baas = appStand(OPPERKROKET_ID);
  h.ok(baas.rollen.beheerder === true && beheer.every((b) => baas.commandos.some((c) => c.gebruik === b || c.woord === b.split(' ')[0])),
    'de beheerder ziet de beheerregels');

  // ── Rollen, op de manier van de handlers ──
  h.ok(Object.values(s.rollen).every((v) => v === false), `UA heeft geen rol (${JSON.stringify(s.rollen)})`);
  h.schrijf('zwartekorst.json', { weekStart: week, houderId: 'UB', bedeGebruikt: false });
  h.schrijf('profeet.json', { userId: 'UC', weekStart: week });
  h.schrijf('roem.json', { ...h.lees('roem.json'), UE: 150 });
  h.ok(appStand('UB').rollen.zwarteKorst === true, 'UB draagt de Zwarte Korst');
  h.ok(appStand('UC').rollen.profeet === true, 'UC is de Profeet van de Week');
  const ue = appStand('UE');
  h.ok(ue.rollen.opperkroket === true && ue.rollen.beheerder === false && !ue.commandos.some((c) => beheer.includes(c.gebruik)),
    'UE heeft de rang Opperkroket (decreet), maar is geen beheerder en ziet geen beheerregel');
  // R27: op een zegendag mag ieder lid één keer zegenen (mag.dagZegen), zoals de zegen-handler toetst.
  h.ok(appStand('UA').mag.dagZegen === false, 'zonder zegendag is mag.dagZegen onwaar');
  const zegendag = (gezegend) => h.schrijf('regie.json', { schatkist: 0, zaak: null, log: [], verrassing: null,
    effecten: [{ id: 'zegendag', soort: 'zegendag', tot: Date.now() + 3_600_000, data: { gezegend } }] });
  zegendag([]);
  h.ok(appStand('UA').mag.dagZegen === true && appStand('UA').rollen.profeet === false, 'op een zegendag mag UA zegenen, zonder profeet te zijn');
  zegendag(['UA']);
  h.ok(appStand('UA').mag.dagZegen === false && appStand('UB').mag.dagZegen === true, 'wie al gezegend heeft mag niet meer, een ander wel');
  zegendag([]);
  h.schrijf('verbanning.json', { UF: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  h.ok(appStand('UF').mag.dagZegen === false && appStand('UD').mag.dagZegen === true, 'een verbannen lid mag op een zegendag niet zegenen (UF), een ander wel (UD)');
  h.schrijf('verbanning.json', {});
  h.schrijf('regie.json', { schatkist: 0, zaak: null, effecten: [], log: [], verrassing: null });
  h.schrijf('verbanning.json', { UF: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const uf = appStand('UF');
  h.ok(uf.beurt.acties.length === 0 && uf.beurt.opdrachten.length === 0 && uf.vijand.knoppen.length === 0,
    'een verbannen lid krijgt geen beurt en geen aanvalsknoppen, zoals in de Home');
  h.schrijf('verbanning.json', {});

  // ── Geheime rollen: UA wordt de Verborgen Hand én de verrader ──
  const vast = Date.now();
  const echteNu = Date.now;
  const standOpVastMoment = (id) => { Date.now = () => vast; try { return JSON.stringify(appStand(id)); } finally { Date.now = echteNu; } };
  const voor = standOpVastMoment('UA');
  h.schrijf('verborgenhand.json', { datum: dagSleutel(), userId: 'UA', vorige: null, telling: {}, keuze: null, uitnodigingen: 0, laatsteUitnodiging: 0 });
  rkBewaar({ ...rkStaat(), ronde: { verrader: 'UA', verdachten: ['UA', 'UB', 'UC', 'UD'], doel: 'gele-kaart', sabotages: [], aanwijzingen: [], stembord: null } });
  const home = JSON.stringify(bouwAppHomeBlocks('UA'));
  h.ok(home.includes('verborgenhand_open') && home.includes('u bent de Rotte Kroket'), 'controle: de eigen Home toont het perkament en de verrader');
  const na = standOpVastMoment('UA');
  h.ok(na === voor, 'de stand van UA verandert niet als UA de Verborgen Hand en de verrader is');
  // Zonder de titellijst: die is openbaar en voor ieder lid gelijk, en heeft een titel "Meesterverrader".
  const zonderTitels = JSON.stringify({ ...JSON.parse(na), titels: [] }).toLowerCase();
  h.ok(JSON.stringify(JSON.parse(na).titels.map((t) => t.naam)) === JSON.stringify(appStand('UB').titels.map((t) => t.naam)),
    'de titellijst is voor ieder lid dezelfde (openbaar)');
  for (const w of ['verborgen', 'perkament', 'verrader', 'rk_sabotage', 'Rotte Kroket']) h.ok(!zonderTitels.includes(w.toLowerCase()), `de stand bevat niet "${w}"`);

  // ── De fortuincode ──
  h.ok(geheimeCommandos('UA').some((i) => i.cmd === FORTUIN), `controle: ${FORTUIN} staat in het register`);
  h.ok(!na.includes(FORTUIN), 'de fortuincode staat niet in de stand');

  // ── Geheime rollen in de app (eindreview I1): UA is nog steeds de Verborgen Hand én de verrader. Hun knoppen staan
  // alleen in "Ook vandaag" van Vandaag, nooit als kaart in Spelen (de tab die leden aan elkaar laten zien). ──
  // De sabotageknoppen staan er alleen in de week van de ronde, van maandag tot donderdag 14:00 (magSaboteren leest
  // Date.now): de Home wordt gebouwd met de klok op maandag 10:00 van deze week, en de ronde hoort bij die week.
  {
    const Vandaag = require('../../app/vandaag.js');
    const Spelen = require('../../app/spelen.js');
    const { sleutelsVanBlokken, homeElementen } = require('../../app/acties.js');
    const { tempelNaarHtml } = require('../../app/tempellaag.js');
    const { bedieningVanHtml } = require('../../lib/apppariteit.js');
    const { esc } = require('../../app/opmaak.js');
    const { amsMoment, maandagVan } = require('../../lib/rottekroket.js');
    const maandag10 = amsMoment(maandagVan(echteNu()), 10, 0);
    rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, maandag: maandagVan(maandag10) } });
    const opMaandag = (f) => { Date.now = () => maandag10; try { return f(); } finally { Date.now = echteNu; } };
    const geheim = (k) => k === 'knop:verborgenhand_open' || k.startsWith('knop:rk_sabotage_');
    const stand = appStand('UA');
    const namen = Object.fromEntries(Object.entries(h.lees('members.json')).map(([id, m]) => [id, m.bijnaam]));
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      const blocks = opMaandag(() => bouw('UA'));
      const inHome = sleutelsVanBlokken(blocks).filter(geheim);
      h.ok(inHome.includes('knop:verborgenhand_open') && inHome.some((k) => k.startsWith('knop:rk_sabotage_')),
        `geheime rol, ${versie}: controle, de Home van UA heeft het perkament en de sabotage (${inHome.join(', ')})`);
      // Vandaag: precies zoals vandaag.js tekent, Ook vandaag door de bloklaag.
      const ook = Vandaag.homeDelen(blocks, stand).ook;
      const ookKnoppen = [...bedieningVanHtml(tempelNaarHtml(ook, { namen, schermId: 'home', home: true }))]
        .filter((k) => k.startsWith('knop:')).map((k) => `knop:${k.split(':')[1]}`);
      h.ok(inHome.every((k) => ookKnoppen.includes(k)), `geheime rol, ${versie}: Vandaag tekent ze in Ook vandaag (${inHome.filter((k) => ookKnoppen.includes(k)).join(', ')})`);
      // Spelen: zoals spelen.js in de browser tekent (geen getoond), met Overig helemaal uitgeklapt.
      const spelen = Spelen.spelenHtml(stand, blocks, { alles: true });
      h.ok(!spelen.includes('verborgenhand_open') && !spelen.includes('rk_sabotage_'), `geheime rol, ${versie}: Spelen heeft geen kaart voor het perkament of de sabotage`);
      const teksten = homeElementen(blocks).map((x) => x.element).filter((e) => geheim(`knop:${e.action_id}`))
        .map((e) => String((e.text && e.text.text) || '').replace(/^\S+\s+/, '')).filter(Boolean);
      h.ok(teksten.length > 0 && teksten.every((t) => !spelen.includes(esc(t))), `geheime rol, ${versie}: ook de tekst van die knoppen staat niet in Spelen (${teksten.join(' · ')})`);
    }
  }
}, { env: { KROKETGOD_FORTUIN_CODE: FORTUIN } });
