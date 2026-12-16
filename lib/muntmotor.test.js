// Kroketpunt 2: de munt-motor, scenario's op een nagebootste blockchain (geen netwerk).
// De zaadzin hieronder is de openbaar bekende testzin (Hardhat/Foundry); hij beheert niets van waarde.
// Leden UA en UB vormen een verbond, UC is los. Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HDNodeWallet } = require('ethers');
const { maakEvm } = require('./munt/evmproef.js');
const { maakEvmKeten, MAX_LOGBEREIK } = require('./munt/evmketen.js');
const { adresDeriveerder, laadArtefact, maakKeten } = require('./muntketen.js');
const { LEGE_STAAT } = require('./munt.js');
const { GOD, uitDelta, MAX_RIJ } = require('./muntboeking.js');
const verbondskas = require('./verbondskas.js');
const { draaiRonde, BEVESTIGINGEN } = require('./muntmotor.js');

const TESTZIN = 'test test test test test test test test test test test junk';
const ARTEFACT = laadArtefact();
const ledenAdres = adresDeriveerder(TESTZIN);
const BOT = ledenAdres.botAdres;
const wortel = HDNodeWallet.fromPhrase(TESTZIN, '', 'm');
const rekening = (n) => wortel.derivePath(`44'/60'/0'/0/${n}`).address;
const EIGEN = { UA: rekening(1), UB: rekening(2), UC: rekening(3) };
const VREEMD = rekening(9);
const KAS0 = ledenAdres.kasAdres(0);
const NUMMER = { UA: 0, UB: 1, UC: 2 };

const NU = Date.parse('2026-12-16T10:00:00Z'); // woensdag
const MIN = 60_000;
const dagVan = (nu) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nu));
const kloon = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

// Het spel zoals index.js het straks inspuit: staat via getters, schrijven via werkMuntBij/werkKasBij (met een
// JSON-rondje, zoals bewaren op schijf), en tellers om te zien wat de motor deed.
function maakSpel({ scores, munt, kas, groepen, inst, week = '2026-W51' }) {
  const s = { scores: { ...scores }, munt: kloon(munt), kas: kloon(kas), meldingen: [], faucet: [], week, inst: { ...inst } };
  const spel = {
    muntStaat: () => s.munt,
    kasStaat: () => s.kas,
    werkMuntBij: (fn) => { s.munt = kloon(fn(s.munt)); },
    werkKasBij: (fn) => { s.kas = kloon(fn(s.kas)); },
    scores: () => ({ ...s.scores }),
    verplaatsKaal: (a, b, n) => { s.scores[a] -= n; s.scores[b] += n; },
    haalAfKaal: (id, n) => { s.scores[id] -= n; },
    groepen: () => groepen.map((g) => [...g]),
    alliantiesActief: () => true,
    verbannen: () => false,
    dag: dagVan,
    week: () => s.week,
    meld: (userId, geval, gegevens) => { s.meldingen.push({ userId, geval, gegevens }); },
    faucet: async (adres) => { s.faucet.push(adres); return { ok: true, hash: '0x' + 'ab'.repeat(32) }; },
    instellingen: () => ({ ...s.inst }),
  };
  return { spel, s };
}

// Een spel met KROK aan, een geslagen contract en een eerste ronde achter de rug (laatsteBlok staat, keten = spel).
async function opzet({ eigen = ['UA'], scores = { UA: 20, UB: 10, UC: 5 }, groepen = [['UA', 'UB']], inst = {}, startBlok } = {}) {
  const evm = await maakEvm(ARTEFACT, { god: BOT });
  const keten = maakEvmKeten(evm, { botAdres: BOT, startBlok });
  const leden = {};
  for (const id of Object.keys(scores)) leden[id] = { nummer: NUMMER[id], eigen: eigen.includes(id) ? EIGEN[id] : null };
  const munt = { ...LEGE_STAAT, contract: evm.contractAdres, leden, volgendNummer: 3 };
  const kas = verbondskas.koppelAanGroepen(verbondskas.LEGE_STAAT, groepen, NU - 2 * 86_400_000).staat;
  const { spel, s } = maakSpel({ scores, munt, kas, groepen, inst: { aan: true, overboekenAan: true, faucetAan: false } });
  const opties = { ledenAdres, kasAdres: ledenAdres.kasAdres };
  const ronde = (nu = NU) => draaiRonde({ keten, spel, nu, opties });
  const eerste = await ronde(NU - MIN);
  assert.equal(eerste.status, 'klaar', `eerste ronde: ${eerste.reden}`);
  // De keten loopt door: zo ligt de eerste gelijkzetting vóór het blok tot waar de volgende ronde leest, zoals op de
  // echte keten na de eerste minuut. Anders ziet gelijkzetten daar nog de lege keten van vóór de eerste ronde.
  keten.legeBlokken(BEVESTIGINGEN);
  Object.assign(s.inst, inst); // pas na de eerste ronde, zodat die nog geen test-ETH aanvraagt
  s.meldingen.length = 0;
  return { evm, keten, spel, s, ronde, opties };
}

