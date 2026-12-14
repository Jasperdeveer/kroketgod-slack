// De Tempel 2.0, Ik (app/ik-tab.js, spec §5): het portret met de roemring, drie tegels, de titels als raster, de rijen
// voor eigen acties, de rij Instellingen en de sectie Beheer (alleen voor de beheerder). Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ringBoog, ikHtml } = require('../app/ik-tab.js');

const stand = (over = {}) => ({
  ik: { id: 'UA', naam: 'Alfa', rang: 'Paneerknecht', emoji: '🥩', punten: 5, roem: 19, positie: 3, van: 6, volgende: { kort: 'Frituurridder', nog: 11 } },
  titels: [
    { naam: 'Frituurkoning', emoji: '👑', behaald: false },
    { naam: 'Duelleur', emoji: '⚔️', behaald: true },
    { naam: 'Gokker', emoji: '🎰', behaald: true },
  ],
  rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
  ...over,
});
const optie = (value, text) => ({ text: { type: 'plain_text', text, emoji: true }, value });
const home = [{ type: 'actions', block_id: 'home_menus', elements: [
  { type: 'static_select', action_id: 'home_menu_status', options: [optie('actief', '✨ Actief'), optie('relikwieen', '🏺 Relikwieën'), optie('titels', '🏅 Titels')] },
  { type: 'static_select', action_id: 'home_menu_commandos', options: [optie('commandos', '⌨️ Commando\'s')] },
] }];
const ACTIE = (over) => ({ id: 'x', titel: 'X', icoon: '🔧', sleutels: [], velden: [], naar: () => ({}), ...over });

test('ik: ring 19 van 30', () => {
  const b = ringBoog(19, { nog: 11 });
  assert.equal(b.totaal, 30);
  assert.ok(Math.abs(b.gevuld / b.totaal - 19 / 30) < 0.001);
  assert.ok(Math.abs(b.gevuld / b.totaal - 0.633) < 0.001);
  const h = ikHtml(stand(), home, { acties: [] });
  assert.match(h, /<svg[^>]*class="ik-ring"/);
  assert.match(h, /stroke-dasharray="[\d.]+ [\d.]+"/);
  assert.ok(!/style=/.test(h));
});

test('ik: geen volgende rang, volle ring', () => {
  const b = ringBoog(40, null);
  assert.equal(b.gevuld, b.totaal);
  assert.ok(b.totaal > 0);
  assert.deepEqual(ringBoog(0, { nog: 0 }), { gevuld: 1, totaal: 1 });
  assert.equal(ringBoog(-5, { nog: 10 }).gevuld, 0);
  const h = ikHtml(stand({ ik: { ...stand().ik, volgende: null } }), home, { acties: [] });
  assert.ok(h.includes('Hoogste rang'));
});

test('ik: beheer alleen voor de beheerder', () => {
  const beheer = ACTIE({ id: 'b1', titel: 'Scores', tab: 'ik', sectie: 'beheer' });
  const acties = [beheer];
  const rol = (r) => stand({ rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false, ...r } });
  assert.ok(!ikHtml(rol({}), home, { acties }).includes('data-ik-open="b1"'));
  assert.ok(!ikHtml(rol({ opperkroket: true, beheerder: false }), home, { acties }).includes('data-ik-open="b1"'));
  assert.ok(!ikHtml(rol({ opperkroket: true, beheerder: false }), home, { acties }).includes('Beheer'));
  const b = ikHtml(rol({ beheerder: true }), home, { acties });
  assert.ok(b.includes('Beheer') && b.includes('data-ik-open="b1"'));
  assert.ok(ikHtml(rol({ beheerder: true }), home, { acties: [] }).includes('Nog niets te beheren'));
});

test('ik: niet behaalde titels gedimd', () => {
  const h = ikHtml(stand(), home, { acties: [] });
  assert.equal((h.match(/ik-titel--dicht/g) || []).length, 1);
  assert.ok(h.indexOf('Duelleur') < h.indexOf('Frituurkoning') && h.indexOf('Gokker') < h.indexOf('Frituurkoning'));
  assert.ok(h.includes('2 van 3'));
});

test('ik: tegels, portret en escapen', () => {
  const s = stand({ ik: { ...stand().ik, naam: '<b>Al"fa</b>', rang: '<i>x</i>' }, titels: [{ naam: '<img src=x>', emoji: '👑', behaald: true }] });
  const h = ikHtml(s, home, { acties: [] });
  assert.ok(!h.includes('<b>Al') && !h.includes('<img') && !h.includes('<i>x'));
  assert.ok(h.includes('3e') && h.includes('van 6'));
  assert.ok(h.includes('>5<') && h.includes('>19<') && h.includes('Frituurridder'));
});

test('ik: rijen, Instellingen en home-opties', () => {
  const rij = ACTIE({ id: 'a1', titel: 'Wapenrusting', tab: 'ik', icoon: '🛡️' });
  const verborgen = ACTIE({ id: 'a2', titel: 'Geheim', tab: 'ik', zichtbaar: () => false });
  const gooit = ACTIE({ id: 'a3', titel: 'Gooit', tab: 'ik', zichtbaar: () => { throw new Error('x'); } });
  const h = ikHtml(stand(), home, { acties: [rij, verborgen, gooit] });
  assert.ok(h.includes('data-ik-open="a1"') && h.includes('Wapenrusting'));
  assert.ok(!h.includes('data-ik-open="a2"') && !h.includes('data-ik-open="a3"'));
  assert.ok(h.includes('data-doe="instellingen"') && h.includes('Instellingen'));
  assert.ok(h.includes('data-ik-menu="home_menu_status"') && h.includes('data-ik-keuze="relikwieen"') && h.includes('data-ik-keuze="commandos"'));
  const zonder = ikHtml(stand(), [], { acties: [] });
  assert.ok(!zonder.includes('data-ik-keuze') && zonder.includes('data-doe="instellingen"'));
  assert.equal(ikHtml(null, home), '');
});

// Taak 17 (uit Taak 11): bij 0 roem geen boog, want een boog van lengte 0 met ronde uiteinden is een stip.
test('ik: bij 0 roem alleen het spoor, geen stip', () => {
  const nul = ikHtml(stand({ ik: { ...stand().ik, roem: 0, volgende: { kort: 'Frituurridder', nog: 30 } } }), home, { acties: [] });
  assert.match(nul, /class="ik-ring-spoor"/);
  assert.doesNotMatch(nul, /ik-ring-boog/);
  assert.match(ikHtml(stand(), home, { acties: [] }), /class="ik-ring-boog"/);
});

test('ik: titels als raster van twee, zonder veeg-uitleg en zonder eigen tabstop', () => {
  const h = ikHtml(stand(), home, { acties: [] });
  assert.match(h, /<ul class="ik-titels tl-raster" aria-label="Titels">/);
  assert.doesNotMatch(h, /veeg/i);
  assert.doesNotMatch(h, /class="ik-titels[^"]*" tabindex/);
});
