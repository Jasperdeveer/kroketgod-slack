// Rooktest: De Rotte Kroket 2, met een vaste klok die de test zelf vooruitzet. Run: `node scripts/rooktest/rotte-kroket.js`.
// Ronde 1 (7-10 dec 2026): trekking, de gelijke Home, het venster, de herinnering, stembord, de keuken met zijn meldingen,
// de twee hints, stemmen met inzet, de tussenstanden, de geheimhoudingsproef net vóór 15:00 en de onthulling (ontmaskerd),
// daarna nog eens met een volle Vetpot, een handlanger en een uitgevallen verrader, en afgeblazen. Tussen trekking en
// onthulling bewaken twee proeven dat de verrader niets extra krijgt of achterlaat: sporenVan (elke klik, naast die van
// een gewoon lid) en bezorgproef (elke fluistering en elke Home). Ronde 2 (21-24 dec, vijf verdachten): de verrader op
// vakantie. Ronde 3 (4-7 jan 2027): downtime, de verrader ontsnapt met één stem te weinig. 18 jan: te weinig leden, geen
// ronde. Ronde 4 (1-4 feb): afgeblazen terwijl de bordpost onderweg is. 15-18 feb: een ronde van vóór Rotte Kroket 2
// (zonder kring), en geen bestand.
// Het weekritme: trekking dinsdag, stembord meteen daarna, hints wo 11:05 en do 09:05, tussenstanden di en wo 17:00 en
// do 12:00, onthulling do 15:00.
'use strict';
const fs = require('fs');
const path = require('path');
const util = require('util');
process.env.KROKET_ROOKTEST_SNEL = '1'; // snelle Slack-limiter in index.js: vóór het laden van index.js door het harnas
const harnas = require('./harnas.js');
const { amsDelen, amsMoment, doelGehaald, RK_UITGESLOTEN } = require('../../lib/rottekroket.js');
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
  /^⚠️ Rotte Kroket: stembord niet gepost, de volgende tik probeert het opnieuw: nep-429: post mislukt$/,
  /^⚠️ Rotte Kroket \(evenementStart\) mislukt: nep-429: post mislukt$/,
  /^⚠️ Rotte Kroket: een melding is niet gepost: Error$/, // voor elke soort melding dezelfde regel, één keer, ook voor een deal
];

// Alles wat op de console komt, vanaf de start: de scans lezen het terug.
const logRegels = [];
for (const soort of ['log', 'warn', 'error']) {
  const echt = console[soort].bind(console);
  console[soort] = (...args) => { logRegels.push(util.format(...args)); echt(...args); };
}

