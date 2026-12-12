#!/usr/bin/env node
'use strict';

// Proef van de Emojigieterij zonder Slack: giet zinnen via lib/emojimaker.js, met de echte modelketen
// (lib/llm.js), precies zoals /kroketgod paneer. Post niets, uploadt niets, boekt niets: per zin komen
// <n>.gif en <n>.json (zin, naam, soort, genre, idee, verhaal, tekstplek, scène) in de uitmap.
//
// Draaien (op de server, of lokaal met een .env in de werkmap):
//   node scripts/giet-proef.js --uit <map> [--maker <bijnaam>] [--lokale-regie] [--zonder-keten]
//     [--max-gemini N] [--stop-na-drukte N] [--wacht-op-gemini] [--model <gemini-model>] [--ruime-tijd]
//     "eerste zin" "tweede zin" …
// De zinnen en de bijnaam staan alleen op de opdrachtregel en in de uitmap, nooit in dit bestand.
// Elke zin kost een regie-aanroep en, met emojiTekening aan, het concept en de zelfkritiek op Gemini
// (Herziening 5; anders de tekening op de keten), uit hetzelfde dagquotum als de bot. --lokale-regie
// slaat de regie-aanroep over (de lokale regie, zoals bij een uitgevallen regisseur): zo kost een proef
// van de tekening alleen Gemini-aanroepen. Elk Gemini-antwoord komt als <n>-gemini-<k>.txt in de uitmap.
//
// Zuinig met het gedeelde quotum:
//   --zonder-keten     geen keten: mislukt het concept, dan meteen de scène van de regie (geen Groq e.d.).
//   --max-gemini N     hoogstens N HTTP-verzoeken naar Gemini in de hele proef (herkansingen en
//                      reservesleutels tellen mee); daarboven gaat er geen verzoek meer de deur uit.
//   --stop-na-drukte N stop de proef na N verzoeken op rij met 503 of 429 (Gemini is overbelast of op).
//   --wacht-op-gemini  wacht voor elke zin tot de cooldown van Gemini voorbij is (anders slaat de bot
//                      Gemini over, zoals in het echt).
// Een sterker tekenmodel proberen:
//   --model <naam>     het concept en de zelfkritiek op dit Gemini-model (opties.tekenModel); de regie
//                      en de keten houden hun modellen.
//   --ruime-tijd       concept 120 s, kritiek 90 s, totaal 210 s in plaats van 30/20/45 s: een trager
//                      model krijgt zijn antwoord af (de proef meet de tijd; de bot houdt zijn grenzen).
// Net als in de bot gaan de ideeën van de vorige emoji mee als recente ideeën (hoogstens 8).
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
const { lokaleRegie } = require('../lib/regisseur.js');

function leesArgumenten(argv) {
  const uit = { uit: null, maker: '', zinnen: [], lokaal: false, zonderKeten: false, maxGemini: Infinity, stopNaDrukte: Infinity, wacht: false, model: null, ruim: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--uit') uit.uit = argv[++i];
    else if (argv[i] === '--lokale-regie') uit.lokaal = true;
    else if (argv[i] === '--zonder-keten') uit.zonderKeten = true;
    else if (argv[i] === '--wacht-op-gemini') uit.wacht = true;
    else if (argv[i] === '--model') uit.model = argv[++i];
    else if (argv[i] === '--ruime-tijd') uit.ruim = true;
    else if (argv[i] === '--max-gemini') uit.maxGemini = Number(argv[++i]);
    else if (argv[i] === '--stop-na-drukte') uit.stopNaDrukte = Number(argv[++i]);
    else if (argv[i] === '--maker') uit.maker = argv[++i] || '';
    else uit.zinnen.push(argv[i]);
  }
  return uit;
}

// Telt elk HTTP-verzoek naar Gemini (via node-fetch, vóór lib/llm.js laadt) en houdt de grens.
function telGemini({ max, stopNaDrukte }) {
  const teller = { verzoeken: 0, ok: 0, druk: 0, anders: 0, geweigerd: 0, opRij: 0, stop: false };
  const pad = require.resolve('node-fetch');
  const echt = require('node-fetch');
  const geteld = async (url, opts) => {
    if (!/generativelanguage\.googleapis\.com/.test(String(url))) return echt(url, opts);
    if (teller.stop || teller.verzoeken >= max) {
      teller.geweigerd++;
      throw Object.assign(new Error(teller.stop ? 'proef gestopt: Gemini is overbelast' : `proefgrens van ${max} Gemini-verzoeken bereikt`), { status: 0 });
    }
    teller.verzoeken++;
    const antwoord = await echt(url, opts);
    if (antwoord.ok) { teller.ok++; teller.opRij = 0; } else if ([429, 503].includes(antwoord.status)) {
      teller.druk++;
      if (++teller.opRij >= stopNaDrukte) teller.stop = true;
    } else teller.anders++;
    return antwoord;
  };
  require.cache[pad] = { id: pad, filename: pad, loaded: true, exports: Object.assign(geteld, echt, { default: geteld }) };
  return teller;
}

