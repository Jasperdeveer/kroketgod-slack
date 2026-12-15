// Tests voor het meldingenscherm van De Tempel (app/meldingen.js, Ik › Meldingen): de schakelaars per pushsoort
// (De Tempel 3, F3). Het pure deel draait in Node; de browserkant (toestemming, abonnement) niet. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const M = require('../app/meldingen.js');
const { SOORTEN, STANDAARD, NEUTRAAL } = require('./apppush.js');
const { pushTekst, GEVALLEN, FLUISTER } = require('./pushteksten.js');

test('meldingen: precies de soorten van de server, elk in één groep, in de volgorde van de brief', () => {
  assert.deepEqual(M.SOORTEN.map((s) => s.soort).sort(), [...SOORTEN].sort(), 'één bron: de lijst van de server');
  assert.deepEqual(M.GROEPEN.map((g) => g.titel), ['Over u', 'Wat afloopt', 'Het genootschap']);
  assert.deepEqual(M.GROEPEN.map((g) => g.soorten), [
    ['persoonlijk', 'fluister', 'eer', 'aanval', 'troon', 'ingehaald', 'titel'],
    ['seintje'],
    ['moment', 'winst', 'weekvijand', 'munt'],
  ]);
  assert.deepEqual(M.GROEPEN.flatMap((g) => g.soorten).sort(), [...SOORTEN].sort());
});

test('meldingen: elke soort heeft een label, één regel uitleg en een voorbeeld zoals de server hem echt stuurt', () => {
  const labels = Object.fromEntries(M.SOORTEN.map((s) => [s.soort, s.label]));
  assert.deepEqual(labels, {
    persoonlijk: 'Voor u alleen (postvak, genoemd worden)',
    fluister: 'Gefluister',
    eer: 'Geëerd',
    aanval: 'Belaagd (roof, duel, gele kaart, tribunaal tegen u)',
    troon: 'De troon (van de troon gestoten)',
    ingehaald: 'Ingehaald op de ranglijst',
    titel: 'Nieuwe titel of rang',
    seintje: 'Bijna te laat',
    moment: 'Grote momenten',
    winst: 'Winst',
    weekvijand: 'Terugslag van de weekvijand',
    munt: 'Kroketpunt',
  });
  // Elk voorbeeld is een tekst die lib/pushteksten.js voor een van zijn gevallen ook echt kan geven (persoonlijk: de
  // neutrale tekst). Zo kan het voorbeeld nooit iets beloven wat de server niet doet.
  const mogelijk = (soort, v) => Object.entries(GEVALLEN[soort]).some(([geval, n]) => Array.from({ length: n }, (_, k) =>
    pushTekst(soort, geval, v.gegevens, () => (k + 0.5) / n)).includes(v.tekst));
  for (const s of M.SOORTEN) {
    assert.ok(s.uitleg && !s.uitleg.includes('\n') && s.uitleg.length <= 160, `${s.soort}: één regel uitleg`);
    if (s.soort === 'persoonlijk') { assert.equal(s.voorbeeld.tekst, NEUTRAAL); continue; }
    if (s.soort === 'fluister') { assert.ok(FLUISTER.includes(s.voorbeeld.tekst)); continue; }
    assert.ok(mogelijk(s.soort, s.voorbeeld), `${s.soort}: "${s.voorbeeld.tekst}" komt zo van de server`);
  }
  assert.equal(M.SOORTEN.find((s) => s.soort === 'moment').voorbeeld.tekst, '🥀 De onthulling is daar. Kom kijken.');
});

test('meldingen: het scherm tekent per soort een schakelaar in zijn groep, met de stand van de server', () => {
  const html = M.schakelaarsHtml({ ...STANDAARD, winst: false });
  for (const g of M.GROEPEN) assert.ok(html.includes(`<h3 class="groep-kop">${g.titel}</h3>`), g.titel);
  for (const soort of SOORTEN) {
    const m = new RegExp(`<input type="checkbox" class="schakel" data-soort="${soort}"( checked)?>`).exec(html);
    assert.ok(m, `een schakelaar voor ${soort}`);
    assert.equal(!!m[1], soort !== 'winst' && soort !== 'ingehaald', `${soort} staat zoals de server zegt`);
  }
  assert.equal((html.match(/class="schakel"/g) || []).length, SOORTEN.length);
  assert.ok(html.includes('Zo klinkt het: '), 'met de voorbeeldzin');
  assert.ok(html.includes('Belaagd (roof, duel, gele kaart, tribunaal tegen u)'));
  // Zonder voorkeuren (de server antwoordde niet): alles uit en niet te bedienen.
  assert.equal((M.schakelaarsHtml(null).match(/ disabled>/g) || []).length, SOORTEN.length);
  // Volgorde: de groepen na elkaar, de soorten in hun groep.
  const plek = (soort) => html.indexOf(`data-soort="${soort}"`);
  assert.ok(M.GROEPEN.flatMap((g) => g.soorten).every((s, i, a) => i === 0 || plek(a[i - 1]) < plek(s)));
});

test('meldingen: alles ontsnapt en geen inline stijl of script (CSP)', () => {
  const html = M.schakelaarsHtml(STANDAARD);
  assert.ok(!/style=|<script|on[a-z]+=/i.test(html));
  assert.equal(M.esc('<b x="1">&\''), '&lt;b x=&quot;1&quot;&gt;&amp;&#39;');
});

test('meldingen: de voet noemt de nachtrust en hoogstens 8 per dag', () => {
  assert.match(M.VOET, /22:00/);
  assert.match(M.VOET, /08:00/);
  assert.match(M.VOET, /[Hh]oogstens 8 .*per dag/);
});

// Een toestel dat niet antwoordt (gezien in de iOS-simulator na "Sta toe": getSubscription en subscribe bleven hangen)
// mag het scherm niet leeg laten en de knop niet voor altijd bezet houden.
test('meldingen: binnenTijd geeft de waarde als die op tijd komt', async () => {
  assert.equal(await M.binnenTijd(Promise.resolve('abonnement'), 50, null), 'abonnement');
});

test('meldingen: binnenTijd geeft de terugval als het toestel niet antwoordt', async () => {
  const nooit = new Promise(() => {});
  const t0 = Date.now();
  assert.equal(await M.binnenTijd(nooit, 30, null), null);
  assert.ok(Date.now() - t0 < 1000, 'wacht niet langer dan nodig');
});

test('meldingen: binnenTijd laat een weigering van het toestel door', async () => {
  await assert.rejects(M.binnenTijd(Promise.reject(new Error('geweigerd')), 50, null), /geweigerd/);
});

test('meldingen: elke vraag aan de pushManager heeft een tijdslimiet', () => {
  const bron = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app', 'meldingen.js'), 'utf8');
  const alle = (re) => (bron.match(re) || []).length;
  const vragen = alle(/pushManager\.(getSubscription|subscribe)\(/g);
  assert.ok(vragen >= 3, 'getSubscription en subscribe worden gebruikt');
  assert.equal(alle(/binnenTijd\(reg\.pushManager\.(getSubscription|subscribe)\(/g), vragen, 'geen enkele zonder binnenTijd');
});
