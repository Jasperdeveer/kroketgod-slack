// ── Overstappen: van Slack naar De Tempel en terug (spec §10) ─────────────────
// De kaart Stand in het dashboard en de knop "Overstappen". Hier staan de controles en de volgorde; index.js
// geeft alleen de bedrading mee (Slack, de instelling, de auditlog en de exit), zodat de tests alles met spies doen.
//
// Een overstap, in deze volgorde:
//   1. de bevestiging moet exact OVERSTAPPEN zijn (anders 400);
//   2. naar de stand waar de bot al staat: 409;
//   3. terug naar Slack terwijl er leden zonder Slack (UKG…) zijn: 409 met hun namen;
//   4. dwingt .env een stand af (KROKET_MODUS, of geen Slack-tokens), dan zou de herstart in dezelfde stand
//      landen: 409. Zo ook terug naar Slack met een halve Slack-config (de bot zou bij elke start stoppen), en
//      naar de app zonder APP_BASIS_URL (niemand zou De Tempel vinden);
//   5. naar de app: is Slack binnen 5 seconden bereikbaar (auth.test), dan eerst het afscheid in Slack. Mislukt
//      dat, dan gaat de overstap gewoon door. Naar Slack: wie in de app-periode geweerd is, gaat bij de eerste
//      start in stand 'slack' ook uit het Slack-kanaal (nogUitSlack, zie voerGeweerdUit in lib/spiegeltaken.js);
//   6. de instelling kanaalModus (op schijf vóór de exit), de auditlog, het antwoord 200, en na 1 seconde de exit.
//      Docker start de bot opnieuw, in de nieuwe stand.
// Er loopt hoogstens één overstap tegelijk: een dubbelklik krijgt 409.

'use strict';

const fs = require('fs');
const path = require('path');

const { bepaalStand, STANDEN } = require('./standen.js');
const { LID_ZONDER_SLACK } = require('./uitnodigingen.js');

const BEVESTIGING = 'OVERSTAPPEN';
const SLACK_WACHT_MS = 5000;       // auth.test vóór het afscheid
const AFSCHEID_WACHT_MS = 10_000;  // het afscheid zelf (de rij van de bot kan even vol zitten)
const EXIT_NA_MS = 1000;           // het antwoord moet eerst de deur uit
const GROOTTE_MS = 60_000;         // de opslaggroottes: hoogstens één keer per minuut de mappen langs
const SLACK_TOKENS = ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_SIGNING_SECRET'];
const SLACK_NODIG = [...SLACK_TOKENS, 'SLACK_CHANNEL_ID']; // REQUIRED_ENV in stand 'slack', naast GROQ_API_KEY
const MB = 1024 * 1024;

const zonderSlash = (url) => String(url || '').replace(/\/+$/, '');
const afscheidTekst = (basisUrl) => `⚜️ De Kroket God verhuist naar De Tempel. Wie zijn sleutel heeft, vindt Hem hier: ${zonderSlash(basisUrl)}/app/`;

// Wie geweerd wordt, moet bij de volgende start in stand 'slack' ook uit het Slack-kanaal. Een lid zonder Slack
// bestaat daar niet: een kick zou user_not_found geven.
const moetUitSlack = (userId) => !LID_ZONDER_SLACK.test(String(userId));

// Wat .env bij de start afdwingt, los van de instelling kanaalModus (lib/standen.js): { stand, uitleg, slackMist }.
// `stand` is 'app' of 'slack' als de instelling niets uitmaakt (KROKET_MODUS, of alle drie Slack-tokens weg), en
// anders null. `slackMist`: wat stand 'slack' nodig heeft en ontbreekt. Lees dit vóór index.js SLACK_CHANNEL_ID in
// stand 'app' uit meta.json invult.
function omgevingVan(env = {}) {
  const metSlack = bepaalStand({ env, kanaalModus: 'slack' }).stand;
  const stand = metSlack === bepaalStand({ env, kanaalModus: 'app' }).stand ? metSlack : null;
  const slackMist = SLACK_NODIG.filter((k) => !env[k]);
  let uitleg = null;
  if (stand && SLACK_TOKENS.every((k) => !env[k])) {
    uitleg = `Zonder ${SLACK_TOKENS.join(', ')} in .env start de bot altijd zonder Slack. Zet ze terug en herstart de bot; dan kan de overstap.`;
  } else if (stand) {
    uitleg = `KROKET_MODUS=${env.KROKET_MODUS} in .env gaat voor deze knop: na de herstart zou de bot weer in stand ${stand} starten. Haal KROKET_MODUS uit .env en herstart de bot; dan kan de overstap.`;
  }
  return { stand, uitleg, slackMist };
}

