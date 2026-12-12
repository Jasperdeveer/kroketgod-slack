// Tests voor de passkeys van de app (spec §6 en §12). De meeste vervangen de functies van SimpleWebAuthn door
// stubs; de teller en de vorm van de opties gaan door de echte bibliotheek, met een nep-authenticator
// (lib/neppasskey.js). Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maakPasskeys, oorsprongUit, toestelUit } = require('./passkeys.js');
const { maakNepPasskey } = require('./neppasskey.js');

const OORSPRONG = 'https://tempel.voorbeeld.nl';
const RP = 'tempel.voorbeeld.nl';
const MIN = 60 * 1000;
const START = Date.parse('2026-12-12T10:00:00Z');

// Stubs die de challenge echt vergelijken: een antwoord draagt de challenge waarop het antwoordt.
function stubs() {
  let n = 0;
  const gezien = [];
  return {
    gezien,
    generateRegistrationOptions: async (o) => {
      gezien.push(['regOpties', o]);
      n += 1;
      return { challenge: `reg-${n}`, rp: { id: o.rpID, name: o.rpName }, excludeCredentials: o.excludeCredentials };
    },
    generateAuthenticationOptions: async (o) => { n += 1; gezien.push(['logOpties', o]); return { challenge: `log-${n}`, rpId: o.rpID }; },
    verifyRegistrationResponse: async (o) => {
      gezien.push(['reg', o]);
      if (o.response.challenge !== o.expectedChallenge) throw new Error('Unexpected registration response challenge');
      return {
        verified: true,
        registrationInfo: { credential: { id: o.response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ['internal'] } },
      };
    },
    verifyAuthenticationResponse: async (o) => {
      gezien.push(['log', o]);
      if (o.response.challenge !== o.expectedChallenge) throw new Error('Unexpected authentication response challenge');
      return { verified: true, authenticationInfo: { newCounter: o.credential.counter } };
    },
  };
}

// `echt`: de echte @simplewebauthn/server in plaats van de stubs.
function maak({ webauthn = stubs(), echt = false, rpId = RP, oorsprong = OORSPRONG } = {}) {
  let sleutels = [];
  let klok = START;
  const p = maakPasskeys({
    rpId, rpNaam: 'De Tempel', oorsprong,
    lees: () => structuredClone(sleutels),
    schrijf: (w) => { sleutels = structuredClone(w); },
    nu: () => klok,
    webauthn: echt ? undefined : webauthn,
  });
  return { p, webauthn, sleutels: () => sleutels, zet: (ms) => { klok = ms; } };
}

// Registreert sleutel `id` voor `userId` via de stubs; geeft true/false.
async function registreer(p, userId, id, doel = 'welkom') {
  const { opties, challengeId } = await p.registratieOpties(userId, 'Bitterbal', { doel });
  return p.verifieerRegistratie(challengeId, userId, { id, challenge: opties.challenge }, { doel, toestel: 'iPhone' });
}

test('challenge verloopt na 5 minuten', async () => {
  const { p, zet } = maak();
  const ververs = async (soort, na) => {
    zet(START);
    const o = soort === 'login' ? await p.loginOpties() : await p.registratieOpties('U1', 'Bitterbal');
    zet(START + na);
    const antwoord = { id: 'k1', challenge: o.opties.challenge };
    return soort === 'login' ? p.verifieerLogin(o.challengeId, antwoord) : p.verifieerRegistratie(o.challengeId, 'U1', antwoord);
  };
  assert.equal(await ververs('registratie', 5 * MIN + 1), false);
  assert.equal(await ververs('registratie', 5 * MIN), true); // precies 5 minuten mag nog
  assert.equal(await ververs('login', 5 * MIN + 1), null);
  assert.equal(await ververs('login', 5 * MIN), 'U1');
});

