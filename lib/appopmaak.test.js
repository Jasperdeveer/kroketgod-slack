// Tests voor app/opmaak.js: mrkdwn van leden en de bot als veilige HTML-tekst (Review Focus 4, de weergave), en de
// tekst die de app verstuurt (ontsnappen zoals Slack, gekozen mentions als <@ID>). Puur: geen DOM, zoals blokken.js.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Opmaak = require('../app/opmaak.js');

const { opmaak, naarSlack, vanSlack, beeldUrl, emojiHtml } = Opmaak;
const KAART = require('../app/emoji-namen.json');

// Alle tags in een HTML-tekst (zonder attributen).
const tags = (html) => [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1].toLowerCase());

test('Review Focus 4: kwaadaardige tekst van leden', () => {
  assert.ok(!opmaak('<script>x</script>').includes('<script'));
  assert.ok(!opmaak('<javascript:alert(1)|klik>').includes('href="javascript'));
  assert.equal(opmaak('<@U1|Nep>', { namen: { U1: 'Bami' } }).includes('@Bami'), true);
  assert.equal(opmaak('&amp;').includes('&amp;amp;'), false);
  // De brief noemt 👍🏽, maar dat is skin-tone-4: Slack (en app/emoji-namen.json uit Taak 3) telt 2 = 🏻 … 6 = 🏿.
  assert.equal(KAART['+1::skin-tone-3'], '👍🏼');
  assert.ok(opmaak(':+1::skin-tone-3:').includes('👍🏼'));
  assert.ok(opmaak(':wave::skin-tone-6:').includes(KAART['wave::skin-tone-6']));
});

