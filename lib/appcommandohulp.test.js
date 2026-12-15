// Tests voor app/commandohulp.js: wat er in Het Kanaal na /kroketgod past, puur (geen DOM, geen localStorage).
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('../app/commandohulp.js');
const { commandoRegister } = require('./commandoregister.js');
const { bouwCommandoRegels } = require('./commandoregels.js');
const { parseSjabloon } = require('./homecommandos.js');

// De echte regels: het register met getallen erin, en de help zoals index.js hem heeft (een deel ervan).
const HELP = [
  { cmd: '/kroketgod [tekst]', uitleg: 'vrije vraag, oordeel of opdracht' },
  { cmd: '/kroketgod aanmelden', uitleg: 'word lid van de Illuminati' },
  { cmd: '/kroketgod eer [namen] voor [reden]', uitleg: '0–5 kroketpunten per lid' },
  { cmd: '/kroketgod ranglijst', uitleg: 'wie staat waar in de hiërarchie' },
  { cmd: '/kroketgod duel [naam]', uitleg: 'heilig frituurduel' },
  { cmd: '/kroketgod duel @lid', uitleg: 'heilig frituurduel' },
  { cmd: '/kroketgod roof [naam]', uitleg: 'de Grote Kroketroof' },
  { cmd: '/kroketgod winkel', uitleg: 'de Heilige Aflatenhandel — besteed kroketpunten aan power-ups' },
  { cmd: '/kroketgod gok krokant|slap', uitleg: 'voorspel het oordeel over de Kroket van de Dag' },
];
const REGISTER = commandoRegister({ offerPerDag: 3, vetbadMax: 5, genadeKosten: 2, casinoMax: 5, casinoPerDag: 10 });
const regels = bouwCommandoRegels({ register: REGISTER, help: HELP, fortuinCode: '' })
  .filter((r) => !r.admin).map(({ gebruik, uitleg }) => ({ gebruik, uitleg }));
const leden = [
  { id: 'UA', naam: 'Alfa' }, { id: 'UB', naam: 'Bravo' }, { id: 'UC', naam: 'Charlie' },
  { id: 'UD', naam: 'De Grote Bal' }, { id: 'UE', naam: 'Zoë' }, { id: 'UF', naam: 'Foxtrot' },
];
const ALLE_LEDEN = ['Alfa', 'Bravo', 'Charlie', 'De Grote Bal', 'Foxtrot', 'Zoë'];

const an = (tekst, extra = {}, cursor = tekst.length) => H.analyseer(tekst, cursor, { regels, leden, recent: [], ...extra });
const keuzes = (r) => r.items.filter((i) => i.soort === 'keuze');
const labels = (r) => keuzes(r).map((i) => i.label);
const hints = (r) => r.items.filter((i) => i.soort === 'hint').map((i) => i.tekst);
const keuze = (r, label) => keuzes(r).find((i) => i.label === label);

test('controle: de echte regels hebben de varianten waar de tests op rusten', () => {
  const g = regels.map((r) => r.gebruik);
  for (const s of ['troon', 'troon uitdagen', 'alliantie [naam]', 'alliantie verbreek', 'alliantie overzicht', 'fluister [naam] [tekst]',
    'fluister anoniem [naam] [tekst]', 'eer [namen] voor [reden]', 'ranglijst', 'offer [aantal]', 'frituur [beschrijving]',
    'frituur portret van [naam]', 'duel [naam]']) assert.ok(g.includes(s), s);
  assert.ok(g.some((s) => s.startsWith('raadpleeg horoscoop|biecht|orakel|canoniseer')));
});

test('parseSjabloon is gelijk aan die van de Home, voor elk echt sjabloon', () => {
  for (const r of bouwCommandoRegels({ register: REGISTER, help: HELP, fortuinCode: '' })) {
    assert.deepEqual(H.parseSjabloon(r.gebruik), parseSjabloon(r.gebruik), r.gebruik);
  }
  for (const s of ['/kroketgod eer [namen] (voor [reden])', 'rolwissel [naam] | [nieuwe rol]', '/kroketgod gok krokant|slap']) {
    assert.deepEqual(H.parseSjabloon(s), parseSjabloon(s), s);
  }
});

