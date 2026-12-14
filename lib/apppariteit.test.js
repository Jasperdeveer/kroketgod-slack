// Tests voor lib/apppariteit.js: telt de knoppen, keuzes, velden en woorden in de blokken van de bot en in wat de app
// ervan tekent, zodat een vaste test kan zien dat er in De Tempel niets ontbreekt (spec §6).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./apppariteit.js');
const { blokkenNaarHtml } = require('../app/blokken.js');

const plain = (text) => ({ type: 'plain_text', text });
const mrk = (text) => ({ type: 'mrkdwn', text });
const ctx = { namen: { UA: 'Alfa', UB: 'Bravo' }, schermId: 'home' };
const opt = (v, t = v) => ({ text: plain(t), value: v });

const FIXTURE = [
  { type: 'section', block_id: 's', text: mrk('*Hallo* <@UA>'), accessory: { type: 'button', action_id: 'knop_s', value: 'v1', text: plain('Doe') } },
  { type: 'section', block_id: 'k', text: mrk('Kies'), accessory: { type: 'static_select', action_id: 'kies', placeholder: plain('Kies iets'),
    options: [opt('a', 'Appel')], option_groups: [{ label: plain('Groep'), options: [opt('b', 'Bal'), opt('c', 'Citroen')] }] } },
  { type: 'actions', block_id: 'acties', elements: [
    { type: 'button', action_id: 'a1', value: 'x', text: plain('Een') },
    { type: 'button', action_id: 'a2', text: plain('Twee') },
    { type: 'button', url: 'https://x.nl/pad', text: plain('Link') },
    { type: 'overflow', action_id: 'meer', options: [opt('o1', 'Optie een'), opt('o2', 'Optie twee')] },
    { type: 'users_select', action_id: 'wie', placeholder: plain('Lid') },
    { type: 'radio_buttons', action_id: 'radio', options: [opt('r1', 'Rood'), opt('r2', 'Groen')] },
    { type: 'checkboxes', action_id: 'vink', options: [opt('v1', 'Vinkje')] },
    { type: 'multi_static_select', action_id: 'veel', placeholder: plain('Veel'), options: [opt('m1', 'Mango')] },
  ] },
  { type: 'container', title: plain('Bak'), child_blocks: [
    { type: 'carousel', elements: [{ type: 'card', block_id: 'kaart', title: plain('Kaartje'), body: mrk('Lijf van de kaart'), actions: [{ type: 'button', action_id: 'kaart_knop', value: '7', text: plain('Ga') }] }] },
    { type: 'actions', block_id: 'binnen', elements: [{ type: 'static_select', action_id: 'binnen_kies', placeholder: plain('Binnen'), options: [opt('z', 'Zon')] }] },
  ] },
  { type: 'input', block_id: 'veldblok', label: plain('Naam'), element: { type: 'plain_text_input', action_id: 'naam' } },
  { type: 'input', block_id: 'keuzeblok', label: plain('Soort'), element: { type: 'radio_buttons', action_id: 'soort', options: [opt('s1', 'Soort een')] } },
];

const VERWACHT = [
  'keuze:binnen_kies:z', 'keuze:kies:a', 'keuze:kies:b', 'keuze:kies:c', 'keuze:meer:o1', 'keuze:meer:o2', 'keuze:radio:r1',
  'keuze:radio:r2', 'keuze:veel:m1', 'keuze:vink:v1', 'knop:a1:x', 'knop:a2:', 'knop:kaart_knop:7', 'knop:knop_s:v1',
  'lid:wie', 'link:https://x.nl/pad', 'veld:keuzeblok.soort', 'veld:veldblok.naam',
];

test('bediening uit blokken', () => {
  assert.deepEqual(P.bedieningVanBlokken(FIXTURE), VERWACHT);
});

test('bediening uit html: de huidige weergave verliest niets', () => {
  assert.deepEqual(P.bedieningVanHtml(blokkenNaarHtml(FIXTURE, ctx)), VERWACHT);
});

test('een element dat de app niet kent, telt mee (en ontbreekt dan in de app)', () => {
  const blokken = [{ type: 'actions', elements: [{ type: 'datepicker', action_id: 'dag' }] }];
  assert.deepEqual(P.bedieningVanBlokken(blokken), ['element:datepicker:dag']);
  assert.deepEqual(P.vergelijk(blokken, [blokkenNaarHtml(blokken, ctx)], ctx).bedieningOntbreekt, ['element:datepicker:dag']);
});

test('data-keuze telt als keuze', () => {
  assert.deepEqual(P.bedieningVanHtml('<button data-actie="{&quot;action_id&quot;:&quot;m&quot;,&quot;type&quot;:&quot;static_select&quot;}" data-keuze="{&quot;selected_option&quot;:{&quot;value&quot;:&quot;x&quot;}}">'), ['keuze:m:x']);
});

