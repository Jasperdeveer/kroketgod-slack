// De Tempel 3, F6: Spelen in vijf groepskaarten met modusknoppen (chips) in plaats van losse tegels. Alleen presentatie:
// de definities (app/acties.js) en hun naar() blijven gelijk, een chip opent het actievel van precies die definitie.
// Alleen de seedleden UA..UF (Alfa..Foxtrot).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Acties = require('../app/acties.js');
const Spelen = require('../app/spelen.js');

const { ACTIES } = Acties;
const { GROEPEN, spelenHtml, naslagHtml } = Spelen;

const css = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.css'), 'utf8');
const regelVan = (sel) => {
  const m = css.match(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  return m ? m[2] : '';
};

const NU = Date.UTC(2026, 11, 17, 11, 0); // donderdag 17 december 2026, 12:00 in Amsterdam
const LEDEN = [['UA', 'Alfa', 16], ['UB', 'Bravo', 14], ['UC', 'Charlie', 9], ['UD', 'Delta', 7], ['UE', 'Echo', 3], ['UF', 'Foxtrot', 2]]
  .map(([id, naam, punten]) => ({ id, naam, punten, rang: 'Leerling', emoji: '🥔' }));
const stand = (over = {}) => ({
  ik: { id: 'UA', naam: 'Alfa', punten: 16, roem: 3, positie: 1, van: 6 },
  leden: LEDEN,
  beurt: {
    opdrachten: [],
    acties: [
      { action_id: 'open_duel', tekst: '⚔️ Duelleren', status: 'Nog 1 duel vandaag' },
      { action_id: 'open_roof', tekst: '🥷 Roven', status: '' },
      { action_id: 'open_offer', tekst: '🎲 Offeren', status: 'Nog 2 offers vandaag' },
    ],
    status: [],
    deadlines: [],
  },
  rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
  commandos: [],
  ...over,
});

// De kaarten van de oude tab (vóór F6): een eigen definitie met tab spelen in Strijd, Geluk of Handel, of een definitie
// die via ook: bij Spelen hoorde (gunnen). De naslag (sectie naslag) was geen kaart maar een rij.
const OUDE_SPELLEN = ACTIES.filter((d) => (d.tab === 'spelen' && ['strijd', 'geluk', 'handel'].includes(d.sectie))
  || (d.ook || []).some((o) => o && o.tab === 'spelen')).map((d) => d.id);

// De groepen zoals Spelen ze tekent: { groep: [ids van de chips, in volgorde] }, met de chips achter "meer" apart.
function groepenUit(html) {
  const uit = {};
  for (const [, id, binnen] of html.matchAll(/<section class="sp-groep[^"]*"[^>]*data-sp-groep="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)) {
    const meer = (/<ul class="[^"]*sp-chips--meer[^"]*"[^>]*>([\s\S]*?)<\/ul>/.exec(binnen) || [])[1] || '';
    const ids = (s) => [...s.matchAll(/data-sp-open="([^"]+)"/g)].map((m) => m[1]);
    uit[id] = { alle: ids(binnen), meer: ids(meer) };
  }
  return uit;
}

test('F6 groepen: vijf groepen met precies de indeling van de brief', () => {
  assert.deepEqual(GROEPEN.map((g) => [g.id, g.titel, g.spellen, g.meer || []]), [
    ['strijd', 'Strijd', ['duel', 'roof', 'troon'], []],
    ['geluk', 'Geluk', ['casino', 'offer', 'gok'], []],
    ['handel', 'Handel', ['winkel', 'bied', 'veiling_bod', 'gunnen', 'invite', 'gasten', 'paneer'], []],
    ['samen', 'Samen', ['aanval', 'bingo', 'alliantie'], ['alliantie']],
    ['oordeel', 'Oordeel', ['gelekaart', 'klacht', 'tribunaal', 'zondebok'], ['tribunaal', 'zondebok']],
  ]);
  for (const g of GROEPEN) {
    assert.ok(g.icoon && g.regel, `${g.id}: icoon en een regel voor als er geen stand is`);
    for (const id of g.meer || []) assert.ok(g.spellen.includes(id), `${g.id}: ${id} achter meer hoort in de groep`);
  }
});

