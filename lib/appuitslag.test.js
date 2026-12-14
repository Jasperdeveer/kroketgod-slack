'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toon, kanaalVanActie, uitslagKaarten, splits, grapSoort, isAanval } = require('../app/uitslag.js');

test('uitslag: meer punten is feest', () => {
  assert.deepEqual(toon(5, 8), { soort: 'feest', verschil: 3 });
});

test('uitslag: minder is somber, gelijk is neutraal', () => {
  assert.deepEqual(toon(8, 5), { soort: 'somber', verschil: -3 });
  assert.deepEqual(toon(8, 8), { soort: 'neutraal', verschil: 0 });
});

test('uitslag: onbekende punten is neutraal', () => {
  assert.equal(toon(null, 8).soort, 'neutraal');
  assert.equal(toon(8, undefined).soort, 'neutraal');
  assert.equal(toon('x', 8).soort, 'neutraal');
  assert.equal(toon(NaN, 8).soort, 'neutraal');
  assert.equal(toon(null, 8).verschil, 0);
});

// ts is een Slack-tijd in seconden ("1765701234.000100"); vanaf en tot zijn milliseconden (Date.now()).
test('uitslag: kanaalVanActie neemt alleen botberichten binnen het venster', () => {
  const vanaf = 1765701234000;
  const tot = vanaf + 6000;
  const lijst = [
    { ts: '1765701233.900000', bot: true, text: 'te vroeg' },
    { ts: '1765701234.000100', bot: true, text: 'binnen' },
    { ts: '1765701235.500000', bot: false, user: 'UB', text: 'een lid' },
    { ts: '1765701239.999000', bot: true, text: 'laatste' },
    { ts: '1765701240.100000', bot: true, text: 'te laat' },
    { ts: 'kapot', bot: true, text: 'ongeldig' },
    null,
    { ts: '1765701236.000000', bot: true, weg: true },
  ];
  assert.deepEqual(kanaalVanActie(lijst, { vanaf, tot }).map((m) => m.text), ['binnen', 'laatste']);
  assert.deepEqual(kanaalVanActie(null, { vanaf, tot }), []);
});

test('uitslag: kanaalVanActie sorteert op tijd en laat een open einde toe', () => {
  const lijst = [{ ts: '1765701236.000000', bot: true, text: 'b' }, { ts: '1765701235.000000', bot: true, text: 'a' }];
  assert.deepEqual(kanaalVanActie(lijst, { vanaf: 1765701234000 }).map((m) => m.text), ['a', 'b']);
});

test('uitslag: een weigering van de bot is gewoon de tekst', () => {
  const kaarten = uitslagKaarten([{ soort: 'melding', text: 'U mag hoogstens 2 offeren' }]);
  assert.deepEqual(kaarten, [{ text: 'U mag hoogstens 2 offeren', blocks: null }]);
  assert.equal(toon(10, 10).soort, 'neutraal');
});

test('uitslag: uitslagKaarten neemt alleen meldingen met inhoud, met blocks als die er zijn', () => {
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'x' } }];
  const kaarten = uitslagKaarten([
    { soort: 'open', view: {} }, { soort: 'melding', text: '', }, { soort: 'melding', text: 'hallo', blocks }, { soort: 'home' },
  ]);
  assert.deepEqual(kaarten, [{ text: 'hallo', blocks }]);
});

test('uitslag: open en push gaan naar pasToe, en alleen open of push geeft geen uitslag', () => {
  const venster = { soort: 'open', schermId: 'a', view: {} };
  const push = { soort: 'push', schermId: 'b', view: {} };
  const melding = { soort: 'melding', text: 'hoi' };
  assert.equal(splits([venster, push]).tonen, false);
  assert.deepEqual(splits([venster, push]).overig, [venster, push]);
  const s = splits([venster, melding]);
  assert.equal(s.tonen, true);
  assert.deepEqual(s.overig, [venster]);
  assert.deepEqual(s.kaarten, [{ text: 'hoi', blocks: null }]);
  // geen effecten: de bot kan alleen in het kanaal gepost hebben (duel), dan is er toch een uitslag
  assert.equal(splits([]).tonen, true);
  assert.equal(splits(undefined).tonen, true);
});

