// ── De waarde van een eerbewijs ────────────────────────────────────────────────
// Eer gaf voorheen blind 1 of 2 punten en de reden was optionele sfeertekst. Daarmee was eer
// geven een knop, niet een daad: wie 'omdat ie bestaat' typte kreeg exact hetzelfde als wie een
// werkelijke verdienste beschreef. Nu bepaalt de KWALITEIT van de reden de bandbreedte en de
// DOBBEL de uitkomst daarbinnen — 0 tot 5 punten.
//
// Waarom klasse → kansverdeling, en niet één cijfer van het model: een taalmodel dat direct
// "4 punten" mag zeggen is niet reproduceerbaar en niet af te stellen. Het model beantwoordt
// drie ja/nee-vragen (zie EER_VRAGEN); de klasse en de puntenverdeling staan hier — testbaar,
// en met een exact bekende verwachtingswaarde.
//
// Verwachtingswaarde per klasse (EV):
//   groet        1,40   degelijk 2,05   sterk 3,20   legendarisch 4,30
//
// DRIE VRAGEN IN PLAATS VAN EEN RANGORDE (22 december 2026). De jury koos eerst zelf een klasse,
// en alleen een DAAD telde. Dit genootschap eert vaak met een grap, een compliment of een groet
// aan het verbond: in december kreeg 64% het oordeel "schraal", dat de Kroket God daarna ook nog
// omriep. Nu telt een warme band of een goede vondst even zwaar als een daad, en heet de laagste
// klasse `groet` (vroeger `zwak`). Het kanaal zwijgt over een groet; de gever krijgt privé een tip.
//
// BIJGESTELD NA METING (29 september 2026). De eerste verdeling gaf zwak 40% kans op NUL, en een
// ijkbank tegen de echte jury liet zien wat dat in de praktijk betekende: over een corpus van
// achttien realistische redenen viel 11% van alle eerbewijzen op nul — en dan nog zonder de
// herhaalde redenen, die sowieso naar zwak gaan. Meer dan één nul per dag, en de eigenaar vond
// dat terecht te streng: eer die niets oplevert leert niemand iets, het frustreert alleen.
// Nu kan zwak nog steeds op nul uitkomen, maar als uitzondering (15%) in plaats van als regel.
// Dezelfde meting liet zien dat de bovenkant onbereikbaar was — zie de jury-prompt in index.js.

// Wat de JURY mag kiezen. Volgorde is betekenisvol.
const EER_KLASSEN = ['groet', 'degelijk', 'sterk', 'legendarisch'];

// Geen jury-uitkomst maar een vaststelling: deze reden is al eerder gebruikt. Staat ONDER groet
// en is de enige klasse die nog nul kan opleveren — zie de noot bij EER_VERDELING.
const EER_HERHAALD = 'herhaald';

// De volledige ladder waarover promoveerKlasse() loopt. Een huisonderwerp of de Dubbele
// Eer-zegen tilt een herhaalde reden dus naar groet: de straf blijft voelbaar, maar nul raakt
// buiten bereik. Dat is precies de bedoelde rangorde.
const EER_LADDER = [EER_HERHAALD, ...EER_KLASSEN];

// Per klasse: [punten, kans in HELE PROCENTEN]. Bewust integers en geen breuken: met 0,40 en
// 0,45 is de cumulatieve grens 0,8500000000000001, waardoor een worp van precies 0,85 in de
// verkeerde band viel. Procenten sommeren exact, dus de grenzen liggen waar ze horen te liggen.
// De kansen per klasse tellen op tot exact 100 — de test bewaakt dat, want een verdeling die op
// 99 uitkomt laat de hoogste worp stil naar de bodem terugvallen.
//
// TWEEDE BIJSTELLING (oktober 2026). Zwak kon nog 15% kans op nul geven, en dat bleef de
// verkeerde soort nul: een gever kreeg niets terug zonder te kunnen zien waaróm, want hij hoort
// het oordeel van de jury niet aankomen. Een nul moet UITLEGBAAR zijn. Daarom kan geen enkele
// jury-klasse meer nul opleveren, en bestaat nul uitsluitend nog bij een HERHAALDE reden —
// iets wat de gever zelf in de hand heeft en wat hem in het kanaal ook wordt verteld.
const EER_VERDELING = {
  herhaald:     [[0, 40], [1, 60]],
  groet:        [[1, 60], [2, 40]],
  degelijk:     [[1, 25], [2, 45], [3, 30]],
  sterk:        [[2, 20], [3, 40], [4, 40]],
  legendarisch: [[3, 15], [4, 40], [5, 45]],
};

