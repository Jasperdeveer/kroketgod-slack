// Rooktest: /kroketgod ranglijst toont alleen huidige leden. Een gearchiveerd lid houdt zijn
// score en roem (voor herstel), maar mag niet als kale Slack-id op de lijst verschijnen.
require('./harnas.js')(async (h) => {
  const scores = h.lees('scores.json') || {};
  const roem = h.lees('roem.json') || {};
  scores.UZOUDLID = 0;
  roem.UZOUDLID = 38;
  h.schrijf('scores.json', scores);
  h.schrijf('roem.json', roem);

  await h.commando('UA', 'ranglijst');
  const tekst = h.antwoorden.at(-1)?.text || '';

  h.ok(tekst.includes('RANGLIJST'), 'de ranglijst komt terug');
  h.ok(!tekst.includes('UZOUDLID'), 'het oud-lid staat er niet op');
  const members = h.lees('members.json') || {};
  const namen = Object.values(members).map(m => m.bijnaam).filter(Boolean);
  h.ok(namen.length > 0 && namen.every(n => tekst.includes(n)), 'elk huidig lid staat er wel op');
});
