// De Tempel 2.0, De uitslag (spec §10): na elke actie komt het antwoord van de bot groot in beeld, in een vel.
// - de melding-effecten staan in een kaart "De Kroket God";
// - wat de bot tijdens de actie in het kanaal zette (het duel komt alleen daar), komt uit de live stroom van Het
//   Kanaal binnen: kanaal.js stuurt 'tempel:kanaal-berichten' met wat het net samenvoegde. Geen eigen fetch;
// - de toon (feest, somber, neutraal) volgt uit de punten vóór en na, nooit uit de tekst;
// - open- en push-effecten gaan gewoon naar Tempel.pasToe (het venster van de bot opent zoals altijd).
// De Tempel 3 (F5): de uitslag komt in het actievel zelf (vel), niet in een tweede vel. Alleen een echt spel (isSpel:
// duel, roof, troon uitdagen, offer, de weekvijand) heeft spanning (onthulling: de uitslag wacht tot de toon er is)
// en winst of verlies; al het andere (fluisteren, een klacht, een gunst, raadplegen) is een rustige bevestiging (rustig):
// de titel van de actie, het antwoord van de Kroket God en Klaar. opToon(toon) meldt de uitkomst voor de tegel (uitkomst.js).
// Het pure deel (toon, kanaalVanActie, uitslagKaarten, splits, isSpel) draait ook in Node (lib/appuitslag.test.js).
// Tijden: een Slack-ts is "seconden.microseconden"; vanaf en tot zijn milliseconden (Date.now()).
(function (root, fabriek) {
  'use strict';
  const api = fabriek(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Uitslag = api;
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const TS = /^\d{10}\.\d{6}$/;
  const LUISTER_MS = 6000;
  const ONTHUL_MAX = 4000; // komt de stand na het antwoord niet, dan onthult de uitslag na zoveel ms toch (neutraal)
  const getal = (n) => typeof n === 'number' && Number.isFinite(n);

  // Punten vóór en na. Is er één onbekend: neutraal, zonder verschil.
  function toon(vorige, nieuwe) {
    if (!getal(vorige) || !getal(nieuwe)) return { soort: 'neutraal', verschil: 0 };
    const verschil = nieuwe - vorige;
    return { soort: verschil > 0 ? 'feest' : verschil < 0 ? 'somber' : 'neutraal', verschil };
  }

  // Berichten van de bot (m.bot, gezet door kanaal.js) met een ts in [vanaf, tot] (ms), op tijd gesorteerd.
  // Tombstones en weggehaalde berichten (weg) tellen niet. tot mag ontbreken.
  function kanaalVanActie(berichten, { vanaf, tot } = {}) {
    if (!Array.isArray(berichten)) return [];
    return berichten
      .filter((m) => {
        if (!m || m.bot !== true || m.weg === true || m.subtype === 'tombstone' || !TS.test(String(m.ts))) return false;
        const ms = Number(m.ts) * 1000;
        return (!getal(vanaf) || ms >= vanaf) && (!getal(tot) || ms <= tot);
      })
      .sort((a, b) => Number(a.ts) - Number(b.ts));
  }

  // De melding-effecten als kaarten voor "De Kroket God".
  function uitslagKaarten(effecten) {
    const uit = [];
    for (const e of Array.isArray(effecten) ? effecten : []) {
      if (!e || e.soort !== 'melding') continue;
      const blocks = Array.isArray(e.blocks) && e.blocks.length ? e.blocks : null;
      if (!e.text && !blocks) continue;
      uit.push({ text: e.text || '', blocks });
    }
    return uit;
  }

  // Wat de uitslag toont en wat naar Tempel.pasToe gaat (alles behalve de meldingen). Alleen open/push: geen uitslag.
  // Helemaal geen effecten: wel, want de bot kan alleen in het kanaal gepost hebben.
  function splits(effecten) {
    const lijst = Array.isArray(effecten) ? effecten.filter(Boolean) : [];
    const kaarten = uitslagKaarten(lijst);
    const overig = lijst.filter((e) => e.soort !== 'melding');
    const alleenVenster = lijst.length > 0 && lijst.every((e) => e.soort === 'open' || e.soort === 'push');
    return { kaarten, overig, tonen: !alleenVenster };
  }

  // Is deze uitkomst (acties.js: { commando } of { actie }) een klap op de eindbaas? De knoppen op de weekvijand
  // (bamischijf_aanval, bamischijf_offer) en het commando aanval (ook "aanval offer"); een toon-commando nooit.
  const AANVAL_KNOPPEN = ['bamischijf_aanval', 'bamischijf_offer'];
  function isAanval(uit) {
    if (!uit || typeof uit !== 'object') return false;
    if (uit.actie && AANVAL_KNOPPEN.includes(uit.actie.action_id)) return true;
    return typeof uit.commando === 'string' && /^aanval(\s|$)/i.test(uit.commando.trim());
  }

  // Het grapje onder de kop (grapjes.js), of '' als er geen hoort. voor: de stand vlak vóór de klap (actiescherm.js laadt
  // hem bij een aanval eerst opnieuw); na: de stand na het herladen (dezelfde als voor: hij laadde niet opnieuw, dan
  // zeggen we niets).
  //   'eindbaas-geveld': alleen na een klap op de eindbaas (aanval, zie isAanval) terwijl de weekvijand er vóór de klap
  //     nog met HP stond, en hij in de verse stand weg is. De stand zegt niet of hij verslagen werd of ontsnapte: na een
  //     andere actie zegt zijn verdwijnen dus niets.
  //   'eindbaas-raak': na een klap op de eindbaas staat hij er nog, met minder HP dan vlak vóór de klap. Geen winst of
  //     verlies (een offer kost een punt, maar is geen nederlaag): de toon wordt 'raak' (toonNaKlap). Bleef zijn HP gelijk
  //     (de bot weigerde, of de stand zegt het nog niet), dan gelden de gewone regels.
  //   'uitslag-neutraal': de punten van voor en na zijn allebei bekend en gelijk (feest en somber hebben hun eigen kop).
  function grapSoort({ vorigePunten, voor, na, aanval = false } = {}) {
    if (!na || typeof na !== 'object' || na === voor) return '';
    const vijand = (s) => (s && typeof s === 'object' && s.vijand && typeof s.vijand === 'object' ? s.vijand : null);
    const v = vijand(voor);
    if (aanval === true && v && getal(v.hp) && v.hp > 0 && !vijand(na)) return 'eindbaas-geveld';
    const vn = vijand(na);
    if (aanval === true && v && getal(v.hp) && vn && getal(vn.hp) && vn.hp < v.hp) return 'eindbaas-raak';
    const nu = na.ik && na.ik.punten;
    return getal(vorigePunten) && getal(nu) && nu === vorigePunten ? 'uitslag-neutraal' : '';
  }

  // Na het grapje: een klap die raak was, is geen winst of verlies (simulator 15 dec: eerst 'Onbeslist', met een offer zelfs
  // 'Verloren'). De toon wordt 'raak', met het verschil erbij (de kosten van een offer).
  function toonNaKlap(tn, soortGrap) {
    return soortGrap === 'eindbaas-raak' ? { soort: 'raak', verschil: tn.verschil } : tn;
  }

  // De kop van de uitslag: { kop, winst (het verschil, of null: geen regel), stijl (de klasse: feest, somber, neutraal) }.
  function kopVan(t = {}) {
    const n = getal(t.verschil) ? t.verschil : 0;
    if (t.soort === 'feest') return { kop: 'Gewonnen!', winst: n, stijl: 'feest' };
    if (t.soort === 'somber') return { kop: 'Verloren', winst: n, stijl: 'somber' };
    if (t.soort === 'raak') return { kop: 'Raak!', winst: n !== 0 ? n : null, stijl: 'neutraal' };
    return { kop: 'De uitslag', winst: null, stijl: 'neutraal' };
  }

  // Is deze uitkomst een echt spel, met kans of een tegenstander (Tempel 3, F5)? Dan spanning, en winst of verlies uit de
  // punten. Het casino niet: het commando opent alleen het venster waarin u speelt. De troon alleen bij uitdagen. De gok
  // niet: dat is een voorspelling, de uitslag komt later op de dag (fixronde 1).
  const SPEL = /^(duel|roof|offer|aanval|troon\s+uitdagen)(\s|$)/i;
  function isSpel(uit) {
    if (!uit || typeof uit !== 'object') return false;
    if (uit.actie) return AANVAL_KNOPPEN.includes(uit.actie.action_id);
    return typeof uit.commando === 'string' && SPEL.test(uit.commando.trim());
  }

  const api = { toon, kanaalVanActie, uitslagKaarten, splits, grapSoort, toonNaKlap, kopVan, isAanval, isSpel, LUISTER_MS, ONTHUL_MAX };
  if (typeof document === 'undefined') return api;

  // ── DOM ──
  const T = () => window.Tempel;
  function maak(tag, klasse, tekst) {
    const el = document.createElement(tag);
    if (klasse) el.className = klasse;
    if (tekst != null) el.textContent = tekst;
    return el;
  }

  function punten(n) {
    const abs = Math.abs(n);
    return `${n > 0 ? '+' : '−'}${abs} ${abs === 1 ? 'kroketpunt' : 'kroketpunten'}`;
  }

  function kaartVan(k, c) {
    const kaart = maak('section', 'uitslag-kaart kaart');
    kaart.append(maak('b', 'uitslag-van', 'De Kroket God'));
    const tekst = maak('div', 'uitslag-tekst kg-tekst');
    // Beide uitvoeren zijn veilig: opmaak.js en de bloklaag escapen alles voordat er opmaak bij komt.
    if (k.blocks) tekst.innerHTML = window.Tempellaag.tempelNaarHtml(k.blocks, { ...c, schermId: '', home: false });
    else tekst.innerHTML = window.Opmaak.opmaak(k.text, { ...c, sier: true });
    kaart.append(tekst);
    return kaart;
  }

  function berichtVan(m, c) {
    const kaart = maak('section', 'uitslag-kaart uitslag-kaart--kanaal kaart');
    kaart.append(maak('b', 'uitslag-van', 'In het kanaal'));
    const tekst = maak('div', 'uitslag-tekst kg-tekst');
    const blocks = (Array.isArray(m.blocks) ? m.blocks : []).filter((b) => b && b.type !== 'rich_text');
    if (m.text && !blocks.length) tekst.innerHTML = window.Opmaak.opmaak(m.text, { ...c, sier: true });
    if (blocks.length) {
      tekst.dataset.bron = 'bericht'; // de knoppen gaan via de actieroute, zoals in Het Kanaal
      tekst.dataset.ts = m.ts;
      tekst.innerHTML = window.Tempellaag.tempelNaarHtml(blocks, { ...c, schermId: '', home: false });
    }
    kaart.append(tekst);
    return kaart;
  }

  function confetti(houder) {
    houder.textContent = '';
    for (let i = 0; i < 28; i += 1) {
      const stuk = maak('i', `confetti-${i % 4}`);
      stuk.style.left = `${Math.round(Math.random() * 96)}%`;
      stuk.style.top = `${Math.round(Math.random() * 18)}%`;
      stuk.style.setProperty('--draai', `${Math.round(Math.random() * 360)}deg`);
      stuk.style.animationDelay = `${(Math.random() * 0.9).toFixed(2)}s`;
      stuk.style.animationDuration = `${(2.2 + Math.random() * 1.4).toFixed(2)}s`;
      houder.append(stuk);
    }
  }

  // De toon in de DOM: klasse, kop, puntenregel, grapje en confetti. De confetti tekent app.css alleen zonder
  // prefers-reduced-motion (anders blijft er geen stil strooisel staan).
  function zetToon(d, t, grap = '') {
    const k = kopVan(t);
    d.wortel.classList.remove('uitslag--feest', 'uitslag--somber', 'uitslag--neutraal');
    d.wortel.classList.add(`uitslag--${k.stijl}`);
    d.kop.textContent = k.kop;
    d.winst.hidden = k.winst === null;
    d.winst.textContent = k.winst === null ? '' : punten(k.winst);
    d.grap.hidden = !grap;
    d.grap.textContent = grap;
    if (t.soort === 'feest') confetti(d.confetti); else d.confetti.textContent = '';
  }

  // De rustige vorm: de titel van de actie als kop, geen punten, geen grapje, geen confetti.
  function zetRustig(d, titel) {
    d.kop.textContent = titel || 'Vernomen';
    d.winst.hidden = true;
    d.winst.textContent = '';
    d.grap.hidden = true;
    d.grap.textContent = '';
    d.confetti.textContent = '';
  }

  // Grapjes van de schil; laadde grapjes.js niet, dan geen grapje. Nooit twee keer hetzelfde na elkaar.
  const vorigeGrap = {};
  function grapje(soort) {
    if (!soort || !root.Grapjes) return '';
    vorigeGrap[soort] = root.Grapjes.kies(soort, vorigeGrap[soort]);
    return vorigeGrap[soort];
  }

  // Uitslag.open({ effecten, vorigePunten, terugNaar, vanaf?, aanval?, vorigeStand? })
  //   effecten: de effecten die de server na de actie gaf.
  //   vorigePunten: Tempel.stand.ik.punten vóór de actie (onbekend: neutraal).
  //   aanval: true als de actie een klap op de eindbaas was (isAanval); alleen dan kan het grapje 'eindbaas-geveld' zijn.
  //   vorigeStand: Tempel.stand op het moment van de tik (standaard: de stand bij het openen).
  //   terugNaar: 'Spelen' of { label: 'Spelen', op?: () => void }. op() volgt één keer zodra het vel dicht is, op welke manier
  //          ook (de knop, omlaag vegen, de laag, Sluiten): zo gaat het actiescherm eronder mee dicht en staat een actie die
  //          punten kost niet één tik van een herhaling af (eindreview M4).
  //   vanaf: ms waarop de actie werd verstuurd (standaard: nu min 5 s); bot-berichten in het kanaal vanaf dan
  //          tot LUISTER_MS na het openen komen erbij.
  // Tempel 3 (F5), allemaal optioneel:
  //   vel: { el, inhoud, sluit(), bijDicht(f) } het actievel: de uitslag vervangt daar de inhoud (geen tweede vel);
  //        bijDicht(f) roept f één keer als dat vel weg is, op welke manier ook.
  //   rustig: geen spel (isSpel): de kop is titel, geen punten, grapje of confetti, de knop "Klaar", geen stand nodig.
  //   onthulling: een element in vel.inhoud dat blijft staan tot de toon er is (of wachtMax ms voorbij zijn).
  //   opToon({ soort, verschil }): één keer, zodra de toon er is (rustig: meteen neutraal), ook als het vel al dicht is.
  // Geeft { el, sluit } terug, of null als er geen uitslag is (alleen open/push-effecten; een actievel gaat dan dicht).
  function open({
    effecten, vorigePunten, terugNaar, vanaf, aanval = false, vorigeStand,
    vel: actievel = null, rustig = false, titel = '', onthulling = null, opToon = null, wachtMax = ONTHUL_MAX,
  } = {}) {
    const s = splits(effecten);
    const t = T();
    if (!s.tonen) {
      if (actievel) actievel.sluit();
      t.pasToe(s.overig);
      return null;
    }

    const start = Date.now();
    const van = getal(vanaf) ? vanaf : start - 5000;
    const label = typeof terugNaar === 'string' ? terugNaar : terugNaar && terugNaar.label;
    const op = terugNaar && typeof terugNaar === 'object' ? terugNaar.op : null;

    const wortel = maak('div', rustig ? 'uitslag uitslag--rustig' : 'uitslag uitslag--neutraal');
    wortel.setAttribute('aria-live', 'polite');
    const d = {
      wortel,
      confetti: maak('div', 'uitslag-confetti'),
      kop: maak('h3', 'uitslag-kop'),
      winst: maak('p', 'uitslag-winst'),
      grap: maak('p', 'uitslag-grap'),
      kaarten: maak('div', 'uitslag-kaarten'),
      kanaal: maak('div', 'uitslag-kanaal'),
    };
    d.confetti.setAttribute('aria-hidden', 'true');
    d.kop.tabIndex = -1;
    const terug = maak('button', 'knop knop--hoofd knop--breed uitslag-terug', rustig ? 'Klaar' : label ? `Terug naar ${label}` : 'Terug');
    terug.type = 'button';
    wortel.append(d.confetti, d.kop, d.winst, d.grap, d.kaarten, d.kanaal, terug);
    // Dicht, op welke manier ook (Tempel.toonVel roept opDicht één keer): niet meer luisteren, en op() van de aanroeper.
    let stop = null;
    let wachtKlok = null;
    let opBerichten = null;
    let dicht = false;
    const opDicht = () => {
      if (dicht) return;
      dicht = true;
      clearTimeout(stop);
      clearTimeout(wachtKlok);
      if (opBerichten) document.removeEventListener('tempel:kanaal-berichten', opBerichten);
      if (typeof op === 'function') op();
    };
    let vel;
    if (actievel) {
      vel = actievel;
      if (onthulling) { wortel.hidden = true; vel.inhoud.append(wortel); } else { vel.inhoud.textContent = ''; vel.inhoud.append(wortel); }
      if (typeof vel.bijDicht === 'function') vel.bijDicht(opDicht);
    } else {
      vel = t.toonVel({ titel: rustig ? '' : 'De uitslag', inhoud: wortel, opDicht });
      vel.el.classList.add(rustig ? 'vel--actie' : 'vel--uitslag');
    }
    if (rustig) zetRustig(d, titel); else zetToon(d, { soort: 'neutraal', verschil: 0 });

    const c = t.ctx;
    for (const k of s.kaarten) d.kaarten.append(kaartVan(k, c));

    // De bot kan ook alleen in het kanaal gepost hebben: dan staat er na 6 seconden nog niets en zeggen we dat.
    let aantalKanaal = 0;
    const leeg = maak('p', 'uitslag-leeg', 'De Kroket God wacht op het kanaal…');
    const werkLeegBij = (klaar) => {
      const niets = !s.kaarten.length && !aantalKanaal;
      if (niets && !klaar) { if (!leeg.isConnected) d.kanaal.before(leeg); } else leeg.remove();
      if (niets && klaar) { leeg.textContent = 'De Kroket God heeft hier niets over te zeggen.'; d.kaarten.append(leeg); }
    };
    werkLeegBij(false);

    const gezien = new Map(); // ts → bericht; een bewerking vervangt, zo staat het laatste woord er
    opBerichten = (ev) => {
      for (const m of (ev.detail && ev.detail.berichten) || []) if (m && TS.test(String(m.ts))) gezien.set(m.ts, m);
      const lijst = kanaalVanActie([...gezien.values()], { vanaf: van, tot: start + LUISTER_MS });
      d.kanaal.textContent = '';
      for (const m of lijst) d.kanaal.append(berichtVan(m, t.ctx));
      aantalKanaal = lijst.length;
      werkLeegBij(false);
    };
    // Ging het actievel al dicht voor het antwoord er was (bijDicht riep opDicht meteen), dan niet meer luisteren.
    if (!dicht) {
      document.addEventListener('tempel:kanaal-berichten', opBerichten);
      stop = setTimeout(() => {
        document.removeEventListener('tempel:kanaal-berichten', opBerichten);
        werkLeegBij(true);
      }, LUISTER_MS);
    }

    const sluit = () => { vel.sluit(); opDicht(); };
    terug.addEventListener('click', sluit);

    // Eerst het vel, dan pas een venster van de bot erbovenop.
    if (s.overig.length) t.pasToe(s.overig);

    const meld = (x) => { if (typeof opToon === 'function') { try { opToon(x); } catch (e) { console.error(e); } } };
    const focus = () => d.kop.focus({ preventScroll: true }); // schermlezers lezen de kop voor, de rest volgt via aria-live
    if (rustig) {
      // Een bevestiging heeft geen toon: er komt geen stand voor (die laadt Tempel.tik na de effecten al).
      meld({ soort: 'neutraal', verschil: 0 });
      focus();
      return { el: vel.el, sluit };
    }

    // De onthulling (F5): de uitslag staat klaar onder de onthulling en komt pas als de toon er is. Duurt de stand te lang,
    // dan komt hij na wachtMax toch, neutraal; een toon die later komt, werkt hem nog bij.
    let onthuld = !onthulling;
    const onthul = () => {
      if (onthuld) return;
      onthuld = true;
      clearTimeout(wachtKlok);
      vel.inhoud.textContent = '';
      vel.inhoud.append(wortel);
      wortel.hidden = false;
      wortel.classList.add('uitslag--onthuld');
      focus();
    };
    if (onthulling && !dicht) wachtKlok = setTimeout(onthul, wachtMax);

    // De toon: de punten na de actie tegen die van ervoor; het grapje: ook de weekvijand van vóór de tik. De stand-lading
    // die Tempel.tik na het antwoord al begon (naEffecten) wordt gedeeld, er komt er geen achteraan (eindreview I2: de
    // server telt standladingen); liep er geen, dan begint deze er één.
    const voor = vorigeStand !== undefined ? vorigeStand : t.stand;
    Promise.resolve(t.laadStand({ achteraan: false })).catch(() => null).then(() => {
      const na = t.stand;
      const soortGrap = grapSoort({ vorigePunten, voor, na, aanval });
      const tn = toonNaKlap(toon(vorigePunten, na && na.ik && na.ik.punten), soortGrap);
      meld(tn);
      if (!vel.el.isConnected) { clearTimeout(wachtKlok); return; }
      zetToon(d, tn, grapje(soortGrap));
      onthul();
    });

    if (onthuld) focus();
    return { el: vel.el, sluit };
  }

  return { ...api, open };
}));
