// Tests voor de emoji-reacties: welk bericht welke emoji krijgt, en de remmen die zorgen dat het
// een oordeel blijft en geen ruis. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  REGELS, SLIM_PALET, SLIM_KLASSEN, FREQUENTIES, FREQUENTIE_STANDAARD, frequentie, kiesRegel, magReageren, naReactie,
  zinRegels, slimPalet, normaliseer,
  slimEmoji, EIGEN_EMOJI, kiesSchrijfEmoji, schrijfTipRegel, magSchrijfTip, naSchrijfTip, isBenito, verdientShhh,
} = require('./emojireacties.js');
const { kiesKlasse } = require('./tekst.js');

const altijd = { rng: () => 0 };      // elke kans valt
const nooit = { rng: () => 0.9999 };  // geen enkele kans valt
const DINSDAG = { uur: 14, weekdag: 2 };
const emojiVoor = (tekst, ctx = DINSDAG) => kiesRegel(tekst, ctx, altijd)?.emoji ?? null;
const regelVoor = (tekst, ctx = DINSDAG) => kiesRegel(tekst, ctx, altijd)?.key ?? null;
// Een rng die achter elkaar deze getallen geeft (en daarna de laatste blijft geven).
const reeks = (...getallen) => { let i = 0; return () => getallen[Math.min(i++, getallen.length - 1)]; };
const alsLijst = (e) => (Array.isArray(e) ? e : [e]);

test('elke regel heeft een unieke sleutel, een emoji en een kans tussen 0 en 1', () => {
  const keys = REGELS.map(r => r.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const r of REGELS) {
    assert.ok(alsLijst(r.emoji).length > 0, r.key);
    for (const e of alsLijst(r.emoji)) assert.match(e, /^[a-z0-9_+-]+$/, r.key);
    assert.ok(r.kans > 0 && r.kans <= 1, r.key);
  }
});

test('de voorbeelden van het plan: ketterij en frituur', () => {
  assert.equal(emojiVoor('Ik doe altijd ketchup op mijn kroket'), 'rotating_light');
  assert.equal(emojiVoor('kroket uit de airfryer is prima'), 'ohhellno');
  assert.equal(emojiVoor('even in de magnetron gooien'), 'ohhellno');
  assert.equal(emojiVoor('Een bitterbal is gewoon beter, sorry'), 'face_with_raised_eyebrow');
  assert.equal(emojiVoor('net een kroket gegeten'), 'lekker_kroketje');
  assert.equal(emojiVoor('dat is echt een ware snack hel wtf joh'), 'nauseated_face');
  assert.equal(emojiVoor('gadverdamme'), 'nauseated_face');
  assert.equal(emojiVoor('wie wil er een frikandel'), 'eyes');
});

test('de voorbeelden van het plan: gedrag', () => {
  assert.equal(emojiVoor('ik zweer het, ik was er om 12 uur'), 'billed_cap');
  assert.equal(emojiVoor('dat duel was makkelijk'), 'clown_face');
  assert.equal(emojiVoor('sorry jongens, mijn fout'), 'shame-nun');
  assert.equal(emojiVoor('komt goed, ik regel het'), 'saluting_face');
  assert.equal(emojiVoor('we moeten even sparren over de roadmap'), 'briefcase');
  assert.equal(emojiVoor('ik ben ziek vandaag'), 'candle');
});

test('de voorbeelden van het plan: tijd en ritueel', () => {
  assert.equal(emojiVoor('nog even wakker', { uur: 2, weekdag: 3 }), 'owl');
  assert.equal(emojiVoor('goedemorgen', { uur: 6, weekdag: 3 }), 'rooster');
  assert.equal(emojiVoor('om 12 uur kroketmoment!', { uur: 11, weekdag: 5 }), 'clock12');
  assert.equal(emojiVoor('om 12 uur lunchen', { uur: 11, weekdag: 3 }), null); // alleen op vrijdag
  assert.equal(emojiVoor('ugh, maandag', { uur: 9, weekdag: 1 }), 'this-is-fine');
  assert.equal(emojiVoor('Gefeliciteerd Kroquinty!'), 'birthday');
});

