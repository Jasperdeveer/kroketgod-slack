// De Tempel: pushmeldingen (Taak 12; De Tempel 3, F3). Het scherm onder Ik › Meldingen, en het abonnement van dit toestel.
// Toestemming vraagt de app alleen na een tik op de knop, nooit vanzelf. Op de iPhone werken meldingen alleen in De
// Tempel op het beginscherm (iOS 16.4 of nieuwer); in Safari zelf legt dit scherm dat uit.
// De server: api/push/sleutel, api/push/abonneer, api/push/afmelden en api/push/voorkeur (lib/apppushroutes.js). De
// regels (twaalf soorten, elk aan of uit; hoogstens 8 per dag; niets tussen 22:00 en 08:00) bewaakt de server
// (lib/apppush.js). Per soort een schakelaar met label, één regel uitleg en een voorbeeld; een test houdt de soorten
// gelijk aan die van de server, en de voorbeelden aan wat lib/pushteksten.js echt stuurt.
//   Meldingen.scherm() → Node: het scherm (app.js duwt het).
//   Meldingen.afmelden() → Promise: dit toestel afmelden, bij uitloggen en ontkoppelen (vóór de sessie weg is).
//   Meldingen.synchroniseer() → Promise: na binnenkomen stil het abonnement van dit toestel weer aan de server geven
//       (alleen als het lid al toestemming gaf); met een nieuwe sleutel van de server abonneert het opnieuw.
// In Node (de tests) geeft dit bestand SOORTEN, GROEPEN, VOET, esc en schakelaarsHtml.

'use strict';

