// ── Runtime-instellingen ───────────────────────────────────────────────────────
// Aanpasbaar via het dashboard en direct werkzaam: er is geen herstart nodig omdat elke
// aanroep opnieuw leest (de mtime-cache in lib/state.js houdt dat goedkoop).
// De whitelist in saveInstellingen is de enige plek waar een nieuwe instelling moet worden
// aangemeld — onbekende sleutels worden genegeerd i.p.v. blind overgenomen.

const { readJSON, writeJSON } = require('./state.js');
const { MAX_INZET: CASINO_MAX_INZET } = require('./casino.js');
const { DAGLIMIETEN } = require('./limieten.js');
const { DREMPELS: MEME_DREMPELS, PER_WEEK: MEME_PER_WEEK } = require('./meme.js');
const { NIVEAUS: REGIE_NIVEAUS } = require('./regie.js');
const { STANDEN } = require('./standen.js');

// ── Instellingen (runtime, aanpasbaar via dashboard) ──────────────────────────
// Worden uit instellingen.json gelezen (met fallback op deze defaults) en door de relevante
// code-paden uitgelezen. NB: NIET op module-load aanroepen (readJSON heeft fileCache nodig).
const STANDAARD_INSTELLINGEN = {
  stemmingOverride: '',        // '' = automatisch (datum-seed); anders een mood-naam
  stilModus: false,            // bot reageert nergens op (behalve testkanaal)
  weekendRust: true,           // niet reageren in het weekend
  alleenTestkanaal: false,     // alleen in bruin-schaap reageren
  spaarstand: false,           // forceer lichte modellen (spaar Gemini/Cerebras)
  providerUit: [],             // model-namen die tijdelijk uit de keten zijn
  kortafKans: 0.35,            // kans op kortaf antwoord bij 1-woord-mention
  warrigKans: 0.10,            // kans op warrig formaat
  vrijdagAppendKans: 0.02,     // kans op vrijdag-countdown-append
  decreetVanDeDag: '',         // vrije tekst die in de system prompt wordt geïnjecteerd
  decreetIntensiteit: 0.5,     // hoe sterk het decreet doorgevoerd wordt (0 = vleugje, 1 = obsessie)
  statusMeldingen: true,       // verborgen melding ("only visible to you") bij een statuswijziging
  menties: false,              // @-vermelding onder een spelbericht (nooit voor wie de actie zelf deed)
  // Allianties als geheel aan/uit. UIT betekent PAUZE, niet opheffen: allianties.json blijft
  // ongemoeid, dus wie een verbond had, heeft het straks weer. Zolang de pauze duurt geeft een
  // verbond niets en kost het niets (zie getAlliantiePartner), en er kunnen geen verbonden
  // gesloten of verbroken worden — het register ligt stil.
  alliantiesActief: true,
  // Straattaalmodus: verandert het REGISTER van de Kroket God, niet zijn karakter. Hij blijft
  // oordelen en decreteren, maar dan in straattaal. De woordenschat staat in
  // tone_of_voice_straattaal.txt; deze vlag bepaalt alleen of dat blad wordt ingevoegd.
  straattaal: false,
  // Groepseigen onderwerpen die bij een eerbewijs ALTIJD een klasse hoger wegen. Komma-gescheiden.
  // Een LLM-jury kan niet weten wat binnen déze groep gewicht heeft: "een wekenlange oefening op
  // de tavernehoek zonder vorderingen" leest voor een buitenstaander als toewijding zonder
  // resultaat, en dus als schrale reden — terwijl het in het genootschap juist erkenning verdient.
  eerHuisonderwerpen: 'tavernehoek',
  // Emoji-reacties van de Kroket God (lib/emojireacties.js): de vaste regels, de slimme laag
  // (een klein model kiest uit een vast palet) en hoe vaak: 'laag', 'normaal' of 'hoog'. Laag is
  // de keuze van de eigenaar — een emoji die zelden komt, betekent iets. De Duitse vlag voor wie
  // een ander erbij lapt, hangt hier niet van af.
  emojiRegels: true,
  emojiSlim: true,
  emojiFrequentie: 'laag',
  // Het Casino (lib/casino.js): open of dicht, de hoogste inzet per spel (daarnaast nooit meer dan
  // de helft van het bezit) en het aantal spellen per lid per dag.
  casinoAan: true,
  casinoMaxInzet: CASINO_MAX_INZET,
  casinoPerDag: DAGLIMIETEN.casino,
  // De regisseur (lib/regie.js): hoe vaak de Kroket God zelf ingrijpt: uit, laag, normaal of wild.
  regieNiveau: 'normaal',
  // App Home 2.0 (kaarten, carrousel, grafiek): 'klassiek' voor niemand, 'beta' alleen voor de eigenaar, 'iedereen'.
  homeVersie: 'beta',
  // Wie de iPhone-app mag gebruiken: alleen de eigenaar of ieder lid.
  appToegang: 'eigenaar',
  // Bovenaan de Slack-Home: een uitnodiging met de installatiestappen voor leden die De Tempel nog niet gebruiken
  // (lib/tempeluitnodiging.js). De eigenaar ziet hem als voorbeeld zolang hij aan staat.
  tempelUitnodiging: true,
  // Met of zonder Slack (lib/standen.js): 'slack' of 'app'. Wordt alleen bij het opstarten gelezen;
  // KROKET_MODUS gaat ervoor, en zonder Slack-tokens is het altijd 'app'.
  kanaalModus: 'slack',
  // De Rotte Kroket (lib/rottekroket.js): aan/uit, en de maandag waarvandaan om de week een ronde loopt.
  rotteKroket: true,
  rotteKroketAnker: '',
  memeVanDeDag: true, // werkdagen 15:30: een meme uit het gesprek van vandaag (zie lib/meme.js)
  muntAan: false, // Kroketpunt (KROK): elke nacht 05:10 de kroketpunten op de blockchain (lib/munt.js); aan na de eigenaarsstappen
  muntOverboeken: false, // Kroketpunt 2: een overboeking uit MetaMask naar een bondgenoot of de verbondskas telt in het spel (lib/muntoverboeking.js)
  muntFaucet: false, // Kroketpunt 2: de bot vraagt test-ETH aan bij de kraan, voor zichzelf en gekoppelde wallets (lib/cdpfaucet.js)
  emojiGieterij: true, // /kroketgod paneer (zie lib/emojigieterij.js)
  emojiVoorIedereen: false, // uit = proef: /kroketgod paneer werkt alleen in het testkanaal
  emojiTekening: true, // de AI tekent bij elke emoji zelf een plaatje (lib/emojimaker.js); uit = alleen de regie, één modelaanroep minder
  emojiSpot: true, // de Kroket God giet soms zelf een emoji over wie gestraft wordt of verliest (lib/spotemoji.js)
  emojiZelfkritiek: true, // Gemini kijkt naar zijn eigen concept-tekening en verbetert hem (lib/emojimaker.js); uit = één Gemini-aanroep minder
  // Het Gemini-model dat bij /kroketgod paneer het concept en de zelfkritiek tekent (Herziening 7): 3.8 Flash
  // tekent beter maar doet er minuten over, 2.5 Flash (het model van de keten) is snel. Alleen EMOJI_TEKENMODELLEN.
  emojiTekenModel: 'gemini-3.8-flash',
  memeDrempel: 'normaal', // soepel (6+), normaal (7+) of streng (8+): het cijfer van de keurmeester
  memePerWeek: 3,          // hooguit zoveel memes per week: 1, 2, 3 of 5 (elke werkdag)
};
const HOME_VERSIES = ['klassiek', 'beta', 'iedereen'];
const APP_TOEGANG = ['eigenaar', 'iedereen'];
// De tekenmodellen van de Emojigieterij die het dashboard mag kiezen; de eerste is de standaard.
const EMOJI_TEKENMODELLEN = Object.freeze(['gemini-3.8-flash', 'gemini-2.5-flash']);

