// ── De tien formats van de Emojigieterij ─────────────────────────────────────
//
// Complete stijlen naast de twaalf genres van lib/memebeeld.js (zie "Herziening 2: nieuwe stijlen" in
// docs/superpowers/specs/2026-12-10-emojigieterij-design.md). Elk format is een herkenbaar beeld uit het
// dagelijks leven (een weerbericht, een chat, een kassabon ...) in dezelfde memestijl: dikke letters,
// felle kleuren, de kroket als hoofdpersoon en een grap aan het eind. Algemene formats, geen namaak van
// een merk, programma of logo, en geen echte mensen.
//
// Een format heeft de vorm van een genre: { naam, font, tempo: { woord, grap, slot }, teken(s),
// alleenEmoji: true }, en draait in de filmmachine van memebeeld (memeFilm met `definitie`). Elk format
// gebruikt alleen zijn eigen letter plus DejaVu (dejavu, dejavuDun), want maakMemeGif laadt alleen die.
//
// Woorden op 128 px: een woord staat zo groot mogelijk in zijn vak. Is het bij die hoogte te breed, dan
// wordt het eerst smaller geknepen (tot KNIJP_MIN) en pas daarna kleiner (zie pas()).
//
// Puur: geen klok, geen Math.random; het toeval komt uit s.rng(label), dus uit zaad en toeval. Elk format
// laat dat toeval iets zichtbaars kiezen (een prijs, een temperatuur, de afloop), zodat dezelfde zin met
// een ander toeval een andere emoji geeft.

'use strict';

const {
  W, H, GRAP_BEELDEN, LETTERS, memeFilm, kroket, woordSvg, zetZin, zinSvg, svgDoc, klem, uit, terug, lerp, ster, rond, bitterbal,
} = require('./memebeeld.js');

const f = (n) => Math.round(n * 10) / 10;
const f3 = (n) => Math.round(n * 1000) / 1000;
const lengte = (w) => [...String(w)].length;
const VOL = `width="${W}" height="${H}"`;
const KNIJP_MIN = 0.7;

// ── Gereedschap ──────────────────────────────────────────────────────────────

// Maat en knijp voor een woord in een vak: de hoogte van een hoofdletter hoogstens kap, de breedte
// hoogstens breedte. knijpMin: hoe smal een letter hoogstens mag worden (het brede pixellettertype mag
// verder dan de rest).
function pas(woord, font, breedte, kap, knijpMin = KNIJP_MIN) {
  const L = LETTERS[font], n = Math.max(1, lengte(woord));
  let maat = kap / L.kap, knijp = 1;
  const nodig = n * L.breedte * maat;
  if (nodig > breedte) {
    knijp = Math.max(knijpMin, breedte / nodig);
    maat = breedte / (n * L.breedte * knijp);
  }
  return { maat, knijp };
}

// Een woord groot in beeld, rond (cx,cy): harde schaduw, rand en vulling als aparte lagen (zoals de
// handgemaakte set), zodat geen rand in een buurletter snijdt. rand null: alleen de vulling. voor: het
// woord waarop de maat berekend wordt (een half getypt woord houdt de maat van het hele woord).
function groot(cx, cy, woord, { font, breedte, kap, kleur = '#fff', rand = '#000', randB, schaduw = true, anker = 'middle', voor = woord, extra = '', knijpMin }) {
  const { maat, knijp } = pas(voor, font, breedte, kap, knijpMin);
  const rb = randB === undefined ? Math.max(5, maat * 0.13) : randB;
  const o = { font, maat, anker, extra };
  let s = '';
  if (rand && schaduw) s += woordSvg(cx + rb * 0.45, cy + rb * 0.45, woord, { ...o, kleur: rand, rand, randB: rb });
  if (rand) s += woordSvg(cx, cy, woord, { ...o, kleur: rand, rand, randB: rb });
  s += woordSvg(cx, cy, woord, { ...o, kleur });
  return knijp < 1 ? `<g transform="translate(${f(cx)} 0) scale(${f3(knijp)} 1) translate(${f(-cx)} 0)">${s}</g>` : s;
}

// De breedte die groot() inneemt (zonder rand).
function breedteVan(woord, font, breedte, kap) {
  const { maat, knijp } = pas(woord, font, breedte, kap);
  return lengte(woord) * LETTERS[font].breedte * maat * knijp;
}

const om = (cx, cy, transform, inhoud) => `<g transform="translate(${f(cx)} ${f(cy)}) ${transform} translate(${f(-cx)} ${f(-cy)})">${inhoud}</g>`;
const popSchaal = (t) => (t < 1 ? 0.3 + 0.7 * terug(t) : 1);
// De stap in de grap: 0..9, GRAP_BEELDEN in het slotbeeld, -1 tijdens de woorden.
const stap = (s) => (s.fase === 'grap' ? s.k : s.fase === 'slot' ? GRAP_BEELDEN : -1);
// Het woord dat nu in beeld is; in grap en slot het laatste.
const huidig = (s) => s.woorden[s.fase === 'woord' ? s.i : s.woorden.length - 1];
const kies = (rng, lijst) => lijst[Math.floor(rng() * lijst.length)];

function hart(x, y, r, kleur, extra = '') {
  return `<path d="M${f(x)},${f(y + r * 0.9)}C${f(x - r * 1.5)},${f(y - r * 0.1)} ${f(x - r * 0.8)},${f(y - r * 1.25)} ${f(x)},${f(y - r * 0.45)}` +
    `C${f(x + r * 0.8)},${f(y - r * 1.25)} ${f(x + r * 1.5)},${f(y - r * 0.1)} ${f(x)},${f(y + r * 0.9)}Z" fill="${kleur}" ${extra}/>`;
}

function druppel(x, y, r, kleur, rand) {
  return `<path d="M${f(x)},${f(y - r * 2)}C${f(x + r * 0.5)},${f(y - r)} ${f(x + r)},${f(y - r * 0.4)} ${f(x + r)},${f(y + r * 0.2)}` +
    `A${f(r)},${f(r)} 0 0 1 ${f(x - r)},${f(y + r * 0.2)}C${f(x - r)},${f(y - r * 0.4)} ${f(x - r * 0.5)},${f(y - r)} ${f(x)},${f(y - r * 2)}Z" ` +
    `fill="${kleur}" stroke="${rand}" stroke-width="${f(r * 0.3)}"/>`;
}

// Sterretjes rond een hoofd (uitgeteld).
function sterretjes(x, y, k, r = 60) {
  let s = '';
  for (let i = 0; i < 3; i++) {
    const a = k * 0.9 + i * 2.1;
    s += ster(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.25, 13, '#ffe600', 5, 0.45, 'stroke="#000" stroke-width="3"');
  }
  return s;
}

// Een verbodsbord (rode ring met schuine streep) rond (x,y).
const verbod = (x, y, r) => `<g fill="none" stroke="#e0102f" stroke-width="${f(r * 0.17)}"><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>` +
  `<path d="M${f(x - r * 0.7)},${f(y - r * 0.7)}L${f(x + r * 0.7)},${f(y + r * 0.7)}"/></g>`;

// ── weerbericht ──────────────────────────────────────────────────────────────

const LAND = '<path d="M86,170Q140,104 236,124Q326,96 398,148Q452,214 414,292Q446,372 364,418Q266,462 172,430Q92,410 72,330Q44,250 86,170Z" fill="#62c250" stroke="#2f7a24" stroke-width="6"/>' +
  '<path d="M150,210Q190,240 170,300M300,160Q280,230 330,280Q370,330 340,390" fill="none" stroke="#4aa23a" stroke-width="4" stroke-dasharray="10 8"/>';

function wolk(x, y, s, kleur, rand) {
  const delen = [[-40, 6, 26], [-10, -14, 34], [28, -4, 28], [50, 12, 20], [0, 14, 30]];
  const c = (extra) => delen.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${extra}/>`).join('');
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f3(s)})">${c(`fill="${rand}" stroke="${rand}" stroke-width="10"`)}${c(`fill="${kleur}"`)}</g>`;
}

