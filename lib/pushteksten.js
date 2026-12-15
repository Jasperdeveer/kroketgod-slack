// De teksten van de pushmeldingen (De Tempel 3, F3), in de stem van de Kroket God. Puur: geen I/O, geen klok, geen AI;
// de toevalsbron (`kies`, standaard Math.random) kiest een van de 2–3 varianten en is in de tests vast.
//
//   pushTekst(soort, geval, gegevens, kies) → tekst (hoogstens 180 tekens, een emoji vooraan), of null bij een onbekende
//   soort of geval (index.js stuurt dan de neutrale tekst van lib/apppush.js).
//
// PRIVACY (spec §F3, hard): een variant leest alleen de velden die hieronder bij zijn geval staan. Wat de aanroeper er
// verder in stopt, komt er nooit uit. Daarom:
//   - fluister: vaste, neutrale zinnen (FLUISTER), zonder afzender en zonder inhoud. lib/apppush.js laat voor deze soort
//     ook niets anders door.
//   - aanval/gele_kaart en aanval/tribunaal: geen naam (wie voordroeg, is anoniem), alleen de duur.
//   - moment/onthulling: geen naam en geen afloop: "De onthulling is daar. Kom kijken."
//   - de Verborgen Hand, de verrader, sabotage en andermans stemmen hebben hier geen geval.
// Namen, redenen en teksten worden platte tekst (geen Slack-opmaak, geen regeleinden). Een te lange reden (eer) of tekst
// (seintje) wordt ingekort met "…"; als laatste redmiddel de hele tekst.

'use strict';

const MAX_TEKST = 180;

const FLUISTER = Object.freeze([
  '🤫 Er is u iets toegefluisterd. Alleen voor uw ogen, in de Tempel.',
  '🤫 Psst. Een gefluister wacht op u in de Tempel. De muren luisteren niet mee.',
  '🤫 Iemand boog zich naar uw oor. Wat er gezegd werd, leest u alleen in de Tempel.',
]);

