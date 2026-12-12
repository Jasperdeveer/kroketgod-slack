// ── Standen: met Slack of zonder ──────────────────────────────────────────────
// Bij het opstarten kiest de bot één keer zijn stand (spec §1):
//   - ontbreekt een Slack-token, dan altijd 'app' (een lege waarde telt als ontbrekend);
//   - anders gaat KROKET_MODUS (voor noodgevallen) voor de instelling kanaalModus;
//   - anders 'slack'.
// De kanaal-ID komt uit SLACK_CHANNEL_ID, anders uit kanaal/meta.json (door de spiegel vastgelegd).

'use strict';

const STANDEN = ['slack', 'app'];
const SLACK_TOKENS = ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_SIGNING_SECRET'];

// Geeft { stand: 'slack'|'app', kanaalId: string|null, reden: string }.
function bepaalStand({ env = {}, kanaalModus, metaKanaalId } = {}) {
  const kanaalId = env.SLACK_CHANNEL_ID || metaKanaalId || null;
  const modus = env.KROKET_MODUS;
  const genegeerd = modus && !STANDEN.includes(modus) ? `KROKET_MODUS=${modus} is onbekend en genegeerd; ` : '';
  const uit = (stand, waarom) => ({ stand, kanaalId, reden: genegeerd + waarom });

  const ontbreekt = SLACK_TOKENS.filter((k) => !env[k]);
  if (ontbreekt.length) return uit('app', `Slack-tokens ontbreken (${ontbreekt.join(', ')})`);
  if (STANDEN.includes(modus)) return uit(modus, `KROKET_MODUS=${modus}`);
  if (STANDEN.includes(kanaalModus)) return uit(kanaalModus, `instelling kanaalModus=${kanaalModus}`);
  return uit('slack', 'standaard');
}

module.exports = { bepaalStand, STANDEN };
