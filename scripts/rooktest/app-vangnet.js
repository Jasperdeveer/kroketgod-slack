// Rooktest: het vangnet van De Tempel 2.0. Elk commando en elke Home-knop of menu-optie hoort een eigen scherm te
// hebben (app/acties.js). Deze test bouwt voor UA de stand en de Home (klassiek en Home 2.0, lege en volle dag) en
// drukt af wat nog geen scherm heeft. Zolang die lijst niet leeg is, eindigt hij met exit 1 (Taak 16 maakt hem groen).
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
  const lijst = [...alle].sort();
  for (const s of lijst) console.log(`  ${s}`);
  if (lijst.length) faal(`zonder eigen scherm: ${lijst.length} sleutels (zie boven)`);
  h.ok(!lijst.length, 'elke sleutel heeft een eigen scherm');
  if (fouten) process.exitCode = 1;
});
