'use strict';

// Een keuze buiten een input-blok in De Tempel (app/app.js, maakKeuzeActies, actieVan en foutPlek), op de echte markup
// van app/blokken.js en met de echte Invoer.koppel van app/invoer.js, in een kleine nep-DOM. Een tik loopt zoals in de
// browser: eerst de vangfase (de confirm), dan Invoer.koppel (zet aria-pressed en meldt 'invoer'), dan de actie.
// Een confirm vraagt de Tempel vóór de keuze: "nee" laat alles staan en stuurt niets; "ja" stuurt de block_action
// zoals Slack. De kop van de uitklap toont de keuze, en de focus gaat naar die kop als de uitklap dichtgaat.
const test = require('node:test');
const assert = require('node:assert/strict');

// ── Een nep-DOM met wat app.js en invoer.js hier gebruiken ──
class NepEvent {
  constructor(type, { bubbles = false } = {}) {
    this.type = type;
    this.bubbles = bubbles;
    this.target = null;
    this.gestopt = false;
    this.defaultPrevented = false;
  }
  stopPropagation() { this.gestopt = true; }
  preventDefault() { this.defaultPrevented = true; }
}
globalThis.CustomEvent = NepEvent; // invoer.js meldt 'invoer' met new CustomEvent(…)

const ontEnt = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|hellip|nbsp);/gi, (_, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  : { amp: '&', lt: '<', gt: '>', quot: '"', hellip: '…', nbsp: ' ' }[e.toLowerCase()]));
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// Selectoren zonder combinators: tag, .klasse, [attr], [attr="v"], [attr*="v"], :not(…), en lijsten met komma's.
function pastEnkel(el, sel) {
  let rest = sel.trim();
  const tag = /^[a-z][a-z0-9]*/i.exec(rest);
  if (tag) {
    if (el.tagName !== tag[0].toUpperCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  while (rest) {
    let m;
    if ((m = /^\.([\w-]+)/.exec(rest))) {
      if (!el.classList.contains(m[1])) return false;
    } else if ((m = /^\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/.exec(rest))) {
      const v = el.getAttribute(m[1]);
      if (v == null || (m[2] === '=' && v !== m[3]) || (m[2] === '*=' && !v.includes(m[3]))) return false;
    } else if ((m = /^:not\(([^)]*)\)/.exec(rest))) {
      if (pastEnkel(el, m[1])) return false;
    } else throw new Error(`de nep-DOM kent deze selector niet: ${sel}`);
    rest = rest.slice(m[0].length);
  }
  return true;
}

class NepElement {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.kinderen = [];
    this.parentNode = null;
    this.doc = doc;
    this.luisteraars = [];
  }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  get dataset() {
    return new Proxy({}, {
      get: (_, k) => (typeof k === 'string' && this.attrs.has(`data-${kebab(k)}`) ? this.attrs.get(`data-${kebab(k)}`) : undefined),
      set: (_, k, v) => { this.setAttribute(`data-${kebab(k)}`, v); return true; },
    });
  }
  get classList() { return { contains: (c) => (this.getAttribute('class') || '').split(/\s+/).includes(c) }; }
  get children() { return this.kinderen.filter((k) => k instanceof NepElement); }
  get textContent() { return this.kinderen.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(t) { this.kinderen = [String(t)]; }
  matches(sel) { return this.tagName !== '#DOCUMENT' && sel.split(',').some((s) => pastEnkel(this, s)); }
  closest(sel) {
    for (let e = this; e; e = e.parentNode) if (e.matches(sel)) return e;
    return null;
  }
  querySelectorAll(sel) {
    const uit = [];
    const loop = (e) => { for (const k of e.children) { if (k.matches(sel)) uit.push(k); loop(k); } };
    loop(this);
    return uit;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(type, fn, opties) { this.luisteraars.push({ type, fn, vang: opties === true || !!(opties && opties.capture) }); }
  // Zoals de DOM: eerst de vangfase van het document naar het doel, dan terug omhoog; stopPropagation houdt alles daarna tegen.
  dispatchEvent(ev) {
    ev.target = this;
    const pad = [];
    for (let e = this; e; e = e.parentNode) pad.push(e);
    const roep = (e, vang) => { for (const l of e.luisteraars) if (l.type === ev.type && l.vang === vang) l.fn.call(e, ev); };
    for (const e of [...pad].reverse()) { if (ev.gestopt) break; roep(e, true); }
    for (const e of pad) { if (ev.gestopt || (e !== this && !ev.bubbles)) break; roep(e, false); }
    return !ev.defaultPrevented;
  }
  click() { this.dispatchEvent(new NepEvent('click', { bubbles: true })); }
  focus() { this.doc.activeElement = this; }
}

const LEEG = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'wbr']);
function nepDocument(html) {
  const doc = new NepElement('#document', null);
  doc.doc = doc;
  doc.activeElement = null;
  let plek = doc;
  for (const m of html.matchAll(/<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*>|([^<]+)/gi)) {
    if (m[1]) {
      assert.equal(plek.tagName, m[1].toUpperCase(), `</${m[1]}> sluit <${plek.tagName}>`);
      plek = plek.parentNode;
    } else if (m[2]) {
      const el = new NepElement(m[2], doc);
      for (const a of (m[3] || '').matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) el.attrs.set(a[1], a[2] == null ? '' : ontEnt(a[2]));
      el.parentNode = plek;
      plek.kinderen.push(el);
      if (!LEEG.has(m[2].toLowerCase())) plek = el;
    } else plek.kinderen.push(ontEnt(m[4]));
  }
  assert.equal(plek, doc, 'alles is dicht');
  return doc;
}

