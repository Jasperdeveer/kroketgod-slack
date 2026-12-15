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
  const voor = muntJson();
  const r = await h.route('POST', '/api/actie', { headers: { authorization: 'Bearer nep' }, body: { actie: 'muntSync' } });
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

  // ── 10. Nergens de zaadzin ──
  const alles = log + JSON.stringify(h.antwoorden) + JSON.stringify(h.ephemeral) + JSON.stringify(h.posts) + JSON.stringify(stats)
    + JSON.stringify(muntJson()) + JSON.stringify(h.index.appStand('UA'));
  h.ok(!alles.includes(TESTZIN), 'de zaadzin staat nergens in uitvoer, logs, stand, dashboard of munt.json');
}, { voorStart, klok: KLOK, env: { MUNT_ZAADZIN: TESTZIN, MUNT_RPC: 'http://127.0.0.1:9' } });
