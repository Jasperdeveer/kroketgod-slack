// Tests voor de uitnodiging naar De Tempel op de Slack-Home (lib/tempeluitnodiging.js). Run: `npm test`.
// Alleen de seedleden UA..UF; een nepadres.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { tempelAdres, wieZiet, uitnodigingBlokken } = require('./tempeluitnodiging.js');

const BASIS = 'https://tempel.proef.test';
const lid = (over = {}) => ({ aan: true, basisUrl: BASIS, isEigenaar: false, heeftApp: false, inApp: false, ...over });
const tekstVan = (blokken) => JSON.stringify(blokken);
const knoppen = (blokken) => blokken.flatMap((b) => [
  ...(b.accessory?.type === 'button' ? [b.accessory] : []),
  ...(b.type === 'actions' ? b.elements : []),
]);

test('tempelAdres: de app staat onder /app/, ook met een slash of pad achter het basisadres', () => {
  assert.equal(tempelAdres(BASIS), 'https://tempel.proef.test/app/');
  assert.equal(tempelAdres(`${BASIS}/`), 'https://tempel.proef.test/app/');
  assert.equal(tempelAdres(`${BASIS}/iets?x=1`), 'https://tempel.proef.test/app/');
});

test('tempelAdres: zonder of met een kapot basisadres is er geen adres', () => {
  assert.equal(tempelAdres(undefined), null);
  assert.equal(tempelAdres(''), null);
  assert.equal(tempelAdres('geen adres'), null);
  assert.equal(tempelAdres('javascript:alert(1)'), null);
});

test('wieZiet: een lid zonder app krijgt de uitnodiging', () => {
  assert.equal(wieZiet(lid()), 'lid');
});

test('wieZiet: een lid dat de app al gebruikt krijgt niets', () => {
  assert.equal(wieZiet(lid({ heeftApp: true })), null);
});

test('wieZiet: de eigenaar ziet hem altijd als voorbeeld, ook met de app', () => {
  assert.equal(wieZiet(lid({ isEigenaar: true, heeftApp: true })), 'voorbeeld');
  assert.equal(wieZiet(lid({ isEigenaar: true })), 'voorbeeld');
});

test('wieZiet: in De Tempel zelf nooit, ook niet voor de eigenaar', () => {
  assert.equal(wieZiet(lid({ inApp: true })), null);
  assert.equal(wieZiet(lid({ inApp: true, isEigenaar: true })), null);
});

test('wieZiet: uit in het dashboard is voor niemand', () => {
  assert.equal(wieZiet(lid({ aan: false })), null);
  assert.equal(wieZiet(lid({ aan: false, isEigenaar: true })), null);
});

test('wieZiet: zonder adres van De Tempel voor niemand', () => {
  assert.equal(wieZiet(lid({ basisUrl: undefined })), null);
  assert.equal(wieZiet(lid({ basisUrl: undefined, isEigenaar: true })), null);
});

test('uitnodigingBlokken: geen blokken voor wie hem niet ziet', () => {
  assert.deepEqual(uitnodigingBlokken(lid({ heeftApp: true })), []);
  assert.deepEqual(uitnodigingBlokken(lid({ aan: false })), []);
});

test('uitnodigingBlokken: een knop naar De Tempel, met een eigen action_id', () => {
  const k = knoppen(uitnodigingBlokken(lid()));
  assert.equal(k.length, 1);
  assert.equal(k[0].url, 'https://tempel.proef.test/app/');
  assert.equal(k[0].action_id, 'tempel_openen');
  assert.equal(k[0].text.text, 'Open De Tempel');
});

test('uitnodigingBlokken: stappen voor de iPhone (Safari) en Android (Chrome), elk met inloggen met Slack', () => {
  const t = tekstVan(uitnodigingBlokken(lid()));
  assert.match(t, /iPhone/);
  assert.match(t, /Safari/);
  assert.match(t, /Zet op beginscherm/);
  assert.match(t, /Android/);
  assert.match(t, /Chrome/);
  assert.match(t, /App installeren/);
  assert.equal(t.match(/Log in met Slack/g).length, 2);
});

test('uitnodigingBlokken: alleen de eigenaar ziet de voorbeeldregel', () => {
  assert.doesNotMatch(tekstVan(uitnodigingBlokken(lid())), /voorbeeld/i);
  assert.match(tekstVan(uitnodigingBlokken(lid({ isEigenaar: true, heeftApp: true }))), /voorbeeld/i);
});

test('uitnodigingBlokken: alleen gewone blokken die in elke Home passen (geen container of kaart)', () => {
  const blokken = uitnodigingBlokken(lid({ isEigenaar: true }));
  assert.ok(blokken.length > 0 && blokken.length <= 6);
  for (const b of blokken) assert.ok(['section', 'context', 'divider'].includes(b.type), b.type);
  for (const b of blokken) if (b.text) assert.ok(b.text.text.length <= 3000);
});

test('dashboard: een vinkje dat zichzelf opslaat en ook met Opslaan meegaat', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'dashboard.html'), 'utf8');
  assert.match(html, /chk\('i_tempelUitnodiging',s\.tempelUitnodiging!==false,/);
  assert.match(html, /i_tempelUitnodiging:'tempelUitnodiging'/);
  assert.match(html, /tempelUitnodiging:document\.getElementById\('i_tempelUitnodiging'\)\.checked/);
});