const adresVan = (s, id) => s.munt.leden[id].eigen || ledenAdres(s.munt.leden[id].nummer);

async function ketenGelijkAanSpel(keten, s) {
  for (const [id, score] of Object.entries(s.scores)) {
    assert.equal(await keten.saldo(adresVan(s, id)), score, `${id} op de keten`);
  }
  for (const k of Object.values(s.kas.kassen)) {
    assert.equal(await keten.saldo(ledenAdres.kasAdres(k.nummer)), k.saldo, `kas ${k.nummer} op de keten`);
  }
}

// ── Begin, uit en geen contract ─────────────────────────────────────────────────────────────────────

test('de nagebootste keten heeft elke methode van maakKeten', async () => {
  const echt = maakKeten({ zaadzin: TESTZIN, contractAdres: KAS0 }); // maakt geen verbinding
  const nagebootst = maakEvmKeten(await maakEvm(ARTEFACT, { god: BOT }), { botAdres: BOT });
  for (const [naam, waarde] of Object.entries(echt)) assert.equal(typeof nagebootst[naam], typeof waarde, naam);
  assert.equal(nagebootst.botAdres, echt.botAdres);
});

test('uit: de motor raakt niets aan', async () => {
  const { keten, spel, s } = await opzet();
  s.inst.aan = false;
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  const voor = kloon(s.munt);
  const u = await draaiRonde({ keten, spel, nu: NU, opties: { ledenAdres } });
  assert.equal(u.status, 'uit');
  assert.deepEqual(s.munt, voor);
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 });
});

test('geen contract: de motor raakt niets aan', async () => {
  const { keten, spel, s } = await opzet();
  s.munt.contract = null;
  const voor = kloon(s.munt);
  const u = await draaiRonde({ keten, spel, nu: NU, opties: { ledenAdres } });
  assert.equal(u.status, 'geen-contract');
  assert.deepEqual(s.munt, voor);
});

test('eerste ronde: laatsteBlok op kop min BEVESTIGINGEN, er wordt niets gelezen; keten gelijk aan spel', async () => {
  const evm = await maakEvm(ARTEFACT, { god: BOT });
  const keten = maakEvmKeten(evm, { botAdres: BOT });
  const gelezen = [];
  const lees = keten.overboekingen;
  keten.overboekingen = (a, b) => { gelezen.push([a, b]); return lees(a, b); };
  const munt = { ...LEGE_STAAT, contract: evm.contractAdres };
  const kas = verbondskas.koppelAanGroepen(verbondskas.LEGE_STAAT, [['UA', 'UB']], NU).staat;
  const { spel, s } = maakSpel({ scores: { UA: 20, UB: 10 }, munt, kas, groepen: [['UA', 'UB']], inst: { aan: true, overboekenAan: true } });
  const kop = await keten.blokNummer();
  const u = await draaiRonde({ keten, spel, nu: NU, opties: { ledenAdres } });
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(s.munt.laatsteBlok, kop - BEVESTIGINGEN);
  assert.deepEqual(gelezen, []);
  assert.deepEqual(Object.keys(s.munt.leden).sort(), ['UA', 'UB'], 'nummers toegewezen');
  assert.equal(s.munt.laatsteWeek, '2026-W51');
  assert.deepEqual(s.munt.laatsteRun, { tijd: new Date(NU).toISOString(), status: 'klaar', reden: null });
  await ketenGelijkAanSpel(keten, s);
});

// Final review I1: blokNummer en het lezen kunnen bij een RPC achter een load balancer op verschillende nodes landen.
// Een node die achterloopt, geeft logs tot zijn eigen kop zonder fout; laatsteBlok schuift toch door, en dat blok
// wordt nooit meer gelezen. Met 10 blokken marge (20 seconden op Base) valt er niets tussen.
test('lezen tot 10 blokken onder de kop: een overboeking 9 blokken diep wacht nog, 10 blokken diep telt hij', async () => {
  const { keten, s, ronde } = await opzet();
  const gelezen = [];
  const lees = keten.overboekingen;
  keten.overboekingen = (a, b) => { gelezen.push([a, b]); return lees(a, b); };
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  const blok = await keten.blokNummer(); // het blok van de overboeking
  keten.legeBlokken(9);
  const kop = await keten.blokNummer();
  let u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(gelezen.at(-1)[1], kop - 10, 'gelezen tot de kop min 10');
  assert.equal(s.munt.laatsteBlok, kop - 10);
  assert.ok(s.munt.laatsteBlok < blok, 'het blok van de overboeking is nog niet gelezen');
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 }, '9 blokken diep: telt nog niet');
  assert.deepEqual(s.munt.overboekingen || [], []);

  keten.legeBlokken(1);
  const kop2 = await keten.blokNummer();
  assert.ok(kop2 - 10 >= blok);
  u = await ronde(NU + MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(gelezen.at(-1)[1], kop2 - 10);
  assert.equal(s.munt.laatsteBlok, kop2 - 10);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 }, '10 blokken diep: de overboeking telt');
  await ketenGelijkAanSpel(keten, s);
});

