'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { blokkenNaarHtml, mrkdwnNaarHtml } = require('../app/blokken.js');

const ctx = { namen: { U1: 'Alfa', U2: '<b>x</b>' }, emoji: { kroket: 'https://x.nl/k.png', fout: 'javascript:alert(1)' }, schermId: 'home' };
const plain = (text) => ({ type: 'plain_text', text });
const mrk = (text) => ({ type: 'mrkdwn', text });

test('escapet html in mrkdwn en plain_text', () => {
  const aanval = '<script>x</script>"><img onerror=1>';
  const html = blokkenNaarHtml([
    { type: 'section', text: mrk(aanval), fields: [plain(aanval)] },
    { type: 'header', text: plain(aanval) },
    { type: 'image', image_url: 'https://x.nl/a.png', alt_text: aanval, title: plain(aanval) },
    { type: 'section', text: mrk('x'), accessory: { type: 'static_select', action_id: 'a', options: [{ text: plain(aanval), value: aanval }] } },
    { type: 'card', title: plain(aanval), hero_image: { image_url: 'https://x.nl/a.png', alt_text: aanval } },
    { type: 'input', block_id: 'b', label: plain(aanval), element: { type: 'plain_text_input', action_id: 'v', initial_value: aanval, placeholder: plain(aanval) } },
  ], ctx);
  assert.doesNotMatch(html, /<script|<img onerror/);
  assert.equal(html.match(/<(?!\/?(div|h2|figure|figcaption|img|details|summary|button|input|label|span)\b)/), null);
  assert.match(html, /&lt;script&gt;/);
});

test('mrkdwn: vet, cursief, doorgestreept, code, link, mention', () => {
  assert.equal(mrkdwnNaarHtml('*vet* en _cursief_ en ~weg~', ctx), '<strong>vet</strong> en <em>cursief</em> en <del>weg</del>');
  assert.equal(mrkdwnNaarHtml('`*geen vet*`', ctx), '<code>*geen vet*</code>');
  assert.match(mrkdwnNaarHtml('```a\n<b>\n```', ctx), /<pre class="kg-code"><code>a\n&lt;b&gt;\n<\/code><\/pre>/);
  // Taak 11: de opmaak is gedeeld met Het Kanaal (app/opmaak.js); een link krijgt ook noreferrer.
  assert.equal(mrkdwnNaarHtml('<https://a.nl/?x=1&amp;y=2|hier>', ctx), '<a href="https://a.nl/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">hier</a>');
  assert.match(mrkdwnNaarHtml('hoi <@U1>', ctx), />@Alfa</);
  assert.match(mrkdwnNaarHtml('<@U2>', ctx), /@&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(mrkdwnNaarHtml('<@U9>', ctx), />@U9</);
  assert.match(mrkdwnNaarHtml('&gt; citaat\nregel', ctx), /<blockquote class="kg-citaat">citaat<\/blockquote>regel/);
  assert.match(mrkdwnNaarHtml('> citaat', ctx), /<blockquote/);
  assert.equal(mrkdwnNaarHtml('a\nb', ctx), 'a<br>b');
  assert.match(mrkdwnNaarHtml(':kroket: :onbekend: :fout:', ctx), /<img class="kg-emoji" src="https:\/\/x\.nl\/k\.png" alt=":kroket:"> :onbekend: :fout:/);
  assert.match(mrkdwnNaarHtml('<!here>', ctx), />@iedereen</); // Taak 11: <!here> en dergelijke worden @iedereen
});

test('link met javascript: wordt platte tekst', () => {
  const html = mrkdwnNaarHtml('<javascript:alert(1)|klik> <data:text/html,x|d> <https://a.nl|"><script>>', ctx);
  assert.doesNotMatch(html, /href="javascript|href="data|<script/i);
  assert.match(html, /klik/);
  assert.equal((html.match(/<a /g) || []).length, 1);
});

test('knop krijgt data-actie met action_id, block_id en value', () => {
  const html = blokkenNaarHtml([{ type: 'actions', block_id: 'bl"1', elements: [{ type: 'button', action_id: 'a1', style: 'primary', value: 'v"1', text: plain('Ga') }] }], ctx);
  const m = html.match(/data-actie="([^"]*)"/);
  const d = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  assert.deepEqual(d, { action_id: 'a1', block_id: 'bl"1', type: 'button', value: 'v"1' });
  assert.match(html, /data-scherm="home"/);
  assert.match(html, /kg-knop--primary/);
  const zonder = blokkenNaarHtml([{ type: 'actions', elements: [{ type: 'button', action_id: 'a1', text: plain('Ga') }] }], ctx);
  assert.doesNotMatch(zonder, /undefined|block_id/);
});

