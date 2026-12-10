// Tests voor de tekenaar van de Meme van de Dag: elk genre is geldige SVG, het tempo klopt (woord
// voor woord, tien grapbeelden, een slot van 300 tot 900 ms, samen onder de tien seconden) en de
// GIF's blijven binnen de maten van Slack. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const B = require('./memebeeld.js');

const ZIN = 'IK DACHT DAT HET VRIJDAG WAS';

test('elk genre heeft een naam, een eigen lettertype en een tempo', () => {
  const sleutels = Object.keys(B.GENRES);
  assert.equal(sleutels.length, 8);
  for (const [sleutel, G] of Object.entries(B.GENRES)) {
    assert.ok(G.naam && G.naam.length > 10, `${sleutel}: naam`);
    assert.ok(B.LETTERS[G.font], `${sleutel}: lettertype`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'fonts', B.LETTERS[G.font].bestand)), `${sleutel}: lettertypebestand in fonts/`);
    assert.ok(G.tempo.slot >= 300 && G.tempo.slot <= 900, `${sleutel}: slot ${G.tempo.slot}`);
  }
  assert.ok(new Set(Object.values(B.GENRES).map(G => G.font)).size >= 7, 'bijna elk genre een eigen letter');
});

test('elk genre: geldige SVG, woord voor woord, tien grapbeelden, onder de tien seconden', () => {
  const { Resvg } = require('@resvg/resvg-js');
  for (const genre of Object.keys(B.GENRES)) {
    for (const woorden of [ZIN, 'NOU MOOI', 'EEN TWEE DRIE VIER VIJF ZES ZEVEN ACHT']) {
      const film = B.memeFilm({ genre, woorden, zaad: 'test', datum: '07-12-2026 15:30' });
      const aantal = B.normaliseerWoorden(woorden).length;
      assert.equal(film.length, aantal * 4 + B.GRAP_BEELDEN + 1, `${genre}: beelden`);
      const totaal = film.reduce((a, b) => a + b.ms, 0);
      assert.ok(totaal < 10_000, `${genre}: ${totaal} ms`);
      assert.ok(film.at(-1).ms >= 300 && film.at(-1).ms <= 900, `${genre}: slot`);
      for (const b of film) {
        assert.ok(b.ms > 0, `${genre}: duur`);
        assert.match(b.svg, /^<svg[^>]+viewBox="0 0 480 480"/, `${genre}: svg`);
        assert.ok(!/NaN|undefined/.test(b.svg), `${genre}: geen NaN of undefined`);
      }
      // Eén beeld per fase echt renderen: de SVG moet door resvg heen.
      for (const b of [film[0], film[aantal * 4 + 3], film.at(-1)]) {
        const r = new Resvg(b.svg, { font: { loadSystemFonts: false }, fitTo: { mode: 'width', value: 120 } }).render();
        assert.equal(r.width, 120);
      }
    }
  }
});

test('elk genre zet het huidige woord in beeld', () => {
  for (const genre of Object.keys(B.GENRES)) {
    const film = B.memeFilm({ genre, woorden: 'KROKET VRIJDAG', zaad: 'x' });
    assert.ok(film[3].svg.includes('KROKET'), `${genre}: eerste woord`);
    assert.ok(film[7].svg.includes('VRIJDAG'), `${genre}: tweede woord`);
  }
});

test('memeFilm: vast per zaad, onbekend genre wordt WordArt, lege tekst is een fout', () => {
  const a = B.memeFilm({ genre: 'soap', woorden: ZIN, zaad: 'z' });
  const b = B.memeFilm({ genre: 'soap', woorden: ZIN, zaad: 'z' });
  assert.deepEqual(a, b);
  const onbekend = B.memeFilm({ genre: 'bestaatniet', woorden: ZIN });
  const wordart = B.memeFilm({ genre: 'wordart', woorden: ZIN });
  assert.deepEqual(onbekend, wordart);
  assert.throws(() => B.memeFilm({ genre: 'soap', woorden: '?!' }), /geen woorden/);
});

test('normaliseerWoorden: hooguit acht woorden van hooguit veertien letters', () => {
  assert.deepEqual(B.normaliseerWoorden('Café crème'), ['CAFE', 'CREME']);
  assert.equal(B.normaliseerWoorden('a b c d e f g h i j').length, B.MAX_WOORDEN);
  assert.ok(B.normaliseerWoorden('ONVOORSTELBAARLANGWOORDHIER')[0].length <= B.MAX_LETTERS);
});

test('maakMemeGif: kanaal-GIF van 480 px onder 2 MB en emoji van 128 px onder 128 KB, allebei in een lus', async () => {
  const kanaal = await B.maakMemeGif(B.memeFilm({ genre: 'foutmelding', woorden: ZIN, zaad: 't' }), { genre: 'foutmelding' });
  const ki = B.gifInfo(kanaal.buf);
  assert.equal(ki.breedte, 480);
  assert.ok(ki.bytes < 2 * 1024 * 1024);
  assert.equal(ki.lus, 0);
  assert.ok(ki.duurMs < 10_000 && ki.duurMs > 3000, `duur ${ki.duurMs}`);
  assert.equal(ki.beelden, kanaal.beelden);
  const film = B.memeFilm({ genre: 'gameover', woorden: ZIN, zaad: 't', formaat: 'emoji' });
  const emoji = await B.maakMemeGif(film, { genre: 'gameover', breedte: 128, maxBytes: 128 * 1024 });
  const ei = B.gifInfo(emoji.buf);
  assert.equal(ei.breedte, 128);
  assert.equal(ei.hoogte, 128);
  assert.ok(ei.bytes < 128 * 1024);
});

test('maakMemeGif: te groot wordt eerst kleiner en anders een fout', async () => {
  const film = B.memeFilm({ genre: 'wordart', woorden: ZIN, zaad: 't', formaat: 'emoji' });
  const klein = await B.maakMemeGif(film, { genre: 'wordart', breedte: 128, maxBytes: 20 * 1024 });
  assert.ok(klein.bytes <= 20 * 1024);
  assert.ok(klein.kleuren < 256 || klein.uitgedund, 'minder kleuren of minder beelden');
  await assert.rejects(B.maakMemeGif(film, { genre: 'wordart', breedte: 128, maxBytes: 500 }), /te groot/);
});

test('gifInfo: geen GIF geeft null', () => {
  assert.equal(B.gifInfo(Buffer.from('geen gif')), null);
  assert.equal(B.gifInfo(null), null);
});
