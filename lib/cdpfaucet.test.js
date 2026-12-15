// De faucet-client van Kroketpunt: JWT tekenen (Ed25519) en test-ETH aanvragen. Alles met een eigen sleutelpaar en een
// nep-fetch; er gaat niets over het netwerk.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FAUCET_URL, maakJwt, vraagTestEth } = require('./cdpfaucet.js');

function maakPaar() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { publicKey, geheim: Buffer.concat([seed, pub]).toString('base64') };
}
const b64u = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
const ADRES = '0x00000000000000000000000000000000000000aa';

test('maakJwt: drie delen, header en claims precies, handtekening klopt', () => {
  const { publicKey, geheim } = maakPaar();
  const nu = 1_800_000_123_456;
  const jwt = maakJwt({ sleutelId: 'sleutel-1', geheim, nu, nonce: 'abc' });
  const delen = jwt.split('.');
  assert.equal(delen.length, 3);
  assert.ok(!jwt.includes('='), 'base64url zonder opvulling');
  assert.deepEqual(b64u(delen[0]), { alg: 'EdDSA', typ: 'JWT', kid: 'sleutel-1', nonce: 'abc' });
  const nbf = Math.floor(nu / 1000);
  assert.deepEqual(b64u(delen[1]), { sub: 'sleutel-1', iss: 'cdp', aud: ['cdp_service'], nbf, exp: nbf + 120, uri: 'POST api.cdp.coinbase.com/platform/v2/evm/faucet', uris: ['POST api.cdp.coinbase.com/platform/v2/evm/faucet'] });
  const ok = crypto.verify(null, Buffer.from(`${delen[0]}.${delen[1]}`), publicKey, Buffer.from(delen[2], 'base64url'));
  assert.equal(ok, true);
});

test('maakJwt: standaard nonce is willekeurig (16 bytes hex) en een kort geheim wordt geweigerd', () => {
  const { geheim } = maakPaar();
  const a = b64u(maakJwt({ sleutelId: 'k', geheim }).split('.')[0]).nonce;
  const b = b64u(maakJwt({ sleutelId: 'k', geheim }).split('.')[0]).nonce;
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
  assert.throws(() => maakJwt({ sleutelId: 'k', geheim: Buffer.alloc(10).toString('base64') }));
});

function nepFetch(antwoord, opnames) {
  return async (url, opties) => {
    opnames.push({ url, opties });
    if (antwoord instanceof Error) throw antwoord;
    return { status: antwoord.status, ok: antwoord.status >= 200 && antwoord.status < 300, json: async () => antwoord.body || {}, text: async () => JSON.stringify(antwoord.body || {}) };
  };
}

test('vraagTestEth: 200 met hash, juiste body en Bearer', async () => {
  const { publicKey, geheim } = maakPaar();
  const opnames = [];
  const r = await vraagTestEth({ adres: ADRES, sleutelId: 'k1', geheim, nu: 1_800_000_000_000, fetch: nepFetch({ status: 200, body: { transactionHash: '0xabc' } }, opnames) });
  assert.deepEqual(r, { ok: true, hash: '0xabc' });
  assert.equal(opnames.length, 1);
  assert.equal(opnames[0].url, FAUCET_URL);
  assert.equal(FAUCET_URL, 'https://api.cdp.coinbase.com/platform/v2/evm/faucet');
  assert.equal(opnames[0].opties.method, 'POST');
  assert.deepEqual(JSON.parse(opnames[0].opties.body), { address: ADRES, network: 'base-sepolia', token: 'eth' });
  const auth = opnames[0].opties.headers.Authorization;
  assert.match(auth, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
  const [h, c, s] = auth.slice(7).split('.');
  assert.equal(crypto.verify(null, Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')), true);
  assert.equal(opnames[0].opties.headers['Content-Type'], 'application/json');
});

test('vraagTestEth: 429, 401, 403, 400, 500 en gooien geven de juiste reden, zonder geheim of JWT', async () => {
  const { geheim } = maakPaar();
  const gevallen = [
    [{ status: 429 }, 'limiet'], [{ status: 401 }, 'sleutel'], [{ status: 403 }, 'sleutel'],
    [{ status: 400 }, 'ongeldig'], [{ status: 500, body: { errorMessage: geheim } }, 'fout'],
    [new Error(`kapot ${geheim}`), 'netwerk'],
  ];
  for (const [antwoord, reden] of gevallen) {
    const opnames = [];
    const r = await vraagTestEth({ adres: ADRES, sleutelId: 'k1', geheim, fetch: nepFetch(antwoord, opnames) });
    assert.deepEqual(r, { ok: false, reden });
    const jwt = opnames[0] && opnames[0].opties.headers.Authorization.slice(7);
    const tekst = JSON.stringify(r);
    assert.ok(!tekst.includes(geheim) && (!jwt || !tekst.includes(jwt)));
  }
});

test('vraagTestEth: 200 zonder hash is nog steeds gelukt; een kapot geheim roept fetch niet aan', async () => {
  const { geheim } = maakPaar();
  const r = await vraagTestEth({ adres: ADRES, sleutelId: 'k', geheim, fetch: nepFetch({ status: 200, body: {} }, []) });
  assert.equal(r.ok, true);
  const opnames = [];
  const slecht = await vraagTestEth({ adres: ADRES, sleutelId: 'k', geheim: 'geen-sleutel', fetch: nepFetch({ status: 200 }, opnames) });
  assert.deepEqual(slecht, { ok: false, reden: 'sleutel' });
  assert.equal(opnames.length, 0);
});
