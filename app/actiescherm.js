// De Tempel 2.0, het actiescherm (spec §6): één met de hand gebouwd scherm per commando of Home-knop, met een kop, de
// invoer (invoer.js, geen keuzelijst) en één grote knop. Bij tikken maakt naar() (acties.js) van de invoer een commando
// (/kroketgod …) of de bestaande Home-actie, precies zoals Slack hem stuurt (verzendVorm); daarna de uitslag (uitslag.js).
// Een { toon }-uitkomst zet het antwoord van de bot hier onder de knop, in plaats van de uitslag.
// De Tempel 3 (F5): het scherm is een klein vel van onderen (Tempel.toonVel, .vel--actie), geen geduwd scherm meer: er
// is dus ook niets om na de uitslag weg te halen (de tabbalk hing daar ooit op). Bij openen staat de slimme standaard al
// klaar (standaardVoor: kg_laatste, anders de rivaal; de knop zegt dan wat er gebeurt, knopZin). Een spel (Uitslag.isSpel)
// krijgt na de tik een korte onthulling in hetzelfde vel (verzoek en spanning tegelijk, minstens ONTHUL_MIN ms) en dan
// de uitslag; al het andere een rustige bevestiging. kg_laatste alleen na een geslaagde tik; de uitkomst gaat naar
// Uitkomst.bewaar (de regel onder de tegel op Vandaag en Spelen).
// De toestemming voor een Home-actie blijft bij de server (schermen.magActie): eerst een verse Home (Tempel.zorgVoorHome).
// Staat de knop er niet in, lukte die Home niet, of zegt de server 403 'niet getoond' of 410 (verlopen), dan één keer een
// nieuwe Home en één keer opnieuw; daarna de toast NIET_NU. Nooit een lus (Review Focus 2). Een andere 403 (poort dicht,
// herkomst) is een echte weigering: dan de zin van de server. Weigert de bot zelf, dan is dat een melding en staat die
// in de uitslag: de app weigert nooit zelf (Review Focus 4).
// Het pure deel (ledenVoor, veldHtml, uitkomstVan, maakCtx, verstuur) draait ook in Node (lib/appacties.test.js).
// Beveiliging: de HTML komt uit invoer.js of gaat door esc(); tekst van de bot door Opmaak.opmaak of de bloklaag.
// Laadt na opmaak.js, invoer.js en acties.js; Tempel, Navigatie, Uitslag, Uitkomst en Tempellaag pas bij gebruik.
(function (root, fabriek) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? fabriek(require('./opmaak.js'), require('./invoer.js'), require('./acties.js'))
    : fabriek(root.Opmaak, root.Invoer, root.Acties);
  if (node) module.exports = api;
  else root.Actiescherm = api;
}(typeof self !== 'undefined' ? self : this, function (Opmaak, Invoer, Acties) {
  'use strict';

  const { esc } = Opmaak;
  const NIET_NU = 'Deze actie kan nu niet. Trek de Tempel omlaag om te verversen.';
  // Een nieuwe Home helpt alleen als de server de Home niet (meer) kent: 410 (verlopen, 30 min of 10 schermen verder) of
  // 403 'niet getoond' (de knop staat niet in die Home). Elke andere 403 (poort dicht, herkomst, een buitenstaander) is
  // een echte weigering: die fout van de server toont het scherm zoals hij is.
  const herkansbaar = (r) => r.status === 410 || (r.status === 403 && !!r.data && r.data.fout === 'niet getoond');

  // De leden om uit te kiezen, uit de stand: zonder het lid zelf, tenzij het veld metZelf heeft.
  function ledenVoor(veld, stand) {
    const ik = stand && stand.ik && stand.ik.id;
    return ((stand && stand.leden) || []).filter((l) => l && (veld.metZelf || l.id !== ik));
  }

  // Eén veld als HTML: een kop (het label, anders de titel van het scherm) en de bouwsteen uit invoer.js. Het label is ook
  // de toegankelijke naam; veld.naam blijft de sleutel in leesWaarden. vooraf: { naam: waarde } die al gekozen is.
  function veldHtml(veld, { stand, titel = '', vooraf = {} } = {}) {
    const label = veld.label || titel;
    const naam = veld.naam;
    const v = vooraf[naam];
    let invoer = '';
    if (veld.soort === 'lid' || veld.soort === 'leden') {
      const leden = ledenVoor(veld, stand);
      const gekozen = v == null ? [] : v;
      invoer = veld.soort === 'lid' && veld.weergave === 'kaarten'
        ? Invoer.lidKaarten(leden, { naam, gekozen, label })
        : Invoer.ledenRaster(leden, { naam, meer: veld.soort === 'leden', gekozen, label });
    } else if (veld.soort === 'getal') {
      const grenzen = Invoer.grenzenUit({ min: veld.min, max: veld.max });
      // vooraf '' is bewust leeg (standaardVoor: een inzet bij 0 punten): een streepje, en de knop blijft uit.
      const waarde = v === '' ? null : Invoer.stap([v, veld.waarde, grenzen.min].find((x) => x != null), 0, grenzen);
      invoer = Invoer.getalKiezer({ naam, label, waarde, min: grenzen.min, max: grenzen.max, uitleg: veld.uitleg });
    } else if (veld.soort === 'keuze') {
      invoer = Invoer.keuzeKnoppen(veld.opties, { naam, gekozen: [v, veld.waarde].find((x) => x != null) ?? '', label }); // waarde: de vooraf gekozen optie
    } else if (veld.soort === 'tekst') {
      invoer = Invoer.tekstVak({ naam, hint: veld.hint, max: veld.max, label });
    }
    return `<section class="as-veld"><h3 class="as-label">${esc(label)}</h3>${invoer}</section>`;
  }

  function isLeeg(veld, w) {
    if (veld.soort === 'leden') return !Array.isArray(w) || !w.length;
    if (veld.soort === 'getal') return typeof w !== 'number' || !Number.isFinite(w);
    return w == null || String(w).trim() === '';
  }

  // De uitkomst van de invoer: { uit } als alles er is en naar() iets geldigs geeft; { leeg: [namen] } bij een leeg
  // verplicht veld (optioneel: true mag leeg); { fout } als naar() gooit of niets geldigs geeft. Alleen { uit } zet de
  // knop aan.
  function uitkomstVan(def, waarden, ctx) {
    const w = waarden || {};
    const leeg = (def.velden || []).filter((v) => !v.optioneel && isLeeg(v, w[v.naam])).map((v) => v.naam);
    if (leeg.length) return { leeg };
    let uit;
    try { uit = def.naar(w, ctx); } catch (fout) { return { fout }; }
    if (Acties.verzendVorm(uit, null).fout === 'onbekend') return { fout: new Error('geen uitkomst') };
    return { uit };
  }

  // De ctx voor naar(): naam(id) is de bijnaam zoals een mens hem typt (Tempel.ctx.namen, anders de stand), de stand,
  // en knop: { action_id, value? } van de Home-knop waarmee het scherm openging (Vandaag), of null.
  function maakCtx({ namen, stand, knop } = {}) {
    const k = knop && typeof knop === 'object' && knop.action_id
      ? Object.freeze(knop.value == null ? { action_id: String(knop.action_id) } : { action_id: String(knop.action_id), value: String(knop.value) })
      : null;
    return {
      stand: stand || null,
      knop: k,
      naam(id) {
        if (namen && Object.hasOwn(namen, id) && namen[id]) return String(namen[id]);
        const lid = ((stand && stand.leden) || []).find((l) => l && l.id === id);
        return (lid && lid.naam) || String(id);
      },
    };
  }

  // Van uitkomst naar antwoord van de server. weg: { zorgVoorHome() → Promise<bool>, herlaadHome() → Promise<bool>
  // (een nieuwe Home, ook als de oude nog vers is), homeBlokken() → blocks, tik(pad, body) → Promise<r> }.
  // Een commando of toon gaat meteen. Een actie: eerst een verse Home; is die er niet, staat de knop er niet in of zegt
  // de server 410 of 403 'niet getoond' (herkansbaar), dan één keer herladen en één keer opnieuw. Geeft { vorm, r }
  // (ook bij een andere weigering: r.fout is dan de zin van de server), of { fout: 'niet_in_home' } (het lukte ook na een
  // nieuwe Home niet) of { fout: 'onbekend' }.
  async function verstuur(uit, weg) {
    if (!uit || !uit.actie) {
      const vorm = Acties.verzendVorm(uit, null);
      return vorm.fout ? vorm : { vorm, r: await weg.tik(vorm.pad, vorm.body) };
    }
    for (let poging = 0; poging < 2; poging += 1) {
      const vers = await (poging === 0 ? weg.zorgVoorHome() : weg.herlaadHome());
      const vorm = vers ? Acties.verzendVorm(uit, weg.homeBlokken()) : { fout: 'niet_in_home' };
      if (vorm.fout === 'onbekend') return vorm;
      if (!vorm.fout) {
        const r = await weg.tik(vorm.pad, vorm.body);
        if (!herkansbaar(r)) return { vorm, r };
      }
    }
    return { fout: 'niet_in_home' };
  }

  // Vraagt een scherm meteen bij openen? Alleen een definitie zonder velden waarvan naar() een { toon } geeft (alleen lezen),
  // en niet met meteen: false: een commando dat een LLM-aanroep of iets anders kost (missie), vraagt pas na een tik (eindreview M5).
  function vraagtMeteen(def, ctx) {
    if (!def || typeof def !== 'object' || def.meteen === false) return false;
    if (Array.isArray(def.velden) && def.velden.length) return false;
    const u = uitkomstVan(def, {}, ctx);
    return !!u.uit && typeof u.uit.toon === 'string';
  }

  // Wat al gekozen staat bij openen: def.vooraf(ctx) (bijv. vanaf welke Home-knop, ctx.knop), en daaroverheen wat de aanroeper
  // meegeeft. Een vooraf die gooit of geen object geeft, telt niet.
  function voorafVan(def, ctx, vooraf = {}) {
    let eigen = {};
    if (def && typeof def.vooraf === 'function') {
      try {
        const v = def.vooraf(ctx);
        if (v && typeof v === 'object') eigen = v;
      } catch (e) { eigen = {}; }
    }
    return { ...eigen, ...(vooraf || {}) };
  }

  // ── De slimme standaard (Tempel 3, F5): wat al gekozen staat als het vel opengaat ──
  // Het geheugen staat per toestel in localStorage kg_laatste: { [def.id]: { lid?, leden?, aantal?, keuze? } }, alleen
  // geschreven na een geslaagde tik (stuur, r.ok) en gewist bij uitloggen (VAN_HET_LID in app.js). Zonder geheugen: de
  // tegenstander is het lid direct boven u in de ranglijst (anders direct onder u), een getal de waarde of het minimum
  // van het veld. Een voorinvulling, geen afdwinging: wat de bot weigert, weigert de bot (Review Focus 4).
  const PLAFOND_INZET = 10; // het Vetbad: hoogstens 10 per offer, en hoogstens de helft van uw bezit (index.js voerOffer)
  const MAX_LAATSTE = 40;
  const LAATSTE = 'kg_laatste';

  // Het lid direct boven u in de ranglijst (stand.leden staat op punten, hoogste eerst), anders direct onder u; null als
  // u er niet in staat of alleen bent.
  function rivaalVan(stand) {
    const leden = ((stand && stand.leden) || []).filter((l) => l && l.id);
    const ik = stand && stand.ik && stand.ik.id;
    const i = leden.findIndex((l) => l.id === ik);
    if (i < 0) return null;
    const r = leden[i - 1] || leden[i + 1];
    return r ? String(r.id) : null;
  }

  // standaardVoor(def, stand, laatste) → { naam: waarde } voor openDef (de vooraf van de definitie en van de aanroeper
  // winnen). Per soort veld telt het eerste veld van die soort. Een veld met een eigen waarde (troon: aanschouwen, aanval:
  // gewoon, fluister: met naam) houdt die bewuste standaard: wat extra kost, kiest u zelf. Leden alleen als ze nog in
  // stand.leden staan (en niet uzelf, tenzij metZelf). Een inzet (veld.inzet) hoogstens min(10, helft van uw punten) en
  // minstens het minimum van het veld; bij 0 punten '' (bewust leeg: geen voorinvulling).
  function standaardVoor(def, stand, laatste) {
    const uit = {};
    const g = laatste && typeof laatste === 'object' ? laatste : {};
    const gezien = new Set();
    for (const veld of (def && Array.isArray(def.velden) ? def.velden : [])) {
      if (!veld || gezien.has(veld.soort)) continue;
      gezien.add(veld.soort);
      if (veld.waarde != null) continue;
      const mag = () => new Set(ledenVoor(veld, stand).map((l) => String(l.id)));
      if (veld.soort === 'lid') {
        const m = mag();
        if (g.lid != null && m.has(String(g.lid))) uit[veld.naam] = String(g.lid);
        else if (veld.tegenstander) {
          const r = rivaalVan(stand);
          if (r && m.has(r)) uit[veld.naam] = r;
        }
      } else if (veld.soort === 'leden') {
        const m = mag();
        const ids = [...new Set((Array.isArray(g.leden) ? g.leden : []).map(String))].filter((id) => m.has(id));
        if (ids.length) uit[veld.naam] = ids;
      } else if (veld.soort === 'getal') {
        const grenzen = Invoer.grenzenUit({ min: veld.min, max: veld.max });
        let n = typeof g.aantal === 'number' && Number.isFinite(g.aantal) ? g.aantal : grenzen.min;
        if (veld.inzet) {
          const p = Number(stand && stand.ik && stand.ik.punten);
          if (stand && stand.ik && Number.isFinite(p)) {
            if (p <= 0) { uit[veld.naam] = ''; continue; }
            n = Math.min(n, Math.max(grenzen.min, Math.min(PLAFOND_INZET, Math.floor(p / 2))));
          }
        }
        uit[veld.naam] = Invoer.stap(n, 0, grenzen);
      } else if (veld.soort === 'keuze') {
        const opties = (veld.opties || []).map((o) => String(o && typeof o === 'object' ? o.waarde : o));
        if (g.keuze != null && opties.includes(String(g.keuze))) uit[veld.naam] = String(g.keuze);
      }
    }
    return uit;
  }

  // Wat er na een geslaagde tik onthouden wordt: per soort het eerste veld, nooit tekst, en nooit een veld met een eigen
  // waarde (fluister anoniem, troon, aanval): dat wordt nooit voorgevuld (standaardVoor), en {keuze:'ja'} zou op dit
  // toestel een spoor zijn dat dit lid anoniem fluisterde (fixronde 1). null als er niets is.
  function laatsteUit(def, waarden) {
    const uit = {};
    const w = waarden || {};
    for (const veld of (def && Array.isArray(def.velden) ? def.velden : [])) {
      if (!veld || veld.waarde != null) continue;
      const v = w[veld.naam];
      if (veld.soort === 'lid' && !('lid' in uit) && v != null && v !== '') uit.lid = String(v);
      else if (veld.soort === 'leden' && !('leden' in uit) && Array.isArray(v) && v.length) uit.leden = v.map(String);
      else if (veld.soort === 'getal' && !('aantal' in uit) && typeof v === 'number' && Number.isFinite(v)) uit.aantal = v;
      else if (veld.soort === 'keuze' && !('keuze' in uit) && v != null && v !== '') uit.keuze = String(v);
    }
    return Object.keys(uit).length ? uit : null;
  }

  // kg_laatste lezen (tekst of object); wat geen object per definitie is, telt niet.
  function leesLaatste(ruw) {
    let o = ruw;
    if (typeof ruw === 'string') { try { o = JSON.parse(ruw); } catch (e) { o = null; } }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)));
  }

  // kg_laatste na een geslaagde tik: de nieuwste achteraan, hoogstens MAX_LAATSTE definities.
  function metLaatste(ruw, id, laatste) {
    const o = leesLaatste(ruw);
    if (!id || !laatste) return o;
    delete o[id];
    o[id] = laatste;
    const sleutels = Object.keys(o);
    for (const k of sleutels.slice(0, Math.max(0, sleutels.length - MAX_LAATSTE))) delete o[k];
    return o;
  }

  // De tekst op de grote knop als alles is ingevuld: def.zin (wat er gebeurt, "Daag Bravo uit"), anders knopTekst.
  function knopZin(def, waarden, ctx, homeBlokken) {
    if (def && typeof def.zin === 'function') {
      try {
        const z = String(def.zin(waarden || {}, ctx) || '').trim();
        if (z) return z;
      } catch (e) { /* dan de gewone knoptekst */ }
    }
    return Acties.knopTekst(def, ctx, homeBlokken);
  }

  // Het gekozen lid in beeld, met de eigen scroll van het vel (fixronde 1): nooit de browser naar het element laten
  // scrollen, dat op iOS ook het venster kan verschuiven (de bekende toestand waarin tikken 62 px verspringen).
  // zicht: { top: scrollTop, hoog: wat er van de inhoud te zien is }, kaart: { top, hoog } in dezelfde maat (vanaf het
  // begin van de inhoud). → de nieuwe scrollTop, of null als de kaart al in beeld is (of er nog geen opmaak is).
  const SCROLL_MARGE = 12;
  function scrollVoorKeuze({ zicht, kaart } = {}) {
    const g = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!zicht || !kaart || ![zicht.top, zicht.hoog, kaart.top, kaart.hoog].every(g) || zicht.hoog <= 0) return null;
    if (kaart.top < zicht.top) return Math.max(0, kaart.top - SCROLL_MARGE);
    if (kaart.top + kaart.hoog > zicht.top + zicht.hoog) return kaart.top + kaart.hoog - zicht.hoog + SCROLL_MARGE;
    return null;
  }

  const api = {
    ledenVoor, veldHtml, uitkomstVan, maakCtx, verstuur, vraagtMeteen, voorafVan, NIET_NU,
    rivaalVan, standaardVoor, laatsteUit, leesLaatste, metLaatste, knopZin, LAATSTE, scrollVoorKeuze,
  };
  if (typeof document === 'undefined') return api;

  // ── DOM ──
  const T = () => window.Tempel;
  const N = () => window.Navigatie;
  function maak(tag, klasse, tekst) {
    const el = document.createElement(tag);
    if (klasse) el.className = klasse;
    if (tekst != null) el.textContent = tekst;
    return el;
  }

  // De naam van de huidige tab zoals op de tabknop ("Spelen", "Het Rijk"), voor "Terug naar …" in de uitslag.
  function tabNaam() {
    const tab = N() && N().huidigeTab();
    const el = tab ? document.querySelector(`.tabknop[data-tab="${CSS.escape(tab)}"] .tabknop-naam`) : null;
    return el ? el.textContent : '';
  }

  const wegVia = (t) => ({
    zorgVoorHome: () => t.zorgVoorHome(),
    herlaadHome: () => t.zorgVoorHome({ opnieuw: true }),
    homeBlokken: () => t.homeBlokken,
    tik: (pad, body) => t.tik(pad, body),
  });

  // Een antwoord van de bot als kaart "De Kroket God", zoals in de uitslag. Een melding met knoppen houdt zijn schermId,
  // zodat die knoppen via de actieroute werken, net als in een melding op Vandaag.
  function kaartVan(e, c) {
    const kaart = maak('section', 'uitslag-kaart kaart');
    kaart.append(maak('b', 'uitslag-van', 'De Kroket God'));
    const tekst = maak('div', 'uitslag-tekst kg-tekst');
    // Beide uitvoeren zijn veilig: opmaak.js en de bloklaag escapen alles voordat er opmaak bij komt.
    if (Array.isArray(e.blocks) && e.blocks.length) {
      tekst.innerHTML = window.Tempellaag.tempelNaarHtml(e.blocks, { ...c, schermId: e.schermId || '', home: false });
    } else tekst.innerHTML = window.Opmaak.opmaak(e.text || '', { ...c, sier: true });
    kaart.append(tekst);
    return kaart;
  }

  // { toon }: de meldingen ter plekke, onder de knop. De rest (een venster van de bot: open, push) gaat naar pasToe.
  function toonAntwoord(doos, effecten) {
    const t = T();
    const lijst = Array.isArray(effecten) ? effecten.filter(Boolean) : [];
    const overig = lijst.filter((e) => e.soort !== 'melding');
    doos.textContent = '';
    for (const e of lijst) {
      if (e.soort === 'melding' && (e.text || (Array.isArray(e.blocks) && e.blocks.length))) doos.append(kaartVan(e, t.ctx));
    }
    if (!doos.firstChild && !overig.some((e) => e.soort === 'open' || e.soort === 'push')) {
      doos.append(maak('p', 'as-stil', 'De Kroket God heeft het vernomen.'));
    }
    if (overig.length) t.pasToe(overig);
  }

  // Eén tik, van uitkomst tot uitslag (of het antwoord ter plekke). Geeft true als de server hem aannam. De uitslag hoort
  // of het een klap op de eindbaas was (Uitslag.isAanval) en krijgt de stand van vlak vóór de klap mee: alleen zo kan hij
  // zeggen dat juist deze klap de weekvijand velde. Bij een aanval wordt die stand eerst ververst (wie de app uren open
  // liet staan, heeft een oude: de vijand kan intussen al gevallen of ontsnapt zijn). Loopt er al een lading, dan deelt
  // hij die (die begon ook vóór de klap); er komt er geen achteraan (eindreview I2).
  // Tempel 3 (F5), optioneel: vel (het actievel: de uitslag komt daarin), onthul ({ el, wacht }: de onthulling en de
  // belofte van haar minimale duur; de uitslag wacht daarop), titel (de kop van een bevestiging), onthouden ({ def,
  // waarden }: naar kg_laatste, alleen als de server hem aannam) en sleutel (waaronder de uitkomst bewaard wordt).
  async function stuur(uit, { vorigePunten, vanaf, terugNaar, antwoord, vel = null, onthul = null, titel = '', onthouden = null, sleutel = null }) {
    const t = T();
    const aanval = window.Uitslag.isAanval(uit);
    if (aanval) await Promise.resolve(t.laadStand({ achteraan: false })).catch(() => null);
    const vorigeStand = t.stand;
    const u = await verstuur(uit, wegVia(t));
    if (u.fout) { t.toast(u.fout === 'niet_in_home' ? NIET_NU : t.fout('hapert')); return false; }
    const { r, vorm } = u;
    if (!r.ok) { if (r.status !== 401) t.toast(r.fout); return false; }
    if (onthouden) onthoud(onthouden.def, onthouden.waarden);
    const effecten = (r.data && r.data.effecten) || [];
    if (vorm.toon && antwoord) { toonAntwoord(antwoord, effecten); return true; }
    if (onthul) await onthul.wacht;
    const spel = window.Uitslag.isSpel(uit);
    window.Uitslag.open({
      effecten, vorigePunten, terugNaar, vanaf, aanval, vorigeStand,
      vel, rustig: !spel, titel, onthulling: onthul ? onthul.el : null, opToon: bewaarder(sleutel, spel, vorigeStand),
    });
    return true;
  }

  // kg_laatste: na een geslaagde tik, per definitie (leden, aantal, keuze; nooit tekst).
  function onthoud(def, waarden) {
    const l = def && def.id ? laatsteUit(def, waarden) : null;
    if (!l) return;
    try { localStorage.setItem(LAATSTE, JSON.stringify(metLaatste(localStorage.getItem(LAATSTE), def.id, l))); } catch (e) { /* vol of privé: dan niet */ }
  }
  function laatsteVoor(id) {
    try { return leesLaatste(localStorage.getItem(LAATSTE))[id] || null; } catch (e) { return null; }
  }

  // De uitkomst voor de tegel (uitkomst.js): de toon van de uitslag, met de tegel van Vandaag van vlak vóór de tik. De toon
  // komt pas na een standlading; was er intussen een 401 (uitgelogd: alles van het lid is al gewist, Tempel.ik leeg), dan
  // wordt er niets meer bewaard (fixronde 1).
  function bewaarder(sleutel, spel, vorigeStand) {
    const U = window.Uitkomst;
    if (!sleutel || !U) return null;
    const acties = vorigeStand && vorigeStand.beurt && vorigeStand.beurt.acties;
    const tegel = U.tegelVoor(sleutel, acties, (id) => U.sleutelVoorKnop(id, Acties));
    return (tn) => {
      if (!T() || !T().ik) return;
      U.bewaar(sleutel, { ...U.uitkomstVan({ spel, ...(tn || {}) }), tijd: Date.now(), ...(tegel ? { tegel } : {}) });
    };
  }

  // ── De onthulling (F5): verzoek en spanning tegelijk ──
  // Minstens ONTHUL_MIN ms, en ONTHUL_KALM met minder beweging (of als de browser het niet zegt): dan beweegt er niets en
  // is het alleen een korte pauze. De zin past bij het spel; de uitslag zelf zegt daarna wat er gebeurde.
  const ONTHUL_MIN = 900;
  const ONTHUL_KALM = 150;
  const ONTHUL_ZIN = {
    duel: 'De zwaarden kruisen…',
    roof: 'U sluipt naar de schatkist…',
    offer: 'Het vet borrelt in het Vetbad…',
    aanval: 'U stormt op de weekvijand af…',
    troon: 'De troon kraakt…',
  };
  const ONTHUL_ICOON = { duel: '⚔️', roof: '🗝️', offer: '🫕', aanval: '🗡️', troon: '👑' };
  function onthulDuur() {
    const kalm = typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    return kalm ? ONTHUL_KALM : ONTHUL_MIN;
  }
  function maakOnthulling(id, icoon) {
    const o = maak('div', 'onthulling');
    o.setAttribute('role', 'status');
    const i = maak('span', 'onthulling-icoon', ONTHUL_ICOON[id] || icoon || '🎲');
    i.setAttribute('aria-hidden', 'true');
    o.append(i, maak('p', 'onthulling-zin', ONTHUL_ZIN[id] || 'De Kroket God weegt uw lot…'));
    return o;
  }
  const wacht = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

  // Het actievel: Tempel.toonVel met bijDicht (Uitslag hoort zo dat het dicht ging, op welke manier ook: Sluiten, vegen,
  // de laag, Klaar). Eén vel; de uitslag komt erin, er gaat er geen tweede overheen.
  function maakActievel(t, inhoud, label) {
    const wachtend = [];
    let dicht = false;
    const v = t.toonVel({ titel: '', inhoud, opDicht: () => { dicht = true; for (const f of wachtend.splice(0)) f(); } });
    v.el.classList.add('vel--actie');
    if (label) v.el.setAttribute('aria-label', label);
    return {
      el: v.el, inhoud: v.inhoud, sluit: v.sluit,
      get dicht() { return dicht; },
      bijDicht: (f) => { if (dicht) f(); else wachtend.push(f); },
    };
  }

  // Een veld met focus in het vel (het toetsenbord) gaat eerst uit focus: zo hoort de rest van de app (focusout) dat het
  // toetsenbord weggaat, ook als het veld daarna verdwijnt.
  function uitFocus(el) {
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    if (a && a !== document.body && el && typeof el.contains === 'function' && el.contains(a) && typeof a.blur === 'function') a.blur();
  }

  const puntenNu = () => { const s = T().stand; return s && s.ik ? s.ik.punten : undefined; };

  // Actiescherm.open(id, { vooraf, knop }) (openDef(def, …) met een losse definitie) → het vel (element), of null als er geen definitie met die id is.
  //   vooraf: { naam: waarde } die al gekozen is, bijv. { tegen: 'UB' } vanaf de kaart van dat lid.
  //   knop: { action_id, value? } van de Home-knop waarmee het scherm opengaat (Vandaag); naar() leest hem als
  //   ctx.knop, bv. de lid-id uit claim_vergeven_UB bij een voorvoegsel (knop:claim_*). Zonder knop is ctx.knop null.
  // De grote knop staat uit zolang een verplicht veld leeg is, naar() gooit, of er een verzoek loopt. Wat al gekozen
  // staat: de slimme standaard (standaardVoor), en daaroverheen def.vooraf en de vooraf van de aanroeper.
  function open(id, opties = {}) {
    const def = Acties.ACTIES.find((d) => d.id === id);
    if (!def) { T().toast(T().fout('hapert')); return null; }
    return openDef(def, opties);
  }

  // Dezelfde weg voor een definitie die niet in Acties.ACTIES staat (Spelen: een commando zonder eigen scherm).
  function openDef(def, { vooraf: meegegeven = {}, knop: vanKnop = null } = {}) {
    const t = T();
    const velden = Array.isArray(def.velden) ? def.velden : [];
    const laatste = def.id ? laatsteVoor(def.id) : null;
    let vooraf = {};

    const wortel = maak('div', 'inhoud actiescherm');
    const kop = maak('div', 'as-kop');
    if (def.icoon) {
      const icoon = maak('span', 'as-icoon', def.icoon);
      icoon.setAttribute('aria-hidden', 'true');
      kop.append(icoon);
    }
    kop.append(maak('p', 'as-titel', def.titel || ''));
    const veldenEl = maak('div', 'as-velden');
    const knop = maak('button', 'knop knop--hoofd knop--breed knop--groot as-knop', def.knop || def.titel || 'Verstuur');
    knop.type = 'button';
    knop.disabled = true;
    const antwoord = maak('div', 'as-antwoord');
    antwoord.setAttribute('aria-live', 'polite');
    wortel.append(kop, veldenEl, knop, antwoord);

    let bezig = false;
    let getekend = false;
    const ctx = () => maakCtx({ namen: t.ctx && t.ctx.namen, stand: t.stand, knop: vanKnop });
    const nu = () => {
      const waarden = Invoer.leesWaarden(veldenEl);
      return { waarden, ...uitkomstVan(def, waarden, ctx()) };
    };
    // Is alles ingevuld, dan zegt de knop wat er gebeurt ("Daag Bravo uit"); anders de gewone knoptekst.
    const werkBij = () => {
      const u = getekend ? nu() : null;
      knop.textContent = u && u.uit ? knopZin(def, u.waarden, ctx(), t.homeBlokken) : Acties.knopTekst(def, ctx(), t.homeBlokken);
      knop.disabled = bezig || !getekend || !(u && u.uit);
    };
    veldenEl.addEventListener('invoer', werkBij);
    veldenEl.addEventListener('input', werkBij);

    function tekenVelden() {
      vooraf = { ...standaardVoor(def, t.stand, laatste), ...voorafVan(def, ctx(), meegegeven) };
      veldenEl.innerHTML = velden.map((v) => veldHtml(v, { stand: t.stand, titel: def.titel, vooraf })).join('');
      for (const vak of veldenEl.querySelectorAll('textarea[data-naam]')) {
        const w = vooraf[vak.dataset.naam];
        if (w != null) vak.value = String(w);
      }
      getekend = true;
      werkBij();
      toonGekozen();
    }

    // Het gekozen lid in beeld (het raster van kaarten kan hoger zijn dan het vel): zichtbaar en met één tik te wijzigen.
    // Alleen de scroll van het vel zelf (.vel-inhoud) verschuift; de rechthoeken van kaart en inhoud schuiven tijdens het
    // inschuiven van het vel samen mee, dus het verschil klopt ook dan. De sticky knop dekt de onderkant af.
    function toonGekozen() {
      const aan = veldenEl.querySelector('[data-lid][aria-pressed="true"]');
      const rol = vel.inhoud;
      if (!aan || !rol || typeof aan.getBoundingClientRect !== 'function' || typeof rol.getBoundingClientRect !== 'function') return;
      const r = rol.getBoundingClientRect();
      const a = aan.getBoundingClientRect();
      const top = rol.scrollTop || 0;
      const nieuw = scrollVoorKeuze({
        zicht: { top, hoog: (rol.clientHeight || 0) - (knop.offsetHeight || 0) },
        kaart: { top: a.top - r.top + top, hoog: a.height },
      });
      if (nieuw != null) rol.scrollTop = nieuw;
    }

    const vel = maakActievel(t, wortel, def.titel || '');
    // "Terug naar Spelen" in de uitslag: alleen het vel gaat dicht, er is geen scherm om weg te halen.
    const terugNaar = { label: tabNaam() };

    async function druk() {
      const vanaf = Date.now();
      if (bezig || vel.dicht) return;
      const u = nu();
      if (!u.uit) { werkBij(); return; }
      bezig = true;
      werkBij();
      uitFocus(vel.el);
      // Een spel: het formulier wijkt voor de onthulling, het verzoek loopt intussen al.
      const spel = window.Uitslag.isSpel(u.uit) && !Acties.verzendVorm(u.uit, null).toon;
      let onthul = null;
      if (spel) {
        onthul = { el: maakOnthulling(def.id, def.icoon), wacht: wacht(onthulDuur()) };
        wortel.hidden = true;
        vel.inhoud.append(onthul.el);
      }
      let ok = false;
      try {
        ok = await stuur(u.uit, {
          vorigePunten: puntenNu(), vanaf, terugNaar, antwoord, vel, onthul,
          titel: def.titel || '', onthouden: { def, waarden: u.waarden }, sleutel: def.id || null,
        });
      } catch (err) {
        console.error(err);
        t.toast(t.fout('hapert'));
      } finally {
        if (!ok && onthul) { onthul.el.remove(); wortel.hidden = false; }
        bezig = false;
        werkBij();
      }
    }
    knop.addEventListener('click', druk);

    // Zonder stand nog geen leden: eerst de stand, dan de velden (anders een leeg raster).
    if (!t.stand && velden.some((v) => v.soort === 'lid' || v.soort === 'leden')) {
      Promise.resolve(t.laadStand()).catch(() => null).then(() => { if (!vel.dicht) tekenVelden(); });
    } else tekenVelden();

    // Een scherm zonder invoer dat alleen toont (ranglijst, kerfstok …): meteen vragen, behalve als dat iets kost (vraagtMeteen).
    if (vraagtMeteen(def, ctx())) druk();
    return vel.el;
  }

  // Een Home-knop zonder eigen definitie (vanuit de tabs): dezelfde weg, zonder velden. Twee tikken op dezelfde knop
  // terwijl de eerste loopt, worden er één. → Promise<boolean>: nam de server hem aan?
  // titel: de kop van de bevestiging (de tekst van de tegel). Een spel (de klap op de weekvijand) krijgt meteen een vel
  // met de onthulling; mislukt de tik, dan gaat dat weer dicht.
  const lopend = new Set();
  async function stuurHomeActie(actionId, { value, vorigePunten, terugNaar, titel = '' } = {}) {
    const sleutel = `${actionId}\0${value == null ? '' : value}`;
    if (lopend.has(sleutel)) return false;
    lopend.add(sleutel);
    const vanaf = Date.now();
    const uit = { actie: value == null ? { action_id: actionId } : { action_id: actionId, value } };
    const U = window.Uitkomst;
    let vel = null;
    let onthul = null;
    if (window.Uitslag.isSpel(uit)) {
      const id = U ? U.sleutelVoorKnop(actionId, Acties) : '';
      onthul = { el: maakOnthulling(id), wacht: wacht(onthulDuur()) };
      vel = maakActievel(T(), onthul.el, titel || 'De uitslag');
    }
    let ok = false;
    try {
      ok = await stuur(uit, {
        vorigePunten: vorigePunten !== undefined ? vorigePunten : puntenNu(),
        vanaf,
        terugNaar: terugNaar !== undefined ? terugNaar : tabNaam(),
        vel, onthul, titel, sleutel: U ? U.sleutelVoorKnop(actionId, Acties) : null,
      });
      return ok;
    } catch (err) {
      console.error(err);
      T().toast(T().fout('hapert'));
      return false;
    } finally {
      if (!ok && vel) vel.sluit();
      lopend.delete(sleutel);
    }
  }

  // Een keuze uit een keuzelijst van de Home (home_menu_*): dezelfde weg als stuurHomeActie. Het antwoord van de bot is
  // een venster (open): dat opent via Tempel.pasToe, er komt geen uitslagvel.
  async function stuurHomeKeuze(actionId, keuze, { vorigePunten, terugNaar } = {}) {
    const sleutel = `${actionId}\0keuze\0${keuze}`;
    if (lopend.has(sleutel)) return false;
    lopend.add(sleutel);
    const vanaf = Date.now();
    try {
      return await stuur({ actie: { action_id: actionId, keuze } }, {
        vorigePunten: vorigePunten !== undefined ? vorigePunten : puntenNu(),
        vanaf,
        terugNaar: terugNaar !== undefined ? terugNaar : tabNaam(),
      });
    } catch (err) {
      console.error(err);
      T().toast(T().fout('hapert'));
      return false;
    } finally {
      lopend.delete(sleutel);
    }
  }

  return { ...api, open, openDef, stuurHomeActie, stuurHomeKeuze };
}));
