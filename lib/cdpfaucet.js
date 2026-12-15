// De test-ETH-kraan van Coinbase (CDP) voor Kroketpunt: een JWT tekenen met de Ed25519-sleutel van de eigenaar en één
// aanvraag doen. Geen netwerk hier behalve via de ingespoten fetch. Het geheim en de JWT komen nooit in een uitkomst.
'use strict';

const crypto = require('crypto');

const FAUCET_URL = 'https://api.cdp.coinbase.com/platform/v2/evm/faucet';
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

const b64u = (b) => Buffer.from(b).toString('base64url');

// Het CDP-geheim is base64 van 64 bytes: 32 bytes seed en daarna de publieke sleutel. Gooit zonder het geheim te noemen.
function privateSleutel(geheim) {
  const bytes = Buffer.from(String(geheim == null ? '' : geheim).trim(), 'base64');
  if (bytes.length !== 64) throw new Error('ongeldige sleutel');
  return crypto.createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, bytes.subarray(0, 32)]), format: 'der', type: 'pkcs8' });
}

function maakJwt({ sleutelId, geheim, methode = 'POST', host = 'api.cdp.coinbase.com', pad = '/platform/v2/evm/faucet', nu = Date.now(), nonce } = {}) {
  const sleutel = privateSleutel(geheim);
  const nbf = Math.floor(nu / 1000);
  const kop = { alg: 'EdDSA', typ: 'JWT', kid: sleutelId, nonce: nonce || crypto.randomBytes(16).toString('hex') };
  const uri = `${methode} ${host}${pad}`;
  // `uri` volgens de beschrijving, `uris` zoals de nieuwere CDP-SDK het stuurt; onbekende claims worden genegeerd.
  const claims = { sub: sleutelId, iss: 'cdp', aud: ['cdp_service'], nbf, exp: nbf + 120, uri, uris: [uri] };
  const data = `${b64u(JSON.stringify(kop))}.${b64u(JSON.stringify(claims))}`;
  return `${data}.${b64u(crypto.sign(null, Buffer.from(data), sleutel))}`;
}

// { ok: true, hash } of { ok: false, reden: 'limiet' | 'sleutel' | 'ongeldig' | 'netwerk' | 'fout' }
async function vraagTestEth({ adres, sleutelId, geheim, fetch, nu = Date.now() }) {
  let jwt;
  try { jwt = maakJwt({ sleutelId, geheim, nu }); } catch { return { ok: false, reden: 'sleutel' }; }
  let antwoord;
  try {
    antwoord = await fetch(FAUCET_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: adres, network: 'base-sepolia', token: 'eth' }),
    });
  } catch { return { ok: false, reden: 'netwerk' }; }
  const s = antwoord && antwoord.status;
  if (s === 429) return { ok: false, reden: 'limiet' };
  if (s === 401 || s === 403) return { ok: false, reden: 'sleutel' };
  if (s === 400) return { ok: false, reden: 'ongeldig' };
  if (!(s >= 200 && s < 300)) return { ok: false, reden: 'fout' };
  let hash;
  try { hash = (await antwoord.json()).transactionHash; } catch { /* geen body is ook goed */ }
  return { ok: true, hash };
}

module.exports = { FAUCET_URL, maakJwt, vraagTestEth };
