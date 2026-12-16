// Tests voor de pushmeldingen (lib/apppush.js), met een stub voor web-push. Run: `npm test`.
// De klok staat altijd vast (nep-nu); de Amsterdamse tijd komt uit Intl, nooit uit de tijdzone van het proces.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'apppush-'));
process.env.KROKET_STATE_DIR = TMP;

const {
  maakPush, maakTikken, koppelPersoonlijk, schoonAbonnement, amsterdamseKlok, vapidOnderwerp, NEUTRAAL,
  SOORTEN, STANDAARD, KAP, MAX_PER_DAG, WACHT_MS, DEMP_MS,
} = require('./apppush.js');
const { FLUISTER } = require('./pushteksten.js');
const { maakKanaalOpslag } = require('./kanaalopslag.js');

const utc = (iso) => Date.parse(iso);
// Een vaste werkdag in de winter (CET, UTC+1): 10:00 Amsterdam.
const DAG = utc('2026-12-14T09:00:00Z');

// Een geldig abonnement zoals de browser het geeft (p256dh 65 bytes, auth 16 bytes, base64url).
const P256 = Buffer.alloc(65, 4).toString('base64url');
const AUTH = Buffer.alloc(16, 7).toString('base64url');
const abo = (n = 1, dienst = 'https://web.push.apple.com') => ({ endpoint: `${dienst}/QGEHEIM${n}`, keys: { p256dh: P256, auth: AUTH } });

// Een stub voor web-push: onthoudt wat hij moest versturen; fouten per endpoint (statusCode) instelbaar.
function nepWebpush() {
  const verstuurd = [];
  const fouten = new Map();
  let gemaakt = 0;
  return {
    verstuurd, fouten,
    get gemaakt() { return gemaakt; },
    generateVAPIDKeys() { gemaakt += 1; return { publicKey: `PUBLIEK${gemaakt}`, privateKey: `PRIVE${gemaakt}` }; },
    async sendNotification(sub, inhoud, opties) {
      const f = fouten.get(sub.endpoint);
      if (f) { const e = new Error('Received unexpected response code'); Object.assign(e, f, { endpoint: sub.endpoint, body: 'geheim' }); throw e; }
      verstuurd.push({ sub, inhoud: JSON.parse(inhoud), opties });
    },
  };
}

// Een push met een opslag in het geheugen (zoals index.js het met apppush.json doet).
function maak({ tijd = DAG, ...over } = {}) {
  const webpush = nepWebpush();
  const opslag = { data: undefined, schrijfbeurten: 0 };
  const klok = { tijd };
  const logs = [];
  const push = maakPush({
    webpush,
    lees: () => opslag.data,
    schrijf: (d) => { opslag.schrijfbeurten += 1; opslag.data = JSON.parse(JSON.stringify(d)); },
    nu: () => klok.tijd,
    tijdzone: 'Europe/Amsterdam',
    log: (...a) => logs.push(a.join(' ')),
    ...over,
  });
  return { push, webpush, opslag, klok, logs };
}

// Acht meldingen van verschillende soorten op één dag (aanval 3, fluister 3, eer 2): dan zit het totaal vol.
async function vulDag(push, userId) {
  for (const soort of ['aanval', 'aanval', 'aanval', 'fluister', 'fluister', 'fluister', 'eer', 'eer']) {
    assert.equal(await push.stuur(userId, soort, `${soort}!`, 'kanaal'), 'verstuurd', soort);
  }
}

test('negende melding op een dag geeft dagmax: hoogstens 8 per lid over alle soorten samen', async () => {
  const { push, webpush } = maak();
  assert.equal(MAX_PER_DAG, 8);
  assert.equal(push.abonneer('U1', abo()), true);
  await vulDag(push, 'U1');
  assert.equal(await push.stuur('U1', 'weekvijand', 'au', 'kanaal'), 'dagmax');
  assert.equal(await push.stuur('U1', 'persoonlijk', 'x', 'postvak'), 'dagmax');
  assert.equal(webpush.verstuurd.length, 8);
  // Een ander lid heeft zijn eigen teller.
  push.abonneer('U2', abo(2));
  assert.equal(await push.stuur('U2', 'winst', 'zakgeld', 'heiligdom'), 'verstuurd');
});

test('elke soort heeft zijn eigen dagkap, binnen het totaal van 8', async () => {
  assert.deepEqual(KAP, { persoonlijk: 3, fluister: 3, eer: 2, aanval: 3, troon: 1, ingehaald: 1, titel: 1, seintje: 2, moment: 2, winst: 2, weekvijand: 2, munt: 3 });
  for (const [soort, kap] of Object.entries(KAP)) {
    const { push, webpush } = maak();
    push.abonneer('U1', abo());
    push.zetVoorkeur('U1', soort, true); // ingehaald staat standaard uit
    for (let i = 0; i < kap; i++) assert.equal(await push.stuur('U1', soort, `${soort} ${i}`, 'kanaal'), 'verstuurd', `${soort} ${i}`);
    assert.equal(await push.stuur('U1', soort, `${soort} te veel`, 'kanaal'), 'dagmax', soort);
    // Een andere soort mag nog wel: de kap van de één eet het totaal niet op.
    const ander = soort === 'aanval' ? 'eer' : 'aanval';
    assert.equal(await push.stuur('U1', ander, 'nog wel', 'kanaal'), 'verstuurd', `${ander} na ${soort}`);
    assert.equal(webpush.verstuurd.length, kap + 1);
  }
});

test('de kap per soort telt de volgende Amsterdamse dag opnieuw', async () => {
  const { push, klok } = maak();
  push.abonneer('U1', abo());
  assert.equal(await push.stuur('U1', 'troon', 'x', 'kanaal'), 'verstuurd');
  assert.equal(await push.stuur('U1', 'troon', 'x', 'kanaal'), 'dagmax');
  klok.tijd = utc('2026-12-15T09:00:00Z');
  assert.equal(await push.stuur('U1', 'troon', 'x', 'kanaal'), 'verstuurd');
});