// Taak 17: welk grapje de uitslag krijgt. De stand zegt niet waarom de weekvijand weg is (verslagen of ontsnapt), dus
// alleen bij een klap op de eindbaas (de aanroeper zegt het: aanval) terwijl hij er vlak vóór de klap nog stond, en hij
// in de verse stand erna weg is. Geen punten veranderd en een verse stand: het neutrale grapje.
test('uitslag: grapSoort, eindbaas geveld alleen na de klap die hem velde', () => {
  const vijand = { naam: 'De Bamischijf', hp: 3, maxHp: 60 };
  const voor = { ik: { punten: 5 }, vijand };
  const weg = (punten) => ({ ik: { punten }, vijand: null });
  // een aanval waarna hij weg is: ja (ook met een offer en de knal van een explosieve vijand, netto 0 punten)
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: weg(7) }), 'eindbaas-geveld');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: weg(5) }), 'eindbaas-geveld');
  assert.equal(grapSoort({ aanval: true, voor, na: weg(7) }), 'eindbaas-geveld', 'ook zonder bekende punten');
  // een andere actie (duel, vetbad …) terwijl hij intussen viel of ontsnapte: nee
  assert.equal(grapSoort({ aanval: false, vorigePunten: 5, voor, na: weg(7) }), '');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: weg(5) }), 'uitslag-neutraal', 'zonder aanval: gewoon neutraal');
  assert.equal(grapSoort({ aanval: 'ja', vorigePunten: 5, voor, na: weg(7) }), '', 'alleen aanval: true telt');
  // een aanval waarna hij er nog staat met minder HP: raak (ook als een offer een punt kostte); zonder HP-verlies (de bot
  // weigerde, of de stand zegt het nog niet): gewoon neutraal
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: { ...vijand, hp: 1 } } }), 'eindbaas-raak');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: { ik: { punten: 4 }, vijand: { ...vijand, hp: 1 } } }), 'eindbaas-raak');
  assert.equal(grapSoort({ aanval: true, voor, na: { ik: { punten: 5 }, vijand: { ...vijand, hp: 1 } } }), 'eindbaas-raak', 'ook zonder bekende punten');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: { ...vijand } } }), 'uitslag-neutraal');
  assert.equal(grapSoort({ aanval: false, vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: { ...vijand, hp: 1 } } }), 'uitslag-neutraal', 'geen aanval: geen raak');
  // geen vijand vlak vóór de klap (al gevallen of ontsnapt; de bot weigert), of zonder HP: nee
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor: { ik: { punten: 5 }, vijand: null }, na: weg(5) }), 'uitslag-neutraal');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor: { ik: { punten: 5 }, vijand: { ...vijand, hp: 0 } }, na: weg(7) }), '');
  // geen verse stand: niets
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: voor }), '', 'de stand laadde niet opnieuw');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: null }), '');
  assert.equal(grapSoort({ vorigePunten: 5, voor, na: { ik: { punten: 7 }, vijand } }), '', 'feest heeft geen grapje nodig');
  assert.equal(grapSoort(), '');
});

// Wat de app als aanval op de eindbaas verstuurt: de knoppen op de eindbaas (Vandaag) en het scherm aanval (Spelen).
test('uitslag: isAanval herkent de klap op de eindbaas', () => {
  assert.equal(isAanval({ actie: { action_id: 'bamischijf_aanval' } }), true);
  assert.equal(isAanval({ actie: { action_id: 'bamischijf_offer' } }), true);
  assert.equal(isAanval({ commando: 'aanval' }), true);
  assert.equal(isAanval({ commando: 'aanval offer' }), true);
  assert.equal(isAanval({ commando: 'Aanval  offer ' }), true);
  assert.equal(isAanval({ commando: 'duel Bravo' }), false);
  assert.equal(isAanval({ commando: 'aanvallen' }), false);
  assert.equal(isAanval({ actie: { action_id: 'open_duel' } }), false);
  assert.equal(isAanval({ toon: 'aanval' }), false, 'een toon-commando is geen klap');
  assert.equal(isAanval(null), false);
});

// ── Eindreview I2 en M4: de uitslag en het actiescherm in een kleine nep-DOM (vm), met een nep-Tempel ──
// De nep-Tempel volgt het koppelvlak van app/app.js: toonVel(view) → { el, sluit }, en elke weg uit beeld (omlaag
// vegen, de laag, Sluiten, de terugknop van Android, sluit()) loopt via verwijderVel, die view.opDicht één keer roept.
// laadStand is de echte maakSamenloop van app.js om een werk dat de test zelf laat slagen: zo telt de test hoeveel keer
// de app de stand echt bij de server vraagt.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { maakSamenloop } = require('../app/app.js');

class NepEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.kinderen = [];
    this.ouder = null;
    this.attrs = {};
    this.luisteraars = {};
    this.klassen = new Set();
    this.hidden = false;
    this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    this.tekst = '';
    this.verbonden = false;
  }
  set className(c) { this.klassen = new Set(String(c).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.klassen].join(' '); }
  get classList() {
    const k = this.klassen;
    return { add: (...c) => c.forEach((x) => k.add(x)), remove: (...c) => c.forEach((x) => k.delete(x)), contains: (c) => k.has(c) };
  }
  set textContent(t) { for (const k of this.kinderen) k.ouder = null; this.kinderen = []; this.tekst = String(t); }
  get textContent() { return this.tekst + this.kinderen.map((k) => k.textContent).join(''); }
  set innerHTML(h) { this.textContent = h; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  append(...lijst) { for (const k of lijst) { k.remove(); k.ouder = this; this.kinderen.push(k); } }
  before(k) { const o = this.ouder; k.remove(); k.ouder = o; o.kinderen.splice(o.kinderen.indexOf(this), 0, k); }
  remove() { if (!this.ouder) return; this.ouder.kinderen = this.ouder.kinderen.filter((x) => x !== this); this.ouder = null; }
  get isConnected() { let e = this; while (e.ouder) e = e.ouder; return e.verbonden; }
  addEventListener(t, f) { (this.luisteraars[t] = this.luisteraars[t] || []).push(f); }
  click() { for (const f of this.luisteraars.click || []) f({ target: this }); }
  zoek(pred) { for (const k of this.kinderen) { if (pred(k)) return k; const d = k.zoek(pred); if (d) return d; } return null; }
  focus() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
}

function nepDocument() {
  const luisteraars = {};
  return {
    luisteraars,
    createElement: (t) => new NepEl(t),
    addEventListener(t, f) { (luisteraars[t] = luisteraars[t] || []).push(f); },
    removeEventListener(t, f) { luisteraars[t] = (luisteraars[t] || []).filter((x) => x !== f); },
    querySelector: () => null,
  };
}

// Een stand-lading die pas klaar is als de test dat zegt; t.stand wordt dan de nieuwe stand (zoals in app.js).
function nepStand(t) {
  const open = [];
  const opties = [];
  let keer = 0;
  const laad = maakSamenloop(() => { keer += 1; return new Promise((ok) => { open.push((s) => { t.stand = s; ok(s); }); }); });
  return {
    laadStand: (o) => { opties.push(o); return laad(o); },
    klaar: (s) => open.shift()(s),
    get keer() { return keer; },
    opties,
  };
}

