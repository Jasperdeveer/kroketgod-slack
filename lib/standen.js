// ── Standen: met Slack of zonder ──────────────────────────────────────────────
// Bij het opstarten kiest de bot één keer zijn stand (spec §1):
//   - ontbreken alle drie Slack-tokens, dan altijd 'app' (een lege waarde telt als ontbrekend);
//   - anders gaat KROKET_MODUS (voor noodgevallen) voor de instelling kanaalModus;
//   - anders 'slack'.
// Ontbreken er één of twee, dan schakelt dat niet naar 'app': in stand 'slack' stopt REQUIRED_ENV de bot zoals
// vroeger. Een halve config mag de live bot nooit stil naar 'app' zetten.
// De kanaal-ID komt uit SLACK_CHANNEL_ID, anders uit kanaal/meta.json (door de spiegel vastgelegd).

'use strict';

const STANDEN = ['slack', 'app'];
const SLACK_TOKENS = ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_SIGNING_SECRET'];

// Geeft { stand: 'slack'|'app', kanaalId: string|null, reden: string }.
function bepaalStand({ env = {}, kanaalModus, metaKanaalId } = {}) {
  const kanaalId = env.SLACK_CHANNEL_ID || metaKanaalId || null;
  const modus = env.KROKET_MODUS;
  const genegeerd = modus && !STANDEN.includes(modus) ? `KROKET_MODUS=${modus} is onbekend en genegeerd; ` : '';
  const ontbreekt = SLACK_TOKENS.filter((k) => !env[k]);
  const half = ontbreekt.length && ontbreekt.length < SLACK_TOKENS.length
    ? `; ${ontbreekt.join(', ')} ontbreekt, maar dat schakelt niet naar app` : '';
  const uit = (stand, waarom) => ({ stand, kanaalId, reden: genegeerd + waarom + half });
  if (ontbreekt.length === SLACK_TOKENS.length) return uit('app', 'alle drie Slack-tokens ontbreken');
  if (STANDEN.includes(modus)) return uit(modus, `KROKET_MODUS=${modus}`);
  if (STANDEN.includes(kanaalModus)) return uit(kanaalModus, `instelling kanaalModus=${kanaalModus}`);
  return uit('slack', 'standaard');
}

module.exports = { bepaalStand, STANDEN };
