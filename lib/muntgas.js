// Wie krijgt wanneer test-ETH van de kraan (Kroketpunt). Puur: de motor geeft saldi en het log, dit geeft terug wie
// nu een aanvraag mag doen. Vensters rollen: "per dag" is de laatste 24 uur, "30 dagen" de laatste 30 x 24 uur.
'use strict';

const DAG_MS = 24 * 3_600_000;

const GRENZEN = Object.freeze({
  botMinEth: 0.0002,
  botWachtMs: 10 * 60 * 1000,
  botPerDag: 60,
  lidNieuwMinEth: 0.00005,
  lidMinEth: 0.00002,
  lidAdressenPer30Dagen: 3,
  ledenPerDag: 50,
});

const bekend = (eth) => eth != null && Number.isFinite(Number(eth));

// Het log zonder regels ouder dan 30 dagen.
function ruimLog(log, nu) {
  return (log || []).filter((r) => r.ts > nu - 30 * DAG_MS);
}

function wieKrijgt({ bot, leden = [], log = [], nu }) {
  const uit = [];
  const dertig = ruimLog(log, nu);
  const dag = dertig.filter((r) => r.ts > nu - DAG_MS);

  if (bot && bekend(bot.eth) && Number(bot.eth) < GRENZEN.botMinEth) {
    const botDag = dag.filter((r) => r.wie === 'bot');
    const recent = botDag.some((r) => r.ts > nu - GRENZEN.botWachtMs);
    if (!recent && botDag.length < GRENZEN.botPerDag) uit.push({ wie: 'bot', adres: bot.adres });
  }

  let ledenDag = dag.filter((r) => r.wie !== 'bot').length;
  for (const lid of leden) {
    if (ledenDag >= GRENZEN.ledenPerDag) break;
    if (!bekend(lid.eth)) continue;
    const eth = Number(lid.eth);
    const laag = (lid.nieuwGekoppeld && eth < GRENZEN.lidNieuwMinEth) || eth < GRENZEN.lidMinEth;
    if (!laag) continue;
    // Per wallet, niet per lid: wie van wallet wisselt, kan anders een dag lang niet overboeken.
    if (dag.some((r) => r.wie === lid.id && r.adres === lid.adres)) continue;
    const adressen = new Set(dertig.filter((r) => r.wie === lid.id).map((r) => r.adres));
    if (!adressen.has(lid.adres) && adressen.size >= GRENZEN.lidAdressenPer30Dagen) continue;
    uit.push({ wie: lid.id, adres: lid.adres });
    ledenDag++;
  }
  return uit;
}

module.exports = { GRENZEN, wieKrijgt, ruimLog };
