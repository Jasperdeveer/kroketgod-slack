// Rooktest: alles wat de Home in Slack toont, toont De Tempel ook (spec §6 en §8, "app = Slack"). Voor de klassieke Home en
// Home 2.0, op een schone en op een volle dag, telt als "in de app" de som van de vijf tabs zoals de browser ze tekent:
// Vandaag (vandaagHtml met "Ook vandaag" door de bloklaag), Spelen (alles uitgeklapt), Het Rijk en Ik, elk met het scherm
// achter hun ingang Naslag (De Tempel 3, F6: naslagHtml, één tik verder in dezelfde tab). De stand is die van
// appStand(lid), de Home die van de bot, voor zes leden: zonder rol, profeet, Zwarte Korst, opperkroket, beheerder en een lid op
// een zegendag. Een woord of knop telt als gedekt zoals hieronder staat (bedieningOntbreekt en de whitelists, elk met reden);
// verder houdt de test controles dat een verzonnen knop of woord gemeld wordt. Ontbreekt er iets, dan noemt de melding de
// sleutel of het woord.
// Na een nieuwe functie van de bot: draai dit, en wat ontbreekt staat in de uitvoer.
// Run: `node scripts/rooktest/app-pariteit.js`.
'use strict';
const harnas = require('./harnas.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');
const { tempelNaarHtml } = require('../../app/tempellaag.js');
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
      // Spelen met heel Overig en het scherm achter Naslag erbij (één tik, geen vel). De chips achter "meer" staan er ook
      // dicht in (hidden), dus die tellen vanzelf mee.
      Spelen.spelenHtml(stand, blocks, { alles: true }) + Spelen.naslagHtml(stand, blocks),
      Rijk.rijkHtml(stand, blocks) + Rijk.naslagHtml(stand, blocks),
      IkTab.ikHtml(stand, blocks),
    ];
    return { delen, ook: d.ook };
  }

  // Wat bewust niet als knop in een tab staat, met de reden (elk punt wordt in het verslag van Taak 16 genoemd).
  const BEDIENING_NIET_NODIG = {
    'knop:home_verversen:': 'Ververs-knop: de app ververst door te trekken en vanzelf (app.js, ververs); een knop is er overbodig',
  };
  // Woorden die in Slack alleen een titel of kolomkop zijn en daarom niet als los woord in de tabs hoeven. Elke regel geldt
  // alleen voor een woord waarvan de bron (de tekst waaruit het komt) aan `bron` voldoet, dus niet voor dat woord in een zin.
  const WOORD_NIET_NODIG = [
    { woord: 'open', bron: /^Open$/, reden: 'de bare knoptekst "Open" op elke naslag_<optie>-knop van Home 2.0: in de app is de hele rij de knop (met ›)' },
    { woord: 'lid', bron: /^Lid$/, reden: 'kolomkop van de ingeklapte tabel Ranglijst in Home 2.0; Het Rijk toont dezelfde ranglijst uit de stand als podium en lijst' },
    { woord: 'spellen', bron: /^\W*Spellen$/u, reden: 'titel van de ingeklapte container met naslagknoppen (Home 2.0); Spelen toont diezelfde opties onder Naslag' },
    { woord: 'deadlines', bron: /UW BEURT: deadlines/, reden: 'titel van de container met deadlines in Home 2.0; Vandaag toont ze als kaarten onder "Wat openstaat" (of, zonder item, onder "Wacht op u")' },
  ];
  const zonderWhitelist = (lijst) => lijst.filter((t) => {
    const m = /^"([^"]+)" \(uit: (.*)\)$/s.exec(t);
    return !(m && WOORD_NIET_NODIG.some((w) => w.woord === m[1] && w.bron.test(m[2].trim())));
  });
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

  // De rollen zoals de handlers ze lezen, voor seedleden: UC Profeet van de Week, UB draagt de Zwarte Korst, UE heeft de rang
  // Opperkroket (decreet). De beheerder is de vaste eigenaar-id van index.js (BEHEERDER_ID, geen env): die staat niet in de
  // seedleden, dus wordt hij hier als lid "Omega" in de testmap gezet (alleen state van de rooktest) om zijn Home te meten.
  const eigenaar = h.index.OPPERKROKET_ID;
  const zetRollen = () => {
    const week = getMondayOfWeek();
    h.schrijf('profeet.json', { userId: 'UC', weekStart: week });
    h.schrijf('zwartekorst.json', { weekStart: week, houderId: 'UB', bedeGebruikt: false });
    h.schrijf('roem.json', { ...h.lees('roem.json'), UE: 150 });
    const leden = h.lees('members.json');
    if (!leden[eigenaar]) h.schrijf('members.json', { ...leden, [eigenaar]: { ...leden.UA, bijnaam: 'Omega', naam: 'Omega', voornaam: 'omega' } });
    namen[eigenaar] = 'Omega';
  };
  const zegendag = () => h.schrijf('regie.json', { ...h.lees('regie.json'), effecten: [...(h.lees('regie.json').effecten || []),
    { id: 'zegendag', soort: 'zegendag', tot: nu + 3_600_000, data: { gezegend: [] } }] });
  // [naam, lid, wat de stand van dat lid moet zeggen (anders meet de test niets), vooraf]
  const PROFIELEN = [
    ['geen rol', 'UA', (s) => Object.values(s.rollen).every((x) => !x) && !s.mag.dagZegen],
    ['profeet', 'UC', (s) => s.rollen.profeet],
    ['zwarte korst', 'UB', (s) => s.rollen.zwarteKorst],
    ['opperkroket', 'UE', (s) => s.rollen.opperkroket && !s.rollen.beheerder],
    ['beheerder', eigenaar, (s) => s.rollen.beheerder],
    ['zegendag', 'UD', (s) => s.mag.dagZegen && !s.rollen.profeet, zegendag],
  ];

  // Wat de test niet mag missen: met een verzonnen knop en woord in de Home meldt hij beide, en de whitelist en jokertekens
  // verbergen ze niet. Eén keer per Home-versie, tegen de echte tabs.
  function controle(naam, blocks, delen, stand) {
    // De zin staat vooraan: bij een woord dat twee keer voorkomt telt de eerste bron.
    const nep = [{ type: 'section', text: { type: 'mrkdwn', text: 'Zeg deadlines fantoomwoord' } }, ...blocks,
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Fantoomknop' }, action_id: 'zz_nep_knop', value: 'v' },
        { type: 'button', text: { type: 'plain_text', text: 'Fantoom' }, action_id: 'naslag_zz_nep' }] }];
    const mist = bedieningOntbreekt(nep, delen, stand, []);
    const woorden = zonderWhitelist(vergelijk(nep, delen, ctx).tekstOntbreekt).join(' ');
    h.ok(mist.includes('knop:zz_nep_knop:v') && mist.includes('knop:naslag_zz_nep:'), `${naam}: controle, een verzonnen Home-knop (ook als naslag_) wordt gemeld`);
    h.ok(/fantoomwoord/.test(woorden) && /"deadlines"/.test(woorden), `${naam}: controle, een verzonnen woord en een whitelist-woord (deadlines) in een zin worden gemeld`);
    h.ok(!bedieningOntbreekt(blocks, delen, stand, []).length && !zonderWhitelist(vergelijk(blocks, delen, ctx).tekstOntbreekt).length, `${naam}: controle, de echte Home meldt niets`);
  }

  for (const [dag, opbouw] of [['schoon', schoon], ['vol', () => { schoon(); vol(); }]]) {
    for (const [versie, bouw] of [['klassiek', bouwAppHomeBlocks], ['2.0', bouwAppHome2Blocks]]) {
      for (const [profiel, lid, kloptStand, vooraf] of PROFIELEN) {
        opbouw();
        zetRollen();
        if (vooraf) vooraf();
        const stand = await appStand(lid);
        const blocks = bouw(lid);
        const { delen } = appHtml(stand, blocks);
        const naam = `${versie}, ${dag}, ${profiel}`;
        h.ok(kloptStand(stand), `${naam}: de stand van ${lid} heeft de rol of dag die dit profiel meet`);
        h.ok(blocks.length > 3 && delen.every((x) => x.length > 100), `${naam}: Home en de vier tabs tekenen (${blocks.length} blokken)`);
        const mist = bedieningOntbreekt(blocks, delen, stand, []);
        h.ok(!mist.length, `${naam}: geen knop, keuze of veld kwijt (${bedieningVanBlokken(blocks).length} sleutels)${mist.length ? ` (ontbreekt: ${kort(mist)})` : ''}`);
        const tekstMist = zonderWhitelist(vergelijk(blocks, delen, ctx).tekstOntbreekt);
        h.ok(!tekstMist.length, `${naam}: geen woord kwijt${tekstMist.length ? ` (ontbreekt: ${kort(tekstMist)})` : ''}`);
        if (dag === 'vol' && profiel === 'geen rol') controle(`${versie}, ${dag}`, blocks, delen, stand);
      }
    }
  }
});
