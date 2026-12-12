// ── De spot-emoji: de Kroket God paneert zelf ────────────────────────────────
//
// Na een zondebok-aanwijzing, een toegekende gele of rode kaart of een casinoverlies op de hoogste
// inzet giet de Kroket God soms zelf een emoji over het doelwit, en zet hem met een sneer in het
// kanaal. Hooguit 2 per ISO-week (Amsterdam), nooit twee keer achter elkaar hetzelfde doelwit, en
// bij elke aanleiding een kans van 40 %. Zie "Herziening 3" en punt 7 van "Herziening 4" in
// docs/superpowers/specs/2026-12-10-emojigieterij-design.md.
//
// Deze module is het pure deel: de kans en het plafond (magSpotten, boekSpot), de vraag aan het model
// (spotVraag: de regie van lib/regisseur.js met een aanvulling), het antwoord lezen (leesSpot), de
// terugval (kiesSpot) en het bericht (spotBericht). Eén modelaanroep levert scène, zin en sneer; het
// tekenen gaat daarna door lib/emojimaker.js (maakEmoji met een kant-en-klare regie), het uploaden en
// posten doet index.js (spotEmoji).
//
// De zin komt in de GIF en die ziet de hele werkruimte: nooit een naam van een lid, en geen woord uit
// de bijnaam van het doelwit. De naam staat alleen in de sneer, als bijnaam en zonder ping.
//
// Puur: geen klok, geen Math.random, geen I/O. Tijd (nu) en toeval (rng) geeft de aanroeper mee.

'use strict';

const { SYSTEEM, MAX_IDEE, MAX_RECENT, leesRegie, eigenVelden, lokaleRegie, schoonTekst, makerToets, sluitHaak } = require('./regisseur.js');
const { toetsZin, bevatLedennaam, MAX_TEKENS } = require('./emojigieterij.js');
const { isUitKarakter } = require('./karakter.js');
const { wrapOnvertrouwd, schoonProfielVeld } = require('../prompt-safety.js');

const MAX_SPOT_WOORDEN = 4;
const MAX_SNEER = 200;
const KANS = 0.4;
const PLAFOND = 2;
const MAX_ANTWOORD = 20_000; // zoveel tekens van het antwoord worden doorzocht (zoals in de regisseur)
const MAX_POGINGEN = 64;
const DAG_MS = 86_400_000;

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// zin: de vaste emojizin als het model uitvalt. sneer(naam): de vaste sneer. opdracht: wat er gebeurde,
// voor het model; het doelwit heet daarin "het doelwit", zijn bijnaam staat omheind in de vraag.
const AANLEIDINGEN = Object.freeze({
  zondebok: Object.freeze({
    zin: 'ZONDEBOK!',
    sneer: (naam) => `De Kroket God heeft ${naam} als zondebok gepaneerd. De straf is voorbij, deze emoji blijft.`,
    opdracht: 'Het doelwit is zojuist als zondebok aangewezen: de Kroket God koos hem uit om de zonden van het genootschap te dragen.',
  }),
  kaart: Object.freeze({
    zin: 'GEEL!',
    sneer: (naam) => `De Raad heeft gesproken en ${naam} zit aan de kant. De Kroket God gaf er een aandenken bij, in heet vet gegoten.`,
    opdracht: 'De Raad heeft het doelwit zojuist een kaart gegeven: hij is geschorst en zit voorlopig niet aan de frituurtafel.',
  }),
  casino: Object.freeze({
    zin: 'HET HUIS WINT',
    sneer: (naam) => `${naam} zette het maximum in en het huis won. De Kroket God heeft dit moment voor de eeuwigheid gefrituurd.`,
    opdracht: 'Het doelwit verloor zojuist in het casino van de Kroket God, op de hoogste inzet die het huis toestaat.',
  }),
});

