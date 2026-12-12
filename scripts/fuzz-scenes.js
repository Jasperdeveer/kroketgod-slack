#!/usr/bin/env node
// Fuzz voor de scènetekenaar: `node scripts/fuzz-scenes.js [aantal]` (standaard 300).
//
// Maakt willekeurige geldige scènes (vast zaad, dus elke run dezelfde), haalt ze door de regisseur
// (leesRegie) zoals een antwoord van het model, en tekent ze met maakSceneGif. Figuren komen willekeurig
// uit alle Fluent-figuren (ALLE_SLEUTELS), soms met een teken dat niet bestaat. Elke GIF moet 128×128
// zijn, eindeloos lopen, kleiner zijn dan EMOJI_MAX_BYTES en korter dan 10 s, net als in de dekkingstest.
// Daarna krijgt elk format van lib/emojiformats.js nog een eigen reeks willekeurige zinnen, zodat ook
// een format dat de dobbelsteen hierboven overslaat getekend wordt (en het tekent via maakSceneGif,
// zoals index.js). Eén op de tien vrije scènes heeft geen kroket en geen figuren: dan is de zin zelf de held.
// Eén op de zes vrije scènes is een tekening-scène (Herziening 4; de studio met een tekstvak, Herziening 5): een van de vaste, handgemaakte
// test-SVG's hieronder (nooit een echt antwoord van een model), met een willekeurige tekstplek (boven, onder of vrij); daarna
// krijgt elke test-SVG nog een eigen reeks zinnen. Zo'n GIF moet de tekening echt tonen (geen terugval).
// Aan het eind een samenvatting, met het laagste aantal kleuren waarmee een GIF onder de grens kwam (16 is
// de laatste trap: daar zakt de kwaliteit); bij een fout is de exitcode 1.

'use strict';

const { maakSceneGif, sceneFilm } = require('../lib/scenebeeld.js');
const { gifInfo, zaad } = require('../lib/memebeeld.js');
const { BOUWDOOS, leesRegie } = require('../lib/regisseur.js');
const { heeftFiguur, ALLE_SLEUTELS } = require('../lib/fluent.js');
const { EMOJI_MAX_BYTES } = require('../lib/emojigieterij.js');
const { FORMATS } = require('../lib/emojiformats.js');
const { schoonTekening } = require('../lib/tekening.js');

