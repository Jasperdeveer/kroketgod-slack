// De eenmalige eigenaarsscripts van Kroketpunt (KROK): munt-sleutel.js (zaadzin in de .env) en munt-uitrol.js
// (het contract op het testnetwerk). De zaadzin mag nergens anders verschijnen dan in de .env.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const dotenv = require('dotenv');
const { adresDeriveerder } = require('./muntketen.js');
const { voegZaadzinToe } = require('../scripts/munt-sleutel.js');
const { magUitrollen, staatNaUitrol } = require('../scripts/munt-uitrol.js');

const TESTZIN = 'test test test test test test test test test test test junk';
const SLEUTEL = path.join(__dirname, '..', 'scripts', 'munt-sleutel.js');
const UITROL = path.join(__dirname, '..', 'scripts', 'munt-uitrol.js');

test('voegZaadzinToe: precies één regel erbij, de rest blijft staan, dotenv leest hem terug', () => {
  for (const env of ['A=1\nB="x y"\n', 'A=1', '']) {
    const uit = voegZaadzinToe(env, TESTZIN);
    assert.ok(uit.startsWith(env), 'de oude inhoud blijft vooraan staan');
    const nieuw = uit.slice(env.length).split('\n').filter(Boolean);
    assert.equal(nieuw.length, 1, JSON.stringify(uit));
    assert.equal(dotenv.parse(uit).MUNT_ZAADZIN, TESTZIN);
    assert.ok(uit.endsWith('\n'));
  }
});

test('voegZaadzinToe weigert als de sleutel er al staat, of bij een ongeldige zin, zonder de zin te noemen', () => {
  for (const env of ['MUNT_ZAADZIN=iets\n', 'A=1\n  MUNT_ZAADZIN = "x"\n', 'export MUNT_ZAADZIN=x\n']) {
    assert.throws(() => voegZaadzinToe(env, TESTZIN), (e) => /staat al/.test(e.message) && !e.message.includes('junk'));
  }
  assert.throws(() => voegZaadzinToe('', 'dit is geen zaadzin'), (e) => /ongeldig/.test(e.message) && !e.message.includes('zaadzin dit'));
  assert.doesNotThrow(() => voegZaadzinToe('# MUNT_ZAADZIN staat hier niet echt\n', TESTZIN));
});

test('munt-sleutel.js: schrijft een nieuwe zin in de .env, toont alleen het botadres, houdt de rechten, weigert een tweede keer', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-'));
  const env = path.join(map, '.env');
  fs.writeFileSync(env, 'SLACK_BOT_TOKEN=nep\n', { mode: 0o600 });
  fs.chmodSync(env, 0o600);
  const uit = execFileSync(process.execPath, [SLEUTEL, env], { encoding: 'utf8' });
  const zin = dotenv.parse(fs.readFileSync(env, 'utf8')).MUNT_ZAADZIN;
  assert.ok(zin && zin.split(' ').length === 12, 'een nieuwe zin van twaalf woorden');
  assert.notEqual(zin, TESTZIN);
  assert.ok(uit.includes(adresDeriveerder(zin).botAdres), 'het botadres staat in de uitvoer');
  for (const woord of new Set(zin.split(' '))) assert.ok(!new RegExp(`\\b${woord}\\b`).test(uit) || /^(a|an|be|in|it|is|of|on|or|so|to|up)$/.test(woord), `woord uit de zin in de uitvoer: ${woord}`);
  assert.ok(!uit.includes(zin));
  assert.equal(fs.statSync(env).mode & 0o777, 0o600);
  assert.ok(fs.readFileSync(env, 'utf8').startsWith('SLACK_BOT_TOKEN=nep\n'));

  const voor = fs.readFileSync(env, 'utf8');
  const twee = spawnSync(process.execPath, [SLEUTEL, env], { encoding: 'utf8' });
  assert.notEqual(twee.status, 0);
  assert.match(twee.stderr, /staat al/);
  assert.equal(fs.readFileSync(env, 'utf8'), voor, 'de .env blijft onaangeroerd');
  assert.ok(!(twee.stdout + twee.stderr).includes(zin));
  fs.rmSync(map, { recursive: true, force: true });
});

test('munt-sleutel.js zonder .env: weigert en maakt niets aan', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-'));
  const r = spawnSync(process.execPath, [SLEUTEL, path.join(map, '.env')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(map, '.env')), false);
  fs.rmSync(map, { recursive: true, force: true });
});