test('invoervelden: name, data-type, keuzelijsten en input zonder block_id', () => {
  const opties = [{ text: plain('Een'), value: 'een' }, { text: plain('Twee'), value: 'twee' }];
  const html = blokkenNaarHtml([
    { type: 'input', block_id: 'b1', label: plain('Naam'), element: { type: 'plain_text_input', action_id: 'a', multiline: true, max_length: 50 } },
    { type: 'input', block_id: 'b2', label: plain('Kies'), element: { type: 'static_select', action_id: 'k', options: opties, initial_option: opties[1] } },
    { type: 'input', block_id: 'b3', label: plain('Radio'), element: { type: 'radio_buttons', action_id: 'r', options: opties } },
    { type: 'input', block_id: 'b4', label: plain('Wie'), element: { type: 'users_select', action_id: 'u' } },
    { type: 'input', block_id: 'b5', label: plain('Aantal'), element: { type: 'number_input', action_id: 'n', is_decimal_allowed: false, min_value: '1' } },
  ], ctx);
  assert.match(html, /<textarea[^>]*name="b1\.a"[^>]*data-type="plain_text_input"[^>]*maxlength="50"/);
  // Taak 15: keuzes zijn bouwstenen van app/invoer.js met data-naam (de sleutel) en data-type, niet meer name.
  assert.match(html, /data-naam="b2\.k" data-soort="een" data-type="static_select"/);
  assert.match(html, /data-waarde="twee" aria-pressed="true"/);
  assert.match(html, /data-naam="b3\.r" data-soort="een" data-type="radio_buttons"[^>]*><button[^>]*data-waarde="een"/);
  assert.match(html, /data-lid="U1" aria-pressed="false"><span class="inv-av" aria-hidden="true">A<\/span><span class="inv-naam">Alfa<\/span>/);
  assert.match(html, /class="inv inv-getal"[^>]*data-naam="b5\.n"[^>]*data-type="number_input"/);
  assert.match(blokkenNaarHtml([{ type: 'input', label: plain('x'), element: { type: 'plain_text_input', action_id: 'a' } }], ctx), /Dit kan alleen in Slack\./);
});

test('afbeeldingen alleen via http(s)', () => {
  const html = blokkenNaarHtml([
    { type: 'image', image_url: 'javascript:alert(1)', alt_text: 'x' },
    { type: 'image', image_url: 'data:image/svg+xml,<svg onload=1>', alt_text: 'x' },
    { type: 'section', text: mrk('x'), accessory: { type: 'image', image_url: 'ftp://x/a.png', alt_text: 'x' } },
  ], ctx);
  assert.doesNotMatch(html, /<img|<figure/);
  assert.match(blokkenNaarHtml([{ type: 'image', image_url: 'https://x.nl/a.png', alt_text: 'a' }], ctx), /<img[^>]*src="https:\/\/x\.nl\/a\.png"/);
});

test('container wordt <details>, ingeklapt volgens default_collapsed', () => {
  const kind = [{ type: 'section', text: mrk('binnen') }];
  const dicht = blokkenNaarHtml([{ type: 'container', title: plain('Titel'), child_blocks: kind, is_collapsible: true, default_collapsed: true }], ctx);
  const open = blokkenNaarHtml([{ type: 'container', title: plain('Titel'), child_blocks: kind, is_collapsible: true, default_collapsed: false }], ctx);
  assert.match(dicht, /^<details class="kg-container"><summary>Titel<\/summary>/);
  assert.match(open, /^<details class="kg-container" open>/);
  assert.match(open, /binnen/);
});

// Zelfde vormen als bouwAppHome2Blocks in index.js (homeKaart, homeContainer, ranglijstTabel, weekGrafiek).
test('card, carousel, alert, tabel en grafiek renderen zonder fout', () => {
  const knop = { type: 'button', action_id: 'fris', text: plain('Frituur'), value: '1' };
  const blocks = [
    { type: 'alert', level: 'warning', text: plain('Let op') },
    { type: 'container', title: plain('VANDAAG'), is_collapsible: true, default_collapsed: false, child_blocks: [
      { type: 'section', text: mrk('*Hoi* <@U1>') },
      { type: 'context', elements: [mrk('info')] },
      { type: 'table', rows: [[{ type: 'raw_text', text: '#' }, { type: 'raw_text', text: 'Lid' }], [{ type: 'raw_text', text: '1' }, { type: 'raw_text', text: '<b>Jan</b>' }]] },
    ] },
    { type: 'carousel', elements: [{ type: 'card', hero_image: { type: 'image', image_url: 'https://x.nl/h.png', alt_text: 'h' }, title: plain('Frituur'), subtitle: plain('sub'), body: mrk('status'), actions: [knop] }] },
    { type: 'data_visualization', title: 'Uw week', chart: { type: 'line', axis_config: { categories: ['ma', 'di'] }, series: [{ name: 'U', data: [{ label: 'ma', value: 3 }, { label: 'di', value: 5 }] }, { name: 'Gemiddelde', data: [{ label: 'ma', value: 2 }, { label: 'di', value: 4 }] }] } },
  ];
  const html = blokkenNaarHtml(blocks, ctx);
  assert.match(html, /kg-melding--warning/);
  assert.match(html, /<th>Lid<\/th>/);
  assert.match(html, /<td>&lt;b&gt;Jan&lt;\/b&gt;<\/td>/);
  assert.match(html, /kg-kaart-beeld/);
  assert.match(html, /class="kg-knop"[^>]*data-actie=/);
  assert.match(html, /<th>Gemiddelde<\/th>/);
  assert.match(html, /<td>di<\/td><td>5<\/td><td>4<\/td>/);
  assert.doesNotMatch(html, /undefined/);
});

