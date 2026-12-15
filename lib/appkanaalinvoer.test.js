// De commandohulp in het invoerveld van Het Kanaal (app/kanaal-invoer.js): de /-knop, de lijst en de schil.
// Het rekenwerk zelf staat in lib/appcommandohulp.test.js; hier wat in de bron vast moet liggen. Het gedrag met een echte
// browser (toetsenbord blijft open, de cursor staat goed) gaat na in de browser en de simulator.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lees = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const HTML = lees('app', 'index.html');
const INVOER = lees('app', 'kanaal-invoer.js');
const CSS = lees('app', 'app.css').replace(/\/\*[\s\S]*?\*\//g, '');
const sjabloon = /<template id="sjabloon-invoer">([\s\S]*?)<\/template>/.exec(HTML)[1];

test('de /-knop staat tussen de fotoknop en het tekstvak, met een naam voor VoiceOver', () => {
  const knop = sjabloon.indexOf('<button type="button" class="invoer-knop invoer-commandoknop" aria-label="Commando voor de Kroket God">');
  assert.ok(knop > 0, 'de knop staat in het sjabloon');
  assert.ok(knop > sjabloon.indexOf('invoer-fotoknop') && knop < sjabloon.indexOf('<textarea'), 'tussen foto en tekst');
  assert.match(sjabloon, /<textarea class="invoer invoer-tekst"[^>]*aria-autocomplete="list"/);
});

test('commandohulp.js laadt voor kanaal-invoer.js en hoort bij de schil; VERSIE is minstens tempel-schil-18', () => {
  const hulp = HTML.indexOf('<script src="commandohulp.js" defer></script>');
  assert.ok(hulp > 0 && hulp < HTML.indexOf('<script src="kanaal-invoer.js" defer></script>'));
  const { SCHIL } = require('../app/sw.js');
  assert.ok(SCHIL.includes('commandohulp.js'));
  assert.match(lees('lib', 'appserver.js'), /'commandohulp\.js': \[JS, SCHIL\],/);
  const versie = /const VERSIE = 'tempel-schil-(\d+)';/.exec(lees('app', 'sw.js'));
  assert.ok(versie && Number(versie[1]) >= 18, 'VERSIE is minstens tempel-schil-18');
  assert.match(lees('app', 'app.js'), /const VAN_HET_LID = \[[^\]]*'kg_cmd_recent'/);
});

test('kanaal-invoer.js gebruikt de commandohulp, zonder innerHTML', () => {
  const code = INVOER.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!code.includes('innerHTML'));
  assert.ok(INVOER.includes('const H = window.CommandoHulp;'));
  for (const f of ['analyseer', 'kies', 'sjabloonVan', 'onthoud']) assert.ok(INVOER.includes(`H.${f}(`), f);
});

test('een tik op de lijst of de /-knop haalt de focus niet uit het tekstvak (het toetsenbord blijft open)', () => {
  assert.match(INVOER, /lijst\.addEventListener\('mousedown', \(ev\) => ev\.preventDefault\(\)\)/);
  assert.match(INVOER, /commandoKnop\.addEventListener\('mousedown', \(ev\) => ev\.preventDefault\(\)\)/);
});

test('Enter kiest een suggestie alleen als die met de pijltjes gekozen is; anders verstuurt hij zoals altijd', () => {
  assert.match(INVOER, /hulp\.actief >= 0/);
  assert.match(INVOER, /ArrowDown/);
  assert.match(INVOER, /ArrowUp/);
});

// De inhoud van de eerste regel die precies met deze selector begint.
function regel(selector) {
  const i = CSS.split('\n').find((r) => r.startsWith(`${selector} {`));
  assert.ok(i, `regel ${selector}`);
  return i;
}

test('de suggesties zijn groot genoeg om aan te tikken, en de knop heeft de vorm van de andere knoppen', () => {
  assert.match(regel('.hulp'), /min-height: 44px/);
  assert.ok(regel('.hulp-uitleg').includes('text-overflow: ellipsis'));
  assert.ok(regel('.hulp-kop'));
  assert.ok(regel('.hulp-hint'));
  assert.ok(regel('.invoer-commandoknop'));
  assert.match(regel('.hulp[aria-selected="true"]'), /background/);
});

test('de /-knop zet tekst en cursor vóór de focus (anders opent iOS met de hoofdlettertoets aan)', () => {
  const romp = INVOER.slice(INVOER.indexOf('function zetCommando()'), INVOER.indexOf('function avatar('));
  assert.ok(romp.includes('ta.value = nieuw;') && romp.includes('ta.focus();'));
  assert.ok(romp.indexOf('ta.value = nieuw;') < romp.indexOf('ta.focus();'));
  assert.ok(romp.indexOf('ta.setSelectionRange(') < romp.indexOf('ta.focus();'));
});

test('bij versturen wordt een bekend commandowoord klein gemaakt (de bot kent geen "Ranglijst")', () => {
  const romp = INVOER.slice(INVOER.indexOf('async function verstuur()'));
  assert.ok(romp.indexOf('H.kleinCommando(ruw, hulpRegels(), leden()') > -1);
  assert.ok(romp.indexOf('H.kleinCommando(') < romp.indexOf('O.naarSlack('));
});

test('anonieme commando\'s worden niet onthouden', () => {
  const romp = INVOER.slice(INVOER.indexOf('function bewaarRecent('), INVOER.indexOf('function bewaarRecent(') + 400);
  assert.match(romp, /H\.onthoudbaar\(gebruik, /);
});

test('ontbreekt de /-knop (oude index.html uit de cache), dan werkt de rest van de invoer gewoon door', () => {
  assert.match(INVOER, /const commandoKnop = \$\('\.invoer-commandoknop'\) \|\| document\.createElement\('button'\);/);
});

test('een bericht gaan bewerken sluit een open commandolijst (geen oude suggestie op de nieuwe tekst)', () => {
  const romp = INVOER.slice(INVOER.indexOf('function bewerk(m)'), INVOER.indexOf('function bewerk(m)') + 600);
  assert.ok(romp.includes('sluitLijst();'));
  assert.ok(romp.indexOf('sluitLijst();') < romp.indexOf('ta.value = tekst;'));
});
