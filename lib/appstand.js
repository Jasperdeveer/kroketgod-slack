// De stand van één lid voor De Tempel 2.0: een pure functie die ruwe botdata veld voor veld omzet in een veilige,
// alleen-lezen stand. Wat niet in de witte lijst staat, komt nooit mee (geen Verborgen Hand, verrader of fortuincode).

'use strict';

const TOEGESTAAN = ['ik', 'leden', 'beurt', 'vijand', 'vandaag', 'seizoen', 'titels', 'rollen', 'mag', 'commandos'];

const { emojiTeken } = require('../app/opmaak.js');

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

// `noot`: 'herkansing', 'vandaag niet haalbaar' of ''.
function opdracht(o, wanneer) {
  return { tekst: o.tekst, nu: o.nu, doel: o.doel, beloning: o.beloning, klaar: !!o.klaar, wanneer, noot: typeof o.noot === 'string' ? o.noot : '' };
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
    },
    leden,
    beurt: {
      opdrachten: [
        ...lijst(bron.opdrachten && bron.opdrachten.dag).map((o) => opdracht(o, 'dag')),
        ...lijst(bron.opdrachten && bron.opdrachten.week).map((o) => opdracht(o, 'week')),
      ],
      acties: lijst(b.acties).map(actie),
      status: lijst(b.status).map(String),
      deadlines: lijst(b.deadlines).map((d) => ({ tekst: d.tekst, knoppen: lijst(d.knoppen).map(knop) })),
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
  };
}

module.exports = { bouwStand, TOEGESTAAN };