test('de voorbeelden van het plan: het Rijk en het spel', () => {
  assert.equal(emojiVoor('die kroketgod weer', { ...DINSDAG, noemtKroketGodZonderMentie: true }), 'eye');
  assert.equal(emojiVoor('dit is een complot van de Raad'), 'illuminati-kroket');
  // Punten kwijt: de kroket haat je, of de droevige kat (geloot).
  assert.equal(kiesRegel('weer alles kwijt in het vetbad', DINSDAG, { rng: reeks(0, 0) }).emoji, 'krokethaatmij');
  assert.equal(kiesRegel('weer alles kwijt in het vetbad', DINSDAG, { rng: reeks(0, 0.9) }).emoji, 'sad-cat');
  assert.equal(emojiVoor('je bent me nog 3 punten schuldig, terugbetalen'), 'elmo-money');
});

test('gewone berichten krijgen geen regel', () => {
  assert.equal(kiesRegel('hoe laat zijn we er morgen?', DINSDAG, altijd), null);
  assert.equal(kiesRegel('dat is makkelijker gezegd dan gedaan', DINSDAG, altijd), null);
  assert.equal(kiesRegel('', DINSDAG, altijd), null);
});

test('de volgorde is de prioriteit: ketchup op een kroket wint van lekker en vies', () => {
  assert.equal(emojiVoor('lekker hoor, kroket met mayo'), 'rotating_light');
  assert.equal(emojiVoor('gefeliciteerd, hier is een lekkere frikandel'), 'birthday');
});

test('een raak regel waarvan de worp misliep: geen emoji, en geen andere regel', () => {
  const r = kiesRegel('lekker zeg', DINSDAG, nooit);
  assert.deepEqual(r, { key: 'lekker', emoji: null });
});

test('quinty: van of over haar, en een misser laat het bericht vrij voor de slimme laag', () => {
  assert.equal(emojiVoor('hoe laat zijn we er morgen?', { ...DINSDAG, quinty: true }), 'quintrippy');
  assert.equal(emojiVoor('waar is Kroquinty?'), 'quintrippy');
  assert.equal(emojiVoor('lekker zeg', { ...DINSDAG, quinty: true }), 'lekker_kroketje'); // andere regels eerst
  assert.equal(kiesRegel('hoe laat zijn we er morgen?', { ...DINSDAG, quinty: true }, nooit), null);
});

test('snacks met een eigen emoji', () => {
  assert.equal(emojiVoor('wie gaat er mee voor een bossche bol?'), 'bosschebol');
  assert.equal(emojiVoor('ik heb worstenbroodjes meegenomen'), 'worstenbrood');
  assert.equal(emojiVoor('liever een kaassoufflé'), 'lekker-kaasje');
  assert.equal(emojiVoor('even langs de snackbar'), 'snackbar');
  assert.equal(emojiVoor('de Hoge Frituurraad heeft gesproken'), null);
  assert.equal(emojiVoor('net een frikandel van de febo'), 'eyes'); // frikandel gaat voor
});

test('de frequentie vermenigvuldigt de kans: laag halveert', () => {
  const half = () => 0.4; // valt bij kans 1 en 0,8, niet bij 0,8 × 0,5
  assert.equal(kiesRegel('gadverdamme', DINSDAG, { rng: half, factor: 1 }).emoji, 'nauseated_face');
  assert.equal(kiesRegel('gadverdamme', DINSDAG, { rng: half, factor: FREQUENTIES.laag.regelFactor }).emoji, null);
});

test('de slimme laag: een vast palet plus "geen"', () => {
  assert.equal(SLIM_KLASSEN.at(-1), 'geen');
  assert.deepEqual(SLIM_KLASSEN.slice(0, 6), ['sarcasme', 'zeuren', 'drama', 'sterk', 'gelijk', 'oordeel']);
  const emoji = Object.values(SLIM_PALET).flatMap(p => alsLijst(p.emoji));
  assert.equal(new Set(emoji).size, emoji.length);
  for (const e of emoji) assert.match(e, /^[a-z0-9_+-]+$/);
  // Elke klasse is één woord: kiesKlasse leest het antwoord van het model per woord.
  for (const k of SLIM_KLASSEN) assert.match(k, /^[a-z]+$/, k);
  // De eigen emoji van de werkruimte maken het grootste deel van het palet uit.
  assert.ok(emoji.includes('facepalm') && emoji.includes('uno_reverse') && emoji.includes('shame-nun'));
  assert.ok(Object.keys(SLIM_PALET).length >= 18);
});

