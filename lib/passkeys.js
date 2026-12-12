// ── Passkeys: inloggen met Face ID of vingerafdruk (spec §6 en §12) ────────────
// Met @simplewebauthn/server (13.3.3, vast). Een vindbare sleutel (residentKey 'required') met user verification
// ('required'), zodat "Log in met Face ID" geen naam vraagt. De RP-ID is de hostnaam van APP_BASIS_URL: verandert
// het adres, dan werken de sleutels niet meer en volgt een nieuwe uitnodiging.
// Een challenge staat 5 minuten in het geheugen, geldt één keer (ook een mislukte poging verbruikt hem) en hoort bij
// één stroom: 'welkom' (met een uitnodiging), 'erbij' (een ingelogd lid voegt een sleutel toe) of 'login'. Zijn id
// gaat in het cookie kg_challenge (zie lib/applogin.js). De teller volgt verifyAuthenticationResponse: een teller die
// 0 blijft mag (iCloud-sleutelhanger, Google Wachtwoordmanager), een teller die terugloopt niet.
// Bewaard (via lees/schrijf, in appsleutels.json): per sleutel id, lid, publieke sleutel (base64url), teller,
// transports (alleen de bekende), gemaakt en toestel. Nooit in de log: challenges, challenge-id's of publieke sleutels.

'use strict';

const crypto = require('node:crypto');

const CHALLENGE_MS = 5 * 60 * 1000;
const MAX_CHALLENGES = 500; // vol: de oudste valt weg
const REGISTRATIE = new Set(['welkom', 'erbij']);
const TOESTELLEN = [
  [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Macintosh|Mac OS X/, 'Mac'],
  [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Linux/, 'Linux'],
];

// De transports die WebAuthn kent; wat de browser verder meestuurt, wordt niet bewaard.
const TRANSPORTS = ['usb', 'nfc', 'ble', 'internal', 'hybrid', 'smart-card', 'cable'];
const schoneTransports = (t) => (Array.isArray(t) ? [...new Set(t.filter((x) => TRANSPORTS.includes(x)))] : []);

// Een foutmelding van SimpleWebAuthn zonder lange base64url-waarden (daar zit de challenge in) en op één regel:
// stuurtekens (CR, LF en de rest van C0 en C1) worden een spatie, zodat een foutmelding geen eigen logregels kan maken.
const zonderGeheimen = (tekst) => String(tekst).replace(/[A-Za-z0-9_-]{20,}/g, '…').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');

// { oorsprong, rpId } uit APP_BASIS_URL. Leeg of onleesbaar (tests, een lokale proef): localhost op de poort van de
// app, met één logregel.
function oorsprongUit(basisUrl, { poort = 3002, log = console.log } = {}) {
  if (basisUrl) {
    try {
      const u = new URL(basisUrl);
      return { oorsprong: u.origin, rpId: u.hostname };
    } catch { /* hieronder */ }
  }
  const oorsprong = `http://localhost:${poort}`;
  log(`📱 APP_BASIS_URL ontbreekt of klopt niet: passkeys en uitnodigingen gaan uit van ${oorsprong}.`);
  return { oorsprong, rpId: 'localhost' };
}

// Een korte naam voor het toestel, uit de User-Agent van de registratie (voor het overzicht van de sleutels).
function toestelUit(ua) {
  const t = typeof ua === 'string' ? TOESTELLEN.find(([re]) => re.test(ua)) : null;
  return t ? t[1] : 'onbekend toestel';
}

