// De Tempel 2.0: het register van schermen (één definitie per commando of Home-knop) en het vangnet dat laat zien wat
// nog geen eigen scherm heeft. De definities van Vandaag (Taak 12), Spelen (Taak 13) en Het Rijk, Ik en Beheer (Taak 14) staan hieronder.
// Een definitie: { id, titel, icoon, tab, sectie, sleutels: ['cmd:duel', 'knop:open_duel', 'menu:casino'], velden: [...],
//   naar(waarden, ctx) → { commando } | { actie: { action_id, value? } } | { toon }, zichtbaar?(stand) }.
//   ctx (actiescherm.js, maakCtx): { naam(id) → de bijnaam, stand }. naar mag gooien (bijv. Error('reden')): de knop
//   blijft dan uit.
// Een sleutel mag op * eindigen: voorvoegsel ('knop:claim_*'). Een exacte sleutel wint van een voorvoegsel.
// Optioneel in een definitie: knop (de tekst op de grote knop, anders de titel); knopTekst(ctx, homeBlokken) → de tekst op de grote
//   knop als die van de aangetikte knop afhangt (wint van knop; leeg of gooit: knop of titel); ook: [{ tab, sectie }]: de definitie
//   telt daarnaast als kaart in die sectie van die tab (Spelen toont gunnen ook bij Handel); sleutels blijven uniek; vooraf(ctx) →
//   { naam: waarde }: wat al gekozen staat als het scherm opent (bijv. vanaf welke Home-knop, ctx.knop; wat de aanroeper zelf
//   meegeeft wint); meteen: false: een scherm zonder velden met een { toon } vraagt dan niet vanzelf bij openen (voor een
//   commando dat een LLM-aanroep of iets anders kost, zie actiescherm.js vraagtMeteen). Optioneel in een veld: label (de kop en
// de toegankelijke naam, anders de titel), optioneel: true (mag leeg), en per soort: lid weergave: 'kaarten' en metZelf;
// getal min, max, waarde, uitleg; keuze opties; tekst hint en max. verzendVorm maakt van de uitkomst het verzoek.
// De Tempel 3 (F5, het actievel): zin(waarden, ctx) → de tekst op de grote knop zodra alles is ingevuld ("Daag Bravo uit",
// "Offer · 3 pt"; gooit of leeg: knopTekst). In een veld: tegenstander: true (lid: zonder geheugen staat het lid direct
// boven u in de ranglijst voorgekozen) en inzet: true (getal: de voorinvulling is hoogstens min(10, de helft van uw
// punten), zoals de bot toestaat; bij 0 punten niets). Een veld met waarde houdt die bewuste standaard, ook met geheugen
// (actiescherm.js standaardVoor). Geen van deze velden verandert wat naar() maakt.
// Draait in de browser (window.Acties) en in Node (module.exports).
'use strict';

