// De Tempel als app op een iPhone: geen zwarte balk onderaan.
// Sinds iOS 26 stopt de weblaag van een beginscherm-app met doorzichtige statusbalk de hoogte van die statusbalk boven
// de onderrand (gemeten in de simulator: innerHeight 812 van 874; WebKit-bug 301994). Het stuk eronder tekent iOS
// zelf, in de achtergrondkleur van de body (in de simulator nagemeten met een rode body). Niets in de pagina kan daar
// tekenen: een body van 100lvh wordt op 812 afgeknipt. Dus: de body houdt het donker van de app, en de ruimte voor de
// thuisbalk vervalt binnen de weblaag, want die valt in de strook van iOS.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// De inhoud van de eerste regel die met deze selector begint.
function regel(selector, bron = css) {
  const i = bron.search(new RegExp(`(^|\\n|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`));
  assert.ok(i >= 0, `geen regel voor ${selector}`);
  const open = bron.indexOf('{', i);
  return bron.slice(open + 1, bron.indexOf('}', open));
}

test('de body houdt het donker van de app: daarin tekent iOS de strook onderaan', () => {
  assert.match(regel('body'), /background:\s*var\(--bg\)/);
  const schil = regel('.schil body');
  assert.ok(!/background/.test(schil) || /background:\s*var\(--bg\)/.test(schil), `.schil body kleurt de strook: ${schil}`);
});

test('als app op een iPhone trekt --onder de strook van iOS (100lvh - 100dvh) van de thuisbalkruimte af', () => {
  const m = /@media \(display-mode: standalone\)\s*\{([\s\S]*?)\n\}/.exec(css);
  assert.ok(m, 'geen @media (display-mode: standalone)');
  const ios = /@supports \(-webkit-touch-callout: none\)\s*\{([\s\S]*?)\n  \}/.exec(m[1]);
  assert.ok(ios, 'geen @supports (-webkit-touch-callout: none) binnen de app-stand');
  assert.match(regel(':root', ios[1]),
    /--onder:\s*max\(0px,\s*env\(safe-area-inset-bottom,\s*0px\)\s*-\s*\(100lvh\s*-\s*100dvh\)\)/);
});

test('de schil rekt niet uit tot onder de weblaag (wat daar staat knipt iOS af)', () => {
  assert.doesNotMatch(css, /\.schil body\s*\{[^}]*lvh/);
});

// De Tempel 2.0 (spec §1): vijf tabs, en het belletje voor "Voor uw ogen alleen" rechtsboven op elke tab behalve Het
// Kanaal.
const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

