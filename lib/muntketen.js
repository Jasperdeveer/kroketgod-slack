// Kroketpunt (KROK): het netwerkdeel (ethers v6). De zaadzin komt alleen hierin, uit MUNT_ZAADZIN in de .env,
// en verlaat deze module nooit: geen log, geen foutmelding, geen terugkeerwaarde bevat hem of een privésleutel.
'use strict';

const fs = require('fs');
const path = require('path');
const { HDNodeWallet, JsonRpcProvider, Contract, Network, formatEther } = require('ethers');
const { NETWERK } = require('./munt.js');

const BOT_PAD = "44'/60'/0'/0/0"; // de gewone eerste MetaMask-rekening
const LEDEN_PAD = "44'/60'/1'/0"; // aparte tak voor de botwallets van leden: nummer = index
const KAS_PAD = "44'/60'/2'/0"; // aparte tak voor de verbondskassen: nummer = kasnummer
const WACHT_MS = 120_000;
const ARTEFACT_PAD = path.join(__dirname, 'munt', 'Kroketpunt.json');
let artefact = null;

// Pas bij gebruik inlezen: ontbreekt het bestand op de server, dan start de bot gewoon en blijft alleen de munt stil.
function laadArtefact() {
  if (!artefact) {
    try { artefact = JSON.parse(fs.readFileSync(ARTEFACT_PAD, 'utf8')); } catch {
      throw new Error('contractbestand lib/munt/Kroketpunt.json ontbreekt of is onleesbaar');
    }
  }
  return artefact;
}

function korteFout(e) {
  const tekst = (e && (e.shortMessage || e.code)) || 'netwerkfout';
  return new Error(String(tekst));
}

/** (nummer) => checksum-adres van de botwallet van dat lid; met .botAdres voor de Kroket God zelf en .kasAdres(nummer) voor een verbondskas. */
function adresDeriveerder(zaadzin) {
  let wortel;
  try { wortel = HDNodeWallet.fromPhrase(String(zaadzin || '').trim(), '', 'm'); } catch { throw new Error('MUNT_ZAADZIN is ongeldig'); }
  const tak = wortel.derivePath(LEDEN_PAD);
  const kasTak = wortel.derivePath(KAS_PAD);
  const cache = new Map();
  const kasCache = new Map();
  const ledenAdres = (nummer) => {
    if (!Number.isInteger(nummer) || nummer < 0) throw new Error('ongeldig nummer');
    if (!cache.has(nummer)) cache.set(nummer, tak.deriveChild(nummer).address);
    return cache.get(nummer);
  };
  ledenAdres.kasAdres = (nummer) => {
    if (!Number.isInteger(nummer) || nummer < 0) throw new Error('ongeldig nummer');
    if (!kasCache.has(nummer)) kasCache.set(nummer, kasTak.deriveChild(nummer).address);
    return kasCache.get(nummer);
  };
  ledenAdres.botAdres = wortel.derivePath(BOT_PAD).address;
  return ledenAdres;
}

function maakKeten({ zaadzin, rpc = NETWERK.rpc, contractAdres }) {
  const { abi } = laadArtefact();
  let bot;
  try { bot = HDNodeWallet.fromPhrase(String(zaadzin || '').trim(), '', 'm').derivePath(BOT_PAD); } catch { throw new Error('MUNT_ZAADZIN is ongeldig'); }
  const provider = new JsonRpcProvider(rpc, Network.from(NETWERK.id), { staticNetwork: true });
  const ondertekenaar = bot.connect(provider);
  const contract = new Contract(contractAdres, abi, ondertekenaar);
  const veilig = (fn) => async (...args) => { try { return await fn(...args); } catch (e) { throw korteFout(e); } };

  return {
    botAdres: bot.address,
    eigenaar: veilig(async () => contract.eigenaar()),
    houders: veilig(async () => [...(await contract.alleHouders())]),
    // Met `blok` de stand aan het eind van dat blok (blockTag), anders de kop. Gelijkzetten in de munt-motor vergelijkt
    // die twee (lib/muntsync.js).
    saldi: veilig(async (adressen, blok) => {
      const opties = Number.isInteger(blok) ? [{ blockTag: blok }] : [];
      const uit = {};
      for (let i = 0; i < adressen.length; i += 5) {
        const stuk = adressen.slice(i, i + 5);
        const waarden = await Promise.all(stuk.map((a) => contract.balanceOf(a, ...opties)));
        stuk.forEach((a, j) => { uit[a] = Number(waarden[j]); });
      }
      return uit;
    }),
    heeftOpenstaand: veilig(async () => {
      const [wachtend, verwerkt] = await Promise.all([
        provider.getTransactionCount(bot.address, 'pending'),
        provider.getTransactionCount(bot.address, 'latest'),
      ]);
      return wachtend > verwerkt;
    }),
    zetSaldi: veilig(async (adressen, saldi) => {
      const tx = await contract.zetSaldi(adressen, saldi);
      const bon = await tx.wait(1, WACHT_MS);
      if (!bon || bon.status !== 1) throw new Error('transactie mislukt');
      return { hash: tx.hash };
    }),
    // Elke betaling als eigen overboeking: drie gelijke lijsten, door de eigenaar geboekt (contract versie 2).
    boek: veilig(async (van, naar, bedrag) => {
      const tx = await contract.boek(van, naar, bedrag);
      const bon = await tx.wait(1, WACHT_MS);
      if (!bon || bon.status !== 1) throw new Error('transactie mislukt');
      return { hash: tx.hash };
    }),
    // Transfer-gebeurtenissen van dit contract in een blokbereik (inclusief), op volgorde van de keten.
    overboekingen: veilig(async (vanBlok, totBlok) => {
      const logs = await contract.queryFilter(contract.filters.Transfer(), vanBlok, totBlok);
      return logs
        .filter((l) => l.args)
        .map((l) => ({
          blok: l.blockNumber, logIndex: l.index, txHash: l.transactionHash,
          van: l.args[0], naar: l.args[1], bedrag: Number(l.args[2]),
        }))
        .sort((a, b) => a.blok - b.blok || a.logIndex - b.logIndex);
    }),
    blokNummer: veilig(async () => provider.getBlockNumber()),
    // Wie de transactie verstuurde: zo herkent de motor de eigen boekingen van de bot tussen de overboekingen.
    txAfzender: veilig(async (hash) => {
      const tx = await provider.getTransaction(hash);
      if (!tx) throw new Error('transactie onbekend');
      return tx.from;
    }),
    ethSaldo: veilig(async (adres) => formatEther(await provider.getBalance(adres))),
    gasSaldo: veilig(async () => formatEther(await provider.getBalance(bot.address))),
  };
}

module.exports = { adresDeriveerder, maakKeten, laadArtefact, BOT_PAD, LEDEN_PAD, KAS_PAD };
