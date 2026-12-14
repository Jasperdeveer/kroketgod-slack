// Tests voor fluisteren via de Kroket God (lib/fluister.js): lezen wie en wat, ontsmetten voor Slack, de zinnen, de
// daglimiet en de opslag zonder tekst. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const F = require('./fluister.js');
const { DAGLIMIETEN } = require('./limieten.js');

const LEDEN = {
  UA: { naam: 'Alfa', bijnaam: 'Alfa', voornaam: 'alfa' },
  UB: { naam: 'Bravo', bijnaam: 'Bravo', voornaam: 'bravo' },
  UC: { naam: 'Charlie Zwaardvis', bijnaam: 'Mr. Frikandello', voornaam: 'charlie' },
  UD: { naam: 'Delta', bijnaam: 'De Grote Bal', voornaam: 'delta' },
  UE: { naam: 'Echo', bijnaam: 'De Grote', voornaam: 'echo' },
  UF: { naam: 'Foxtrot Een', bijnaam: 'Foxje', voornaam: 'fox' },
  UG: { naam: 'Golf', bijnaam: 'Golfje', voornaam: 'fox' },
};
const lees = (tekst, afzender = 'UA') => F.leesFluister(tekst, { leden: LEDEN, afzender, botId: 'UBOT' });
const VANDAAG = '2026-12-14';

// ── Lezen: wie en wat ──

test('een mention is exact, ook met een naam erachter', () => {
  assert.deepEqual(lees('fluister <@UB> val de groene kroket aan!'), { ok: true, anoniem: false, aan: 'UB', tekst: 'val de groene kroket aan!' });
  assert.deepEqual(lees('fluister <@UB|bravo> yo'), { ok: true, anoniem: false, aan: 'UB', tekst: 'yo' });
  // De mention gaat voor: ook als de tekst met een ledennaam begint.
  assert.deepEqual(lees('fluister <@UC> Bravo is het'), { ok: true, anoniem: false, aan: 'UC', tekst: 'Bravo is het' });
});

test('een bijnaam, voornaam of volledige naam, met of zonder @', () => {
  assert.equal(lees('fluister Bravo hoi').aan, 'UB');
  assert.equal(lees('fluister @bravo hoi').aan, 'UB');
  assert.equal(lees('fluister charlie hoi').aan, 'UC');
  assert.equal(lees('fluister Charlie Zwaardvis hoi').aan, 'UC');
  assert.deepEqual(lees('fluister Mr. Frikandello kom je ook?'), { ok: true, anoniem: false, aan: 'UC', tekst: 'kom je ook?' });
  assert.equal(lees('fluister De Grote rolt').aan, 'UE');
});

test('past het begin op twee leden ("De Grote" en "De Grote Bal"), dan is het dubbelzinnig: liever geweigerd dan bij de verkeerde', () => {
  // Het Home-formulier stuurt een bijnaam; "De Grote" + "Bal rolt" mag niet bij "De Grote Bal" landen.
  assert.deepEqual(lees('fluister De Grote Bal rolt'), { ok: false, reden: 'dubbelzinnig' });
  assert.deepEqual(lees('fluister <@UD> Bal rolt').aan, 'UD');
});

test('één woord uit een bijnaam is geen naam (een privébericht mag niet bij de verkeerde landen)', () => {
  assert.deepEqual(lees('fluister Frikandello hoi'), { ok: false, reden: 'onbekend' });
  assert.deepEqual(lees('fluister Mr. hoi'), { ok: false, reden: 'onbekend' });
});

test('een naam die op twee leden past, is dubbelzinnig', () => {
  assert.deepEqual(lees('fluister fox hoi'), { ok: false, reden: 'dubbelzinnig' });
  assert.equal(lees('fluister Foxje hoi').aan, 'UF');
});

test('anoniem staat vóór het lid', () => {
  assert.deepEqual(lees('fluister anoniem <@UB> ik weet wat u deed'), { ok: true, anoniem: true, aan: 'UB', tekst: 'ik weet wat u deed' });
  assert.deepEqual(lees('Fluister ANONIEM Bravo psst'), { ok: true, anoniem: true, aan: 'UB', tekst: 'psst' });
});

