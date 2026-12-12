// Tests voor de getoonde schermen en de actiecontrole van de app. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maakSchermen, actieInBlokken } = require('./appschermen.js');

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
  // een vorm die Slack voor een select nooit stuurt
  assert.equal(s.magActie('s1', 'home', { action_id: 'kies', value: 'a' }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_option: { value: 'x' } }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'meer', selected_option: { value: 'y' } }), false);
});

test('users_select en multi_static_select: users_select een Slack-id, multi alleen getoonde opties', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({
    type: 'actions',
    elements: [{ type: 'users_select', action_id: 'wie' }, { type: 'multi_static_select', action_id: 'meer', options: [opt('a'), opt('b')] }],
  }));
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie', selected_user: 'U123' }), true);
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie', selected_option: { value: 'U123' } }), false);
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

test('magActie weigert gedwongen types, extra velden, valse labels en lege keuzes', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({
    type: 'actions',
    elements: [knop('k', '5'), knop('kz'),
      { type: 'static_select', action_id: 'kies', options: [opt('a')] },
      { type: 'multi_static_select', action_id: 'multi', options: [opt('a')] },
      { type: 'checkboxes', action_id: 'vink', options: [opt('a')] }],
  }));
  const mag = (a) => s.magActie('s1', 'home', a);
  // type-dwang
  assert.equal(mag({ action_id: 'k', value: 5 }), false);
  assert.equal(mag({ action_id: 'k', value: ['5'] }), false);
  assert.equal(mag({ action_id: 'kies', selected_option: { value: ['a'] } }), false);
  assert.equal(mag({ action_id: 'multi', selected_options: [{ value: ['a'] }] }), false);
  // extra velden naast de gecontroleerde
  assert.equal(mag({ action_id: 'kies', selected_option: { value: 'a' }, value: 'EVIL' }), false);
  assert.equal(mag({ action_id: 'k', value: '5', selected_option: { value: 'EVIL' } }), false);
  assert.equal(mag({ action_id: 'kz', selected_options: [] }), false);
  assert.equal(mag({ action_id: 'multi', selected_options: [{ value: 'a' }], selected_option: { value: 'a' } }), false);
  // vals label
  assert.equal(mag({ action_id: 'kies', selected_option: { value: 'a', text: { type: 'plain_text', text: 'EVIL' } } }), false);
  assert.equal(mag({ action_id: 'kies', selected_option: { value: 'a', text: { type: 'plain_text', text: 'a' } } }), true);
  // lege enkelvoudige keuze geweigerd, lege meervoudige toegestaan
  assert.equal(mag({ action_id: 'kies' }), false);
  assert.equal(mag({ action_id: 'kies', selected_option: null }), false);
  assert.equal(mag({ action_id: 'multi', selected_options: [] }), true);
  // geen array
  assert.equal(mag({ action_id: 'multi', selected_options: { value: 'a' } }), false);
  assert.equal(mag({ action_id: 'vink', selected_options: 'EVIL' }), false);
  assert.equal(mag({ action_id: 'vink' }), false);
});

test('magIndienen past dezelfde vormregels toe op keuzevelden', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'E-1', { type: 'modal', blocks: [
    { type: 'input', block_id: 'b1', element: { type: 'radio_buttons', action_id: 'r', options: [opt('ja')] } },
    { type: 'input', block_id: 'b2', element: { type: 'checkboxes', action_id: 'c', options: [opt('x')] } },
  ] });
  const ind = (st) => s.magIndienen('s1', 'E-1', st);
  assert.equal(ind({ b1: { r: { type: 'radio_buttons', selected_option: { value: 'ja' }, value: 'EVIL' } } }), false);
  assert.equal(ind({ b1: { r: { type: 'radio_buttons', selected_option: { value: ['ja'] } } } }), false);
  assert.equal(ind({ b1: { r: { type: 'radio_buttons', selected_option: { value: 'ja', text: { type: 'plain_text', text: 'EVIL' } } } } }), false);
  assert.equal(ind({ b1: { r: { type: 'radio_buttons', selected_options: [{ value: 'ja' }] } } }), false);
  assert.equal(ind({ b2: { c: { type: 'checkboxes', selected_options: 'EVIL' } } }), false);
  assert.equal(ind({ b2: { c: { type: 'checkboxes', selected_options: [] } } }), true);
  // Slack stuurt `null` voor een niet ingevuld optioneel veld
  assert.equal(ind({ b1: { r: { type: 'radio_buttons', selected_option: null } } }), true);
});

