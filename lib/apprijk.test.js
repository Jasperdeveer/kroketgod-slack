// De Tempel 2.0, Het Rijk (app/rijk.js, spec §5): het podium, de ranglijst, de seizoenskaart, de veegrij en de naslag.
// Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { podium, rijkHtml } = require('../app/rijk.js');

const lid = (id, naam, punten, rang = 'Leerling') => ({ id, naam, rang, emoji: '🥔', punten });
const LEDEN = [lid('UA', 'Alfa', 16), lid('UB', 'Bravo', 14), lid('UC', 'Charlie', 9), lid('UD', 'Delta', 7, 'Paneerknecht'), lid('UE', 'Echo', 3), lid('UF', 'Foxtrot', 2)];
const stand = (over = {}) => ({
  ik: { id: 'UA', naam: 'Alfa', punten: 16, positie: 1 },
  leden: LEDEN,
  seizoen: { nummer: 4, naam: 'De Opstand der Bitterballen', fase: 'opmars', week: 2, voortgang: 0.34, bijdrage: 5 },
  rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
  ...over,
});
const optie = (value, text) => ({ text: { type: 'plain_text', text, emoji: true }, value });
const home = [{ type: 'actions', block_id: 'home_menus', elements: [
  { type: 'static_select', action_id: 'home_menu_rijk', options: [optie('ranglijst', '🏆 Ranglijst'), optie('seizoen', '🌍 Seizoen'), optie('zegezaal', '🏛️ Zegezaal'), optie('galerij', '🖼️ Galerij'), optie('weefsel', '🕸️ Weefsel')] },
  { type: 'static_select', action_id: 'home_menu_recht', options: [optie('wrok', '😤 Wrok'), optie('tribunaal', '⚖️ Tribunaal')] },
] }];
const DECREET = { id: 'decreet', titel: 'Decreet', icoon: '📜', tab: 'rijk', sleutels: ['cmd:decreet'], velden: [], naar: () => ({ commando: 'decreet' }), zichtbaar: (s) => s.rollen.opperkroket };

test('rijk: podium 2-1-3', () => {
  assert.deepEqual(podium(LEDEN).map((l) => l.id), ['UB', 'UA', 'UC']);
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.ok(h.indexOf('Bravo') < h.indexOf('Alfa') && h.indexOf('Alfa') < h.indexOf('Charlie'));
  assert.equal((h.match(/👑/g) || []).length, 1);
  assert.match(h, /rj-plek--1[^>]*>\s*<span class="rj-kroon"/);
  assert.ok(h.includes('rj-nr">4<') && h.includes('Delta') && h.includes('Paneerknecht'));
});

test('rijk: podium met twee leden', () => {
  assert.deepEqual(podium(LEDEN.slice(0, 2)).map((l) => l.id), ['UB', 'UA']);
  assert.deepEqual(podium(LEDEN.slice(0, 1)).map((l) => l.id), ['UA']);
  assert.deepEqual(podium([]), []);
  const h = rijkHtml(stand({ leden: LEDEN.slice(0, 2) }), home, { acties: [] });
  assert.ok(!h.includes('rj-plek--3') && !h.includes('rj-lijst'));
});

test('rijk: het lid zelf is gemerkt', () => {
  assert.ok(rijkHtml(stand(), home, { acties: [] }).includes('rj-plek--1 rj-ik'));
  assert.ok(rijkHtml(stand({ ik: { id: 'UE' } }), home, { acties: [] }).includes('rj-rij rj-ik'));
});

test('rijk: decreet alleen voor de opperkroket', () => {
  const o = { acties: [DECREET] };
  assert.ok(!rijkHtml(stand(), home, o).includes('data-rj-open="decreet"'));
  const s = stand({ rollen: { opperkroket: true } });
  assert.ok(rijkHtml(s, home, o).includes('data-rj-open="decreet"'));
});

test('rijk: geen seizoen, geen kaart', () => {
  assert.ok(!rijkHtml(stand({ seizoen: null }), home, { acties: [] }).includes('rj-seizoen'));
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.ok(h.includes('rj-seizoen') && h.includes('Seizoen 4 · week 2') && h.includes('value="34"') && h.includes('34% bevrijd'));
});

test('rijk: veegrij en naslag komen uit de keuzelijsten van de Home', () => {
  const h = rijkHtml(stand(), home, { acties: [] });
  for (const k of ['zegezaal', 'galerij', 'weefsel']) assert.ok(h.includes(`data-rj-menu="home_menu_rijk" data-rj-keuze="${k}"`), k);
  assert.ok(h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="ranglijst"') && h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="seizoen"'));
  assert.ok(h.includes('data-rj-nmenu="home_menu_recht" data-rj-nkeuze="wrok"') && h.includes('data-rj-nmenu="home_menu_recht" data-rj-nkeuze="tribunaal"'));
  assert.ok(!h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="zegezaal"'));
  const zonder = rijkHtml(stand(), null, { acties: [] });
  assert.ok(!zonder.includes('data-rj-') && !zonder.includes('Naslag'));
  const alleenGalerij = [{ type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_rijk', options: [optie('galerij', '🖼️ Galerij')] }] }];
  const g = rijkHtml(stand(), alleenGalerij, { acties: [] });
  assert.ok(g.includes('data-rj-keuze="galerij"') && !g.includes('data-rj-keuze="weefsel"'));
});

test('rijk: alles wordt ontsnapt en er staat geen style=', () => {
  const s = stand({ leden: [lid('UA', '<img onerror=x>', 5), ...LEDEN.slice(1)], seizoen: { nummer: 1, naam: '"><script>', voortgang: 0.1 } });
  const h = rijkHtml(s, [{ type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_recht', options: [optie('wrok', '<b>"x"</b>')] }] }], { acties: [] });
  assert.ok(!h.includes('<img') && !h.includes('<script') && !h.includes('<b>') && !h.includes('style='));
});

test('rijk: de naslagrijen dragen menu en keuze in twee attributen, zonder NUL (de HTML-parser herschrijft die)', () => {
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.ok(!h.includes('\u0000') && !h.includes('data-rj-naslag'));
  assert.match(h, /<button type="button" class="rj-actie" data-rj-nmenu="home_menu_recht" data-rj-nkeuze="wrok">/);
});

test('rijk: een zichtbaar() dat gooit (geen stand.rollen) verbergt de rij en gooit zelf niet', () => {
  const s = stand();
  delete s.rollen;
  let h;
  assert.doesNotThrow(() => { h = rijkHtml(s, home, { acties: [DECREET] }); });
  assert.ok(!h.includes('data-rj-open="decreet"'));
});

test('rijk: zegezaal en galerij staan als raster van twee', () => {
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.match(h, /<ul class="sp-rij tl-raster">/);
});