function zon(x, y, r, hoek) {
  let s = `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(hoek)})">`;
  for (let i = 0; i < 10; i++) s += `<path d="M${f(r * 1.2)},-8L${f(r * 1.8)},0L${f(r * 1.2)},8Z" fill="#ffb300" transform="rotate(${i * 36})"/>`;
  return s + `<circle r="${r}" fill="#ffd21f" stroke="#e08a00" stroke-width="5"/></g>`;
}

function paraplu(x, y) {
  return `<path d="M${x},${y}V${y + 58}q0,12 -12,12" fill="none" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M${x - 66},${y + 4}Q${x - 62},${y - 62} ${x},${y - 64}Q${x + 62},${y - 62} ${x + 66},${y + 4}Q${x + 44},${y - 10} ${x + 22},${y + 4}Q${x},${y - 10} ${x - 22},${y + 4}Q${x - 44},${y - 10} ${x - 66},${y + 4}Z" fill="#e53935" stroke="#7a1010" stroke-width="4" stroke-linejoin="round"/>`;
}

const weerbericht = {
  naam: 'een weerbericht met kaart, zon, wolken en een temperatuur; aan het eind regent het frituurvet en wordt het 180 graden',
  font: 'anton',
  alleenEmoji: true,
  tempo: { woord: 480, grap: 95, slot: 800 },
  teken(s) {
    const r = s.rng('weer');
    const basis = 9 + Math.floor(r() * 12);
    const wx = [r(), r(), r()].map((v) => v * 30 - 15);
    const k = stap(s), n = s.woorden.length;
    const temp = k < 0 ? basis + 2 * s.i : k === 0 ? basis + 2 * n : [0, 60, 120][k] || 180;
    const defs = '<linearGradient id="zee" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e86de"/><stop offset="1" stop-color="#1b5fa8"/></linearGradient>';
    let b = `<rect ${VOL} fill="url(#zee)"/>` + LAND;
    if (k < 0) {
      b += zon(128, 150, 34, s.i * 14 + (s.t < 1 ? s.t * 12 : 0)) + wolk(338 + wx[0], 150, 0.95, '#fff', '#8fa6bf') + wolk(226 + wx[1], 116, 0.7, '#fff', '#8fa6bf');
    } else {
      b += [110, 240, 370].map((x, j) => wolk(x + wx[j], 118 + (j % 2) * 16, 1.15, '#7d8a9c', '#3f4a5a')).join('');
    }
    // De woorden als weertekst; in de grap de temperatuur.
    if (k < 0) {
      const dx = s.t < 1 ? (1 - uit(s.t)) * 320 : 0;
      b += `<g transform="translate(${f(dx)} 0)">${groot(240, 262, s.woorden[s.i], { font: 'anton', breedte: 410, kap: 118, kleur: '#fff', rand: '#0b2a5b' })}</g>`;
    } else {
      b += om(240, 262, `scale(${k === 1 || k === 3 ? 1.2 : 1})`, groot(240, 262, `${temp}°`, { font: 'anton', breedte: 380, kap: 150, kleur: '#ffe14d', rand: '#b3261e' }));
    }
    // Het vet valt uit de wolken, met een paar kroketjes ertussen.
    if (k >= 1) {
      const v = s.rng('vet');
      for (let j = 0; j < 16; j++) {
        const x = 30 + v() * 420, y0 = 150 - v() * 220, snel = 60 + v() * 40, grond = 420 + v() * 44;
        const y = y0 + (k - 1) * snel;
        if (y < 140) continue;
        b += y >= grond ? `<ellipse cx="${f(x)}" cy="${f(grond)}" rx="24" ry="8" fill="#ffc93c" stroke="#9a6a00" stroke-width="3"/>` : druppel(x, y, 13, '#ffc93c', '#9a6a00');
      }
      for (let j = 0; j < 3; j++) {
        const x = 80 + j * 140 + v() * 40, y = 110 + (k - 1) * (52 + j * 12);
        if (y < 450) b += kroket(x, y, 0.22, { hoek: k * 40 + j * 70, ogen: 'bang', mond: 'o' });
      }
    }
    // De weerman.
    const man = k < 0 ? { ogen: 'blij', mond: 'lach', armen: 'zwaai' } : k < GRAP_BEELDEN ? { ogen: 'bang', mond: 'o', armen: 'omhoog' } : { ogen: 'zon', mond: 'grijns', armen: 'duim' };
    b += kroket(404, 374, 0.55, { staand: true, hoek: -4, ...man });
    if (k >= 4) b += paraplu(404, 300);
    b += `<rect width="${W}" height="64" fill="#0b2a5b"/>` + woordSvg(18, 32, 'WEERBERICHT', { font: 'anton', maat: 40, kleur: '#fff', anker: 'start' }) +
      `<path d="${rond(334, 8, 136, 48, 12)}" fill="${temp >= 60 ? '#e53935' : '#f39c12'}" stroke="#fff" stroke-width="3"/>` +
      woordSvg(402, 32, `${temp}°`, { font: 'anton', maat: 40, kleur: '#fff' });
    return svgDoc(b, defs);
  },
};

// ── chat ─────────────────────────────────────────────────────────────────────

const SX = 52, SB = 376; // het scherm van de telefoon