// ── Final review, deel 2: gelijkzetten laat verse overboekingen en boekingen staan ───────────────────────────────
// Met 10 bevestigingen ziet gelijkzetten (dat de kop leest) een verse overboeking uit MetaMask al voordat de motor hem
// leest. Het corrigeert daarom alleen een adres dat op de kop én op laatsteBlok afwijkt van het spel.

// Telt de zetSaldi-transacties van gelijkzetten.
function telZetSaldi(keten) {
  const gezet = [];
  const zet = keten.zetSaldi;
  keten.zetSaldi = async (adressen, saldi) => { gezet.push(adressen.map((a, i) => [a, saldi[i]])); return zet(adressen, saldi); };
  return gezet;
}

test('de nagebootste keten geeft de saldi op een eerder blok', async () => {
  const { keten } = await opzet();
  const voor = await keten.blokNummer();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  assert.deepEqual(await keten.saldi([EIGEN.UA, ledenAdres(1)], voor), { [EIGEN.UA]: 20, [ledenAdres(1)]: 10 });
  assert.deepEqual(await keten.saldi([EIGEN.UA, ledenAdres(1)]), { [EIGEN.UA]: 15, [ledenAdres(1)]: 15 });
  assert.deepEqual(await keten.saldi([EIGEN.UA], 0), { [EIGEN.UA]: 0 }, 'vóór de eerste schrijfactie: 0');
});

test('geen stuiteren: een verse overboeking UA→UB (eigen wallets) blijft op de keten staan tot de motor hem telt', async () => {
  const { keten, s, ronde } = await opzet({ eigen: ['UA', 'UB'] });
  const gezet = telZetSaldi(keten);
  await keten.lidStuurt(EIGEN.UA, EIGEN.UB, 5);
  keten.legeBlokken(3);
  let u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(gezet, [], 'nog niet gelezen: geen zetSaldi');
  assert.equal(await keten.saldo(EIGEN.UA), 15, 'UA niet teruggezet');
  assert.equal(await keten.saldo(EIGEN.UB), 15, 'UB niet teruggezet');
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 }, 'nog niet geteld');
  keten.legeBlokken(BEVESTIGINGEN);
  u = await ronde(NU + MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 }, 'één keer geteld');
  assert.equal((s.munt.overboekingen || []).filter((o) => o.telt).length, 1);
  assert.deepEqual(gezet, [], 'ook daarna geen correctie');
  await ketenGelijkAanSpel(keten, s);
});

test('een spelbetaling die stap 2 boekt, geeft in dezelfde ronde geen zetSaldi', async () => {
  const { keten, s, ronde } = await opzet();
  const gezet = telZetSaldi(keten);
  s.scores = { UA: 14, UB: 15, UC: 9 };
  s.munt.boekingen = [uitDelta('UC', 4, 'UA'), uitDelta('UA', -2), uitDelta('UB', 5)];
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.munt.boekingen, []);
  assert.deepEqual(gezet, []);
  await ketenGelijkAanSpel(keten, s);
});

test('een overboeking die niet telt, draait gelijkzetten pas terug als hij 10 blokken diep is', async () => {
  const { keten, s, ronde } = await opzet();
  const gezet = telZetSaldi(keten);
  await keten.lidStuurt(EIGEN.UA, VREEMD, 3);
  keten.legeBlokken(3);
  await ronde();
  assert.deepEqual(gezet, [], 'nog niet gelezen: nog niet teruggedraaid');
  assert.equal(await keten.saldo(VREEMD), 3);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde(NU + MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(s.munt.overboekingen.at(-1).telt, false);
  assert.equal(gezet.length, 1, 'één correctie');
  assert.equal(await keten.saldo(EIGEN.UA), 20);
  assert.equal(await keten.saldo(VREEMD), 0);
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 });
  await ketenGelijkAanSpel(keten, s);
});

// ── Overboekingen uit MetaMask ──────────────────────────────────────────────────────────────────────

test('geldige overboeking UA naar UB (botwallet) telt: spel verplaatst, keten gelijk, melding voor UB', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 });
  assert.deepEqual(s.meldingen, [{ userId: 'UB', geval: 'munt-ontvangen', gegevens: { van: 'UA', bedrag: 5 } }]);
  await ketenGelijkAanSpel(keten, s);
  assert.equal(u.gebeurd.metamask, 5);
  assert.equal(u.gebeurd.teruggedraaid, 0);
  const regel = s.munt.overboekingen.at(-1);
  assert.equal(regel.van, 'UA');
  assert.equal(regel.naar, 'UB');
  assert.equal(regel.bedrag, 5);
  assert.equal(regel.telt, true);
  assert.equal(regel.reden, null);
  assert.match(regel.txHash, /^0x[0-9a-f]{64}$/);
  assert.equal(regel.tijd, new Date(NU).toISOString());
  assert.equal(s.munt.overgeboekt[dagVan(NU)].UA, 5, 'daggrens-boek');
  assert.equal(s.munt.verwerkt.length, 1);
});

