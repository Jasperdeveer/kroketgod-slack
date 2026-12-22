// De Tempel 2.0, Vandaag (app/vandaag.js, spec §2): wat Vandaag met de hand toont, en wat er van de Home overblijft
// voor "Ook vandaag". Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { GEDEKT, ookVandaag, homeDelen, vandaagHtml, aftelTekst } = require('../app/vandaag.js');

const sec = (block_id, text, accessory) => ({ type: 'section', block_id, text: { type: 'mrkdwn', text }, ...(accessory ? { accessory } : {}) });
const knop = (action_id, text, extra = {}) => ({ type: 'button', text: { type: 'plain_text', text, emoji: true }, action_id, ...extra });
const ctxBlok = (block_id, text) => ({ type: 'context', ...(block_id ? { block_id } : {}), elements: [{ type: 'mrkdwn', text }] });
const ids = (blocks) => blocks.map((b) => b.block_id || b.type);

// De stand zoals lib/appstand.js hem maakt, voor Alfa (UA).
function stand(over = {}) {
  return {
    ik: { id: 'UA', naam: 'Alfa', rang: 'Paneerknecht', emoji: '🥩', punten: 5, roem: 19, positie: 1, van: 6, volgende: { kort: 'Frituurridder', nog: 11 } },
    leden: [{ id: 'UA', naam: 'Alfa', rang: 'Paneerknecht', emoji: '🥩', punten: 5 }, { id: 'UB', naam: 'Bravo', rang: 'Paneerknecht', emoji: '🥩', punten: 4 }],
    beurt: {
      opdrachten: [
        { tekst: 'Eer twee mede-leden', nu: 0, doel: 2, beloning: 2, klaar: false, wanneer: 'dag', noot: '' },
        { tekst: 'Offer aan het Grote Vetbad', nu: 1, doel: 1, beloning: 1, klaar: true, wanneer: 'dag', noot: 'herkansing' },
        { tekst: 'Win drie duels deze week', nu: 1, doel: 3, beloning: 4, klaar: false, wanneer: 'week', noot: '' },
      ],
      acties: [
        { action_id: 'open_raadpleeg', tekst: 'Raadpleeg', status: 'Vandaag nog: horoscoop · biecht' },
        { action_id: 'open_duel', tekst: '⚔️ Duelleren', status: 'Nog 1 duel vandaag' },
      ],
      status: ['🔱 *Raadpleeg de Kroket God* · _versie 6.0_ — Vandaag nog: horoscoop · biecht'],
      deadlines: [
        { tekst: '📖 *Bravo* deed u iets aan (hij kraakte uw kluis). Nog 72 uur om te kiezen.', knoppen: [
          { action_id: 'claim_vergeven_UB', tekst: '🕊️ Vergeven' }, { action_id: 'claim_laten_UB', tekst: '🤷 Laten liggen' }] },
        { tekst: '⚖️ *Licht tribunaal* over Bravo, stem vóór 12:24.', knoppen: [{ action_id: 'regie_zaak_vrij', tekst: 'Vrijspraak', value: 'zaak-1' }] },
        { tekst: '🟨 *Gele-kaartstemming* over Echo. Stem met een reactie op het bericht in het kanaal.', knoppen: [] },
      ],
    },
    vijand: {
      naam: 'De Airfryer-Kroket', emoji: '🐉', beeld: null, hp: 30, maxHp: 51, schade: 4, strijders: 2, aanvallenOver: 1,
      knoppen: [{ action_id: 'bamischijf_aanval', tekst: '⚔️ Val aan' }, { action_id: 'bamischijf_offer', tekst: '🔥 Offer-aanval (1 pt)' }],
      regels: ['✨ _Hete lucht: slaat 15% vaker terug_'], razend: false,
    },
    vandaag: ['⏳ Casino dicht tot 12:54'],
    seizoen: null,
    titels: [],
    rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
    commandos: [],
    ...over,
  };
}

const NU = Date.UTC(2026, 11, 14, 11, 0); // maandag 14 december 2026, 12:00 in Amsterdam
const tel = (html, deel) => html.split(deel).length - 1;

test('vandaag: GEDEKT noemt de groepen die Vandaag met de hand toont', () => {
  assert.deepEqual(GEDEKT, ['kop', 'wie', 'voortgang', 'vandaag', 'beurt', 'weekvijand', 'melding', 'extra']);
});

test('vandaag: het perkament en de kaart van de Rotte Kroket komen in Ook vandaag', () => {
  const home = [
    { type: 'header', block_id: 'top_kop_0', text: { type: 'plain_text', text: '⚜️ Alfa' } },
    sec('top_wie_1', '🥩 Paneerknecht · *5* kroketpunten · 19 roem · #1 van 6'),
    { type: 'divider', block_id: 'top_perkament_2' },
    sec('top_perkament_3', '📜 *Een verzegeld perkament* ligt voor u klaar.', knop('verborgenhand_open', 'Open het perkament')),
    { type: 'actions', block_id: 'top_rottekroket_4', elements: [knop('rk_snipper_open', '🥀 Uw snipper')] },
  ];
  const ook = ookVandaag(home);
  assert.deepEqual(ids(ook), ['top_perkament_2', 'top_perkament_3', 'top_rottekroket_4']);
  assert.equal(ook[1].accessory.action_id, 'verborgenhand_open');
  assert.equal(ook[2].elements[0].action_id, 'rk_snipper_open');
});

