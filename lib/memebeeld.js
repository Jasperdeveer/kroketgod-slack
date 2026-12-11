// ── De memetekenaar: geanimeerde meme-GIF's met de kroket ───────────────────────────
//
// Aanleiding (december 2026): de Meme van de Dag. Elke werkdag maakt de Kroket God een meme van
// het grappigste moment in het kanaal. Ontwerp: docs/superpowers/specs/2026-12-10-meme-van-de-dag-design.md.
// Deze tekenaar is ook bedoeld voor de emoji-GIF's die de Kroket God voor de leden maakt: één
// tekenaar, geen tweede.
//
// Werkwijze (de skill meme-stickers-emoji, vertaald naar Node):
// - elk genre heeft een eigen lettertype, eigen kleuren, een eigen tempo en een eigen grap;
// - de tekst verschijnt woord voor woord, groot genoeg voor een emoji van 128 px;
// - daarna een grap van GRAP_BEELDEN beelden en een slotbeeld van 300 tot 900 ms;
// - de film duurt korter dan MAX_DUUR_MS en loopt rond; alle beelden delen één palet;
// - de kroket met gezicht komt steeds terug. Nooit een foto of gelijkenis van een echt mens.
//
// Puur: memeFilm geeft een film, een lijst { svg, ms }, zonder I/O, klok of Math.random. Het
// toeval komt uit een zaad (dezelfde invoer geeft dezelfde film). maakMemeGif rendert en codeert
// (resvg + gifenc, zoals naarGif in casinobeeld.js) en leest daarvoor alleen de lettertypen uit
// fonts/. gifInfo leest een GIF terug, zodat de aanroeper afmeting, beelden en duur controleert.

'use strict';

const path = require('path');

const W = 480, H = 480;
const MAX_DUUR_MS = 9500;     // de hele film, ruim onder de tien seconden
const GRAP_BEELDEN = 10;
const POP_MS = 60;            // een beeld van het binnenkomen van een woord
const MAX_WOORDEN = 8;
const MAX_LETTERS = 14;       // per woord: langer past niet groot in beeld
const LIJN = '#2b0d03';

// ── Gereedschap ──────────────────────────────────────────────────────────────

const klem = (t) => Math.max(0, Math.min(1, t));
const uit = (t) => 1 - (1 - klem(t)) ** 3;
const terug = (t) => { t = klem(t); const a = 1.70158; return 1 + (a + 1) * (t - 1) ** 3 + a * (t - 1) ** 2; };
const lerp = (a, b, t) => a + (b - a) * t;
const f = (n) => Math.round(n * 10) / 10;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Vast toeval: dezelfde tekst geeft dezelfde reeks.
function zaad(tekst) {
  let s = 2166136261;
  for (const c of String(tekst)) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

const rond = (x, y, b, h, r) =>
  `M${f(x + r)},${f(y)}H${f(x + b - r)}A${f(r)},${f(r)} 0 0 1 ${f(x + b)},${f(y + r)}V${f(y + h - r)}A${f(r)},${f(r)} 0 0 1 ${f(x + b - r)},${f(y + h)}` +
  `H${f(x + r)}A${f(r)},${f(r)} 0 0 1 ${f(x)},${f(y + h - r)}V${f(y + r)}A${f(r)},${f(r)} 0 0 1 ${f(x + r)},${f(y)}Z`;

function ster(x, y, r, kleur, punten = 5, binnen = 0.45, extra = '') {
  const p = [];
  for (let i = 0; i < punten * 2; i++) {
    const a = Math.PI * i / punten - Math.PI / 2, rr = i % 2 ? r * binnen : r;
    p.push(`${f(x + Math.cos(a) * rr)},${f(y + Math.sin(a) * rr)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="${kleur}" ${extra}/>`;
}

const svgDoc = (inhoud, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs ? `<defs>${defs}</defs>` : ''}${inhoud}</svg>`;

// ── Lettertypen ──────────────────────────────────────────────────────────────
// Alles OFL (Google Fonts), met de licentie ernaast in fonts/. Gemeten met resvg op hoofdletters:
// breedte = gemiddelde letterbreedte (em, iets ruim), kap = hoogte van een hoofdletter (em),
// mid = waar het midden van een hoofdletter ligt boven de basislijn (em). Daarmee zet woordSvg
// een woord precies rond een middelpunt, zonder dominant-baseline.
const LETTERS = {
  shrikhand: { familie: 'Shrikhand', bestand: 'Shrikhand-Regular.ttf', breedte: 0.8, kap: 0.67, mid: 0.335 },
  anton: { familie: 'Anton', bestand: 'Anton-Regular.ttf', breedte: 0.5, kap: 0.86, mid: 0.43 },
  vt323: { familie: 'VT323', bestand: 'VT323-Regular.ttf', breedte: 0.41, kap: 0.56, mid: 0.28 },
  pixel: { familie: 'Press Start 2P', bestand: 'PressStart2P-Regular.ttf', breedte: 1.0, kap: 0.88, mid: 0.56 },
  serif: { familie: 'DM Serif Display', bestand: 'DMSerifDisplay-Italic.ttf', breedte: 0.64, kap: 0.66, mid: 0.33, attr: 'font-style="italic"' },
  silk: { familie: 'Silkscreen', bestand: 'Silkscreen-Regular.ttf', breedte: 0.76, kap: 0.63, mid: 0.31 },
  comic: { familie: 'Comic Relief', bestand: 'ComicRelief-Bold.ttf', breedte: 0.75, kap: 0.75, mid: 0.355, attr: 'font-weight="bold"' },
  dejavu: { familie: 'DejaVu Sans', bestand: 'DejaVuSans-Bold.ttf', breedte: 0.78, kap: 0.73, mid: 0.365, attr: 'font-weight="bold"' },
  // Dunne DejaVu voor de neonbuizen: een gelijkmatige lijn zonder schreef, het dichtst bij Tilt Neon.
  dejavuDun: { familie: 'DejaVu Sans', bestand: 'DejaVuSans.ttf', breedte: 0.7, kap: 0.73, mid: 0.365 },
};

const letters = (w) => [...String(w)].length;
const pastMaat = (woord, font, breedte, max) => Math.min(max, breedte / (Math.max(1, letters(woord)) * LETTERS[font].breedte));

function woordSvg(cx, cy, woord, { font, maat, kleur = '#fff', rand = null, randB = 0, anker = 'middle', extra = '' }) {
  const L = LETTERS[font];
  return `<text x="${f(cx)}" y="${f(cy + L.mid * maat)}" font-family="${L.familie}" font-size="${f(maat)}" ${L.attr || ''} fill="${kleur}" text-anchor="${anker}"` +
    (rand ? ` stroke="${rand}" stroke-width="${f(randB)}" stroke-linejoin="round" paint-order="stroke"` : '') + ` ${extra}>${esc(woord)}</text>`;
}

// Verdeelt de woorden zo gelijk mogelijk over n regels.
function verdeel(woorden, n) {
  const doel = woorden.join(' ').length / n;
  const regels = [];
  let huidig = [];
  for (const w of woorden) {
    if (huidig.length && [...huidig, w].join(' ').length > doel * 1.15 && regels.length < n - 1) { regels.push(huidig.join(' ')); huidig = [w]; }
    else huidig.push(w);
  }
  if (huidig.length) regels.push(huidig.join(' '));
  return regels;
}

// De hele zin in een vak: kiest het aantal regels (1 tot maxRegels) dat de grootste letters geeft.
function zetZin(woorden, font, breedte, hoogte, max, maxRegels = 3) {
  const L = LETTERS[font];
  let beste = null;
  for (let n = 1; n <= Math.min(maxRegels, woorden.length); n++) {
    const regels = verdeel(woorden, n);
    const langste = Math.max(...regels.map(letters));
    const maat = Math.min(max, breedte / (langste * L.breedte), hoogte / (regels.length * L.kap * 1.4));
    if (!beste || maat > beste.maat + 0.5) beste = { regels, maat };
  }
  return beste;
}

function zinSvg(cx, cy, zet, opties) {
  const stap = zet.maat * LETTERS[opties.font].kap * 1.4;
  return zet.regels.map((r, i) => woordSvg(cx, cy + (i - (zet.regels.length - 1) / 2) * stap, r, { ...opties, maat: zet.maat })).join('');
}

// Wat er groot in beeld mag: hoofdletters, cijfers en een paar leestekens. Accenten vallen weg
// (niet elk pixellettertype kent ze), emoji en opmaak ook. Een dubbele punt blijft alleen tussen
// twee cijfers staan, zodat een tijd als 16:00 één woord is. lib/meme.js (woordenUit) doet hetzelfde.
function normaliseerWoorden(invoer) {
  const tekst = Array.isArray(invoer) ? invoer.join(' ') : String(invoer ?? '');
  return tekst.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9!?.,'&:\s-]|(?<!\d):|:(?!\d)/g, ' ')
    .split(/\s+/).map(w => w.replace(/^[-.,']+|[-,']+$/g, '')).filter(w => /[A-Z0-9]/.test(w))
    .slice(0, MAX_WOORDEN).map(w => w.slice(0, MAX_LETTERS));
}

// ── De kroket ────────────────────────────────────────────────────────────────

const KROKET = { licht: '#f6c46c', basis: '#d98c35', donker: '#8f4a14', kruim: '#7a3f10' };
const KROKET_GRIJS = { licht: '#e0e0e0', basis: '#a9a9a9', donker: '#585858', kruim: '#3a3a3a' };
const KROKET_PLAT = { licht: '#e9a04c', basis: '#c97a2c', donker: '#c97a2c', kruim: '#6a3408' };

// Kulogen (de gekke kroket): links groter dan rechts, de pupillen elk een andere kant op.
const KULOGEN = [{ x: -20, y: -12, r: 21, px: -6, py: -7 }, { x: 22, y: -7, r: 16, px: 5, py: 5 }];

// Ogen en mond rond (0,0). ogen: blij, boos, bang, x, zon, dicht, traan, loens, kul, laser.
// mond: lach, grijns, o, boos, zuur, strak, tanden.
function gezicht({ ogen = 'blij', mond = 'lach', kijk = 0, traan = 0, plat = false, huid = KROKET.basis, grijzeTraan = false } = {}) {
  const oog = (sx) => {
    if (ogen === 'kul' || ogen === 'laser') {
      const o = KULOGEN[sx < 0 ? 0 : 1];
      const wit = `<circle cx="${o.x}" cy="${o.y}" r="${o.r}" fill="#fff" stroke="${LIJN}" stroke-width="3.5"/>`;
      if (ogen === 'kul') return wit + `<circle cx="${o.x + o.px}" cy="${o.y + o.py}" r="${f(o.r * 0.32)}" fill="#111"/>`;
      return wit + `<circle cx="${o.x}" cy="${o.y}" r="${f(o.r * 0.78)}" fill="#ff1a1a"/><circle cx="${o.x}" cy="${o.y}" r="${f(o.r * 0.48)}" fill="#ff9a9a"/><circle cx="${o.x}" cy="${o.y}" r="${f(o.r * 0.24)}" fill="#fff"/>`;
    }
    const x = sx * 20, y = -8;
    if (ogen === 'x') return `<path d="M${x - 7},${y - 7}l14,14M${x + 7},${y - 7}l-14,14" stroke="${LIJN}" stroke-width="5" stroke-linecap="round"/>`;
    if (ogen === 'dicht') return `<path d="M${x - 9},${y + 3}Q${x},${y - 9} ${x + 9},${y + 3}" fill="none" stroke="${LIJN}" stroke-width="4.5" stroke-linecap="round"/>`;
    if (plat) return `<circle cx="${f(x + kijk * 3)}" cy="${y}" r="5" fill="#111"/>`;
    const groot = ogen === 'bang' || ogen === 'traan';
    const rx = groot ? 11 : 9, ry = groot ? 13 : 11;
    const pr = ogen === 'bang' ? 3 : ogen === 'traan' ? 6.5 : 4.8;
    let s = `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" stroke="${LIJN}" stroke-width="3"/>` +
      `<circle cx="${f(x + kijk * 4)}" cy="${y + 1}" r="${pr}" fill="#1a0802"/><circle cx="${f(x + kijk * 4 - 2)}" cy="${y - 2}" r="1.8" fill="#fff"/>`;
    if (ogen === 'traan') s += `<circle cx="${f(x + kijk * 4 + 2.5)}" cy="${y + 3}" r="1.2" fill="#fff"/>`;
    if (ogen === 'loens') s += `<path d="M${x - rx - 1},${y - 1}A${rx + 1},${ry + 1} 0 0 1 ${x + rx + 1},${y - 1}Z" fill="${huid}" stroke="${LIJN}" stroke-width="3"/>`;
    if (ogen === 'boos') s += `<line x1="${sx * 34}" y1="-28" x2="${sx * 8}" y2="-18" stroke="${LIJN}" stroke-width="5.5" stroke-linecap="round"/>`;
    return s;
  };
  let s = '';
  if (ogen === 'zon') {
    s += `<path d="M-34,-16H34V-12Q30,4 14,2Q4,0 2,-10H-2Q-4,0 -14,2Q-30,4 -34,-12Z" fill="#0d0d0d"/><path d="M-26,-11l8,0M10,-11l8,0" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>`;
  } else s += oog(-1) + oog(1);
  if (ogen === 'traan' && traan > 0) {
    const ty = lerp(4, 40, klem(traan));
    s += `<path d="M24,${f(ty - 8)}Q31,${f(ty + 2)} 24,${f(ty + 6)}Q17,${f(ty + 2)} 24,${f(ty - 8)}Z" fill="${grijzeTraan ? '#f2f2f2' : '#9fd8ff'}" stroke="${grijzeTraan ? '#6a6a6a' : '#3a7ab8'}" stroke-width="1.5"/>`;
  }
  const m = {
    lach: `<path d="M-16,10Q0,32 16,10Z" fill="#3b1206" stroke="${LIJN}" stroke-width="3" stroke-linejoin="round"/><path d="M-7,19Q0,25 7,19" fill="#e8506a"/>`,
    grijns: `<path d="M-14,16Q4,24 18,10" fill="none" stroke="${LIJN}" stroke-width="4.5" stroke-linecap="round"/>`,
    o: `<ellipse cx="0" cy="17" rx="7" ry="9" fill="#3b1206" stroke="${LIJN}" stroke-width="3"/>`,
    boos: `<path d="M-14,22Q0,12 14,22" fill="none" stroke="${LIJN}" stroke-width="4.5" stroke-linecap="round"/>`,
    zuur: `<polyline points="-15,18 -8,14 -1,19 6,14 14,18" fill="none" stroke="${LIJN}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    strak: `<line x1="-12" y1="17" x2="12" y2="17" stroke="${LIJN}" stroke-width="4.5" stroke-linecap="round"/>`,
    tanden: `<path d="M-12,15Q0,19 12,15" fill="none" stroke="${LIJN}" stroke-width="4" stroke-linecap="round"/>` +
      `<rect x="-7" y="17" width="6.5" height="8" rx="1" fill="#fff" stroke="${LIJN}" stroke-width="2"/><rect x="0.5" y="17" width="6.5" height="8" rx="1" fill="#fff" stroke="${LIJN}" stroke-width="2"/>`,
  }[mond] || '';
  return s + m;
}

const hand = (x, y, kleur = '#fff') => `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${kleur}" stroke="${LIJN}" stroke-width="3"/>`;
const arm = (x1, y1, x2, y2) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${LIJN}" stroke-width="5" stroke-linecap="round"/>`;

// De kroket rond (x,y). liggend: 184×88; staand: 96×184 met beentjes. wiebel: een toevalsreeks
// voor de kindertekening (MS Paint). kroon: een gekrabbelde kroon erop.
function kroket(x, y, s = 1, o = {}) {
  const { staand = false, hoek = 0, ogen = 'blij', mond = 'lach', armen = null, kijk = 0, traan = 0, wiebel = null, kleuren = KROKET, kroon = false, grijzeTraan = false } = o;
  const b = staand ? 96 : 184, h = staand ? 184 : 88, r = Math.min(b, h) / 2;
  const k = wiebel ? KROKET_PLAT : kleuren;
  const kruimels = zaad(`kruimels${staand}`);
  let lijf = '';
  // Armen en benen achter het lijf.
  const sx = staand ? b / 2 - 6 : b * 0.3, sy = staand ? 8 : h * 0.32;
  if (armen === 'omhoog') lijf += arm(-sx, sy, -sx - 30, sy - 52) + arm(sx, sy, sx + 30, sy - 52);
  else if (armen === 'duim') lijf += arm(-sx, sy, -sx - 26, sy + 30) + arm(sx, sy, sx + 34, sy - 40);
  else if (armen === 'vuist') lijf += arm(-sx, sy, -sx + 6, sy + 34) + arm(sx, sy, sx + 44, sy - 6);
  else if (armen === 'zwaai') lijf += arm(-sx, sy, -sx - 30, sy + 26) + arm(sx, sy, sx + 30, sy - 44);
  if (staand) lijf += arm(-20, h / 2 - 6, -24, h / 2 + 26) + arm(20, h / 2 - 6, 24, h / 2 + 26) +
    `<ellipse cx="-28" cy="${h / 2 + 28}" rx="12" ry="6" fill="#222"/><ellipse cx="28" cy="${h / 2 + 28}" rx="12" ry="6" fill="#222"/>`;
  if (wiebel) {
    const n = 30, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI;
      const c = Math.cos(a), sn = Math.sin(a);
      // Een afgeronde rechthoek bij benadering: superellips.
      const px = Math.sign(c) * Math.abs(c) ** 0.45 * b / 2, py = Math.sign(sn) * Math.abs(sn) ** 0.45 * h / 2;
      pts.push(`${f(px + (wiebel() - 0.5) * 10)},${f(py + (wiebel() - 0.5) * 10)}`);
    }
    lijf += `<polygon points="${pts.join(' ')}" fill="${k.basis}" stroke="#111" stroke-width="5" stroke-linejoin="round"/>`;
    for (let i = 0; i < 5; i++) {
      const x0 = (wiebel() - 0.5) * b * 0.6, y0 = (wiebel() - 0.5) * h * 0.5;
      lijf += `<path d="M${f(x0)},${f(y0)}l${f(10 + wiebel() * 14)},${f(-6 + wiebel() * 12)}" stroke="${k.kruim}" stroke-width="3" stroke-linecap="round"/>`;
    }
  } else {
    lijf += `<path d="${rond(-b / 2, -h / 2, b, h, r)}" fill="${k.donker}"/>` +
      `<path d="${rond(-b / 2 + 3, -h / 2 + 1, b - 6, h - 9, r - 3)}" fill="${k.basis}"/>`;
    for (let i = 0; i < 26; i++) {
      const px = (kruimels() * 2 - 1) * (b / 2 - 10), py = (kruimels() * 2 - 1) * (h / 2 - 10);
      const rand = Math.abs(px) - (b / 2 - r), rand2 = Math.abs(py) - (h / 2 - r);
      if (rand > 0 && rand2 > 0 && rand * rand + rand2 * rand2 > (r - 9) ** 2) continue;
      lijf += `<circle cx="${f(px)}" cy="${f(py)}" r="${f(1.6 + kruimels() * 2)}" fill="${kruimels() < 0.5 ? k.licht : k.kruim}"/>`;
    }
    lijf += `<ellipse cx="${f(-b * 0.2)}" cy="${f(-h * 0.3)}" rx="${f(b * 0.17)}" ry="${f(Math.min(10, h * 0.07))}" fill="${k.licht}" fill-opacity="0.85"/>` +
      `<path d="${rond(-b / 2, -h / 2, b, h, r)}" fill="none" stroke="${LIJN}" stroke-width="5"/>`;
  }
  // Handen boven het lijf.
  if (armen === 'omhoog') lijf += hand(-sx - 30, sy - 52) + hand(sx + 30, sy - 52);
  else if (armen === 'duim') lijf += hand(-sx - 26, sy + 30) + hand(sx + 34, sy - 40) + `<rect x="${f(sx + 31)}" y="${f(sy - 58)}" width="7" height="14" rx="3" fill="#fff" stroke="${LIJN}" stroke-width="2.5"/>`;
  else if (armen === 'vuist') lijf += hand(-sx + 6, sy + 34) + hand(sx + 44, sy - 6);
  else if (armen === 'zwaai') lijf += hand(-sx - 30, sy + 26) + hand(sx + 30, sy - 44);
  const gy = staand ? -h * 0.2 : 0;
  lijf += `<g transform="translate(0 ${f(gy)})${staand ? ' scale(0.95)' : ''}">${gezicht({ ogen, mond, kijk, traan, plat: !!wiebel, huid: k.basis, grijzeTraan })}</g>`;
  if (kroon) {
    const ky = -h / 2 - 4;
    lijf += `<path d="M-34,${ky}L-30,${ky - 34}L-14,${ky - 14}L0,${ky - 40}L14,${ky - 14}L30,${ky - 34}L34,${ky}Z" fill="#ffd21f" stroke="#111" stroke-width="4" stroke-linejoin="round"/>`;
  }
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f(s * 1000) / 1000})">${lijf}</g>`;
}

