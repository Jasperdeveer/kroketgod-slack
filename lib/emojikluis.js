// ── Emojikluis: de eigen emoji-plaatjes van het kanaal ────────────────────────
// Staat in kanaal/emoji/<naam>.<ext>, met een index.json (naam → 'bestand.ext' | 'alias:doel').
// Zonder Slack beantwoordt de bot emoji.list hieruit; de Slack-spiegel vult de kluis aan en het
// dashboard uploadt erin. Het type komt uit de magische bytes, nooit uit extensie of mime.

'use strict';

const fs = require('fs');
const path = require('path');

const { readJSON, writeJSON } = require('./state.js');
const { beeldType } = require('./beeldtype.js');

const STATE_DIR = process.env.KROKET_STATE_DIR || path.join(__dirname, '..');
const NAAM_RE = /^[a-z0-9_+-]{1,64}$/;
const MAX_BYTES = 128 * 1024;
const MAX_ALIAS_DIEPTE = 5;

function fout(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

// Alleen png en gif: wat Slack als eigen emoji toestaat.
function soortVan(buf) {
  const t = beeldType(buf);
  return t && ['png', 'gif'].includes(t.soort) ? t.soort : null;
}

function maakEmojiKluis({ map = path.join(STATE_DIR, 'kanaal', 'emoji') } = {}) {
  fs.mkdirSync(map, { recursive: true });
  const indexRel = path.relative(STATE_DIR, path.join(map, 'index.json'));
  const raw = readJSON(indexRel, {}, { cache: false });
  const index = Object.assign(Object.create(null), raw && typeof raw === 'object' ? raw : {});

  const bewaar = () => writeJSON(indexRel, { ...index }, undefined, { cache: false });
  const controleerNaam = (naam) => { if (typeof naam !== 'string' || !NAAM_RE.test(naam)) throw fout('ongeldige_naam'); };

  function lijst() { return { ...index }; }
  function bestaat(naam) { return pad(naam) !== null; }

  // Het bestand bij een naam, via aliassen. Elke naam onderweg moet een geldige emojinaam zijn en de waarde
  // een kale bestandsnaam in de kluis: zo komt een naam als `../meta` of een kapotte index nooit buiten de map.
  function pad(naam) {
    let huidig = naam;
    for (let i = 0; i <= MAX_ALIAS_DIEPTE; i++) {
      if (typeof huidig !== 'string' || !NAAM_RE.test(huidig)) return null;
      const w = index[huidig];
      if (typeof w !== 'string') return null;
      if (!w.startsWith('alias:')) {
        if (!w || w !== path.basename(w) || w === '.' || w === '..') return null;
        const p = path.resolve(map, w);
        if (path.dirname(p) !== path.resolve(map)) return null;
        return fs.existsSync(p) ? p : null;
      }
      huidig = w.slice(6);
    }
    return null;
  }

  // ext wordt genegeerd: de magische bytes bepalen het type.
  function zet(naam, buf, ext) {
    controleerNaam(naam);
    if (!Buffer.isBuffer(buf)) throw fout('ongeldig_type');
    const soort = soortVan(buf);
    if (!soort) throw fout('ongeldig_type');
    if (buf.length > MAX_BYTES) throw fout('te_groot');
    const bestand = `${naam}.${soort}`;
    const doel = path.join(map, bestand);
    const tmp = `${doel}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, doel);
    const oud = index[naam];
    if (typeof oud === 'string' && !oud.startsWith('alias:') && oud !== bestand) fs.rmSync(path.join(map, oud), { force: true });
    index[naam] = bestand;
    bewaar();
    return bestand;
  }

  function alias(naam, doel) {
    controleerNaam(naam);
    controleerNaam(doel);
    if (naam === doel) throw fout('ongeldige_naam');
    index[naam] = `alias:${doel}`;
    bewaar();
  }

  // Vult de kluis aan vanuit emoji.list ({naam: url|'alias:x'}); nooit iets weghalen.
  async function syncVanSlack(emojiLijst, download) {
    const uit = { nieuw: 0, overgeslagen: 0, mislukt: 0 };
    for (const [naam, waarde] of Object.entries(emojiLijst || {})) {
      try {
        controleerNaam(naam);
        if (typeof waarde !== 'string') throw fout('ongeldig_type');
        if (waarde.startsWith('alias:')) {
          if (index[naam] === waarde) { uit.overgeslagen++; continue; }
          alias(naam, waarde.slice(6));
        } else {
          if (pad(naam) && !String(index[naam]).startsWith('alias:')) { uit.overgeslagen++; continue; }
          zet(naam, await download(waarde));
        }
        uit.nieuw++;
      } catch (_) {
        uit.mislukt++;
      }
    }
    return uit;
  }

  return { lijst, bestaat, pad, zet, alias, syncVanSlack };
}

module.exports = { maakEmojiKluis };
