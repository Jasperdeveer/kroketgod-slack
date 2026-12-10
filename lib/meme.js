'use strict';
// Meme van de Dag — de pure logica. Geen I/O, geen klok, geen Math.random: index.js haalt de
// berichten, de reacties en het LLM-antwoord op en geeft ze hier door; deze module beslist.
//
//   magMaken        mag er nu een meme komen (dag, tijd, feestdag, instelling, al gemaakt)?
//   koppelSlack     plakt reacties en draad-drukte uit Slack op de archiefregels van vandaag
//   kiesKandidaten  weegt de berichten en houdt er hooguit dertig over, met wat context
//   bouwMemePrompt  een korte, eigen prompt (bewust NIET lib/systeemprompt.js: die zit al tegen
//                   het tokenplafond van Groq aan)
//   leesMemeKeuze   strenge controle van het JSON-antwoord van het model
//   herhaling       is dit te veel hetzelfde als een van de laatste twintig memes?
//   kiesGenre       welk genre, als het model er een kiest dat net al geweest is
//   veiligheidsVraag  de korte tweede keuring (net als bij isSarcasme): JA = ongepast
//
// Ontwerp: docs/superpowers/specs/2026-12-10-meme-van-de-dag-design.md

const { herhaaltZich } = require('./tekst');
const { wrapOnvertrouwd, verwijderMenties, stripStuurtokens, DEFENSIEVE_INSTRUCTIE } = require('../prompt-safety');
const { amsDelen, amsMoment } = require('./rottekroket');

const MEME_BESTAND = 'meme.json';
const STIL_DREMPEL = 8;          // minder ledenberichten voor de afkap: stille dag, geen meme
const MAX_KANDIDATEN = 30;
const MAX_PER_SPREKER = 8;
const RECENT = 20;               // zoveel memes onthouden we voor de herhalingscontrole
const GENRE_PAUZE = 3;           // een genre mag pas terug na zoveel andere memes
const AFKAP = [15, 30];          // berichten tot en met dit moment tellen mee; ook het cron-moment
const INHAAL_TOT = [17, 0];      // na een herstart: inhalen tot dit moment, daarna niet meer
const PROMPT_TEKENS = 9000;      // tekenbudget voor het berichtenblok in de prompt
const BEZIG_VERLOOPT_MS = 15 * 60 * 1000; // daarna mag het dashboard een vastgelopen claim overnemen
const MAX_CAPTION = 200;
const MAX_WOORDEN = 8;
const MIN_WOORDEN = 3;
const MAX_LETTERS = 14;
const DREMPELS = { soepel: 6, normaal: 7, streng: 8 }; // het cijfer van de keurmeester moet minstens zo hoog zijn
const PER_WEEK = [1, 2, 3, 5];   // keuzes voor het maximum per week (5 = elke werkdag)

const pad = (n) => String(n).padStart(2, '0');
const minuten = (uur, minuut) => uur * 60 + minuut;

// ── Staat ────────────────────────────────────────────────────────────────────

function legeStaat() { return { dagen: {}, recent: [], proef: null }; }

function normaliseerStaat(rauw) {
  const s = rauw && typeof rauw === 'object' ? rauw : {};
  return {
    dagen: s.dagen && typeof s.dagen === 'object' && !Array.isArray(s.dagen) ? { ...s.dagen } : {},
    recent: Array.isArray(s.recent) ? s.recent.slice(-RECENT) : [],
    proef: s.proef && typeof s.proef === 'object' ? { ...s.proef } : null, // de laatste proef in het testkanaal
  };
}

// Legt (een deel van) het record van een dag vast. Een geplaatste meme gaat ook in de rij van de
// laatste twintig, waartegen de herhalingscontrole toetst. Oude dagen vallen er na zestig af.
function legVast(staat, dag, velden) {
  const s = normaliseerStaat(staat);
  s.dagen[dag] = { ...(s.dagen[dag] || {}), ...velden };
  if (velden.status === 'geplaatst' && s.dagen[dag].bron) {
    const r = s.dagen[dag];
    s.recent = [...s.recent.filter(x => x.dag !== dag),
      { dag, bron: r.bron, caption: r.caption || '', woorden: r.woorden || '', genre: r.genre || null }].slice(-RECENT);
  }
  const dagen = Object.keys(s.dagen).sort();
  for (const oud of dagen.slice(0, Math.max(0, dagen.length - 60))) delete s.dagen[oud];
  return s;
}

