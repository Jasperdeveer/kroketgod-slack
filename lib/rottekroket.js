// ── De Rotte Kroket (6.0) ─────────────────────────────────────────────────────
//
// Sociale-deductiespel: om de week sluipt er één verrader tussen de leden. Zie de spec in
// docs/superpowers voor de spelregels. Deze module bevat alleen het ritme (welke weken zijn
// rondeweken), wie er verdacht is, en de gewogen trekking van de verrader.
//
// Puur: geen I/O en geen klok; de aanroeper geeft `nuMs` en `rng` mee. Zie rottekroket.test.js.

'use strict';

const { getAmsOffsetMs } = require('./tijd.js');
const { detecteerInjectie, neutraliseerDelimiters, verwijderMenties, stripStuurtokens } = require('../prompt-safety.js');

const MIN_VERDACHTEN = 5;
const INZET = 1;
const MIN_POOL = 3;
const DAG_MS = 86_400_000;
const STIL_NA_MS = 14 * DAG_MS;
// Het weekritme: trekking op dinsdag (elk heel uur van 11 tot 16), het stembord gaat meteen daarna open, tussenstanden
// dinsdag en woensdag 17:00 en donderdag 12:00, aanwijzingen woensdag 11:05 en donderdag 09:05, onthulling donderdag
// 15:00. Saboteren kan tot donderdag 14:00: de melding komt op het eerstvolgende hele uur, en zo valt elke melding vóór
// de onthulling.
const TREK_DAG = 2;
const TREK_VAN_UUR = 11;
const TREK_TOT_UUR = 16;
const AANWIJZING_MOMENTEN = { 3: [11, 5], 4: [9, 5] }; // weekdag: [uur, minuut]
const ONTHUL_MOMENT = [15, 0];
const SABOTAGE_TOT_UUR = 14; // op donderdag
const TUSSENSTAND_MOMENTEN = { 2: [17, 0], 3: [17, 0], 4: [12, 0] }; // weekdag: [uur, minuut]
const EVENEMENT_START_TOT = [14, 30]; // op donderdag: een gemist evenement wordt tot dan nog ingehaald
const MAGHANDMATIG_UUR = 11; // op woensdag: daarna komt er die woensdag geen hint meer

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

// ── Doelen, aanwijzingen, sabotage, gerucht, stemmen en uitslag ──────────────

const DOELEN = [
  { id: 'vijand-ontsnapt', kan: (ctx) => !!ctx.vijandActief },
  { id: 'weinig-offers', drempel: 25, kan: () => true },
  { id: 'gele-kaart', kan: () => true },
  { id: 'werf-handlanger', kan: () => true },
  { id: 'druk-evenement', kan: () => true },
  { id: 'valse-verdenking', kan: () => true },
];

// `vorig`: het doel van de vorige ronde, dat deze keer wordt overgeslagen.
function kiesDoel(ctx, rng, vorig) {
  const kan = DOELEN.filter(d => d.kan(ctx) && d.id !== vorig);
  return kan[Math.min(kan.length - 1, Math.floor(rng() * kan.length))].id;
}

function doelGehaald(doelId, meting) {
  if (doelId === 'vijand-ontsnapt') return !meting.vijandVerslagen;
  if (doelId === 'weinig-offers') return meting.offersAnderen < DOELEN[1].drempel;
  if (doelId === 'gele-kaart') return meting.geleKaartenAnderen >= 1;
  if (doelId === 'werf-handlanger') return !!meting.handlanger;
  if (doelId === 'druk-evenement') return !!meting.evenementVol;
  if (doelId === 'valse-verdenking') return meting.meesteStemmenAnderen >= 2;
  return false;
}

const FEITEN = ['duelGewonnen', 'weekvijandAangevallen', 'geofferd', 'casinoGespeeld', 'heeftVerbond', 'heeftTitel', 'bovenMidden'];