test('vandaag: gedekte groepen niet dubbel', () => {
  const home = [
    sec('top_vandaag_5', '*VANDAAG*\n> ⏳ Casino dicht tot 12:54'),
    sec('top_beurt_6', '*UW BEURT*\n_Vandaag_'),
    { type: 'actions', block_id: 'top_beurt_7', elements: [knop('open_duel', '⚔️ Duelleren')] },
    sec('top_verbannen_9', '⛔ *U bent verbannen.*'),
    sec('top_weekvijand_10', '*🐉 DE AIRFRYER-KROKET*'),
    { type: 'actions', block_id: 'top_weekvijand_11', elements: [knop('bamischijf_aanval', '⚔️ Val aan')] },
    sec('top_melding_12', '> U vergaf Bravo.'),
    sec('top_extra_13', 'Het tribunaalbord'),
  ];
  const ook = ookVandaag(home);
  assert.deepEqual(ids(ook), ['top_verbannen_9']);
  for (const b of ook) assert.doesNotMatch(b.block_id, /^top_(beurt|weekvijand|vandaag|melding|extra)_/);
});

test('vandaag: menu, verversknop en de laatste context-regel tellen als gedekt, de rest blijft op volgorde', () => {
  const menus = { type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_spel', placeholder: { type: 'plain_text', text: '🎮 Spellen' }, options: [] }] };
  const home = [
    sec('top_kop_0', 'x'),
    sec('top_perkament_1', 'perkament'),
    { type: 'context', elements: [{ type: 'mrkdwn', text: '_(De Home-tab is te vol; een deel is weggelaten.)_' }] },
    menus,
    { type: 'actions', elements: [knop('home_verversen', '🔄 Verversen')] },
    ctxBlok(null, 'Kroket God 6.0 · roem blijft eeuwig · bijgewerkt 11:54'),
  ];
  const d = homeDelen(home);
  assert.deepEqual(ids(d.ook), ['top_perkament_1', 'context']);
  assert.deepEqual(ids(d.menus), ['home_menus']);
  assert.equal(d.voet, 'Kroket God 6.0 · roem blijft eeuwig · bijgewerkt 11:54');
  assert.deepEqual(ids(ookVandaag(home)), ['top_perkament_1', 'context']);
});

test('vandaag: een verversknop naast een andere knop laat die andere staan', () => {
  const home = [{ type: 'actions', block_id: 'x', elements: [knop('home_verversen', '🔄 Verversen'), knop('iets_anders', 'Iets')] }];
  const ook = ookVandaag(home);
  assert.equal(ook.length, 1);
  assert.deepEqual(ook[0].elements.map((e) => e.action_id), ['iets_anders']);
});

test('vandaag: de melding, het antwoord van een commando en de extra regels van wie u bent komen uit de Home', () => {
  const home = [
    { type: 'header', block_id: 'top_kop_0', text: { type: 'plain_text', text: '⚜️ Alfa' } },
    sec('top_melding_1', '> 🕊️ U vergaf Bravo.'),
    sec('top_extra_2', '*Tribunaalbord*'),
    { type: 'divider', block_id: 'top_extra_3' },
    sec('top_wie_4', '🥩 Paneerknecht · *5* kroketpunten · 19 roem · #1 van 6\n🤝 Bondgenoot: *Bravo*'),
    ctxBlok('top_voortgang_5', '`▓▓░░` *19/30* roem — nog 11 tot Frituurridder'),
  ];
  const d = homeDelen(home);
  assert.deepEqual(ids(d.melding), ['top_melding_1', 'top_extra_2', 'top_extra_3']);
  assert.equal(d.wieExtra, '🤝 Bondgenoot: *Bravo*');
  assert.deepEqual(d.ook, []);
  assert.equal(d.voet, '', 'een context-regel in een gedekte groep is niet de voet');
});

const container = (titel, kinderen, dicht = false) => ({ type: 'container', title: { type: 'plain_text', text: titel }, child_blocks: kinderen, is_collapsible: true, default_collapsed: dicht });
function home2() {
  return [
    { type: 'header', block_id: 'top_kop_0', text: { type: 'plain_text', text: '⚜️ Alfa' } },
    { type: 'alert', level: 'error', text: { type: 'plain_text', text: 'U bent verbannen.' } },
    { type: 'alert', level: 'warning', text: { type: 'plain_text', text: 'Hete Kroket: geef hem door' } },
    container('UW BEURT: deadlines (1/2)', [sec(undefined, 'Hete Kroket')]),
    container('VANDAAG', [sec(undefined, '> ⏳ Casino dicht')]),
    { type: 'carousel', elements: [{ type: 'card', title: { type: 'plain_text', text: '⚔️ Duelleren' }, actions: [knop('open_duel', '⚔️ Duelleren')] }] },
    container('UW OPDRACHTEN', [sec(undefined, 'Eer twee mede-leden')]),
    { type: 'data_visualization', title: 'Uw week', chart: { type: 'line', series: [] } },
    { type: 'card', title: { type: 'plain_text', text: '🐉 DE AIRFRYER-KROKET' }, subtitle: { type: 'plain_text', text: '30/51 HP' }, actions: [knop('bamischijf_aanval', '⚔️ Val aan')] },
    { type: 'card', title: { type: 'plain_text', text: 'Iets nieuws' }, body: { type: 'mrkdwn', text: 'een nieuwe kaart' } },
    container('Ranglijst', [sec(undefined, 'tabel')], true),
    container('Spellen', [sec(undefined, 'Casino', knop('naslag_casino', 'Open'))], true),
    { type: 'actions', elements: [knop('home_verversen', '🔄 Verversen')] },
    ctxBlok(null, 'Kroket God 6.0 · bijgewerkt 11:54'),
  ];
}

test('vandaag: Home 2.0, alleen wat Vandaag niet zelf toont komt in Ook vandaag', () => {
  const d = homeDelen(home2(), stand());
  assert.deepEqual(d.ook.map((b) => b.type), ['alert', 'data_visualization', 'card']);
  assert.equal(d.ook[0].level, 'error');
  assert.equal(d.ook[2].title.text, 'Iets nieuws');
  assert.deepEqual(d.menus.map((b) => b.title.text), ['Ranglijst', 'Spellen']);
  assert.equal(d.voet, 'Kroket God 6.0 · bijgewerkt 11:54');
});

test('vandaag: Home 2.0, een waarschuwing, carrousel of HP-kaart die de stand niet heeft, komt in Ook vandaag', () => {
  const leeg = stand({ vijand: null, vandaag: [], beurt: { opdrachten: [], acties: [], status: [], deadlines: [] } });
  const titels = (bl) => bl.map((b) => b.type === 'alert' ? `alert:${b.level}` : (b.title && b.title.text) || b.type);
  assert.deepEqual(titels(ookVandaag(home2(), leeg)), ['alert:error', 'alert:warning', 'UW BEURT: deadlines (1/2)', 'VANDAAG',
    'carousel', 'UW OPDRACHTEN', 'data_visualization', '🐉 DE AIRFRYER-KROKET', 'Iets nieuws']);
  // zonder stand ook: dan laat Vandaag niets weg wat het niet zelf toont
  assert.equal(ookVandaag(home2()).length, 9);
  // per onderdeel: alleen wat de stand heeft, valt weg
  const alleenVijand = stand({ beurt: { opdrachten: [], acties: [], status: [], deadlines: [] }, vandaag: [] });
  assert.deepEqual(titels(ookVandaag(home2(), alleenVijand)), ['alert:error', 'alert:warning', 'UW BEURT: deadlines (1/2)', 'VANDAAG',
    'carousel', 'UW OPDRACHTEN', 'data_visualization', 'Iets nieuws']);
});

test('vandaag: lukte de Home niet, dan de uitleg op de plek van Ook vandaag', () => {
  const html = vandaagHtml(stand(), { nu: NU, homeFout: ['Vandaag laat even op zich wachten', 'Trek het scherm <omlaag>.'] });
  assert.match(html, /<div class="leeg perkament vd-homefout" role="status"><p class="leeg-titel">Vandaag laat even op zich wachten<\/p><p>Trek het scherm &lt;omlaag&gt;\.<\/p><\/div>/);
  assert.ok(html.indexOf('class="eindbaas') < html.indexOf('vd-homefout'));
  assert.doesNotMatch(vandaagHtml(stand(), { nu: NU }), /vd-homefout/);
  assert.doesNotMatch(vandaagHtml(stand(), { nu: NU, homeFout: null }), /vd-homefout/);
});

test('vandaag: elke balk heeft een naam voor de schermlezer', () => {
  const html = vandaagHtml(stand(), { nu: NU });
  const balken = [...html.matchAll(/<progress\b[^>]*>/g)].map(([m]) => m);
  assert.equal(balken.length, 4, 'roem, twee open opdrachten, de eindbaas');
  for (const b of balken) assert.match(b, /\saria-label="[^"]+"/, b);
  assert.match(html, /aria-label="Roem tot Frituurridder"/);
  assert.match(html, /aria-label="Voortgang van de opdracht"/);
  assert.match(html, /aria-label="Levenspunten van De Airfryer-Kroket"/);
  const vies = vandaagHtml(stand({ vijand: { ...stand().vijand, naam: '"><b>' } }), { nu: NU });
  assert.match(vies, /aria-label="Levenspunten van &quot;&gt;&lt;b&gt;"/);
});

test('vandaag: geen Home, geen delen', () => {
  for (const leeg of [null, undefined, [], 'kapot']) {
    assert.deepEqual(homeDelen(leeg), { ook: [], melding: [], menus: [], wieExtra: '', voet: '' });
  }
  assert.deepEqual(ookVandaag([null, 3, { type: 'divider' }]).map((b) => b.type), ['divider']);
});

test('vandaag: geen vijand, geen eindbaas', () => {
  const html = vandaagHtml(stand({ vijand: null }), { nu: NU });
  assert.equal(html.includes('class="eindbaas'), false);
  assert.equal(html.includes('bamischijf_aanval'), false);
});

test('vandaag: de eindbaas met HP, strijders, schade, regels en de knoppen van de bot', () => {
  const html = vandaagHtml(stand(), { nu: NU });
  assert.equal(html.match(/class="eindbaas[\s"]/g).length, 1);
  assert.match(html, /De Airfryer-Kroket/);
  assert.match(html, /<progress class="eindbaas-balk" value="30" max="51"/);
  assert.match(html, /51 HP/);
  assert.match(html, /2 strijders/);
  assert.match(html, /uw schade: <b>4<\/b>/);
  assert.match(html, /nog 1 aanval vandaag/);
  assert.match(html, /<em>Hete lucht: slaat 15% vaker terug<\/em>/);
  assert.match(html, /data-vd-actie="bamischijf_aanval"[^>]*>⚔️ Val aan</);
  assert.match(html, /data-vd-actie="bamischijf_offer"[^>]*>🔥 Offer-aanval \(1 pt\)</);
  assert.doesNotMatch(html, /eindbaas--razend/);

  const razend = vandaagHtml(stand({ vijand: { ...stand().vijand, razend: true, aanvallenOver: 0, knoppen: [] } }), { nu: NU });
  assert.match(razend, /class="eindbaas[^"]*eindbaas--razend/);
  assert.match(razend, /razend/);
  assert.match(razend, /vandaag aangevallen/);
  assert.doesNotMatch(razend, /data-vd-actie="bamischijf_/);
});

