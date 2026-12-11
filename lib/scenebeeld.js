// ── De scènetekenaar van de Emojigieterij: een Scene wordt een film en een GIF ──────────
//
// De regisseur (lib/regisseur.js) kiest per zin een Scene: een complete stijl (een genre uit
// lib/memebeeld.js of een format uit lib/emojiformats.js), of een vrije scène uit de BOUWDOOS
// (achtergrond, letter, woordeffect, figuren, de kroket, een grap).
// Deze module tekent hem, in de stijl van de handgemaakte set: dikke letters met een rand, felle
// kleuren, de kroket met gezicht als hoofdpersoon en een grap aan het eind.
//
// De film (zoals memeFilm): elk woord groot in beeld, twee overgangsbeelden en twee rustbeelden per
// woord; dan GRAP_BEELDEN beelden grap en een slotbeeld. In de grap staat de held in het midden: de
// kroket, anders de eerste figuur, anders de zin zelf. Onderin staat het onderschrift: de grapTekst,
// anders het laatste woord van de zin (zoals in het origineel van de zonnestraal).
//
// Een tekening-scène (soort 'tekening', Herziening 4) heeft een eigen film: de tekening die het taalmodel
// zelf maakte (lib/tekening.js) is de held, met bewegende delen en de zin als ondertitel; zie "De tekening".
// Heeft de tekening een bruikbaar tekstvak (Herziening 5), dan staat de zin daarin in plaats van in de band.
// Een tekening die niet (meer) door de controle komt, wordt gewoon de scène eromheen.
//
// Elke achtergrond, elk effect, elke beweging, plek en grap is één item in een object hieronder: wie
// er een aan de BOUWDOOS toevoegt, voegt hier één functie toe (de test bewaakt dat).
//
// Kleuren: kleur1 en kleur2 zijn bij elke achtergrond de hoofdkleuren achter de tekst, want daartegen
// rekent de regisseur het contrast. De tekst staat altijd in tekstKleur met een dikke rand in randKleur.
//
// Puur: sceneFilm geeft een lijst { svg, ms }, zonder klok of Math.random. Het toeval komt uit het zaad
// (zin + toeval), dus dezelfde invoer geeft dezelfde film en een ander toeval andere details.
// maakSceneGif rendert via maakMemeGif (128 px).

'use strict';

const {
  GENRES, memeFilm, maakMemeGif, kroket, zetZin, LETTERS, normaliseerWoorden, GRAP_BEELDEN, MAX_DUUR_MS, POP_MS, W, H,
  woordSvg, zaad: maakZaad, svgDoc, klem, uit, terug, lerp, ster, rond, laserstraal, KULOGEN,
} = require('./memebeeld.js');
const { BOUWDOOS, GEZICHTEN, STANDAARD, contrast } = require('./regisseur.js');
const { figuurSvg } = require('./fluent.js');
const { FORMATS, formatFilm } = require('./emojiformats.js');
const { EMOJI_MAX_BYTES } = require('./emojigieterij.js');
const { schoonTekening, beweegDelen, tekeningStukken, zetStukken, tekstVak } = require('./tekening.js');

const EMOJI_PX = 128;
const TEMPO = { woord: 460, grap: 85, slot: 800 };
const POP = 2;                       // overgangsbeelden per woord (zoals memeFilm bij 'emoji')
const WX = 240, WY = 236;            // het midden van een woord
const WOORD_BREEDTE = 420;           // zo breed mag een woord, zonder rand
const MAX_KAP = 170;                 // de hoogte van een hoofdletter, hoogstens
const MAX_MAAT = 190;
const HX = 240, HY = 205;            // het midden van de held in de grap
const ONDER_Y = 405;                 // het onderschrift
const STEMPELWOORDEN = Object.freeze(['GOEDGEKEURD', 'AFGEKEURD', 'GEFRITUURD', 'VERBODEN']);
const VERKOOLD = { licht: '#6d5446', basis: '#3d2b22', donker: '#1f140f', kruim: '#120b08' };
const GESCHROKKEN = GEZICHTEN.geschrokken;
const UITGETELD = GEZICHTEN.uitgeteld;
const VRIJ = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder', 'boven', 'onder'];

// ── Gereedschap ──────────────────────────────────────────────────────────────

const f = (n) => Math.round(n * 10) / 10;
const f3 = (n) => Math.round(n * 1000) / 1000;
const VOL = `width="${W}" height="${H}"`;
const vlak = (kleur) => `<rect ${VOL} fill="${kleur}"/>`;
const lengte = (w) => [...String(w)].length;

// Twee kleuren '#rrggbb' gemengd (t = 0: a, 1: b). Alleen voor details, nooit groot achter de tekst.
function meng(a, b, t) {
  const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(lerp(p(a, i), p(b, i), t)).toString(16).padStart(2, '0')).join('')}`;
}

// ── Hoe breed een woord is ──
// LETTERS[..].breedte is de gemiddelde letterbreedte. Per teken gemeten met resvg in de acht letters van
// de bouwdoos is een M of W tot anderhalf keer zo breed, H, N, O, Q en nog een paar iets breder. Smalle
// tekens (I, !, .) tellen als 1, zodat er nooit iets te krap wordt. In de twee pixelletters is elk teken
// even breed: daar telt alles als 1.
const BREED = { M: 1.5, W: 1.45, Q: 1.18, '&': 1.15, H: 1.12, N: 1.12, V: 1.12, X: 1.12, Y: 1.12, O: 1.1, D: 1.06, A: 1.05, G: 1.05, U: 1.03 };
const VASTE_BREEDTE = new Set(['pixel', 'vt323']);
const breedVan = (t, letter) => (VASTE_BREEDTE.has(letter) ? 1 : BREED[t] || 1);
const emVan = (tekst, letter) => [...String(tekst)].reduce((a, t) => a + breedVan(t, letter), 0);
const RAND = 0.16;     // de rand is 0,16 × de maat, minstens 6 px; hij steekt aan elke kant half uit
const SCHADUW = 0.4;   // de schaduw schuift 0,4 × de rand naar rechtsonder
const randVoor = (maat) => Math.max(6, maat * RAND);

// De grootste maat waarbij het woord mét rand en schaduw in `breedte` past en een hoofdletter hoogstens
// `kapMax` hoog is.
function maatVoor(woord, letter, breedte, kapMax) {
  const L = LETTERS[letter], em = Math.max(1, emVan(woord, letter)) * L.breedte;
  let maat = Math.min(kapMax / L.kap, breedte / (em + RAND * (1 + SCHADUW)));
  if (maat * RAND < 6) maat = Math.min(maat, (breedte - 6 * (1 + SCHADUW)) / em);
  return maat;
}

// Waar elke letter staat als het woord rond cx staat: [links, breedte] per teken.
function letterVakken(woord, letter, cx, maat) {
  const b = LETTERS[letter].breedte * maat;
  let x = cx - emVan(woord, letter) * b / 2;
  return [...String(woord)].map((t) => { const vak = [x, breedVan(t, letter) * b]; x += vak[1]; return vak; });
}

function plaatsWoord(woord, letter) {
  const maat = Math.min(MAX_MAAT, maatVoor(woord, letter, WOORD_BREEDTE, MAX_KAP));
  return { cx: WX, cy: WY, maat, randB: randVoor(maat) };
}

// Het vak (binnen 480×480) van een woord in rust, met de rand en de schaduw erbij.
function woordVak(woord, letter) {
  const l = Object.hasOwn(BOUWDOOS.letters, letter) ? letter : STANDAARD.letter;
  const { cx, cy, maat, randB } = plaatsWoord(woord, l);
  const kern = emVan(woord, l) * LETTERS[l].breedte * maat, hoog = LETTERS[l].kap * maat;
  return { x: cx - (kern + randB) / 2, y: cy - (hoog + randB) / 2, breedte: kern + randB * (1 + SCHADUW), hoogte: hoog + randB * (1 + SCHADUW) };
}

// Een woord zoals in de originelen: een harde schaduw, dan de rand, dan de letter. Rand en vulling zijn
// aparte lagen, zodat geen rand in een buurletter snijdt. vorm: een pad (druppels) dat meedoet.
function dikWoord(c, x, y, woord, maat, randB, { extra = '', vorm = '' } = {}) {
  const o = { font: c.letter, maat, extra };
  const d = randB * SCHADUW;
  return woordSvg(x + d, y + d, woord, { ...o, kleur: c.rk, rand: c.rk, randB }) +
    (vorm ? `<path d="${vorm}" fill="${c.rk}" stroke="${c.rk}" stroke-width="${f(randB)}" stroke-linejoin="round"/>` : '') +
    woordSvg(x, y, woord, { ...o, kleur: c.rk, rand: c.rk, randB }) +
    (vorm ? `<path d="${vorm}" fill="${c.tk}"/>` : '') +
    woordSvg(x, y, woord, { ...o, kleur: c.tk });
}

// Een los woord (onderschrift, BOEM!, K.O.) rond (x,y).
function losWoord(c, woord, x, y, breedte, kapMax, { schaal = 1, hoek = 0 } = {}) {
  const maat = maatVoor(woord, c.letter, breedte, kapMax);
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f3(schaal)})">${dikWoord(c, 0, 0, woord, maat, randVoor(maat))}</g>`;
}

// zetZin rekent met de gemiddelde letterbreedte en zonder rand: maak de maat kleiner tot elke regel met
// brede letters, rand en schaduw in `breedte` past.
function pasZin(zet, letter, breedte) {
  const maat = Math.min(zet.maat, ...zet.regels.map((r) => maatVoor(r, letter, breedte, Infinity)));
  return { ...zet, maat };
}

// De hele zin als held (geen kroket en geen figuren), rond (0,0).
function zinBlok(c, zet) {
  const stap = zet.maat * LETTERS[c.letter].kap * 1.4;
  return zet.regels.map((r, i) => dikWoord(c, 0, (i - (zet.regels.length - 1) / 2) * stap, r, zet.maat, randVoor(zet.maat))).join('');
}

const traan = (c) => (c.ms % 1200) / 1200;
const rondPunt = (w, transform, inhoud) => `<g transform="translate(${w.cx} ${w.cy}) ${transform} translate(${-w.cx} ${-w.cy})">${inhoud}</g>`;
const stuiterUit = (t) => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
  if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
  return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
};

// ── Achtergronden ────────────────────────────────────────────────────────────
// (c) => SVG over het hele beeld. c.k1/c.k2 de kleuren, c.ms/c.n de tijd en het beeldnummer, c.rng(label)
// vast toeval, c.defs een lijst voor <defs>. kleur1 en kleur2 zijn altijd de hoofdkleuren.

