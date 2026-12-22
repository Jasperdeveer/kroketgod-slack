// "Wat openstaat" op Vandaag (De Tempel 3, F4): een pure lijst van wat dit lid nog kan doen of niet mag missen, met de
// tijd waarop het sluit of gebeurt. index.js (appStand) verzamelt de ruwe feiten; deze module maakt er items van:
//   { sleutel, soort, titel, wanneer (ISO of null), tekst, actie?, value?, dringend }
// gesorteerd: eerst met tijd (vroegste eerst), dan zonder tijd (in de volgorde van binnenkomst).
//
// `sleutel` is stabiel per item (zelfde ronde, zelfde dag = zelfde sleutel): de pushmeldingen van F3 houden er hun
// "al gemeld"-administratie mee bij. `actie` is een action_id die de Home op dat moment echt toont (de app stuurt hem
// als Home-actie of opent het eigen scherm), nooit een verzonnen knop.
//
// PRIVACY (spec §F4, rooktest app-stand): deze module leest alleen de velden hieronder, dus wat de aanroeper er verder
// in stopt (Verborgen Hand, Stille Missie, de keuken van de verrader met zijn deals en zijn handlanger, de verrader of
// zijn doel, de vloek, het moment van de Gouden Kroket of het Kroket-event, andermans stemmen of inzetten) komt er nooit
// uit. Het stembord heet neutraal "Het stembord" en is voor de verrader byte-gelijk aan dat van een ander lid: alleen
// "al gestemd" telt.
//
// Puur: geen I/O en geen klok; `nu` (ms) komt van de aanroeper. Alle tijden zijn Amsterdamse wandkloktijd, DST-veilig
// via amsMoment (lib/rottekroket.js). Zie appopenstaand.test.js.
//
// ── bron ──
//   speelt     lid en niet verbannen; anders staat er niets open (zoals de beurt in de Home)
//   deadlines  [{ sleutel, soort?, titel, kort, tot (ms), knoppen: [{ action_id, value? }] }] uit uwBeurtDelen
//   vijand     { naam, hp, maxHp, aanvallenOver, deadlineTs?, laatsteBeurt? (dagsleutel), aanvalKnop (bool) } | null
//   loterij    { mijnLoten, pot, kanKopen } | null
//   zakgeld    { bedrag } | null (null: dit lid krijgt het niet, bv. afwezig)
//   stembord   { maandag (ISO-dag van de ronde), gestemd } | null (alleen als het bord open is en hij mag stemmen)
//   gokpauze   { tot (laatste verboden dag, ISO) } | null (alleen na de waarschuwing)

'use strict';

const { amsDelen, amsMoment } = require('./rottekroket.js');
const { LOT_PRIJS, LOT_WAARDE } = require('./loterij.js');

const SOORTEN = ['deadline', 'stemming', 'beurt', 'komt', 'beperking'];
// Wat alleen gebeurt of alleen zegt wat niet kan, gloeit nooit: een trekking of een verbod wacht niet op u.
const NOOIT_DRINGEND = ['komt', 'beperking'];
const DRINGEND_MS = 2 * 3_600_000;
const MAX_ITEMS = 12;
const DAG_MS = 86_400_000;
const ISO_DAG = /^\d{4}-\d{2}-\d{2}$/;

// De vaste momenten uit de cron-tabel van index.js (Amsterdamse wandkloktijd, weekdag 1 = maandag).
const MOMENT = {
  vijandZet: { weekdagen: [2, 3, 4, 5], uur: 12, minuut: 40 }, // '40 12 * * 2-5'
  vijandOntsnapt: { weekdagen: [5], uur: 14, minuut: 50 }, // '50 14 * * 5' (WEEKVIJAND_HAMER)
  loterij: { weekdagen: [1], uur: 9, minuut: 2 }, // '2 9 * * 1'
  zakgeld: { weekdagen: [1], uur: 8, minuut: 0 }, // '0 8 * * 1' (ZAKGELD_UUR)
  veiling: { weekdagen: [5], uur: 14, minuut: 45 }, // '45 14 * * 5' (de hamer)
};
const STEMBORD_SLUIT = [15, 0]; // donderdag, de onthulling (lib/rottekroket.js ONTHUL_MOMENT)

