// De Tempel: de installatiehulp (spec §9). Herkent iOS Safari, een andere browser op iOS, de geïnstalleerde app
// (standalone) en Android Chrome, en toont stap voor stap hoe De Tempel op het beginscherm komt. Op Android vangt hij
// het beforeinstallprompt-gebeurtenis, zodat één knop volstaat. Eerlijk over wat een webapp op de iPhone niet kan.
// In de geïnstalleerde app is er niets te helpen: hulp() geeft dan alleen een bevestiging.

'use strict';

(function () {
  const ua = navigator.userAgent;
  const android = /Android/.test(ua);
  // een iPad meldt zich als Mac met een aanraakscherm; de user-agent gaat voor
  const ios = !android && (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const iosSafari = ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const androidChrome = android && /Chrome\//.test(ua) && !/EdgA|OPR|SamsungBrowser|Firefox|; wv\)/.test(ua);
  let uitstel = null; // het beforeinstallprompt-gebeurtenis van Android

  addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    uitstel = ev;
    document.dispatchEvent(new Event('tempel:installeerbaar'));
  });
  addEventListener('appinstalled', () => {
    uitstel = null;
    document.dispatchEvent(new Event('tempel:geinstalleerd'));
  });

  const losstaand = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  // 'app' (geïnstalleerd), 'ios-safari', 'ios-anders', 'android-chrome', 'android-anders' of 'anders' (een computer).
  function toestel() {
    if (losstaand()) return 'app';
    if (ios) return iosSafari ? 'ios-safari' : 'ios-anders';
    if (android) return androidChrome ? 'android-chrome' : 'android-anders';
    return 'anders';
  }

  const DELEN = '<svg class="stap-icoon" viewBox="0 0 24 24" aria-label="de deelknop" role="img"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const PLUS = '<svg class="stap-icoon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
  const MENU = '<svg class="stap-icoon" viewBox="0 0 24 24" aria-label="het menu" role="img"><circle cx="12" cy="5.5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="18.5" r="1.4"/></svg>';

  const STAPPEN = {
    'ios-safari': [
      `Tik op ${DELEN} <b>Deel</b>. Ziet u die knop niet, tik dan eerst op <b>⋯</b> onderaan.`,
      `Kies ${PLUS} <b>Zet op beginscherm</b>. Staat het er niet bij, veeg dan omhoog in de lijst.`,
      'Laat <b>Open als webapp</b> aan staan en tik op <b>Voeg toe</b>.',
      'Open De Tempel voortaan vanaf uw beginscherm.',
    ],
    'ios-anders': [
      `Tik op ${DELEN} <b>Deel</b> en kies <b>Zet op beginscherm</b>.`,
      'Staat het er niet bij, open deze pagina dan in Safari en doe het daar.',
      'Open De Tempel voortaan vanaf uw beginscherm.',
    ],
    'android-chrome': [
      `Tik rechtsboven op ${MENU}.`,
      'Kies <b>App installeren</b> of <b>Toevoegen aan startscherm</b>.',
      'Bevestig met <b>Installeren</b>, en open De Tempel voortaan vanaf uw startscherm.',
    ],
    'android-anders': [
      'Open deze pagina in Chrome.',
      `Tik daar rechtsboven op ${MENU} en kies <b>App installeren</b>.`,
    ],
    anders: [
      'Open De Tempel op uw telefoon, met de link of het adres dat u kreeg.',
      'Zet hem daar op uw beginscherm: de Tempel is gemaakt voor de telefoon.',
    ],
  };

  // De hulp als element: uitleg, de stappen voor dit toestel, en waar dat kan één knop.
  function hulp() {
    const t = toestel();
    const doos = document.createElement('div');
    doos.className = 'installhulp';
    if (t === 'app') {
      doos.innerHTML = '<p class="installhulp-uitleg">De Tempel staat op uw beginscherm. Gezegend zij uw toestel.</p>';
      return doos;
    }
    const knop = t === 'android-chrome' && uitstel
      ? '<button type="button" class="knop knop--hoofd knop--breed" data-doe="installeer">Installeer De Tempel</button>' : '';
    const ijzer = ios
      ? '<ul class="installhulp-grenzen"><li>Meldingen kunnen pas als De Tempel op uw beginscherm staat, met iOS 16.4 of nieuwer.</li>'
        + '<li>Trillen kan een webapp op de iPhone niet. De Kroket God spreekt dus zonder te schudden.</li></ul>'
      : '';
    doos.innerHTML = '<p class="installhulp-uitleg">Op uw beginscherm opent De Tempel als een echte app: op volle grootte, '
      + 'zonder adresbalk, en met Face ID of uw vingerafdruk.</p>'
      + `${knop}<ol class="stappen">${STAPPEN[t].map((s) => `<li>${s}</li>`).join('')}</ol>${ijzer}`;
    return doos;
  }

  // Android: de echte installatievraag van Chrome. true als het lid ja zei.
  async function installeer() {
    if (!uitstel) return false;
    const ev = uitstel;
    uitstel = null;
    ev.prompt();
    const { outcome } = await ev.userChoice;
    return outcome === 'accepted';
  }

  window.Installeren = { toestel, losstaand, hulp, installeer, kanInstalleren: () => !!uitstel };
}());
