// De Tempel 2.0, Ik (app/ik-tab.js, spec §5): het portret met de roemring, drie tegels, de titels als raster, de rijen
// voor eigen acties, de rij Instellingen en de sectie Beheer (alleen voor de beheerder). Alleen de seedleden UA..UF.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ringBoog, ikHtml } = require('../app/ik-tab.js');

const stand = (over = {}) => ({
  ik: { id: 'UA', naam: 'Alfa', rang: 'Paneerknecht', emoji: '🥩', punten: 5, roem: 19, positie: 3, van: 6, volgende: { kort: 'Frituurridder', nog: 11 } },
  titels: [
    { naam: 'Frituurkoning', emoji: '👑', behaald: false },
    { naam: 'Duelleur', emoji: '⚔️', behaald: true },
    { naam: 'Gokker', emoji: '🎰', behaald: true },
  ],
  rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false },
  ...over,
});
const optie = (value, text) => ({ text: { type: 'plain_text', text, emoji: true }, value });
const home = [{ type: 'actions', block_id: 'home_menus', elements: [
  { type: 'static_select', action_id: 'home_menu_status', options: [optie('actief', '✨ Actief'), optie('relikwieen', '🏺 Relikwieën'), optie('titels', '🏅 Titels')] },
  { type: 'static_select', action_id: 'home_menu_commandos', options: [optie('commandos', '⌨️ Commando\'s')] },
] }];
const ACTIE = (over) => ({ id: 'x', titel: 'X', icoon: '🔧', sleutels: [], velden: [], naar: () => ({}), ...over });

test('ik: ring 19 van 30', () => {
  const b = ringBoog(19, { nog: 11 });
  assert.equal(b.totaal, 30);
  assert.ok(Math.abs(b.gevuld / b.totaal - 19 / 30) < 0.001);
  assert.ok(Math.abs(b.gevuld / b.totaal - 0.633) < 0.001);
  const h = ikHtml(stand(), home, { acties: [] });
  assert.match(h, /<svg[^>]*class="ik-ring"/);
  assert.match(h, /stroke-dasharray="[\d.]+ [\d.]+"/);
  assert.ok(!/style=/.test(h));
});

test('ik: geen volgende rang, volle ring', () => {
  const b = ringBoog(40, null);
  assert.equal(b.gevuld, b.totaal);
  assert.ok(b.totaal > 0);
  assert.deepEqual(ringBoog(0, { nog: 0 }), { gevuld: 1, totaal: 1 });
  assert.equal(ringBoog(-5, { nog: 10 }).gevuld, 0);
  const h = ikHtml(stand({ ik: { ...stand().ik, volgende: null } }), home, { acties: [] });
  assert.ok(h.includes('Hoogste rang'));
});

test('ik: beheer alleen voor de beheerder', () => {
  const beheer = ACTIE({ id: 'b1', titel: 'Scores', tab: 'ik', sectie: 'beheer' });
  const acties = [beheer];
  const rol = (r) => stand({ rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false, ...r } });
  assert.ok(!ikHtml(rol({}), home, { acties }).includes('data-ik-open="b1"'));
  assert.ok(!ikHtml(rol({ opperkroket: true, beheerder: false }), home, { acties }).includes('data-ik-open="b1"'));
  assert.ok(!ikHtml(rol({ opperkroket: true, beheerder: false }), home, { acties }).includes('Beheer'));
  const b = ikHtml(rol({ beheerder: true }), home, { acties });
  assert.ok(b.includes('Beheer') && b.includes('data-ik-open="b1"'));
  assert.ok(ikHtml(rol({ beheerder: true }), home, { acties: [] }).includes('Nog niets te beheren'));
});

test('ik: niet behaalde titels gedimd', () => {
  const h = ikHtml(stand(), home, { acties: [] });
  assert.equal((h.match(/ik-titel--dicht/g) || []).length, 1);
  assert.ok(h.indexOf('Duelleur') < h.indexOf('Frituurkoning') && h.indexOf('Gokker') < h.indexOf('Frituurkoning'));
  assert.ok(h.includes('2 van 3'));
});

test('ik: tegels, portret en escapen', () => {
  const s = stand({ ik: { ...stand().ik, naam: '<b>Al"fa</b>', rang: '<i>x</i>' }, titels: [{ naam: '<img src=x>', emoji: '👑', behaald: true }] });
  const h = ikHtml(s, home, { acties: [] });
  assert.ok(!h.includes('<b>Al') && !h.includes('<img') && !h.includes('<i>x'));
  assert.ok(h.includes('3e') && h.includes('van 6'));
  assert.ok(h.includes('>5<') && h.includes('>19<') && h.includes('Frituurridder'));
});

test('ik: rijen, Instellingen en home-opties', () => {
  const rij = ACTIE({ id: 'a1', titel: 'Wapenrusting', tab: 'ik', icoon: '🛡️' });
  const verborgen = ACTIE({ id: 'a2', titel: 'Geheim', tab: 'ik', zichtbaar: () => false });
  const gooit = ACTIE({ id: 'a3', titel: 'Gooit', tab: 'ik', zichtbaar: () => { throw new Error('x'); } });
  const h = ikHtml(stand(), home, { acties: [rij, verborgen, gooit] });
  assert.ok(h.includes('data-ik-open="a1"') && h.includes('Wapenrusting'));
  assert.ok(!h.includes('data-ik-open="a2"') && !h.includes('data-ik-open="a3"'));
  assert.ok(h.includes('data-doe="instellingen"') && h.includes('Instellingen'));
  assert.ok(h.includes('data-ik-menu="home_menu_status"') && h.includes('data-ik-keuze="relikwieen"') && h.includes('data-ik-keuze="commandos"'));
  const zonder = ikHtml(stand(), [], { acties: [] });
  assert.ok(!zonder.includes('data-ik-keuze') && zonder.includes('data-doe="instellingen"'));
  assert.equal(ikHtml(null, home), '');
});

