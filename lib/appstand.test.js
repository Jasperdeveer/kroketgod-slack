// Tests voor lib/appstand.js: de stand van één lid, veld voor veld opgebouwd uit ruwe botdata (Tempel 2.0).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bouwStand, TOEGESTAAN } = require('./appstand.js');

function bron(extra = {}) {
  return {
    userId: 'UA',
    members: { UA: { bijnaam: 'Alfa' }, UB: { bijnaam: 'Bravo' }, UC: { bijnaam: 'Charlie' } },
    scores: { UA: 16, UB: 14, UC: 9 },
    roem: { UA: 19 },
    rangVan: (r) => ({ emoji: ':fries:', naam: r >= 10 ? 'Frituurknaap' : 'Pitloze' }),
    volgendeVan: (r) => (r < 30 ? { drempel: 30, kort: 'Frituurridder' } : null),
    opdrachten: { dag: [{ tekst: 'Dag een', nu: 1, doel: 3, beloning: 2, klaar: false }], week: [{ tekst: 'Week een', nu: 5, doel: 5, beloning: 4, klaar: true }] },
    beurt: { acties: [{ action_id: 'knop_a', tekst: 'Doe' }], status: ['Status een'], deadlines: [] },
    vandaag: ['Regel een'],
    titels: [{ naam: 'Titel', emoji: ':crown:', behaald: true }],
    rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
    commandos: [{ woord: 'stand', gebruik: '/kroketgod stand', verwacht: '', admin: false }],
    ...extra,
  };
}

test('stand: ik heeft punten, roem, positie en van', () => {
  const s = bouwStand(bron());
  assert.equal(s.ik.id, 'UA');
  assert.equal(s.ik.naam, 'Alfa');
  assert.equal(s.ik.punten, 16);
  assert.equal(s.ik.roem, 19);
  assert.equal(s.ik.positie, 1);
  assert.equal(s.ik.van, 3);
  assert.deepEqual(s.ik.volgende, { kort: 'Frituurridder', nog: 11 });
});

test('stand: leden gesorteerd op punten, alleen bestaande leden', () => {
  const s = bouwStand(bron({ scores: { UA: 3, UB: 14, UC: 9, UZ: 99 } }));
  assert.deepEqual(s.leden.map((l) => l.id), ['UB', 'UC', 'UA']);
  assert.ok(!JSON.stringify(s).includes('UZ'));
});

test('stand: alleen toegestane sleutels', () => {
  const s = bouwStand(bron({ verborgenHand: 'UB', verrader: 'UC', perkament: { tekst: 'geheim' } }));
  for (const k of Object.keys(s)) assert.ok(TOEGESTAAN.includes(k), k);
  const j = JSON.stringify(s);
  for (const w of ['verborgenHand', 'verrader', 'perkament']) assert.ok(!j.includes(w), w);
});

test("stand: beheercommando's alleen voor de beheerder", () => {
  const commandos = [
    { woord: 'stand', gebruik: 'a', verwacht: '', admin: false },
    { woord: 'ban', gebruik: 'b', verwacht: '', admin: true },
  ];
  const nee = bouwStand(bron({ commandos }));
  assert.deepEqual(nee.commandos.map((c) => c.woord), ['stand']);
  // De rang Opperkroket (het decreet) is niet de beheerder: die ziet de beheerregels niet.
  const opper = bouwStand(bron({ commandos, rollen: { opperkroket: true, beheerder: false, profeet: false, zwarteKorst: false } }));
  assert.deepEqual(opper.commandos.map((c) => c.woord), ['stand']);
  assert.equal(opper.rollen.opperkroket, true);
  const ja = bouwStand(bron({ commandos, rollen: { opperkroket: false, beheerder: true, profeet: false, zwarteKorst: false } }));
  assert.deepEqual(ja.commandos.map((c) => c.woord), ['stand', 'ban']);
  assert.equal(ja.rollen.beheerder, true);
  assert.ok(ja.commandos.every((c) => !('admin' in c)));
});

