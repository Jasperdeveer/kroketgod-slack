// Rooktest: de pushsoorten van De Tempel 3 (§F3), met de echte index.js en de echte commando's.
// - Een roof (`roof Bravo`) geeft het slachtoffer precies één push, van de soort aanval, met de naam van de dader; de
//   dader krijgt niets. Het kanaalbericht noemt het slachtoffer (<@UB>), en dat geeft GEEN tweede, neutrale push.
// - Een eerbewijs (`eer Charlie voor …`) geeft de geëerde precies één push, van de soort eer; de gever niets.
// - Controle: een gewoon kanaalbericht met <@UD> geeft wel de neutrale persoonlijke push (na vijf seconden wachten).
// - Een anonieme gele kaart (startGeleKaartPoll) noemt de indiener niet in de push.
// - De vijfminutenronde (pushRonde): een seintje voor iets wat binnen het uur afloopt (één keer), en ingehaald alleen
//   voor wie hem aanzette.
// - Een groot moment (de onthulling) gaat naar ieder lid met een toestel, zonder naam, en niet naar een balling.
// - Een fluistering geeft één push van de soort fluister, zonder afzender of inhoud.
// appPush.stuur wordt hier omwikkeld: elke aanroep wordt vastgelegd, en het origineel draait (voor de demping), maar
// zonder abonnement, dus er gaat nooit iets naar een pushdienst.
// Draaien: `node scripts/rooktest/push-soorten.js` (vanuit de repo-root).
'use strict';

function voorStart({ schrijf }) {
  schrijf('instellingen.json', { weekendRust: false, stilModus: false, appToegang: 'iedereen' });
  // De week is al begonnen en het zakgeld al uitgedeeld: anders doet de opstart dat (de seed is van november), met een
  // winstpush voor ieder lid, en die dempt een minuut lang elke persoonlijke push. Dan bewijst "geen tweede push" niets.
  const { getMondayOfWeek } = require('../../lib/tijd.js');
  schrijf('weekreset.json', { week: getMondayOfWeek() });
  schrijf('zakgeld.json', { week: getMondayOfWeek(), ontvangen: ['UA', 'UB', 'UC', 'UD', 'UE', 'UF'] });
}