// Taak 17 (uit Taak 11): bij 0 roem geen boog, want een boog van lengte 0 met ronde uiteinden is een stip.
test('ik: bij 0 roem alleen het spoor, geen stip', () => {
  const nul = ikHtml(stand({ ik: { ...stand().ik, roem: 0, volgende: { kort: 'Frituurridder', nog: 30 } } }), home, { acties: [] });
  assert.match(nul, /class="ik-ring-spoor"/);
  assert.doesNotMatch(nul, /ik-ring-boog/);
  assert.match(ikHtml(stand(), home, { acties: [] }), /class="ik-ring-boog"/);
});

test('ik: titels als raster van twee, zonder veeg-uitleg en zonder eigen tabstop', () => {
  const h = ikHtml(stand(), home, { acties: [] });
  assert.match(h, /<ul class="ik-titels tl-raster" aria-label="Titels">/);
  assert.doesNotMatch(h, /veeg/i);
  assert.doesNotMatch(h, /class="ik-titels[^"]*" tabindex/);
});

// ── Kroketpunt (KROK): de kaart met het eigen saldo, adres en de gegevens voor de wallet-app ──
const { muntHtml } = require('../app/ik-tab.js');
const ADRES = '0x52908400098527886E0F7030069857D2E4169EE7';
const MUNT = (over = {}) => ({
  status: 'actief', titel: 'Kroketpunt (KROK)', regels: ['Op de blockchain: 5 kroketpunten (stand van 16 dec, 05:10).'], adres: ADRES, eigen: false,
  verkennerUrl: `https://sepolia.basescan.org/token/0xC?a=${ADRES}`, gegevens: [], tip: null, ...over,
});

test('muntHtml: uit en geen contract', () => {
  for (const status of ['uit', 'geen-contract']) {
    const h = muntHtml(stand({ munt: MUNT({ status, regels: ['De munt is nog niet geslagen.'], adres: null, verkennerUrl: null }) }));
    assert.ok(h.includes('Kroketpunt (KROK)') && h.includes('De munt is nog niet geslagen.'), status);
    assert.ok(!h.includes('<button') && !h.includes('<a '), `${status}: geen knoppen of links`);
  }
  assert.equal(muntHtml(stand({ munt: null })), '');
  assert.equal(muntHtml(stand()), '');
});

test('muntHtml: actief met botwallet', () => {
  const h = muntHtml(stand({ munt: MUNT() }));
  assert.ok(h.includes('Kroketpunt (KROK)') && h.includes('5 kroketpunten'));
  assert.ok(h.includes(ADRES) && h.includes(`data-munt-kopieer="${ADRES}"`), 'volledig adres met kopieerknop');
  assert.ok(h.includes(`href="https://sepolia.basescan.org/token/0xC?a=${ADRES}"`) && h.includes('target="_blank" rel="noopener noreferrer"') && h.includes('Bekijk op de blockchain'));
  assert.ok(h.includes('data-munt-koppel') && h.includes('Koppel uw eigen wallet'));
  assert.ok(!h.includes('munt-gegevens'));
  assert.ok(!/style=/.test(h));
});

test('muntHtml: eigen wallet', () => {
  const gegevens = [['Netwerknaam', 'Base Sepolia'], ['RPC-URL', 'https://sepolia.base.org'], ['Netwerknummer (chain ID)', '84532'], ['Valuta', 'ETH'],
    ['Blokverkenner', 'https://sepolia.basescan.org'], ['Contractadres van de munt', '0xC'], ['Symbool', 'KROK'], ['Decimalen', '0']].map(([label, waarde]) => ({ label, waarde }));
  const h = muntHtml(stand({ munt: MUNT({ eigen: true, gegevens, tip: 'Tip: gebruik hiervoor een nieuwe, aparte wallet.' }) }));
  for (const g of gegevens) assert.ok(h.includes(`data-munt-kopieer="${g.waarde}"`) && h.includes(g.label), g.label);
  assert.ok(h.includes('nieuwe, aparte wallet'));
  assert.ok(h.includes('Uw eigen wallet') && h.includes('Andere wallet koppelen'));
  assert.ok(!/style=/.test(h));
});

test('muntHtml ontsnapt alles en kent alleen https-links', () => {
  const h = muntHtml(stand({ munt: MUNT({ adres: '<script>x</script>', regels: ['<img src=x onerror=y>'], verkennerUrl: 'javascript:alert(1)',
    eigen: true, gegevens: [{ label: '<b>l</b>', waarde: '"><svg>' }], tip: '<i>t</i>' }) }));
  assert.ok(!/<script|<img|<svg|<b>l|<i>t|javascript:/.test(h), h);
});

test('ikHtml: de muntkaart staat na de titels', () => {
  const h = ikHtml(stand({ munt: MUNT() }), home, { acties: [] });
  assert.ok(h.includes('Kroketpunt (KROK)') && h.indexOf('Kroketpunt (KROK)') > h.indexOf('Titels'));
});
