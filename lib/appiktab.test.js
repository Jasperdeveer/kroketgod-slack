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

// ── Kroketpunt 2: de kaarten Overboeken en Verbondskas onder de KROK-kaart (spec "Wat leden zien in De Tempel") ──
const { overboekenHtml, kasHtml } = require('../app/ik-tab.js');
const BRAVO = '0x1A2b000000000000000000000000000000009f3C';
const KAS = '0x7D8E0000000000000000000000000000000021aA';
const CONTRACT = '0xC0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0';
const OVERBOEKEN = (over = {}) => ({
  kan: true, melding: null, vandaagNog: 7, adressen: [{ naam: 'Bravo', adres: BRAVO }], kasAdres: KAS, contract: CONTRACT,
  contractTekst: 'Ziet u in uw wallet-app een tweede KROK? Die is nep en telt niet.', nieuweKrok: false, nieuweKrokTekst: null, ...over,
});
const BELONINGEN = [['verbondskanon', 'Verbondskanon', 24], ['verbondseer', 'Verbondseer', 25], ['verbondsschild', 'Verbondsschild', 30], ['gouden_verbond', 'Gouden Verbond', 60]];
const KASKAART = (over = {}) => {
  const doel = Object.hasOwn(over, 'doel') ? over.doel : 'verbondsschild';
  return {
    nummer: 0, saldo: 18, doel, prijs: doel ? BELONINGEN.find(([s]) => s === doel)[2] : null,
    beloningen: BELONINGEN.map(([sleutel, naam, prijs]) => ({ sleutel, naam, prijs, gekozen: sleutel === doel })),
    inleg: [{ naam: 'Alfa', bedrag: 10 }, { naam: 'Bravo', bedrag: 8 }], laatst: 'Bravo stortte 3 kroketpunten.', ...over,
  };
};
const kaart = (h, label) => (new RegExp(`<section[^>]*aria-label="${label}"[\\s\\S]*?</section>`).exec(h) || [''])[0];

test('overboekenHtml: geen verbond of geen kaart: niets', () => {
  assert.equal(overboekenHtml(stand({ munt: MUNT({ overboeken: null }) })), '');
  assert.equal(overboekenHtml(stand({ munt: null })), '');
  assert.equal(overboekenHtml(stand()), '');
});

test('overboekenHtml: de adressen van bondgenoot en kas met kopieerknop, en vandaag nog x van 10', () => {
  const h = overboekenHtml(stand({ munt: MUNT({ eigen: true, overboeken: OVERBOEKEN() }) }));
  assert.ok(h.includes('aria-label="Overboeken"') && h.includes('vandaag nog 7 van 10'), h);
  assert.ok(h.includes('Tik op Stuur: MetaMask opent en zet de overboeking klaar.'));
  assert.ok(h.includes(`data-munt-kopieer="${BRAVO}"`) && h.includes('Bravo') && h.includes('0x1A2b…9f3C'), 'Bravo kort in beeld, volledig in de knop');
  assert.ok(h.includes(`data-munt-kopieer="${KAS}"`) && h.includes('Verbondskas') && h.includes('0x7D8E…21aA'), 'de kas');
  assert.ok(h.includes('Alleen naar uw bondgenoten en uw kas, hoogstens 10 per dag.'));
  assert.ok(h.includes('Ziet u in uw wallet-app een tweede KROK? Die is nep en telt niet.'));
  assert.ok(!h.includes('data-munt-koppel'), 'met een eigen wallet geen koppelknop');
  assert.ok(!/style=/.test(h));
});

test('overboekenHtml: per adres een knop Stuur die in MetaMask de overboeking klaarzet, zonder naam in de link', () => {
  const EIGEN = '0x52908400098527886E0F7030069857D2E4169EE7';
  const m = (over) => stand({ munt: MUNT({ eigen: true, adres: EIGEN, contract: CONTRACT, overboeken: OVERBOEKEN(over) }) });
  const links = [...overboekenHtml(m()).matchAll(/href="(https:\/\/metamask[^"]*)"/g)].map((x) => x[1].replace(/&amp;/g, '&'));
  assert.deepEqual(links, [BRAVO, KAS].map((naar) => `https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html?c=${CONTRACT}&naar=${naar}&van=${EIGEN}&max=7`));
  assert.ok(overboekenHtml(m()).includes('aria-label="Stuur KROK naar Bravo in MetaMask"'));
  assert.ok(!links.some((l) => l.includes('Bravo')), 'geen naam naar buiten');
  assert.ok(!overboekenHtml(m({ kan: false, melding: 'nog niet' })).includes('metamask'), 'kan het niet, dan geen knop');
  const op = overboekenHtml(m({ vandaagNog: 0 }));
  assert.ok(!op.includes('metamask') && !op.includes('Tik op Stuur'), 'de daggrens is bereikt: geen knop');
  assert.ok(op.includes('U hebt vandaag al 10 kroketpunten overgeboekt. Morgen kunt u weer overboeken.') && op.includes('data-munt-kopieer'), op);
});