function nepTempel() {
  const t = {
    ctx: {}, stand: { ik: { punten: 5 } }, gepast: [], vellen: [],
    pasToe(x) { t.gepast.push(x); },
    toonVel(view) {
      const el = new NepEl('section');
      el.verbonden = true;
      el.append(view.inhoud);
      const weg = () => {
        if (!el.verbonden) return;
        el.verbonden = false;
        const f = view.opDicht;
        if (typeof f === 'function') f();
      };
      t.vellen.push({ el, view, veeg: weg });
      return { el, inhoud: el, sluit: weg };
    },
    toast: (x) => t.toasts.push(x), toasts: [], fout: (c) => c,
  };
  const s = nepStand(t);
  t.laadStand = s.laadStand;
  t.lading = s;
  return t;
}

const rust = () => new Promise((r) => { setImmediate(r); });
const appBron = (f) => fs.readFileSync(path.join(__dirname, '..', 'app', f), 'utf8');

function laadUitslag(t) {
  const document = nepDocument();
  const kist = { window: { Tempel: t, Opmaak: require('../app/opmaak.js') }, document, setTimeout, clearTimeout, console };
  vm.runInNewContext(appBron('uitslag.js'), kist);
  return { Uitslag: kist.Uitslag, document };
}

test('uitslag (I2): deelt de stand-lading die naEffecten al begon, er komt er geen achteraan', async () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  t.laadStand(); // naEffecten in app.js: na het antwoord op de tik
  const u = Uitslag.open({ effecten: [], vorigePunten: 5, terugNaar: 'Spelen' });
  assert.ok(u, 'een uitslag');
  assert.equal(t.lading.keer, 1);
  t.lading.klaar({ ik: { punten: 8 } });
  await rust();
  await rust();
  assert.equal(t.lading.keer, 1, 'één stand-lading voor tik en uitslag samen');
  assert.equal(t.lading.opties[1] && t.lading.opties[1].achteraan, false, 'de uitslag vraagt geen lading achteraan');
  assert.match(u.el.textContent, /Gewonnen!/, 'de toon komt uit die ene lading');
  assert.match(u.el.textContent, /\+3 kroketpunten/);
});

test('uitslag (I2): loopt er geen lading, dan vraagt de uitslag er zelf één', async () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  const u = Uitslag.open({ effecten: [], vorigePunten: 5, terugNaar: 'Spelen' });
  assert.equal(t.lading.keer, 1);
  t.lading.klaar({ ik: { punten: 2 } });
  await rust();
  await rust();
  assert.equal(t.lading.keer, 1);
  assert.match(u.el.textContent, /Verloren/);
});

// Eindreview M4: na een verzonden actie ligt het actiescherm onder de uitslag. Gaat de uitslag op welke manier dan ook
// dicht (vegen, de laag, Sluiten, Terug naar …), dan gaat het actiescherm mee dicht (terugNaar.op), precies één keer.
test('uitslag (M4): elke manier van sluiten neemt het actiescherm mee, één keer', async () => {
  for (const manier of ['vegen', 'terug', 'sluit']) {
    const t = nepTempel();
    const { Uitslag, document } = laadUitslag(t);
    let op = 0;
    const u = Uitslag.open({ effecten: [], vorigePunten: 5, terugNaar: { label: 'Spelen', op: () => { op += 1; } } });
    assert.equal((document.luisteraars['tempel:kanaal-berichten'] || []).length, 1, `${manier}: luistert naar het kanaal`);
    if (manier === 'vegen') t.vellen[0].veeg();
    else if (manier === 'terug') u.el.zoek((e) => e.klassen.has('uitslag-terug')).click();
    else u.sluit();
    assert.equal(op, 1, `${manier}: het actiescherm gaat mee dicht`);
    t.vellen[0].veeg();
    u.sluit();
    assert.equal(op, 1, `${manier}: niet twee keer`);
    assert.equal((document.luisteraars['tempel:kanaal-berichten'] || []).length, 0, `${manier}: luistert niet meer`);
    t.lading.klaar({ ik: { punten: 5 } });
    await rust();
  }
});

// app.js houdt zich aan dat koppelvlak: toonVel geeft view.opDicht door, en elk vel gaat weg via verwijderVel (de enige
// plek die vellen inkort), die opDicht één keer roept.
test('uitslag (M4): app.js roept opDicht als een eigen vel op welke manier ook verdwijnt', () => {
  const bron = appBron('app.js');
  const verwijder = /function verwijderVel\(v\) \{([\s\S]*?)\n  \}/.exec(bron);
  assert.ok(verwijder, 'verwijderVel');
  assert.match(verwijder[1], /opDicht/, 'verwijderVel roept opDicht');
  assert.equal((bron.match(/vellen = vellen\.filter/g) || []).length, 1, 'alleen verwijderVel haalt een vel uit de lijst');
  assert.ok(/verwijderVel\(v\)/.test(/async function sluitVel\(v\) \{[\s\S]*?\n  \}/.exec(bron)[0]), 'sluitVel gaat via verwijderVel');
  const toon = /function toonVel\(view = \{\}\) \{([\s\S]*?)\n  \}/.exec(bron);
  assert.match(toon[1], /opDicht/, 'toonVel geeft view.opDicht door');
});

