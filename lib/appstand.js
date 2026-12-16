// De stand van één lid voor De Tempel 2.0: een pure functie die ruwe botdata veld voor veld omzet in een veilige,
// alleen-lezen stand. Wat niet in de witte lijst staat, komt nooit mee (geen Verborgen Hand, verrader of fortuincode).

'use strict';

const TOEGESTAAN = ['ik', 'leden', 'beurt', 'vijand', 'vandaag', 'seizoen', 'titels', 'rollen', 'mag', 'commandos', 'commandoregels', 'openstaand', 'munt'];

const { emojiTeken } = require('../app/opmaak.js');
const { SOORTEN } = require('./appopenstaand.js');

// Een emoji die precies een Slack-shortcode is (":bread:", ":wave::skin-tone-3:") wordt het unicode-teken; een eigen
// emoji van de werkruimte (onbekende naam) en alles wat al een teken is, blijft zoals het was.
function teken(e) {
  const m = typeof e === 'string' ? /^:([^:\s]+(?:::skin-tone-[2-6])?):$/.exec(e) : null;
  return (m && emojiTeken(m[1])) || e;
}

const lijst = (x) => (Array.isArray(x) ? x : []);
const getal = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

function knop(k) {
  const u = { action_id: k.action_id, tekst: k.tekst };
  if (k.value !== undefined) u.value = k.value;
  return u;
}

// Een actieknop van de beurt: een knop plus zijn korte statusregel uit de Home ("Nog 2 offers vandaag"), of ''.
function actie(k) {
  return { ...knop(k), status: typeof k.status === 'string' ? k.status : '' };
}

// Een deadline van de beurt; de sleutel (als hij er is) koppelt hem aan zijn item in Wat openstaat.
function deadline(d) {
  const u = { tekst: d.tekst, knoppen: lijst(d.knoppen).map(knop) };
  if (typeof d.sleutel === 'string' && d.sleutel) u.sleutel = d.sleutel;
  return u;
}

// Een item van Wat openstaat (lib/appopenstaand.js), veld voor veld: een onbekende soort of een item zonder sleutel valt
// weg, een tijd die geen ISO-tijd is wordt null, een value alleen bij een actie.
const ISO_TIJD = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
function openItem(x) {
  if (!x || typeof x !== 'object' || !SOORTEN.includes(x.soort) || typeof x.sleutel !== 'string' || !x.sleutel) return null;
  const u = { sleutel: x.sleutel, soort: x.soort, titel: String(x.titel == null ? '' : x.titel),
    wanneer: typeof x.wanneer === 'string' && ISO_TIJD.test(x.wanneer) ? x.wanneer : null, tekst: String(x.tekst == null ? '' : x.tekst) };
  if (typeof x.actie === 'string' && x.actie) {
    u.actie = x.actie;
    if (x.value !== undefined && x.value !== null) u.value = String(x.value);
  }
  u.dringend = !!x.dringend;
  return u;
}

// De plaats van `userId` als iedereen `punten` had (zelfde volgorde bij gelijke stand als de ranglijst: die van members).
function plaatsIn(ids, punten, userId) {
  const i = [...ids].sort((a, b) => getal(punten[b]) - getal(punten[a])).indexOf(userId);
  return i < 0 ? null : i + 1;
}

// Beweging sinds de dagstand van gisteren (puntenhistorie, 23:55): punten erbij en plaatsen gestegen. Geen dagstand
// (maandag: de week begon op nul; of de bot lag eruit) of geen plek: null. Een lid dat er gisteren niet in stond, had 0.
function beweging(bron, ids, plek) {
  const g = bron.gisteren;
  if (!g || typeof g !== 'object' || plek < 0) return null;
  const toen = plaatsIn(ids, g, bron.userId);
  return { punten: getal((bron.scores || {})[bron.userId]) - getal(g[bron.userId]), plaats: toen - (plek + 1), sinds: 'gisteren' };
}