test('magUitrollen: weigert zonder gas en bij een bestaand contract, behalve met opnieuw', () => {
  assert.equal(magUitrollen({ contract: null }, { gasWei: 10n ** 15n }), null);
  assert.match(magUitrollen({ contract: null }, { gasWei: 0n }), /test-ETH/);
  assert.match(magUitrollen({ contract: '0xC0' }, { gasWei: 10n ** 15n }), /--opnieuw/);
  assert.equal(magUitrollen({ contract: '0xC0' }, { gasWei: 10n ** 15n, opnieuw: true }), null);
  assert.match(magUitrollen({ contract: '0xC0' }, { gasWei: 0n, opnieuw: true }), /test-ETH/);
});

test('staatNaUitrol: nieuw contract en eigenaar, koppelingen en nummers blijven, de oude sync vervalt', () => {
  const oud = { contract: '0xOUD', eigenaar: '0xOUDE', volgendNummer: 3, leden: { UA: { nummer: 0, eigen: '0xE' }, UB: { nummer: 1 } },
    laatsteSync: { tijd: 't', txs: ['0x1'], perLid: { UA: 5 }, gas: '0.1' }, laatsteRun: { tijd: 't', status: 'klaar', reden: null } };
  const nieuw = staatNaUitrol(oud, { contract: '0xNIEUW', eigenaar: '0xBOT' });
  assert.equal(nieuw.contract, '0xNIEUW');
  assert.equal(nieuw.eigenaar, '0xBOT');
  assert.deepEqual(nieuw.leden, oud.leden);
  assert.equal(nieuw.volgendNummer, 3);
  assert.equal(nieuw.laatsteSync, null);
  assert.equal(nieuw.laatsteRun, null);
  assert.deepEqual(staatNaUitrol(undefined, { contract: '0xC', eigenaar: '0xB' }).leden, {});
});

test('scripts: alleen uitvoeren als hoofdprogramma, en de zin gaat nooit naar de console', () => {
  for (const pad of [SLEUTEL, UITROL]) {
    const bron = fs.readFileSync(pad, 'utf8');
    assert.match(bron, /require\.main === module/, pad);
    for (const regel of bron.split('\n').filter((r) => /console\.(log|error|warn|info)/.test(r))) {
      assert.ok(!/\b(geheim|zin|zaadzin|phrase|mnemonic)\b(?!['"`])/.test(regel.replace(/(['"`]).*?\1/g, '')), `${path.basename(pad)}: ${regel.trim()}`);
    }
  }
});

test('munt-uitrol.js zonder zaadzin of zonder netwerk: stopt netjes, schrijft niets en noemt de zin niet', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntuitrol-'));
  const basis = { ...process.env, KROKET_STATE_DIR: map, MUNT_RPC: 'http://127.0.0.1:9' };
  delete basis.MUNT_ZAADZIN;
  const zonder = spawnSync(process.execPath, [UITROL], { encoding: 'utf8', env: basis, timeout: 60000 });
  assert.equal(zonder.status, 1);
  assert.match(zonder.stderr, /MUNT_ZAADZIN ontbreekt of is ongeldig/);

  const plat = spawnSync(process.execPath, [UITROL], { encoding: 'utf8', env: { ...basis, MUNT_ZAADZIN: TESTZIN }, timeout: 60000 });
  assert.equal(plat.status, 1);
  assert.match(plat.stderr, /Uitrol mislukt/);
  assert.match(plat.stdout, new RegExp(adresDeriveerder(TESTZIN).botAdres));
  assert.ok(!(plat.stdout + plat.stderr).includes('junk'), 'de zin staat niet in de uitvoer');
  assert.equal(fs.existsSync(path.join(map, 'munt.json')), false, 'niets geschreven');
  fs.rmSync(map, { recursive: true, force: true });
});

test('munt-sleutel.js: lukt het botadres niet, dan blijft de .env onaangeroerd (een tweede poging kan dan nog)', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-kapot-'));
  fs.mkdirSync(path.join(map, 'scripts'));
  fs.mkdirSync(path.join(map, 'lib'));
  fs.copyFileSync(SLEUTEL, path.join(map, 'scripts', 'munt-sleutel.js'));
  fs.copyFileSync(path.join(__dirname, 'munt.js'), path.join(map, 'lib', 'munt.js'));
  fs.writeFileSync(path.join(map, 'lib', 'muntketen.js'), "throw new Error('kapot');\n");
  fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(map, 'node_modules'), 'dir');
  const env = path.join(map, '.env');
  fs.writeFileSync(env, 'A=1\n', { mode: 0o600 });
  const r = spawnSync(process.execPath, [path.join(map, 'scripts', 'munt-sleutel.js'), env], { encoding: 'utf8' });
  assert.notEqual(r.status, 0, 'het script meldt dat het mislukt is');
  assert.equal(fs.readFileSync(env, 'utf8'), 'A=1\n', 'er is niets in de .env geschreven');
  assert.match(r.stderr, /niets geschreven/);
});