test('schil: vijf tabknoppen in de volgorde vandaag, spelen, kanaal, rijk, ik', () => {
  const balk = /<nav class="tabbalk"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
  assert.ok(balk, 'geen <nav class="tabbalk">');
  const tabs = [...balk[1].matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['vandaag', 'spelen', 'kanaal', 'rijk', 'ik']);
  // Bij elke knop een tab met dezelfde naam, en geen andere tabs (het postvak is een vel, geen tab meer).
  const secties = [...html.matchAll(/<section class="tab"[^>]*data-tab="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...secties].sort(), [...tabs].sort());
});

test('schil: belletje met teller op vandaag, spelen, rijk en ik', () => {
  const secties = [...html.matchAll(/<section class="tab"[^>]*data-tab="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
  assert.equal(secties.length, 5);
  for (const [, naam, inhoud] of secties) {
    const bel = /<button[^>]*class="bel"[^>]*>([\s\S]*?)<\/button>/.exec(inhoud);
    if (naam === 'kanaal') { assert.equal(bel, null, 'Het Kanaal heeft geen belletje'); continue; }
    assert.ok(bel, `${naam}: geen belletje`);
    assert.match(bel[0], /type="button"/, `${naam}: het belletje is een knop`);
    assert.match(bel[0], /aria-label="Voor uw ogen alleen"/, `${naam}: het belletje heeft een naam`);
    assert.match(bel[1], /<span class="teller"[^>]*\bhidden\b[^>]*><\/span>/, `${naam}: geen (verborgen) teller op het belletje`);
    // Rechtsboven: in de navigatiebalk, rechts.
    assert.match(inhoud, /<div class="navbalk-rechts">\s*<button[^>]*class="bel"/, `${naam}: het belletje staat niet rechtsboven`);
  }
});

test('schil: het belletje is minstens 44 bij 44 en zijn teller staat binnen de knop', () => {
  const bel = regel('.bel');
  assert.match(bel, /width:\s*44px/);
  assert.match(bel, /height:\s*44px/);
  assert.match(bel, /position:\s*relative/);
});

// De Tempel 2.0 (Taak 17, ruling R7): de beweging van 2.0 (kaart-veer bij het vegen, eindbaas-schud bij een aanval,
// confetti-val bij feest, podium-op in Het Rijk) speelt alleen zonder prefers-reduced-motion. De oudere animaties van
// Nachtfrituur vallen hier buiten; die zet de algemene regel bij reduce al stil.
const NIEUW = ['kaart-veer', 'eindbaas-schud', 'confetti-val', 'podium-op'];
const naamIn = (naam, tekst) => new RegExp(`(?<![\\w-])${naam}(?![\\w-])`).test(tekst);

// [begin, eind] van elk blok @media (prefers-reduced-motion: no-preference) { … }.
function zonderVoorkeur() {
  const uit = [];
  for (const m of css.matchAll(/@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    let diepte = 0;
    let j = open;
    for (; j < css.length; j += 1) {
      if (css[j] === '{') diepte += 1;
      else if (css[j] === '}' && (diepte -= 1) === 0) break;
    }
    uit.push([open, j]);
  }
  return uit;
}

// Elke declaratie animation: of animation-name: met waar hij staat en de selector van zijn regel.
function animaties() {
  return [...css.matchAll(/animation(?:-name)?\s*:\s*([^;}]*)/g)].map((m) => {
    const open = css.lastIndexOf('{', m.index);
    const grens = Math.max(css.lastIndexOf('}', open), css.lastIndexOf('{', open - 1));
    return { plek: m.index, waarde: m[1], selector: css.slice(grens + 1, open).trim() };
  });
}

test('schil: animaties alleen zonder reduced motion', () => {
  for (const naam of NIEUW) {
    const keer = [...css.matchAll(new RegExp(`@keyframes\\s+${naam}\\s*\\{`, 'g'))].length;
    assert.equal(keer, 1, `@keyframes ${naam}: precies één keer`);
  }
  const blokken = zonderVoorkeur();
  assert.ok(blokken.length > 0, 'geen @media (prefers-reduced-motion: no-preference)');
  const binnen = (i) => blokken.some(([a, b]) => i > a && i < b);
  for (const naam of NIEUW) {
    const gebruik = animaties().filter((a) => naamIn(naam, a.waarde));
    assert.ok(gebruik.length > 0, `${naam} wordt nergens gebruikt`);
    for (const a of gebruik) assert.ok(binnen(a.plek), `${a.selector} { animation: ${a.waarde} } staat buiten no-preference`);
  }
});

test('schil: confetti verschijnt niet bij reduced motion (ook niet stil op het scherm)', () => {
  assert.match(regel('.uitslag-confetti'), /display:\s*none/);
  const blokken = zonderVoorkeur().map(([a, b]) => css.slice(a, b));
  assert.ok(blokken.some((b) => /\.uitslag-confetti\s*\{[^}]*display:\s*block/.test(b)),
    'de confetti komt alleen in beeld binnen @media (prefers-reduced-motion: no-preference)');
});

test('schil: podium, ring en binnenverende tegels spelen op een klasse die de app één keer zet', () => {
  const eis = { 'podium-op': /\.rj-podium--op\b/, 'ik-ring-in': /\.ik-ring-boog--in\b/, 'kaart-veer': /\.(opkomst|veer-in)\b/ };
  for (const [naam, klasse] of Object.entries(eis)) {
    const gebruik = animaties().filter((a) => naamIn(naam, a.waarde));
    assert.ok(gebruik.length > 0, `${naam} wordt nergens gebruikt`);
    for (const a of gebruik) assert.match(a.selector, klasse, `${naam} speelt bij elke tekening: ${a.selector}`);
  }
});

test('titelkaarten op Ik breken woorden met een koppelteken, nooit midden in het woord', () => {
  const r = regel('.ik-titel-naam');
  assert.match(r, /(^|[\s;])hyphens:\s*auto/);
  assert.match(r, /-webkit-hyphens:\s*auto/);
  assert.ok(!/break-all|anywhere/.test(r), `.ik-titel-naam breekt overal: ${r}`);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8'), /<html[^>]*lang="nl"/);
});

test('de ledenkaarten en de titels scrollen niet meer opzij', () => {
  for (const sel of ['.inv-kaarten', '.ik-titels', '.inv-lidkaart', '.ik-titel']) {
    const r = regel(sel);
    assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1|flex:\s*0 0/.test(r), `${sel} veegt nog: ${r}`);
  }
});

test('nergens in de app nog een veegrij', () => {
  assert.doesNotMatch(css, /scroll-snap/);
  assert.doesNotMatch(css, /pan-x/);
});

test('geen zoom: de viewport staat vast op schaal 1', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  const vp = /<meta name="viewport" content="([^"]+)">/.exec(index)[1];
  assert.match(vp, /maximum-scale=1(\D|$)/);
  assert.match(vp, /user-scalable=no/);
  assert.match(vp, /viewport-fit=cover/);
  assert.match(vp, /interactive-widget=resizes-content/);
});