test('onbekend bloktype en file_input geven "Dit kan alleen in Slack."', () => {
  const html = blokkenNaarHtml([{ type: 'nieuw' }, { type: 'input', block_id: 'f', label: plain('Bestand'), element: { type: 'file_input', action_id: 'f' } }], ctx);
  assert.equal((html.match(/Dit kan alleen in Slack\./g) || []).length, 2);
  assert.equal(blokkenNaarHtml(null, ctx), '');
});

test('een kapot blok laat de rest van het scherm staan', () => {
  const kapot = [
    { type: 'section', fields: 'x' },
    { type: 'context', elements: 'x' },
    { type: 'container', child_blocks: 'x', is_collapsible: true },
    { type: 'table', rows: 'x' },
    { type: 'table', rows: [[{ elements: 'x' }]] },
    { type: 'actions', elements: [{ type: 'static_select', action_id: 'a', options: [null] }] },
    { type: 'actions', elements: [{ type: 'static_select', action_id: 'a', option_groups: [null] }] },
    { type: 'actions', elements: [{ type: 'checkboxes', action_id: 'a', options: [], initial_options: 5 }] },
    { type: 'data_visualization', chart: { series: [null] } },
    { type: 'data_visualization', chart: { axis_config: { categories: 'abc' }, series: [] } },
  ];
  const html = blokkenNaarHtml([{ type: 'header', text: plain('Kop') }, ...kapot], ctx);
  assert.match(html, /<h2 class="kg-kop">Kop<\/h2>/);
  assert.equal((html.match(/Dit kan alleen in Slack\./g) || []).length, kapot.length);
});

test('mrkdwn: Slack-entiteiten worden niet dubbel geëscaped en laten geen echte tag door', () => {
  assert.equal(mrkdwnNaarHtml('R&amp;D &lt;b&gt;', ctx), 'R&amp;D &lt;b&gt;');
  assert.equal(mrkdwnNaarHtml('&lt;img onerror=1&gt;', ctx), '&lt;img onerror=1&gt;');
  assert.equal(mrkdwnNaarHtml('`a &amp; &lt;b&gt;`', ctx), '<code>a &amp; &lt;b&gt;</code>');
  assert.match(mrkdwnNaarHtml('<https://a.nl|R&amp;D &lt;i&gt;>', ctx), />R&amp;D &lt;i&gt;<\/a>/);
  assert.match(mrkdwnNaarHtml('&gt; citaat', ctx), /^<blockquote class="kg-citaat">citaat<\/blockquote>$/);
});

test('blokken geeft sier door (tekstlaag voor bot-tekst)', () => {
  assert.match(blokkenNaarHtml([{ type: 'section', text: mrk('*VANDAAG*\nx') }], ctx), /kg-kopje/);
  assert.match(blokkenNaarHtml([{ type: 'header', text: plain('VANDAAG') }], ctx), /<h2 class="kg-kop">Vandaag<\/h2>/);
  const bak = { type: 'container', is_collapsible: true, title: plain('UW OPDRACHTEN'), child_blocks: [{ type: 'divider' }] };
  assert.match(blokkenNaarHtml([bak], ctx), /<summary>Uw opdrachten<\/summary>/);
  assert.match(mrkdwnNaarHtml('`▓░░`', ctx), /<progress class="kg-balk"/);
  const uit = { ...ctx, sier: false };
  assert.doesNotMatch(blokkenNaarHtml([{ type: 'section', text: mrk('*VANDAAG*\nx') }], uit), /kg-kopje/);
  assert.match(blokkenNaarHtml([{ type: 'header', text: plain('VANDAAG') }], uit), />VANDAAG</);
});