test('F6 groepen: de indeling is volledig, elk spel van de oude Spelen-tab zit in precies één groep, niets kwijt', () => {
  // Controle: dit zijn de negentien kaarten van de oude tab.
  assert.deepEqual([...OUDE_SPELLEN].sort(), ['aanval', 'alliantie', 'bied', 'bingo', 'casino', 'duel', 'gasten', 'gelekaart', 'gok',
    'gunnen', 'invite', 'offer', 'paneer', 'roof', 'tribunaal', 'troon', 'veiling_bod', 'winkel', 'zondebok']);
  const inGroep = GROEPEN.flatMap((g) => g.spellen);
  assert.equal(new Set(inGroep).size, inGroep.length, 'geen spel in twee groepen');
  for (const id of OUDE_SPELLEN) assert.equal(inGroep.filter((x) => x === id).length, 1, `${id} zit niet in precies één groep`);
  for (const id of inGroep) assert.ok(ACTIES.some((d) => d.id === id), `${id} is geen definitie`);
  // Wat er bij komt, is alleen de klacht (een definitie van Het Rijk, hoort bij de gele kaart).
  assert.deepEqual(inGroep.filter((id) => !OUDE_SPELLEN.includes(id)), ['klacht']);
});

test('F6 groepen: getekend staat elk spel als chip in precies één groepskaart, in de volgorde van de brief', () => {
  const html = spelenHtml(stand(), [], { nu: NU });
  const g = groepenUit(html);
  assert.deepEqual(Object.keys(g), ['strijd', 'geluk', 'handel', 'samen', 'oordeel']);
  const chips = Object.values(g).flatMap((x) => x.alle);
  // veiling_bod (Snel bieden) staat er alleen als de Home de biedknoppen heeft; zonder veiling geen dode chip.
  for (const id of [...OUDE_SPELLEN, 'klacht'].filter((x) => x !== 'veiling_bod')) {
    assert.equal(chips.filter((x) => x === id).length, 1, `${id}: niet precies één chip`);
  }
  assert.ok(!chips.includes('veiling_bod'));
  assert.deepEqual(g.handel.alle, ['winkel', 'bied', 'gunnen', 'invite', 'gasten', 'paneer']);
  // De oude losse rasters zijn weg.
  assert.doesNotMatch(html, /data-sp-sectie="(strijd|geluk|handel)"/);
  assert.ok(html.indexOf('sp-uitgelicht') < html.indexOf('data-sp-groep="strijd"'), 'Uitgelicht blijft bovenaan');
});

test('F6 groepen: snel bieden verschijnt als chip zodra de veiling biedknoppen in de Home heeft', () => {
  const home = [{ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: '💰 Bied +1' }, action_id: 'veiling_bied_1' }] }];
  const g = groepenUit(spelenHtml(stand(), home, { nu: NU }));
  assert.deepEqual(g.handel.alle, ['winkel', 'bied', 'veiling_bod', 'gunnen', 'invite', 'gasten', 'paneer']);
});

test('F6 chips: elke chip is een echte knop die precies zijn definitie opent, met een korte naam', () => {
  const html = spelenHtml(stand(), [], { nu: NU });
  const NAAM = {
    duel: 'Duel', roof: 'Roof', troon: 'Troon', casino: 'Casino', offer: 'Vetbad', gok: 'Kroketgok', winkel: 'Winkel', bied: 'Veiling',
    gunnen: 'Gunnen', invite: 'Uitnodigen', gasten: 'Gasten', paneer: 'Paneren', aanval: 'Weekvijand', bingo: 'Bingo',
    alliantie: 'Verbond', gelekaart: 'Gele kaart', klacht: 'Klacht', tribunaal: 'Tribunaal', zondebok: 'Zondebok',
  };
  for (const [id, naam] of Object.entries(NAAM)) {
    const d = ACTIES.find((x) => x.id === id);
    const re = new RegExp(`<button type="button" class="sp-chip[^"]*" data-sp-open="${id}"><span class="sp-chip-kop"><span class="sp-icoon" aria-hidden="true">${d.icoon}</span><span class="sp-titel">${naam}</span></span>`);
    assert.match(html, re, `${id}: chip met ${naam}`);
  }
  assert.equal(Spelen.chipNaam(ACTIES.find((x) => x.id === 'veiling_bod')), 'Snel bieden');
  assert.equal(Spelen.chipNaam({ id: 'nieuw', titel: 'Een nieuw spel' }), 'Een nieuw spel', 'zonder korte naam: de titel');
});

