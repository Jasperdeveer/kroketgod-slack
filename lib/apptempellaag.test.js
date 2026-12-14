// Tests voor app/tempellaag.js: de bloklaag die de blokken van de bot als eigen app-onderdelen tekent (profielkaart,
// groepkaarten, tegels, lijsten, menu's, ranglijst), met de algemene weergave van app/blokken.js als vangnet (spec §3).
// Elke fixture gaat ook door de pariteitstest: geen knop, keuze of woord mag verdwijnen (spec §6).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../app/tempellaag.js');
const B = require('../app/blokken.js');
const { vergelijk } = require('./apppariteit.js');

const plain = (text) => ({ type: 'plain_text', text, emoji: true });
const mrk = (text) => ({ type: 'mrkdwn', text });
const knop = (text, action_id, extra = {}) => ({ type: 'button', text: plain(text), action_id, ...extra });
const ctx = { namen: { UA: 'Alfa', UB: 'Bravo' }, schermId: 'home' };
const home = { ...ctx, home: true };
const tel = (html, re) => (html.match(re) || []).length;
const ontEnt = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const menus = (html) => [...html.matchAll(/data-menu="([^"]+)"/g)].map(([, m]) => ontEnt(m));

const KOP = [
  { type: 'header', text: plain('⚜️ Alfa'), block_id: 'top_kop_0' },
  { type: 'section', text: mrk('🥩 Paneerknecht · *0* kroketpunten · 19 roem · #1 van 6'), block_id: 'top_wie_1' },
  { type: 'context', elements: [mrk('`▓▓▓▓▓▓▓▓░░░░` *19/30* roem — nog 11 tot Frituurridder')], block_id: 'top_voortgang_2' },
];
const LEDEN = ['Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
const BEURT = [
  { type: 'divider', block_id: 'top_beurt_5' },
  { type: 'section', text: mrk('*UW BEURT*\n_Vandaag_\n> `░░░░░` *0/3* Drijf de Grote Verkilling terug — *+1* _(herkansing)_\n> `░░░░░` *0/1* Eer een medelid — *+1*'), block_id: 'top_beurt_6' },
  { type: 'context', elements: [mrk('🔱 *Raadpleeg de Kroket God* · _versie 6.0_ — Vandaag nog: horoscoop · biecht')], block_id: 'top_beurt_7' },
  { type: 'actions', block_id: 'top_beurt_8', elements: [
    knop('Raadpleeg', 'open_raadpleeg', { style: 'primary' }), knop('⚔️ Duelleren', 'open_duel'), knop('🥷 Beroven', 'open_roof'),
    knop('🎲 Offeren', 'open_offer'), knop('🎰 Casino', 'open_casino'), knop('🙏 Eer geven', 'open_eer'), knop('🔮 Visioen', 'open_visioen'),
    ...LEDEN.map((n) => knop(`🤝 ${n}`, 'opdracht_eer', { value: n })),
  ] },
];
const opt = (t, v) => ({ text: plain(t), value: v });
const MENUS = { type: 'actions', block_id: 'home_menus', elements: [
  { type: 'static_select', action_id: 'home_menu_spel', placeholder: plain('🎮 Spellen'), options: [opt('🎰 Casino', 'casino'), opt('🔨 Veiling', 'veiling')] },
  { type: 'static_select', action_id: 'home_menu_rijk', placeholder: plain('🌍 Het Rijk'), initial_option: opt('🏛️ Zegezaal', 'zegezaal'),
    options: [opt('🌍 Seizoen', 'seizoen')], option_groups: [{ label: plain('Gebouwen'), options: [opt('🏛️ Zegezaal', 'zegezaal'), opt('🖼️ Galerij', 'galerij')] }] },
] };
const VOET = [
  { type: 'actions', elements: [knop('🔄 Verversen', 'home_verversen')] },
  { type: 'context', elements: [mrk('Kroket God 6.0 · alle commando\'s via `/kroketgod help` · bijgewerkt 23:45')] },
];
const KLASSIEK = [...KOP, { type: 'divider', block_id: 'top_vandaag_3' },
  { type: 'section', text: mrk('*VANDAAG*\n_De Kroket God houdt zich vandaag nog stil._'), block_id: 'top_vandaag_4' }, ...BEURT, MENUS, ...VOET];

const naslag = (tekst, id) => ({ type: 'section', text: mrk(tekst), accessory: knop('Open', id) });
const RANGLIJST = { type: 'table', rows: [['#', 'Lid', 'Punten'], ['1', 'Alfa (u)', '0'], ['2', 'Bravo', '0'], ['3', 'Charlie', '0'],
  ['4', 'Delta', '0'], ['5', 'Echo', '0'], ['6', 'Foxtrot', '0']].map((r) => r.map((text) => ({ type: 'raw_text', text }))) };
const TWEE = [...KOP,
  { type: 'container', title: plain('VANDAAG'), is_collapsible: true, default_collapsed: false, child_blocks: [{ type: 'section', text: mrk('_De Kroket God houdt zich vandaag nog stil._') }] },
  { type: 'carousel', elements: [
    { type: 'card', title: plain('Raadpleeg'), body: mrk('Vandaag nog: horoscoop · biecht'), actions: [knop('Raadpleeg', 'open_raadpleeg', { style: 'primary' })] },
    { type: 'card', title: plain('⚔️ Duelleren'), body: mrk('Nog 1 duel vandaag'), actions: [knop('⚔️ Duelleren', 'open_duel')] },
    { type: 'card', title: plain('🎲 Het Vetbad'), body: mrk('Nog 3 offers'), actions: [knop('Breng een offer', 'open_offer')] },
  ] },
  { type: 'container', title: plain('Ranglijst'), is_collapsible: true, default_collapsed: true, child_blocks: [RANGLIJST, naslag('📜 Volledige ranglijst', 'naslag_ranglijst')] },
  { type: 'container', title: plain('Spellen'), is_collapsible: true, default_collapsed: true, child_blocks: [
    naslag('🎰 Casino', 'naslag_casino'), naslag('🔨 Veiling', 'naslag_veiling'), naslag('🎲 Bingokaart', 'naslag_bingokaart'),
    naslag('🥖 Kroket van de dag', 'naslag_kvdd'), naslag('🎭 Gasten', 'naslag_gasten'), naslag('🛒 Winkel', 'naslag_winkel')] },
  { type: 'container', title: plain('Recht & Raad'), is_collapsible: true, default_collapsed: true, child_blocks: [naslag('⚖️ Tribunaal', 'naslag_tribunaal')] },
  ...VOET];

const parFixtures = { KLASSIEK, TWEE };

test('profielkaart', () => {
  const html = T.tempelNaarHtml(KOP, home);
  assert.equal(tel(html, /class="tl-profiel kaart"/g), 1);
  for (const b of ['<b>0</b>', '<b>19</b>', '<b>#1</b>']) assert.ok(html.includes(b), b);
  assert.match(html, /<progress class="kg-balk" value="19" max="30">/);
  assert.match(html, /nog 11 tot Frituurridder/);
  assert.match(html, /19\/30/);
  assert.match(html, /class="tl-naam">Alfa</);
  assert.doesNotMatch(T.tempelNaarHtml(KOP, ctx), /tl-profiel/);
});

test('profielkaart valt netjes terug', () => {
  const html = T.tempelNaarHtml([KOP[0], { type: 'section', text: mrk('Verbannen'), block_id: 'top_wie_1' }], home);
  assert.equal(tel(html, /class="tl-profiel kaart"/g), 1);
  assert.match(html, /Verbannen/);
  assert.doesNotMatch(html, /tl-cijfer/);
  const zonderBalk = T.tempelNaarHtml([KOP[0], { type: 'context', elements: [mrk('Nog geen roem')], block_id: 'top_voortgang_1' }], home);
  assert.match(zonderBalk, /Nog geen roem/);
});

test('groepkaart', () => {
  const html = T.tempelNaarHtml(BEURT, home);
  assert.match(html, /<h3 class="tl-kop">Uw beurt<\/h3>/);
  assert.equal(tel(html, /class="kaart tl-kaart"/g), 1);
  assert.match(html, /class="tl-tegels"/);
  assert.doesNotMatch(html, /kg-scheiding/);
  assert.match(html, /kg-taak/);
});

test('tegels uit een carrousel', () => {
  const html = T.tempelNaarHtml([TWEE[4]], ctx);
  assert.match(html, /class="tl-tegel tl-tegel--hoofd"/);
  assert.match(html, /<span class="tl-tegel-icoon">⚔️<\/span>/);
  assert.match(html, /Nog 1 duel vandaag/);
  assert.equal(tel(html, /class="tl-tegel-knop"/g), 1);
  assert.match(html, /<span class="tl-tegel-knop">Breng een offer<\/span>/);
  assert.match(html, /data-actie="[^"]*open_duel/);
});

