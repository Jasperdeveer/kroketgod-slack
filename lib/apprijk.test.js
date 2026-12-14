// De Tempel 2.0, Het Rijk (app/rijk.js, spec §5): het podium, de ranglijst, de seizoenskaart, het raster en de naslag.
// De Tempel 3 (F6): bovenaan ranglijst, seizoen en Fluister; alle naslag (het raster, de kronieken en overzichten, de
// vensters en Recht & Raad) achter één ingang Naslag, een geduwd scherm (naslagHtml).
// Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { podium, rijkHtml, naslagHtml } = require('../app/rijk.js');

const lid = (id, naam, punten, rang = 'Leerling') => ({ id, naam, rang, emoji: '🥔', punten });
const LEDEN = [lid('UA', 'Alfa', 16), lid('UB', 'Bravo', 14), lid('UC', 'Charlie', 9), lid('UD', 'Delta', 7, 'Paneerknecht'), lid('UE', 'Echo', 3), lid('UF', 'Foxtrot', 2)];
const stand = (over = {}) => ({
  ik: { id: 'UA', naam: 'Alfa', punten: 16, positie: 1 },
  leden: LEDEN,
  seizoen: { nummer: 4, naam: 'De Opstand der Bitterballen', fase: 'opmars', week: 2, voortgang: 0.34, bijdrage: 5 },
  rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
  ...over,
});
const optie = (value, text) => ({ text: { type: 'plain_text', text, emoji: true }, value });
const home = [{ type: 'actions', block_id: 'home_menus', elements: [
  { type: 'static_select', action_id: 'home_menu_rijk', options: [optie('ranglijst', '🏆 Ranglijst'), optie('seizoen', '🌍 Seizoen'), optie('zegezaal', '🏛️ Zegezaal'), optie('galerij', '🖼️ Galerij'), optie('weefsel', '🕸️ Weefsel')] },
  { type: 'static_select', action_id: 'home_menu_recht', options: [optie('wrok', '😤 Wrok'), optie('tribunaal', '⚖️ Tribunaal')] },
] }];
const DECREET = { id: 'decreet', titel: 'Decreet', icoon: '📜', tab: 'rijk', sleutels: ['cmd:decreet'], velden: [], naar: () => ({ commando: 'decreet' }), zichtbaar: (s) => s.rollen.opperkroket };

test('rijk: podium 2-1-3', () => {
  assert.deepEqual(podium(LEDEN).map((l) => l.id), ['UB', 'UA', 'UC']);
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.ok(h.indexOf('Bravo') < h.indexOf('Alfa') && h.indexOf('Alfa') < h.indexOf('Charlie'));
  assert.equal((h.match(/👑/g) || []).length, 1);
  assert.match(h, /rj-plek--1[^>]*>\s*<span class="rj-kroon"/);
  assert.ok(h.includes('rj-nr">4<') && h.includes('Delta') && h.includes('Paneerknecht'));
});

test('rijk: podium met twee leden', () => {
  assert.deepEqual(podium(LEDEN.slice(0, 2)).map((l) => l.id), ['UB', 'UA']);
  assert.deepEqual(podium(LEDEN.slice(0, 1)).map((l) => l.id), ['UA']);
  assert.deepEqual(podium([]), []);
  const h = rijkHtml(stand({ leden: LEDEN.slice(0, 2) }), home, { acties: [] });
  assert.ok(!h.includes('rj-plek--3') && !h.includes('rj-lijst'));
});

test('rijk: het lid zelf is gemerkt', () => {
  assert.ok(rijkHtml(stand(), home, { acties: [] }).includes('rj-plek--1 rj-ik'));
  assert.ok(rijkHtml(stand({ ik: { id: 'UE' } }), home, { acties: [] }).includes('rj-rij rj-ik'));
});

test('rijk: decreet alleen voor de opperkroket', () => {
  const o = { acties: [DECREET] };
  assert.ok(!rijkHtml(stand(), home, o).includes('data-rj-open="decreet"'));
  const s = stand({ rollen: { opperkroket: true } });
  assert.ok(rijkHtml(s, home, o).includes('data-rj-open="decreet"'));
});