const AANTAL = Math.max(1, parseInt(process.argv[2], 10) || 300);
const PER_FORMAT = Math.max(3, Math.round(AANTAL / 50)); // de extra reeks per format
const rng = zaad('fuzz-scenes');
const kies = (lijst) => lijst[Math.floor(rng() * lijst.length)];
const sleutel = (lijst) => kies(Object.keys(lijst));
const kleur = () => `#${Math.floor(rng() * 0xffffff).toString(16).padStart(6, '0')}`;
const teken = (k) => String.fromCodePoint(...k.split('-').map((h) => parseInt(h, 16)));
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// Vaste test-tekeningen, met de hand gemaakt in de stijl van de set: elk met bewegende delen.
const L = 'stroke="#2b0d03" stroke-linejoin="round"';
const TEST_SVGS = {
  // Een kroket onder een draaiende zon, met een zwaaiende arm en een verloop als lucht.
  zon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><defs><linearGradient id="lucht" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffcf4a"/><stop offset="1" stop-color="#ff7a1a"/></linearGradient></defs>
    <rect width="480" height="480" fill="url(#lucht)"/><path d="M0,350 Q240,310 480,350 L480,480 L0,480 Z" fill="#7cc242" ${L} stroke-width="8"/>
    <g id="beweeg-draai-1"><circle cx="390" cy="90" r="45" fill="#fff36b" ${L} stroke-width="8"/><path d="M390,25 V5 M455,90 H475 M325,90 H305 M390,155 V175" ${L} stroke-width="8"/></g>
    <g id="beweeg-wiebel-2"><rect x="150" y="110" width="180" height="230" rx="80" fill="#d98c35" ${L} stroke-width="10"/>
    <circle cx="205" cy="190" r="24" fill="#fff" ${L} stroke-width="6"/><circle cx="275" cy="190" r="24" fill="#fff" ${L} stroke-width="6"/>
    <circle cx="210" cy="194" r="10" fill="#2b0d03"/><circle cx="270" cy="194" r="10" fill="#2b0d03"/>
    <path d="M200,260 Q240,300 280,260" fill="#c0392b" ${L} stroke-width="8"/></g></svg>`,
  // Een stuiterende bal en een figuur met een trillende arm.
  bal: `<svg viewBox="0 0 480 480"><rect width="480" height="480" fill="#3aa0ff"/><path d="M0,350 L480,350 L480,480 L0,480 Z" fill="#5cbf3a" ${L} stroke-width="8"/>
    <rect x="160" y="120" width="140" height="220" rx="60" fill="#ff8fb1" ${L} stroke-width="10"/><circle cx="205" cy="200" r="18" fill="#fff" ${L} stroke-width="6"/>
    <circle cx="255" cy="200" r="18" fill="#fff" ${L} stroke-width="6"/><path d="M200,270 Q230,300 260,270" fill="none" ${L} stroke-width="8"/>
    <g id="beweeg-stuiter-1"><circle cx="90" cy="290" r="40" fill="#ff3b30" ${L} stroke-width="8"/></g>
    <g id="beweeg-schud-2"><path d="M300,200 L400,150" fill="none" ${L} stroke-width="16" stroke-linecap="round"/><circle cx="405" cy="148" r="20" fill="#ffd400" ${L} stroke-width="6"/></g></svg>`,
  // Andere viewBox (wordt geschaald), een radiaal verloop, een kloppend hart en een draaiende ster in een zwevende wolk.
  wolk: `<svg viewBox="0 0 100 100" width="100" height="100"><defs><radialGradient id="g" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#fff6c2"/>
    <stop offset="100%" stop-color="#ff9e2c"/></radialGradient></defs><rect width="100" height="100" fill="url(#g)"/>
    <g id="beweeg-zweef-1" transform="translate(10 8)"><ellipse cx="30" cy="20" rx="22" ry="12" fill="#ffffff" stroke="#2b0d03" stroke-width="2"/>
    <g id="beweeg-draai-2"><polygon points="30,12 33,18 39,19 34,23 36,29 30,26 24,29 26,23 21,19 27,18" fill="#ffd400" stroke="#2b0d03" stroke-width="1.5"/></g></g>
    <g id="beweeg-puls-3"><path d="M50,80 C30,65 30,50 42,48 C47,47 50,52 50,54 C50,52 53,47 58,48 C70,50 70,65 50,80 Z" fill="#e8243c" stroke="#2b0d03" stroke-width="2.5"/></g>
    <circle cx="20" cy="70" r="5" fill="#7cc242" stroke="#2b0d03" stroke-width="1.5"/><circle cx="80" cy="70" r="5" fill="#2bd9ff" stroke="#2b0d03" stroke-width="1.5"/>
    <ellipse cx="50" cy="86" rx="22" ry="3" fill="#c2611a"/><line x1="10" y1="90" x2="90" y2="90" stroke="#2b0d03" stroke-width="3" stroke-linecap="round"/></svg>`,
  // Een concept (Herziening 5): een nieuwsstudio met een wiebelende presentator, een knipperlicht en de
  // nieuwsbalk als tekstvak. De zin komt in het vak; stempel en grapwoorden in een hoek. Met een
  // doorschijnende schaduw onderin en een doorschijnende vorm ver buiten beeld: als laag (opacity) laat
  // resvg 2.6 dat afbreken met een Rust-panic zodra de laag buiten 2× het doek valt (schoonTekening).
  studio: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><rect width="480" height="480" fill="#1d3b8f"/>
    <rect x="0" y="300" width="480" height="180" fill="#0b1d4a"/><rect x="270" y="60" width="180" height="140" fill="#9ad0ff" ${L} stroke-width="6"/>
    <circle cx="4000" cy="-3000" r="30" fill="#ffffff" opacity="0.5"/>
    <g id="beweeg-wiebel-1"><ellipse cx="140" cy="470" rx="80" ry="10" fill="#000000" opacity="0.4"/><rect x="40" y="60" width="200" height="250" rx="90" fill="#d98c35" ${L} stroke-width="8"/>
    <circle cx="105" cy="150" r="20" fill="#fff" ${L} stroke-width="5"/><circle cx="175" cy="150" r="20" fill="#fff" ${L} stroke-width="5"/>
    <circle cx="105" cy="152" r="8" fill="#2b0d03"/><circle cx="175" cy="152" r="8" fill="#2b0d03"/><path d="M100,230 Q140,260 180,230" fill="none" ${L} stroke-width="8"/></g>
    <g id="beweeg-puls-2"><circle cx="430" cy="250" r="16" fill="#ff2a2a" ${L} stroke-width="4"/></g>
    <rect id="tekstvak" x="20" y="340" width="440" height="110" fill="#ffffff"/><rect x="20" y="320" width="120" height="24" fill="#d7191c"/></svg>`,
};
const TEKENINGEN = Object.fromEntries(Object.entries(TEST_SVGS).map(([k, v]) => [k, schoonTekening(v)]));
const EXTRA = "!?.,'-:ÉËÜ";

