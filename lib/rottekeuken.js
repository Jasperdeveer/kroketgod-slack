// ── De Rotte Kroket 2: de keuken van de verrader ─────────────────────────────
//
// Vanuit zijn keuken organiseert en saboteert de verrader: ranzig vet, een greep in de Vetpot, een gerucht, een
// handlanger werven, een hint vervalsen, een rot evenement en een grote sabotage. Deze module beslist alleen wat mag en
// hoe de ronde er daarna uitziet. De regels staan in de spec, de vorm van `ronde` in het bouwplan.
//
// Puur: geen I/O en geen klok; de aanroeper geeft `nuMs` en `rng` mee. Een actie geeft een nieuwe ronde terug en laat de
// meegegeven ronde ongemoeid. Zie rottekeuken.test.js.

'use strict';

const {
  amsDelen, amsMoment, meldMoment, AANWIJZING_MOMENTEN, donderdagVan, EVENEMENT_START_TOT, RK_UITGESLOTEN, RK_GEBLOKKEERD,
  magSaboteren, toetsGerucht,
} = require('./rottekroket.js');
const { nogVerdacht } = require('./rottehints.js');

const BEDERF = 6;
const PER_DAG = 2;
const MIN_NOG_VERDACHT = 3;
const MAX_AANBIEDINGEN = 2;
const EVENEMENT_MIN_DEELNEMERS = 3;
const EVENEMENT_MINUTEN = 30;
const UUR_MS = 3_600_000;
const DEAL_VERVALT = [12, 0]; // op donderdag
const GROOT_TOT = [14, 0]; // op donderdag
const EVENEMENT_UREN = { 3: [10, 16], 4: [10, 13] }; // weekdag: [eerste uur, laatste uur]

const ACTIES = {
  ranzig: { kosten: 1 },
  greep: { kosten: 1 },
  gerucht: { kosten: 1 },
  handlanger: { kosten: 1, max: 2 },
  vervalsing: { kosten: 2, max: 1 },
  evenement: { kosten: 2, max: 1 },
  groot: { kosten: 2, max: 1 },
};
const HANDLANGER_ACTIES = ['ranzig', 'greep', 'gerucht'];

const EVENEMENTEN = {
  vetronde: { naam: 'de Gratis Vetronde', oproep: 'Het vet is heet en de Kroket God trakteert. Wie nu aanschuift, krijgt een kroket van het huis.' },
  proeverij: { naam: 'de Heilige Proeverij', oproep: 'Op het altaar ligt een schaal gewijde kroketten. De Kroket God zoekt proevers met een sterke maag.' },
  verloting: { naam: 'de Verloting van de Laatste Kroket', oproep: 'Er is nog één kroket over, en niemand weet waarom. Wie meeloot, maakt kans. Wie niet meeloot, houdt honger.' },
};

const GROOT = {
  casino: { effect: 'dicht', minuten: 120, botst: ['dicht', 'hogeTafel', 'goudenUur', 'omgekeerdUur'] },
  winkel: { effect: 'inflatie', minuten: 120, botst: ['inflatie', 'uitverkoop'] },
  duel: { effect: 'omgekeerdUur', minuten: 60, botst: ['duelverbod', 'omgekeerdUur', 'goudenUur', 'dicht'] },
};

const dagPlus = (maandagIso, dagen) => {
  const [j, m, d] = maandagIso.split('-').map(Number);
  return new Date(Date.UTC(j, m - 1, d + dagen)).toISOString().slice(0, 10);
};
const donderdagMoment = (ronde, [uur, minuut]) => amsMoment(donderdagVan(ronde.maandag), uur, minuut);

const doorVerrader = (ronde) => (ronde.sabotages || []).filter((s) => s.door === 'verrader');

function bederfOver(ronde) {
  return BEDERF - doorVerrader(ronde).reduce((som, s) => som + s.kosten, 0);
}

// Een dag is een kalenderdag in Amsterdam, geen 24 uur.
function actiesVandaag(ronde, nuMs) {
  const dag = amsDelen(nuMs).dag;
  return doorVerrader(ronde).filter((s) => amsDelen(s.ts).dag === dag).length;
}

