// ── Emoji-reacties van de Kroket God ───────────────────────────────────────────
// De Kroket God antwoordt alleen op @-menties, maar hij kijkt mee: op een bericht dat erom vraagt
// zet hij stil één emoji. Twee lagen (verzoek van de eigenaar, oktober 2026):
//   1. VASTE REGELS: een patroon in het bericht → een emoji, met een kans per regel zodat woorden
//      die vaak vallen ("lekker") niet elk bericht een emoji opleveren. Geen LLM.
//   2. DE SLIMME LAAG: bij een deel van de berichten zonder regel kiest een klein model uit een
//      vast palet (sarcasme, zeuren, drama…) of kiest "geen". Dat staat in index.js; hier alleen
//      het palet.
// De Duitse vlag voor wie een ander erbij probeert te naaien (lijktOpVerklikking in index.js)
// staat hier los van en blijft altijd aan.
//
// DE EIGEN EMOJI (december 2026, verzoek van de eigenaar). De werkruimte kreeg zeventien eigen emoji,
// de meeste gemaakt van wat de groep zelf vaak zegt. Ze zitten in de regels en de slimme laag, en de
// Kroket God en de gasten gebruiken ze soms zelf in hun tekst (kiesSchrijfEmoji). Wat ze betekenen
// staat in EIGEN_EMOJI.
//
// DE OPGENOMEN EMOJI (Emojigieterij, december 2026). Een emoji die een lid met /kroketgod paneer liet
// gieten en de eigenaar opnam, doet voortaan mee: als zachte regel (de zin als hele woordreeks, kans
// 0,6), als klasse in de slimme laag (`eigen1`, `eigen2`, …, zie slimPalet) en als schrijftip. De
// lijst `extra` ([{ naam, zin, betekenis, ts }]) geeft de aanroeper mee; zonder `extra` werkt alles
// precies als voorheen.
//
// REMMEN. Eén emoji per bericht, per persoon hoogstens één per `perPersoonMs`, in totaal
// hoogstens `perUur` per uur. Daarboven niets, ook niet als een regel raak is: een emoji op elk
// bericht is ruis, geen oordeel. Voor het schrijven geldt een eigen rem (`schrijfPerUur`).
//
// Puur: geen I/O, geen klok (de aanroeper geeft `nu`, uur en weekdag mee), op `rng` na.

'use strict';