test('blokHtml en actieAttrs zijn er voor de bloklaag', () => {
  const B = require('../app/blokken.js');
  assert.equal(typeof B.blokHtml, 'function');
  assert.match(B.actieAttrs({ type: 'button', action_id: 'a', value: 'v' }, 'b', { schermId: 'home' }), /data-actie="\{&quot;action_id&quot;:&quot;a&quot;,&quot;block_id&quot;:&quot;b&quot;,&quot;type&quot;:&quot;button&quot;,&quot;value&quot;:&quot;v&quot;\}" data-scherm="home" data-type="button"/);
});

// ── Taak 15: de vensters van de bot zonder keuzelijst (spec §7) ──
const T15 = { namen: { UA: 'Alfa', UB: '<b>Bravo</b>' }, schermId: 'V1' };
const opts = (n) => Array.from({ length: n }, (_, i) => ({ text: plain(`Optie ${i}`), value: `o${i}` }));
const invoerBlok = (element, extra = {}) => ({ type: 'input', block_id: 'b', label: plain('Veld'), element: { action_id: 'a', ...element }, ...extra });
const actieBlok = (element) => ({ type: 'actions', block_id: 'r', elements: [{ action_id: 'a', ...element }] });
const bijlage = (element) => ({ type: 'section', block_id: 's', text: mrk('Tekst'), accessory: { action_id: 'a', ...element } });
const tel = (s, re) => (s.match(re) || []).length;
const ontsnap = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const gekozen = (html) => [...html.matchAll(/data-(?:waarde|lid)="([^"]*)" aria-pressed="true"/g)].map((m) => ontsnap(m[1]));
// Elk elementtype dat blokken.js tekent, en de typen van Slack die hij niet tekent ("Dit kan alleen in Slack.").
const ELEMENTEN = [
  { type: 'button', text: plain('Ga'), value: 'v' },
  { type: 'static_select', options: opts(3) }, { type: 'static_select', options: opts(6) }, { type: 'static_select', options: opts(20) },
  { type: 'static_select', option_groups: [{ label: plain('G'), options: opts(2) }] },
  { type: 'multi_static_select', options: opts(3) }, { type: 'multi_static_select', options: opts(14) },
  { type: 'overflow', options: opts(3) }, { type: 'overflow', options: opts(5) },
  { type: 'users_select' }, { type: 'multi_users_select' },
  { type: 'radio_buttons', options: opts(3) }, { type: 'radio_buttons', options: opts(7) }, { type: 'checkboxes', options: opts(3) },
  { type: 'plain_text_input' }, { type: 'plain_text_input', multiline: true }, { type: 'url_text_input' },
  { type: 'number_input', is_decimal_allowed: false, min_value: '1', max_value: '9' }, { type: 'number_input', is_decimal_allowed: true },
  { type: 'conversations_select' }, { type: 'channels_select' }, { type: 'external_select' },
  { type: 'multi_conversations_select' }, { type: 'multi_channels_select' }, { type: 'multi_external_select' },
  { type: 'datepicker' }, { type: 'timepicker' }, { type: 'datetimepicker' }, { type: 'email_text_input' }, { type: 'rich_text_input' },
];

test('blokken: nergens nog een select', () => {
  for (const el of ELEMENTEN) {
    for (const blok of [invoerBlok(el), actieBlok(el), bijlage(el)]) {
      const html = blokkenNaarHtml([blok], T15);
      assert.doesNotMatch(html, /<select|<option|<optgroup/, `${el.type} in ${blok.type}`);
      assert.doesNotMatch(html, /\sstyle=/, `${el.type} in ${blok.type}`);
    }
  }
});

test('blokken: static_select met 3 opties wordt knoppen, met 6 een lijst', () => {
  const drie = blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(3) })], T15);
  assert.match(drie, /<div class="inv inv-keuzes"[^>]*data-naam="b\.a"[^>]*data-type="static_select"/);
  assert.equal(tel(drie, /<button type="button" class="inv-knop inv-keuze" data-waarde="o\d"/g), 3);
  const zes = blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(6) })], T15);
  assert.match(zes, /<div class="inv inv-lijst"[^>]*data-naam="b\.a"[^>]*data-soort="een"[^>]*data-type="static_select"/);
  assert.equal(tel(zes, /<button type="button" class="inv-knop inv-rij" data-waarde="o\d"/g), 6);
  assert.doesNotMatch(zes, /inv-zoek/);
  // De grens: vier is nog knoppen; vanaf dertien opties komt er een zoekveld boven de lijst.
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(4) })], T15), /inv-keuzes/);
  assert.doesNotMatch(blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(12) })], T15), /inv-zoek/);
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(13) })], T15), /<input type="search" class="inv-zoek"/);
  // Optiegroepen: één lijst, met de naam van de groep als tussenkop.
  const groep = blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(1),
    option_groups: [{ label: plain('Groep <x>'), options: [{ text: plain('In groep'), value: 'g1' }] }] })], T15);
  assert.match(groep, /inv-lijst/);
  assert.match(groep, /<p class="inv-lijst-kop">Groep &lt;x&gt;<\/p><button type="button" class="inv-knop inv-rij" data-waarde="g1"/);
  // radio_buttons gaat net zo; een uitleg bij een optie past niet op een knop, dus dan een lijst.
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'radio_buttons', options: opts(2) })], T15), /<div class="inv inv-keuzes"[^>]*data-type="radio_buttons"/);
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'radio_buttons', options: opts(5) })], T15), /<div class="inv inv-lijst"[^>]*data-type="radio_buttons"/);
  const uitleg = blokkenNaarHtml([invoerBlok({ type: 'radio_buttons', options: [{ text: plain('Een'), value: 'e', description: plain('Met <uitleg>') }] })], T15);
  assert.match(uitleg, /inv-lijst[\s\S]*<small class="inv-rij-uitleg">Met &lt;uitleg&gt;<\/small>/);
  // Meer dan één: multi_static_select en checkboxes zijn altijd kaartjes met een vinkje.
  for (const type of ['multi_static_select', 'checkboxes']) {
    assert.match(blokkenNaarHtml([invoerBlok({ type, options: opts(2) })], T15),
      new RegExp(`<div class="inv inv-lijst inv-meer"[^>]*data-soort="lijst"[^>]*data-type="${type}"`), type);
  }
});

