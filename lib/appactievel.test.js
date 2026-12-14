// De Tempel 3, F5: acties als klein vel, met een slimme keuze en spanning, en de uitkomst die in de tegel blijft.
// Alleen de seedleden UA..UF (Alfa..Foxtrot).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const Uitkomst = require('../app/uitkomst.js');

const NU = Date.UTC(2026, 11, 14, 11, 0); // maandag 14 december 2026, 12:00 in Amsterdam
const MORGEN = NU + 24 * 3_600_000;

// ── De uitkomst van een actie (app/uitkomst.js) ──
test('uitkomst: een spel zegt gewonnen of verloren met het verschil, al het andere gedaan', () => {
  assert.deepEqual(Uitkomst.uitkomstVan({ spel: true, soort: 'feest', verschil: 3 }), { tekst: 'Gewonnen · +3', toon: 'winst' });
  assert.deepEqual(Uitkomst.uitkomstVan({ spel: true, soort: 'somber', verschil: -2 }), { tekst: 'Verloren · −2', toon: 'verlies' });
  assert.deepEqual(Uitkomst.uitkomstVan({ spel: true, soort: 'neutraal', verschil: 0 }), { tekst: 'Gedaan', toon: 'neutraal' });
  assert.deepEqual(Uitkomst.uitkomstVan({ spel: false, soort: 'somber', verschil: -1 }), { tekst: 'Gedaan', toon: 'neutraal' },
    'een fluistering of een gunst is geen verlies');
  assert.deepEqual(Uitkomst.uitkomstVan(), { tekst: 'Gedaan', toon: 'neutraal' });
});

test('uitkomst: bewaard met de Amsterdamse dag; een nieuwe dag begint leeg', () => {
  const u = { tekst: 'Gewonnen · +3', toon: 'winst', tijd: NU };
  const opgeslagen = Uitkomst.metUitkomst(null, 'duel', u, NU);
  assert.equal(opgeslagen.dag, '2026-12-14');
  assert.deepEqual(Uitkomst.lees(opgeslagen, NU), { duel: u });
  assert.deepEqual(Uitkomst.lees(JSON.stringify(opgeslagen), NU), { duel: u }, 'ook als tekst uit localStorage');
  assert.deepEqual(Uitkomst.lees(opgeslagen, MORGEN), {}, 'morgen is het weg');
  // Om middernacht in Amsterdam, niet in UTC: 23:30 UTC op de 14e is al de 15e in Amsterdam.
  assert.deepEqual(Uitkomst.lees(opgeslagen, Date.UTC(2026, 11, 14, 23, 30)), {});
  // Een nieuwe uitkomst op een nieuwe dag gooit gisteren weg.
  const morgen = Uitkomst.metUitkomst(opgeslagen, 'offer', { tekst: 'Gedaan', toon: 'neutraal', tijd: MORGEN }, MORGEN);
  assert.deepEqual(Object.keys(morgen.items), ['offer']);
  // Dezelfde dag: erbij, de laatste per sleutel wint.
  const twee = Uitkomst.metUitkomst(Uitkomst.metUitkomst(opgeslagen, 'offer', u, NU), 'duel', { tekst: 'Verloren · −1', toon: 'verlies', tijd: NU + 1 }, NU + 1);
  assert.deepEqual(Object.keys(twee.items).sort(), ['duel', 'offer']);
  assert.equal(twee.items.duel.toon, 'verlies');
});

test('uitkomst: wat niet klopt telt niet (rommel in localStorage, een onbekende toon)', () => {
  assert.deepEqual(Uitkomst.lees('{kapot', NU), {});
  assert.deepEqual(Uitkomst.lees({ dag: '2026-12-14', items: { a: { tekst: 'x', toon: 'feest', tijd: 1 }, b: 'nee', c: { tekst: 'Gedaan', toon: 'neutraal', tijd: NU } } }, NU),
    { c: { tekst: 'Gedaan', toon: 'neutraal', tijd: NU } });
  assert.deepEqual(Uitkomst.lees(null, NU), {});
});

test('uitkomst: de regel onder een tegel is één herbruikbare stukje HTML, ontsnapt, zonder style=', () => {
  assert.equal(Uitkomst.regelHtml({ tekst: 'Gewonnen · +3', toon: 'winst' }), '<span class="uk-regel uk-regel--winst">Gewonnen · +3</span>');
  assert.equal(Uitkomst.regelHtml({ tekst: 'Verloren · −2', toon: 'verlies' }), '<span class="uk-regel uk-regel--verlies">Verloren · −2</span>');
  assert.equal(Uitkomst.regelHtml({ tekst: '<b>x</b>', toon: 'neutraal" onclick="y' }), '<span class="uk-regel uk-regel--neutraal">&lt;b&gt;x&lt;/b&gt;</span>');
  assert.equal(Uitkomst.regelHtml(null), '');
  assert.equal(Uitkomst.regelHtml({ tekst: '', toon: 'winst' }), '');
});