test('vandaag: de eerste vandaag-regel groot, de rest klein', () => {
  const html = vandaagHtml(stand({ vandaag: ['een', 'twee', 'drie', 'vier'] }), { nu: NU });
  assert.equal(tel(html, 'class="vd-uitspraak"'), 1);
  assert.equal(tel(html, 'class="vd-regel"'), 3);
  assert.ok(html.indexOf('een') < html.indexOf('twee'));
  assert.match(html, /class="vd-uitspraak">een</);
});

test('vandaag: tekst door opmaak', () => {
  const html = vandaagHtml(stand({ vandaag: ['*vet* <script>', '_schuin_ <img src=x onerror=alert(1)>'] }), { nu: NU });
  assert.match(html, /<(b|strong)>vet<\/\1>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /<img src=x/);
});

test('vandaag: de kop draagt de datum van vandaag, in Amsterdam', () => {
  assert.match(vandaagHtml(stand(), { nu: NU }), /Maandag 14 december/);
  assert.match(vandaagHtml(stand(), { nu: Date.UTC(2026, 11, 14, 23, 30) }), /Dinsdag 15 december/);
});

test('vandaag: wie u bent, met cijfers, de balk naar de volgende rang en de bondgenoot uit de Home', () => {
  const html = vandaagHtml(stand(), { nu: NU, wieExtra: '🤝 Bondgenoot: *Bravo*' });
  assert.match(html, /Alfa/);
  assert.match(html, /🥩 Paneerknecht/);
  assert.match(html, /<b>5<\/b><span>kroketpunten<\/span>/);
  assert.match(html, /<b>19<\/b><span>roem<\/span>/);
  assert.match(html, /<b>#1<\/b><span>van 6<\/span>/);
  assert.match(html, /<progress class="kg-balk" value="19" max="30"/);
  assert.match(html, /nog 11 tot Frituurridder/);
  assert.match(html, /Bondgenoot: <strong>Bravo<\/strong>/);
  assert.match(vandaagHtml(stand({ ik: { ...stand().ik, punten: 1, volgende: null } }), { nu: NU }), /<b>1<\/b><span>kroketpunt<\/span>/);
});

test('vandaag: de beurt als kaarten; een actie stuurt haar action_id, een opdracht is geen knop', () => {
  const html = vandaagHtml(stand(), { nu: NU });
  assert.match(html, /<button type="button" class="vd-kaart vd-kaart--actie" data-vd-actie="open_duel"/);
  assert.match(html, /Duelleren/);
  assert.match(html, /Nog 1 duel vandaag/);
  assert.match(html, /data-vd-actie="open_raadpleeg"[\s\S]*?icoon-180\.png/, 'zonder eigen teken het beeld van de Kroket God');
  assert.match(html, /<article class="vd-kaart vd-kaart--opdracht">/);
  assert.match(html, /Eer twee mede-leden/);
  assert.match(html, /\+2 · 0\/2/);
  assert.match(html, /\+1 geïnd/);
  assert.match(html, /herkansing/);
  assert.match(html, /Deze week/);
  assert.match(html, /Versie 6\.0|versie 6\.0/);
  // de opdrachten die nog open zijn eerst, dan de acties, dan wat al geïnd is
  assert.ok(html.indexOf('Eer twee mede-leden') < html.indexOf('data-vd-actie="open_raadpleeg"'));
  assert.ok(html.indexOf('data-vd-actie="open_duel"') < html.indexOf('Offer aan het Grote Vetbad'));
});

test('vandaag: zegt de bot dat een actie al gedaan is, dan is de kaart rustig en geen knop', () => {
  const s = stand();
  s.beurt.acties = [{ action_id: 'open_eer', tekst: '🙏 Eer geven', status: 'Al gedaan vandaag' }];
  const html = vandaagHtml(s, { nu: NU });
  assert.doesNotMatch(html, /data-vd-actie="open_eer"/);
  assert.match(html, /<article class="vd-kaart vd-kaart--actie vd-kaart--gedaan">/);
  assert.match(html, /Al gedaan vandaag/);
  // zo zegt de bot het nu: "Nog 0 duels vandaag"; "Nog 1 duel" blijft een knop
  s.beurt.acties = [{ action_id: 'open_duel', tekst: '⚔️ Duelleren', status: 'Nog 0 duels vandaag' }, { action_id: 'open_offer', tekst: '🎲 Offeren', status: 'Nog 10 offers vandaag' }];
  const nul = vandaagHtml(s, { nu: NU });
  assert.doesNotMatch(nul, /data-vd-actie="open_duel"/);
  assert.match(nul, /data-vd-actie="open_offer"/);
});

test('vandaag: wat op u wacht, met de knoppen van de bot en hun value', () => {
  const html = vandaagHtml(stand(), { nu: NU });
  assert.match(html, /Wacht op u/);
  assert.match(html, /<strong>Bravo<\/strong> deed u iets aan/);
  assert.match(html, /data-vd-actie="claim_vergeven_UB"[^>]*>🕊️ Vergeven</);
  assert.match(html, /data-vd-actie="regie_zaak_vrij" data-vd-value="zaak-1"/);
  assert.doesNotMatch(html, /data-vd-actie="claim_vergeven_UB" data-vd-value/);
  assert.match(html, /Gele-kaartstemming/);
  assert.doesNotMatch(vandaagHtml(stand({ beurt: { ...stand().beurt, deadlines: [] } }), { nu: NU }), /Wacht op u/);
});

test('vandaag: Ook vandaag en de voet alleen als ze er zijn, onder de eindbaas; geen Naslag meer (de menu\'s staan bij hun tab)', () => {
  const kaal = vandaagHtml(stand(), { nu: NU });
  assert.doesNotMatch(kaal, /Ook vandaag/);
  const html = vandaagHtml(stand(), { nu: NU, ookVandaagHtml: '<p>PERKAMENT</p>', menusHtml: '<nav>MENU</nav>', meldingHtml: '<p>MELDING</p>', voet: 'Kroket God 6.0 · `/kroketgod help`' });
  assert.match(html, /Ook vandaag/);
  assert.ok(html.indexOf('class="eindbaas') < html.indexOf('PERKAMENT'));
  assert.doesNotMatch(html, /Naslag|vd-naslag|MENU/, 'de keuzelijsten van de Home horen bij Spelen, Het Rijk en Ik');
  assert.ok(html.indexOf('PERKAMENT') < html.indexOf('vd-voet'));
  assert.ok(html.indexOf('MELDING') < html.indexOf('Uw beurt'));
  assert.match(html, /<code>\/kroketgod help<\/code>/);
  assert.match(html, /<button type="button" class="tl-voet-knop" data-doe="ververs">🔄 Verversen<\/button>/);
});

test('vandaag: "alles ›" alleen als er een scherm voor de opdrachten is', () => {
  assert.doesNotMatch(vandaagHtml(stand(), { nu: NU }), /data-vd-open/);
  assert.match(vandaagHtml(stand(), { nu: NU, opdrachtenId: 'opdrachten' }), /<button type="button" class="vd-alles" data-vd-open="opdrachten"/);
});

test('vandaag: elke waarde van de bot in een attribuut ontsnapt', () => {
  const s = stand({ ik: { ...stand().ik, naam: 'Al"fa <b>' } });
  s.beurt.acties = [{ action_id: 'x" onclick="y', tekst: '<b>Knop</b>', value: '"><script>', status: '' }];
  s.vijand = { ...s.vijand, naam: '<i>Baas</i>', beeld: 'javascript:alert(1)' };
  const html = vandaagHtml(s, { nu: NU });
  assert.doesNotMatch(html, /onclick="y/);
  assert.doesNotMatch(html, /<script>|<b>Knop|<i>Baas|javascript:/);
  assert.match(html, /data-vd-actie="x&quot; onclick=&quot;y"/);
  assert.match(html, /data-vd-value="&quot;&gt;&lt;script&gt;"/);
});

test('vandaag: een beeld van de vijand alleen via https', () => {
  const met = vandaagHtml(stand({ vijand: { ...stand().vijand, beeld: 'https://beeld.voorbeeld.nl/vijand.png' } }), { nu: NU });
  assert.match(met, /<img class="eindbaas-beeld" src="https:\/\/beeld\.voorbeeld\.nl\/vijand\.png"/);
  assert.match(vandaagHtml(stand(), { nu: NU }), /class="eindbaas-emoji"[^>]*>🐉</);
});

test('vandaag: zonder stand niets', () => {
  assert.equal(vandaagHtml(null, { nu: NU }), '');
});

test('weekvijand met een onbekende shortcode toont nooit de rauwe :naam:', () => {
  const v = { naam: 'Brood', emoji: ':onbekend:', hp: 5, maxHp: 10, schade: 0, strijders: 0, aanvallenOver: 1, knoppen: [], regels: [], razend: false };
  const html = vandaagHtml(stand({ vijand: v }), { nu: NU, ctx: {} });
  assert.doesNotMatch(html, /:onbekend:/);
  assert.match(html, /eindbaas-emoji[^>]*>🐉</);
});

test('weekvijand met een shortcode uit de kluis toont het plaatje', () => {
  const v = { naam: 'Brood', emoji: ':eigen:', hp: 5, maxHp: 10, schade: 0, strijders: 0, aanvallenOver: 1, knoppen: [], regels: [], razend: false };
  const html = vandaagHtml(stand({ vijand: v }), { nu: NU, ctx: { emoji: { eigen: 'https://emoji.slack-edge.com/T/eigen/a.png' } } });
  assert.doesNotMatch(html, /:eigen:<|>:eigen:/);
  assert.match(html, /<img class="kg-emoji"/);
});

test('vandaag: Uw beurt is een raster van twee', () => {
  const html = vandaagHtml(stand(), { nu: NU });
  assert.ok(html.includes('Uw beurt'));
  assert.match(html, /<ul class="vd-carrousel tl-raster">/);
});

// ── Tempel 3, F4: Hoe u ervoor staat, en Wat openstaat met een aftelling ──

// Een Amsterdams moment als ms (december: UTC+1; eind maart en eind oktober wisselt de klok).
const AMS = (dag, uur, min = 0, plus = 1) => { const [j, m, d] = dag.split('-').map(Number); return Date.UTC(j, m - 1, d, uur - plus, min); };

test('aftelling: onder drie uur relatief, in minuten naar boven afgerond', () => {
  assert.equal(aftelTekst(NU + (2 * 60 + 14) * 60_000, NU), 'nog 2 u 14 m');
  assert.equal(aftelTekst(NU + 45 * 60_000, NU), 'nog 45 m');
  assert.equal(aftelTekst(NU + 30_000, NU), 'nog 1 m');
  assert.equal(aftelTekst(NU + 2 * 3_600_000, NU), 'nog 2 u');
  assert.equal(aftelTekst(NU + (2 * 60 + 59) * 60_000 + 1, NU), 'nog 3 u', 'naar boven afgerond, nog net onder drie uur');
  assert.equal(aftelTekst(NU, NU), 'nu');
  assert.equal(aftelTekst(NU - 60_000, NU), 'nu');
});

test('aftelling: verder weg de Amsterdamse klok: vandaag, morgen, de weekdag, of de datum', () => {
  const ochtend = AMS('2026-12-15', 8); // dinsdag 08:00
  assert.equal(aftelTekst(AMS('2026-12-15', 12, 40), ochtend), 'vandaag 12:40');
  assert.equal(aftelTekst(AMS('2026-12-16', 9, 2), ochtend), 'morgen 09:02');
  assert.equal(aftelTekst(AMS('2026-12-18', 14, 50), ochtend), 'vrijdag 14:50');
  assert.equal(aftelTekst(AMS('2026-12-21', 9, 2), ochtend), 'maandag 09:02', 'binnen zes dagen de weekdag');
  assert.equal(aftelTekst(AMS('2026-12-22', 9, 2), ochtend), '22 dec 09:02', 'een week of verder: de datum');
  assert.equal(aftelTekst(AMS('2026-12-16', 0), ochtend), 'middernacht', 'het einde van vandaag');
  assert.equal(aftelTekst(AMS('2026-12-16', 0), AMS('2026-12-15', 22)), 'nog 2 u', 'dichtbij gewoon relatief');
});

test('aftelling: rond de zomer- en wintertijd blijft de klok Amsterdams', () => {
  // zaterdag 28 maart 2026 12:00 (UTC+1) → maandag 30 maart 08:00 (UTC+2)
  assert.equal(aftelTekst(AMS('2026-03-30', 8, 0, 2), AMS('2026-03-28', 12)), 'maandag 08:00');
  // zaterdag 22:00 → zondag 09:02, ná de wissel van die nacht
  assert.equal(aftelTekst(AMS('2026-03-29', 9, 2, 2), AMS('2026-03-28', 22)), 'morgen 09:02');
  // zaterdag 24 oktober 2026 (UTC+2) → maandag 26 oktober 09:02 (UTC+1)
  assert.equal(aftelTekst(AMS('2026-10-26', 9, 2), AMS('2026-10-24', 20, 0, 2)), 'maandag 09:02');
});

test('aftelling: geen tijd, geen tekst', () => {
  for (const x of [null, undefined, NaN, 'morgen']) assert.equal(aftelTekst(x, NU), '');
});

const ITEM = {
  hete: { sleutel: 'hete-kroket:1', soort: 'deadline', titel: 'Hete Kroket', wanneer: new Date(NU + 30 * 60_000).toISOString(), tekst: 'U houdt hem vast. Geef hem door vóór 12:30, anders ontploft hij.', actie: 'regie_hete_kroket', value: 'hete', dringend: true },
  claim: { sleutel: 'claim:UB:1', soort: 'deadline', titel: 'Vergeven of vergelden', wanneer: new Date(NU + 72 * 3_600_000).toISOString(), tekst: '*Bravo* deed u iets aan (hij kraakte uw kluis). Nog 72 uur om te kiezen.', dringend: false },
  vijand: { sleutel: 'weekvijand-aanval:2026-12-14', soort: 'beurt', titel: 'Uw klap van vandaag', wanneer: new Date(Date.UTC(2026, 11, 14, 23)).toISOString(), tekst: 'De Airfryer-Kroket wacht nog op uw klap.', actie: 'bamischijf_aanval', dringend: false },
  loterij: { sleutel: 'loterij:2026-12-21', soort: 'komt', titel: 'De Frituurloterij', wanneer: new Date(NU + 30 * 60_000).toISOString(), tekst: 'U heeft 1 lot in een pot van 4 punten.', dringend: false },
  zonder: { sleutel: 'x', soort: 'beperking', titel: 'Zonder tijd', wanneer: null, tekst: 'Geen klok.', dringend: false },
};
const metOpen = (openstaand, deadlines) => stand({ openstaand, beurt: { ...stand().beurt, deadlines: deadlines || stand().beurt.deadlines } });

test('wat openstaat: na Hoe u ervoor staat en vóór Uw beurt, met titel, tekst en de aftelling', () => {
  const html = vandaagHtml(metOpen([ITEM.hete, ITEM.vijand, ITEM.zonder]), { nu: NU });
  assert.match(html, /<section class="vd-open-sectie" aria-label="Wat openstaat"><h2 class="tl-kop">Wat openstaat<\/h2>/);
  assert.ok(html.indexOf('aria-label="Hoe u ervoor staat"') < html.indexOf('Wat openstaat'));
  assert.ok(html.indexOf('Wat openstaat') < html.indexOf('Uw beurt'));
  assert.match(html, /Hete Kroket/);
  assert.match(html, /U houdt hem vast/);
  assert.match(html, new RegExp(`<time class="vd-afteller" datetime="${ITEM.hete.wanneer}" data-vd-tot="${NU + 30 * 60_000}">nog 30 m</time>`));
  assert.match(html, /data-vd-tot="\d+">middernacht<\/time>/, 'de klap van vandaag vervalt om middernacht');
  // zonder tijd geen aftelling
  const zonder = html.slice(html.indexOf('Zonder tijd') - 200, html.indexOf('Geen klok.'));
  assert.doesNotMatch(zonder, /vd-afteller/);
});

test('wat openstaat: dringend gloeit, ook als het pas nu binnen twee uur valt; wat alleen gebeurt of verbiedt nooit', () => {
  const html = vandaagHtml(metOpen([ITEM.hete, ITEM.loterij, { ...ITEM.claim, wanneer: new Date(NU + 90 * 60_000).toISOString() }]), { nu: NU });
  assert.match(html, /class="vd-open kaart vd-open--deadline vd-open--dringend"[^>]*data-vd-sleutel="hete-kroket:1"/);
  assert.match(html, /class="vd-open kaart vd-open--deadline vd-open--dringend"[^>]*data-vd-sleutel="claim:UB:1"/, 'de server zei nee, maar nu is het binnen twee uur');
  assert.match(html, /class="vd-open kaart vd-open--komt"[^>]*data-vd-sleutel="loterij:2026-12-21"/);
});

test('wat openstaat: een item met een actie opent die actie; een deadline krijgt de knoppen van de bot en staat niet dubbel', () => {
  const deadlines = [
    { sleutel: 'claim:UB:1', tekst: '📖 *Bravo* deed u iets aan (hij kraakte uw kluis). Nog 72 uur om te kiezen.', knoppen: [
      { action_id: 'claim_vergeven_UB', tekst: '🕊️ Vergeven' }, { action_id: 'claim_laten_UB', tekst: '🤷 Laten liggen' }] },
    { tekst: '🟨 *Gele-kaartstemming* over Echo. Stem met een reactie op het bericht in het kanaal.', knoppen: [] },
  ];
  const html = vandaagHtml(metOpen([ITEM.claim, ITEM.vijand], deadlines), { nu: NU });
  // de weekvijand: de hele kaart is de knop
  assert.match(html, /<button type="button" class="vd-open kaart vd-open--beurt"[^>]*data-vd-actie="bamischijf_aanval"/);
  // de claim: de tekst door opmaak, met beide knoppen van de bot, en niet nog eens onder Wacht op u
  assert.match(html, /<article class="vd-open kaart vd-open--deadline"[^>]*data-vd-sleutel="claim:UB:1"/);
  assert.match(html, /<strong>Bravo<\/strong> deed u iets aan/);
  assert.match(html, /data-vd-actie="claim_vergeven_UB"[^>]*>🕊️ Vergeven</);
  assert.match(html, /data-vd-actie="claim_laten_UB"[^>]*>🤷 Laten liggen</);
  assert.equal(tel(html, 'deed u iets aan'), 1, 'de claim staat één keer');
  assert.equal(tel(html, 'data-vd-actie="claim_vergeven_UB"'), 1);
  // een deadline zonder item (geen sleutel) blijft onder Wacht op u
  assert.match(html, /Wacht op u[\s\S]*Gele-kaartstemming/);
  // alles gekoppeld: geen Wacht op u meer
  const alles = vandaagHtml(metOpen([ITEM.claim], [deadlines[0]]), { nu: NU });
  assert.doesNotMatch(alles, /Wacht op u/);
});

test('wat openstaat: de value van een actie gaat mee, en elk attribuut is ontsnapt', () => {
  const html = vandaagHtml(metOpen([{ ...ITEM.vijand, sleutel: 'a"b', actie: 'x" onclick="y', value: '"><script>', titel: '<i>T</i>', tekst: '<b>t</b>' }], []), { nu: NU });
  assert.match(html, /data-vd-actie="x&quot; onclick=&quot;y" data-vd-value="&quot;&gt;&lt;script&gt;"/);
  assert.match(html, /data-vd-sleutel="a&quot;b"/);
  assert.doesNotMatch(html, /onclick="y|<script>|<i>T|<b>t/);
  const hete = vandaagHtml(metOpen([{ ...ITEM.hete, sleutel: 'los' }], []), { nu: NU });
  assert.match(hete, /data-vd-actie="regie_hete_kroket" data-vd-value="hete"/);
});

test('wat openstaat: niets open is een rustige zin van de Kroket God; zonder lijst (oude server) geen sectie', () => {
  const leeg = vandaagHtml(metOpen([]), { nu: NU });
  assert.match(leeg, /Wat openstaat/);
  assert.match(leeg, /<p class="vd-open-leeg">[^<]*u[^<]*<\/p>/);
  assert.doesNotMatch(vandaagHtml(stand(), { nu: NU }), /Wat openstaat/);
  assert.match(vandaagHtml(stand(), { nu: NU }), /Wacht op u/, 'zonder lijst blijven de deadlines waar ze waren');
});

test('hoe u ervoor staat: punten, plaats en de beweging sinds gisteren, alleen als de server die kent', () => {
  const html = vandaagHtml(stand({ ik: { ...stand().ik, beweging: { punten: 12, plaats: 2, sinds: 'gisteren' } } }), { nu: NU });
  assert.match(html, /<section class="vd-wie kaart" aria-label="Hoe u ervoor staat">/);
  assert.match(html, /<b>5<\/b><span>kroketpunten<\/span><span class="vd-beweging vd-beweging--op">\+12 sinds gisteren<\/span>/);
  assert.match(html, /<b>#1<\/b><span>van 6<\/span><span class="vd-beweging vd-beweging--op"><span aria-hidden="true">▲<\/span> 2 plaatsen gestegen<\/span>/);
  assert.ok(html.indexOf('kroketpunten') < html.indexOf('van 6') && html.indexOf('van 6') < html.indexOf('<span>roem</span>'), 'punten, plaats, dan roem');
  assert.match(html, /<progress class="kg-balk" value="19" max="30"/, 'de roembalk blijft');
  const omlaag = vandaagHtml(stand({ ik: { ...stand().ik, beweging: { punten: -3, plaats: -1, sinds: 'gisteren' } } }), { nu: NU });
  assert.match(omlaag, /vd-beweging--neer">−3 sinds gisteren</);
  assert.match(omlaag, /vd-beweging--neer"><span aria-hidden="true">▼<\/span> 1 plaats gezakt</);
  const stil = vandaagHtml(stand({ ik: { ...stand().ik, beweging: { punten: 0, plaats: 0, sinds: 'gisteren' } } }), { nu: NU });
  assert.doesNotMatch(stil, /vd-beweging/, 'geen beweging, niets erbij');
  assert.doesNotMatch(vandaagHtml(stand(), { nu: NU }), /vd-beweging/, 'onbekend, niets verzonnen');
});
