// ── Fluent-figuren: een emoji-teken als SVG-fragment ─────────────────────────
//
// De regisseur van de Emojigieterij kiest figuren bij emoji-tekens (🔥, 💸, 👨‍💼…). Deze module zoekt
// bij zo'n teken de platte Microsoft Fluent Emoji (MIT, zie assets/fluent/LICENSE) en geeft er een
// geneste <svg> van terug die in een scène past. Puur op bestanden: geen netwerk, geen klok.
// De index wordt bij het eerste gebruik één keer gelezen, de SVG's lui met een kleine cache. Ontbreekt
// assets/fluent (of is de index onleesbaar), dan één waarschuwing en geen enkele figuur: de regie valt
// dan terug op scènes zonder figuren, en de rest van de bot start gewoon.

'use strict';

const fs = require('fs');
const path = require('path');

const MAP = path.join(__dirname, '..', 'assets', 'fluent');
let _index = null;
function index() {
  if (_index) return _index;
  try {
    _index = JSON.parse(fs.readFileSync(path.join(MAP, 'index.json'), 'utf8'));
  } catch (err) {
    console.warn(`⚠️ Fluent-figuren niet geladen (${err.code || err.message}): de emoji krijgen geen figuren.`);
    _index = {};
  }
  return _index;
}
const CACHE = new Map();
const CACHE_MAX = 200;

// Codepunten in kleine hex met '-', zonder FE0F (variatiekiezer) en zonder huidtint 1F3FB-1F3FF.
// ZWJ (200d) blijft staan: 👨‍💼 is 1f468-200d-1f4bc.
function sleutelVan(teken) {
  if (typeof teken !== 'string') return '';
  return Array.from(teken)
    .map((c) => c.codePointAt(0))
    .filter((cp) => cp !== 0xfe0f && !(cp >= 0x1f3fb && cp <= 0x1f3ff))
    .map((cp) => cp.toString(16))
    .join('-');
}

function heeftFiguur(teken) {
  const k = sleutelVan(teken);
  return k !== '' && Object.prototype.hasOwnProperty.call(index(), k);
}

function figuurInfo(teken) {
  const k = sleutelVan(teken);
  if (!heeftFiguur(teken)) return null;
  return { naam: index()[k].naam, groep: index()[k].groep };
}

function leesSvg(sleutel) {
  if (!Object.prototype.hasOwnProperty.call(index(), sleutel)) return null;
  if (CACHE.has(sleutel)) return CACHE.get(sleutel);
  let svg = null;
  try { svg = fs.readFileSync(path.join(MAP, `${sleutel}.svg`), 'utf8'); } catch { svg = null; }
  if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(sleutel, svg);
  return svg;
}

// Alle id's krijgen een voorvoegsel, en elke verwijzing ernaar ook: url(#x) (ook in style en met
// aanhalingstekens of spaties), href="#x" en xlink:href="#x".
function prefixIds(svg, voor) {
  const ids = new Set();
  for (const m of svg.matchAll(/\sid\s*=\s*(["'])([^"']*)\1/g)) ids.add(m[2]);
  if (!ids.size) return svg;
  const nieuw = (id) => (ids.has(id) ? voor + id : id);
  return svg
    .replace(/(\sid\s*=\s*)(["'])([^"']*)\2/g, (_, a, q, id) => `${a}${q}${nieuw(id)}${q}`)
    .replace(/url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g, (_, q, id) => `url(${q}#${nieuw(id)}${q})`)
    .replace(/(href\s*=\s*)(["'])#([^"']*)\2/g, (_, a, q, id) => `${a}${q}#${nieuw(id)}${q}`);
}

function getal(n) { return Number.isFinite(n) ? +n.toFixed(2) : 0; }

// Een geneste <svg> op (x, y) met breedte en hoogte `maat`. Met `hoek` (graden) wordt hij om het
// midden gedraaid, in een <g>. `id` is het voorvoegsel voor de id's, zodat twee figuren in één
// document elkaar niet in de weg zitten. Onbekend teken -> null.
function figuurSvg(teken, opties) {
  const { x = 0, y = 0, maat = 32, hoek = 0, id = 'f' } = (opties && typeof opties === 'object') ? opties : {};
  if (!heeftFiguur(teken)) return null;
  const bron = leesSvg(sleutelVan(teken));
  if (!bron) return null;
  const open = bron.match(/<svg\b[^>]*>/i);
  const dicht = bron.lastIndexOf('</svg>');
  if (!open || dicht < 0) return null;
  const vb = (open[0].match(/viewBox\s*=\s*["']([^"']+)["']/i) || [])[1] || '0 0 32 32';
  // De root heeft fill="none"; zonder dat worden vormen zonder eigen fill zwart. Neem het over.
  const fill = (open[0].match(/\sfill\s*=\s*["']([^"']*)["']/i) || [])[1];
  const fillAttr = fill && /^[#\w(),.% -]+$/.test(fill) ? ` fill="${fill}"` : '';
  const voor = `${String(id).replace(/[^A-Za-z0-9_-]/g, '')}_`;
  const binnen = prefixIds(bron.slice(open.index + open[0].length, dicht), voor);
  const [px, py, m] = [getal(x), getal(y), getal(maat)];
  const svg = `<svg x="${px}" y="${py}" width="${m}" height="${m}" viewBox="${vb}"${fillAttr}>${binnen}</svg>`;
  if (!hoek) return svg;
  return `<g transform="rotate(${getal(hoek)} ${getal(px + m / 2)} ${getal(py + m / 2)})">${svg}</g>`;
}

module.exports = {
  heeftFiguur, figuurSvg, sleutelVan, figuurInfo,
  get ALLE_SLEUTELS() { return Object.keys(index()); },
  _leesSvg: leesSvg, _prefixIds: prefixIds, // voor de tests
};
