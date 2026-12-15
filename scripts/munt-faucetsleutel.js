#!/usr/bin/env node
// Kroketpunt (KROK), eigenaarsstap: zet de Secret API Key van Coinbase (CDP) in de .env, zodat de bot zelf test-ETH
// kan aanvragen. Het script vraagt het sleutel-id en daarna het geheim (zonder echo), vraagt één keer test-ETH voor
// het botadres (uit MUNT_ZAADZIN) als proef en schrijft de regels CDP_API_KEY_ID en CDP_API_KEY_SECRET alleen als die
// proef lukt. Het geheim wordt nergens getoond. Daarna de bot herstarten.
//
//   docker exec -it kroketgod node scripts/munt-faucetsleutel.js          (de .env naast index.js)
//   node scripts/munt-faucetsleutel.js /pad/naar/.env                     (een andere .env)
//
// Staat een van beide sleutels er al, dan doet het script niets. De regels komen achteraan in hetzelfde bestand, zodat
// eigenaar en rechten (bijv. 600) blijven zoals ze waren. Zonder terminal (stdin is geen TTY) leest het twee regels:
// eerst het id, dan het geheim.
'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const dotenv = require('dotenv');

const SLEUTEL_ID = /^\s*(?:export\s+)?CDP_API_KEY_ID\s*=/m;
const SLEUTEL_GEHEIM = /^\s*(?:export\s+)?CDP_API_KEY_SECRET\s*=/m;

// De .env-tekst met twee regels erbij. Gooit (zonder het geheim te noemen) als een van beide al bestaat of de invoer leeg is.
function voegFaucetSleutelToe(envTekst, sleutelId, geheim) {
  const tekst = String(envTekst == null ? '' : envTekst);
  if (SLEUTEL_ID.test(tekst) || SLEUTEL_GEHEIM.test(tekst)) {
    throw new Error('CDP_API_KEY_ID of CDP_API_KEY_SECRET staat al in de .env. Er komt niets bij: haal de oude regels eerst zelf weg als u een nieuwe sleutel wilt.');
  }
  const id = String(sleutelId == null ? '' : sleutelId).trim();
  const geh = String(geheim == null ? '' : geheim).trim();
  if (!id || !geh || /["'\s\\$`]/.test(id) || /["'\s\\$`]/.test(geh)) throw new Error('Het sleutel-id of het geheim is leeg of heeft ongeldige tekens; er is niets geschreven.');
  return `${tekst}${tekst && !tekst.endsWith('\n') ? '\n' : ''}CDP_API_KEY_ID=${id}\nCDP_API_KEY_SECRET=${geh}\n`;
}

const REDENEN = {
  limiet: 'De kraan zegt dat het te vaak is gevraagd. Probeer het later opnieuw; er is niets geschreven.',
  sleutel: 'De kraan weigert deze sleutel (id of geheim klopt niet, of de sleutel mag dit niet). Er is niets geschreven.',
  ongeldig: 'De kraan vond de aanvraag ongeldig. Er is niets geschreven.',
  netwerk: 'De kraan was niet bereikbaar. Probeer het later opnieuw; er is niets geschreven.',
  fout: 'De kraan gaf een onverwachte fout. Er is niets geschreven.',
};

// Zonder bijwerkingen behalve het schrijven bij succes; alles wat het zegt gaat via log en fout. Geeft de exitcode.
async function voerUit({ pad, sleutelId, geheim, fetch, log = console.log, fout = console.error }) {
  if (!fs.existsSync(pad)) { fout(`Geen .env gevonden op ${pad}. Er is niets geschreven.`); return 1; }
  const oud = fs.readFileSync(pad, 'utf8');
  try { voegFaucetSleutelToe(oud, sleutelId, geheim); } catch (e) { fout(e.message); return 1; }
  const zin = dotenv.parse(oud).MUNT_ZAADZIN;
  if (!zin) { fout('MUNT_ZAADZIN staat niet in de .env. Maak eerst de botwallet (scripts/munt-sleutel.js). Er is niets geschreven.'); return 1; }
  let botAdres;
  try { ({ botAdres } = require('../lib/muntketen.js').adresDeriveerder(zin)); } catch {
    fout('Het adres van de botwallet kon niet worden bepaald. Er is niets geschreven.');
    return 1;
  }
  const { vraagTestEth } = require('../lib/cdpfaucet.js');
  const r = await vraagTestEth({ adres: botAdres, sleutelId, geheim, fetch });
  if (!r.ok) { fout(REDENEN[r.reden] || REDENEN.fout); return 1; }
  fs.appendFileSync(pad, voegFaucetSleutelToe(oud, sleutelId, geheim).slice(oud.length));
  log('De proef is gelukt: de kraan stuurt test-ETH naar de botwallet.');
  log('De sleutel staat in de .env (het geheim is niet getoond, ook niet in een log).');
  log('Volgende stap: herstart de bot (docker restart kroketgod) en zet muntFaucet aan op het dashboard.');
  return 0;
}

// Eén regel vragen; de vraagtekst gaat naar rl.question zodat readline hem niet wist. Met stil=true wordt alleen de
// vraagtekst getoond en niets van wat er getypt wordt.
function vraag(rl, tekst, stil) {
  return new Promise((klaar) => {
    const echo = rl._writeToOutput;
    if (stil) rl._writeToOutput = (s) => { if (s.startsWith(tekst)) rl.output.write(tekst); };
    rl.question(tekst, (antwoord) => {
      if (stil) { rl._writeToOutput = echo; rl.output.write('\n'); }
      klaar(antwoord);
    });
  });
}

async function hoofd(argv) {
  const pad = path.resolve(argv[0] || path.join(__dirname, '..', '.env'));
  let sleutelId;
  let geheim;
  if (process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    sleutelId = await vraag(rl, 'Sleutel-id van de CDP Secret API Key: ', false);
    geheim = await vraag(rl, 'Geheim (wordt niet getoond): ', true);
    rl.close();
  } else {
    const regels = [];
    for await (const regel of readline.createInterface({ input: process.stdin })) regels.push(regel);
    [sleutelId, geheim] = regels;
  }
  return voerUit({ pad, sleutelId, geheim, fetch: globalThis.fetch });
}

if (require.main === module) hoofd(process.argv.slice(2)).then((c) => { process.exitCode = c; });

module.exports = { voegFaucetSleutelToe, voerUit, vraag };