test('rijk: geen seizoen, geen kaart', () => {
  assert.ok(!rijkHtml(stand({ seizoen: null }), home, { acties: [] }).includes('rj-seizoen'));
  const h = rijkHtml(stand(), home, { acties: [] });
  assert.ok(h.includes('rj-seizoen') && h.includes('Seizoen 4 · week 2') && h.includes('value="34"') && h.includes('34% bevrijd'));
});

test('rijk: raster en naslag komen uit de keuzelijsten van de Home, in het scherm achter Naslag', () => {
  const h = naslagHtml(stand(), home, { acties: [] });
  for (const k of ['zegezaal', 'galerij', 'weefsel']) assert.ok(h.includes(`data-rj-menu="home_menu_rijk" data-rj-keuze="${k}"`), k);
  assert.ok(h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="ranglijst"') && h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="seizoen"'));
  assert.ok(h.includes('data-rj-nmenu="home_menu_recht" data-rj-nkeuze="wrok"') && h.includes('data-rj-nmenu="home_menu_recht" data-rj-nkeuze="tribunaal"'));
  assert.ok(!h.includes('data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="zegezaal"'));
  // De tab zelf heeft alleen de ingang.
  const tab = rijkHtml(stand(), home, { acties: [] });
  assert.ok(!/data-rj-(n?menu|n?keuze)=/.test(tab));
  assert.match(tab, /data-rj-naslag="1"/);
  const zonder = rijkHtml(stand(), null, { acties: [] });
  assert.ok(!zonder.includes('data-rj-') && !zonder.includes('Naslag'));
  assert.equal(naslagHtml(stand(), null, { acties: [] }), '');
  const alleenGalerij = [{ type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_rijk', options: [optie('galerij', '🖼️ Galerij')] }] }];
  const g = naslagHtml(stand(), alleenGalerij, { acties: [] });
  assert.ok(g.includes('data-rj-keuze="galerij"') && !g.includes('data-rj-keuze="weefsel"'));
});

test('rijk: alles wordt ontsnapt en er staat geen style=', () => {
  const s = stand({ leden: [lid('UA', '<img onerror=x>', 5), ...LEDEN.slice(1)], seizoen: { nummer: 1, naam: '"><script>', voortgang: 0.1 } });
  const m = [{ type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_recht', options: [optie('wrok', '<b>"x"</b>')] }] }];
  const kwaad = { id: '"><i>', titel: '<u>t</u>', icoon: '<s>', tab: 'rijk', sleutels: ['cmd:kroniek'], naar: () => ({ toon: 'kroniek' }) };
  const h = rijkHtml(s, m, { acties: [kwaad] }) + naslagHtml(s, m, { acties: [kwaad] });
  assert.ok(!h.includes('<img') && !h.includes('<script') && !h.includes('<b>') && !h.includes('<i>') && !h.includes('<u>') && !h.includes('<s>') && !h.includes('style='));
});

test('rijk: de naslagrijen dragen menu en keuze in twee attributen, zonder NUL (de HTML-parser herschrijft die)', () => {
  const h = naslagHtml(stand(), home, { acties: [] });
  assert.ok(!h.includes('\u0000') && !h.includes('data-rj-naslag'), 'data-rj-naslag is alleen de ingang in de tab');
  assert.match(h, /<button type="button" class="rj-actie" data-rj-nmenu="home_menu_recht" data-rj-nkeuze="wrok">/);
});

test('rijk: een zichtbaar() dat gooit (geen stand.rollen) verbergt de rij en gooit zelf niet', () => {
  const s = stand();
  delete s.rollen;
  let h;
  assert.doesNotThrow(() => { h = rijkHtml(s, home, { acties: [DECREET] }); });
  assert.ok(!h.includes('data-rj-open="decreet"'));
});

test('rijk: zegezaal en galerij staan als raster van twee (in de naslag)', () => {
  const h = naslagHtml(stand(), home, { acties: [] });
  assert.match(h, /<ul class="sp-rij tl-raster">/);
});

// ── F6: Het Rijk opgeruimd ──
const Acties = require('../app/acties.js');
const Spelen = require('../app/spelen.js');
const opens = (h) => [...h.matchAll(/data-rj-open="([^"]+)"/g)].map((m) => m[1]);
// Wat de tab vóór F6 als rij met data-rj-open toonde (elke definitie met tab rijk zonder sectie naslag, zichtbaar).
const OUD_RIJEN = (s) => Acties.ACTIES.filter((d) => d.tab === 'rijk' && d.sectie !== 'naslag'
  && (typeof d.zichtbaar !== 'function' || (() => { try { return d.zichtbaar(s); } catch (e) { return false; } })())).map((d) => d.id);
const OVERZICHTEN = ['rijk', 'kerfstok', 'kroniek', 'archief', 'vetgeschrift', 'weekoverzicht'];

test('F6 rijk: bovenaan ranglijst, seizoen en Fluister; dan de acties; de Naslag als één ingang onderaan', () => {
  const h = rijkHtml(stand(), home);
  const i = (x) => h.indexOf(x);
  assert.ok(i('rj-podium') >= 0 && i('rj-lijst') > i('rj-podium') && i('rj-seizoen') > i('rj-lijst'), 'podium, ranglijst, seizoen');
  assert.ok(i('data-rj-open="fluister"') > i('rj-seizoen'), 'Fluister na het seizoen');
  assert.equal(opens(h)[0], 'fluister', 'Fluister is de eerste rij');
  assert.deepEqual(opens(h), ['fluister', 'beroep', 'begenade'], 'zonder rol: alleen de daden');
  assert.ok(i('data-rj-naslag="1"') > i('data-rj-open="begenade"'), 'de ingang staat onderaan');
  assert.match(h, /<button type="button" class="rj-actie rj-naslag-ingang" data-rj-naslag="1">/);
  assert.match(h, /<span class="rj-actie-titel">Naslag<\/span><small>[^<]+<\/small>/);
  // Met rollen komen decreet en zegen erbij, als daad (geen naslag).
  const rol = rijkHtml(stand({ rollen: { opperkroket: true, profeet: true } }), home);
  assert.deepEqual(opens(rol), ['fluister', 'decreet', 'zegen', 'beroep', 'begenade']);
});

test('F6 rijk: de naslag bevat alles wat de tab vroeger toonde, niets is weg', () => {
  for (const s of [stand(), stand({ rollen: { opperkroket: true, profeet: true } })]) {
    const tab = rijkHtml(s, home);
    const nas = naslagHtml(s, home);
    // Elke rij van vroeger staat in de tab, in de naslag, of (de klacht) als chip bij Oordeel op Spelen.
    const spelen = Spelen.spelenHtml({ ...s, beurt: { acties: [], status: [] }, commandos: [] }, home, { nu: Date.UTC(2026, 11, 17, 11) });
    for (const id of OUD_RIJEN(s)) {
      const waar = [opens(tab).includes(id), opens(nas).includes(id), spelen.includes(`data-sp-open="${id}"`)].filter(Boolean).length;
      assert.equal(waar, 1, `${id} staat niet op precies één plek`);
    }
    assert.deepEqual(opens(nas), OVERZICHTEN, 'de kronieken en overzichten in de volgorde van ACTIES');
    assert.ok(!opens(tab).some((id) => OVERZICHTEN.includes(id)), 'geen overzicht meer los in de tab');
    assert.ok(!tab.includes('data-rj-open="klacht"') && spelen.includes('data-sp-open="klacht"'), 'de klacht staat bij Oordeel');
    // Het raster en elke optie van beide keuzelijsten.
    for (const k of ['zegezaal', 'galerij', 'weefsel']) assert.ok(nas.includes(`data-rj-menu="home_menu_rijk" data-rj-keuze="${k}"`), k);
    for (const k of ['ranglijst', 'seizoen']) assert.ok(nas.includes(`data-rj-nmenu="home_menu_rijk" data-rj-nkeuze="${k}"`), k);
    for (const k of ['wrok', 'tribunaal']) assert.ok(nas.includes(`data-rj-nmenu="home_menu_recht" data-rj-nkeuze="${k}"`), k);
  }
});

test('F6 rijk: de naslag heeft koppen per soort, de ingang noemt hoeveel', () => {
  const nas = naslagHtml(stand(), home);
  const koppen = [...nas.matchAll(/<h2 class="tl-kop">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(koppen, ['Zegezaal &amp; galerij', 'Kronieken en overzichten', 'Vensters van het Rijk', 'Recht &amp; Raad']);
  // 3 kaarten + 6 overzichten + 2 vensters + 2 van Recht & Raad.
  assert.match(rijkHtml(stand(), home), /<small>13 · kronieken, vensters, Recht &amp; Raad<\/small>/);
  // Zonder Home: alleen de overzichten (die komen uit de definities).
  assert.match(rijkHtml(stand(), []), /<small>6 · kronieken<\/small>/);
});

test('F6 rijk: een nieuwe Rijk-definitie die geen overzicht is, staat als daad in de tab', () => {
  const nieuw = { id: 'nieuwedaad', titel: 'Een nieuwe daad', icoon: '✨', tab: 'rijk', sleutels: ['cmd:nieuwedaad'], naar: () => ({ commando: 'nieuwedaad' }) };
  const h = rijkHtml(stand(), home, { acties: [...Acties.ACTIES, nieuw] });
  assert.ok(opens(h).includes('nieuwedaad'));
});

// ── F6 in de browser (vm met een nep-document): Naslag duwt een scherm; een rij daarin doet wat hij in de tab deed ──
function browser() {
  const vm = require('node:vm');
  const luisteraars = {};
  const el = { innerHTML: '', closest: () => null, contains: () => false, querySelectorAll: () => [], querySelector: () => null };
  const geopend = [];
  const keuzes = [];
  const geduwd = [];
  const kist = {
    document: {
      addEventListener: (t, f) => { (luisteraars[t] = luisteraars[t] || []).push(f); },
      getElementById: (id) => (id === 'rijk' ? el : null),
      createElement: () => ({ className: '', innerHTML: '' }),
      activeElement: null,
    },
    CSS: { escape: (x) => String(x) },
    console,
  };
  kist.window = kist;
  kist.self = kist;
  kist.Opmaak = require('../app/opmaak.js');
  kist.Acties = Acties;
  kist.Spelen = Spelen;
  kist.Tempel = { stand: stand(), homeBlokken: home, verversing: false, duw: (x) => { geduwd.push(x); return {}; } };
  kist.Actiescherm = { open: (id) => geopend.push(id), stuurHomeKeuze: (m, k) => keuzes.push([m, k]) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'rijk.js'), 'utf8'), kist);
  const klik = (dataset) => {
    const knop = { disabled: false, dataset };
    for (const f of luisteraars.click || []) f({ target: { closest: () => knop } });
  };
  kist.Rijk.teken();
  return { el, klik, geopend, keuzes, geduwd };
}

test('F6 rijk browser: Naslag duwt een scherm; een overzicht opent zijn vel, een venster gaat naar de bot', () => {
  const b = browser();
  assert.match(b.el.innerHTML, /data-rj-naslag="1"/);
  b.klik({ rjNaslag: '1' });
  assert.equal(b.geduwd.length, 1);
  assert.equal(b.geduwd[0].titel, 'Naslag');
  assert.match(b.geduwd[0].inhoud.className, /\brj-naslag-scherm\b/);
  assert.match(b.geduwd[0].inhoud.innerHTML, /data-rj-open="kroniek"/);
  b.klik({ rjOpen: 'kroniek' });
  b.klik({ rjNmenu: 'home_menu_recht', rjNkeuze: 'wrok' });
  b.klik({ rjMenu: 'home_menu_rijk', rjKeuze: 'galerij' });
  b.klik({ rjOpen: 'fluister' });
  assert.deepEqual(b.geopend, ['kroniek', 'fluister']);
  assert.deepEqual(b.keuzes, [['home_menu_recht', 'wrok'], ['home_menu_rijk', 'galerij']]);
});