test('sander: eens (gelijk of sterk) wordt :santi-jatoch:, de rest blijft het palet', () => {
  assert.equal(slimEmoji('gelijk', { sander: true }), 'santi-jatoch');
  assert.equal(slimEmoji('sterk', { sander: true }), 'santi-jatoch');
  assert.equal(slimEmoji('sarcasme', { sander: true }), 'smirk');
  assert.equal(slimEmoji('geen', { sander: true }), null);
  assert.equal(slimEmoji('gelijk'), 'crown');
});

test('normaal: hoogstens 8 per uur en per persoon één per 20 minuten', () => {
  const f = frequentie('normaal');
  const nu = 10_000_000;
  let log = [];
  assert.equal(magReageren(log, 'A', nu, f), true);
  log = naReactie(log, 'A', nu);
  assert.equal(magReageren(log, 'A', nu + 19 * 60_000, f), false);
  assert.equal(magReageren(log, 'A', nu + 21 * 60_000, f), true);
  assert.equal(magReageren(log, 'B', nu + 1000, f), true);
  for (let i = 0; i < 7; i++) log = naReactie(log, `X${i}`, nu + i);
  assert.equal(log.length, 8);
  assert.equal(magReageren(log, 'C', nu + 60_000, f), false);       // vol
  assert.equal(magReageren(log, 'C', nu + 3_600_001, f), true);     // een uur later weer ruimte
});

test('de log ruimt zichzelf op: alleen het laatste uur blijft', () => {
  const log = naReactie([{ userId: 'A', ts: 0 }, { userId: 'B', ts: 3_000_000 }], 'C', 4_000_000);
  assert.deepEqual(log.map(r => r.userId), ['B', 'C']);
});

test('laag is de standaard, ook voor een onbekende stand: 3 per uur, per persoon één per uur', () => {
  assert.equal(FREQUENTIE_STANDAARD, 'laag');
  assert.equal(frequentie('raar'), FREQUENTIES.laag);
  assert.equal(frequentie(undefined), FREQUENTIES.laag);
  const f = frequentie('laag');
  let log = naReactie([], 'A', 0);
  assert.equal(magReageren(log, 'A', 59 * 60_000, f), false);
  assert.equal(magReageren(log, 'A', 61 * 60_000, f), true);
  log = naReactie(naReactie(log, 'B', 1), 'C', 2);
  assert.equal(magReageren(log, 'D', 3, f), false);
});

// ── De eigen emoji (december 2026) ────────────────────────────────────────────

const ZEVENTIEN = ['krokethaatmij', 'shhhbenito', 'naarhr', 'hihi', 'nuttigbestede', 'watnouweer', 'tavernehoekladen',
  'nietzotriest', 'ffcasino', 'dameenjijnie', 'paardenstal', 'tavernehoek', 'huilie', 'kroket_popper', 'party_popper',
  'watplezier', 'wiebenjij'];

test('eigen emoji: alle zeventien hebben een zin en een betekenis, en zitten in een regel', () => {
  assert.deepEqual(Object.keys(EIGEN_EMOJI).sort(), [...ZEVENTIEN].sort());
  const inRegels = new Set(REGELS.flatMap(r => alsLijst(r.emoji)));
  for (const naam of ZEVENTIEN) {
    const e = EIGEN_EMOJI[naam];
    assert.ok(e.zin && e.betekenis, naam);
    assert.ok(inRegels.has(naam), `${naam} zit in geen enkele regel`);
  }
});

test('eigen emoji: de slimme laag kent ze, behalve de twee die aan een gast vastzitten', () => {
  const inPalet = new Set(Object.values(SLIM_PALET).flatMap(p => alsLijst(p.emoji)));
  for (const naam of ZEVENTIEN.filter(n => n !== 'shhhbenito' && n !== 'party_popper')) {
    assert.ok(inPalet.has(naam), `${naam} ontbreekt in het palet`);
  }
  assert.ok(!inPalet.has('shhhbenito') && !inPalet.has('party_popper'));
});