test('uitkomst: de sleutel van een knop is de definitie die hem opent, anders knop:<id>', () => {
  const Acties = require('../app/acties.js');
  assert.equal(Uitkomst.sleutelVoorKnop('open_duel', Acties), 'duel');
  assert.equal(Uitkomst.sleutelVoorKnop('bamischijf_offer', Acties), 'aanval');
  assert.equal(Uitkomst.sleutelVoorKnop('visioen_herworp', Acties), 'knop:visioen_herworp');
  assert.equal(Uitkomst.sleutelVoorKnop('open_duel', null), 'knop:open_duel');
});

test('uitkomst: de tegel van Vandaag hoort bij de actie in de beurt van vóór de tik', () => {
  const Acties = require('../app/acties.js');
  const van = (id) => Uitkomst.sleutelVoorKnop(id, Acties);
  const acties = [{ action_id: 'open_raadpleeg', tekst: 'Raadpleeg' }, { action_id: 'open_duel', tekst: '⚔️ Duelleren' }];
  assert.deepEqual(Uitkomst.tegelVoor('duel', acties, van), { actie: 'open_duel', tekst: '⚔️ Duelleren' });
  assert.equal(Uitkomst.tegelVoor('roof', acties, van), null, 'stond niet in de beurt: geen tegel om vast te houden');
});

test('uitkomst: voorTegels geeft de uitkomst per knop van de beurt, plus een tegel die intussen uit de beurt viel', () => {
  const Acties = require('../app/acties.js');
  const van = (id) => Uitkomst.sleutelVoorKnop(id, Acties);
  const items = {
    duel: { tekst: 'Gewonnen · +3', toon: 'winst', tijd: NU, tegel: { actie: 'open_duel', tekst: '⚔️ Duelleren' } },
    offer: { tekst: 'Verloren · −2', toon: 'verlies', tijd: NU, tegel: { actie: 'open_offer', tekst: '🎲 Offeren' } },
    roof: { tekst: 'Gedaan', toon: 'neutraal', tijd: NU }, // geen tegel: hoort niet op Vandaag
  };
  const nu = Uitkomst.voorTegels(items, [{ action_id: 'open_duel', tekst: '⚔️ Duelleren' }], van);
  assert.equal(nu.open_duel.tekst, 'Gewonnen · +3');
  assert.equal(nu.open_duel.geest, undefined, 'staat nog in de beurt: geen geest');
  assert.equal(nu.open_offer.geest, true, 'de daglimiet is op: de tegel blijft als gedaan');
  assert.equal(nu.open_offer.tegel.tekst, '🎲 Offeren');
  assert.equal(Object.keys(nu).length, 2);
});

// ── De slimme standaard (app/actiescherm.js): het geheugen kg_laatste, met de ranglijst als terugval ──
const Actiescherm = require('../app/actiescherm.js');
const Acties = require('../app/acties.js');
const def = (id) => Acties.ACTIES.find((d) => d.id === id);
const LEDEN = [ // zoals lib/appstand.js: op punten, hoogste eerst
  { id: 'UC', naam: 'Charlie', rang: 'Frituurridder', punten: 30 },
  { id: 'UB', naam: 'Bravo', rang: 'Paneerknecht', punten: 12 },
  { id: 'UA', naam: 'Alfa', rang: 'Paneerknecht', punten: 8 },
  { id: 'UD', naam: 'Delta', rang: 'Kruimel', punten: 3 },
];
const standVan = (punten = 8, ik = 'UA', leden = LEDEN) => ({ ik: { id: ik, naam: 'Alfa', punten }, leden });

test('standaard: zonder geheugen is de tegenstander het lid direct boven u, anders direct onder u', () => {
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(), null), { tegen: 'UB' });
  assert.deepEqual(Actiescherm.standaardVoor(def('roof'), standVan(), {}), { doelwit: 'UB' });
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(30, 'UC'), null), { tegen: 'UB' }, 'bovenaan: het lid eronder');
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(8, 'UA', [LEDEN[2]]), null), {}, 'alleen: niemand');
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), null, null), {}, 'zonder stand niets');
  // Geen tegenstander-veld: geen rivaal (een gunst of gele kaart aan de rivaal is geen goede gok).
  assert.deepEqual(Actiescherm.standaardVoor(def('gunnen'), standVan(), null), {});
  assert.deepEqual(Actiescherm.standaardVoor(def('gelekaart'), standVan(), null), {});
});

