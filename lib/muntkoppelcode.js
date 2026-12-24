// De eenmalige koppelcode van Kroketpunt (KROK). De Tempel zet hem in de knoppen "Zet KROK in Phantom" en "Zet KROK in
// MetaMask" (de stand,
// munt.koppelcode). De pagina app/krok.html opent in de browser van de MetaMask-app, laat het lid een bericht met de code
// ondertekenen en stuurt code, adres en handtekening naar POST /app/munt/koppel (index.js muntKoppelViaMetaMask). Zo
// koppelt een lid zijn wallet zonder kopiëren en plakken: kopiëren werkt in de browser van MetaMask niet.
//
// De code is <nummer>.<vervalt>.<mac>: het munt-nummer van het lid (geen Slack-id), het verlopen in seconden (base 36)
// en een HMAC met het procesgeheim. Geen opslag nodig; na een herstart (nieuw geheim) geeft De Tempel een nieuwe code.
// Een code waarmee een koppeling lukte, onthoudt de kluis tot hij verloopt (gebruik). De handtekening bewijst dat het
// lid de wallet beheert: met alleen de code kan niemand een adres koppelen dat niet van hem is.
'use strict';

const crypto = require('crypto');
const { verifyMessage } = require('ethers');

const GELDIG_MS = 30 * 60_000;
// Houd gelijk met app/krok.js (CODE) en lib/appstand.js (KOPPELCODE).
const CODE = /^\d{1,6}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32}$/;
const ADRES = /^0x[0-9a-fA-F]{40}$/;

const FOUTEN = Object.freeze({
  ongeldig: 'Deze knop klopt niet. Tik in De Tempel opnieuw op de knop op de KROK-kaart.',
  verlopen: 'Deze knop is verlopen. Tik in De Tempel opnieuw op de knop op de KROK-kaart.',
  gebruikt: 'Deze knop is al gebruikt. Tik in De Tempel opnieuw op de knop op de KROK-kaart om een andere wallet te koppelen.',
  handtekening: 'Die handtekening hoort niet bij uw wallet. Tik nog eens op de knop en onderteken in uw wallet-app.',
  toegang: 'U hebt geen toegang meer tot De Tempel. Koppelen kan dan niet.',
});

// De pagina werd na het koppelen opnieuw geladen (wie in MetaMask van netwerk wisselt, komt zo terug), of het lid had
// deze wallet al met de hand gekoppeld.
const AL_GEKOPPELD = 'Deze wallet is al gekoppeld aan uw kroketpunten.';

// Het bericht dat het lid in MetaMask ondertekent. Houd gelijk met app/krok.js (koppelBericht; een test kijkt).
const koppelBericht = (code) => `De Tempel vraagt u deze wallet te koppelen aan uw kroketpunten (KROK). Ondertekenen kost niets.\n\nCode: ${code}`;

function maakKoppelKluis({ geheim, geldigMs = GELDIG_MS, klok = () => Date.now() }) {
  const sleutel = String(geheim || '');
  const gebruikt = new Map(); // code → verloopt (ms)
  const mac = (nummer, vervalt) => crypto.createHmac('sha256', sleutel).update(`munt-koppel:${nummer}.${vervalt}`)
    .digest('base64url').slice(0, 32);

  function geef(nummer) {
    const vervalt = Math.ceil((klok() + geldigMs) / 1000).toString(36);
    return `${nummer}.${vervalt}.${mac(nummer, vervalt)}`;
  }

  function lees(code) {
    if (typeof code !== 'string' || !CODE.test(code)) return { fout: 'ongeldig' };
    const [nummer, vervalt, gegeven] = code.split('.');
    const juist = Buffer.from(mac(nummer, vervalt));
    if (!crypto.timingSafeEqual(juist, Buffer.from(gegeven))) return { fout: 'ongeldig' };
    if (parseInt(vervalt, 36) * 1000 <= klok()) return { fout: 'verlopen' };
    if (gebruikt.has(code)) return { fout: 'gebruikt', nummer: Number(nummer) };
    return { nummer: Number(nummer) };
  }

  function gebruik(code) {
    const nu = klok();
    for (const [c, tot] of gebruikt) if (tot <= nu) gebruikt.delete(c);
    if (typeof code === 'string' && CODE.test(code)) gebruikt.set(code, parseInt(code.split('.')[1], 36) * 1000);
  }

  return { geef, lees, gebruik };
}

// Ondertekende dit adres het koppelbericht met deze code? Elke vreemde invoer is gewoon nee.
function toetsHandtekening(code, adres, handtekening) {
  if (typeof adres !== 'string' || !ADRES.test(adres) || typeof handtekening !== 'string' || !handtekening) return false;
  try { return verifyMessage(koppelBericht(code), handtekening).toLowerCase() === adres.toLowerCase(); } catch { return false; }
}

module.exports = { maakKoppelKluis, koppelBericht, toetsHandtekening, CODE, FOUTEN, AL_GEKOPPELD, GELDIG_MS };
