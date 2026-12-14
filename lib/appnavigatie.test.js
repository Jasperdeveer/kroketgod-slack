'use strict';

// De tabkeuze van De Tempel (app/navigatie.js): welke tab er getekend wordt, en wanneer het een herhaalde tik is.
const test = require('node:test');
const assert = require('node:assert/strict');
const { maakTabkeuze, TAB_ALIAS, doelUit } = require('../app/navigatie.js');

const TABS = ['vandaag', 'spelen', 'kanaal', 'rijk', 'ik'];
const bestaat = (naam) => TABS.includes(naam);
const nieuw = () => maakTabkeuze(bestaat);
const TS = '1765400000.000100';

test('uitloggen en weer inloggen op dezelfde pagina tekent Ik opnieuw', () => {
  const k = nieuw();
  assert.deepEqual(k.kies('ik'), { naam: 'ik', herhaal: false }); // binnen() na het eerste inloggen
  // Uitloggen staat in Ik; uitgelogd() zet elke tab naar het begin (naarBegin), en vergeet zo de huidige.
  k.vergeet();
  assert.equal(k.huidig(), null);
  // Het volgende lid logt in op dezelfde pagina: binnen() kiest weer 'ik' uit kg_tab, en die moet getekend worden.
  assert.deepEqual(k.kies('ik'), { naam: 'ik', herhaal: false });
  assert.equal(k.huidig(), 'ik');
});

test('kiest de code de tab die al open is, dan wordt hij toch getekend', () => {
  const k = nieuw();
  k.kies('spelen');
  // bijvoorbeeld binnen() zonder dat er uitgelogd is: geen herhaling, dus geen schermen weg en geen sprong naar boven
  assert.deepEqual(k.kies('spelen'), { naam: 'spelen', herhaal: false });
});

test('alleen een tik op de tab die al open is, is een herhaling', () => {
  const k = nieuw();
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: false }); // eerste keer: tekenen
  assert.deepEqual(k.kies('kanaal', { tik: true }), { naam: 'kanaal', herhaal: true });
  assert.equal(k.huidig(), 'kanaal');
  assert.deepEqual(k.kies('ik', { tik: true }), { naam: 'ik', herhaal: false });
  assert.equal(k.huidig(), 'ik');
});

test('tabkeuze: standaard vandaag', () => {
  const k = nieuw();
  assert.equal(k.kies('onbekend').naam, 'vandaag');
  for (const gevraagd of ['bestaat-niet', '', null, undefined, '__proto__', 'constructor', 'toString']) {
    assert.deepEqual(k.kies(gevraagd), { naam: 'vandaag', herhaal: false });
  }
});

test('tabkeuze: heiligdom en postvak worden vandaag', () => {
  assert.deepEqual({ ...TAB_ALIAS }, { heiligdom: 'vandaag', postvak: 'vandaag' });
  // Ook met een andere standaard: de oude namen gaan via TAB_ALIAS, niet via de terugval.
  const k = maakTabkeuze(bestaat, 'kanaal');
  assert.deepEqual(k.kies('onbekend'), { naam: 'kanaal', herhaal: false });
  assert.deepEqual(k.kies('heiligdom'), { naam: 'vandaag', herhaal: false });
  assert.deepEqual(k.kies('postvak'), { naam: 'vandaag', herhaal: false });
  // Een tik op een oude naam terwijl Vandaag al open is, is een herhaling van Vandaag.
  assert.deepEqual(k.kies('heiligdom', { tik: true }), { naam: 'vandaag', herhaal: true });
});

test('doel: een push of oude link naar heiligdom opent Vandaag, naar postvak Vandaag met het belletje', () => {
  assert.deepEqual(doelUit('heiligdom'), { scherm: 'vandaag', ts: null, bel: false });
  assert.deepEqual(doelUit('postvak'), { scherm: 'vandaag', ts: null, bel: true });
  assert.deepEqual(doelUit('postvak', TS), { scherm: 'vandaag', ts: null, bel: true });
  for (const tab of TABS) assert.deepEqual(doelUit(tab), { scherm: tab, ts: null, bel: false });
});