// De tegenstander in het vechtspel: een bitterbal.
function bitterbal(x, y, s = 1, { ogen = 'boos', mond = 'boos', hoek = 0, flits = 0 } = {}) {
  const r = zaad('bitterbal');
  let k = `<circle r="46" fill="#5c2e0b"/><circle r="44" cy="-2" fill="#a8601f"/>`;
  for (let i = 0; i < 20; i++) k += `<circle cx="${f((r() * 2 - 1) * 30)}" cy="${f((r() * 2 - 1) * 30)}" r="${f(1.5 + r() * 2)}" fill="${r() < 0.5 ? '#d9954a' : '#5c2e0b'}"/>`;
  k += `<circle r="46" fill="none" stroke="${LIJN}" stroke-width="5"/>` + gezicht({ ogen, mond, huid: '#a8601f' });
  if (flits) k += `<circle r="48" fill="#ff2a2a" fill-opacity="${f(flits)}"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f(s * 100) / 100})">${k}</g>`;
}

// ── De genres ────────────────────────────────────────────────────────────────
// Elk genre tekent één beeld uit een stand s:
//   fase 'woord' (i = het woord, t = 0..1 binnenkomen, 1 = staat), 'grap' (k = 0..9, t = 0..1) of 'slot';
//   woorden, datum (tekst voor de camera), ms (verstreken), totaal en grapVanaf (ms), rng(label).

const REGENBOOG = ['#ff1e1e', '#ff8a00', '#ffe600', '#29d63a', '#1e7bff', '#a020f0'];

function wordartTekst(cx, cy, tekst, maat, { hoek = 0, schaal = 1 } = {}) {
  const diep = Math.max(4, maat * 0.1);
  let s = '';
  for (let d = 5; d >= 1; d--) s += woordSvg(cx + diep * d / 5, cy + diep * d / 5, tekst, { font: 'shrikhand', maat, kleur: d === 5 ? '#24073f' : '#5b1f8f' });
  s += woordSvg(cx, cy, tekst, { font: 'shrikhand', maat, kleur: 'url(#regenboog)', rand: '#1a0630', randB: Math.max(2.5, maat * 0.05) });
  return `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${f(hoek)}) skewX(-8) scale(${f(schaal * 1000) / 1000}) translate(${f(-cx)} ${f(-cy)})">${s}</g>`;
}

