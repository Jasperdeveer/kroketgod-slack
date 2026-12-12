// ── Uitnodigingen voor de app (inloggen zonder Slack, spec §6 en §7) ────────────
// De eigenaar (of een lid voor zijn tweede toestel) maakt een link <basis>/app/welkom#<geheim>. Het geheim staat
// achter het #, zodat het nooit in een serverlog belandt; hier wordt alleen zijn sha256 bewaard. Een uitnodiging is
// 7 dagen geldig, werkt één keer, en een nieuwe voor hetzelfde lid vervangt de oude. Ook hier: de ID's van leden
// zonder Slack (UKG plus 8 tekens).

'use strict';

const crypto = require('node:crypto');

const GELDIG_MS = 7 * 24 * 3600 * 1000;
const GEHEIM_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes in base64url
const LID_ZONDER_SLACK = /^UKG[A-Z0-9]{8}$/;
const TEKENS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// lees(): { [sha256 van het geheim]: { userId, naam?, tot } }; schrijf(alle). nu() in ms.
function maakUitnodigingen({ lees, schrijf, nu = () => Date.now() }) {
  // Alleen de levende: bij elke schrijfbeurt vallen de verlopen weg.
  const levend = () => {
    const t = nu();
    return Object.fromEntries(Object.entries(lees()).filter(([, u]) => u.tot > t));
  };

  function zoek(geheim) {
    if (typeof geheim !== 'string' || !GEHEIM_RE.test(geheim)) return null;
    const alle = levend();
    const hash = sha(geheim);
    return Object.hasOwn(alle, hash) ? { alle, hash, u: alle[hash] } : null;
  }

  return {
    maak(userId, { naam } = {}) {
      const geheim = crypto.randomBytes(32).toString('base64url');
      const alle = Object.fromEntries(Object.entries(levend()).filter(([, u]) => u.userId !== userId));
      alle[sha(geheim)] = { userId, ...(naam && { naam }), tot: nu() + GELDIG_MS };
      schrijf(alle);
      return { geheim };
    },
    lees(geheim) {
      const z = zoek(geheim);
      return z ? { userId: z.u.userId, naam: z.u.naam ?? null } : null;
    },
    // true precies één keer per geldige uitnodiging.
    gebruik(geheim) {
      const z = zoek(geheim);
      if (!z) return false;
      delete z.alle[z.hash];
      schrijf(z.alle);
      return true;
    },
    open() {
      return Object.values(levend()).map((u) => ({ userId: u.userId, tot: new Date(u.tot).toISOString() }));
    },
    // `bestaand`: een Set met alle ID's die al iets betekenen (members.json, leden zonder Slack, sleutels, ...).
    nieuwLidId(bestaand) {
      for (;;) {
        let id = 'UKG';
        for (let i = 0; i < 8; i += 1) id += TEKENS[crypto.randomInt(TEKENS.length)];
        if (!bestaand.has(id)) return id;
      }
    },
  };
}

module.exports = { maakUitnodigingen, LID_ZONDER_SLACK };
