'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIES, plekVan, sleutelsVan, overig } = require('../app/acties.js');

const stand = { commandos: [{ woord: 'duel' }] };
const blokken = [
  { type: 'actions', elements: [{ type: 'button', action_id: 'open_duel', text: { type: 'plain_text', text: 'Duel' } },
    { type: 'button', action_id: 'home_verversen', text: { type: 'plain_text', text: 'Ververs' } }] },
  { type: 'container', child_blocks: [{ type: 'actions', block_id: 'home_menus', elements: [
    { type: 'static_select', action_id: 'home_menu_spel', options: [{ value: 'casino' }] }] }] },
];

test('vangnet: sleutelsVan haalt commando\'s, knoppen en menu-opties', () => {
  assert.deepEqual(sleutelsVan(stand, blokken), ['cmd:duel', 'knop:open_duel', 'menu:casino']);
});

test('vangnet: overig is wat geen definitie heeft', () => {
  const acties = [{ id: 'duel', sleutels: ['cmd:duel'] }];
  assert.deepEqual(overig(stand, blokken, { acties }), ['knop:open_duel', 'menu:casino']);
});

test('vangnet: home_verversen en Home-navigatie tellen niet', () => {
  assert.ok(!sleutelsVan(stand, blokken).includes('knop:home_verversen'));
});

test('vangnet: sleutel met * is een voorvoegsel', () => {
  const acties = [{ id: 'a', sleutels: ['knop:claim_*'] }, { id: 'b', sleutels: ['knop:claim_vergeven_UB'] }];
  assert.equal(plekVan('knop:claim_wraak_UB', acties).id, 'a');
  assert.equal(plekVan('knop:claim_vergeven_UB', acties).id, 'b'); // exact wint
  assert.equal(plekVan('knop:andere', acties), null);
});

test('vangnet: getoond telt niet als overig', () => {
  assert.deepEqual(overig(stand, blokken, { getoond: ['knop:open_duel'], acties: [] }), ['cmd:duel', 'menu:casino']);
});

// ── De vertaallaag: van uitkomst naar verzoek (Taak 6) ──
const { verzendVorm } = require('../app/acties.js');

test('verzend: commando wordt /kroketgod plus tekst', () => {
  assert.deepEqual(verzendVorm({ commando: 'duel Bravo' }, null),
    { pad: 'api/kanaal/commando', body: { tekst: '/kroketgod duel Bravo' } });
});

test('verzend: actie krijgt block_id uit de Home', () => {
  const home = [{ type: 'actions', block_id: 'top_weekvijand_11', elements: [{ type: 'button', action_id: 'bamischijf_aanval' }] }];
  const v = verzendVorm({ actie: { action_id: 'bamischijf_aanval' } }, home);
  assert.equal(v.pad, 'api/actie');
  assert.equal(v.body.schermId, 'home');
  assert.equal(v.body.action.block_id, 'top_weekvijand_11');
  assert.deepEqual(v.body, { schermId: 'home', action: { action_id: 'bamischijf_aanval', block_id: 'top_weekvijand_11' } });
});

test('verzend: actie die niet in de Home staat geeft niet_in_home', () => {
  const home = [{ type: 'actions', block_id: 'top_beurt_6', elements: [{ type: 'button', action_id: 'open_duel' }] }];
  assert.deepEqual(verzendVorm({ actie: { action_id: 'bamischijf_aanval' } }, home), { fout: 'niet_in_home' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'bamischijf_aanval' } }, null), { fout: 'niet_in_home' });
});

test('verzend: toon wordt een commando met toon: true', () => {
  assert.deepEqual(verzendVorm({ toon: 'ranglijst' }, null),
    { pad: 'api/kanaal/commando', body: { tekst: '/kroketgod ranglijst' }, toon: true });
});

test('verzend: value komt uit de Home, een eigen value blijft en kiest de knop', () => {
  const home = [
    { type: 'section', block_id: 'top_claim_1', accessory: { type: 'button', action_id: 'claim_wraak', value: 'UB' } },
    { type: 'section', block_id: 'top_claim_2', accessory: { type: 'button', action_id: 'claim_wraak', value: 'UC' } },
  ];
  assert.deepEqual(verzendVorm({ actie: { action_id: 'claim_wraak' } }, home).body.action,
    { action_id: 'claim_wraak', value: 'UB', block_id: 'top_claim_1' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'claim_wraak', value: 'UC' } }, home).body.action,
    { action_id: 'claim_wraak', value: 'UC', block_id: 'top_claim_2' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'claim_wraak', value: 'UD' } }, home), { fout: 'niet_in_home' });
});

test('verzend: knoppen in een container en in de kaarten van een carousel tellen, zoals op de server', () => {
  const home = [
    { type: 'container', child_blocks: [{ type: 'actions', block_id: 'top_beurt_6', elements: [{ type: 'button', action_id: 'open_offer' }] }] },
    { type: 'carousel', elements: [{ type: 'card', block_id: 'kaart_duel', actions: [{ type: 'button', action_id: 'open_duel', value: 'x' }] }] },
  ];
  assert.equal(verzendVorm({ actie: { action_id: 'open_offer' } }, home).body.action.block_id, 'top_beurt_6');
  assert.deepEqual(verzendVorm({ actie: { action_id: 'open_duel' } }, home).body.action,
    { action_id: 'open_duel', value: 'x', block_id: 'kaart_duel' });
});

test('verzend: een uitkomst zonder commando, toon of actie is onbekend', () => {
  for (const u of [null, {}, { actie: {} }, { commando: 3 }]) assert.deepEqual(verzendVorm(u, []), { fout: 'onbekend' });
});

// ── Het actiescherm: het pure deel (app/actiescherm.js) ──
const Actiescherm = require('../app/actiescherm.js');

const STAND = {
  ik: { id: 'UA', naam: 'Alfa', punten: 16 },
  leden: [{ id: 'UA', naam: 'Alfa', punten: 16 }, { id: 'UB', naam: 'Bravo', punten: 14 }, { id: 'UC', naam: 'Charlie', punten: 9 }],
};

test('scherm: leden zonder het lid zelf, tenzij metZelf', () => {
  assert.deepEqual(Actiescherm.ledenVoor({ naam: 'wie', soort: 'lid' }, STAND).map((l) => l.id), ['UB', 'UC']);
  assert.deepEqual(Actiescherm.ledenVoor({ naam: 'wie', soort: 'leden', metZelf: true }, STAND).map((l) => l.id), ['UA', 'UB', 'UC']);
  assert.deepEqual(Actiescherm.ledenVoor({ naam: 'wie', soort: 'lid' }, null), []);
});

test('scherm: lid met weergave kaarten wordt ledenkaarten, anders een ledenraster; leden kiest er meer', () => {
  const h = (veld) => Actiescherm.veldHtml(veld, { stand: STAND, titel: 'Duel' });
  assert.ok(h({ naam: 'tegen', soort: 'lid', weergave: 'kaarten' }).includes('inv-kaarten'));
  assert.ok(h({ naam: 'tegen', soort: 'lid' }).includes('inv-raster'));
  assert.ok(!h({ naam: 'tegen', soort: 'lid' }).includes('inv-meer'));
  assert.ok(h({ naam: 'wie', soort: 'leden' }).includes('inv-meer'));
  assert.ok(!h({ naam: 'tegen', soort: 'lid' }).includes('data-lid="UA"'), 'het lid zelf staat er niet in');
  assert.ok(h({ naam: 'n', soort: 'getal', min: 1, max: 5 }).includes('data-max="5"'));
  assert.ok(h({ naam: 'k', soort: 'keuze', opties: [{ waarde: 'krokant', tekst: 'Krokant' }, { waarde: 'slap', tekst: 'Slap' }] }).includes('data-waarde="slap"'));
  assert.ok(h({ naam: 'reden', soort: 'tekst', hint: 'Waarom?' }).includes('<textarea'));
});

test('scherm: label is de kop en de toegankelijke naam, anders de titel; alles ontsnapt', () => {
  const met = Actiescherm.veldHtml({ naam: 'wie', soort: 'leden', label: 'Wie eert u?' }, { stand: STAND, titel: 'Eer' });
  assert.ok(met.includes('aria-label="Wie eert u?"'));
  assert.match(met, /<h3 class="as-label">Wie eert u\?<\/h3>/);
  assert.ok(met.includes('data-naam="wie"'), 'naam blijft de sleutel');
  const zonder = Actiescherm.veldHtml({ naam: 'tegen', soort: 'lid' }, { stand: STAND, titel: 'Duel <b>' });
  assert.ok(zonder.includes('aria-label="Duel &lt;b&gt;"'));
  assert.ok(!zonder.includes('aria-label="tegen"'));
  assert.ok(!zonder.includes('<b>'));
  const tekst = Actiescherm.veldHtml({ naam: 'reden', soort: 'tekst', hint: 'Vertel', label: 'Waarom?' }, { stand: STAND, titel: 'Eer' });
  assert.ok(tekst.includes('aria-label="Waarom?"'));
  for (const v of [met, zonder, tekst]) assert.ok(!v.includes('style='));
});

test('scherm: vooraf zet de keuze', () => {
  const h = Actiescherm.veldHtml({ naam: 'tegen', soort: 'lid' }, { stand: STAND, titel: 'Duel', vooraf: { tegen: 'UB' } });
  assert.match(h, /data-lid="UB" aria-pressed="true"/);
  assert.match(h, /data-lid="UC" aria-pressed="false"/);
  const g = Actiescherm.veldHtml({ naam: 'n', soort: 'getal', min: 1 }, { stand: STAND, titel: 'Offer', vooraf: { n: 4 } });
  assert.match(g, /<output[^>]*>4<\/output>/);
});

test('scherm: een leeg verplicht veld geeft geen uitkomst', () => {
  const def = {
    titel: 'Eer',
    velden: [{ naam: 'wie', soort: 'leden' }, { naam: 'reden', soort: 'tekst' }, { naam: 'noot', soort: 'tekst', optioneel: true }],
    naar: (w) => ({ commando: `eer ${w.wie.join(' en ')} voor ${w.reden}` }),
  };
  assert.deepEqual(Actiescherm.uitkomstVan(def, { wie: [], reden: 'x' }, {}), { leeg: ['wie'] });
  assert.deepEqual(Actiescherm.uitkomstVan(def, { wie: ['UB'], reden: '   ' }, {}), { leeg: ['reden'] });
  assert.deepEqual(Actiescherm.uitkomstVan(def, { wie: ['UB'], reden: 'frikandellen' }, {}), { uit: { commando: 'eer UB voor frikandellen' } });
  const een = { titel: 'Duel', velden: [{ naam: 'tegen', soort: 'lid' }, { naam: 'k', soort: 'keuze' }, { naam: 'n', soort: 'getal' }], naar: () => ({ commando: 'duel' }) };
  assert.deepEqual(Actiescherm.uitkomstVan(een, { tegen: '', k: 'a', n: 2 }, {}), { leeg: ['tegen'] });
  assert.deepEqual(Actiescherm.uitkomstVan(een, { tegen: 'UB', n: 2 }, {}), { leeg: ['k'] });
  assert.deepEqual(Actiescherm.uitkomstVan(een, { tegen: 'UB', k: 'a', n: NaN }, {}), { leeg: ['n'] });
});

