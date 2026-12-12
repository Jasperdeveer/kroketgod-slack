// ── Standaard-emoji: Slack-shortcode → teken ──────────────────────────────────
// De kaart staat in app/emoji-namen.json (gegenereerd door scripts/maak-emoji-namen.js, ook door
// de PWA gebruikt). Wordt één keer gelezen. Huidskleuren heten '<naam>::skin-tone-<2..6>'.

'use strict';

const fs = require('fs');
const path = require('path');

let kaart = null;

function laad() {
  if (!kaart) {
    kaart = Object.assign(Object.create(null),
      JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'emoji-namen.json'), 'utf8')));
  }
  return kaart;
}

function teken(naam) {
  const t = laad()[String(naam)];
  return typeof t === 'string' ? t : null;
}

function bestaat(naam) {
  return teken(naam) !== null;
}

module.exports = { bestaat, teken };
