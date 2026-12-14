// De Tempel 2.0, Spelen (app/spelen.js, spec §5): de uitgelichte kaart, de groepskaarten (F6, sinds De Tempel 3 in plaats
// van de rasters per sectie; de indeling zelf test lib/appspelgroepen.test.js) en het vangnet Overig.
// Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { uitgelicht, statusVan, overigKaart, spelenHtml, naslagHtml } = require('../app/spelen.js');

const knop = (action_id, text, extra = {}) => ({ type: 'button', text: { type: 'plain_text', text, emoji: true }, action_id, ...extra });
const actionsBlok = (...els) => ({ type: 'actions', elements: els });
const naar = () => ({ commando: 'x' });
const def = (id, titel, sectie, sleutels, extra = {}) => ({ id, titel, icoon: '🎲', tab: 'spelen', sectie, sleutels, velden: [], naar, ...extra });

const ACTIES = [
  def('duel', 'Duel', 'strijd', ['cmd:duel', 'knop:open_duel'], { icoon: '⚔️' }),
  def('roof', 'Roof', 'strijd', ['cmd:roof'], { icoon: '🥷' }),
  def('casino', 'Casino', 'geluk', ['knop:open_casino'], { icoon: '🎰' }),
  def('vetbad', 'Vetbad', 'geluk', ['knop:open_vetbad']),
  def('veiling', 'Veiling', 'handel', ['knop:veiling_bied_*', 'cmd:veiling']),
  def('profiel', 'Profiel', 'ik', ['cmd:profiel'], { tab: 'ik' }),
];

function stand(over = {}) {
  return {
    ik: { id: 'UA', naam: 'Alfa', punten: 5, roem: 19 },
    leden: [{ id: 'UA', naam: 'Alfa' }, { id: 'UB', naam: 'Bravo' }],
    beurt: {
      acties: [
        { action_id: 'open_duel', tekst: '⚔️ Duelleren', status: 'Nog 1 duel vandaag' },
        { action_id: 'open_casino', tekst: '🎰 Casino', status: '' },
      ],
      status: [],
    },
    commandos: [
      { woord: 'duel', gebruik: '/kroketgod duel @lid', verwacht: 'een lid' },
      { woord: 'klacht', gebruik: '/kroketgod klacht <tekst>', verwacht: 'uw klacht' },
    ],
    ...over,
  };
}

// 2026-12-18 is een vrijdag. 09:45 in Amsterdam (CET, UTC+1) is 08:45 UTC.
const VRIJDAG_MIDDAG = Date.parse('2026-12-18T11:00:00Z'); // 12:00 Amsterdam
const VRIJDAG_09_45_UTC = Date.parse('2026-12-18T08:45:00Z'); // 09:45 Amsterdam, maar 08:45 in UTC
const DONDERDAG = Date.parse('2026-12-17T11:00:00Z');
const homeMetVeiling = [actionsBlok(knop('veiling_bied_1', 'Bied 1', { value: '1' }))];

test('spelen: uitgelicht op vrijdagmiddag is de veiling', () => {
  assert.equal(uitgelicht(stand(), VRIJDAG_MIDDAG, { homeBlocks: homeMetVeiling, acties: ACTIES }), 'veiling');
});

test('spelen: uitgelicht rekent in Amsterdam, niet in de zone van het toestel', () => {
  const o = { homeBlocks: homeMetVeiling, acties: ACTIES };
  assert.equal(uitgelicht(stand(), VRIJDAG_09_45_UTC, o), 'veiling'); // 08:45 UTC is nog voor 09:30 in UTC
  assert.equal(uitgelicht(stand(), Date.parse('2026-12-18T08:29:00Z'), o), 'casino'); // 09:29 Amsterdam
  assert.equal(uitgelicht(stand(), Date.parse('2026-12-18T08:30:00Z'), o), 'veiling'); // 09:30
  assert.equal(uitgelicht(stand(), Date.parse('2026-12-18T13:44:00Z'), o), 'veiling'); // 14:44
  assert.equal(uitgelicht(stand(), Date.parse('2026-12-18T13:45:00Z'), o), 'casino'); // 14:45
});

test('spelen: naslag_* knoppen (Home 2.0, pure navigatie) tellen niet als klaar', () => {
  const leeg = stand({ beurt: { acties: [], status: [] } });
  const winkel = { id: 'winkel', sleutels: ['knop:naslag_winkel'] };
  const met = [actionsBlok(knop('naslag_winkel', 'Winkel'))];
  assert.equal(statusVan(winkel, leeg, met), '—');
  assert.equal(statusVan(winkel, leeg, []), '—');
  const echt = { id: 'x', sleutels: ['knop:naslag_*', 'knop:open_duel'] };
  assert.equal(statusVan(echt, leeg, [actionsBlok(knop('naslag_winkel', 'Winkel'))]), '—');
  assert.equal(statusVan(echt, leeg, [actionsBlok(knop('naslag_winkel', 'W'), knop('open_duel', 'Duel'))]), 'klaar');
});

