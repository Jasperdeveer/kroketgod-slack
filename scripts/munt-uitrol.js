#!/usr/bin/env node
// Kroketpunt (KROK), eigenaarsstap 3: zet het contract Kroketpunt op het testnetwerk (Base Sepolia) met de botwallet
// als eigenaar, doet een korte zelftest (1 kroketpunt op de botwallet en weer terug naar 0, en één boek van 0 regels)
// en schrijft het contractadres en de eigenaar in munt.json. Koppelingen en nummers van leden blijven staan.
//
//   docker exec kroketgod node scripts/munt-uitrol.js
//   docker exec kroketgod node scripts/munt-uitrol.js --opnieuw         (nieuw contract, bijv. na een nieuwe zaadzin)
//   docker exec kroketgod node scripts/munt-uitrol.js --nieuwe-versie   (de overstap van versie 1 naar versie 2)
//
// De overstap (Kroketpunt 2): weigert zolang KROK aan staat, want de bot draait ernaast en mag tijdens de overstap
// niets op het oude contract doen. Slaat versie 2 (met `boek`), doet de zelftest, zet op het oude contract alle houders
// op 0 (porties van 50) en schrijft pas daarna munt.json, in één keer: versie 2, het nieuwe contract, vorigContract,
// overstapOp, laatsteBlok (het blok van de uitrol) en lege rijen boekingen en verwerkt. Leden en koppelingen blijven.
// Mislukt iets daarvoor, dan blijft munt.json zoals hij was en zegt het script in één zin wat er misging.
//
// Leest MUNT_ZAADZIN (en eventueel MUNT_RPC) uit de .env; de zin verschijnt nergens. Weigert zonder test-ETH op de
// botwallet, en als munt.json al een contract heeft (behalve met --opnieuw of --nieuwe-versie). De munt blijft uit tot
// de eigenaar hem op het dashboard aanzet.
'use strict';

const MUNT_BESTAND = 'munt.json';
const GEEN_TEST_ETH = 'De botwallet heeft nog geen test-ETH. Laat eerst bij een kraan (faucet) test-ETH naar het adres van de botwallet sturen.';
const KROK_AAN = 'Zet KROK eerst uit op het dashboard; daarna kan de overstap.';

const zelfde = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();

// Waarom er (nog) niet uitgerold mag worden, of null als het mag.
function magUitrollen(staat, { gasWei, opnieuw = false } = {}) {
  if (!gasWei || BigInt(gasWei) <= 0n) return GEEN_TEST_ETH;
  if (staat && staat.contract && !opnieuw) {
    const naarTwee = staat.versie === 2 ? '' : ' Voor de overstap naar versie 2 (overboeken): start met --nieuwe-versie.';
    return `munt.json heeft al een contract (${staat.contract}).${naarTwee} Wilt u echt een nieuw contract, start dan met --opnieuw.`;
  }
  return null;
}

// Waarom de overstap naar versie 2 (nog) niet mag, of null als het mag. Zonder netwerk: dit komt vóór elke aanroep naar
// de keten.
function magOverstappen(staat, { muntAan = false } = {}) {
  if (muntAan) return KROK_AAN;
  if (!staat || !staat.contract) return 'munt.json heeft nog geen contract, dus er is niets om over te stappen. Sla de munt eerst met scripts/munt-uitrol.js zonder vlag.';
  if (staat.versie === 2) return `munt.json staat al op versie 2 (contract ${staat.contract}); er is niets om over te stappen.`;
  return null;
}

// De staat na een (nieuwe) uitrol: nieuw contract en eigenaar; leden, koppelingen en nummers blijven; de vorige sync
// hoort bij het oude contract en vervalt.
function staatNaUitrol(huidig, { contract, eigenaar }) {
  const { LEGE_STAAT } = require('../lib/munt.js');
  const basis = { ...LEGE_STAAT, ...(huidig || {}) };
  return { ...basis, leden: { ...(basis.leden || {}) }, contract, eigenaar, laatsteSync: null, laatsteRun: null };
}

// De staat na de overstap naar versie 2. Leden (met eigen, kroketVoorContract en gekoppeldOp) blijven: wie KROK al in
// MetaMask had, ziet zo veertien dagen "voeg KROK opnieuw toe" (munt.nieuweKrokVoorLid). De motor leest overboekingen
// vanaf het blok van de uitrol; boekingen en verwerkte sleutels horen bij het oude contract. De eerste ronde zet alles
// op versie 2 gelijk. gaslog, ethStand, overboekingen, meldingen en laatsteWeek blijven staan.
function staatNaOverstap(huidig, { contract, eigenaar, vorigContract, blok, nu }) {
  const { LEGE_STAAT } = require('../lib/munt.js');
  const basis = { ...LEGE_STAAT, ...(huidig || {}) };
  return {
    ...basis,
    leden: { ...(basis.leden || {}) },
    versie: 2,
    contract,
    eigenaar,
    vorigContract,
    overstapOp: new Date(nu).toISOString(),
    laatsteBlok: blok,
    boekingen: [],
    verwerkt: [],
    laatsteSync: null,
    laatsteRun: null,
  };
}

