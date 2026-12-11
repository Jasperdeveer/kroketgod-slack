// Tests voor de tien formats van de Emojigieterij (lib/emojiformats.js): elk format geeft een emoji-GIF
// binnen de maten van Slack, elk woord staat in beeld, het toeval telt mee, en de twaalf genres van
// lib/memebeeld.js blijven byte voor byte wat ze waren. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { FORMATS, formatFilm, pas } = require('./emojiformats.js');
const { GENRES, LETTERS, GRAP_BEELDEN, memeFilm, maakMemeGif, gifInfo, normaliseerWoorden, esc } = require('./memebeeld.js');
const { sceneFilm, maakSceneGif } = require('./scenebeeld.js');
const { leesRegie } = require('./regisseur.js');
const { heeftFiguur } = require('./fluent.js');

const SLEUTELS = ['weerbericht', 'chat', 'match', 'tvshop', 'scorebord', 'wanted', 'kassabon', 'horoscoop', 'filmposter', 'rechtbank'];
const KORT = 'wat nou weer';
const LANG = 'frituurmeester zegt nee tegen bitterbal'; // 5 woorden, 39 tekens: de langste woorden
const ZES = 'ik wil nu een kroket hoor';               // 6 woorden: de meeste beelden
const VEERTIEN = ['FRITUURMEESTER', 'KROKETTENKONIN', 'BITTERBALLEN!!', 'MMMMMMMMMMMMMM', 'WWWWWWWWWWWWWW', '12345678901234'];

const lettertype = (sleutel) => FORMATS[sleutel].font;
const families = (svg) => [...svg.matchAll(/font-family="([^"]+)"/g)].map((m) => m[1]);

test('FORMATS: de tien formats, elk in de vorm van een genre', () => {
  assert.deepEqual(Object.keys(FORMATS), SLEUTELS);
  for (const [sleutel, F] of Object.entries(FORMATS)) {
    assert.ok(typeof F.naam === 'string' && F.naam.length > 20, `${sleutel}: naam`);
    assert.ok(Object.hasOwn(LETTERS, F.font), `${sleutel}: letter uit LETTERS`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'fonts', LETTERS[F.font].bestand)), `${sleutel}: lettertype in fonts/`);
    assert.equal(typeof F.teken, 'function', sleutel);
    assert.equal(F.alleenEmoji, true, sleutel);
    for (const k of ['woord', 'grap', 'slot']) assert.ok(Number.isInteger(F.tempo[k]) && F.tempo[k] > 0, `${sleutel}: tempo.${k}`);
    assert.ok(F.tempo.slot >= 300 && F.tempo.slot <= 900, `${sleutel}: slot ${F.tempo.slot}`);
    assert.equal(Object.hasOwn(GENRES, sleutel), false, `${sleutel} is geen genre`);
  }
  assert.ok(Object.isFrozen(FORMATS));
});

test('samen gebruiken de tien formats minstens 5 verschillende letters', () => {
  assert.ok(new Set(Object.values(FORMATS).map((F) => F.font)).size >= 5);
});

test('elk format tekent alleen met zijn eigen letter en DejaVu (maakMemeGif laadt alleen die)', () => {
  for (const sleutel of SLEUTELS) {
    const mag = new Set([LETTERS[lettertype(sleutel)].familie, 'DejaVu Sans']);
    for (const zin of [KORT, ZES]) {
      for (const b of formatFilm({ format: sleutel, woorden: zin, zaad: 'letters' })) {
        for (const fam of families(b.svg)) assert.ok(mag.has(fam), `${sleutel}: ${fam}`);
      }
    }
  }
});