test('anoniem direct na het lid telt ook: een vergissing mag de afzender niet verraden', () => {
  assert.deepEqual(lees('fluister <@UB> anoniem yo val aan'), { ok: true, anoniem: true, aan: 'UB', tekst: 'yo val aan' });
  assert.deepEqual(lees('fluister Bravo ANONIEM psst'), { ok: true, anoniem: true, aan: 'UB', tekst: 'psst' });
  assert.deepEqual(lees('fluister anoniem <@UB> anoniem psst'), { ok: true, anoniem: true, aan: 'UB', tekst: 'psst' });
  assert.deepEqual(lees('fluister <@UB> anoniem'), { ok: false, reden: 'geen_tekst', aan: 'UB' });
  // Verderop in de tekst is het gewoon een woord.
  assert.deepEqual(lees('fluister <@UB> ik blijf anoniem'), { ok: true, anoniem: false, aan: 'UB', tekst: 'ik blijf anoniem' });
  assert.deepEqual(lees('fluister <@UB> anoniemer kan niet'), { ok: true, anoniem: false, aan: 'UB', tekst: 'anoniemer kan niet' });
});

test('Slack-opmaak in de tekst komt leesbaar aan: @naam, #kanaal en de link zelf, nooit een echte roep', () => {
  const t = (x) => lees(`fluister <@UB> ${x}`).tekst;
  assert.equal(t('kijk <@UC|charlie> en <@UD>'), 'kijk @charlie en @De Grote Bal');
  assert.equal(t('<@UZZZ> weet het'), '@iemand weet het');
  assert.equal(t('<!channel> <!here|here> <!everyone>'), '@channel @here @everyone');
  assert.equal(t('<!subteam^S1|@frituur> kom'), '@frituur kom');
  assert.equal(t('in <#C1|algemeen> en <#C2>'), 'in #algemeen en #kanaal');
  assert.equal(t('zie <https://x.nl>'), 'zie https://x.nl');
  assert.equal(t('zie <https://x.nl|de site>'), 'zie de site (https://x.nl)');
  assert.equal(t('mail <mailto:a@b.nl|a@b.nl>'), 'mail a@b.nl');
  // Wat de afzender zelf als &lt; typte, blijft letterlijk; onbekende haakjes ook.
  assert.equal(t('&lt;@UC&gt; is letterlijk'), '<@UC> is letterlijk');
  assert.equal(t('<b>vet</b>'), '<b>vet</b>');
  // En de ontvanger krijgt het ontsnapt: geen roep, geen mention.
  const zin = F.zinVoorOntvanger({ anoniem: false, van: 'Alfa', tekst: t('<!channel> nu') });
  assert.ok(zin.includes('“@channel nu”') && !zin.includes('<!'), zin);
});

test('wie, aan wie en wat ontbreekt: een reden', () => {
  assert.deepEqual(lees('fluister'), { ok: false, reden: 'leeg' });
  assert.deepEqual(lees('fluister   '), { ok: false, reden: 'leeg' });
  assert.deepEqual(lees('fluister anoniem'), { ok: false, reden: 'leeg' });
  assert.deepEqual(lees('fluister <@UB>'), { ok: false, reden: 'geen_tekst', aan: 'UB' });
  assert.deepEqual(lees('fluister Bravo    '), { ok: false, reden: 'geen_tekst', aan: 'UB' });
  assert.deepEqual(lees('fluister <@UB> \u0007\u200e '), { ok: false, reden: 'geen_tekst', aan: 'UB' });
  assert.deepEqual(lees('fluister Niemand hoi'), { ok: false, reden: 'onbekend' });
  assert.deepEqual(lees('fluister <@UZZZ> hoi'), { ok: false, reden: 'onbekend' });
  assert.deepEqual(lees('iets anders'), { ok: false, reden: 'leeg' });
});

test('niet aan uzelf en niet aan de bot', () => {
  assert.deepEqual(lees('fluister <@UA> hoi'), { ok: false, reden: 'zelf' });
  assert.deepEqual(lees('fluister Alfa hoi'), { ok: false, reden: 'zelf' });
  assert.deepEqual(lees('fluister <@UBOT> hoi'), { ok: false, reden: 'bot' });
  // Een afzender die geen lid is, mag niet (een buitenstaander of gast).
  assert.deepEqual(lees('fluister <@UB> hoi', 'UQ'), { ok: false, reden: 'geen_lid' });
});

test('te lang: geweigerd met de lengte, niet afgekapt; precies 280 mag', () => {
  const precies = 'k'.repeat(F.MAX_TEKENS);
  assert.deepEqual(lees(`fluister <@UB> ${precies}`), { ok: true, anoniem: false, aan: 'UB', tekst: precies });
  assert.deepEqual(lees(`fluister <@UB> ${precies}k`), { ok: false, reden: 'te_lang', aan: 'UB', lengte: F.MAX_TEKENS + 1 });
  // Tekens, geen UTF-16-eenheden: 280 emoji passen.
  const emoji = '🥖'.repeat(F.MAX_TEKENS);
  assert.equal(lees(`fluister <@UB> ${emoji}`).ok, true);
});

