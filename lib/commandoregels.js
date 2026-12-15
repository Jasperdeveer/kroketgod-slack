// De commandoregels voor De Tempel: alle sjablonen die een lid achter /kroketgod kan typen, voor de commandohulp in
// Het Kanaal (app/commandohulp.js). Dezelfde bronnen als de commando's in de stand (index.js appStand): eerst het
// register (lib/commandoregister.js), dan de help. Maar niet samengevoegd per eerste woord: "troon" én
// "troon uitdagen", "alliantie [naam]" én "alliantie verbreek".
// - een help-regel waarvan het eerste woord al in het register staat, valt weg: het register is de bron
// - de help-vormen @lid en <tekst> worden [naam] en [tekst]: zo is er één sjabloontaal (die van het register)
// - een regel met de fortuincode (het Gefluisterde Voorrecht) valt weg, in het sjabloon of in de uitleg
// - admin zegt of het een beheerregel is (isAdminCommando); de stand (lib/appstand.js) laat die alleen de beheerder zien
// Puur, zodat de test hem zonder Slack draait.

const { isAdminCommando } = require('./commandoregister.js');

function normaliseerGebruik(gebruik) {
  return String(gebruik ?? '')
    .replace(/^\s*\/kroketgod\b/i, '')
    .replace(/@lid\b/g, '[naam]')
    .replace(/<([^>]+)>/g, '[$1]')
    .replace(/\s+/g, ' ')
    .trim();
}

const eersteWoord = (gebruik) => gebruik.split(' ')[0].toLowerCase();

function bouwCommandoRegels({ register, help, fortuinCode } = {}) {
  const code = String(fortuinCode || '').trim().toLowerCase();
  const geheim = (...teksten) => !!code && teksten.some((t) => String(t || '').toLowerCase().includes(code));
  const regels = [];
  const gezien = new Set();
  const uitRegister = new Set();

  const voegToe = (item, bron) => {
    if (!item || typeof item.cmd !== 'string') return;
    const gebruik = normaliseerGebruik(item.cmd);
    const woord = gebruik && eersteWoord(gebruik);
    if (!woord || woord.startsWith('[')) return;
    if (bron === 'help' && uitRegister.has(woord)) return;
    if (gezien.has(gebruik.toLowerCase())) return;
    const uitleg = typeof item.uitleg === 'string' ? item.uitleg : '';
    if (geheim(gebruik, uitleg)) return;
    gezien.add(gebruik.toLowerCase());
    regels.push({ gebruik, uitleg, admin: isAdminCommando(item) });
  };

  const reg = Array.isArray(register) ? register : [];
  for (const item of reg) {
    if (item && typeof item.cmd === 'string' && normaliseerGebruik(item.cmd)) uitRegister.add(eersteWoord(normaliseerGebruik(item.cmd)));
  }
  for (const item of reg) voegToe(item, 'register');
  for (const item of Array.isArray(help) ? help : []) voegToe(item, 'help');
  return regels;
}

module.exports = { normaliseerGebruik, bouwCommandoRegels };
