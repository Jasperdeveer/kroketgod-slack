// Rooktest Emojigieterij: `/kroketgod emoji <zin>` giet een zin in een Slack-emoji (128×128 GIF op R2),
// efemeer, 3 punten en één per dag, en pas betaald als de GIF op R2 staat. Daarna de dashboardkaart (8d-8g):
// gevonden in Slack, een andere naam koppelen, opnemen in de eigen lijst en weer schrappen.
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
  h.ok(a.response_type === 'ephemeral', 'het antwoord is efemeer');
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
  h.ok(laatsteAntwoord().response_type === 'ephemeral', 'ook een weigering is efemeer');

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
  h.ok(!/−3/.test(laatsteAntwoord().text + JSON.stringify(laatsteAntwoord().blocks)), 'de herhaling noemt geen kosten');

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

  // 8. R2 faalt (en emoji.list ook): niets afgeschreven, geen limiet, geen voorstel. De fout is een
  //    time-out van node-fetch, met de hele URL (en dus de emojinaam) in de melding: die mag de log niet in.
  h.schrijf('daglimieten.json', {});
  h.schakel.emoji = () => { throw new Error('missing_scope'); };
  h.index.vergeetEmojiLijst();
  h.schakel.fetch = async (url, opts) => {
    if (/r2\.cloudflarestorage/.test(url) && opts.method === 'PUT') throw Object.assign(new Error(`network timeout at: ${url}`), { name: 'FetchError', type: 'request-timeout' });
    return null;
  };
  const voor = h.lees('scores.json').UB;
  const voorstellenVoor = h.lees('emojigieterij.json').voorstellen.length;
  const waarschuwingen = [];
  const echteWarn = console.warn;
  console.warn = (...args) => { waarschuwingen.push(args.join(' ')); echteWarn(...args); };
  try { await h.commando('UB', 'emoji het vet spat'); } finally { console.warn = echteWarn; }
  const gietfout = waarschuwingen.find(w => /gieten mislukt/.test(w)) || '';
  h.ok(/request-timeout/.test(gietfout) && !waarschuwingen.some(w => /hetvetspat|emoji\/|cloudflarestorage/.test(w)), `R2-fout in de log, zonder naam of URL: ${gietfout}`);
  h.ok(/niets afgeschreven/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === voor, 'R2-fout: geen kosten');
  h.ok(!h.lees('daglimieten.json').emoji?.UB && h.lees('emojigieterij.json').voorstellen.length === voorstellenVoor, 'R2-fout: geen limiet, geen voorstel');
  h.schakel.fetch = null;

  // 8b. emoji.list blijft kapot, R2 werkt weer: de emoji komt er toch, alleen zonder botsingscontrole
  await h.commando('UB', 'emoji het vet spat');
  h.ok((laatsteAntwoord().blocks || []).some(b => b.type === 'image') && h.lees('scores.json').UB === voor - 3, 'kapotte emoji.list: toch gegoten');

  // 8c. Saldo-race: tijdens het uploaden geeft het lid zijn punten uit (bv. in het casino). Dan geen
  //     afschrijving van minder dan 3, geen limiet, geen voorstel en geen weekregel; het R2-bestand blijft wees.
  h.schrijf('daglimieten.json', {});
  h.schrijf('scores.json', { ...h.lees('scores.json'), UC: 10 });
  h.schakel.fetch = async (url, opts) => {
    if (/r2\.cloudflarestorage/.test(url) && opts.method === 'PUT') h.schrijf('scores.json', { ...h.lees('scores.json'), UC: 1 });
    return null; // de PUT zelf lukt gewoon
  };
  const r2Voor = h.r2.length;
  const voorstellenVoorRace = h.lees('emojigieterij.json').voorstellen.length;
  await h.commando('UC', 'emoji te laat betaald');
  h.schakel.fetch = null;
  h.ok(h.r2.length === r2Voor + 1 && /U heeft er 1/.test(laatsteAntwoord().text) && h.lees('scores.json').UC === 1, 'saldo-race: opnieuw geteld vóór het boeken, niets afgeschreven');
  h.ok(!h.lees('daglimieten.json').emoji?.UC && h.lees('emojigieterij.json').voorstellen.length === voorstellenVoorRace
    && !/Charlie liet een emoji gieten/.test(JSON.stringify(h.lees('weekgebeurtenissen.json'))), 'saldo-race: geen limiet, geen voorstel, geen weekregel');

  // 8d. Het dashboard: een mens voegde de emoji toe in Slack, de kaart ziet hem, de eigenaar neemt hem op en
  //     schrapt hem weer. De bot onthoudt emoji.list tien minuten: na elke nieuwe schakel.emoji eerst vergeten.
  h.schakel.emoji = { ditgaatnaarhr: 'https://x' };
  h.index.vergeetEmojiLijst();
  const d = await h.index.emojiGieterijDashboard(h.client);
  const v = d.voorstellen.find(x => x.naam === 'ditgaatnaarhr');
  h.ok(v && v.status === 'gevonden', 'dashboard ziet de toegevoegde emoji');
  h.ok(v && v.door === 'Alfa' && d.voorstellen[0].ts >= d.voorstellen.at(-1).ts && h.lees('emojigieterij.json').voorstellen.find(x => x.id === v.id).status === 'gevonden',
    'met de bijnaam van de aanvrager, nieuwste eerst, en de status bewaard');
  const teLang = await h.index.voerDashboardActie('emojiOpnemen', { id: v.id, betekenis: 'x'.repeat(201) });
  h.ok(/hoogstens 200 tekens/.test(teLang) && h.lees('emojigieterij.json').voorstellen.find(x => x.id === v.id).status === 'gevonden', `betekenis te lang: ${teLang}`);
  const msg = await h.index.voerDashboardActie('emojiOpnemen', { id: v.id, betekenis: 'een ongepaste opmerking, plagerig gemeld' });
  h.ok(h.lees('eigenemoji.json').lijst[0].naam === 'ditgaatnaarhr', `opgenomen (${msg})`);
  h.ok((await h.index.emojiGieterijDashboard(h.client)).eigen.some(e => e.naam === 'ditgaatnaarhr'), 'het dashboard toont hem in de eigen lijst');
  await h.index.voerDashboardActie('emojiSchrappen', { naam: 'ditgaatnaarhr' });
  h.ok(h.lees('eigenemoji.json').lijst.length === 0, 'weer geschrapt');
  h.ok(h.lees('emojigieterij.json').voorstellen.find(x => x.id === v.id).status === 'gevonden', 'geschrapt: het voorstel kan opnieuw worden opgenomen');
  h.ok((h.lees('auditlog.json').items || []).filter(x => x.endpoint === 'emojigieterij').length === 2, 'opnemen en schrappen staan in het audit-log');

  // 8e. Een andere naam koppelen: de mens koos in Slack "vetspat" in plaats van "hetvetspat".
  const vet = d.voorstellen.find(x => x.naam === 'hetvetspat');
  h.schakel.emoji = { vetspat: 'https://x' };
  h.index.vergeetEmojiLijst();
  const bezet = await h.index.voerDashboardActie('emojiKoppel', { id: vet.id, naam: 'ditgaatnaarhr' });
  h.ok(/ander voorstel/.test(bezet) && h.lees('emojigieterij.json').voorstellen.find(x => x.id === vet.id).naam === 'hetvetspat', `koppelen aan de naam van een ander voorstel: ${bezet}`);
  const nietDaar = await h.index.voerDashboardActie('emojiKoppel', { id: vet.id, naam: 'bestaatniet' });
  h.ok(/niet/.test(nietDaar) && h.lees('emojigieterij.json').voorstellen.find(x => x.id === vet.id).naam === 'hetvetspat', `koppelen aan een naam die Slack niet kent: ${nietDaar}`);
  await h.index.voerDashboardActie('emojiKoppel', { id: vet.id, naam: 'vetspat' });
  const gekoppeld = h.lees('emojigieterij.json').voorstellen.find(x => x.id === vet.id);
  h.ok(gekoppeld.naam === 'vetspat' && gekoppeld.status === 'gevonden', 'gekoppeld aan de naam in Slack');
  // Intussen in Slack verwijderd: de status blijft gevonden, maar opnemen kan niet (geen dode :naam: in de tekst).
  h.schakel.emoji = {};
  h.index.vergeetEmojiLijst();
  const weg = await h.index.voerDashboardActie('emojiOpnemen', { id: vet.id, betekenis: 'het vet spat' });
  h.ok(/niet \(meer\) in Slack/.test(weg) && !h.lees('eigenemoji.json').lijst.length, `opnemen van een emoji die uit Slack verdween: ${weg}`);

  // 8f. emoji.list kapot: het dashboard laadt toch, en een actie zegt dat Slack niet bereikbaar is.
  h.schakel.emoji = () => { throw new Error('ratelimited'); };
  h.index.vergeetEmojiLijst();
  const d2 = await h.index.emojiGieterijDashboard(h.client);
  h.ok(d2.slackBereikbaar === false && d2.voorstellen.length > 0, 'dashboard laadt ook zonder emoji.list');
  const zonderSlack = await h.index.voerDashboardActie('emojiOpnemen', { id: vet.id, betekenis: 'het vet spat' });
  h.ok(/Slack/.test(zonderSlack) && !h.lees('eigenemoji.json').lijst.length, `opnemen zonder Slack: ${zonderSlack}`);

  // 8g. Een hangende emoji.list houdt /api/stats niet op: hoogstens vier seconden, en twee polls delen één aanroep.
  let hangt = 0;
  const hangend = { emoji: { list: () => { hangt++; return new Promise(() => {}); } } };
  h.index.vergeetEmojiLijst();
  const begin = Date.now();
  const [d3] = await Promise.all([h.index.emojiGieterijDashboard(hangend), h.index.emojiGieterijDashboard(hangend)]);
  const duur = Date.now() - begin;
  h.ok(d3.slackBereikbaar === false && d3.voorstellen.length > 0 && duur < 6000 && hangt === 1, `hangende emoji.list: na ${duur} ms klaar, één aanroep`);
  h.index.vergeetEmojiLijst();

  // 9. Uitgeschakeld
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiGieterij: false });
  await h.commando('UB', 'emoji hallo daar');
  h.ok(/gesloten/.test(laatsteAntwoord().text), 'schakelaar uit');
});