// Platte tekst: Slack-links en -noemingen worden hun tekst, opmaaktekens en regeleinden verdwijnen. Daarna pas worden
// Slack's entiteiten weer gewone tekens (&lt; en &gt;, &amp; als laatste: "&amp;lt;" wordt zo "&lt;" en niet "<"); een
// gecodeerde punthaak wordt dus nooit meer als code gelezen.
function plat(x, standaard = '') {
  const t = String(x == null ? '' : x)
    .replace(/<[^<>|]*\|([^<>]*)>/g, '$1')
    .replace(/<[^<>]*>/g, '')
    .replace(/[*_~`<>]/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return t || standaard;
}
const getal = (x) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : 0);
const pt = (n) => `${n} kroketpunt${n === 1 ? '' : 'en'}`;
const wie = (x) => plat(x, 'een volgeling');
// Hoofdletter vooraan (een naam als "de Kroket God zelf" aan het begin van een zin).
const Wie = (x) => { const t = wie(x); return t.charAt(0).toLocaleUpperCase('nl') + t.slice(1); };

// Per soort en geval: de varianten. Elke variant krijgt de gegevens al plat gemaakt (zie `schoon`).
const TEKSTEN = {
  fluister: {
    gewoon: FLUISTER.map((t) => () => t),
  },
  eer: {
    gewoon: [
      (g) => `🏅 ${Wie(g.van)} eerde u (${g.punten > 0 ? `+${g.punten}` : 'de Raad gaf niets'}): “${g.reden}”`,
      (g) => `🙏 Eer aan u! ${Wie(g.van)} prees u voor “${g.reden}”, en de Raad ${g.punten > 0 ? `gaf ${pt(g.punten)}` : 'woog het op nul'}.`,
      (g) => `🏅 ${Wie(g.van)} legde eer aan uw voeten: “${g.reden}” ${g.punten > 0 ? `De frituur gloeit: +${g.punten}.` : 'De Raad bleef zuinig.'}`,
    ],
  },
  aanval: {
    roof_gelukt: [
      (g) => `🥷 ${Wie(g.dader)} kraakte uw frituurkluis en ging er met ${pt(g.buit)} vandoor. U houdt 24 uur een weerwoord.`,
      (g) => `🥷 Inbraak! ${Wie(g.dader)} roofde ${pt(g.buit)} uit uw kluis. Wraak mag: 24 uur lang staat een weerwoord klaar.`,
      (g) => `🥷 Paneermeel op de vloer, uw kluis leeg: ${wie(g.dader)} nam ${pt(g.buit)} mee. Het weerwoord is 24 uur van u.`,
    ],
    roof_mislukt: [
      (g) => `🚨 ${Wie(g.dader)} probeerde uw kluis te kraken en werd betrapt. U ontvangt ${pt(g.boete)} smartengeld.`,
      (g) => `🛡️ Uw kluis hield stand: ${wie(g.dader)} werd op heterdaad betrapt en betaalt u ${pt(g.boete)} smartengeld.`,
    ],
    duel_verloren: [
      (g) => `⚔️ ${Wie(g.uitdager)} daagde u uit voor een frituurduel en won. Het kost u ${pt(g.inzet)}.`,
      (g) => `⚔️ Geveld in het heilige frituurduel door ${wie(g.uitdager)}: −${g.inzet}. De frituur onthoudt het.`,
      (g) => `⚔️ ${Wie(g.uitdager)} trok het kroketmes en won. U verliest ${pt(g.inzet)}; wraak wordt warm geserveerd.`,
    ],
    duel_talisman: [
      (g) => `🧿 ${Wie(g.uitdager)} daagde u uit en won, maar uw talisman ving de klap op: geen punt verloren.`,
      (g) => `🧿 Verloren van ${wie(g.uitdager)}, en toch niets kwijt: de Talisman van de Onverliesbare Korst is verbruikt.`,
    ],
    duel_gewonnen: [
      (g) => `⚔️ ${Wie(g.uitdager)} daagde u uit en beet in het stof. U wint ${pt(g.inzet)}.`,
      (g) => `🏆 ${Wie(g.uitdager)} zocht de strijd en vond uw kroketmes: +${g.inzet} voor u.`,
    ],
    gele_kaart: [
      (g) => `🟨 U bent voorgedragen voor een gele kaart. De Raad stemt ${g.minuten} minuten.`,
      (g) => `🟨 Een gele kaart hangt boven uw hoofd. De Raad stemt de komende ${g.minuten} minuten.`,
      (g) => `🟨 De Raad buigt zich over een gele kaart voor u. Nog ${g.minuten} minuten wordt er gestemd.`,
    ],
    tribunaal: [
      () => '⚖️ Er is een tribunaal tegen u geopend. Eén bericht in het kanaal blaast het af.',
      (g) => `⚖️ Het Tribunaal der Vergetelheid roept u. Over ${g.uren} uur stemt de Raad, tenzij u zich eerder laat horen.`,
      () => '⚖️ De Hoge Frituurraad mist u en opende een tribunaal. Eén bericht in het kanaal is genoeg.',
    ],
  },
  troon: {
    gestoten: [
      (g) => `👑 ${Wie(g.nieuwe)} stootte u van de troon. Het fluweel is nog warm, de kroon niet meer van u.`,
      (g) => `👑 De troon is gevallen: ${wie(g.nieuwe)} draagt nu de kroon${g.verloren > 0 ? ` en nam ${pt(g.verloren)} mee` : ''}.`,
      (g) => `👑 Muiterij! ${Wie(g.nieuwe)} bestormde de troon en wierp u eraf. Heroveren kan met troon uitdagen.`,
    ],
  },
  ingehaald: {
    gewoon: [
      (g) => `📉 ${Wie(g.wie)} is u voorbij; u staat nu #${g.plaats}.`,
      (g) => `🏃 ${Wie(g.wie)} glipte langs u op de ranglijst. U staat nu #${g.plaats}.`,
      (g) => `📉 ${Wie(g.wie)} paneerde zich langs u heen. U staat nu #${g.plaats} op de ranglijst.`,
    ],
    meer: [
      (g) => `📉 ${Wie(g.wie)} en ${g.meer === 1 ? 'nog iemand' : `nog ${g.meer} anderen`} zijn u voorbij; u staat nu #${g.plaats}.`,
    ],
  },
  titel: {
    titel: [
      (g) => `🎖️ U draagt voortaan de titel ${wie(g.titel)}. De Hoge Frituurraad buigt het hoofd.`,
      (g) => `🎖️ Een nieuwe titel voor u: ${wie(g.titel)}. Draag hem met vet en waardigheid.`,
    ],
    rang: [
      (g) => `🔱 U bent verheven tot ${wie(g.rang)}. Dit is verdiend, en dit is permanent.`,
      (g) => `🔱 Rang-verheffing: u bent nu ${wie(g.rang)}. De frituur knielt.`,
    ],
  },
  seintje: {
    gewoon: [
      (g) => `⏳ Nog ${g.minuten} min: ${g.titel}. ${g.tekst}`,
      (g) => `⏳ ${g.titel} sluit over ${g.minuten} minuten. ${g.tekst}`,
      (g) => `⌛ Het zand loopt: ${g.titel}, nog ${g.minuten} minuten. ${g.tekst}`,
    ],
  },
  moment: {
    weekvijand_nieuw: [
      (g) => `🐉 ${Wie(g.naam)} is opgerezen uit de frituur. Het genootschap wordt ten strijde geroepen.`,
      (g) => `🐉 Een nieuwe weekvijand: ${wie(g.naam)}. Hij slaat terug, dus sla eerst.`,
      (g) => `👹 ${Wie(g.naam)} waart rond in het kanaal. Grijp uw kroketmes.`,
    ],
    weekvijand_verslagen: [
      (g) => `🏆 ${Wie(g.naam)} is verslagen! Het vet komt tot rust, de paneerlaag zegeviert.`,
      (g) => `🏆 Overwinning: ${wie(g.naam)} ligt in de Zegezaal. Elke strijder krijgt zijn deel.`,
    ],
    gouden_kroket: [
      () => '⚡ De Gouden Kroket is verschenen! Wie hem als eerste zegent, grijpt +3.',
      () => '🥇 Uit het kokende vet rijst de Gouden Kroket. Snel, voor een ander hem grijpt.',
    ],
    onthulling: [
      () => '🥀 De onthulling is daar. Kom kijken.',
      () => '🥀 Het masker valt. De onthulling is daar. Kom kijken.',
      () => '🥀 De Kroket God heeft gesproken. De onthulling is daar. Kom kijken.',
    ],
  },
  winst: {
    zakgeld: [
      (g) => `💰 U ontving uw zakgeld: ${pt(g.punten)}.`,
      (g) => `💰 De Hoge Frituurraad schuift u ${pt(g.punten)} zakgeld toe. Een nieuwe week, een nieuwe kans.`,
      (g) => `💰 Uw zakgeld is binnen: ${pt(g.punten)}. Besteed het wijs, of juist niet.`,
    ],
    loterij: [
      (g) => `🎟️ U won de Frituurloterij: ${pt(g.pot)}!`,
      (g) => `🎟️ Het lot viel op u! De hele pot is van u: ${pt(g.pot)}.`,
    ],
    vetpot: [
      (g) => `🍯 U won de Vetpot: ${pt(g.punten)}!`,
      (g) => `🍯 De Vetpot liep over, recht in uw schoot: ${pt(g.punten)}.`,
    ],
  },
  weekvijand: {
    terugslag: [
      (g) => `🗡️ ${Wie(g.vijand)} nam wraak op u: −1 kroketpunt naar zijn buit.`,
      (g) => `🗡️ ${Wie(g.vijand)} sloeg terug en griste 1 kroketpunt van u weg. Terug als hij valt.`,
      (g) => `🗡️ Wraak van ${wie(g.vijand)}: −1 kroketpunt voor u, in zijn buit tot hij valt.`,
    ],
  },
  // Kroketpunt (KROK), de munt-motor (index.js, muntMeld). Gegevens per geval:
  //   munt-ontvangen      { van: bijnaam van de afzender, bedrag }     een telbare overboeking uit MetaMask
  //   munt-teruggedraaid  { reden: redenTekst(...) van lib/muntoverboeking.js }  te lang: de reden wordt ingekort
  //   munt-testeth        {}                                          de kraan stuurde test-ETH naar uw eigen wallet
  //   munt-doel           { wie: bijnaam, beloning: naam, prijs }     een bondgenoot koos het doel van de verbondskas
  //   munt-beloning       { beloning: naam, prijs }                   de verbondskas wisselde haar doel in
  munt: {
    'munt-ontvangen': [
      (g) => `🪙 U kreeg ${pt(g.bedrag)} van ${wie(g.van)}.`,
      (g) => `🪙 ${Wie(g.van)} maakte ${pt(g.bedrag)} aan u over. De ranglijst weet het al.`,
    ],
    'munt-teruggedraaid': [
      (g) => `↩️ ${g.reden}`,
    ],
    'munt-testeth': [
      () => '🪙 De Kroket God stuurde u test-ETH. U kunt nu overboeken.',
      () => '🎁 De Kroket God schonk u test-ETH. Uw wallet kan nu overboeken.',
    ],
    'munt-doel': [
      (g) => `🎯 ${Wie(g.wie)} koos ${g.beloning} als doel voor uw verbondskas: ${pt(g.prijs)}.`,
      (g) => `🎯 Uw verbondskas spaart nu voor ${g.beloning} (${pt(g.prijs)}), op voorstel van ${wie(g.wie)}.`,
    ],
    'munt-beloning': [
      (g) => `🎁 Uw verbondskas wisselde ${g.beloning} in voor ${pt(g.prijs)}. De beloning is van uw verbond.`,
      (g) => `🎁 De kas van uw verbond was vol genoeg: ${g.beloning} is binnen, voor ${pt(g.prijs)}.`,
    ],
  },
};