// ── De opzet: echte markup, echte Invoer.koppel, de keuzeroute van app.js met nep-confirm en nep-versturen ──
const Blokken = require('../app/blokken.js');
const Invoer = require('../app/invoer.js');
const { maakKeuzeActies, actieVan, foutPlek } = require('../app/app.js');

const plain = (text) => ({ type: 'plain_text', text });
const mrk = (text) => ({ type: 'mrkdwn', text });
const opts = (n) => Array.from({ length: n }, (_, i) => ({ text: plain(`Optie ${i}`), value: `o${i}` }));
const CTX = { namen: { UA: 'Alfa', UB: '<b>Bravo</b>', UC: 'Charlie' }, schermId: 'V1' };

function opzet(blocks, { antwoord = true, wortel = 'vel-inhoud' } = {}) {
  const doc = nepDocument(`<div class="${wortel}">${Blokken.blokkenNaarHtml(blocks, CTX)}</div>`);
  Invoer.koppel(doc);
  const t = { doc, antwoord, gevraagd: [], verstuurd: [] };
  const k = maakKeuzeActies({
    Blokken,
    bevestig: (tekst) => { t.gevraagd.push(tekst); return t.antwoord; },
    stuur: (doos, keuze) => t.verstuurd.push(actieVan(doos, keuze)),
  });
  doc.addEventListener('click', k.vang, true);
  doc.addEventListener('invoer', k.bijInvoer);
  t.knop = (waarde) => doc.querySelector(`[data-waarde="${waarde}"], [data-lid="${waarde}"]`);
  t.aan = () => doc.querySelectorAll('[aria-pressed="true"]').map((k2) => k2.dataset.waarde ?? k2.dataset.lid);
  t.uitklap = doc.querySelector('details');
  t.kop = doc.querySelector('summary');
  return t;
}

test('keuze: met een confirm vraagt de Tempel het eerst; nee laat de keuze staan en stuurt niets, ja stuurt de block_action', () => {
  const t = opzet([{ type: 'actions', block_id: 'raid', elements: [{ type: 'static_select', action_id: 'kanon_inleg',
    placeholder: plain('Laad het kanon'), options: opts(4), confirm: { title: plain('Kanon'), text: mrk('Echt <inleggen>?') } }] }]);
  t.uitklap.setAttribute('open', '');
  t.antwoord = false;
  t.knop('o2').click();
  assert.deepEqual(t.gevraagd, ['Echt <inleggen>?'], 'de vraag van de confirm, als tekst');
  assert.deepEqual(t.verstuurd, [], 'nee: er gaat niets weg');
  assert.deepEqual(t.aan(), [], 'nee: de keuze blijft wat hij was');
  assert.equal(t.uitklap.hasAttribute('open'), true, 'nee: de uitklap blijft open');
  assert.equal(t.kop.textContent, 'Laad het kanon');

  t.antwoord = true;
  t.knop('o2').click();
  assert.equal(t.gevraagd.length, 2);
  assert.deepEqual(t.verstuurd, [{ action_id: 'kanon_inleg', block_id: 'raid', type: 'static_select', selected_option: { value: 'o2' } }]);
  assert.deepEqual(t.aan(), ['o2']);
  // De uitklap gaat dicht, de focus gaat naar zijn kop (niet weg met de verborgen knop), en de kop toont de keuze.
  assert.equal(t.uitklap.hasAttribute('open'), false);
  assert.equal(t.doc.activeElement, t.kop);
  assert.equal(t.kop.textContent, 'Optie 2');
});

test('keuze: zonder confirm vraagt de Tempel niets; een lange lijst als accessory stuurt selected_option', () => {
  const t = opzet([{ type: 'section', block_id: 'tafel', text: mrk('Roulette'), accessory: { type: 'static_select',
    action_id: 'casino_zet_getal', placeholder: plain('Los getal…'), options: opts(37) } }]);
  t.knop('o17').click();
  assert.deepEqual(t.gevraagd, []);
  assert.deepEqual(t.verstuurd, [{ action_id: 'casino_zet_getal', block_id: 'tafel', type: 'static_select', selected_option: { value: 'o17' } }]);
  assert.equal(t.kop.textContent, 'Optie 17');
  assert.equal('value' in t.verstuurd[0], false, 'een keuzelijst stuurt geen value, zoals Slack');
});

