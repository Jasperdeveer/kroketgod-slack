// Kroketpunt (KROK): pure logica en alle ledenteksten (geen netwerk).
// Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  NETWERK, MUNT, PORTIE, LEGE_STAAT,
  kroketpuntenTekst, normaliseerAdres, wijsNummersToe, doelAdres, toetsKoppeling,
  maakPlan, porties, muntVoorLid, walletTekst, koppelTekst, ontkoppelTekst, overboekVoorLid, nieuweKrokVoorLid,
  GEEN_LID, WALLET_GEBRUIK, syncTekst, rondeTekst,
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
  assert.ok(nieuw.regels.some((r) => /binnen een minuut/.test(r)), 'nog nooit gesynchroniseerd: zegt wanneer');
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
    'Dit saldo staat nog in uw botwallet. Binnen een minuut zet de Kroket God het over naar uw eigen wallet.');
  assert.equal(regel({ UB: { nummer: 1, eigen: null } }, EIGEN),
    'Dit saldo staat nog in uw eigen wallet. Binnen een minuut zet de Kroket God het terug in uw botwallet.');
  assert.equal(regel({ UB: { nummer: 1, eigen: ANDER } }, EIGEN),
    'Dit saldo staat nog in uw vorige wallet. Binnen een minuut zet de Kroket God het over naar uw nieuwe wallet.');
  // Hetzelfde adres (ook in andere hoofdletters) of een oude stand zonder adressen: het saldo staat al op de goede plek.
  assert.equal(regel({ UB: { nummer: 1, eigen: EIGEN } }, EIGEN.toLowerCase()), 'Dit saldo staat in uw eigen wallet.');
  const oud = muntVoorLid(staatMet({ UB: { nummer: 1, eigen: EIGEN } }, { laatsteSync: { ...SYNC, perLid: { UB: 7 } } }), 'UB', opties);
  assert.equal(oud.regels.at(-1), 'Dit saldo staat in uw eigen wallet.');
});