test('challenge is eenmalig', async () => {
  const { p } = maak();
  const o = await p.registratieOpties('U1', 'Bitterbal');
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k1', challenge: o.opties.challenge }), true);
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k2', challenge: o.opties.challenge }), false);
  const l = await p.loginOpties();
  assert.equal(await p.verifieerLogin(l.challengeId, { id: 'k1', challenge: l.opties.challenge }), 'U1');
  assert.equal(await p.verifieerLogin(l.challengeId, { id: 'k1', challenge: l.opties.challenge }), null);
  // Ook een mislukte poging verbruikt hem.
  const m = await p.loginOpties();
  const stil = console.warn;
  console.warn = () => {};
  try { assert.equal(await p.verifieerLogin(m.challengeId, { id: 'k1', challenge: 'vals' }), null); } finally { console.warn = stil; }
  assert.equal(await p.verifieerLogin(m.challengeId, { id: 'k1', challenge: m.opties.challenge }), null);
});

test('een challenge geldt alleen in zijn eigen stroom: registreren of inloggen, welkom of erbij', async () => {
  const { p } = maak();
  const l = await p.loginOpties();
  assert.equal(await p.verifieerRegistratie(l.challengeId, 'U1', { id: 'k1', challenge: l.opties.challenge }), false);
  const r = await p.registratieOpties('U1', 'Bitterbal', { doel: 'welkom' });
  assert.equal(await p.verifieerLogin(r.challengeId, { id: 'k1', challenge: r.opties.challenge }), null);
  const w = await p.registratieOpties('U1', 'Bitterbal', { doel: 'welkom' });
  assert.equal(await p.verifieerRegistratie(w.challengeId, 'U1', { id: 'k1', challenge: w.opties.challenge }, { doel: 'erbij' }), false);
  const e = await p.registratieOpties('U1', 'Bitterbal', { doel: 'erbij' });
  assert.equal(await p.verifieerRegistratie(e.challengeId, 'U1', { id: 'k1', challenge: e.opties.challenge }, { doel: 'welkom' }), false);
  assert.deepEqual(p.vanLid('U1'), []);
});

test('een challenge hoort bij het lid waarvoor hij gemaakt is', async () => {
  const { p } = maak();
  const o = await p.registratieOpties('U1', 'Bitterbal');
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U2', { id: 'k1', challenge: o.opties.challenge }), false);
  assert.deepEqual(p.vanLid('U2'), []);
});

test('vreemde challenge-id\'s en antwoorden gooien niet', async () => {
  const { p } = maak();
  for (const id of [undefined, null, '', 42, '__proto__', 'constructor']) {
    assert.equal(await p.verifieerRegistratie(id, 'U1', { id: 'k1' }), false);
    assert.equal(await p.verifieerLogin(id, { id: 'k1' }), null);
  }
  const l = await p.loginOpties();
  assert.equal(await p.verifieerLogin(l.challengeId, null), null);
  const r = await p.registratieOpties('U1', 'Bitterbal');
  assert.equal(await p.verifieerRegistratie(r.challengeId, 'U1', 'geen object'), false);
});

test('registreren bewaart de publieke sleutel als base64url, met tijd en toestel; vanLid toont alleen id, gemaakt en toestel', async () => {
  const { p, sleutels } = maak();
  assert.equal(await registreer(p, 'U1', 'k1'), true);
  assert.deepEqual(sleutels(), [{
    id: 'k1', userId: 'U1', publicKey: 'AQID', teller: 0, transports: ['internal'],
    gemaakt: new Date(START).toISOString(), toestel: 'iPhone',
  }]);
  assert.deepEqual(p.vanLid('U1'), [{ id: 'k1', gemaakt: new Date(START).toISOString(), toestel: 'iPhone' }]);
  assert.deepEqual(p.leden(), ['U1']);
});

