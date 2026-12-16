// De eenmalige eigenaarsscripts van Kroketpunt (KROK): munt-sleutel.js (zaadzin in de .env) en munt-uitrol.js
// (het contract op het testnetwerk). De zaadzin mag nergens anders verschijnen dan in de .env.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const dotenv = require('dotenv');
const { adresDeriveerder } = require('./muntketen.js');
const { voegZaadzinToe } = require('../scripts/munt-sleutel.js');
const { voegFaucetSleutelToe, voerUit, vraag } = require('../scripts/munt-faucetsleutel.js');
const { magUitrollen, staatNaUitrol, magOverstappen, staatNaOverstap, rolUit } = require('../scripts/munt-uitrol.js');

const TESTZIN = 'test test test test test test test test test test test junk';
const SLEUTEL = path.join(__dirname, '..', 'scripts', 'munt-sleutel.js');
const UITROL = path.join(__dirname, '..', 'scripts', 'munt-uitrol.js');

// Staat (een stuk van) de zin in de uitvoer van een script? Drie woorden van de zin op rij tellen als lek, ook met
// leestekens, hoofdletters of andere witruimte ertussen. Eén los woord niet: BIP39-woorden als "address" (de link naar
// de verkenner) en "test" (test-ETH) staan ook gewoon in de uitvoer.
function lektZin(uit, zin) {
  const woorden = zin.trim().toLowerCase().split(/\s+/);
  const tekst = ` ${String(uit).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ')} `;
  for (let i = 0; i + 3 <= woorden.length; i++) {
    if (tekst.includes(` ${woorden.slice(i, i + 3).join(' ')} `)) return true;
  }
  return false;
}

// De uitvoer van munt-sleutel.js voor een nieuwe .env in een tijdelijke map, met de zin die het script daar schreef.
function draaiSleutel() {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-'));
  const env = path.join(map, '.env');
  fs.writeFileSync(env, 'SLACK_BOT_TOKEN=nep\n', { mode: 0o600 });
  fs.chmodSync(env, 0o600);
  const uit = execFileSync(process.execPath, [SLEUTEL, env], { encoding: 'utf8' });
  const zin = dotenv.parse(fs.readFileSync(env, 'utf8')).MUNT_ZAADZIN;
  return { map, env, uit, zin };
}

test('voegZaadzinToe: precies één regel erbij, de rest blijft staan, dotenv leest hem terug', () => {
  for (const env of ['A=1\nB="x y"\n', 'A=1', '']) {
    const uit = voegZaadzinToe(env, TESTZIN);
    assert.ok(uit.startsWith(env), 'de oude inhoud blijft vooraan staan');
    const nieuw = uit.slice(env.length).split('\n').filter(Boolean);
    assert.equal(nieuw.length, 1, JSON.stringify(uit));
    assert.equal(dotenv.parse(uit).MUNT_ZAADZIN, TESTZIN);
    assert.ok(uit.endsWith('\n'));
  }
});

test('voegZaadzinToe weigert als de sleutel er al staat, of bij een ongeldige zin, zonder de zin te noemen', () => {
  for (const env of ['MUNT_ZAADZIN=iets\n', 'A=1\n  MUNT_ZAADZIN = "x"\n', 'export MUNT_ZAADZIN=x\n']) {
    assert.throws(() => voegZaadzinToe(env, TESTZIN), (e) => /staat al/.test(e.message) && !e.message.includes('junk'));
  }
  assert.throws(() => voegZaadzinToe('', 'dit is geen zaadzin'), (e) => /ongeldig/.test(e.message) && !e.message.includes('zaadzin dit'));
  assert.doesNotThrow(() => voegZaadzinToe('# MUNT_ZAADZIN staat hier niet echt\n', TESTZIN));
});

test('munt-sleutel.js: schrijft een nieuwe zin in de .env, toont alleen het botadres, houdt de rechten, weigert een tweede keer', () => {
  const { map, env, uit, zin } = draaiSleutel();
  assert.ok(zin && zin.split(' ').length === 12, 'een nieuwe zin van twaalf woorden');
  assert.notEqual(zin, TESTZIN);
  assert.ok(uit.includes(adresDeriveerder(zin).botAdres), 'het botadres staat in de uitvoer');
  assert.ok(!lektZin(uit, zin), 'een stuk van de zin staat in de uitvoer');
  assert.ok(!uit.includes(zin));
  assert.equal(fs.statSync(env).mode & 0o777, 0o600);
  assert.ok(fs.readFileSync(env, 'utf8').startsWith('SLACK_BOT_TOKEN=nep\n'));

  const voor = fs.readFileSync(env, 'utf8');
  const twee = spawnSync(process.execPath, [SLEUTEL, env], { encoding: 'utf8' });
  assert.notEqual(twee.status, 0);
  assert.match(twee.stderr, /staat al/);
  assert.equal(fs.readFileSync(env, 'utf8'), voor, 'de .env blijft onaangeroerd');
  assert.ok(!(twee.stdout + twee.stderr).includes(zin));
  fs.rmSync(map, { recursive: true, force: true });
});

