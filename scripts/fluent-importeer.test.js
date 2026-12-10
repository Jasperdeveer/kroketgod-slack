'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { onveiligPatroon, sleutelUitUnicode } = require('./fluent-importeer');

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