// Een rode kaart (de tweede gele in één week) is dezelfde aanleiding 'kaart', met kleur 'rood': een eigen
// zin, sneer en opdracht, want GEEL! onder een rode kaart klopt niet.
const KAART_ROOD = Object.freeze({
  zin: 'ROOD!',
  sneer: (naam) => `Twee keer geel is rood: ${naam} is een volle dag geschorst. De Kroket God goot er een aandenken bij, in heet vet.`,
  opdracht: 'De Raad heeft het doelwit zojuist een rode kaart gegeven: zijn tweede gele kaart deze week, dus een volle dag geschorst. Vandaag zit hij niet meer aan de frituurtafel.',
});

// De zin, sneer en opdracht bij een aanleiding (en bij een kaart de kleur). null als hij onbekend is.
function aanleidingVan(aanleiding, kleur) {
  if (!Object.hasOwn(AANLEIDINGEN, aanleiding)) return null;
  return aanleiding === 'kaart' && kleur === 'rood' ? KAART_ROOD : AANLEIDINGEN[aanleiding];
}

// ── Kans en plafond ──────────────────────────────────────────────────────────

const AMS_DAG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });

// De ISO-week van een moment, in Amsterdamse tijd: '2026-W50'. De week hoort bij het jaar van zijn
// donderdag (1 januari 2027 valt in 2026-W53). '' bij een onbruikbaar moment.
function isoWeek(nu) {
  if (!Number.isFinite(nu)) return '';
  const p = Object.fromEntries(AMS_DAG.formatToParts(new Date(nu)).map((x) => [x.type, x.value]));
  const dag = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
  const weekdag = (new Date(dag).getUTCDay() + 6) % 7; // maandag 0
  const donderdag = new Date(dag + (3 - weekdag) * DAG_MS);
  const jaar = donderdag.getUTCFullYear();
  const week = Math.floor((donderdag.getTime() - Date.UTC(jaar, 0, 1)) / (7 * DAG_MS)) + 1;
  return `${jaar}-W${String(week).padStart(2, '0')}`;
}

// staat: { week, aantal, laatsteDoel, ts } (emojigieterij.json, onder `spot`). Eerst de vaste regels
// (doelwit, niet hetzelfde als de vorige keer, het weekplafond), dan pas het toeval.
function magSpotten(staat, { doel, nu, rng, kans = KANS, plafond = PLAFOND } = {}) {
  if (!doel) return false;
  const s = isObject(staat) ? staat : {};
  if (s.laatsteDoel === doel) return false;
  const dezeWeek = s.week === isoWeek(nu) ? Number(s.aantal) || 0 : 0;
  if (dezeWeek >= plafond) return false;
  const x = typeof rng === 'function' ? Number(rng()) : NaN;
  return Number.isFinite(x) && x < kans;
}

// Een nieuwe staat na een geplaatste spot-emoji; de oude blijft heel.
function boekSpot(staat, { doel, nu } = {}) {
  const s = isObject(staat) ? staat : {};
  const week = isoWeek(nu);
  return { week, aantal: (s.week === week ? Number(s.aantal) || 0 : 0) + 1, laatsteDoel: doel, ts: nu };
}

// ── De vraag aan het model ───────────────────────────────────────────────────

// Achter de SYSTEEM van de regisseur: alles over scènes blijft gelden, dit komt erbij.
const AANVULLING = [
  '',
  'SPOT-EMOJI. Dit keer geeft geen lid een zin: de Kroket God giet zelf een emoji om het doelwit te bespotten, om de aanleiding in de vraag. De bijnaam van het doelwit staat tussen de markeringen.',
  'Zet in hetzelfde JSON-object twee velden erbij:',
  `- zin: de tekst op de emoji, 1 tot ${MAX_SPOT_WOORDEN} woorden en hoogstens ${MAX_TEKENS} tekens, alleen letters, cijfers en : ! ? ' . , -. Nooit een naam of bijnaam: de hele werkruimte ziet deze emoji.`,
  `- sneer: één of twee spottende zinnen (hoogstens ${MAX_SNEER} tekens) die de Kroket God bij de emoji in het kanaal zet. Noem het doelwit daarin bij zijn bijnaam. Geen vermeldingen, links of emoji-codes.`,
  'De scène hoort bij jouw zin. Het veld verhaal mag leeg blijven.',
].join('\n');