test('UA naar een vreemd adres: spel blijft, UA krijgt zijn KROK terug, vreemd adres 0, melding met reden', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, VREEMD, 3);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 });
  assert.equal(await keten.saldo(EIGEN.UA), 20);
  assert.equal(await keten.saldo(VREEMD), 0);
  assert.deepEqual(s.meldingen, [{
    userId: 'UA', geval: 'munt-teruggedraaid', gegevens: { reden: 'geen-bondgenoot', bedrag: 3, vandaag: 0, score: 20 },
  }]);
  const regel = s.munt.overboekingen.at(-1);
  assert.deepEqual({ van: regel.van, naar: regel.naar, telt: regel.telt, reden: regel.reden }, { van: 'UA', naar: null, telt: false, reden: 'geen-bondgenoot' });
  assert.equal(u.gebeurd.teruggedraaid, 3);
  assert.equal(s.munt.overgeboekt?.[dagVan(NU)]?.UA ?? 0, 0, 'telt niet mee voor de daggrens');
});

test('storting in de kas: kas +n, UA -n, keten gelijk, geen melding', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, KAS0, 4);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 16, UB: 10, UC: 5 });
  assert.equal(s.kas.kassen[0].saldo, 4);
  assert.deepEqual(s.kas.kassen[0].inleg, { UA: 4 });
  assert.deepEqual(s.meldingen, []);
  await ketenGelijkAanSpel(keten, s);
  assert.equal(s.munt.overboekingen.at(-1).naar, 'kas:0');
});

test('na een kasstorting roept de motor spel.naStorting aan', async () => {
  const { keten, spel, s, ronde } = await opzet();
  const gestort = [];
  spel.naStorting = (nummer) => { gestort.push([nummer, s.kas.kassen[nummer].saldo]); };
  await keten.lidStuurt(EIGEN.UA, KAS0, 4);
  keten.legeBlokken(BEVESTIGINGEN);
  await ronde();
  assert.deepEqual(gestort, [[0, 4]], 'na de storting, met het nieuwe saldo al bewaard');
});

test('daggrens: 6 telt, daarna 5 telt niet (samen 11)', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 6);
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  await ronde();
  assert.deepEqual(s.scores, { UA: 14, UB: 16, UC: 5 });
  assert.equal(s.munt.overgeboekt[dagVan(NU)].UA, 6);
  assert.deepEqual(s.meldingen.map((m) => m.geval), ['munt-ontvangen', 'munt-teruggedraaid']);
  assert.deepEqual(s.meldingen[1].gegevens, { reden: 'daggrens', bedrag: 5, vandaag: 6, score: 14 });
  await ketenGelijkAanSpel(keten, s);
});

test('hoogstens 5 meldingen per lid per dag', async () => {
  const { keten, s, ronde } = await opzet();
  for (let i = 0; i < 7; i++) await keten.lidStuurt(EIGEN.UA, VREEMD, 1);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(s.meldingen.filter((m) => m.geval === 'munt-teruggedraaid').length, 5);
  assert.equal(s.munt.overboekingen.length, 7, 'de log heeft ze wel allemaal');
  assert.equal(u.gebeurd.teruggedraaid, 7);
  assert.equal(s.munt.meldingen[dagVan(NU)].UA, 5);
});

test('overboeking van 0 via transferFrom: genegeerd, geen melding, geen afzender opgevraagd', async () => {
  const { keten, s, ronde } = await opzet();
  let gevraagd = 0;
  const vraag = keten.txAfzender;
  keten.txAfzender = (h) => { gevraagd += 1; return vraag(h); };
  await keten.lidRoept(VREEMD, 'transferFrom', [EIGEN.UA, ledenAdres(1), 0]);
  assert.ok(keten.alleOverboekingen().some((l) => l.bedrag === 0 && l.van === EIGEN.UA), 'de keten gaf een Transfer van 0');
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.meldingen, []);
  assert.deepEqual(s.munt.overboekingen || [], []);
  assert.deepEqual(s.munt.verwerkt || [], []);
  assert.equal(gevraagd, 0);
});

test('nep-KROK: een tweede contract met dezelfde naam verandert niets', async () => {
  const { keten, s, ronde } = await opzet();
  const nep = maakEvmKeten(await maakEvm(ARTEFACT, { god: BOT }), { botAdres: BOT });
  await nep.lidRoept(BOT, 'zetSaldi', [[EIGEN.UA], [50]]);
  await nep.lidStuurt(EIGEN.UA, ledenAdres(1), 7);
  nep.legeBlokken(BEVESTIGINGEN);
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 });
  assert.deepEqual(s.meldingen, []);
  assert.deepEqual(s.munt.overboekingen || [], []);
  await ketenGelijkAanSpel(keten, s);
});

// ── Boekingen ───────────────────────────────────────────────────────────────────────────────────────

