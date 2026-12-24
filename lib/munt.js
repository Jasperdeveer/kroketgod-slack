// Kroketpunt (KROK): de kroketpunten als memecoin op het testnetwerk van Base.
// Pure logica en ALLE ledenteksten op één plek (geen netwerk, geen bestanden).
// Taalregels: "1 kroketpunt", "2 kroketpunten" via kroketpuntenTekst; leden worden aangesproken met u/uw;
// het symbool KROK heeft geen meervoud. Netwerkcode staat in lib/muntketen.js, de nachtrun in lib/muntsync.js.
'use strict';

const { getAddress } = require('ethers');

const NETWERK = Object.freeze({
  naam: 'Base Sepolia',
  id: 84532,
  rpc: 'https://sepolia.base.org',
  verkenner: 'https://sepolia.basescan.org',
  valuta: 'ETH',
});
const MUNT = Object.freeze({ naam: 'Kroketpunt', symbool: 'KROK', decimalen: 0 });
const TITEL = `${MUNT.naam} (${MUNT.symbool})`;
const PORTIE = 50;
const SYNC_TIJD = '05:10';

// Vorm van munt.json. leden[userId] = { nummer, eigen }; laatsteSync alleen na een volledig bevestigde run,
// laatsteRun na elke run (voor het dashboard).
const LEGE_STAAT = Object.freeze({ contract: null, eigenaar: null, volgendNummer: 0, leden: Object.freeze({}), laatsteSync: null, laatsteRun: null });

const NUL_ADRES = '0x' + '0'.repeat(40);

function kroketpuntenTekst(n) {
  return `${n} ${Math.abs(n) === 1 ? 'kroketpunt' : 'kroketpunten'}`;
}

/** Geldig EVM-adres in checksum-vorm, of null. Alleen kleine (of alleen grote) letters mag; gemengd moet kloppen. */
function normaliseerAdres(tekst) {
  if (typeof tekst !== 'string') return null;
  const t = tekst.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(t)) return null;
  try { return getAddress(t); } catch { return null; }
}

const zelfde = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Geeft elk lid zonder nummer het volgende nummer. Nummers worden nooit hergebruikt. */
function wijsNummersToe(staat, ledenIds) {
  const nieuw = ledenIds.filter((id) => !staat.leden[id]);
  if (!nieuw.length) return staat;
  const leden = { ...staat.leden };
  let volgend = staat.volgendNummer;
  for (const id of nieuw) leden[id] = { nummer: volgend++, eigen: null };
  return { ...staat, leden, volgendNummer: volgend };
}

function doelAdres(staat, userId, ledenAdres) {
  const lid = staat.leden[userId];
  if (!lid) return null;
  return lid.eigen || ledenAdres(lid.nummer);
}

function toetsKoppeling(staat, userId, tekst, { botAdres, contractAdres, ledenAdres, kasAdressen = [] } = {}) {
  const adres = normaliseerAdres(tekst);
  if (!adres) return { fout: 'ongeldig' };
  if (adres === NUL_ADRES) return { fout: 'nuladres' };
  const eigenLid = staat.leden[userId];
  if (eigenLid && zelfde(eigenLid.eigen, adres)) return { fout: 'zelfde' };
  if (zelfde(botAdres, adres)) return { fout: 'bot' };
  if (zelfde(contractAdres, adres)) return { fout: 'contract' };
  if (kasAdressen.some((k) => zelfde(k, adres))) return { fout: 'kas' };
  for (const [id, lid] of Object.entries(staat.leden)) {
    if (typeof ledenAdres === 'function' && zelfde(ledenAdres(lid.nummer), adres)) return { fout: 'botwallet' };
    if (id !== userId && zelfde(lid.eigen, adres)) return { fout: 'bezet' };
  }
  return { adres };
}

/**
 * Welke adressen op de keten een ander saldo moeten krijgen. Doel per lid = score (≥ 0, naar beneden afgerond)
 * op zijn doeladres; elke andere houder (oude botwallet, oud eigen adres, oud-lid, vreemd adres) → 0.
 * Leden zonder nummer slaat het over (de nachtrun wijst eerst nummers toe).
 */
