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
    for (const d of ACTIES.filter((x) => x.tab === 'vandaag' || x.tab === 'spelen')) {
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