test('spelbetalingen staan op de keten als eigen overboekingen (roof, casinoverlies, zakgeld)', async () => {
  const { keten, s, ronde } = await opzet();
  // Roof UA→UC 4, casinoverlies UA 2, zakgeld UB 5: het spel veranderde al, de rij wacht op de motor.
  s.scores = { UA: 14, UB: 15, UC: 9 };
  s.munt.boekingen = [uitDelta('UC', 4, 'UA'), uitDelta('UA', -2), uitDelta('UB', 5)];
  const sinds = await keten.blokNummer();
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.munt.boekingen, []);
  const nieuw = keten.alleOverboekingen().filter((l) => l.blok > sinds).map((l) => [l.van, l.naar, l.bedrag]);
  assert.deepEqual(nieuw.find((t) => t[0] === EIGEN.UA && t[1] === ledenAdres(2)), [EIGEN.UA, ledenAdres(2), 4], 'Transfer(UA→UC)');
  assert.deepEqual(nieuw.find((t) => t[0] === EIGEN.UA && t[1] === BOT), [EIGEN.UA, BOT, 2], 'Transfer(UA→bot)');
  assert.deepEqual(nieuw.find((t) => t[0] === BOT && t[1] === ledenAdres(1)), [BOT, ledenAdres(1), 5], 'Transfer(bot→UB)');
  await ketenGelijkAanSpel(keten, s);
  assert.deepEqual(s.munt.laatsteSync.txs, [], 'na de boekingen hoefde gelijkzetten niets meer');
  assert.deepEqual(u.gebeurd, { lidLid: 4, aanGod: 2, vanGod: 5, metamask: 0, teruggedraaid: 0, faucet: 0, runs: 1 });
});

test('een boeking van de bot tussen twee bondgenoten met eigen wallet telt niet als overboeking', async () => {
  const { keten, s, ronde } = await opzet({ eigen: ['UA', 'UB'] });
  s.scores = { UA: 17, UB: 13, UC: 5 }; // /kroketgod gun UA→UB 3
  s.munt.boekingen = [uitDelta('UB', 3, 'UA')];
  await ronde();
  assert.ok(keten.alleOverboekingen().some((l) => l.van === EIGEN.UA && l.naar === EIGEN.UB && l.bedrag === 3), 'de bot boekte UA→UB');
  keten.legeBlokken(BEVESTIGINGEN);
  const u = await ronde(NU + MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 17, UB: 13, UC: 5 });
  assert.deepEqual(s.meldingen, []);
  assert.deepEqual(s.munt.overboekingen || [], []);
  assert.equal(u.gebeurd.metamask, 0);
  await ketenGelijkAanSpel(keten, s);
});

test('openstaande transactie: overboekingen wel, boekingen en gelijkzetten niet', async () => {
  const { keten, s, ronde } = await opzet();
  keten.heeftOpenstaand = async () => true;
  s.munt.boekingen = [uitDelta('UA', -2)];
  s.scores.UA = 18;
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  const voorSync = s.munt.laatsteSync;
  const u = await ronde();
  assert.equal(u.status, 'klaar');
  assert.equal(u.reden, 'openstaand');
  assert.deepEqual(s.scores, { UA: 13, UB: 15, UC: 5 }, 'de overboeking telde');
  assert.equal(s.munt.boekingen.length, 1, 'de boeking wacht');
  assert.deepEqual(s.munt.laatsteSync, voorSync);
  assert.equal(s.munt.laatsteRun.reden, 'openstaand');
});

test('boek mislukt: de portie blijft weg, de ronde stopt met fout, gelijkzetten wacht', async () => {
  const { keten, s, ronde } = await opzet();
  s.munt.boekingen = [uitDelta('UA', -2), uitDelta('UB', 1)];
  s.scores = { UA: 18, UB: 11, UC: 5 };
  keten.faal.boek = true;
  const u = await ronde();
  assert.equal(u.status, 'fout');
  assert.match(u.reden, /boek/);
  assert.deepEqual(s.munt.boekingen, [], 'liever een losse transactie missen dan dubbel');
  assert.equal(await keten.saldo(EIGEN.UA), 20, 'niet gelijkgezet');
  assert.equal(s.munt.laatsteRun.status, 'fout');
  keten.faal.boek = false;
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', weer.reden);
  await ketenGelijkAanSpel(keten, s);
});

test('een volle rij (boekingen weggevallen) staat in laatsteRun', async () => {
  const { s, ronde } = await opzet();
  // Regels zonder geldig bedrag: naarKeten laat ze vallen, dus de test hoeft geen 40 bundels te boeken.
  s.munt.boekingen = Array.from({ length: MAX_RIJ }, () => ({ van: 'UA', naar: GOD, bedrag: 0, soort: 'spel' }));
  const u = await ronde();
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(u.rijVol, true);
  assert.equal(s.munt.laatsteRun.rijVol, true);
  assert.deepEqual(s.munt.boekingen, []);
});