// Het actiescherm (I2): een klap op de eindbaas laadt eerst de stand van vlak vóór de klap. Loopt er al een lading
// (vanzelf verversen, of na de vorige tik), dan deelt hij die, in plaats van er een achteraan te zetten.
// Tempel 3 (F5): de nep-Navigatie kent alleen huidigeTab: het actiescherm duwt geen scherm meer (en haalt er dus ook
// geen weg); het is een vel van onderen (Tempel.toonVel). waarden: wat Invoer.leesWaarden geeft (de nep-DOM kent geen
// velden). opslag: een nep-localStorage; bewaard: de uitkomsten die Uitkomst.bewaar kreeg.
// echteUitslag: de echte uitslag.js in dezelfde kist (dan telt een tik op Klaar echt).
function laadActiescherm(t, { uitslagen = [], waarden = null, opslag = new Map(), bewaard = [], antwoord, echteUitslag = false } = {}) {
  const document = nepDocument();
  const UitslagPuur = require('../app/uitslag.js');
  const Invoer = require('../app/invoer.js');
  const kist = {
    window: {
      Tempel: t,
      Uitslag: { isAanval: UitslagPuur.isAanval, isSpel: UitslagPuur.isSpel, open: (o) => { uitslagen.push(o); return antwoord ? antwoord(o) : null; } },
      Navigatie: { huidigeTab: () => 'vandaag' },
      Uitkomst: { ...require('../app/uitkomst.js'), bewaar: (k, u) => bewaard.push([k, JSON.parse(JSON.stringify(u))]) },
      Opmaak: require('../app/opmaak.js'),
    },
    document, setTimeout, clearTimeout, console, CSS: { escape: (x) => x },
    localStorage: { getItem: (k) => (opslag.has(k) ? opslag.get(k) : null), setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) },
    Opmaak: require('../app/opmaak.js'), Invoer: waarden ? { ...Invoer, leesWaarden: () => ({ ...waarden }) } : Invoer, Acties: require('../app/acties.js'),
  };
  if (echteUitslag) {
    vm.runInNewContext(appBron('uitslag.js'), kist);
    const echt = kist.Uitslag;
    kist.window.Uitslag = { ...echt, open: (o) => { uitslagen.push(o); return echt.open(o); } };
  }
  vm.runInNewContext(appBron('actiescherm.js'), kist);
  return kist.Actiescherm;
}

test('actiescherm (I2): de stand vóór de klap deelt een lading die al loopt', async () => {
  const t = nepTempel();
  const blocks = [{ type: 'actions', block_id: 'top_weekvijand_9', elements: [{ type: 'button', action_id: 'bamischijf_aanval', text: { type: 'plain_text', text: 'Val aan' } }] }];
  Object.assign(t, {
    homeBlokken: blocks,
    zorgVoorHome: async () => true,
    tik: async (pad, body) => { t.getikt = body; return { ok: true, status: 200, data: { effecten: [] } }; },
  });
  const uitslagen = [];
  const A = laadActiescherm(t, { uitslagen });
  t.laadStand(); // al onderweg: vanzelf verversen
  const klap = A.stuurHomeActie('bamischijf_aanval', { terugNaar: 'Vandaag', vorigePunten: 5 });
  await rust();
  assert.equal(t.lading.keer, 1);
  t.lading.klaar({ ik: { punten: 5 }, vijand: { naam: 'X', hp: 3 } });
  await rust();
  await rust();
  assert.equal(t.lading.keer, 1, 'de klap zet er geen lading achteraan');
  assert.equal(await klap, true);
  assert.equal(t.getikt.action.action_id, 'bamischijf_aanval');
  assert.equal(uitslagen[0].aanval, true);
  assert.deepEqual(uitslagen[0].vorigeStand, { ik: { punten: 5 }, vijand: { naam: 'X', hp: 3 } }, 'de stand van vlak vóór de klap');
});

// ── De Tempel 3, F5: de uitslag in het actievel, met spanning voor een spel en een rustige bevestiging voor de rest ──
const { isSpel } = require('../app/uitslag.js');

test('uitslag (F5): alleen een echt spel heeft spanning en winst of verlies', () => {
  for (const c of ['duel Bravo', 'roof Charlie', 'offer 3', 'aanval', 'aanval offer', 'troon uitdagen', 'Duel  Bravo']) {
    assert.equal(isSpel({ commando: c }), true, c);
  }
  // De gok is een voorspelling: de uitslag komt later op de dag (fixronde 1). Dus een rustige bevestiging.
  for (const c of ['gok krokant', 'gok slap', 'troon', 'fluister <@UB> pst', 'eer Bravo voor x', 'casino', 'sus', 'gun Bravo', 'raadpleeg horoscoop', 'klacht Bravo', 'beroep', 'duelleren', 'offeren']) {
    assert.equal(isSpel({ commando: c }), false, c);
  }
  assert.equal(isSpel({ actie: { action_id: 'bamischijf_aanval' } }), true);
  assert.equal(isSpel({ actie: { action_id: 'bamischijf_offer' } }), true);
  assert.equal(isSpel({ actie: { action_id: 'veiling_bied_1' } }), false);
  assert.equal(isSpel({ actie: { action_id: 'handdruk_UB' } }), false);
  assert.equal(isSpel({ toon: 'ranglijst' }), false);
  assert.equal(isSpel(null), false);
});

const melding = (text) => ({ soort: 'melding', text });

