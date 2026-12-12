'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { onveiligPatroon, sleutelUitUnicode, importeer } = require('./fluent-importeer');

test('onveilige patronen worden herkend', () => {
  for (const s of ['<script>x</script>', '<image href="a.png"/>', '<foreignObject/>',
    '<use href="http://x"/>', '<use xlink:href=\'https://x\'/>', '<rect onload="x()"/>',
    '<rect fill="url(http://x/#a)"/>']) assert.ok(onveiligPatroon(s), s);
  assert.strictEqual(onveiligPatroon('<svg><path d="M0 0"/><use href="#a"/></svg>'), null);
});

test('sleutelUitUnicode', () => {
  assert.strictEqual(sleutelUitUnicode('1F525'), '1f525');
  assert.strictEqual(sleutelUitUnicode('2764 fe0f'), '2764');
  assert.strictEqual(sleutelUitUnicode('1f468 200d 1f4bc'), '1f468-200d-1f4bc');
  assert.strictEqual(sleutelUitUnicode('1f44d 1f3fd'), '1f44d');
});

test('sleutelUitUnicode haalt voorloopnullen weg en filtert huidtint numeriek', () => {
  assert.strictEqual(sleutelUitUnicode('0023 fe0f 20e3'), '23-20e3');
  assert.strictEqual(sleutelUitUnicode('0031 20e3'), '31-20e3');
  assert.strictEqual(sleutelUitUnicode('00a9'), 'a9');
  assert.strictEqual(sleutelUitUnicode('270b 1F3FD'), '270b');
});

test('importeer weigert een symlink in de bron', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fluent-'));
  try {
    const maakBron = (naam, linkMeta) => {
      const bron = path.join(tmp, naam);
      const map = path.join(bron, 'assets', 'Test', 'Flat');
      fs.mkdirSync(map, { recursive: true });
      const echt = path.join(tmp, 'echt.txt');
      fs.writeFileSync(echt, linkMeta ? '{"unicode":"1f525","cldr":"x","group":"g"}' : '<svg viewBox="0 0 32 32"></svg>');
      const meta = path.join(bron, 'assets', 'Test', 'metadata.json');
      const svg = path.join(map, 'a.svg');
      if (linkMeta) { fs.symlinkSync(echt, meta); fs.writeFileSync(svg, '<svg/>'); }
      else { fs.writeFileSync(meta, '{"unicode":"1f525","cldr":"x","group":"g"}'); fs.symlinkSync(echt, svg); }
      return bron;
    };
    for (const [naam, l] of [['a', true], ['b', false]]) {
      const doel = path.join(tmp, 'doel-' + naam);
      fs.mkdirSync(doel);
      assert.throws(() => importeer(maakBron(naam, l), doel), /symlink/i);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
