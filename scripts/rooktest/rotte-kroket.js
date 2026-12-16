// Rooktest: De Rotte Kroket 2, met een vaste klok die de test zelf vooruitzet. Run: `node scripts/rooktest/rotte-kroket.js`.
// Ronde 1 (7-10 dec 2026): trekking, de gelijke Home, het venster, de herinnering, stembord, sabotages met hun meldingen,
// de twee hints, stemmen, de geheimhoudingsproef net vóór 15:00 en de onthulling. Tussen trekking en onthulling bewaken
// twee proeven dat de verrader niets extra krijgt of achterlaat: sporenVan (elke klik, naast die van een gewoon lid) en
// bezorgproef (elke fluistering en elke Home). Ronde 2 (21-24 dec): de verrader op
// vakantie. Ronde 3 (4-7 jan 2027): downtime, de verrader ontsnapt. 18 jan: te weinig leden, geen ronde. Ronde 4 (1-4 feb):
// afgeblazen terwijl de bordpost onderweg is. 15-18 feb: een ronde van vóór Rotte Kroket 2 (zonder kring), en geen bestand.
// Het weekritme: trekking dinsdag, stembord meteen daarna, hints wo 11:05 en do 09:05, onthulling do 15:00.
'use strict';
const fs = require('fs');
const path = require('path');
const util = require('util');
const harnas = require('./harnas.js');
const { amsDelen, amsMoment, doelGehaald } = require('../../lib/rottekroket.js');
const { getMondayOfWeek } = require('../../lib/tijd.js');

const LEDEN = ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'];
// Bijnamen die nergens anders voorkomen: een treffer in een scan is dan altijd dat lid zelf.
const BIJNAMEN = { UA: 'Zompelbaard', UB: 'Knarsmuts', UC: 'Pruttelpiet', UD: 'Walmwachter', UE: 'Druipneus', UF: 'Sputterklomp' };
const GEEN_RONDE = { telling: {}, overgeslagen: null, hintgeheugen: [], ronde: null, geschiedenis: [] };
// Teksten die alleen in rottekroket.json (doel, rol) en in het eigen venster horen.
const ROLTEKST = /U bent deze week de Rotte Kroket|Uw doel|Verzin er zelf een|Uw snipper is aangebrand|Uw snipper: /;
const HERINNERING = '🥀 _Er ligt een snipper van de Rotte Kroket voor u klaar. Open hem in uw Home of in De Tempel._';
// Logregels die op de achtergrond komen en niet van een klik: de LLM-keten zonder netwerk, zijn afnemers en de dagtaken.
// Alleen de vergelijking van sporen (sporenVan) laat ze weg; de scans op namen lezen ze gewoon mee.
const RUIS = /gpt-oss|LLM-keten|Classificatie faalde|Persona-interjectie|kon niet spreken|quota-check faalde|^TTS fout|^⚠️ Avatar opwarmen|^🎲 Daggasten|De Verborgen Hand is voor vandaag|^🎭 Stemming van de dag/;
// Elke logregel over het spel die tussen de trekking en de onthulling mag bestaan. Geen ervan noemt een lid.
const SPELREGEL = /rotte|🥀|snipper|verrader|App Home/i;
const SPELREGELS = [
  /^🥀 Rotte Kroket: trekking gedaan \(6 verdachten, 6 in de pool, met de hand\)\.$/,
  /^🏠 App Home verversen voor 6 leden na opstart$/,
  /^🏠 App Home geopend door een lid$/,
  /^⚠️ Rotte Kroket: het openen van een snipper mislukte: expired_trigger_id$/,
  /^⚠️ Rotte Kroket \(stembord\) mislukt: nep-429: post mislukt$/,
];

// Alles wat op de console komt, vanaf de start: de scans lezen het terug.
const logRegels = [];
for (const soort of ['log', 'warn', 'error']) {
  const echt = console[soort].bind(console);
  console[soort] = (...args) => { logRegels.push(util.format(...args)); echt(...args); };
}

