// Wie krijgt wanneer test-ETH: de grenzen van de bot en de leden, met rollende vensters (24 uur, 30 dagen).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { GRENZEN, wieKrijgt, ruimLog } = require('./muntgas.js');

const NU = 1_800_000_000_000;
const UUR = 3_600_000;
const DAG = 24 * UUR;
const BOT = '0x00000000000000000000000000000000000000b0';
const adresVan = (n) => `0x${String(n).padStart(40, '0')}`;
const bot = (eth) => ({ adres: BOT, eth });
const lid = (id, n, eth, nieuwGekoppeld = false) => ({ id, adres: adresVan(n), eth, nieuwGekoppeld });

test('GRENZEN: waarden uit de regels', () => {
  assert.equal(GRENZEN.botMinEth, 0.0002);
  assert.equal(GRENZEN.botWachtMs, 10 * 60 * 1000);
  assert.equal(GRENZEN.botPerDag, 60);
  assert.equal(GRENZEN.lidNieuwMinEth, 0.00005);
  assert.equal(GRENZEN.lidMinEth, 0.00002);
  assert.equal(GRENZEN.lidAdressenPer30Dagen, 3);
  assert.equal(GRENZEN.ledenPerDag, 50);
});

test('bot: onder 0,0002 krijgt test-ETH, op of boven niet, onbekend saldo overslaan', () => {
  assert.deepEqual(wieKrijgt({ bot: bot(0.0001), leden: [], log: [], nu: NU }), [{ wie: 'bot', adres: BOT }]);
  assert.deepEqual(wieKrijgt({ bot: bot(0.0002), leden: [], log: [], nu: NU }), []);
  assert.deepEqual(wieKrijgt({ bot: bot(null), leden: [], log: [], nu: NU }), []);
  assert.deepEqual(wieKrijgt({ bot: bot(undefined), leden: [lid('UA', 1, null)], log: [], nu: NU }), []);
});

test('bot: binnen 10 minuten al geholpen niet, daarna weer wel; 60 per dag', () => {
  const recent = [{ ts: NU - 5 * 60 * 1000, wie: 'bot', adres: BOT }];
  assert.deepEqual(wieKrijgt({ bot: bot(0), leden: [], log: recent, nu: NU }), []);
  const ouder = [{ ts: NU - 11 * 60 * 1000, wie: 'bot', adres: BOT }];
  assert.equal(wieKrijgt({ bot: bot(0), leden: [], log: ouder, nu: NU }).length, 1);
  const veel = Array.from({ length: 60 }, (_, i) => ({ ts: NU - 11 * 60 * 1000 - i * 60_000, wie: 'bot', adres: BOT }));
  assert.deepEqual(wieKrijgt({ bot: bot(0), leden: [], log: veel, nu: NU }), []);
  const bijnaDag = veel.slice(0, 59);
  assert.equal(wieKrijgt({ bot: bot(0), leden: [], log: bijnaDag, nu: NU }).length, 1);
  const buitenVenster = Array.from({ length: 60 }, (_, i) => ({ ts: NU - DAG - 1 - i, wie: 'bot', adres: BOT }));
  assert.equal(wieKrijgt({ bot: bot(0), leden: [], log: buitenVenster, nu: NU }).length, 1);
});

test('lid: nieuw gekoppeld onder 0,00005, anders onder 0,00002; onbekend saldo overslaan', () => {
  const r = wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00004, true), lid('UB', 2, 0.00004, false), lid('UC', 3, 0.00001, false), lid('UD', 4, null, true), lid('UE', 5, 0.00005, true)], log: [], nu: NU });
  assert.deepEqual(r, [{ wie: 'UA', adres: adresVan(1) }, { wie: 'UC', adres: adresVan(3) }]);
});