const STRALEN = (() => {
  let d = '';
  for (let i = 0; i < 20; i += 2) {
    const a = i / 20 * 2 * Math.PI, b = (i + 1) / 20 * 2 * Math.PI;
    d += `M0,0L${f(Math.cos(a) * 700)},${f(Math.sin(a) * 700)}L${f(Math.cos(b) * 700)},${f(Math.sin(b) * 700)}Z`;
  }
  return d;
})();

const verloopDef = (id, k1, k2, extra = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${extra}><stop offset="0" stop-color="${k1}"/><stop offset="1" stop-color="${k2}"/></linearGradient>`;

const ACHTERGRONDEN = {
  effen: (c) => vlak(c.k1) + `<path d="${rond(12, 12, W - 24, H - 24, 34)}" fill="none" stroke="${c.k2}" stroke-width="14"/>`,

  verloop(c) {
    c.defs.push(verloopDef('bgv', c.k1, c.k2, `gradientTransform="rotate(${f(c.cast.bgHoek + c.n * 7)} 0.5 0.5)"`));
    return `<rect ${VOL} fill="url(#bgv)"/>`;
  },

  zonnestraal: (c) => vlak(c.k1) +
    `<path d="${STRALEN}" fill="${c.k2}" transform="translate(${WX} ${WY}) rotate(${f(c.cast.bgHoek + c.ms * 0.03)})"/>`,

  tunnel(c) {
    const a = c.cast.bgHoek + c.ms * 0.05;
    let t = '';
    for (let j = 0; j < 11; j++) {
      const z = 760 * 0.78 ** j;
      t += `<rect x="${f(-z / 2)}" y="${f(-z / 2)}" width="${f(z)}" height="${f(z)}" fill="${j % 2 ? c.k2 : c.k1}" transform="rotate(${f(a * (1 + j * 0.15) + j * 12)})"/>`;
    }
    return `<g transform="translate(${WX} ${WY})">${t}</g>`;
  },

  sterren(c) {
    c.defs.push(verloopDef('bgs', c.k1, c.k2));
    const r = c.rng('sterren');
    let s = `<rect ${VOL} fill="url(#bgs)"/><g fill="#fff">`;
    for (let i = 0; i < 44; i++) {
      const x = r() * W, y = r() * H, g = 1.5 + r() * 2.5;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(g * ((i + c.n) % 4 ? 1 : 1.8))}"/>`;
    }
    s += '</g>';
    for (let i = 0; i < 5; i++) {
      const x = 30 + r() * 420, y = 30 + r() * 420, g = 12 + r() * 12;
      s += ster(x, y, g * ((i + c.n) % 2 ? 1 : 0.55), '#fff', 4, 0.22);
    }
    return s;
  },

  // Horizontale stukjes ruis: dat comprimeert in een GIF veel beter dan losse stippen.
  tvruis(c) {
    const r = c.rng(`ruis${c.n % 5}`);
    let s = '';
    for (let y = 0; y < H; y += 12) {
      for (let x = -r() * 40; x < W;) {
        const b = 12 + r() * 60;
        if (r() < 0.5) s += `<rect x="${f(x)}" y="${y}" width="${f(b)}" height="12"/>`;
        x += b;
      }
    }
    const band = (c.n * 53) % (H + 80) - 40;
    return vlak(c.k1) + `<g fill="${c.k2}">${s}</g><rect y="${band}" width="${W}" height="36" fill="#fff" fill-opacity="0.2"/>`;
  },

  vaporwave(c) {
    const mid = meng(c.k1, c.k2, 0.5);
    c.defs.push(verloopDef('bgw', c.k1, mid));
    let s = `<rect width="${W}" height="300" fill="url(#bgw)"/><circle cx="240" cy="210" r="140" fill="${c.k2}"/>`;
    for (let i = 0; i < 5; i++) s += `<rect x="90" y="${f(228 + i * 18 + ((c.n * 4) % 18))}" width="300" height="${4 + i * 2}" fill="${mid}"/>`;
    let rooster = '';
    const fase = (c.ms / 400) % 1;
    for (let i = 0; i < 8; i++) { const d = (i + fase) / 8; rooster += `M0,${f(300 + 180 * d * d)}H${W}`; }
    for (let i = -7; i <= 7; i++) rooster += `M240,300L${240 + i * 90},${H}`;
    return s + `<rect y="300" width="${W}" height="${H - 300}" fill="${c.k1}"/>` +
      `<path d="${rooster}" stroke="${c.k2}" stroke-width="4" fill="none"/><path d="M0,300H${W}" stroke="${c.k2}" stroke-width="6"/>`;
  },

  regen(c) {
    const r = c.rng('regen');
    let d = '';
    for (let i = 0; i < 36; i++) {
      const x = r() * (W + 120), y0 = r() * 600, l = 30 + r() * 40, v = 1.1 + r() * 0.6;
      d += `M${f(x)},${f((y0 + c.ms * v) % 600 - 60)}l-18,${f(l)}`;
    }
    return vlak(c.k1) + `<path d="${d}" stroke="${c.k2}" stroke-width="7" stroke-linecap="round"/>`;
  },

  confetti(c) {
    const r = c.rng('confetti'), kleuren = [c.k2, '#ffffff', '#ffd400', c.k2, '#2bd9ff'];
    let s = vlak(c.k1);
    for (let i = 0; i < 40; i++) {
      const x0 = r() * W, y0 = r() * 560, v = 0.12 + r() * 0.12, draai = r() * 360;
      const x = x0 + Math.sin(c.ms / 280 + i) * 14, y = (y0 + c.ms * v) % 560 - 40;
      s += `<rect x="-9" y="-5" width="18" height="10" fill="${kleuren[i % kleuren.length]}" transform="translate(${f(x)} ${f(y)}) rotate(${f(draai + c.ms * 0.4)})"/>`;
    }
    return s;
  },

  vlammen(c) {
    const tong = (basis, hoog, laag, label) => {
      const r = c.rng(`${label}${c.n % 6}`);
      let d = `M0,${H}V${basis}`;
      for (let x = 0; x < W; x += 48) {
        const h = laag + r() * (hoog - laag);
        d += `Q${x + 4},${f(basis - h * 0.9)} ${x + 24},${f(basis - h)}Q${x + 30},${f(basis - h * 0.45)} ${x + 48},${basis}`;
      }
      return `${d}V${H}Z`;
    };
    return vlak(c.k1) + `<path d="${tong(420, 300, 140, 'vlam')}" fill="${c.k2}"/>` +
      `<path d="${tong(460, 170, 70, 'kern')}" fill="${meng(c.k2, '#ffe600', 0.55)}"/>`;
  },

  golven(c) {
    let s = vlak(c.k1);
    for (let j = 0; j < 4; j++) {
      const y0 = 250 + j * 58, fase = c.ms / 260 + j * 1.7;
      let d = `M-10,${H + 10}`;
      for (let x = 0; x <= W; x += 24) d += `L${x},${f(y0 + Math.sin(x / 55 + fase) * 16)}`;
      s += `<path d="${d}L${W + 10},${H + 10}Z" fill="${j % 2 ? c.k1 : c.k2}" stroke="#fff" stroke-opacity="0.55" stroke-width="5"/>`;
    }
    return s;
  },

  ruitjes(c) {
    const z = 60, o = (c.n * 12) % (2 * z);
    c.defs.push(`<pattern id="bgr" width="${2 * z}" height="${2 * z}" patternUnits="userSpaceOnUse" patternTransform="translate(${o} ${o})">` +
      `<rect width="${2 * z}" height="${2 * z}" fill="${c.k1}"/><rect width="${z}" height="${z}" fill="${c.k2}"/><rect x="${z}" y="${z}" width="${z}" height="${z}" fill="${c.k2}"/></pattern>`);
    return `<rect ${VOL} fill="url(#bgr)"/>`;
  },

  dia(c) {
    const staven = [52, 84, 66, 110, 92].map((h, j) => {
      const hh = h * ((c.n + j) % 3 ? 1 : 0.9);
      return `<rect x="${40 + j * 34}" y="${f(452 - hh)}" width="24" height="${f(hh)}" fill="${c.k2}" stroke="${c.rk}" stroke-width="2"/>`;
    }).join('');
    return vlak(c.k1) + `<rect width="${W}" height="64" fill="${c.k2}"/>` +
      woordSvg(20, 32, 'Kwartaaloverzicht Q4', { font: 'dejavu', maat: 28, kleur: c.tk, rand: c.rk, randB: 4, anker: 'start' }) +
      staven + `<path d="M30,452H220" stroke="${c.rk}" stroke-width="4"/>` +
      woordSvg(W - 18, H - 16, 'dia 47 van 112', { font: 'dejavuDun', maat: 16, kleur: c.rk, anker: 'end' });
  },

  studio(c) {
    c.defs.push(verloopDef('bgst', c.k1, c.k2));
    const lijn = meng(c.k1, '#ffffff', 0.3);
    return `<rect ${VOL} fill="url(#bgst)"/>` +
      `<g fill="none" stroke="${lijn}" stroke-width="4" opacity="0.7"><circle cx="240" cy="200" r="130"/><ellipse cx="240" cy="200" rx="64" ry="130"/><path d="M110,200H370M126,135H354M126,265H354"/></g>` +
      `<rect x="16" y="80" width="78" height="150" fill="${c.k2}" stroke="${lijn}" stroke-width="3"/><rect x="386" y="80" width="78" height="150" fill="${c.k2}" stroke="${lijn}" stroke-width="3"/>` +
      `<path d="M40,360H440L472,430H8Z" fill="${c.k2}" stroke="${lijn}" stroke-width="4"/>` +
      `<rect x="14" y="14" width="86" height="34" fill="#d60000"/>` + (c.n % 2 ? '' : '<circle cx="30" cy="31" r="6" fill="#fff"/>') +
      woordSvg(64, 31, 'LIVE', { font: 'dejavu', maat: 22, kleur: '#fff' });
  },
};

// ── Woordeffecten ────────────────────────────────────────────────────────────
// (c, w) => SVG van het huidige woord. w = { woord, cx, cy, maat, randB }; c.t = 0..1 binnenkomen
// (1 = rust), c.tik = 0/1 de twee rustbeelden. In rust ligt het woord in woordVak (op een paar
// pixels wiebel na).

const tekst = (c, w, o) => dikWoord(c, w.cx, w.cy, w.woord, w.maat, w.randB, o);

