#!/usr/bin/env node
'use strict';

// Proef van de Emojigieterij zonder Slack: giet zinnen via lib/emojimaker.js, met de echte modelketen
// (lib/llm.js), precies zoals /kroketgod paneer. Post niets, uploadt niets, boekt niets: per zin komen
// <n>.gif en <n>.json (zin, naam, soort, genre, idee, verhaal, tekstplek, scène) in de uitmap.
//
// Draaien (op de server, of lokaal met een .env in de werkmap):
//   node scripts/giet-proef.js --uit <map> [--maker <bijnaam>] "eerste zin" "tweede zin" …
// De zinnen en de bijnaam staan alleen op de opdrachtregel en in de uitmap, nooit in dit bestand.
// Elke zin kost één of twee modelaanroepen (regie en tekening) uit hetzelfde dagquotum als de bot.
//
// Op de server naast de draaiende bot: geef een eigen KROKET_STATE_DIR mee, met een kopie van
// members.json en instellingen.json (en eventueel emojigieterij.json voor de recente ideeën). lib/llm.js
// schrijft dan cooldowns.json (de providerbank) en llmstats.json daar, niet in de staat van de live bot.
// Zonder die kopieën leest het script geen leden (de namenfilter op het idee valt weg) en gelden de
// standaardinstellingen. Bijvoorbeeld:
//   mkdir -p /tmp/giet && cp members.json instellingen.json /tmp/giet/
//   KROKET_STATE_DIR=/tmp/giet node scripts/giet-proef.js --uit /tmp/giet/uit --maker <bijnaam> "zin"

require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { readJSON } = require('../lib/state.js');
const { maakEmoji } = require('../lib/emojimaker.js');
const emojigieterij = require('../lib/emojigieterij.js');
const { heeftFiguur } = require('../lib/fluent.js');
const { instelling } = require('../lib/instellingen.js');

function leesArgumenten(argv) {
  const uit = { uit: null, maker: '', zinnen: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--uit') uit.uit = argv[++i];
    else if (argv[i] === '--maker') uit.maker = argv[++i] || '';
    else uit.zinnen.push(argv[i]);
  }
  return uit;
}

async function main() {
  const { uit, maker, zinnen } = leesArgumenten(process.argv.slice(2));
  if (!uit || !zinnen.length) {
    console.error('Gebruik: node scripts/giet-proef.js --uit <map> [--maker <bijnaam>] "zin" …');
    process.exit(2);
  }
  const { _draaiModellen } = require('../lib/llm.js'); // pas hier: hij wil bij het laden al een GROQ_API_KEY
  fs.mkdirSync(uit, { recursive: true });
  const staat = readJSON('emojigieterij.json', {});
  const lees = { heeftFiguur, leden: readJSON('members.json', {}) };
  const tekening = instelling('emojiTekening') !== false;
  if (!tekening) console.log('emojiTekening staat uit (dashboard): alleen de regie, zoals in de bot.');
  let fouten = 0;
  for (const [i, ruw] of zinnen.entries()) {
    const n = i + 1;
    // Getoetst zoals in de bot, maar zonder ledenlijst: een proef mag een bijnaam in de zin hebben.
    const toets = emojigieterij.toetsZin(ruw);
    if (!toets.ok) { console.error(`${n}: geweigerd (${toets.reden})`); fouten++; continue; }
    try {
      const e = await maakEmoji({
        zin: toets.zin, maker, draaiModellen: _draaiModellen, toeval: Math.random, recent: emojigieterij.recenteIdeeen(staat),
        opties: { tekening, lees, genres: staat.genres || [] },
      });
      const naam = emojigieterij.stelNaamVoor(toets.woorden, []);
      fs.writeFileSync(path.join(uit, `${n}.gif`), e.buf);
      fs.writeFileSync(path.join(uit, `${n}.json`), `${JSON.stringify({
        zin: toets.zin, naam, soort: e.soort, genre: e.genre, idee: e.idee, verhaal: e.verhaal, tekstplek: e.tekstplek,
        regie: e.regie, tekening: e.tekening, ms: e.ms, bytes: e.buf.length, scene: e.scene,
      }, null, 2)}\n`);
      console.log(`${n}: ${e.soort} (regie ${e.regie}${e.tekening.ok ? '' : `, tekening: ${e.tekening.reden}`}), ${e.ms} ms, ${e.buf.length} bytes → ${n}.gif`);
    } catch (err) {
      fouten++;
      console.error(`${n}: mislukt: ${String(err?.message || err).slice(0, 160)}`);
    }
  }
  process.exit(fouten ? 1 : 0);
}

main();