// Final review, flake: de zin is willekeurig, en zo'n 1 op de 80 keer zat er een BIP39-woord in dat ook gewoon in de
// uitvoer staat ("address" in de link naar de verkenner, "test" in test-ETH). Eén gedeeld woord is geen lek, drie
// woorden van de zin op rij wel. De woorden hieronder zijn geen geldige zaadzin (de controlesom klopt niet).
test('lektZin: één los woord als "address" of "test" is geen lek, drie woorden van de zin op rij wel', () => {
  const { Mnemonic } = require('ethers');
  const woorden = TESTZIN.replace(/^test/, 'address');
  assert.equal(Mnemonic.isValidMnemonic(woorden), false);
  const { map, uit } = draaiSleutel();
  fs.rmSync(map, { recursive: true, force: true });
  assert.match(uit, /\/address\//, 'de uitvoer heeft de link naar de verkenner');
  assert.match(uit, /test-ETH/);
  assert.equal(lektZin(uit, woorden), false, 'losse woorden uit de uitvoer zijn geen lek');
  assert.equal(lektZin(`${uit}\n${woorden}\n`, woorden), true, 'de hele zin');
  assert.equal(lektZin(`${uit}Zin: Address, TEST; test.\n`, woorden), true, 'drie woorden op rij, met leestekens en hoofdletters');
  assert.equal(lektZin(`${uit}test junk\n`, woorden), false, 'twee woorden op rij');
  assert.equal(lektZin('...test test test...', TESTZIN), true);
});

test('munt-sleutel.js zonder .env: weigert en maakt niets aan', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-'));
  const r = spawnSync(process.execPath, [SLEUTEL, path.join(map, '.env')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(map, '.env')), false);
  fs.rmSync(map, { recursive: true, force: true });
});

test('magUitrollen: weigert zonder gas en bij een bestaand contract, behalve met opnieuw', () => {
  assert.equal(magUitrollen({ contract: null }, { gasWei: 10n ** 15n }), null);
  assert.match(magUitrollen({ contract: null }, { gasWei: 0n }), /test-ETH/);
  assert.match(magUitrollen({ contract: '0xC0' }, { gasWei: 10n ** 15n }), /--opnieuw/);
  assert.match(magUitrollen({ contract: '0xC0' }, { gasWei: 10n ** 15n }), /--nieuwe-versie/, 'een contract van versie 1: de weg naar versie 2 staat erbij');
  assert.doesNotMatch(magUitrollen({ contract: '0xC0', versie: 2 }, { gasWei: 10n ** 15n }), /--nieuwe-versie/);
  assert.equal(magUitrollen({ contract: '0xC0' }, { gasWei: 10n ** 15n, opnieuw: true }), null);
  assert.match(magUitrollen({ contract: '0xC0' }, { gasWei: 0n, opnieuw: true }), /test-ETH/);
});

test('staatNaUitrol: nieuw contract en eigenaar, koppelingen en nummers blijven, de oude sync vervalt', () => {
  const oud = { contract: '0xOUD', eigenaar: '0xOUDE', volgendNummer: 3, leden: { UA: { nummer: 0, eigen: '0xE' }, UB: { nummer: 1 } },
    laatsteSync: { tijd: 't', txs: ['0x1'], perLid: { UA: 5 }, gas: '0.1' }, laatsteRun: { tijd: 't', status: 'klaar', reden: null } };
  const nieuw = staatNaUitrol(oud, { contract: '0xNIEUW', eigenaar: '0xBOT' });
  assert.equal(nieuw.contract, '0xNIEUW');
  assert.equal(nieuw.eigenaar, '0xBOT');
  assert.deepEqual(nieuw.leden, oud.leden);
  assert.equal(nieuw.volgendNummer, 3);
  assert.equal(nieuw.laatsteSync, null);
  assert.equal(nieuw.laatsteRun, null);
  assert.deepEqual(staatNaUitrol(undefined, { contract: '0xC', eigenaar: '0xB' }).leden, {});
});

