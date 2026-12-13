'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { blokkenNaarHtml, mrkdwnNaarHtml } = require('../app/blokken.js');

const ctx = { namen: { U1: 'Jasper', U2: '<b>x</b>' }, emoji: { kroket: 'https://x.nl/k.png', fout: 'javascript:alert(1)' }, schermId: 'home' };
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
  assert.equal(html.match(/<(?!\/?(div|h2|figure|figcaption|img|select|option|input|label|span)\b)/), null);
  assert.match(html, /&lt;script&gt;/);
});

test('mrkdwn: vet, cursief, doorgestreept, code, link, mention', () => {
  assert.equal(mrkdwnNaarHtml('*vet* en _cursief_ en ~weg~', ctx), '<strong>vet</strong> en <em>cursief</em> en <del>weg</del>');
  assert.equal(mrkdwnNaarHtml('`*geen vet*`', ctx), '<code>*geen vet*</code>');
  assert.match(mrkdwnNaarHtml('```a\n<b>\n```', ctx), /<pre class="kg-code"><code>a\n&lt;b&gt;\n<\/code><\/pre>/);
  // Taak 11: de opmaak is gedeeld met Het Kanaal (app/opmaak.js); een link krijgt ook noreferrer.
  assert.equal(mrkdwnNaarHtml('<https://a.nl/?x=1&amp;y=2|hier>', ctx), '<a href="https://a.nl/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">hier</a>');
  assert.match(mrkdwnNaarHtml('hoi <@U1>', ctx), />@Jasper</);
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
  assert.match(html, /name="b2\.k"/);
  assert.match(html, /<option value="twee" selected>/);
  assert.match(html, /type="radio" name="b3\.r" value="een"/);
  assert.match(html, /<option value="U1">Jasper<\/option>/);
  assert.match(html, /type="number"[^>]*name="b5\.n"/);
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

test('radio en checkboxes in een input-blok krijgen geen label om de hele groep', () => {
  const opties = [{ text: plain('Een'), value: 'een' }, { text: plain('Twee'), value: 'twee' }];
  for (const type of ['radio_buttons', 'checkboxes']) {
    const html = blokkenNaarHtml([{ type: 'input', block_id: 'b', label: plain('Titel'), element: { type, action_id: 'r', options: opties } }], ctx);
    assert.match(html, /<legend[^>]*>Titel/);
    assert.doesNotMatch(html, /<label class="kg-label"/);
    assert.equal((html.match(/<label/g) || []).length, 2); // alleen de optielabels
  }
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
