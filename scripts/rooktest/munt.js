// Rooktest: Kroketpunt (KROK), de kroketpunten als memecoin, met de echte index.js en het echte commando.
// - /kroketgod wallet toont het eigen saldo en adres; koppel en ontkoppel bewaren in munt.json, met een u-zin bij elke fout
//   (ongeldig, het adres van een ander lid, de botwallet, het contract), en een kleine-letteradres wordt checksum-vorm.
// - De stand voor De Tempel geeft een lid alleen zijn eigen munt; een ander lid ziet zijn gekoppelde adres nergens.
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
  h.ok(sb.munt.adres === ledenAdres(muntJson().leden.UB.nummer) && !JSON.stringify(sb).includes(EIGEN), 'stand UB: eigen botadres, nergens het adres van UA');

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
  keten.legeBlokken(2);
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
  keten.legeBlokken(2);
  voorS = h.lees('scores.json');
  await ronde();
  const kas = h.lees('verbondskas.json').kassen['0'];
  h.ok(h.lees('scores.json').UA === voorS.UA - 2 && kas.saldo === 2 && kas.inleg.UA === 2 && gelijk(muntJson().boekingen, [BOEKING]),
    `storting in de verbondskas: stand eraf, kas erbij, geen boeking (${JSON.stringify(kas)})`);

  await keten.lidStuurt(EIGEN, VREEMD, 1);
  keten.legeBlokken(2);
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

  // ── 12. Nergens de zaadzin of de sleutel van de kraan ──
  const alles = log + JSON.stringify(h.antwoorden) + JSON.stringify(h.ephemeral) + JSON.stringify(h.posts) + JSON.stringify(stats)
    + JSON.stringify(await h.index.bouwDashboardData()) + JSON.stringify(muntJson()) + JSON.stringify(h.index.appStand('UA'))
    + JSON.stringify(h.lees('munthistorie.json')) + JSON.stringify(h.lees('verbondskas.json')) + JSON.stringify(pushes);
  h.ok(!alles.includes(TESTZIN), 'de zaadzin staat nergens in uitvoer, logs, stand, dashboard of munt.json');
  h.ok(!alles.includes(FAUCET_GEHEIM) && !alles.includes(FAUCET_ID) && !kraan.some((k) => alles.includes(k.auth.slice(7))),
    'de sleutel van de kraan (id, geheim en het getekende bewijs) staat nergens in uitvoer, logs, stand of dashboard');
}, { voorStart, klok: KLOK, env: { MUNT_ZAADZIN: TESTZIN, MUNT_RPC: 'http://127.0.0.1:9', KROKET_MUNT_WACHT_MS: '1000' } });
