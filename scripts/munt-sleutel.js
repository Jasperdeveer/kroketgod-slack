#!/usr/bin/env node
// Kroketpunt (KROK), eigenaarsstap 1: maakt een nieuwe zaadzin voor de botwallet en zet hem als MUNT_ZAADZIN in de
// .env, zonder hem ooit te tonen. Het script toont alleen het adres van de botwallet: daar stuurt de kraan (faucet)
// het test-ETH heen. Daarna de bot herstarten, zodat hij de zin inleest.
//
//   docker exec kroketgod node scripts/munt-sleutel.js            (de .env naast index.js)
//   node scripts/munt-sleutel.js /pad/naar/.env                    (een andere .env)
//
// Staat MUNT_ZAADZIN er al, dan doet het script niets. De regel wordt achteraan toegevoegd in hetzelfde bestand, zodat
// eigenaar en rechten (bijv. 600) blijven zoals ze waren. De munt heeft geen waarde; raakt de zin ooit op straat, dan
// lossen een nieuwe zin en een nieuw contract het op (zie docs/kroketpunt-eigenaar.md).
'use strict';

const fs = require('fs');
const path = require('path');
const { Mnemonic, Wallet } = require('ethers');

const SLEUTEL = /^\s*(?:export\s+)?MUNT_ZAADZIN\s*=/m;

// De .env-tekst met één regel MUNT_ZAADZIN erbij. Gooit (zonder de zin te noemen) als de sleutel er al staat of de zin
// geen geldige zaadzin is.
function voegZaadzinToe(envTekst, geheim) {
  const tekst = String(envTekst == null ? '' : envTekst);
  if (SLEUTEL.test(tekst)) {
    throw new Error('MUNT_ZAADZIN staat al in de .env. Er komt geen tweede bij: haal de oude eerst zelf weg als u echt een nieuwe botwallet wilt.');
  }
  const schoon = String(geheim == null ? '' : geheim).trim().replace(/\s+/g, ' ');
  if (!Mnemonic.isValidMnemonic(schoon)) throw new Error('De nieuwe zaadzin is ongeldig; er is niets geschreven.');
  return `${tekst}${tekst && !tekst.endsWith('\n') ? '\n' : ''}MUNT_ZAADZIN="${schoon}"\n`;
}

function hoofd(argv) {
  const pad = path.resolve(argv[0] || path.join(__dirname, '..', '.env'));
  if (!fs.existsSync(pad)) {
    console.error(`Geen .env gevonden op ${pad}. Er is niets geschreven.`);
    return 1;
  }
  const oud = fs.readFileSync(pad, 'utf8');
  const geheim = Wallet.createRandom().mnemonic.phrase;
  let nieuw;
  try { nieuw = voegZaadzinToe(oud, geheim); } catch (e) {
    console.error(e.message);
    return 1;
  }
  // Eerst het adres bepalen en pas daarna schrijven: mislukt dit, dan staat er niets in de .env en kan het opnieuw.
  let botAdres;
  let NETWERK;
  try {
    ({ NETWERK } = require('../lib/munt.js'));
    ({ botAdres } = require('../lib/muntketen.js').adresDeriveerder(geheim));
  } catch {
    console.error('Het adres van de botwallet kon niet worden bepaald. Er is niets geschreven.');
    return 1;
  }
  fs.appendFileSync(pad, nieuw.slice(oud.length));
  console.log('De zaadzin staat in de .env (niet getoond, ook niet in een log).');
  console.log(`Adres van de botwallet: ${botAdres}`);
  console.log(`Op de verkenner: ${NETWERK.verkenner}/address/${botAdres}`);
  console.log('Volgende stappen: herstart de bot (docker restart kroketgod) en laat bij een kraan gratis test-ETH');
  console.log(`naar dit adres sturen, op het netwerk ${NETWERK.naam}. Zie docs/kroketpunt-eigenaar.md.`);
  return 0;
}

if (require.main === module) process.exitCode = hoofd(process.argv.slice(2));

module.exports = { voegZaadzinToe };