test('scherm: naar die gooit, of niets geldigs geeft, houdt de knop uit', () => {
  const gooit = { titel: 'Eer', velden: [], naar: () => { throw new Error('reden'); } };
  const u = Actiescherm.uitkomstVan(gooit, {}, {});
  assert.ok(!u.uit);
  assert.equal(u.fout.message, 'reden');
  assert.ok(!Actiescherm.uitkomstVan({ titel: 'x', velden: [], naar: () => ({ iets: 1 }) }, {}, {}).uit);
  assert.ok(!Actiescherm.uitkomstVan({ titel: 'x', velden: [], naar: () => null }, {}, {}).uit);
});

test('scherm: ctx.naam geeft de bijnaam uit Tempel.ctx.namen, anders uit de stand, anders de id', () => {
  const ctx = Actiescherm.maakCtx({ namen: { UB: 'Mr. Kroketinho' }, stand: STAND });
  assert.equal(ctx.naam('UB'), 'Mr. Kroketinho');
  assert.equal(ctx.naam('UC'), 'Charlie');
  assert.equal(ctx.naam('UF'), 'UF');
  assert.equal(ctx.stand, STAND);
  assert.equal(Actiescherm.maakCtx({}).naam('UB'), 'UB');
});

// Taak 8, R17: Vandaag opent een eigen scherm met de Home-knop erbij (Actiescherm.open(id, { knop })); naar leest hem.
test('scherm: naar krijgt de Home-knop waarmee het scherm openging als ctx.knop', () => {
  const def = { id: 'claim', titel: 'Claim', velden: [], sleutels: ['knop:claim_*'],
    naar: (w, ctx) => ({ actie: { action_id: ctx.knop.action_id, value: ctx.knop.value } }) };
  const ctx = Actiescherm.maakCtx({ stand: STAND, knop: { action_id: 'claim_vergeven_UB', value: 'v1' } });
  assert.deepEqual(Actiescherm.uitkomstVan(def, {}, ctx).uit, { actie: { action_id: 'claim_vergeven_UB', value: 'v1' } });
  assert.deepEqual(Actiescherm.maakCtx({ knop: { action_id: 'claim_laten_UC' } }).knop, { action_id: 'claim_laten_UC' });
  // zonder knop (vanuit Spelen of Rijk) null, zodat naar het kan zien
  assert.equal(Actiescherm.maakCtx({ stand: STAND }).knop, null);
  assert.equal(Actiescherm.maakCtx({ knop: { value: 'zonder id' } }).knop, null);
  // naar kan de knop niet veranderen voor een volgende tik
  assert.throws(() => { 'use strict'; ctx.knop.action_id = 'iets_anders'; });
});

// Review Focus 2: een verlopen of andere Home. Eén keer een verse Home en één keer opnieuw; daarna opgeven, nooit een lus.
function nepWeg({ vers = [true, true], blokken = [[], []], antwoorden = [{ ok: true, status: 200, data: { effecten: [] } }] } = {}) {
  const n = { zorg: 0, herlaad: 0, tikken: [] };
  let home = blokken[0];
  n.deps = {
    zorgVoorHome: async () => { n.zorg += 1; return vers[0]; },
    herlaadHome: async () => { n.herlaad += 1; home = blokken[1]; return vers[1]; },
    homeBlokken: () => home,
    tik: async (pad, body) => { n.tikken.push({ pad, body }); return antwoorden[Math.min(n.tikken.length, antwoorden.length) - 1]; },
  };
  return n;
}
const AANVAL = [{ type: 'actions', block_id: 'top_weekvijand_12', elements: [{ type: 'button', action_id: 'bamischijf_aanval' }] }];
const OUD = [{ type: 'actions', block_id: 'top_beurt_6', elements: [{ type: 'button', action_id: 'open_duel' }] }];

test('verstuur: een commando gaat meteen, zonder Home', async () => {
  const n = nepWeg();
  const u = await Actiescherm.verstuur({ commando: 'duel Bravo' }, n.deps);
  assert.equal(u.r.status, 200);
  assert.equal(n.zorg + n.herlaad, 0);
  assert.deepEqual(n.tikken, [{ pad: 'api/kanaal/commando', body: { tekst: '/kroketgod duel Bravo' } }]);
});

test('verstuur: een actie wacht eerst op een verse Home', async () => {
  const n = nepWeg({ blokken: [AANVAL, AANVAL] });
  const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
  assert.equal(u.r.ok, true);
  assert.equal(n.zorg, 1);
  assert.equal(n.herlaad, 0);
  assert.equal(n.tikken.length, 1);
  assert.equal(n.tikken[0].body.action.block_id, 'top_weekvijand_12');
});

test('verstuur: staat de actie niet in de Home, dan één keer een nieuwe Home en dan pas versturen', async () => {
  const n = nepWeg({ blokken: [OUD, AANVAL] });
  const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
  assert.equal(u.r.ok, true);
  assert.equal(n.herlaad, 1);
  assert.equal(n.tikken.length, 1);
  assert.equal(n.tikken[0].body.action.block_id, 'top_weekvijand_12');
});

test('verstuur: lukte zorgVoorHome niet, dan één keer herladen en opnieuw', async () => {
  const n = nepWeg({ vers: [false, true], blokken: [AANVAL, AANVAL] });
  const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
  assert.equal(u.r.ok, true);
  assert.equal(n.herlaad, 1);
  assert.equal(n.tikken.length, 1);
});

test('verstuur: een 403 niet getoond of een 410 van de server: één keer een verse Home en opnieuw', async () => {
  for (const [status, fout] of [[403, 'niet getoond'], [410, 'verlopen']]) {
    const n = nepWeg({ blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status, data: { fout } }, { ok: true, status: 200, data: { effecten: [] } }] });
    const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
    assert.equal(u.r.ok, true, String(status));
    assert.equal(n.herlaad, 1);
    assert.equal(n.tikken.length, 2);
  }
});

test('verstuur: lukt het na één nieuwe Home nog niet, dan opgeven, nooit een lus', async () => {
  const altijd403 = nepWeg({ blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status: 403, data: { fout: 'niet getoond' } }] });
  assert.deepEqual(await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, altijd403.deps), { fout: 'niet_in_home' });
  assert.equal(altijd403.herlaad, 1);
  assert.equal(altijd403.tikken.length, 2);
  const nergens = nepWeg({ blokken: [OUD, OUD] });
  assert.deepEqual(await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, nergens.deps), { fout: 'niet_in_home' });
  assert.equal(nergens.herlaad, 1);
  assert.equal(nergens.tikken.length, 0);
  const geenHome = nepWeg({ vers: [false, false], blokken: [AANVAL, AANVAL] });
  assert.deepEqual(await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, geenHome.deps), { fout: 'niet_in_home' });
  assert.equal(geenHome.tikken.length, 0, 'zonder verse Home niet versturen');
});

test('verstuur: andere fouten (geen netwerk, te snel, serverfout) gaan niet opnieuw', async () => {
  for (const status of [0, 409, 429, 500]) {
    const n = nepWeg({ blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status, data: {} }] });
    const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
    assert.equal(u.r.status, status);
    assert.equal(n.herlaad, 0);
    assert.equal(n.tikken.length, 1);
  }
  const cmd = nepWeg({ antwoorden: [{ ok: false, status: 403, data: {} }] });
  assert.equal((await Actiescherm.verstuur({ toon: 'ranglijst' }, cmd.deps)).r.status, 403);
  assert.equal(cmd.herlaad, 0, 'een commando kent geen Home');
});

test('verstuur: de toast als het niet lukt', () => {
  assert.equal(Actiescherm.NIET_NU, 'Deze actie kan nu niet. Trek de Tempel omlaag om te verversen.');
});

// ── Fix-ronde 1 (R14, R15) ──
test('verzend: een keuzelijst in de Home is (nog) onbekend, ook met een value; de knop blijft gewoon', () => {
  const home = [
    { type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_spel', options: [{ text: { type: 'plain_text', text: 'Casino' }, value: 'casino' }] }] },
    { type: 'actions', block_id: 'top_weekvijand_11', elements: [{ type: 'button', action_id: 'bamischijf_aanval' }] },
  ];
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', value: 'casino' } }, home), { fout: 'onbekend' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel' } }, home), { fout: 'onbekend' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'bamischijf_aanval' } }, home).body,
    { schermId: 'home', action: { action_id: 'bamischijf_aanval', block_id: 'top_weekvijand_11' } });
});

test('verstuur: een 403 niet getoond: één keer een verse Home en opnieuw', async () => {
  const n = nepWeg({ blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status: 403, data: { fout: 'niet getoond' } }, { ok: true, status: 200, data: { effecten: [] } }] });
  const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
  assert.equal(u.r.ok, true);
  assert.equal(n.herlaad, 1);
  assert.equal(n.tikken.length, 2);
});

test('verstuur: een andere 403 (poort dicht, herkomst, buitenstaander) is een echte weigering: geen nieuwe Home, de fout van de server', async () => {
  for (const fout of ['De Tempel is gesloten.', 'herkomst', 'verboden', undefined]) {
    const n = nepWeg({ blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status: 403, data: fout === undefined ? {} : { fout }, fout: `zin: ${fout}` }] });
    const u = await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps);
    assert.equal(u.r.status, 403, String(fout));
    assert.equal(u.r.fout, `zin: ${fout}`, 'de fout van de server komt terug, niet NIET_NU');
    assert.equal(n.tikken.length, 1);
    assert.equal(n.herlaad, 0);
    assert.equal(n.zorg, 1, 'alleen de gewone zorgVoorHome vooraf');
  }
});

test('verstuur: eerst 403 niet getoond of 410, dan lukt de nieuwe Home niet: opgeven na precies één tik', async () => {
  for (const [status, fout] of [[403, 'niet getoond'], [410, 'verlopen']]) {
    const n = nepWeg({ vers: [true, false], blokken: [AANVAL, AANVAL], antwoorden: [{ ok: false, status, data: { fout } }] });
    assert.deepEqual(await Actiescherm.verstuur({ actie: { action_id: 'bamischijf_aanval' } }, n.deps), { fout: 'niet_in_home' });
    assert.equal(n.tikken.length, 1, String(status));
    assert.equal(n.herlaad, 1);
  }
});

