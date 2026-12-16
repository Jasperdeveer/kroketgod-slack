// ── Verbondskas: samen sparen voor vier beloningen (puur, geen I/O, geen klok) ─────────────────────
//
// Elk verbond (2 of 3 leden) heeft één kas. Bondgenoten storten er kroketpunten in (een overboeking in
// MetaMask, in het spel een verplaatsing), kiezen een doel en zodra het saldo de prijs haalt wisselt de bot
// automatisch in. Dit bestand bevat alleen de staatslogica; adressen, de keten en het spel zitten elders.
// Alle functies geven een nieuw staatsobject terug en veranderen hun invoer nooit.
//
// Staat (verbondskas.json):
//   { volgendNummer, kassen: { [nummer]: { nummer, leden, saldo, doel, inleg: { [userId]: totaal }, log } },
//     sinds: { 'a|b': ms }, gestart }
// `sinds` houdt bij sinds wanneer twee leden bondgenoot zijn (voor de 24-uursregel bij overboeken).

'use strict';

const { kroketpuntenTekst } = require('./munt.js');

const DAG_MS = 86_400_000;
const LOG_MAX = 30;

const BELONINGEN = Object.freeze({
  verbondskanon: Object.freeze({ sleutel: 'verbondskanon', naam: 'Verbondskanon', prijs: 24, duurUren: null, icoon: '💥' }),
  verbondseer: Object.freeze({ sleutel: 'verbondseer', naam: 'Verbondseer', prijs: 25, duurUren: 24, icoon: '🏅' }),
  verbondsschild: Object.freeze({ sleutel: 'verbondsschild', naam: 'Verbondsschild', prijs: 30, duurUren: 24, icoon: '🛡️' }),
  gouden_verbond: Object.freeze({ sleutel: 'gouden_verbond', naam: 'Gouden Verbond', prijs: 60, duurUren: 48, icoon: '👑' }),
});

const LEGE_STAAT = Object.freeze({ volgendNummer: 0, kassen: Object.freeze({}), sinds: Object.freeze({}), gestart: false });

const sleutelPaar = (a, b) => [a, b].sort().join('|');

/** Alle paren (a|b) binnen een groep. */
function paren(groep) {
  const uit = [];
  for (let i = 0; i < groep.length; i++) for (let j = i + 1; j < groep.length; j++) uit.push(sleutelPaar(groep[i], groep[j]));
  return uit;
}

const kopie = (staat) => ({
  volgendNummer: staat?.volgendNummer || 0,
  kassen: { ...(staat?.kassen || {}) },
  sinds: { ...(staat?.sinds || {}) },
  gestart: !!staat?.gestart,
});

function metLog(kas, regel) {
  return [...(kas.log || []), regel].slice(-LOG_MAX);
}

/**
 * Zet de kassen gelijk aan de huidige verbonden. Elke kas hoort bij de groep met minstens 2 van zijn leden;
 * geen groep → kas weg (in `opgeheven`). Elke groep zonder kas krijgt er meteen een, zodat het adres al te
 * tonen is voor de eerste storting.
 */
function koppelAanGroepen(staat, groepen, nu) {
  const uit = kopie(staat);
  const opgeheven = [];
  const bezet = new Set();   // indexen van groepen die al een kas hebben
  const nieuweKassen = {};

  const nummers = Object.keys(uit.kassen).map(Number).sort((a, b) => a - b);
  for (const nummer of nummers) {
    const kas = uit.kassen[nummer];
    const idx = groepen.findIndex((g, i) => !bezet.has(i) && g.filter(id => (kas.leden || []).includes(id)).length >= 2);
    if (idx === -1) {
      opgeheven.push({ nummer: kas.nummer, saldo: kas.saldo || 0, leden: [...(kas.leden || [])] });
      continue;
    }
    bezet.add(idx);
    nieuweKassen[nummer] = { ...kas, leden: [...groepen[idx]] };
  }

  groepen.forEach((g, i) => {
    if (bezet.has(i)) return;
    const nummer = uit.volgendNummer++;
    nieuweKassen[nummer] = { nummer, leden: [...g], saldo: 0, doel: null, inleg: {}, log: [] };
  });
  uit.kassen = nieuweKassen;

  // Bondgenootschappen: bij de eerste keer tellen bestaande verbonden meteen (0), daarna pas na 24 uur.
  const sinds = {};
  for (const g of groepen) {
    for (const p of paren(g)) sinds[p] = uit.sinds[p] !== undefined ? uit.sinds[p] : (uit.gestart ? nu : 0);
  }
  uit.sinds = sinds;
  uit.gestart = true;

  return { staat: uit, opgeheven };
}

/** De kas waar dit lid lid van is, of null. */
function kasVan(staat, userId) {
  return Object.values(staat?.kassen || {}).find(k => (k.leden || []).includes(userId)) || null;
}

/** Zijn a en b al minstens 24 uur bondgenoot? Een onbekend paar is niet rijp. */
function rijp(staat, a, b, nu) {
  const sinds = staat?.sinds?.[sleutelPaar(a, b)];
  return typeof sinds === 'number' && sinds <= nu - DAG_MS;
}

/** Een storting in de kas. Onbekend nummer of bedrag onder 1: staat ongewijzigd. */
function stort(staat, nummer, userId, bedrag, nu) {
  const kas = staat?.kassen?.[nummer];
  if (!kas || !Number.isFinite(bedrag) || bedrag < 1) return staat;
  const uit = kopie(staat);
  uit.kassen[nummer] = {
    ...kas,
    saldo: (kas.saldo || 0) + bedrag,
    inleg: { ...(kas.inleg || {}), [userId]: ((kas.inleg || {})[userId] || 0) + bedrag },
    log: metLog(kas, { ts: nu, soort: 'storting', wie: userId, bedrag, beloning: null }),
  };
  return uit;
}