test('blokken: users_select wordt een ledenraster met de leden uit ctx.namen', () => {
  const html = blokkenNaarHtml([invoerBlok({ type: 'users_select', placeholder: plain('Wie') })], T15);
  assert.match(html, /<div class="inv inv-raster"[^>]*data-naam="b\.a"[^>]*data-soort="een"[^>]*data-type="users_select"/);
  assert.deepEqual([...html.matchAll(/data-lid="([^"]*)"/g)].map((m) => m[1]), ['UA', 'UB']);
  assert.match(html, /<span class="inv-naam">Alfa<\/span>/);
  assert.match(html, /<span class="inv-naam">&lt;b&gt;Bravo&lt;\/b&gt;<\/span>/);
  assert.doesNotMatch(html, /<b>Bravo/);
  // Ook als accessory in een bericht (regie_hete_kroket_kies): het raster, achter een knop met de plaatshouder.
  const acc = blokkenNaarHtml([bijlage({ type: 'users_select', placeholder: plain('Kies een lid') })], T15);
  assert.match(acc, /<summary class="kg-uitklap-kop" data-plaatshouder="Kies een lid">Kies een lid<\/summary><div class="inv inv-raster"/);
  assert.equal(tel(acc, /data-lid=/g), 2);
  // multi_users_select kent de server niet (lib/appschermen.js): die blijft "alleen in Slack".
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'multi_users_select' })], T15), /Dit kan alleen in Slack\./);
});

test('blokken: initial_option staat gekozen', () => {
  const o = opts(6);
  const een = (element) => gekozen(blokkenNaarHtml([invoerBlok(element)], T15));
  assert.deepEqual(een({ type: 'static_select', options: o.slice(0, 3), initial_option: o[1] }), ['o1']);
  assert.deepEqual(een({ type: 'static_select', options: o, initial_option: o[4] }), ['o4']);
  assert.deepEqual(een({ type: 'static_select', options: o }), []);
  assert.deepEqual(een({ type: 'static_select', option_groups: [{ label: plain('G'), options: o }], initial_option: o[5] }), ['o5']);
  assert.deepEqual(een({ type: 'radio_buttons', options: o.slice(0, 3), initial_option: o[2] }), ['o2']);
  assert.deepEqual(een({ type: 'multi_static_select', options: o, initial_options: [o[0], o[3]] }), ['o0', 'o3']);
  assert.deepEqual(een({ type: 'checkboxes', options: o.slice(0, 3), initial_options: [o[1]] }), ['o1']);
  assert.deepEqual(een({ type: 'users_select', initial_user: 'UB' }), ['UB']);
  // In een actions-blok staat de gekozen optie ook in de kop, zoals Slack hem in de keuzelijst toont.
  const html = blokkenNaarHtml([actieBlok({ type: 'static_select', placeholder: plain('Wens een gast'), options: o, initial_option: o[2] })], T15);
  assert.deepEqual(gekozen(html), ['o2']);
  assert.match(html, /<summary class="kg-uitklap-kop" data-plaatshouder="Wens een gast">Optie 2<\/summary>/);
});