test('overboekenHtml: met een botwallet de koppelmelding en de koppelknop, de adressen blijven', () => {
  const melding = 'Koppel uw eigen wallet om over te boeken. Ontvangen kan altijd.';
  const h = overboekenHtml(stand({ munt: MUNT({ overboeken: OVERBOEKEN({ kan: false, melding, vandaagNog: 10 }) }) }));
  assert.ok(h.includes(melding) && h.includes('data-munt-koppel') && h.includes('Koppel uw eigen wallet</button>'), h);
  assert.ok(!h.includes('Tik op Stuur'), 'geen uitleg voor MetaMask als het (nog) niet kan');
  assert.ok(h.includes(`data-munt-kopieer="${BRAVO}"`) && h.includes('vandaag nog 10 van 10'));
});

test('overboekenHtml: zonder test-ETH de reden, zonder koppelknop; alleen de kas zonder bondgenoot-adres', () => {
  const melding = 'De Kroket God stuurt u test-ETH om over te boeken. Dat duurt een paar minuten.';
  const h = overboekenHtml(stand({ munt: MUNT({ eigen: true, overboeken: OVERBOEKEN({ kan: false, melding, adressen: [] }) }) }));
  assert.ok(h.includes(melding) && !h.includes('data-munt-koppel') && h.includes(`data-munt-kopieer="${KAS}"`) && !h.includes(BRAVO), h);
});

test('overboekenHtml: een nieuw contract: de zin en het contractadres met kopieerknop', () => {
  const tekst = 'KROK heeft een nieuw contract. Voeg KROK opnieuw toe in uw wallet-app met dit adres.';
  const h = overboekenHtml(stand({ munt: MUNT({ eigen: true, overboeken: OVERBOEKEN({ nieuweKrok: true, nieuweKrokTekst: tekst }) }) }));
  assert.ok(h.includes(tekst) && h.includes(`data-munt-kopieer="${CONTRACT}"`), h);
  assert.ok(!overboekenHtml(stand({ munt: MUNT({ eigen: true, overboeken: OVERBOEKEN() }) })).includes(`data-munt-kopieer="${CONTRACT}"`), 'anders niet');
});

test('overboekenHtml ontsnapt alles', () => {
  const h = overboekenHtml(stand({ munt: MUNT({ overboeken: OVERBOEKEN({ kan: false, melding: '<img src=x onerror=y>', adressen: [{ naam: '<b>n</b>', adres: '"><svg>' }],
    kasAdres: '<script>k</script>', contractTekst: '<i>t</i>', nieuweKrok: true, nieuweKrokTekst: '<u>n</u>', contract: '"><x>' }) }) }));
  assert.ok(!/<script|<img|<svg|<b>n|<i>t|<u>n|<x>/.test(h), h);
});

test('kasHtml: geen verbond: niets', () => {
  assert.equal(kasHtml(stand({ munt: MUNT({ kas: null }) })), '');
  assert.equal(kasHtml(stand({ munt: null })), '');
});

test('kasHtml: saldo, doel met voortgangsbalk, de vier beloningen met Kies als doel, inleg en laatst', () => {
  const h = kasHtml(stand({ munt: MUNT({ kas: KASKAART() }) }));
  assert.ok(h.includes('aria-label="Verbondskas"') && h.includes('18 kroketpunten'), h);
  assert.ok(h.includes('Doel: <b>Verbondsschild</b> (30)'));
  assert.ok(/<progress class="kg-balk" value="18" max="30"[^>]*>18\/30<\/progress>/.test(h) && h.includes('<b>18/30</b>') && h.includes('nog 12 te gaan'));
  for (const [sleutel, naam, prijs] of BELONINGEN) assert.ok(h.includes(`>${naam}<`) && h.includes(`>${prijs} kroketpunten<`), naam);
  for (const s of ['verbondskanon', 'verbondseer', 'gouden_verbond']) assert.ok(h.includes(`data-kas-doel="${s}"`), s);
  assert.ok(!h.includes('data-kas-doel="verbondsschild"') && h.includes('Uw doel'), 'het gekozen doel heeft geen knop');
  assert.equal((h.match(/>Kies als doel</g) || []).length, 3);
  assert.ok(h.includes('Inleg: u 10 · Bravo 8'), 'het eigen deel als "u"');
  assert.ok(h.includes('Laatst: Bravo stortte 3 kroketpunten.'));
  assert.ok(!/style=/.test(h));
});

