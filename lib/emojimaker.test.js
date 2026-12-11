'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { maakEmoji, REGIE_DEADLINE_MS, TEKEN_DEADLINE_MS } = require('./emojimaker.js');
const { schoonTekening } = require('./tekening.js');
const { gifInfo, GENRES } = require('./memebeeld.js');
const { heeftFiguur } = require('./fluent.js');

// Een handgemaakte tekening die door de controle komt (zoals in lib/tekening.test.js), met de BEELD-regel ervoor.
const TEKENING = `BEELD: Een kroket zwaait onder een draaiende zon.
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<defs><linearGradient id="lucht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf4a"/><stop offset="1" stop-color="#ff7a1a"/></linearGradient></defs>
<rect width="480" height="480" fill="url(#lucht)"/>
<path d="M0,380 Q240,330 480,380 L480,480 L0,480 Z" fill="#7cc242" stroke="#2b0d03" stroke-width="8"/>
<g id="beweeg-draai-1"><circle cx="400" cy="90" r="45" fill="#fff36b" stroke="#2b0d03" stroke-width="8"/><path d="M400,30 L400,10 M460,90 L475,90 M340,90 L325,90" stroke="#2b0d03" stroke-width="8"/></g>
<g id="lijf"><rect x="150" y="150" width="180" height="230" rx="80" fill="#d98c35" stroke="#2b0d03" stroke-width="10"/>
<circle cx="205" cy="230" r="24" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/><circle cx="275" cy="230" r="24" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/>
<circle cx="210" cy="234" r="10" fill="#2b0d03"/><circle cx="270" cy="234" r="10" fill="#2b0d03"/>
<path d="M200,300 Q240,340 280,300" fill="#c0392b" stroke="#2b0d03" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>
<g id="beweeg-wiebel-2"><path d="M330,260 L400,200" stroke="#2b0d03" stroke-width="18" stroke-linecap="round"/><circle cx="405" cy="195" r="18" fill="#d98c35" stroke="#2b0d03" stroke-width="6"/></g>
<ellipse cx="240" cy="395" rx="110" ry="14" fill="#3e7a1f" opacity="0.6"/>
</svg>`;
// Schoon, maar eenkleurig: keurTekening keurt hem af.
const VLAK = `<svg viewBox="0 0 480 480"><rect width="480" height="480" fill="#ff0000"/>${
  Array.from({ length: 8 }, (_, i) => `<circle cx="${60 + i * 50}" cy="240" r="20" fill="#ff0000"/>`).join('')}</svg>`;

// De scène van de regisseur: een bouwscène met een eigen effect, grap en verhaal over de maker.
const REGIE = JSON.stringify({
  soort: 'scene', idee: 'De kroket als portier van de frituur', achtergrond: { soort: 'ruitjes', kleur1: '#1d3b8f', kleur2: '#0b5394' },
  letter: 'anton', tekstKleur: '#ffe600', randKleur: '#000000', effect: 'schud', figuren: [], kroket: { mee: true, gezicht: 'gemeen' },
  grap: { soort: 'stempel' }, grapTekst: 'AFGEKEURD', verhaal: 'Alfa stempelde de hele frituur af.',
});

const wacht = (ms) => new Promise((ja) => setTimeout(ja, ms));
const stil = { warn() {}, log() {} };

// Een nep-keten: de tekenaar herkent hij aan de SVG-vraag, al het andere is de regisseur. Telt hoeveel
// aanroepen er tegelijk lopen.
function nepModellen({ regie = () => REGIE, tekening = () => TEKENING } = {}) {
  const aanroepen = [];
  let lopend = 0, piek = 0;
  const keten = async (berichten, maxTokens, niveau, opties) => {
    const wie = /SVG-code/.test(berichten[0].content) ? 'tekening' : 'regie';
    aanroepen.push({ wie, systeem: berichten[0].content, vraag: berichten[1].content, maxTokens, niveau, opties });
    lopend++;
    piek = Math.max(piek, lopend);
    try { return await (wie === 'tekening' ? tekening : regie)(); } finally { lopend--; }
  };
  return Object.assign(keten, { aanroepen, piek: () => piek, van: (wie) => aanroepen.filter((a) => a.wie === wie) });
}