test('eigen emoji: de voorbeelden uit het kanaal', () => {
  assert.equal(emojiVoor('de kroket haat mij weer'), 'krokethaatmij');
  assert.equal(emojiVoor('alles vergokt, tis niet mn dag'), 'krokethaatmij');
  assert.equal(emojiVoor('ff casino'), 'ffcasino');
  assert.equal(emojiVoor('nog één keer dubbel of niks'), 'ffcasino');
  assert.equal(emojiVoor('ga dit meteen naar HR brengen'), 'naarhr');
  assert.equal(emojiVoor('nuttig bestede tijd dit toch'), 'nuttigbestede');
  assert.equal(emojiVoor('wtf eten mensen dit serieus'), 'watnouweer');
  assert.equal(emojiVoor('meen je dat nou'), 'dameenjijnie');
  assert.equal(emojiVoor('serieus?'), 'dameenjijnie');
  assert.equal(emojiVoor('triest'), 'nietzotriest');
  assert.equal(emojiVoor('dat is gewoon oneerlijk'), 'huilie');
  assert.equal(emojiVoor('hihi stiekem gedaan'), 'hihi');
  assert.equal(emojiVoor('vechten bij de paardenstal, 16:00 sharp'), 'paardenstal');
  assert.equal(emojiVoor('de tavernehoek wordt al geladen'), 'tavernehoekladen');
  assert.equal(emojiVoor('wacht maar af, ik krijg je nog'), 'tavernehoekladen');
  assert.equal(emojiVoor('een wekenlange oefening op de tavernehoek'), 'tavernehoek');
  assert.equal(emojiVoor('die is vernederd'), 'tavernehoek');
  assert.equal(emojiVoor('benito heb je een oogje op iemand'), 'shhhbenito');
  assert.equal(emojiVoor('dat klinkt niet heel erg champions league'), 'shhhbenito');
  assert.equal(emojiVoor('jackpot!!'), 'kroket_popper');
  assert.equal(emojiVoor('handjes in de lucht, hoppa'), 'party_popper');
  assert.equal(emojiVoor('saaaaaaai'), 'watplezier');
  assert.equal(emojiVoor('wat een plezier'), 'watplezier');
  assert.equal(emojiVoor('en wie ben jij dan weer'), 'wiebenjij');
});

test('eigen emoji: een bericht van alleen emoji is nuttig bestede tijd', () => {
  assert.equal(emojiVoor(':paardenstal::paardenstal::paardenstal::paardenstal::paardenstal:'), 'nuttigbestede');
  assert.equal(emojiVoor(':party_popper: :party_popper: :thumbsup::skin-tone-3: :tada: :tada:'), 'nuttigbestede');
  // Minder dan vijf is geen spam: dan telt de emoji zelf (hier de uitdaging).
  assert.equal(emojiVoor(':paardenstal:'), 'paardenstal');
  // Een lange rij spaties zonder emoji is snel klaar (geen exponentieel terugzoeken).
  const t0 = Date.now();
  kiesRegel(`${':a: '.repeat(30)}${' '.repeat(2000)}x`, DINSDAG, altijd);
  assert.ok(Date.now() - t0 < 200);
});

test('eigen emoji: de volgorde klopt', () => {
  // Uitdaging gaat voor Benito, laden voor de kale tavernehoek, pech voor het casino, feest voor gokken.
  assert.equal(regelVoor('Benito vechten bij de paardenstal 16:00 sharp komen jonge'), 'uitdaging');
  assert.equal(regelVoor('tavernehoek geladen'), 'tavernehoekladen');
  assert.equal(regelVoor('alles vergokt in het casino'), 'pech');
  assert.equal(regelVoor('jackpot in het casino'), 'feest');
  // De oude regels winnen waar ze al wonnen.
  assert.equal(emojiVoor('gefeliciteerd, wat een plezier'), 'birthday');
  assert.equal(emojiVoor('ik doe ketchup op mijn kroket, triest he'), 'rotating_light');
});

