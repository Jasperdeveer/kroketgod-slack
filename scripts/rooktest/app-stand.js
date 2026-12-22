// Rooktest: de stand van De Tempel 2.0 (GET /app/api/stand) uit de echte bot. appStand(userId) vult lib/appstand.js
// met de delen die de Home al gebruikt. De stand noemt nooit de Verborgen Hand, de verrader van de Rotte Kroket of de
// fortuincode, ook niet aan het lid zelf (spec §9). Alleen de beheerder ziet de beheerregels uit het register.
// Run: `node scripts/rooktest/app-stand.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { TOEGESTAAN } = require('../../lib/appstand.js');
const { SOORTEN, volgendMoment, middernacht, plusDagen, MOMENT } = require('../../lib/appopenstaand.js');
const { amsDelen, amsMoment, maandagVan } = require('../../lib/rottekroket.js');

const iso = (ms) => new Date(ms).toISOString();
// Een item van Wat openstaat zoals de stand hem geeft (lib/appopenstaand.js, door de witte lijst van lib/appstand.js).
const geldigItem = (x) => typeof x.sleutel === 'string' && x.sleutel && SOORTEN.includes(x.soort) && typeof x.titel === 'string'
  && typeof x.tekst === 'string' && typeof x.dringend === 'boolean' && (x.wanneer === null || iso(Date.parse(x.wanneer)) === x.wanneer)
  && Object.keys(x).every((k) => ['sleutel', 'soort', 'titel', 'wanneer', 'tekst', 'actie', 'value', 'dringend'].includes(k));
