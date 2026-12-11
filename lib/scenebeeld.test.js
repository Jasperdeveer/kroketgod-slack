'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { sceneFilm, maakSceneGif, woordVak, ACHTERGRONDEN, EFFECTEN, GRAPPEN, BEWEGINGEN, PLEKKEN, STEMPELWOORDEN } = require('./scenebeeld.js');
const { memeFilm, gifInfo, normaliseerWoorden, esc, W, H } = require('./memebeeld.js');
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

test('woordVak: zes woorden van 14 tekens in pixel liggen helemaal binnen 16…464', () => {
  const woorden = ['FRITUURMEESTER', 'KROKETTENKONIN', 'BITTERBALLEN!!', 'MMMMMMMMMMMMMM', 'WWWWWWWWWWWWWW', '12345678901234'];
  for (const letter of ['pixel', ...L.letters]) {
    for (const w of woorden) {
      const v = woordVak(w, letter);
      assert.ok(v.x >= 16 && v.y >= 16, `${letter} ${w}: ${JSON.stringify(v)}`);
      assert.ok(v.x + v.breedte <= 464 && v.y + v.hoogte <= 464, `${letter} ${w}: ${JSON.stringify(v)}`);
      assert.ok(v.breedte > 300, `${letter} ${w}: een lang woord vult de breedte`);
    }
  }
  // Een kort woord is groot: de hoogte van een hoofdletter minstens 120 px van de 480.
  assert.ok(woordVak('JA', 'anton').hoogte >= 120);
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