test('de tekst blijft woordelijk: dubbele spaties en hoofdletters blijven staan', () => {
  assert.equal(lees('fluister <@UB> Yo  VAL   aan!').tekst, 'Yo  VAL   aan!');
  assert.equal(lees('fluister Bravo  twee  spaties').tekst, 'twee  spaties');
});

// ── Ontsmetten ──

test('ontsmet: Slack-entiteiten terug naar tekens, regeleinden worden een spatie, stuurtekens weg, bijknippen', () => {
  assert.equal(F.ontsmet('  a &amp; b &lt;c&gt;  '), 'a & b <c>');
  assert.equal(F.ontsmet('regel\neen\r\ntwee\tdrie'), 'regel een twee drie');
  assert.equal(F.ontsmet('a\u0000b\u0007c\u007fd\u009be'), 'abcde');
  // Richtingstekens kunnen tekst omdraaien en zo iets anders laten lijken: weg. De emoji-lijm (ZWJ) blijft.
  assert.equal(F.ontsmet('ab\u202ecd\u2066ef\u200f'), 'abcdef');
  assert.equal(F.ontsmet('👨‍👩‍👧'), '👨‍👩‍👧');
  assert.equal(F.ontsmet(null), '');
});

test('voorSlack: & < > ontsnapt, dus geen kanaalroep, mention of link', () => {
  assert.equal(F.voorSlack('<!channel> kom'), '&lt;!channel&gt; kom');
  assert.equal(F.voorSlack('<@U123> en <@U9|x>'), '&lt;@U123&gt; en &lt;@U9|x&gt;');
  assert.equal(F.voorSlack('<https://x.nl|klik>'), '&lt;https://x.nl|klik&gt;');
  assert.equal(F.voorSlack('a & b'), 'a &amp; b');
  // Wat Slack al ontsnapt stuurde, wordt na ontsmet niet dubbel ontsnapt.
  assert.equal(F.voorSlack(F.ontsmet('&lt;!here&gt; &amp;')), '&lt;!here&gt; &amp;');
  // Een getypte entiteit blijft letterlijk zichtbaar.
  assert.equal(F.voorSlack(F.ontsmet('&amp;lt;')), '&amp;lt;');
});

// ── De zinnen ──