test('uitslag (F5): geen spel is een rustige bevestiging: de titel van de actie, het antwoord en Klaar; geen winst of verlies', async () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  const toonen = [];
  const gezien = () => JSON.parse(JSON.stringify(toonen));
  const u = Uitslag.open({ effecten: [melding('Uw gefluister is bezorgd.')], vorigePunten: 5, terugNaar: 'Het Rijk', rustig: true, titel: 'Fluister', opToon: (x) => toonen.push(x) });
  const tekst = u.el.textContent;
  assert.match(tekst, /Fluister/);
  assert.match(tekst, /Uw gefluister is bezorgd\./);
  assert.doesNotMatch(tekst, /De uitslag|Gewonnen|Verloren|kroketpunt/);
  assert.equal(u.el.zoek((e) => e.klassen.has('uitslag-terug')).textContent, 'Klaar');
  assert.ok(u.el.zoek((e) => e.klassen.has('uitslag--rustig')), 'de rustige vorm');
  assert.notEqual(t.vellen[0].view.titel, 'De uitslag');
  assert.equal(t.lading.keer, 0, 'geen stand nodig voor een bevestiging');
  assert.deepEqual(gezien(), [{ soort: 'neutraal', verschil: 0 }]);
  // Ook als de punten veranderen (een anonieme fluistering kost er één): geen "Verloren".
  t.lading.opties.length = 0;
  await rust();
  assert.doesNotMatch(u.el.textContent, /Verloren/);
});

// Een actievel zoals actiescherm.js het maakt: één vel, met bijDicht voor wie moet horen dat het dicht ging.
function actievel(t, inhoud) {
  const lijst = [];
  let dicht = false;
  const v = t.toonVel({ titel: '', inhoud, opDicht: () => { dicht = true; for (const f of lijst.splice(0)) f(); } });
  return { el: v.el, inhoud: v.el, sluit: v.sluit, bijDicht: (f) => { if (dicht) f(); else lijst.push(f); } };
}

test('uitslag (F5): in het actievel komt de uitslag in hetzelfde vel, geen tweede; dicht is één keer dicht', async () => {
  for (const manier of ['vegen', 'klaar', 'sluit']) {
    const t = nepTempel();
    const { Uitslag, document } = laadUitslag(t);
    const formulier = new NepEl('div');
    const vel = actievel(t, formulier);
    const u = Uitslag.open({ effecten: [melding('Vernomen.')], vorigePunten: 5, terugNaar: 'Het Rijk', vel, rustig: true, titel: 'Klacht' });
    assert.equal(t.vellen.length, 1, `${manier}: geen tweede vel`);
    assert.equal(u.el, vel.el);
    assert.equal(formulier.ouder, null, `${manier}: het formulier is weg`);
    assert.match(vel.el.textContent, /Klacht[\s\S]*Vernomen\./);
    assert.equal((document.luisteraars['tempel:kanaal-berichten'] || []).length, 1);
    if (manier === 'vegen') t.vellen[0].veeg();
    else if (manier === 'klaar') u.el.zoek((e) => e.klassen.has('uitslag-terug')).click();
    else u.sluit();
    assert.equal(vel.el.verbonden, false, `${manier}: het vel is weg`);
    assert.equal((document.luisteraars['tempel:kanaal-berichten'] || []).length, 0, `${manier}: luistert niet meer`);
    u.sluit();
    t.vellen[0].veeg();
  }
});

test('uitslag (F5): een spel onthult pas als de toon er is; tot dan staat de onthulling', async () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  const vel = actievel(t, new NepEl('div'));
  const onthulling = new NepEl('div');
  vel.inhoud.append(onthulling);
  const toonen = [];
  const gezien = () => JSON.parse(JSON.stringify(toonen));
  const u = Uitslag.open({ effecten: [melding('Het duel is beslecht.')], vorigePunten: 5, terugNaar: 'Spelen', vel, onthulling, opToon: (x) => toonen.push(x) });
  const wortel = u.el.zoek((e) => e.klassen.has('uitslag'));
  assert.equal(wortel.hidden, true, 'de uitslag wacht onder de onthulling');
  assert.equal(onthulling.ouder, vel.inhoud, 'de onthulling staat nog');
  assert.equal(t.lading.keer, 1);
  t.lading.klaar({ ik: { punten: 8 } });
  await rust();
  await rust();
  assert.equal(onthulling.ouder, null, 'onthuld');
  assert.equal(wortel.hidden, false);
  assert.ok(wortel.klassen.has('uitslag--onthuld') && wortel.klassen.has('uitslag--feest'));
  assert.match(u.el.textContent, /Gewonnen![\s\S]*\+3 kroketpunten[\s\S]*Het duel is beslecht\./);
  assert.deepEqual(gezien(), [{ soort: 'feest', verschil: 3 }]);
});

test('uitslag (F5): komt de stand niet, dan onthult hij toch (neutraal); de toon telt ook als het vel al dicht is', async () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  const vel = actievel(t, new NepEl('div'));
  const onthulling = new NepEl('div');
  vel.inhoud.append(onthulling);
  const toonen = [];
  const gezien = () => JSON.parse(JSON.stringify(toonen));
  const u = Uitslag.open({ effecten: [], vorigePunten: 5, terugNaar: 'Spelen', vel, onthulling, wachtMax: 20, opToon: (x) => toonen.push(x) });
  await new Promise((r) => { setTimeout(r, 40); });
  assert.equal(onthulling.ouder, null, 'na de wachttijd onthuld');
  assert.match(u.el.textContent, /De uitslag/);
  u.sluit();
  t.lading.klaar({ ik: { punten: 2 } });
  await rust();
  await rust();
  assert.deepEqual(gezien(), [{ soort: 'somber', verschil: -3 }], 'de uitkomst voor de tegel, ook na sluiten');
});