test('doel: een draad alleen in Het Kanaal en alleen met een ts in de vorm van Slack; onbekend is geen doel', () => {
  assert.deepEqual(doelUit('kanaal', TS), { scherm: 'kanaal', ts: TS, bel: false });
  assert.deepEqual(doelUit('kanaal', '<b>'), { scherm: 'kanaal', ts: null, bel: false });
  assert.deepEqual(doelUit('spelen', TS), { scherm: 'spelen', ts: null, bel: false });
  for (const vreemd of ['elders', '', null, undefined, '__proto__', 'constructor', 'javascript:alert(1)']) {
    assert.equal(doelUit(vreemd), null, String(vreemd));
  }
});

test('zoomUit houdt knijpen tegen: drie gesture-soorten, niet passief, met preventDefault', () => {
  const { zoomUit } = require('../app/navigatie.js');
  const gezet = [];
  zoomUit({ addEventListener: (soort, fn, opties) => gezet.push({ soort, fn, opties }) });
  assert.deepEqual(gezet.map((g) => g.soort).sort(), ['gesturechange', 'gestureend', 'gesturestart']);
  for (const g of gezet) {
    assert.equal(g.opties && g.opties.passive, false);
    let tegen = 0;
    g.fn({ preventDefault: () => { tegen += 1; } });
    assert.equal(tegen, 1);
  }
});

// De onderrand van een beginscherm-app op een iPhone (gemeten in de simulator, iPhone 18 Pro, iOS 27: scherm 402×874,
// veilige zone onder 34, statusbalk 62). Toestand 1 (verse start): de laag is 874 hoog maar 62 omhoog geschoven
// (scrollY en visualViewport.offsetTop -62) en tikken landen 62px verschoven. Toestand 2 (na scrollTo(0,0)): de laag
// is 812 hoog, de strook van 62 eronder tekent iOS, en de thuisbalk valt in die strook.
const basis = { standalone: true, schermB: 402, schermH: 874, innerB: 402, innerH: 812, safeOnder: 34, scrollY: 0, vvTop: 0, vvH: 812, veldFocus: false };

test('onderrand: toestand 2 (laag 812 van 874) heeft geen thuisbalkruimte nodig', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand(basis), { herstel: false, onder: 0 });
});

test('onderrand: toestand 1 (laag 62 omhoog) wordt hersteld met scrollTo, en tot dan de volle thuisbalkruimte', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, innerH: 874, vvH: 874, scrollY: -62, vvTop: -62 }), { herstel: true, onder: 34 });
  assert.equal(onderrand({ ...basis, innerH: 874, vvH: 874, scrollY: 0, vvTop: -62 }).herstel, true);
});

test('onderrand: zonder de iOS-fout (laag tot de onderrand) de volle thuisbalkruimte', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, innerH: 874, vvH: 874 }), { herstel: false, onder: 34 });
});

test('onderrand: een strook kleiner dan de thuisbalk laat het verschil over', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, innerH: 854, vvH: 854 }), { herstel: false, onder: 14 });
});

test('onderrand: dwars meet tegen de korte kant van het scherm', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, innerB: 874, innerH: 402, vvH: 402, safeOnder: 21 }), { herstel: false, onder: 21 });
});

test('onderrand: niet meten in de browser, met het toetsenbord open of met een veld in focus', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, standalone: false }), { herstel: false, onder: null });
  assert.deepEqual(onderrand({ ...basis, innerH: 700, vvH: 400 }), { herstel: false, onder: null });
  assert.deepEqual(onderrand({ ...basis, veldFocus: true }), { herstel: false, onder: null });
});

test('onderrand: onzin uit de browser (NaN, 0) geeft geen marge maar laat de CSS staan', () => {
  const { onderrand } = require('../app/navigatie.js');
  assert.deepEqual(onderrand({ ...basis, schermH: 0, schermB: 0 }), { herstel: false, onder: null });
  assert.deepEqual(onderrand({ ...basis, safeOnder: NaN }), { herstel: false, onder: null });
});