function rolVan(ronde, userId) {
  if (userId && ronde.verrader === userId) return 'verrader';
  if (userId && ronde.handlanger === userId && !ronde.handlangerUit) return 'handlanger';
  return null;
}

function volgendeHint(ronde, nuMs) {
  const gedaan = (dag) => (ronde.aanwijzingen || []).some((a) => a.dag === dag);
  for (const dag of [3, 4]) {
    const [uur, minuut] = AANWIJZING_MOMENTEN[dag];
    if (!gedaan(dag) && nuMs < amsMoment(dagPlus(ronde.maandag, dag - 1), uur, minuut)) return dag;
  }
  return null;
}

// Wie de verrader kan vrijspreken: elk lid dat nog verdacht is, ook hijzelf. De lijst mag niet onder drie komen.
function vervalsDoelen(ronde) {
  const nog = nogVerdacht(ronde);
  return nog.length - 1 < MIN_NOG_VERDACHT ? [] : nog;
}

function evenementUren(ronde, nuMs) {
  if (ronde.evenement) return [];
  const uren = [];
  for (const dag of [3, 4]) {
    const [van, tot] = EVENEMENT_UREN[dag];
    for (let uur = van; uur <= tot; uur++) uren.push(amsMoment(dagPlus(ronde.maandag, dag - 1), uur, 0));
  }
  return uren.filter((ts) => ts > nuMs);
}

function rondEvenementAf(evenement, rng) {
  const deelnemers = [...new Set(evenement.deelnemers || [])];
  if (deelnemers.length < EVENEMENT_MIN_DEELNEMERS) return { rot: null, punten: {} };
  const rot = deelnemers[Math.min(deelnemers.length - 1, Math.floor(rng() * deelnemers.length))];
  const punten = Object.fromEntries(deelnemers.map((id) => [id, id === rot ? -3 : 2]));
  return { rot, punten };
}

// ── Deals ────────────────────────────────────────────────────────────────────

// Dezelfde weigering voor "geen deal", "een deal voor een ander" en "nog niet gemeld": zo verraadt een eigen klik niets.
const GEEN_DEAL = 'Er ligt geen deal meer voor u. Het vet is vergeten wat het bood.';

// De sabotage die een deal aankondigt: zelfde moment van aanbieden.
const dealMelding = (ronde, deal) => (ronde.sabotages || []).find((s) => s.soort === 'handlanger' && s.ts === deal.ts);
// Gemeld en ook echt gepost: `gepost: false` staat er zolang de klok de melding nog post (of de post mislukte).
const dealGemeld = (ronde, deal) => { const s = dealMelding(ronde, deal); return !!s && s.gemeld && !s.vervallen && s.gepost !== false; };

function openIndex(ronde, nuMs) {
  const deals = ronde.deals || [];
  if (nuMs >= donderdagMoment(ronde, DEAL_VERVALT)) return -1;
  return deals.findLastIndex((d) => d.status === 'open');
}

function openDeal(ronde, nuMs) {
  const i = openIndex(ronde, nuMs);
  return i < 0 ? null : ronde.deals[i];
}

// De deal die dit lid nu in zijn venster ziet: open, aan hem, en pas nadat de melding in het kanaal stond.
function dealVoor(ronde, userId, nuMs) {
  const deal = openDeal(ronde, nuMs);
  return deal && userId && deal.aan === userId && dealGemeld(ronde, deal) ? deal : null;
}

// Of de klok deze melding van een deal nog mag posten: alleen als die deal nog open staat (niet ingetrokken of verlopen).
function dealMeldbaar(ronde, sabotage, nuMs) {
  const deal = openDeal(ronde, nuMs);
  return !!deal && deal.ts === sabotage.ts;
}

function zetDealStatus(ronde, i, status, extra = {}) {
  const deals = ronde.deals.map((d, j) => (j === i ? { ...d, status } : d));
  return { ...ronde, deals, ...extra };
}

function antwoordDeal(ronde, userId, ja, nuMs) {
  const i = openIndex(ronde, nuMs);
  if (i < 0 || ronde.deals[i].aan !== userId || !dealGemeld(ronde, ronde.deals[i])) return { ok: false, reden: GEEN_DEAL };
  if (ja) return { ok: true, ronde: zetDealStatus(ronde, i, 'ja', { handlanger: userId, handlangerUit: false }) };
  return { ok: true, ronde: zetDealStatus(ronde, i, 'nee') };
}