// aanleiding: een sleutel van AANLEIDINGEN (kleur: 'rood' bij een rode kaart). bijnaam: van het doelwit,
// geschoond (schoonProfielVeld) en omheind. recent: de ideeën van eerdere emoji, de laatste MAX_RECENT gaan
// mee. null bij een onbekende aanleiding.
function spotVraag(aanleiding, { bijnaam, recent = [], kleur } = {}) {
  const a = aanleidingVan(aanleiding, kleur);
  if (!a) return null;
  const naam = typeof bijnaam === 'string' ? schoonProfielVeld(bijnaam) : null;
  const ideeen = (Array.isArray(recent) ? recent.slice(-MAX_RECENT) : []).map((i) => schoonTekst(i, MAX_IDEE)).filter(Boolean);
  const delen = [];
  if (naam) delen.push(wrapOnvertrouwd('Bijnaam van het doelwit', naam));
  if (ideeen.length) delen.push(wrapOnvertrouwd('Recent gebruikte ideeën', ideeen.map((i) => `- ${i}`).join('\n')));
  delen.push(`Aanleiding: ${a.opdracht}`);
  delen.push('Bedenk de zin, de sneer en de scène. Antwoord alleen met JSON.');
  return { systeem: `${SYSTEEM}\n${AANVULLING}`, vraag: delen.join('\n\n') };
}

// ── Het antwoord lezen ───────────────────────────────────────────────────────

// De velden zin en sneer: uit het eerste {…}-blok dat als JSON leest en een van beide heeft, in het
// object zelf of één laag dieper ({"scene": {…}, "zin": …}).
function spotVelden(tekst) {
  const s = tekst.slice(0, MAX_ANTWOORD);
  for (let van = s.indexOf('{'), n = 0; van !== -1 && n < MAX_POGINGEN; van = s.indexOf('{', van + 1), n++) {
    const tot = sluitHaak(s, van);
    if (tot === -1) continue;
    let obj;
    try { obj = JSON.parse(s.slice(van, tot + 1)); } catch { continue; }
    if (!isObject(obj)) continue;
    const lagen = [obj, ...Object.values(obj).filter(isObject)];
    const veld = (k) => lagen.map((o) => o[k]).find((v) => typeof v === 'string');
    const zin = veld('zin'), sneer = veld('sneer');
    if (zin !== undefined || sneer !== undefined) return { zin, sneer };
  }
  return {};
}

// De zin: door toetsZin (opmaak, tekens, lengte, namen van leden), hooguit MAX_SPOT_WOORDEN woorden, en
// geen woord van vier letters of meer uit de bijnaam van het doelwit (makerToets). null als hij niet deugt.
function schoonZin(zin, { leden, negeer, bijnaam }) {
  if (typeof zin !== 'string') return null;
  const toets = toetsZin(zin, { leden: isObject(leden) ? leden : {}, negeer: negeer instanceof Set ? negeer : new Set() });
  if (!toets.ok || toets.woorden.length > MAX_SPOT_WOORDEN) return null;
  return makerToets(String(bijnaam || ''))(toets.zin) ? null : toets.zin;
}

// Te lang: afgekort op een woordgrens, met een beletselteken (samen hoogstens max tekens).
function kortAf(tekst, max) {
  if (tekst.length <= max) return tekst;
  const stuk = schoonTekst(tekst, max - 1);
  const spatie = stuk.lastIndexOf(' ');
  return `${(spatie > max / 2 ? stuk.slice(0, spatie) : stuk).replace(/[\s,;:–-]+$/u, '')}…`;
}

// De sneer gaat het kanaal in. Schoon zoals het verhaal (geen vermeldingen, @here, links, kanaal- of
// emoji-codes, backticks), hooguit MAX_SNEER tekens, met de bijnaam van het doelwit erin en binnen het
// karakter van de Kroket God. null als hij niet deugt.
function schoonSneer(sneer, bijnaam) {
  const tekst = kortAf(schoonTekst(sneer, 1000, { domeinen: true }), MAX_SNEER);
  if (!tekst || !bevatLedennaam(tekst, { doel: { bijnaam: String(bijnaam || '') } })) return null;
  return isUitKarakter(tekst) ? null : tekst;
}