test('eigen emoji: gewone zinnen met verwante woorden krijgen niets', () => {
  for (const zin of ['ik heb het rapport afgemaakt', 'wacht maar even', 'dat wordt een flinke uitdaging',
    'het is niet gelukt', 'ik kom echt niet', 'wat is dit voor document?', 'zullen we om 16:00 afspreken',
    'ik gok dat het morgen regent', 'all inclusive naar Turkije', 'hoe laat zijn we er morgen?']) {
    assert.equal(kiesRegel(zin, DINSDAG, altijd), null, zin);
  }
});

test('eigen emoji: de nieuwe regels zijn bijna allemaal zacht, een misser laat de slimme laag toe', () => {
  for (const zin of ['ff casino', 'triest', 'wtf', 'hihi', 'saaai', 'wie ben jij', 'serieus?', 'oneerlijk']) {
    assert.equal(kiesRegel(zin, DINSDAG, nooit), null, zin);
  }
  // De uitgesproken gevallen niet: wie de tavernehoek of HR noemt, krijgt anders iets anders.
  assert.deepEqual(kiesRegel('naar hr ermee', DINSDAG, nooit), { key: 'hr', emoji: null });
});

test('slimEmoji: een klasse met een lijstje loot, ook voor de eigen emoji', () => {
  assert.equal(slimEmoji('zeuren', { rng: () => 0 }), 'face_with_rolling_eyes');
  assert.equal(slimEmoji('zeuren', { rng: () => 0.5 }), 'huilie');
  assert.equal(slimEmoji('zeuren', { rng: () => 0.99 }), 'nietzotriest');
  assert.equal(slimEmoji('feest', { rng: () => 0.99 }), 'kroket_popper');
  assert.equal(slimEmoji('sterk', { rng: () => 0.99 }), 'tavernehoek');
  assert.equal(slimEmoji('sterk', { sander: true, rng: () => 0.99 }), 'santi-jatoch');
  assert.equal(slimEmoji('pech'), 'krokethaatmij');
  assert.equal(slimEmoji('onbekend'), 'wiebenjij');
  assert.equal(slimEmoji('bestaatniet'), null);
});

test('zelf schrijven: alleen eigen emoji, en de eerste regel die er een heeft', () => {
  const schrijf = (tekst, opties = {}) => kiesSchrijfEmoji(tekst, { kans: 1, rng: () => 0, ...opties });
  assert.equal(schrijf('dit gaat naar HR'), 'naarhr');
  // "sorry" (shame-nun) is geen eigen emoji: door naar de pech.
  assert.equal(schrijf('sorry jongens, de kroket haat mij weer'), 'krokethaatmij');
  // Uit het lijstje van "verloren" telt alleen de eigen emoji, wat de loting ook zegt.
  assert.equal(schrijf('weer alles kwijt in het vetbad', { rng: () => 0.9 }), 'krokethaatmij');
  // Regels zonder eigen emoji (lekker, ketchup, tijd van de dag) leveren niets op.
  assert.equal(schrijf('lekker kroketje gegeten'), null);
  assert.equal(schrijf('ketchup op mijn kroket'), null);
  assert.equal(schrijf('hoe laat zijn we er morgen?'), null);
  assert.equal(schrijf(''), null);
});

test('zelf schrijven: de kans beslist, en meestal komt er niets', () => {
  assert.equal(kiesSchrijfEmoji('ff casino', { kans: 0.3, rng: () => 0.29 }), 'ffcasino');
  assert.equal(kiesSchrijfEmoji('ff casino', { kans: 0.3, rng: () => 0.3 }), null);
  assert.equal(kiesSchrijfEmoji('ff casino', { kans: 0, rng: () => 0 }), null);
});

test('zelf schrijven: wie Benito antwoordt, krijgt :shhhbenito:, Benito zelf nooit', () => {
  const schrijf = (tekst, opties) => kiesSchrijfEmoji(tekst, { kans: 1, rng: () => 0, ...opties });
  assert.equal(schrijf('Dit bedrijf bestaat al 10 jaar!', { schrijver: 'Kroket God', vorigeSpreker: 'Benito M.' }), 'shhhbenito');
  assert.equal(schrijf('wat vind jij ervan', { schrijver: 'Een gast', vorigeSpreker: 'Benito M.' }), 'shhhbenito');
  assert.equal(schrijf('benito heeft weer wat', { schrijver: 'Benito M.', vorigeSpreker: 'Alfa' }), null);
  assert.equal(schrijf('dit gaat naar HR', { schrijver: 'Benito M.', vorigeSpreker: 'Benito M.' }), 'naarhr');
  assert.equal(isBenito('Benito M.'), true);
  assert.equal(isBenito('Benitorama'), false);
  assert.equal(isBenito(undefined), false);
});