harnas(async (h) => {
  const { rotteKroketTik, rkStaat, rkBewaar, saveInstellingen } = h.index;
  // De klok van de test: hij staat op de maandag van ronde 1 en gaat alleen vooruit (achteruit wacht de limiter dagen).
  const Basis = globalThis.Date;
  let sprong = 0;
  const nuMs = () => Basis.now() + sprong;
  globalThis.Date = new Proxy(Basis, {
    construct: (t, args, nt) => Reflect.construct(t, args.length ? args : [nuMs()], nt),
    get: (t, k, r) => (k === 'now' ? nuMs : Reflect.get(t, k, r)),
  });
  const zetKlok = (dag, uur, minuut) => {
    const doel = amsMoment(dag, uur, minuut);
    if (doel < nuMs() - 60_000) throw new Error(`de klok kan niet terug naar ${dag} ${uur}:${minuut}`);
    sprong += doel - nuMs();
  };
  const tik = (dag, uur, minuut) => { zetKlok(dag, uur, minuut); return rotteKroketTik(h.client, { nu: amsMoment(dag, uur, minuut) }); };
  const wachtTot = async (klopt, ms = 30_000) => { for (let t = 0; t < ms && !klopt(); t += 100) await h.wacht(100); return klopt(); };
  const stemKeuze = (id) => ({ rk_stem: { rk_stem_keuze: { selected_option: { value: id } } } });
  const bord = () => h.updates.filter((u) => /STEMBORD/.test(u.text || '')).at(-1)?.text || '';
  const bijnaamVan = (id) => h.lees('members.json')[id].bijnaam;
  const knoppenVan = (blocks) => (blocks || []).filter((b) => b.type === 'actions').flatMap((b) => b.elements.map((e) => e.action_id)).join();
  const tekstVan = (view) => (view?.blocks || []).map((b) => b.text?.text || '').join('\n');
  // Wie een regel noemt: de ids (als los woord) en bijnamen van de leden.
  const genoemd = (tekst) => LEDEN.filter((id) => new RegExp(`\\b(${id}|${BIJNAMEN[id]})\\b`, 'i').test(tekst));
  // Wie op dat moment actief is; de rest deed al weken niets. Zo is die geen verdachte, en heeft niemand een lege
  // klok die de opstart vult (en daarna met alle namen in de log terugzoekt).
  const activiteit = (actief, ms) => h.schrijf('activiteit.json', Object.fromEntries(LEDEN
    .map((id) => [id, { laatsteBericht: actief.includes(id) ? ms : amsMoment('2026-10-01', 10, 0) }])));
  // Eerst de opstart helemaal uit laten lopen: zijn eigen tik mag niet midden in ronde 1 vallen.
  h.ok(await wachtTot(() => logRegels.some((r) => /Spiegel: de import uit Slack is klaar/.test(r)), 90_000) && !rkStaat().ronde && amsDelen(Date.now()).dag === '2026-12-07',
    'de vaste klok: de opstart is klaar, het is maandag 7 december en er loopt geen ronde');
  saveInstellingen({ rotteKroket: true, rotteKroketAnker: '2026-12-07', stilModus: false, alleenTestkanaal: false });
  const members = h.lees('members.json');
  for (const [id, naam] of Object.entries(BIJNAMEN)) members[id] = { ...members[id], naam, bijnaam: naam, voornaam: naam.toLowerCase() };
  h.schrijf('members.json', members);
  // Het wereldbord noemt titeldragers, de profeet (die de opstart kroont) en de grootste seizoensbijdragers:
  // in deze test alleen wie de vijand aanvalt.
  h.schrijf('titels.json', {});
  h.schrijf('profeet.json', {});
  h.schrijf('seizoen.json', { ...h.lees('seizoen.json'), bijdragen: {} });
  activiteit(LEDEN, amsMoment('2026-12-07', 10, 0));

  // De kaart in de Home, klassiek en 2.0. Elke blok-id draagt zijn plek in de Home; die hangt niet van de ronde af.
  const { bouwAppHomeBlocks, bouwAppHome2Blocks } = h.index;
  const kaart = (id, bouw = bouwAppHomeBlocks) => JSON.stringify(bouw(id).filter((bl) => /^top_rottekroket_/.test(bl.block_id || '')));
  const homeGelijk = (wat) => h.ok([bouwAppHomeBlocks, bouwAppHome2Blocks].every((bouw) => kaart('UA', bouw).includes('DE ROTTE KROKET') && new Set(LEDEN.map((id) => kaart(id, bouw))).size === 1),
    `${wat}: de kaart in de Home is voor alle zes leden byte-gelijk (klassiek en 2.0)`);

  // ── Sporen ──
  // Wacht tot de bot stil is: 5 seconden geen aanroep en geen logregel. index.js bundelt een Home-verversing 4 seconden.
  const gemeten = () => [h.posts, h.updates, h.ephemeral, h.views, h.reactiesGezet, h.uploads, logRegels].map((x) => x.length);
  const rust = async () => {
    let vorig = gemeten().join();
    for (let stil = 0, t = 0; stil < 5000; t += 100) {
      if (t > 120_000) throw new Error('de bot wordt niet stil');
      await h.wacht(100);
      const nu = gemeten().join();
      stil = nu === vorig ? stil + 100 : 0;
      vorig = nu;
    }
  };
  // Wat een Home over het spel zegt: de kaart, en elke tekst daarbuiten die het spel noemt.
  const spelInHome = (view) => {
    const inKaart = (b) => /^top_rottekroket_/.test(b.block_id || '');
    const rest = JSON.stringify(view.blocks.filter((b) => !inKaart(b))).match(/[^"]*(?:rotte kroket|snipper|verrader|sabotage)[^"]*/gi) || [];
    return JSON.stringify([view.blocks.filter(inKaart), rest]);
  };
  const bestanden = () => fs.readdirSync(h.state, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath || f.path, f.name));
  // Alles wat een handeling van een lid achterlaat, van elke soort, met het lid zelf als LID: zo is het spoor van twee
  // leden te vergelijken. Van een venster telt alles behalve de inhoud, van een bestand de nieuwe regels (zonder
  // getallen: tijden), en van rottekroket.json alleen dat het veranderde.
  const sporenVan = async (id, doe) => {
    const regels = (f) => { const t = fs.readFileSync(f, 'utf8'); try { return JSON.stringify(JSON.parse(t), null, 1).split('\n'); } catch (_) { return [t]; } };
    const inhoud = () => new Map(bestanden().map((f) => [path.relative(h.state, f), regels(f)]));
    await rust();
    const [posts, updates, ephemeral, views, reacties, uploads, log] = gemeten();
    const voor = inhoud();
    await doe();
    await rust();
    const gewijzigd = [...inhoud()].filter(([f, t]) => t.join('\n') !== voor.get(f)?.join('\n')).map(([f, t]) => {
      const oud = new Set(voor.get(f) || []);
      return `bestand ${f}: ${f === 'rottekroket.json' ? '' : t.filter((x) => !oud.has(x)).join(' ').replace(/\d+/g, '#')}`;
    });
    return [
      ...h.posts.slice(posts).map((x) => `post: ${JSON.stringify([x.kanaal, x.thread, x.text, x.blocks])}`),
      ...h.updates.slice(updates).map((x) => `update: ${JSON.stringify(x)}`),
      ...h.ephemeral.slice(ephemeral).map((x) => `fluistering aan ${x.user}: ${x.text}`),
      ...h.views.slice(views).map(({ fn, args: { view, ...args } }) => (fn === 'publish' ? `home van ${args.user_id}: ${spelInHome(view)}` : `venster ${fn}: ${JSON.stringify([args, { ...view, blocks: undefined }])}`)),
      ...h.reactiesGezet.slice(reacties).map((x) => `reactie: ${JSON.stringify(x)}`),
      ...h.uploads.slice(uploads).map((x) => `upload: ${x.filename}`),
      ...logRegels.slice(log).filter((x) => !RUIS.test(x)).map((x) => `log: ${x}`),
      ...gewijzigd,
    ].map((x) => x.replace(new RegExp(`\\b(${id}|${BIJNAMEN[id]})\\b`, 'gi'), 'LID'));
  };
  // Twee sporen naast elkaar, met bij een verschil de regels die maar één van de twee heeft.
  const zelfdeSpoor = (wat, een, ander) => {
    const alleen = (x, y, naam) => x.filter((r) => !y.includes(r)).map((r) => `\n  alleen bij ${naam}: ${r.slice(0, 300)}`).join('');
    h.ok(JSON.stringify(een) === JSON.stringify(ander), `${wat}: de verrader en een gewoon lid laten hetzelfde spoor na (${een.length})${alleen(een, ander, 'een gewoon lid')}${alleen(ander, een, 'de verrader')}`);
  };

  const open = async (id) => {
    const n = h.views.length;
    await h.klik('rk_snipper_open', id);
    return h.views.slice(n).find((v) => v.fn === 'open')?.args.view;
  };
  const venster = async (id) => tekstVan(await open(id));

  // Verklikken: voor de ronde krijgt een beschuldiging de Duitse vlag (controle), tijdens de ronde niet.
  const beschuldig = async (ts) => {
    await h.gebeurtenis('message', { user: 'UA', text: `volgens mij is ${BIJNAMEN.UB} de verrader`, channel: 'CKANAAL', ts });
    await h.wacht(50);
    return h.reactiesGezet.some((r) => r.name === 'flag-de' && r.timestamp === ts);
  };
  h.ok(await beschuldig('1800000001.000100'), 'voor de ronde krijgt een beschuldiging de Duitse vlag (controle)');
  h.ok(/geen ronde/.test(await venster('UA')) && kaart('UA') === '[]', 'zonder ronde: het venster zegt dat in één regel, en de Home heeft geen kaart');

  // ── De trekking, met de hand ──
  const { voerDashboardActie, rotteKroketDashboard } = h.index;
  zetKlok('2026-12-07', 11, 2);
  h.schrijf('weekgebeurtenissen.json', { weekStart: getMondayOfWeek(), events: [] });
  h.schrijf('auditlog.json', { items: [] });
  await rust();
  const vanaf = { posts: h.posts.length, updates: h.updates.length, ephemeral: h.ephemeral.length, views: h.views.length, log: logRegels.length };
  activiteit(LEDEN.slice(0, 4), amsMoment('2026-12-07', 10, 0));
  const trekVier = await voerDashboardActie('rotteKroketTrek');
  h.ok(trekVier === 'Te weinig verdachten (4, minimaal 5).' && !rkStaat().ronde, `vier actieven: geen trekking (${trekVier})`);
  // UC tot en met UF deden vrijdag nog iets (verdacht), maar vandaag niet: de pool telt dus twee.
  activiteit(LEDEN, amsMoment('2026-12-04', 10, 0));
  h.schrijf('activiteit.json', { ...h.lees('activiteit.json'), UA: { laatsteBericht: amsMoment('2026-12-07', 10, 0) }, UB: { laatsteBericht: amsMoment('2026-12-07', 10, 0) } });
  const trekPool = await voerDashboardActie('rotteKroketTrek');
  h.ok(trekPool === 'Pas 2 leden actief vandaag, minimaal 3 nodig.' && !rkStaat().ronde, `twee actieven in de pool: geen trekking (${trekPool})`);
  activiteit(LEDEN, amsMoment('2026-12-07', 10, 0));
  // De echte trekking loopt via de route van het dashboard: die schrijft ook in de audit-log.
  const trekZes = (await h.route('POST', '/api/actie', { headers: { authorization: 'Bearer nep' }, body: { actie: 'rotteKroketTrek' } })).data.bericht;
  h.ok(trekZes === 'Trekking gedaan.', `zes actieven: wel een trekking (${trekZes})`);
  const ronde = rkStaat().ronde;
  const { verrader } = ronde;
  const snipperSoorten = LEDEN.map((id) => ronde.snippers?.[id]?.soort).sort().join();
  h.ok(LEDEN.includes(verrader) && ronde.verdachten.length === 6 && ronde.kring?.length === 3 && ronde.kring.includes(verrader)
    && !!ronde.hints?.[3] && !!ronde.hints[4] && !ronde.kring.includes(ronde.hints[3]) && !ronde.kring.includes(ronde.hints[4])
    && snipperSoorten === 'aangebrand,leeg,niet,niet,niet,niet' && ronde.snippers[verrader].soort === 'leeg',
  `de ronde heeft een kring van drie, twee hints buiten de kring en een snipper per verdachte (${snipperSoorten})`);
  h.ok(['geopend', 'herinnerd', 'aanwijzingen', 'tussenstanden', 'sabotages', 'geleKaarten', 'deals'].every((k) => Array.isArray(ronde[k]) && !ronde[k].length)
    && ronde.stembord === null && ronde.handlanger === null && ronde.handlangerUit === false && ronde.vervalsing === null && ronde.evenement === null
    && JSON.stringify([ronde.stemmen, ronde.inzetten]) === '[{},{}]' && !('uitnodigingen' in ronde), 'de ronde begint met de lege velden uit het bouwplan');
  h.ok(LEDEN.every((id) => Object.keys(ronde.momentopname.tellers[id]).sort().join() === 'duel_gewonnen,gunst,offer,raid_aanval,roof_poging,veiling_bod,visioen'),
    'de momentopname bewaart ook de vier tellers voor de alibi\'s');

  const aankondigingen = h.posts.slice(vanaf.posts).filter((p) => /ROTTE KROKET IS OPGESTAAN/.test(p.text || ''));
  h.ok(aankondigingen.length === 1 && knoppenVan(aankondigingen[0].blocks) === 'rk_snipper_open,rk_stem_open'
    && /Open uw snipper: één van u leest daar slecht nieuws\./.test(aankondigingen[0].text) && /verdient 3 punten\. Woensdag 2, donderdag nog maar 1\./.test(aankondigingen[0].text),
  `één aankondiging, met beide knoppen (${knoppenVan(aankondigingen[0]?.blocks)})`);
  h.ok(h.ephemeral.length === vanaf.ephemeral && !h.views.slice(vanaf.views).some((v) => v.fn === 'open'), 'de trekking fluistert niemand iets toe');
  homeGelijk('na de trekking');
  h.ok(/rk_snipper_open.*rk_stem_open/.test(kaart(verrader)) && !ROLTEKST.test(kaart(verrader)) && !kaart(verrader).includes('rk_sabotage_') && !kaart(verrader).includes('Alleen u ziet'),
    'de kaart van de verrader heeft de twee knoppen, en geen rol, doel of sabotage');
  // Een Home die als enige ververst, is zelf een spoor: alle leden krijgen hem, en de kaart erin is gelijk.
  const gepubliceerd = (n) => h.views.slice(n).filter((v) => v.fn === 'publish');
  const iedereen = (n) => LEDEN.every((id) => gepubliceerd(n).some((v) => v.args.user_id === id));
  h.ok(await wachtTot(() => iedereen(vanaf.views))
    && new Set(gepubliceerd(vanaf.views).map((v) => JSON.stringify(v.args.view.blocks.filter((b) => /^top_rottekroket_/.test(b.block_id || ''))))).size === 1,
  'de trekking ververst de Home van alle leden, met overal dezelfde kaart');
  const dash = JSON.stringify(rotteKroketDashboard());
  h.ok(rotteKroketDashboard().fase === 'loopt' && !genoemd(dash).length, 'het dashboard noemt niemand tijdens de ronde');
  const [a, b, c, d, e] = LEDEN.filter((id) => id !== verrader);
  const bijnaam = BIJNAMEN[verrader];

  // ── De bezorgproef ──
  // Tot de onthulling is elke fluistering en elke Home één van deze drie: het antwoord op een eigen klik van dat lid (dat
  // zet de test bij die klik in `antwoorden`), de ene herinnering met zijn vaste tekst, of iets wat alle leden even vaak
  // en met dezelfde inhoud krijgen. Voor de verrader geldt precies hetzelfde. Elke proef leest alles sinds de vorige.
  // `leden`: wie er op dat moment lid is. `spelers`: wie zelf speelde (aanval, gele kaart); hun Home ververst vaker
  // omdat hun eigen stand verandert, met dezelfde kaart.
  const gelezen = { ephemeral: vanaf.ephemeral, views: vanaf.views };
  const antwoorden = [];
  const eerderHerinnerd = new Set();
  const bezorgproef = async (wat, { leden = LEDEN, spelers = [] } = {}) => {
    await rust();
    const stukken = [
      ...h.ephemeral.slice(gelezen.ephemeral).map((x) => [x.user, `fluistering: ${x.text}`]),
      ...h.views.slice(gelezen.views).filter((v) => v.fn === 'publish').map((v) => [v.args.user_id, `home: ${spelInHome(v.args.view)}`]),
    ];
    Object.assign(gelezen, { ephemeral: h.ephemeral.length, views: h.views.length });
    const over = Object.fromEntries(LEDEN.map((id) => [id, stukken.filter(([wie]) => wie === id).map(([, x]) => x)]));
    const fout = stukken.filter(([wie]) => !LEDEN.includes(wie)).map(([wie, x]) => `${wie} is geen lid: ${x}`);
    for (const [id, re] of antwoorden.splice(0)) {
      const i = over[id].findIndex((x) => re.test(x));
      if (i < 0) fout.push(`${id} kreeg geen antwoord ${re}`);
      else over[id].splice(i, 1);
    }
    for (const id of LEDEN) {
      const i = over[id].indexOf(`fluistering: ${HERINNERING}`);
      if (i >= 0 && !eerderHerinnerd.has(id)) { over[id].splice(i, 1); eerderHerinnerd.add(id); }
    }
    const maat = over[leden.find((id) => id !== verrader && !spelers.includes(id))].sort();
    for (const id of LEDEN) {
      const mijn = over[id].sort();
      const verwacht = leden.includes(id) ? maat : [];
      const ruim = spelers.includes(id) ? mijn.filter((x) => !/^home/.test(x) || !new Set([...maat, `home: ${JSON.stringify([JSON.parse(kaart(id)), []])}`]).has(x)) : mijn;
      const eis = spelers.includes(id) ? verwacht.filter((x) => !/^home/.test(x)) : verwacht;
      if (JSON.stringify(ruim) !== JSON.stringify(eis)) fout.push(`${id === verrader ? 'de verrader' : 'een gewoon lid'} kreeg ${mijn.length}, een ander ${verwacht.length}: ${mijn.map((x) => x.slice(0, 120)).join(' | ')}`);
    }
    h.ok(fout.length === 0, `${wat}: elke fluistering en Home (${stukken.length}) is een antwoord op een eigen klik, de ene herinnering, of voor alle leden gelijk (${maat.length} elk)${fout.map((x) => `\n  ${x}`).join('')}`);
  };
  await bezorgproef('de trekking');

  // ── Het venster, vóór woensdag 11:05 ──
  let vA;
  const spoorA = await sporenVan(a, async () => { vA = await open(a); });
  h.ok(vA?.type === 'modal' && vA.callback_id === 'modal_rk_snipper' && vA.close?.text === 'Dicht' && !vA.submit, 'de knop opent een venster met alleen een sluitknop');
  h.ok(/Uw snipper ligt nog in het vet/.test(tekstVan(vA)) && !ROLTEKST.test(tekstVan(vA)) && !genoemd(tekstVan(vA)).length, 'een gewoon lid: de snipper ligt nog in het vet');
  h.ok(spoorA.length === 2 && /^venster open: /.test(spoorA[0]) && spoorA[1] === 'bestand rottekroket.json: ', `openen laat alleen het venster en een aantekening in rottekroket.json na: geen post, fluistering, Home, reactie, logregel of ander bestand (${spoorA.map((x) => x.slice(0, 60))})`);
  h.ok(JSON.stringify(vA) === JSON.stringify(await open(b)) && rkStaat().ronde.geopend.join() === [a, b].join(), 'een ander gewoon lid ziet precies hetzelfde venster, en beiden staan als geopend in de ronde');
  h.ok((await Promise.all([h.klik('rk_snipper_open', a), h.klik('rk_snipper_open', a)])) && rkStaat().ronde.geopend.join() === [a, b].join(), 'nog eens openen (een dubbelklik) noteert niemand dubbel');
  const vreemd = await venster('UX');
  h.ok(/niet op de lijst/.test(vreemd) && !vreemd.includes('\n') && !rkStaat().ronde.geopend.includes('UX'), `wie geen verdachte is, leest één regel (${vreemd})`);

  // ── De herinnering: voor iedereen dezelfde, één keer, na een half uur en alleen voor wie zijn venster niet opende ──
  let berichtTs = 1800000100;
  const bericht = async (id) => { await h.gebeurtenis('message', { user: id, text: 'de mosterd is op', channel: 'CKANAAL', ts: `${++berichtTs}.000100` }); await h.wacht(50); };
  let herinnerVanaf = h.ephemeral.length;
  const herinneringen = () => h.ephemeral.slice(herinnerVanaf).filter((x) => /snipper van de Rotte Kroket/.test(x.text));
  zetKlok('2026-12-07', 11, 20);
  await bericht(verrader); await bericht(c);
  h.ok(herinneringen().length === 0, 'achttien minuten na de trekking: nog geen herinnering');
  zetKlok('2026-12-07', 11, 40);
  const regelsHerinnering = logRegels.length;
  h.schakel.slack = (ns, fn) => { if (ns === 'chat' && fn === 'postEphemeral') throw new Error('nep-429'); };
  await bericht(c);
  h.ok(await wachtTot(() => herinneringen().length === 1) && await wachtTot(() => !rkStaat().ronde.herinnerd.length), 'een herinnering die niet aankomt, telt niet');
  h.schakel.slack = null;
  antwoorden.push([c, /snipper van de Rotte Kroket/]); // de poging die niet aankwam, staat wel in h.ephemeral
  herinnerVanaf = h.ephemeral.length;
  await Promise.all([bericht(c), bericht(c), bericht(verrader), bericht(a)]);
  await wachtTot(() => herinneringen().length >= 2);
  await h.wacht(3000);
  h.ok(herinneringen().map((x) => x.user).sort().join() === [c, verrader].sort().join() && herinneringen().every((x) => x.text === HERINNERING),
    `wie zijn venster niet opende krijgt één herinnering, de verrader en een gewoon lid dezelfde (${herinneringen().length})`);
  await bericht(c); await bericht(verrader); await h.wacht(1500);
  h.ok(herinneringen().length === 2 && rkStaat().ronde.herinnerd.slice().sort().join() === [c, verrader].sort().join(), 'een volgend bericht geeft geen tweede herinnering');
  h.ok(!logRegels.slice(regelsHerinnering).some((r) => genoemd(r).length), 'de herinnering laat geen logregel met een lid na');
  h.ok(!(await beschuldig('1800000002.000100')), 'tijdens de ronde krijgt een beschuldiging geen vlag');

  // De verrader leest zijn rol in hetzelfde venster, achter dezelfde knop.
  let vVerrader;
  const spoorV = await sporenVan(verrader, async () => { vVerrader = await open(verrader); });
  zelfdeSpoor('voor het eerst openen', spoorA, spoorV);
  const DOEL = { 'vijand-ontsnapt': 'weekvijand', 'weinig-offers': 'offeren', 'gele-kaart': 'gele kaart', 'werf-handlanger': 'Werf een handlanger', 'druk-evenement': 'rotte evenement', 'valse-verdenking': 'minstens twee stemmen' };
  h.ok(/\*U bent deze week de Rotte Kroket\.\* Niemand weet het, en zo moet het blijven\./.test(tekstVan(vVerrader)) && tekstVan(vVerrader).includes(`*Uw doel:*`)
    && tekstVan(vVerrader).includes(DOEL[ronde.doel]) && /Uw snipper is leeg\. Verzin er zelf een, en wees overtuigend\. Aangebrande snippers bestaan ook\./.test(tekstVan(vVerrader)),
  `de verrader leest zijn rol, zijn doel (${ronde.doel}) en zijn lege snipper`);
  const { blocks: bV, ...omslagV } = vVerrader;
  const { blocks: bA, ...omslagA } = vA;
  h.ok(JSON.stringify(omslagV) === JSON.stringify(omslagA), 'titel, sluitknop en kenmerken van zijn venster zijn die van ieder ander');

  // Nog eens openen, een venster dat mislukt, en de App Home openen: ook dat spoor is voor beiden gelijk. Een mislukt
  // venster geeft één logregel zonder lid en een fluistering aan wie klikte; de Home openen noemt in de log geen naam.
  const rondje = (id) => sporenVan(id, async () => {
    await open(id);
    h.schakel.slack = (ns, fn) => { if (ns === 'views' && fn === 'open') throw Object.assign(new Error(`stuk voor ${id}`), { data: { error: 'expired_trigger_id' } }); };
    await open(id);
    h.schakel.slack = null;
    await h.gebeurtenis('app_home_opened', { user: id, tab: 'home' });
    antwoorden.push([id, /^fluistering: _Er ging iets mis/], [id, /^home: /]);
  });
  const rondjeA = await rondje(a);
  h.ok(rondjeA.filter((x) => /^log: /.test(x)).join('\n') === 'log: ⚠️ Rotte Kroket: het openen van een snipper mislukte: expired_trigger_id\nlog: 🏠 App Home geopend door een lid'
    && rondjeA.filter((x) => /^fluistering aan LID: _Er ging iets mis/.test(x)).length === 1 && rondjeA.filter((x) => /^home van LID/.test(x)).length === 1,
  `een mislukt venster en de Home openen: twee logregels zonder lid, één fluistering en één Home aan wie klikte (${rondjeA.map((x) => x.slice(0, 40))})`);
  zelfdeSpoor('nog eens openen, een mislukt venster en de Home', rondjeA, await rondje(verrader));
  await bezorgproef('de vensters en de herinnering');

  // ── Het stembord, meteen na de trekking. De eerste bordpost mislukt (Slack hapert): de volgende tik post hem, één keer. ──
  const faalEenKeer = (re) => { let gefaald = false; h.schakel.faalPost = (args) => !gefaald && re.test(args.text || '') && (gefaald = true); };
  const borden = () => h.posts.filter((p) => /HET STEMBORD/.test(p.text || '')).length;
  faalEenKeer(/HET STEMBORD/);
  h.ok(JSON.stringify(await tik('2026-12-07', 11, 45)) === '[]' && rkStaat().ronde.stembord === null && borden() === 0, 'de bordpost mislukt, het bord staat weer op null');
  h.ok(JSON.stringify(await tik('2026-12-07', 11, 50)) === '["stembord"]' && borden() === 1 && !!rkStaat().ronde.stembord?.ts, 'de volgende tik post het stembord, met zijn ts');
  h.ok((await tik('2026-12-07', 11, 55)).length === 0 && borden() === 1, 'daarna geen tweede bord');
  h.schakel.faalPost = false;

  // ── Sabotages (de oude knoppen, zonder plek in de Home) ──
  const { rkSaboteer } = h.index;
  const spoorSabotage = await sporenVan(a, async () => { for (const knop of ['rk_sabotage_ranzig', 'rk_sabotage_greep', 'rk_sabotage_gerucht']) await h.klik(knop, a); });
  h.ok(spoorSabotage.length === 0 && rkStaat().ronde.sabotages.length === 0, `een sabotageklik van een ander lid laat geen enkel spoor na (${spoorSabotage})`);
  h.schrijf('vetpot.json', { pot: 20, geopend: true });
  const pot = () => h.lees('vetpot.json').pot;
  zetKlok('2026-12-08', 12, 20);
  const greep = rkSaboteer(verrader, 'greep', { nu: amsMoment('2026-12-08', 12, 20) });
  h.ok(greep?.ok && greep.sabotage.meldTs === amsMoment('2026-12-08', 13, 0) && pot() === 20, 'dinsdag 12:20: greep vastgelegd, melding om 13:00, de pot nog heel');
  const meldingen = () => h.posts.filter((p) => /ROTTE KROKET WAS HIER/.test(p.text || ''));
  h.ok((await tik('2026-12-08', 12, 55)).length === 0 && pot() === 20 && meldingen().length === 0, 'dinsdag 12:55: geen melding, de pot onveranderd');
  h.ok((await tik('2026-12-08', 13, 0)).includes('melding') && pot() === 15, `dinsdag 13:00: melding en de pot precies 5 lager (${pot()})`);
  h.ok(meldingen().length === 1 && /verdampten uit de Vetpot/.test(meldingen()[0].text) && !genoemd(meldingen()[0].text).length, 'één melding, zonder naam');
  h.ok((await tik('2026-12-08', 13, 5)).length === 0 && pot() === 15 && meldingen().length === 1, 'de volgende tik meldt niets opnieuw');

  // De stappen die de bot nog niet uitvoert (tussenstand, evenement): overgeslagen, zonder iets te noteren.
  const voorStil = JSON.stringify(rkStaat());
  const postsStil = h.posts.length;
  h.ok(JSON.stringify(await tik('2026-12-08', 17, 0)) === '[]' && JSON.stringify(rkStaat()) === voorStil && !h.posts.slice(postsStil).some((p) => /🥀/.test(p.text || '')),
    'dinsdag 17:00: de tussenstand wordt stil overgeslagen en niet afgevinkt');

  // ── Woensdag: de eerste hint en de snippers ──
  zetKlok('2026-12-09', 9, 30);
  const gerucht = 'Iemand at stiekem de laatste kroket op.';
  h.ok(rkSaboteer(verrader, 'gerucht', { nu: amsMoment('2026-12-09', 9, 30), tekst: gerucht })?.ok, 'woensdag 09:30: gerucht vastgelegd');
  zetKlok('2026-12-09', 11, 4);
  h.ok(/ligt nog in het vet/.test(await venster(a)), 'woensdag 11:04: de snipper ligt nog in het vet');
  const hintPosts = () => h.posts.filter((p) => /DE FRITUUR SPREEKT IEMAND VRIJ/.test(p.text || ''));
  const voorHint = h.views.length;
  const woensdag = await tik('2026-12-09', 11, 5);
  h.ok(woensdag.includes('aanwijzing') && woensdag.includes('melding'), `woensdag 11:05: de hint en de melding van het gerucht (${woensdag})`);
  h.ok(h.posts.some((p) => (p.text || '').includes(gerucht)), 'het gerucht staat letterlijk in het kanaal');
  // De regels van een hint: het alibi, wie er nog verdacht is en de waarschuwing.
  const regelVan = (tekst, re) => tekst.split('\n').find((r) => re.test(r)) || '';
  const nogVerdachtRegel = (vrij) => {
    const n = ronde.verdachten.filter((id) => !vrij.includes(id)).map((id) => bijnaamVan(id));
    return `> Nog verdacht: ${n.slice(0, -1).join(', ')} en ${n.at(-1)}.`;
  };
  const [vrij3, vrij4] = [ronde.hints[3], ronde.hints[4]];
  const hint3 = hintPosts()[0]?.text || '';
  h.ok(hintPosts().length === 1 && hint3.includes(`*${BIJNAMEN[vrij3]}*`) && regelVan(hint3, /Nog verdacht/) === nogVerdachtRegel([vrij3])
    && hint3.includes('Eén hint per ronde kan vervalst zijn.') && hint3.includes('Uw eigen snipper ligt klaar.') && knoppenVan(hintPosts()[0].blocks) === 'rk_snipper_open,rk_stem_open',
  `de hint: een vrijgesproken naam met alibi, en "Nog verdacht" zonder die naam\n${hint3}`);
  const { aanwijzingen: aw3 } = rkStaat().ronde;
  h.ok(aw3.length === 1 && aw3[0].dag === 3 && aw3[0].vrij === vrij3 && aw3[0].vervalst === false && hint3.includes(aw3[0].tekst) && Object.keys(aw3[0]).sort().join() === 'dag,tekst,vervalst,vrij',
    'de hint staat in de ronde, met dag, naam, tekst en vervalst');
  const geheugen3 = rkStaat().hintgeheugen;
  h.ok(geheugen3.length === 1 && /^\w+:(waar|onwaar):\d$/.test(geheugen3[0]), `de zin staat in het hintgeheugen (${geheugen3})`);
  h.ok((await tik('2026-12-09', 11, 10)).length === 0 && hintPosts().length === 1, 'een tweede tik op woensdag doet niets');
  homeGelijk('na de hint');
  h.ok(kaart(a).includes(BIJNAMEN[vrij3]) && await wachtTot(() => iedereen(voorHint)), 'de hint staat in de kaart, en alle Homes zijn ververst');
  for (const id of LEDEN.filter((x) => x !== verrader)) {
    const s = ronde.snippers[id];
    const verwacht = s.soort === 'aangebrand' ? 'Uw snipper is aangebrand. Hier stond iets, maar het vet was te heet.'
      : `Uw snipper: *het is niet ${BIJNAMEN[s.over]}.* Vertel het, of houd het voor u.`;
    const tekst = await venster(id);
    h.ok(tekst === verwacht, `woensdag na de hint: de snipper van een gewoon lid (${s.soort}): ${tekst}`);
  }
  const spoorGaar = await sporenVan(a, () => open(a));
  let gaarV;
  zelfdeSpoor('openen als de snippers gaar zijn', spoorGaar, await sporenVan(verrader, async () => { gaarV = await open(verrader); }));
  h.ok(spoorGaar.length === 1 && /Verzin er zelf een/.test(tekstVan(gaarV)), 'de snipper van de verrader blijft leeg, en nog eens openen laat alleen het venster na');
  await bezorgproef('maandag tot en met de eerste hint');

  // ── Donderdag 09:05: de tweede hint. Eén verdachte is net vertrokken: die heet "een vergeten lid". ──
  h.ok((await tik('2026-12-10', 9, 0)).length === 0, 'donderdag 09:00: nog niets');
  const allen = h.lees('members.json');
  const weg = [a, b, c, d, e].find((id) => ![vrij3, vrij4].includes(id));
  h.schrijf('members.json', Object.fromEntries(Object.entries(allen).filter(([id]) => id !== weg)));
  h.ok(JSON.stringify(await tik('2026-12-10', 9, 5)) === '["aanwijzing"]' && rkStaat().ronde.aanwijzingen.length === 2, 'donderdag 09:05: de tweede hint');
  const overDonderdag = Object.keys(ronde.snippers).find((id) => ronde.snippers[id].over === weg);
  h.ok(!overDonderdag || /het is niet een vergeten lid/.test(await venster(overDonderdag)), 'ook een snipper over een vertrokken lid noemt hem zo');
  await bezorgproef('de tweede hint', { leden: LEDEN.filter((id) => id !== weg) });
  h.schrijf('members.json', allen);
  const hint4 = hintPosts()[1]?.text || '';
  h.ok(hint4.includes(`*${BIJNAMEN[vrij4]}*`) && regelVan(hint4, /Nog verdacht/) === nogVerdachtRegel([vrij3, vrij4]).replace(BIJNAMEN[weg], 'een vergeten lid')
    && hint4.includes('Eén hint per ronde kan vervalst zijn.') && !hint4.includes('Uw eigen snipper'), `de tweede hint laat er vier over, en een vertrokken lid heet "een vergeten lid"\n${hint4}`);
  h.ok(rkStaat().hintgeheugen.length === 2 && rkStaat().hintgeheugen[1] !== geheugen3[0], `een andere zin dan woensdag (${rkStaat().hintgeheugen})`);
  h.ok((await tik('2026-12-10', 9, 10)).length === 0 && hintPosts().length === 2, 'een tweede tik op donderdag doet niets');
  homeGelijk('na de tweede hint');

  // De echte knop en het venster: een geblokkeerde verrader wordt geweigerd, een te kort gerucht ook.
  h.schrijf('verbanning.json', { [verrader]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const e0 = h.ephemeral.length;
  await h.klik('rk_sabotage_ranzig', verrader);
  antwoorden.push([verrader, /^home: /]); // de oude weigering staat in zijn eigen Home (taak 6 vervangt deze knoppen)
  h.ok(h.ephemeral.length === e0 && rkStaat().ronde.sabotages.length === 2, 'een geblokkeerde verrader saboteert niet, en het kanaal merkt niets');
  h.schrijf('verbanning.json', {});
  const kort = await h.verstuur('modal_rk_gerucht', verrader, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: 'ja' } } });
  h.ok(kort?.response_action === 'errors' && !!kort.errors.rk_gerucht_tekst, 'een te kort gerucht wordt geweigerd op rk_gerucht_tekst');

  // Donderdag 09:30: ranzig vet, gemeld om 10:00. Daarna doet de eerstvolgende aanval 0 schade, met wapen in de hand en HP onaangeroerd; de daaropvolgende doet weer schade.
  // Ranzig vet kan alleen als er een weekvijand rondwaart: zet hem zelf neer, niet afhankelijk van wat de opstart deed.
  h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: { [a]: { inHand: 'vetbom' }, [b]: { inHand: 'vetbom' } } });
  zetKlok('2026-12-10', 9, 30);
  h.ok(rkSaboteer(verrader, 'ranzig', { nu: amsMoment('2026-12-10', 9, 30) })?.ok, 'donderdag 09:30: ranzig vet vastgelegd');
  const donderdag = await tik('2026-12-10', 10, 0);
  h.ok(JSON.stringify(donderdag) === '["melding"]' && rkStaat().ronde.ranzigVet === true, 'donderdag 10:00: de melding, het vet ligt klaar');
  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
  const ranzigPosts = h.posts.length;
  const [r1, r2] = await Promise.all([h.index.voerBamischijfAanval(h.client, a, true), h.index.voerBamischijfAanval(h.client, b, false)]);
  const na1 = h.lees('bamischijf.json');
  const ranzig = [r1, r2].filter((r) => /ranzig vet/.test(r.tekst));
  h.ok(ranzig.length === 1, `van twee gelijktijdige aanvallen krijgt er precies een het ranzige vet (${ranzig.length})`);
  const slachtoffer = /ranzig vet/.test(r1.tekst) ? a : b;
  h.ok(!ranzig[0].tekst.includes(bijnaam) && !ranzig[0].tekst.includes(verrader), 'de ranzige zin noemt niemand');
  h.ok(na1.strijders[slachtoffer]?.schade === 0 && na1.strijders[slachtoffer].laatsteAanval && na1.arsenaal[slachtoffer].inHand === 'vetbom', 'ranzige aanval: 0 schade, telt als poging, wapen blijft in de hand');
  h.ok(!h.posts.slice(ranzigPosts).some((p) => /offert/.test(p.text || '')), 'ranzige aanval: het offer is niet gebracht (geen offerpost)');
  h.ok(na1.hp === 40 - (na1.strijders[slachtoffer === a ? b : a].schade || 0) && rkStaat().ronde.ranzigVet === false, 'HP daalde alleen door de andere aanval en het vet is op');
  const ranzigMelding = h.posts.slice(ranzigPosts).filter((p) => /ranzig/i.test(p.text || ''));
  h.ok(ranzigMelding.length === 1 && /HET VET WAS RANZIG/.test(ranzigMelding[0].text) && !/<@|\d{1,2}:\d{2}/.test(ranzigMelding[0].text) && !genoemd(ranzigMelding[0].text).length,
    'de ranzige aanval meldt het kanaal één keer, zonder aanvaller, verrader of tijdstip');
  const nogEen = await h.index.voerBamischijfAanval(h.client, c, false);
  h.ok(/deed −\d+ HP|miste/.test(nogEen.tekst) && !/ranzig/.test(nogEen.tekst) && h.lees('bamischijf.json').strijders[c].schade >= 0, 'de volgende aanval is weer gewoon');

  // Een gele kaart via de bestaande stemming komt in de ronde (ook de lijst van geleKaarten blijft los van de verrader).
  h.schrijf('geleKaarten.json', {}); h.schrijf('verbanning.json', {}); h.schakel.reacties = [{ name: 'large_yellow_square', users: LEDEN.filter((id) => id !== b).slice(0, 2) }];
  await h.index.startGeleKaartPoll(h.client, b, a, 'voor de test', 'CKANAAL');
  h.schrijf('gelekaartpoll.json', { ...h.lees('gelekaartpoll.json'), godStem: 'terecht', sluitTs: Date.now() - 1 });
  await h.index.sluitGeleKaartPoll(h.client, { rng: () => 0.9 });
  h.ok(h.lees('gelekaartpoll.json').uitkomst === 'terecht' && rkStaat().ronde.geleKaarten.includes(b), `een gele kaart via de stemming staat in ronde.geleKaarten (${JSON.stringify(rkStaat().ronde.geleKaarten)})`);
  h.schrijf('verbanning.json', {}); h.schakel.reacties = [];

  // ── Stemmen (nog de oude stemming) ──
  await h.klik('rk_stem_open', a);
  const modal = h.views.filter((v) => v.fn === 'open').at(-1)?.args?.view;
  const opties = (modal?.blocks || []).find((bl) => bl.block_id === 'rk_stem')?.element.options.map((o) => o.value) || [];
  h.ok(modal?.callback_id === 'modal_rk_stem' && opties.length === 5 && !opties.includes(a), 'de modal toont de verdachten zonder de kiezer');
  for (const [kiezer, keuze] of [[a, verrader], [b, verrader], [c, a]]) {
    h.ok(await h.verstuur('modal_rk_stem', kiezer, stemKeuze(keuze)) === undefined, 'een stem aangenomen');
    antwoorden.push([kiezer, /^fluistering: .*u wijst \*/]);
  }
  h.ok(/3 van 6 hebben gestemd/.test(bord()), 'het bord toont alleen het aantal: 3 van 6');
  h.ok(!genoemd(bord()).length, 'het bord noemt niemand');
  h.ok((await h.verstuur('modal_rk_stem', a, stemKeuze(a)))?.response_action === 'errors', 'op uzelf stemmen wordt geweigerd');
  h.ok((await tik('2026-12-10', 14, 55)).length === 0 && rkStaat().ronde.aanwijzingen.length === 2 && rkStaat().ronde.sabotages.length === 3 && !rkStaat().ronde.tussenstanden.length,
    'donderdag 14:55, na twee hints en drie sabotages: nog geen onthulling, en geen tussenstand afgevinkt');

  await bezorgproef('donderdag, met aanvallen, een gele kaart en stemmen', { spelers: [a, b, c] });

  // ── De geheimhoudingsproef: geen spoor sinds de trekking noemt de verrader ──
  // De verrader staat terecht onder "Nog verdacht", in de stemlijst, bij de handdrukknoppen in de Home (elk ander lid)
  // en in de stembevestiging aan wie op hem stemde. Die gaan er hier uit; verder noemt geen spoor hem.
  // Zijn eigen Home noemt hem als lid en zijn eigen venster kent zijn rol: die tellen hier niet mee. Dat hij er niet
  // meer of andere krijgt dan een ander, bewijzen de bezorgproef en de vergelijking van sporen hierboven.
  const stemmen = rkStaat().ronde.stemmen;
  const zonderLedenlijst = (_, v) => (v?.block_id === 'rk_stem' || /^handdruk_/.test(v?.action_id || '') ? undefined
    : typeof v === 'string' ? v.replace(/Nog verdacht: [^\n]*/g, '') : v);
  const zichtbaar = [
    ...h.posts.slice(vanaf.posts).map((p) => ['post', JSON.stringify(p, zonderLedenlijst)]),
    ...h.updates.slice(vanaf.updates).map((u) => ['update', JSON.stringify(u, zonderLedenlijst)]),
    ...h.ephemeral.slice(vanaf.ephemeral)
      .map((x) => ['ephemeral', stemmen[x.user] === verrader ? x.text.replace(`u wijst *${bijnaam}* aan`, '') : x.text]),
    ...h.views.slice(vanaf.views).filter((v) => !(v.fn === 'publish' && v.args.user_id === verrader) && !/U bent deze week de Rotte Kroket/.test(JSON.stringify(v.args)))
      .map((v) => [`views.${v.fn}`, JSON.stringify(v.args, zonderLedenlijst)]),
    ...logRegels.slice(vanaf.log).filter((r) => !/^[✔✖] /.test(r)).map((r) => ['console', r]), // zonder de regels van h.ok zelf
    ['weekgebeurtenissen.json', JSON.stringify(h.lees('weekgebeurtenissen.json'))],
    ['auditlog.json', JSON.stringify(h.lees('auditlog.json'))],
    ['dashboard', JSON.stringify(rotteKroketDashboard())],
  ];
  const plekVan = (tekst) => [new RegExp(`\\b${verrader}\\b`), new RegExp(`\\b${bijnaam}\\b`, 'i')].map((re) => tekst.search(re)).find((i) => i >= 0);
  const lekken = zichtbaar.filter(([, tekst]) => plekVan(tekst) !== undefined)
    .map(([bron, tekst]) => `${bron}: …${tekst.slice(Math.max(0, plekVan(tekst) - 80), plekVan(tekst) + 40)}…`);
  const elkeBron = ['post', 'update', 'ephemeral', 'views.publish', 'views.open', 'console'].every((x) => zichtbaar.some(([y]) => y === x));
  h.ok(elkeBron && lekken.length === 0,
    `geheimhouding: ${zichtbaar.length} sporen van elke soort, geen noemt de verrader${lekken.length ? `\n  ${lekken.join('\n  ')}` : ''}`);
  // Elke logregel over het spel staat op de lijst SPELREGELS, en die noemt geen lid: ook een regel zonder naam valt dus op.
  const spelRegels = logRegels.slice(vanaf.log).filter((r) => !/^[✔✖] /.test(r) && SPELREGEL.test(r));
  const onbekend = spelRegels.filter((r) => !SPELREGELS.some((re) => re.test(r)));
  h.ok(spelRegels.length > 0 && onbekend.length === 0, `elke logregel over de Rotte Kroket (${spelRegels.length}) is een bekende regel zonder lid${onbekend.map((r) => `\n  ${r}`).join('')}`);
  // De audit-log en de weekgebeurtenissen kennen de trekking, maar noemen de verrader en de rest van de kring niet.
  // Alleen wat a, b en c in deze test zelf deden of kregen (een aanval, een gele kaart) draagt hun naam.
  const audit = h.lees('auditlog.json').items;
  const week = h.lees('weekgebeurtenissen.json').events;
  const eigenDaad = (x) => [a, b, c].includes(x.userId) && x.type !== 'rottekroket';
  const kringGenoemd = [...audit, ...week.filter((x) => !eigenDaad(x))].filter((x) => genoemd(JSON.stringify(x)).some((id) => ronde.kring.includes(id)));
  h.ok(audit.some((x) => x.samenvatting === 'rotteKroketTrek') && week.some((x) => x.type === 'rottekroket' && x.userId === null) && kringGenoemd.length === 0,
    `de audit-log (${audit.length}) en de weekgebeurtenissen (${week.length}) kennen de trekking, maar noemen niemand uit de kring${kringGenoemd.map((x) => `\n  ${JSON.stringify(x)}`).join('')}`);
  // Op schijf staat de rol alleen in rottekroket.json: geen venster, rol of snipper in een ander bestand.
  const rolOpSchijf = bestanden().filter((f) => path.basename(f) !== 'rottekroket.json' && (ROLTEKST.test(fs.readFileSync(f, 'utf8')) || /"(kring|snippers|handlanger)"/.test(fs.readFileSync(f, 'utf8'))));
  h.ok(bestanden().some((f) => path.basename(f) === 'rottekroket.json') && rolOpSchijf.length === 0, `de rol en de snippers staan alleen in rottekroket.json (${bestanden().length} bestanden, ${rolOpSchijf.map((f) => path.relative(h.state, f))})`);

  // ── De onthulling (nog de oude) ──
  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, id === verrader ? 3 : 10])));
  h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
  // De onthullingspost mislukt: punten en roem zijn geboekt, de tekst ligt in de ronde, en de volgende tik post hem.
  const onthullingen = () => h.posts.filter((p) => /ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/.test(p.text || '')).length;
  faalEenKeer(/ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/);
  h.ok((await tik('2026-12-10', 15, 0)).includes('onthulling') && onthullingen() === 0 && rkStaat().ronde.onthuld === true && rkStaat().ronde.onthullingGepost === false,
    'donderdag 15:00: onthulling geboekt, maar de post mislukt');
  const roem = h.lees('roem.json');
  h.ok(roem[a] === 53 && roem[b] === 53 && roem[c] === 50 && roem[verrader] === 50,
    `roem: goede stemmers +3, verloren punten kosten geen roem (${JSON.stringify(roem)})`);
  const scores = h.lees('scores.json');
  h.ok(scores[a] === 13 && scores[b] === 13 && scores[c] === 10 && scores[verrader] === 0,
    `goede stemmers +3, de verrader -3 (geklemd op 0), de rest niets (${JSON.stringify(scores)})`);
  h.ok(JSON.stringify(await tik('2026-12-10', 15, 5)) === '["onthullingPost"]' && onthullingen() === 1 && rkStaat().ronde.onthullingGepost === true,
    'donderdag 15:05: de volgende tik post de onthulling, één keer');
  h.ok(JSON.stringify(h.lees('scores.json')) === JSON.stringify(scores) && JSON.stringify(h.lees('roem.json')) === JSON.stringify(roem),
    'het opnieuw posten boekt geen punten en geen roem');
  h.ok((await tik('2026-12-10', 15, 10)).length === 0 && onthullingen() === 1, 'geen tweede onthulling');
  h.schakel.faalPost = false;

  const plek = [/ROTTE KROKET IS OPGESTAAN/, /HET STEMBORD/, /SPREEKT IEMAND VRIJ/, /ROTTE KROKET IS ONTMASKERD/]
    .map((re) => h.posts.findIndex((p) => re.test(p.text || '')));
  h.ok(plek.every((i, k) => i >= 0 && (k === 0 || i > plek[k - 1])), `posts in volgorde: aankondiging, bord, hint, onthulling (${plek})`);
  h.ok(h.posts[plek[3]]?.text.includes(bijnaam) && h.posts[plek[3]].text.includes(DOEL[ronde.doel]), 'de onthulling noemt de bijnaam en het doel van de verrader');
  h.ok(/GESLOTEN/.test(bord()), 'het stembord is gesloten');
  const staat = rkStaat();
  h.ok(staat.ronde.onthuld && staat.geschiedenis.length === 1 && staat.geschiedenis[0].ontmaskerd === true, 'de ronde staat onthuld in de geschiedenis');
  h.ok(/geen ronde/.test(await venster(verrader)) && kaart(verrader) === '[]', 'na de onthulling is het venster van de verrader weer dat van iedereen');

  // Dashboard na de onthulling en afblazen: een onthulde ronde valt niet af te blazen; een lopende ronde wel, zonder de verrader te tonen.
  h.ok(rotteKroketDashboard().fase === 'onthuld' && rotteKroketDashboard().rondes.length === 1 && rotteKroketDashboard().rondes[0].verraderNaam === bijnaam, 'dashboard: fase onthuld, de onthulde ronde staat in de lijst');
  h.ok(Object.keys(rotteKroketDashboard().rondes[0]).sort().join() === 'doel,doelGehaald,maandag,ontmaskerd,uitgesloten,verraderNaam',
    `dashboard: een onthulde ronde toont geen stemmen en geen sabotages (${Object.keys(rotteKroketDashboard().rondes[0])})`);
  h.ok(await voerDashboardActie('rotteKroketAfblazen') === 'Er loopt geen ronde.', 'afblazen zonder lopende ronde doet niets');
  rkBewaar({ ...staat, ronde: { ...staat.ronde, onthuld: false }, geschiedenis: [] });
  h.ok(rotteKroketDashboard().fase === 'stemming' && rotteKroketDashboard().stemmen === 3, 'dashboard: stemming met drie stemmen, zonder wie op wie');
  const postsVoor = h.posts.length;
  const uitAfblazen = await voerDashboardActie('rotteKroketAfblazen');
  const na = rkStaat();
  h.ok(uitAfblazen === 'Ronde afgeblazen.' && na.ronde.afgeblazen === true && rotteKroketDashboard().fase === 'afgeblazen' && rotteKroketDashboard().stemmen === 0, 'afblazen zet de ronde op afgeblazen');
  h.ok(!genoemd(JSON.stringify(rotteKroketDashboard())).length && na.geschiedenis.length === 0, 'na afblazen toont het dashboard de verrader niet en blijft de geschiedenis ongewijzigd');
  h.ok(staat.telling[verrader] === 1 && na.telling[verrader] === 0, `afblazen zet de telling van de verrader terug (${staat.telling[verrader]} -> ${na.telling[verrader]})`);
  const afPosts = h.posts.slice(postsVoor);
  h.ok(afPosts.length === 1 && !genoemd(JSON.stringify(afPosts)).length, 'afblazen post één regel zonder naam');
  h.ok(/GESLOTEN/.test(bord()) && scores[a] === h.lees('scores.json')[a], 'het stembord sluit en er worden geen punten geboekt');

  // Buiten een ronde noemt dezelfde log de naam wel.
  const regels1 = logRegels.length;
  await h.gebeurtenis('app_home_opened', { user: a, tab: 'home' });
  h.ok(logRegels.slice(regels1).includes(`🏠 App Home geopend door ${BIJNAMEN[a]}`), 'buiten een ronde logt het openen van een Home de naam');

  // Elke volgende ronde begint schoon: niets uit een eerdere ronde telt mee. De klok trekt (dinsdag 11:02), niet het dashboard.
  const onthulling = /ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/;
  const dagErna = (dag, n = 1) => amsDelen(amsMoment(dag, 12, 0) + n * 86_400_000).dag;
  const schoon = (dag) => {
    activiteit(LEDEN, amsMoment(dag, 10, 0));
    h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
    h.schrijf('verbanning.json', {});
    h.schrijf('titels.json', {});
    h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: {} });
  };
  const nieuweRonde = async (maandag, vooraf = {}) => {
    const dinsdag = dagErna(maandag);
    rkBewaar({ ...GEEN_RONDE, ...vooraf });
    schoon(dinsdag);
    const p = h.posts.length;
    h.ok((await tik(maandag, 11, 2)).length === 0 && !rkStaat().ronde, `${maandag} 11:02: op maandag trekt de klok niet`);
    const uit = await tik(dinsdag, 11, 2);
    const r = rkStaat().ronde;
    h.ok(uit.includes('trekking') && r?.maandag === maandag && r.handmatig === false && h.posts.slice(p).some((x) => /ROTTE KROKET IS OPGESTAAN/.test(x.text || '')),
      `${dinsdag} 11:02: de klok trekt een verrader en kondigt de ronde aan`);
    h.ok(/> Wie hem nu al aanwijst, verdient 3 punten\. Woensdag 2, donderdag nog maar 1\.\n/.test(h.posts.slice(p).find((x) => /ROTTE KROKET IS OPGESTAAN/.test(x.text || ''))?.text), 'getrokken op dinsdag belooft de aankondiging 3 punten');
    return r;
  };

  // ── Ronde 2 (21-24 dec): de verrader gaat woensdag op vakantie. Een tie bij de stemming: zonder vakantie was hij ontsnapt. ──
  const { verrader: v2 } = await nieuweRonde('2026-12-21');
  const [a2, b2] = LEDEN.filter((id) => id !== v2);
  zetKlok('2026-12-23', 9, 0);
  const act2 = h.lees('activiteit.json');
  h.schrijf('activiteit.json', { ...act2, [v2]: { ...act2[v2], afwezigTot: amsMoment('2026-12-24', 10, 0) } });
  await h.klik('rk_sabotage_greep', v2);
  h.ok(rkStaat().ronde.sabotages.length === 0, 'op vakantie wordt een sabotageklik geweigerd');
  h.ok((await tik('2026-12-24', 9, 10)).includes('stembord') && rkStaat().ronde.uitgesloten === true, 'donderdag 09:10: stembord, de verrader is uitgesloten');
  // Terug van vakantie blijft hij buitenspel: geen sabotage, en alleen zijn eigen venster zegt het.
  zetKlok('2026-12-24', 10, 30);
  await h.klik('rk_sabotage_greep', v2);
  h.ok(rkStaat().ronde.sabotages.length === 0, 'terug van vakantie saboteert de uitgesloten verrader niet');
  homeGelijk('een uitgesloten verrader');
  const buiten2 = await venster(v2);
  h.ok(/U bent deze week de Rotte Kroket/.test(buiten2) && /buitenspel/.test(buiten2) && !/Uw doel/.test(buiten2) && !/buitenspel/.test(await venster(a2)), 'alleen het venster van de uitgesloten verrader zegt dat hij buitenspel staat');
  h.ok(await h.verstuur('modal_rk_stem', a2, stemKeuze(v2)) === undefined && await h.verstuur('modal_rk_stem', b2, stemKeuze(a2)) === undefined, 'een stem op de verrader en een op een ander');
  h.ok((await tik('2026-12-24', 15, 0)).includes('onthulling'), 'donderdag 24 dec 15:00: onthulling');
  const s2 = h.lees('scores.json');
  const post2 = h.posts.filter((p) => onthulling.test(p.text || '')).at(-1)?.text || '';
  h.ok(s2[a2] === 13 && LEDEN.every((id) => id === a2 || s2[id] === 10), `vakantie: de goede stemmer +3, de verrader 0 (${JSON.stringify(s2)})`);
  h.ok(/ONTSNAPT/.test(post2) && /niet uitspelen/.test(post2) && !h.lees('titels.json').meesterverrader, 'vakantie: ontsnapt, maar zonder titel');

  // ── Ronde 3 (4-7 jan 2027): de bot ligt donderdag plat. Niemand stemde, dus de verrader ontsnapt. ──
  const r3 = await nieuweRonde('2027-01-04');
  const v3 = r3.verrader;
  // Een hint zonder bekend feit (een lid dat de bot niet kent): toch een vrijspraak, met de vaste zin en zonder sleutel.
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, hints: { 3: 'UX', 4: r3.hints[4] } } });
  await tik('2027-01-06', 11, 5);
  const kaal = hintPosts().at(-1)?.text || '';
  h.ok(kaal.includes('*een vergeten lid* is het niet. Het vet is er zeker van.') && rkStaat().hintgeheugen.length === 0 && rkStaat().ronde.aanwijzingen[0]?.vrij === 'UX',
    `zonder feit: de vaste zin, en niets in het hintgeheugen\n${kaal}`);
  // Een hint zonder naam: de frituur zwijgt.
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, aanwijzingen: [], hints: { 3: null, 4: r3.hints[4] } } });
  const pZwijg = h.posts.length;
  await tik('2027-01-06', 11, 10);
  const zwijgt = h.posts.slice(pZwijg).filter((p) => /DE FRITUUR ZWIJGT/.test(p.text || ''));
  h.ok(zwijgt.length === 1 && !/SPREEKT IEMAND VRIJ|vervalst/.test(zwijgt[0].text) && rkStaat().ronde.aanwijzingen[0]?.vrij === null, `zonder vrijspraak zwijgt de frituur\n${zwijgt[0]?.text}`);
  homeGelijk('na een zwijgende hint');
  // De hintpost mislukt: de hint staat vast in de ronde en dus op de kaart. Alle Homes verversen toch, en hij wordt niet opnieuw gepost.
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, aanwijzingen: [], hints: r3.hints } });
  await rust();
  const vFaal = h.views.length;
  const hintsFaal = hintPosts().length;
  faalEenKeer(/SPREEKT IEMAND VRIJ/);
  await tik('2027-01-06', 11, 15);
  await rust();
  const naFaal = gepubliceerd(vFaal);
  h.ok(hintPosts().length === hintsFaal && rkStaat().ronde.aanwijzingen[0]?.vrij === r3.hints[3] && iedereen(vFaal) && naFaal.length === LEDEN.length
    && naFaal.every((v) => spelInHome(v.args.view).includes(BIJNAMEN[r3.hints[3]])), `de hintpost mislukt: de hint staat toch in de Home van alle leden (${naFaal.length} Homes ververst)`);
  h.ok((await tik('2027-01-06', 11, 20)).length === 0 && hintPosts().length === hintsFaal && rkStaat().ronde.aanwijzingen.length === 1, 'en de volgende tik post de hint niet opnieuw');
  h.schakel.faalPost = false;
  // Dit doel is gehaald: een ander kreeg een gele kaart (het echte pad zit in ronde 1).
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, doel: 'gele-kaart', geleKaarten: [LEDEN.find((id) => id !== v3)] } });
  h.ok(doelGehaald('gele-kaart', { geleKaartenAnderen: 1 }), 'controle: met die kaart is het doel gehaald');
  const p3 = h.posts.length;
  h.ok((await tik('2027-01-11', 9, 0)).includes('onthulling'), 'maandag 11 jan 09:00: de gemiste onthulling volgt alsnog');
  h.ok((await tik('2027-01-11', 9, 5)).length === 0, 'de volgende tik onthult niet nog eens');
  const post3 = h.posts.slice(p3).filter((p) => onthulling.test(p.text || ''));
  const tekst3 = post3[0]?.text || '';
  h.ok(post3.length === 1 && /ONTSNAPT/.test(tekst3) && tekst3.includes(BIJNAMEN[v3]) && /niemand stemde/.test(tekst3), 'precies één onthulling: ontsnapt, met naam');
  h.ok(rkStaat().geschiedenis.at(-1)?.doelGehaald === true && /\*Gehaald\.\*/.test(tekst3), 'het doel is gehaald');
  h.ok(h.lees('scores.json')[v3] === 10 + 10 + 5, `ontsnapt met doel: +10 en +5 (${h.lees('scores.json')[v3]})`);
  h.ok(h.lees('titels.json').meesterverrader?.houderId === v3 && h.posts.slice(p3).some((p) => /Meesterverrader/.test(p.text || '')), 'de ontsnapte verrader krijgt de titel Meesterverrader');

  // ── 18 jan 2027: een rondeweek met maar twee actieve leden. Geen trekking; dinsdag 17:00 één regel, ook na een tweede tik. ──
  rkBewaar({ ...GEEN_RONDE });
  activiteit(['UA', 'UB'], amsMoment('2027-01-18', 10, 0));
  const p4 = h.posts.length;
  const geenRonde = () => h.posts.slice(p4).filter((p) => (p.text || '').includes('Deze week sluipt er geen Rotte Kroket rond')).length;
  for (const [dag, uur, min] of [['2027-01-18', 11, 2], ['2027-01-19', 11, 2], ['2027-01-19', 16, 55]]) await tik(dag, uur, min);
  h.ok(!rkStaat().ronde && geenRonde() === 0, 'twee actieve leden: geen trekking, en vóór dinsdag 17:00 nog geen regel');
  await tik('2027-01-19', 17, 0);
  h.ok(geenRonde() === 1, 'dinsdag 17:00: één regel dat er geen ronde is');
  await tik('2027-01-19', 17, 5);
  const handNaGeenRonde = await h.index.voerTrekkingUit(h.client, { handmatig: true, nu: amsMoment('2027-01-20', 10, 30) });
  h.ok(!handNaGeenRonde.ok && /geen ronde/.test(handNaGeenRonde.reden) && !rkStaat().ronde, `na "geen ronde" ook geen trekking met de hand (${handNaGeenRonde.reden})`);
  await tik('2027-01-20', 11, 5);
  h.ok(geenRonde() === 1 && h.posts.slice(p4).filter((p) => /🥀/.test(p.text || '')).length === 1, 'een tweede tik meldt het niet opnieuw');
  // Met de hand kan tot woensdag 11:00: daarna komt er die woensdag geen hint meer.
  rkBewaar({ ...GEEN_RONDE });
  schoon('2027-01-20');
  const teLaat = await h.index.voerTrekkingUit(h.client, { handmatig: true, nu: amsMoment('2027-01-20', 11, 5) });
  h.ok(!teLaat.ok && /woensdag 11:00/.test(teLaat.reden) && !rkStaat().ronde, `woensdag 11:05 trekken met de hand wordt geweigerd (${teLaat.reden})`);

  // ── Ronde 4 (1-4 feb 2027): nooit twee keer hetzelfde doel, en de ronde wordt afgeblazen terwijl de bordpost onderweg is. ──
  // Met een dobbelsteen op 0 is het eerste mogelijke doel aan de beurt: de weekvijand, tenzij dat het vorige doel was.
  const metNul = async (f) => { const echt = Math.random; Math.random = () => 0; let p; try { p = f(); } finally { Math.random = echt; } return p; };
  for (const [vorig, verwacht] of [['gele-kaart', 'vijand-ontsnapt'], ['vijand-ontsnapt', 'weinig-offers']]) {
    rkBewaar({ ...GEEN_RONDE, geschiedenis: [{ maandag: '2027-01-04', verrader: 'UA', doel: 'gele-kaart' }, { maandag: '2027-01-18', verrader: 'UB', doel: vorig }] });
    schoon('2027-01-20');
    await metNul(() => h.index.voerTrekkingUit(h.client, { handmatig: true, nu: amsMoment('2027-01-20', 10, 59) }));
    h.ok(rkStaat().ronde?.doel === verwacht, `na het doel ${vorig} volgt een ander doel (${rkStaat().ronde?.doel})`);
  }
  // Die trekkingen waren op woensdag: een stem is dan nog 2 punten waard, en dat belooft de aankondiging ook.
  const woensdagPost = h.posts.filter((p) => /ROTTE KROKET IS OPGESTAAN/.test(p.text || '')).at(-1).text;
  h.ok(/> Wie hem nu al aanwijst, verdient 2 punten\. Donderdag nog maar 1\.\n/.test(woensdagPost) && !/3 punten|Woensdag 2/.test(woensdagPost), `getrokken op woensdag belooft de aankondiging 2 punten: ${regelVan(woensdagPost, /aanwijst/)}`);
  await nieuweRonde('2027-02-01');
  let afblazen = null;
  h.schakel.faalPost = (args) => { if (!afblazen && /HET STEMBORD/.test(args.text || '')) afblazen = h.index.rotteKroketAfblazen(h.client); return false; };
  const uit4 = await tik('2027-02-02', 11, 5);
  await afblazen;
  h.schakel.faalPost = false;
  const bord4 = rkStaat().ronde.stembord;
  const laatste4 = h.updates.filter((u) => u.ts === bord4?.ts).at(-1);
  h.ok(uit4.includes('stembord') && rkStaat().ronde.afgeblazen === true && !!bord4?.ts && /GESLOTEN/.test(laatste4?.text || ''),
    'afgeblazen tijdens de bordpost: het bord krijgt zijn ts en sluit alsnog');

  // ── 15-18 feb 2027: een ronde van vóór Rotte Kroket 2, zoals hij op schijf kan staan: geen kring, geen hintgeheugen ──
  schoon('2027-02-16');
  zetKlok('2027-02-16', 11, 30);
  h.schrijf('rottekroket.json', { telling: { UA: 1 }, overgeslagen: null, geschiedenis: [], ronde: {
    maandag: '2027-02-15', getrokkenTs: amsMoment('2027-02-16', 11, 0), handmatig: false, verrader: 'UA', doel: 'gele-kaart', verdachten: [...LEDEN],
    momentopname: { tellers: Object.fromEntries(LEDEN.map((id) => [id, { offer: 0, duel_gewonnen: 0, raid_aanval: 0 }])), vijandActief: true },
    geleKaarten: [], sabotages: [], ranzigVet: false, stembord: null, stemmen: {}, uitgesloten: false, uitnodigingen: 1,
    aanwijzingen: [{ dag: 3, feit: 'heeftTitel', waarde: false, past: ['UA', 'UB'], tekst: 'De verrader draagt geen titel van het Rijk.' }],
    laatsteUitnodigingTs: amsMoment('2027-02-16', 11, 0), onthuld: false, afgeblazen: false,
  } });
  homeGelijk('een oude ronde');
  const oudeVensters = [];
  for (const id of LEDEN) oudeVensters.push(await venster(id));
  h.ok(new Set(oudeVensters).size === 1 && !ROLTEKST.test(oudeVensters[0]) && !!oudeVensters[0], `een oude ronde: het venster zegt voor iedereen hetzelfde (${oudeVensters[0]})`);
  const oudeStaat = JSON.stringify(rkStaat());
  zetKlok('2027-02-16', 12, 30);
  const eOud = h.ephemeral.length;
  await bericht('UA'); await bericht('UB'); await h.wacht(1500);
  h.ok(!h.ephemeral.slice(eOud).some((x) => /Rotte Kroket/.test(x.text)), 'een oude ronde: geen herinnering');
  const pOud = h.posts.length;
  h.ok((await tik('2027-02-17', 11, 5)).length === 0 && JSON.stringify(rkStaat()) === oudeStaat && !h.posts.slice(pOud).some((p) => /🥀/.test(p.text || '')), 'een oude ronde: een tik op woensdag doet niets');
  h.ok(JSON.stringify(await tik('2027-02-18', 15, 0)) === '["onthulling"]' && h.posts.slice(pOud).some((p) => onthulling.test(p.text || '') && p.text.includes(BIJNAMEN.UA)) && rkStaat().ronde.onthuld,
    'een oude ronde: donderdag 15:00 volgt de oude onthulling');
  // En zonder bestand valt er niets om.
  fs.rmSync(path.join(h.state, 'rottekroket.json'));
  await bericht('UA');
  h.ok(kaart('UA') === '[]' && /geen ronde/.test(await venster('UA')) && JSON.stringify(await tik('2027-02-18', 15, 5)) === '["geenRonde"]' && !rkStaat().ronde,
    'zonder rottekroket.json valt niets om: geen kaart, een venster met uitleg, en de klok meldt dat er geen ronde is');
}, { klok: '2026-12-07T10:00:00+01:00' });
