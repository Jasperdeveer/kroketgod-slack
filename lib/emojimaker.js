'use strict';

// De kern van `/kroketgod paneer` (Herziening 4), los van Slack, punten en opslag: van een getoetste zin
// tot een gecontroleerde GIF. index.js (gietEmoji) en scripts/giet-proef.js roepen hem allebei aan; de
// taalmodelketen komt van de aanroeper (draaiModellen, in productie _draaiModellen uit lib/llm.js).
//
// Twee aanroepen tegelijk:
//   - de regisseur (lib/regisseur.js) kiest een scène met effect, grap en een verhaal over de maker. Valt
//     hij uit, hangt hij of is zijn antwoord onbruikbaar, dan neemt de lokale regie het over;
//   - de tekenaar (lib/tekening.js) tekent zelf een plaatje bij precies deze zin. Dat gaat door
//     schoonTekening en keurTekening.
// Lukt de tekening, dan wordt het een scène van soort 'tekening': de tekening is de held, en effect,
// grap, letter, kleuren en verhaal komen van de regie. Anders wordt de scène van de regie getekend. Gooit
// het tekenen van de GIF, dan volgt één tweede poging met een complete stijl uit het oude genresysteem.
// De tekstplek (boven of onder) kiest maakEmoji zelf, vóór beide aanroepen: de tekenaar moet die band
// leeg laten, en de film zet de zin er later in.
//
// Herziening 5 (met vraagGemini): de tekening komt eerst als concept van Gemini (lib/tekening.js: een
// herkenbare wereld, een gedetailleerde scène en een tekstvak voor de zin), en daarna kijkt Gemini naar
// ons eigen beeld ervan (de zelfkritiek) en geeft een verbeterde versie. Die geldt alleen als hij door
// schoonmaak en keuring komt en zijn tekstvak houdt; anders blijft de eerste. Mislukt het concept, dan
// tekent de keten zoals in Herziening 4, met de tijd die over is; mislukt ook dat, dan de scène van de
// regie. De regie loopt de hele tijd tegelijk mee.
//
// Herziening 7 (met tekenModel en terugval): het concept en de zelfkritiek op een trager, beter Gemini-model
// (3.8 Flash), met ruime tijden (TRAAG_*). Mislukt of verloopt dat concept, dan nog één keer de tekening van
// Herziening 5 op het model van de keten, met de tijden uit terugval; mislukt ook die, dan de scène van de regie.

const { randomBytes } = require('crypto');
const regisseur = require('./regisseur.js');
const { tekenVraag, schoonTekening, keurTekening, leesConcept, kritiekVraag, tekeningPng, tekstVak } = require('./tekening.js');
const emojigieterij = require('./emojigieterij.js');
const memebeeld = require('./memebeeld.js');

const REGIE_DEADLINE_MS = 20_000;
const TEKEN_DEADLINE_MS = 25_000;
const TEKEN_TOKENS = 3500;
// Herziening 5: het concept mag tot 30 s duren, de zelfkritiek tot 20 s, samen hooguit 45 s. Dreigt het
// totaal te lang te worden, dan vervalt de zelfkritiek: met minder dan RESTMIN_MS over begint er niets
// meer (geen zelfkritiek, en na een mislukt concept geen tekening op de keten).
const CONCEPT_DEADLINE_MS = 30_000;
const KRITIEK_DEADLINE_MS = 20_000;
const TOTAAL_DEADLINE_MS = 45_000;
const RESTMIN_MS = 8_000;
// Herziening 7: Gemini 3.8 Flash doet er rond 100 s over. Het concept mag tot 150 s duren en de zelfkritiek
// tot 90 s, samen hooguit 240 s. Een concept dat mislukt, mislukt binnen 150 s; de terugval van Herziening 5
// (hooguit 45 s) past er dan nog achter. Het hele gieten (tekenen, R2, de naam) duurt hoogstens GIET_MAX_MS:
// die grens bewaakt index.js.
const TRAAG_CONCEPT_DEADLINE_MS = 150_000;
const TRAAG_KRITIEK_DEADLINE_MS = 90_000;
const TRAAG_TOTAAL_DEADLINE_MS = 240_000;
const GIET_MAX_MS = 300_000;
// Een gedetailleerde SVG van hoogstens 16.000 tekens is zo'n 6.000 tokens; Gemini denkt er nog
// REDENEER_HEADROOM bij (lib/llm.js).
const CONCEPT_TOKENS = 9000;
// Het concept moet eerst bedacht worden: Gemini mag er meer over nadenken dan in de keten ('medium'); de
// zelfkritiek verbetert wat er al ligt ('low').
const CONCEPT_DENKEN = 'medium';
// De keten probeert de laatste schakel ook ná zijn deadline nog (tot 8 s): een harde klok, iets ruimer
// dan die deadline, houdt de emoji op tijd. De aanroep eronder loopt dan nog even door en wordt genegeerd.
// vraagGemini houdt zich zelf aan zijn deadline: daar geen marge.
const MARGE_MS = 500;

