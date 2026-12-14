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
  const { appStand, alleCommandos, geheimeCommandos, dagSleutel, rkStaat, rkBewaar, bouwAppHomeBlocks, OPPERKROKET_ID } = h.index;
  h.ok(typeof appStand === 'function' && typeof alleCommandos === 'function' && typeof geheimeCommandos === 'function',
    'appStand, alleCommandos en geheimeCommandos staan in de rooktest-export');

  const week = getMondayOfWeek();
  h.schrijf('instellingen.json', { weekendRust: false });
  h.schrijf('verbanning.json', {});
  h.schrijf('bamischijf.json', { actief: true, hp: 30, maxHp: 51, strijders: { UA: { schade: 3 }, UB: { schade: 2 } },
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
  h.ok(s.vijand?.naam === 'De Airfryer-Kroket' && s.vijand.hp === 30 && s.vijand.maxHp === 51 && s.vijand.schade === 3
    && s.vijand.strijders === 2 && s.vijand.knoppen.some((k) => k.action_id === 'bamischijf_aanval'),
  `de weekvijand met hp, schade, strijders en knoppen (${JSON.stringify(s.vijand)})`);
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
}, { env: { KROKETGOD_FORTUIN_CODE: FORTUIN } });