// De geweerden bij de overstap naar Slack: wie nog niet uit Slack gehaald is (nogUitSlack niet false), moet eruit.
// false betekent: al gedaan (voerGeweerdUit zet hem na de kick terug). Wie weer is toegelaten, staat er niet meer in.
function markeerGeweerden(geweerd = {}) {
  const uit = {};
  for (const [id, g] of Object.entries(geweerd)) uit[id] = { ...g, nogUitSlack: moetUitSlack(id) && g?.nogUitSlack !== false };
  return uit;
}

// Bytes en bestanden in een map, met alles eronder.
function mapGrootte(map) {
  const uit = { bytes: 0, aantal: 0 };
  let items;
  try { items = fs.readdirSync(map, { withFileTypes: true }); } catch (_) { return uit; }
  for (const d of items) {
    const p = path.join(map, d.name);
    if (d.isDirectory()) {
      const s = mapGrootte(p);
      uit.bytes += s.bytes;
      uit.aantal += s.aantal;
    } else if (d.isFile()) {
      try { uit.bytes += fs.statSync(p).size; uit.aantal += 1; } catch (_) { /* net weg */ }
    }
  }
  return uit;
}

// De delen van kanaal/: de tekst (dagbestanden en meta.json, direct in de map), en de drie mappen eronder.
function opslagGrootte(kanaalMap) {
  let tekst = 0;
  try {
    for (const d of fs.readdirSync(kanaalMap, { withFileTypes: true })) {
      if (d.isFile()) { try { tekst += fs.statSync(path.join(kanaalMap, d.name)).size; } catch (_) { /* net weg */ } }
    }
  } catch (_) { /* nog geen kanaal */ }
  const [bestanden, emoji, avatars] = ['bestanden', 'emoji', 'avatars'].map((m) => mapGrootte(path.join(kanaalMap, m)));
  return { tekst, bestanden: bestanden.bytes, emoji: emoji.bytes, avatars: avatars.bytes, avatarAantal: avatars.aantal };
}

const inMB = (bytes) => Math.round((bytes / MB) * 100) / 100;
const tsNaarIso = (ts) => (/^\d{10}\.\d{6}$/.test(String(ts)) ? new Date(Number(String(ts).split('.')[0]) * 1000).toISOString() : null);

// fn() binnen `ms`, anders een fout. Een fout van fn (ook een synchrone) komt door.
function binnen(fn, ms) {
  let wekker;
  const teLaat = new Promise((_, nee) => { wekker = setTimeout(() => nee(new Error('time-out')), ms); });
  return Promise.race([Promise.resolve().then(fn), teLaat]).finally(() => clearTimeout(wekker));
}

