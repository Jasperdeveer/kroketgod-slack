// Rooktest: Kroketpunt (KROK), de kroketpunten als memecoin, met de echte index.js en het echte commando.
// - /kroketgod wallet toont het eigen saldo en adres; koppel en ontkoppel bewaren in munt.json, met een u-zin bij elke fout
//   (ongeldig, het adres van een ander lid, de botwallet, het contract), en een kleine-letteradres wordt checksum-vorm.
// - De stand voor De Tempel geeft een lid alleen zijn eigen munt. Het gekoppelde adres van een lid ziet een bondgenoot op de
//   kaart Overboeken (tab Ik, app/ik-tab.js); wie geen bondgenoot is (geen verbond of een ander verbond), ziet het
//   nergens, niet in de stand en niet op Ik.
// - Een synchronisatie zonder netwerk (de RPC wijst naar een dichte poort) mislukt netjes: scores onveranderd,
//   laatsteSync onveranderd, laatsteRun met de reden, en het dashboard toont dat.
// - De munt uit (instelling) of zonder contract: het commando zegt dat hij nog geslagen moet worden, zonder fout.
// - help, kroketprompts, de cron (05:10) en de back-up kennen de munt; de zaadzin staat nergens in uitvoer of logs.
// - Elke spelbetaling wordt een boeking in munt.json (Kroketpunt 2): zakgeld van de Kroket God, een casinoverlies naar
//   hem, en een paar (roof, duel, gunst, troon) als één boeking lid→lid met het echte bedrag. Per lid klopt de som van
//   de boekingen met het verschil in scores.json. Een volle rij laat de oudste vallen. KROK uit of geen versie 2: niets.
// - De munt-motor (Kroketpunt 2) met versie 2: elke ronde loopt via muntRonde. Zonder netwerk mislukt een ronde netjes
//   (scores en boekingen blijven), een tweede ronde tijdens de eerste geeft "bezig", dezelfde fout drie rondes op rij
//   zet laatsteRun.vast. De tik start geen ronde met KROK uit of zonder versie 2; muntVuil zet dan geen timer, en
//   muntSyncNu doet zonder versie 2 wat hij altijd deed. Een kasadres koppelen kan niet.
// - Op een nagebootste keten (lib/munt/evmketen.js, hieronder in plaats van maakKeten): koppelen maakt de munt vuil en
//   na de wachttijd draait een ronde; een overboeking uit MetaMask naar een bondgenoot of de kas verschuift de stand
//   zonder nieuwe boeking, met een push voor de ontvanger; naar een vreemd adres telt hij niet (push met de reden);
//   test-ETH gaat via de kraan met een nepsleutel, en die sleutel staat nergens in uitvoer of logs. De historie telt mee.
// - De verbondskas (Kroketpunt 2): zonder versie 2 één zin; een nieuw verbond heeft meteen een kas, een doel gaat als
//   push naar de bondgenoot, storten tot de prijs wisselt in (boeking kas → Kroket God, push, één kanaalregel) en geeft
//   de beloning: Verbondsschild (een vloek hecht niet en kost niets, de vijand slaat niet terug), Verbondskanon (wacht
//   zonder vijand, één schot per vijand, het Frituurkanon blijft hetzelfde), Verbondseer (zekere verbondszegen) en
//   Gouden Verbond (teken in de ranglijst tot maandag). Op pauze niets; een opgeheven kas gaat naar de Vetpot, en zijn
//   adres blijft geweigerd bij koppelen. De stand geeft kas en overboeken alleen met de eigen bondgenoten.
// - De Tempel, tab Ik, met de echte stand: de kaarten Overboeken (adressen met kopieerknop, vandaag nog x van 10, met een
//   botwallet de koppelmelding) en Verbondskas (saldo, doel met balk, Kies als doel, inleg, laatst); zonder verbond geen van
//   beide (Review Focus 5).
// De zaadzin is de openbaar bekende testzin; hij beheert niets van waarde.
// Draaien: `node scripts/rooktest/munt.js` (vanuit de repo-root).
'use strict';
const path = require('path');

const TESTZIN = 'test test test test test test test test test test test junk';
const CONTRACT = '0x' + 'C0'.repeat(20);

function voorStart({ schrijf }) {
  schrijf('instellingen.json', { weekendRust: false, stilModus: false, muntAan: true });
  const { getAddress } = require('ethers');
  const { adresDeriveerder } = require('../../lib/muntketen.js');
  // Versie 2 van het contract: pas dan bewaart het spel boekingen (stap 9).
  schrijf('munt.json', { contract: getAddress(CONTRACT.toLowerCase()), eigenaar: adresDeriveerder(TESTZIN).botAdres, volgendNummer: 0, leden: {}, laatsteSync: null, laatsteRun: null, versie: 2 });
}
// Een vaste klok: donderdag 11:00, na de inhaalslagen van 09:00. De opstart haalt dan de weekreset in en deelt het
// zakgeld van de week uit (de seed staat op 16 november), en het zakgeld is niet meer tegen roof beschermd.
const KLOK = '2026-12-17T11:00:00+01:00';

