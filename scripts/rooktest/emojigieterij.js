// Rooktest Emojigieterij: `/kroketgod paneer <zin>` giet een zin in een Slack-emoji (128×128 GIF op R2),
// efemeer, 3 punten en één per dag, en pas betaald als de GIF op R2 staat. Daarna de dashboardkaart (8d-8g):
// gevonden in Slack, een andere naam koppelen, opnemen in de eigen lijst en weer schrappen. Herziening 3:
// het wachtritueel (r, r3, r4), het verhaal met de maker (v), een zin van alleen leestekens (z) en `emoji`
// als stille bijnaam van `paneer`. Herziening 4 (k): regie en tekening tegelijk, de tekening als soort
// 'tekening', elke mislukte tekening valt terug op de scène, en de schakelaar emojiTekening. Herziening 5
// (k5): het concept en de zelfkritiek op een nep-Gemini, de schakelaar emojiZelfkritiek, het ritueel over
// de langere wachttijd, en een Gemini met een 429 laat de keten tekenen. De spot-emoji
// (s1-s8): na een zondebok, een kaart of een casinoverlies op de hoogste inzet giet de Kroket God er zelf een.
// Zie docs/superpowers/specs/2026-12-10-emojigieterij-design.md. Draaien: node scripts/rooktest/emojigieterij.js
'use strict';
const fs = require('fs');
const path = require('path');
const { gifInfo } = require('../../lib/memebeeld.js');
const { RITUEEL } = require('../../lib/emojigieterij.js');

// Het taalmodel is nep: groq-sdk neemt bij het laden van index.js deze global fetch over. `model` bepaalt
// wat de regisseur te horen krijgt (mag ook een belofte zijn: een traag model); 'hang' antwoordt nooit
// (de deadline moet dan afkappen). `tekenaar` is de tweede aanroep (lib/tekening.js): standaard een
// onbruikbaar antwoord, zodat de gewone gevallen de scène van de regie tekenen. `open` telt de aanroepen
// die tegelijk lopen.
const model = { antwoord: null, verzoeken: [] };
const tekenaar = { antwoord: () => 'Vandaag teken ik niet.', verzoeken: [] };
// De spot-emoji (lib/spotemoji.js): één vraag voor scène, zin en sneer, herkend aan de aanvulling SPOT-EMOJI.
const spotter = { antwoord: () => 'geen json', verzoeken: [] };
// Andere modelvragen (het vonnis van de zondebok, de uitspraak over een kaart): pas in de spot-gevallen
// een vast antwoord, daarvoor een fout, zodat paneer geen onverwachte aanroepen doet.
const overig = { antwoord: null, verzoeken: [] };
const gelijk = { open: 0, piek: 0 };
const stijlScene = (idee = 'De kroket als beveiliger van het vetbad') => JSON.stringify({ soort: 'stijl', stijl: 'neon', idee });
const bouwScene = (idee = 'De kroket als belastinginspecteur die bonnetjes afkeurt') => JSON.stringify({
  soort: 'scene', idee, achtergrond: { soort: 'ruitjes', kleur1: '#1d3b8f', kleur2: '#0b5394' }, letter: 'anton', tekstKleur: '#ffe600',
  randKleur: '#000000', effect: 'schud', figuren: [{ teken: '🧾', plek: 'rondom', beweging: 'val' }], kroket: { mee: true, gezicht: 'gemeen' },
  grap: { soort: 'stempel' }, grapTekst: 'AFGEKEURD' });