test('stand: naam valt terug op lege tekst, positie null zonder plek in de ranglijst', () => {
  const s = bouwStand(bron({ userId: 'UZ', members: { UA: { bijnaam: 'Alfa' }, UB: {} } }));
  assert.equal(s.leden.find((l) => l.id === 'UB').naam, '');
  assert.equal(s.ik.naam, '');
  assert.equal(s.ik.positie, null);
  assert.equal(s.ik.van, 2);
  assert.deepEqual(s.rollen, { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false });
});

test('stand: geen vijand → null', () => {
  assert.equal(bouwStand(bron()).vijand, null);
  assert.equal(bouwStand(bron()).seizoen, null);
});

test('stand: opdrachten krijgen wanneer', () => {
  const o = bouwStand(bron()).beurt.opdrachten;
  assert.equal(o[0].wanneer, 'dag');
  assert.equal(o[1].wanneer, 'week');
});

test('stand: beurt houdt status en deadlines, veld voor veld', () => {
  const s = bouwStand(bron({ beurt: {
    acties: [{ action_id: 'a1', tekst: 'Een', value: 'v', geheim: 'x' }],
    status: ['Regel'],
    deadlines: [{ tekst: 'Voor acht', geheim: 'x', knoppen: [{ action_id: 'k1', tekst: 'Ja', value: '1', geheim: 'x' }] }],
  } }));
  assert.deepEqual(s.beurt.status, ['Regel']);
  assert.deepEqual(s.beurt.acties, [{ action_id: 'a1', tekst: 'Een', value: 'v', status: '' }]);
  assert.deepEqual(s.beurt.deadlines, [{ tekst: 'Voor acht', knoppen: [{ action_id: 'k1', tekst: 'Ja', value: '1' }] }]);
  assert.ok(!JSON.stringify(s).includes('geheim'));
});

test('stand: vijand en seizoen veld voor veld, geen volgende bij top', () => {
  const s = bouwStand(bron({
    roem: { UA: 40 },
    vijand: { naam: 'Snack', emoji: ':x:', beeld: 'https://x.nl/a.png', hp: 5, maxHp: 10, schade: 2, strijders: 3, aanvallenOver: 1, knoppen: [{ action_id: 'val', tekst: 'Val aan', geheim: 'x' }] },
    seizoen: { nummer: 2, naam: 'Winter', fase: 'midden', week: 3, voortgang: 0.5, bijdrage: 7, geheim: 'x' },
  }));
  assert.equal(s.ik.volgende, null);
  assert.equal(s.vijand.hp, 5);
  assert.deepEqual(s.vijand.knoppen, [{ action_id: 'val', tekst: 'Val aan' }]);
  assert.deepEqual(s.seizoen, { nummer: 2, naam: 'Winter', fase: 'midden', week: 3, voortgang: 0.5, bijdrage: 7 });
  assert.ok(!JSON.stringify(s).includes('geheim'));
});

test('stand: actieknoppen houden hun statusregel, anders lege tekst', () => {
  const s = bouwStand(bron({ beurt: {
    acties: [{ action_id: 'open_offer', tekst: 'Offeren', status: 'Nog 2 offers vandaag', geheim: 'x' }, { action_id: 'handdruk_UB', tekst: 'Bravo' }],
    status: [],
    deadlines: [{ tekst: 'Voor acht', knoppen: [{ action_id: 'k1', tekst: 'Ja', status: 'nee' }] }],
  } }));
  assert.deepEqual(s.beurt.acties, [
    { action_id: 'open_offer', tekst: 'Offeren', status: 'Nog 2 offers vandaag' },
    { action_id: 'handdruk_UB', tekst: 'Bravo', status: '' },
  ]);
  // Alleen de actieknoppen hebben een statusregel; deadlineknoppen niet.
  assert.deepEqual(s.beurt.deadlines[0].knoppen, [{ action_id: 'k1', tekst: 'Ja' }]);
  assert.ok(!JSON.stringify(s).includes('geheim'));
});

