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

test('figuurSvg: positie, maat en geen dubbele id tussen twee figuren', () => {
  const sleutels = fluent.ALLE_SLEUTELS.filter((k) => /id="/.test(fluent._leesSvg(k) || ''));
  assert.ok(sleutels.length >= 2, 'er zijn figuren met id');
  const teken = (k) => k.split('-').map((h) => String.fromCodePoint(parseInt(h, 16))).join('');
  const a = fluent.figuurSvg(teken(sleutels[0]), { x: 1, y: 2, maat: 30, id: 'f1' });
  const b = fluent.figuurSvg(teken(sleutels[0]), { x: 40, y: 2, maat: 30, id: 'f2' });
  assert.match(a, /^<svg [^>]*x="1" y="2" width="30" height="30"/);
  const ids = [...(a + b).matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 2);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(ids.every((i) => i.startsWith('f1') || i.startsWith('f2')));
  // elke verwijzing wijst naar een bestaand id
  for (const m of (a + b).matchAll(/(?:url\(#|href="#)([^")]+)/g)) assert.ok(ids.includes(m[1]), m[1]);
});

test('figuurSvg schrijft alle verwijzingsvormen om', () => {
  const orig = fluent._leesSvg;
  const svg = fluent._prefixIds(
    '<svg viewBox="0 0 32 32"><defs><clipPath id="c"><rect/></clipPath><linearGradient id="g"/></defs>' +
    '<g clip-path="url(#c)" fill="url( #g )"/><use href="#c"/><use xlink:href="#g"/></svg>', 'p_');
  assert.match(svg, /id="p_c"/);
  assert.match(svg, /id="p_g"/);
  assert.match(svg, /clip-path="url\(#p_c\)"/);
  assert.match(svg, /fill="url\(#p_g\)"/);
  assert.match(svg, /href="#p_c"/);
  assert.match(svg, /xlink:href="#p_g"/);
  assert.ok(orig);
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