test('scripts: alleen uitvoeren als hoofdprogramma, en de zin gaat nooit naar de console', () => {
  for (const pad of [SLEUTEL, UITROL]) {
    const bron = fs.readFileSync(pad, 'utf8');
    assert.match(bron, /require\.main === module/, pad);
    for (const regel of bron.split('\n').filter((r) => /console\.(log|error|warn|info)/.test(r))) {
      assert.ok(!/\b(geheim|zin|zaadzin|phrase|mnemonic)\b(?!['"`])/.test(regel.replace(/(['"`]).*?\1/g, '')), `${path.basename(pad)}: ${regel.trim()}`);
    }
  }
});

test('munt-uitrol.js zonder zaadzin of zonder netwerk: stopt netjes, schrijft niets en noemt de zin niet', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntuitrol-'));
  const basis = { ...process.env, KROKET_STATE_DIR: map, MUNT_RPC: 'http://127.0.0.1:9' };
  delete basis.MUNT_ZAADZIN;
  const zonder = spawnSync(process.execPath, [UITROL], { encoding: 'utf8', env: basis, timeout: 60000 });
  assert.equal(zonder.status, 1);
  assert.match(zonder.stderr, /MUNT_ZAADZIN ontbreekt of is ongeldig/);

  const plat = spawnSync(process.execPath, [UITROL], { encoding: 'utf8', env: { ...basis, MUNT_ZAADZIN: TESTZIN }, timeout: 60000 });
  assert.equal(plat.status, 1);
  assert.match(plat.stderr, /Uitrol mislukt/);
  assert.match(plat.stdout, new RegExp(adresDeriveerder(TESTZIN).botAdres));
  assert.ok(!(plat.stdout + plat.stderr).includes('junk'), 'de zin staat niet in de uitvoer');
  assert.equal(fs.existsSync(path.join(map, 'munt.json')), false, 'niets geschreven');
  fs.rmSync(map, { recursive: true, force: true });
});

test('munt-sleutel.js: lukt het botadres niet, dan blijft de .env onaangeroerd (een tweede poging kan dan nog)', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntsleutel-kapot-'));
  fs.mkdirSync(path.join(map, 'scripts'));
  fs.mkdirSync(path.join(map, 'lib'));
  fs.copyFileSync(SLEUTEL, path.join(map, 'scripts', 'munt-sleutel.js'));
  fs.copyFileSync(path.join(__dirname, 'munt.js'), path.join(map, 'lib', 'munt.js'));
  fs.writeFileSync(path.join(map, 'lib', 'muntketen.js'), "throw new Error('kapot');\n");
  fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(map, 'node_modules'), 'dir');
  const env = path.join(map, '.env');
  fs.writeFileSync(env, 'A=1\n', { mode: 0o600 });
  const r = spawnSync(process.execPath, [path.join(map, 'scripts', 'munt-sleutel.js'), env], { encoding: 'utf8' });
  assert.notEqual(r.status, 0, 'het script meldt dat het mislukt is');
  assert.equal(fs.readFileSync(env, 'utf8'), 'A=1\n', 'er is niets in de .env geschreven');
  assert.match(r.stderr, /niets geschreven/);
});

// munt-uitrol.js --nieuwe-versie: de overstap naar versie 2 op de nagebootste keten (lib/munt/evmproef.js en
// lib/munt/evmketen.js). Elk contract een eigen EVM, met de botwallet van de testzin als eigenaar.
const { getAddress, getCreateAddress } = require('ethers');
const { laadArtefact } = require('./muntketen.js');
const { maakEvm } = require('./munt/evmproef.js');
const { maakEvmKeten } = require('./munt/evmketen.js');

const BOT = adresDeriveerder(TESTZIN).botAdres;
const UITROLBLOK = 777;
const NU = Date.parse('2026-12-16T10:00:00Z');
const EEN_ANDER = '0x' + '99'.repeat(20);
const STOP_ZIN = 'Zet KROK eerst uit op het dashboard; daarna kan de overstap.';
const NIEUW_ADRES = getCreateAddress({ from: BOT, nonce: 1 });
const adresNr = (i) => getAddress('0x' + (0xa000 + i).toString(16).padStart(40, '0'));

// munt.json van een lid met een gekoppelde wallet, één zonder, en alles wat bij de overstap moet blijven staan.
function v1Staat(contract) {
  return {
    contract, eigenaar: BOT, volgendNummer: 2,
    leden: { UA: { nummer: 0, eigen: adresNr(900), kroketVoorContract: contract, gekoppeldOp: '2026-12-15T09:00:00.000Z' }, UB: { nummer: 1, eigen: null } },
    laatsteSync: { tijd: '2026-12-16T04:10:00.000Z', txs: ['0x' + 'ab'.repeat(32)], perLid: { UA: 5, UB: 2 }, gas: '0.0001' },
    laatsteRun: { tijd: '2026-12-16T04:10:00.000Z', status: 'klaar', reden: null },
    gaslog: [{ ts: 1, wie: 'bot', adres: BOT }], ethStand: { [BOT]: 0.0003 }, ethStandOp: 5,
    overboekingen: [{ tijd: 't', van: 'UA', naar: 'UB', bedrag: 1, telt: true, reden: null, txHash: '0x1' }],
    meldingen: { '2026-12-15': { UA: 1 } }, laatsteWeek: '2026-W51',
    boekingen: [{ van: 'UA', naar: 'god', bedrag: 2 }], verwerkt: ['0x1:0'], laatsteBlok: 12,
  };
}

