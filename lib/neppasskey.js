// ── Nep-passkey, alleen voor de tests ───────────────────────────────────────────
// Een authenticator in het klein, zodat de tests de echte @simplewebauthn/server doorlopen in plaats van een
// stub: een P-256-sleutel, een 'none'-attestatie bij registreren en een echte handtekening bij inloggen. De teller
// kiest de test zelf (een passkey uit iCloud of Google houdt hem op 0). Zoals lib/nepslackserver.js: geen
// productiecode.

'use strict';

const crypto = require('node:crypto');
const { isoCBOR } = require('@simplewebauthn/server/helpers');

const b64 = (b) => Buffer.from(b).toString('base64url');
const sha = (x) => crypto.createHash('sha256').update(x).digest();
const UP = 0x01;
const UV = 0x04;
const AT = 0x40;

// `oorsprong`: de origin die de browser in clientDataJSON zet. `uv: false` = zonder Face ID of vingerafdruk.
function maakNepPasskey({ oorsprong, uv = true } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  // COSE-sleutel: kty EC2, alg ES256, crv P-256, x en y.
  const cose = isoCBOR.encode(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')],
  ]));
  const rawId = crypto.randomBytes(16);
  const id = b64(rawId);
  const vlaggen = () => UP | (uv ? UV : 0);
  const teller4 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const clientData = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

  return {
    id,
    // Het antwoord op registratie-opties (wat navigator.credentials.create oplevert, als JSON).
    registreer(opties, { origin = oorsprong, rpId = opties.rp.id } = {}) {
      const authData = Buffer.concat([
        sha(rpId), Buffer.from([vlaggen() | AT]), teller4(0),
        Buffer.alloc(16), Buffer.from([0, rawId.length]), rawId, Buffer.from(cose),
      ]);
      const attestationObject = isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
      return {
        id, rawId: id, type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: b64(clientData('webauthn.create', opties.challenge, origin)),
          attestationObject: b64(attestationObject),
          transports: ['internal', 'hybrid'],
        },
      };
    },
    // Het antwoord op login-opties (navigator.credentials.get), getekend met deze sleutel.
    teken(opties, { teller = 0, origin = oorsprong, rpId = opties.rpId } = {}) {
      const authData = Buffer.concat([sha(rpId), Buffer.from([vlaggen()]), teller4(teller)]);
      const cd = clientData('webauthn.get', opties.challenge, origin);
      const handtekening = crypto.sign('sha256', Buffer.concat([authData, sha(cd)]), privateKey);
      return {
        id, rawId: id, type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64(cd), authenticatorData: b64(authData), signature: b64(handtekening), userHandle: undefined },
      };
    },
  };
}

module.exports = { maakNepPasskey };
