// ── De pushroutes van De Tempel (Taak 12) ─────────────────────────────────────
// GET  /app/api/push/sleutel    → { sleutel, voorkeuren }: de publieke VAPID-sleutel voor pushManager.subscribe
// POST /app/api/push/abonneer   { endpoint, keys: { p256dh, auth } } → { ok, voorkeuren }
// POST /app/api/push/afmelden   { endpoint } → { ok }
// POST /app/api/push/voorkeur   { soort, aan } → { ok, voorkeuren }
// Allemaal achter de sessie (appserver.js) en magApp 'ja' (toegang); de Origin van een POST toetst appserver.js al.
// Het abonnement zelf toetst deps.push.abonneer streng (lib/apppush.js). Elk antwoord is private, no-store (de standaard
// van de server). Een buitenstaander raakt via toegang ook zijn abonnementen kwijt (appserver.js).

'use strict';

const MAX_SCHRIJVEN = 20; // per lid per minuut
const MINUUT = 60_000;
const MAX_ENDPOINT = 1024;

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function maakPushRoutes({ deps, json, toegang, teVaak }) {
  const schrijven = new Map();
  const { push } = deps;

  const ROUTES = {
    async 'GET /app/api/push/sleutel'(res, s) {
      return json(res, 200, { sleutel: await push.publiekeSleutel(), voorkeuren: push.voorkeuren(s.userId) });
    },
    'POST /app/api/push/abonneer'(res, s, body) {
      if (!push.abonneer(s.userId, body)) return json(res, 400, { fout: 'onjuist verzoek' });
      return json(res, 200, { ok: true, voorkeuren: push.voorkeuren(s.userId) });
    },
    'POST /app/api/push/afmelden'(res, s, body) {
      const endpoint = body?.endpoint;
      if (typeof endpoint !== 'string' || !endpoint || endpoint.length > MAX_ENDPOINT) return json(res, 400, { fout: 'onjuist verzoek' });
      push.afmelden(s.userId, endpoint);
      return json(res, 200, { ok: true });
    },
    'POST /app/api/push/voorkeur'(res, s, body) {
      const voorkeuren = isObject(body) ? push.zetVoorkeur(s.userId, body.soort, body.aan) : null;
      if (!voorkeuren) return json(res, 400, { fout: 'onjuist verzoek' });
      return json(res, 200, { ok: true, voorkeuren });
    },
  };

  // Geeft true als de route van ons is (en het antwoord dan gestuurd).
  async function api(req, res, s, method, pad, body) {
    const route = Object.hasOwn(ROUTES, `${method} ${pad}`) ? ROUTES[`${method} ${pad}`] : null;
    if (!route) return false;
    if (!(await toegang(res, s))) return true;
    if (method === 'POST' && teVaak(schrijven, s.userId, MAX_SCHRIJVEN, MINUUT)) {
      json(res, 429, { fout: 'te_snel' });
      return true;
    }
    await route(res, s, body);
    return true;
  }

  return { api };
}

module.exports = { maakPushRoutes };