test('standaard: het geheugen wint, maar alleen met een lid dat er nog is (en niet uzelf)', () => {
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(), { lid: 'UD' }), { tegen: 'UD' });
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(), { lid: 'UZ' }), { tegen: 'UB' }, 'vertrokken: de terugval');
  assert.deepEqual(Actiescherm.standaardVoor(def('duel'), standVan(), { lid: 'UA' }), { tegen: 'UB' }, 'uzelf telt niet');
  assert.deepEqual(Actiescherm.standaardVoor(def('gunnen'), standVan(), { lid: 'UC' }), { lid: 'UC' });
  assert.deepEqual(Actiescherm.standaardVoor(def('eer'), standVan(), { leden: ['UB', 'UZ', 'UA', 'UC'] }), { leden: ['UB', 'UC'] });
  assert.deepEqual(Actiescherm.standaardVoor(def('eer'), standVan(), { leden: ['UZ'] }), {});
  assert.deepEqual(Actiescherm.standaardVoor(def('gok'), standVan(), { keuze: 'slap' }), { keuze: 'slap' });
  assert.deepEqual(Actiescherm.standaardVoor(def('gok'), standVan(), { keuze: 'zompig' }), {}, 'geen optie meer');
});

test('standaard: een bewuste standaard van de definitie (waarde) blijft, ook met geheugen', () => {
  // troon uitdagen kost 3 punten, aanval met offer 1, anoniem fluisteren 1: nooit vanzelf.
  assert.deepEqual(Actiescherm.standaardVoor(def('troon'), standVan(), { keuze: 'uitdagen' }), {});
  assert.deepEqual(Actiescherm.standaardVoor(def('aanval'), standVan(), { keuze: 'offer' }), {});
  assert.deepEqual(Actiescherm.standaardVoor(def('fluister'), standVan(), { lid: 'UB', keuze: 'ja' }), { lid: 'UB' });
  assert.deepEqual(Actiescherm.standaardVoor(def('kroniek'), standVan(), { aantal: 7 }), {});
});

test('standaard: een inzet nooit hoger dan de bot toestaat: hoogstens min(10, helft), minstens het minimum', () => {
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(40), { aantal: 25 }), { aantal: 10 });
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(8), { aantal: 7 }), { aantal: 4 });
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(8), { aantal: 3 }), { aantal: 3 });
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(8), null), { aantal: 1 }, 'zonder geheugen het minimum');
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(1), { aantal: 5 }), { aantal: 1 }, 'met 1 punt mag 1 (de bot staat het toe)');
  assert.deepEqual(Actiescherm.standaardVoor(def('offer'), standVan(0), { aantal: 5 }), { aantal: '' }, 'bij 0 punten niets voorgevuld');
  // Geen inzet (een bod): het geheugen, anders het minimum.
  assert.deepEqual(Actiescherm.standaardVoor(def('bied'), standVan(8), { aantal: 15 }), { bod: 15 });
  assert.deepEqual(Actiescherm.standaardVoor(def('bied'), standVan(8), null), { bod: 1 });
});

test('standaard: wat onthouden wordt, per soort veld, zonder tekst', () => {
  assert.deepEqual(Actiescherm.laatsteUit(def('duel'), { tegen: 'UB' }), { lid: 'UB' });
  assert.deepEqual(Actiescherm.laatsteUit(def('offer'), { aantal: 3 }), { aantal: 3 });
  assert.deepEqual(Actiescherm.laatsteUit(def('eer'), { leden: ['UB', 'UC'], reden: 'geheim' }), { leden: ['UB', 'UC'] }, 'nooit de reden');
  assert.deepEqual(Actiescherm.laatsteUit(def('fluister'), { lid: 'UB', tekst: 'pst', anoniem: 'ja' }), { lid: 'UB', keuze: 'ja' });
  assert.equal(Actiescherm.laatsteUit(def('sus'), {}), null);
  assert.equal(Actiescherm.laatsteUit(def('offer'), { aantal: NaN }), null);
});