function vinkjes(x, y, kleur) {
  return `<path d="M${x - 30},${y - 2}l7,7l13,-15M${x - 18},${y + 5}l2,0l13,-15" fill="none" stroke="${kleur}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const chat = {
  naam: 'een chatgesprek op een telefoon: de woorden als berichten, gelezen, aan het typen ... en dan blokkeert de kroket je',
  font: 'dejavu',
  alleenEmoji: true,
  tempo: { woord: 520, grap: 110, slot: 900 },
  teken(s) {
    const r = s.rng('chat');
    const uur = 9 + Math.floor(r() * 9), min = Math.floor(r() * 50);
    const k = stap(s), n = s.woorden.length;
    const tijd = (j) => `${uur}:${String(min + j).padStart(2, '0')}`;
    const defs = `<clipPath id="gesprek"><rect x="${SX}" y="84" width="${SB}" height="348"/></clipPath><clipPath id="avatar"><circle cx="116" cy="44" r="27"/></clipPath>`;
    let b = `<rect ${VOL} fill="#ffcf3f"/><path d="${rond(32, -40, 416, 560, 56)}" fill="#1b1b1f"/><rect x="${SX}" y="0" width="${SB}" height="${H}" fill="#efe7dc"/>`;
    // De berichten, van onder naar boven; tijdens de grap typt de kroket eerst nog iets terug.
    const laatste = s.fase === 'woord' ? s.i : n - 1;
    let y = 426, berichten = '';
    if (k >= 2 && k <= 5) {
      berichten += `<path d="${rond(SX + 14, y - 64, 128, 64, 26)}" fill="#fff" stroke="#c9c0b4" stroke-width="3"/>` +
        [0, 1, 2].map((j) => `<circle cx="${SX + 46 + j * 32}" cy="${y - 32 - (k % 3 === j ? 8 : 0)}" r="10" fill="${k % 3 === j ? '#6b6b6b' : '#a9a9a9'}"/>`).join('');
      y -= 80;
    }
    for (let j = laatste; j >= 0 && y > 84; j--) {
      const w = s.woorden[j];
      const tb = breedteVan(w, 'dejavu', 300, 70), { maat } = pas(w, 'dejavu', 300, 70);
      const bb = Math.max(160, tb + 48), bh = LETTERS.dejavu.kap * maat + 60;
      const x1 = SX + SB - 16, x0 = x1 - bb, y0 = y - bh;
      const typt = j === laatste && s.fase === 'woord' && s.t < 1;
      const tekst = typt ? [...w].slice(0, Math.max(1, Math.ceil(lengte(w) * s.t))).join('') : w;
      berichten += `<path d="${rond(x0, y0, bb, bh, 22)}M${x1 - 30},${y - 2}L${x1 + 12},${y + 4}L${x1 - 4},${y - 22}Z" fill="#cfe6ff" stroke="#8fb6dc" stroke-width="3" stroke-linejoin="round"/>` +
        groot(x0 + 24, y0 + 22 + LETTERS.dejavu.kap * maat / 2, tekst, { font: 'dejavu', breedte: 300, kap: 70, kleur: '#16212e', rand: null, anker: 'start', voor: w }) +
        woordSvg(x1 - 54, y - 16, tijd(j), { font: 'dejavuDun', maat: 16, kleur: '#5f7387', anker: 'end' }) +
        vinkjes(x1 - 6, y - 18, k >= 1 ? '#1e88e5' : '#8a96a3');
      y = y0 - 16;
    }
    b += `<g clip-path="url(#gesprek)">${berichten}</g>`;
    // Kopbalk en invoerbalk.
    const status = k >= 2 && k <= 5 ? 'aan het typen…' : k >= 6 ? 'laatst gezien: nooit' : k >= 0 ? 'gelezen' : 'online';
    b += `<rect x="${SX}" y="0" width="${SB}" height="84" fill="#3949ab"/><path d="M${SX + 28},30L${SX + 16},44L${SX + 28},58" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="116" cy="44" r="28" fill="#fff3d6"/><g clip-path="url(#avatar)">${kroket(116, 50, 0.4, { ogen: k >= 6 ? 'boos' : 'blij', mond: k >= 6 ? 'boos' : 'lach' })}</g>` +
      (k >= 6 ? verbod(116, 44, 24) : '') +
      woordSvg(156, 34, 'Kroket', { font: 'dejavu', maat: 26, kleur: '#fff', anker: 'start' }) +
      woordSvg(156, 62, status, { font: 'dejavuDun', maat: 17, kleur: '#dfe3ff', anker: 'start' });
    b += `<path d="${rond(SX + 10, 438, SB - 74, 36, 18)}" fill="#fff"/>` + woordSvg(SX + 30, 456, 'Bericht', { font: 'dejavuDun', maat: 16, kleur: '#9a9a9a', anker: 'start' }) +
      `<circle cx="${SX + SB - 32}" cy="456" r="20" fill="#3949ab"/><path d="M${SX + SB - 40},448L${SX + SB - 22},456L${SX + SB - 40},464Z" fill="#fff"/>`;
    // Gelezen, getypt ... geblokkeerd.
    if (k >= 6) {
      const sch = k === 6 ? 1.3 : 1;
      // Een verbodsbord met de kroket ervoor: hij blokkeert jou.
      b += `<rect ${VOL} fill="#1b1b1f" fill-opacity="${k === 6 ? 0.5 : 0.82}"/>` +
        om(240, 220, `scale(${sch})`, `<circle cx="240" cy="210" r="150" fill="#fff"/>` + verbod(240, 210, 150) + kroket(240, 236, 0.95, { staand: true, ogen: 'boos', mond: 'boos', armen: 'vuist' })) +
        `<rect x="0" y="372" width="${W}" height="76" fill="#d81b3c"/>` + groot(240, 410, 'GEBLOKKEERD', { font: 'dejavu', breedte: 440, kap: 44, kleur: '#fff', rand: '#7a0018' });
    }
    return svgDoc(b, defs);
  },
};

// ── match ────────────────────────────────────────────────────────────────────

const match = {
  naam: 'een datingapp: de kroket op een profielkaart, de woorden op de kaart; aan het eind een match met hartjes, of een veeg naar links',
  font: 'serif',
  alleenEmoji: true,
  tempo: { woord: 520, grap: 100, slot: 900 },
  teken(s) {
    const r = s.rng('match');
    const leeftijd = 19 + Math.floor(r() * 30), km = 1 + Math.floor(r() * 9), ja = r() < 0.7;
    const k = stap(s);
    const defs = '<linearGradient id="roze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a5c"/><stop offset="1" stop-color="#ff2d78"/></linearGradient>' +
      '<linearGradient id="foto" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe8ff"/><stop offset="1" stop-color="#ffe2a8"/></linearGradient>' +
      '<linearGradient id="donker" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.8"/></linearGradient>' +
      `<clipPath id="kaart"><path d="${rond(56, 22, 368, 400, 26)}"/></clipPath>`;
    let b = `<rect ${VOL} fill="url(#roze)"/>`;
    const knoppen = (groter) => `<circle cx="170" cy="452" r="${groter === 'nee' ? 31 : 25}" fill="#fff" stroke="#f0d0da" stroke-width="3"/><path d="M160,442l20,20M180,442l-20,20" stroke="#ff3b5c" stroke-width="7" stroke-linecap="round"/>` +
      `<circle cx="310" cy="452" r="${groter === 'ja' ? 31 : 25}" fill="#fff" stroke="#f0d0da" stroke-width="3"/>` + hart(310, 454, 13, '#1fc77a');
    const kaart = (woord, gezicht, stempel = '') => `<g clip-path="url(#kaart)"><rect x="56" y="22" width="368" height="400" fill="url(#foto)"/>` +
      `<circle cx="368" cy="78" r="30" fill="#fff3b0"/><path d="M56,300Q160,250 260,282Q350,256 424,290V422H56Z" fill="#9fdc7c"/>` +
      kroket(240, 160, 0.95, { staand: true, armen: 'zwaai', ...gezicht }) +
      `<rect x="56" y="230" width="368" height="192" fill="url(#donker)"/></g>` +
      `<path d="${rond(56, 22, 368, 400, 26)}" fill="none" stroke="#fff" stroke-width="6"/>` +
      woordSvg(80, 292, `Kroket, ${leeftijd}`, { font: 'serif', maat: 36, kleur: '#fff', anker: 'start' }) +
      woordSvg(82, 320, `${km} km verderop`, { font: 'dejavuDun', maat: 17, kleur: '#f2f2f2', anker: 'start' }) +
      woord + stempel;
    const opKaart = (w, schaal = 1) => om(240, 372, `scale(${f3(schaal)})`, groot(240, 372, w, { font: 'serif', breedte: 330, kap: 60, kleur: '#fff', rand: '#8a0f3f' }));
    const stempel = (tekst, kleur, x, hoek) => `<g transform="translate(${x} 92) rotate(${hoek})"><path d="${rond(-90, -34, 180, 68, 10)}" fill="none" stroke="${kleur}" stroke-width="8"/>` +
      woordSvg(0, 0, tekst, { font: 'dejavu', maat: 44, kleur }) + '</g>';
    if (k < 0) {
      b += `<g transform="rotate(${s.i % 2 ? 2 : -2} 240 420)">${kaart(opKaart(s.woorden[s.i], popSchaal(s.t)), { ogen: 'blij', mond: 'lach' })}</g>` + knoppen('');
    } else if (ja && k < 3) {
      // Naar rechts geveegd: LEUK.
      b += `<g transform="translate(${150 * (k + 1)} 0) rotate(${9 * (k + 1)} 240 420)">${kaart(opKaart(huidig(s)), { ogen: 'blij', mond: 'lach' }, stempel('LEUK', '#1fc77a', 150, -14))}</g>` + knoppen('ja');
    } else if (ja) {
      // IT'S A MATCH, met opstijgende hartjes.
      b += `<rect ${VOL} fill="#3a0a3a" fill-opacity="0.82"/>`;
      const h = s.rng('hartjes');
      for (let j = 0; j < 12; j++) {
        const x = 30 + h() * 420, y0 = 470 + h() * 200, v = 40 + h() * 30, rr = 10 + h() * 14;
        const y = y0 - (k - 2) * v;
        if (y > -30 && y < 510) b += hart(x, y, rr, j % 3 ? '#ff4f8b' : '#ffd84a', 'stroke="#fff" stroke-width="3"');
      }
      const portret = `<circle cx="150" cy="246" r="84" fill="#ffe2a8" stroke="#fff" stroke-width="8"/>` + kroket(150, 250, 0.62, { ogen: 'blij', mond: 'lach' }) +
        `<circle cx="330" cy="246" r="84" fill="#bfe8ff" stroke="#fff" stroke-width="8"/>` + bitterbal(330, 246, 1.35, { ogen: 'blij', mond: 'lach' }) +
        hart(240, 252, 30, '#ff2d78', 'stroke="#fff" stroke-width="5"');
      b += om(240, 246, `scale(${k === 3 ? 0.7 : 1})`, portret);
      b += om(240, 104, `scale(${k === 3 ? 1.35 : 1}) rotate(-4)`, groot(240, 104, "IT'S A MATCH!", { font: 'serif', breedte: 440, kap: 58, kleur: '#ffd84a', rand: '#7a0f45' }));
      b += `<path d="${rond(120, 380, 240, 56, 28)}" fill="#ff2d78" stroke="#fff" stroke-width="4"/>` + woordSvg(240, 408, 'ZEG HALLO', { font: 'dejavu', maat: 26, kleur: '#fff' });
    } else if (k < 4) {
      // Naar links geveegd: NEE.
      b += `<g transform="translate(${[-20, -90, -220, -420][k]} 0) rotate(${[-3, -9, -18, -28][k]} 240 420)">${kaart(opKaart(huidig(s)), { ogen: 'bang', mond: 'o' }, stempel('NEE', '#ff3b5c', 330, 14))}</g>` + knoppen('nee');
    } else {
      b += kroket(240, 236, 1.15, { staand: true, ogen: 'traan', mond: 'zuur', traan: klem((k - 4) / 5) }) +
        groot(240, 66, 'GEEN MATCH', { font: 'serif', breedte: 420, kap: 56, kleur: '#fff', rand: '#7a0f45' }) + knoppen('');
    }
    return svgDoc(b, defs);
  },
};

// ── tvshop ───────────────────────────────────────────────────────────────────

const STRALEN = (() => {
  let d = '';
  for (let i = 0; i < 24; i += 2) {
    const a = i / 24 * 2 * Math.PI, c = (i + 1) / 24 * 2 * Math.PI;
    d += `M0,0L${f(Math.cos(a) * 700)},${f(Math.sin(a) * 700)}L${f(Math.cos(c) * 700)},${f(Math.sin(c) * 700)}Z`;
  }
  return d;
})();

const prijsSter = (x, y, r) => ster(x, y, r, '#ffe600', 16, 0.8, 'stroke="#c4001d" stroke-width="6" stroke-linejoin="round"');

const tvshop = {
  naam: 'een telewinkel: de kroket glimt op een draaischijf, de woorden als aanbieding; aan het eind BEL NU en een korting die doorgestreept wordt',
  font: 'shrikhand',
  alleenEmoji: true,
  tempo: { woord: 500, grap: 100, slot: 900 },
  teken(s) {
    const r = s.rng('tvshop');
    const oud = kies(r, ['€19,95', '€9,99', '€24,95', '€14,95']);
    const nieuw = kies(r, ['€99,95', '€199,-', '€89,95', '€249,-']);
    const tel = `0800-${1000 + Math.floor(r() * 9000)}`;
    const k = stap(s), tik = s.fase === 'woord' ? s.i * 3 + Math.round(s.t * 2) : k;
    let b = `<rect ${VOL} fill="#2d1fc4"/><path d="${STRALEN}" fill="#3f32e6" transform="translate(240 330)"/>`;
    // De draaischijf met strepen die ronddraaien.
    let strepen = '';
    for (let j = 0; j < 4; j++) {
      const a = (j * 45 + tik * 13) * Math.PI / 180;
      strepen += `M${f(240 - Math.cos(a) * 168)},${f(400 - Math.sin(a) * 40)}L${f(240 + Math.cos(a) * 168)},${f(400 + Math.sin(a) * 40)}`;
    }
    b += `<ellipse cx="240" cy="426" rx="180" ry="44" fill="#5d6577"/><rect x="60" y="400" width="360" height="26" fill="#5d6577"/>` +
      `<ellipse cx="240" cy="400" rx="180" ry="44" fill="#e3e8f0" stroke="#9aa3b5" stroke-width="4"/><path d="${strepen}" stroke="#c2c9d6" stroke-width="5"/>`;
    const glim = k >= 6 ? { ogen: 'zon', mond: 'grijns', armen: 'duim' } : { ogen: 'blij', mond: 'grijns', kijk: tik % 2 ? 1 : -1 };
    b += kroket(240, 354, 0.95, glim);
    b += [[118, 310], [366, 316], [160, 392], [330, 388], [250, 296]].map(([x, y], j) => ster(x, y, (j + tik) % 2 ? 18 : 9, '#fff', 4, 0.22)).join('');
    b += om(80, 44, 'rotate(-12)', `<path d="${rond(14, 18, 132, 52, 12)}" fill="#e4002b" stroke="#fff" stroke-width="4"/>` + woordSvg(80, 44, 'NIEUW!', { font: 'shrikhand', maat: 28, kleur: '#fff' }));
    if (k < 0) {
      // De woorden als aanbieding, met de prijs in de ster.
      const w = s.woorden[s.i];
      b += om(240, 196, `rotate(-5) scale(${f3(popSchaal(s.t))})`, groot(240, 196, w, { font: 'shrikhand', breedte: 420, kap: 96, kleur: '#ffe600', rand: '#c4001d' }));
      b += prijsSter(410, 64, 58) + woordSvg(410, 64, oud, { font: 'dejavu', maat: 19, kleur: '#c4001d' });
      return svgDoc(b);
    }
    // BEL NU knippert; de ster met de prijs groeit naar het midden, de korting gaat eraf.
    const aan = k >= GRAP_BEELDEN || k % 2 === 0;
    b += om(240, 252, 'rotate(-4)', `<rect x="22" y="222" width="436" height="62" fill="${aan ? '#e4002b' : '#ffe600'}" stroke="#fff" stroke-width="5"/>` +
      groot(240, 253, 'BEL NU!', { font: 'shrikhand', breedte: 400, kap: 50, kleur: aan ? '#ffe600' : '#e4002b', rand: '#5a0010' })) +
      groot(240, 302, tel, { font: 'dejavu', breedte: 240, kap: 20, kleur: '#fff', rand: '#111', schaduw: false });
    const p = uit(klem((k + 1) / 3));
    const sr = lerp(58, 104, p), sx = lerp(410, 240, p), sy = lerp(64, 112, p);
    b += prijsSter(sx, sy, sr);
    const streep = (x, y, b2) => `<path d="M${f(x - b2)},${f(y + b2 * 0.2)}L${f(x + b2)},${f(y - b2 * 0.2)}" stroke="#111" stroke-width="10" stroke-linecap="round"/>` +
      `<path d="M${f(x - b2)},${f(y + b2 * 0.2)}L${f(x + b2)},${f(y - b2 * 0.2)}" stroke="#e4002b" stroke-width="6" stroke-linecap="round"/>`;
    if (k < 6) {
      b += woordSvg(sx, sy, oud, { font: 'dejavu', maat: sr * 0.33, kleur: '#c4001d' });
      if (k === 4) b += streep(sx - 30, sy, 40);
      if (k === 5) b += streep(sx, sy, 72);
    } else {
      b += woordSvg(sx, sy - 40, oud, { font: 'dejavu', maat: 24, kleur: '#c4001d' }) + streep(sx, sy - 40, 50) +
        om(sx, sy + 14, `scale(${k === 6 ? 1.4 : 1}) rotate(-6)`, groot(sx, sy + 14, nieuw, { font: 'shrikhand', breedte: 170, kap: 40, kleur: '#e4002b', rand: '#fff' }));
    }
    return svgDoc(b);
  },
};

// ── scorebord ────────────────────────────────────────────────────────────────

const CONFETTI = ['#ff3b3b', '#ffd21f', '#3bb7ff', '#ffffff', '#3bff7a'];

const scorebord = {
  naam: 'een stadionscorebord met lampjes en lichtletters; aan het eind GOAL met confetti',
  font: 'pixel',
  alleenEmoji: true,
  tempo: { woord: 480, grap: 90, slot: 800 },
  teken(s) {
    const r = s.rng('score');
    const tegen = Math.floor(r() * 3), minuut = 80 + Math.floor(r() * 10);
    const k = stap(s), n = s.woorden.length;
    const tik = s.fase === 'woord' ? s.i * 2 + (s.t < 1 ? 1 : 0) : k;
    const goal = k >= 2;
    const thuis = s.fase === 'woord' ? s.i : goal ? n : n - 1;
    const defs = '<pattern id="led" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0,0H10V10" fill="none" stroke="#050505" stroke-width="2"/></pattern>';
    let b = `<rect ${VOL} fill="#0a1433"/>`;
    // Tribune met publiek (springt bij een goal) en het veld.
    let publiek = '';
    const pub = s.rng('publiek');
    for (let y = 350; y < 404; y += 17) for (let x = 6 + (y % 34 ? 9 : 0); x < W; x += 18) publiek += `<circle cx="${x}" cy="${y}" r="6.5" fill="${kies(pub, CONFETTI)}"/>`;
    b += `<rect x="0" y="336" width="${W}" height="74" fill="#1d2a4a"/><g transform="translate(0 ${goal && k % 2 ? -6 : 0})">${publiek}</g>` +
      `<rect x="0" y="404" width="${W}" height="76" fill="#2f9e44"/><rect x="0" y="404" width="${W}" height="6" fill="#e8ffe8"/>`;
    // Het bord met lampjes.
    b += `<rect x="18" y="18" width="444" height="306" rx="16" fill="#3a3a3a" stroke="#111" stroke-width="6"/>`;
    const lamp = (x, y, j) => ((goal ? k % 2 : (j + tik) % 2) ? `<circle cx="${x}" cy="${y}" r="7" fill="#ffd93b"/>` : `<circle cx="${x}" cy="${y}" r="6" fill="#5a4a12"/>`);
    let j = 0;
    for (let x = 40; x <= 440; x += 40) b += lamp(x, 30, j++) + lamp(x, 312, j++);
    for (let y = 70; y <= 270; y += 40) b += lamp(30, y, j++) + lamp(450, y, j++);
    b += `<rect x="42" y="42" width="396" height="258" fill="#050505"/>` +
      woordSvg(58, 74, 'KRO', { font: 'pixel', maat: 26, kleur: '#ff3b3b', anker: 'start' }) +
      woordSvg(240, 74, `${thuis}-${tegen}`, { font: 'pixel', maat: 30, kleur: '#ffb300' }) +
      woordSvg(422, 74, 'BIT', { font: 'pixel', maat: 26, kleur: '#3bb7ff', anker: 'end' }) +
      `<path d="M42,104H438" stroke="#262626" stroke-width="4"/>` + woordSvg(422, 284, `${minuut}'`, { font: 'pixel', maat: 16, kleur: '#7a7a7a', anker: 'end' });
    if (!goal) {
      const w = huidig(s);
      const kleur = s.fase === 'woord' && s.t < 1 ? (s.t < 0.5 ? '#5c3d00' : '#b37a00') : '#ffb300';
      b += groot(240, 194, w, { font: 'pixel', breedte: 384, kap: 108, kleur, rand: null, knijpMin: 0.5 });
    } else {
      const kleur = k >= GRAP_BEELDEN ? '#ffb300' : ['#ffb300', '#ff3b3b', '#ffffff', '#3bff7a'][k % 4];
      b += om(240, 194, `scale(${k === 2 ? 1.2 : 1})`, groot(240, 194, 'GOAL!', { font: 'pixel', breedte: 380, kap: 108, kleur, rand: null }));
    }
    b += `<rect x="42" y="106" width="396" height="194" fill="url(#led)"/>`;
    // De kroket schiet de bal in het bord en juicht.
    const sprong = goal && k % 2 ? -26 : 0;
    b += kroket(88, 404 + sprong, 0.52, { staand: true, ogen: goal ? 'dicht' : 'blij', mond: 'lach', armen: goal ? 'omhoog' : null });
    const bal = [[144, 458, 15], [262, 372, 14], [352, 292, 11]][k + 1];
    if (bal) b += `<circle cx="${bal[0]}" cy="${bal[1]}" r="${bal[2]}" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="${bal[0]}" cy="${bal[1]}" r="${f(bal[2] * 0.4)}" fill="#111"/>`;
    if (goal) {
      const c = s.rng('confetti');
      for (let i = 0; i < 36; i++) {
        const x = c() * W, y0 = -40 - c() * 260, v = 50 + c() * 40, d = c() * 360, grond = 420 + c() * 50;
        const y = Math.min(grond, y0 + (k - 1) * v);
        b += `<rect x="-9" y="-5" width="18" height="10" fill="${CONFETTI[i % 5]}" transform="translate(${f(x)} ${f(y)}) rotate(${f(d + (y < grond ? k * 40 : 0))})"/>`;
      }
    }
    return svgDoc(b, defs);
  },
};

