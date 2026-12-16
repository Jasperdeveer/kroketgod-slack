// De eenmalige koppelcode van Kroketpunt (lib/muntkoppelcode.js): De Tempel geeft hem mee aan de knop "Zet KROK in
// MetaMask"; de pagina in MetaMask laat het lid een bericht met de code ondertekenen en koppelt zo de wallet, zonder
// kopiëren en plakken. Run: `npm test`
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Wallet, HDNodeWallet } = require('ethers');
const { maakKoppelKluis, koppelBericht, toetsHandtekening, CODE, FOUTEN } = require('./muntkoppelcode.js');

// De openbaar bekende testzin: beheert niets van waarde.
const TESTZIN = 'test test test test test test test test test test test junk';
const wallet = Wallet.fromPhrase(TESTZIN);
const ander = HDNodeWallet.fromPhrase(TESTZIN, undefined, "m/44'/60'/0'/0/1");

function kluisMetKlok(start = Date.parse('2026-12-16T10:00:00Z'), geheim = 'proefgeheim') {
  let nu = start;
  const kluis = maakKoppelKluis({ geheim, klok: () => nu });
  return { kluis, verzet: (ms) => { nu += ms; } };
}

test('een code geeft het nummer terug, en voldoet aan CODE', () => {
  const { kluis } = kluisMetKlok();
  const code = kluis.geef(3);
  assert.match(code, CODE);
  assert.deepEqual(kluis.lees(code), { nummer: 3 });
  assert.deepEqual(kluis.lees(kluis.geef(0)), { nummer: 0 });
});

test('een code is 30 minuten geldig', () => {
  const { kluis, verzet } = kluisMetKlok();
  const code = kluis.geef(1);
  verzet(29 * 60_000);
  assert.deepEqual(kluis.lees(code), { nummer: 1 });
  verzet(2 * 60_000);
  assert.deepEqual(kluis.lees(code), { fout: 'verlopen' });
});

test('een aangepaste of vreemde code is ongeldig', () => {
  const { kluis } = kluisMetKlok();
  const code = kluis.geef(2);
  const [nummer, vervalt, mac] = code.split('.');
  assert.deepEqual(kluis.lees(`5.${vervalt}.${mac}`), { fout: 'ongeldig' }, 'ander nummer');
  assert.deepEqual(kluis.lees(`${nummer}.${(parseInt(vervalt, 36) + 3600).toString(36)}.${mac}`), { fout: 'ongeldig' }, 'later verlopen');
  assert.deepEqual(kluis.lees(`${nummer}.${vervalt}.${mac.slice(0, -1)}${mac.endsWith('A') ? 'B' : 'A'}`), { fout: 'ongeldig' }, 'ander mac');
  assert.deepEqual(kluisMetKlok(undefined, 'ander geheim').kluis.lees(code), { fout: 'ongeldig' }, 'ander geheim (een herstart)');
  for (const raar of ['', 'x', '1.2', '1.2.3.4', null, 7, {}, `${code} `]) assert.deepEqual(kluis.lees(raar), { fout: 'ongeldig' }, String(raar));
});

test('een gebruikte code werkt niet nog eens', () => {
  const { kluis, verzet } = kluisMetKlok();
  const code = kluis.geef(4);
  kluis.gebruik(code);
  assert.equal(kluis.lees(code).fout, 'gebruikt');
  assert.equal(Number.isInteger(kluis.lees(code).nummer), true, 'met het nummer: dezelfde wallet mag horen dat hij al gekoppeld is');
  verzet(1000);
  assert.deepEqual(kluis.lees(kluis.geef(4)), { nummer: 4 }, 'een nieuwe code voor hetzelfde lid werkt wel');
});

test('koppelBericht noemt De Tempel, zegt dat het niets kost en eindigt op de code', () => {
  const b = koppelBericht('1.abc.' + 'x'.repeat(32));
  assert.match(b, /De Tempel/);
  assert.match(b, /kost niets/);
  assert.ok(b.endsWith('Code: 1.abc.' + 'x'.repeat(32)));
});

test('toetsHandtekening: alleen de handtekening van dat adres over dit bericht telt', async () => {
  const { kluis } = kluisMetKlok();
  const code = kluis.geef(1);
  const handtekening = await wallet.signMessage(koppelBericht(code));
  assert.equal(toetsHandtekening(code, wallet.address, handtekening), true);
  assert.equal(toetsHandtekening(code, wallet.address.toLowerCase(), handtekening), true, 'kleine letters');
  assert.equal(toetsHandtekening(code, ander.address, handtekening), false, 'een ander adres');
  assert.equal(toetsHandtekening(kluis.geef(2), wallet.address, handtekening), false, 'een andere code');
  assert.equal(toetsHandtekening(code, wallet.address, await ander.signMessage(koppelBericht(code))), false, 'ondertekend door een ander');
  for (const raar of ['', '0x12', null, 5]) assert.equal(toetsHandtekening(code, wallet.address, raar), false, String(raar));
  assert.equal(toetsHandtekening(code, 'geen adres', handtekening), false);
  assert.notEqual(ander.address, wallet.address, 'de tweede wallet is echt een andere');
});

test('FOUTEN: een u-zin per fout', () => {
  for (const k of ['ongeldig', 'verlopen', 'gebruikt', 'handtekening', 'toegang']) {
    assert.equal(typeof FOUTEN[k], 'string', k);
    assert.match(FOUTEN[k], /\bu\b|\buw\b|De Tempel/, k);
  }
});