test('per format: een GIF van 128 px, eindeloos, < 120.000 bytes, < 10 s, op 256 kleuren', async () => {
  const gevallen = SLEUTELS.flatMap((sleutel) => [KORT, LANG, ZES].map((zin) => ({ sleutel, zin })));
  const gifs = await Promise.all(gevallen.map(({ sleutel, zin }) =>
    maakMemeGif(formatFilm({ format: sleutel, woorden: zin, zaad: zin, toeval: 'ab12cd34' }), { font: lettertype(sleutel), breedte: 128, maxBytes: 120_000 })));
  gifs.forEach((g, i) => {
    const wat = `${gevallen[i].sleutel} "${gevallen[i].zin}"`;
    const info = gifInfo(g.buf);
    assert.ok(info, `${wat}: geldige GIF`);
    assert.equal(info.breedte, 128, wat);
    assert.equal(info.hoogte, 128, wat);
    assert.equal(info.lus, 0, `${wat}: eindeloos`);
    assert.ok(info.bytes < 120_000, `${wat}: ${info.bytes} bytes`);
    assert.ok(info.duurMs < 10_000, `${wat}: ${info.duurMs} ms`);
    assert.equal(g.kleuren, 256, `${wat}: ${g.kleuren} kleuren`);
  });
});

test('de film: woord voor woord, tien grapbeelden en een slot, korter dan 9,5 s, en de grap is echt anders', () => {
  for (const sleutel of SLEUTELS) {
    for (const zin of [KORT, ZES]) {
      const film = formatFilm({ format: sleutel, woorden: zin, zaad: 'film' });
      const n = normaliseerWoorden(zin).length;
      assert.equal(film.length, n * 3 + GRAP_BEELDEN + 1, `${sleutel}: beelden`);
      assert.ok(film.reduce((a, b) => a + b.ms, 0) <= 9500, `${sleutel}: duur`);
      for (const b of film) {
        assert.ok(Number.isInteger(b.ms) && b.ms > 0, `${sleutel}: ms`);
        assert.match(b.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="480" height="480"/, `${sleutel}: svg`);
        assert.ok(!/NaN|undefined|Infinity|\[object/.test(b.svg), `${sleutel}: geen NaN of undefined`);
      }
      // Elk woord staat in beeld, als eigen tekst.
      for (const w of normaliseerWoorden(zin)) assert.ok(film.some((b) => b.svg.includes(`>${esc(w)}</text>`)), `${sleutel}: ${w}`);
      // De grap: het slot is niet het laatste woordbeeld, en de grap heeft minstens vier verschillende beelden.
      const grap = film.slice(n * 3);
      assert.notEqual(film.at(-1).svg, film[n * 3 - 1].svg, `${sleutel}: slot`);
      assert.ok(new Set(grap.map((b) => b.svg)).size >= 4, `${sleutel}: grap beweegt`);
    }
  }
});

test('een woord van 1 letter en zes woorden van 14 tekens gooien niet en renderen', () => {
  const { Resvg } = require('@resvg/resvg-js');
  const { lettertypenVoor } = require('./memebeeld.js');
  for (const sleutel of SLEUTELS) {
    for (const zin of ['x', VEERTIEN.join(' '), '16:00 !?']) {
      const film = formatFilm({ format: sleutel, woorden: zin, zaad: 'grens', toeval: 'ff' });
      const n = normaliseerWoorden(zin).length;
      assert.equal(film.length, n * 3 + GRAP_BEELDEN + 1, `${sleutel} "${zin}"`);
      for (const b of film) assert.ok(!/NaN|undefined|Infinity/.test(b.svg), `${sleutel} "${zin}"`);
      for (const b of [film[2], film[n * 3 - 1], film[n * 3 + 3], film.at(-1)]) {
        const r = new Resvg(b.svg, { font: lettertypenVoor('wordart', lettertype(sleutel)), fitTo: { mode: 'width', value: 128 } }).render();
        assert.equal(r.width, 128);
      }
    }
  }
});

test('pas: een woord past in zijn vak, smaller geknepen tot de grens en dan pas kleiner', () => {
  for (const font of Object.keys(LETTERS)) {
    for (const w of ['X', 'KROKET', ...VEERTIEN]) {
      const { maat, knijp } = pas(w, font, 400, 100);
      assert.ok(knijp >= 0.7 && knijp <= 1, `${font} ${w}: knijp ${knijp}`);
      assert.ok([...w].length * LETTERS[font].breedte * maat * knijp <= 400 + 1e-6, `${font} ${w}: te breed`);
      assert.ok(LETTERS[font].kap * maat <= 100 + 1e-6, `${font} ${w}: te hoog`);
    }
  }
  // Een kort woord krijgt de volle hoogte, zonder knijpen.
  assert.deepEqual(pas('JA', 'anton', 400, 100), { maat: 100 / LETTERS.anton.kap, knijp: 1 });
  assert.equal(pas('MMMMMMMMMMMMMM', 'pixel', 380, 108, 0.5).knijp, 0.5);
});

test('dezelfde zin met een ander toeval geeft een andere emoji, hetzelfde toeval dezelfde', () => {
  for (const sleutel of SLEUTELS) {
    const a = formatFilm({ format: sleutel, woorden: KORT, zaad: KORT, toeval: '0000aaaa' });
    assert.deepEqual(formatFilm({ format: sleutel, woorden: KORT, zaad: KORT, toeval: '0000aaaa' }), a, sleutel);
    const anders = ['1111bbbb', '2222cccc', '3333dddd'].some((t) => JSON.stringify(formatFilm({ format: sleutel, woorden: KORT, zaad: KORT, toeval: t })) !== JSON.stringify(a));
    assert.ok(anders, `${sleutel}: het toeval doet iets`);
  }
});

test('formatFilm: een onbekend format wordt het weerbericht, lege tekst is een fout', () => {
  assert.deepEqual(formatFilm({ format: 'bestaatniet', woorden: KORT, zaad: 'z' }), formatFilm({ format: 'weerbericht', woorden: KORT, zaad: 'z' }));
  assert.deepEqual(formatFilm({ format: '__proto__', woorden: KORT, zaad: 'z' }), formatFilm({ format: 'weerbericht', woorden: KORT, zaad: 'z' }));
  assert.throws(() => formatFilm({ format: 'chat', woorden: '!!! ...', zaad: 'z' }), /geen woorden/);
});

test('geen merknamen in beeld', () => {
  const MERKEN = /whatsapp|tinder|bumble|telegram|signal|netflix|hbo|disney|marvel|fifa|uefa|ajax|psv|feyenoord|rtl ?\d|albert heijn|jumbo|lidl|aldi|febo|mcdonald|burger king|kfc|apple|iphone|samsung|google|facebook|instagram|tiktok|snapchat|messenger/i;
  for (const sleutel of SLEUTELS) {
    for (const t of ['aa', 'bb', 'cc', 'dd', 'ee', 'ff']) {
      const tekst = formatFilm({ format: sleutel, woorden: 'kroket', zaad: 'merk', toeval: t })
        .map((b) => [...b.svg.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1]).join(' ')).join(' ');
      assert.equal(MERKEN.test(tekst), false, `${sleutel}: ${tekst.match(MERKEN)}`);
    }
  }
});