// Druppels hangen alleen onder een platte onderkant (zoals de originele druipletters): onder een O, S of
// C leest een druppel als een accent (Ç, Ş). Lengte en dikte volgen de hoogte van een hoofdletter.
const ROND_ONDER = /[OQCSGUJ035689]/;
function druppels(c, w, groei) {
  const kap = LETTERS[c.letter].kap * w.maat, basis = w.cy + kap / 2;
  const vakken = letterVakken(w.woord, c.letter, w.cx, w.maat);
  const r = c.rng(`druip${c.i}`);
  let d = '';
  [...w.woord].forEach((t, j) => {
    const lang = Math.max(18, kap * (0.3 + r() * 0.5)) * groei, dik = Math.max(4, kap * (0.07 + r() * 0.04));
    const [links, b] = vakken[j], x = links + b * (0.3 + r() * 0.4), mee = r() < 0.75;
    if (!mee || !/[A-Z0-9?!]/.test(t) || ROND_ONDER.test(t)) return;
    const top = basis - w.maat * 0.12, onder = Math.max(top, Math.min(basis + lang, 450 - dik));
    d += `M${f(x - dik)},${f(top)}V${f(onder)}A${f(dik)},${f(dik)} 0 0 0 ${f(x + dik)},${f(onder)}V${f(top)}Z`;
  });
  return d;
}

const EFFECTEN = {
  pop: (c, w) => rondPunt(w, `scale(${f3(c.t < 1 ? 0.2 + 0.8 * terug(c.t) : c.tik ? 1 : 0.96)})`, tekst(c, w)),

  stuiter(c, w) {
    if (c.t < 1) return `<g transform="translate(0 ${f(-(1 - stuiterUit(c.t * c.t)) * 330)})">${tekst(c, w)}</g>`;
    if (c.tik) return tekst(c, w);
    return rondPunt(w, `translate(0 ${f(w.maat * LETTERS[c.letter].kap * 0.06)}) scale(1.06 0.88)`, tekst(c, w));
  },

  wiebel: (c, w) => rondPunt(w, `rotate(${f(c.t < 1 ? (c.n % 2 ? 16 : -16) * (1 - c.t * 0.5) : c.tik ? 5 : -5)})`, tekst(c, w)),

  // Letter voor letter: een knipsel dat naar rechts schuift, met een cursor eronder.
  typemachine(c, w) {
    const n = lengte(w.woord), L = LETTERS[c.letter];
    const zichtbaar = c.t < 1 ? Math.max(1, Math.ceil(n * c.t)) : n;
    const [links, lw] = letterVakken(w.woord, c.letter, w.cx, w.maat)[zichtbaar - 1], rechts = links + lw;
    const cursor = c.t < 1 || !c.tik
      ? `<rect x="${f(links + lw * 0.1)}" y="${f(w.cy + L.kap * w.maat / 2 + w.randB)}" width="${f(lw * 0.8)}" height="${f(Math.max(8, w.maat * 0.1))}" fill="${c.tk}" stroke="${c.rk}" stroke-width="3"/>`
      : '';
    if (c.t >= 1) return tekst(c, w) + cursor;
    c.defs.push(`<clipPath id="tik"><rect x="0" y="0" width="${f(rechts + w.randB * 0.6)}" height="${H}"/></clipPath>`);
    return `<g clip-path="url(#tik)">${tekst(c, w)}</g>${cursor}`;
  },

  glitch(c, w) {
    const d = c.t < 1 ? 30 * (1 - c.t) + 6 : c.tik ? 6 : 0;
    if (!d) return tekst(c, w);
    const o = { font: c.letter, maat: w.maat, randB: w.randB, extra: 'fill-opacity="0.85" stroke-opacity="0.85"' };
    let s = woordSvg(w.cx - d, w.cy, w.woord, { ...o, kleur: '#00e5ff', rand: '#00e5ff' }) +
      woordSvg(w.cx + d, w.cy - d * 0.3, w.woord, { ...o, kleur: '#ff00aa', rand: '#ff00aa' }) + tekst(c, w);
    if (c.t >= 1) return s;
    const h = LETTERS[c.letter].kap * w.maat;
    const y = w.cy - h / 2 + c.rng(`snede${c.n}`)() * h * 0.6;
    c.defs.push(`<clipPath id="snede"><rect x="0" y="${f(y)}" width="${W}" height="${f(h * 0.3)}"/></clipPath>`);
    s += `<g clip-path="url(#snede)"><g transform="translate(${f(d * 1.6)} 0)">${tekst(c, w)}</g></g>`;
    return s;
  },

  neon(c, w) {
    const aan = c.t < 1 ? (c.t < 0.5 ? 0 : 0.6) : c.tik ? 0.75 : 1;
    if (!aan) return `<g opacity="0.45">${tekst(c, w)}</g>`;
    c.defs.push('<filter id="gloed" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>');
    return `<g filter="url(#gloed)" opacity="${f(aan)}">${woordSvg(w.cx, w.cy, w.woord, { font: c.letter, maat: w.maat, kleur: c.tk, rand: c.tk, randB: w.randB * 2.2 })}</g>` + tekst(c, w);
  },

  druip: (c, w) => tekst(c, w, { vorm: druppels(c, w, c.t < 1 ? 0.25 + 0.6 * c.t : c.tik ? 1.15 : 1) }),

  zoom(c, w) {
    if (c.t < 1) return rondPunt(w, `scale(${f3(lerp(3.4, 1, uit(c.t)))})`, `<g opacity="${f(0.35 + 0.65 * c.t)}">${tekst(c, w)}</g>`);
    return rondPunt(w, `scale(${c.tik ? 1.02 : 1})`, tekst(c, w));
  },

  schud(c, w) {
    const r = c.rng(`schud${c.n}`), a = c.t < 1 ? 22 : 7;
    return `<g transform="translate(${f((r() - 0.5) * 2 * a)} ${f((r() - 0.5) * 2 * a)}) rotate(${f((r() - 0.5) * (c.t < 1 ? 10 : 4))} ${w.cx} ${w.cy})">${tekst(c, w)}</g>`;
  },

  // Elke letter op een golf: dy en rotate per teken, zodat het woord één <text> blijft.
  golf(c, w) {
    const n = lengte(w.woord), A = w.maat * (c.t < 1 ? 0.22 : 0.1), fase = c.n * 1.3;
    const dy = [], draai = [];
    let vorige = 0;
    for (let j = 0; j < n; j++) {
      const y = Math.sin(j * 0.9 + fase) * A;
      dy.push(f(y - vorige));
      vorige = y;
      draai.push(f(Math.cos(j * 0.9 + fase) * 8));
    }
    return tekst(c, w, { extra: `dy="${dy.join(' ')}" rotate="${draai.join(' ')}"` });
  },
};

// Alleen het woord zoals het in rust staat, op een doorzichtige grond (voor de inkttoets in de tests):
// effect en tik kiezen het rustbeeld, kantel de scheefstand die bereid per woord loot (hoogstens 4°).
function woordInRust(woord, letter, { effect = 'pop', tik = 1, kantel = 0 } = {}) {
  const l = Object.hasOwn(BOUWDOOS.letters, letter) ? letter : STANDAARD.letter;
  const w = { woord, ...plaatsWoord(woord, l) };
  const c = { letter: l, tk: '#ffffff', rk: '#000000', t: 1, tik, n: 0, i: 0, defs: [], rng: (label) => maakZaad(`rust|${label}`) };
  const laag = EFFECTEN[Object.hasOwn(EFFECTEN, effect) ? effect : 'pop'](c, w);
  return svgDoc(`<g transform="rotate(${f(kantel)} ${w.cx} ${w.cy})">${laag}</g>`, c.defs.join(''));
}

// ── Figuren: plekken en bewegingen ───────────────────────────────────────────
// Een plek is een lijst [x, y, maat] (rondom: zeven kleine kopieën; onderin blijft vrij voor de kroket).
// Een beweging is (c, j) => { dx, dy, hoek, schaal }; j maakt kopieën en figuren ongelijk.

const PLEKKEN = {
  linksboven: [[78, 78, 116]],
  rechtsboven: [[402, 78, 116]],
  linksonder: [[78, 402, 116]],
  rechtsonder: [[402, 402, 116]],
  boven: [[240, 70, 108]],
  onder: [[240, 410, 108]],
  achter: [[240, 236, 330]],
  rondom: [[50, 50, 62], [240, 36, 56], [430, 50, 62], [446, 236, 56], [430, 424, 62], [34, 236, 56], [50, 424, 62]],
};

const BEWEGINGEN = {
  stil: () => ({}),
  wiebel: (c, j) => ({ hoek: (c.n + j) % 2 ? 14 : -14 }),
  stuiter: (c, j) => ({ dy: [0, -42, -20][(c.n + j) % 3] }),
  draai: (c, j) => ({ hoek: (c.ms * 0.36 + j * 70) % 360 }),
  zweef: (c, j) => ({ dy: Math.sin(c.ms / 260 + j * 2) * 16 }),
  invliegen(c, j) {
    const p = klem(c.n / 3);
    return { dx: (1 - uit(p)) * (j % 2 ? 420 : -420), hoek: (1 - p) * -60, dy: p < 1 ? 0 : (c.n % 2) * -4 };
  },
  puls: (c, j) => ({ schaal: (c.n + j) % 2 ? 1.22 : 0.9 }),
  val(c) {
    const p = klem(c.n / 3);
    return { dy: -(1 - p * p) * 520 };
  },
};

// a: wat de grap met alle figuren doet ({ dx, dy, hoek, schaal, uiteen, weg }).
function figurenLaag(c, a = {}) {
  if (a.weg) return '';
  let s = '';
  c.cast.figuren.forEach((fg, j) => {
    if (c.fase !== 'woord' && c.cast.held === 'figuur' && j === 0) return;
    PLEKKEN[fg.plek].forEach(([x0, y0, maat], m) => {
      const b = BEWEGINGEN[fg.beweging](c, j + m) || {};
      let x = x0 + (b.dx || 0) + (a.dx || 0), y = y0 + (b.dy || 0) + (a.dy || 0);
      let hoek = b.hoek || 0;
      if (a.uiteen) {
        x += (x0 - WX) * a.uiteen * 1.6;
        y += (y0 - WY) * a.uiteen * 1.6 - a.uiteen * 40;
        hoek += a.uiteen * 300;
      }
      const schaal = (maat / 100) * (b.schaal || 1) * (a.schaal || 1);
      const val = a.hoek ? `rotate(${f(a.hoek)} ${f(x)} ${f(y + maat / 2)}) ` : '';
      s += `<use href="#${fg.id}" transform="${val}translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f3(schaal)})"${fg.plek === 'achter' ? ' opacity="0.45"' : ''}/>`;
    });
  });
  return s;
}

// ── De kroket en de held ─────────────────────────────────────────────────────