// 1 tot 6 woorden van 1 tot 14 tekens, samen hoogstens 40 tekens (zoals de Emojigieterij toelaat),
// met in elk woord minstens één letter of cijfer.
function zin() {
  const woorden = [];
  const n = 1 + Math.floor(rng() * 6);
  for (let i = 0; i < n; i++) {
    const lengte = rng() < 0.2 ? 14 : 1 + Math.floor(rng() * 9);
    let w = '';
    for (let j = 0; j < lengte; j++) w += rng() < 0.08 ? kies([...EXTRA]) : kies([...LETTERS]);
    // Elk woord heeft een letter of cijfer: een zin van alleen leestekens heeft niets om te tekenen.
    if (!/[A-Z0-9ÉËÜ]/.test(w)) w = kies([...LETTERS]) + w.slice(1);
    if (woorden.join(' ').length + w.length + 1 > 40) break;
    woorden.push(w);
  }
  return woorden.length ? woorden.join(' ') : 'KROKET';
}

// Een tekening-scène: een gewone scène van de regisseur met soort 'tekening' en een test-tekening erin.
function tekeningScene(i, naam) {
  const s = scene(i, { vrij: true });
  // vrij: het concept (Herziening 5); zonder tekstvak kiest de film de bandkant weg van de hoofdrol.
  return s && { ...s, soort: 'tekening', tekening: TEKENINGEN[naam], tekstplek: ['boven', 'onder', 'vrij'][Math.floor(rng() * 3)] };
}

function scene(i, { vrij = false } = {}) {
  const zinHeld = rng() < 0.1;
  const obj = !vrij && rng() < 0.15
    ? { soort: 'stijl', stijl: sleutel(BOUWDOOS.stijlen), idee: `fuzz ${i}` }
    : {
      soort: 'scene', idee: `fuzz ${i}`,
      achtergrond: { soort: sleutel(BOUWDOOS.achtergronden), kleur1: kleur(), kleur2: kleur() },
      letter: sleutel(BOUWDOOS.letters), tekstKleur: kleur(), randKleur: kleur(), effect: sleutel(BOUWDOOS.effecten),
      figuren: Array.from({ length: zinHeld ? 0 : Math.floor(rng() * 4) }, () => ({
        teken: rng() < 0.1 ? 'geen-figuur' : teken(kies(ALLE_SLEUTELS)),
        plek: sleutel(BOUWDOOS.plekken), beweging: sleutel(BOUWDOOS.bewegingen),
      })),
      kroket: { mee: !zinHeld && rng() < 0.75, gezicht: sleutel(BOUWDOOS.gezichten) },
      grap: { soort: sleutel(BOUWDOOS.grappen), teken: teken(kies(ALLE_SLEUTELS)) },
      grapTekst: rng() < 0.5 ? '' : [...Array(1 + Math.floor(rng() * 12))].map(() => kies([...LETTERS, '!', '?'])).join(''),
    };
  return leesRegie(JSON.stringify(obj), { heeftFiguur });
}