// De timers van de bot die binnen vijf seconden afgaan (index.js bundelt een Home-verversing 4 seconden): zolang er een
// loopt, is de bot niet stil.
const lopend = new Set();
const { setTimeout: echteTimer, clearTimeout: echteStop } = globalThis;
globalThis.setTimeout = new Proxy(echteTimer, {
  apply: (_, dit, [fn, ms = 0, ...args]) => {
    const t = echteTimer(() => { lopend.delete(t); fn(...args); }, ms);
    if (!(ms > 5000)) lopend.add(t);
    return t;
  },
});
globalThis.clearTimeout = (t) => { lopend.delete(t); echteStop(t); };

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
  // Het stemvenster insturen, met of zonder het vinkje. Aangenomen: undefined; geweigerd: de fouten. `venster`: wat Slack van
  // het geopende venster meestuurt (de prijs in private_metadata).
  const stem = (kiezer, op, openlijk = false, venster = {}) => h.verstuur('modal_rk_stem', kiezer, {
    rk_stem: { rk_stem_keuze: { selected_option: { value: op } } },
    rk_openlijk: { rk_openlijk: { selected_options: openlijk ? [{ value: 'ja' }] : [] } },
  }, venster);
  const BEVESTIGD = '🥀 _Uw stem is genoteerd. Tot donderdag 15:00 kunt u nog wisselen._';
  const reden = (uit) => (uit?.response_action === 'errors' && uit.errors.rk_stem) || '';
  const saldo = (id) => h.lees('scores.json')[id] || 0;
  const potVan = () => Object.values(rkStaat().ronde.inzetten).reduce((som, n) => som + n, 0);
  const bord = () => h.updates.filter((u) => /STEMBORD/.test(u.text || '')).at(-1)?.text || '';
  const bijnaamVan = (id) => h.lees('members.json')[id].bijnaam;
  const knoppenVan = (blocks) => (blocks || []).filter((b) => b.type === 'actions').flatMap((b) => b.elements.map((e) => e.action_id)).join();
  const regelVan = (tekst, re) => tekst.split('\n').find((r) => re.test(r)) || '';
  const PLECHTIG = '\n\n— De Almachtige Kroket God';
  // Wat er op het open bord hoort te staan.
  const bordTekst = ({ nodig, anderen, gestemd, pot }) => '🥀 *HET STEMBORD* 🥀\n\n' +
    `> Wie is de Rotte Kroket? Om hem te ontmaskeren moeten *${nodig} van de ${anderen} anderen* hem aanwijzen. Overleg dus, en wees snel.\n` +
    '> Stemmen kost 1 punt. Een goede stem is tot en met dinsdag 3 punten waard, op woensdag 2 en op donderdag 1.\n' +
    '> Ontsnapt hij, dan is de pot voor hem.\n' +
    `> _${gestemd} van ${anderen + 1} hebben gestemd. In de pot: ${pot}._${PLECHTIG}`;
  const tussenstandTekst = (...regels) => `🥀 *DE TUSSENSTAND* 🥀\n\n${regels.map((r) => `> ${r}`).join('\n')}${PLECHTIG}`;
  const NODIG3 = 'Om de verrader te ontmaskeren zijn 3 stemmen op zijn naam nodig.';
  // In welke volgorde `doe` bestanden schrijft, en in welke beurt: dezelfde beurt = zonder await ertussen.
  const schrijfvolgorde = async (doe) => {
    const { renameSync } = fs;
    const uit = [];
    let beurt = 0;
    fs.renameSync = (van, naar) => { uit.push([path.basename(naar), beurt]); Promise.resolve().then(() => { beurt += 1; }); return renameSync(van, naar); };
    try { await doe(); } finally { fs.renameSync = renameSync; }
    return uit;
  };
  // Eerst de ronde vastleggen, dan pas boeken, in één ruk: valt de bot ertussen uit, dan betaalt hij nooit twee keer.
  const eerstDeRonde = (volgorde, ...boekingen) => {
    const i = volgorde.findIndex(([f]) => f === 'rottekroket.json');
    const geld = volgorde.map(([f, b], k) => [f, b, k]).filter(([f]) => f === 'scores.json' || f === 'vetpot.json');
    return i >= 0 && boekingen.every((f) => geld.some(([g]) => g === f)) && geld.every(([, b, k]) => k > i && b === volgorde[i][1]);
  };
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
  // emojiRegels uit: de emoji-tip (een losse logregel van een andere functie) mag de geheimhoudingsvergelijking niet verstoren.
  saveInstellingen({ rotteKroket: true, rotteKroketAnker: '2026-12-07', stilModus: false, alleenTestkanaal: false, emojiRegels: false });
  // De foutcode in een logregel: de code van Slack of van het systeem, of de soort fout. Nooit de melding zelf: die kan een
  // naam of id dragen.
  const { rkFoutcode } = h.index;
  h.ok(typeof rkFoutcode === 'function' && rkFoutcode({ data: { error: 'expired_trigger_id' }, message: 'UA' }) === 'expired_trigger_id'
    && rkFoutcode(Object.assign(new Error('UA'), { code: 'ECONNRESET' })) === 'ECONNRESET' && rkFoutcode(new TypeError('UA')) === 'TypeError'
    && rkFoutcode(undefined) === 'onbekend', 'rkFoutcode: de code of de soort fout, nooit de melding');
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
  // Wacht tot de bot stil is: geen lopende timer meer die binnen vijf seconden afgaat, en een halve seconde geen aanroep
  // en geen logregel.
  const gemeten = () => [h.posts, h.updates, h.ephemeral, h.views, h.reactiesGezet, h.uploads, logRegels].map((x) => x.length);
  const rust = async () => {
    let vorig = gemeten().join();
    for (let stil = 0, t = 0; stil < 500; t += 100) {
      if (t > 120_000) throw new Error('de bot wordt niet stil');
      await h.wacht(100);
      const nu = gemeten().join();
      stil = nu === vorig && !lopend.size ? stil + 100 : 0;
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
  // Een bestand als regels `pad = waarde`: elk blad van de JSON met zijn hele pad, zodat te zien is welk lid veranderde en
  // naar welke waarde (`tellers.json UA.duel += 1`, `munt.json boekingen[+0].bedrag = 1`). Een getal dat verandert, telt
  // als verschil (+= of -=): twee leden hebben niet dezelfde stand. Een element dat achteraan bij een lijst kwam, telt
  // vanaf de oude lengte ([+0], [+1], ...). Zo laten twee leden die na elkaar hetzelfde doen hetzelfde spoor na. Een
  // regelbestand (JSONL) is een lijst, andere tekst een lijst van regels.
  const bladen = (f) => {
    const t = fs.readFileSync(f, 'utf8');
    try { return JSON.parse(t); } catch (_) { /* geen JSON */ }
    try { return t.split('\n').filter(Boolean).map((r) => JSON.parse(r)); } catch (_) { return t.split('\n'); }
  };
  const isTijd = (v) => typeof v === 'number' && Math.abs(v) >= 1e11; // epoch-ms
  const volgnummer = /^(nummer|volgnummer|seq)$/; // een teller van het bestand zelf, geen stand van een lid
  const padRegels = (oud, nieuw) => {
    const uit = [];
    const isObj = (x) => x !== null && typeof x === 'object';
    const loop = (a, b, pad, sleutel) => {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      if (isObj(b) && isObj(a) && Array.isArray(a) === Array.isArray(b)) {
        if (Array.isArray(b)) {
          for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const p = `${pad}[${i < a.length ? i : `+${i - a.length}`}]`;
            if (i >= b.length) uit.push(`${p} (weg)`); else loop(a[i], b[i], p, sleutel);
          }
        } else {
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            const p = pad ? `${pad}.${k}` : k;
            if (!(k in b)) uit.push(`${p} (weg)`); else loop(a[k], b[k], p, k);
          }
        }
      } else if (isObj(b)) {
        if (Object.keys(b).length) loop(Array.isArray(b) ? [] : {}, b, pad, sleutel);
        else uit.push(`${pad} = ${JSON.stringify(b)}`);
      } else if (typeof b === 'number' && volgnummer.test(sleutel || '')) uit.push(`${pad} = NR`);
      else if (typeof a === 'number' && typeof b === 'number' && !isTijd(a) && !isTijd(b)) {
        const d = Math.round((b - a) * 1e6) / 1e6;
        uit.push(`${pad} ${d < 0 ? '-=' : '+='} ${Math.abs(d)}`);
      } else uit.push(`${pad} = ${JSON.stringify(b)}`);
    };
    loop(oud, nieuw, '', '');
    return uit;
  };
  // Alleen wat een tijd is, telt niet mee: datums en dagsleutels, Slack-ts en epoch-ms. Elk ander getal blijft staan.
  const tijdloos = (x) => String(x).replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?/g, 'DATUM').replace(/\b\d{1,2}-\d{1,2}-\d{4}\b/g, 'DATUM')
    .replace(/\b\d{10}\.\d{6}\b/g, 'TS').replace(/\b\d{12,}\b/g, 'MS');
  // Alles wat een handeling van een lid achterlaat, van elke soort, met het lid zelf als LID: zo is het spoor van twee
  // leden te vergelijken. Van een venster telt alles behalve de inhoud, van een bestand elk veranderd blad (pad = waarde,
  // zonder tijden), en van rottekroket.json alleen dat het veranderde.
  const sporenVan = async (id, doe) => {
    const inhoud = () => new Map(bestanden().map((f) => [path.relative(h.state, f), bladen(f)]));
    await rust();
    const [posts, updates, ephemeral, views, reacties, uploads, log] = gemeten();
    const voor = inhoud();
    await doe();
    await rust();
    const gewijzigd = [...inhoud()].flatMap(([f, t]) => {
      if (f === 'rottekroket.json') return JSON.stringify(t) === JSON.stringify(voor.get(f)) ? [] : ['bestand rottekroket.json: '];
      return padRegels(voor.get(f), t).map((r) => `bestand ${f}: ${tijdloos(r)}`);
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
  // Wat de console vanaf een punt over de Rotte Kroket zei.
  const rkLog = (vanaf) => logRegels.slice(vanaf).filter((r) => !/^[✔✖] /.test(r) && r.includes('Rotte Kroket'));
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
  // Wat een lid terecht krijgt als antwoord op een eigen klik, voor de bezorgproef hieronder.
  const antwoorden = [];
  // Een saldo zetten zoals het spel het doet: verandert het, dan ververst de Home van dat lid.
  const zetSaldo = (id, n) => { if (saldo(id) !== n) { h.index.pasScoreAan(id, n - saldo(id)); antwoorden.push([id, /^home: /]); } };
  for (const id of LEDEN) zetSaldo(id, 10);
  zetKlok('2026-12-07', 11, 2);
  h.schrijf('weekgebeurtenissen.json', { weekStart: getMondayOfWeek(), events: [] });
  h.schrijf('auditlog.json', { items: [] });
  await rust();
  antwoorden.length = 0; // die Homes kwamen vóór de proef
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
  // De bordpost na de trekking mislukt (Slack hapert): de ronde loopt, stemmen kan al, en een volgende tik post het bord.
  const faalEenKeer = (re) => { let gefaald = false; h.schakel.faalPost = (args) => !gefaald && re.test(args.text || '') && (gefaald = true); };
  const borden = () => h.posts.filter((p) => /HET STEMBORD/.test(p.text || ''));
  faalEenKeer(/HET STEMBORD/);
  // De echte trekking loopt via de route van het dashboard: die schrijft ook in de audit-log.
  const trekZes = (await h.route('POST', '/api/actie', { headers: { authorization: 'Bearer nep' }, body: { actie: 'rotteKroketTrek' } })).data.bericht;
  h.ok(trekZes === 'Trekking gedaan.', `zes actieven: wel een trekking (${trekZes})`);
  h.schakel.faalPost = false;
  h.ok(borden().length === 0 && rkStaat().ronde.stembord === null, 'de bordpost na de trekking mislukt: het bord staat weer op null');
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
  // Dezelfde handeling door een gewoon lid en door de verrader, allebei vanaf precies dezelfde stand. Daarna staat alles
  // weer zoals het was. Geeft het spoor en wat `doe` voor beiden teruggaf.
  const zelfdeHandeling = async (wat, doe) => {
    const staat = JSON.stringify(rkStaat());
    const uit = [];
    for (const id of [a, verrader]) {
      const voor = saldo(id);
      let gaf;
      const spoor = await sporenVan(id, async () => { gaf = await doe(id); });
      for (const x of spoor) {
        if (/^fluistering aan LID/.test(x)) antwoorden.push([id, /^fluistering: /]);
        if (/^home van LID/.test(x)) antwoorden.push([id, /^home: /]);
      }
      uit.push([spoor, gaf]);
      rkBewaar(JSON.parse(staat));
      zetSaldo(id, voor);
      await rust();
    }
    zelfdeSpoor(wat, uit[0][0], uit[1][0]);
    return { spoor: uit[0][0], lid: uit[0][1], rot: uit[1][1] };
  };
  // Een stem, met voor de bezorgproef de bevestiging en bij een betaalde stem de verse Home (het saldo veranderde).
  const stemNu = async (id, op, openlijk, venster) => {
    const voor = saldo(id);
    const uit = await stem(id, op, openlijk, venster);
    await rust();
    if (uit === undefined) antwoorden.push([id, /^fluistering: 🥀 _Uw stem is genoteerd\./]);
    if (saldo(id) !== voor) antwoorden.push([id, /^home: /]);
    return uit;
  };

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

  // ── Het stemvenster: open vanaf de trekking, ook zonder stembord in het kanaal ──
  const stemVenster = async (id) => {
    const n = h.views.length;
    await h.klik('rk_stem_open', id);
    return h.views.slice(n).find((v) => v.fn === 'open')?.args.view;
  };
  const stemBlok = (view, id) => view?.blocks.find((bl) => bl.block_id === id)?.element;
  const { spoor: spoorKnop, lid: stemA, rot: stemV } = await zelfdeHandeling('de stemknop en het stemvenster', stemVenster);
  h.ok(rkStaat().ronde.stembord === null && stemA?.callback_id === 'modal_rk_stem' && spoorKnop.length === 1, `zonder bord kan stemmen al: de knop opent alleen het venster (${spoorKnop.map((x) => x.slice(0, 60))})`);
  const keuzes = (view) => (stemBlok(view, 'rk_stem')?.options || []).map((o) => o.value);
  const zonderKeuzes = (view) => JSON.stringify(view, (k, v) => (k === 'options' && v.length > 1 ? undefined : v));
  h.ok([[a, stemA], [verrader, stemV]].every(([id, view]) => keuzes(view).join() === LEDEN.filter((x) => x !== id).join()) && zonderKeuzes(stemA) === zonderKeuzes(stemV),
    'het stemvenster toont de vijf andere verdachten, en is voor de verrader verder precies gelijk');
  h.ok(/Uw stem kost 1 punt en is vandaag 3 waard als u gelijk hebt\. Wisselen kan, maar kost opnieuw 1 punt\./.test(tekstVan(stemA)) && !genoemd(tekstVan(stemA)).length, 'het venster noemt de prijs en de waarde van vandaag');
  const vinkje = stemA?.blocks.find((bl) => bl.block_id === 'rk_openlijk');
  h.ok(vinkje?.type === 'input' && vinkje.optional === true && vinkje.element.type === 'checkboxes' && vinkje.element.options.map((o) => o.text.text).join() === 'Zet mijn stem in het kanaal' && !vinkje.element.initial_options,
    'met een los vinkje "Zet mijn stem in het kanaal", dat uit staat');

  // ── Het stembord: de volgende tik post het alsnog, één keer ──
  h.ok(JSON.stringify(await tik('2026-12-07', 11, 45)) === '["stembord"]' && borden().length === 1 && !!rkStaat().ronde.stembord?.ts, 'de volgende tik post het stembord, met zijn ts');
  h.ok(borden()[0]?.text === bordTekst({ nodig: 3, anderen: 5, gestemd: 0, pot: '0 punten' }) && knoppenVan(borden()[0].blocks) === 'rk_snipper_open,rk_stem_open',
    `het bord noemt hoeveel er nodig zijn, de waarde en de pot, met beide knoppen\n${borden()[0]?.text}`);
  h.ok((await tik('2026-12-07', 11, 55)).length === 0 && borden().length === 1, 'daarna geen tweede bord');

  // ── De keuken: alleen in het venster van de verrader, nooit in de Home ──
  const KEUKEN = ['ranzig', 'greep', 'gerucht', 'handlanger', 'vervalsing', 'evenement', 'groot'];
  const VENSTER_ID = 'VRK1';
  const inVenster = () => ({ view: { id: VENSTER_ID, callback_id: 'modal_rk_snipper' }, container: { type: 'view', view_id: VENSTER_ID }, channel: undefined });
  const knoppenIn = (view) => (view?.blocks || []).filter((bl) => bl.type === 'actions').flatMap((bl) => bl.elements);
  const keukenKnoppen = (view) => knoppenIn(view).filter((k) => /^rk_keuken_/.test(k.action_id));
  const knopWaarde = (view, id) => knoppenIn(view).find((k) => k.action_id === id)?.value;
  // Een klik in het venster; geeft het venster terug waarmee de bot het verving (views.update), of undefined.
  const klikIn = async (id, user, value) => {
    const n = h.views.length;
    await h.klik(id, user, value === undefined ? {} : { value }, inVenster());
    return h.views.slice(n).find((v) => v.fn === 'update' && v.args.view_id === VENSTER_ID)?.args.view;
  };
  // Een dubbelklik in het venster: beide vensters waarmee de bot antwoordde, in volgorde.
  const dubbelIn = async (id, user, value) => {
    const n = h.views.length;
    await Promise.all([1, 2].map(() => h.klik(id, user, value === undefined ? {} : { value }, inVenster())));
    return h.views.slice(n).filter((v) => v.fn === 'update' && v.args.view_id === VENSTER_ID).map((v) => v.args.view);
  };
  // Een formulier van de keuken insturen zoals Slack het doet: met de private_metadata van het formulier dat de bot toonde.
  const stuurIn = (actie, user, values, formulier) => h.verstuur(`modal_rk_keuken_${actie}`, user, values, { id: VENSTER_ID, private_metadata: formulier?.private_metadata ?? '' });
  const keuze = (blok, waarde) => ({ [blok]: { [blok]: { selected_option: { value: waarde } } } });
  const opties = (view, blok) => (view?.blocks.find((bl) => bl.block_id === blok)?.element.options || []).map((o) => o.value);
  const eigen = () => rkStaat().ronde.sabotages.filter((x) => x.door === 'verrader');

  h.schrijf('vetpot.json', { pot: 20, geopend: true });
  h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: {} });
  const pot = () => h.lees('vetpot.json').pot;
  zetKlok('2026-12-07', 12, 0);
  const keukenV = await open(verrader);
  h.ok(tekstVan(keukenV).includes('*De keuken* · Bederf: 6 van 6 · vandaag nog 2') && keukenKnoppen(keukenV).map((k) => k.action_id).join() === KEUKEN.map((x) => `rk_keuken_${x}`).join()
    && keukenKnoppen(keukenV).map((k) => k.text.text).join('|') === 'Ranzig vet (1)|Greep in de Vetpot (1)|Gerucht (1)|Handlanger werven (1)|Hint vervalsen (2)|Rot evenement (2)|Grote sabotage (2)',
  `de verrader ziet onder zijn snipper de keuken: Bederf: 6 van 6, en zeven knoppen met de prijs erop (${keukenKnoppen(keukenV).map((k) => k.text.text)})`);
  h.ok(LEDEN.filter((id) => id !== verrader).every((id) => !JSON.stringify(h.index.bouwAppHomeBlocks(id)).includes('rk_keuken_')) && !JSON.stringify(await open(a)).includes('rk_keuken_') && !kaart(verrader).includes('rk_keuken_'),
    'een gewoon lid heeft nergens een knop van de keuken, en de Home van de verrader ook niet');
  // Een gewoon lid dat toch op een knop of formulier van de keuken drukt: geen enkel spoor.
  const spoorVreemd = await sporenVan(a, async () => {
    for (const x of [...KEUKEN, 'intrekken']) await h.klik(`rk_keuken_${x}`, a, { value: '0' }, inVenster());
    for (const x of ['gerucht', 'handlanger', 'vervalsing', 'evenement', 'groot']) {
      if (await stuurIn(x, a, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: 'Het vet is van iedereen.' } }, ...keuze('rk_keuken_keuze', b) }, { private_metadata: '0:3' }) !== undefined) throw new Error(`${x}: een antwoord`);
    }
  });
  h.ok(spoorVreemd.length === 0 && rkStaat().ronde.sabotages.length === 0, `een gewoon lid dat op elke knop en elk formulier van de keuken drukt, laat geen enkel spoor na (${spoorVreemd})`);
  // Wie geen deal ziet en toch antwoordt, krijgt in zijn eigen venster de vaste weigering, en er wordt niets vastgelegd.
  let geenDeal;
  const spoorGeenDeal = await sporenVan(a, async () => { geenDeal = await klikIn('rk_deal_ja', a); });
  h.ok(spoorGeenDeal.length === 1 && /^venster update: /.test(spoorGeenDeal[0]) && tekstVan(geenDeal).includes('Er ligt geen deal meer voor u. Het vet is vergeten wat het bood.'),
    `zonder deal: "Ik doe mee" geeft de vaste weigering in zijn eigen venster, verder niets (${spoorGeenDeal.map((x) => x.slice(0, 40))})`);
  // Een venster bijwerken dat mislukt (bij Slack not_found: het venster ging net dicht) laat geen logregel na. Met een echte klik
  // komt alleen wie een rol heeft daar (de keuken, "Terug" in een formulier, "Ik doe mee" onder een deal), en een regel gaf de
  // minuut van die klik.
  h.schakel.slack = (ns, fn) => { if (ns === 'views' && fn === 'update') throw Object.assign(new Error(`stuk voor ${verrader}`), { data: { error: 'not_found' } }); };
  const spoorStuk = await sporenVan(verrader, async () => {
    for (const id of ['rk_keuken_greep', 'rk_snipper_terug', 'rk_deal_ja']) await h.klik(id, verrader, { value: 'oud' }, inVenster());
  });
  h.schakel.slack = null;
  h.ok(spoorStuk.length === 3 && spoorStuk.every((x) => /^venster update: /.test(x)) && rkStaat().ronde.sabotages.length === 0,
    `een venster bijwerken dat mislukt (keuken, Terug, Ik doe mee): geen logregel, alleen de poging zelf (${spoorStuk.map((x) => x.slice(0, 70))})`);

  zetKlok('2026-12-08', 12, 20);
  const vGreep = await open(verrader);
  const waardeGreep = knopWaarde(vGreep, 'rk_keuken_greep');
  let naGreep;
  const spoorGreep = await sporenVan(verrader, async () => { naGreep = await dubbelIn('rk_keuken_greep', verrader, waardeGreep); });
  const greep = rkStaat().ronde.sabotages;
  h.ok(greep.length === 1 && greep[0].soort === 'greep' && greep[0].door === 'verrader' && greep[0].meldTs === amsMoment('2026-12-08', 13, 0) && pot() === 20,
    `dinsdag 12:20: de greep, een dubbelklik telt één keer; melding om 13:00, de pot nog heel (${greep.length})`);
  h.ok(spoorGreep.filter((x) => /^venster update: /.test(x)).length === 2 && spoorGreep.filter((x) => !/^venster update: /.test(x)).join() === 'bestand rottekroket.json: '
    && naGreep.some((v) => /Het is gedaan/.test(tekstVan(v)) && tekstVan(v).includes('Bederf: 5 van 6 · vandaag nog 1')) && naGreep.some((v) => /veranderd/.test(tekstVan(v))),
  `de keuken antwoordt alleen in het venster: geen post, fluistering, Home of logregel (${spoorGreep.map((x) => x.slice(0, 40))})`);
  const meldingen = () => h.posts.filter((p) => /ROTTE KROKET WAS HIER/.test(p.text || ''));
  h.ok((await tik('2026-12-08', 12, 55)).length === 0 && pot() === 20 && meldingen().length === 0, 'dinsdag 12:55: geen melding, de pot onveranderd');
  h.ok((await tik('2026-12-08', 13, 0)).includes('melding') && pot() === 15, `dinsdag 13:00: melding en de pot precies 5 lager (${pot()})`);
  h.ok(meldingen().length === 1 && /verdampten uit de Vetpot/.test(meldingen()[0].text) && !genoemd(meldingen()[0].text).length, 'één melding, zonder naam');
  h.ok((await tik('2026-12-08', 13, 5)).length === 0 && pot() === 15 && meldingen().length === 1, 'de volgende tik meldt niets opnieuw');

  // ── Dinsdag: stemmen met inzet ──
  zetKlok('2026-12-08', 14, 0);
  const openPosts = () => h.posts.filter((p) => /wijst openlijk/.test(p.text || '')).map((p) => p.text);
  // De eerste Home van een dag wijst de Verborgen Hand aan, wie hem ook opent: hier vast door een ander.
  await h.gebeurtenis('app_home_opened', { user: e, tab: 'home' });
  antwoorden.push([e, /^home: /]);
  // Eén stem in stilte en één openlijk: wat hij achterlaat, is voor de verrader gelijk aan dat van een gewoon lid.
  const { spoor: spoorStil } = await zelfdeHandeling('in stilte stemmen', (id) => stem(id, e));
  const soorten = (spoor) => spoor.map((x) => x.split(':')[0]).sort().join();
  h.ok(soorten(spoorStil) === 'bestand rottekroket.json,bestand scores.json,fluistering aan LID,home van LID,update' && openPosts().length === 0,
    `een stem in stilte: de bevestiging, het bord, zijn saldo en zijn eigen Home, geen post en geen logregel (${soorten(spoorStil)})`);
  h.ok(spoorStil.includes(`fluistering aan LID: ${BEVESTIGD}`), 'de bevestiging noemt de keuze niet: die blijft zeven dagen in appberichten.json staan');
  const { spoor: spoorOpen } = await zelfdeHandeling('openlijk stemmen', (id) => stem(id, d, true));
  h.ok(spoorOpen.filter((x) => /^post: /.test(x)).length === 1 && JSON.stringify(openPosts()) === JSON.stringify([a, verrader].map((id) => `*${BIJNAMEN[id]}* wijst openlijk *${BIJNAMEN[d]}* aan.`)) && !spoorOpen.some((x) => /^log: /.test(x)),
    `een openlijke stem: één post met wie op wie (${openPosts()[0]})`);
  h.ok(potVan() === 0 && LEDEN.every((id) => saldo(id) === 10), 'na de proeven staat alles weer op nul');

  const volgordeStem = await schrijfvolgorde(() => stemNu(verrader, d));
  h.ok(eerstDeRonde(volgordeStem, 'scores.json'), `een stem: eerst de ronde bewaren, dan het punt afschrijven, zonder await ertussen (${volgordeStem.map(([f]) => f)})`);
  h.ok(await stemNu(a, verrader) === undefined && saldo(a) === 9 && saldo(verrader) === 9 && potVan() === 2, 'twee stemmen: elk 1 punt, en 2 in de pot');
  h.ok(JSON.stringify(rkStaat().ronde.stemmen[a], ['op', 'waarde', 'inzet']) === JSON.stringify({ op: verrader, waarde: 3, inzet: 1 }), 'een stem van dinsdag is 3 waard');
  h.ok(bord() === bordTekst({ nodig: 3, anderen: 5, gestemd: 2, pot: '2 punten' }), `het bord telt mee: ${regelVan(bord(), /hebben gestemd/)}`);
  h.ok(/niet op uzelf/.test(reden(await stem(a, a))) && saldo(a) === 9, 'op uzelf stemmen wordt geweigerd en kost niets');

  const tussenstanden = () => h.posts.filter((p) => /DE TUSSENSTAND/.test(p.text || ''));
  h.ok(JSON.stringify(await tik('2026-12-08', 17, 0)) === '["tussenstand"]' && tussenstanden().length === 1 && rkStaat().ronde.tussenstanden.join() === '2', 'dinsdag 17:00: de tussenstand');
  h.ok(tussenstanden()[0]?.text === tussenstandTekst('Er zijn pas 2 stemmen. Bij drie noemt de frituur namen.', NODIG3) && knoppenVan(tussenstanden()[0].blocks) === 'rk_snipper_open,rk_stem_open',
    `met twee stemmen alleen het aantal, geen naam, en beide knoppen\n${tussenstanden()[0]?.text}`);
  const voorStil = JSON.stringify(rkStaat());
  const postsStil = h.posts.length;
  h.ok(JSON.stringify(await tik('2026-12-08', 17, 5)) === '[]' && JSON.stringify(rkStaat()) === voorStil && h.posts.length === postsStil, 'een tweede tik: geen tweede tussenstand');

  zetKlok('2026-12-08', 17, 30);
  await Promise.all([stem(b, a), stem(b, a)]);
  await rust();
  antwoorden.push([b, /^fluistering: 🥀 _Uw stem is genoteerd\./], [b, /^fluistering: 🥀 _Uw stem is genoteerd\./], [b, /^home: /]);
  h.ok(saldo(b) === 9 && potVan() === 3 && Object.keys(rkStaat().ronde.stemmen).length === 3, 'de derde stem, met een dubbelklik: één inzet, 3 in de pot');
  // Wie niets heeft, stemt gratis.
  zetSaldo(d, 0);
  await rust();
  const gratisVenster = await stemVenster(d);
  h.ok(/U heeft niets om in te zetten\. Uw stem is gratis, en telt even zwaar\./.test(tekstVan(gratisVenster)) && !/kost 1 punt/.test(tekstVan(gratisVenster)), 'zonder punten zegt het venster dat de stem gratis is');
  // Het venster beloofde een gratis stem; intussen heeft hij punten. Dan wordt er niet afgeschreven, maar geweigerd.
  h.ok(gratisVenster?.private_metadata === '0:3', `het venster bewaart de getoonde prijs en waarde (${gratisVenster?.private_metadata})`);
  zetSaldo(d, 5);
  await rust();
  const duurder = await stem(d, b, false, { private_metadata: gratisVenster?.private_metadata });
  h.ok(/kost nu 1 punt/.test(reden(duurder)) && saldo(d) === 5 && !rkStaat().ronde.stemmen[d] && potVan() === 3,
    `kost de stem nu meer dan het venster toonde, dan weigert hij en schrijft niets af (${reden(duurder)})`);
  zetSaldo(d, 0);
  await rust();
  h.ok(await stemNu(d, b, false, { private_metadata: gratisVenster?.private_metadata }) === undefined && saldo(d) === 0 && potVan() === 3 && rkStaat().ronde.stemmen[d].inzet === 0,
    'een lid met 0 punten stemt gratis: de pot blijft 3');
  // In stilte gestemd en daarna dezelfde naam met het vinkje: de post komt alsnog, gratis en maar één keer.
  const openVoor = openPosts().length;
  zetSaldo(d, 5);
  await rust();
  await Promise.all([stem(d, b, true), stem(d, b, true)]);
  await stem(d, b, true);
  await rust();
  antwoorden.push(...Array(3).fill([d, /^fluistering: 🥀 _Uw stem is genoteerd\./]));
  h.ok(JSON.stringify(openPosts().slice(openVoor)) === JSON.stringify([`*${BIJNAMEN[d]}* wijst openlijk *${BIJNAMEN[b]}* aan.`]) && saldo(d) === 5 && potVan() === 3,
    `dezelfde stem alsnog openlijk: één post, ook na drie keer insturen, en het kost niets (${openPosts().length - openVoor})`);
  zetSaldo(d, 0);
  await rust();
  // Het venster belooft ook de waarde van vandaag. Dinsdag 23:59 geopend en woensdag ingestuurd: dan geen stem van 2 punten,
  // maar een weigering, zoals bij een prijs die intussen hoger is.
  zetKlok('2026-12-08', 23, 59);
  const laatVenster = await stemVenster(c);
  const [voorLaat, potLaat] = [saldo(c), potVan()];
  zetKlok('2026-12-09', 0, 1);
  const teLaatGestemd = await stem(c, verrader, false, { private_metadata: laatVenster?.private_metadata });
  h.ok(laatVenster?.private_metadata === '1:3' && /is nu 2 punten waard/.test(reden(teLaatGestemd)) && !rkStaat().ronde.stemmen[c] && saldo(c) === voorLaat && potVan() === potLaat,
    `een venster van dinsdag 23:59, woensdag ingestuurd: geweigerd, want de stem is minder waard dan het venster beloofde (${laatVenster?.private_metadata}: ${reden(teLaatGestemd)})`);

  // ── Woensdag: de eerste hint en de snippers ──
  zetKlok('2026-12-09', 9, 30);
  const gerucht = 'Iemand at stiekem de laatste kroket op.';
  const vGerucht = await open(verrader);
  const formGerucht = await klikIn('rk_keuken_gerucht', verrader, knopWaarde(vGerucht, 'rk_keuken_gerucht'));
  h.ok(formGerucht?.callback_id === 'modal_rk_keuken_gerucht' && knoppenIn(formGerucht).some((k) => k.action_id === 'rk_snipper_terug') && !!formGerucht.blocks.find((bl) => bl.block_id === 'rk_gerucht_tekst'),
    'het gerucht: het formulier vervangt het venster, met een knop Terug');
  const terugNaar = await klikIn('rk_snipper_terug', verrader);
  h.ok(terugNaar?.callback_id === 'modal_rk_snipper' && tekstVan(terugNaar).includes('*De keuken*') && rkStaat().ronde.sabotages.length === 1, '"Terug" zet het venster terug, zonder iets te doen');
  const kortGerucht = await stuurIn('gerucht', verrader, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: 'ja' } } }, formGerucht);
  h.ok(kortGerucht?.response_action === 'errors' && !!kortGerucht.errors.rk_gerucht_tekst && rkStaat().ronde.sabotages.length === 1, 'een te kort gerucht wordt geweigerd op rk_gerucht_tekst');
  const geruchtIn = await Promise.all([1, 2].map(() => stuurIn('gerucht', verrader, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: gerucht } } }, formGerucht)));
  h.ok(geruchtIn.every((x) => x?.response_action === 'update' && x.view.callback_id === 'modal_rk_snipper') && geruchtIn.some((x) => /Het is gedaan/.test(tekstVan(x.view)))
    && eigen().length === 2 && eigen()[1].tekst === gerucht && eigen()[1].meldTs === amsMoment('2026-12-09', 10, 0),
  `woensdag 09:30: het gerucht staat vast; het antwoord vervangt het formulier door het venster, en twee keer insturen telt één keer (${eigen().length})`);
  zetKlok('2026-12-09', 11, 4);
  h.ok(/ligt nog in het vet/.test(await venster(a)), 'woensdag 11:04: de snipper ligt nog in het vet');
  const hintPosts = () => h.posts.filter((p) => /DE FRITUUR SPREEKT IEMAND VRIJ/.test(p.text || ''));
  const voorHint = h.views.length;
  const woensdag = await tik('2026-12-09', 11, 5);
  h.ok(woensdag.includes('aanwijzing') && woensdag.includes('melding'), `woensdag 11:05: de hint en de melding van het gerucht (${woensdag})`);
  h.ok(h.posts.some((p) => (p.text || '').includes(gerucht)), 'het gerucht staat letterlijk in het kanaal');
  // De regels van een hint: het alibi, wie er nog verdacht is en de waarschuwing.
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

  // ── Woensdag 11:20: de grote sabotage. Het effect gaat pas in op het hele uur; een botsend effect schuift hem op. ──
  const { regieStaat, bewaarRegie } = h.index;
  zetKlok('2026-12-09', 11, 20);
  bewaarRegie({ ...regieStaat(), effecten: [...regieStaat().effecten, { id: 'rooktest-goud', soort: 'goudenUur', tot: amsMoment('2026-12-09', 12, 30), data: {} }] });
  const vGroot = await open(verrader);
  const formGroot = await klikIn('rk_keuken_groot', verrader, knopWaarde(vGroot, 'rk_keuken_groot'));
  h.ok(formGroot?.callback_id === 'modal_rk_keuken_groot' && opties(formGroot, 'rk_keuken_keuze').join() === 'casino,winkel,duel', `de grote sabotage: drie keuzes (${opties(formGroot, 'rk_keuken_keuze')})`);
  const [grootIn, grootNog] = await Promise.all([1, 2].map(() => stuurIn('groot', verrader, keuze('rk_keuken_keuze', 'casino'), formGroot)));
  const dichtNu = () => regieStaat().effecten.filter((x) => x.soort === 'dicht' && x.tot > Date.now());
  h.ok(grootIn?.response_action === 'update' && eigen().length === 3 && eigen()[2].keuze === 'casino' && eigen()[2].meldTs === amsMoment('2026-12-09', 12, 0) && !dichtNu().length,
    'woensdag 11:20: het casino dicht gekozen, melding om 12:00, nog geen effect');
  h.ok(grootNog?.response_action === 'update' && /veranderd/.test(tekstVan(grootNog.view)), 'twee keer insturen is één grote sabotage; het tweede antwoord toont de stand van nu');
  h.ok(keukenKnoppen(grootIn.view).length === 0 && tekstVan(grootIn.view).includes('Twee acties per dag is genoeg') && tekstVan(grootIn.view).includes('Bederf: 2 van 6 · vandaag nog 0'),
    'na twee acties op een dag: geen knoppen meer, alleen de reden');
  const derde = await klikIn('rk_keuken_gerucht', verrader, String(eigen().length));
  h.ok(eigen().length === 3 && tekstVan(derde).includes('Twee acties per dag is genoeg'), 'een derde actie op dezelfde dag wordt geweigerd, in zijn venster');
  const pGroot = h.posts.length;
  h.ok(JSON.stringify(await tik('2026-12-09', 12, 0)) === '["melding"]' && eigen()[2].meldTs === amsMoment('2026-12-09', 13, 0) && !eigen()[2].gemeld && h.posts.length === pGroot && !dichtNu().length,
    'woensdag 12:00: er loopt een gouden uur, dus de grote sabotage schuift een uur op, zonder post');
  const auditVoorDicht = h.lees('auditlog.json').items.length;
  h.ok(JSON.stringify(await tik('2026-12-09', 13, 0)) === '["melding"]' && eigen()[2].gemeld && dichtNu().length === 1 && Math.abs(dichtNu()[0].tot - amsMoment('2026-12-09', 15, 0)) < 60_000
    && h.posts.slice(pGroot).length === 1 && h.posts.at(-1).text.includes('> De frituur van het casino is bedorven. De tafels zijn twee uur dicht.') && !genoemd(h.posts.at(-1).text).length,
  `woensdag 13:00: het casino twee uur dicht in regie.json, met de melding zonder naam\n${h.posts.at(-1)?.text}`);
  h.ok((await tik('2026-12-09', 13, 5)).length === 0 && dichtNu().length === 1 && h.posts.length === pGroot + 1, 'de volgende tik doet niets opnieuw');
  // De regisseur sluit het casino daarna 24 uur niet nog eens, ook als het effect al voorbij is; een audit-regel komt er niet.
  const regie = require('../../lib/regie.js');
  const vraagDicht = (staatRegie, nu) => regie.kiesIngreep({ leden: [], casino: { open: true, spellenVandaag: 20 } }, staatRegie, { nu, rng: () => 0, forceer: true, beschikbaar: ['casino_dicht'] });
  const afkoeling = regieStaat().log.filter((r) => r.id === 'casino_dicht');
  h.ok(afkoeling.length === 1 && afkoeling[0].doel === null && afkoeling[0].punten === 0 && afkoeling[0].laag !== 'ingreep'
    && vraagDicht(regieStaat(), amsMoment('2026-12-09', 15, 30)) === null && vraagDicht(regieStaat(), amsMoment('2026-12-10', 13, 30))?.ingreep.id === 'casino_dicht'
    && vraagDicht({ ...regieStaat(), log: [] }, amsMoment('2026-12-09', 15, 30))?.ingreep.id === 'casino_dicht' && h.lees('auditlog.json').items.length === auditVoorDicht,
  `het casino dicht uit de keuken telt voor de afkoeltijd van de regisseur (24 uur), niet als ingreep, zonder audit-regel (${JSON.stringify(afkoeling)})`);

  // ── Woensdag: wisselen, en de tussenstand met namen ──
  zetKlok('2026-12-09', 14, 0);
  const voorZelfde = JSON.stringify(rkStaat());
  h.ok(await stemNu(a, verrader) === undefined && JSON.stringify(rkStaat()) === voorZelfde && saldo(a) === 9, 'dezelfde stem nog eens: kost niets en verandert niets, ook de waarde van dinsdag niet');
  h.ok(/is vandaag 2 waard/.test(tekstVan(await stemVenster(b))) && stemBlok(h.views.at(-1).args.view, 'rk_stem').initial_option?.value === a, 'woensdag is een stem 2 waard, en het venster kent de huidige keuze');
  h.ok(await stemNu(b, verrader) === undefined && saldo(b) === 8 && potVan() === 4 && rkStaat().ronde.inzetten[b] === 2 && rkStaat().ronde.stemmen[b].waarde === 2, 'wisselen op woensdag kost opnieuw 1 punt en is 2 waard');
  zetSaldo(d, 1);
  await rust();
  h.ok(await stemNu(d, a) === undefined && saldo(d) === 0 && potVan() === 5 && rkStaat().ronde.inzetten[d] === 1, 'wie eerst gratis stemde, betaalt bij het wisselen wel: 5 in de pot');
  h.ok(JSON.stringify(await tik('2026-12-09', 17, 0)) === '["tussenstand"]' && rkStaat().ronde.tussenstanden.join() === '2,3', 'woensdag 17:00: de tweede tussenstand');
  // Evenveel stemmen: op naam, niet op wie er eerst stemde.
  const gelijk = [a, d].map((id) => BIJNAMEN[id]).sort((x, y) => x.localeCompare(y, 'nl'));
  h.ok(tussenstanden()[1]?.text === tussenstandTekst('4 van 6 hebben gestemd. In de pot: 5 punten.', `*Stemmen:* ${bijnaam} 2, ${gelijk[0]} 1, ${gelijk[1]} 1.`, NODIG3),
    `vanaf drie stemmen het aantal per naam, nooit wie stemde\n${tussenstanden()[1]?.text}`);
  await bezorgproef('stemmen op dinsdag en woensdag, met twee tussenstanden');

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

  // Een geblokkeerde verrader wordt geweigerd, in zijn eigen venster.
  h.schrijf('verbanning.json', { [verrader]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const e0 = h.ephemeral.length;
  const geblokkeerd = await klikIn('rk_keuken_ranzig', verrader, String(eigen().length));
  h.ok(h.ephemeral.length === e0 && eigen().length === 3 && /in het oog/.test(tekstVan(geblokkeerd)) && keukenKnoppen(geblokkeerd).length === 0, 'een geblokkeerde verrader saboteert niet, en hoort het alleen in zijn venster');
  h.schrijf('verbanning.json', {});

  // Donderdag 09:30: ranzig vet, gemeld om 10:00. Daarna doet de eerstvolgende aanval 0 schade, met wapen in de hand en HP onaangeroerd; de daaropvolgende doet weer schade.
  // Ranzig vet kan alleen als er een weekvijand rondwaart: zet hem zelf neer, niet afhankelijk van wat de opstart deed.
  h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: { [a]: { inHand: 'vetbom' }, [b]: { inHand: 'vetbom' } } });
  zetKlok('2026-12-10', 9, 30);
  const vRanzig = await open(verrader);
  const naRanzig = await dubbelIn('rk_keuken_ranzig', verrader, knopWaarde(vRanzig, 'rk_keuken_ranzig'));
  h.ok(eigen().length === 4 && eigen()[3].soort === 'ranzig' && naRanzig.length === 2 && /Het is gedaan/.test(tekstVan(naRanzig[0])) && tekstVan(naRanzig[0]).includes('Bederf: 1 van 6')
    && /veranderd/.test(tekstVan(naRanzig[1])), 'donderdag 09:30: ranzig vet vastgelegd; een dubbelklik telt één keer');
  const donderdag = await tik('2026-12-10', 10, 0);
  h.ok(JSON.stringify(donderdag) === '["melding"]' && rkStaat().ronde.ranzigVet === true, 'donderdag 10:00: de melding, het vet ligt klaar');
  await rust();
  for (const id of LEDEN) zetSaldo(id, 10);
  await rust();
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

  // ── Donderdag: de laatste stem en de laatste tussenstand ──
  const voorC = saldo(c);
  h.ok(/is vandaag 1 waard/.test(tekstVan(await stemVenster(c))) && await stemNu(c, verrader) === undefined && rkStaat().ronde.stemmen[c].waarde === 1 && potVan() === 6 && saldo(c) === voorC - 1, 'een stem van donderdag is 1 waard: 6 in de pot');
  h.ok(bord() === bordTekst({ nodig: 3, anderen: 5, gestemd: 5, pot: '6 punten' }) && !genoemd(bord()).length, 'het bord toont alleen aantallen en noemt niemand');
  // Net voor de tussenstand vertrekt d: hij stemde op a, en de verrader stemde op hem. Zijn stem telt nog, zijn naam is weg.
  const metD = h.lees('members.json');
  h.schrijf('members.json', Object.fromEntries(Object.entries(metD).filter(([id]) => id !== d)));
  const vergeten = [BIJNAMEN[a], 'een vergeten lid'].sort((x, y) => x.localeCompare(y, 'nl'));
  h.ok(await stemNu(a, verrader) === undefined && bord() === bordTekst({ nodig: 3, anderen: 5, gestemd: 5, pot: '6 punten' }),
    `het bijgewerkte bord telt hem nog mee: 3 van de 5 anderen, 5 van 6 gestemd\n${bord()}`);
  h.ok(JSON.stringify(await tik('2026-12-10', 12, 0)) === '["tussenstand"]' && regelVan(tussenstanden()[2]?.text || '', /Stemmen:/) === `> *Stemmen:* ${bijnaam} 3, ${vergeten[0]} 1, ${vergeten[1]} 1.`
    && tussenstanden()[2].text.includes(NODIG3) && !genoemd(tussenstanden()[2].text).includes(d),
  `donderdag 12:00: de derde tussenstand; een vertrokken lid dat stemde en stemmen kreeg, heet "een vergeten lid", en er zijn nog steeds 3 nodig\n${tussenstanden()[2]?.text}`);
  h.schrijf('members.json', metD);
  h.ok((await tik('2026-12-10', 14, 55)).length === 0 && rkStaat().ronde.aanwijzingen.length === 2 && rkStaat().ronde.sabotages.length === 4 && rkStaat().ronde.tussenstanden.join() === '2,3,4',
    'donderdag 14:55, na twee hints, drie tussenstanden en vier sabotages: nog geen onthulling');

  await bezorgproef('donderdag, met aanvallen, een gele kaart en stemmen', { spelers: [a, b, c] });

  // ── De geheimhoudingsproef: geen spoor sinds de trekking noemt de verrader ──
  // De verrader staat terecht onder "Nog verdacht", in de stemlijst, bij de stemmen in de tussenstand, in zijn eigen
  // openlijke stem en bij de handdrukknoppen in de Home (elk ander lid). Die gaan er hier uit; verder noemt geen spoor hem.
  // Zijn eigen Home noemt hem als lid en zijn eigen venster kent zijn rol: die tellen hier niet mee. Dat hij er niet
  // meer of andere krijgt dan een ander, bewijzen de bezorgproef en de vergelijking van sporen hierboven.
  const stemmen = rkStaat().ronde.stemmen;
  const zonderLedenlijst = (_, v) => (v?.block_id === 'rk_stem' || /^handdruk_/.test(v?.action_id || '') ? undefined
    : typeof v === 'string' ? v.replace(/(Nog verdacht:|> \*Stemmen:\*) [^\n]*|\*[^*\n]+\* wijst openlijk \*[^*\n]+\* aan\./g, '') : v);
  const zichtbaar = [
    ...h.posts.slice(vanaf.posts).map((p) => ['post', JSON.stringify(p, zonderLedenlijst)]),
    ...h.updates.slice(vanaf.updates).map((u) => ['update', JSON.stringify(u, zonderLedenlijst)]),
    ...h.ephemeral.slice(vanaf.ephemeral).map((x) => ['ephemeral', x.text]),
    ...h.views.slice(vanaf.views).filter((v) => !(v.fn === 'publish' && v.args.user_id === verrader) && !/U bent deze week de Rotte Kroket|modal_rk_keuken_/.test(JSON.stringify(v.args)))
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

  // ── De onthulling ──
  // Vanaf donderdag 15:00 is de stemming dicht, ook als de onthulling nog niet gedaan is.
  zetKlok('2026-12-10', 15, 0);
  const dicht = async (id) => {
    const n = h.ephemeral.length;
    const view = await stemVenster(id);
    return !view && h.ephemeral.slice(n).some((x) => x.user === id && /De stemming is gesloten\./.test(x.text)) && reden(await stem(id, verrader)) === 'De stemming is gesloten.';
  };
  const voorDicht = JSON.stringify(rkStaat());
  h.ok(await dicht(e) && JSON.stringify(rkStaat()) === voorDicht && !rkStaat().ronde.onthuld, 'donderdag 15:00, nog vóór de onthulling: het venster gaat niet open en een stem wordt geweigerd');
  // Vier leden stemden mee: a (dinsdag), b (woensdag, na een wissel) en c (donderdag) goed, d fout. De verrader stemde op d.
  const zetStand = (scores, vetpot) => {
    h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, scores[id] ?? 10])));
    h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
    h.schrijf('vetpot.json', { pot: vetpot, geopend: true });
  };
  const alle = (bestand) => LEDEN.map((id) => h.lees(bestand)[id] || 0).join();
  const verwacht = (basis, over) => LEDEN.map((id) => over[id] ?? basis).join();
  zetStand({ [verrader]: 3 }, 40);
  // De onthullingspost mislukt: punten en roem zijn geboekt, de tekst ligt in de ronde, en de volgende tik post hem.
  const onthulling = /ROTTE KROKET IS (ONTMASKERD|ONTSNAPT)/;
  const onthullingen = () => h.posts.filter((p) => onthulling.test(p.text || ''));
  faalEenKeer(onthulling);
  let stappen;
  const volgordeOnthulling = await schrijfvolgorde(async () => { stappen = await tik('2026-12-10', 15, 0); });
  h.ok(stappen.includes('onthulling') && onthullingen().length === 0 && rkStaat().ronde.onthuld === true && rkStaat().ronde.onthullingGepost === false,
    'donderdag 15:00: onthulling geboekt, maar de post mislukt');
  h.ok(eerstDeRonde(volgordeOnthulling, 'scores.json', 'vetpot.json'), `de ronde staat als onthuld op schijf vóór het eerste punt en de Vetpot, zonder await ertussen (${volgordeOnthulling.slice(0, 8).map(([f, n]) => `${f}@${n}`)})`);
  h.ok(alle('scores.json') === verwacht(10, { [a]: 14, [b]: 13, [c]: 12, [verrader]: 0 }), `goede stemmers hun inzet en 3, 2 of 1 punt, de verrader -5 (geklemd op 0), de rest niets (${alle('scores.json')})`);
  h.ok(alle('roem.json') === verwacht(50, { [a]: 53, [b]: 52, [c]: 51 }), `roem alleen voor de winst, niet voor de teruggekregen inzet (${alle('roem.json')})`);
  h.ok(pot() === 43, `de andere drie inzetten gaan naar de Vetpot (${pot()})`);
  const geboekt = [alle('scores.json'), alle('roem.json'), pot()].join('|');
  h.ok(JSON.stringify(await tik('2026-12-10', 15, 5)) === '["onthullingPost"]' && onthullingen().length === 1 && rkStaat().ronde.onthullingGepost === true,
    'donderdag 15:05: de volgende tik post de onthulling, één keer');
  h.ok([alle('scores.json'), alle('roem.json'), pot()].join('|') === geboekt, 'het opnieuw posten boekt geen punten, geen roem en niets in de Vetpot');
  h.ok((await tik('2026-12-10', 15, 10)).length === 0 && onthullingen().length === 1, 'geen tweede onthulling');
  h.schakel.faalPost = false;
  const lijst = (ids) => `${ids.slice(0, -1).map((id) => BIJNAMEN[id]).join(', ')} en ${BIJNAMEN[ids.at(-1)]}`;
  const snipperTekst = (id) => { const s = ronde.snippers[id]; return `${BIJNAMEN[id]}: ${s.soort === 'niet' ? `niet ${BIJNAMEN[s.over]}` : s.soort}`; };
  const tekst1 = onthullingen()[0]?.text || '';
  const regels1 = [
    `> *Stemmen:* ${bijnaam} 3, ${gelijk[0]} 1, ${gelijk[1]} 1 (3 nodig)`,
    `> *De kring:* ${lijst(ronde.kring)} bleven altijd verdacht.`,
    `> *De snippers:* ${ronde.verdachten.map(snipperTekst).join(' · ')}`,
    `> *Punten:* ${BIJNAMEN[a]} +4, ${BIJNAMEN[b]} +3, ${BIJNAMEN[c]} +2, ${bijnaam} -3. _Wie goed stemde, kreeg ook zijn inzet terug._`,
    '> *Naar de Vetpot:* 3 punten',
  ];
  h.ok(/ONTMASKERD/.test(tekst1) && regels1.every((r) => tekst1.split('\n').includes(r)), `de onthulling toont de stemmen met wat er nodig was, de kring, de snippers, de punten en de Vetpot\n${tekst1}`);

  const plek = [/ROTTE KROKET IS OPGESTAAN/, /HET STEMBORD/, /SPREEKT IEMAND VRIJ/, /ROTTE KROKET IS ONTMASKERD/]
    .map((re) => h.posts.findIndex((p) => re.test(p.text || '')));
  h.ok(plek.every((i, k) => i >= 0 && (k === 0 || i > plek[k - 1])), `posts in volgorde: aankondiging, bord, hint, onthulling (${plek})`);
  h.ok(tekst1.includes(`De verrader was *${bijnaam}*`) && tekst1.includes(DOEL[ronde.doel]), 'de onthulling noemt de bijnaam en het doel van de verrader');
  h.ok(/GESLOTEN/.test(bord()) && /> De stemming is voorbij\. 5 van 6 brachten een stem uit\./.test(bord()), 'het stembord is gesloten');
  const staat = rkStaat();
  h.ok(staat.ronde.onthuld && staat.geschiedenis.length === 1 && staat.geschiedenis[0].ontmaskerd === true, 'de ronde staat onthuld in de geschiedenis');
  h.ok(/geen ronde/.test(await venster(verrader)) && kaart(verrader) === '[]', 'na de onthulling is het venster van de verrader weer dat van iedereen');

  // Dashboard na de onthulling.
  h.ok(rotteKroketDashboard().fase === 'onthuld' && rotteKroketDashboard().rondes.length === 1 && rotteKroketDashboard().rondes[0].verraderNaam === bijnaam && rotteKroketDashboard().rondes[0].handlangerNaam === null,
    'dashboard: fase onthuld, de onthulde ronde staat in de lijst, zonder handlanger');
  h.ok(Object.keys(rotteKroketDashboard().rondes[0]).sort().join() === 'doel,doelGehaald,handlangerNaam,maandag,ontmaskerd,uitgesloten,verraderNaam',
    `dashboard: een onthulde ronde toont geen stemmen en geen sabotages (${Object.keys(rotteKroketDashboard().rondes[0])})`);

  // Dezelfde ronde nog eens, met een andere afloop: alleen wat in `over` staat, is anders.
  const opnieuw = async (over, scores, vetpot, minuut) => {
    rkBewaar({ ...staat, ronde: { ...staat.ronde, onthuld: false, onthullingGepost: false, onthullingTekst: null, ...over }, geschiedenis: [] });
    zetStand(scores, vetpot);
    const n = onthullingen().length;
    await tik('2026-12-10', 15, minuut);
    return onthullingen().slice(n).map((p) => p.text).join('\n---\n');
  };
  const metHandlanger = await opnieuw({ handlanger: e }, {}, 49, 20);
  h.ok(alle('scores.json') === verwacht(10, { [a]: 14, [b]: 13, [c]: 12, [verrader]: 5, [e]: 7 }) && pot() === 50
    && metHandlanger.split('\n').includes('> *Naar de Vetpot:* 1 punt. _De Vetpot zit vol: 2 punten liepen over de rand._'),
  `met een bijna volle Vetpot: hij loopt niet over, en de onthulling noemt wat erin ging en wat verloren ging (${pot()})\n${metHandlanger}`);
  h.ok(rotteKroketDashboard().rondes[0].handlangerNaam === BIJNAMEN[e], 'dashboard: na de onthulling staat ook de handlanger erbij');
  const vol = await opnieuw({}, {}, 50, 22);
  h.ok(pot() === 50 && vol.split('\n').includes('> *Naar de Vetpot:* niets. _De Vetpot zit vol: 3 punten liepen over de rand._'), `met een volle Vetpot: niets erin, en dat staat erbij\n${vol}`);
  const uitgevallen = await opnieuw({ uitgesloten: true }, {}, 40, 25);
  h.ok(alle('scores.json') === verwacht(10, { [a]: 14, [b]: 13, [c]: 12, [verrader]: 11 }) && pot() === 42 && /ONTMASKERD/.test(uitgevallen) && uitgevallen.includes(`${bijnaam} +1. _Wie goed stemde`) && !/krijgt niets/.test(uitgevallen) && /krijgt alleen zijn eigen inzet terug/.test(uitgevallen),
    `uitgevallen maar wel aangewezen: de stemmers worden uitbetaald, de verrader krijgt alleen zijn eigen inzet terug (${alle('scores.json')}, Vetpot ${pot()})`);

  // Een lid dat stemde en op wie gestemd is, vertrok vóór de onthulling: zijn naam is "een vergeten lid", en er waren er nog steeds 3 nodig.
  h.schrijf('members.json', Object.fromEntries(Object.entries(metD).filter(([id]) => id !== d)));
  const zonderD = await opnieuw({}, {}, 40, 30);
  h.schrijf('members.json', metD);
  h.ok(regelVan(zonderD, /Stemmen:/) === `> *Stemmen:* ${bijnaam} 3, ${vergeten[0]} 1, ${vergeten[1]} 1 (3 nodig)` && !genoemd(zonderD).includes(d),
    `de onthulling noemt een vertrokken lid "een vergeten lid", en er waren 3 nodig\n${zonderD}`);
  // Wat nooit gemeld of gepost werd, deed niets: een gerucht met zijn melding om 14:00 terwijl de bot plat lag (na 15:00 meldt de
  // klok niets meer), een deal waarvan de post afbrak en een vervalste hint voor een dag zonder hint. De onthulling noemt ze niet
  // bij de sabotages, zoals een evenement dat nooit gepost is.
  const nooitGebeurd = await opnieuw({
    sabotages: [...staat.ronde.sabotages,
      { soort: 'gerucht', door: 'verrader', kosten: 1, ts: amsMoment('2026-12-10', 13, 30), meldTs: amsMoment('2026-12-10', 14, 0), gemeld: false, tekst: 'Dit hoorde niemand.' },
      { soort: 'handlanger', door: 'verrader', kosten: 1, ts: amsMoment('2026-12-10', 10, 30), meldTs: amsMoment('2026-12-10', 11, 0), gemeld: true, gepost: false },
      { soort: 'vervalsing', door: 'verrader', kosten: 2, ts: amsMoment('2026-12-09', 15, 0), meldTs: amsMoment('2026-12-09', 16, 0), gemeld: true }],
    deals: [{ aan: e, ts: amsMoment('2026-12-10', 10, 30), status: 'open' }], vervalsing: { dag: 4, vrij: e }, aanwijzingen: staat.ronde.aanwijzingen.slice(0, 1),
  }, {}, 40, 32);
  const welGebeurd = regelVan(zonderD, /Sabotages:/);
  h.ok(welGebeurd.split(', ').length === 4 && regelVan(nooitGebeurd, /Sabotages:/) === welGebeurd && !nooitGebeurd.includes('*Vervalste hint:*'),
    `wat nooit gemeld of gepost werd (een gerucht na de laatste tik, een afgebroken deal, een vervalste hint zonder hint), staat niet bij de sabotages\n${regelVan(nooitGebeurd, /Sabotages:/)}`);

  // Afblazen: een onthulde ronde niet; een lopende wel, met ieders inzet terug en zonder de verrader te tonen.
  h.ok(await voerDashboardActie('rotteKroketAfblazen') === 'Er loopt geen ronde.', 'afblazen zonder lopende ronde doet niets');
  rkBewaar({ ...staat, ronde: { ...staat.ronde, onthuld: false }, geschiedenis: [] });
  zetStand({}, 40);
  h.ok(rotteKroketDashboard().fase === 'loopt' && rotteKroketDashboard().stemmen === 5, 'dashboard: de ronde loopt met vijf stemmen, zonder wie op wie');
  const postsVoor = h.posts.length;
  let uitAfblazen;
  const volgordeAf = await schrijfvolgorde(async () => { uitAfblazen = await Promise.all([voerDashboardActie('rotteKroketAfblazen'), voerDashboardActie('rotteKroketAfblazen')]); });
  const na = rkStaat();
  h.ok(uitAfblazen.join() === 'Ronde afgeblazen.,Er loopt geen ronde.' && na.ronde.afgeblazen === true && rotteKroketDashboard().fase === 'afgeblazen' && rotteKroketDashboard().stemmen === 0, 'afblazen (een dubbelklik) zet de ronde op afgeblazen');
  h.ok(alle('scores.json') === verwacht(10, { [a]: 11, [b]: 12, [c]: 11, [d]: 11, [verrader]: 11 }) && pot() === 40 && eerstDeRonde(volgordeAf, 'scores.json'), `ieders hele inzet komt één keer terug, ook die van een gewisselde stem (${alle('scores.json')})`);
  h.ok(!genoemd(JSON.stringify(rotteKroketDashboard())).length && na.geschiedenis.length === 0, 'na afblazen toont het dashboard de verrader niet en blijft de geschiedenis ongewijzigd');
  h.ok(staat.telling[verrader] === 1 && na.telling[verrader] === 0, `afblazen zet de telling van de verrader terug (${staat.telling[verrader]} -> ${na.telling[verrader]})`);
  const afPosts = h.posts.slice(postsVoor);
  h.ok(afPosts.length === 1 && /inzet terug/.test(afPosts[0].text) && !genoemd(JSON.stringify(afPosts)).length, `afblazen post één regel zonder naam: ${afPosts[0]?.text}`);
  h.ok(/GESLOTEN/.test(bord()), 'het stembord sluit');
  h.ok(await dicht(e), 'op een afgeblazen ronde stemt niemand meer');

  // Buiten een ronde noemt dezelfde log de naam wel.
  const regelsHome = logRegels.length;
  await h.gebeurtenis('app_home_opened', { user: a, tab: 'home' });
  h.ok(logRegels.slice(regelsHome).includes(`🏠 App Home geopend door ${BIJNAMEN[a]}`), 'buiten een ronde logt het openen van een Home de naam');

  // Elke volgende ronde begint schoon: niets uit een eerdere ronde telt mee. De klok trekt (dinsdag 11:02), niet het dashboard.
  const dagErna = (dag, n = 1) => amsDelen(amsMoment(dag, 12, 0) + n * 86_400_000).dag;
  const schoon = (dag, leden = LEDEN) => {
    activiteit(leden, amsMoment(dag, 10, 0));
    h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
    h.schrijf('verbanning.json', {});
    h.schrijf('titels.json', {});
    h.schrijf('bamischijf.json', { actief: true, hp: 40, maxHp: 40, vijand: { key: 'airfryer_kroket', naam: 'Testvijand' }, strijders: {}, arsenaal: {} });
  };
  const nieuweRonde = async (maandag, leden = LEDEN) => {
    const dinsdag = dagErna(maandag);
    rkBewaar({ ...GEEN_RONDE });
    schoon(dinsdag, leden);
    const p = h.posts.length;
    h.ok((await tik(maandag, 11, 2)).length === 0 && !rkStaat().ronde, `${maandag} 11:02: op maandag trekt de klok niet`);
    const uit = await tik(dinsdag, 11, 2);
    const r = rkStaat().ronde;
    h.ok(uit.includes('trekking') && r?.maandag === maandag && r.handmatig === false && h.posts.slice(p).some((x) => /ROTTE KROKET IS OPGESTAAN/.test(x.text || '')),
      `${dinsdag} 11:02: de klok trekt een verrader en kondigt de ronde aan`);
    h.ok(/> Wie hem nu al aanwijst, verdient 3 punten\. Woensdag 2, donderdag nog maar 1\.\n/.test(h.posts.slice(p).find((x) => /ROTTE KROKET IS OPGESTAAN/.test(x.text || ''))?.text), 'getrokken op dinsdag belooft de aankondiging 3 punten');
    const nieuw = h.posts.slice(p).filter((x) => /🥀/.test(x.text || ''));
    h.ok(nieuw.length === 2 && nieuw[1].text === bordTekst({ nodig: 3, anderen: leden.length - 1, gestemd: 0, pot: '0 punten' }) && knoppenVan(nieuw[1].blocks) === 'rk_snipper_open,rk_stem_open' && r.stembord?.ts === nieuw[1].ts,
      `het stembord staat er direct na de trekking: 3 van de ${leden.length - 1} anderen`);
    return r;
  };

  // ── Ronde 2 (21-24 dec), met vijf verdachten: de verrader gaat woensdag op vakantie en niemand haalt de meerderheid. ──
  const vijf = LEDEN.slice(0, 5);
  const { verrader: v2 } = await nieuweRonde('2026-12-21', vijf);
  const [a2, b2] = vijf.filter((id) => id !== v2);
  // Stemmen mogen alleen de verdachten die nu geen balling zijn, en alleen voor hen staat het stembord open.
  zetKlok('2026-12-22', 12, 0);
  const NIET_OP_DE_LIJST = 'U staat deze ronde niet op de lijst en wijst dus niemand aan.';
  const geweigerd = async (id) => {
    const n = h.ephemeral.length;
    const view = await stemVenster(id);
    return !view && h.ephemeral.slice(n).some((x) => x.user === id && x.text.includes(NIET_OP_DE_LIJST)) && reden(await stem(id, v2)) === NIET_OP_DE_LIJST;
  };
  h.ok(await geweigerd(LEDEN[5]) && await geweigerd('UX'), 'wie geen verdachte is, stemt niet: geen venster, en insturen wordt geweigerd');
  h.schrijf('verbanning.json', { [b2]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  h.ok(await geweigerd(b2) && !Object.keys(rkStaat().ronde.stemmen).length && vijf.every((id) => saldo(id) === 10), 'een balling stemt niet, ook al is hij verdachte');
  h.schrijf('verbanning.json', {});
  const openstaand = (id) => JSON.stringify(h.index.openstaandVoor(id, Date.now()).filter((x) => /^stembord:/.test(x.sleutel)));
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, stembord: null } });
  h.ok(openstaand(v2) === openstaand(a2) && JSON.parse(openstaand(a2)).length === 1 && openstaand(LEDEN[5]) === '[]', 'Wat openstaat: het stembord, ook zonder bordpost, voor elke verdachte gelijk en niet voor wie niet op de lijst staat');
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, stembord: { kanaal: 'CKANAAL', ts: borden().at(-1).ts } } });
  h.ok(await stem(a2, v2) === undefined && openstaand(a2) === '[]' && bord() === bordTekst({ nodig: 3, anderen: 4, gestemd: 1, pot: '1 punt' }), 'na een stem staat er niets meer open, en op het bord staat "1 punt"');
  await tik('2026-12-22', 17, 0);
  h.ok(tussenstanden().at(-1).text === tussenstandTekst('Er is pas 1 stem. Bij drie noemt de frituur namen.', NODIG3), `een tussenstand met één stem\n${tussenstanden().at(-1).text}`);
  zetKlok('2026-12-23', 9, 0);
  const act2 = h.lees('activiteit.json');
  h.schrijf('activiteit.json', { ...act2, [v2]: { ...act2[v2], afwezigTot: amsMoment('2026-12-24', 10, 0) } });
  const opVakantie = await klikIn('rk_keuken_greep', v2, '0');
  h.ok(rkStaat().ronde.sabotages.length === 0 && /in het oog/.test(tekstVan(opVakantie)), 'op vakantie wordt een klik in de keuken geweigerd');
  h.ok((await tik('2026-12-24', 9, 10)).includes('aanwijzing') && rkStaat().ronde.uitgesloten === true, 'donderdag 09:10: de hint, de verrader is uitgesloten');
  // Terug van vakantie blijft hij buitenspel: geen sabotage, en alleen zijn eigen venster zegt het.
  zetKlok('2026-12-24', 10, 30);
  const terugVanVakantie = await klikIn('rk_keuken_greep', v2, '0');
  h.ok(rkStaat().ronde.sabotages.length === 0 && /buitenspel/.test(tekstVan(terugVanVakantie)) && keukenKnoppen(terugVanVakantie).length === 0, 'terug van vakantie saboteert de uitgesloten verrader niet');
  homeGelijk('een uitgesloten verrader');
  const buiten2 = await venster(v2);
  h.ok(/U bent deze week de Rotte Kroket/.test(buiten2) && /buitenspel/.test(buiten2) && !/Uw doel/.test(buiten2) && !/buitenspel/.test(await venster(a2)), 'alleen het venster van de uitgesloten verrader zegt dat hij buitenspel staat');
  h.ok(await stem(b2, a2) === undefined && await stem(v2, a2) === undefined && await stem(v2, b2) === undefined && potVan() === 4 && saldo(v2) === 8, 'ook de uitgevallen verrader stemt gewoon, en wisselt: 4 in de pot');
  const roem2 = alle('roem.json');
  h.ok((await tik('2026-12-24', 15, 0)).includes('onthulling'), 'donderdag 24 dec 15:00: onthulling');
  const post2 = onthullingen().at(-1)?.text || '';
  h.ok(alle('scores.json') === verwacht(10, {}) && alle('roem.json') === roem2, `een uitgevallen verrader zonder meerderheid: iedereen krijgt zijn hele inzet terug, en geen roem (${alle('scores.json')})`);
  h.ok(/ONTSNAPT/.test(post2) && /niet uitspelen/.test(post2) && /_Iedereen kreeg zijn inzet terug\._/.test(post2) && !/Vetpot:/.test(post2) && !h.lees('titels.json').meesterverrader, `vakantie: ontsnapt, maar zonder titel\n${post2}`);

  // ── Ronde 3 (4-7 jan 2027): twee van de drie stemmen die nodig zijn, dus de verrader ontsnapt. De bot ligt donderdag plat. ──
  const r3 = await nieuweRonde('2027-01-04');
  const v3 = r3.verrader;
  const [a3, b3, c3] = LEDEN.filter((id) => id !== v3);
  await tik('2027-01-05', 17, 0);
  h.ok(tussenstanden().at(-1).text === tussenstandTekst('Er heeft nog niemand gestemd. Daar wordt een verrader vrolijk van.', NODIG3), `een tussenstand zonder stemmen\n${tussenstanden().at(-1).text}`);
  // Twee stemmen vlak na elkaar, de eerste openlijk (die post gaat voor): het bord eindigt op het laatste aantal.
  await Promise.all([stem(a3, c3, true), stem(b3, v3)]);
  h.ok(bord() === bordTekst({ nodig: 3, anderen: 5, gestemd: 2, pot: '2 punten' }), `twee stemmen tegelijk: het bord klopt daarna (${regelVan(bord(), /hebben gestemd/)})`);
  // De post van een openlijke stem mislukt: de stem telt en is betaald, en dezelfde stem nog eens insturen post hem alsnog.
  const open3 = openPosts().length;
  faalEenKeer(/wijst openlijk/);
  const e3 = h.ephemeral.length;
  await stem(c3, a3, true);
  await rust();
  const antwoord3 = h.ephemeral.slice(e3).filter((x) => x.user === c3).map((x) => x.text);
  h.ok(openPosts().length === open3 && saldo(c3) === 9 && !rkStaat().ronde.stemmen[c3].openlijk && /_3 van 6/.test(bord()), 'een openlijke stem waarvan de post mislukt: hij telt wel, en het bord klopt');
  h.ok(antwoord3.length === 1 && /Uw stem telt/.test(antwoord3[0]) && /kost niets|gratis/.test(antwoord3[0]) && !/Er ging iets mis/.test(antwoord3[0]),
    `en hij hoort dat zijn stem telt en dat opnieuw insturen gratis is, niet de algemene fout (${antwoord3})`);
  await stem(c3, a3, true);
  h.ok(openPosts().length === open3 + 1 && saldo(c3) === 9 && rkStaat().ronde.stemmen[c3].openlijk === true, 'opnieuw insturen post hem alsnog, gratis');
  h.schakel.faalPost = false;
  await stem(a3, v3); await stem(v3, a3);
  h.ok(potVan() === 5 && [a3, b3, c3, v3].map(saldo).join() === '8,9,9,9', 'vier kiezers, één wissel: 5 in de pot');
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
  // De post van de tussenstand mislukt: hij staat al als gedaan in de ronde en komt niet nog eens.
  const standen3 = tussenstanden().length;
  faalEenKeer(/DE TUSSENSTAND/);
  await tik('2027-01-06', 17, 0);
  h.ok(rkStaat().ronde.tussenstanden.join() === '2,3' && (await tik('2027-01-06', 17, 5)).length === 0 && tussenstanden().length === standen3, 'een mislukte tussenstand wordt niet herhaald');
  h.schakel.faalPost = false;
  // Dit doel is gehaald: een ander kreeg een gele kaart (het echte pad zit in ronde 1).
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, doel: 'gele-kaart', geleKaarten: [LEDEN.find((id) => id !== v3)] } });
  h.ok(doelGehaald('gele-kaart', { geleKaartenAnderen: 1 }), 'controle: met die kaart is het doel gehaald');
  zetKlok('2027-01-08', 10, 0);
  h.ok(await dicht(a3) && potVan() === 5, 'vrijdag, de onthulling is te laat: stemmen kan niet meer');
  h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
  h.schrijf('vetpot.json', { pot: 20, geopend: true });
  const p3 = h.posts.length;
  h.ok((await tik('2027-01-11', 9, 0)).includes('onthulling'), 'maandag 11 jan 09:00: de gemiste onthulling volgt alsnog');
  h.ok((await tik('2027-01-11', 9, 5)).length === 0, 'de volgende tik onthult niet nog eens');
  const post3 = h.posts.slice(p3).filter((p) => onthulling.test(p.text || ''));
  const tekst3 = post3[0]?.text || '';
  h.ok(post3.length === 1 && /ONTSNAPT/.test(tekst3) && tekst3.includes(BIJNAMEN[v3]) && tekst3.split('\n').includes(`> *Punten:* ${BIJNAMEN[v3]} +15`) && !/Vetpot:|inzet terug/.test(tekst3), `precies één onthulling: ontsnapt, met naam en punten\n${tekst3}`);
  h.ok(rkStaat().geschiedenis.at(-1)?.doelGehaald === true && /\*Gehaald\.\*/.test(tekst3), 'het doel is gehaald');
  h.ok(alle('scores.json') === verwacht(10, { [a3]: 8, [b3]: 9, [c3]: 9, [v3]: 9 + 5 + 5 + 5 }) && pot() === 20, `ontsnapt met één stem te weinig: 5, de pot van 5 en 5 voor zijn doel; de stemmers zijn hun inzet kwijt (${alle('scores.json')})`);
  h.ok(alle('roem.json') === verwacht(50, { [v3]: 50 + 15 + 2 }), `roem voor de winst van de verrader, en 2 voor zijn nieuwe titel (${alle('roem.json')})`);
  h.ok(h.lees('titels.json').meesterverrader?.houderId === v3 && h.posts.slice(p3).some((p) => /Meesterverrader/.test(p.text || '')), 'de ontsnapte verrader krijgt de titel Meesterverrader');

  // Nog eens, met andere doelen: een onschuldig lid met twee stemmen, en een ronde waarin niemand stemde.
  const ronde3 = rkStaat().ronde;
  const nogEens3 = async (over, minuut) => {
    rkBewaar({ ...rkStaat(), ronde: { ...ronde3, onthuld: false, onthullingGepost: false, onthullingTekst: null, ...over } });
    h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, 10])));
    await tik('2027-01-11', 9, minuut);
    return onthullingen().at(-1).text;
  };
  // Allebei twee stemmen, en de laatste in het alfabet kreeg de eerste stem: op naam, dus niet in de volgorde van stemmen.
  const opNaam = [v3, a3].sort((x, y) => BIJNAMEN[x].localeCompare(BIJNAMEN[y], 'nl'));
  const omgekeerd = Object.fromEntries(Object.entries(ronde3.stemmen).sort(([, x], [, y]) => (x.op === opNaam[0]) - (y.op === opNaam[0])));
  const verdenking = await nogEens3({ doel: 'valse-verdenking', stemmen: omgekeerd }, 10);
  h.ok(/\*Gehaald\.\*/.test(verdenking) && saldo(v3) === 10 + 5 + 5 + 5, 'het doel valse verdenking: een onschuldig lid met twee stemmen telt');
  h.ok(regelVan(verdenking, /Stemmen:/) === `> *Stemmen:* ${BIJNAMEN[opNaam[0]]} 2, ${BIJNAMEN[opNaam[1]]} 2 (3 nodig)`, `bij evenveel stemmen op naam: ${regelVan(verdenking, /Stemmen:/)}`);
  const stil3 = await nogEens3({ geleKaarten: [], stemmen: {}, inzetten: {} }, 15);
  h.ok(stil3.split('\n').includes('> *Stemmen:* niemand stemde (3 nodig)') && stil3.split('\n').includes(`> *Punten:* ${BIJNAMEN[v3]} +5`) && saldo(v3) === 15, `niemand stemde: de verrader krijgt alleen zijn 5 (${saldo(v3)})`);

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
  const { verrader: v4 } = await nieuweRonde('2027-02-01');
  const [a4, b4] = LEDEN.filter((id) => id !== v4);
  await stem(a4, b4); await stem(a4, v4); await stem(b4, v4);
  rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, stembord: null } });
  let afblazen = null;
  h.schakel.faalPost = (args) => { if (!afblazen && /HET STEMBORD/.test(args.text || '')) afblazen = h.index.rotteKroketAfblazen(h.client); return false; };
  const uit4 = await tik('2027-02-02', 11, 5);
  await afblazen;
  h.schakel.faalPost = false;
  const bord4 = rkStaat().ronde.stembord;
  const laatste4 = h.updates.filter((u) => u.ts === bord4?.ts).at(-1);
  h.ok(uit4.includes('stembord') && rkStaat().ronde.afgeblazen === true && !!bord4?.ts && /GESLOTEN/.test(laatste4?.text || ''),
    'afgeblazen tijdens de bordpost: het bord krijgt zijn ts en sluit alsnog');
  h.ok(alle('scores.json') === verwacht(10, {}), `en ieders inzet is terug (${alle('scores.json')})`);


  // ── Ronde K (8-11 feb 2027): de keuken met twee deals, een handlanger, een vervalste hint en een rot evenement ──
  rkBewaar({ ...GEEN_RONDE });
  schoon('2027-02-08');
  bewaarRegie({ ...regieStaat(), effecten: [] });
  h.schrijf('vetpot.json', { pot: 30, geopend: true });
  h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
  zetKlok('2027-02-08', 10, 30);
  const kVanaf = { posts: h.posts.length, ephemeral: h.ephemeral.length, log: logRegels.length };
  const trekK = await h.index.voerTrekkingUit(h.client, { handmatig: true, nu: amsMoment('2027-02-08', 10, 30) });
  const rKnu = () => rkStaat().ronde;
  const rK = rKnu();
  const vK = rK.verrader;
  h.ok(trekK.ok && rK.verdachten.length === 6, `ronde K: met de hand getrokken, zes verdachten (${trekK.reden || 'ok'})`);
  // w krijgt de eerste deal en zegt nee, hl de tweede en zegt ja; g is een gewoon lid; x5 wordt verbannen.
  const [w, hl, g, x5, x6] = LEDEN.filter((id) => id !== vK);
  const GEEN_DEAL_TEKST = 'Er ligt geen deal meer voor u. Het vet is vergeten wat het bood.';
  const DEALTEKST = '*Er ligt een deal onder uw snipper.* De Rotte Kroket zoekt een handlanger. Ontsnapt hij, dan deelt u de inzetten met hem. Wordt hij ontmaskerd, dan kost het u 3 punten. Wie het is, hoort u niet.';
  const HANDLANGERTEKST = '*U bent handlanger van de Rotte Kroket.* Wie het is, hoort u pas bij de onthulling. U mag één keer iets bederven, gratis.';
  const dealVan = (naam, status) => new RegExp(`een deal voor \\*${naam}\\* · ${status}`);

  // Maandag 10:40: de eerste deal.
  zetKlok('2027-02-08', 10, 40);
  const vK1 = await open(vK);
  const formDeal = await klikIn('rk_keuken_handlanger', vK, knopWaarde(vK1, 'rk_keuken_handlanger'));
  h.ok(formDeal?.callback_id === 'modal_rk_keuken_handlanger' && opties(formDeal, 'rk_keuken_keuze').sort().join() === LEDEN.filter((id) => id !== vK).sort().join()
    && knoppenIn(formDeal).some((k) => k.action_id === 'rk_snipper_terug'), 'de deal: het formulier vervangt het venster en toont de vijf andere verdachten');
  const dealIn = await Promise.all([1, 2].map(() => stuurIn('handlanger', vK, keuze('rk_keuken_keuze', w), formDeal)));
  h.ok(dealIn.every((x) => x?.response_action === 'update' && x.view.callback_id === 'modal_rk_snipper') && rKnu().deals.length === 1 && rKnu().deals[0].aan === w
    && rKnu().sabotages.length === 1 && rKnu().sabotages[0].meldTs === amsMoment('2027-02-08', 11, 0), 'maandag 10:40: een deal voor w, melding om 11:00; twee keer insturen is één deal');
  h.ok(dealVan(BIJNAMEN[w], 'melding om 11:00').test(tekstVan(await open(vK))), 'de verrader ziet zijn deal in de lijst van wat hij deed');
  homeGelijk('ronde K, een deal voor w die nog niet gemeld is');
  // Vóór de melding ziet w niets, en "Ik doe mee" krijgt de vaste weigering.
  const vW0 = await venster(w);
  h.ok(!vW0.includes('deal') && vW0 === await venster(g), 'vóór de melding is het venster van w gelijk aan dat van een gewoon lid');
  const vroegJa = await klikIn('rk_deal_ja', w);
  h.ok(tekstVan(vroegJa).includes(GEEN_DEAL_TEKST) && rKnu().deals[0].status === 'open' && !rKnu().handlanger, 'en "Ik doe mee" vóór de melding krijgt de vaste weigering');
  // Een zijpad: een verbannen verrader (nog vóór de klok hem uitsluit) kan de deal niet intrekken, en ziet er geen knop voor.
  h.schrijf('verbanning.json', { [vK]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const vBan = await open(vK);
  const banIn = await klikIn('rk_keuken_intrekken', vK, String(eigen().length));
  h.schrijf('verbanning.json', {});
  h.ok(!knopWaarde(vBan, 'rk_keuken_intrekken') && tekstVan(banIn).includes('De Kroket God houdt u vandaag in het oog. Probeer het later nog eens.')
    && rKnu().deals[0].status === 'open' && !rKnu().sabotages[0].vervallen && !rKnu().uitgesloten,
  'een verbannen verrader: geen knop om in te trekken, en een klik krijgt dezelfde weigering als elke andere actie; de deal blijft open');
  // En een verrader die de klok al buitenspel zette: ook dan de weigering van elke andere actie in de keuken.
  const voorBuiten = JSON.stringify(rkStaat());
  rkBewaar({ ...rkStaat(), ronde: { ...rKnu(), uitgesloten: true } });
  const buitenIn = await klikIn('rk_keuken_intrekken', vK, String(eigen().length));
  h.ok(tekstVan(buitenIn).includes(`🥀 _${RK_UITGESLOTEN}_`) && !tekstVan(buitenIn).includes('Er staat geen open deal meer') && rKnu().deals[0].status === 'open',
    `een verrader die buitenspel staat, kan niet intrekken, en hoort waarom (${tekstVan(buitenIn).slice(0, 120)})`);
  rkBewaar(JSON.parse(voorBuiten));
  // Een zijpad: intrekken vóór de melding. Dan komt er geen melding, maar het aanbod en het bederf zijn op.
  const voorIntrekken = JSON.stringify(rkStaat());
  const vIn = await open(vK);
  h.ok(knopWaarde(vIn, 'rk_keuken_intrekken') !== undefined && knoppenIn(vIn).find((k) => k.action_id === 'rk_keuken_intrekken').text.text === 'Deal intrekken', 'met een open deal heeft de verrader een knop om hem in te trekken');
  await dubbelIn('rk_keuken_intrekken', vK, knopWaarde(vIn, 'rk_keuken_intrekken'));
  h.ok(rKnu().deals[0].status === 'ingetrokken' && rKnu().sabotages[0].vervallen === true && rKnu().sabotages[0].gemeld === true, 'ingetrokken vóór de melding (een dubbelklik): de melding vervalt');
  const pIn = h.posts.length;
  h.ok(JSON.stringify(await tik('2027-02-08', 11, 0)) === '[]' && h.posts.length === pIn && !(await venster(w)).includes('deal'), 'om 11:00 komt er dan geen melding, en w ziet niets');
  const vNaIn = await open(vK);
  h.ok(tekstVan(vNaIn).includes('Bederf: 5 van 6') && !knopWaarde(vNaIn, 'rk_keuken_intrekken') && dealVan(BIJNAMEN[w], 'ingetrokken').test(tekstVan(vNaIn)), 'het aanbod en het bederf zijn wel op');
  rkBewaar(JSON.parse(voorIntrekken)); // terug naar de open deal

  // Maandag 11:00: de melding, zonder naam. Pas nu vindt w de deal.
  const pDeal = h.posts.length;
  const logDeal = logRegels.length;
  faalEenKeer(/Onder één snipper ligt een deal/);
  h.ok(JSON.stringify(await tik('2027-02-08', 11, 0)) === '["melding"]' && h.posts.length === pDeal && rKnu().sabotages[0].gemeld === false && !(await venster(w)).includes('deal'),
    'maandag 11:00: de post van de melding mislukt; w ziet nog niets, en de melding staat weer als niet gemeld');
  h.schakel.faalPost = false;
  zetKlok('2027-02-08', 11, 2);
  const naMislukt = tekstVan(await open(vK));
  h.ok(dealVan(BIJNAMEN[w], 'de melding wordt opnieuw geprobeerd').test(naMislukt) && !/melding om/.test(naMislukt),
    `na een mislukte post ziet de verrader dat de melding opnieuw geprobeerd wordt, geen tijd die al voorbij is (${regelVan(naMislukt, /een deal voor/)})`);
  h.ok(JSON.stringify(await tik('2027-02-08', 11, 5)) === '["melding"]' && rKnu().sabotages[0].gemeld === true && rKnu().sabotages[0].gepost === true && !('mislukt' in rKnu().sabotages[0]),
    `maandag 11:05: de volgende tik post de melding alsnog, en de mislukte post staat niet meer bij de melding (${JSON.stringify(rKnu().sabotages[0])})`);
  const maandagConsole = rkLog(logDeal); // de post mislukte één keer, daarna lukte hij
  const dealPost = h.posts.slice(pDeal);
  h.ok(dealPost.length === 1 && dealPost[0].text.includes('> Onder één snipper ligt een deal. Kijk of het de uwe is.') && !genoemd(dealPost[0].text).length && knoppenVan(dealPost[0].blocks) === 'rk_snipper_open,rk_stem_open',
    `één post zonder naam, met de knoppen\n${dealPost[0]?.text}`);
  zetKlok('2027-02-08', 11, 5);
  const vW = await open(w);
  h.ok(tekstVan(vW).includes(DEALTEKST) && knoppenIn(vW).filter((k) => /^rk_deal_/.test(k.action_id)).map((k) => `${k.action_id}:${k.text.text}`).join() === 'rk_deal_ja:Ik doe mee,rk_deal_nee:Nooit' && !genoemd(tekstVan(vW)).length,
    'na de melding vindt w de deal in zijn venster, zonder naam');
  const anderen = [];
  for (const id of [vK, hl, g, x5, x6]) anderen.push(await venster(id));
  h.ok(anderen.every((t) => !t.includes(DEALTEKST)), 'geen ander ziet de deal');
  homeGelijk('ronde K, de deal is gemeld');
  const spoorOpenG = await sporenVan(g, () => open(g));
  zelfdeSpoor('ronde K, het venster openen, tegenover het lid met de deal', spoorOpenG, await sporenVan(w, () => open(w)));
  zelfdeSpoor('ronde K, het venster openen, tegenover de verrader', spoorOpenG, await sporenVan(vK, () => open(vK)));
  const nee = await dubbelIn('rk_deal_nee', w);
  h.ok(rKnu().deals[0].status === 'nee' && !rKnu().handlanger && nee.length === 2 && nee.every((v) => !tekstVan(v).includes(DEALTEKST)) && nee.some((v) => /wees de deal af/.test(tekstVan(v))),
    '"Nooit" (een dubbelklik): de deal is afgewezen, en zijn venster toont hem niet meer');
  h.ok(dealVan(BIJNAMEN[w], 'nee').test(tekstVan(await open(vK))), 'de verrader ziet het antwoord in zijn venster');
  homeGelijk('ronde K, de deal is afgewezen');

  // Dinsdag: de tweede deal, en hl zegt ja.
  zetKlok('2027-02-09', 9, 30);
  const vK2 = await open(vK);
  const formDeal2 = await klikIn('rk_keuken_handlanger', vK, knopWaarde(vK2, 'rk_keuken_handlanger'));
  h.ok((await stuurIn('handlanger', vK, keuze('rk_keuken_keuze', hl), formDeal2))?.response_action === 'update' && rKnu().deals.length === 2 && rKnu().deals[1].aan === hl, 'dinsdag 09:30: een tweede deal, voor hl');
  h.ok(JSON.stringify(await tik('2027-02-09', 10, 0)) === '["melding"]' && h.posts.at(-1).text.includes('Onder één snipper ligt een deal'), 'dinsdag 10:00: de melding');
  zetKlok('2027-02-09', 10, 5);
  const ja = await dubbelIn('rk_deal_ja', hl);
  h.ok(rKnu().handlanger === hl && rKnu().handlangerUit === false && rKnu().deals[1].status === 'ja' && ja.length === 2 && ja.some((v) => tekstVan(v).includes(HANDLANGERTEKST)),
    '"Ik doe mee" (een dubbelklik): hl is handlanger, en ziet dat meteen in zijn venster');
  const vHl = await open(hl);
  h.ok(tekstVan(vHl).includes(HANDLANGERTEKST) && keukenKnoppen(vHl).map((k) => k.action_id).join() === 'rk_keuken_ranzig,rk_keuken_greep,rk_keuken_gerucht'
    && keukenKnoppen(vHl).map((k) => k.text.text).join('|') === 'Ranzig vet|Greep in de Vetpot|Gerucht' && !genoemd(tekstVan(vHl)).includes(vK),
  `de handlanger ziet zijn ene gunst, en niet wie de verrader is (${keukenKnoppen(vHl).map((k) => k.text.text)})`);
  const vK3 = await open(vK);
  h.ok(dealVan(BIJNAMEN[hl], 'ja').test(tekstVan(vK3)) && !knopWaarde(vK3, 'rk_keuken_handlanger') && tekstVan(vK3).includes('Bederf: 4 van 6 · vandaag nog 1'), 'de verrader ziet het ja, en kan geen deal meer aanbieden');
  homeGelijk('ronde K, met een handlanger');
  const spoorOpenG2 = await sporenVan(g, () => open(g));
  zelfdeSpoor('ronde K, het venster openen, tegenover de handlanger', spoorOpenG2, await sporenVan(hl, () => open(hl)));
  // Een zijpad: een verbannen handlanger valt af.
  const metHl = JSON.stringify(rkStaat());
  h.schrijf('verbanning.json', { [hl]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  await tik('2027-02-09', 10, 10);
  h.ok(rKnu().handlangerUit === true && !rKnu().uitgesloten && !(await venster(hl)).includes(HANDLANGERTEKST), 'een verbannen handlanger valt af: de klok zet handlangerUit, en zijn venster kent geen gunst meer');
  h.schrijf('verbanning.json', {});
  rkBewaar(JSON.parse(metHl));

  // Woensdag 11:04, de laatste minuut: de hint van woensdag vervalsen. Hij spreekt de verrader zelf vrij.
  zetKlok('2027-02-10', 11, 4);
  const vK4 = await open(vK);
  const formVals = await klikIn('rk_keuken_vervalsing', vK, knopWaarde(vK4, 'rk_keuken_vervalsing'));
  h.ok(formVals?.callback_id === 'modal_rk_keuken_vervalsing' && opties(formVals, 'rk_keuken_keuze').sort().join() === [...LEDEN].sort().join() && /woensdag/.test(tekstVan(formVals)),
    'woensdag 11:04: het formulier noemt de hint van woensdag en alle zes verdachten, ook hemzelf');
  const valsIn = await Promise.all([1, 2].map(() => stuurIn('vervalsing', vK, keuze('rk_keuken_keuze', vK), formVals)));
  h.ok(valsIn.every((x) => x?.response_action === 'update') && JSON.stringify(rKnu().vervalsing) === JSON.stringify({ dag: 3, vrij: vK }) && eigen().length === 3 && eigen()[2].gemeld === true,
    'de vervalsing staat vast en wordt nooit gemeld; twee keer insturen telt één keer');
  const pHint = h.posts.length;
  h.ok(JSON.stringify(await tik('2027-02-10', 11, 5)) === '["aanwijzing"]', 'woensdag 11:05: de hint');
  const valseHint = h.posts.slice(pHint).find((p) => /DE FRITUUR SPREEKT IEMAND VRIJ/.test(p.text || ''))?.text || '';
  h.ok(valseHint.includes(`*${BIJNAMEN[vK]}*`) && valseHint.split('\n').length === hint3.split('\n').length && valseHint.includes('Eén hint per ronde kan vervalst zijn.') && valseHint.includes('Uw eigen snipper ligt klaar.')
    && !regelVan(valseHint, /Nog verdacht/).includes(BIJNAMEN[vK]) && rKnu().aanwijzingen[0].vervalst === true && rKnu().aanwijzingen[0].vrij === vK,
  `de vervalste hint ziet eruit als elke andere en spreekt de verrader vrij\n${valseHint}`);

  // Woensdag 11:30: het rotte evenement, om 14:00.
  zetKlok('2027-02-10', 11, 30);
  const vK5 = await open(vK);
  const formEv = await klikIn('rk_keuken_evenement', vK, knopWaarde(vK5, 'rk_keuken_evenement'));
  const uren = opties(formEv, 'rk_keuken_uur');
  h.ok(formEv?.callback_id === 'modal_rk_keuken_evenement' && uren.length === 9 && uren[0] === String(amsMoment('2027-02-10', 12, 0)) && uren.at(-1) === String(amsMoment('2027-02-11', 13, 0))
    && opties(formEv, 'rk_keuken_vorm').join() === 'vetronde,proeverij,verloting', `het evenement: negen uren, van woensdag 12:00 tot donderdag 13:00, en drie aankledingen (${uren.length})`);
  const evIn = await Promise.all([1, 2].map(() => stuurIn('evenement', vK, { ...keuze('rk_keuken_uur', String(amsMoment('2027-02-10', 14, 0))), ...keuze('rk_keuken_vorm', 'vetronde') }, formEv)));
  const evGedaan = evIn.find((x) => /Het is gedaan/.test(tekstVan(x?.view)));
  h.ok(evIn.every((x) => x?.response_action === 'update') && rKnu().evenement?.startTs === amsMoment('2027-02-10', 14, 0) && rKnu().evenement.vorm === 'vetronde' && eigen().length === 4
    && tekstVan(evGedaan?.view).includes('Bederf: 0 van 6 · vandaag nog 0') && keukenKnoppen(evGedaan?.view).length === 0, 'woensdag 11:30: de Gratis Vetronde om 14:00; het bederf is op');

  // Woensdag 14:00: de post mislukt; de volgende tik post hem alsnog, en dan staat hij 30 minuten open.
  const vetronde = () => h.posts.filter((p) => /DE GRATIS VETRONDE/.test(p.text || ''));
  faalEenKeer(/DE GRATIS VETRONDE/);
  h.ok(JSON.stringify(await tik('2027-02-10', 14, 0)) === '[]' && vetronde().length === 0 && rKnu().evenement.gepost === false, 'woensdag 14:00: de post van het evenement mislukt, en het staat weer als niet gepost');
  h.schakel.faalPost = false;
  h.ok(JSON.stringify(await tik('2027-02-10', 14, 5)) === '["evenementStart"]' && vetronde().length === 1 && rKnu().evenement.gepost && rKnu().evenement.tot === amsMoment('2027-02-10', 14, 35) && !!rKnu().evenement.ts,
    'de volgende tik post het alsnog, en het sluit 30 minuten na die post (14:35)');
  const EVTEKST = '🍟 *DE GRATIS VETRONDE* 🍟\n\n> Het vet is heet en de Kroket God trakteert. Wie nu aanschuift, krijgt een kroket van het huis.\n' +
    '> Meedoen kan tot 14:35 en levert 2 punten op. Gratis is zelden gratis: één van u trekt de rotte kroket en verliest er 3.\n\n— De Almachtige Kroket God';
  h.ok(vetronde()[0].text === EVTEKST && knoppenVan(vetronde()[0].blocks) === 'rk_evenement_mee' && knoppenIn({ blocks: vetronde()[0].blocks })[0]?.text.text === 'Doe mee',
    `de oproep, met één knop "Doe mee"\n${vetronde()[0]?.text}`);
  h.ok((await tik('2027-02-10', 14, 10)).length === 0 && vetronde().length === 1, 'geen tweede oproep');
  // Meedoen laat voor de verrader, de handlanger, een lid met een deal en een gewoon lid hetzelfde spoor na. De deal voor
  // x6 bestaat alleen in deze proef: een derde aanbod kan in het spel niet.
  const voorMee = JSON.stringify(rkStaat());
  const nepTs = amsMoment('2027-02-10', 9, 0);
  const metNepDeal = { ...JSON.parse(voorMee), ronde: { ...rKnu(), deals: [...rKnu().deals, { aan: x6, ts: nepTs, status: 'open' }],
    sabotages: [...rKnu().sabotages, { soort: 'handlanger', door: 'verrader', kosten: 1, ts: nepTs, meldTs: amsMoment('2027-02-10', 10, 0), gemeld: true }] } };
  rkBewaar(metNepDeal);
  h.ok((await venster(x6)).includes(DEALTEKST), 'controle: in deze proef ziet x6 een deal');
  const meeSporen = [];
  for (const id of [g, vK, hl, x6]) {
    rkBewaar(metNepDeal);
    meeSporen.push(await sporenVan(id, () => h.klik('rk_evenement_mee', id)));
  }
  rkBewaar(JSON.parse(voorMee));
  h.ok(meeSporen[0].some((x) => /^fluistering aan LID: /.test(x)) && meeSporen[0].includes('bestand rottekroket.json: '), `meedoen: een fluistering en de aantekening (${meeSporen[0].map((x) => x.slice(0, 50))})`);
  zelfdeSpoor('meedoen, tegenover de verrader', meeSporen[0], meeSporen[1]);
  zelfdeSpoor('meedoen, tegenover de handlanger', meeSporen[0], meeSporen[2]);
  zelfdeSpoor('meedoen, tegenover het lid met een deal', meeSporen[0], meeSporen[3]);
  // Het echte aanschuiven: een dubbelklik telt één keer, een balling schuift niet aan.
  h.schrijf('verbanning.json', { [x5]: { tot: new Date(Date.now() + 3_600_000).toISOString() } });
  const eMee = h.ephemeral.length;
  await Promise.all([g, g, vK, hl, w, x5].map((id) => h.klik('rk_evenement_mee', id)));
  await h.klik('rk_evenement_mee', g);
  await rust();
  h.schrijf('verbanning.json', {});
  const fluister = (id) => h.ephemeral.slice(eMee).filter((x) => x.user === id).map((x) => x.text);
  const eters = [g, vK, hl, w];
  h.ok(JSON.stringify([...rKnu().evenement.deelnemers].sort()) === JSON.stringify([...eters].sort()), `vier eters: een dubbelklik telt één keer, en een balling schuift niet aan (${rKnu().evenement.deelnemers.length})`);
  const welkom = fluister(w)[0];
  h.ok(!!welkom && [vK, hl].every((id) => JSON.stringify(fluister(id)) === JSON.stringify([welkom])) && fluister(g).length === 3 && fluister(g).filter((x) => x === welkom).length === 1
    && new Set(fluister(g).filter((x) => x !== welkom)).size === 1 && fluister(x5).length === 1 && fluister(x5)[0] !== welkom && !genoemd(h.ephemeral.slice(eMee).map((x) => x.text).join('\n')).length,
  `wie aanschuift hoort hetzelfde; een tweede klik en een balling horen elk één andere zin (${welkom})`);
  // Een zijpad: met twee eters krijgt niemand iets.
  const vierEters = JSON.stringify(rkStaat());
  rkBewaar({ ...rkStaat(), ronde: { ...rKnu(), evenement: { ...rKnu().evenement, deelnemers: [g, w] } } });
  const scoresVoor = alle('scores.json');
  const pTeWeinig = h.posts.length;
  h.ok(JSON.stringify(await tik('2027-02-10', 14, 35)) === '["evenementSluit"]' && alle('scores.json') === scoresVoor && rKnu().evenement.afgerond === true && rKnu().evenement.rot === null
    && h.posts.slice(pTeWeinig).length === 1 && h.posts.at(-1).text.includes('> Er kwamen te weinig eters. De schaal gaat terug in het vet, en niemand krijgt iets.'),
  `met twee eters: niemand krijgt iets\n${h.posts.at(-1)?.text}`);
  rkBewaar(JSON.parse(vierEters));
  // Sluiten met vier eters, door twee overlappende tikken: één keer uitbetalen, en eerst vastleggen.
  zetKlok('2027-02-10', 14, 40);
  const pUit = h.posts.length;
  const roemVoor = h.lees('roem.json');
  let sluit;
  const volgordeSluit = await schrijfvolgorde(async () => {
    sluit = await Promise.all([1, 2].map(() => rotteKroketTik(h.client, { nu: amsMoment('2027-02-10', 14, 40) })));
  });
  await rust();
  const ev = rKnu().evenement;
  h.ok(sluit.flat().filter((x) => x === 'evenementSluit').length === 1 && ev.afgerond === true && eters.includes(ev.rot), `twee overlappende tikken sluiten het evenement één keer (${JSON.stringify(sluit)})`);
  h.ok(eerstDeRonde(volgordeSluit, 'scores.json'), `eerst het afgeronde evenement bewaren, dan boeken, zonder await ertussen (${volgordeSluit.map(([f, b]) => `${f}@${b}`)})`);
  h.ok(alle('scores.json') === verwacht(10, Object.fromEntries(eters.map((id) => [id, id === ev.rot ? 7 : 12]))), `de rotte kroket kost 3, de anderen krijgen 2 (${alle('scores.json')})`);
  homeGelijk('ronde K, na het rotte evenement');
  h.ok(eters.every((id) => h.lees('roem.json')[id] === roemVoor[id] + (id === ev.rot ? 0 : 2)), 'de +2 geeft ook roem');
  const smullers = eters.filter((id) => id !== ev.rot).map((id) => BIJNAMEN[id]).sort((x, y) => x.localeCompare(y, 'nl'));
  const uitslagRegel = `> *${BIJNAMEN[ev.rot]}* beet in de rotte kroket en verliest 3 punten. De anderen smullen: ${smullers.slice(0, -1).join(', ')} en ${smullers.at(-1)} krijgen er 2.`;
  const uitslagen = () => h.posts.slice(pUit).filter((p) => /VETRONDE/.test(p.text || ''));
  h.ok(uitslagen().length === 1 && uitslagen()[0].text.split('\n').includes(uitslagRegel), `de uitslag, één post\n${uitslagen()[0]?.text}`);
  const naSluiten = alle('scores.json');
  h.ok((await tik('2027-02-10', 14, 45)).length === 0 && alle('scores.json') === naSluiten && uitslagen().length === 1, 'een volgende tik (zoals na een herstart) betaalt niets opnieuw');
  const eNa = h.ephemeral.length;
  await h.klik('rk_evenement_mee', x6);
  await rust();
  h.ok(!rKnu().evenement.deelnemers.includes(x6) && h.ephemeral.slice(eNa).length === 1 && h.ephemeral.at(-1).text !== welkom, 'wie na het einde klikt, schuift niet meer aan en hoort dat');

  // Donderdag: een ware hint; de handlanger gebruikt zijn gunst op de laatste minuut.
  h.ok(JSON.stringify(await tik('2027-02-11', 9, 5)) === '["aanwijzing"]' && rKnu().aanwijzingen[1].vervalst === false && rKnu().aanwijzingen[1].vrij === rK.hints[4], 'donderdag 09:05: een ware hint');
  // Een zijpad: zonder handlanger en zonder evenement had de verrader donderdag nog een deal kunnen aanbieden. Om 10:59 mag
  // dat (de melding komt om 11:00), om 11:00 niet meer (die zou om 12:00 komen, als de deal vervalt). Mislukt de melding
  // tot 12:00, dan vervalt hij zonder post, en x6 heeft hem nooit gezien.
  const echtDo = JSON.stringify(rkStaat());
  const zij = rKnu();
  const tweedeDeal = zij.sabotages.find((x) => x.soort === 'handlanger' && x.ts === zij.deals[1].ts);
  const zijStaat = { ...rkStaat(), ronde: { ...zij, handlanger: null, deals: [zij.deals[0]], sabotages: zij.sabotages.filter((x) => x !== tweedeDeal && x.soort !== 'evenement'), tussenstanden: [...zij.tussenstanden, 4] } };
  rkBewaar(zijStaat);
  zetKlok('2027-02-11', 10, 59);
  const vLaat = await open(vK);
  const formLaat = await klikIn('rk_keuken_handlanger', vK, knopWaarde(vLaat, 'rk_keuken_handlanger'));
  const laatIn = await stuurIn('handlanger', vK, keuze('rk_keuken_keuze', x6), formLaat);
  const metLaat = JSON.stringify(rkStaat());
  h.ok(laatIn?.response_action === 'update' && rKnu().deals.length === 2 && rKnu().deals[1].aan === x6 && rKnu().sabotages.at(-1).meldTs === amsMoment('2027-02-11', 11, 0),
    'donderdag 10:59, de laatste minuut: een deal mag nog, met de melding om 11:00');
  rkBewaar(zijStaat);
  zetKlok('2027-02-11', 11, 0);
  const vTeLaat = await open(vK);
  const teLaatIn = await stuurIn('handlanger', vK, keuze('rk_keuken_keuze', x6), formLaat);
  h.ok(!knopWaarde(vTeLaat, 'rk_keuken_handlanger') && teLaatIn?.response_action === 'update' && tekstVan(teLaatIn.view).includes('Een deal die nu wordt aangeboden, vervalt voor hij gelezen is.') && rKnu().deals.length === 1,
    'donderdag 11:00: geen knop meer, en het formulier van 10:59 wordt geweigerd');
  rkBewaar(JSON.parse(metLaat));
  h.schakel.faalPost = (args) => /Onder één snipper ligt een deal/.test(args.text || '');
  const pLaat = h.posts.length;
  const logLaat = logRegels.length;
  h.ok(JSON.stringify(await tik('2027-02-11', 11, 0)) === '["melding"]' && JSON.stringify(await tik('2027-02-11', 11, 30)) === '["melding"]' && rKnu().sabotages.at(-1).gemeld === false
    && !(await venster(x6)).includes(DEALTEKST), 'de melding mislukt om 11:00 en 11:30; x6 ziet niets');
  h.ok(JSON.stringify(await tik('2027-02-11', 12, 0)) === '["melding"]' && rKnu().sabotages.at(-1).gemeld === true && rKnu().sabotages.at(-1).vervallen === true
    && h.posts.length === pLaat && !(await venster(x6)).includes(DEALTEKST), 'donderdag 12:00: nog steeds niet gepost, dus de deal vervalt zonder post');
  h.schakel.faalPost = false;
  const donderdagConsole = rkLog(logLaat); // twee keer mislukt, daarna vervallen
  // De console zegt niet of er een deal klaarligt. Een melding die niet gepost kon worden, geeft één regel, voor elke soort
  // dezelfde: voor een deal die de klok opnieuw probeert (maandag lukte dat, donderdag verviel hij) en voor ranzig vet, dat
  // maar één keer gaat. Na het ranzige vet nog twee tikken, zoals de deal er drie kreeg.
  rkBewaar({ ...zijStaat, ronde: { ...zijStaat.ronde, sabotages: [...zijStaat.ronde.sabotages,
    { soort: 'ranzig', door: 'verrader', kosten: 1, ts: amsMoment('2027-02-11', 11, 50), meldTs: amsMoment('2027-02-11', 12, 0), gemeld: false }] } });
  h.schakel.faalPost = true;
  const logRanzig = logRegels.length;
  for (let i = 0; i < 3; i++) await tik('2027-02-11', 12, 0);
  h.schakel.faalPost = false;
  const ranzigConsole = rkLog(logRanzig);
  h.ok(ranzigConsole.length === 1 && [maandagConsole, donderdagConsole].every((c) => JSON.stringify(c) === JSON.stringify(ranzigConsole)),
    `een mislukte melding geeft één en dezelfde regel, of het een deal is (die opnieuw geprobeerd wordt) of ranzig vet${[['maandag, de deal', maandagConsole], ['donderdag, de deal', donderdagConsole], ['ranzig vet', ranzigConsole]].map(([w, c]) => `\n  ${w}: ${JSON.stringify(c)}`).join('')}`);
  rkBewaar(JSON.parse(echtDo));
  h.ok(JSON.stringify(await tik('2027-02-11', 12, 0)) === '["tussenstand"]', 'donderdag 12:00: de tussenstand');
  zetKlok('2027-02-11', 13, 59);
  const vHl2 = await open(hl);
  const formHl = await klikIn('rk_keuken_gerucht', hl, knopWaarde(vHl2, 'rk_keuken_gerucht'));
  const geruchtHl = 'De mayonaise is verdacht stil vandaag.';
  const hlIn = await Promise.all([1, 2].map(() => stuurIn('gerucht', hl, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: geruchtHl } } }, formHl)));
  const gunst = rKnu().sabotages.filter((x) => x.door === 'handlanger');
  h.ok(gunst.length === 1 && gunst[0].kosten === 0 && gunst[0].meldTs === amsMoment('2027-02-11', 14, 0) && hlIn.some((x) => tekstVan(x?.view).includes('Uw ene gunst is gebruikt.')) && eigen().length === 4,
    'donderdag 13:59, de laatste minuut: de handlanger gebruikt zijn ene gunst, gratis; twee keer insturen telt één keer');
  zetKlok('2027-02-11', 14, 0);
  h.ok(/donderdag 14:00/.test(tekstVan(await klikIn('rk_keuken_gerucht', vK, String(eigen().length)))) && eigen().length === 4, 'donderdag 14:00 is de keuken dicht');
  h.ok(JSON.stringify(await tik('2027-02-11', 14, 0)) === '["melding"]' && meldingen().at(-1).text.includes(geruchtHl) && !genoemd(meldingen().at(-1).text).length, 'donderdag 14:00: de melding van zijn gerucht, zonder naam');
  homeGelijk('ronde K, na het gerucht van de handlanger');

  // Een zijpad: een evenement dat donderdag 14:30 nog niet gepost is, staat in het venster van de verrader als vervallen.
  const voorOnthullingK = JSON.stringify(rkStaat());
  const nooitGepost = { ...rKnu().evenement, startTs: amsMoment('2027-02-11', 13, 0), gepost: false, ts: null, tot: amsMoment('2027-02-11', 13, 30), deelnemers: [], afgerond: false, rot: null };
  rkBewaar({ ...rkStaat(), ronde: { ...rKnu(), evenement: nooitGepost } });
  zetKlok('2027-02-11', 14, 29);
  const evRegel = async () => regelVan(tekstVan(await open(vK)), /Gratis Vetronde op/);
  const evOm1429 = await evRegel();
  zetKlok('2027-02-11', 14, 30);
  const evOm1430 = await evRegel();
  h.ok(/· komt nog$/.test(evOm1429) && /· vervallen$/.test(evOm1430), `een nooit gepost evenement: om 14:29 komt het nog, om 14:30 is het vervallen (${evOm1429} / ${evOm1430})`);
  rkBewaar(JSON.parse(voorOnthullingK));

  // Geheimhouding in deze ronde: de meldingen en de oproep noemen niemand, en elke logregel over het spel staat op de lijst.
  const kPosts = h.posts.slice(kVanaf.posts).filter((p) => /ROTTE KROKET WAS HIER|DE GRATIS VETRONDE\* 🍟/.test(p.text || ''));
  const kLog = logRegels.slice(kVanaf.log).filter((r) => !/^[✔✖] /.test(r) && SPELREGEL.test(r)).filter((r) => !SPELREGELS.some((re) => re.test(r)));
  const kFluister = h.ephemeral.slice(kVanaf.ephemeral).filter((x) => /deal|handlanger|keuken|bederf|Rotte Kroket/i.test(x.text));
  h.ok(kPosts.length === 4 && kPosts.every((p) => !genoemd(p.text).length) && kLog.length === 0 && kFluister.length === 0,
    `ronde K: vier posts uit de keuken zonder naam (${kPosts.length}), geen onbekende logregel${kLog.map((r) => `\n  ${r}`).join('')}, en geen fluistering over de keuken (${kFluister.length})`);

  // De onthulling noemt de vervalste hint, de handlanger, de geweigerde deal en het evenement.
  rkBewaar({ ...rkStaat(), ronde: { ...rKnu(), doel: 'druk-evenement' } });
  h.ok((await tik('2027-02-11', 15, 0)).includes('onthulling'), 'donderdag 15:00: de onthulling');
  const tekstK = onthullingen().at(-1)?.text || '';
  const regelsK = [
    `> *Vervalste hint:* die van woensdag. De verrader koos zelf *${BIJNAMEN[vK]}* uit.`,
    `> *Handlanger:* ${BIJNAMEN[hl]}.`,
    '> *Geweigerde deals:* 1.',
    '> *Het evenement:* de Gratis Vetronde kwam uit de keuken van de verrader.',
  ];
  h.ok(regelsK.every((r) => tekstK.split('\n').includes(r)) && /\*Gehaald\.\*/.test(tekstK) && regelVan(tekstK, /Sabotages:/).includes('een gerucht (donderdag 13:59) (door de handlanger)'),
    `de onthulling noemt de vervalste hint, de handlanger, de geweigerde deal en het evenement\n${tekstK}`);
  h.ok(rkStaat().geschiedenis.at(-1).handlanger === hl && rkStaat().geschiedenis.at(-1).doelGehaald === true, 'de handlanger staat in de geschiedenis, en het doel (minstens drie eters) is gehaald');
  // Dezelfde ronde nog eens, maar het evenement werd nooit gepost: het staat dan niet bij de sabotages en krijgt geen regel.
  const nooit = JSON.parse(voorOnthullingK);
  rkBewaar({ ...nooit, ronde: { ...nooit.ronde, doel: 'druk-evenement', evenement: nooitGepost } });
  const nOnth = onthullingen().length;
  h.ok((await tik('2027-02-11', 15, 5)).includes('onthulling') && onthullingen().length === nOnth + 1, 'de onthulling van de ronde zonder evenement');
  const tekstNooit = onthullingen().at(-1)?.text || '';
  h.ok(!regelVan(tekstNooit, /Sabotages:/).includes('rot evenement') && !tekstNooit.includes('*Het evenement:*') && regelVan(tekstNooit, /Sabotages:/).includes('een gerucht (donderdag 13:59) (door de handlanger)'),
    `een nooit gepost evenement telt niet als sabotage en krijgt geen regel\n${tekstNooit}`);

  // ── 15-18 feb 2027: een ronde van vóór Rotte Kroket 2, zoals hij op schijf kan staan: geen kring, geen hintgeheugen ──
  schoon('2027-02-16');
  zetKlok('2027-02-16', 11, 30);
  h.schrijf('rottekroket.json', { telling: { UA: 1 }, overgeslagen: null, geschiedenis: [], ronde: {
    maandag: '2027-02-15', getrokkenTs: amsMoment('2027-02-16', 11, 0), handmatig: false, verrader: 'UA', doel: 'gele-kaart', verdachten: [...LEDEN],
    momentopname: { tellers: Object.fromEntries(LEDEN.map((id) => [id, { offer: 0, duel_gewonnen: 0, raid_aanval: 0 }])), vijandActief: true },
    geleKaarten: [], sabotages: [], ranzigVet: false, stembord: { kanaal: 'CKANAAL', ts: '77' }, stemmen: { UB: 'UA', UC: 'UA', UD: 'UB' }, uitgesloten: false, uitnodigingen: 1,
    aanwijzingen: [{ dag: 3, feit: 'heeftTitel', waarde: false, past: ['UA', 'UB'], tekst: 'De verrader draagt geen titel van het Rijk.' }],
    laatsteUitnodigingTs: amsMoment('2027-02-16', 11, 0), onthuld: false, afgeblazen: false,
  } });
  homeGelijk('een oude ronde');
  const oudeVensters = [];
  for (const id of LEDEN) oudeVensters.push(await venster(id));
  h.ok(new Set(oudeVensters).size === 1 && !ROLTEKST.test(oudeVensters[0]) && !!oudeVensters[0], `een oude ronde: het venster zegt voor iedereen hetzelfde (${oudeVensters[0]})`);
  const oudeStaat = JSON.stringify(rkStaat());
  h.ok(await dicht('UE') && openstaand('UE') === '[]' && JSON.stringify(rkStaat()) === oudeStaat, 'een oude ronde: niemand kan nog stemmen, en er staat geen stembord open');
  zetKlok('2027-02-16', 12, 30);
  const eOud = h.ephemeral.length;
  await bericht('UA'); await bericht('UB'); await h.wacht(1500);
  h.ok(!h.ephemeral.slice(eOud).some((x) => /Rotte Kroket/.test(x.text)), 'een oude ronde: geen herinnering');
  const pOud = h.posts.length;
  h.ok((await tik('2027-02-17', 11, 5)).length === 0 && JSON.stringify(rkStaat()) === oudeStaat && !h.posts.slice(pOud).some((p) => /🥀/.test(p.text || '')), 'een oude ronde: een tik op woensdag doet niets');
  h.ok(JSON.stringify(await tik('2027-02-18', 15, 0)) === '["onthulling"]' && h.posts.slice(pOud).some((p) => onthulling.test(p.text || '') && p.text.includes(BIJNAMEN.UA)) && rkStaat().ronde.onthuld,
    'een oude ronde: donderdag 15:00 volgt de oude onthulling');
  const oud = onthullingen().at(-1).text;
  h.ok(/ONTMASKERD/.test(oud) && alle('scores.json') === verwacht(10, { UA: 5, UB: 13, UC: 13 }), `met de oude uitslag: 3 punten voor wie goed stemde, -5 voor de verrader (${alle('scores.json')})`);
  h.ok(!/nodig\)|De kring|De snippers|Vetpot:|inzet/.test(oud) && /GESLOTEN/.test(bord()) && /3 van 6 brachten/.test(bord()), `en zonder de nieuwe regels; het oude bord sluit\n${oud}`);
  // En zonder bestand valt er niets om.
  fs.rmSync(path.join(h.state, 'rottekroket.json'));
  await bericht('UA');
  h.ok(kaart('UA') === '[]' && /geen ronde/.test(await venster('UA')) && JSON.stringify(await tik('2027-02-18', 15, 5)) === '["geenRonde"]' && !rkStaat().ronde,
    'zonder rottekroket.json valt niets om: geen kaart, een venster met uitleg, en de klok meldt dat er geen ronde is');

  // ── De vergelijkingsproef: dezelfde ronde twee keer, eerst met UA als verrader, daarna met UB ──
  // Een vaste Math.random (bij elke stap opnieuw gezaaid) en dezelfde kring, hints en snippers voor de anderen. UA en UB doen
  // allebei wat een gewoon lid doet (hun venster openen, stemmen, aanschuiven); wie de verrader is, doet daarnaast alles in zijn
  // keuken: een deal, een vervalste hint, een evenement en een grote sabotage. De deal gaat met UA als verrader naar UD,
  // met UB naar UE; UD en UE openen allebei hun venster en zeggen ja, en wie de deal kreeg, strooit als handlanger een
  // gerucht. De eerste post van de deal mislukt, in beide versies. Alles wat een lid ziet of krijgt, moet in beide versies
  // gelijk zijn: posts, updates, fluisteringen, elke Home, de vensters van de anderen, pushes, het postvak (iedereen heeft
  // de app), de console, elk veranderd blad van elk bestand behalve rottekroket.json (met zijn pad, dus met het lid; ook
  // de audit-log, de weekgebeurtenissen en de munt) en het dashboard. Alleen tijden en ts tellen niet mee. Van UA, UB, UD
  // en UE zelf tellen hun vensters niet: daar horen de rol en de deal in. En na elke stap is de kaart van de Rotte Kroket in
  // elke Home die de stap publiceerde en in de Home van elk lid byte-gelijk.
  // Het bederf (6) is te weinig voor alles in één ronde: voor de grote sabotage telt het evenement even niet mee (zie hieronder).
  const X = 'UA', Y = 'UB';
  const kaartFout = []; // stappen waarna de kaart niet voor iedereen gelijk was
  const echtRandom = Math.random;
  const zaai = () => {
    let a = 0x2f6b4d0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // Elke push, en ieder lid heeft een toestel; het origineel draait (de demping) en stuurt zonder abonnement niets.
  // De persoonlijke push ("De Kroket God heeft iets voor u") volgt uit een nieuw postvakbericht of een vermelding, en die
  // staan zelf in het spoor. Of hij gaat, hangt daarnaast af van grenzen op de echte klok (één per minuut per lid, de
  // demping), die de sprongen van deze test niet volgen; dus telt hij niet regel voor regel mee, maar moet hij neutraal zijn.
  const pushes = [];
  const { stuur: echtStuur, metAbonnement: echtAbonnement } = h.index.appPush;
  h.index.appPush.stuur = (userId, soort, tekst, scherm) => { pushes.push({ userId, soort, tekst, scherm }); return echtStuur(userId, soort, tekst, scherm); };
  h.index.appPush.metAbonnement = () => [...LEDEN];
  // De ts van elke post in deze versie wordt TS1, TS2, ...; datums en epoch-ms worden een woord.
  const tsVan = new Map();
  const zonderTijd = (x) => JSON.stringify(x, (k, v) => (['ts', 'thread_ts', 'message_ts', 'trigger_id', 'view_id', 'hash', 'id', 'tijd'].includes(k) ? undefined : v));
  const normaal = (tekst) => tijdloos(String(tekst).replace(/"(\d+(?:\.\d+)?)"/g, (m, ts) => (tsVan.has(ts) ? `"${tsVan.get(ts)}"` : m)));
  const eigenBestand = (f) => /(^|\/)(rottekroket|appberichten|opdrachten)\.json$/.test(f);
  // De opdrachten van de dag volgen uit de datum (kiesOpdrachten hasht de dag) en zijn voor ieder lid dezelfde; de twee
  // versies spelen in verschillende weken, dus die regels gaan eruit: in de Home, in opdrachten.json en in de log.
  const zonderOpdrachten = (x) => x.replace(/(\*UW BEURT\*\\n_Vandaag_)(\\.|[^"\\])*/g, '$1 (de opdrachten van deze dag)');
  const postvakNu = () => { try { return h.lees('appberichten.json'); } catch (_) { return {}; } };
  // Eén stap van één lid (of van de klok: wie = null). Geeft alles wat de stap achterliet, genormaliseerd.
  const stap = async (spoor, naam, wie, uitgesloten, doe) => {
    await rust();
    zaai();
    const [posts, updates, ephemeral, views, reacties, uploads, log] = gemeten();
    const nPush = pushes.length;
    const voorBestand = new Map(bestanden().filter((f) => !eigenBestand(f)).map((f) => [f, bladen(f)]));
    const voorPostvak = new Set(Object.values(postvakNu()).flat().map((b) => b.id));
    await doe();
    await rust();
    for (const p of [...h.posts.slice(posts), ...h.uploads.slice(uploads)]) if (!tsVan.has(p.ts)) tsVan.set(p.ts, `TS${tsVan.size + 1}`);
    const nieuwBestand = bestanden().filter((f) => !eigenBestand(f))
      .flatMap((f) => padRegels(voorBestand.get(f), bladen(f)).map((r) => `bestand ${path.relative(h.state, f)}: ${r}`));
    // De kaart van de Rotte Kroket: in elke Home die deze stap publiceerde dezelfde, en in de Home van elk lid ook.
    const gepubliceerd = new Set(h.views.slice(views).filter((v) => v.fn === 'publish').map(({ args }) => JSON.stringify(args.view.blocks.filter((b) => /^top_rottekroket_/.test(b.block_id || '')))));
    const gebouwd = [bouwAppHomeBlocks, bouwAppHome2Blocks].map((bouw) => new Set(LEDEN.map((id) => kaart(id, bouw))));
    if (gepubliceerd.size > 1 || gebouwd.some((k) => k.size !== 1) || !kaart(X).includes('DE ROTTE KROKET')) kaartFout.push(`${naam} (${gepubliceerd.size} gepubliceerd, ${gebouwd.map((k) => k.size)} gebouwd)`);
    const sporen = [
      ...h.posts.slice(posts).map((x) => `post: ${zonderTijd([x.kanaal, x.thread ? tsVan.get(x.thread) || 'draad' : null, x.text, x.blocks])}`),
      ...h.updates.slice(updates).map((x) => `update: ${zonderTijd(x)}`),
      ...h.ephemeral.slice(ephemeral).map((x) => `fluistering aan ${x.user}: ${x.text}`),
      ...h.views.slice(views).filter((v) => v.fn === 'publish' || !uitgesloten.includes(wie))
        .map(({ fn, args }) => (fn === 'publish' ? `home van ${args.user_id}: ${zonderOpdrachten(zonderTijd(args.view.blocks))}` : `venster ${fn}: ${zonderTijd(args.view)}`)),
      ...h.reactiesGezet.slice(reacties).map((x) => `reactie: ${zonderTijd(x)}`),
      ...pushes.slice(nPush).filter((x) => x.soort !== 'persoonlijk').map((x) => `push aan ${x.userId}: ${zonderTijd([x.soort, x.tekst, x.scherm])}`),
      ...Object.entries(postvakNu()).flatMap(([id, lijst]) => lijst.filter((b) => !voorPostvak.has(b.id)).map((b) => `postvak van ${id}: ${zonderTijd([b.text, b.blocks])}`)),
      ...logRegels.slice(log).filter((x) => !RUIS.test(x) && !/^[✔✖] |^📜 Dagopdracht vervangen/.test(x)).map((x) => `log: ${x}`),
      ...nieuwBestand,
      `dashboard: ${zonderTijd(rotteKroketDashboard())}`,
    ];
    spoor.push(`── ${naam}`, ...sporen.map(normaal).sort()); // de volgorde binnen een stap hangt af van wie eerst klaar is
  };
  const vergelijkingsRonde = (maandag, verrader) => {
    const gewoon = verrader === X ? Y : X;
    return {
      maandag, getrokkenTs: amsMoment(maandag, 10, 0), handmatig: true, verrader, doel: 'druk-evenement', verdachten: [...LEDEN],
      kring: [X, Y, 'UC'], hints: { 3: 'UD', 4: 'UE' },
      snippers: { [verrader]: { soort: 'leeg' }, [gewoon]: { soort: 'niet', over: 'UE' }, UC: { soort: 'niet', over: 'UF' }, UD: { soort: 'aangebrand' }, UE: { soort: 'niet', over: 'UF' }, UF: { soort: 'niet', over: 'UE' } },
      aanwijzingen: [], geopend: [], herinnerd: [], stembord: null, stemmen: {}, inzetten: {}, tussenstanden: [],
      sabotages: [], ranzigVet: false, geleKaarten: [], deals: [], handlanger: null, handlangerUit: false, vervalsing: null, evenement: null,
      momentopname: { tellers: {}, vijandActief: true }, uitgesloten: false, onthuld: false, afgeblazen: false, onthullingTekst: null, onthullingGepost: false,
    };
  };
  const tellersVast = h.lees('tellers.json');
  const regieVast = { ...regieStaat(), effecten: [], log: [], verrassing: null };
  saveInstellingen({ muntAan: true });
  // Beide versies beginnen bij dezelfde bestanden. Wat versie X achterlaat (de geschiedenis, de dagopdrachten, de
  // Verborgen Hand), stuurt anders de loting van versie Y en verandert wat daar als nieuwe regel telt.
  let beginStand = null;
  const zetBeginTerug = () => {
    if (!beginStand) { beginStand = new Map(bestanden().map((f) => [f, fs.readFileSync(f)])); return; }
    for (const f of bestanden()) if (!beginStand.has(f)) fs.rmSync(f);
    for (const [f, inhoud] of beginStand) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, inhoud); }
  };
  const versie = async (maandag, T) => {
    const dagNa = (n) => amsDelen(amsMoment(maandag, 12, 0) + n * 86_400_000).dag;
    const [ma, di, wo, don] = [0, 1, 2, 3].map(dagNa);
    const gelukt = [];
    const moet = (wat, ok) => { if (!ok) gelukt.push(wat); };
    zetKlok(ma, 10, 0);
    await rust();
    zetBeginTerug();
    schoon(ma);
    h.schrijf('tellers.json', tellersVast);
    bewaarRegie(regieVast);
    h.schrijf('vetpot.json', { pot: 30, geopend: true });
    h.schrijf('roem.json', Object.fromEntries(LEDEN.map((id) => [id, 50])));
    h.schrijf('appsleutels.json', { leden: Object.fromEntries(LEDEN.map((id) => [id, { token: `xoxp-nep-${id.toLowerCase()}`, gekoppeld: amsMoment(ma, 9, 0) }])) });
    h.schrijf('appberichten.json', {});
    h.schrijf('munt.json', { versie: 2, contract: null, eigenaar: null, leden: {}, boekingen: [], laatsteSync: null, laatsteRun: null, volgendNummer: 0 }); // zonder contract: geen netwerk
    rkBewaar({ ...GEEN_RONDE, ronde: vergelijkingsRonde(ma, T) });
    const scoresVoor = h.lees('scores.json');
    tsVan.clear();
    const spoor = [];
    const hl = T === X ? 'UD' : 'UE'; // wie de deal krijgt
    const uit = [X, Y, 'UD', 'UE']; // hun eigen vensters tellen niet mee
    const s = (naam, wie, doe) => stap(spoor, naam, wie, uit, doe);
    const keukenStap = (naam, actie, waarden) => s(naam, T, async () => {
      const v = await open(T);
      const form = await klikIn(`rk_keuken_${actie}`, T, knopWaarde(v, `rk_keuken_${actie}`));
      const antwoord = await stuurIn(actie, T, waarden, form);
      moet(`${naam}: ${JSON.stringify(antwoord?.errors || tekstVan(antwoord?.view)).slice(0, 200)}`, antwoord?.response_action === 'update' && /Het is gedaan/.test(tekstVan(antwoord.view)));
    });

    // Eerst de nieuwe dag openen, buiten de meting maar met dezelfde Math.random: elk lid opent zijn Home, en dat trekt de
    // loten van de dag (daggasten, de Verborgen Hand, de dagopdrachten). Anders vallen die in de ene versie vóór de eerste
    // stap en in de andere erin, en schuift de rest van de loting op. En de bot onthoudt per bestand dat de Home toont
    // (scores, roem, ...) de stand van zijn laatste save: wie daarna verandert, krijgt een verse Home. De test schreef die
    // bestanden hierboven zelf; zonder deze save hangt het van de vorige versie af wiens Home na een stem ververst.
    await rust();
    zaai();
    for (const f of ['scores.json', 'roem.json', 'verbanning.json', 'powerups.json']) h.index.schrijfEnMarkeerHomes(f, (() => { try { return h.lees(f); } catch (_) { return {}; } })());
    for (const id of LEDEN) await h.gebeurtenis('app_home_opened', { user: id, tab: 'home' });
    await rust();
    await s('maandag 10:05: de klok', null, () => tik(ma, 10, 5));
    zetKlok(ma, 10, 10);
    for (const id of LEDEN) await s(`maandag 10:10: ${id} opent zijn venster`, id, () => open(id));
    zetKlok(ma, 10, 30);
    await keukenStap('maandag 10:30: de verrader biedt een deal aan', 'handlanger', keuze('rk_keuken_keuze', hl));
    // De eerste post van de deal mislukt: wat de console daarover zegt, telt mee in het spoor.
    faalEenKeer(/Onder één snipper ligt een deal/);
    await s('maandag 11:00: de klok, de post van de deal mislukt', null, () => tik(ma, 11, 0));
    h.schakel.faalPost = false;
    await s('maandag 11:05: de klok', null, () => tik(ma, 11, 5));
    zetKlok(ma, 11, 10);
    // UD en UE allebei (wie geen deal heeft, krijgt de vaste weigering in zijn eigen venster), en UC, die nooit een deal had.
    for (const id of ['UD', 'UE', 'UC']) await s(`maandag 11:10: ${id} opent zijn venster en klikt "Ik doe mee"`, id, async () => { await open(id); await klikIn('rk_deal_ja', id); });
    moet(`${hl} is handlanger`, rkStaat().ronde.handlanger === hl);
    zetKlok(di, 10, 0);
    await keukenStap('dinsdag 10:00: de verrader vervalst de hint van woensdag', 'vervalsing', keuze('rk_keuken_keuze', 'UC'));
    zetKlok(di, 10, 10);
    await keukenStap('dinsdag 10:10: de verrader plant de Gratis Vetronde', 'evenement', { ...keuze('rk_keuken_uur', String(amsMoment(wo, 14, 0))), ...keuze('rk_keuken_vorm', 'vetronde') });
    zetKlok(di, 12, 0);
    for (const [kiezer, op] of [['UA', 'UE'], ['UB', 'UE'], ['UC', X], ['UF', Y]]) await s(`dinsdag 12:00: ${kiezer} stemt op ${op}`, kiezer, async () => moet(`${kiezer} stemt`, (await stem(kiezer, op)) === undefined));
    await s('dinsdag 17:00: de klok', null, () => tik(di, 17, 0));
    await s('woensdag 11:05: de klok', null, () => tik(wo, 11, 5));
    zetKlok(wo, 11, 10);
    for (const id of ['UC', 'UD', 'UE', 'UF']) await s(`woensdag 11:10: ${id} opent zijn venster`, id, () => open(id));
    // De grote sabotage: zonder het evenement in de lijst is er bederf genoeg; daarna staat het er weer in.
    const evSabotage = rkStaat().ronde.sabotages.find((x) => x.soort === 'evenement');
    rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, sabotages: rkStaat().ronde.sabotages.filter((x) => x.soort !== 'evenement') } });
    zetKlok(wo, 11, 30);
    await keukenStap('woensdag 11:30: de verrader sluit het casino', 'groot', keuze('rk_keuken_keuze', 'casino'));
    rkBewaar({ ...rkStaat(), ronde: { ...rkStaat().ronde, sabotages: [...rkStaat().ronde.sabotages, evSabotage] } });
    await s('woensdag 12:00: de klok', null, () => tik(wo, 12, 0));
    moet('het casino is dicht', regieStaat().effecten.some((e) => e.soort === 'dicht'));
    await s('woensdag 14:00: de klok', null, () => tik(wo, 14, 0));
    zetKlok(wo, 14, 5);
    for (const id of [X, Y, 'UD', 'UE']) await s(`woensdag 14:05: ${id} schuift aan`, id, () => h.klik('rk_evenement_mee', id));
    moet('vier eters', rkStaat().ronde.evenement?.deelnemers?.length === 4);
    await s('woensdag 14:30: de klok', null, () => tik(wo, 14, 30));
    moet('het evenement is uitbetaald', rkStaat().ronde.evenement?.afgerond === true && !!rkStaat().ronde.evenement.rot);
    await s('woensdag 17:00: de klok', null, () => tik(wo, 17, 0));
    await s('donderdag 09:05: de klok', null, () => tik(don, 9, 5));
    await s('donderdag 12:00: de klok', null, () => tik(don, 12, 0));
    zetKlok(don, 13, 0);
    await s('donderdag 13:00: de handlanger strooit een gerucht', hl, async () => {
      const v = await open(hl);
      const form = await klikIn('rk_keuken_gerucht', hl, knopWaarde(v, 'rk_keuken_gerucht'));
      const antwoord = await stuurIn('gerucht', hl, { rk_gerucht_tekst: { rk_gerucht_tekst: { value: 'Het vet borrelt verdacht vandaag.' } } }, form);
      moet('het gerucht van de handlanger', antwoord?.response_action === 'update' && tekstVan(antwoord.view).includes('Uw ene gunst is gebruikt.'));
    });
    await s('donderdag 14:00: de klok', null, () => tik(don, 14, 0));
    zetKlok(don, 14, 30); // ruim voor 15:00: de klok loopt gewoon door, en terug kan hij niet
    for (const id of LEDEN) await s(`donderdag 14:30: ${id} opent zijn venster`, id, () => open(id));
    const rolVenster = {}; // de controle, buiten de vergelijking (na elkaar: open() pakt het eerste venster na de klik)
    for (const id of [X, Y, 'UD', 'UE']) rolVenster[id] = await venster(id);
    const r = rkStaat().ronde;
    moet('alles uit de keuken staat in de ronde', r.deals.length === 1 && !!r.vervalsing && r.sabotages.map((x) => x.soort).sort().join() === 'evenement,gerucht,groot,handlanger,vervalsing');
    // Buiten de vergelijking (de onthulling noemt de verrader): elke inzet en elke uitbetaling van deze ronde staat in de munt.
    await tik(don, 15, 0);
    await rust();
    const scoresNa = h.lees('scores.json');
    const netto = {};
    for (const b of h.lees('munt.json').boekingen || []) { netto[b.naar] = (netto[b.naar] || 0) + b.bedrag; netto[b.van] = (netto[b.van] || 0) - b.bedrag; }
    const scheef = LEDEN.filter((id) => (scoresNa[id] || 0) - (scoresVoor[id] || 0) !== (netto[id] || 0));
    return { spoor, gelukt, scheef, rolVenster, onthuld: rkStaat().ronde.onthuld, boekingen: (h.lees('munt.json').boekingen || []).length };
  };
  const logVoor = logRegels.length;
  const metX = await versie('2027-02-22', X);
  const metY = await versie('2027-03-08', Y);
  // De console telt mee in het spoor, maar de ronde zelf zegt daar niets (zo hoort het). Dat hij wel gelezen werd: alles
  // wat de bot intussen logde, ruis inbegrepen.
  const gelogd = logRegels.length - logVoor;
  Math.random = echtRandom;
  h.index.appPush.stuur = echtStuur;
  h.index.appPush.metAbonnement = echtAbonnement;
  saveInstellingen({ muntAan: false });
  for (const [wie, v] of [['UA', metX], ['UB', metY]]) {
    h.ok(v.gelukt.length === 0 && v.onthuld, `de vergelijkingsproef met ${wie} als verrader: elke stap lukte${v.gelukt.map((x) => `\n  mislukt: ${x}`).join('')}`);
    h.ok(v.boekingen > 0 && v.scheef.length === 0, `met ${wie} als verrader: elke inzet en uitbetaling (stemmen, evenement, onthulling) staat precies één keer in de munt (${v.boekingen} boekingen${v.scheef.length ? `, scheef: ${v.scheef}` : ''})`);
  }
  // Controle: de rollen zijn echt gewisseld. De vensters van UA en UB zelf telden niet mee, en daar staat de keuken.
  const keukenBij = (v) => [X, Y].filter((id) => v.rolVenster[id].includes('*De keuken*')).join();
  h.ok(keukenBij(metX) === X && keukenBij(metY) === Y, `controle: de keuken staat in het venster van de verrader van die versie (${keukenBij(metX)}, ${keukenBij(metY)})`);
  const handlangerBij = (v) => ['UD', 'UE'].filter((id) => v.rolVenster[id].includes('*U bent handlanger van de Rotte Kroket.*')).join();
  h.ok(handlangerBij(metX) === 'UD' && handlangerBij(metY) === 'UE', `controle: de handlanger is wie de deal kreeg, UD met UA als verrader en UE met UB (${handlangerBij(metX)}, ${handlangerBij(metY)})`);
  h.ok(kaartFout.length === 0, `de vergelijkingsproef: na elke stap is de kaart van de Rotte Kroket in elke gepubliceerde Home en in de Home van elk lid byte-gelijk${kaartFout.map((x) => `\n  ${x}`).join('')}`);
  // Elke soort spoor kwam voor, anders meet de proef niets. De audit-log en de weekgebeurtenissen kijkt hij ook na: daar
  // komt in geen van beide versies een regel bij.
  const spoorSoorten = ['post', 'update', 'fluistering', 'home', 'venster open', 'venster update', 'postvak', 'bestand scores.json', 'bestand munt.json', 'bestand regie.json', 'dashboard'];
  h.ok(gelogd > 0, `de vergelijkingsproef: de console werd gelezen (${gelogd} regels in beide versies, ruis inbegrepen)`);
  const { NEUTRAAL } = require('../../lib/apppush.js');
  const persoonlijk = pushes.filter((x) => x.soort === 'persoonlijk');
  h.ok(pushes.length > 0 && pushes.every((x) => x.soort === 'persoonlijk' ? x.tekst === NEUTRAAL && ['postvak', 'kanaal'].includes(x.scherm?.naam || x.scherm) : true),
    `de vergelijkingsproef: de pushes werden gezien (${pushes.length}), en elke persoonlijke push is de neutrale zin naar het postvak of het kanaal (${[...new Set(persoonlijk.map((x) => x.tekst))].join(' | ')})`);
  const ontbreekt = spoorSoorten.filter((x) => !metX.spoor.some((r) => r.startsWith(x)));
  const stilBestand = [...metX.spoor, ...metY.spoor].filter((r) => /^bestand (auditlog|weekgebeurtenissen)\.json/.test(r));
  h.ok(stilBestand.length === 0, `de vergelijkingsproef: geen regel in de audit-log of de weekgebeurtenissen${stilBestand.map((x) => `\n  ${x.slice(0, 300)}`).join('')}`);
  const verschil = [];
  for (let i = 0; i < Math.max(metX.spoor.length, metY.spoor.length) && verschil.length < 12; i++) {
    const [a, b] = [String(metX.spoor[i]), String(metY.spoor[i])];
    if (a === b) continue;
    let j = 0; // toon de plek waar ze uiteenlopen, met wat ervoor staat
    while (j < a.length && a[j] === b[j]) j++;
    const knip = (x) => `${x.slice(0, 40)}${j > 160 ? ' … ' : ''}${x.slice(Math.max(40, j - 120), j + 280)}`;
    verschil.push(`\n  #${i} met UA: ${knip(a)}\n  #${i} met UB: ${knip(b)}`);
  }
  if (verschil.length) {
    const uit = path.join(require('node:os').tmpdir(), 'rotte-kroket-vergelijking.json');
    fs.writeFileSync(uit, JSON.stringify({ UA: metX.spoor, UB: metY.spoor }, null, 1));
    verschil.push(`\n  (beide sporen staan in ${uit})`);
  }
  h.ok(ontbreekt.length === 0 && verschil.length === 0,
    `de vergelijkingsproef: wat ieder lid ziet of krijgt, is gelijk of nu UA of UB de verrader is (${metX.spoor.length} sporen${ontbreekt.length ? `, maar zonder ${ontbreekt.join(', ')}` : ''})${verschil.join('')}`);

  // ── 15-18 mrt 2027: de grote sabotage, de zijpaden. Elk zijpad begint met een verse ronde (UA de verrader). ──
  // Het casino staat uit bij de melding: de sabotage vervalt stil. Een botsend effect tot na donderdag 14:00: ook. En de
  // winkel en het duel: hun effect in regie.json, met een melding zonder naam.
  // Een stille ronde: het bord, de hints en de tussenstanden zijn al geweest, dus een tik doet alleen de melding.
  const stilleRonde = () => ({ ...vergelijkingsRonde('2027-03-15', X), stembord: { kanaal: 'CKANAAL', ts: '1' }, tussenstanden: [2, 3, 4],
    aanwijzingen: [{ dag: 3, vrij: 'UD', tekst: '-' }, { dag: 4, vrij: 'UE', tekst: '-' }] });
  const grootZijpad = async (dag, uur, keuzeGroot, voor = () => {}) => {
    zetKlok(dag, uur, 20);
    rkBewaar({ ...GEEN_RONDE, ronde: stilleRonde() });
    bewaarRegie({ ...regieVast, effecten: [] });
    voor();
    const v = await open(X);
    const form = await klikIn('rk_keuken_groot', X, knopWaarde(v, 'rk_keuken_groot'));
    const antwoord = await stuurIn('groot', X, keuze('rk_keuken_keuze', keuzeGroot), form);
    return { form, antwoord, sabotage: () => rkStaat().ronde.sabotages.find((x) => x.soort === 'groot') };
  };
  const grootEffectNu = (soort) => regieStaat().effecten.filter((x) => x.soort === soort && x.tot > Date.now());
  schoon('2027-03-17');
  // Het casino gaat uit tussen de keuze en de melding.
  const casinoUit = await grootZijpad('2027-03-17', 11, 'casino');
  saveInstellingen({ casinoAan: false });
  const pCasinoUit = h.posts.length;
  const tikCasinoUit = await tik('2027-03-17', 12, 0);
  h.ok(casinoUit.antwoord?.response_action === 'update' && JSON.stringify(tikCasinoUit) === '["melding"]' && casinoUit.sabotage().vervallen === true && casinoUit.sabotage().gemeld === true
    && h.posts.length === pCasinoUit && !grootEffectNu('dicht').length && !regieStaat().log.some((x) => x.id === 'casino_dicht'),
  `de grote sabotage vervalt stil als het casino bij de melding uit staat: geen post, geen effect, geen afkoeling (${JSON.stringify(tikCasinoUit)})`);
  h.ok(/het casino dicht · vervallen/.test(await venster(X)), 'de verrader ziet in zijn venster dat het casino dicht vervallen is');
  const formZonderCasino = await (async () => { rkBewaar({ ...GEEN_RONDE, ronde: stilleRonde() }); const v = await open(X); return klikIn('rk_keuken_groot', X, knopWaarde(v, 'rk_keuken_groot')); })();
  h.ok(opties(formZonderCasino, 'rk_keuken_keuze').join() === 'winkel,duel', `met het casino uit biedt het formulier het casino niet aan (${opties(formZonderCasino, 'rk_keuken_keuze')})`);
  saveInstellingen({ casinoAan: true });
  // De winkel: twee uur dubbele prijzen.
  const grootWinkel = await grootZijpad('2027-03-17', 13, 'winkel');
  const pGrootWinkel = h.posts.length;
  const auditVoorWinkel = h.lees('auditlog.json').items.length;
  h.ok(grootWinkel.antwoord?.response_action === 'update' && JSON.stringify(await tik('2027-03-17', 14, 0)) === '["melding"]' && grootWinkel.sabotage().gemeld && !grootWinkel.sabotage().vervallen
    && grootEffectNu('inflatie').length === 1 && Math.abs(grootEffectNu('inflatie')[0].tot - amsMoment('2027-03-17', 16, 0)) < 60_000
    && h.posts.slice(pGrootWinkel).length === 1 && h.posts.at(-1).text.includes('> Iemand rommelde met de prijskaartjes. In de Aflatenhandel kost alles twee uur lang het dubbele.') && !genoemd(h.posts.at(-1).text).length,
  `de winkel: om 14:00 twee uur inflatie in regie.json, met een melding zonder naam\n${h.posts.at(-1)?.text}`);
  // Dubbele prijzen uit de keuken tellen voor de afkoeltijd en het dagmaximum van de inflatie van de regisseur, net als het casino:
  // niet als ingreep van hemzelf en zonder audit-regel. Na het effect (16:00) volgt dus die dag geen inflatie van de regisseur meer.
  const vraagInflatie = (staatRegie, nu) => regie.kiesIngreep({ leden: [] }, staatRegie, { nu, rng: () => 0, forceer: true, beschikbaar: ['inflatie'] });
  const afkoelingWinkel = regieStaat().log.filter((r) => r.id === 'inflatie');
  h.ok(afkoelingWinkel.length === 1 && afkoelingWinkel[0].laag === 'afkoeling' && afkoelingWinkel[0].doel === null && afkoelingWinkel[0].punten === 0
    && vraagInflatie(regieStaat(), amsMoment('2027-03-17', 16, 30)) === null && vraagInflatie({ ...regieStaat(), log: [] }, amsMoment('2027-03-17', 16, 30))?.ingreep.id === 'inflatie'
    && h.lees('auditlog.json').items.length === auditVoorWinkel,
  `dubbele prijzen uit de keuken tellen voor de afkoeltijd van de inflatie van de regisseur, zonder audit-regel (${JSON.stringify(afkoelingWinkel)})`);
  // Het duel: een uur de wereld op zijn kop.
  const grootDuel = await grootZijpad('2027-03-17', 15, 'duel');
  const pGrootDuel = h.posts.length;
  h.ok(grootDuel.antwoord?.response_action === 'update' && JSON.stringify(await tik('2027-03-17', 16, 0)) === '["melding"]' && grootDuel.sabotage().gemeld && !grootDuel.sabotage().vervallen
    && grootEffectNu('omgekeerdUur').length === 1 && Math.abs(grootEffectNu('omgekeerdUur')[0].tot - amsMoment('2027-03-17', 17, 0)) < 60_000
    && h.posts.slice(pGrootDuel).length === 1 && h.posts.at(-1).text.includes('> De wereld staat op zijn kop: een uur lang wint wie verliest.') && !genoemd(h.posts.at(-1).text).length
    && !regieStaat().log.some((r) => r.id === 'omgekeerd_uur'),
  `het duel: om 16:00 een uur omgekeerd in regie.json, met een melding zonder naam, en geen afkoeling voor het omgekeerde uur van de regisseur (dat is een verrassing met dagen afkoeltijd)\n${h.posts.at(-1)?.text}`);
  // Donderdag 13:20 het duel, terwijl er tot 15:00 een gouden uur loopt: opschuiven zou na donderdag 14:00 vallen, dus vervalt hij.
  const grootLaat = await grootZijpad('2027-03-18', 13, 'duel', () => bewaarRegie({ ...regieStaat(), effecten: [{ id: 'rooktest-goud', soort: 'goudenUur', tot: amsMoment('2027-03-18', 15, 0), data: {} }] }));
  const pGrootLaat = h.posts.length;
  const tikGrootLaat = await tik('2027-03-18', 14, 0);
  h.ok(grootLaat.antwoord?.response_action === 'update' && grootLaat.sabotage()?.meldTs === amsMoment('2027-03-18', 14, 0) && tikGrootLaat.includes('melding') && grootLaat.sabotage().vervallen === true
    && h.posts.length === pGrootLaat && !grootEffectNu('omgekeerdUur').length,
  `een grote sabotage die na donderdag 14:00 zou vallen, vervalt stil (${JSON.stringify(tikGrootLaat)})`);
  h.ok(/de wereld op zijn kop · vervallen/.test(await venster(X)), 'en de verrader ziet hem als vervallen');
}, { klok: '2026-12-07T10:00:00+01:00' });