const wordart = {
  naam: 'WordArt uit de jaren 90: regenboogletters in 3D die ronddraaien',
  font: 'shrikhand',
  tempo: { woord: 520, grap: 70, slot: 700 },
  teken(s) {
    const defs = `<linearGradient id="regenboog" x1="0" y1="0" x2="0" y2="1">${REGENBOOG.map((c, i) => `<stop offset="${f(i / 5)}" stop-color="${c}"/>`).join('')}</linearGradient>` +
      '<linearGradient id="papier" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dff0ff"/><stop offset="1" stop-color="#fff4cc"/></linearGradient>';
    let bg = `<rect width="${W}" height="${H}" fill="url(#papier)"/><rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="#7a9cc6" stroke-width="3" stroke-dasharray="2 6"/>`;
    for (const [x, y, r] of [[52, 58, 22], [428, 70, 18], [70, 330, 14], [400, 300, 12], [240, 40, 10]]) bg += ster(x, y, r, '#ffd21f', 5, 0.45, `stroke="#c48a00" stroke-width="2"`);
    let midden = '';
    let kr = { ogen: 'zon', mond: 'grijns', armen: null, dy: 0 };
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'shrikhand', 410, 140);
      const schaal = s.t < 1 ? 0.35 + 0.65 * terug(s.t) : 1;
      midden = wordartTekst(240, 215, w, maat, { hoek: s.i % 2 ? 7 : -7, schaal });
    } else {
      const zet = zetZin(s.woorden, 'shrikhand', 420, 280, 110, 3);
      const hoek = s.fase === 'grap' ? 360 * uit(s.t) : -5;
      const schaal = s.fase === 'grap' ? 0.55 + 0.45 * uit(s.t) : 1;
      midden = `<g transform="rotate(${f(hoek)} 240 210)">` +
        zet.regels.map((r, i) => wordartTekst(240, 210 + (i - (zet.regels.length - 1) / 2) * zet.maat * 0.95, r, zet.maat, { schaal })).join('') + '</g>';
      if (s.fase === 'grap') {
        kr = { ogen: 'zon', mond: 'lach', armen: 'omhoog', dy: -70 * Math.sin(Math.PI * s.t) };
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * 2 * Math.PI + s.t * 3;
          midden += ster(240 + Math.cos(a) * 200 * uit(s.t), 215 + Math.sin(a) * 170 * uit(s.t), 14, REGENBOOG[i], 4, 0.3);
        }
      } else kr = { ogen: 'zon', mond: 'lach', armen: 'duim', dy: 0 };
    }
    return svgDoc(bg + midden + kroket(386, 410 + kr.dy, 0.6, { ogen: kr.ogen, mond: kr.mond, armen: kr.armen, hoek: -8 }), defs);
  },
};

// Een venster uit Windows 95 rond (x,y), linksboven.
function dialoog(x, y, b, h, { titel = 'Fout', actief = true, schaal = 1, inhoud = '' } = {}) {
  const cx = x + b / 2, cy = y + h / 2;
  return `<g transform="translate(${f(cx)} ${f(cy)}) scale(${f(schaal * 100) / 100}) translate(${f(-b / 2)} ${f(-h / 2)})">` +
    `<rect width="${b}" height="${h}" fill="#c0c0c0"/>` +
    `<path d="M1.5,${h}V1.5H${b}" stroke="#fff" stroke-width="3" fill="none"/><path d="M${b - 1.5},0V${h - 1.5}H0" stroke="#404040" stroke-width="3" fill="none"/>` +
    `<rect x="5" y="5" width="${b - 10}" height="26" fill="${actief ? 'url(#titel)' : '#808080'}"/>` +
    woordSvg(13, 18, titel, { font: 'dejavu', maat: 15, kleur: actief ? '#fff' : '#d4d0c8', anker: 'start' }) +
    `<rect x="${b - 30}" y="9" width="20" height="18" fill="#c0c0c0" stroke="#404040" stroke-width="1.5"/>` +
    woordSvg(b - 20, 18, 'x', { font: 'dejavu', maat: 14, kleur: '#000' }) +
    inhoud + '</g>';
}

const foutIcoon = (x, y, r = 20) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e01b1b" stroke="#7a0000" stroke-width="2"/>` +
  `<path d="M${x - r * 0.4},${y - r * 0.4}l${r * 0.8},${r * 0.8}M${x + r * 0.4},${y - r * 0.4}l${-r * 0.8},${r * 0.8}" stroke="#fff" stroke-width="${f(r * 0.28)}" stroke-linecap="round"/>`;

const foutmelding = {
  naam: 'een stapel Windows-foutmeldingen die eindigt in een blauw scherm',
  font: 'dejavu',
  tempo: { woord: 480, grap: 80, slot: 800 },
  teken(s) {
    const defs = '<linearGradient id="titel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000080"/><stop offset="1" stop-color="#1084d0"/></linearGradient>';
    const bureaublad = `<rect width="${W}" height="${H}" fill="#008080"/>` +
      `<rect x="0" y="${H - 32}" width="${W}" height="32" fill="#c0c0c0"/><path d="M0,${H - 31}H${W}" stroke="#fff" stroke-width="2"/>` +
      `<rect x="4" y="${H - 28}" width="70" height="24" fill="#c0c0c0" stroke="#404040" stroke-width="1.5"/>` + woordSvg(39, H - 16, 'Start', { font: 'dejavu', maat: 14, kleur: '#000' }) +
      woordSvg(W - 30, H - 16, '15:30', { font: 'dejavu', maat: 12, kleur: '#000' });
    const B = 384, HD = 226, X0 = 12, Y0 = 34, STAP = 9;
    const venster = (j, schaal = 1, actief = false) => {
      const w = s.woorden[j];
      const maat = pastMaat(w, 'dejavu', B - 36, 66);
      return dialoog(X0 + j * STAP, Y0 + j * STAP, B, HD, {
        titel: 'Kroket.exe', actief, schaal,
        inhoud: foutIcoon(36, 64) + woordSvg(68, 64, 'Er is een fout opgetreden:', { font: 'dejavu', maat: 15, kleur: '#000', anker: 'start' }) +
          woordSvg(B / 2, 128, w, { font: 'dejavu', maat, kleur: '#000' }) +
          `<rect x="${B / 2 - 46}" y="${HD - 46}" width="92" height="30" fill="#c0c0c0" stroke="#000" stroke-width="2"/>` +
          woordSvg(B / 2, HD - 31, 'OK', { font: 'dejavu', maat: 15, kleur: '#000' }),
      });
    };
    const blauw = (metZin) => {
      let b = `<rect width="${W}" height="${H}" fill="#0000aa"/><rect x="168" y="40" width="144" height="30" fill="#aaaaaa"/>` +
        woordSvg(240, 55, 'KROKET.SYS', { font: 'dejavu', maat: 20, kleur: '#0000aa' });
      if (metZin) b += zinSvg(240, 210, zetZin(s.woorden, 'dejavu', 430, 230, 62, 3), { font: 'dejavu', kleur: '#fff' });
      else b += woordSvg(240, 220, ':(', { font: 'dejavu', maat: 150, kleur: '#fff' });
      b += woordSvg(240, 372, 'Druk op een toets om verder', { font: 'dejavu', maat: 18, kleur: '#fff' }) +
        woordSvg(240, 398, 'te frituren _', { font: 'dejavu', maat: 18, kleur: '#fff' }) +
        kroket(410, 440, 0.36, { ogen: 'x', mond: 'zuur' });
      return b;
    };
    if (s.fase === 'woord') {
      let inhoud = bureaublad;
      for (let j = 0; j < s.i; j++) inhoud += venster(j);
      inhoud += venster(s.i, s.t < 1 ? 0.84 + 0.16 * uit(s.t) : 1, true);
      return svgDoc(inhoud, defs);
    }
    if (s.fase === 'grap' && s.k < 8) {
      let inhoud = bureaublad;
      for (let j = 0; j < s.woorden.length; j++) inhoud += venster(j, 1, j === s.woorden.length - 1);
      const spam = s.rng('spam');
      for (let j = 0; j < 2 + s.k * 2; j++) {
        const x = 10 + spam() * 260, y = 30 + spam() * 300;
        inhoud += dialoog(x, y, 200, 96, {
          titel: 'Kroket.exe', actief: j === 1 + s.k * 2,
          inhoud: foutIcoon(30, 58, 15) + woordSvg(54, 52, 'reageert niet', { font: 'dejavu', maat: 15, kleur: '#000', anker: 'start' }) +
            woordSvg(54, 74, 'Nog meer vet?', { font: 'dejavu', maat: 13, kleur: '#000', anker: 'start' }),
        });
      }
      // De kroket kijkt over de rand van de stapel.
      inhoud += kroket(372, 128 - 12 * Math.min(s.k, 4), 0.62, { ogen: 'bang', mond: 'o', hoek: 12 });
      return svgDoc(inhoud, defs);
    }
    if (s.fase === 'grap' && s.k === 8) return svgDoc(`<rect width="${W}" height="${H}" fill="#fff"/>`);
    return svgDoc(blauw(s.fase === 'slot'));
  },
};

// Nieuwszender: de kroket als nieuwslezer, het woord in de grote witte balk.
const breakingnews = {
  naam: 'een nieuwszender met BREAKING NEWS-balk en de kroket als nieuwslezer',
  font: 'anton',
  tempo: { woord: 500, grap: 70, slot: 600 },
  teken(s) {
    const defs = '<linearGradient id="studio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1d4a"/><stop offset="1" stop-color="#030817"/></linearGradient>';
    const schok = s.fase === 'grap' && s.k < 7 ? (s.k % 2 ? 6 : -6) : 0;
    let studio = `<rect width="${W}" height="${H}" fill="url(#studio)"/>`;
    // Globe en schermen achter de nieuwslezer.
    studio += `<g fill="none" stroke="#1f4a9a" stroke-width="3"><circle cx="240" cy="150" r="118"/><ellipse cx="240" cy="150" rx="60" ry="118"/><path d="M122,150H358M138,90H342M138,210H342"/></g>`;
    studio += `<rect x="18" y="70" width="80" height="150" fill="#10306e" stroke="#2c5cc0" stroke-width="2"/><rect x="382" y="70" width="80" height="150" fill="#10306e" stroke="#2c5cc0" stroke-width="2"/>`;
    const lezer = s.fase === 'grap'
      ? (s.k < 7 ? { ogen: 'bang', mond: 'o' } : { ogen: 'boos', mond: 'strak' })
      : s.fase === 'slot' ? { ogen: 'boos', mond: 'strak' } : { ogen: 'blij', mond: 'grijns' };
    studio += kroket(240, 176, 0.72, { staand: true, ...lezer });
    studio += `<path d="M234,206L246,206L250,236L240,246L230,236Z" fill="#c8102e" stroke="${LIJN}" stroke-width="2"/>`;
    // De desk.
    studio += `<path d="M40,232H440L470,300H10Z" fill="#16264d" stroke="#4a78d8" stroke-width="3"/><rect x="10" y="296" width="460" height="6" fill="#4a78d8"/>`;
    if (s.fase === 'grap' && s.k < 7) {
      const papier = s.rng('papier');
      for (let j = 0; j < 5; j++) {
        const x = 120 + papier() * 240, y = 250 - s.k * (20 + papier() * 20), a = (papier() - 0.5) * 200 * s.t;
        studio += `<rect x="${f(x)}" y="${f(y)}" width="34" height="44" fill="#fff" stroke="#999" stroke-width="1.5" transform="rotate(${f(a)} ${f(x + 17)} ${f(y + 22)})"/>`;
      }
    }
    // LIVE en het zenderlogo.
    const knipper = Math.floor(s.ms / 400) % 2 === 0;
    let hud = `<rect x="14" y="14" width="78" height="32" fill="#c8102e"/>${knipper ? '<circle cx="28" cy="30" r="6" fill="#fff"/>' : ''}` +
      woordSvg(60, 30, 'LIVE', { font: 'anton', maat: 24, kleur: '#fff' }) +
      `<rect x="${W - 92}" y="14" width="78" height="32" fill="#fff"/>` + woordSvg(W - 53, 30, 'KGN', { font: 'anton', maat: 24, kleur: '#0b1d4a' });
    // De balken onderin.
    hud += `<rect x="0" y="302" width="276" height="36" fill="#d60000"/>` + woordSvg(138, 320, 'BREAKING NEWS', { font: 'anton', maat: 28, kleur: '#fff' }) +
      `<rect x="276" y="302" width="${W - 276}" height="36" fill="#0b1d4a"/>` + woordSvg(378, 320, s.datum ? s.datum.slice(-5) : '15:30', { font: 'anton', maat: 24, kleur: '#fff' }) +
      `<rect x="0" y="338" width="${W}" height="100" fill="#fff"/>`;
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'anton', 444, 96);
      const dx = s.t < 1 ? (1 - uit(s.t)) * 420 : 0;
      hud += woordSvg(240 + dx, 388, w, { font: 'anton', maat, kleur: '#0a0a0a' });
    } else {
      hud += zinSvg(240, 388, zetZin(s.woorden, 'anton', 444, 92, 70, 2), { font: 'anton', kleur: '#0a0a0a' });
    }
    const zin = `+++ KROKET GOD: ${s.woorden.join(' ')} +++ BITTERBAL ONTKENT ALLES +++ FRITUUR BLIJFT OPEN `;
    const schuif = (s.ms * 0.09) % 900;
    hud += `<rect x="0" y="438" width="${W}" height="6" fill="#d60000"/><rect x="0" y="444" width="${W}" height="36" fill="#111"/>` +
      woordSvg(480 - schuif, 462, zin + zin, { font: 'anton', maat: 22, kleur: '#ffd21f', anker: 'start' });
    let veeg = '';
    if (s.fase === 'grap' && s.k < 6) {
      const x = lerp(-700, 700, s.k / 5);
      veeg = `<g transform="translate(${f(x)} 0) skewX(-20)"><rect x="0" y="120" width="520" height="110" fill="#d60000"/>` +
        woordSvg(260, 175, 'BREAKING', { font: 'anton', maat: 96, kleur: '#fff' }) + '</g>';
    }
    return svgDoc(`<g transform="translate(${schok} 0)">${studio}</g>${hud}${veeg}`, defs);
  },
};

