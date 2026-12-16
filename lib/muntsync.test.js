// Kroketpunt (KROK): de nachtrun, tegen een nagebootste blockchain en tegen nepketens.
// De zaadzin hieronder is de openbaar bekende testzin (Hardhat/Foundry); hij beheert niets van waarde.
// Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { getAddress } = require('ethers');
const { maakEvm } = require('./munt/evmproef.js');
const { adresDeriveerder } = require('./muntketen.js');
const { synchroniseer, voegSyncSamen, schoon } = require('./muntsync.js');
const { LEGE_STAAT } = require('./munt.js');

const TESTZIN = 'test test test test test test test test test test test junk';
const ARTEFACT = JSON.parse(fs.readFileSync(path.join(__dirname, 'munt', 'Kroketpunt.json'), 'utf8'));
const ledenAdres = adresDeriveerder(TESTZIN);
const BOT = ledenAdres.botAdres;
const EIGEN = getAddress('0x' + '5a'.repeat(20));
const VREEMD = getAddress('0x' + '7e'.repeat(20));

async function evmKeten() {
  const evm = await maakEvm(ARTEFACT, { god: BOT });
  let teller = 0;
  const keten = {
    botAdres: BOT,
    eigenaar: () => evm.lees('eigenaar'),
    houders: () => evm.lees('alleHouders'),
    saldi: async (adressen) => Object.fromEntries(await Promise.all(adressen.map(async (a) => [a, Number(await evm.lees('balanceOf', [a]))]))),
    heeftOpenstaand: async () => false,
    zetSaldi: async (adressen, saldi) => {
      const r = await evm.roep('zetSaldi', [adressen, saldi]);
      if (r.fout) throw new Error(r.fout);
      teller += 1;
      return { hash: '0x' + teller.toString(16).padStart(64, '0') };
    },
    gasSaldo: async () => '0.05',
  };
  const saldo = async (a) => Number(await evm.lees('balanceOf', [a]));
  return { evm, keten, saldo };
}

function nepKeten(over = {}) {
  const saldi = new Map();
  const keten = {
    botAdres: BOT,
    aanroepen: 0,
    eigenaar: async () => BOT,
    houders: async () => [...saldi.keys()],
    saldi: async (adressen) => Object.fromEntries(adressen.map((a) => [a, saldi.get(a) || 0])),
    heeftOpenstaand: async () => false,
    zetSaldi: async (adressen, s) => {
      keten.aanroepen += 1;
      adressen.forEach((a, i) => saldi.set(a, s[i]));
      return { hash: '0x' + String(keten.aanroepen).padStart(64, '0') };
    },
    gasSaldo: async () => '0.05',
    ...over,
  };
  return { keten, saldi };
}

const NU = Date.parse('2026-12-16T04:10:00Z');

test('adresDeriveerder is vast en volgt het gewone MetaMask-pad', () => {
  assert.equal(BOT, '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', 'botwallet = m/44\'/60\'/0\'/0/0');
  const nogEens = adresDeriveerder(TESTZIN);
  assert.equal(nogEens(0), ledenAdres(0));
  assert.equal(nogEens(1), ledenAdres(1));
  assert.notEqual(ledenAdres(0), ledenAdres(1));
  for (let n = 0; n < 5; n++) assert.notEqual(ledenAdres(n), BOT);
  assert.equal(ledenAdres(0), getAddress(ledenAdres(0)), 'checksum-vorm');
});

test('eerste run zet elk lid op zijn score', async () => {
  const { keten, saldo } = await evmKeten();
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5, UB: 1, UC: 0 }, ledenAdres, nu: NU });
  assert.equal(u.status, 'klaar');
  assert.equal(u.wijzigingen, 2);
  assert.equal(u.txs.length, 1);
  assert.equal(await saldo(ledenAdres(0)), 5);
  assert.equal(await saldo(ledenAdres(1)), 1);
  assert.equal(await saldo(ledenAdres(2)), 0);
  assert.deepEqual(u.staat.laatsteSync, {
    tijd: '2026-12-16T04:10:00.000Z', txs: u.txs, perLid: { UA: 5, UB: 1, UC: 0 },
    adressen: { UA: ledenAdres(0), UB: ledenAdres(1), UC: ledenAdres(2) }, kassen: {}, gas: '0.05',
  });
  assert.deepEqual(u.staat.laatsteRun, { tijd: '2026-12-16T04:10:00.000Z', status: 'klaar', reden: null });
  assert.deepEqual(Object.keys(u.staat.leden), ['UA', 'UB', 'UC']);
});