// 1 kroketpunt op de botwallet en weer terug naar 0, dan één boek van 0 regels: het contract kent boek en de bot mag
// het aanroepen. Gooit bij elke afwijking.
async function zelftest(keten, botAdres) {
  for (const saldo of [1, 0]) {
    await keten.zetSaldi([botAdres], [saldo]);
    const nu = (await keten.saldi([botAdres]))[botAdres];
    if (nu !== saldo) throw new Error(`de zelftest gaf saldo ${nu}, verwacht ${saldo}`);
  }
  await keten.boek([], [], []);
}

// Zet elke houder van een contract op 0, in porties van 50, en controleert daarna dat er niets meer staat. Op het
// contract van versie 1 gebruikt dit alleen eigenaar, alleHouders, balanceOf en zetSaldi; die zijn in versie 2 gelijk.
async function zetAllesOpNul(keten) {
  const { porties } = require('../lib/munt.js');
  const houders = await keten.houders();
  const saldi = await keten.saldi(houders);
  const teZetten = houders.filter((a) => saldi[a] > 0);
  for (const portie of porties(teZetten)) await keten.zetSaldi(portie, portie.map(() => 0));
  const na = await keten.saldi(houders);
  const over = houders.filter((a) => na[a] > 0).length;
  if (over) throw new Error(`er ${over === 1 ? 'staat nog 1 adres' : `staan nog ${over} adressen`} niet op 0`);
  return teZetten.length;
}

const reden = (e) => require('../lib/muntsync.js').schoon(e && (e.shortMessage || e.message || e.code));

async function rolNieuwUit(d, opnieuw) {
  const { formatEther } = require('ethers');
  const { NETWERK } = require('../lib/munt.js');
  try {
    const gasWei = await d.gasWei();
    d.log(`Test-ETH op de botwallet: ${formatEther(gasWei)} ETH`);
    const weigering = magUitrollen(d.lees(), { gasWei, opnieuw });
    if (weigering) { d.fout(weigering); return 1; }

    d.log(`Het contract gaat op ${NETWERK.naam} (dat kan een minuut duren)…`);
    const nieuw = await d.sla();
    d.log(`Contract: ${nieuw.adres}`);
    const eigenaar = await nieuw.keten.eigenaar();
    if (!zelfde(eigenaar, d.botAdres)) throw new Error('het contract heeft niet de botwallet als eigenaar');

    d.log('Zelftest: 1 kroketpunt op de botwallet en weer terug naar 0, en een boeking zonder regels…');
    await zelftest(nieuw.keten, d.botAdres);

    d.schrijf(staatNaUitrol(d.lees(), { contract: nieuw.adres, eigenaar }));
    d.log('Gelukt. munt.json heeft het nieuwe contract.');
    d.log(`Bekijk de munt: ${NETWERK.verkenner}/token/${nieuw.adres}`);
    d.log('Laatste stap: zet op het dashboard Kroketpunt (KROK) aan en druk eenmaal op "Nu synchroniseren".');
    return 0;
  } catch (e) {
    d.fout(`Uitrol mislukt: ${reden(e)}`);
    return 1;
  }
}

async function stapOver(d) {
  const { formatEther } = require('ethers');
  const { NETWERK } = require('../lib/munt.js');
  let stap = 'het lezen van munt.json';
  try {
    const staat = d.lees();
    const weigering = magOverstappen(staat, { muntAan: !!d.muntAan() });
    if (weigering) { d.fout(weigering); return 1; }
    const vorigContract = staat.contract;
    d.log(`Overstap naar versie 2. Het oude contract: ${vorigContract}`);

    stap = 'het lezen van de botwallet';
    const gasWei = await d.gasWei();
    d.log(`Test-ETH op de botwallet: ${formatEther(gasWei)} ETH`);
    if (!(BigInt(gasWei) > 0n)) { d.fout(GEEN_TEST_ETH); return 1; }

    // Eerst kijken of de bot het oude contract op 0 kan zetten, voordat er test-ETH naar een nieuw contract gaat.
    stap = 'het lezen van het oude contract';
    const oud = d.ketenVoor(vorigContract);
    if (!zelfde(await oud.eigenaar(), d.botAdres)) {
      d.fout('Het oude contract hoort niet bij deze botwallet, dus de bot kan het niet op 0 zetten; munt.json is niet veranderd.');
      return 1;
    }

    stap = 'het slaan van versie 2';
    d.log(`Versie 2 gaat op ${NETWERK.naam} (dat kan een minuut duren)…`);
    const nieuw = await d.sla();
    d.log(`Nieuw contract: ${nieuw.adres}`);

    stap = 'de zelftest van het nieuwe contract';
    const eigenaar = await nieuw.keten.eigenaar();
    if (!zelfde(eigenaar, d.botAdres)) throw new Error('het nieuwe contract heeft niet de botwallet als eigenaar');
    d.log('Zelftest: 1 kroketpunt op de botwallet en weer terug naar 0, en een boeking zonder regels…');
    await zelftest(nieuw.keten, d.botAdres);

    stap = 'het op 0 zetten van het oude contract';
    d.log('Het oude contract op 0 zetten…');
    const n = await zetAllesOpNul(oud);
    d.log(`Op het oude contract staat niets meer (${n === 1 ? '1 adres' : `${n} adressen`} op 0 gezet).`);

    stap = 'het schrijven van munt.json';
    d.schrijf(staatNaOverstap(d.lees(), { contract: nieuw.adres, eigenaar, vorigContract, blok: nieuw.blok, nu: d.nu() }));
    d.log('Gelukt. munt.json staat op versie 2 met het nieuwe contract.');
    d.log(`Bekijk de nieuwe munt: ${NETWERK.verkenner}/token/${nieuw.adres}`);
    d.log('Volgende stappen (docs/kroketpunt-eigenaar.md): de faucet-sleutel, en daarna op het dashboard KROK, Overboeken en Test-ETH aanzetten.');
    return 0;
  } catch (e) {
    d.fout(`Overstap mislukt bij ${stap} (${reden(e)}); munt.json is niet veranderd, dus het kan later opnieuw.`);
    return 1;
  }
}

