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

test('stand: commandoregels staat in TOEGESTAAN; beheerregels alleen voor de beheerder, alleen gebruik en uitleg', () => {
  assert.ok(TOEGESTAAN.includes('commandoregels'));
  const commandoregels = [
    { gebruik: 'troon', uitleg: 'aanschouw de koning', admin: false },
    { gebruik: 'troon uitdagen', uitleg: 'bestrijd de koning', admin: false },
    { gebruik: 'quiz starten', uitleg: 'post een vraag', admin: true },
  ];
  const nee = bouwStand(bron({ commandoregels }));
  assert.deepEqual(nee.commandoregels, [
    { gebruik: 'troon', uitleg: 'aanschouw de koning' },
    { gebruik: 'troon uitdagen', uitleg: 'bestrijd de koning' },
  ]);
  const opper = bouwStand(bron({ commandoregels, rollen: { opperkroket: true, beheerder: false, profeet: false, zwarteKorst: false } }));
  assert.ok(!opper.commandoregels.some((c) => c.gebruik === 'quiz starten'));
  const ja = bouwStand(bron({ commandoregels, rollen: { opperkroket: false, beheerder: true, profeet: false, zwarteKorst: false } }));
  assert.deepEqual(ja.commandoregels.map((c) => c.gebruik), ['troon', 'troon uitdagen', 'quiz starten']);
  assert.ok(ja.commandoregels.every((c) => Object.keys(c).join() === 'gebruik,uitleg'));
});