require('./harnas.js')(async (h) => {
  const { NEUTRAAL, WACHT_MS } = require('../../lib/apppush.js');
  const { FLUISTER } = require('../../lib/pushteksten.js');

  // Elke push vastleggen, en het origineel laten lopen (dat legt de demping vast en geeft zonder abonnement
  // 'geen-abonnement' terug, vóór er iets verstuurd kan worden).
  const pushes = [];
  const origineel = h.index.appPush.stuur;
  let antwoordVoor = () => null; // per lid een eigen antwoord (voor de seintjes), anders het origineel
  h.index.appPush.stuur = async (userId, soort, tekst, scherm) => {
    pushes.push({ userId, soort, tekst, scherm });
    const r = await origineel(userId, soort, tekst, scherm);
    return antwoordVoor(userId, soort) ?? r;
  };
  const van = (id) => pushes.filter((p) => p.userId === id);

  // Slack geeft elk bericht een ts in de echte vorm (seconden.microseconden) en de tekst terug, zodat de spiegel het
  // in de kanaalopslag zet en een noeming de persoonlijke push kan geven, zoals in productie.
  let teller = 0;
  h.schakel.slack = (ns, fn, args) => {
    if (ns !== 'chat' || fn !== 'postMessage' || args.thread_ts) return null;
    teller += 1;
    const ts = `${Math.floor(Date.now() / 1000)}.${String(100 + teller).padStart(6, '0')}`;
    return { ok: true, channel: 'CKANAAL', ts, message: { type: 'message', text: args.text, ts, bot_id: 'BBOT', user: 'UBOT' } };
  };

  // Zonder demping vooraf: anders zegt "geen persoonlijke push" niets over deze gebeurtenis.
  const vooraf = ['UB', 'UC', 'UD', 'UE'].filter((id) => h.index.appPush.gedempt(id, Date.now()));
  h.ok(vooraf.length === 0, `niemand is vooraf gedempt (${vooraf.join(', ') || 'niemand'})`);

  h.schrijf('scores.json', { UA: 20, UB: 30, UC: 10, UD: 10, UE: 10, UF: 10 });
  h.schrijf('cooldowns.json', {});
  h.schrijf('daglimieten.json', {});

  // ── 1. Roof: slachtoffer één push (aanval), dader geen ──
  const random = Math.random;
  Math.random = () => 0.01; // de roof slaagt (40%-kans), en het kanaalbericht noemt het slachtoffer
  let antwoord;
  try { antwoord = await h.commando('UA', 'roof Bravo'); } finally { Math.random = random; }
  h.ok(/roof is geslaagd/.test(antwoord), `de roof slaagde (${antwoord.trim()})`);
  h.ok(h.posts.some((p) => /<@UB>/.test(p.text || '')), 'het kanaalbericht noemt het slachtoffer');
  await h.wacht(WACHT_MS + 1000); // de persoonlijke push wacht vijf seconden op een themapush
  const b = van('UB');
  h.ok(b.length === 1 && b[0].soort === 'aanval' && b[0].scherm === 'kanaal', `Bravo kreeg precies één push, van de soort aanval (${JSON.stringify(b)})`);
  h.ok(/Alfa/.test(b[0]?.tekst || '') && /kroketpunt/.test(b[0]?.tekst || '') && (b[0]?.tekst || '').length <= 180,
    `met de naam van de dader en de buit: ${b[0]?.tekst}`);
  h.ok(!b.some((p) => p.soort === 'persoonlijk'), 'geen tweede, neutrale push op de noeming');
  h.ok(van('UA').length === 0, `de dader kreeg niets (${JSON.stringify(van('UA'))})`);

  // ── 2. Eer: de geëerde één push (eer), de gever geen ──
  pushes.length = 0;
  antwoord = await h.commando('UA', 'eer Charlie voor het moedig blussen van de brandende frituur op vrijdag');
  h.ok(h.posts.some((p) => /<@UC>/.test(p.text || '')), `het eerbewijs staat in het kanaal met <@UC> (${antwoord.trim().slice(0, 120)})`);
  await h.wacht(WACHT_MS + 1000);
  const c = van('UC');
  h.ok(c.length === 1 && c[0].soort === 'eer', `Charlie kreeg precies één push, van de soort eer (${JSON.stringify(c)})`);
  h.ok(/Alfa/.test(c[0]?.tekst || '') && /blussen/.test(c[0]?.tekst || ''), `met de gever en de reden: ${c[0]?.tekst}`);
  h.ok(van('UA').length === 0, `de gever kreeg niets (${JSON.stringify(van('UA'))})`);

  // ── 3. Controle: zonder eigen soort geeft een noeming wel de neutrale persoonlijke push ──
  pushes.length = 0;
  await h.client.chat.postMessage({ channel: 'CKANAAL', text: 'Een gewoon bericht voor <@UD>' });
  await h.wacht(WACHT_MS + 1000);
  const d = van('UD');
  h.ok(d.length === 1 && d[0].soort === 'persoonlijk' && d[0].tekst === NEUTRAAL, `Delta kreeg de neutrale persoonlijke push (${JSON.stringify(d)})`);

  // ── 4. Gele kaart: anoniem, de push noemt de indiener niet ──
  pushes.length = 0;
  const kaart = await h.index.startGeleKaartPoll(h.client, 'UE', 'UF', 'te veel mayonaise', 'CKANAAL');
  h.ok(kaart.ok, `de voordracht staat (${kaart.tekst})`);
  await h.wacht(WACHT_MS + 1000);
  const e = van('UE');
  h.ok(e.length === 1 && e[0].soort === 'aanval' && /gele kaart/.test(e[0].tekst), `Echo kreeg één push over de gele kaart (${JSON.stringify(e)})`);
  h.ok(!/Foxtrot|UF/.test(e[0]?.tekst || ''), 'zonder de naam van wie voordroeg');
  h.ok(van('UF').length === 0, 'wie voordroeg kreeg niets');

  // ── 5. De vijfminutenronde: seintjes en ingehaald ──
  // UB en UC krijgen een toestel (de ronde kijkt alleen naar leden met een abonnement). Het origineel zou dan echt
  // versturen: daarom geeft de omwikkeling voor deze twee zelf 'verstuurd' en roept ze het origineel niet aan.
  const abo = (n) => ({ endpoint: `https://web.push.apple.com/rooktest-${n}`,
    keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') } });
  h.index.appPush.abonneer('UB', abo(1));
  h.index.appPush.abonneer('UC', abo(2));
  h.index.appPush.stuur = async (userId, soort, tekst, scherm) => {
    pushes.push({ userId, soort, tekst, scherm });
    return 'verstuurd';
  };
  pushes.length = 0;
  // Een openstaande veiling die over 30 minuten sluit: UB en UC kunnen bieden.
  const nu = Date.now();
  const { getMondayOfWeek } = require('../../lib/tijd.js');
  h.schrijf('veiling.json', { status: 'open', weekStart: getMondayOfWeek(), sluitTs: nu + 30 * 60_000,
    artefact: { naam: 'De Gouden Frietschep' }, biedingen: [] });
  // De veiling heeft twee knoppen (+1, +3) en dus geen actie in "Wat openstaat"; de seintjes zien hem toch.
  const veiling = h.index.seintjeItemsVoor('UB', nu).find((x) => x.sleutel.startsWith('veiling:'));
  h.ok(veiling && veiling.dringend && !veiling.actie && veiling.kanHandelen === true,
    `de veiling staat open, dringend, met knoppen om te bieden (${JSON.stringify(veiling)})`);
  // Andere dringende zaken (de klap van vandaag tegen de weekvijand, om middernacht) zijn er afhankelijk van het uur
  // ook: geef die eerst hun seintje, zodat de veiling daarna aan de beurt is. Eén seintje per lid per ronde.
  let r;
  for (let i = 0; i < 6 && !pushes.some((p) => p.soort === 'seintje' && /Veiling/.test(p.tekst)); i++) {
    r = await h.index.pushRonde(nu + i * 1000);
  }
  const seintjes = pushes.filter((p) => p.soort === 'seintje' && /Veiling/.test(p.tekst));
  h.ok(seintjes.length === 2 && seintjes.every((p) => /\b(30|29) min/.test(p.tekst)) && seintjes.map((p) => p.userId).sort().join() === 'UB,UC',
    `UB en UC kregen elk één seintje over de veiling (${JSON.stringify(seintjes)})`);
  h.ok(r.ingehaald.length === 0, 'geen ingehaald zonder verschuiving');
  pushes.length = 0;
  for (let i = 0; i < 6; i++) await h.index.pushRonde(nu + 5 * 60_000 + i * 1000);
  h.ok(!pushes.some((p) => p.soort === 'seintje' && /Veiling/.test(p.tekst)), 'de volgende rondes niet nog eens');
  // Ingehaald: Delta wint 25 punten en gaat UC voorbij. UC heeft ingehaald standaard uit, UB zet hem aan.
  h.index.appPush.zetVoorkeur('UB', 'ingehaald', true);
  const stand = h.lees('scores.json');
  h.schrijf('scores.json', { ...stand, UD: (stand.UB || 0) + 5 });
  pushes.length = 0;
  r = await h.index.pushRonde(nu + 10 * 60_000);
  await h.wacht(50);
  const inh = pushes.filter((p) => p.soort === 'ingehaald');
  h.ok(inh.length === 1 && inh[0].userId === 'UB' && /Delta/.test(inh[0].tekst) && /#\d/.test(inh[0].tekst),
    `alleen UB (die hem aanzette) hoort dat Delta hem voorbij is (${JSON.stringify(inh)})`);

  // ── 6. Een groot moment: ieder lid met een toestel, maar niet een balling ──
  h.schrijf('verbanning.json', { UC: { tot: new Date(Date.now() + 86_400_000).toISOString(), reden: 'rooktest' } });
  pushes.length = 0;
  h.index.stuurMoment('onthulling', {}, 'kanaal');
  const momenten = pushes.filter((p) => p.soort === 'moment');
  h.ok(momenten.length === 1 && momenten[0].userId === 'UB' && /De onthulling is daar\. Kom kijken\.$/.test(momenten[0].tekst),
    `alleen UB kreeg de onthulling, zonder naam; de verbannen UC niet (${JSON.stringify(momenten)})`);
  h.schrijf('verbanning.json', {});

  // ── 7. Fluister: de eigen soort, neutraal, geen tweede push op de postvakkopie ──
  pushes.length = 0;
  h.index.appPush.stuur = async (userId, soort, tekst, scherm) => {
    pushes.push({ userId, soort, tekst, scherm });
    return origineel(userId, soort, tekst, scherm);
  };
  await h.commando('UA', 'fluister anoniem <@UE> de mayonaise was van mij');
  await h.wacht(WACHT_MS + 1000);
  const f = van('UE');
  h.ok(f.length === 1 && f[0].soort === 'fluister' && FLUISTER.includes(f[0].tekst) && f[0].scherm === 'postvak',
    `Echo kreeg één neutrale fluisterpush naar het postvak (${JSON.stringify(f)})`);
  h.ok(!/Alfa|mayonaise/.test(f[0]?.tekst || ''), 'zonder afzender en zonder inhoud');
}, { voorStart });