// ── Vrije velden: wat Slack zelf afdwingt, dwingt de app ook af ──
// Een venster met één veld van dit element; ind(w) dient alleen dat veld in.
function veld(element) {
  const s = maakSchermen();
  s.onthoud('s1', 'V-1', { type: 'modal', blocks: [{ type: 'input', block_id: 'b', element: { action_id: 'x', ...element } }] });
  return (w) => s.magIndienen('s1', 'V-1', { b: { x: { type: element.type, ...w } } });
}

test('plain_text_input: tekst binnen max_length en min_length, Slacks 3000 als er geen max is', () => {
  const ind = veld({ type: 'plain_text_input', min_length: 2, max_length: 5 });
  assert.equal(ind({ value: '12345' }), true);
  assert.equal(ind({ value: '123456' }), false);
  assert.equal(ind({ value: '12' }), true);
  assert.equal(ind({ value: '1' }), false);
  assert.equal(ind({ value: null }), true); // leeg: min_length geldt niet
  assert.equal(ind({ value: '' }), true);
  assert.equal(ind({}), true);
  for (const kapot of [['a'], 5, { a: 1 }, true]) assert.equal(ind({ value: kapot }), false, JSON.stringify(kapot));
  assert.equal(ind({ value: 'abc', selected_user: 'U123' }), false);
  assert.equal(ind({ value: 'abc', selected_option: { value: 'abc' } }), false);
  const vrij = veld({ type: 'plain_text_input' });
  assert.equal(vrij({ value: 'k'.repeat(3000) }), true);
  assert.equal(vrij({ value: 'k'.repeat(3001) }), false);
});

test('number_input: een eindig getal als tekst, geheel tenzij decimaal mag, binnen min en max', () => {
  const ind = veld({ type: 'number_input', is_decimal_allowed: false, min_value: '1', max_value: '5' });
  assert.equal(ind({ value: '1' }), true);
  assert.equal(ind({ value: '5' }), true);
  assert.equal(ind({ value: '0' }), false);
  assert.equal(ind({ value: '6' }), false);
  assert.equal(ind({ value: '2.5' }), false);
  assert.equal(ind({ value: null }), true);
  for (const kapot of ['', ' ', 'abc', 'Infinity', 'NaN', '50e-1', '0x5', '1.', 3, ['3']]) assert.equal(ind({ value: kapot }), false, JSON.stringify(kapot));
  const dec = veld({ type: 'number_input', is_decimal_allowed: true, max_value: '2.5' });
  assert.equal(dec({ value: '2.5' }), true);
  assert.equal(dec({ value: '2.51' }), false);
  assert.equal(dec({ value: '-1000000' }), true);
});

test('number_input: .5 en -.5 zijn getallen, 5. niet', () => {
  const dec = veld({ type: 'number_input', is_decimal_allowed: true });
  for (const goed of ['.5', '-.5', '0.5', '-0.5', '5']) assert.equal(dec({ value: goed }), true, goed);
  for (const kapot of ['5.', '-5.', '.', '-.', '-', '..5', '.5.', '+.5']) assert.equal(dec({ value: kapot }), false, kapot);
  const ind = veld({ type: 'number_input', is_decimal_allowed: false });
  assert.equal(ind({ value: '.5' }), false, 'geen heel getal');
});

test('url_text_input: alleen http(s), hoogstens 3000 tekens', () => {
  const ind = veld({ type: 'url_text_input' });
  assert.equal(ind({ value: 'https://kroket.nl/gezicht.png' }), true);
  assert.equal(ind({ value: 'http://kroket.nl' }), true);
  assert.equal(ind({ value: null }), true);
  for (const kapot of ['javascript:alert(1)', 'ftp://kroket.nl', 'data:text/html,x', 'geen url', 'https://', ['https://kroket.nl']]) {
    assert.equal(ind({ value: kapot }), false, JSON.stringify(kapot));
  }
  const basis = 'https://kroket.nl/';
  assert.equal(ind({ value: basis + 'a'.repeat(3000 - basis.length) }), true);
  assert.equal(ind({ value: basis + 'a'.repeat(3001 - basis.length) }), false);
});