test('een boeking die tijdens de ronde binnenkomt blijft in de rij', async () => {
  const { keten, s, ronde } = await opzet();
  s.munt.boekingen = [uitDelta('UA', -2)];
  s.scores.UA = 18;
  const boek = keten.boek;
  keten.boek = async (...a) => {
    s.munt = { ...s.munt, boekingen: [...s.munt.boekingen, uitDelta('UB', 1)] }; // index.js voegt achteraan toe
    return boek(...a);
  };
  await ronde();
  assert.deepEqual(s.munt.boekingen, [uitDelta('UB', 1)]);
});

// ── Review Focus 1: nooit dubbel tellen ─────────────────────────────────────────────────────────────

test('dubbel tellen kan niet: een ronde die na stap 1 een fout gooit en opnieuw draait, telt één keer', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  keten.faal.heeftOpenstaand = true;
  const eerst = await ronde();
  assert.equal(eerst.status, 'fout');
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 });
  keten.faal.heeftOpenstaand = false;
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', weer.reden);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 });
  assert.equal(s.meldingen.filter((m) => m.geval === 'munt-ontvangen').length, 1);
  await ketenGelijkAanSpel(keten, s);
});

test('dubbel tellen kan niet: een fout midden in een stuk, de sleutel houdt de eerste tegen', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 2);
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 3);
  keten.legeBlokken(BEVESTIGINGEN);
  const vraag = keten.txAfzender;
  let n = 0;
  keten.txAfzender = async (h) => { n += 1; if (n === 2) throw new Error('txAfzender: netwerkfout'); return vraag(h); };
  const eerst = await ronde();
  assert.equal(eerst.status, 'fout');
  assert.deepEqual(s.scores, { UA: 18, UB: 12, UC: 5 }, 'alleen de eerste telde');
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', weer.reden);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 });
  assert.equal(s.munt.overboekingen.length, 2);
  await ketenGelijkAanSpel(keten, s);
});

test('dubbel tellen kan niet: ook als de sleutel al uit de 500 is gevallen, leest een herstart het oude blok niet opnieuw', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 2);
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 3);
  keten.legeBlokken(BEVESTIGINGEN);
  const vraag = keten.txAfzender;
  let n = 0;
  keten.txAfzender = async (h) => {
    n += 1;
    if (n === 2) {
      // Veel ander verkeer duwde de sleutel van de eerste overboeking eruit, en toen viel de RPC weg.
      s.munt = { ...s.munt, verwerkt: Array.from({ length: 500 }, (_, i) => `0xander:${i}`) };
      throw new Error('txAfzender: netwerkfout');
    }
    return vraag(h);
  };
  assert.equal((await ronde()).status, 'fout');
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', weer.reden);
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 }, 'elk één keer');
  await ketenGelijkAanSpel(keten, s);
});

test('herstart tussen vastleggen en verplaatsen: liever één keer niet tellen dan dubbel', async () => {
  const { keten, spel, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  const verplaats = spel.verplaatsKaal;
  spel.verplaatsKaal = () => { throw new Error('proces stopt'); };
  const eerst = await ronde();
  assert.equal(eerst.status, 'fout');
  assert.equal(s.munt.verwerkt.length, 1, 'de sleutel lag al vast');
  spel.verplaatsKaal = verplaats;
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', weer.reden);
  assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 }, 'nul keer geteld');
  assert.equal(await keten.saldo(EIGEN.UA), 20, 'de keten draaide hem terug');
  assert.equal(await keten.saldo(ledenAdres(1)), 10);
});

test('de sleutels en de log houden hoogstens 500 regels', async () => {
  const { keten, s, ronde } = await opzet();
  s.munt.verwerkt = Array.from({ length: 500 }, (_, i) => `0xoud:${i}`);
  s.munt.overboekingen = Array.from({ length: 500 }, (_, i) => ({ tijd: 'x', van: 'UA', naar: null, bedrag: 1, telt: false, reden: 'uit', txHash: `0xoud${i}` }));
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 1);
  keten.legeBlokken(BEVESTIGINGEN);
  await ronde();
  assert.equal(s.munt.verwerkt.length, 500);
  assert.equal(s.munt.verwerkt[0], '0xoud:1');
  assert.match(s.munt.verwerkt.at(-1), /^0x[0-9a-f]{64}:0$/);
  assert.equal(s.munt.overboekingen.length, 500);
  assert.equal(s.munt.overboekingen.at(-1).telt, true);
});