// Beveiligingscamera: een gang, de kroket sluipt erdoor, datum en REC lopen mee.
function cameraTijd(datum, ms) {
  const sec = 7 + Math.floor(ms / 1000);
  return `${datum || '01-01-2026 15:30'}:${String(sec % 60).padStart(2, '0')}`;
}

const bewaking = {
  naam: 'beelden van een beveiligingscamera, met datum, REC en een sluipende kroket',
  font: 'vt323',
  tempo: { woord: 700, grap: 110, slot: 900 },
  teken(s) {
    const defs = '<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" fill-opacity="0.22"/></pattern>' +
      '<radialGradient id="vignet" cx="50%" cy="50%" r="70%"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></radialGradient>';
    // Waar de kroket is: hij loopt door de gang zolang de woorden lopen en blijft dan staan.
    const p = Math.min(s.ms, s.grapVanaf) / Math.max(1, s.grapVanaf);
    const kx = lerp(90, 380, p), ky = 360 + Math.sin(s.ms / 90) * 3;
    let gang = `<rect width="${W}" height="${H}" fill="#24332a"/>` +
      `<path d="M0,0H${W}L340,120H140Z" fill="#1b261f"/>` +
      `<path d="M0,${H}H${W}L340,280H140Z" fill="#2f4236"/>` +
      `<rect x="140" y="120" width="200" height="160" fill="#3c5445"/>` +
      `<path d="M0,0L140,120V280L0,${H}Z" fill="#2a3b30"/><path d="M${W},0L340,120V280L${W},${H}Z" fill="#2a3b30"/>` +
      `<rect x="214" y="170" width="52" height="110" fill="#22302a" stroke="#4e6b58" stroke-width="2"/>` +
      `<path d="M40,120L90,150V330L40,370Z" fill="#1d2a22" stroke="#4e6b58" stroke-width="2"/>` +
      `<rect x="200" y="20" width="80" height="10" fill="#9fc8a8"/><rect x="150" y="60" width="60" height="8" fill="#8ab894"/><rect x="270" y="60" width="60" height="8" fill="#8ab894"/>` +
      `<g stroke="#1a241d" stroke-width="2"><path d="M140,280L60,${H}M200,280L170,${H}M280,280L310,${H}M340,280L420,${H}"/></g>`;
    let ogen = 'loens', mond = 'grijns', kijk = 1, extra = '';
    let zoom = 1, pan = 0;
    if (s.fase !== 'woord') {
      pan = s.fase === 'grap' ? uit(s.t) : 1;
      zoom = 1 + 1.0 * pan;
      ogen = s.fase === 'grap' && s.k < 3 ? 'loens' : 'bang';
      mond = s.fase === 'grap' && s.k < 3 ? 'grijns' : 'o';
      kijk = 0;
      if (s.fase === 'grap' && s.k >= 4) extra = woordSvg(kx + 10, ky - 100, '!', { font: 'vt323', maat: 90, kleur: '#ff3b30', rand: '#000', randB: 5 });
    }
    gang += kroket(kx, ky, 0.55, { staand: true, ogen, mond, kijk }) + extra;
    const doelX = lerp(kx, 240, pan), doelY = lerp(ky - 40, 210, pan);
    const scene = `<g transform="translate(${f(doelX)} ${f(doelY)}) scale(${f(zoom * 100) / 100}) translate(${f(-kx)} ${f(-(ky - 40))})">${gang}</g>` +
      `<rect width="${W}" height="${H}" fill="#2f7a3a" fill-opacity="0.22"/><rect width="${W}" height="${H}" fill="url(#scan)"/><rect width="${W}" height="${H}" fill="url(#vignet)"/>`;
    // De camera-opmaak.
    const rec = Math.floor(s.ms / 500) % 2 === 0;
    let hud = `<g stroke="#e8f5e8" stroke-width="4" fill="none"><path d="M16,52V16H52M${W - 52},16H${W - 16}V52M16,${H - 52}V${H - 16}H52M${W - 52},${H - 16}H${W - 16}V${H - 52}"/></g>` +
      woordSvg(30, 36, 'CAM 03 KANTINE', { font: 'vt323', maat: 30, kleur: '#e8f5e8', anker: 'start' }) +
      (rec ? `<circle cx="${W - 92}" cy="36" r="9" fill="#ff2a2a"/>` : '') + woordSvg(W - 30, 36, 'REC', { font: 'vt323', maat: 30, kleur: '#e8f5e8', anker: 'end' }) +
      woordSvg(30, H - 32, cameraTijd(s.datum, s.ms), { font: 'vt323', maat: 30, kleur: '#e8f5e8', anker: 'start' });
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'vt323', 420, 150);
      const zichtbaar = s.t < 1 ? Math.max(1, Math.ceil(letters(w) * s.t)) : letters(w); // typt zich in
      hud += `<rect x="16" y="${f(205 - maat * 0.42)}" width="${W - 32}" height="${f(maat * 0.84)}" fill="#000" fill-opacity="0.55"/>` +
        woordSvg(240, 205, [...w].slice(0, zichtbaar).join(''), { font: 'vt323', maat, kleur: '#f4fff4', rand: '#000', randB: 5 });
    } else {
      const zet = zetZin(s.woorden, 'vt323', 430, 130, 72, 3);
      hud += `<rect x="16" y="${f(400 - zet.regels.length * zet.maat * 0.4 - 8)}" width="${W - 32}" height="${f(zet.regels.length * zet.maat * 0.8 + 16)}" fill="#000" fill-opacity="0.6"/>` +
        zinSvg(240, 392, zet, { font: 'vt323', kleur: '#f4fff4', rand: '#000', randB: 4 });
      if (s.fase === 'grap' && s.k % 2) hud += woordSvg(240, 84, 'KROKET GESIGNALEERD', { font: 'vt323', maat: 44, kleur: '#ff3b30', rand: '#000', randB: 5 });
    }
    return svgDoc(scene + hud, defs);
  },
};

// 8-bit vechtspel: elk woord is een klap voor de bitterbal, de grap is een vetbal en K.O.
const vechtspel = {
  naam: 'een 8-bit vechtspel met levensbalken, een vetbal en K.O.',
  font: 'pixel',
  tempo: { woord: 450, grap: 75, slot: 700 },
  teken(s) {
    const n = s.woorden.length;
    let bg = '<g shape-rendering="crispEdges">' +
      [['#1d1b4f', 0, 120], ['#3b2a7a', 120, 80], ['#7a3b8f', 200, 60], ['#d1603f', 260, 100]].map(([c, y, h]) => `<rect x="0" y="${y}" width="${W}" height="${h}" fill="${c}"/>`).join('') +
      '<path d="M0,360V300H40V270H80V240H120V280H160V250H200V290H240V230H280V260H320V220H360V270H400V250H440V290H480V360Z" fill="#2b1d4a"/>';
    for (let x = 0; x < W; x += 40) for (let y = 360; y < H; y += 40) bg += `<rect x="${x}" y="${y}" width="40" height="40" fill="${(x + y) % 80 ? '#3b7a2a' : '#2f6322'}"/>`;
    bg += `<rect x="0" y="360" width="${W}" height="6" fill="#8fd14f"/></g>`;
    // Levensbalken.
    let hpB = s.fase === 'woord' ? 1 - 0.75 * (s.i + (s.t < 1 ? s.t : 1)) / n : (s.fase === 'grap' && s.k < 6 ? 0.25 : 0);
    hpB = klem(hpB);
    const balk = (x, hp, naam, rechts) => `<rect x="${x}" y="18" width="190" height="20" fill="#5a0000" stroke="#fff" stroke-width="3"/>` +
      `<rect x="${rechts ? f(x + 190 * (1 - hp)) : x}" y="18" width="${f(190 * hp)}" height="20" fill="#ffe600"/>` +
      woordSvg(rechts ? x + 190 : x, 54, naam, { font: 'pixel', maat: 12, kleur: '#fff', anker: rechts ? 'end' : 'start' });
    let hud = balk(16, 1, 'KROKET', false) + balk(W - 206, hpB, 'BITTERBAL', true) + woordSvg(240, 30, '99', { font: 'pixel', maat: 22, kleur: '#fff', rand: '#000', randB: 4 });
    let held = { ogen: 'boos', mond: 'boos', armen: 'vuist', dy: 0 };
    let tegen = { ogen: 'boos', mond: 'boos', hoek: 0, flits: 0, x: 360, y: 314 };
    let fx = '';
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'pixel', 440, 72);
      const schaal = s.t < 1 ? 2.2 - 1.2 * uit(s.t) : 1;
      if (s.t < 1) { fx += ster(318, 290, 26, '#fff', 8, 0.35); tegen.flits = 0.6; }
      fx += `<g transform="translate(240 170) scale(${f(schaal * 100) / 100}) translate(-240 -170)">` +
        woordSvg(246, 176, w, { font: 'pixel', maat, kleur: '#000' }) + woordSvg(240, 170, w, { font: 'pixel', maat, kleur: '#ffe600', rand: '#c00000', randB: Math.max(4, maat * 0.12) }) + '</g>';
    } else if (s.fase === 'grap') {
      const k = s.k;
      if (k < 2) held = { ogen: 'boos', mond: 'boos', armen: null, dy: 12 };
      else held = { ogen: 'boos', mond: 'lach', armen: 'vuist', dy: 0 };
      if (k >= 2 && k <= 6) {
        const x = lerp(190, 330, (k - 2) / 4);
        fx += `<circle cx="${f(x - 30)}" cy="300" r="12" fill="#ff8a00" fill-opacity="0.5"/><circle cx="${f(x)}" cy="300" r="24" fill="#ff7a1a"/><circle cx="${f(x)}" cy="300" r="13" fill="#ffe600"/>` +
          woordSvg(x, 262, 'VETBAL', { font: 'pixel', maat: 12, kleur: '#fff', rand: '#000', randB: 3 });
      }
      if (k === 6) fx += `<rect width="${W}" height="${H}" fill="#fff" fill-opacity="0.7"/>`;
      if (k >= 6) tegen = { ogen: 'x', mond: 'zuur', hoek: 30 + (k - 6) * 15, flits: k === 6 ? 0.8 : 0, x: 360 + (k - 6) * 12, y: 318 };
      if (k >= 7) {
        const schaal = k === 7 ? 1.6 : 1;
        fx += `<g transform="translate(240 170) scale(${schaal}) translate(-240 -170)">` +
          woordSvg(246, 176, 'K.O.', { font: 'pixel', maat: 92, kleur: '#000' }) + woordSvg(240, 170, 'K.O.', { font: 'pixel', maat: 92, kleur: '#ff2a2a', rand: '#ffe600', randB: 8 }) + '</g>';
      }
    } else {
      held = { ogen: 'dicht', mond: 'lach', armen: 'omhoog', dy: 0 };
      tegen = { ogen: 'x', mond: 'zuur', hoek: 90, flits: 0, x: 380, y: 330 };
      fx += zinSvg(240, 186, zetZin(s.woorden, 'pixel', 440, 150, 40, 3), { font: 'pixel', kleur: '#ffe600', rand: '#c00000', randB: 5 }) +
        woordSvg(240, 84, 'K.O.', { font: 'pixel', maat: 30, kleur: '#ff2a2a', rand: '#000', randB: 4 });
    }
    const spelers = kroket(130, 296 + held.dy, 0.58, { staand: true, ogen: held.ogen, mond: held.mond, armen: held.armen }) +
      bitterbal(tegen.x, tegen.y, 1, tegen);
    return svgDoc(bg + spelers + hud + fx);
  },
};