// ── wanted ───────────────────────────────────────────────────────────────────

// Een boevenmasker over de ogen van een liggende kroket rond (x,y), met gaten voor de ogen.
function masker(x, y, s) {
  const oy = y - 8 * s, ox = 20 * s, rr = 12.5 * s;
  const gat = (cx) => `M${f(cx - rr)},${f(oy)}a${f(rr)},${f(rr)} 0 1,0 ${f(2 * rr)},0a${f(rr)},${f(rr)} 0 1,0 ${f(-2 * rr)},0Z`;
  return `<path d="${rond(x - 46 * s, oy - 15 * s, 92 * s, 30 * s, 12 * s)}${gat(x - ox)}${gat(x + ox)}" fill="#141414" fill-rule="evenodd"/>` +
    `<path d="M${f(x + 44 * s)},${f(oy - 4 * s)}l${f(20 * s)},${f(-12 * s)}l${f(-4 * s)},${f(18 * s)}Z" fill="#141414"/>`;
}

const wanted = {
  naam: 'een wanted-poster op oud papier met de kroket als boef, de woorden als misdaad; aan het eind een beloning en een stempel',
  font: 'anton',
  alleenEmoji: true,
  tempo: { woord: 520, grap: 110, slot: 900 },
  teken(s) {
    const r = s.rng('wanted');
    const beloning = kies(r, ['3 KROKETTEN', '1 BITTERBAL', '€ 0,50', '2 FRIKANDELLEN', '10 KROKETPUNTEN']);
    const k = stap(s);
    const defs = '<clipPath id="foto"><rect x="136" y="126" width="208" height="150"/></clipPath>';
    let b = `<rect ${VOL} fill="#8a5a2e"/>`;
    for (let x = 30; x < W; x += 64) b += `<path d="M${x},0V${H}" stroke="#6b421d" stroke-width="5"/>`;
    b += '<path d="M60,90q20,30 0,60M200,330q-18,30 0,60M440,200q22,30 0,60M14,300q-14,30 0,60" fill="none" stroke="#734a22" stroke-width="3"/>';
    let p = `<path d="M58,16H424L432,40L424,468H74L52,446Z" fill="#f0dcaa" stroke="#b58a4c" stroke-width="8" stroke-linejoin="round"/>` +
      `<rect x="76" y="34" width="330" height="416" fill="none" stroke="#c9a66b" stroke-width="3"/><circle cx="240" cy="26" r="7" fill="#777" stroke="#333" stroke-width="2"/>` +
      woordSvg(240, 82, 'WANTED', { font: 'anton', maat: 88, kleur: '#3a2410' });
    const bang = k >= 5;
    p += `<rect x="136" y="126" width="208" height="150" fill="#e3c88e"/><g clip-path="url(#foto)">` +
      kroket(240, 206, 0.98, { ogen: bang ? 'bang' : 'loens', mond: bang ? 'o' : 'grijns', kijk: 1 }) + masker(240, 206, 0.98) + '</g>' +
      `<rect x="136" y="126" width="208" height="150" fill="none" stroke="#3a2410" stroke-width="5"/>`;
    if (k < 2) {
      p += woordSvg(240, 304, 'WEGENS', { font: 'anton', maat: 28, kleur: '#7a5a2e' }) +
        om(240, 368, `scale(${f3(s.fase === 'woord' ? popSchaal(s.t) : 1)})`, groot(240, 368, huidig(s), { font: 'anton', breedte: 316, kap: 78, kleur: '#2b1a0b', rand: null }));
    } else {
      p += woordSvg(240, 304, 'BELONING', { font: 'anton', maat: 30, kleur: '#7a5a2e' }) +
        om(240, 360, `scale(${k === 2 ? 1.3 : 1})`, groot(240, 360, beloning, { font: 'anton', breedte: 316, kap: 58, kleur: '#8b1a1a', rand: null }));
    }
    p += k >= 0 ? woordSvg(240, 428, 'LEVEND OF GEFRITUURD', { font: 'anton', maat: 30, kleur: '#2b1a0b' }) : '<path d="M110,428H370" stroke="#7a5a2e" stroke-width="3"/>';
    if (k >= 5) {
      const sch = [2.4, 1.7, 1.3][k - 5] ?? 1.15, dekking = [0.4, 0.65, 0.85][k - 5] ?? 0.92;
      p += `<g transform="translate(240 206) rotate(-14) scale(${sch})" opacity="${dekking}"><path d="${rond(-132, -46, 264, 92, 12)}" fill="#f0dcaa" fill-opacity="0.55" stroke="#c4161c" stroke-width="12"/>` +
        `<path d="${rond(-118, -32, 236, 64, 6)}" fill="none" stroke="#c4161c" stroke-width="3"/>` + woordSvg(0, 0, 'GEPAKT!', { font: 'anton', maat: 70, kleur: '#c4161c' }) + '</g>';
    }
    const schok = k === 6 ? 8 : k === 7 ? -4 : 0;
    b += `<g transform="translate(${schok} 0) rotate(-1.5 240 240)">${p}</g>`;
    return svgDoc(b, defs);
  },
};