test('geen zoom: een dubbele tik zoomt nergens in', () => {
  for (const sel of ['html', 'body', '.vel-inhoud', '.aanmelden']) {
    assert.match(regel(sel), /touch-action:\s*manipulation/, `${sel} zonder touch-action: manipulation`);
  }
  assert.match(regel('.rol'), /touch-action:\s*pan-y/);
});

test('geen zoom: tekstvakken blijven minstens 16 px, anders zoomt iOS in', () => {
  assert.match(css, /input,\s*textarea,\s*select\s*\{[^}]*font-size:\s*max\(16px,\s*1em\)/);
});

test('raster: twee gelijke kolommen, en de spellenrij scrolt niet meer opzij', () => {
  assert.match(regel('.tl-raster'), /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(regel('.tl-raster > *'), /min-width:\s*0/);
  const rij = regel('.sp-rij');
  assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1/.test(rij), `.sp-rij veegt nog: ${rij}`);
});

test('spellentitels breken met een koppelteken, nooit midden in het woord', () => {
  const r = regel('.sp-titel');
  assert.match(r, /(^|[\s;])hyphens:\s*auto/);
  assert.match(r, /-webkit-hyphens:\s*auto/);
  assert.ok(!/anywhere|break-all/.test(r), r);
});

test('Uw beurt en Ook vandaag scrollen niet meer opzij', () => {
  for (const sel of ['.vd-carrousel', '.kg-carrousel']) {
    const r = regel(sel);
    assert.ok(!/overflow-x|scroll-snap|pan-x|calc\(-1/.test(r), `${sel} veegt nog: ${r}`);
  }
  assert.ok(!/scroll-snap|flex:\s*0 0/.test(regel('.vd-carrousel > li')));
  assert.match(regel('.kg-carrousel'), /flex-direction:\s*column/);
  assert.ok(!/78%|scroll-snap/.test(regel('.kg-carrousel > *')), 'kaart van Ook vandaag heeft nog een veegbreedte');
  assert.match(regel('.kg-carrousel > *'), /min-width:\s*0/);
});

test('opdrachttitels breken met een koppelteken, nooit midden in het woord', () => {
  const r = regel('.vd-kaart-titel');
  assert.match(r, /(^|[\s;])hyphens:\s*auto/);
  assert.ok(!/anywhere|break-all/.test(r), r);
});

// De tabbalk als zwevende glazen capsule (Tempel 3): nooit tegen de onderrand of in de ronde hoeken van het scherm.
test('schil: de tabbalk zweeft: zijmarges, een marge onder en ronde uiteinden', () => {
  const balk = regel('.tabbalk');
  assert.match(balk, /left:\s*var\(--balk-zij-l\)/);
  assert.match(balk, /right:\s*var\(--balk-zij-r\)/);
  assert.match(balk, /bottom:\s*var\(--balk-onder\)/);
  assert.match(balk, /border-radius:\s*calc\(var\(--balk-h\)\s*\/\s*2\)/);
  assert.match(balk, /backdrop-filter:/);
  const root = regel(':root');
  assert.match(root, /--balk-onder:\s*max\(10px,\s*calc\(var\(--onder\)\s*-\s*12px\)\)/, 'altijd minstens 10px boven de onderrand');
  assert.match(root, /--balk-zij-l:\s*max\(14px,\s*env\(safe-area-inset-left,\s*0px\)\)/);
  assert.match(root, /--balk-zij-r:\s*max\(14px,\s*env\(safe-area-inset-right,\s*0px\)\)/);
  assert.match(root, /--tabs:\s*calc\(var\(--balk-h\)\s*\+\s*var\(--balk-onder\)\)/, '--tabs is de ruimte die de balk onderaan inneemt');
});

test('schil: een glazen druppel achter de gekozen tab, die alleen zonder reduced motion meeschuift', () => {
  const balk = /<nav class="tabbalk"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.match(balk, /<span class="tabdruppel" aria-hidden="true"><\/span>/);
  for (const [i, tab] of ['vandaag', 'spelen', 'kanaal', 'rijk', 'ik'].entries()) {
    const r = regel(`.tabbalk[data-tab="${tab}"] .tabdruppel`);
    assert.match(r, new RegExp(`--druppel-nr:\\s*${i}`), `${tab}: plek ${i}`);
  }
  const blokken = zonderVoorkeur().map(([a, b]) => css.slice(a, b));
  assert.ok(blokken.some((b) => /\.tabdruppel\s*\{[^}]*transition:/.test(b)), 'de druppel schuift alleen binnen no-preference');
  assert.doesNotMatch(regel('.tabdruppel'), /transition:/);
});

test('schil: tabknoppen even breed, zodat de druppel precies onder elke tab valt', () => {
  assert.match(regel('.tabknop'), /flex:\s*1 1 0/);
});

test('tabbalk: wijkt als het toetsenbord open is (html.typt), zonder animatie bij minder beweging', () => {
  const regel = (sel) => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css); return m ? m[1] : ''; };
  const weg = regel('html.typt .tabbalk');
  assert.match(weg, /opacity:\s*0/);
  assert.match(weg, /pointer-events:\s*none/);
  assert.match(weg, /visibility:\s*hidden/);
  assert.match(regel('html.typt .tempel::after'), /opacity:\s*0/);
  assert.doesNotMatch(regel('.tabbalk'), /transition/, 'de basisregel van de balk animeert niet (alleen binnen no-preference)');
});

test('Het Kanaal: tijdens het typen zakt het invoerveld naar de plek van de weggeweken tabbalk', () => {
  const regel = (sel) => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css); return m ? m[1] : ''; };
  const invoer = regel('html.typt .scherm--kanaal > .invoer-balk');
  assert.match(invoer, /bottom:\s*max\(6px,\s*var\(--toetsenbord,\s*0px\)\)/);
  assert.doesNotMatch(invoer, /--tabs/);
  assert.match(regel('html.typt .scherm--kanaal .rol'), /padding-bottom:[^;]*max\(6px,\s*var\(--toetsenbord,\s*0px\)\)/);
  assert.match(regel('html.typt .naar-onder'), /bottom:[^;]*max\(6px,\s*var\(--toetsenbord,\s*0px\)\)/);
});
