// Rooktest Emojigieterij: `/kroketgod emoji <zin>` giet een zin in een Slack-emoji (128×128 GIF op R2),
// efemeer, 3 punten en één per dag, en pas betaald als de GIF op R2 staat.
// Zie docs/superpowers/specs/2026-12-10-emojigieterij-design.md. Draaien: node scripts/rooktest/emojigieterij.js
'use strict';
const fs = require('fs');
const path = require('path');
const { gifInfo } = require('../../lib/memebeeld.js');

require('./harnas.js')(async (h) => {
  const laatsteAntwoord = () => h.antwoorden.at(-1);
  h.schrijf('instellingen.json', { weekendRust: false }); // ook op zaterdag en zondag te draaien
  h.schrijf('scores.json', { UA: 10, UB: 10, UC: 2, UD: 3 });

  // 1. Een emoji maken
  await h.commando('UA', 'emoji dit gaat naar HR');
  const a = laatsteAntwoord();
  const beeld = (a.blocks || []).find(b => b.type === 'image');
  h.ok(beeld && beeld.image_url.startsWith('https://beeld.voorbeeld.nl/emoji/ditgaatnaarhr-'), 'efemeer antwoord met de GIF op R2');
  h.ok(/`ditgaatnaarhr`/.test(JSON.stringify(a.blocks)), 'voorgestelde naam in het antwoord');
  const info = h.r2.length ? gifInfo(fs.readFileSync(path.join(h.uitmap, 'r2-1.gif'))) : null;
  h.ok(info && info.breedte === 128 && info.hoogte === 128 && info.lus === 0 && info.bytes < 125000 && info.duurMs < 10000, 'GIF 128×128, eindeloos, < 125 KB, < 10 s');
  h.ok(h.lees('scores.json').UA === 7, '3 punten eraf');
  h.ok(h.lees('emojigieterij.json').voorstellen.length === 1, 'voorstel vastgelegd');
  const log = JSON.stringify(h.lees('weekgebeurtenissen.json'));
  h.ok(/liet een emoji gieten/.test(log) && !/naar HR/i.test(log) && !/ditgaatnaarhr/.test(log), 'neutrale weekgebeurtenis zonder zin of naam');
  h.ok(h.posts.length === 0 || !h.posts.some(p => /ditgaatnaarhr/.test(p.text || '')), 'niets in het kanaal');
  h.ok(Object.values(h.lees('statistiekhistorie.json').dagen || {}).some(d => d.commandos?.emoji > 0), 'de commandoteller telt emoji mee');

  // 2. Tweede keer vandaag
  await h.commando('UA', 'emoji nog eentje');
  h.ok(/koelt af/.test(laatsteAntwoord().text) && h.lees('scores.json').UA === 7 && h.r2.length === 1, 'daglimiet, geen kosten');

  // 3. Naam van een lid
  await h.commando('UB', 'emoji shhh bravo');
  h.ok(/Namen van leden/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === 10, 'ledennaam geweigerd, geen kosten');

  // 4. Te weinig en precies genoeg punten
  await h.commando('UC', 'emoji hallo');
  h.ok(/U heeft er 2/.test(laatsteAntwoord().text), 'saldo te laag');
  await h.commando('UD', 'emoji wat een plezier');
  h.ok(h.lees('scores.json').UD === 0, 'met precies 3 punten mag het');

  // 5. Zonder zin: de laatste terug
  await h.commando('UA', 'emoji');
  h.ok((laatsteAntwoord().blocks || []).some(b => b.type === 'image' && b.image_url === beeld?.image_url), 'de laatste emoji opnieuw');

  // 6. Dubbelklik: twee tegelijk, één GIF
  h.schrijf('scores.json', { ...h.lees('scores.json'), UE: 10 });
  await Promise.all([h.commando('UE', 'emoji eerste'), h.commando('UE', 'emoji tweede')]);
  h.ok(h.lees('scores.json').UE === 7 && h.r2.length === 3, 'dubbelklik: één keer betaald, één GIF');

  // 7. Bezette naam (de bot onthoudt emoji.list tien minuten: eerst vergeten, dan telt de nieuwe lijst)
  let lijstAanroepen = 0;
  h.schakel.emoji = () => { lijstAanroepen++; return { watnouweer: 'https://x' }; };
  h.index.vergeetEmojiLijst();
  h.schrijf('scores.json', { ...h.lees('scores.json'), UF: 10 });
  await h.commando('UF', 'emoji wat nou weer');
  h.ok(/`watnouweer2`/.test(JSON.stringify(laatsteAntwoord().blocks)), 'bezette naam krijgt een cijfer');
  const lijst = await h.index.emojiLijst(h.client);
  h.ok(lijst.has('watnouweer') && lijstAanroepen === 1, 'emoji.list tien minuten onthouden');

  // 8. R2 faalt (en emoji.list ook): niets afgeschreven, geen limiet, geen voorstel
  h.schrijf('daglimieten.json', {});
  h.schakel.emoji = () => { throw new Error('missing_scope'); };
  h.index.vergeetEmojiLijst();
  h.schakel.fetch = async (url, opts) => (/r2\.cloudflarestorage/.test(url) && opts.method === 'PUT' ? { ok: false, status: 500 } : null);
  const voor = h.lees('scores.json').UB;
  const voorstellenVoor = h.lees('emojigieterij.json').voorstellen.length;
  await h.commando('UB', 'emoji het vet spat');
  h.ok(/niets afgeschreven/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === voor, 'R2-fout: geen kosten');
  h.ok(!h.lees('daglimieten.json').emoji?.UB && h.lees('emojigieterij.json').voorstellen.length === voorstellenVoor, 'R2-fout: geen limiet, geen voorstel');
  h.schakel.fetch = null;

  // 8b. emoji.list blijft kapot, R2 werkt weer: de emoji komt er toch, alleen zonder botsingscontrole
  await h.commando('UB', 'emoji het vet spat');
  h.ok((laatsteAntwoord().blocks || []).some(b => b.type === 'image') && h.lees('scores.json').UB === voor - 3, 'kapotte emoji.list: toch gegoten');

  // 9. Uitgeschakeld
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiGieterij: false });
  await h.commando('UB', 'emoji hallo daar');
  h.ok(/gesloten/.test(laatsteAntwoord().text), 'schakelaar uit');
});