// stand: de stand waarin de bot nu draait. omgeving: omgevingVan(process.env) bij de start. basisUrl: APP_BASIS_URL.
// kanaalLeden(): de kanaalleden zoals in stand 'app' (lib/applogin.js); passkeyLeden(): wie een passkey heeft.
// naam(id): de naam van een lid. meta()/zetMeta(): kanaal/meta.json. emojiAantal(): de namen in de emojikluis.
// kanaalMap: STATE_DIR/kanaal. slack: { bereikbaar() (auth.test), afscheid(tekst) }. zet(naar): kanaalModus naar
// schijf. audit(tekst), exit(), later(fn, ms) (setTimeout), nu() (ms).
function maakOverstap({
  stand, omgeving = { stand: null, uitleg: null, slackMist: [] }, basisUrl,
  kanaalLeden = () => [], passkeyLeden = () => [], naam = (id) => id,
  meta = () => ({}), zetMeta = () => {}, emojiAantal = () => 0, kanaalMap,
  slack = {}, zet, audit = () => {}, exit, nu = Date.now, later = (fn, ms) => setTimeout(fn, ms),
  slackWachtMs = SLACK_WACHT_MS, afscheidWachtMs = AFSCHEID_WACHT_MS,
}) {
  const basis = zonderSlash(basisUrl);
  const ander = stand === 'slack' ? 'app' : 'slack';
  let bezig = false;
  let grootte = null; // { op, data }

  const weiger = (status, error, extra = {}) => ({ status, error, ...extra });

  function ukgLeden() {
    return [...new Set(kanaalLeden())].filter((id) => LID_ZONDER_SLACK.test(id))
      .map((id) => ({ id, naam: String(naam(id) ?? id) }))
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }

  // Waarom de overstap naar `naar` nu niet kan, of null. De bevestiging staat hier los van.
  function blokkade(naar) {
    if (naar === stand) return weiger(409, `De Kroket God staat al in stand ${naar}.`);
    if (naar === 'slack') {
      const ukg = ukgLeden();
      if (ukg.length) {
        const namen = ukg.map((l) => l.naam);
        return weiger(409, `Terug naar Slack kan niet zolang er leden zonder Slack zijn: ${namen.join(', ')}. Slack kent hen niet; ze zouden buitenstaander worden en hun vermeldingen onbekende gebruikers.`, { namen });
      }
    }
    if (omgeving.stand) return weiger(409, omgeving.uitleg);
    if (naar === 'slack' && omgeving.slackMist?.length) {
      return weiger(409, `Terug naar Slack kan pas als ${omgeving.slackMist.join(', ')} in .env staan: anders stopt de bot bij elke start.`);
    }
    if (naar === 'app' && !basis) return weiger(409, 'APP_BASIS_URL ontbreekt in .env: zonder dat adres vindt niemand De Tempel. Zet het eerst en herstart de bot.');
    return null;
  }

  // 'geplaatst', 'mislukt' (Slack antwoordde wel, het afscheid niet) of 'onbereikbaar'.
  async function zegAfscheid() {
    try { await binnen(() => slack.bereikbaar(), slackWachtMs); } catch (_) { return 'onbereikbaar'; }
    try { await binnen(() => slack.afscheid(afscheidTekst(basis)), afscheidWachtMs); return 'geplaatst'; } catch (_) { return 'mislukt'; }
  }

  // body: { naar, bevestiging }. Geeft [status, data].
  async function stapOver(body) {
    const { naar, bevestiging } = body && typeof body === 'object' ? body : {};
    if (bevestiging !== BEVESTIGING) return [400, { ok: false, error: `Typ ${BEVESTIGING} om de overstap te bevestigen.` }];
    if (!STANDEN.includes(naar)) return [400, { ok: false, error: "Kies naar 'app' of naar 'slack'." }];
    const b = blokkade(naar);
    if (b) {
      audit(`overstap naar ${naar} geweigerd: ${b.error}`);
      return [b.status, { ok: false, error: b.error, ...(b.namen && { namen: b.namen }) }];
    }
    if (bezig) return [409, { ok: false, error: 'Er loopt al een overstap.' }];
    bezig = true;
    try {
      let afscheid = null;
      let geweerden = 0;
      if (naar === 'app') afscheid = await zegAfscheid();
      if (naar === 'slack') {
        const oud = meta().geweerd || {};
        const nieuw = markeerGeweerden(oud);
        geweerden = Object.values(nieuw).filter((g) => g.nogUitSlack).length;
        if (JSON.stringify(nieuw) !== JSON.stringify(oud)) zetMeta({ geweerd: nieuw });
      }
      zet(naar);
      audit(naar === 'app'
        ? `overstap naar app: afscheid ${afscheid === 'geplaatst' ? 'geplaatst in Slack' : afscheid === 'mislukt' ? 'mislukt' : 'overgeslagen (Slack onbereikbaar)'}; de bot start opnieuw`
        : `overstap naar slack: ${geweerden} geweerde(n) gaan bij de start uit het Slack-kanaal; de bot start opnieuw`);
      later(() => exit(), EXIT_NA_MS);
      return [200, { ok: true, naar, afscheid, geweerden, bericht: 'De Kroket God verhuist… de server start opnieuw.' }];
    } catch (err) {
      bezig = false;
      return [500, { ok: false, error: err.message }];
    }
  }

  function groottes() {
    if (!grootte || nu() - grootte.op >= GROOTTE_MS) grootte = { op: nu(), data: opslagGrootte(kanaalMap) };
    return grootte.data;
  }

  // Wat de kaart Stand toont (GET /api/stand). Alleen getallen en tekst, geen HTML.
  function overzicht() {
    const m = meta() || {};
    const leden = [...new Set(kanaalLeden())];
    const metSleutel = new Set(passkeyLeden());
    const g = groottes();
    const b = blokkade(ander);
    return {
      stand,
      naar: ander,
      omgeving: omgeving.stand,
      omgevingUitleg: omgeving.uitleg,
      appUrl: basis ? `${basis}/app/` : null,
      import: { berichten: Number(m.import?.berichten) || 0, klaar: m.import?.klaar === true },
      emoji: emojiAantal(),
      avatars: g.avatarAantal,
      passkeys: { met: leden.filter((id) => metSleutel.has(id)).length, totaal: leden.length },
      laatsteSpiegel: tsNaarIso(m.hoogsteSlackTs),
      opslag: { tekstMB: inMB(g.tekst), bestandenMB: inMB(g.bestanden), emojiMB: inMB(g.emoji), avatarsMB: inMB(g.avatars) },
      ukgLeden: ukgLeden(),
      geweerdNogUitSlack: Object.values(m.geweerd || {}).filter((x) => x?.nogUitSlack === true).length,
      blokkade: b ? b.error : null,
    };
  }

  return { stapOver, overzicht, blokkade };
}

module.exports = { maakOverstap, omgevingVan, moetUitSlack, markeerGeweerden, afscheidTekst, BEVESTIGING };
