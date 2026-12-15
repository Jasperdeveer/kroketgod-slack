// De Tempel: het invoerveld van Het Kanaal (spec §5, "Schrijven"), voor het kanaal en voor een draad.
// - tekst gaat ontsnapt zoals Slack (Opmaak.naarSlack): wat een lid als <@U…> of <!channel> typt, blijft tekst;
//   alleen een lid dat hij uit de @-lijst koos, wordt <@ID>
// - een tekst die met /kroketgod begint, gaat naar kanaal/commando
// - de fotoknop opent de fotorol of de camera; de foto gaat als één verzoek (een JSON-regel, "\n", de bytes),
//   met een lange wachttijd, de knoppen uit zolang hij loopt, en nooit vanzelf opnieuw (anders twee keer geplaatst)
// - bewerken van een eigen bericht gebeurt hier ook (kanaal.js roept bewerk(m) aan)
// - in stand slack zonder Slack-koppeling staat er "Koppel Slack om mee te praten", plus een knop voor alleen
//   /kroketgod: spelen mag wel
// - de commandohulp: de /-knop zet "/kroketgod " neer, en zolang de tekst met / begint, toont de lijst boven het veld
//   wat er op de plek van de cursor past (commandohulp.js rekent, dit bestand tekent). Een tik vult in en toont meteen de
//   volgende stap; versturen doet het lid altijd zelf. De lijst en de knop houden de focus in het tekstvak
//   (mousedown → preventDefault), zodat het toetsenbord open blijft. Op een computer: pijltjes, Tab vult aan, Enter
//   kiest alleen een suggestie die met de pijltjes gekozen is, Escape sluit.
// Geen innerHTML: alles is DOM uit het sjabloon in index.html.

'use strict';