// Alles wat rolUit van buiten krijgt, bovenop de nagebootste keten. Telt wat er gebeurt. Elke EVM slaat zijn contract
// op hetzelfde adres (de botwallet met nonce 0); het nieuwe contract krijgt daarom het adres dat de tweede uitrol van
// de botwallet op een echte keten zou krijgen (nonce 1), zodat contract en vorigContract te onderscheiden zijn.
async function overstapProef({ staat = v1Staat, muntAan = false, oudEigenaar = BOT, houders = 0, faalNieuw = null } = {}) {
  const artefact = laadArtefact();
  const evmOud = await maakEvm(artefact, { god: oudEigenaar });
  const oudAdres = getAddress(evmOud.contractAdres);
  const adressen = Array.from({ length: houders }, (_, i) => adresNr(i));
  if (houders) assert.equal((await evmOud.roep('zetSaldi', [adressen, adressen.map((_, i) => i + 1)], oudEigenaar)).fout, null);
  const oud = maakEvmKeten(evmOud, { botAdres: BOT, startBlok: 500 });
  const portiesOud = [];
  const zetOud = oud.zetSaldi;
  oud.zetSaldi = async (wie, saldo) => { portiesOud.push(wie.length); return zetOud(wie, saldo); };

  const tel = { gas: 0, sla: 0, schrijf: 0, boekNieuw: [] };
  const nieuw = {};
  let opSchijf = staat ? staat(oudAdres) : null;
  const voor = JSON.stringify(opSchijf);
  const regels = [];
  const d = {
    botAdres: BOT,
    gasWei: async () => { tel.gas += 1; return 10n ** 15n; },
    ketenVoor: (adres) => { assert.equal(adres, oudAdres, 'alleen het oude contract uit munt.json'); return oud; },
    sla: async () => {
      tel.sla += 1;
      nieuw.evm = await maakEvm(artefact, { god: BOT });
      nieuw.keten = maakEvmKeten(nieuw.evm, { botAdres: BOT, startBlok: UITROLBLOK });
      const boek = nieuw.keten.boek;
      nieuw.keten.boek = async (...args) => { tel.boekNieuw.push(args); return boek(...args); };
      if (faalNieuw) nieuw.keten.faal[faalNieuw] = true;
      return { adres: NIEUW_ADRES, blok: UITROLBLOK, keten: nieuw.keten };
    },
    lees: () => (opSchijf == null ? null : JSON.parse(JSON.stringify(opSchijf))),
    muntAan: () => muntAan,
    schrijf: (s) => { tel.schrijf += 1; opSchijf = s; },
    log: (t) => regels.push(String(t)),
    fout: (t) => regels.push(String(t)),
    nu: () => NU,
  };
  return { d, evmOud, oudAdres, adressen, oud, nieuw, tel, regels, portiesOud, voor, opSchijf: () => opSchijf };
}

const totaal = async (evm) => evm.lees('totalSupply');

test('staatNaOverstap: versie 2, nieuw en vorig contract, blok van de uitrol, lege rijen; leden en de rest blijven staan', () => {
  const oud = v1Staat('0xOUD');
  const s = staatNaOverstap(oud, { contract: '0xNIEUW', eigenaar: BOT, vorigContract: '0xOUD', blok: UITROLBLOK, nu: NU });
  assert.equal(s.versie, 2);
  assert.equal(s.contract, '0xNIEUW');
  assert.equal(s.vorigContract, '0xOUD');
  assert.equal(s.eigenaar, BOT);
  assert.equal(s.overstapOp, '2026-12-16T10:00:00.000Z');
  assert.equal(s.laatsteBlok, UITROLBLOK);
  assert.deepEqual(s.boekingen, []);
  assert.deepEqual(s.verwerkt, []);
  assert.equal(s.laatsteSync, null);
  assert.deepEqual(s.leden, oud.leden, 'koppelingen, kroketVoorContract en gekoppeldOp blijven');
  assert.equal(s.volgendNummer, 2);
  for (const k of ['gaslog', 'ethStand', 'overboekingen', 'meldingen', 'laatsteWeek']) assert.deepEqual(s[k], oud[k], k);
  assert.equal(oud.versie, undefined, 'de oude staat zelf blijft onaangeroerd');
});

test('magOverstappen: weigert met KROK aan, zonder contract en op versie 2; mag op versie 1 met KROK uit', () => {
  assert.equal(magOverstappen({ contract: '0xC0' }, { muntAan: true }), STOP_ZIN);
  assert.match(magOverstappen({ contract: null }, { muntAan: false }), /nog geen contract/);
  assert.match(magOverstappen(null, { muntAan: false }), /nog geen contract/);
  assert.match(magOverstappen({ contract: '0xC0', versie: 2 }, { muntAan: false }), /al op versie 2/);
  assert.equal(magOverstappen({ contract: '0xC0' }, { muntAan: false }), null);
});