function metDeadline(werk, ms, wat, marge = MARGE_MS) {
  let klok;
  const teLaat = new Promise((_, nee) => { klok = setTimeout(() => nee(new Error(`${wat}: deadline`)), ms + marge); });
  return Promise.race([Promise.resolve().then(werk), teLaat]).finally(() => clearTimeout(klok));
}

const kort = (err) => String(err?.message || err).slice(0, 120);

// De regisseur. Gooit nooit: er komt altijd een scène, met een verhaal over de maker. eigen: de
// scènevelden die het model zelf invulde (null: de lokale regie, die vult alles zelf in).
async function regie(zin, { maker, draaiModellen, toeval, recent, lees, deadlineMs, log }) {
  const { systeem, vraag } = regisseur.regieVraag(zin, { recent, maker });
  try {
    const rauw = await metDeadline(() => draaiModellen([{ role: 'system', content: systeem }, { role: 'user', content: vraag }], 500, 'slim', {
      keurKarakter: false, fallback: null, temperatuur: 1, deadlineMs, valideer: (t) => !!regisseur.leesRegie(t, lees),
    }), deadlineMs, 'regisseur');
    const scene = regisseur.leesRegie(rauw, lees);
    if (scene) {
      return { scene: scene.verhaal ? scene : { ...scene, verhaal: regisseur.lokaalVerhaal(maker, toeval) }, bron: 'model', eigen: new Set(regisseur.eigenVelden(rauw)) };
    }
  } catch (err) {
    log.warn('⚠️ Emojigieterij: regisseur viel uit, lokale regie:', kort(err));
  }
  return { scene: regisseur.lokaleRegie(zin, toeval, lees), bron: 'lokaal', eigen: null };
}

// Wat de tekening-film van de regie gebruikt: effect, grap (met grapTekst), letter en kleuren. Wat het
// model daarvan niet zelf invulde (bij een stijl alles: valideer vulde STANDAARD in, dus steeds pop, flits,
// anton en wit op zwart), komt van de lokale regie, zodat niet elke tekening hetzelfde binnenkomt. De
// kleuren gaan als groep: achtergrond, tekstKleur en randKleur zijn samen leesbaar gemaakt.
const KLEUREN = ['achtergrond', 'tekstKleur', 'randKleur'];
function filmVelden(scene, eigen, maakLokaal) {
  if (!eigen) return scene;
  const uit = { ...scene };
  let lokaal = null;
  const l = () => (lokaal ||= maakLokaal());
  if (!eigen.has('effect')) uit.effect = l().effect;
  if (!eigen.has('letter')) uit.letter = l().letter;
  if (!eigen.has('grap')) {
    uit.grap = l().grap;
    if (!eigen.has('grapTekst')) uit.grapTekst = l().grapTekst;
  }
  if (!KLEUREN.some((k) => eigen.has(k))) for (const k of KLEUREN) uit[k] = l()[k];
  return uit;
}