// Zwart-wit soapdrama: venster met jaloezieën, de kroket in close-up met een traan.
const soap = {
  naam: 'een zwart-wit soapdrama met een dramatische zoom en een traan',
  font: 'serif',
  tempo: { woord: 750, grap: 120, slot: 900 },
  teken(s) {
    const p = Math.min(s.ms, s.grapVanaf) / Math.max(1, s.grapVanaf);
    let zoom = 1 + 0.12 * p, hoek = 0, kijk = -0.6, flits = 0, dun = '';
    if (s.fase === 'grap') {
      zoom = s.k < 3 ? 1.15 : s.k < 6 ? 1.38 : 1.62;
      hoek = s.k >= 6 ? 6 : 0;
      kijk = s.k >= 3 ? 0 : -0.6;
      flits = s.k === 7 ? 0.85 : 0;
      dun = s.k < 3 ? 'dun' : s.k < 6 ? 'dun dun' : 'dun dun DUUUN';
    } else if (s.fase === 'slot') { zoom = 1.12; kijk = 0; }
    let kamer = `<rect width="${W}" height="${H}" fill="#1d1d1d"/>` +
      `<rect x="44" y="70" width="170" height="230" fill="#8f8f8f"/><path d="M129,70V300M44,185H214" stroke="#2a2a2a" stroke-width="8"/>`;
    for (let i = 0; i < 7; i++) kamer += `<path d="M${-40 + i * 60},${H}L${120 + i * 60},70L${150 + i * 60},70L${-10 + i * 60},${H}Z" fill="#fff" fill-opacity="0.06"/>`;
    kamer += `<path d="M0,40C30,140 10,260 36,440H0Z" fill="#0e0e0e"/><path d="M${W},40C${W - 26},160 ${W - 8},300 ${W - 30},440H${W}Z" fill="#0e0e0e"/>`;
    kamer += kroket(318, 236, 1.5, { kleuren: KROKET_GRIJS, grijzeTraan: true, ogen: 'traan', mond: s.fase === 'woord' ? 'zuur' : 'o', kijk, traan: ((s.ms % 1800) / 1800), hoek: hoek - 4 });
    let beeld = `<g transform="translate(318 226) scale(${f(zoom * 1000) / 1000}) translate(-318 -226)">${kamer}</g>`;
    if (flits) beeld += `<rect width="${W}" height="${H}" fill="#fff" fill-opacity="${flits}"/>`;
    beeld += `<rect width="${W}" height="44" fill="#000"/><rect y="${H - 44}" width="${W}" height="44" fill="#000"/>`;
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'serif', 430, 92);
      const dicht = s.t < 1 ? s.t : 1;
      beeld += `<g opacity="${f(dicht)}">` + woordSvg(243, 388, w, { font: 'serif', maat, kleur: '#000' }) + woordSvg(240, 385, w, { font: 'serif', maat, kleur: '#f4f4f4' }) + '</g>';
    } else {
      const zet = zetZin(s.woorden, 'serif', 440, 150, 62, 3);
      beeld += `<rect x="0" y="292" width="${W}" height="144" fill="#000" fill-opacity="0.5"/>` + zinSvg(243, 368, zet, { font: 'serif', kleur: '#000' }) + zinSvg(240, 365, zet, { font: 'serif', kleur: '#f4f4f4' });
    }
    if (dun) beeld += woordSvg(240, H - 20, dun, { font: 'serif', maat: 24, kleur: '#bdbdbd' });
    if (s.fase === 'slot') beeld += woordSvg(W - 18, 24, 'Wordt vervolgd...', { font: 'serif', maat: 20, kleur: '#bdbdbd', anker: 'end' });
    return svgDoc(beeld);
  },
};

// GAME OVER: zwart scherm, de kroket knock-out, aftellen naar CONTINUE.
const gameover = {
  naam: 'een GAME OVER-scherm met aftellen en een kroket die knock-out ligt',
  font: 'silk',
  tempo: { woord: 550, grap: 100, slot: 800 },
  teken(s) {
    const defs = '<pattern id="crt" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="1" fill="#fff" fill-opacity="0.06"/></pattern>';
    const n = s.woorden.length;
    const score = s.fase === 'woord' ? Math.round(4200 * (s.i + 1) / n) : 4200;
    let b = `<rect width="${W}" height="${H}" fill="#050505"/>` +
      woordSvg(20, 30, `SCORE ${String(score).padStart(6, '0')}`, { font: 'silk', maat: 20, kleur: '#fff', anker: 'start' }) +
      woordSvg(W - 20, 30, 'HI 999999', { font: 'silk', maat: 20, kleur: '#fff', anker: 'end' });
    // De kroket ligt onderin, met sterretjes eromheen.
    b += kroket(240, 410, 0.62, { ogen: 'x', mond: 'zuur', hoek: 4 });
    for (let i = 0; i < 3; i++) {
      const a = s.ms / 260 + i * 2.1;
      b += ster(240 + Math.cos(a) * 70, 350 + Math.sin(a) * 14, 10, '#ffe600', 5, 0.45);
    }
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const maat = pastMaat(w, 'silk', 440, 118);
      const dy = s.t < 1 ? -(1 - uit(s.t)) * 220 : 0;
      if (s.t < 1) b += woordSvg(234, 200 + dy, w, { font: 'silk', maat, kleur: '#00e5ff', extra: 'fill-opacity="0.8"' }) + woordSvg(246, 200 + dy, w, { font: 'silk', maat, kleur: '#ff00aa', extra: 'fill-opacity="0.8"' });
      b += woordSvg(246, 206 + dy, w, { font: 'silk', maat, kleur: '#5a0000' }) + woordSvg(240, 200 + dy, w, { font: 'silk', maat, kleur: '#ff3030' });
    } else if (s.fase === 'grap') {
      b += woordSvg(240, 110, 'CONTINUE?', { font: 'silk', maat: 44, kleur: '#fff' }) +
        woordSvg(240, 230, String(9 - s.k), { font: 'silk', maat: 150, kleur: '#ffe600' });
      if (s.k % 2 === 0) b += woordSvg(240, 318, 'INSERT KROKET', { font: 'silk', maat: 26, kleur: '#fff' });
    } else {
      b += zinSvg(240, 190, zetZin(s.woorden, 'silk', 440, 230, 76, 3), { font: 'silk', kleur: '#ff3030' }) +
        woordSvg(240, 318, 'INSERT KROKET', { font: 'silk', maat: 26, kleur: '#fff' });
    }
    return svgDoc(b + `<rect width="${W}" height="${H}" fill="url(#crt)"/>`, defs);
  },
};