// Nog niet gemeld: dan komt die melding ook niet meer (vervallen). Het aanbod en het bederf zijn wel op. Een verrader die
// buitenspel staat, of verbannen of afwezig is (ctx.geblokkeerd), kan het niet, met dezelfde weigering als bij elke andere
// actie in de keuken (magSaboteren, in dezelfde volgorde).
function trekDealIn(ronde, nuMs, ctx = {}) {
  if (ronde.uitgesloten) return { ok: false, reden: RK_UITGESLOTEN };
  if (ctx.geblokkeerd) return { ok: false, reden: RK_GEBLOKKEERD };
  const i = openIndex(ronde, nuMs);
  if (i < 0) return { ok: false, reden: 'Er staat geen open deal meer die u kunt intrekken.' };
  const melding = dealMelding(ronde, ronde.deals[i]);
  const nieuw = zetDealStatus(ronde, i, 'ingetrokken');
  if (melding && !melding.gemeld) nieuw.sabotages = ronde.sabotages.map((s) => (s === melding ? { ...s, gemeld: true, vervallen: true } : s));
  return { ok: true, ronde: nieuw };
}

// Een evenement dat donderdag 14:30 nog niet gepost is, komt nooit meer: de klok haalt het daarna niet meer in.
function evenementVervallen(ronde, nuMs) {
  const e = ronde.evenement;
  return !!e && !e.gepost && nuMs >= donderdagMoment(ronde, EVENEMENT_START_TOT);
}

// ── Grote sabotage ───────────────────────────────────────────────────────────

// Een effect dat botst schuift een uur op, tot uiterlijk donderdag 14:00.
function schuifGroot(meldTs, donderdagIso) {
  const nieuw = meldTs + UUR_MS;
  return nieuw > amsMoment(donderdagIso, ...GROOT_TOT) ? null : nieuw;
}

// ── Wat mag er? ──────────────────────────────────────────────────────────────

function optieReden(ronde, actie, nuMs, ctx, opties) {
  if (actie === 'gerucht') {
    const toets = toetsGerucht(opties.tekst);
    return toets.ok ? null : toets.reden;
  }
  if (actie === 'handlanger') {
    if (!opties.aan || opties.aan === ronde.verrader) return 'U kunt geen deal sluiten met uzelf.';
    if (!(ronde.verdachten || []).includes(opties.aan)) return 'Een deal kan alleen aan een verdachte van deze ronde.';
  }
  if (actie === 'vervalsing') {
    if (!vervalsDoelen(ronde).includes(opties.vrij)) return 'Die kunt u niet vrijspreken: wie al vrij is, of wie de lijst van verdachten te kort maakt.';
  }
  if (actie === 'evenement') {
    if (!evenementUren(ronde, nuMs).includes(opties.startTs)) return 'Dat uur is niet beschikbaar voor een evenement.';
    if (!EVENEMENTEN[opties.vorm]) return 'Die aankleding kent de Kroket God niet.';
  }
  if (actie === 'groot') {
    if (!GROOT[opties.keuze]) return 'Die grote sabotage kent de frituur niet.';
    if (opties.keuze === 'casino' && !ctx.casinoAan) return 'Het casino staat uit. Wat dicht is, kunt u niet sluiten.';
  }
  return null;
}

