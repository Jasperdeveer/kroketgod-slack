// Boekingen van kroketpunten: elke betaling in het spel wordt een boeking die
// later als eigen overboeking op de keten komt (contract `boek`). Puur: geen I/O, geen klok.
'use strict';

const GOD = 'kroketgod';
const SOORTEN = ['spel', 'lid', 'kas', 'beloning'];
const MAX_RIJ = 2000;

// Partijen: een userId, GOD of 'kas:<nummer>'. Delta > 0 = het lid ontvangt, < 0 = het lid betaalt.
function uitDelta(userId, delta, tegenpartij = GOD, soort = 'spel') {
  if (typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0) return null;
  if (delta > 0) return { van: tegenpartij, naar: userId, bedrag: delta, soort };
  return { van: userId, naar: tegenpartij, bedrag: -delta, soort };
}

// Nieuwe rij met de boeking achteraan; hoogstens MAX_RIJ, oudste eraf. Null wordt genegeerd.
function voegToe(rij, boeking) {
  const nieuw = Array.isArray(rij) ? rij.slice() : [];
  if (!boeking) return nieuw;
  nieuw.push(boeking);
  return nieuw.length > MAX_RIJ ? nieuw.slice(nieuw.length - MAX_RIJ) : nieuw;
}

// Vertaalt de hele rij in volgorde naar adressen. Ongeldig bedrag, onbekende partij of
// gelijk adres valt weg (gelijkzetten vangt dat op) maar telt wel mee in `meegenomen`.
function naarKeten(rij, adresVan) {
  const uit = { van: [], naar: [], bedrag: [], meegenomen: 0 };
  for (const b of rij || []) {
    uit.meegenomen++;
    if (!b || !Number.isInteger(b.bedrag) || b.bedrag <= 0) continue;
    const van = adresVan(b.van);
    const naar = adresVan(b.naar);
    if (!van || !naar || van === naar) continue;
    uit.van.push(van);
    uit.naar.push(naar);
    uit.bedrag.push(b.bedrag);
  }
  return uit;
}

module.exports = { GOD, SOORTEN, MAX_RIJ, uitDelta, voegToe, naarKeten };
