'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { maakEmoji, beeldRegel, REGIE_DEADLINE_MS, TEKEN_DEADLINE_MS } = require('./emojimaker.js');
const { STANDAARD } = require('./regisseur.js');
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

// Een tekenGif die de eerste `fouten` keer gooit (bv. een tekening-GIF boven de 125 KB).
function wankelGif(fouten) {
  const getekend = [];
  const teken = async (scene) => {
    getekend.push(scene);
    if (getekend.length <= fouten) throw new Error('te groot (130000 bytes)');
    return Buffer.from('GIF89a');
  };
  return Object.assign(teken, { getekend });
}

test('de GIF van de tekening mislukt: eerst de scène van de regie, met haar idee', async () => {
  const tekenGif = wankelGif(1);
  const uit = await maakEmoji(basis(nepModellen(), { tekenGif }));
  assert.deepEqual(tekenGif.getekend.map((x) => x.soort), ['tekening', 'scene']);
  assert.equal(uit.soort, 'scene');
  assert.equal(uit.genre, 'scene');
  assert.equal(uit.idee, 'De kroket als portier van de frituur', 'het idee hoort bij wat er getekend is');
  assert.equal(uit.scene.effect, 'schud');
  assert.equal(uit.tekening.ok, false);
  assert.match(uit.tekening.reden, /te groot/);
  assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.');
});

test('ook de scène van de regie mislukt: één poging met een stijl, en het idee zegt dat eerlijk', async () => {
  const tekenGif = wankelGif(2);
  const uit = await maakEmoji(basis(nepModellen(), { tekenGif, genres: [] }));
  assert.deepEqual(tekenGif.getekend.map((x) => x.soort), ['tekening', 'scene', 'stijl']);
  assert.equal(uit.soort, 'stijl');
  assert.ok(Object.hasOwn(GENRES, uit.genre), uit.genre);
  assert.equal(uit.idee, `tweede poging: stijl ${uit.genre}`);
  assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.', 'het verhaal gaat over de maker, niet over het beeld');
  // Zonder tekening is de regiescène de eerste poging en de stijl de tweede.
  const zonder = wankelGif(1);
  const uit2 = await maakEmoji(basis(nepModellen(), { tekenGif: zonder, tekening: false }));
  assert.deepEqual(zonder.getekend.map((x) => x.soort), ['scene', 'stijl']);
  assert.equal(uit2.soort, 'stijl');
  // Alles faalt: dan gooit maakEmoji (index.js meldt de fout, er wordt niets geboekt).
  await assert.rejects(maakEmoji(basis(nepModellen(), { tekenGif: wankelGif(3) })));
});

test('een tekening op een stijl-regie krijgt effect, grap, letter en kleuren van de lokale regie, en het verhaal van de regie', async () => {
  const stijl = JSON.stringify({ soort: 'stijl', stijl: 'neon', idee: 'Neon boven de frituur', verhaal: 'Alfa zag het neon en vluchtte.' });
  const S = STANDAARD;
  const effecten = new Set();
  for (const eerste of [0.05, 0.25, 0.45, 0.65, 0.85]) {
    let n = 0;
    const toeval = () => (n++ === 0 ? eerste : ((n * 0.37 + eerste) % 1));
    const uit = await maakEmoji({ ...basis(nepModellen({ regie: () => stijl }), { tekenGif: snelGif([]) }), toeval });
    assert.equal(uit.soort, 'tekening');
    assert.ok(!(uit.scene.effect === S.effect && uit.scene.grap.soort === S.grap.soort), `niet de standaard pop en flits (${uit.scene.effect}, ${uit.scene.grap.soort})`);
    assert.ok(!(uit.scene.tekstKleur === S.tekstKleur && uit.scene.randKleur === S.randKleur && uit.scene.achtergrond.kleur1 === S.achtergrond.kleur1),
      'niet de standaardkleuren');
    assert.equal(uit.verhaal, 'Alfa zag het neon en vluchtte.');
    effecten.add(`${uit.scene.effect}/${uit.scene.grap.soort}/${uit.scene.letter}`);
  }
  assert.ok(effecten.size >= 3, `elke keer iets anders: ${[...effecten].join(' ')}`);
});

