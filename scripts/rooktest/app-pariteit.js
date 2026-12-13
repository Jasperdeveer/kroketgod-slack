// Rooktest: alles wat de Home in Slack toont, toont De Tempel ook (spec §6). Voor de klassieke Home en Home 2.0, op een
// schone en op een volle dag, gaat elke knop, keuze, veld en elk woord door de bloklaag van de app (app/tempellaag.js),
// samen met de schermen achter de menurijen. Ontbreekt er iets, dan noemt de melding de sleutel of het woord.
// Na een nieuwe functie van de bot: draai dit, en wat ontbreekt staat in de uitvoer.
// Run: `node scripts/rooktest/app-pariteit.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { tempelNaarHtml, menuScherm } = require('../../app/tempellaag.js');
const { vergelijk } = require('../../lib/apppariteit.js');

const MIN = 60_000;

harnas(async (h) => {
  const { bouwAppHome2Blocks, bouwAppHomeBlocks } = h.index;
  const nu = Date.now();
  const vandaagIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
  const leeg = () => ({ schatkist: 0, zaak: null, effecten: [], log: [], verrassing: null });
  // Dezelfde opbouw als scripts/rooktest/home2.js (overgenomen, niet geïmporteerd).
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
  const vol = () => { // een volle dag: alles tegelijk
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

  // De namen zoals de app ze krijgt (index.js, deps.namen van de appserver): de bijnamen uit members.json.
  const namen = Object.fromEntries(Object.entries(h.lees('members.json')).map(([id, m]) => [id, m.bijnaam]));
  const ctx = { namen, schermId: 'home' };
  const kort = (lijst) => lijst.slice(0, 12).join(' · ') + (lijst.length > 12 ? ` … (+${lijst.length - 12})` : '');

  for (const [dag, opbouw] of [['schoon', schoon], ['vol', () => { schoon(); vol(); }]]) {
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      opbouw();
      const blocks = bouw('UA');
      const html = tempelNaarHtml(blocks, { ...ctx, home: true });
      const menus = [...html.matchAll(/data-menu="([^"]+)"/g)].map(([, s]) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      const schermen = menus.map((s) => [s, menuScherm(blocks, s, ctx)]);
      const zonder = schermen.filter(([, m]) => !m).map(([s]) => s);
      const naam = `${versie}, ${dag}`;
      h.ok(blocks.length > 3 && /tl-profiel/.test(html), `${naam}: de Home tekent (${blocks.length} blokken, profielkaart)`);
      h.ok(!zonder.length, `${naam}: elke menurij heeft een scherm (${menus.length} menu's${zonder.length ? `; zonder: ${zonder.join(', ')}` : ''})`);
      const v = vergelijk(blocks, [html, ...schermen.filter(([, m]) => m).map(([, m]) => m.html)], ctx);
      h.ok(!v.bedieningOntbreekt.length, `${naam}: geen knop, keuze of veld kwijt${v.bedieningOntbreekt.length ? ` (ontbreekt: ${kort(v.bedieningOntbreekt)})` : ''}`);
      h.ok(!v.tekstOntbreekt.length, `${naam}: geen woord kwijt${v.tekstOntbreekt.length ? ` (ontbreekt: ${kort(v.tekstOntbreekt)})` : ''}`);
    }
  }
});