test('rolUit zonder vlag bij een contract van versie 1: weigert, slaat niets en verandert niets', async () => {
  const p = await overstapProef({ houders: 3 });
  assert.equal(await rolUit([], p.d), 1);
  assert.equal(p.tel.sla, 0, 'geen nieuw contract');
  assert.equal(p.tel.schrijf, 0, 'munt.json niet geschreven');
  assert.equal(JSON.stringify(p.opSchijf()), p.voor);
  assert.equal(await totaal(p.evmOud), 6n, 'het oude contract houdt zijn saldi');
  assert.match(p.regels.join('\n'), /--nieuwe-versie/);
});

test('rolUit --nieuwe-versie: versie 2 met boek, het oude contract op 0 in porties van 50, munt.json in één keer', async () => {
  const p = await overstapProef({ houders: 55 });
  assert.equal(await rolUit(['--nieuwe-versie'], p.d), 0, p.regels.join('\n'));
  assert.equal(p.tel.sla, 1);
  assert.equal(p.tel.schrijf, 1, 'munt.json precies één keer geschreven');

  // Het oude contract: alle houders op 0, totalSupply 0, in porties van hoogstens 50.
  assert.equal(await totaal(p.evmOud), 0n);
  for (const a of p.adressen) assert.equal(await p.evmOud.lees('balanceOf', [a]), 0n, a);
  assert.deepEqual(p.portiesOud, [50, 5]);

  // Het nieuwe contract: de botwallet is eigenaar, de zelftest liet 0 achter en deed één boek van 0 regels.
  const evm = p.nieuw.evm;
  assert.equal(getAddress(await evm.lees('eigenaar')), BOT);
  assert.equal(await evm.lees('balanceOf', [BOT]), 0n);
  assert.deepEqual(p.tel.boekNieuw, [[[], [], []]]);
  const zelftest = p.nieuw.keten.alleOverboekingen().map((o) => [o.van, o.naar, o.bedrag]);
  assert.deepEqual(zelftest, [[evm.NUL, BOT, 1], [BOT, evm.NUL, 1]]);
  const r = await evm.roep('boek', [[adresNr(1)], [adresNr(2)], [3]], BOT);
  assert.equal(r.fout, null, 'het nieuwe contract kent boek');
  assert.equal(await evm.lees('balanceOf', [adresNr(2)]), 3n);

  // munt.json: alles van de overstap, en leden en koppelingen gelijk.
  const s = p.opSchijf();
  const oud = JSON.parse(p.voor);
  assert.equal(s.versie, 2);
  assert.equal(s.contract, NIEUW_ADRES);
  assert.equal(s.vorigContract, p.oudAdres);
  assert.notEqual(s.contract, s.vorigContract);
  assert.equal(s.eigenaar, BOT);
  assert.equal(s.overstapOp, new Date(NU).toISOString());
  assert.equal(s.laatsteBlok, UITROLBLOK);
  assert.deepEqual(s.boekingen, []);
  assert.deepEqual(s.verwerkt, []);
  assert.equal(s.laatsteSync, null);
  assert.deepEqual(s.leden, oud.leden);
  assert.equal(s.volgendNummer, oud.volgendNummer);
  for (const k of ['gaslog', 'ethStand', 'overboekingen', 'meldingen', 'laatsteWeek']) assert.deepEqual(s[k], oud[k], k);

  const uit = p.regels.join('\n');
  assert.ok(uit.includes(s.contract), 'het nieuwe contractadres staat in de uitvoer');
  assert.ok(!uit.includes('junk'), 'de zin staat niet in de uitvoer');
});

test('na de overstap: de eerste ronde van de munt-motor zet alles op versie 2 gelijk aan de ranglijst', async () => {
  const { draaiRonde } = require('./muntmotor.js');
  const verbondskas = require('./verbondskas.js');
  const p = await overstapProef({ houders: 3 });
  assert.equal(await rolUit(['--nieuwe-versie'], p.d), 0, p.regels.join('\n'));
  const kloon = (x) => JSON.parse(JSON.stringify(x));
  const s = { munt: kloon(p.opSchijf()), kas: kloon(verbondskas.LEGE_STAAT) };
  const scores = { UA: 5, UB: 2 };
  const spel = {
    muntStaat: () => s.munt, kasStaat: () => s.kas,
    werkMuntBij: (fn) => { s.munt = kloon(fn(s.munt)); }, werkKasBij: (fn) => { s.kas = kloon(fn(s.kas)); },
    scores: () => ({ ...scores }), groepen: () => [], alliantiesActief: () => true, verbannen: () => false,
    dag: () => '2026-12-16', week: () => s.munt.laatsteWeek, meld: () => {},
    verplaatsKaal: () => assert.fail('geen overboekingen'), haalAfKaal: () => assert.fail('geen overboekingen'),
    instellingen: () => ({ aan: true, overboekenAan: true, faucetAan: false }),
  };
  const ledenAdres = adresDeriveerder(TESTZIN);
  const u = await draaiRonde({ keten: p.nieuw.keten, spel, nu: NU + 60_000, opties: { ledenAdres } });
  assert.equal(u.status, 'klaar', u.reden);
  assert.equal(await p.nieuw.keten.saldo(s.munt.leden.UA.eigen), 5, 'UA op de gekoppelde wallet');
  assert.equal(await p.nieuw.keten.saldo(ledenAdres(s.munt.leden.UB.nummer)), 2, 'UB op de botwallet');
  assert.equal(await totaal(p.nieuw.evm), 7n);
  assert.ok(s.munt.laatsteSync, 'de eerste ronde zette alles gelijk');
  assert.ok(s.munt.laatsteBlok >= UITROLBLOK, 'de motor leest verder vanaf het blok van de uitrol');
  assert.deepEqual(s.munt.overboekingen, JSON.parse(p.voor).overboekingen, 'de zelftest telt niet als overboeking');
  assert.equal(await totaal(p.evmOud), 0n, 'het oude contract blijft op 0');
});

