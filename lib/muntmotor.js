// Kroketpunt 2: de munt-motor. Eén ronde: overboekingen uit MetaMask lezen en keuren, de boekingen van het spel als
// eigen transacties op de keten zetten, alles gelijkzetten, test-ETH regelen en vertellen wat er gebeurde.
//
// Keten en spel worden ingespoten (lib/muntketen.js, of een nagebootste keten in de tests). Tijdens een ronde zitten
// er RPC-aanroepen tussen, en in die tijd kan het spel zijn staat veranderen. Daarom houdt de motor de staat nooit vast
// over een await: lezen gaat via spel.muntStaat() en spel.kasStaat(), schrijven via spel.werkMuntBij(fn) en
// spel.werkKasBij(fn), die fn synchroon op de huidige staat toepassen en meteen bewaren. Van de rij `boekingen`
// haalt de motor alleen aan de voorkant weg; het spel voegt alleen achteraan toe.
//
// De motor gooit nooit. Een fout eindigt netjes: wat al vastlag blijft staan, laatsteRun krijgt de geschoonde reden,
// en de volgende tik probeert het opnieuw. Een overboeking telt nooit twee keer: de sleutel staat in munt.json
// voordat de spelstand verandert (liever één keer niet tellen, dan draait gelijkzetten hem terug, dan dubbel).
'use strict';

const { wijsNummersToe, doelAdres, porties } = require('./munt.js');
const { GOD, MAX_RIJ, naarKeten } = require('./muntboeking.js');
const { keurOverboeking, telOp, vandaagOvergeboekt, sleutel } = require('./muntoverboeking.js');
const verbondskas = require('./verbondskas.js');
const { synchroniseer, voegSyncSamen, schoon } = require('./muntsync.js');
const { wieKrijgt, ruimLog } = require('./muntgas.js');

// Lezen tot 10 blokken (20 seconden op Base) onder de kop: een herschikte keten telt niets dubbel, en een RPC achter een
// load balancer die het lezen naar een node stuurt die een paar blokken achterloopt, slaat geen blok over. Zo'n node
// geeft logs tot zijn eigen kop zonder fout, en laatsteBlok schuift daarna toch door tot `tot`.
const BEVESTIGINGEN = 10;
// Blokken per leesverzoek. sepolia.base.org weigert eth_getLogs over meer dan ongeveer 200 blokken met "413 Payload
// Too Large" (gemeten 16 dec 2026: 201 ging, 250 niet); 100 laat ruimte. Met STUKKEN haalt een ronde 1000 blokken
// in, ruim 30 minuten keten, terwijl er per ronde van 20 s maar 10 bijkomen.
const STUK = 100;
const STUKKEN = 10;              // leesverzoeken per ronde; de rest volgt de volgende ronde
const MAX_LOG = 500;             // regels in `verwerkt` en in `overboekingen`
const MAX_MELDINGEN = 5;         // 'telt niet'-meldingen per lid per dag
const ETH_WACHT_MS = 10 * 60_000; // ETH-saldi hoogstens elke 10 minuten lezen
const DAG_MS = 86_400_000;
const NUL = '0x' + '0'.repeat(40);

const zelfde = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();
const isNul = (a) => !a || zelfde(a, NUL);
const isKas = (partij) => /^kas:\d+$/.test(String(partij));
const metRegel = (lijst, regel, max) => [...(Array.isArray(lijst) ? lijst : []), regel].slice(-max);
const leegGebeurd = (runs) => ({ lidLid: 0, aanGod: 0, vanGod: 0, metamask: 0, teruggedraaid: 0, faucet: 0, runs });

function instellingen(spel) {
  const i = typeof spel.instellingen === 'function' ? spel.instellingen() : spel.instellingen;
  return i || {};
}

// Een melding is bijzaak: een fout daarin (ook een afgewezen belofte) mag de ronde nooit raken.
function meld(spel, userId, geval, gegevens) {
  try {
    const p = spel.meld(userId, geval, gegevens);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* genegeerd */ }
}

