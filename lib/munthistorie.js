// Kroketpunt: dagelijkse momentopnamen en tellers voor de grafieken op het dashboard. Puur: dagen zijn
// 'YYYY-MM-DD'-teksten van de aanroeper, invoer wordt nooit aangepast, hoogstens 90 dagen blijven bewaard.
'use strict';

const BEWAAR_DAGEN = 90;
const MS_DAG = 86_400_000;
const SOORTEN = ['lidLid', 'aanGod', 'vanGod', 'metamask', 'teruggedraaid'];

function snoei(h) {
  const dagen = Object.keys(h).sort();
  if (dagen.length <= BEWAAR_DAGEN) return h;
  return Object.fromEntries(dagen.slice(-BEWAAR_DAGEN).map((d) => [d, h[d]]));
}

/** Bewaart de opname van een dag (vervangt een eerdere van dezelfde dag; tellers blijven staan). */
function legVast(h, dag, opname) {
  const oud = (h || {})[dag] || { tellers: {} };
  return snoei({ ...(h || {}), [dag]: { ...oud, opname, tellers: { ...(oud.tellers || {}) } } });
}

/** Telt n op bij een teller van een dag; veld is bijvoorbeeld 'transacties.lidLid', 'faucet' of 'runs'. */
function telBij(h, dag, veld, n = 1) {
  const oud = (h || {})[dag] || { tellers: {} };
  const tellers = { ...(oud.tellers || {}) };
  tellers[veld] = (tellers[veld] || 0) + n;
  return snoei({ ...(h || {}), [dag]: { ...oud, tellers } });
}

function dagenTerug(vandaag, dagen) {
  const [j, m, d] = vandaag.split('-').map(Number);
  const basis = Date.UTC(j, m - 1, d);
  return Array.from({ length: dagen }, (_, i) => new Date(basis - (dagen - 1 - i) * MS_DAG).toISOString().slice(0, 10));
}

/** De reeksen voor de `dagen` dagen tot en met `vandaag`, oudste eerst; ontbrekende waarden zijn 0. */
function reeksen(h, dagen = 30, vandaag) {
  h = h || {};
  const labels = dagenTerug(vandaag, dagen);
  const opname = (dag) => (h[dag] && h[dag].opname) || null;
  const teller = (dag, veld) => ((h[dag] && h[dag].tellers) || {})[veld] || 0;
  const nummers = [...new Set(labels.flatMap((d) => Object.keys((opname(d) || {}).kassen || {})))];
  return {
    labels,
    omloop: labels.map((d) => (opname(d) || {}).omloop || 0),
    transacties: Object.fromEntries(SOORTEN.map((s) => [s, labels.map((d) => teller(d, `transacties.${s}`))])),
    kassen: Object.fromEntries(nummers.map((n) => [n, labels.map((d) => ((opname(d) || {}).kassen || {})[n] || 0)])),
    botEth: labels.map((d) => (opname(d) || {}).botEth || 0),
    faucet: labels.map((d) => teller(d, 'faucet')),
    runs: labels.map((d) => teller(d, 'runs')),
    gas: labels.map((d) => (opname(d) || {}).gas || 0),
  };
}

module.exports = { legVast, telBij, reeksen, BEWAAR_DAGEN };