test('om 22:30 en 07:59 Amsterdam geeft nacht; om 08:00 verstuurd', async () => {
  const { push, webpush, klok } = maak();
  push.abonneer('U1', abo());
  klok.tijd = utc('2026-12-14T21:30:00Z'); // 22:30 CET
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'nacht');
  klok.tijd = utc('2026-12-15T06:59:59Z'); // 07:59:59 CET
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'nacht');
  klok.tijd = utc('2026-12-15T07:00:00Z'); // 08:00 CET
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
  klok.tijd = utc('2026-12-15T20:59:59Z'); // 21:59:59 CET
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
  klok.tijd = utc('2026-12-15T21:00:00Z'); // 22:00 CET
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'nacht');
  assert.equal(webpush.verstuurd.length, 2);
  // Niets nagestuurd: na de nacht staat er niets in een wachtrij.
  klok.tijd = utc('2026-12-16T07:00:00Z');
  assert.equal(webpush.verstuurd.length, 2);
});

test('dagteller loopt over de Amsterdamse middernacht, ook rond de zomertijd', async () => {
  // Zondag 29 maart 2026 gaat de klok om 02:00 CET naar 03:00 CEST (01:00 UTC).
  assert.deepEqual(amsterdamseKlok(utc('2026-03-28T22:59:59Z')), { dag: '2026-03-28', uur: 23, minuut: 59, seconde: 59 });
  assert.deepEqual(amsterdamseKlok(utc('2026-03-28T23:00:00Z')), { dag: '2026-03-29', uur: 0, minuut: 0, seconde: 0 });
  assert.deepEqual(amsterdamseKlok(utc('2026-03-29T00:59:59Z')), { dag: '2026-03-29', uur: 1, minuut: 59, seconde: 59 });
  assert.deepEqual(amsterdamseKlok(utc('2026-03-29T01:00:00Z')), { dag: '2026-03-29', uur: 3, minuut: 0, seconde: 0 });
  assert.deepEqual(amsterdamseKlok(utc('2026-03-29T22:00:00Z')), { dag: '2026-03-30', uur: 0, minuut: 0, seconde: 0 });

  const { push, klok } = maak();
  push.abonneer('U1', abo());
  klok.tijd = utc('2026-03-28T20:59:00Z'); // zaterdag 21:59 CET
  await vulDag(push, 'U1');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'dagmax');
  // Zondag 07:59 CEST is 05:59 UTC: nog nacht (met een vaste UTC+1 zou het 06:59 zijn, ook nacht, maar zie hieronder).
  klok.tijd = utc('2026-03-29T05:59:00Z');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'nacht');
  // Zondag 08:00 CEST is 06:00 UTC: een nieuwe Amsterdamse dag, dus weer acht. (Een vaste UTC+1 zou 07:00 zeggen: nacht.)
  klok.tijd = utc('2026-03-29T06:00:00Z');
  await vulDag(push, 'U1');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'dagmax');
  // Zondag 21:59 CEST (19:59 UTC) is nog dezelfde dag; maandag 08:00 CEST (06:00 UTC) een nieuwe.
  klok.tijd = utc('2026-03-29T19:59:00Z');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'dagmax');
  klok.tijd = utc('2026-03-30T06:00:00Z');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
});

test('persoonlijk krijgt altijd de neutrale tekst', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  assert.equal(NEUTRAAL, 'De Kroket God heeft iets voor u');
  await push.stuur('U1', 'persoonlijk', 'U staat voor het tribunaal wegens lafheid', { naam: 'kanaal', ts: '1765400000.000100' });
  await push.stuur('U1', 'persoonlijk', undefined, 'postvak');
  await push.stuur('U1', 'winst', 'U ontving uw zakgeld: 5 punten', 'heiligdom');
  const [a, b, c] = webpush.verstuurd.map((v) => v.inhoud);
  assert.deepEqual(a, { titel: 'De Kroket God', tekst: NEUTRAAL, soort: 'persoonlijk', scherm: 'kanaal', ts: '1765400000.000100' });
  assert.deepEqual(b, { titel: 'De Kroket God', tekst: NEUTRAAL, soort: 'persoonlijk', scherm: 'postvak' });
  assert.deepEqual(c, { titel: 'De Kroket God', tekst: 'U ontving uw zakgeld: 5 punten', soort: 'winst', scherm: 'heiligdom' });
});

test('soort uit geeft uit', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  assert.deepEqual(push.voorkeuren('U1'), STANDAARD);
  assert.deepEqual(push.zetVoorkeur('U1', 'weekvijand', false), { ...STANDAARD, weekvijand: false });
  assert.equal(await push.stuur('U1', 'weekvijand', 'au', 'kanaal'), 'uit');
  assert.equal(await push.stuur('U1', 'winst', 'joepie', 'heiligdom'), 'verstuurd');
  assert.equal(webpush.verstuurd.length, 1);
  // Onbekende soort of geen boolean: geweigerd, niets veranderd.
  assert.equal(push.zetVoorkeur('U1', 'reclame', true), null);
  assert.equal(push.zetVoorkeur('U1', 'winst', 'ja'), null);
  assert.deepEqual(push.voorkeuren('U1'), { ...STANDAARD, weekvijand: false });
  assert.deepEqual(push.voorkeuren('U2'), STANDAARD);
  await assert.rejects(push.stuur('U1', 'reclame', 'koop', 'heiligdom'), TypeError);
});

test('410 van de pushdienst verwijdert het abonnement', async () => {
  const { push, webpush, opslag, logs } = maak();
  push.abonneer('U1', abo(1));
  push.abonneer('U1', abo(2));
  push.abonneer('U1', abo(3));
  webpush.fouten.set(abo(1).endpoint, { statusCode: 410 });
  webpush.fouten.set(abo(2).endpoint, { statusCode: 404 });
  webpush.fouten.set(abo(3).endpoint, { statusCode: 500 });
  // Niets kwam aan: de melding telt niet mee voor de dag.
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'mislukt');
  assert.deepEqual(opslag.data.abonnementen.U1.map((a) => a.endpoint), [abo(3).endpoint]);
  assert.equal(logs.length, 1);
  assert.equal(logs[0], '⚠️ Push mislukt: HTTP 500'); // nooit voor wie: ook niet bij een push die maar één lid krijgt
  // Weer bereikbaar: twee keer winst verstuurd (de kap van winst), de mislukte telde dus niet.
  webpush.fouten.clear();
  for (let i = 0; i < 2; i++) assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'dagmax');
  // Alleen nog een verlopen toestel: weg, en dan is er geen abonnement meer.
  const { push: p2, webpush: w2 } = maak();
  p2.abonneer('U9', abo(3));
  w2.fouten.set(abo(3).endpoint, { statusCode: 410 });
  assert.equal(await p2.stuur('U9', 'winst', 'x', 'heiligdom'), 'geen-abonnement');
  assert.equal(await p2.stuur('U9', 'winst', 'x', 'heiligdom'), 'geen-abonnement');
});