test('opties sluiten de eigen sleutels uit en vragen Face ID; verifiëren eist user verification', async () => {
  const { p, webauthn } = maak();
  await registreer(p, 'U1', 'k1');
  await registreer(p, 'U2', 'k2');
  await p.registratieOpties('U1', 'Bitterbal');
  const [, o] = webauthn.gezien.filter(([s]) => s === 'regOpties').at(-1);
  assert.deepEqual(o.excludeCredentials, [{ id: 'k1', transports: ['internal'] }]);
  assert.deepEqual(o.authenticatorSelection, { residentKey: 'required', userVerification: 'required' });
  assert.equal(o.rpID, RP);
  assert.equal(o.rpName, 'De Tempel');
  assert.equal(o.userName, 'Bitterbal');
  assert.equal(Buffer.from(o.userID).toString(), 'U1');
  await p.loginOpties();
  const [, l] = webauthn.gezien.filter(([s]) => s === 'logOpties').at(-1);
  assert.equal(l.userVerification, 'required');
  for (const [s, v] of webauthn.gezien.filter(([x]) => x === 'reg' || x === 'log')) {
    assert.equal(v.expectedOrigin, OORSPRONG, s);
    assert.equal(v.expectedRPID, RP, s);
    assert.equal(v.requireUserVerification, true, s);
  }
});

test('alsGeldig false: niets bewaard', async () => {
  const { p } = maak();
  const o = await p.registratieOpties('U1', 'Bitterbal');
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k1', challenge: o.opties.challenge }, { alsGeldig: () => false }), false);
  assert.deepEqual(p.vanLid('U1'), []);
});

test('een sleutel-id dat al bestaat, wordt niet nog eens geregistreerd, ook niet voor een ander lid', async () => {
  const { p } = maak();
  assert.equal(await registreer(p, 'U1', 'k1'), true);
  assert.equal(await registreer(p, 'U2', 'k1'), false);
  assert.equal(await registreer(p, 'U1', 'k1'), false);
  assert.deepEqual(p.leden(), ['U1']);
});

test('verifieerLogin: het lid komt uit de bewaarde sleutel; onbekende of tussendoor ingetrokken sleutel geeft null', async () => {
  const webauthn = stubs();
  const { p } = maak({ webauthn });
  await registreer(p, 'U1', 'k1');
  let l = await p.loginOpties();
  assert.equal(await p.verifieerLogin(l.challengeId, { id: 'k-onbekend', challenge: l.opties.challenge }), null);
  l = await p.loginOpties();
  // Ingetrokken terwijl de verificatie liep.
  const echt = webauthn.verifyAuthenticationResponse;
  webauthn.verifyAuthenticationResponse = async (o) => { p.trekIn('U1'); return echt(o); };
  assert.equal(await p.verifieerLogin(l.challengeId, { id: 'k1', challenge: l.opties.challenge }), null);
  assert.deepEqual(p.vanLid('U1'), []);
});

test('een fout van de bibliotheek: geen sessie, en de log noemt geen challenge', async () => {
  const webauthn = stubs();
  const { p } = maak({ webauthn });
  await registreer(p, 'U1', 'k1');
  const l = await p.loginOpties();
  webauthn.verifyAuthenticationResponse = async () => { throw new Error(`Unexpected authentication response challenge "${l.opties.challenge}xYzAbCdEfGhIjKlMnOpQrStUv"`); };
  const echt = console.warn;
  const regels = [];
  console.warn = (...a) => regels.push(a.join(' '));
  try {
    assert.equal(await p.verifieerLogin(l.challengeId, { id: 'k1', challenge: l.opties.challenge }), null);
  } finally { console.warn = echt; }
  assert.equal(regels.length, 1);
  assert.ok(!regels[0].includes('xYzAbCdEfGhIjKlMnOpQrStUv'));
  assert.ok(!regels[0].includes(l.challengeId));
});

test('een foutmelding van de bibliotheek komt op één regel in de log: geen CR, LF of andere stuurtekens', async () => {
  const webauthn = stubs();
  const { p } = maak({ webauthn });
  const regels = [];
  const echt = console.warn;
  console.warn = (...a) => regels.push(a.join(' '));
  try {
    for (const bericht of ['Onverwacht\r\n⚠️ Passkey: vervalste regel', 'tab\there, bel\u0007, esc\u001b[31mrood\u001b[0m, del\u007f, nul\u0000, nel\u0085']) {
      webauthn.verifyRegistrationResponse = async () => { throw new Error(bericht); };
      const o = await p.registratieOpties('U1', 'Bitterbal');
      assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k1', challenge: o.opties.challenge }), false);
    }
  } finally { console.warn = echt; }
  assert.equal(regels.length, 2);
  for (const r of regels) assert.doesNotMatch(r, /[\u0000-\u001f\u007f-\u009f]/, JSON.stringify(r));
  assert.match(regels[0], /Onverwacht ⚠️ Passkey: vervalste regel$/);
});

