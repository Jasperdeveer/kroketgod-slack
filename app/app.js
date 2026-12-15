// De Tempel: de app-schil. Vijf tabs (Vandaag, Spelen, Het Kanaal, Het Rijk, Ik; spec §1), het belletje rechtsboven
// met het postvak ("Voor uw ogen alleen") als vel, de Home en de vensters van fase 1 als vellen van onderen, de stand
// van De Tempel 2.0, de live stroom, de bewaarde Home voor zonder netwerk, en window.Tempel voor de andere schermen.
// Inloggen staat in aanmelden.js, bewegen in navigatie.js, de installatiehulp in installeren.js en de paden in
// instellingen.js.
// Alles van de server gaat door window.Blokken (die escapet); hier alleen DOM, fetch en effecten.
// Eén plek voor fetch (haal), één voor foutteksten (fout), één voor effecten (pasToe).

'use strict';

(function () {
  // ── Eén tik, één keer: welke idempotentieSleutel een tik krijgt ──
  // Puur, zodat Node hem kan testen (lib/apptik.test.js). sleutelVoor(afdruk) geeft de sleutel voor deze poging van de
  // tik met deze afdruk (pad plus body): dezelfde als de vorige poging nog geen eindantwoord kreeg, anders een nieuwe.
  // na(afdruk, sleutel, antwoord) weegt het antwoord. Onbeslist (geen verbinding, een time-out of 504, of 409
  // nog_bezig): de sleutel blijft, zodat de server een nieuwe poging niet nog eens draait. Een eindantwoord (2xx, een
  // andere 4xx, 500): de sleutel gaat los, de volgende tik is nieuw. Na tien minuten vergeet de server hem, wij ook.
  function maakTikgeheugen(nieuweSleutel, klok = Date.now) {
    const BEWAAR_MS = 10 * 60 * 1000;
    const onzeker = new Map(); // afdruk → { sleutel, tot }
    return {
      sleutelVoor(afdruk) {
        const nu = klok();
        for (const [k, v] of onzeker) if (v.tot <= nu) onzeker.delete(k);
        const eerder = onzeker.get(afdruk);
        return eerder ? eerder.sleutel : nieuweSleutel();
      },
      na(afdruk, sleutel, { status, data } = {}) {
        const onbeslist = status === 0 || status === 504 || (status === 409 && !!data && data.fout === 'nog_bezig');
        if (onbeslist) onzeker.set(afdruk, { sleutel, tot: klok() + BEWAAR_MS });
        else onzeker.delete(afdruk);
        return onbeslist;
      },
    };
  }

  // ── De kopie van de Home voor zonder netwerk ──
  // Puur, zodat Node hem kan testen (lib/apphomekopie.test.js). Eén kopie per toestel, van één lid: zonder bekend lid
  // wordt niets bewaard, een kopie van een ander lid of zonder lid wordt gewist in plaats van getoond, en lees(null)
  // (het lid is nog niet bekend, bijvoorbeeld zonder netwerk bij de start) geeft de kopie met zijn userId, zodat de
  // app hem nakijkt zodra het lid bekend is. Alles loopt op volgorde: het wissen bij uitloggen komt altijd na een
  // bewaaractie die nog liep, dus er blijft niets van het lid achter.
  // Of een kopie getoond mag worden aan `userId` (null: het lid is nog niet bekend; dan voorlopig, en nagekeken).
  const magKopieTonen = (kopie, userId) => !!kopie && !!kopie.userId && (!userId || kopie.userId === userId);

  // lees(wie): wie is een userId, of een functie die hem geeft; die wordt pas ná het lezen gevraagd, zodat een lid
  // dat intussen bekend werd (api/ik antwoordde tijdens het lezen) meetelt.
  function maakHomeKopie(opslag, naam, sleutel) {
    let rij = Promise.resolve();
    const opVolgorde = (stap, anders) => (rij = rij.then(stap).catch(() => anders));
    const wis = () => opslag.delete(naam);
    return {
      bewaar(userId, inhoud) {
        if (!userId) return Promise.resolve(false);
        const tekst = JSON.stringify({ userId, ...inhoud });
        return opVolgorde(async () => {
          await (await opslag.open(naam)).put(sleutel, new Response(tekst, { headers: { 'Content-Type': 'application/json' } }));
          return true;
        }, false);
      },
      lees(wie) {
        return opVolgorde(async () => {
          if (!(await opslag.has(naam))) return null;
          const r = await (await opslag.open(naam)).match(sleutel);
          let kopie = null;
          try { kopie = r ? await r.json() : null; } catch { /* kapot: weg */ }
          if (!magKopieTonen(kopie, typeof wie === 'function' ? wie() : wie)) { await wis(); return null; }
          return kopie;
        }, null);
      },
      vergeet: () => opVolgorde(wis, false),
    };
  }
  // ── Eén lading tegelijk ──
  // Puur, zodat Node hem kan testen (lib/appladen.test.js). maakSamenloop(werk) geeft laad(): loopt werk() al, dan
  // krijgt de aanroeper die lopende belofte, en (met achteraan, de standaard) komt er hoogstens één lading achteraan,
  // zodat wat intussen veranderde toch binnenkomt. Zonder achteraan delen ze alleen de lopende lading. Zo stapelen
  // ladingen niet op de tellers van de server (per minuut 30 voor postvak en acties samen, 30 standen, 10 Homes).
  // laad({ achteraan: false }) deelt voor die ene aanroep alleen de lopende lading (vanzelf verversen).
  function maakSamenloop(werk, { achteraan = true } = {}) {
    let loopt = null;
    let nogEens = false;
    return function laad({ achteraan: erachter = achteraan } = {}) {
      if (loopt) {
        if (erachter) nogEens = true;
        return loopt;
      }
      loopt = (async () => {
        try {
          let uit;
          do {
            nogEens = false;
            uit = await werk();
          } while (nogEens);
          return uit;
        } finally {
          loopt = null;
          nogEens = false;
        }
      })();
      return loopt;
    };
  }

  // ── Een verse Home vóór een actie ──
  // Puur (lib/appladen.test.js). zorg() → Promise<boolean>: true als de laatste goede Home jonger is dan houdbaar, of
  // na een geslaagde nieuwe lading; false als die lading mislukte (geen netwerk, te vaak, een serverfout): dan staat
  // er nog een oude Home, en een actie zou een 403 krijgen. laatste() is het tijdstip van de laatste goede Home (0: nog
  // geen). laad() deelt een lading die al loopt (maakSamenloop zonder achteraan).
  // zorg({ opnieuw: true }) laadt ook een verse Home opnieuw (de server kende hem niet meer: 410, 403 'niet getoond', of
  // de knop stond er niet in) en is alleen true als juist die lading lukte; een oude, nog verse Home telt dan niet.
  function maakHomeZorg({ laatste, laad, houdbaar, klok = Date.now }) {
    const vers = () => {
      const t = laatste();
      return t > 0 && klok() - t < houdbaar;
    };
    return async function zorg({ opnieuw = false } = {}) {
      if (!opnieuw && vers()) return true;
      const voor = laatste();
      try { await laad(); } catch { return false; }
      return opnieuw ? laatste() > voor : vers();
    };
  }

  // ── De Home en de stand samen verversen ──
  // Puur (lib/appladen.test.js). Vandaag tekent de beurt, de deadlines en de weekvijand uit de stand, niet uit de Home:
  // dus ververst de stand mee met de Home. ververs() laadt beide tegelijk (trekken, de verversknop): de stand krijgt
  // hoogstens één lading achteraan, zodat hij vers is. ververs({ deel: true }) (vanzelf verversen) deelt een stand-lading
  // die al loopt, zonder een tweede erachter. Pas als beide binnen zijn (gelukt of niet) en er geen verversing meer
  // loopt: klaar(), één keer. bezig() is true zolang er een loopt.
  function maakVerversing({ laadHome, laadStand, klaar }) {
    let lopend = 0;
    async function ververs({ deel = false } = {}) {
      lopend += 1;
      try {
        await Promise.allSettled([laadHome, () => laadStand({ achteraan: !deel })].map((f) => Promise.resolve().then(f)));
      } finally {
        lopend -= 1;
        if (!lopend) klaar();
      }
    }
    return { ververs, bezig: () => lopend > 0 };
  }
  // Puur (lib/appladen.test.js). Vanzelf verversen (elke minuut, bij het wisselen naar Vandaag, bij terugkomen in de
  // app): mag() zegt of het nu kan (in beeld, op Vandaag, geen vel open, niets bezig), en de Home is minstens na ms oud.
  // Dan de Home én de stand: ververs({ deel: true }), hoogstens één stand-lading per na ms extra.
  function maakVanzelfVerversen({ mag, laatste, na, ververs, klok = Date.now }) {
    return function misschienVerversen() {
      if (!mag() || klok() - laatste() < na) return undefined;
      return ververs({ deel: true });
    };
  }
  // ── Keuzes van de bot (app/blokken.js met de bouwstenen van app/invoer.js) ──
  // Alleen de DOM die ze krijgen, zodat Node ze test met een nep-DOM (lib/appkeuze.test.js).
  // gekozenIn(doos): de waarden die aan staan (aria-pressed), een lid (data-lid) of een optie (data-waarde).
  // actieVan(el, keuze): de actie zoals Slack hem stuurt: de haken van data-actie plus de keuze (Blokken.keuzeUit).
  const gekozenIn = (doos) => [...doos.querySelectorAll('[aria-pressed="true"]')].map((k) => k.dataset.lid ?? k.dataset.waarde);
  const actieVan = (el, keuze) => ({ ...JSON.parse(el.dataset.actie), ...keuze });

  // De plek voor de fout van een block_id: de .kg-veld van zijn veld (een tekstveld met name, of een bouwsteen met
  // data-naam en data-type, nooit een keuze met een actie). Geen plek: null, dan wordt het een toast.
  function foutPlek(wortel, blockId) {
    const veld = [...wortel.querySelectorAll('[name], [data-naam][data-type]:not([data-actie])')]
      .find((x) => String(x.getAttribute('name') ?? x.dataset.naam).startsWith(`${blockId}.`));
    return (veld && veld.closest('.kg-veld')) || null;
  }

  // Een keuze buiten een input-blok (knoppen, lijst of raster met data-actie op de doos): een tik stuurt meteen de
  // actie, zoals de keuzelijst in Slack.
  // vang(ev), in de vangfase van de klik: met een confirm (data-bevestig) vraagt bevestig(tekst) het eerst. Nee houdt de
  //   klik tegen vóór Invoer.koppel de keuze zet: de keuze blijft wat hij was en er gaat niets weg.
  // bijInvoer(ev), na 'invoer' van Invoer.koppel: de kop van de uitklap toont de keuze (Blokken.uitklapKop, als tekst),
  //   één keuze sluit de uitklap en geeft de focus aan zijn kop (anders verdwijnt de focus met de verborgen knop), en
  //   stuur(doos, keuze) verstuurt de keuze in de Slack-vorm. Een keuze in een input-blok heeft geen data-actie: die
  //   gaat mee met Verstuur (verzamelState).
  function maakKeuzeActies({ Blokken, bevestig, stuur }) {
    const keuzeDoos = (el) => {
      const doos = el && el.closest && el.closest('[data-actie]');
      return doos && Blokken.KEUZE.has(doos.dataset.type) && (doos.dataset.scherm || doos.closest('[data-bron]')) ? doos : null;
    };
    const tekstVan = (knop) => (knop.querySelector('.inv-rij-tekst, .inv-naam') || knop).textContent;
    function vang(ev) {
      const knop = ev.target && ev.target.closest && ev.target.closest('.inv-knop');
      const doos = knop && keuzeDoos(knop);
      if (doos && doos.dataset.bevestig && !bevestig(doos.dataset.bevestig)) {
        ev.stopPropagation();
        ev.preventDefault();
      }
    }
    function bijInvoer(ev) {
      const doos = keuzeDoos(ev.target);
      if (!doos) return;
      const keuze = Blokken.keuzeUit(doos.dataset.type, gekozenIn(doos));
      const uitklap = doos.closest('details');
      const kop = uitklap && uitklap.querySelector('summary');
      if (kop && kop.dataset.plaatshouder != null) {
        kop.textContent = Blokken.uitklapKop([...doos.querySelectorAll('[aria-pressed="true"]')].map(tekstVan), kop.dataset.plaatshouder);
      }
      if (keuze.selected_option === null || keuze.selected_user === null) return;
      if (uitklap && !keuze.selected_options && uitklap.hasAttribute('open')) {
        uitklap.removeAttribute('open');
        if (kop) kop.focus();
      }
      stuur(doos, keuze);
    }
    return { vang, bijInvoer };
  }

  if (typeof window === 'undefined') {
    module.exports = {
      maakTikgeheugen, maakHomeKopie, magKopieTonen, maakSamenloop, maakHomeZorg, maakVerversing, maakVanzelfVerversen,
      maakKeuzeActies, actieVan, foutPlek,
    };
    return;
  }

  const I = window.TempelInstellingen;
  const N = window.Navigatie;
  const $ = (id) => document.getElementById(id);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const url = (pad) => new URL(pad, I.server || document.baseURI).href;

  // ── Foutteksten: de enige vertaling van een foutcode naar de stem van de Kroket God ──
  // De codes van de server (met spatie of liggend streepje, dat is hetzelfde), plus een paar van de app zelf.
  const FOUTEN = {
    bezig: 'De frituur is nog met uw vorige verzoek bezig. Een ogenblik geduld.',
    nog_bezig: 'De Kroket God weegt deze tik nog. Een ogenblik geduld, en kijk dan bij Vandaag.',
    te_snel: 'Rustig aan, gelovige. Zelfs de Kroket God tikt niet zo snel. Wacht even.',
    te_vaak: 'U vraagt te veel in te korte tijd. Wacht even, gelovige.',
    te_groot: 'Te zwaar voor de frituurmand. Een foto mag hoogstens 10 MB wegen.',
    te_lang: 'Te veel woorden, gelovige. Een bericht telt hoogstens 4.000 tekens.',
    leeg: 'Een leeg bericht zegt de Kroket God niets.',
    onjuist: 'De Kroket God begreep dit verzoek niet. Ververs de Tempel en probeer het opnieuw.',
    onjuist_verzoek: 'De Kroket God begreep dit verzoek niet. Ververs de Tempel en probeer het opnieuw.',
    geen_json: 'De Kroket God begreep dit verzoek niet. Ververs de Tempel en probeer het opnieuw.',
    geen_slack: 'Koppel Slack om mee te praten. Zolang de Tempel Slack volgt, spreekt u daar via uw eigen naam.',
    opnieuw_koppelen: 'Uw koppeling met Slack is van vóór de foto’s, gelovige. Koppel Slack opnieuw, dan neemt de Kroket God ook uw beelden aan.',
    already_reacted: 'Die reactie had u al gegeven.',
    no_reaction: 'Die reactie stond er al niet meer.',
    message_not_found: 'Dat bericht is er niet meer. Misschien is het weggehaald.',
    niet_van_u: 'Dit bericht is niet van u. Alleen wat u zelf schreef, mag u bewerken of weghalen.',
    niet_getoond: 'Die knop staat niet meer op uw scherm. Trek Vandaag omlaag om te verversen.',
    niet_gevonden: 'Dat is er niet (meer). Misschien is het weggehaald.',
    verlopen: 'Dit is verlopen. De Tempel laadt opnieuw.',
    ongeldige_naam: 'Die emoji kent de Kroket God niet.',
    geen_beeld: 'Dit aanvaardt de Kroket God niet als foto. Alleen jpeg, png, gif of webp.',
    slack: 'Slack gaf geen gehoor. Probeer het zo nog eens.',
    herkomst: 'Dit verzoek kwam niet uit de Tempel zelf. Open de app opnieuw.',
    verboden: 'Dit is verboden terrein.',
    niet_ingelogd: 'Uw sessie is verlopen. Log opnieuw in.',
    onbekend: 'De Kroket God kent deze sleutel niet (meer). Vraag de Opperkroket om een nieuwe uitnodiging.',
    niet_geverifieerd: 'De Kroket God kon uw sleutel niet bevestigen. Probeer het nog eens.',
    intern: 'De frituur hapert. Probeer het zo nog eens.',
    // van de app zelf
    hapert: 'De frituur hapert. Probeer het zo nog eens.',
    foto_onzeker: 'Uw foto deed er te lang over. Kijk eerst of hij in Het Kanaal staat, voor u hem opnieuw stuurt.',
    onderweg: 'Uw verzoek is mogelijk nog onderweg. Kijk eerst bij Vandaag.',
    geen_verbinding: 'Geen verbinding met de Tempel. Probeer het zo nog eens.',
    uitnodiging_verlopen: 'Deze uitnodiging is verlopen of al gebruikt. Vraag de Opperkroket om een nieuwe.',
    te_veel_pogingen: 'Te veel pogingen. Wacht een uur, gelovige.',
    geen_geheim: 'Deze link is niet compleet. Open de link uit uw uitnodiging opnieuw, in zijn geheel.',
    geen_sleutels: 'Dit toestel kent geen passkeys. Gebruik een iPhone met iOS 16 of nieuwer, of een recente Android-telefoon.',
    login_afgebroken: 'U brak het af, of op dit toestel staat nog geen sleutel van de Tempel. Heeft u er nog geen, vraag dan de Opperkroket om een uitnodiging.',
    slack_poort: 'De poort naar Slack klemt. Probeer het zo nog eens.',
    code_verlopen: 'Deze inlogpoging is verlopen. Begin opnieuw.',
    // wat de browser zegt bij een passkey (DOMException.name)
    NotAllowedError: 'Het ritueel werd afgebroken, of het duurde te lang. Probeer het nog eens.',
    AbortError: 'Het ritueel werd afgebroken, of het duurde te lang. Probeer het nog eens.',
    InvalidStateError: 'Dit toestel draagt al een sleutel van u. Log daarmee in met Face ID of uw vingerafdruk.',
    SecurityError: 'Dit is niet het heilige adres van de Tempel. Open de Tempel via zijn eigen link.',
    NotSupportedError: 'Dit toestel kent geen passkeys. Gebruik een iPhone met iOS 16 of nieuwer, of een recente Android-telefoon.',
  };

  // De zin bij een foutcode. Een hele zin van de server (die eindigt op . ! of ?) blijft zoals hij is; een onbekende
  // code zegt een lid niets, dan hapert de frituur (of is er geen verbinding, bij status 0).
  function fout(code, status) {
    const tekst = typeof code === 'string' ? code.trim() : '';
    if (/[.!?]$/.test(tekst)) return tekst;
    const k = tekst.replace(/\s+/g, '_');
    if (k && Object.hasOwn(FOUTEN, k)) return FOUTEN[k];
    return status === 0 ? FOUTEN.geen_verbinding : FOUTEN.hapert;
  }

  // ── Netwerk ──
  // De enige fetch: { status, data }; status 0 als er geen verbinding was. Na I.wachttijd (of de eigen wachttijd van
  // dit verzoek, bijv. een foto) geven we het op: dan status 504 en tijdOp.
  async function haal(pad, { method, body, koppen, wachttijd } = {}) {
    const opties = { method: method || (body === undefined ? 'GET' : 'POST'), headers: { ...koppen }, credentials: I.server ? 'include' : 'same-origin' };
    if (AbortSignal.timeout) opties.signal = AbortSignal.timeout(wachttijd || I.wachttijd);
    if (body instanceof Blob || body instanceof ArrayBuffer || ArrayBuffer.isView(body)) opties.body = body;
    else if (body !== undefined) {
      opties.headers['Content-Type'] = 'application/json';
      opties.body = JSON.stringify(body);
    }
    try {
      const res = await fetch(url(pad), opties);
      const tekst = await res.text();
      let data;
      try { data = JSON.parse(tekst); } catch { data = { fout: tekst }; } // een buitenstaander krijgt kale tekst
      return { status: res.status, data: data ?? {} };
    } catch (err) {
      return err && err.name === 'TimeoutError' ? { status: 504, data: { fout: 'hapert' }, tijdOp: true } : { status: 0, data: {} };
    }
  }

  // Tempel.api: zie het koppelvlak onderaan.
  async function api(pad, opties = {}) {
    const { status, data, tijdOp = false } = await haal(pad, opties);
    zetOffline(status === 0);
    if (status === 401 && pad.startsWith('api/')) uitgelogd();
    const ok = status === 200;
    return { ok, status, data, fout: ok ? null : fout(data.fout, status), tijdOp };
  }

  // Tempel.tik: een actie of /kroketgod, met een idempotentieSleutel uit het tikgeheugen (maakTikgeheugen, bovenaan).
  // De server draait een tik met een bekende sleutel niet nog eens: hij geeft 409 nog_bezig zolang de eerste loopt,
  // en daarna zijn eindantwoord.
  const tikgeheugen = maakTikgeheugen(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
  async function tik(pad, body) {
    const afdruk = `${pad} ${JSON.stringify(body)}`;
    const idempotentieSleutel = tikgeheugen.sleutelVoor(afdruk);
    const r = await api(pad, { body: { ...body, idempotentieSleutel } });
    tikgeheugen.na(afdruk, idempotentieSleutel, r);
    if (r.tijdOp) r.fout = FOUTEN.onderweg;
    if (r.ok) naEffecten(r.data);
    return r;
  }

  // Voor de knoppen en vensters van de Home: de data bij 200, anders null (en de fout is getoond). Een 410 betekent een
  // verlopen scherm: dat gaat dicht en de Home laadt opnieuw. Een tik (api/actie) gaat via tik.
  async function vraag(pad, body, schermId, { eenmalig = false } = {}) {
    const r = eenmalig ? await tik(pad, body) : await api(pad, body === undefined ? {} : { body });
    if (r.ok) return r.data;
    if (r.status === 410) { sluitScherm(schermId); await laadHome(); return null; }
    if (r.status !== 401) toast(r.fout);
    return null;
  }

  // Tegen dubbeltikken: één verzoek tegelijk; knoppen staan dan uit (.bezig in app.css).
  let bezig = false;
  let lopend = Promise.resolve(); // de lopende actie uit doe(); sluitVel wacht erop
  function doe(werk) {
    if (bezig) return undefined;
    bezig = true;
    document.body.classList.add('bezig');
    lopend = (async () => {
      try { await werk(); } catch (err) {
        console.error(err);
        toast(FOUTEN.hapert);
      } finally {
        bezig = false;
        document.body.classList.remove('bezig');
      }
    })();
    return lopend;
  }

  // ── Kleine meldingen ──
  function toast(tekst) {
    if (!tekst) return;
    const lijst = $('toasts');
    if ([...lijst.children].some((t) => t.textContent === tekst)) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = tekst;
    lijst.append(el);
    const weg = () => { el.classList.add('toast--weg'); setTimeout(() => el.remove(), 250); };
    el.addEventListener('click', weg);
    setTimeout(weg, Math.min(8000, 2500 + tekst.length * 45));
  }

  function zetOffline(aan) {
    $('offline').hidden = !aan;
    document.body.classList.toggle('zonder-net', aan);
  }

  // ── Tellers: per tab, het postvak op elk belletje, en kanaal plus postvak samen op het app-icoon ──
  const tellers = { vandaag: 0, spelen: 0, kanaal: 0, rijk: 0, ik: 0, postvak: 0 };
  function zetGetal(el, getal) {
    el.textContent = getal > 99 ? '99+' : String(getal);
    el.hidden = !getal;
  }
  function zetTeller(tab, n) {
    if (!Object.hasOwn(tellers, tab)) return;
    const getal = Math.max(0, Math.floor(Number(n) || 0));
    tellers[tab] = getal;
    const nieuw = getal ? `, ${getal} nieuw` : '';
    if (tab === 'postvak') {
      for (const b of document.querySelectorAll('.bel')) {
        zetGetal(b.querySelector('.teller'), getal);
        b.setAttribute('aria-label', `Voor uw ogen alleen${nieuw}`);
      }
    } else {
      const knop = document.querySelector(`.tabknop[data-tab="${tab}"]`);
      zetGetal(knop.querySelector('.teller'), getal);
      knop.setAttribute('aria-label', `${knop.querySelector('.tabknop-naam').textContent}${nieuw}`);
    }
    const totaal = tellers.kanaal + tellers.postvak;
    if ('setAppBadge' in navigator) (totaal ? navigator.setAppBadge(totaal) : navigator.clearAppBadge()).catch(() => {});
  }

  // ── Wie er is ──
  // De stand (slack of app) komt van de server; ook het inlogscherm leest hem (kg_stand, aanmelden.js), dus die
  // houden we gelijk met wat api/ik zegt.
  let ik = null;
  async function laadIk() {
    const r = await api('api/ik');
    if (r.ok) {
      ik = r.data;
      if (ik && (ik.stand === 'slack' || ik.stand === 'app')) localStorage.setItem('kg_stand', ik.stand);
      kijkKopieNa();
    }
    return r;
  }

  // ── De Home en zijn kopie voor zonder netwerk ──
  // Zodra Vandaag (vandaag.js) er staat, is #home verborgen (ruling R11); toch blijft de Home nodig: de server neemt
  // alleen knoppen aan uit een Home die hij het lid onlangs toonde, en "Ook vandaag" komt eruit. Na elke nieuwe Home
  // (of als hij weggaat): 'tempel:home'.
  let ctx = { namen: {}, emoji: {}, emojiVersie: null }; // uit de laatste Home: namen en werkruimte-emoji
  let laatsteHome = 0;
  // Lukte de Home niet en staat er geen (ook geen kopie), dan [titel, tekst] van de uitlegkaart in #home; Vandaag toont
  // hem zelf, want #home is dan verborgen. null zodra er een Home is.
  let homeFout = null;
  // Het Kanaal hoort het als de namen of de kluis veranderen ('tempel:ctx'). De server stuurt de emoji alleen als wij
  // een andere emojiVersie hebben (of hij ze niet kon ophalen): zonder emoji blijft de kaart die we hebben.
  function zetCtx(nieuw) {
    if (!nieuw || typeof nieuw !== 'object') return;
    const metEmoji = !!nieuw.emoji && typeof nieuw.emoji === 'object';
    ctx = {
      namen: nieuw.namen || {},
      emoji: metEmoji ? nieuw.emoji : ctx.emoji,
      emojiVersie: metEmoji ? nieuw.emojiVersie || null : ctx.emojiVersie,
    };
    document.dispatchEvent(new Event('tempel:ctx'));
  }

  // De kopie (maakHomeKopie hierboven). Bewaart de hele ctx (met de emoji), ook als deze Home ze niet meestuurde; alleen
  // als we weten van wie hij is.
  const homeKopie = 'caches' in window ? maakHomeKopie(caches, I.homeCache, url(I.homeSleutel)) : null;
  let kopieVan = null; // het lid van de getoonde kopie, zolang ik nog niet bekend was
  function bewaarHome(data) {
    if (!homeKopie || !ik) return Promise.resolve(false);
    return homeKopie.bewaar(ik.userId, { ctx, effecten: (data.effecten || []).filter((e) => e.soort === 'home') });
  }
  const wieIk = () => (ik ? ik.userId : null);
  const leesHome = () => (homeKopie ? homeKopie.lees(wieIk) : Promise.resolve(null));
  const vergeetHome = () => (homeKopie ? homeKopie.vergeet() : Promise.resolve(false));

  // Toonden we zonder bekend lid een kopie, dan kijken we die na zodra api/ik antwoordt: van een ander lid gaat hij
  // meteen uit beeld en van het toestel.
  function kijkKopieNa() {
    const van = kopieVan;
    kopieVan = null;
    if (!van || !ik || van === ik.userId) return;
    $('home').innerHTML = '';
    laatsteHomeBlokken = null; // ook de menuschermen van die kopie gaan weg
    menuSchermen.clear();
    N.naarBegin('vandaag');
    ctx = { namen: {}, emoji: {}, emojiVersie: null };
    document.dispatchEvent(new Event('tempel:ctx'));
    document.dispatchEvent(new Event('tempel:home'));
    vergeetHome();
  }

  // Eén Home-lading tegelijk: wie laadt terwijl er een loopt (trekken om te verversen, zorgVoorHome, een 410), krijgt
  // die lading. Niets achteraan: de server laadt hoogstens 10 Homes per minuut.
  const laadHome = maakSamenloop(laadHomeNu, { achteraan: false });
  async function laadHomeNu() {
    const r = await api(ctx.emojiVersie ? `api/home?emojiVersie=${encodeURIComponent(ctx.emojiVersie)}` : 'api/home');
    if (r.ok) {
      laatsteHome = Date.now();
      zetCtx(r.data.ctx);
      zetTeller('postvak', r.data.ongelezen);
      pasToe(r.data.effecten);
      await bewaarHome(r.data);
      return;
    }
    if (r.status === 0) return toonBewaardeHome();
    if (r.status === 401) return;
    toast(r.fout);
    // Kwam er nog geen Home (een serverfout, te vaak), dan de bewaarde kopie; is die er niet, dan geen kroket die
    // eeuwig blijft wachten (app.css, #home:empty) maar uitleg hoe het opnieuw kan.
    await toonBewaardeHome(['Vandaag laat even op zich wachten', 'Trek het scherm omlaag om het opnieuw te proberen.']);
  }

  // Voor een actie uit een eigen scherm (Taak 6) → Promise<boolean>. Is de laatste Home ouder dan I.homeHoudbaar (25
  // minuten) of er nog niet, dan eerst een verse (of de lading die al loopt); true als de Home daarna vers is, false
  // als het laden mislukte (dan is de fout al getoond). Niet via doe(): de actie die erop wacht, houdt dat slot al. De
  // server laadt hoogstens 10 Homes per minuut: roep dit niet in een lus aan. Met { opnieuw: true } altijd een nieuwe
  // lading (actiescherm.js, na een 410 of 403 'niet getoond': hoogstens één keer per tik).
  const zorgVoorHome = maakHomeZorg({ laatste: () => laatsteHome, laad: laadHome, houdbaar: I.homeHoudbaar });

  // ── De stand (De Tempel 2.0, lib/appstand.js) ──
  // Alleen lezen: wat de eigen schermen tonen. Hij laadt na inloggen (samen met de Home), na elke actie die effecten gaf
  // (naEffecten), bij trekken om te verversen en mee met elke Home die vanzelf ververst (maakVerversing, hoogstens één
  // per I.homeVerversen); niet vaker, want de server laadt hoogstens 30 standen per lid per minuut (een eigen teller,
  // los van de 30 tikken voor acties en het postvak). Loopt er al een, dan komt er hoogstens één achteraan; de uitslag en
  // de klap op de eindbaas delen alleen de lopende (laadStand({ achteraan: false })). Na elke nieuwe stand: 'tempel:stand'. Een
  // fout zegt niets als er al een stand is: de schermen houden de vorige. Is er nog geen, dan wordt Tempel.standFout
  // waar en komt er ook 'tempel:stand' (de tabs tonen dan hoe het opnieuw kan, geen lader die eeuwig blijft), tot een
  // lading wel lukt.
  let stand = null;
  let standMislukt = false;
  let standRonde = 0; // uitgelogd() telt op: een stand die daarna nog binnenkomt, is van het vorige lid
  const laadStand = maakSamenloop(async () => {
    const ronde = standRonde;
    const r = await api('api/stand');
    if (ronde !== standRonde) return stand;
    const nieuw = r.ok && r.data && r.data.stand;
    if (nieuw && typeof nieuw === 'object') {
      stand = nieuw;
      standMislukt = false;
      document.dispatchEvent(new Event('tempel:stand'));
    } else if (r.status !== 401 && !stand && !standMislukt) {
      standMislukt = true;
      document.dispatchEvent(new Event('tempel:stand'));
    }
    return stand;
  });
  const naEffecten = (data) => { if (data && Array.isArray(data.effecten) && data.effecten.length) laadStand(); };
  // Trekken om te verversen, de verversknop van Vandaag en vanzelf verversen: de Home en de stand samen. Zolang dat
  // loopt is Tempel.verversing true; daarna één keer 'tempel:ververst' (Vandaag tekent dan één keer, met beide vers).
  const verversing = maakVerversing({
    laadHome: () => doe(laadHome),
    laadStand,
    klaar: () => document.dispatchEvent(new Event('tempel:ververst')),
  });
  const verversAlles = () => verversing.ververs();

  // Staat er een echte Home (of een kopie)? Een uitlegkaart (leeg--tijdelijk) telt niet: die mag een kopie vervangen.
  const heeftHome = () => !!$('home').firstElementChild && !$('home').querySelector(':scope > .leeg--tijdelijk');

  // Zonder netwerk: wat er staat, blijft staan; anders de bewaarde kopie, met de balk "Geen verbinding".
  async function toonBewaardeHome(zonderKopie = ['Geen verbinding met de Tempel', 'Zodra het vet weer stroomt, verschijnt hier uw dag.']) {
    if (heeftHome()) return;
    let kopie = await leesHome();
    // Werd het lid bekend na het lezen (api/ik antwoordde net), dan is kijkKopieNa al geweest: zelf nakijken.
    if (kopie && !magKopieTonen(kopie, wieIk())) { vergeetHome(); kopie = null; }
    if (heeftHome()) return; // intussen kwam de echte Home
    if (kopie) {
      if (!ik) kopieVan = kopie.userId;
      zetCtx(kopie.ctx);
      pasToe(kopie.effecten);
    } else {
      $('home').innerHTML = leeg(...zonderKopie, 'leeg--tijdelijk');
      homeFout = [...zonderKopie];
      document.dispatchEvent(new Event('tempel:home'));
    }
  }

  const misschienVerversen = maakVanzelfVerversen({
    mag: () => !(document.hidden || $('tempel').hidden || N.huidigeTab() !== 'vandaag' || vellen.length || bezig),
    laatste: () => laatsteHome,
    na: I.homeVerversen,
    ververs: verversing.ververs,
  });

  // ── Effecten ──
  // De enige plek die effecten toepast, in de volgorde waarin de handlers ze maakten. Met plek(kaart) komt een nieuwe
  // melding daar in plaats van bovenaan (Het Kanaal zet het antwoord op /kroketgod zo in zijn lijst).
  function pasToe(effecten, { plek } = {}) {
    for (const e of effecten || []) {
      if (e.soort === 'home') teken($('home'), e.view.blocks, 'home');
      else if (e.soort === 'open' || e.soort === 'push') openVel(e.schermId, e.view);
      else if (e.soort === 'update') { const v = vellen.find((x) => x.schermId === e.schermId); if (v) vulVel(v, e.view); }
      else if (e.soort === 'melding') meld(e.text, e.blocks, e.schermId, plek);
      else if (e.soort === 'dicht') sluitScherm(e.schermId);
      else if (e.soort === 'allesDicht') while (vellen.length) verwijderVel(vellen[0]);
    }
  }

  // De bloklaag (tempellaag.js) tekent de blokken van de bot als app-onderdelen; alleen de Home krijgt de profielkaart,
  // de groepen en de menurijen. De Home bewaart zijn blokken: een menurij duwt daaruit een scherm in (duwMenu).
  let laatsteHomeBlokken = null;
  const menuSchermen = new Set(); // geduwde menuschermen; ververst de Home, dan tekenen zij mee
  function teken(el, blocks, schermId) {
    const home = el.id === 'home';
    // De eerste Home komt kaart voor kaart binnen (app.css, .opkomst); een verversing niet, die staat er gewoon.
    const eerste = home && !laatsteHomeBlokken;
    el.innerHTML = window.Tempellaag.tempelNaarHtml(blocks, { ...ctx, schermId, home });
    if (!home) return;
    laatsteHomeBlokken = blocks;
    homeFout = null;
    verversMenus();
    document.dispatchEvent(new Event('tempel:home'));
    if (eerste) {
      el.classList.add('opkomst');
      setTimeout(() => el.classList.remove('opkomst'), 1400);
      $('voetgrap').textContent = grap('voet');
    }
  }

  // Grapjes van de schil (grapjes.js); laadde dat bestand niet, dan gewoon geen grapje.
  const grap = (soort, vorige) => (window.Grapjes ? window.Grapjes.kies(soort, vorige) : '');

  const menuVan = (sleutel) => (laatsteHomeBlokken
    ? window.Tempellaag.menuScherm(laatsteHomeBlokken, sleutel, { ...ctx, schermId: 'home' }) : null);

  // Is het menu uit de nieuwe Home verdwenen, dan houdt het scherm zijn oude lijst (de knoppen erin werken nog).
  function verversMenus() {
    for (const s of [...menuSchermen]) {
      if (!s.isConnected) { menuSchermen.delete(s); continue; }
      const m = menuVan(s._menu);
      if (!m) continue;
      s.querySelector('.navbalk-titel').textContent = m.titel;
      s.querySelector('.menu-inhoud').innerHTML = m.html;
    }
  }

  function duwMenu(sleutel) {
    const m = menuVan(sleutel);
    if (!m) { toast('Dat menu is er niet meer.'); return; }
    const inhoud = document.createElement('div');
    inhoud.className = 'inhoud menu-inhoud';
    inhoud.innerHTML = m.html;
    const s = N.duw({ titel: m.titel, inhoud });
    s._menu = sleutel;
    menuSchermen.add(s);
  }

  const leeg = (titel, tekst, klasse = '') =>
    `<div class="leeg perkament${klasse ? ` ${klasse}` : ''}"><p class="leeg-titel">${esc(titel)}</p><p>${esc(tekst)}</p></div>`;

  // ── Meldingen van de server: een kaart bovenaan tot hij wordt weggetikt; met schermId vervangt hij die kaart (waar
  // hij ook staat, ook in Het Kanaal) op zijn plek. Een nieuwe kaart gaat bovenaan, of naar plek(kaart). ──
  const meldingMet = (sleutel) => [...document.querySelectorAll('.melding')].find((k) => k.dataset.sleutel === sleutel);
  function meld(text, blocks, schermId, plek) {
    const sleutel = schermId || (blocks ? '' : `tekst:${text}`); // dezelfde zin komt er maar één keer
    const oud = sleutel ? meldingMet(sleutel) : null;
    const kaart = oud || document.createElement('section');
    kaart.classList.add('melding');
    kaart.dataset.sleutel = sleutel;
    kaart.innerHTML = '<img class="godicoon" src="icoon-180.png" alt=""><div class="melding-inhoud"></div>'
      + '<button type="button" class="melding-weg" aria-label="Wegtikken">&times;</button>';
    const inhoud = kaart.querySelector('.melding-inhoud');
    if (blocks) teken(inhoud, blocks, schermId || '');
    else inhoud.innerHTML = window.Blokken.mrkdwnNaarHtml(text, ctx);
    if (oud) return;
    if (plek) plek(kaart);
    else $('meldingen').prepend(kaart);
  }

  // Een venster of een melding weg (effect 'dicht', of verlopen).
  function sluitScherm(schermId) {
    if (!schermId) return;
    const v = vellen.find((x) => x.schermId === schermId);
    if (v) verwijderVel(v);
    else meldingMet(schermId)?.remove();
  }

  // ── Vellen (vensters) ──
  // Open vellen, onderste eerst: { schermId, el, view }; schermId null = een eigen vel (Tempel.toonVel).
  let vellen = [];

  // klasse: voor een eigen vel (bijv. vel--bel), vóór het inschuift.
  function openVel(schermId, view, { klasse } = {}) {
    const v = { schermId, el: document.createElement('section') };
    if (klasse) v.el.classList.add(klasse);
    v.el.setAttribute('role', 'dialog');
    v.el.setAttribute('aria-modal', 'true');
    vellen.push(v);
    vulVel(v, view);
    N.toonVel(v.el, { opVeeg: () => sluitVel(v) });
    return v;
  }

  // Kop zoals iOS: de greep, sluiten links, titel, versturen rechts (alleen als de view een submit heeft).
  function vulVel(v, view) {
    v.view = view;
    v.el.innerHTML = '<header class="vel-kop"><div class="vel-greep" aria-hidden="true"></div><div class="vel-balk">'
      + '<button type="button" class="vel-sluit"></button><h2 class="vel-titel"></h2><button type="button" class="vel-verstuur"></button>'
      + '</div></header><div class="vel-inhoud"></div>';
    v.el.querySelector('.vel-sluit').textContent = (view.close && view.close.text) || 'Sluiten';
    v.el.querySelector('.vel-titel').textContent = view.titel || (view.title && (view.title.text ?? view.title)) || '';
    const verstuur = v.el.querySelector('.vel-verstuur');
    verstuur.textContent = (view.submit && view.submit.text) || '';
    verstuur.hidden = !view.submit;
    const inhoud = v.el.querySelector('.vel-inhoud');
    if (view.inhoud instanceof Node) inhoud.append(view.inhoud);
    else teken(inhoud, view.blocks, v.schermId || '');
  }

  // De enige plek waar een vel uit de lijst gaat (sluitVel, sluitScherm, allesDicht, uitloggen): een eigen vel met
  // opDicht (Tempel.toonVel) hoort hier één keer dat het weg is, op welke manier ook.
  function verwijderVel(v) {
    vellen = vellen.filter((x) => x !== v);
    N.weg(v.el);
    const opDicht = v.opDicht;
    v.opDicht = null;
    if (typeof opDicht === 'function') opDicht();
  }

  // Sluiten mag ook tijdens een lopende actie: het vel gaat hier meteen dicht. De server hoort het pas als die actie
  // klaar is (zij houdt het slot, tot 20 s), anders ging view_closed verloren (bijv. de casino-Home). Een 409 kan dan
  // nog door iets anders: nog drie keer, 700 ms ertussen (T7-i). 401/410 zoals overal; andere fouten negeren we.
  async function sluitVel(v) {
    if (!v || !vellen.includes(v)) return;
    verwijderVel(v);
    if (!v.schermId) return;
    while (bezig) await lopend.catch(() => {});
    await doe(async () => {
      const body = { schermId: v.schermId };
      let r = await haal('api/venster/dicht', { body });
      for (let keer = 0; keer < 3 && r.status === 409; keer++) {
        await new Promise((ok) => { setTimeout(ok, 700); });
        r = await haal('api/venster/dicht', { body });
      }
      if (r.status === 401) return uitgelogd();
      if (r.status === 410) { await laadHome(); return undefined; }
      if (r.status === 200) pasToe(r.data.effecten);
      return undefined;
    });
  }

  // Slack's view.state.values uit de invoervelden zonder data-actie: een bouwsteen van invoer.js (knoppen, lijst, raster:
  // wat aan staat; plus en min: het getal; data-naam="<block_id>.<action_id>") of een tekstveld (name). De Slack-vorm
  // maakt Blokken.stateUit.
  function verzamelState(wortel) {
    const velden = [];
    for (const el of wortel.querySelectorAll('[data-type]:not([data-actie])')) {
      const type = el.dataset.type;
      if (el.dataset.naam != null) {
        if (el.dataset.soort === 'getal') velden.push({ naam: el.dataset.naam, type, waarde: el.querySelector('output')?.textContent ?? '' });
        else velden.push({ naam: el.dataset.naam, type, waarden: gekozenIn(el) });
      } else if (el.name) velden.push({ naam: el.name, type, waarde: el.value });
    }
    return window.Blokken.stateUit(velden);
  }

  // Slack laat een leeg verplicht veld niet door, en de handlers rekenen daarop.
  const VERPLICHT = 'Dit veld eist de Kroket God ingevuld.';
  function verplichtLeeg(view, state) {
    const fouten = {};
    for (const b of view.blocks || []) {
      if (!b || b.type !== 'input' || b.optional || !b.element) continue;
      const w = (state[b.block_id] || {})[b.element.action_id] || {};
      const gevuld = (w.value != null && w.value.trim() !== '') || w.selected_option || w.selected_user || (w.selected_options && w.selected_options.length);
      if (!gevuld) fouten[b.block_id] = VERPLICHT;
    }
    return fouten;
  }

  // Elke fout onder het veld van zijn block_id; zonder zo'n veld als toast.
  function toonFouten(v, fouten) {
    for (const [blockId, tekst] of Object.entries(fouten)) {
      const plek = foutPlek(v.el, blockId);
      const p = document.createElement('p');
      p.className = 'kg-fout';
      p.textContent = tekst;
      if (plek) plek.append(p);
      else toast(tekst);
    }
    v.el.querySelector('.kg-fout')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function verstuur(v) {
    v.el.querySelectorAll('.kg-fout').forEach((f) => f.remove());
    const state = verzamelState(v.el.querySelector('.vel-inhoud'));
    const leegVeld = verplichtLeeg(v.view, state);
    if (Object.keys(leegVeld).length) return toonFouten(v, leegVeld);
    const data = await vraag('api/venster', { schermId: v.schermId, state }, v.schermId);
    if (!data) return undefined;
    if (data.fouten) toonFouten(v, data.fouten);
    pasToe(data.effecten);
    naEffecten(data);
    return undefined;
  }

  // Een knop, keuzelijst of groep met data-actie; keuze is wat er gekozen is (Slack-vorm, alleen value).
  async function actie(el, keuze) {
    const wortel = el.closest('.vel-inhoud, .melding-inhoud, #home, #vandaag');
    const state = wortel ? verzamelState(wortel) : {};
    const body = { schermId: el.dataset.scherm, action: actieVan(el, keuze) };
    if (Object.keys(state).length) body.state = state;
    const data = await vraag('api/actie', body, body.schermId, { eenmalig: true });
    if (data) pasToe(data.effecten);
  }

  // Een knop onder een kanaalbericht (data-bron="bericht" data-ts) of in het postvak (data-bron="postvak" data-id):
  // dezelfde actieroute, met { bron, ts | id }. Een 410: het bericht is weg, dus die lijst opnieuw.
  async function bronActie(el, keuze) {
    const plek = el.closest('[data-bron]');
    const body = { bron: plek.dataset.bron, action: actieVan(el, keuze) };
    if (body.bron === 'postvak') body.id = plek.dataset.id;
    else body.ts = plek.dataset.ts;
    const state = verzamelState(plek);
    if (Object.keys(state).length) body.state = state;
    const r = await tik('api/actie', body);
    if (r.ok) pasToe(r.data.effecten);
    else if (r.status !== 401) toast(r.fout);
    // Het postvak toont wat de knop ervan maakte (vervangen of weg). Staat de live stroom open, dan meldt die elke
    // wijziging zelf (en laadt het postvak dan), behalve bij een 410: dat bericht was al weg. Het kanaal hoort het via
    // de stroom.
    if (body.bron === 'postvak' && r.status !== 401 && (!verbonden() || r.status === 410)) laadPostvak();
  }

  // ── Voor uw ogen alleen (het postvak): een vel achter het belletje ──
  // Het postvak laadt alleen als het vel opengaat, of als er iets in verandert terwijl het open is (de live stroom, een
  // knop erin): elke lading telt mee in de teller van 30 per minuut van de server, en markeert alles als gelezen.
  // Dicht staat alleen het getal op het belletje.
  const UUR = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  let bel = null; // het vel, of null
  const belOpen = () => !!bel && vellen.includes(bel);

  // Al open (een push naar het postvak terwijl het vel er staat): de live stroom laadt het al, anders wij.
  function openBel() {
    if (belOpen()) { if (!verbonden()) laadPostvak(); return; }
    const doos = document.createElement('div');
    doos.id = 'postvak';
    doos.className = 'postvak';
    bel = openVel(null, { titel: 'Voor uw ogen alleen', inhoud: doos }, { klasse: 'vel--bel' });
    laadPostvak();
  }

  // Eén lading tegelijk, met hoogstens één achteraan (een knop, de stroom en een push tegelijk worden er zo twee).
  // Mislukt hij en is het vel nog leeg, dan geen kroket die eeuwig draait maar een kaart; staan er al berichten, dan
  // blijven die en zegt een toast wat er misging.
  const laadPostvak = maakSamenloop(laadPostvakNu);
  async function laadPostvakNu() {
    if (!belOpen()) return;
    const v = bel;
    const r = await api('api/postvak');
    if (!r.ok) {
      if (r.status === 401) return;
      const doos = v.el.querySelector('.postvak');
      if (doos.firstElementChild) toast(r.fout);
      else doos.innerHTML = leeg('Het postvak bleef dicht', 'Sluit dit vel en probeer het zo nog eens.');
      return;
    }
    zetTeller('postvak', 0);
    const doos = v.el.querySelector('.postvak');
    const berichten = r.data.berichten || [];
    if (!berichten.length) {
      doos.innerHTML = leeg('De Kroket God zwijgt', 'Wat hij u alleen toevertrouwt, verschijnt hier. Nu is er niets.');
      return;
    }
    doos.innerHTML = berichten.map((b) => {
      const blocks = b.blocks || [{ type: 'section', text: { type: 'mrkdwn', text: b.text } }];
      // De knoppen gaan via de actieroute met { bron: 'postvak', id } (bronActie).
      return `<article class="postvak-item perkament${b.gelezen ? '' : ' postvak-item--nieuw'}" data-bron="postvak" data-id="${esc(b.id)}">`
        + '<header class="postvak-kop"><img class="godicoon" src="icoon-180.png" alt=""><span class="postvak-van">De Kroket God</span>'
        + `${b.gelezen ? '' : '<span class="nieuw">Nieuw</span>'}<time>${esc(new Date(b.tijd).toLocaleString('nl-NL', UUR))}</time></header>`
        + `<div class="postvak-tekst">${window.Tempellaag.tempelNaarHtml(blocks, { ...ctx, schermId: '', home: false })}</div></article>`;
    }).join('');
  }

  // ── Ik ──
  const CHEVRON = '<svg class="rij-door" viewBox="0 0 8 14" aria-hidden="true"><path d="m1.5 1.5 5 5.5-5 5.5"/></svg>';
  const SLEUTEL = '<svg class="rij-icoon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/></svg>';
  const initialen = (naam) => String(naam).trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const datum = (t) => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  // De inhoud van Instellingen (meldingen, Face ID, uitloggen, sleutels) staat in het scherm dat de rij Instellingen op
  // de tab Ik duwt (class ik-instellingen); #ik zelf is de tab (ik-tab.js). Is dat scherm er niet, dan valt er niets te tekenen.
  const instellingenDoos = () => document.querySelector('.ik-instellingen');
  function tekenIk() {
    const doos = instellingenDoos();
    if (!doos) return;
    if (!ik) { doos.innerHTML = leeg('Geen verbinding met de Tempel', 'Zodra het vet weer stroomt, staat hier wie u bent.'); return; }
    const naam = ik.naam || 'Gelovige';
    const sleutels = ik.passkeys.length
      ? ik.passkeys.map((k) => `<li><div class="rij">${SLEUTEL}<span class="rij-tekst"><span>${esc(k.toestel)}</span>`
        + `<small>Gesmeed op ${esc(datum(k.gemaakt))}</small></span></div></li>`).join('')
      : '<li><div class="rij rij--dim">Nog geen sleutel op uw naam.</div></li>';
    const ontkoppel = ik.slackGekoppeld && ik.stand === 'slack';
    doos.innerHTML = `<div class="profiel"><span class="paneerbal paneerbal--groot" aria-hidden="true">${esc(initialen(naam))}</span>`
      + `<div><p class="profiel-naam">${esc(naam)}</p><p class="profiel-sub">Lid van het Heilig Genootschap${ik.stand === 'slack' ? ', ook in Slack' : ''}</p></div></div>`
      + '<h3 class="groep-kop">Uw sleutels</h3>'
      + `<ul class="groep">${sleutels}`
      + '<li><button type="button" class="rij rij--knop" data-doe="sleutel-erbij">Sleutel toevoegen</button></li>'
      + '<li><button type="button" class="rij rij--knop" data-doe="link">Link voor een ander toestel</button></li></ul>'
      + '<p class="groep-voet">Met een sleutel opent de Tempel met Face ID of uw vingerafdruk. Een link werkt zeven dagen, en maar één keer.</p>'
      + '<ul class="groep">'
      + `<li><button type="button" class="rij rij--door" data-doe="meldingen"><span class="rij-tekst">Meldingen</span>${CHEVRON}</button></li>`
      + (window.Installeren.losstaand() ? ''
        : `<li><button type="button" class="rij rij--door" data-doe="installeren"><span class="rij-tekst">Zet De Tempel op uw beginscherm</span>${CHEVRON}</button></li>`)
      + '</ul>'
      + '<ul class="groep">'
      + '<li><button type="button" class="rij rij--knop rij--midden" data-doe="uitloggen">Uitloggen</button></li>'
      + (ontkoppel ? '<li><button type="button" class="rij rij--knop rij--midden rij--gevaar" data-doe="ontkoppel">Ontkoppel Slack</button></li>' : '')
      + '</ul>';
  }

  function duwInstellingen() {
    const inhoud = document.createElement('div');
    inhoud.className = 'ik ik-instellingen';
    N.duw({ titel: 'Instellingen', inhoud });
    tekenIk();
    verversIk();
  }

  // Alleen opnieuw tekenen als er iets veranderde: anders verdwijnt de knop onder een vinger die net tikt.
  async function verversIk() {
    const voor = JSON.stringify(ik);
    const r = await laadIk();
    if (!r.ok) { if (r.status !== 401) toast(r.fout); return; }
    if (JSON.stringify(ik) !== voor) tekenIk();
  }

  async function sleutelErbij() {
    if (await window.Aanmelden.sleutelErbij()) await verversIk();
  }

  // Een link voor een tweede toestel: in een vel, met kopiëren en het deelmenu van het toestel.
  async function maakLink() {
    const r = await api('api/uitnodiging', { body: {} });
    if (!r.ok) { if (r.status !== 401) toast(r.fout); return; }
    const { link } = r.data;
    const inhoud = document.createElement('div');
    inhoud.className = 'linkvel';
    inhoud.innerHTML = '<p>Open deze link op uw andere toestel en smeed daar een sleutel. Hij werkt zeven dagen, en maar één keer.</p>'
      + '<p class="linkvel-waarschuwing">Geef hem aan niemand: wie hem heeft, komt binnen in uw naam.</p>'
      + '<p class="linkvel-link selecteerbaar"></p><div class="knoppen">'
      + '<button type="button" class="knop knop--breed" data-link="kopieer">Kopieer</button>'
      + (navigator.share ? '<button type="button" class="knop knop--hoofd knop--breed" data-link="deel">Deel</button>' : '')
      + '</div>';
    inhoud.querySelector('.linkvel-link').textContent = link;
    inhoud.addEventListener('click', async (ev) => {
      const k = ev.target.closest('[data-link]');
      if (!k) return;
      if (k.dataset.link === 'deel') {
        try { await navigator.share({ title: 'De Tempel', text: 'Uw sleutel voor De Tempel', url: link }); } catch { /* afgebroken */ }
        return;
      }
      try { await navigator.clipboard.writeText(link); toast('Gekopieerd. Bewaar hem goed.'); }
      catch {
        getSelection().selectAllChildren(inhoud.querySelector('.linkvel-link'));
        toast('Kopiëren lukte niet. De link is geselecteerd: kopieer hem zelf.');
      }
    });
    toonVel({ titel: 'Ander toestel', inhoud });
  }

  // Het scherm staat in meldingen.js.
  // Laadde meldingen.js niet, dan zegt de knop dat, en werken uitloggen en de rest gewoon door.
  function duwMeldingen() {
    if (!window.Meldingen) { toast(fout('hapert')); return; }
    duw({ titel: 'Meldingen', inhoud: window.Meldingen.scherm() });
  }

  function duwInstalleren() {
    const inhoud = document.createElement('div');
    inhoud.className = 'inhoud';
    inhoud.append(window.Installeren.hulp());
    duw({ titel: 'Op uw beginscherm', inhoud });
  }

  // De installatiekaart bovenaan Vandaag: alleen in de browser van een telefoon, en na "Later" een poos niet.
  const INSTALLKAART = 'kg_installkaart';
  function tekenInstallkaart() {
    const plek = $('installkaart');
    const t = window.Installeren.toestel();
    const rust = Date.now() - Number(localStorage.getItem(INSTALLKAART) || 0) < I.installKaartRust;
    plek.hidden = t === 'app' || t === 'anders' || rust;
    if (plek.hidden) return;
    plek.innerHTML = '<div class="installkaart perkament"><img class="installkaart-icoon" src="icoon-180.png" alt="">'
      + '<div class="installkaart-tekst"><strong>Zet De Tempel op uw beginscherm</strong>'
      + '<span>Dan opent hij als een echte app, op volle grootte en met Face ID of uw vingerafdruk.</span></div>'
      + '<div class="installkaart-knoppen"><button type="button" class="knop knop--klein" data-doe="install-later">Later</button>'
      + `<button type="button" class="knop knop--hoofd knop--klein" data-doe="install-hoe">${window.Installeren.kanInstalleren() ? 'Installeer' : 'Toon hoe'}</button></div></div>`;
  }

  async function installHoe() {
    if (window.Installeren.kanInstalleren()) {
      if (await window.Installeren.installeer()) $('installkaart').hidden = true;
      return;
    }
    toonVel({ titel: 'Op uw beginscherm', inhoud: window.Installeren.hulp() });
  }

  // ── Uitloggen en ontkoppelen ──
  const ONTKOPPEL_VRAAG = 'Ontkoppel Slack op al uw toestellen? De Kroket God vergeet uw Slack-sleutel; daarna logt u opnieuw in.';

  // Eerst dit toestel afmelden voor de meldingen: daarna is de sessie weg.
  async function uitgaan(pad) {
    await window.Meldingen?.afmelden();
    const r = await api(pad, { body: {} });
    if (r.ok) uitgelogd();
    else if (r.status !== 401) toast(r.fout);
  }

  // Wat in localStorage van één lid is. Niet kg_stand (van de Tempel, niet van het lid) en niet kg_poging (een
  // Slack-login die nog loopt; aanmelden.js wist hem zelf).
  // kg_laatste (de laatste keuze per actie) en kg_uitkomst (de uitkomst in de tegel) zeggen wie u uitdaagde en hoe het
  // afliep: ook die gaan weg, anders ziet een volgend lid op dit toestel ze.
  const VAN_HET_LID = ['kg_tab', INSTALLKAART, 'kg_faceid_vraag', 'kg_emoji_recent', 'kg_laatste', 'kg_uitkomst', 'kg_cmd_recent'];

  // Na uitloggen, ontkoppelen of een 401: niets van dit lid blijft achter op het toestel.
  function uitgelogd() {
    vergeetHome();
    kopieVan = null;
    for (const k of VAN_HET_LID) localStorage.removeItem(k);
    sluitStroom();
    ik = null;
    stand = null;
    standMislukt = false;
    standRonde += 1;
    laatsteHome = 0;
    laatsteHomeBlokken = null;
    homeFout = null;
    menuSchermen.clear();
    for (const t of Object.keys(tellers)) zetTeller(t, 0);
    $('home').innerHTML = '';
    $('vandaag').innerHTML = '';
    $('ik').innerHTML = '';
    $('meldingen').innerHTML = '';
    ctx = { namen: {}, emoji: {}, emojiVersie: null };
    while (vellen.length) verwijderVel(vellen[0]);
    bel = null;
    for (const t of document.querySelectorAll('.tab')) N.naarBegin(t.dataset.tab);
    document.dispatchEvent(new Event('tempel:uit'));
    window.Aanmelden.toon();
  }

  // ── De live stroom ──
  // `postvak` zet de teller op het belletje (en laadt het postvak opnieuw als het vel open is: ook een vervangen of
  // weggehaald bericht komt zo door); `kanaal` en elke (her)verbinding gaan als document-gebeurtenis door naar Het
  // Kanaal (kanaal.js). Op de achtergrond gaat hij dicht.
  let stroom = null;
  const verbonden = () => !!stroom && stroom.readyState === EventSource.OPEN;
  const lees = (ev) => { try { return JSON.parse(ev.data); } catch { return null; } };
  function openStroom() {
    if (stroom || !window.EventSource || document.hidden || $('tempel').hidden || !ik) return;
    stroom = new EventSource(url(I.stroom), { withCredentials: !!I.server });
    stroom.addEventListener('open', () => {
      zetOffline(false);
      document.dispatchEvent(new Event('tempel:verbonden'));
    });
    stroom.addEventListener('postvak', (ev) => {
      const d = lees(ev);
      if (!d) return;
      if (belOpen() && !document.hidden) laadPostvak();
      else zetTeller('postvak', d.ongelezen);
    });
    stroom.addEventListener('kanaal', (ev) => document.dispatchEvent(new CustomEvent('tempel:kanaal', { detail: lees(ev) })));
    stroom.addEventListener('error', () => {
      if (stroom && stroom.readyState === EventSource.CLOSED) stroom = null; // bijv. een 401; de volgende keer opnieuw
    });
  }
  function sluitStroom() {
    if (stroom) stroom.close();
    stroom = null;
  }

  // ── De schil ──
  function toonTempel() {
    const wissel = () => { $('aanmelden').hidden = true; $('tempel').hidden = false; };
    if (!$('aanmelden').hidden) N.metOvergang(wissel);
    else wissel();
  }

  function bijTab(tab) {
    localStorage.setItem('kg_tab', tab);
    document.dispatchEvent(new CustomEvent('tempel:tab', { detail: tab }));
    if (tab === 'ik') { tekenIk(); verversIk(); }
    else if (tab === 'vandaag') misschienVerversen();
  }

  // ── Een tik op een pushmelding ──
  // De service worker opent /app/#scherm of /app/#kanaal/<ts>, of stuurt een open Tempel { soort: 'tempel:scherm',
  // scherm, ts }. N.doelUit maakt er { scherm, ts, bel } van: het Heiligdom wordt Vandaag, het postvak Vandaag met het
  // belletje-vel. Het Kanaal opent dan de draad ('tempel:scherm', detail { scherm, ts, bel }). Is het lid (nog) niet
  // binnen, dan wacht het doel tot binnen().
  let gevraagd = null;
  function naarDoel() {
    const d = gevraagd;
    gevraagd = null;
    if (!d) return;
    if (N.huidigeTab() !== d.scherm) N.kiesTab(d.scherm);
    if (d.bel) N.openBel();
    document.dispatchEvent(new CustomEvent('tempel:scherm', { detail: d }));
  }

  // Binnen: wie er is, de schil, de Home en de stand, en de stroom. Zonder sessie het inlogscherm; zonder netwerk de
  // bewaarde Home.
  async function binnen() {
    const r = await laadIk();
    if (r.status === 401) return;
    if (r.status === 403) { window.Aanmelden.toon(r.fout); return; } // buitenstaander, of de poort is dicht
    toonTempel();
    if (!r.ok && r.status !== 0) toast(r.fout);
    tekenInstallkaart();
    document.dispatchEvent(new Event('tempel:klaar')); // Het Kanaal laadt (ook voor het getal op zijn tab)
    N.kiesTab((gevraagd && gevraagd.scherm) || localStorage.getItem('kg_tab') || 'vandaag');
    naarDoel();
    laadStand(); // niet afwachten: de stroom, de meldingen en Face ID wachten niet op de stand
    await doe(laadHome);
    openStroom();
    window.Meldingen?.synchroniseer();
    if (ik) window.Aanmelden.misschienFaceIdVragen(ik);
  }

  // Weer verbinding: haal opnieuw op wat er staat, maar blijf op dezelfde tab en laat geduwde schermen staan.
  async function weerVerbonden() {
    const r = await laadIk();
    if (r.status === 403) { window.Aanmelden.toon(r.fout); return; }
    if (!r.ok) return; // 401: api() toonde het inlogscherm al; 0: nog steeds geen verbinding
    tekenInstallkaart();
    laadStand(); // niet afwachten, zoals in binnen()
    await doe(laadHome);
    if (N.huidigeTab() === 'ik') tekenIk();
    if (belOpen()) laadPostvak();
    openStroom(); // Het Kanaal haalt bij 'tempel:verbonden' zelf op wat het miste
    window.Aanmelden.misschienFaceIdVragen(ik);
  }

  // ── Tikken ──
  const DOE = {
    terug: () => N.terug(),
    bel: () => N.openBel(),
    'sleutel-erbij': () => doe(sleutelErbij),
    link: () => doe(maakLink),
    instellingen: duwInstellingen,
    meldingen: duwMeldingen,
    installeren: duwInstalleren,
    installeer: () => window.Installeren.installeer(),
    'install-hoe': () => installHoe(),
    'install-later': () => { localStorage.setItem(INSTALLKAART, String(Date.now())); $('installkaart').hidden = true; },
    uitloggen: () => doe(() => uitgaan('api/uitloggen')),
    ververs: () => verversAlles(),
    ontkoppel: () => { if (confirm(ONTKOPPEL_VRAAG)) doe(() => uitgaan('api/ontkoppel')); },
  };

  // Wie op zijn eigen paneerbal tikt, draait de kroket even om.
  let laatsteKroket = null;
  document.addEventListener('click', (ev) => {
    const bal = ev.target.closest('#home .tl-avatar');
    if (!bal) return;
    bal.classList.remove('tl-avatar--draai');
    void bal.offsetWidth; // opnieuw beginnen als hij al draaide
    bal.classList.add('tl-avatar--draai');
    laatsteKroket = grap('kroket', laatsteKroket);
    if (laatsteKroket) toast(laatsteKroket);
  });

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('button');
    if (!t || t.disabled || t.closest('#aanmelden')) return;
    if (t.classList.contains('tabknop')) { N.kiesTab(t.dataset.tab, { tik: true }); return; }
    if (t.dataset.doe && Object.hasOwn(DOE, t.dataset.doe)) { DOE[t.dataset.doe](t); return; }
    const v = vellen.find((x) => x.el.contains(t));
    if (t.classList.contains('vel-sluit')) sluitVel(v);
    else if (t.classList.contains('vel-verstuur')) doe(() => verstuur(v));
    else if (t.classList.contains('melding-weg')) t.closest('.melding').remove();
    else if (t.dataset.menu) duwMenu(t.dataset.menu);
    else if (t.dataset.actie && (t.dataset.scherm || t.closest('[data-bron]'))) {
      if (t.dataset.bevestig && !confirm(t.dataset.bevestig)) return;
      // Een rij uit een keuzemenu (data-keuze) stuurt wat de keuzelijst in Slack zou sturen.
      const keuze = t.dataset.keuze ? JSON.parse(t.dataset.keuze) : {};
      doe(() => (t.dataset.scherm ? actie(t, keuze) : bronActie(t, keuze)));
    }
  });

  // Een keuze buiten een input-blok (blokken.js): de confirm in de vangfase, de actie na 'invoer' (maakKeuzeActies).
  const keuzeActies = maakKeuzeActies({
    Blokken: window.Blokken,
    bevestig: (tekst) => confirm(tekst),
    stuur: (doos, keuze) => doe(() => (doos.dataset.scherm ? actie(doos, keuze) : bronActie(doos, keuze))),
  });
  document.addEventListener('click', keuzeActies.vang, true);
  document.addEventListener('invoer', keuzeActies.bijInvoer);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { sluitStroom(); return; }
    openStroom();
    misschienVerversen();
  });
  setInterval(misschienVerversen, 60_000);
  addEventListener('online', () => { if (!$('tempel').hidden && !$('offline').hidden) weerVerbonden(); });
  document.addEventListener('tempel:binnen', () => binnen());
  document.addEventListener('tempel:installeerbaar', tekenInstallkaart);
  document.addEventListener('tempel:geinstalleerd', () => { $('installkaart').hidden = true; });

  // Het toetsenbord: --toetsenbord is zijn hoogte, zodat vellen en het invoerveld van Het Kanaal erboven blijven.
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const meet = () => document.documentElement.style.setProperty('--toetsenbord', `${Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))}px`);
    vv.addEventListener('resize', meet);
    vv.addEventListener('scroll', meet);
  }

  // ── window.Tempel: het koppelvlak voor de andere schermen (Taak 11, Het Kanaal) ──
  //   Tempel.api(pad, { method, body, koppen, wachttijd }) → Promise<{ ok, status, data, fout }>
  //       pad is relatief aan de app-map, bv. 'api/kanaal/berichten?voor=…'. body: een object gaat als JSON (en maakt
  //       er een POST van), een Blob/ArrayBuffer/Uint8Array gaat zoals hij is. ok is status 200; anders is fout de zin
  //       van de Kroket God bij data.fout (Tempel.fout). Status 0 = geen netwerk: dan staat de balk "Geen verbinding
  //       met de Tempel" er. Een 401 op api/* toont het inlogscherm en wist de bewaarde Home. De aanroeper toont zelf
  //       een fout (bv. met Tempel.toast(r.fout)). wachttijd (ms) vervangt I.wachttijd voor dit ene verzoek (een
  //       foto: I.fotoWachttijd); duurt het langer, dan status 504 met tijdOp: true, en wordt er niets opnieuw geprobeerd.
  //   Tempel.tik(pad, body) → zoals Tempel.api, voor een tik die iets doet (een actie, /kroketgod): met een
  //       idempotentieSleutel, dezelfde bij een nieuwe poging van dezelfde tik zolang er geen eindantwoord kwam (geen
  //       verbinding, een time-out of 504, of 409 nog_bezig). Bij tijdOp
  //       is fout "Uw verzoek is mogelijk nog onderweg. Kijk eerst bij Vandaag." Nooit voor een kanaalbericht.
  //   Tempel.fout(code, status?) → tekst: de enige vertaling van een foutcode (van de server, of een eigen zoals
  //       'geen_verbinding') naar de stem van de Kroket God. Een hele zin van de server blijft zoals hij is.
  //   Tempel.toonVel(view) → { el, inhoud, sluit() }: een vel van onderen. view: { titel, inhoud: Node } of de
  //       Slack-vorm { title: { text }, blocks } (via blokken.js). Omlaag vegen, op de laag tikken of Sluiten sluit hem.
  //       view.opDicht(): volgt één keer zodra het vel weg is, op welke manier ook (ook sluit()).
  //   Tempel.duw({ titel, inhoud: Node, opTerug? }) → het scherm (element), van rechts in de huidige tab, met een
  //       terugknop en terugvegen vanaf de linkerrand. Tempel.terug() haalt het bovenste scherm weer weg.
  //   Tempel.sluitAlleVellen(): elk open vel dicht (een vel van de server hoort het ook), bv. vóór het koppelscherm.
  //   Tempel.toast(tekst): een korte melding onderaan, die vanzelf verdwijnt (of weggetikt wordt).
  //   Tempel.zetTeller(tab, n): het rode getal op een tab ('vandaag', 'spelen', 'kanaal', 'rijk', 'ik'), of met
  //       'postvak' op elk belletje; kanaal plus postvak samen staat ook op het app-icoon (setAppBadge).
  //   Tempel.ik: het laatste antwoord van api/ik ({ userId, naam, passkeys, stand, slackGekoppeld }), of null.
  //   Tempel.stand: de laatst geladen stand van api/stand (lib/appstand.js), of null. Tempel.laadStand() → Promise
  //       (de stand, of null): laadt hem opnieuw; daarna 'tempel:stand'. Gebruik het spaarzaam (zie laadStand).
  //       Tempel.standFout: true als er geen stand is en de laatste lading mislukte (de tabs tonen dan Grapjes.STAND_FOUT).
  //   Tempel.homeBlokken: de blokken van de laatste Home, of null. Tempel.zorgVoorHome() → Promise<boolean>: laadt
  //       de Home opnieuw als de laatste ouder is dan 25 minuten of er nog niet is (of wacht op een lading die al
  //       loopt); true als er daarna een verse Home is, false als het laden mislukte (vóór een actie uit een eigen
  //       scherm: bij false niet versturen, de fout is al getoond). zorgVoorHome({ opnieuw: true }) laadt hem hoe dan
  //       ook opnieuw; true als juist die lading lukte.
  //   Tempel.homeFout: [titel, tekst] als de Home niet lukte en er geen (kopie) staat, anders null (zie 'tempel:home').
  //   Tempel.verversing: true zolang de Home en de stand samen verversen (trekken, de verversknop, vanzelf); daarna
  //       één keer 'tempel:ververst'. Wie uit beide tekent (Vandaag), wacht daarop in plaats van twee keer te tekenen.
  //   Tempel.pasToe(effecten, { plek? }): effecten van de server toepassen (melding, open, update, …); plek(kaart)
  //       zet een nieuwe melding ergens anders dan bovenaan.
  //   Tempel.ctx: { namen, emoji, emojiVersie } uit de laatste Home. Tempel.verbonden: staat de live stroom open?
  // Verder: #kanaal is de container van Het Kanaal, en de live stroom komt als document-gebeurtenissen binnen:
  // 'tempel:kanaal' (detail: { volg }) en 'tempel:verbonden' (na elk (her)verbinden: haal op wat er sindsdien is).
  // En: 'tempel:klaar' (binnen), 'tempel:tab' (detail: de tab), 'tempel:ctx' (nieuwe ctx), 'tempel:stand' (nieuwe
  // stand), 'tempel:home' (nieuwe Home in Tempel.homeBlokken, of weg, of Tempel.homeFout), 'tempel:ververst' (de Home
  // en de stand samen ververst), 'tempel:uit' (uitgelogd).
  function toonVel(view = {}) {
    const v = openVel(null, view);
    if (typeof view.opDicht === 'function') v.opDicht = view.opDicht;
    return { el: v.el, inhoud: v.el.querySelector('.vel-inhoud'), sluit: () => sluitVel(v) };
  }
  const duw = (scherm) => N.duw(scherm);
  // Het bovenste eerst; sluitVel haalt het vel meteen weg, het bericht aan de server volgt vanzelf.
  function sluitAlleVellen() {
    for (const v of [...vellen].reverse()) sluitVel(v);
  }

  window.Tempel = Object.freeze({
    api, tik, fout, toonVel, duw, terug: () => N.terug(), toast, zetTeller, pasToe, sluitAlleVellen, laadStand, zorgVoorHome,
    get ik() { return ik; },
    get ctx() { return ctx; },
    get stand() { return stand; },
    get standFout() { return !stand && standMislukt; },
    get homeBlokken() { return laatsteHomeBlokken; },
    get homeFout() { return homeFout; },
    get verversing() { return verversing.bezig(); },
    get verbonden() { return verbonden(); },
  });

  // ── Start ──
  // Deferred scripts draaien vóór DOMContentLoaded, dus dan staan Aanmelden en de rest er allemaal.
  document.addEventListener('DOMContentLoaded', () => {
    if ('serviceWorker' in navigator && !I.server) navigator.serviceWorker.register(I.serviceWorker, { scope: './' }).catch(() => {});
    N.init({ opTab: bijTab, opBel: openBel });
    $('home').dataset.grap = $('vandaag').dataset.grap = grap('laden');
    // Spelen, Het Rijk en Ik komen helemaal uit de stand: tot die er is een grapje (grapjes.js, toonWacht), elk een
    // ander (drie op een rij, vanaf een willekeurige plek in de lijst). Vandaag wacht met dat van laden.
    const standGrap = window.Grapjes ? window.Grapjes.GRAPJES['stand-laden'] : [];
    const vanaf = Math.floor(Math.random() * standGrap.length);
    ['spelen', 'rijk', 'ik'].forEach((id, i) => { $(id).dataset.grap = standGrap.length ? standGrap[(vanaf + i) % standGrap.length] : ''; });
    if (window.Grapjes) for (const id of ['vandaag', 'spelen', 'rijk', 'ik']) window.Grapjes.toonWacht($(id), 'laden');
    // Trekken om te verversen: de Home en de stand (en op Ik ook wie u bent). Het Kanaal ververst zichzelf.
    for (const tab of ['vandaag', 'spelen', 'rijk', 'ik']) {
      const ververs = tab === 'ik' ? () => Promise.all([verversAlles(), verversIk()]) : verversAlles;
      N.trekOmTeVerversen(document.querySelector(`.tab[data-tab="${tab}"] .scherm`), ververs);
    }
    if (/\/welkom$/.test(location.pathname)) {
      const geheim = location.hash.slice(1);
      if (geheim) {
        history.replaceState(null, '', location.pathname); // het geheim meteen uit de adresbalk en de geschiedenis
        window.Aanmelden.welkom(geheim);
        return;
      }
      // Zonder geheim (later opnieuw geopend, of de link half gekopieerd): gewoon de Tempel, of het inlogscherm.
      history.replaceState(null, '', './');
    }
    if (location.hash) {
      const [scherm, ts] = location.hash.slice(1).split('/');
      gevraagd = N.doelUit(scherm, ts);
      history.replaceState(null, '', location.pathname);
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (ev) => {
        const d = ev.data || {};
        if (d.soort !== 'tempel:scherm') return;
        gevraagd = N.doelUit(d.scherm, d.ts);
        if (!$('tempel').hidden && ik) naarDoel();
      });
    }
    binnen();
  });
}());