// ── Aansluiting: memeFilm met een definitie, de scènetekenaar ───────────────

test('memeFilm({ definitie }): tekent met de definitie en laat de genres met rust', () => {
  const nep = { naam: 'nep', font: 'anton', tempo: { woord: 400, grap: 80, slot: 500 }, teken: (s) => `<svg>${s.fase}${s.i ?? s.k}</svg>` };
  const film = memeFilm({ genre: 'nep', definitie: nep, woorden: 'een twee', zaad: 'x', formaat: 'emoji' });
  assert.equal(film.length, 2 * 3 + GRAP_BEELDEN + 1);
  assert.equal(film[0].svg, '<svg>woord0</svg>');
  assert.equal(film.at(-1).svg, '<svg>slotundefined</svg>');
  assert.equal(film.at(-1).ms, 500);
  // Een definitie zonder teken of tempo telt niet: dan het genre, zoals altijd.
  for (const kapot of [{}, { teken: 'nee', tempo: {} }, { teken: () => '' }, null]) {
    assert.deepEqual(memeFilm({ genre: 'neon', definitie: kapot, woorden: 'een twee', zaad: 'x' }), memeFilm({ genre: 'neon', woorden: 'een twee', zaad: 'x' }));
  }
});

// De films van de twaalf genres, met vaste invoer, als hash. Gemeten op 1fdb944, vóór deze taak: verandert
// er één, dan raakt deze taak de Meme van de Dag of een bestaande emojistijl.
const GENRE_HASHES = {
  wordart: '8c510af79f77a413',
  foutmelding: 'ccc0cf630bfa0961',
  breakingnews: 'c71902cac96a698c',
  bewaking: 'bf788f9060cd75f6',
  vechtspel: '659b044c4ceefc9e',
  soap: 'a6801d65eaf44247',
  gameover: '790383f3bb49ddcf',
  mspaint: '1b840063207f1fd2',
  neon: '6bd04471b392fa28',
  koortsdroom: '95bb474ccc7e1ba4',
  presentatie: '69e47263a0544954',
  zonnestraal: '48249b7e3edb0380',
};

