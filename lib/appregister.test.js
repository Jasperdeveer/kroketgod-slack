// Tests voor het register dat app.action, app.view, app.command en app.event spiegelt. Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maakRegister, draaiKeten } = require('./appregister.js');

function nepApp() {
  const app = { actieAanroepen: [], viewAanroepen: [], commandoAanroepen: [], gebeurtenisAanroepen: [] };
  app.action = (...args) => { app.actieAanroepen.push(args); };
  app.view = (...args) => { app.viewAanroepen.push(args); };
  app.command = (...args) => { app.commandoAanroepen.push(args); };
  app.event = (...args) => { app.gebeurtenisAanroepen.push(args); };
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

test('command en event worden gespiegeld en blijven bij het origineel geregistreerd', () => {
  const { app, register } = gespiegeld();
  const cmd = () => {};
  const mw = () => {};
  const bericht = () => {};
  const reactie = () => {};
  app.command('/kroketgod', mw, cmd);
  app.event('message', bericht);
  app.event('reaction_added', reactie);
  app.event(/^reaction_/, reactie);
  assert.deepEqual(register.commando('/kroketgod'), [[mw, cmd]]);
  assert.deepEqual(register.commando('/anders'), []);
  assert.deepEqual(register.gebeurtenissen('message'), [[bericht]]);
  assert.deepEqual(register.gebeurtenissen('reaction_added'), [[reactie], [reactie]]);
  assert.deepEqual(register.gebeurtenissen('reaction_removed'), [[reactie]]);
  assert.deepEqual(app.commandoAanroepen, [['/kroketgod', mw, cmd]]);
  assert.equal(app.gebeurtenisAanroepen.length, 3);
  assert.deepEqual(app.gebeurtenisAanroepen[0], ['message', bericht]);
});

test('spiegel laat een app zonder command of event met rust', () => {
  const app = { action() {}, view() {} };
  const register = maakRegister();
  register.spiegel(app);
  assert.equal(app.command, undefined);
  assert.equal(app.event, undefined);
  assert.deepEqual(register.commando('/kroketgod'), []);
});

test('draaiKeten met middleware die next() aanroept en een die dat niet doet', async () => {
  const volgorde = [];
  const doorlaten = async ({ next, wie }) => { volgorde.push(`mw:${wie}`); await next(); volgorde.push(`na:${wie}`); };
  const tegenhouden = async ({ wie }) => { volgorde.push(`stop:${wie}`); };
  const luisteraar = async ({ wie, next }) => { volgorde.push(`luister:${wie}`); assert.equal(typeof next, 'function'); };

  await draaiKeten([doorlaten, luisteraar], { wie: 'a' });
  assert.deepEqual(volgorde, ['mw:a', 'luister:a', 'na:a']);

  volgorde.length = 0;
  await draaiKeten([tegenhouden, luisteraar], { wie: 'b' });
  assert.deepEqual(volgorde, ['stop:b']);

  // Een lege keten doet niets; een fout komt bij de aanroeper terecht.
  await draaiKeten([], {});
  await assert.rejects(draaiKeten([doorlaten, async () => { throw new Error('kapot'); }], { wie: 'c' }), /kapot/);
});

test('draaiGebeurtenis draait de gespiegelde ketens naast elkaar, slaat de bot over en vangt fouten', async () => {
  const { app, register } = gespiegeld();
  const { draaiGebeurtenis } = require('./appregister.js');
  const gezien = [];
  let losLaten;
  app.event('message', async ({ event, client, context, say }) => {
    gezien.push(['eerste', event.text, client.naam, context.botUserId, typeof say]);
    await new Promise((r) => { losLaten = r; }); // de tweede keten wacht hier niet op
  });
  app.event('message', async () => { throw new Error('stuk'); });
  app.event('message', async ({ event }) => { gezien.push(['derde', event.text]); });
  app.event('reaction_added', async () => { gezien.push(['reactie']); });
  const fouten = [];
  const echteFout = console.error;
  console.error = (...a) => fouten.push(a.join(' '));
  try {
    const klaar = draaiGebeurtenis(register, 'message', { type: 'message', user: 'UA', text: 'hoi', channel: 'C' }, { client: { naam: 'slack' }, botUserId: 'UBOT' });
    await new Promise((r) => { setImmediate(r); });
    assert.deepEqual(gezien, [['eerste', 'hoi', 'slack', 'UBOT', 'function'], ['derde', 'hoi']]);
    losLaten();
    await klaar;
    assert.equal(fouten.length, 1);
    assert.match(fouten[0], /stuk/);
    await draaiGebeurtenis(register, 'message', { type: 'message', user: 'UBOT', text: 'van mij' }, { client: {}, botUserId: 'UBOT' });
    assert.equal(gezien.length, 2);
  } finally { console.error = echteFout; }
});