test('vergelijk vindt wat ontbreekt', () => {
  const html = blokkenNaarHtml(FIXTURE, ctx);
  assert.deepEqual(P.vergelijk(FIXTURE, [html], ctx), { bedieningOntbreekt: [], tekstOntbreekt: [] });
  const zonderKnop = html.replace(/<button[^>]*knop_s[^>]*>Doe<\/button>/, '');
  assert.notEqual(zonderKnop, html);
  assert.deepEqual(P.vergelijk(FIXTURE, [zonderKnop], ctx).bedieningOntbreekt, ['knop:knop_s:v1']);
  const zonderZin = html.replace('Lijf van de kaart', '');
  const weg = P.vergelijk(FIXTURE, [zonderZin], ctx).tekstOntbreekt;
  assert.ok(weg.some((r) => r.startsWith('"lijf" (uit: ')), weg.join('; '));
});

test('vergelijk is blind voor de tekstlaag', () => {
  const blokken = [{ type: 'section', text: mrk('*UW BEURT*\n> `▓▓░` *0/3* Drijf terug — *+1*') }];
  const html = '<span class="kg-kopje">Uw beurt</span><progress class="kg-balk" value="0" max="3"></progress><span>0/3 Drijf terug</span><span>+1</span>';
  assert.deepEqual(P.vergelijk(blokken, [html], ctx).tekstOntbreekt, []);
});

test('woorden: mentions worden namen, links hun label, emoji tellen niet', () => {
  const w = P.woordenVanBlokken([{ type: 'section', text: mrk('<@UB> zag <https://x.nl|de site> :kroket: 🍤') }], ctx);
  assert.deepEqual([...w.keys()].sort(), ['bravo', 'de', 'site', 'zag']);
  // Een aria-label telt alleen op een bediening zonder eigen zichtbare tekst (een icoonknop), niet op een lijst of sectie.
  assert.ok(!P.woordenVanHtml('<p aria-label="Verborgen naam">a &amp; b</p>').has('verborgen'));
  assert.ok(!P.woordenVanHtml('<ul aria-label="Spellen"><li>x</li></ul><section aria-label="Naslag"></section>').has('spellen'));
  assert.ok(!P.woordenVanHtml('<button type="button" aria-label="Sluit">Dicht</button>').has('sluit'), 'een knop met eigen tekst: het label telt niet');
  assert.ok(P.woordenVanHtml('<button type="button" aria-label="Sluit"><span aria-hidden="true">✕</span></button>').has('sluit'), 'een icoonknop: het label telt');
  assert.ok(P.woordenVanHtml('<a href="x" aria-label="Terug"></a><input aria-label="Zoek">').has('terug'));
});