test('users_select: selected_user is een Slack-id; leeg alleen bij indienen', () => {
  const ind = veld({ type: 'users_select' });
  assert.equal(ind({ selected_user: 'U0123ABC' }), true);
  assert.equal(ind({ selected_user: 'W12' }), true);
  assert.equal(ind({ selected_user: null }), true);
  for (const kapot of ['__proto__', 'u123', 'U1', 'U12 ', 'C123', '', ['U123'], 123]) {
    assert.equal(ind({ selected_user: kapot }), false, JSON.stringify(kapot));
  }
  assert.equal(ind({}), false);
  assert.equal(ind({ selected_user: 'U123', value: 'U123' }), false);
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({ type: 'actions', elements: [{ type: 'users_select', action_id: 'wie' }] }));
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie', selected_user: '__proto__' }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie', selected_user: null }), false);
  assert.equal(s.magActie('s1', 'home', { action_id: 'wie' }), false);
});

test('multi_static_select en checkboxes: niet meer dan max_selected_items', () => {
  const opties = [opt('a'), opt('b'), opt('c')];
  for (const type of ['multi_static_select', 'checkboxes']) {
    const ind = veld({ type, options: opties, max_selected_items: 2 });
    assert.equal(ind({ selected_options: [{ value: 'a' }, { value: 'b' }] }), true, type);
    assert.equal(ind({ selected_options: [{ value: 'a' }, { value: 'b' }, { value: 'c' }] }), false, type);
    const zonder = veld({ type, options: opties });
    assert.equal(zonder({ selected_options: [{ value: 'a' }, { value: 'b' }, { value: 'c' }] }), true, type);
  }
});

// Slack toetst min_length, getalgrenzen en webadressen pas bij Verstuur; tussendoor (een knop in een
// venster, een veld als actie) stuurt Slack de ruwe invoer. Vorm, maximale lengte en max_selected_items
// gelden altijd: verder laat Slacks invoerveld het niet komen.
test('als actie gedrukt: vorm, lengte en max_selected_items, maar niet de grenzen van versturen', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'home', view({ type: 'actions', elements: [
    { type: 'plain_text_input', action_id: 'tekst', min_length: 2, max_length: 3 },
    { type: 'number_input', action_id: 'getal', is_decimal_allowed: false, max_value: '9' },
    { type: 'url_text_input', action_id: 'url' },
    { type: 'multi_static_select', action_id: 'meer', options: [opt('a'), opt('b')], max_selected_items: 1 },
  ] }));
  const mag = (a) => s.magActie('s1', 'home', a);
  assert.equal(mag({ action_id: 'tekst', value: 'abc' }), true);
  assert.equal(mag({ action_id: 'tekst', value: 'a' }), true);
  assert.equal(mag({ action_id: 'tekst', value: 'abcd' }), false);
  assert.equal(mag({ action_id: 'tekst', value: ['abc'] }), false);
  assert.equal(mag({ action_id: 'getal', value: '10' }), true);
  assert.equal(mag({ action_id: 'getal', value: 'k'.repeat(3001) }), false);
  assert.equal(mag({ action_id: 'url', value: 'htt' }), true);
  assert.equal(mag({ action_id: 'meer', selected_options: [{ value: 'a' }] }), true);
  assert.equal(mag({ action_id: 'meer', selected_options: [{ value: 'a' }, { value: 'b' }] }), false);
  // een knop met een selected_user erbij is niet wat Slack stuurt
  s.onthoud('s1', 'E-1', view({ type: 'actions', elements: [knop('k', '1')] }));
  assert.equal(s.magActie('s1', 'E-1', { action_id: 'k', value: '1', selected_user: 'U123' }), false);
});

test('magIndienen tussendoor (knop in een venster): te korte tekst en getal buiten de grenzen mogen, te lang niet', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'V-1', { type: 'modal', blocks: [
    { type: 'input', block_id: 'reden', element: { type: 'plain_text_input', action_id: 'tekst', min_length: 10, max_length: 20 } },
    { type: 'input', block_id: 'inzet', element: { type: 'number_input', action_id: 'n', is_decimal_allowed: false, min_value: '1', max_value: '5' } },
  ] });
  const st = (tekst, n) => ({ reden: { tekst: { type: 'plain_text_input', value: tekst } }, inzet: { n: { type: 'number_input', value: n } } });
  assert.equal(s.magIndienen('s1', 'V-1', st('kort', '99'), false), true);
  assert.equal(s.magIndienen('s1', 'V-1', st('k'.repeat(21), '1'), false), false);
  assert.equal(s.magIndienen('s1', 'V-1', st('kort', '99')), false, 'versturen is streng');
});

