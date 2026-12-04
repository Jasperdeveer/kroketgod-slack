// Rooktest: een hele ronde van De Rotte Kroket (ma 7 t/m vr 11 dec 2026), met een vaste klok per tik:
// trekking, aanwijzing, stembord, drie stemmen en de onthulling. Run: `node scripts/rooktest/rotte-kroket.js`.
'use strict';
const harnas = require('./harnas.js');
const { amsMoment } = require('../../lib/rottekroket.js');

const LEDEN = ['UA', 'UB', 'UC', 'UD']; // actief op maandag; UE en UF niet, dus geen verdachten

harnas(async (h) => {
  const { rotteKroketTik, rkStaat, saveInstellingen } = h.index;
  const tik = (dag, uur, minuut) => rotteKroketTik(h.client, { nu: amsMoment(dag, uur, minuut) });
  const stemKeuze = (id) => ({ rk_stem: { rk_stem_keuze: { selected_option: { value: id } } } });
  const bord = () => h.updates.filter((u) => /STEMBORD/.test(u.text || '')).at(-1)?.text || '';
  saveInstellingen({ rotteKroket: true, rotteKroketAnker: '2026-12-07', stilModus: false, alleenTestkanaal: false });
  h.schrijf('activiteit.json', Object.fromEntries(LEDEN.map((id) => [id, { laatsteBericht: amsMoment('2026-12-07', 10, 0) }])));

  await tik('2026-12-07', 11, 2);
  const ronde = rkStaat().ronde;
  h.ok(!!ronde && LEDEN.includes(ronde.verrader) && ronde.verdachten.length === 4, 'maandag 11:02: verrader getrokken uit de vier actieven');
  const { verrader } = ronde;
  const [a, b, c] = LEDEN.filter((id) => id !== verrader);
  const bijnaam = h.lees('members.json')[verrader].bijnaam;

  // De verrader en a winnen na de trekking een duel: die aanwijzing past op precies twee verdachten.
  const tellers = h.lees('tellers.json');
  for (const id of [verrader, a]) tellers[id] = { ...tellers[id], duel_gewonnen: 1 };
  h.schrijf('tellers.json', tellers);
  h.ok((await tik('2026-12-09', 11, 5)).includes('aanwijzing'), 'woensdag 11:05: aanwijzing');
  const aw = rkStaat().ronde.aanwijzingen[0];
  h.ok(aw?.feit === 'duelGewonnen' && aw.waarde === true && aw.past.length === 2, `de aanwijzing gaat over het duel en past op twee (${JSON.stringify(aw)})`);
  h.ok((await tik('2026-12-09', 11, 10)).length === 0, 'een tweede tik op woensdag doet niets');

  h.ok((await tik('2026-12-11', 9, 10)).includes('stembord'), 'vrijdag 09:10: stembord');
  h.ok(!!rkStaat().ronde.stembord?.ts, 'het stembord heeft zijn ts');

  await h.klik('rk_stem_open', a);
  const modal = h.views.filter((v) => v.fn === 'open').at(-1)?.args?.view;
  const opties = (modal?.blocks || []).find((bl) => bl.block_id === 'rk_stem')?.element.options.map((o) => o.value) || [];
  h.ok(modal?.callback_id === 'modal_rk_stem' && opties.length === 3 && !opties.includes(a), 'de modal toont de verdachten zonder de kiezer');
  for (const [kiezer, keuze] of [[a, verrader], [b, verrader], [c, a]]) {
    h.ok(await h.verstuur('modal_rk_stem', kiezer, stemKeuze(keuze)) === undefined, `stem van ${kiezer} aangenomen`);
  }
  h.ok(/3 van 6 hebben gestemd/.test(bord()), 'het bord toont alleen het aantal: 3 van 6');
  h.ok(!bord().includes(bijnaam), 'het bord noemt niemand');
  h.ok((await h.verstuur('modal_rk_stem', a, stemKeuze(a)))?.response_action === 'errors', 'op uzelf stemmen wordt geweigerd');

  h.schrijf('scores.json', Object.fromEntries(LEDEN.map((id) => [id, id === verrader ? 3 : 10])));
  h.ok((await tik('2026-12-11', 16, 0)).includes('onthulling'), 'vrijdag 16:00: onthulling');
  h.ok((await tik('2026-12-11', 16, 5)).length === 0, 'geen tweede onthulling');
  const scores = h.lees('scores.json');
  h.ok(scores[a] === 13 && scores[b] === 13 && scores[c] === 10 && scores[verrader] === 0,
    `goede stemmers +3, de verrader -3 (geklemd op 0), de rest niets (${JSON.stringify(scores)})`);

  const plek = [/ROTTE KROKET IS OPGESTAAN/, /AANWIJZING PRIJS/, /HET STEMBORD/, /ROTTE KROKET IS ONTMASKERD/]
    .map((re) => h.posts.findIndex((p) => re.test(p.text || '')));
  h.ok(plek.every((i, k) => i >= 0 && (k === 0 || i > plek[k - 1])), `posts in volgorde: aankondiging, aanwijzing, bord, onthulling (${plek})`);
  h.ok(plek.slice(0, 3).every((i) => !h.posts[i].text.includes(bijnaam) && !h.posts[i].text.includes(`<@${verrader}>`)), 'vóór de onthulling noemt geen post de verrader');
  h.ok(h.posts[plek[3]]?.text.includes(bijnaam), 'de onthulling noemt de bijnaam van de verrader');
  h.ok(/GESLOTEN/.test(bord()), 'het stembord is gesloten');
  const staat = rkStaat();
  h.ok(staat.ronde.onthuld && staat.geschiedenis.length === 1 && staat.geschiedenis[0].ontmaskerd === true, 'de ronde staat onthuld in de geschiedenis');
});
