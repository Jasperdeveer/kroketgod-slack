// Rooktest: Het Verhoor toont een knop voor elk lid op de lijst, dus ook voor de spreker. Met zes leden viel de laatste
// naam van het alfabet weg (24 dec 2026): was dat de spreker, dan stond het juiste antwoord er niet tussen.
require('./harnas.js')(async (h) => {
  const leden = h.lees('members.json');
  const zes = Object.keys(leden).sort((a, b) => leden[a].bijnaam.localeCompare(leden[b].bijnaam));
  const spreker = zes.at(-1);
  const ronde = (opties, sprekerId) => ({ ts: Date.now(), citaatTs: Date.now() - 20 * 86_400_000, sprekerId, opties,
    tekst: 'een kroket zonder mosterd is een belofte zonder daad', antwoorden: {}, onthuld: false, kanaal: 'CKANAAL', berichtTs: '1.1' });
  const gok = (wie, op) => h.klik(`verhoor_gok_${op}`, wie, {}, { actions: [{ value: op }] });
  const rijen = () => h.updates.at(-1).blocks.filter((b) => b.type === 'actions');
  const knoppen = () => rijen().flatMap((b) => b.elements.map((e) => e.value));

  h.ok(zes.length === 6, 'de proef heeft zes leden');
  h.schrijf('verhoor.json', { ronde: ronde(zes, spreker) });
  await gok(zes[0], spreker);
  h.ok(knoppen().length === 6, `elk van de zes leden heeft een knop (${knoppen().length})`);
  h.ok(knoppen().includes(spreker), 'de spreker staat ertussen, ook als laatste van het alfabet');

  for (const id of zes.slice(1, 5)) await gok(id, zes[0] === id ? spreker : zes[0]);
  h.ok(h.lees('verhoor.json').ronde.onthuld, 'na het laatste antwoord volgt de onthulling');
  const tekst = JSON.stringify(h.updates.at(-1).blocks);
  h.ok(tekst.includes(`Het was ${leden[spreker].bijnaam}`) && tekst.includes(`Juist geraden: *${leden[zes[0]].bijnaam}*`), 'wie de spreker aanwees, heeft het juist');

  // Slack staat 25 knoppen per rij toe: een grotere groep krijgt een tweede rij, en niemand valt weg.
  const groot = { ...leden };
  for (let i = 0; i < 24; i++) groot[`UX${i}`] = { ...leden[zes[0]], bijnaam: `Proeflid ${String(i).padStart(2, '0')}` };
  h.schrijf('members.json', groot);
  h.schrijf('verhoor.json', { ronde: ronde(Object.keys(groot), 'UX23') });
  await gok(zes[0], 'UX23');
  h.ok(knoppen().length === 30 && knoppen().includes('UX23'), `ook met dertig leden heeft iedereen een knop (${knoppen().length})`);
  h.ok(rijen().every((b) => b.elements.length <= 25), 'geen rij heeft meer dan 25 knoppen');
}, { env: { KROKET_ROOKTEST_SNEL: '1' } });
