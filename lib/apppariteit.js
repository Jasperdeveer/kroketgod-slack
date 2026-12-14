// Pariteit tussen Slack en De Tempel (spec §6): telt elke knop, keuze, veld en elk woord in de blokken van de bot, en
// in de HTML die de app ervan tekent. Zo ziet een test meteen wanneer de app iets laat vallen, ook bij een nieuwe
// functie van de bot. Alleen voor Node (de tests); de HTML is onze eigen uitvoer, dus regexen volstaan.
//
// Sleutels:
//   knop:<action_id>:<value>    een knop met action_id
//   link:<url>                  een knop met alleen een url
//   keuze:<action_id>:<value>   een optie van een keuzelijst, overflow, radio of vinkjes (ook in option_groups)
//   lid:<action_id>             een users_select (het ledenraster)
//   veld:<block_id>.<action_id> het element van een input-blok
//   element:<type>:<action_id>  een element dat de app niet tekent: dat ontbreekt dus altijd in de app

'use strict';

const OPTIES = new Set(['static_select', 'multi_static_select', 'overflow', 'radio_buttons', 'checkboxes']);
const INVOER = new Set(['plain_text_input', 'number_input', 'url_text_input', 'static_select', 'multi_static_select',
  'users_select', 'radio_buttons', 'checkboxes']);

const opties = (el) => [...(el.options || []), ...(el.option_groups || []).flatMap((g) => g.options || [])];

function elementSleutels(el, blockId, inInput, uit) {
  if (!el || typeof el !== 'object') return;
  if (inInput) {
    if (blockId != null && INVOER.has(el.type)) uit.add(`veld:${blockId}.${el.action_id}`);
    else if (el.action_id) uit.add(`element:${el.type}:${el.action_id}`);
    return;
  }
  if (el.type === 'button') {
    if (el.action_id) uit.add(`knop:${el.action_id}:${el.value == null ? '' : el.value}`);
    else if (el.url) uit.add(`link:${el.url}`);
  } else if (OPTIES.has(el.type)) {
    for (const o of opties(el)) uit.add(`keuze:${el.action_id}:${o.value}`);
  } else if (el.type === 'users_select') {
    uit.add(`lid:${el.action_id}`);
  } else if (el.action_id) {
    uit.add(`element:${el.type}:${el.action_id}`);
  }
}

function loop(blocks, uit) {
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'section' && b.accessory && b.accessory.type !== 'image') elementSleutels(b.accessory, b.block_id, false, uit);
    else if (b.type === 'actions') for (const e of b.elements || []) elementSleutels(e, b.block_id, false, uit);
    else if (b.type === 'card') for (const e of b.actions || []) elementSleutels(e, b.block_id, false, uit);
    else if (b.type === 'carousel') loop(b.elements, uit);
    else if (b.type === 'container') loop(b.child_blocks, uit);
    else if (b.type === 'input') elementSleutels(b.element, b.block_id, true, uit);
  }
  return uit;
}

const bedieningVanBlokken = (blocks) => [...loop(blocks, new Set())].sort();

// ── De HTML van de app ──
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', times: '×', nbsp: ' ' };
const ontEnt = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (heel, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return Object.hasOwn(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : heel;
});
const attr = (attrs, naam) => {
  const m = new RegExp(`\\s${naam}="([^"]*)"`).exec(attrs);
  return m ? ontEnt(m[1]) : null;
};
const json = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };

// De dozen van keuzes (app/blokken.js met de bouwstenen van app/invoer.js): een <div> met data-type, tot en met zijn
// eigen </div> (er kunnen <div>'s in zitten). Geeft [{ attrs, binnen }] en de html zonder die dozen.
function dozenUit(html) {
  const dozen = [];
  let rest = '';
  let vanaf = 0;
  const begin = /<div\b([^>]*\sdata-type="[^"]*"[^>]*)>/g;
  for (let m; (m = begin.exec(html));) {
    const tag = /<\/?div\b[^>]*>/g;
    tag.lastIndex = begin.lastIndex;
    let diep = 1;
    let t;
    while (diep && (t = tag.exec(html))) diep += t[0][1] === '/' ? -1 : 1;
    const eind = t ? t.index : html.length;
    dozen.push({ attrs: m[1], binnen: html.slice(begin.lastIndex, eind) });
    rest += `${html.slice(vanaf, m.index)} `;
    vanaf = t ? tag.lastIndex : html.length;
    begin.lastIndex = vanaf;
  }
  return { dozen, rest: rest + html.slice(vanaf) };
}

function bedieningVanHtml(html) {
  const uit = new Set();
  // Keuzes: met data-actie elke optie (data-waarde; users_select: het lid), zonder data-actie het veld (data-naam,
  // een input-blok; ook plus en min).
  const { dozen, rest } = dozenUit(String(html));
  for (const { attrs, binnen } of dozen) {
    const d = json(attr(attrs, 'data-actie'));
    if (d) {
      if (d.type === 'users_select') uit.add(`lid:${d.action_id}`);
      else for (const [, v] of binnen.matchAll(/\sdata-waarde="([^"]*)"/g)) uit.add(`keuze:${d.action_id}:${ontEnt(v)}`);
    } else if (attr(attrs, 'data-naam') != null) uit.add(`veld:${attr(attrs, 'data-naam')}`);
  }
  // Knoppen, tegels en rijen: data-actie, en met data-keuze een gekozen optie.
  for (const [, attrs] of rest.matchAll(/<[a-z]+\b([^>]*\sdata-actie="[^"]*"[^>]*)>/g)) {
    const d = json(attr(attrs, 'data-actie'));
    if (!d) continue;
    const keuze = json(attr(attrs, 'data-keuze'));
    if (keuze) {
      for (const o of keuze.selected_options || (keuze.selected_option ? [keuze.selected_option] : [])) uit.add(`keuze:${d.action_id}:${o.value}`);
    } else if (d.type === 'button') uit.add(`knop:${d.action_id}:${d.value == null ? '' : d.value}`);
  }
  // Velden van een input-blok (geen data-actie) en links.
  for (const [, attrs] of rest.matchAll(/<(?:input|textarea)\b([^>]*)>/g)) {
    if (attr(attrs, 'data-actie') == null && attr(attrs, 'name') != null) uit.add(`veld:${attr(attrs, 'name')}`);
  }
  for (const [, attrs] of rest.matchAll(/<a\b([^>]*)>/g)) {
    if (/\bkg-knop\b/.test(attr(attrs, 'class') || '') && attr(attrs, 'href')) uit.add(`link:${attr(attrs, 'href')}`);
  }
  return [...uit].sort();
}

// De tabs van De Tempel 2.0 sturen niet met data-actie (de bloklaag) maar met eigen data-attributen: Vandaag de knop zelf
// (data-vd-actie, met data-vd-value), Spelen, Het Rijk en Ik een menu-optie als rij (data-sp|rj|ik-(n)menu met -keuze) en
// Spelen een Overig-kaart (data-sp-overig="knop:<id>" of "menu:<optie>"). Dezelfde sleutels als bedieningVanBlokken; waar de
// waarde of het menu niet bekend is staat een *: knop:<id>:* (elke value) en keuze:*:<optie> (elk menu).
function bedieningVanTabs(html) {
  const uit = new Set();
  const s = String(html);
  for (const [, attrs] of s.matchAll(/<[a-z]+\b([^>]*\sdata-vd-actie="[^"]*"[^>]*)>/g)) {
    const v = attr(attrs, 'data-vd-value');
    uit.add(`knop:${attr(attrs, 'data-vd-actie')}:${v == null ? '' : v}`);
  }
  for (const [, attrs] of s.matchAll(/<[a-z]+\b([^>]*\sdata-(?:sp|rj|ik)-n?keuze="[^"]*"[^>]*)>/g)) {
    const m = /\sdata-(sp|rj|ik)-(n?)keuze="/.exec(attrs);
    const menu = attr(attrs, `data-${m[1]}-${m[2]}menu`);
    if (menu != null) uit.add(`keuze:${menu}:${attr(attrs, `data-${m[1]}-${m[2]}keuze`)}`);
  }
  for (const [, attrs] of s.matchAll(/<[a-z]+\b([^>]*\sdata-sp-overig="[^"]*"[^>]*)>/g)) {
    const o = attr(attrs, 'data-sp-overig');
    if (o.startsWith('knop:')) uit.add(`knop:${o.slice(5)}:*`);
    else if (o.startsWith('menu:')) uit.add(`keuze:*:${o.slice(5)}`);
  }
  return [...uit].sort();
}

// Staat de sleutel van de Home (knop:<id>:<value>, keuze:<menu>:<optie>) in zo'n lijst, met * als jokerteken per deel?
function sleutelIn(sleutel, lijst) {
  const delen = String(sleutel).split(':');
  return lijst.some((g) => {
    const d = String(g).split(':');
    return d.length === delen.length && d.every((x, i) => x === '*' || x === delen[i]);
  });
}

// ── Woorden ──
// Aan beide kanten hetzelfde: kleine letters, zonder opmaaktekens, emoji, balken en leestekens. Zo telt de tekstlaag
// (zinsletters, een echte balk) niet als verschil, maar een zin die wegvalt wel.
const PICTO = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}️‍]/gu;
function woorden(tekst) {
  return String(tekst).toLocaleLowerCase('nl').replace(PICTO, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ').filter((w) => w.length >= 2);
}

// mrkdwn van de bot als leesbare tekst: links hun label, mentions de naam, :emoji: weg, Slack-entiteiten terug.
function mrkdwnTekst(t, ctx) {
  const namen = (ctx && ctx.namen) || {};
  return String(t == null ? '' : t)
    .replace(/<([^<>\n]*)>/g, (_, inhoud) => {
      const i = inhoud.indexOf('|');
      const doel = i < 0 ? inhoud : inhoud.slice(0, i);
      const label = i < 0 ? '' : inhoud.slice(i + 1);
      if (doel[0] === '@') return Object.hasOwn(namen, doel.slice(1)) ? namen[doel.slice(1)] : doel.slice(1);
      if (doel[0] === '!') return ['here', 'channel', 'everyone'].includes(doel.slice(1).split('^')[0]) ? 'iedereen' : (label || doel.slice(1));
      if (doel[0] === '#') return label || doel.slice(1);
      return label || doel;
    })
    .replace(/:[a-z0-9_+-]{1,64}(?:::skin-tone-[2-6])?:/gi, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

const tekstVan = (t, ctx) => {
  if (!t) return '';
  if (typeof t === 'string') return t;
  return t.type === 'mrkdwn' ? mrkdwnTekst(t.text, ctx) : String(t.text == null ? '' : t.text);
};
const celTekst = (cel) => {
  if (cel == null) return '';
  if (typeof cel !== 'object') return String(cel);
  if (typeof cel.text === 'string') return cel.text;
  return (cel.elements || []).map(celTekst).join('');
};

function zichtbareTeksten(blocks, ctx, uit) {
  const el = (e) => {
    if (!e || typeof e !== 'object') return;
    if (e.text) uit.push(tekstVan(e.text, ctx));
    for (const o of opties(e)) { uit.push(tekstVan(o.text, ctx)); if (o.description) uit.push(tekstVan(o.description, ctx)); }
    for (const g of e.option_groups || []) uit.push(tekstVan(g.label, ctx));
  };
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b !== 'object') continue;
    switch (b.type) {
      case 'section':
        uit.push(tekstVan(b.text, ctx));
        for (const f of b.fields || []) uit.push(tekstVan(f, ctx));
        if (b.accessory && b.accessory.type !== 'image') el(b.accessory);
        break;
      case 'header': uit.push(tekstVan(b.text, ctx)); break;
      case 'context': for (const e of b.elements || []) if (e && e.type !== 'image') uit.push(tekstVan(e, ctx)); break;
      case 'actions': for (const e of b.elements || []) el(e); break;
      case 'card':
        for (const k of ['title', 'subtitle', 'body']) uit.push(tekstVan(b[k], ctx));
        for (const e of b.actions || []) el(e);
        break;
      case 'carousel': zichtbareTeksten(b.elements, ctx, uit); break;
      case 'container': uit.push(tekstVan(b.title, ctx)); zichtbareTeksten(b.child_blocks, ctx, uit); break;
      case 'alert': uit.push(tekstVan(b.text, ctx)); break;
      case 'image': uit.push(tekstVan(b.title, ctx)); break;
      case 'input':
        uit.push(tekstVan(b.label, ctx), tekstVan(b.hint, ctx));
        if (b.element) for (const o of opties(b.element)) uit.push(tekstVan(o.text, ctx));
        break;
      case 'table': case 'data_table': for (const r of b.rows || []) for (const c of Array.isArray(r) ? r : []) uit.push(celTekst(c)); break;
      case 'data_visualization': {
        const g = b.chart || {};
        uit.push(tekstVan(b.title, ctx));
        for (const s of g.series || []) { uit.push(String(s.name || '')); for (const p of s.data || []) uit.push(String(p.label || ''), String(p.value == null ? '' : p.value)); }
        break;
      }
      default: break;
    }
  }
  return uit;
}

function woordenVanBlokken(blocks, ctx) {
  const kaart = new Map();
  for (const t of zichtbareTeksten(blocks, ctx, [])) for (const w of woorden(t)) if (!kaart.has(w)) kaart.set(w, t.replace(/\s+/g, ' ').trim());
  return kaart;
}

function woordenVanHtml(html) {
  const s = String(html);
  // Ook zichtbaar zonder tekstinhoud: een aria-label.
  // Alleen op een bediening zonder eigen zichtbare tekst (een knop met alleen een icoon): een label op een lijst, sectie of
  // balk is geen zichtbaar woord en mag een ontbrekend woord dus niet verbergen.
  const labels = [];
  for (const [, tag, attrs, binnen] of s.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const a = attr(attrs, 'aria-label');
    if (a != null && !woorden(ontEnt(binnen.replace(/<[^>]*>/g, ' '))).length) labels.push(ontEnt(a));
  }
  for (const [, , attrs] of s.matchAll(/<(input|img)\b([^>]*)>/g)) {
    const a = attr(attrs, 'aria-label');
    if (a != null) labels.push(ontEnt(a));
  }
  const tekst = ontEnt(s.replace(/<[^>]*>/g, ' '));
  return new Set([...woorden(tekst), ...labels.flatMap(woorden)]);
}

function vergelijk(blocks, htmls, ctx) {
  const lijst = Array.isArray(htmls) ? htmls : [htmls];
  const bediening = new Set(lijst.flatMap(bedieningVanHtml));
  const hw = new Set(lijst.flatMap((h) => [...woordenVanHtml(h)]));
  return {
    bedieningOntbreekt: bedieningVanBlokken(blocks).filter((k) => !bediening.has(k)),
    tekstOntbreekt: [...woordenVanBlokken(blocks, ctx)].filter(([w]) => !hw.has(w)).map(([w, bron]) => `"${w}" (uit: ${bron.slice(0, 80)})`),
  };
}

module.exports = { bedieningVanBlokken, bedieningVanHtml, bedieningVanTabs, sleutelIn, woordenVanBlokken, woordenVanHtml, vergelijk };