// Tijdens de woorden gluurt de kroket onderin mee en komt per woord iets verder omhoog.
function gluurKroket(c) {
  const g = c.cast.gluur;
  if (!g) return '';
  const n = c.cast.woorden.length, gz = c.cast.gezicht;
  const y = lerp(474, 438, n > 1 ? c.i / (n - 1) : 1);
  const kijk = g < WX ? 0.7 : g > WX ? -0.7 : (c.n % 2 ? 0.5 : -0.5);
  return kroket(g, y, 0.6, { ogen: gz.ogen, mond: gz.mond, traan: gz.traan ? traan(c) : 0, kijk, hoek: g < WX ? 8 : g > WX ? -8 : 0 });
}

// h: { dx, dy, schaal, sy (plet), hoek, px/py (draaipunt t.o.v. het midden), gezicht, armen, kleuren, weg }
function heldSvg(c, h = {}) {
  if (h.weg) return '';
  const C = c.cast;
  let inhoud;
  if (C.held === 'kroket') {
    const gz = h.gezicht || C.gezicht;
    inhoud = kroket(0, 0, C.S, {
      staand: C.staand, ogen: gz.ogen, mond: gz.mond, traan: gz.traan ? traan(c) : 0,
      armen: h.armen === undefined ? null : h.armen, kleuren: h.kleuren, kijk: h.kijk || 0,
    });
  } else if (C.held === 'figuur') inhoud = `<use href="#${C.figuren[0].id}" transform="scale(2.3)"/>`;
  else if (C.held === 'tekening') {
    // De hele tekening is de held: op zijn eigen plek, verkoold na een explosie.
    inhoud = `<g transform="translate(${-HX} ${-HY})">${tekeningLaag(c)}` +
      (h.kleuren === VERKOOLD ? `<rect ${VOL} fill="${VERKOOLD.basis}" fill-opacity="0.6"/>` : '') + '</g>';
  } else inhoud = zinBlok(c, C.zinZet);
  const { dx = 0, dy = 0, schaal = 1, sy = 1, hoek = 0, px = 0, py = 0 } = h;
  return `<g transform="translate(${f(HX + dx)} ${f(HY + dy)}) rotate(${f(hoek)} ${f(px)} ${f(py)}) scale(${f3(schaal)} ${f3(schaal * sy)})">${inhoud}</g>`;
}

const gezichtPunt = (c) => (c.cast.held === 'tekening' ? c.cast.focus.slice(0, 2)
  : [HX, HY + (c.cast.held === 'kroket' && c.cast.staand ? -36.8 * c.cast.S : 0)]);

// Waar de ogen van de kroket zitten (kulogen, zoals gezicht() in lib/memebeeld.js ze zet).
function oogPunten(c) {
  const { S, staand } = c.cast;
  if (c.cast.held === 'tekening') {
    const [x, y, g] = c.cast.focus, d = Math.max(14, g * 0.14);
    return [[x - d, y - d * 0.6], [x + d, y - d * 0.6]];
  }
  return KULOGEN.map((o) => (staand ? [HX + S * 0.95 * o.x, HY + S * (-36.8 + 0.95 * o.y)] : [HX + S * o.x, HY + S * o.y]));
}

// Zoom op punt (x,y); dat punt schuift daarbij naar het midden.
function camera({ x, y, schaal, hoek = 0 }, inhoud) {
  const p = klem((schaal - 1) / 1.4);
  return `<g transform="translate(${f(lerp(x, 240, p))} ${f(lerp(y, 210, p))}) rotate(${f(hoek)}) scale(${f3(schaal)}) translate(${f(-x)} ${f(-y)})">${inhoud}</g>`;
}

// ── Grappen ──────────────────────────────────────────────────────────────────
// (c) => regie voor beeld c.k (0..9) of het slotbeeld (c.slot, dan k = GRAP_BEELDEN). Velden, allemaal
// optioneel: held (zie heldSvg), alles (zie figurenLaag), achter/voor (SVG achter en voor de held),
// scherm (SVG boven alles, onder het onderschrift), camera, schok (px), wit (flits 0..1) en
// woord ({ schaal, hoek, dy, weg } voor het onderschrift).

const knal = (x, y, r, draai = 0) => `<g transform="rotate(${f(draai)} ${f(x)} ${f(y)})">` +
  ster(x, y, r, '#ff3d00', 12, 0.55, 'stroke="#7a1500" stroke-width="6" stroke-linejoin="round"') +
  ster(x, y, r * 0.72, '#ff9100', 12, 0.5) + ster(x, y, r * 0.46, '#ffe600', 10, 0.5) +
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.2)}" fill="#fff"/></g>`;

function rook(c, p) {
  const r = c.rng('rook'), o = f(0.85 * (1 - p * 0.6));
  let s = '';
  for (let i = 0; i < 7; i++) {
    const x = HX + (r() - 0.5) * 260, y = HY + 60 - r() * 80 - p * 120, g = 26 + r() * 30 + p * 20;
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(g)}" fill="${i % 2 ? '#8d8d8d' : '#b5b5b5'}" fill-opacity="${o}" stroke="#4a4a4a" stroke-width="4" stroke-opacity="${o}"/>`;
  }
  return s;
}

function stofwolk(x, y, p) {
  if (p >= 1) return '';
  const g = 18 + p * 30, o = f(0.9 * (1 - p));
  return [[-50, 0, 1], [-18, -16, 1.3], [20, -10, 1.15], [52, 2, 0.9]].map(([dx, dy, m]) =>
    `<circle cx="${f(x + dx * (0.6 + p))}" cy="${f(y + dy)}" r="${f(g * m)}" fill="#f2f2f2" fill-opacity="${o}" stroke="#555" stroke-width="4" stroke-opacity="${o}"/>`).join('');
}

const fonkels = (k) => [[120, 110], [370, 120], [400, 290], [90, 300], [250, 60]]
  .map(([x, y], i) => ster(x, y, (i + k) % 2 ? 24 : 12, '#fff', 4, 0.2, 'stroke="#000" stroke-width="3"')).join('');

const ZOEKER = '<path d="M24,74V24H74M406,24H456V74M24,406V456H74M406,456H456V406" fill="none" stroke="#000" stroke-width="13" stroke-linecap="round"/>' +
  '<path d="M24,74V24H74M406,24H456V74M24,406V456H74M406,456H456V406" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>' +
  '<circle cx="436" cy="48" r="11" fill="#ff2a2a" stroke="#000" stroke-width="3"/>';

function snelheid(x0, y0, x1, y1) {
  return '<g stroke="#fff" stroke-width="9" stroke-linecap="round" opacity="0.75">' +
    [-40, 0, 40].map((o) => `<path d="M${f(x0 + o)},${f(y0 + o * 0.5)}L${f(x1 + o * 0.4)},${f(y1 + o * 0.2)}"/>`).join('') + '</g>';
}

function sterretjes(x, y, k) {
  let s = '';
  for (let i = 0; i < 3; i++) {
    const a = k * 0.9 + i * 2.1;
    s += ster(x + Math.cos(a) * 70, y + Math.sin(a) * 18, 15, '#ffe600', 5, 0.45, 'stroke="#000" stroke-width="3"');
  }
  return s;
}

// Een rubberstempel: rode inkt op een half doorzichtig vlak, zodat het woord op elke grond leesbaar is. Op
// een tekening (Herziening 5) is hij klein en staat hij in een hoek (c.cast.stempelPlek, zie stempelPlek):
// de hoofdrol blijft te zien.
function stempelSvg(c, woord, schaal, dekking, hoek) {
  const P = c.cast.stempelPlek, L = LETTERS[c.letter], inkt = '#d7191c';
  const { maat, rand } = P ? hoekMaat(woord, c.letter, P, STEMPEL_HOEK.schaal, STEMPEL_HOEK.hoek) : { maat: maatVoor(woord, c.letter, 380, 84), rand: 1 };
  const b = emVan(woord, c.letter) * L.breedte * maat + 56 * rand, h = L.kap * maat + 50 * rand;
  const [x, y] = P ? [P.cx, P.cy] : [240, 228];
  return `<g id="stempel" transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f3(schaal)})" opacity="${f(dekking)}">` +
    `<path d="${rond(-b / 2, -h / 2, b, h, 16 * rand)}" fill="#fff" fill-opacity="0.6" stroke="${inkt}" stroke-width="${f(10 * rand)}"/>` +
    `<path d="${rond(-b / 2 + 12 * rand, -h / 2 + 12 * rand, b - 24 * rand, h - 24 * rand, 8 * rand)}" fill="none" stroke="${inkt}" stroke-width="${f(4 * rand)}"/>` +
    woordSvg(0, 0, woord, { font: c.letter, maat, kleur: inkt }) + '</g>';
}

// Een woord van een grap (BOEM!, K.O., BONK): op een tekening in de hoek van de stempel, net zo begrensd.
function grapWoord(c, woord, x, y, breedte, kapMax, o = {}) {
  const P = c.cast.stempelPlek;
  if (!P) return losWoord(c, woord, x, y, breedte, kapMax, o);
  const { maat } = hoekMaat(woord, c.letter, P, Math.max(1, o.schaal || 1) * 1.05, Math.abs(o.hoek || 0), { los: true });
  return `<g id="grapwoord" transform="translate(${f(P.cx)} ${f(P.cy)}) rotate(${f(o.hoek || 0)}) scale(${f3(o.schaal || 1)})">${dikWoord(c, 0, 0, woord, maat, randVoor(maat))}</g>`;
}

// ── Stempels in een hoek (Herziening 5) ──
// Op een tekening bedekt een stempel of een grapwoord nooit de hoofdrol: hooguit 45 % van de breedte, op
// een vrije plek weg van het grootste bewegende deel (meestal de hoofdrol) en van de tekst (stempelPlek).
// Alles in schermpixels van 480. schalen: de slag van de stempel (groot naar 1); maat en plek houden
// rekening met de grootste schaal en de kanteling, zodat ook het eerste beeld binnen de plek blijft.
const STEMPEL_HOEK = Object.freeze({ schalen: [1.25, 1.12, 1.05], schaal: 1.25, hoek: 8, breedte: 0.45 * W - 4, hoogte: 150, marge: 6, rand: 0.7 });

const overlap = (a, b) => (a && b ? Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) : 0);