test('tweede run zonder verandering stuurt niets', async () => {
  const { keten } = await evmKeten();
  const eerste = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  const tweede = await synchroniseer({ keten, staat: eerste.staat, ledenScores: { UA: 5 }, ledenAdres, nu: NU + 86_400_000 });
  assert.equal(tweede.status, 'klaar');
  assert.equal(tweede.wijzigingen, 0);
  assert.deepEqual(tweede.txs, []);
  assert.equal(tweede.staat.laatsteSync.tijd, '2026-12-17T04:10:00.000Z');
});

test('koppelen verplaatst het saldo naar het eigen adres en zet de botwallet op 0', async () => {
  const { keten, saldo } = await evmKeten();
  const eerste = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  const gekoppeld = { ...eerste.staat, leden: { UA: { ...eerste.staat.leden.UA, eigen: EIGEN } } };
  const tweede = await synchroniseer({ keten, staat: gekoppeld, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  assert.equal(tweede.status, 'klaar');
  assert.equal(await saldo(EIGEN), 5);
  assert.equal(await saldo(ledenAdres(0)), 0);
  assert.equal(tweede.staat.laatsteSync.adressen.UA, EIGEN, 'de run onthoudt op welk adres het saldo nu staat');
  const ontkoppeld = { ...tweede.staat, leden: { UA: { ...tweede.staat.leden.UA, eigen: null } } };
  await synchroniseer({ keten, staat: ontkoppeld, ledenScores: { UA: 6 }, ledenAdres, nu: NU });
  assert.equal(await saldo(EIGEN), 0);
  assert.equal(await saldo(ledenAdres(0)), 6);
});

test('overboeking naar een vreemd adres wordt teruggezet', async () => {
  const { evm, keten, saldo } = await evmKeten();
  const eerste = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  const gekoppeld = { ...eerste.staat, leden: { UA: { ...eerste.staat.leden.UA, eigen: EIGEN } } };
  const tweede = await synchroniseer({ keten, staat: gekoppeld, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  assert.equal((await evm.roep('transfer', [VREEMD, 2], EIGEN)).fout, null);
  assert.equal(await saldo(VREEMD), 2);
  const derde = await synchroniseer({ keten, staat: tweede.staat, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  assert.equal(derde.status, 'klaar');
  assert.equal(await saldo(EIGEN), 5);
  assert.equal(await saldo(VREEMD), 0);
});

test('120 leden gaan in drie porties', async () => {
  const { keten, saldo } = await evmKeten();
  const ledenScores = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`U${i}`, i + 1]));
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores, ledenAdres, nu: NU });
  assert.equal(u.status, 'klaar');
  assert.equal(u.txs.length, 3);
  assert.equal(u.wijzigingen, 120);
  assert.equal(await saldo(ledenAdres(0)), 1);
  assert.equal(await saldo(ledenAdres(119)), 120);
});

test('portie 2 faalt: geen nieuwe laatsteSync, volgende run herstelt', async () => {
  const goed = nepKeten();
  let keer = 0;
  const kapot = { ...goed.keten, zetSaldi: async (a, s) => { keer += 1; if (keer === 2) throw new Error('netwerk plat'); return goed.keten.zetSaldi(a, s); } };
  const ledenScores = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`U${i}`, 1]));
  const vorige = { tijd: '2026-12-15T04:10:00.000Z', txs: [], perLid: {}, gas: '0.06' };
  const u = await synchroniseer({ keten: kapot, staat: { ...LEGE_STAAT, laatsteSync: vorige }, ledenScores, ledenAdres, nu: NU });
  assert.equal(u.status, 'fout');
  assert.match(u.reden, /netwerk plat/);
  assert.equal(u.txs.length, 1, 'portie 1 is wel gelukt');
  assert.deepEqual(u.staat.laatsteSync, vorige);
  assert.deepEqual(u.staat.laatsteRun, { tijd: '2026-12-16T04:10:00.000Z', status: 'fout', reden: u.reden });
  assert.equal(Object.keys(u.staat.leden).length, 120, 'nummers blijven bewaard');
  const herstel = await synchroniseer({ keten: goed.keten, staat: u.staat, ledenScores, ledenAdres, nu: NU });
  assert.equal(herstel.status, 'klaar');
  assert.equal(herstel.wijzigingen, 70);
  assert.ok([...Array(120).keys()].every((n) => goed.saldi.get(ledenAdres(n)) === 1));
});

test('openstaande transactie: overgeslagen', async () => {
  const { keten } = nepKeten({ heeftOpenstaand: async () => true });
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 3 }, ledenAdres, nu: NU });
  assert.equal(u.status, 'overgeslagen');
  assert.equal(u.reden, 'openstaand');
  assert.equal(keten.aanroepen, 0);
  assert.equal(u.staat.laatsteSync, null);
  assert.equal(u.staat.laatsteRun.status, 'overgeslagen');
});

