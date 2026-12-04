// Postvak "Voor uw ogen alleen": kopie van elk privébericht (ephemeral) per lid, zodat de iPhone-app
// ze kan tonen. Bewaard in appberichten.json; kort en klein gehouden (7 dagen, 50 per lid).

'use strict';

const crypto = require('node:crypto');
const { readJSON, writeJSON } = require('./state.js');

const BESTAND = 'appberichten.json';
const MAX_PER_LID = 50;
const MAX_LEEFTIJD_MS = 7 * 24 * 3600 * 1000;

const geldigLid = (userId) => typeof userId === 'string' && userId !== '';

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

function bewaarBericht(userId, { text, blocks } = {}) {
  if (!geldigLid(userId)) return;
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

module.exports = { bewaarBericht, postvak, markeerGelezen, ongelezen };