test('lid: bot eerst, leden in invoervolgorde', () => {
  const r = wieKrijgt({ bot: bot(0), leden: [lid('UB', 2, 0), lid('UA', 1, 0)], log: [], nu: NU });
  assert.deepEqual(r.map((x) => x.wie), ['bot', 'UB', 'UA']);
});

test('lid: vandaag al geholpen niet, na 24 uur weer wel', () => {
  const log = [{ ts: NU - 23 * UUR, wie: 'UA', adres: adresVan(1) }];
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00001)], log, nu: NU }), []);
  const oud = [{ ts: NU - 25 * UUR, wie: 'UA', adres: adresVan(1) }];
  assert.equal(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00001)], log: oud, nu: NU }).length, 1);
});

test('lid: wisselt het van wallet, dan krijgt de nieuwe dezelfde dag ook; de oude niet nog eens', () => {
  const log = [{ ts: NU - UUR, wie: 'UA', adres: adresVan(1) }];
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 2, 0, true)], log, nu: NU }), [{ wie: 'UA', adres: adresVan(2) }]);
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0, true)], log, nu: NU }), []);
  const drie = [1, 2, 3].map((n) => ({ ts: NU - UUR, wie: 'UA', adres: adresVan(n) }));
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 4, 0, true)], log: drie, nu: NU }), [], 'het vierde adres in 30 dagen blijft dicht, ook op dezelfde dag');
});

test('lid: vierde nieuwe adres in 30 dagen niet; een bekend adres wel; oudere dan 30 dagen tellen niet', () => {
  const dagen = (n) => NU - n * DAG - UUR;
  const drie = [5, 10, 20].map((d, i) => ({ ts: dagen(d), wie: 'UA', adres: adresVan(100 + i) }));
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00001)], log: drie, nu: NU }), []);
  const bekend = lid('UA', 100, 0.00001);
  assert.equal(wieKrijgt({ bot: bot(1), leden: [bekend], log: drie, nu: NU }).length, 1);
  const metOud = [...drie.slice(0, 2), { ts: dagen(31), wie: 'UA', adres: adresVan(102) }];
  assert.equal(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00001)], log: metOud, nu: NU }).length, 1);
  // een ander lid met dezelfde adressen telt niet mee
  const ander = drie.map((x) => ({ ...x, wie: 'UB' }));
  assert.equal(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0.00001)], log: ander, nu: NU }).length, 1);
});

test('leden: 51e aanvraag op een dag niet, ook niet binnen dezelfde aanroep', () => {
  const log48 = Array.from({ length: 48 }, (_, i) => ({ ts: NU - 2 * UUR, wie: i % 2 ? 'UF' : 'UE', adres: adresVan(500 + i) }));
  const r = wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0), lid('UB', 2, 0), lid('UC', 3, 0)], log: log48, nu: NU });
  assert.deepEqual(r.map((x) => x.wie), ['UA', 'UB'], '48 plus twee is 50: de derde valt af');
  const log50 = Array.from({ length: 50 }, (_, i) => ({ ts: NU - 2 * UUR, wie: i % 2 ? 'UF' : 'UE', adres: adresVan(500 + i) }));
  assert.deepEqual(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0)], log: log50, nu: NU }), []);
  // botregels tellen niet mee voor de leden
  const botLog = Array.from({ length: 50 }, (_, i) => ({ ts: NU - 2 * UUR - i, wie: 'bot', adres: BOT }));
  assert.equal(wieKrijgt({ bot: bot(1), leden: [lid('UA', 1, 0)], log: botLog, nu: NU }).length, 1);
});

test('ruimLog houdt 30 dagen en wijzigt de invoer niet', () => {
  const log = [{ ts: NU - 31 * DAG, wie: 'UA', adres: 'x' }, { ts: NU - 29 * DAG, wie: 'UA', adres: 'y' }];
  const kopie = JSON.stringify(log);
  assert.deepEqual(ruimLog(log, NU), [log[1]]);
  assert.equal(JSON.stringify(log), kopie);
});