test('in de log nooit een endpoint, sleutel of auth-geheim', async () => {
  const { push, webpush, logs } = maak();
  push.abonneer('U1', abo(1));
  webpush.fouten.set(abo(1).endpoint, { statusCode: 413 });
  await push.stuur('U1', 'winst', 'x', 'heiligdom');
  webpush.fouten.set(abo(1).endpoint, { code: 'ECONNRESET' });
  await push.stuur('U1', 'winst', 'x', 'heiligdom');
  assert.equal(logs.length, 2);
  for (const regel of logs) {
    for (const geheim of ['QGEHEIM', P256, AUTH, 'PRIVE', 'geheim', 'web.push.apple.com']) assert.ok(!regel.includes(geheim), `${geheim} in "${regel}"`);
  }
});

test('een fout zonder statuscode (geen WebPushError): naam en melding op één regel, zonder endpoint of stuurtekens', async () => {
  const { push, webpush, logs } = maak();
  push.abonneer('U1', abo(1));
  webpush.sendNotification = async (sub) => {
    throw new Error(`Vapid subject is not a valid URL.\r\n⚠️ Push naar U2 mislukt: vals\u001b[31m ${sub.endpoint} ${'A'.repeat(43)}`);
  };
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'mislukt');
  webpush.sendNotification = async () => { throw new TypeError('kapot'); };
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'mislukt');
  assert.equal(logs.length, 2);
  assert.match(logs[0], /^⚠️ Push mislukt: Error: Vapid subject is not a valid URL\. ⚠️ Push naar U2 mislukt: vals/);
  assert.equal(logs[1], '⚠️ Push mislukt: TypeError: kapot');
  for (const regel of logs) {
    assert.doesNotMatch(regel, /[\u0000-\u001f\u007f-\u009f]/, JSON.stringify(regel));
    for (const geheim of ['QGEHEIM', 'web.push.apple.com', 'AAAAAAAAAAAAAAAAAAAA']) assert.ok(!regel.includes(geheim), `${geheim} in "${regel}"`);
  }
});

test('een netwerkfout (DNS, verbinding) noemt alleen de code: geen host of adres van de pushdienst', async () => {
  const { push, webpush, logs } = maak();
  push.abonneer('U1', abo(1));
  const fouten = [
    Object.assign(new Error('getaddrinfo ENOTFOUND web.push.apple.com'), { code: 'ENOTFOUND', errno: -3008, syscall: 'getaddrinfo', hostname: 'web.push.apple.com' }),
    Object.assign(new Error('connect ECONNREFUSED 17.253.144.10:443'), { code: 'ECONNREFUSED', syscall: 'connect', address: '17.253.144.10', port: 443 }),
    new Error('verbinding met fcm.googleapis.com (142.250.179.10) verbroken'), // zonder code: host en adres gemaskeerd
  ];
  for (const f of fouten) {
    webpush.sendNotification = async () => { throw f; };
    assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'mislukt');
  }
  assert.deepEqual(logs.slice(0, 2), ['⚠️ Push mislukt: ENOTFOUND', '⚠️ Push mislukt: ECONNREFUSED']);
  for (const regel of logs) {
    for (const geheim of ['web.push.apple.com', '17.253.144.10', 'fcm.googleapis.com', '142.250.179.10', 'googleapis']) assert.ok(!regel.includes(geheim), `${geheim} in "${regel}"`);
  }
  assert.match(logs[2], /^⚠️ Push mislukt: Error: verbinding met … \(…\) verbroken$/);
});

test('vapid-sleutels worden één keer gemaakt en daarna hergebruikt', async () => {
  const { push, webpush, opslag } = maak();
  assert.equal(webpush.gemaakt, 0); // pas als ze nodig zijn
  const [a, b] = await Promise.all([push.publiekeSleutel(), push.publiekeSleutel()]);
  assert.equal(a, 'PUBLIEK1');
  assert.equal(b, 'PUBLIEK1');
  push.abonneer('U1', abo());
  await push.stuur('U1', 'winst', 'x', 'heiligdom');
  assert.equal(webpush.gemaakt, 1);
  assert.deepEqual(opslag.data.vapid, { publicKey: 'PUBLIEK1', privateKey: 'PRIVE1' });
  assert.deepEqual(webpush.verstuurd[0].opties.vapidDetails, { subject: 'mailto:beheer@localhost', publicKey: 'PUBLIEK1', privateKey: 'PRIVE1' });
  // Een nieuwe start met hetzelfde bestand maakt niets nieuws.
  const tweede = nepWebpush();
  const p2 = maakPush({ webpush: tweede, lees: () => opslag.data, schrijf: (d) => { opslag.data = d; }, nu: () => DAG });
  assert.equal(await p2.publiekeSleutel(), 'PUBLIEK1');
  assert.equal(tweede.gemaakt, 0);
});

test('web-push mag als belofte binnenkomen (een ES-module via import())', async () => {
  const webpush = nepWebpush();
  let data;
  const push = maakPush({ webpush: Promise.resolve(webpush), lees: () => data, schrijf: (d) => { data = d; }, nu: () => DAG });
  push.abonneer('U1', abo());
  assert.equal(await push.publiekeSleutel(), 'PUBLIEK1');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
  // Een mislukte import geeft geen onafgehandelde afwijzing, alleen een fout bij gebruik; de dagteller blijft staan.
  const kapot = maakPush({ webpush: Promise.reject(new Error('geen module')), lees: () => data, schrijf: (d) => { data = d; }, nu: () => DAG });
  await new Promise((r) => { setImmediate(r); });
  await assert.rejects(kapot.stuur('U1', 'winst', 'x', 'heiligdom'), /geen module/);
  assert.equal(data.teller.U1.n, 1);
});