// `opties` is optioneel: zonder wordt alleen gekeken of de actie in het algemeen kan.
function keukenReden(ronde, rol, actie, nuMs, ctx, opties) {
  if (!rol) return 'U heeft geen plek in de keuken.';
  const soort = ACTIES[actie];
  if (!soort) return 'Die actie staat niet op het menu.';
  if (rol === 'handlanger' && !HANDLANGER_ACTIES.includes(actie)) return 'Een handlanger mag alleen ranzig vet, een greep of een gerucht, en maar één keer.';
  // Tijd, week, buitenspel, blokkade en de voorwaarden van ranzig vet en de greep: de bestaande regels. Of de verrader
  // buitenspel staat, hoort de handlanger niet.
  const algemeen = magSaboteren(rol === 'handlanger' ? { ...ronde, uitgesloten: false } : ronde, actie, nuMs, ctx);
  if (algemeen) return algemeen;
  const sabotages = ronde.sabotages || [];

  if (rol === 'handlanger') {
    if (sabotages.some((s) => s.door === 'handlanger')) return 'U heeft uw ene gunst al gebruikt. Meer doet het vet niet voor een handlanger.';
  } else {
    if (soort.kosten > bederfOver(ronde)) return 'Uw bederf is op. Meer rot kan de keuken niet leveren.';
    if (actiesVandaag(ronde, nuMs) >= PER_DAG) return 'Twee acties per dag is genoeg. Wacht tot morgen.';
    if (soort.max && actie !== 'handlanger' && doorVerrader(ronde).some((s) => s.soort === actie)) return 'Dat kunt u maar één keer per ronde.';
  }

  if (actie === 'handlanger') {
    const deals = ronde.deals || [];
    if (deals.length >= MAX_AANBIEDINGEN) return 'U heeft al twee keer een deal aangeboden. Een derde gelooft niemand.';
    if (ronde.handlanger) return 'U heeft al een handlanger.';
    if (deals.some((d) => d.status === 'open')) return 'Er ligt al een deal open. Trek hem eerst in, of wacht op het antwoord.';
    // Het lid ziet de deal pas na de melding op het hele uur: die moet vóór donderdag 12:00 vallen.
    if (meldMoment(nuMs) >= donderdagMoment(ronde, DEAL_VERVALT)) return 'Een deal die nu wordt aangeboden, vervalt voor hij gelezen is.';
  }
  if (actie === 'vervalsing') {
    if (volgendeHint(ronde, nuMs) === null) return 'Er komt geen hint meer die u kunt vervalsen.';
    if (!vervalsDoelen(ronde).length) return 'De lijst van verdachten is te kort om nog iemand vrij te spreken.';
  }
  if (actie === 'evenement' && !evenementUren(ronde, nuMs).length) return 'Er is geen uur meer waarop een evenement kan beginnen.';
  return opties ? optieReden(ronde, actie, nuMs, ctx, opties) : null;
}

function doeActie(ronde, rol, actie, nuMs, ctx, opties = {}) {
  const reden = keukenReden(ronde, rol, actie, nuMs, ctx, opties);
  if (reden) return { ok: false, reden };
  const kosten = rol === 'verrader' ? ACTIES[actie].kosten : 0;
  const sabotage = { soort: actie, door: rol, kosten, ts: nuMs, meldTs: meldMoment(nuMs), gemeld: false };
  let nieuw = { ...ronde };
  if (actie === 'gerucht') sabotage.tekst = toetsGerucht(opties.tekst).tekst;
  if (actie === 'handlanger') nieuw.deals = [...(ronde.deals || []), { aan: opties.aan, ts: nuMs, status: 'open' }];
  if (actie === 'vervalsing') {
    nieuw.vervalsing = { dag: volgendeHint(ronde, nuMs), vrij: opties.vrij };
    sabotage.gemeld = true; // wordt nooit gemeld
  }
  if (actie === 'evenement') {
    nieuw.evenement = {
      vorm: opties.vorm, startTs: opties.startTs, gepost: false, ts: null, tot: opties.startTs + EVENEMENT_MINUTEN * 60_000,
      deelnemers: [], afgerond: false, rot: null,
    };
    sabotage.meldTs = opties.startTs;
    sabotage.gemeld = true; // het evenement roept zichzelf uit
  }
  if (actie === 'groot') sabotage.keuze = opties.keuze;
  nieuw.sabotages = [...(ronde.sabotages || []), sabotage];
  return { ok: true, ronde: nieuw, sabotage };
}

module.exports = {
  BEDERF, PER_DAG, EVENEMENT_MIN_DEELNEMERS, ACTIES, EVENEMENTEN, GROOT, GEEN_DEAL, bederfOver, actiesVandaag, rolVan, keukenReden, volgendeHint, vervalsDoelen,
  evenementUren, evenementVervallen, rondEvenementAf, openDeal, dealVoor, dealMeldbaar, antwoordDeal, trekDealIn, schuifGroot, doeActie,
};