async function main() {
  const { uit, maker, zinnen, lokaal, zonderKeten, maxGemini, stopNaDrukte, wacht, model, ruim } = leesArgumenten(process.argv.slice(2));
  if (!uit || !zinnen.length) {
    console.error('Gebruik: node scripts/giet-proef.js --uit <map> [--maker <bijnaam>] [--lokale-regie] [--zonder-keten] [--max-gemini N] [--stop-na-drukte N] [--wacht-op-gemini] [--model <gemini-model>] [--ruime-tijd] "zin" …');
    process.exit(2);
  }
  const teller = telGemini({ max: maxGemini, stopNaDrukte });
  const { _draaiModellen, vraagGemini, providerCooldownTot } = require('../lib/llm.js'); // pas hier: hij wil bij het laden al een GROQ_API_KEY
  const keten = zonderKeten ? async () => { throw new Error('geen keten in deze proef'); } : _draaiModellen;
  const koeltTot = () => Math.max(0, ...[...providerCooldownTot.entries()].filter(([k]) => /^gemini/.test(k)).map(([, t]) => t));
  fs.mkdirSync(uit, { recursive: true });
  const staat = readJSON('emojigieterij.json', {});
  const lees = { heeftFiguur, leden: readJSON('members.json', {}) };
  const tekening = instelling('emojiTekening') !== false;
  if (!tekening) console.log('emojiTekening staat uit (dashboard): alleen de regie, zoals in de bot.');
  let fouten = 0;
  let recent = emojigieterij.recenteIdeeen(staat);
  for (const [i, ruw] of zinnen.entries()) {
    const n = i + 1;
    if (teller.stop) { console.error(`${n}: niet gegoten, de proef is gestopt (Gemini ${teller.druk}× overbelast)`); fouten++; continue; }
    if (wacht && tekening && koeltTot() > Date.now()) {
      const ms = koeltTot() - Date.now() + 500;
      console.log(`   (Gemini koelt af: ${Math.ceil(ms / 1000)} s wachten)`);
      await new Promise((klaar) => setTimeout(klaar, ms));
    }
    // Getoetst zoals in de bot, maar zonder ledenlijst: een proef mag een bijnaam in de zin hebben.
    const toets = emojigieterij.toetsZin(ruw);
    if (!toets.ok) { console.error(`${n}: geweigerd (${toets.reden})`); fouten++; continue; }
    try {
      let k = 0;
      const gemini = async (berichten, maxTokens, o) => {
        const nr = ++k, t0 = Date.now();
        try {
          const tekst = await vraagGemini(berichten, maxTokens, o);
          fs.writeFileSync(path.join(uit, `${n}-gemini-${nr}.txt`), `${Date.now() - t0} ms\n${tekst}`);
          return tekst;
        } catch (err) {
          fs.writeFileSync(path.join(uit, `${n}-gemini-${nr}.txt`), `${Date.now() - t0} ms\nFOUT: ${String(err?.message || err).slice(0, 300)}`);
          throw err;
        }
      };
      const metMaker = { ...lees, maker };
      const e = await maakEmoji({
        zin: toets.zin, maker, draaiModellen: keten, toeval: Math.random, recent,
        opties: {
          tekening, lees, genres: staat.genres || [], vraagGemini: gemini, zelfkritiek: instelling('emojiZelfkritiek') !== false,
          ...(model ? { tekenModel: model } : {}),
          ...(ruim ? { conceptDeadlineMs: 120_000, kritiekDeadlineMs: 90_000, totaalDeadlineMs: 210_000 } : {}),
          ...(lokaal ? { regie: { scene: lokaleRegie(toets.zin, Math.random, metMaker), eigen: null } } : {}),
        },
      });
      if (e.idee) recent = [...recent, e.idee].slice(-8); // zoals legVoorstelVast in de bot
      const naam = emojigieterij.stelNaamVoor(toets.woorden, []);
      fs.writeFileSync(path.join(uit, `${n}.gif`), e.buf);
      fs.writeFileSync(path.join(uit, `${n}.json`), `${JSON.stringify({
        zin: toets.zin, naam, model: model || 'standaard', soort: e.soort, genre: e.genre, idee: e.idee, verhaal: e.verhaal, tekstplek: e.tekstplek,
        regie: e.regie, tekening: e.tekening, ms: e.ms, bytes: e.buf.length, scene: e.scene,
      }, null, 2)}\n`);
      const t = e.tekening;
      console.log(`${n}: ${e.soort} (regie ${e.regie}${t.route ? `, route ${t.route}` : ''}${t.kritiek ? `, zelfkritiek ${t.kritiek}` : ''}` +
        `${t.ok ? '' : `, tekening: ${t.reden}`}), concept ${t.ms?.concept ?? '-'} ms, kritiek ${t.ms?.kritiek ?? '-'} ms, totaal ${e.ms} ms, ${e.buf.length} bytes → ${n}.gif`);
    } catch (err) {
      fouten++;
      console.error(`${n}: mislukt: ${String(err?.message || err).slice(0, 160)}`);
    }
  }
  console.log(`Gemini: ${teller.verzoeken} verzoeken (${teller.ok} goed, ${teller.druk} met 503/429, ${teller.anders} anders), ${teller.geweigerd} niet verstuurd`);
  process.exit(fouten ? 1 : 0);
}

main();