// `noot`: 'herkansing', 'vandaag niet haalbaar' of ''.
function opdracht(o, wanneer) {
  return { tekst: o.tekst, nu: o.nu, doel: o.doel, beloning: o.beloning, klaar: !!o.klaar, wanneer, noot: typeof o.noot === 'string' ? o.noot : '' };
}

// Kroketpunt (KROK, lib/munt.js muntVoorLid): alleen de eigen munt van dit lid, veld voor veld. Geen sleutel of zaadzin
// komt hier ooit langs; wat niet in deze lijst staat, valt weg. Links alleen https.
const MUNT_STATUS = ['uit', 'geen-contract', 'actief'];
const tekstOfNull = (x) => (typeof x === 'string' ? x : null);
const ADRES = /^0x[0-9a-fA-F]{40}$/;
const adresOfNull = (x) => (typeof x === 'string' && ADRES.test(x) ? x : null);
// De eenmalige koppelcode voor de knop "Zet KROK in MetaMask" (lib/muntkoppelcode.js CODE; houd gelijk).
const KOPPELCODE = /^\d{1,6}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32}$/;

// De verbondskas van dit lid (lib/verbondskas.js kasVoorLid), of null zonder verbond. Namen, geen ids of adressen.
function kas(k) {
  if (!k || typeof k !== 'object') return null;
  return {
    nummer: getal(k.nummer),
    saldo: getal(k.saldo),
    doel: tekstOfNull(k.doel),
    prijs: k.prijs == null ? null : getal(k.prijs),
    beloningen: lijst(k.beloningen).filter((b) => b && typeof b.sleutel === 'string')
      .map((b) => ({ sleutel: b.sleutel, naam: String(b.naam == null ? '' : b.naam), prijs: getal(b.prijs), gekozen: !!b.gekozen })),
    inleg: lijst(k.inleg).filter((i) => i && typeof i.naam === 'string').map((i) => ({ naam: i.naam, bedrag: getal(i.bedrag) })),
    laatst: tekstOfNull(k.laatst),
  };
}

// De kaart Overboeken (lib/munt.js overboekVoorLid), of null. Alleen geldige adressen: die van de eigen bondgenoten,
// de eigen kas en het contract.
function overboeken(o) {
  if (!o || typeof o !== 'object') return null;
  return {
    kan: !!o.kan,
    melding: tekstOfNull(o.melding),
    vandaagNog: getal(o.vandaagNog),
    adressen: lijst(o.adressen).filter((a) => a && typeof a.naam === 'string' && adresOfNull(a.adres)).map((a) => ({ naam: a.naam, adres: a.adres })),
    kasAdres: adresOfNull(o.kasAdres),
    contract: adresOfNull(o.contract),
    contractTekst: tekstOfNull(o.contractTekst),
    nieuweKrok: !!o.nieuweKrok,
    nieuweKrokTekst: tekstOfNull(o.nieuweKrokTekst),
  };
}

function munt(m) {
  if (!m || !MUNT_STATUS.includes(m.status)) return null;
  return {
    status: m.status,
    titel: String(m.titel || ''),
    regels: lijst(m.regels).map(String),
    adres: tekstOfNull(m.adres),
    eigen: !!m.eigen,
    verkennerUrl: typeof m.verkennerUrl === 'string' && m.verkennerUrl.startsWith('https://') ? m.verkennerUrl : null,
    gegevens: lijst(m.gegevens).filter((g) => g && typeof g.label === 'string' && typeof g.waarde === 'string').map((g) => ({ label: g.label, waarde: g.waarde })),
    tip: tekstOfNull(m.tip),
    contract: adresOfNull(m.contract),
    koppelcode: typeof m.koppelcode === 'string' && KOPPELCODE.test(m.koppelcode) ? m.koppelcode : null,
    kas: kas(m.kas),
    overboeken: overboeken(m.overboeken),
  };
}

