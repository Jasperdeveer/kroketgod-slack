// ── Beeldtype: welk soort beeld een buffer is, aan zijn magische bytes ────────
// Nooit aan de bestandsnaam of een opgegeven mime: een svg of html die zich jpeg noemt, is geen beeld.
// Gebruikt door de emojikluis (png en gif) en door de app-server (foto's en de bestandsroute).

'use strict';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SOORTEN = {
  jpeg: { soort: 'jpeg', mime: 'image/jpeg', ext: 'jpg' },
  png: { soort: 'png', mime: 'image/png', ext: 'png' },
  gif: { soort: 'gif', mime: 'image/gif', ext: 'gif' },
  webp: { soort: 'webp', mime: 'image/webp', ext: 'webp' },
};

// { soort, mime, ext } of null.
function beeldType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  let soort = null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) soort = 'jpeg';
  else if (buf.subarray(0, 8).equals(PNG)) soort = 'png';
  else if (['GIF87a', 'GIF89a'].includes(buf.subarray(0, 6).toString('latin1'))) soort = 'gif';
  else if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') soort = 'webp';
  return soort ? { ...SOORTEN[soort] } : null;
}

module.exports = { beeldType };