// De plek voor stempel en grapwoorden: { cx, cy, b, h }. groot: het vak van het grootste bewegende deel
// (meestal de hoofdrol; null als er geen is), tekst: het vak van de tekst (het tekstvak of de band).
// Gezocht over een raster, van 45 % breed tot de helft daarvan: de eerste maat met een plek die het deel
// noch de tekst raakt, wint, en daarin de plek het verst van het deel (zo komt hij in een hoek; zonder deel
// het verst van het midden). Raakt elke plek iets, dan de plek met de minste overlap.
function stempelPlek(groot, tekst) {
  const { breedte: B, hoogte: Hh, marge: M } = STEMPEL_HOEK;
  const stappen = (lo, hi) => { const r = []; for (let v = lo; v < hi; v += 12) r.push(v); r.push(hi); return r; };
  const midden = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
  const [ax, ay] = groot ? midden(groot) : [W / 2, H / 2];
  const afstand = (k) => Math.hypot(midden(k)[0] - ax, midden(k)[1] - ay);
  let reserve = null;
  for (const f of [1, 0.85, 0.7, 0.55]) {
    const b = B * f, h = Hh * f;
    let beste = null;
    for (const x0 of stappen(M, W - M - b)) {
      for (const y0 of stappen(M, H - M - h)) {
        const k = { x0, y0, x1: x0 + b, y1: y0 + h };
        const raak = overlap(k, groot) + overlap(k, tekst);
        if (!beste || raak < beste.raak || (raak === beste.raak && afstand(k) > afstand(beste.k))) beste = { k, raak };
      }
    }
    if (!reserve || beste.raak < reserve.raak) reserve = beste;
    if (beste.raak === 0) break;
  }
  const [cx, cy] = midden(reserve.k);
  return { cx, cy, b: reserve.k.x1 - reserve.k.x0, h: reserve.k.y1 - reserve.k.y0 };
}

// De maat van een woord in de hoek P, zodat het hele ding (stempel: woord plus kader; los: woord met rand en
// schaduw) bij de grootste schaal en gekanteld binnen P past, met een hoofdletter van hoogstens 60 px.
function hoekMaat(woord, letter, P, schaal, hoek, { los = false } = {}) {
  const L = LETTERS[letter], rand = STEMPEL_HOEK.rand;
  const cos = Math.cos(hoek * Math.PI / 180), sin = Math.abs(Math.sin(hoek * Math.PI / 180));
  // Breedte en hoogte als a * maat + p (de rand van een los woord is 0,16 × de maat, minstens 6 px: ruim genomen).
  const [ab, pb] = los ? [emVan(woord, letter) * L.breedte + RAND * (1 + SCHADUW), 6 * (1 + SCHADUW)] : [emVan(woord, letter) * L.breedte, 66 * rand];
  const [ah, ph] = los ? [L.kap + RAND * (1 + SCHADUW), 6 * (1 + SCHADUW)] : [L.kap, 60 * rand];
  const past = (ruimte, a1, p1, a2, p2) => (ruimte / schaal - p1 * cos - p2 * sin) / (a1 * cos + a2 * sin);
  const maat = Math.max(4, Math.min(60 / L.kap, past(P.b, ab, pb, ah, ph), past(P.h, ah, ph, ab, pb)));
  return { maat, rand };
}

const stap = (c) => (c.slot ? GRAP_BEELDEN : c.k);

// Omvallen (p = 0..1, r = de kant): wat rechtop staat, valt om zijn onderste punt en komt dan boven het
// onderschrift te liggen; een liggende kroket rolt op zijn rug.
function val(c, p, r) {
  const C = c.cast;
  if (C.held === 'kroket' && !C.staand) return { hoek: 180 * r * p, dy: -20 * p };
  // De tekening kantelt scheef om haar onderkant en krimpt wat: ze blijft de held en blijft in beeld.
  if (C.held === 'tekening') return { hoek: 28 * r * p, px: 0, py: C.voet, schaal: 1 - 0.18 * p };
  return { hoek: 90 * r * p, px: 0, py: C.voet, dx: -r * C.voet * 0.45 * p, dy: -(C.voet - 40) * p };
}
const ligtHoog = (c) => c.cast.held === 'kroket' && !c.cast.staand;

const GRAPPEN = {
  // Inzoomen op de ogen, dan laserogen (zoals de zonnestraal). Werkt alleen met de kroket: bereid()
  // haalt de kroket er altijd bij, net als de regisseur.
  laserogen(c) {
    const k = stap(c), ogen = oogPunten(c);
    const mx = (ogen[0][0] + ogen[1][0]) / 2, my = (ogen[0][1] + ogen[1][1]) / 2;
    if (k < 3) return { held: { gezicht: { ogen: k ? 'laser' : 'kul', mond: 'tanden' }, armen: 'omhoog' }, camera: { x: mx, y: my, schaal: [1.5, 1.9, 2.3][k] } };
    const dik = k % 2 ? 13 : 18, w = (k % 3) * 5;
    return {
      held: { gezicht: { ogen: 'laser', mond: 'tanden' }, armen: 'zwaai' },
      voor: laserstraal(ogen[0][0], ogen[0][1], 150 + w, dik) + laserstraal(ogen[1][0], ogen[1][1], 30 - w, dik),
      schok: k === 3 ? 8 : 0,
    };
  },

  // Opzwellen, witte knal met BOEM!, de figuren vliegen uiteen; daarna rook en een verkoolde kroket.
  explosie(c) {
    const k = stap(c), r = c.cast.richting;
    if (k < 3) return { held: { schaal: 1 + 0.06 * k, gezicht: GESCHROKKEN, armen: 'omhoog' }, schok: k % 2 ? 7 : -7, alles: { schaal: 1 + 0.08 * k } };
    if (k === 3) return { held: { schaal: 1.2, gezicht: GESCHROKKEN }, voor: knal(HX, HY, 150), wit: 0.85 };
    const p = klem((k - 4) / 3);
    return {
      held: { gezicht: GESCHROKKEN, kleuren: VERKOOLD, armen: 'omhoog' },
      achter: (k <= 7 ? knal(HX, HY, lerp(220, 300, p), k * 9) : '') + (k >= 5 ? rook(c, klem((k - 5) / 5)) : ''),
      voor: k <= 7 ? grapWoord(c, 'BOEM!', 240, c.cast.grapWoordY ?? 82, 320, 70, { hoek: -8 * r, schaal: k === 4 ? 1.3 : 1 }) : '',
      alles: { uiteen: uit(p) },
      schok: k === 4 ? 10 : 0,
    };
  },

  // Een regen van één figuur; de held vangt met zijn armen omhoog.
  regen(c) {
    const k = stap(c), r = c.rng('regenval');
    let druppel = '';
    for (let i = 0; i < 14; i++) {
      const x = 30 + r() * 420, start = -60 - r() * 360, v = 70 + r() * 50, maat = 50 + r() * 40, draai = (r() - 0.5) * 60, grond = 400 + r() * 50;
      const y = Math.min(grond, start + (k + 1) * v), hoek = draai + (y < grond ? k * 25 : 0);
      druppel += c.cast.regen
        ? `<use href="#rg" transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f3(maat / 100)})"/>`
        : ster(x, y, maat / 2, '#ffd400', 5, 0.45, 'stroke="#000" stroke-width="4"');
    }
    return { held: { armen: 'omhoog', dy: k % 2 ? -8 : 0 }, voor: druppel };
  },

  // Dramatische zoom in drie sprongen op het gezicht, met vignet en zwarte balken.
  inzoomen(c) {
    const k = stap(c), sprong = k < 3 ? 0 : k < 6 ? 1 : 2;
    const [x, y] = gezichtPunt(c);
    c.defs.push('<radialGradient id="vignet" cx="50%" cy="50%" r="70%"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.9"/></radialGradient>');
    return {
      camera: { x, y, schaal: [1.3, 1.75, 2.35][sprong], hoek: sprong === 2 ? 7 * c.cast.richting : 0 },
      scherm: `<rect ${VOL} fill="url(#vignet)" opacity="${f(0.45 + sprong * 0.25)}"/><rect width="${W}" height="40" fill="#000"/><rect y="${H - 40}" width="${W}" height="40" fill="#000"/>`,
      wit: k === 6 ? 0.7 : 0,
      woord: { schaal: sprong === 2 ? 1.08 : 1 },
    };
  },

  // Een stempel daalt en slaat neer: de grapTekst, anders een vast woord (gekozen met het zaad).
  stempel(c) {
    const k = stap(c), hoek = c.cast.stempelPlek ? 1 : 0;
    return {
      held: { gezicht: k === 3 || k === 4 ? GESCHROKKEN : undefined, sy: k === 3 ? 0.9 : 1 },
      scherm: stempelSvg(c, c.cast.stempelWoord, (hoek ? STEMPEL_HOEK.schalen : [2.6, 1.8, 1.25])[k] ?? 1, [0.3, 0.5, 0.75][k] ?? 0.95,
        -(hoek ? STEMPEL_HOEK.hoek : 12) * c.cast.richting),
      schok: k === 3 ? 10 : k === 4 ? -5 : 0,
    };
  },

  // Een klap, de held valt achterover met X-ogen, sterretjes om het hoofd en K.O.; alles gaat mee om.
  ko(c) {
    const k = stap(c), r = c.cast.richting, [gx, gy] = gezichtPunt(c), voet = c.cast.voet;
    if (k < 2) {
      return {
        held: { hoek: -12 * r * (k + 1), dx: -14 * r * (k + 1), px: 0, py: voet, gezicht: GESCHROKKEN },
        voor: ster(gx + 70 * r, gy, 60 + k * 30, '#fff', 8, 0.4, 'stroke="#000" stroke-width="5"'),
        schok: 10,
      };
    }
    const p = uit(klem((k - 2) / 3));
    return {
      held: { ...val(c, p, -r), gezicht: UITGETELD },
      alles: { hoek: -r * 90 * p },
      voor: (k >= 4 ? sterretjes(240, ligtHoog(c) ? 112 : 160, k) : '') + (k >= 5 ? grapWoord(c, 'K.O.', 240, (c.cast.grapWoordY ?? 82) - 10, 300, 70, { schaal: k === 5 ? 1.5 : 1, hoek: -6 * r }) : ''),
      schok: k === 4 ? 8 : 0,
    };
  },

  // Aanloop (hurken), dan schiet alles schuin het beeld uit; er blijft een stofwolk en een ster over.
  wegvliegen(c) {
    const k = stap(c), r = c.cast.richting, voet = HY + c.cast.voet;
    if (k < 2) return { held: { sy: 0.86, dy: 14 }, alles: { dy: 8 } };
    if (k < 8) {
      const p = (k - 1) / 6, dx = r * 560 * p * p, dy = -620 * p * p;
      return {
        held: { dx, dy, hoek: r * 540 * p, schaal: 1 - 0.45 * p, armen: 'omhoog' },
        alles: { dx: dx * 0.9, dy: dy * 0.9, hoek: r * 360 * p },
        achter: snelheid(HX, HY, HX + dx, HY + dy) + stofwolk(HX, voet, p),
      };
    }
    return { held: { weg: true }, alles: { weg: true }, voor: ster(240 + r * 200, 46, k % 2 ? 26 : 14, '#fff', 4, 0.25, 'stroke="#000" stroke-width="3"') + stofwolk(HX, voet, 0.8) };
  },

  // Wankelen, dan valt alles om (draaipunt onderaan), BONK en stof bij de klap.
  omvallen(c) {
    const k = stap(c), r = c.cast.richting, voet = c.cast.voet;
    if (k < 3) {
      const h = [-7, 9, -12][k] * r;
      return { held: { hoek: h, px: 0, py: voet }, alles: { hoek: h * 0.7 } };
    }
    const p = klem((k - 2) / 4), neer = k >= 6;
    return {
      held: { ...val(c, p * p, r), gezicht: neer ? UITGETELD : GESCHROKKEN },
      alles: { hoek: 90 * r * p * p },
      schok: k === 6 ? 10 : 0,
      voor: neer ? stofwolk(HX + r * 60, HY + 100, (k - 6) / 5) + (k <= 7 ? grapWoord(c, 'BONK', 240 + r * 110, 310, 200, 50, { hoek: 10 * r }) : '') : '',
      woord: { hoek: neer ? 8 * r : 0 },
    };
  },

  // Zoeker, witte flits, de held schrikt in een regen van fonkels en steekt dan zijn duim op.
  flits(c) {
    const k = stap(c);
    return {
      held: { gezicht: k >= 1 && k <= 6 ? GESCHROKKEN : undefined, armen: k >= 7 ? 'duim' : null, sy: k === 2 ? 0.92 : 1 },
      scherm: (k === 0 ? ZOEKER : '') + (k >= 3 ? fonkels(k) : ''),
      wit: [0, 1, 0.8, 0.5, 0.25][k] ?? 0,
    };
  },
};

