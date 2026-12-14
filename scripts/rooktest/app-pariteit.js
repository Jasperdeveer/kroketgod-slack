// Rooktest: alles wat de Home in Slack toont, toont De Tempel ook (spec §6 en §8, "app = Slack"). Voor de klassieke Home en
// Home 2.0, op een schone en op een volle dag, telt als "in de app" de som van de vijf tabs zoals de browser ze tekent:
// Vandaag (vandaagHtml met "Ook vandaag" door de bloklaag), Spelen (alles uitgeklapt), Het Rijk en Ik, plus de menuschermen
// van de bloklaag (menuScherm) voor wat de tabs nog als menurij tonen. De stand is die van appStand('UA'), de Home die van
// de bot. Ontbreekt er iets, dan noemt de melding de sleutel of het woord.
// Na een nieuwe functie van de bot: draai dit, en wat ontbreekt staat in de uitvoer.
// Run: `node scripts/rooktest/app-pariteit.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { tempelNaarHtml, menuScherm } = require('../../app/tempellaag.js');
const Vandaag = require('../../app/vandaag.js');
const Spelen = require('../../app/spelen.js');
const Rijk = require('../../app/rijk.js');
const IkTab = require('../../app/ik-tab.js');
const Acties = require('../../app/acties.js');
const { vergelijk, bedieningVanBlokken, bedieningVanTabs, sleutelIn } = require('../../lib/apppariteit.js');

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
  const { appStand } = h.index;

  // Wat de app van deze stand en Home tekent: precies de aanroepen van de teken()-functies van de tabs in de browser.
  function appHtml(stand, blocks) {
    const blok = (bl) => (bl.length ? tempelNaarHtml(bl, { ...ctx, home: true }) : '');
    const d = Vandaag.homeDelen(blocks, stand);
    const def = Acties.plekVan('cmd:opdrachten');
    const delen = [
      Vandaag.vandaagHtml(stand, { ctx, wieExtra: d.wieExtra, voet: d.voet, opdrachtenId: def ? def.id : '', meldingHtml: blok(d.melding), ookVandaagHtml: blok(d.ook) }),
      Spelen.spelenHtml(stand, blocks, { alles: true }),
      Rijk.rijkHtml(stand, blocks),
      IkTab.ikHtml(stand, blocks),
    ];
    return { delen, ook: d.ook };
  }

  // Wat bewust niet als knop in een tab staat, met de reden (elk punt wordt in het verslag van Taak 16 genoemd).
  const BEDIENING_NIET_NODIG = {
    'knop:home_verversen:': 'Ververs-knop: de app ververst door te trekken en vanzelf (app.js, ververs); een knop is er overbodig',
  };
  // Woorden die geen betekenis dragen buiten Slack en daarom niet in de tabs hoeven.
  const WOORD_NIET_NODIG = {
    open: 'het werkwoord op elke naslag_<optie>-knop van Home 2.0 ("Open"): in de app is de hele rij de knop (met ›)',
  };
  // Een knop of keuze van de Home is gedekt als een tab hem zelf tekent (data-vd-actie, de menurijen), of als zijn sleutel een
  // zichtbare definitie heeft (Acties.plekVan: een eigen scherm dat hetzelfde verstuurt). Home 2.0 heeft naslag_<optie> in
  // plaats van de keuzelijst: die is gedekt als de tabs de optie als rij tonen.
  function bedieningOntbreekt(blocks, delen, stand, extraHtml) {
    const html = [...delen, ...extraHtml];
    const gedekt = bedieningVanTabs(html.join(''));
    const zichtbaar = (d) => !d || typeof d.zichtbaar !== 'function' || d.zichtbaar(stand);
    return vergelijk(blocks, html, ctx).bedieningOntbreekt.filter((k) => {
      if (BEDIENING_NIET_NODIG[k]) return false;
      if (sleutelIn(k, gedekt)) return false;
      const [soort, id, ...rest] = k.split(':');
      if (soort === 'knop') {
        if (id.startsWith('naslag_') && sleutelIn(`keuze:x:${id.slice(7)}`, gedekt.map((g) => g.replace(/^keuze:[^:]*:/, 'keuze:x:')))) return false;
        const d = Acties.plekVan(`knop:${id}`);
        return !(d && zichtbaar(d));
      }
      if (soort === 'keuze') {
        const d = Acties.plekVan(`menu:${rest.join(':')}`);
        return !(d && zichtbaar(d));
      }
      return true;
    });
  }

  for (const [dag, opbouw] of [['schoon', schoon], ['vol', () => { schoon(); vol(); }]]) {
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      opbouw();
      const stand = await appStand('UA');
      const blocks = bouw('UA');
      const { delen } = appHtml(stand, blocks);
      const naam = `${versie}, ${dag}`;
      h.ok(blocks.length > 3 && delen.every((x) => x.length > 100), `${naam}: Home en de vier tabs tekenen (${blocks.length} blokken)`);
      const v = vergelijk(blocks, delen, ctx);
      const mist = bedieningOntbreekt(blocks, delen, stand, []);
      h.ok(!mist.length, `${naam}: geen knop, keuze of veld kwijt (${bedieningVanBlokken(blocks).length} sleutels)${mist.length ? ` (ontbreekt: ${kort(mist)})` : ''}`);
      if (versie === '2.0' && dag === 'vol') { // controle: de test ziet het als een tab ontbreekt
        h.ok(vergelijk(blocks, delen.slice(0, 1), ctx).tekstOntbreekt.length > 0 && vergelijk(blocks, [''], ctx).bedieningOntbreekt.length > 0,
          `${naam}: controle, zonder Spelen, Het Rijk en Ik meldt de test wat ontbreekt`);
      }
      const tekstMist = v.tekstOntbreekt.filter((t) => !WOORD_NIET_NODIG[/^"([^"]+)"/.exec(t)[1]]);
      h.ok(!tekstMist.length, `${naam}: geen woord kwijt${tekstMist.length ? ` (ontbreekt: ${kort(tekstMist)})` : ''}`);
    }
  }
});