test('MET_NOEMING is dezelfde als in lib/homecommandos.js', () => {
  const bron = fs.readFileSync(path.join(__dirname, 'homecommandos.js'), 'utf8');
  const m = /const MET_NOEMING = new Set\(\[([^\]]*)\]\)/.exec(bron);
  assert.ok(m, 'MET_NOEMING staat in homecommandos.js');
  const daar = m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
  assert.deepEqual([...H.MET_NOEMING], daar);
  assert.equal(H.RECENT_SLEUTEL, 'kg_cmd_recent');
});

test('een / of een begin van /kroketgod geeft /kroketgod; iets anders niets', () => {
  for (const t of ['/', '/k', '/KROK', '/kroketgod']) {
    const r = an(t);
    assert.equal(r.items.length, 1, t);
    assert.deepEqual({ ...r.items[0] }, { soort: 'keuze', rol: 'slash', label: '/kroketgod', uitleg: 'een commando voor de Kroket God', invoeg: '/kroketgod ', van: 0, tot: t.length }, t);
  }
  for (const t of ['/x', '', 'hallo /kroketgod', '/kroket god', ' /kroketgod ']) assert.deepEqual(an(t).items, [], JSON.stringify(t));
});

test('/kroketgod met een leeg woord: eerst Laatst gebruikt, dan Alle commando\'s, zonder dubbele', () => {
  const r = an('/kroketgod ', { recent: ['eer [namen] voor [reden]', 'weg [x]', 42] });
  assert.deepEqual(r.items[0], { soort: 'kop', tekst: 'Laatst gebruikt' });
  assert.equal(r.items[1].label, 'eer [namen] voor [reden]');
  assert.equal(r.items[1].invoeg, 'eer ');
  assert.equal(r.items[1].rol, 'commando');
  assert.equal(r.items[1].van, 11);
  assert.equal(r.items[1].tot, 11);
  assert.deepEqual(r.items[2], { soort: 'kop', tekst: "Alle commando's" });
  assert.equal(keuzes(r).length, regels.length, 'elke regel één keer');
  assert.equal(labels(r).filter((l) => l === 'eer [namen] voor [reden]').length, 1);
  assert.equal(r.items[3].label, regels.find((x) => x.gebruik !== 'eer [namen] voor [reden]').gebruik, 'daarna in registervolgorde');
  assert.ok(keuzes(r).every((k) => typeof k.uitleg === 'string'));
});

test('/kroketgod zonder recente commando\'s: geen kopjes, de regels in registervolgorde', () => {
  const r = an('/kroketgod ');
  assert.deepEqual(labels(r), regels.map((x) => x.gebruik));
  assert.ok(r.items.every((i) => i.soort === 'keuze'));
});

test('typen filtert: begin van het woord eerst, zonder spatie als er niets meer komt', () => {
  const r = an('/kroketgod ran');
  assert.equal(keuzes(r)[0].label, 'ranglijst');
  assert.equal(keuzes(r)[0].invoeg, 'ranglijst');
  assert.equal(keuzes(r)[0].van, 11);
  assert.equal(keuzes(r)[0].tot, 14);
  const troon = an('/kroketgod troon');
  assert.deepEqual(labels(troon).slice(0, 2), ['troon', 'troon uitdagen']);
  assert.equal(keuze(troon, 'troon uitdagen').invoeg, 'troon uitdagen');
});

test('een tikfout vindt het commando nog', () => {
  assert.equal(labels(an('/kroketgod rnglijst'))[0], 'ranglijst');
  const offer = an('/kroketgod ofer');
  assert.equal(labels(offer)[0], 'offer [aantal]');
  assert.equal(keuze(offer, 'offer [aantal]').invoeg, 'offer ');
});