// Het aantal varianten per soort en geval (voor de tests en de app).
const GEVALLEN = Object.freeze(Object.fromEntries(Object.entries(TEKSTEN)
  .map(([soort, gevallen]) => [soort, Object.freeze(Object.fromEntries(Object.entries(gevallen).map(([g, v]) => [g, v.length])))])));

// De gegevens die een variant mag lezen, plat en met een getal waar een getal hoort. Andere velden vallen weg.
const LANG = ['reden', 'tekst']; // velden die bij een te lange tekst worden ingekort
function schoon(g) {
  const x = g && typeof g === 'object' ? g : {};
  return {
    van: x.van, dader: x.dader, uitdager: x.uitdager, nieuwe: x.nieuwe, wie: x.wie, naam: x.naam, vijand: x.vijand,
    titel: plat(x.titel), rang: x.rang,
    reden: plat(x.reden, '…'), tekst: plat(x.tekst),
    punten: getal(x.punten), buit: getal(x.buit), boete: getal(x.boete), inzet: getal(x.inzet), verloren: getal(x.verloren),
    minuten: Math.max(1, getal(x.minuten)), uren: Math.max(1, getal(x.uren)), plaats: Math.max(1, getal(x.plaats)),
    meer: Math.max(1, getal(x.meer)), pot: getal(x.pot),
    bedrag: getal(x.bedrag), prijs: getal(x.prijs), beloning: plat(x.beloning, 'een beloning'),
  };
}

