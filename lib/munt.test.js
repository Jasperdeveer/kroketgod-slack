// Kroketpunt (KROK): pure logica en alle ledenteksten (geen netwerk).
// Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  NETWERK, MUNT, PORTIE, LEGE_STAAT,
  kroketpuntenTekst, normaliseerAdres, wijsNummersToe, doelAdres, toetsKoppeling,
  maakPlan, porties, muntVoorLid, walletTekst, koppelTekst, ontkoppelTekst,
  GEEN_LID, WALLET_GEBRUIK, syncTekst,
} = require('./munt.js');

// Vaste nepadressen in checksum-vorm (ethers.getAddress van herhaalde cijfers).
const { getAddress } = require('ethers');
const adr = (h) => getAddress('0x' + h.repeat(40 / h.length));
const BOT = adr('b0');
const CONTRACT = adr('c0');
const ledenAdres = (n) => adr((10 + n).toString(16).padStart(2, '0')); // 0a0a…, 0b0b…, ...
const EIGEN = getAddress('0x52908400098527886e0f7030069857d2e4169ee7'); // bekend voorbeeldadres (EIP-55)
const ANDER = adr('ee');

function staatMet(leden, extra = {}) {
  return { ...LEGE_STAAT, contract: CONTRACT, eigenaar: BOT, volgendNummer: Object.keys(leden).length, leden, ...extra };
}

test('vaste gegevens van netwerk en munt', () => {
  assert.deepEqual(NETWERK, { naam: 'Base Sepolia', id: 84532, rpc: 'https://sepolia.base.org', verkenner: 'https://sepolia.basescan.org', valuta: 'ETH' });
  assert.deepEqual(MUNT, { naam: 'Kroketpunt', symbool: 'KROK', decimalen: 0 });
  assert.equal(PORTIE, 50);
  assert.deepEqual(LEGE_STAAT, { contract: null, eigenaar: null, volgendNummer: 0, leden: {}, laatsteSync: null, laatsteRun: null });
});

test('kroketpuntenTekst: enkelvoud en meervoud', () => {
  assert.equal(kroketpuntenTekst(0), '0 kroketpunten');
  assert.equal(kroketpuntenTekst(1), '1 kroketpunt');
  assert.equal(kroketpuntenTekst(2), '2 kroketpunten');
  assert.equal(kroketpuntenTekst(1250), '1250 kroketpunten');
});

test('normaliseerAdres', () => {
  assert.equal(normaliseerAdres(EIGEN.toLowerCase()), EIGEN);
  assert.equal(normaliseerAdres(`  ${EIGEN}\n`), EIGEN);
  assert.equal(normaliseerAdres(EIGEN), EIGEN);
  const i = EIGEN.slice(2).search(/[a-fA-F]/) + 2; // eerste letter omdraaien: gemengde letters, fout controlecijfer
  const wissel = (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());
  const fouteControle = EIGEN.slice(0, i) + wissel(EIGEN[i]) + EIGEN.slice(i + 1);
  assert.notEqual(fouteControle, EIGEN);
  assert.equal(normaliseerAdres(fouteControle), null, 'gemengde letters met fout controlecijfer');
  for (const fout of ['0x123', 'hallo', '', null, undefined, EIGEN.slice(2), EIGEN + '0', 'XE7338O073KYGTWWZN0F2WZ0R8PX5ZPPZS']) {
    assert.equal(normaliseerAdres(fout), null, String(fout));
  }
});

test('wijsNummersToe hergebruikt nooit een nummer', () => {
  const s1 = wijsNummersToe(LEGE_STAAT, ['UA', 'UB']);
  assert.deepEqual(s1.leden, { UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: null } });
  assert.equal(s1.volgendNummer, 2);
  assert.deepEqual(LEGE_STAAT.leden, {}, 'de oude staat blijft onaangeroerd');
  const s2 = wijsNummersToe(s1, ['UB', 'UC']);
  assert.deepEqual(s2.leden, { UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: null }, UC: { nummer: 2, eigen: null } });
  assert.equal(s2.volgendNummer, 3);
  assert.equal(wijsNummersToe(s2, ['UA', 'UB', 'UC']), s2, 'niets nieuw: dezelfde staat');
});

test('doelAdres: eigen wallet, anders de botwallet', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: EIGEN } });
  assert.equal(doelAdres(s, 'UA', ledenAdres), ledenAdres(0));
  assert.equal(doelAdres(s, 'UB', ledenAdres), EIGEN);
});