test('tegel houdt confirm', () => {
  const html = T.tempelNaarHtml([{ type: 'actions', elements: [knop('A', 'a'), knop('B', 'b'), knop('C', 'c'),
    knop('💀 Weg', 'weg', { style: 'danger', confirm: { text: plain('Zeker?') } })] }], ctx);
  assert.match(html, /<button type="button" class="tl-tegel tl-tegel--gevaar"[^>]*data-bevestig="Zeker\?"/);
});

test('lange naam blijft heel', () => {
  const lang = 'Broeder Bitterbalbewaarder van de Achterste Frituur';
  const html = T.tempelNaarHtml([{ type: 'actions', elements: [knop(`🤝 ${lang}`, 'x'), knop('B', 'b'), knop('C', 'c'), knop('D', 'd')] }], ctx);
  assert.match(html, new RegExp(`tl-tegel-naam">${lang}<`));
});

test('drie knoppen blijven knoppen', () => {
  const html = T.tempelNaarHtml([{ type: 'actions', elements: [knop('A', 'a'), knop('B', 'b'), knop('C', 'c')] }], ctx);
  assert.match(html, /kg-knop/);
  assert.doesNotMatch(html, /tl-tegel/);
});

test('duwrij en menuScherm (Home 2.0)', () => {
  const html = T.tempelNaarHtml(TWEE, home);
  assert.equal(tel(html, /data-menu="groep:spellen"/g), 1);
  assert.match(html, /<button type="button" class="tl-menurij" data-menu="groep:spellen"[^>]*><span class="tl-icoon">🎰<\/span>/);
  const s = T.menuScherm(TWEE, 'groep:spellen', ctx);
  assert.equal(s.titel, 'Spellen');
  assert.equal(tel(s.html, /class="tl-rij"/g), 6);
  assert.match(s.html, /aria-label="🎰 Casino — Open"/);
  assert.match(s.html, /data-actie="\{&quot;action_id&quot;:&quot;naslag_casino&quot;/);
  assert.equal(T.menuScherm(TWEE, 'groep:bestaat-niet', ctx), null);
  assert.match(T.menuScherm(TWEE, 'groep:recht & raad', ctx).titel, /Recht & Raad/);
  assert.equal(tel(html, /class="tl-menu kaart"/g), 1, 'de menurijen staan samen in één kaart');
});

test('duwrij en menuScherm (klassiek)', () => {
  const html = T.tempelNaarHtml(KLASSIEK, home);
  assert.deepEqual(menus(html), ['keuze:home_menus.home_menu_spel', 'keuze:home_menus.home_menu_rijk']);
  const s = T.menuScherm(KLASSIEK, 'keuze:home_menus.home_menu_rijk', ctx);
  assert.equal(s.titel, 'Het Rijk');
  assert.equal(tel(s.html, /data-keuze=/g), 3);
  assert.match(s.html, /class="kg-tussenkop">Gebouwen</);
  assert.equal(tel(s.html, /tl-rij--gekozen/g), 1);
  assert.match(s.html, /class="tl-rij tl-rij--gekozen"[^>]*data-keuze="\{&quot;selected_option&quot;:\{&quot;value&quot;:&quot;zegezaal&quot;\}\}"[^>]*aria-current="true"/);
  assert.equal(T.menuScherm(KLASSIEK, 'keuze:home_menus.weg', ctx), null);
});

test('voet: verversen en de kleine lettertjes', () => {
  const html = T.tempelNaarHtml(VOET, home);
  assert.match(html, /<footer class="tl-voet">/);
  assert.match(html, /home_verversen/);
  assert.match(html, /bijgewerkt 23:45/);
});

test('ranglijst', () => {
  const s = T.menuScherm(TWEE, 'groep:ranglijst', ctx);
  assert.match(s.html, /class="tl-ranglijst kaart"/);
  assert.equal(tel(s.html, /<li class="tl-ranglijst-rij/g), 6);
  assert.equal(tel(s.html, /tl-ranglijst-ik/g), 1);
  assert.match(s.html, /naslag_ranglijst/);
});

test('onbekend blok gaat door blokken.js', () => {
  const blokken = [{ type: 'input', block_id: 'b', label: plain('Naam'), element: { type: 'plain_text_input', action_id: 'n' } },
    { type: 'image', image_url: 'https://x.nl/a.png', alt_text: 'a' }];
  assert.equal(T.tempelNaarHtml(blokken, ctx), blokken.map((b) => B.blokHtml(b, { ...ctx, sier: true })).join(''));
});

test('pariteit op de fixtures', () => {
  for (const [naam, blocks] of Object.entries(parFixtures)) {
    const html = T.tempelNaarHtml(blocks, home);
    const extra = menus(html).map((m) => T.menuScherm(blocks, m, ctx).html);
    // De kale knoptekst "Open" van een naslag_<optie>-knop is geen zichtbaar woord: de hele rij is de knop (als in
    // scripts/rooktest/app-pariteit.js, WOORD_NIET_NODIG). Een label op een rij met eigen tekst telt niet meer als woord.
    const v = vergelijk(blocks, [html, ...extra], ctx);
    assert.deepEqual({ ...v, tekstOntbreekt: v.tekstOntbreekt.filter((t) => t !== '"open" (uit: Open)') }, { bedieningOntbreekt: [], tekstOntbreekt: [] }, naam);
  }
});

test('veiligheid: alles ontsnapt, geen inline stijl', () => {
  const s = '<script>x</script>';
  const blokken = [{ type: 'header', text: plain(`⚜️ ${s}`), block_id: 'top_kop_0' },
    { type: 'section', text: mrk(`${s} · *1* punt · 2 roem`), block_id: 'top_wie_1' },
    { type: 'actions', elements: [knop(s, 'a'), knop('B', 'b'), knop('C', 'c'), knop('D', 'd')] },
    { type: 'table', rows: [['#', 'Lid', 'Punten'], ['1', s, '0']] },
    { type: 'container', title: plain(s), is_collapsible: true, default_collapsed: true, child_blocks: [naslag(s, 'z')] }];
  const html = T.tempelNaarHtml(blokken, home) + menus(T.tempelNaarHtml(blokken, home)).map((m) => (T.menuScherm(blokken, m, ctx) || { html: '' }).html).join('');
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /\sstyle=/);
});

// ── Uit de eindlezing (docs/superpowers/plans/2026-12-13-tempel-als-app.md, eindreview) ──
test('een kapot blok laat de rest van het scherm staan, ook op de Home en in een menu', () => {
  const kapot = [
    { type: 'section', fields: 'x' },
    { type: 'context', elements: 'x' },
    { type: 'container', child_blocks: 'x', is_collapsible: true },
    { type: 'table', rows: 'x' },
    { type: 'table', rows: [[{ elements: 'x' }]] },
    { type: 'actions', elements: [{ type: 'static_select', action_id: 'a', options: [null] }] },
    { type: 'actions', elements: [{ type: 'static_select', action_id: 'a', option_groups: [null] }] },
    { type: 'section', block_id: 'top_x_1', text: { type: 'mrkdwn' } },
    { type: 'carousel', elements: [null] },
  ];
  for (const c of [ctx, home]) {
    const html = T.tempelNaarHtml([{ type: 'header', text: plain('Kop') }, ...kapot, { type: 'section', text: mrk('Daarna') }], c);
    assert.match(html, /Kop/);
    assert.match(html, /Daarna/);
  }
  const menu = [{ type: 'actions', block_id: 'm', elements: [
    { type: 'static_select', action_id: 'a', placeholder: plain('Spellen'), options: [null, opt('Casino', 'c')], option_groups: [null] }] }];
  assert.match(T.tempelNaarHtml(menu, home), /data-menu="keuze:m\.a"/);
  const s = T.menuScherm(menu, 'keuze:m.a', ctx);
  assert.equal(s.titel, 'Spellen');
  assert.match(s.html, /Casino/);
});

test('profielkaart met een bondgenoot: de cijfers blijven tegels, de bondgenoot staat eronder', () => {
  const wie = { ...KOP[1], text: mrk('🥩 Paneerknecht · *0* kroketpunten · 19 roem · #1 van 6\n🤝 Bondgenoot: *Bravo*') };
  const html = T.tempelNaarHtml([KOP[0], wie, KOP[2]], home);
  assert.equal(tel(html, /class="tl-cijfer"/g), 3);
  assert.match(html, /class="tl-rang"/);
  assert.match(html, /class="tl-profiel-extra">🤝 Bondgenoot: <strong>Bravo<\/strong>/);
  assert.deepEqual(vergelijk([KOP[0], wie, KOP[2]], html, ctx), { bedieningOntbreekt: [], tekstOntbreekt: [] });
});

test('een sectie met een link wordt geen rij (anders opent de link én vuurt de knop)', () => {
  const html = T.tempelNaarHtml([{ type: 'section', text: mrk('Bekijk <https://x.nl/a.gif|de GIF>'), accessory: knop('Stem', 'stem') }], ctx);
  assert.doesNotMatch(html, /tl-rij/);
  assert.match(html, /<a [^>]*href="https:\/\/x\.nl\/a\.gif"/);
  assert.match(html, /data-actie="[^"]*stem/);
});

test('lijstrij houdt confirm', () => {
  const html = T.tempelNaarHtml([{ type: 'section', text: mrk('💀 Verbrand de mand'), accessory: knop('Doe', 'weg', { confirm: { text: plain('Zeker?') } }) }], ctx);
  assert.match(html, /<button type="button" class="tl-rij"[^>]*data-bevestig="Zeker\?"/);
});

test('tegels met een plaatje, zoals de Home 2.0 in productie (homeBeelden)', () => {
  const kaart = (titel, id, beeld) => ({ type: 'card', title: plain(titel), body: mrk('Nog 1 vandaag'), actions: [knop(titel, id)],
    ...(beeld ? { hero_image: { type: 'image', image_url: beeld, alt_text: titel } } : {}) });
  const html = T.tempelNaarHtml([{ type: 'carousel', elements: [kaart('⚔️ Duelleren', 'open_duel', 'https://x.nl/duel.png'),
    kaart('🎲 Offeren', 'open_offer', 'javascript:alert(1)'), kaart('🎰 Casino', 'open_casino')] }], ctx);
  assert.equal(tel(html, /class="tl-tegel"/g), 3);
  assert.match(html, /<img class="tl-tegel-foto" src="https:\/\/x\.nl\/duel\.png" alt="" loading="lazy" decoding="async">/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<span class="tl-tegel-icoon">🎲<\/span>/); // een onbruikbaar plaatje: dan het pictogram
});

test('groepskop: een & van Slack wordt één keer ontsnapt, en namen houden hun hoofdletter', () => {
  const html = T.tempelNaarHtml([{ type: 'section', block_id: 'top_raad_1', text: mrk('*RECHT &amp; RAAD*\nDe Raad zetelt.') }], home);
  assert.match(html, /<h3 class="tl-kop">Recht &amp; raad<\/h3>/);
  const naam = T.tempelNaarHtml([{ type: 'section', block_id: 'top_oproep_1', text: mrk('*LAATSTE OPROEP AAN BRAVO*\nNog één dag.') }], home);
  assert.match(naam, /<h3 class="tl-kop">Laatste oproep aan Bravo<\/h3>/);
});

test('ranglijst: medaille als plaatje met een naam, en de eenheid voor schermlezers', () => {
  const s = T.menuScherm(TWEE, 'groep:ranglijst', ctx);
  assert.match(s.html, /<span class="tl-plek" role="img" aria-label="Plek 1">🥇<\/span>/);
  assert.match(s.html, /<span class="tl-plek">4<\/span>/);
  assert.match(s.html, /<span class="tl-waarde">0<span class="tl-vh"> Punten<\/span><\/span>/);
});