model.antwoord = () => stijlScene();
globalThis.fetch = async (url, opts = {}) => {
  if (!String(url?.url ?? url).startsWith('http://127.0.0.1:9')) throw new Error('geen netwerk in de rooktest');
  const body = JSON.parse(opts.body || '{}');
  const systeem = body.messages?.find((m) => m.role === 'system')?.content || '';
  const vraag = body.messages?.filter((m) => m.role === 'user').map((m) => m.content).join('\n') || '';
  const wie = /SVG-code/.test(systeem) ? tekenaar : /SPOT-EMOJI/.test(systeem) ? spotter : /regisseur van de Emojigieterij/.test(systeem) ? model : overig.antwoord ? overig : null;
  if (!wie) throw new Error('onverwachte modelvraag in de emoji-rooktest');
  wie.verzoeken.push({ systeem, vraag });
  gelijk.open++;
  gelijk.piek = Math.max(gelijk.piek, gelijk.open);
  let inhoud;
  try { inhoud = await wie.antwoord(vraag); } finally { gelijk.open--; }
  if (inhoud === 'hang') { // zoals een echte fetch: pas klaar als de provider-timeout hem afbreekt
    return new Promise((_, nee) => {
      const breek = () => nee(Object.assign(new Error('afgebroken'), { name: 'AbortError' }));
      if (opts.signal?.aborted) breek(); else opts.signal?.addEventListener('abort', breek);
    });
  }
  return new Response(JSON.stringify({ id: 'nep', object: 'chat.completion', created: 0, model: body.model,
    choices: [{ index: 0, message: { role: 'assistant', content: inhoud }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }), { status: 200, headers: { 'content-type': 'application/json' } });
};

require('./harnas.js')(async (h) => {
  const laatsteAntwoord = () => h.antwoorden.at(-1);
  h.schrijf('instellingen.json', { weekendRust: false, emojiVoorIedereen: true }); // ook op zaterdag en zondag; niet de proefstand
  h.schrijf('scores.json', { UA: 10, UB: 10, UC: 2, UD: 3 });

  // 1. Een emoji maken
  await h.commando('UA', 'paneer dit gaat naar HR');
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
  h.ok(Object.values(h.lees('statistiekhistorie.json').dagen || {}).some(d => d.commandos?.paneer > 0), 'de commandoteller telt paneer mee');

  // 2. Tweede keer vandaag
  await h.commando('UA', 'paneer nog eentje');
  h.ok(/koelt af/.test(laatsteAntwoord().text) && h.lees('scores.json').UA === 7 && h.r2.length === 1, 'daglimiet, geen kosten');
  h.ok(laatsteAntwoord().response_type === 'ephemeral', 'ook een weigering is efemeer');

  // 3. Naam van een lid
  await h.commando('UB', 'paneer shhh bravo');
  h.ok(/Namen van leden/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === 10, 'ledennaam geweigerd, geen kosten');

  // 4. Te weinig en precies genoeg punten
  await h.commando('UC', 'paneer hallo');
  h.ok(/U heeft er 2/.test(laatsteAntwoord().text), 'saldo te laag');
  await h.commando('UD', 'paneer wat een plezier');
  h.ok(h.lees('scores.json').UD === 0, 'met precies 3 punten mag het');

  // 5. Zonder zin: de laatste terug
  await h.commando('UA', 'paneer');
  h.ok((laatsteAntwoord().blocks || []).some(b => b.type === 'image' && b.image_url === beeld?.image_url), 'de laatste emoji opnieuw');
  h.ok(!/−3/.test(laatsteAntwoord().text + JSON.stringify(laatsteAntwoord().blocks)), 'de herhaling noemt geen kosten');

  // 6. Dubbelklik: twee tegelijk, één GIF
  h.schrijf('scores.json', { ...h.lees('scores.json'), UE: 10 });
  await Promise.all([h.commando('UE', 'paneer eerste'), h.commando('UE', 'paneer tweede')]);
  h.ok(h.lees('scores.json').UE === 7 && h.r2.length === 3, 'dubbelklik: één keer betaald, één GIF');

  // 7. Bezette naam (de bot onthoudt emoji.list tien minuten: eerst vergeten, dan telt de nieuwe lijst)
  let lijstAanroepen = 0;
  h.schakel.emoji = () => { lijstAanroepen++; return { watnouweer: 'https://x' }; };
  h.index.vergeetEmojiLijst();
  h.schrijf('scores.json', { ...h.lees('scores.json'), UF: 10 });
  await h.commando('UF', 'paneer wat nou weer');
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
  try { await h.commando('UB', 'paneer het vet spat'); } finally { console.warn = echteWarn; }
  const gietfout = waarschuwingen.find(w => /gieten mislukt/.test(w)) || '';
  h.ok(/request-timeout/.test(gietfout) && !waarschuwingen.some(w => /hetvetspat|emoji\/|cloudflarestorage/.test(w)), `R2-fout in de log, zonder naam of URL: ${gietfout}`);
  h.ok(/niets afgeschreven/.test(laatsteAntwoord().text) && h.lees('scores.json').UB === voor, 'R2-fout: geen kosten');
  h.ok(!h.lees('daglimieten.json').emoji?.UB && h.lees('emojigieterij.json').voorstellen.length === voorstellenVoor, 'R2-fout: geen limiet, geen voorstel');
  h.schakel.fetch = null;

  // 8b. emoji.list blijft kapot, R2 werkt weer: de emoji komt er toch, alleen zonder botsingscontrole
  await h.commando('UB', 'paneer het vet spat');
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
  await h.commando('UC', 'paneer te laat betaald');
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

  // 10. De regisseur. Elk geval krijgt een vers lid met 20 punten; de limiet wordt per geval gewist.
  const vers = (u) => { h.schrijf('daglimieten.json', {}); h.schrijf('scores.json', { ...h.lees('scores.json'), [u]: 20 }); return u; };
  const voorstelVan = (u) => h.lees('emojigieterij.json').voorstellen.filter((x) => x.userId === u).at(-1);
  const haken = h.index.emojiHaken;
  h.schakel.emoji = {}; h.index.vergeetEmojiLijst();
  const heeftScenebeeld = fs.existsSync(path.join(__dirname, '../../lib/scenebeeld.js'));

  // (a) een goede stijl-scène van het model: emoji, idee in het voorstel, dashboard toont het
  let u = vers('UA'); model.antwoord = () => stijlScene('Kroket bewaakt de frituur'); model.verzoeken.length = 0;
  await h.commando(u, 'paneer regie eerste');
  let v10 = voorstelVan(u);
  h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && h.lees('scores.json').UA === 17, '(a) goede scène: emoji gemaakt, 3 punten eraf');
  h.ok(v10 && v10.idee === 'Kroket bewaakt de frituur' && v10.genre === 'neon', `(a) voorstel heeft het idee en de stijl (${v10 && v10.genre})`);
  let dash = (await h.index.emojiGieterijDashboard(h.client)).voorstellen.find((x) => x.id === v10.id);
  h.ok(dash && dash.idee === 'Kroket bewaakt de frituur' && dash.soort === 'stijl', '(a)/(j) dashboard toont idee en soort stijl');
  h.ok(model.verzoeken.length === 1, '(a) één modelaanroep per emoji');

  // (a2) een bouwscène: gemaakt door lib/scenebeeld.js (Task 10)
  u = vers('UB'); model.antwoord = () => bouwScene();
  await h.commando(u, 'paneer bonnetjes afkeuren');
  v10 = voorstelVan(u);
  h.ok(heeftScenebeeld && (laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && v10.genre === 'scene' && v10.idee === 'De kroket als belastinginspecteur die bonnetjes afkeurt',
    `(a2) bouwscène via scenebeeld, genre 'scene' (scenebeeld aanwezig: ${heeftScenebeeld}, genre ${v10 && v10.genre})`);
  dash = (await h.index.emojiGieterijDashboard(h.client)).voorstellen.find((x) => x.id === v10.id);
  h.ok(dash && dash.soort === 'scène', '(a2)/(j) dashboard toont soort scène');

  // (b) onzin van het model: de lokale regisseur neemt over, toch een emoji, precies 3 punten
  u = vers('UC'); model.antwoord = () => 'dit is helemaal geen JSON, sorry'; 
  await h.commando(u, 'paneer onzin vanuit het model');
  h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && h.lees('scores.json').UC === 17, '(b) onzin: lokale regisseur, toch een emoji, precies 3 punten');
  v10 = voorstelVan(u);
  h.ok(v10 && /^Lokale regie/.test(v10.idee || ''), `(b) het idee komt van de lokale regie: ${v10 && v10.idee}`);
  const verhaalB = (laatsteAntwoord().blocks || []).find((b) => /^📜/.test(b.text?.text || ''))?.text.text || '';
  h.ok(/Charlie/.test(verhaalB), `(b)/(v) ook de lokale regie vertelt een verhaal met de bijnaam: ${verhaalB}`);

  // (c) het model hangt: binnen de deadline (testhaak, 400 ms) neemt de lokale regisseur over
  u = vers('UD'); model.antwoord = () => 'hang'; haken.regieDeadlineMs = 400;
  const t0 = Date.now();
  await h.commando(u, 'paneer model hangt');
  const duurC = Date.now() - t0;
  haken.regieDeadlineMs = 20_000;
  h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && h.lees('scores.json').UD === 17 && duurC < 3000, `(c) hangend model: lokale regie na ${duurC} ms, 3 punten`);

  // (d) het tekenen van de scène gooit (testhaak): de tweede poging met een complete stijl slaagt
  u = vers('UE'); model.antwoord = () => bouwScene('Scène die niet getekend kan worden'); haken.tekenFout = 1;
  await h.commando(u, 'paneer tekenen faalt');
  v10 = voorstelVan(u);
  h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && h.lees('scores.json').UE === 17 && v10 && v10.genre !== 'scene' && v10.genre !== 'tekening' && v10.idee === `tweede poging: stijl ${v10.genre}`,
    `(d) tekenen gooit: tweede poging met stijl ${v10 && v10.genre}, idee zegt eerlijk wat getekend is`);

  // (h1) de App Home krijgt geen wachtbericht: die publiceert pas aan het eind, het bericht bleef dan staan
  u = vers('UF'); model.antwoord = () => stijlScene();
  const homeAntwoorden = [];
  await h.handlers.command['/kroketgod']({ command: { user_id: u, text: 'paneer vanuit huis', channel_id: 'CKANAAL', channel_name: 'kroket-illuminati', trigger_id: 't', bron: 'home' },
    ack: async () => {}, respond: async (r) => { homeAntwoorden.push(typeof r === 'string' ? { text: r } : r); }, client: h.client });
  h.ok(homeAntwoorden.length === 1 && (homeAntwoorden[0].blocks || []).some((b) => b.type === 'image') && !homeAntwoorden.some((r) => /borrelt|ragout|paneermeel|Sssss/.test(r.text || ''))
    && !homeAntwoorden[0].replace_original, '(h1) App Home: alleen het eindantwoord, geen ritueel en niets te vervangen');

  // (e) ook de tweede poging gooit: foutmelding, geen kosten, geen limiet, geen voorstel
  u = vers('UF'); haken.tekenFout = 2;
  const voorstellenVoorE = h.lees('emojigieterij.json').voorstellen.length;
  await h.commando(u, 'paneer alles faalt');
  haken.tekenFout = 0;
  h.ok(/niets afgeschreven/.test(laatsteAntwoord().text) && h.lees('scores.json').UF === 20 && !h.lees('daglimieten.json').emoji?.UF
    && h.lees('emojigieterij.json').voorstellen.length === voorstellenVoorE, '(e) beide pogingen gooien: foutmelding, geen kosten, geen limiet, geen voorstel');

  // (f) de vraag bevat de zin omheind en de ideeën van eerdere emoji
  u = vers('UA'); model.antwoord = () => stijlScene('Nieuw idee over de zaterdag'); model.verzoeken.length = 0;
  await h.commando(u, 'paneer een heel nieuwe zin');
  const vraag = (model.verzoeken[0] || {}).vraag || '';
  h.ok(/ONVERTROUWDE_DATA/.test(vraag) && /een heel nieuwe zin/.test(vraag), '(f) de zin staat omheind in de vraag');
  h.ok(/Kroket bewaakt de frituur/.test(vraag) && /De kroket als belastinginspecteur/.test(vraag), '(f) de ideeën van eerdere emoji gaan mee');

  // (g) eerst een efemeer wachtbericht, dan het antwoord; bij een weigering geen wachtbericht. De stappen
  //     van het ritueel staan hier stil (een minuut per stap), zodat er precies twee berichten zijn.
  u = vers('UB'); model.antwoord = () => stijlScene('Wachten op de frituur'); haken.ritueelMs = 60_000;
  const aantalVoor = h.antwoorden.length;
  await h.commando(u, 'paneer wachtbericht eerst');
  haken.ritueelMs = 2500;
  const nieuw = h.antwoorden.slice(aantalVoor);
  h.ok(nieuw.length === 2 && nieuw[0].text === RITUEEL[0] && nieuw[0].response_type === 'ephemeral' && nieuw[1].blocks && nieuw[1].response_type === 'ephemeral',
    `(g) efemeer wachtbericht, daarna het antwoord (${nieuw.length} berichten)`);
  const aantalNa = h.antwoorden.length;
  await h.commando(u, 'paneer tweede keer vandaag');
  h.ok(h.antwoorden.length === aantalNa + 1 && /koelt af/.test(laatsteAntwoord().text), '(g) een weigering krijgt geen wachtbericht');

  // (j) elk voorstel heeft een soort (stijl, scène)
  const alle = (await h.index.emojiGieterijDashboard(h.client)).voorstellen;
  h.ok(alle.length > 0 && alle.every((x) => ['stijl', 'scène', 'tekening'].includes(x.soort)), '(j) elk voorstel toont zijn soort');
  model.antwoord = () => stijlScene();

  // (r) het ritueel: het wachtbericht, hoogstens drie stappen die het vervangen en het eindantwoord dat het
  //     laatste vervangt. Samen hoogstens vijf antwoorden (Slack: vijf per response_url); na afloop niets meer.
  //     Een traag model (120 ms) en stappen van 15 ms (testhaak): alle drie de stappen komen aan de beurt.
  const ritueelVan = async (u, text) => {
    const antwoorden = [];
    await h.handlers.command['/kroketgod']({ command: { user_id: u, text, channel_id: 'CKANAAL', channel_name: 'kroket-illuminati', trigger_id: 't' },
      ack: async () => {}, respond: async (r) => { antwoorden.push(typeof r === 'string' ? { text: r } : r); }, client: h.client });
    const klaar = antwoorden.length;
    await h.wacht(120); // staat de klok echt stil?
    return { antwoorden, naAfloop: antwoorden.length - klaar };
  };
  u = vers('UC'); haken.ritueelMs = 15;
  model.antwoord = async () => { await h.wacht(120); return stijlScene('Het ritueel van het vet'); };
  let rit = await ritueelVan(u, 'paneer het ritueel');
  let [eerste, ...vervangers] = rit.antwoorden;
  h.ok(rit.antwoorden.length === 5 && rit.naAfloop === 0, `(r) ritueel: ${rit.antwoorden.length} antwoorden (hoogstens 5), daarna stil (${rit.naAfloop} na afloop)`);
  h.ok(eerste?.text === RITUEEL[0] && !eerste.replace_original && vervangers.map((r) => r.text).slice(0, 3).join('|') === RITUEEL.slice(1).join('|'),
    '(r) eerst het wachtbericht, dan de drie stappen in volgorde');
  h.ok(rit.antwoorden.every((r) => r.response_type === 'ephemeral') && vervangers.every((r) => r.replace_original === true),
    '(r) alles efemeer, en elk volgend antwoord vervangt het vorige');
  h.ok((rit.antwoorden.at(-1).blocks || []).some((b) => b.type === 'image'), '(r) het eindantwoord (met replace_original) is de emoji');
  // Ook een foutmelding na het wachtbericht vervangt het, en het ritueel stopt.
  u = vers('UC'); haken.tekenFout = 2;
  rit = await ritueelVan(u, 'paneer het ritueel faalt');
  haken.tekenFout = 0;
  h.ok(rit.antwoorden.length <= 5 && rit.naAfloop === 0 && /niets afgeschreven/.test(rit.antwoorden.at(-1).text) && rit.antwoorden.at(-1).replace_original === true,
    `(r) een mislukte emoji: de foutmelding vervangt het wachtbericht (${rit.antwoorden.length} antwoorden)`);
  haken.ritueelMs = 2500;

  // (r3) stop() is hard. Een snel model (20 ms) en een Slack die elke stap pas na 300 ms aanneemt: bij het
  //      eindantwoord is er een stap onderweg en staan er stappen in de rij. Verwacht: de stap onderweg wordt
  //      afgewacht, de rij niet meer gestart, en het eindantwoord (met replace_original) komt als laatste aan.
  //      Geteld wordt wat Slack aannam, in die volgorde: zo ziet de test wat Slack ziet.
  const isStap = (a) => a.replace_original === true && RITUEEL.includes(a.text);
  const isEind = (a) => (a.blocks || []).some((b) => b.type === 'image');
  const slackRitueel = async (u, text, vertraag) => {
    const verzonden = [], aangekomen = [];
    const t0 = Date.now();
    const klaar = h.handlers.command['/kroketgod']({ command: { user_id: u, text, channel_id: 'CKANAAL', channel_name: 'kroket-illuminati', trigger_id: 't' },
      ack: async () => {}, respond: async (r) => {
        const a = typeof r === 'string' ? { text: r } : r;
        verzonden.push(a);
        await vertraag(a);
        aangekomen.push(a);
      }, client: h.client }).then(() => true);
    const opTijd = await Promise.race([klaar, h.wacht(5000).then(() => false)]); // een hangende gieterij houdt de test niet op
    const duur = Date.now() - t0;
    const bijEinde = aangekomen.length;
    await h.wacht(700); // komt er na het eindantwoord nog iets aan?
    return { verzonden, aangekomen, duur, opTijd, naAfloop: aangekomen.length - bijEinde };
  };
  u = vers('UA'); haken.ritueelMs = 15; haken.ritueelStopMs = 500;
  model.antwoord = async () => { await h.wacht(20); return stijlScene('Het vet stopt hard'); };
  const hard = await slackRitueel(u, 'paneer het vet stopt hard', (a) => (isStap(a) ? h.wacht(300) : null));
  h.ok(hard.opTijd && hard.verzonden.length <= 5 && hard.naAfloop === 0, `(r3) trage Slack: ${hard.verzonden.length} antwoorden (hoogstens 5), ${hard.naAfloop} na afloop`);
  h.ok(isEind(hard.aangekomen.at(-1)) && hard.aangekomen.at(-1).replace_original === true,
    `(r3) het eindantwoord komt als laatste aan, met replace_original (${hard.verzonden.filter(isStap).length} stappen verzonden, volgorde: ${hard.aangekomen.map((a) => (isEind(a) ? 'eind' : isStap(a) ? 'stap' : 'wacht')).join(' ')})`);

  // (r4) Slack hangt: het wachtbericht en de stappen komen nooit terug. De gieterij wacht hoogstens
  //      ritueelStopMs (testhaak, 300 ms) en gaat dan door: het eindantwoord wordt verstuurd, het slot gaat eraf.
  u = vers('UB'); haken.ritueelStopMs = 300;
  const hangSlack = await slackRitueel(u, 'paneer slack hangt', (a) => (RITUEEL.includes(a.text) ? new Promise(() => {}) : null));
  h.ok(hangSlack.opTijd && hangSlack.duur < 2500, `(r4) hangende Slack: de gieterij is na ${hangSlack.duur} ms klaar`);
  h.ok(isEind(hangSlack.verzonden.at(-1)) && hangSlack.verzonden.at(-1).replace_original === true && hangSlack.aangekomen.some(isEind),
    '(r4) het eindantwoord wordt toch verstuurd');
  await h.commando(u, 'paneer nog eentje');
  h.ok(/koelt af/.test(laatsteAntwoord().text), `(r4) het slot is eraf: een tweede verzoek hoort de daglimiet, niet "bezig" (${laatsteAntwoord().text})`);
  haken.ritueelMs = 2500; haken.ritueelStopMs = 3000;
  model.antwoord = () => stijlScene();

  // (v) het verhaal: de maker is de hoofdpersoon, bij zijn bijnaam. Van het model als het hem noemt, anders
  //     een lokaal sjabloon. Alleen in het antwoord: niet in de staat, niet in de weekgebeurtenis.
  const verhaalIn = (a) => (a.blocks || []).find((b) => /^📜/.test(b.text?.text || ''))?.text.text || '';
  const metVerhaal = (verhaal) => JSON.stringify({ ...JSON.parse(stijlScene('Een verhaal uit het vet')), verhaal });
  u = vers('UD'); model.antwoord = () => metVerhaal('De Kroket God doopte Delta in de mosterd. Delta noemt het sindsdien een spadag.'); model.verzoeken.length = 0;
  await h.commando(u, 'paneer vertel eens wat');
  const vraagV = model.verzoeken[0]?.vraag || '';
  h.ok(/Bijnaam van de maker[^\n]*\nDelta\n⟦\/ONVERTROUWDE_DATA⟧/.test(vraagV), '(v) de bijnaam van de maker staat omheind in de vraag');
  h.ok(verhaalIn(laatsteAntwoord()).includes('Delta noemt het sindsdien een spadag'), `(v) het verhaal van het model, met de bijnaam: ${verhaalIn(laatsteAntwoord())}`);
  u = vers('UE'); model.antwoord = () => metVerhaal('Een onbekende viel in het vet.');
  await h.commando(u, 'paneer nog een verhaal');
  const lokaal = verhaalIn(laatsteAntwoord());
  h.ok(/Echo/.test(lokaal) && !/onbekende/.test(lokaal), `(v) een verhaal zonder de maker wordt een lokaal verhaal met de bijnaam: ${lokaal}`);
  const opgeslagen = JSON.stringify(h.lees('emojigieterij.json')) + JSON.stringify(h.lees('weekgebeurtenissen.json'));
  h.ok(!/spadag|onbekende/.test(opgeslagen) && !opgeslagen.includes(lokaal), '(v) het verhaal staat niet in de staat en niet in de weekgebeurtenis');
  model.antwoord = () => stijlScene();

  // (z) een zin van alleen leestekens: een nette weigering, zonder kosten, limiet, wachtbericht of GIF
  u = vers('UF');
  const voorZ = h.antwoorden.length, r2Z = h.r2.length;
  await h.commando(u, 'paneer !?');
  await h.commando(u, 'paneer -');
  const weigeringZ = h.antwoorden.slice(voorZ);
  h.ok(weigeringZ.length === 2 && weigeringZ.every((a) => /letter of cijfer/.test(a.text) && a.response_type === 'ephemeral') && h.lees('scores.json').UF === 20
    && h.r2.length === r2Z && !h.lees('daglimieten.json').emoji?.UF, `(z) alleen leestekens: geweigerd zonder kosten (${weigeringZ.map((a) => a.text).join(' | ')})`);

  // (k) De tekening (Herziening 4). Een handgemaakte tekening die door schoonTekening en keurTekening komt.
  const TEKENING = `BEELD: Een kroket zwaait onder een draaiende zon.
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><defs><linearGradient id="lucht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf4a"/><stop offset="1" stop-color="#ff7a1a"/></linearGradient></defs>
<rect width="480" height="480" fill="url(#lucht)"/><path d="M0,380 Q240,330 480,380 L480,480 L0,480 Z" fill="#7cc242" stroke="#2b0d03" stroke-width="8"/>
<g id="beweeg-draai-1"><circle cx="400" cy="90" r="45" fill="#fff36b" stroke="#2b0d03" stroke-width="8"/><path d="M400,30 L400,10 M460,90 L475,90 M340,90 L325,90" stroke="#2b0d03" stroke-width="8"/></g>
<rect x="150" y="150" width="180" height="230" rx="80" fill="#d98c35" stroke="#2b0d03" stroke-width="10"/>
<circle cx="205" cy="230" r="24" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/><circle cx="275" cy="230" r="24" fill="#ffffff" stroke="#2b0d03" stroke-width="6"/>
<circle cx="210" cy="234" r="10" fill="#2b0d03"/><circle cx="270" cy="234" r="10" fill="#2b0d03"/><path d="M200,300 Q240,340 280,300" fill="#c0392b" stroke="#2b0d03" stroke-width="8"/>
<g id="beweeg-wiebel-2"><path d="M330,260 L400,200" stroke="#2b0d03" stroke-width="18" stroke-linecap="round"/><circle cx="405" cy="195" r="18" fill="#d98c35" stroke="#2b0d03" stroke-width="6"/></g>
<ellipse cx="240" cy="395" rx="110" ry="14" fill="#3e7a1f" opacity="0.6"/></svg>`;
  const VLAK = `<svg viewBox="0 0 480 480"><rect width="480" height="480" fill="#ff0000"/>${Array.from({ length: 8 }, (_, i) => `<circle cx="${60 + i * 50}" cy="240" r="20" fill="#ff0000"/>`).join('')}</svg>`;
  const bouwMetVerhaal = (idee, verhaal) => JSON.stringify({ ...JSON.parse(bouwScene(idee)), verhaal });
  const laatsteGif = () => (h.r2.length ? gifInfo(fs.readFileSync(path.join(h.uitmap, `r2-${h.r2.length}.gif`))) : null);

  // (k1) regie en tekening tegelijk (elk 150 ms): soort tekening in het voorstel en op het dashboard, het
  //      antwoord met de GIF en het verhaal van de regie, precies 3 punten
  u = vers('UA');
  model.antwoord = async () => { await h.wacht(150); return bouwMetVerhaal('Kroket als portier', 'Alfa stempelde de hele frituur af.'); };
  tekenaar.antwoord = async () => { await h.wacht(150); return TEKENING; };
  model.verzoeken.length = 0; tekenaar.verzoeken.length = 0; gelijk.piek = 0;
  await h.commando(u, 'paneer de frituur danst');
  v10 = voorstelVan(u);
  const gifK = laatsteGif();
  h.ok(v10 && v10.genre === 'tekening' && v10.idee === 'Tekening: Een kroket zwaait onder een draaiende zon.' && h.lees('scores.json').UA === 17,
    `(k1) de tekening: genre tekening, idee uit de BEELD-regel, 3 punten (${v10 && v10.genre}, ${v10 && v10.idee})`);
  h.ok(model.verzoeken.length === 1 && tekenaar.verzoeken.length === 1 && gelijk.piek === 2, `(k1) één regie- en één tekenaanroep, tegelijk (piek ${gelijk.piek})`);
  const tekenVraagK = tekenaar.verzoeken[0]?.vraag || '';
  h.ok(/ONVERTROUWDE_DATA[\s\S]*de frituur danst/.test(tekenVraagK) && /(onderste|bovenste) 130 pixels/.test(tekenVraagK), '(k1) de tekenvraag: de zin omheind en de plek van de ondertitel');
  h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && verhaalIn(laatsteAntwoord()).includes('Alfa stempelde de hele frituur af.'),
    `(k1) het antwoord: de GIF en het verhaal van de regie (${verhaalIn(laatsteAntwoord())})`);
  h.ok(gifK && gifK.breedte === 128 && gifK.hoogte === 128 && gifK.lus === 0 && gifK.bytes < 125000 && gifK.duurMs < 10000, `(k1) de GIF op R2: 128×128, eindeloos, < 125 KB, < 10 s (${gifK && gifK.bytes} bytes)`);
  dash = (await h.index.emojiGieterijDashboard(h.client)).voorstellen.find((x) => x.id === v10.id);
  h.ok(dash && dash.soort === 'tekening' && dash.idee === v10.idee, '(k1) het dashboard toont soort tekening');

  // (k1b) een tekening op een stijl-regie: effect, grap en letter van de lokale regie (niet de standaard
  //       pop en flits van valideer), het verhaal van de regie. Vast toeval (0.3), zodat de lokale regie
  //       hier na te rekenen is.
  const regisseur = require('../../lib/regisseur.js');
  u = vers('UB'); haken.rng = () => 0.3; haken.getekend = [];
  model.antwoord = () => JSON.stringify({ soort: 'stijl', stijl: 'neon', idee: 'Neon boven de frituur', verhaal: 'Bravo zag het neon en vluchtte.' });
  tekenaar.antwoord = () => TEKENING;
  await h.commando(u, 'paneer het neon brandt');
  const verwacht = regisseur.lokaleRegie('het neon brandt', () => 0.3, { maker: 'Bravo' });
  const tekeningK = haken.getekend.find((x) => x.soort === 'tekening');
  haken.rng = null; haken.getekend = null;
  h.ok(tekeningK && tekeningK.effect === verwacht.effect && tekeningK.grap.soort === verwacht.grap.soort && tekeningK.letter === verwacht.letter
    && !(tekeningK.effect === regisseur.STANDAARD.effect && tekeningK.grap.soort === regisseur.STANDAARD.grap.soort),
    `(k1b) stijl-regie: effect, grap en letter van de lokale regie (${tekeningK && `${tekeningK.effect}/${tekeningK.grap.soort}/${tekeningK.letter}`})`);
  h.ok(voorstelVan(u)?.genre === 'tekening' && verhaalIn(laatsteAntwoord()).includes('Bravo zag het neon en vluchtte.'), '(k1b) stijl-regie: een tekening, met het verhaal van de regie');

  // (k2) elke mislukte tekening (onbruikbaar, afgekeurd, te laat) valt terug op de scène van de regie: precies
  //      3 punten buiten het testkanaal, niets in het testkanaal
  model.antwoord = () => bouwScene('Kroket als terugval');
  haken.tekenDeadlineMs = 400;
  for (const [i, [wat, antwoord]] of [['onbruikbaar', () => 'Sorry, geen SVG vandaag.'], ['afgekeurd', () => VLAK], ['te laat', () => 'hang']].entries()) {
    u = vers(['UB', 'UC', 'UD'][i]); tekenaar.antwoord = antwoord;
    const t0K = Date.now();
    await h.commando(u, `paneer terugval ${i + 1}`);
    const duurK = Date.now() - t0K;
    v10 = voorstelVan(u);
    h.ok((laatsteAntwoord().blocks || []).some((b) => b.type === 'image') && v10 && v10.genre === 'scene' && v10.idee === 'Kroket als terugval'
      && h.lees('scores.json')[u] === 17 && duurK < 4000, `(k2) tekening ${wat}: de scène van de regie, precies 3 punten, na ${duurK} ms (${v10 && v10.genre})`);
  }
  tekenaar.antwoord = () => VLAK;
  h.schrijf('scores.json', { ...h.lees('scores.json'), UE: 20 });
  const voorTestK = (h.lees('emojigieterij.json').voorstellen || []).length;
  const testAntwoorden = [];
  await h.handlers.command['/kroketgod']({ command: { user_id: 'UE', text: 'paneer terugval in de test', channel_id: 'CTEST', channel_name: 'bruin-schaap', trigger_id: 't' },
    ack: async () => {}, respond: async (r) => { testAntwoorden.push(typeof r === 'string' ? { text: r } : r); }, client: h.client });
  const nieuwsteK = (h.lees('emojigieterij.json').voorstellen || []).at(-1);
  h.ok((testAntwoorden.at(-1)?.blocks || []).some((b) => b.type === 'image') && h.lees('scores.json').UE === 20 && (h.lees('emojigieterij.json').voorstellen || []).length === voorTestK + 1
    && nieuwsteK.genre === 'scene', '(k2) afgekeurde tekening in het testkanaal: de scène, niets afgeschreven');
  haken.tekenDeadlineMs = 25_000;

  // (k3) emojiTekening uit (dashboard): geen tekenaanroep, alleen de regie
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiTekening: false });
  u = vers('UF'); tekenaar.antwoord = () => TEKENING; tekenaar.verzoeken.length = 0; model.verzoeken.length = 0;
  await h.commando(u, 'paneer zonder tekening');
  v10 = voorstelVan(u);
  h.ok(tekenaar.verzoeken.length === 0 && model.verzoeken.length === 1 && v10 && v10.genre === 'scene' && h.lees('scores.json').UF === 17,
    `(k3) tekening uit: geen tekenaanroep, de scène van de regie (${tekenaar.verzoeken.length} tekenaanroepen)`);
  h.ok((await h.index.emojiGieterijDashboard(h.client)).tekening === false, '(k3) het dashboard ziet de schakelaar uit');
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiTekening: true });
  tekenaar.antwoord = () => 'Vandaag teken ik niet.';
  model.antwoord = () => stijlScene();

  // (k5) Herziening 5: eerst het concept op Gemini, dan de zelfkritiek. Gemini is nep (node-fetch, via de
  //      schakelaar van het harnas) en heeft één nepsleutel: de regie (die nu ook eerst bij Gemini aanklopt),
  //      het concept (herkend aan CONCEPT: en het tekstvak), de zelfkritiek (het bericht met een beeld) en
  //      de tekening van Herziening 4 (SVG-code) krijgen elk hun eigen antwoord.
  const STUDIO = (achter) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<rect width="480" height="480" fill="${achter}"/><rect x="0" y="300" width="480" height="180" fill="#0b1d4a"/>