// ── Taak 10: keuzelijsten van de Home (R21) ──
test('verzend: een keuzelijst met een geldige keuze geeft selected_option met het block_id', () => {
  const home = [
    { type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_rijk',
      options: [{ text: { type: 'plain_text', text: 'Zegezaal' }, value: 'zegezaal' }, { text: { type: 'plain_text', text: 'Galerij' }, value: 'galerij' }] }] },
    { type: 'actions', block_id: 'kaart_duel', elements: [{ type: 'button', action_id: 'open_duel', value: 'x' }] },
  ];
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_rijk', keuze: 'galerij' } }, home),
    { pad: 'api/actie', body: { schermId: 'home', action: { action_id: 'home_menu_rijk', block_id: 'home_menus', selected_option: { value: 'galerij' } } } });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_rijk', keuze: 'weefsel' } }, home), { fout: 'onbekend' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_rijk' } }, home), { fout: 'onbekend' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'open_duel', keuze: 'galerij' } }, home), { fout: 'onbekend' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_rijk', keuze: 'galerij' } }, null), { fout: 'niet_in_home' });
});

test('menuOpties: de opties van een keuzelijst als { value, tekst }', () => {
  const { menuOpties } = require('../app/acties.js');
  const home = [{ type: 'actions', block_id: 'home_menus', elements: [
    { type: 'static_select', action_id: 'home_menu_rijk', options: [{ text: { type: 'plain_text', text: '🏆 Zegezaal' }, value: 'zegezaal' }, { value: 'seizoen' }] },
    { type: 'static_select', action_id: 'home_menu_recht', option_groups: [{ options: [{ text: { type: 'plain_text', text: 'Wrok' }, value: 'wrok' }] }] },
  ] }];
  assert.deepEqual(menuOpties(home, 'home_menu_rijk'), [{ value: 'zegezaal', tekst: '🏆 Zegezaal' }, { value: 'seizoen', tekst: 'seizoen' }]);
  assert.deepEqual(menuOpties(home, 'home_menu_recht'), [{ value: 'wrok', tekst: 'Wrok' }]);
  assert.deepEqual(menuOpties(home, 'bestaat_niet'), []);
  assert.deepEqual(menuOpties(null, 'home_menu_rijk'), []);
});

// ── De definities voor Vandaag (Taak 12) ──
const { uitkomstVan, maakCtx } = require('../app/actiescherm.js');
const NAMEN = { UA: 'Alfa', UB: 'Bravo', UC: 'Mr. Kroketinho', UD: 'Delta', UE: 'Te Lang Gefrituurde Kroket' };
const ctxV = (knop = null) => ({ naam: (id) => NAMEN[id] || id, stand: null, knop });
const def = (id) => ACTIES.find((d) => d.id === id);
const sleutelsMet = (id, ...verwacht) => { for (const s of verwacht) assert.ok(def(id).sleutels.includes(s), `${id} mist ${s}`); };

test('guard: elke definitie heeft id, titel, tab, sleutels en naar', () => {
  for (const d of ACTIES) {
    assert.ok(d.id && d.titel && d.tab, `${d.id}: id, titel en tab`);
    assert.ok(Array.isArray(d.sleutels) && d.sleutels.length, `${d.id}: sleutels`);
    assert.equal(typeof d.naar, 'function', `${d.id}: naar`);
  }
});

test('guard: geen twee definities delen een id of exacte sleutel', () => {
  const ids = new Set();
  const sleutels = new Map();
  for (const d of ACTIES) {
    assert.ok(!ids.has(d.id), `dubbel id ${d.id}`);
    ids.add(d.id);
    for (const s of d.sleutels) {
      assert.ok(!sleutels.has(s), `sleutel ${s} staat in ${sleutels.get(s)} en ${d.id}`);
      sleutels.set(s, d.id);
    }
  }
});

test('Vandaag: elke definitie heeft een icoon, tab vandaag en een label per veld', () => {
  for (const id of ['eer', 'raadpleeg', 'frituur', 'opdrachten', 'verhoor', 'bede', 'sus', 'missie', 'gunnen']) {
    const d = def(id);
    assert.ok(d, `${id} ontbreekt`);
    assert.equal(d.tab, 'vandaag');
    assert.ok(d.icoon && d.titel);
    for (const v of d.velden || []) assert.ok(v.label, `${id}.${v.naam}: label`);
  }
});

test('eer: twee leden met en', () => {
  assert.deepEqual(def('eer').naar({ leden: ['UB', 'UD'], reden: 'kroketten gehaald' }, ctxV()), { commando: 'eer Bravo en Delta voor kroketten gehaald' });
  sleutelsMet('eer', 'cmd:eer', 'knop:open_eer');
});

test('eer: naam met spatie en punt blijft letterlijk', () => {
  assert.equal(def('eer').naar({ leden: ['UC'], reden: 'kroketten gehaald' }, ctxV()).commando, 'eer Mr. Kroketinho voor kroketten gehaald');
  assert.equal(def('eer').naar({ leden: ['UE', 'UC'], reden: 'x gedaan voor ons' }, ctxV()).commando, 'eer Te Lang Gefrituurde Kroket en Mr. Kroketinho voor x gedaan voor ons');
});

test('eer: lege reden mag niet verzonden worden', () => {
  assert.throws(() => def('eer').naar({ leden: ['UB'], reden: '   ' }, ctxV()), /reden/);
  assert.throws(() => def('eer').naar({ leden: ['UB'] }, ctxV()), /reden/);
  assert.throws(() => def('eer').naar({ leden: [], reden: 'goed werk geleverd' }, ctxV()), /leden/);
  assert.ok(uitkomstVan(def('eer'), { leden: ['UB'], reden: '' }, maakCtx({})).leeg);
});

test('eer: een korte reden gaat gewoon door, de bot weigert (Review Focus 4)', () => {
  assert.equal(def('eer').naar({ leden: ['UB'], reden: 'ok' }, ctxV()).commando, 'eer Bravo voor ok');
});

test('eer: regeleinden in de reden worden spaties', () => {
  assert.equal(def('eer').naar({ leden: ['UB'], reden: 'regel een\nregel twee' }, ctxV()).commando, 'eer Bravo voor regel een regel twee');
});

test('frituur: portret van een lid met stijl', () => {
  assert.deepEqual(def('frituur').naar({ soort: 'portret', lid: 'UB', stijl: 'olieverf' }, ctxV()), { commando: 'frituur portret van Bravo | olieverf' });
  assert.equal(def('frituur').naar({ soort: 'portret', lid: 'UC' }, ctxV()).commando, 'frituur portret van Mr. Kroketinho');
  assert.throws(() => def('frituur').naar({ soort: 'portret' }, ctxV()), /lid/);
  assert.throws(() => def('frituur').naar({ soort: 'portret', wens: 'x' }, ctxV()), /lid/);
  sleutelsMet('frituur', 'cmd:frituur', 'knop:open_visioen');
});

test('frituur: een eigen wens, met of zonder stijl, of niets (het standaardvisioen)', () => {
  assert.equal(def('frituur').naar({ soort: 'wens', wens: 'een kroket op een troon' }, ctxV()).commando, 'frituur een kroket op een troon');
  assert.equal(def('frituur').naar({ soort: 'wens', wens: 'een kroket', stijl: 'tarot' }, ctxV()).commando, 'frituur een kroket | tarot');
  assert.equal(def('frituur').naar({ soort: 'gewoon' }, ctxV()).commando, 'frituur');
  assert.equal(def('frituur').naar({ soort: 'wens', wens: 'a | b' }, ctxV()).commando, 'frituur a / b');
  assert.equal(def('frituur').naar({ soort: 'gewoon', stijl: 'tarot' }, ctxV()).commando, 'frituur | tarot');
});

test('frituur: portret van uzelf kan, de lijst bevat dan het lid zelf', () => {
  const lid = def('frituur').velden.find((v) => v.soort === 'lid');
  assert.equal(lid.metZelf, true);
});

test('raadpleeg: keuze wordt het juiste woord', () => {
  const r = def('raadpleeg');
  assert.equal(r.naar({ ritueel: 'horoscoop' }, ctxV()).commando, 'raadpleeg horoscoop');
  assert.equal(r.naar({ ritueel: 'orakel', rest: 'wordt het wat' }, ctxV()).commando, 'raadpleeg orakel wordt het wat');
  assert.equal(r.naar({ ritueel: 'biecht', rest: 'ik at ketchup' }, ctxV()).commando, 'raadpleeg biecht ik at ketchup');
  assert.equal(r.naar({ ritueel: 'canoniseer', rest: 'Mr. Kroketinho' }, ctxV()).commando, 'raadpleeg canoniseer Mr. Kroketinho');
  assert.deepEqual(r.velden.find((v) => v.naam === 'ritueel').opties.map((o) => o.waarde), ['horoscoop', 'biecht', 'orakel', 'canoniseer']);
  sleutelsMet('raadpleeg', 'cmd:raadpleeg', 'knop:open_raadpleeg');
});

test('raadpleeg: biecht en orakel hebben tekst nodig, een onbekend ritueel niet', () => {
  assert.throws(() => def('raadpleeg').naar({ ritueel: 'biecht', rest: ' ' }, ctxV()), /rest/);
  assert.throws(() => def('raadpleeg').naar({ ritueel: 'orakel' }, ctxV()), /rest/);
  assert.throws(() => def('raadpleeg').naar({ ritueel: 'canoniseer' }, ctxV()), /rest/);
  assert.throws(() => def('raadpleeg').naar({ ritueel: 'dans' }, ctxV()), /ritueel/);
});

test('opdrachten, verhoor en missie: lezen en direct tonen', () => {
  for (const id of ['opdrachten', 'verhoor', 'missie']) {
    assert.ok(!(def(id).velden || []).length, `${id} zonder velden`);
    assert.deepEqual(def(id).naar({}, ctxV()), { toon: id });
    sleutelsMet(id, `cmd:${id}`);
  }
});

test('bede: kies uit de drie beden van de bot', () => {
  const b = def('bede');
  assert.deepEqual(b.velden[0].opties.map((o) => o.waarde), ['punt', 'vloek', 'vrede']);
  assert.deepEqual(b.naar({ soort: 'vloek' }, ctxV()), { commando: 'bede vloek' });
  sleutelsMet('bede', 'cmd:bede', 'knop:open_bede');
});

test('sus: een commando zonder velden, geen toon (het kost een punt)', () => {
  assert.deepEqual(def('sus').naar({}, ctxV()), { commando: 'sus' });
  assert.ok(!(def('sus').velden || []).length);
  sleutelsMet('sus', 'cmd:sus', 'knop:sus_vete');
});

test('gunnen: een lid, en de Home-knop open_gunst valt eronder', () => {
  assert.deepEqual(def('gunnen').naar({ lid: 'UC' }, ctxV()), { commando: 'gun Mr. Kroketinho' });
  sleutelsMet('gunnen', 'cmd:gun', 'knop:open_gunst');
});

test('Vandaag: elke definitie geeft een uitkomst die verzendVorm kent', () => {
  const v = { eer: { leden: ['UB'], reden: 'iets verdienstelijks gedaan' }, raadpleeg: { ritueel: 'horoscoop' }, frituur: { soort: 'gewoon' }, opdrachten: {},
    verhoor: {}, bede: { soort: 'punt' }, sus: {}, missie: {}, gunnen: { lid: 'UB' } };
  for (const [id, w] of Object.entries(v)) {
    const uit = def(id).naar(w, ctxV());
    const r = verzendVorm(uit, null);
    assert.equal(r.pad, 'api/kanaal/commando', id);
    assert.ok(r.body.tekst.startsWith('/kroketgod '), id);
  }
});

