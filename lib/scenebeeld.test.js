'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { sceneFilm, maakSceneGif, woordVak, woordInRust, ACHTERGRONDEN, EFFECTEN, GRAPPEN, BEWEGINGEN, PLEKKEN, STEMPELWOORDEN } = require('./scenebeeld.js');
const { memeFilm, gifInfo, normaliseerWoorden, lettertypenVoor, esc, W, H } = require('./memebeeld.js');
const { BOUWDOOS, leesRegie } = require('./regisseur.js');
const { heeftFiguur } = require('./fluent.js');
const { EMOJI_MAX_BYTES } = require('./emojigieterij.js');

const ZINNEN = ['wat nou weer', 'dit gaat naar HR', 'kroket haat mij', 'om 16:00 hihi', 'da meen jij nie', 'niet zo triest',
  'ff casino', 'wie ben jij ook', 'hoek laden', 'shhh stil', 'paardenstal', 'wat een plezier', 'nuttig bestede tijd',
  'frituurmeester vetbadkampioen zegt nee'];
const KLEUREN = [['#c62828', '#6a1b9a'], ['#ffd400', '#ff2a00'], ['#0b1d4a', '#1f4a9a'], ['#00a0a0', '#007070'],
  ['#ff4fd8', '#7b2bff'], ['#1e7bff', '#14e0d0'], ['#202020', '#ff6a00']];
const LIJSTEN = ['achtergronden', 'effecten', 'letters', 'bewegingen', 'plekken', 'grappen', 'gezichten'];
const L = Object.fromEntries(LIJSTEN.map((k) => [k, Object.keys(BOUWDOOS[k])]));

// De dekkingsreeks: scène i neemt element i % lengte van elke lijst, met de figuren 🔥, 👀 en 💸. Zo komt
// elke achtergrond, elk effect, elke letter, beweging, plek, grap en elk gezicht minstens één keer voor.
function dekkingsreeks() {
  const n = Math.max(...Object.values(L).map((l) => l.length));
  return Array.from({ length: n }, (_, i) => {
    const neem = (k, j = 0) => L[k][(i + j) % L[k].length];
    const [kleur1, kleur2] = KLEUREN[i % KLEUREN.length];
    const obj = {
      soort: 'scene', idee: `dekking ${i}`,
      achtergrond: { soort: neem('achtergronden'), kleur1, kleur2 },
      letter: neem('letters'), tekstKleur: '#ffffff', randKleur: '#000000', effect: neem('effecten'),
      figuren: ['🔥', '👀', '💸'].slice(0, 1 + (i % 3)).map((teken, j) => ({ teken, plek: neem('plekken', j), beweging: neem('bewegingen', j) })),
      kroket: { mee: i % 4 !== 3, gezicht: neem('gezichten') },
      grap: { soort: neem('grappen'), teken: '💸' },
      grapTekst: i % 2 ? '' : 'OEPS!',
    };
    const scene = leesRegie(JSON.stringify(obj), { heeftFiguur });
    assert.ok(scene, `dekkingsscène ${i} is geldig`);
    return { scene, zin: ZINNEN[i % ZINNEN.length] };
  });
}

test('elk onderdeel van de bouwdoos heeft precies één tekening', () => {
  assert.deepEqual(Object.keys(ACHTERGRONDEN).sort(), [...L.achtergronden].sort());
  assert.deepEqual(Object.keys(EFFECTEN).sort(), [...L.effecten].sort());
  assert.deepEqual(Object.keys(GRAPPEN).sort(), [...L.grappen].sort());
  assert.deepEqual(Object.keys(BEWEGINGEN).sort(), [...L.bewegingen].sort());
  assert.deepEqual(Object.keys(PLEKKEN).sort(), [...L.plekken].sort());
});

test('de dekkingsreeks bevat elk element van elke lijst', () => {
  const reeks = dekkingsreeks();
  const gezien = (pak) => new Set(reeks.flatMap(({ scene }) => [].concat(pak(scene))));
  assert.deepEqual([...gezien((s) => s.achtergrond.soort)].sort(), [...L.achtergronden].sort());
  assert.deepEqual([...gezien((s) => s.effect)].sort(), [...L.effecten].sort());
  assert.deepEqual([...gezien((s) => s.letter)].sort(), [...L.letters].sort());
  assert.deepEqual([...gezien((s) => s.figuren.map((f) => f.beweging))].sort(), [...L.bewegingen].sort());
  assert.deepEqual([...gezien((s) => s.figuren.map((f) => f.plek))].sort(), [...L.plekken].sort());
  assert.deepEqual([...gezien((s) => s.grap.soort)].sort(), [...L.grappen].sort());
  assert.deepEqual([...gezien((s) => s.kroket.gezicht)].sort(), [...L.gezichten].sort());
  assert.ok(reeks.some(({ scene }) => !scene.kroket.mee), 'ook een scène zonder kroket');
});

test('dekking: elke scène wordt een emoji-GIF van 128 px in een lus, onder de grens en onder de 10 s', async () => {
  const reeks = dekkingsreeks();
  const gifs = await Promise.all(reeks.map(({ scene, zin }, i) => maakSceneGif(scene, zin, { zaad: `dekking${i}`, toeval: 'ab12cd34' })));
  gifs.forEach((g, i) => {
    const info = gifInfo(g.buf);
    const wat = `scène ${i} (${reeks[i].scene.achtergrond.soort}, ${reeks[i].scene.effect}, ${reeks[i].scene.grap.soort})`;
    assert.ok(info, `${wat}: geldige GIF`);
    assert.equal(info.breedte, 128, wat);
    assert.equal(info.hoogte, 128, wat);
    assert.equal(info.lus, 0, `${wat}: eindeloos`);
    assert.ok(info.bytes < EMOJI_MAX_BYTES, `${wat}: ${info.bytes} bytes`);
    assert.ok(info.duurMs < 10_000, `${wat}: ${info.duurMs} ms`);
    assert.equal(g.bytes, info.bytes);
    assert.ok(Math.abs(g.duurMs - info.duurMs) < 10 * info.beelden, `${wat}: duur in de GIF in honderdsten`);
  });
});