test('zonder abonnement: geen-abonnement, en de pushdienst hoort niets', async () => {
  const { push, webpush, klok } = maak();
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'geen-abonnement');
  klok.tijd = utc('2026-12-14T23:00:00Z'); // ook 's nachts
  assert.equal(await push.stuur('U1', 'persoonlijk', 'x', 'postvak'), 'geen-abonnement');
  assert.equal(webpush.verstuurd.length, 0);
  assert.equal(webpush.gemaakt, 0);
});

test('de dagteller telt per lid, niet per toestel', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo(1));
  push.abonneer('U1', abo(2, 'https://fcm.googleapis.com/fcm/send'));
  await vulDag(push, 'U1');
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'dagmax');
  assert.equal(webpush.verstuurd.length, 16);
  // Eén toestel weg (410), het andere kreeg hem: telt als verstuurd.
  const { push: p2, webpush: w2 } = maak();
  p2.abonneer('U1', abo(1));
  p2.abonneer('U1', abo(2));
  w2.fouten.set(abo(1).endpoint, { statusCode: 410 });
  assert.equal(await p2.stuur('U1', 'winst', 'x', 'heiligdom'), 'verstuurd');
  assert.equal(w2.verstuurd.length, 1);
});

test('meldingen tegelijk komen samen niet over de kap per soort of het totaal', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  const uit = await Promise.all([1, 2, 3, 4, 5].map(() => push.stuur('U1', 'aanval', 'x', 'kanaal')));
  assert.deepEqual(uit.sort(), ['dagmax', 'dagmax', 'verstuurd', 'verstuurd', 'verstuurd']);
  assert.equal(webpush.verstuurd.length, 3);
  const soorten = ['fluister', 'fluister', 'fluister', 'eer', 'eer', 'moment', 'moment', 'winst', 'winst', 'seintje'];
  const rest = await Promise.all(soorten.map((s) => push.stuur('U1', s, 'x', 'kanaal')));
  assert.equal(rest.filter((r) => r === 'verstuurd').length, 5, JSON.stringify(rest));
  assert.equal(webpush.verstuurd.length, 8);
});

test('de pushdienst bewaart hem hoogstens tot 22:00 en hoogstens vier uur; met een time-out', async () => {
  const { push, webpush, klok } = maak();
  push.abonneer('U1', abo());
  klok.tijd = utc('2026-12-14T07:00:00Z'); // 08:00 CET
  await push.stuur('U1', 'winst', 'x', 'heiligdom');
  klok.tijd = utc('2026-12-14T20:30:00Z'); // 21:30 CET
  await push.stuur('U1', 'winst', 'x', 'heiligdom');
  const [ochtend, avond] = webpush.verstuurd.map((v) => v.opties);
  assert.equal(ochtend.TTL, 4 * 3600);
  assert.equal(avond.TTL, 30 * 60);
  assert.equal(ochtend.timeout, 10_000);
});

test('abonneer: alleen https naar een pushdienst, base64url-sleutels van de goede lengte', () => {
  for (const dienst of ['https://web.push.apple.com', 'https://fcm.googleapis.com/fcm/send', 'https://updates.push.services.mozilla.com/wpush/v2',
    'https://wns2-par02p.notify.windows.com/w']) {
    assert.ok(schoonAbonnement(abo(1, dienst)), dienst);
  }
  // De browser geeft ook expirationTime mee; die en andere velden vallen weg.
  assert.deepEqual(schoonAbonnement({ ...abo(), expirationTime: null, extra: 'x', keys: { ...abo().keys, x: 1 } }), abo());
  const fout = [
    null, 'tekst', {}, { endpoint: abo().endpoint }, { keys: abo().keys },
    { ...abo(), endpoint: 'http://web.push.apple.com/x' },
    { ...abo(), endpoint: 'https://boef.example/x' },
    { ...abo(), endpoint: 'https://push.apple.com.boef.example/x' },
    { ...abo(), endpoint: 'https://127.0.0.1/x' },
    { ...abo(), endpoint: 'https://web.push.apple.com:8443/x' },
    { ...abo(), endpoint: 'https://iemand:geheim@web.push.apple.com/x' },
    { ...abo(), endpoint: `https://web.push.apple.com/${'x'.repeat(1100)}` },
    { ...abo(), endpoint: 'geen url' },
    { ...abo(), keys: { p256dh: P256 } },
    { ...abo(), keys: { p256dh: 'niet+base64/url', auth: AUTH } },
    { ...abo(), keys: { p256dh: Buffer.alloc(64, 1).toString('base64url'), auth: AUTH } },
    { ...abo(), keys: { p256dh: P256, auth: Buffer.alloc(8, 1).toString('base64url') } },
    { ...abo(), keys: { p256dh: P256, auth: 'A'.repeat(200) } },
    { ...abo(), keys: { p256dh: 65, auth: AUTH } },
  ];
  for (const f of fout) assert.equal(schoonAbonnement(f), null, JSON.stringify(f)?.slice(0, 80));
  const { push } = maak();
  assert.equal(push.abonneer('U1', fout[6]), false);
  assert.equal(push.abonneer('', abo()), false);
});

test('hoogstens 10 toestellen per lid; de oudste valt af, en een endpoint hoort bij één lid', async () => {
  const { push, opslag, klok } = maak();
  for (let i = 1; i <= 12; i++) { klok.tijd = DAG + i * 1000; push.abonneer('U1', abo(i)); }
  assert.deepEqual(opslag.data.abonnementen.U1.map((a) => a.endpoint), Array.from({ length: 10 }, (_, i) => abo(i + 3).endpoint));
  // Opnieuw abonneren met een bekend toestel zet het achteraan (het is weer vers), zonder dubbel.
  push.abonneer('U1', abo(3));
  assert.equal(opslag.data.abonnementen.U1.length, 10);
  assert.equal(opslag.data.abonnementen.U1.at(-1).endpoint, abo(3).endpoint);
  // Een ander lid logt in op hetzelfde toestel: het endpoint verhuist.
  push.abonneer('U2', abo(3));
  assert.equal(opslag.data.abonnementen.U1.length, 9);
  assert.ok(!opslag.data.abonnementen.U1.some((a) => a.endpoint === abo(3).endpoint));
  assert.deepEqual(opslag.data.abonnementen.U2.map((a) => a.endpoint), [abo(3).endpoint]);
});

