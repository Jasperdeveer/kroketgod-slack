// ── Inloggen zonder Slack: de routes van de app-server, het beheer voor het dashboard en de kanaalleden ──
// Spec §6 (inloggen), §7 (leden zonder Slack) en §12 (veiligheid).
//
// De routes (maakLoginRoutes, geregistreerd vanuit lib/appserver.js):
//   POST /app/welkom/opties { geheim }            → { opties }, cookie kg_challenge   (een passkey maken met de link)
//   POST /app/welkom/klaar  { geheim, antwoord }  → { status: 'klaar' }, sessiecookie
//   POST /app/login/opties                        → { opties }, cookie kg_challenge   ("Log in met Face ID")
//   POST /app/login/klaar   { antwoord }          → { status: 'klaar' }, sessiecookie
//   POST /app/api/passkey/opties en /klaar        → een sleutel erbij voor wie al ingelogd is
//   POST /app/api/uitnodiging                     → { link } voor een eigen tweede toestel
//   GET  /app/api/ik                              → { userId, naam, passkeys, stand, slackGekoppeld }
// Het lid komt altijd van de server: bij welkom uit de uitnodiging, bij login uit de bewaarde sleutel, nooit uit de
// body. Pas na een geslaagde verificatie wordt de uitnodiging gebruikt, en een login krijgt pas een sessie als
// magApp 'ja' zegt. Het challenge-id staat alleen in kg_challenge (HttpOnly, Secure, SameSite=Strict, 5 minuten).
// Pogingen: welkom en login samen hoogstens 10 per uur per IP (IPv6 per /64). Alleen opties telt (één per stroom);
// klaar telt niet, want dat kan alleen met een geldige, eenmalige challenge, en een geslaagde klaar haalt de poging
// van zijn opties weer weg. Zo kunnen collega's achter één kantoor-IP gewoon inloggen. /app/api/* staat achter de
// sessie en magApp ('toegang' in lib/appserver.js). Geheimen, challenge-id's en sleutels komen nooit in de log.

'use strict';

const { toestelUit } = require('./passkeys.js');
const { LID_ZONDER_SLACK } = require('./uitnodigingen.js');

const MAX_POGINGEN = 10; // mislukte of lopende stromen van welkom en login samen, per IP (IPv6: per /64) per uur
const MAX_PER_LID = 10; // sleutel-opties en links per lid per uur
const UUR = 3600 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000; // zo lang geldt een challenge (lib/passkeys.js)
const challengeCookie = (waarde, maxAge = 300) => `kg_challenge=${waarde}; HttpOnly; Secure; SameSite=Strict; Path=/app; Max-Age=${maxAge}`;
const CHALLENGE_WEG = challengeCookie('', 0);
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const ONJUIST = { fout: 'onjuist verzoek' };

