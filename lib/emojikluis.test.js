// Tests voor de standaard-emojikaart en de emojikluis. KROKET_STATE_DIR wijst naar een tijdelijke map
// VOORDAT de modules geladen worden, zodat er nooit over echte state heen geschreven wordt.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-emoji-'));
process.env.KROKET_STATE_DIR = TMP;

const standaard = require('./standaardemoji');
const { maakEmojiKluis } = require('./emojikluis');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

let teller = 0;
function maak() {
  teller += 1;
  return maakEmojiKluis({ map: path.join(TMP, `e${teller}`) });
}

test('standaardemoji kent joy, +1, flag-de, large_yellow_square en de huidskleuren', () => {
  for (const naam of ['joy', '+1', 'flag-de', 'large_yellow_square', '+1::skin-tone-3', 'wave::skin-tone-6']) {
    assert.equal(standaard.bestaat(naam), true, naam);
    assert.equal(typeof standaard.teken(naam), 'string', naam);
  }
  assert.equal(standaard.teken('joy'), '\u{1F602}');
  assert.equal(standaard.bestaat('bestaat_echt_niet'), false);
  assert.equal(standaard.teken('bestaat_echt_niet'), null);
  assert.equal(standaard.bestaat('constructor'), false);
  assert.equal(standaard.teken('__proto__'), null);
});

test('zet weigert svg, een te grote gif en de naam Bad Name', () => {
  const k = maak();
  assert.throws(() => k.zet('goed', SVG, 'png'), { code: 'ongeldig_type' });
  assert.throws(() => k.zet('goed', Buffer.concat([GIF, Buffer.alloc(128 * 1024)]), 'gif'), { code: 'te_groot' });
  assert.throws(() => k.zet('Bad Name', PNG, 'png'), { code: 'ongeldige_naam' });
  assert.throws(() => k.zet('../x', PNG, 'png'), { code: 'ongeldige_naam' });
  assert.deepEqual(k.lijst(), {});
  // magische bytes gaan voor de opgegeven extensie
  k.zet('echt_gif', GIF, 'png');
  assert.equal(k.lijst().echt_gif, 'echt_gif.gif');
  assert.ok(fs.existsSync(k.pad('echt_gif')));
});

test('alias wordt opgelost in pad', () => {
  const k = maak();
  k.zet('kroket', PNG, 'png');
  k.alias('kroketje', 'kroket');
  assert.equal(k.lijst().kroketje, 'alias:kroket');
  assert.equal(k.bestaat('kroketje'), true);
  assert.equal(k.pad('kroketje'), k.pad('kroket'));
  assert.ok(path.isAbsolute(k.pad('kroket')));
  assert.equal(k.pad('onbekend'), null);
  k.alias('lus_a', 'lus_b');
  k.alias('lus_b', 'lus_a');
  assert.equal(k.pad('lus_a'), null);
  // de kluis onthoudt het na een herstart
  const k2 = maakEmojiKluis({ map: path.join(TMP, `e${teller}`) });
  assert.equal(k2.pad('kroketje'), k.pad('kroket'));
});

test('syncVanSlack downloadt alleen wat nieuw is en laat een verdwenen naam staan', async () => {
  const k = maak();
  const gedownload = [];
  const download = async (url) => {
    gedownload.push(url);
    if (url.includes('stuk')) throw new Error('netwerk');
    if (url.includes('svg')) return SVG;
    return url.includes('gif') ? GIF : PNG;
  };
  const eerste = await k.syncVanSlack({
    een: 'https://x.test/een.png',
    twee: 'https://x.test/twee.gif',
    zus: 'alias:een',
    kapot: 'https://x.test/stuk.png',
    plaatje: 'https://x.test/svg.png',
  }, download);
  assert.deepEqual(eerste, { nieuw: 3, overgeslagen: 0, mislukt: 2 });
  assert.equal(k.lijst().twee, 'twee.gif');
  assert.equal(k.lijst().zus, 'alias:een');
  assert.equal(k.bestaat('kapot'), false);
  gedownload.length = 0;
  const tweede = await k.syncVanSlack({ twee: 'https://x.test/twee.gif', nieuwer: 'https://x.test/nieuwer.png' }, download);
  assert.deepEqual(gedownload, ['https://x.test/nieuwer.png']);
  assert.deepEqual(tweede, { nieuw: 1, overgeslagen: 1, mislukt: 0 });
  assert.equal(k.bestaat('een'), true);   // verdwenen uit Slack, blijft staan
});

test('pad blijft in de kluis: een naam of indexwaarde met een pad geeft null', () => {
  teller += 1;
  const map = path.join(TMP, `e${teller}`);
  fs.mkdirSync(map, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'geheim.png'), PNG); // naast de kluis
  fs.writeFileSync(path.join(map, 'kroket.png'), PNG);
  // Een index die met de hand (of door een fout) waarden met een pad kreeg.
  fs.writeFileSync(path.join(map, 'index.json'), JSON.stringify({
    kroket: 'kroket.png', boos: '../geheim.png', diep: 'sub/../kroket.png', absoluut: path.join(TMP, 'geheim.png'),
    '../kroket': 'kroket.png', '..%2Fkroket': 'kroket.png', omweg: 'alias:../kroket', leeg: '', punt: '.',
  }));
  const k = maakEmojiKluis({ map });
  assert.equal(k.pad('kroket'), path.join(map, 'kroket.png'));
  for (const naam of ['boos', 'diep', 'absoluut', '../kroket', '..%2Fkroket', 'omweg', 'leeg', 'punt', '..', '.', '', 'index', 'index.json', '__proto__', 'constructor']) {
    assert.equal(k.pad(naam), null, naam);
    assert.equal(k.bestaat(naam), false, naam);
  }
});
