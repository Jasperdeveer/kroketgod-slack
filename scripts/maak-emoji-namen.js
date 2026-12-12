// Genereert app/emoji-namen.json: Slack-shortcode → teken, uit emoji-datasource.
// Draai: npm i --no-save emoji-datasource@15 && node scripts/maak-emoji-namen.js
// Huidskleuren schrijft Slack als <naam>::skin-tone-<2..6>; alleen enkele tinten (geen paar-combinaties).

'use strict';

const fs = require('fs');
const path = require('path');
const data = require('emoji-datasource/emoji.json');

const teken = (unified) => String.fromCodePoint(...unified.split('-').map(h => parseInt(h, 16)));
const TINTEN = { '1F3FB': 2, '1F3FC': 3, '1F3FD': 4, '1F3FE': 5, '1F3FF': 6 };

const uit = {};
for (const e of data) {
  for (const naam of e.short_names) {
    uit[naam] = teken(e.unified);
    for (const [sleutel, v] of Object.entries(e.skin_variations || {})) {
      const tint = TINTEN[sleutel];   // meervoudige sleutels (paren) bevatten een '-' en vallen weg
      if (tint) uit[`${naam}::skin-tone-${tint}`] = teken(v.unified);
    }
  }
}

const doel = path.join(__dirname, '..', 'app', 'emoji-namen.json');
fs.writeFileSync(doel, JSON.stringify(uit));
console.log(`${Object.keys(uit).length} namen, ${fs.statSync(doel).size} bytes → ${doel}`);