// Een waar feit over de verrader dat op 2 of 3 verdachten past (liefst na eerdere aanwijzingen), anders breder, anders smaller.
function kiesAanwijzing(feiten, verrader, verdachten, eerder) {
  const gebruikt = new Set(eerder.map(e => e.feit));
  const kandidaten = [];
  FEITEN.forEach((feit, volgorde) => {
    const waarde = (feiten[verrader] || {})[feit];
    if (gebruikt.has(feit) || typeof waarde !== 'boolean') return;
    const past = verdachten.filter(id => (feiten[id] || {})[feit] === waarde);
    const effectief = eerder.reduce((rest, e) => rest.filter(id => e.past.includes(id)), past);
    const groep = effectief.length === 2 || effectief.length === 3 ? 0 : effectief.length > 3 ? 1 : 2;
    kandidaten.push({ feit, waarde, past, groep, n: effectief.length, volgorde });
  });
  if (!kandidaten.length) return null;
  kandidaten.sort((a, b) => a.groep - b.groep || a.n - b.n || a.volgorde - b.volgorde);
  const { feit, waarde, past } = kandidaten[0];
  return { feit, waarde, past };
}

const MAX_SABOTAGES = 3;
const GREEP_PUNTEN = 5;
const GERUCHT_MIN = 3;
const GERUCHT_MAX = 140;

const RK_UITGESLOTEN = 'U bent deze ronde buitenspel gezet: u was afwezig of verbannen. Saboteren kan niet meer, en de onthulling brengt u geen beloning en geen straf.';

function magSaboteren(ronde, soort, nuMs, ctx) {
  const sabotages = ronde.sabotages || [];
  const nu = amsDelen(nuMs);
  if (ronde.uitgesloten) return RK_UITGESLOTEN;
  if (ctx.geblokkeerd) return 'De Kroket God houdt u vandaag in het oog. Probeer het later nog eens.';
  // Een ronde die in een volgende week nog niet onthuld is, opent geen nieuwe sabotageweek.
  if (ronde.maandag !== maandagVan(nuMs)) return 'Deze ronde hoort bij een vorige week. Het vet wacht alleen nog op de onthulling.';
  if (nu.weekdag > 4 || (nu.weekdag === 4 && nu.uur >= SABOTAGE_TOT_UUR)) return 'Saboteren kan tot donderdag 14:00. Daarna wacht het vet op de onthulling.';
  if (sabotages.length >= MAX_SABOTAGES) return `U heeft al ${MAX_SABOTAGES} keer gesaboteerd. Meer doet het vet niet.`;
  if (sabotages.some(s => amsDelen(s.ts).dag === nu.dag)) return 'Eén sabotage per dag is genoeg. Wacht tot morgen.';
  if (soort === 'ranzig') {
    if (!ctx.vijandActief) return 'Er is geen weekvijand om het vet voor te bederven.';
    if (ronde.ranzigVet || sabotages.some(s => s.soort === 'ranzig' && !s.gemeld)) return 'Er ligt al ranzig vet klaar. Meer bederf kan de frituur niet aan.';
  }
  if (soort === 'greep') {
    const open = sabotages.filter(s => s.soort === 'greep' && !s.gemeld).length;
    if (ctx.vetpot - GREEP_PUNTEN * open < GREEP_PUNTEN) return 'De Vetpot is te leeg voor een greep.';
  }
  return null;
}

// Eerstvolgende hele uur tussen 09:00 en 18:00 Amsterdam, zodat de melding niet op de sabotage te raden valt.
function meldMoment(ms) {
  const { dag, uur } = amsDelen(ms);
  if (uur + 1 < 9) return amsMoment(dag, 9, 0);
  if (uur + 1 > 18) return amsMoment(amsDelen(amsMoment(dag, 12, 0) + DAG_MS).dag, 9, 0);
  return amsMoment(dag, uur + 1, 0);
}

// Herhalen tot er niets meer verandert: het weghalen van een stuurtoken (of van een privéteken in
// neutraliseerDelimiters) mag nooit een mentie in elkaar zetten, zoals in "<[ab:c]!channel>".
function totRust(tekst, stap) {
  for (let vorige; tekst !== vorige;) { vorige = tekst; tekst = stap(tekst); }
  return tekst;
}

