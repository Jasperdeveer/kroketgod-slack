// Kroketpunt: de gegevens voor de dashboardpagina (dashboard.html, sectie munt; /api/stats → munt).
// Puur: alles komt binnen via de invoer, er wordt niets gelezen of geschreven.
//
// Witte lijst: elk veld wordt hier bij naam gekozen en gekeurd (getal, tijd, adres, hash, bekende tekst). Nooit een
// spread van munt.json, laatsteRun, laatsteSync, een overboekingsregel, een kas of de historie. Zo komt een zaadzin,
// sleutel of JWT die er per ongeluk in staat nooit op het dashboard; de zaadzin en de faucet-sleutel alleen als ja/nee.
// Leden heten bij hun bijnaam, nooit bij hun Slack-id ('onbekend' als het lid er niet meer is).
'use strict';

const { NETWERK } = require('./munt.js');
const { BELONINGEN } = require('./verbondskas.js');
const { schoon } = require('./muntsync.js');
const { GRENZEN } = require('./muntgas.js');
const munthistorie = require('./munthistorie.js');

const DAGEN = 30;              // de grafieken: de laatste 30 dagen
const MAX_OVERBOEKINGEN = 20;  // de tabel: de laatste 20 overboekingen
const GAS_DAGEN = 7;           // dagenGas: het gemiddelde verbruik van de laatste 7 hele dagen
const MS_DAG = 86_400_000;

// De redencodes van lib/muntoverboeking.js, kort voor de eigenaar.
const REDENEN = Object.freeze({
  'geen-bondgenoot': 'geen bondgenoot of eigen kas',
  daggrens: 'daggrens van 10 bereikt',
  'te-weinig': 'te weinig kroketpunten in het spel',
  'te-vroeg': 'nog geen 24 uur bondgenoten',
  pauze: 'verbonden op pauze',
  verbannen: 'verbannen',
  uit: 'overboeken stond uit',
});
const STATUSSEN = ['klaar', 'overgeslagen', 'fout'];

const getal = (x) => (x == null || x === '' || typeof x === 'boolean' || !Number.isFinite(Number(x)) ? null : Number(x));
const tijd = (x) => {
  const ms = typeof x === 'number' ? x : typeof x === 'string' ? Date.parse(x) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};
const adres = (a) => (typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null);
const hash = (h) => (typeof h === 'string' && /^0x[0-9a-fA-F]{64}$/.test(h) ? h : null);
const som = (o) => Object.values(o || {}).reduce((a, b) => a + (getal(b) || 0), 0);
const rond = (x) => Math.round(x * 1e12) / 1e12; // ETH-verschillen zonder drijvende-kommaruis
const vorigeDag = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - MS_DAG).toISOString().slice(0, 10);
const kasNummers = (o) => Object.keys(o || {}).filter((n) => /^\d+$/.test(n));

/**
 * Dagen dat het test-ETH van de bot nog reikt: saldo / gemiddeld verbruik van de laatste GAS_DAGEN hele dagen.
 * `verbruik` loopt gelijk met de grafiekdagen; het laatste element is vandaag (nog niet af) en telt niet mee.
 * Null zonder saldo of zonder gemeten verbruik.
 */
function dagenGas(botEth, verbruik) {
  const gemeten = (verbruik || []).slice(-1 - GAS_DAGEN, -1).filter((v) => v != null);
  const gemiddeld = gemeten.length ? gemeten.reduce((a, b) => a + b, 0) / gemeten.length : 0;
  if (botEth == null || !(gemiddeld > 0)) return null;
  return Math.round((botEth / gemiddeld) * 10) / 10;
}