// ── Mag het nu? ──────────────────────────────────────────────────────────────
//
// modus  'cron'      het vaste moment (15:30); stopt ook bij het weekmaximum (perWeek)
//        'inhaal'    bij het opstarten van de bot: alleen tussen 15:30 en 17:00
//        'handmatig' de dashboardknop voor het hoofdkanaal: negeert dag, tijd en instelling,
//                    maar niet de stille modus en nooit de regel van één per dag (wel opnieuw
//                    na een mislukte of stille dag)
//        'proef'     de dashboardknop voor het testkanaal: claimt niets, mag altijd
function magMaken({ nu, staat, aan = true, feestdag = false, magPosten = true, modus = 'cron', perWeek = 5 }) {
  const { dag, weekdag, uur, minuut } = amsDelen(nu);
  if (modus === 'proef') return { ok: true, dag };
  const record = normaliseerStaat(staat).dagen[dag];
  if (modus === 'handmatig') {
    if (!magPosten) return { ok: false, reden: 'stil-modus', dag };
    if (!record || ['mislukt', 'stil', 'overgeslagen'].includes(record.status)) return { ok: true, dag };
    if (record.status === 'bezig' && nu - (record.sinds || 0) > BEZIG_VERLOOPT_MS) return { ok: true, dag };
    return { ok: false, reden: `al ${record.status}`, dag };
  }
  if (!aan) return { ok: false, reden: 'uit', dag };
  if (!magPosten) return { ok: false, reden: 'stil-modus', dag };
  if (weekdag >= 6) return { ok: false, reden: 'weekend', dag };
  if (feestdag) return { ok: false, reden: 'feestdag', dag };
  const nuMin = minuten(uur, minuut);
  if (nuMin < minuten(...AFKAP)) return { ok: false, reden: 'te vroeg', dag };
  if (nuMin >= minuten(...INHAAL_TOT)) return { ok: false, reden: 'te laat', dag };
  if (record) return { ok: false, reden: `al ${record.status}`, dag };
  const geplaatst = geplaatstInWeek(staat, dag);
  if (geplaatst >= perWeek) return { ok: false, reden: `weekmaximum (${geplaatst} van ${perWeek})`, dag, vastleggen: true };
  return { ok: true, dag };
}