test('F6 meer: alleen zondebok, alliantie en tribunaal staan achter "meer", een knop met aria-expanded', () => {
  const html = spelenHtml(stand(), [], { nu: NU });
  const g = groepenUit(html);
  assert.deepEqual(Object.values(g).flatMap((x) => x.meer).sort(), ['alliantie', 'tribunaal', 'zondebok']);
  for (const id of ['samen', 'oordeel']) {
    assert.match(html, new RegExp(`<button type="button" class="sp-meer" data-sp-meer="${id}" aria-expanded="false" aria-controls="sp-meer-${id}">`));
    assert.match(html, new RegExp(`<ul class="sp-chips sp-chips--meer tl-raster" id="sp-meer-${id}" hidden>`));
  }
  for (const id of ['strijd', 'geluk', 'handel']) assert.doesNotMatch(html, new RegExp(`data-sp-meer="${id}"`), `${id} heeft geen meer`);
  // Achter meer staat in de HTML (een tik, geen vel), dus nooit weg.
  for (const id of ['alliantie', 'tribunaal', 'zondebok']) assert.match(html, new RegExp(`data-sp-open="${id}"`));
});

test('F6 meer: open alleen voor de gekozen groepen; "toon alles" van Overig klapt geen meer open', () => {
  const open = spelenHtml(stand(), [], { nu: NU, meer: ['oordeel'] });
  assert.match(open, /data-sp-meer="oordeel" aria-expanded="true" aria-controls="sp-meer-oordeel">/);
  assert.match(open, /<ul class="sp-chips sp-chips--meer tl-raster" id="sp-meer-oordeel">/);
  assert.match(open, /<span class="sp-meer-tekst">Minder<\/span>/);
  assert.match(open, /data-sp-meer="samen" aria-expanded="false"/);
  assert.match(open, /id="sp-meer-samen" hidden>/);
  assert.match(open, /<span class="sp-meer-tekst">Meer · 1<\/span>/);
  // alles is de knop "toon alles" van Overig: die laat meer met rust (anders zou meer niet meer dicht kunnen).
  const alles = spelenHtml(stand(), [], { nu: NU, alles: true });
  assert.match(alles, /data-sp-meer="oordeel" aria-expanded="false"/);
  assert.match(alles, /id="sp-meer-oordeel" hidden>/);
});

test('F6 stand: één regel per groep, de eerste statusregel van de bot, anders de vaste regel van de groep', () => {
  const html = spelenHtml(stand(), [], { nu: NU });
  const regel = (id) => (new RegExp(`data-sp-groep="${id}"[\\s\\S]*?<p class="sp-groep-stand">([^<]*)</p>`).exec(html) || [])[1];
  assert.equal(regel('strijd'), 'Nog 1 duel vandaag');
  assert.equal(regel('geluk'), 'Nog 2 offers vandaag');
  for (const g of GROEPEN.filter((x) => ['handel', 'samen', 'oordeel'].includes(x.id))) assert.equal(regel(g.id), g.regel, g.id);
  // De chip met de regel van de kop herhaalt hem niet zichtbaar (sp-chip--kop); een chip zonder stand heeft geen pil in
  // beeld (sp-chip--stil). In de HTML staat de status wel (de uitkomstregel van F5 blijft gelijk).
  assert.match(html, /<button type="button" class="sp-chip sp-chip--kop" data-sp-open="duel">[\s\S]*?<span class="sp-status">Nog 1 duel vandaag<\/span><\/button>/);
  // Een knop die klaarstaat zonder tekst van de bot: intern "klaar" (klasse sp-status--klaar), in beeld "open".
  assert.match(html, /<button type="button" class="sp-chip" data-sp-open="roof">[\s\S]*?<span class="sp-status sp-status--klaar">open<\/span><\/button>/);
  assert.equal(Spelen.statusVan(ACTIES.find((d) => d.id === 'roof'), stand()), 'klaar', 'de waarde zelf blijft klaar');
  assert.match(html, /<button type="button" class="sp-chip sp-chip--stil" data-sp-open="troon">[\s\S]*?<span class="sp-status">—<\/span><\/button>/);
});