test('zelf schrijven: de tip zegt wat de emoji betekent en dat hij weg mag', () => {
  const tip = schrijfTipRegel('naarhr');
  assert.match(tip, /:naarhr:/);
  assert.match(tip, /dit gaat naar HR/);
  assert.match(tip, /mag, hoeft niet/);
  assert.match(tip, /laat hem dan weg/);
  assert.equal(schrijfTipRegel('smirk'), '');
  for (const naam of ZEVENTIEN) assert.ok(schrijfTipRegel(naam).length < 400, naam); // klein: tokens
});

test('zelf schrijven: de rem telt het laatste uur, laag is twee per uur', () => {
  const f = frequentie('laag');
  let log = [];
  assert.equal(magSchrijfTip(log, 0, f), true);
  log = naSchrijfTip(log, 0);
  assert.equal(magSchrijfTip(log, 1000, f), true);
  log = naSchrijfTip(log, 1000);
  assert.equal(magSchrijfTip(log, 2000, f), false);
  assert.equal(magSchrijfTip(log, 3_600_001, f), true);
  assert.deepEqual(naSchrijfTip(log, 3_600_500), [1000, 3_600_500]);
});

test('frequenties: schrijven en Benito volgen laag < normaal < hoog', () => {
  for (const sleutel of ['schrijfKans', 'schrijfPerUur', 'benitoKans']) {
    assert.ok(FREQUENTIES.laag[sleutel] < FREQUENTIES.normaal[sleutel], sleutel);
    assert.ok(FREQUENTIES.normaal[sleutel] < FREQUENTIES.hoog[sleutel], sleutel);
  }
  for (const f of Object.values(FREQUENTIES)) assert.ok(f.schrijfKans <= 1 && f.benitoKans <= 1);
});

test('verdientShhh: alleen als Benito doordramt of schreeuwt', () => {
  assert.equal(verdientShhh('DIT BEDRIJF BESTAAT AL 10 JAAR! — Benito M.'), true);
  assert.equal(verdientShhh('Alfa, tijd voor een quick win. WE OPEREREN OP TOPNIVEAU!\n\n— Benito M.'), true);
  assert.equal(verdientShhh(`${'Dit is een lang verhaal over de strategie en de alignment van alle stakeholders. '.repeat(3)}\n\n— Benito M.`), true);
  assert.equal(verdientShhh('Het gaat uitstekend. Mijn focus ligt op de strategie.\n\n— Benito M.'), false);
  assert.equal(verdientShhh('Ik ben Benito M., niet Benito S. Stuur me een update.\n\n— BENITO M. DE GROTE'), false);
  assert.equal(verdientShhh(':shhhbenito: :shhhbenito: :shhhbenito:'), false);
  assert.equal(verdientShhh(''), false);
});

// ── Opgenomen emoji (Emojigieterij) ────────────────────────────────────────────
// Let op: "dit gaat naar HR" valt al onder de vaste regel 'hr', dus de tests via kiesRegel en
// kiesSchrijfEmoji gebruiken een zin waar geen vaste regel op slaat.
const extra = [{ naam: 'ditkomtindekrant', zin: 'dit komt in de krant!', betekenis: 'een roddel die te groot is om te zwijgen', ts: 1 }];
const extraHr = [{ naam: 'ditgaatnaarhr', zin: 'dit gaat naar HR', betekenis: 'een ongepaste opmerking, plagerig gemeld', ts: 1 }];

test('zinRegels: de zin als hele woordreeks', () => {
  const [r] = zinRegels(extraHr);
  assert.equal(r.key, 'eigen_ditgaatnaarhr');
  assert.equal(r.emoji, 'ditgaatnaarhr');
  assert.equal(r.kans, 0.6);
  assert.equal(r.zacht, true);
  assert.equal(r.test(normaliseer('Nou, dit gaat naar HR hoor!')), true);
  assert.equal(r.test(normaliseer('dit gaat naar HRM')), false);
  assert.equal(r.test(normaliseer('dit gaat naar hr')), true);
});