test('toetsKoppeling', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: ANDER }, UC: { nummer: 2, eigen: EIGEN } });
  const opties = { botAdres: BOT, contractAdres: CONTRACT, ledenAdres };
  assert.deepEqual(toetsKoppeling(s, 'UA', adr('5a').toLowerCase(), opties), { adres: adr('5a') });
  assert.deepEqual(toetsKoppeling(s, 'UA', 'hallo', opties), { fout: 'ongeldig' });
  assert.deepEqual(toetsKoppeling(s, 'UA', '0x' + '0'.repeat(40), opties), { fout: 'nuladres' });
  assert.deepEqual(toetsKoppeling(s, 'UA', CONTRACT.toLowerCase(), opties), { fout: 'contract' });
  assert.deepEqual(toetsKoppeling(s, 'UA', BOT, opties), { fout: 'bot' });
  assert.deepEqual(toetsKoppeling(s, 'UA', ledenAdres(1), opties), { fout: 'botwallet' });
  assert.deepEqual(toetsKoppeling(s, 'UA', ledenAdres(0), opties), { fout: 'botwallet' }, 'ook de eigen botwallet');
  assert.deepEqual(toetsKoppeling(s, 'UA', ANDER, opties), { fout: 'bezet' });
  assert.deepEqual(toetsKoppeling(s, 'UC', EIGEN.toLowerCase(), opties), { fout: 'zelfde' });
});

test('maakPlan', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: EIGEN }, UX: { nummer: 2, eigen: null } });
  const plan = maakPlan({
    staat: s,
    ledenScores: { UA: 5, UB: 3.9, UC: -4 },
    ledenAdres,
    houders: [ledenAdres(0), ledenAdres(1), ledenAdres(2), ANDER],
    ketenSaldi: { [ledenAdres(0)]: 5, [ledenAdres(1)]: 3, [ledenAdres(2)]: 7, [ANDER]: 1, [EIGEN]: 0 },
  });
  assert.deepEqual(plan, [
    { adres: EIGEN, saldo: 3 },          // UB: score 3,9 naar beneden, naar zijn eigen wallet
    { adres: ledenAdres(1), saldo: 0 },  // UB's botwallet leeg
    { adres: ledenAdres(2), saldo: 0 },  // UX is geen lid meer
    { adres: ANDER, saldo: 0 },          // vreemde houder
  ], 'UA staat al goed en ontbreekt; UC (negatief, nog zonder nummer) blijft 0');
});

test('maakPlan: lid zonder nummer wordt overgeslagen', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null } });
  const plan = maakPlan({ staat: s, ledenScores: { UA: 2, UZ: 9 }, ledenAdres, houders: [], ketenSaldi: {} });
  assert.deepEqual(plan, [{ adres: ledenAdres(0), saldo: 2 }]);
});

test('maakPlan: kassen en de Kroket God', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null } });
  const KAS = '0x' + 'c1'.repeat(20);
  const KAS_OUD = '0x' + 'c2'.repeat(20);
  const GOD = BOT;
  const basis = { staat: s, ledenScores: { UA: 5 }, ledenAdres, houders: [KAS, KAS_OUD, GOD, ANDER], godAdres: GOD };
  const ketenSaldi = { [ledenAdres(0)]: 5, [KAS]: 2, [KAS_OUD]: 4, [GOD]: 11, [ANDER]: 1 };
  const kassen = [{ adres: KAS, saldo: 6 }];
  assert.deepEqual(maakPlan({ ...basis, ketenSaldi, kassen }), [
    { adres: KAS, saldo: 6 },      // kas op zijn spelsaldo
    { adres: KAS_OUD, saldo: 0 },  // niet meer in de kassenlijst: gewone vreemde houder
    { adres: ANDER, saldo: 0 },
  ], 'God blijft staan');
  assert.deepEqual(maakPlan({ ...basis, ketenSaldi: { ...ketenSaldi, [KAS]: 6 }, kassen }).map((p) => p.adres), [KAS_OUD, ANDER], 'kas staat al goed');
  assert.deepEqual(maakPlan({ ...basis, ketenSaldi, kassen, godNaarNul: true }).find((p) => p.adres === GOD), { adres: GOD, saldo: 0 });
  assert.deepEqual(maakPlan({ ...basis, houders: [], ketenSaldi, kassen: [{ adres: KAS, saldo: 0 }], godNaarNul: true }), [
    { adres: KAS, saldo: 0 }, { adres: GOD, saldo: 0 },
  ], 'God wordt ook gezet als hij geen houder is');
});