test('F6 stand: alleen de chip waar de kop zijn regel vandaan heeft, verbergt hem; een gelijke regel elders blijft staan', () => {
  const s = stand({ beurt: { ...stand().beurt, acties: [
    { action_id: 'open_duel', status: 'Nog 1 vandaag' }, { action_id: 'open_roof', status: 'Nog 1 vandaag' }] } });
  const html = spelenHtml(s, [], { nu: NU });
  assert.match(html, /<button type="button" class="sp-chip sp-chip--kop" data-sp-open="duel">/);
  assert.match(html, /<button type="button" class="sp-chip" data-sp-open="roof">[\s\S]*?<span class="sp-status">Nog 1 vandaag<\/span><\/button>/);
});

test('F6 stand: ook een statusregel van een spel achter meer komt in de kop van zijn groep', () => {
  const s = stand({ beurt: { ...stand().beurt, status: { tribunaal_voor: 'De stemming loopt' } } });
  const html = spelenHtml(s, [], { nu: NU, acties: [...ACTIES.filter((d) => d.id !== 'tribunaal'),
    { ...ACTIES.find((d) => d.id === 'tribunaal'), sleutels: ['cmd:tribunaal', 'knop:tribunaal_voor'] }] });
  assert.match(html, /data-sp-groep="oordeel"[\s\S]*?<p class="sp-groep-stand">De stemming loopt<\/p>/);
});

test('F6 uitkomst: de uitkomstregel van F5 staat op de chip', () => {
  const WINST = { tekst: 'Gewonnen · +3', toon: 'winst', tijd: NU };
  const html = spelenHtml(stand(), [], { nu: NU, uitkomsten: { offer: WINST, roof: WINST, troon: { ...WINST, toon: 'neutraal', tekst: 'Gedaan' } } });
  assert.match(html, /data-sp-open="offer">[\s\S]*?<span class="sp-status">Nog 2 offers vandaag<\/span><span class="uk-regel uk-regel--winst">Gewonnen · \+3<\/span><\/button>/);
  // Zonder stand maar met een uitkomst: alleen de uitkomstregel in beeld. De pil ("gedaan", voor de F5-uitkomst in de HTML)
  // is verborgen zoals bij een stille chip, anders stond er "gedaan" én "Gedaan".
  assert.match(html, /<button type="button" class="sp-chip sp-chip--stil" data-sp-open="troon">[\s\S]*?<span class="sp-status">gedaan<\/span><span class="uk-regel uk-regel--neutraal">Gedaan<\/span><\/button>/);
  // Met een stand blijven pil en regel allebei (de stand zegt iets anders dan de uitkomst).
  assert.match(html, /<button type="button" class="sp-chip" data-sp-open="roof">[\s\S]*?<span class="sp-status sp-status--klaar">open<\/span><span class="uk-regel uk-regel--winst">Gewonnen · \+3<\/span><\/button>/);
  assert.match(regelVan('.sp-chip--stil .sp-status, .sp-chip--kop .sp-status'), /display:\s*none/);
});

// Fixronde 1 (privacy): Spelen is de tab die leden aan elkaar laten zien. Een daad waarvan de afzender verborgen blijft
// (de anonieme klacht, de anonieme voordracht voor een gele kaart of een tribunaal, de zondebok "uit eigen goddelijke wil")
// mag daar geen spoor laten: geen uitkomstregel en geen "gedaan".
test('F6 anoniem: een anonieme daad laat geen spoor op Spelen, een duel wel', () => {
  const G = { tekst: 'Gedaan', toon: 'neutraal', tijd: NU };
  const uitkomsten = { klacht: G, gelekaart: G, tribunaal: G, zondebok: G, duel: { tekst: 'Gewonnen · +2', toon: 'winst', tijd: NU } };
  const html = spelenHtml(stand(), [], { nu: NU, uitkomsten, meer: ['oordeel'] });
  const chip = (id) => (new RegExp(`<button type="button" class="sp-chip[^"]*" data-sp-open="${id}">[\\s\\S]*?</button>`).exec(html) || [])[0] || '';
  for (const id of ['klacht', 'gelekaart', 'tribunaal', 'zondebok']) {
    assert.ok(chip(id), `${id} staat er`);
    assert.doesNotMatch(chip(id), /gedaan|uk-regel/i, `${id} verraadt wie het deed`);
    assert.match(chip(id), /^<button type="button" class="sp-chip sp-chip--stil"/, `${id} is een stille chip`);
  }
  assert.match(chip('duel'), /<span class="uk-regel uk-regel--winst">Gewonnen · \+2<\/span><\/button>$/);
  assert.deepEqual([...Spelen.ANONIEM].sort(), ['gelekaart', 'klacht', 'tribunaal', 'zondebok']);
});

