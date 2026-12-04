// De iPhone-app: inloggen met Slack, de Home, vensters als vellen van onderen, meldingen en het postvak.
// Alles van de server gaat door window.Blokken (die escapet); hier alleen DOM, fetch en effecten.
// Eén plek voor fetch (haal), één voor fouten (api), één voor effecten (pasToe).

'use strict';

const $ = (id) => document.getElementById(id);
const GEEN_VERBINDING = 'Geen verbinding met de frituur. Probeer het zo nog eens.';
const HAPERT = 'De frituur hapert. Probeer het zo nog eens.';
// Korte foutcodes van de server in de stem van de Kroket God; 403/500/504 sturen al een hele zin.
const VERTAAL = {
  bezig: 'De frituur is nog met uw vorige verzoek bezig. Een ogenblik geduld.',
  te_snel: 'Rustig aan, gelovige. Zelfs de Kroket God tikt niet zo snel. Wacht even.',
  'niet getoond': 'Die knop staat niet meer op uw scherm. Ververs de Home.',
};
const foutTekst = (fout) => VERTAAL[fout] || (/[.!?]$/.test(fout || '') ? fout : HAPERT); // een losse code (herkomst, te groot) zegt het lid niets
const VERPLICHT = 'Dit veld eist de Kroket God ingevuld.';

let ctx = { namen: {}, emoji: {} }; // uit de laatste Home: namen en werkruimte-emoji
let vellen = []; // open vellen, onderste eerst: { schermId, el, view }; schermId null = eigen vel (postvak, menu)
let bezig = false;
let lopend = Promise.resolve(); // de lopende actie uit doe(); sluitVel wacht erop
let laatsteHome = 0;
let poging = null; // lopende inlogpoging

// ── Netwerk ─────────────────────────────────────────────────────────────────────
// De enige fetch: { status, data }; status 0 als er geen verbinding was. Na 30 s geven we het op
// (de server zelf stopt al na 20 s): dan hapert de frituur, als bij een 504.
async function haal(pad, body) {
  const opties = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  try {
    const res = await fetch(pad, { ...opties, signal: AbortSignal.timeout(30_000) });
    const tekst = await res.text();
    let data;
    try { data = JSON.parse(tekst); } catch { data = { fout: tekst }; } // een buitenstaander krijgt kale tekst
    return { status: res.status, data };
  } catch (err) {
    return err && err.name === 'TimeoutError' ? { status: 504, data: { fout: HAPERT } } : { status: 0, data: {} };
  }
}

const api = async (pad, body) => verwerk(await haal(pad, body), body);

// De enige foutafhandeling: geeft de data bij 200, anders null (de fout is dan al getoond).
async function verwerk({ status, data }, body) {
  if (status === 200) return data;
  if (status === 401) { toonLogin(); return null; }
  if (status === 410) { sluitScherm(body && body.schermId); await laadHome(); return null; }
  meld(status === 0 ? GEEN_VERBINDING : foutTekst(data.fout));
  return null;
}

// Tegen dubbeltikken: één verzoek tegelijk; knoppen staan dan uit (.bezig in app.css).
function doe(werk) {
  if (bezig) return undefined;
  bezig = true;
  document.body.classList.add('bezig');
  lopend = (async () => {
    try { await werk(); } catch (err) {
      console.error(err);
      meld(HAPERT);
    } finally {
      bezig = false;
      document.body.classList.remove('bezig');
    }
  })();
  return lopend;
}

// ── Effecten ────────────────────────────────────────────────────────────────────
// De enige plek die effecten toepast, in de volgorde waarin de handlers ze maakten.
function pasToe(effecten) {
  for (const e of effecten || []) {
    if (e.soort === 'home') teken($('home'), e.view.blocks, 'home');
    else if (e.soort === 'open' || e.soort === 'push') openVel(e.schermId, e.view);
    else if (e.soort === 'update') { const v = vellen.find((x) => x.schermId === e.schermId); if (v) vulVel(v, e.view); }
    else if (e.soort === 'melding') meld(e.text, e.blocks, e.schermId);
    else if (e.soort === 'dicht') sluitScherm(e.schermId);
    else if (e.soort === 'allesDicht') while (vellen.length) verwijderVel(vellen[0]);
  }
}