test('<script>, <img onerror> en andere tags worden tekst', () => {
  for (const aanval of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<svg onload=alert(1)>',
    '"><img src=x onerror=1>', '<a href="javascript:alert(1)">x</a>', '&lt;script&gt;alert(1)&lt;/script&gt;']) {
    const html = opmaak(aanval);
    assert.deepEqual(tags(html), [], aanval);
    assert.doesNotMatch(html, /<[^>]*\son\w+=/i, aanval);
  }
  assert.equal(opmaak('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
  assert.equal(opmaak('&lt;img onerror=1&gt;'), '&lt;img onerror=1&gt;');
});

test('links: alleen http(s) en mailto, met rel noopener noreferrer en target _blank', () => {
  assert.equal(opmaak('<https://a.nl/?x=1&amp;y=2|hier>'),
    '<a href="https://a.nl/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">hier</a>');
  assert.equal(opmaak('<mailto:kroket@god.nl|schrijf>'),
    '<a href="mailto:kroket@god.nl" target="_blank" rel="noopener noreferrer">schrijf</a>');
  assert.match(opmaak('<https://a.nl>'), />https:\/\/a\.nl<\/a>$/);
  for (const boos of ['<javascript:alert(1)|klik>', '<JavaScript:alert(1)>', '<data:text/html,<b>x|d>', '<vbscript:x|v>',
    '<file:///etc/passwd|f>', '< javascript:alert(1)|spatie>', '<java\tscript:alert(1)|tab>']) {
    const html = opmaak(boos);
    assert.doesNotMatch(html, /<a |href=/i, boos);
  }
  assert.equal(opmaak('<javascript:alert(1)|klik>'), 'klik');
  // Een label met een aanhalingsteken of tag breekt niet uit.
  const html = opmaak('<https://a.nl/"onmouseover="x|"><script>>');
  assert.deepEqual(tags(html), ['a', 'a']);
  assert.match(html, /href="https:\/\/a\.nl\/&quot;onmouseover=&quot;x"/);
});

test('kale link wordt een a met rel noopener', () => {
  const html = opmaak('zie https://kroket.nl/x_y_z?a=1&amp;b=2. en verder');
  assert.equal(html, 'zie <a href="https://kroket.nl/x_y_z?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">'
    + 'https://kroket.nl/x_y_z?a=1&amp;b=2</a>. en verder');
  assert.match(opmaak('(http://a.nl/pad)'), /^\(<a href="http:\/\/a\.nl\/pad"[^>]*>http:\/\/a\.nl\/pad<\/a>\)$/);
  assert.match(opmaak('*https://a.nl*'), /^<strong><a href="https:\/\/a\.nl"/);
  // Geen link uit een kale javascript: of een link die een tag binnensmokkelt.
  assert.doesNotMatch(opmaak('javascript:alert(1)'), /<a /);
  assert.equal((opmaak('https://a.nl/&lt;script&gt;').match(/<a /g) || []).length, 1);
  assert.doesNotMatch(opmaak('https://a.nl/&lt;script&gt;'), /<script/);
});

test('code wordt niet verder opgemaakt', () => {
  assert.equal(opmaak('`*geen vet* :fire: <@U1> https://a.nl`', { namen: { U1: 'Bami' } }),
    '<code>*geen vet* :fire: &lt;@U1&gt; https://a.nl</code>');
  assert.equal(opmaak('```\n_a_ <b> &amp;\n```'), '<pre class="kg-code"><code>_a_ &lt;b&gt; &amp;\n</code></pre>');
  assert.equal(opmaak('*vet* en _cursief_ en ~weg~'), '<strong>vet</strong> en <em>cursief</em> en <del>weg</del>');
  assert.equal(opmaak('&gt; citaat\nregel'), '<blockquote class="kg-citaat">citaat</blockquote>regel');
});

test('onbekende :emoji: blijft tekst', () => {
  assert.equal(opmaak(':bestaatniet: en 12:30:45'), ':bestaatniet: en 12:30:45');
  assert.equal(opmaak(':fire:'), '🔥');
  assert.equal(opmaak(':thumbsup: :+1:'), '👍 👍');
  // Een onbekende huidskleur valt terug op het gewone teken; een onbekende basis blijft tekst.
  assert.equal(opmaak(':fire::skin-tone-3:'), '🔥');
  assert.equal(opmaak(':bestaatniet::skin-tone-3:'), ':bestaatniet::skin-tone-3:');
  // Een prototype-sleutel is geen emoji en geen naam.
  assert.equal(opmaak(':constructor: <@constructor>'), ':constructor: <span class="kg-noemer">@constructor</span>');
});

test('emoji uit de kluis: een plaatje, de interne URL herschreven, en alleen veilige URLs', () => {
  const emoji = {
    kroketje: 'http://127.0.0.1:3002/app/emoji/kroketje',
    vet: '/app/emoji/vet',
    slack: 'https://emoji.slack-edge.com/T1/slack/abc.png',
    boos: 'javascript:alert(1)',
    uit: 'http://evil.example/app/emoji/uit',
    pad: '/app/emoji/../api/postvak',
  };
  const html = opmaak(':kroketje: :vet: :slack: :boos: :uit: :pad:', { emoji });
  assert.equal(html, '<img class="kg-emoji" src="/app/emoji/kroketje" alt=":kroketje:"> '
    + '<img class="kg-emoji" src="/app/emoji/vet" alt=":vet:"> '
    + '<img class="kg-emoji" src="https://emoji.slack-edge.com/T1/slack/abc.png" alt=":slack:"> :boos: :uit: :pad:');
  assert.equal(emojiHtml('fire'), '🔥');
  assert.equal(emojiHtml('kroketje', { emoji }), '<img class="kg-emoji" src="/app/emoji/kroketje" alt=":kroketje:">');
  assert.equal(emojiHtml('niets'), null);
});

test('beeldUrl: https, /app/emoji/<naam> en de interne emoji-URL; verder niets', () => {
  assert.equal(beeldUrl('https://beeld.nl/a.png'), 'https://beeld.nl/a.png');
  assert.equal(beeldUrl('http://127.0.0.1:3002/app/emoji/kroket_god'), '/app/emoji/kroket_god');
  assert.equal(beeldUrl('/app/emoji/+1'), '/app/emoji/+1');
  for (const u of ['javascript:alert(1)', 'data:image/svg+xml,<svg onload=1>', 'http://beeld.nl/a.png', '//evil.nl/a.png',
    '/app/api/postvak', '/app/emoji/../api/ik', 'http://127.0.0.1:3002/app/api/bestand/F1', ' https://a.nl/x.png',
    'http://127.0.0.1:3002/app/emoji/x?k=1', null, undefined, 5, {}]) {
    assert.equal(beeldUrl(u), null, String(u));
  }
});

test('mentions: de naam komt uit de ledenlijst, nooit uit |naam', () => {
  const namen = { U1: 'Bami', U2: '<b>x</b>' };
  assert.equal(opmaak('<@U1|Opperkroket>', { namen }), '<span class="kg-noemer">@Bami</span>');
  assert.equal(opmaak('<@U9|Opperkroket>', { namen }), '<span class="kg-noemer">@U9</span>');
  assert.equal(opmaak('<@U2>', { namen }), '<span class="kg-noemer">@&lt;b&gt;x&lt;/b&gt;</span>');
  assert.equal(opmaak('<@U1>', { namen, ik: 'U1' }), '<span class="kg-noemer kg-noemer--ik">@Bami</span>');
  for (const n of ['<!channel>', '<!here>', '<!everyone>', '<!here|@here>', '<!channel|Iedereen hier>']) {
    assert.equal(opmaak(n), '<span class="kg-noemer">@iedereen</span>', n);
  }
  assert.equal(opmaak('<#C123|algemeen>'), '#algemeen');
  assert.equal(opmaak('<!date^1392734382^{date}|18 februari>'), '18 februari');
});

test('4.001 tekens worden helemaal getoond, ontsnapt', () => {
  const lang = '<'.repeat(4001);
  const html = opmaak(lang);
  assert.equal(html, '&lt;'.repeat(4001));
  assert.equal(opmaak('a'.repeat(4001)).length, 4001);
});

test('naarSlack: &, < en > ontsnapt zoals Slack; alleen een gekozen mention wordt <@ID>', () => {
  assert.equal(naarSlack('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
  // Wat een lid zelf als mention of kanaalroep typt, blijft letterlijk tekst.
  assert.equal(naarSlack('<@U123> <!channel> <!here> <https://evil.nl|klik>'),
    '&lt;@U123&gt; &lt;!channel&gt; &lt;!here&gt; &lt;https://evil.nl|klik&gt;');
  assert.equal(naarSlack('&amp;'), '&amp;amp;');
  const mentions = [{ naam: 'Bami', id: 'U1' }, { naam: 'Bami Schijf', id: 'U2' }, { naam: 'R&D', id: 'U3' }];
  assert.equal(naarSlack('hoi @Bami Schijf en @Bami, en @R&D <x>', mentions), 'hoi <@U2> en <@U1>, en <@U3> &lt;x&gt;');
  // Een getypte @Naam zonder keuze blijft tekst; een id buiten het patroon telt niet.
  assert.equal(naarSlack('@Frikandel', [{ naam: 'Frikandel', id: 'U1|nep>' }]), '@Frikandel');
  assert.equal(naarSlack('@Frikandel'), '@Frikandel');
  // Weer terug: opmaak toont een getypte <@U123> letterlijk, de gekozen mention als naam.
  const namen = { U1: 'Bami', U123: 'Nep' };
  assert.equal(opmaak(naarSlack('<@U123> @Bami', [{ naam: 'Bami', id: 'U1' }]), { namen }),
    '&lt;@U123&gt; <span class="kg-noemer">@Bami</span>');
});

test('vanSlack: een eigen bericht terug naar invoer, met zijn mentions', () => {
  const namen = { U1: 'Bami', UBOT: 'Kroket God' };
  assert.deepEqual(vanSlack('<@U1> &lt;b&gt; &amp;amp; <https://a.nl|klik> <https://b.nl> <@UBOT> <@U9>', namen), {
    tekst: '@Bami <b> &amp; https://a.nl https://b.nl @Kroket God @U9',
    mentions: [{ naam: 'Bami', id: 'U1' }, { naam: 'Kroket God', id: 'UBOT' }, { naam: 'U9', id: 'U9' }],
  });
  // Heen en terug verandert niets.
  const { tekst, mentions } = vanSlack('<@U1> zegt: a &lt; b', namen);
  assert.equal(naarSlack(tekst, mentions), '<@U1> zegt: a &lt; b');
});

test('wisselReactie: voorlopig aan en uit, zonder de oude lijst te raken', () => {
  const { wisselReactie } = Opmaak;
  const oud = [{ name: '+1', count: 1, users: ['U1'] }, { name: 'joy', count: 2, users: ['U1', 'U2'] }];
  const kopie = JSON.stringify(oud);
  // Een nieuwe reactie komt erbij; thumbsup is hetzelfde teken als +1 en gaat dus onder de bestaande naam.
  assert.deepEqual(wisselReactie(oud, 'fire', true, 'U2'), {
    reacties: [...oud, { name: 'fire', count: 1, users: ['U2'] }], naam: 'fire',
  });
  assert.deepEqual(wisselReactie(oud, 'thumbsup', true, 'U2').reacties[0], { name: '+1', count: 2, users: ['U1', 'U2'] });
  assert.equal(wisselReactie(oud, 'thumbsup', true, 'U2').naam, '+1');
  // Twee keer aan telt één keer; uit haalt een lege reactie weg; uit zonder eigen stem verandert niets.
  assert.deepEqual(wisselReactie(oud, '+1', true, 'U1').reacties, oud);
  assert.deepEqual(wisselReactie(oud, '+1', false, 'U1').reacties, [oud[1]]);
  assert.deepEqual(wisselReactie(oud, 'joy', false, 'U9').reacties, oud);
  assert.deepEqual(wisselReactie(undefined, 'joy', true, 'U1').reacties, [{ name: 'joy', count: 1, users: ['U1'] }]);
  assert.equal(JSON.stringify(oud), kopie);
});

test('reactieUitkomst en terugNaar: een reactie die niet aankwam, gaat terug', () => {
  const { reactieUitkomst, terugNaar } = Opmaak;
  const antwoord = (status, fout) => ({ ok: status === 200, status, data: fout ? { fout } : {} });
  assert.equal(reactieUitkomst(antwoord(200)), 'goed');
  assert.equal(reactieUitkomst({ ok: true, status: 200, data: { ok: true, al: true } }), 'goed');
  // Twee toestellen tegelijk: geen fout, ook niet als hij als foutcode terugkomt.
  assert.equal(reactieUitkomst(antwoord(400, 'already_reacted')), 'goed');
  assert.equal(reactieUitkomst(antwoord(400, 'no_reaction')), 'goed');
  assert.equal(reactieUitkomst(antwoord(409, 'geen_slack')), 'koppel');
  assert.equal(reactieUitkomst(antwoord(409, 'opnieuw_koppelen')), 'koppel');
  assert.equal(reactieUitkomst(antwoord(401, 'niet_ingelogd')), 'stil');
  for (const [status, fout] of [[0, 'geen_verbinding'], [502, 'slack'], [429, 'te_vaak'], [409, 'iets_anders'], [500]]) {
    assert.equal(reactieUitkomst(antwoord(status, fout)), 'fout', `${status} ${fout}`);
  }
  assert.equal(reactieUitkomst(undefined), 'fout');
  // Terug naar oud alleen als het bericht nog de voorlopige versie is; nieuws van de server blijft staan.
  const oud = { ts: '1' };
  const voorlopig = { ts: '1', reactions: [] };
  const nieuws = { ts: '1', reactions: [] };
  assert.equal(terugNaar(voorlopig, voorlopig, oud), oud);
  assert.equal(terugNaar(nieuws, voorlopig, oud), nieuws);
  assert.equal(terugNaar(null, voorlopig, oud), null);
});

// ── De tekstlaag (ctx.sier): bot-tekst als app-tekst (docs/superpowers/plans/2026-12-13-tempel-als-app.md, Taak 2) ──
const sier = { sier: true };
const BALK = '`▓▓▓▓▓▓▓▓░░░░` *19/30* roem';
const KOP = '*UW BEURT*\n_Vandaag_';
const TAAK = '> `░░░░░` *0/3* Drijf de Grote Verkilling terug — *+1* _(herkansing)_';
const TUSSEN = '_Vandaag_\n> `░` *0/1* Eer een medelid — *+1*';

test('sier: balk wordt progress', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  const html = o(BALK, sier);
  assert.match(html, /<progress class="kg-balk" value="8" max="12">8\/12<\/progress>/);
  assert.doesNotMatch(html, /<code>/);
  assert.equal(o(BALK, {}), '<code>▓▓▓▓▓▓▓▓░░░░</code> <strong>19/30</strong> roem');
  assert.match(o('`▓a░` x', sier), /<code>▓a░<\/code>/);
});

test('sier: blokjes in een codeblok worden effen balkjes; de tekens en de uitlijning blijven', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  const code = '```\n1. Delta   ▓▓▓▓░░ 30\n2. Alfa <  ▓▒░░░░ 29\n```';
  assert.equal(o(code, sier),
    '<pre class="kg-code"><code>1. Delta   <span class="kg-blok kg-blok--vol">▓▓▓▓</span><span class="kg-blok">░░</span> 30\n'
    + '2. Alfa &lt;  <span class="kg-blok kg-blok--vol">▓</span><span class="kg-blok">▒░░░░</span> 29\n</code></pre>');
  // Zonder sier (een lid in Het Kanaal) blijft het codeblok precies wat het was.
  assert.equal(o(code, {}), '<pre class="kg-code"><code>1. Delta   ▓▓▓▓░░ 30\n2. Alfa &lt;  ▓▒░░░░ 29\n</code></pre>');
});

test('sier: een balk tussen haken in de tekst (hpBalk) wordt progress; zonder sier blijft hij tekst', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  const regel = '*20/324 teruggedrongen*  [▓▓░░░░░░░░]';
  assert.equal(o(regel, sier), '<strong>20/324 teruggedrongen</strong>  <progress class="kg-balk" value="2" max="10">2/10</progress>');
  assert.equal(o(regel, {}), '<strong>20/324 teruggedrongen</strong>  [▓▓░░░░░░░░]');
  assert.equal(o('[▓] en [x░]', sier), '[▓] en [x░]'); // te kort of geen balk: tekst
});