// tekst: het antwoord van het model. heeftFiguur, leden, negeer: zoals de regisseur ze krijgt. bijnaam:
// van het doelwit (niet in de zin, niet in grapTekst of idee, wel in de sneer).
// Geeft { scene, eigen, zin, sneer }: scene een Scene zonder verhaal (of null), eigen de velden die het
// model zelf invulde, zin en sneer geschoond (of null). null als niets bruikbaar is. Gooit nooit.
function leesSpot(tekst, opties) {
  try {
    if (typeof tekst !== 'string') return null;
    const { heeftFiguur, leden, negeer, bijnaam = '' } = isObject(opties) ? opties : {};
    const scene = leesRegie(tekst, { heeftFiguur, leden, negeer, maker: String(bijnaam || '') });
    const velden = spotVelden(tekst);
    const zin = schoonZin(velden.zin, { leden, negeer, bijnaam });
    const sneer = schoonSneer(velden.sneer, bijnaam);
    if (!scene && !zin && !sneer) return null;
    return { scene: scene ? { ...scene, verhaal: '' } : null, eigen: scene ? eigenVelden(tekst) : null, zin, sneer };
  } catch {
    return null;
  }
}

// ── Terugval en bericht ──────────────────────────────────────────────────────

// De vaste sneer, door dezelfde schoonmaak: een bijnaam met opmaak pingt niemand.
function vasteSneer(aanleiding, bijnaam, { kleur } = {}) {
  const a = aanleidingVan(aanleiding, kleur);
  if (!a) return '';
  const naam = String(bijnaam || '').replace(/\s+/g, ' ').trim() || 'Een sterveling';
  return kortAf(schoonTekst(a.sneer(naam), 1000, { domeinen: true }), MAX_SNEER);
}

// Wat er gegoten en gepost wordt. gelezen: leesSpot (of null als het model uitviel). Wat het model goed
// leverde, blijft; de rest wordt de vaste zin, de vaste sneer of de lokale regie (op de uiteindelijke
// zin). regie gaat zo naar maakEmoji (opties.regie): { scene, eigen }, eigen null voor de lokale regie.
// rng: () => [0,1). lees: { heeftFiguur, leden, negeer }. kleur: 'rood' bij een rode kaart. null bij een
// onbekende aanleiding.
function kiesSpot(aanleiding, { gelezen, bijnaam, rng, lees, kleur } = {}) {
  const a = aanleidingVan(aanleiding, kleur);
  if (!a) return null;
  const g = isObject(gelezen) ? gelezen : {};
  const zin = g.zin || a.zin;
  const sneer = g.sneer || vasteSneer(aanleiding, bijnaam, { kleur });
  const regie = g.scene
    ? { scene: g.scene, eigen: Array.isArray(g.eigen) ? g.eigen : [] }
    : { scene: { ...lokaleRegie(zin, rng, { ...(isObject(lees) ? lees : {}), maker: String(bijnaam || '') }), verhaal: '' }, eigen: null };
  return { zin, sneer, regie };
}

// Het bericht in het kanaal: de sneer (letterlijk: verbatim, dus geen links of vermeldingen), de GIF en
// de ondertekening.
function spotBericht({ sneer, url, zin }) {
  return {
    text: sneer,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: sneer, verbatim: true } },
      { type: 'image', image_url: url, alt_text: `Spot-emoji: ${zin}` },
      { type: 'context', elements: [{ type: 'mrkdwn', text: '⚜️ _Gepaneerd door de Kroket God_' }] },
    ],
  };
}

module.exports = {
  AANLEIDINGEN, KAART_ROOD, MAX_SPOT_WOORDEN, MAX_SNEER, KANS, PLAFOND,
  isoWeek, magSpotten, boekSpot, spotVraag, leesSpot, kiesSpot, vasteSneer, spotBericht,
};
