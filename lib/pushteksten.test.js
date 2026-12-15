// Tests voor de teksten van de pushmeldingen (lib/pushteksten.js). Run: `npm test`.
// Alleen de seedleden (Alfa..Foxtrot); de toevalsbron staat vast.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pushTekst, GEVALLEN, FLUISTER, MAX_TEKST } = require('./pushteksten.js');
const { redenTekst } = require('./muntoverboeking.js');

// Een vaste toevalsbron: geeft de waarden in volgorde, daarna steeds de laatste.
const vast = (...w) => { let i = 0; return () => w[Math.min(i++, w.length - 1)]; };
// Alle varianten van één geval: kies de eerste, de tweede, ... (een kans net boven k/n).
function alleVarianten(soort, geval, gegevens) {
  const n = GEVALLEN[soort][geval];
  return Array.from({ length: n }, (_, k) => pushTekst(soort, geval, gegevens, () => (k + 0.5) / n));
}

const VOORBEELD = {
  fluister: {},
  eer: { gewoon: { van: 'Alfa', reden: 'redde de frituur van de ondergang', punten: 3 } },
  aanval: {
    roof_gelukt: { dader: 'Alfa', buit: 4 },
    roof_mislukt: { dader: 'Alfa', boete: 2 },
    duel_verloren: { uitdager: 'Alfa', inzet: 1 },
    duel_talisman: { uitdager: 'Alfa' },
    duel_gewonnen: { uitdager: 'Alfa', inzet: 2 },
    gele_kaart: { minuten: 30 },
    tribunaal: { uren: 24 },
  },
  troon: { gestoten: { nieuwe: 'Charlie', verloren: 3 } },
  ingehaald: { gewoon: { wie: 'Charlie', plaats: 3 }, meer: { wie: 'Charlie', meer: 2, plaats: 4 } },
  titel: { titel: { titel: 'Duelkampioen' }, rang: { rang: 'Frituurridder' } },
  seintje: { gewoon: { titel: 'Het stembord', tekst: 'Wijs aan wie u verdenkt.', minuten: 45 } },
  moment: { weekvijand_nieuw: { naam: 'De Airfryer-Kroket' }, weekvijand_verslagen: { naam: 'De Airfryer-Kroket' }, gouden_kroket: {}, onthulling: {} },
  winst: { zakgeld: { punten: 5 }, loterij: { pot: 12 }, vetpot: { punten: 9 } },
  weekvijand: { terugslag: { vijand: 'De Airfryer-Kroket' } },
  munt: {
    'munt-ontvangen': { van: 'Bravo', bedrag: 5 },
    'munt-teruggedraaid': { reden: redenTekst('daggrens', { bedrag: 3, vandaag: 9 }) },
    'munt-doel': { wie: 'Bravo', beloning: 'Verbondsschild', prijs: 30 },
    'munt-beloning': { beloning: 'Verbondsschild', prijs: 30 },
    'munt-testeth': {},
  },
};