test('blokken: een keuze in een actions-blok of als accessory draagt de actie, zoals de keuzelijst die droeg', () => {
  const doos = (html) => {
    const a = /<div class="inv [^>]*>/.exec(html)[0];
    const at = (n) => { const m = new RegExp(`\\s${n}="([^"]*)"`).exec(a); return m && m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'); };
    return { actie: JSON.parse(at('data-actie')), scherm: at('data-scherm'), type: at('data-type'), bevestig: at('data-bevestig') };
  };
  const keuze = blokkenNaarHtml([actieBlok({ type: 'static_select', placeholder: plain('Laad <het> kanon'), options: opts(4),
    confirm: { title: plain('Kanon'), text: mrk('Zeker "echt"?') } })], T15);
  assert.deepEqual(doos(keuze), { actie: { action_id: 'a', block_id: 'r', type: 'static_select' }, scherm: 'V1', type: 'static_select', bevestig: 'Zeker "echt"?' });
  assert.match(keuze, /^<div class="kg-acties"><details class="kg-uitklap"><summary class="kg-uitklap-kop" data-plaatshouder="Laad &lt;het&gt; kanon">Laad &lt;het&gt; kanon<\/summary><div class="inv inv-keuzes"/);
  // Een lange lijst als accessory: dezelfde haken, zonder bevestiging.
  assert.deepEqual(doos(blokkenNaarHtml([bijlage({ type: 'static_select', options: opts(9) })], T15)),
    { actie: { action_id: 'a', block_id: 's', type: 'static_select' }, scherm: 'V1', type: 'static_select', bevestig: null });
  // Overflow: ⋯ met een lijst, ook bij weinig opties.
  const meer = blokkenNaarHtml([actieBlok({ type: 'overflow', options: opts(2) })], T15);
  assert.match(meer, /<summary class="kg-uitklap-kop kg-uitklap-meer" aria-label="Meer">&#8943;<\/summary><div class="inv inv-lijst"/);
  assert.deepEqual(doos(meer).actie, { action_id: 'a', block_id: 'r', type: 'overflow' });
  // In een input-blok: geen actie, alleen de sleutel en het type voor de state.
  const veld = blokkenNaarHtml([invoerBlok({ type: 'static_select', options: opts(9) })], T15);
  assert.doesNotMatch(veld, /data-actie|data-scherm|<details/);
});

test('blokken: een keuze in een input-blok krijgt geen label eromheen', () => {
  for (const el of [{ type: 'static_select', options: opts(3) }, { type: 'static_select', options: opts(6) }, { type: 'users_select' },
    { type: 'radio_buttons', options: opts(2) }, { type: 'checkboxes', options: opts(2) }, { type: 'multi_static_select', options: opts(2) },
    { type: 'number_input', min_value: '1' }]) {
    const html = blokkenNaarHtml([invoerBlok(el, { hint: plain('Een hint') })], T15);
    // Een <label> om knoppen heen geeft een tik op de titel door aan de eerste knop: die zou dan gekozen worden.
    assert.doesNotMatch(html, /<label|<fieldset/, el.type);
    assert.match(html, /^<div class="kg-veld"><span class="kg-label">Veld \*<\/span><div class="inv /, el.type);
    assert.match(html, /aria-label="Veld"/, el.type);
    assert.match(html, /<small class="kg-hint">Een hint<\/small><\/div>$/, el.type);
  }
  // Een tekstveld houdt zijn label (daar is het juist goed).
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'plain_text_input' })], T15), /<label class="kg-label"><span>Veld \*<\/span><input class="kg-invoer" type="text" name="b\.a" data-type="plain_text_input"/);
});

test('blokken: number_input wordt plus en min', () => {
  const html = blokkenNaarHtml([invoerBlok({ type: 'number_input', is_decimal_allowed: false, min_value: '1', max_value: '7', initial_value: '3' })], T15);
  assert.match(html, /<div class="inv inv-getal"[^>]*data-naam="b\.a" data-soort="getal" data-min="1" data-max="7" data-type="number_input">/);
  assert.match(html, /<output class="inv-cijfer" aria-live="polite">3<\/output>/);
  // Zonder beginwaarde: de ondergrens; zonder ondergrens: 0; een beginwaarde buiten de grenzen gaat erbinnen.
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'number_input', min_value: '2' })], T15), /data-min="2"[^>]*>[\s\S]*>2<\/output>/);
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'number_input' })], T15), /data-min="0"(?![^>]*data-max)[^>]*>[\s\S]*>0<\/output>/);
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'number_input', min_value: '1', max_value: '5', initial_value: '9' })], T15), />5<\/output>/);
  // Met decimalen kan plus en min niet alles: dan blijft het een getalveld (geen keuzelijst).
  assert.match(blokkenNaarHtml([invoerBlok({ type: 'number_input', is_decimal_allowed: true })], T15), /<input class="kg-invoer" type="number" inputmode="decimal"[^>]*name="b\.a"/);
});