// ── Wie hoort bij een adres ─────────────────────────────────────────────────────────────────────────

/** Het lid waarvan dit adres de huidige eigen wallet is. */
function lidVanEigen(staat, adres) {
  const gevonden = Object.entries(staat.leden || {}).find(([, lid]) => lid && zelfde(lid.eigen, adres));
  return gevonden ? gevonden[0] : null;
}

/** Het lid waarvan dit adres nu het doeladres is: de eigen wallet, of anders de botwallet. */
function lidVanAdres(staat, adres, ledenAdres) {
  return Object.keys(staat.leden || {}).find((id) => zelfde(doelAdres(staat, id, ledenAdres), adres)) || null;
}

function kasVanAdres(kasStaat, adres, kasAdres) {
  const kas = Object.values((kasStaat && kasStaat.kassen) || {}).find((k) => zelfde(kasAdres(k.nummer), adres));
  return kas ? { nummer: kas.nummer, leden: [...(kas.leden || [])] } : null;
}

function bondgenoten(groepen, id) {
  const groep = (groepen || []).find((g) => g.includes(id));
  return groep ? groep.filter((x) => x !== id) : [];
}

// ── Stap 1: overboekingen uit MetaMask ──────────────────────────────────────────────────────────────

async function leesOverboekingen(r) {
  const { keten, spel } = r;
  const tot = (await keten.blokNummer()) - BEVESTIGINGEN;
  if (!Number.isInteger(spel.muntStaat().laatsteBlok)) {
    // Eerste ronde: vanaf hier lezen; wat ervoor gebeurde hoort niet bij deze versie.
    spel.werkMuntBij((h) => ({ ...h, laatsteBlok: tot }));
    return;
  }
  const afzenders = new Map();
  for (let i = 0; i < STUKKEN; i++) {
    const vanBlok = spel.muntStaat().laatsteBlok + 1;
    if (vanBlok > tot) return;
    const totBlok = Math.min(vanBlok + STUK - 1, tot);
    const lijst = await keten.overboekingen(vanBlok, totBlok);
    for (const o of lijst) await verwerk(r, { ...o, bedrag: Number(o.bedrag) }, afzenders);
    spel.werkMuntBij((h) => ({ ...h, laatsteBlok: totBlok }));
  }
}

async function verwerk(r, o, afzenders) {
  const { keten, spel } = r;
  // De lijst komt op volgorde: alles in eerdere blokken is af. Dat ligt vast vóór de volgende await, zodat een
  // herstart die blokken niet opnieuw leest, ook niet als hun sleutels al uit `verwerkt` zijn gevallen.
  if (o.blok - 1 > spel.muntStaat().laatsteBlok) {
    spel.werkMuntBij((h) => ({ ...h, laatsteBlok: Math.max(h.laatsteBlok, o.blok - 1) }));
  }
  // Eerst wat zonder RPC kan: bedrag 0, het nuladres (bijmaken en verbranden door de bot), al verwerkt, of een
  // afzender die geen huidige eigen wallet van een lid is.
  if (!(o.bedrag > 0) || isNul(o.van) || isNul(o.naar)) return;
  const k = sleutel(o);
  const staat = spel.muntStaat();
  if ((staat.verwerkt || []).includes(k)) return;
  if (!lidVanEigen(staat, o.van)) return;
  // Wat de bot zelf boekte (boek, bijvoorbeeld een roof tussen twee eigen wallets) is geen overboeking uit MetaMask.
  if (!afzenders.has(o.txHash)) afzenders.set(o.txHash, await keten.txAfzender(o.txHash));
  if (zelfde(afzenders.get(o.txHash), keten.botAdres)) return;
  pasToe(r, o, k);
}

