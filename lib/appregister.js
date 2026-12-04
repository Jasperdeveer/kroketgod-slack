// Register dat elke app.action en app.view spiegelt, zodat de app-server
// dezelfde handlers kan vinden en aanroepen als Slack.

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

function maakRegister() {
  const actieLijst = [];
  const viewLijst = [];

  function spiegel(app) {
    const origineleAction = app.action.bind(app);
    const origineleView = app.view.bind(app);
    app.action = (constraint, ...listeners) => {
      actieLijst.push({ constraint, listeners });
      return origineleAction(constraint, ...listeners);
    };
    app.view = (constraint, ...listeners) => {
      viewLijst.push({ constraint, listeners });
      return origineleView(constraint, ...listeners);
    };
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

  const aantal = () => ({ acties: actieLijst.length, views: viewLijst.length });

  return { spiegel, acties, views, aantal };
}

module.exports = { maakRegister };