test('rolUit --nieuwe-versie met KROK aan: weigert vóór elke netwerkstap, met de vaste zin', async () => {
  const p = await overstapProef({ houders: 2, muntAan: true });
  assert.equal(await rolUit(['--nieuwe-versie'], p.d), 1);
  assert.ok(p.regels.includes(STOP_ZIN), p.regels.join('\n'));
  assert.equal(p.tel.gas, 0, 'niets van de keten gelezen');
  assert.equal(p.tel.sla, 0);
  assert.equal(p.tel.schrijf, 0);
  assert.equal(await totaal(p.evmOud), 3n);
});

test('rolUit --nieuwe-versie weigert op versie 2, zonder contract, bij een oud contract van een ander en met twee vlaggen', async () => {
  const gevallen = [
    { opties: { staat: (c) => ({ ...v1Staat(c), versie: 2 }) }, argv: ['--nieuwe-versie'], tekst: /al op versie 2/ },
    { opties: { staat: null }, argv: ['--nieuwe-versie'], tekst: /nog geen contract/ },
    { opties: { oudEigenaar: EEN_ANDER, houders: 2 }, argv: ['--nieuwe-versie'], tekst: /hoort niet bij deze botwallet/ },
    { opties: {}, argv: ['--nieuwe-versie', '--opnieuw'], tekst: /niet allebei/ },
  ];
  for (const { opties, argv, tekst } of gevallen) {
    const p = await overstapProef(opties);
    assert.equal(await rolUit(argv, p.d), 1, String(tekst));
    assert.match(p.regels.join('\n'), tekst);
    assert.equal(p.tel.sla, 0, `geen nieuw contract: ${tekst}`);
    assert.equal(p.tel.schrijf, 0, `munt.json niet geschreven: ${tekst}`);
    assert.equal(JSON.stringify(p.opSchijf()), p.voor);
  }
});

test('rolUit --nieuwe-versie: mislukt de zelftest of het op 0 zetten, dan blijft munt.json zoals hij was, met één zin', async () => {
  for (const geval of [{ faalNieuw: 'boek', stap: /zelftest/ }, { faalOud: true, stap: /oude contract/ }]) {
    const p = await overstapProef({ houders: 3, faalNieuw: geval.faalNieuw || null });
    if (geval.faalOud) p.oud.faal.zetSaldi = true;
    assert.equal(await rolUit(['--nieuwe-versie'], p.d), 1);
    assert.equal(p.tel.schrijf, 0);
    assert.equal(JSON.stringify(p.opSchijf()), p.voor);
    const laatste = p.regels.at(-1);
    assert.match(laatste, /^Overstap mislukt/);
    assert.match(laatste, geval.stap);
    assert.match(laatste, /munt\.json is niet veranderd/);
    assert.equal(laatste.split(/[.;]\s+(?=[A-Z])/).length, 1, `één zin: ${laatste}`);
    assert.ok(!p.regels.join('\n').includes('junk'));
  }
});

