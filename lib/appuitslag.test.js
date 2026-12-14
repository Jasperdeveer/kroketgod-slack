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
  // een aanval waarna hij er nog staat: nee
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: { ik: { punten: 5 }, vijand: { ...vijand, hp: 1 } } }), 'uitslag-neutraal');
  assert.equal(grapSoort({ aanval: true, vorigePunten: 5, voor, na: { ik: { punten: 4 }, vijand: { ...vijand, hp: 1 } } }), '');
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
  const kist = { window: { Tempel: t }, document, setTimeout, clearTimeout, console };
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
function laadActiescherm(t, { uitslagen = [] } = {}) {
  const document = nepDocument();
  const UitslagPuur = require('../app/uitslag.js');
  const kist = {
    window: { Tempel: t, Uitslag: { isAanval: UitslagPuur.isAanval, open: (o) => { uitslagen.push(o); return null; } }, Navigatie: { huidigeTab: () => 'vandaag' } },
    document, setTimeout, clearTimeout, console, CSS: { escape: (x) => x },
    Opmaak: require('../app/opmaak.js'), Invoer: require('../app/invoer.js'), Acties: require('../app/acties.js'),
  };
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