function teken(el, blocks, schermId) {
  el.innerHTML = window.Blokken.blokkenNaarHtml(blocks, { ...ctx, schermId });
}

async function laadHome() {
  const data = await api('/app/api/home');
  if (!$('login').hidden) return; // 401: het inlogscherm staat er al
  $('app').hidden = false;
  if (!data) return;
  laatsteHome = Date.now();
  ctx = data.ctx || ctx;
  zetTeller(data.ongelezen);
  pasToe(data.effecten);
}

function zetTeller(n) {
  $('teller').textContent = n > 99 ? '99+' : String(n);
  $('teller').hidden = !n;
}

// ── Meldingen: kaart bovenaan tot hij wordt weggetikt; met schermId vervangt hij die kaart ──
function meld(text, blocks, schermId) {
  const lijst = $('meldingen');
  const sleutel = schermId || (blocks ? '' : `tekst:${text}`); // dezelfde foutzin komt er maar één keer
  const kaart = (sleutel && [...lijst.children].find((k) => k.dataset.sleutel === sleutel)) || document.createElement('section');
  kaart.className = 'melding';
  kaart.dataset.sleutel = sleutel;
  kaart.innerHTML = '<button type="button" class="melding-weg" aria-label="Wegtikken">&times;</button><div class="melding-inhoud"></div>';
  if (blocks) teken(kaart.lastChild, blocks, schermId || '');
  else kaart.lastChild.innerHTML = window.Blokken.mrkdwnNaarHtml(text, ctx);
  lijst.prepend(kaart);
}

// Een venster of een melding weg (effect 'dicht', of verlopen).
function sluitScherm(schermId) {
  if (!schermId) return;
  const v = vellen.find((x) => x.schermId === schermId);
  if (v) verwijderVel(v);
  else [...$('meldingen').children].find((k) => k.dataset.sleutel === schermId)?.remove();
}

// ── Vellen (vensters) ───────────────────────────────────────────────────────────
function openVel(schermId, view) {
  const v = { schermId, el: document.createElement('section') };
  v.el.className = 'vel';
  $('vellen').append(v.el);
  vellen.push(v);
  vulVel(v, view);
  $('laag').hidden = false;
  document.body.classList.add('vel-open');
  return v.el;
}

// Kop zoals Slack: sluiten links, titel, versturen rechts (alleen als de view een submit heeft).
function vulVel(v, view) {
  v.view = view;
  v.el.innerHTML = '<header class="vel-kop"><button type="button" class="vel-sluit"></button><h2></h2>'
    + '<button type="button" class="vel-verstuur"></button></header><div class="vel-inhoud"></div>';
  v.el.querySelector('.vel-sluit').textContent = (view.close && view.close.text) || 'Sluiten';
  v.el.querySelector('h2').textContent = (view.title && view.title.text) || '';
  const verstuur = v.el.querySelector('.vel-verstuur');
  verstuur.textContent = (view.submit && view.submit.text) || '';
  verstuur.hidden = !view.submit;
  teken(v.el.querySelector('.vel-inhoud'), view.blocks, v.schermId || '');
}

function verwijderVel(v) {
  v.el.remove();
  vellen = vellen.filter((x) => x !== v);
  $('laag').hidden = !vellen.length;
  document.body.classList.toggle('vel-open', vellen.length > 0);
}

