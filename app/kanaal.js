// De Tempel: Het Kanaal (spec §5). Het gedeelde kanaal lezen en erin schrijven, in beide standen.
// - de lijst: 50 berichten per keer, naar boven scrollen laadt ouder (de plek blijft staan); berichten van dezelfde
//   spreker binnen 5 minuten vormen een groep; dagstrepen, en een streep "Nieuw" vanaf laatstGelezen
// - wie er spreekt: de Kroket God als decreet met zijn icoon, een persona met haar naam en icoon (https, een
//   emoji of de kluis; anders een paneerbal), een lid met zijn avatar of een paneerbal; bot-blokken via blokken.js
// - onder een bericht: reacties met een teller (de eigen gemarkeerd), "N antwoorden" opent de draad als vel;
//   lang indrukken geeft snelle reacties, de kiezer, de draad, kopiëren, en bij een eigen bericht bewerken en weghalen
// - live: de stroom van app.js ('tempel:kanaal', 'tempel:verbonden'), bij terugkomen in beeld `sinds`, en zonder
//   stroom elke 5 s vragen, alleen als de app in beeld is; een 410 laadt de lijst opnieuw; alles samengevoegd op ts
// - gelezen: als het nieuwste bericht in beeld komt (getemperd, nooit op de achtergrond)
// - /kroketgod: het antwoord als privéregel "Alleen voor u" in de lijst
// Veilig tekenen (spec §12): innerHTML krijgt alleen uitvoer van opmaak.js of blokken.js; de rest is DOM met
// textContent. Avatars en bestanden alleen via api/…, met een gecontroleerd id. Het invoerveld staat in
// kanaal-invoer.js, de emoji-kiezer in emojikiezer.js.

'use strict';