/**
 * Het hele script, met alles van buiten ingespoten (in de tests de nagebootste keten). Geeft de exitcode.
 * d = { botAdres, gasWei: async () => wei, sla: async () => ({ adres, blok, keten }), ketenVoor: (adres) => keten,
 *       lees: () => munt.json, muntAan: () => bool, schrijf: (staat) => void, log, fout, nu: () => ms }
 * Een keten is wat lib/muntketen.js maakKeten geeft (eigenaar, houders, saldi, zetSaldi, boek).
 */
async function rolUit(argv, d) {
  const opnieuw = argv.includes('--opnieuw');
  const overstap = argv.includes('--nieuwe-versie');
  if (opnieuw && overstap) { d.fout('Kies --opnieuw of --nieuwe-versie, niet allebei.'); return 1; }
  d.log(`Botwallet: ${d.botAdres}`);
  return overstap ? stapOver(d) : rolNieuwUit(d, opnieuw);
}

async function hoofd(argv) {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
  const { ContractFactory, JsonRpcProvider, Network, HDNodeWallet } = require('ethers');
  const { NETWERK } = require('../lib/munt.js');
  const { laadArtefact, maakKeten, BOT_PAD } = require('../lib/muntketen.js');
  const { readJSON, writeJSON } = require('../lib/state.js');

  let bot;
  try { bot = HDNodeWallet.fromPhrase(String(process.env.MUNT_ZAADZIN || '').trim(), '', 'm').derivePath(BOT_PAD); } catch {
    console.error('MUNT_ZAADZIN ontbreekt of is ongeldig. Draai eerst scripts/munt-sleutel.js en herstart de bot.');
    return 1;
  }
  const rpc = process.env.MUNT_RPC || NETWERK.rpc;
  const provider = new JsonRpcProvider(rpc, Network.from(NETWERK.id), { staticNetwork: true });
  const ondertekenaar = bot.connect(provider);
  const ketenVoor = (contractAdres) => maakKeten({ zaadzin: process.env.MUNT_ZAADZIN, rpc, contractAdres });

  return rolUit(argv, {
    botAdres: bot.address,
    gasWei: () => provider.getBalance(bot.address),
    ketenVoor,
    sla: async () => {
      const { abi, bytecode } = laadArtefact();
      const contract = await new ContractFactory(abi, bytecode, ondertekenaar).deploy();
      const bon = await contract.deploymentTransaction().wait(1, 120000);
      if (!bon || bon.status !== 1) throw new Error('de uitroltransactie is mislukt');
      await contract.waitForDeployment(); // zoals bij versie 1: de code staat echt op de keten vóór de zelftest
      const adres = await contract.getAddress();
      return { adres, blok: bon.blockNumber, keten: ketenVoor(adres) };
    },
    lees: () => readJSON(MUNT_BESTAND, null),
    // Zoals lib/instellingen.js: de standaard (uit) met instellingen.json eroverheen. Pas hier ingelezen, zodat de
    // eerste uitrol er niet van afhangt.
    muntAan: () => require('../lib/instellingen.js').instelling('muntAan'),
    schrijf: (staat) => writeJSON(MUNT_BESTAND, staat),
    log: (t) => console.log(t),
    fout: (t) => console.error(t),
    nu: () => Date.now(),
  });
}

if (require.main === module) hoofd(process.argv.slice(2)).then((code) => { process.exitCode = code; });

module.exports = { magUitrollen, magOverstappen, staatNaUitrol, staatNaOverstap, rolUit };
