// De commandoregels voor De Tempel (lib/commandoregels.js): alle sjablonen uit het register en de help, één taal.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normaliseerGebruik, bouwCommandoRegels } = require('./commandoregels.js');

test('normaliseerGebruik: zonder /kroketgod, @lid en <tekst> worden velden, spaties worden enkel', () => {
  assert.equal(normaliseerGebruik('/kroketgod duel @lid'), 'duel [naam]');
  assert.equal(normaliseerGebruik('/kroketgod klacht <tekst>'), 'klacht [tekst]');
  assert.equal(normaliseerGebruik('  eer  [namen] voor [reden] '), 'eer [namen] voor [reden]');
  assert.equal(normaliseerGebruik('/kroketgod   ranglijst'), 'ranglijst');
  assert.equal(normaliseerGebruik(undefined), '');
});

const register = [
  { categorie: '📜 Kennis' },
  { cmd: 'ranglijst', uitleg: 'wie staat waar' },
  { cmd: 'troon', uitleg: 'aanschouw de koning' },
  { cmd: 'troon uitdagen', uitleg: 'bestrijd de koning' },
  { categorie: '⚔️ Strijd' },
  { cmd: 'klacht [naam] [beschrijving]', uitleg: 'dien anoniem een aanklacht in' },
  { cmd: 'quiz starten', uitleg: 'post een triviavraag', admin: true },
  { cmd: 'kennisbank', uitleg: '(admin) raadpleeg de rijksarchieven' },
  { cmd: 'geheimpje', uitleg: 'het Gefluisterde Voorrecht: zeg Zwoerdzegel' },
];
const help = [
  { cmd: '/kroketgod [tekst]', uitleg: 'vrije vraag' },
  { cmd: '/kroketgod klacht <tekst>', uitleg: 'oude vorm' },
  { cmd: '/kroketgod duel @lid', uitleg: 'heilig frituurduel' },
  { cmd: '/kroketgod duel [naam]', uitleg: 'heilig frituurduel, nog eens' },
  { cmd: '/kroketgod zwoerdzegel', uitleg: 'iets' },
  { cmd: '/kroketgod winkel', uitleg: 'de Heilige Aflatenhandel' },
];

test('bouwCommandoRegels: registervolgorde, dan de help zonder dubbelen, zonder categorieën en zonder [tekst] vooraan', () => {
  const regels = bouwCommandoRegels({ register, help, fortuinCode: 'zwoerdzegel' });
  assert.deepEqual(regels.map((r) => r.gebruik), [
    'ranglijst', 'troon', 'troon uitdagen', 'klacht [naam] [beschrijving]', 'quiz starten', 'kennisbank',
    'duel [naam]', 'winkel',
  ]);
  assert.equal(regels.find((r) => r.gebruik === 'duel [naam]').uitleg, 'heilig frituurduel', 'de eerste regel wint');
});

test('bouwCommandoRegels: een regel met de fortuincode valt weg, in het sjabloon of de uitleg, hoofdletters maken niet uit', () => {
  const regels = bouwCommandoRegels({ register, help, fortuinCode: 'ZWOERDZEGEL' });
  assert.ok(!regels.some((r) => /zwoerdzegel/i.test(`${r.gebruik} ${r.uitleg}`)));
});

test('bouwCommandoRegels: admin volgens isAdminCommando (vlag of "(admin)" in de uitleg)', () => {
  const regels = bouwCommandoRegels({ register, help, fortuinCode: 'zwoerdzegel' });
  const admin = Object.fromEntries(regels.map((r) => [r.gebruik, r.admin]));
  assert.equal(admin['quiz starten'], true);
  assert.equal(admin.kennisbank, true);
  assert.equal(admin.ranglijst, false);
  assert.equal(admin['duel [naam]'], false);
});

test('bouwCommandoRegels: een lege fortuincode filtert niets weg', () => {
  const regels = bouwCommandoRegels({ register, help, fortuinCode: '' });
  assert.ok(regels.some((r) => r.gebruik === 'geheimpje'));
  assert.ok(regels.some((r) => r.gebruik === 'zwoerdzegel'));
});

test('bouwCommandoRegels: onzin in de invoer breekt niets', () => {
  assert.deepEqual(bouwCommandoRegels({ register: null, help: undefined, fortuinCode: null }), []);
  assert.deepEqual(bouwCommandoRegels({ register: [null, { cmd: '' }, { cmd: 42 }], help: [{}] }), []);
});
