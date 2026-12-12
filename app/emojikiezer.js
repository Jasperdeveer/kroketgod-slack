// De Tempel: de emoji-kiezer (Het Kanaal, spec §5). Een vel van onderen met de laatst gebruikte bovenaan, de eigen
// kluis en alle standaard-emoji, en zoeken op naam. De kaart met standaard-emoji (app/emoji-namen.json, 121 KB) is
// ook nodig om :naam: in berichten en reacties als teken te tonen: Het Kanaal haalt hem daarom één keer per sessie,
// na zijn eerste beeld (kanaal.js laad), en anders de kiezer zodra hij opengaat. opmaak.js krijgt hem via zetTekens.
// De kluis: de eigen emoji uit de laatste Home (Tempel.ctx.emoji) plus de namen die al als reactie voorbijkwamen
// (een reactie die geen standaard-emoji is, kan alleen uit de kluis komen). Een eigen lijst-API is er niet.
// Alles wat hier HTML wordt, komt uit opmaak.js (emojiHtml); de rest is DOM.

'use strict';

(function () {
  const T = () => window.Tempel;
  const O = window.Opmaak;
  const RECENT = 'kg_emoji_recent';
  const MAX_RECENT = 24;
  const EMOJI_NAAM = /^[a-z0-9_+-]{1,64}$/;

  // ── De kaart ──
  let kaart = null;
  let belofte = null;
  function laad() {
    if (kaart) return Promise.resolve(kaart);
    if (!belofte) {
      belofte = T().api('emoji-namen.json').then((r) => {
        belofte = null;
        if (!r.ok || !r.data || typeof r.data !== 'object') return null;
        kaart = r.data;
        O.zetTekens(kaart);
        document.dispatchEvent(new Event('tempel:emoji'));
        return kaart;
      });
    }
    return belofte;
  }

  // ── De kluis ──
  // Reacties kunnen binnenkomen vóór de kaart: of een naam standaard is, telt pas in kluis() (de kiezer wacht op de kaart).
  const gezien = new Set();
  function zieKluis(naam) {
    if (typeof naam === 'string' && EMOJI_NAAM.test(naam)) gezien.add(naam);
  }
  function kluis() {
    const uitHome = Object.keys(T().ctx.emoji || {});
    const eigen = [...gezien].filter((n) => !(kaart && O.emojiTeken(n)));
    return [...new Set([...uitHome, ...eigen])].filter((n) => EMOJI_NAAM.test(n)).sort();
  }
  // De context voor opmaak.js: de kluis uit de Home, en voor een naam die alleen als reactie bestaat zijn eigen pad.
  // Dat pad pas als de kaart er is: anders vroeg elke standaard-emoji eerst een plaatje op dat niet bestaat (404).
  function ctxVoor(naam) {
    const emoji = { ...(T().ctx.emoji || {}) };
    if (kaart && !Object.hasOwn(emoji, naam) && EMOJI_NAAM.test(naam)) emoji[naam] = `/app/emoji/${naam}`;
    return { emoji };
  }

  // Een emoji als element: het teken, of het plaatje uit de kluis; lukt het plaatje niet, dan :naam: als tekst.
  function element(naam, klasse = 'emoji') {
    const el = document.createElement('span');
    el.className = klasse;
    const html = O.emojiHtml(naam, ctxVoor(naam));
    if (html) el.innerHTML = html;
    else el.textContent = `:${naam}:`;
    el.querySelector('img')?.addEventListener('error', () => { el.textContent = `:${naam}:`; }, { once: true });
    return el;
  }

  // ── Laatst gebruikt ──
  function recent(n = MAX_RECENT) {
    let lijst = [];
    try { lijst = JSON.parse(localStorage.getItem(RECENT)) || []; } catch { /* kapot: opnieuw */ }
    return (Array.isArray(lijst) ? lijst : []).filter((x) => typeof x === 'string' && EMOJI_NAAM.test(x.replace(/::skin-tone-[2-6]$/, ''))).slice(0, n);
  }
  function onthoud(naam) {
    const lijst = [naam, ...recent().filter((x) => x !== naam)].slice(0, MAX_RECENT);
    try { localStorage.setItem(RECENT, JSON.stringify(lijst)); } catch { /* vol: dan niet */ }
  }

  // ── Het raster ──
  // Eén keer gebouwd (bijna 1.900 knoppen) en daarna hergebruikt. Per teken één knop; zoeken kent ook de aliassen.
  let alle = null;
  function bouwAlle() {
    if (alle) return alle;
    const perTeken = new Map();
    for (const [naam, teken] of Object.entries(kaart)) {
      if (naam.includes('::skin-tone-')) continue;
      const k = perTeken.get(teken);
      if (k) k.namen.push(naam);
      else perTeken.set(teken, { teken, namen: [naam] });
    }
    alle = document.createElement('div');
    alle.className = 'emoji-raster';
    // De kaart heeft geen categorieën: gezichten eerst, dan de rest van de plaatjes, symbolen en vlaggen achteraan.
    const rang = (t) => {
      const c = t.codePointAt(0);
      if (c >= 0x1F600 && c <= 0x1F64F) return 0;
      if (c >= 0x1F910 && c <= 0x1F9FF) return 1;
      if (c >= 0x1F300 && c <= 0x1F6FF) return 2;
      if (c >= 0x1F1E6 && c <= 0x1F1FF) return 4;
      return 3;
    };
    const volgorde = [...perTeken.values()].sort((a, b) => rang(a.teken) - rang(b.teken) || a.teken.codePointAt(0) - b.teken.codePointAt(0));
    for (const { teken, namen } of volgorde) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'emoji-knop';
      b.dataset.naam = namen[0];
      b.dataset.zoek = namen.join(' ').replace(/_/g, ' ');
      b.setAttribute('aria-label', namen[0].replace(/_/g, ' '));
      b.textContent = teken;
      alle.append(b);
    }
    return alle;
  }

  function knop(naam) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-knop';
    b.dataset.naam = naam;
    b.dataset.zoek = naam.replace(/_/g, ' ');
    b.setAttribute('aria-label', naam.replace(/_/g, ' '));
    b.append(element(naam, 'emoji'));
    return b;
  }

  function groep(titel, namen) {
    const g = document.createElement('section');
    g.className = 'emoji-groep';
    const h = document.createElement('h3');
    h.className = 'emoji-groep-kop';
    h.textContent = titel;
    const raster = document.createElement('div');
    raster.className = 'emoji-raster';
    for (const n of namen) raster.append(knop(n));
    g.append(h, raster);
    return g;
  }

  // Open de kiezer; opKies(naam) volgt na een keuze (het vel is dan al dicht).
  async function open({ titel = 'Kies een emoji', opKies } = {}) {
    const inhoud = document.createElement('div');
    inhoud.className = 'emojikiezer';
    const zoek = document.createElement('input');
    zoek.type = 'search';
    zoek.className = 'invoer emoji-zoek';
    zoek.placeholder = 'Zoek een emoji';
    zoek.setAttribute('aria-label', 'Zoek een emoji');
    zoek.autocomplete = 'off';
    zoek.enterKeyHint = 'search';
    const wacht = document.createElement('p');
    wacht.className = 'emoji-wacht';
    wacht.textContent = 'De Kroket God zoekt zijn tekens bijeen…';
    inhoud.append(zoek, wacht);
    const vel = T().toonVel({ titel, inhoud });
    vel.el.classList.add('vel--emoji');

    inhoud.addEventListener('click', (ev) => {
      const b = ev.target.closest('.emoji-knop');
      if (!b) return;
      const naam = b.dataset.naam;
      onthoud(naam);
      vel.sluit();
      opKies?.(naam);
    });

    const k = await laad();
    if (!k) { wacht.textContent = T().fout('geen_verbinding'); return; }
    wacht.remove();
    const eerder = recent();
    const recentGroep = eerder.length ? groep('Laatst gebruikt', eerder) : null;
    const eigen = kluis();
    const kluisGroep = eigen.length ? groep('Uit de kluis', eigen) : null;
    const rest = document.createElement('section');
    rest.className = 'emoji-groep';
    const kop = document.createElement('h3');
    kop.className = 'emoji-groep-kop';
    kop.textContent = 'Alle tekens';
    const raster = bouwAlle();
    for (const b of raster.children) b.hidden = false; // een vorige zoektocht telt niet meer
    rest.append(kop, raster);
    const leeg = document.createElement('p');
    leeg.className = 'emoji-wacht';
    leeg.textContent = 'Zo’n teken kent de Kroket God niet.';
    leeg.hidden = true;
    inhoud.append(...[recentGroep, kluisGroep].filter(Boolean), rest, leeg);

    // Zoeken: de laatst gebruikte weg, in de kluis en het grote raster alleen wat past.
    const filter = (knoppen, q) => {
      let n = 0;
      for (const b of knoppen) { b.hidden = !!q && !b.dataset.zoek.includes(q); if (!b.hidden) n += 1; }
      return n;
    };
    zoek.addEventListener('input', () => {
      const q = zoek.value.trim().toLowerCase().replace(/^:|:$/g, '').replace(/_/g, ' ');
      if (recentGroep) recentGroep.hidden = !!q;
      kop.hidden = !!q;
      let n = filter(raster.children, q);
      if (kluisGroep) {
        const k = filter(kluisGroep.querySelectorAll('.emoji-knop'), q);
        kluisGroep.hidden = !k;
        n += k;
      }
      leeg.hidden = n > 0;
    });
  }

  window.Emojikiezer = { laad, open, recent, onthoud, element, zieKluis, ctxVoor };
}());
