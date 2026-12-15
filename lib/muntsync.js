// Kroketpunt (KROK): de nachtrun. Zet de saldi op de keten gelijk aan de ranglijst, in porties van 50.
// Krijgt de keten ingespoten (lib/muntketen.js of een nepketen in tests). Logt zelf niets; de uitkomst
// bevat alleen geschoonde foutteksten. Het spel merkt nooit iets van een mislukte run.
'use strict';

const { wijsNummersToe, doelAdres, maakPlan, porties } = require('./munt.js');

const VERBORGEN = '[verborgen]';

/** Foutmelding zonder sleutels, hashes of iets dat op een zaadzin lijkt; hooguit 200 tekens. */
function schoon(fout) {
  const ruw = fout && (fout.shortMessage || fout.message || (typeof fout === 'string' ? fout : ''));
  if (!ruw) return 'onbekende fout';
  return String(ruw)
    .replace(/(?:0x)?[0-9a-fA-F]{64}/g, VERBORGEN)
    .replace(/\b(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}\b/g, VERBORGEN)
    .slice(0, 200);
}

const zelfde = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();

async function synchroniseer({ keten, staat, ledenScores, ledenAdres, kassen = [], godNaarNul = false, nu = Date.now() }) {
  const tijd = new Date(nu).toISOString();
  let s = wijsNummersToe(staat, Object.keys(ledenScores));
  const txs = [];
  const einde = (status, { reden = null, wijzigingen = 0 } = {}) => ({
    status, reden, txs, wijzigingen,
    staat: { ...s, laatsteRun: { tijd, status, reden } },
  });

  try {
    if (!zelfde(await keten.eigenaar(), keten.botAdres)) return einde('fout', { reden: 'geen-eigenaar' });
    if (await keten.heeftOpenstaand()) return einde('overgeslagen', { reden: 'openstaand' });

    const houders = await keten.houders();
    const doelen = Object.keys(ledenScores).map((id) => doelAdres(s, id, ledenAdres)).filter(Boolean);
    const kasAdressen = kassen.map((k) => k.adres).filter(Boolean);
    const godAdres = keten.botAdres || null;
    const extra = godNaarNul && godAdres ? [godAdres] : [];
    const teLezen = [...new Map([...doelen, ...kasAdressen, ...extra, ...houders].map((a) => [a.toLowerCase(), a])).values()];
    const ketenSaldi = await keten.saldi(teLezen);
    const plan = maakPlan({ staat: s, ledenScores, ledenAdres, houders, ketenSaldi, kassen, godAdres, godNaarNul });

    for (const portie of porties(plan)) {
      const { hash } = await keten.zetSaldi(portie.map((p) => p.adres), portie.map((p) => p.saldo));
      txs.push(hash);
    }

    const perLid = Object.fromEntries(Object.entries(ledenScores).map(([id, score]) => [id, Math.max(0, Math.floor(Number(score) || 0))]));
    // Op welk adres elk saldo nu staat: koppelt een lid daarna een andere wallet, dan weet de kaart dat het saldo
    // tot de volgende run nog op het oude adres staat.
    const adressen = Object.fromEntries(Object.keys(perLid).map((id) => [id, doelAdres(s, id, ledenAdres)]).filter(([, a]) => a));
    const kasSaldi = Object.fromEntries(kassen.map((k) => [k.nummer, Math.max(0, Math.floor(Number(k.saldo) || 0))]));
    let gas = null;
    try { gas = await keten.gasSaldo(); } catch { gas = (staat.laatsteSync && staat.laatsteSync.gas) || null; }
    s = { ...s, laatsteSync: { tijd, txs: [...txs], perLid, adressen, kassen: kasSaldi, gas } };
    return einde('klaar', { wijzigingen: plan.length });
  } catch (e) {
    return einde('fout', { reden: schoon(e) });
  }
}

/**
 * Bewaart de uitkomst van een run in de staat zoals die NU is: koppelingen die tijdens de run zijn
 * gemaakt blijven staan, nieuwe nummers uit de run komen erbij.
 */
function voegSyncSamen(huidig, uitkomstStaat) {
  return {
    ...huidig,
    leden: { ...uitkomstStaat.leden, ...huidig.leden },
    volgendNummer: Math.max(huidig.volgendNummer || 0, uitkomstStaat.volgendNummer || 0),
    laatsteSync: uitkomstStaat.laatsteSync,
    laatsteRun: uitkomstStaat.laatsteRun,
  };
}

module.exports = { synchroniseer, voegSyncSamen, schoon };