test('muntVoorLid: nog niets op de blockchain, dan geen "dit saldo" maar waar ze komen', () => {
  const opties = { aan: true, scoreNu: 3, ledenAdres };
  const bot = muntVoorLid(staatMet({ UA: { nummer: 0, eigen: null } }), 'UA', opties).regels;
  assert.equal(bot.at(-1), 'Ze komen in uw botwallet: die bewaart de Kroket God voor u. Koppel uw eigen wallet om ze in een wallet-app zoals MetaMask te zien en over te boeken.');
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
  { status: 'uit' },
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
  for (const fout of ['ongeldig', 'nuladres', 'contract', 'bot', 'botwallet', 'bezet', 'zelfde', 'kas', 'uit']) teksten.push(koppelTekst({ fout }));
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
  const fouten = ['ongeldig', 'nuladres', 'contract', 'bot', 'botwallet', 'bezet', 'zelfde', 'kas', 'uit'].map((fout) => koppelTekst({ fout }));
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
  // Final review M2: met KROK uit synchroniseert versie 1 niets (de dashboardknop en muntSyncNu zeggen dat).
  assert.equal(syncTekst({ status: 'uit' }), 'KROK staat uit; er is niets gesynchroniseerd.');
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

test('koppel- en ontkoppelteksten noemen niet meer de nacht maar "binnen een minuut"', () => {
  assert.match(koppelTekst({ adres: EIGEN }), /Binnen een minuut zet de Kroket God uw kroketpunten op dit adres/);
  assert.match(ontkoppelTekst({ ok: true }), /^Ontkoppeld\. Binnen een minuut staan uw kroketpunten weer in uw botwallet\.$/);
  for (const t of alleTeksten()) assert.doesNotMatch(t, /komende nacht/i, t);
});

test('toetsKoppeling: kasadres wordt geweigerd, na de contractcontrole', () => {
  const KAS = adr('d0');
  const opties = { botAdres: BOT, contractAdres: CONTRACT, ledenAdres, kasAdressen: [KAS] };
  const s = staatMet({ UA: { nummer: 0, eigen: null } });
  assert.deepEqual(toetsKoppeling(s, 'UA', KAS, opties), { fout: 'kas' });
  assert.deepEqual(toetsKoppeling(s, 'UA', KAS.toLowerCase(), opties), { fout: 'kas' });
  assert.deepEqual(toetsKoppeling(s, 'UA', CONTRACT, { ...opties, kasAdressen: [CONTRACT] }), { fout: 'contract' });
  assert.deepEqual(toetsKoppeling(s, 'UA', EIGEN, opties), { adres: EIGEN });
  assert.deepEqual(toetsKoppeling(s, 'UA', EIGEN, { botAdres: BOT, contractAdres: CONTRACT, ledenAdres }), { adres: EIGEN });
  assert.equal(koppelTekst({ fout: 'kas' }), 'Dat is het adres van een verbondskas. Koppel uw eigen wallet.');
});

const NU_TEKST = 'Ziet u in uw wallet-app een tweede KROK? Die is nep en telt niet.';
const OVERBOEK = {
  aan: true, overboekenAan: true, eigen: true, ethOk: true, faucetAan: true, vandaag: 3,
  bondgenoten: [{ naam: 'Bijnaam B', adres: EIGEN }, { naam: 'Bijnaam C', adres: null }],
  kasAdres: adr('d0'), contract: CONTRACT, nieuweKrok: false,
};

test('overboekVoorLid: zonder verbond of bij uit is er geen kaart', () => {
  assert.equal(overboekVoorLid({ ...OVERBOEK, bondgenoten: [], kasAdres: null }), null);
  assert.equal(overboekVoorLid({ ...OVERBOEK, aan: false }), null);
  assert.notEqual(overboekVoorLid({ ...OVERBOEK, bondgenoten: [] }), null, 'alleen een kas is genoeg');
});

test('overboekVoorLid: kan, met adressen, kas, contract en daggrens', () => {
  const k = overboekVoorLid(OVERBOEK);
  assert.equal(k.kan, true);
  assert.equal(k.melding, null);
  assert.equal(k.vandaagNog, 7);
  assert.deepEqual(k.adressen, [{ naam: 'Bijnaam B', adres: EIGEN }]);
  assert.equal(k.kasAdres, OVERBOEK.kasAdres);
  assert.equal(k.contract, CONTRACT);
  assert.equal(k.contractTekst, NU_TEKST);
  assert.equal(k.nieuweKrok, false);
  assert.equal(k.nieuweKrokTekst, null);
});

test('overboekVoorLid: vandaagNog is 10 min vandaag, nooit onder 0', () => {
  assert.equal(overboekVoorLid({ ...OVERBOEK, vandaag: 0 }).vandaagNog, 10);
  assert.equal(overboekVoorLid({ ...OVERBOEK, vandaag: 10 }).vandaagNog, 0);
  assert.equal(overboekVoorLid({ ...OVERBOEK, vandaag: 14 }).vandaagNog, 0);
});

test('overboekVoorLid: meldingen in de afgesproken volgorde', () => {
  const uit = overboekVoorLid({ ...OVERBOEK, overboekenAan: false, eigen: false, ethOk: false });
  assert.equal(uit.kan, false);
  assert.equal(uit.melding, 'Overboeken staat nu uit.');
  const bot = overboekVoorLid({ ...OVERBOEK, eigen: false, ethOk: false });
  assert.equal(bot.kan, false);
  assert.equal(bot.melding, 'Koppel uw eigen wallet om over te boeken. Ontvangen kan altijd.');
  const faucet = overboekVoorLid({ ...OVERBOEK, ethOk: false });
  assert.equal(faucet.melding, 'De Kroket God stuurt u test-ETH om over te boeken. Dat duurt een paar minuten.');
  const zonder = overboekVoorLid({ ...OVERBOEK, ethOk: false, faucetAan: false });
  assert.equal(zonder.kan, false);
  assert.equal(zonder.melding, 'Overboeken kan zodra de Kroket God test-ETH heeft.');
  assert.equal(zonder.contractTekst, NU_TEKST, 'ook bij een melding staat het contract erbij');
});

test('overboekVoorLid: nieuw contract geeft de uitleg', () => {
  const k = overboekVoorLid({ ...OVERBOEK, nieuweKrok: true });
  assert.equal(k.nieuweKrok, true);
  assert.equal(k.nieuweKrokTekst, 'KROK heeft een nieuw contract. Voeg KROK opnieuw toe in uw wallet-app met dit adres.');
});

test('nieuweKrokVoorLid: veertien dagen na de overstap, alleen met eigen wallet en een oud contract', () => {
  const NU = Date.parse('2026-12-20T12:00:00Z');
  const OUD = adr('a1');
  const basis = (lid, extra = {}) => staatMet({ UA: lid }, { vorigContract: OUD, overstapOp: '2026-12-15T12:00:00Z', ...extra });
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN, kroketVoorContract: OUD }), 'UA', NU), true);
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN }), 'UA', NU), true, 'ontbrekend telt als oud');
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN, kroketVoorContract: CONTRACT }), 'UA', NU), false, 'al op het nieuwe contract');
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: null }), 'UA', NU), false, 'zonder eigen wallet');
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN }), 'UQ', NU), false, 'onbekend lid');
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN }), 'UA', Date.parse('2026-12-29T12:00:01Z')), false, 'na veertien dagen');
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN }, { vorigContract: null }), 'UA', NU), false);
  assert.equal(nieuweKrokVoorLid(basis({ nummer: 0, eigen: EIGEN }, { overstapOp: null }), 'UA', NU), false);
});