// ── kassabon ─────────────────────────────────────────────────────────────────

const TOTALEN = ['€ 4.999.999,95', '€ 1.000.000,01', '€ 777.777,77', '€ 3.141.592,65', '€ 9.999.999,99'];
const PX = 70, PB = 340; // het papier
const BON_HB = 108;      // de hoogte van een artikel op de bon

// Een bedrag dat nog doorrolt: k bepaalt hoeveel cijfers.
function rolBedrag(rng, k) {
  let n = '';
  for (let i = 0; i < 1 + k; i++) n += Math.floor(rng() * 10);
  n = n.replace(/^0+(?=\d)/, '');
  const groep = n.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `€ ${groep},${Math.floor(rng() * 10)}${Math.floor(rng() * 10)}`;
}

const kassabon = {
  naam: 'een kassabon die uit de printer rolt, de woorden als artikelen met prijzen; aan het eind TOTAAL en een ondraaglijk bedrag',
  font: 'vt323',
  alleenEmoji: true,
  tempo: { woord: 500, grap: 100, slot: 900 },
  teken(s) {
    const r = s.rng('bon');
    const prijzen = s.woorden.map(() => `${1 + Math.floor(r() * 9)},${String(Math.floor(r() * 20) * 5).padStart(2, '0')}`);
    const totaal = kies(r, TOTALEN);
    const bonnr = 1000 + Math.floor(r() * 9000);
    const k = stap(s), n = s.woorden.length;
    const laatste = s.fase === 'woord' ? s.i : n - 1;
    // Wat er al geprint is, van boven (het eerst geprinte) naar onder (net uit de printer).
    const blokken = [['kop', 150]];
    for (let j = 0; j <= laatste; j++) blokken.push(['artikel', BON_HB, j]);
    if (k >= 0) blokken.push(['totaal', 78]);
    if (k >= 1) blokken.push(['bedrag', 96]);
    const schuif = s.fase === 'woord' && s.t < 1 ? (1 - uit(s.t)) * BON_HB : k === 0 ? 40 : k === 1 ? 48 : 0;
    const blok = (soort, top, j) => {
      if (soort === 'kop') {
        return woordSvg(240, top + 40, 'KROKETBAR', { font: 'vt323', maat: 52, kleur: '#1a1a1a' }) +
          woordSvg(240, top + 82, `BON ${bonnr}  KASSA 3`, { font: 'vt323', maat: 30, kleur: '#1a1a1a' }) +
          `<path d="M${PX + 16},${top + 118}H${PX + PB - 16}" stroke="#1a1a1a" stroke-width="3" stroke-dasharray="10 6"/>`;
      }
      if (soort === 'artikel') {
        return groot(PX + 20, top + 40, s.woorden[j], { font: 'vt323', breedte: PB - 40, kap: 58, kleur: '#1a1a1a', rand: null, anker: 'start' }) +
          `<path d="M${PX + 22},${top + 92}H${PX + PB - 120}" stroke="#a0a0a0" stroke-width="3" stroke-dasharray="3 7"/>` +
          woordSvg(PX + PB - 20, top + 90, `€${prijzen[j]}`, { font: 'vt323', maat: 36, kleur: '#1a1a1a', anker: 'end' });
      }
      if (soort === 'totaal') {
        return `<path d="M${PX + 16},${top + 12}H${PX + PB - 16}" stroke="#1a1a1a" stroke-width="3" stroke-dasharray="10 6"/>` +
          woordSvg(PX + 20, top + 50, 'TOTAAL', { font: 'vt323', maat: 66, kleur: '#1a1a1a', anker: 'start', extra: 'stroke="#1a1a1a" stroke-width="1.5"' });
      }
      const bedrag = k >= 6 ? totaal : rolBedrag(s.rng(`rol${k}`), k);
      return groot(240, top + 42, bedrag, { font: 'vt323', breedte: PB - 30, kap: 52, kleur: '#c00000', rand: null, extra: 'stroke="#c00000" stroke-width="1.5"' }) +
        `<path d="M${PX + 30},${top + 78}H${PX + PB - 30}M${PX + 30},${top + 86}H${PX + PB - 30}" stroke="#c00000" stroke-width="3"/>`;
    };
    let y = 410 + schuif, papier = '';
    for (let j = blokken.length - 1; j >= 0 && y > -20; j--) {
      const [soort, h, a] = blokken[j];
      y -= h;
      papier = blok(soort, y, a) + papier;
    }
    // Is de kop in beeld, dan is daar het begin van de bon: een gescheurde rand.
    let rand = '';
    if (y > -20) for (let x = PX; x < PX + PB; x += 20) rand += `L${x + 10},${f(y - 8)}L${x + 20},${f(y)}`;
    const papierVorm = y > -20 ? `M${PX},${f(y)}${rand}V412H${PX}Z` : `M${PX},-10H${PX + PB}V412H${PX}Z`;
    let b = `<rect ${VOL} fill="#2c3e50"/><path d="M0,${H - 20}H${W}" stroke="#22303e" stroke-width="40"/>` +
      `<path d="${papierVorm}" fill="#fdfdf6"/><rect x="${PX + PB}" y="0" width="6" height="412" fill="#1e2a36" opacity="0.6"/>` + papier;
    // De printer, met de klant ernaast.
    b += `<path d="${rond(46, 404, 388, 96, 18)}" fill="#3c4250" stroke="#22262e" stroke-width="5"/><rect x="${PX - 10}" y="400" width="${PB + 20}" height="12" rx="6" fill="#111"/>` +
      `<circle cx="402" cy="446" r="7" fill="#39e75f"/>` + woordSvg(76, 448, 'KASSA', { font: 'dejavu', maat: 18, kleur: '#9aa3b5', anker: 'start' });
    if (k >= 6) {
      b += kroket(420, 446, 0.48, { staand: true, hoek: 78, ogen: 'x', mond: 'zuur' }) + sterretjes(424, 410, k, 44);
    } else {
      const schrik = k >= 2;
      b += kroket(438, 396, 0.48, { staand: true, ogen: schrik ? 'bang' : 'blij', mond: schrik ? 'o' : 'lach', kijk: -1, armen: schrik ? 'omhoog' : null });
    }
    return svgDoc(b);
  },
};