// Een ISO-dag plus n kalenderdagen (via 12:00 UTC, dus zonder DST-sprong).
const plusDagen = (dag, n) => new Date(Date.parse(`${dag}T12:00:00Z`) + n * DAG_MS).toISOString().slice(0, 10);
const weekdagVan = (dag) => ((new Date(`${dag}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

// Het eerstvolgende moment strikt na `nu` op een van `weekdagen` om uur:minuut, in Amsterdam. null als er geen is.
function volgendMoment({ weekdagen, uur, minuut = 0 }, nu) {
  const vandaag = amsDelen(nu).dag;
  for (let i = 0; i <= 7; i++) {
    const dag = plusDagen(vandaag, i);
    if (!weekdagen.includes(weekdagVan(dag))) continue;
    const t = amsMoment(dag, uur, minuut);
    if (t > nu) return t;
  }
  return null;
}

// De volgende Amsterdamse middernacht: daar springen de daglimieten terug (msTotDagreset in index.js, maar puur).
const middernacht = (nu) => amsMoment(plusDagen(amsDelen(nu).dag, 1), 0, 0);

// Het volgende moment, maar alleen als het in de week van `weekStart` (een maandag, JJJJ-MM-DD) valt; anders null. Voor
// iets wat bij één week hoort (de veiling sluit vrijdag 14:45 van haar eigen week): na dat moment is er geen nieuwe datum.
function volgendMomentInWeek(m, nu, weekStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekStart))) return null;
  const t = volgendMoment(m, nu);
  if (t === null) return null;
  const dag = amsDelen(t).dag;
  return dag >= weekStart && dag < plusDagen(weekStart, 7) ? t : null;
}

const lijst = (x) => (Array.isArray(x) ? x : []);
const getal = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const tijd = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
// "u houdt hem vast" wordt "U houdt hem vast"; opmaaktekens vooraan (*, _) blijven staan.
const hoofdletter = (t) => String(t == null ? '' : t).replace(/^([\s*_~]*)(\p{Ll})/u, (_, voor, l) => voor + l.toLocaleUpperCase('nl'));

// Eén item, de velden in vaste volgorde. Een tijd die voorbij is, wordt null (de bron zegt dat het nog openstaat).
function item({ sleutel, soort, titel, wanneer, tekst, actie, value }, nu) {
  const w = tijd(wanneer) !== null && wanneer > nu ? wanneer : null;
  const uit = { sleutel, soort, titel, wanneer: w === null ? null : new Date(w).toISOString(), tekst };
  if (actie) {
    uit.actie = actie;
    if (value !== undefined && value !== null) uit.value = String(value);
  }
  uit.dringend = w !== null && w - nu <= DRINGEND_MS && !NOOIT_DRINGEND.includes(soort);
  return uit;
}

// A. De deadlines van de Home (Hete Kroket, tribunalen, gele kaart, claims, gast, veiling, uitdaging, gunst). Eén knop:
// die is de actie van het item. Meer knoppen: geen actie; de app tekent de knoppen van de deadline met dezelfde sleutel.
function deadlineItems(deadlines, nu) {
  return lijst(deadlines)
    .filter((d) => d && typeof d === 'object' && typeof d.sleutel === 'string' && d.sleutel)
    .map((d) => {
      const knoppen = lijst(d.knoppen).filter((k) => k && typeof k.action_id === 'string' && k.action_id);
      const een = knoppen.length === 1 ? knoppen[0] : null;
      return item({
        sleutel: d.sleutel, soort: SOORTEN.includes(d.soort) ? d.soort : 'deadline', titel: String(d.titel || ''),
        wanneer: d.tot, tekst: hoofdletter(d.kort != null ? d.kort : d.tekst), actie: een && een.action_id, value: een ? een.value : undefined,
      }, nu);
    });
}

// B. De weekvijand: zijn zet om 12:40 (di-vr) zolang u vandaag niet aanviel, anders uw klap die om middernacht vervalt,
// en de ontsnapping op vrijdag 14:50 (raid.deadlineTs, of uit de cron als die ontbreekt).
function vijandItems(v, nu) {
  if (!v || typeof v !== 'object' || !(getal(v.hp) > 0)) return [];
  const ontsnapt = tijd(v.deadlineTs) !== null ? v.deadlineTs : volgendMoment(MOMENT.vijandOntsnapt, nu);
  if (ontsnapt === null || ontsnapt <= nu) return [];
  const naam = String(v.naam || 'De weekvijand');
  const actie = v.aanvalKnop ? 'bamischijf_aanval' : undefined;
  const { dag, weekdag } = amsDelen(nu);
  const uit = [];
  if (getal(v.aanvallenOver) > 0) {
    const zet = amsMoment(dag, MOMENT.vijandZet.uur, MOMENT.vijandZet.minuut);
    if (MOMENT.vijandZet.weekdagen.includes(weekdag) && nu < zet && zet < ontsnapt && v.laatsteBeurt !== dag) {
      uit.push(item({ sleutel: `weekvijand-zet:${dag}`, soort: 'beurt', titel: `${naam} doet zijn zet`, wanneer: zet, actie,
        tekst: 'Om 12:40 slaat hij terug, of likt hij zijn wonden als te weinig leden hem raakten. Uw klap van vandaag telt nog mee.' }, nu));
    } else {
      uit.push(item({ sleutel: `weekvijand-aanval:${dag}`, soort: 'beurt', titel: 'Uw klap van vandaag', wanneer: Math.min(middernacht(nu), ontsnapt), actie,
        tekst: `${naam} wacht nog op uw klap. Een aanval die u vandaag laat liggen, komt niet terug.` }, nu));
    }
  }
  uit.push(item({ sleutel: `weekvijand-ontsnapt:${amsDelen(ontsnapt).dag}`, soort: 'deadline', titel: `${naam} ontsnapt`, wanneer: ontsnapt, actie,
    tekst: `Nog ${getal(v.hp)} van ${getal(v.maxHp)} levenspunten. Valt hij niet vóór de hamer, dan gaat hij er met zijn buit vandoor.` }, nu));
  return uit;
}

// C. De Frituurloterij: wie loten heeft, ziet de trekking; wie er vandaag nog een kan kopen, ook.
function loterijItems(l, nu) {
  if (!l || typeof l !== 'object') return [];
  const mijn = getal(l.mijnLoten);
  if (mijn <= 0 && !l.kanKopen) return [];
  const trekking = volgendMoment(MOMENT.loterij, nu);
  const pot = getal(l.pot);
  const tekst = mijn > 0
    ? `U heeft ${mijn} ${mijn === 1 ? 'lot' : 'loten'} in een pot van ${pot} punten.${l.kanKopen ? ` Vandaag kan er nog één bij, voor ${LOT_PRIJS} punt.` : ''}`
    : `De pot staat op ${pot} punten. Een lot kost ${LOT_PRIJS} punt en zet er ${LOT_WAARDE} in; wie getrokken wordt, krijgt alles.`;
  return [item({ sleutel: `loterij:${amsDelen(trekking).dag}`, soort: 'komt', titel: 'De Frituurloterij', wanneer: trekking, tekst,
    actie: l.kanKopen ? 'open_casino' : undefined }, nu)];
}

// D. Het zakgeld: alleen in het laatste etmaal ervoor, anders is het ruis.
function zakgeldItems(z, nu) {
  if (!z || typeof z !== 'object') return [];
  const moment = volgendMoment(MOMENT.zakgeld, nu);
  if (moment === null || moment - nu > DAG_MS) return [];
  return [item({ sleutel: `zakgeld:${amsDelen(moment).dag}`, soort: 'komt', titel: 'Zakgeld', wanneer: moment,
    tekst: `De Hoge Frituurraad legt ${getal(z.bedrag)} kroketpunten voor u klaar, om meteen in te zetten.` }, nu)];
}

// E. Het stembord: open tot donderdag 15:00 van de week van de ronde, alleen als u nog niet stemde. Neutraal: nooit de
// naam van het spel of zijn rollen, en niets dat van de verrader afhangt.
function stembordItems(s, nu) {
  if (!s || typeof s !== 'object' || s.gestemd || !ISO_DAG.test(String(s.maandag || ''))) return [];
  const sluit = amsMoment(plusDagen(s.maandag, 3), ...STEMBORD_SLUIT);
  if (sluit <= nu) return [];
  return [item({ sleutel: `stembord:${s.maandag}`, soort: 'stemming', titel: 'Het stembord', wanneer: sluit, actie: 'rk_stem_open',
    tekst: 'Wijs aan wie u verdenkt. Niemand ziet op wie u stemt. Stemmen kost 1 punt, en tot de sluiting kunt u nog wisselen, voor opnieuw 1 punt.' }, nu)];
}

// F. De gokpauze: tot het eind van de laatste verboden dag. Zegt alleen wat niet kan.
function gokpauzeItems(g, nu) {
  if (!g || typeof g !== 'object' || !ISO_DAG.test(String(g.tot || ''))) return [];
  return [item({ sleutel: `gokpauze:${g.tot}`, soort: 'beperking', titel: 'Gokpauze', wanneer: amsMoment(plusDagen(g.tot, 1), 0, 0),
    tekst: 'Het vet moet afkoelen: geen casino, Vetbad, gok, duel, roof, troon of aandelen tot het verbod verstreken is.' }, nu)];
}

function bouwOpenstaand(bron, nu) {
  const b = bron && typeof bron === 'object' ? bron : {};
  if (!b.speelt) return [];
  const items = [
    ...deadlineItems(b.deadlines, nu),
    ...vijandItems(b.vijand, nu),
    ...stembordItems(b.stembord, nu),
    ...loterijItems(b.loterij, nu),
    ...zakgeldItems(b.zakgeld, nu),
    ...gokpauzeItems(b.gokpauze, nu),
  ];
  // Stabiel sorteren: met tijd eerst (vroegste eerst), zonder tijd daarna in de volgorde hierboven.
  const ms = (x) => (x.wanneer === null ? Infinity : Date.parse(x.wanneer));
  return items.map((x, i) => [x, i]).sort(([a, i], [c, j]) => ms(a) - ms(c) || i - j).map(([x]) => x).slice(0, MAX_ITEMS);
}

module.exports = { bouwOpenstaand, volgendMoment, volgendMomentInWeek, middernacht, plusDagen, SOORTEN, DRINGEND_MS, MAX_ITEMS, MOMENT };