test('F6 anoniem: ook als uitgelichte kaart laat een anonieme daad geen spoor', () => {
  // Alleen de zondebok staat bij de commando's: dan is hij het eerste gevecht, dus de uitgelichte kaart.
  const s = stand({ beurt: { opdrachten: [], acties: [], status: [], deadlines: [] }, commandos: [{ woord: 'zondebok' }] });
  const html = spelenHtml(s, [], { nu: NU, uitkomsten: { zondebok: { tekst: 'Gedaan', toon: 'neutraal', tijd: NU } } });
  assert.match(html, /class="sp-uitgelicht[^"]*" data-sp-open="zondebok"/, 'controle: de zondebok is uitgelicht');
  assert.doesNotMatch(html, /gedaan|uk-regel/i);
});

test('F6 vangnet: een spel-definitie die (nog) in geen groep staat, valt bij de groep van haar sectie, nooit weg', () => {
  const nieuw = { id: 'kroketrace', titel: 'De Kroketrace', icoon: '🏁', tab: 'spelen', sectie: 'geluk', sleutels: ['cmd:kroketrace'], naar: () => ({ commando: 'kroketrace' }) };
  const vreemd = { id: 'raadsel', titel: 'Het Raadsel', icoon: '❓', tab: 'spelen', sectie: 'iets', sleutels: ['cmd:raadsel'], naar: () => ({ commando: 'raadsel' }) };
  const g = groepenUit(spelenHtml(stand(), [], { nu: NU, acties: [...ACTIES, nieuw, vreemd] }));
  assert.deepEqual(g.geluk.alle, ['casino', 'offer', 'gok', 'kroketrace']);
  assert.ok(Object.values(g).some((x) => x.alle.includes('raadsel')), 'een onbekende sectie valt ook ergens');
  // De naslag-definities van Spelen zijn geen chip.
  for (const id of ['casino_naslag', 'gasten_naslag', 'veiling', 'kvdd']) assert.ok(!Object.values(g).some((x) => x.alle.includes(id)), id);
});

test('F6 vangnet: een definitie die de stand verbergt, of een groep zonder spellen, tekent niets', () => {
  const acties = ACTIES.map((d) => (['gelekaart', 'klacht', 'tribunaal', 'zondebok'].includes(d.id) ? { ...d, zichtbaar: () => false } : d));
  const html = spelenHtml(stand(), [], { nu: NU, acties });
  assert.doesNotMatch(html, /data-sp-groep="oordeel"/);
  assert.doesNotMatch(html, /data-sp-open="(gelekaart|klacht|tribunaal|zondebok)"/);
});

const MENU_SPEL = { type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_spel',
  options: [['casino', '🎰 Casino'], ['veiling', '🔨 Veiling'], ['bingokaart', '🎯 Bingokaart'], ['kvdd', '🥖 Kroket van de dag'], ['gasten', '🚪 Gasten'], ['winkel', '🏪 Winkel']]
    .map(([value, text]) => ({ text: { type: 'plain_text', text }, value })) }] };