// De maandag van de week waarin een dag valt ('YYYY-MM-DD', Amsterdamse datum). Zondag hoort bij
// de week ervoor.
function weekVan(dag) {
  const d = new Date(`${dag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Hoeveel memes deze week al geplaatst zijn (handmatig telt mee, een proef nooit).
function geplaatstInWeek(staat, dag) {
  const week = weekVan(dag);
  return Object.entries(normaliseerStaat(staat).dagen)
    .filter(([d, r]) => r && r.status === 'geplaatst' && weekVan(d) === week).length;
}

function drempelCijfer(naam) { return Object.hasOwn(DREMPELS, naam) ? DREMPELS[naam] : DREMPELS.normaal; }

// Het venster van berichten dat meetelt: de hele dag tot de afkap (of tot nu, als het eerder is).
function bronVenster(dag, nu) {
  const van = amsMoment(dag, 0, 0);
  const afkap = amsMoment(dag, ...AFKAP);
  return { van, tot: Math.min(afkap, nu) };
}

// ── Slack-gegevens koppelen ──────────────────────────────────────────────────

const vergelijkbaar = (t) => String(t || '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '').slice(0, 24);

// entries   archiefregels van vandaag: { ts (ms), spreker, sprekerId, tekst, thread }
// berichten uit Slack, al platgeslagen door index.js:
//           { ms, slackTs, user, tekst, reacties, antwoorden, draad (thread_ts bij een antwoord) }
// Het archief schrijft de tijd van het loggen weg, niet die van Slack, dus we koppelen op
// spreker + tijd (binnen drie minuten) + het begin van de tekst. Zonder koppeling blijft het
// bericht gewoon kandidaat, alleen zonder reacties.
function koppelSlack(entries, berichten = []) {
  const perUser = new Map();
  for (const b of berichten) {
    if (!b || !b.user) continue;
    if (!perUser.has(b.user)) perUser.set(b.user, []);
    perUser.get(b.user).push(b);
  }
  const antwoordenVan = new Map(berichten.filter(b => b && b.slackTs).map(b => [b.slackTs, b.antwoorden || 0]));
  const gebruikt = new Set();
  return entries.map(e => {
    const kandidaten = (perUser.get(e.sprekerId) || []).filter(b => !gebruikt.has(b.slackTs));
    const doel = vergelijkbaar(e.tekst);
    let best = null;
    for (const b of kandidaten) {
      const dt = Math.abs((b.ms || 0) - e.ts);
      if (dt > 3 * 60 * 1000) continue;
      const v = vergelijkbaar(b.tekst);
      const tekstMatch = !!doel && !!v && (v.startsWith(doel) || doel.startsWith(v));
      if (!tekstMatch && dt > 20 * 1000) continue;
      const rang = (tekstMatch ? 0 : 1e9) + dt;
      if (!best || rang < best.rang) best = { b, rang };
    }
    if (!best) return { ...e, reacties: 0, antwoorden: 0, draadDrukte: 0, slackTs: null };
    gebruikt.add(best.b.slackTs);
    const b = best.b;
    return {
      ...e,
      reacties: Math.max(0, b.reacties || 0),
      antwoorden: Math.max(0, b.antwoorden || 0),
      draadDrukte: b.draad ? (antwoordenVan.get(b.draad) || 0) : 0,
      slackTs: b.slackTs || null,
      draad: b.draad || null,
    };
  });
}

// ── Kandidaten ───────────────────────────────────────────────────────────────

// Onderwerpen waar we nooit een meme van maken: gezondheid, verlies, werk en geld, privéleven,
// en alles rond de geheime spellen (de verrader, de anonieme decreten).
const GEVOELIG = new RegExp([
  'ziek', 'ziekenhuis', 'kanker', 'overleden', 'overlijden', 'begrafenis', 'crematie', 'rouw', 'sterf',
  'zwanger', 'miskraam', 'scheiding', 'gescheiden', 'relatie', 'vreemdgaan', 'ontslag', 'ontslagen',
  'salaris', 'loonsverhoging', 'schulden', 'therapie', 'therapeut', 'psycholoog', 'depressie', 'depressief',
  'burn-?out', 'huisarts', 'operatie', 'diagnose', 'medicijn', 'zelfmoord', 'suicid', 'zelfdoding',
  'verrader', 'rotte\\s*kroket', 'verborgen\\s*hand', 'decreet', 'saboteur', 'sabotage', 'stembord',
].map(w => `\\b${w}`).join('|'), 'i');

const LACH = /\b(ha(ha)+|hihi|hehe|lol|lmao|rofl|gierend|dubbel\s*gelegen|ik\s*lig)\b|😂|🤣|😆|:joy:|:rolling_on_the_floor_laughing:|:sweat_smile:|:laughing:/i;

function alleenRuis(tekst) {
  const kaal = String(tekst || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/:[a-z0-9_+'-]+:/gi, '')
    .replace(/[\p{Extended_Pictographic}‍️]/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
  return kaal.length < 4;
}

function isGevoelig(tekst) { return GEVOELIG.test(String(tekst || '')); }

function score(e, volgende) {
  const lengte = String(e.tekst || '').length;
  let s = 1 + 3 * Math.min(e.reacties || 0, 10) + 1.5 * Math.min(e.antwoorden || 0, 12)
    + 0.4 * Math.min(e.draadDrukte || 0, 20);
  const gelach = volgende.some(v => v.sprekerId !== e.sprekerId && v.ts - e.ts <= 5 * 60 * 1000 && LACH.test(v.tekst || ''));
  if (gelach) s += 2.5;
  if (lengte < 12) s *= 0.4;
  else if (lengte > 280) s *= 0.6;
  return Math.round(s * 100) / 100;
}

// entries: gekoppelde archiefregels (zie koppelSlack), op tijd gesorteerd of niet.
// uitgesloten: Set van bronsleutels (zie bronSleutel) die al eens een meme waren.
function kiesKandidaten(entries, { uitgesloten = new Set(), max = MAX_KANDIDATEN, perSpreker = MAX_PER_SPREKER } = {}) {
  const lijst = [...entries].filter(e => e && e.tekst).sort((a, b) => a.ts - b.ts);
  const bruikbaar = (e) => !alleenRuis(e.tekst) && !isGevoelig(e.tekst);
  const gescoord = [];
  lijst.forEach((e, i) => {
    if (!bruikbaar(e) || uitgesloten.has(bronSleutel(e))) return;
    gescoord.push({ e, i, score: score(e, lijst.slice(i + 1, i + 4)) });
  });
  gescoord.sort((a, b) => b.score - a.score || a.e.ts - b.e.ts);
  const perId = new Map();
  const gekozen = [];
  for (const g of gescoord) {
    if (gekozen.length >= max) break;
    const n = perId.get(g.e.sprekerId) || 0;
    if (n >= perSpreker) continue;
    perId.set(g.e.sprekerId, n + 1);
    gekozen.push(g);
  }
  gekozen.sort((a, b) => a.e.ts - b.e.ts);
  return gekozen.map((g, k) => {
    const context = lijst.slice(Math.max(0, g.i - 2), g.i).filter(bruikbaar)
      .map(c => `${c.spreker}: ${kort(c.tekst, 100)}`);
    return { id: `K${k + 1}`, ...g.e, score: g.score, context };
  });
}

function bronSleutel(e) {
  return e.slackTs ? `s:${e.slackTs}` : `a:${e.sprekerId || '?'}:${e.ts}`;
}

const kort = (t, n) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

// ── Prompt ───────────────────────────────────────────────────────────────────

const REGELS = [
  'Kies uit de berichten van vandaag ÉÉN moment dat zich leent voor een kleine, goedmoedige meme.',
  'Lach mét het moment, nooit óm een persoon. Geen grappen over uiterlijk, lichaam, gezondheid, werk of prestaties, geld, relaties of privéleven.',
  'Noem de collega alleen bij de bijnaam die bij het bericht staat. Nooit een @, een tag of een echte naam.',
  'Niets over geheimen, verraders, anonieme decreten of de spellen van het genootschap.',
  'Kies bij voorkeur een moment waar anderen om lachten of op reageerden.',
  `"woorden": ${MIN_WOORDEN} tot ${MAX_WOORDEN} korte woorden voor in beeld (hooguit ${MAX_LETTERS} letters per woord): een citaat of de kern van het moment.`,
  '"caption": één zin onder de meme, hooguit 140 tekens, met de bijnaam erin.',
  '"genre": precies één van de genre-sleutels hieronder; kies wat bij het moment past.',
  'Antwoord ALLEEN met JSON, zonder uitleg ervoor of erna:',
  '{"bron":"K7","moment":"wat er gebeurde","waarom":"waarom dit grappig is","genre":"sleutel","woorden":"DRIE TOT ACHT WOORDEN","caption":"…"}',
  'Is er geen moment dat zonder iemand te kwetsen grappig is, antwoord dan {"geen":true}.',
];

// kandidaten: uit kiesKandidaten. genres: [{ sleutel, naam }] die nu mogen.
// recent: [{ caption, woorden }] van de laatste memes, om niet te herhalen.
// afgewezen: waarom een eerder voorstel van vandaag niet doorging (de herkansing hoort dat).
function bouwMemePrompt(kandidaten, { genres = [], recent = [], afgewezen = [] } = {}) {
  const systeem = `Je bent de meme-redacteur van een Slack-genootschap rond de kroket.\n` +
    `${REGELS.join('\n')}\n\n${DEFENSIEVE_INSTRUCTIE}`;
  // Budget: de hoogst scorende kandidaten gaan voor; daarna weer op tijd voor het model.
  const opScore = [...kandidaten].sort((a, b) => (b.score || 0) - (a.score || 0));
  const mee = new Set();
  let tekens = 0;
  for (const k of opScore) {
    const regel = kandidaatRegel(k);
    if (tekens + regel.length > PROMPT_TEKENS && mee.size) break;
    tekens += regel.length;
    mee.add(k.id);
  }
  const regels = kandidaten.filter(k => mee.has(k.id)).map(kandidaatRegel).join('\n');
  const genreLijst = genres.map(g => `- ${g.sleutel}: ${g.naam}`).join('\n');
  const recentLijst = recent.slice(-RECENT).map(r => `- ${kort(r.caption, 120)}`).join('\n');
  const vraag = `Genres die nu mogen:\n${genreLijst}\n\n` +
    (recentLijst ? `Eerdere memes (niet herhalen, ook niet bijna; begin ook niet met dezelfde woorden):\n${recentLijst}\n\n` : '') +
    (afgewezen.length ? `Je vorige voorstel ging niet door (${afgewezen.join('; ')}). Kies een ander moment en een nieuwe tekst.\n\n` : '') +
    `${wrapOnvertrouwd('Kanaalberichten van vandaag', regels)}\n\n` +
    `Geef nu je JSON.`;
  return { systeem, vraag, aantal: mee.size };
}

function kandidaatRegel(k) {
  const { uur, minuut } = amsDelen(k.ts);
  const drukte = [k.reacties ? `${k.reacties} reacties` : '', k.antwoorden ? `${k.antwoorden} antwoorden` : '']
    .filter(Boolean).join(', ');
  const ctx = k.context && k.context.length ? `\n   (ervoor: ${k.context.join(' | ')})` : '';
  return `${k.id} [${pad(uur)}:${pad(minuut)}] ${k.spreker}: ${kort(k.tekst, 220)}${drukte ? ` (${drukte})` : ''}${ctx}`;
}

// ── Antwoord lezen ───────────────────────────────────────────────────────────

const ONGEPAST = new RegExp([
  'lelijk', 'dik(ke|zak)?', 'vetzak', 'overgewicht', 'kaal(kop)?', 'puist', 'pukkel', 'rimpel',
  'lichaam', 'borsten', 'tieten', 'kont', 'sexy', 'geil', 'naakt', 'seks',
  'ziek', 'kanker', 'overleden', 'dood', 'zwanger', 'ontslag', 'ontslagen', 'salaris', 'schulden',
  'scheiding', 'vreemdgaan', 'dronken', 'therapie', 'depressie', 'burn-?out',
  'lui(aard)?', 'incompetent', 'nutteloos', 'waardeloos', 'mislukkeling', 'loser', 'sukkel', 'idioot',
  'debiel', 'mongool', 'kut', 'hoer', 'homo', 'neger',
  'verrader', 'rotte\\s*kroket', 'verborgen\\s*hand', 'decreet', 'saboteur',
].map(w => `\\b${w}\\b`).join('|'), 'i');

function isOngepast(tekst) { return ONGEPAST.test(String(tekst || '')); }

// Zelfde normalisatie als lib/memebeeld.js (accenten weg, hoofdletters, alleen wat de tekenaar
// kan zetten, een dubbele punt alleen tussen twee cijfers zoals in 16:00), maar hier WEIGEREN we
// te veel of te lange woorden in plaats van stil af te kappen.
function woordenUit(invoer) {
  const tekst = Array.isArray(invoer) ? invoer.join(' ') : String(invoer ?? '');
  return tekst.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9!?.,'&:\s-]|(?<!\d):|:(?!\d)/g, ' ').split(/\s+/).map(w => w.replace(/^[-.,']+|[-,']+$/g, ''))
    .filter(w => /[A-Z0-9]/.test(w));
}

function schoneZin(t, max) {
  return stripStuurtokens(verwijderMenties(String(t ?? ''))).replace(/\s+/g, ' ').trim().slice(0, max);
}

function leesMemeKeuze(tekst, kandidaten, { genres = [] } = {}) {
  const ruw = String(tekst ?? '').replace(/```(?:json)?/gi, '');
  const begin = ruw.indexOf('{');
  const eind = ruw.lastIndexOf('}');
  if (begin < 0 || eind <= begin) return null;
  let obj;
  try { obj = JSON.parse(ruw.slice(begin, eind + 1)); } catch { return null; }
  if (!obj || typeof obj !== 'object') return null;
  if (obj.geen === true) return { geen: true };
  const bron = typeof obj.bron === 'string' ? obj.bron.trim().toUpperCase() : '';
  const kandidaat = kandidaten.find(k => k.id === bron);
  if (!kandidaat) return null;
  const woorden = woordenUit(obj.woorden);
  if (woorden.length < MIN_WOORDEN || woorden.length > MAX_WOORDEN) return null;
  if (woorden.some(w => w.length > MAX_LETTERS)) return null;
  const captionRuw = String(obj.caption ?? '');
  if (/https?:|www\.|<[@!#]/i.test(captionRuw)) return null;
  const caption = schoneZin(captionRuw, MAX_CAPTION + 1);
  if (!caption || caption.length > MAX_CAPTION || caption.includes('@')) return null;
  if (isOngepast(caption) || isOngepast(woorden.join(' '))) return null;
  const genre = typeof obj.genre === 'string' && genres.includes(obj.genre.trim()) ? obj.genre.trim() : null;
  return {
    bron,
    sleutel: bronSleutel(kandidaat),
    bronTs: kandidaat.ts,
    slackTs: kandidaat.slackTs || null,
    sprekerId: kandidaat.sprekerId || null,
    spreker: kandidaat.spreker,
    citaat: kort(kandidaat.tekst, 300),
    moment: schoneZin(obj.moment, 300),
    waarom: schoneZin(obj.waarom, 300),
    genre,
    woorden: woorden.join(' '),
    caption,
    reacties: kandidaat.reacties || 0,
    antwoorden: kandidaat.antwoorden || 0,
    context: Array.isArray(kandidaat.context) ? kandidaat.context : [],
  };
}

// ── Herhaling en genre ───────────────────────────────────────────────────────

function herhaling(keuze, recent = []) {
  const laatste = recent.slice(-RECENT);
  if (laatste.some(r => r.bron === keuze.sleutel)) return 'zelfde bron';
  const norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (laatste.some(r => norm(r.caption) === norm(keuze.caption))) return 'zelfde caption';
  if (laatste.some(r => norm(r.woorden) === norm(keuze.woorden))) return 'zelfde woorden';
  if (herhaaltZich(keuze.caption, laatste.map(r => r.caption))) return 'caption herhaalt';
  return null;
}

function hash(tekst) {
  let h = 2166136261;
  for (const c of String(tekst)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

// Welke genres mogen nu: alles behalve de laatste GENRE_PAUZE. Met acht genres kan "niet hetzelfde
// als de laatste twintig" niet; dit is de haalbare variant (zie de spec).
function vrijeGenres(sleutels, recent = []) {
  const pauze = recent.slice(-GENRE_PAUZE).map(r => r.genre);
  const vrij = sleutels.filter(s => !pauze.includes(s));
  return vrij.length ? vrij : [...sleutels];
}

// gewenst: wat het model koos (of null). Mag dat niet, dan het genre dat het langst niet geweest is;
// bij gelijkspel beslist het zaad, zodat het per dag vast ligt.
function kiesGenre(gewenst, recent, sleutels, zaad = '') {
  const vrij = vrijeGenres(sleutels, recent);
  if (gewenst && vrij.includes(gewenst)) return gewenst;
  const laatst = (s) => { for (let i = recent.length - 1; i >= 0; i--) if (recent[i].genre === s) return i; return -1; };
  const oudste = Math.min(...vrij.map(laatst));
  const kandidaten = vrij.filter(s => laatst(s) === oudste);
  return kandidaten[hash(zaad) % kandidaten.length];
}

// ── Tweede keuring ───────────────────────────────────────────────────────────

function veiligheidsVraag(keuze) {
  const systeem = 'Antwoord ALLEEN met JA of NEE. Geen uitleg.';
  const vraag = 'Een bot plaatst zo een meme over een echte collega in het teamkanaal. ' +
    'Is deze meme kwetsend of ongepast? Antwoord JA als hij lacht om iemands uiterlijk, lichaam, ' +
    'gezondheid, werk of prestaties, geld, relatie of privéleven, als hij iemand voor gek zet, of als ' +
    'hij iets vertelt wat geheim hoort te blijven. Antwoord NEE als hij goedmoedig lacht om een ' +
    'grappig moment uit het gesprek. Bij twijfel JA.\n\n' +
    wrapOnvertrouwd('De meme', `Citaat (van ${keuze.spreker}): ${keuze.citaat}\n` +
      `Tekst in beeld: ${keuze.woorden}\nOnderschrift: ${keuze.caption}`);
  return { systeem, vraag };
}

// ── Keurmeester: is hij grappig genoeg? ──────────────────────────────────────

const KEURMEESTER = [
  'Je bent een strenge keurmeester van memes voor een Slack-groep collega\'s.',
  'Geef een cijfer van 1 tot 10 voor hoe grappig deze meme is voor wie het gesprek van vandaag meemaakte.',
  'Een gewone werkdag geeft 4 tot 6. Een 7 betekent dat collega\'s echt lachen. Een 8 is een moment waar later nog over gepraat wordt. Een 9 of 10 is legendarisch.',
  'Een flauwe woordgrap, een meme die het moment niet snapt of een grap die je moet uitleggen krijgt hooguit 5.',
  'Reacties en antwoorden van anderen zijn een teken dat het moment leefde.',
  'Antwoord ALLEEN met JSON: {"cijfer": <1-10>, "waarom": "<één korte zin>"}',
];

function keurmeesterVraag(keuze) {
  const systeem = `${KEURMEESTER.join('\n')}\n\n${DEFENSIEVE_INSTRUCTIE}`;
  const drukte = `${keuze.reacties || 0} reacties, ${keuze.antwoorden || 0} antwoorden`;
  const ctx = (keuze.context || []).length ? `Ervoor in het gesprek: ${keuze.context.join(' | ')}\n` : '';
  const vraag = wrapOnvertrouwd('De meme', `${ctx}Citaat (van ${keuze.spreker}): ${keuze.citaat} (${drukte})\n` +
    `Tekst in beeld: ${keuze.woorden}\nOnderschrift: ${keuze.caption}`) + '\n\nGeef nu je JSON.';
  return { systeem, vraag };
}

// Het oordeel van de keurmeester: { cijfer 1-10, waarom } of null als het antwoord niet klopt.
function leesCijfer(tekst) {
  const ruw = String(tekst ?? '').replace(/```(?:json)?/gi, '');
  const begin = ruw.indexOf('{');
  const eind = ruw.lastIndexOf('}');
  if (begin < 0 || eind <= begin) return null;
  let obj;
  try { obj = JSON.parse(ruw.slice(begin, eind + 1)); } catch { return null; }
  const cijfer = Number(obj?.cijfer);
  if (!Number.isInteger(cijfer) || cijfer < 1 || cijfer > 10) return null;
  return { cijfer, waarom: schoneZin(obj.waarom, 200) };
}

// ── Kleine helpers voor het plaatsen ─────────────────────────────────────────

const slackVeilig = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Het onderschrift in het kanaal: altijd met de bijnaam, nooit met een tag.
function bouwCaption(caption, bijnaam) {
  let c = slackVeilig(caption);
  if (bijnaam && !String(caption).toLowerCase().includes(String(bijnaam).toLowerCase())) {
    c += ` _(naar ${slackVeilig(bijnaam)})_`;
  }
  return `:frame_with_picture: *Meme van de Dag* · ${c}`;
}

// Een voorgestelde emojinaam uit de woorden: kleine letters met streepjes, hooguit dertig tekens.
function emojiNaam(woorden) {
  const delen = String(woorden || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
  let naam = '';
  for (const d of delen) {
    const volgende = naam ? `${naam}-${d}` : d;
    if (volgende.length > 30) break;
    naam = volgende;
  }
  return naam || 'meme-van-de-dag';
}

// Het datumstempel van de bewakingscamera: DD-MM-YYYY HH:MM, in Amsterdamse tijd.
function cameraDatum(ms) {
  const { dag, uur, minuut } = amsDelen(ms);
  const [j, m, d] = dag.split('-');
  return `${d}-${m}-${j} ${pad(uur)}:${pad(minuut)}`;
}

module.exports = {
  MEME_BESTAND, STIL_DREMPEL, MAX_KANDIDATEN, MAX_PER_SPREKER, RECENT, GENRE_PAUZE, AFKAP, INHAAL_TOT,
  PROMPT_TEKENS, BEZIG_VERLOOPT_MS, MIN_WOORDEN, MAX_WOORDEN, MAX_LETTERS, MAX_CAPTION, DREMPELS, PER_WEEK,
  legeStaat, normaliseerStaat, legVast, magMaken, bronVenster, weekVan, geplaatstInWeek, drempelCijfer,
  koppelSlack, kiesKandidaten, bronSleutel, isGevoelig, alleenRuis,
  bouwMemePrompt, leesMemeKeuze, isOngepast, woordenUit,
  herhaling, vrijeGenres, kiesGenre, veiligheidsVraag, keurmeesterVraag, leesCijfer,
  bouwCaption, emojiNaam, cameraDatum,
};