test('stand: opdrachten met noot, de boetedoening als laatste dag-opdracht', () => {
  const s = bouwStand(bron({ opdrachten: {
    dag: [
      { tekst: 'Dag een', nu: 0, doel: 3, beloning: 2, klaar: false, noot: 'herkansing' },
      { tekst: 'Dag twee', nu: 0, doel: 1, beloning: 1, klaar: false, noot: 'vandaag niet haalbaar', geheim: 'x' },
      { tekst: 'Boetedoening: breng een offer', nu: 0, doel: 1, beloning: 1, klaar: false, noot: '' },
    ],
    week: [{ tekst: 'Week een', nu: 5, doel: 5, beloning: 4, klaar: true }],
  } }));
  assert.deepEqual(s.beurt.opdrachten.map((o) => [o.tekst, o.wanneer, o.noot]), [
    ['Dag een', 'dag', 'herkansing'],
    ['Dag twee', 'dag', 'vandaag niet haalbaar'],
    ['Boetedoening: breng een offer', 'dag', ''],
    ['Week een', 'week', ''],
  ]);
  assert.deepEqual(s.beurt.opdrachten[2], { tekst: 'Boetedoening: breng een offer', nu: 0, doel: 1, beloning: 1, klaar: false, wanneer: 'dag', noot: '' });
  assert.ok(!JSON.stringify(s).includes('geheim'));
});

test('stand: vijand met regels en razend', () => {
  const basis = { naam: 'Snack', emoji: ':x:', hp: 20, maxHp: 51, schade: 2, strijders: 3, aanvallenOver: 1, knoppen: [] };
  const s = bouwStand(bron({ vijand: { ...basis, regels: ['✨ _Gave: hij slaat terug_', '_In zijn buit: 2 punt(en)_'], razend: true, geheim: 'x' } }));
  assert.deepEqual(s.vijand.regels, ['✨ _Gave: hij slaat terug_', '_In zijn buit: 2 punt(en)_']);
  assert.equal(s.vijand.razend, true);
  assert.ok(!JSON.stringify(s).includes('geheim'));
  const kaal = bouwStand(bron({ vijand: basis }));
  assert.deepEqual(kaal.vijand.regels, []);
  assert.equal(kaal.vijand.razend, false);
});

test('stand: mag.dagZegen volgt de bron, standaard onwaar', () => {
  assert.deepEqual(bouwStand(bron()).mag, { dagZegen: false });
  assert.deepEqual(bouwStand(bron({ mag: { dagZegen: true } })).mag, { dagZegen: true });
  assert.deepEqual(bouwStand(bron({ mag: { dagZegen: 'ja', geheim: 'x' } })).mag, { dagZegen: true });
});

test('stand: een Slack-shortcode van de weekvijand wordt het unicode-teken, een eigen emoji blijft staan', () => {
  const vijand = (emoji) => ({ naam: 'Brood', emoji, hp: 5, maxHp: 10, schade: 0, strijders: 0, aanvallenOver: 1, knoppen: [], regels: [] });
  assert.equal(bouwStand(bron({ vijand: vijand(':bread:') })).vijand.emoji, '🍞');
  assert.equal(bouwStand(bron({ vijand: vijand(':eigen_emoji:') })).vijand.emoji, ':eigen_emoji:');
  assert.equal(bouwStand(bron({ vijand: vijand('🐉') })).vijand.emoji, '🐉');
});

test('stand: rang- en titelemoji gaan door dezelfde omzetting', () => {
  const s = bouwStand(bron({ rangVan: () => ({ emoji: ':bread:', naam: 'Brood' }), titels: [{ naam: 'T', emoji: ':bread:', behaald: true }, { naam: 'U', emoji: ':eigen:', behaald: false }] }));
  assert.equal(s.ik.emoji, '🍞');
  assert.equal(s.leden[0].emoji, '🍞');
  assert.equal(s.titels[0].emoji, '🍞');
  assert.equal(s.titels[1].emoji, ':eigen:');
});