// Wat er volgens het model getekend is: de regel "BEELD: …" (ook als "**BEELD:** …").
function beeldRegel(rauw) {
  // Alleen spaties en tabs, geen \s: met de m-vlag zou een lange rij regeleinden kwadratisch terugzoeken.
  const m = /^[ \t*_#>-]*BEELD[ \t*_]*:[ \t*_]*(.+)$/im.exec(String(rauw || ''));
  return m ? m[1].replace(/[*_]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

// De tekenaar. Gooit bij elke mislukking (te laat, onbruikbaar, afgekeurd); geeft { svg, beeld }.
async function teken(zin, { draaiModellen, tekstplek, deadlineMs }) {
  const { systeem, vraag } = tekenVraag(zin, { tekstplek });
  const rauw = await metDeadline(() => draaiModellen([{ role: 'system', content: systeem }, { role: 'user', content: vraag }], TEKEN_TOKENS, 'slim', {
    valideer: (t) => !!schoonTekening(t), keurKarakter: false, fallback: null, deadlineMs,
  }), deadlineMs, 'tekening');
  const svg = schoonTekening(rauw);
  if (!svg) throw new Error('tekening: onbruikbaar');
  const keuring = await keurTekening(svg);
  if (!keuring.ok) throw new Error(`tekening: afgekeurd (${keuring.reden})`);
  return { svg, beeld: beeldRegel(rauw) };
}

// Wat de zelfkritiek verbeterde: de regel "KRITIEK: …" (voor het log en de proef).
function kritiekRegel(rauw) {
  const m = /^[ \t*_#>-]*KRITIEK[ \t*_]*:[ \t*_]*(.+)$/im.exec(String(rauw || ''));
  return m ? m[1].replace(/[*_`<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

// Herziening 5: het concept op Gemini en daarna de zelfkritiek. Gooit als het concept mislukt; een
// mislukte zelfkritiek houdt de eerste versie. Geeft { svg, concept, letter, kritiek, kritiekTekst, ms, model }.
// kritiek: 'verbeterd', 'uit', 'geen tijd' of 'mislukt: <reden>'. model: het tekenModel, of null (dat van de keten).
async function tekenConcept(zin, { vraagGemini, deadlineMs, zelfkritiek, kritiekDeadlineMs, totaalTot, restMinMs, recent, tekenModel, log }) {
  const t0 = Date.now();
  const { systeem, vraag } = tekenVraag(zin, { concept: true, recent });
  const metModel = tekenModel ? { model: tekenModel } : {};
  const rauw = await metDeadline(() => vraagGemini([{ role: 'system', content: systeem }, { role: 'user', content: vraag }], CONCEPT_TOKENS, { deadlineMs, denken: CONCEPT_DENKEN, ...metModel }), deadlineMs, 'concept', 0);
  const eerste = leesConcept(rauw);
  if (!eerste.svg) throw new Error('concept: onbruikbaar');
  const keuring = await keurTekening(eerste.svg);
  if (!keuring.ok) throw new Error(`concept: afgekeurd (${keuring.reden})`);
  const ms = { concept: Date.now() - t0, kritiek: 0 };
  let uit = { ...eerste, kritiek: 'uit', kritiekTekst: '', model: tekenModel || null };
  if (!zelfkritiek) return { ...uit, ms };
  const restNu = () => Math.min(kritiekDeadlineMs, totaalTot - Date.now());
  if (restNu() < restMinMs) return { ...uit, kritiek: 'geen tijd', ms };
  const t1 = Date.now();
  try {
    const png = await tekeningPng(eerste.svg);
    if (!png) throw new Error('geen beeld');
    // De rest pas nu: het renderen van het beeld telt mee in het totaal.
    const rest = restNu();
    if (rest < restMinMs) { ms.kritiek = Date.now() - t1; return { ...uit, kritiek: 'geen tijd', ms }; }
    const rauw2 = await metDeadline(() => vraagGemini(kritiekVraag(zin, eerste.svg, png, { concept: eerste.concept }), CONCEPT_TOKENS, { deadlineMs: rest, denken: 'low', ...metModel }), rest, 'zelfkritiek', 0);
    const beter = leesConcept(rauw2);
    if (!beter.svg) throw new Error('onbruikbaar');
    const k = await keurTekening(beter.svg);
    if (!k.ok) throw new Error(`afgekeurd (${k.reden})`);
    if (tekstVak(eerste.svg) && !tekstVak(beter.svg)) throw new Error('het tekstvak is weg');
    uit = { svg: beter.svg, concept: beter.concept || eerste.concept, letter: beter.letter || eerste.letter, kritiek: 'verbeterd', kritiekTekst: kritiekRegel(rauw2), model: uit.model };
  } catch (err) {
    uit.kritiek = `mislukt: ${kort(err)}`;
    log.warn('⚠️ Emojigieterij: zelfkritiek mislukt, de eerste versie blijft:', kort(err));
  }
  ms.kritiek = Date.now() - t1;
  return { ...uit, ms };
}

// De tekening van Herziening 5: eerst het concept; mislukt dat, dan de keten (Herziening 4) met de tijd
// die er binnen het totaal nog over is. Gooit als beide mislukken, met beide redenen.
async function tekenMetConcept(zin, o) {
  const totaalTot = Date.now() + o.totaalDeadlineMs;
  try {
    const c = await tekenConcept(zin, { ...o, deadlineMs: Math.min(o.conceptDeadlineMs, o.totaalDeadlineMs), totaalTot });
    return { ...c, route: 'concept', beeld: c.concept, reden: '' };
  } catch (err) {
    const reden = /^concept/.test(kort(err)) ? kort(err) : `concept: ${kort(err)}`;
    o.log.warn('⚠️ Emojigieterij: concept mislukt, de keten tekent:', reden);
    const rest = Math.min(o.tekenDeadlineMs, totaalTot - Date.now());
    if (rest < o.restMinMs) throw new Error(`${reden}; keten: geen tijd`);
    try {
      const t = await teken(zin, { draaiModellen: o.draaiModellen, tekstplek: o.tekstplek, deadlineMs: rest });
      return { ...t, route: 'keten', letter: null, reden };
    } catch (err2) {
      throw new Error(`${reden}; keten: ${kort(err2)}`);
    }
  }
}

// Herziening 7: het concept en de zelfkritiek op het trage tekenmodel (o.tekenModel), met zijn eigen ruime
// tijden en zonder de keten erachter. Mislukt of verloopt dat concept, dan nog één keer tekenMetConcept
// zonder tekenModel (het model van de keten) met de tijden van o.terugval (Herziening 5). Gooit als ook dat
// mislukt, met beide redenen.
async function tekenTraag(zin, o) {
  try {
    const c = await tekenConcept(zin, { ...o, deadlineMs: Math.min(o.conceptDeadlineMs, o.totaalDeadlineMs), totaalTot: Date.now() + o.totaalDeadlineMs });
    return { ...c, route: 'concept', beeld: c.concept, reden: '' };
  } catch (err) {
    const reden = `${o.tekenModel}: ${kort(err)}`;
    o.log.warn('⚠️ Emojigieterij: het trage tekenmodel mislukte, het model van de keten tekent:', reden);
    try {
      const t = await tekenMetConcept(zin, { ...o, ...o.terugval, tekenModel: null });
      return { ...t, reden: t.reden ? `${reden}; ${t.reden}` : reden };
    } catch (err2) {
      throw new Error(`${reden}; ${kort(err2)}`);
    }
  }
}

// Controle vóór het uploaden: een GIF van 128×128 die eindeloos herhaalt, binnen de bytes en onder de tien seconden.
function controleerEmojiGif(buf) {
  const { EMOJI_MAX_BYTES } = emojigieterij;
  const info = memebeeld.gifInfo(buf);
  if (!info) throw new Error('geen geldige GIF');
  if (info.breedte !== 128 || info.hoogte !== 128) throw new Error(`verkeerde maat ${info.breedte}×${info.hoogte}`);
  if (info.bytes > EMOJI_MAX_BYTES) throw new Error(`te groot (${info.bytes} bytes)`);
  if (info.beelden < 2) throw new Error('geen animatie');
  if (info.duurMs >= 10_000) throw new Error(`te lang (${info.duurMs} ms)`);
  if (info.lus !== 0) throw new Error('herhaalt niet eindeloos');
  return info;
}

// Tekent een scène tot een gecontroleerde GIF, via lib/scenebeeld.js (pas hier geladen). zaad: de zin,
// toeval: het id van het voorstel. Het verhaal hoort bij het antwoord, nooit in het beeld.
async function tekenEmojiGif(scene, zin, toeval) {
  const beeld = { ...scene };
  delete beeld.verhaal;
  const gif = await require('./scenebeeld.js').maakSceneGif(beeld, zin, { zaad: zin, toeval, maxBytes: emojigieterij.EMOJI_MAX_BYTES });
  controleerEmojiGif(gif.buf);
  return gif.buf;
}

// zin: de getoetste zin. maker: de bijnaam (voor het verhaal). draaiModellen: de modelketen. toeval:
// () => [0,1). recent: de ideeën van eerdere emoji (emojigieterij.recenteIdeeen).
// opties:
//   tekening (true)       uit: geen tekenaanroep, alleen de regie;
//   lees                  { heeftFiguur, leden, negeer } voor de regie (de maker komt erbij);
//   regieDeadlineMs, tekenDeadlineMs;
//   vraagGemini           (berichten, maxTokens, { deadlineMs, denken }) → tekst: alleen Gemini (lib/llm.js). Met deze
//                         optie eerst het concept en de zelfkritiek (Herziening 5); zonder: Herziening 4;
//   zelfkritiek (true)    uit: alleen het concept;
//   tekenModel            een ander Gemini-model voor het concept en de zelfkritiek; standaard dat van
//                         lib/llm.js. De regie en de keten houden hun modellen;
//   conceptDeadlineMs, kritiekDeadlineMs, totaalDeadlineMs, restMinMs: de tijden van het concept (Herziening 5,
//                         of met terugval de ruime tijden van het trage tekenModel, TRAAG_*);
//   terugval              alleen met tekenModel (Herziening 7): { conceptDeadlineMs, kritiekDeadlineMs,
//                         totaalDeadlineMs }. Mislukt het concept op tekenModel, dan nog één concept op het model
//                         van de keten met deze tijden (en daarna zoals in Herziening 5 de keten). Zonder terugval
//                         tekent na een mislukt concept meteen de keten (giet-proef);
//   id                    het toeval van de GIF (de 8 hex van het voorstel);
//   genres                de recente stijlen, voor de tweede poging;
//   tekenGif              (scene, zin, id) → buf, standaard tekenEmojiGif;
//   regie                 een kant-en-klare regie { scene, eigen } (de spot-emoji, lib/spotemoji.js): dan
//                         geen eigen regie-aanroep. scene: een Scene (leesRegie of lokaleRegie); eigen: de
//                         velden die het model zelf invulde (eigenVelden), null voor de lokale regie;
//   log                   standaard console.
// Geeft { buf, scene, soort, genre, idee, verhaal, tekstplek, regie: 'model'|'lokaal', tekening: { ok, reden }, ms }.
// Met vraagGemini heeft tekening ook route ('concept', 'keten' of null), model (het Gemini-model van een
// concept, null voor dat van de keten), kritiek (zie tekenConcept), kritiekTekst en ms: { concept, kritiek }.
// Gooit alleen als ook de tweede poging van de GIF gooit.
async function maakEmoji({ zin, maker = '', draaiModellen, toeval = Math.random, recent = [], opties = {} } = {}) {
  const begin = Date.now();
  const {
    tekening: metTekening = true, lees = {}, regieDeadlineMs = REGIE_DEADLINE_MS, tekenDeadlineMs = TEKEN_DEADLINE_MS,
    id = randomBytes(4).toString('hex'), genres = [], tekenGif = tekenEmojiGif, log = console, regie: klaar = null,
    vraagGemini = null, zelfkritiek = true, conceptDeadlineMs = CONCEPT_DEADLINE_MS, kritiekDeadlineMs = KRITIEK_DEADLINE_MS,
    totaalDeadlineMs = TOTAAL_DEADLINE_MS, restMinMs = RESTMIN_MS, tekenModel = null, terugval = null,
  } = opties;
  const rng = typeof toeval === 'function' ? toeval : Math.random;
  const tekstplek = rng() < 0.5 ? 'boven' : 'onder';
  const metMaker = { ...lees, maker };

  const [r, t] = await Promise.allSettled([
    klaar && klaar.scene
      ? { scene: klaar.scene, bron: klaar.eigen ? 'model' : 'lokaal', eigen: klaar.eigen ? new Set(klaar.eigen) : null }
      : regie(zin, { maker, draaiModellen, toeval: rng, recent, lees: metMaker, deadlineMs: regieDeadlineMs, log }),
    !metTekening ? null
      : typeof vraagGemini === 'function'
        ? (tekenModel && terugval ? tekenTraag : tekenMetConcept)(zin, { vraagGemini, draaiModellen, tekstplek, zelfkritiek: zelfkritiek !== false, conceptDeadlineMs,
          kritiekDeadlineMs, totaalDeadlineMs, restMinMs, tekenDeadlineMs, recent, tekenModel, terugval, log })
        : teken(zin, { draaiModellen, tekstplek, deadlineMs: tekenDeadlineMs }),
  ]);
  const { scene: regieScene, bron, eigen } = r.status === 'fulfilled' ? r.value : { scene: regisseur.lokaleRegie(zin, rng, metMaker), bron: 'lokaal', eigen: null };
  const verhaal = regieScene.verhaal; // ook bij een tweede poging: het verhaal gaat over de maker, niet over het beeld

  const concept = metTekening && typeof vraagGemini === 'function';
  let scene = regieScene, idee = regieScene.idee, staat;
  if (!metTekening) staat = { ok: false, reden: 'uit' };
  else if (t.status === 'rejected') {
    staat = { ok: false, reden: String(t.reason?.message || t.reason).slice(0, 240) };
    if (concept) Object.assign(staat, { route: null, model: null, kritiek: '', kritiekTekst: '', ms: { concept: 0, kritiek: 0 } });
    log.warn('⚠️ Emojigieterij: tekening viel uit, de scène van de regie:', staat.reden);
  } else {
    const v = t.value;
    staat = { ok: true, reden: '' };
    if (concept) Object.assign(staat, { reden: v.reden, route: v.route, model: v.model || null, kritiek: v.kritiek || '', kritiekTekst: v.kritiekTekst || '', ms: v.ms || { concept: 0, kritiek: 0 } });
    const soort = v.route === 'concept' ? 'Concept' : 'Tekening';
    idee = regisseur.schoonIdeeVoor(v.beeld ? `${soort}: ${v.beeld}` : '', metMaker) || `${soort} bij de zin`;
    // Het concept is niet om een band heen getekend: zonder bruikbaar tekstvak kiest de film de kant weg
    // van de hoofdrol ('vrij', lib/scenebeeld.js). De keten tekende wel om de afgesproken band heen.
    scene = { ...filmVelden(regieScene, eigen, () => regisseur.lokaleRegie(zin, rng, metMaker)), soort: 'tekening', idee, tekening: v.svg,
      tekstplek: v.route === 'concept' ? 'vrij' : tekstplek };
    if (v.letter) scene.letter = v.letter; // de letter die bij de wereld van het concept past
    delete scene.stijl;
  }

  // De GIF: de tekening, dan de scène van de regie, dan één complete stijl. Het idee hoort steeds bij
  // wat er echt getekend is; dashboard en herhalingslijst krijgen de waarheid.
  let buf = null;
  for (const poging of scene.soort === 'tekening' ? [scene, regieScene] : [scene]) {
    try {
      buf = await tekenGif(poging, zin, id);
      scene = poging;
      break;
    } catch (err) {
      scene = poging;
      if (poging.soort === 'tekening') {
        staat = { ok: false, reden: `GIF: ${kort(err)}` };
        log.warn('⚠️ Emojigieterij: tekening tekenen mislukt, de scène van de regie:', kort(err));
      } else log.warn('⚠️ Emojigieterij: scène tekenen mislukt, tweede poging met een stijl:', kort(err));
    }
  }
  if (buf) idee = scene.idee;
  else {
    // Een stijl die net faalde zou bij hetzelfde zaad opnieuw falen: die valt af.
    const mislukt = scene.soort === 'stijl' ? scene.stijl : null;
    const stijl = emojigieterij.kiesGenre(zin, { beschikbaar: Object.keys(memebeeld.GENRES).filter((g) => g !== mislukt), recent: genres });
    idee = `tweede poging: stijl ${stijl}`;
    scene = { soort: 'stijl', stijl, idee };
    buf = await tekenGif(scene, zin, id);
  }
  const genre = scene.soort === 'stijl' ? scene.stijl : scene.soort === 'tekening' ? 'tekening' : 'scene';
  return { buf, scene, soort: scene.soort, genre, idee, verhaal, tekstplek, regie: bron, tekening: staat, ms: Date.now() - begin };
}

module.exports = {
  maakEmoji, tekenEmojiGif, controleerEmojiGif, beeldRegel, kritiekRegel, metDeadline,
  REGIE_DEADLINE_MS, TEKEN_DEADLINE_MS, CONCEPT_DEADLINE_MS, KRITIEK_DEADLINE_MS, TOTAAL_DEADLINE_MS, RESTMIN_MS, CONCEPT_TOKENS, CONCEPT_DENKEN,
  TRAAG_CONCEPT_DEADLINE_MS, TRAAG_KRITIEK_DEADLINE_MS, TRAAG_TOTAAL_DEADLINE_MS, GIET_MAX_MS,
};
