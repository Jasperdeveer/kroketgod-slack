// ── Emojigieterij: een zin in heet vet gieten ────────────────────────────────
//
// Een lid typt `/kroketgod paneer <zin>` en de Kroket God giet die zin in een bewegende Slack-emoji
// (128×128 GIF). Deze module is het pure deel: de zin toetsen (opmaak, tekens, lengte, namen van
// leden), een emojinaam voorstellen, het genre kiezen, de lijst voorstellen bijhouden en de vaste
// teksten van de Kroket God. Het tekenen zelf doet lib/memebeeld.js; het boeken, R2 en Slack staan
// in index.js. Zie docs/superpowers/specs/2026-12-10-emojigieterij-design.md.
//
// Puur: geen I/O, geen klok, geen Math.random — de aanroeper geeft tijd en id's mee.

'use strict';

const KOSTEN = 3;
// Eén betaalde emoji per lid per uur (het testkanaal is gratis en onbeperkt).
const UUR_MS = 60 * 60_000;
const MAX_WOORDEN = 6;
const MAX_TEKENS = 40;
const MAX_WOORDLENGTE = 14;
const MAX_NAAM = 20;
const EMOJI_MAX_BYTES = 125_000;
const MAX_VOORSTELLEN = 60;
const MAX_GENRES = 12;
// De betekenis die de eigenaar bij opnemen geeft, gaat de prompt van de slimme laag in en via de
// schrijftip ook de systeemprompt, die al tegen het tokenplafond van Groq zit. Langer wordt geweigerd
// (niet afgeknipt: een halve zin in een prompt is erger dan een nette weigering op het dashboard).
const MAX_BETEKENIS = 200;

// Trefwoorden per genre (hele woorden of woordreeksen, genormaliseerd). De volgorde telt: het eerste
// genre met een treffer wint. Sleutels zijn die van de gedeelde tekenaar in lib/memebeeld.js.
const GENRE_WOORDEN = {
  foutmelding: ['fout', 'mislukt', 'kapot', 'werkt niet', 'error', 'crash', 'storing'],
  breakingnews: ['hr', 'nieuws', 'schandaal', 'verdacht', 'breaking', 'onthulling'],
  vechtspel: ['klap', 'hoek', 'vecht', 'ko', 'knokken', 'vuist'],
  gameover: ['haat', 'pech', 'verloren', 'punten', 'verlies', 'dood'],
  neon: ['casino', 'gok', 'geld', 'jackpot', 'gokken', 'cash'],
  wordart: ['plezier', 'gezellig', 'hoera', 'saai', 'feest', 'party'],
  koortsdroom: ['wat', 'huh', 'raar', 'nou', 'vreemd', 'gek'],
  bewaking: ['wie', 'onbekend', 'nieuw', 'camera', 'verdachte', 'bewaking'],
  soap: ['triest', 'zielig', 'huil', 'drama', 'tranen', 'ach'],
  presentatie: ['vergadering', 'meeting', 'q4', 'shh', 'stil', 'agenda', 'sheet'],
  mspaint: ['uur', 'tijd', 'hihi', 'klok', 'hehe'],
  zonnestraal: ['meen', 'echt', 'serieus', 'nie', 'waarom', 'oprecht'],
};

const TUSSENVOEGSELS = new Set(['van', 'de', 'der', 'den', 'het', 'ter', 'ten', 'te', 'in', 't', 'op', 'la', 'le', 'du', 'da', 'di', 'del']);
const VULWOORDEN = new Set(['de', 'het', 'een', 'dit', 'dat', 'is', 'ook', 'weer', 'nou', 'toch', 'maar', 'wel', 'zo', 'er', 'en', 'of', 'nie', 'niet']);

// Cyrillische en Griekse letters die eruitzien als een Latijnse (Аlfa met een Cyrillische А). Vóór de
// kleine letters toegepast: de hoofdletter Н lijkt op H, de kleine н ook (in kleinkapitaal).
const LIJKERS = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S', Ү: 'Y', Һ: 'H', Ԛ: 'Q', Ԝ: 'W',
  а: 'a', в: 'b', г: 'r', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', п: 'n', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', ь: 'b', і: 'i', ј: 'j', ѕ: 's', һ: 'h', ԁ: 'd', ԛ: 'q', ԝ: 'w',
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  α: 'a', β: 'b', γ: 'y', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ω: 'w',
};
const LIJKER = new RegExp(`[${Object.keys(LIJKERS).join('')}]`, 'gu');