test('blokken: state van knoppen en raster is de Slack-vorm', () => {
  const { stateUit, keuzeUit } = require('../app/blokken.js');
  assert.deepEqual(stateUit([
    { naam: 'doelwit.keuze', type: 'static_select', waarden: ['UB'] },
    { naam: 'wapen.keuze', type: 'static_select', waarden: [] },
    { naam: 'eer.keuze', type: 'multi_static_select', waarden: ['UB', 'UC'] },
    { naam: 'vink.v', type: 'checkboxes', waarden: [] },
    { naam: 'kleur.r', type: 'radio_buttons', waarden: ['r1'] },
    { naam: 'wie.u', type: 'users_select', waarden: ['UD'] },
    { naam: 'niemand.u', type: 'users_select', waarden: [] },
    { naam: 'inzet.aantal', type: 'number_input', waarde: '3' },
    { naam: 'reden.leeg', type: 'plain_text_input', waarde: '' },
    { naam: 'reden.tekst', type: 'plain_text_input', waarde: 'Omdat' },
  ]), {
    doelwit: { keuze: { type: 'static_select', selected_option: { value: 'UB' } } },
    wapen: { keuze: { type: 'static_select', selected_option: null } },
    eer: { keuze: { type: 'multi_static_select', selected_options: [{ value: 'UB' }, { value: 'UC' }] } },
    vink: { v: { type: 'checkboxes', selected_options: [] } },
    kleur: { r: { type: 'radio_buttons', selected_option: { value: 'r1' } } },
    wie: { u: { type: 'users_select', selected_user: 'UD' } },
    niemand: { u: { type: 'users_select', selected_user: null } },
    inzet: { aantal: { type: 'number_input', value: '3' } },
    reden: { leeg: { type: 'plain_text_input', value: null }, tekst: { type: 'plain_text_input', value: 'Omdat' } },
  });
  assert.deepEqual(stateUit([{ naam: 'i.a', type: 'number_input', waarde: 7 }]), { i: { a: { type: 'number_input', value: '7' } } });
  assert.deepEqual(stateUit([{ naam: 'zonderpunt', type: 'static_select', waarden: ['x'] }]), {});
  // Voor een keuze in een actions-blok: alleen de keuze, die app.js bij de actie voegt.
  assert.deepEqual(keuzeUit('overflow', ['o2']), { selected_option: { value: 'o2' } });
  assert.deepEqual(keuzeUit('users_select', ['UA']), { selected_user: 'UA' });
  assert.deepEqual(keuzeUit('checkboxes', ['a', 'b']), { selected_options: [{ value: 'a' }, { value: 'b' }] });
});

// Wat verzamelState (app.js) uit de DOM leest, hier uit de HTML: elke doos met data-type zonder data-actie (de rijen of
// gezichten die aan staan, of het getal in <output>) en elk tekstveld met name.
function leesVelden(html) {
  const uit = [];
  for (const m of html.matchAll(/<div\b([^>]*\sdata-type="([^"]+)"[^>]*)>/g)) {
    if (/\sdata-actie=/.test(m[1])) continue;
    let diep = 1;
    let i = m.index + m[0].length;
    const re = /<\/?div\b[^>]*>/g;
    re.lastIndex = i;
    for (let t; diep && (t = re.exec(html));) { diep += t[0][1] === '/' ? -1 : 1; i = t.index; }
    const binnen = html.slice(m.index + m[0].length, i);
    const naam = /\sdata-naam="([^"]*)"/.exec(m[1])[1];
    if (/data-soort="getal"/.test(m[1])) uit.push({ naam, type: m[2], waarde: /<output[^>]*>([^<]*)<\/output>/.exec(binnen)[1] });
    else uit.push({ naam, type: m[2], waarden: gekozen(binnen) });
  }
  for (const m of html.matchAll(/<(?:input|textarea)\b[^>]*\sname="([^"]*)" data-type="([^"]+)"[^>]*?(?:value="([^"]*)")?>([^<]*)/g)) {
    uit.push({ naam: m[1], type: m[2], waarde: ontsnap(m[3] ?? m[4] ?? '') });
  }
  return uit;
}