test('frituur: soort is verplicht en staat standaard op gewoon; wens en portret eisen hun veld', () => {
  const soort = def('frituur').velden.find((v) => v.naam === 'soort');
  assert.ok(!soort.optioneel);
  assert.equal(soort.waarde, 'gewoon');
  assert.ok(soort.opties.some((o) => o.waarde === 'gewoon'));
  assert.throws(() => def('frituur').naar({ soort: 'wens' }, ctxV()), /wens/);
  assert.throws(() => def('frituur').naar({ soort: 'wens', wens: '  ' }, ctxV()), /wens/);
  assert.throws(() => def('frituur').naar({}, ctxV()), /soort/);
  assert.throws(() => def('frituur').naar({ lid: 'UB' }, ctxV()), /soort/);
});

test('frituur: een gekozen lid bij soort gewoon wordt bewust genegeerd', () => {
  assert.equal(def('frituur').naar({ soort: 'gewoon', lid: 'UB', wens: 'x' }, ctxV()).commando, 'frituur');
});

test('keuzeveld met waarde: het scherm toont die optie als gekozen', () => {
  const { veldHtml } = require('../app/actiescherm.js');
  const html = veldHtml(def('frituur').velden[0], { stand: null, titel: 'x' });
  assert.match(html, /data-waarde="gewoon" aria-pressed="true"/);
  assert.match(html, /data-waarde="portret" aria-pressed="false"/);
});

// ── De definities voor Spelen (Taak 13) ──
const SPELEN = ['duel', 'roof', 'troon', 'tribunaal', 'gelekaart', 'aanval', 'zondebok', 'alliantie',
  'offer', 'gok', 'bingo', 'casino', 'bied', 'veiling_bod', 'winkel', 'gasten', 'invite', 'paneer', 'casino_naslag', 'gasten_naslag', 'veiling', 'kvdd'];

test('Spelen: elke definitie heeft icoon, tab spelen, een sectie en een label per veld', () => {
  for (const id of SPELEN) {
    const d = def(id);
    assert.ok(d, `${id} ontbreekt`);
    assert.equal(d.tab, 'spelen', id);
    assert.ok(['strijd', 'geluk', 'handel', 'naslag'].includes(d.sectie), `${id}: sectie`);
    assert.ok(d.icoon && d.titel, `${id}: icoon en titel`);
    assert.equal(Array.from(d.icoon.replace(/️/g, '')).length, 1, `${id}: één emoji`);
    for (const v of d.velden || []) assert.ok(v.label, `${id}.${v.naam}: label`);
  }
});

test('Spelen: gun blijft bij Vandaag (gunnen), niet dubbel', () => {
  assert.equal(def('gunnen').tab, 'vandaag');
  assert.equal(plekVan('cmd:gun').id, 'gunnen');
});

test('duel: één lid, als kaarten, en open_duel valt eronder', () => {
  assert.deepEqual(def('duel').naar({ tegen: 'UB' }, ctxV()), { commando: 'duel Bravo' });
  assert.equal(def('duel').naar({ tegen: 'UC' }, ctxV()).commando, 'duel Mr. Kroketinho');
  assert.throws(() => def('duel').naar({}, ctxV()), /tegen/);
  assert.deepEqual(def('duel').velden.map((v) => [v.soort, v.weergave]), [['lid', 'kaarten']]);
  sleutelsMet('duel', 'cmd:duel', 'knop:open_duel');
  assert.equal(def('duel').sectie, 'strijd');
});

test('roof: een lid, en open_roof valt eronder', () => {
  assert.deepEqual(def('roof').naar({ doelwit: 'UE' }, ctxV()), { commando: 'roof Te Lang Gefrituurde Kroket' });
  assert.throws(() => def('roof').naar({}, ctxV()), /doelwit/);
  sleutelsMet('roof', 'cmd:roof', 'knop:open_roof');
});

test('troon: aanschouwen of uitdagen', () => {
  assert.deepEqual(def('troon').naar({ soort: 'aanschouwen' }, ctxV()), { commando: 'troon' });
  assert.deepEqual(def('troon').naar({ soort: 'uitdagen' }, ctxV()), { commando: 'troon uitdagen' });
  assert.throws(() => def('troon').naar({ soort: 'bestijgen' }, ctxV()), /soort/);
  assert.deepEqual(def('troon').velden[0].opties.map((o) => o.waarde), ['aanschouwen', 'uitdagen']);
  sleutelsMet('troon', 'cmd:troon');
});

test('tribunaal: het overzicht, of een lid voordragen', () => {
  assert.deepEqual(def('tribunaal').naar({ soort: 'overzicht' }, ctxV()), { commando: 'tribunaal' });
  assert.deepEqual(def('tribunaal').naar({ soort: 'voordragen', lid: 'UB' }, ctxV()), { commando: 'tribunaal Bravo' });
  assert.throws(() => def('tribunaal').naar({ soort: 'voordragen' }, ctxV()), /lid/);
  assert.deepEqual(def('tribunaal').naar({ soort: 'overzicht', lid: 'UB' }, ctxV()), { commando: 'tribunaal' }, 'een lid bij het overzicht wordt bewust genegeerd');
  sleutelsMet('tribunaal', 'cmd:tribunaal');
});

test('gelekaart: lid en reden, de bijnaam letterlijk', () => {
  assert.deepEqual(def('gelekaart').naar({ lid: 'UB', reden: 'te laat bij de frituur' }, ctxV()), { commando: 'gelekaart Bravo te laat bij de frituur' });
  assert.equal(def('gelekaart').naar({ lid: 'UE', reden: 'twee keer\nkaas' }, ctxV()).commando, 'gelekaart Te Lang Gefrituurde Kroket twee keer kaas');
  assert.throws(() => def('gelekaart').naar({ lid: 'UB', reden: ' ' }, ctxV()), /reden/);
  assert.throws(() => def('gelekaart').naar({ reden: 'x' }, ctxV()), /lid/);
  sleutelsMet('gelekaart', 'cmd:gelekaart');
});

test('aanval: gewoon of offer, ook via de raidknoppen van de Home', () => {
  assert.deepEqual(def('aanval').naar({ soort: 'gewoon' }, ctxV()), { commando: 'aanval' });
  assert.deepEqual(def('aanval').naar({ soort: 'offer' }, ctxV()), { commando: 'aanval offer' });
  assert.throws(() => def('aanval').naar({ soort: 'x' }, ctxV()), /soort/);
  assert.equal(def('aanval').velden[0].waarde, 'gewoon');
  sleutelsMet('aanval', 'cmd:aanval', 'knop:bamischijf_aanval', 'knop:bamischijf_offer');
});

test('zondebok en casino: een commando zonder velden', () => {
  assert.deepEqual(def('zondebok').naar({}, ctxV()), { commando: 'zondebok' });
  assert.deepEqual(def('casino').naar({}, ctxV()), { commando: 'casino' });
  assert.ok(!(def('zondebok').velden || []).length && !(def('casino').velden || []).length);
  sleutelsMet('zondebok', 'cmd:zondebok');
  sleutelsMet('casino', 'cmd:casino', 'knop:open_casino');
});

test('alliantie: overzicht, sluiten met een lid, verbreken', () => {
  assert.deepEqual(def('alliantie').naar({ soort: 'overzicht' }, ctxV()), { commando: 'alliantie overzicht' });
  assert.deepEqual(def('alliantie').naar({ soort: 'sluit', lid: 'UC' }, ctxV()), { commando: 'alliantie Mr. Kroketinho' });
  assert.deepEqual(def('alliantie').naar({ soort: 'verbreek' }, ctxV()), { commando: 'alliantie verbreek' });
  assert.throws(() => def('alliantie').naar({ soort: 'sluit' }, ctxV()), /lid/);
  assert.throws(() => def('alliantie').naar({ soort: 'x' }, ctxV()), /soort/);
  sleutelsMet('alliantie', 'cmd:alliantie');
});

test('offer: zonder bovengrens, het getal letterlijk (Review Focus 4)', () => {
  assert.deepEqual(def('offer').naar({ aantal: 9 }, ctxV()), { commando: 'offer 9' });
  assert.equal(def('offer').naar({ aantal: 9999 }, ctxV()).commando, 'offer 9999');
  const v = def('offer').velden[0];
  assert.equal(v.soort, 'getal');
  assert.equal(v.max, undefined);
  assert.throws(() => def('offer').naar({}, ctxV()), /aantal/);
  assert.throws(() => def('offer').naar({ aantal: 'veel' }, ctxV()), /aantal/);
  sleutelsMet('offer', 'cmd:offer', 'knop:open_offer');
});

test('gok: krokant of slap', () => {
  assert.deepEqual(def('gok').naar({ keuze: 'krokant' }, ctxV()), { commando: 'gok krokant' });
  assert.deepEqual(def('gok').naar({ keuze: 'slap' }, ctxV()), { commando: 'gok slap' });
  assert.throws(() => def('gok').naar({ keuze: 'lauw' }, ctxV()), /keuze/);
  assert.deepEqual(def('gok').velden[0].opties.map((o) => o.waarde), ['krokant', 'slap']);
  sleutelsMet('gok', 'cmd:gok');
});

test('bingo: de kaart tonen, of een claim met nummer en bewijs', () => {
  assert.deepEqual(def('bingo').naar({ soort: 'tonen' }, ctxV()), { commando: 'bingo' });
  assert.deepEqual(def('bingo').naar({ soort: 'tonen', nummer: 2, bewijs: 'los' }, ctxV()), { commando: 'bingo' }, 'bij tonen wordt een nummer bewust genegeerd');
  assert.deepEqual(def('bingo').naar({ soort: 'claimen', nummer: 2, bewijs: 'ik plaatste een foto: https://x.nl/a' }, ctxV()), { commando: 'bingo 2 ik plaatste een foto: https://x.nl/a' });
  assert.equal(def('bingo').naar({ soort: 'claimen', nummer: 3 }, ctxV()).commando, 'bingo 3');
  assert.equal(def('bingo').naar({ soort: 'claimen', nummer: 1, bewijs: 'regel een\nregel twee' }, ctxV()).commando, 'bingo 1 regel een regel twee');
  assert.equal(def('bingo').naar({ soort: 'claimen', nummer: 40 }, ctxV()).commando, 'bingo 40', 'geen bovengrens: de bot oordeelt');
  assert.throws(() => def('bingo').naar({ soort: 'claimen' }, ctxV()), /nummer/);
  assert.throws(() => def('bingo').naar({}, ctxV()), /soort/);
  assert.equal(def('bingo').velden.find((v) => v.naam === 'nummer').max, undefined);
  assert.equal(def('bingo').velden.find((v) => v.naam === 'bewijs').optioneel, true);
  sleutelsMet('bingo', 'cmd:bingo', 'menu:bingokaart');
});

