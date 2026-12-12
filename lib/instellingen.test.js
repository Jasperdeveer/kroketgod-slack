// Tests voor de instellingen: het regie-niveau (de regisseur) en de Rotte Kroket. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.KROKET_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instellingen-'));
const { STANDAARD_INSTELLINGEN, saveInstellingen, instelling, dashboardPatchFout } = require('./instellingen.js');

test('regieNiveau staat standaard op normaal', () => {
  assert.equal(STANDAARD_INSTELLINGEN.regieNiveau, 'normaal');
  assert.equal(instelling('regieNiveau'), 'normaal');
});

test('regieNiveau accepteert uit, laag, normaal en wild', () => {
  for (const n of ['uit', 'laag', 'wild', 'normaal']) {
    saveInstellingen({ regieNiveau: n });
    assert.equal(instelling('regieNiveau'), n);
  }
});

test('regieNiveau weigert waarden buiten de vier niveaus', () => {
  saveInstellingen({ regieNiveau: 'laag' });
  for (const slecht of ['extreem', '', 'WILD', 5, null]) {
    saveInstellingen({ regieNiveau: slecht });
    assert.equal(instelling('regieNiveau'), 'laag', `${String(slecht)} had geweigerd moeten worden`);
  }
});

test('appToegang: standaard eigenaar, accepteert iedereen, weigert onzin', () => {
  assert.equal(STANDAARD_INSTELLINGEN.appToegang, 'eigenaar');
  saveInstellingen({ appToegang: 'iedereen' });
  assert.equal(instelling('appToegang'), 'iedereen');
  for (const slecht of ['admin', '', 'IEDEREEN', 1, null]) {
    saveInstellingen({ appToegang: slecht });
    assert.equal(instelling('appToegang'), 'iedereen', `${String(slecht)} had geweigerd moeten worden`);
  }
  saveInstellingen({ appToegang: 'eigenaar' });
  assert.equal(instelling('appToegang'), 'eigenaar');
});

test('rotteKroket staat standaard aan; rotteKroketAnker bewaart alleen een maandag', () => {
  assert.equal(STANDAARD_INSTELLINGEN.rotteKroket, true);
  assert.equal(instelling('rotteKroket'), true);
  saveInstellingen({ rotteKroketAnker: '2026-12-07' });
  assert.equal(instelling('rotteKroketAnker'), '2026-12-07');
  for (const slecht of ['2026-12-08', 'morgen']) {
    saveInstellingen({ rotteKroketAnker: slecht });
    assert.equal(instelling('rotteKroketAnker'), '2026-12-07', `${slecht} had geweigerd moeten worden`);
  }
});

test('memeVanDeDag staat standaard aan en is een gewone schakelaar', () => {
  assert.equal(STANDAARD_INSTELLINGEN.memeVanDeDag, true);
  assert.equal(instelling('memeVanDeDag'), true);
  saveInstellingen({ memeVanDeDag: false });
  assert.equal(instelling('memeVanDeDag'), false);
  saveInstellingen({ memeVanDeDag: 'ja' });
  assert.equal(typeof instelling('memeVanDeDag'), 'boolean');
  saveInstellingen({ memeVanDeDag: true });
  assert.equal(instelling('memeVanDeDag'), true);
});

test('emojiGieterij staat standaard aan', () => {
  assert.equal(STANDAARD_INSTELLINGEN.emojiGieterij, true);
  assert.equal(STANDAARD_INSTELLINGEN.emojiVoorIedereen, false); // eerst een proef in het testkanaal
});

test('emojiTekening staat standaard aan en is een gewone schakelaar', () => {
  assert.equal(STANDAARD_INSTELLINGEN.emojiTekening, true); // de AI tekent zelf (twee modelaanroepen per emoji)
  saveInstellingen({ emojiTekening: false });
  assert.equal(instelling('emojiTekening'), false);
  saveInstellingen({ emojiTekening: 'ja' });
  assert.equal(instelling('emojiTekening'), true);
});

test('emojiSpot staat standaard aan en is een gewone schakelaar', () => {
  assert.equal(STANDAARD_INSTELLINGEN.emojiSpot, true); // de Kroket God paneert soms zelf (lib/spotemoji.js)
  assert.equal(instelling('emojiSpot'), true);
  saveInstellingen({ emojiSpot: false });
  assert.equal(instelling('emojiSpot'), false);
  saveInstellingen({ emojiSpot: 'ja' });
  assert.equal(instelling('emojiSpot'), true);
});

test('memeDrempel en memePerWeek: standaard normaal en 3, alleen geldige waarden', () => {
  assert.equal(STANDAARD_INSTELLINGEN.memeDrempel, 'normaal');
  assert.equal(STANDAARD_INSTELLINGEN.memePerWeek, 3);
  saveInstellingen({ memeDrempel: 'streng', memePerWeek: '2' });
  assert.equal(instelling('memeDrempel'), 'streng');
  assert.equal(instelling('memePerWeek'), 2);
  saveInstellingen({ memeDrempel: 'extreem', memePerWeek: 4 });
  assert.equal(instelling('memeDrempel'), 'streng', 'een ongeldige drempel laat de oude staan');
  assert.equal(instelling('memePerWeek'), 2, 'alleen 1, 2, 3 of 5');
  saveInstellingen({ memeVanDeDag: true });
  assert.equal(instelling('memePerWeek'), 2, 'een patch zonder deze sleutels laat ze staan');
  saveInstellingen({ memeDrempel: 'normaal', memePerWeek: 3 });
});

test('kanaalModus: standaard slack, accepteert app, weigert onzin', () => {
  assert.equal(STANDAARD_INSTELLINGEN.kanaalModus, 'slack');
  assert.equal(instelling('kanaalModus'), 'slack');
  saveInstellingen({ kanaalModus: 'app' });
  assert.equal(instelling('kanaalModus'), 'app');
  for (const slecht of ['teams', '', 'APP', null, 1]) {
    saveInstellingen({ kanaalModus: slecht });
    assert.equal(instelling('kanaalModus'), 'app', `${String(slecht)} had geweigerd moeten worden`);
  }
  saveInstellingen({ kanaalModus: 'slack' });
  assert.equal(instelling('kanaalModus'), 'slack');
});

test('POST /api/instellingen mag kanaalModus niet zetten: dat gaat alleen via de overstap (spec §10)', () => {
  for (const patch of [{ kanaalModus: 'app' }, { kanaalModus: 'slack', stilModus: true }, { kanaalModus: undefined }]) {
    assert.match(dashboardPatchFout(patch), /kaart Stand/, JSON.stringify(patch));
    assert.match(dashboardPatchFout(patch), /OVERSTAPPEN/);
  }
  for (const patch of [{ stilModus: true }, {}, null, undefined, { providerUit: ['groq'] }]) {
    assert.equal(dashboardPatchFout(patch), null, JSON.stringify(patch));
  }
});
