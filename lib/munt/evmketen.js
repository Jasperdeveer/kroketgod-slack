// Testhulp: een keten-object zoals maakKeten (lib/muntketen.js) het geeft, maar bovenop de nagebootste blockchain
// uit evmproef.js. Voor de scenario's van de munt-motor. Alleen voor tests: de bot laadt dit nooit en deploy.sh
// stuurt het niet mee.
//
// Elke schrijfaanroep (zetSaldi, boek, lidStuurt, lidRoept) is één blok met een eigen nep-hash. `legeBlokken(n)`
// schuift de kop door zonder transacties, zodat een overboeking de bevestigingen haalt (BEVESTIGINGEN in
// lib/muntmotor.js). `faal.methode = true` laat die methode gooien zoals een RPC die wegvalt; `zetEth(adres, eth)`
// bepaalt wat `ethSaldo` geeft. `saldi(adressen, blok)` geeft de stand aan het eind van een eerder blok, zoals een
// RPC met blockTag: na elke schrijfaanroep bewaart de keten de saldi van elk adres dat ooit een Transfer had.
// `overboekingen` weigert, net als https://sepolia.base.org, een bereik van meer dan MAX_LOGBEREIK blokken met
// "server response 413 Payload Too Large" (gemeten 16 dec 2026: 201 blokken ging, 250 niet).
'use strict';

const { getAddress } = require('ethers');

const MAX_LOGBEREIK = 200;

function maakEvmKeten(evm, { botAdres, startBlok = 1000 } = {}) {
  let blok = startBlok;
  let teller = 0;
  const logs = [];              // { blok, logIndex, txHash, van, naar, bedrag }
  const afzenders = new Map();  // hash → afzender
  const eth = new Map();        // kleine letters → eth (getal)
  const faal = {};
  const stand = new Map();      // kleine letters → saldo na de laatste schrijfaanroep
  const standen = [];           // { blok, saldi: Map }, oplopend: de stand aan het eind van elk blok met een transactie

  // De stand aan het eind van `b`: die van het laatste blok met een transactie, tot en met b. Daarvoor: alles 0.
  function standOp(b) {
    for (let i = standen.length - 1; i >= 0; i--) if (standen[i].blok <= b) return standen[i].saldi;
    return new Map();
  }

  async function schrijf(fn, args, van) {
    const r = await evm.roep(fn, args, van);
    if (r.fout) throw new Error(r.fout);
    blok += 1;
    teller += 1;
    const txHash = '0x' + teller.toString(16).padStart(64, '0');
    afzenders.set(txHash, getAddress(van));
    r.transfers.forEach((t, i) => logs.push({
      blok, logIndex: i, txHash, van: getAddress(t.van), naar: getAddress(t.naar), bedrag: Number(t.bedrag),
    }));
    for (const a of new Set(r.transfers.flatMap((t) => [t.van, t.naar]))) {
      stand.set(a.toLowerCase(), Number(await evm.lees('balanceOf', [a])));
    }
    standen.push({ blok, saldi: new Map(stand) });
    return { hash: txHash };
  }

  // Elke methode kan via `faal` gooien, met een korte fout zoals muntketen die geeft.
  const kan = (naam, fn) => async (...args) => {
    if (faal[naam]) throw new Error(`${naam}: netwerkfout`);
    return fn(...args);
  };

  const ethVan = (adres) => String(eth.get(String(adres).toLowerCase()) ?? 0);

  const keten = {
    botAdres,
    faal,
    eigenaar: kan('eigenaar', () => evm.lees('eigenaar')),
    houders: kan('houders', async () => [...(await evm.lees('alleHouders'))]),
    saldi: kan('saldi', async (adressen, blok) => {
      const uit = {};
      if (Number.isInteger(blok)) {
        const toen = standOp(blok);
        for (const a of adressen) uit[a] = toen.get(String(a).toLowerCase()) || 0;
        return uit;
      }
      for (const a of adressen) uit[a] = Number(await evm.lees('balanceOf', [a]));
      return uit;
    }),
    heeftOpenstaand: kan('heeftOpenstaand', async () => false),
    zetSaldi: kan('zetSaldi', (adressen, saldi) => schrijf('zetSaldi', [adressen, saldi], botAdres)),
    boek: kan('boek', (van, naar, bedrag) => schrijf('boek', [van, naar, bedrag], botAdres)),
    overboekingen: kan('overboekingen', async (vanBlok, totBlok) => {
      if (totBlok - vanBlok + 1 > MAX_LOGBEREIK) throw new Error('server response 413 Payload Too Large');
      return logs
      .filter((l) => l.blok >= vanBlok && l.blok <= totBlok)
      .sort((a, b) => a.blok - b.blok || a.logIndex - b.logIndex)
      .map((l) => ({ ...l }));
    }),
    blokNummer: kan('blokNummer', async () => blok),
    txAfzender: kan('txAfzender', async (hash) => {
      if (!afzenders.has(hash)) throw new Error('transactie onbekend');
      return afzenders.get(hash);
    }),
    ethSaldo: kan('ethSaldo', async (adres) => ethVan(adres)),
    gasSaldo: kan('gasSaldo', async () => ethVan(botAdres)),

    // Alleen in tests: wat een lid in MetaMask doet, en de klok van de keten.
    lidStuurt: (van, naar, bedrag) => schrijf('transfer', [naar, bedrag], van),
    lidRoept: (van, fn, args) => schrijf(fn, args, van),
    legeBlokken: (n = 1) => { blok += n; },
    zetEth: (adres, waarde) => { eth.set(String(adres).toLowerCase(), Number(waarde)); },
    saldo: async (adres) => Number(await evm.lees('balanceOf', [adres])),
    alleOverboekingen: () => logs.map((l) => ({ ...l })),
  };
  return keten;
}

module.exports = { maakEvmKeten, MAX_LOGBEREIK };
