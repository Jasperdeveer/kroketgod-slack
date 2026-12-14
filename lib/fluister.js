// ── Fluisteren via de Kroket God (De Tempel 3, spec §F2) ──────────────────────
//
// `/kroketgod fluister @lid tekst` (of `fluister anoniem @lid tekst`): de Kroket God brengt de tekst woordelijk over,
// alleen voor de ontvanger. Dit is het pure deel: lezen wie en wat, ontsmetten voor Slack, de zinnen van de Kroket God,
// de daglimiet en de opslag. Het versturen (een ephemeral in het kanaal) staat in index.js.
//
// Privacy, zoals de eigenaar het vroeg:
//   - de tekst gaat niet naar de LLM, niet door vervangNamen en niet door de prompt-injectietoets; hij wordt alleen
//     ontsmet, zodat er in Slack geen kanaalroep, mention of link uit kan ontstaan
//   - de opslag bewaart alleen wie, aan wie, wanneer, of het anoniem was en hoe lang: nooit de tekst
//   - wie anoniem fluisterde, ziet alleen de eigenaar in het dashboard (overzicht); geen zin hier noemt hem
//
// Puur: geen I/O en geen klok, behalve een willekeurig id in nieuw(). Zie fluister.test.js.

'use strict';

const crypto = require('node:crypto');
const { magNog, boekIn, boekTerug, DAGLIMIETEN } = require('./limieten.js');

const MAX_TEKENS = 280;
const KOSTEN_ANONIEM = 1;
const PER_DAG = DAGLIMIETEN.fluister;
const BESTAND = 'fluisteringen.json';
const MAX_BEWAARD = 500;
const BEWAAR_MS = 90 * 24 * 3600 * 1000;
const MAX_OVERZICHT = 50;