test('typtIn: tekstvelden openen het toetsenbord, knoppen en vinkjes niet', () => {
  const { typtIn } = require('../app/navigatie.js');
  const veld = (tag, extra = {}) => ({ tagName: tag, type: extra.type, isContentEditable: !!extra.bewerkbaar, readOnly: !!extra.alleenLezen, disabled: !!extra.uit, isConnected: true, closest: () => null });
  assert.equal(typtIn(veld('TEXTAREA')), true);
  assert.equal(typtIn(veld('INPUT', { type: 'text' })), true);
  assert.equal(typtIn(veld('INPUT', { type: 'search' })), true);
  assert.equal(typtIn(veld('INPUT', { type: 'number' })), true);
  assert.equal(typtIn(veld('DIV', { bewerkbaar: true })), true);
  assert.equal(typtIn(veld('INPUT', { type: 'checkbox' })), false);
  assert.equal(typtIn(veld('INPUT', { type: 'button' })), false);
  assert.equal(typtIn(veld('BUTTON')), false);
  assert.equal(typtIn(veld('TEXTAREA', { alleenLezen: true })), false);
  assert.equal(typtIn(veld('INPUT', { type: 'text', uit: true })), false);
  assert.equal(typtIn(null), false);
});

test('typtIn: een veld dat weg is, verborgen of inert, telt niet (anders blijft de tabbalk weg)', () => {
  const { typtIn } = require('../app/navigatie.js');
  const basis = { tagName: 'TEXTAREA', isConnected: true, closest: () => null };
  assert.equal(typtIn(basis), true);
  assert.equal(typtIn({ ...basis, isConnected: false }), false, 'uit de pagina gehaald terwijl het focus had');
  assert.equal(typtIn({ ...basis, closest: (sel) => (/\[inert\]/.test(sel) ? {} : null) }), false, 'onder een inert scherm');
  assert.equal(typtIn({ ...basis, closest: (sel) => (/\[hidden\]/.test(sel) ? {} : null) }), false, 'in een verborgen tab');
});

