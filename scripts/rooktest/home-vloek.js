// Rooktest: een vloek kopen vanuit de Home. Run: `node scripts/rooktest/home-vloek.js`.
// In beide Homes staat de Aflatenhandel in een venster (naslag_winkel). De vloekknop daarin opent een tweede
// venster met de doelwitkeuze. Slack opent geen nieuw venster met views.open zolang er al een openstaat: dat
// moet views.push zijn. De nep-client hieronder weigert views.open dan net zo.
'use strict';
const harnas = require('./harnas.js');

harnas(async (h) => {
  // Slack-regel: views.open mag alleen als er nog geen venster openstaat; daarbinnen moet het views.push zijn.
  let vensters = 0;
  const geweigerd = [];
  const slack = new Proxy(h.client, { get: (c, ns) => (ns !== 'views' ? c[ns] : new Proxy({}, { get: (_, fn) => async (args) => {
    if (fn === 'open' && vensters > 0) {
      geweigerd.push(args);
      throw Object.assign(new Error('nep-Slack: views.open terwijl er al een venster openstaat'), { data: { error: 'nep_venster_open' } });
    }
    if (fn === 'open' || fn === 'push') vensters++;
    return c.views[fn](args);
  } })) });
  const handler = (id) => h.handlers.action.find(([k]) => (k instanceof RegExp ? k.test(id) : k === id))[1];
  const klikIn = (id, user, body) => handler(id)({ ack: async () => {}, body: { user: { id: user }, actions: [{ action_id: id }], ...body }, action: { action_id: id }, client: slack });

  h.schrijf('scores.json', { UA: 10, UB: 10, UC: 10, UD: 10, UE: 10, UF: 10 });
  h.schrijf('powerups.json', {});
  h.schrijf('verbanning.json', {});

  // 1. Het winkelvenster heeft de vloekknop.
  const winkel = h.index.bouwNaslagVenster('winkel', 'UA');
  h.ok(JSON.stringify(winkel.blocks).includes('"winkel_koop_vloek"'), 'het winkelvenster heeft een vloekknop');

  // 2. Home → menu Spellen → Aflatenhandel: het venster gaat open (views.open, nog geen venster).
  await klikIn('home_menu_spel', 'UA', { container: { type: 'view' }, view: { type: 'home', id: 'VHOME' }, actions: [{ action_id: 'home_menu_spel', selected_option: { value: 'winkel' } }], trigger_id: 't1' });
  h.ok(vensters === 1, 'het winkelvenster staat open');

  // 3. De vloekknop ín dat venster. Een Home-klik heeft geen body.channel.
  const voor = h.views.length;
  await klikIn('winkel_koop_vloek', 'UA', { container: { type: 'view', view_id: 'VNASLAG' }, trigger_id: 't2',
    view: { type: 'modal', id: 'VNASLAG', callback_id: 'naslag_winkel', private_metadata: 'winkel' } });
  const doelwitVenster = h.views.slice(voor).find((v) => v.args?.view?.callback_id === 'modal_vloek');
  h.ok(geweigerd.length === 0, 'Slack weigert de vloekknop niet (geen views.open over een open venster)');
  h.ok(doelwitVenster?.fn === 'push', `het doelwitvenster schuift over de winkel (views.${doelwitVenster?.fn || 'niets'})`);

  // 4. Doelwit kiezen en versturen: de vloek ligt op UB, UA betaalt, en het winkelvenster eronder toont de uitkomst.
  const vloekView = doelwitVenster?.args?.view || { private_metadata: '' };
  const voorSubmit = h.views.length;
  const verstuur = h.handlers.view.find(([k]) => k === 'modal_vloek')[1];
  let ackt;
  await verstuur({ ack: async (r) => { ackt = r; }, client: slack,
    body: { user: { id: 'UA' }, view: { id: 'VVLOEK', callback_id: 'modal_vloek', private_metadata: vloekView.private_metadata || '', previous_view_id: 'VNASLAG' } },
    view: { id: 'VVLOEK', callback_id: 'modal_vloek', private_metadata: vloekView.private_metadata || '', state: { values: { doelwit: { keuze: { selected_option: { value: 'UB' } } } } } } });
  h.ok(ackt === undefined, 'versturen sluit alleen het doelwitvenster');
  h.ok((h.lees('powerups.json').UB || []).some((p) => p.item === 'vloek' && p.door === 'UA'), 'de vloek ligt op UB');
  h.ok(h.lees('scores.json').UA === 7, `UA betaalde 3 punten (saldo ${h.lees('scores.json').UA})`);
  h.ok(h.posts.some((p) => /anonieme volgeling legt een \*Vloek der Slappe Korst\* op \*Bravo\*/.test(p.text || '')), 'het kanaal hoort de anonieme vloek');
  const naSubmit = h.views.slice(voorSubmit);
  const winkelBijgewerkt = naSubmit.find((v) => v.fn === 'update' && v.args?.view_id === 'VNASLAG');
  h.ok(winkelBijgewerkt && JSON.stringify(winkelBijgewerkt.args.view.blocks).includes('De vloek is gelegd op Bravo'),
    'het winkelvenster eronder toont de uitkomst en het nieuwe saldo');
  h.ok(naSubmit.some((v) => v.fn === 'publish' && v.args?.user_id === 'UA'), 'de Home-tab van de koper is ververst');

  // 5. De vloekknop buiten een venster (een oude Home-tab met de knop erop) opent nog gewoon.
  vensters = 0;
  const voorHome = h.views.length;
  await klikIn('winkel_koop_vloek', 'UC', { container: { type: 'view' }, view: { type: 'home', id: 'VHOME' }, trigger_id: 't3' });
  const vanHome = h.views.slice(voorHome).find((v) => v.args?.view?.callback_id === 'modal_vloek');
  h.ok(vanHome?.fn === 'open', `vanaf de Home-tab zelf opent het doelwitvenster (views.${vanHome?.fn || 'niets'})`);

  // 6. Controle: de route via /kroketgod werkt.
  const antwoord = await h.commando('UC', 'koop vloek op Delta');
  h.ok(/De vloek is gelegd op Delta/.test(antwoord), '/kroketgod koop vloek op Delta werkt');
});
