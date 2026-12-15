// De dashboardpagina Kroketpunt: de gegevens (lib/muntdashboard.js, met de witte lijst) en de sectie munt in
// dashboard.html (bronstest zoals bij de andere kaarten, plus de pure kern in een vm). Run: `npm test`
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { bouwMuntDashboard, dagenGas, MAX_OVERBOEKINGEN } = require('./muntdashboard.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'dashboard.html'), 'utf8');

// ── De gegevens ──────────────────────────────────────────────────────────────────────────────────────

const TESTZIN = 'test test test test test test test test test test test junk';
const BOT = '0x' + 'B0'.repeat(20);
const CONTRACT = '0x' + 'C0'.repeat(20);
const SLEUTEL = '0x' + 'ab'.repeat(32); // ziet eruit als een privésleutel (64 hex)
const GEHEIMEN = ['GEHEIM-JWT-eyJhbGciOi', 'GEHEIM-CDP-SECRET', 'GEHEIM-SLEUTEL-ID', TESTZIN, SLEUTEL.slice(2)];
const tx = (n) => '0x' + String(n).padStart(64, '0');
const LEDEN = { UA: { bijnaam: 'Alfa' }, UB: { bijnaam: 'Bravo' }, UC: { bijnaam: 'Charlie' }, UD: { bijnaam: 'Delta' } };
const VANDAAG = '2026-12-15';
const dag = (iso) => new Date(iso).toISOString().slice(0, 10);

function invoer(over = {}) {
  return {
    staat: {
      versie: 2, contract: CONTRACT, eigenaar: BOT, volgendNummer: 4,
      leden: { UA: { nummer: 0, eigen: '0x' + 'A1'.repeat(20) }, UB: { nummer: 1, eigen: null }, UC: { nummer: 2, eigen: null }, UD: { nummer: 3, eigen: null } },
      laatsteSync: { tijd: '2026-12-15T10:00:00.000Z', txs: [tx(1), tx(2)], perLid: { UA: 5, UB: 3, UC: 0 }, kassen: { 0: 12 }, gas: '0.00018' },
      laatsteRun: { tijd: '2026-12-15T10:00:20.000Z', status: 'klaar', reden: null },
      ethStand: { [BOT]: 0.0001 },
      overboekingen: [],
    },
    kasStaat: { volgendNummer: 1, kassen: { 0: { nummer: 0, leden: ['UA', 'UB'], saldo: 12, doel: 'verbondsschild', inleg: { UA: 12 }, log: [] } } },
    historie: {},
    leden: LEDEN,
    scores: { UA: 5, UB: 4, UC: 0, UD: 2 },
    instellingen: { aan: true, overboekenAan: true, faucetAan: false },
    botAdres: BOT,
    faucetSleutel: false,
    bezig: false,
    vandaag: VANDAAG,
    dag,
    ...over,
  };
}

test('witte lijst: een geheim in munt.json, een overboekingsregel, laatsteRun, een kas of de historie komt niet door', () => {
  const i = invoer();
  const geheim = { zaadzin: TESTZIN, geheim: GEHEIMEN[1], jwt: GEHEIMEN[0], sleutel: GEHEIMEN[2], privateKey: SLEUTEL };
  i.staat = {
    ...i.staat, ...geheim,
    laatsteRun: { ...i.staat.laatsteRun, status: 'fout', reden: `mislukt met ${SLEUTEL} en ${TESTZIN}`, ...geheim },
    laatsteSync: { ...i.staat.laatsteSync, ...geheim },
    overboekingen: [{ tijd: '2026-12-15T09:00:00.000Z', van: 'UA', naar: 'UB', bedrag: 2, telt: true, reden: null, txHash: tx(3), ...geheim }],
  };
  i.kasStaat.kassen[0] = { ...i.kasStaat.kassen[0], ...geheim };
  i.historie = { [VANDAAG]: { opname: { omloop: 20, botEth: 0.0001, ...geheim, kassen: { 0: 12, [GEHEIMEN[2]]: 1 } }, tellers: { runs: 3, ...geheim } } };
  const m = bouwMuntDashboard(i);
  const json = JSON.stringify(m);
  for (const g of GEHEIMEN) assert.ok(!json.includes(g), `geen ${g.slice(0, 16)}… in de uitvoer`);
  for (const veld of ['zaadzin', 'geheim', 'jwt', 'sleutel', 'privateKey']) {
    assert.ok(!Object.hasOwn(m, veld) || typeof m[veld] === 'boolean', `${veld} hooguit als ja/nee`);
    assert.ok(!new RegExp(`"${veld}":"`).test(json), `${veld} nergens als tekst`);
  }
  assert.equal(m.zaadzin, true, 'de zaadzin alleen als ja/nee');
  assert.equal(m.faucetSleutel, false, 'de faucet-sleutel alleen als ja/nee');
  assert.deepEqual(Object.keys(m.laatsteRun).sort(), ['reden', 'rijVol', 'status', 'tijd', 'vast']);
  assert.deepEqual(Object.keys(m.overboekingen[0]).sort(), ['bedrag', 'naar', 'reden', 'telt', 'tijd', 'txHash', 'txUrl', 'van']);
});

test('witte lijst: geen Slack-id, wel bijnamen; een onbekend lid heet "onbekend"', () => {
  const i = invoer();
  i.staat.overboekingen = [
    { tijd: '2026-12-15T09:00:00.000Z', van: 'UA', naar: 'kas:0', bedrag: 2, telt: true, reden: null, txHash: tx(4) },
    { tijd: '2026-12-15T09:01:00.000Z', van: 'UF', naar: null, bedrag: 1, telt: false, reden: 'geen-bondgenoot', txHash: tx(5) },
  ];
  const m = bouwMuntDashboard(i);
  assert.ok(!/"U[A-F]"/.test(JSON.stringify(m)) && !/\bU[A-F]\b/.test(JSON.stringify(m)), 'nergens een Slack-id');
  const [nieuw, oud] = m.overboekingen;
  assert.equal(nieuw.van, 'onbekend');
  assert.equal(nieuw.naar, 'een vreemd adres');
  assert.equal(nieuw.reden, 'geen bondgenoot of eigen kas');
  assert.equal(oud.van, 'Alfa');
  assert.equal(oud.naar, 'kas Alfa & Bravo', "'kas:0' wordt de kas met de bijnamen");
  assert.deepEqual(m.kassen, [{ nummer: 0, naam: 'kas Alfa & Bravo', leden: ['Alfa', 'Bravo'], saldo: 12, doel: 'Verbondsschild', prijs: 30 }]);
  assert.deepEqual(m.perLid.map((l) => l.naam), ['Alfa', 'Bravo', 'Delta', 'Charlie'], 'per lid, hoogste spelstand eerst');
  assert.deepEqual(m.perLid[1], { naam: 'Bravo', spel: 4, keten: 3 });
  assert.equal(m.perLid[2].keten, null, 'niet op de keten: null');
});

test('overboekingen: hoogstens 20, nieuwste eerst, met een Basescan-link; vandaag geteld en teruggedraaid', () => {
  const i = invoer();
  i.staat.overboekingen = Array.from({ length: 25 }, (_, n) => ({
    tijd: new Date(Date.UTC(2026, 11, 14, 20, n)).toISOString(), van: 'UA', naar: 'UB', bedrag: n + 1,
    telt: n % 5 !== 0, reden: n % 5 !== 0 ? null : 'daggrens', txHash: tx(n),
  }));
  // Eén regel met een tijd buiten de volgorde: hij hoort toch bovenaan.
  i.staat.overboekingen.push({ tijd: '2026-12-15T08:00:00.000Z', van: 'UB', naar: 'UA', bedrag: 7, telt: true, reden: null, txHash: 'geen-hash' });
  const m = bouwMuntDashboard(i);
  assert.equal(MAX_OVERBOEKINGEN, 20);
  assert.equal(m.overboekingen.length, 20);
  assert.equal(m.overboekingen[0].bedrag, 7, 'de nieuwste eerst');
  assert.equal(m.overboekingen[0].txHash, null, 'een ongeldige hash valt weg');
  assert.equal(m.overboekingen[0].txUrl, null);
  assert.equal(m.overboekingen[1].bedrag, 25);
  assert.equal(m.overboekingen[1].txUrl, `https://sepolia.basescan.org/tx/${tx(24)}`);
  const tijden = m.overboekingen.map((o) => Date.parse(o.tijd));
  assert.deepEqual(tijden, [...tijden].sort((a, b) => b - a), 'aflopend in tijd');
  assert.equal(m.overboekingen.find((o) => !o.telt).reden, 'daggrens van 10 bereikt');
  // Vandaag (15 dec) telt alleen de regel van 08:00; de 25 van 14 dec niet.
  assert.deepEqual(m.vandaag, { geteld: 1, teruggedraaid: 0 });
});

test('dagenGas: zonder verbruik null, anders het saldo gedeeld door het gemiddelde van de laatste 7 dagen', () => {
  assert.equal(dagenGas(0.0001, []), null, 'geen historie');
  assert.equal(dagenGas(0.0001, [0, 0, 0, null, 0, 0, 0, 0]), null, 'bij 0 gebruik null');
  assert.equal(dagenGas(null, [0.00001, 0.00001]), null, 'zonder saldo null');
  // Laatste element is vandaag (onvolledig) en telt niet mee.
  assert.equal(dagenGas(0.0001, [0.00001, 0.00001, null, 0.00001, 0.00001, 0.00001, 0.00001, 0.00001, 0.5]), 10);

  // Uit de historie: elke dag 0,00001 minder, en op 12 dec bijgevuld (die dag telt niet).
  const i = invoer();
  const saldi = { '2026-12-07': 0.0002, '2026-12-08': 0.00019, '2026-12-09': 0.00018, '2026-12-10': 0.00017, '2026-12-11': 0.00016,
    '2026-12-12': 0.00025, '2026-12-13': 0.00024, '2026-12-14': 0.00023 };
  i.historie = Object.fromEntries(Object.entries(saldi).map(([d, e]) => [d, { opname: { omloop: 10, botEth: e }, tellers: {} }]));
  i.staat.ethStand = { [BOT]: 0.00022 };
  const m = bouwMuntDashboard(i);
  assert.equal(m.botEth, 0.00022);
  assert.equal(m.dagenGas, 22);
  assert.equal(m.reeksen.verbruik.at(-4), null, 'de dag van het bijvullen: geen verbruik');
  assert.ok(Math.abs(m.reeksen.verbruik.at(-2) - 0.00001) < 1e-12);

  const leeg = bouwMuntDashboard(invoer({ historie: {} }));
  assert.equal(leeg.dagenGas, null, 'een verse installatie: null');
});

test('reeksen: 30 dagen, een dag zonder momentopname is een gat (null), vandaag de stand van nu', () => {
  const i = invoer();
  i.historie = {
    '2026-12-12': { opname: { omloop: 25, kassen: {}, botEth: 0.0002 }, tellers: {} },
    '2026-12-13': { opname: { omloop: 30, kassen: { 0: 4 }, botEth: 0.0002 }, tellers: { 'transacties.lidLid': 3, faucet: 1, runs: 40 } },
    '2026-12-14': { tellers: { runs: 12 } },
  };
  const m = bouwMuntDashboard(i);
  const r = m.reeksen;
  assert.equal(r.labels.length, 30);
  assert.equal(r.labels.at(-1), VANDAAG);
  assert.deepEqual(r.omloop.slice(-3), [30, null, 20], 'gat op 14 dec, vandaag de som van de keten (5+3+0+12)');
  assert.deepEqual(r.botEth.slice(-3), [0.0002, null, 0.0001]);
  assert.deepEqual(r.kassen[0].slice(-4), [null, 4, null, 12], 'op 12 dec bestond de kas nog niet: een gat, geen 0');
  assert.deepEqual(r.runs.slice(-3), [40, 12, 0], 'tellers blijven 0 als er niets was');
  assert.equal(r.transacties.lidLid.at(-3), 3);
  assert.equal(r.faucet.at(-3), 1);
  assert.equal(m.omloop, 20);
  assert.equal(m.inKassen, 12);
  assert.deepEqual(m.eigenWallets, { gekoppeld: 1, leden: 4 });
});

test('een verse installatie: geen sync, geen historie, geen kassen: alles leeg maar geldig', () => {
  const m = bouwMuntDashboard(invoer({
    staat: { contract: null, leden: {}, laatsteSync: null, laatsteRun: null }, kasStaat: {}, historie: undefined,
    botAdres: null, instellingen: {},
  }));
  assert.equal(m.zaadzin, false);
  assert.equal(m.omloop, null);
  assert.equal(m.laatsteSync, null);
  assert.equal(m.laatsteRun, null);
  assert.equal(m.botEth, null);
  assert.equal(m.dagenGas, null);
  assert.deepEqual(m.kassen, []);
  assert.deepEqual(m.overboekingen, []);
  assert.deepEqual(m.vandaag, { geteld: 0, teruggedraaid: 0 });
  assert.equal(m.reeksen.labels.length, 30);
  assert.ok(m.reeksen.omloop.every((v) => v === null));
  assert.ok(!/NaN|undefined/.test(JSON.stringify(m)));
});

test('laatsteRun: de reden gaat door schoon, vast en rijVol alleen als ja/nee', () => {
  const i = invoer();
  i.staat.laatsteRun = { tijd: '2026-12-15T10:00:00.000Z', status: 'fout', reden: `nonce te laag ${SLEUTEL}`, vast: true, rijVol: 'ja' };
  const r = bouwMuntDashboard(i).laatsteRun;
  assert.equal(r.status, 'fout');
  assert.equal(r.vast, true);
  assert.equal(r.rijVol, false);
  assert.ok(r.reden.startsWith('nonce te laag') && !r.reden.includes(SLEUTEL.slice(2)));
});

// ── De sectie munt in dashboard.html ─────────────────────────────────────────────────────────────────

// De pure kern van dashboard.html in een vm. De kern hangt één toetsenbord-luisteraar aan document: een stub volstaat.
const K = vm.runInNewContext(html.match(/<script id="kern">([\s\S]*?)<\/script>/)[1]
  + '\n;({ SECS, SKEL, grafieken, teken, tabel, isLeeg, kpis, lijsten, formulieren, badges })',
{ document: { addEventListener() {}, getElementById() { return null; } } });
const ROMMEL = /NaN|undefined|Infinity|\[object /;
const plat = (x) => JSON.parse(JSON.stringify(x)); // waarden uit de vm hebben een eigen Array-prototype
const MUNT_GRAFIEKEN = ['muntOmloop', 'muntTransacties', 'muntKassen', 'muntLeden', 'muntEth', 'muntRondes'];

// Een maand nepgeschiedenis (testwaarden), met de zaagtand van de maandagreset.
function maandHistorie() {
  const h = {};
  for (let n = 29; n >= 1; n--) {
    const d = new Date(Date.UTC(2026, 11, 15) - n * 86_400_000);
    const k = d.toISOString().slice(0, 10);
    const sindsMaandag = (d.getUTCDay() + 6) % 7;
    h[k] = {
      opname: { omloop: 8 + sindsMaandag * 6, kassen: { 0: 2 + n % 9 }, botEth: 0.0003 - (n % 6) * 0.00002, gas: 0.0003 },
      tellers: { 'transacties.lidLid': n % 4, 'transacties.aanGod': 3, 'transacties.vanGod': 5, 'transacties.metamask': n % 3, 'transacties.teruggedraaid': n % 7 === 0 ? 2 : 0, faucet: n % 6 === 0 ? 1 : 0, runs: 3800 + n },
    };
  }
  return h;
}
const stats = (munt) => JSON.parse(JSON.stringify({ munt, reeksen: {}, stats: {}, instellingen: {}, nu: Date.UTC(2026, 11, 15, 12) }));

test('dashboard: sectie Kroketpunt in de zijbalk, met tegels, zes grafieken, de tabel en het KROK-paneel', () => {
  const sec = K.SECS.find((s) => s[0] === 'munt');
  assert.deepEqual(plat(sec), ['munt', '🪙', 'Kroketpunt', 'KROK', 'munt, overboekingen en kassen']);
  const skel = K.SKEL.munt;
  assert.match(skel, /id="kp-munt"/);
  for (const k of MUNT_GRAFIEKEN) assert.ok(skel.includes(`data-c="${k}"`), k);
  assert.match(skel, /id="r-munt-over"/);
  assert.match(skel, /panel\(|<details class="panel">/);
  assert.ok(skel.includes('id="r-munt"') && skel.includes('id="f-munt"'), 'het KROK-paneel staat op de pagina Kroketpunt');
  for (const [id, s] of Object.entries(K.SKEL)) if (id !== 'munt') assert.ok(!s.includes('id="r-munt"') && !s.includes('Kroketpunt (KROK)'), `niet meer in ${id}`);
});

test('dashboard: de vinkjes Overboeken en Test-ETH slaan zichzelf op', () => {
  assert.match(html, /i_muntOverboeken:'muntOverboeken'/);
  assert.match(html, /i_muntFaucet:'muntFaucet'/);
  const f = K.formulieren(stats(bouwMuntDashboard(invoer())))['f-munt'];
  assert.match(f, /id="i_muntAan" checked/);
  assert.match(f, /id="i_muntOverboeken" checked/);
  assert.match(f, /id="i_muntFaucet">/);
});

test('dashboard: de grafieken tekenen een maand historie op 390 en 1440 breed, zonder rommel', () => {
  const m = bouwMuntDashboard(invoer({ historie: maandHistorie() }));
  const g = K.grafieken(stats(m));
  for (const k of MUNT_GRAFIEKEN) {
    assert.ok(g[k], k);
    assert.ok(!K.isLeeg(g[k]), `${k} is niet leeg`);
    for (const w of [330, 640, 1100]) {
      const r = K.teken(g[k], w);
      assert.ok(!ROMMEL.test(r.html), `${k}@${w}: ${(r.html.match(ROMMEL) || [])[0]}`);
      for (const mt of r.html.matchAll(/<svg width="([\d.]+)"/g)) assert.ok(+mt[1] <= w, `${k}@${w}: svg breder dan de kaart`);
      for (const mt of r.html.matchAll(/data-i="([^"]+)"/g)) assert.ok(!ROMMEL.test(JSON.stringify(r.tip(mt[1]))), `${k}@${w}: tooltip ${mt[1]}`);
    }
    assert.ok(!ROMMEL.test(K.tabel(g[k])), `tabel ${k}`);
  }
  // Omloop: de maandagen gemarkeerd (in 30 dagen tot di 15 dec: 4 of 5 maandagen).
  const omloop = K.teken(g.muntOmloop, 640).html;
  assert.ok((omloop.match(/class="ref"/g) || []).length >= 4, 'maandagen als verticale lijn');
  // Transacties: gestapeld met vijf soorten in een legenda.
  assert.equal(g.muntTransacties.stacked, true);
  assert.deepEqual(plat(g.muntTransacties.series.map((s) => s.name)), ['lid aan lid', 'aan de Kroket God', 'van de Kroket God', 'overboekingen (geteld)', 'teruggedraaid']);
  // Test-ETH: lijn en staven in twee grafieken onder elkaar (nooit twee y-assen in één).
  assert.equal(g.muntEth.type, 'stapel');
  assert.deepEqual(plat(g.muntEth.delen.map((x) => x.spec.type)), ['line', 'cols']);
  assert.deepEqual(plat(g.muntRondes.delen.map((x) => x.spec.type)), ['cols', 'cols']);
});

test('dashboard: een lege historie geeft lege staten met één zin, geen kapotte grafiek', () => {
  const m = bouwMuntDashboard(invoer({ staat: { contract: null, leden: {}, laatsteSync: null, laatsteRun: null }, kasStaat: {}, historie: {}, botAdres: null }));
  const d = stats(m);
  const g = K.grafieken(d);
  for (const k of MUNT_GRAFIEKEN) {
    assert.match(K.teken(g[k], 640).html, /nog geen data/, k);
    assert.match(K.tabel(g[k]), /nog geen data/, `tabel ${k}`);
  }
  const l = K.lijsten(d);
  assert.match(l['r-munt-over'], /nog geen overboekingen/);
  assert.match(l['r-munt-kassen'], /nog geen verbondskas/);
  const muntDelen = (x) => [K.kpis(x).munt, K.formulieren(x)['f-munt'], ...['r-munt', 'h-munt', 'r-munt-over', 'r-munt-kassen', 'r-munt-bij'].map((id) => K.lijsten(x)[id])];
  for (const v of muntDelen(d)) assert.ok(typeof v === 'string' && !ROMMEL.test(v), v);
  // Zonder munt in /api/stats (een oude server) ook niets kapot.
  for (const v of muntDelen({})) assert.ok(typeof v === 'string' && !ROMMEL.test(v), v);
  const g0 = K.grafieken({});
  for (const k of MUNT_GRAFIEKEN) assert.match(K.teken(g0[k], 640).html, /nog geen data/, `${k} zonder munt`);
});

test('dashboard: tegels, tabel en paneel tonen wat er is, alles door esc()', () => {
  const i = invoer({ historie: maandHistorie() });
  i.staat.overboekingen = [
    { tijd: '2026-12-15T09:00:00.000Z', van: 'UA', naar: 'kas:0', bedrag: 2, telt: true, reden: null, txHash: tx(7) },
    { tijd: '2026-12-15T09:05:00.000Z', van: 'UA', naar: 'UC', bedrag: 3, telt: false, reden: 'geen-bondgenoot', txHash: tx(8) },
  ];
  i.staat.laatsteRun = { tijd: '2026-12-15T10:00:00.000Z', status: 'fout', reden: 'RPC <weg>', vast: true };
  i.leden = { ...LEDEN, UA: { bijnaam: '<b>Alfa</b>' } };
  const d = stats(bouwMuntDashboard(i));
  const k = K.kpis(d).munt;
  for (const t of ['KROK in omloop', 'Overboekingen vandaag', 'Eigen wallets', 'In de kassen', 'Test-ETH van de bot', 'Laatste synchronisatie']) assert.ok(k.includes(t), t);
  const l = K.lijsten(d);
  const over = l['r-munt-over'];
  assert.ok(over.includes(`href="https://sepolia.basescan.org/tx/${tx(8)}"`), 'link naar Basescan');
  assert.ok(over.includes('&lt;b&gt;Alfa&lt;/b&gt;') && !over.includes('<b>Alfa</b>'), 'bijnamen door esc()');
  assert.match(over, /teruggedraaid/);
  assert.match(over, /geen bondgenoot of eigen kas/);
  assert.match(l['r-munt-kassen'], /Verbondsschild/);
  const paneel = l['r-munt'];
  assert.match(paneel, /Vastgelopen: dezelfde fout 3 rondes op rij/);
  assert.ok(paneel.includes('RPC &lt;weg&gt;'), 'de reden door esc()');
  assert.match(paneel, /[Ff]aucet-sleutel/);
  assert.match(paneel, /afwezig/);
  assert.equal(K.badges(d).munt, 'vast');
});

// ── De oude kaart (nu op de pagina Kroketpunt) ───────────────────────────────────────────────────────

test('dashboard: het vinkje muntAan slaat zichzelf op', () => {
  assert.match(html, /i_muntAan:'muntAan'/);
  assert.match(html, /chk\('i_muntAan',!!\(d\.munt\|\|\{\}\)\.aan,/);
});

test('dashboard: paneel Kroketpunt (KROK) met synchroniseerknop', () => {
  assert.match(html, /panel\('Kroketpunt \(KROK\)'/);
  assert.match(html, /id="r-munt"/);
  assert.match(html, /data-actie="muntSync"/);
});

test('dashboard: de kaart toont contract, botadres, gas, laatste sync, laatste run en gekoppelde wallets', () => {
  const kaart = html.slice(html.indexOf("'r-munt':"), html.indexOf("'h-munt':"));
  assert.ok(kaart.length > 100, 'r-munt bestaat');
  for (const veld of ['m.contractUrl', 'm.botAdres', 'm.botUrl', 'm.gas', 'm.laatsteSync', 'm.laatsteRun', 'm.gekoppeld', 'm.wallets', 'm.eigenaarKlopt', 'm.zaadzin', 'm.faucetSleutel']) {
    assert.ok(kaart.includes(veld), veld);
  }
  assert.ok(!/\$\{m\.(contract|botAdres|gas)\}/.test(kaart), 'alles door esc()');
});