test('porties', () => {
  const lijst = Array.from({ length: 120 }, (_, i) => i);
  assert.deepEqual(porties(lijst).map((p) => p.length), [50, 50, 20]);
  assert.deepEqual(porties([]), []);
  assert.deepEqual(porties([1, 2, 3], 2), [[1, 2], [3]]);
});

const SYNC = { tijd: '2026-12-16T04:10:00.000Z', txs: ['0x' + 'ab'.repeat(32)], perLid: { UA: 1, UB: 12 }, gas: '0.0049' };

test('muntVoorLid: uit en geen contract', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null } });
  const uit = muntVoorLid(s, 'UA', { aan: false, scoreNu: 3, ledenAdres });
  assert.equal(uit.status, 'uit');
  assert.equal(uit.titel, 'Kroketpunt (KROK)');
  assert.equal(uit.adres, null);
  assert.equal(uit.regels.length, 1);
  assert.match(uit.regels[0], /nog niet geslagen/);
  const geen = muntVoorLid({ ...s, contract: null }, 'UA', { aan: true, scoreNu: 3, ledenAdres });
  assert.equal(geen.status, 'geen-contract');
  assert.deepEqual(geen.regels, uit.regels);
  assert.equal(muntVoorLid(s, 'UA', { aan: true, scoreNu: 3, ledenAdres: null }).status, 'geen-contract');
});

test('muntVoorLid: actief met botwallet', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null } }, { laatsteSync: SYNC });
  const m = muntVoorLid(s, 'UA', { aan: true, scoreNu: 1, ledenAdres });
  assert.equal(m.status, 'actief');
  assert.equal(m.adres, ledenAdres(0));
  assert.equal(m.eigen, false);
  assert.equal(m.verkennerUrl, `https://sepolia.basescan.org/token/${CONTRACT}?a=${ledenAdres(0)}`);
  assert.ok(m.regels.some((r) => r.includes('1 kroketpunt') && r.includes('16 dec, 05:10')), m.regels.join(' | '));
  assert.equal(m.gegevens, null);
  assert.equal(m.tip, null);
  const verschil = muntVoorLid(s, 'UA', { aan: true, scoreNu: 4, ledenAdres });
  assert.ok(verschil.regels.some((r) => r.includes('4 kroketpunten')), 'de ranglijst loopt voor op de blockchain');
  const nieuw = muntVoorLid(staatMet({ UA: { nummer: 0, eigen: null } }), 'UA', { aan: true, scoreNu: 2, ledenAdres });
  assert.ok(nieuw.regels.some((r) => /05:10/.test(r)), 'nog nooit gesynchroniseerd: zegt wanneer');
  const zonderNummer = muntVoorLid(s, 'UQ', { aan: true, scoreNu: 0, ledenAdres });
  assert.equal(zonderNummer.adres, null, 'nog geen nummer: geen adres');
});

test('muntVoorLid: eigen wallet', () => {
  const s = staatMet({ UB: { nummer: 1, eigen: EIGEN } }, { laatsteSync: SYNC });
  const m = muntVoorLid(s, 'UB', { aan: true, scoreNu: 12, ledenAdres });
  assert.equal(m.adres, EIGEN);
  assert.equal(m.eigen, true);
  assert.deepEqual(m.gegevens.map((g) => g.waarde), ['Base Sepolia', 'https://sepolia.base.org', '84532', 'ETH', 'https://sepolia.basescan.org', CONTRACT, 'KROK', '0']);
  assert.ok(m.gegevens.every((g) => typeof g.label === 'string' && g.label.length > 0));
  assert.match(m.tip, /nieuwe, aparte wallet/);
});

test('muntVoorLid: na koppelen of ontkoppelen staat het saldo tot de nachtrun nog op het vorige adres', () => {
  const sync = (adres) => ({ ...SYNC, perLid: { UB: 7 }, adressen: { UB: adres } });
  const opties = { aan: true, scoreNu: 7, ledenAdres };
  const regel = (leden, adres) => muntVoorLid(staatMet(leden, { laatsteSync: sync(adres) }), 'UB', opties).regels.at(-1);

  assert.equal(regel({ UB: { nummer: 1, eigen: EIGEN } }, ledenAdres(1)),
    'Dit saldo staat nog in uw botwallet. Komende nacht om 05:10 zet de Kroket God het over naar uw eigen wallet.');
  assert.equal(regel({ UB: { nummer: 1, eigen: null } }, EIGEN),
    'Dit saldo staat nog in uw eigen wallet. Komende nacht om 05:10 zet de Kroket God het terug in uw botwallet.');
  assert.equal(regel({ UB: { nummer: 1, eigen: ANDER } }, EIGEN),
    'Dit saldo staat nog in uw vorige wallet. Komende nacht om 05:10 zet de Kroket God het over naar uw nieuwe wallet.');
  // Hetzelfde adres (ook in andere hoofdletters) of een oude stand zonder adressen: het saldo staat al op de goede plek.
  assert.equal(regel({ UB: { nummer: 1, eigen: EIGEN } }, EIGEN.toLowerCase()), 'Dit saldo staat in uw eigen wallet.');
  const oud = muntVoorLid(staatMet({ UB: { nummer: 1, eigen: EIGEN } }, { laatsteSync: { ...SYNC, perLid: { UB: 7 } } }), 'UB', opties);
  assert.equal(oud.regels.at(-1), 'Dit saldo staat in uw eigen wallet.');
});