// ── Tempel 3, F5: na elke manier van sluiten reageert de tabbalk meteen ──
// navigatie.js in een nep-DOM (vm). Een vel sluit via Navigatie.weg (Sluiten, vegen, de laag, Klaar: allemaal
// sluitVel → verwijderVel → weg). De laag mag vanaf het begin van het wegschuiven geen tikken meer vangen, body.vel-open
// gaat meteen weg, en ook als de animatie nooit klaarkomt (iOS pauzeert animaties soms) is het vel na even echt weg.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
class Knoop {
  constructor(id) {
    this.id = id || '';
    this.kinderen = [];
    this.ouder = null;
    this.hidden = false;
    this.inert = false;
    this.style = {};
    this.klassen = new Set();
    this.luisteraars = {};
    this.wazig = 0;
  }
  get classList() {
    const k = this.klassen;
    return {
      add: (...c) => c.forEach((x) => k.add(x)), remove: (...c) => c.forEach((x) => k.delete(x)), contains: (c) => k.has(c),
      toggle: (c, aan) => { if (aan === undefined ? !k.has(c) : aan) k.add(c); else k.delete(c); },
    };
  }
  get childElementCount() { return this.kinderen.length; }
  get children() { return this.kinderen; }
  get lastElementChild() { return this.kinderen.at(-1) || null; }
  get isConnected() { let e = this; while (e.ouder) e = e.ouder; return e.id === 'wortel'; }
  append(k) { k.remove(); k.ouder = this; this.kinderen.push(k); }
  remove() { if (!this.ouder) return; this.ouder.kinderen = this.ouder.kinderen.filter((x) => x !== this); this.ouder = null; }
  contains(k) { for (let e = k; e; e = e.ouder) if (e === this) return true; return false; }
  addEventListener(t, f) { (this.luisteraars[t] = this.luisteraars[t] || []).push(f); }
  querySelector() { return new Knoop(); }
  querySelectorAll() { return []; }
  blur() { this.wazig += 1; }
}
function laadNavigatie({ animatie = 'klaar' } = {}) {
  const wortel = new Knoop('wortel');
  const els = { vellen: new Knoop('vellen'), laag: new Knoop('laag') };
  wortel.append(els.vellen);
  wortel.append(els.laag);
  const body = new Knoop('body');
  wortel.append(body);
  const document = {
    body, activeElement: body, hidden: false,
    getElementById: (id) => els[id] || null,
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, createElement: () => new Knoop(),
    documentElement: new Knoop(),
  };
  const kist = {
    document, navigator: { userAgent: 'Node', maxTouchPoints: 0 }, matchMedia: () => ({ matches: false }),
    setTimeout, clearTimeout, queueMicrotask, console, performance, requestAnimationFrame: (f) => setTimeout(f, 0),
    addEventListener() {}, removeEventListener() {}, history: { pushState() {}, go() {} }, innerWidth: 390, innerHeight: 844,
  };
  kist.window = kist;
  kist.window.TempelInstellingen = { randVeeg: 24 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'navigatie.js'), 'utf8'), kist);
  const nieuwVel = () => {
    const el = new Knoop();
    el.animate = () => ({ finished: animatie === 'hangt' ? new Promise(() => {}) : Promise.resolve() });
    return el;
  };
  return { N: kist.Navigatie, els, document, nieuwVel };
}
const even = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('sluiten (F5): de laag vangt vanaf het begin van het wegschuiven niets meer, body.vel-open is meteen weg', async () => {
  const { N, els, document, nieuwVel } = laadNavigatie();
  const vel = nieuwVel();
  N.toonVel(vel, {});
  assert.equal(els.laag.hidden, false);
  assert.ok(document.body.klassen.has('vel-open'));
  assert.ok(!els.laag.klassen.has('laag--weg'));
  const klaar = N.weg(vel);
  assert.ok(els.laag.klassen.has('laag--weg'), 'meteen: de laag laat tikken door (naar de tabbalk)');
  assert.ok(!document.body.klassen.has('vel-open'), 'meteen: de Tempel schuift terug');
  assert.equal(vel.inert, true);
  await klaar;
  assert.equal(els.vellen.childElementCount, 0);
  assert.equal(els.laag.hidden, true);
});

test('sluiten (F5): hangt de animatie, dan is het vel na even toch weg en blijft er geen slot achter', async () => {
  const { N, els, document, nieuwVel } = laadNavigatie({ animatie: 'hangt' });
  const vel = nieuwVel();
  N.toonVel(vel, {});
  N.weg(vel);
  await even(700);
  assert.equal(vel.isConnected, false, 'het vel is weg');
  assert.equal(els.laag.hidden, true, 'geen laag');
  assert.ok(!document.body.klassen.has('vel-open'));
  // Een nieuw vel daarna werkt gewoon.
  const nog = nieuwVel();
  N.toonVel(nog, {});
  assert.equal(els.laag.hidden, false);
  assert.ok(!els.laag.klassen.has('laag--weg'), 'een nieuw vel krijgt een laag die weer tikken vangt');
});

test('sluiten (F5): een veld met focus in het vel gaat eerst uit focus (het toetsenbord; volgOnderrand meet opnieuw)', async () => {
  const { N, document, nieuwVel } = laadNavigatie();
  const vel = nieuwVel();
  const veld = new Knoop();
  vel.append(veld);
  N.toonVel(vel, {});
  document.activeElement = veld;
  await N.weg(vel);
  assert.equal(veld.wazig, 1);
});

test('sluiten (F5): sluit het ene vel terwijl een ander net opengaat, dan houdt het nieuwe zijn laag', async () => {
  const { N, els, document, nieuwVel } = laadNavigatie();
  const a = nieuwVel();
  N.toonVel(a, {});
  const klaar = N.weg(a);
  const b = nieuwVel();
  N.toonVel(b, {});
  assert.ok(!els.laag.klassen.has('laag--weg'));
  await klaar;
  assert.equal(els.laag.hidden, false);
  assert.ok(document.body.klassen.has('vel-open'));
  assert.deepEqual(els.vellen.kinderen, [b]);
});
