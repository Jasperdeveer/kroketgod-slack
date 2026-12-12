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
//
// Dwingt .env een stand af terwijl de instelling kanaalModus op de andere staat (bv. KROKET_MODUS=app in nood, met de
// instelling nog op 'slack'), dan zou het weghalen van die override de bot zonder deze controles laten overstappen.
// De kaart zegt dat, en "Vastleggen" (legVast) zet de instelling op de afgedwongen stand, zonder herstart.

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

const zonderSlash = (url) => String(url || '').trim().replace(/\/+$/, '');
const afscheidTekst = (basisUrl) => `⚜️ De Kroket God verhuist naar De Tempel. Wie zijn sleutel heeft, vindt Hem hier: ${zonderSlash(basisUrl)}/app/`;

// Wie geweerd wordt, moet bij de volgende start in stand 'slack' ook uit het Slack-kanaal. Een lid zonder Slack
// bestaat daar niet: een kick zou user_not_found geven.
const moetUitSlack = (userId) => !LID_ZONDER_SLACK.test(String(userId));

// Wat .env bij de start afdwingt, los van de instelling kanaalModus (lib/standen.js): { stand, uitleg, opheffen,
// slackMist }. `stand` is 'app' of 'slack' als de instelling niets uitmaakt (KROKET_MODUS, of alle drie Slack-tokens
// weg), en anders null. `uitleg`: waarom; `opheffen`: hoe die override weg gaat (het vervolg hangt af van de
// instelling, zie envUitleg in maakOverstap). `slackMist`: wat stand 'slack' nodig heeft en ontbreekt. Lees dit vóór
// index.js SLACK_CHANNEL_ID in stand 'app' uit meta.json invult.
function omgevingVan(env = {}) {
  const metSlack = bepaalStand({ env, kanaalModus: 'slack' }).stand;
  const stand = metSlack === bepaalStand({ env, kanaalModus: 'app' }).stand ? metSlack : null;
  const slackMist = SLACK_NODIG.filter((k) => !env[k]);
  let uitleg = null;
  let opheffen = null;
  if (stand && SLACK_TOKENS.every((k) => !env[k])) {
    uitleg = `Zonder ${SLACK_TOKENS.join(', ')} in .env start de bot altijd zonder Slack.`;
    opheffen = STANDEN.includes(env.KROKET_MODUS) ? 'Zet je de Slack-tokens terug en haal je KROKET_MODUS weg' : 'Zet je de Slack-tokens terug';
  } else if (stand) {
    uitleg = `KROKET_MODUS=${env.KROKET_MODUS} in .env gaat voor de instelling kanaalModus en voor deze knop.`;
    opheffen = 'Haal je KROKET_MODUS weg';
  }
  return { stand, uitleg, opheffen, slackMist };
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
// schijf; instelling(): de instelling kanaalModus nu. audit(tekst), exit(), later(fn, ms) (setTimeout), nu() (ms).
function maakOverstap({
  stand, omgeving = { stand: null, uitleg: null, opheffen: null, slackMist: [] }, basisUrl, instelling = () => stand,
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
  // Zoals lib/standen.js: een onbekende waarde telt als 'slack'.
  const kanaalModus = () => (STANDEN.includes(instelling()) ? instelling() : 'slack');

  // Wat .env afdwingt, en wat het weghalen van die override zou doen. Wijkt de instelling af, dan start de bot na het
  // weghalen meteen in de andere stand, zonder de controles van de overstap: daarom eerst vastleggen (legVast).
  function envUitleg() {
    if (!omgeving.stand) return null;
    const ins = kanaalModus();
    if (ins === omgeving.stand) {
      return `${omgeving.uitleg} De instelling kanaalModus staat ook op ${ins}. ${omgeving.opheffen} en herstart je de bot, dan blijft hij in stand ${ins}; daarna kan de overstap met deze knop.`;
    }
    return `${omgeving.uitleg} De instelling kanaalModus staat nog op ${ins}. ${omgeving.opheffen}, dan start de bot na de herstart in stand ${ins}: zonder de controles van de overstap (leden zonder Slack, het afscheid in Slack, de geweerden). Leg daarom eerst stand ${omgeving.stand} vast; daarna verandert het weghalen niets.`;
  }

  function ukgLeden() {
    return [...new Set(kanaalLeden())].filter((id) => LID_ZONDER_SLACK.test(id))
      .map((id) => ({ id, naam: String(naam(id) ?? id) }))
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }

  // Naar Slack kan niet zolang er leden zonder Slack zijn (spec §10). `wat`: de handeling, voor de melding.
  function ukgBlokkade(wat) {
    const ukg = ukgLeden();
    if (!ukg.length) return null;
    const namen = ukg.map((l) => l.naam);
    return weiger(409, `${wat} kan niet zolang er leden zonder Slack zijn: ${namen.join(', ')}. Slack kent hen niet; ze zouden buitenstaander worden en hun vermeldingen onbekende gebruikers.`, { namen });
  }

  // Waarom de overstap naar `naar` nu niet kan, of null. De bevestiging staat hier los van.
  function blokkade(naar) {
    if (naar === stand) return weiger(409, `De Kroket God staat al in stand ${naar}.`);
    if (naar === 'slack') {
      const ukg = ukgBlokkade('Terug naar Slack');
      if (ukg) return ukg;
    }
    if (omgeving.stand) return weiger(409, envUitleg());
    if (naar === 'slack' && omgeving.slackMist?.length) {
      return weiger(409, `Terug naar Slack kan pas als ${omgeving.slackMist.join(', ')} in .env staan: anders stopt de bot bij elke start.`);
    }
    if (naar === 'app' && !basis) return weiger(409, 'APP_BASIS_URL ontbreekt in .env: zonder dat adres vindt niemand De Tempel. Zet het eerst en herstart de bot.');
    return null;
  }

  const slackBereikbaar = () => binnen(() => slack.bereikbaar(), slackWachtMs).then(() => true, () => false);

  // 'geplaatst', 'mislukt' (Slack antwoordde wel, het afscheid niet) of 'onbereikbaar'.
  async function zegAfscheid() {
    if (!(await slackBereikbaar())) return 'onbereikbaar';
    try { await binnen(() => slack.afscheid(afscheidTekst(basis)), afscheidWachtMs); return 'geplaatst'; } catch (_) { return 'mislukt'; }
  }

  // De geweerden die nog uit het Slack-kanaal moeten, gemarkeerd voor voerGeweerdUit bij de start in stand 'slack'.
  // Geeft hun aantal.
  function markeerVoorSlack() {
    const oud = meta().geweerd || {};
    const nieuw = markeerGeweerden(oud);
    if (JSON.stringify(nieuw) !== JSON.stringify(oud)) zetMeta({ geweerd: nieuw });
    return Object.values(nieuw).filter((g) => g.nogUitSlack).length;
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
      if (naar === 'slack') geweerden = markeerVoorSlack();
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

  // Bij een override in .env: de instelling kanaalModus op de stand die .env nu afdwingt, zonder exit (de bot draait
  // al in die stand). Daarna verandert het weghalen van de override niets. Dezelfde bevestiging als de overstap, en
  // naar 'slack' dezelfde blokkade voor leden zonder Slack (§10). Naar 'slack' ook dezelfde markering van de
  // geweerden; wie nog uit het Slack-kanaal moet, gaat eruit bij de volgende start (voerGeweerdUit draait alleen bij
  // de start). Naar 'app' draait de bot al zonder Slack, en stand 'app' maakt geen enkele verbinding met Slack (spec
  // §1, §6): geen afscheid en ook geen auth.test. De tekst zegt dat er geen afscheid is geplaatst en geeft het om zelf
  // te plaatsen, als Slack nog bestaat. Zonder APP_BASIS_URL is er geen link: dan zegt de tekst dat het adres
  // ontbreekt, in plaats van een afscheid met een kale /app/. body: { bevestiging }.
  async function legVast(body) {
    const { bevestiging } = body && typeof body === 'object' ? body : {};
    if (bevestiging !== BEVESTIGING) return [400, { ok: false, error: `Typ ${BEVESTIGING} om het vastleggen te bevestigen.` }];
    const naar = omgeving.stand;
    if (!naar) return [409, { ok: false, error: '.env dwingt geen stand af: de instelling volgt de stand al. Gebruik de overstapknop.' }];
    if (kanaalModus() === naar) return [409, { ok: false, error: `De instelling kanaalModus staat al op ${naar}.` }];
    if (naar === 'slack') {
      const b = ukgBlokkade('Stand slack vastleggen');
      if (b) {
        audit(`stand ${naar} vastleggen geweigerd: ${b.error}`);
        return [b.status, { ok: false, error: b.error, namen: b.namen }];
      }
    }
    let geweerden = 0;
    try {
      if (naar === 'slack') geweerden = markeerVoorSlack();
      zet(naar);
    } catch (err) { return [500, { ok: false, error: err.message }]; }
    let bericht = `Stand ${naar} staat nu ook in de instellingen. ${omgeving.opheffen} en herstart je de bot, dan blijft hij in stand ${naar}.`;
    let extra = '';
    if (geweerden) {
      bericht += ` ${geweerden} geweerde(n) gaan bij de volgende start uit het Slack-kanaal.`;
      extra = `; ${geweerden} geweerde(n) gaan bij de volgende start uit het Slack-kanaal`;
    }
    if (naar === 'app') {
      // De verkondiging van het dashboard gaat in stand 'app' naar De Tempel, niet naar Slack: daarom zelf plaatsen.
      bericht += basis
        ? ` Er is geen afscheid in Slack geplaatst. Bestaat Slack nog, plaats daar dan zelf: ${afscheidTekst(basis)}`
        : ' Er is geen afscheid in Slack geplaatst. APP_BASIS_URL ontbreekt in .env, dus er is nog geen link naar De Tempel om te geven: zet het adres en herstart de bot.';
      extra = '; geen afscheid in Slack geplaatst';
    }
    audit(`stand ${naar} vastgelegd in de instellingen (afgedwongen door .env); geen herstart${extra}`);
    return [200, { ok: true, instelling: naar, geweerden, bericht }];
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
      omgevingUitleg: envUitleg(),
      instelling: kanaalModus(),
      // De stand na het weghalen van de override, als die anders is dan nu: dan eerst vastleggen.
      naWeghalen: omgeving.stand && kanaalModus() !== omgeving.stand ? kanaalModus() : null,
      appUrl: basis ? `${basis}/app/` : null,
      // begonnen: meta.import bestaat pas na de eerste bladzijde van de import (lib/spiegeltaken.js), dus nooit als de
      // bot nooit in stand slack draaide. De kaart zegt dan "nog niet gestart" in plaats van "bezig".
      import: { berichten: Number(m.import?.berichten) || 0, klaar: m.import?.klaar === true, begonnen: m.import != null },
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

  return { stapOver, legVast, overzicht, blokkade };
}

module.exports = { maakOverstap, omgevingVan, moetUitSlack, markeerGeweerden, afscheidTekst, BEVESTIGING };