// Inkorten op hele tekens (een emoji is één teken, ook als JavaScript er twee code-eenheden in ziet).
function kapAf(t, max) {
  if (t.length <= max) return t;
  const tekens = Array.from(t);
  let uit = '';
  for (const c of tekens) {
    if (uit.length + c.length > max - 1) break;
    uit += c;
  }
  return `${uit.trimEnd()}…`;
}

function pushTekst(soort, geval, gegevens = {}, kies = Math.random) {
  const gevallen = Object.hasOwn(TEKSTEN, soort) ? TEKSTEN[soort] : null;
  const varianten = gevallen && Object.hasOwn(gevallen, geval) ? gevallen[geval] : null;
  if (!varianten) return null;
  const k = Number(kies());
  const i = Number.isFinite(k) ? Math.min(varianten.length - 1, Math.max(0, Math.floor(k * varianten.length))) : 0;
  const variant = varianten[i];
  const g = schoon(gegevens);
  let t = variant(g);
  // Te lang: eerst de reden of tekst inkorten (die staan erin om gelezen te worden, maar niet helemaal), dan pas alles.
  for (const veld of LANG) {
    if (t.length <= MAX_TEKST) break;
    const teveel = t.length - MAX_TEKST;
    if (!g[veld] || !t.includes(g[veld])) continue;
    g[veld] = kapAf(g[veld], Math.max(1, g[veld].length - teveel));
    t = variant(g);
  }
  return kapAf(t, MAX_TEKST);
}

module.exports = { pushTekst, GEVALLEN, FLUISTER, MAX_TEKST, plat };