test('munt-uitrol.js --nieuwe-versie als proces: KROK aan of geen netwerk, dan blijft munt.json byte voor byte gelijk', () => {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntoverstap-'));
  const muntJson = JSON.stringify(v1Staat(getAddress('0x' + 'c0'.repeat(20))), null, 2);
  fs.writeFileSync(path.join(map, 'munt.json'), muntJson);
  const env = { ...process.env, KROKET_STATE_DIR: map, MUNT_RPC: 'http://127.0.0.1:9', MUNT_ZAADZIN: TESTZIN };

  fs.writeFileSync(path.join(map, 'instellingen.json'), JSON.stringify({ muntAan: true }));
  const aan = spawnSync(process.execPath, [UITROL, '--nieuwe-versie'], { encoding: 'utf8', env, timeout: 60000 });
  assert.equal(aan.status, 1);
  assert.ok(aan.stderr.includes(STOP_ZIN), aan.stderr);
  assert.ok(!(aan.stdout + aan.stderr).includes('junk'));
  assert.equal(fs.readFileSync(path.join(map, 'munt.json'), 'utf8'), muntJson);

  fs.writeFileSync(path.join(map, 'instellingen.json'), JSON.stringify({ muntAan: false }));
  const plat = spawnSync(process.execPath, [UITROL, '--nieuwe-versie'], { encoding: 'utf8', env, timeout: 60000 });
  assert.equal(plat.status, 1);
  assert.match(plat.stderr, /^Overstap mislukt.*munt\.json is niet veranderd/m);
  assert.ok(!(plat.stdout + plat.stderr).includes('junk'));
  assert.equal(fs.readFileSync(path.join(map, 'munt.json'), 'utf8'), muntJson);
  fs.rmSync(map, { recursive: true, force: true });
});

// munt-faucetsleutel.js: de CDP-sleutel in de .env, alleen na een gelukte proefaanvraag. Eigen sleutelpaar, nep-fetch.
const crypto = require('node:crypto');
const FAUCET = path.join(__dirname, '..', 'scripts', 'munt-faucetsleutel.js');

function testGeheim() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return Buffer.concat([privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32), publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)]).toString('base64');
}
function tijdelijkeEnv(inhoud) {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntfaucet-'));
  const env = path.join(map, '.env');
  fs.writeFileSync(env, inhoud, { mode: 0o600 });
  fs.chmodSync(env, 0o600);
  return { map, env };
}
const nepFetch = (status, opnames = []) => async (url, opties) => { opnames.push({ url, opties }); return { status, ok: status < 300, json: async () => ({ transactionHash: '0xabc' }) }; };
function opvanger() {
  const regels = [];
  return { regels, log: (t) => regels.push(String(t)), fout: (t) => regels.push(String(t)) };
}

test('voegFaucetSleutelToe: twee regels erbij, dotenv leest ze terug, weigert als er al een staat zonder het geheim te noemen', () => {
  const geheim = testGeheim();
  for (const env of ['A=1\n', 'A=1', '']) {
    const uit = voegFaucetSleutelToe(env, 'id-1', geheim);
    assert.ok(uit.startsWith(env));
    assert.equal(uit.slice(env.length).split('\n').filter(Boolean).length, 2);
    const p = dotenv.parse(uit);
    assert.equal(p.CDP_API_KEY_ID, 'id-1');
    assert.equal(p.CDP_API_KEY_SECRET, geheim);
  }
  for (const env of ['CDP_API_KEY_ID=x\n', 'export CDP_API_KEY_SECRET=y\n', 'A=1\n  CDP_API_KEY_ID = "z"\n']) {
    assert.throws(() => voegFaucetSleutelToe(env, 'id-1', geheim), (e) => /staat al/.test(e.message) && !e.message.includes(geheim));
  }
  assert.throws(() => voegFaucetSleutelToe('', '', geheim), (e) => !e.message.includes(geheim));
  assert.throws(() => voegFaucetSleutelToe('', 'id', ''));
  assert.doesNotThrow(() => voegFaucetSleutelToe('# CDP_API_KEY_ID staat hier niet echt\n', 'id', geheim));
});

test('voerUit: bij succes twee regels erbij, rechten blijven, één aanvraag voor het botadres, geheim in geen enkele uitvoer', async () => {
  const geheim = testGeheim();
  const { map, env } = tijdelijkeEnv(`SLACK_BOT_TOKEN=nep\nMUNT_ZAADZIN="${TESTZIN}"\n`);
  const vangst = opvanger();
  const opnames = [];
  const code = await voerUit({ pad: env, sleutelId: 'id-1', geheim, fetch: nepFetch(200, opnames), log: vangst.log, fout: vangst.fout });
  assert.equal(code, 0);
  assert.equal(opnames.length, 1);
  assert.equal(JSON.parse(opnames[0].opties.body).address, adresDeriveerder(TESTZIN).botAdres);
  const p = dotenv.parse(fs.readFileSync(env, 'utf8'));
  assert.equal(p.CDP_API_KEY_ID, 'id-1');
  assert.equal(p.CDP_API_KEY_SECRET, geheim);
  assert.equal(p.MUNT_ZAADZIN, TESTZIN);
  assert.equal(fs.statSync(env).mode & 0o777, 0o600);
  const alles = vangst.regels.join('\n');
  assert.ok(!alles.includes(geheim) && !alles.includes(TESTZIN));
  fs.rmSync(map, { recursive: true, force: true });
});