test('een woord uit de uitleg of uit het sjabloon vindt het commando ook', () => {
  assert.ok(labels(an('/kroketgod kroketpunten')).includes('winkel'));
  assert.ok(labels(an('/kroketgod uitdagen')).includes('troon uitdagen'));
});

test('geen commando: alleen de hint over de vrije vraag; na een spatie niets meer', () => {
  assert.deepEqual(an('/kroketgod zxqv').items, [{ soort: 'hint', tekst: 'Geen commando: de Kroket God leest dit als vrije vraag.' }]);
  assert.deepEqual(an('/kroketgod wat vind jij van frikandellen').items, []);
  assert.deepEqual(an('/kroketgod wat ').items, []);
});

test('zonder regels (nog geen stand) geen lijst na /kroketgod, en de / werkt wel', () => {
  assert.deepEqual(an('/kroketgod ', { regels: null }).items, []);
  assert.deepEqual(an('/kroketgod ran', { regels: undefined }).items, []);
  assert.equal(an('/', { regels: null }).items.length, 1);
});

test('vaste woorden na het eerste woord', () => {
  const r = an('/kroketgod troon ');
  assert.deepEqual(labels(r), ['uitdagen']);
  assert.equal(keuze(r, 'uitdagen').rol, 'woord');
  assert.equal(keuze(r, 'uitdagen').invoeg, 'uitdagen');
  assert.equal(keuze(an('/kroketgod troon uit'), 'uitdagen').van, 17);
  assert.deepEqual(an('/kroketgod troon uitdagen').items, [], 'al helemaal getypt: niets te doen');
});

test('alliantie: eerst de woorden, dan de leden onder een kopje, op alfabet', () => {
  const r = an('/kroketgod alliantie ');
  assert.deepEqual(labels(r), ['verbreek', 'overzicht', ...ALLE_LEDEN]);
  const kop = r.items.findIndex((i) => i.soort === 'kop');
  assert.deepEqual(r.items[kop], { soort: 'kop', tekst: 'Leden' });
  assert.equal(r.items[kop + 1].label, 'Alfa');
  assert.equal(keuze(r, 'Alfa').rol, 'lid');
  assert.equal(keuze(r, 'Alfa').invoeg, 'Alfa', 'het laatste deel: geen spatie erachter');
  assert.equal(keuze(r, 'Alfa').noeming, undefined);
  assert.equal(keuze(r, 'Alfa').id, 'UA', 'het id, voor de avatar in de lijst');
});

test('fluister: een lid wordt een noeming (@Naam) met zijn id', () => {
  const r = an('/kroketgod fluister ');
  assert.deepEqual(labels(r), ['anoniem', ...ALLE_LEDEN]);
  assert.equal(keuze(r, 'Alfa').invoeg, '@Alfa ');
  assert.deepEqual(keuze(r, 'Alfa').noeming, { naam: 'Alfa', id: 'UA' });
  assert.deepEqual(keuze(an('/kroketgod fluister anoniem @br'), 'Bravo').noeming, { naam: 'Bravo', id: 'UB' });
  assert.deepEqual(hints(an('/kroketgod fluister @Alfa ')), ['Typ zelf: tekst']);
});

test('een lid zoeken: met spaties, hoofdletters, accenten en een @ vooraan', () => {
  const grote = keuze(an('/kroketgod eer de gr'), 'De Grote Bal');
  assert.equal(grote.invoeg, 'De Grote Bal ');
  assert.equal(grote.van, 15);
  const zoe = an('/kroketgod eer @zo');
  assert.deepEqual(labels(zoe), ['Zoë']);
  assert.equal(keuze(zoe, 'Zoë').invoeg, 'Zoë ');
  assert.equal(keuze(zoe, 'Zoë').van, 15, 'de @ gaat mee weg');
  assert.ok(labels(an('/kroketgod eer rav')).includes('Bravo'), 'ook midden in de naam');
  assert.deepEqual(an('/kroketgod eer xyz').items, []);
});