test('afmelden haalt één toestel weg, vergeet alle toestellen van een lid', async () => {
  const { push, opslag } = maak();
  push.abonneer('U1', abo(1));
  push.abonneer('U1', abo(2));
  push.abonneer('U2', abo(3));
  assert.equal(push.afmelden('U2', abo(1).endpoint), false); // niet van hem
  assert.equal(push.afmelden('U1', abo(1).endpoint), true);
  assert.deepEqual(opslag.data.abonnementen.U1.map((a) => a.endpoint), [abo(2).endpoint]);
  assert.equal(push.vergeet('U1'), 1);
  assert.equal(push.vergeet('U1'), 0);
  assert.equal(opslag.data.abonnementen.U1, undefined);
  assert.equal(await push.stuur('U1', 'winst', 'x', 'heiligdom'), 'geen-abonnement');
  assert.equal(await push.stuur('U2', 'winst', 'x', 'heiligdom'), 'verstuurd');
});

test('een onbekend scherm wordt het Heiligdom; een ts alleen in de vorm van Slack', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  await push.stuur('U1', 'winst', 'x', 'javascript:alert(1)');
  await push.stuur('U1', 'winst', 'x', { naam: 'kanaal', ts: '<script>' });
  assert.deepEqual(webpush.verstuurd.map((v) => [v.inhoud.scherm, v.inhoud.ts]), [['heiligdom', undefined], ['kanaal', undefined]]);
});

test('vapidOnderwerp: mailto met het adres uit PUSH_CONTACT, of een https-adres, anders beheer@localhost', () => {
  const logs = [];
  const log = (...a) => logs.push(a.join(' '));
  assert.equal(vapidOnderwerp('', { log }), 'mailto:beheer@localhost');
  assert.equal(vapidOnderwerp(undefined, { log }), 'mailto:beheer@localhost');
  assert.equal(vapidOnderwerp('  tempel@voorbeeld.nl ', { log }), 'mailto:tempel@voorbeeld.nl');
  assert.equal(vapidOnderwerp('mailto:tempel@voorbeeld.nl', { log }), 'mailto:tempel@voorbeeld.nl');
  assert.equal(vapidOnderwerp('https://tempel.voorbeeld.nl/contact', { log }), 'https://tempel.voorbeeld.nl/contact');
  assert.deepEqual(logs, [], 'leeg of geldig: geen logregel');
});

test('PUSH_CONTACT die geen mailto:-adres of https:-URL is: één duidelijke logregel en beheer@localhost', () => {
  for (const fout of ['http://tempel.voorbeeld.nl', 'geen adres', 'mailto:', 'tempel@', '@voorbeeld.nl', 'tempel@voorbeeld',
    'javascript:alert(1)', 'https://', 'mailto:te mpel@voorbeeld.nl', 'tempel@voorbeeld.nl\r\nvals']) {
    const logs = [];
    assert.equal(vapidOnderwerp(fout, { log: (...a) => logs.push(a.join(' ')) }), 'mailto:beheer@localhost', JSON.stringify(fout));
    // Altijd dezelfde regel: de waarde zelf komt niet in de log.
    assert.deepEqual(logs, ['⚠️ PUSH_CONTACT in .env is geen mailadres (mailto:) of https-adres; de pushdiensten krijgen mailto:beheer@localhost.'], JSON.stringify(fout));
  }
});

// ── Eigen tikken ──
test('een tik telt twee minuten; de middleware herkent knop, venster, commando, eigen bericht en reactie', async () => {
  let t = DAG;
  const tikken = maakTikken({ nu: () => t });
  tikken.tik('U1');
  assert.equal(tikken.recent('U1'), true);
  assert.equal(tikken.recent('U2'), false);
  t += 2 * 60_000 - 1;
  assert.equal(tikken.recent('U1'), true);
  t += 1;
  assert.equal(tikken.recent('U1'), false);

  const gevallen = [
    [{ body: { type: 'block_actions', user: { id: 'UA' } } }, 'UA'],
    [{ body: { type: 'view_submission', user: { id: 'UB' } } }, 'UB'],
    [{ body: { type: 'view_closed', user: { id: 'UC' } } }, 'UC'],
    [{ body: { command: '/kroketgod', user_id: 'UD' } }, 'UD'],
    [{ body: {}, event: { type: 'message', user: 'UE', text: 'hoi' } }, 'UE'],
    [{ body: {}, event: { type: 'reaction_added', user: 'UF', reaction: 'kroket' } }, 'UF'],
    [{ body: {}, event: { type: 'message', user: 'UG', bot_id: 'B1', text: 'persona' } }, null],
    [{ body: {}, event: { type: 'message', subtype: 'message_changed', message: { user: 'UH' } } }, null],
    [{ body: {}, event: { type: 'member_joined_channel', user: 'UI' } }, null],
    [{ body: { type: 'block_suggestion', user: { id: 'UJ' } } }, null],
  ];
  for (const [args, wie] of gevallen) {
    const tk = maakTikken({ nu: () => t });
    let door = false;
    await tk.middleware({ ...args, next: async () => { door = true; } });
    assert.equal(door, true);
    for (const id of ['UA', 'UB', 'UC', 'UD', 'UE', 'UF', 'UG', 'UH', 'UI', 'UJ']) assert.equal(tk.recent(id), id === wie, `${JSON.stringify(args)} → ${id}`);
  }
});

// ── Persoonlijk: uit het postvak en uit kanaalberichten ──
function nepPostvak() {
  const haken = [];
  return {
    bijNieuw(fn) { haken.push(fn); return () => haken.splice(haken.indexOf(fn), 1); },
    nieuw(userId, bericht = { text: 'x' }) { for (const fn of haken.slice()) fn(userId, bericht); },
    get haken() { return haken.length; },
  };
}