// ── Beelden ──────────────────────────────────────────────────────────────────

function woordBeeld(c) {
  const w = c.cast.woorden[c.i];
  return ACHTERGRONDEN[c.sc.achtergrond.soort](c) + figurenLaag(c) + gluurKroket(c) +
    `<g transform="rotate(${f(w.kantel)} ${w.cx} ${w.cy})">${EFFECTEN[c.sc.effect](c, w)}</g>`;
}

function grapBeeld(c) {
  const g = GRAPPEN[c.sc.grap.soort](c) || {};
  let scene = ACHTERGRONDEN[c.sc.achtergrond.soort](c) + (g.achter || '') + figurenLaag(c, g.alles) + heldSvg(c, g.held) + (g.voor || '');
  if (g.camera) scene = camera(g.camera, scene);
  if (g.schok) scene = `<g transform="translate(${f(g.schok)} ${f(-g.schok * 0.5)})">${scene}</g>`;
  let b = vlak(c.k1) + scene + (g.scherm || '');
  const w = g.woord || {};
  if (c.cast.onderschrift && !w.weg) b += losWoord(c, c.cast.onderschrift, 240, ONDER_Y + (w.dy || 0), 430, 88, w);
  if (g.wit) b += `<rect ${VOL} fill="#fff" fill-opacity="${f(g.wit)}"/>`;
  return b;
}

// Vult een (mogelijk kapotte) scène aan met de standaard: sceneFilm moet altijd iets tekenen.
function schoon(scene) {
  const s = scene && typeof scene === 'object' ? scene : {};
  const obj = (x) => (x && typeof x === 'object' ? x : {});
  const kies = (lijst, v, std) => (typeof v === 'string' && Object.hasOwn(lijst, v) ? v : std);
  const hex = (v, std) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : std);
  const a = obj(s.achtergrond), k = obj(s.kroket), g = obj(s.grap), S = STANDAARD;
  const grap = kies(BOUWDOOS.grappen, g.soort, S.grap.soort);
  return {
    achtergrond: { soort: kies(BOUWDOOS.achtergronden, a.soort, S.achtergrond.soort), kleur1: hex(a.kleur1, S.achtergrond.kleur1), kleur2: hex(a.kleur2, S.achtergrond.kleur2) },
    letter: kies(BOUWDOOS.letters, s.letter, S.letter),
    tekstKleur: hex(s.tekstKleur, S.tekstKleur),
    randKleur: hex(s.randKleur, S.randKleur),
    effect: kies(BOUWDOOS.effecten, s.effect, S.effect),
    figuren: (Array.isArray(s.figuren) ? s.figuren : []).slice(0, 3).filter((x) => x && typeof x.teken === 'string')
      .map((x) => ({ teken: x.teken, plek: kies(BOUWDOOS.plekken, x.plek, 'linksboven'), beweging: kies(BOUWDOOS.bewegingen, x.beweging, 'wiebel') })),
    // laserogen zonder kroket kan niet: dan komt de kroket erbij (zoals de regisseur ook doet).
    kroket: { mee: grap === 'laserogen' || (typeof k.mee === 'boolean' ? k.mee : S.kroket.mee), gezicht: kies(BOUWDOOS.gezichten, k.gezicht, S.kroket.gezicht) },
    grap: { soort: grap, teken: typeof g.teken === 'string' ? g.teken : '🔥' },
    grapTekst: typeof s.grapTekst === 'string' && /^[A-Z0-9!?]{1,12}$/.test(s.grapTekst) ? s.grapTekst : '',
  };
}

// Alles wat de hele film hetzelfde blijft: de figuren (één keer gelezen), de held, waar de kroket
// gluurt, de kanteling per woord en wat het zaad verder kiest.
function bereid(scene, lijst, z) {
  const sc = schoon(scene);
  const rng = (label) => maakZaad(`${z}|${lijst.join(' ')}|${label}`);
  const r = rng('regie');
  const letter = sc.letter;
  const figuren = [];
  const bezet = new Set();
  sc.figuren.forEach((fg, j) => {
    const id = `f${j}`;
    const svg = figuurSvg(fg.teken, { x: -50, y: -50, maat: 100, id });
    if (!svg) return;
    const plek = bezet.has(fg.plek) ? VRIJ.find((p) => !bezet.has(p)) : fg.plek;
    if (!plek) return;
    bezet.add(plek);
    figuren.push({ id, plek, beweging: fg.beweging, def: `<g id="${id}">${svg}</g>` });
  });
  // De grote figuur achter de tekst eerst, de rest eroverheen.
  figuren.sort((a, b) => (b.plek === 'achter') - (a.plek === 'achter'));
  const held = sc.kroket.mee ? 'kroket' : figuren.length ? 'figuur' : 'zin';
  const staand = r() < 0.5;
  const S = staand ? 1.15 : 1.6;
  const zinZet = held === 'zin' ? pasZin(zetZin(lijst, letter, 430, 250, 150, 3), letter, 430) : null;
  const voet = held === 'kroket' ? (staand ? 126 : 44) * S : held === 'figuur' ? 115 : zinZet.regels.length * zinZet.maat * LETTERS[letter].kap * 0.7;
  const gluurPlek = sc.kroket.mee ? [['onder', 240], ['linksonder', 92], ['rechtsonder', 388]].find(([p]) => !bezet.has(p)) : null;
  const kantel = lijst.map(() => (r() - 0.5) * 8);
  const richting = r() < 0.5 ? -1 : 1;
  const bgHoek = r() * 360;
  const stempelWoord = sc.grapTekst || STEMPELWOORDEN[Math.floor(r() * STEMPELWOORDEN.length)];
  const regen = sc.grap.soort === 'regen'
    ? figuurSvg(sc.grap.teken, { x: -50, y: -50, maat: 100, id: 'rg' }) || figuurSvg('🔥', { x: -50, y: -50, maat: 100, id: 'rg' })
    : null;
  const laatste = lijst[lijst.length - 1];
  const onderschrift = held === 'zin' ? (sc.grap.soort === 'stempel' ? '' : sc.grapTekst) : (sc.grap.soort === 'stempel' ? laatste : sc.grapTekst || laatste);
  return {
    sc, rng, letter, figuren, held, staand, S, zinZet, voet, richting, bgHoek, stempelWoord, onderschrift,
    regen: !!regen,
    gluur: gluurPlek ? gluurPlek[1] : null,
    gezicht: GEZICHTEN[sc.kroket.gezicht],
    woorden: lijst.map((woord, i) => ({ woord, ...plaatsWoord(woord, letter), kantel: kantel[i] })),
    defs: figuren.map((fg) => fg.def).join('') + (regen ? `<g id="rg">${regen}</g>` : ''),
  };
}

function teken(s) {
  const { cast } = s, sc = cast.sc;
  const c = {
    ...s, sc, letter: cast.letter, rng: cast.rng, defs: [cast.defs],
    k1: sc.achtergrond.kleur1, k2: sc.achtergrond.kleur2, tk: sc.tekstKleur, rk: sc.randKleur,
  };
  const inhoud = s.fase === 'woord' ? woordBeeld(c) : grapBeeld(c);
  return svgDoc(inhoud, [...new Set(c.defs)].join(''));
}

// ── De tekening (Herziening 4) ──────────────────────────────────────────────
// Het taalmodel tekende zelf een plaatje bij de zin (lib/tekening.js controleerde het). Dat plaatje is de
// held en vult het beeld. Zijn bewegende delen (<g id="beweeg-<soort>-<n>">) bewegen in elk beeld rond
// hun eigen geschatte middelpunt. De tekst is een ondertitel in een band boven of onder: de woorden een
// voor een in het woordeffect van de scène, daarna de hele zin; dan speelt de grap van de scène op de
// tekening (de tekening is dan de held van GRAPPEN) en blijft de zin staan.

const BAND = { boven: 64, onder: 416 };   // het midden van een los woord in de band
const BAND_KAP = 72;                      // zo hoog is een hoofdletter in de band, hoogstens
const BAND_BREEDTE = 440;
const ZIN_HOOGTE = 140;                   // de hele zin: hoogstens drie regels in deze hoogte
const ZIN_RAND = 14;                      // zo ver blijft de zin van de rand van het beeld
const TEKENING_TEMPO = { rust: 150, zin: 1200, zinVak: 2000, zinBeeld: 150, slot: 800, slotBeeld: 200 };
const VAK_RAND = 0.12;                    // de rand om letters op een vak zonder vaste kleur (× de maat)

const tussen = (x, a, b) => Math.max(a, Math.min(b, x));