// Taak 15: keuzelijsten zijn knoppen, een lijst, een raster of plus en min (app/invoer.js). De sleutels blijven gelijk.
test('pariteit: keuzesleutels ook in de nieuwe markup', () => {
  const d = (o) => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const html = '<details class="kg-uitklap"><summary class="kg-uitklap-kop">Kies</summary>'
    + `<div class="inv inv-keuzes" role="group" aria-label="Kies" data-naam="r.k" data-soort="een" data-actie="${d({ action_id: 'k', block_id: 'r', type: 'static_select' })}" data-scherm="home" data-type="static_select">`
    + '<button type="button" class="inv-knop inv-keuze" data-waarde="a&amp;b" aria-pressed="false">A</button>'
    + '<button type="button" class="inv-knop inv-keuze" data-waarde="c" aria-pressed="true">C</button></div></details>'
    + `<div class="inv inv-raster" role="group" aria-label="Wie" data-naam="r.w" data-soort="een" data-actie="${d({ action_id: 'w', type: 'users_select' })}" data-scherm="home" data-type="users_select">`
    + '<button type="button" class="inv-knop inv-lid" data-lid="UA" aria-pressed="false"><span class="inv-naam">Alfa</span></button></div>'
    + '<div class="inv inv-getal" role="group" aria-label="Aantal" data-naam="inzet.aantal" data-soort="getal" data-min="1" data-type="number_input">'
    + '<div class="inv-teller"><button type="button" class="inv-knop inv-rond" data-stap="-1">−</button><output class="inv-cijfer">1</output></div></div>'
    + '<div class="inv inv-lijst inv-meer" role="group" aria-label="Wie" data-naam="doelwit.keuze" data-soort="lijst" data-type="multi_static_select">'
    + '<input type="search" class="inv-zoek" aria-label="Zoek"><button type="button" class="inv-knop inv-rij" data-waarde="UB" aria-pressed="false">Bravo</button></div>';
  assert.deepEqual(P.bedieningVanHtml(html), ['keuze:k:a&b', 'keuze:k:c', 'lid:w', 'veld:doelwit.keuze', 'veld:inzet.aantal']);

  // En de echte weergave: elk keuzetype in een actions-blok, als accessory en in een input-blok, kort en lang.
  const veel = (n, p = 'o') => Array.from({ length: n }, (_, i) => opt(`${p}${i}`, `Optie ${p} ${i}`));
  const blokken = [
    { type: 'actions', block_id: 'r', elements: [
      { type: 'static_select', action_id: 'kort', options: veel(3, 'k') },
      { type: 'static_select', action_id: 'lang', options: veel(14, 'l'), option_groups: [{ label: plain('Groep'), options: veel(2, 'g') }] },
      { type: 'multi_static_select', action_id: 'meer', options: veel(5, 'm') },
      { type: 'overflow', action_id: 'over', options: veel(2, 'v') },
      { type: 'users_select', action_id: 'wie' },
      { type: 'radio_buttons', action_id: 'radio', options: veel(6, 'r') },
      { type: 'checkboxes', action_id: 'vink', options: veel(2, 'c') },
    ] },
    { type: 'section', block_id: 's', text: mrk('Kies'), accessory: { type: 'users_select', action_id: 'acc_wie' } },
    ...['static_select', 'multi_static_select', 'radio_buttons', 'checkboxes'].map((type, i) => (
      { type: 'input', block_id: `in${i}`, label: plain('Veld'), element: { type, action_id: 'a', options: veel(i + 3, `i${i}`) } })),
    { type: 'input', block_id: 'inu', label: plain('Wie'), element: { type: 'users_select', action_id: 'a' } },
    { type: 'input', block_id: 'inn', label: plain('Aantal'), element: { type: 'number_input', action_id: 'a', is_decimal_allowed: false, min_value: '1' } },
  ];
  const html2 = blokkenNaarHtml(blokken, ctx);
  assert.doesNotMatch(html2, /<select/);
  assert.deepEqual(P.bedieningVanHtml(html2), P.bedieningVanBlokken(blokken));
  assert.deepEqual(P.vergelijk(blokken, [html2], ctx), { bedieningOntbreekt: [], tekstOntbreekt: [] });
});

test('bedieningVanTabs: de eigen attributen van de tabs worden Home-sleutels', () => {
  const html = '<button data-vd-actie="regie_hete_kroket" data-vd-value="hete">x</button><button data-vd-actie="home_x">y</button>'
    + '<button data-sp-nmenu="home_menu_spel" data-sp-nkeuze="casino">c</button>'
    + '<button data-rj-menu="home_menu_rijk" data-rj-keuze="seizoen">s</button><button data-rj-nmenu="home_menu_recht" data-rj-nkeuze="wrok">w</button>'
    + '<button data-ik-menu="home_menu_status" data-ik-keuze="titels">t</button>'
    + '<button data-sp-overig="knop:gast_x">g</button><button data-sp-overig="menu:kvdd">k</button><button data-sp-overig="cmd:zus">z</button>';
  assert.deepEqual(P.bedieningVanTabs(html), [
    'keuze:*:kvdd', 'keuze:home_menu_recht:wrok', 'keuze:home_menu_rijk:seizoen', 'keuze:home_menu_spel:casino', 'keuze:home_menu_status:titels',
    'knop:gast_x:*', 'knop:home_x:', 'knop:regie_hete_kroket:hete']);
});

test('sleutelIn: * is een jokerteken per deel', () => {
  assert.equal(P.sleutelIn('knop:a:1', ['knop:a:*']), true);
  assert.equal(P.sleutelIn('keuze:m:o', ['keuze:*:o']), true);
  assert.equal(P.sleutelIn('keuze:m:o', ['keuze:*:p', 'knop:a:*']), false);
  assert.equal(P.sleutelIn('knop:a:1', ['knop:a:2']), false);
});

test('vergelijk: een verzonnen knop en woord die de html niet toont worden gemeld', () => {
  const blokken = [{ type: 'section', text: mrk('Fantoomwoord'), accessory: { type: 'button', text: plain('Fantoomknop'), action_id: 'zz_nep', value: 'v' } }];
  const v = P.vergelijk(blokken, ['<section aria-label="Fantoomwoord"><ul aria-label="Fantoomknop"></ul></section>'], {});
  assert.deepEqual(v.bedieningOntbreekt, ['knop:zz_nep:v']);
  assert.equal(v.tekstOntbreekt.length, 2, 'ook een label op een sectie of lijst verbergt het woord niet');
});
