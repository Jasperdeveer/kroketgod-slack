// ── De Rotte Kroket (6.0) ─────────────────────────────────────────────────────
//
// Sociale-deductiespel: om de week sluipt er één verrader tussen de leden. Zie de spec in
// docs/superpowers voor de spelregels. Deze module bevat alleen het ritme (welke weken zijn
// rondeweken), wie er verdacht is, en de gewogen trekking van de verrader.
//
// Puur: geen I/O en geen klok; de aanroeper geeft `nuMs` en `rng` mee. Zie rottekroket.test.js.

'use strict';

const { getAmsOffsetMs } = require('./tijd.js');

const MIN_VERDACHTEN = 4;
const MIN_POOL = 3;
const DAG_MS = 86_400_000;
const STIL_NA_MS = 14 * DAG_MS;
const TREK_VAN_UUR = 11;
const TREK_TOT_UUR = 16;

const pad = (n) => String(n).padStart(2, '0');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dagMs = (iso) => { const [j, m, d] = iso.split('-').map(Number); return Date.UTC(j, m - 1, d); };

const WEEKDAGEN = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const AMS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function amsDelen(ms) {
  const p = Object.fromEntries(AMS.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { dag: `${p.year}-${p.month}-${p.day}`, weekdag: WEEKDAGEN[p.weekday], uur: Number(p.hour), minuut: Number(p.minute) };
}

// Amsterdamse wandtijd naar epoch; twee rondes zodat het ook rond een DST-wissel klopt.
function amsMoment(dagIso, uur, minuut) {
  const wand = dagMs(dagIso) + (uur * 60 + minuut) * 60_000;
  const eerste = wand - getAmsOffsetMs(new Date(wand));
  return wand - getAmsOffsetMs(new Date(eerste));
}

function maandagVan(ms) {
  const { dag, weekdag } = amsDelen(ms);
  const m = new Date(dagMs(dag) - (weekdag - 1) * DAG_MS);
  return `${m.getUTCFullYear()}-${pad(m.getUTCMonth() + 1)}-${pad(m.getUTCDate())}`;
}

// Kalenderdagen, niet ms: een week over de DST-wissel is een uur korter of langer.
function isRondeweek(maandagIso, ankerIso) {
  if (!ISO.test(ankerIso || '') || !ISO.test(maandagIso || '')) return false;
  const dagen = Math.round((dagMs(maandagIso) - dagMs(ankerIso)) / DAG_MS);
  return dagen >= 0 && Math.floor(dagen / 7) % 2 === 0;
}

function verdachten(leden, nuMs) {
  return leden.filter(l => !l.verbannen && !l.afwezig && l.laatsteActiviteit >= nuMs - STIL_NA_MS).map(l => l.id);
}

// Wie vandaag nog niets deed, kan vandaag niet getrokken worden.
function trekkingspool(leden, nuMs) {
  const begin = amsMoment(amsDelen(nuMs).dag, 0, 0);
  const actief = new Set(leden.filter(l => l.laatsteActiviteit >= begin).map(l => l.id));
  return verdachten(leden, nuMs).filter(id => actief.has(id));
}

// Gewicht 1/(1+keren verrader geweest): vaak verrader = minder kans, nooit nul.
function kiesVerrader(pool, telling, rng) {
  const gewichten = pool.map(id => 1 / (1 + (telling[id] || 0)));
  let punt = rng() * gewichten.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    punt -= gewichten[i];
    if (punt < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

module.exports = {
  MIN_VERDACHTEN, MIN_POOL, STIL_NA_MS, TREK_VAN_UUR, TREK_TOT_UUR,
  amsDelen, amsMoment, maandagVan, isRondeweek, verdachten, trekkingspool, kiesVerrader,
};