// Hoe de Frituurraad de klasse benoemt. In het kanaal alleen vanaf 'degelijk' en bij een herhaalde
// reden; een groet krijgt daar geen oordeel, maar de gever leest het wel in zijn eigen antwoord.
const EER_KLASSE_LABEL = {
  herhaald:     'een reden die al eens gebruikt is',
  groet:        'een losse groet',
  degelijk:     'een deugdelijke reden',
  sterk:        'een sterke reden',
  legendarisch: 'een legendarische reden',
};

// ── De drie vragen van de jury ────────────────────────────────────────────────
// Eén aanroep, drie ja/nee-antwoorden (de vragen zelf staan bij beoordeelEerReden in index.js).
// Een ja/nee-vraag beantwoordt een klein model betrouwbaarder dan een rangorde, en de antwoorden
// zeggen meteen WAT er goed was. Elk ja telt even zwaar.
const EER_VRAGEN = ['daad', 'band', 'vondst'];
const EER_LOF = { daad: 'een echte daad', band: 'een warme band', vondst: 'een goede vondst' };

// Privé aan de gever bij een groet: wat had de eer zwaarder gemaakt.
const EER_LEGE_TIP = 'Noem de volgende keer iets wat de ander deed, iets over jullie band, of maak er een goede grap van: dan weegt de eer zwaarder.';

// Leest "DAAD: JA BAND: NEE VONDST: JA" (in elke volgorde en opmaak) en geeft de vragen met een ja.
// Ontbreekt er een antwoord, dan null: een afgekapt antwoord mag nooit stil als "nee" tellen.
function leesOordeel(ruw) {
  const woorden = normaliseerReden(ruw).split(' ');
  const geraakt = [];
  for (const vraag of EER_VRAGEN) {
    const i = woorden.indexOf(vraag);
    const antwoord = i === -1 ? null : woorden[i + 1];
    // "JA/NEE" is het voorbeeld uit de opdracht nagepraat, geen antwoord.
    const nagepraat = ['ja', 'nee'].includes(woorden[i + 2]);
    if (!['ja', 'nee'].includes(antwoord) || nagepraat) return null;
    if (antwoord === 'ja') geraakt.push(vraag);
  }
  return geraakt;
}

function klasseUitVragen(geraakt) {
  return geraakt.length === 0 ? 'groet' : geraakt.length === 1 ? 'degelijk' : 'sterk';
}

function lofZin(geraakt) {
  const lof = geraakt.map(v => EER_LOF[v]);
  return lof.length < 2 ? lof.join('') : `${lof.slice(0, -1).join(', ')} en ${lof[lof.length - 1]}`;
}

// Kraakt deze aankondiging de reden af? De Kroket God is van nature een spotter en volgt het verbod
// daarop niet altijd; de aanroeper zet dan zijn vaste tekst in het kanaal.
function bespotReden(tekst) {
  return /schra(al|le)|schamel|karig|armzalig|armetierig|\bmager[e]?\b|\bpover[e]?\b|waardeloze? (reden|moti)|nauwelijks de olie/i
    .test(String(tekst == null ? '' : tekst));
}

// Ondergrens voor de reden. Bewust laag: dit is geen essay-eis maar een zeef tegen "ja", "top"
// en een losse punt. Alles wat erdoor komt mag de jury beoordelen.
const EER_REDEN_MIN = 10;
const EER_REDEN_MAX = 300;