test('veldFouten: bij versturen de foutregel per veld zoals Slack hem geeft; null als alles klopt', () => {
  const s = maakSchermen();
  s.onthoud('s1', 'V-1', { type: 'modal', blocks: [
    { type: 'input', block_id: 'reden', element: { type: 'plain_text_input', action_id: 'tekst', min_length: 10, max_length: 20 } },
    { type: 'input', block_id: 'inzet', element: { type: 'number_input', action_id: 'n', is_decimal_allowed: false, min_value: '1', max_value: '5' } },
    { type: 'input', block_id: 'web', element: { type: 'url_text_input', action_id: 'u' } },
    { type: 'input', block_id: 'wie', element: { type: 'multi_static_select', action_id: 'm', options: [opt('a'), opt('b')], max_selected_items: 1 } },
  ] });
  const fout = (blok, actie, w) => s.veldFouten('s1', 'V-1', { [blok]: { [actie]: w } });
  assert.deepEqual(fout('reden', 'tekst', { value: 'goed werk' }), { reden: 'Minimaal 10 tekens.' });
  assert.deepEqual(fout('reden', 'tekst', { value: 'k'.repeat(21) }), { reden: 'Hoogstens 20 tekens.' });
  assert.equal(fout('reden', 'tekst', { value: 'bleef tot acht uur' }), null);
  assert.equal(fout('reden', 'tekst', { value: null }), null);
  assert.deepEqual(fout('inzet', 'n', { value: '6' }), { inzet: 'Hoogstens 5.' });
  assert.deepEqual(fout('inzet', 'n', { value: '0' }), { inzet: 'Minimaal 1.' });
  assert.deepEqual(fout('inzet', 'n', { value: '2.5' }), { inzet: 'Vul een heel getal in.' });
  assert.deepEqual(fout('inzet', 'n', { value: '0x5' }), { inzet: 'Vul een getal in.' });
  assert.deepEqual(fout('inzet', 'n', { value: '.5' }), { inzet: 'Vul een heel getal in.' });
  assert.deepEqual(fout('inzet', 'n', { value: '5.' }), { inzet: 'Vul een getal in.' });
  assert.equal(fout('inzet', 'n', { value: '5' }), null);
  assert.deepEqual(fout('web', 'u', { value: 'javascript:alert(1)' }), { web: 'Vul een webadres in dat begint met http:// of https://.' });
  assert.deepEqual(fout('wie', 'm', { selected_options: [{ value: 'a' }, { value: 'b' }] }), { wie: 'Kies er hoogstens 1.' });
  // geen fouttekst voor wat niet getoond is of de verkeerde vorm heeft: dat blijft een 403
  assert.equal(fout('reden', 'tekst', { value: ['te', 'kort'] }), null);
  assert.equal(fout('bestaat', 'niet', { value: 'x' }), null);
  assert.equal(s.veldFouten('s1', 'V-onbekend', { reden: { tekst: { value: 'kort' } } }), null);
});

test('actieInBlokken: dezelfde regels als magActie, op de blokken van één bericht', () => {
  const blocks = [
    { type: 'actions', block_id: 'b', elements: [knop('koop', 'friet'), { type: 'static_select', action_id: 'kies', options: [opt('2'), opt('4')] }] },
    { type: 'section', text: { type: 'mrkdwn', text: 'x' }, accessory: knop('los') },
  ];
  assert.equal(actieInBlokken(blocks, { action_id: 'koop', value: 'friet' }), true);
  assert.equal(actieInBlokken(blocks, { action_id: 'koop', block_id: 'b', value: 'friet' }), true);
  assert.equal(actieInBlokken(blocks, { action_id: 'koop', block_id: 'ander', value: 'friet' }), false);
  assert.equal(actieInBlokken(blocks, { action_id: 'koop', value: 'kroket' }), false);
  assert.equal(actieInBlokken(blocks, { action_id: 'kies', selected_option: { value: '4' } }), true);
  assert.equal(actieInBlokken(blocks, { action_id: 'kies', selected_option: { value: '3' } }), false);
  assert.equal(actieInBlokken(blocks, { action_id: 'kies', value: '4' }), false);
  assert.equal(actieInBlokken(blocks, { action_id: 'los' }), true);
  assert.equal(actieInBlokken(blocks, { action_id: 'onbekend' }), false);
  for (const leeg of [null, undefined, [], 'blokken', {}]) assert.equal(actieInBlokken(leeg, { action_id: 'koop', value: 'friet' }), false);
  assert.equal(actieInBlokken(blocks, null), false);
});