// lees(): [sleutel]; schrijf([sleutel]). webauthn: de vier functies van SimpleWebAuthn (de tests geven stubs).
function maakPasskeys({ rpId, rpNaam = 'De Tempel', oorsprong, lees, schrijf, nu = () => Date.now(), webauthn = require('@simplewebauthn/server') }) {
  const challenges = new Map(); // challengeId → { doel, userId, challenge, gemaakt, ronde }
  // Na trekIn geldt geen registratie meer die daarvoor begon, ook niet een die al aan het verifiëren was.
  let ronde = 0;
  const ingetrokken = new Map(); // userId → de ronde waarin trekIn liep; challenges uit die ronde of eerder gelden niet

  function bewaarChallenge(c) {
    const t = nu();
    for (const [k, v] of challenges) if (t - v.gemaakt > CHALLENGE_MS) challenges.delete(k);
    while (challenges.size >= MAX_CHALLENGES) challenges.delete(challenges.keys().next().value);
    const id = crypto.randomBytes(16).toString('base64url');
    challenges.set(id, { ...c, gemaakt: t, ronde });
    return id;
  }

  // Eenmalig: weg bij elke poging, ook als hij verlopen is of bij een andere stroom hoort.
  function neemChallenge(id, doel) {
    if (typeof id !== 'string' || !challenges.has(id)) return null;
    const c = challenges.get(id);
    challenges.delete(id);
    return nu() - c.gemaakt <= CHALLENGE_MS && c.doel === doel ? c : null;
  }

  const isAntwoord = (a) => a !== null && typeof a === 'object' && typeof a.id === 'string';
  const meld = (wat, err) => console.warn(`⚠️ Passkey: ${wat} geweigerd: ${zonderGeheimen(err?.message ?? err)}`);

  async function registratieOpties(userId, naam, { doel = 'welkom' } = {}) {
    if (!REGISTRATIE.has(doel)) throw new Error(`Passkey: onbekend doel ${doel}`);
    const eigen = lees().filter((k) => k.userId === userId);
    const opties = await webauthn.generateRegistrationOptions({
      rpName: rpNaam,
      rpID: rpId,
      userName: naam || userId,
      userDisplayName: naam || userId,
      userID: new TextEncoder().encode(userId), // vast per lid: een nieuwe sleutel op hetzelfde toestel vervangt de oude
      attestationType: 'none',
      excludeCredentials: eigen.map((k) => ({ id: k.id, transports: k.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    return { opties, challengeId: bewaarChallenge({ doel, userId, challenge: opties.challenge }) };
  }

  // true als de sleutel bewaard is. `alsGeldig` (welkom: de uitnodiging gebruiken) draait pas na een geslaagde
  // verificatie, direct voor het bewaren en zonder await ertussen: false = niets bewaard.
  async function verifieerRegistratie(challengeId, userId, antwoord, { doel = 'welkom', toestel, alsGeldig } = {}) {
    const c = REGISTRATIE.has(doel) ? neemChallenge(challengeId, doel) : null;
    if (!c || c.userId !== userId || !isAntwoord(antwoord)) return false;
    let v;
    try {
      v = await webauthn.verifyRegistrationResponse({
        response: antwoord, expectedChallenge: c.challenge, expectedOrigin: oorsprong, expectedRPID: rpId, requireUserVerification: true,
      });
    } catch (err) { meld('registratie', err); return false; }
    const cred = v?.verified ? v.registrationInfo?.credential : null;
    if (!cred || (ingetrokken.get(userId) ?? -1) >= c.ronde) return false;
    const alle = lees();
    if (alle.some((k) => k.id === cred.id)) return false; // een sleutel-id hoort bij precies één lid
    if (alsGeldig && !alsGeldig()) return false;
    alle.push({
      id: cred.id, userId, publicKey: Buffer.from(cred.publicKey).toString('base64url'), teller: cred.counter,
      transports: schoneTransports(cred.transports), gemaakt: new Date(nu()).toISOString(), toestel: toestel || 'onbekend toestel',
    });
    schrijf(alle);
    return true;
  }

  async function loginOpties() {
    const opties = await webauthn.generateAuthenticationOptions({ rpID: rpId, userVerification: 'required' });
    return { opties, challengeId: bewaarChallenge({ doel: 'login', challenge: opties.challenge }) };
  }

  // Het lid van de bewaarde sleutel waarmee het antwoord getekend is, of null. Nooit een lid uit het antwoord zelf.
  async function verifieerLogin(challengeId, antwoord) {
    const c = neemChallenge(challengeId, 'login');
    if (!c || !isAntwoord(antwoord)) return null;
    const k = lees().find((x) => x.id === antwoord.id);
    if (!k) return null;
    let v;
    try {
      v = await webauthn.verifyAuthenticationResponse({
        response: antwoord, expectedChallenge: c.challenge, expectedOrigin: oorsprong, expectedRPID: rpId, requireUserVerification: true,
        credential: { id: k.id, publicKey: new Uint8Array(Buffer.from(k.publicKey, 'base64url')), counter: k.teller, transports: k.transports },
      });
    } catch (err) { meld('login', err); return null; }
    if (!v?.verified) return null;
    // Opnieuw lezen: tijdens de verificatie kan de sleutel zijn ingetrokken.
    const alle = lees();
    const bewaard = alle.find((x) => x.id === k.id && x.userId === k.userId);
    if (!bewaard) return null;
    bewaard.teller = v.authenticationInfo.newCounter;
    schrijf(alle);
    return k.userId;
  }

  const vanLid = (userId) => lees().filter((k) => k.userId === userId).map(({ id, gemaakt, toestel }) => ({ id, gemaakt, toestel }));
  const leden = () => [...new Set(lees().map((k) => k.userId))];

  // Alle sleutels van dit lid weg; geeft het aantal. Zijn sessies stopt de aanroeper (zie lib/applogin.js).
  function trekIn(userId) {
    ingetrokken.set(userId, ronde);
    ronde += 1;
    const alle = lees();
    const rest = alle.filter((k) => k.userId !== userId);
    if (rest.length !== alle.length) schrijf(rest);
    return alle.length - rest.length;
  }

  return { registratieOpties, verifieerRegistratie, loginOpties, verifieerLogin, vanLid, leden, trekIn };
}

module.exports = { maakPasskeys, oorsprongUit, toestelUit };