test('pushteksten: elke soort heeft minstens 2 varianten (elk geval 1 tot 3), met een emoji vooraan en hoogstens 180 tekens', () => {
  assert.equal(MAX_TEKST, 180);
  for (const [soort, gevallen] of Object.entries(GEVALLEN)) {
    for (const [geval, n] of Object.entries(gevallen)) {
      const gegevens = VOORBEELD[soort]?.[geval] || {};
      assert.ok(n >= 1 && n <= 3, `${soort}/${geval}: ${n} varianten`);
      const teksten = alleVarianten(soort, geval, gegevens);
      assert.equal(new Set(teksten).size, n, `${soort}/${geval}: elke variant is anders`);
      for (const t of teksten) {
        assert.ok(t.length <= MAX_TEKST, `${soort}/${geval} te lang: ${t}`);
        assert.match(t, /^\p{Extended_Pictographic}/u, `${soort}/${geval} begint met een emoji: ${t}`);
        assert.doesNotMatch(t, /undefined|null|NaN|\[object/, `${soort}/${geval}: ${t}`);
      }
    }
    const varianten = Object.values(gevallen).reduce((a, b) => a + b, 0);
    assert.ok(varianten >= 2, `${soort} heeft minstens twee varianten`);
  }
  // De soorten van de server, behalve persoonlijk (die is altijd de vaste neutrale tekst, lib/apppush.js).
  assert.deepEqual(Object.keys(GEVALLEN).sort(),
    ['aanval', 'eer', 'fluister', 'ingehaald', 'moment', 'munt', 'seintje', 'titel', 'troon', 'weekvijand', 'winst']);
});

test('pushteksten: de toevalsbron kiest de variant; zonder kans de eerste', () => {
  const g = VOORBEELD.winst.zakgeld;
  const a = pushTekst('winst', 'zakgeld', g, vast(0));
  const b = pushTekst('winst', 'zakgeld', g, vast(0.99));
  assert.notEqual(a, b);
  assert.equal(pushTekst('winst', 'zakgeld', g, vast(0)), a, 'dezelfde kans, dezelfde tekst');
  // Een kapotte toevalsbron (NaN, 1, negatief) valt binnen de lijst.
  for (const k of [Number.NaN, 1, -0.5, 7]) assert.ok(alleVarianten('winst', 'zakgeld', g).includes(pushTekst('winst', 'zakgeld', g, () => k)), String(k));
  // De teksten zelf: de getallen en namen staan erin.
  assert.ok(alleVarianten('winst', 'zakgeld', g).every((t) => t.includes('5')));
  assert.ok(alleVarianten('aanval', 'roof_gelukt', VOORBEELD.aanval.roof_gelukt).every((t) => t.includes('Alfa') && t.includes('4')));
  assert.ok(alleVarianten('ingehaald', 'gewoon', VOORBEELD.ingehaald.gewoon).every((t) => t.includes('Charlie') && t.includes('#3')));
  assert.ok(alleVarianten('ingehaald', 'gewoon', VOORBEELD.ingehaald.gewoon).includes('📉 Charlie is u voorbij; u staat nu #3.'));
});

test('pushteksten: onbekende soort of geval geeft null, nooit een fout', () => {
  assert.equal(pushTekst('reclame', 'gewoon', {}), null);
  assert.equal(pushTekst('aanval', 'kietelen', {}), null);
  assert.equal(pushTekst('persoonlijk', 'gewoon', {}), null);
  assert.equal(pushTekst('aanval', '__proto__', {}), null);
  assert.equal(pushTekst('constructor', 'gewoon', {}), null);
});

test('pushteksten: fluister is neutraal, zonder afzender en zonder inhoud', () => {
  assert.ok(FLUISTER.length >= 2 && FLUISTER.length <= 3);
  const geheim = { van: 'Alfa', tekst: 'het wachtwoord is kroket', anoniem: true, aan: 'Bravo' };
  for (const t of alleVarianten('fluister', 'gewoon', geheim)) {
    assert.ok(FLUISTER.includes(t), t);
    for (const woord of ['Alfa', 'Bravo', 'wachtwoord', 'kroket is', 'anoniem']) assert.ok(!t.includes(woord), `${woord} in ${t}`);
  }
});

test('pushteksten: gele kaart en tribunaal noemen nooit de indiener, ook niet als hij wordt meegegeven', () => {
  for (const geval of ['gele_kaart', 'tribunaal']) {
    const gegevens = { ...VOORBEELD.aanval[geval], indiener: 'Delta', aanklager: 'Delta', van: 'Delta', dader: 'Delta', door: 'Delta', reden: 'Delta weet waarom' };
    for (const t of alleVarianten('aanval', geval, gegevens)) assert.ok(!t.includes('Delta'), `${geval}: ${t}`);
  }
});

test('pushteksten: de onthulling noemt nooit een naam, en zegt "De onthulling is daar. Kom kijken."', () => {
  const gegevens = { verrader: 'Echo', naam: 'Echo', wie: 'Echo', ontmaskerd: true, doel: 'vijand-ontsnapt' };
  const teksten = alleVarianten('moment', 'onthulling', gegevens);
  for (const t of teksten) {
    assert.ok(!t.includes('Echo'), t);
    assert.match(t, /De onthulling is daar\. Kom kijken\.$/);
    for (const woord of ['verrader', 'Rotte', 'ontmaskerd', 'ontsnapt']) assert.ok(!t.toLowerCase().includes(woord.toLowerCase()), `${woord} in ${t}`);
  }
});

test('pushteksten: een lange reden wordt ingekort (op een heel teken), en de tekst blijft binnen 180', () => {
  const reden = `${'Hij bakte de kroket precies goed, '.repeat(10)}en toen nog een 🥐 erbij`;
  for (const t of alleVarianten('eer', 'gewoon', { van: 'Alfa', reden, punten: 5 })) {
    assert.ok(t.length <= MAX_TEKST, `${t.length}: ${t}`);
    assert.ok(t.includes('Alfa'), t);
    assert.ok(t.includes('…'), t);
    assert.ok(t.includes('Hij bakte de kroket'), t);
    assert.doesNotMatch(t, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, 'geen half emoji');
  }
  // Ook een lange tekst van een seintje en een absurd lange naam.
  const s = pushTekst('seintje', 'gewoon', { titel: 'Een gast neemt afscheid', tekst: 'x'.repeat(400), minuten: 12 }, vast(0));
  assert.ok(s.length <= MAX_TEKST && s.includes('…'), s);
  const n = pushTekst('troon', 'gestoten', { nieuwe: 'K'.repeat(300), verloren: 3 }, vast(0));
  assert.ok(n.length <= MAX_TEKST, n);
});

test('pushteksten: opmaak, regeleinden en Slack-codes worden platte tekst', () => {
  const t = pushTekst('seintje', 'gewoon', { titel: '*Grote Veiling*', tekst: '_Hoogste bod_ *3*\ndoor <@UB|bravo> en <https://x.nl|een link>', minuten: 30 }, vast(0));
  assert.doesNotMatch(t, /[*_\n]|<|>/, t);
  assert.match(t, /Grote Veiling/);
  assert.match(t, /een link/);
  // De eer: een reden met regeleinden en sterretjes.
  const e = pushTekst('eer', 'gewoon', { van: 'Alfa', reden: 'regel 1\n\n*regel 2*', punten: 0 }, vast(0));
  assert.doesNotMatch(e, /\n|\*/, e);
  assert.match(e, /regel 1 regel 2/);
});

test('pushteksten: Slack-entiteiten worden weer gewone tekens (&amp; als laatste), na het weghalen van de codes', () => {
  const r = (reden) => pushTekst('eer', 'gewoon', { van: 'Alfa', reden, punten: 2 }, vast(0));
  assert.match(r('saus &amp; friet'), /saus & friet/);
  assert.doesNotMatch(r('saus &amp; friet'), /&amp;/);
  assert.match(r('meer &lt;3 dan &gt; ooit'), /meer <3 dan > ooit/);
  assert.match(r('een letterlijke &amp;lt; blijft'), /een letterlijke &lt; blijft/);
  // Een code wordt eerst weggehaald; een gecodeerde punthaak maakt er achteraf geen nieuwe code van.
  assert.match(r('<@UB|bravo> &amp; &lt;@UC&gt;'), /bravo & <@UC>/);
  const s = pushTekst('seintje', 'gewoon', { titel: 'Saus &amp; Friet', tekst: 'Kies &lt;1&gt;', minuten: 5 }, vast(0));
  assert.match(s, /Saus & Friet/);
  assert.match(s, /Kies <1>/);
});

test('pushteksten: punten in het enkelvoud en meervoud; nul punten bij eer', () => {
  const een = alleVarianten('aanval', 'roof_mislukt', { dader: 'Alfa', boete: 1 });
  assert.ok(een.every((t) => !/1 kroketpunten/.test(t)), een.join(' | '));
  const nul = alleVarianten('eer', 'gewoon', { van: 'Alfa', reden: 'was er gewoon', punten: 0 });
  assert.ok(nul.every((t) => !/\+0/.test(t)), nul.join(' | '));
});

// ── Kroketpunt (KROK), de twaalfde soort ──
test('pushteksten munt: elk geval met 1 en met 2 kroketpunten, enkelvoud en meervoud kloppen', () => {
  const met = (n) => ({
    'munt-ontvangen': { van: 'Bravo', bedrag: n },
    'munt-teruggedraaid': { reden: redenTekst('geen-bondgenoot', { bedrag: n }) },
    'munt-doel': { wie: 'Bravo', beloning: 'Verbondseer', prijs: n },
    'munt-beloning': { beloning: 'Verbondseer', prijs: n },
  });
  for (const n of [1, 2]) {
    for (const [geval, gegevens] of Object.entries(met(n))) {
      for (const t of alleVarianten('munt', geval, gegevens)) {
        assert.ok(t.length <= MAX_TEKST, `${geval} te lang: ${t}`);
        assert.ok(t.includes(n === 1 ? '1 kroketpunt' : '2 kroketpunten'), `${geval} met ${n}: ${t}`);
        assert.doesNotMatch(t, n === 1 ? /\b1 kroketpunten\b/ : /\b2 kroketpunt\b/, `${geval} met ${n}: ${t}`);
        assert.doesNotMatch(t, /\b(je|jouw|jij|gas|tokens?|coins?)\b/i, `${geval}: ${t}`);
      }
    }
  }
  for (const t of alleVarianten('munt', 'munt-testeth', {})) assert.match(t, /test-ETH/, t);
});

test('pushteksten munt: de teksten uit de brief, de naam van de afzender, en een teruggedraaide overboeking met haar reden', () => {
  assert.equal(pushTekst('munt', 'munt-ontvangen', { van: 'Bitterbal', bedrag: 5 }, vast(0)), '🪙 U kreeg 5 kroketpunten van Bitterbal.');
  assert.equal(pushTekst('munt', 'munt-testeth', {}, vast(0)), '🪙 De Kroket God stuurde u test-ETH. U kunt nu overboeken.');
  for (const t of alleVarianten('munt', 'munt-ontvangen', { van: 'Bravo', bedrag: 3 })) assert.ok(t.includes('Bravo') && t.includes('3 kroketpunten'), t);
  // De reden staat in de push; is hij te lang, dan wordt hij ingekort (de kaart toont hem helemaal).
  for (const reden of ['geen-bondgenoot', 'daggrens', 'te-weinig', 'te-vroeg', 'pauze', 'verbannen', 'uit']) {
    const volledig = redenTekst(reden, { bedrag: 2, vandaag: 9, score: 1 });
    const t = pushTekst('munt', 'munt-teruggedraaid', { reden: volledig }, vast(0));
    assert.ok(t.length <= MAX_TEKST, t);
    assert.ok(t.includes(volledig.slice(0, 60)), `${reden}: ${t}`);
    assert.ok(t.includes('telt niet'), t);
  }
  // Wat de aanroeper er verder in stopt (een adres, een hash), komt er niet uit.
  const geheim = { van: 'Bravo', bedrag: 2, adres: '0x52908400098527886e0f7030069857d2e4169ee7', txHash: '0xabc' };
  for (const geval of Object.keys(GEVALLEN.munt)) {
    for (const t of alleVarianten('munt', geval, geheim)) assert.ok(!/0x/.test(t), `${geval}: ${t}`);
  }
});