// MS Paint: een kindertekening, wiebelige lijnen, de emmer die alles vult.
const PAINT_KLEUREN = ['#000000', '#808080', '#800000', '#808000', '#008000', '#008080', '#000080', '#800080', '#808040', '#004040', '#0080ff', '#004080', '#8000ff', '#804000',
  '#ffffff', '#c0c0c0', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ffff80', '#00ff80', '#80ffff', '#8080ff', '#ff0080', '#ff8040'];
const PAINT_WOORDKLEUREN = ['#ff0000', '#0000ff', '#008000', '#8000ff', '#ff0080', '#804000'];

function wiebelLijn(punten, rng, kleur, dikte = 5) {
  return `<polyline points="${punten.map(([x, y]) => `${f(x + (rng() - 0.5) * 6)},${f(y + (rng() - 0.5) * 6)}`).join(' ')}" fill="none" stroke="${kleur}" stroke-width="${dikte}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const mspaint = {
  naam: 'een MS Paint-kindertekening met wiebelige lijnen en de verfemmer',
  font: 'comic',
  tempo: { woord: 560, grap: 80, slot: 700 },
  teken(s) {
    const CX = 48, CY = 30, CB = 428, CH = 404;
    const WX = 245, WY = 150; // midden van het woord
    const ww = s.fase === 'woord' ? s.woorden[s.i] : '';
    const wmaat = s.fase === 'woord' ? pastMaat(ww, 'comic', 330, 112) : 0;
    const wb = letters(ww) * LETTERS.comic.breedte * wmaat + 24, wh = LETTERS.comic.kap * wmaat + 28;
    const defs = `<clipPath id="doek"><rect x="${CX}" y="${CY}" width="${CB}" height="${CH}"/></clipPath>` +
      (s.fase === 'woord' && s.t < 1 ? `<clipPath id="schrijf"><rect x="0" y="0" width="${f(WX - wb / 2 - 10 + (wb + 20) * s.t)}" height="${H}"/></clipPath>` : '');
    let raam = `<rect width="${W}" height="${H}" fill="#c0c0c0"/><rect width="${W}" height="26" fill="#000080"/>` +
      woordSvg(10, 13, 'naamloos - Paint', { font: 'dejavu', maat: 13, kleur: '#fff', anker: 'start' });
    for (let i = 0; i < 16; i++) {
      const x = 4 + (i % 2) * 20, y = 34 + Math.floor(i / 2) * 22;
      raam += `<rect x="${x}" y="${y}" width="18" height="18" fill="#c0c0c0" stroke="#808080" stroke-width="1.5"/><rect x="${x + 5}" y="${y + 5}" width="8" height="8" fill="${PAINT_KLEUREN[i % 14]}"/>`;
    }
    PAINT_KLEUREN.forEach((k, i) => { raam += `<rect x="${52 + (i % 14) * 18}" y="${440 + Math.floor(i / 14) * 18}" width="16" height="16" fill="${k}" stroke="#404040" stroke-width="1"/>`; });
    // Het doek, met de emmer die het vult.
    let doek = `<rect x="${CX}" y="${CY}" width="${CB}" height="${CH}" fill="#fff"/>`;
    const vul = s.fase === 'grap' ? uit(s.t) : s.fase === 'slot' ? 1 : 0;
    if (vul > 0) doek += `<circle cx="96" cy="400" r="${f(720 * vul)}" fill="#ff4fd8"/>`;
    const rng = s.rng('tekening');
    // Zon en gras.
    let tek = `<circle cx="448" cy="60" r="18" fill="#ffff00" stroke="#000" stroke-width="4"/>`;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 2 * Math.PI;
      tek += wiebelLijn([[448 + Math.cos(a) * 25, 60 + Math.sin(a) * 25], [448 + Math.cos(a) * 37, 60 + Math.sin(a) * 37]], rng, '#000', 4);
    }
    const gras = [];
    for (let x = CX + 4; x <= CX + CB - 4; x += 14) gras.push([x, 418 - (gras.length % 2) * 14]);
    tek += wiebelLijn(gras, rng, '#00a000', 5);
    tek += kroket(250, 336, 0.78, {
      staand: true, wiebel: s.rng('kroket'), ogen: 'blij', mond: 'lach', armen: 'zwaai',
      kroon: (s.fase === 'grap' && s.k >= 5) || s.fase === 'slot',
    });
    let woord = '';
    if (s.fase === 'woord') {
      const kleur = PAINT_WOORDKLEUREN[s.i % PAINT_WOORDKLEUREN.length];
      const hoek = (s.rng(`woord${s.i}`)() - 0.5) * 12;
      woord = `<g transform="rotate(${f(hoek)} ${WX} ${WY})"><rect x="${f(WX - wb / 2)}" y="${f(WY - wh / 2)}" width="${f(wb)}" height="${f(wh)}" fill="none" stroke="#000" stroke-width="2" stroke-dasharray="6 4"/>` +
        woordSvg(WX, WY, ww, { font: 'comic', maat: wmaat, kleur }) + '</g>';
      if (s.t < 1) woord = `<g clip-path="url(#schrijf)">${woord}</g>`;
    } else {
      woord = zinSvg(WX, 150, zetZin(s.woorden, 'comic', 330, 200, 76, 3), { font: 'comic', kleur: s.fase === 'slot' || vul > 0.4 ? '#fff' : '#000', rand: '#000', randB: 4 });
    }
    let cursor = '';
    if (s.fase === 'grap') cursor = `<g transform="translate(96 400)"><path d="M-14,-6L4,-24L22,-6L4,12Z" fill="#c0c0c0" stroke="#000" stroke-width="3"/><path d="M18,-8q10,8 4,20" fill="none" stroke="#ff4fd8" stroke-width="5"/></g>`;
    return svgDoc(raam + `<g clip-path="url(#doek)">${doek}${tek}${woord}${cursor}</g>`, defs);
  },
};

// ── De vier genres van de Emojigieterij ──────────────────────────────────────
// Naar vier emoji die de eigenaar met de hand maakte: ffcasino (neon), watnouweer (koortsdroom),
// shhhbenito (presentatie) en dameenjijnie (zonnestraal). alleenEmoji: de Meme van de Dag kiest ze
// niet (MEME_GENRES). De Fluent-figuren (🎰 👀 ✋ 🥖 👨‍💼) zijn eigen tekeningen in die stijl.

const gr = (x, y, s, hoek, inhoud) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)}) scale(${f(s * 1000) / 1000})">${inhoud}</g>`;

// 🎰 Een gokkast rond (x,y), zo'n 200×180. rollen: drie tekens; hendel 0 (omhoog) tot 1 (omlaag).
// Heeft GOKKAST_DEFS nodig.
const GOKKAST_DEFS = '<linearGradient id="kast" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1edf9"/><stop offset="1" stop-color="#a9a2c2"/></linearGradient>';
function gokkast(x, y, s = 1, { hoek = 0, rollen = ['7', '7', '7'], hendel = 0 } = {}) {
  const hy = lerp(-64, -6, hendel);
  const g = `<path d="M80,24H100V${f(hy)}" fill="none" stroke="#8d86a3" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="100" cy="${f(hy - 10)}" r="14" fill="#ff3d7f" stroke="#b3164d" stroke-width="3"/><circle cx="95" cy="${f(hy - 15)}" r="4.5" fill="#fff" fill-opacity="0.8"/>` +
    `<path d="${rond(-86, -88, 172, 178, 28)}" fill="url(#kast)" stroke="#6f6789" stroke-width="5"/>` +
    `<path d="${rond(-68, -48, 136, 70, 12)}" fill="#3b3350"/>` +
    rollen.map((r, i) => `<rect x="${-62 + i * 43}" y="-42" width="38" height="58" rx="7" fill="#fff"/>` +
      woordSvg(-43 + i * 43, -13, r, { font: 'dejavu', maat: 40, kleur: '#ff2f6d', rand: '#a3123f', randB: 2 })).join('') +
    `<path d="${rond(-58, 38, 116, 34, 14)}" fill="#5a3480"/><path d="${rond(-48, 46, 96, 12, 6)}" fill="#24103a"/>`;
  return gr(x, y, s, hoek, g);
}

// 👀 Twee ogen rond (x,y), zo'n 116×80, de pupillen opzij.
function kijkers(x, y, s = 1, hoek = 0) {
  const oog = (ox) => `<ellipse cx="${ox}" cy="0" rx="27" ry="38" fill="#f6f6f8" stroke="#8e8e9c" stroke-width="4"/>` +
    `<ellipse cx="${ox - 9}" cy="5" rx="15" ry="21" fill="#1c1c22"/><circle cx="${ox - 14}" cy="-4" r="5" fill="#fff"/>`;
  return gr(x, y, s, hoek, oog(-29) + oog(29));
}

// ✋ Een opgestoken hand rond (x,y), Fluent-geel, zo'n 96×130.
function handje(x, y, s = 1, hoek = 0) {
  const huid = 'fill="#ffc83d" stroke="#d99b00" stroke-width="4"';
  const vingers = [[-33, -40, 52], [-15, -56, 68], [3, -58, 70], [21, -48, 60]]
    .map(([vx, vy, l]) => `<path d="${rond(vx, vy, 17, l, 8.5)}" ${huid}/>`).join('');
  return gr(x, y, s, hoek, vingers +
    `<path d="${rond(-38, 22, 22, 50, 11)}" ${huid} transform="rotate(-38 -27 47)"/>` +
    `<path d="${rond(-36, -6, 74, 68, 26)}" ${huid}/>`);
}

// 🥖 Een stokbrood rond (x,y), zo'n 200×46.
function stokbrood(x, y, s = 1, hoek = 0) {
  let g = `<path d="${rond(-100, -23, 200, 46, 23)}" fill="#dc9640" stroke="#9c5a16" stroke-width="4"/><path d="${rond(-90, -18, 180, 16, 8)}" fill="#f0b968"/>`;
  for (const sx of [-60, -22, 16, 54]) g += `<path d="M${sx - 10},10L${sx + 14},-12" stroke="#fbe0a8" stroke-width="7" stroke-linecap="round"/>`;
  return gr(x, y, s, hoek, g);
}

// 👨‍💼 Een kantoorman rond (x,y) (het midden van zijn hoofd), Fluent-geel in een grijs pak.
function kantoorman(x, y, s = 1) {
  return gr(x, y, s, 0,
    `<path d="M-80,160Q-80,74 -34,64H34Q80,74 80,160Z" fill="#646d80"/><path d="M-24,64L0,110L24,64Z" fill="#fff"/>` +
    `<path d="M-7,68H7L11,112L0,124L-11,112Z" fill="#2b303d"/><path d="M-34,64L-4,120L-20,86L-12,78Z M34,64L4,120L20,86L12,78Z" fill="#525a6b"/>` +
    `<rect x="-15" y="36" width="30" height="30" fill="#e8ad1c"/><circle cx="-46" cy="6" r="10" fill="#f2b52b"/><circle cx="46" cy="6" r="10" fill="#f2b52b"/>` +
    `<ellipse cx="0" cy="0" rx="46" ry="52" fill="#ffc83d"/>` +
    `<path d="M-48,-2Q-54,-64 0,-62Q54,-64 48,-2Q42,-30 22,-36Q-6,-24 -42,-32Z" fill="#e39b00"/>` +
    `<ellipse cx="-16" cy="4" rx="5" ry="7" fill="#3b2a1a"/><ellipse cx="16" cy="4" rx="5" ry="7" fill="#3b2a1a"/>` +
    `<path d="M-14,24Q0,35 14,24" fill="none" stroke="#7a4a12" stroke-width="4" stroke-linecap="round"/>`);
}

// Neonreclame: roze gloed, een roze buis en een witte kern (de witte letter, aan de randen weer roze
// overgetrokken). aan: 0 = uit (donkere buis), 0.5 = flikkert, 1 = vol aan. Heeft #gloed nodig.
const NEON = '#ff2fb3';
function neonWoord(cx, cy, woord, maat, aan = 1) {
  const buis = Math.max(3, maat * 0.08), o = { font: 'dejavuDun', maat };
  if (!aan) return woordSvg(cx, cy, woord, { ...o, kleur: '#8a2f78', rand: '#8a2f78', randB: buis });
  return `<g filter="url(#gloed)" opacity="${f(0.4 + 0.6 * aan)}">${woordSvg(cx, cy, woord, { ...o, kleur: 'none', rand: NEON, randB: buis * 2.4 })}</g>` +
    woordSvg(cx, cy, woord, { ...o, kleur: NEON, rand: NEON, randB: buis }) +
    woordSvg(cx, cy, woord, { ...o, kleur: aan < 1 ? '#ffb3e6' : '#fff' }) +
    woordSvg(cx, cy, woord, { ...o, kleur: 'none', rand: '#ff6fd0', randB: buis * 0.45 });
}

// De lampjes rond een casinobord, om en om aan. tik wisselt welke helft brandt; null = alles aan.
function lampjes(tik) {
  const plekken = [];
  for (let x = 20; x <= W - 20; x += 40) plekken.push([x, 18], [W - x, H - 18]);
  for (let y = 58; y <= H - 58; y += 40) plekken.push([18, y], [W - 18, H - y]);
  return plekken.map(([x, y], i) => (tik === null || (i + tik) % 2
    ? `<circle cx="${x}" cy="${y}" r="9" fill="#ffd93b"/><circle cx="${x - 2}" cy="${y - 2}" r="3.5" fill="#fff6c2"/>`
    : `<circle cx="${x}" cy="${y}" r="7.5" fill="#4d3f12"/>`)).join('');
}

const neon = {
  naam: 'een roze neonreclame van een casino met knipperende lampjes en een schuddende gokkast',
  font: 'dejavuDun',
  alleenEmoji: true,
  tempo: { woord: 400, grap: 110, slot: 460 },
  teken(s) {
    const defs = '<filter id="gloed" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="10"/></filter>' + GOKKAST_DEFS;
    const tik = s.fase === 'woord' ? s.i + Math.round(s.t * 3) : s.fase === 'grap' ? s.k : null;
    let b = `<rect width="${W}" height="${H}" fill="#0c0522"/>` + lampjes(tik);
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      b += neonWoord(240, 240, w, pastMaat(w, 'dejavuDun', 400, 190), s.t < 0.5 ? 0 : s.t < 1 ? 0.5 : 1); // flikkert aan
    } else {
      // De gokkast wiebelt en schudt; de hendel gaat omlaag, de rollen vallen een voor een op 7.
      const k = s.fase === 'grap' ? s.k : GRAP_BEELDEN;
      const hoek = [-10, 9, -8, 9, -6, 6, -4, 3, -2, 0][k] ?? 0;
      const schud = [[-10, -6], [9, 5], [-8, 6], [10, -5], [-7, -4], [6, 5], [-4, 3], [3, -2], [-2, 1], [0, 0]][k] ?? [0, 0];
      const rollen = [0, 1, 2].map(r => (k >= 4 + r ? '7' : ['$', '★', '7', 'K'][(k + r * 2) % 4]));
      b += gokkast(240 + schud[0], 250 + schud[1], 1.7, { hoek, rollen, hendel: k < 2 ? 1 : 0 });
    }
    return svgDoc(b, defs);
  },
};

// Koortsdroom: een draaiende tunnel van gekleurde vierkanten, elk een slag verder gedraaid.
const TUNNEL_KLEUREN = ['#ff6a00', '#ffe600', '#14e0d0', '#ff1fa6', '#7b2bff', '#1fa2ff'];
function tunnel(hoek) {
  let t = '';
  for (let j = 0; j < 12; j++) {
    const z = 720 * 0.8 ** j;
    t += `<rect x="${f(-z / 2)}" y="${f(-z / 2)}" width="${f(z)}" height="${f(z)}" fill="${TUNNEL_KLEUREN[j % 6]}" transform="rotate(${f(hoek * (1 + j * 0.12) + j * 15)})"/>`;
  }
  return `<g transform="translate(240 240)" shape-rendering="crispEdges">${t}</g>`;
}

// Witte druipletters (DejaVu Sans Bold) met een zwarte rand en onder elke letter een druppel. Elke
// letter staat midden in een eigen vak (x per letter), zodat we weten waar hij staat. De vakken volgen
// de gemeten voortgang van DejaVu Sans Bold in drie maten: smal (I, J, leestekens) 0,42 em, M en W
// 1,05 em, de rest 0,76 em. De druppel hangt onder de poot links (H, A, M ...) of in het midden.
const SMAL = new Set([..."IJ!.,':-"]), BREED = new Set([...'MW']), MIDDENPOOT = new Set([...'TIYVJ17!?']);
const vak = (c) => (SMAL.has(c) ? 0.42 : BREED.has(c) ? 1.05 : 0.76);

function druipWoord(cx, cy, woord, rng) {
  const L = LETTERS.dejavu, tekens = [...woord];
  const em = tekens.reduce((a, c) => a + vak(c), 0);
  const maat = Math.min(190, 430 / em), basis = cy + L.mid * maat, rand = maat * 0.13;
  let x = cx - em * maat / 2, druppels = '';
  const midden = tekens.map((c) => {
    const m = x + vak(c) * maat / 2;
    x += vak(c) * maat;
    if (/[A-Z0-9!?]/.test(c)) {
      const dx = MIDDENPOOT.has(c) ? m : m - 0.3 * vak(c) * maat;
      const d = maat * (0.045 + rng() * 0.025), lang = maat * (0.1 + rng() * 0.32);
      druppels += `<path d="M${f(dx - d)},${f(basis - maat * 0.1)}V${f(basis + lang)}A${f(d)},${f(d)} 0 0 0 ${f(dx + d)},${f(basis + lang)}V${f(basis - maat * 0.1)}Z"/>`;
    }
    return f(m);
  });
  const tekst = (extra) => `<text x="${midden.join(' ')}" y="${f(basis)}" font-family="${L.familie}" font-size="${f(maat)}" ${L.attr} text-anchor="middle" ${extra}>${esc(woord)}</text>`;
  // Eerst alle randen (druppels en letters), dan al het wit: zo snijdt geen rand in een buurletter.
  return `<g fill="#000" stroke="#000" stroke-width="${f(rand)}" stroke-linejoin="round">${druppels}${tekst('')}</g>` +
    tekst('fill="#fff"') + `<g fill="#fff">${druppels}</g>`;
}

const koortsdroom = {
  naam: 'een koortsdroom: witte druipletters op een draaiende tunnel van kleuren, met rondtollende ogen, handen, een stokbrood en de kroket',
  font: 'dejavu',
  alleenEmoji: true,
  tempo: { woord: 300, grap: 80, slot: 300 },
  teken(s) {
    let b = tunnel(s.ms * 0.05);
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const scheef = s.t < 1 ? -12 : 0; // het tussenbeeld helt over, zoals in het origineel
      b += `<g transform="translate(240 228) skewX(${scheef}) translate(-240 -228)">` +
        druipWoord(240, 228, w, s.rng(`druip${s.i}`)) + '</g>';
    } else {
      // Alles draait rond in de tunnel: ogen, twee handen en het stokbrood om de tollende kroket.
      const t = s.fase === 'grap' ? s.k / GRAP_BEELDEN : 1;
      const figuren = [kijkers, handje, stokbrood, handje];
      figuren.forEach((teken, j) => {
        const a = (t * 220 + j * 90) * Math.PI / 180;
        b += teken(240 + Math.cos(a) * 155, 240 + Math.sin(a) * 155, 1.3, t * 330 * (j % 2 ? -1 : 1) + j * 50);
      });
      b += kroket(240, 240, 0.9, { ogen: 'loens', mond: 'strak', hoek: -t * 300 });
    }
    return svgDoc(b);
  },
};