test('eer: na een lid "voor" en "en … (nog iemand)"; na "en" weer leden, zonder wie al gekozen is', () => {
  const r = an('/kroketgod eer De Grote Bal ');
  assert.deepEqual(labels(r), ['voor', 'en … (nog iemand)']);
  assert.equal(keuze(r, 'voor').invoeg, 'voor ');
  assert.equal(keuze(r, 'en … (nog iemand)').invoeg, 'en ');
  assert.equal(keuze(r, 'en … (nog iemand)').rol, 'en');
  const en = an('/kroketgod eer Alfa en ');
  assert.deepEqual(labels(en), ALLE_LEDEN.filter((n) => n !== 'Alfa'));
  assert.deepEqual(labels(an('/kroketgod eer Alfa, ')), ALLE_LEDEN.filter((n) => n !== 'Alfa'));
  assert.deepEqual(labels(an('/kroketgod eer Alfa en Bravo ')), ['voor', 'en … (nog iemand)']);
});

test('eer: na "voor" de hint voor de reden; met een reden niets meer', () => {
  assert.deepEqual(an('/kroketgod eer Alfa voor ').items, [{ soort: 'hint', tekst: 'Typ zelf: reden' }]);
  assert.deepEqual(an('/kroketgod eer Alfa voor goed werk').items, []);
});

test('een lid als laatste deel dat al helemaal getypt is: niets', () => {
  assert.deepEqual(an('/kroketgod duel Alfa').items, []);
  assert.equal(keuze(an('/kroketgod duel '), 'Alfa').invoeg, 'Alfa');
});

test('twee leden waarvan de ene naam het begin van de andere is', () => {
  const twee = [{ id: 'UA', naam: 'De Grote' }, { id: 'UB', naam: 'De Grote Bal' }];
  const b = an('/kroketgod eer De Grote B', { leden: twee });
  assert.deepEqual(labels(b), ['De Grote Bal']);
  assert.equal(keuze(b, 'De Grote Bal').van, 15);
  const v = an('/kroketgod eer De Grote v', { leden: twee });
  assert.deepEqual(labels(v), ['voor']);
  assert.equal(keuze(v, 'voor').van, 24);
});

test('raadpleeg: de keuzes, en daarna de vraag die leeg mag', () => {
  const r = an('/kroketgod raadpleeg ');
  assert.deepEqual(labels(r), ['horoscoop', 'biecht', 'orakel', 'canoniseer']);
  assert.equal(keuze(r, 'orakel').rol, 'optie');
  assert.equal(keuze(r, 'orakel').invoeg, 'orakel ');
  assert.deepEqual(labels(an('/kroketgod raadpleeg or')), ['orakel']);
  assert.deepEqual(hints(an('/kroketgod raadpleeg orakel ')), ['Typ zelf: vraag, zonde of naam (mag leeg)']);
  assert.deepEqual(an('/kroketgod raadpleeg orakel wat nu').items, []);
});

test('frituur: het woord "portret" en de hint voor de beschrijving', () => {
  const r = an('/kroketgod frituur ');
  assert.deepEqual(labels(r), ['portret']);
  assert.deepEqual(hints(r), ['Typ zelf: beschrijving']);
  assert.deepEqual(labels(an('/kroketgod frituur portret van ')), ALLE_LEDEN);
});

test('een sjabloon zonder velden: na een spatie niets', () => {
  assert.deepEqual(an('/kroketgod ranglijst ').items, []);
});

test('een | in een sjabloon is een vast teken', () => {
  const r = an('/kroketgod rolwissel Alfa ', { regels: [{ gebruik: 'rolwissel [naam] | [nieuwe rol]', uitleg: '' }] });
  assert.deepEqual(labels(r), ['|']);
});

