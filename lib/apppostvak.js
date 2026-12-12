// Postvak "Voor uw ogen alleen": kopie van elk privébericht (ephemeral) per lid, zodat de iPhone-app
// ze kan tonen. Bewaard in appberichten.json; kort en klein gehouden (7 dagen, 50 per lid).

'use strict';

const crypto = require('node:crypto');
const { readJSON, writeJSON } = require('./state.js');

const BESTAND = 'appberichten.json';
const MAX_PER_LID = 50;
const MAX_LEEFTIJD_MS = 7 * 24 * 3600 * 1000;

const geldigLid = (userId) => typeof userId === 'string' && userId !== '';
const luisteraars = [];

// Meldt { userId, soort: 'nieuw' | 'vervangen' | 'weg', id } aan wie luistert (de stroom van de app-server).
function meld(userId, soort, id) {
  for (const fn of luisteraars.slice()) {
    try { fn({ userId, soort, id }); } catch (e) { console.error('postvak-luisteraar:', e.message); }
  }
}

// Geeft een afmelder terug.
function op(fn) {
  luisteraars.push(fn);
  return () => { const i = luisteraars.indexOf(fn); if (i >= 0) luisteraars.splice(i, 1); };
}

// bijNieuw(fn): fn(userId, bericht) bij elk nieuw postvakbericht (niet bij vervangen of weghalen). De persoonlijke
// pushmelding hangt hieraan (lib/apppush.js). Geeft een afmelder terug.
const nieuwHaken = [];
function bijNieuw(fn) {
  nieuwHaken.push(fn);
  return () => { const i = nieuwHaken.indexOf(fn); if (i >= 0) nieuwHaken.splice(i, 1); };
}

function lees() {
  const d = readJSON(BESTAND, {});
  return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
}

// Nieuwste eerst; weg wat te oud is of buiten de 50 valt.
function opschonen(lijst) {
  const grens = Date.now() - MAX_LEEFTIJD_MS;
  return (Array.isArray(lijst) ? lijst : [])
    .filter(b => b && Date.parse(b.tijd) >= grens)
    .sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd))
    .slice(0, MAX_PER_LID);
}

// Geeft de id van het nieuwe bericht (een knop eronder verwijst ernaar), of undefined.
function bewaarBericht(userId, { text, blocks } = {}) {
  if (!geldigLid(userId)) return undefined;
  const data = lees();
  const bericht = {
    id: crypto.randomBytes(8).toString('hex'),
    tijd: new Date(Date.now()).toISOString(),
    text: String(text ?? ''),
    blocks: Array.isArray(blocks) && blocks.length ? blocks : null,
    gelezen: false,
  };
  data[userId] = opschonen([bericht, ...(Array.isArray(data[userId]) ? data[userId] : [])]);
  writeJSON(BESTAND, data);
  meld(userId, 'nieuw', bericht.id);
  for (const fn of nieuwHaken.slice()) {
    try { fn(userId, { ...bericht }); } catch (e) { console.error('postvak-haak:', e.message); }
  }
  return bericht.id;
}

// Een response_url met replace_original: tekst en blokken van één bericht van dit lid vervangen (id, tijd en
// gelezen blijven). Geeft false als het lid dat bericht niet (meer) heeft.
function vervang(userId, id, { text, blocks } = {}) {
  if (!geldigLid(userId) || typeof id !== 'string') return false;
  const data = lees();
  const lijst = opschonen(data[userId]);
  const b = lijst.find(x => x.id === id);
  if (!b) return false;
  b.text = String(text ?? '');
  b.blocks = Array.isArray(blocks) && blocks.length ? blocks : null;
  data[userId] = lijst;
  writeJSON(BESTAND, data);
  meld(userId, 'vervangen', id);
  return true;
}

// Een response_url met delete_original.
function verwijder(userId, id) {
  if (!geldigLid(userId) || typeof id !== 'string') return false;
  const data = lees();
  const lijst = opschonen(data[userId]);
  if (!lijst.some(x => x.id === id)) return false;
  data[userId] = lijst.filter(x => x.id !== id);
  writeJSON(BESTAND, data);
  meld(userId, 'weg', id);
  return true;
}

function bericht(userId, id) {
  if (!geldigLid(userId) || typeof id !== 'string') return null;
  return postvak(userId).find(x => x.id === id) || null;
}

function postvak(userId) {
  if (!geldigLid(userId)) return [];
  return opschonen(lees()[userId]);
}

function markeerGelezen(userId) {
  if (!geldigLid(userId)) return;
  const data = lees();
  if (!Array.isArray(data[userId]) || data[userId].every(b => b?.gelezen)) return; // niets nieuws: niet schrijven
  data[userId] = opschonen(data[userId]).map(b => ({ ...b, gelezen: true }));
  writeJSON(BESTAND, data);
}

function ongelezen(userId) {
  return postvak(userId).filter(b => !b.gelezen).length;
}

module.exports = { bewaarBericht, postvak, markeerGelezen, ongelezen, vervang, verwijder, bericht, op, bijNieuw };