// Diakritische tekens weg + kleine letters: "gefeliciteerd!" en "Gefeliciteerd" zijn gelijk.
function normaliseer(tekst) {
  return String(tekst ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// De eigen emoji: de zin waar hij van gemaakt is en wanneer hij past. De Kroket God en de gasten
// krijgen dit te lezen als ze hem mogen gebruiken (schrijfTipRegel). `nietVoor`: wie hem zelf nooit
// schrijft (Benito snoert zichzelf niet de mond).
const EIGEN_EMOJI = {
  krokethaatmij: { zin: 'de kroket haat mij weer', betekenis: 'pech of verlies in het spel: punten kwijt, game over' },
  ffcasino: { zin: 'ff casino', betekenis: 'even (weer) gokken in het casino' },
  naarhr: { zin: 'dit gaat naar HR', betekenis: 'een ongepaste of grensoverschrijdende opmerking, plagerig gemeld' },
  nuttigbestede: { zin: 'nuttig bestede tijd dit', betekenis: 'ironisch: pure tijdverspilling onder werktijd' },
  watnouweer: { zin: 'wat is dit nou weer', betekenis: 'verbijstering over iets raars of onbegrijpelijks' },
  dameenjijnie: { zin: 'da meen jij nie', betekenis: 'ongeloof over een brutale of absurde bewering' },
  nietzotriest: { zin: 'niet zo triest', betekenis: 'plagerig tegen iemand die zielig doet of in de put zit' },
  huilie: { zin: 'huilie huilie', betekenis: 'spottend huilen om gezeur, gejammer of een verlies' },
  hihi: { zin: 'hihi', betekenis: 'ondeugend gegiechel: een plagerijtje, een streek of leedvermaak' },
  paardenstal: { zin: '16:00 paardenstal', betekenis: 'een uitdaging om het uit te vechten, om vier uur stipt bij de paardenstal' },
  tavernehoekladen: { zin: 'tavernehoek laden', betekenis: 'dreiging: iemand maakt zich op om uit te delen' },
  tavernehoek: { zin: 'de tavernehoek', betekenis: 'de klap zelf: een rake steek die iemand velt' },
  shhhbenito: { zin: 'shhh Benito', betekenis: 'Benito (of wie in managementtaal doordramt) de mond snoeren', nietVoor: /\bbenito\b/i },
  kroket_popper: { zin: 'kroketfeest', betekenis: 'echt feest: winst, goed nieuws, iets om te vieren' },
  party_popper: { zin: 'wat een plezier, hoppa', betekenis: 'uitbundig gejuich, ook overdreven of ironisch' },
  watplezier: { zin: 'wat een plezier', betekenis: 'gespeeld enthousiasme: iets saais, ironisch bejubeld' },
  wiebenjij: { zin: 'wie ben jij ook', betekenis: 'er duikt iemand onbekends op, of een nieuwe gast' },
};

// De opgenomen emoji (zie het kopcommentaar): `extra` is [{ naam, zin, betekenis, ts }].
// Een zin als woordreeks: genormaliseerd, leestekens weg, met spaties eromheen, zodat "hr" geen
// "hrm" raakt en een leesteken in de zin de regel niet breekt.
const woordreeks = (tekst) => ` ${normaliseer(tekst).replace(/[^a-z0-9]+/g, ' ').trim()} `;

function zinRegels(extra = []) {
  return extra
    .map(e => ({ e, reeks: woordreeks(e.zin) }))
    .filter(({ reeks }) => reeks.trim())
    .map(({ e, reeks }) => ({
      key: `eigen_${e.naam}`, emoji: e.naam, kans: 0.6, zacht: true,
      test: (t) => woordreeks(t).includes(reeks),
    }));
}

// Een regel of klasse kan één emoji hebben of een lijstje waaruit geloot wordt.
const alsLijst = (emoji) => (Array.isArray(emoji) ? emoji : [emoji]);
const loot = (lijst, rng) => lijst[Math.min(lijst.length - 1, Math.floor(rng() * lijst.length))];

// Elke regel: `emoji` (Slack-naam zonder dubbele punten, of een lijstje waaruit geloot wordt), `kans`,
// en `test(t, ctx)` op de genormaliseerde tekst, met ctx = { uur, weekdag, noemtKroketGodZonderMentie,
// quinty }. De VOLGORDE is de prioriteit: de eerste regel die raak is, beslist — ook als zijn kans dan
// niet valt. Zo levert een bericht dat over een kroket met ketchup gaat nooit "lekker" op omdat de
// ketchup-worp misliep. Een `zacht` regel die misliep, telt als geen regel: dan mag de slimme laag nog.
// De meeste regels voor de eigen emoji zijn zacht: hun woorden vallen vaak, en een misser moet het
// bericht niet afsluiten voor de rest.
const REGELS = [
  // Een bericht van alleen emoji (vijf of meer): nuttig bestede tijd. Vooraan, anders pakt een regel
  // hieronder de naam van een van die emoji op. Eén \s* per emoji, niet twee: twee naast elkaar laten
  // de regex bij een lange rij spaties exponentieel terugzoeken.
  { key: 'emojispam', emoji: 'nuttigbestede', kans: 0.6, zacht: true,
    test: (t) => /^\s*(?::[a-z0-9_+'-]+:\s*){5,}$/.test(t) },
  { key: 'verjaardag', emoji: 'birthday', kans: 1,
    test: (t) => /\b(gefeliciteerd|proficiat|jarig|verjaardag|happy birthday|hoera)\b/.test(t) },
  { key: 'ketchup', emoji: 'rotating_light', kans: 1,
    test: (t) => /\b(ketchup|mayo|mayonaise|curry ?saus)\b/.test(t) && /kroket/.test(t) },
  { key: 'airfryer', emoji: 'ohhellno', kans: 0.8,
    test: (t) => /\b(airfryer|air fryer|hete ?lucht ?friteuse|magnetron)\b/.test(t) },
  { key: 'bitterbal', emoji: 'face_with_raised_eyebrow', kans: 1,
    test: (t) => /bitterbal/.test(t) && /\b(beter|lekkerder|wint|winnaar|superieur|boven)\b/.test(t) },
  { key: 'vrijdag', emoji: 'clock12', kans: 1,
    test: (t, ctx) => ctx.weekdag === 5 && /(\b12 ?uur\b|\b12[:.]00\b|\btwaalf uur\b|kroketmoment|lekkerkroketje|heilig(e)? moment)/.test(t) },
  // De tavernehoek is het heilige huisonderwerp (zie eerHuisonderwerpen) én een kroeghoek: de klap.
  // Wie hem "laadt", maakt zich op om uit te delen.
  { key: 'tavernehoekladen', emoji: 'tavernehoekladen', kans: 0.8,
    test: (t) => /tavernehoek/.test(t) && /\b(laad|laadt|laden|geladen|lading|opladen)\b/.test(t) },
  { key: 'tavernehoek', emoji: 'tavernehoek', kans: 0.7,
    test: (t) => /tavernehoek/.test(t) },
  // "Benito vechten bij de paardenstal, 16:00 sharp": vóór de Benito-regel, de uitdaging gaat voor.
  { key: 'uitdaging', emoji: 'paardenstal', kans: 0.7,
    test: (t) => /\b(vechten|uitvechten|kom maar op|buiten afrekenen|daag je uit|daag ik je uit|paardenstal|16[:.]00 sharp)\b/.test(t)
      || /\b1 ?(tegen|vs|v) ?1\b/.test(t) },
  { key: 'dreiging', emoji: 'tavernehoekladen', kans: 0.7,
    test: (t) => /\b(wacht maar af|wacht jij maar|je bent de volgende|let maar op|pas maar op|messen geslepen|wraak|ik krijg je|ik pak je|ik kom je halen)\b/.test(t) },
  { key: 'hr', emoji: 'naarhr', kans: 0.8,
    test: (t) => /\b(hr|personeelszaken)\b|\bongepast|grensoverschrijdend/.test(t) },
  // Benito M. (een gast) en zijn managementtaal. Zacht en een lage kans: hij wordt vaak aangesproken.
  { key: 'benito', emoji: 'shhhbenito', kans: 0.35, zacht: true,
    test: (t) => /\bbenito\b|brand heat|champions league|snackroadmap|dit bedrijf bestaat/.test(t) },
  { key: 'jargon', emoji: 'briefcase', kans: 0.8,
    test: (t) => /\b(ownership|synergie|kpi'?s?|sparren|deliverables?|alignen|aligned|stakeholders?|roadmap|scalen|mindset|proactief|helicopterview|quick wins?|low hanging fruit|bandbreedte|in de lead)\b/.test(t) },
  { key: 'complot', emoji: 'illuminati-kroket', kans: 0.8,
    test: (t) => /\b(complot|samenzwering|geheim|illuminati|doofpot|verborgen hand)\b/.test(t) },
  { key: 'pech', emoji: 'krokethaatmij', kans: 0.8,
    test: (t) => /\b(haat mij|haat me|game over|niet mijn dag|niet mn dag|niet m'n dag|vergokt|pech)\b/.test(t) },
  { key: 'verloren', emoji: ['krokethaatmij', 'sad-cat'], kans: 0.8,
    test: (t) => /\b(punten kwijt|alles kwijt|blut|nul punten|0 punten|alles verloren|weer verloren)\b/.test(t)
      || (/\b(vetbad|offer|geofferd)\b/.test(t) && /\b(kwijt|weg|verloren|mislukt)\b/.test(t)) },
  { key: 'feest', emoji: 'kroket_popper', kans: 0.5, zacht: true,
    test: (t) => /\b(gewonnen|jackpot|kampioen|geslaagd)\b/.test(t) },
  { key: 'casino', emoji: 'ffcasino', kans: 0.6, zacht: true,
    test: (t) => /\b(casino|gokken|gokje|gokkast|fiches|all ?in|dubbel of niks|hoger ?lager|roulette|blackjack)\b/.test(t) },
  { key: 'lenen', emoji: 'elmo-money', kans: 0.7,
    test: (t) => /\b(lenen|leen me|schuld|je bent me|ben je me|terugbetalen|terug betalen|wissel)\b/.test(t) },
  { key: 'excuses', emoji: 'shame-nun', kans: 0.8,
    test: (t) => /\b(sorry|sorrie|excuses|mijn fout|my bad|het spijt me|sry)\b/.test(t) },
  { key: 'komtgoed', emoji: 'saluting_face', kans: 0.7,
    test: (t) => /\b(komt goed|ik regel het|regel ik|doe ik|ik fix het|fix ik|consider it done|wordt geregeld)\b/.test(t) },
  { key: 'bluf', emoji: 'billed_cap', kans: 0.7,
    test: (t) => /(\bik zweer( het)?\b|\bzweer het\b|\becht waar\b|\b100 ?%|\bhonderd procent\b|\bgeen grap\b)/.test(t) },
  { key: 'opscheppen', emoji: 'clown_face', kans: 0.5,
    test: (t) => /\b(makkelijk|ez|easy|ik ben de beste|de beste van|ongeslagen|niemand kan mij|piece of cake|eitje)\b/.test(t) },
  { key: 'knockout', emoji: 'tavernehoek', kans: 0.5, zacht: true,
    test: (t) => /\b(knock ?out|gesloopt|vernederd|owned|rekt)\b|\bk\.o\./.test(t) },
  { key: 'afwezig', emoji: 'candle', kans: 0.8,
    test: (t) => /\b(ben ziek|ziek thuis|griep|koorts|ben er niet|kan niet komen|afwezig|op vakantie|ben weg vandaag)\b/.test(t) },
  { key: 'vies', emoji: 'nauseated_face', kans: 0.8,
    test: (t) => /\b(vies|gadverdamme|gatverdamme|gadver|bah|walgelijk|smerig|kotsen|snack ?hel)\b/.test(t) },
  { key: 'frikandel', emoji: 'eyes', kans: 0.5,
    test: (t) => /frikandel/.test(t) },
  // Snacks met een eigen emoji in de werkruimte (verzoek van de eigenaar: vaker eigen emoji).
  { key: 'bosschebol', emoji: 'bosschebol', kans: 0.8,
    test: (t) => /bossche ?bol/.test(t) },
  { key: 'worstenbrood', emoji: 'worstenbrood', kans: 0.8,
    test: (t) => /worstenbrood/.test(t) },
  { key: 'kaas', emoji: 'lekker-kaasje', kans: 0.6,
    test: (t) => /\bkaas(je|jes|souffle|souffles)?\b/.test(t) },
  { key: 'snackbar', emoji: 'snackbar', kans: 0.5,
    test: (t) => /\b(snackbar|cafetaria|patatzaak|febo)\b/.test(t) },
  // De eigen emoji voor wat de groep vaak zegt. Achter de snacks en vóór "lekker": een kroket die
  // iemand "triest" vindt, krijgt geen lekker-kroketje.
  { key: 'ongeloof', emoji: 'dameenjijnie', kans: 0.6, zacht: true,
    test: (t) => /\b(meen je dat|meen je dit|meen je niet|meent u dat|dat meen je|da meen jij nie|no way|dat kan niet waar zijn)\b|\bserieus ?\?/.test(t) },
  { key: 'watnouweer', emoji: 'watnouweer', kans: 0.5, zacht: true,
    test: (t) => /\b(wtf|wat is dit nou|wat nou weer|wat gebeurt hier|wat zie ik nou|wat de fuck|wat de neuk)\b/.test(t) },
  { key: 'triest', emoji: 'nietzotriest', kans: 0.6, zacht: true,
    test: (t) => /\b(triest|zielig|zielie|deprimerend)\b/.test(t) },
  { key: 'janken', emoji: 'huilie', kans: 0.5, zacht: true,
    test: (t) => /\b(huil|huilen|huilt|janken|jank|boehoe|oneerlijk|niet eerlijk|unfair)\b/.test(t) },
  { key: 'hihi', emoji: 'hihi', kans: 0.6, zacht: true,
    test: (t) => /\b(hihi+|hehe+|muhaha+|stiekem|leedvermaak)\b/.test(t) },
  { key: 'saai', emoji: 'watplezier', kans: 0.6, zacht: true,
    test: (t) => /\b(saa+i+|wat een plezier|leuk hoor|gezellig hoor|top dit hoor)\b/.test(t) },
  { key: 'hoppa', emoji: 'party_popper', kans: 0.5, zacht: true,
    test: (t) => /\b(hoppa|handjes in de lucht|polonaise)\b/.test(t) },
  { key: 'onbekende', emoji: 'wiebenjij', kans: 0.6, zacht: true,
    test: (t) => /\bwie (ben jij|ben je|is dit|is dat|is die|zijn jullie)\b/.test(t) },
  { key: 'tijdverspilling', emoji: 'nuttigbestede', kans: 0.6, zacht: true,
    test: (t) => /\b(nuttig|nuttige|productief|productieve|tijdverspilling|zonde van (de|mijn) tijd)\b/.test(t) },
  { key: 'lekker', emoji: 'lekker_kroketje', kans: 0.25,
    test: (t) => /\b(lekker|heerlijk|smaakt|smullen)\b/.test(t) || (/kroket/.test(t) && /\b(gegeten|op|gehaald|besteld)\b/.test(t)) },
  { key: 'kroketgod', emoji: 'eye', kans: 0.6,
    test: (t, ctx) => !!ctx.noemtKroketGodZonderMentie },
  { key: 'maandag', emoji: 'this-is-fine', kans: 0.7,
    test: (t, ctx) => /maandag/.test(t) && (ctx.weekdag === 1 || /\b(hekel|bah|zwaar|moe|ugh|alweer|haat)\b/.test(t)) },
  { key: 'nacht', emoji: 'owl', kans: 0.5,
    test: (t, ctx) => ctx.uur >= 0 && ctx.uur < 5 },
  { key: 'vroeg', emoji: 'rooster', kans: 0.5,
    test: (t, ctx) => ctx.uur >= 5 && ctx.uur < 7 },
  // Heel af en toe (verzoek van de eigenaar): een bericht van Quinty of over haar. Achteraan en
  // zacht, anders zou elk bericht van haar de andere regels en de slimme laag blokkeren.
  { key: 'quinty', emoji: 'quintrippy', kans: 0.15, zacht: true,
    test: (t, ctx) => !!ctx.quinty || /quint/.test(t) },
];

// Het palet van de slimme laag: de klasse die het model noemt → de emoji (of een lijstje waaruit
// geloot wordt). "geen" is meestal het juiste antwoord, en het model moet dat ook weten. Na de eerste
// zes: eigen emoji van de werkruimte (verzoek van de eigenaar), bij dezelfde frequentie dus vaker eigen
// in plaats van vaker. De eigen emoji van december 2026 staan in bestaande klassen waar ze hetzelfde
// zeggen (zeuren, sterk, feest, verbazing), en anders in een eigen klasse.
const SLIM_PALET = {
  sarcasme: { emoji: 'smirk', betekenis: 'het bericht is duidelijk sarcastisch of ironisch' },
  zeuren: { emoji: ['face_with_rolling_eyes', 'huilie', 'nietzotriest'], betekenis: 'iemand zeurt, jammert of doet zielig over iets kleins' },
  drama: { emoji: 'popcorn', betekenis: 'er is ruzie of drama tussen leden aan de gang' },
  sterk: { emoji: ['fire', 'tavernehoek'], betekenis: 'iemand maakt een rake opmerking of een sterk punt' },
  gelijk: { emoji: 'crown', betekenis: 'iemand heeft overduidelijk gelijk' },
  oordeel: { emoji: 'scales', betekenis: 'er ligt een discussie die om een oordeel vraagt' },
  onnozel: { emoji: 'facepalm', betekenis: 'iemand doet of zegt iets onnozels' },
  chaos: { emoji: 'this-is-fine', betekenis: 'alles loopt in de soep, maar iemand doet alsof het prima gaat' },
  afkeer: { emoji: 'ohhellno', betekenis: 'een voorstel of idee dat echt niet kan' },
  terugkaatsen: { emoji: 'uno_reverse', betekenis: 'iemand kaatst een verwijt of plaagstoot terug naar de afzender' },
  schande: { emoji: 'shame-nun', betekenis: 'iemand bekent iets beschamends' },
  feest: { emoji: ['party_parrot', 'kroket_popper'], betekenis: 'goed nieuws of iets om te vieren' },
  verdriet: { emoji: 'sad-cat', betekenis: 'iemand is teleurgesteld of verdrietig' },
  geld: { emoji: 'elmo-money', betekenis: 'het gaat over geld, punten of rijk worden' },
  stoer: { emoji: 'deal_with_it_parrot', betekenis: 'iemand doet overdreven stoer of zelfverzekerd' },
  paniek: { emoji: 'panic', betekenis: 'haast, een deadline of paniek' },
  ongemak: { emoji: 'awkward', betekenis: 'een pijnlijke of ongemakkelijke opmerking' },
  verbazing: { emoji: ['omgcat', 'dameenjijnie'], betekenis: 'iets onverwachts, schokkends of ongelooflijks' },
  pech: { emoji: 'krokethaatmij', betekenis: 'iemand heeft pech of verliest in het spel' },
  gokken: { emoji: 'ffcasino', betekenis: 'iemand wil (weer) gokken of meer inzetten' },
  ongepast: { emoji: 'naarhr', betekenis: 'iemand maakt een ongepaste, grove of grensoverschrijdende opmerking' },
  tijdverspilling: { emoji: 'nuttigbestede', betekenis: 'het gesprek is overduidelijk tijdverspilling onder werktijd' },
  verwarring: { emoji: 'watnouweer', betekenis: 'iets raars of onbegrijpelijks waar niemand iets van snapt' },
  dreiging: { emoji: 'tavernehoekladen', betekenis: 'iemand dreigt plagerig met wraak of een afrekening' },
  uitdaging: { emoji: 'paardenstal', betekenis: 'iemand daagt een ander uit om het uit te vechten' },
  ondeugend: { emoji: 'hihi', betekenis: 'een ondeugend plagerijtje, een streek of leedvermaak' },
  saai: { emoji: 'watplezier', betekenis: 'iemand vindt iets saai of juicht overduidelijk gespeeld' },
  onbekend: { emoji: 'wiebenjij', betekenis: 'er duikt iemand onbekends op, of iemand die nooit iets zegt' },
};
const SLIM_KLASSEN = [...Object.keys(SLIM_PALET), 'geen'];

// Het palet met de opgenomen emoji erbij: elk een eigen klasse `eigen1`, `eigen2`, … in de volgorde van
// `extra`. Kort en alleen letters en cijfers, en niet de emojinaam zelf: kiesKlasse leest in het
// modelantwoord niets anders dan letters en cijfers, de classificatie krijgt maar een paar tokens, en een
// naam kan tot 100 tekens lang zijn en - of _ bevatten (vet-spat en vet_spat zijn twee emoji). slimEmoji
// zet de klasse terug via ditzelfde palet, dus geef beide dezelfde `extra`.
function slimPalet(extra = []) {
  const palet = { ...SLIM_PALET };
  extra.forEach((e, i) => { palet[`eigen${i + 1}`] = { emoji: e.naam, betekenis: e.betekenis }; });
  return { palet, klassen: [...Object.keys(palet), 'geen'] };
}

// De klasse van de slimme laag → de emoji. Is de Kroket God het met Sander eens (hij heeft gelijk
// of maakt een sterk punt), dan zijn eigen :santi-jatoch: in plaats van kroon of vuur (verzoek van
// de eigenaar, zoals :quintrippy: bij Quinty).
function slimEmoji(klasse, { sander = false, rng = Math.random, extra = [] } = {}) {
  if (sander && (klasse === 'gelijk' || klasse === 'sterk')) return 'santi-jatoch';
  const emoji = (extra.length ? slimPalet(extra).palet : SLIM_PALET)[klasse]?.emoji;
  return emoji ? loot(alsLijst(emoji), rng) : null;
}

// Laag / normaal / hoog (dashboard). `regelFactor` vermenigvuldigt de kans van elke regel,
// `slimKans` is het deel van de berichten zonder regel dat de slimme laag te zien krijgt.
// LAAG is de standaard (keuze van de eigenaar): een emoji van de Kroket God moet iets bijzonders
// blijven, en dat is hij alleen als hij zelden komt.
// Het schrijven (kiesSchrijfEmoji): `schrijfKans` is de kans dat een passende eigen emoji ook echt
// wordt aangereikt, `schrijfPerUur` het plafond over de Kroket God en alle gasten samen. `benitoKans`:
// de kans op :shhhbenito: onder een lang of schreeuwerig bericht van Benito (zie verdientShhh).
const FREQUENTIES = {
  laag: { perUur: 3, perPersoonMs: 60 * 60_000, regelFactor: 0.5, slimKans: 0.1, schrijfKans: 0.3, schrijfPerUur: 2, benitoKans: 0.15 },
  normaal: { perUur: 8, perPersoonMs: 20 * 60_000, regelFactor: 1, slimKans: 0.25, schrijfKans: 0.5, schrijfPerUur: 4, benitoKans: 0.25 },
  hoog: { perUur: 15, perPersoonMs: 8 * 60_000, regelFactor: 1, slimKans: 0.5, schrijfKans: 0.8, schrijfPerUur: 8, benitoKans: 0.4 },
};
const FREQUENTIE_STANDAARD = 'laag';
const frequentie = (naam) => FREQUENTIES[naam] || FREQUENTIES[FREQUENTIE_STANDAARD];

// De eerste regel die raak is, en of zijn kans valt. { regel, raak: true, emoji|null } of null
// als geen regel past. `emoji` is null als de regel wel paste maar de worp misliep: dan krijgt
// het bericht niets, ook niet van de slimme laag.
function kiesRegel(tekst, ctx = {}, { factor = 1, rng = Math.random, extra = [] } = {}) {
  const t = normaliseer(tekst);
  const regel = [...REGELS, ...zinRegels(extra)].find(r => r.test(t, ctx));
  if (!regel) return null;
  const valt = rng() < regel.kans * factor;
  if (!valt && regel.zacht) return null;
  return { key: regel.key, emoji: valt ? loot(alsLijst(regel.emoji), rng) : null };
}

// Mag er nu een emoji op een bericht van `userId`? `log` is de lijst van eerdere reacties
// [{ userId, ts }]; alleen het laatste uur telt.
function magReageren(log, userId, nu, freq) {
  const recent = (log || []).filter(r => nu - r.ts < 3_600_000);
  if (recent.length >= freq.perUur) return false;
  return !recent.some(r => r.userId === userId && nu - r.ts < freq.perPersoonMs);
}

function naReactie(log, userId, nu) {
  return [...(log || []).filter(r => nu - r.ts < 3_600_000), { userId, ts: nu }];
}

// ── Zelf schrijven ─────────────────────────────────────────────────────────────
// De Kroket God en de gasten mogen een eigen emoji ook zelf gebruiken, maar alleen als er een past
// bij het bericht waarop ze reageren, en zelden. Dezelfde regels als hierboven zeggen wat past; hier
// tellen alleen de eigen emoji, en de volgorde van de regels geldt nog steeds. Is het vorige bericht
// van Benito, dan krijgt wie hem antwoordt :shhhbenito: aangereikt (Benito zelf nooit).
// Geeft de emoji-naam of null. Het model krijgt hem aangereikt (schrijfTipRegel) en mag hem weglaten.
const isBenito = (naam) => /\bbenito\b/i.test(String(naam ?? ''));
const toegestaanVoor = (emoji, schrijver) => !EIGEN_EMOJI[emoji]?.nietVoor?.test(String(schrijver ?? ''));

function kiesSchrijfEmoji(tekst, { schrijver = '', vorigeSpreker = '', kans = 0.3, rng = Math.random, extra = [] } = {}) {
  let kandidaten = [];
  if (isBenito(vorigeSpreker) && toegestaanVoor('shhhbenito', schrijver)) kandidaten = ['shhhbenito'];
  if (!kandidaten.length) {
    const t = normaliseer(tekst);
    const opgenomen = new Set(extra.map(e => e.naam));
    for (const regel of [...REGELS, ...zinRegels(extra)]) {
      const eigen = alsLijst(regel.emoji).filter(e => (EIGEN_EMOJI[e] || opgenomen.has(e)) && toegestaanVoor(e, schrijver));
      if (eigen.length && regel.test(t, {})) { kandidaten = eigen; break; }
    }
  }
  if (!kandidaten.length) return null;
  const emoji = loot(kandidaten, rng);
  return rng() < kans ? emoji : null;
}

// De zin die het model krijgt: wat de emoji betekent, en dat hij mag maar niet moet.
function schrijfTipRegel(emoji, extra = []) {
  const e = EIGEN_EMOJI[emoji] || extra.find(x => x.naam === emoji);
  if (!e) return '';
  return `EIGEN EMOJI (mag, hoeft niet): de werkruimte heeft :${emoji}: ("${e.zin}"), voor ${e.betekenis}. ` +
    'Past hij bij wat je zegt, zet hem dan één keer in je tekst, niet als eerste woord en niet onder de ondertekening. Past hij niet, laat hem dan weg.';
}

// De rem op het schrijven: `log` is een lijst tijdstippen van eerder aangereikte emoji.
function magSchrijfTip(log, nu, freq) {
  return (log || []).filter(ts => nu - ts < 3_600_000).length < freq.schrijfPerUur;
}

function naSchrijfTip(log, nu) {
  return [...(log || []).filter(ts => nu - ts < 3_600_000), nu];
}

// :shhhbenito: onder een bericht van Benito zelf (verzoek van de eigenaar: zelden), alleen als hij
// doordramt of schreeuwt: een lang bericht, of drie woorden achter elkaar in hoofdletters. De
// ondertekening ("— Benito M.") telt niet mee.
function verdientShhh(tekst) {
  const kern = String(tekst ?? '').replace(/\s*—[^\n]*$/, '').replace(/:[a-z0-9_+'-]+:/g, ' ');
  const lang = kern.replace(/\s+/g, ' ').trim().length >= 160;
  const schreeuwt = /\b[A-Z]{3,}[!?.,]*(?:\s+[A-Z0-9]{2,}[!?.,]*){2,}/.test(kern);
  return lang || schreeuwt;
}

module.exports = {
  REGELS, SLIM_PALET, SLIM_KLASSEN, FREQUENTIES, FREQUENTIE_STANDAARD, frequentie, normaliseer, kiesRegel, magReageren, naReactie,
  slimEmoji, EIGEN_EMOJI, kiesSchrijfEmoji, schrijfTipRegel, zinRegels, slimPalet, magSchrijfTip, naSchrijfTip, isBenito, verdientShhh,
};