test('vreemde leden worden genegeerd', () => {
  const r = an('/kroketgod duel ', { leden: [null, { id: 'UA' }, { id: 'UB', naam: '' }, { id: 'UC', naam: 'Charlie' }, 'x'] });
  assert.deepEqual(labels(r), ['Charlie']);
});

test('alleen de tekst voor de cursor telt; tot loopt tot het eind van het woord onder de cursor', () => {
  const tekst = '/kroketgod rang Alfa';
  const r = an(tekst, {}, 15);
  const k = keuze(r, 'ranglijst');
  assert.equal(k.van, 11);
  assert.equal(k.tot, 15);
  assert.deepEqual(H.kies(tekst, k), { tekst: '/kroketgod ranglijst Alfa', cursor: 20 });
  const midden = '/kroketgod ranXlijst';
  const m = keuze(an(midden, {}, 14), 'ranglijst');
  assert.equal(m.tot, 20);
  assert.deepEqual(H.kies(midden, m), { tekst: '/kroketgod ranglijst', cursor: 20 });
});

test('kies zet de cursor achter de invoeg en maakt geen dubbele spatie', () => {
  const r = an('/kroketgod e');
  assert.deepEqual(H.kies('/kroketgod e', keuze(r, 'eer [namen] voor [reden]')), { tekst: '/kroketgod eer ', cursor: 15 });
  const tekst = '/kroketgod e Alfa';
  const k = keuze(an(tekst, {}, 12), 'eer [namen] voor [reden]');
  assert.deepEqual(H.kies(tekst, k), { tekst: '/kroketgod eer Alfa', cursor: 15 });
  assert.deepEqual(H.kies('/', an('/').items[0]), { tekst: '/kroketgod ', cursor: 11 });
});

test('sjabloonVan: het sjabloon van een verstuurd commando, het meest precieze bij gelijke eerste woorden', () => {
  const v = (t) => H.sjabloonVan(t, regels);
  assert.equal(v('/kroketgod troon uitdagen'), 'troon uitdagen');
  assert.equal(v('/kroketgod troon'), 'troon');
  assert.equal(v('/kroketgod eer Alfa voor x'), 'eer [namen] voor [reden]');
  assert.equal(v('/kroketgod alliantie verbreek'), 'alliantie verbreek');
  assert.equal(v('/kroketgod alliantie Bravo'), 'alliantie [naam]');
  assert.equal(v('/kroketgod fluister anoniem @Alfa hoi'), 'fluister anoniem [naam] [tekst]');
  assert.equal(v('/kroketgod fluister @Alfa hoi'), 'fluister [naam] [tekst]');
  assert.equal(v('/KROKETGOD  Ranglijst'), 'ranglijst');
  assert.ok(v('/kroketgod raadpleeg orakel wat nu').startsWith('raadpleeg '));
  assert.equal(v('/kroketgod wat is dit'), null);
  assert.equal(v('hallo'), null);
  assert.equal(v('/kroketgod '), null);
  assert.equal(H.sjabloonVan('/kroketgod troon', null), null);
});