test('uitslag (F5): opent de bot alleen een venster, dan gaat het actievel dicht en opent het venster (niet twee vellen)', () => {
  const t = nepTempel();
  const { Uitslag } = laadUitslag(t);
  const vel = actievel(t, new NepEl('div'));
  const toonen = [];
  const gezien = () => JSON.parse(JSON.stringify(toonen));
  const u = Uitslag.open({ effecten: [{ soort: 'open', schermId: 'casino', view: {} }], vorigePunten: 5, vel, opToon: (x) => toonen.push(x) });
  assert.equal(u, null);
  assert.equal(vel.el.verbonden, false, 'het actievel is dicht');
  assert.equal(t.gepast.length, 1, 'het venster gaat naar pasToe');
  assert.deepEqual(toonen, [], 'geen uitkomst: er gebeurde nog niets');
});


// ── Tempel 3, F5: het actiescherm is een klein vel, met spanning voor een spel ──
const LEDEN_F5 = [{ id: 'UC', naam: 'Charlie', punten: 30 }, { id: 'UB', naam: 'Bravo', punten: 12 }, { id: 'UA', naam: 'Alfa', punten: 8 }];
function velTempel({ ok = true, effecten = [{ soort: 'melding', text: 'Gedaan.' }] } = {}) {
  const t = nepTempel();
  t.ik = { id: 'UA', naam: 'Alfa' }; // ingelogd (Tempel.ik)
  t.stand = { ik: { id: 'UA', naam: 'Alfa', punten: 8 }, leden: LEDEN_F5, beurt: { acties: [{ action_id: 'open_duel', tekst: '⚔️ Duelleren' }] } };
  t.getikt = [];
  Object.assign(t, {
    homeBlokken: [{ type: 'actions', block_id: 'top_weekvijand_9', elements: [
      { type: 'button', action_id: 'bamischijf_aanval', text: { type: 'plain_text', text: 'Val aan' } },
      { type: 'button', action_id: 'handdruk_UB', text: { type: 'plain_text', text: 'Handdruk' } }] }],
    zorgVoorHome: async () => true,
    tik: async (pad, body) => { t.getikt.push(body); return ok ? { ok: true, status: 200, data: { effecten } } : { ok: false, status: 500, fout: 'hapert' }; },
  });
  return t;
}
const knopVan = (vel) => vel.el.zoek((e) => e.klassen.has('as-knop'));
const wacht = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('actievel (F5): een actie opent als vel van onderen (geen geduwd scherm), met de grote knop', () => {
  const t = velTempel();
  const A = laadActiescherm(t);
  const el = A.open('sus');
  assert.equal(t.vellen.length, 1, 'één vel');
  assert.equal(el, t.vellen[0].el);
  assert.ok(el.klassen.has('vel--actie'));
  assert.equal(el.attrs['aria-label'], 'De vete sussen');
  assert.equal(knopVan(t.vellen[0]).disabled, false, 'niets in te vullen: de knop staat meteen aan');
});

test('actievel (F5): alles ingevuld (de slimme standaard), dan zegt de knop wat er gebeurt en staat hij aan', () => {
  const t = velTempel();
  const A = laadActiescherm(t, { waarden: { tegen: 'UB' } });
  A.open('duel');
  const knop = knopVan(t.vellen[0]);
  assert.equal(knop.textContent, 'Daag Bravo uit · 1–4 pt');
  assert.equal(knop.disabled, false);
});

test('actievel (F5): een spel onthult in hetzelfde vel, minstens even; de keuze wordt na succes onthouden', async () => {
  const t = velTempel();
  const uitslagen = [];
  const opslag = new Map();
  const bewaard = [];
  const A = laadActiescherm(t, { waarden: { tegen: 'UB' }, uitslagen, opslag, bewaard,
    antwoord: (o) => { o.opToon({ soort: 'feest', verschil: 3 }); return { el: o.vel.el, sluit: o.vel.sluit }; } });
  A.open('duel');
  const vel = t.vellen[0];
  const begin = Date.now();
  knopVan(vel).click();
  const onthulling = vel.el.zoek((e) => e.klassen.has('onthulling'));
  assert.ok(onthulling, 'meteen na de tik: de onthulling');
  assert.match(onthulling.textContent, /…/);
  assert.equal(vel.el.zoek((e) => e.klassen.has('actiescherm')).hidden, true, 'het formulier wijkt');
  while (!uitslagen.length && Date.now() - begin < 2000) await wacht(10);
  assert.ok(Date.now() - begin >= 140, 'de onthulling duurt even (hier zonder matchMedia: de korte, kalme duur)');
  assert.equal(t.vellen.length, 1, 'geen tweede vel');
  const o = uitslagen[0];
  assert.equal(o.vel.el, vel.el, 'de uitslag in hetzelfde vel');
  assert.equal(o.onthulling, onthulling);
  assert.equal(o.rustig, false);
  assert.equal(t.getikt[0].tekst, '/kroketgod duel Bravo');
  assert.deepEqual(JSON.parse(opslag.get('kg_laatste')), { duel: { lid: 'UB' } });
  assert.equal(bewaard.length, 1);
  assert.equal(bewaard[0][0], 'duel');
  assert.equal(bewaard[0][1].tekst, 'Gewonnen · +3');
  assert.deepEqual(bewaard[0][1].tegel, { actie: 'open_duel', tekst: '⚔️ Duelleren' }, 'de tegel van Vandaag blijft staan');
});

test('actievel (F5): mislukt de tik, dan niets onthouden, de onthulling weg en het formulier terug', async () => {
  const t = velTempel({ ok: false });
  const uitslagen = [];
  const opslag = new Map();
  const A = laadActiescherm(t, { waarden: { tegen: 'UB' }, uitslagen, opslag });
  A.open('duel');
  const vel = t.vellen[0];
  knopVan(vel).click();
  await wacht(30);
  assert.equal(uitslagen.length, 0);
  assert.equal(opslag.has('kg_laatste'), false, 'alleen na een geslaagde tik');
  assert.equal(vel.el.zoek((e) => e.klassen.has('onthulling')), null);
  assert.equal(vel.el.zoek((e) => e.klassen.has('actiescherm')).hidden, false);
  assert.equal(knopVan(vel).disabled, false, 'opnieuw proberen kan');
  assert.deepEqual(t.toasts, ['hapert']);
});

