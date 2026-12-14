'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIES, plekVan, sleutelsVan, overig } = require('../app/acties.js');

const stand = { commandos: [{ woord: 'duel' }] };
const blokken = [
  { type: 'actions', elements: [{ type: 'button', action_id: 'open_duel', text: { type: 'plain_text', text: 'Duel' } },
    { type: 'button', action_id: 'home_verversen', text: { type: 'plain_text', text: 'Ververs' } }] },
  { type: 'container', child_blocks: [{ type: 'actions', block_id: 'home_menus', elements: [
    { type: 'static_select', action_id: 'home_menu_spel', options: [{ value: 'casino' }] }] }] },
];

test('vangnet: sleutelsVan haalt commando\'s, knoppen en menu-opties', () => {
  assert.deepEqual(sleutelsVan(stand, blokken), ['cmd:duel', 'knop:open_duel', 'menu:casino']);
});

test('vangnet: overig is wat geen definitie heeft', () => {
  const acties = [{ id: 'duel', sleutels: ['cmd:duel'] }];
  assert.deepEqual(overig(stand, blokken, { acties }), ['knop:open_duel', 'menu:casino']);
  assert.deepEqual(ACTIES, []);
});

test('vangnet: home_verversen en Home-navigatie tellen niet', () => {
  assert.ok(!sleutelsVan(stand, blokken).includes('knop:home_verversen'));
});

test('vangnet: sleutel met * is een voorvoegsel', () => {
  const acties = [{ id: 'a', sleutels: ['knop:claim_*'] }, { id: 'b', sleutels: ['knop:claim_vergeven_UB'] }];
  assert.equal(plekVan('knop:claim_wraak_UB', acties).id, 'a');
  assert.equal(plekVan('knop:claim_vergeven_UB', acties).id, 'b'); // exact wint
  assert.equal(plekVan('knop:andere', acties), null);
});

test('vangnet: getoond telt niet als overig', () => {
  assert.deepEqual(overig(stand, blokken, { getoond: ['knop:open_duel'], acties: [] }), ['cmd:duel', 'menu:casino']);
});