// Keuren en toepassen, volledig synchroon: geen await tussen vastleggen en de spelverandering.
function pasToe(r, o, k) {
  const { spel, nu, ledenAdres, kasAdres, gebeurd } = r;
  const staat = spel.muntStaat();
  if ((staat.verwerkt || []).includes(k)) return;
  const kasStaat = spel.kasStaat();
  const inst = instellingen(spel);
  const dag = spel.dag(nu);
  const scores = spel.scores();
  const groepen = spel.groepen();
  const ctx = {
    aan: !!inst.aan,
    overboekenAan: !!inst.overboekenAan,
    alliantiesActief: !!spel.alliantiesActief(),
    lidVanEigen: (a) => lidVanEigen(staat, a),
    lidVanAdres: (a) => lidVanAdres(staat, a, ledenAdres),
    kasVanAdres: (a) => kasVanAdres(kasStaat, a, kasAdres),
    bondgenoten: (id) => bondgenoten(groepen, id),
    rijp: (a, b) => verbondskas.rijp(kasStaat, a, b, nu),
    verbannen: (id) => !!spel.verbannen(id),
    score: (id) => Number(scores[id]) || 0,
    vandaag: (id) => vandaagOvergeboekt(staat.overgeboekt, dag, id),
  };
  const u = keurOverboeking(o, ctx);
  if (u.negeer) return;

  const van = u.van;
  const vandaag = ctx.vandaag(van);
  const score = ctx.score(van);
  let naar;
  if (u.telt) naar = u.kas !== null ? `kas:${u.kas}` : u.naar;
  else {
    const kas = ctx.kasVanAdres(o.naar);
    naar = kas ? `kas:${kas.nummer}` : ctx.lidVanAdres(o.naar);
  }
  const melden = !u.telt && (((staat.meldingen || {})[dag] || {})[van] || 0) < MAX_MELDINGEN;
  const regel = { tijd: new Date(nu).toISOString(), van, naar: naar || null, bedrag: o.bedrag, telt: u.telt, reden: u.telt ? null : u.reden, txHash: o.txHash };

  // Eerst vastleggen (sleutel, daggrens, log), dán het spel.
  spel.werkMuntBij((h) => ({
    ...h,
    verwerkt: metRegel(h.verwerkt, k, MAX_LOG),
    overboekingen: metRegel(h.overboekingen, regel, MAX_LOG),
    ...(u.telt ? { overgeboekt: telOp(h.overgeboekt, dag, van, o.bedrag) } : {}),
    ...(melden ? { meldingen: telOp(h.meldingen, dag, van, 1) } : {}),
  }));

  if (!u.telt) {
    gebeurd.teruggedraaid += o.bedrag;
    if (melden) meld(spel, van, 'munt-teruggedraaid', { reden: u.reden, bedrag: o.bedrag, vandaag, score });
    return;
  }
  if (u.kas !== null) {
    spel.haalAfKaal(van, o.bedrag);
    spel.werkKasBij((ks) => verbondskas.stort(ks, u.kas, van, o.bedrag, nu));
    if (typeof spel.naStorting === 'function') spel.naStorting(u.kas);
  } else {
    spel.verplaatsKaal(van, u.naar, o.bedrag);
    meld(spel, u.naar, 'munt-ontvangen', { van, bedrag: o.bedrag });
  }
  gebeurd.metamask += o.bedrag;
}

// ── Stap 2: boekingen naar de keten ─────────────────────────────────────────────────────────────────

function telSoort(gebeurd, b, adresVan) {
  if (!naarKeten([b], adresVan).van.length) return; // viel weg, staat niet op de keten
  if (b.van === GOD) gebeurd.vanGod += b.bedrag;
  else if (b.naar === GOD) gebeurd.aanGod += b.bedrag;
  else if (!isKas(b.van) && !isKas(b.naar)) gebeurd.lidLid += b.bedrag;
}