test('alleen bekende transports worden bewaard (usb, nfc, ble, internal, hybrid, smart-card, cable), elk één keer', async () => {
  const webauthn = stubs();
  const { p, sleutels } = maak({ webauthn });
  const echt = webauthn.verifyRegistrationResponse;
  let transports;
  webauthn.verifyRegistrationResponse = async (o) => {
    const v = await echt(o);
    v.registrationInfo.credential.transports = transports;
    return v;
  };
  transports = ['internal', 'hybrid', 'usb', 'nfc', 'ble', 'smart-card', 'cable', '<script>', 'INTERNAL', 42, null, { x: 1 }, 'internal', 'x'.repeat(64)];
  assert.equal(await registreer(p, 'U1', 'k1'), true);
  assert.deepEqual(sleutels()[0].transports, ['internal', 'hybrid', 'usb', 'nfc', 'ble', 'smart-card', 'cable']);
  for (const [i, raar] of [undefined, 'usb', { 0: 'usb', length: 1 }].entries()) {
    transports = raar;
    assert.equal(await registreer(p, 'U1', `k${i + 2}`), true);
    assert.deepEqual(sleutels().at(-1).transports, [], JSON.stringify(raar));
  }
});

test('trekIn verwijdert alle sleutels van het lid', async () => {
  const { p } = maak();
  await registreer(p, 'U1', 'k1');
  await registreer(p, 'U1', 'k2', 'erbij');
  await registreer(p, 'U2', 'k3');
  // Een lopende registratie van dat lid geldt daarna ook niet meer.
  const o = await p.registratieOpties('U1', 'Bitterbal', { doel: 'erbij' });
  assert.equal(p.trekIn('U1'), 2);
  assert.deepEqual(p.vanLid('U1'), []);
  assert.deepEqual(p.leden(), ['U2']);
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k4', challenge: o.opties.challenge }, { doel: 'erbij' }), false);
  assert.equal(p.trekIn('U1'), 0);
  // Een nieuwe registratie na het intrekken mag wel (zoals na een nieuwe uitnodiging).
  assert.equal(await registreer(p, 'U1', 'k5'), true);
  assert.deepEqual(p.vanLid('U1').map((k) => k.id), ['k5']);
});

test('trekIn tijdens een lopende registratie: de sleutel wordt niet bewaard', async () => {
  const webauthn = stubs();
  const { p } = maak({ webauthn });
  const o = await p.registratieOpties('U1', 'Bitterbal');
  const echt = webauthn.verifyRegistrationResponse;
  webauthn.verifyRegistrationResponse = async (v) => { p.trekIn('U1'); return echt(v); };
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', { id: 'k1', challenge: o.opties.challenge }), false);
  assert.deepEqual(p.vanLid('U1'), []);
});

// ── Met de echte @simplewebauthn/server ──

test('registratieOpties met de echte bibliotheek: rp.id, vindbare sleutel en user verification', async () => {
  const { p } = maak({ echt: true });
  const { opties, challengeId } = await p.registratieOpties('UKGABCDEFGH', 'Bitterbal');
  assert.equal(opties.rp.id, RP);
  assert.equal(opties.rp.name, 'De Tempel');
  assert.equal(opties.authenticatorSelection.residentKey, 'required');
  assert.equal(opties.authenticatorSelection.userVerification, 'required');
  assert.equal(opties.user.name, 'Bitterbal');
  assert.equal(opties.attestation, 'none');
  assert.match(opties.challenge, /^[A-Za-z0-9_-]{20,}$/);
  assert.equal(typeof challengeId, 'string');
  assert.notEqual(challengeId, opties.challenge);
  const l = await p.loginOpties();
  assert.equal(l.opties.rpId, RP);
  assert.equal(l.opties.userVerification, 'required');
});