test('de zin voor de ontvanger: met naam de naam, woordelijk en ontsnapt', () => {
  const z = F.zinVoorOntvanger({ anoniem: false, van: 'Alfa', tekst: 'val de <!channel> aan & snel' });
  assert.ok(z.startsWith('🤫 De Kroket God buigt zich naar u toe en brengt een gefluister van *Alfa*:'), z);
  assert.ok(z.includes('“val de &lt;!channel&gt; aan &amp; snel”'), z);
  assert.ok(!/<[!@#]/.test(z), 'geen ruwe Slack-opmaak met < erin');
});

test('de zin voor de ontvanger: anoniem zonder naam', () => {
  const z = F.zinVoorOntvanger({ anoniem: true, van: 'Alfa', tekst: 'ik zie u' });
  assert.ok(z.includes('van iemand die onbekend wil blijven'), z);
  assert.ok(!z.includes('Alfa'), 'de naam van de afzender staat er niet in');
  assert.ok(z.includes('“ik zie u”'), z);
});

test('de bevestiging aan de afzender: met naam, anoniem, en eerlijk zonder app', () => {
  const met = F.bevestiging({ naam: 'Bravo', anoniem: false, heeftApp: true });
  assert.ok(met.includes('*Bravo*') && /bezorgd/.test(met), met);
  assert.ok(!/kroketpunt/.test(met), met);
  const anoniem = F.bevestiging({ naam: 'Bravo', anoniem: true, heeftApp: true });
  assert.ok(/kostte u 1 kroketpunt/.test(anoniem) && /naam blijft verborgen/.test(anoniem), anoniem);
  const zonder = F.bevestiging({ naam: 'Bravo', anoniem: false, heeftApp: false });
  assert.ok(/alleen in Slack/.test(zonder) && /zolang/.test(zonder), zonder);
  assert.ok(!/alleen in Slack/.test(met), 'met app geen waarschuwing');
});

test('elke weigering is een zin van de Kroket God, met u', () => {
  for (const reden of ['leeg', 'onbekend', 'dubbelzinnig', 'zelf', 'bot', 'geen_lid', 'geen_tekst', 'te_lang', 'dagmax', 'anoniem_dagmax', 'saldo', 'mislukt']) {
    const z = F.weigering(reden, { naam: 'Bravo', lengte: 300, anoniem: true });
    assert.ok(typeof z === 'string' && z.startsWith('🤫'), `${reden}: ${z}`);
    assert.ok(/\bu\b|\buw\b|\buzelf\b/i.test(z), `${reden} spreekt met u: ${z}`);
  }
  assert.ok(F.weigering('te_lang', { lengte: 300 }).includes('300'), 'te lang noemt de lengte');
  assert.ok(F.weigering('te_lang', { lengte: 300 }).includes(String(F.MAX_TEKENS)), 'en het maximum');
  assert.ok(/teruggestort/.test(F.weigering('mislukt', { naam: 'Bravo', anoniem: true })), 'mislukt anoniem: punt terug');
  assert.ok(!/teruggestort/.test(F.weigering('mislukt', { naam: 'Bravo', anoniem: false })), 'mislukt met naam: geen punt');
  assert.ok(!/onbekend wil blijven|Alfa/.test(F.weigering('mislukt', { naam: 'Bravo', anoniem: true })), 'geen afzender in een weigering');
});

// ── De daglimiet: 3 per dag, waarvan hoogstens 1 anoniem ──

test('limiet: drie per dag, waarvan één anoniem', () => {
  assert.equal(DAGLIMIETEN.fluister, 3);
  assert.equal(DAGLIMIETEN.fluister_anoniem, 1);
  let boek = {};
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, true), null);
  boek = F.boekFluistering(boek, 'UA', VANDAAG, true);
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, true), 'anoniem_dagmax');
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, false), null, 'met naam mag nog');
  boek = F.boekFluistering(boek, 'UA', VANDAAG, false);
  boek = F.boekFluistering(boek, 'UA', VANDAAG, false);
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, false), 'dagmax');
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, true), 'dagmax', 'dagmax gaat voor');
  // Een ander lid en morgen: alles weer open.
  assert.equal(F.limietWeigering(boek, 'UB', VANDAAG, true), null);
  assert.equal(F.limietWeigering(boek, 'UA', '2026-12-15', true), null);
});

test('limiet: terugboeken na een mislukte bezorging geeft de plek terug', () => {
  let boek = F.boekFluistering({}, 'UA', VANDAAG, true);
  boek = F.boekFluisteringTerug(boek, 'UA', VANDAAG, true);
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, true), null);
  for (let i = 0; i < 3; i++) boek = F.boekFluistering(boek, 'UA', VANDAAG, false);
  boek = F.boekFluisteringTerug(boek, 'UA', VANDAAG, false);
  assert.equal(F.limietWeigering(boek, 'UA', VANDAAG, false), null);
  // Nooit onder nul.
  const leeg = F.boekFluisteringTerug({}, 'UA', VANDAAG, true);
  assert.equal(F.limietWeigering(leeg, 'UA', VANDAAG, true), null);
});

// ── De opslag: alleen wie, aan wie, wanneer, anoniem en hoe lang; nooit de tekst ──

test('nieuw: metadata zonder tekst', () => {
  const item = F.nieuw({ van: 'UA', aan: 'UB', anoniem: true, tekst: 'geheim geheim', nu: Date.parse('2026-12-14T10:00:00Z'), id: 'f1' });
  assert.deepEqual(item, { id: 'f1', tijd: '2026-12-14T10:00:00.000Z', van: 'UA', aan: 'UB', anoniem: true, lengte: 13 });
  assert.ok(!JSON.stringify(item).includes('geheim'));
  assert.match(F.nieuw({ van: 'UA', aan: 'UB', anoniem: false, tekst: 'x', nu: 0 }).id, /^[0-9a-f]{12}$/);
});