test('onthoud: nieuwste voorop, geen dubbele, hoogstens max, onzin genegeerd', () => {
  assert.deepEqual(H.onthoud(['a', 'b'], 'b'), ['b', 'a']);
  assert.deepEqual(H.onthoud(['a', 'b', 'c', 'd', 'e', 'f'], 'g'), ['g', 'a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(H.onthoud('rommel', 'x'), ['x']);
  assert.deepEqual(H.onthoud([1, null, 'a', ''], 'b'), ['b', 'a']);
  assert.deepEqual(H.onthoud(['a'], null), ['a']);
  assert.deepEqual(H.onthoud(['a', 'b', 'c'], 'd', 2), ['d', 'a']);
});

test('afstand en normaal', () => {
  assert.equal(H.afstand('rnglijst', 'ranglijst'), 1);
  assert.equal(H.afstand('ab', 'ba'), 1);
  assert.equal(H.afstand('', 'abc'), 3);
  assert.equal(H.afstand('kroket', 'kroket'), 0);
  assert.equal(H.normaal('Zoë'), 'zoe');
  assert.equal(H.normaal('ÉÉN'), 'een');
  assert.equal(H.normaal(null), '');
});

test('kleinCommando: alleen met bewijs voor een commando wordt het eerste woord klein; een vrije vraag blijft', () => {
  const k = (t) => H.kleinCommando(t, regels, leden);
  // Bewijs: het kale commando, een lid na het woord, of het vaste woord of de keuze die het sjabloon eist.
  assert.equal(k('/kroketgod Ranglijst'), '/kroketgod ranglijst');
  assert.equal(k('/kroketgod Eer Bravo voor Goede hulp'), '/kroketgod eer Bravo voor Goede hulp');
  assert.equal(k('/kroketgod Eer De Grote Bal voor hulp'), '/kroketgod eer De Grote Bal voor hulp');
  assert.equal(k('/kroketgod Fluister @Zoe hoi'), '/kroketgod fluister @Zoe hoi');
  assert.equal(k('/Kroketgod DUEL Bravo'), '/Kroketgod duel Bravo');
  assert.equal(k('/kroketgod Raadpleeg orakel'), '/kroketgod raadpleeg orakel');
  assert.equal(k('/kroketgod Alliantie verbreek'), '/kroketgod alliantie verbreek');
  // Geen bewijs: een vrije vraag die met een commandowoord begint, blijft een vrije vraag (geen beeld, geen quotum).
  for (const t of ['/kroketgod Frituur jij ook zelf?', '/kroketgod Eer is belangrijk', '/kroketgod Paneer een kroket',
    '/kroketgod Wat vind jij?', '/kroketgod ranglijst', 'Ranglijst', '/kroketgod Raadpleeg']) assert.equal(k(t), t);
  assert.equal(H.kleinCommando('/kroketgod Ranglijst', [], leden), '/kroketgod Ranglijst');
  assert.equal(H.kleinCommando('/kroketgod Ranglijst', null, leden), '/kroketgod Ranglijst');
  assert.equal(H.kleinCommando('/kroketgod Eer Bravo voor x', regels, null), '/kroketgod Eer Bravo voor x');
  assert.equal(H.kleinCommando(null, regels, leden), '');
});

test('kies midden in een naam van meer woorden: de rest van die naam wordt vervangen, niet verdubbeld', () => {
  const t = '/kroketgod eer De Grote Bal voor hulp';
  const c = t.indexOf('De Gr') + 5;
  const k = keuzes(H.analyseer(t, c, { regels, leden, recent: [] })).find((i) => i.label === 'De Grote Bal');
  assert.ok(k, 'De Grote Bal staat in de lijst');
  assert.equal(H.kies(t, k).tekst, t);
  const t2 = '/kroketgod duel Br hallo';
  const k2 = keuzes(H.analyseer(t2, t2.indexOf('Br') + 2, { regels, leden, recent: [] })).find((i) => i.label === 'Bravo');
  assert.equal(H.kies(t2, k2).tekst, '/kroketgod duel Bravo hallo');
});

test('onthoudbaar: anonieme commando\'s komen nooit in "Laatst gebruikt"', () => {
  assert.equal(H.onthoudbaar('fluister anoniem [naam] [tekst]', regels), false);
  assert.equal(H.onthoudbaar('klacht [naam] [beschrijving]', regels), false);
  assert.equal(H.onthoudbaar('fluister [naam] [tekst]', regels), true);
  assert.equal(H.onthoudbaar('ranglijst', regels), true);
  assert.equal(H.onthoudbaar('bestaat niet', regels), false);
  assert.equal(H.onthoudbaar('ranglijst', null), false);
});