test('teller 0 → 0 mag, 5 → 3 niet (echte bibliotheek, nep-authenticator)', async () => {
  const { p, sleutels } = maak({ echt: true });
  const k = maakNepPasskey({ oorsprong: OORSPRONG });
  const o = await p.registratieOpties('U1', 'Bitterbal');
  assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', k.registreer(o.opties)), true);
  const login = async (teller) => {
    const l = await p.loginOpties();
    return p.verifieerLogin(l.challengeId, k.teken(l.opties, { teller }));
  };
  assert.equal(await login(0), 'U1');
  assert.equal(await login(0), 'U1');
  assert.equal(await login(5), 'U1');
  assert.equal(sleutels()[0].teller, 5);
  const stil = console.warn;
  console.warn = () => {};
  try { assert.equal(await login(3), null); } finally { console.warn = stil; }
  assert.equal(sleutels()[0].teller, 5);
  assert.equal(await login(6), 'U1');
});

test('echte bibliotheek: verkeerde oorsprong, ander rp-id of geen Face ID wordt geweigerd', async () => {
  const stil = console.warn;
  console.warn = () => {};
  try {
    const { p } = maak({ echt: true });
    const k = maakNepPasskey({ oorsprong: OORSPRONG });
    let o = await p.registratieOpties('U1', 'Bitterbal');
    assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', k.registreer(o.opties, { origin: 'https://boef.example' })), false);
    o = await p.registratieOpties('U1', 'Bitterbal');
    assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', k.registreer(o.opties, { rpId: 'boef.example' })), false);
    const zonderUv = maakNepPasskey({ oorsprong: OORSPRONG, uv: false });
    o = await p.registratieOpties('U1', 'Bitterbal');
    assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', zonderUv.registreer(o.opties)), false);
    o = await p.registratieOpties('U1', 'Bitterbal');
    assert.equal(await p.verifieerRegistratie(o.challengeId, 'U1', k.registreer(o.opties)), true);
    let l = await p.loginOpties();
    assert.equal(await p.verifieerLogin(l.challengeId, k.teken(l.opties, { origin: 'https://boef.example' })), null);
    // Een andere sleutel die zich voordoet als k1: de handtekening klopt niet.
    const vals = maakNepPasskey({ oorsprong: OORSPRONG });
    l = await p.loginOpties();
    const a = vals.teken(l.opties);
    assert.equal(await p.verifieerLogin(l.challengeId, { ...a, id: k.id, rawId: k.id }), null);
  } finally { console.warn = stil; }
});

test('oorsprongUit: de hostnaam van APP_BASIS_URL; leeg valt terug op localhost met één logregel', () => {
  const regels = [];
  const log = (...a) => regels.push(a.join(' '));
  assert.deepEqual(oorsprongUit('https://tempel.voorbeeld.nl', { log }), { oorsprong: 'https://tempel.voorbeeld.nl', rpId: 'tempel.voorbeeld.nl' });
  assert.deepEqual(oorsprongUit('https://tempel.voorbeeld.nl/', { log }), { oorsprong: 'https://tempel.voorbeeld.nl', rpId: 'tempel.voorbeeld.nl' });
  assert.equal(regels.length, 0);
  assert.deepEqual(oorsprongUit('', { log, poort: 3002 }), { oorsprong: 'http://localhost:3002', rpId: 'localhost' });
  assert.deepEqual(oorsprongUit(undefined, { log, poort: 3002 }), { oorsprong: 'http://localhost:3002', rpId: 'localhost' });
  assert.equal(regels.length, 2);
  assert.match(regels[0], /localhost:3002/);
});

test('toestelUit: een korte naam uit de User-Agent', () => {
  assert.equal(toestelUit('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15'), 'iPhone');
  assert.equal(toestelUit('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'iPad');
  assert.equal(toestelUit('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'Android');
  assert.equal(toestelUit('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'Mac');
  assert.equal(toestelUit('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows');
  assert.equal(toestelUit(undefined), 'onbekend toestel');
});
