// De Tempel: inloggen (spec §6). "Log in met Face ID" met een vindbare passkey, "Welkom" (/app/welkom#geheim) om met
// een uitnodiging een sleutel te smeden, en in stand slack ook "Log in met Slack" (fase 1). Voor een ingelogd lid:
// een sleutel erbij, en na een Slack-login zonder sleutel hoogstens één keer per week "Zet Face ID klaar".
// WebAuthn zonder bibliotheek (geen CDN, geen bouwstap): parseCreationOptionsFromJSON, parseRequestOptionsFromJSON en
// credential.toJSON() waar de browser ze kent, anders een eigen base64url-vertaling.
// login/opties telt op de server als een poging (10 per uur per IP, gedeeld met collega's op hetzelfde netwerk), dus
// die vragen we pas als het lid op de knop tikt, nooit bij het laden. Het geheim van een uitnodiging staat alleen in
// het geheugen: app.js haalt het uit de adresbalk voordat dit bestand het krijgt.

'use strict';

(function () {
  const I = window.TempelInstellingen;
  const $ = (id) => document.getElementById(id);
  const T = () => window.Tempel;
  let bezig = false;

  // ── base64url en de JSON-vorm van WebAuthn ──
  const b64 = {
    naar(buf) {
      let s = '';
      for (const x of new Uint8Array(buf)) s += String.fromCharCode(x);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    van(tekst) {
      const t = tekst.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
      return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
    },
  };
  const metId = (lijst) => (lijst || []).map((c) => ({ ...c, id: b64.van(c.id) }));

  function maakOpties(o) {
    if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o);
    return { ...o, challenge: b64.van(o.challenge), user: { ...o.user, id: b64.van(o.user.id) }, excludeCredentials: metId(o.excludeCredentials) };
  }

  function vraagOpties(o) {
    if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o);
    return { ...o, challenge: b64.van(o.challenge), allowCredentials: metId(o.allowCredentials) };
  }

  function alsJson(cred) {
    if (typeof cred.toJSON === 'function') {
      try { return cred.toJSON(); } catch { /* sommige wachtwoordbeheerders breken toJSON: hieronder zelf */ }
    }
    const r = cred.response;
    const uit = {
      id: cred.id, rawId: b64.naar(cred.rawId), type: cred.type,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: { clientDataJSON: b64.naar(r.clientDataJSON) },
    };
    if (cred.authenticatorAttachment) uit.authenticatorAttachment = cred.authenticatorAttachment;
    if (r.attestationObject) {
      uit.response.attestationObject = b64.naar(r.attestationObject);
      uit.response.transports = r.getTransports ? r.getTransports() : [];
    } else {
      uit.response.authenticatorData = b64.naar(r.authenticatorData);
      uit.response.signature = b64.naar(r.signature);
      if (r.userHandle) uit.response.userHandle = b64.naar(r.userHandle);
    }
    return uit;
  }

  const kanSleutels = () => !!(window.PublicKeyCredential && navigator.credentials);

  // Een nieuwe sleutel: opties van `pad`/opties, het toestel maakt hem (Face ID), en `pad`/klaar bewaart hem.
  // extra gaat in beide verzoeken mee (het geheim van de uitnodiging). Geeft null, of de foutzin.
  async function smeed(pad, extra = {}) {
    if (!kanSleutels()) return T().fout('geen_sleutels');
    const o = await T().api(`${pad}/opties`, { body: { ...extra } });
    if (!o.ok) return foutVan(o);
    let cred;
    try { cred = await navigator.credentials.create({ publicKey: maakOpties(o.data.opties) }); }
    catch (err) { return T().fout(err && err.name); }
    const k = await T().api(`${pad}/klaar`, { body: { ...extra, antwoord: alsJson(cred) } });
    return k.ok ? null : foutVan(k);
  }

  // De zin bij een mislukt verzoek tijdens het inloggen; een verlopen uitnodiging of te veel pogingen zegt meer.
  function foutVan(r) {
    if (r.status === 410) return T().fout('uitnodiging_verlopen');
    if (r.status === 429) return T().fout('te_veel_pogingen');
    return r.fout;
  }

  function zetFout(id, tekst) {
    $(id).textContent = tekst || '';
    $(id).hidden = !tekst;
  }

  // Eén stroom tegelijk; de knoppen in het inlogscherm staan dan uit.
  async function eenTegelijk(werk) {
    if (bezig) return;
    bezig = true;
    $('aanmelden').classList.add('bezig');
    try { await werk(); } catch (err) {
      console.error(err);
      zetFout($('welkom').hidden ? 'poort-fout' : 'welkom-fout', T().fout('hapert'));
    } finally {
      bezig = false;
      $('aanmelden').classList.remove('bezig');
    }
  }

  function naarBinnen() {
    if (/\/welkom$/.test(location.pathname)) history.replaceState(null, '', './');
    document.dispatchEvent(new Event('tempel:binnen'));
  }

  // ── Het inlogscherm ──
  async function toon(foutTekst) {
    poging = null;
    $('tempel').hidden = true;
    $('aanmelden').hidden = false;
    $('welkom').hidden = true;
    $('poort').hidden = false;
    $('login-keuze').hidden = false;
    $('login-wacht').hidden = true;
    $('code-form').hidden = true;
    $('terug-tempel').hidden = true;
    zetFout('poort-fout', foutTekst);
    $('slack-knop').hidden = (localStorage.getItem('kg_stand') || 'app') !== 'slack';
    const r = await T().api('stand');
    if (r.ok && r.data.stand) {
      localStorage.setItem('kg_stand', r.data.stand);
      $('slack-knop').hidden = r.data.stand !== 'slack';
    }
    // iOS laadt een beginscherm-app soms opnieuw terwijl het lid in Safari met Slack inlogt: dan peilen we verder.
    let p = null;
    try { p = JSON.parse(localStorage.getItem(POGING)); } catch { /* kapot: opnieuw beginnen */ }
    if (p && !$('slack-knop').hidden && Date.now() - p.tijd < 10 * 60_000) wachtOp(p);
  }

  async function faceId() {
    zetFout('poort-fout', '');
    if (!kanSleutels()) return zetFout('poort-fout', T().fout('geen_sleutels'));
    const o = await T().api('login/opties', { body: {} });
    if (!o.ok) return zetFout('poort-fout', foutVan(o));
    let cred;
    try { cred = await navigator.credentials.get({ publicKey: vraagOpties(o.data.opties) }); }
    catch (err) { return zetFout('poort-fout', T().fout(err && err.name === 'NotAllowedError' ? 'login_afgebroken' : err && err.name)); }
    const k = await T().api('login/klaar', { body: { antwoord: alsJson(cred) } });
    if (!k.ok) return zetFout('poort-fout', foutVan(k));
    return naarBinnen();
  }

  // ── Welkom: een uitnodiging wordt een sleutel ──
  let geheim = '';
  function welkom(g) {
    geheim = g || '';
    $('tempel').hidden = true;
    $('aanmelden').hidden = false;
    $('poort').hidden = true;
    $('welkom').hidden = false;
    $('welkom-klaar').hidden = true;
    $('welkom-knop').hidden = false;
    zetFout('welkom-fout', geheim ? '' : T().fout('geen_geheim'));
    $('welkom-knop').disabled = !geheim;
  }

  async function maakMijnSleutel() {
    zetFout('welkom-fout', '');
    const fout = await smeed('welkom', { geheim });
    if (fout) return zetFout('welkom-fout', fout);
    geheim = '';
    if (window.Installeren.losstaand()) return naarBinnen();
    // In de browser: eerst op het beginscherm zetten. Daar is de sessie van Safari er niet, de sleutel wel. Het adres
    // wordt nu al de Tempel zelf: zo zet "Zet op beginscherm" de Tempel neer, niet een gebruikte welkomstlink.
    history.replaceState(null, '', './');
    $('welkom-knop').hidden = true;
    $('welkom-klaar').hidden = false;
    const plek = $('welkom-installeren');
    plek.textContent = '';
    if (window.Installeren.toestel() !== 'anders') plek.append(window.Installeren.hulp());
    return undefined;
  }

  // ── Log in met Slack (fase 1, alleen in stand slack) ──
  const POGING = 'kg_poging'; // { id, url, tijd } in localStorage; niet geheim (het geheim zit in een HttpOnly-cookie)
  let poging = null;

  function stopPoging() {
    poging = null;
    localStorage.removeItem(POGING);
    $('login-keuze').hidden = false; // ook na koppelSlack: "Log in met Slack" is dan opnieuw proberen
    $('login-wacht').hidden = true;
    $('code-form').hidden = true;
  }

  // Al binnen, maar (nog) niet of niet meer goed gekoppeld (Het Kanaal: geen_slack, opnieuw_koppelen): dezelfde
  // Slack-poort, met een weg terug naar de Tempel. Klaar: binnen() haalt api/ik opnieuw (slackGekoppeld).
  // Eerst gaat elk open vel dicht (een draad, het koppelvel): een vel ligt boven alles, dus anders lag de poort eronder.
  function koppelSlack() {
    window.Tempel.sluitAlleVellen();
    $('tempel').hidden = true;
    $('aanmelden').hidden = false;
    $('welkom').hidden = true;
    $('poort').hidden = false;
    $('login-keuze').hidden = true;
    $('terug-tempel').hidden = false;
    zetFout('poort-fout', '');
    eenTegelijk(startSlack);
  }

  function terugNaarTempel() {
    poging = null;
    localStorage.removeItem(POGING);
    $('aanmelden').hidden = true;
    $('tempel').hidden = false;
  }

  // Slack opent in Safari (of een los venster); de Tempel vraagt intussen elke 2 s of de poging klaar is.
  async function startSlack() {
    zetFout('poort-fout', '');
    const r = await T().api('oauth/start', { body: {} });
    if (!r.ok) return zetFout('poort-fout', r.status === 429 ? T().fout('te_veel_pogingen') : T().fout('slack_poort'));
    wachtOp({ id: r.data.poging, url: r.data.url, tijd: Date.now() });
    window.open(r.data.url, '_blank');
    return undefined;
  }

  function wachtOp(p) {
    poging = p.id;
    localStorage.setItem(POGING, JSON.stringify(p));
    $('login-link').href = p.url; // houdt iOS het venster tegen, dan tikt het lid hier zelf
    $('login-keuze').hidden = true;
    $('login-wacht').hidden = false;
    $('code-form').hidden = true;
    peil(p.id);
  }

  async function peil(id) {
    if (id !== poging) return; // een nieuwere poging peilt zelf
    const r = await T().api(`oauth/status?poging=${encodeURIComponent(id)}`);
    if (id !== poging) return;
    if (r.data.status === 'klaar') { stopPoging(); naarBinnen(); return; }
    if (r.data.status === 'code') { // de callback landde buiten de app: het lid tikt de code over
      $('login-wacht').hidden = true;
      $('code-form').hidden = false;
      $('code').focus();
      return;
    }
    if (r.ok && r.data.status === 'onbekend') { stopPoging(); zetFout('poort-fout', T().fout('code_verlopen')); return; }
    setTimeout(() => peil(id), 2000);
  }

  async function stuurCode() {
    const r = await T().api('oauth/code', { body: { poging, code: $('code').value } });
    if (r.data.status === 'klaar') { $('code').value = ''; stopPoging(); naarBinnen(); return; }
    if (r.data.status === 'fout') {
      zetFout('poort-fout', `Die code klopt niet. Nog ${r.data.over} ${r.data.over === 1 ? 'poging' : 'pogingen'}.`);
      return;
    }
    if (r.ok) { stopPoging(); zetFout('poort-fout', T().fout('code_verlopen')); return; }
    zetFout('poort-fout', r.fout);
  }

  // ── Voor wie al binnen is ──
  // Een sleutel erbij op dit toestel (tab Ik). true als het lukte.
  async function sleutelErbij() {
    const fout = await smeed('api/passkey');
    if (fout) { T().toast(fout); return false; }
    T().toast('Uw sleutel is gesmeed. Voortaan opent de Tempel met één blik.');
    return true;
  }

  // In stand slack, gekoppeld en zonder sleutel: hoogstens één keer per week de vraag.
  const VRAAG = 'kg_faceid_vraag';
  function misschienFaceIdVragen(ik) {
    if (ik.stand !== 'slack' || !ik.slackGekoppeld || ik.passkeys.length) return;
    if (Date.now() - Number(localStorage.getItem(VRAAG) || 0) < I.faceIdVraag) return;
    localStorage.setItem(VRAAG, String(Date.now()));
    const inhoud = document.createElement('div');
    inhoud.className = 'faceidvraag';
    inhoud.innerHTML = `<div class="faceidvraag-icoon">${$('faceid-glyph').innerHTML}</div>`
      + '<p class="faceidvraag-titel">Zet Face ID klaar, voor als Slack verdwijnt</p>'
      + '<p>Nu opent u de Tempel met Slack. Valt Slack weg, dan blijft de Tempel open voor wie een sleutel heeft. '
      + 'Smeed hem nu: het kost één blik.</p><div class="knoppen">'
      + '<button type="button" class="knop knop--breed" data-vraag="later">Later</button>'
      + '<button type="button" class="knop knop--hoofd knop--breed" data-vraag="smeed">Maak mijn sleutel</button></div>';
    const vel = T().toonVel({ titel: 'Face ID', inhoud });
    inhoud.addEventListener('click', async (ev) => {
      const k = ev.target.closest('[data-vraag]');
      if (!k) return;
      if (k.dataset.vraag === 'smeed' && !(await sleutelErbij())) return;
      vel.sluit();
    });
  }

  // ── Tikken in het inlogscherm ──
  $('aanmelden').addEventListener('click', (ev) => {
    const t = ev.target.closest('button[data-doe]');
    if (!t || t.disabled) return;
    if (t.dataset.doe === 'terug-tempel') { terugNaarTempel(); return; }
    const werk = { faceid: faceId, slack: startSlack, welkom: maakMijnSleutel, 'naar-binnen': async () => naarBinnen(), installeer: () => window.Installeren.installeer() }[t.dataset.doe];
    if (werk) eenTegelijk(werk);
  });
  $('code-form').addEventListener('submit', (ev) => { ev.preventDefault(); eenTegelijk(stuurCode); });

  window.Aanmelden = { toon, welkom, sleutelErbij, misschienFaceIdVragen, koppelSlack };
}());