test('bot is geen eigenaar: fout geen-eigenaar', async () => {
  const { keten } = nepKeten({ eigenaar: async () => VREEMD });
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 3 }, ledenAdres, nu: NU });
  assert.equal(u.status, 'fout');
  assert.equal(u.reden, 'geen-eigenaar');
  assert.equal(keten.aanroepen, 0);
});

test('geen zaadzin in uitvoer', async () => {
  const sleutel = '0x' + 'ab'.repeat(32);
  const { keten } = nepKeten({ houders: async () => { throw new Error(`kapot met sleutel ${sleutel} en zin ${TESTZIN}`); } });
  const gelogd = [];
  const oud = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(oud)) console[k] = (...a) => gelogd.push(a.join(' '));
  let u;
  try {
    u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 3 }, ledenAdres, nu: NU });
  } finally {
    Object.assign(console, oud);
  }
  assert.equal(u.status, 'fout');
  const alles = JSON.stringify(u) + gelogd.join('\n');
  assert.ok(!alles.includes(TESTZIN), 'zaadzin gelekt');
  assert.ok(!alles.includes('ab'.repeat(32)), 'sleutel gelekt');
  assert.match(u.reden, /kapot met sleutel/);
});

test('schoon: verbergt sleutels en zaadzinnen, kort af', () => {
  assert.equal(schoon(new Error(`x ${'cd'.repeat(32)} y`)), 'x [verborgen] y');
  assert.equal(schoon({ shortMessage: 'kort', message: 'lang ' + TESTZIN }), 'kort');
  assert.ok(schoon(new Error('a'.repeat(500))).length <= 200);
  assert.equal(schoon(undefined), 'onbekende fout');
});

test('voegSyncSamen: een koppeling tijdens de run blijft bewaard', () => {
  const uitkomst = {
    ...LEGE_STAAT, contract: '0xC', volgendNummer: 2,
    leden: { UA: { nummer: 0, eigen: null }, UB: { nummer: 1, eigen: null } },
    laatsteSync: { tijd: 't', txs: [], perLid: { UA: 1, UB: 2 }, gas: '1' },
    laatsteRun: { tijd: 't', status: 'klaar', reden: null },
  };
  const huidig = { ...LEGE_STAAT, contract: '0xC', volgendNummer: 1, leden: { UA: { nummer: 0, eigen: EIGEN } } };
  assert.deepEqual(voegSyncSamen(huidig, uitkomst), {
    ...LEGE_STAAT, contract: '0xC', volgendNummer: 2,
    leden: { UA: { nummer: 0, eigen: EIGEN }, UB: { nummer: 1, eigen: null } },
    laatsteSync: uitkomst.laatsteSync,
    laatsteRun: uitkomst.laatsteRun,
  });
});

test('maakKeten: zelfde botadres, en een plat netwerk geeft een korte fout zonder geheimen', async () => {
  const { maakKeten } = require('./muntketen.js');
  const keten = maakKeten({ zaadzin: TESTZIN, rpc: 'http://127.0.0.1:9', contractAdres: getAddress('0x' + 'c0'.repeat(20)) });
  assert.equal(keten.botAdres, BOT);
  await assert.rejects(keten.eigenaar(), (e) => {
    assert.ok(!e.message.includes(TESTZIN));
    assert.ok(e.message.length < 200, e.message);
    return true;
  });
  assert.throws(() => adresDeriveerder('geen echte zin'), (e) => e.message === 'MUNT_ZAADZIN is ongeldig');
  assert.throws(() => maakKeten({ zaadzin: 'nog een foute zin', contractAdres: BOT }), (e) => !e.message.includes('foute zin'));
});

const KAS1 = getAddress('0x' + 'c1'.repeat(20));
const KAS2 = getAddress('0x' + 'c2'.repeat(20));

test('kassen krijgen hun saldo, laatsteSync onthoudt ze, en een kas zonder spelsaldo valt niet op 0', async () => {
  const { keten, saldi } = nepKeten();
  saldi.set(KAS2, 9); // stond al op de keten met een afwijkend saldo
  const kassen = [{ nummer: 1, adres: KAS1, saldo: 7 }, { nummer: 2, adres: KAS2, saldo: 9 }];
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5 }, ledenAdres, kassen, nu: NU });
  assert.equal(u.status, 'klaar');
  assert.equal(saldi.get(KAS1), 7);
  assert.equal(saldi.get(KAS2), 9, 'kas 2 stond al goed en blijft staan');
  assert.deepEqual(u.staat.laatsteSync.kassen, { 1: 7, 2: 9 });
  const tweede = await synchroniseer({ keten, staat: u.staat, ledenScores: { UA: 5 }, ledenAdres, kassen: [{ nummer: 1, adres: KAS1, saldo: 3 }, kassen[1]], nu: NU });
  assert.equal(tweede.wijzigingen, 1);
  assert.equal(saldi.get(KAS1), 3);
});