// ── horoscoop ────────────────────────────────────────────────────────────────

const horoscoop = {
  naam: 'een horoscoop: een sterrenbeeldkaart van de kroket aan de sterrenhemel, de woorden als voorspelling; aan het eind een vallende ster',
  font: 'serif',
  alleenEmoji: true,
  tempo: { woord: 560, grap: 100, slot: 900 },
  teken(s) {
    const k = stap(s), tik = s.fase === 'woord' ? s.i * 2 + (s.t < 1 ? 1 : 0) : k;
    const defs = '<linearGradient id="nacht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140a3c"/><stop offset="1" stop-color="#4a1d78"/></linearGradient>';
    let b = `<rect ${VOL} fill="url(#nacht)"/><circle cx="240" cy="132" r="128" fill="none" stroke="#e8c25a" stroke-opacity="0.35" stroke-width="3"/>`;
    for (let j = 0; j < 12; j++) {
      const a = (j * 30 + 15) * Math.PI / 180;
      b += `<path d="M${f(240 + Math.cos(a) * 118)},${f(132 + Math.sin(a) * 118)}L${f(240 + Math.cos(a) * 140)},${f(132 + Math.sin(a) * 140)}" stroke="#e8c25a" stroke-opacity="0.4" stroke-width="3"/>`;
    }
    const st = s.rng('hemel');
    for (let j = 0; j < 44; j++) {
      const x = st() * W, y = st() * H, g = 1.2 + st() * 2.2;
      b += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(g * ((j + tik) % 5 ? 1 : 1.9))}" fill="#fff"/>`;
    }
    // De kaart met het sterrenbeeld De Kroket: een kroketvorm van sterren, met een gezichtje.
    const sb = s.rng('sterrenbeeld');
    const punten = [[204, 96], [240, 84], [276, 96], [288, 128], [276, 160], [240, 172], [204, 160], [192, 128]].map(([x, y]) => [x + (sb() - 0.5) * 14, y + (sb() - 0.5) * 14]);
    b += `<path d="${rond(166, 22, 148, 220, 14)}" fill="#2a1458" stroke="#e8c25a" stroke-width="5"/><path d="${rond(176, 32, 128, 200, 8)}" fill="none" stroke="#e8c25a" stroke-width="1.5"/>` +
      `<polygon points="${punten.map((p) => p.map(f).join(',')).join(' ')}" fill="none" stroke="#e8c25a" stroke-width="2.5"/>` +
      punten.map(([x, y], j) => ster(x, y, j % 3 ? 7 : 10, '#fff8d0', 4, 0.35)).join('') +
      '<circle cx="226" cy="122" r="4" fill="#fff8d0"/><circle cx="254" cy="122" r="4" fill="#fff8d0"/><path d="M228,140Q240,150 252,140" stroke="#fff8d0" stroke-width="2.5" fill="none"/>' +
      woordSvg(240, 214, 'DE KROKET', { font: 'serif', maat: 24, kleur: '#e8c25a' }) + ster(240, 52, 9, '#e8c25a', 5, 0.45);
    // De voorspelling; na de inslag GELUKSDAG!
    if (k < 6) {
      const dekking = s.fase === 'woord' && s.t < 1 ? f(0.3 + 0.7 * s.t) : 1;
      b += `<g opacity="${dekking}">${groot(240, 336, huidig(s), { font: 'serif', breedte: 420, kap: 96, kleur: '#ffd86b', rand: '#2a0d4f' })}</g>`;
    } else {
      b += om(240, 336, `scale(${k === 6 ? 1.3 : 1})`, groot(240, 336, 'GELUKSDAG!', { font: 'serif', breedte: 420, kap: 80, kleur: '#ffd86b', rand: '#2a0d4f' }));
    }
    // De kroket kijkt omhoog; de vallende ster komt recht op hem af.
    const raak = k >= 6;
    b += kroket(418, 428, 0.5, { staand: true, hoek: raak ? -12 : 0, ogen: raak ? 'x' : 'blij', mond: raak ? 'zuur' : 'lach', kijk: -1 });
    if (raak) b += sterretjes(418, 370, k, 50);
    if (k >= 0 && k <= 5) {
      const pos = (p) => [lerp(-10, 412, p), lerp(40, 380, p * p)];
      const p = k / 5, [x, y] = pos(p);
      const staart = [0.18, 0.12, 0.06].map((d, j) => {
        const [x0, y0] = pos(Math.max(0, p - d * 2));
        return `<path d="M${f(x0)},${f(y0)}L${f(x)},${f(y)}" stroke="#fff3b0" stroke-opacity="${0.3 + j * 0.25}" stroke-width="${8 + j * 6}" stroke-linecap="round"/>`;
      }).join('');
      b += staart + `<circle cx="${f(x)}" cy="${f(y)}" r="36" fill="#fff8c0" fill-opacity="0.35"/>` + ster(x, y, 28, '#fffbe0', 5, 0.45, 'stroke="#ffb300" stroke-width="4"');
    }
    if (k === 6) b += ster(418, 382, 70, '#fff', 10, 0.5, 'stroke="#ffb300" stroke-width="5"');
    return svgDoc(b, defs);
  },
};

