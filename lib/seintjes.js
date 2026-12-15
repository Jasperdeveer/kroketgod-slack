// Seintjes (De Tempel 3, F3): een push als iets binnen het uur afloopt en het lid er nog iets aan kan doen. De bron is
// "Wat openstaat" van F4 (lib/appopenstaand.js): items { sleutel, titel, wanneer (ISO), tekst, actie?, dringend }. Die
// bevatten per ontwerp geen geheimen, dus de tekst van het item mag op het vergrendelscherm.
//
// index.js draait seintjesRonde elke 5 minuten (planCron) voor de leden met een pushabonnement en bewaart `staat` in
// seintjes.json: { userId: { sleutel: wanneer (ms) } }, de sleutels die al gemeld zijn. Regels:
//   - een kandidaat: `wanneer` binnen VENSTER_MS en nog niet voorbij, `dringend`, en iets wat het lid kan doen: een
//     `actie`, of `kanHandelen` (index.js zet dat bij een deadline met meer knoppen, zoals de veiling)
//   - per lid per sleutel hoogstens één seintje; per lid per ronde hoogstens één (het vroegste), de rest een ronde later
//   - gemeld (dus nooit meer) bij 'verstuurd', 'uit' of 'geen-abonnement'; bij 'nacht', 'dagmax', 'mislukt' of een fout
//     de volgende ronde opnieuw, zolang `wanneer` niet voorbij is (een seintje dat om 07:30 niet mocht, komt om 08:00)
//   - een sleutel waarvan `wanneer` voorbij is, verdwijnt uit de administratie (ruimOp)
// Puur op de stuur- en openstaand-functies na: `nu` komt van de aanroeper.

'use strict';

const { pushTekst } = require('./pushteksten.js');

const VENSTER_MS = 60 * 60_000;
const GEMELD = new Set(['verstuurd', 'uit', 'geen-abonnement']);
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const msVan = (w) => (typeof w === 'string' ? Date.parse(w) : Number.NaN);

// De items die nu een seintje waard zijn, het vroegste eerst.
function kandidaten(openstaand, nu) {
  return (Array.isArray(openstaand) ? openstaand : [])
    .filter((x) => isObject(x) && typeof x.sleutel === 'string' && x.sleutel && x.dringend === true
      && ((typeof x.actie === 'string' && x.actie) || x.kanHandelen === true))
    .map((x) => [x, msVan(x.wanneer)])
    .filter(([, t]) => Number.isFinite(t) && t > nu && t - nu <= VENSTER_MS)
    .sort(([, a], [, b]) => a - b)
    .map(([x]) => x);
}

// De administratie zonder wat voorbij is (en zonder kapotte of lege regels).
function ruimOp(staat, nu) {
  const uit = {};
  for (const [id, sleutels] of Object.entries(isObject(staat) ? staat : {})) {
    if (!isObject(sleutels)) continue;
    const over = Object.fromEntries(Object.entries(sleutels).filter(([, t]) => Number.isFinite(t) && t > nu));
    if (Object.keys(over).length) uit[id] = over;
  }
  return uit;
}

// De tekst van een seintje: titel en tekst van het item, en de minuten tot het moment (naar boven afgerond). Bij een
// stemming nooit de tekst van het item (die kan de eigen, geheime stem noemen) maar een vaste zin: STEMMING_TEKST.
const STEMMING_TEKST = 'Uw stem telt nog.';
function seintjeTekst(it, nu, kies = Math.random) {
  const minuten = Math.max(1, Math.ceil((msVan(it.wanneer) - nu) / 60_000));
  const tekst = it.soort === 'stemming' ? STEMMING_TEKST : it.tekst;
  return pushTekst('seintje', 'gewoon', { titel: it.titel, tekst, minuten }, kies);
}

// leden: wie een abonnement heeft. openstaandVan(userId): de lijst van F4 (mag gooien: dan slaat dat lid deze ronde
// over). stuur(userId, tekst, item) → de status van lib/apppush.js. Geeft { staat, verstuurd: [{ userId, sleutel, status }] }.
async function seintjesRonde({ leden, openstaandVan, stuur, staat, nu, tekst = seintjeTekst }) {
  const nieuw = ruimOp(staat, nu);
  const verstuurd = [];
  for (const userId of Array.isArray(leden) ? leden : []) {
    let lijst;
    try { lijst = openstaandVan(userId); } catch { continue; }
    const al = nieuw[userId] || {};
    const it = kandidaten(lijst, nu).find((x) => !Object.hasOwn(al, x.sleutel));
    if (!it) continue;
    let status;
    try { status = await stuur(userId, tekst(it, nu), it); } catch { status = 'fout'; }
    if (!GEMELD.has(status)) continue;
    nieuw[userId] = { ...al, [it.sleutel]: msVan(it.wanneer) };
    verstuurd.push({ userId, sleutel: it.sleutel, status });
  }
  return { staat: nieuw, verstuurd };
}

module.exports = { seintjesRonde, kandidaten, ruimOp, seintjeTekst, VENSTER_MS };