test('bied: een getal zonder grenzen; de Home-knoppen bieden relatief', () => {
  assert.deepEqual(def('bied').naar({ bod: 5 }, ctxV()), { commando: 'bied 5' });
  assert.equal(def('bied').naar({ bod: 5000 }, ctxV()).commando, 'bied 5000');
  assert.equal(def('bied').velden[0].max, undefined);
  assert.throws(() => def('bied').naar({}, ctxV()), /bod/);
  sleutelsMet('bied', 'cmd:bied');
});

test('veiling_bied_1 is een Home-actie: de knop waarmee het scherm openging, anders +1', () => {
  const d = def('veiling_bod');
  sleutelsMet('veiling_bod', 'knop:veiling_bied_*');
  assert.equal(plekVan('knop:veiling_bied_3').id, 'veiling_bod');
  assert.deepEqual(d.naar({}, ctxV({ action_id: 'veiling_bied_3' })), { actie: { action_id: 'veiling_bied_3' } });
  assert.deepEqual(d.naar({}, ctxV({ action_id: 'veiling_bied_1', value: '1' })), { actie: { action_id: 'veiling_bied_1', value: '1' } });
  assert.deepEqual(d.naar({}, ctxV()), { actie: { action_id: 'veiling_bied_1' } });
  assert.deepEqual(d.naar({}, ctxV({ action_id: 'open_duel' })), { actie: { action_id: 'veiling_bied_1' } }, 'een vreemde knop telt niet');
  const home = [{ type: 'actions', block_id: 'b1', elements: [{ type: 'button', action_id: 'veiling_bied_1' }, { type: 'button', action_id: 'veiling_bied_3' }] }];
  assert.deepEqual(verzendVorm(d.naar({}, ctxV({ action_id: 'veiling_bied_3' })), home).body.action, { action_id: 'veiling_bied_3', block_id: 'b1' });
});

test('winkel: het venster van de bot (met de koopknoppen), ook via het commando', () => {
  assert.deepEqual(def('winkel').naar({}, ctxV()), { actie: { action_id: 'home_menu_spel', keuze: 'winkel' } });
  sleutelsMet('winkel', 'cmd:winkel', 'menu:winkel');
});

test('gasten: lezen en direct tonen', () => {
  assert.deepEqual(def('gasten').naar({}, ctxV()), { toon: 'gasten' });
  assert.ok(!(def('gasten').velden || []).length);
  sleutelsMet('gasten', 'cmd:gasten');
  assert.ok(!def('gasten').sleutels.includes('menu:gasten'), 'het venster met de wenskeuzelijst is een eigen definitie');
  assert.deepEqual(def('gasten_naslag').naar({}, ctxV()), { actie: { action_id: 'home_menu_spel', keuze: 'gasten' } });
  sleutelsMet('gasten_naslag', 'menu:gasten', 'knop:naslag_gasten');
});

test('invite: een nieuwe gast of een bekende terug', () => {
  assert.deepEqual(def('invite').naar({ soort: 'nieuw' }, ctxV()), { commando: 'invite' });
  assert.deepEqual(def('invite').naar({ soort: 'bekend' }, ctxV()), { commando: 'invite bekend' });
  assert.throws(() => def('invite').naar({ soort: 'x' }, ctxV()), /soort/);
  sleutelsMet('invite', 'cmd:invite');
});

test('paneer: een zin, of zonder zin de laatste nog eens', () => {
  assert.deepEqual(def('paneer').naar({ zin: 'dit gaat naar HR' }, ctxV()), { commando: 'paneer dit gaat naar HR' });
  assert.deepEqual(def('paneer').naar({}, ctxV()), { commando: 'paneer' });
  assert.deepEqual(def('paneer').naar({ zin: '  ' }, ctxV()), { commando: 'paneer' });
  assert.equal(def('paneer').naar({ zin: 'een\nzin' }, ctxV()).commando, 'paneer een zin');
  assert.equal(def('paneer').velden[0].optioneel, true);
  sleutelsMet('paneer', 'cmd:paneer');
});

test('menu Spellen: elke optie heeft een definitie die het venster van de bot opent', () => {
  const opties = ['casino', 'veiling', 'bingokaart', 'kvdd', 'gasten', 'winkel'];
  const home = [{ type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: 'home_menu_spel',
    options: opties.map((value) => ({ text: { type: 'plain_text', text: value }, value })) }] }];
  for (const o of opties) assert.ok(plekVan(`menu:${o}`), `menu:${o} zonder definitie`);
  for (const [id, optie] of [['casino_naslag', 'casino'], ['veiling', 'veiling'], ['kvdd', 'kvdd'], ['winkel', 'winkel']]) {
    const uit = def(id).naar({}, ctxV());
    assert.deepEqual(uit, { actie: { action_id: 'home_menu_spel', keuze: optie } }, id);
    assert.deepEqual(verzendVorm(uit, home).body.action, { action_id: 'home_menu_spel', block_id: 'home_menus', selected_option: { value: optie } });
    sleutelsMet(id, `menu:${optie}`, `knop:naslag_${optie}`);
  }
  // Via de naslagknop van Home 2.0 gaat de knop zelf.
  assert.deepEqual(def('kvdd').naar({}, ctxV({ action_id: 'naslag_kvdd' })), { actie: { action_id: 'naslag_kvdd' } });
  assert.equal(plekVan('menu:bingokaart').id, 'bingo');
  assert.equal(plekVan('menu:gasten').id, 'gasten_naslag');
});

test('Spelen: elke uitkomst is er een die verzendVorm kent', () => {
  const home = [{ type: 'actions', block_id: 'h', elements: [{ type: 'button', action_id: 'veiling_bied_1' },
    { type: 'static_select', action_id: 'home_menu_spel', options: ['casino', 'veiling', 'kvdd', 'winkel', 'gasten'].map((value) => ({ value })) }] }];
  const w = { duel: { tegen: 'UB' }, roof: { doelwit: 'UB' }, troon: { soort: 'uitdagen' }, tribunaal: { soort: 'overzicht' },
    gelekaart: { lid: 'UB', reden: 'iets' }, aanval: { soort: 'offer' }, zondebok: {}, alliantie: { soort: 'overzicht' },
    offer: { aantal: 2 }, gok: { keuze: 'slap' }, bingo: { soort: 'tonen' }, casino: {}, bied: { bod: 3 }, veiling_bod: {}, winkel: {}, gasten: {}, gasten_naslag: {},
    invite: { soort: 'nieuw' }, paneer: {}, casino_naslag: {}, veiling: {}, kvdd: {} };
  for (const id of SPELEN) {
    const r = verzendVorm(def(id).naar(w[id], ctxV()), home);
    assert.ok(!r.fout, `${id}: ${JSON.stringify(r)}`);
  }
});

// ── R23: Home 2.0 heeft geen keuzelijsten, wel de knoppen naslag_<optie> ──
test('MENUS spiegelt MENU_VENSTERS in index.js (verschil breekt de suite)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.js'), 'utf8');
  const blok = /const MENU_VENSTERS = \{([\s\S]*?)\n\};/.exec(src);
  assert.ok(blok, 'MENU_VENSTERS niet gevonden');
  const uit = {};
  // Ook een menu over meerdere regels telt: de naam, dan (zonder accolades ertussen) de opties.
  for (const m of blok[1].matchAll(/(\w+):\s*\{[^{}]*?opties:\s*\[([^\]]*)\]/g)) {
    uit[`home_menu_${m[1]}`] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  }
  assert.equal(Object.keys(uit).length, (blok[1].match(/opties:/g) || []).length, 'elk opties: in MENU_VENSTERS moet gelezen zijn');
  assert.deepEqual(require('../app/acties.js').MENUS, uit);
});

const sectieNaslag = (sl, tekst) => ({ type: 'section', block_id: `n_${sl}`, text: { type: 'mrkdwn', text: tekst }, accessory: { type: 'button', text: { type: 'plain_text', text: 'Open' }, action_id: `naslag_${sl}` } });
const HOME2 = [
  { type: 'container', title: { type: 'plain_text', text: '🎮 Spellen' }, is_collapsible: true, child_blocks: [sectieNaslag('casino', '🎰 Casino'), sectieNaslag('winkel', '*🏪 Aflatenhandel*')] },
  { type: 'container', title: { type: 'plain_text', text: 'Ranglijst' }, child_blocks: [sectieNaslag('ranglijst', '_Volledige ranglijst_')] },
];

test('menuOpties: zonder keuzelijst de opties waarvan de knop naslag_<optie> in de Home staat', () => {
  const { menuOpties } = require('../app/acties.js');
  assert.deepEqual(menuOpties(HOME2, 'home_menu_spel'), [{ value: 'casino', tekst: '🎰 Casino' }, { value: 'winkel', tekst: '🏪 Aflatenhandel' }]);
  assert.deepEqual(menuOpties(HOME2, 'home_menu_rijk'), [{ value: 'ranglijst', tekst: 'Volledige ranglijst' }]);
  assert.deepEqual(menuOpties(HOME2, 'home_menu_status'), []);
  assert.deepEqual(menuOpties(HOME2, 'bestaat_niet'), []);
});

test('verzend: een keuze zonder keuzelijst gaat als de knop naslag_<keuze>; ontbreekt die, dan niet_in_home', () => {
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', keuze: 'casino' } }, HOME2),
    { pad: 'api/actie', body: { schermId: 'home', action: { action_id: 'naslag_casino', block_id: 'n_casino' } } });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', keuze: 'kvdd' } }, HOME2), { fout: 'niet_in_home' }, 'optie niet in de Home');
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', keuze: 'ranglijst' } }, HOME2), { fout: 'niet_in_home' }, 'optie hoort bij een ander menu');
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', keuze: 'casino' } }, null), { fout: 'niet_in_home' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel', keuze: 'casino', value: 'x' } }, HOME2), { fout: 'niet_in_home' });
  assert.deepEqual(verzendVorm({ actie: { action_id: 'home_menu_spel' } }, HOME2), { fout: 'niet_in_home' }, 'zonder keuze blijft het zoals het was');
});

// ── Fix-ronde 1 ──
test('ook: gunnen telt ook als kaart bij Spelen/Handel; sleutels blijven uniek', () => {
  assert.deepEqual(def('gunnen').ook, [{ tab: 'spelen', sectie: 'handel' }]);
  assert.equal(def('gunnen').tab, 'vandaag');
  assert.equal(ACTIES.filter((d) => d.sleutels.includes('cmd:gun')).length, 1);
});

test('open_gok en open_bingo vallen onder gok en bingo (modal_gok en modal_bingo roepen dezelfde functies aan)', () => {
  assert.equal(plekVan('knop:open_gok').id, 'gok');
  assert.equal(plekVan('knop:open_bingo').id, 'bingo');
});