// Letters die NFKD niet ontleedt, naar hun gewone spelling.
const ASCII_LETTERS = { 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ł': 'l', 'đ': 'd', 'þ': 'th', 'ı': 'i' };

// Een tekst zoals een mens hem leest: NFKD (breedletters als ＡＬＦＡ en wiskundeletters als 𝐀𝐥𝐟𝐚 worden
// gewone letters, accenten vallen los en weg), lookalikes naar het Latijn, kleine letters, ß wordt ss.
function vouw(tekst) {
  return String(tekst || '').normalize('NFKD').replace(/\p{M}/gu, '').replace(LIJKER, (c) => LIJKERS[c])
    .toLowerCase().replace(/[ßøæœłđþı]/g, (c) => ASCII_LETTERS[c]);
}

// Gevouwen, en alles behalve letters en cijfers wordt een spatie.
function normaliseer(tekst) {
  return vouw(tekst).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// FNV-hash van een tekst, voor een vaste (niet willekeurige) keuze bij gelijkspel.
function hash(tekst) {
  let s = 2166136261;
  for (const c of String(tekst)) s = Math.imul(s ^ c.codePointAt(0), 16777619) >>> 0;
  return s;
}

// Alle naamdelen van een lid die niet in een zin mogen: de voornaam, de hele naam en de hele bijnaam.
// Daarbovenop: de bijnaam zonder tussenvoegsels en stopwoorden, aan elkaar ("Mr. Kroketpet" geeft
// kroketpet, "De Groene Kroket" geeft groenekroket). En alleen als de naam een echte naam naast een
// bijnaam is (anders dan de bijnaam): elk woord van de naam van meer dan drie letters, zonder
// tussenvoegsels en stopwoorden. Losse woorden uit een bijnaam (kroket, groene) zijn gewone woorden
// en tellen niet: in deze werkruimte is de naam vaak gewoon de bijnaam.
function naamdelen(lid, negeer) {
  const neg = negeer || new Set();
  const delen = new Set();
  const voeg = (d) => { if (d) delen.add(d); };
  const kaal = (t) => t.split(' ').filter((w) => w && !TUSSENVOEGSELS.has(w) && !neg.has(w));
  voeg(normaliseer(lid && lid.voornaam));
  const naam = normaliseer(lid && lid.naam);
  const bijnaam = normaliseer(lid && lid.bijnaam);
  voeg(naam);
  if (naam !== bijnaam) for (const w of kaal(naam)) if (w.length > 3) voeg(w);
  voeg(bijnaam);
  voeg(kaal(bijnaam).join(''));
  return delen;
}

// Alle aaneengesloten reeksen woorden, aan elkaar geschreven, tot max tekens: "al fa is" geeft al, alfa,
// alfais, fa, fais en is.
function reeksen(woorden, max) {
  const uit = new Set();
  for (let i = 0; i < woorden.length; i++) {
    let reeks = '';
    for (let j = i; j < woorden.length; j++) {
      reeks += woorden[j];
      if (reeks.length > max) break;
      uit.add(reeks);
    }
  }
  return uit;
}

// Een toets (tekst) => boolean: noemt de tekst een van deze naamdelen? Gevouwen (zie vouw) en compact: een
// naam telt ook als hij in stukken staat. Tekens als . - ' tussen de letters (al-fa, a.l.f.a) worden
// woordgrenzen, en aangrenzende woorden tellen samen (al fa, SNACK BARON), net als de naamdelen zonder
// spaties. Een naam binnen een langer woord telt niet: alfabet noemt Alfa niet.
function naamToets(delen) {
  const namen = new Set([...(delen || [])].map((d) => normaliseer(d).replace(/ /g, '')).filter(Boolean));
  if (!namen.size) return () => false;
  const max = Math.max(...[...namen].map((n) => n.length));
  return (tekst) => {
    for (const reeks of reeksen(normaliseer(tekst).split(' ').filter(Boolean), max)) if (namen.has(reeks)) return true;
    return false;
  };
}

function bevatLedennaam(zin, leden, negeer) {
  const neg = negeer || new Set();
  return naamToets(Object.values(leden || {}).flatMap((lid) => [...naamdelen(lid, neg)]))(zin);
}

function toetsZin(ruw, { leden = {}, negeer = new Set() } = {}) {
  const zin = String(ruw == null ? '' : ruw).replace(/\s+/g, ' ').trim();
  if (!zin) return { ok: false, reden: 'leeg' };
  if (/<[^>]*>/.test(zin) || /:[\p{L}\p{N}_+-]+:/u.test(zin)) return { ok: false, reden: 'opmaak' };
  if (!/^[\p{L}\p{N} :!?'.,-]+$/u.test(zin)) return { ok: false, reden: 'tekens' };
  // Alleen leestekens ("-", "!?"): daar valt niets van te gieten, en ook geen emojinaam van te maken.
  if (!/[\p{L}\p{N}]/u.test(zin)) return { ok: false, reden: 'tekens' };
  const woorden = zin.split(' ');
  if (woorden.length > MAX_WOORDEN) return { ok: false, reden: 'te_veel_woorden' };
  if (zin.length > MAX_TEKENS) return { ok: false, reden: 'te_lang' };
  if (woorden.some((w) => w.length > MAX_WOORDLENGTE)) return { ok: false, reden: 'woord_te_lang' };
  // De emojinaam ziet de hele werkruimte ook, en daarin vallen tekens weg (al日fa wordt alfa) en bij een
  // lange zin de vulwoorden (al de fa en … wordt alfa…). Dus de stukken van die naam ook toetsen.
  if (bevatLedennaam(zin, leden, negeer) || bevatLedennaam(naamStukken(woorden).join(' '), leden, negeer)) return { ok: false, reden: 'naam' };
  return { ok: true, zin, woorden };
}

// Een emojinaam is alleen a-z0-9: gevouwen zoals hierboven (ß wordt ss, accenten en lookalikes worden
// gewone letters), al het andere verdwijnt.
function naarNaamtekens(woord) {
  return vouw(woord).replace(/[^a-z0-9]/g, '');
}

// De stukken waaruit de emojinaam bestaat, per woord: te lang (meer dan MAX_NAAM tekens) zonder de
// vulwoorden, en afgeknipt op MAX_NAAM tekens.
function naamStukken(woorden) {
  let stukken = (woorden || []).map(naarNaamtekens).filter(Boolean);
  if (stukken.join('').length > MAX_NAAM) {
    const zonder = stukken.filter((w) => !VULWOORDEN.has(w));
    if (zonder.length) stukken = zonder;
  }
  const uit = [];
  let over = MAX_NAAM;
  for (const stuk of stukken) {
    if (over <= 0) break;
    uit.push(stuk.slice(0, over));
    over -= stuk.length;
  }
  return uit;
}

function stelNaamVoor(woorden, bezet) {
  const basis = naamStukken(woorden).join('') || 'emoji';
  const gebruikt = new Set(bezet || []);
  if (!gebruikt.has(basis)) return basis;
  for (let n = 2; ; n++) {
    const achter = String(n);
    const kandidaat = basis.slice(0, MAX_NAAM - achter.length) + achter;
    if (!gebruikt.has(kandidaat)) return kandidaat;
  }
}

function kiesGenre(zin, { beschikbaar = [], recent = [] } = {}) {
  const laatste = recent.length ? recent[recent.length - 1] : undefined;
  const norm = normaliseer(zin);
  const hooi = ` ${norm} `;
  const cijfersMetPunt = /\d:\d/.test(String(zin));
  for (const [genre, woorden] of Object.entries(GENRE_WOORDEN)) {
    if (!beschikbaar.includes(genre) || genre === laatste) continue;
    if (genre === 'mspaint' && cijfersMetPunt) return genre;
    if (woorden.some((w) => hooi.includes(` ${w} `))) return genre;
  }
  // Geen trefwoord: het langst niet gebruikte genre (nooit gebruikt = oudst), niet het laatste.
  let kandidaten = beschikbaar.filter((g) => g !== laatste);
  if (!kandidaten.length) kandidaten = beschikbaar.slice();
  if (!kandidaten.length) return undefined;
  const oudst = Math.min(...kandidaten.map((g) => recent.lastIndexOf(g)));
  const gelijk = kandidaten.filter((g) => recent.lastIndexOf(g) === oudst);
  return gelijk[hash(norm) % gelijk.length];
}

// ── Voorstellen bijhouden ────────────────────────────────────────────────────

// Een kopie die de oude staat heel laat. Elke sleutel blijft, ook een die deze module niet kent: andere
// schrijvers bewaren hun stand in hetzelfde bestand (spot: de spot-emoji van lib/spotemoji.js; gegoten:
// het uur per lid), en een wijziging van de voorstellen mag die niet weggooien.
function kopie(staat) {
  const s = staat || {};
  return {
    ...s,
    laatste: { ...(s.laatste || {}) },
    voorstellen: (s.voorstellen || []).map((v) => ({ ...v })),
    genres: [...(s.genres || [])],
    recentScenes: [...(s.recentScenes || [])],
    ...(s.spot ? { spot: { ...s.spot } } : {}),
    ...(s.gegoten ? { gegoten: { ...s.gegoten } } : {}),
  };
}

// ── Eén per uur ──────────────────────────────────────────────────────────────

// staat.gegoten: { [userId]: ts } van de laatste betaalde emoji. Mag dit lid nu? { ok: true }, of
// { ok: false, wachtMs } met de tijd tot de vorige een uur oud is.
function magGieten(staat, userId, nu) {
  const vorige = Number(staat?.gegoten?.[userId]);
  if (!Number.isFinite(vorige)) return { ok: true };
  const wachtMs = vorige + UUR_MS - nu;
  return wachtMs > 0 ? { ok: false, wachtMs } : { ok: true };
}

// Een nieuwe staat met nu als laatste betaalde emoji van dit lid; de oude blijft heel.
function boekGiet(staat, userId, nu) {
  const s = kopie(staat);
  s.gegoten = { ...(s.gegoten || {}), [userId]: nu };
  return s;
}

const MAX_RECENT_IDEEEN = 8;

// idee: de invalshoek die de regisseur koos (lib/regisseur.js), voor het dashboard en voor de volgende vraag.
function legVoorstelVast(staat, { id, userId, zin, naam, genre, idee, url, ts }) {
  const s = kopie(staat);
  s.laatste[userId] = { zin, naam, genre, url, ts, ...(idee ? { idee } : {}) };
  s.voorstellen.push({ id, userId, zin, naam, genre, ...(idee ? { idee } : {}), url, ts, status: 'voorgesteld' });
  if (idee) s.recentScenes = [...s.recentScenes, idee].slice(-MAX_RECENT_IDEEEN);
  s.voorstellen = s.voorstellen.slice(-MAX_VOORSTELLEN);
  s.genres.push(genre);
  s.genres = s.genres.slice(-MAX_GENRES);
  return s;
}

// De laatste ideeën, voor in de vraag aan de regisseur.
function recenteIdeeen(staat) {
  return [...((staat && staat.recentScenes) || [])].slice(-MAX_RECENT_IDEEEN);
}

// Wat het dashboard toont: de genre van een voorstel is een stijl, 'scene' of 'tekening'.
function soortVan(genre) {
  return genre === 'scene' ? 'scène' : genre === 'tekening' ? 'tekening' : 'stijl';
}

function bezetteNamen(staat) {
  return ((staat && staat.voorstellen) || []).map((v) => v.naam);
}

function markeerGevonden(staat, bestaand) {
  const s = kopie(staat);
  let gewijzigd = 0;
  for (const v of s.voorstellen) {
    if (v.status === 'voorgesteld' && bestaand.has(v.naam)) { v.status = 'gevonden'; gewijzigd++; }
  }
  return { staat: s, gewijzigd };
}

// De mens koos in Slack een andere naam dan voorgesteld: die naam wordt de naam van het voorstel. Een
// naam die een ander voorstel al heeft, kan niet: in Slack hoort één naam bij één emoji.
function koppelNaam(staat, id, naam, bestaand) {
  const s = kopie(staat);
  const v = s.voorstellen.find((x) => x.id === id);
  if (!v) return { ok: false, reden: 'onbekend' };
  if (v.status === 'opgenomen') return { ok: false, reden: 'al_opgenomen' };
  if (!/^[a-z0-9_-]{1,100}$/.test(String(naam))) return { ok: false, reden: 'ongeldig' };
  if (s.voorstellen.some((x) => x.id !== id && x.naam === naam)) return { ok: false, reden: 'bezet' };
  if (!bestaand.has(naam)) return { ok: false, reden: 'niet_in_slack' };
  const laatste = s.laatste[v.userId];
  if (laatste && laatste.url === v.url && laatste.ts === v.ts) s.laatste[v.userId] = { ...laatste, naam };
  v.naam = naam;
  v.status = 'gevonden';
  return { ok: true, staat: s };
}

// Een naam die al in de eigen lijst staat, komt er niet nog eens in (een oud voorstel kan uit de lijst
// van 60 gevallen zijn terwijl zijn emoji nog opgenomen is).
function neemOp(eigen, staat, id, betekenis, ts) {
  const s = kopie(staat);
  const v = s.voorstellen.find((x) => x.id === id);
  if (!v) return { ok: false, reden: 'onbekend' };
  if (v.status === 'opgenomen') return { ok: false, reden: 'al_opgenomen' };
  if (v.status !== 'gevonden') return { ok: false, reden: 'niet_gevonden' };
  if ((eigen || []).some((e) => e.naam === v.naam)) return { ok: false, reden: 'al_in_lijst' };
  const tekst = String(betekenis || '').trim();
  if (!tekst) return { ok: false, reden: 'geen_betekenis' };
  if (tekst.length > MAX_BETEKENIS) return { ok: false, reden: 'te_lang' };
  v.status = 'opgenomen';
  return { ok: true, eigen: [...(eigen || []), { naam: v.naam, zin: v.zin, betekenis: tekst, ts }], staat: s };
}

function schrapEigen(eigen, naam) {
  return (eigen || []).filter((e) => e.naam !== naam);
}

// ── Teksten van de Kroket God ────────────────────────────────────────────────

// Het efemere wachtbericht (Herziening 7): de maker wacht niet meer op het tekenen, dat minuten duurt. De
// Kroket God zet de emoji in het kanaal zodra hij klaar is, en de bevestiging (of de foutmelding) vervangt
// dan dit bericht. Slack staat per response_url hoogstens vijf antwoorden toe: dit wachtbericht, de
// bevestiging en, als het publieke bericht niet lukt, het volledige efemere antwoord met de M2-herhaling als
// tekst zijn er hoogstens vier.
const WACHTBERICHT = '🫕 _Het vet stookt. Binnen een paar minuten zet de Kroket God uw emoji in het kanaal._';

// herhaling: `/kroketgod paneer` zonder zin toont de laatste nog eens; die kost niets, dus geen kostenregel.
// verhaal: het scenario van de regisseur (lib/regisseur.js) met de maker als hoofdpersoon. Het staat onder
// de GIF, maar niet in de naam, niet in de GIF en niet in de opgeslagen staat.
// verbatim: Slack maakt van een woord in het verhaal geen link of vermelding.
// Dit is het efemere antwoord voor de maker: de herhaling zonder zin, en de terugval als het publieke bericht
// (publiekBericht) niet geplaatst kon worden.
function antwoordBericht({ zin, naam, url, verhaal }, { herhaling = false, gratis = false } = {}) {
  const kosten = herhaling ? '' : gratis ? ' (testkanaal: gratis en onbeperkt)' : ` (−${KOSTEN} kroketpunten)`;
  const scenario = typeof verhaal === 'string' ? verhaal.trim() : '';
  return {
    text: `⚜️ Uw emoji :${naam}: staat klaar: ${url}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `⚜️ *De Emojigieterij heeft uw woorden in heet vet gegoten.*\n_«${zin}»_` } },
      { type: 'image', image_url: url, alt_text: `emoji ${naam}` },
      ...(scenario ? [{ type: 'section', text: { type: 'mrkdwn', text: `📜 _${scenario}_`, verbatim: true } }] : []),
      { type: 'section', text: { type: 'mrkdwn', text: `*Voorgestelde naam:* \`${naam}\`\n*Bestand:* <${url}|${naam}.gif downloaden>` } },
      { type: 'context', elements: [{ type: 'mrkdwn', text: `Toevoegen doet een sterveling zelf: Emoji toevoegen → bestand kiezen → naam \`${naam}\`. Kwijt? \`/kroketgod paneer\` zonder zin toont hem opnieuw.${kosten}` }] },
    ],
  };
}

// Het resultaat van een nieuwe emoji, zoals de Kroket God het zelf in het kanaal zet (Herziening 6): voor
// iedereen geschreven, de maker bij zijn bijnaam (geen vermelding), zonder kosten en zonder "Kwijt?".
// maker is een bijnaam uit de ledenlijst; & < > worden ontsnapt zodat Slack er geen opmaak of vermelding van maakt.
const slackSchoon = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function publiekBericht({ zin, naam, url, verhaal, maker }) {
  const wie = slackSchoon(maker || 'Ongepaneerde vreemdeling');
  const scenario = typeof verhaal === 'string' ? verhaal.trim() : '';
  return {
    text: `⚜️ De Emojigieterij goot de woorden van ${wie} in heet vet: :${naam}: ${url}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `⚜️ *De Emojigieterij goot de woorden van ${wie} in heet vet.*\n_«${slackSchoon(zin)}»_` } },
      { type: 'image', image_url: url, alt_text: `emoji ${naam}` },
      ...(scenario ? [{ type: 'section', text: { type: 'mrkdwn', text: `📜 _${scenario}_`, verbatim: true } }] : []),
      { type: 'section', text: { type: 'mrkdwn', text: `*Voorgestelde naam:* \`${naam}\`\n*Bestand:* <${url}|${naam}.gif downloaden>` } },
      { type: 'context', elements: [{ type: 'mrkdwn', text: `Wie hem wil, voegt hem zelf toe: Emoji toevoegen → bestand kiezen → naam \`${naam}\`.` }] },
    ],
  };
}