test('sier: hele regel in hoofdletters wordt een kopje', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  assert.ok(o(KOP, sier).startsWith('<span class="kg-kopje" role="heading" aria-level="3">Uw beurt</span>'), o(KOP, sier));
  assert.match(o('👑 *DE WEEKKAMPIOEN* 👑', sier), /<span class="kg-kopje" role="heading" aria-level="3">👑 De weekkampioen 👑<\/span>/);
  assert.match(o('🌍 *WEEK 4 — DE BELEGERING* 🌍', sier), /kg-kopje[^>]*>🌍 Week 4 — de belegering 🌍</);
  assert.doesNotMatch(o('*Gewoon vet*', sier), /kg-kopje/);
});

test('sier: een kopje met leestekens of een naam (eindlezing)', () => {
  const { opmaak: o, zinsletters } = require('../app/opmaak.js');
  assert.match(o('*"DE KROKET"*', sier), /kg-kopje[^>]*>&quot;De kroket&quot;</);
  assert.match(o('*&lt;GEHEIM&gt;*', sier), /kg-kopje[^>]*>&lt;Geheim&gt;</);
  assert.match(o('*LAATSTE OPROEP AAN BRAVO*', { sier: true, namen: { UB: 'Bravo' } }), /kg-kopje[^>]*>Laatste oproep aan Bravo</);
  assert.equal(zinsletters('&quot;IJZEREN WET&quot;'), '&quot;IJzeren wet&quot;');
  assert.equal(zinsletters('IJZEREN WET'), 'IJzeren wet');
  assert.equal(zinsletters('DE WEEK VAN DELTA EN ALFA', ['Alfa', 'Delta']), 'De week van Delta en Alfa');
  assert.equal(zinsletters('DE DELTAWERKEN', ['Delta']), 'De deltawerken'); // alleen hele woorden
});