test('een tekening houdt de eigen velden van een echte regiescène, en vult alleen wat het model wegliet', async () => {
  // Volledig (REGIE): alles van de regie, ook 'anton' en de kleuren, al zijn die toevallig gelijk aan STANDAARD-waarden.
  const vol = await maakEmoji(basis(nepModellen(), { tekenGif: snelGif([]) }));
  assert.deepEqual([vol.scene.effect, vol.scene.grap.soort, vol.scene.letter, vol.scene.tekstKleur, vol.scene.achtergrond.soort],
    ['schud', 'stempel', 'anton', '#ffe600', 'ruitjes']);
  // Zonder effect en letter: die twee van de lokale regie, de grap en de kleuren van het model.
  const deels = JSON.stringify({ ...JSON.parse(REGIE), effect: undefined, letter: undefined });
  const uit = await maakEmoji(basis(nepModellen({ regie: () => deels }), { tekenGif: snelGif([]) }));
  assert.equal(uit.scene.grap.soort, 'stempel');
  assert.equal(uit.scene.tekstKleur, '#ffe600');
  assert.equal(uit.scene.achtergrond.soort, 'ruitjes');
  assert.notEqual(uit.scene.effect + uit.scene.letter, `${STANDAARD.effect}${STANDAARD.letter}`, 'effect en letter niet allebei de standaard');
});

test('beeldRegel: vindt de regel, en een lange rij regeleinden zoekt niet kwadratisch terug', () => {
  assert.equal(beeldRegel('**BEELD:** Een kroket danst\n<svg/>'), 'Een kroket danst');
  assert.equal(beeldRegel('tekst\n> BEELD : een bal\n'), 'een bal');
  assert.equal(beeldRegel('<svg/>'), '');
  const begin = Date.now();
  assert.equal(beeldRegel(`${'\n'.repeat(29_000)}x`), '');
  assert.equal(beeldRegel(`${'\n \t'.repeat(10_000)}BEELD: laat`), 'laat');
  assert.ok(Date.now() - begin < 60, `${Date.now() - begin} ms`);
});

test('het idee van een tekening: uit de BEELD-regel, maar nooit met de bijnaam van de maker', async () => {
  const metNaam = TEKENING.replace('BEELD: Een kroket zwaait', 'BEELD:** Alfa zwaait');
  const uit = await maakEmoji(basis(nepModellen({ tekening: () => metNaam }), { tekenGif: snelGif([]) }));
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.idee, 'Tekening bij de zin');
  const zonder = await maakEmoji(basis(nepModellen({ tekening: () => TEKENING.replace(/^BEELD.*\n/, '') }), { tekenGif: snelGif([]) }));
  assert.equal(zonder.idee, 'Tekening bij de zin');
});

test('een kant-en-klare regie (de spot-emoji): geen eigen regie-aanroep, wel de tekening', async () => {
  const { leesRegie, eigenVelden, lokaleRegie } = require('./regisseur.js');
  const scene = { ...leesRegie(REGIE, { heeftFiguur }), verhaal: '' };
  const keten = nepModellen();
  const getekend = [];
  const uit = await maakEmoji(basis(keten, { tekenGif: snelGif(getekend), regie: { scene, eigen: eigenVelden(REGIE) } }));
  assert.equal(keten.van('regie').length, 0, 'de regie kwam al mee');
  assert.equal(keten.van('tekening').length, 1, 'de tekening wel');
  assert.equal(uit.soort, 'tekening');
  assert.deepEqual([uit.scene.effect, uit.scene.grap.soort, uit.scene.letter], ['schud', 'stempel', 'anton'], 'de velden van de meegegeven regie');
  assert.equal(uit.regie, 'model');
  assert.equal(uit.verhaal, '');

  // Mislukt de tekening, dan wordt de meegegeven scène getekend.
  const zonder = await maakEmoji(basis(nepModellen({ tekening: () => 'geen svg' }), { tekenGif: snelGif([]), regie: { scene, eigen: eigenVelden(REGIE) } }));
  assert.equal(zonder.soort, 'scene');
  assert.equal(zonder.idee, scene.idee);

  // Met de tekening uit: helemaal geen modelaanroep. Een lokale regie (eigen null) heet ook zo.
  const lokaal = lokaleRegie('de frituur gaat dicht', () => 0.3, { heeftFiguur });
  const stil2 = nepModellen();
  const uit2 = await maakEmoji(basis(stil2, { tekenGif: snelGif([]), tekening: false, regie: { scene: lokaal, eigen: null } }));
  assert.equal(stil2.aanroepen.length, 0);
  assert.equal(uit2.regie, 'lokaal');
  assert.equal(uit2.scene, lokaal);

  // Zonder of met een onbruikbare regie-optie: de gewone regie-aanroep.
  for (const regie of [undefined, null, {}, { scene: null }]) {
    const k = nepModellen();
    await maakEmoji(basis(k, { tekenGif: snelGif([]), regie }));
    assert.equal(k.van('regie').length, 1, JSON.stringify(regie));
  }
});