let mapTeller = 0;
// later: standaard meteen (zoals vóór de demping); met `wachtrij: true` blijft hij staan tot de test hem afspeelt.
function koppel({ tijd = DAG, gedempt, wachtrij = false } = {}) {
  const klok = { tijd };
  const gestuurd = [];
  const wachtend = [];
  const tikken = maakTikken({ nu: () => klok.tijd });
  const postvak = nepPostvak();
  mapTeller += 1;
  const opslag = maakKanaalOpslag({ map: path.join(TMP, `kanaal${mapTeller}`), kanaalId: 'CTEST', nu: () => klok.tijd });
  const later = wachtrij ? (fn, ms) => { wachtend.push({ fn, ms }); } : (fn) => fn();
  const los = koppelPersoonlijk({ stuur: (...a) => gestuurd.push(a), opslag, postvak, tikken, nu: () => klok.tijd, later, ...(gedempt && { gedempt }) });
  const ts = (ms, us = 0) => `${Math.floor(ms / 1000)}.${String(us).padStart(6, '0')}`;
  // Speel de wachtende meldingen af, met de klok WACHT_MS verder.
  const speelAf = () => { klok.tijd += WACHT_MS; for (const w of wachtend.splice(0)) w.fn(); };
  return { klok, gestuurd, tikken, postvak, opslag, los, ts, wachtend, speelAf };
}

test('een postvakbericht geeft persoonlijk, behalve na een eigen tik', () => {
  const { klok, gestuurd, tikken, postvak, los } = koppel();
  postvak.nieuw('U1');
  assert.deepEqual(gestuurd, [['U1', 'persoonlijk', NEUTRAAL, 'postvak']]);
  // Het antwoord op een eigen knop, commando of venster (in Slack of in de app): geen melding.
  tikken.tik('U2');
  klok.tijd += 90_000;
  postvak.nieuw('U2');
  assert.equal(gestuurd.length, 1);
  // Twee minuten na de tik is een postvakbericht weer iets van een ander.
  klok.tijd += 31_000;
  postvak.nieuw('U2');
  assert.deepEqual(gestuurd.at(-1), ['U2', 'persoonlijk', NEUTRAAL, 'postvak']);
  // Twee berichten vlak na elkaar (zelfde neutrale tekst): één melding per minuut.
  klok.tijd += 30_000;
  postvak.nieuw('U2');
  assert.equal(gestuurd.length, 2);
  klok.tijd += 31_000;
  postvak.nieuw('U2');
  assert.equal(gestuurd.length, 3);
  los();
  postvak.nieuw('U3');
  assert.equal(gestuurd.length, 3);
  assert.equal(postvak.haken, 0);
});

test('een mention: alleen een nieuw, vers bericht van een ander; import, herstel en bewerken sturen niets', () => {
  const { klok, gestuurd, tikken, opslag, ts } = koppel();
  // Import van de geschiedenis: een oud Slack-bericht met een mention, nieuw voor de opslag.
  opslag.zet({ ts: ts(DAG - 3 * 24 * 3600_000), bron: 'slack', user: 'UA', text: 'oud: <@U1> kom eens' });
  // Herstel na een uitval: een bericht van een uur geleden.
  opslag.zet({ ts: ts(DAG - 3600_000), bron: 'slack', user: 'UA', text: 'gemist: <@U1|kees>' });
  // Net 10 minuten en één seconde oud.
  opslag.zet({ ts: ts(DAG - 601_000), bron: 'slack', user: 'UA', text: 'net te oud <@U1>' });
  assert.equal(gestuurd.length, 0);
  // Een vers bericht van een ander in het kanaal.
  const vers = ts(DAG - 5000, 42);
  opslag.zet({ ts: vers, bron: 'slack', user: 'UA', text: 'hee <@U1> en <@U2>, en ik <@UA>' });
  assert.deepEqual(gestuurd, [
    ['U1', 'persoonlijk', NEUTRAAL, { naam: 'kanaal' }],
    ['U2', 'persoonlijk', NEUTRAAL, { naam: 'kanaal' }],
  ]);
  // Hetzelfde bericht nog eens (de gebeurtenis na het antwoord van chat.postMessage, of het herstel elke 10 minuten),
  // een bewerking, een reactie of het weghalen: niets.
  opslag.zet({ ts: vers, bron: 'slack', user: 'UA', text: 'hee <@U1> en <@U2>, en ik <@UA>' });
  opslag.zet({ ts: vers, bron: 'slack', user: 'UA', text: 'hee <@U1> en <@U2>! (bewerkt)', bewerkt: ts(DAG) });
  opslag.werkBij(vers, { text: 'nogmaals <@U1> <@U3>' });
  opslag.reageer(vers, 'kroket', 'U3', true);
  opslag.markeerWeg(vers);
  assert.equal(gestuurd.length, 2);
  // Een antwoord in een draad: de tik opent die draad. U3 noemt zichzelf: niets.
  klok.tijd += 120_000;
  opslag.zet({ ts: ts(klok.tijd - 1000), bron: 'app', user: 'U3', thread_ts: vers, text: '<@U3> <@U4>' });
  assert.deepEqual(gestuurd.slice(2), [['U4', 'persoonlijk', NEUTRAAL, { naam: 'kanaal', ts: vers }]]);
  // Een bericht van de bot (een persona of de Kroket God zelf) noemt ook; in de blokken telt het ook.
  klok.tijd += 120_000;
  opslag.zet({ ts: ts(klok.tijd), bron: 'app', bot: { naam: 'De Kroket God' }, text: 'Hete kroket!',
    blocks: [{ type: 'section', text: { type: 'mrkdwn', text: '<@U5> houdt hem vast' } }] });
  assert.deepEqual(gestuurd.at(-1), ['U5', 'persoonlijk', NEUTRAAL, { naam: 'kanaal' }]);
  // Wie net zelf iets deed (bijv. een commando waar de bot hem in noemt), krijgt geen melding.
  klok.tijd += 120_000;
  tikken.tik('U6');
  opslag.zet({ ts: ts(klok.tijd), bron: 'app', bot: { naam: 'De Kroket God' }, text: '<@U6>\n\nUw duel is beslecht.' });
  assert.equal(gestuurd.at(-1)[0], 'U5');
});

// ── De Tempel 3 (F3): soorten, standaarden, oude voorkeuren, neutrale fluistering, demping ──
test('twaalf soorten (Kroketpunt als twaalfde); alles staat standaard aan behalve ingehaald', () => {
  assert.deepEqual(SOORTEN, ['persoonlijk', 'fluister', 'eer', 'aanval', 'troon', 'ingehaald', 'titel', 'seintje', 'moment', 'winst', 'weekvijand', 'munt']);
  assert.deepEqual(STANDAARD, Object.fromEntries(SOORTEN.map((s) => [s, s !== 'ingehaald'])));
  assert.equal(STANDAARD.munt, true, 'Kroketpunt staat standaard aan');
  assert.deepEqual(Object.keys(KAP), SOORTEN);
  const { push } = maak();
  assert.deepEqual(push.voorkeuren('U9'), STANDAARD);
});

