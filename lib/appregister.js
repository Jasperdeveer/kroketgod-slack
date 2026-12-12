// Register dat elke app.action, app.view, app.command en app.event spiegelt, zodat de app-server (en in
// stand 'app' de LokaleApp en het harnas) dezelfde handlers kan vinden en aanroepen als Slack.

'use strict';

// Zoals Bolt: string exact, RegExp via test.
function past(patroon, waarde) {
  if (patroon instanceof RegExp) return typeof waarde === 'string' && patroon.test(waarde);
  return patroon === waarde;
}

// Constraint is een string/RegExp (voor `hoofdsleutel`) of een object met sleutels die allemaal moeten passen.
function matcht(constraint, hoofdsleutel, waarden) {
  if (typeof constraint === 'string' || constraint instanceof RegExp) {
    return past(constraint, waarden[hoofdsleutel]);
  }
  return Object.keys(constraint).every((k) => past(constraint[k], waarden[k]));
}

// Draait één Bolt-keten: de listeners van één registratie aaneen via `next`. Wie `next` niet aanroept,
// houdt de rest tegen. Een fout komt bij de aanroeper terecht.
async function draaiKeten(listeners, args) {
  const stap = async (i) => { if (i < listeners.length) await listeners[i]({ ...args, next: () => stap(i + 1) }); };
  await stap(0);
}

function maakRegister() {
  const actieLijst = [];
  const viewLijst = [];
  const commandoLijst = [];
  const gebeurtenisLijst = [];

  // Wikkelt een registratiemethode van `app`, als die er is; het origineel blijft registreren.
  function wikkel(app, methode, lijst) {
    if (typeof app[methode] !== 'function') return;
    const origineel = app[methode].bind(app);
    app[methode] = (constraint, ...listeners) => {
      lijst.push({ constraint, listeners });
      return origineel(constraint, ...listeners);
    };
  }

  function spiegel(app) {
    wikkel(app, 'action', actieLijst);
    wikkel(app, 'view', viewLijst);
    wikkel(app, 'command', commandoLijst);
    wikkel(app, 'event', gebeurtenisLijst);
  }

  function acties(actionId, blockId) {
    return actieLijst
      .filter((r) => matcht(r.constraint, 'action_id', { action_id: actionId, block_id: blockId }))
      .map((r) => r.listeners);
  }

  function views(callbackId, type) {
    return viewLijst
      .filter((r) => {
        const c = r.constraint;
        // Zoals Bolt: alleen string/RegExp krijgt impliciet view_submission; een object zonder type matcht beide.
        if (typeof c === 'string' || c instanceof RegExp) {
          return type === 'view_submission' && past(c, callbackId);
        }
        return matcht(c, 'callback_id', { callback_id: callbackId, type });
      })
      .map((r) => r.listeners);
  }

  const commando = (naam) => commandoLijst.filter((r) => past(r.constraint, naam)).map((r) => r.listeners);
  const gebeurtenissen = (naam) => gebeurtenisLijst.filter((r) => past(r.constraint, naam)).map((r) => r.listeners);

  const aantal = () => ({ acties: actieLijst.length, views: viewLijst.length });

  return { spiegel, acties, views, commando, gebeurtenissen, aantal };
}

module.exports = { maakRegister, draaiKeten, past };
