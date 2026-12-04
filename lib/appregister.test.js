// Tests voor het register dat app.action en app.view spiegelt. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maakRegister } = require('./appregister.js');

function nepApp() {
  const app = { actieAanroepen: [], viewAanroepen: [] };
  app.action = (...args) => { app.actieAanroepen.push(args); };
  app.view = (...args) => { app.viewAanroepen.push(args); };
  return app;
}

function gespiegeld() {
  const app = nepApp();
  const register = maakRegister();
  register.spiegel(app);
  return { app, register };
}

test('string-constraint matcht alleen exact action_id', () => {
  const { app, register } = gespiegeld();
  const fn = () => {};
  app.action('open_offer', fn);
  assert.equal(register.acties('open_offer').length, 1);
  assert.deepEqual(register.acties('open_offer')[0], [fn]);
  assert.equal(register.acties('open_offer2').length, 0);
});

test('regex-constraint matcht', () => {
  const { app, register } = gespiegeld();
  app.action(/^casino_(naar|inzet|zet)_/, () => {});
  assert.equal(register.acties('casino_zet_3').length, 1);
  assert.equal(register.acties('casino_x_3').length, 0);
});

test('object-constraint matcht op action_id én block_id', () => {
  const { app, register } = gespiegeld();
  app.action({ action_id: 'x', block_id: 'b' }, () => {});
  assert.equal(register.acties('x', 'b').length, 1);
  assert.equal(register.acties('x', 'c').length, 0);
  assert.equal(register.acties('x').length, 0);
});

test('alle passende registraties komen terug, in volgorde', () => {
  const { app, register } = gespiegeld();
  const regex = () => {};
  const exact = () => {};
  app.action(/^beurs_/, regex);
  app.action('beurs_koop_1', exact);
  const treffers = register.acties('beurs_koop_1');
  assert.equal(treffers.length, 2);
  assert.equal(treffers[0][0], regex);
  assert.equal(treffers[1][0], exact);
});

test('meerdere listeners in één registratie blijven bij elkaar', () => {
  const { app, register } = gespiegeld();
  const a = () => {};
  const b = () => {};
  app.action('dubbel', a, b);
  assert.deepEqual(register.acties('dubbel'), [[a, b]]);
});

test('app.view string = view_submission, object met type view_closed', () => {
  const { app, register } = gespiegeld();
  app.view('modal_offer', () => {});
  app.view({ callback_id: 'modal_casino', type: 'view_closed' }, () => {});
  app.view(/^modal_re/, () => {});
  assert.equal(register.views('modal_offer', 'view_submission').length, 1);
  assert.equal(register.views('modal_offer', 'view_closed').length, 0);
  assert.equal(register.views('modal_casino', 'view_closed').length, 1);
  assert.equal(register.views('modal_casino', 'view_submission').length, 0);
  assert.equal(register.views('modal_regex', 'view_submission').length, 1);
});

test('object zonder type voor app.view matcht beide viewtypes (zoals Bolt)', () => {
  const { app, register } = gespiegeld();
  app.view({ callback_id: 'modal_x' }, () => {});
  assert.equal(register.views('modal_x', 'view_submission').length, 1);
  assert.equal(register.views('modal_x', 'view_closed').length, 1);
});

test('aantal telt registraties', () => {
  const { app, register } = gespiegeld();
  app.action('a', () => {});
  app.action(/b/, () => {});
  app.view('v', () => {});
  assert.deepEqual(register.aantal(), { acties: 2, views: 1 });
});

test('spiegel roept het origineel nog steeds aan', () => {
  const { app, register } = gespiegeld();
  const fn = () => {};
  app.action('a', fn);
  app.view('v', fn);
  assert.equal(app.actieAanroepen.length, 1);
  assert.deepEqual(app.actieAanroepen[0], ['a', fn]);
  assert.deepEqual(app.viewAanroepen[0], ['v', fn]);
  assert.equal(register.aantal().acties, 1);
});