test('actievel (F5): geen spel (fluisteren) is meteen een rustige bevestiging, zonder onthulling', async () => {
  const t = velTempel();
  const uitslagen = [];
  const bewaard = [];
  const A = laadActiescherm(t, { waarden: { lid: 'UB', tekst: 'pst', anoniem: 'nee' }, uitslagen, bewaard,
    antwoord: (o) => { o.opToon({ soort: 'neutraal', verschil: 0 }); return null; } });
  A.open('fluister');
  const vel = t.vellen[0];
  knopVan(vel).click();
  assert.equal(vel.el.zoek((e) => e.klassen.has('onthulling')), null, 'geen spanning');
  await wacht(10);
  const o = uitslagen[0];
  assert.equal(o.rustig, true);
  assert.equal(o.titel, 'Fluister');
  assert.equal(o.onthulling, null);
  assert.equal(o.vel.el, vel.el);
  assert.deepEqual(bewaard.map(([k, u]) => [k, u.tekst]), [['fluister', 'Gedaan']]);
});

test('actievel (F5): een Home-knop zonder scherm: een spel (de weekvijand) krijgt een onthulvel, de rest een bevestiging met de titel', async () => {
  const t = velTempel();
  const uitslagen = [];
  const bewaard = [];
  const A = laadActiescherm(t, { uitslagen, bewaard, antwoord: (o) => { o.opToon({ soort: 'neutraal', verschil: 0 }); return null; } });
  const klap = A.stuurHomeActie('bamischijf_aanval', { terugNaar: 'Vandaag', vorigePunten: 8 });
  assert.equal(t.vellen.length, 1, 'meteen een vel met de onthulling');
  assert.ok(t.vellen[0].el.zoek((e) => e.klassen.has('onthulling')));
  await rust();
  t.lading.klaar(t.stand);
  assert.equal(await klap, true);
  assert.equal(uitslagen[0].vel.el, t.vellen[0].el);
  assert.equal(uitslagen[0].rustig, false);
  const hand = A.stuurHomeActie('handdruk_UB', { terugNaar: 'Vandaag', vorigePunten: 8, titel: 'Handdruk' });
  assert.equal(t.vellen.length, 1, 'een bevestiging opent geen onthulvel');
  assert.equal(await hand, true);
  assert.equal(uitslagen[1].rustig, true);
  assert.equal(uitslagen[1].titel, 'Handdruk');
  assert.equal(uitslagen[1].vel, null);
  assert.deepEqual(bewaard.map(([k]) => k), ['aanval', 'knop:handdruk_UB']);
});

test('actievel (F5): mislukt een klap op de eindbaas, dan gaat het onthulvel weer dicht', async () => {
  const t = velTempel({ ok: false });
  const A = laadActiescherm(t);
  const klap = A.stuurHomeActie('bamischijf_aanval', { terugNaar: 'Vandaag', vorigePunten: 8 });
  await rust();
  t.lading.klaar(t.stand);
  assert.equal(await klap, false);
  assert.equal(t.vellen[0].el.verbonden, false, 'geen vel dat blijft hangen');
});

test('actievel (F5): sluiten op elke manier laat niets achter: vegen of de laag, Sluiten, en Klaar in de uitslag', async () => {
  // Met de echte uitslag.js. Vegen en een tik op de laag gaan via opVeeg (hier: veeg), Sluiten linksboven via de sluit die
  // Tempel.toonVel teruggaf, Klaar via de knop in de uitslag. Elke manier: het vel is weg, wie op bijDicht wacht (de
  // uitslag: niet meer luisteren) hoort het één keer, en de grote knop doet daarna niets meer. Een geduwd scherm is er
  // niet (de nep-Navigatie kent geen duw of terug: dat zou gooien).
  for (const manier of ['vegen', 'sluiten', 'klaar']) {
    const t = velTempel({ effecten: [{ soort: 'melding', text: 'De vrede is getekend.' }] });
    const toonVel = t.toonVel;
    let sluitKnop = null;
    t.toonVel = (view) => { const v = toonVel(view); sluitKnop = v.sluit; return v; };
    const uitslagen = [];
    const A = laadActiescherm(t, { uitslagen, echteUitslag: true });
    const el = A.open('sus');
    const vel = t.vellen[0];
    knopVan(vel).click();
    while (!uitslagen.length) await wacht(5);
    const o = uitslagen[0];
    let dicht = 0;
    o.vel.bijDicht(() => { dicht += 1; });
    assert.equal(o.rustig, true);
    assert.match(el.textContent, /De vete sussen[\s\S]*De vrede is getekend\./, `${manier}: de bevestiging staat in het vel`);
    const klaar = el.zoek((e) => e.klassen.has('uitslag-terug'));
    assert.equal(klaar.textContent, 'Klaar');
    if (manier === 'vegen') vel.veeg();
    else if (manier === 'sluiten') sluitKnop();
    else klaar.click();
    assert.equal(el.verbonden, false, `${manier}: het vel is weg`);
    assert.equal(dicht, 1, `${manier}: één keer dicht`);
    vel.veeg();
    sluitKnop();
    klaar.click();
    assert.equal(dicht, 1, `${manier}: nog steeds één keer`);
    assert.equal(o.vel.dicht, true);
    assert.equal(t.vellen.length, 1, `${manier}: nooit een tweede vel`);
    knopVan(vel) && knopVan(vel).click();
    await wacht(10);
    assert.equal(t.getikt.length, 1, `${manier}: een dicht vel verstuurt niets meer`);
  }
});