test('ingehaald staat standaard uit: geeft uit, tot het lid hem aanzet', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  assert.equal(await push.stuur('U1', 'ingehaald', '📉 Charlie is u voorbij; u staat nu #3.', 'heiligdom'), 'uit');
  push.zetVoorkeur('U1', 'ingehaald', true);
  assert.equal(await push.stuur('U1', 'ingehaald', '📉 Charlie is u voorbij; u staat nu #3.', 'heiligdom'), 'verstuurd');
  assert.equal(webpush.verstuurd[0].inhoud.tekst, '📉 Charlie is u voorbij; u staat nu #3.');
  assert.equal(webpush.verstuurd[0].inhoud.soort, 'ingehaald');
});

test('oude voorkeuren in apppush.json blijven gelden; nieuwe soorten krijgen hun standaard; een oude teller telt mee', async () => {
  const { push, opslag, webpush } = maak();
  push.abonneer('U1', abo());
  // Zoals apppush.json er vóór F3 uitzag: drie soorten, en een teller zonder soorten.
  opslag.data.voorkeuren.U1 = { persoonlijk: false, winst: true, weekvijand: false, onzin: 'ja' };
  opslag.data.teller.U1 = { dag: '2026-12-14', n: 7 };
  assert.deepEqual(push.voorkeuren('U1'), { ...STANDAARD, persoonlijk: false, weekvijand: false });
  assert.equal(await push.stuur('U1', 'persoonlijk', 'x', 'postvak'), 'uit');
  assert.equal(await push.stuur('U1', 'weekvijand', 'au', 'kanaal'), 'uit');
  assert.equal(await push.stuur('U1', 'eer', '🏅 Alfa eerde u', 'kanaal'), 'verstuurd'); // de achtste van vandaag
  assert.equal(await push.stuur('U1', 'aanval', 'x', 'kanaal'), 'dagmax');
  assert.equal(webpush.verstuurd.length, 1);
  // Een voorkeur zetten bewaart de oude en de nieuwe soorten samen.
  assert.deepEqual(push.zetVoorkeur('U1', 'moment', false), { ...STANDAARD, persoonlijk: false, weekvijand: false, moment: false });
  assert.deepEqual(opslag.data.voorkeuren.U1, { ...STANDAARD, persoonlijk: false, weekvijand: false, moment: false });
});

test('fluister is altijd neutraal: alleen een van de vaste fluisterzinnen gaat de deur uit', async () => {
  const { push, webpush } = maak();
  push.abonneer('U1', abo());
  await push.stuur('U1', 'fluister', 'Alfa fluistert: het wachtwoord is kroket', 'postvak');
  await push.stuur('U1', 'fluister', FLUISTER[2], 'postvak');
  await push.stuur('U1', 'fluister', undefined, 'postvak');
  assert.deepEqual(webpush.verstuurd.map((v) => v.inhoud.tekst), [FLUISTER[0], FLUISTER[2], FLUISTER[0]]);
  assert.deepEqual(webpush.verstuurd.map((v) => [v.inhoud.soort, v.inhoud.scherm]), Array(3).fill(['fluister', 'postvak']));
  // Persoonlijk blijft de ene neutrale tekst, ook met een fluisterzin.
  const { push: p2, webpush: w2 } = maak();
  p2.abonneer('U1', abo());
  await p2.stuur('U1', 'persoonlijk', FLUISTER[1], 'postvak');
  assert.equal(w2.verstuurd[0].inhoud.tekst, NEUTRAAL);
});

test('metAbonnement: de leden met minstens één toestel', () => {
  const { push } = maak();
  assert.deepEqual(push.metAbonnement(), []);
  push.abonneer('U1', abo(1));
  push.abonneer('U2', abo(2));
  push.abonneer('U2', abo(3));
  assert.deepEqual(push.metAbonnement().sort(), ['U1', 'U2']);
  push.vergeet('U1');
  assert.deepEqual(push.metAbonnement(), ['U2']);
});

// Eén gebeurtenis, één push: een kanaalbericht met <@lid> of een postvakkopie geeft een neutrale persoonlijke push,
// maar niet als dezelfde gebeurtenis het lid al een eigen soort stuurde (aanval na een roof, eer, fluister, ...).
test('demping: een themapush eerst, dan geen persoonlijke push voor dat lid (een minuut lang)', async () => {
  assert.equal(WACHT_MS, 5000);
  assert.equal(DEMP_MS, 60_000);
  const klok = { tijd: DAG };
  const { push } = maak({ nu: () => klok.tijd });
  const k = koppel({ gedempt: push.gedempt, wachtrij: true });
  push.abonneer('U1', abo());
  await push.stuur('U1', 'aanval', '🥷 Alfa kraakte uw kluis', 'kanaal');
  klok.tijd += 2000;
  k.klok.tijd = klok.tijd;
  k.postvak.nieuw('U1');
  assert.equal(k.wachtend.length, 0, 'meteen gedempt: er wacht niets');
  // Ook een noeming in een vers kanaalbericht (de roof zelf, met <@U1>) wordt gedempt.
  k.opslag.zet({ ts: k.ts(klok.tijd), bron: 'app', bot: { naam: 'De Kroket God' }, text: '🥷 De Grote Kroketroof <@U1>' });
  assert.equal(k.wachtend.length, 0);
  // Een ander lid wordt niet gedempt.
  k.postvak.nieuw('U2');
  assert.equal(k.wachtend.length, 1);
  k.speelAf();
  assert.deepEqual(k.gestuurd, [['U2', 'persoonlijk', NEUTRAAL, 'postvak']]);
});