(function () {
  // Per soort: label, uitleg en een voorbeeld (de tekst, en de gegevens waarmee de server hem zo maakt).
  const SOORTEN = [
    { soort: 'persoonlijk', label: 'Voor u alleen (postvak, genoemd worden)',
      uitleg: 'Iets in uw postvak, of iemand noemt u in Het Kanaal. De melding zegt alleen dat hij iets voor u heeft.',
      voorbeeld: { tekst: 'De Kroket God heeft iets voor u', gegevens: {} } },
    { soort: 'fluister', label: 'Gefluister',
      uitleg: 'Iemand fluistert u iets toe. Nooit wie en nooit wat: dat leest u alleen in de Tempel.',
      voorbeeld: { tekst: '🤫 Er is u iets toegefluisterd. Alleen voor uw ogen, in de Tempel.', gegevens: {} } },
    { soort: 'eer', label: 'Geëerd',
      uitleg: 'Een medelid eert u: wie, waarvoor, en wat de Raad u gaf.',
      voorbeeld: { tekst: '🏅 Charlie eerde u (+3): “de beste bitterbal van de week”', gegevens: { van: 'Charlie', reden: 'de beste bitterbal van de week', punten: 3 } } },
    { soort: 'aanval', label: 'Belaagd (roof, duel, gele kaart, tribunaal tegen u)',
      uitleg: 'U wordt beroofd, uitgedaagd, voorgedragen of geroepen. Wie anoniem voordroeg, blijft anoniem.',
      voorbeeld: { tekst: '🥷 Bravo kraakte uw frituurkluis en ging er met 4 kroketpunten vandoor. U houdt 24 uur een weerwoord.', gegevens: { dader: 'Bravo', buit: 4 } } },
    { soort: 'troon', label: 'De troon (van de troon gestoten)',
      uitleg: 'Iemand stoot u van de troon.',
      voorbeeld: { tekst: '👑 Delta stootte u van de troon. Het fluweel is nog warm, de kroon niet meer van u.', gegevens: { nieuwe: 'Delta', verloren: 3 } } },
    { soort: 'ingehaald', label: 'Ingehaald op de ranglijst',
      uitleg: 'Een medelid gaat u voorbij op de ranglijst van de week. Staat uit tot u hem aanzet.',
      voorbeeld: { tekst: '📉 Charlie is u voorbij; u staat nu #3.', gegevens: { wie: 'Charlie', plaats: 3 } } },
    { soort: 'titel', label: 'Nieuwe titel of rang',
      uitleg: 'U verovert een titel of bereikt een nieuwe rang.',
      voorbeeld: { tekst: '🎖️ U draagt voortaan de titel Slachter der Weekvijand. De Hoge Frituurraad buigt het hoofd.', gegevens: { titel: 'Slachter der Weekvijand' } } },
    { soort: 'seintje', label: 'Bijna te laat',
      uitleg: 'Iets loopt binnen het uur af en u kunt er nog iets aan doen. Eén keer per zaak.',
      voorbeeld: { tekst: '⏳ Nog 45 min: Het stembord. Wijs aan wie u verdenkt.', gegevens: { titel: 'Het stembord', tekst: 'Wijs aan wie u verdenkt.', minuten: 45 } } },
    { soort: 'moment', label: 'Grote momenten',
      uitleg: 'Een nieuwe of verslagen weekvijand, de Gouden Kroket, de onthulling op donderdag. De onthulling noemt nooit een naam.',
      voorbeeld: { tekst: '🥀 De onthulling is daar. Kom kijken.', gegevens: {} } },
    { soort: 'winst', label: 'Winst',
      uitleg: 'Uw zakgeld, en als u de Frituurloterij of de Vetpot wint.',
      voorbeeld: { tekst: '🎟️ U won de Frituurloterij: 24 kroketpunten!', gegevens: { pot: 24 } } },
    { soort: 'weekvijand', label: 'Terugslag van de weekvijand',
      uitleg: 'De snack van de week neemt wraak op u.',
      voorbeeld: { tekst: '🗡️ De Airfryer-Kroket nam wraak op u: −1 kroketpunt naar zijn buit.', gegevens: { vijand: 'De Airfryer-Kroket' } } },
    { soort: 'munt', label: 'Kroketpunt',
      uitleg: 'Een medelid maakt u kroketpunten over, een overboeking van u telt niet, of uw verbondskas spaart en wint.',
      voorbeeld: { tekst: '🪙 U kreeg 5 kroketpunten van Bravo.', gegevens: { van: 'Bravo', bedrag: 5 } } },
  ];
  const GROEPEN = [
    { titel: 'Over u', soorten: ['persoonlijk', 'fluister', 'eer', 'aanval', 'troon', 'ingehaald', 'titel'] },
    { titel: 'Wat afloopt', soorten: ['seintje'] },
    { titel: 'Het genootschap', soorten: ['moment', 'winst', 'weekvijand', 'munt'] },
  ];
  const VOET = 'Hoogstens 8 meldingen per dag, en nooit tussen 22:00 en 08:00. Wat hij u in de nacht wilde zeggen, staat gewoon in de Tempel; alleen een seintje komt na 08:00 nog, als het dan nog zin heeft.';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

  // De schakelaars, per groep. voorkeuren: { soort: true/false } van de server, of null (dan alles uit en dicht).
  function schakelaarsHtml(voorkeuren) {
    const per = Object.fromEntries(SOORTEN.map((s) => [s.soort, s]));
    return GROEPEN.map((g) => `<h3 class="groep-kop">${esc(g.titel)}</h3><ul class="groep">`
      + g.soorten.map((soort) => {
        const s = per[soort];
        return `<li><label class="rij"><span class="rij-tekst"><span>${esc(s.label)}</span><small>${esc(s.uitleg)}</small>`
          + `<small>${esc(`Zo klinkt het: ${s.voorbeeld.tekst}`)}</small></span>`
          + `<input type="checkbox" class="schakel" data-soort="${esc(soort)}"${voorkeuren && voorkeuren[soort] ? ' checked' : ''}${voorkeuren ? '' : ' disabled'}></label></li>`;
      }).join('')
      + '</ul>').join('');
  }

  // Een belofte van het toestel met een tijdslimiet: de waarde als die op tijd komt, anders de terugval. Een weigering gaat
  // gewoon door. Een toestel dat nooit antwoordt (gezien in de iOS-simulator na "Sta toe") laat zo het scherm niet leeg
  // en de knop niet voor altijd bezet.
  function binnenTijd(belofte, ms, terugval) {
    let klok;
    const wacht = new Promise((r) => { klok = setTimeout(r, ms, terugval); });
    return Promise.race([Promise.resolve(belofte), wacht]).finally(() => clearTimeout(klok));
  }
  const WACHT_MS = 5000; // getSubscription: een antwoord uit het toestel zelf
  const ABONNEER_MS = 20000; // subscribe: het toestel vraagt de pushdienst om een adres

  if (typeof window === 'undefined') {
    module.exports = { SOORTEN, GROEPEN, VOET, esc, schakelaarsHtml, binnenTijd };
    return;
  }

  const T = window.Tempel;
  const uitleg = (titel, tekst) => `<div class="leeg perkament"><p class="leeg-titel">${esc(titel)}</p><p>${esc(tekst)}</p></div>`;

  const kan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iPhoneInBrowser = () => ['ios-safari', 'ios-anders'].includes(window.Installeren.toestel());

  // De registratie van de service worker, of null. Zonder actieve worker hoogstens 5 seconden wachten.
  async function registratie() {
    if (!('serviceWorker' in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    if (reg.active) return reg;
    return Promise.race([navigator.serviceWorker.ready, new Promise((r) => { setTimeout(r, 5000, null); })]);
  }
  async function abonnement() {
    const reg = await registratie();
    return reg ? binnenTijd(reg.pushManager.getSubscription(), WACHT_MS, null) : null;
  }

  function sleutelBytes(b64) {
    const s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  function zelfdeSleutel(buffer, bytes) {
    if (!buffer) return false;
    const a = new Uint8Array(buffer);
    return a.length === bytes.length && a.every((x, i) => x === bytes[i]);
  }

  // Abonneert dit toestel met de sleutel van de server. Een oud abonnement met een andere sleutel gaat eerst weg.
  async function abonneer(reg, sleutel) {
    const opties = { userVisibleOnly: true, applicationServerKey: sleutelBytes(sleutel) };
    const oud = await binnenTijd(reg.pushManager.getSubscription(), WACHT_MS, null);
    if (oud && !zelfdeSleutel(oud.options && oud.options.applicationServerKey, opties.applicationServerKey)) await oud.unsubscribe();
    const sub = await binnenTijd(reg.pushManager.subscribe(opties), ABONNEER_MS, null);
    if (!sub) throw new Error('Het toestel gaf geen pushadres.');
    return sub;
  }

  // ── Het scherm ──
  function scherm() {
    const doos = document.createElement('div');
    doos.id = 'meldingen-instellingen';
    doos.className = 'pushinstellingen';
    doos.addEventListener('click', (ev) => {
      const k = ev.target.closest('[data-melding]');
      if (!k || k.disabled) return;
      if (k.dataset.melding === 'aan') aanzetten(doos);
      else if (k.dataset.melding === 'uit') uitzetten(doos);
    });
    doos.addEventListener('change', (ev) => {
      const s = ev.target.closest('input[data-soort]');
      if (s) zetSoort(s);
    });
    teken(doos);
    return doos;
  }

  async function teken(doos) {
    if (iPhoneInBrowser()) {
      doos.innerHTML = uitleg('Eerst op uw beginscherm', 'Op de iPhone kan de Kroket God u alleen roepen als De Tempel op uw beginscherm staat, met iOS 16.4 of nieuwer. Zet hem daar, open hem vanaf uw beginscherm en kom dan hier terug.')
        + '<ul class="groep"><li><button type="button" class="rij rij--knop rij--midden" data-doe="installeren">Zet De Tempel op uw beginscherm</button></li></ul>';
      return;
    }
    if (!kan()) {
      doos.innerHTML = uitleg('Dit toestel hoort hem niet', 'Deze browser kan geen meldingen ontvangen. Op de iPhone kan het vanaf iOS 16.4, in De Tempel op uw beginscherm; op Android in Chrome.');
      return;
    }
    if (Notification.permission === 'denied') {
      doos.innerHTML = uitleg('U legde hem het zwijgen op', 'Dit toestel weigert de meldingen van De Tempel. Alleen u kunt dat ongedaan maken, in de instellingen van uw toestel:')
        + '<ul class="groep">'
        + '<li><div class="rij"><span class="rij-tekst"><span>iPhone</span><small>Instellingen › Meldingen › De Tempel › Sta meldingen toe</small></span></div></li>'
        + '<li><div class="rij"><span class="rij-tekst"><span>Android</span><small>Houd het icoon van De Tempel ingedrukt › App-info › Meldingen</small></span></div></li>'
        + '<li><div class="rij"><span class="rij-tekst"><span>Computer</span><small>Het slotje naast het adres › Meldingen › Toestaan</small></span></div></li>'
        + '</ul><p class="groep-voet">Kom daarna hier terug.</p>';
      return;
    }
    const sub = Notification.permission === 'granted' ? await abonnement() : null;
    if (!sub) {
      doos.innerHTML = uitleg('Laat u roepen', 'De Kroket God kan u een melding sturen, ook als De Tempel dicht is: als hij iets voor u heeft, als u belaagd of geëerd wordt, als iets bijna afloopt, of als het genootschap iets groots meemaakt. Per soort kiest u zelf.')
        + '<ul class="groep"><li><button type="button" class="rij rij--knop rij--midden" data-melding="aan">Laat de Kroket God u roepen</button></li></ul>'
        + `<p class="groep-voet">${esc(VOET)}</p>`;
      return;
    }
    const r = await T.api('api/push/sleutel');
    const voorkeuren = r.ok ? r.data.voorkeuren : null;
    if (!r.ok && r.status !== 401) T.toast(r.fout);
    doos.innerHTML = schakelaarsHtml(voorkeuren)
      + `<p class="groep-voet">${esc(VOET)}</p>`
      + '<ul class="groep"><li><button type="button" class="rij rij--knop rij--midden rij--gevaar" data-melding="uit">Zet meldingen op dit toestel uit</button></li></ul>';
  }

  let bezig = false;
  async function metRust(werk) {
    if (bezig) return;
    bezig = true;
    try { await werk(); } catch (err) {
      console.error(err);
      T.toast(T.fout('hapert'));
    } finally { bezig = false; }
  }

  // De toestemming meteen in de tik vragen (Safari wil dat), daarna pas de rest.
  function aanzetten(doos) {
    if (bezig || !kan()) return;
    const vraag = Notification.requestPermission();
    metRust(async () => {
      if (await vraag !== 'granted') { await teken(doos); return; }
      const r = await T.api('api/push/sleutel');
      if (!r.ok) { if (r.status !== 401) T.toast(r.fout); return; }
      const reg = await registratie();
      if (!reg) { T.toast('De Tempel is hier niet volledig geladen. Sluit hem en open hem opnieuw.'); return; }
      let sub;
      try { sub = await abonneer(reg, r.data.sleutel); } catch (err) {
        console.error(err);
        T.toast('Uw toestel weigerde de melding aan te zetten. Probeer het later nog eens.');
        return;
      }
      const a = await T.api('api/push/abonneer', { body: sub.toJSON() });
      if (!a.ok) {
        await sub.unsubscribe().catch(() => {});
        if (a.status !== 401) T.toast(a.fout);
        await teken(doos);
        return;
      }
      T.toast('De Kroket God kan u nu roepen.');
      await teken(doos);
    });
  }

  function uitzetten(doos) {
    metRust(async () => {
      await afmelden();
      T.toast('De Kroket God zwijgt op dit toestel.');
      await teken(doos);
    });
  }

  function zetSoort(schakel) {
    const aan = schakel.checked;
    schakel.disabled = true;
    (async () => {
      const r = await T.api('api/push/voorkeur', { body: { soort: schakel.dataset.soort, aan } });
      schakel.disabled = false;
      if (r.ok) return;
      schakel.checked = !aan;
      if (r.status !== 401) T.toast(r.fout);
    })();
  }

  // ── Voor app.js ──
  async function afmelden() {
    if (!kan()) return;
    let sub = null;
    try { sub = await abonnement(); } catch { return; }
    if (!sub) return;
    try { await T.api('api/push/afmelden', { body: { endpoint: sub.endpoint } }); } catch { /* het toestel meldt zich toch af */ }
    try { await sub.unsubscribe(); } catch { /* al weg */ }
  }

  async function synchroniseer() {
    if (!kan() || iPhoneInBrowser() || Notification.permission !== 'granted') return;
    try {
      const reg = await registratie();
      const sub = reg && await binnenTijd(reg.pushManager.getSubscription(), WACHT_MS, null);
      if (!sub) return;
      const r = await T.api('api/push/sleutel');
      if (!r.ok) return;
      const nu = zelfdeSleutel(sub.options && sub.options.applicationServerKey, sleutelBytes(r.data.sleutel)) ? sub : await abonneer(reg, r.data.sleutel);
      await T.api('api/push/abonneer', { body: nu.toJSON() });
    } catch (err) { console.error(err); }
  }

  window.Meldingen = Object.freeze({ scherm, afmelden, synchroniseer });
}());