// ── filmposter ───────────────────────────────────────────────────────────────

const filmposter = {
  naam: 'een dramatische filmposter met spotlights en de kroket als held, de woorden als titel; aan het eind BINNENKORT en sterren van recensenten',
  font: 'anton',
  alleenEmoji: true,
  tempo: { woord: 540, grap: 110, slot: 900 },
  teken(s) {
    const r = s.rng('film');
    const krant = kies(r, ['DE FRITUURKRANT', 'HET VETBLAD', 'SNACKBAR NIEUWS', 'DE KROKETBODE']);
    const quote = kies(r, ['VET GOED', 'KNAPPERIG', 'MEESTERLIJK', 'ZOUTER DAN OOIT']);
    const k = stap(s);
    const defs = '<radialGradient id="gloed" cx="50%" cy="46%" r="50%"><stop offset="0" stop-color="#ff7a1a" stop-opacity="0.75"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="goud" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset="0.55" stop-color="#ffb020"/><stop offset="1" stop-color="#c96a00"/></linearGradient>';
    const zwaai = s.fase === 'woord' ? (s.i % 2 ? 5 : -5) : 0;
    let b = `<rect ${VOL} fill="#0c0a14"/>` +
      `<path d="M30,500L120,-20H250Z" fill="#fff5c8" fill-opacity="0.14" transform="rotate(${zwaai} 30 500)"/>` +
      `<path d="M450,500L360,-20H230Z" fill="#fff5c8" fill-opacity="0.14" transform="rotate(${-zwaai} 450 500)"/>` +
      `<rect ${VOL} fill="url(#gloed)"/>`;
    const held = k >= 6 ? { ogen: 'zon', mond: 'grijns', armen: 'duim' } : { ogen: 'boos', mond: 'strak', armen: 'vuist' };
    b += kroket(240, 232, 0.95, { staand: true, ...held });
    b += k >= 7 ? woordSvg(240, 26, `"${quote}" - ${krant}`, { font: 'dejavu', maat: 16, kleur: '#fff' })
      : woordSvg(240, 26, 'DE KROKET GOD PRESENTEERT', { font: 'dejavu', maat: 15, kleur: '#d8c8a0' });
    if (k < 0) {
      const w = s.woorden[s.i];
      const z = s.t < 1 ? lerp(1.8, 1, uit(s.t)) : 1;
      b += `<g opacity="${s.t < 1 ? f(0.4 + 0.6 * s.t) : 1}">` + om(240, 390, `scale(${f3(z)})`, groot(240, 390, w, { font: 'anton', breedte: 440, kap: 92, kleur: 'url(#goud)', rand: '#2a0e00' })) + '</g>';
    } else {
      // De titel is nu de hele zin; erboven BINNENKORT en de sterren van de recensenten (de vijfde is een kroket).
      const zet = zetZin(s.woorden, 'anton', 440, 92, 70, 2);
      b += zinSvg(240, 392, zet, { font: 'anton', kleur: 'url(#goud)', rand: '#2a0e00', randB: Math.max(4, zet.maat * 0.12) });
      b += om(240, 66, `scale(${k === 0 ? 1.5 : 1})`, `<rect x="90" y="42" width="300" height="50" fill="#c8102e"/>` + groot(240, 67, 'BINNENKORT', { font: 'anton', breedte: 270, kap: 36, kleur: '#fff', rand: null }));
      for (let j = 0; j < Math.min(5, k); j++) {
        const x = 120 + j * 60, y = 124;
        b += j < 4 ? ster(x, y, 24, '#ffd21f', 5, 0.45, 'stroke="#7a5200" stroke-width="3"') : kroket(x, y, 0.24, { ogen: 'blij', mond: 'lach', hoek: -12 });
      }
    }
    b += woordSvg(240, 462, 'REGIE KROKET GOD   SCENARIO DE FRITUUR   MUZIEK DE VETPOT', { font: 'dejavuDun', maat: 11, kleur: '#8a8470' });
    return svgDoc(b, defs);
  },
};