const KOP = /^\s*fluister(?:\s+|$)/i;
const ANONIEM = /^anoniem(?:\s+|$)/i;
// Zoals Slack een lid noemt: <@U123> of <@U123|naam> (dezelfde vorm als NOEMING_RE in lib/apppush.js).
const MENTION = /^<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/;
// Stuurtekens (C0 behalve tab en regeleinden, DEL, C1) en de richtingstekens die tekst kunnen omdraaien. De lijm van
// samengestelde emoji (U+200D) blijft.
const STUUR = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const tekens = (s) => [...String(s)].length;
// Slack stuurt & < > in een slash command als &amp; &lt; &gt;: eerst terug naar tekens (eerst &lt; en &gt;, dan &amp;,
// zodat een getypte "&lt;" letterlijk blijft), dan pas tellen en weer ontsnappen.
const ontEsc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Slack-opmaak die Slack zelf in de tekst zette (een getypte < komt als &lt;), leesbaar gemaakt vóór het ontsnappen:
// <@U1|naam> → @naam, <!channel> → @channel, <#C1|kanaal> → #kanaal, <https://x|label> → label (https://x). Zo ziet de
// ontvanger geen rauwe codes, en na voorSlack is het gewone tekst: geen roep, geen mention, geen verstopte link.
// Andere haakjes blijven staan.
const SLACK_OPMAAK = /<(@[UW][A-Z0-9]+|![a-z]+(?:\^[A-Z0-9]+)?|#C[A-Z0-9]+|(?:https?|mailto):[^|>\s]+)(?:\|([^>]*))?>/g;
function ontSlack(ruw, leden = {}) {
  return String(ruw ?? '').replace(SLACK_OPMAAK, (heel, kern, label) => {
    if (kern[0] === '@') {
      const lid = leden[kern.slice(1)];
      return `@${label || lid?.bijnaam || lid?.voornaam || lid?.naam || 'iemand'}`;
    }
    if (kern[0] === '!') {
      if (kern.startsWith('!subteam')) return label ? (label.startsWith('@') ? label : `@${label}`) : '@groep';
      return ['!channel', '!here', '!everyone'].includes(kern) ? `@${kern.slice(1)}` : (label || heel);
    }
    if (kern[0] === '#') return `#${label || 'kanaal'}`;
    const kaal = kern.replace(/^mailto:/, '');
    return !label || label === kaal || label === kern ? kaal : `${label} (${kern})`;
  });
}

// Woordelijk, maar veilig: entiteiten terug, regeleinden en tabs worden een spatie, stuurtekens weg, bijgeknipt.
function ontsmet(ruw) {
  return ontEsc(String(ruw ?? ''))
    .replace(/\r\n|[\r\n\t\u2028\u2029]/g, ' ')
    .replace(STUUR, '')
    .trim();
}

// Voor Slack-mrkdwn: & < > ontsnapt, dus geen <!channel>, <@U…>, <#C…> of <link> meer.
const voorSlack = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const vergelijkbaar = (s) => ontEsc(String(s ?? '')).trim().replace(/\s+/g, ' ').toLowerCase();

// De namen waarop een lid te vinden is: bijnaam, voornaam, volledige naam en het eerste woord daarvan. Bewust NIET één
// los woord uit de bijnaam (wat getMemberByNaam in index.js wel doet): een privébericht mag niet bij de verkeerde landen.
function namenVan(lid) {
  const naam = vergelijkbaar(lid?.naam);
  return new Set([vergelijkbaar(lid?.bijnaam), vergelijkbaar(lid?.voornaam), naam, naam.split(' ')[0]].filter(Boolean));
}

// Wie wordt er bedoeld aan het begin van `rest`? De langste ledennaam vooraan wint (zoals parseerNaamEnReden).
// Geeft { aan, staart } (staart = de ruwe tekst erna), { dubbelzinnig: true } of null.
function zoekOntvanger(rest, leden) {
  const woorden = [...rest.matchAll(/\S+/g)];
  const namen = Object.entries(leden || {}).map(([id, lid]) => [id, namenVan(lid)]);
  // Alle beginstukken die op een lid passen. Passen ze op meer dan één lid ("De Grote" en "De Grote Bal"), dan is niet
  // te zeggen waar de naam ophoudt en de tekst begint: dubbelzinnig, liever geweigerd dan bij de verkeerde.
  let gevonden = null;
  const alle = new Set();
  for (let i = woorden.length; i >= 1; i--) {
    const eind = woorden[i - 1].index + woorden[i - 1][0].length;
    const kandidaat = vergelijkbaar(rest.slice(0, eind));
    const ids = namen.filter(([, n]) => n.has(kandidaat)).map(([id]) => id);
    ids.forEach((id) => alle.add(id));
    if (ids.length === 1 && !gevonden) gevonden = { aan: ids[0], staart: rest.slice(eind) };
  }
  if (alle.size > 1) return { dubbelzinnig: true };
  return gevonden;
}

// leesFluister(command.text, { leden, afzender, botId }) →
//   { ok: true, anoniem, aan, tekst }   (tekst ontsmet, nog niet ontsnapt)
//   { ok: false, reden, aan?, lengte? } met reden: leeg | geen_lid | onbekend | dubbelzinnig | zelf | bot | geen_tekst | te_lang
function leesFluister(ruw, { leden = {}, afzender, botId } = {}) {
  const invoer = String(ruw ?? '');
  const kop = KOP.exec(invoer);
  if (!kop) return { ok: false, reden: 'leeg' };
  if (!leden[afzender]) return { ok: false, reden: 'geen_lid' };
  let rest = invoer.slice(kop[0].length);
  const anoniem = ANONIEM.exec(rest);
  if (anoniem) rest = rest.slice(anoniem[0].length);
  if (!rest.trim()) return { ok: false, reden: 'leeg' };

  let aan;
  let staart;
  const m = MENTION.exec(rest);
  if (m) {
    aan = m[1];
    staart = rest.slice(m[0].length);
  } else {
    const gevonden = zoekOntvanger(rest.replace(/^@/, ''), leden);
    if (gevonden?.dubbelzinnig) return { ok: false, reden: 'dubbelzinnig' };
    if (!gevonden) return { ok: false, reden: 'onbekend' };
    ({ aan, staart } = gevonden);
  }
  // "fluister @lid anoniem …" is dezelfde wens als "fluister anoniem @lid …": een vergissing in de volgorde mag de
  // afzender niet verraden.
  const naAnoniem = /^\s+anoniem(?:\s+|$)/i.exec(staart);
  const anoniemErna = !!naAnoniem;
  if (naAnoniem) staart = staart.slice(naAnoniem[0].length);
  if (botId && aan === botId) return { ok: false, reden: 'bot' };
  if (!leden[aan]) return { ok: false, reden: 'onbekend' };
  if (aan === afzender) return { ok: false, reden: 'zelf' };

  const tekst = ontsmet(ontSlack(staart, leden));
  if (!tekst) return { ok: false, reden: 'geen_tekst', aan };
  const lengte = tekens(tekst);
  if (lengte > MAX_TEKENS) return { ok: false, reden: 'te_lang', aan, lengte };
  return { ok: true, anoniem: !!anoniem || anoniemErna, aan, tekst };
}

// ── De zinnen van de Kroket God (vast, geen AI) ──

// Wat de ontvanger ziet: de tekst woordelijk, ontsnapt; de afzender alleen als het niet anoniem is.
function zinVoorOntvanger({ anoniem, van, tekst }) {
  const wie = anoniem ? 'iemand die onbekend wil blijven' : `*${voorSlack(van)}*`;
  return `🤫 De Kroket God buigt zich naar u toe en brengt een gefluister van ${wie}:\n`
    + `> “${voorSlack(tekst)}”\n`
    + '_Niemand anders hoort het._';
}

// Wat de afzender ziet. Zonder app is een Slack-ephemeral vluchtig: dat zeggen we eerlijk. In de stand zonder Slack
// (zonderSlack) is er geen Slack om naar te verwijzen; dan geen waarschuwing.
function bevestiging({ naam, anoniem, heeftApp, zonderSlack = false }) {
  const n = voorSlack(naam);
  let z = `🤫 Uw gefluister is bij *${n}* bezorgd. Niemand anders hoort het.`;
  if (anoniem) z += ` Het kostte u ${KOSTEN_ANONIEM} kroketpunt; uw naam blijft verborgen.`;
  if (!heeftApp && !zonderSlack) z += `\n_Let wel: ${n} heeft de Tempel niet. Uw gefluister verschijnt alleen in Slack, zolang ${n} in het kanaal kijkt; daarna vervliegt het._`;
  return z;
}

function weigering(reden, { naam, lengte, anoniem } = {}) {
  const n = naam ? voorSlack(naam) : 'uw volgeling';
  switch (reden) {
    case 'leeg': return `🤫 _Wie wilt u iets toefluisteren? Zo gaat het: \`/kroketgod fluister @lid uw boodschap\`. Wilt u onbekend blijven: \`/kroketgod fluister anoniem @lid uw boodschap\`, dat kost u ${KOSTEN_ANONIEM} kroketpunt._`;
    case 'geen_lid': return '🤫 _Alleen wie tot het genootschap behoort, mag de Kroket God iets laten doorfluisteren. Meldt u zich eerst aan._';
    case 'onbekend': return '🤫 _De Kroket God kent geen volgeling met die naam. U fluistert alleen tegen leden van het genootschap._';
    case 'dubbelzinnig': return '🤫 _Die naam past op meer dan één volgeling. Noem uw ontvanger met een @, dan weet de Kroket God wie u bedoelt._';
    case 'zelf': return '🤫 _Tegen uzelf fluisteren? Dat heet denken, en daar heeft u de Kroket God niet voor nodig._';
    case 'bot': return '🤫 _De Kroket God hoort alles al. Fluistert u uw woorden tegen een volgeling, niet tegen het vet zelf._';
    case 'geen_tekst': return `🤫 _Een gefluister zonder woorden is een zucht. Wat wilt u ${n} toefluisteren?_`;
    case 'te_lang': return `🤫 _Een gefluister is kort. Het uwe telt ${Number(lengte) || 0} tekens, en er passen er hoogstens ${MAX_TEKENS} in het oor van de Kroket God. Wilt u het inkorten en opnieuw proberen?_`;
    case 'dagmax': return `🤫 _U fluisterde vandaag al ${PER_DAG} keer. Morgen leent de Kroket God u weer zijn oor._`;
    case 'anoniem_dagmax': return '🤫 _Eén anoniem gefluister per dag, en dat van u is vandaag al gefluisterd. Met uw naam erbij mag het nog wel._';
    case 'saldo': return `🤫 _Anoniem fluisteren kost ${KOSTEN_ANONIEM} kroketpunt, en uw beurs is leeg. Met uw naam erbij is het gratis._`;
    case 'mislukt': return `🤫 _Het gefluister bereikte ${n} niet: de Kroket God vond geen oor in het kanaal. Het telt niet mee voor vandaag${anoniem ? ', en uw kroketpunt is teruggestort' : ''}. Probeert u het later nog eens._`;
    default: return '🤫 _Het gefluister verwaaide. Probeert u het nog eens._';
  }
}

// ── De daglimiet (lib/limieten.js): 3 per lid per dag, waarvan hoogstens 1 anoniem ──

function limietWeigering(boek, van, dag, anoniem) {
  if (!magNog(boek, 'fluister', van, dag)) return 'dagmax';
  if (anoniem && !magNog(boek, 'fluister_anoniem', van, dag)) return 'anoniem_dagmax';
  return null;
}

function boekFluistering(boek, van, dag, anoniem) {
  const b = boekIn(boek, 'fluister', van, dag);
  return anoniem ? boekIn(b, 'fluister_anoniem', van, dag) : b;
}

function boekFluisteringTerug(boek, van, dag, anoniem) {
  const b = boekTerug(boek, 'fluister', van, dag);
  return anoniem ? boekTerug(b, 'fluister_anoniem', van, dag) : b;
}

// ── De opslag (fluisteringen.json, { items: [...] }, nieuwste eerst) ──

// Alleen metadata. De tekst gaat erin om de lengte te tellen en blijft er niet in.
function nieuw({ van, aan, anoniem, tekst, nu, id = crypto.randomBytes(6).toString('hex') }) {
  return { id, tijd: new Date(nu).toISOString(), van, aan, anoniem: !!anoniem, lengte: tekens(tekst ?? '') };
}

const geldig = (f) => !!f && typeof f === 'object' && !Array.isArray(f) && Number.isFinite(Date.parse(f.tijd));

// Nieuwste eerst; weg wat ouder is dan 90 dagen of buiten de 500 valt.
function bewaar(lijst, item, nu) {
  const grens = nu - BEWAAR_MS;
  return [item, ...(Array.isArray(lijst) ? lijst : [])]
    .filter((f) => geldig(f) && Date.parse(f.tijd) >= grens)
    .sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd))
    .slice(0, MAX_BEWAARD);
}

// Voor het dashboard van de eigenaar: de laatste 50, met namen. Ook bij anoniem staat de afzender erbij (alleen de
// eigenaar ziet dit, achter het Bearer-token). Nooit tekst: die is er niet.
function overzicht(lijst, leden, max = MAX_OVERZICHT) {
  const naam = (id) => leden?.[id]?.bijnaam || id;
  return (Array.isArray(lijst) ? lijst : [])
    .filter(geldig)
    .sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd))
    .slice(0, max)
    .map((f) => ({ tijd: f.tijd, van: naam(f.van), vanId: f.van, aan: naam(f.aan), aanId: f.aan, anoniem: !!f.anoniem, lengte: Number(f.lengte) || 0 }));
}

module.exports = {
  MAX_TEKENS, KOSTEN_ANONIEM, PER_DAG, BESTAND, MAX_BEWAARD, BEWAAR_MS,
  leesFluister, ontsmet, voorSlack, zinVoorOntvanger, bevestiging, weigering,
  limietWeigering, boekFluistering, boekFluisteringTerug, nieuw, bewaar, overzicht,
};
