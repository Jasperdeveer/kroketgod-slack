// Nep-Slack-client voor de iPhone-app: vangt op wat een handler de acting gebruiker zou tonen
// (views.open/push/update/publish, chat.postEphemeral naar die gebruiker) als "effecten"; al het
// andere gaat ongewijzigd naar de echte Slack-client. Met een `slackRij` gaat het privé-antwoord daarnaast
// ook naar Slack, zoals na een tik in Slack zelf (de Home doet appserver na afloop via de echte
// publiceerHome, met zijn terugval). Die kopie is gemarkeerd (spiegel.zonderPostvak): de app toont hem al,
// dus het schrijfpunt van de spiegel zet hem niet nog eens in het postvak.
// Wat wordt opgevangen, is een diepe kopie van het moment van de aanroep: een handler die zijn args daarna nog
// verandert (een blok aanvult, de tekst vervangt), verandert niet wat de app of Slack krijgt.

'use strict';

const crypto = require('node:crypto');
const { zonderPostvak } = require('./spiegel.js');

// Eigen voorvoegsel per proces: na een herstart komen dezelfde nummers terug, en een oud id mag dan niets raken.
const PROCES = crypto.randomBytes(4).toString('hex');
let teller = 0;
const nieuwViewId = () => `V-app-${PROCES}-${++teller}`;

// Proxy die alles op elke diepte doorgeeft (functies gebonden aan hun eigen namespace),
// behalve de eigen waarden in `eigen`.
function doorgeefProxy(echt, eigen = {}) {
  return new Proxy(echt, {
    get(doel, naam) {
      if (typeof naam === 'string' && Object.hasOwn(eigen, naam)) return eigen[naam];
      const waarde = doel[naam];
      if (typeof waarde === 'function') return waarde.bind(doel);
      if (waarde && typeof waarde === 'object') return doorgeefProxy(waarde);
      return waarde;
    },
  });
}

// slackRij(fn) → Promise (de Slack-limiter van de bot); zonder slackRij blijft het privé-antwoord in de app.
function maakNepClient(echteClient, userId, slackRij) {
  const effecten = [];
  const vang = (effect, ret) => { effecten.push(structuredClone(effect)); return Promise.resolve(ret); };
  const naarSlack = (ns, methode, args) => echteClient[ns][methode](args);
  // Ook naar Slack, zonder dat de handler (en dus de app) op de rij wacht. Vensters kunnen niet:
  // Slack opent ze alleen met een echte trigger_id.
  const ookNaarSlack = (ns, methode, args) => {
    if (!slackRij) return;
    const kopie = structuredClone(args); // hij gaat pas later de rij uit
    if (kopie && typeof kopie === 'object') zonderPostvak.add(kopie);
    Promise.resolve().then(() => slackRij(() => naarSlack(ns, methode, kopie)))
      .catch((e) => console.warn(`App → Slack (${ns}.${methode}) mislukt:`, e.data?.error || e.message));
  };
  const isAppView = (id) => typeof id === 'string' && id.startsWith('V-app-');

  const views = doorgeefProxy(echteClient.views, {
    open: ({ view }) => { const id = nieuwViewId(); return vang({ soort: 'open', id, view }, { ok: true, view: { id } }); },
    push: ({ view }) => { const id = nieuwViewId(); return vang({ soort: 'push', id, view }, { ok: true, view: { id } }); },
    update: (args) => (isAppView(args.view_id)
      ? vang({ soort: 'update', id: args.view_id, view: args.view }, { ok: true, view: { id: args.view_id } })
      : naarSlack('views', 'update', args)),
    publish: (args) => (args.user_id === userId
      ? vang({ soort: 'home', view: args.view }, { ok: true })
      : naarSlack('views', 'publish', args)),
  });
  const chat = doorgeefProxy(echteClient.chat, {
    postEphemeral: (args) => {
      if (args.user !== userId) return naarSlack('chat', 'postEphemeral', args);
      ookNaarSlack('chat', 'postEphemeral', args);
      return vang({ soort: 'melding', text: args.text, blocks: args.blocks }, { ok: true, message_ts: '0' });
    },
  });

  // appUserId: voor wie publish/postEphemeral wordt opgevangen (dan hoeft index.js niet in de Slack-rij).
  const client = doorgeefProxy(echteClient, { isAppClient: true, appUserId: userId, views, chat });
  return { client, effecten };
}

// true als `client` wat voor `userId` bedoeld is (publish, ephemeral) zelf opvangt; anders gaat het naar Slack.
const vangtOp = (client, userId) => !!client?.isAppClient && client.appUserId === userId;

module.exports = { maakNepClient, nieuwViewId, vangtOp };
