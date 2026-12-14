// Tests van app/invoer.js: de bouwstenen voor invoer van De Tempel 2.0 (raster, kaarten, getal, keuzes, tekst).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Invoer = require('../app/invoer.js');

const LEDEN = [
  { id: 'UA', naam: 'Alfa', punten: 16, rang: 'Frituurridder' },
  { id: 'UB', naam: '<b>Bravo</b>', punten: 14 },
  { id: 'UC', naam: 'Charlie "C"' },
];
const alles = () => [
  Invoer.ledenRaster(LEDEN, { naam: 'wie', meer: true, gekozen: ['UB'] }),
  Invoer.lidKaarten(LEDEN, { naam: 'wie', gekozen: ['UB'] }),
  Invoer.getalKiezer({ naam: 'aantal', waarde: 2, max: 9, uitleg: 'u <i>offert</i>' }),
  Invoer.keuzeKnoppen([{ waarde: 'a', tekst: 'Ja' }, { waarde: 'b', tekst: 'Nee' }], { naam: 'k', gekozen: 'a' }),
  Invoer.tekstVak({ naam: 'reden', hint: 'Waarom "zo"?' }),
];

test('invoer: ledenRaster ontsnapt namen en markeert de gekozene', () => {
  const h = Invoer.ledenRaster([{ id: 'UB', naam: '<b>Bravo</b>' }, { id: 'UA', naam: 'Alfa' }], { naam: 'wie', gekozen: ['UB'] });
  assert.ok(h.includes('&lt;b&gt;'));
  assert.ok(!h.includes('<b>Bravo'));
  assert.ok(h.includes('data-lid="UB"'));
  assert.ok(h.includes('aria-pressed="true"'));
  assert.ok(h.includes('aria-pressed="false"'));
});