function maakPlan({ staat, ledenScores, ledenAdres, houders = [], ketenSaldi = {}, kassen = [], godAdres = null, godNaarNul = false }) {
  const doel = new Map(); // kleine letters → { adres, saldo }
  for (const [id, score] of Object.entries(ledenScores)) {
    const adres = doelAdres(staat, id, ledenAdres);
    if (!adres) continue;
    doel.set(adres.toLowerCase(), { adres, saldo: Math.max(0, Math.floor(Number(score) || 0)) });
  }
  // Verbondskassen zijn doelen zoals leden; een lidadres gaat voor.
  for (const k of kassen) {
    if (!k || !k.adres || doel.has(k.adres.toLowerCase())) continue;
    doel.set(k.adres.toLowerCase(), { adres: k.adres, saldo: Math.max(0, Math.floor(Number(k.saldo) || 0)) });
  }
  // De Kroket God houdt zijn saldo (verliezen komen als echte overboekingen binnen); alleen bij de
  // wekelijkse reset gaat hij terug naar 0.
  const god = godAdres ? godAdres.toLowerCase() : null;
  if (god && godNaarNul && !doel.has(god)) doel.set(god, { adres: godAdres, saldo: 0 });
  for (const h of houders) {
    const sleutel = h.toLowerCase();
    if (sleutel === god || doel.has(sleutel)) continue;
    doel.set(sleutel, { adres: h, saldo: 0 });
  }
  const keten = new Map(Object.entries(ketenSaldi).map(([a, s]) => [a.toLowerCase(), Number(s) || 0]));
  return [...doel.values()].filter(({ adres, saldo }) => (keten.get(adres.toLowerCase()) || 0) !== saldo);
}

function porties(lijst, grootte = PORTIE) {
  const uit = [];
  for (let i = 0; i < lijst.length; i += grootte) uit.push(lijst.slice(i, i + grootte));
  return uit;
}