test('F6 naslag: Spelen heeft één ingang Naslag in plaats van de rijen; de lijst heeft elke optie van het menu Spellen', () => {
  const html = spelenHtml(stand(), [MENU_SPEL], { nu: NU });
  assert.match(html, /<button type="button" class="rj-actie sp-naslag-ingang" data-sp-naslag="1">/);
  assert.match(html, /<span class="rj-actie-titel">Naslag<\/span><small>6 vensters: Casino, Veiling, Bingokaart …<\/small>/);
  assert.doesNotMatch(html, /data-sp-nkeuze=/, 'de rijen staan niet meer in de tab');
  const lijst = naslagHtml(stand(), [MENU_SPEL]);
  for (const v of ['casino', 'veiling', 'bingokaart', 'kvdd', 'gasten', 'winkel']) {
    assert.match(lijst, new RegExp(`<button type="button" class="rj-actie" data-sp-nmenu="home_menu_spel" data-sp-nkeuze="${v}">`), v);
  }
  assert.match(lijst, /Kroket van de dag/);
  // Zonder menu geen ingang en een lege lijst.
  assert.doesNotMatch(spelenHtml(stand(), [], { nu: NU }), /data-sp-naslag/);
  assert.equal(naslagHtml(stand(), []), '');
  // Wat in de naslag staat, komt niet in Overig.
  assert.doesNotMatch(spelenHtml(stand({ commandos: [] }), [MENU_SPEL], { nu: NU, alles: true }), /data-sp-overig="menu:/);
});

test('F6 veilig: alles ontsnapt, geen style=, en elke chip en meer-knop is een <button type="button">', () => {
  const kwaad = { id: 'kwaad"><img src=x>', titel: '<b>kwaad</b>', icoon: '"><i>', tab: 'spelen', sectie: 'strijd', sleutels: ['cmd:kwaad'], naar: () => ({ commando: 'x' }) };
  const s = stand({ beurt: { ...stand().beurt, acties: [{ action_id: 'open_duel', status: '<script>x</script>' }] } });
  const m = { type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_spel', options: [{ text: { type: 'plain_text', text: '<img src=y>' }, value: '"><b>' }] }] };
  const html = spelenHtml(s, [m], { nu: NU, acties: [...ACTIES, kwaad] }) + naslagHtml(s, [m]);
  assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes('<b>') && !html.includes('<i>'));
  assert.doesNotMatch(html, /style=/);
  const knoppen = html.match(/<[a-z]+[^>]*class="sp-(chip|meer)(?=[\s"])[^>]*>/g) || [];
  assert.ok(knoppen.length > 20, `te weinig chips: ${knoppen.length}`);
  for (const t of knoppen) assert.match(t, /^<button type="button" /, t);
});

// De raidwapens en het kanon (wapen_kies, wapen_koop_*, kanon_inleg) hebben geen definitie: ze staan op het raidbord in het
// kanaal (bouwRaidBlocks, in de app de tab Kanaal via de bloklaag) en wapen_koop_* ook in het venster van de winkel
// (arsenaalBlocks onder NASLAG winkel). De groepen veranderen die wegen niet: de chips Winkel en Weekvijand sturen nog precies
// wat ze stuurden, en geen chip of naslag claimt de sleutels van het raidbord.
test('F6 raidwapens: de Winkel-chip opent het venster met de wapens, de Weekvijand-chip de aanval, zoals voorheen', () => {
  const html = spelenHtml(stand(), [MENU_SPEL], { nu: NU });
  const g = groepenUit(html);
  assert.ok(g.handel.alle.includes('winkel') && g.samen.alle.includes('aanval'));
  const def = (id) => ACTIES.find((d) => d.id === id);
  assert.deepEqual(def('winkel').naar({}, {}), { actie: { action_id: 'home_menu_spel', keuze: 'winkel' } });
  assert.deepEqual(def('winkel').naar({}, { knop: { action_id: 'naslag_winkel' } }), { actie: { action_id: 'naslag_winkel' } });
  assert.deepEqual(def('aanval').sleutels, ['cmd:aanval', 'knop:bamischijf_aanval', 'knop:bamischijf_offer']);
  for (const k of ['knop:wapen_kies', 'knop:wapen_koop_vliegenmepper', 'menu:wapen_kies', 'menu:kanon_inleg']) {
    assert.equal(Acties.plekVan(k), null, `${k} heeft (nog steeds) geen eigen definitie: de bloklaag tekent hem`);
  }
  assert.ok(naslagHtml(stand(), [MENU_SPEL]).includes('data-sp-nkeuze="winkel"'), 'en de winkel staat ook in de naslag');
});

// ── De schil: chips en meer zijn tikdoelen van minstens 44px met zichtbare focus; nieuwe tinten als token ──