(function () {
  const T = () => window.Tempel;
  const I = window.TempelInstellingen;
  const O = window.Opmaak;
  const H = window.CommandoHulp;
  let lijstTeller = 0; // een eigen id per lijst: het kanaal en elke draad hebben een invoerveld
  const MAX_TEKENS = 4000;
  const MAX_FOTO = 10 * 1024 * 1024;
  const COMMANDO = /^\/kroketgod(\s|$)/i;
  const aanraak = () => matchMedia('(pointer: coarse)').matches;
  const initialen = (naam) => String(naam).trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

  // Mag dit lid hier praten en reageren? In stand slack alleen met een Slack-koppeling (anders stond er iets in de app
  // dat niet in Slack staat, spec §5).
  function magPraten() {
    const ik = T().ik;
    return !ik || ik.stand !== 'slack' || !!ik.slackGekoppeld;
  }

  // Een vel met de uitleg en de knop om (opnieuw) te koppelen: bij geen_slack en opnieuw_koppelen.
  function koppelVel(code) {
    const inhoud = document.createElement('div');
    inhoud.className = 'koppelvel';
    const p = document.createElement('p');
    p.textContent = T().fout(code);
    const knop = document.createElement('button');
    knop.type = 'button';
    knop.className = 'knop knop--hoofd knop--breed';
    knop.textContent = code === 'opnieuw_koppelen' ? 'Koppel Slack opnieuw' : 'Koppel Slack';
    inhoud.append(p, knop);
    T().toonVel({ titel: 'Slack', inhoud });
    knop.addEventListener('click', () => window.Aanmelden.koppelSlack()); // dat sluit ook dit vel
  }

  // Een duimnagel van de foto op een canvas (een blob:-URL laat de CSP niet toe). Lukt het niet, dan alleen de naam.
  async function duim(canvas, bestand) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!window.createImageBitmap) return;
    try {
      const b = await createImageBitmap(bestand);
      const s = Math.max(canvas.width / b.width, canvas.height / b.height);
      const w = b.width * s;
      const h = b.height * s;
      ctx.drawImage(b, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      b.close?.();
    } catch { /* geen voorbeeld: de naam staat er wel */ }
  }

  // opties: { draad: ts|null, leden: () => [{ id, naam, avatar, bot }], opGeplaatst({ ts, bewerkt }), opCommando(effecten),
  //           opGrootte() (de balk veranderde van hoogte) }
  function maak({ draad = null, leden = () => [], opGeplaatst = () => {}, opCommando = () => {}, opGrootte = () => {} } = {}) {
    const el = document.getElementById('sjabloon-invoer').content.firstElementChild.cloneNode(true);
    const $ = (k) => el.querySelector(k);
    const ta = $('.invoer-tekst');
    const stuur = $('.invoer-stuur');
    const fotoKnop = $('.invoer-fotoknop');
    const bestandVeld = $('.invoer-bestand');
    const lijst = $('.noemlijst');
    const status = $('.invoer-status');
    // Een oude index.html uit de cache (zonder de knop) naast deze nieuwe code: een losse knop, zodat de rest werkt.
    const commandoKnop = $('.invoer-commandoknop') || document.createElement('button');
    if (draad) ta.placeholder = 'Antwoord in deze draad';
    lijstTeller += 1;
    lijst.id = `invoerlijst-${lijstTeller}`;
    ta.setAttribute('aria-controls', lijst.id);
    ta.setAttribute('aria-expanded', 'false');

    let gekozen = []; // [{ naam, id }]: de mentions uit de @-lijst (en een noeming uit de commandohulp bij fluister)
    let foto = null; // het gekozen bestand
    let bewerkTs = null; // in bewerkmodus: de ts van het eigen bericht
    let alleenCommando = false; // stand slack zonder koppeling: alleen /kroketgod
    let bezig = false;
    let modus = null; // zolang de lijst open is: 'noem' (de @-lijst) of 'hulp' (de commandohulp)
    let hulp = { keuzes: [], actief: -1 }; // de keuzes in de commandohulp en welke met de pijltjes gekozen is

    // ── Hoe de balk eruitziet ──
    function zetStand() {
      const praten = magPraten();
      $('.invoer-koppel').hidden = praten || alleenCommando;
      $('.invoer-rij').hidden = !praten && !alleenCommando;
      fotoKnop.hidden = !praten || !!bewerkTs;
      commandoKnop.hidden = !!bewerkTs; // een bewerkt bericht wordt nooit een commando
      if (!praten && alleenCommando) ta.placeholder = '/kroketgod …';
      werkKnoppenBij();
      opGrootte();
    }

    function werkKnoppenBij() {
      stuur.disabled = bezig || (!ta.value.trim() && !foto);
      fotoKnop.disabled = bezig;
      commandoKnop.disabled = bezig || !!foto; // met een foto erbij gaat de tekst als onderschrift, niet als commando
      ta.readOnly = bezig;
    }

    // Groeit mee tot een regel of zes; de stijl gaat via element.style (de CSP staat geen inline stijl toe).
    function groei() {
      ta.style.height = 'auto';
      ta.style.height = `${Math.min(ta.scrollHeight, 150)}px`;
      opGrootte();
    }

    function zegStatus(tekst) {
      status.textContent = tekst || '';
      status.hidden = !tekst;
      opGrootte();
    }

    function leeg() {
      ta.value = '';
      gekozen = [];
      zetFoto(null);
      stopBewerken();
      sluitLijst();
      groei();
      werkKnoppenBij();
    }

    // ── De lijst boven het veld: de @-lijst of de commandohulp ──
    function sluitLijst() {
      lijst.hidden = true;
      lijst.textContent = '';
      lijst.classList.remove('noemlijst--hulp');
      modus = null;
      hulp = { keuzes: [], actief: -1 };
      ta.setAttribute('aria-expanded', 'false');
      ta.removeAttribute('aria-activedescendant');
      opGrootte();
    }

    function openLijst(soort) {
      modus = soort;
      lijst.classList.toggle('noemlijst--hulp', soort === 'hulp');
      lijst.setAttribute('aria-label', soort === 'hulp' ? 'Commando voor de Kroket God' : 'Noem een lid');
      lijst.hidden = false;
      ta.setAttribute('aria-expanded', 'true');
      opGrootte();
    }

    // Een tekst die met / begint, krijgt de commandohulp; anders de @-lijst (niet in een commando: daar gaf een gekozen
    // lid <@ID>, en de handlers zoeken op naam). Niet bij een bewerking of een foto: dat wordt nooit een commando.
    function werkLijstBij() {
      if (H && ta.value.startsWith('/') && !bewerkTs && !foto) return toonHulp();
      return zoekNoem();
    }

    function zoekNoem() {
      const voor = ta.value.slice(0, ta.selectionStart);
      const m = /(?:^|\s)@([^\s@]{0,40})$/.exec(voor);
      if (!m || ta.selectionStart !== ta.selectionEnd) return sluitLijst();
      const q = m[1].toLowerCase();
      const passend = leden()
        .filter((l) => l.naam.toLowerCase().includes(q))
        .sort((a, b) => (b.naam.toLowerCase().startsWith(q) - a.naam.toLowerCase().startsWith(q)) || a.naam.localeCompare(b.naam, 'nl'))
        .slice(0, 8);
      if (!passend.length) return sluitLijst();
      lijst.textContent = '';
      for (const l of passend) {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'noem';
        b.setAttribute('role', 'option');
        b.dataset.id = l.id;
        b.append(avatar(l));
        const naam = document.createElement('span');
        naam.textContent = l.naam;
        b.append(naam);
        li.append(b);
        lijst.append(li);
      }
      openLijst('noem');
      return undefined;
    }

    // ── De commandohulp ──
    // De regels en de leden komen uit de stand: de bijnamen, die de handlers vinden; het lid zelf niet. De avatar uit de
    // ledenlijst van het kanaal, als die er een heeft.
    function hulpRegels() {
      const s = T().stand;
      return s && Array.isArray(s.commandoregels) ? s.commandoregels : [];
    }
    function hulpLeden() {
      const s = T().stand;
      if (!s || !Array.isArray(s.leden)) return [];
      const ik = s.ik && s.ik.id;
      const metAvatar = new Set(leden().filter((l) => l.avatar).map((l) => l.id));
      return s.leden
        .filter((l) => l && typeof l.id === 'string' && l.id !== ik && typeof l.naam === 'string' && l.naam.trim())
        .map((l) => ({ id: l.id, naam: l.naam, avatar: metAvatar.has(l.id) }));
    }
    function leesRecent() {
      try {
        const x = JSON.parse(localStorage.getItem(H.RECENT_SLEUTEL) || '[]');
        return Array.isArray(x) ? x : [];
      } catch { return []; }
    }
    function bewaarRecent(ruw) {
      const regels = hulpRegels();
      const gebruik = H && H.sjabloonVan(ruw, regels);
      if (!gebruik || !H.onthoudbaar(gebruik, regels)) return;
      try { localStorage.setItem(H.RECENT_SLEUTEL, JSON.stringify(H.onthoud(leesRecent(), gebruik))); } catch { /* vol of privé: dan niet */ }
    }

    // Een sjabloon als tekst, met de velden ([naam]) gedempt.
    function sjabloonTekst(label, el2) {
      for (const stuk of label.split(/(\[[^\]]+\])/)) {
        if (!stuk) continue;
        if (stuk.startsWith('[')) {
          const v = document.createElement('span');
          v.className = 'hulp-veld';
          v.textContent = stuk;
          el2.append(v);
        } else el2.append(document.createTextNode(stuk));
      }
    }

    function toonHulp() {
      if (ta.selectionStart !== ta.selectionEnd) return sluitLijst();
      const metLeden = hulpLeden();
      const { items } = H.analyseer(ta.value, ta.selectionStart, { regels: hulpRegels(), leden: metLeden, recent: leesRecent() });
      if (!items.length) return sluitLijst();
      const perId = new Map(metLeden.map((l) => [l.id, l]));
      const keuzes = [];
      lijst.textContent = '';
      for (const it of items) {
        const li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        if (it.soort !== 'keuze') {
          li.className = it.soort === 'kop' ? 'hulp-kop' : 'hulp-hint';
          li.textContent = it.tekst;
          lijst.append(li);
          continue;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'hulp';
        b.id = `${lijst.id}-${keuzes.length}`;
        b.dataset.i = String(keuzes.length);
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', 'false');
        if (it.rol === 'lid') b.append(avatar(perId.get(it.id) || { id: it.id, naam: it.label }));
        const tekst = document.createElement('span');
        tekst.className = 'hulp-tekst';
        const label = document.createElement('span');
        label.className = it.rol === 'lid' || it.rol === 'en' ? 'hulp-label' : 'hulp-label hulp-code';
        if (it.rol === 'commando') sjabloonTekst(it.label, label);
        else label.textContent = it.label;
        tekst.append(label);
        if (it.uitleg) {
          const uitleg = document.createElement('span');
          uitleg.className = 'hulp-uitleg';
          uitleg.textContent = it.uitleg;
          tekst.append(uitleg);
        }
        b.append(tekst);
        li.append(b);
        lijst.append(li);
        keuzes.push(it);
      }
      hulp = { keuzes, actief: -1 };
      ta.removeAttribute('aria-activedescendant');
      lijst.scrollTop = 0;
      openLijst('hulp');
      return undefined;
    }

    // Met de pijltjes: welke suggestie Enter of Tab kiest.
    function zetActief(n) {
      const knoppen = lijst.querySelectorAll('.hulp');
      if (!knoppen.length) return;
      hulp.actief = (n + knoppen.length) % knoppen.length;
      knoppen.forEach((k, i) => k.setAttribute('aria-selected', String(i === hulp.actief)));
      ta.setAttribute('aria-activedescendant', knoppen[hulp.actief].id);
      knoppen[hulp.actief].scrollIntoView({ block: 'nearest' });
    }

    // Een suggestie invullen, en meteen de volgende stap tonen. Versturen doet het lid zelf.
    function kiesHulp(i) {
      const it = hulp.keuzes[i];
      if (!it) return;
      const { tekst, cursor } = H.kies(ta.value, it);
      ta.value = tekst;
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
      if (it.noeming && !gekozen.some((g) => g.id === it.noeming.id && g.naam === it.noeming.naam)) gekozen.push({ naam: it.noeming.naam, id: it.noeming.id });
      groei();
      werkKnoppenBij();
      toonHulp();
    }

    // De /-knop: "/kroketgod " in een leeg veld (of in plaats van een begonnen /woord), ervoor bij andere tekst; staat er al
    // een commando, dan blijft de tekst staan. Daarna de lijst.
    function zetCommando() {
      const kaal = ta.value.trim();
      let nieuw = null;
      if (!kaal || /^\/\S*$/.test(kaal)) nieuw = '/kroketgod ';
      else if (!COMMANDO.test(kaal)) nieuw = `/kroketgod ${ta.value.trimStart()}`;
      // Eerst tekst en cursor, dan pas de focus: krijgt een leeg veld de focus, dan opent iOS het
      // toetsenbord met de hoofdlettertoets aan en wordt "ranglijst" "Ranglijst".
      if (nieuw !== null) {
        ta.value = nieuw;
        ta.setSelectionRange(nieuw.length, nieuw.length);
      }
      ta.focus();
      if (nieuw !== null) ta.setSelectionRange(nieuw.length, nieuw.length);
      groei();
      werkKnoppenBij();
      werkLijstBij();
    }

    function avatar(l) {
      if (l.bot) {
        const img = document.createElement('img');
        img.className = 'godicoon noem-avatar';
        img.src = 'icoon-180.png';
        img.alt = '';
        return img;
      }
      if (l.avatar && /^[A-Z0-9]{2,32}$/.test(l.id)) {
        const img = document.createElement('img');
        img.className = 'avatar noem-avatar';
        img.src = `api/avatar/${l.id}`;
        img.alt = '';
        img.loading = 'lazy';
        return img;
      }
      const s = document.createElement('span');
      s.className = 'paneerbal noem-avatar';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = initialen(l.naam);
      return s;
    }

    function kiesNoem(id) {
      const l = leden().find((x) => x.id === id);
      if (!l) return;
      const pos = ta.selectionStart;
      const voor = ta.value.slice(0, pos).replace(/@([^\s@]{0,40})$/, `@${l.naam} `);
      ta.value = voor + ta.value.slice(pos).replace(/^\S*/, '');
      ta.setSelectionRange(voor.length, voor.length);
      if (!gekozen.some((g) => g.id === l.id && g.naam === l.naam)) gekozen.push({ naam: l.naam, id: l.id });
      sluitLijst();
      ta.focus();
      groei();
      werkKnoppenBij();
    }

    // ── Foto ──
    function zetFoto(bestand) {
      foto = bestand;
      if (bestand && modus === 'hulp') sluitLijst(); // met een foto wordt het geen commando
      $('.invoer-foto-kaart').hidden = !bestand;
      $('.invoer-foto-naam').textContent = bestand ? bestand.name || 'Foto' : '';
      if (bestand) duim($('.invoer-duim'), bestand);
      bestandVeld.value = '';
      werkKnoppenBij();
      opGrootte();
    }

    // ── Bewerken ──
    function bewerk(m) {
      if (bezig) return;
      const namen = Object.fromEntries(leden().map((l) => [l.id, l.naam]));
      const { tekst, mentions } = O.vanSlack(m.text, namen);
      zetFoto(null);
      sluitLijst(); // een open commandolijst hoort bij de oude tekst
      bewerkTs = m.ts;
      gekozen = mentions;
      ta.value = tekst;
      $('.invoer-bewerk').hidden = false;
      zetStand();
      groei();
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }

    function stopBewerken() {
      bewerkTs = null;
      $('.invoer-bewerk').hidden = true;
      zetStand();
    }

    // ── Versturen ──
    async function verstuur() {
      if (bezig) return;
      let ruw = ta.value;
      if (!ruw.trim() && !foto) return;
      if (alleenCommando && !magPraten() && !COMMANDO.test(ruw.trim())) ruw = `/kroketgod ${ruw.trim()}`;
      const commando = !foto && !bewerkTs && COMMANDO.test(ruw.trim());
      if (commando && H) ruw = H.kleinCommando(ruw, hulpRegels(), leden());
      const tekst = O.naarSlack(ruw, gekozen);
      if (!commando && [...tekst].length > MAX_TEKENS) { T().toast(T().fout('te_lang')); return; }

      bezig = true;
      sluitLijst();
      werkKnoppenBij();
      let r;
      try {
        if (commando) {
          zegStatus('De Kroket God overweegt uw woorden…');
          r = await T().tik('api/kanaal/commando', { tekst }); // met een idempotentieSleutel: zie Tempel.tik
        } else if (foto) {
          zegStatus('Uw foto gaat de frituur in…');
          const kop = JSON.stringify({ tekst, ...(draad && { draad }), naam: foto.name || 'foto' });
          const body = new Blob([kop, '\n', foto], { type: 'application/octet-stream' });
          r = await T().api('api/kanaal/foto', { body, koppen: { 'Content-Type': 'application/octet-stream' }, wachttijd: I.fotoWachttijd });
          // Geen antwoord binnen de wachttijd: misschien staat hij er al. Niet zelf opnieuw; de foto gaat uit de balk.
          if (r.status === 504) { zetFoto(null); T().toast(T().fout('foto_onzeker')); return; }
        } else if (bewerkTs) {
          r = await T().api('api/kanaal/bewerk', { body: { ts: bewerkTs, tekst } });
        } else {
          r = await T().api('api/kanaal/bericht', { body: { tekst, ...(draad && { draad }) } });
        }
      } finally {
        bezig = false;
        zegStatus('');
        werkKnoppenBij();
      }
      if (!r.ok) {
        if (r.status === 401) return;
        if (r.data.fout === 'geen_slack' || r.data.fout === 'opnieuw_koppelen') { koppelVel(r.data.fout); return; }
        T().toast(r.fout);
        return;
      }
      const bewerkt = !!bewerkTs;
      if (commando) bewaarRecent(ruw);
      leeg();
      if (commando) opCommando(r.data.effecten || []);
      else opGeplaatst({ ts: r.data.ts, bewerkt });
    }

    // ── Tikken en typen ──
    el.addEventListener('click', (ev) => {
      const t = ev.target.closest('button');
      if (!t || t.disabled) return;
      if (t === stuur) verstuur();
      else if (t === fotoKnop) bestandVeld.click();
      else if (t === commandoKnop) zetCommando();
      else if (t.classList.contains('hulp')) kiesHulp(Number(t.dataset.i));
      else if (t.classList.contains('noem')) kiesNoem(t.dataset.id);
      else if (t.classList.contains('invoer-foto-weg')) zetFoto(null);
      else if (t.classList.contains('invoer-annuleer')) leeg();
      else if (t.classList.contains('invoer-koppelknop')) window.Aanmelden.koppelSlack();
      else if (t.classList.contains('invoer-alleen-commando')) {
        alleenCommando = true;
        zetStand();
        if (!ta.value) ta.value = '/kroketgod ';
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        groei();
        werkKnoppenBij();
        werkLijstBij();
      }
    });
    // Een tik op de lijst of de /-knop haalt de focus niet uit het tekstvak: zo blijft het toetsenbord open.
    lijst.addEventListener('mousedown', (ev) => ev.preventDefault());
    commandoKnop.addEventListener('mousedown', (ev) => ev.preventDefault());
    bestandVeld.addEventListener('change', () => {
      const f = bestandVeld.files && bestandVeld.files[0];
      if (!f) return;
      if (f.size > MAX_FOTO) { bestandVeld.value = ''; T().toast(T().fout('te_groot')); return; }
      zetFoto(f);
      ta.focus();
    });
    ta.addEventListener('input', () => { groei(); werkKnoppenBij(); werkLijstBij(); });
    ta.addEventListener('click', werkLijstBij);
    // De cursor met de pijltjes verplaatsen (een computer): de lijst volgt.
    ta.addEventListener('keyup', (ev) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) werkLijstBij(); });
    // Weg uit het veld (de focus elders): de commandohulp gaat dicht. Pas na een tel, zodat een tik op de lijst eerst
    // landt (kiesHulp zet de focus terug).
    ta.addEventListener('blur', () => setTimeout(() => { if (modus === 'hulp' && document.activeElement !== ta) sluitLijst(); }, 250));
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { if (!lijst.hidden) sluitLijst(); else if (bewerkTs) leeg(); return; }
      if (ev.isComposing) return;
      if (modus === 'hulp' && hulp.keuzes.length) {
        const n = hulp.keuzes.length;
        if (ev.key === 'ArrowDown') { ev.preventDefault(); zetActief(hulp.actief < 0 ? 0 : hulp.actief + 1); return; }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); zetActief(hulp.actief < 0 ? n - 1 : hulp.actief - 1); return; }
        if (ev.key === 'Tab' && !ev.shiftKey) { ev.preventDefault(); kiesHulp(hulp.actief >= 0 ? hulp.actief : 0); return; }
        // Enter kiest alleen wat met de pijltjes gekozen is; anders verstuurt hij, zoals altijd.
        if (ev.key === 'Enter' && !ev.shiftKey && hulp.actief >= 0) { ev.preventDefault(); kiesHulp(hulp.actief); return; }
      }
      if (ev.key !== 'Enter' || ev.shiftKey) return;
      if (modus === 'noem') { ev.preventDefault(); kiesNoem(lijst.querySelector('.noem')?.dataset.id); return; }
      if (aanraak()) return; // op een telefoon is Enter een nieuwe regel, zoals in Berichten
      ev.preventDefault();
      verstuur();
    });

    zetStand();
    return { el, bewerk, leeg, zetStand, focus: () => ta.focus() };
  }

  window.KanaalInvoer = { maak, magPraten, koppelVel };
}());
