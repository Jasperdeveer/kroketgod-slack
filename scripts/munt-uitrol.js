#!/usr/bin/env node
// Kroketpunt (KROK), eigenaarsstap 3: zet het contract Kroketpunt op het testnetwerk (Base Sepolia) met de botwallet
// als eigenaar, doet een korte zelftest (1 kroketpunt op de botwallet en weer terug naar 0) en schrijft het
// contractadres en de eigenaar in munt.json. Koppelingen en nummers van leden blijven staan.
//
//   docker exec kroketgod node scripts/munt-uitrol.js
//   docker exec kroketgod node scripts/munt-uitrol.js --opnieuw   (een nieuw contract, bijv. na een nieuwe zaadzin)
//
// Leest MUNT_ZAADZIN (en eventueel MUNT_RPC) uit de .env; de zin verschijnt nergens. Weigert zonder test-ETH op de
// botwallet, en als munt.json al een contract heeft (behalve met --opnieuw). De munt blijft uit tot de eigenaar hem op
// het dashboard aanzet.
'use strict';

const MUNT_BESTAND = 'munt.json';

// Waarom er (nog) niet uitgerold mag worden, of null als het mag.
function magUitrollen(staat, { gasWei, opnieuw = false } = {}) {
  if (!gasWei || BigInt(gasWei) <= 0n) {
    return 'De botwallet heeft nog geen test-ETH. Laat eerst bij een kraan (faucet) test-ETH naar het adres van de botwallet sturen.';
  }
  if (staat && staat.contract && !opnieuw) {
    return `munt.json heeft al een contract (${staat.contract}). Wilt u echt een nieuw contract, start dan met --opnieuw.`;
  }
  return null;
}

// De staat na een (nieuwe) uitrol: nieuw contract en eigenaar; leden, koppelingen en nummers blijven; de vorige sync
// hoort bij het oude contract en vervalt.
function staatNaUitrol(huidig, { contract, eigenaar }) {
  const { LEGE_STAAT } = require('../lib/munt.js');
  const basis = { ...LEGE_STAAT, ...(huidig || {}) };
  return { ...basis, leden: { ...(basis.leden || {}) }, contract, eigenaar, laatsteSync: null, laatsteRun: null };
}

async function hoofd(argv) {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
  const { ContractFactory, JsonRpcProvider, Network, HDNodeWallet, formatEther } = require('ethers');
  const { NETWERK } = require('../lib/munt.js');
  const { laadArtefact, BOT_PAD } = require('../lib/muntketen.js');
  const { schoon } = require('../lib/muntsync.js');
  const { readJSON, writeJSON } = require('../lib/state.js');
  const opnieuw = argv.includes('--opnieuw');

  let bot;
  try { bot = HDNodeWallet.fromPhrase(String(process.env.MUNT_ZAADZIN || '').trim(), '', 'm').derivePath(BOT_PAD); } catch {
    console.error('MUNT_ZAADZIN ontbreekt of is ongeldig. Draai eerst scripts/munt-sleutel.js en herstart de bot.');
    return 1;
  }
  const provider = new JsonRpcProvider(process.env.MUNT_RPC || NETWERK.rpc, Network.from(NETWERK.id), { staticNetwork: true });
  const ondertekenaar = bot.connect(provider);
  console.log(`Botwallet: ${bot.address}`);

  try {
    const gasWei = await provider.getBalance(bot.address);
    console.log(`Test-ETH op de botwallet: ${formatEther(gasWei)} ETH`);
    const staat = readJSON(MUNT_BESTAND, null);
    const weigering = magUitrollen(staat, { gasWei, opnieuw });
    if (weigering) { console.error(weigering); return 1; }

    console.log(`Het contract gaat op ${NETWERK.naam} (dat kan een minuut duren)…`);
    const fabriek = new ContractFactory(laadArtefact().abi, laadArtefact().bytecode, ondertekenaar);
    const contract = await fabriek.deploy();
    await contract.waitForDeployment();
    const adres = await contract.getAddress();
    console.log(`Contract: ${adres}`);

    const eigenaar = await contract.eigenaar();
    if (eigenaar.toLowerCase() !== bot.address.toLowerCase()) throw new Error('het contract heeft niet de botwallet als eigenaar');

    console.log('Zelftest: 1 kroketpunt op de botwallet en weer terug naar 0…');
    for (const [saldo, verwacht] of [[1n, 1n], [0n, 0n]]) {
      const tx = await contract.zetSaldi([bot.address], [saldo]);
      const bon = await tx.wait(1, 120000);
      if (!bon || bon.status !== 1) throw new Error('de zelftest-transactie is mislukt');
      const nu = await contract.balanceOf(bot.address);
      if (nu !== verwacht) throw new Error(`de zelftest gaf saldo ${nu}, verwacht ${verwacht}`);
    }

    writeJSON(MUNT_BESTAND, staatNaUitrol(readJSON(MUNT_BESTAND, null), { contract: adres, eigenaar }));
    console.log('Gelukt. munt.json heeft het nieuwe contract.');
    console.log(`Bekijk de munt: ${NETWERK.verkenner}/token/${adres}`);
    console.log('Laatste stap: zet op het dashboard Kroketpunt (KROK) aan en druk eenmaal op "Nu synchroniseren".');
    return 0;
  } catch (e) {
    console.error(`Uitrol mislukt: ${schoon(e && (e.shortMessage || e.message || e.code))}`);
    return 1;
  }
}

if (require.main === module) hoofd(process.argv.slice(2)).then((code) => { process.exitCode = code; });

module.exports = { magUitrollen, staatNaUitrol };