test('muntVoorLid: nog niets op de blockchain, dan geen "dit saldo" maar waar ze komen', () => {
  const opties = { aan: true, scoreNu: 3, ledenAdres };
  const bot = muntVoorLid(staatMet({ UA: { nummer: 0, eigen: null } }), 'UA', opties).regels;
  assert.equal(bot.at(-1), 'Ze komen in uw botwallet: die bewaart de Kroket God voor u. Koppel uw eigen wallet om ze in een wallet-app zoals MetaMask te zien.');
  const eigen = muntVoorLid(staatMet({ UA: { nummer: 0, eigen: EIGEN } }), 'UA', opties).regels;
  assert.equal(eigen.at(-1), 'Ze komen in uw eigen wallet.');
  assert.ok(![...bot, ...eigen].some((r) => r.startsWith('Dit saldo')), 'er is nog geen saldo om naar te verwijzen');
});

const SYNC_UITKOMSTEN = [
  { status: 'klaar', wijzigingen: 0, txs: [] },
  { status: 'klaar', wijzigingen: 1, txs: ['0x1'] },
  { status: 'klaar', wijzigingen: 3, txs: ['0x1', '0x2'] },
  { status: 'overgeslagen', reden: 'openstaand', txs: [] },
  { status: 'fout', reden: 'geen-eigenaar', txs: [] },
  { status: 'fout', reden: 'netwerk plat', txs: [] },
  { status: 'fout', reden: 'netwerk plat', txs: ['0x1'] },
  { status: 'geen-keten' },
  { status: 'bezig' },
];

function alleTeksten() {
  const teksten = [];
  const leden = { UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: EIGEN } };
  const varianten = [
    [staatMet(leden), { aan: false, scoreNu: 0 }],
    [{ ...staatMet(leden), contract: null }, { aan: true, scoreNu: 1 }],
    [staatMet(leden), { aan: true, scoreNu: 2 }],
    [staatMet(leden, { laatsteSync: SYNC }), { aan: true, scoreNu: 1 }],
    [staatMet(leden, { laatsteSync: SYNC }), { aan: true, scoreNu: 7 }],
  ];
  for (const [s, o] of varianten) {
    for (const lid of ['UA', 'UB']) {
      const m = muntVoorLid(s, lid, { ...o, ledenAdres });
      teksten.push(m.titel, ...m.regels, m.tip || '', ...(m.gegevens || []).map((g) => g.label), walletTekst(m));
    }
  }
  for (const fout of ['ongeldig', 'nuladres', 'contract', 'bot', 'botwallet', 'bezet', 'zelfde', 'uit']) teksten.push(koppelTekst({ fout }));
  teksten.push(koppelTekst({ adres: EIGEN }), ontkoppelTekst({ ok: true }), ontkoppelTekst({ fout: 'geen' }), ontkoppelTekst({ fout: 'uit' }));
  teksten.push(GEEN_LID, WALLET_GEBRUIK, ...SYNC_UITKOMSTEN.map(syncTekst));
  return teksten;
}