// Vast toeval: eerst de tekstplek (< 0.5 = boven), daarna steeds 0.3.
const toevalVan = (eerste) => { let n = 0; return () => (n++ === 0 ? eerste : 0.3); };
const snelGif = (getekend) => async (scene) => { getekend.push(scene); return Buffer.from('GIF89a'); };
const basis = (keten, opties = {}) => ({ zin: 'de frituur gaat dicht', maker: 'Alfa', draaiModellen: keten, toeval: toevalVan(0.9), recent: [],
  opties: { lees: { heeftFiguur }, log: stil, ...opties } });

test('regie en tekening beginnen tegelijk, de tekening met de afgesproken keten-opties', async () => {
  const keten = nepModellen({ regie: async () => { await wacht(40); return REGIE; }, tekening: async () => { await wacht(40); return TEKENING; } });
  const getekend = [];
  await maakEmoji(basis(keten, { tekenGif: snelGif(getekend) }));
  assert.equal(keten.piek(), 2, 'beide aanroepen liepen tegelijk');
  assert.equal(keten.van('regie').length, 1);
  const [t] = keten.van('tekening');
  assert.ok(t, 'er is een tekenaanroep');
  assert.equal(t.maxTokens, 3500);
  assert.equal(t.niveau, 'slim');
  assert.equal(t.opties.keurKarakter, false);
  assert.equal(t.opties.fallback, null);
  assert.equal(t.opties.deadlineMs, TEKEN_DEADLINE_MS);
  assert.equal(TEKEN_DEADLINE_MS, 25_000);
  assert.equal(REGIE_DEADLINE_MS, 20_000);
  assert.equal(t.opties.valideer(TEKENING), true);
  assert.equal(t.opties.valideer('geen tekening <svg><circle r="1"/>'), false, 'een afgekapte of lege SVG gaat naar het volgende model');
  assert.match(t.vraag, /ONVERTROUWDE_DATA[\s\S]*de frituur gaat dicht/);
});

test('een goede tekening: soort tekening, met effect, grap en verhaal van de regie, en een echte GIF', async () => {
  const keten = nepModellen();
  const uit = await maakEmoji(basis(keten));
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.genre, 'tekening');
  assert.equal(uit.scene.soort, 'tekening');
  assert.equal(uit.scene.tekening, schoonTekening(TEKENING));
  assert.equal(uit.scene.effect, 'schud');
  assert.equal(uit.scene.grap.soort, 'stempel');
  assert.equal(uit.scene.letter, 'anton');
  assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.', 'het verhaal van de regie blijft');
  assert.equal(uit.regie, 'model');
  assert.deepEqual(uit.tekening, { ok: true, reden: '' });
  assert.equal(uit.idee, 'Tekening: Een kroket zwaait onder een draaiende zon.', 'het idee zegt wat er getekend is');
  assert.ok(!Object.hasOwn(uit.scene, 'stijl') || uit.scene.stijl == null);
  const info = gifInfo(uit.buf);
  assert.ok(info && info.breedte === 128 && info.hoogte === 128 && info.lus === 0 && info.bytes < 125_000 && info.duurMs < 10_000, JSON.stringify(info));
  assert.ok(uit.ms >= 0);
});

test('de tekstplek: één keuze uit het toeval, dezelfde in de tekenvraag en in de scène', async () => {
  for (const [eerste, plek, regel] of [[0.1, 'boven', /bovenste 130 pixels/], [0.9, 'onder', /onderste 130 pixels/]]) {
    const keten = nepModellen();
    const uit = await maakEmoji({ ...basis(keten, { tekenGif: snelGif([]) }), toeval: toevalVan(eerste) });
    assert.equal(uit.tekstplek, plek);
    assert.equal(uit.scene.tekstplek, plek);
    assert.match(keten.van('tekening')[0].vraag, regel);
  }
});