test('de Kroket God houdt zijn saldo, behalve met godNaarNul', async () => {
  const { keten, saldi } = nepKeten();
  saldi.set(BOT, 12);
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: { UA: 5 }, ledenAdres, nu: NU });
  assert.equal(saldi.get(BOT), 12, 'zonder godNaarNul blijft de God staan');
  assert.equal(u.wijzigingen, 1);
  const reset = await synchroniseer({ keten, staat: u.staat, ledenScores: { UA: 5 }, ledenAdres, godNaarNul: true, nu: NU });
  assert.equal(saldi.get(BOT), 0);
  assert.equal(reset.wijzigingen, 1);
  // Staat de God niet in de houderslijst, dan leest de run hem toch en zet hem op 0.
  const { keten: k2, saldi: s2 } = nepKeten({ houders: async () => [] });
  s2.set(BOT, 4);
  const r2 = await synchroniseer({ keten: k2, staat: LEGE_STAAT, ledenScores: {}, ledenAdres, godNaarNul: true, nu: NU });
  assert.equal(s2.get(BOT), 0);
  assert.equal(r2.status, 'klaar');
});

// ── Final review, deel 2: met `blok` alleen echte afwijkingen gelijkzetten ──────────────────────────────────────────
// De munt-motor geeft het blok mee tot waar hij overboekingen las. Een adres wordt alleen gelijkgezet als het op de kop
// én op dat blok afwijkt van het spel. Een verse overboeking uit MetaMask (na dat blok, nog niet gelezen) en een verse
// boeking van de bot zelf wijken maar op één van de twee af; echte scheefgroei op allebei.
const VREEMD2 = getAddress('0x' + '7f'.repeat(20));
const SPEL = { UA: 20, UB: 10, UC: 5, UD: 7 };
function ketenMetVerleden() {
  const [a, b, c, d] = [0, 1, 2, 3].map((n) => ledenAdres(n));
  const kop = { [a]: 15, [b]: 15, [c]: 5, [d]: 9, [VREEMD]: 2, [VREEMD2]: 3 };
  const toen = { [a]: 20, [b]: 10, [c]: 3, [d]: 9, [VREEMD]: 2, [VREEMD2]: 0 };
  const gelezen = [];
  const gezet = [];
  const keten = {
    botAdres: BOT,
    eigenaar: async () => BOT,
    houders: async () => Object.keys(kop),
    saldi: async (...args) => {
      gelezen.push(args.length);
      const bron = args.length > 1 ? toen : kop;
      return Object.fromEntries(args[0].map((x) => [x, bron[x] || 0]));
    },
    heeftOpenstaand: async () => false,
    zetSaldi: async (adressen, s) => { gezet.push(...adressen.map((x, i) => [x, s[i]])); return { hash: '0x' + '1'.repeat(64) }; },
    gasSaldo: async () => '0.05',
  };
  return { keten, gelezen, gezet, a, b, c, d };
}

test('met blok: alleen een adres dat op de kop én op dat blok afwijkt, wordt gelijkgezet', async () => {
  const { keten, gelezen, gezet, d } = ketenMetVerleden();
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: SPEL, ledenAdres, nu: NU, blok: 990 });
  assert.equal(u.status, 'klaar', u.reden);
  // UA en UB: een verse overboeking (kop wijkt af, het blok niet); UC: een verse boeking (het blok wijkt af, de kop
  // niet); VREEMD2: een verse overboeking naar een vreemd adres. Alleen UD en VREEMD wijken op allebei af.
  assert.deepEqual(gezet, [[d, 7], [VREEMD, 0]]);
  assert.equal(u.wijzigingen, 2);
  assert.ok(gelezen.includes(2), 'de stand op het blok is gelezen');
});

test('zonder blok: hetzelfde plan als altijd, en saldi leest alleen de kop', async () => {
  const { keten, gelezen, gezet, a, b, d } = ketenMetVerleden();
  const u = await synchroniseer({ keten, staat: LEGE_STAAT, ledenScores: SPEL, ledenAdres, nu: NU });
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(gezet, [[a, 20], [b, 10], [d, 7], [VREEMD, 0], [VREEMD2, 0]]);
  assert.deepEqual(gelezen, [1], 'één keer saldi, zonder blok');
});