test('F6 schil: chips en meer zijn minstens 44px hoog, met zichtbare focus en een eigen tint per groep', () => {
  for (const sel of ['.sp-chip', '.sp-meer']) {
    const h = Number((regelVan(sel).match(/min-height:\s*(\d+)px/) || [])[1]);
    assert.ok(h >= 44, `${sel}: min-height ${h}`);
  }
  assert.match(css, /\.sp-chip:focus-visible[^{]*\{[^}]*outline:\s*2px solid/);
  assert.match(css, /\.sp-meer:focus-visible[^{]*\{[^}]*outline:\s*2px solid/);
  assert.match(css, /--soort-samen:\s*#[0-9a-f]{6};/i);
  assert.match(css, /--soort-oordeel:\s*#[0-9a-f]{6};/i);
  for (const g of GROEPEN) assert.match(css, new RegExp(`\\.sp-groep--${g.id}\\s*\\{[^}]*--soort:\\s*var\\(--soort-${g.id}\\)`), g.id);
  assert.match(regelVan('.sp-chip--stil .sp-status, .sp-chip--kop .sp-status'), /display:\s*none/);
});

test('F6 schil: VERSIE is minstens tempel-schil-15', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'app', 'sw.js'), 'utf8');
  const m = /const VERSIE = 'tempel-schil-(\d+)';/.exec(sw);
  assert.ok(m, 'geen VERSIE');
  assert.ok(Number(m[1]) >= 15, `VERSIE ${m[1]}`);
});

// ── In de browser (vm met een nep-document): een chip opent zijn definitie, meer klapt open, Naslag duwt een scherm ──
function browser({ stand: st = stand(), home = [MENU_SPEL] } = {}) {
  const vm = require('node:vm');
  const luisteraars = {};
  const el = { innerHTML: '', closest: () => null, contains: () => false, querySelectorAll: () => [], querySelector: () => null };
  const geopend = [];
  const keuzes = [];
  const geduwd = [];
  const kist = {
    document: {
      addEventListener: (t, f) => { (luisteraars[t] = luisteraars[t] || []).push(f); },
      getElementById: (id) => (id === 'spelen' ? el : null),
      createElement: () => ({ className: '', innerHTML: '' }),
      activeElement: null,
    },
    CSS: { escape: (s) => String(s) },
    console,
  };
  kist.window = kist;
  kist.self = kist;
  kist.Opmaak = require('../app/opmaak.js');
  kist.Acties = Acties;
  kist.Vandaag = require('../app/vandaag.js');
  kist.Uitkomst = require('../app/uitkomst.js');
  kist.Tempel = { stand: st, homeBlokken: home, verversing: false, duw: (s) => { geduwd.push(s); return {}; }, toast() {}, fout: () => '' };
  kist.Actiescherm = { open: (id) => geopend.push(id), stuurHomeKeuze: (m, k) => keuzes.push([m, k]) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'spelen.js'), 'utf8'), kist);
  const klik = (dataset) => {
    const knop = { disabled: false, dataset };
    for (const f of luisteraars.click || []) f({ target: { closest: () => knop } });
  };
  kist.Spelen.teken();
  return { el, klik, geopend, keuzes, geduwd, kist, luisteraars };
}

test('F6 browser: een tik op een chip opent het actievel van zijn definitie', () => {
  const b = browser();
  assert.match(b.el.innerHTML, /data-sp-open="offer"/);
  b.klik({ spOpen: 'offer' });
  b.klik({ spOpen: 'aanval' });
  assert.deepEqual(b.geopend, ['offer', 'aanval']);
});

test('F6 browser: "meer" klapt alleen die groep open en weer dicht, ook als Overig alles toont', () => {
  const b = browser();
  b.klik({ spAlles: '1' }); // toon alles in Overig
  assert.match(b.el.innerHTML, /data-sp-meer="oordeel" aria-expanded="false"/);
  b.klik({ spMeer: 'oordeel' });
  assert.match(b.el.innerHTML, /data-sp-meer="oordeel" aria-expanded="true"/);
  assert.match(b.el.innerHTML, /data-sp-meer="samen" aria-expanded="false"/);
  b.klik({ spMeer: 'oordeel' });
  assert.match(b.el.innerHTML, /data-sp-meer="oordeel" aria-expanded="false"/);
  assert.deepEqual(b.geopend, [], 'meer opent geen vel');
});

test('F6 browser: Naslag duwt een scherm met de rijen; een rij daarin opent het venster van de bot', () => {
  const b = browser();
  b.klik({ spNaslag: '1' });
  assert.equal(b.geduwd.length, 1);
  assert.equal(b.geduwd[0].titel, 'Naslag');
  assert.match(b.geduwd[0].inhoud.className, /\bsp-naslag-scherm\b/);
  assert.match(b.geduwd[0].inhoud.innerHTML, /data-sp-nmenu="home_menu_spel" data-sp-nkeuze="kvdd"/);
  b.klik({ spNmenu: 'home_menu_spel', spNkeuze: 'kvdd' });
  assert.deepEqual(b.keuzes, [['home_menu_spel', 'kvdd']]);
});