// Uit lib/appserver.js: json, toegang, teVaak, koekje, sessieCookie, cookieErbij en nietBeschikbaar; ipVan(req) is de
// ipSleutel van het echte adres; poortDicht de tekst voor 'dicht'; oorsprong de origin van APP_BASIS_URL; stand de
// stand die ook /app/stand noemt.
function maakLoginRoutes({ deps, json, toegang, teVaak, ipVan, koekje, sessieCookie, cookieErbij, nietBeschikbaar, poortDicht, oorsprong, stand }) {
  const { passkeys, uitnodigingen } = deps;
  const pogingen = new Map(); // ipSleutel → tijdstippen (via teVaak)
  const pogingVan = new Map(); // challengeId → { sleutel, ts }: de poging die zijn opties telde
  const perLid = new Map(); // userId → tijdstippen
  const naamVan = (userId) => deps.lidInfo?.(userId)?.naam ?? null;
  const link = (geheim) => `${oorsprong}/app/welkom#${geheim}`;

  // magApp voor wie nog geen sessie heeft. true als het mag; anders is het antwoord al gestuurd.
  async function magErin(res, userId) {
    const mag = await deps.magApp(userId);
    if (mag === 'buitenstaander') { nietBeschikbaar(res); return false; }
    if (mag !== 'ja') { json(res, 403, { fout: poortDicht }); return false; }
    return true;
  }

  // Onthoud welke poging deze challenge opleverde; challenges die nooit klaar kwamen, vallen na 5 minuten weg.
  function onthoud(challengeId, poging) {
    const nu = Date.now();
    for (const [k, p] of pogingVan) if (nu - p.ts > CHALLENGE_MS) pogingVan.delete(k);
    pogingVan.set(challengeId, poging);
  }

  // De poging van de opties bij deze challenge (en vergeet hem: een challenge geldt één keer).
  function neemPoging(req) {
    const cid = koekje(req, 'kg_challenge');
    const p = cid ? pogingVan.get(cid) : undefined;
    if (cid) pogingVan.delete(cid);
    return p;
  }

  // Een geslaagde stroom telt niet mee: zijn poging gaat uit de telling.
  function telNiet(poging) {
    const t = poging && pogingen.get(poging.sleutel);
    const i = t ? t.indexOf(poging.ts) : -1;
    if (i === -1) return;
    t.splice(i, 1);
    if (!t.length) pogingen.delete(poging.sleutel);
  }

  const geefSessie = (res, userId, poging) => {
    telNiet(poging);
    return json(res, 200, { status: 'klaar' }, {
      'Set-Cookie': [sessieCookie(deps.sessies.maakSessie(userId).sessie), CHALLENGE_WEG],
    });
  };

  async function welkomOpties(req, res, body, poging) {
    const u = uitnodigingen.lees(body.geheim);
    if (!u) return json(res, 410, { fout: 'verlopen' });
    if (!(await magErin(res, u.userId))) return undefined;
    const { opties, challengeId } = await passkeys.registratieOpties(u.userId, u.naam || naamVan(u.userId), { doel: 'welkom' });
    onthoud(challengeId, poging);
    return json(res, 200, { opties }, { 'Set-Cookie': challengeCookie(challengeId) });
  }

  async function welkomKlaar(req, res, body) {
    cookieErbij(res, CHALLENGE_WEG);
    const poging = neemPoging(req);
    const u = uitnodigingen.lees(body.geheim);
    if (!u) return json(res, 410, { fout: 'verlopen' });
    if (!(await magErin(res, u.userId))) return undefined;
    let verbruikt = false;
    const ok = await passkeys.verifieerRegistratie(koekje(req, 'kg_challenge'), u.userId, body.antwoord, {
      doel: 'welkom',
      toestel: toestelUit(req.headers['user-agent']),
      // Na de verificatie en vlak voor het bewaren: zo levert één link nooit twee sleutels op.
      alsGeldig: () => { verbruikt = !uitnodigingen.gebruik(body.geheim); return !verbruikt; },
    });
    if (verbruikt) return json(res, 410, { fout: 'verlopen' });
    if (!ok) return json(res, 400, { fout: 'niet geverifieerd' });
    return geefSessie(res, u.userId, poging);
  }

  async function loginOpties(req, res, body, poging) {
    const { opties, challengeId } = await passkeys.loginOpties();
    onthoud(challengeId, poging);
    return json(res, 200, { opties }, { 'Set-Cookie': challengeCookie(challengeId) });
  }

  async function loginKlaar(req, res, body) {
    cookieErbij(res, CHALLENGE_WEG);
    const poging = neemPoging(req);
    const userId = await passkeys.verifieerLogin(koekje(req, 'kg_challenge'), body.antwoord);
    if (!userId) return json(res, 401, { fout: 'onbekend' });
    // Een sleutel overleeft het verlies van toegang (geweerd, buitenstaander): eerst magApp, dan pas een sessie.
    if (!(await magErin(res, userId))) return undefined;
    // Tijdens magApp (in stand slack een vraag aan Slack) kan het dashboard de sleutel hebben ingetrokken: dan niet.
    if (!passkeys.vanLid(userId).some((k) => k.id === body.antwoord.id)) return json(res, 401, { fout: 'onbekend' });
    return geefSessie(res, userId, poging);
  }

  const OPENBAAR = {
    '/app/welkom/opties': welkomOpties, '/app/welkom/klaar': welkomKlaar,
    '/app/login/opties': loginOpties, '/app/login/klaar': loginKlaar,
  };

  // Zonder sessie. true als de route hier hoort. Alleen opties telt een poging (ook een ongeldig verzoek).
  async function openbaar(req, res, method, pad, body) {
    if (method !== 'POST' || !Object.hasOwn(OPENBAAR, pad)) return false;
    let poging;
    if (pad.endsWith('/opties')) {
      const sleutel = ipVan(req);
      if (teVaak(pogingen, sleutel, MAX_POGINGEN, UUR)) { json(res, 429, { fout: 'te vaak' }); return true; }
      poging = { sleutel, ts: pogingen.get(sleutel).at(-1) };
    }
    const goed = isObject(body)
      && (!pad.startsWith('/app/welkom/') || typeof body.geheim === 'string')
      && (!pad.endsWith('/klaar') || isObject(body.antwoord));
    if (!goed) { json(res, 400, ONJUIST); return true; }
    await OPENBAAR[pad](req, res, body, poging);
    return true;
  }

  // ── Achter de sessie ──
  async function passkeyOpties(req, res, s) {
    const { opties, challengeId } = await passkeys.registratieOpties(s.userId, naamVan(s.userId), { doel: 'erbij' });
    return json(res, 200, { opties }, { 'Set-Cookie': challengeCookie(challengeId) });
  }

  async function passkeyKlaar(req, res, s, body) {
    cookieErbij(res, CHALLENGE_WEG); // naast de verlengde sessie (sessieVan in lib/appserver.js), niet in plaats ervan
    const ok = await passkeys.verifieerRegistratie(koekje(req, 'kg_challenge'), s.userId, body.antwoord, {
      doel: 'erbij', toestel: toestelUit(req.headers['user-agent']),
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 400, { fout: 'niet geverifieerd' });
  }

  function uitnodiging(req, res, s) {
    const naam = naamVan(s.userId);
    const { geheim } = uitnodigingen.maak(s.userId, naam ? { naam } : {});
    return json(res, 200, { link: link(geheim) });
  }

  function ik(req, res, s) {
    return json(res, 200, {
      userId: s.userId,
      naam: naamVan(s.userId),
      passkeys: passkeys.vanLid(s.userId),
      stand,
      slackGekoppeld: !!deps.sessies.userToken(s.userId),
    });
  }

  const API = {
    'POST /app/api/passkey/opties': passkeyOpties, 'POST /app/api/passkey/klaar': passkeyKlaar,
    'POST /app/api/uitnodiging': uitnodiging, 'GET /app/api/ik': ik,
  };
  const BEPERKT = new Set(['POST /app/api/passkey/opties', 'POST /app/api/uitnodiging']);

  // Achter de sessie en magApp. true als de route hier hoort (ook als toegang hem weigerde).
  async function api(req, res, s, method, pad, body) {
    const k = `${method} ${pad}`;
    if (!Object.hasOwn(API, k)) return false;
    if (!(await toegang(res, s))) return true;
    if (BEPERKT.has(k) && teVaak(perLid, s.userId, MAX_PER_LID, UUR)) { json(res, 429, { fout: 'te vaak' }); return true; }
    if (k === 'POST /app/api/passkey/klaar' && !(isObject(body) && isObject(body.antwoord))) { json(res, 400, ONJUIST); return true; }
    await API[k](req, res, s, body);
    return true;
  }

  return { openbaar, api };
}

// De kanaalleden in stand 'app' (spec §4 en §7): members.json, plus wie een open uitnodiging heeft, plus wie na het
// welkom een passkey heeft maar nog niet in members.json staat (dat doet de intake in de Home): de leden zonder Slack,
// en wie het dashboard weer toeliet. Min wie geweerd is. Een ander Slack-lid met alleen een passkey telt niet: wie in
// stand slack door het tribunaal uit members.json ging, is na de overstap niet zomaar terug.
function kanaalLeden({ leden, open, metSleutel, toegelaten = [], geweerd = {} }) {
  const terug = new Set(toegelaten);
  const ids = new Set([...leden, ...open, ...metSleutel.filter((id) => LID_ZONDER_SLACK.test(id) || terug.has(id))]);
  return [...ids].filter((id) => !Object.hasOwn(geweerd, id));
}

// kanaalLeden uit de echte bronnen (index.js). leden() is members.json, geweerd() meta.geweerd. Een toegelaten lid
// valt hier uit 'toegelaten' zodra hij weer in members.json staat of opnieuw geweerd is.
function maakKanaalLeden({ leden, geweerd, uitnodigingen, passkeys, sessies }) {
  return () => {
    const l = leden();
    const g = geweerd();
    return kanaalLeden({
      leden: Object.keys(l),
      open: uitnodigingen.open().map((u) => u.userId),
      metSleutel: passkeys.leden(),
      toegelaten: sessies.toegelaten((id) => Object.hasOwn(l, id) || Object.hasOwn(g, id)),
      geweerd: g,
    });
  };
}

// ── Het beheer in het dashboard (de app-kaart) ──
// Elke actie geeft [status, data]; index.js zet dat om in een antwoord. leden() is members.json, geweerd() en
// zetGeweerd() zijn meta.geweerd; vergeet(userId) gooit de bewaarde lidmaatschapscontrole van magApp weg;
// naVertrek(userId) is de gedeelde uitgang van index.js (lidWeg): magApp opnieuw, de live stromen dicht en geen
// pushmeldingen meer. Het audit-log krijgt nooit het geheim van een link.
function maakAppBeheer({
  stand, oorsprong, passkeys, uitnodigingen, sessies, leden, geweerd, zetGeweerd,
  vergeet = () => {}, naVertrek = () => {}, audit = () => {},
}) {
  const link = (geheim) => `${oorsprong}/app/welkom#${geheim}`;
  const bekendeNaam = (id) => leden()[id]?.bijnaam || sessies.lidZonderSlack(id)?.naam || null;
  const naam = (id) => bekendeNaam(id) || id;
  const fout = (status, error) => [status, { ok: false, error }];
  const ongeldig = (id) => typeof id !== 'string' || !/^[UW][A-Z0-9]{2,}$/.test(id);

  function nodigUit(userId) {
    const n = bekendeNaam(userId);
    const { geheim } = uitnodigingen.maak(userId, n ? { naam: n } : {});
    vergeet(userId);
    return link(geheim);
  }

  return {
    uitnodiging(userId) {
      if (ongeldig(userId)) return fout(400, 'Ongeldig lid-id');
      if (Object.hasOwn(geweerd(), userId)) return fout(409, `${naam(userId)} is geweerd. Kies eerst "Weer toelaten".`);
      const l = nodigUit(userId);
      audit(`${naam(userId)}: uitnodiging gemaakt`);
      return [200, { ok: true, link: l }];
    },

    // Alleen in stand 'app': in Slack zou <@UKG…> een onbekende gebruiker zijn.
    nieuwLid(ruweNaam) {
      if (stand !== 'app') return fout(409, 'Een lid zonder Slack kan alleen in stand app. In stand slack zou Slack hem als onbekende gebruiker tonen.');
      const n = String(ruweNaam ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
      if (!n) return fout(400, 'Naam is verplicht');
      const bestaand = new Set([
        ...Object.keys(leden()), ...sessies.ledenZonderSlack(), ...passkeys.leden(),
        ...uitnodigingen.open().map((u) => u.userId), ...Object.keys(geweerd()),
      ]);
      const userId = uitnodigingen.nieuwLidId(bestaand);
      sessies.voegLidZonderSlackToe(userId, n);
      const l = nodigUit(userId);
      audit(`nieuw lid zonder Slack: ${n} (${userId})`);
      return [200, { ok: true, userId, link: l }];
    },

    // Alle sleutels weg, alle sessies gestopt, de live stromen dicht en geen pushmeldingen meer.
    intrekken(userId) {
      if (ongeldig(userId)) return fout(400, 'Ongeldig lid-id');
      const sleutels = passkeys.trekIn(userId);
      const gestopt = sessies.beeindigSessiesVan(userId);
      naVertrek(userId);
      audit(`${naam(userId)}: ${sleutels} sleutel(s) ingetrokken, ${gestopt} sessie(s) gestopt`);
      return [200, { ok: true, ingetrokken: sleutels }];
    },

    // Na een kick door het tribunaal: uit geweerd, 'toegelaten' (zodat hij met zijn passkey kanaallid blijft tot zijn
    // intake hem weer in members.json zet) en een nieuwe link. De aanmelding doet het lid daarna zelf.
    toelaten(userId) {
      if (ongeldig(userId)) return fout(400, 'Ongeldig lid-id');
      const g = geweerd();
      if (Object.hasOwn(g, userId)) {
        delete g[userId];
        zetGeweerd(g);
      }
      sessies.laatToe(userId);
      const l = nodigUit(userId);
      audit(`${naam(userId)}: weer toegelaten, met een nieuwe uitnodiging`);
      return [200, { ok: true, link: l }];
    },

    // Voor /api/stats: per lid de sleutels (en sinds wanneer), een open uitnodiging, zonder Slack en geweerd.
    overzicht() {
      const g = geweerd();
      const open = new Map(uitnodigingen.open().map((u) => [u.userId, u.tot]));
      const ids = new Set([...Object.keys(leden()), ...sessies.ledenZonderSlack(), ...passkeys.leden(), ...open.keys(), ...Object.keys(g)]);
      return [...ids].map((id) => {
        const sleutels = passkeys.vanLid(id);
        return {
          userId: id, naam: naam(id), zonderSlack: LID_ZONDER_SLACK.test(id), passkeys: sleutels.length,
          sinds: sleutels.map((k) => k.gemaakt).sort()[0] ?? null, uitnodiging: open.get(id) ?? null, geweerd: Object.hasOwn(g, id),
        };
      }).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
    },
  };
}

module.exports = { maakLoginRoutes, kanaalLeden, maakKanaalLeden, maakAppBeheer };