test('actievel (fix 8): een dubbeltik op de grote knop is één verzoek', async () => {
  const t = velTempel();
  const uitslagen = [];
  const A = laadActiescherm(t, { waarden: { tegen: 'UB' }, uitslagen });
  A.open('duel');
  const knop = knopVan(t.vellen[0]);
  knop.click();
  knop.click();
  while (!uitslagen.length) await wacht(10);
  await wacht(20);
  assert.equal(t.getikt.length, 1);
  assert.equal(uitslagen.length, 1);
});

test('actievel (fix 8): mislukt de tik, dan geen uitkomst in kg_uitkomst (ook niet voor een bevestiging)', async () => {
  for (const id of ['duel', 'sus']) {
    const t = velTempel({ ok: false });
    const bewaard = [];
    const A = laadActiescherm(t, { waarden: { tegen: 'UB' }, bewaard, antwoord: (o) => { o.opToon({ soort: 'neutraal', verschil: 0 }); return null; } });
    A.open(id);
    knopVan(t.vellen[0]).click();
    await wacht(200);
    assert.deepEqual(bewaard, [], id);
  }
});

test('actievel (fix 5): komt de toon pas na uitloggen (een 401 wiste alles), dan wordt er niets bewaard', async () => {
  const t = velTempel();
  const bewaard = [];
  let toon = null;
  const A = laadActiescherm(t, { waarden: { tegen: 'UB' }, bewaard, antwoord: (o) => { toon = o.opToon; return { el: o.vel.el, sluit: o.vel.sluit }; } });
  A.open('duel');
  knopVan(t.vellen[0]).click();
  while (!toon) await wacht(10);
  t.ik = null; // uitgelogd tijdens de standlading
  toon({ soort: 'feest', verschil: 3 });
  assert.deepEqual(bewaard, []);
  t.ik = { id: 'UA' };
  toon({ soort: 'feest', verschil: 3 });
  assert.equal(bewaard.length, 1, 'ingelogd wel');
});

test('uitslag (F5): ging het actievel al dicht vóór het antwoord, dan luistert niets en telt de toon toch', async () => {
  const t = nepTempel();
  const { Uitslag, document } = laadUitslag(t);
  const vel = actievel(t, new NepEl('div'));
  const onthulling = new NepEl('div');
  vel.inhoud.append(onthulling);
  t.vellen[0].veeg(); // weggeveegd tijdens de onthulling
  const toonen = [];
  Uitslag.open({ effecten: [melding('Beslecht.')], vorigePunten: 5, vel, onthulling, opToon: (x) => toonen.push(JSON.parse(JSON.stringify(x))) });
  assert.equal((document.luisteraars['tempel:kanaal-berichten'] || []).length, 0);
  t.lading.klaar({ ik: { punten: 6 } });
  await rust();
  await rust();
  assert.deepEqual(toonen, [{ soort: 'feest', verschil: 1 }]);
  assert.equal(t.vellen.length, 1, 'geen nieuw vel na het wegvegen');
});

// Simulator 15 dec: een klap op de eindbaas kreeg 'Onbeslist' (en met een offer zelfs 'Verloren −1'). Een aanval die raak
// was, is geen winst of verlies: de kop zegt Raak!, een offer staat er als kosten onder, zonder sombere toon.
test('uitslag: kopVan, raak na een klap op de eindbaas', () => {
  const { kopVan } = require('../app/uitslag.js');
  assert.deepEqual(kopVan({ soort: 'feest', verschil: 2 }), { kop: 'Gewonnen!', winst: 2, stijl: 'feest' });
  assert.deepEqual(kopVan({ soort: 'somber', verschil: -2 }), { kop: 'Verloren', winst: -2, stijl: 'somber' });
  assert.deepEqual(kopVan({ soort: 'neutraal', verschil: 0 }), { kop: 'De uitslag', winst: null, stijl: 'neutraal' });
  assert.deepEqual(kopVan({ soort: 'raak', verschil: -1 }), { kop: 'Raak!', winst: -1, stijl: 'neutraal' });
  assert.deepEqual(kopVan({ soort: 'raak', verschil: 0 }), { kop: 'Raak!', winst: null, stijl: 'neutraal' });
  assert.deepEqual(kopVan(), { kop: 'De uitslag', winst: null, stijl: 'neutraal' });
});

test('uitslag: toonNaKlap, raak alleen als het grapje raak is', () => {
  const { toonNaKlap } = require('../app/uitslag.js');
  assert.deepEqual(toonNaKlap({ soort: 'somber', verschil: -1 }, 'eindbaas-raak'), { soort: 'raak', verschil: -1 });
  assert.deepEqual(toonNaKlap({ soort: 'neutraal', verschil: 0 }, 'eindbaas-raak'), { soort: 'raak', verschil: 0 });
  assert.deepEqual(toonNaKlap({ soort: 'feest', verschil: 4 }, 'eindbaas-geveld'), { soort: 'feest', verschil: 4 });
  assert.deepEqual(toonNaKlap({ soort: 'somber', verschil: -1 }, ''), { soort: 'somber', verschil: -1 });
  // open() gebruikt ze: de toon gaat na het grapje door toonNaKlap, en zetToon tekent met kopVan
  const bron = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'uitslag.js'), 'utf8');
  assert.match(bron, /toonNaKlap\(tn, soortGrap\)/);
  assert.match(bron, /kopVan\(t\)/);
});