// Sluiten mag ook tijdens een lopende actie: het vel gaat hier meteen dicht. De server hoort het pas
// als die actie klaar is (zij houdt het slot, tot 20 s), anders ging view_closed verloren (bijv. de
// casino-Home). Een 409 kan dan nog door iets anders: nog drie keer, 700 ms ertussen (T7-i).
// 401/410 zoals overal; andere fouten negeren we, het vel is hier al dicht.
async function sluitVel(v) {
  verwijderVel(v);
  if (!v.schermId) return;
  while (bezig) await lopend.catch(() => {});
  await doe(async () => {
    const body = { schermId: v.schermId };
    let r = await haal('/app/api/venster/dicht', body);
    for (let keer = 0; keer < 3 && r.status === 409; keer++) {
      await new Promise((ok) => setTimeout(ok, 700));
      r = await haal('/app/api/venster/dicht', body);
    }
    if (![200, 401, 410].includes(r.status)) return;
    const data = await verwerk(r, body);
    if (data) pasToe(data.effecten);
  });
}

// Slack's view.state.values uit de invoervelden (name="<block_id>.<action_id>", geen data-actie).
function verzamelState(wortel) {
  const state = {};
  for (const el of wortel.querySelectorAll('[data-type]:not([data-actie])')) {
    const type = el.dataset.type;
    const naam = el.tagName === 'FIELDSET' ? el.querySelector('input')?.name : el.name;
    if (!naam) continue;
    const i = naam.indexOf('.');
    let w;
    if (el.tagName === 'FIELDSET') {
      const aan = [...el.querySelectorAll('input:checked')].map((x) => ({ value: x.value }));
      w = type === 'checkboxes' ? { selected_options: aan } : { selected_option: aan[0] || null };
    } else if (type === 'users_select') w = { selected_user: el.value || null };
    else if (el.multiple) w = { selected_options: [...el.selectedOptions].map((o) => ({ value: o.value })) };
    else if (el.tagName === 'SELECT') w = { selected_option: el.value ? { value: el.value } : null };
    else w = { value: el.value === '' ? null : el.value };
    (state[naam.slice(0, i)] ||= {})[naam.slice(i + 1)] = { type, ...w };
  }
  return state;
}

// Slack laat een leeg verplicht veld niet door, en de handlers rekenen daarop.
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