/** Zoekt een beloning op sleutel of op naam (hoofdletterongevoelig, spatie of streepje mag). */
function vindBeloning(tekst) {
  if (typeof tekst !== 'string') return null;
  const t = tekst.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (BELONINGEN[t]) return BELONINGEN[t];
  return Object.values(BELONINGEN).find(b => b.naam.toLowerCase().replace(/[\s-]+/g, '_') === t) || null;
}

/** Een bondgenoot kiest het doel van de kas. */
function kiesDoel(staat, nummer, userId, sleutel, nu) {
  const kas = staat?.kassen?.[nummer];
  if (!kas || !(kas.leden || []).includes(userId)) return { fout: 'geen-kas' };
  const beloning = vindBeloning(sleutel);
  if (!beloning) return { fout: 'onbekend' };
  const uit = kopie(staat);
  uit.kassen[nummer] = {
    ...kas,
    doel: beloning.sleutel,
    log: metLog(kas, { ts: nu, soort: 'doel', wie: userId, bedrag: 0, beloning: beloning.sleutel }),
  };
  return { staat: uit };
}

/** De sleutel van het doel als de kas het nu kan betalen, anders null. Het kanon wacht tot `kanonKan`. */
function teInwisselen(kas, { kanonKan = false } = {}) {
  const beloning = BELONINGEN[kas?.doel];
  if (!beloning || (kas.saldo || 0) < beloning.prijs) return null;
  if (beloning.sleutel === 'verbondskanon' && !kanonKan) return null;
  return beloning.sleutel;
}

/** Betaalt het doel uit de kas (saldo min prijs); het doel blijft staan. Kan het niet: ongewijzigd. */
function wisselIn(staat, nummer, nu, opties = {}) {
  const kas = staat?.kassen?.[nummer];
  const sleutel = kas ? teInwisselen(kas, opties) : null;
  if (!sleutel) return { staat, sleutel: null, prijs: 0 };
  const prijs = BELONINGEN[sleutel].prijs;
  const uit = kopie(staat);
  uit.kassen[nummer] = {
    ...kas,
    saldo: kas.saldo - prijs,
    log: metLog(kas, { ts: nu, soort: 'inwisseling', wie: null, bedrag: prijs, beloning: sleutel }),
  };
  return { staat: uit, sleutel, prijs };
}

function laatsteRegel(kas, naam) {
  const regel = [...(kas.log || [])].reverse()[0];
  if (!regel) return null;
  const wie = regel.wie ? naam(regel.wie) : null;
  const beloning = BELONINGEN[regel.beloning]?.naam;
  if (regel.soort === 'storting') return `${wie} stortte ${kroketpuntenTekst(regel.bedrag)}.`;
  if (regel.soort === 'doel') return `${wie} koos ${beloning} als doel.`;
  if (regel.soort === 'inwisseling') return `De kas wisselde ${beloning} in voor ${kroketpuntenTekst(regel.bedrag)}.`;
  if (regel.soort === 'opgeheven') return 'De kas is opgeheven.';
  return null;
}

/** Alles wat de app en `/kroketgod kas` over de kas van dit lid tonen, of null zonder verbond. */
function kasVoorLid(staat, userId, naam) {
  const kas = kasVan(staat, userId);
  if (!kas) return null;
  const doel = BELONINGEN[kas.doel] || null;
  return {
    nummer: kas.nummer,
    saldo: kas.saldo || 0,
    doel: doel ? doel.sleutel : null,
    prijs: doel ? doel.prijs : null,
    beloningen: Object.values(BELONINGEN).map(b => ({ sleutel: b.sleutel, naam: b.naam, prijs: b.prijs, gekozen: b.sleutel === kas.doel })),
    inleg: Object.entries(kas.inleg || {}).map(([id, bedrag]) => ({ naam: naam(id), bedrag })).sort((a, b) => b.bedrag - a.bedrag),
    laatst: laatsteRegel(kas, naam),
  };
}

/** Tekst voor `/kroketgod kas` (u-vorm). `adres` is het kasadres, als het bekend is. */
function kasTekst(kaart, adres) {
  if (!kaart) return 'U zit in geen verbond, dus er is ook geen verbondskas.';
  const regels = [`Uw verbondskas staat op ${kroketpuntenTekst(kaart.saldo)}.`];
  const doel = BELONINGEN[kaart.doel];
  if (doel) {
    const nog = Math.max(0, doel.prijs - kaart.saldo);
    regels.push(`Doel: ${doel.naam} voor ${kroketpuntenTekst(doel.prijs)}${nog > 0 ? `, nog ${kroketpuntenTekst(nog)} te gaan` : ', het saldo is genoeg'}.`);
  } else {
    regels.push('U hebt nog geen doel gekozen. Kies er een met `/kroketgod kas doel [naam]`: ' +
      kaart.beloningen.map(b => `${b.naam} (${b.prijs})`).join(', ') + '.');
  }
  if (kaart.inleg.length) regels.push('Inleg: ' + kaart.inleg.map(i => `${i.naam} ${kroketpuntenTekst(i.bedrag)}`).join(', ') + '.');
  if (kaart.laatst) regels.push(`Laatst: ${kaart.laatst}`);
  if (adres) regels.push(`Storten kan in uw wallet-app naar ${adres}.`);
  return regels.join('\n');
}

module.exports = {
  BELONINGEN, LEGE_STAAT, LOG_MAX,
  koppelAanGroepen, kasVan, rijp, stort, kiesDoel, teInwisselen, wisselIn, kasVoorLid, kasTekst,
};