test('rondeTekst (Kroketpunt 2): wat een ronde van de munt-motor deed, voor het dashboard en de log', () => {
  const leeg = { lidLid: 0, aanGod: 0, vanGod: 0, metamask: 0, teruggedraaid: 0, faucet: 0, runs: 1 };
  assert.equal(rondeTekst({ status: 'klaar', reden: null, gebeurd: leeg, txs: 0 }), 'Ronde klaar: alles stond al goed.');
  assert.equal(rondeTekst({ status: 'klaar', reden: null, gebeurd: { ...leeg, lidLid: 1 }, txs: 1 }),
    'Ronde klaar: 1 kroketpunt geboekt, gelijkgezet in 1 transactie.');
  assert.equal(rondeTekst({ status: 'klaar', reden: null, gebeurd: { ...leeg, lidLid: 2, aanGod: 3, vanGod: 5, metamask: 1, teruggedraaid: 2, faucet: 2 }, txs: 2 }),
    'Ronde klaar: 10 kroketpunten geboekt, 1 kroketpunt overgeboekt in MetaMask, 2 kroketpunten teruggedraaid, gelijkgezet in 2 transacties, test-ETH 2 keer aangevraagd.');
  assert.equal(rondeTekst({ status: 'klaar', reden: 'openstaand', gebeurd: leeg }), syncTekst({ status: 'overgeslagen' }));
  assert.equal(rondeTekst({ status: 'klaar', reden: 'openstaand', gebeurd: { ...leeg, metamask: 3 } }),
    'Ronde klaar: 3 kroketpunten overgeboekt in MetaMask; boeken en gelijkzetten wachten nog op een transactie van de bot.');
  assert.equal(rondeTekst({ status: 'fout', reden: 'netwerk plat', gebeurd: leeg }), syncTekst({ status: 'fout', reden: 'netwerk plat', txs: [] }));
  assert.match(rondeTekst({ status: 'fout', reden: 'netwerk plat', gebeurd: leeg, reeks: 3 }), /netwerk plat.*3 rondes op rij/);
  assert.equal(rondeTekst({ status: 'bezig' }), syncTekst({ status: 'bezig' }));
  assert.equal(rondeTekst({ status: 'uit', gebeurd: leeg }), 'Overgeslagen: KROK staat uit.');
  assert.equal(rondeTekst({ status: 'geen-contract', gebeurd: leeg }), syncTekst({ status: 'geen-keten' }));
  assert.equal(rondeTekst(undefined), syncTekst({ status: 'geen-keten' }));
});

// Final review M3: de staat van KROK bevat Slack-id's en walletadressen, en de repo is openbaar. Net als scores.json
// en de andere staat hoort hij niet in git (en een git reset mag de stand op de server niet overschrijven).
test('munt.json, verbondskas.json en munthistorie.json staan in .gitignore', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const bestanden = ['munt.json', 'verbondskas.json', 'munthistorie.json'];
  // --no-index: ook als een bestand ooit gevolgd werd, telt alleen wat .gitignore zegt.
  const r = spawnSync('git', ['check-ignore', '--no-index', ...bestanden], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.ok(r.status === 0 || r.status === 1, `git check-ignore faalde: ${r.error || r.stderr}`);
  const genegeerd = r.stdout.split('\n').filter(Boolean);
  assert.deepEqual(bestanden.filter((b) => !genegeerd.includes(b)), [], 'niet genegeerd door git');
});

// Final review M7: het handboek noemde de nachtrun van 05:10 als het ritme van de keten, ook waar versie 2 binnen een
// minuut volgt. Elke alinea die de nacht of 05:10 noemt, zegt voor welke versie dat geldt.
test('docs/kroketpunt-eigenaar.md: elke alinea over de nachtrun zegt voor welke versie hij geldt', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'kroketpunt-eigenaar.md'), 'utf8');
  const nacht = /05:10|\bnachtrun\b|\belke nacht\b|\b(?:eerst)?volgende nacht\b|\bnacht van\b/i;
  const zonderVersie = doc.split(/\n\s*\n/).filter((a) => nacht.test(a) && !/\bversie [12]\b/i.test(a));
  assert.deepEqual(zonderVersie, []);
});

test('muntVoorLid: het contractadres gaat mee zodra de munt geslagen is (knop "Zet KROK in MetaMask")', () => {
  const s = staatMet({ UA: { nummer: 0, eigen: null } }, { laatsteSync: SYNC });
  assert.equal(muntVoorLid(s, 'UA', { aan: true, scoreNu: 1, ledenAdres }).contract, CONTRACT);
  assert.equal(muntVoorLid(s, 'UQ', { aan: true, scoreNu: 0, ledenAdres }).contract, CONTRACT, 'ook zonder nummer');
  assert.equal(muntVoorLid(s, 'UA', { aan: false, scoreNu: 1, ledenAdres }).contract, null, 'uit');
  assert.equal(muntVoorLid({ ...s, contract: null }, 'UA', { aan: true, scoreNu: 1, ledenAdres }).contract, null, 'geen contract');
});