// De reeksen van lib/munthistorie.js voor de grafieken, met twee verfijningen: een dag zonder momentopname is een
// gat (null), geen 0 (anders lijkt hij op de maandagreset), en vandaag krijgt tot de opname van 23:55 de stand van nu.
// Erbij: `verbruik`, het test-ETH dat de botwallet per dag kwijtraakte (null zonder meting of als er bijgevuld werd).
function grafiekReeksen(historie, vandaag, live) {
  const h = historie && typeof historie === 'object' ? historie : {};
  const r = munthistorie.reeksen(h, DAGEN, vandaag);
  const opname = (d) => (h[d] && h[d].opname && typeof h[d].opname === 'object' ? h[d].opname : null);
  const gemeten = (d, veld, nu) => (opname(d) ? getal(opname(d)[veld]) : d === vandaag ? nu : null);
  const saldo = (d) => (opname(d) ? getal(opname(d).botEth) ?? getal(opname(d).gas) : d === vandaag ? live.botEth : null);
  const liveKassen = live.kassen || {};
  const nummers = [...new Set([...kasNummers(r.kassen), ...(opname(vandaag) ? [] : kasNummers(liveKassen))])].sort((a, b) => a - b);
  return {
    labels: r.labels,
    omloop: r.labels.map((d) => gemeten(d, 'omloop', live.omloop)),
    transacties: Object.fromEntries(Object.entries(r.transacties).map(([s, w]) => [s, w.map((v) => getal(v) || 0)])),
    // Een kas die in de opname van die dag ontbreekt, bestond toen (nog) niet: een gat, geen 0.
    kassen: Object.fromEntries(nummers.map((n) => [n, r.labels.map((d) => {
      if (opname(d)) return getal((opname(d).kassen || {})[n]);
      return d === vandaag && live.kassen ? getal(liveKassen[n]) : null;
    })])),
    botEth: r.labels.map((d) => gemeten(d, 'botEth', live.botEth)),
    faucet: r.faucet.map((v) => getal(v) || 0),
    runs: r.runs.map((v) => getal(v) || 0),
    verbruik: r.labels.map((d) => {
      const voor = saldo(vorigeDag(d)), na = saldo(d);
      return voor != null && na != null && na <= voor ? rond(voor - na) : null;
    }),
  };
}

/**
 * invoer = { staat (munt.json), kasStaat (verbondskas.json), historie (munthistorie.json), leden (members.json),
 *   scores (scores.json), instellingen: { aan, overboekenAan, faucetAan }, botAdres (null zonder zaadzin),
 *   faucetSleutel (ja/nee), bezig, vandaag ('YYYY-MM-DD', Amsterdam), dag (tijd → 'YYYY-MM-DD', Amsterdam) }
 */