test('alliantie: het overzicht is openbaar en het scherm zegt dat', () => {
  const v = def('alliantie').velden[0];
  assert.match(v.label, /kanaal/);
});

test('knopTekst: de grote knop van veiling_bod noemt de aangetikte knop', () => {
  const { knopTekst } = require('../app/acties.js');
  const knop = (id, t) => ({ type: 'button', text: { type: 'plain_text', text: t }, action_id: id });
  const home = [{ type: 'actions', block_id: 'b', elements: [knop('veiling_bied_1', '💰 Bied +1'), knop('veiling_bied_3', '💎 Bied +3')] }];
  const d = def('veiling_bod');
  assert.equal(knopTekst(d, ctxV({ action_id: 'veiling_bied_3' }), home), '💎 Bied +3');
  assert.equal(knopTekst(d, ctxV(), home), '💰 Bied +1');
  assert.equal(knopTekst(d, ctxV({ action_id: 'veiling_bied_3' }), []), 'Bieden', 'zonder Home: de standaardtekst');
  assert.equal(knopTekst(def('duel'), ctxV(), home), 'Uitdagen');
  assert.equal(knopTekst({ titel: 'X', knopTekst() { throw new Error('x'); } }, ctxV(), home), 'X');
});

// ── De definities voor Het Rijk, Ik en Beheer (Taak 14) ──
const RIJK = ['fluister', 'ranglijst', 'rijk', 'seizoen', 'zegezaal', 'galerij', 'weefsel', 'kroniek', 'archief', 'bladzijde', 'kerfstok', 'titels',
  'vetgeschrift', 'decreet', 'zegen', 'weekoverzicht', 'klacht', 'beroep', 'begenade'];
const IK = ['afwezig', 'status', 'dossier', 'streaks', 'uitbreken', 'aanmelden'];
const BEHEER = ['missie_starten', 'rolwissel', 'quiz_starten', 'quiz_onthul', 'kroket_van_de_dag', 'uitlichten', 'onthoud', 'vergeet', 'kennisbank'];
const MENU_NASLAG = {
  home_menu_rijk: { tab: 'rijk', opties: { ranglijst: 'ranglijst_naslag', seizoen: 'seizoen_naslag', zegezaal: 'zegezaal_naslag', galerij: 'galerij_naslag', weefsel: 'weefsel_naslag' } },
  home_menu_recht: { tab: 'rijk', opties: { bladzijde: 'bladzijde_naslag', wrok: 'wrok_naslag', tribunaal: 'tribunaal_naslag', premie: 'premie_naslag', verbonden: 'verbonden_naslag' } },
  home_menu_status: { tab: 'ik', opties: { actief: 'actief_naslag', sinds: 'sinds_naslag', voorrechten: 'voorrechten_naslag', relikwieen: 'relikwieen_naslag', titels: 'titels_naslag' } },
  home_menu_commandos: { tab: 'ik', opties: { commandos: 'commandos_naslag' } },
};
const ROLLEN = (r) => ({ rollen: { opperkroket: false, beheerder: false, profeet: false, zwarteKorst: false, ...r } });

test('Rijk, Ik en Beheer: elke definitie heeft icoon, de juiste tab en een label per veld', () => {
  for (const id of [...RIJK, ...IK, ...BEHEER, ...Object.values(MENU_NASLAG).flatMap((m) => Object.values(m.opties))]) {
    const d = def(id);
    assert.ok(d, `${id} ontbreekt`);
    assert.ok(d.icoon && d.titel, `${id}: icoon en titel`);
    assert.equal(Array.from(d.icoon.replace(/️/g, '')).length, 1, `${id}: één emoji`);
    for (const v of d.velden || []) assert.ok(v.label, `${id}.${v.naam}: label`);
  }
  for (const id of RIJK) assert.equal(def(id).tab, 'rijk', id);
  for (const id of IK) assert.equal(def(id).tab, 'ik', id);
  for (const id of BEHEER) { assert.equal(def(id).tab, 'ik', id); assert.equal(def(id).sectie, 'beheer', id); }
});

test('Rijk: wat de bot alleen leest en zonder kosten toont, is een toon; de rest een commando met een tik', () => {
  for (const id of ['ranglijst', 'zegezaal', 'galerij', 'weefsel', 'bladzijde', 'kerfstok', 'titels']) {
    assert.ok(!(def(id).velden || []).length, `${id} zonder velden`);
    assert.deepEqual(def(id).naar({}, ctxV()), { toon: id }, id);
    sleutelsMet(id, `cmd:${id}`);
  }
  // rijk ververst ook het gepinde bord, seizoen kan een seizoen starten, weekoverzicht en streaks posten in het kanaal.
  for (const id of ['rijk', 'seizoen', 'weekoverzicht', 'streaks', 'status']) {
    assert.ok(!(def(id).velden || []).length, `${id} zonder velden`);
    assert.deepEqual(def(id).naar({}, ctxV()), { commando: id }, id);
    sleutelsMet(id, `cmd:${id}`);
  }
});

test('Rijk: de overzichten die al op het scherm staan (ranglijst, seizoen, zegezaal, galerij, weefsel, bladzijde, titels) horen bij de naslag', () => {
  for (const id of ['ranglijst', 'seizoen', 'zegezaal', 'galerij', 'weefsel', 'bladzijde', 'titels']) assert.equal(def(id).sectie, 'naslag', id);
  for (const id of ['fluister', 'rijk', 'kroniek', 'archief', 'kerfstok', 'vetgeschrift', 'decreet', 'zegen', 'weekoverzicht', 'klacht', 'beroep', 'begenade']) assert.notEqual(def(id).sectie, 'naslag', id);
});

test('kroniek: zonder nummer de nieuwste, met een nummer die aflevering', () => {
  assert.deepEqual(def('kroniek').naar({}, ctxV()), { toon: 'kroniek' });
  assert.deepEqual(def('kroniek').naar({ nummer: 0 }, ctxV()), { toon: 'kroniek' });
  assert.deepEqual(def('kroniek').naar({ nummer: 12 }, ctxV()), { toon: 'kroniek 12' });
  assert.equal(def('kroniek').velden[0].soort, 'getal');
});

test('archief: zonder zoekterm de omvang, met een zoekterm de treffers (één regel)', () => {
  assert.deepEqual(def('archief').naar({}, ctxV()), { toon: 'archief' });
  assert.deepEqual(def('archief').naar({ zoekterm: '  bamischijf \n ' }, ctxV()), { toon: 'archief bamischijf' });
  assert.equal(def('archief').velden[0].optioneel, true);
});

test('vetgeschrift: het boek of blad I (de rangen)', () => {
  assert.deepEqual(def('vetgeschrift').velden[0].opties.map((o) => o.waarde), ['codex', 'rangen']);
  assert.deepEqual(def('vetgeschrift').naar({ blad: 'codex' }, ctxV()), { toon: 'vetgeschrift' });
  assert.deepEqual(def('vetgeschrift').naar({ blad: 'rangen' }, ctxV()), { toon: 'vetgeschrift rangen' });
  assert.throws(() => def('vetgeschrift').naar({ blad: 'x' }, ctxV()), /blad/);
});

test('decreet: wis is een keuze', () => {
  assert.deepEqual(def('decreet').naar({ wis: true }, ctxV()), { commando: 'decreet wis' });
  assert.deepEqual(def('decreet').naar({ wis: 'ja' }, ctxV()), { commando: 'decreet wis' });
  assert.deepEqual(def('decreet').naar({ wis: 'nee', tekst: 'vandaag\nspreekt de Kroket God in haiku' }, ctxV()), { commando: 'decreet vandaag spreekt de Kroket God in haiku' });
  assert.throws(() => def('decreet').naar({ wis: 'nee', tekst: ' ' }, ctxV()), /tekst/);
  assert.ok(def('decreet').velden.find((v) => v.naam === 'wis').soort === 'keuze');
});

test('decreet: alleen zichtbaar voor de opperkroket', () => {
  assert.equal(def('decreet').zichtbaar(ROLLEN({ opperkroket: true })), true);
  assert.equal(def('decreet').zichtbaar(ROLLEN({ beheerder: true, profeet: true, zwarteKorst: true })), false);
});

test('zegen: ook zichtbaar op een zegendag (mag.dagZegen), zonder dat de stand dat veld hoeft te hebben', () => {
  assert.equal(def('zegen').zichtbaar({ ...ROLLEN({}), mag: { dagZegen: true } }), true);
  assert.equal(def('zegen').zichtbaar({ ...ROLLEN({}), mag: { dagZegen: false } }), false);
  assert.equal(def('zegen').zichtbaar(ROLLEN({})), false);
});

test('zegen: alleen zichtbaar voor de profeet', () => {
  assert.equal(def('zegen').zichtbaar(ROLLEN({ profeet: true })), true);
  assert.equal(def('zegen').zichtbaar(ROLLEN({ opperkroket: true, beheerder: true })), false);
  assert.deepEqual(def('zegen').naar({ lid: 'UC' }, ctxV()), { commando: 'zegen Mr. Kroketinho' });
  assert.throws(() => def('zegen').naar({}, ctxV()), /lid/);
});

test('bede: alleen zichtbaar voor de zwarte korst', () => {
  assert.equal(def('bede').zichtbaar(ROLLEN({ zwarteKorst: true })), true);
  assert.equal(def('bede').zichtbaar(ROLLEN({ opperkroket: true, beheerder: true, profeet: true })), false);
});

// fluister (De Tempel 3 §F2): het lid als mention, niet als bijnaam (een privébericht mag niet bij een naamgenoot landen).
test('fluister: het lid als mention, de tekst in één regel, anoniem vooraan', () => {
  const d = def('fluister');
  assert.equal(d.titel, 'Fluister');
  assert.equal(d.icoon, '🤫');
  sleutelsMet('fluister', 'cmd:fluister');
  assert.deepEqual(d.velden.map((v) => [v.naam, v.soort]), [['lid', 'lid'], ['tekst', 'tekst'], ['anoniem', 'keuze']]);
  assert.ok(!d.velden[0].metZelf, 'uzelf staat niet tussen de ledenkaarten');
  assert.equal(d.velden[1].max, 280);
  assert.equal(d.velden[2].label, 'Anoniem (kost 1 kroketpunt)');
  assert.equal(d.velden[2].waarde, 'nee', 'standaard met naam');
  assert.deepEqual(d.velden[2].opties.map((o) => o.waarde), ['nee', 'ja']);
  assert.deepEqual(d.naar({ lid: 'UC', tekst: 'val de groene\nkroket aan!', anoniem: 'nee' }, ctxV()), { commando: 'fluister <@UC> val de groene kroket aan!' });
  assert.deepEqual(d.naar({ lid: 'UE', tekst: ' ik zie u ', anoniem: 'ja' }, ctxV()), { commando: 'fluister anoniem <@UE> ik zie u' });
  assert.deepEqual(d.naar({ lid: 'UB', tekst: 'zonder keuze' }, ctxV()), { commando: 'fluister <@UB> zonder keuze' });
  assert.throws(() => d.naar({ tekst: 'x' }, ctxV()), /lid/);
  assert.throws(() => d.naar({ lid: 'UB> <!channel', tekst: 'x' }, ctxV()), /lid/);
  assert.throws(() => d.naar({ lid: 'UB', tekst: '  \n ' }, ctxV()), /tekst/);
  assert.throws(() => d.naar({ lid: 'UB', tekst: 'x', anoniem: 'misschien' }, ctxV()), /anoniem/);
});