const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
function tijdstip(iso) {
  const delen = Object.fromEntries(new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${Number(delen.day)} ${MAANDEN[Number(delen.month) - 1]}, ${delen.hour}:${delen.minute}`;
}

const NIET_GESLAGEN = 'De munt is nog niet geslagen. Uw kroketpunten staan voorlopig alleen op de ranglijst.';

/** Alles wat één lid over zijn eigen munt mag zien (voor De Tempel en Slack). */
function muntVoorLid(staat, userId, { aan, scoreNu, ledenAdres }) {
  const leeg = { titel: TITEL, adres: null, eigen: false, verkennerUrl: null, gegevens: null, tip: null, contract: null };
  if (!aan) return { ...leeg, status: 'uit', regels: [NIET_GESLAGEN] };
  if (!staat.contract || typeof ledenAdres !== 'function') return { ...leeg, status: 'geen-contract', regels: [NIET_GESLAGEN] };
  // Het contract gaat mee voor de knop "Zet KROK in MetaMask" in De Tempel (app/krok.html).
  const basis = { ...leeg, contract: staat.contract };

  const lid = staat.leden[userId];
  const sync = staat.laatsteSync;
  const opKeten = sync && sync.perLid && Number.isInteger(sync.perLid[userId]) ? sync.perLid[userId] : null;
  const regels = [];
  if (opKeten === null) {
    regels.push(`Uw kroketpunten staan nog niet op de blockchain. De Kroket God zet ze er binnen een minuut op.`);
  } else {
    regels.push(`Op de blockchain: ${kroketpuntenTekst(opKeten)} (stand van ${tijdstip(sync.tijd)}).`);
    const nu = Math.max(0, Math.floor(Number(scoreNu) || 0));
    if (nu !== opKeten) regels.push(`Op de ranglijst hebt u nu ${kroketpuntenTekst(nu)}. De blockchain volgt binnen een minuut.`);
  }
  if (!lid) return { ...basis, status: 'actief', regels };

  const eigen = !!lid.eigen;
  const adres = eigen ? lid.eigen : ledenAdres(lid.nummer);
  // Waar de laatste run het saldo heeft neergezet. Een oude stand zonder adressen telt als 'al op de goede plek'.
  const vorig = opKeten !== null && sync.adressen ? sync.adressen[userId] : null;
  if (opKeten === null) {
    regels.push(eigen
      ? 'Ze komen in uw eigen wallet.'
      : 'Ze komen in uw botwallet: die bewaart de Kroket God voor u. Koppel uw eigen wallet om ze in een wallet-app zoals MetaMask te zien en over te boeken.');
  } else if (vorig && !zelfde(vorig, adres)) {
    const wasBot = zelfde(vorig, ledenAdres(lid.nummer));
    regels.push(wasBot
      ? `Dit saldo staat nog in uw botwallet. Binnen een minuut zet de Kroket God het over naar uw eigen wallet.`
      : eigen
        ? `Dit saldo staat nog in uw vorige wallet. Binnen een minuut zet de Kroket God het over naar uw nieuwe wallet.`
        : `Dit saldo staat nog in uw eigen wallet. Binnen een minuut zet de Kroket God het terug in uw botwallet.`);
  } else {
    regels.push(eigen
      ? 'Dit saldo staat in uw eigen wallet.'
      : 'Dit saldo staat in uw botwallet: die bewaart de Kroket God voor u. Koppel uw eigen wallet om het in een wallet-app zoals MetaMask te zien en over te boeken.');
  }
  return {
    ...basis,
    status: 'actief',
    regels,
    adres,
    eigen,
    verkennerUrl: `${NETWERK.verkenner}/token/${staat.contract}?a=${adres}`,
    gegevens: eigen ? [
      { label: 'Netwerknaam', waarde: NETWERK.naam },
      { label: 'RPC-URL', waarde: NETWERK.rpc },
      { label: 'Netwerknummer (chain ID)', waarde: String(NETWERK.id) },
      { label: 'Valuta', waarde: NETWERK.valuta },
      { label: 'Blokverkenner', waarde: NETWERK.verkenner },
      { label: 'Contractadres van de munt', waarde: staat.contract },
      { label: 'Symbool', waarde: MUNT.symbool },
      { label: 'Decimalen', waarde: String(MUNT.decimalen) },
    ] : null,
    tip: eigen ? 'Tip: gebruik hiervoor een nieuwe, aparte wallet. Anders kan iemand uw adres aan uw andere crypto koppelen.' : null,
  };
}

/** Slack-tekst (mrkdwn) voor /kroketgod wallet, uit hetzelfde object als De Tempel. */
function walletTekst(info) {
  const regels = [`*🪙 ${info.titel}*`, ...info.regels];
  if (info.status !== 'actief' || !info.adres) return regels.join('\n');
  regels.push('', `${info.eigen ? 'Uw eigen wallet' : 'Uw botwallet'}: \`${info.adres}\``, `<${info.verkennerUrl}|Bekijk op de blockchain>`);
  if (info.eigen) {
    regels.push('', '*Zo zet u KROK in uw wallet-app:* voeg dit netwerk toe en importeer daarna de munt.');
    for (const g of info.gegevens) regels.push(`${g.label}: \`${g.waarde}\``);
    regels.push('', info.tip, 'Terug naar uw botwallet: `/kroketgod wallet ontkoppel`');
  } else {
    regels.push('', 'Eigen wallet koppelen: `/kroketgod wallet koppel [adres]`');
  }
  return regels.join('\n');
}

const KOPPEL_FOUTEN = {
  ongeldig: 'Dat is geen geldig wallet-adres. Een adres begint met 0x en heeft daarna 40 tekens. Kopieer het uit uw wallet-app en plak het hier.',
  nuladres: 'Het nuladres is van niemand. Plak het adres van uw eigen wallet.',
  contract: 'Dat is het contractadres van de munt zelf, niet uw wallet.',
  bot: 'Dat is de wallet van de Kroket God zelf. Die blijft van hem.',
  botwallet: 'Dat is een botwallet van het genootschap. Plak het adres van uw eigen wallet.',
  bezet: 'Dat adres hoort al bij een ander lid. Elk adres hoort bij één lid.',
  zelfde: 'Dat adres is al aan u gekoppeld.',
  kas: 'Dat is het adres van een verbondskas. Koppel uw eigen wallet.',
  uit: 'De munt is nog niet geslagen. Koppelen kan zodra de Kroket God hem heeft geslagen.',
};

