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