test('kasHtml: zonder doel geen balk; genoeg gespaard; 1 kroketpunt', () => {
  let h = kasHtml(stand({ munt: MUNT({ kas: KASKAART({ doel: null, saldo: 1, inleg: [], laatst: null }) }) }));
  assert.ok(h.includes('1 kroketpunt<') && h.includes('U hebt nog geen doel gekozen.') && !h.includes('<progress') && !h.includes('Inleg') && !h.includes('Laatst'), h);
  assert.equal((h.match(/>Kies als doel</g) || []).length, 4);
  h = kasHtml(stand({ munt: MUNT({ kas: KASKAART({ doel: 'verbondskanon', saldo: 30 }) }) }));
  assert.ok(/<progress class="kg-balk" value="24" max="24"/.test(h) && h.includes('<b>30/24</b>') && h.includes('het saldo is genoeg'), h);
  h = kasHtml(stand({ munt: MUNT({ kas: KASKAART({ saldo: 0 }) }) }));
  assert.ok(h.includes('0 kroketpunten<') && /value="0" max="30"/.test(h));
});

test('kasHtml ontsnapt alles', () => {
  const h = kasHtml(stand({ munt: MUNT({ kas: KASKAART({ beloningen: [{ sleutel: '"><svg>', naam: '<b>n</b>', prijs: 3, gekozen: false }],
    inleg: [{ naam: '<i>i</i>', bedrag: 2 }], laatst: '<img src=x>' }) }) }));
  assert.ok(!/<svg|<b>n|<i>i|<img/.test(h), h);
});

test('ikHtml: Overboeken en Verbondskas onder de KROK-kaart, vóór Van u', () => {
  const h = ikHtml(stand({ munt: MUNT({ overboeken: OVERBOEKEN(), kas: KASKAART() }) }), home, { acties: [] });
  const krok = h.indexOf('Kroketpunt (KROK)');
  const ob = h.indexOf('aria-label="Overboeken"');
  const kas = h.indexOf('aria-label="Verbondskas"');
  assert.ok(krok > 0 && ob > krok && kas > ob && h.indexOf('aria-label="Van u"') > kas, h);
  assert.ok(kaart(h, 'Overboeken') && kaart(h, 'Verbondskas'));
});

// De knop "Zet KROK in MetaMask": opent app/krok.html in de browser van de MetaMask-app (deeplink metamask.app.link/dapp).
test('muntHtml: de knop "Zet KROK in MetaMask" met de deeplink naar app/krok.html, alleen met een geldig contract', () => {
  const C = '0x5954b4D813Cc427F6D18e44c80AFCd5d61a76910';
  const link = `https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html?c=${C}`;
  for (const eigen of [false, true]) {
    const h = muntHtml(stand({ munt: MUNT({ eigen, contract: C }) }));
    assert.ok(h.includes(`href="${link}"`) && h.includes('Zet KROK in MetaMask'), `eigen=${eigen}`);
  }
  assert.ok(!muntHtml(stand({ munt: MUNT() })).includes('Zet KROK in MetaMask'), 'zonder contract geen knop');
  assert.ok(!muntHtml(stand({ munt: MUNT({ contract: '0x1" onclick="x' }) })).includes('Zet KROK in MetaMask'), 'ongeldig contract: geen knop');
  const uit = muntHtml(stand({ munt: MUNT({ status: 'uit', adres: null, contract: C }) }));
  assert.ok(!uit.includes('Zet KROK in MetaMask'), 'uit: geen knop');
});

test('muntHtml: "Zet KROK in Phantom" staat boven de knop voor MetaMask en draagt dezelfde code', () => {
  const C = '0x5954b4D813Cc427F6D18e44c80AFCd5d61a76910';
  const code = '3.mjy8q2ts.' + 'aB3_-'.repeat(6) + 'xy';
  const h = muntHtml(stand({ munt: MUNT({ contract: C, koppelcode: code }) }));
  assert.ok(h.includes(`href="${require('../app/krok.js').phantomLink('tempel.jspr.media', C, code)}"`), h);
  assert.ok(h.indexOf('Zet KROK in Phantom') > 0 && h.indexOf('Zet KROK in Phantom') < h.indexOf('Zet KROK in MetaMask'));
  const zonder = muntHtml(stand({ munt: MUNT({ contract: '0x1" onclick="x' }) }));
  assert.ok(!zonder.includes('Zet KROK in Phantom'), 'ongeldig contract: geen knop');
});

test('muntHtml: met een koppelcode gaat die als &k= mee in de deeplink, zodat de pagina in MetaMask zelf koppelt', () => {
  const C = '0x5954b4D813Cc427F6D18e44c80AFCd5d61a76910';
  const code = '3.mjy8q2ts.' + 'aB3_-'.repeat(6) + 'xy';
  const h = muntHtml(stand({ munt: MUNT({ contract: C, koppelcode: code }) }));
  assert.ok(h.includes(`href="https://metamask.app.link/dapp/tempel.jspr.media/app/krok.html?c=${C}&amp;k=${code}"`), h);
  const raar = muntHtml(stand({ munt: MUNT({ contract: C, koppelcode: '"><b>' }) }));
  assert.ok(raar.includes(`krok.html?c=${C}"`) && !raar.includes('&amp;k='), 'een vreemde code gaat niet mee');
});
