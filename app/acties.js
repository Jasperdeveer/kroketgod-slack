// De Tempel 2.0: het register van schermen (één definitie per commando of Home-knop) en het vangnet dat laat zien wat
// nog geen eigen scherm heeft. De definities van Vandaag (Taak 12) en Spelen (Taak 13) staan hieronder; Het Rijk en Ik komen in Taak 14.
// Een definitie: { id, titel, icoon, tab, sectie, sleutels: ['cmd:duel', 'knop:open_duel', 'menu:casino'], velden: [...],
//   naar(waarden, ctx) → { commando } | { actie: { action_id, value? } } | { toon }, zichtbaar?(stand) }.
//   ctx (actiescherm.js, maakCtx): { naam(id) → de bijnaam, stand }. naar mag gooien (bijv. Error('reden')): de knop
//   blijft dan uit.
// Een sleutel mag op * eindigen: voorvoegsel ('knop:claim_*'). Een exacte sleutel wint van een voorvoegsel.
// Optioneel in een definitie: knop (de tekst op de grote knop, anders de titel); knopTekst(ctx, homeBlokken) → de tekst op de grote
//   knop als die van de aangetikte knop afhangt (wint van knop; leeg of gooit: knop of titel); ook: [{ tab, sectie }]: de definitie
//   telt daarnaast als kaart in die sectie van die tab (Spelen toont gunnen ook bij Handel); sleutels blijven uniek. Optioneel in een veld: label (de kop en
// de toegankelijke naam, anders de titel), optioneel: true (mag leeg), en per soort: lid weergave: 'kaarten' en metZelf;
// getal min, max, waarde, uitleg; keuze opties; tekst hint en max. verzendVorm maakt van de uitkomst het verzoek.
// Draait in de browser (window.Acties) en in Node (module.exports).
'use strict';

(function () {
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
      naar(w, ctx) {
        if (!w.lid) throw new Error('lid');
        return { commando: `gun ${ctx.naam(w.lid)}` };
      },
    },

    // opdrachten (index.js:8262), verhoor (index.js:8324) en missie (index.js:7212): alleen lezen, dus het antwoord staat
    // meteen op het scherm.
    { id: 'opdrachten', titel: 'Uw opdrachten', icoon: '📜', tab: 'vandaag', sleutels: ['cmd:opdrachten'], naar: () => ({ toon: 'opdrachten' }) },
    { id: 'verhoor', titel: 'Het Verhoor', icoon: '🕯️', tab: 'vandaag', sleutels: ['cmd:verhoor'], naar: () => ({ toon: 'verhoor' }) },
    { id: 'missie', titel: 'Stille Missie', icoon: '🤫', tab: 'vandaag', sleutels: ['cmd:missie'], naar: () => ({ toon: 'missie' }) },

    // bede: index.js:8557, "bede <punt|vloek|vrede>" (BEDEN, index.js:13878). open_bede (modal_bede) roept legBede aan met
    // dezelfde keuze.
    {
      id: 'bede', titel: 'De bede', icoon: '🕳️', tab: 'vandaag', knop: 'Bede leggen',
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
  const naarVenster = (optie) => (w, ctx) => {
    const k = ctx && ctx.knop;
    return k && k.action_id === `naslag_${optie}`
      ? { actie: { action_id: k.action_id } }
      : { actie: { action_id: 'home_menu_spel', keuze: optie } };
  };

  ACTIES.push(
    // ── Strijd ──
    // duel: index.js:7635, "duel <naam>" naar voerDuel. open_duel (bouwDuelModal, index.js:21373) roept met zijn submit
    // (index.js:21635) dezelfde voerDuel aan; het wapen in dat venster kleurt alleen het verhaal, het bepaalt de winnaar niet.
    {
      id: 'duel', titel: 'Heilig frituurduel', icoon: '⚔️', tab: 'spelen', sectie: 'strijd', knop: 'Uitdagen',
      sleutels: ['cmd:duel', 'knop:open_duel'],
      velden: [{ naam: 'tegen', soort: 'lid', label: 'Uw tegenstander', weergave: 'kaarten' }],
      naar(w, ctx) {
        if (!w.tegen) throw new Error('tegen');
        return { commando: `duel ${ctx.naam(w.tegen)}` };
      },
    },

    // roof: index.js:7649, "roof <naam>" naar voerRoof (zonder naam alleen de uitleg). open_roof (index.js:21346) en modal_roof (index.js:21736) gebruiken voerRoof.
    {
      id: 'roof', titel: 'De Grote Kroketroof', icoon: '🥷', tab: 'spelen', sectie: 'strijd', knop: 'Beroven',
      sleutels: ['cmd:roof', 'knop:open_roof'],
      velden: [{ naam: 'doelwit', soort: 'lid', label: 'Wie berooft u?', weergave: 'kaarten' }],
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
      velden: [{ naam: 'soort', soort: 'keuze', label: 'Hoe valt u aan?', waarde: 'gewoon', opties: [
        { waarde: 'gewoon', tekst: '🗡️ Een gewone aanval' }, { waarde: 'offer', tekst: '🕯️ Met een offer (1 punt)' }] }],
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
      velden: [{ naam: 'aantal', soort: 'getal', label: 'Hoeveel kroketpunten offert u?' }],
      naar: (w) => ({ commando: `offer ${getalTekst(w.aantal, 'aantal')}` }),
    },

    // gok: index.js:7949, "gok krokant" of "gok slap" naar plaatsKroketGok. open_gok (index.js:21759) opent modal_gok, dat plaatsKroketGok aanroept (index.js:21792).
    {
      id: 'gok', titel: 'Gok op de Kroket van de Dag', icoon: '🥖', tab: 'spelen', sectie: 'geluk', knop: 'Gokken',
      sleutels: ['cmd:gok', 'knop:open_gok'],
      velden: [{ naam: 'keuze', soort: 'keuze', label: 'Hoe wordt het oordeel?', opties: [
        { waarde: 'krokant', tekst: '🥖 Krokant' }, { waarde: 'slap', tekst: '💀 Slap korstje' }] }],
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

  // Alle sleutels die de bot nu kent: commando's uit de stand, knoppen en menu-opties uit de Home-blokken.
  function sleutelsVan(stand, homeBlocks) {
    const uit = new Set();
    for (const c of (stand && stand.commandos) || []) if (c && c.woord) uit.add(`cmd:${c.woord}`);
    const optie = (o) => { if (o && o.value != null) uit.add(`menu:${o.value}`); };
    const loop = (lijst) => {
      for (const b of lijst || []) {
        if (!b || typeof b !== 'object') continue;
        for (const e of [...(b.elements || []), ...(b.accessory ? [b.accessory] : [])]) {
          if (!e || typeof e !== 'object') continue;
          if (e.type === 'button' && e.action_id) uit.add(`knop:${e.action_id}`);
          if (e.type === 'static_select' && String(e.action_id || '').startsWith('home_menu_')) {
            (e.options || []).forEach(optie);
            for (const g of e.option_groups || []) (g.options || []).forEach(optie);
          }
          if (Array.isArray(e.child_blocks)) loop(e.child_blocks);
        }
        loop(b.child_blocks);
      }
    };
    loop(homeBlocks);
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

  const api = { ACTIES, MENUS, knopTekst, plekVan, sleutelsVan, overig, verzendVorm, homeElementen, menuOpties };
  if (typeof window === 'undefined') { module.exports = api; return; }
  window.Acties = api;
})();