function bouwMuntDashboard(invoer = {}) {
  const staat = invoer.staat && typeof invoer.staat === 'object' ? invoer.staat : {};
  const kasStaat = invoer.kasStaat && typeof invoer.kasStaat === 'object' ? invoer.kasStaat : {};
  const leden = invoer.leden && typeof invoer.leden === 'object' ? invoer.leden : {};
  const scores = invoer.scores || {};
  const inst = invoer.instellingen || {};
  const dag = typeof invoer.dag === 'function' ? invoer.dag : (t) => String(t).slice(0, 10);
  const verkenner = NETWERK.verkenner;

  const naam = (id) => {
    const b = Object.hasOwn(leden, id) && leden[id] ? leden[id].bijnaam : null;
    return typeof b === 'string' && b ? b : 'onbekend';
  };
  const alleKassen = kasStaat.kassen && typeof kasStaat.kassen === 'object' ? kasStaat.kassen : {};
  const kasNaam = (n) => {
    const kas = alleKassen[n];
    return kas && Array.isArray(kas.leden) ? `kas ${kas.leden.map(naam).join(' & ')}` : `kas ${n} (opgeheven)`;
  };
  const partij = (p) => {
    if (typeof p === 'string' && /^kas:\d+$/.test(p)) return kasNaam(Number(p.slice(4)));
    if (p == null) return 'een vreemd adres';
    return naam(p);
  };

  const botAdres = adres(invoer.botAdres);
  const contract = adres(staat.contract);
  const eigenaar = adres(staat.eigenaar);
  const sync = staat.laatsteSync && typeof staat.laatsteSync === 'object' ? staat.laatsteSync : null;
  const syncTxs = sync && Array.isArray(sync.txs) ? sync.txs.map(hash).filter(Boolean) : [];
  const run = staat.laatsteRun && typeof staat.laatsteRun === 'object' ? staat.laatsteRun : null;
  const ketenLeden = sync && sync.perLid && typeof sync.perLid === 'object' ? sync.perLid : {};
  const ketenKassen = sync && sync.kassen && typeof sync.kassen === 'object' ? Object.fromEntries(kasNummers(sync.kassen).map((n) => [n, getal(sync.kassen[n]) || 0])) : null;
  const botEth = botAdres ? getal((staat.ethStand || {})[botAdres]) : null;
  const omloop = sync ? som(ketenLeden) + som(ketenKassen) : null;
  const muntLeden = staat.leden && typeof staat.leden === 'object' ? staat.leden : {};

  // Overboekingen uit MetaMask: de laatste 20, nieuwste eerst; vandaag geteld en teruggedraaid (alle regels).
  const regels = (Array.isArray(staat.overboekingen) ? staat.overboekingen : []).filter((r) => r && typeof r === 'object');
  const metTijd = regels.map((r, i) => ({ r, i, ms: Date.parse(r.tijd) }));
  const vanVandaag = metTijd.filter((x) => Number.isFinite(x.ms) && dag(new Date(x.ms).toISOString()) === invoer.vandaag);
  const overboekingen = metTijd
    .sort((a, b) => (Number.isFinite(b.ms) ? b.ms : 0) - (Number.isFinite(a.ms) ? a.ms : 0) || b.i - a.i)
    .slice(0, MAX_OVERBOEKINGEN)
    .map(({ r }) => {
      const tx = hash(r.txHash);
      const telt = r.telt === true;
      return {
        tijd: tijd(r.tijd), van: naam(r.van), naar: partij(r.naar), bedrag: getal(r.bedrag) || 0, telt,
        reden: telt ? null : (Object.hasOwn(REDENEN, r.reden) ? REDENEN[r.reden] : 'onbekende reden'),
        txHash: tx, txUrl: tx ? `${verkenner}/tx/${tx}` : null,
      };
    });

  const kassen = Object.values(alleKassen)
    .filter((k) => k && typeof k === 'object' && Number.isInteger(Number(k.nummer)))
    .sort((a, b) => Number(a.nummer) - Number(b.nummer))
    .map((k) => {
      const beloning = Object.hasOwn(BELONINGEN, k.doel) ? BELONINGEN[k.doel] : null;
      return {
        nummer: Number(k.nummer), naam: kasNaam(k.nummer), leden: (Array.isArray(k.leden) ? k.leden : []).map(naam),
        saldo: getal(k.saldo) || 0, doel: beloning ? beloning.naam : null, prijs: beloning ? beloning.prijs : null,
      };
    });

  const perLid = Object.keys(leden)
    .map((id) => ({ naam: naam(id), spel: getal(scores[id]) || 0, keten: getal(ketenLeden[id]) }))
    .sort((a, b) => b.spel - a.spel || a.naam.localeCompare(b.naam, 'nl'));

  const reeksen = grafiekReeksen(invoer.historie, invoer.vandaag, { omloop, botEth, kassen: ketenKassen });
  const status = run && STATUSSEN.includes(run.status) ? run.status : 'onbekend';

  return {
    aan: !!inst.aan,
    overboekenAan: !!inst.overboekenAan,
    faucetAan: !!inst.faucetAan,
    faucetSleutel: !!invoer.faucetSleutel,
    zaadzin: !!botAdres,
    versie: staat.versie === 2 ? 2 : 1,
    contract,
    contractUrl: contract ? `${verkenner}/token/${contract}` : null,
    botAdres,
    botUrl: botAdres ? `${verkenner}/address/${botAdres}` : null,
    eigenaarKlopt: !eigenaar || !botAdres || eigenaar.toLowerCase() === botAdres.toLowerCase(),
    gas: sync ? getal(sync.gas) : null,
    botEth,
    botMinEth: GRENZEN.botMinEth,
    dagenGas: dagenGas(botEth, reeksen.verbruik),
    laatsteSync: sync ? { tijd: tijd(sync.tijd), transacties: syncTxs.length, txUrl: syncTxs.length ? `${verkenner}/tx/${syncTxs.at(-1)}` : null } : null,
    laatsteRun: run ? {
      tijd: tijd(run.tijd), status, reden: run.reden == null || run.reden === '' ? null : schoon(String(run.reden)),
      vast: run.vast === true, rijVol: run.rijVol === true,
    } : null,
    gekoppeld: Object.values(muntLeden).filter((l) => l && l.eigen).length,
    wallets: Object.keys(muntLeden).length,
    eigenWallets: { gekoppeld: Object.keys(leden).filter((id) => muntLeden[id] && muntLeden[id].eigen).length, leden: Object.keys(leden).length },
    omloop,
    inKassen: kassen.reduce((a, k) => a + k.saldo, 0),
    vandaag: { geteld: vanVandaag.filter((x) => x.r.telt === true).length, teruggedraaid: vanVandaag.filter((x) => x.r.telt !== true).length },
    kassen,
    overboekingen,
    perLid,
    reeksen,
    bezig: !!invoer.bezig,
  };
}

module.exports = { bouwMuntDashboard, dagenGas, DAGEN, MAX_OVERBOEKINGEN, REDENEN };