test('fluister: in Het Rijk voor elk lid, bovenaan de rijen', () => {
  const Rijk = require('../app/rijk.js');
  const html = Rijk.rijkHtml({ ik: { id: 'UA', naam: 'Alfa', punten: 1, roem: 1 }, leden: [], ...ROLLEN() }, []);
  const eerste = /data-rj-open="([^"]+)"/.exec(html);
  assert.equal(eerste && eerste[1], 'fluister');
});

test('klacht, begenade en dossier: de bijnaam letterlijk', () => {
  assert.deepEqual(def('klacht').naar({ lid: 'UE', beschrijving: 'at de laatste kroket\nop' }, ctxV()), { commando: 'klacht Te Lang Gefrituurde Kroket at de laatste kroket op' });
  assert.deepEqual(def('klacht').naar({ lid: 'UE' }, ctxV()), { commando: 'klacht Te Lang Gefrituurde Kroket' });
  assert.throws(() => def('klacht').naar({ beschrijving: 'x' }, ctxV()), /lid/);
  assert.deepEqual(def('begenade').naar({ lid: 'UC' }, ctxV()), { commando: 'begenade Mr. Kroketinho' });
  assert.throws(() => def('begenade').naar({}, ctxV()), /lid/);
  assert.deepEqual(def('dossier').naar({ lid: 'UC' }, ctxV()), { toon: 'dossier Mr. Kroketinho' });
  assert.deepEqual(def('dossier').naar({}, ctxV()), { toon: 'dossier' }); // zonder lid: uw eigen dossier
  assert.equal(def('dossier').velden[0].metZelf, true);
});

test('beroep en uitbreken: commando met een tik, beroep met een optionele smoes', () => {
  assert.deepEqual(def('beroep').naar({}, ctxV()), { commando: 'beroep' });
  assert.deepEqual(def('beroep').naar({ smoes: 'het was een misverstand' }, ctxV()), { commando: 'beroep het was een misverstand' });
  assert.deepEqual(def('uitbreken').naar({}, ctxV()), { commando: 'uitbreken' });
  assert.ok(!(def('uitbreken').velden || []).length);
});

test('afwezig: een aantal dagen, zonder bovengrens (de bot kapt af)', () => {
  assert.deepEqual(def('afwezig').naar({ dagen: 14 }, ctxV()), { commando: 'afwezig 14' });
  assert.deepEqual(def('afwezig').naar({ dagen: 9999 }, ctxV()), { commando: 'afwezig 9999' });
  assert.deepEqual(def('afwezig').naar({ dagen: 0 }, ctxV()), { commando: 'afwezig 0' });
  assert.throws(() => def('afwezig').naar({}, ctxV()), /dagen/);
  assert.equal(def('afwezig').velden[0].max, undefined);
});

test('aanmelden: een commando dat het intakevenster opent, verborgen in de naslag', () => {
  assert.deepEqual(def('aanmelden').naar({}, ctxV()), { commando: 'aanmelden' });
  assert.equal(def('aanmelden').sectie, 'naslag');
});

test('menu: zegezaal opent het venster van de bot', () => {
  const uit = def('zegezaal_naslag').naar({}, ctxV());
  assert.deepEqual(uit, { actie: { action_id: 'home_menu_rijk', keuze: 'zegezaal' } });
  assert.equal(plekVan('menu:zegezaal').id, 'zegezaal_naslag');
  assert.equal(plekVan('cmd:zegezaal').id, 'zegezaal');
});

test('menu Het Rijk, Recht & Raad, Mijn status en Alle commando\'s: elke optie heeft een definitie die het venster opent', () => {
  const { MENUS } = require('../app/acties.js');
  for (const [menu, { tab, opties }] of Object.entries(MENU_NASLAG)) {
    assert.deepEqual(Object.keys(opties), MENUS[menu], `${menu}: opties`);
    const home = [{ type: 'actions', block_id: 'home_menus', elements: [{ type: 'static_select', action_id: menu,
      options: MENUS[menu].map((value) => ({ text: { type: 'plain_text', text: value }, value })) }] }];
    for (const [optie, id] of Object.entries(opties)) {
      const d = def(id);
      assert.equal(d.tab, tab, id);
      assert.equal(d.sectie, 'naslag', id);
      sleutelsMet(id, `menu:${optie}`, `knop:naslag_${optie}`);
      const uit = d.naar({}, ctxV());
      assert.deepEqual(uit, { actie: { action_id: menu, keuze: optie } }, id);
      assert.deepEqual(verzendVorm(uit, home).body.action, { action_id: menu, block_id: 'home_menus', selected_option: { value: optie } }, id);
      // Home 2.0: de knop naslag_<optie> waarmee het scherm openging, gaat zelf.
      assert.deepEqual(d.naar({}, ctxV({ action_id: `naslag_${optie}` })), { actie: { action_id: `naslag_${optie}` } }, id);
    }
  }
});

test('beheer: alleen zichtbaar voor de beheerder', () => {
  for (const id of BEHEER) {
    assert.equal(def(id).zichtbaar(ROLLEN({ beheerder: true })), true, id);
    assert.equal(def(id).zichtbaar(ROLLEN({ opperkroket: true, profeet: true, zwarteKorst: true })), false, id);
  }
});

test('beheer: elke admin-regel uit het register heeft een definitie', () => {
  const { commandoRegister } = require('./commandoregister.js');
  const admin = commandoRegister({ offerPerDag: 1, vetbadMax: 1, genadeKosten: 1 }).filter((r) => r.admin === true);
  assert.ok(admin.length >= 9);
  for (const r of admin) {
    // missie starten, quiz onthul, rolwissel [naam] | [nieuwe rol]: de vaste woorden voor het eerste [
    const vast = r.cmd.split('[')[0].trim();
    const d = plekVan(`cmd:${vast}`);
    assert.ok(d, `${r.cmd}: geen definitie voor cmd:${vast}`);
    assert.equal(d.sectie, 'beheer', r.cmd);
    assert.equal(d.tab, 'ik', r.cmd);
  }
});

test('beheer: alles wat post of verandert is een commando met een tik; alleen kennisbank (leest) is een toon', () => {
  assert.deepEqual(def('missie_starten').naar({}, ctxV()), { commando: 'missie starten' });
  assert.deepEqual(def('quiz_starten').naar({}, ctxV()), { commando: 'quiz starten' });
  assert.deepEqual(def('quiz_onthul').naar({}, ctxV()), { commando: 'quiz onthul' });
  assert.deepEqual(def('kroket_van_de_dag').naar({}, ctxV()), { commando: 'kroket-van-de-dag' });
  assert.deepEqual(def('kennisbank').naar({}, ctxV()), { toon: 'kennisbank' });
  for (const id of ['missie_starten', 'quiz_starten', 'quiz_onthul', 'kroket_van_de_dag']) assert.ok(!(def(id).velden || []).length, id);
});

test('rolwissel: lid en nieuwe rol, gescheiden met een pijp; een pijp in de rol wordt een schuine streep', () => {
  assert.deepEqual(def('rolwissel').naar({ lid: 'UC', rol: 'Frituurmeester' }, ctxV()), { commando: 'rolwissel Mr. Kroketinho | Frituurmeester' });
  assert.deepEqual(def('rolwissel').naar({ lid: 'UC', rol: 'a | b\nc' }, ctxV()), { commando: 'rolwissel Mr. Kroketinho | a / b c' });
  assert.throws(() => def('rolwissel').naar({ lid: 'UC', rol: ' ' }, ctxV()), /rol/);
  assert.throws(() => def('rolwissel').naar({ rol: 'x' }, ctxV()), /lid/);
});

test('onthoud en vergeet: een tekst in één regel, leeg mag niet (zonder woord valt vergeet bij de LLM)', () => {
  assert.deepEqual(def('onthoud').naar({ tekst: 'de frituur is\nvan Jan' }, ctxV()), { commando: 'onthoud de frituur is van Jan' });
  assert.deepEqual(def('vergeet').naar({ zoekterm: 'bamischijf' }, ctxV()), { commando: 'vergeet bamischijf' });
  assert.throws(() => def('onthoud').naar({ tekst: ' ' }, ctxV()), /tekst/);
  assert.throws(() => def('vergeet').naar({}, ctxV()), /zoekterm/);
});

test('uitlichten: de opties spiegelen FUNCTIES uit lib/nieuwtjes.js (een nieuwe functie breekt de suite)', () => {
  const { FUNCTIES } = require('./nieuwtjes.js');
  const opties = def('uitlichten').velden[0].opties.map((o) => o.waarde);
  assert.deepEqual(opties, Object.keys(FUNCTIES));
  assert.ok(opties.length <= 4, 'keuzeKnoppen toont er hoogstens vier');
  assert.deepEqual(def('uitlichten').naar({ functie: 'gasten' }, ctxV()), { commando: 'uitlichten gasten' });
  assert.throws(() => def('uitlichten').naar({ functie: 'x' }, ctxV()), /functie/);
});

test('Rijk, Ik en Beheer: elke uitkomst is er een die verzendVorm kent', () => {
  const w = { fluister: { lid: 'UB', tekst: 'psst', anoniem: 'ja' }, kroniek: { nummer: 3 }, archief: { zoekterm: 'x' }, vetgeschrift: { blad: 'rangen' }, decreet: { wis: 'nee', tekst: 'y' }, zegen: { lid: 'UB' },
    klacht: { lid: 'UB', beschrijving: 'z' }, beroep: {}, begenade: { lid: 'UB' }, afwezig: { dagen: 3 }, dossier: { lid: 'UB' },
    rolwissel: { lid: 'UB', rol: 'r' }, onthoud: { tekst: 't' }, vergeet: { zoekterm: 'z' }, uitlichten: { functie: 'gasten' } };
  const home = [{ type: 'actions', block_id: 'h', elements: Object.keys(MENU_NASLAG).map((menu) => ({ type: 'static_select', action_id: menu,
    options: Object.keys(MENU_NASLAG[menu].opties).map((value) => ({ value })) })) }];
  for (const id of [...RIJK, ...IK, ...BEHEER, ...Object.values(MENU_NASLAG).flatMap((m) => Object.values(m.opties))]) {
    const r = verzendVorm(def(id).naar(w[id] || {}, ctxV()), home);
    assert.ok(!r.fout, `${id}: ${JSON.stringify(r)}`);
  }
});

