// Tests voor de herkenning van beelden aan hun magische bytes. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { beeldType } = require('./beeldtype.js');

const vul = (kop) => Buffer.concat([Buffer.isBuffer(kop) ? kop : Buffer.from(kop, 'latin1'), Buffer.alloc(16)]);

test('jpeg, png, gif en webp aan hun bytes, nooit aan naam of mime', () => {
  assert.deepEqual(beeldType(vul(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))), { soort: 'jpeg', mime: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(beeldType(vul(Buffer.from('89504e470d0a1a0a', 'hex'))), { soort: 'png', mime: 'image/png', ext: 'png' });
  assert.deepEqual(beeldType(vul('GIF89a')), { soort: 'gif', mime: 'image/gif', ext: 'gif' });
  assert.deepEqual(beeldType(vul('GIF87a')), { soort: 'gif', mime: 'image/gif', ext: 'gif' });
  assert.deepEqual(beeldType(vul('RIFF\x10\x00\x00\x00WEBPVP8 ')), { soort: 'webp', mime: 'image/webp', ext: 'webp' });
});

test('svg, html, tekst, een half bestand en rommel zijn geen beeld', () => {
  for (const buf of [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), Buffer.from('<!doctype html><script>x</script>'),
    Buffer.from('gewoon tekst'), Buffer.from([0xff, 0xd8]), Buffer.from('89504e47', 'hex'), Buffer.from('RIFF\x10\x00\x00\x00WAVEfmt ', 'latin1'),
    Buffer.alloc(0), null, undefined, 'GIF89a', {},
  ]) assert.equal(beeldType(buf), null, String(buf));
});