test('de twaalf genres van memebeeld blijven byte voor byte gelijk', () => {
  const zinnen = ['IK DACHT DAT HET VRIJDAG WAS', 'X', 'FRITUURMEESTER KROKETTENKONIN BITTERBALLEN!! MMMMMMMMMMMMMM WWWWWWWWWWWWWW 12345678901234', 'om 16:00 hihi'];
  assert.deepEqual(Object.keys(GENRES), Object.keys(GENRE_HASHES));
  for (const genre of Object.keys(GENRES)) {
    const h = crypto.createHash('sha256');
    for (const woorden of zinnen) for (const formaat of ['kanaal', 'emoji']) {
      h.update(JSON.stringify(memeFilm({ genre, woorden, zaad: 'hash|ab12cd34', datum: '07-12-2026 15:30', formaat })));
    }
    assert.equal(h.digest('hex').slice(0, 16), GENRE_HASHES[genre], genre);
  }
});

test('scenebeeld: een stijl-scène met een format gaat via FORMATS, met de letter van het format', async () => {
  for (const sleutel of SLEUTELS) {
    const scene = leesRegie(JSON.stringify({ soort: 'stijl', stijl: sleutel, idee: 'proef' }), { heeftFiguur });
    assert.equal(scene.stijl, sleutel);
    assert.deepEqual(sceneFilm({ scene, woorden: KORT, zaad: 'z1', toeval: 'ab' }), formatFilm({ format: sleutel, woorden: KORT, zaad: 'z1', toeval: 'ab' }));
    assert.deepEqual(sceneFilm({ scene, woorden: KORT, zaad: 'z1' }), formatFilm({ format: sleutel, woorden: KORT, zaad: 'z1' }));
  }
  // Via maakSceneGif (zoals index.js tekent): het lettertype van het format is geladen. Zonder dat
  // lettertype tekent resvg de tekst met DejaVu en wordt het beeld anders.
  const scene = { soort: 'stijl', stijl: 'kassabon', idee: 'proef' };
  const g = await maakSceneGif(scene, KORT, { zaad: KORT, toeval: 'ab12cd34' });
  const info = gifInfo(g.buf);
  assert.equal(info.breedte, 128);
  assert.equal(info.lus, 0);
  const eigen = await maakMemeGif(formatFilm({ format: 'kassabon', woorden: KORT, zaad: KORT, toeval: 'ab12cd34' }), { font: 'vt323', breedte: 128, maxBytes: 125_000 });
  const zonder = await maakMemeGif(formatFilm({ format: 'kassabon', woorden: KORT, zaad: KORT, toeval: 'ab12cd34' }), { font: 'anton', breedte: 128, maxBytes: 125_000 });
  assert.ok(g.buf.equals(eigen.buf), 'maakSceneGif laadt VT323');
  assert.equal(g.buf.equals(zonder.buf), false);
  // Een genre blijft een genre.
  const neon = leesRegie('{"soort":"stijl","stijl":"neon"}', { heeftFiguur });
  assert.deepEqual(sceneFilm({ scene: neon, woorden: KORT, zaad: 'z1' }), memeFilm({ genre: 'neon', woorden: KORT, zaad: 'z1', formaat: 'emoji' }));
});
