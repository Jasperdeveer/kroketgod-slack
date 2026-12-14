// De Tempel: bewegen als iOS (spec §9). Alleen de mechaniek, zonder netwerk:
// - tabs die meteen wisselen, zoals de tabbalk van iOS; een View Transition (metOvergang) voor wie hem wil
// - per tab een stapel schermen: duw schuift er een van rechts in, terug haalt hem weg; terugvegen vanaf de linkerrand
// - grote titels die bij scrollen klein worden in de navigatiebalk
// - vellen van onderen die je omlaag wegveegt (aan de kop, of aan de inhoud als die bovenaan staat)
// - trekken om te verversen
// - de terugknop van Android (en van een browser): sluit het bovenste vel, of haalt het bovenste scherm weg
// Het vegen gaat met pointer-events (vinger en muis); de inhoud scrolt verticaal (touch-action: pan-y in app.css), dus
// een horizontale veeg komt hier aan. Animaties met de Web Animations API: de CSP staat geen inline stijl toe, wel
// element.style vanuit script.

'use strict';

(function () {
  // ── Welke tab ──
  // Puur, zodat Node hem kan testen (lib/appnavigatie.test.js). De vijf tabs van De Tempel 2.0 (spec §1), in de
  // volgorde van de tabbalk. De oude namen van vóór 2.0 (een bewaarde kg_tab, een oude link of pushmelding) gaan via
  // TAB_ALIAS: het Heiligdom is nu Vandaag, en het postvak is het belletje op Vandaag.
  const TABS = Object.freeze(['vandaag', 'spelen', 'kanaal', 'rijk', 'ik']);
  const TAB_ALIAS = Object.freeze({ heiligdom: 'vandaag', postvak: 'vandaag' });
  const alias = (naam) => (typeof naam === 'string' && Object.hasOwn(TAB_ALIAS, naam) ? TAB_ALIAS[naam] : naam);

  // bestaat(naam) zegt of er zo'n tab is; een onbekende wordt Vandaag. Alleen een tik van het lid op de tab die al open
  // is, is een herhaling (terug naar het begin, naar boven). Kiest de code een tab (na inloggen, bij het starten), dan
  // wordt hij altijd getekend, ook als hij al de huidige was. vergeet() hoort bij uitloggen: daarna is er geen huidige
  // tab meer.
  function maakTabkeuze(bestaat, standaard = 'vandaag') {
    let huidig = null;
    return {
      huidig: () => huidig,
      kies(gevraagd, { tik = false } = {}) {
        const naam = bestaat(alias(gevraagd)) ? alias(gevraagd) : standaard;
        if (tik && naam === huidig) return { naam, herhaal: true };
        huidig = naam;
        return { naam, herhaal: false };
      },
      vergeet() { huidig = null; },
    };
  }

  // Waar een pushmelding of link heen wil (/app/#scherm of /app/#kanaal/<ts>): { scherm, ts, bel }, of null voor iets
  // onbekends. scherm is een tab; een ts alleen bij Het Kanaal en alleen in de vorm van Slack (dan opent de draad);
  // bel: het postvak-vel gaat open (de oude naam postvak).
  const TS = /^\d{10}\.\d{6}$/;
  function doelUit(scherm, ts) {
    const tab = alias(scherm);
    if (!TABS.includes(tab)) return null;
    return { scherm: tab, ts: tab === 'kanaal' && TS.test(ts || '') ? ts : null, bel: scherm === 'postvak' };
  }
  // ── Geen zoom: knijpen voelt als een website ──
  // De viewport (index.html) en touch-action: manipulation (app.css) zetten zoom al uit; WebKit laat knijpen soms toch
  // toe. Zijn gesture-gebeurtenissen houden we hier tegen. Niet passief, anders telt preventDefault niet.
  function zoomUit(doel) {
    const tegen = (ev) => ev.preventDefault();
    for (const soort of ['gesturestart', 'gesturechange', 'gestureend']) doel.addEventListener(soort, tegen, { passive: false });
  }
  // ── De onderrand van een beginscherm-app ──
  // Puur, voor de tests. iOS 26 en 27 hebben twee toestanden voor een app met doorzichtige statusbalk (gemeten in de
  // simulator, WebKit-bug 301994). Na een verse start is de laag zo hoog als het scherm maar de hoogte van de
  // statusbalk omhoog geschoven (scrollY en visualViewport.offsetTop negatief), en landen tikken zoveel lager:
  // herstel, met scrollTo(0, 0). Daarna (en na herladen of het toetsenbord) stopt de laag die hoogte boven de
  // onderrand; die strook tekent iOS in de kleur van de body, en de thuisbalk valt erin. --onder is dan de ruimte voor
  // de thuisbalk die nog binnen de laag valt: de veilige zone min de strook. In de browser, met het toetsenbord open
  // of een veld in focus meten we niet (null: laat staan wat er is).
  // m: { standalone, schermB, schermH, innerB, innerH, safeOnder, scrollY, vvTop, vvH, veldFocus } → { herstel, onder }
  function onderrand(m) {
    const getal = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!m.standalone || !['schermB', 'schermH', 'innerB', 'innerH', 'safeOnder'].every((k) => getal(m[k]))) return { herstel: false, onder: null };
    const herstel = (getal(m.scrollY) && m.scrollY < 0) || (getal(m.vvTop) && m.vvTop < 0);
    if (m.veldFocus || (getal(m.vvH) && m.vvH > 0 && m.vvH < m.innerH - 80)) return { herstel, onder: null };
    const liggend = m.innerB > m.innerH;
    const hoog = liggend ? Math.min(m.schermB, m.schermH) : Math.max(m.schermB, m.schermH);
    if (!(hoog > 0) || !(m.innerH > 0)) return { herstel, onder: null };
    const strook = Math.max(0, hoog - m.innerH);
    return { herstel, onder: Math.max(0, Math.round(m.safeOnder - strook)) };
  }
  // Opent dit veld het toetsenbord? Dan wijkt de tabbalk (html.typt), zoals in een gewone iPhone-app.
  const TYPT = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', '']);
  // Een veld dat uit de pagina is gehaald, of onder een inert scherm of in een verborgen tab zit, telt niet: dan is het
  // toetsenbord weg, ook als er geen focusout kwam.
  function typtIn(el) {
    if (!el || el.disabled || el.readOnly || el.isConnected === false) return false;
    if (typeof el.closest === 'function' && el.closest('[inert], [hidden]')) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && TYPT.has(String(el.type || '').toLowerCase());
  }

  if (typeof window === 'undefined') { module.exports = { maakTabkeuze, TAB_ALIAS, TABS, doelUit, zoomUit, onderrand, typtIn }; return; }

  zoomUit(document);

  // Het toetsenbord: de tabbalk wijkt zolang er in een tekstveld getypt wordt (ook buiten de geïnstalleerde app).
  const zetTypt = () => document.documentElement.classList.toggle('typt', typtIn(document.activeElement));
  document.addEventListener('focusin', zetTypt);
  document.addEventListener('focusout', () => setTimeout(zetTypt, 60));
  window.visualViewport?.addEventListener('resize', zetTypt); // het toetsenbord gaat dicht
  // Na elke wissel (tab, scherm, vel) opnieuw kijken: een veld dat met focus verdween, geeft geen focusout.
  const herkijkTypen = () => setTimeout(zetTypt, 0);

  // Meet de onderrand bij elke verandering van de laag; zet --onder (de CSS-terugval geldt tot de eerste meting).
  // Een verse start schuift de laag pas na het laden omhoog, dus ook nog even na de start kijken.
  (function volgOnderrand() {
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    if (!standalone) return;
    const peil = document.createElement('div');
    peil.className = 'onderpeil';
    peil.setAttribute('aria-hidden', 'true');
    let herstellen = 0;
    const meet = () => {
      if (!peil.isConnected) { if (!document.body) return; document.body.append(peil); }
      const vv = window.visualViewport;
      const a = document.activeElement;
      const r = onderrand({
        standalone, schermB: screen.width, schermH: screen.height, innerB: innerWidth, innerH: innerHeight,
        safeOnder: parseFloat(getComputedStyle(peil).paddingBottom), scrollY: window.scrollY,
        vvTop: vv ? vv.offsetTop : 0, vvH: vv ? vv.height : innerHeight,
        veldFocus: !!a && a !== document.body && !!a.matches && a.matches('input, textarea, select, [contenteditable="true"]'),
      });
      if (r.onder !== null) document.documentElement.style.setProperty('--onder', `${r.onder}px`);
      if (r.herstel && herstellen < 20) { herstellen += 1; window.scrollTo(0, 0); requestAnimationFrame(meet); }
    };
    const later = () => setTimeout(meet, 350);
    addEventListener('resize', meet);
    addEventListener('scroll', meet, { passive: true });
    addEventListener('orientationchange', later);
    addEventListener('pageshow', () => { herstellen = 0; meet(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { herstellen = 0; meet(); later(); } });
    document.addEventListener('focusout', later);
    window.visualViewport?.addEventListener('resize', meet);
    window.visualViewport?.addEventListener('scroll', meet);
    for (const ms of [0, 250, 800, 2000]) setTimeout(meet, ms);
  })();
  const I = window.TempelInstellingen;
  const $ = (id) => document.getElementById(id);
  const VEER = 'cubic-bezier(.2,.85,.25,1)'; // ongeveer de veer van iOS
  const DUUR = 380;
  const kalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duur = (ms) => (kalm() ? 0 : ms);

  // Speelt een animatie af en laat het element in de eindstand staan.
  function beweeg(el, van, naar, ms = DUUR) {
    el.style.transform = naar;
    if (!el.animate || !ms) return Promise.resolve();
    return el.animate([{ transform: van }, { transform: naar }], { duration: ms, easing: VEER }).finished.catch(() => {});
  }

  // ── Tabs ──
  let opTab = () => {};
  let opBel = () => {};
  const tabEl = (naam) => (naam ? document.querySelector(`.tab[data-tab="${naam}"]`) : null);
  const tabkeuze = maakTabkeuze((naam) => typeof naam === 'string' && !!tabEl(naam));
  // De schermen van een tab, zonder het scherm dat terug() al aan het wegschuiven is.
  const schermen = (naam) => [...(tabEl(naam)?.children || [])].filter((x) => x.classList.contains('scherm') && !x._weg);
  const bovenste = (naam = tabkeuze.huidig()) => schermen(naam).at(-1);

  // Wisselen is meteen, zoals de tabbalk van iOS: geen overgang die een tik later pas klaar is.
  // tik: true alleen vanuit de tabbalk (zie maakTabkeuze); dan is dezelfde tab nog eens kiezen een herhaling.
  function kiesTab(gevraagd, { tik = false } = {}) {
    const { naam, herhaal } = tabkeuze.kies(gevraagd, { tik });
    if (herhaal) {
      // Nog eens op de tab: terug naar het begin, en dan naar boven (zoals iOS).
      if (schermen(naam).length > 1) { while (schermen(naam).length > 2) schermen(naam).at(-2).remove(); terug(); }
      else bovenste()?.querySelector('.rol')?.scrollTo({ top: 0, behavior: kalm() ? 'auto' : 'smooth' });
      return;
    }
    for (const t of document.querySelectorAll('.tab')) t.hidden = t.dataset.tab !== naam;
    for (const k of document.querySelectorAll('.tabknop')) k.setAttribute('aria-selected', String(k.dataset.tab === naam));
    const balk = document.querySelector('.tabbalk');
    if (balk) balk.dataset.tab = naam; // de glazen druppel schuift erheen (app.css)
    opTab(naam);
    volgGeschiedenis();
    herkijkTypen();
  }

  // Een View Transition waar de browser die kent; anders, of als de pagina niet in beeld is, meteen. Een afgebroken
  // overgang (de app gaat naar de achtergrond) is geen fout: de wissel gebeurt toch.
  function metOvergang(wissel) {
    if (!document.startViewTransition || document.hidden || kalm()) { wissel(); return; }
    const vt = document.startViewTransition(wissel);
    for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p?.catch(() => {});
  }

  // ── Grote titels ──
  // Zodra de grote titel onder de balk verdwijnt, komt de kleine titel in de balk, met achtergrond en randje.
  function volgTitel(scherm) {
    const rol = scherm.querySelector('.rol');
    const balk = scherm.querySelector('.navbalk');
    const groot = rol.querySelector('.groot');
    let wacht = false;
    const kijk = () => {
      wacht = false;
      const grens = groot ? groot.offsetTop + groot.offsetHeight - balk.offsetHeight : 0;
      balk.classList.toggle('navbalk--vast', rol.scrollTop > Math.max(0, grens));
    };
    rol.addEventListener('scroll', () => { if (!wacht) { wacht = true; requestAnimationFrame(kijk); } }, { passive: true });
    kijk();
  }

  // ── Stapels ──
  // Een scherm van rechts in de huidige tab. scherm: { titel, inhoud: Node, opTerug?: () => void }. Geeft het element.
  function duw({ titel = '', inhoud, opTerug } = {}) {
    const sectie = tabEl(tabkeuze.huidig());
    const onder = bovenste();
    const nieuw = $('sjabloon-scherm').content.firstElementChild.cloneNode(true);
    nieuw.querySelector('.navbalk-titel').textContent = titel;
    const vorige = onder?.querySelector('.navbalk-titel')?.textContent || '';
    nieuw.querySelector('.terug-naam').textContent = vorige.length <= 14 ? vorige : 'Terug';
    if (inhoud) nieuw.querySelector('.rol').append(inhoud);
    nieuw._opTerug = opTerug;
    sectie.append(nieuw);
    volgTitel(nieuw);
    if (onder) {
      onder.inert = true;
      beweeg(onder, 'translateX(0)', 'translateX(-30%)', duur(DUUR));
    }
    beweeg(nieuw, 'translateX(100%)', 'translateX(0)', duur(DUUR));
    volgGeschiedenis();
    herkijkTypen();
    return nieuw;
  }

  // Het bovenste scherm van de huidige tab weg (niet het eerste). van: waar de veeg hem losliet (px).
  async function terug(van = 0) {
    const lijst = schermen(tabkeuze.huidig());
    if (lijst.length < 2) return;
    const boven = lijst.at(-1);
    const onder = lijst.at(-2);
    const breed = boven.offsetWidth || innerWidth;
    boven._weg = true;
    volgGeschiedenis();
    uitFocus(boven);
    onder.inert = false;
    const ms = duur(Math.max(160, DUUR * (1 - van / breed)));
    await Promise.all([
      beweeg(boven, `translateX(${van}px)`, 'translateX(100%)', ms),
      beweeg(onder, `translateX(${-0.3 * (breed - van)}px)`, 'translateX(0)', ms),
    ]);
    boven.remove();
    onder.style.transform = '';
    herkijkTypen();
    boven._opTerug?.();
  }

  // Terugvegen: een veeg die binnen I.randVeeg px van de linkerrand begint, op een tab met meer dan één scherm.
  function volgRandveeg() {
    let g = null;
    document.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || ev.button > 0 || ev.clientX > I.randVeeg || openVellen().length || $('tempel').hidden) return;
      const lijst = schermen(tabkeuze.huidig());
      if (lijst.length < 2) return;
      g = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, boven: lijst.at(-1), onder: lijst.at(-2), aan: false, dx: 0, v: 0, t: performance.now() };
    });
    document.addEventListener('pointermove', (ev) => {
      if (!g || ev.pointerId !== g.id) return;
      const dx = ev.clientX - g.x0;
      const dy = ev.clientY - g.y0;
      if (!g.aan) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
        if (dx < 8) return;
        g.aan = true;
        document.documentElement.classList.add('veegt');
      }
      const breed = g.boven.offsetWidth;
      const x = Math.max(0, Math.min(breed, dx));
      const nu = performance.now();
      g.v = (x - g.dx) / Math.max(1, nu - g.t);
      g.t = nu;
      g.dx = x;
      g.boven.style.transform = `translateX(${x}px)`;
      g.onder.style.transform = `translateX(${-0.3 * (breed - x)}px)`;
    });
    const einde = (ev) => {
      if (!g || ev.pointerId !== g.id) return;
      const { aan, dx, v, boven, onder } = g;
      g = null;
      if (!aan) return;
      document.documentElement.classList.remove('veegt');
      // Wie veegde, tikte niet: de klik die erna komt, telt niet.
      const slik = (e) => { e.preventDefault(); e.stopPropagation(); };
      addEventListener('click', slik, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', slik, { capture: true }), 0);
      const breed = boven.offsetWidth;
      if (ev.type !== 'pointercancel' && (dx > breed * 0.35 || v > 0.4)) terug(dx);
      else {
        const ms = duur(220);
        beweeg(boven, `translateX(${dx}px)`, 'translateX(0)', ms);
        beweeg(onder, `translateX(${-0.3 * (breed - dx)}px)`, 'translateX(-30%)', ms);
      }
    };
    document.addEventListener('pointerup', einde);
    document.addEventListener('pointercancel', einde);
  }

  // ── Vellen ──
  // toonVel zet het element onderaan in #vellen en laat het inschuiven; opVeeg() volgt als het lid hem wegveegt of op
  // de laag tikt (de app beslist dan, want een venster van de server moet die het sluiten horen). weg() schuift hem uit.
  // De laag en body.vel-open volgen de open vellen (zonder die al wegschuiven, openVellen): gaat het laatste weg, dan
  // vangt de laag vanaf dat moment geen tikken meer (laag--weg) en schuift de Tempel terug; de tabbalk reageert meteen
  // (F5: na Sluiten hing hij eens seconden lang).
  function zetLaag() {
    const open = openVellen().length > 0;
    $('laag').hidden = $('vellen').childElementCount === 0;
    $('laag').classList.toggle('laag--weg', !open);
    $('laag').style.opacity = '';
    document.body.classList.toggle('vel-open', open);
  }

  // Een veld met focus (het toetsenbord) dat weggaat, eerst uit focus: een verwijderd veld geeft geen focusout, en
  // daarop meet volgOnderrand de laag opnieuw (na het toetsenbord landen tikken anders soms lager dan de vinger).
  function uitFocus(el) {
    const a = document.activeElement;
    if (a && a !== document.body && el.contains(a) && typeof a.blur === 'function') a.blur();
  }

  function toonVel(el, { opVeeg } = {}) {
    el.classList.add('vel');
    el._opVeeg = opVeeg || (() => weg(el));
    $('vellen').append(el);
    zetLaag();
    beweeg(el, 'translateY(100%)', 'translateY(0)', duur(DUUR));
    volgVelveeg(el);
    volgGeschiedenis();
    herkijkTypen();
    return el;
  }

  // Het vel gaat meteen uit het spel (inert, niet meer open voor de laag); het element zelf gaat na de animatie weg, en
  // hoogstens even later als die animatie nooit klaarkomt (een gepauzeerde of afgebroken animatie op iOS): nooit een
  // vel of laag die blijft hangen.
  async function weg(el) {
    if (!el.isConnected || el._weg) return;
    el._weg = true;
    volgGeschiedenis();
    const van = el.style.transform || 'translateY(0)';
    uitFocus(el);
    el.inert = true;
    zetLaag();
    const ms = duur(300);
    await Promise.race([beweeg(el, van, 'translateY(100%)', ms), new Promise((ok) => { setTimeout(ok, ms + 250); })]);
    el.remove();
    zetLaag();
    herkijkTypen();
  }

  function volgVelveeg(el) {
    let g = null;
    const start = (y) => { g = { y0: y, dy: 0, v: 0, t: performance.now(), hoog: el.offsetHeight }; el.classList.add('vel--sleept'); };
    const verder = (y) => {
      const dy = Math.max(0, y - g.y0);
      const nu = performance.now();
      g.v = (dy - g.dy) / Math.max(1, nu - g.t);
      g.t = nu;
      g.dy = dy;
      el.style.transform = `translateY(${dy}px)`;
      $('laag').style.opacity = String(Math.max(0, 1 - dy / g.hoog));
    };
    const klaar = (afgebroken) => {
      const { dy, v, hoog } = g;
      g = null;
      el.classList.remove('vel--sleept');
      if (!afgebroken && (dy > hoog * 0.25 || v > 0.5)) { el._opVeeg(); return; }
      $('laag').style.opacity = '';
      beweeg(el, `translateY(${dy}px)`, 'translateY(0)', duur(220));
    };

    // De kop (met de greep): vinger en muis.
    const kop = el.querySelector('.vel-kop');
    let wijzer = null;
    kop.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || ev.button > 0 || ev.target.closest('button')) return;
      wijzer = ev.pointerId;
      kop.setPointerCapture(ev.pointerId);
      start(ev.clientY);
    });
    kop.addEventListener('pointermove', (ev) => { if (g && ev.pointerId === wijzer) verder(ev.clientY); });
    const los = (ev) => { if (g && ev.pointerId === wijzer) { wijzer = null; klaar(ev.type === 'pointercancel'); } };
    kop.addEventListener('pointerup', los);
    kop.addEventListener('pointercancel', los);

    // De inhoud: alleen een vinger, en alleen als hij bovenaan staat en het lid omlaag trekt.
    const inhoud = el.querySelector('.vel-inhoud');
    let y0 = null;
    inhoud.addEventListener('touchstart', (ev) => { y0 = inhoud.scrollTop <= 0 && ev.touches.length === 1 ? ev.touches[0].clientY : null; }, { passive: true });
    inhoud.addEventListener('touchmove', (ev) => {
      if (y0 === null) return;
      const y = ev.touches[0].clientY;
      if (!g) {
        if (y - y0 < 6 || inhoud.scrollTop > 0) { if (y < y0) y0 = null; return; }
        start(y0);
      }
      ev.preventDefault(); // het vel beweegt, de inhoud niet
      verder(y);
    }, { passive: false });
    const touchKlaar = (ev) => { y0 = null; if (g) klaar(ev.type === 'touchcancel'); };
    inhoud.addEventListener('touchend', touchKlaar);
    inhoud.addEventListener('touchcancel', touchKlaar);
  }

  // ── Trekken om te verversen ──
  // ververs() geeft een Promise; zolang die loopt, draait de kroket bovenaan. Op iOS stuitert de lijst zelf (scrollTop
  // wordt negatief); elders schuift alleen het teken mee.
  const DREMPEL = 70;
  function trekOmTeVerversen(scherm, ververs) {
    const rol = scherm.querySelector('.rol');
    const teken = document.createElement('div');
    teken.className = 'trek';
    teken.setAttribute('aria-hidden', 'true');
    teken.innerHTML = '<span class="trek-draai"></span><span class="trek-tekst"></span>';
    let vorigeGrap = null;
    rol.prepend(teken);
    let y0 = null;
    let afstand = 0;
    let bezig = false;
    const toon = () => {
      const stuitert = rol.scrollTop < 0;
      const p = Math.min(1, afstand / DREMPEL);
      teken.style.setProperty('--trek', String(p));
      teken.style.setProperty('--trek-y', `${stuitert ? 0 : Math.min(afstand, DREMPEL)}px`);
      teken.classList.toggle('trek--klaar', p >= 1);
    };
    rol.addEventListener('touchstart', (ev) => {
      y0 = !bezig && rol.scrollTop <= 0 && ev.touches.length === 1 ? ev.touches[0].clientY : null;
      afstand = 0;
    }, { passive: true });
    rol.addEventListener('touchmove', (ev) => {
      if (y0 === null) return;
      afstand = Math.max(-rol.scrollTop, (ev.touches[0].clientY - y0) * 0.6, 0);
      toon();
    }, { passive: true });
    rol.addEventListener('touchend', async () => {
      if (y0 === null) return;
      y0 = null;
      const genoeg = afstand >= DREMPEL;
      afstand = 0;
      teken.style.removeProperty('--trek');
      teken.style.removeProperty('--trek-y');
      teken.classList.remove('trek--klaar');
      if (!genoeg || bezig) return;
      bezig = true;
      // Een grapje onder de kroket zolang hij draait (grapjes.js), nooit twee keer hetzelfde na elkaar.
      vorigeGrap = window.Grapjes ? window.Grapjes.kies('trek', vorigeGrap) : '';
      teken.querySelector('.trek-tekst').textContent = vorigeGrap;
      rol.classList.add('rol--ververst');
      try { await ververs(); } finally {
        bezig = false;
        rol.classList.remove('rol--ververst');
      }
    });
  }

  // ── De terugknop van Android ──
  // Elk open vel en elk geduwd scherm in de huidige tab is één stap in de geschiedenis van de browser (pushState); de
  // terugknop (popstate) sluit dan het bovenste vel of haalt het bovenste scherm weg. Sluit de app zelf iets, dan gaat
  // de geschiedenis even ver terug (history.go), en die popstate negeren we. Niet op iOS: daar is terugvegen aan de
  // rand van ons (volgRandveeg), en in Safari zou dezelfde veeg ook de geschiedenis terug laten gaan.
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let stappen = 0; // onze stappen in de geschiedenis
  let negeer = 0; // popstates die we zelf veroorzaakten
  let gepland = false;
  const openVellen = () => [...$('vellen').children].filter((v) => !v._weg);
  const lagen = () => openVellen().length + Math.max(0, schermen(tabkeuze.huidig()).length - 1);

  // Na elke verandering (samengenomen per taak: een vel dicht en meteen een ander open telt niet).
  function volgGeschiedenis() {
    if (IOS || gepland) return;
    gepland = true;
    queueMicrotask(() => {
      gepland = false;
      const n = lagen();
      while (stappen < n) history.pushState({ tempel: ++stappen }, '');
      if (n < stappen) { negeer += 1; history.go(n - stappen); stappen = n; }
    });
  }

  function volgTerugknop() {
    if (IOS) return;
    addEventListener('popstate', (ev) => {
      if (negeer) { negeer -= 1; return; }
      const doel = Number(ev.state && ev.state.tempel) || 0;
      if (doel >= stappen) { stappen = doel; volgGeschiedenis(); return; } // vooruit: dat kent de Tempel niet
      for (let i = stappen - doel; i > 0; i--) {
        stappen -= 1;
        const vel = openVellen().at(-1);
        if (vel) vel._opVeeg();
        else if (schermen(tabkeuze.huidig()).length > 1) terug();
      }
    });
  }

  // opTab(naam) na elke getekende tab; opBel() opent het postvak-vel (het belletje rechtsboven, app.js).
  function init({ opTab: fn, opBel: bel }) {
    opTab = fn || opTab;
    opBel = bel || opBel;
    for (const t of document.querySelectorAll('.tab')) for (const s of schermen(t.dataset.tab)) volgTitel(s);
    volgRandveeg();
    volgTerugknop();
    $('laag').addEventListener('click', () => {
      const boven = openVellen().at(-1);
      if (boven) boven._opVeeg();
    });
  }

  window.Navigatie = {
    metOvergang,
    init, kiesTab, duw, terug, toonVel, weg, trekOmTeVerversen, doelUit, TAB_ALIAS,
    // Het belletje: "Voor uw ogen alleen" als vel van onderen. Een push of link naar postvak kiest eerst Vandaag.
    openBel: () => opBel(),
    huidigeTab: () => tabkeuze.huidig(),
    bovenste,
    // Bij uitloggen: alleen het eerste scherm blijft, en de huidige tab is vergeten (de volgende kiesTab tekent hem).
    naarBegin(naam) {
      const lijst = schermen(naam);
      for (const s of lijst.slice(1)) s.remove();
      if (lijst[0]) { lijst[0].inert = false; lijst[0].style.transform = ''; }
      if (naam === tabkeuze.huidig()) tabkeuze.vergeet();
      volgGeschiedenis();
    },
  };
}());