test('elke mislukte tekening valt terug op de scène van de regie, met diens verhaal', async () => {
  const gevallen = {
    onbruikbaar: () => 'Sorry, ik teken vandaag niet.',
    afgekeurd: () => VLAK,
    gooit: async () => { throw Object.assign(new Error('rate limit'), { status: 429 }); },
    'te laat': () => new Promise(() => {}),
  };
  for (const [naam, tekening] of Object.entries(gevallen)) {
    const keten = nepModellen({ tekening });
    const getekend = [];
    const begin = Date.now();
    const uit = await maakEmoji(basis(keten, { tekenGif: snelGif(getekend), tekenDeadlineMs: 60 }));
    assert.equal(uit.soort, 'scene', naam);
    assert.equal(uit.genre, 'scene', naam);
    assert.equal(getekend[0].soort, 'scene', `${naam}: de regiescène wordt getekend`);
    assert.equal(uit.scene.effect, 'schud', naam);
    assert.equal(uit.idee, 'De kroket als portier van de frituur', naam);
    assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.', naam);
    assert.equal(uit.tekening.ok, false, naam);
    assert.ok(uit.tekening.reden, `${naam}: met een reden`);
    assert.ok(Date.now() - begin < 2000, `${naam}: binnen de deadline (${Date.now() - begin} ms)`);
  }
});

test('de regisseur valt uit: de tekening komt er toch, met de lokale regie en een lokaal verhaal', async () => {
  const keten = nepModellen({ regie: async () => { throw new Error('keten om'); } });
  const uit = await maakEmoji(basis(keten, { tekenGif: snelGif([]) }));
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.regie, 'lokaal');
  assert.match(uit.verhaal, /Alfa/, `een lokaal verhaal met de bijnaam: ${uit.verhaal}`);
});

test('regisseur hangt en de tekening faalt: de lokale regie, binnen de deadline', async () => {
  const keten = nepModellen({ regie: () => new Promise(() => {}), tekening: () => 'geen svg' });
  const begin = Date.now();
  const uit = await maakEmoji(basis(keten, { tekenGif: snelGif([]), regieDeadlineMs: 50 }));
  assert.ok(['scene', 'stijl'].includes(uit.soort), uit.soort);
  assert.equal(uit.regie, 'lokaal');
  assert.match(uit.idee, /^Lokale regie/);
  assert.match(uit.verhaal, /Alfa/);
  assert.ok(Date.now() - begin < 2000, `${Date.now() - begin} ms`);
});

test('tekening uit: geen tekenaanroep, alleen de regie', async () => {
  const keten = nepModellen();
  const uit = await maakEmoji(basis(keten, { tekenGif: snelGif([]), tekening: false }));
  assert.equal(keten.van('tekening').length, 0);
  assert.equal(keten.van('regie').length, 1);
  assert.equal(uit.soort, 'scene');
  assert.deepEqual(uit.tekening, { ok: false, reden: 'uit' });
});

test('tekenen van de GIF gooit: één tweede poging met een stijl, en het idee zegt dat eerlijk', async () => {
  const keten = nepModellen();
  const getekend = [];
  let fouten = 1;
  const tekenGif = async (scene) => {
    getekend.push(scene);
    if (fouten-- > 0) throw new Error('kapot');
    return Buffer.from('GIF89a');
  };
  const uit = await maakEmoji(basis(keten, { tekenGif, genres: [] }));
  assert.equal(getekend.length, 2);
  assert.equal(getekend[0].soort, 'tekening');
  assert.equal(uit.soort, 'stijl');
  assert.ok(Object.hasOwn(GENRES, uit.genre), uit.genre);
  assert.equal(uit.idee, `tweede poging: stijl ${uit.genre}`);
  assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.', 'het verhaal gaat over de maker, niet over de tekening');
  // Ook de tweede poging faalt: dan gooit maakEmoji (index.js meldt de fout, er wordt niets geboekt).
  fouten = 2;
  await assert.rejects(maakEmoji(basis(nepModellen(), { tekenGif })));
});

test('het idee van een tekening: uit de BEELD-regel, maar nooit met de bijnaam van de maker', async () => {
  const metNaam = TEKENING.replace('BEELD: Een kroket zwaait', 'BEELD:** Alfa zwaait');
  const uit = await maakEmoji(basis(nepModellen({ tekening: () => metNaam }), { tekenGif: snelGif([]) }));
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.idee, 'Tekening bij de zin');
  const zonder = await maakEmoji(basis(nepModellen({ tekening: () => TEKENING.replace(/^BEELD.*\n/, '') }), { tekenGif: snelGif([]) }));
  assert.equal(zonder.idee, 'Tekening bij de zin');
});