test('demping: de neutrale push eerst; hij wacht vijf seconden en ziet dan de themapush', async () => {
  const klok = { tijd: DAG };
  const { push } = maak({ nu: () => klok.tijd });
  const gestuurd = [];
  const wachtend = [];
  const postvak = nepPostvak();
  koppelPersoonlijk({
    stuur: (...a) => gestuurd.push(a), opslag: { op: () => () => {} }, postvak, tikken: { recent: () => false },
    nu: () => klok.tijd, gedempt: push.gedempt, later: (fn, ms) => wachtend.push({ fn, ms }),
  });
  push.abonneer('U1', abo());
  postvak.nieuw('U1'); // de postvakkopie van een fluistering komt vóór de push van de fluistering zelf
  assert.equal(wachtend.length, 1);
  assert.equal(wachtend[0].ms, WACHT_MS);
  klok.tijd += 300;
  await push.stuur('U1', 'fluister', FLUISTER[0], 'postvak');
  klok.tijd += WACHT_MS;
  wachtend.shift().fn();
  assert.deepEqual(gestuurd, [], 'geen tweede, neutrale push');
  // Zonder themapush gaat hij na het wachten gewoon.
  postvak.nieuw('U2');
  klok.tijd += WACHT_MS;
  wachtend.shift().fn();
  assert.deepEqual(gestuurd, [['U2', 'persoonlijk', NEUTRAAL, 'postvak']]);
});

test('demping: een themapush van meer dan een minuut geleden dempt niet; persoonlijk dempt nooit', async () => {
  const klok = { tijd: DAG };
  const { push } = maak({ nu: () => klok.tijd });
  push.abonneer('U1', abo());
  await push.stuur('U1', 'eer', '🏅 Alfa eerde u', 'kanaal');
  assert.equal(push.gedempt('U1', klok.tijd), true);
  assert.equal(push.gedempt('U1', klok.tijd + DEMP_MS), true);
  assert.equal(push.gedempt('U1', klok.tijd + DEMP_MS + 1), false);
  assert.equal(push.gedempt('U2', klok.tijd), false);
  // Een persoonlijke push (of een lid zonder push) dempt niets, ook niet zichzelf.
  await push.stuur('U3', 'persoonlijk', 'x', 'postvak');
  assert.equal(push.gedempt('U3', klok.tijd), false);
  // Een themapush die uit staat, op de dagkap stuit of 's nachts valt, dempt wel: die gebeurtenis heeft haar eigen soort.
  push.zetVoorkeur('U4', 'aanval', false);
  push.abonneer('U4', abo(4));
  assert.equal(await push.stuur('U4', 'aanval', 'x', 'kanaal'), 'uit');
  assert.equal(push.gedempt('U4', klok.tijd), true);
});

test('demping: gedempt kan over een langer venster kijken (de ingehaald-ronde kijkt vijf minuten terug)', async () => {
  const klok = { tijd: DAG };
  const { push } = maak({ nu: () => klok.tijd });
  push.abonneer('U1', abo());
  await push.stuur('U1', 'aanval', '🥷 Alfa kraakte uw kluis', 'kanaal');
  klok.tijd += 4 * 60_000;
  assert.equal(push.gedempt('U1', klok.tijd), false, 'na vier minuten dempt hij de persoonlijke push niet meer');
  assert.equal(push.gedempt('U1', klok.tijd, 5 * 60_000), true);
  assert.equal(push.gedempt('U1', klok.tijd + 60_001, 5 * 60_000), false);
});

test('demping: een seintje of ingehaald dempt alleen als hij echt verstuurd is (fixronde 1)', async () => {
  const klok = { tijd: DAG };
  const { push, webpush } = maak({ nu: () => klok.tijd });
  push.abonneer('U1', abo());
  push.zetVoorkeur('U1', 'ingehaald', true);
  // Verstuurd: dan dempt hij wel, zoals elke themapush.
  assert.equal(await push.stuur('U1', 'seintje', '⏳ Nog 30 min', 'heiligdom'), 'verstuurd');
  assert.equal(push.gedempt('U1', klok.tijd), true);
  // Op de kap: het seintje komt niet, en mag dan ook de persoonlijke push van het lid niet wegdrukken.
  push.abonneer('U2', abo(2));
  for (let i = 0; i < KAP.seintje; i++) assert.equal(await push.stuur('U2', 'seintje', `s${i}`, 'heiligdom'), 'verstuurd');
  klok.tijd += DEMP_MS + 1;
  assert.equal(push.gedempt('U2', klok.tijd), false);
  assert.equal(await push.stuur('U2', 'seintje', 'nog een', 'heiligdom'), 'dagmax');
  assert.equal(push.gedempt('U2', klok.tijd), false, 'een seintje op de kap dempt niet');
  // 's Nachts (elke vijf minuten opnieuw geprobeerd): ook niet.
  const nacht = { tijd: utc('2026-12-14T22:30:00Z') };
  const n = maak({ nu: () => nacht.tijd });
  n.push.abonneer('U3', abo(3));
  n.push.zetVoorkeur('U3', 'ingehaald', true);
  assert.equal(await n.push.stuur('U3', 'seintje', 'x', 'heiligdom'), 'nacht');
  assert.equal(await n.push.stuur('U3', 'ingehaald', 'x', 'heiligdom'), 'nacht');
  assert.equal(n.push.gedempt('U3', nacht.tijd), false, 'seintje en ingehaald in de nacht dempen niet');
  // Zonder toestel of met de soort uit: ook niet. Mislukt (geen toestel bereikt): ook niet.
  assert.equal(await push.stuur('U4', 'seintje', 'x', 'heiligdom'), 'geen-abonnement');
  assert.equal(push.gedempt('U4', klok.tijd), false);
  push.abonneer('U5', abo(5));
  webpush.fouten.set(abo(5).endpoint, { statusCode: 500 });
  assert.equal(await push.stuur('U5', 'ingehaald', 'x', 'heiligdom'), 'uit', 'ingehaald staat standaard uit');
  push.zetVoorkeur('U5', 'ingehaald', true);
  assert.equal(await push.stuur('U5', 'ingehaald', 'x', 'heiligdom'), 'mislukt');
  assert.equal(push.gedempt('U5', klok.tijd), false);
  // De andere soorten dempen zoals voorheen ook als ze niet verstuurd worden (moment, winst en de thema's).
  assert.equal(await n.push.stuur('U3', 'moment', 'x', 'kanaal'), 'nacht');
  assert.equal(n.push.gedempt('U3', nacht.tijd), true);
});
