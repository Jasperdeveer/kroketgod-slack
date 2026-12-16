// Tests voor de kring, de snippers en de alibi's van De Rotte Kroket 2 (puur). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  maakHintplan, hintVoor, vrijgesproken, nogVerdacht, kiesAlibi, onthoud, HINTZINNEN, ALIBI_TELLERS, GEHEUGEN,
} = require('./rottehints.js');

const rij = (n) => Array.from({ length: n }, (_, i) => `U${i}`);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plan = (s) => {
  const verdachten = rij(5 + (s % 8));
  const verrader = verdachten[s % verdachten.length];
  return { verdachten, verrader, p: maakHintplan({ verrader, verdachten, rng: mulberry32(s) }) };
};

test('kring: de verrader plus twee anderen; geen hint of snipper noemt ze, 1000 rondes met 5 t/m 12 verdachten', () => {
  for (let s = 0; s < 1000; s++) {
    const { verdachten, verrader, p } = plan(s);
    assert.equal(p.kring.length, 3); assert.ok(p.kring.includes(verrader)); assert.equal(new Set(p.kring).size, 3);
    assert.ok(p.kring.every((id) => verdachten.includes(id)));
    const genoemd = [p.hints[3], p.hints[4], ...Object.values(p.snippers).map((x) => x.over)].filter(Boolean);
    assert.ok(genoemd.every((id) => !p.kring.includes(id)));
    assert.deepEqual(Object.keys(p.snippers).sort(), [...verdachten].sort());
    assert.equal(p.snippers[verrader].soort, 'leeg');
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'leeg').length, 1);
    for (const [id, x] of Object.entries(p.snippers)) if (x.soort === 'niet') { assert.notEqual(x.over, id); assert.notEqual(x.over, p.hints[3]); }
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'aangebrand').length, 1);
    assert.notEqual(p.hints[3], p.hints[4]); assert.ok(p.hints[4]);
    assert.ok(Object.values(p.snippers).some((x) => x.over === p.hints[4])); // donderdag bevestigt een snipper
  }
});

test('snippers: zo gelijk mogelijk verdeeld (verschil hoogstens 1 tussen de meest en minst genoemde)', () => {
  for (let s = 0; s < 4000; s++) {
    const { verdachten, p } = plan(s);
    const buitenstaanders = verdachten.filter((id) => !p.kring.includes(id) && id !== p.hints[3]);
    const tel = Object.fromEntries(buitenstaanders.map((id) => [id, 0]));
    for (const x of Object.values(p.snippers)) if (x.soort === 'niet') tel[x.over]++;
    const waarden = Object.values(tel);
    assert.ok(Math.max(...waarden) - Math.min(...waarden) <= 1, `ronde ${s}: ${JSON.stringify(tel)}`);
  }
});

test('maakHintplan: ook met een constante rng (0 en 0.999999) blijven kring, leeg en aangebrand kloppen', () => {
  for (const waarde of [0, 0.999999]) for (let n = 5; n <= 12; n++) for (let v = 0; v < n; v++) {
    const verdachten = rij(n);
    const p = maakHintplan({ verrader: verdachten[v], verdachten, rng: () => waarde });
    assert.equal(new Set(p.kring).size, 3);
    assert.ok(p.kring.includes(verdachten[v]));
    assert.ok(p.kring.every((id) => verdachten.includes(id)));
    assert.equal(p.snippers[verdachten[v]].soort, 'leeg');
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'leeg').length, 1);
    assert.equal(Object.values(p.snippers).filter((x) => x.soort === 'aangebrand').length, 1);
    assert.equal(Object.keys(p.snippers).length, n);
    const genoemd = [p.hints[3], p.hints[4], ...Object.values(p.snippers).map((x) => x.over)].filter(Boolean);
    assert.ok(genoemd.every((id) => !p.kring.includes(id)));
    assert.notEqual(p.hints[3], p.hints[4]);
    assert.ok(Object.values(p.snippers).some((x) => x.over === p.hints[4]));
  }
});

test('maakHintplan: zelfde rng geeft hetzelfde plan', () => {
  const verdachten = rij(8);
  const a = maakHintplan({ verrader: 'U2', verdachten, rng: mulberry32(7) });
  const b = maakHintplan({ verrader: 'U2', verdachten, rng: mulberry32(7) });
  assert.deepEqual(a, b);
});

test('hintVoor: volgens plan, vervalst, en de donderdag na een vervalsing die de donderdagnaam al vrijsprak', () => {
  const ronde = { verdachten: rij(6), hints: { 3: 'U3', 4: 'U4' }, aanwijzingen: [], vervalsing: null };
  assert.deepEqual(hintVoor(ronde, 3), { vrij: 'U3', vervalst: false });
  assert.deepEqual(hintVoor(ronde, 4), { vrij: 'U4', vervalst: false });
  assert.deepEqual(hintVoor({ ...ronde, vervalsing: { dag: 3, vrij: 'U0' } }, 3), { vrij: 'U0', vervalst: true });
  const na = { ...ronde, vervalsing: { dag: 3, vrij: 'U4' }, aanwijzingen: [{ dag: 3, vrij: 'U4', vervalst: true }] };
  assert.deepEqual(hintVoor(na, 4), { vrij: 'U3', vervalst: false });
});

test('hintVoor: een ronde zonder hints (oude regels) of een vervalsing op donderdag', () => {
  assert.deepEqual(hintVoor({ verdachten: rij(5) }, 3), { vrij: null, vervalst: false });
  const ronde = { verdachten: rij(6), hints: { 3: 'U3', 4: 'U4' }, aanwijzingen: [{ dag: 3, vrij: 'U3', vervalst: false }], vervalsing: { dag: 4, vrij: 'U1' } };
  assert.deepEqual(hintVoor(ronde, 4), { vrij: 'U1', vervalst: true });
});