(function () {
  // ── De kosten op de knop van het actievel (F5, fixronde 1) ──
  // Het duel: de inzet volgt lib/paar.js duelInzet: minstens 1, hoogstens INZET_MAX (4), en nooit boven de helft van de
  // armste (naar beneden, minstens 1). Kerven, twist en vete kent de app niet: dus een bereik van 1 tot het plafond.
  // Onbekende punten (geen stand, het lid staat er niet in): null, dan geen getal op de knop.
  const DUEL_INZET_MAX = 4; // lib/paar.js INZET_MAX
  function duelInzet(stand, tegen) {
    const ik = stand && stand.ik;
    const hij = ((stand && stand.leden) || []).find((l) => l && l.id === tegen);
    const a = Number(ik && ik.punten);
    const b = Number(hij && hij.punten);
    if (!ik || !hij || !Number.isFinite(a) || !Number.isFinite(b)) return null;
    return { van: 1, tot: Math.min(DUEL_INZET_MAX, Math.max(1, Math.floor(Math.min(a, b) / 2))) };
  }
  const kosten = (r) => (r ? ` · ${r.van === r.tot ? r.van : `${r.van}–${r.tot}`} pt` : '');
  // De roof: mislukt hij, dan betaalt u smartengeld (index.js ROOF_BOETE); op de knop heet dat de borg.
  const ROOF_BORG = 1;

  const ACTIES = [];

  // ── Vandaag (Taak 12). Elke grammatica is bevestigd in index.js (regelnummers bij het commando). ──
  // Een reden of wens staat in één regel in het commando: regeleinden worden spaties. Een bijnaam gaat nooit door deze
  // functie: ctx.naam(id) letterlijk, want vervangNamen (index.js) schermt hele bijnamen af en getMemberByNaam zoekt op de volle naam.
  const eenRegel = (t) => String(t == null ? '' : t).replace(/\s*[\r\n]+\s*/g, ' ').trim();
  const heeft = (t) => eenRegel(t) !== '';
  const lijstVan = (w) => (Array.isArray(w) ? w : w == null || w === '' ? [] : [w]);

  ACTIES.push(
    // Slack-grens: de parser van de bot splitst namen op " en ", "," en " voor " (index.js:7554 en 7573); een bijnaam met zo'n stuk gaat dus ook in Slack mis.
    // eer: index.js:7548. Eerst de reden na het eerste " voor " (verplicht), dan de namen gesplitst op " en " of ",".
    // De Home-knop open_eer (modal_eer) roept voerEer aan met dezelfde invoer.
    {
      id: 'eer', titel: 'Eer geven', icoon: '🙏', tab: 'vandaag', knop: 'Eer geven',
      sleutels: ['cmd:eer', 'knop:open_eer'],
      velden: [
        { naam: 'leden', soort: 'leden', label: 'Wie eert u?' },
        { naam: 'reden', soort: 'tekst', label: 'Waarom?', hint: 'Wat deed die volgeling? Hoe concreter, hoe zwaarder de Raad weegt.', max: 300 },
      ],
      zin: (w, ctx) => `Eer ${lijstVan(w.leden).map((id) => ctx.naam(id)).join(' en ')}`,
      naar(w, ctx) {
        const leden = lijstVan(w.leden);
        if (!leden.length) throw new Error('leden');
        if (!heeft(w.reden)) throw new Error('reden');
        return { commando: `eer ${leden.map((id) => ctx.naam(id)).join(' en ')} voor ${eenRegel(w.reden)}` };
      },
    },

    // raadpleeg: index.js:7085 met lib/raadpleeg.js parseRaadpleeg: het eerste woord na raadpleeg is het ritueel
    // (horoscoop, biecht, orakel, canoniseer), de rest is de zonde, de vraag of de naam. open_raadpleeg opent hetzelfde
    // rituelenvenster (bouwCommandoModal met RAADPLEEG_SJABLOON) dat dit commando intypt.
    {
      id: 'raadpleeg', titel: 'Raadpleeg de Kroket God', icoon: '🔮', tab: 'vandaag', knop: 'Raadpleeg',
      sleutels: ['cmd:raadpleeg', 'knop:open_raadpleeg'],
      velden: [
        { naam: 'ritueel', soort: 'keuze', label: 'Welk ritueel?', opties: [
          { waarde: 'horoscoop', tekst: 'Horoscoop' }, { waarde: 'biecht', tekst: 'Biecht' },
          { waarde: 'orakel', tekst: 'Orakel' }, { waarde: 'canoniseer', tekst: 'Canoniseer' }] },
        { naam: 'rest', soort: 'tekst', label: 'Uw zonde, vraag of naam', optioneel: true, max: 300,
          hint: 'Biecht: uw zonde. Orakel: uw vraag. Canoniseer: de naam van een lid. Horoscoop: leeg laten.' },
      ],
      naar(w) {
        const ritueel = String(w.ritueel || '');
        if (!['horoscoop', 'biecht', 'orakel', 'canoniseer'].includes(ritueel)) throw new Error('ritueel');
        if (ritueel === 'horoscoop') return { commando: 'raadpleeg horoscoop' };
        if (!heeft(w.rest)) throw new Error('rest');
        return { commando: `raadpleeg ${ritueel} ${eenRegel(w.rest)}` };
      },
    },

    // frituur: index.js:7986 -> ontleedVisioenWens (index.js:16678). "portret van <naam>" voor een lid (naam hoogstens 40
    // tekens), anders de wens zelf, en achter een | de stijl (een deel van een stijlnaam volstaat). Leeg is het standaardvisioen.
    // open_visioen (modal_visioen) smeedt dezelfde tekst: "portret van <bijnaam>" of de wens, " | " stijl.
    {
      id: 'frituur', titel: 'Frituur-visioen', icoon: '🔮', tab: 'vandaag', knop: 'Laat het fritueren',
      sleutels: ['cmd:frituur', 'knop:open_visioen'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u zien?', waarde: 'gewoon', opties: [
          { waarde: 'gewoon', tekst: 'Verras mij' }, { waarde: 'wens', tekst: 'Een eigen wens' }, { waarde: 'portret', tekst: 'Een staatsieportret' }] },
        { naam: 'wens', soort: 'tekst', label: 'Wat moet de Kroket God tonen?', optioneel: true, max: 300,
          hint: 'Alleen bij "Een eigen wens", bijvoorbeeld de almachtige Kroket God op zijn troon.' },
        { naam: 'lid', soort: 'lid', label: 'Een portret van wie?', optioneel: true, metZelf: true },
        { naam: 'stijl', soort: 'tekst', label: 'Stijl', optioneel: true, max: 40,
          hint: 'Bijvoorbeeld tarot, ukiyo-e of risograph. Leeg laten: de Raad kiest.' },
      ],
      naar(w, ctx) {
        const pijp = (t) => eenRegel(t).replace(/\|/g, '/'); // een | in de wens zou als stijlscheiding gelezen worden
        // soort bepaalt alles: een lid of wens die bij een andere soort hoort, wordt genegeerd, en wat de soort nodig heeft is verplicht.
        let onderwerp = '';
        if (w.soort === 'portret') {
          if (!w.lid) throw new Error('lid');
          onderwerp = `portret van ${ctx.naam(w.lid)}`;
        } else if (w.soort === 'wens') {
          onderwerp = pijp(w.wens);
          if (!onderwerp) throw new Error('wens');
        } else if (w.soort !== 'gewoon') throw new Error('soort');
        const stijl = pijp(w.stijl);
        return { commando: ['frituur', stijl ? `${onderwerp ? `${onderwerp} ` : ''}| ${stijl}` : onderwerp].filter(Boolean).join(' ') };
      },
    },

    // gun: index.js:7536. "gun <naam>" (of "gunst <naam>"). open_gunst opent een venster met één keuze (modal_gunst) dat
    // voerGunst aanroept, net als dit commando: dezelfde weg dus, ook al is er geen Home-actie nodig.
    {
      id: 'gunnen', titel: 'Een gunst', icoon: '🎁', tab: 'vandaag', knop: 'Gunnen', ook: [{ tab: 'spelen', sectie: 'handel' }],
      sleutels: ['cmd:gun', 'knop:open_gunst'],
      velden: [{ naam: 'lid', soort: 'lid', label: 'Aan wie?', weergave: 'kaarten' }],
      zin: (w, ctx) => `Gun ${ctx.naam(w.lid)} een kroketpunt · 1 pt`, // het punt komt uit eigen beurs (voerGunst)
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: `gun ${ctx.naam(w.lid)}` };
      },
    },

    // opdrachten (index.js:8262), verhoor (index.js:8324) en missie (index.js:7212): alleen lezen, dus het antwoord staat
    // op het scherm. Opdrachten en verhoor vragen meteen bij openen; missie niet (meteen: false), want wie geen deelnemer
    // is, krijgt een antwoord van de LLM (kroketResponse): dat kost pas iets na een tik op de knop (eindreview M5).
    { id: 'opdrachten', titel: 'Uw opdrachten', icoon: '📜', tab: 'vandaag', sleutels: ['cmd:opdrachten'], naar: () => ({ toon: 'opdrachten' }) },
    { id: 'verhoor', titel: 'Het Verhoor', icoon: '🕯️', tab: 'vandaag', sleutels: ['cmd:verhoor'], naar: () => ({ toon: 'verhoor' }) },
    { id: 'missie', titel: 'Stille Missie', icoon: '🤫', tab: 'vandaag', knop: 'De missie raadplegen', meteen: false, sleutels: ['cmd:missie'], naar: () => ({ toon: 'missie' }) },

    // bede: index.js:8557, "bede <punt|vloek|vrede>" (BEDEN, index.js:13878). open_bede (modal_bede) roept legBede aan met
    // dezelfde keuze.
    {
      id: 'bede', titel: 'De bede', icoon: '🕳️', tab: 'vandaag', knop: 'Bede leggen',
      zichtbaar: (s) => !!s.rollen.zwarteKorst, // alleen de drager van de Zwarte Korst (index.js:8557)
      sleutels: ['cmd:bede', 'knop:open_bede'],
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Wat vraagt u?', opties: [
        { waarde: 'punt', tekst: '🤲 Sta mij één kroketpunt af' },
        { waarde: 'vloek', tekst: '🧹 Haal de vloek van mij af' },
        { waarde: 'vrede', tekst: '🪵 Wis onze kerfstok' }] }],
      naar(w) {
        if (!['punt', 'vloek', 'vrede'].includes(w.soort)) throw new Error('soort');
        return { commando: `bede ${w.soort}` };
      },
    },

    // sus: index.js:8550 ("sus", "vrede" of "sus vete"); de Home-knop sus_vete roept dezelfde susVete aan. Het kost een
    // punt, dus geen { toon }: pas na de tik op de grote knop.
    {
      id: 'sus', titel: 'De vete sussen', icoon: '🕊️', tab: 'vandaag', knop: 'Vrede stichten',
      sleutels: ['cmd:sus', 'knop:sus_vete'],
      naar: () => ({ commando: 'sus' }),
    },
  );

  // ── Spelen (Taak 13). Elke grammatica is bevestigd in index.js (regelnummers bij het commando). ──
  // Geen grens uit de bot wordt hier nagebouwd (Review Focus 4): een getal gaat letterlijk, de bot weigert zelf.
  // `gun` staat al bij Vandaag (gunnen: cmd:gun en knop:open_gunst); een tweede definitie met die sleutel mag niet.
  const getalTekst = (n, veld) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(veld);
    return String(n);
  };
  // De opties van de keuzelijst home_menu_spel (MENU_VENSTERS, index.js:20349) openen het venster van de bot via
  // de keuze (index.js:21263 openNaslag). In Home 2.0 is dat de knop naslag_<optie>; kwam het scherm daarvandaan (ctx.knop),
  // dan gaat die knop zelf.
  // menu: de keuzelijst waar de optie in zit (standaard home_menu_spel; Taak 14 gebruikt ook home_menu_rijk, _recht, _status en _commandos).
  const naarVenster = (optie, menu = 'home_menu_spel') => (w, ctx) => {
    const k = ctx && ctx.knop;
    return k && k.action_id === `naslag_${optie}`
      ? { actie: { action_id: k.action_id } }
      : { actie: { action_id: menu, keuze: optie } };
  };

  ACTIES.push(
    // ── Strijd ──
    // duel: index.js:7635, "duel <naam>" naar voerDuel. open_duel (bouwDuelModal, index.js:21373) roept met zijn submit
    // (index.js:21635) dezelfde voerDuel aan; het wapen in dat venster kleurt alleen het verhaal, het bepaalt de winnaar niet.
    {
      id: 'duel', titel: 'Heilig frituurduel', icoon: '⚔️', tab: 'spelen', sectie: 'strijd', knop: 'Uitdagen',
      sleutels: ['cmd:duel', 'knop:open_duel'],
      velden: [{ naam: 'tegen', soort: 'lid', label: 'Uw tegenstander', weergave: 'kaarten', tegenstander: true }],
      zin: (w, ctx) => `Daag ${ctx.naam(w.tegen)} uit${kosten(duelInzet(ctx.stand, w.tegen))}`,
      naar(w, ctx) {
        if (!w.tegen) throw new Error('tegen');
        return { commando: `duel ${ctx.naam(w.tegen)}` };
      },
    },

    // roof: index.js:7649, "roof <naam>" naar voerRoof (zonder naam alleen de uitleg). open_roof (index.js:21346) en modal_roof (index.js:21736) gebruiken voerRoof.
    {
      id: 'roof', titel: 'De Grote Kroketroof', icoon: '🥷', tab: 'spelen', sectie: 'strijd', knop: 'Beroven',
      sleutels: ['cmd:roof', 'knop:open_roof'],
      velden: [{ naam: 'doelwit', soort: 'lid', label: 'Wie berooft u?', weergave: 'kaarten', tegenstander: true }],
      zin: (w, ctx) => `Beroof ${ctx.naam(w.doelwit)} · borg ${ROOF_BORG} pt`,
      naar(w, ctx) {
        if (!w.doelwit) throw new Error('doelwit');
        return { commando: `roof ${ctx.naam(w.doelwit)}` };
      },
    },

    // troon: index.js:7796. "troon" (of "troon status") toont de stand, "troon uitdagen" bestijgt of daagt de koning uit (3 punten inzet, index.js:7846).
    {
      id: 'troon', titel: 'De Troon van de Frituur', icoon: '👑', tab: 'spelen', sectie: 'strijd', knop: 'Naar de troon',
      sleutels: ['cmd:troon'],
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Wat doet u?', waarde: 'aanschouwen', opties: [
        { waarde: 'aanschouwen', tekst: '👁️ De troon aanschouwen' }, { waarde: 'uitdagen', tekst: '⚔️ De kroon grijpen (3 punten inzet)' }] }],
      zin: (w) => (w.soort === 'uitdagen' ? 'Grijp de kroon · 3 pt' : 'Aanschouw de troon'),
      naar(w) {
        if (w.soort === 'aanschouwen') return { commando: 'troon' };
        if (w.soort === 'uitdagen') return { commando: 'troon uitdagen' };
        throw new Error('soort');
      },
    },

    // tribunaal: index.js:8439. "tribunaal" geeft het lopende tribunaal of het overzicht, "tribunaal <naam>" draagt voor (startTribunaal).
    {
      id: 'tribunaal', titel: 'Het Tribunaal der Vergetelheid', icoon: '⚖️', tab: 'spelen', sectie: 'strijd', knop: 'Naar het tribunaal',
      sleutels: ['cmd:tribunaal'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u?', waarde: 'overzicht', opties: [
          { waarde: 'overzicht', tekst: '📜 Het overzicht' }, { waarde: 'voordragen', tekst: '⚖️ Een lid voordragen' }] },
        { naam: 'lid', soort: 'lid', label: 'Wie draagt u voor?', optioneel: true },
      ],
      naar(w, ctx) {
        if (w.soort === 'overzicht') return { commando: 'tribunaal' };
        if (w.soort !== 'voordragen') throw new Error('soort');
        if (!w.lid) throw new Error('lid');
        return { commando: `tribunaal ${ctx.naam(w.lid)}` };
      },
    },

    // gelekaart: index.js:7998, "gelekaart <naam> <reden>" (of "waarschuw"). parseerNaamEnReden (index.js:3418) zoekt de langste
    // naam vooraan, dus een bijnaam met spaties werkt; de rest is de reden.
    {
      id: 'gelekaart', titel: 'De gele kaart', icoon: '🟨', tab: 'spelen', sectie: 'strijd', knop: 'Kaart tonen',
      sleutels: ['cmd:gelekaart'],
      velden: [
        { naam: 'lid', soort: 'lid', label: 'Wie krijgt de gele kaart?', weergave: 'kaarten' },
        { naam: 'reden', soort: 'tekst', label: 'Waarom?', hint: 'De Raad stemt daarna vijf minuten met emoji\'s.', max: 300 },
      ],
      zin: (w, ctx) => `Toon ${ctx.naam(w.lid)} de gele kaart`,
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        if (!heeft(w.reden)) throw new Error('reden');
        return { commando: `gelekaart ${ctx.naam(w.lid)} ${eenRegel(w.reden)}` };
      },
    },

    // aanval: index.js:7668, "aanval" of "aanval offer" naar voerBamischijfAanval(…, /\boffer\b/). De raidknoppen bamischijf_aanval en
    // bamischijf_offer (raidKnop, index.js:21273) roepen dezelfde functie aan met metOffer onwaar of waar: het commando geeft
    // dus hetzelfde resultaat, ook al meldt Slack de uitkomst anders (Home-melding in plaats van een privébericht).
    {
      id: 'aanval', titel: 'Val de weekvijand aan', icoon: '🗡️', tab: 'spelen', sectie: 'strijd', knop: 'Aanvallen',
      sleutels: ['cmd:aanval', 'knop:bamischijf_aanval', 'knop:bamischijf_offer'],
      // Vanaf de offer-knop (bamischijf_offer) staat de keuze al op offer (eindreview M6).
      vooraf: (ctx) => (ctx && ctx.knop && ctx.knop.action_id === 'bamischijf_offer' ? { soort: 'offer' } : {}),
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Hoe valt u aan?', waarde: 'gewoon', opties: [
        { waarde: 'gewoon', tekst: '🗡️ Een gewone aanval' }, { waarde: 'offer', tekst: '🕯️ Met een offer (1 punt)' }] }],
      zin: (w) => (w.soort === 'offer' ? 'Val aan met een offer · 1 pt' : 'Val aan'),
      naar(w) {
        if (w.soort === 'gewoon') return { commando: 'aanval' };
        if (w.soort === 'offer') return { commando: 'aanval offer' };
        throw new Error('soort');
      },
    },

    // zondebok: index.js:7472, zonder argument: de Kroket God wijst willekeurig iemand aan (één keer per dag), dus geen { toon }.
    {
      id: 'zondebok', titel: 'De zondebok', icoon: '🐐', tab: 'spelen', sectie: 'strijd', knop: 'Een zondebok aanwijzen',
      sleutels: ['cmd:zondebok'],
      naar: () => ({ commando: 'zondebok' }),
    },

    // alliantie: index.js:8156. "alliantie" of "alliantie overzicht" (een openbaar bericht), "alliantie verbreek", anders "alliantie <naam>" (sluiten of aansluiten).
    {
      id: 'alliantie', titel: 'Het Heilig Verbond', icoon: '🤝', tab: 'spelen', sectie: 'strijd', knop: 'Verbond',
      sleutels: ['cmd:alliantie'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u? Het overzicht verschijnt in het kanaal.', waarde: 'overzicht', opties: [
          { waarde: 'overzicht', tekst: '📜 Het overzicht (openbaar)' }, { waarde: 'sluit', tekst: '🤝 Een verbond sluiten' }, { waarde: 'verbreek', tekst: '💔 Mijn verbond verbreken' }] },
        { naam: 'lid', soort: 'lid', label: 'Met wie sluit u een verbond?', optioneel: true },
      ],
      naar(w, ctx) {
        if (w.soort === 'overzicht') return { commando: 'alliantie overzicht' };
        if (w.soort === 'verbreek') return { commando: 'alliantie verbreek' };
        if (w.soort !== 'sluit') throw new Error('soort');
        if (!w.lid) throw new Error('lid');
        return { commando: `alliantie ${ctx.naam(w.lid)}` };
      },
    },

    // ── Geluk ──
    // offer: index.js:7788, "offer <getal>" naar voerOffer (geen getal wordt 0). open_offer (index.js:21492) en modal_offer (index.js:21875) gebruiken voerOffer.
    {
      id: 'offer', titel: 'Het Grote Vetbad', icoon: '🎲', tab: 'spelen', sectie: 'geluk', knop: 'Offeren',
      sleutels: ['cmd:offer', 'knop:open_offer'],
      velden: [{ naam: 'aantal', soort: 'getal', label: 'Hoeveel kroketpunten offert u?', inzet: true }],
      zin: (w) => `Offer · ${getalTekst(w.aantal, 'aantal')} pt`,
      naar: (w) => ({ commando: `offer ${getalTekst(w.aantal, 'aantal')}` }),
    },

    // gok: index.js:7949, "gok krokant" of "gok slap" naar plaatsKroketGok. open_gok (index.js:21759) opent modal_gok, dat plaatsKroketGok aanroept (index.js:21792).
    {
      id: 'gok', titel: 'Gok op de Kroket van de Dag', icoon: '🥖', tab: 'spelen', sectie: 'geluk', knop: 'Gokken',
      sleutels: ['cmd:gok', 'knop:open_gok'],
      velden: [{ naam: 'keuze', soort: 'keuze', label: 'Hoe wordt het oordeel?', opties: [
        { waarde: 'krokant', tekst: '🥖 Krokant' }, { waarde: 'slap', tekst: '💀 Slap korstje' }] }],
      zin: (w) => (w.keuze === 'slap' ? 'Gok op een slap korstje' : 'Gok op krokant'),
      naar(w) {
        if (!['krokant', 'slap'].includes(w.keuze)) throw new Error('keuze');
        return { commando: `gok ${w.keuze}` };
      },
    },

    // bingo: index.js:7756 (open_bingo, index.js:21460, opent modal_bingo, dat verwerkBingoClaim aanroept, index.js:21689). "bingo" toont de kaart, "bingo <nummer> <bewijs>" claimt (verwerkBingoClaim). De bingokaart in het
    // Home-menu (naslag bingokaart, index.js:20210) toont dezelfde regels als het commando, dus die valt hier ook onder.
    {
      id: 'bingo', titel: 'Kroket-bingo', icoon: '🎯', tab: 'spelen', sectie: 'geluk', knop: 'Bingo',
      sleutels: ['cmd:bingo', 'knop:open_bingo', 'menu:bingokaart', 'knop:naslag_bingokaart'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u?', waarde: 'tonen', opties: [
          { waarde: 'tonen', tekst: '📜 De kaart bekijken' }, { waarde: 'claimen', tekst: '✅ Een opdracht claimen' }] },
        { naam: 'nummer', soort: 'getal', label: 'Welke opdracht heeft u volbracht?', uitleg: 'Het nummer op de kaart. Alleen bij een claim.' },
        { naam: 'bewijs', soort: 'tekst', label: 'Uw bewijs', optioneel: true, max: 300, hint: 'Wat deed u, of een link. De Raad weegt uw bewijs. Alleen bij een claim.' },
      ],
      naar(w) {
        if (w.soort === 'tonen') return { commando: 'bingo' };
        if (w.soort !== 'claimen') throw new Error('soort');
        return { commando: ['bingo', getalTekst(w.nummer, 'nummer'), eenRegel(w.bewijs)].filter(Boolean).join(' ') };
      },
    },

    // casino: index.js:7000, "casino" opent het speelvenster (openCasino). open_casino (index.js:15353) doet hetzelfde, met dezelfde
    // toegangscontrole; alleen de weigering komt daar in de Home en hier als antwoord.
    {
      id: 'casino', titel: 'Het Casino', icoon: '🎰', tab: 'spelen', sectie: 'geluk', knop: 'Naar het casino',
      sleutels: ['cmd:casino', 'knop:open_casino'],
      naar: () => ({ commando: 'casino' }),
    },

    // ── Handel ──
    // bied: index.js:7677, "bied <getal>" naar plaatsVeilingBod (hoogste bod, saldo en sluiting toetst de bot).
    {
      id: 'bied', titel: 'Bieden op de veiling', icoon: '🔨', tab: 'spelen', sectie: 'handel', knop: 'Bieden',
      sleutels: ['cmd:bied'],
      velden: [{ naam: 'bod', soort: 'getal', label: 'Uw bod in kroketpunten' }],
      zin: (w) => `Bied · ${getalTekst(w.bod, 'bod')} pt`,
      naar: (w) => ({ commando: `bied ${getalTekst(w.bod, 'bod')}` }),
    },

    // veiling_bied_1 en _3 (veilingKnop, index.js:21284) bieden relatief aan het hoogste bod op dat moment (hoogste + 1 of + 3).
    // De stand kent dat bod niet, dus er is geen "bied <getal>" dat hetzelfde doet: de knop gaat zelf, de exacte die is
    // aangetikt (ctx.knop), anders +1 (de eerste knop van de veiling).
    {
      id: 'veiling_bod', titel: 'Snel bieden', icoon: '💰', tab: 'spelen', sectie: 'handel', knop: 'Bieden',
      sleutels: ['knop:veiling_bied_*'],
      // De grote knop zegt wat hij doet: de tekst van de aangetikte Home-knop ("💰 Bied +1"), anders van de eerste knop.
      knopTekst(ctx, homeBlokken) {
        const k = ctx && ctx.knop;
        const id = k && /^veiling_bied_/.test(k.action_id) ? k.action_id : 'veiling_bied_1';
        const el = homeElementen(homeBlokken).map((x) => x.element).find((e) => e.type === 'button' && e.action_id === id);
        return el ? platTekst(el.text) : '';
      },
      naar(w, ctx) {
        const k = ctx && ctx.knop;
        if (k && /^veiling_bied_/.test(k.action_id)) return { actie: k.value == null ? { action_id: k.action_id } : { action_id: k.action_id, value: k.value } };
        return { actie: { action_id: 'veiling_bied_1' } };
      },
    },

    // winkel: index.js:7904 toont alleen een lijst met tekst; het venster achter het menu (NASLAG winkel, index.js:20097) heeft de
    // koopknoppen. De bot-venster is dus de volledige winkel, en dat opent de keuze.
    {
      id: 'winkel', titel: 'De Heilige Aflatenhandel', icoon: '🏪', tab: 'spelen', sectie: 'handel', knop: 'Naar de winkel',
      sleutels: ['cmd:winkel', 'menu:winkel', 'knop:naslag_winkel'],
      naar: naarVenster('winkel'),
    },

    // gasten: index.js:8369, alleen lezen (gastenVandaagTekst): het antwoord staat meteen op het scherm. Het venster achter het menu
    // (index.js:20274) heeft ook de wenskeuzelijst gast_wens: dat is niet hetzelfde, dus dat venster is een eigen definitie (gasten_naslag).
    { id: 'gasten', titel: 'Gasten van vandaag', icoon: '🚪', tab: 'spelen', sectie: 'handel', sleutels: ['cmd:gasten'], naar: () => ({ toon: 'gasten' }) },

    // invite: index.js:6988, "invite" opent het gastenvenster, "invite bekend" de lijst met bekende gasten (gastToegangReden toetst).
    {
      id: 'invite', titel: 'Gasten uitnodigen', icoon: '🎭', tab: 'spelen', sectie: 'handel', knop: 'Uitnodigen',
      sleutels: ['cmd:invite'],
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Wie nodigt u uit?', waarde: 'nieuw', opties: [
        { waarde: 'nieuw', tekst: '🎭 Een nieuwe gast' }, { waarde: 'bekend', tekst: '🔁 Een bekende gast terug' }] }],
      naar(w) {
        if (w.soort === 'nieuw') return { commando: 'invite' };
        if (w.soort === 'bekend') return { commando: 'invite bekend' };
        throw new Error('soort');
      },
    },

    // paneer: index.js:7013, "paneer <zin>" giet de zin tot een emoji (hoogstens enkele woorden, kost punten en een uur wachttijd: de bot toetst).
    // Zonder zin toont hij de laatste nog eens (lib/emojigieterij.js:325).
    {
      id: 'paneer', titel: 'De Emojigieterij', icoon: '🫕', tab: 'spelen', sectie: 'handel', knop: 'Paneren',
      sleutels: ['cmd:paneer'],
      velden: [{ naam: 'zin', soort: 'tekst', label: 'Wat moet de Kroket God paneren?', optioneel: true, max: 120,
        hint: 'Een korte zin, bijvoorbeeld dit gaat naar HR. Leeg laten: de laatste emoji nog eens.' }],
      naar: (w) => ({ commando: heeft(w.zin) ? `paneer ${eenRegel(w.zin)}` : 'paneer' }),
    },

    // ── De rest van het menu Spellen (home_menu_spel, index.js:20349): vensters van de bot zonder commando met hetzelfde resultaat.
    // casino: het venster is de stand en de loterij, het commando opent het speelvenster; dat is niet hetzelfde. veiling en kvdd
    // hebben geen commando dat het venster toont.
    { id: 'casino_naslag', titel: 'Casino: de stand', icoon: '🎰', tab: 'spelen', sectie: 'naslag', knop: 'Openen', sleutels: ['menu:casino', 'knop:naslag_casino'], naar: naarVenster('casino') },
    { id: 'gasten_naslag', titel: 'Gasten: het venster', icoon: '🚪', tab: 'spelen', sectie: 'naslag', knop: 'Openen', sleutels: ['menu:gasten', 'knop:naslag_gasten'], naar: naarVenster('gasten') },
    { id: 'veiling', titel: 'De Grote Veiling', icoon: '🔨', tab: 'spelen', sectie: 'naslag', knop: 'Openen', sleutels: ['menu:veiling', 'knop:naslag_veiling'], naar: naarVenster('veiling') },
    { id: 'kvdd', titel: 'Kroket van de Dag', icoon: '🥖', tab: 'spelen', sectie: 'naslag', knop: 'Openen', sleutels: ['menu:kvdd', 'knop:naslag_kvdd'], naar: naarVenster('kvdd') },
  );

  // ── Het Rijk, Ik en Beheer (Taak 14). Elke grammatica is bevestigd in index.js (regelnummers bij het commando). ──
  // toon alleen voor wat de bot zonder bijwerking en zonder kosten laat zien; wat in het kanaal post, een LLM-aanroep kost of
  // iets verandert is een commando met een tik. Geen grens uit de bot wordt hier nagebouwd (Review Focus 4).
  // De overzichten die Het Rijk of Ik al op het scherm hebben (ranglijst, seizoen, zegezaal, galerij, weefsel, bladzijde, titels)
  // staan in sectie 'naslag': de tab tekent ze niet als extra rij, maar het commando heeft zo wel een definitie.
  const OPPERKROKET = (s) => !!s.rollen.opperkroket;
  const BEHEERDER = (s) => !!s.rollen.beheerder;

  ACTIES.push(
    // ── Het Rijk ──
    // fluister (De Tempel 3 §F2): index.js voerFluisterUit met lib/fluister.js, "fluister [anoniem] <@id> <tekst>". Het lid
    // gaat als mention (exact), niet als bijnaam: een privébericht mag niet bij een naamgenoot landen. Bovenaan de rijen
    // van Het Rijk, voor elk lid. Saldo (anoniem kost 1 kroketpunt), daglimiet en de 280 tekens toetst de bot.
    {
      id: 'fluister', titel: 'Fluister', icoon: '🤫', tab: 'rijk', knop: 'Fluister',
      sleutels: ['cmd:fluister'],
      velden: [
        { naam: 'lid', soort: 'lid', label: 'Aan wie?', weergave: 'kaarten' },
        { naam: 'tekst', soort: 'tekst', label: 'Wat fluistert u?', max: 280, hint: 'De Kroket God brengt het woordelijk over, alleen aan die volgeling.' },
        { naam: 'anoniem', soort: 'keuze', label: 'Anoniem (kost 1 kroketpunt)', waarde: 'nee', opties: [
          { waarde: 'nee', tekst: 'Nee, met mijn naam' }, { waarde: 'ja', tekst: 'Ja, anoniem' }] },
      ],
      zin: (w, ctx) => (w.anoniem === 'ja' ? `Fluister anoniem naar ${ctx.naam(w.lid)} · 1 pt` : `Fluister naar ${ctx.naam(w.lid)}`),
      naar(w) {
        const lid = String(w.lid == null ? '' : w.lid);
        if (!/^[UW][A-Z0-9]+$/.test(lid)) throw new Error('lid');
        const tekst = eenRegel(w.tekst);
        if (!tekst) throw new Error('tekst');
        const anoniem = w.anoniem == null || w.anoniem === '' ? 'nee' : String(w.anoniem);
        if (anoniem !== 'ja' && anoniem !== 'nee') throw new Error('anoniem');
        return { commando: `fluister ${anoniem === 'ja' ? 'anoniem ' : ''}<@${lid}> ${tekst}` };
      },
    },

    // ranglijst: index.js:7396, alleen lezen (ephemeral), geen LLM.
    { id: 'ranglijst', titel: 'De ranglijst', icoon: '📊', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:ranglijst'], naar: () => ({ toon: 'ranglijst' }) },

    // rijk: index.js:8633, "rijk" (ook "wereld" en "staat") toont het wereldbord en ververst het gepinde bord in het kanaal: dus een tik.
    { id: 'rijk', titel: 'De staat van het Rijk', icoon: '🌍', tab: 'rijk', knop: 'De staat van het Rijk', sleutels: ['cmd:rijk'], naar: () => ({ commando: 'rijk' }) },

    // seizoen: index.js:8481, zorgVoorSeizoen kan een nieuw seizoen aanmaken (geen zuivere lezing): een tik.
    { id: 'seizoen', titel: 'Het seizoen', icoon: '🗓️', tab: 'rijk', sectie: 'naslag', knop: 'Het seizoen tonen', sleutels: ['cmd:seizoen'], naar: () => ({ commando: 'seizoen' }) },

    // zegezaal (index.js:8279), galerij (index.js:7971), weefsel (index.js:8288), bladzijde (index.js:7516), kerfstok (index.js:8511)
    // en titels (index.js:8615): alleen lezen, ephemeral, zonder LLM. De vensters achter het menu hebben knoppen of een andere
    // vorm: die zijn de eigen definities hieronder (*_naslag).
    { id: 'zegezaal', titel: 'De Zegezaal', icoon: '🏛️', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:zegezaal'], naar: () => ({ toon: 'zegezaal' }) },
    { id: 'galerij', titel: 'De galerij der visioenen', icoon: '🖼️', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:galerij'], naar: () => ({ toon: 'galerij' }) },
    { id: 'weefsel', titel: 'Het Sociale Weefsel', icoon: '🕸️', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:weefsel'], naar: () => ({ toon: 'weefsel' }) },
    { id: 'bladzijde', titel: 'De bladzijde', icoon: '📄', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:bladzijde'], naar: () => ({ toon: 'bladzijde' }) },
    { id: 'kerfstok', titel: 'De kerfstok', icoon: '🪵', tab: 'rijk', sleutels: ['cmd:kerfstok'], naar: () => ({ toon: 'kerfstok' }) },
    { id: 'titels', titel: 'De titels van het Rijk', icoon: '👑', tab: 'rijk', sectie: 'naslag', sleutels: ['cmd:titels'], naar: () => ({ toon: 'titels' }) },

    // kroniek: index.js:8307, "kroniek" is de nieuwste aflevering, "kroniek <nummer>" een oudere. Nul is hier "geen nummer".
    {
      id: 'kroniek', titel: 'De Kroketkroniek', icoon: '📖', tab: 'rijk', knop: 'Lezen',
      sleutels: ['cmd:kroniek'],
      velden: [{ naam: 'nummer', soort: 'getal', label: 'Welke aflevering?', min: 0, waarde: 0, uitleg: 'Nul: de nieuwste aflevering.' }],
      naar: (w) => ({ toon: typeof w.nummer === 'number' && Number.isFinite(w.nummer) && w.nummer > 0 ? `kroniek ${w.nummer}` : 'kroniek' }),
    },

    // archief: index.js:8345, zonder zoekterm de omvang van het archief, met een zoekterm de treffers (alleen lezen).
    {
      id: 'archief', titel: 'Het Grote Archief', icoon: '📚', tab: 'rijk', knop: 'Zoeken',
      sleutels: ['cmd:archief'],
      velden: [{ naam: 'zoekterm', soort: 'tekst', label: 'Waarnaar zoekt u?', optioneel: true, max: 100, hint: 'Bijvoorbeeld bamischijf. Leeg laten: hoeveel het archief bevat.' }],
      naar: (w) => ({ toon: heeft(w.zoekterm) ? `archief ${eenRegel(w.zoekterm)}` : 'archief' }),
    },

    // vetgeschrift: index.js:8574, "vetgeschrift" is het boek met het vers van vandaag, "vetgeschrift rangen" blad I. Alleen lezen.
    {
      id: 'vetgeschrift', titel: 'Het Vetgeschrift', icoon: '📜', tab: 'rijk', knop: 'Lezen',
      sleutels: ['cmd:vetgeschrift'],
      velden: [{ naam: 'blad', soort: 'keuze', label: 'Welk blad?', waarde: 'codex', opties: [
        { waarde: 'codex', tekst: '📜 Het boek en het vers van vandaag' }, { waarde: 'rangen', tekst: '🪜 Blad I: de rangen' }] }],
      naar(w) {
        if (w.blad === 'codex') return { toon: 'vetgeschrift' };
        if (w.blad === 'rangen') return { toon: 'vetgeschrift rangen' };
        throw new Error('blad');
      },
    },

    // decreet: index.js:8667, "decreet <tekst>" vaardigt anoniem uit, "decreet wis" (ook leeg of geen) trekt in. Alleen de Opperkroket (rang-recht;
    // de bot toetst het zelf en geeft anders een weigering). wis is een keuze: ja wist het decreet, nee vaardigt de tekst uit.
    {
      id: 'decreet', titel: 'Het Decreet van de Dag', icoon: '🔱', tab: 'rijk', knop: 'Vaardig uit', zichtbaar: OPPERKROKET,
      sleutels: ['cmd:decreet'],
      velden: [
        { naam: 'wis', soort: 'keuze', label: 'Wat doet u?', waarde: 'nee', opties: [
          { waarde: 'nee', tekst: '🔱 Een decreet uitvaardigen' }, { waarde: 'ja', tekst: '🧹 Het decreet intrekken' }] },
        { naam: 'tekst', soort: 'tekst', label: 'Het decreet', optioneel: true, max: 300, hint: 'Anoniem: niemand ziet dat het van u komt. Alleen bij uitvaardigen.' },
      ],
      naar(w) {
        if (w.wis === true || w.wis === 'ja') return { commando: 'decreet wis' };
        if (!heeft(w.tekst)) throw new Error('tekst');
        return { commando: `decreet ${eenRegel(w.tekst)}` };
      },
    },

    // zegen: index.js:7686, "zegen <naam>": +1 punt van de Profeet van de Week (of van iedereen op een zegendag; de bot toetst).
    {
      id: 'zegen', titel: 'De profetenzegen', icoon: '🕊️', tab: 'rijk', knop: 'Zegenen', zichtbaar: (s) => !!s.rollen.profeet || !!(s.mag && s.mag.dagZegen),
      sleutels: ['cmd:zegen'],
      velden: [{ naam: 'lid', soort: 'lid', label: 'Wie zegent u?', weergave: 'kaarten' }],
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: `zegen ${ctx.naam(w.lid)}` };
      },
    },

    // weekoverzicht: index.js:7274, stuurWeekSamenvatting(reset: false) plaatst het overzicht in het kanaal: een tik.
    { id: 'weekoverzicht', titel: 'Het weekoverzicht', icoon: '🗞️', tab: 'rijk', knop: 'Tonen in het kanaal', sleutels: ['cmd:weekoverzicht'], naar: () => ({ commando: 'weekoverzicht' }) },

    // klacht: index.js:8090, "klacht <naam> <beschrijving>" (parseerNaamEnReden zoekt de langste naam vooraan). De beschrijving is voor de bot
    // optioneel. De klacht is anoniem, al is dat niet gegarandeerd (de bot onthult soms de aanklager).
    {
      id: 'klacht', titel: 'Een anonieme klacht', icoon: '📣', tab: 'rijk', knop: 'Klacht indienen',
      sleutels: ['cmd:klacht'],
      velden: [
        { naam: 'lid', soort: 'lid', label: 'Over wie klaagt u?', weergave: 'kaarten' },
        { naam: 'beschrijving', soort: 'tekst', label: 'Wat is er gebeurd?', optioneel: true, max: 300, hint: 'Anoniem, maar de anonimiteit is niet gegarandeerd.' },
      ],
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: ['klacht', ctx.naam(w.lid), eenRegel(w.beschrijving)].filter(Boolean).join(' ') };
      },
    },

    // beroep: index.js:7331, "beroep [smoes]" vraagt herziening van een verbanning (één keer per verbanning; de bot toetst).
    {
      id: 'beroep', titel: 'Beroep aantekenen', icoon: '⚖️', tab: 'rijk', knop: 'Beroep aantekenen',
      sleutels: ['cmd:beroep'],
      velden: [{ naam: 'smoes', soort: 'tekst', label: 'Uw smoes', optioneel: true, max: 300, hint: 'Hoe beter het klinkt, hoe harder de Kroket God het ontleedt.' }],
      naar: (w) => ({ commando: heeft(w.smoes) ? `beroep ${eenRegel(w.smoes)}` : 'beroep' }),
    },

    // begenade: index.js:8019, "begenade <naam>": gratie voor een balling, kost de vrager punten (de bot toetst).
    {
      id: 'begenade', titel: 'Gratie voor een balling', icoon: '🤲', tab: 'rijk', knop: 'Gratie vragen',
      sleutels: ['cmd:begenade'],
      velden: [{ naam: 'lid', soort: 'lid', label: 'Voor wie vraagt u gratie?', weergave: 'kaarten' }],
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: `begenade ${ctx.naam(w.lid)}` };
      },
    },

    // ── Ik ──
    // afwezig: index.js:8375, "afwezig <dagen>" meldt de vakantiestand (de bot kapt af op AFWEZIG_MAX_DAGEN), "afwezig 0" of "aanwezig" heft hem op.
    {
      id: 'afwezig', titel: 'Afwezig melden', icoon: '🏖️', tab: 'ik', knop: 'Afwezig melden',
      sleutels: ['cmd:afwezig'],
      velden: [{ naam: 'dagen', soort: 'getal', label: 'Hoeveel dagen bent u weg?', min: 0, waarde: 14, uitleg: 'Nul: u bent weer aanwezig. Zolang u weg bent, raakt geen tribunaal u.' }],
      naar: (w) => ({ commando: `afwezig ${getalTekst(w.dagen, 'dagen')}` }),
    },

    // status: index.js:7280, de staat van het genootschap met een aanhef van de LLM (kost een aanroep), dus een tik.
    { id: 'status', titel: 'De staat van het genootschap', icoon: '📋', tab: 'ik', knop: 'Tonen', sleutels: ['cmd:status'], naar: () => ({ commando: 'status' }) },

    // dossier: index.js:7420, "dossier" is uw eigen dossier, "dossier <naam>" dat van een ander (getMemberByNaam zoekt op de volle bijnaam). Alleen lezen.
    {
      id: 'dossier', titel: 'Een dossier', icoon: '🗂️', tab: 'ik', knop: 'Dossier openen',
      sleutels: ['cmd:dossier'],
      velden: [{ naam: 'lid', soort: 'lid', label: 'Van wie wilt u het dossier?', optioneel: true, metZelf: true }],
      naar: (w, ctx) => ({ toon: w.lid ? `dossier ${ctx.naam(w.lid)}` : 'dossier' }),
    },

    // streaks: index.js:7306 plaatst de vrijdagstreaks in het kanaal (postToChannel): een tik.
    // wallet: index.js voerWalletUit. "wallet" toont saldo en adres (alleen voor u), "wallet koppel <adres>" koppelt een eigen
    // wallet, "wallet ontkoppel" zet hem terug op de botwallet. De kaart Kroketpunt (KROK) op Ik opent dit scherm ook.
    {
      id: 'wallet', titel: 'Uw wallet (Kroketpunt)', icoon: '🪙', tab: 'ik', knop: 'Uitvoeren',
      sleutels: ['cmd:wallet'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u?', waarde: 'bekijken', opties: [
          { waarde: 'bekijken', tekst: '👁️ Saldo en adres bekijken' }, { waarde: 'koppelen', tekst: '🔗 Een eigen wallet koppelen' },
          { waarde: 'ontkoppelen', tekst: '↩️ Terug naar de botwallet' }] },
        { naam: 'adres', soort: 'tekst', label: 'Het adres van uw eigen wallet', optioneel: true, max: 42,
          hint: 'Alleen bij koppelen. Begint met 0x; kopieer het in uw wallet-app onder de naam van uw rekening.' },
      ],
      zin: (w) => (w.soort === 'koppelen' ? 'Koppel deze wallet' : w.soort === 'ontkoppelen' ? 'Terug naar de botwallet' : 'Bekijk uw wallet'),
      naar(w) {
        if (w.soort === 'bekijken') return { commando: 'wallet' };
        if (w.soort === 'ontkoppelen') return { commando: 'wallet ontkoppel' };
        if (w.soort !== 'koppelen') throw new Error('soort');
        const adres = String(w.adres || '').trim();
        if (!/^0x[0-9a-fA-F]{40}$/.test(adres)) throw new Error('adres');
        return { commando: `wallet koppel ${adres}` };
      },
    },
    // kas: index.js voerKasUit (Kroketpunt 2). "kas" toont de verbondskas van uw verbond (alleen voor u), "kas doel <naam>"
    // kiest een van de vier beloningen; is het saldo al genoeg, dan wisselt de kas meteen in.
    {
      id: 'kas', titel: 'De verbondskas', icoon: '🔗', tab: 'ik', knop: 'Uitvoeren',
      sleutels: ['cmd:kas'],
      velden: [
        { naam: 'soort', soort: 'keuze', label: 'Wat wilt u?', waarde: 'bekijken', opties: [
          { waarde: 'bekijken', tekst: '👁️ De kas bekijken' }, { waarde: 'doel', tekst: '🎯 Het doel kiezen' }] },
        { naam: 'doel', soort: 'keuze', label: 'Het doel', optioneel: true, opties: [
          { waarde: 'verbondskanon', tekst: '💥 Verbondskanon (24)' }, { waarde: 'verbondseer', tekst: '🏅 Verbondseer (25)' },
          { waarde: 'verbondsschild', tekst: '🛡️ Verbondsschild (30)' }, { waarde: 'gouden_verbond', tekst: '👑 Gouden Verbond (60)' }] },
      ],
      zin: (w) => (w.soort === 'doel' ? 'Kies dit doel voor uw verbondskas' : 'Bekijk uw verbondskas'),
      naar(w) {
        if (w.soort === 'bekijken') return { commando: 'kas' };
        if (w.soort !== 'doel') throw new Error('soort');
        if (!['verbondskanon', 'verbondseer', 'verbondsschild', 'gouden_verbond'].includes(w.doel)) throw new Error('doel');
        return { commando: `kas doel ${w.doel}` };
      },
    },
    { id: 'streaks', titel: 'De vrijdagstreaks', icoon: '🔥', tab: 'ik', knop: 'Tonen in het kanaal', sleutels: ['cmd:streaks'], naar: () => ({ commando: 'streaks' }) },

    // uitbreken: index.js:7125, een poging om het ballingschap te verlaten (risico, eens per uur): een tik.
    { id: 'uitbreken', titel: 'Uitbreken', icoon: '⛓️', tab: 'ik', knop: 'Uitbreken', sleutels: ['cmd:uitbreken'], naar: () => ({ commando: 'uitbreken' }) },

    // aanmelden: index.js:6767 opent het intakevenster van de bot (magAanmelden); een lid kan dat niet meer. Alleen voor het vangnet.
    { id: 'aanmelden', titel: 'Aanmelden', icoon: '🪪', tab: 'ik', sectie: 'naslag', knop: 'Aanmelden', sleutels: ['cmd:aanmelden'], naar: () => ({ commando: 'aanmelden' }) },

    // ── Beheer: alleen de beheerder (de eigenaar, index.js:3699). De bot toetst op zijn gebruikers-id; ik ook (rollen.beheerder). ──
    // De sleutel is de vaste tekst van het register (lib/commandoregister.js, admin: true), want 'quiz' en 'missie' bestaan ook als eigen woord.
    // missie starten (index.js:7247), quiz starten (6818), quiz onthul (6825) en kroket-van-de-dag (6842) posten in het kanaal.
    // De stand noemt een commando bij zijn eerste woord (index.js appStand, perWoord): quiz bestaat alleen als beheerwoord, dus
    // staat het als cmd:quiz in de stand van de beheerder. Dat hoort bij quiz_starten (eindreview M1).
    { id: 'missie_starten', titel: 'Een stille missie starten', icoon: '🤫', tab: 'ik', sectie: 'beheer', knop: 'Missie starten', zichtbaar: BEHEERDER, sleutels: ['cmd:missie starten'], naar: () => ({ commando: 'missie starten' }) },
    { id: 'quiz_starten', titel: 'Een quiz starten', icoon: '🧠', tab: 'ik', sectie: 'beheer', knop: 'Quiz starten', zichtbaar: BEHEERDER, sleutels: ['cmd:quiz starten', 'cmd:quiz'], naar: () => ({ commando: 'quiz starten' }) },
    { id: 'quiz_onthul', titel: 'Het quizantwoord onthullen', icoon: '💡', tab: 'ik', sectie: 'beheer', knop: 'Onthullen', zichtbaar: BEHEERDER, sleutels: ['cmd:quiz onthul'], naar: () => ({ commando: 'quiz onthul' }) },
    { id: 'kroket_van_de_dag', titel: 'De Kroket van de Dag oproepen', icoon: '🥖', tab: 'ik', sectie: 'beheer', knop: 'Oproepen', zichtbaar: BEHEERDER, sleutels: ['cmd:kroket-van-de-dag'], naar: () => ({ commando: 'kroket-van-de-dag' }) },

    // rolwissel: index.js:6899, "rolwissel <naam> | <nieuwe rol>": de bot zoekt het eerste lid waarvan de bijnaam de naam bevat en kondigt het aan in het kanaal.
    // Een pijp in de rol zou de rest afkappen, dus die wordt een schuine streep.
    {
      id: 'rolwissel', titel: 'Een rol wisselen', icoon: '🔄', tab: 'ik', sectie: 'beheer', knop: 'Rol wisselen', zichtbaar: BEHEERDER,
      sleutels: ['cmd:rolwissel'],
      velden: [
        { naam: 'lid', soort: 'lid', label: 'Wie krijgt een nieuwe rol?' },
        { naam: 'rol', soort: 'tekst', label: 'De nieuwe rol', max: 100, hint: 'Bijvoorbeeld Frituurmeester.' },
      ],
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        const rol = eenRegel(w.rol).replace(/\s*\|\s*/g, ' / ');
        if (!rol) throw new Error('rol');
        return { commando: `rolwissel ${ctx.naam(w.lid)} | ${rol}` };
      },
    },

    // uitlichten: index.js:6847, "uitlichten <functie>" (FUNCTIES in lib/nieuwtjes.js): de Kroket God kondigt de functie aan in het kanaal.
    {
      id: 'uitlichten', titel: 'Een functie uitlichten', icoon: '🔦', tab: 'ik', sectie: 'beheer', knop: 'Aankondigen', zichtbaar: BEHEERDER,
      sleutels: ['cmd:uitlichten'],
      velden: [{ naam: 'functie', soort: 'keuze', label: 'Welke functie?', opties: [
        { waarde: 'gasten', tekst: '🚪 Gasten' }, { waarde: 'wapens', tekst: '🗡️ Wapens' }, { waarde: 'raadpleeg', tekst: '🔮 Raadpleeg' }] }],
      naar(w) {
        if (!['gasten', 'wapens', 'raadpleeg'].includes(w.functie)) throw new Error('functie');
        return { commando: `uitlichten ${w.functie}` };
      },
    },

    // onthoud (index.js:6866) schrijft een regel in de kennisbank, vergeet (index.js:6874) wist elke regel die de zoekterm bevat (zonder woord valt
    // "vergeet" bij de vrije tekst, dus leeg mag niet), kennisbank (index.js:6887) leest alleen en kan dus een toon zijn.
    {
      id: 'onthoud', titel: 'Iets onthouden', icoon: '📝', tab: 'ik', sectie: 'beheer', knop: 'Onthouden', zichtbaar: BEHEERDER,
      sleutels: ['cmd:onthoud'],
      velden: [{ naam: 'tekst', soort: 'tekst', label: 'Wat moet het archief onthouden?', max: 300 }],
      naar(w) {
        if (!heeft(w.tekst)) throw new Error('tekst');
        return { commando: `onthoud ${eenRegel(w.tekst)}` };
      },
    },
    {
      id: 'vergeet', titel: 'Iets vergeten', icoon: '🗑️', tab: 'ik', sectie: 'beheer', knop: 'Vergeten', zichtbaar: BEHEERDER,
      sleutels: ['cmd:vergeet'],
      velden: [{ naam: 'zoekterm', soort: 'tekst', label: 'Wat moet het archief vergeten?', max: 100, hint: 'Elke regel die dit woord bevat, wordt gewist.' }],
      naar(w) {
        if (!heeft(w.zoekterm)) throw new Error('zoekterm');
        return { commando: `vergeet ${eenRegel(w.zoekterm)}` };
      },
    },
    { id: 'kennisbank', titel: 'De kennisbank', icoon: '📚', tab: 'ik', sectie: 'beheer', zichtbaar: BEHEERDER, sleutels: ['cmd:kennisbank'], naar: () => ({ toon: 'kennisbank' }) },
  );

  // ── De vensters achter de menu's Het Rijk, Recht & Raad, Mijn status en Alle commando's (MENU_VENSTERS, index.js:20349). ──
  // Elk venster heeft knoppen of een andere vorm dan het commando met dezelfde naam (bijvoorbeeld de duelknoppen onder de ranglijst), dus
  // het zijn eigen definities naast de commando's hierboven. Menu's van Het Rijk en Recht & Raad horen bij tab rijk, Mijn status en Alle commando's
  // bij tab ik; sectie naslag: de tabs tonen die opties zelf (menuOpties), dus niet nog eens als rij.
  const MENU_VENSTER_DEFS = [
    ['home_menu_rijk', 'rijk', [['ranglijst', '📊', 'Ranglijst: het venster'], ['seizoen', '🗓️', 'Seizoen: het venster'], ['zegezaal', '🏛️', 'Zegezaal: het venster'],
      ['galerij', '🖼️', 'Galerij: het venster'], ['weefsel', '🕸️', 'Weefsel: het venster']]],
    ['home_menu_recht', 'rijk', [['bladzijde', '📄', 'Bladzijde: het venster'], ['wrok', '🪵', 'Wrok: het venster'], ['tribunaal', '⚖️', 'Tribunaal: het venster'],
      ['premie', '🎯', 'Premie: het venster'], ['verbonden', '🤝', 'Verbonden: het venster']]],
    ['home_menu_status', 'ik', [['actief', '✨', 'Actief op u: het venster'], ['sinds', '📬', 'Sinds uw laatste bezoek: het venster'], ['voorrechten', '📖', 'Voorrechten: het venster'],
      ['relikwieen', '🏆', 'Relikwieën: het venster'], ['titels', '👑', 'Titels: het venster']]],
    ['home_menu_commandos', 'ik', [['commandos', '📜', 'Alle commando\'s: het venster']]],
  ];
  for (const [menu, tab, opties] of MENU_VENSTER_DEFS) {
    for (const [optie, icoon, titel] of opties) {
      ACTIES.push({ id: `${optie}_naslag`, titel, icoon, tab, sectie: 'naslag', knop: 'Openen', sleutels: [`menu:${optie}`, `knop:naslag_${optie}`], naar: naarVenster(optie, menu) });
    }
  }

  const NIET_TELLEN = new Set(['knop:home_verversen']);

  function plekVan(sleutel, acties = ACTIES) {
    let voorvoegsel = null;
    for (const d of acties) {
      for (const s of d.sleutels || []) {
        if (s === sleutel) return d;
        if (!voorvoegsel && s.endsWith('*') && sleutel.startsWith(s.slice(0, -1))) voorvoegsel = d;
      }
    }
    return voorvoegsel;
  }

  // De sleutels van een stel Home-blokken: elke knop (knop:<action_id>) en elke optie van een menu van de Home
  // (home_menu_*, menu:<value>), op volgorde en zonder dubbele. Op homeElementen gebouwd, dus zoals de server telt: ook
  // de kaarten van een carousel (Home 2.0) en de blokken in een container. Spelen gebruikt dit voor de blokken van
  // "Ook vandaag" (spelen.js, getoondDoorVandaag).
  function sleutelsVanBlokken(blocks) {
    const uit = new Set();
    for (const { element: e } of homeElementen(blocks)) {
      if (e.type === 'button') uit.add(`knop:${e.action_id}`);
      else if (e.type === 'static_select' && String(e.action_id).startsWith('home_menu_')) {
        for (const o of optiesVan(e)) uit.add(`menu:${o.value}`);
      }
    }
    return [...uit];
  }

  // Alle sleutels die de bot nu kent: commando's uit de stand, knoppen en menu-opties uit de Home-blokken.
  function sleutelsVan(stand, homeBlocks) {
    const uit = new Set();
    for (const c of (stand && stand.commandos) || []) if (c && c.woord) uit.add(`cmd:${c.woord}`);
    for (const s of sleutelsVanBlokken(homeBlocks)) uit.add(s);
    for (const s of NIET_TELLEN) uit.delete(s);
    return [...uit];
  }

  // Alles zonder eigen definitie. getoond: sleutels die een ander deel van de app al toont (telt niet mee).
  function overig(stand, homeBlocks, { getoond = [], acties = ACTIES } = {}) {
    const skip = new Set(getoond);
    return sleutelsVan(stand, homeBlocks).filter((s) => !skip.has(s) && !plekVan(s, acties));
  }

  // Alle elementen met een action_id zoals de server ze telt (lib/appschermen.js, verzamel): de kaarten van een carousel
  // en de blokken in een container doen mee. Geeft [{ blockId, element }].
  function homeElementen(blocks, uit = []) {
    for (const b of Array.isArray(blocks) ? blocks : []) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'carousel') { homeElementen(b.elements, uit); continue; }
      if (b.type === 'container') { homeElementen(b.child_blocks, uit); continue; }
      for (const e of [b.accessory, b.elements, b.actions].flat()) {
        if (e && typeof e === 'object' && e.action_id) uit.push({ blockId: b.block_id, element: e });
      }
    }
    return uit;
  }

  // De vertaallaag (spec §6): van de uitkomst van naar() het verzoek, zoals Slack het zou sturen.
  //   { commando } → /kroketgod plus de tekst, via de commandoroute;
  //   { toon }     → hetzelfde, met toon: true (het actiescherm toont het antwoord ter plekke);
  //   { actie }    → de Home-knop met die action_id: block_id en (zonder eigen value) de value komen uit de Home, want
  //                  de server neemt alleen een knop aan die in de Home staat (schermen.magActie). Een eigen value kiest
  //                  de knop met die value. Staat hij er niet: { fout: 'niet_in_home' } (de Home is verlopen of anders).
  // { actie: { action_id, keuze } } op een keuzelijst (static_select) geeft selected_option, alleen als keuze een optie is.
  // Een keuzelijst zonder keuze, een knop met keuze, ander niet-knop-element, of iets anders: { fout: 'onbekend' }.
  function verzendVorm(uit, homeBlokken) {
    const commando = (tekst) => ({ pad: 'api/kanaal/commando', body: { tekst: `/kroketgod ${tekst}` } });
    if (uit && typeof uit.commando === 'string') return commando(uit.commando);
    if (uit && typeof uit.toon === 'string') return { ...commando(uit.toon), toon: true };
    const a = uit && uit.actie;
    if (!a || typeof a.action_id !== 'string') return { fout: 'onbekend' };
    const eigen = a.value != null;
    const daar = homeElementen(homeBlokken).filter(({ element: e }) => e.action_id === a.action_id);
    // Een keuzelijst wil selected_option, geen value (schermen.waardenOk): alleen met een keuze die een optie is.
    const lijstEl = daar.find(({ element: e }) => e.type === 'static_select');
    if (daar.some(({ element: e }) => e.type !== 'button' && e.type !== 'static_select')) return { fout: 'onbekend' };
    if (daar.length && (lijstEl || a.keuze != null)) {
      if (!lijstEl || daar.some(({ element: e }) => e.type !== 'static_select') || typeof a.keuze !== 'string' || a.value != null) return { fout: 'onbekend' };
      if (!optiesVan(lijstEl.element).some((o) => String(o.value) === a.keuze)) return { fout: 'onbekend' };
      const body = { action_id: a.action_id, selected_option: { value: a.keuze } };
      if (lijstEl.blockId != null) body.block_id = lijstEl.blockId;
      return { pad: 'api/actie', body: { schermId: 'home', action: body } };
    }
    // Home 2.0 (R23): geen keuzelijst, wel de knop naslag_<keuze> van die optie: die gaat.
    if (!daar.length && a.keuze != null && a.value == null && Object.hasOwn(MENUS, a.action_id) && MENUS[a.action_id].includes(a.keuze)) {
      const knop = naslagKnoppen(homeBlokken).find((k) => k.id === `naslag_${a.keuze}`);
      if (!knop) return { fout: 'niet_in_home' };
      const action = { action_id: knop.id };
      if (knop.blockId != null) action.block_id = knop.blockId;
      return { pad: 'api/actie', body: { schermId: 'home', action } };
    }
    const plek = daar.find(({ element: e }) => !eigen || String(e.value == null ? '' : e.value) === String(a.value));
    if (!plek) return { fout: 'niet_in_home' };
    const action = { action_id: a.action_id };
    const value = eigen ? a.value : plek.element.value;
    if (value != null) action.value = String(value);
    if (plek.blockId != null) action.block_id = plek.blockId;
    return { pad: 'api/actie', body: { schermId: 'home', action } };
  }

  // De vijf menu's van de Home (spiegel van MENU_VENSTERS, index.js:20349; een test in lib/appacties.test.js leest index.js en
  // laat een verschil de suite breken). Home 2.0 (R23) heeft geen keuzelijsten: elke optie is daar een sectie met de knop
  // naslag_<optie>. Zonder keuzelijst vallen menuOpties en verzendVorm daarop terug.
  const MENUS = {
    home_menu_spel: ['casino', 'veiling', 'bingokaart', 'kvdd', 'gasten', 'winkel'],
    home_menu_recht: ['bladzijde', 'wrok', 'tribunaal', 'premie', 'verbonden'],
    home_menu_status: ['actief', 'sinds', 'voorrechten', 'relikwieen', 'titels'],
    home_menu_rijk: ['ranglijst', 'seizoen', 'zegezaal', 'galerij', 'weefsel'],
    home_menu_commandos: ['commandos'],
  };

  // De naslagknoppen van Home 2.0: { id: 'naslag_x', blockId, tekst } uit secties met zo'n knop als accessory (ook in containers).
  function naslagKnoppen(blocks, uit = []) {
    for (const b of Array.isArray(blocks) ? blocks : []) {
      if (!b || typeof b !== 'object') continue;
      if (Array.isArray(b.child_blocks)) naslagKnoppen(b.child_blocks, uit);
      const e = b.accessory;
      if (e && e.type === 'button' && /^naslag_/.test(String(e.action_id || ''))) {
        const t = b.text && typeof b.text === 'object' ? String(b.text.text || '') : '';
        uit.push({ id: String(e.action_id), blockId: b.block_id, tekst: t.replace(/[*_~`]/g, '').trim() });
      }
    }
    return uit;
  }

  const optiesVan = (e) => [...(e.options || []), ...(e.option_groups || []).flatMap((g) => g.options || [])].filter((o) => o && o.value != null);
  const platTekst = (t) => (t && typeof t === 'object' ? String(t.text || '') : String(t == null ? '' : t));

  // De opties van de keuzelijst met die action_id in de Home: [{ value, tekst }] (tekst = de gewone tekst van de optie).
  function menuOpties(homeBlokken, actionId) {
    const plek = homeElementen(homeBlokken).find(({ element: e }) => e.type === 'static_select' && e.action_id === actionId);
    if (plek) return optiesVan(plek.element).map((o) => ({ value: String(o.value), tekst: platTekst(o.text) || String(o.value) }));
    // Home 2.0: de opties van het menu waarvan de knop naslag_<optie> in de Home staat.
    const knoppen = naslagKnoppen(homeBlokken);
    return (MENUS[actionId] || []).map((v) => {
      const k = knoppen.find((x) => x.id === `naslag_${v}`);
      return k ? { value: v, tekst: k.tekst || v } : null;
    }).filter(Boolean);
  }

  // De tekst op de grote knop van een scherm: knopTekst(ctx, home) van de definitie als die iets geeft, anders knop, anders de titel.
  function knopTekst(def, ctx, homeBlokken) {
    let t = '';
    if (typeof def.knopTekst === 'function') { try { t = String(def.knopTekst(ctx, homeBlokken) || '').trim(); } catch (e) { t = ''; } }
    return t || def.knop || def.titel || 'Verstuur';
  }

  const api = { ACTIES, MENUS, knopTekst, plekVan, sleutelsVan, sleutelsVanBlokken, overig, verzendVorm, homeElementen, menuOpties };
  if (typeof window === 'undefined') { module.exports = api; return; }
  window.Acties = api;
})();