test('Rijk en Ik: de vensters van de menu\'s staan niet dubbel als rij (de tabs tonen de opties zelf)', () => {
  const Rijk = require('../app/rijk.js');
  const IkTab = require('../app/ik-tab.js');
  const stand = { ik: { id: 'UA', naam: 'Alfa', punten: 1, roem: 1 }, leden: [], ...ROLLEN({ beheerder: true, opperkroket: true, profeet: true, zwarteKorst: true }) };
  // Het Rijk is sinds F6 de tab plus het scherm achter Naslag (de kronieken en overzichten staan daar).
  const rijk = Rijk.rijkHtml(stand, []) + Rijk.naslagHtml(stand, []);
  const ik = IkTab.ikHtml(stand, []);
  for (const id of Object.values(MENU_NASLAG).flatMap((m) => Object.values(m.opties))) {
    assert.ok(!rijk.includes(`data-rj-open="${esc(id)}"`) && !ik.includes(`data-ik-open="${esc(id)}"`), `${id} staat als rij`);
  }
  for (const id of ['ranglijst', 'seizoen', 'zegezaal', 'galerij', 'weefsel', 'bladzijde', 'titels', 'aanmelden']) {
    assert.ok(!rijk.includes(`data-rj-open="${id}"`) && !ik.includes(`data-ik-open="${id}"`), `${id} (naslag) staat als rij`);
  }
  for (const id of ['rijk', 'kroniek', 'decreet', 'zegen', 'kerfstok']) assert.ok(rijk.includes(`data-rj-open="${id}"`), `${id} mist in Het Rijk`);
  for (const id of ['afwezig', 'status', 'streaks', 'missie_starten']) assert.ok(ik.includes(`data-ik-open="${id}"`), `${id} mist in Ik`);
  // Zonder rol blijven decreet en zegen weg.
  const gewoon = Rijk.rijkHtml({ ...stand, ...ROLLEN({}) }, []);
  assert.ok(!gewoon.includes('data-rj-open="decreet"') && !gewoon.includes('data-rj-open="zegen"'));
});
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// ── Eindreview M2: sleutelsVan ziet wat homeElementen ziet (de kaarten van een carousel, containers) ──
test('vangnet: sleutelsVan ziet de knoppen op de kaarten van een carousel (Home 2.0) en in een kaart', () => {
  const home = [
    { type: 'carousel', elements: [{ type: 'card', block_id: 'kaart_x', actions: [{ type: 'button', action_id: 'nieuw_op_kaart' }] }] },
    { type: 'card', actions: [{ type: 'button', action_id: 'losse_kaart' }] },
    { type: 'container', child_blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'x' }, accessory: { type: 'button', action_id: 'naslag_zegezaal' } }] },
  ];
  const s = sleutelsVan({ commandos: [] }, home);
  assert.ok(s.includes('knop:nieuw_op_kaart'), s.join(', '));
  assert.ok(s.includes('knop:losse_kaart'), s.join(', '));
  assert.ok(s.includes('knop:naslag_zegezaal'), s.join(', '));
  assert.ok(overig({ commandos: [] }, home, { acties: [] }).includes('knop:nieuw_op_kaart'), 'het vangnet van de app noemt hem');
});

test('vangnet: sleutelsVanBlokken geeft de knoppen en menu-opties van een stel blokken, zonder commando\'s', () => {
  const { sleutelsVanBlokken } = require('../app/acties.js');
  assert.deepEqual(sleutelsVanBlokken(blokken), ['knop:open_duel', 'knop:home_verversen', 'menu:casino']);
  assert.deepEqual(sleutelsVanBlokken(null), []);
  const metGroep = [{ type: 'actions', elements: [{ type: 'static_select', action_id: 'home_menu_rijk', option_groups: [{ options: [{ value: 'zegezaal' }] }] },
    { type: 'static_select', action_id: 'gast_wens', options: [{ value: 'geen_menu' }] }] }];
  assert.deepEqual(sleutelsVanBlokken(metGroep), ['menu:zegezaal'], 'alleen de menu\'s van de Home (home_menu_*) geven menu-sleutels');
});

// Eindreview M1: de stand noemt een commando bij zijn eerste woord (index.js appStand, perWoord). Een woord dat alleen in
// een beheerregel staat (quiz: "quiz starten" en "quiz onthul"), staat daarom als cmd:quiz in de stand van de
// beheerder. Zonder definitie wordt dat een losse Overig-kaart naast Beheer.
test('beheer: elk woord dat alleen een beheerregel heeft, heeft een definitie voor de beheerder (M1)', () => {
  const { commandoRegister } = require('./commandoregister.js');
  const reg = commandoRegister({ offerPerDag: 1, vetbadMax: 1, genadeKosten: 1 });
  const eerste = (r) => String(r.cmd).replace(/^\/kroketgod\s*/, '').trim().split(/\s+/)[0].toLowerCase();
  const voorIedereen = new Set(reg.filter((r) => r.admin !== true).map(eerste));
  const alleenBeheer = [...new Set(reg.filter((r) => r.admin === true).map(eerste))].filter((w) => !voorIedereen.has(w));
  assert.ok(alleenBeheer.includes('quiz'), `controle: quiz is alleen een beheerwoord (${alleenBeheer.join(', ')})`);
  for (const w of alleenBeheer) {
    const d = plekVan(`cmd:${w}`);
    assert.ok(d, `cmd:${w} heeft geen definitie`);
    assert.equal(d.sectie, 'beheer', w);
    assert.equal(d.zichtbaar(ROLLEN({ beheerder: true })), true, w);
  }
});

// ── Eindreview M5: een scherm zonder invoer vraagt alleen meteen bij openen als dat niets kost ──
// Nagekeken in index.js (de handler van elk toon-commando): alleen missie roept de LLM aan (een niet-deelnemer krijgt een
// cryptisch antwoord van kroketResponse). De andere lezen alleen bestanden.
const GRATIS_METEEN = ['opdrachten', 'verhoor', 'gasten', 'ranglijst', 'zegezaal', 'galerij', 'weefsel', 'bladzijde', 'kerfstok', 'titels', 'kennisbank'];
test('meteen: alleen een toon zonder velden die niets kost, vraagt meteen bij openen (M5)', () => {
  const { vraagtMeteen, maakCtx } = Actiescherm;
  const ctx = maakCtx({ stand: STAND });
  assert.equal(def('missie').meteen, false, 'missie kost een LLM-aanroep');
  assert.equal(vraagtMeteen(def('missie'), ctx), false);
  assert.equal(vraagtMeteen(def('ranglijst'), ctx), true);
  assert.equal(vraagtMeteen(def('sus'), ctx), false, 'een commando (kost een punt) nooit');
  assert.equal(vraagtMeteen(def('kroniek'), ctx), false, 'met velden nooit');
  assert.equal(vraagtMeteen({ id: 'x', naar: () => ({ toon: 'x' }), meteen: false }, ctx), false);
  assert.equal(vraagtMeteen({ id: 'x', naar: () => ({ toon: 'x' }) }, ctx), true);
  assert.equal(vraagtMeteen(null, ctx), false);
  // Elke definitie die meteen vraagt, is nagekeken: een nieuwe toon zonder velden breekt deze test tot iemand kiest.
  assert.deepEqual(ACTIES.filter((d) => vraagtMeteen(d, ctx)).map((d) => d.id).sort(), [...GRATIS_METEEN].sort());
});

// ── Eindreview M6: aanval vanaf de offer-knop staat meteen op offer ──
test('aanval: geopend vanaf bamischijf_offer staat de keuze op offer (M6)', () => {
  const { voorafVan, maakCtx, veldHtml } = Actiescherm;
  const aanval = def('aanval');
  const offer = voorafVan(aanval, maakCtx({ stand: STAND, knop: { action_id: 'bamischijf_offer' } }), {});
  assert.equal(offer.soort, 'offer');
  assert.match(veldHtml(aanval.velden[0], { stand: STAND, titel: aanval.titel, vooraf: offer }), /data-waarde="offer" aria-pressed="true"/);
  const gewoon = voorafVan(aanval, maakCtx({ stand: STAND, knop: { action_id: 'bamischijf_aanval' } }), {});
  assert.match(veldHtml(aanval.velden[0], { stand: STAND, titel: aanval.titel, vooraf: gewoon }), /data-waarde="gewoon" aria-pressed="true"/);
  assert.match(veldHtml(aanval.velden[0], { stand: STAND, titel: aanval.titel, vooraf: voorafVan(aanval, maakCtx({ stand: STAND }), {}) }), /data-waarde="gewoon" aria-pressed="true"/);
  assert.equal(voorafVan(aanval, maakCtx({ knop: { action_id: 'bamischijf_offer' } }), { soort: 'gewoon' }).soort, 'gewoon', 'wat de aanroeper meegeeft, wint');
  assert.deepEqual(voorafVan({ vooraf: () => { throw new Error('x'); } }, maakCtx({}), { a: 1 }), { a: 1 }, 'een vooraf die gooit, telt niet');
});

test('wallet: bekijken, koppelen en ontkoppelen; koppelen alleen met een geldig adres', () => {
  const w = def('wallet');
  assert.ok(w && w.tab === 'ik' && w.sleutels.includes('cmd:wallet'));
  const ADRES = '0x52908400098527886e0f7030069857d2e4169ee7';
  assert.deepEqual(w.naar({ soort: 'bekijken' }), { commando: 'wallet' });
  assert.deepEqual(w.naar({ soort: 'koppelen', adres: `  ${ADRES} ` }), { commando: `wallet koppel ${ADRES}` });
  assert.deepEqual(w.naar({ soort: 'ontkoppelen', adres: 'genegeerd' }), { commando: 'wallet ontkoppel' });
  for (const fout of ['hallo', '', '0x123', `${ADRES}0`]) assert.throws(() => w.naar({ soort: 'koppelen', adres: fout }), fout);
  assert.throws(() => w.naar({ soort: 'raar' }));
  for (const soort of ['bekijken', 'koppelen', 'ontkoppelen']) assert.doesNotMatch(w.zin({ soort }), /\b(je|jouw|mijn)\b/i);
});

test('kas: de verbondskas bekijken of een van de vier doelen kiezen', () => {
  const k = def('kas');
  assert.ok(k && k.tab === 'ik' && k.sleutels.includes('cmd:kas'));
  assert.deepEqual(k.naar({ soort: 'bekijken' }), { commando: 'kas' });
  for (const doel of ['verbondskanon', 'verbondseer', 'verbondsschild', 'gouden_verbond']) {
    assert.deepEqual(k.naar({ soort: 'doel', doel }), { commando: `kas doel ${doel}` });
  }
  assert.throws(() => k.naar({ soort: 'doel', doel: 'friet' }));
  assert.throws(() => k.naar({ soort: 'doel' }));
  assert.throws(() => k.naar({ soort: 'raar' }));
  for (const soort of ['bekijken', 'doel']) assert.doesNotMatch(k.zin({ soort, doel: 'verbondsschild' }), /\b(je|jouw|mijn)\b/i);
});