test('zinRegels: leestekens in de zin breken niets; accenten en hoofdletters tellen niet', () => {
  const [r] = zinRegels([{ naam: 'cafe', zin: 'Café (open)?!', betekenis: 'x', ts: 1 }]);
  assert.equal(r.test(normaliseer('we gaan naar CAFE open vandaag')), true);
  assert.equal(r.test(normaliseer('cafeopen')), false);
  assert.deepEqual(zinRegels([{ naam: 'leeg', zin: '?!', betekenis: 'x', ts: 1 }]), []);
  assert.deepEqual(zinRegels(), []);
});

test('kiesRegel: vaste regels eerst, dan de opgenomen emoji', () => {
  assert.equal(kiesRegel('Dit komt in de krant', {}, { rng: () => 0, extra }).emoji, 'ditkomtindekrant');
  assert.equal(kiesRegel('Dit komt in de krant', {}, { rng: () => 0 }), null);
  assert.equal(kiesRegel('gefeliciteerd, dit komt in de krant', {}, { rng: () => 0, extra }).emoji, 'birthday');
  // zacht: een worp die mislukt telt als geen regel
  assert.equal(kiesRegel('dit komt in de krant', {}, { rng: () => 0.9999, extra }), null);
});

test('slimPalet en slimEmoji kennen de opgenomen emoji', () => {
  const { palet, klassen } = slimPalet(extra);
  assert.equal(palet.eigen1.betekenis, extra[0].betekenis);
  assert.equal(palet.eigen1.emoji, 'ditkomtindekrant');
  assert.ok(klassen.includes('eigen1') && klassen.at(-1) === 'geen');
  assert.equal(slimEmoji('eigen1', { extra }), 'ditkomtindekrant');
  assert.equal(slimEmoji('eigen1'), null);
  assert.deepEqual(slimPalet().klassen, SLIM_KLASSEN);
});

test('slimPalet: korte klassen op volgorde, die kiesKlasse herkent, ook bij namen die op elkaar lijken', () => {
  const lang = 'a'.repeat(100);
  const tweeling = [
    { naam: 'vet-spat', zin: 'het vet spat', betekenis: 'het gaat mis in de frituur', ts: 1 },
    { naam: 'vet_spat', zin: 'vet spat weer', betekenis: 'het gaat alweer mis', ts: 2 },
    { naam: lang, zin: 'lang', betekenis: 'een heel lange naam', ts: 3 },
  ];
  const { palet, klassen } = slimPalet(tweeling);
  assert.deepEqual(klassen.slice(-4), ['eigen1', 'eigen2', 'eigen3', 'geen']);
  assert.deepEqual([palet.eigen1.emoji, palet.eigen2.emoji, palet.eigen3.emoji], ['vet-spat', 'vet_spat', lang]);
  // kiesKlasse leest in het modelantwoord alleen letters en cijfers: elke klasse moet daar heel doorheen komen.
  for (const k of klassen) assert.equal(kiesKlasse(k, klassen), k);
  assert.equal(slimEmoji(kiesKlasse('eigen2', klassen), { extra: tweeling }), 'vet_spat');
  assert.equal(slimEmoji(kiesKlasse('Eigen1.', klassen), { extra: tweeling }), 'vet-spat');
  assert.equal(slimEmoji(kiesKlasse('eigen3', klassen), { extra: tweeling }), lang);
  assert.equal(slimEmoji('eigen4', { extra: tweeling }), null);
});

test('schrijven met een opgenomen emoji', () => {
  assert.equal(kiesSchrijfEmoji('dit komt in de krant', { kans: 1, rng: () => 0, extra }), 'ditkomtindekrant');
  assert.equal(kiesSchrijfEmoji('dit komt in de krant', { kans: 1, rng: () => 0 }), null);
  assert.match(schrijfTipRegel('ditkomtindekrant', extra), /:ditkomtindekrant: \("dit komt in de krant!"\), voor een roddel die te groot is/);
  assert.equal(schrijfTipRegel('ditkomtindekrant'), '');
});