test('voerUit: een mislukte proef (limiet, sleutel, ongeldig, fout) schrijft niets en toont het geheim niet', async () => {
  const geheim = testGeheim();
  for (const status of [429, 401, 400, 500]) {
    const begin = `MUNT_ZAADZIN="${TESTZIN}"\n`;
    const { map, env } = tijdelijkeEnv(begin);
    const vangst = opvanger();
    const code = await voerUit({ pad: env, sleutelId: 'id-1', geheim, fetch: nepFetch(status), log: vangst.log, fout: vangst.fout });
    assert.equal(code, 1, String(status));
    assert.equal(fs.readFileSync(env, 'utf8'), begin);
    assert.match(vangst.regels.join('\n'), /niets geschreven/);
    assert.ok(!vangst.regels.join('\n').includes(geheim));
    if (status === 429) assert.match(vangst.regels.join('\n'), /later opnieuw/);
    fs.rmSync(map, { recursive: true, force: true });
  }
  const { map, env } = tijdelijkeEnv(`MUNT_ZAADZIN="${TESTZIN}"\n`);
  const code = await voerUit({ pad: env, sleutelId: 'id-1', geheim, fetch: async () => { throw new Error(`kapot ${geheim}`); }, log: () => {}, fout: () => {} });
  assert.equal(code, 1);
  assert.ok(!fs.readFileSync(env, 'utf8').includes('CDP_API_KEY'));
  fs.rmSync(map, { recursive: true, force: true });
});

test('voerUit: bestaande sleutel, ontbrekende zaadzin of ontbrekende .env geven 1 zonder aanvraag en zonder schrijven', async () => {
  const geheim = testGeheim();
  const gevallen = [`MUNT_ZAADZIN="${TESTZIN}"\nCDP_API_KEY_ID=oud\n`, 'SLACK_BOT_TOKEN=nep\n'];
  for (const begin of gevallen) {
    const { map, env } = tijdelijkeEnv(begin);
    const opnames = [];
    const vangst = opvanger();
    assert.equal(await voerUit({ pad: env, sleutelId: 'id-1', geheim, fetch: nepFetch(200, opnames), log: vangst.log, fout: vangst.fout }), 1);
    assert.equal(opnames.length, 0);
    assert.equal(fs.readFileSync(env, 'utf8'), begin);
    assert.ok(!vangst.regels.join('\n').includes(geheim));
    fs.rmSync(map, { recursive: true, force: true });
  }
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntfaucet-'));
  assert.equal(await voerUit({ pad: path.join(map, '.env'), sleutelId: 'id', geheim, fetch: nepFetch(200), log: () => {}, fout: () => {} }), 1);
  assert.equal(fs.existsSync(path.join(map, '.env')), false);
  fs.rmSync(map, { recursive: true, force: true });
});

test('munt-faucetsleutel.js als proces zonder terminal: leest twee regels, een niet-bestaande .env geeft een fout zonder het geheim', () => {
  const geheim = testGeheim();
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'muntfaucet-'));
  const r = spawnSync(process.execPath, [FAUCET, path.join(map, '.env')], { input: `id-1\n${geheim}\n`, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.ok(!(r.stdout + r.stderr).includes(geheim));
  assert.match(r.stderr, /Geen \.env/);
  fs.rmSync(map, { recursive: true, force: true });
});

test('vraag op een nep-terminal: de vraagteksten blijven staan (niet gewist), het geheim wordt niet getoond', async () => {
  const readline = require('node:readline');
  const { PassThrough } = require('node:stream');
  const invoer = new PassThrough();
  invoer.isTTY = true;
  invoer.setRawMode = () => {};
  const uitvoer = new PassThrough();
  uitvoer.isTTY = true;
  let tekst = '';
  uitvoer.on('data', (d) => { tekst += d.toString(); });
  const rl = readline.createInterface({ input: invoer, output: uitvoer, terminal: true });
  const geheim = 'GEHEIMWACHTWOORD123';
  const p1 = vraag(rl, 'Sleutel-id: ', false);
  invoer.write('id-zichtbaar\n');
  assert.equal(await p1, 'id-zichtbaar');
  const p2 = vraag(rl, 'Geheim (wordt niet getoond): ', true);
  invoer.write(`${geheim}\n`);
  assert.equal(await p2, geheim);
  rl.close();
  assert.ok(tekst.includes('Sleutel-id: '), 'eerste vraag staat in de uitvoer');
  assert.ok(tekst.includes('Geheim (wordt niet getoond): '), 'tweede vraag staat in de uitvoer');
  for (const v of ['Sleutel-id: ', 'Geheim (wordt niet getoond): ']) {
    assert.ok(tekst.includes(`\x1b[0J${v}`), `de vraag komt na het wissen van de regel, niet ervoor: ${v}`);
  }
  assert.ok(!tekst.includes(geheim), 'het geheim staat niet in de uitvoer');
  assert.ok(tekst.includes('id-zichtbaar'), 'het sleutel-id wordt wel getoond');
});
