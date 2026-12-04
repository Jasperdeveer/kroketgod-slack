// Tests voor de getoonde schermen en de actiecontrole van de app. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maakSchermen } = require('./appschermen.js');

const knop = (action_id, value) => ({ type: 'button', action_id, ...(value !== undefined ? { value } : {}) });
const opt = (value) => ({ text: { type: 'plain_text', text: value }, value });
const view = (...blocks) => ({ type: 'home', blocks });

test('knop uit een getoonde Home mag, met andere value niet', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({ type: 'actions', elements: [knop('koop', 'friet'), knop('ok')] }));
  assert.equal(s.magActie('s1', 'home', { action_id: 'koop', value: 'friet' }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'koop', value: 'kroket' }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'koop' }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'onbekend', value: 'friet' }), false);
  // knop zonder value: alleen undefined of ''
  assert.equal(s.magActie('s1', 'home', { action_id: 'ok' }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'ok', value: '' }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'ok', value: 'x' }), false);
});

test('knoppen in section.accessory, actions, card.actions, carousel-kaarten en container.child_blocks tellen mee', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view(
    { type: 'section', text: { type: 'mrkdwn', text: 'x' }, accessory: knop('a1', '1') },
    { type: 'actions', elements: [knop('a2', '2')] },
    { type: 'card', actions: [knop('a3', '3')] },
    { type: 'carousel', elements: [{ type: 'card', actions: [knop('a4', '4')] }] },
    { type: 'container', child_blocks: [{ type: 'actions', elements: [knop('a5', '5')] }, { type: 'card', actions: [knop('a6', '6')] }] },
    { type: 'context', elements: [{ type: 'mrkdwn', text: 'geen knop' }] },
  ));
  for (const n of [1, 2, 3, 4, 5, 6]) assert.equal(s.magActie('s1', 'home', { action_id: 'a' + n, value: String(n) }), true, 'a' + n);
  assert.equal(s.magActie('s1', 'home', { action_id: 'a1', value: '2' }), false);
});

test('static_select: alleen een getoonde optie mag', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({
    type: 'actions',
    elements: [{ type: 'static_select', action_id: 'kies', option_groups: [{ options: [opt('a')] }] },
      { type: 'overflow', action_id: 'meer', options: [opt('x')] }],
  }));
  assert.equal(s.magActie('s1', 'home', { action_id: 'kies', selected_option: { value: 'a' } }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'kies', selected_option: { value: 'z' } }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'kies', value: 'a' }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_option: { value: 'x' } }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_option: { value: 'y' } }), false);
});

test('users_select en multi_static_select: users_select vrij, multi alleen getoonde opties', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({
    type: 'actions',
    elements: [{ type: 'users_select', action_id: 'wie' }, { type: 'multi_static_select', action_id: 'meer', options: [opt('a'), opt('b')] }],
  }));
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie', selected_option: { value: 'U123' } }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_options: [{ value: 'a' }, { value: 'b' }] }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_options: [{ value: 'a' }, { value: 'c' }] }), false);
});

test('actie op onbekend of gesloten scherm mag niet', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'E-1', view({ type: 'actions', elements: [knop('a', '1')] }));
  assert.equal(s.magActie('s1', 'E-2', { action_id: 'a', value: '1' }), false);
  assert.equal(s.magActie('s2', 'E-1', { action_id: 'a', value: '1' }), false);
  s.sluit('s1', 'E-1');
  assert.equal(s.scherm('s1', 'E-1'), null);
  assert.equal(s.magActie('s1', 'E-1', { action_id: 'a', value: '1' }), false);
});

test('scherm ouder dan 30 minuten telt niet meer', () => {
  let t = 1000;
  const s = maakSchermen({ nu: () => t });
  const v = view({ type: 'actions', elements: [knop('a', '1')] });
  s.onthoud('s1', 'home', v);
  t += 1_800_000;
  assert.equal(s.magActie('s1', 'home', { action_id: 'a', value: '1' }), true);
  assert.equal(s.scherm('s1', 'home'), v);
  t += 1;
  assert.equal(s.magActie('s1', 'home', { action_id: 'a', value: '1' }), false);
  assert.equal(s.scherm('s1', 'home'), null);
});

test('elfde scherm duwt het oudste eruit', () => {
  const s = maakSchermen();
  const v = view({ type: 'actions', elements: [knop('a', '1')] });
  for (let i = 0; i < 11; i++) s.onthoud('s1', 'E-' + i, v);
  assert.equal(s.scherm('s1', 'E-0'), null);
  assert.equal(s.magActie('s1', 'E-0', { action_id: 'a', value: '1' }), false);
  assert.equal(s.magActie('s1', 'E-1', { action_id: 'a', value: '1' }), true);
  assert.equal(s.magActie('s1', 'E-10', { action_id: 'a', value: '1' }), true);
});

test('magIndienen: radio/select-waarde buiten de opties wordt geweigerd, vrije tekst mag', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'E-1', { type: 'modal', blocks: [
    { type: 'input', block_id: 'b1', element: { type: 'radio_buttons', action_id: 'r', options: [opt('ja'), opt('nee')] } },
    { type: 'input', block_id: 'b2', element: { type: 'plain_text_input', action_id: 't' } },
    { type: 'input', block_id: 'b3', element: { type: 'checkboxes', action_id: 'c', options: [opt('x'), opt('y')] } },
    { type: 'input', block_id: 'b4', element: { type: 'file_input', action_id: 'f' } },
  ] });
  const ok = {
    b1: { r: { type: 'radio_buttons', selected_option: { value: 'ja' } } },
    b2: { t: { type: 'plain_text_input', value: 'wat dan ook' } },
    b3: { c: { type: 'checkboxes', selected_options: [{ value: 'x' }] } },
  };
  assert.equal(s.magIndienen('s1', 'E-1', ok), true);
  assert.equal(s.magIndienen('s1', 'E-1', { b1: { r: { type: 'radio_buttons', selected_option: { value: 'misschien' } } } }), false);
  assert.equal(s.magIndienen('s1', 'E-1', { b3: { c: { type: 'checkboxes', selected_options: [{ value: 'q' }] } } }), false);
  // niet-bestaand blok/actie-paar, of verwisseld
  assert.equal(s.magIndienen('s1', 'E-1', { b2: { r: { type: 'plain_text_input', value: 'a' } } }), false);
  assert.equal(s.magIndienen('s1', 'E-1', { b9: { t: { type: 'plain_text_input', value: 'a' } } }), false);
  // file_input nooit
  assert.equal(s.magIndienen('s1', 'E-1', { b4: { f: { type: 'file_input' } } }), false);
  // onbekend scherm
  assert.equal(s.magIndienen('s1', 'E-2', ok), false);
});

test('sessies zien elkaars schermen niet', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({ type: 'actions', elements: [knop('a', '1')] }));
  assert.equal(s.magActie('s2', 'home', { action_id: 'a', value: '1' }), false);
  assert.equal(s.scherm('s2', 'home'), null);
  s.vergeet('s1');
  assert.equal(s.magActie('s1', 'home', { action_id: 'a', value: '1' }), false);
});