// ── Herziening 5: eerst een concept op Gemini, dan de zelfkritiek ─────────────

const { CONCEPT_DEADLINE_MS, KRITIEK_DEADLINE_MS, TOTAAL_DEADLINE_MS, CONCEPT_TOKENS } = require('./emojimaker.js');
const { tekstVak } = require('./tekening.js');

// Een concept-tekening: een nieuwsstudio met een grote presentator (bewegend), een knipperend lampje en de
// nieuwsbalk als tekstvak. De verbeterde versie heeft een rode in plaats van een blauwe studio.
const STUDIO = (achter) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<rect width="480" height="480" fill="${achter}"/><rect x="0" y="300" width="480" height="180" fill="#0b1d4a"/>
<rect x="270" y="60" width="180" height="140" fill="#9ad0ff" stroke="#2b0d03" stroke-width="6"/>
<g id="beweeg-wiebel-1"><rect x="40" y="60" width="200" height="250" rx="90" fill="#d98c35" stroke="#2b0d03" stroke-width="8"/>
<circle cx="105" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/><circle cx="175" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/>
<circle cx="105" cy="152" r="8" fill="#2b0d03"/><circle cx="175" cy="152" r="8" fill="#2b0d03"/>
<path d="M100,230 Q140,260 180,230" fill="none" stroke="#2b0d03" stroke-width="8" stroke-linecap="round"/></g>
<g id="beweeg-puls-2"><circle cx="430" cy="250" r="16" fill="#ff2a2a" stroke="#2b0d03" stroke-width="4"/></g>
<rect id="tekstvak" x="20" y="340" width="440" height="110" fill="#ffffff"/>
<rect x="20" y="320" width="120" height="24" fill="#d7191c"/>
</svg>`;
const CONCEPT_ANTWOORD = `CONCEPT: Een nieuwsuitzending met de kroket als verdachte in beeld.\nLETTER: anton\n${STUDIO('#1d3b8f')}`;
const KRITIEK_ANTWOORD = `KRITIEK: De studio is roder en de presentator groter.\nCONCEPT: Breaking news: de kroket is ontsnapt.\nLETTER: dejavu\n${STUDIO('#8f1d1d')}`;

// Een nep-Gemini: de zelfkritiek herkent hij aan het beeld in het bericht.
function nepGemini({ concept = () => CONCEPT_ANTWOORD, kritiek = () => KRITIEK_ANTWOORD } = {}) {
  const aanroepen = [];
  const vraag = async (berichten, maxTokens, opties) => {
    const wie = Array.isArray(berichten[1].content) ? 'kritiek' : 'concept';
    aanroepen.push({ wie, berichten, maxTokens, opties, op: Date.now() });
    return (wie === 'kritiek' ? kritiek : concept)(opties);
  };
  return Object.assign(vraag, { aanroepen, van: (wie) => aanroepen.filter((a) => a.wie === wie) });
}
const metGemini = (keten, gemini, opties = {}) => basis(keten, { tekenGif: snelGif([]), vraagGemini: gemini, ...opties });

test('concept: eerst het concept op Gemini, dan de zelfkritiek met ons eigen beeld; de verbeterde versie wordt het', async () => {
  assert.deepEqual([CONCEPT_DEADLINE_MS, KRITIEK_DEADLINE_MS, TOTAAL_DEADLINE_MS], [30_000, 20_000, 45_000]);
  const keten = nepModellen();
  const gemini = nepGemini();
  const getekend = [];
  const uit = await maakEmoji(metGemini(keten, gemini, { tekenGif: snelGif(getekend) }));
  assert.equal(keten.van('tekening').length, 0, 'geen tekening op de keten');
  assert.equal(keten.van('regie').length, 1, 'de regie loopt gewoon');
  const [c] = gemini.van('concept'), [k] = gemini.van('kritiek');
  assert.ok(c && k, 'twee Gemini-aanroepen');
  assert.equal(gemini.aanroepen.length, 2);
  assert.match(c.berichten[0].content, /CONCEPT:/);
  assert.match(c.berichten[0].content, /tekstvak/);
  assert.match(c.berichten[1].content, /ONVERTROUWDE_DATA[\s\S]*de frituur gaat dicht/);
  assert.equal(c.maxTokens, CONCEPT_TOKENS);
  assert.equal(c.opties.deadlineMs, CONCEPT_DEADLINE_MS);
  assert.equal(c.opties.denken, 'medium', 'het concept mag nadenken');
  assert.equal(k.opties.denken, 'low', 'de zelfkritiek verbetert wat er ligt');
  // De zelfkritiek: de schone eerste versie, ons eigen beeld als PNG, en een deadline binnen het totaal.
  const [tekst, beeld] = k.berichten[1].content;
  assert.ok(tekst.text.includes(schoonTekening(CONCEPT_ANTWOORD)));
  const png = Buffer.from(beeld.image_url.url.replace('data:image/png;base64,', ''), 'base64');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.ok(k.opties.deadlineMs <= KRITIEK_DEADLINE_MS && k.opties.deadlineMs > 15_000, `kritiek-deadline ${k.opties.deadlineMs}`);
  // De verbeterde versie, met haar concept en letter.
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.scene.tekening, schoonTekening(KRITIEK_ANTWOORD));
  assert.ok(tekstVak(uit.scene.tekening), 'met een bruikbaar tekstvak');
  assert.equal(uit.scene.letter, 'dejavu', 'de letter van het concept');
  assert.equal(uit.scene.effect, 'schud', 'effect en grap van de regie');
  assert.equal(uit.idee, 'Concept: Breaking news: de kroket is ontsnapt.');
  assert.equal(uit.verhaal, 'Alfa stempelde de hele frituur af.');
  assert.equal(getekend[0].soort, 'tekening');
  assert.equal(uit.tekening.ok, true);
  assert.equal(uit.tekening.route, 'concept');
  assert.equal(uit.tekening.kritiek, 'verbeterd');
  assert.ok(uit.tekening.ms.concept >= 0 && uit.tekening.ms.kritiek >= 0);
});

test('concept: regie en concept lopen tegelijk', async () => {
  let regieLoopt = false, samen = false;
  const keten = nepModellen({ regie: async () => { regieLoopt = true; await wacht(40); regieLoopt = false; return REGIE; } });
  const gemini = nepGemini({ concept: async () => { await wacht(10); samen ||= regieLoopt; return CONCEPT_ANTWOORD; } });
  await maakEmoji(metGemini(keten, gemini));
  assert.ok(samen, 'het concept begon terwijl de regie liep');
});

test('zelfkritiek uit: één Gemini-aanroep, de eerste versie', async () => {
  const keten = nepModellen();
  const gemini = nepGemini();
  const uit = await maakEmoji(metGemini(keten, gemini, { zelfkritiek: false }));
  assert.equal(gemini.aanroepen.length, 1);
  assert.equal(uit.scene.tekening, schoonTekening(CONCEPT_ANTWOORD));
  assert.equal(uit.scene.letter, 'anton');
  assert.equal(uit.idee, 'Concept: Een nieuwsuitzending met de kroket als verdachte in beeld.');
  assert.equal(uit.tekening.kritiek, 'uit');
});

test('zelfkritiek mislukt (rommel, afgekeurd, geen tekstvak meer, gooit, hangt): de eerste versie blijft', async () => {
  const zonderVak = KRITIEK_ANTWOORD.replace(' id="tekstvak"', '');
  const gevallen = {
    rommel: () => 'Prima zo!',
    afgekeurd: () => `KRITIEK: rood.\n${VLAK}`,
    'tekstvak kwijt': () => zonderVak,
    gooit: async () => { throw Object.assign(new Error('Gemini 429'), { status: 429 }); },
    hangt: () => new Promise(() => {}),
  };
  for (const [naam, kritiek] of Object.entries(gevallen)) {
    const keten = nepModellen();
    const begin = Date.now();
    const uit = await maakEmoji(metGemini(keten, nepGemini({ kritiek }), { kritiekDeadlineMs: 80, restMinMs: 10 }));
    assert.equal(uit.soort, 'tekening', naam);
    assert.equal(uit.scene.tekening, schoonTekening(CONCEPT_ANTWOORD), naam);
    assert.equal(uit.tekening.ok, true, naam);
    assert.match(uit.tekening.kritiek, /^mislukt: /, naam);
    assert.equal(keten.van('tekening').length, 0, `${naam}: geen tekening op de keten`);
    assert.ok(Date.now() - begin < 2000, `${naam}: op tijd`);
  }
});

test('concept: de recente ideeën gaan mee, zodat het model een andere wereld kiest', async () => {
  const gemini = nepGemini();
  await maakEmoji({ ...metGemini(nepModellen(), gemini), recent: ['Concept: Een weerkaart met onweer.', 'Scène: een kroket op het strand'] });
  const [c] = gemini.van('concept');
  assert.match(c.berichten[1].content, /laatste tijd[\s\S]*ONVERTROUWDE_DATA[\s\S]*Een weerkaart met onweer\.[\s\S]*kroket op het strand/);
});

test('concept: de zelfkritiek eindigt binnen het totaal, ook na het renderen van het beeld', async () => {
  // De rest voor de kritiek telt pas als ons beeld er is: anders schuift de tijd van de PNG over het totaal.
  const gemini = nepGemini();
  const totaal = 4000, begin = Date.now();
  await maakEmoji(metGemini(nepModellen(), gemini, { totaalDeadlineMs: totaal, kritiekDeadlineMs: 20_000, restMinMs: 10 }));
  const [k] = gemini.van('kritiek');
  assert.ok(k, 'er is een kritiek');
  assert.ok(k.op + k.opties.deadlineMs <= begin + totaal + 1, `${k.op + k.opties.deadlineMs - (begin + totaal)} ms over het totaal`);
});

test('concept: de scène krijgt tekstplek vrij (de band, als er geen vak is, weg van de hoofdrol); de keten houdt de afgesproken plek', async () => {
  const uit = await maakEmoji(metGemini(nepModellen(), nepGemini()));
  assert.equal(uit.scene.tekstplek, 'vrij');
  assert.ok(['boven', 'onder'].includes(uit.tekstplek), 'de tekstplek van de emoji zelf blijft boven of onder');
  const keten = await maakEmoji(metGemini(nepModellen(), nepGemini({ concept: () => 'rommel' }), { conceptDeadlineMs: 60 }));
  assert.equal(keten.tekening.route, 'keten');
  assert.equal(keten.scene.tekstplek, keten.tekstplek, 'de keten tekende om de afgesproken band heen');
});

test('opties.tekenModel: concept en zelfkritiek op dat model; de regie, de keten en de standaard blijven zoals ze zijn', async () => {
  const keten = nepModellen();
  const gemini = nepGemini();
  await maakEmoji(metGemini(keten, gemini, { tekenModel: 'gemini-3.8-flash' }));
  const [c] = gemini.van('concept'), [k] = gemini.van('kritiek');
  assert.equal(c.opties.model, 'gemini-3.8-flash');
  assert.equal(k.opties.model, 'gemini-3.8-flash');
  assert.ok(keten.aanroepen.every((a) => !JSON.stringify(a.opties ?? {}).includes('gemini-3.8-flash')), 'de regie krijgt het model niet');
  // Mislukt het concept, dan tekent de keten zonder tekenmodel.
  const keten2 = nepModellen();
  await maakEmoji(metGemini(keten2, nepGemini({ concept: () => 'rommel' }), { tekenModel: 'gemini-3.8-flash', conceptDeadlineMs: 60 }));
  assert.ok(keten2.van('tekening').length >= 1 && keten2.aanroepen.every((a) => !JSON.stringify(a.opties ?? {}).includes('gemini-3.8-flash')));
  // Zonder tekenModel: geen model in de opties, dus het model van de bot (lib/llm.js).
  const gewoon = nepGemini();
  await maakEmoji(metGemini(nepModellen(), gewoon));
  assert.ok(gewoon.aanroepen.length === 2 && gewoon.aanroepen.every((a) => !('model' in a.opties)));
});

test('te weinig tijd over na het concept: geen zelfkritiek', async () => {
  const keten = nepModellen();
  const gemini = nepGemini({ concept: async () => { await wacht(60); return CONCEPT_ANTWOORD; } });
  const uit = await maakEmoji(metGemini(keten, gemini, { totaalDeadlineMs: 100, restMinMs: 50 }));
  assert.equal(gemini.van('kritiek').length, 0);
  assert.equal(uit.tekening.kritiek, 'geen tijd');
  assert.equal(uit.scene.tekening, schoonTekening(CONCEPT_ANTWOORD));
});

test('het concept mislukt (rommel, afgekeurd, gooit, hangt): de keten tekent zoals in Herziening 4', async () => {
  const gevallen = {
    rommel: () => 'Ik teken liever niet.',
    afgekeurd: () => `CONCEPT: rood\n${VLAK}`,
    gooit: async () => { throw Object.assign(new Error('Gemini overgeslagen: koelt af'), { status: 0, skip: true }); },
    hangt: () => new Promise(() => {}),
  };
  for (const [naam, concept] of Object.entries(gevallen)) {
    const keten = nepModellen();
    const gemini = nepGemini({ concept });
    const begin = Date.now();
    const uit = await maakEmoji(metGemini(keten, gemini, { conceptDeadlineMs: 60 }));
    assert.equal(gemini.van('kritiek').length, 0, `${naam}: geen zelfkritiek`);
    const [t] = keten.van('tekening');
    assert.ok(t, `${naam}: de keten tekent`);
    assert.match(t.vraag, /onderste 130 pixels/, `${naam}: de vraag van Herziening 4`);
    assert.equal(uit.soort, 'tekening', naam);
    assert.equal(uit.scene.tekening, schoonTekening(TEKENING), naam);
    assert.equal(uit.tekening.route, 'keten', naam);
    assert.match(uit.tekening.reden, /concept/, `${naam}: de reden noemt het concept`);
    assert.ok(Date.now() - begin < 2000, `${naam}: op tijd`);
  }
});

test('concept en keten mislukken: de scène van de regie; de keten krijgt alleen de tijd die over is', async () => {
  const keten = nepModellen({ tekening: () => 'geen svg' });
  const gemini = nepGemini({ concept: () => new Promise(() => {}) });
  const uit = await maakEmoji(metGemini(keten, gemini, { conceptDeadlineMs: 60, totaalDeadlineMs: 300, restMinMs: 10 }));
  assert.equal(uit.soort, 'scene');
  assert.equal(uit.idee, 'De kroket als portier van de frituur');
  assert.equal(uit.tekening.ok, false);
  assert.ok(keten.van('tekening')[0].opties.deadlineMs <= 300 - 60, `keten-deadline ${keten.van('tekening')[0].opties.deadlineMs}`);

  // Is er na het concept te weinig tijd, dan tekent de keten niet meer.
  const k2 = nepModellen();
  const uit2 = await maakEmoji(metGemini(k2, nepGemini({ concept: () => new Promise(() => {}) }), { conceptDeadlineMs: 60, totaalDeadlineMs: 100, restMinMs: 50 }));
  assert.equal(k2.van('tekening').length, 0);
  assert.equal(uit2.soort, 'scene');
  assert.match(uit2.tekening.reden, /geen tijd/);
});

test('tekening uit: ook geen Gemini-aanroep; zonder vraagGemini blijft alles zoals in Herziening 4', async () => {
  const gemini = nepGemini();
  const uit = await maakEmoji(metGemini(nepModellen(), gemini, { tekening: false }));
  assert.equal(gemini.aanroepen.length, 0);
  assert.deepEqual(uit.tekening, { ok: false, reden: 'uit' });
  const keten = nepModellen();
  const oud = await maakEmoji(basis(keten, { tekenGif: snelGif([]) }));
  assert.equal(keten.van('tekening').length, 1);
  assert.deepEqual(oud.tekening, { ok: true, reden: '' });
});

test('concept zonder LETTER-regel: de letter van de regie; de spot-emoji (kant-en-klare regie) krijgt ook het concept', async () => {
  const zonderLetter = CONCEPT_ANTWOORD.replace('LETTER: anton\n', '');
  const uit = await maakEmoji(metGemini(nepModellen({ regie: () => REGIE.replace('"anton"', '"pixel"') }), nepGemini({ concept: () => zonderLetter }), { zelfkritiek: false }));
  assert.equal(uit.scene.letter, 'pixel');
  const { leesRegie, eigenVelden } = require('./regisseur.js');
  const scene = { ...leesRegie(REGIE, { heeftFiguur }), verhaal: '' };
  const keten = nepModellen();
  const gemini = nepGemini();
  const spot = await maakEmoji(metGemini(keten, gemini, { regie: { scene, eigen: eigenVelden(REGIE) } }));
  assert.equal(keten.aanroepen.length, 0, 'geen keten-aanroep');
  assert.equal(gemini.aanroepen.length, 2);
  assert.equal(spot.soort, 'tekening');
});

// ── Herziening 7: het trage tekenmodel (Gemini 3.8 Flash) en de terugval op het model van de keten ──────

const { TRAAG_CONCEPT_DEADLINE_MS, TRAAG_KRITIEK_DEADLINE_MS, TRAAG_TOTAAL_DEADLINE_MS, GIET_MAX_MS } = require('./emojimaker.js');
const DRIE = 'gemini-3.8-flash';
const H5 = { conceptDeadlineMs: CONCEPT_DEADLINE_MS, kritiekDeadlineMs: KRITIEK_DEADLINE_MS, totaalDeadlineMs: TOTAAL_DEADLINE_MS };
const traag = (opties = {}) => ({ tekenModel: DRIE, conceptDeadlineMs: TRAAG_CONCEPT_DEADLINE_MS, kritiekDeadlineMs: TRAAG_KRITIEK_DEADLINE_MS,
  totaalDeadlineMs: TRAAG_TOTAAL_DEADLINE_MS, terugval: H5, ...opties });
// Het concept per model: op 3.8 Flash (opties.model) iets anders dan op het model van de keten (geen model).
const perModel = (opDrie, opKeten = () => CONCEPT_ANTWOORD) => (o) => (o?.model === DRIE ? opDrie() : opKeten());

test('traag tekenmodel: de ruime tijden (150 s, 90 s, samen 240 s, het gieten hoogstens 300 s)', () => {
  assert.deepEqual([TRAAG_CONCEPT_DEADLINE_MS, TRAAG_KRITIEK_DEADLINE_MS, TRAAG_TOTAAL_DEADLINE_MS, GIET_MAX_MS], [150_000, 90_000, 240_000, 300_000]);
  // Een traag concept dat mislukt, mislukt binnen 150 s; de terugval van Herziening 5 past er dan nog achter.
  assert.ok(TRAAG_CONCEPT_DEADLINE_MS + TOTAAL_DEADLINE_MS <= TRAAG_TOTAAL_DEADLINE_MS);
  assert.ok(TRAAG_TOTAAL_DEADLINE_MS < GIET_MAX_MS, 'ruimte voor de GIF, emoji.list en R2');
});

test('traag tekenmodel slaagt: concept en zelfkritiek op 3.8 Flash met de ruime tijden, geen tweede concept', async () => {
  const keten = nepModellen();
  const gemini = nepGemini();
  const uit = await maakEmoji(metGemini(keten, gemini, traag()));
  const [c] = gemini.van('concept'), [k] = gemini.van('kritiek');
  assert.equal(gemini.van('concept').length, 1, 'geen tweede concept');
  assert.equal(c.opties.model, DRIE);
  assert.equal(c.opties.deadlineMs, TRAAG_CONCEPT_DEADLINE_MS);
  assert.equal(k.opties.model, DRIE);
  assert.ok(k.opties.deadlineMs <= TRAAG_KRITIEK_DEADLINE_MS && k.opties.deadlineMs > KRITIEK_DEADLINE_MS, `kritiek-deadline ${k.opties.deadlineMs}`);
  assert.equal(keten.van('tekening').length, 0, 'geen tekening op de keten');
  assert.equal(uit.soort, 'tekening');
  assert.equal(uit.scene.tekening, schoonTekening(KRITIEK_ANTWOORD));
  assert.equal(uit.tekening.route, 'concept');
  assert.equal(uit.tekening.model, DRIE);
  assert.equal(uit.tekening.reden, '');
});

test('traag tekenmodel faalt (rommel, gooit, verloopt): één terugval op het model van de keten, met de tijden van Herziening 5', async () => {
  const gevallen = {
    rommel: { concept: () => 'Ik teken liever niet.' },
    gooit: { concept: async () => { throw Object.assign(new Error('Gemini 503: overloaded'), { status: 503, overbelast: true }); } },
    verloopt: { concept: () => new Promise(() => {}), opties: { conceptDeadlineMs: 60 } },
  };
  for (const [naam, { concept, opties = {} }] of Object.entries(gevallen)) {
    const keten = nepModellen();
    const gemini = nepGemini({ concept: perModel(concept) });
    const begin = Date.now();
    const uit = await maakEmoji(metGemini(keten, gemini, traag(opties)));
    const [eerste, tweede, ...meer] = gemini.van('concept');
    assert.equal(meer.length, 0, `${naam}: hoogstens twee concepten`);
    assert.equal(eerste.opties.model, DRIE, naam);
    assert.ok(tweede, `${naam}: een tweede concept`);
    assert.ok(!('model' in tweede.opties), `${naam}: het tweede concept op het model van de keten`);
    assert.equal(tweede.opties.deadlineMs, CONCEPT_DEADLINE_MS, `${naam}: met de deadline van Herziening 5`);
    const [k] = gemini.van('kritiek');
    assert.ok(k && !('model' in k.opties) && k.opties.deadlineMs <= KRITIEK_DEADLINE_MS, `${naam}: de zelfkritiek ook op het model van de keten`);
    assert.equal(keten.van('tekening').length, 0, `${naam}: geen tekening op de keten`);
    assert.equal(uit.soort, 'tekening', naam);
    assert.equal(uit.tekening.route, 'concept', naam);
    assert.equal(uit.tekening.model, null, naam);
    assert.match(uit.tekening.reden, new RegExp(`^${DRIE}: `), `${naam}: de reden noemt het trage model`);
    assert.ok(Date.now() - begin < 2000, `${naam}: op tijd`);
  }
});

test('traag tekenmodel en de terugval falen: de keten tekent; faalt ook die, dan de scène van de regie', async () => {
  // Beide concepten rommel: de terugval doet wat Herziening 5 doet, de keten tekent.
  const keten = nepModellen();
  const gemini = nepGemini({ concept: () => 'rommel' });
  const uit = await maakEmoji(metGemini(keten, gemini, traag()));
  assert.equal(gemini.van('concept').length, 2);
  assert.equal(keten.van('tekening').length, 1);
  assert.equal(uit.tekening.route, 'keten');
  assert.match(uit.tekening.reden, new RegExp(`^${DRIE}: [\\s\\S]*concept`));
  // Ook de keten faalt: de scène van de regie, met haar idee en verhaal.
  const keten2 = nepModellen({ tekening: () => 'geen svg' });
  const gemini2 = nepGemini({ concept: () => 'rommel' });
  const uit2 = await maakEmoji(metGemini(keten2, gemini2, traag()));
  assert.equal(gemini2.van('concept').length, 2);
  assert.equal(uit2.soort, 'scene');
  assert.equal(uit2.idee, 'De kroket als portier van de frituur');
  assert.equal(uit2.verhaal, 'Alfa stempelde de hele frituur af.');
  assert.equal(uit2.tekening.ok, false);
  assert.match(uit2.tekening.reden, new RegExp(`^${DRIE}: [\\s\\S]*keten`));
});

test('tekenModel zonder terugval (giet-proef): na een mislukt concept meteen de keten, zoals in Herziening 5', async () => {
  const keten = nepModellen();
  const gemini = nepGemini({ concept: () => 'rommel' });
  const uit = await maakEmoji(metGemini(keten, gemini, { tekenModel: DRIE, conceptDeadlineMs: 60 }));
  assert.equal(gemini.van('concept').length, 1, 'geen tweede concept');
  assert.equal(keten.van('tekening').length, 1);
  assert.equal(uit.tekening.route, 'keten');
});
