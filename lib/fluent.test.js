'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Resvg } = require('@resvg/resvg-js');
const fluent = require('./fluent');

test('heeftFiguur kent gewone emoji en ZWJ-reeksen', () => {
  assert.strictEqual(fluent.heeftFiguur('🔥'), true);
  assert.strictEqual(fluent.heeftFiguur('👨‍💼'), true);
});

test('heeftFiguur en figuurInfo weigeren rommel', () => {
  for (const x of ['x', '', null, undefined, 42]) {
    assert.strictEqual(fluent.heeftFiguur(x), false);
    assert.strictEqual(fluent.figuurInfo(x), null);
    assert.strictEqual(fluent.figuurSvg(x, { x: 0, y: 0, maat: 10, id: 'a' }), null);
  }
});

test('FE0F en huidtint vallen weg uit de sleutel', () => {
  assert.strictEqual(fluent.sleutelVan('❤️'), fluent.sleutelVan('❤'));
  assert.strictEqual(fluent.sleutelVan('👍🏽'), fluent.sleutelVan('👍'));
  assert.strictEqual(fluent.sleutelVan('🔥'), '1f525');
  assert.strictEqual(fluent.sleutelVan('👨‍💼'), '1f468-200d-1f4bc');
  assert.strictEqual(fluent.heeftFiguur('❤'), true);
  assert.strictEqual(fluent.heeftFiguur('👍🏽'), true);
});

test('figuurInfo geeft naam en groep', () => {
  const info = fluent.figuurInfo('🔥');
  assert.strictEqual(info.naam, 'fire');
  assert.ok(info.groep);
});

test('figuurSvg: positie en maat', () => {
  const a = fluent.figuurSvg('🔥', { x: 1, y: 2, maat: 30, id: 'f1' });
  assert.match(a, /^<svg [^>]*x="1" y="2" width="30" height="30"/);
});

test('twee figuren met id\'s in één document: geen dubbele id en elke verwijzing klopt', () => {
  const teken = (k) => String.fromCodePoint(...k.split('-').map((h) => parseInt(h, 16)));
  const a = fluent.figuurSvg(teken('1f362'), { x: 0, y: 0, maat: 30, id: 'f1' });
  const b = fluent.figuurSvg(teken('1f362'), { x: 40, y: 0, maat: 30, id: 'f2' });
  const c = fluent.figuurSvg(teken('1f4ce'), { x: 80, y: 0, maat: 30, id: 'f3' });
  const doc = a + b + c;
  const ids = [...doc.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 3, 'figuren hebben id\'s');
  assert.strictEqual(new Set(ids).size, ids.length);
  const refs = [...doc.matchAll(/(?:url\(#|href="#)([^")]+)/g)].map((m) => m[1]);
  assert.ok(refs.length >= 1, 'er zijn verwijzingen');
  for (const r of refs) assert.ok(ids.includes(r), r);
});

test('figuurSvg schrijft alle verwijzingsvormen om', () => {
  const svg = fluent._prefixIds(
    '<svg viewBox="0 0 32 32"><defs><clipPath id="c"><rect/></clipPath><linearGradient id="g"/></defs>' +
    '<g clip-path="url(#c)" fill="url( #g )"/><use href="#c"/><use xlink:href="#g"/></svg>', 'p_');
  assert.match(svg, /id="p_c"/);
  assert.match(svg, /id="p_g"/);
  assert.match(svg, /clip-path="url\(#p_c\)"/);
  assert.match(svg, /fill="url\(#p_g\)"/);
  assert.match(svg, /href="#p_c"/);
  assert.match(svg, /xlink:href="#p_g"/);
});

test('figuurSvg draait de figuur om het midden bij hoek', () => {
  const s = fluent.figuurSvg('🔥', { x: 10, y: 10, maat: 20, hoek: 15, id: 'r' });
  assert.match(s, /rotate\(15 20 20\)/);
});

test('een figuur rendert via resvg met zichtbare pixels', () => {
  const frag = fluent.figuurSvg('🔥', { x: 0, y: 0, maat: 64, id: 'a' });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">${frag}</svg>`;
  const px = new Resvg(svg, { fitTo: { mode: 'width', value: 64 } }).render().pixels;
  let zichtbaar = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) zichtbaar++;
  assert.ok(zichtbaar > 200, `zichtbaar: ${zichtbaar}`);
});

test('ALLE_SLEUTELS is de volledige set', () => {
  assert.ok(fluent.ALLE_SLEUTELS.length >= 1500);
});

test('cijfer-keycaps, # en © worden gevonden', () => {
  for (const t of ['1️⃣', '#️⃣', '*️⃣', '0️⃣', '©', '©️', '®']) assert.strictEqual(fluent.heeftFiguur(t), true, t);
});

test('elke sleutel doet de ronde sleutel -> teken -> sleutel', () => {
  for (const k of fluent.ALLE_SLEUTELS) {
    const t = String.fromCodePoint(...k.split('-').map((h) => parseInt(h, 16)));
    assert.strictEqual(fluent.sleutelVan(t), k);
  }
});

test('de root fill="none" blijft behouden (stroke-only vormen worden niet zwart)', () => {
  const frag = fluent.figuurSvg('\u{1f6d7}', { x: 0, y: 0, maat: 64, id: 'a' });
  assert.match(frag, /^<svg [^>]*fill="none"/);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">${frag}</svg>`;
  const { pixels, width } = (() => { const r = new Resvg(svg).render(); return { pixels: r.pixels, width: r.width }; })();
  let zwart = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 250 && pixels[i] < 20 && pixels[i + 1] < 20 && pixels[i + 2] < 20) zwart++;
  assert.ok(width === 64 && zwart < 20, `ondoorzichtig zwart: ${zwart}`);
});

test('figuurSvg gooit nooit bij vreemde opties', () => {
  for (const o of [null, 5, 'tekst', true, [], () => 1]) {
    assert.doesNotThrow(() => fluent.figuurSvg('🔥', o));
    assert.match(fluent.figuurSvg('🔥', o), /^<svg /);
  }
});

// M7: zonder assets/fluent start de bot toch. De module staat in een kale map zonder assets: laden lukt,
// er is dan geen enkele figuur, en de waarschuwing komt één keer.
test('zonder assets/fluent: laden lukt, geen figuren, één waarschuwing', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { execFileSync } = require('child_process');
  const kaal = fs.mkdtempSync(path.join(os.tmpdir(), 'fluent-kaal-'));
  try {
    fs.mkdirSync(path.join(kaal, 'lib'));
    fs.copyFileSync(path.join(__dirname, 'fluent.js'), path.join(kaal, 'lib', 'fluent.js'));
    const script = `const w = []; console.warn = (...a) => w.push(a.join(' '));
      const f = require(${JSON.stringify(path.join(kaal, 'lib', 'fluent.js'))});
      const uit = { vuur: f.heeftFiguur('🔥'), nogmaals: f.heeftFiguur('👍'), info: f.figuurInfo('🔥'), svg: f.figuurSvg('🔥', {}), sleutels: f.ALLE_SLEUTELS.length, waarschuwingen: w.length };
      process.stdout.write(JSON.stringify(uit));`;
    const uit = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
    assert.deepStrictEqual(uit, { vuur: false, nogmaals: false, info: null, svg: null, sleutels: 0, waarschuwingen: 1 });
  } finally {
    fs.rmSync(kaal, { recursive: true, force: true });
  }
});