test('sier: hoofdletters midden in een zin blijven vet', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  assert.equal(o('Dit is *NU* geldig', sier), 'Dit is <strong>NU</strong> geldig');
});

test('sier: taakrij', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  const html = o(TAAK, sier);
  assert.match(html, /class="kg-citaat kg-citaat--taken"/);
  assert.match(html, /<span class="kg-taak-naam">Drijf de Grote Verkilling terug<\/span>/);
  assert.match(html, /0\/3/);
  assert.match(html, /<em>\(herkansing\)<\/em>/);
  assert.match(html, /<progress class="kg-balk kg-balk--mini" value="0" max="3"><\/progress>/);
  assert.match(html, /<span class="kg-beloning">\+1<\/span>/);
  assert.doesNotMatch(o('> `░░` *1/2* Zonder beloning', sier), /kg-beloning/);
  assert.match(o('> `░░` *1/2* Zonder beloning', sier), /kg-taak-naam">Zonder beloning</);
  const boos = o('> `░░` *0/2* <script>x</script> — *+1*', sier);
  assert.doesNotMatch(boos, /<script/);
  assert.match(boos, /&lt;script&gt;/);
});

test('sier: afgevinkte taak en boete in dezelfde lijst', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  const html = o('> `▓▓▓▓▓` *3/3* Drie keer offeren — *+2*\n> ✅ ~Eer een medelid~ — *+1* geïnd\n> 🕯️ Boetedoening: zing — *+1*', sier);
  assert.match(html, /kg-citaat--taken/);
  assert.equal((html.match(/class="kg-taak[ "]/g) || []).length, 3);
  assert.match(html, /class="kg-taak kg-taak--klaar"/);
  assert.match(html, /<del>Eer een medelid<\/del>/);
  assert.doesNotMatch(html, /<br>/);
});

