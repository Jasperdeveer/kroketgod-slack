// De dashboardkaart Kroketpunt (KROK) in dashboard.html: bronstest zoals bij de andere kaarten (tempeluitnodiging.test.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'dashboard.html'), 'utf8');

test('dashboard: het vinkje muntAan slaat zichzelf op', () => {
  assert.match(html, /i_muntAan:'muntAan'/);
  assert.match(html, /chk\('i_muntAan',!!\(d\.munt\|\|\{\}\)\.aan,/);
});

test('dashboard: paneel Kroketpunt (KROK) met synchroniseerknop', () => {
  assert.match(html, /panel\('Kroketpunt \(KROK\)'/);
  assert.match(html, /id="r-munt"/);
  assert.match(html, /data-actie="muntSync"/);
});

test('dashboard: de kaart toont contract, botadres, gas, laatste sync, laatste run en gekoppelde wallets', () => {
  const kaart = html.slice(html.indexOf("'r-munt':"), html.indexOf("'h-munt':"));
  assert.ok(kaart.length > 100, 'r-munt bestaat');
  for (const veld of ['m.contractUrl', 'm.botAdres', 'm.botUrl', 'm.gas', 'm.laatsteSync', 'm.laatsteRun', 'm.gekoppeld', 'm.wallets', 'm.eigenaarKlopt', 'm.zaadzin']) {
    assert.ok(kaart.includes(veld), veld);
  }
  assert.ok(!/\$\{m\.(contract|botAdres|gas)\}/.test(kaart), 'alles door esc()');
});