test('een stijl-scène geeft dezelfde film als memeFilm, het toeval gaat mee in het zaad', () => {
  const scene = leesRegie(JSON.stringify({ soort: 'stijl', stijl: 'neon', idee: 'casino' }), { heeftFiguur });
  assert.equal(scene.soort, 'stijl');
  assert.deepEqual(sceneFilm({ scene, woorden: 'ff casino', zaad: 'z1' }),
    memeFilm({ genre: 'neon', woorden: 'ff casino', zaad: 'z1', formaat: 'emoji' }));
  assert.deepEqual(sceneFilm({ scene, woorden: 'ff casino', zaad: 'z1', toeval: 'ab' }),
    memeFilm({ genre: 'neon', woorden: 'ff casino', zaad: 'z1|ab', formaat: 'emoji' }));
});

test('elk woord van de zin staat in de SVG van minstens één beeld', () => {
  for (const { scene, zin } of dekkingsreeks()) {
    const film = sceneFilm({ scene, woorden: zin, zaad: 'woorden' });
    for (const w of normaliseerWoorden(zin)) {
      assert.ok(film.some((b) => b.svg.includes(`>${esc(w)}</text>`)), `${w} in ${scene.effect}`);
    }
  }
});

test('de film: woord voor woord, tien grapbeelden en een slotbeeld, korter dan 9,5 s', () => {
  for (const { scene, zin } of dekkingsreeks()) {
    const film = sceneFilm({ scene, woorden: zin, zaad: 'film' });
    const n = normaliseerWoorden(zin).length;
    assert.equal(film.length, n * 4 + 10 + 1);
    assert.ok(film.every((b) => b.svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"`)));
    assert.ok(film.every((b) => Number.isInteger(b.ms) && b.ms > 0));
    assert.ok(film.reduce((a, b) => a + b.ms, 0) <= 9500);
  }
});

test('woordVak: lange en korte woorden liggen in elke letter helemaal binnen 16…464', () => {
  const lang = ['FRITUURMEESTER', 'KROKETTENKONIN', 'BITTERBALLEN!!', 'MMMMMMMMMMMMMM', 'WWWWWWWWWWWWWW', '12345678901234', 'MAMMOETWERK'];
  const kort = ['I', 'W', 'M', 'MW', 'JA', 'OK', '!!', 'WOW', 'MMM', 'NEE'];
  for (const letter of ['pixel', ...L.letters]) {
    for (const w of [...lang, ...kort]) {
      const v = woordVak(w, letter);
      assert.ok(v.x >= 16 && v.y >= 16, `${letter} ${w}: ${JSON.stringify(v)}`);
      assert.ok(v.x + v.breedte <= 464 && v.y + v.hoogte <= 464, `${letter} ${w}: ${JSON.stringify(v)}`);
    }
    for (const w of lang) assert.ok(woordVak(w, letter).breedte > 300, `${letter} ${w}: een lang woord vult de breedte`);
  }
  // Een kort woord is groot: de hoogte van een hoofdletter minstens 120 px van de 480.
  assert.ok(woordVak('JA', 'anton').hoogte >= 120);
  assert.ok(woordVak('WOW', 'comic').x >= 16, 'brede letters tellen mee, de rand ook');
});

// Echt getekend met resvg: waar staat inkt? [eerste kolom, laatste kolom], of null als er niets staat.
function inktKolommen(svg, letter) {
  const { Resvg } = require('@resvg/resvg-js');
  const { width, height, pixels } = new Resvg(svg, { font: lettertypenVoor('wordart', letter) }).render();
  const kolom = new Uint8Array(width);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3]) kolom[x] = 1;
  const eerste = kolom.indexOf(1), laatste = kolom.lastIndexOf(1);
  return eerste < 0 ? null : [eerste, laatste];
}

test('inkttoets: brede woorden raken in geen enkele letter de buitenste 2 px van het beeld', () => {
  const woorden = ['WOW', 'MAMMOETWERK', 'W'.repeat(14)];
  // Gewoon rustbeeld, en het breedste: stuiter platgedrukt (1,06 breder) en 4° gekanteld.
  const standen = [{ effect: 'pop', tik: 1, kantel: 0 }, { effect: 'stuiter', tik: 0, kantel: 4 }, { effect: 'schud', tik: 0, kantel: -4 }];
  for (const letter of L.letters) {
    for (const w of woorden) {
      for (const stand of standen) {
        const inkt = inktKolommen(woordInRust(w, letter, stand), letter);
        assert.ok(inkt, `${letter} ${w}: er staat iets`);
        assert.ok(inkt[0] >= 2 && inkt[1] <= W - 3, `${letter} ${w} ${stand.effect}: inkt van x=${inkt[0]} tot ${inkt[1]}`);
      }
      // En de echte inkt in rust ligt in woordVak (op afronding na).
      const v = woordVak(w, letter), [links, rechts] = inktKolommen(woordInRust(w, letter), letter);
      assert.ok(links >= v.x - 2 && rechts <= v.x + v.breedte + 2, `${letter} ${w}: inkt ${links}…${rechts}, vak ${Math.round(v.x)}…${Math.round(v.x + v.breedte)}`);
    }
  }
});

test('druppels hangen niet onder ronde letters (CASINO mag geen ÇAŞINQ worden)', () => {
  for (const letter of L.letters) {
    assert.ok(!woordInRust('OQCSGUJ', letter, { effect: 'druip' }).includes('<path'), `${letter}: geen druppel onder een ronde onderkant`);
    assert.ok(woordInRust('HEMEL', letter, { effect: 'druip' }).includes('<path'), `${letter}: wel onder een platte`);
  }
});

test('een stijl die geen genre of format is wordt het standaardgenre, ook constructor en __proto__', async () => {
  for (const stijl of ['constructor', '__proto__', 'toString', 'bestaatniet']) {
    const scene = { soort: 'stijl', stijl };
    const film = sceneFilm({ scene, woorden: 'hallo daar', zaad: 'z' });
    assert.deepEqual(film, memeFilm({ genre: 'wordart', woorden: 'hallo daar', zaad: 'z', formaat: 'emoji' }), stijl);
    const g = await maakSceneGif(scene, 'hallo daar', { zaad: 'z' });
    assert.ok(g.buf.length > 0 && g.buf.length < EMOJI_MAX_BYTES, stijl);
  }
});

test('dezelfde scène met toeval a en b geeft een andere film, hetzelfde toeval dezelfde', () => {
  const { scene, zin } = dekkingsreeks()[1];
  const a = sceneFilm({ scene, woorden: zin, zaad: 'z', toeval: 'a' });
  assert.notDeepEqual(a, sceneFilm({ scene, woorden: zin, zaad: 'z', toeval: 'b' }));
  assert.deepEqual(a, sceneFilm({ scene, woorden: zin, zaad: 'z', toeval: 'a' }));
});