// Hoe een bewegend deel staat op tijdstip ms (beeld n): een transform om het deel heen, in de ruimte van
// zijn ouder. Uitslagen volgen de grootte van het deel op het scherm, binnen vaste grenzen in schermpixels;
// k zet een schermpixel om naar een eenheid van de ouder (een tekening op een viewBox van 100 is 4,8 keer
// vergroot, dus daar is een uitslag van 9 px maar 1,9 eenheden).
const opScherm = (d) => [d.scherm ? d.scherm.grootte : d.grootte, d.schaal > 0 ? 1 / d.schaal : 1];
const BEWEGEN = {
  schud(d, ms, n, rng) {
    const [g, k] = opScherm(d), r = rng(`schud|${d.id}|${n}`), a = tussen(g * 0.05, 3, 9) * k;
    return `translate(${f((r() - 0.5) * 2 * a)} ${f((r() - 0.5) * 2 * a)}) rotate(${f((r() - 0.5) * 8)} ${f(d.cx)} ${f(d.cy)})`;
  },
  stuiter(d, ms) {
    const [g, k] = opScherm(d), fase = (ms % 560) / 560, h = tussen(g * 0.3, 12, 45) * k;
    if (fase < 0.12 || fase > 0.9) return `translate(${f(d.cx)} ${f(d.cy + d.grootte / 2)}) scale(1.1 0.88) translate(${f(-d.cx)} ${f(-d.cy - d.grootte / 2)})`;
    return `translate(0 ${f(-Math.sin(fase * Math.PI) * h)})`;
  },
  draai: (d, ms) => `rotate(${f((ms * 0.3) % 360)} ${f(d.cx)} ${f(d.cy)})`,
  puls: (d, ms) => `translate(${f(d.cx)} ${f(d.cy)}) scale(${f3(1 + 0.13 * Math.sin(ms / 1000 * 2 * Math.PI * 1.6))}) translate(${f(-d.cx)} ${f(-d.cy)})`,
  zweef(d, ms) {
    const [g, k] = opScherm(d);
    return `translate(${f(Math.sin(ms / 700) * tussen(g * 0.05, 3, 10) * k)} ${f(Math.sin(ms / 330) * tussen(g * 0.12, 8, 20) * k)})`;
  },
  wiebel: (d, ms) => `rotate(${f(Math.sin(ms / 170) * (opScherm(d)[0] > 240 ? 7 : 12))} ${f(d.cx)} ${f(d.cy)})`,
};

// Een schone tekening klaar voor de film: de stukken en de bewegende delen (op id).
function leesTekening(svg) {
  const delen = Object.fromEntries(beweegDelen(svg).map((d) => [d.id, d]));
  return { svg, stukken: tekeningStukken(svg), delen };
}

// De tekening op tijdstip c.ms (beeld c.n) als geneste <svg> van 480×480: wat erbuiten valt, valt weg. Met
// een tekstvak staat de zin erin (vakTekst), zodat hij in de grap met de tekening meebeweegt; in de
// woordfase staan de bewegende delen dan stil (eerst de woorden, daarna de beweging).
function tekeningLaag(c) {
  const t = c.cast.tekening, stil = !!c.cast.vak && c.fase === 'woord';
  const [ms, n] = stil ? [0, 0] : [c.ms, c.n];
  const inhoud = zetStukken(t.stukken, (id) => (t.delen[id] ? BEWEGEN[t.delen[id].soort](t.delen[id], ms, n, c.rng) : ''));
  return `<svg id="tekening" ${VOL} viewBox="0 0 ${W} ${H}">${inhoud}${c.cast.vak ? vakTekst(c) : ''}</svg>`;
}

// ── Het tekstvak (Herziening 5) ──
// De zin in het tekstvak van de tekening: in de woordfase het huidige woord (het komt groot binnen), daarna
// de hele zin. Letters van de scène, de kleur die het meest afsteekt tegen een effen vak (anders wit met een
// zwarte rand), alles binnen het vak met een marge (bereidVak). Zonder clipPath, opacity of filter: dat
// maakt in resvg 2.6 een laag, en een laag die bij het inzoomen helemaal buiten 2× het doek valt, laat
// resvg een Rust-panic geven die het hele proces meeneemt (zie schoonTekening).
function vakTekst(c) {
  const V = c.cast.vak;
  const zet = (r, i, n, maat) => woordSvg(V.cx, V.cy + (i - (n - 1) / 2) * maat * LETTERS[c.letter].kap * 1.4, r,
    { font: c.letter, maat, kleur: V.kleur, rand: V.rand, randB: V.rand ? maat * VAK_RAND : 0 });
  let inhoud;
  if (c.fase === 'woord') {
    const w = V.woorden[c.i];
    const schaal = c.t < 1 ? 0.45 + 0.55 * terug(c.t) : c.tik ? 1 : 0.97;
    inhoud = `<g transform="translate(${f(V.cx)} ${f(V.cy)}) scale(${f3(schaal)}) translate(${f(-V.cx)} ${f(-V.cy)})">${zet(w.woord, 0, 1, w.maat)}</g>`;
  } else inhoud = V.zin.regels.map((r, i) => zet(r, i, V.zin.regels.length, V.zin.maat)).join('');
  return `<g id="vaktekst">${inhoud}</g>`;
}

// Hoe de zin in het vak past: per woord een maat (een hoofdletter hoogstens 80 % van de binnenhoogte) en de
// hele zin op 1 tot 3 regels, steeds met de echte letterbreedtes (emVan) en de rand erbij.
function bereidVak(vak, lijst, letter) {
  const L = LETTERS[letter], marge = Math.max(8, Math.min(vak.breedte, vak.hoogte) * 0.1);
  const b = vak.breedte - 2 * marge, h = vak.hoogte - 2 * marge;
  const effen = !!vak.kleur;
  const rand = effen ? null : '#000000', extra = effen ? 0 : VAK_RAND;
  const kleur = effen && contrast(vak.kleur, '#1a1a1a') >= contrast(vak.kleur, '#ffffff') ? '#1a1a1a' : '#ffffff';
  const past = (tekst, kapMax) => Math.min(MAX_MAAT, kapMax / (L.kap + extra), b / (emVan(tekst, letter) * L.breedte + extra));
  const zet = zetZin(lijst, letter, b, h, MAX_MAAT, 3);
  return {
    ...vak, cx: vak.x + vak.breedte / 2, cy: vak.y + vak.hoogte / 2, kleur, rand,
    woorden: lijst.map((woord) => ({ woord, maat: past(woord, h * 0.8) })),
    // n regels: (n - 1) regelafstanden van 1,4 hoofdletter plus één hoofdletter.
    zin: { regels: zet.regels, maat: Math.min(...zet.regels.map((r) => past(r, Math.min(h * 0.8, h / (1.4 * zet.regels.length - 0.4))))) },
  };
}

// Alleen de tekening op tijdstip ms (beeld n), als los SVG-document (voor de tests en de fuzz).
function bewogenTekening(svg, { ms = 0, n = 0, zaad: z = '' } = {}) {
  const schoon = schoonTekening(svg);
  if (!schoon) return null;
  return svgDoc(tekeningLaag({ ms, n, rng: (label) => maakZaad(`${z}|${label}`), cast: { tekening: leesTekening(schoon) } }));
}

// Boven of onder: de tekstplek van de scène, anders onder. index.js geeft dezelfde plek aan tekenVraag,
// zodat het model daar alleen achtergrond tekent (de regie loopt tegelijk, dus haar figuren tellen niet).
// 'vrij' (het concept van Herziening 5, dat niet om een band heen getekend is): zie bandKant.
const tekstplekVan = (scene) => (scene.tekstplek === 'boven' ? 'boven' : 'onder');

// Tekstplek 'vrij' zonder bruikbaar tekstvak: de band aan de kant die het grootste bewegende deel (meestal
// de hoofdrol, met het gezicht) het minst raakt; bij gelijkspel onder. blok: de hoogte van de hele zin.
function bandKant(scene, delen, blok) {
  if (scene.tekstplek !== 'vrij') return tekstplekVan(scene);
  const groot = Object.values(delen).sort((a, b) => b.scherm.grootte - a.scherm.grootte)[0];
  if (!groot) return 'onder';
  const y0 = groot.scherm.cy - groot.scherm.grootte / 2, y1 = groot.scherm.cy + groot.scherm.grootte / 2;
  const raak = (b0, b1) => Math.max(0, Math.min(y1, b1) - Math.max(y0, b0));
  const boven = raak(0, ZIN_RAND + blok), onder = raak(H - ZIN_RAND - blok, H);
  return boven < onder ? 'boven' : 'onder';
}

// Op een tekening met een tekstvak (Herziening 5) staat de zin ín de tekening. Een grap die de tekening
// wegblaast (wegvliegen), omgooit of kantelt (omvallen, ko), met een vuurbal en rook bedekt (explosie) of
// er iets overheen strooit of schiet (regen, laserogen), neemt de zin of de hoofdrol mee: het slotbeeld is
// dan leeg, scheef of onleesbaar. De camera (inzoomen) eindigt op een close-up van het gezicht, en de zin
// in het vak valt dan buiten beeld. Alleen de stempel (in een vrije plek) en de flits blijven; de andere
// worden een van die twee, gekozen door het zaad.
const VAK_VEILIG = ['stempel', 'flits'];