test('spelen: uitgelicht anders casino', () => {
  assert.equal(uitgelicht(stand(), DONDERDAG, { homeBlocks: homeMetVeiling, acties: ACTIES }), 'casino');
  // vrijdagmiddag zonder veilingknop in de Home
  assert.equal(uitgelicht(stand(), VRIJDAG_MIDDAG, { homeBlocks: [], acties: ACTIES }), 'casino');
});

test('spelen: uitgelicht zonder casino is de eerste strijd-actie die er staat', () => {
  const s = stand({ beurt: { acties: [{ action_id: 'open_duel', tekst: 'Duel', status: '' }], status: [] } });
  assert.equal(uitgelicht(s, DONDERDAG, { homeBlocks: [], acties: ACTIES }), 'duel');
  const leeg = stand({ beurt: { acties: [], status: [] }, commandos: [] });
  assert.equal(uitgelicht(leeg, DONDERDAG, { homeBlocks: [], acties: ACTIES }), '');
});

test('spelen: statusregel is de tekst van de bot, anders klaar, anders een streepje', () => {
  assert.equal(statusVan(ACTIES[0], stand()), 'Nog 1 duel vandaag');
  assert.equal(statusVan(ACTIES[2], stand()), 'klaar'); // knop staat er, geen tekst
  assert.equal(statusVan(ACTIES[3], stand()), '—'); // knop staat er niet
  // een per-actie object in beurt.status wint
  assert.equal(statusVan(ACTIES[3], stand({ beurt: { acties: [], status: { open_vetbad: '3 offers' } } })), '3 offers');
});