test('een figuur die niet bestaat breekt niets, ook niet in de regen of in een kale scène', async () => {
  const scene = {
    soort: 'scene', achtergrond: { soort: 'confetti', kleur1: '#123456', kleur2: '#654321' }, letter: 'comic',
    tekstKleur: '#ffffff', randKleur: '#000000', effect: 'golf',
    figuren: [{ teken: '🦄🦄🦄', plek: 'rondom', beweging: 'draai' }, { teken: 'geen emoji', plek: 'achter', beweging: 'puls' }, { teken: 42 }],
    kroket: { mee: false, gezicht: 'boos' }, grap: { soort: 'regen', teken: 'xyz' }, grapTekst: '',
  };
  const film = sceneFilm({ scene, woorden: 'kan niet stuk', zaad: 'x' });
  assert.ok(film.length > 10);
  const g = await maakSceneGif(scene, 'kan niet stuk', { zaad: 'x' });
  assert.equal(gifInfo(g.buf).breedte, 128);
  for (const raar of [{}, null, { soort: 'scene', figuren: 'nee', achtergrond: 'vlammen', grap: 'ko' }]) {
    assert.ok(sceneFilm({ scene: raar, woorden: 'toch een emoji', zaad: 'y' }).length > 10);
  }
});

test('laserogen zonder kroket haalt de kroket erbij', () => {
  const scene = { ...dekkingsreeks()[0].scene, kroket: { mee: false, gezicht: 'boos' }, grap: { soort: 'laserogen' }, figuren: [] };
  const film = sceneFilm({ scene, woorden: 'zie je wel', zaad: 'laser' });
  const grap = film.slice(-11).map((b) => b.svg).join('');
  assert.match(grap, /#ff1a1a/, 'de laserstralen');
  assert.match(grap, /#d98c35/, 'de kroket');
});

test('stempel zonder grapTekst stempelt een vast woord, met grapTekst dat woord', () => {
  const basis = { ...dekkingsreeks()[0].scene, grap: { soort: 'stempel' } };
  const grap = (scene, zaad) => sceneFilm({ scene, woorden: 'akkoord', zaad }).slice(-11).map((b) => b.svg).join('');
  const gebruikt = new Set();
  for (const zaad of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    const svg = grap({ ...basis, grapTekst: '' }, zaad);
    const woord = STEMPELWOORDEN.find((w) => svg.includes(`>${w}</text>`));
    assert.ok(woord, `een stempelwoord bij zaad ${zaad}`);
    gebruikt.add(woord);
  }
  assert.ok(gebruikt.size > 1, 'het zaad kiest het woord');
  assert.match(grap({ ...basis, grapTekst: 'NEE!' }, 'a'), />NEE!<\/text>/);
});

// ── De tekening (Herziening 4): de AI tekent zelf, de tekening is de held ──────

const { schoonTekening, beweegDelen } = require('./tekening.js');
const { bewogenTekening } = require('./scenebeeld.js');

// Handgemaakt, in de stijl van de set: een volle achtergrond, een stuiterende bal en een zwaaiende arm.
const TEKENING = schoonTekening(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<rect width="480" height="480" fill="#3aa0ff"/><path d="M0,360 L480,360 L480,480 L0,480 Z" fill="#5cbf3a" stroke="#2b0d03" stroke-width="8"/>
<rect x="160" y="150" width="140" height="210" rx="60" fill="#d98c35" stroke="#2b0d03" stroke-width="10"/>
<circle cx="205" cy="220" r="18" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/><circle cx="255" cy="220" r="18" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/>
<circle cx="208" cy="224" r="7" fill="#2b0d03"/><circle cx="252" cy="224" r="7" fill="#2b0d03"/>
<path d="M200,290 Q230,320 260,290" fill="none" stroke="#2b0d03" stroke-width="8" stroke-linecap="round"/>
<g id="beweeg-stuiter-1"><circle cx="90" cy="300" r="40" fill="#ff3b30" stroke="#2b0d03" stroke-width="8"/><path d="M60,290 Q90,270 120,290" fill="none" stroke="#ffffff" stroke-width="6"/></g>
<g id="beweeg-wiebel-2"><rect x="300" y="180" width="110" height="26" rx="13" fill="#d98c35" stroke="#2b0d03" stroke-width="8"/><circle cx="410" cy="193" r="22" fill="#ffd400" stroke="#2b0d03" stroke-width="6"/></g>
</svg>`);

const tekeningScene = (extra = {}) => ({ ...dekkingsreeks()[2].scene, soort: 'tekening', tekening: TEKENING, ...extra });
const drawingVan = (svg) => { const a = svg.indexOf('<svg id="tekening"'); return svg.slice(a, svg.indexOf('</svg>', a) + 6); };

test('de handgemaakte tekening is geldig en heeft twee bewegende delen', () => {
  assert.ok(TEKENING);
  assert.deepEqual(beweegDelen(TEKENING).map((d) => d.id), ['beweeg-stuiter-1', 'beweeg-wiebel-2']);
});

test('tekening-scène: elk woord staat in de film, daarna blijft het laatste staan; de GIF is 128 px, eindeloos, onder de grens en de 10 s', async () => {
  for (const [zin, grap] of [['de kroket slaat toe', 'explosie'], ['frituurmeester vetbadkampioen zegt nee', 'laserogen'], ['JA', 'ko'],
    ['WWWWWWWWWWWWWW MMMMMMMMMMMMMM', 'stempel'], ['het regent frikandellen', 'regen'], ['ff casino', 'wegvliegen']]) {
    const scene = tekeningScene({ grap: { soort: grap, teken: '🍟' } });
    const film = sceneFilm({ scene, woorden: zin, zaad: 'tekening', toeval: 'ab12cd34' });
    const woorden = normaliseerWoorden(zin);
    for (const w of woorden) assert.ok(film.some((b) => b.svg.includes(`>${esc(w)}</text>`)), `${w} (${grap})`);
    assert.ok(film.slice(0, -11).every((b) => b.svg.includes('<svg id="tekening"') && b.svg.includes('id="beweeg-stuiter-1"')), `${grap}: de tekening staat in elk woordbeeld`);
    assert.ok(film.reduce((a, b) => a + b.ms, 0) <= 9500, `${grap}: duur`);
    const laatste = film[film.length - 1].svg;
    assert.ok(laatste.includes(`>${esc(woorden.at(-1))}</text>`), `${grap}: het laatste woord blijft staan`);
    const g = await maakSceneGif(scene, zin, { zaad: 'tekening', toeval: 'ab12cd34' });
    const info = gifInfo(g.buf);
    assert.equal(info.breedte, 128);
    assert.equal(info.hoogte, 128);
    assert.equal(info.lus, 0);
    assert.ok(info.bytes < EMOJI_MAX_BYTES, `${grap}: ${info.bytes} bytes`);
    assert.ok(info.duurMs < 10_000, `${grap}: ${info.duurMs} ms`);
  }
});

test('tekening-scène: de bewegende delen bewegen, de rest van de tekening staat stil', () => {
  const film = sceneFilm({ scene: tekeningScene(), woorden: 'wat nou weer', zaad: 'beweeg' });
  const kaal = new Set(), standen = { 'beweeg-stuiter-1': new Set(), 'beweeg-wiebel-2': new Set() };
  for (const b of film) {
    const t = drawingVan(b.svg);
    for (const m of t.matchAll(/<g transform="([^"]*)"><g id="(beweeg-[a-z]+-\d)"/g)) standen[m[2]].add(m[1]);
    kaal.add(t.replace(/<g transform="[^"]*"><g id="beweeg-/g, '<g><g id="beweeg-'));
  }
  assert.equal(kaal.size, 1, 'zonder de bewegingen is de tekening in elk beeld gelijk');
  for (const [id, s] of Object.entries(standen)) assert.ok(s.size >= 4, `${id}: ${s.size} standen`);
});

test('bewogenTekening: alleen de pixels rond de bewegende delen veranderen', () => {
  const { Resvg } = require('@resvg/resvg-js');
  const pixels = (svg) => new Resvg(svg).render().pixels;
  const delen = beweegDelen(TEKENING);
  const a = pixels(bewogenTekening(TEKENING, { ms: 0, n: 0 }));
  const vakken = delen.map((d) => ({ ...d, r: d.grootte * 0.9 + 40, raak: 0 }));
  for (const [ms, n] of [[150, 1], [330, 2], [520, 3], [800, 5]]) {
    const b = pixels(bewogenTekening(TEKENING, { ms, n }));
    for (let p = 0; p < a.length; p += 4) {
      if (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2]) continue;
      const x = (p / 4) % W, y = Math.floor(p / 4 / W);
      const vak = vakken.find((v) => Math.abs(x - v.cx) <= v.r && Math.abs(y - v.cy) <= v.r);
      assert.ok(vak, `pixel ${x},${y} veranderde buiten de bewegende delen (${ms} ms)`);
      vak.raak++;
    }
  }
  for (const v of vakken) assert.ok(v.raak > 200, `${v.id} beweegt (${v.raak} pixels)`);
});

test('tekening-scène: de ondertitel staat boven of onder, de film is vast bij hetzelfde toeval', () => {
  const yVan = (scene) => {
    const film = sceneFilm({ scene, woorden: 'hallo', zaad: 'plek' });
    return Number(film[3].svg.match(/<text x="[^"]*" y="([^"]*)"[^>]*>HALLO<\/text>/)[1]);
  };
  assert.ok(yVan(tekeningScene({ tekstplek: 'boven' })) < 160);
  assert.ok(yVan(tekeningScene({ tekstplek: 'onder' })) > 320);
  // De tekenvraag zegt het model waar de tekst komt; de figuren van de regie (die tegelijk ontstaat) tellen niet.
  assert.ok(yVan(tekeningScene({ tekstplek: 'raar', figuren: [{ teken: '🔥', plek: 'rechtsboven', beweging: 'stil' }] })) > 320, 'onbekend: onder');
  assert.ok(yVan(tekeningScene({ tekstplek: undefined, figuren: [] })) > 320, 'standaard onder');
  const s = tekeningScene();
  assert.deepEqual(sceneFilm({ scene: s, woorden: 'hallo daar', zaad: 'z', toeval: 'a' }), sceneFilm({ scene: s, woorden: 'hallo daar', zaad: 'z', toeval: 'a' }));
});

// Dezelfde soort tekening op een viewBox van 100: alles wordt 4,8 keer groter. Een grote zwevende kroket in
// het midden (op het scherm 192 px, middelpunt 240,240) en een trillende bal.
const KLEIN = schoonTekening(`<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#3aa0ff"/>
<path d="M0,75 L100,75 L100,100 L0,100 Z" fill="#5cbf3a" stroke="#2b0d03" stroke-width="2"/>
<g id="beweeg-zweef-1"><circle cx="50" cy="50" r="20" fill="#d98c35" stroke="#2b0d03" stroke-width="2"/>
<circle cx="44" cy="46" r="4" fill="#ffffff" stroke="#2b0d03" stroke-width="1"/><circle cx="56" cy="46" r="4" fill="#ffffff" stroke="#2b0d03" stroke-width="1"/>
<path d="M42,58 Q50,64 58,58" fill="none" stroke="#2b0d03" stroke-width="2"/></g>
<g id="beweeg-schud-2"><circle cx="15" cy="20" r="8" fill="#ff3b30" stroke="#2b0d03" stroke-width="2"/></g>
<circle cx="85" cy="15" r="6" fill="#ffd400"/><circle cx="85" cy="85" r="4" fill="#ffffff"/></svg>`);

test('tekening op een andere viewBox: de uitslag van een beweging is in schermpixels, niet in de eigen maat', () => {
  assert.ok(KLEIN);
  const film = sceneFilm({ scene: tekeningScene({ tekening: KLEIN, grap: { soort: 'flits', teken: '🍟' } }), woorden: 'wat nou weer', zaad: 'klein' });
  const uitslag = { 'beweeg-zweef-1': [0, 0], 'beweeg-schud-2': [0, 0] };
  for (const b of film) {
    for (const m of drawingVan(b.svg).matchAll(/<g transform="translate\((-?[\d.]+) (-?[\d.]+)\)[^"]*"><g id="(beweeg-[a-z]+-\d)"/g)) {
      const u = uitslag[m[3]];
      u[0] = Math.max(u[0], Math.abs(Number(m[1]))); u[1] = Math.max(u[1], Math.abs(Number(m[2])));
    }
  }
  // Binnen de geschaalde groep telt elke eenheid 4,8 px. Zweven: hoogstens 10 px opzij en 20 px op en neer;
  // schudden: hoogstens 9 px. Met de maat van het deel zelf (40 eenheden) zou de kroket 38 px op en neer gaan.
  const px = (u) => u.map((x) => Math.round(x * 4.8 * 10) / 10);
  const [zx, zy] = px(uitslag['beweeg-zweef-1']), [sx, sy] = px(uitslag['beweeg-schud-2']);
  assert.ok(zx <= 10.5 && zy <= 20.5 && zy >= 10, `zweef ${zx},${zy} px`);
  assert.ok(sx <= 9.5 && sy <= 9.5 && sx + sy > 3, `schud ${sx},${sy} px`);
});

test('tekening op een andere viewBox: de grap zoomt in op het grote deel in het midden, in schermcoördinaten', () => {
  const film = sceneFilm({ scene: tekeningScene({ tekening: KLEIN, tekstplek: 'onder', grap: { soort: 'inzoomen', teken: '🍟' } }), woorden: 'oei', zaad: 'zoom' });
  const punten = new Set();
  for (const b of film) for (const m of b.svg.matchAll(/rotate\(-?[\d.]+\) scale\([\d.]+\) translate\((-?[\d.]+) (-?[\d.]+)\)/g)) punten.add(`${-m[1]},${-m[2]}`);
  assert.deepEqual([...punten], ['240,240'], 'het middelpunt van de zwevende kroket op het scherm (zonder: het standaardpunt 240,200)');
});

test('een tekening-scène met een kapotte of gevaarlijke tekening wordt een gewone scène, zonder fout', async () => {
  for (const tekening of [null, '', 'rommel', '<svg><script>alert(1)</script></svg>', 42]) {
    const scene = tekeningScene({ tekening });
    const film = sceneFilm({ scene, woorden: 'toch een emoji', zaad: 'kapot' });
    assert.ok(film.length > 10);
    assert.ok(film.every((b) => !b.svg.includes('script')));
    assert.ok(film.every((b) => !b.svg.includes('<svg id="tekening"')), 'geen (lege) tekening-laag: een gewone scène');
  }
  const g = await maakSceneGif(tekeningScene({ tekening: 'rommel' }), 'toch een emoji', { zaad: 'kapot' });
  assert.equal(gifInfo(g.buf).breedte, 128);
});

// ── Herziening 5: de zin in het tekstvak, stempels weg van de hoofdrol ───────

const { tekstVak } = require('./tekening.js');
const { LETTERS } = require('./memebeeld.js');

// Een concept-tekening: een nieuwsstudio met een grote presentator links (bewegend), een knipperend
// lampje rechts en de nieuwsbalk (het tekstvak) onderin.
const NIEUWS = schoonTekening(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<rect width="480" height="480" fill="#1d3b8f"/><rect x="0" y="300" width="480" height="180" fill="#0b1d4a"/>
<rect x="270" y="60" width="180" height="140" fill="#9ad0ff" stroke="#2b0d03" stroke-width="6"/>
<g id="beweeg-wiebel-1"><rect x="40" y="60" width="200" height="250" rx="90" fill="#d98c35" stroke="#2b0d03" stroke-width="8"/>
<circle cx="105" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/><circle cx="175" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/>
<circle cx="105" cy="152" r="8" fill="#2b0d03"/><circle cx="175" cy="152" r="8" fill="#2b0d03"/>
<path d="M100,230 Q140,260 180,230" fill="none" stroke="#2b0d03" stroke-width="8" stroke-linecap="round"/></g>
<g id="beweeg-puls-2"><circle cx="430" cy="250" r="16" fill="#ff2a2a" stroke="#2b0d03" stroke-width="4"/></g>
<rect id="tekstvak" x="20" y="340" width="440" height="110" fill="#ffffff"/>
<rect x="20" y="320" width="120" height="24" fill="#d7191c"/>
</svg>`);
const vakScene = (extra = {}) => tekeningScene({ tekening: NIEUWS, letter: 'anton', ...extra });
const VAK = { x: 20, y: 340, breedte: 440, hoogte: 110 };

// De opake pixels van een los stuk SVG (in 480×480, met de lettertypen van de letter): { x0, y0, x1, y1 } of null.
function inktVak(stuk, letter = 'anton') {
  const { Resvg } = require('@resvg/resvg-js');
  const { pixels } = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${stuk}</svg>`, { font: lettertypenVoor('wordart', letter) }).render();
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let p = 0; p < pixels.length; p += 4) {
    if (pixels[p + 3] < 40) continue;
    const x = (p / 4) % W, y = Math.floor(p / 4 / W);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}
const groep = (svg, id) => { const m = new RegExp(`<g id="${id}"[^>]*>[\\s\\S]*?</g>`).exec(svg); return m ? m[0] : null; };
// De tekst in het tekstvak: de eigen groep vaktekst (zonder clipPath, zie vakTekst in scenebeeld.js).
const vakTekst = (svg) => {
  const a = svg.indexOf('<g id="vaktekst"');
  if (a < 0) return null;
  let diepte = 0;
  for (const m of svg.slice(a).matchAll(/<(\/?)g\b[^>]*?(\/?)>/g)) {
    if (m[1]) diepte--; else if (!m[2]) diepte++;
    if (diepte === 0) return svg.slice(a, a + m.index + m[0].length).replace(/ clip-path="[^"]*"/, '');
  }
  return null;
};

test('tekstvak: de handgemaakte nieuwsstudio heeft een bruikbaar vak en twee bewegende delen', () => {
  assert.deepEqual(tekstVak(NIEUWS), { ...VAK, kleur: '#ffffff' });
  assert.deepEqual(beweegDelen(NIEUWS).map((d) => d.id), ['beweeg-wiebel-1', 'beweeg-puls-2']);
});

test('tekstvak: de woorden komen één voor één, daarna blijft het laatste staan; geen tekst ín de tekening', () => {
  for (const zin of ['wie heeft mijn bitterbal opgegeten', 'WWWWWWWWWWWWWW MMMMMMMMMMMMMM', 'JA', 'maandagochtend stand']) {
    for (const letter of ['anton', 'pixel', 'comic']) {
      const film = sceneFilm({ scene: vakScene({ letter }), woorden: zin, zaad: 'vak', toeval: 'ab12cd34' });
      const woorden = normaliseerWoorden(zin);
      for (const w of woorden) assert.ok(film.some((b) => b.svg.includes(`>${esc(w)}</text>`)), `${w} (${letter})`);
      assert.ok(film.every((b) => !/<text /.test(drawingVan(b.svg))), `${zin} (${letter}): geen tekst in de tekening`);
      // Het eerste woord eerst alleen, het laatste pas later.
      assert.ok(!film[2].svg.includes(`>${esc(woorden.at(-1))}</text>`) || woorden.length === 1, `${zin}: eerst één woord`);
      assert.ok(film.at(-1).svg.includes(`>${esc(woorden.at(-1))}</text>`), `${zin} (${letter}): het laatste woord blijft staan`);
    }
  }
});

test('tekening: de woorden steken af tegen hun rand; zo niet, dan wit met een zwarte rand', () => {
  const kleuren = (extra) => {
    const slot = sceneFilm({ scene: vakScene(extra), woorden: 'hallo daar', zaad: 'kleur' }).at(-1).svg;
    return [...new Set([...slot.matchAll(/<text [^>]*fill="(#[0-9a-f]{6})"[^>]*>DAAR<\/text>/g)].map((m) => m[1]))].sort();
  };
  assert.deepEqual(kleuren({ tekstKleur: '#ffd400', randKleur: '#2b0d03' }), ['#2b0d03', '#ffd400']);
  assert.deepEqual(kleuren({ tekstKleur: '#777777', randKleur: '#888888' }), ['#000000', '#ffffff']);
});

test('tekstvak: tijdens de woorden staat de tekening stil, daarna bewegen de delen', () => {
  const film = sceneFilm({ scene: vakScene({ grap: { soort: 'flits', teken: '🍟' } }), woorden: 'wat nou weer', zaad: 'stil' });
  const standen = (b) => [...drawingVan(b.svg).matchAll(/<g transform="([^"]*)"><g id="beweeg-/g)].map((m) => m[1]).join('|');
  const woordfase = film.filter((b) => /<text [^>]*>(WAT|NOU)<\/text>/.test(b.svg));
  const daarna = film.slice(film.lastIndexOf(woordfase.at(-1)) + 1);
  assert.ok(woordfase.length >= 6, `woordfase ${woordfase.length}`);
  assert.equal(new Set(woordfase.map(standen)).size, 1, 'in de woordfase staan de delen stil');
  assert.ok(new Set(daarna.map(standen)).size >= 4, 'daarna bewegen ze');
  assert.ok(film.reduce((a, b) => a + b.ms, 0) <= 9500);
});

test('tekstvak te klein of afwezig: de woorden tegen de boven- of onderrand, zoals in Herziening 4', () => {
  const klein = schoonTekening(NIEUWS.replace('width="440" height="110"', 'width="150" height="110"'));
  assert.equal(tekstVak(klein), null);
  const film = sceneFilm({ scene: vakScene({ tekening: klein, tekstplek: 'boven' }), woorden: 'hallo', zaad: 'band' });
  // y is de basislijn van een groot woord (Herziening 8): onder het midden van het woord.
  assert.ok(Number(film[3].svg.match(/<text x="[^"]*" y="([^"]*)"[^>]*>HALLO<\/text>/)[1]) < 200, 'boven');
});

test('concept zonder bruikbaar tekstvak (tekstplek vrij): de band aan de kant weg van de hoofdrol', () => {
  // Het concept is niet om een band heen getekend. De hoofdrol (het grootste bewegende deel) staat in
  // NIEUWS bovenin: de band onder. Schuift hij naar onder, dan de band boven. De keten (boven of onder)
  // tekende wel om de afgesproken band heen: die plek blijft.
  const zonderVak = schoonTekening(NIEUWS.replace(' id="tekstvak"', ''));
  const omlaag = schoonTekening(NIEUWS.replace(' id="tekstvak"', '').replace('<g id="beweeg-wiebel-1">', '<g transform="translate(0 170)"><g id="beweeg-wiebel-1">')
    .replace('stroke-linecap="round"/></g>', 'stroke-linecap="round"/></g></g>'));
  const deel = (svg) => beweegDelen(svg).sort((a, b) => b.scherm.grootte - a.scherm.grootte)[0].scherm;
  assert.ok(deel(zonderVak).cy < 240 && deel(omlaag).cy > 240, 'de opzet klopt');
  const yVan = (tekening, tekstplek) => {
    const film = sceneFilm({ scene: vakScene({ tekening, tekstplek }), woorden: 'hallo daar', zaad: 'band' });
    return Number(film[3].svg.match(/<text x="[^"]*" y="([^"]*)"[^>]*>HALLO<\/text>/)[1]);
  };
  assert.ok(yVan(zonderVak, 'vrij') > 320, 'hoofdrol boven: de band onder');
  assert.ok(yVan(omlaag, 'vrij') < 200, 'hoofdrol onder: de woorden boven');
  assert.ok(yVan(omlaag, 'onder') > 320, 'de keten houdt haar plek');
  // Ook het onderschrift aan het eind staat weg van de hoofdrol, en de film is vast.
  const film = sceneFilm({ scene: vakScene({ tekening: omlaag, tekstplek: 'vrij' }), woorden: 'hallo daar', zaad: 'band' });
  const onder = /<g id="onderschrift" transform="translate\([\d.]+ ([\d.]+)\)/.exec(film.at(-1).svg);
  assert.ok(onder && Number(onder[1]) < 240 && groep(film.at(-1).svg, 'onderschrift').includes('>DAAR</text>'), 'het onderschrift boven');
  assert.deepEqual(film, sceneFilm({ scene: vakScene({ tekening: omlaag, tekstplek: 'vrij' }), woorden: 'hallo daar', zaad: 'band' }));
});

test('stempel en grapwoorden op een tekening: hooguit 45 % breed, in de hoek weg van het grootste bewegende deel en het tekstvak', () => {
  const groot = beweegDelen(NIEUWS).sort((a, b) => b.scherm.grootte - a.scherm.grootte)[0];
  const deel = { x0: groot.scherm.cx - groot.scherm.grootte / 2, x1: groot.scherm.cx + groot.scherm.grootte / 2, y0: groot.scherm.cy - groot.scherm.grootte / 2, y1: groot.scherm.cy + groot.scherm.grootte / 2 };
  const raakt = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const vak = { x0: VAK.x, y0: VAK.y, x1: VAK.x + VAK.breedte, y1: VAK.y + VAK.hoogte };
  // K.O., explosie en omvallen gelden alleen op een tekening zonder tekstvak (zie de volgende test): meet ze
  // daar, met de band als tekst.
  const zonderVak = schoonTekening(NIEUWS.replace(' id="tekstvak"', ''));
  for (const [grap, id, grapTekst] of [['stempel', 'stempel', 'AFGEKEURD'], ['stempel', 'stempel', 'NEE!'], ['stempel', 'stempel', ''], ['ko', 'grapwoord', ''], ['explosie', 'grapwoord', ''], ['omvallen', 'grapwoord', '']]) {
    for (const letter of ['anton', 'pixel']) {
      const metVak = !['ko', 'explosie', 'omvallen'].includes(grap);
      const film = sceneFilm({ scene: vakScene({ letter, grapTekst, grap: { soort: grap, teken: '🍟' }, ...(metVak ? {} : { tekening: zonderVak, tekstplek: 'boven' }) }), woorden: 'dit gaat in de notulen', zaad: 'hoek' });
      let gezien = 0;
      for (const b of film.slice(-11)) {
        const stuk = groep(b.svg, id);
        if (!stuk) continue;
        // Een grapwoord staat in de scène (in de schok): meet het met de schok erbij.
        const schok = id === 'grapwoord' ? (/<g transform="translate\((-?[\d.]+) (-?[\d.]+)\)"><g transform="translate\(240 205\)/.exec(b.svg) || []) : [];
        const inkt = inktVak(schok[1] ? `<g transform="translate(${schok[1]} ${schok[2]})">${stuk}</g>` : stuk, letter);
        if (!inkt) continue;
        gezien++;
        assert.ok(inkt.x1 - inkt.x0 <= 0.45 * W, `${grap}/${letter}/${grapTekst}: ${inkt.x1 - inkt.x0} px breed`);
        assert.ok(!raakt(inkt, deel), `${grap}/${letter}/${grapTekst}: over het grootste bewegende deel ${JSON.stringify(inkt)} ${JSON.stringify(deel)}`);
        if (metVak) assert.ok(!raakt(inkt, vak), `${grap}/${letter}/${grapTekst}: over het tekstvak ${JSON.stringify(inkt)}`);
        const onder = groep(b.svg, 'onderschrift') && inktVak(groep(b.svg, 'onderschrift'), letter);
        if (onder) assert.ok(!raakt(inkt, onder), `${grap}/${letter}/${grapTekst}: over het onderschrift ${JSON.stringify(inkt)} ${JSON.stringify(onder)}`);
        else assert.ok(inkt.y0 > 150, `${grap}/${letter}: niet in de band bovenin ${JSON.stringify(inkt)}`);
      }
      assert.ok(gezien >= 2, `${grap}/${letter}: de ${id} komt in beeld (${gezien})`);
    }
  }
  // Een gewone scène (geen tekening) stempelt zoals altijd: groot in het midden.
  const gewoon = sceneFilm({ scene: { ...dekkingsreeks()[0].scene, grap: { soort: 'stempel' }, grapTekst: 'NEE!' }, woorden: 'akkoord', zaad: 'a' });
  assert.match(gewoon.at(-1).svg, /<g id="stempel" transform="translate\(240 228\)/);
});

test('tekstvak: een grap die de tekening wegblaast, kantelt, bedekt, bestrooit of inzoomt, wordt een veilige grap', () => {
  // Veilig: de stempel (op een vrije plek) en de flits. De film is dan precies die van zo'n grap. De camera
  // niet: die eindigt op een close-up van het gezicht, en de zin in het vak valt dan buiten beeld.
  const veilig = ['stempel', 'flits'];
  const zin = 'wie heeft mijn bitterbal opgegeten';
  const film = (grap, zaad) => sceneFilm({ scene: vakScene({ grap: { soort: grap, teken: '🍟' }, grapTekst: '' }), woorden: zin, zaad });
  const gekozen = new Set();
  for (const grap of ['wegvliegen', 'omvallen', 'explosie', 'ko', 'regen', 'laserogen', 'inzoomen']) {
    for (const zaad of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const f = film(grap, zaad);
      const als = veilig.find((v) => JSON.stringify(film(v, zaad)) === JSON.stringify(f));
      assert.ok(als, `${grap}/${zaad}: de film van een veilige grap`);
      gekozen.add(als);
    }
  }
  assert.ok(gekozen.size >= 2, `het zaad kiest de vervanger (${[...gekozen]})`);
  // De veilige grappen zelf blijven, en zonder tekstvak (de band) blijft ook een explosie gewoon.
  for (const v of veilig) assert.match(film(v, 'a').slice(-11).map((b) => b.svg).join(''), v === 'stempel' ? /<g id="stempel"/ : /./);
  const zonderVak = schoonTekening(NIEUWS.replace(' id="tekstvak"', ''));
  const boem = sceneFilm({ scene: vakScene({ tekening: zonderVak, grap: { soort: 'explosie', teken: '🍟' } }), woorden: 'hallo', zaad: 'a' });
  assert.match(boem.slice(-11).map((b) => b.svg).join(''), />BOEM!<\/text>/);
  // Met een tekstvak staat het laatste woord in elk beeld van het slot in beeld: de tekening schaalt nooit op.
  for (const zaad of ['a', 'b', 'c']) {
    const slot = film('inzoomen', zaad).slice(-11);
    assert.ok(slot.every((b) => (groep(b.svg, 'onderschrift') || '').includes('>OPGEGETEN</text>')), `${zaad}: het laatste woord staat in beeld`);
    assert.ok(slot.every((b) => !/scale\((1\.[3-9]|2)/.test(b.svg.slice(0, b.svg.indexOf('<svg id="tekening"')))), `${zaad}: geen zoom`);
  }
});

test('tekstvak: geen laag die bij het inzoomen ver buiten beeld valt (resvg 2.6 breekt dan het proces af)', () => {
  // Een doorschijnende schaduw onderin en het tekstvak bovenin; de camera zoomt in op de hoofdrol en de
  // schaduw valt verder dan 2× het doek buiten beeld. Met opacity (of een clipPath om de tekst) is dat in
  // resvg 2.6 een laag die het niet kan plaatsen: een Rust-panic die het proces afbreekt. Daarom in een
  // apart proces, zodat een terugval de testrun niet meeneemt.
  // Op een tekening met tekstvak zoomt de camera niet meer in (zie hierboven); zonder vak (de band) wel.
  const svg = schoonTekening(NIEUWS.replace('<rect id="tekstvak" x="20" y="340" width="440" height="110" fill="#ffffff"/>',
    '<rect x="35" y="15" width="410" height="95" fill="#f4ecd8"/>')
    .replace('<g id="beweeg-wiebel-1">', '<g id="beweeg-wiebel-1"><ellipse cx="140" cy="445" rx="65" ry="15" fill="#1c0b02" opacity="0.4"/>'));
  assert.equal(tekstVak(svg), null);
  const scene = vakScene({ tekening: svg, letter: 'vt323', grap: { soort: 'inzoomen', teken: '🍟' } });
  const film = sceneFilm({ scene, woorden: 'wie heeft mijn bitterbal opgegeten', zaad: 'zoom' });
  for (const b of film) {
    const tekening = b.svg.slice(b.svg.indexOf('<svg id="tekening"'));
    assert.doesNotMatch(tekening.slice(0, tekening.indexOf('</svg>')), /\s(opacity|clip-path|mask|filter)=/, 'niets in de tekening maakt een laag');
  }
  const kind = require('node:child_process').spawnSync(process.execPath, ['-e', `
    const { maakSceneGif } = require(${JSON.stringify(require.resolve('./scenebeeld.js'))});
    maakSceneGif(JSON.parse(process.argv[1]), 'wie heeft mijn bitterbal opgegeten', { zaad: 'zoom' }).then((g) => process.stdout.write(String(g.buf.length)));
  `, JSON.stringify(scene)], { encoding: 'utf8', timeout: 60000 });
  assert.equal(kind.signal, null, `resvg brak af: ${kind.stderr.slice(0, 300)}`);
  assert.equal(kind.status, 0, kind.stderr.slice(0, 300));
  assert.ok(Number(kind.stdout) > 1000);
});

test('tekstvak-scène: de GIF is 128 px, eindeloos, onder de grens en de 10 s', async () => {
  for (const [zin, grap] of [['wie heeft mijn bitterbal opgegeten', 'stempel'], ['WWWWWWWWWWWWWW MMMMMMMMMMMMMM', 'explosie'], ['JA', 'inzoomen']]) {
    const g = await maakSceneGif(vakScene({ grap: { soort: grap, teken: '🍟' }, grapTekst: 'OPGEGETEN' }), zin, { zaad: 'vak', toeval: 'ab12cd34' });
    const info = gifInfo(g.buf);
    assert.equal(info.breedte, 128);
    assert.equal(info.lus, 0);
    assert.ok(info.bytes < EMOJI_MAX_BYTES, `${grap}: ${info.bytes} bytes`);
    assert.ok(info.duurMs < 10_000, `${grap}: ${info.duurMs} ms`);
  }
});

// ── Herziening 8: groot genoeg voor een emoji ─────────────────────────────────
// Als emoji staat de GIF op 22 à 32 pt (44 à 64 px op een retina-scherm). Dan is alleen een woord te lezen
// dat het beeld vult: elk woord zo groot als in de handgemaakte stijlen, over de tekening heen, en aan het eind
// het laatste woord groot in plaats van de hele zin.

const maatVan = (svg, woord) => Math.max(0, ...[...svg.matchAll(new RegExp(`font-size="([\\d.]+)"[^>]*>${esc(woord)}</text>`, 'g'))].map((m) => Number(m[1])));
// De inkt van een woord in een beeld (zijn schaduw, rand en vulling), zonder de kanteling.
const woordInkt = (svg, woord, letter = 'anton') => inktVak([...svg.matchAll(new RegExp(`<text [^>]*>${esc(woord)}</text>`, 'g'))].map((m) => m[0]).join(''), letter);
const SOORTEN = (letter = 'anton') => [['band onder', tekeningScene({ tekstplek: 'onder', letter })], ['band boven', tekeningScene({ tekstplek: 'boven', letter })], ['tekstvak', vakScene({ letter })]];

test('emoji-formaat: in een tekening-scène staat elk woord groot in beeld en binnen het beeld, met en zonder tekstvak', () => {
  for (const letter of ['anton', 'pixel', 'comic']) for (const [soort, scene] of SOORTEN(letter)) {
    const naam = `${soort}/${letter}`;
    for (const zin of ['dit weekend gaan we loco', 'frituurmeester zegt nee']) {
      const film = sceneFilm({ scene, woorden: zin, zaad: 'groot' });
      for (const w of normaliseerWoorden(zin)) {
        const beeld = film.reduce((a, b) => (maatVan(b.svg, w) > maatVan(a.svg, w) ? b : a));
        const inkt = woordInkt(beeld.svg, w, letter);
        assert.ok(inkt, `${naam}: ${w} staat in beeld`);
        const hoog = inkt.y1 - inkt.y0, breed = inkt.x1 - inkt.x0;
        assert.ok(hoog >= 0.28 * H || breed >= 0.7 * W, `${naam}: ${w} is ${breed}×${hoog} px van ${W}`);
        assert.ok(inkt.x0 >= 2 && inkt.y0 >= 2 && inkt.x1 <= W - 2 && inkt.y1 <= H - 2, `${naam}: ${w} valt buiten beeld ${JSON.stringify(inkt)}`);
        if (soort === 'tekstvak') {
          const midden = (inkt.y0 + inkt.y1) / 2;
          assert.ok(midden >= VAK.y && midden <= VAK.y + VAK.hoogte, `${naam}: ${w} staat op het tekstvak (midden ${midden})`);
        }
      }
    }
  }
});

test('emoji-formaat: nergens de hele zin; aan het eind het laatste woord groot', () => {
  for (const [naam, scene] of SOORTEN()) {
    const film = sceneFilm({ scene, woorden: 'dit weekend gaan we loco', zaad: 'slot' });
    assert.ok(film.every((b) => !/<text [^>]*>[^<]* [^<]*<\/text>/.test(b.svg)), `${naam}: geen regel met meer woorden`);
    const slot = film.at(-1).svg;
    for (const w of ['DIT', 'WEEKEND', 'GAAN', 'WE']) assert.ok(!slot.includes(`>${w}</text>`), `${naam}: ${w} staat niet meer in het slot`);
    const inkt = inktVak(groep(slot, 'onderschrift') || '');
    assert.ok(inkt && inkt.y1 - inkt.y0 >= 0.28 * H && inkt.y0 >= 2 && inkt.y1 <= H - 2, `${naam}: het laatste woord groot en in beeld in het slot ${JSON.stringify(inkt)}`);
  }
});