(async () => {
  const fouten = [];
  const max = { bytes: [0], duur: [0], render: [0] };
  let minKleuren = [Infinity], stijlen = 0, formats = 0, zinHelden = 0, tekeningen = 0;
  for (const [naam, t] of Object.entries(TEKENINGEN)) if (!t) fouten.push(`test-tekening ${naam}: valt af in schoonTekening`);
  const toevalNu = () => Math.floor(rng() * 0xffffffff).toString(16).padStart(8, '0');
  const proef = async (s, z, toeval, wat) => {
    try {
      const t0 = process.hrtime.bigint();
      const g = await maakSceneGif(s, z, { zaad: z, toeval });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      const info = gifInfo(g.buf);
      if (s.soort === 'tekening' && !sceneFilm({ scene: s, woorden: z, zaad: z, toeval }).every((b, j, film) => j >= film.length - 14 || b.svg.includes('<svg id="tekening"'))) {
        fouten.push(`${wat}: de tekening staat niet in elk woordbeeld`);
      }
      if (!info || info.breedte !== 128 || info.hoogte !== 128) fouten.push(`${wat}: geen GIF van 128×128`);
      else if (info.lus !== 0) fouten.push(`${wat}: loopt niet eindeloos`);
      else if (info.bytes >= EMOJI_MAX_BYTES) fouten.push(`${wat}: ${info.bytes} bytes`);
      else if (info.duurMs >= 10_000) fouten.push(`${wat}: ${info.duurMs} ms`);
      if (info) {
        if (info.bytes > max.bytes[0]) max.bytes = [info.bytes, wat];
        if (info.duurMs > max.duur[0]) max.duur = [info.duurMs, wat];
      }
      if (ms > max.render[0]) max.render = [Math.round(ms), wat];
      if (g.kleuren < minKleuren[0]) minKleuren = [g.kleuren, wat];
    } catch (e) {
      fouten.push(`${wat}: ${e.message}`);
    }
  };
  const NAMEN = Object.keys(TEKENINGEN);
  for (let i = 0; i < AANTAL; i++) {
    const s = rng() < 1 / 6 ? tekeningScene(i, kies(NAMEN)) : scene(i), z = zin();
    const toeval = toevalNu();
    const wat = s ? `#${i} ${s.soort === 'stijl' ? `stijl ${s.stijl}` : `${s.soort === 'tekening' ? `tekening ${NAMEN.find((n) => TEKENINGEN[n] === s.tekening)}/${s.tekstplek}/` : ''}${s.achtergrond.soort}/${s.effect}/${s.letter}/${s.grap.soort}`} "${z}"` : `#${i}`;
    if (!s) { fouten.push(`${wat}: leesRegie gaf null`); continue; }
    if (s.soort === 'tekening') tekeningen++;
    if (s.soort === 'stijl') stijlen++;
    if (s.soort === 'stijl' && Object.hasOwn(FORMATS, s.stijl)) formats++;
    if (s.soort === 'scene' && !s.kroket.mee && !s.figuren.length && s.grap.soort !== 'laserogen') zinHelden++;
    await proef(s, z, toeval, wat);
  }
  // De extra reeks: elk format met PER_FORMAT willekeurige zinnen, door de regisseur heen.
  for (const format of Object.keys(FORMATS)) {
    for (let j = 0; j < PER_FORMAT; j++) {
      const s = leesRegie(JSON.stringify({ soort: 'stijl', stijl: format, idee: `fuzz ${format} ${j}` }), { heeftFiguur });
      const z = zin(), toeval = toevalNu(), wat = `format ${format} #${j} "${z}"`;
      if (!s || s.stijl !== format) { fouten.push(`${wat}: leesRegie kent het format niet`); continue; }
      await proef(s, z, toeval, wat);
    }
  }
  // De extra reeks: elke test-tekening met PER_FORMAT willekeurige zinnen en een willekeurige grap.
  for (const naam of NAMEN) {
    for (let j = 0; j < PER_FORMAT; j++) {
      const s = tekeningScene(AANTAL + j, naam), z = zin(), toeval = toevalNu();
      const wat = `tekening ${naam} #${j} ${s ? `${s.tekstplek}/${s.effect}/${s.letter}/${s.grap.soort}` : ''} "${z}"`;
      if (!s) { fouten.push(`${wat}: leesRegie gaf null`); continue; }
      await proef(s, z, toeval, wat);
    }
  }
  for (const f of fouten) console.error(`FOUT ${f}`);
  console.log(`fuzz: ${AANTAL} scènes (${stijlen} stijl waarvan ${formats} format, ${tekeningen} tekening, ${AANTAL - stijlen - tekeningen} vrij waarvan ${zinHelden} met de zin als held) ` +
    `+ ${Object.keys(FORMATS).length} formats × ${PER_FORMAT} zinnen + ${NAMEN.length} test-tekeningen × ${PER_FORMAT} zinnen, ${fouten.length} fouten; ` +
    `grootste GIF ${max.bytes[0]} bytes (${max.bytes[1]}), langste duur ${max.duur[0]} ms (${max.duur[1]}), ` +
    `langzaamste render ${max.render[0]} ms (${max.render[1]}), minste kleuren ${minKleuren[0]} (${minKleuren[1]})`);
  process.exit(fouten.length ? 1 : 0);
})();