function bouwStand(bron) {
  const { userId, members = {}, scores = {}, roem = {} } = bron;

  const leden = Object.keys(members)
    .map((id) => {
      const r = bron.rangVan(getal(roem[id]));
      return { id, naam: members[id].bijnaam || '', rang: r.naam, emoji: teken(r.emoji), punten: getal(scores[id]) };
    })
    .sort((a, b) => b.punten - a.punten);

  const mijnRoem = getal(roem[userId]);
  const mijnRang = bron.rangVan(mijnRoem);
  const volg = bron.volgendeVan(mijnRoem);
  const plek = leden.findIndex((l) => l.id === userId);

  const b = bron.beurt || {};
  const v = bron.vijand;
  const s = bron.seizoen;
  const rollen = bron.rollen || {};
  // De beheerder (de eigenaar) is iets anders dan de rang Opperkroket: alleen hij ziet de beheerregels.
  const beheerder = !!rollen.beheerder;

  return {
    ik: {
      id: userId,
      naam: (members[userId] && members[userId].bijnaam) || '',
      rang: mijnRang.naam,
      emoji: teken(mijnRang.emoji),
      punten: getal(scores[userId]),
      roem: mijnRoem,
      positie: plek < 0 ? null : plek + 1,
      van: leden.length,
      volgende: volg ? { kort: volg.kort, nog: Math.max(0, volg.drempel - mijnRoem) } : null,
      beweging: beweging(bron, Object.keys(members), plek),
    },
    leden,
    beurt: {
      opdrachten: [
        ...lijst(bron.opdrachten && bron.opdrachten.dag).map((o) => opdracht(o, 'dag')),
        ...lijst(bron.opdrachten && bron.opdrachten.week).map((o) => opdracht(o, 'week')),
      ],
      acties: lijst(b.acties).map(actie),
      status: lijst(b.status).map(String),
      deadlines: lijst(b.deadlines).map(deadline),
    },
    vijand: v ? {
      naam: v.naam, emoji: teken(v.emoji), beeld: v.beeld || null, hp: v.hp, maxHp: v.maxHp, schade: v.schade,
      strijders: v.strijders, aanvallenOver: v.aanvallenOver, knoppen: lijst(v.knoppen).map(knop),
      regels: lijst(v.regels).map(String), razend: !!v.razend,
    } : null,
    vandaag: lijst(bron.vandaag).slice(0, 4).map(String),
    seizoen: s ? { nummer: s.nummer, naam: s.naam, fase: s.fase, week: s.week, voortgang: s.voortgang, bijdrage: s.bijdrage } : null,
    titels: lijst(bron.titels).map((t) => ({ naam: t.naam, emoji: teken(t.emoji), behaald: !!t.behaald })),
    rollen: { opperkroket: !!rollen.opperkroket, beheerder, profeet: !!rollen.profeet, zwarteKorst: !!rollen.zwarteKorst },
    // Wat dit lid vandaag mag zonder rol: bij een zegendag van de Kroket God mag ieder lid één keer zegenen (de zegen-handler toetst).
    mag: { dagZegen: !!(bron.mag && bron.mag.dagZegen) },
    commandos: lijst(bron.commandos)
      .filter((c) => beheerder || !c.admin)
      .map((c) => ({ woord: c.woord, gebruik: c.gebruik, verwacht: c.verwacht })),
    // Alle sjablonen voor de commandohulp in Het Kanaal (lib/commandoregels.js, app/commandohulp.js): niet per eerste woord
    // samengevoegd, met dezelfde filters. Beheerregels alleen voor de beheerder; admin zelf gaat niet mee.
    commandoregels: lijst(bron.commandoregels)
      .filter((c) => c && typeof c.gebruik === 'string' && (beheerder || !c.admin))
      .map((c) => ({ gebruik: c.gebruik, uitleg: typeof c.uitleg === 'string' ? c.uitleg : '' })),
    // Wat openstaat (Tempel 3, F4): al gebouwd door lib/appopenstaand.js, hier alleen nog de witte lijst per veld.
    openstaand: lijst(bron.openstaand).map(openItem).filter(Boolean),
    munt: munt(bron.munt),
  };
}

module.exports = { bouwStand, TOEGESTAAN };
