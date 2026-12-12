// De Tempel: het invoerveld van Het Kanaal (spec §5, "Schrijven"), voor het kanaal en voor een draad.
// - tekst gaat ontsnapt zoals Slack (Opmaak.naarSlack): wat een lid als <@U…> of <!channel> typt, blijft tekst;
//   alleen een lid dat hij uit de @-lijst koos, wordt <@ID>
// - een tekst die met /kroketgod begint, gaat naar kanaal/commando
// - de fotoknop opent de fotorol of de camera; de foto gaat als één verzoek (een JSON-regel, "\n", de bytes),
//   met een lange wachttijd, de knoppen uit zolang hij loopt, en nooit vanzelf opnieuw (anders twee keer geplaatst)
// - bewerken van een eigen bericht gebeurt hier ook (kanaal.js roept bewerk(m) aan)
// - in stand slack zonder Slack-koppeling staat er "Koppel Slack om mee te praten", plus een knop voor alleen
//   /kroketgod: spelen mag wel
// Geen innerHTML: alles is DOM uit het sjabloon in index.html.

'use strict';

(function () {
  const T = () => window.Tempel;
  const I = window.TempelInstellingen;
  const O = window.Opmaak;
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
    if (draad) ta.placeholder = 'Antwoord in deze draad';

    let gekozen = []; // [{ naam, id }]: de mentions uit de @-lijst
    let foto = null; // het gekozen bestand
    let bewerkTs = null; // in bewerkmodus: de ts van het eigen bericht
    let alleenCommando = false; // stand slack zonder koppeling: alleen /kroketgod
    let bezig = false;

    // ── Hoe de balk eruitziet ──
    function zetStand() {
      const praten = magPraten();
      $('.invoer-koppel').hidden = praten || alleenCommando;
      $('.invoer-rij').hidden = !praten && !alleenCommando;
      fotoKnop.hidden = !praten || !!bewerkTs;
      if (!praten && alleenCommando) ta.placeholder = '/kroketgod …';
      werkKnoppenBij();
      opGrootte();
    }

    function werkKnoppenBij() {
      stuur.disabled = bezig || (!ta.value.trim() && !foto);
      fotoKnop.disabled = bezig;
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

    // ── @-lijst ──
    function sluitLijst() { lijst.hidden = true; lijst.textContent = ''; opGrootte(); }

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
      lijst.hidden = false;
      opGrootte();
      return undefined;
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
      const tekst = O.naarSlack(ruw, gekozen);
      const commando = !foto && !bewerkTs && COMMANDO.test(ruw.trim());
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
      else if (t.classList.contains('noem')) kiesNoem(t.dataset.id);
      else if (t.classList.contains('invoer-foto-weg')) zetFoto(null);
      else if (t.classList.contains('invoer-annuleer')) leeg();
      else if (t.classList.contains('invoer-koppelknop')) window.Aanmelden.koppelSlack();
      else if (t.classList.contains('invoer-alleen-commando')) {
        alleenCommando = true;
        zetStand();
        if (!ta.value) ta.value = '/kroketgod ';
        ta.focus();
        werkKnoppenBij();
      }
    });
    bestandVeld.addEventListener('change', () => {
      const f = bestandVeld.files && bestandVeld.files[0];
      if (!f) return;
      if (f.size > MAX_FOTO) { bestandVeld.value = ''; T().toast(T().fout('te_groot')); return; }
      zetFoto(f);
      ta.focus();
    });
    ta.addEventListener('input', () => { groei(); werkKnoppenBij(); zoekNoem(); });
    ta.addEventListener('click', zoekNoem);
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { if (!lijst.hidden) sluitLijst(); else if (bewerkTs) leeg(); return; }
      if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      if (!lijst.hidden) { ev.preventDefault(); kiesNoem(lijst.querySelector('.noem')?.dataset.id); return; }
      if (aanraak()) return; // op een telefoon is Enter een nieuwe regel, zoals in Berichten
      ev.preventDefault();
      verstuur();
    });

    zetStand();
    return { el, bewerk, leeg, zetStand, focus: () => ta.focus() };
  }

  window.KanaalInvoer = { maak, magPraten, koppelVel };
}());