test('vrijgesproken en nogVerdacht: volgorde van verdachten, zonder dubbelen en zonder lege vrijspraak', () => {
  const ronde = { verdachten: rij(6), aanwijzingen: [{ dag: 3, vrij: 'U4' }, { dag: 4, vrij: 'U1' }, { dag: 4, vrij: null }] };
  assert.deepEqual(vrijgesproken(ronde), ['U4', 'U1']);
  assert.deepEqual(nogVerdacht(ronde), ['U0', 'U2', 'U3', 'U5']);
  assert.deepEqual(nogVerdacht({ verdachten: rij(3) }), ['U0', 'U1', 'U2']);
});

test('nogVerdacht: nooit korter dan drie, ook niet met elke mogelijke vervalsing', () => {
  for (let n = 5; n <= 12; n++) {
    const verdachten = rij(n);
    for (let s = 0; s < 20; s++) {
      const p = maakHintplan({ verrader: verdachten[s % n], verdachten, rng: mulberry32(n * 100 + s) });
      for (const dag of [3, 4]) for (const doel of verdachten) {
        const basis = { verdachten, ...p, aanwijzingen: [], vervalsing: null };
        const eerste = hintVoor({ ...basis, vervalsing: dag === 3 ? { dag, vrij: doel } : null }, 3);
        const aanwijzingen = [{ dag: 3, ...eerste }];
        if (dag === 4 && eerste.vrij === doel) continue; // wie al is vrijgesproken, kan niet nog eens
        const tweede = hintVoor({ ...basis, aanwijzingen, vervalsing: dag === 4 ? { dag, vrij: doel } : null }, 4);
        aanwijzingen.push({ dag: 4, ...tweede });
        assert.notEqual(tweede.vrij, eerste.vrij);
        const over = nogVerdacht({ verdachten, aanwijzingen });
        assert.ok(over.length >= 3, `n=${n} dag=${dag} doel=${doel}: ${over.length}`);
      }
    }
  }
});

test('kiesAlibi: alleen zinnen die bij het feit passen, slaat het geheugen over, liefst een daad die wel gebeurde', () => {
  const feiten = { geofferd: true, duelGewonnen: false };
  const { sleutel, zin } = kiesAlibi({ feiten, geheugen: [], rng: () => 0 });
  assert.match(sleutel, /^geofferd:waar:\d$/);
  assert.ok(HINTZINNEN.geofferd[1].includes(zin));
  const vol = [0, 1, 2].map((i) => `geofferd:waar:${i}`);
  const tweede = kiesAlibi({ feiten, geheugen: vol, rng: () => 0 });
  assert.match(tweede.sleutel, /^duelGewonnen:onwaar:\d$/);
  assert.ok(HINTZINNEN.duelGewonnen[0].includes(tweede.zin));
  // alles al gebruikt: dan toch een zin, nooit null
  const alles = [...vol, ...[0, 1, 2].map((i) => `duelGewonnen:onwaar:${i}`)];
  const derde = kiesAlibi({ feiten, geheugen: alles, rng: () => 0 });
  assert.ok(derde && typeof derde.zin === 'string' && derde.zin.includes('{naam}'));
});

test('kiesAlibi: negeert onbekende feiten en geeft bij een willekeurige rng altijd een geldige sleutel', () => {
  const feiten = { onbekend: true, heeftTitel: true, gegund: false };
  const rng = mulberry32(3);
  let geheugen = [];
  for (let i = 0; i < 40; i++) {
    const { sleutel, zin } = kiesAlibi({ feiten, geheugen, rng });
    const [feit, vorm, nr] = sleutel.split(':');
    assert.ok(['heeftTitel', 'gegund'].includes(feit));
    assert.equal(HINTZINNEN[feit][vorm === 'waar' ? 1 : 0][Number(nr)], zin);
    geheugen = onthoud(geheugen, sleutel);
  }
});

test('onthoud: nieuwste achteraan, hoogstens twaalf', () => {
  assert.equal(GEHEUGEN, 12);
  assert.deepEqual(onthoud(['a'], 'b'), ['a', 'b']);
  let g = [];
  for (let i = 0; i < 20; i++) g = onthoud(g, `k${i}`);
  assert.equal(g.length, 12);
  assert.equal(g[0], 'k8'); assert.equal(g[11], 'k19');
  const oud = ['a'];
  onthoud(oud, 'b');
  assert.deepEqual(oud, ['a']); // het origineel blijft heel
});

test('ALIBI_TELLERS: de vier tellers die de bot al bijhoudt', () => {
  assert.deepEqual(ALIBI_TELLERS, { visioen: 'visioen', roofGepleegd: 'roof_poging', geboden: 'veiling_bod', gegund: 'gunst' });
  for (const feit of Object.keys(ALIBI_TELLERS)) assert.ok(HINTZINNEN[feit]);
});

test('HINTZINNEN: per feit en vorm minstens drie zinnen, elke zin noemt {naam}, geen zin noemt de verrader, geen dubbele', () => {
  const alle = [];
  assert.equal(Object.keys(HINTZINNEN).length, 11);
  for (const [feit, vormen] of Object.entries(HINTZINNEN)) {
    assert.equal(vormen.length, 2, feit);
    for (const zinnen of vormen) {
      assert.ok(zinnen.length >= 3, feit);
      for (const zin of zinnen) {
        assert.ok(zin.includes('{naam}'), zin);
        assert.doesNotMatch(zin, /de verrader/i);
        alle.push(zin);
      }
    }
  }
  assert.equal(new Set(alle).size, alle.length);
});
