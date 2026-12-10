// ── Emojigieterij: een zin in heet vet gieten ────────────────────────────────
//
// Een lid typt `/kroketgod emoji <zin>` en de Kroket God giet die zin in een bewegende Slack-emoji
// (128×128 GIF). Deze module is het pure deel: de zin toetsen (opmaak, tekens, lengte, namen van
// leden), een emojinaam voorstellen, het genre kiezen, de lijst voorstellen bijhouden en de vaste
// teksten van de Kroket God. Het tekenen zelf doet lib/memebeeld.js; het boeken, R2 en Slack staan
// in index.js. Zie docs/superpowers/specs/2026-12-10-emojigieterij-design.md.
//
// Puur: geen I/O, geen klok, geen Math.random — de aanroeper geeft tijd en id's mee.

'use strict';

const KOSTEN = 3;
const MAX_WOORDEN = 6;
const MAX_TEKENS = 40;
const MAX_WOORDLENGTE = 14;
const MAX_NAAM = 20;
const EMOJI_MAX_BYTES = 125_000;
const MAX_VOORSTELLEN = 60;
const MAX_GENRES = 12;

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

// Kleine letters, accenten weg, alles behalve letters en cijfers wordt een spatie.
function normaliseer(tekst) {
  return String(tekst || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// FNV-hash van een tekst, voor een vaste (niet willekeurige) keuze bij gelijkspel.
function hash(tekst) {
  let s = 2166136261;
  for (const c of String(tekst)) s = Math.imul(s ^ c.codePointAt(0), 16777619) >>> 0;
  return s;
}

// Alle naamdelen van een lid die niet in een zin mogen: voornaam, elk deel van de naam (zonder
// tussenvoegsels en stopwoorden), de hele naam en de hele bijnaam.
function naamdelen(lid, negeer) {
  const delen = new Set();
  const voeg = (d) => { if (d) delen.add(d); };
  voeg(normaliseer(lid && lid.voornaam));
  const naam = normaliseer(lid && lid.naam);
  voeg(naam);
  for (const w of naam.split(' ')) {
    if (w && !TUSSENVOEGSELS.has(w) && !negeer.has(w)) voeg(w);
  }
  voeg(normaliseer(lid && lid.bijnaam));
  return delen;
}

function bevatLedennaam(zin, leden, negeer) {
  const hooi = ` ${normaliseer(zin)} `;
  const neg = negeer || new Set();
  for (const lid of Object.values(leden || {})) {
    for (const deel of naamdelen(lid, neg)) {
      if (hooi.includes(` ${deel} `)) return true;
    }
  }
  return false;
}

function toetsZin(ruw, { leden = {}, negeer = new Set() } = {}) {
  const zin = String(ruw == null ? '' : ruw).replace(/\s+/g, ' ').trim();
  if (!zin) return { ok: false, reden: 'leeg' };
  if (/<[^>]*>/.test(zin) || /:[\p{L}\p{N}_+-]+:/u.test(zin)) return { ok: false, reden: 'opmaak' };
  if (!/^[\p{L}\p{N} :!?'.,-]+$/u.test(zin)) return { ok: false, reden: 'tekens' };
  const woorden = zin.split(' ');
  if (woorden.length > MAX_WOORDEN) return { ok: false, reden: 'te_veel_woorden' };
  if (zin.length > MAX_TEKENS) return { ok: false, reden: 'te_lang' };
  if (woorden.some((w) => w.length > MAX_WOORDLENGTE)) return { ok: false, reden: 'woord_te_lang' };
  if (bevatLedennaam(zin, leden, negeer)) return { ok: false, reden: 'naam' };
  return { ok: true, zin, woorden };
}

function stelNaamVoor(woorden, bezet) {
  const schoon = (woorden || []).map((w) => normaliseer(w).replace(/ /g, ''));
  let basis = schoon.join('');
  if (basis.length > MAX_NAAM) {
    const zonder = schoon.filter((w) => w && !VULWOORDEN.has(w)).join('');
    if (zonder) basis = zonder;
  }
  basis = basis.slice(0, MAX_NAAM) || 'emoji';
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

module.exports = {
  KOSTEN, MAX_WOORDEN, MAX_TEKENS, MAX_WOORDLENGTE, MAX_NAAM, EMOJI_MAX_BYTES, GENRE_WOORDEN,
  toetsZin, bevatLedennaam, stelNaamVoor, kiesGenre,
};