// Saaie presentatie: de dia "Kwartaaloverzicht Q4", dichtgeplakt met tape met het eerste woord erop.
function dia() {
  const staven = [70, 112, 88, 152, 126].map((h, j) => `<rect x="${44 + j * 40}" y="${330 - h}" width="30" height="${h}" fill="${['#4a76b8', '#d98b4a', '#a5a5a5', '#ffc000', '#5b9bd5'][j]}"/>`).join('');
  return `<rect width="${W}" height="${H}" fill="#fff"/><rect width="${W}" height="66" fill="#1f4e79"/>` +
    woordSvg(22, 34, 'Kwartaaloverzicht Q4', { font: 'dejavu', maat: 30, kleur: '#fff', anker: 'start' }) +
    staven + `<path d="M34,331H250" stroke="#555" stroke-width="4"/>` + kantoorman(360, 216, 1) +
    woordSvg(W - 20, H - 22, 'dia 47 van 112', { font: 'dejavuDun', maat: 18, kleur: '#8a8a8a', anker: 'end' });
}

// Een strook grijze tape rond (x,y) met gescheurde uiteinden en een woord erop.
function tape(x, y, b, hoek, woord, schaal = 1) {
  const h = 66, tand = 7;
  let rechts = '', links = '';
  for (let j = 1; j <= 6; j++) rechts += `L${f(b / 2 + (j % 2 ? tand : 0))},${f(-h / 2 + j * h / 6)}`;
  for (let j = 1; j <= 6; j++) links += `L${f(-b / 2 - (j % 2 ? tand : 0))},${f(h / 2 - j * h / 6)}`;
  return gr(x, y, schaal, hoek, `<path d="M${f(-b / 2)},${-h / 2}H${f(b / 2)}${rechts}H${f(-b / 2)}${links}Z" fill="#a4a4a8" stroke="#77777c" stroke-width="2"/>` +
    `<path d="M${f(-b / 2)},-18H${f(b / 2)}M${f(-b / 2)},0H${f(b / 2)}M${f(-b / 2)},18H${f(b / 2)}" stroke="#b8b8bc" stroke-width="4"/>` +
    woordSvg(0, 0, woord, { font: 'dejavu', maat: pastMaat(woord, 'dejavu', b * 0.74, 44), kleur: '#fff', rand: '#111', randB: 7 }));
}

const presentatie = {
  naam: 'een saaie presentatie: de dia Kwartaaloverzicht Q4 met staafgrafiek en een kantoorman, dichtgeplakt met grijze tape',
  font: 'dejavu',
  alleenEmoji: true,
  tempo: { woord: 380, grap: 150, slot: 900 },
  teken(s) {
    if (s.fase === 'woord') {
      const w = s.woorden[s.i];
      const dicht = s.t < 1 ? s.t : 1; // een saaie overgang: het woord vervaagt in
      return svgDoc(`<rect width="${W}" height="${H}" fill="#fff"/><g opacity="${f(dicht)}">` +
        woordSvg(240, 240, w, { font: 'dejavu', maat: pastMaat(w, 'dejavu', 440, 150), kleur: '#1e2633' }) + '</g>');
    }
    // Eerst de dia, dan per beeld een strook tape erbij: de eerste over de mond van de kantoorman.
    const n = s.fase === 'grap' ? s.k : GRAP_BEELDEN;
    const rng = s.rng('tape');
    let b = dia();
    for (let j = 0; j < n; j++) {
      const [x, y] = j === 0 ? [360, 236] : [120 + rng() * 240, 120 + rng() * 290];
      const hoek = j === 0 ? -8 : (rng() - 0.5) * 50;
      b += tape(x, y, 300 + (j === 0 ? 0 : rng() * 120), hoek, s.woorden[0], s.fase === 'grap' && j === n - 1 ? 1.15 : 1);
    }
    return svgDoc(b);
  },
};

// Gekke kroket: kulogen, tandjes en pootjes op een rood-gele zonnestraal. Hij zoomt in op zijn ogen
// en krijgt dan laserogen. Het woord staat wit met een dikke zwarte rand onderin.
function zonnestralen(cx, cy, n = 20) {
  let s = `<rect width="${W}" height="${H}" fill="#ffd400"/>`;
  for (let i = 0; i < n; i += 2) {
    const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI;
    s += `<path d="M${cx},${cy}L${f(cx + Math.cos(a) * 800)},${f(cy + Math.sin(a) * 800)}L${f(cx + Math.cos(b) * 800)},${f(cy + Math.sin(b) * 800)}Z" fill="#ff2a00"/>`;
  }
  return s;
}

function laserstraal(x, y, hoek, dik) {
  const a = hoek * Math.PI / 180, x2 = f(x + Math.cos(a) * 700), y2 = f(y + Math.sin(a) * 700);
  const lijn = (kleur, b, extra = '') => `<line x1="${f(x)}" y1="${f(y)}" x2="${x2}" y2="${y2}" stroke="${kleur}" stroke-width="${f(b)}" stroke-linecap="round" ${extra}/>`;
  return lijn('#ff5a5a', dik * 3, 'stroke-opacity="0.45"') + lijn('#8a0000', dik * 1.3) + lijn('#ff1a1a', dik) + lijn('#fff', dik * 0.5);
}

const zonnestraal = {
  naam: 'een gekke kroket met kulogen en pootjes op een rood-gele zonnestraal, die inzoomt op zijn ogen en laserogen krijgt',
  font: 'anton',
  alleenEmoji: true,
  tempo: { woord: 330, grap: 80, slot: 400 },
  teken(s) {
    const KX = 240, KY = 238, KS = 1.75, n = s.woorden.length;
    // Waar de ogen zitten: het gezicht van de staande kroket staat 0,2 × zijn hoogte (184) hoger, op 95 %.
    const oog = KULOGEN.map(o => ({ x: KX + KS * 0.95 * o.x, y: KY + KS * (-184 * 0.2 + 0.95 * o.y) }));
    const mx = (oog[0].x + oog[1].x) / 2, my = (oog[0].y + oog[1].y) / 2;
    let zoom = 1, ogen = 'kul', laser = false;
    if (s.fase === 'woord') zoom = 1 + 0.45 * (n > 1 ? s.i / (n - 1) : 0) + (s.t < 1 ? 0.05 : 0);
    else if (s.fase === 'grap' && s.k < 3) { zoom = [1.8, 2.1, 2.3][s.k]; ogen = s.k ? 'laser' : 'kul'; }
    else { zoom = 1.2; ogen = 'laser'; laser = true; }
    // Inzoomen rond het midden tussen de ogen; dat punt schuift daarbij naar (240,200).
    const p = (zoom - 1) / 2, tx = lerp(mx, 240, p), ty = lerp(my, 200, p);
    const zet = (o) => [tx + zoom * (o.x - mx), ty + zoom * (o.y - my)];
    let b = zonnestralen(240, 190);
    const figuur = kroket(KX, KY, KS, { staand: true, ogen, mond: 'tanden', armen: s.fase === 'woord' && s.t < 1 ? 'omhoog' : 'zwaai' }) +
      `<ellipse cx="${KX + 104}" cy="${KY - 150}" rx="11" ry="16" fill="#5ee6f0" stroke="#111" stroke-width="3.5"/>`;
    b += `<g transform="translate(${f(tx)} ${f(ty)}) scale(${f(zoom * 100) / 100}) translate(${f(-mx)} ${f(-my)})">${figuur}</g>`;
    if (laser) {
      const k = s.fase === 'grap' ? s.k : 0, dik = k % 2 ? 14 : 19;
      b += laserstraal(...zet(oog[0]), 142 + (k % 3) * 4, dik) + laserstraal(...zet(oog[1]), 28 - (k % 3) * 4, dik);
    }
    const w = s.fase === 'woord' ? s.woorden[s.i] : s.woorden[n - 1];
    const maat = pastMaat(w, 'anton', 430, 165);
    b += woordSvg(240, 398, w, { font: 'anton', maat, kleur: '#fff', rand: '#000', randB: maat * 0.16 });
    return svgDoc(b);
  },
};