// F6: de kaarten staan als chips in groepskaarten. Wat (zoals in deze nep-ACTIES vetbad en veiling) in geen groep staat,
// komt achteraan in de groep van zijn sectie.
test('spelen: chips per groep, eerst de genoemde spellen, dan wat zijn sectie volgt', () => {
  const html = spelenHtml(stand(), homeMetVeiling, { nu: DONDERDAG, acties: ACTIES });
  const groep = (id) => [...html.matchAll(new RegExp(`data-sp-groep="${id}"[\\s\\S]*?</section>`, 'g'))][0][0];
  const ids = (s) => [...s.matchAll(/data-sp-open="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(groep('strijd')), ['duel', 'roof']);
  assert.deepEqual(ids(groep('geluk')), ['casino', 'vetbad']);
  assert.deepEqual(ids(groep('handel')), ['veiling']);
  assert.ok(!/data-sp-groep="(samen|oordeel)"/.test(html), 'een groep zonder spellen tekent niets');
  assert.ok(!html.includes('data-sp-open="profiel"'), 'een actie van een andere tab hoort hier niet');
  assert.ok(html.indexOf('sp-uitgelicht') < html.indexOf('data-sp-groep="strijd"'), 'de uitgelichte kaart staat bovenaan');
});

test('spelen: Overig alleen als er iets in zit', () => {
  const alles = [...ACTIES, def('klacht', 'Klacht', 'handel', ['cmd:klacht'])];
  const s = stand({ commandos: [{ woord: 'duel' }, { woord: 'roof' }, { woord: 'klacht' }, { woord: 'veiling' }, { woord: 'profiel' }] });
  const zonder = spelenHtml(s, homeMetVeiling, { nu: DONDERDAG, acties: alles, getoond: ['knop:open_duel', 'knop:open_casino'] });
  assert.ok(!zonder.includes('data-sp-sectie="overig"'));
  const met = spelenHtml(stand(), homeMetVeiling, { nu: DONDERDAG, acties: ACTIES, getoond: ['knop:open_duel', 'knop:open_casino'] });
  assert.ok(met.includes('data-sp-sectie="overig"'));
  assert.ok(met.includes('data-sp-overig="cmd:klacht"'));
  assert.ok(!met.includes('data-sp-overig="knop:open_duel"'), 'wat Vandaag toont komt niet nog eens');
});

test('spelen: Overig toont er hoogstens 12, de rest achter Toon alles', () => {
  const commandos = Array.from({ length: 15 }, (_, i) => ({ woord: `zzz${i}` }));
  const s = stand({ commandos });
  const html = spelenHtml(s, [], { nu: DONDERDAG, acties: [] });
  assert.equal((html.match(/data-sp-overig=/g) || []).length, 12);
  assert.ok(html.includes('data-sp-alles'));
  const alles = spelenHtml(s, [], { nu: DONDERDAG, acties: [], alles: true });
  assert.equal((alles.match(/data-sp-overig=/g) || []).length, 15);
});

test('spelen: overig commando wordt tekstvak met gebruik als hint', () => {
  const k = overigKaart('cmd:klacht', stand());
  assert.equal(k.soort, 'cmd');
  assert.equal(k.titel, 'klacht');
  assert.equal(k.def.velden.length, 1);
  assert.equal(k.def.velden[0].soort, 'tekst');
  assert.ok(k.def.velden[0].hint.includes('/kroketgod klacht <tekst>'));
  assert.ok(k.def.velden[0].hint.includes('uw klacht'));
  assert.deepEqual(k.def.naar({ tekst: ' ik klaag ' }, {}), { commando: 'klacht ik klaag' });
  assert.deepEqual(k.def.naar({ tekst: '' }, {}), { commando: 'klacht' });
});

test('spelen: overig knop en menu komen uit de Home', () => {
  const menu = { type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_a', options: [{ text: { type: 'plain_text', text: 'Hamsteren' }, value: 'hamster' }] }] };
  const home = [actionsBlok(knop('zomaar', '🎁 Zomaar', { value: 'v1' })), menu];
  const k = overigKaart('knop:zomaar', stand(), home);
  assert.equal(k.soort, 'knop');
  assert.equal(k.titel, 'Zomaar');
  assert.equal(k.icoon, '🎁');
  assert.deepEqual(k.actie, { action_id: 'zomaar', value: 'v1' });
  const m = overigKaart('menu:hamster', stand(), home);
  assert.equal(m.soort, 'menu');
  assert.equal(m.titel, 'Hamsteren');
  assert.equal(m.blok, menu);
});

test('spelen: tekst van de bot en attributen worden ge-escaped', () => {
  const s = stand({ commandos: [{ woord: '"><img src=x>', gebruik: '<b>', verwacht: '' }] });
  const html = spelenHtml(s, [], { nu: DONDERDAG, acties: [] });
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(!/style=/.test(html));
});

test('spelen: zonder stand niets', () => {
  assert.equal(spelenHtml(null, [], { nu: DONDERDAG }), '');
});

// ── Taak 13: status uit de Home, en de opties van het menu Spellen als rijen ──
test('spelen: een knop die in de Home staat maar niet in beurt.acties geeft klaar, niet een streepje', () => {
  const veiling = ACTIES[4]; // sleutels knop:veiling_bied_*
  assert.equal(statusVan(veiling, stand()), '—', 'zonder Home: onbekend');
  assert.equal(statusVan(veiling, stand(), homeMetVeiling), 'klaar');
  assert.equal(statusVan(veiling, stand(), [actionsBlok(knop('open_duel', 'Duel'))]), '—', 'een andere knop in de Home telt niet');
  assert.equal(statusVan(ACTIES[3], stand(), homeMetVeiling), '—', 'een kaart zonder knop-sleutel blijft een streepje');
  assert.equal(statusVan(veiling, stand({ beurt: { acties: [{ action_id: 'veiling_bied_1', status: 'Hoogste bod: 4' }], status: [] } }), homeMetVeiling), 'Hoogste bod: 4', 'de tekst van de bot wint');
  const html = spelenHtml(stand(), homeMetVeiling, { nu: DONDERDAG, acties: ACTIES });
  // In beeld heet "klaar" "open" (de knop staat er en wacht); de waarde en de klasse blijven klaar.
  assert.match(html, /data-sp-open="veiling"[\s\S]*?sp-status--klaar">open</);
});

const MENU_SPEL = { type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_spel',
  options: [{ text: { type: 'plain_text', text: '🎰 Casino' }, value: 'casino' }, { text: { type: 'plain_text', text: '🥖 Kroket van de dag' }, value: 'kvdd' }] },
{ type: 'static_select', action_id: 'home_menu_rijk', options: [{ text: { type: 'plain_text', text: '🏛️ Zegezaal' }, value: 'zegezaal' }] }] };

// F6: de rijen staan achter één ingang Naslag (een geduwd scherm met naslagHtml).
test('spelen: de opties van home_menu_spel zijn rijen met menu en keuze in twee attributen, achter Naslag', () => {
  const tab = spelenHtml(stand(), [MENU_SPEL], { nu: DONDERDAG, acties: ACTIES });
  assert.match(tab, /aria-label="Naslag"/);
  assert.match(tab, /data-sp-naslag="1"/);
  assert.doesNotMatch(tab, /data-sp-nkeuze=/);
  const html = naslagHtml(stand(), [MENU_SPEL]);
  assert.match(html, /data-sp-nmenu="home_menu_spel" data-sp-nkeuze="casino"/);
  assert.match(html, /data-sp-nmenu="home_menu_spel" data-sp-nkeuze="kvdd"/);
  assert.ok(!html.includes('\u0000'));
  assert.ok(!html.includes('data-sp-nkeuze="zegezaal"'), 'de opties van een ander menu niet');
  assert.match(html, /Casino/);
  assert.match(html, /Kroket van de dag/);
  assert.ok(!/style=/.test(html));
});

test('spelen: wat als rij staat komt niet nog eens in Overig; zonder keuzelijst geen Naslag', () => {
  const s = stand({ commandos: [] });
  const met = spelenHtml(s, [MENU_SPEL], { nu: DONDERDAG, acties: [] });
  assert.ok(!met.includes('data-sp-overig="menu:casino"') && !met.includes('data-sp-overig="menu:kvdd"'));
  assert.ok(met.includes('data-sp-overig="menu:zegezaal"'), 'een optie van een ander menu blijft in Overig tot Het Rijk hem toont');
  assert.ok(!spelenHtml(s, [], { nu: DONDERDAG, acties: [] }).includes('aria-label="Naslag"'));
});

test('spelen: de tekst van een menu-optie wordt ge-escaped', () => {
  const m = { type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_spel', options: [{ text: { type: 'plain_text', text: '<img src=x> "kwaad"' }, value: '"><b>' }] }] };
  const html = spelenHtml(stand(), [m], { nu: DONDERDAG, acties: [] }) + naslagHtml(stand(), [m]);
  assert.ok(!html.includes('<img src=x>') && !html.includes('"><b>'));
});

test('spelen: een definitie met ook: spelen/handel staat als chip bij Handel, eenmaal', () => {
  const gun = def('gunnen', 'Gunnen', 'x', ['cmd:gun'], { tab: 'vandaag', sectie: undefined, ook: [{ tab: 'spelen', sectie: 'handel' }] });
  const html = spelenHtml(stand(), homeMetVeiling, { nu: DONDERDAG, acties: [...ACTIES, gun] });
  const handel = [...html.matchAll(/data-sp-groep="handel"[\s\S]*?<\/section>/g)][0][0];
  // gunnen staat in de groep Handel (GROEPEN); veiling (nep, in geen groep) volgt via zijn sectie.
  assert.deepEqual([...handel.matchAll(/data-sp-open="([^"]+)"/g)].map((m) => m[1]), ['gunnen', 'veiling']);
  assert.equal((html.match(/data-sp-open="gunnen"/g) || []).length, 1);
  // Een ook: spelen zonder sectie (of een onbekende) valt ook ergens, nooit weg.
  const los = def('los', 'Los', 'x', ['cmd:los'], { tab: 'vandaag', sectie: undefined, ook: [{ tab: 'spelen' }] });
  assert.equal((spelenHtml(stand(), [], { nu: DONDERDAG, acties: [...ACTIES, los] }).match(/data-sp-open="los"/g) || []).length, 1);
});

// Taak 17: is Overig leeg, dan een grapje (de app kiest het één keer en geeft het mee), zonder leeg raster.
test('spelen: lege Overig krijgt een grapje', () => {
  const alles = [...ACTIES, def('klacht', 'Klacht', 'handel', ['cmd:klacht'])];
  const s = stand({ commandos: [{ woord: 'duel' }, { woord: 'klacht' }] });
  const opties = { nu: DONDERDAG, acties: alles, getoond: ['knop:open_duel', 'knop:open_casino'], overigLeeg: 'Het restbakje is <leeg>.' };
  const html = spelenHtml(s, homeMetVeiling, opties);
  assert.match(html, /<section class="sp-sectie sp-overig sp-overig--leeg" aria-label="Overig"><h2 class="tl-kop">Overig<\/h2>/);
  assert.ok(html.includes('<p class="sp-leeg">Het restbakje is &lt;leeg&gt;.</p>'));
  assert.ok(!html.includes('data-sp-sectie="overig"'));
  // Staat er wel iets in Overig, dan geen grapje.
  const met = spelenHtml(stand(), homeMetVeiling, { ...opties, acties: ACTIES });
  assert.ok(met.includes('data-sp-sectie="overig"') && !met.includes('sp-overig--leeg'));
});

// Eindreview I1: de geheime rollen (de Verborgen Hand, de verrader van de Rotte Kroket) staan alleen in "Ook vandaag" op de
// eigen Home (spec §2 punt 5, §9). Spelen is de tab die leden aan elkaar laten zien: daar mogen hun knoppen nooit als
// Overig-kaart staan, ook niet als de aanroeper een eigen getoond meegeeft. Fixture: het perkament uit lib/appvandaag.test.js.
const sec = (block_id, text, accessory) => ({ type: 'section', block_id, text: { type: 'mrkdwn', text }, ...(accessory ? { accessory } : {}) });
const perkamentHome = () => [
  { type: 'header', block_id: 'top_kop_0', text: { type: 'plain_text', text: '⚜️ Alfa' } },
  sec('top_wie_1', '🥩 Paneerknecht · *5* kroketpunten · 19 roem · #1 van 6'),
  { type: 'divider', block_id: 'top_perkament_2' },
  sec('top_perkament_3', '📜 *Een verzegeld perkament* ligt voor u klaar.', knop('verborgenhand_open', 'Open het perkament')),
  { type: 'actions', block_id: 'top_rottekroket_4', elements: [knop('rk_sabotage_1', '🧪 Saboteer')] },
];
// Zoals Home 2.0 ze toont: zonder block_id, in een kaart en in een container.
const perkamentHome2 = () => [
  { type: 'card', title: { type: 'mrkdwn', text: '🕯️ HET VERZEGELDE PERKAMENT' }, actions: [knop('verborgenhand_open', '📜 Het perkament openen', { value: 'echt' })] },
  { type: 'container', title: { type: 'mrkdwn', text: '🥀 DE ROTTE KROKET' }, child_blocks: [{ type: 'actions', elements: [knop('rk_sabotage_gerucht', '🗣️ Een gerucht')] }] },
];

test('spelen: het perkament en de sabotage van Ook vandaag komen nooit in Overig (I1)', () => {
  const Acties = require('../app/acties.js');
  for (const [naam, home] of [['klassiek', perkamentHome()], ['2.0', perkamentHome2()]]) {
    // Controle: zonder de sleutels van Ook vandaag zou het vangnet ze tonen.
    const kaal = Acties.overig(stand(), home, { acties: ACTIES });
    assert.ok(kaal.includes('knop:verborgenhand_open') && kaal.some((s) => s.startsWith('knop:rk_sabotage_')), `${naam}: controle (${kaal.join(', ')})`);
    for (const opties of [{}, { getoond: ['knop:open_duel', 'knop:open_casino'] }]) {
      const html = spelenHtml(stand(), home, { nu: DONDERDAG, acties: ACTIES, alles: true, ...opties });
      assert.ok(!html.includes('verborgenhand_open'), `${naam}: geen perkament in Spelen (${JSON.stringify(opties)})`);
      assert.ok(!html.includes('rk_sabotage_'), `${naam}: geen sabotage in Spelen (${JSON.stringify(opties)})`);
      assert.ok(!/perkament|Saboteer|gerucht/i.test(html), `${naam}: ook de tekst van de knop niet`);
    }
  }
});

test('spelen: getoondDoorVandaag noemt ook de knoppen van Ook vandaag', () => {
  const { getoondDoorVandaag } = require('../app/spelen.js');
  const uit = getoondDoorVandaag(stand(), perkamentHome());
  assert.ok(uit.includes('knop:open_duel') && uit.includes('knop:open_casino'), 'de beurtkaarten blijven');
  assert.ok(uit.includes('knop:verborgenhand_open') && uit.includes('knop:rk_sabotage_1'));
  assert.ok(!uit.includes('knop:home_verversen'));
});

test('spelen: elke rij is een raster van twee, ook de chips en Overig, en niet meer opzij', () => {
  const html = spelenHtml(stand(), homeMetVeiling, { nu: DONDERDAG, acties: ACTIES, getoond: ['knop:open_duel', 'knop:open_casino'] });
  assert.ok(html.includes('data-sp-sectie="overig"'));
  const rijen = html.match(/<ul class="(sp-rij|sp-chips)[^"]*"/g) || [];
  assert.ok(rijen.length >= 4, `te weinig rijen: ${rijen.length}`);
  for (const r of rijen) assert.match(r, /\btl-raster"/);
  const alles = spelenHtml(stand({ commandos: Array.from({ length: 15 }, (_, i) => ({ woord: `zzz${i}` })) }), [], { nu: DONDERDAG, acties: [], alles: true });
  assert.doesNotMatch(alles, /sp-rij--raster/);
  assert.match(alles, /<ul class="sp-rij tl-raster" data-sp-sectie="overig">/);
});