// ── rechtbank ────────────────────────────────────────────────────────────────

function weegschaal(x, y) {
  return `<circle cx="${x}" cy="${y}" r="46" fill="#c9971f" stroke="#7a5a10" stroke-width="5"/>` +
    `<path d="M${x},${y - 30}V${y + 26}M${x - 16},${y + 26}H${x + 16}M${x - 30},${y - 18}H${x + 30}M${x - 30},${y - 18}L${x - 40},${y + 6}M${x - 30},${y - 18}L${x - 20},${y + 6}` +
    `M${x + 30},${y - 18}L${x + 20},${y + 6}M${x + 30},${y - 18}L${x + 40},${y + 6}" fill="none" stroke="#5a3e08" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M${x - 42},${y + 6}Q${x - 30},${y + 20} ${x - 18},${y + 6}ZM${x + 18},${y + 6}Q${x + 30},${y + 20} ${x + 42},${y + 6}Z" fill="#5a3e08"/>`;
}

// Een rechterspruik op een staande kroket rond (x,y) met schaal s: krullen bovenop en langs de zijkanten.
function pruik(x, y, s) {
  const top = y - 92 * s, krul = (cx, cy, r) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}"/>`;
  let k = '';
  for (let j = 0; j < 5; j++) k += krul(x - 34 * s + j * 17 * s, top + 6 * s, 15 * s);
  for (let j = 0; j < 4; j++) k += krul(x - 25 * s + j * 17 * s, top - 8 * s, 14 * s);
  for (const sx of [-1, 1]) for (let j = 0; j < 4; j++) k += krul(x + sx * 46 * s, top + 26 * s + j * 22 * s, 14 * s);
  return `<g fill="#f4f4f4" stroke="#8a8a8a" stroke-width="3">${k}</g>`;
}

function hamer(px, py, hoek) {
  return `<g transform="translate(${px} ${py}) rotate(${f(hoek)})"><rect x="0" y="-6" width="96" height="12" rx="5" fill="#8a4b1c" stroke="#3a1a08" stroke-width="3"/>` +
    `<rect x="82" y="-28" width="40" height="56" rx="9" fill="#a65a22" stroke="#3a1a08" stroke-width="4"/><path d="M90,-28V28M114,-28V28" stroke="#3a1a08" stroke-width="3"/></g>`;
}

const rechtbank = {
  naam: 'een rechtbank met de kroket als rechter met pruik en hamer, de woorden als vonnis; aan het eind valt de hamer: SCHULDIG',
  font: 'serif',
  alleenEmoji: true,
  tempo: { woord: 540, grap: 100, slot: 900 },
  teken(s) {
    const r = s.rng('zaak');
    const zaak = `ZAAK ${100 + Math.floor(r() * 900)}/${kies(r, ['K', 'F', 'V', 'B'])}`;
    const k = stap(s);
    let b = `<rect ${VOL} fill="#6e3f1c"/>`;
    for (let x = 0; x < W; x += 80) b += `<rect x="${x + 8}" y="0" width="64" height="250" fill="#7d4a22" stroke="#5a3215" stroke-width="4"/>`;
    b += weegschaal(240, 66) + woordSvg(24, 26, zaak, { font: 'dejavu', maat: 16, kleur: '#e8c88a', anker: 'start' });
    const gezicht = k < 3 ? { ogen: 'boos', mond: 'strak' } : k < 7 ? { ogen: 'boos', mond: 'boos' } : { ogen: 'loens', mond: 'grijns' };
    const hoek = k < 0 ? -40 + (s.fase === 'woord' && s.t < 1 ? -8 : 0) : [-58, -72, -80, 18, -10, -64, 18][k] ?? 18;
    let zaal = kroket(240, 206, 0.8, { staand: true, ...gezicht }) + pruik(240, 206, 0.8) +
      '<path d="M228,212L252,212L240,236Z" fill="#fff" stroke="#999" stroke-width="2"/>' +
      '<path d="M272,214L300,214" stroke="#2b0d03" stroke-width="5" stroke-linecap="round"/>';
    // De rechtersbank.
    zaal += `<rect x="0" y="250" width="${W}" height="230" fill="#7a4520"/><rect x="0" y="244" width="${W}" height="18" fill="#9c5a2a" stroke="#4a2510" stroke-width="3"/>` +
      `<rect x="32" y="282" width="416" height="180" fill="#62361a" stroke="#a86a3a" stroke-width="4"/>` +
      `<rect x="362" y="236" width="66" height="16" rx="5" fill="#4a2510"/>` + hamer(300, 214, hoek) +
      '<circle cx="300" cy="214" r="8" fill="#fff" stroke="#2b0d03" stroke-width="3"/>';
    const klap = k === 3 || k === 6;
    if (klap) zaal += ster(400, 240, 52, '#fff', 8, 0.42, 'stroke="#000" stroke-width="4"') + groot(410, 186, 'BAM!', { font: 'dejavu', breedte: 120, kap: 30, kleur: '#ffe600', rand: '#000' });
    zaal += woordSvg(240, 306, 'VONNIS', { font: 'serif', maat: 30, kleur: '#e8c88a' });
    if (k < 4) {
      const sch = s.fase === 'woord' ? popSchaal(s.t) : 1;
      zaal += om(240, 384, `scale(${f3(sch)})`, groot(240, 384, huidig(s), { font: 'serif', breedte: 400, kap: 84, kleur: '#fff1c9', rand: '#2a1205' }));
    } else {
      zaal += om(240, 384, `rotate(-4) scale(${k === 4 ? 1.12 : 1})`, groot(240, 384, 'SCHULDIG!', { font: 'serif', breedte: 420, kap: 88, kleur: '#ff2a2a', rand: '#fff' }));
    }
    const schok = klap ? 10 : k === 4 || k === 7 ? -5 : 0;
    b += `<g transform="translate(${schok} ${-schok * 0.4})">${zaal}</g>`;
    return svgDoc(b);
  },
};

// ── De lijst en de film ──────────────────────────────────────────────────────

const FORMATS = Object.freeze({ weerbericht, chat, match, tvshop, scorebord, wanted, kassabon, horoscoop, filmposter, rechtbank });

// De film van een format: een emojifilm (formaat 'emoji') van memeFilm met de definitie van het format.
// Het toeval gaat mee in het zaad, zoals bij een stijl in lib/scenebeeld.js. Een onbekend format wordt
// het weerbericht (zoals memeFilm een onbekend genre WordArt maakt).
function formatFilm({ format, woorden, zaad = '', toeval = '' } = {}) {
  const sleutel = Object.hasOwn(FORMATS, format) ? format : 'weerbericht';
  const z = toeval ? `${zaad}|${toeval}` : String(zaad);
  return memeFilm({ genre: sleutel, definitie: FORMATS[sleutel], woorden, zaad: z, formaat: 'emoji' });
}

module.exports = { FORMATS, formatFilm, pas };