(function () {
  const T = () => window.Tempel;
  const I = window.TempelInstellingen;
  const O = window.Opmaak;
  const L = window.Tempellaag;
  const E = window.Emojikiezer;
  const K = window.KanaalInvoer;
  const $ = (id) => document.getElementById(id);

  const TS = /^\d{10}\.\d{6}$/;
  const LID_ID = /^[A-Z0-9]{2,32}$/;
  const BESTAND_ID = /^[A-Za-z0-9_-]{1,64}$/;
  const FOTO = /^image\/(jpeg|png|gif|webp)$/i;
  const EMOJI = /^:([a-z0-9_+-]{1,64}(?:::skin-tone-[2-6])?):$/;
  const GROEP_S = 5 * 60;
  const LANG_DRUKKEN = 500;
  const GELEZEN_MS = 1500;
  const SNEL = ['+1', 'joy', 'heart', 'fire', 'pray', 'clap'];

  // ts numeriek vergelijken (seconden, dan microseconden).
  function vergelijk(a, b) {
    const [as, au] = a.split('.').map(Number);
    const [bs, bu] = b.split('.').map(Number);
    return as - bs || au - bu;
  }
  const seconden = (ts) => Number(ts.split('.')[0]);
  const datum = (ts) => new Date(seconden(ts) * 1000);
  const uur = (ts) => datum(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const initialen = (naam) => String(naam).trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const maak = (tag, klasse, tekst) => {
    const el = document.createElement(tag);
    if (klasse) el.className = klasse;
    if (tekst != null) el.textContent = tekst;
    return el;
  };

  // ── Toestand ──
  let geladen = false;
  let laden = null; // de lopende eerste lading
  const berichten = new Map(); // ts → bericht (Slack-vorm) in de hoofdlijst
  let meer = false;
  let ouderLaden = false;
  let volg = null;
  let laatstGelezen = null; // bij het laden: waar de streep "Nieuw" komt
  let gelezenTot = null; // wat de server al als gelezen kent (schuift op)
  let botUserId = null;
  let leden = []; // [{ id, naam, avatar, bot }] voor @ en de namen
  let namen = {};
  let eersteBlik = true; // de eerste keer in beeld: naar de streep of onderaan
  let draad = null; // { ts, vel, lijst, berichten, invoer }
  let dom = null;
  let invoer = null;
  let laatsteMenu = 0;
  let plakt = true; // stond het lid onderaan (bij de laatste scroll)?

  const ik = () => T().ik?.userId || null;
  const isBot = (m) => !!(m.bot_id || m.bot_profile || m.subtype === 'bot_message') || (!!m.user && m.user === botUserId);
  const eigen = (m) => !!m.user && m.user === ik() && !isBot(m);
  const weg = (m) => m.subtype === 'tombstone';
  const zichtbaar = () => !document.hidden && !$('tempel').hidden && !$('tab-kanaal').hidden;
  const draadOpen = () => !!draad && draad.vel.el.isConnected;
  const ctx = () => ({ namen, emoji: T().ctx.emoji || {}, ik: ik() });

  // ── De schil van het scherm (één keer) ──
  function bouw() {
    if (dom) return dom;
    const scherm = document.querySelector('#tab-kanaal > .scherm');
    const rol = scherm.querySelector('.rol');
    const wortel = $('kanaal');
    wortel.textContent = '';
    const kop = maak('div', 'kanaal-kop');
    const lijst = maak('div', 'kanaal-lijst');
    lijst.setAttribute('role', 'log');
    lijst.setAttribute('aria-label', 'Berichten in Het Kanaal');
    wortel.append(kop, lijst);
    const pil = maak('button', 'naar-onder', '');
    pil.type = 'button';
    pil.hidden = true;
    invoer = K.maak({
      leden: () => leden, opGeplaatst: ({ bewerkt }) => { if (!bewerkt) naarOnder(); haalSinds(); },
      opCommando: (effecten) => toonAntwoord(effecten, lijst), opGrootte: meetInvoer,
    });
    scherm.append(pil, invoer.el);
    dom = { scherm, rol, wortel, kop, lijst, pil };
    rol.addEventListener('scroll', () => {
      if (rol.scrollTop < 500) laadOuder();
      plakt = bijOnder();
      if (plakt) pil.hidden = true;
      kijkNieuwste();
    }, { passive: true });
    // Groeit de lijst onderaan (een foto die laadt, een bord dat bijwerkt) terwijl het lid onderaan stond: blijf daar.
    new ResizeObserver(() => { if (plakt && zichtbaar()) naarOnder(); }).observe(lijst);
    pil.addEventListener('click', () => naarOnder(true));
    volgDrukken(lijst, rol);
    lijst.addEventListener('click', klik);
    new ResizeObserver(meetInvoer).observe(invoer.el);
    return dom;
  }

  // De hoogte van de invoerbalk als --invoer-h, zodat de lijst erboven eindigt (CSSOM, geen inline stijl).
  function meetInvoer() {
    if (!dom) return;
    const onder = bijOnder();
    dom.scherm.style.setProperty('--invoer-h', `${invoer.el.offsetHeight}px`);
    if (onder) naarOnder();
  }

  function zegKop(tekst) {
    dom.kop.textContent = '';
    if (tekst) dom.kop.append(maak('p', 'kanaal-kop-tekst', tekst));
  }
  function werkKopBij() {
    if (ouderLaden) zegKop('Oudere berichten worden opgedolven…');
    else if (meer) zegKop('');
    else if (berichten.size) zegKop('Hier begint de geschiedenis van Het Kanaal.');
    else zegKop('Het Kanaal zwijgt nog. Spreek als eerste.');
  }

  // ── Wie er spreekt ──
  function spreker(m) {
    if (isBot(m)) {
      const i = m.icons || {};
      const icoon = i.emoji || i.image_64 || i.image_48 || i.image_72 || i.image_36 || null;
      const naam = String(m.username || m.bot_profile?.name || '');
      if (icoon) return { soort: 'persona', sleutel: `persona:${naam}:${icoon}`, naam: naam || 'Een gezant', icoon };
      return { soort: 'god', sleutel: 'god', naam: 'De Kroket God' };
    }
    const naam = Object.hasOwn(namen, m.user) ? namen[m.user] : 'Een gelovige';
    return { soort: 'lid', sleutel: `lid:${m.user}`, id: m.user, naam };
  }

  function paneerbal(naam) {
    const s = maak('span', 'paneerbal avatar', initialen(naam));
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  function plaatje(src, klasse, terugval) {
    const img = maak('img', klasse);
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => img.replaceWith(terugval()), { once: true });
    return img;
  }

  function avatarVan(s) {
    if (s.soort === 'god') return plaatje('icoon-180.png', 'godicoon avatar', () => paneerbal('Kroket God'));
    if (s.soort === 'persona') {
      const e = EMOJI.exec(s.icoon);
      if (e) {
        const teken = O.emojiTeken(e[1]);
        if (teken) { const el = maak('span', 'avatar avatar--emoji', teken); el.setAttribute('aria-hidden', 'true'); return el; }
        const naam = e[1].replace(/::skin-tone-[2-6]$/, ''); // een eigen emoji: uit de kluis
        const src = O.beeldUrl(E.ctxVoor(naam).emoji[naam]);
        return src ? plaatje(src, 'avatar avatar--beeld', () => paneerbal(s.naam)) : paneerbal(s.naam);
      }
      const src = O.beeldUrl(s.icoon);
      return src ? plaatje(src, 'avatar avatar--beeld', () => paneerbal(s.naam)) : paneerbal(s.naam);
    }
    const lid = leden.find((l) => l.id === s.id);
    if (lid && lid.avatar && LID_ID.test(s.id)) return plaatje(`api/avatar/${s.id}`, 'avatar avatar--beeld', () => paneerbal(s.naam));
    return paneerbal(s.naam);
  }

  // ── Een bericht tekenen ──
  function inhoud(m, wortel) {
    const c = ctx();
    if (weg(m)) {
      wortel.append(maak('p', 'bericht-weg', 'Dit bericht is weggehaald.'));
      return;
    }
    const blocks = Array.isArray(m.blocks) ? m.blocks.filter(Boolean) : [];
    // rich_text is de opmaak van Slack zelf voor wat een lid typte: daarvoor is de tekst er.
    const rijk = blocks.some((b) => b.type === 'rich_text');
    const overig = blocks.filter((b) => b.type !== 'rich_text');
    const systeem = /^(channel_|group_)(join|leave|topic|purpose|name)$/.test(m.subtype || '') || m.subtype === 'pinned_item';
    if (m.text && (rijk || !overig.length)) {
      const t = maak('div', `bericht-tekst kg-tekst${systeem ? ' bericht-tekst--systeem' : ''}`);
      // Alleen de tekst van de Kroket God krijgt de tekstlaag (balken, kopjes); wat leden typen blijft zoals het is.
      t.innerHTML = O.opmaak(m.text, spreker(m).soort === 'god' ? { ...c, sier: true } : c);
      if (m.edited) t.append(' ', maak('span', 'bericht-bewerkt', '(bewerkt)'));
      wortel.append(t);
    }
    if (overig.length) {
      // De knoppen hierin gaan via de actieroute met { bron: 'bericht', ts } (app.js).
      const b = maak('div', 'bericht-blokken');
      b.dataset.bron = 'bericht';
      b.dataset.ts = m.ts;
      b.innerHTML = L.tempelNaarHtml(overig, { ...c, schermId: '', home: false });
      wortel.append(b);
    }
    for (const f of Array.isArray(m.files) ? m.files : []) {
      if (!f || !BESTAND_ID.test(String(f.id))) continue;
      const pad = `api/bestand/${f.id}`;
      const naam = String(f.name || 'bestand');
      if (FOTO.test(String(f.mimetype || ''))) {
        const knop = maak('button', 'foto-knop');
        knop.type = 'button';
        knop.dataset.foto = pad;
        knop.dataset.naam = naam;
        knop.setAttribute('aria-label', `Foto ${naam} groot bekijken`);
        const img = maak('img', 'kanaal-foto');
        img.src = pad;
        img.alt = naam;
        img.loading = 'lazy';
        img.decoding = 'async';
        knop.append(img);
        wortel.append(knop);
      } else {
        // Al het andere (de mp3's van de bot, …) als tegel om te downloaden; de server stuurt het als bijlage.
        const a = maak('a', 'bestand');
        a.href = pad;
        a.download = naam;
        a.rel = 'noopener';
        a.append(maak('span', 'bestand-icoon', '📎'), maak('span', 'bestand-naam', naam));
        if (Number.isFinite(f.size) && f.size > 0) a.append(maak('span', 'bestand-maat', grootte(f.size)));
        wortel.append(a);
      }
    }
  }

  function grootte(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  }

  function reacties(m) {
    const lijst = Array.isArray(m.reactions) ? m.reactions.filter((r) => r && typeof r.name === 'string' && r.count > 0) : [];
    if (!lijst.length || weg(m)) return null;
    const mag = K.magPraten();
    const rij = maak('div', 'reacties');
    for (const r of lijst) {
      E.zieKluis(r.name);
      const van = Array.isArray(r.users) && r.users.includes(ik());
      const k = maak(mag ? 'button' : 'span', `reactie${van ? ' reactie--eigen' : ''}`);
      if (mag) { k.type = 'button'; k.setAttribute('aria-pressed', String(van)); }
      k.dataset.naam = r.name;
      k.setAttribute('aria-label', `${r.name.replace(/_/g, ' ')}: ${r.count}`);
      k.append(E.element(r.name, 'reactie-emoji'), maak('span', 'reactie-aantal', String(r.count)));
      rij.append(k);
    }
    if (mag) {
      const plus = $('sjabloon-reactie-plus').content.firstElementChild.cloneNode(true);
      rij.append(plus);
    }
    return rij;
  }

  function tekenBericht(m, { inDraad = false } = {}) {
    const s = spreker(m);
    const art = maak('article', `bericht bericht--${s.soort}`);
    if (eigen(m)) art.classList.add('bericht--eigen');
    if (weg(m)) art.classList.add('bericht--weg');
    if (typeof m.text === 'string' && ik() && m.text.includes(`<@${ik()}>`) && !eigen(m)) art.classList.add('bericht--noemt-mij');
    art.dataset.ts = m.ts;
    art._m = m;
    art._sleutel = s.sleutel;

    const zij = maak('div', 'bericht-zij');
    zij.append(avatarVan(s));
    zij.append(maak('time', 'bericht-uur-zij', uur(m.ts)));
    const hoofd = maak('div', 'bericht-hoofd');
    const kop = maak('header', 'bericht-kop');
    kop.append(maak('span', 'bericht-naam', s.naam));
    if (m.alleenApp) kop.append(maak('span', 'label', 'alleen in de app'));
    if (m.subtype === 'thread_broadcast' && !inDraad) kop.append(maak('span', 'label label--zacht', 'uit een draad'));
    const tijd = maak('time', 'bericht-uur', uur(m.ts));
    tijd.dateTime = datum(m.ts).toISOString();
    kop.append(tijd);
    const lijf = maak('div', `bericht-lijf${s.soort === 'god' ? ' decreet' : ''}`);
    inhoud(m, lijf);
    hoofd.append(kop, lijf);
    const r = reacties(m);
    if (r) hoofd.append(r);
    const n = Number(m.reply_count) || 0;
    if (!inDraad && n > 0) {
      const d = maak('button', 'draadknop', `${n} ${n === 1 ? 'antwoord' : 'antwoorden'}`);
      d.type = 'button';
      if (m.latest_reply && TS.test(m.latest_reply)) d.append(maak('span', 'draadknop-tijd', `laatste om ${uur(m.latest_reply)}`));
      hoofd.append(d);
    }
    art.append(zij, hoofd);
    return art;
  }

  // ── Volgorde, groepen en strepen ──
  function dagNaam(ts) {
    const d = datum(ts);
    const vandaag = new Date();
    const gisteren = new Date(Date.now() - 864e5);
    const zelfde = (a, b) => a.toDateString() === b.toDateString();
    if (zelfde(d, vandaag)) return 'Vandaag';
    if (zelfde(d, gisteren)) return 'Gisteren';
    return d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== vandaag.getFullYear() && { year: 'numeric' }) });
  }

  function ordenen(lijst, { streep = true } = {}) {
    lijst.querySelectorAll(':scope > .streep').forEach((x) => x.remove());
    let vorige = null;
    let vorigeDag = null;
    let gezet = !streep || !laatstGelezen;
    for (const art of [...lijst.children]) {
      const ts = art.dataset.ts;
      const dag = datum(ts).toDateString();
      if (dag !== vorigeDag) {
        const s = maak('div', 'streep dagstreep');
        s.append(maak('span', null, dagNaam(ts)));
        art.before(s);
        vorigeDag = dag;
        vorige = null;
      }
      const prive = art.classList.contains('bericht--prive');
      if (!gezet && !prive && vergelijk(ts, laatstGelezen) > 0 && !eigen(art._m)) {
        const s = maak('div', 'streep ongelezen-streep');
        s.append(maak('span', null, 'Nieuw'));
        art.before(s);
        gezet = true;
        vorige = null;
      }
      const vervolg = !!vorige && !prive && !vorige.classList.contains('bericht--prive') && vorige._sleutel === art._sleutel
        && !weg(art._m) && !weg(vorige._m) && seconden(ts) - seconden(vorige.dataset.ts) < GROEP_S;
      art.classList.toggle('bericht--vervolg', vervolg);
      vorige = art;
    }
  }

  // In de lijst op zijn plek (of in plaats van zijn vorige versie).
  function zetIn(m, lijst, kaart, opties) {
    kaart.set(m.ts, m);
    const el = tekenBericht(m, opties);
    // ts is gecontroleerd (TS), dus veilig in een selector; een privéregel (/kroketgod) is geen .bericht.
    const oud = lijst.querySelector(`:scope > .bericht[data-ts="${m.ts}"]`);
    if (oud) { oud.replaceWith(el); return el; }
    for (let x = lijst.lastElementChild; x; x = x.previousElementSibling) {
      if (x.dataset.ts && vergelijk(x.dataset.ts, m.ts) < 0) { x.after(el); return el; }
    }
    lijst.prepend(el);
    return el;
  }

  function haalWeg(ts) {
    berichten.delete(ts);
    dom.lijst.querySelector(`:scope > .bericht[data-ts="${ts}"]`)?.remove();
    if (draadOpen()) {
      draad.berichten.delete(ts);
      draad.lijst.querySelector(`:scope > .bericht[data-ts="${ts}"]`)?.remove();
    }
  }

  const oudste = () => { let o = null; for (const ts of berichten.keys()) if (!o || vergelijk(ts, o) < 0) o = ts; return o; };
  const nieuwste = (lijst) => {
    for (let x = lijst.lastElementChild; x; x = x.previousElementSibling) if (x.classList.contains('bericht')) return x;
    return null;
  };

  // ── Scrollen ──
  function bijOnder(rol = dom?.rol) {
    return !rol || rol.scrollHeight - rol.scrollTop - rol.clientHeight < 140;
  }
  function naarOnder(zacht = false) {
    if (!dom) return;
    dom.pil.hidden = true;
    dom.rol.scrollTo({ top: dom.rol.scrollHeight, behavior: zacht && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }
  // De eerste keer in beeld: naar de streep "Nieuw" (een derde van boven), anders helemaal onderaan.
  function naarStart() {
    eersteBlik = false;
    const s = dom.lijst.querySelector('.ongelezen-streep');
    if (!s) { naarOnder(); return; }
    const top = s.getBoundingClientRect().top - dom.rol.getBoundingClientRect().top + dom.rol.scrollTop;
    dom.rol.scrollTop = Math.max(0, top - dom.rol.clientHeight / 3);
  }

  // ── Laden ──
  async function laadLeden() {
    const r = await T().api('api/kanaal/leden');
    if (!r.ok || !Array.isArray(r.data)) return;
    leden = r.data.filter((l) => l && typeof l.id === 'string' && LID_ID.test(l.id) && typeof l.naam === 'string')
      .map((l) => ({ id: l.id, naam: l.naam, avatar: l.avatar === true, bot: l.bot === true }));
    namen = { ...(T().ctx.namen || {}), ...Object.fromEntries(leden.map((l) => [l.id, l.naam])) };
  }

  function laad() {
    if (laden) return laden;
    bouw();
    laden = (async () => {
      if (!berichten.size) zegKop('Het Kanaal wordt geopend…');
      const [r] = await Promise.all([T().api('api/kanaal/berichten'), laadLeden()]);
      if (!r.ok) {
        if (r.status !== 401) zegKop(r.status === 0 ? T().fout('geen_verbinding') : r.fout);
        return;
      }
      const d = r.data;
      volg = Number.isInteger(d.volg) ? d.volg : null;
      meer = d.meer === true;
      botUserId = typeof d.botUserId === 'string' ? d.botUserId : null;
      laatstGelezen = TS.test(d.laatstGelezen || '') ? d.laatstGelezen : null;
      gelezenTot = laatstGelezen;
      berichten.clear();
      dom.lijst.textContent = '';
      for (const m of (Array.isArray(d.berichten) ? d.berichten : []).slice().reverse()) {
        if (m && TS.test(m.ts)) zetIn(m, dom.lijst, berichten);
      }
      ordenen(dom.lijst);
      werkKopBij();
      geladen = true;
      eersteBlik = true;
      teller();
      if (zichtbaar()) naarStart();
      kijkNieuwste();
      if (draadOpen()) vulDraad(draad.ts);
      // De emoji-kaart (121 KB) pas na het eerste beeld. Tot hij er is, blijft :naam: even tekst; daarna tekent
      // tempel:emoji alles opnieuw. Eén keer per sessie: daarna komt hij meteen uit emojikiezer.js. Tekent de pagina
      // niet (op de achtergrond), dan na 300 ms toch; een tweede E.laad() doet niets.
      requestAnimationFrame(() => setTimeout(E.laad, 0));
      setTimeout(E.laad, 300);
    })().finally(() => { laden = null; });
    return laden;
  }

  async function laadOuder() {
    const voor = oudste();
    if (!geladen || !meer || ouderLaden || !voor) return;
    ouderLaden = true;
    werkKopBij();
    const r = await T().api(`api/kanaal/berichten?voor=${voor}`);
    ouderLaden = false;
    if (!r.ok) { werkKopBij(); if (r.status !== 401 && r.status !== 0) T().toast(r.fout); return; }
    const van = dom.rol.scrollHeight - dom.rol.scrollTop;
    meer = r.data.meer === true;
    for (const m of Array.isArray(r.data.berichten) ? r.data.berichten : []) {
      if (m && TS.test(m.ts) && !berichten.has(m.ts)) zetIn(m, dom.lijst, berichten);
    }
    ordenen(dom.lijst);
    werkKopBij();
    dom.rol.scrollTop = dom.rol.scrollHeight - van; // de plek blijft staan
  }

  // ── Live ──
  let sindsLoopt = null;
  let nogEens = false;
  function haalSinds() {
    if (!geladen || volg === null || document.hidden) return;
    if (sindsLoopt) { nogEens = true; return; }
    sindsLoopt = (async () => {
      do {
        nogEens = false;
        const r = await T().api(`api/kanaal/sinds?volg=${volg}`);
        if (r.status === 410) { await laad(); return; } // te oud of de bot herstartte: alles opnieuw
        if (!r.ok) return;
        if (Number.isInteger(r.data.volg)) volg = r.data.volg;
        verwerk(Array.isArray(r.data.berichten) ? r.data.berichten : []);
      } while (nogEens && !document.hidden);
    })().finally(() => { sindsLoopt = null; });
  }

  // Samenvoegen op ts: nieuw, bijgewerkt, of weg ({ ts, weg: true } of een grafsteen).
  function verwerk(lijst) {
    const onder = bijOnder();
    const draadOnder = draadOpen() && bijOnder(draad.vel.inhoud);
    let nieuw = 0;
    let draadNieuw = false;
    for (const m of lijst) {
      if (!m || !TS.test(m.ts)) continue;
      if (m.weg === true) { haalWeg(m.ts); continue; }
      const antwoord = TS.test(m.thread_ts || '') && m.thread_ts !== m.ts;
      if (draadOpen() && (m.ts === draad.ts || m.thread_ts === draad.ts)) {
        draadNieuw ||= !draad.berichten.has(m.ts);
        zetIn(m, draad.lijst, draad.berichten, { inDraad: true });
      }
      if (antwoord && m.subtype !== 'thread_broadcast') continue; // alleen in zijn draad
      const isNieuw = !berichten.has(m.ts);
      const o = oudste();
      if (isNieuw && meer && o && vergelijk(m.ts, o) < 0) continue; // hoort bij een pagina die nog niet geladen is
      const el = zetIn(m, dom.lijst, berichten);
      if (isNieuw) el.classList.add('bericht--binnen'); // schuift zacht binnen (app.css)
      if (isNieuw && !eigen(m)) nieuw += 1;
    }
    ordenen(dom.lijst);
    if (draadOpen()) ordenen(draad.lijst, { streep: false });
    // De uitslag (uitslag.js) leest hieruit wat de bot tijdens een actie in het kanaal zette; geen eigen fetch.
    const samen = lijst.filter((m) => m && TS.test(m.ts) && m.weg !== true && !weg(m)).map((m) => ({ ...m, bot: isBot(m) }));
    if (samen.length) document.dispatchEvent(new CustomEvent('tempel:kanaal-berichten', { detail: { berichten: samen } }));
    werkKopBij();
    teller();
    if (onder) naarOnder(); // meteen: een zachte scroll is nog bezig als de volgende lading komt
    else if (nieuw) toonPil(nieuw);
    if (draadNieuw && draadOnder) draad.vel.inhoud.scrollTo({ top: draad.vel.inhoud.scrollHeight });
    kijkNieuwste();
  }

  function toonPil(n) {
    const al = Number(dom.pil.dataset.n || 0) * !dom.pil.hidden;
    const totaal = al + n;
    dom.pil.dataset.n = String(totaal);
    dom.pil.textContent = `↓ ${totaal} ${totaal === 1 ? 'nieuw bericht' : 'nieuwe berichten'}`;
    dom.pil.hidden = false;
  }

  document.addEventListener('tempel:kanaal', (ev) => {
    const v = ev.detail && ev.detail.volg;
    if (geladen && v !== volg) haalSinds();
  });
  // Na elk (her)verbinden: ophalen wat er sindsdien is; mislukte de eerste lading (geen netwerk), dan nu alsnog.
  document.addEventListener('tempel:verbonden', () => { if (geladen) haalSinds(); else if (dom && T().ik) laad(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    haalSinds();
    kijkNieuwste();
  });
  // Zonder stroom (hij viel weg, of de browser kent hem niet): elke 5 s vragen, alleen als de app in beeld is.
  setInterval(() => {
    if (geladen && !document.hidden && !$('tempel').hidden && !T().verbonden) haalSinds();
  }, I.kanaalPeilen);

  // ── Gelezen ──
  // Het nieuwste bericht boven het invoerveld in beeld: gelezen (getemperd). Na scrollen, nieuwe berichten en
  // terugkomen kijkt hij (één keer per frame); op de achtergrond nooit (dan draait requestAnimationFrame ook niet).
  let wachtGelezen = null;
  let gelezenTimer = null;
  let kijkt = false;

  function kijkNieuwste() {
    if (kijkt || !dom) return;
    kijkt = true;
    requestAnimationFrame(() => {
      kijkt = false;
      const n = nieuwste(dom.lijst);
      if (!n || !zichtbaar()) return;
      const r = n.getBoundingClientRect();
      if (r.top < invoer.el.getBoundingClientRect().top - 8 && r.bottom > dom.rol.getBoundingClientRect().top) gezien(n.dataset.ts);
    });
  }

  function gezien(ts) {
    if (document.hidden || !TS.test(ts || '') || !berichten.has(ts)) return;
    if (gelezenTot && vergelijk(ts, gelezenTot) <= 0) return;
    if (wachtGelezen && vergelijk(ts, wachtGelezen) <= 0) return;
    wachtGelezen = ts;
    if (!gelezenTimer) gelezenTimer = setTimeout(stuurGelezen, GELEZEN_MS);
  }

  async function stuurGelezen() {
    gelezenTimer = null;
    const ts = wachtGelezen;
    wachtGelezen = null;
    if (!ts || document.hidden) return;
    gelezenTot = ts;
    teller();
    const r = await T().api('api/kanaal/gelezen', { body: { ts } });
    if (!r.ok && r.status === 429) gelezenTot = null; // te vaak: de volgende keer opnieuw
  }

  // Het rode getal op de tab (en het app-icoon): berichten van anderen na gelezenTot die mij noemen.
  function teller() {
    const id = ik();
    if (!id) return;
    let n = 0;
    for (const m of berichten.values()) {
      if (gelezenTot && vergelijk(m.ts, gelezenTot) <= 0) continue;
      if (!eigen(m) && typeof m.text === 'string' && m.text.includes(`<@${id}>`)) n += 1;
    }
    T().zetTeller('kanaal', n);
  }

  // ── /kroketgod: het antwoord als privéregel in de lijst ──
  function toonAntwoord(effecten, lijst) {
    const nieuwsteTs = [...lijst.querySelectorAll(':scope > [data-ts]')].map((x) => x.dataset.ts).at(-1);
    let n = 0;
    const plek = (kaart) => {
      // Een eigen ts net na het nieuwste bericht: zo staat hij in volgorde, en schuift wat later komt eronder.
      const basis = nieuwsteTs || `${Math.floor(Date.now() / 1000)}.000000`;
      const [s, u] = basis.split('.').map(Number);
      const micro = u + 1 + n++;
      kaart.dataset.ts = `${s + Math.floor(micro / 1e6)}.${String(micro % 1e6).padStart(6, '0')}`;
      kaart._sleutel = 'prive';
      kaart._m = { ts: kaart.dataset.ts };
      kaart.classList.add('bericht--prive'); // een melding, geen .bericht; "Alleen voor u" zet app.css erboven
      lijst.append(kaart);
    };
    T().pasToe(effecten, { plek });
    ordenen(lijst, { streep: lijst === dom.lijst });
    if (lijst === dom.lijst) naarOnder();
    else draad?.vel.inhoud.scrollTo({ top: draad.vel.inhoud.scrollHeight });
    if (!effecten.some((e) => e.soort === 'melding' || e.soort === 'open' || e.soort === 'push')) {
      T().toast('De Kroket God heeft het vernomen.');
    }
  }

  // ── Reageren ──
  const zoek = (ts) => berichten.get(ts) || (draadOpen() ? draad.berichten.get(ts) : null);

  function herteken(ts) {
    const m = zoek(ts);
    if (!m) return;
    if (berichten.has(ts)) zetIn(m, dom.lijst, berichten);
    if (draadOpen() && draad.berichten.has(ts)) zetIn(m, draad.lijst, draad.berichten, { inDraad: true });
    ordenen(dom.lijst);
    if (draadOpen()) ordenen(draad.lijst, { streep: false });
  }

  // Meteen zichtbaar (opmaak.js wisselReactie). Lukt het niet, dan gaat het bericht terug naar hoe het was: sinds
  // brengt alleen berichten die de server veranderde, dus een reactie die nooit aankwam, zou anders blijven staan.
  function zetBericht(ts, m) {
    if (berichten.has(ts)) berichten.set(ts, m);
    if (draadOpen() && draad.berichten.has(ts)) draad.berichten.set(ts, m);
  }
  async function reageer(ts, naam, aan) {
    const oud = zoek(ts);
    if (!oud || !K.magPraten()) return;
    const w = O.wisselReactie(oud.reactions, naam, aan, ik());
    const voorlopig = { ...oud, reactions: w.reacties };
    zetBericht(ts, voorlopig);
    herteken(ts);
    const a = await T().api('api/kanaal/reactie', { body: { ts, naam: w.naam, aan } });
    const uitkomst = O.reactieUitkomst(a);
    if (uitkomst === 'goed') return;
    if (O.terugNaar(zoek(ts), voorlopig, oud) === oud) {
      zetBericht(ts, oud);
      herteken(ts);
    }
    if (uitkomst === 'koppel') K.koppelVel(a.data.fout);
    else if (uitkomst === 'fout') T().toast(a.fout);
  }

  function kiesReactie(ts) {
    E.open({ titel: 'Reageer', opKies: (naam) => reageer(ts, naam, true) });
  }

  // ── Lang indrukken: het menu bij een bericht ──
  // De tekst van een bericht is selecteerbaar (spec §9). Begint er tijdens het drukken een selectie (iOS na lang
  // drukken op tekst, dubbelklikken, slepen met de muis), dan wint die: geen menu. Anders opent het na LANG_DRUKKEN.
  const selectieIn = (art) => {
    const s = getSelection();
    return !!s && !s.isCollapsed && !!s.anchorNode && art.contains(s.anchorNode);
  };
  // De lopende druk (lijst of draad: er is er hooguit één), voor de ene selectionchange-luisteraar hieronder.
  let druk = null;
  document.addEventListener('selectionchange', () => { if (druk && selectieIn(druk.art)) druk.stop(); });
  function volgDrukken(lijst, scroller) {
    let g = null;
    const stop = () => {
      if (!g) return;
      clearTimeout(g.t);
      g.art.classList.remove('bericht--gedrukt');
      g = null;
      if (druk && druk.stop === stop) druk = null;
    };
    const loslaten = () => lijst.classList.remove('kanaal-lijst--houd');
    lijst.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || ev.button > 0) return;
      const art = ev.target.closest('.bericht');
      if (!art || ev.target.closest('a, button, select, input, textarea, label')) return;
      stop();
      art.classList.add('bericht--gedrukt');
      g = {
        x: ev.clientX, y: ev.clientY, art,
        t: setTimeout(() => {
          const ts = art.dataset.ts;
          stop();
          // De vinger ligt er nog: tot hij loslaat, begint iOS onder het menu geen selectie meer.
          lijst.classList.add('kanaal-lijst--houd');
          addEventListener('pointerup', loslaten, { once: true });
          addEventListener('pointercancel', loslaten, { once: true });
          // Wie lang drukte, tikte niet: de klik die erna komt, telt niet.
          const slik = (e) => { e.preventDefault(); e.stopPropagation(); };
          addEventListener('click', slik, { capture: true, once: true });
          setTimeout(() => removeEventListener('click', slik, { capture: true }), 600);
          menu(ts);
        }, LANG_DRUKKEN),
      };
      druk = { art, stop };
    });
    lijst.addEventListener('pointermove', (ev) => { if (g && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) > 8) stop(); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) lijst.addEventListener(t, stop);
    scroller.addEventListener('scroll', stop, { passive: true });
    // Android (en de rechtermuisknop) geven een contextmenu: dan ons menu, niet dat van de browser. Behalve bij een
    // selectie in dit bericht: dan het menu van de browser, met Kopiëren voor precies dat stuk.
    lijst.addEventListener('contextmenu', (ev) => {
      const art = ev.target.closest('.bericht');
      if (!art) return;
      stop();
      if (selectieIn(art)) return;
      ev.preventDefault();
      if (Date.now() - laatsteMenu > 1000) menu(art.dataset.ts);
    });
  }

  function rij(tekst, doe, { gevaar = false } = {}) {
    const li = maak('li');
    const b = maak('button', `rij rij--knop${gevaar ? ' rij--gevaar' : ''}`, tekst);
    b.type = 'button';
    b.dataset.menu = doe;
    li.append(b);
    return li;
  }

  function menu(ts) {
    const m = zoek(ts);
    if (!m) return;
    laatsteMenu = Date.now();
    getSelection()?.removeAllRanges();
    const inhoud = maak('div', 'berichtmenu');
    const mag = K.magPraten();
    if (mag && !weg(m)) {
      const snel = maak('div', 'snelreacties');
      const eerder = E.recent(6);
      for (const naam of [...eerder, ...SNEL.filter((x) => !eerder.includes(x))].slice(0, 6)) {
        const b = maak('button', 'snel');
        b.type = 'button';
        b.dataset.naam = naam;
        b.setAttribute('aria-label', `Reageer met ${naam.replace(/_/g, ' ')}`);
        b.append(E.element(naam, 'snel-emoji'));
        snel.append(b);
      }
      const meerKnop = $('sjabloon-reactie-plus').content.firstElementChild.cloneNode(true);
      meerKnop.className = 'snel snel--meer';
      snel.append(meerKnop);
      inhoud.append(snel);
    }
    const ul = maak('ul', 'groep groep--vel');
    const antwoord = TS.test(m.thread_ts || '') && m.thread_ts !== m.ts;
    if (!weg(m)) ul.append(rij(antwoord ? 'Open de draad' : 'Antwoord in een draad', 'draad'));
    if (!weg(m) && m.text) ul.append(rij('Kopieer tekst', 'kopieer'));
    if (eigen(m) && !weg(m) && mag) {
      ul.append(rij('Bewerk', 'bewerk'));
      ul.append(rij('Haal weg', 'weg', { gevaar: true }));
    }
    inhoud.append(ul);
    const vel = T().toonVel({ titel: 'Bericht', inhoud });
    inhoud.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      vel.sluit();
      if (b.classList.contains('snel--meer')) kiesReactie(ts);
      else if (b.dataset.naam) {
        E.onthoud(b.dataset.naam);
        const van = (m.reactions || []).some((r) => r.name === b.dataset.naam && (r.users || []).includes(ik()));
        reageer(ts, b.dataset.naam, !van);
      } else if (b.dataset.menu === 'draad') openDraad(antwoord ? m.thread_ts : ts);
      else if (b.dataset.menu === 'kopieer') kopieer(m);
      else if (b.dataset.menu === 'bewerk') (draadOpen() && draad.berichten.has(ts) ? draad.invoer : invoer).bewerk(m);
      else if (b.dataset.menu === 'weg') haalBerichtWeg(ts);
    });
  }

  async function kopieer(m) {
    const tekst = O.vanSlack(m.text, namen).tekst;
    try { await navigator.clipboard.writeText(tekst); T().toast('Gekopieerd.'); } catch { T().toast(T().fout('hapert')); }
  }

  async function haalBerichtWeg(ts) {
    if (!confirm('Dit bericht weghalen? Dat kan niet ongedaan worden gemaakt.')) return;
    const r = await T().api('api/kanaal/weg', { body: { ts } });
    if (r.ok) haalSinds();
    else if (r.status !== 401) {
      if (r.data.fout === 'geen_slack' || r.data.fout === 'opnieuw_koppelen') K.koppelVel(r.data.fout);
      else T().toast(r.fout);
    }
  }

  // ── Een draad als vel ──
  async function openDraad(ts) {
    if (!TS.test(ts || '')) return;
    if (draadOpen()) draad.vel.sluit();
    const inhoud = maak('div', 'draad');
    const lijst = maak('div', 'kanaal-lijst draad-lijst');
    lijst.setAttribute('role', 'log');
    lijst.setAttribute('aria-label', 'Berichten in deze draad');
    lijst.append(maak('p', 'kanaal-kop-tekst', 'De draad wordt ontrold…'));
    inhoud.append(lijst);
    const vel = T().toonVel({ titel: 'Draad', inhoud });
    vel.el.classList.add('vel--draad');
    const inv = K.maak({
      draad: ts, leden: () => leden,
      opGeplaatst: ({ bewerkt }) => { haalSinds(); if (!bewerkt) vel.inhoud.scrollTo({ top: vel.inhoud.scrollHeight }); },
      opCommando: (effecten) => toonAntwoord(effecten, lijst),
    });
    vel.el.append(inv.el);
    draad = { ts, vel, lijst, berichten: new Map(), invoer: inv };
    volgDrukken(lijst, vel.inhoud);
    lijst.addEventListener('click', klik);
    await vulDraad(ts);
  }

  async function vulDraad(ts) {
    const d = draad;
    const r = await T().api(`api/kanaal/draad?ts=${ts}`);
    if (draad !== d || !draadOpen()) return;
    if (!r.ok) {
      if (r.status === 401) return;
      d.lijst.textContent = '';
      d.lijst.append(maak('p', 'kanaal-kop-tekst', r.status === 404 ? T().fout('niet_gevonden') : r.fout));
      return;
    }
    d.lijst.textContent = '';
    d.berichten.clear();
    for (const m of Array.isArray(r.data.berichten) ? r.data.berichten : []) {
      if (m && TS.test(m.ts)) zetIn(m, d.lijst, d.berichten, { inDraad: true });
    }
    ordenen(d.lijst, { streep: false });
    d.vel.inhoud.scrollTo({ top: d.vel.inhoud.scrollHeight });
  }

  // ── Tikken in de lijst (en in een draad) ──
  function klik(ev) {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    const art = b.closest('.bericht');
    const ts = art && art.dataset.ts;
    if (b.classList.contains('draadknop')) openDraad(ts);
    else if (b.classList.contains('reactie-plus')) kiesReactie(ts);
    else if (b.classList.contains('reactie') && b.dataset.naam) reageer(ts, b.dataset.naam, b.getAttribute('aria-pressed') !== 'true');
    else if (b.classList.contains('foto-knop')) {
      const img = maak('img', 'foto-groot');
      img.src = b.dataset.foto;
      img.alt = b.dataset.naam || '';
      const doos = maak('div', 'foto-vel');
      doos.append(img);
      T().toonVel({ titel: b.dataset.naam || 'Foto', inhoud: doos });
    }
  }

  // ── Alles opnieuw tekenen (de emoji-kaart of de kluis kwam binnen) ──
  function hertekenAlles() {
    if (!geladen) return;
    const van = dom.rol.scrollHeight - dom.rol.scrollTop;
    for (const m of berichten.values()) zetIn(m, dom.lijst, berichten);
    ordenen(dom.lijst);
    dom.rol.scrollTop = dom.rol.scrollHeight - van;
    if (draadOpen()) {
      for (const m of draad.berichten.values()) zetIn(m, draad.lijst, draad.berichten, { inDraad: true });
      ordenen(draad.lijst, { streep: false });
    }
  }
  let kluisNamen = '';
  document.addEventListener('tempel:ctx', () => {
    const k = Object.keys(T().ctx.emoji || {}).sort().join(',');
    if (k === kluisNamen) return;
    kluisNamen = k;
    namen = { ...(T().ctx.namen || {}), ...Object.fromEntries(leden.map((l) => [l.id, l.naam])) };
    hertekenAlles();
  });
  document.addEventListener('tempel:emoji', hertekenAlles);

  // ── De tab ──
  function toon() {
    bouw();
    invoer.zetStand();
    if (!geladen) { laad(); return; }
    if (eersteBlik) naarStart();
    haalSinds();
    kijkNieuwste();
  }

  document.addEventListener('tempel:tab', (ev) => { if (ev.detail === 'kanaal') toon(); });
  // Een tik op een pushmelding over een draad (app.js zette de tab al op Het Kanaal).
  document.addEventListener('tempel:scherm', (ev) => { if (ev.detail && ev.detail.scherm === 'kanaal' && ev.detail.ts) openDraad(ev.detail.ts); });
  // Binnen (na inloggen): op de achtergrond laden, voor het getal op de tab.
  // Ook na koppelSlack: dan mag het lid weer praten en reageren (invoerveld en reactieknoppen opnieuw).
  document.addEventListener('tempel:klaar', () => {
    bouw();
    invoer.zetStand();
    if (!geladen) laad();
    else hertekenAlles();
  });
  // Uitgelogd: niets van dit lid blijft staan.
  document.addEventListener('tempel:uit', () => {
    geladen = false;
    berichten.clear();
    volg = null;
    meer = false;
    laatstGelezen = null;
    gelezenTot = null;
    leden = [];
    namen = {};
    eersteBlik = true;
    clearTimeout(gelezenTimer);
    gelezenTimer = null;
    wachtGelezen = null;
    draad = null;
    if (dom) {
      dom.lijst.textContent = '';
      dom.kop.textContent = '';
      dom.pil.hidden = true;
      invoer.leeg();
    }
  });
}());