<rect x="270" y="60" width="180" height="140" fill="#9ad0ff" stroke="#2b0d03" stroke-width="6"/>
<g id="beweeg-wiebel-1"><rect x="40" y="60" width="200" height="250" rx="90" fill="#d98c35" stroke="#2b0d03" stroke-width="8"/>
<circle cx="105" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/><circle cx="175" cy="150" r="20" fill="#ffffff" stroke="#2b0d03" stroke-width="5"/>
<circle cx="105" cy="152" r="8" fill="#2b0d03"/><circle cx="175" cy="152" r="8" fill="#2b0d03"/>
<path d="M100,230 Q140,260 180,230" fill="none" stroke="#2b0d03" stroke-width="8" stroke-linecap="round"/></g>
<g id="beweeg-puls-2"><circle cx="430" cy="250" r="16" fill="#ff2a2a" stroke="#2b0d03" stroke-width="4"/></g>
<rect id="tekstvak" x="20" y="340" width="440" height="110" fill="#ffffff"/><rect x="20" y="320" width="120" height="24" fill="#d7191c"/></svg>`;
  const gemini = { verzoeken: [] };
  const geminiStandaard = () => {
    gemini.concept = () => `CONCEPT: Een nieuwsuitzending met de kroket als verdachte.\nLETTER: anton\n${STUDIO('#1d3b8f')}`;
    gemini.kritiek = () => `KRITIEK: De studio is roder.\nCONCEPT: Breaking news: de kroket is ontsnapt.\nLETTER: dejavu\n${STUDIO('#8f1d1d')}`;
    gemini.verzoeken.length = 0; tekenaar.verzoeken.length = 0;
  };
  const vanGemini = (wie) => gemini.verzoeken.filter((x) => x.wie === wie);
  h.schakel.fetch = async (url, opts) => {
    if (!/generativelanguage\.googleapis\.com/.test(url)) return null;
    const body = JSON.parse(opts.body || '{}');
    const systeem = body.messages?.find((m) => m.role === 'system')?.content || '';
    const vraag = body.messages?.find((m) => m.role === 'user')?.content;
    const wie = Array.isArray(vraag) ? 'kritiek' : /CONCEPT:/.test(systeem) && /tekstvak/.test(systeem) ? 'concept'
      : /SVG-code/.test(systeem) ? 'tekenaar' : /regisseur van de Emojigieterij/.test(systeem) ? 'regie' : null;
    if (!wie) return { ok: false, status: 500, text: async () => 'onverwachte vraag', json: async () => ({}) };
    gemini.verzoeken.push({ wie, body });
    if (wie === 'tekenaar') tekenaar.verzoeken.push({ systeem, vraag });
    const inhoud = await (wie === 'regie' ? model.antwoord() : wie === 'tekenaar' ? tekenaar.antwoord() : gemini[wie]());
    if (inhoud === '429') return { ok: false, status: 429, text: async () => 'Too Many Requests', json: async () => ({}) };
    return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ index: 0, message: { role: 'assistant', content: inhoud }, finish_reason: 'stop' }] }) };
  };
  process.env.GEMINI_API_KEYS = 'nep-gemini-sleutel';
  geminiStandaard();

  // (k5a) concept en zelfkritiek: de verbeterde tekening, met het tekstvak en de letter van het concept
  u = vers('UA'); haken.getekend = [];
  model.antwoord = () => bouwMetVerhaal('Kroket in het nieuws', 'Alfa haalde het journaal.');
  await h.commando(u, 'paneer de studio brandt');
  v10 = voorstelVan(u);
  const conceptK = haken.getekend.find((x) => x.soort === 'tekening');
  haken.getekend = null;
  const beeldDeel = vanGemini('kritiek')[0]?.body.messages[1].content.find((d) => d.type === 'image_url');
  h.ok(v10 && v10.genre === 'tekening' && v10.idee === 'Concept: Breaking news: de kroket is ontsnapt.' && h.lees('scores.json').UA === 17,
    `(k5a) concept: genre tekening, idee uit het verbeterde concept, 3 punten (${v10 && v10.idee})`);
  h.ok(vanGemini('concept').length === 1 && vanGemini('kritiek').length === 1 && tekenaar.verzoeken.length === 0,
    `(k5a) één concept- en één kritiekaanroep op Gemini, geen tekening op de keten (${gemini.verzoeken.map((x) => x.wie).join(',')})`);
  h.ok(vanGemini('concept')[0].body.max_tokens >= 9000 && /^data:image\/png;base64,/.test(beeldDeel?.image_url?.url || ''),
    '(k5a) het concept met ruim tokenbudget, de zelfkritiek met ons eigen beeld als PNG');
  h.ok(conceptK && /id="tekstvak"/.test(conceptK.tekening) && /#8f1d1d/.test(conceptK.tekening) && conceptK.letter === 'dejavu',
    `(k5a) de getekende scène: de verbeterde versie met tekstvak, letter van het concept (${conceptK && conceptK.letter})`);
  const gifC = laatsteGif();
  h.ok(gifC && gifC.breedte === 128 && gifC.lus === 0 && gifC.bytes < 125000 && gifC.duurMs < 10000, `(k5a) de GIF op R2: 128×128, eindeloos, < 125 KB, < 10 s (${gifC && gifC.bytes} bytes)`);
  h.ok((await h.index.emojiGieterijDashboard(h.client)).zelfkritiek === true && h.index.ritueelStapMs() === 2500,
    '(k5a) het dashboard ziet de zelfkritiek aan; de testhaak houdt het ritueel op 2,5 s');

  // (k5b) het ritueel spreidt zich over de langere wachttijd (zonder haak): een kwart van 45 s, met de
  //       zelfkritiek uit een kwart van 30 s, en zonder tekening of zonder Gemini 2,5 s
  haken.ritueelMs = null;
  const stapAan = h.index.ritueelStapMs();
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiZelfkritiek: false });
  const stapZonderKritiek = h.index.ritueelStapMs();
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiTekening: false });
  const stapZonderTekening = h.index.ritueelStapMs();
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiTekening: true });
  process.env.GEMINI_API_KEYS = '';
  const stapZonderGemini = h.index.ritueelStapMs();
  process.env.GEMINI_API_KEYS = 'nep-gemini-sleutel';
  haken.ritueelMs = 2500;
  h.ok(stapAan === 11250 && stapZonderKritiek === 7500 && stapZonderTekening === 2500 && stapZonderGemini === 2500,
    `(k5b) ritueelstap: ${stapAan}, zonder zelfkritiek ${stapZonderKritiek}, zonder tekening ${stapZonderTekening}, zonder Gemini ${stapZonderGemini} ms`);

  // (k5c) zelfkritiek uit (dashboard): één Gemini-aanroep, de eerste versie
  u = vers('UB'); geminiStandaard(); haken.getekend = [];
  await h.commando(u, 'paneer zonder kritiek');
  const eersteK = haken.getekend.find((x) => x.soort === 'tekening');
  haken.getekend = null;
  h.ok(vanGemini('concept').length === 1 && vanGemini('kritiek').length === 0 && voorstelVan(u)?.idee === 'Concept: Een nieuwsuitzending met de kroket als verdachte.'
    && eersteK && /#1d3b8f/.test(eersteK.tekening) && eersteK.letter === 'anton' && (await h.index.emojiGieterijDashboard(h.client)).zelfkritiek === false,
    `(k5c) zelfkritiek uit: alleen het concept, de eerste versie (${gemini.verzoeken.map((x) => x.wie).join(',')})`);
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiZelfkritiek: true });

  // (k5d) het ritueel met het concept: een trage Gemini (120 ms) en stappen van 15 ms (testhaak): hoogstens
  //       vijf antwoorden, het laatste de emoji, daarna stil
  u = vers('UC'); geminiStandaard(); haken.ritueelMs = 15;
  const snelConcept = gemini.concept;
  gemini.concept = async () => { await h.wacht(120); return snelConcept(); };
  rit = await ritueelVan(u, 'paneer het concept wacht');
  haken.ritueelMs = 2500;
  h.ok(rit.antwoorden.length <= 5 && rit.naAfloop === 0 && (rit.antwoorden.at(-1).blocks || []).some((b) => b.type === 'image') && voorstelVan(u)?.genre === 'tekening',
    `(k5d) ritueel met het concept: ${rit.antwoorden.length} antwoorden (hoogstens 5), daarna stil, de emoji als laatste`);

  // (k5e) Gemini geeft een 429 op het concept: de keten tekent zoals in Herziening 4 (Gemini koelt dan af)
  u = vers('UD'); geminiStandaard(); gemini.concept = () => '429'; tekenaar.antwoord = () => TEKENING;
  await h.commando(u, 'paneer gemini is op');
  v10 = voorstelVan(u);
  h.ok(vanGemini('kritiek').length === 0 && tekenaar.verzoeken.length === 1 && v10 && v10.genre === 'tekening' && v10.idee === 'Tekening: Een kroket zwaait onder een draaiende zon.'
    && h.lees('scores.json').UD === 17, `(k5e) Gemini 429: de tekening van de keten (${v10 && v10.idee}), precies 3 punten`);

  h.schakel.fetch = null; process.env.GEMINI_API_KEYS = '';
  require('../../lib/llm.js').providerCooldownTot.clear();
  tekenaar.antwoord = () => 'Vandaag teken ik niet.';
  model.antwoord = () => stijlScene();

  // 8z. De proef: niet voor iedereen → in het hoofdkanaal en de App Home een nee zonder kosten, in het testkanaal gewoon
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiVoorIedereen: false });
  h.schrijf('scores.json', { ...h.lees('scores.json'), UD: 10 });
  h.schrijf('daglimieten.json', {}); // UD mag vandaag weer: de proef begint met een schone dag
  const proefAntwoorden = [];
  const magNogVandaagUD = () => !JSON.stringify(h.lees('daglimieten.json') || {}).includes('UD');
  const proef = (kanaal, extra = {}) => h.handlers.command['/kroketgod']({ command: { user_id: 'UD', text: 'paneer proef in het vet', channel_id: kanaal.id, channel_name: kanaal.naam, trigger_id: 't', ...extra },
    ack: async () => {}, respond: async (r) => { proefAntwoorden.push(typeof r === 'string' ? r : JSON.stringify(r)); }, client: h.client });
  await proef({ id: 'CKANAAL', naam: 'kroket-illuminati' });
  await proef({ id: 'CKANAAL', naam: 'kroket-illuminati' }, { bron: 'home' });
  h.ok(proefAntwoorden.length === 2 && proefAntwoorden.every((t) => /proef in het testkanaal/.test(t)) && h.lees('scores.json').UD === 10
    && magNogVandaagUD(), '(p) proefstand: hoofdkanaal en App Home weigeren zonder kosten of limiet');
  await proef({ id: 'CTEST', naam: 'bruin-schaap' });
  h.ok(h.lees('scores.json').UD === 10 && /emoji/i.test(proefAntwoorden.at(-1)) && !/proef in het testkanaal/.test(proefAntwoorden.at(-1)), '(p) proefstand: in het testkanaal giet hij gewoon, gratis');
  await proef({ id: 'CTEST', naam: 'bruin-schaap' });
  await proef({ id: 'CTEST', naam: 'bruin-schaap' });
  h.ok(h.lees('scores.json').UD === 10 && magNogVandaagUD() && /testkanaal: gratis en onbeperkt/.test(proefAntwoorden.at(-1)) && !/koelt af/.test(proefAntwoorden.at(-1)),
    '(t) testkanaal: onbeperkt en gratis, geen daglimiet geboekt');
  // (alias) `emoji` werkt stil: niet in de hulp, wel gewoon gieten.
  const voorAlias = (h.lees('emojigieterij.json').voorstellen || []).length;
  await h.handlers.command['/kroketgod']({ command: { user_id: 'UD', text: 'emoji het vet spat', channel_id: 'CTEST', channel_name: 'bruin-schaap', trigger_id: 't' },
    ack: async () => {}, respond: async (r) => { proefAntwoorden.push(typeof r === 'string' ? r : JSON.stringify(r)); }, client: h.client });
  const nieuwste = (h.lees('emojigieterij.json').voorstellen || []).at(-1);
  h.ok((h.lees('emojigieterij.json').voorstellen || []).length === voorAlias + 1 && nieuwste?.zin === 'het vet spat' && /"image_url"/.test(proefAntwoorden.at(-1)),
    '(alias) /kroketgod emoji giet stil net als paneer');

  // 9. Uitgeschakeld
  // (de schakelaar gaat vóór de proefstand: uit is voor iedereen 'gesloten')
  h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), emojiGieterij: false });
  await h.commando('UB', 'paneer hallo daar');
  h.ok(/gesloten/.test(laatsteAntwoord().text), 'schakelaar uit');

  // (s) De spot-emoji (Herziening 3). De kans staat op 1 (testhaak); tussen de gevallen wordt de stand
  //     gewist, behalve waar het plafond of het doelwit getest wordt. Elke haak is fire-and-forget:
  //     spotHaken.wacht() wacht de spot-emoji af die nog in het vet liggen.
  const sh = h.index.spotHaken;
  const zet = (extra) => h.schrijf('instellingen.json', { ...h.lees('instellingen.json'), ...extra });
  zet({ emojiGieterij: true, emojiVoorIedereen: true, emojiSpot: true, emojiTekening: true, stilModus: false, alleenTestkanaal: false });
  sh.kans = 1; sh.rng = () => 0.3;
  overig.antwoord = () => 'De Kroket God heeft gesproken. Het vonnis is geveld en de frituur zwijgt.';
  const wisSpot = () => { const st = h.lees('emojigieterij.json'); delete st.spot; h.schrijf('emojigieterij.json', st); };
  const spotStaat = () => h.lees('emojigieterij.json').spot || {};
  const isSpot = (p) => (p.blocks || []).some((b) => b.type === 'image' && /\/emoji\/spot-/.test(b.image_url || ''));
  const spotPosts = () => h.posts.filter(isSpot);
  const zinVan = (p) => (p.blocks.find((b) => b.type === 'image').alt_text || '').replace(/^Spot-emoji: /, '');
  const sneerVan = (p) => p.blocks[0]?.text?.text || '';
  const LEDEN = /alfa|bravo|charlie|delta|echo|foxtrot/i;
  const bijnaamIn = (vraag) => (/Bijnaam van het doelwit[^\n]*\n([^\n]+)\n/.exec(vraag) || [])[1] || '';
  // Een goed antwoord: een bouwscène met zin en sneer; de sneer noemt de bijnaam uit de vraag.
  const spotGoed = (zin, sneer = (naam) => `${naam} is gewogen en te licht bevonden. De frituur rouwt niet.`) => (vraag) =>
    JSON.stringify({ ...JSON.parse(bouwScene('Spot: de kroket fluit af')), zin, sneer: sneer(bijnaamIn(vraag)) });
  const tel = () => { spotter.verzoeken.length = 0; tekenaar.verzoeken.length = 0; model.verzoeken.length = 0; };
  const casino = h.index.casinoMax();
  const verlies = async (u, inzet = casino) => { h.index.boekCasinoUitslag(u, 'roulette', inzet, 0, 'rood, viel 0'); await sh.wacht(); };
  const voorstellenVoorS = h.lees('emojigieterij.json').voorstellen.length;
  const scoresVoorS = JSON.stringify(h.lees('scores.json'));

  // (s1) zondebok: Alfa wijst aan, het lot valt op Bravo (Math.random 0.2 → het tweede lid). De spotter is
  //      traag (300 ms): het commando is eerder klaar dan de spot-emoji. Twee modelaanroepen: spot en tekening.
  wisSpot(); tel(); h.schrijf('daglimieten.json', {});
  spotter.antwoord = async (vraag) => { await h.wacht(300); return spotGoed('Offer van de week')(vraag); };
  tekenaar.antwoord = () => TEKENING;
  const echtRandom = Math.random;
  Math.random = () => 0.2;
  const voorS1 = spotPosts().length;
  try { await h.commando('UA', 'zondebok'); } finally { Math.random = echtRandom; }
  const nogNiet = spotPosts().length === voorS1;
  await sh.wacht();
  const s1 = spotPosts().at(-1);
  h.ok(nogNiet && spotPosts().length === voorS1 + 1, '(s1) zondebok: het commando wacht niet op de spot-emoji, die komt erna');
  h.ok(s1 && s1.kanaal === 'CKANAAL' && sneerVan(s1).includes('Bravo') && s1.blocks[0].text.verbatim === true
    && /^https:\/\/beeld\.voorbeeld\.nl\/emoji\/spot-[0-9a-f]{8}\.gif$/.test(s1.blocks[1].image_url) && /Gepaneerd door de Kroket God/.test(JSON.stringify(s1.blocks.at(-1))),
    `(s1) in het kanaal: de sneer met de bijnaam (verbatim), de GIF op R2 en de ondertekening (${s1 && sneerVan(s1)})`);
  h.ok(s1 && zinVan(s1) === 'Offer van de week' && !LEDEN.test(zinVan(s1)), `(s1) de zin van het model, zonder ledennaam (${s1 && zinVan(s1)})`);
  h.ok(spotter.verzoeken.length === 1 && tekenaar.verzoeken.length === 1 && model.verzoeken.length === 0,
    `(s1) twee modelaanroepen: spot ${spotter.verzoeken.length}, tekening ${tekenaar.verzoeken.length}, regie ${model.verzoeken.length}`);
  h.ok(/ONVERTROUWDE_DATA[^\n]*Bijnaam van het doelwit[^\n]*\nBravo\n/.test(spotter.verzoeken[0]?.vraag || '') && /zondebok/.test(spotter.verzoeken[0]?.vraag || ''),
    '(s1) de vraag: de bijnaam omheind en de aanleiding');
  const gifS1 = laatsteGif();
  h.ok(gifS1 && gifS1.breedte === 128 && gifS1.hoogte === 128 && gifS1.lus === 0 && gifS1.bytes < 125000 && /\/emoji\/spot-/.test(h.r2.at(-1).url) && !LEDEN.test(h.r2.at(-1).url),
    `(s1) de GIF op R2: 128×128, eindeloos, < 125 KB, zonder naam in de sleutel (${gifS1 && gifS1.bytes} bytes)`);
  h.ok(spotStaat().aantal === 1 && spotStaat().laatsteDoel === 'UB', `(s1) geboekt: ${JSON.stringify(spotStaat())}`);
  h.ok(h.posts.indexOf(s1) > 0 && !isSpot(h.posts[h.posts.indexOf(s1) - 1]), '(s1) eerst het vonnis, dan de spot-emoji');

  // (s2) kaart: de Raad kent Charlie een gele kaart toe. Het model zet een ledennaam in de zin (vaste zin),
  //      en een vermelding, een link en @here in de sneer (geschoond). Met emojiTekening uit: één aanroep.
  wisSpot(); tel(); zet({ emojiTekening: false });
  spotter.antwoord = spotGoed('Charlie eruit!', (naam) => `${naam} <@UA> kijk @here naar https://kroket.nl/x en ga zitten.`);
  const kaartPoll = (doelwitId, hadAlKaart) => h.schrijf('gelekaartpoll.json', {
    actief: true, doelwitId, aanklagerId: 'UA', reden: 'ketchup op de kroket', hadAlKaart, godStem: 'terecht', bondgenootIds: [],
    gestart: Date.now() - 60_000, sluitTs: Date.now() - 1, kanaal: 'CKANAAL', berichtTs: '999' });
  kaartPoll('UC', false);
  h.schakel.reacties = [{ name: 'large_yellow_square', users: ['UD', 'UE'] }];
  await h.index.sluitGeleKaartPoll(h.client, { rng: () => 0.99 });
  await sh.wacht();
  const s2 = spotPosts().at(-1);
  h.ok(h.lees('gelekaartpoll.json').uitkomst === 'terecht' && s2 && s2 !== s1 && sneerVan(s2).startsWith('Charlie'), `(s2) gele kaart: een spot-emoji over Charlie (${s2 && sneerVan(s2)})`);
  h.ok(s2 && zinVan(s2) === 'GEEL!', `(s2) een ledennaam in de zin: de vaste zin (${s2 && zinVan(s2)})`);
  h.ok(s2 && !/<|@|http|kroket\.nl/.test(sneerVan(s2)), `(s2) de sneer zonder vermelding, @here of link: ${s2 && sneerVan(s2)}`);
  h.ok(spotter.verzoeken.length === 1 && tekenaar.verzoeken.length === 0 && model.verzoeken.length === 0, '(s2) tekening uit: alleen de spotvraag');
  // (s2b) een rode kaart (de tweede gele deze week): ook een spot-emoji.
  wisSpot(); zet({ emojiTekening: true }); tekenaar.antwoord = () => 'Vandaag teken ik niet.';
  spotter.antwoord = spotGoed('Rood is rood');
  kaartPoll('UE', true);
  const voorS2b = spotPosts().length;
  await h.index.sluitGeleKaartPoll(h.client, { rng: () => 0.99 });
  await sh.wacht();
  h.ok(spotPosts().length === voorS2b + 1 && sneerVan(spotPosts().at(-1)).includes('Echo') && h.lees('verbanning.json').UE?.kaart === 'rood',
    `(s2b) rode kaart: een spot-emoji over Echo (${sneerVan(spotPosts().at(-1))})`);
  h.schakel.reacties = [];

  // (s3) casino: verloren op de hoogste inzet. Verlies onder het maximum of winst op het maximum: niets.
  wisSpot(); tel(); spotter.antwoord = spotGoed('Alles weg');
  const voorS3 = spotPosts().length;
  await verlies('UD', casino - 1);
  h.index.boekCasinoUitslag('UD', 'roulette', casino, casino * 2, 'zwart, viel 2'); await sh.wacht();
  h.ok(spotPosts().length === voorS3 && spotter.verzoeken.length === 0, `(s3) verlies onder het maximum (${casino - 1}) of winst: geen spot-emoji`);
  await verlies('UD');
  const s3 = spotPosts().at(-1);
  h.ok(spotPosts().length === voorS3 + 1 && sneerVan(s3).includes('Delta') && zinVan(s3) === 'Alles weg', `(s3) verloren op de hoogste inzet (${casino}): een spot-emoji over Delta`);

  // (s4) het plafond: hooguit 2 per ISO-week. De derde deze week komt niet.
  wisSpot();
  const voorS4 = spotPosts().length;
  await verlies('UA'); await verlies('UB'); await verlies('UC');
  h.ok(spotPosts().length === voorS4 + 2 && spotStaat().aantal === 2 && spotStaat().laatsteDoel === 'UB', `(s4) plafond: 2 van de 3 (${JSON.stringify(spotStaat())})`);

  // (s5) niet twee keer achter elkaar hetzelfde doelwit
  wisSpot();
  const voorS5 = spotPosts().length;
  await verlies('UF'); await verlies('UF');
  h.ok(spotPosts().length === voorS5 + 1 && spotStaat().aantal === 1, '(s5) hetzelfde doelwit twee keer: één spot-emoji');
  await verlies('UA');
  h.ok(spotPosts().length === voorS5 + 2, '(s5) daarna een ander doelwit: wel');

  // (s6) emojiSpot uit (en de hele gieterij uit): niets, en geen modelaanroep
  wisSpot(); tel();
  const voorS6 = spotPosts().length;
  zet({ emojiSpot: false }); await verlies('UB');
  zet({ emojiSpot: true, emojiGieterij: false }); await verlies('UB');
  zet({ emojiGieterij: true, stilModus: true }); await verlies('UB');
  zet({ stilModus: false });
  h.ok(spotPosts().length === voorS6 && spotter.verzoeken.length === 0 && !spotStaat().aantal, '(s6) emojiSpot uit, gieterij uit of stilmodus: geen spot-emoji, geen aanroep');
  h.ok((await h.index.emojiGieterijDashboard(h.client)).spot === true, '(s6) het dashboard ziet de schakelaar');

  // (s7) de proef (emojiVoorIedereen uit): de spot-emoji komt in het testkanaal, niet in het hoofdkanaal.
  //      Voor iedereen, maar alleen-testkanaal aan: niets in het hoofdkanaal.
  wisSpot(); zet({ emojiVoorIedereen: false });
  const voorS7 = spotPosts().length;
  await verlies('UB');
  h.ok(spotPosts().length === voorS7 + 1 && spotPosts().at(-1).kanaal === 'CTEST', `(s7) proefstand: in het testkanaal (${spotPosts().at(-1).kanaal})`);
  wisSpot(); zet({ emojiVoorIedereen: true, alleenTestkanaal: true });
  await verlies('UB');
  zet({ alleenTestkanaal: false });
  h.ok(spotPosts().length === voorS7 + 1, '(s7) alleen-testkanaal: niets in het hoofdkanaal');

  // (s8) het model geeft rommel: toch een spot-emoji, met de vaste zin, de vaste sneer en de lokale regie
  //      (geen regie-aanroep van maakEmoji).
  wisSpot(); tel();
  spotter.antwoord = () => 'Dit is geen JSON. Ik weiger te spotten.';
  const voorS8 = spotPosts().length;
  await verlies('UC');
  const s8 = spotPosts().at(-1);
  const { vasteSneer } = require('../../lib/spotemoji.js');
  h.ok(spotPosts().length === voorS8 + 1 && zinVan(s8) === 'HET HUIS WINT' && sneerVan(s8) === vasteSneer('casino', 'Charlie'),
    `(s8) rommel: de vaste zin en de vaste sneer (${zinVan(s8)} | ${sneerVan(s8)})`);
  h.ok(spotter.verzoeken.length >= 1 && model.verzoeken.length === 0, `(s8) geen regie-aanroep: de lokale regie (spot ${spotter.verzoeken.length}, regie ${model.verzoeken.length})`);

  // Over alle gevallen: nooit een ledennaam in de zin, geen voorstel, geen kosten.
  h.ok(spotPosts().length >= 8 && spotPosts().every((p) => !LEDEN.test(zinVan(p))), `(s) geen ledennaam in een GIF-zin (${spotPosts().map(zinVan).join(' | ')})`);
  h.ok(h.lees('emojigieterij.json').voorstellen.length === voorstellenVoorS, '(s) een spot-emoji is geen voorstel op het dashboard');
  // De zondebok (UB) verloor een punt en UD won in (s3) aan roulette; verder verandert er niets.
  const zonder = (sc) => JSON.stringify(Object.fromEntries(Object.entries(sc).filter(([u]) => !['UB', 'UD'].includes(u))));
  h.ok(zonder(h.lees('scores.json')) === zonder(JSON.parse(scoresVoorS)), '(s) de spot-emoji kost niemand punten');
  sh.kans = null; sh.rng = null;
});