test('invoer: ledenRaster en lidKaarten delen het data-lid en aria-pressed contract', () => {
  for (const h of [Invoer.ledenRaster(LEDEN, { naam: 'wie', gekozen: ['UA'] }), Invoer.lidKaarten(LEDEN, { naam: 'wie', gekozen: ['UA'] })]) {
    assert.equal((h.match(/data-lid="/g) || []).length, 3);
    assert.equal((h.match(/aria-pressed="true"/g) || []).length, 1);
    assert.ok(h.includes('data-naam="wie"'));
  }
  assert.ok(Invoer.ledenRaster(LEDEN, { naam: 'w', meer: true }).includes('inv-meer'));
  assert.ok(Invoer.lidKaarten(LEDEN, { naam: 'w' }).includes('16'));
});

test('invoer: getalKiezer zonder max kent alleen een ondergrens', () => {
  assert.equal(Invoer.stap(1, -1, { min: 1 }), 1);
  assert.equal(Invoer.stap(5, 1, { min: 1 }), 6);
  assert.equal(Invoer.stap(5, 1, { min: 1, max: 5 }), 5);
  assert.equal(Invoer.stap(5, 1, { min: 1, max: null }), 6);
  const h = Invoer.getalKiezer({ naam: 'aantal' });
  assert.ok(h.includes('data-stap="-1"') && h.includes('data-stap="1"') && h.includes('<output'));
  assert.ok(!h.includes('data-max'));
  assert.ok(Invoer.getalKiezer({ naam: 'aantal', max: 7 }).includes('data-max="7"'));
});

test('invoer: waardenUit voegt items samen', () => {
  assert.deepEqual(Invoer.waardenUit([
    { naam: 'wie', soort: 'lijst', waarde: 'UA' }, { naam: 'wie', soort: 'lijst', waarde: 'UB' },
    { naam: 'n', soort: 'getal', waarde: '3' }, { naam: 'r', soort: 'tekst', waarde: 'hoi' },
    { naam: 'k', soort: 'een', waarde: 'a' },
  ]), { wie: ['UA', 'UB'], n: 3, r: 'hoi', k: 'a' });
});

test('invoer: geen select of inline stijl', () => {
  for (const h of alles()) {
    assert.ok(!h.includes('<select'));
    assert.ok(!h.includes('style='));
  }
  assert.ok(alles()[4].includes('&quot;zo&quot;'));
  assert.ok(alles()[2].includes('&lt;i&gt;'));
});

test('invoer: keuzeKnoppen 2 tot 4, tekstVak maxlength', () => {
  const o = (n) => Array.from({ length: n }, (_, i) => ({ waarde: 'w' + i, tekst: 'T' + i }));
  assert.equal((Invoer.keuzeKnoppen(o(9), { naam: 'k' }).match(/data-waarde=/g) || []).length, 4);
  assert.ok(Invoer.tekstVak({ naam: 'r' }).includes('maxlength="2000"'));
  assert.ok(Invoer.tekstVak({ naam: 'r', max: 50 }).includes('maxlength="50"'));
});

test('invoer: raakvlak-klassen', () => {
  for (const h of alles().slice(0, 4)) {
    const knoppen = h.match(/<button[^>]*>/g) || [];
    assert.ok(knoppen.length > 0);
    for (const k of knoppen) assert.ok(/class="[^"]*\binv-knop\b/.test(k), k);
  }
  const css = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.css'), 'utf8');
  assert.match(css, /\.inv-knop\s*\{[^}]*min-height:\s*44px/);
});

test('invoer: grenzenUit houdt min 0 aan en valt alleen terug op 1 bij een ontbrekende of onleesbare min', () => {
  assert.deepEqual(Invoer.grenzenUit({ min: '0', max: '5' }), { min: 0, max: 5 });
  assert.deepEqual(Invoer.grenzenUit({}), { min: 1, max: null });
  assert.deepEqual(Invoer.grenzenUit({ min: undefined, max: undefined }), { min: 1, max: null });
  assert.deepEqual(Invoer.grenzenUit({ min: 'abc', max: 'xyz' }), { min: 1, max: null });
  assert.deepEqual(Invoer.grenzenUit({ min: '', max: '' }), { min: 1, max: null });
  assert.deepEqual(Invoer.grenzenUit({ min: '3', max: '0' }), { min: 3, max: 0 });
  // min 0 komt er via de gerenderde data-min ook echt doorheen
  const m = /data-min="([^"]*)"/.exec(Invoer.getalKiezer({ naam: 'n', min: 0, waarde: 0 }));
  assert.equal(Invoer.stap(0, -1, Invoer.grenzenUit({ min: m[1] })), 0);
  assert.equal(Invoer.stap(0, 1, Invoer.grenzenUit({ min: m[1] })), 1);
});

test('invoer: label is de toegankelijke naam, naam blijft de sleutel', () => {
  const lijst = [
    Invoer.ledenRaster(LEDEN, { naam: 'wie', label: 'Wie eert u?' }),
    Invoer.lidKaarten(LEDEN, { naam: 'wie', label: 'Wie eert u?' }),
    Invoer.getalKiezer({ naam: 'wie', label: 'Wie eert u?' }),
    Invoer.keuzeKnoppen(['a', 'b'], { naam: 'wie', label: 'Wie eert u?' }),
    Invoer.tekstVak({ naam: 'wie', hint: 'Typ', label: 'Wie eert u?' }),
  ];
  for (const h of lijst) {
    assert.ok(h.includes('aria-label="Wie eert u?"'), h);
    assert.ok(h.includes('data-naam="wie"'), h);
  }
  // Zonder label blijft het zoals het was.
  assert.ok(Invoer.ledenRaster(LEDEN, { naam: 'wie' }).includes('aria-label="wie"'));
  assert.ok(Invoer.tekstVak({ naam: 'reden', hint: 'Waarom?' }).includes('aria-label="Waarom?"'));
  assert.ok(Invoer.keuzeKnoppen(['a'], { naam: 'k', label: '<i>' }).includes('aria-label="&lt;i&gt;"'));
});
