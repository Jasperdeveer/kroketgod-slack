// Kroketpunt 2: een overboeking uit MetaMask keuren. Puur: geen netwerk, geen bestanden, geen klok.
// Alles komt binnen via ctx; de motor (lib/muntmotor.js) verplaatst de punten of draait de keten terug.
'use strict';

const { kroketpuntenTekst } = require('./munt');

const DAGGRENS = 10;
const VERBOND_RIJP_MS = 86_400_000;

function sleutel(o) {
  return `${o.txHash}:${o.logIndex}`;
}

// o = { van, naar, bedrag, txHash, logIndex, blok } (adressen).
// Uitkomst: { negeer: true } | { telt: true, van, naar, kas } | { telt: false, van, reden }.
function keurOverboeking(o, ctx) {
  if (!(o.bedrag > 0)) return { negeer: true };
  const van = ctx.lidVanEigen(o.van);
  if (!van) return { negeer: true };
  const nee = (reden) => ({ telt: false, van, reden });

  if (!ctx.aan || !ctx.overboekenAan) return nee('uit');

  // Doel: eigen kas, of het huidige adres van een bondgenoot.
  const kas = ctx.kasVanAdres(o.naar);
  let naarLid = null;
  let kasNummer = null;
  if (kas && Array.isArray(kas.leden) && kas.leden.includes(van)) {
    kasNummer = kas.nummer;
  } else {
    naarLid = ctx.lidVanAdres(o.naar);
    if (!naarLid || naarLid === van || !ctx.bondgenoten(van).includes(naarLid)) return nee('geen-bondgenoot');
  }

  if (!ctx.alliantiesActief) return nee('pauze');
  if (ctx.verbannen(van) || (naarLid && ctx.verbannen(naarLid))) return nee('verbannen');
  if (naarLid && !ctx.rijp(van, naarLid)) return nee('te-vroeg');
  if (ctx.score(van) < o.bedrag) return nee('te-weinig');
  if (ctx.vandaag(van) + o.bedrag > DAGGRENS) return nee('daggrens');

  return { telt: true, van, naar: naarLid, kas: kasNummer };
}

const REDENEN = {
  'geen-bondgenoot': () => 'u kunt alleen overboeken naar uw bondgenoten en de kas van uw verbond.',
  daggrens: ({ vandaag }) => `u heeft vandaag al ${vandaag} van de ${DAGGRENS} kroketpunten overgeboekt.`,
  'te-weinig': ({ score }) => `u heeft nu ${kroketpuntenTekst(score)} in het spel. Uw wallet liep nog achter.`,
  'te-vroeg': () => 'u bent nog geen 24 uur bondgenoten.',
  pauze: () => 'verbonden staan nu op pauze.',
  verbannen: () => 'u of de ontvanger is verbannen.',
  uit: () => 'overboeken staat nu uit.',
};

function redenTekst(reden, { bedrag, vandaag, score } = {}) {
  const maak = REDENEN[reden] || (() => 'het kon niet worden verwerkt.');
  return `Uw overboeking van ${kroketpuntenTekst(bedrag)} telt niet: ${maak({ vandaag, score })} De Kroket God zet ze binnen een minuut terug in uw wallet.`;
}

// Daggrens-boek: { [dag 'YYYY-MM-DD']: { [userId]: n } }; alleen de laatste 2 dagen blijven.
function telOp(boek, dag, userId, bedrag) {
  const nieuw = { ...(boek || {}) };
  nieuw[dag] = { ...(nieuw[dag] || {}) };
  nieuw[dag][userId] = (nieuw[dag][userId] || 0) + bedrag;
  const houden = Object.keys(nieuw).sort().slice(-2);
  const uit = {};
  for (const d of houden) uit[d] = nieuw[d];
  return uit;
}

function vandaagOvergeboekt(boek, dag, userId) {
  return ((boek && boek[dag]) || {})[userId] || 0;
}

module.exports = { DAGGRENS, VERBOND_RIJP_MS, keurOverboeking, redenTekst, telOp, vandaagOvergeboekt, sleutel };
