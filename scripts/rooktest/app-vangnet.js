// Rooktest: het vangnet van De Tempel 2.0. Elk commando en elke Home-knop of menu-optie hoort een eigen scherm te
// hebben (app/acties.js). Deze test bouwt de stand en de Home (klassiek en Home 2.0, lege en volle dag) voor elk
// rolprofiel van app-pariteit.js (zonder rol, profeet, Zwarte Korst, opperkroket, beheerder, zegendag) en voor een lid
// met een geheime rol (de Verborgen Hand én de verrader), en drukt af wat nog geen scherm heeft. Zolang die lijst niet
// leeg is, eindigt hij met exit 1: zo faalt ook een knop of commando dat alleen bij een rol hoort (eindreview M1).
// Ruling R26: een knop van de Home zonder invoer (claim_laten_*, regie_hete_kroket, tribunaal_voor, ...) heeft geen eigen
// definitie nodig als de tab die hem toont hem zelf stuurt, zoals Slack: Vandaag (beurt- en deadlinekaarten via
// Actiescherm.stuurHomeActie, of "Ook vandaag" door de bloklaag), Het Rijk of Ik. Dat wordt per stand gecontroleerd door de tabs
// te tekenen en te zoeken naar een tikbaar element met die action_id (geen vaste lijst). Een knop die alleen in Overig van Spelen
// opduikt (het vangnet zelf) telt niet als gedekt.
// Het blok "gelijk aan Slack" (Taak 12 en volgende) stuurt de tekst van elke definitie met een commando-uitkomst door de
// commandoroute van de bot, zoals het harnas een slash-commando nabootst (h.commando), en eist dat de bot het kent.
// Run: `node scripts/rooktest/app-vangnet.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { bedieningVanTabs, bedieningVanHtml } = require('../../lib/apppariteit.js');
const { tempelNaarHtml } = require('../../app/tempellaag.js');

const MIN = 60_000;
let fouten = 0;
const faal = (m) => { fouten++; console.log(`✖ ${m}`); };
process.on('uncaughtException', (e) => { console.log(`✖ crash: ${e && e.stack || e}`); process.exit(1); });
process.on('unhandledRejection', (e) => { console.log(`✖ crash: ${e && e.stack || e}`); process.exit(1); });