// Wat je terugkrijgt als je je eigen alliantie-partner eert. Hard maximum: één punt.
const ALLIANTIE_TERUGSLAG = 1;

// Hoelang een gebruikte reden "op" is. Dezelfde motivatie opnieuw inzetten is geen nieuwe
// verdienste; die zakt automatisch naar 'herhaald' zonder dat er een LLM-call aan te pas komt.
const REDEN_HERHAAL_DAGEN = 14;

// Is deze reden bruikbaar? Geeft null bij goedkeuring, anders de aard van het probleem, zodat
// de aanroeper zelf de toon van de afwijzing kiest (slash-commando, modal of dashboard).
function redenProbleem(reden) {
  const schoon = String(reden == null ? '' : reden).trim();
  if (!schoon) return 'leeg';
  // Alleen leestekens of cijfers is geen reden — "........" haalde anders de lengte-eis.
  if (!/[a-zA-ZÀ-ÿ]{3}/.test(schoon)) return 'leeg';
  if (schoon.length < EER_REDEN_MIN) return 'kort';
  return null;
}

// Vingerafdruk voor herhaal-detectie: accenten weg, leestekens weg, ruis samengeperst. Zo is
// "Bracht kroketten mee!!" gelijk aan "bracht  kroketten mee" — wat het in de praktijk ook is.
function normaliseerReden(reden) {
  return String(reden == null ? '' : reden)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ── Huisonderwerpen ───────────────────────────────────────────────────────────
// Elk genootschap heeft zijn eigen heilige huisjes: dingen die voor een buitenstaander niets
// betekenen maar binnen de groep alles. De tavernehoek is daar de eerste van. Een LLM-jury kan
// dat per definitie niet weten — die leest "een wekenlange oefening op de tavernehoek zonder
// vorderingen" en ziet toewijding zonder resultaat. In de groep is het precies andersom: juist
// dát verdient erkenning.
//
// Daarom een lijst die de eigenaar zelf beheert (instelling eerHuisonderwerpen, komma-gescheiden).
// Raakt een reden er een, dan gaat het oordeel één klasse omhoog — dezelfde promotie die de
// Dubbele Eer-zegen geeft, en ze stapelen: een gezegend huisonderwerp springt twee klassen.
//
// Bewust een losse substring-vergelijking en geen woordgrens: "tavernehoekje", "de tavernehoek"
// en "TAVERNEHOEK!!" moeten alle drie raken. Vals-positieven zijn hier goedkoop — het ergste wat
// gebeurt is dat iemand een punt te veel krijgt, en dat is precies de kant die we op willen.
function huisonderwerpenUit(instellingTekst) {
  return String(instellingTekst == null ? '' : instellingTekst)
    .split(',')
    .map(o => normaliseerReden(o))
    .filter(o => o.length >= 3);   // te korte fragmenten raken alles
}

// Geeft het geraakte onderwerp terug (om te kunnen benoemen), of null.
function raaktHuisonderwerp(reden, onderwerpen = []) {
  const tekst = normaliseerReden(reden);
  if (!tekst) return null;
  for (const o of onderwerpen) {
    if (o && tekst.includes(o)) return o;
  }
  return null;
}

// Heeft deze klasse een eigen verdeling? Bewust niet "staat in EER_KLASSEN": herhaald is geen
// jury-uitkomst maar heeft wél een eigen verdeling, en zonder deze vorm zou worpVoorKlasse hem
// stilzwijgend als 'degelijk' behandelen — precies de nul die we wilden houden, kwijt.
function isGeldigeKlasse(klasse) {
  return Object.prototype.hasOwnProperty.call(EER_VERDELING, klasse);
}

// De dobbel binnen de klasse. rng is injecteerbaar zodat de test elke uitkomst kan afdwingen.
function worpVoorKlasse(klasse, rng = Math.random) {
  const verdeling = EER_VERDELING[isGeldigeKlasse(klasse) ? klasse : 'degelijk'];
  const worp = Math.floor(rng() * 100); // 0-99, en de cumulatieve grenzen zijn hele getallen
  let som = 0;
  for (const [punten, kans] of verdeling) {
    som += kans;
    if (worp < som) return punten;
  }
  // Onbereikbaar zolang de kansen op 100 optellen, maar een rng die exact 1 teruggeeft levert
  // worp 100 op en mag geen undefined geven — dat zou als NaN in de scores landen.
  return verdeling[verdeling.length - 1][0];
}

// Eén klasse omhoog. Zo werkt de Dubbele Eer-zegen op deze schaal: verdubbelen kan niet, want
// elke boeking wordt hard op 5 geklemd (3×2 en 5×2 zijn dan hetzelfde) en dat maakt de zegen
// juist bij een goede reden waardeloos. Promotie is overal merkbaar en houdt 0 punten vrijwel
// buiten bereik — precies wat een gekochte zegen hoort te doen.
function promoveerKlasse(klasse) {
  const idx = EER_LADDER.indexOf(klasse);
  if (idx === -1) return 'degelijk';
  return EER_LADDER[Math.min(idx + 1, EER_LADDER.length - 1)];
}

// Verwachtingswaarde van een klasse. Niet gebruikt in het spel zelf — dit is het gereedschap
// waarmee de test de balans bewaakt, zodat een latere tweak aan de verdeling niet ongemerkt
// een klasse boven zijn opvolger uit laat komen.
function verwachtingVoorKlasse(klasse) {
  const verdeling = EER_VERDELING[isGeldigeKlasse(klasse) ? klasse : 'degelijk'];
  return verdeling.reduce((som, [punten, kans]) => som + punten * kans, 0) / 100;
}

// Is deze reden door dezelfde gever recent al gebruikt? `eerder` is een lijst van
// { h, ts }-vingerafdrukken; nu is injecteerbaar voor de test.
function isHerhaaldeReden(reden, eerder = [], nu = Date.now()) {
  const h = normaliseerReden(reden);
  if (!h) return false;
  const grens = nu - REDEN_HERHAAL_DAGEN * 86_400_000;
  return eerder.some(e => e && e.h === h && (e.ts || 0) > grens);
}

// Voegt een vingerafdruk toe en gooit weg wat buiten het venster valt. Geeft een nieuwe lijst
// terug (geen mutatie), zodat de aanroeper zelf beslist wanneer hij wegschrijft.
function onthoudReden(reden, eerder = [], nu = Date.now()) {
  const h = normaliseerReden(reden);
  const grens = nu - REDEN_HERHAAL_DAGEN * 86_400_000;
  const bewaard = eerder.filter(e => e && e.h && (e.ts || 0) > grens && e.h !== h);
  bewaard.push({ h, ts: nu });
  // Plafond tegen ongelimiteerde groei bij een fanatieke gever: 60 redenen dekt 14 dagen
  // ruimschoots bij een daglimiet van 3.
  return bewaard.slice(-60);
}

module.exports = {
  EER_KLASSEN,
  EER_HERHAALD,
  EER_LADDER,
  EER_VERDELING,
  EER_KLASSE_LABEL,
  EER_REDEN_MIN,
  EER_REDEN_MAX,
  ALLIANTIE_TERUGSLAG,
  REDEN_HERHAAL_DAGEN,
  redenProbleem,
  normaliseerReden,
  isGeldigeKlasse,
  huisonderwerpenUit,
  raaktHuisonderwerp,
  EER_VRAGEN,
  EER_LEGE_TIP,
  leesOordeel,
  klasseUitVragen,
  lofZin,
  bespotReden,
  worpVoorKlasse,
  promoveerKlasse,
  verwachtingVoorKlasse,
  isHerhaaldeReden,
  onthoudReden,
};