test('stand: commandoregels zonder lijst is leeg; vreemde waarden worden tekst', () => {
  assert.deepEqual(bouwStand(bron()).commandoregels, []);
  assert.deepEqual(bouwStand(bron({ commandoregels: 'nee' })).commandoregels, []);
  assert.deepEqual(bouwStand(bron({ commandoregels: [{ gebruik: 'stand' }] })).commandoregels, [{ gebruik: 'stand', uitleg: '' }]);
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

// ── Tempel 3, F4: "Hoe ik ervoor sta" (beweging) en "Wat openstaat" ──

test('stand: openstaand staat in de witte lijst en komt veld voor veld mee', () => {
  assert.ok(TOEGESTAAN.includes('openstaand'));
  const item = { sleutel: 'veiling:2026-12-14', soort: 'deadline', titel: 'Grote Veiling', wanneer: '2026-12-18T13:45:00.000Z', tekst: 'Bied mee.', actie: 'veiling_bied_1', value: 'x', dringend: true };
  const s = bouwStand(bron({ openstaand: [{ ...item, geheim: 'x', verrader: 'UB' }] }));
  assert.deepEqual(s.openstaand, [item]);
  assert.deepEqual(Object.keys(s.openstaand[0]), ['sleutel', 'soort', 'titel', 'wanneer', 'tekst', 'actie', 'value', 'dringend']);
  assert.ok(!JSON.stringify(s).includes('geheim') && !JSON.stringify(s).includes('verrader'));
  assert.deepEqual(bouwStand(bron()).openstaand, [], 'zonder bron een lege lijst');
});

test('stand: een openstaand item met een onbekende soort, zonder sleutel of met een kapotte tijd valt weg of wordt null', () => {
  const goed = { sleutel: 'a', soort: 'komt', titel: 'A', wanneer: null, tekst: 'a', dringend: false };
  const s = bouwStand(bron({ openstaand: [
    goed,
    { ...goed, sleutel: 'b', soort: 'sabotage' },
    { ...goed, sleutel: 'c', soort: 'verborgenhand' },
    { ...goed, sleutel: '' },
    { ...goed, sleutel: 'd', wanneer: 'morgen' },
    { ...goed, sleutel: 'e', actie: '', value: 'v' },
    null, 'kapot',
  ] }));
  assert.deepEqual(s.openstaand.map((x) => x.sleutel), ['a', 'd', 'e']);
  assert.equal(s.openstaand[1].wanneer, null);
  assert.ok(!('actie' in s.openstaand[2]) && !('value' in s.openstaand[2]), 'geen value zonder actie');
});

test('stand: een deadline houdt haar sleutel (de koppeling met Wat openstaat), zonder sleutel blijft hij zoals hij was', () => {
  const s = bouwStand(bron({ beurt: { acties: [], status: [], deadlines: [
    { sleutel: 'claim:UB:1', tekst: 'Een', knoppen: [], tot: 5, kort: 'x' },
    { tekst: 'Twee', knoppen: [] },
  ] } }));
  assert.deepEqual(s.beurt.deadlines, [{ tekst: 'Een', knoppen: [], sleutel: 'claim:UB:1' }, { tekst: 'Twee', knoppen: [] }]);
});

test('stand: beweging van punten en plaats sinds de dagstand van gisteren', () => {
  // Vandaag: UA 16, UB 14, UC 9 (UA #1). Gisteren: UB 10, UC 12, UA 4 (UA #3).
  const s = bouwStand(bron({ gisteren: { UA: 4, UB: 10, UC: 12, UZ: 99 } }));
  assert.deepEqual(s.ik.beweging, { punten: 12, plaats: 2, sinds: 'gisteren' });
  // Een lid dat gisteren niet in de stand stond, telde als 0; omlaag is negatief.
  const omlaag = bouwStand(bron({ scores: { UA: 3, UB: 14, UC: 9 }, gisteren: { UA: 20, UB: 1 } }));
  assert.deepEqual(omlaag.ik.beweging, { punten: -17, plaats: -2, sinds: 'gisteren' });
  // Geen dagstand van gisteren (maandag, of de bot lag eruit): geen beweging, niets verzonnen.
  assert.equal(bouwStand(bron()).ik.beweging, null);
  assert.equal(bouwStand(bron({ gisteren: null })).ik.beweging, null);
  assert.equal(bouwStand(bron({ gisteren: 'kapot' })).ik.beweging, null);
  // Geen plek in de ranglijst (geen lid): geen beweging.
  assert.equal(bouwStand(bron({ userId: 'UZ', gisteren: { UA: 1 } })).ik.beweging, null);
});

test('stand: munt staat in TOEGESTAAN en gaat veld voor veld mee, standaard null', () => {
  assert.ok(TOEGESTAAN.includes('munt'));
  assert.equal(bouwStand(bron()).munt, null);
  const munt = {
    status: 'actief', titel: 'Kroketpunt (KROK)', regels: ['Op de blockchain: 1 kroketpunt.', 7], adres: '0xA', eigen: true,
    verkennerUrl: 'https://sepolia.basescan.org/token/0xC?a=0xA', gegevens: [{ label: 'Symbool', waarde: 'KROK', geheim: 'x' }, { label: 'Kapot' }],
    tip: 'Tip.', zaadzin: 'nooit', sleutel: 'nooit',
  };
  const s = bouwStand(bron({ munt }));
  assert.deepEqual(s.munt, {
    status: 'actief', titel: 'Kroketpunt (KROK)', regels: ['Op de blockchain: 1 kroketpunt.', '7'], adres: '0xA', eigen: true,
    verkennerUrl: 'https://sepolia.basescan.org/token/0xC?a=0xA', gegevens: [{ label: 'Symbool', waarde: 'KROK' }], tip: 'Tip.',
    contract: null, koppelcode: null, kas: null, overboeken: null,
  });
  assert.ok(!JSON.stringify(s).includes('nooit'));
  const uit = bouwStand(bron({ munt: { status: 'uit', titel: 'Kroketpunt (KROK)', regels: ['x'], adres: null, eigen: false, verkennerUrl: null, gegevens: null, tip: null } })).munt;
  assert.deepEqual(uit, { status: 'uit', titel: 'Kroketpunt (KROK)', regels: ['x'], adres: null, eigen: false, verkennerUrl: null, gegevens: [], tip: null, contract: null, koppelcode: null, kas: null, overboeken: null });
  assert.equal(bouwStand(bron({ munt: { status: 'raar' } })).munt, null, 'onbekende status valt weg');
  assert.equal(bouwStand(bron({ munt: { ...munt, verkennerUrl: 'javascript:alert(1)' } })).munt.verkennerUrl, null, 'alleen https-links');
});

test('stand: de verbondskas en Overboeken in de munt, veld voor veld; wat niet in de lijst staat valt weg', () => {
  const BRAVO = '0x' + 'b1'.repeat(20);
  const KAS = '0x' + 'ca'.repeat(20);
  const CONTRACT = '0x' + 'c0'.repeat(20);
  const munt = {
    status: 'actief', titel: 'Kroketpunt (KROK)', regels: [], adres: '0xA', eigen: true, verkennerUrl: null, gegevens: [], tip: null,
    kas: {
      nummer: 0, saldo: 12, doel: 'verbondsschild', prijs: 30, leden: ['UA', 'UB'], log: [{ wie: 'UA' }],
      beloningen: [{ sleutel: 'verbondsschild', naam: 'Verbondsschild', prijs: 30, gekozen: true, geheim: 'x' }, { naam: 'kapot' }],
      inleg: [{ naam: 'Bravo', bedrag: 12, id: 'UB' }, { bedrag: 3 }], laatst: 'Bravo stortte 12 kroketpunten.',
    },
    overboeken: {
      kan: false, melding: 'Koppel eerst uw eigen wallet.', vandaagNog: 7, zaadzin: 'nooit',
      adressen: [{ naam: 'Bravo', adres: BRAVO, id: 'UB' }, { naam: 'Kapot', adres: 'geen adres' }],
      kasAdres: KAS, contract: CONTRACT, contractTekst: 'Nep telt niet.', nieuweKrok: false, nieuweKrokTekst: null,
    },
  };
  const s = bouwStand(bron({ munt })).munt;
  assert.deepEqual(s.kas, {
    nummer: 0, saldo: 12, doel: 'verbondsschild', prijs: 30,
    beloningen: [{ sleutel: 'verbondsschild', naam: 'Verbondsschild', prijs: 30, gekozen: true }],
    inleg: [{ naam: 'Bravo', bedrag: 12 }], laatst: 'Bravo stortte 12 kroketpunten.',
  });
  assert.deepEqual(s.overboeken, {
    kan: false, melding: 'Koppel eerst uw eigen wallet.', vandaagNog: 7, adressen: [{ naam: 'Bravo', adres: BRAVO }],
    kasAdres: KAS, contract: CONTRACT, contractTekst: 'Nep telt niet.', nieuweKrok: false, nieuweKrokTekst: null,
  });
  const tekst = JSON.stringify(s);
  for (const weg of ['nooit', '"UB"', '"UA"', 'kapot', 'geen adres']) assert.ok(!tekst.includes(weg), weg);
  const raar = bouwStand(bron({ munt: { ...munt, kas: 'raar', overboeken: { kasAdres: 'javascript:x', contract: 5 } } })).munt;
  assert.equal(raar.kas, null);
  assert.equal(raar.overboeken.kasAdres, null);
  assert.equal(raar.overboeken.contract, null);
});

test('stand: munt.contract gaat alleen mee als geldig adres (knop "Zet KROK in MetaMask")', () => {
  const basis = { status: 'actief', titel: 'Kroketpunt (KROK)', regels: [], adres: null, eigen: false, verkennerUrl: null, gegevens: null, tip: null };
  const geldig = '0x5954b4D813Cc427F6D18e44c80AFCd5d61a76910';
  assert.equal(bouwStand(bron({ munt: { ...basis, contract: geldig } })).munt.contract, geldig);
  assert.equal(bouwStand(bron({ munt: { ...basis, contract: 'javascript:alert(1)' } })).munt.contract, null);
  assert.equal(bouwStand(bron({ munt: basis })).munt.contract, null);
});

test('stand: munt.koppelcode gaat alleen mee in de vorm van lib/muntkoppelcode.js', () => {
  const basis = { status: 'actief', titel: 'Kroketpunt (KROK)', regels: [], adres: null, eigen: false, verkennerUrl: null, gegevens: null, tip: null };
  const code = '3.mjy8q2ts.' + 'aB3_-'.repeat(6) + 'xy';
  assert.equal(bouwStand(bron({ munt: { ...basis, koppelcode: code } })).munt.koppelcode, code);
  for (const raar of ['3.x.kort', '"><script>', 7, null]) assert.equal(bouwStand(bron({ munt: { ...basis, koppelcode: raar } })).munt.koppelcode, null, String(raar));
  assert.equal(bouwStand(bron({ munt: basis })).munt.koppelcode, null);
});