harnas(async (h) => {
  const { overig } = require('../../app/acties.js');
  const { bouwAppHome2Blocks, bouwAppHomeBlocks, appStand } = h.index;
  const nu = Date.now();
  const vandaagIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
  const leeg = () => ({ schatkist: 0, zaak: null, effecten: [], log: [], verrassing: null });
  // Dezelfde opbouw als scripts/rooktest/app-pariteit.js (overgenomen, niet geïmporteerd).
  const schoon = () => {
    h.schrijf('instellingen.json', { weekendRust: false });
    h.schrijf('regie.json', leeg());
    h.schrijf('raadpleeg.json', { datum: vandaagIso, leden: {}, heilige: null });
    h.schrijf('verbanning.json', {});
    h.schrijf('bamischijf.json', { actief: false, hp: 0, maxHp: 51, strijders: {} });
    h.schrijf('claims.json', {});
    h.schrijf('bingo.json', null);
    h.schrijf('kroket_van_de_dag.json', {});
    h.schrijf('kroketgok.json', {});
    h.schrijf('veiling.json', {});
    h.schrijf('tribunaal.json', null);
    h.schrijf('gelekaartpoll.json', null);
    h.schrijf('personas.json', {});
    h.schrijf('puntenhistorie.json', { dagen: {} });
  };
  const vol = () => {
    h.schrijf('gelekaartpoll.json', { actief: true, doelwitId: 'UE', aanklagerId: 'UF', reden: 'x', hadAlKaart: false, godStem: 'onterecht', bondgenootIds: [], gestart: nu, sluitTs: nu + 5 * MIN, kanaal: 'CKANAAL', berichtTs: '1' });
    h.schrijf('tribunaal.json', { fase: 'stemming', doelwitId: 'UE', stemmen: {}, dossier: { dagenStil: 9 }, sluitTs: nu + 3_600_000 });
    h.schrijf('claims.json', { x: { gekerkte: 'UA', dader: 'UB', ts: nu - MIN, soort: 'roof_gelukt' }, y: { gekerkte: 'UA', dader: 'UC', ts: nu - MIN, soort: 'duel_verloren' } });
    h.schrijf('bingo.json', { weekStart: getMondayOfWeek(), opdrachten: ['Een foto van een kroket', 'Een kroket delen', 'Mosterd op alles'], claims: {} });
    h.schrijf('kroket_van_de_dag.json', { naam: 'De Gouden Kroket', ts: nu, datum: vandaagIso });
    h.schrijf('kroketgok.json', {});
    h.schrijf('veiling.json', { status: 'open', weekStart: getMondayOfWeek(), artefact: { naam: 'Gouden Spatel', uitleg: 'glanst' }, biedingen: [] });
    h.schrijf('bamischijf.json', { actief: true, hp: 30, maxHp: 51, strijders: {}, vijand: { key: 'airfryer_kroket', naam: 'De Airfryer-Kroket' } });
    h.schrijf('personas.json', { g1: { naam: 'Gast Een', actief: true, vertrekOp: nu - MIN }, g2: { naam: 'Gast Twee', actief: true, vertrekOp: nu - MIN } });
    h.schrijf('regie.json', { ...leeg(), zaak: { id: `zaak-${nu}`, doel: 'UB', grond: 'kaarten', stemmen: {}, sluitTs: nu + 30 * MIN },
      verrassing: { id: 'hete_kroket', start: nu, tot: nu + 90 * MIN, kanaal: 'CKANAAL', ts: null, data: { houder: 'UA', deadline: nu + 30 * MIN, einde: nu + 90 * MIN, doorgaven: [] } },
      effecten: [{ id: 'dicht', soort: 'dicht', tot: nu + 60 * MIN, data: {} }, { id: `uitdaging_${nu}`, soort: 'uitdaging', tot: nu + 60 * MIN, data: { koploper: 'UA', hekkensluiter: 'UB', gebruikt: false } }] });
    const d1 = new Date(Date.parse(`${getMondayOfWeek()}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    h.schrijf('puntenhistorie.json', { dagen: { [getMondayOfWeek()]: { UA: 2, UB: 4 }, [d1]: { UA: 5, UB: 4 } } });
  };

  // Welke knoppen de tabs zelf als tikbaar element tekenen, voor deze stand en Home: de aanroepen van de teken()-functies van de tabs
  // in de browser. Spelen telt zonder zijn Overig-rij (data-sp-overig), want die is het vangnet dat deze test bewaakt. Spelen en
  // Het Rijk tellen met het scherm achter hun ingang Naslag (De Tempel 3, F6: naslagHtml, één tik verder in dezelfde tab).
  const tabKnoppen = (stand, blocks) => {
    const Vandaag = require('../../app/vandaag.js');
    const ctx = { namen: Object.fromEntries(Object.entries(h.lees('members.json')).map(([id, m]) => [id, m.bijnaam])), schermId: 'home', home: true };
    const blok = (bl) => (bl.length ? tempelNaarHtml(bl, ctx) : '');
    const d = Vandaag.homeDelen(blocks, stand);
    const Spelen = require('../../app/spelen.js');
    const Rijk = require('../../app/rijk.js');
    const spelen = Spelen.spelenHtml(stand, blocks, { alles: true }).replace(/<button[^>]*data-sp-overig[^>]*>/g, '<button>');
    const html = [
      Vandaag.vandaagHtml(stand, { ctx, wieExtra: d.wieExtra, voet: d.voet, meldingHtml: blok(d.melding), ookVandaagHtml: blok(d.ook) }),
      spelen, Spelen.naslagHtml(stand, blocks), Rijk.rijkHtml(stand, blocks), Rijk.naslagHtml(stand, blocks), require('../../app/ik-tab.js').ikHtml(stand, blocks),
    ].join('');
    return [...new Set([...bedieningVanTabs(html), ...bedieningVanHtml(html)])].filter((k) => k.startsWith('knop:')).map((k) => k.split(':')[1]);
  };

  // De rolprofielen van app-pariteit.js (overgenomen, niet geïmporteerd): UC Profeet van de Week, UB draagt de Zwarte Korst,
  // UE heeft de rang Opperkroket. De beheerder is de vaste eigenaar-id van index.js: die staat niet in de seedleden, dus
  // wordt hij hier als lid "Omega" in de testmap gezet (alleen state van de rooktest). Plus de geheime rol: UA is de
  // Verborgen Hand én de verrader. Het perkament staat in zijn Home; de keuken van de verrader niet (die staat in het venster
  // achter "Uw snipper"), dus is zijn Home gelijk aan die als UB de verrader is. Dat profiel bouwt stand en Home met de klok
  // op maandag 10:00 van deze week, als de keuken openstaat, en daarna nog eens met UB als verrader (de tegenhanger).
  const { sleutelsVanBlokken } = require('../../app/acties.js');
  const { amsMoment, maandagVan } = require('../../lib/rottekroket.js');
  const eigenaar = h.index.OPPERKROKET_ID;
  const echteNu = Date.now;
  const maandag10 = amsMoment(maandagVan(echteNu()), 10, 0);
  const RK_LEEG = { telling: {}, overgeslagen: null, ronde: null, geschiedenis: [] };
  const BEWAARD = ['profeet.json', 'zwartekorst.json', 'roem.json', 'members.json', 'verborgenhand.json', 'rottekroket.json'];
  const bewaard = Object.fromEntries(BEWAARD.map((f) => { try { return [f, h.lees(f)]; } catch { return [f, undefined]; } }));
  const zetRollen = () => {
    const week = getMondayOfWeek();
    h.schrijf('profeet.json', { userId: 'UC', weekStart: week });
    h.schrijf('zwartekorst.json', { weekStart: week, houderId: 'UB', bedeGebruikt: false });
    h.schrijf('roem.json', { ...h.lees('roem.json'), UE: 150 });
    const leden = h.lees('members.json');
    if (!leden[eigenaar]) h.schrijf('members.json', { ...leden, [eigenaar]: { ...leden.UA, bijnaam: 'Omega', naam: 'Omega', voornaam: 'omega' } });
  };
  const zegendag = () => h.schrijf('regie.json', { ...h.lees('regie.json'), effecten: [...(h.lees('regie.json').effecten || []),
    { id: 'zegendag', soort: 'zegendag', tot: nu + 3_600_000, data: { gezegend: [] } }] });
  const geenGeheim = () => { h.schrijf('verborgenhand.json', {}); h.index.rkBewaar({ ...RK_LEEG }); };
  // Een ronde zoals de trekking hem maakt (voerTrekkingUit), in de week van maandag10.
  const rkRonde = (verrader) => ({
    maandag: maandagVan(maandag10), getrokkenTs: maandag10, handmatig: false, verrader, doel: 'gele-kaart', verdachten: ['UA', 'UB', 'UC', 'UD'],
    kring: ['UA', 'UB', 'UC'], hints: { 3: null, 4: 'UD' }, snippers: Object.fromEntries(['UA', 'UB', 'UC', 'UD'].map((id) => [id, { soort: id === verrader ? 'leeg' : 'aangebrand' }])),
    aanwijzingen: [], geopend: [], herinnerd: [], stembord: null, stemmen: {}, inzetten: {}, tussenstanden: [],
    sabotages: [], ranzigVet: false, geleKaarten: [], deals: [], handlanger: null, handlangerUit: false, vervalsing: null, evenement: null,
    momentopname: { tellers: {}, vijandActief: true }, uitgesloten: false, onthuld: false, afgeblazen: false, onthullingTekst: null, onthullingGepost: false,
  });
  const geheimeRol = () => {
    h.schrijf('verborgenhand.json', { datum: h.index.dagSleutel(), userId: 'UA', vorige: null, telling: {}, keuze: null, uitnodigingen: 0, laatsteUitnodiging: 0 });
    h.index.rkBewaar({ ...RK_LEEG, ronde: rkRonde('UA') });
  };
  const anderVerrader = () => h.index.rkBewaar({ ...RK_LEEG, ronde: rkRonde('UB') });
  const Spelen = require('../../app/spelen.js');
  const KEUKEN = /rk_keuken_|rk_deal_|keuken|handlanger|bederf/i;
  // Het perkament staat in de Home; Home en stand zijn byte-gelijk aan die van de tegenhanger (UB de verrader), en de keuken
  // staat niet in de stand (dus ook niet in Wat openstaat) en niet in Spelen.
  const geheimKlopt = (s, blocks, tegen) => sleutelsVanBlokken(blocks).includes('knop:verborgenhand_open')
    && !!tegen && JSON.stringify(blocks) === tegen.blocks && JSON.stringify(s) === tegen.stand
    && !KEUKEN.test(JSON.stringify(s)) && !KEUKEN.test(Spelen.spelenHtml(s, blocks, { alles: true }));
  // [naam, lid, wat stand en Home van dat lid moeten zeggen (anders meet het profiel niets), vooraf, klok, tegenhanger]
  const PROFIELEN = [
    ['geen rol', 'UA', (s) => Object.values(s.rollen).every((x) => !x) && !s.mag.dagZegen],
    ['profeet', 'UC', (s) => s.rollen.profeet],
    ['zwarte korst', 'UB', (s) => s.rollen.zwarteKorst],
    ['opperkroket', 'UE', (s) => s.rollen.opperkroket && !s.rollen.beheerder],
    ['beheerder', eigenaar, (s) => s.rollen.beheerder],
    ['zegendag', 'UD', (s) => s.mag.dagZegen && !s.rollen.profeet, zegendag],
    ['geheime rol', 'UA', geheimKlopt, geheimeRol, maandag10, anderVerrader],
  ];

  const alle = new Map(); // sleutel zonder scherm → de profielen waarin hij opdook
  const gedektDoorTab = new Set();
  for (const [dag, opbouw] of [['schoon', schoon], ['vol', () => { schoon(); vol(); }]]) {
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      for (const [profiel, lid, klopt, vooraf, klok, tegenhanger] of PROFIELEN) {
        opbouw();
        zetRollen();
        geenGeheim();
        if (vooraf) vooraf();
        let stand;
        let blocks;
        let tegen = null;
        if (klok) Date.now = () => klok;
        try {
          stand = await appStand(lid);
          blocks = bouw(lid);
          if (tegenhanger) {
            tegenhanger();
            tegen = { stand: JSON.stringify(await appStand(lid)), blocks: JSON.stringify(bouw(lid)) };
            vooraf();
          }
        } finally { Date.now = echteNu; }
        const naam = `${versie}, ${dag}, ${profiel}`;
        h.ok(!!klopt(stand, blocks, tegen), `${naam}: stand en Home van ${lid === eigenaar ? 'de beheerder' : lid} hebben wat dit profiel meet`);
        const zonderDef = overig(stand, blocks);
        const knoppen = new Set(tabKnoppen(stand, blocks));
        const lijst = zonderDef.filter((sl) => !(sl.startsWith('knop:') && knoppen.has(sl.slice(5))));
        zonderDef.filter((sl) => !lijst.includes(sl)).forEach((sl) => gedektDoorTab.add(sl));
        console.log(`${naam}: ${(stand.commandos || []).length} commando's, ${blocks.length} blokken, ${zonderDef.length} zonder definitie, ${zonderDef.length - lijst.length} daarvan stuurt een tab zelf (R26), ${lijst.length} zonder scherm${lijst.length ? ` (${lijst.join(', ')})` : ''}`);
        h.ok((stand.commandos || []).length > 0 && blocks.length > 3, `${naam}: stand en Home gebouwd`);
        lijst.forEach((s) => alle.set(s, [...(alle.get(s) || []), naam]));
      }
    }
  }
  // Terug zoals het was, voor de rest van de test (alleen de bestanden die de profielen veranderden).
  for (const [f, inhoud] of Object.entries(bewaard)) {
    h.schrijf(f, inhoud !== undefined ? inhoud : f === 'rottekroket.json' ? { ...RK_LEEG } : {});
  }
  // ── Gelijk aan Slack: elke definitie met een commando-uitkomst gaat door dezelfde commandoroute als een getypt commando ──
  // Per definitie: de waarden die het scherm zou lezen, en de tekst die een lid in Slack zou typen. De app moet exact die
  // tekst sturen, en de bot mag het niet als onbekend behandelen: geen "Onbekend commando", niet het vangnet voor vrije
  // tekst (de LLM-valbak), en wel een antwoord (een respond-aanroep). Bijnamen met spaties en punten gaan door eer en gun.
  {
    const { ACTIES } = require('../../app/acties.js');
    const { maakCtx } = require('../../app/actiescherm.js');
    let ok = 0;
    let slecht = 0;
    const tel = (cond, wat) => { if (cond) ok++; else slecht++; h.ok(cond, wat); };
    schoon();
    const bijnamen = { UB: 'Mr. Kroketinho', UC: 'Te Lang Gefrituurde Kroket' };
    const leden = h.lees('members.json');
    for (const [id, b] of Object.entries(bijnamen)) leden[id] = { ...leden[id], bijnaam: b, naam: b, voornaam: b.split(' ')[0].toLowerCase() };
    h.schrijf('members.json', leden);
    const namen = Object.fromEntries(Object.entries(leden).map(([id, m]) => [id, m.bijnaam]));
    const ctx = maakCtx({ namen });
    h.schrijf('missie.json', { status: 'actief', type: 'woord', userId: 'UA', deelnemers: ['UA'], beschrijving: 'x', sleutelwoord: 'korststructuur', verloopt: Date.now() + 3_600_000 });

    const uitleg = (t) => t.replace(/\s+/g, ' ').slice(0, 70);
    // De foutmeldingen die de bot tijdens een commando schrijft (console.error): zonder netwerk eindigt een commando dat de LLM nodig heeft in
    // dezelfde algemene melding als de valbak, maar de stack zegt welke tak draaide.
    let fouten0 = '';
    const origineleFout = console.error;
    console.error = (...a) => { fouten0 += `${a.map((x) => (x && x.stack) || String(x)).join(' ')}\n`; };
    process.on('exit', () => { console.error = origineleFout; });
    const vraag = async (user, tekst) => {
      fouten0 = '';
      // Een antwoord is een respond, een kanaalpost of een efemeer bericht (raadpleeg antwoordt met een post).
      // Een venster (casino, invite) opent met views.open: ook dat is een antwoord.
      const stand0 = h.antwoorden.length + h.posts.length + h.ephemeral.length + h.views.length;
      const antwoord = await h.commando(user, tekst);
      return { antwoord, respond: h.antwoorden.length + h.posts.length + h.ephemeral.length + h.views.length - stand0 };
    };
    const valbak = (await vraag('UA', 'zzzonbekendwoord')).antwoord;
    // [definitie, gebruiker, waarden, de tekst die een lid in Slack typt, mag de bot daarop nee zeggen, bewijs]. Zonder netwerk is het
    // verhaal van de Kroket God zelf de valbak-tekst (zondebok, een nieuw verbond); dan bewijst de opgeslagen uitkomst dat de bot het commando uitvoerde.
    const monsters = [
      ['eer', 'UA', { leden: ['UB', 'UC'], reden: 'kroketten gehaald voor het hele team' }, 'eer Mr. Kroketinho en Te Lang Gefrituurde Kroket voor kroketten gehaald voor het hele team', /kent geen volgeling/],
      ['eer', 'UD', { leden: ['UC'], reden: 'de frituur schoongemaakt na afloop' }, 'eer Te Lang Gefrituurde Kroket voor de frituur schoongemaakt na afloop', /kent geen volgeling/],
      ['raadpleeg', 'UA', { ritueel: 'horoscoop' }, 'raadpleeg horoscoop'],
      ['raadpleeg', 'UB', { ritueel: 'biecht', rest: 'ik at ketchup bij een kroket' }, 'raadpleeg biecht ik at ketchup bij een kroket'],
      ['raadpleeg', 'UC', { ritueel: 'orakel', rest: 'wordt het wat' }, 'raadpleeg orakel wordt het wat'],
      ['raadpleeg', 'UD', { ritueel: 'canoniseer', rest: 'Mr. Kroketinho' }, 'raadpleeg canoniseer Mr. Kroketinho'],
      ['frituur', 'UA', { soort: 'portret', lid: 'UB', stijl: 'tarot' }, 'frituur portret van Mr. Kroketinho | tarot', /kent geen volgeling/],
      ['frituur', 'UE', { soort: 'wens', wens: 'een kroket op een troon' }, 'frituur een kroket op een troon'],
      ['gunnen', 'UA', { lid: 'UC' }, 'gun Te Lang Gefrituurde Kroket', /kent geen volgeling/],
      ['opdrachten', 'UA', {}, 'opdrachten'],
      ['verhoor', 'UA', {}, 'verhoor'],
      ['missie', 'UA', {}, 'missie'],
      ['bede', 'UA', { soort: 'punt' }, 'bede punt'],
      ['sus', 'UA', {}, 'sus'],
      // Spelen (Taak 13)
      ['duel', 'UA', { tegen: 'UB' }, 'duel Mr. Kroketinho', /kent geen volgeling/],
      ['roof', 'UD', { doelwit: 'UC' }, 'roof Te Lang Gefrituurde Kroket', /kent geen volgeling/],
      ['troon', 'UA', { soort: 'aanschouwen' }, 'troon'],
      ['troon', 'UB', { soort: 'uitdagen' }, 'troon uitdagen'],
      ['tribunaal', 'UA', { soort: 'overzicht' }, 'tribunaal'],
      ['tribunaal', 'UA', { soort: 'voordragen', lid: 'UC' }, 'tribunaal Te Lang Gefrituurde Kroket', /kent geen volgeling/],
      ['gelekaart', 'UD', { lid: 'UB', reden: 'te laat bij de frituur' }, 'gelekaart Mr. Kroketinho te laat bij de frituur', /geen volgeling/],
      ['aanval', 'UA', { soort: 'gewoon' }, 'aanval'],
      ['aanval', 'UB', { soort: 'offer' }, 'aanval offer'],
      ['zondebok', 'UC', {}, 'zondebok', null, () => JSON.stringify(h.lees('daglimieten.json')).includes('zondebok')],
      ['alliantie', 'UA', { soort: 'overzicht' }, 'alliantie overzicht'],
      ['alliantie', 'UD', { soort: 'sluit', lid: 'UC' }, 'alliantie Te Lang Gefrituurde Kroket', /kent geen volgeling/, () => /UD/.test(JSON.stringify(h.lees('allianties.json')))],
      ['alliantie', 'UE', { soort: 'verbreek' }, 'alliantie verbreek'],
      ['offer', 'UA', { aantal: 1 }, 'offer 1'],
      ['offer', 'UB', { aantal: 9999 }, 'offer 9999'],
      ['gok', 'UA', { keuze: 'krokant' }, 'gok krokant'],
      ['bingo', 'UA', { soort: 'tonen' }, 'bingo'],
      ['bingo', 'UB', { soort: 'claimen', nummer: 1, bewijs: 'ik plaatste een foto' }, 'bingo 1 ik plaatste een foto'],
      ['casino', 'UA', {}, 'casino'],
      ['bied', 'UA', { bod: 3 }, 'bied 3'],
      ['gasten', 'UA', {}, 'gasten'],
      ['invite', 'UA', { soort: 'nieuw' }, 'invite'],
      ['invite', 'UA', { soort: 'bekend' }, 'invite bekend'],
      ['paneer', 'UA', { zin: 'dit gaat naar HR' }, 'paneer dit gaat naar HR'],
      ['paneer', 'UB', {}, 'paneer'],
      // Het Rijk, Ik en Beheer (Taak 14)
      // fluister (Tempel 3 §F2): het lid als mention; het bewijs is de regel in fluisteringen.json (zonder tekst).
      ['fluister', 'UA', { lid: 'UB', tekst: 'val de groene kroket aan', anoniem: 'nee' }, 'fluister <@UB> val de groene kroket aan', /kent geen volgeling|zonder woorden/,
        () => (h.lees('fluisteringen.json').items || []).some((f) => f.van === 'UA' && f.aan === 'UB' && !f.anoniem)],
      ['fluister', 'UD', { lid: 'UC', tekst: 'ik zie u', anoniem: 'ja' }, 'fluister anoniem <@UC> ik zie u', /kent geen volgeling|beurs is leeg|zonder woorden/,
        () => (h.lees('fluisteringen.json').items || []).some((f) => f.van === 'UD' && f.aan === 'UC' && f.anoniem)],
      ['ranglijst', 'UA', {}, 'ranglijst'],
      ['rijk', 'UA', {}, 'rijk'],
      ['seizoen', 'UA', {}, 'seizoen'],
      ['zegezaal', 'UA', {}, 'zegezaal'],
      ['galerij', 'UA', {}, 'galerij'],
      ['weefsel', 'UA', {}, 'weefsel'],
      ['kroniek', 'UA', {}, 'kroniek'],
      ['kroniek', 'UB', { nummer: 3 }, 'kroniek 3'],
      ['archief', 'UA', {}, 'archief'],
      ['archief', 'UB', { zoekterm: 'bamischijf' }, 'archief bamischijf'],
      ['bladzijde', 'UA', {}, 'bladzijde'],
      ['kerfstok', 'UA', {}, 'kerfstok'],
      ['titels', 'UA', {}, 'titels'],
      ['vetgeschrift', 'UA', { blad: 'codex' }, 'vetgeschrift'],
      ['vetgeschrift', 'UB', { blad: 'rangen' }, 'vetgeschrift rangen'],
      ['decreet', 'UA', { wis: 'ja' }, 'decreet wis'],
      ['decreet', 'UB', { wis: 'nee', tekst: 'vandaag spreekt de Kroket God in haiku' }, 'decreet vandaag spreekt de Kroket God in haiku'],
      ['zegen', 'UA', { lid: 'UC' }, 'zegen Te Lang Gefrituurde Kroket', /kent geen volgeling/],
      ['weekoverzicht', 'UA', {}, 'weekoverzicht', null, () => /stuurWeekSamenvatting/.test(fouten0)],
      ['klacht', 'UD', { lid: 'UB', beschrijving: 'at de laatste kroket op' }, 'klacht Mr. Kroketinho at de laatste kroket op', /geen volgeling/, () => (h.lees('tellers.json').UD || {}).klacht > 0],
      ['beroep', 'UA', {}, 'beroep'],
      ['beroep', 'UB', { smoes: 'het was een misverstand' }, 'beroep het was een misverstand'],
      ['begenade', 'UA', { lid: 'UC' }, 'begenade Te Lang Gefrituurde Kroket', /geen volgeling/],
      ['afwezig', 'UF', { dagen: 14 }, 'afwezig 14'],
      ['status', 'UA', {}, 'status'],
      ['dossier', 'UA', {}, 'dossier'],
      ['dossier', 'UA', { lid: 'UC' }, 'dossier Te Lang Gefrituurde Kroket', /kent geen dossier/],
      ['streaks', 'UA', {}, 'streaks'],
      ['uitbreken', 'UA', {}, 'uitbreken'],
      ['aanmelden', 'UA', {}, 'aanmelden'],
    ];
    for (const [id, user, waarden, slack, nee, bewijs] of monsters) {
      const d = ACTIES.find((x) => x.id === id);
      const uit = d ? d.naar(waarden, ctx) : null;
      const tekst = uit && (uit.commando != null ? uit.commando : uit.toon);
      tel(tekst === slack, `gelijk aan Slack: ${id} stuurt "${uitleg(String(tekst))}" en dat is wat een lid typt`);
      if (tekst !== slack) continue;
      const r = await vraag(user, tekst);
      const doorLlm = r.antwoord === valbak && r.antwoord !== '' && !(bewijs && bewijs());
      tel(r.respond > 0 && !/Onbekend commando/i.test(r.antwoord) && !doorLlm && !(nee && nee.test(r.antwoord)),
        `gelijk aan Slack: ${id} wordt herkend door de bot (${r.respond} uitvoer, geen onbekend commando, niet de LLM-valbak, naam gevonden)`);
    }
    // Beheer: die commando's doet alleen de eigenaar (BEHEERDER_ID in index.js), en tests gebruiken alleen de seedleden UA..UF. Daarom
    // niet via de bot, maar tegen het register van de bot (geheimeCommandos): de tekst begint met de vaste woorden van een admin-regel, en
    // elke admin-regel heeft een definitie.
    {
      const register = h.index.geheimeCommandos('UA').filter((r) => r.admin === true);
      tel(register.length >= 9, `gelijk aan Slack: het register heeft ${register.length} admin-regels`);
      const beheer = [['missie_starten', {}], ['quiz_starten', {}], ['quiz_onthul', {}], ['kroket_van_de_dag', {}], ['rolwissel', { lid: 'UB', rol: 'Frituurmeester' }],
        ['uitlichten', { functie: 'gasten' }], ['onthoud', { tekst: 'de frituur is van Jan' }], ['vergeet', { zoekterm: 'Jan' }], ['kennisbank', {}]];
      for (const r of register) {
        const vast = r.cmd.split('[')[0].trim();
        const d = ACTIES.find((x) => x.sectie === 'beheer' && x.sleutels.includes(`cmd:${vast}`));
        tel(!!d, `gelijk aan Slack: de admin-regel "${r.cmd}" heeft een definitie in Beheer`);
        if (!d) continue;
        const uit = d.naar((beheer.find(([id]) => id === d.id) || [, {}])[1], ctx);
        const tekst = uit && (uit.commando != null ? uit.commando : uit.toon);
        tel(typeof tekst === 'string' && (tekst === vast || tekst.startsWith(`${vast} `)), `gelijk aan Slack: ${d.id} stuurt "${uitleg(String(tekst))}", de vaste woorden van "${r.cmd}"`);
        tel(typeof d.zichtbaar === 'function' && d.zichtbaar({ rollen: { beheerder: true } }) && !d.zichtbaar({ rollen: { opperkroket: true } }), `gelijk aan Slack: ${d.id} is alleen voor de beheerder`);
      }
      for (const [id] of beheer) tel(register.some((r) => (ACTIES.find((x) => x.id === id).sleutels || []).includes(`cmd:${r.cmd.split('[')[0].trim()}`)), `gelijk aan Slack: de definitie ${id} hoort bij een admin-regel in het register`);
    }
    // De Home-acties van Spelen (veiling_bied_*, de opties van het menu Spellen): de uitkomst moet een knop of keuze zijn die in
    // de echte Home staat, in de klassieke Home en in Home 2.0 (daar heeft elke optie een knop naslag_<optie>, geen keuzelijst).
    {
      const { verzendVorm } = require('../../app/acties.js');
      vol();
      const def = (id) => ACTIES.find((x) => x.id === id);
      for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
        const blocks = bouw('UA');
        for (const knop of ['veiling_bied_1', 'veiling_bied_3']) {
          const uit = def('veiling_bod').naar({}, maakCtx({ namen, knop: { action_id: knop } }));
          const vorm = verzendVorm(uit, blocks);
          tel(!vorm.fout && vorm.body.action.action_id === knop, `gelijk aan Slack: ${versie}: ${knop} gaat als dezelfde Home-knop (${vorm.fout || vorm.body.action.block_id})`);
        }
        // De grote knop van veiling_bod noemt de aangetikte knop zoals de Home hem noemt.
        for (const knop of ['veiling_bied_1', 'veiling_bied_3']) {
          const t = require('../../app/acties.js').knopTekst(def('veiling_bod'), maakCtx({ namen, knop: { action_id: knop } }), blocks);
          tel(/Bied \+[13]/.test(t) && t.endsWith(knop.endsWith('1') ? '+1' : '+3'), `gelijk aan Slack: ${versie}: de knop van ${knop} heet "${t}"`);
        }
        for (const [id, optie] of [['casino_naslag', 'casino'], ['veiling', 'veiling'], ['kvdd', 'kvdd'], ['winkel', 'winkel'], ['gasten_naslag', 'gasten']]) {
          // Klassiek: de keuze uit home_menu_spel. Home 2.0: de knop naslag_<optie> waarmee Spelen het scherm opent.
          const knop = versie === '2.0' ? { action_id: `naslag_${optie}` } : null;
          const vorm = verzendVorm(def(id).naar({}, maakCtx({ namen, knop })), blocks);
          const doel = versie === '2.0' ? vorm.body && vorm.body.action.action_id === `naslag_${optie}` : vorm.body && vorm.body.action.selected_option.value === optie;
          tel(!vorm.fout && doel, `gelijk aan Slack: ${versie}: het menu Spellen opent ${optie} (${vorm.fout || (versie === '2.0' ? 'knop' : 'keuzelijst')})`);
        }
        if (versie === '2.0') {
          const vorm = verzendVorm(def('winkel').naar({}, maakCtx({ namen })), blocks);
          console.log(`  (Home 2.0 heeft geen keuzelijst home_menu_spel: een keuze zonder knop geeft ${vorm.fout || 'een verzoek'}; zo opent de app het menu dan niet)`);
        }
      }
    }
    // R23: Home 2.0 heeft geen keuzelijsten. menuOpties vindt de opties via de knoppen naslag_<optie>, de keuze gaat als die knop, en
    // Vandaag zet die secties niet nog eens in "Ook vandaag".
    {
      const { menuOpties, MENUS, verzendVorm } = require('../../app/acties.js');
      const { homeDelen } = require('../../app/vandaag.js');
      for (const dag of ['schoon', 'vol']) {
        if (dag === 'vol') vol(); else schoon();
        const stand = await appStand('UA');
        for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
          const blocks = bouw('UA');
          for (const menu of Object.keys(MENUS)) {
            const opties = menuOpties(blocks, menu);
            tel(opties.length > 0, `gelijk aan Slack: ${dag}, ${versie}: ${menu} heeft ${opties.length} opties`);
            for (const o of opties) {
              const v = verzendVorm({ actie: { action_id: menu, keuze: o.value } }, blocks);
              tel(!v.fout, `gelijk aan Slack: ${dag}, ${versie}: ${menu} keuze ${o.value} gaat (${v.fout || v.body.action.action_id})`);
              // Het Rijk, Recht & Raad, Mijn status en Alle commando's (Taak 14): de definitie van de optie opent hetzelfde venster. De opties van
              // het menu Spellen zijn bij Taak 13 getoetst (daar is bingokaart een commando).
              if (menu !== 'home_menu_spel') {
                const d = require('../../app/acties.js').plekVan(`menu:${o.value}`);
                const knop = versie === '2.0' ? { action_id: `naslag_${o.value}` } : null;
                const w = d && verzendVorm(d.naar({}, maakCtx({ namen, knop })), blocks);
                const doel = w && !w.fout && (versie === '2.0' ? w.body.action.action_id === `naslag_${o.value}` : w.body.action.selected_option.value === o.value);
                tel(!!doel, `gelijk aan Slack: ${dag}, ${versie}: de definitie ${d && d.id} opent ${menu} ${o.value} (${w && (w.fout || 'ok')})`);
              }
            }
          }
          if (versie === '2.0') {
            const ook = JSON.stringify(homeDelen(blocks, stand).ook);
            tel(!/naslag_/.test(ook), `gelijk aan Slack: ${dag}, 2.0: geen naslagknop dubbel in Ook vandaag`);
          }
        }
      }
    }
    // Elk commando in de definities van Vandaag en Spelen moet de bot kennen (de stand van UA somt ze op).
    const bekend = new Set(((await appStand('UA')).commandos || []).map((c) => c.woord));
    for (const d of ACTIES.filter((x) => x.sectie !== 'beheer')) {
      for (const sl of d.sleutels.filter((k) => k.startsWith('cmd:'))) tel(bekend.has(sl.slice(4)), `gelijk aan Slack: ${sl} staat in de commandolijst van de bot`);
    }
    console.log(`gelijk aan Slack: ${ok} ✔, ${slecht} ✖`);
    if (slecht) fouten++;
  }

  console.log(`R26: ${gedektDoorTab.size} knoppen zonder definitie die een tab zelf stuurt:`);
  for (const s of [...gedektDoorTab].sort()) console.log(`  ${s}`);
  const lijst = [...alle.keys()].sort();
  for (const s of lijst) console.log(`  ${s} (${alle.get(s).join('; ')})`);
  if (lijst.length) faal(`zonder eigen scherm: ${lijst.length} sleutels (zie boven)`);
  h.ok(!lijst.length, 'elke sleutel heeft een eigen scherm');
  if (fouten) process.exitCode = 1;
});