require('./harnas.js')(async (h) => {
  const repo = path.join(__dirname, '..', '..');
  const { getAddress } = require('ethers');
  const { adresDeriveerder } = require(path.join(repo, 'lib', 'muntketen.js'));
  const { backupBestanden } = require(path.join(repo, 'lib', 'backup.js'));
  const ledenAdres = adresDeriveerder(TESTZIN);
  const contract = getAddress(CONTRACT.toLowerCase());
  // De tab Ik van De Tempel zoals de app hem tekent (app/ik-tab.js), met de echte stand; kaartIn haalt één kaart eruit.
  const IkTab = require(path.join(repo, 'app', 'ik-tab.js'));
  const ikVan = (id) => IkTab.ikHtml(h.index.appStand(id), [], { acties: [] });
  const kaartIn = (html, label) => (new RegExp(`<section[^>]*aria-label="${label}"[\\s\\S]*?</section>`).exec(html) || [''])[0];
  const EIGEN = getAddress('0x52908400098527886e0f7030069857d2e4169ee7');
  const muntJson = () => h.lees('munt.json');

  let log = '';
  for (const k of ['log', 'warn', 'error', 'info']) {
    const orig = console[k];
    console[k] = (...a) => { const r = a.map((x) => (x && x.stack) || String(x)).join(' '); if (!/^[✔✖]/.test(r)) log += `${r}\n`; orig(...a); };
  }

  const opstartRij = muntJson().boekingen || []; // wat de opstart boekte (weekreset en zakgeld), voor stap 9
  const scores = { UA: 5, UB: 1, UC: 0, UD: 3, UE: 2, UF: 4 };
  h.schrijf('scores.json', scores);

  // ── 1. Het saldo en adres, en een nummer per lid ──
  let a = await h.commando('UA', 'wallet');
  h.ok(/Kroketpunt \(KROK\)/.test(a) && /nog niet op de blockchain/.test(a), `wallet: titel en "nog niet op de blockchain" (${a.slice(0, 120)})`);
  let m = muntJson();
  h.ok(Number.isInteger(m.leden.UA?.nummer) && Object.keys(m.leden).length === 6, `munt.json: elk lid een nummer (${Object.keys(m.leden).join(',')})`);
  const uaBot = ledenAdres(m.leden.UA.nummer);
  h.ok(a.includes('`' + uaBot + '`'), 'wallet: het eigen botadres als code');
  h.ok(a.includes(`${contract}?a=${uaBot}`), 'wallet: de link naar de verkenner');
  h.ok(/wallet koppel/.test(a), 'wallet: hoe u een eigen wallet koppelt');

  // ── 2. Koppelen, met elke weigering ──
  a = await h.commando('UA', `wallet koppel ${EIGEN.toLowerCase()}`);
  h.ok(/^Gekoppeld/.test(a) && a.includes(EIGEN), `koppel: bevestiging met het adres in checksum-vorm (${a.trim()})`);
  h.ok(muntJson().leden.UA.eigen === EIGEN, 'munt.json: het eigen adres in checksum-vorm');
  a = await h.commando('UB', `wallet koppel ${EIGEN}`);
  h.ok(/hoort al bij een ander lid/.test(a), `koppel: het adres van een ander lid geweigerd (${a.trim()})`);
  a = await h.commando('UB', 'wallet koppel hallo');
  h.ok(/geen geldig wallet-adres/.test(a), 'koppel: ongeldig adres geweigerd');
  a = await h.commando('UB', `wallet koppel ${ledenAdres.botAdres}`);
  h.ok(/wallet van de Kroket God zelf/.test(a), 'koppel: de botwallet van de Kroket God geweigerd');
  a = await h.commando('UB', `wallet koppel ${uaBot}`);
  h.ok(/botwallet van het genootschap/.test(a), 'koppel: de botwallet van een lid geweigerd');
  a = await h.commando('UB', `wallet koppel ${contract}`);
  h.ok(/contractadres van de munt/.test(a), 'koppel: het contract geweigerd');
  h.ok(muntJson().leden.UB.eigen === null, 'munt.json: UB heeft na alle weigeringen niets gekoppeld');
  a = await h.commando('UA', `Wallet koppel ${EIGEN}`);
  h.ok(/al aan u gekoppeld/.test(a), 'koppel: hetzelfde adres nog eens (met hoofdletter W)');

  // ── 3. Met een eigen wallet: de gegevens voor de wallet-app ──
  a = await h.commando('UA', 'wallet');
  for (const w of ['Base Sepolia', 'https://sepolia.base.org', '84532', contract, 'KROK']) h.ok(a.includes('`' + w + '`'), `wallet: gegeven ${w} als code`);
  h.ok(/nieuwe, aparte wallet/.test(a) && /wallet ontkoppel/.test(a), 'wallet: de tip en hoe u ontkoppelt');

  // ── 4. De stand voor De Tempel: alleen de eigen munt ──
  const sa = h.index.appStand('UA');
  h.ok(sa.munt && sa.munt.status === 'actief' && sa.munt.adres === EIGEN && sa.munt.eigen === true && sa.munt.gegevens.length === 8, 'stand UA: eigen munt met de acht gegevens');
  const sb = h.index.appStand('UB');
  h.ok(sb.munt.adres === ledenAdres(muntJson().leden.UB.nummer) && !JSON.stringify(sb).includes(EIGEN), 'stand UB (geen bondgenoot): eigen botadres, nergens het adres van UA');
  const ikUB4 = ikVan('UB');
  h.ok(ikUB4.includes(sb.munt.adres) && !ikUB4.includes(EIGEN) && !kaartIn(ikUB4, 'Overboeken') && !kaartIn(ikUB4, 'Verbondskas'),
    'Ik-tab UB (geen verbond): het eigen adres, nergens dat van UA, geen kaart Overboeken of Verbondskas');

  // ── 5. Ontkoppelen ──
  a = await h.commando('UA', 'wallet ontkoppel');
  h.ok(/^Ontkoppeld/.test(a) && muntJson().leden.UA.eigen === null, 'ontkoppel: terug naar de botwallet');
  a = await h.commando('UA', 'wallet ontkoppel');
  h.ok(/had geen eigen wallet/.test(a), 'ontkoppel: zonder koppeling een nette zin');
  a = await h.commando('UA', 'wallet weetikveel');
  h.ok(/Gebruik: `\/kroketgod wallet`/.test(a), 'onbekend subcommando: de gebruiksregel');

  // ── 6. Synchroniseren zonder netwerk: netjes mislukt ──
  // Een vuile wijziging (het koppelen hierboven) start na de wachttijd zelf een ronde; loopt die net, dan opnieuw.
  h.schrijf('munt.json', { ...muntJson(), laatsteRun: null });
  const voor = muntJson();
  let r;
  for (let i = 0; i < 40; i++) {
    r = await h.route('POST', '/api/actie', { headers: { authorization: 'Bearer nep' }, body: { actie: 'muntSync' } });
    if (!/al een synchronisatie/.test(r.data.bericht || '')) break;
    await h.wacht(50);
  }
  h.ok(r.status === 200 && /gestart/i.test(r.data.bericht || ''), `dashboard muntSync: gestart (${JSON.stringify(r.data)})`);
  for (let i = 0; i < 100 && !muntJson().laatsteRun; i++) await h.wacht(50);
  const na = muntJson();
  h.ok(na.laatsteRun && na.laatsteRun.status === 'fout' && typeof na.laatsteRun.reden === 'string', `laatsteRun: fout met reden (${JSON.stringify(na.laatsteRun)})`);
  h.ok(na.laatsteSync === voor.laatsteSync, 'laatsteSync onveranderd');
  h.ok(JSON.stringify(h.lees('scores.json')) === JSON.stringify(scores), 'scores onveranderd');
  const r401 = await h.route('POST', '/api/actie', { body: { actie: 'muntSync' } });
  h.ok(r401.status === 401, 'dashboard muntSync zonder token: 401');
  const stats = await h.index.bouwDashboardData();
  h.ok(stats.munt && stats.munt.contract === contract && stats.munt.botAdres === ledenAdres.botAdres && stats.munt.laatsteRun?.status === 'fout' && stats.munt.aan === true,
    `dashboard: de muntkaart (${JSON.stringify(stats.munt).slice(0, 200)})`);
  h.ok(stats.munt.eigenaarKlopt === true && stats.munt.zaadzin === true, 'dashboard: eigenaar klopt en er is een zaadzin (alleen ja/nee)');

  // ── 7. De munt uit, en zonder contract ──
  h.index.saveInstellingen({ muntAan: false });
  a = await h.commando('UA', 'wallet');
  h.ok(/nog niet geslagen/.test(a) && !/0x/.test(a), 'munt uit: nog niet geslagen, geen adres');
  a = await h.commando('UA', `wallet koppel ${EIGEN}`);
  h.ok(/nog niet geslagen/.test(a) && muntJson().leden.UA.eigen === null, 'munt uit: koppelen kan niet');
  h.ok(h.index.appStand('UA').munt.status === 'uit', 'stand: munt uit');
  h.index.saveInstellingen({ muntAan: true });
  h.schrijf('munt.json', { ...muntJson(), contract: null });
  a = await h.commando('UA', 'wallet');
  h.ok(/nog niet geslagen/.test(a), 'zonder contract: nog niet geslagen');
  const r2 = await h.index.voerDashboardActie('muntSync');
  h.ok(/geen zaadzin of nog geen contract/.test(r2), `zonder contract: het dashboard zegt waarom (${r2})`);

  // ── 8. Overal bekend ──
  const help = await h.commando('UA', 'help');
  h.ok(/\/kroketgod wallet koppel \[adres\]/.test(help), '/kroketgod help noemt wallet koppel');
  await h.commando('UA', 'kroketprompts');
  const prompts = JSON.stringify(h.antwoorden.at(-1));
  h.ok(/wallet koppel \[adres\]/.test(prompts) && /Kroketpunt \(KROK\)/.test(prompts), 'kroketprompts: de categorie Kroketpunt (KROK) met wallet koppel');
  h.ok(h.index.CRON_LABELS['10 5 * * *']?.label === 'Kroketpunt (KROK) op de blockchain', 'cron 05:10 met label');
  h.ok(h.index.geplandeCronMeta.some((c) => c.label === 'Kroketpunt (KROK) op de blockchain'), 'cron 05:10 is gepland');
  h.ok(backupBestanden().includes('munt.json'), 'munt.json zit in de back-up');

  // ── 9. Elke spelbetaling een boeking (Kroketpunt 2) ──
  const { GOD, MAX_RIJ } = require(path.join(repo, 'lib', 'muntboeking.js'));
  const { ZAKGELD } = require(path.join(repo, 'lib', 'zakgeld.js'));
  const rij = () => muntJson().boekingen || [];
  // De opstart haalde de weekreset in (boekt niets: gelijkzetten verbrandt) en deelde daarna het zakgeld uit: per lid
  // één boeking van de Kroket God.
  const leden = Object.keys(h.lees('members.json'));
  h.ok(leden.every((id) => rij().some((b) => b.van === GOD && b.naar === id && b.bedrag === ZAKGELD && b.soort === 'spel')),
    `zakgeld: per lid een boeking van ${ZAKGELD} van de Kroket God (${JSON.stringify(rij().slice(0, 8))})`);
  h.ok(!opstartRij.some((b) => b.naar === GOD), `de weekreset bij de opstart boekte niets naar de Kroket God (${JSON.stringify(opstartRij.filter((b) => b.naar === GOD))})`);

  // Elke verandering van een stand staat precies één keer in de rij: per lid is wat binnenkwam min wat uitging gelijk
  // aan het verschil in scores.json. Bij een paar boekt de verliezer naar de winnaar en de winst zelf niet nog eens.
  const meet = async (wat, fn) => {
    const voorScores = h.lees('scores.json');
    const voorLengte = rij().length;
    const uit = await fn();
    const nieuw = rij().slice(voorLengte);
    const na = h.lees('scores.json');
    const netto = {};
    for (const b of nieuw) { netto[b.naar] = (netto[b.naar] || 0) + b.bedrag; netto[b.van] = (netto[b.van] || 0) - b.bedrag; }
    const scheef = [...new Set([...Object.keys(na), ...Object.keys(voorScores)])].filter((id) => (na[id] || 0) - (voorScores[id] || 0) !== (netto[id] || 0));
    h.ok(scheef.length === 0, `${wat}: elke verandering van een stand precies één keer geboekt (${JSON.stringify({ nieuw, scheef })})`);
    return { uit, nieuw, voorScores, na };
  };
  const random = Math.random;
  // Een vaste kans, met een verwaarloosbaar verschil per trek: Bottleneck maakt er job-id's van, en twee gelijke id's
  // lieten berichten van de opstart (die nog doorloopt) mislukken.
  const metKans = async (kans, fn) => {
    let n = 0;
    Math.random = () => kans + (n++ % 1000) * 1e-12;
    try { return await fn(); } finally { Math.random = random; }
  };
  const lidBoekingen = (daad) => daad.nieuw.filter((b) => b.soort === 'lid');
  const gelijk = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  h.schrijf('scores.json', { UA: 20, UB: 30, UC: 10, UD: 10, UE: 10, UF: 10 });
  h.schrijf('cooldowns.json', {});
  h.schrijf('daglimieten.json', {});

  // Roof (slaagt bij kans 0,01): één boeking van het slachtoffer naar de dief, met de echte buit.
  let daad = await meet('roof', () => metKans(0.01, () => h.commando('UA', 'roof Bravo')));
  const buit = daad.voorScores.UB - daad.na.UB;
  h.ok(/roof is geslaagd/.test(daad.uit) && buit > 0, `de roof slaagde (${daad.uit.trim()})`);
  h.ok(gelijk(lidBoekingen(daad), [{ van: 'UB', naar: 'UA', bedrag: buit, soort: 'lid' }]), `roof: één boeking lid→lid van ${buit} (${JSON.stringify(daad.nieuw)})`);

  // Casinoverlies: dobbelen op "boven 7" met twee enen (kans 0); de inzet gaat naar de Kroket God.
  const dobbel = (hash) => ({ view: { id: 'V1', hash, private_metadata: JSON.stringify({ spel: 'dobbelen', inzet: 1 }) } });
  daad = await meet('casino', () => metKans(0, () => h.klik('casino_zet_boven', 'UC', {}, dobbel('m1'))));
  h.ok(daad.na.UC === daad.voorScores.UC - 1 && daad.nieuw.some((b) => gelijk(b, { van: 'UC', naar: GOD, bedrag: 1, soort: 'spel' })),
    `casinoverlies: een boeking van 1 naar de Kroket God (${JSON.stringify(daad.nieuw)})`);

  // Duel (de uitdager verliest bij kans 0,99): de inzet in één boeking van Alfa naar Delta.
  daad = await meet('duel', () => metKans(0.99, () => h.index.voerDuel(h.client, 'UA', 'UD', 'CKANAAL')));
  h.ok(daad.uit?.ok && lidBoekingen(daad).length === 1 && lidBoekingen(daad)[0].van === 'UA' && lidBoekingen(daad)[0].naar === 'UD' && lidBoekingen(daad)[0].bedrag > 0,
    `duel: één boeking lid→lid van de verliezer naar de winnaar (${JSON.stringify(daad.nieuw)})`);

  // Gunst: één punt van Echo naar Foxtrot.
  daad = await meet('gunst', () => h.commando('UE', 'gun Foxtrot'));
  h.ok(gelijk(lidBoekingen(daad), [{ van: 'UE', naar: 'UF', bedrag: 1, soort: 'lid' }]), `gunst: één boeking lid→lid van 1 (${JSON.stringify(daad.nieuw)})`);

  // Troon: Bravo is koning met 1 punt en verliest (kans 0,01); verplaatsPunten boekt alleen die ene punt.
  h.schrijf('troon.json', { koningId: 'UB', sinds: new Date().toISOString() });
  h.schrijf('scores.json', { ...h.lees('scores.json'), UA: 20, UB: 1 });
  daad = await meet('troon', () => metKans(0.01, () => h.commando('UA', 'troon uitdagen')));
  h.ok(h.lees('troon.json').koningId === 'UA' && gelijk(lidBoekingen(daad), [{ van: 'UB', naar: 'UA', bedrag: 1, soort: 'lid' }]),
    `troon: één boeking lid→lid van wat er echt verplaatst werd (${JSON.stringify(daad.nieuw)})`);

  // pasScoreAan zelf: het echte verschil na de bodem van 0; een tegenpartij geeft een boeking met dat lid, null geen.
  h.schrijf('scores.json', { ...h.lees('scores.json'), UF: 3 });
  let lengte = rij().length;
  h.index.pasScoreAan('UF', -10);
  h.index.pasScoreAan('UF', -1);
  h.index.pasScoreAan('UF', 2, 'UA');
  h.index.pasScoreAan('UF', 2, null);
  h.ok(gelijk(rij().slice(lengte), [{ van: 'UF', naar: GOD, bedrag: 3, soort: 'spel' }, { van: 'UA', naar: 'UF', bedrag: 2, soort: 'lid' }]) && h.lees('scores.json').UF === 4,
    `pasScoreAan: 3 (niet 10), niets op 0, met een lid, niets bij null (${JSON.stringify(rij().slice(lengte))})`);

  // Een volle rij: de oudste valt eraf, met één logregel zonder namen.
  h.schrijf('munt.json', { ...muntJson(), boekingen: Array.from({ length: MAX_RIJ }, (_, i) => ({ van: GOD, naar: 'UA', bedrag: 1, soort: 'spel', i })) });
  const logVoor = log.length;
  h.index.pasScoreAan('UE', 2);
  const vol = rij();
  h.ok(vol.length === MAX_RIJ && vol[0].i === 1 && gelijk(vol.at(-1), { van: GOD, naar: 'UE', bedrag: 2, soort: 'spel' }), `volle rij: ${MAX_RIJ} boekingen, de oudste eraf`);
  const volLog = log.slice(logVoor);
  h.ok(/vol/.test(volLog) && !/UE|Echo/.test(volLog), `volle rij: een logregel zonder namen (${volLog.trim()})`);
  h.schrijf('munt.json', { ...muntJson(), boekingen: [] });

  // Met KROK uit, of zonder versie 2 van het contract, bewaart het spel geen boekingen.
  h.index.saveInstellingen({ muntAan: false });
  lengte = rij().length;
  const ucVoor = h.lees('scores.json').UC;
  await metKans(0, () => h.klik('casino_zet_boven', 'UC', {}, dobbel('m2')));
  h.index.pasScoreAan('UD', 1);
  h.ok(h.lees('scores.json').UC === ucVoor - 1 && rij().length === lengte, `KROK uit: het spel loopt, maar geen boekingen (${JSON.stringify(rij())})`);
  h.index.saveInstellingen({ muntAan: true });
  h.schrijf('munt.json', { ...muntJson(), versie: 1 });
  h.index.pasScoreAan('UD', 1);
  h.ok(rij().length === lengte, 'zonder versie 2 van het contract: geen boekingen');
  h.schrijf('munt.json', { ...muntJson(), versie: 2 });

  // ── 10. De munt-motor (Kroketpunt 2): elke ronde via muntRonde, één tegelijk, zonder netwerk netjes mislukt ──
  const verbondskas = require(path.join(repo, 'lib', 'verbondskas.js'));
  const toestand = () => h.index.muntToestand();
  // Wachten tot er geen ronde loopt en geen vuile wijziging meer wacht (de wachttijd is in deze test 1 seconde).
  const rustig = async () => { for (let i = 0; i < 100 && (toestand().bezig || toestand().vuil); i++) await h.wacht(50); };
  // Een ronde van de test zelf. Tussen rustig() en muntRonde zit geen timer: muntRonde zet de vlag meteen.
  const ronde = async (bron = 'proef') => { await rustig(); return h.index.muntRonde(bron); };
  const BOEKING = { van: GOD, naar: 'UC', bedrag: 1, soort: 'spel' }; // een boeking die in de rij wacht
  h.index.saveInstellingen({ muntAan: true });
  h.schrijf('allianties.json', { UA: ['UB'], UB: ['UA'] });
  h.schrijf('verbondskas.json', verbondskas.koppelAanGroepen(verbondskas.LEGE_STAAT, [['UA', 'UB']], Date.now()).staat);
  h.schrijf('munt.json', { ...muntJson(), contract, versie: 2, boekingen: [BOEKING], foutReeks: null, laatsteRun: null });
  await rustig();
  const scoresMotor = h.lees('scores.json');

  // Twee rondes tegelijk: de tweede zegt meteen dat er al een loopt (Review Focus 2). De eerste mislukt netjes.
  const [eerste, tweede] = [h.index.muntRonde('proef'), h.index.muntRonde('proef')];
  const tweedeTekst = await tweede;
  h.ok(/al een synchronisatie/.test(tweedeTekst), `tweede ronde tijdens de eerste: bezig (${tweedeTekst})`);
  const eersteTekst = await eerste;
  m = muntJson();
  h.ok(/^Mislukt:/.test(eersteTekst) && m.laatsteRun?.status === 'fout' && typeof m.laatsteRun.reden === 'string' && !m.laatsteRun.vast,
    `zonder netwerk: de ronde mislukt netjes (${eersteTekst} ${JSON.stringify(m.laatsteRun)})`);
  h.ok(gelijk(h.lees('scores.json'), scoresMotor) && gelijk(m.boekingen, [BOEKING]) && m.laatsteSync === null && !toestand().bezig,
    'zonder netwerk: scores, boekingen en laatsteSync blijven; de vlag is weer vrij');

  // Dezelfde fout drie rondes op rij: vastgelopen, zichtbaar in laatsteRun (en dus op het dashboard).
  await ronde();
  h.ok(muntJson().foutReeks?.aantal === 2 && !muntJson().laatsteRun.vast, `twee keer dezelfde fout: nog niet vast (${JSON.stringify(muntJson().foutReeks)})`);
  let vanaf = log.length;
  await ronde();
  h.ok(muntJson().foutReeks?.aantal === 3 && muntJson().laatsteRun.vast === true, `drie keer dezelfde fout: laatsteRun.vast (${JSON.stringify(muntJson().laatsteRun)})`);
  h.ok(/3 rondes op rij/.test(log.slice(vanaf)), `één logregel als hij vastloopt (${log.slice(vanaf).trim()})`);
  h.ok((await h.index.bouwDashboardData()).munt.laatsteRun?.vast === true, 'het dashboard ziet dat hij vastzit');

  // Met versie 2 loopt muntSyncNu (dashboardknop en 05:10) via de motor: de reeks telt door.
  await rustig();
  await h.index.muntSyncNu('dashboard');
  h.ok(muntJson().foutReeks?.aantal === 4, `versie 2: muntSyncNu loopt via muntRonde (${JSON.stringify(muntJson().foutReeks)})`);

  // De tik van 20 seconden: niets met KROK uit of zonder versie 2.
  h.index.saveInstellingen({ muntAan: false });
  let runVoor = muntJson().laatsteRun;
  h.ok(h.index.muntTik() === null && h.index.muntVuil() === false && gelijk(muntJson().laatsteRun, runVoor) && !toestand().vuil,
    'KROK uit: de tik start geen ronde en muntVuil zet geen timer');
  h.index.saveInstellingen({ muntAan: true });
  h.schrijf('munt.json', { ...muntJson(), versie: 1 });
  h.ok(h.index.muntTik() === null && h.index.muntVuil() === false && !toestand().vuil, 'zonder versie 2: geen tik en geen timer');
  const reeksVoor = muntJson().foutReeks;
  const v1 = await h.index.muntSyncNu('dashboard');
  h.ok(/^Mislukt:/.test(v1) && gelijk(muntJson().foutReeks, reeksVoor) && muntJson().laatsteRun?.status === 'fout' && !('vast' in muntJson().laatsteRun),
    `zonder versie 2: muntSyncNu synchroniseert zoals altijd, zonder de motor (${v1})`);
  // Zonder versie 2 en met KROK uit: geen keten, alleen een zin, op het dashboard en in muntSyncNu (final review M2).
  // munt-uitrol --nieuwe-versie vraagt KROK uit; een synchronisatie zou dan het oude contract weer vullen.
  h.index.saveInstellingen({ muntAan: false });
  const ketenModule = require(path.join(repo, 'lib', 'muntketen.js'));
  const maakKetenEcht = ketenModule.maakKeten;
  let ketensGemaakt = 0;
  ketenModule.maakKeten = (o) => { ketensGemaakt += 1; return maakKetenEcht(o); };
  const runVoorUit = muntJson().laatsteRun;
  const uitDashboard = await h.index.voerDashboardActie('muntSync');
  const uitSync = await h.index.muntSyncNu('dashboard');
  await rustig();
  ketenModule.maakKeten = maakKetenEcht;
  h.ok(uitDashboard === 'KROK staat uit; er is niets gesynchroniseerd.' && uitSync === uitDashboard && ketensGemaakt === 0
    && gelijk(muntJson().laatsteRun, runVoorUit) && !toestand().bezig,
  `KROK uit, versie 1: het dashboard en muntSyncNu zeggen het en maken geen keten (${JSON.stringify({ uitDashboard, uitSync, ketensGemaakt })})`);
  h.index.saveInstellingen({ muntAan: true });
  h.schrijf('munt.json', { ...muntJson(), versie: 2 });
  const tik = h.index.muntTik();
  h.ok(tik && typeof tik.then === 'function', 'versie 2 en KROK aan: de tik start een ronde');
  await tik;
  h.ok(muntJson().foutReeks?.aantal === 5, 'de tik draaide een ronde van de motor');

  // muntVuil: één timer, ook als hij twee keer komt; na de wachttijd één ronde.
  await rustig();
  h.ok(h.index.muntVuil() === true && toestand().vuil && h.index.muntVuil() === true, 'versie 2: muntVuil zet een timer');
  for (let i = 0; i < 100 && (toestand().vuil || toestand().bezig); i++) await h.wacht(50);
  await h.wacht(1200); // ruim na een eventuele tweede timer
  h.ok(muntJson().foutReeks?.aantal === 6, `na de wachttijd precies één vuile ronde (${JSON.stringify(muntJson().foutReeks)})`);

  // Een kasadres is geen wallet van een lid.
  a = await h.commando('UC', `wallet koppel ${ledenAdres.kasAdres(0)}`);
  h.ok(/adres van een verbondskas/.test(a) && muntJson().leden.UC.eigen === null, `koppel: het adres van een verbondskas geweigerd (${a.trim()})`);

  // ── 11. Op een nagebootste keten: een overboeking uit MetaMask telt, zonder nieuwe boeking ──
  const { maakEvm } = require(path.join(repo, 'lib', 'munt', 'evmproef.js'));
  const { maakEvmKeten } = require(path.join(repo, 'lib', 'munt', 'evmketen.js'));
  const muntketen = require(path.join(repo, 'lib', 'muntketen.js'));
  const { BEVESTIGINGEN } = require(path.join(repo, 'lib', 'muntmotor.js')); // zoveel lege blokken: dan leest de motor een overboeking
  const evm = await maakEvm(muntketen.laadArtefact(), { god: ledenAdres.botAdres });
  const keten = maakEvmKeten(evm, { botAdres: ledenAdres.botAdres });
  const evmContract = getAddress(evm.contractAdres);
  // Zoals het harnas node-fetch vervangt: maakKeten geeft voor dit contract de nagebootste keten.
  const echteMaakKeten = muntketen.maakKeten;
  muntketen.maakKeten = (o) => (String(o.contractAdres).toLowerCase() === evmContract.toLowerCase() ? keten : echteMaakKeten(o));
  const pushes = [];
  const stuur = h.index.appPush.stuur;
  h.index.appPush.stuur = async (userId, soort, tekst, scherm) => { pushes.push({ userId, soort, tekst, scherm }); return stuur(userId, soort, tekst, scherm); };
  const VREEMD = getAddress('0x' + '7e'.repeat(20));

  await rustig();
  h.schrijf('scores.json', { UA: 20, UB: 10, UC: 5, UD: 5, UE: 5, UF: 5 });
  const schoon = { ...muntJson(), contract: evmContract, boekingen: [], foutReeks: null, laatsteRun: null, laatsteSync: null };
  for (const k of ['laatsteBlok', 'laatsteWeek', 'ethStand', 'ethStandOp', 'verwerkt', 'overboekingen', 'overgeboekt', 'gaslog']) delete schoon[k];
  h.schrijf('munt.json', schoon);
  h.index.saveInstellingen({ muntOverboeken: true });
  const ubAdres = ledenAdres(muntJson().leden.UB.nummer);

  // Koppelen: het contract erbij (voor de melding "voeg KROK opnieuw toe"), de tijd, en de munt is vuil.
  a = await h.commando('UA', `wallet koppel ${EIGEN}`);
  m = muntJson();
  h.ok(/^Gekoppeld/.test(a) && m.leden.UA.eigen === EIGEN && m.leden.UA.kroketVoorContract === evmContract && Number.isFinite(Date.parse(m.leden.UA.gekoppeldOp)),
    `koppelen bewaart kroketVoorContract en gekoppeldOp (${JSON.stringify(m.leden.UA)})`);
  h.ok(toestand().vuil, 'koppelen maakt de munt vuil');
  for (let i = 0; i < 100 && !Number.isInteger(muntJson().laatsteBlok); i++) await h.wacht(50);
  await rustig();
  m = muntJson();
  h.ok(Number.isInteger(m.laatsteBlok) && m.laatsteRun?.status === 'klaar', `na de wachttijd draaide de ronde (${JSON.stringify(m.laatsteRun)})`);
  h.ok(await keten.saldo(EIGEN) === 20 && await keten.saldo(ubAdres) === 10, 'de keten staat gelijk aan het spel');

  // Met een openstaande transactie van de bot leest de motor alleen overboekingen: zo is te zien dat het verplaatsen
  // zelf (verplaatsKaal, haalAfKaal) niets in de rij boekingen zet.
  const openstaand = keten.heeftOpenstaand;
  keten.heeftOpenstaand = async () => true;
  h.schrijf('munt.json', { ...muntJson(), boekingen: [BOEKING] });
  await keten.lidStuurt(EIGEN, ubAdres, 3);
  keten.legeBlokken(BEVESTIGINGEN);
  let voorS = h.lees('scores.json');
  vanaf = log.length;
  await ronde();
  m = muntJson();
  h.ok(h.lees('scores.json').UA === voorS.UA - 3 && h.lees('scores.json').UB === voorS.UB + 3,
    `MetaMask Alfa→Bravo (bondgenoot) telt: de stand verschuift (${JSON.stringify(h.lees('scores.json'))})`);
  h.ok(gelijk(m.boekingen, [BOEKING]), `de overboeking zet geen boeking in de rij (${JSON.stringify(m.boekingen)})`);
  h.ok((m.overboekingen || []).some((o) => o.van === 'UA' && o.naar === 'UB' && o.bedrag === 3 && o.telt === true), 'in het overboekingen-log, met ids');
  h.ok(pushes.some((p) => p.userId === 'UB' && p.soort === 'munt' && p.scherm === 'ik' && p.tekst.includes('3 kroketpunten') && p.tekst.includes('Alfa')),
    `Bravo krijgt een munt-push met naam en bedrag (${JSON.stringify(pushes)})`);
  const regel = log.slice(vanaf);
  h.ok(/Kroketpunt \(proef\): Ronde klaar: 3 kroketpunten overgeboekt in MetaMask/.test(regel) && !/UA|UB|Alfa|Bravo|0x/.test(regel),
    `één logregel, zonder namen of adressen (${regel.trim()})`);

  await keten.lidStuurt(EIGEN, ledenAdres.kasAdres(0), 2);
  keten.legeBlokken(BEVESTIGINGEN);
  voorS = h.lees('scores.json');
  await ronde();
  const kas = h.lees('verbondskas.json').kassen['0'];
  h.ok(h.lees('scores.json').UA === voorS.UA - 2 && kas.saldo === 2 && kas.inleg.UA === 2 && gelijk(muntJson().boekingen, [BOEKING]),
    `storting in de verbondskas: stand eraf, kas erbij, geen boeking (${JSON.stringify(kas)})`);

  await keten.lidStuurt(EIGEN, VREEMD, 1);
  keten.legeBlokken(BEVESTIGINGEN);
  voorS = h.lees('scores.json');
  await ronde();
  h.ok(gelijk(h.lees('scores.json'), voorS), 'naar een vreemd adres telt hij niet: de stand blijft');
  h.ok(pushes.some((p) => p.userId === 'UA' && p.soort === 'munt' && /telt niet/.test(p.tekst) && /bondgenoten/.test(p.tekst) && p.tekst.length <= 180),
    `Alfa krijgt de reden (${JSON.stringify(pushes.filter((p) => p.userId === 'UA'))})`);
  keten.heeftOpenstaand = openstaand;

  // Een gewone ronde: de wachtende boeking op de keten, en gelijkzetten draait de vreemde overboeking terug.
  await ronde();
  h.ok(muntJson().laatsteRun?.status === 'klaar' && gelijk(muntJson().boekingen, []), `de ronde boekte de rij weg (${JSON.stringify(muntJson().laatsteRun)})`);
  h.ok(await keten.saldo(EIGEN) === 15 && await keten.saldo(ubAdres) === 13 && await keten.saldo(ledenAdres.kasAdres(0)) === 2 && await keten.saldo(VREEMD) === 0,
    'de keten staat weer gelijk aan het spel, de kas erbij, het vreemde adres op 0');
  h.ok(keten.alleOverboekingen().filter((o) => o.van === EIGEN && o.naar === ubAdres).length === 1, 'de overboeking Alfa→Bravo staat één keer op de keten');

  // Test-ETH via de kraan, met een nepsleutel die hier pas ontstaat (Ed25519, zoals de echte).
  const { generateKeyPairSync, randomBytes } = require('crypto');
  const paar = generateKeyPairSync('ed25519');
  const FAUCET_GEHEIM = Buffer.concat([paar.privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32),
    paar.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)]).toString('base64');
  const FAUCET_ID = `rooktest-${randomBytes(6).toString('hex')}`;
  Object.assign(process.env, { CDP_API_KEY_ID: FAUCET_ID, CDP_API_KEY_SECRET: FAUCET_GEHEIM });
  const kraan = [];
  h.schakel.fetch = async (url, opts) => {
    if (url !== 'https://api.cdp.coinbase.com/platform/v2/evm/faucet') return null;
    kraan.push({ body: JSON.parse(opts.body), auth: opts.headers.Authorization, signal: !!opts.signal });
    return { ok: true, status: 200, json: async () => ({ transactionHash: '0x' + 'ab'.repeat(32) }) };
  };
  h.index.saveInstellingen({ muntFaucet: true });
  h.schrijf('munt.json', { ...muntJson(), ethStandOp: 0 });
  await ronde();
  h.ok(kraan.length === 2 && kraan.some((k) => k.body.address === ledenAdres.botAdres) && kraan.some((k) => k.body.address === EIGEN)
    && kraan.every((k) => k.body.network === 'base-sepolia' && k.body.token === 'eth' && /^Bearer /.test(k.auth) && k.signal),
    `test-ETH voor de bot en de nieuwe wallet van Alfa, met een tijdslimiet (${JSON.stringify(kraan.map((k) => k.body))})`);
  h.ok(pushes.some((p) => p.userId === 'UA' && p.soort === 'munt' && /test-ETH/.test(p.tekst)) && (muntJson().gaslog || []).length === 2,
    'Alfa hoort dat hij test-ETH kreeg; het gaslog telt twee aanvragen');

  // Een ronde zonder iets te doen: geen logregel.
  await rustig();
  vanaf = log.length;
  await ronde('poll');
  h.ok(muntJson().laatsteRun?.status === 'klaar' && log.length === vanaf, `een ronde die niets deed, logt niets (${log.slice(vanaf).trim()})`);

  // De historie: tellers per ronde, en om 23:55 de stand van de dag.
  const vandaag = h.index.dagSleutel();
  h.index.legMuntDagVast();
  const hist = h.lees('munthistorie.json')[vandaag];
  const t = hist?.tellers || {};
  h.ok(t['transacties.metamask'] === 5 && t['transacties.teruggedraaid'] === 1 && t['transacties.vanGod'] === 1 && t.faucet === 2 && t.runs >= 10,
    `munthistorie: de tellers van vandaag (${JSON.stringify(t)})`);
  const sync = muntJson().laatsteSync;
  const som = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);
  h.ok(hist.opname && hist.opname.omloop === som(sync.perLid) + som(sync.kassen) && hist.opname.kassen['0'] === 2 && hist.opname.botEth === 0 && hist.opname.gas === 0,
    `munthistorie: de opname van de dag, als getallen (${JSON.stringify(hist.opname)})`);
  h.ok(backupBestanden().includes('verbondskas.json') && backupBestanden().includes('munthistorie.json'), 'verbondskas.json en munthistorie.json zitten in de back-up');

  // De dashboardpagina Kroketpunt (/api/stats → munt, lib/muntdashboard.js): bijnamen en nooit een Slack-id, de laatste
  // overboekingen met een Basescan-link, de kas, de reeksen van vandaag, en de faucet-sleutel alleen als ja/nee.
  const dm = JSON.parse(JSON.stringify((await h.index.bouwDashboardData()).munt));
  const kasNaamDm = /^kas (Alfa & Bravo|Bravo & Alfa)$/;
  h.ok(dm.overboekingen.length === 3 && dm.overboekingen[0].naar === 'een vreemd adres' && dm.overboekingen[0].telt === false
    && dm.overboekingen.some((o) => o.van === 'Alfa' && o.naar === 'Bravo' && o.bedrag === 3 && o.telt && /^https:\/\/sepolia\.basescan\.org\/tx\/0x[0-9a-fA-F]{64}$/.test(o.txUrl))
    && dm.overboekingen.some((o) => kasNaamDm.test(o.naar) && o.bedrag === 2),
  `dashboard: de laatste overboekingen met bijnamen en een Basescan-link (${JSON.stringify(dm.overboekingen)})`);
  h.ok(!/"U[A-F]"/.test(JSON.stringify(dm)) && dm.faucetSleutel === true && dm.vandaag.geteld === 2 && dm.vandaag.teruggedraaid === 1
    && kasNaamDm.test(dm.kassen[0]?.naam || '') && dm.reeksen.labels.at(-1) === vandaag && dm.reeksen.transacties.metamask.at(-1) === 5,
  `dashboard: geen Slack-id, faucet-sleutel ja/nee, vandaag 2 geteld en 1 teruggedraaid, de kas en de reeksen (${JSON.stringify({ ...dm, reeksen: undefined })})`);

  // ── 12. De verbondskas: een doel, storten, inwisselen, de vier beloningen en opheffen ──
  const { kanonSchade } = require(path.join(repo, 'lib', 'wapens.js'));
  const kasJson = () => h.lees('verbondskas.json');
  const kas0 = () => kasJson().kassen['0'] || {};
  // Een kas met een saldo dat er al in zat (zonder storting), en eventueel een doel.
  const zetKas = (saldo, doel) => {
    const s = kasJson();
    h.schrijf('verbondskas.json', { ...s, kassen: { ...s.kassen, 0: { ...s.kassen['0'], saldo, inleg: { UB: saldo }, ...(doel !== undefined && { doel }) } } });
  };
  const posten = () => h.posts.map((p) => p.text);
  // Tot 15 s: de Slack-limiter post één bericht per 1,2 s, en er kan nog een rij van eerdere onderdelen voor staan.
  const wachtOpPost = async (tekst) => { for (let i = 0; i < 300 && !posten().includes(tekst); i++) await h.wacht(50); return posten().includes(tekst); };
  const powerups = (id) => (h.lees('powerups.json')[id] || []).filter((p) => p.tot > Date.now()).map((p) => p.item);
  const heeft = (id, items) => items.every((i) => powerups(id).includes(i));
  const DICHT = 'De verbondskas gaat open zodra de Kroket God Kroketpunt 2 heeft geslagen.';
  const kasAdres0 = ledenAdres.kasAdres(0);
  await rustig();
  h.schrijf('allianties.json', {});
  h.schrijf('verbondskas.json', verbondskas.LEGE_STAAT);
  h.schrijf('powerups.json', {});
  h.schrijf('vetpot.json', { pot: 10, geopend: true });
  h.schrijf('bamischijf.json', { actief: false });
  h.schrijf('scores.json', { UA: 40, UB: 20, UC: 10, UD: 10, UE: 10, UF: 10 });
  h.schrijf('munt.json', { ...muntJson(), boekingen: [], overgeboekt: {}, meldingen: {} });

  // Zonder Kroketpunt 2: één zin, en er verandert niets.
  h.schrijf('munt.json', { ...muntJson(), versie: 1 });
  a = await h.commando('UA', 'kas');
  h.ok(a.trim() === DICHT, `kas zonder KROK 2: de zin dat hij nog open moet (${a.trim()})`);
  a = await h.commando('UA', 'kas doel verbondsschild');
  h.ok(a.trim() === DICHT && gelijk(kasJson(), verbondskas.LEGE_STAAT), `kas doel zonder KROK 2: dezelfde zin, niets veranderd (${a.trim()})`);
  h.schrijf('munt.json', { ...muntJson(), versie: 2 });

  // Alfa en Bravo sluiten een verbond: meteen een kas van 0.
  await h.commando('UA', 'alliantie Bravo');
  h.ok(gelijk(kas0()?.leden, ['UA', 'UB']) && kas0().saldo === 0, `een nieuw verbond heeft meteen een kas (${JSON.stringify(kasJson())})`);
  a = await h.commando('UA', 'kas');
  h.ok(/Uw verbondskas staat op 0 kroketpunten\./.test(a) && a.includes(kasAdres0), `kas: saldo 0 en het adres om te storten (${a.trim()})`);
  a = await h.commando('UC', 'kas');
  h.ok(a.trim() === 'U zit in geen verbond, dus er is ook geen verbondskas.', `kas zonder verbond: een nette zin (${a.trim()})`);

  // Een doel kiezen: Bravo hoort het, Alfa niet.
  let pushVoor = pushes.length;
  a = await h.commando('UA', 'kas doel verbondsschild');
  h.ok(kas0().doel === 'verbondsschild', `kas doel: het doel staat (${a.trim()})`);
  h.ok(pushes.slice(pushVoor).some((p) => p.userId === 'UB' && p.soort === 'munt' && p.tekst.includes('Verbondsschild') && p.tekst.includes('Alfa'))
    && !pushes.slice(pushVoor).some((p) => p.userId === 'UA'), `Bravo krijgt munt-doel, Alfa niet (${JSON.stringify(pushes.slice(pushVoor))})`);
  a = await h.commando('UA', 'kas doel friet');
  h.ok(/Verbondskanon/.test(a) && /Gouden Verbond/.test(a) && kas0().doel === 'verbondsschild', `kas doel met een onbekend doel: de keuzes, het doel blijft (${a.trim()})`);
  // R33: de gebruiksregel noemt de vier sleutels, zoals de help-regel (geen [naam]: dat is in de sjabloontaal een lid).
  a = await h.commando('UA', 'kas weetikveel');
  h.ok(a.includes('`/kroketgod kas doel verbondskanon|verbondseer|verbondsschild|gouden_verbond`') && !a.includes('[naam]'),
    `kas met een onbekend subcommando: de gebruiksregel met de vier sleutels (${a.trim()})`);

  // De stand voor De Tempel: de kas en de kaart Overboeken, alleen met de eigen bondgenoten.
  const ubAdres2 = ledenAdres(muntJson().leden.UB.nummer);
  let st = h.index.appStand('UA').munt;
  h.ok(st.kas && st.kas.saldo === 0 && st.kas.doel === 'verbondsschild' && st.kas.prijs === 30 && st.kas.beloningen.length === 4,
    `stand UA: de verbondskas (${JSON.stringify(st.kas)})`);
  h.ok(st.overboeken && gelijk(st.overboeken.adressen, [{ naam: 'Bravo', adres: ubAdres2 }]) && st.overboeken.kasAdres === kasAdres0 && st.overboeken.vandaagNog === 10,
    `stand UA: overboeken naar Bravo en de eigen kas (${JSON.stringify(st.overboeken)})`);
  const stUC = h.index.appStand('UC');
  h.ok(stUC.munt.kas === null && stUC.munt.overboeken === null && !JSON.stringify(stUC).includes(kasAdres0) && !JSON.stringify(stUC).includes(ubAdres2)
    && !JSON.stringify(stUC).includes(EIGEN),
  'stand UC (geen verbond): geen kas, geen overboeken, nergens het adres van de kas, van Bravo of het eigen adres van Alfa');

  // De Tempel, tab Ik (Review Focus 5): Bravo is de bondgenoot van Alfa en ziet het eigen adres van Alfa op de kaart
  // Overboeken; Charlie (geen verbond) ziet het nergens en krijgt geen van beide kaarten.
  const ikUA = ikVan('UA');
  const ikUB = ikVan('UB');
  const ikUC = ikVan('UC');
  const obUB = kaartIn(ikUB, 'Overboeken');
  h.ok(gelijk(h.index.appStand('UB').munt.overboeken?.adressen, [{ naam: 'Alfa', adres: EIGEN }]) && obUB.includes(`data-munt-kopieer="${EIGEN}"`) && obUB.includes('Alfa')
    && obUB.includes(`data-munt-kopieer="${kasAdres0}"`) && /vandaag nog 10 van 10/.test(obUB),
  `Ik-tab Bravo (bondgenoot): het eigen adres van Alfa en de kas met kopieerknop op Overboeken, vandaag nog 10 van 10 (${obUB.slice(0, 600)})`);
  h.ok(obUB.includes('Koppel uw eigen wallet om over te boeken. Ontvangen kan altijd.') && obUB.includes('data-munt-koppel') && !obUB.includes('Stuur KROK in uw wallet-app'),
    'Ik-tab Bravo (botwallet): de koppelmelding met de koppelknop, geen uitleg voor MetaMask');
  const obUA = kaartIn(ikUA, 'Overboeken');
  h.ok(obUA.includes(`data-munt-kopieer="${ubAdres2}"`) && obUA.includes('Bravo') && obUA.includes(`data-munt-kopieer="${kasAdres0}"`) && !obUA.includes('data-munt-koppel'),
    `Ik-tab Alfa (eigen wallet): Bravo en de kas met kopieerknop, geen koppelknop (${obUA.slice(0, 600)})`);
  const kasUA = kaartIn(ikUA, 'Verbondskas');
  h.ok(kasUA.includes('0 kroketpunten') && kasUA.includes('Doel: <b>Verbondsschild</b> (30)') && /<progress class="kg-balk" value="0" max="30"/.test(kasUA)
    && ['verbondskanon', 'verbondseer', 'gouden_verbond'].every((s) => kasUA.includes(`data-kas-doel="${s}"`)) && !kasUA.includes('data-kas-doel="verbondsschild"')
    && kasUA.includes('Kies als doel') && kasUA.includes('Uw doel'),
  `Ik-tab Alfa: de Verbondskas met saldo, doel en balk, en Kies als doel bij de andere drie (${kasUA.slice(0, 600)})`);
  h.ok(ikUA.indexOf('aria-label="Kroketpunt (KROK)"') < ikUA.indexOf('aria-label="Overboeken"') && ikUA.indexOf('aria-label="Overboeken"') < ikUA.indexOf('aria-label="Verbondskas"'),
    'Ik-tab Alfa: Overboeken en Verbondskas onder de KROK-kaart');
  h.ok(!ikUC.includes(EIGEN) && !ikUC.includes(kasAdres0) && !ikUC.includes(ubAdres2) && !kaartIn(ikUC, 'Overboeken') && !kaartIn(ikUC, 'Verbondskas'),
    'Ik-tab Charlie (geen verbond): geen kaart Overboeken of Verbondskas, nergens een adres van Alfa, Bravo of de kas');

  // Fix 1 (Review Focus 5): een lid van een ánder verbond. Delta en Echo sluiten een eigen verbond (de echte weg, met een
  // eigen kas 1 en een doel); zij zien op Ik en in de stand alleen elkaar en hun eigen kas, nooit het adres van Alfa, van
  // Bravo of van kas 0. Andersom zien Alfa en Bravo niets van Delta, Echo of kas 1. Daarna de oude allianties en kassen
  // terug, zodat de nummering van de rest van deze sectie gelijk blijft.
  const allianties12 = h.lees('allianties.json');
  const kassen12 = kasJson();
  await h.commando('UD', 'alliantie Echo');
  const kasDE = Object.values(kasJson().kassen).find((k) => gelijk([...(k.leden || [])].sort(), ['UD', 'UE']));
  h.ok(kasDE && kasDE.nummer !== 0 && kas0().leden?.includes('UA'), `Delta en Echo: een eigen verbond met een eigen kas (${JSON.stringify(kasJson().kassen)})`);
  await h.commando('UD', 'kas doel verbondseer');
  const kasAdresDE = ledenAdres.kasAdres(kasDE ? kasDE.nummer : -1);
  const ueAdres = ledenAdres(muntJson().leden.UE.nummer);
  const udAdres = ledenAdres(muntJson().leden.UD.nummer);
  const vreemdVoorDE = [EIGEN, kasAdres0, ubAdres2];
  for (const [id, naam, maat, maatAdres] of [['UD', 'Delta', 'Echo', ueAdres], ['UE', 'Echo', 'Delta', udAdres]]) {
    const stand = h.index.appStand(id);
    const json = JSON.stringify(stand);
    const ik = ikVan(id);
    const kasKaart = kaartIn(ik, 'Verbondskas');
    const obKaart = kaartIn(ik, 'Overboeken');
    h.ok(!vreemdVoorDE.some((x) => json.includes(x)) && !vreemdVoorDE.some((x) => ik.includes(x)),
      `stand en Ik-tab ${naam} (ander verbond): nergens het eigen adres van Alfa, kas 0 of Bravo`);
    h.ok(stand.munt.kas?.doel === 'verbondseer' && gelijk(stand.munt.overboeken?.adressen, [{ naam: maat, adres: maatAdres }]) && stand.munt.overboeken?.kasAdres === kasAdresDE
      && kasKaart.includes('Doel: <b>Verbondseer</b> (25)') && obKaart.includes(`data-munt-kopieer="${maatAdres}"`) && obKaart.includes(`data-munt-kopieer="${kasAdresDE}"`),
    `stand en Ik-tab ${naam}: de eigen kas (doel Verbondseer) en alleen ${maat} en kas ${kasDE?.nummer} op Overboeken (${JSON.stringify(stand.munt.overboeken)})`);
  }
  for (const [id, naam] of [['UA', 'Alfa'], ['UB', 'Bravo']]) {
    const alles = JSON.stringify(h.index.appStand(id)) + ikVan(id);
    h.ok(![kasAdresDE, udAdres, ueAdres].some((x) => alles.includes(x)) && h.index.appStand(id).munt.kas?.doel === 'verbondsschild',
      `stand en Ik-tab ${naam}: nergens Delta, Echo of hun kas; de eigen kas houdt zijn doel`);
  }
  await rustig();
  h.schrijf('allianties.json', allianties12);
  h.schrijf('verbondskas.json', kassen12);
  h.ok(gelijk(kasJson(), kassen12) && !h.index.appStand('UD').munt.kas, 'de allianties en kassen van vóór Delta en Echo staan terug');

  // Storten tot 30: het Verbondsschild. Eerst staat er 20 in (ook op de keten), dan stort Alfa 4 en 6 uit MetaMask.
  zetKas(20);
  await ronde();
  h.ok(await keten.saldo(kasAdres0) === 20, 'de keten staat gelijk: 20 in de kas');
  keten.heeftOpenstaand = async () => true;
  await keten.lidStuurt(EIGEN, kasAdres0, 4);
  keten.legeBlokken(BEVESTIGINGEN);
  await ronde();
  h.ok(kas0().saldo === 24 && powerups('UA').length === 0 && !posten().some((t) => /spaarde samen/.test(t)), `24 in de kas: nog niets ingewisseld (${JSON.stringify(kas0())})`);
  const kasUB = kaartIn(ikVan('UB'), 'Verbondskas');
  h.ok(kasUB.includes('24 kroketpunten') && /<progress class="kg-balk" value="24" max="30"/.test(kasUB) && kasUB.includes('nog 6 te gaan')
    && kasUB.includes('Inleg: u 20 · Alfa 4') && kasUB.includes('Laatst: Alfa stortte 4 kroketpunten.'),
  `Ik-tab Bravo: de Verbondskas na de storting, met inleg en de laatste regel (${kasUB})`);
  pushVoor = pushes.length;
  await keten.lidStuurt(EIGEN, kasAdres0, 6);
  keten.legeBlokken(BEVESTIGINGEN);
  await ronde();
  const SCHILDREGEL = '🔗 Het verbond van Alfa en Bravo spaarde samen 30 kroketpunten voor het Verbondsschild.';
  h.ok(kas0().saldo === 0 && kas0().doel === 'verbondsschild', `30 bereikt: de kas wisselde in, saldo 0 (${JSON.stringify(kas0())})`);
  h.ok(['UA', 'UB'].every((id) => heeft(id, ['zegen', 'vloekvrij', 'terugslagvrij'])), `Alfa en Bravo: zegen, vloekvrij en terugslagvrij (${JSON.stringify(h.lees('powerups.json'))})`);
  h.ok(muntJson().boekingen.some((b) => gelijk(b, { van: 'kas:0', naar: GOD, bedrag: 30, soort: 'beloning' })), `een boeking kas → Kroket God van 30 (${JSON.stringify(muntJson().boekingen)})`);
  h.ok(['UA', 'UB'].every((id) => pushes.slice(pushVoor).some((p) => p.userId === id && p.soort === 'munt' && p.tekst.includes('Verbondsschild'))), 'beide bondgenoten krijgen munt-beloning');
  h.ok(await wachtOpPost(SCHILDREGEL), `de kanaalregel, precies (${JSON.stringify(posten().slice(-3))})`);
  keten.heeftOpenstaand = openstaand;
  await ronde();
  h.ok(muntJson().laatsteRun?.status === 'klaar' && await keten.saldo(kasAdres0) === 0
    && keten.alleOverboekingen().some((o) => o.van === kasAdres0 && o.naar === ledenAdres.botAdres && o.bedrag === 30),
    `op de keten: 30 van de kas naar de Kroket God, de kas op 0 (${JSON.stringify(muntJson().laatsteRun)})`);

  // Vloekvrij: een vloek op Alfa hecht niet en kost niets.
  let ucVoor2 = h.lees('scores.json').UC;
  a = await h.commando('UC', 'koop vloek op Alfa');
  h.ok(/Verbondsschild/.test(a) && /u betaalt niets/i.test(a) && h.lees('scores.json').UC === ucVoor2 && !powerups('UA').includes('vloek'),
    `vloek op Alfa geweigerd, Charlie betaalt niets (${a.trim()})`);

  // Terugslagvrij: de weekvijand slaat Alfa niet terug, Charlie wel (zelfde worp).
  const RAID = { actief: true, hp: 40, maxHp: 51, strijders: {}, log: [], buit: 0, sindsBeurt: [], deadlineTs: Date.now() + 3 * 86_400_000,
    kanaal: 'CKANAAL', vijand: { key: 'proefschijf', naam: 'De Proefschijf', emoji: '🥏' }, weekStart: '2026-12-14', wrok: 0, verslagen: false };
  h.schrijf('bamischijf.json', RAID);
  await metKans(0.01, () => h.index.voerBamischijfAanval(h.client, 'UA', false));
  await metKans(0.01, () => h.index.voerBamischijfAanval(h.client, 'UC', false));
  let raidNu = h.lees('bamischijf.json');
  h.ok(!raidNu.strijders.UA?.verloren && raidNu.strijders.UC?.verloren === 1, `terugslag: Alfa niets, Charlie 1 (${JSON.stringify(raidNu.strijders)})`);
  h.schrijf('bamischijf.json', { ...raidNu, strijders: { ...raidNu.strijders, UA: { ...raidNu.strijders.UA, schade: 30 } }, sindsBeurt: ['UA', 'UB', 'UC', 'UD'], laatsteBeurt: null });
  const uaVoorBeurt = h.lees('scores.json').UA;
  pushVoor = pushes.length;
  await h.index.weekvijandBeurt(h.client);
  h.ok(h.lees('scores.json').UA === uaVoorBeurt && !h.lees('bamischijf.json').strijders.UA.verloren && !pushes.slice(pushVoor).some((p) => p.userId === 'UA'),
    'de beurt van de vijand slaat Alfa niet: geen punt eraf, geen melding');

  // Het Verbondskanon wacht zonder vijand, vuurt één keer per vijand, en daarna wacht het weer.
  h.schrijf('bamischijf.json', { actief: false });
  zetKas(24);
  const postsVoorKanon = h.posts.length;
  await h.commando('UA', 'kas doel verbondskanon');
  await h.wacht(200);
  h.ok(kas0().saldo === 24 && kas0().doel === 'verbondskanon' && !h.posts.slice(postsVoorKanon).some((p) => /spaarde samen/.test(p.text)), `zonder vijand wacht het kanon (${JSON.stringify(kas0())})`);
  h.schrijf('bamischijf.json', RAID);
  await h.commando('UA', 'kas doel verbondskanon');
  const schade = kanonSchade(RAID.maxHp);
  const KANONREGEL = `🔗💥 *HET VERBONDSKANON VUURT* op De Proefschijf: *−${schade} HP* (${RAID.hp - schade}/${RAID.maxHp} over). Geladen door het verbond van Alfa en Bravo.`;
  h.ok(await wachtOpPost(KANONREGEL) && posten().includes('🔗 Het verbond van Alfa en Bravo spaarde samen 24 kroketpunten voor het Verbondskanon.'),
    `met een vijand vuurt het kanon (${JSON.stringify(posten().slice(-3))})`);
  raidNu = h.lees('bamischijf.json');
  h.ok(raidNu.hp === RAID.hp - schade && raidNu.verbondskanon?.['0'] === RAID.weekStart && gelijk(raidNu.log.at(-1), { naam: 'Het Verbondskanon', schade, kanon: true }) && kas0().saldo === 0,
    `het schot: HP eraf, gelogd als kanon, één keer voor deze vijand (${JSON.stringify({ hp: raidNu.hp, vk: raidNu.verbondskanon, log: raidNu.log.at(-1) })})`);
  zetKas(24);
  await h.commando('UA', 'kas doel verbondskanon');
  await h.wacht(200);
  h.ok(kas0().saldo === 24 && h.lees('bamischijf.json').hp === RAID.hp - schade, 'nog eens 24 voor dezelfde vijand: het kanon wacht');
  // Het Frituurkanon vuurt nog precies zoals altijd (zelfde weg, eigen naam).
  h.schrijf('bamischijf.json', { ...h.lees('bamischijf.json'), kanon: { inleg: { UC: 10, UD: 10 } } });
  await h.klik('kanon_inleg', 'UE', { selected_option: { value: '4' } });
  const FRITUURREGEL = `🛢️💥 *HET FRITUURKANON VUURT* op De Proefschijf: *−${schade} HP* (${RAID.hp - 2 * schade}/${RAID.maxHp} over). Geladen door Charlie, Delta, Echo.`;
  h.ok(await wachtOpPost(FRITUURREGEL) && h.lees('bamischijf.json').kanon.gevuurd === true, `het Frituurkanon: dezelfde regel als altijd (${JSON.stringify(posten().slice(-2))})`);
  // Fix 1: mislukt de kanaalregel "spaarde samen", dan meldt het Verbondskanon zich toch, en een genadeslag wordt beslecht
  // (strijders beloond, buit terug, Zegezaal), zonder unhandled rejection.
  const afgewezen = [];
  const vangAfwijzing = (e) => afgewezen.push(String(e?.message || e));
  process.on('unhandledRejection', vangAfwijzing);
  h.schrijf('verslagen.json', {});
  h.schrijf('bamischijf.json', { ...RAID, hp: 5, buit: 1, strijders: { UC: { schade: 3, verloren: 1 } } });
  zetKas(24);
  const ucVoorSlag = h.lees('scores.json').UC;
  h.schakel.faalPost = (args) => /spaarde samen/.test(String(args.text || ''));
  await h.commando('UA', 'kas doel verbondskanon');
  for (let i = 0; i < 300 && !h.lees('bamischijf.json').verslagen; i++) await h.wacht(50);
  h.schakel.faalPost = false;
  const raidSlag = h.lees('bamischijf.json');
  const SLAGREGEL = `🔗💥 *HET VERBONDSKANON VUURT* — −${schade} HP. De Proefschijf valt! Geladen door het verbond van Alfa en Bravo.`;
  h.ok(kas0().saldo === 0 && raidSlag.verslagen === true && raidSlag.actief === false && raidSlag.hp === 0 && !!h.lees('verslagen.json').proefschijf
    && h.lees('scores.json').UC > ucVoorSlag && posten().includes(SLAGREGEL),
    `kanaalregel mislukt: het kanon gaf toch de genadeslag en die is beslecht (${JSON.stringify({ verslagen: raidSlag.verslagen, hp: raidSlag.hp, uc: [ucVoorSlag, h.lees('scores.json').UC], laatste: posten().slice(-3) })})`);
  await h.wacht(300);
  process.off('unhandledRejection', vangAfwijzing);
  h.ok(afgewezen.length === 0, `geen unhandled rejection (${JSON.stringify(afgewezen)})`);
  h.schrijf('bamischijf.json', { actief: false });

  // Het dashboard (✕ in de Aflatenhandel) haalt ook een power-up van de verbondskas weg, zonder punten terug (R34).
  // Geven kan alleen met wat te koop is: een verbondspower-up komt alleen uit de kas.
  const ubVoorWeg = h.lees('scores.json').UB;
  const weg = await h.route('POST', '/api/winkel', { headers: { authorization: 'Bearer nep' }, body: { actie: 'verwijder', userId: 'UB', item: 'terugslagvrij' } });
  h.ok(weg.status === 200 && weg.data.ok && /Terugslagvrij verwijderd bij Bravo/.test(weg.data.bericht || '') && !powerups('UB').includes('terugslagvrij')
    && powerups('UB').includes('vloekvrij') && h.lees('scores.json').UB === ubVoorWeg,
  `dashboard ✕: Terugslagvrij weg bij Bravo, Vloekvrij blijft, geen punten terug (${JSON.stringify(weg.data)})`);
  const geef = await h.route('POST', '/api/winkel', { headers: { authorization: 'Bearer nep' }, body: { actie: 'geef', userId: 'UB', item: 'terugslagvrij' } });
  h.ok(geef.status === 500 && !powerups('UB').includes('terugslagvrij'), `dashboard: een verbondspower-up geven kan niet (${JSON.stringify(geef.data)})`);

  // Verbondseer: dubbele eer en een zekere verbondszegen (de kans van 80% valt weg).
  h.schrijf('powerups.json', {});
  let ubVoor = h.lees('scores.json').UB;
  await metKans(0.99, () => h.index.kenAlliantiePuntenBonus(h.client, 'UA'));
  h.ok(h.lees('scores.json').UB === ubVoor, 'zonder Verbondseer: bij een worp van 0,99 geen verbondszegen');
  zetKas(25);
  await h.commando('UA', 'kas doel verbondseer');
  h.ok(kas0().saldo === 0 && ['UA', 'UB'].every((id) => heeft(id, ['dubbele_eer', 'verbondszegen_zeker'])), `Verbondseer ingewisseld (${JSON.stringify(h.lees('powerups.json'))})`);
  await metKans(0.99, () => h.index.kenAlliantiePuntenBonus(h.client, 'UA'));
  h.ok(h.lees('scores.json').UB === ubVoor + 1, `met Verbondseer: de verbondszegen is zeker (${h.lees('scores.json').UB})`);
  h.ok(await wachtOpPost('🔗 Het verbond van Alfa en Bravo spaarde samen 25 kroketpunten voor de Verbondseer.'), 'de kanaalregel van de Verbondseer');

  // Gouden Verbond: vier zegeningen voor 48 uur, en tot de maandagreset een teken in de ranglijst.
  h.schrijf('powerups.json', {});
  zetKas(60);
  await h.commando('UA', 'kas doel gouden verbond');
  const maandag = Date.parse('2026-12-20T23:00:00Z'); // maandag 21 december 00:00 in Amsterdam
  const gv = (h.lees('powerups.json').UA || []).find((p) => p.item === 'gouden_verbond');
  h.ok(kas0().saldo === 0 && ['UA', 'UB'].every((id) => heeft(id, ['korstverstevig', 'zegen', 'dubbele_eer', 'gouden_korst', 'gouden_verbond'])) && gv && Math.abs(gv.tot - maandag) < 5000,
    `Gouden Verbond ingewisseld, het teken tot maandag 00:00 (${JSON.stringify(h.lees('powerups.json').UA)})`);
  a = await h.commando('UA', 'ranglijst');
  h.ok(/Alfa[^\n:]*🔗[^\n]*:/.test(a) && /Bravo[^\n:]*🔗[^\n]*:/.test(a) && !/Charlie[^\n:]*🔗/.test(a), `de ranglijst: het teken achter Alfa en Bravo (${a.slice(0, 400)})`);

  // Op pauze wisselt er niets in, ook niet na een ronde. Na de pauze wisselt de volgende ronde de volle kas één keer in,
  // met één kanaalregel (final review M1).
  h.schrijf('powerups.json', {});
  h.index.saveInstellingen({ alliantiesActief: false });
  zetKas(30);
  await h.commando('UA', 'kas doel verbondsschild');
  h.ok(kas0().saldo === 30 && powerups('UA').length === 0, 'verbonden op pauze: de kas wisselt niet in');
  const schildregels = () => posten().filter((t) => t === SCHILDREGEL).length;
  const schildVoor = schildregels();
  await ronde();
  h.ok(kas0().saldo === 30 && powerups('UA').length === 0 && muntJson().laatsteRun?.status === 'klaar',
    `verbonden op pauze: ook na een ronde niets ingewisseld (${JSON.stringify(kas0())})`);
  h.index.saveInstellingen({ alliantiesActief: true });
  await ronde();
  h.ok(kas0().saldo === 0 && ['UA', 'UB'].every((id) => heeft(id, ['zegen', 'vloekvrij', 'terugslagvrij'])),
    `na de pauze wisselt de volgende ronde de volle kas in (${JSON.stringify(kas0())})`);
  for (let i = 0; i < 300 && schildregels() === schildVoor; i++) await h.wacht(50);
  await ronde();
  await h.wacht(2500); // ruim na de Slack-limiter (één bericht per 1,2 s): een tweede regel stond er dan al
  h.ok(kas0().saldo === 0 && schildregels() === schildVoor + 1,
    `na de pauze één keer ingewisseld met één kanaalregel, ook na nog een ronde (${JSON.stringify(posten().slice(-3))})`);
  h.schrijf('powerups.json', {});

  // Het verbond houdt op: het saldo naar de Vetpot, met een boeking en één regel.
  zetKas(12);
  h.schrijf('munt.json', { ...muntJson(), boekingen: [] });
  await h.commando('UA', 'alliantie verbreek');
  h.ok(gelijk(kasJson().kassen, {}) && h.lees('vetpot.json').pot === 22, `opgeheven: de kas weg, de Vetpot 10 + 12 (${JSON.stringify(h.lees('vetpot.json'))})`);
  h.ok(muntJson().boekingen.some((b) => gelijk(b, { van: 'kas:0', naar: GOD, bedrag: 12, soort: 'kas' })), `een boeking kas → Kroket God van 12 (${JSON.stringify(muntJson().boekingen)})`);
  h.ok(await wachtOpPost('🔗 De kas van het verbond van Alfa en Bravo gaat naar de Vetpot: 12 kroketpunten.'), 'de kanaalregel bij het opheffen, precies');
  a = await h.commando('UC', `wallet koppel ${kasAdres0}`);
  h.ok(/adres van een verbondskas/.test(a), `koppel: het adres van een opgeheven kas blijft geweigerd (${a.trim()})`);
  // R32: zit de Vetpot bijna vol, dan noemt de regel wat er echt in landde (tot het plafond van 50); de boeking naar de
  // Kroket God blijft het hele saldo. Landt er niets (de pot is vol), dan geen regel, zoals bij een lege kas.
  const ophefRegel = (n) => `🔗 De kas van het verbond van Alfa en Bravo gaat naar de Vetpot: ${n} kroketpunten.`;
  const zetKasN = (nummer, saldo) => {
    const s = kasJson();
    h.schrijf('verbondskas.json', { ...s, kassen: { ...s.kassen, [nummer]: { ...s.kassen[nummer], saldo, inleg: { UB: saldo } } } });
  };
  await h.commando('UA', 'alliantie Bravo');
  h.ok(kasJson().kassen['1']?.saldo === 0, `een nieuw verbond, een nieuwe kas (${JSON.stringify(kasJson().kassen)})`);
  zetKasN(1, 12);
  h.schrijf('vetpot.json', { pot: 45, geopend: true });
  h.schrijf('munt.json', { ...muntJson(), boekingen: [] });
  const twaalfVoor = posten().filter((t) => t === ophefRegel(12)).length;
  await h.commando('UA', 'alliantie verbreek');
  h.ok(h.lees('vetpot.json').pot === 50 && muntJson().boekingen.some((b) => gelijk(b, { van: 'kas:1', naar: GOD, bedrag: 12, soort: 'kas' })),
    `bijna vol: de Vetpot op 50, de boeking het hele saldo (${JSON.stringify({ pot: h.lees('vetpot.json').pot, boekingen: muntJson().boekingen })})`);
  h.ok(await wachtOpPost(ophefRegel(5)) && posten().filter((t) => t === ophefRegel(12)).length === twaalfVoor,
    `de regel noemt wat er landde: 5 kroketpunten (${JSON.stringify(posten().slice(-2))})`);
  await h.commando('UA', 'alliantie Bravo');
  zetKasN(2, 3);
  h.schrijf('munt.json', { ...muntJson(), boekingen: [] });
  const postsVoorVol = h.posts.length;
  await h.commando('UA', 'alliantie verbreek');
  const potVol = h.lees('vetpot.json').pot;
  const boekingenVol = muntJson().boekingen; // nu meteen: een ronde op de keten ruimt ze daarna op
  const drieGepost = await wachtOpPost(ophefRegel(3)); // wacht de volle 15 s: een regel zou er dan al zijn
  h.ok(!drieGepost && potVol === 50 && boekingenVol.some((b) => gelijk(b, { van: 'kas:2', naar: GOD, bedrag: 3, soort: 'kas' }))
    && !h.posts.slice(postsVoorVol).some((p) => /gaat naar de Vetpot/.test(p.text)),
    `de pot vol: niets erbij, geen regel, wel de boeking van 3 (${JSON.stringify({ drieGepost, potVol, boekingenVol, nieuw: h.posts.slice(postsVoorVol).map((p) => p.text.slice(0, 80)) })})`);

  // help kent de kas; de kroketprompts hebben geen kas-commando's (en dus geen beheer van de kas).
  const help2 = await h.commando('UA', 'help');
  h.ok(/\/kroketgod kas doel verbondskanon\|verbondseer\|verbondsschild\|gouden_verbond/.test(help2) && /\/kroketgod kas\b/.test(help2), '/kroketgod help noemt kas en kas doel');
  // In Het Kanaal van De Tempel: de commandohulp kent kas en biedt bij kas doel de vier beloningen als keuze (geen leden).
  const regelsUA = h.index.appStand('UA').commandoregels || [];
  h.ok(regelsUA.some((r) => r.gebruik === 'kas') && regelsUA.some((r) => r.gebruik === 'kas doel verbondskanon|verbondseer|verbondsschild|gouden_verbond' && !r.admin),
    `commandohulp: kas en kas doel met de vier keuzes (${JSON.stringify(regelsUA.filter((r) => /^kas/.test(r.gebruik)))})`);
  await h.commando('UA', 'kroketprompts');
  const prompts2 = JSON.stringify(h.antwoorden.at(-1));
  h.ok(!/kas doel|\bkas (?:zet|leeg|wis|beheer)/.test(prompts2) && !h.index.geheimeCommandos('UA').some((r) => /^kas\b/.test(r.cmd)), 'kroketprompts: geen kas-beheercommando\'s');

  // ── 12b. Koppelen vanuit MetaMask (app/krok.html): de stand geeft een eenmalige code mee aan de knop "Zet KROK in
  // MetaMask"; met één handtekening over het koppelbericht koppelt het lid zijn wallet, zonder kopiëren en plakken ──
  {
    const { Wallet } = require('ethers');
    const { koppelBericht } = require(path.join(repo, 'lib', 'muntkoppelcode.js'));
    const koppelVia = h.index.muntKoppelViaMetaMask;
    const nuContract = muntJson().contract; // stap 10 zette een nieuw contract op de proefketen
    h.ok(typeof koppelVia === 'function', 'muntKoppelViaMetaMask staat in de rooktest-export');
    const code = h.index.appStand('UB').munt.koppelcode;
    h.ok(typeof code === 'string' && /^\d+\.[0-9a-z]+\.[A-Za-z0-9_-]{32}$/.test(code), `stand: een koppelcode voor de knop (${code})`);
    h.ok(new RegExp(`krok\\.html\\?c=${nuContract}&amp;k=\\d+\\.[0-9a-z]+\\.[A-Za-z0-9_-]{32}"`).test(ikVan('UB')), 'Ik: de knop "Zet KROK in MetaMask" draagt contract en code');
    const voor = muntJson().leden.UB.eigen;
    const mm = Wallet.createRandom();
    const instellingenVoor = h.lees('instellingen.json');
    h.schrijf('instellingen.json', { ...instellingenVoor, appToegang: 'eigenaar' });
    let u = await koppelVia({ code, adres: mm.address, handtekening: await mm.signMessage(koppelBericht(code)) });
    h.ok(!u.ok && /geen toegang/.test(u.tekst) && muntJson().leden.UB.eigen === voor, `zonder toegang tot De Tempel koppelt niets (${u.tekst})`);
    h.schrijf('instellingen.json', { ...instellingenVoor, appToegang: 'iedereen' });
    u = await koppelVia({ code, adres: mm.address, handtekening: await Wallet.createRandom().signMessage(koppelBericht(code)) });
    h.ok(!u.ok && /handtekening/.test(u.tekst) && muntJson().leden.UB.eigen === voor, `een vreemde handtekening koppelt niets (${u.tekst})`);
    u = await koppelVia({ code: 'x', adres: mm.address, handtekening: await mm.signMessage(koppelBericht(code)) });
    h.ok(!u.ok && /klopt niet/.test(u.tekst), `een kapotte code koppelt niets (${u.tekst})`);
    const metDeHand = Wallet.createRandom(); // eerst met de hand gekoppeld, daarna toch de knop
    await h.commando('UB', `wallet koppel ${metDeHand.address}`);
    u = await koppelVia({ code, adres: metDeHand.address, handtekening: await metDeHand.signMessage(koppelBericht(code)) });
    h.ok(u.ok && /al gekoppeld/.test(u.tekst) && muntJson().leden.UB.eigen === metDeHand.address, `een wallet die al met de hand gekoppeld is: al gekoppeld, geen fout (${u.tekst})`);
    const logVoor = log.length;
    u = await koppelVia({ code, adres: mm.address.toLowerCase(), handtekening: await mm.signMessage(koppelBericht(code)) });
    h.ok(u.ok && /^Gekoppeld/.test(u.tekst) && u.tekst.includes(mm.address), `de eigen handtekening koppelt (${u.tekst})`);
    h.ok(muntJson().leden.UB.eigen === mm.address && muntJson().leden.UB.kroketVoorContract === nuContract, 'munt.json: UB heeft de MetaMask-wallet, in checksum-vorm');
    h.ok(/koppelde een eigen wallet \(via de knop\)/.test(log.slice(logVoor)) && !log.slice(logVoor).includes(mm.address), 'log: wie koppelde via de knop, zonder adres');
    u = await koppelVia({ code, adres: mm.address, handtekening: await mm.signMessage(koppelBericht(code)) });
    h.ok(u.ok && /al gekoppeld/.test(u.tekst) && muntJson().leden.UB.eigen === mm.address, `dezelfde code en wallet nog eens (de pagina is opnieuw geladen): al gekoppeld (${u.tekst})`);
    const ander = Wallet.createRandom();
    u = await koppelVia({ code, adres: ander.address, handtekening: await ander.signMessage(koppelBericht(code)) });
    h.ok(!u.ok && /al gebruikt/.test(u.tekst) && muntJson().leden.UB.eigen === mm.address, `dezelfde code met een andere wallet: al gebruikt (${u.tekst})`);
    u = await koppelVia({ code, adres: mm.address, handtekening: await ander.signMessage(koppelBericht(code)) });
    h.ok(!u.ok && !/al gekoppeld/.test(u.tekst), `een gebruikte code met een vreemde handtekening verraadt niet wat er gekoppeld is (${u.tekst})`);
    const codeUA = h.index.appStand('UA').munt.koppelcode;
    u = await koppelVia({ code: codeUA, adres: mm.address, handtekening: await mm.signMessage(koppelBericht(codeUA)) });
    h.ok(!u.ok && /hoort al bij een ander lid/.test(u.tekst), `de wallet van UB via de code van UA: geweigerd (${u.tekst})`);
    await h.commando('UB', 'wallet ontkoppel');
    h.ok(muntJson().leden.UB.eigen === null, 'UB weer terug op de botwallet');
    h.schrijf('instellingen.json', instellingenVoor);
  }

  // ── 13. Nergens de zaadzin of de sleutel van de kraan ──
  const alles = log + JSON.stringify(h.antwoorden) + JSON.stringify(h.ephemeral) + JSON.stringify(h.posts) + JSON.stringify(stats)
    + JSON.stringify(await h.index.bouwDashboardData()) + JSON.stringify(muntJson()) + JSON.stringify(h.index.appStand('UA'))
    + JSON.stringify(h.lees('munthistorie.json')) + JSON.stringify(h.lees('verbondskas.json')) + JSON.stringify(pushes);
  h.ok(!alles.includes(TESTZIN), 'de zaadzin staat nergens in uitvoer, logs, stand, dashboard of munt.json');
  h.ok(!alles.includes(FAUCET_GEHEIM) && !alles.includes(FAUCET_ID) && !kraan.some((k) => alles.includes(k.auth.slice(7))),
    'de sleutel van de kraan (id, geheim en het getekende bewijs) staat nergens in uitvoer, logs, stand of dashboard');
}, { voorStart, klok: KLOK, env: { MUNT_ZAADZIN: TESTZIN, MUNT_RPC: 'http://127.0.0.1:9', KROKET_MUNT_WACHT_MS: '1000' } });