test('taal: u/uw, nooit je/jouw, en het meervoud klopt', () => {
  const teksten = alleTeksten();
  assert.ok(teksten.length > 40);
  for (const t of teksten) {
    assert.equal(typeof t, 'string');
    assert.doesNotMatch(t, /\b(je|jouw|jij|jullie|jou)\b/i, t);
    assert.doesNotMatch(t, /KROKs/, t);
    assert.doesNotMatch(t, /undefined|null|NaN|\[object/, t);
    for (const [, getal, woord] of t.matchAll(/(\d+) (kroketpunten|kroketpunt)\b/g)) {
      assert.equal(woord, getal === '1' ? 'kroketpunt' : 'kroketpunten', t);
    }
  }
  assert.ok(teksten.some((t) => /\buw\b/i.test(t)), 'spreekt leden aan met uw');
});

test('koppel- en ontkoppelteksten zijn verschillend per uitkomst', () => {
  const fouten = ['ongeldig', 'nuladres', 'contract', 'bot', 'botwallet', 'bezet', 'zelfde', 'uit'].map((fout) => koppelTekst({ fout }));
  assert.equal(new Set(fouten).size, fouten.length);
  assert.match(koppelTekst({ adres: EIGEN }), new RegExp(EIGEN));
  assert.match(koppelTekst({ fout: 'ongeldig' }), /0x/);
});

test('walletTekst: Slack-tekst met adres, link en bij een eigen wallet de gegevens als code', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: EIGEN } }, { laatsteSync: SYNC });
  const bot = walletTekst(muntVoorLid(s, 'UA', { aan: true, scoreNu: 1, ledenAdres }));
  assert.match(bot, /Kroketpunt \(KROK\)/);
  assert.ok(bot.includes('`' + ledenAdres(0) + '`'));
  assert.ok(bot.includes(`<https://sepolia.basescan.org/token/${CONTRACT}?a=${ledenAdres(0)}|`));
  assert.match(bot, /wallet koppel/);
  const eigen = walletTekst(muntVoorLid(s, 'UB', { aan: true, scoreNu: 12, ledenAdres }));
  for (const w of ['Base Sepolia', 'https://sepolia.base.org', '84532', CONTRACT, 'KROK']) assert.ok(eigen.includes('`' + w + '`'), w);
  assert.match(eigen, /wallet ontkoppel/);
  const uit = walletTekst(muntVoorLid(s, 'UA', { aan: false, scoreNu: 1, ledenAdres }));
  assert.doesNotMatch(uit, /0x/);
});

test('syncTekst: enkelvoud en meervoud, en elke uitkomst een eigen zin', () => {
  assert.equal(syncTekst({ status: 'klaar', wijzigingen: 1, txs: ['0x1'] }), 'Synchronisatie klaar: 1 adres bijgewerkt in 1 transactie.');
  assert.equal(syncTekst({ status: 'klaar', wijzigingen: 3, txs: ['0x1', '0x2'] }), 'Synchronisatie klaar: 3 adressen bijgewerkt in 2 transacties.');
  assert.equal(syncTekst({ status: 'klaar', wijzigingen: 0, txs: [] }), 'Synchronisatie klaar: alles stond al goed.');
  assert.match(syncTekst({ status: 'fout', reden: 'geen-eigenaar', txs: [] }), /niet de eigenaar/);
  assert.match(syncTekst({ status: 'fout', reden: 'netwerk plat', txs: ['0x1'] }), /netwerk plat.*1 transactie/);
  const zinnen = SYNC_UITKOMSTEN.map(syncTekst);
  assert.equal(new Set(zinnen).size, zinnen.length);
});

test('GEEN_LID en WALLET_GEBRUIK', () => {
  assert.match(GEEN_LID, /Alleen leden/);
  for (const c of ['/kroketgod wallet', '/kroketgod wallet koppel [adres]', '/kroketgod wallet ontkoppel']) assert.ok(WALLET_GEBRUIK.includes(c), c);
});

test('taal: bij 1 kroketpunt geen meervoud in de zin erna, en geen Engels "run" in de synchronisatieteksten', () => {
  const staat = { ...LEGE_STAAT, contract: '0xC0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0', volgendNummer: 2,
    leden: { UA: { nummer: 0 }, UB: { nummer: 1, eigen: '0x52908400098527886E0F7030069857D2E4169EE7' } },
    laatsteSync: { tijd: '2026-12-16T04:10:00Z', txs: ['0x1'], perLid: { UA: 1, UB: 1 }, gas: '0.01' } };
  const ledenAdres = (n) => `0x${String(n).repeat(40).slice(0, 40)}`;
  for (const id of ['UA', 'UB']) {
    const tekst = muntVoorLid(staat, id, { aan: true, scoreNu: 1, ledenAdres }).regels.join(' ');
    assert.match(tekst, /1 kroketpunt\b/);
    assert.doesNotMatch(tekst, /\b[Zz]e staan\b|\bom ze\b/, tekst);
  }
  for (const u of [{ status: 'overgeslagen', reden: 'openstaand' }, { status: 'fout', reden: 'netwerkfout' }]) {
    assert.doesNotMatch(syncTekst(u), /\brun\b/i, syncTekst(u));
  }
});