// Eerst met tijd (vroegste eerst), dan zonder.
const gesorteerd = (lijst) => lijst.every((x, i) => i === 0 || (lijst[i - 1].wanneer !== null
  && (x.wanneer === null || Date.parse(lijst[i - 1].wanneer) <= Date.parse(x.wanneer))) || (lijst[i - 1].wanneer === null && x.wanneer === null));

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

  // ── Wat openstaat (Tempel 3, F4): elke deadline van de beurt ook als item, met zijn echte tijd en dezelfde sleutel ──
  h.ok(Array.isArray(druk.openstaand) && druk.openstaand.length > 0 && druk.openstaand.every(geldigItem),
    `openstaand: een lijst van geldige items (${druk.openstaand.map((x) => x.sleutel).join(', ')})`);
  h.ok(gesorteerd(druk.openstaand), 'openstaand: eerst met tijd (vroegste eerst), dan zonder');
  h.ok(druk.beurt.deadlines.length > 0 && druk.beurt.deadlines.every((dl) => dl.sleutel && druk.openstaand.some((x) => x.sleutel === dl.sleutel)),
    `openstaand: elke deadline heeft een sleutel en een item met die sleutel (${druk.beurt.deadlines.map((dl) => dl.sleutel).join(', ')})`);
  const heteItem = druk.openstaand.find((x) => x.sleutel === `hete-kroket:${nu + 30 * MIN}`);
  h.ok(heteItem && heteItem.titel === 'Hete Kroket' && heteItem.wanneer === iso(nu + 30 * MIN) && heteItem.dringend === true
    && heteItem.actie === 'regie_hete_kroket' && heteItem.value === 'hete' && /^U houdt hem vast/.test(heteItem.tekst),
  `openstaand: de Hete Kroket met zijn echte deadline, dringend, en zijn ene knop als actie (${JSON.stringify(heteItem)})`);
  const zaakItem = druk.openstaand.find((x) => x.sleutel === `licht-tribunaal:zaak-${nu}`);
  h.ok(zaakItem && zaakItem.soort === 'stemming' && zaakItem.wanneer === iso(nu + 30 * MIN) && !('actie' in zaakItem),
    'openstaand: het lichte tribunaal als stemming, zonder eigen actie (drie knoppen: die tekent de app uit de deadline)');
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
  // ── Commandoregels (de commandohulp in Het Kanaal): alle sjablonen, ook de varianten per eerste woord ──
  const regels = Array.isArray(s.commandoregels) ? s.commandoregels.map((c) => c.gebruik) : [];
  h.ok(['troon uitdagen', 'alliantie verbreek', 'fluister anoniem [naam] [tekst]', 'duel [naam]', 'eer [namen] voor [reden]'].every((g) => regels.includes(g)),
    `commandoregels heeft ook de varianten per eerste woord (${regels.length} regels)`);
  h.ok(regels.length > 0 && regels.every((g) => !g.startsWith('/kroketgod') && !g.startsWith('[')), 'commandoregels zonder /kroketgod en zonder vrije tekst vooraan');
  h.ok(new Set(regels).size === regels.length, 'commandoregels zonder dubbelen');
  h.ok(s.commandoregels.every((c) => Object.keys(c).join() === 'gebruik,uitleg'), 'elke commandoregel heeft alleen gebruik en uitleg');
  h.ok(!regels.some((g) => beheer.includes(g)), 'UA ziet geen beheerregel in commandoregels');
  h.ok(beheer.every((b) => (baas.commandoregels || []).some((c) => c.gebruik === b)), 'de beheerder ziet alle beheerregels in commandoregels');
  h.ok(s.commandos.every((c) => regels.some((g) => g.split(' ')[0] === c.woord)), 'elk commandowoord van de stand heeft een regel in commandoregels');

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
  h.ok(Array.isArray(ue.commandoregels) && !ue.commandoregels.some((c) => beheer.includes(c.gebruik)), 'UE ziet ook in commandoregels geen beheerregel');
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
  h.ok(Array.isArray(uf.openstaand) && uf.openstaand.length === 0, 'een verbannen lid heeft niets openstaan');
  h.schrijf('verbanning.json', {});

  // ── Wat openstaat: de weekvijand, de loterij, de gokpauze, en de beweging van Hoe u ervoor staat ──
  {
    const t = Date.now();
    const o = appStand('UA').openstaand;
    h.ok(o.every(geldigItem) && gesorteerd(o), `openstaand van UA: geldig en gesorteerd (${o.map((x) => x.sleutel).join(', ')})`);
    // Geen deadlineTs in de state: de ontsnapping komt uit de cron (vrijdag 14:50).
    const ontsnapt = o.find((x) => x.sleutel.startsWith('weekvijand-ontsnapt:'));
    h.ok(ontsnapt && ontsnapt.titel === 'De Airfryer-Kroket ontsnapt' && ontsnapt.wanneer === iso(volgendMoment(MOMENT.vijandOntsnapt, t))
      && ontsnapt.actie === 'bamischijf_aanval' && ontsnapt.tekst.includes('20 van 51'),
    `openstaand: de weekvijand ontsnapt vrijdag 14:50 (${JSON.stringify(ontsnapt)})`);
    // UA viel vandaag nog niet aan: vóór 12:40 op di-vr zijn zet, anders de klap die om middernacht vervalt.
    const { dag, weekdag } = amsDelen(t);
    const zet = [2, 3, 4, 5].includes(weekdag) && t < amsMoment(dag, 12, 40);
    const beurt = o.find((x) => /^weekvijand-(zet|aanval):/.test(x.sleutel));
    h.ok(beurt && beurt.sleutel === `weekvijand-${zet ? 'zet' : 'aanval'}:${dag}` && beurt.actie === 'bamischijf_aanval'
      && beurt.wanneer === iso(zet ? amsMoment(dag, 12, 40) : Math.min(middernacht(t), volgendMoment(MOMENT.vijandOntsnapt, t))),
    `openstaand: de weekvijand, ${zet ? 'zijn zet om 12:40' : 'uw klap van vandaag'} (${JSON.stringify(beurt)})`);
    // Een lid dat vandaag al aanviel, heeft alleen de ontsnapping nog, zonder knop.
    h.schrijf('bamischijf.json', { ...h.lees('bamischijf.json'), strijders: { ...h.lees('bamischijf.json').strijders, UB: { schade: 2, laatsteAanval: new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam' }).format(new Date()) } } });
    const ub = appStand('UB').openstaand;
    h.ok(!ub.some((x) => /^weekvijand-(zet|aanval):/.test(x.sleutel)) && ub.some((x) => x.sleutel.startsWith('weekvijand-ontsnapt:') && !('actie' in x)),
      'openstaand: wie vandaag al aanviel, ziet alleen de ontsnapping, zonder knop');

    // De loterij: met een lot in de pot de trekking van maandag 09:02.
    h.schrijf('loterij.json', { loten: [{ userId: 'UA', dag: '2026-01-05' }, { userId: 'UB', dag: '2026-01-05' }], historie: [] });
    const lot = appStand('UA').openstaand.find((x) => x.sleutel.startsWith('loterij:'));
    h.ok(lot && lot.soort === 'komt' && lot.wanneer === iso(volgendMoment(MOMENT.loterij, Date.now())) && /1 lot in een pot van 4 punten/.test(lot.tekst) && lot.dringend === false,
      `openstaand: de loterij met de trekking van maandag 09:02 (${JSON.stringify(lot)})`);
    h.schrijf('loterij.json', { loten: [], historie: [] });

    // De gokpauze: pas na de waarschuwing, tot het eind van de laatste verboden dag.
    const vandaag = dagSleutel();
    h.schrijf('gokpauze.json', { UA: { laatste: plusDagen(vandaag, -1), reeks: 0, rustdag: vandaag, rustTot: vandaag, gemeld: false, pogingen: 0 } });
    h.ok(!appStand('UA').openstaand.some((x) => x.soort === 'beperking'), 'openstaand: geen gokpauze vóór de waarschuwing');
    h.schrijf('gokpauze.json', { UA: { laatste: plusDagen(vandaag, -1), reeks: 0, rustdag: vandaag, rustTot: vandaag, gemeld: true, pogingen: 0 } });
    const pauze = appStand('UA').openstaand.find((x) => x.soort === 'beperking');
    h.ok(pauze && pauze.sleutel === `gokpauze:${vandaag}` && pauze.titel === 'Gokpauze' && pauze.wanneer === iso(middernacht(Date.now())) && !('actie' in pauze),
      `openstaand: de gokpauze tot middernacht (${JSON.stringify(pauze)})`);
    h.schrijf('gokpauze.json', {});

    // Hoe u ervoor staat: de beweging sinds de dagstand van gisteren (op maandag niet: de week begon op nul). De klok
    // staat vast op dinsdag en maandag 12:00 van deze week, zodat beide gevallen op elke dag van de test meedoen.
    const echt = Date.now;
    const op = (ms, f) => { Date.now = () => ms; try { return f(); } finally { Date.now = echt; } };
    const ma = maandagVan(t);
    h.schrijf('puntenhistorie.json', { dagen: { [ma]: { UA: 0, UB: 50 } } }); // gisteren (maandag): UB 50, UA 0 → UA #2
    const ik = op(amsMoment(plusDagen(ma, 1), 12, 0), () => appStand('UA').ik);
    h.ok(ik.beweging?.punten === ik.punten && ik.beweging.plaats === 2 - ik.positie && ik.beweging.sinds === 'gisteren',
      `beweging sinds gisteren, op dinsdag (${JSON.stringify(ik.beweging)}, punten ${ik.punten}, plaats ${ik.positie})`);
    h.schrijf('puntenhistorie.json', { dagen: { [plusDagen(ma, -1)]: { UA: 0, UB: 50 } } }); // de zondag ervoor
    h.ok(op(amsMoment(ma, 12, 0), () => appStand('UA').ik.beweging) === null, 'op maandag geen beweging: de week begon op nul');
    h.schrijf('puntenhistorie.json', { dagen: {} });
    h.ok(op(amsMoment(plusDagen(ma, 1), 12, 0), () => appStand('UA').ik.beweging) === null, 'zonder dagstand van gisteren geen beweging');
  }

  // ── Geheime rollen: UA wordt de Verborgen Hand én de verrader ──
  const vast = Date.now();
  // Een lopende ronde waarvan de stemming nog open is: deze week, of (na donderdag 15:00) de volgende. De velden zijn die
  // van de trekking (voerTrekkingUit); alleen wat in `over` staat, is anders.
  const dezeMaandag = maandagVan(vast);
  const rkMaandag = amsMoment(plusDagen(dezeMaandag, 3), 15, 0) > vast ? dezeMaandag : plusDagen(dezeMaandag, 7);
  const ronde = (verrader, over = {}) => rkBewaar({ ...rkStaat(), ronde: {
    maandag: rkMaandag, getrokkenTs: vast, handmatig: false, verrader, doel: 'gele-kaart', verdachten: ['UA', 'UB', 'UC', 'UD'],
    kring: ['UA', 'UB', 'UC'], hints: { 3: null, 4: 'UD' }, snippers: Object.fromEntries(['UA', 'UB', 'UC', 'UD'].map((id) => [id, { soort: id === verrader ? 'leeg' : 'aangebrand' }])),
    aanwijzingen: [], geopend: [], herinnerd: [], stembord: null, stemmen: {}, inzetten: {}, tussenstanden: [],
    sabotages: [], ranzigVet: false, geleKaarten: [], deals: [], handlanger: null, handlangerUit: false, vervalsing: null, evenement: null,
    momentopname: { tellers: {}, vijandActief: true }, uitgesloten: false, onthuld: false, afgeblazen: false, onthullingTekst: null, onthullingGepost: false, ...over } });
  const echteNu = Date.now;
  const standOpVastMoment = (id) => { Date.now = () => vast; try { return JSON.stringify(appStand(id)); } finally { Date.now = echteNu; } };
  const voor = standOpVastMoment('UA');
  h.schrijf('verborgenhand.json', { datum: dagSleutel(), userId: 'UA', vorige: null, telling: {}, keuze: null, uitnodigingen: 0, laatsteUitnodiging: 0 });
  // De rol van de verrader staat alleen in het venster achter "Uw snipper": de Home van een lid is dezelfde, of hij nu
  // de verrader is of een ander. UA heeft wel zijn perkament: dat is van de Verborgen Hand.
  const homeAls = (verrader, bouw) => { ronde(verrader); Date.now = () => vast; try { return JSON.stringify(bouw('UA')); } finally { Date.now = echteNu; } };
  for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
    const home = homeAls('UA', bouw);
    h.ok(home.includes('verborgenhand_open') && home.includes('rk_snipper_open') && home === homeAls('UB', bouw),
      `controle, ${versie}: de eigen Home toont het perkament, en is voor de verrader gelijk aan die van een ander lid`);
  }
  ronde('UA');
  const snipperVenster = async (id) => {
    const n = h.views.length;
    await h.klik('rk_snipper_open', id);
    return JSON.stringify(h.views.slice(n).find((v) => v.fn === 'open')?.args.view || {});
  };
  const vensterUA = await snipperVenster('UA');
  const vensterUB = await snipperVenster('UB');
  h.ok(/U bent deze week de Rotte Kroket/.test(vensterUA) && vensterUA.includes('*De keuken*') && /"type":"modal"/.test(vensterUB) && !/U bent deze week|De keuken|rk_keuken_/.test(vensterUB),
    'controle: het venster "Uw snipper" toont de verrader zijn rol en zijn keuken, en een ander lid niet');
  // In Wat openstaat staat het stembord sinds de trekking open voor elke verdachte (zie hieronder): verder gelijk aan ervoor.
  const zonderBord = (json) => { const st = JSON.parse(json); return JSON.stringify({ ...st, openstaand: st.openstaand.filter((x) => !x.sleutel.startsWith('stembord:')) }); };
  const na = standOpVastMoment('UA');
  h.ok(zonderBord(na) === zonderBord(voor), 'de stand van UA verandert niet als UA de Verborgen Hand en de verrader is');
  // Zonder de titellijst: die is openbaar en voor ieder lid gelijk, en heeft een titel "Meesterverrader".
  const zonderTitels = JSON.stringify({ ...JSON.parse(na), titels: [] }).toLowerCase();
  h.ok(JSON.stringify(JSON.parse(na).titels.map((t) => t.naam)) === JSON.stringify(appStand('UB').titels.map((t) => t.naam)),
    'de titellijst is voor ieder lid dezelfde (openbaar)');
  for (const w of ['verborgen', 'perkament', 'verrader', 'rk_keuken', 'keuken', 'handlanger', 'Rotte Kroket']) h.ok(!zonderTitels.includes(w.toLowerCase()), `de stand bevat niet "${w}"`);

  // ── Het stembord staat open (Tempel 3, F4): Wat openstaat noemt het neutraal "Het stembord", en de stand van UA is
  // byte-gelijk of UA nu de verrader is of UB. Sabotage, doel en "sabotages over" komen er nooit in. ──
  {
    const maandag = rkMaandag;
    const metBord = (verrader, over = {}) => ronde(verrader, { doel: 'vijand-ontsnapt', stembord: { kanaal: 'CKANAAL', ts: '1' },
      sabotages: verrader === 'UA' ? [{ soort: 'ranzig', ts: vast, meldTs: vast + 3_600_000, gemeld: false }] : [], ...over });
    metBord('UA');
    const alsVerrader = standOpVastMoment('UA');
    const bord = JSON.parse(alsVerrader).openstaand.find((x) => x.sleutel === `stembord:${maandag}`);
    h.ok(bord && bord.titel === 'Het stembord' && bord.soort === 'stemming' && bord.actie === 'rk_stem_open'
      && bord.wanneer === iso(amsMoment(plusDagen(maandag, 3), 15, 0)),
    `het stembord staat in Wat openstaat, tot donderdag 15:00 (${JSON.stringify(bord)})`);
    metBord('UB');
    h.ok(standOpVastMoment('UA') === alsVerrader, 'de stand van UA is byte-gelijk of UA nu de verrader is of UB (met een open stembord)');
    const json = JSON.stringify({ ...JSON.parse(alsVerrader), titels: [] }).toLowerCase();
    for (const w of ['verborgen', 'perkament', 'verrader', 'rk_keuken', 'keuken', 'handlanger', 'rotte kroket', 'sabotage', 'ranzig'])
      h.ok(!json.includes(w), `met een open stembord bevat de stand niet "${w}"`);
    metBord('UA', { stemmen: { UA: { op: 'UB', waarde: 3, inzet: 1, ts: vast } }, inzetten: { UA: 1 } });
    h.ok(!appStand('UA').openstaand.some((x) => x.sleutel.startsWith('stembord:')), 'wie al stemde, heeft het stembord niet meer openstaan');
    h.ok(appStand('UC').openstaand.some((x) => x.sleutel === `stembord:${maandag}`), 'een ander lid dat nog niet stemde, wel');
    h.ok(!appStand('UE').openstaand.some((x) => x.sleutel.startsWith('stembord:')), 'wie geen verdachte is, heeft geen stembord openstaan');
    // Terug naar de ronde van hierboven (zonder stembord), voor de controles met de Home hieronder.
    ronde('UA');
  }

  // ── De fortuincode ──
  h.ok(geheimeCommandos('UA').some((i) => i.cmd === FORTUIN), `controle: ${FORTUIN} staat in het register`);
  h.ok(!na.includes(FORTUIN), 'de fortuincode staat niet in de stand');
  for (const wie of ['UA', OPPERKROKET_ID]) {
    const r = appStand(wie).commandoregels;
    h.ok(Array.isArray(r) && r.length > 0 && !JSON.stringify(r).toLowerCase().includes(FORTUIN), `de fortuincode staat niet in de commandoregels (${wie === 'UA' ? 'lid' : 'beheerder'})`);
  }

  // ── Geheime rollen in de app (eindreview I1): UA is nog steeds de Verborgen Hand én de verrader. De knop van de
  // Verborgen Hand staat alleen in "Ook vandaag" van Vandaag, nooit als kaart in Spelen (de tab die leden aan elkaar laten
  // zien). De verrader heeft geen eigen knop in de Home: zijn keuken staat in het venster achter "Uw snipper". ──
  // Met de klok op maandag 10:00 van deze week, en een ronde van die week: dan staat zijn keuken open.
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
    const geheim = (k) => k === 'knop:verborgenhand_open' || k.startsWith('knop:rk_keuken_') || k.startsWith('knop:rk_deal_');
    const stand = appStand('UA');
    const namen = Object.fromEntries(Object.entries(h.lees('members.json')).map(([id, m]) => [id, m.bijnaam]));
    // De Home van UA op maandag 10:00, met UA of UB als verrader (de ronde van deze week, de keuken open).
    const homeOpMaandag = (verrader, bouw) => {
      ronde(verrader);
      rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, maandag: maandagVan(maandag10) } });
      return opMaandag(() => bouw('UA'));
    };
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      const alsAnder = JSON.stringify(homeOpMaandag('UB', bouw));
      const blocks = homeOpMaandag('UA', bouw);
      h.ok(JSON.stringify(blocks) === alsAnder, `geheime rol, ${versie}: met de keuken open is de Home van de verrader gelijk aan zijn Home als een ander de verrader is`);
      const inHome = sleutelsVanBlokken(blocks).filter(geheim);
      h.ok(inHome.join() === 'knop:verborgenhand_open',
        `geheime rol, ${versie}: controle, de Home van UA heeft het perkament en geen knop uit de keuken (${inHome.join(', ')})`);
      // Vandaag: precies zoals vandaag.js tekent, Ook vandaag door de bloklaag.
      const ook = Vandaag.homeDelen(blocks, stand).ook;
      const ookKnoppen = [...bedieningVanHtml(tempelNaarHtml(ook, { namen, schermId: 'home', home: true }))]
        .filter((k) => k.startsWith('knop:')).map((k) => `knop:${k.split(':')[1]}`);
      h.ok(inHome.every((k) => ookKnoppen.includes(k)), `geheime rol, ${versie}: Vandaag tekent ze in Ook vandaag (${inHome.filter((k) => ookKnoppen.includes(k)).join(', ')})`);
      // Spelen: zoals spelen.js in de browser tekent (geen getoond), met Overig helemaal uitgeklapt.
      const spelen = Spelen.spelenHtml(stand, blocks, { alles: true });
      h.ok(!spelen.includes('verborgenhand_open') && !/rk_keuken_|rk_deal_|keuken/i.test(spelen), `geheime rol, ${versie}: Spelen heeft geen kaart voor het perkament of de keuken`);
      const teksten = homeElementen(blocks).map((x) => x.element).filter((e) => geheim(`knop:${e.action_id}`))
        .map((e) => String((e.text && e.text.text) || '').replace(/^\S+\s+/, '')).filter(Boolean);
      h.ok(teksten.length > 0 && teksten.every((t) => !spelen.includes(esc(t))), `geheime rol, ${versie}: ook de tekst van die knoppen staat niet in Spelen (${teksten.join(' · ')})`);
    }
  }
}, { env: { KROKETGOD_FORTUIN_CODE: FORTUIN } });