// De korte efemere bevestiging voor de maker, nadat het publieke bericht in het kanaal staat.
function bevestigTekst({ gratis = false } = {}) {
  const kosten = gratis ? 'testkanaal: gratis en onbeperkt' : `−${KOSTEN} kroketpunten`;
  return `⚜️ _Uw emoji staat in het kanaal (${kosten}). Kwijt? \`/kroketgod paneer\` zonder zin toont hem opnieuw._`;
}

function uitlegTekst() {
  return `⚜️ *De Emojigieterij.* Geef de Kroket God een zin van hoogstens ${MAX_WOORDEN} woorden, bijvoorbeeld \`/kroketgod paneer dit gaat naar HR\`, en hij paneert hem tot een bewegende Slack-emoji. Eén per uur, ${KOSTEN} kroketpunten.`;
}

function weigerTekst(reden, { saldo, wachtMs } = {}) {
  switch (reden) {
    case 'leeg': return uitlegTekst();
    case 'te_veel_woorden': return `_Het vet draagt hoogstens ${MAX_WOORDEN} woorden. Korter, sterveling._`;
    case 'te_lang':
    case 'woord_te_lang': return `_Te lang voor de gietvorm: hoogstens ${MAX_TEKENS} tekens, en geen woord langer dan ${MAX_WOORDLENGTE}._`;
    case 'opmaak': return '_Kale woorden, sterveling: geen vermeldingen, links of emoji-codes in de gietvorm._';
    case 'tekens': return "_De gietvorm kent alleen letters, cijfers en : ! ? ' . , - (en zonder een letter of cijfer valt er niets te gieten)._";
    case 'naam': return '_Namen van leden komen niet in het vet: een emoji ziet de hele werkruimte. Kies andere woorden._';
    case 'limiet': {
      const minuten = Math.max(1, Math.ceil((Number(wachtMs) || 0) / 60_000));
      return `_De gieterij koelt af. Over ${minuten} ${minuten === 1 ? 'minuut' : 'minuten'} giet de Kroket God weer een emoji voor u._`;
    }
    case 'saldo': return `_Een emoji kost ${KOSTEN} kroketpunten. U heeft er ${saldo}._`;
    case 'bezig': return '_Rustig, sterveling: uw vorige emoji staat nog in het vet._';
    case 'uit': return '_De Emojigieterij is gesloten._';
    default: return '_Het vet spatte: de emoji mislukte. Er is niets afgeschreven; probeer het later opnieuw._';
  }
}

module.exports = {
  KOSTEN, UUR_MS, MAX_WOORDEN, MAX_TEKENS, MAX_WOORDLENGTE, MAX_NAAM, EMOJI_MAX_BYTES, MAX_BETEKENIS, GENRE_WOORDEN,
  toetsZin, bevatLedennaam, naamdelen, naamToets, normaliseer, stelNaamVoor, kiesGenre,
  magGieten, boekGiet, legVoorstelVast, recenteIdeeen, soortVan, bezetteNamen, markeerGevonden, koppelNaam, neemOp, schrapEigen,
  WACHTBERICHT, antwoordBericht, publiekBericht, bevestigTekst, uitlegTekst, weigerTekst,
};
