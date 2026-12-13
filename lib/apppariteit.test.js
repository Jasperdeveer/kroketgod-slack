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
  assert.ok(P.woordenVanHtml('<p aria-label="Verborgen naam">a &amp; b</p>').has('verborgen'));
});