function bereidTekening(scene, svg, lijst, z) {
  const vak = tekstVak(svg);
  if (vak && !VAK_VEILIG.includes(scene.grap?.soort)) {
    const r = maakZaad(`${z}|${lijst.join(' ')}|veilig`);
    scene = { ...scene, grap: { ...scene.grap, soort: VAK_VEILIG[Math.floor(r() * VAK_VEILIG.length)] } };
  }
  const cast = bereid({ ...scene, figuren: [], kroket: { mee: false } }, lijst, z);
  const sc = cast.sc, letter = cast.letter;
  const tekening = leesTekening(svg);
  const zet = pasZin(zetZin(lijst, letter, BAND_BREEDTE, ZIN_HOOGTE, 96, 3), letter, BAND_BREEDTE);
  const stapY = zet.maat * LETTERS[letter].kap * 1.4;
  const blok = (zet.regels.length - 1) * stapY + LETTERS[letter].kap * zet.maat + randVoor(zet.maat) * (1 + SCHADUW);
  const plek = vak ? tekstplekVan(scene) : bandKant(scene, tekening.delen, blok);
  // Waar de grap op inzoomt: het bewegende deel dat het dichtst bij het midden ligt, als het groot genoeg
  // is (dan is het meestal de hoofdpersoon), anders het midden van het onderwerp. Alles in schermpixels:
  // de camera werkt op het hele beeld, niet in de ruimte van het deel.
  const midY = plek === 'boven' ? 280 : 200;
  const afstand = (d) => Math.hypot(d.scherm.cx - WX, d.scherm.cy - midY);
  const kandidaat = Object.values(tekening.delen).filter((d) => d.scherm.grootte >= 120 && afstand(d) < 140).sort((a, b) => afstand(a) - afstand(b))[0];
  const focus = kandidaat ? [kandidaat.scherm.cx, kandidaat.scherm.cy, kandidaat.scherm.grootte] : [WX, midY, 200];
  // De tekst staat op een tekening, niet op de achtergrond van de regie: wit met zwart als de kleuren van
  // de scène niet tegen elkaar opkunnen.
  const [tk, rk] = contrast(sc.tekstKleur, sc.randKleur) >= 4.5 ? [sc.tekstKleur, sc.randKleur] : ['#ffffff', '#000000'];
  const zinY = plek === 'boven' ? ZIN_RAND + blok / 2 : H - ZIN_RAND - blok / 2;
  // De hoek voor stempel en grapwoorden: weg van het grootste bewegende deel en weg van de tekst.
  const groot = Object.values(tekening.delen).sort((a, b) => b.scherm.grootte - a.scherm.grootte)[0];
  const deelVak = groot && { x0: groot.scherm.cx - groot.scherm.grootte / 2, x1: groot.scherm.cx + groot.scherm.grootte / 2,
    y0: groot.scherm.cy - groot.scherm.grootte / 2, y1: groot.scherm.cy + groot.scherm.grootte / 2 };
  const tekstVlak = vak ? { x0: vak.x, y0: vak.y, x1: vak.x + vak.breedte, y1: vak.y + vak.hoogte }
    : { x0: 0, x1: W, y0: zinY - blok / 2, y1: zinY + blok / 2 };
  return {
    ...cast, held: 'tekening', gluur: null, voet: H - HY, tekening, focus, plek, tk, rk, zet, zinY,
    vak: vak ? bereidVak(vak, lijst, letter) : null, stempelPlek: stempelPlek(deelVak, tekstVlak),
    // BOEM! en K.O. staan niet in de band van de ondertitel.
    grapWoordY: plek === 'boven' ? 330 : 82,
    woorden: lijst.map((woord, i) => {
      const maat = Math.min(MAX_MAAT, maatVoor(woord, letter, BAND_BREEDTE, BAND_KAP));
      return { woord, cx: WX, cy: BAND[plek], maat, randB: randVoor(maat), kantel: cast.woorden[i].kantel * 0.5 };
    }),
  };
}

// De hele zin in de band. a: wat de grap met het onderschrift doet ({ schaal, hoek, dy, weg }).
function zinBand(c, a = {}) {
  if (a.weg) return '';
  const C = c.cast;
  const tekst = zinBlok(c, C.zet);
  const { schaal = 1, hoek = 0, dy = 0 } = a;
  return `<g transform="translate(${WX} ${f(C.zinY + dy)}) rotate(${f(hoek)}) scale(${f3(schaal)})">${tekst}</g>`;
}

function tekeningBeeld(s) {
  const { cast } = s, sc = cast.sc;
  const c = { ...s, sc, letter: cast.letter, rng: cast.rng, defs: [cast.defs], k1: sc.achtergrond.kleur1, k2: sc.achtergrond.kleur2, tk: cast.tk, rk: cast.rk };
  let b;
  if (cast.vak && s.fase !== 'grap' && s.fase !== 'slot') {
    b = vlak(c.k1) + tekeningLaag(c); // de woorden en de zin staan in het tekstvak, in de tekening
  } else if (s.fase === 'woord') {
    const w = cast.woorden[c.i];
    b = vlak(c.k1) + tekeningLaag(c) + `<g transform="rotate(${f(w.kantel)} ${w.cx} ${w.cy})">${EFFECTEN[sc.effect](c, w)}</g>`;
  } else if (s.fase === 'zin') {
    b = vlak(c.k1) + tekeningLaag(c) + zinBand(c);
  } else {
    const g = GRAPPEN[sc.grap.soort](c) || {};
    // De tekening vult het beeld: wat achter de held hoort (knal, rook, stof) komt erover.
    let scene = heldSvg(c, g.held) + (g.achter || '') + (g.voor || '');
    if (g.camera) scene = camera(g.camera, scene);
    if (g.schok) scene = `<g transform="translate(${f(g.schok)} ${f(-g.schok * 0.5)})">${scene}</g>`;
    b = vlak(c.k1) + scene + (g.scherm || '') + (cast.vak ? '' : zinBand(c, g.woord));
    if (g.wit) b += `<rect ${VOL} fill="#fff" fill-opacity="${f(g.wit)}"/>`;
  }
  return svgDoc(b, [...new Set(c.defs)].join(''));
}

// De film van een tekening-scène: per woord twee overgangsbeelden en rustbeelden van ~150 ms (zodat de
// delen vloeiend bewegen), dan de hele zin, GRAP_BEELDEN beelden grap en het slot, samen < MAX_DUUR_MS.
function tekeningFilm(scene, svg, lijst, z) {
  const cast = bereidTekening(scene, svg, lijst, z);
  const T = TEKENING_TEMPO, zin = cast.vak ? T.zinVak : T.zin; // met een tekstvak bewegen de delen pas na de woorden: wat langer
  const ruw = lijst.map((w) => TEMPO.woord + 30 * lengte(w));
  const budget = MAX_DUUR_MS - zin - GRAP_BEELDEN * TEMPO.grap - T.slot;
  const schaal = Math.min(1, budget / ruw.reduce((a, b) => a + b, 0));
  const film = [];
  let ms = 0;
  const voeg = (s, d) => { film.push({ svg: tekeningBeeld({ ...s, ms, n: film.length, cast }), ms: d }); ms += d; };
  const reeks = (totaal, stap, maak) => {
    const n = Math.max(1, Math.round(totaal / stap));
    for (let j = 0; j < n; j++) voeg(maak(j), Math.round(totaal * (j + 1) / n) - Math.round(totaal * j / n));
  };
  lijst.forEach((w, i) => {
    for (let k = 1; k <= POP; k++) voeg({ fase: 'woord', i, t: k / (POP + 1), tik: 0 }, POP_MS);
    const rust = Math.max(160, Math.round(ruw[i] * schaal) - POP * POP_MS);
    reeks(rust, T.rust, (j) => ({ fase: 'woord', i, t: 1, tik: j % 2 }));
  });
  reeks(zin, T.zinBeeld, () => ({ fase: 'zin' }));
  for (let k = 0; k < GRAP_BEELDEN; k++) voeg({ fase: 'grap', k, t: k / (GRAP_BEELDEN - 1) }, TEMPO.grap);
  reeks(T.slot, T.slotBeeld, () => ({ fase: 'slot', k: GRAP_BEELDEN - 1, t: 1, slot: true }));
  return film;
}

// ── De film en de GIF ────────────────────────────────────────────────────────

// Een stijl gaat naar memeFilm, of naar formatFilm als het een format van lib/emojiformats.js is; een
// scène wordt woord voor woord getekend (twee overgangsbeelden en twee rustbeelden per woord), dan
// GRAP_BEELDEN beelden grap en een slotbeeld, samen < MAX_DUUR_MS.
function sceneFilm({ scene, woorden, zaad = '', toeval = '' } = {}) {
  const z = toeval ? `${zaad}|${toeval}` : String(zaad);
  if (scene && scene.soort === 'stijl' && Object.hasOwn(FORMATS, scene.stijl)) return formatFilm({ format: scene.stijl, woorden, zaad, toeval });
  if (scene && scene.soort === 'stijl') return memeFilm({ genre: scene.stijl, woorden, zaad: z, formaat: 'emoji' });
  const lijst = normaliseerWoorden(woorden);
  if (!lijst.length) throw new Error('sceneFilm: geen woorden');
  // Een tekening die (nog eens) door de controle komt, is de held; anders wordt het een gewone scène.
  const tekening = scene && scene.soort === 'tekening' ? schoonTekening(scene.tekening) : null;
  if (tekening) return tekeningFilm(scene, tekening, lijst, z);
  const cast = bereid(scene, lijst, z);
  const ruw = lijst.map((w) => TEMPO.woord + 30 * lengte(w));
  const budget = MAX_DUUR_MS - GRAP_BEELDEN * TEMPO.grap - TEMPO.slot;
  const schaal = Math.min(1, budget / ruw.reduce((a, b) => a + b, 0));
  const duur = ruw.map((d) => Math.max(POP * POP_MS + 160, Math.round(d * schaal)));
  const film = [];
  let ms = 0;
  const voeg = (s, d) => { film.push({ svg: teken({ ...s, ms, n: film.length, cast }), ms: d }); ms += d; };
  lijst.forEach((_, i) => {
    for (let k = 1; k <= POP; k++) voeg({ fase: 'woord', i, t: k / (POP + 1), tik: 0 }, POP_MS);
    const rust = duur[i] - POP * POP_MS, eerste = Math.round(rust / 2);
    voeg({ fase: 'woord', i, t: 1, tik: 0 }, eerste);
    voeg({ fase: 'woord', i, t: 1, tik: 1 }, rust - eerste);
  });
  for (let k = 0; k < GRAP_BEELDEN; k++) voeg({ fase: 'grap', k, t: k / (GRAP_BEELDEN - 1) }, TEMPO.grap);
  voeg({ fase: 'slot', k: GRAP_BEELDEN - 1, t: 1, slot: true }, TEMPO.slot);
  return film;
}

// De emoji-GIF (128 px, eindeloos). Een stijl rendert met de lettertypen van zijn genre of format, een
// scène met zijn eigen letter. Geeft wat maakMemeGif geeft: { buf, bytes, duurMs, breedte, hoogte, beelden, … }.
async function maakSceneGif(scene, woorden, { zaad = '', toeval = '', maxBytes = EMOJI_MAX_BYTES } = {}) {
  const film = sceneFilm({ scene, woorden, zaad, toeval });
  const stijl = scene && scene.soort === 'stijl' ? scene.stijl : null;
  // Alleen eigen sleutels: 'constructor' of '__proto__' als stijl wordt het standaardgenre (net als in memeFilm).
  const opties = stijl === null ? { font: schoon(scene).letter }
    : Object.hasOwn(FORMATS, stijl) ? { font: FORMATS[stijl].font } : Object.hasOwn(GENRES, stijl) ? { genre: stijl } : {};
  return maakMemeGif(film, { ...opties, breedte: EMOJI_PX, maxBytes });
}

module.exports = {
  sceneFilm, maakSceneGif, woordVak, woordInRust, bewogenTekening, BEWEGEN,
  ACHTERGRONDEN, EFFECTEN, GRAPPEN, BEWEGINGEN, PLEKKEN, STEMPELWOORDEN,
};