test('standaard: kg_laatste houdt per definitie het laatste, en blijft klein', () => {
  const a = Actiescherm.metLaatste(null, 'duel', { lid: 'UB' });
  assert.deepEqual(a, { duel: { lid: 'UB' } });
  const b = Actiescherm.metLaatste(JSON.stringify(a), 'offer', { aantal: 3 });
  assert.deepEqual(b, { duel: { lid: 'UB' }, offer: { aantal: 3 } });
  assert.deepEqual(Actiescherm.leesLaatste('{kapot'), {});
  assert.deepEqual(Actiescherm.leesLaatste({ duel: { lid: 'UB' }, x: 'nee' }), { duel: { lid: 'UB' } });
  let groot = null;
  for (let i = 0; i < 80; i += 1) groot = Actiescherm.metLaatste(groot, `d${i}`, { aantal: i });
  assert.ok(Object.keys(groot).length <= 40, 'hoogstens 40 definities');
  assert.deepEqual(groot.d79, { aantal: 79 }, 'de nieuwste blijft');
});

test('één tik: is alles ingevuld, dan zegt de grote knop wat er gebeurt', () => {
  const ctx = Actiescherm.maakCtx({ stand: standVan() });
  assert.equal(Actiescherm.knopZin(def('duel'), { tegen: 'UB' }, ctx), 'Daag Bravo uit');
  assert.equal(Actiescherm.knopZin(def('roof'), { doelwit: 'UC' }, ctx), 'Beroof Charlie');
  assert.equal(Actiescherm.knopZin(def('offer'), { aantal: 3 }, ctx), 'Offer · 3 pt');
  assert.equal(Actiescherm.knopZin(def('bied'), { bod: 12 }, ctx), 'Bied · 12 pt');
  assert.equal(Actiescherm.knopZin(def('gok'), { keuze: 'krokant' }, ctx), 'Gok op krokant');
  assert.equal(Actiescherm.knopZin(def('troon'), { soort: 'uitdagen' }, ctx), 'Grijp de kroon · 3 pt');
  assert.equal(Actiescherm.knopZin(def('troon'), { soort: 'aanschouwen' }, ctx), 'Aanschouw de troon');
  assert.equal(Actiescherm.knopZin(def('aanval'), { soort: 'offer' }, ctx), 'Val aan met een offer · 1 pt');
  assert.equal(Actiescherm.knopZin(def('gunnen'), { lid: 'UD' }, ctx), 'Gun Delta een kroketpunt · 1 pt');
  assert.equal(Actiescherm.knopZin(def('fluister'), { lid: 'UB', tekst: 'x', anoniem: 'ja' }, ctx), 'Fluister anoniem naar Bravo · 1 pt');
  assert.equal(Actiescherm.knopZin(def('fluister'), { lid: 'UB', tekst: 'x', anoniem: 'nee' }, ctx), 'Fluister naar Bravo');
  // Zonder zin, of als de zin niets geeft: de gewone knoptekst.
  assert.equal(Actiescherm.knopZin(def('sus'), {}, ctx), 'Vrede stichten');
  assert.equal(Actiescherm.knopZin({ titel: 'T', knop: 'K', zin: () => { throw new Error('x'); } }, {}, ctx), 'K');
});

test('één tik: de standaard verandert niets aan wat de bot krijgt (naar blijft gelijk voor dezelfde waarden)', () => {
  const ctx = Actiescherm.maakCtx({ stand: standVan() });
  assert.deepEqual(def('duel').naar({ tegen: 'UB' }, ctx), { commando: 'duel Bravo' });
  assert.deepEqual(def('offer').naar({ aantal: 9999 }, ctx), { commando: 'offer 9999' }, 'de app kapt zelf niets af');
});

test('een lege getalkiezer (geen voorinvulling) geeft geen getal, dus geen uitkomst', () => {
  const html = Actiescherm.veldHtml(def('offer').velden[0], { stand: standVan(0), vooraf: { aantal: '' } });
  assert.match(html, /<output class="inv-cijfer" aria-live="polite">–<\/output>/);
  const Invoer = require('../app/invoer.js');
  assert.ok(Number.isNaN(Invoer.waardenUit([{ naam: 'aantal', soort: 'getal', waarde: '–' }]).aantal));
  assert.ok(Actiescherm.uitkomstVan(def('offer'), { aantal: NaN }, Actiescherm.maakCtx({})).leeg, 'de knop blijft uit');
  assert.equal(Invoer.stap('–', 1, { min: 1 }), 1, 'een tik op plus begint bij het minimum');
  const gewoon = Actiescherm.veldHtml(def('offer').velden[0], { stand: standVan(8), vooraf: { aantal: 3 } });
  assert.match(gewoon, />3<\/output>/);
});
