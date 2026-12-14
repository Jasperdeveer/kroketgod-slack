// "Ingehaald op de ranglijst" (De Tempel 3, F3): wie werd er sinds de vorige ronde voorbijgegaan, en door wie? Puur.
// index.js vergelijkt elke 5 minuten de stand (scores.json) met de vorige ronde (ingehaald.json) en stuurt de
// ingehaalde leden een push van de soort `ingehaald` (standaard uit).
//
// X is U voorbij als X eerst ONDER U stond (strikt), nu BOVEN U staat (strikt) én boven de oude stand van U uitkomt.
// Die laatste voorwaarde maakt het verschil tussen ingehaald worden en zelf zakken: wie punten uitgeeft en zo onder een
// ander belandt die niets deed (of te weinig om uw oude stand te halen), krijgt niets. Gelijk staan telt niet als
// voorbij, dus de weekreset (iedereen op nul) en het zakgeld (iedereen +5) geven ook niets.
// De plaats is die van de ranglijst: punten aflopend, bij gelijke stand in de volgorde van de leden (lib/appstand.js).

'use strict';

const getal = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function plaatsVan(ids, punten, userId) {
  const p = isObject(punten) ? punten : {};
  const i = [...ids].sort((a, b) => getal(p[b]) - getal(p[a])).indexOf(userId);
  return i < 0 ? null : i + 1;
}

// ids: de leden in hun vaste volgorde. Geeft [{ userId, door: [X, ...] (hoogste stand eerst), plaats }].
function ingehaald({ ids, vorig, nu }) {
  const v = isObject(vorig) ? vorig : {};
  const n = isObject(nu) ? nu : {};
  const uit = [];
  for (const u of ids) {
    const door = ids.filter((x) => x !== u
      && getal(v[x]) < getal(v[u]) && getal(n[x]) > getal(n[u]) && getal(n[x]) > getal(v[u]));
    if (!door.length) continue;
    door.sort((a, b) => getal(n[b]) - getal(n[a]) || ids.indexOf(a) - ids.indexOf(b));
    uit.push({ userId: u, door, plaats: plaatsVan(ids, n, u) });
  }
  return uit;
}

module.exports = { ingehaald, plaatsVan };