test('lezen in stukken van hoogstens 100 blokken, hoogstens 10 per ronde; de rest volgt', async () => {
  const { keten, s, ronde } = await opzet({ startBlok: 100_000 });
  const kop = await keten.blokNummer();
  s.munt.laatsteBlok = kop - BEVESTIGINGEN - 1_500;
  const start = s.munt.laatsteBlok;
  const gelezen = [];
  const lees = keten.overboekingen;
  keten.overboekingen = (a, b) => { gelezen.push([a, b]); return lees(a, b); };
  const u = await ronde();
  assert.equal(u.status, 'klaar', `reden: ${u.reden}`);
  assert.equal(gelezen.length, 10);
  assert.deepEqual(gelezen[0], [start + 1, start + 100]);
  assert.deepEqual(gelezen[9], [start + 901, start + 1_000]);
  assert.equal(s.munt.laatsteBlok, start + 1_000);
  gelezen.length = 0;
  const kop2 = await keten.blokNummer();
  await ronde(NU + MIN);
  assert.equal(gelezen[0][0], start + 1_001);
  assert.equal(gelezen.at(-1)[1], kop2 - BEVESTIGINGEN);
  assert.equal(s.munt.laatsteBlok, kop2 - BEVESTIGINGEN);
});

test('een achterstand groter dan wat de openbare RPC per leesverzoek toestaat, laat de ronde niet falen', async () => {
  // sepolia.base.org gaf op 16 dec 2026 "413 Payload Too Large" bij eth_getLogs over 2000 blokken; de eerste ronde na
  // de overstap faalde daardoor. De nagebootste keten weigert net zo (MAX_LOGBEREIK in lib/munt/evmketen.js).
  const { keten, s, ronde } = await opzet({ startBlok: 100_000 });
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(MAX_LOGBEREIK * 3);
  const u = await ronde();
  assert.equal(u.status, 'klaar', `reden: ${u.reden}`);
  assert.equal(s.scores.UA, 15);
  assert.equal(s.scores.UB, 15);
});

// ── Review Focus 2: RPC weg ─────────────────────────────────────────────────────────────────────────

test('RPC weg: blokNummer gooit, de ronde eindigt met reden, spel onveranderd, geen rejection', async () => {
  const { keten, s, ronde } = await opzet();
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  keten.faal.blokNummer = true;
  const losgelaten = [];
  const vang = (e) => losgelaten.push(e);
  process.on('unhandledRejection', vang);
  try {
    const u = await ronde();
    await new Promise((r) => setImmediate(r));
    assert.equal(u.status, 'fout');
    assert.equal(u.reden, 'blokNummer: netwerkfout');
    assert.equal(u.gebeurd.runs, 1);
    assert.deepEqual(s.scores, { UA: 20, UB: 10, UC: 5 });
    assert.deepEqual(s.meldingen, []);
    assert.deepEqual(s.munt.laatsteRun, { tijd: new Date(NU).toISOString(), status: 'fout', reden: 'blokNummer: netwerkfout' });
  } finally {
    process.off('unhandledRejection', vang);
  }
  assert.deepEqual(losgelaten, []);
  keten.faal.blokNummer = false;
  const weer = await ronde(NU + MIN);
  assert.equal(weer.status, 'klaar', 'de volgende tik probeert het opnieuw');
  assert.deepEqual(s.scores, { UA: 15, UB: 15, UC: 5 });
});

test('RPC weg in elke keten-methode: de ronde wordt fout, nooit een rejection', async () => {
  const methoden = ['blokNummer', 'overboekingen', 'txAfzender', 'heeftOpenstaand', 'boek', 'eigenaar', 'houders', 'saldi', 'zetSaldi', 'ethSaldo'];
  const losgelaten = [];
  const vang = (e) => losgelaten.push(e);
  process.on('unhandledRejection', vang);
  try {
    for (const m of methoden) {
      const { keten, s, ronde } = await opzet();
      await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 2);
      keten.legeBlokken(BEVESTIGINGEN);
      s.munt.boekingen = [uitDelta('UC', 1)];
      s.scores.UC = 6;
      s.scores.UB += 1; // zonder boeking: gelijkzetten moet schrijven
      keten.faal[m] = true;
      const u = await ronde(NU + 11 * MIN); // na 10 minuten: ook de ETH-stand wordt gelezen
      assert.equal(u.status, 'fout', m);
      assert.equal(typeof u.reden, 'string', m);
      assert.equal(s.munt.laatsteRun.status, 'fout', m);
    }
    await new Promise((r) => setImmediate(r));
  } finally {
    process.off('unhandledRejection', vang);
  }
  assert.deepEqual(losgelaten, []);
});

test('de motor gooit nooit, ook niet als het spel gooit', async () => {
  const { keten, spel, opties } = await opzet();
  spel.instellingen = () => { throw new Error('kapot'); };
  const u = await draaiRonde({ keten, spel, nu: NU, opties });
  assert.equal(u.status, 'fout');
  assert.equal(u.reden, 'kapot');
});

// ── Review Focus 3: maandagreset ────────────────────────────────────────────────────────────────────