const GENRES = { wordart, foutmelding, breakingnews, bewaking, vechtspel, soap, gameover, mspaint, neon, koortsdroom, presentatie, zonnestraal };
// De Meme van de Dag kiest alleen uit deze; de emoji-genres (alleenEmoji) zijn voor de Emojigieterij.
const MEME_GENRES = Object.freeze(Object.keys(GENRES).filter(k => !GENRES[k].alleenEmoji));

// ── De film ──────────────────────────────────────────────────────────────────

// Maakt de film van een meme. formaat 'kanaal' (480 px) of 'emoji' (128 px, minder overgangsbeelden).
// datum: wat de camera laat zien, bv. '10-12-2026 15:30' (de aanroeper kent de klok, deze module niet).
// definitie: een genre van buiten ({ naam, font, tempo, teken }), zoals de formats van lib/emojiformats.js;
// dan tekent die in plaats van GENRES[genre] en telt genre alleen nog als naam in het zaad.
function memeFilm({ genre, woorden, zaad: z = '', datum = '', formaat = 'kanaal', definitie = null } = {}) {
  const eigen = definitie && typeof definitie.teken === 'function' && definitie.tempo ? definitie : null;
  const sleutel = eigen ? String(genre ?? '') : Object.hasOwn(GENRES, genre) ? genre : 'wordart';
  const G = eigen || GENRES[sleutel];
  const lijst = normaliseerWoorden(woorden);
  if (!lijst.length) throw new Error('memeFilm: geen woorden');
  const pop = formaat === 'emoji' ? 2 : 3;
  // Per woord: het tempo van het genre plus wat tijd per letter, samen binnen het budget.
  const ruw = lijst.map(w => G.tempo.woord + 30 * letters(w));
  const budget = MAX_DUUR_MS - GRAP_BEELDEN * G.tempo.grap - G.tempo.slot;
  const schaal = Math.min(1, budget / ruw.reduce((a, b) => a + b, 0));
  const duur = ruw.map(d => Math.max(pop * POP_MS + 160, Math.round(d * schaal)));
  const grapVanaf = duur.reduce((a, b) => a + b, 0);
  const totaal = grapVanaf + GRAP_BEELDEN * G.tempo.grap + G.tempo.slot;
  const basis = `${z}|${sleutel}|${lijst.join(' ')}`;
  const stand = (fase, extra) => ({ fase, woorden: lijst, datum, formaat, totaal, grapVanaf, rng: (label) => zaad(`${basis}|${label}`), ...extra });
  const film = [];
  let ms = 0;
  const voeg = (s, d) => { film.push({ svg: G.teken(s), ms: d }); ms += d; };
  lijst.forEach((_, i) => {
    for (let k = 1; k <= pop; k++) voeg(stand('woord', { i, t: k / (pop + 1), ms }), POP_MS);
    voeg(stand('woord', { i, t: 1, ms }), duur[i] - pop * POP_MS);
  });
  for (let k = 0; k < GRAP_BEELDEN; k++) voeg(stand('grap', { k, t: k / (GRAP_BEELDEN - 1), ms }), G.tempo.grap);
  voeg(stand('slot', { t: 1, ms }), G.tempo.slot);
  return film;
}

// ── Naar GIF ─────────────────────────────────────────────────────────────────

const FONT_MAP = path.join(__dirname, '..', 'fonts');

// Alleen de lettertypen die dit genre nodig heeft, plus DejaVu voor de kleine opschriften: de
// Docker-image heeft zelf geen enkel lettertype. Ontbreekt de map, dan zoekt resvg zelf.
// font: een sleutel van LETTERS die het lettertype van het genre vervangt (een vrije scène van de
// Emojigieterij kiest zijn eigen letter); een onbekende sleutel telt niet.
function lettertypenVoor(genre, font) {
  const fs = require('fs');
  const G = GENRES[genre] || wordart;
  const eigen = Object.hasOwn(LETTERS, font) ? font : G.font;
  const bestanden = [...new Set([LETTERS[eigen].bestand, 'DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'])].map(b => path.join(FONT_MAP, b));
  const er = bestanden.filter(b => fs.existsSync(b));
  return er.length ? { fontFiles: er, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } : { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' };
}

const PALET_STAP = 5;

// Eén palet voor alle beelden (een steekproef uit élk beeld) met één vak extra dat "zelfde als
// hiervoor" betekent: elk volgend beeld schrijft alleen wat veranderde. lus 0 = eindeloos.
function codeer(beelden, duren, kleuren) {
  const { GIFEncoder, quantize, applyPalette } = require('gifenc');
  const per = Math.ceil(beelden[0].pixels.length / 4 / PALET_STAP);
  const proef = new Uint8Array(per * 4 * beelden.length);
  let o = 0;
  for (const b of beelden) for (let p = 0; p < b.pixels.length; p += 4 * PALET_STAP) { proef.set(b.pixels.subarray(p, p + 4), o); o += 4; }
  const palet = quantize(proef.subarray(0, o), kleuren - 1);
  const LEEG = palet.length;
  const gif = GIFEncoder();
  let vorige = null;
  for (let i = 0; i < beelden.length; i++) {
    const index = applyPalette(beelden[i].pixels, palet);
    let schrijf = index;
    if (vorige) {
      schrijf = new Uint8Array(index.length);
      for (let p = 0; p < index.length; p++) schrijf[p] = index[p] === vorige[p] ? LEEG : index[p];
    }
    gif.writeFrame(schrijf, beelden[i].breedte, beelden[i].hoogte, {
      ...(i === 0 ? { palette: [...palet, [0, 0, 0]], repeat: 0 } : { transparent: true, transparentIndex: LEEG }),
      delay: duren[i], dispose: 1,
    });
    vorige = index;
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// Dunt een film uit zonder dat hij korter wordt: een beeld gaat op in het volgende.
//   1: de overgangsbeelden van de woorden (≤ POP_MS) eruit;  2: daarna ook elk tweede korte beeld.
function dunUit(beelden, duren, niveau) {
  if (!niveau) return { beelden, duren };
  const b = [], d = [];
  let extra = 0, kort = 0;
  for (let i = 0; i < beelden.length; i++) {
    const laatste = i === beelden.length - 1;
    const weg = !laatste && (duren[i] <= POP_MS || (niveau >= 2 && duren[i] < 200 && kort++ % 2 === 0));
    if (weg) { extra += duren[i]; continue; }
    b.push(beelden[i]); d.push(duren[i] + extra); extra = 0;
  }
  return { beelden: b, duren: d };
}

const KLEURTRAPPEN = [256, 128, 64, 40, 24, 16];

// Rendert en codeert een film tot een GIF die onder maxBytes blijft: eerst minder kleuren (de
// trappen uit de skill), dan minder beelden. Geeft { buf, breedte, hoogte, beelden, bytes,
// kleuren, duurMs, uitgedund } of gooit als het met 16 kleuren en de dunste film nog te groot is.
// font: zie lettertypenVoor.
// renderAsync tekent buiten de hoofdthread; tussen de beelden krijgt de bot even lucht.
async function maakMemeGif(film, { genre = 'wordart', font: letter, breedte = 480, maxBytes = 2 * 1024 * 1024, kleurtrappen = KLEURTRAPPEN } = {}) {
  const { renderAsync } = require('@resvg/resvg-js');
  const font = lettertypenVoor(genre, letter);
  const gerenderd = [];
  for (const b of film) {
    const r = await renderAsync(b.svg, { font, fitTo: { mode: 'width', value: breedte } });
    gerenderd.push({ pixels: r.pixels, breedte: r.width, hoogte: r.height });
    await new Promise(res => setImmediate(res));
  }
  const alleDuren = film.map(b => b.ms);
  let grootste = 0;
  for (const niveau of [0, 1, 2]) {
    const { beelden, duren } = dunUit(gerenderd, alleDuren, niveau);
    for (const kleuren of kleurtrappen) {
      await new Promise(res => setImmediate(res));
      const buf = codeer(beelden, duren, kleuren);
      grootste = buf.length;
      if (buf.length <= maxBytes) {
        return { buf, breedte: beelden[0].breedte, hoogte: beelden[0].hoogte, beelden: beelden.length, bytes: buf.length, kleuren, duurMs: duren.reduce((a, b) => a + b, 0), uitgedund: niveau };
      }
    }
  }
  throw new Error(`meme-GIF blijft te groot (${grootste} bytes, max ${maxBytes})`);
}

// Leest een GIF terug: afmeting, aantal beelden, totale duur en de lus (0 = eindeloos, null = speelt
// één keer). Geeft null bij iets wat geen geldige GIF is.
function gifInfo(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 14 || buf.toString('ascii', 0, 3) !== 'GIF') return null;
    const breedte = buf.readUInt16LE(6), hoogte = buf.readUInt16LE(8);
    let p = 13;
    if (buf[10] & 0x80) p += 3 * (1 << ((buf[10] & 7) + 1));
    let beelden = 0, duurMs = 0, lus = null, einde = false;
    const slaOver = () => { while (p < buf.length) { const n = buf[p++]; if (n === 0) return; p += n; } throw new Error('afgekapt'); };
    while (p < buf.length) {
      const b = buf[p++];
      if (b === 0x3B) { einde = true; break; }
      if (b === 0x21) {
        const label = buf[p++];
        if (label === 0xF9) { duurMs += buf.readUInt16LE(p + 2) * 10; p += 1 + buf[p]; }
        else if (label === 0xFF) {
          const n = buf[p];
          const id = buf.toString('ascii', p + 1, p + 1 + n);
          p += 1 + n;
          if (id.startsWith('NETSCAPE') && buf[p] >= 3) lus = buf.readUInt16LE(p + 2);
        }
        slaOver();
      } else if (b === 0x2C) {
        beelden++;
        const pk = buf[p + 8];
        p += 9;
        if (pk & 0x80) p += 3 * (1 << ((pk & 7) + 1));
        p++; // LZW-codegrootte
        slaOver();
      } else return null;
    }
    if (!einde) return null;
    return { breedte, hoogte, beelden, duurMs, lus, bytes: buf.length };
  } catch (_) { return null; }
}

module.exports = {
  GENRES, MEME_GENRES, LETTERS, W, H, MAX_DUUR_MS, GRAP_BEELDEN, POP_MS, MAX_WOORDEN, MAX_LETTERS, KLEURTRAPPEN,
  memeFilm, maakMemeGif, gifInfo, normaliseerWoorden, zetZin, pastMaat, kroket, lettertypenVoor, dunUit,
  // Het gereedschap voor lib/scenebeeld.js (de vrije scènes van de Emojigieterij).
  woordSvg, zaad, svgDoc, esc, klem, uit, terug, lerp, ster, rond, laserstraal, KULOGEN, LIJN,
  // En voor lib/emojiformats.js (de tien formats van de Emojigieterij).
  zinSvg, bitterbal,
};
