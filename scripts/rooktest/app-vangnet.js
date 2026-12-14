// Rooktest: het vangnet van De Tempel 2.0. Elk commando en elke Home-knop of menu-optie hoort een eigen scherm te
// hebben (app/acties.js). Deze test bouwt voor UA de stand en de Home (klassiek en Home 2.0, lege en volle dag) en
// drukt af wat nog geen scherm heeft. Zolang die lijst niet leeg is, eindigt hij met exit 1 (Taak 16 maakt hem groen).
// Het blok "gelijk aan Slack" (Taak 12 en volgende) stuurt de tekst van elke definitie met een commando-uitkomst door de
// commandoroute van de bot, zoals het harnas een slash-commando nabootst (h.commando), en eist dat de bot het kent.
// Run: `node scripts/rooktest/app-vangnet.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');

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
    h.schrijf('veiling.json', { status: 'open', weekStart: getMondayOfWeek(), artefact: { naam: 'Gouden Spatel', uitleg: 'glanst' }, biedingen: [] });
    h.schrijf('bamischijf.json', { actief: true, hp: 30, maxHp: 51, strijders: {}, vijand: { key: 'airfryer_kroket', naam: 'De Airfryer-Kroket' } });
    h.schrijf('personas.json', { g1: { naam: 'Gast Een', actief: true, vertrekOp: nu - MIN }, g2: { naam: 'Gast Twee', actief: true, vertrekOp: nu - MIN } });
    h.schrijf('regie.json', { ...leeg(), zaak: { id: `zaak-${nu}`, doel: 'UB', grond: 'kaarten', stemmen: {}, sluitTs: nu + 30 * MIN },
      verrassing: { id: 'hete_kroket', start: nu, tot: nu + 90 * MIN, kanaal: 'CKANAAL', ts: null, data: { houder: 'UA', deadline: nu + 30 * MIN, einde: nu + 90 * MIN, doorgaven: [] } },
      effecten: [{ id: 'dicht', soort: 'dicht', tot: nu + 60 * MIN, data: {} }, { id: `uitdaging_${nu}`, soort: 'uitdaging', tot: nu + 60 * MIN, data: { koploper: 'UA', hekkensluiter: 'UB', gebruikt: false } }] });
    const d1 = new Date(Date.parse(`${getMondayOfWeek()}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    h.schrijf('puntenhistorie.json', { dagen: { [getMondayOfWeek()]: { UA: 2, UB: 4 }, [d1]: { UA: 5, UB: 4 } } });
  };

  const alle = new Set();
  for (const [dag, opbouw] of [['schoon', schoon], ['vol', () => { schoon(); vol(); }]]) {
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      opbouw();
      const stand = await appStand('UA');
      const blocks = bouw('UA');
      const lijst = overig(stand, blocks);
      console.log(`${versie}, ${dag}: ${(stand.commandos || []).length} commando's, ${blocks.length} blokken, ${lijst.length} zonder scherm`);
      h.ok((stand.commandos || []).length > 0 && blocks.length > 3, `${versie}, ${dag}: stand en Home gebouwd`);
      lijst.forEach((s) => alle.add(s));
    }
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
    const vraag = async (user, tekst) => {
      // Een antwoord is een respond, een kanaalpost of een efemeer bericht (raadpleeg antwoordt met een post).
      const stand0 = h.antwoorden.length + h.posts.length + h.ephemeral.length;
      const antwoord = await h.commando(user, tekst);
      return { antwoord, respond: h.antwoorden.length + h.posts.length + h.ephemeral.length - stand0 };
    };
    const valbak = (await vraag('UA', 'zzzonbekendwoord')).antwoord;
    // [definitie, gebruiker, waarden, de tekst die een lid in Slack typt, mag de bot daarop nee zeggen]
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
    ];
    for (const [id, user, waarden, slack, nee] of monsters) {
      const d = ACTIES.find((x) => x.id === id);
      const uit = d ? d.naar(waarden, ctx) : null;
      const tekst = uit && (uit.commando != null ? uit.commando : uit.toon);
      tel(tekst === slack, `gelijk aan Slack: ${id} stuurt "${uitleg(String(tekst))}" en dat is wat een lid typt`);
      if (tekst !== slack) continue;
      const r = await vraag(user, tekst);
      const doorLlm = r.antwoord === valbak && r.antwoord !== '';
      tel(r.respond > 0 && !/Onbekend commando/i.test(r.antwoord) && !doorLlm && !(nee && nee.test(r.antwoord)),
        `gelijk aan Slack: ${id} wordt herkend door de bot (${r.respond} uitvoer, geen onbekend commando, niet de LLM-valbak, naam gevonden)`);
    }
    // Elk commando in de definities van Vandaag moet de bot kennen (de stand van UA somt ze op).
    const bekend = new Set(((await appStand('UA')).commandos || []).map((c) => c.woord));
    for (const d of ACTIES.filter((x) => x.tab === 'vandaag')) {
      for (const sl of d.sleutels.filter((k) => k.startsWith('cmd:'))) tel(bekend.has(sl.slice(4)), `gelijk aan Slack: ${sl} staat in de commandolijst van de bot`);
    }
    console.log(`gelijk aan Slack: ${ok} ✔, ${slecht} ✖`);
    if (slecht) fouten++;
  }

  const lijst = [...alle].sort();
  for (const s of lijst) console.log(`  ${s}`);
  if (lijst.length) faal(`zonder eigen scherm: ${lijst.length} sleutels (zie boven)`);
  h.ok(!lijst.length, 'elke sleutel heeft een eigen scherm');
  if (fouten) process.exitCode = 1;
});