function toetsGerucht(invoer) {
  const zonderMenties = (t) => stripStuurtokens(verwijderMenties(t));
  const kaal = totRust(String(invoer ?? ''), zonderMenties).replace(/\s+/g, ' ').trim(); // de injectietoets kijkt vóór het neutraliseren
  const s = totRust(kaal, (t) => neutraliseerDelimiters(zonderMenties(t))).replace(/\s+/g, ' ').trim();
  if (s.length < GERUCHT_MIN) return { ok: false, reden: 'Een gerucht met zo weinig woorden gelooft niemand.' };
  if (s.length > GERUCHT_MAX) return { ok: false, reden: `Een gerucht moet snel rond kunnen: hoogstens ${GERUCHT_MAX} tekens.` };
  if (detecteerInjectie(kaal).verdacht) return { ok: false, reden: 'De Kroket God weigert dit gerucht. Het pakt aan wat leden aangaat, niet hoe hij werkt.' };
  return { ok: true, tekst: s };
}

// Voor het kanaal: & < > als entiteit, zodat Slack van een gerucht geen mentie, kanaalalarm of link maakt.
// Bij het posten, niet bij het bewaren: zo geldt het ook voor geruchten die al in de state staan.
const ontsnapGerucht = (tekst) => String(tekst ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function stem(ronde, kiezerId, verdachteId) {
  if (kiezerId === verdachteId) return { ok: false, reden: 'U kunt niet op uzelf stemmen.' };
  if (!(ronde.verdachten || []).includes(verdachteId)) return { ok: false, reden: 'Dat lid staat niet op de lijst van verdachten.' };
  return { ok: true, ronde: { ...ronde, stemmen: { ...ronde.stemmen, [kiezerId]: verdachteId } } };
}

const PUNTEN = { goedGestemd: 3, ontmaskerd: -5, ontsnapt: 10, doelBonus: 5 };

// Geen klem op 0 hier: dat doet de aanroeper bij het uitdelen.
function uitslag(ronde, { doelGehaald: gehaald, uitgesloten }) {
  const telling = {};
  for (const v of Object.values(ronde.stemmen || {})) telling[v] = (telling[v] || 0) + 1;
  const eigen = telling[ronde.verrader] || 0;
  const ontmaskerd = eigen > 0 && Object.entries(telling).every(([id, n]) => id === ronde.verrader || n < eigen);
  const goedeStemmers = Object.entries(ronde.stemmen || {}).filter(([, v]) => v === ronde.verrader).map(([k]) => k);
  const punten = {};
  for (const id of goedeStemmers) punten[id] = PUNTEN.goedGestemd;
  if (!uitgesloten) {
    punten[ronde.verrader] = ontmaskerd ? PUNTEN.ontmaskerd : PUNTEN.ontsnapt + (gehaald ? PUNTEN.doelBonus : 0);
  }
  return { ontmaskerd, telling, goedeStemmers, punten, titel: !ontmaskerd && !uitgesloten };
}

// ── Stemmen met inzet (Rotte Kroket 2) ───────────────────────────────────────

const HANDLANGER_STRAF = -3;
const ONTSNAPT_BASIS = 5;

// Meer dan de helft van de anderen: floor((n - 1) / 2) + 1.
const nodig = (aantalVerdachten) => Math.floor((aantalVerdachten - 1) / 2) + 1;

// Dinsdag of eerder 3, woensdag 2, donderdag 1.
function stemWaarde(nuMs) {
  const { weekdag } = amsDelen(nuMs);
  return weekdag <= 2 ? 3 : weekdag === 3 ? 2 : 1;
}

const pot = (ronde) => Object.values(ronde.inzetten || {}).reduce((a, b) => a + b, 0);

function telling(ronde) {
  const t = {};
  for (const s of Object.values(ronde.stemmen || {})) t[s.op] = (t[s.op] || 0) + 1;
  return t;
}

// Dezelfde stem nog eens kost niets en verandert niets. Elke andere stem kost INZET (wie 0 punten heeft, stemt gratis);
// alles wat een kiezer inzette blijft in `inzetten`, ook van stemmen die hij later wisselde.
function stemMetInzet(ronde, kiezerId, opId, nuMs, saldo) {
  const verdachten = ronde.verdachten || [];
  if (!verdachten.includes(kiezerId)) return { ok: false, reden: 'Alleen de verdachten van deze ronde mogen stemmen.' };
  if (kiezerId === opId) return { ok: false, reden: 'U kunt niet op uzelf stemmen.' };
  if (!verdachten.includes(opId)) return { ok: false, reden: 'Dat lid staat niet op de lijst van verdachten.' };
  if (ronde.stemmen?.[kiezerId]?.op === opId) return { ok: true, ronde, betaald: 0, gewijzigd: false };
  const betaald = saldo >= INZET ? INZET : 0;
  return {
    ok: true,
    betaald,
    gewijzigd: true,
    ronde: {
      ...ronde,
      stemmen: { ...ronde.stemmen, [kiezerId]: { op: opId, waarde: stemWaarde(nuMs), inzet: betaald, ts: nuMs } },
      inzetten: { ...ronde.inzetten, [kiezerId]: (ronde.inzetten?.[kiezerId] || 0) + betaald },
    },
  };
}

// Alles wat in de pot ging komt er precies één keer uit. Geen klem op 0: dat doet de aanroeper bij het uitdelen.
function uitslag2(ronde, { doelGehaald: gehaald, uitgesloten }) {
  const stemmen = ronde.stemmen || {};
  const t = telling(ronde);
  const benodigd = nodig((ronde.verdachten || []).length);
  const ontmaskerd = (t[ronde.verrader] || 0) >= benodigd;
  const totaal = pot(ronde);
  const handlanger = ronde.handlanger && !ronde.handlangerUit ? ronde.handlanger : null;
  const boekingen = {};
  const terug = {}; // eigen inzet die iemand terugkrijgt: telt niet mee als winst
  const boek = (id, delta, eigenInzet = 0) => {
    boekingen[id] = (boekingen[id] || 0) + delta;
    if (eigenInzet) terug[id] = (terug[id] || 0) + eigenInzet;
  };
  let naarVetpot = 0;
  if (uitgesloten && !ontmaskerd) {
    for (const [id, n] of Object.entries(ronde.inzetten || {})) if (n > 0) boek(id, n, n);
  } else if (ontmaskerd) {
    let terugbetaald = 0;
    for (const [id, s] of Object.entries(stemmen)) {
      if (s.op !== ronde.verrader) continue;
      boek(id, s.inzet + s.waarde, s.inzet);
      terugbetaald += s.inzet;
    }
    if (!uitgesloten) {
      boek(ronde.verrader, PUNTEN.ontmaskerd);
      if (handlanger) boek(handlanger, HANDLANGER_STRAF);
    }
    naarVetpot = totaal - terugbetaald;
  } else {
    const deelVerrader = handlanger ? Math.ceil(totaal / 2) : totaal;
    boek(ronde.verrader, ONTSNAPT_BASIS + (gehaald ? PUNTEN.doelBonus : 0) + deelVerrader);
    if (handlanger) boek(handlanger, totaal - deelVerrader);
  }
  const winst = {};
  for (const [id, b] of Object.entries(boekingen)) if (b - (terug[id] || 0) > 0) winst[id] = b - (terug[id] || 0);
  return { ontmaskerd, nodig: benodigd, telling: t, pot: totaal, boekingen, winst, naarVetpot, titel: !ontmaskerd && !uitgesloten };
}

// Bij afblazen krijgt iedereen alles terug wat hij inzette.
function terugbetaling(ronde) {
  const uit = {};
  for (const [id, n] of Object.entries(ronde.inzetten || {})) if (n > 0) uit[id] = n;
  return uit;
}

// Met de hand trekken kan tot woensdag 11:00: daarna komt er die woensdag geen hint meer.
function magHandmatig(nuMs) {
  const { weekdag, uur } = amsDelen(nuMs);
  return weekdag <= 2 || (weekdag === 3 && uur < MAGHANDMATIG_UUR);
}

// Kalenderdatum, geen ms-optelling.
function donderdagVan(maandagIso) {
  const [j, m, d] = maandagIso.split('-').map(Number);
  return new Date(Date.UTC(j, m - 1, d + 3)).toISOString().slice(0, 10);
}

// De klok: welke stappen zijn nu aan de beurt (puur; de aanroeper voert ze uit en haalt zo achterstand in).
function dueStappen(staat, nuMs, { rondeweek }) {
  const ronde = staat.ronde;
  const nu = amsDelen(nuMs);
  const dezeWeek = !!ronde && ronde.maandag === maandagVan(nuMs);
  const loopt = !!ronde && !ronde.onthuld && !ronde.afgeblazen;
  const due = [];
  // Een onthulling waarvan de post mislukte: de bewaarde tekst opnieuw posten (punten zijn al geboekt).
  // Strikt false: een ronde van vóór dit veld (undefined) krijgt niets opnieuw.
  if (ronde?.onthuld && ronde.onthullingGepost === false) due.push('onthullingPost');
  const geenRondeDezeWeek = rondeweek && !dezeWeek;
  if (geenRondeDezeWeek && nu.weekdag === TREK_DAG && nu.uur >= TREK_VAN_UUR && nu.uur <= TREK_TOT_UUR && nu.minuut < 5) due.push('trekking');
  if (geenRondeDezeWeek && staat.overgeslagen !== maandagVan(nuMs)
    && ((nu.weekdag === TREK_DAG && nu.uur >= 17) || nu.weekdag > TREK_DAG)) due.push('geenRonde');
  if (loopt && !ronde.kring) {
    // Een ronde volgens de oude regels (zonder kring) krijgt alleen nog de onthulling.
    if (nuMs >= amsMoment(donderdagVan(ronde.maandag), ...ONTHUL_MOMENT)) due.push('onthulling');
  } else if (loopt) {
    const donderdag = donderdagVan(ronde.maandag);
    const onthulMoment = amsMoment(donderdag, ...ONTHUL_MOMENT);
    const voorOnthulling = nuMs < onthulMoment;
    // Het stembord, aanwijzingen en tussenstanden horen bij de ronde van deze week. Een gemiste aanwijzing of
    // tussenstand van een eerdere dag komt nooit alsnog; na het onthulmoment niets meer behalve de onthulling.
    const vandaag = (moment) => { const ms = moment && amsMoment(nu.dag, ...moment); return ms !== undefined && nuMs >= ms && voorOnthulling && ms > ronde.getrokkenTs; };
    if (dezeWeek && !ronde.stembord && voorOnthulling) due.push('stembord');
    if (dezeWeek && vandaag(AANWIJZING_MOMENTEN[nu.weekdag]) && !ronde.aanwijzingen.some((a) => a.dag === nu.weekdag)) due.push('aanwijzing');
    const evenement = ronde.evenement;
    if (evenement && !evenement.gepost && evenement.startTs <= nuMs && nuMs < amsMoment(donderdag, ...EVENEMENT_START_TOT)) due.push('evenementStart');
    if (dezeWeek && vandaag(TUSSENSTAND_MOMENTEN[nu.weekdag]) && !(ronde.tussenstanden || []).includes(nu.weekdag)) due.push('tussenstand');
    if (evenement && evenement.gepost && !evenement.afgerond && (evenement.tot <= nuMs || !voorOnthulling)) due.push('evenementSluit');
    if (!voorOnthulling) due.push('onthulling');
    if (ronde.sabotages.some((x) => !x.gemeld && x.meldTs <= nuMs)) due.push('melding');
  }
  return due;
}

module.exports = {
  MIN_VERDACHTEN, INZET, MIN_POOL, STIL_NA_MS, TREK_VAN_UUR, TREK_TOT_UUR,
  amsDelen, amsMoment, maandagVan, isRondeweek, verdachten, trekkingspool, kiesVerrader,
  DOELEN, kiesDoel, doelGehaald, FEITEN, kiesAanwijzing, MAX_SABOTAGES, GREEP_PUNTEN, GERUCHT_MIN, GERUCHT_MAX,
  RK_UITGESLOTEN, magSaboteren, meldMoment, toetsGerucht, ontsnapGerucht, stem, PUNTEN, uitslag, dueStappen,
  AANWIJZING_MOMENTEN, donderdagVan, nodig, stemWaarde, pot, telling, stemMetInzet, uitslag2, terugbetaling, magHandmatig,
};