test('blokken: de ronde van blokken via HTML naar state geeft wat Slack stuurt', () => {
  const { stateUit } = require('../app/blokken.js');
  const leden = ['UB', 'UC', 'UD', 'UE', 'UF'].map((id) => ({ text: plain(`Lid ${id}`), value: id }));
  const wapens = opts(6);
  // Zoals het duel (index.js bouwDuelModal) en het offer (number_input), met een extra users_select en reden.
  const blokken = [
    invoerBlok({ type: 'static_select', action_id: 'keuze', options: leden, initial_option: leden[2] }, { block_id: 'doelwit' }),
    invoerBlok({ type: 'static_select', action_id: 'keuze', options: wapens, initial_option: wapens[0] }, { block_id: 'wapen' }),
    invoerBlok({ type: 'number_input', action_id: 'aantal', is_decimal_allowed: false, min_value: '1', max_value: '4', initial_value: '2' }, { block_id: 'inzet' }),
    invoerBlok({ type: 'users_select', action_id: 'wie', initial_user: 'UA' }, { block_id: 'getuige' }),
    invoerBlok({ type: 'multi_static_select', action_id: 'keuze', options: leden, initial_options: [leden[0], leden[4]] }, { block_id: 'eer' }),
    invoerBlok({ type: 'plain_text_input', action_id: 'tekst', initial_value: 'Voor de <kroket>' }, { block_id: 'reden' }),
  ];
  assert.deepEqual(stateUit(leesVelden(blokkenNaarHtml(blokken, T15))), {
    doelwit: { keuze: { type: 'static_select', selected_option: { value: 'UD' } } },
    wapen: { keuze: { type: 'static_select', selected_option: { value: 'o0' } } },
    inzet: { aantal: { type: 'number_input', value: '2' } },
    getuige: { wie: { type: 'users_select', selected_user: 'UA' } },
    eer: { keuze: { type: 'multi_static_select', selected_options: [{ value: 'UB' }, { value: 'UF' }] } },
    reden: { tekst: { type: 'plain_text_input', value: 'Voor de <kroket>' } },
  });
});

test('blokken: de kop van een uitklap toont wat er gekozen is, en anders de plaatshouder (zoals de keuzelijst in Slack)', () => {
  const { uitklapKop } = require('../app/blokken.js');
  // De pure regel die ook app.js na een tik gebruikt (lib/appkeuze.test.js).
  assert.equal(uitklapKop(['Optie 2'], 'Kies'), 'Optie 2');
  assert.equal(uitklapKop(['Alfa', 'Echo'], 'Kies'), 'Alfa, Echo');
  assert.equal(uitklapKop([], 'Kies'), 'Kies');
  assert.equal(uitklapKop(['', null], 'Kies'), 'Kies');
  assert.equal(uitklapKop([], ''), '\u2026');
  assert.equal(uitklapKop(undefined, undefined), '\u2026');
  // Bij de eerste tekening: de beginkeuze, en de plaatshouder als haak voor app.js (die zet hem terug als er niets meer
  // gekozen is). Alles door esc().
  const kop = (el) => {
    const m = /<summary class="kg-uitklap-kop"( data-plaatshouder="[^"]*")?>([^<]*)<\/summary>/.exec(blokkenNaarHtml([actieBlok(el)], T15));
    return [m[1] || null, m[2]];
  };
  const o = opts(6);
  assert.deepEqual(kop({ type: 'static_select', placeholder: plain('Kies <x>'), options: o }), [' data-plaatshouder="Kies &lt;x&gt;"', 'Kies &lt;x&gt;']);
  assert.deepEqual(kop({ type: 'static_select', placeholder: plain('Kies'), options: o, initial_option: o[3] }), [' data-plaatshouder="Kies"', 'Optie 3']);
  assert.deepEqual(kop({ type: 'static_select', placeholder: plain('Kies'), options: opts(3), initial_option: o[1] }), [' data-plaatshouder="Kies"', 'Optie 1']);
  assert.deepEqual(kop({ type: 'multi_static_select', placeholder: plain('Kies'), options: o, initial_options: [o[0], o[4]] }), [' data-plaatshouder="Kies"', 'Optie 0, Optie 4']);
  assert.deepEqual(kop({ type: 'multi_static_select', placeholder: plain('Kies'), options: o }), [' data-plaatshouder="Kies"', 'Kies']);
  assert.deepEqual(kop({ type: 'users_select', placeholder: plain('Wie'), initial_user: 'UB' }), [' data-plaatshouder="Wie"', '&lt;b&gt;Bravo&lt;/b&gt;']);
  assert.deepEqual(kop({ type: 'users_select', placeholder: plain('Wie'), initial_user: 'UZ' }), [' data-plaatshouder="Wie"', 'Wie']);
  assert.deepEqual(kop({ type: 'static_select', options: o }), [' data-plaatshouder=""', '\u2026']);
  // Overflow blijft ⋯ (ook in Slack): geen plaatshouder, dus app.js laat hem staan.
  assert.match(blokkenNaarHtml([actieBlok({ type: 'overflow', options: o })], T15), /<summary class="kg-uitklap-kop kg-uitklap-meer" aria-label="Meer">&#8943;<\/summary>/);
});

// Eindreview M7: de repo is openbaar, dus een fixture noemt alleen seednamen (scripts/rooktest/seed-state), geen echte namen.
test('fixture: de namen in ctx zijn seednamen of opmaak om te ontsnappen', () => {
  const SEED = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
  for (const [id, naam] of Object.entries(ctx.namen)) assert.ok(SEED.includes(naam) || /[<>"&]/.test(naam), `${id} heeft geen seednaam`);
});