test('maandagreset: een overboeking van vóór de reset telt niet, en iedereen plus de Kroket God staat op 0', async () => {
  const { keten, s, ronde } = await opzet();
  // Casinoverlies in week 51: de Kroket God heeft daarna 3 KROK.
  s.scores.UA = 17;
  s.munt.boekingen = [uitDelta('UA', -3)];
  await ronde();
  assert.equal(await keten.saldo(BOT), 3);
  // UA boekt 5 over in MetaMask, maar de bot verwerkt dat pas na de reset.
  await keten.lidStuurt(EIGEN.UA, ledenAdres(1), 5);
  keten.legeBlokken(BEVESTIGINGEN);
  s.scores = { UA: 0, UB: 0, UC: 0 };
  s.week = '2026-W52';
  const u = await ronde(NU + MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.scores, { UA: 0, UB: 0, UC: 0 });
  assert.deepEqual(s.meldingen, [{
    userId: 'UA', geval: 'munt-teruggedraaid', gegevens: { reden: 'te-weinig', bedrag: 5, vandaag: 0, score: 0 },
  }]);
  assert.equal(await keten.saldo(EIGEN.UA), 0);
  assert.equal(await keten.saldo(ledenAdres(1)), 0);
  assert.equal(await keten.saldo(ledenAdres(2)), 0);
  assert.equal(await keten.saldo(BOT), 0, 'de Kroket God ook');
  assert.equal(s.munt.laatsteWeek, '2026-W52');
  // In de nieuwe week houdt de Kroket God weer wat hij wint: zakgeld 5 voor UB, daarna verliest UB 1 in het casino.
  s.scores.UB = 4;
  s.munt.boekingen = [uitDelta('UB', 5), uitDelta('UB', -1)];
  const daarna = await ronde(NU + 2 * MIN);
  assert.equal(daarna.status, 'klaar', daarna.reden);
  assert.equal(await keten.saldo(BOT), 1);
  assert.equal(await keten.saldo(ledenAdres(1)), 4);
});

// ── Test-ETH ────────────────────────────────────────────────────────────────────────────────────────

test('test-ETH: ETH-stand hoogstens elke 10 minuten, kraan voor de bot en een lid met te weinig', async () => {
  const { keten, s, ronde } = await opzet();
  keten.zetEth(BOT, 0.0001);
  keten.zetEth(EIGEN.UA, 0);
  // Kraan uit: de stand wordt wel gelezen (voor de kaart en het dashboard), maar er gaat geen aanvraag uit.
  let u = await ronde(NU + 11 * MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.faucet, []);
  assert.equal(s.munt.ethStand[BOT], 0.0001);
  assert.equal(s.munt.ethStand[EIGEN.UA], 0);
  assert.equal(s.munt.ethStandOp, NU + 11 * MIN);
  assert.deepEqual(u.stand, { botEth: 0.0001, gas: 0.0001 }, 'getallen voor de historie (R15)');

  s.inst.faucetAan = true;
  u = await ronde(NU + 12 * MIN);
  assert.deepEqual(s.faucet, [], 'binnen 10 minuten geen nieuwe stand, dus geen aanvraag');

  u = await ronde(NU + 22 * MIN);
  assert.deepEqual(s.faucet, [BOT, EIGEN.UA]);
  assert.equal(u.gebeurd.faucet, 2);
  assert.deepEqual(s.munt.gaslog.map((r) => [r.wie, r.adres, r.ts]), [['bot', BOT, NU + 22 * MIN], ['UA', EIGEN.UA, NU + 22 * MIN]]);
  assert.deepEqual(s.meldingen, [{ userId: 'UA', geval: 'munt-testeth', gegevens: {} }]);

  u = await ronde(NU + 33 * MIN);
  assert.deepEqual(s.faucet, [BOT, EIGEN.UA, BOT], 'de bot weer na 10 minuten, het lid pas morgen');
});

test('test-ETH: een kraan zonder sleutel (null) schrijft niets in het log', async () => {
  const { keten, spel, s, ronde } = await opzet({ inst: { faucetAan: true } });
  spel.faucet = async () => null;
  keten.zetEth(BOT, 0);
  const u = await ronde(NU + 11 * MIN);
  assert.equal(u.status, 'klaar', u.reden);
  assert.deepEqual(s.munt.gaslog || [], []);
  assert.equal(u.gebeurd.faucet, 0);
});

test('test-ETH: ook als boeken mislukt vraagt de bot test-ETH aan (anders blijft hij zonder steken)', async () => {
  const { keten, s, ronde } = await opzet({ inst: { faucetAan: true } });
  keten.zetEth(BOT, 0);
  s.munt.boekingen = [uitDelta('UA', -1)];
  s.scores.UA = 19;
  keten.faal.boek = true;
  const u = await ronde(NU + 11 * MIN);
  assert.equal(u.status, 'fout');
  assert.match(u.reden, /boek/);
  assert.ok(s.faucet.includes(BOT));
});

test('nieuw gekoppeld lid krijgt test-ETH onder de hogere grens', async () => {
  const { keten, s, ronde } = await opzet({ inst: { faucetAan: true } });
  keten.zetEth(BOT, 1);
  keten.zetEth(EIGEN.UA, 0.00003); // boven 0,00002 maar onder 0,00005
  s.munt.leden.UA.gekoppeldOp = NU;
  await ronde(NU + 11 * MIN);
  assert.deepEqual(s.faucet, [EIGEN.UA]);
});