function koppelTekst(uitkomst) {
  if (uitkomst && uitkomst.adres) {
    return `Gekoppeld: \`${uitkomst.adres}\`. Binnen een minuut zet de Kroket God uw kroketpunten op dit adres en gaat uw botwallet naar 0.`;
  }
  return KOPPEL_FOUTEN[uitkomst && uitkomst.fout] || KOPPEL_FOUTEN.ongeldig;
}

function ontkoppelTekst(uitkomst) {
  if (uitkomst && uitkomst.ok) return `Ontkoppeld. Binnen een minuut staan uw kroketpunten weer in uw botwallet.`;
  if (uitkomst && uitkomst.fout === 'uit') return KOPPEL_FOUTEN.uit;
  return 'U had geen eigen wallet gekoppeld. Uw kroketpunten staan al in uw botwallet.';
}

const GEEN_LID = 'Alleen leden van het genootschap hebben een wallet. Meld u eerst aan bij de Kroket God.';
const WALLET_GEBRUIK = 'Gebruik: `/kroketgod wallet` (uw saldo en adres), `/kroketgod wallet koppel [adres]` (uw eigen wallet) of `/kroketgod wallet ontkoppel` (terug naar uw botwallet).';

const OVERBOEK_MELDINGEN = {
  uit: 'Overboeken staat nu uit.',
  botwallet: 'Koppel uw eigen wallet om over te boeken. Ontvangen kan altijd.',
  faucet: 'De Kroket God stuurt u test-ETH om over te boeken. Dat duurt een paar minuten.',
  zonderFaucet: 'Overboeken kan zodra de Kroket God test-ETH heeft.',
};
const CONTRACT_TEKST = 'Ziet u in uw wallet-app een tweede KROK? Die is nep en telt niet.';
const NIEUWE_KROK_TEKST = 'KROK heeft een nieuw contract. Voeg KROK opnieuw toe in uw wallet-app met dit adres.';
const NIEUWE_KROK_MS = 14 * 86_400_000;

/** Kaartgegevens "Overboeken" voor De Tempel. null zonder verbond of als de munt uit staat. */
function overboekVoorLid({ aan, overboekenAan, eigen, ethOk, faucetAan, vandaag, bondgenoten = [], kasAdres = null, contract = null, nieuweKrok = false } = {}) {
  if (!bondgenoten.length && !kasAdres) return null;
  if (!aan) return null;
  const { DAGGRENS } = require('./muntoverboeking'); // pas hier: muntoverboeking haalt zelf munt.js binnen
  let melding = null;
  if (!overboekenAan) melding = OVERBOEK_MELDINGEN.uit;
  else if (!eigen) melding = OVERBOEK_MELDINGEN.botwallet;
  else if (!ethOk) melding = faucetAan ? OVERBOEK_MELDINGEN.faucet : OVERBOEK_MELDINGEN.zonderFaucet;
  return {
    kan: melding === null,
    melding,
    vandaagNog: Math.max(0, DAGGRENS - (Number(vandaag) || 0)),
    adressen: bondgenoten.filter((b) => b && b.adres).map((b) => ({ naam: b.naam, adres: b.adres })),
    kasAdres,
    contract,
    contractTekst: CONTRACT_TEKST,
    nieuweKrok: !!nieuweKrok,
    nieuweKrokTekst: nieuweKrok ? NIEUWE_KROK_TEKST : null,
  };
}

/** Moet dit lid KROK opnieuw toevoegen in MetaMask? Veertien dagen na de overstap naar een nieuw contract. */
function nieuweKrokVoorLid(staat, userId, nu) {
  if (!staat || !staat.vorigContract || !staat.overstapOp) return false;
  const lid = staat.leden && staat.leden[userId];
  if (!lid || !lid.eigen) return false;
  const op = typeof staat.overstapOp === 'number' ? staat.overstapOp : Date.parse(staat.overstapOp);
  if (!Number.isFinite(op) || nu - op >= NIEUWE_KROK_MS) return false;
  return !zelfde(lid.kroketVoorContract, staat.contract);
}

const meervoud = (n, een, veel) => `${n} ${n === 1 ? een : veel}`;

