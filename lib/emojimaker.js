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

const { randomBytes } = require('crypto');
const regisseur = require('./regisseur.js');
const { tekenVraag, schoonTekening, keurTekening } = require('./tekening.js');
const emojigieterij = require('./emojigieterij.js');
const memebeeld = require('./memebeeld.js');

const REGIE_DEADLINE_MS = 20_000;
const TEKEN_DEADLINE_MS = 25_000;
const TEKEN_TOKENS = 3500;
// De keten probeert de laatste schakel ook ná zijn deadline nog (tot 8 s): een harde klok, iets ruimer
// dan die deadline, houdt de emoji op tijd. De aanroep eronder loopt dan nog even door en wordt genegeerd.
const MARGE_MS = 500;

function metDeadline(werk, ms, wat) {
  let klok;
  const teLaat = new Promise((_, nee) => { klok = setTimeout(() => nee(new Error(`${wat}: deadline`)), ms + MARGE_MS); });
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
//   id                    het toeval van de GIF (de 8 hex van het voorstel);
//   genres                de recente stijlen, voor de tweede poging;
//   tekenGif              (scene, zin, id) → buf, standaard tekenEmojiGif;
//   regie                 een kant-en-klare regie { scene, eigen } (de spot-emoji, lib/spotemoji.js): dan
//                         geen eigen regie-aanroep. scene: een Scene (leesRegie of lokaleRegie); eigen: de
//                         velden die het model zelf invulde (eigenVelden), null voor de lokale regie;
//   log                   standaard console.
// Geeft { buf, scene, soort, genre, idee, verhaal, tekstplek, regie: 'model'|'lokaal', tekening: { ok, reden }, ms }.
// Gooit alleen als ook de tweede poging van de GIF gooit.
async function maakEmoji({ zin, maker = '', draaiModellen, toeval = Math.random, recent = [], opties = {} } = {}) {
  const begin = Date.now();
  const {
    tekening: metTekening = true, lees = {}, regieDeadlineMs = REGIE_DEADLINE_MS, tekenDeadlineMs = TEKEN_DEADLINE_MS,
    id = randomBytes(4).toString('hex'), genres = [], tekenGif = tekenEmojiGif, log = console, regie: klaar = null,
  } = opties;
  const rng = typeof toeval === 'function' ? toeval : Math.random;
  const tekstplek = rng() < 0.5 ? 'boven' : 'onder';
  const metMaker = { ...lees, maker };

  const [r, t] = await Promise.allSettled([
    klaar && klaar.scene
      ? { scene: klaar.scene, bron: klaar.eigen ? 'model' : 'lokaal', eigen: klaar.eigen ? new Set(klaar.eigen) : null }
      : regie(zin, { maker, draaiModellen, toeval: rng, recent, lees: metMaker, deadlineMs: regieDeadlineMs, log }),
    metTekening ? teken(zin, { draaiModellen, tekstplek, deadlineMs: tekenDeadlineMs }) : null,
  ]);
  const { scene: regieScene, bron, eigen } = r.status === 'fulfilled' ? r.value : { scene: regisseur.lokaleRegie(zin, rng, metMaker), bron: 'lokaal', eigen: null };
  const verhaal = regieScene.verhaal; // ook bij een tweede poging: het verhaal gaat over de maker, niet over het beeld

  let scene = regieScene, idee = regieScene.idee, staat;
  if (!metTekening) staat = { ok: false, reden: 'uit' };
  else if (t.status === 'rejected') {
    staat = { ok: false, reden: kort(t.reason) };
    log.warn('⚠️ Emojigieterij: tekening viel uit, de scène van de regie:', staat.reden);
  } else {
    staat = { ok: true, reden: '' };
    idee = regisseur.schoonIdeeVoor(t.value.beeld ? `Tekening: ${t.value.beeld}` : '', metMaker) || 'Tekening bij de zin';
    scene = { ...filmVelden(regieScene, eigen, () => regisseur.lokaleRegie(zin, rng, metMaker)), soort: 'tekening', idee, tekening: t.value.svg, tekstplek };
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

module.exports = { maakEmoji, tekenEmojiGif, controleerEmojiGif, beeldRegel, metDeadline, REGIE_DEADLINE_MS, TEKEN_DEADLINE_MS };