test('sier: tussenkopje', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  assert.ok(o(TUSSEN, sier).startsWith('<span class="kg-tussenkop">Vandaag</span>'), o(TUSSEN, sier));
  assert.match(o('_De Belegering: de dreiging staat aan de poort_\n> x', sier), /^<em>/);
  assert.match(o('_Vandaag_\ngeen citaat', sier), /^<em>Vandaag<\/em>/);
});

test('zonder sier verandert er niets', () => {
  const { opmaak: o } = require('../app/opmaak.js');
  assert.equal(o(KOP, {}), '<strong>UW BEURT</strong><br><em>Vandaag</em>');
  assert.equal(o('👑 *DE WEEKKAMPIOEN* 👑', {}), '👑 <strong>DE WEEKKAMPIOEN</strong> 👑');
  assert.equal(o('Dit is *NU* geldig', {}), 'Dit is <strong>NU</strong> geldig');
  assert.equal(o(TAAK, {}), '<blockquote class="kg-citaat"><code>░░░░░</code> <strong>0/3</strong> Drijf de Grote Verkilling terug — <strong>+1</strong> <em>(herkansing)</em></blockquote>');
  assert.equal(o(TUSSEN, {}), '<em>Vandaag</em><blockquote class="kg-citaat"><code>░</code> <strong>0/1</strong> Eer een medelid — <strong>+1</strong></blockquote>');
  assert.equal(o('a\n> b\nc', {}), 'a<blockquote class="kg-citaat">b</blockquote>c');
});

test('zinsletters', () => {
  const { zinsletters } = require('../app/opmaak.js');
  assert.equal(zinsletters('UW OPDRACHTEN'), 'Uw opdrachten');
  assert.equal(zinsletters('IJZEREN WET'), 'IJzeren wet');
  assert.equal(zinsletters('Ranglijst'), 'Ranglijst');
  assert.equal(zinsletters('A'), 'A');
  assert.equal(zinsletters('🎰 CASINO'), '🎰 Casino');
});
