// De uitnodiging naar De Tempel bovenaan de Slack-Home: een knop naar de app en de stappen om hem op het beginscherm
// te zetten, voor de iPhone (Safari) en Android (Chrome). Een lid dat de app al gebruikt (een sessie, een
// Slack-koppeling of een passkey: appsessies.heeftApp) ziet hem niet meer. De eigenaar ziet hem altijd, als voorbeeld,
// zolang hij aan staat (instelling tempelUitnodiging). In De Tempel zelf nooit: daar is niets meer te installeren.
// Puur: index.js geeft alles mee.

'use strict';

// Het adres van de app, of null als er geen (bruikbaar) basisadres is.
function tempelAdres(basisUrl) {
  if (typeof basisUrl !== 'string' || !basisUrl) return null;
  let u;
  try { u = new URL(basisUrl); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  return `${u.origin}/app/`;
}

// 'lid' (uitnodiging), 'voorbeeld' (de eigenaar) of null (niets tonen).
function wieZiet({ aan, basisUrl, isEigenaar, heeftApp, inApp }) {
  if (!aan || inApp || !tempelAdres(basisUrl)) return null;
  if (isEigenaar) return 'voorbeeld';
  return heeftApp ? null : 'lid';
}

const IPHONE = [
  '*📱 iPhone* (Safari)',
  '1. Tik op *Open De Tempel*. Opent hij binnen Slack, kies dan *Openen in Safari*.',
  '2. Tik op *Deel* › *Zet op beginscherm* › *Voeg toe*.',
  '3. Open De Tempel vanaf uw beginscherm en tik op *Log in met Slack*.',
].join('\n');

const ANDROID = [
  '*📱 Android* (Chrome)',
  '1. Tik op *Open De Tempel*. Opent hij binnen Slack, kies dan ⋮ › *Openen in Chrome*.',
  '2. Tik rechtsboven op ⋮ › *App installeren*.',
  '3. Open De Tempel vanaf uw startscherm en tik op *Log in met Slack*.',
].join('\n');

// De blokken voor bovenaan de Home, of [] als dit lid ze niet hoort te zien.
function uitnodigingBlokken(opties) {
  const wie = wieZiet(opties);
  if (!wie) return [];
  const blokken = [
    { type: 'section',
      text: { type: 'mrkdwn', text: '*🏛️ De Tempel staat open*\nDe Kroket God heeft een eigen app. Zet hem op uw beginscherm en volg het genootschap voortaan ook vanaf uw telefoon.' },
      accessory: { type: 'button', text: { type: 'plain_text', text: 'Open De Tempel', emoji: true }, url: tempelAdres(opties.basisUrl), action_id: 'tempel_openen', style: 'primary' } },
    // Onder elkaar, niet als twee velden naast elkaar: op een telefoon (waar dit gelezen wordt) wordt dat te krap.
    { type: 'section', text: { type: 'mrkdwn', text: IPHONE } },
    { type: 'section', text: { type: 'mrkdwn', text: ANDROID } },
  ];
  if (wie === 'voorbeeld') {
    blokken.push({ type: 'context', elements: [{ type: 'mrkdwn',
      text: '_Voorbeeld: zo zien leden zonder de app dit blok. Wie de app gebruikt, ziet het niet meer. Uitzetten: dashboard › Instellingen › Uitnodiging voor De Tempel._' }] });
  }
  blokken.push({ type: 'divider' });
  return blokken;
}

module.exports = { tempelAdres, wieZiet, uitnodigingBlokken };