/** Uitkomst van een synchronisatie, voor het dashboard en de serverlog (geen ledentekst, wel correct Nederlands). */
function syncTekst(u) {
  const txs = (u && Array.isArray(u.txs)) ? u.txs.length : 0;
  switch (u && u.status) {
    case 'klaar':
      return u.wijzigingen > 0
        ? `Synchronisatie klaar: ${meervoud(u.wijzigingen, 'adres', 'adressen')} bijgewerkt in ${meervoud(txs, 'transactie', 'transacties')}.`
        : 'Synchronisatie klaar: alles stond al goed.';
    case 'overgeslagen':
      return 'Overgeslagen: er staat nog een transactie van de bot open. Bij de volgende synchronisatie probeert de bot het opnieuw.';
    case 'fout': {
      if (u.reden === 'geen-eigenaar') return 'Mislukt: de bot is niet de eigenaar van dit contract. Rol een nieuw contract uit.';
      const deels = txs ? ` (wel gelukt: ${meervoud(txs, 'transactie', 'transacties')})` : '';
      return `Mislukt: ${u.reden || 'onbekende fout'}${deels}. Bij de volgende synchronisatie probeert de bot het opnieuw; het spel merkt er niets van.`;
    }
    case 'bezig':
      return 'Er loopt al een synchronisatie.';
    case 'uit':
      return 'KROK staat uit; er is niets gesynchroniseerd.';
    default:
      return 'Nog niet mogelijk: er is geen zaadzin of nog geen contract.';
  }
}

// Wat een ronde van de munt-motor (lib/muntmotor.js) deed, in één zin voor het dashboard en de log. u is de uitkomst
// van draaiRonde, aangevuld door index.js met txs (het aantal transacties van gelijkzetten) en reeks (hoeveel rondes
// op rij dezelfde fout gaven). Bedragen zijn kroketpunten; test-ETH telt in aanvragen.
function rondeTekst(u) {
  const g = (u && u.gebeurd) || {};
  const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  switch (u && u.status) {
    case 'klaar': {
      const delen = [];
      const geboekt = n(g.lidLid) + n(g.aanGod) + n(g.vanGod);
      if (geboekt) delen.push(`${kroketpuntenTekst(geboekt)} geboekt`);
      if (n(g.metamask)) delen.push(`${kroketpuntenTekst(n(g.metamask))} overgeboekt in MetaMask`);
      if (n(g.teruggedraaid)) delen.push(`${kroketpuntenTekst(n(g.teruggedraaid))} teruggedraaid`);
      if (n(u.txs)) delen.push(`gelijkgezet in ${meervoud(n(u.txs), 'transactie', 'transacties')}`);
      if (n(g.faucet)) delen.push(`test-ETH ${n(g.faucet)} keer aangevraagd`);
      // Een openstaande transactie van de bot: overboekingen uit MetaMask zijn verwerkt, de rest wacht.
      if (u.reden === 'openstaand') {
        return delen.length ? `Ronde klaar: ${delen.join(', ')}; boeken en gelijkzetten wachten nog op een transactie van de bot.` : syncTekst({ status: 'overgeslagen' });
      }
      return delen.length ? `Ronde klaar: ${delen.join(', ')}.` : 'Ronde klaar: alles stond al goed.';
    }
    case 'fout':
      if (n(u.reeks) >= 3) {
        return `Mislukt: ${u.reden || 'onbekende fout'}, al ${u.reeks} rondes op rij. De bot probeert het elke ronde opnieuw; het spel merkt er niets van.`;
      }
      return syncTekst({ status: 'fout', reden: u.reden, txs: [] });
    case 'bezig':
      return syncTekst({ status: 'bezig' });
    case 'uit':
      return 'Overgeslagen: KROK staat uit.';
    default:
      return syncTekst({ status: 'geen-keten' });
  }
}

module.exports = {
  GEEN_LID, WALLET_GEBRUIK, syncTekst, rondeTekst,
  NETWERK, MUNT, TITEL, PORTIE, SYNC_TIJD, LEGE_STAAT, NUL_ADRES,
  kroketpuntenTekst, normaliseerAdres, wijsNummersToe, doelAdres, toetsKoppeling,
  maakPlan, porties, tijdstip, muntVoorLid, walletTekst, koppelTekst, ontkoppelTekst,
  overboekVoorLid, nieuweKrokVoorLid,
};