async function boekingenNaarKeten(r) {
  const { keten, spel, ledenAdres, kasAdres, gebeurd } = r;
  const ids = Object.keys(spel.scores());
  spel.werkMuntBij((h) => wijsNummersToe({ ...h, leden: h.leden || {}, volgendNummer: h.volgendNummer || 0 }, ids));
  const rij = [...(spel.muntStaat().boekingen || [])];
  // Een volle rij betekent dat het spel er boekingen uit liet vallen (R7); gelijkzetten vangt de saldi op.
  if (rij.length >= MAX_RIJ) r.rijVol = true;
  for (const portie of porties(rij)) {
    // Eerst uit de rij, dan boeken: mislukt het, dan liever een losse transactie missen dan hem dubbel boeken.
    spel.werkMuntBij((h) => ({ ...h, boekingen: (h.boekingen || []).slice(portie.length) }));
    const staat = spel.muntStaat();
    const adresVan = (partij) => {
      if (partij === GOD) return keten.botAdres;
      if (isKas(partij)) return kasAdres(Number(String(partij).slice(4)));
      return doelAdres(staat, partij, ledenAdres);
    };
    const regels = naarKeten(portie, adresVan);
    if (!regels.van.length) continue;
    await keten.boek(regels.van, regels.naar, regels.bedrag);
    for (const b of portie) telSoort(gebeurd, b, adresVan);
  }
}

// ── Stap 3: gelijkzetten ────────────────────────────────────────────────────────────────────────────

async function gelijkzetten(r) {
  const { keten, spel, nu, ledenAdres, kasAdres } = r;
  const staat = spel.muntStaat();
  const week = spel.week();
  // Eerste ronde van een nieuwe week: wat de Kroket God over heeft, verbrandt ook.
  const godNaarNul = staat.laatsteWeek != null && week !== staat.laatsteWeek;
  const kassen = Object.values((spel.kasStaat() || {}).kassen || {})
    .map((k) => ({ nummer: k.nummer, adres: kasAdres(k.nummer), saldo: k.saldo || 0 }));
  // Tot laatsteBlok las de motor de overboekingen; wat erna kwam, mag gelijkzetten niet terugdraaien (lib/muntsync.js).
  const u = await synchroniseer({ keten, staat, ledenScores: spel.scores(), ledenAdres, kassen, godNaarNul, nu, blok: staat.laatsteBlok });
  spel.werkMuntBij((h) => {
    const samen = voegSyncSamen(h, u.staat);
    return u.status === 'klaar' ? { ...samen, laatsteWeek: week } : samen;
  });
  if (u.status === 'fout') throw new Error(u.reden || 'gelijkzetten mislukt');
  return u.status === 'overgeslagen' ? 'openstaand' : null;
}

// ── Stap 4: test-ETH ────────────────────────────────────────────────────────────────────────────────

function nieuwGekoppeld(lid, nu) {
  const op = typeof lid.gekoppeldOp === 'number' ? lid.gekoppeldOp : Date.parse(lid.gekoppeldOp);
  return Number.isFinite(op) && nu - op < DAG_MS;
}

function eigenLeden(spel) {
  const staat = spel.muntStaat();
  return Object.keys(spel.scores())
    .map((id) => [id, (staat.leden || {})[id]])
    .filter(([, lid]) => lid && lid.eigen);
}