test('keuze: een users_select als accessory stuurt selected_user, en de kop toont de naam (als tekst)', () => {
  const t = opzet([{ type: 'section', block_id: 'regie', text: mrk('Wie krijgt de hete kroket?'), accessory: { type: 'users_select',
    action_id: 'regie_hete_kroket_kies', placeholder: plain('Kies een lid') } }]);
  assert.equal(t.kop.textContent, 'Kies een lid');
  t.uitklap.setAttribute('open', '');
  t.knop('UB').click();
  assert.deepEqual(t.verstuurd, [{ action_id: 'regie_hete_kroket_kies', block_id: 'regie', type: 'users_select', selected_user: 'UB' }]);
  assert.equal(t.kop.textContent, '<b>Bravo</b>', 'textContent: de naam wordt nooit html');
  assert.equal(t.kop.children.length, 0);
  assert.equal(t.uitklap.hasAttribute('open'), false);
  assert.equal(t.doc.activeElement, t.kop);
});

test('keuze: met vinkjes blijft de uitklap open, stuurt elke tik alles wat aan staat en toont de kop alle keuzes', () => {
  const t = opzet([{ type: 'actions', block_id: 'r', elements: [{ type: 'multi_static_select', action_id: 'm', placeholder: plain('Kies'), options: opts(5) }] }]);
  t.uitklap.setAttribute('open', '');
  t.knop('o1').click();
  t.knop('o3').click();
  t.knop('o1').click();
  assert.deepEqual(t.verstuurd.map((a) => a.selected_options), [[{ value: 'o1' }], [{ value: 'o1' }, { value: 'o3' }], [{ value: 'o3' }]]);
  assert.equal(t.uitklap.hasAttribute('open'), true);
  assert.equal(t.doc.activeElement, null, 'de focus blijft waar hij was');
  assert.equal(t.kop.textContent, 'Optie 3');
  t.knop('o3').click();
  assert.equal(t.kop.textContent, 'Kies', 'niets meer gekozen: weer de plaatshouder');
});

test('keuze: overflow houdt zijn ⋯; radio in een actions-blok stuurt meteen; een input-blok stuurt niets', () => {
  const meer = opzet([{ type: 'actions', block_id: 'r', elements: [{ type: 'overflow', action_id: 'o', options: opts(3) }] }]);
  meer.knop('o1').click();
  assert.deepEqual(meer.verstuurd, [{ action_id: 'o', block_id: 'r', type: 'overflow', selected_option: { value: 'o1' } }]);
  assert.equal(meer.kop.textContent, '⋯');
  const radio = opzet([{ type: 'actions', block_id: 'r', elements: [{ type: 'radio_buttons', action_id: 'k', options: opts(3) }] }]);
  radio.knop('o0').click();
  assert.deepEqual(radio.verstuurd, [{ action_id: 'k', block_id: 'r', type: 'radio_buttons', selected_option: { value: 'o0' } }]);
  // In een input-blok is een tik alleen een keuze: hij gaat mee met Verstuur (verzamelState), niet als actie.
  const veld = opzet([{ type: 'input', block_id: 'doelwit', label: plain('Wie'), element: { type: 'static_select', action_id: 'keuze', options: opts(6),
    confirm: { title: plain('x'), text: plain('Nooit gevraagd') } } }]);
  veld.knop('o4').click();
  assert.deepEqual(veld.verstuurd, []);
  assert.deepEqual(veld.gevraagd, []);
  assert.deepEqual(veld.aan(), ['o4']);
});

test('foutPlek: de fout van een block_id komt onder zijn veld, nooit onder een keuze met een actie; zonder veld een toast (null)', () => {
  const doc = nepDocument(`<div class="vel-inhoud">${Blokken.blokkenNaarHtml([
    // Een actions-blok met block_id "doelwit" en een keuze: zijn doos heeft data-naam "doelwit.k", maar is geen veld.
    { type: 'actions', block_id: 'doelwit', elements: [{ type: 'static_select', action_id: 'k', options: opts(3) }] },
    // Vóór het veld van "wapen" een actie-doos met dezelfde block_id: de fout moet toch onder het veld.
    { type: 'actions', block_id: 'wapen', elements: [{ type: 'users_select', action_id: 'k' }] },
    { type: 'input', block_id: 'wapen', label: plain('Wapen'), element: { type: 'static_select', action_id: 'keuze', options: opts(6) } },
    { type: 'input', block_id: 'reden', label: plain('Reden'), element: { type: 'plain_text_input', action_id: 'tekst' } },
  ], CTX)}<input name="los.veld"></div>`);
  const wortel = doc.querySelector('.vel-inhoud');
  assert.equal(foutPlek(wortel, 'doelwit'), null, 'een actie-doos is geen veld: dan een toast');
  assert.equal(foutPlek(wortel, 'wapen').querySelector('[data-naam]').dataset.naam, 'wapen.keuze');
  assert.equal(foutPlek(wortel, 'reden').querySelector('[name]').getAttribute('name'), 'reden.tekst');
  assert.equal(foutPlek(wortel, 'los'), null, 'een veld zonder .kg-veld eromheen: geen crash, een toast');
  assert.equal(foutPlek(wortel, 'onbekend'), null);
});