test('bewaar: nieuwste eerst, hoogstens 500 en 90 dagen', () => {
  const nu = Date.parse('2026-12-14T10:00:00Z');
  const dag = 24 * 3600 * 1000;
  const oud = { id: 'oud', tijd: new Date(nu - 91 * dag).toISOString(), van: 'UA', aan: 'UB', anoniem: false, lengte: 1 };
  const jong = { id: 'jong', tijd: new Date(nu - 89 * dag).toISOString(), van: 'UA', aan: 'UB', anoniem: false, lengte: 1 };
  const lijst = F.bewaar([jong, oud], { id: 'nu', tijd: new Date(nu).toISOString(), van: 'UB', aan: 'UA', anoniem: true, lengte: 2 }, nu);
  assert.deepEqual(lijst.map((f) => f.id), ['nu', 'jong']);
  const veel = Array.from({ length: 600 }, (_, i) => ({ id: `f${i}`, tijd: new Date(nu - i * 1000).toISOString(), van: 'UA', aan: 'UB', anoniem: false, lengte: 1 }));
  const kort = F.bewaar(veel, { id: 'x', tijd: new Date(nu).toISOString(), van: 'UA', aan: 'UB', anoniem: false, lengte: 1 }, nu);
  assert.equal(kort.length, F.MAX_BEWAARD);
  assert.equal(kort[0].id, 'x');
  assert.deepEqual(F.bewaar(null, null, nu), []);
  assert.deepEqual(F.bewaar([null, 'x', { id: 'zonder tijd' }], null, nu), []);
});

test('overzicht voor de eigenaar: de laatste 50, met namen, ook de anonieme afzender; nooit tekst', () => {
  const nu = Date.parse('2026-12-14T10:00:00Z');
  const lijst = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, tijd: new Date(nu - i * 1000).toISOString(), van: 'UA', aan: 'UB', anoniem: i === 0, lengte: 5 }));
  const o = F.overzicht(lijst, LEDEN);
  assert.equal(o.length, 50);
  assert.deepEqual(o[0], { tijd: lijst[0].tijd, van: 'Alfa', vanId: 'UA', aan: 'Bravo', aanId: 'UB', anoniem: true, lengte: 5 });
  assert.equal(F.overzicht([{ ...lijst[0], van: 'UZ' }], LEDEN)[0].van, 'UZ', 'een vertrokken lid: het id');
  assert.deepEqual(F.overzicht(undefined, LEDEN), []);
});

// ── Vanuit het Home-formulier in Slack ──
// Het formulier geeft een lid als user-ID; voor fluister wordt dat een noeming (<@id>), niet de bijnaam. Met de bijnaam
// zou "De Grote" + "Bal rolt mee" dubbelzinnig zijn (ook "De Grote Bal" is een lid) en geweigerd worden.
test('Home-formulier: fluister geeft het gekozen lid door als noeming, ook bij een naam die op een ander lijkt', () => {
  const H = require('./homecommandos.js');
  const bijnaamVan = (id) => LEDEN[id]?.bijnaam || id;
  for (const sjabloon of ['fluister [naam] [tekst]', 'fluister anoniem [naam] [tekst]']) {
    const naamVan = H.naamVoorCommando(sjabloon, bijnaamVan);
    assert.equal(naamVan('UE'), '<@UE>', sjabloon);
    const state = { v0: { w: { selected_option: { value: 'UE' } } }, v1: { w: { value: 'Bal rolt mee' } } };
    const tekst = H.bouwCommandoTekst(sjabloon, H.leesModalWaarden(sjabloon, state, naamVan));
    const p = lees(tekst);
    assert.equal(p.ok, true, `${sjabloon} → ${tekst}`);
    assert.equal(p.aan, 'UE');
    assert.equal(p.tekst, 'Bal rolt mee');
    assert.equal(p.anoniem, sjabloon.includes('anoniem'));
  }
  // Andere commando's houden de bijnaam (hun handlers zoeken op naam).
  assert.equal(H.naamVoorCommando('eer [namen] (voor [reden])', bijnaamVan)('UE'), 'De Grote');
  assert.equal(H.naamVoorCommando('duel [naam]', bijnaamVan)('UB'), 'Bravo');
  // En index.js gebruikt hem in het Home-formulier.
  const bron = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.js'), 'utf8');
  const blok = bron.slice(bron.indexOf("app.view('home_cmd_modal'"), bron.indexOf("app.view('home_cmd_modal'") + 800);
  assert.match(blok, /naamVoorCommando\(view\.private_metadata/);
});

// In de stand zonder Slack bestaat er geen Slack om naar te verwijzen: de regel over "alleen in Slack" klopt daar niet.
test('de bevestiging zonder Slack noemt Slack niet', () => {
  const z = F.bevestiging({ naam: 'Bravo', anoniem: false, heeftApp: false, zonderSlack: true });
  assert.ok(/bezorgd/.test(z), z);
  assert.ok(!/Slack/.test(z) && !/vervliegt/.test(z), z);
  const bron = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(bron, /fluister\.bevestiging\(\{[^}]*zonderSlack: ZONDER_SLACK/);
});