async function testEth(r) {
  const { keten, spel, nu, gebeurd } = r;
  // De stand (bot en gekoppelde wallets) ook met de kraan uit: de kaart en het dashboard lezen hem.
  // Hoogstens elke 10 minuten, en alleen dan vraagt de bot test-ETH aan; zo blijft één mislukte aanvraag één per 10 minuten.
  const op = spel.muntStaat().ethStandOp;
  if (Number.isFinite(op) && nu - op < ETH_WACHT_MS) return;
  const adressen = [...new Set([keten.botAdres, ...eigenLeden(spel).map(([, lid]) => lid.eigen)])];
  const stand = {};
  for (const a of adressen) stand[a] = Number(await keten.ethSaldo(a));
  spel.werkMuntBij((h) => ({ ...h, ethStand: stand, ethStandOp: nu }));

  if (!instellingen(spel).faucetAan || typeof spel.faucet !== 'function') return;
  const regels = wieKrijgt({
    bot: { adres: keten.botAdres, eth: stand[keten.botAdres] },
    leden: eigenLeden(spel).map(([id, lid]) => ({ id, adres: lid.eigen, eth: stand[lid.eigen], nieuwGekoppeld: nieuwGekoppeld(lid, nu) })),
    log: spel.muntStaat().gaslog || [],
    nu,
  });
  for (const regel of regels) {
    const uitkomst = await spel.faucet(regel.adres);
    if (!uitkomst || !uitkomst.ok) continue;
    spel.werkMuntBij((h) => ({ ...h, gaslog: [...(h.gaslog || []), { ts: nu, wie: regel.wie, adres: regel.adres }] }));
    gebeurd.faucet += 1;
    if (regel.wie !== 'bot') meld(spel, regel.wie, 'munt-testeth', {});
  }
  spel.werkMuntBij((h) => ({ ...h, gaslog: ruimLog(h.gaslog, nu) }));
}

// ── De ronde ────────────────────────────────────────────────────────────────────────────────────────

// Getallen voor de historie (R15): ETH van de bot en het gas-saldo van de laatste synchronisatie, als Number.
function standVan(spel, botAdres) {
  try {
    const s = spel.muntStaat();
    const getal = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
    return { botEth: getal((s.ethStand || {})[botAdres]), gas: getal(s.laatsteSync && s.laatsteSync.gas) };
  } catch { return { botEth: null, gas: null }; }
}

/**
 * Eén ronde. Geeft { status: 'klaar' | 'fout' | 'uit' | 'geen-contract', reden, gebeurd, rijVol, stand }.
 * opties = { ledenAdres, kasAdres } (kasAdres valt terug op ledenAdres.kasAdres).
 */
async function draaiRonde({ keten, spel, nu = Date.now(), opties = {} } = {}) {
  const tijd = new Date(nu).toISOString();
  const r = { keten, spel, nu, gebeurd: leegGebeurd(1), rijVol: false };
  const einde = (status, reden) => {
    const run = { tijd, status, reden, ...(r.rijVol ? { rijVol: true } : {}) };
    try { spel.werkMuntBij((h) => ({ ...h, laatsteRun: run })); } catch { /* bewaren mislukt: de uitkomst zegt het toch */ }
    return { status, reden, gebeurd: r.gebeurd, rijVol: r.rijVol, stand: standVan(spel, keten && keten.botAdres) };
  };
  try {
    if (!instellingen(spel).aan) return { status: 'uit', reden: null, gebeurd: leegGebeurd(0), rijVol: false };
    if (!spel.muntStaat().contract) return { status: 'geen-contract', reden: null, gebeurd: leegGebeurd(0), rijVol: false };
    r.ledenAdres = opties.ledenAdres;
    r.kasAdres = opties.kasAdres || opties.ledenAdres.kasAdres;

    await leesOverboekingen(r);
    // Staat er nog een transactie van de bot open, dan wachten boeken, gelijkzetten en test-ETH op de volgende ronde.
    if (await keten.heeftOpenstaand()) return einde('klaar', 'openstaand');

    let fout = null;
    let reden = null;
    try {
      await boekingenNaarKeten(r);
      reden = await gelijkzetten(r);
    } catch (e) { fout = e; }
    // Test-ETH ook na een mislukte boeking: zonder ETH faalt boeken elke ronde, en dan moet juist de kraan open.
    try { await testEth(r); } catch (e) { fout = fout || e; }
    if (fout) throw fout;
    return einde('klaar', reden);
  } catch (e) {
    return einde('fout', schoon(e));
  }
}

module.exports = { draaiRonde, BEVESTIGINGEN, STUK, STUKKEN, MAX_LOG, MAX_MELDINGEN, ETH_WACHT_MS };