// 'YYYY-MM-DD' dat echt bestaat (geen 2026-02-30) en op een maandag valt.
function isMaandag(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return d.getUTCDay() === 1 && d.toISOString().startsWith(v);
}

// Getallen zijn kansen (0–1), behalve deze: hele getallen binnen een eigen bereik.
const BEREIK = { casinoMaxInzet: [1, 10], casinoPerDag: [1, 50] };

const loadInstellingen = () => ({ ...STANDAARD_INSTELLINGEN, ...readJSON('instellingen.json', {}) });

function instelling(key) { return loadInstellingen()[key]; }

// Slaat een (deel-)update van instellingen op, met validatie/typecoercie per sleutel.
function saveInstellingen(patch) {
  const nieuw = { ...loadInstellingen() };
  for (const [k, v] of Object.entries(patch || {})) {
    if (!(k in STANDAARD_INSTELLINGEN)) continue; // onbekende sleutel negeren
    const def = STANDAARD_INSTELLINGEN[k];
    if (k === 'regieNiveau') { if (typeof v === 'string' && Object.hasOwn(REGIE_NIVEAUS, v)) nieuw[k] = v; continue; } // een ongeldig niveau blijft zoals het was
    if (k === 'homeVersie') { if (HOME_VERSIES.includes(v)) nieuw[k] = v; continue; }
    if (k === 'appToegang') { if (APP_TOEGANG.includes(v)) nieuw[k] = v; continue; }
    if (k === 'kanaalModus') { if (STANDEN.includes(v)) nieuw[k] = v; continue; }
    if (k === 'emojiTekenModel') { if (EMOJI_TEKENMODELLEN.includes(v)) nieuw[k] = v; continue; } // een ander model laat het oude staan
    if (k === 'memeDrempel') { if (typeof v === 'string' && Object.hasOwn(MEME_DREMPELS, v)) nieuw[k] = v; continue; }
    if (k === 'memePerWeek') { if (MEME_PER_WEEK.includes(Number(v))) nieuw[k] = Number(v); continue; }
    if (k === 'rotteKroketAnker') { if (isMaandag(v)) nieuw[k] = v; continue; } // alleen een echte maandag, anders blijft de oude
    if (typeof def === 'boolean') nieuw[k] = !!v;
    else if (typeof def === 'number') {
      const n = Number(v);
      const [laag, hoog] = BEREIK[k] || [0, 1];
      if (!isNaN(n)) nieuw[k] = BEREIK[k] ? Math.round(Math.max(laag, Math.min(hoog, n))) : Math.max(laag, Math.min(hoog, n));
    }
    else if (Array.isArray(def)) nieuw[k] = Array.isArray(v) ? v.filter(x => typeof x === 'string') : def;
    else nieuw[k] = String(v).slice(0, 2000); // strings (stemmingOverride, decreetVanDeDag)
  }
  writeJSON('instellingen.json', nieuw);
  _systemPromptCache = { key: null, value: null }; // decreet/stemming kan de system prompt raken
  return nieuw;
}

// POST /api/instellingen mag deze sleutels niet zetten. kanaalModus gaat alleen via de kaart Stand (lib/overstap.js,
// spec §10): met OVERSTAPPEN ter bevestiging, de blokkade voor leden zonder Slack, het afscheid en de geweerden.
// saveInstellingen zelf accepteert hem wel: de overstap schrijft hem zo.
const ALLEEN_VIA_STAND = ['kanaalModus'];

// Een foutmelding als de patch van het dashboard zo'n sleutel bevat, anders null.
function dashboardPatchFout(patch) {
  if (!patch || typeof patch !== 'object') return null;
  const k = ALLEEN_VIA_STAND.find((x) => Object.hasOwn(patch, x));
  return k ? `${k} gaat niet via de instellingen: gebruik de kaart Stand (Overstappen, met OVERSTAPPEN ter bevestiging).` : null;
}

module.exports = {
  STANDAARD_INSTELLINGEN,
  HOME_VERSIES,
  APP_TOEGANG,
  EMOJI_TEKENMODELLEN,
  loadInstellingen,
  instelling,
  saveInstellingen,
  dashboardPatchFout,
};
