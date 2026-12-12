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

// Een reactie in de kanaalopslag, per teken: Slack noemt een standaard-emoji in zijn gebeurtenissen bij één naam
// (+1), de bot of de app kan een alias geven (thumbsup). Heeft het bericht al een reactie die op hetzelfde teken
// uitkomt, dan telt deze onder die naam: één reactie, niet twee. Gebruikt door de spiegel, de eigen client en de
// kanaalacties. Geeft wat opslag.reageer geeft, met `naam`: de naam waaronder hij telt.
function reageer(opslag, ts, naam, userId, aan) {
  const t = teken(naam);
  const zelfde = t && opslag.haal(ts)?.reacties.find((r) => r.name !== naam && teken(r.name) === t);
  const gebruikt = zelfde ? zelfde.name : naam;
  return { ...opslag.reageer(ts, gebruikt, userId, aan), naam: gebruikt };
}

module.exports = { bestaat, teken, reageer };