// Elke fout onder het veld van zijn block_id; zonder zo'n veld als melding.
function toonFouten(v, fouten) {
  for (const [blockId, tekst] of Object.entries(fouten)) {
    const veld = [...v.el.querySelectorAll('[name]')].find((x) => x.name.startsWith(`${blockId}.`));
    const p = document.createElement('p');
    p.className = 'kg-fout';
    p.textContent = tekst;
    if (veld) veld.closest('.kg-veld').append(p);
    else meld(tekst);
  }
  v.el.querySelector('.kg-fout')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function verstuur(v) {
  v.el.querySelectorAll('.kg-fout').forEach((f) => f.remove());
  const state = verzamelState(v.el.querySelector('.vel-inhoud'));
  const leeg = verplichtLeeg(v.view, state);
  if (Object.keys(leeg).length) return toonFouten(v, leeg);
  const data = await api('/app/api/venster', { schermId: v.schermId, state });
  if (!data) return;
  if (data.fouten) toonFouten(v, data.fouten);
  pasToe(data.effecten);
}

// Een knop, keuzelijst of groep met data-actie; keuze is wat er gekozen is (Slack-vorm, alleen value).
async function actie(el, keuze) {
  const wortel = el.closest('.vel-inhoud, .melding-inhoud, #home');
  const state = wortel ? verzamelState(wortel) : {};
  const body = { schermId: el.dataset.scherm, action: { ...JSON.parse(el.dataset.actie), ...keuze } };
  if (Object.keys(state).length) body.state = state;
  const data = await api('/app/api/actie', body);
  if (data) pasToe(data.effecten);
}

// ── Postvak en menu: eigen vellen, zonder server-scherm ──────────────────────────
const UUR = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

async function openPostvak() {
  const data = await api('/app/api/postvak');
  if (!data) return;
  zetTeller(0);
  const blocks = data.berichten.flatMap((b) => [
    { type: 'context', elements: [{ type: 'mrkdwn', text: `${b.gelezen ? '' : '*Nieuw* · '}${new Date(b.tijd).toLocaleString('nl-NL', UUR)}` }] },
    ...(b.blocks || [{ type: 'section', text: { type: 'mrkdwn', text: b.text } }]),
    { type: 'divider' },
  ]);
  const el = openVel(null, {
    title: { text: 'Voor uw ogen alleen' },
    blocks: blocks.length ? blocks : [{ type: 'section', text: { type: 'plain_text', text: 'Geen berichten. De Kroket God zwijgt.' } }],
  });
  el.querySelectorAll('[data-actie]').forEach((x) => { x.disabled = true; }); // alleen-lezen: geen scherm om op te tikken
}

function openMenu() {
  const el = openVel(null, { title: { text: 'Menu' } });
  el.querySelector('.vel-inhoud').innerHTML = '<div class="menu">'
    + '<button type="button" class="kg-knop" data-menu="uitloggen">Uitloggen op dit toestel</button>'
    + '<button type="button" class="kg-knop kg-knop--danger" data-menu="ontkoppel">Ontkoppel Slack op alle toestellen</button></div>';
}

const ONTKOPPEL_VRAAG = 'Ontkoppel Slack op al uw toestellen? De Kroket God vergeet uw sleutel; daarna logt u opnieuw in.';

async function uitgaan(pad) {
  if (await api(pad, {})) toonLogin();
}

// ── Inloggen ────────────────────────────────────────────────────────────────────
const POGING = 'kg_poging'; // { id, url, tijd } in localStorage; niet geheim (het geheim zit in een HttpOnly-cookie)

function toonLogin() {
  poging = null;
  $('app').hidden = true;
  $('login').hidden = false;
  $('login-wacht').hidden = true;
  $('code-form').hidden = true;
  $('login-fout').hidden = true;
  $('home').innerHTML = '';
  $('meldingen').innerHTML = '';
  while (vellen.length) verwijderVel(vellen[0]);
  // iOS laadt een beginscherm-app soms opnieuw terwijl het lid in Safari inlogt: dan peilen we gewoon verder.
  let p = null;
  try { p = JSON.parse(localStorage.getItem(POGING)); } catch { /* kapot: opnieuw beginnen */ }
  if (p && Date.now() - p.tijd < 10 * 60_000) wachtOp(p);
}

function stopPoging() {
  poging = null;
  localStorage.removeItem(POGING);
}

function loginFout(tekst, opnieuw) {
  if (opnieuw) { stopPoging(); $('login-wacht').hidden = true; $('code-form').hidden = true; }
  $('login-fout').textContent = tekst;
  $('login-fout').hidden = false;
}

// Slack opent in Safari (of een los venster); deze app vraagt intussen elke 2 s of de poging klaar is.
async function startLogin() {
  $('login-fout').hidden = true;
  const { status, data } = await haal('/app/oauth/start', {});
  if (status !== 200) return loginFout(status === 429 ? 'Te veel pogingen. Wacht een uur, gelovige.' : 'De poort naar Slack klemt. Probeer het zo nog eens.');
  wachtOp({ id: data.poging, url: data.url, tijd: Date.now() });
  window.open(data.url, '_blank');
}

function wachtOp(p) {
  poging = p.id;
  localStorage.setItem(POGING, JSON.stringify(p));
  $('login-link').href = p.url; // houdt iOS het venster tegen, dan tikt het lid hier zelf
  $('login-wacht').hidden = false;
  $('code-form').hidden = true;
  peil(p.id);
}

async function peil(id) {
  if (id !== poging) return; // een nieuwere poging peilt zelf
  const { status, data } = await haal(`/app/oauth/status?poging=${encodeURIComponent(id)}`);
  if (id !== poging) return;
  if (data.status === 'klaar') return ingelogd();
  if (data.status === 'code') { // de callback landde buiten deze app: het lid tikt de code over
    $('login-wacht').hidden = true;
    $('code-form').hidden = false;
    $('code').focus();
    return;
  }
  if (status === 200 && data.status === 'onbekend') return loginFout('Deze inlogpoging is verlopen. Begin opnieuw.', true);
  setTimeout(() => peil(id), 2000);
}

async function stuurCode() {
  const { status, data } = await haal('/app/oauth/code', { poging, code: $('code').value });
  if (data.status === 'klaar') return ingelogd();
  if (data.status === 'fout') return loginFout(`Die code klopt niet. Nog ${data.over} ${data.over === 1 ? 'poging' : 'pogingen'}.`);
  if (status === 200) return loginFout('Deze inlogpoging is verlopen. Begin opnieuw.', true);
  return loginFout(status === 0 ? GEEN_VERBINDING : HAPERT);
}

async function ingelogd() {
  stopPoging();
  $('login').hidden = true;
  $('code').value = '';
  await laadHome();
}

// ── Verversen: trek omlaag, de knop, of vanzelf; nooit op de achtergrond of met een vel open ──
function misschienVerversen() {
  if (document.hidden || $('app').hidden || vellen.length || bezig || Date.now() - laatsteHome < 50_000) return;
  doe(laadHome);
}

let trekVan = null;
addEventListener('touchstart', (ev) => { trekVan = !vellen.length && scrollY <= 0 ? ev.touches[0].clientY : null; }, { passive: true });
addEventListener('touchend', (ev) => {
  if (trekVan !== null && ev.changedTouches[0].clientY - trekVan > 80 && !$('app').hidden) doe(laadHome);
  trekVan = null;
}, { passive: true });
document.addEventListener('visibilitychange', misschienVerversen);
setInterval(misschienVerversen, 60_000);

// ── Tikken ──────────────────────────────────────────────────────────────────────
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t || t.disabled) return;
  const v = vellen.find((x) => x.el.contains(t));
  if (t.id === 'login-knop') doe(startLogin);
  else if (t.id === 'ververs') doe(laadHome);
  else if (t.id === 'postvak-knop') doe(openPostvak);
  else if (t.id === 'menu-knop') openMenu();
  else if (t.classList.contains('vel-sluit')) sluitVel(v);
  else if (t.classList.contains('vel-verstuur')) doe(() => verstuur(v));
  else if (t.classList.contains('melding-weg')) t.closest('.melding').remove();
  else if (t.dataset.menu === 'uitloggen') doe(() => uitgaan('/app/api/uitloggen'));
  else if (t.dataset.menu === 'ontkoppel') { if (confirm(ONTKOPPEL_VRAAG)) doe(() => uitgaan('/app/api/ontkoppel')); }
  else if (t.dataset.actie && t.dataset.scherm) {
    if (t.dataset.bevestig && !confirm(t.dataset.bevestig)) return;
    doe(() => actie(t, {}));
  }
});

// Keuzelijsten en groepen in een actions-blok: meteen versturen, zoals in Slack.
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-actie]');
  if (!el || !el.dataset.scherm) return;
  const type = el.dataset.type;
  let keuze;
  if (el.tagName === 'FIELDSET') {
    const aan = [...el.querySelectorAll('input:checked')].map((x) => ({ value: x.value }));
    keuze = type === 'checkboxes' ? { selected_options: aan } : { selected_option: aan[0] };
  } else if (type === 'users_select') keuze = { selected_user: el.value };
  else if (el.multiple) keuze = { selected_options: [...el.selectedOptions].map((o) => ({ value: o.value })) };
  else if (el.value) keuze = { selected_option: { value: el.value } };
  else return; // de lege plaatshouder
  doe(() => actie(el, keuze));
});

$('code-form').addEventListener('submit', (ev) => { ev.preventDefault(); doe(stuurCode); });

doe(laadHome);
