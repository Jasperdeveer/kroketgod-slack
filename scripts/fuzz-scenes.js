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
// Aan het eind een samenvatting, met het laagste aantal kleuren waarmee een GIF onder de grens kwam (16 is
// de laatste trap: daar zakt de kwaliteit); bij een fout is de exitcode 1.

'use strict';

const { maakSceneGif } = require('../lib/scenebeeld.js');
const { gifInfo, zaad } = require('../lib/memebeeld.js');
const { BOUWDOOS, leesRegie } = require('../lib/regisseur.js');
const { heeftFiguur, ALLE_SLEUTELS } = require('../lib/fluent.js');
const { EMOJI_MAX_BYTES } = require('../lib/emojigieterij.js');
const { FORMATS } = require('../lib/emojiformats.js');

const AANTAL = Math.max(1, parseInt(process.argv[2], 10) || 300);
const PER_FORMAT = Math.max(3, Math.round(AANTAL / 50)); // de extra reeks per format
const rng = zaad('fuzz-scenes');
const kies = (lijst) => lijst[Math.floor(rng() * lijst.length)];
const sleutel = (lijst) => kies(Object.keys(lijst));
const kleur = () => `#${Math.floor(rng() * 0xffffff).toString(16).padStart(6, '0')}`;
const teken = (k) => String.fromCodePoint(...k.split('-').map((h) => parseInt(h, 16)));
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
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

function scene(i) {
  const zinHeld = rng() < 0.1;
  const obj = rng() < 0.15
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
  let minKleuren = [Infinity], stijlen = 0, formats = 0, zinHelden = 0;
  const toevalNu = () => Math.floor(rng() * 0xffffffff).toString(16).padStart(8, '0');
  const proef = async (s, z, toeval, wat) => {
    try {
      const t0 = process.hrtime.bigint();
      const g = await maakSceneGif(s, z, { zaad: z, toeval });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      const info = gifInfo(g.buf);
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
  for (let i = 0; i < AANTAL; i++) {
    const s = scene(i), z = zin();
    const toeval = toevalNu();
    const wat = s ? `#${i} ${s.soort === 'stijl' ? `stijl ${s.stijl}` : `${s.achtergrond.soort}/${s.effect}/${s.letter}/${s.grap.soort}`} "${z}"` : `#${i}`;
    if (!s) { fouten.push(`${wat}: leesRegie gaf null`); continue; }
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
  for (const f of fouten) console.error(`FOUT ${f}`);
  console.log(`fuzz: ${AANTAL} scènes (${stijlen} stijl waarvan ${formats} format, ${AANTAL - stijlen} vrij waarvan ${zinHelden} met de zin als held) ` +
    `+ ${Object.keys(FORMATS).length} formats × ${PER_FORMAT} zinnen, ${fouten.length} fouten; ` +
    `grootste GIF ${max.bytes[0]} bytes (${max.bytes[1]}), langste duur ${max.duur[0]} ms (${max.duur[1]}), ` +
    `langzaamste render ${max.render[0]} ms (${max.render[1]}), minste kleuren ${minKleuren[0]} (${minKleuren[1]})`);
  process.exit(fouten.length ? 1 : 0);
})();
