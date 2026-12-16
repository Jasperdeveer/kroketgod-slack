// Kroketpunt (KROK) en de deploy: deploy.sh kopieert van lib/ alleen de *.js-bestanden. Alles wat de bot of de
// eigenaar daarnaast nodig heeft, moet deploy.sh apart meesturen, en een ontbrekend contractbestand mag de bot nooit
// laten crashen (de munt is een bijzaak; het spel moet altijd draaien).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DEPLOY = fs.readFileSync(path.join(ROOT, 'deploy.sh'), 'utf8');
const TESTZIN = 'test test test test test test test test test test test junk';

function bestandenOnder(map) {
  return fs.readdirSync(map, { withFileTypes: true }).flatMap((d) => {
    const vol = path.join(map, d.name);
    return d.isDirectory() ? bestandenOnder(vol) : [vol];
  });
}

test('deploy.sh stuurt elk bestand mee dat de bot uit een submap van lib/ leest', () => {
  const bronnen = [path.join(ROOT, 'index.js'), ...fs.readdirSync(__dirname)
    .filter((n) => n.endsWith('.js') && !n.endsWith('.test.js')).map((n) => path.join(__dirname, n))]
    .map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  const submappen = fs.readdirSync(__dirname, { withFileTypes: true }).filter((d) => d.isDirectory());
  const nodig = submappen.flatMap((d) => bestandenOnder(path.join(__dirname, d.name)))
    .filter((p) => bronnen.includes(path.basename(p)))
    .map((p) => path.relative(ROOT, p));
  assert.ok(nodig.includes('lib/munt/Kroketpunt.json'), 'het contractbestand hoort in deze lijst');
  for (const rel of nodig) assert.ok(DEPLOY.includes(rel), `${rel} ontbreekt in deploy.sh`);
});

test('deploy.sh stuurt de eigenaarsscripts uit de handleiding mee', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'kroketpunt-eigenaar.md'), 'utf8');
  const scripts = [...new Set([...doc.matchAll(/node (scripts\/[\w-]+\.js)/g)].map((m) => m[1]))];
  assert.deepEqual(scripts.sort(), ['scripts/munt-faucetsleutel.js', 'scripts/munt-sleutel.js', 'scripts/munt-uitrol.js']);
  for (const s of scripts) assert.ok(DEPLOY.includes(s), `${s} ontbreekt in deploy.sh`);
});

test('deploy.sh laat de nagebootste keten thuis: evmproef.js en evmketen.js zijn alleen voor de tests', () => {
  const kopieer = DEPLOY.split('\n').filter((r) => /^\s*(scp|rsync|tar)\b/.test(r) || /\|\s*ssh\b/.test(r));
  assert.ok(kopieer.length > 0);
  for (const r of kopieer) {
    assert.ok(!/evmproef|evmketen/.test(r), `stuurt een testhulp mee: ${r.trim()}`);
    assert.ok(!/LOKAAL_PAD\}\/lib\/munt\/?["']?(\*|\s|$)/.test(r), `stuurt heel lib/munt/ mee: ${r.trim()}`);
  }
});

// Een kopie zoals een deploy zonder het contractbestand hem zou neerzetten: alleen lib/*.js, met node_modules erbij.
function kaleKopie() {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntkaal-'));
  fs.mkdirSync(path.join(map, 'lib'));
  for (const n of fs.readdirSync(__dirname)) {
    if (n.endsWith('.js') && !n.endsWith('.test.js')) fs.copyFileSync(path.join(__dirname, n), path.join(map, 'lib', n));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(map, 'node_modules'), 'dir');
  return map;
}

test('zonder contractbestand laadt muntketen gewoon, en maakKeten geeft een nette fout', () => {
  const map = kaleKopie();
  const code = `
    const k = require('./lib/muntketen.js');
    let fout = null;
    try { k.maakKeten({ zaadzin: ${JSON.stringify(TESTZIN)}, rpc: 'http://127.0.0.1:9', contractAdres: '0x' + 'c0'.repeat(20) }); }
    catch (e) { fout = e.message; }
    console.log(JSON.stringify({ geladen: true, fout }));`;
  const r = spawnSync(process.execPath, ['-e', code], { cwd: map, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const uit = JSON.parse(r.stdout.trim());
  assert.equal(uit.geladen, true);
  assert.match(uit.fout || '', /contractbestand/);
  assert.ok(!r.stdout.includes('junk') && !r.stderr.includes('junk'), 'de zaadzin komt nergens in de uitvoer');
});
