// Tests voor de keuken van de Rotte Kroket (puur). Run: `npm test`.
// De week van maandag 7 december 2026 (wintertijd): dinsdag 8, woensdag 9, donderdag 10 december.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { amsMoment, meldMoment, RK_UITGESLOTEN, RK_GEBLOKKEERD } = require('./rottekroket.js');
const {
  BEDERF, PER_DAG, ACTIES, EVENEMENTEN, GROOT, GEEN_DEAL, bederfOver, actiesVandaag, rolVan, keukenReden, volgendeHint, vervalsDoelen,
  evenementUren, evenementVervallen, rondEvenementAf, openDeal, dealVoor, dealMeldbaar, antwoordDeal, trekDealIn, schuifGroot, doeActie,
} = require('./rottekeuken.js');

const V = 'U0VERRADER', H = 'U0HANDLANGER', A = 'U0AAA', B = 'U0BBB', C = 'U0CCC', D = 'U0DDD', E = 'U0EEE';
const IDS = [V, H, A, B, C, D, E];
const DI = '2026-12-08', WO = '2026-12-09', DO = '2026-12-10';
const om = (dag, uur, minuut = 0) => amsMoment(dag, uur, minuut);

const ronde = (extra = {}) => ({
  maandag: '2026-12-07', verrader: V, verdachten: [V, A, B, C, D, E], hints: { 3: A, 4: B }, aanwijzingen: [],
  sabotages: [], deals: [], handlanger: null, handlangerUit: false, vervalsing: null, evenement: null, ranzigVet: false,
  ...extra,
});
const CTX = { vijandActief: true, vetpot: 50, geblokkeerd: false, casinoAan: true };
// Een deal met zijn melding (de sabotage die hem aankondigt); `gemeld`: de melding stond al in het kanaal.
const metDeal = (aan, ts, { status = 'open', gemeld = true, ...extra } = {}) => ronde({
  deals: [{ aan, ts, status }], sabotages: [{ soort: 'handlanger', door: 'verrader', kosten: 1, ts, meldTs: meldMoment(ts), gemeld }], ...extra,
});
// Wat de klok doet op het hele uur: elke open melding staat nu in het kanaal.
const meld = (r) => ({ ...r, sabotages: r.sabotages.map((s) => ({ ...s, gemeld: true })) });
const gerucht = (n = 1) => ({ tekst: `De frituur riekt naar verraad, nummer ${n}.` });

// Voert een actie uit die moet slagen en geeft de nieuwe ronde terug.
function voer(r, rol, actie, ts, opties, ctx = CTX) {
  const uit = doeActie(r, rol, actie, ts, ctx, opties);
  assert.equal(uit.ok, true, `${actie} om ${new Date(ts).toISOString()}: ${uit.reden}`);
  return uit.ronde;
}
const geweigerd = (r, rol, actie, ts, opties, ctx = CTX) => {
  const uit = doeActie(r, rol, actie, ts, ctx, opties);
  assert.equal(uit.ok, false, `${actie} had geweigerd moeten worden`);
  return uit.reden;
};

test('bederf: 6 per ronde, acties van de handlanger kosten niets', () => {
  assert.equal(BEDERF, 6);
  let r = ronde({ handlanger: H });
  assert.equal(bederfOver(r), 6);
  for (const [dag, uren] of [[DI, [11, 12]], [WO, [11, 12]]]) for (const u of uren) r = voer(r, 'verrader', 'gerucht', om(dag, u), gerucht(u));
  assert.equal(bederfOver(r), 2);
  r = voer(r, 'handlanger', 'ranzig', om(DO, 9));
  assert.equal(bederfOver(r), 2, 'de gunst van de handlanger kost geen bederf');
  assert.equal(actiesVandaag(r, om(DO, 9)), 0, 'en telt niet mee voor de twee per dag');
  r = voer(r, 'verrader', 'gerucht', om(DO, 10), gerucht(5));
  r = voer(r, 'verrader', 'gerucht', om(DO, 11), gerucht(6));
  assert.equal(bederfOver(r), 0);
  assert.match(geweigerd(r, 'verrader', 'gerucht', om(DO, 13), gerucht(7)), /bederf/i);
  assert.equal(ACTIES.vervalsing.kosten, 2);
  assert.match(geweigerd(ronde({ sabotages: [{ soort: 'gerucht', door: 'verrader', kosten: 5, ts: om(DI, 11), meldTs: om(DI, 12), gemeld: true }] }),
    'verrader', 'evenement', om(WO, 9), { startTs: om(WO, 12), vorm: 'vetronde' }), /bederf/i);
});

test('twee acties per dag, de derde wordt geweigerd, morgen weer', () => {
  assert.equal(PER_DAG, 2);
  let r = ronde();
  r = voer(r, 'verrader', 'gerucht', om(DI, 10), gerucht(1));
  r = voer(r, 'verrader', 'gerucht', om(DI, 12), gerucht(2));
  assert.equal(actiesVandaag(r, om(DI, 13)), 2);
  assert.match(geweigerd(r, 'verrader', 'gerucht', om(DI, 23, 59), gerucht(3)), /dag/i);
  assert.equal(actiesVandaag(r, om(WO, 0, 1)), 0);
  assert.equal(keukenReden(r, 'verrader', 'gerucht', om(WO, 0, 1), CTX), null);
});

test('een dag is een kalenderdag in Amsterdam, geen 24 uur', () => {
  let r = ronde();
  r = voer(r, 'verrader', 'gerucht', om(DI, 10), gerucht(1));
  r = voer(r, 'verrader', 'gerucht', om(DI, 23, 30), gerucht(2));
  // 00:30 is nog geen 24 uur na de eerste actie en 1 uur na de tweede, maar wel een nieuwe dag.
  assert.equal(actiesVandaag(r, om(WO, 0, 30)), 0);
  r = voer(r, 'verrader', 'gerucht', om(WO, 0, 30), gerucht(3));
  assert.equal(actiesVandaag(r, om(WO, 0, 31)), 1);
  // De zomertijd-wissel verandert de lengte van de dag niet voor de telling: 23:59 en 00:00 blijven twee dagen.
  assert.equal(actiesVandaag(r, om(DI, 23, 59)), 2);
});

test('tot donderdag 14:00, niet in een andere week, niet als uitgesloten of geblokkeerd', () => {
  const r = ronde();
  assert.equal(keukenReden(r, 'verrader', 'gerucht', om(DO, 13, 59), CTX), null);
  assert.match(keukenReden(r, 'verrader', 'gerucht', om(DO, 14), CTX), /donderdag 14:00/);
  assert.match(keukenReden(r, 'verrader', 'gerucht', om('2026-12-11', 9), CTX), /donderdag 14:00/);
  assert.match(keukenReden(r, 'verrader', 'gerucht', om('2026-12-15', 12), CTX), /vorige week/);
  assert.equal(keukenReden(ronde({ uitgesloten: true }), 'verrader', 'gerucht', om(WO, 10), CTX), RK_UITGESLOTEN);
  assert.match(keukenReden(r, 'verrader', 'gerucht', om(WO, 10), { ...CTX, geblokkeerd: true }), /in het oog/);
  assert.match(keukenReden(r, null, 'gerucht', om(WO, 10), CTX), /keuken/);
  assert.match(keukenReden(r, 'verrader', 'opruimen', om(WO, 10), CTX), /menu/);
});

test('ranzig en greep: de voorwaarden van de weekvijand en de Vetpot', () => {
  const r = ronde();
  assert.match(keukenReden(r, 'verrader', 'ranzig', om(WO, 10), { ...CTX, vijandActief: false }), /weekvijand/);
  assert.match(keukenReden(ronde({ ranzigVet: true }), 'verrader', 'ranzig', om(WO, 10), CTX), /al ranzig vet/);
  const met = voer(r, 'verrader', 'ranzig', om(DI, 10));
  assert.match(keukenReden(met, 'verrader', 'ranzig', om(WO, 10), CTX), /al ranzig vet/, 'een nog niet gemelde ranzig-sabotage telt ook');
  assert.match(keukenReden(r, 'verrader', 'greep', om(WO, 10), { ...CTX, vetpot: 4 }), /Vetpot is te leeg/);
  const greep = voer(r, 'verrader', 'greep', om(DI, 10), undefined, { ...CTX, vetpot: 9 });
  assert.match(keukenReden(greep, 'verrader', 'greep', om(WO, 10), { ...CTX, vetpot: 9 }), /Vetpot is te leeg/, 'een open greep houdt 5 punten vast');
  assert.equal(keukenReden(greep, 'verrader', 'greep', om(WO, 10), { ...CTX, vetpot: 10 }), null);
});

test('handlanger: één keer ranzig, greep of gerucht; nooit een andere actie', () => {
  const r = ronde({ handlanger: H });
  assert.equal(rolVan(r, H), 'handlanger');
  assert.equal(rolVan(ronde({ handlanger: H, handlangerUit: true }), H), null);
  assert.equal(rolVan(r, V), 'verrader');
  assert.equal(rolVan(r, A), null);
  const opties = {
    handlanger: { aan: A }, vervalsing: { vrij: A }, evenement: { startTs: om(WO, 12), vorm: 'vetronde' }, groot: { keuze: 'duel' },
  };
  for (const [actie, o] of Object.entries(opties)) {
    assert.match(geweigerd(r, 'handlanger', actie, om(WO, 10), o), /alleen ranzig vet, een greep of een gerucht/, actie);
  }
  const na = voer(r, 'handlanger', 'greep', om(WO, 10));
  assert.deepEqual([na.sabotages[0].door, na.sabotages[0].kosten], ['handlanger', 0]);
  for (const actie of ['ranzig', 'greep', 'gerucht']) {
    assert.match(geweigerd(na, 'handlanger', actie, om(DO, 10), gerucht()), /gunst/, actie);
  }
  // Ook een gunst van een eerdere dag telt: het is één keer in totaal.
  assert.match(geweigerd(na, 'handlanger', 'gerucht', om(WO, 12), gerucht()), /gunst/);
  // De verrader zelf blijft zijn twee per dag houden na de gunst van de handlanger.
  assert.equal(keukenReden(na, 'verrader', 'gerucht', om(WO, 10), CTX), null);
  // Staat de verrader buitenspel, dan hoort de handlanger dat niet: zijn gunst blijft gewoon.
  const buiten = ronde({ handlanger: H, uitgesloten: true });
  assert.equal(keukenReden(buiten, 'verrader', 'gerucht', om(WO, 10), CTX), RK_UITGESLOTEN);
  assert.equal(keukenReden(buiten, 'handlanger', 'gerucht', om(WO, 10), CTX), null);
  assert.match(keukenReden(buiten, 'handlanger', 'gerucht', om(WO, 10), { ...CTX, geblokkeerd: true }), /in het oog/, 'maar zelf geblokkeerd telt wel');
});

test('ranzig en greep: de voorwaarden komen uit magSaboteren, ook voor de handlanger', () => {
  const r = ronde({ handlanger: H });
  assert.match(keukenReden(r, 'handlanger', 'ranzig', om(WO, 10), { ...CTX, vijandActief: false }), /weekvijand/);
  assert.match(keukenReden(r, 'handlanger', 'greep', om(WO, 10), { ...CTX, vetpot: 4 }), /Vetpot is te leeg/);
  // Twee acties op één dag mogen in de keuken, ook al zei magSaboteren vroeger "één per dag".
  const twee = voer(voer(ronde(), 'verrader', 'greep', om(DI, 10)), 'verrader', 'ranzig', om(DI, 11));
  assert.equal(twee.sabotages.length, 2);
});

test('deal: tweede aanbod pas na nee of intrekken, hoogstens twee, niet aan uzelf of een niet-verdachte, vervalt do 12:00', () => {
  let r = ronde();
  assert.match(geweigerd(r, 'verrader', 'handlanger', om(DI, 11), { aan: V }), /uzelf/);
  assert.match(geweigerd(r, 'verrader', 'handlanger', om(DI, 11), { aan: 'U0ONBEKEND' }), /verdachte/);
  assert.match(geweigerd(r, 'verrader', 'handlanger', om(DI, 11), {}), /uzelf/);
  r = voer(r, 'verrader', 'handlanger', om(DI, 11), { aan: A });
  assert.deepEqual(r.deals, [{ aan: A, ts: om(DI, 11), status: 'open' }]);
  assert.equal(r.sabotages[0].kosten, 1);
  assert.equal(r.sabotages[0].meldTs, om(DI, 12));
  assert.equal(openDeal(r, om(DI, 12)).aan, A);
  assert.match(geweigerd(r, 'verrader', 'handlanger', om(DI, 12), { aan: B }), /open/);
  r = meld(r);
  // Nee van het lid: nu mag er een tweede aanbod.
  const nee = antwoordDeal(r, A, false, om(DI, 13));
  assert.equal(nee.ok, true);
  assert.equal(nee.ronde.deals[0].status, 'nee');
  assert.equal(nee.ronde.handlanger, null);
  r = meld(voer(nee.ronde, 'verrader', 'handlanger', om(WO, 10), { aan: B }));
  assert.equal(r.deals.length, 2);
  // Intrekken, maar een derde aanbod komt er niet: een ingetrokken deal telt als aangeboden.
  const in2 = trekDealIn(r, om(WO, 11));
  assert.equal(in2.ok, true);
  assert.equal(in2.ronde.deals[1].status, 'ingetrokken');
  assert.equal(openDeal(in2.ronde, om(WO, 11)), null);
  assert.match(geweigerd(in2.ronde, 'verrader', 'handlanger', om(DO, 9), { aan: C }), /twee keer/);
  assert.equal(bederfOver(in2.ronde), 4);
  // Een deal van een ander is niet te beantwoorden.
  assert.equal(antwoordDeal(r, A, true, om(WO, 11)).ok, false);
  assert.equal(trekDealIn(nee.ronde, om(WO, 11)).ok, false, 'niets om in te trekken');
});

test('deal: vervalt donderdag 12:00 op de minuut; aanbieden kan zolang de melding daarvóór valt', () => {
  const r = metDeal(A, om(WO, 10));
  assert.equal(openDeal(r, om(DO, 11, 59)).aan, A);
  assert.equal(openDeal(r, om(DO, 12)), null);
  assert.equal(antwoordDeal(r, A, true, om(DO, 12)).ok, false);
  assert.equal(trekDealIn(r, om(DO, 12)).ok, false);
  assert.equal(antwoordDeal(r, A, true, om(DO, 11, 59)).ok, true);
  assert.match(keukenReden(ronde(), 'verrader', 'handlanger', om(DO, 12), CTX), /vervalt/);
  // Do 10:59: de melding komt om 11:00 en het lid kan nog een uur antwoorden. Do 11:00: de melding zou om 12:00 komen.
  assert.equal(meldMoment(om(DO, 10, 59)), om(DO, 11));
  assert.equal(keukenReden(ronde(), 'verrader', 'handlanger', om(DO, 10, 59), CTX), null);
  assert.equal(meldMoment(om(DO, 11)), om(DO, 12));
  assert.match(keukenReden(ronde(), 'verrader', 'handlanger', om(DO, 11), CTX), /vervalt/);
  assert.match(keukenReden(ronde(), 'verrader', 'handlanger', om(DO, 11, 59), CTX), /vervalt/);
});

test('deal: het gekozen lid ziet en beantwoordt hem pas als de melding in het kanaal stond', () => {
  const stil = voer(ronde(), 'verrader', 'handlanger', om(DI, 11, 20), { aan: A });
  assert.equal(dealVoor(stil, A, om(DI, 11, 30)), null, 'vóór de melding van 12:00 ziet hij niets');
  assert.deepEqual(antwoordDeal(stil, A, true, om(DI, 11, 30)), { ok: false, reden: GEEN_DEAL });
  const gemeld = meld(stil);
  assert.equal(dealVoor(gemeld, A, om(DI, 12, 5)).aan, A);
  for (const ander of [V, B, C]) assert.equal(dealVoor(gemeld, ander, om(DI, 12, 5)), null, 'een ander ziet niets');
  assert.equal(dealVoor(gemeld, A, om(DO, 12)), null, 'donderdag 12:00 is hij weg');
  assert.equal(antwoordDeal(gemeld, A, true, om(DI, 12, 5)).ok, true);
});

test('deal: zolang de post van de melding onderweg is of mislukte, ziet het gekozen lid niets', () => {
  // De klok zet `gepost: false` vóór de post en `true` erna; mislukt hij, dan gaat de melding terug naar niet gemeld.
  const onderweg = metDeal(A, om(DI, 11));
  onderweg.sabotages[0].gepost = false;
  assert.equal(dealVoor(onderweg, A, om(DI, 12, 1)), null, 'de post is nog onderweg');
  assert.deepEqual(antwoordDeal(onderweg, A, true, om(DI, 12, 1)), { ok: false, reden: GEEN_DEAL });
  const gepost = metDeal(A, om(DI, 11));
  gepost.sabotages[0].gepost = true;
  assert.equal(dealVoor(gepost, A, om(DI, 12, 1)).aan, A, 'pas na de post');
  assert.equal(antwoordDeal(gepost, A, true, om(DI, 12, 1)).ok, true);
  // Mislukt de post tot donderdag 12:00, dan meldt de klok hem niet meer: hij vervalt zoals een late deal.
  const mislukt = metDeal(A, om(DO, 10, 30), { gemeld: false });
  assert.equal(dealMeldbaar(mislukt, mislukt.sabotages[0], om(DO, 11, 55)), true);
  assert.equal(dealMeldbaar(mislukt, mislukt.sabotages[0], om(DO, 12)), false);
});

test('deal: een verbannen of afwezige verrader kan niet intrekken, met dezelfde weigering als elke andere actie', () => {
  const r = metDeal(A, om(DI, 11), { gemeld: false });
  const geblokkeerd = { ...CTX, geblokkeerd: true };
  assert.deepEqual(trekDealIn(r, om(DI, 11, 30), geblokkeerd), { ok: false, reden: RK_GEBLOKKEERD });
  assert.equal(keukenReden(ronde(), 'verrader', 'gerucht', om(DI, 11, 30), geblokkeerd), RK_GEBLOKKEERD);
  assert.equal(trekDealIn(r, om(DI, 11, 30), CTX).ok, true);
  assert.equal(trekDealIn(r, om(DI, 11, 30)).ok, true, 'zonder ctx: zoals altijd');
});

test('deal: een verrader die buitenspel staat, kan niet intrekken, en hoort dat zoals bij elke andere actie', () => {
  const r = metDeal(A, om(DI, 11), { gemeld: false, uitgesloten: true });
  for (const ctx of [CTX, { ...CTX, geblokkeerd: true }, undefined]) {
    assert.deepEqual(trekDealIn(r, om(DI, 11, 30), ctx), { ok: false, reden: RK_UITGESLOTEN });
    assert.equal(keukenReden(r, 'verrader', 'gerucht', om(DI, 11, 30), ctx || CTX), RK_UITGESLOTEN);
  }
});

test('deal: intrekken vóór de melding laat de melding vervallen, maar het aanbod en het bederf zijn op', () => {
  const r = voer(ronde(), 'verrader', 'handlanger', om(DI, 11, 20), { aan: A });
  assert.equal(dealMeldbaar(r, r.sabotages[0], om(DI, 12)), true);
  const uit = trekDealIn(r, om(DI, 11, 40));
  assert.equal(uit.ok, true);
  const s = uit.ronde.sabotages[0];
  assert.deepEqual([s.gemeld, s.vervallen], [true, true], 'de klok meldt hem niet meer');
  assert.equal(dealMeldbaar(uit.ronde, r.sabotages[0], om(DI, 12)), false);
  assert.equal(bederfOver(uit.ronde), BEDERF - 1, 'het bederf komt niet terug');
  assert.equal(actiesVandaag(uit.ronde, om(DI, 12)), 1, 'en de actie telt voor vandaag');
  assert.equal(uit.ronde.deals[0].status, 'ingetrokken');
  assert.equal(r.sabotages[0].vervallen, undefined, 'de oude ronde blijft ongemoeid');
  // Na de melding blijft de melding gewoon staan: alleen de deal is ingetrokken.
  const na = trekDealIn(meld(r), om(DI, 13)).ronde;
  assert.deepEqual([na.sabotages[0].gemeld, na.sabotages[0].vervallen], [true, undefined]);
  // Meldbaar: alleen een deal die nog open staat, en niet meer na donderdag 12:00.
  const laat = voer(ronde(), 'verrader', 'handlanger', om(DO, 10, 30), { aan: B });
  assert.equal(dealMeldbaar(laat, laat.sabotages[0], om(DO, 11)), true);
  assert.equal(dealMeldbaar(laat, laat.sabotages[0], om(DO, 12, 5)), false, 'een tik die pas na 12:00 komt, meldt hem niet meer');
});

test('deal: ja maakt de handlanger, een tweede ja of een ja na intrekken doet niets', () => {
  const r = metDeal(A, om(DI, 11));
  const ja = antwoordDeal(r, A, true, om(DI, 13));
  assert.equal(ja.ok, true);
  assert.equal(ja.ronde.handlanger, A);
  assert.equal(ja.ronde.handlangerUit, false);
  assert.equal(ja.ronde.deals[0].status, 'ja');
  assert.equal(r.handlanger, null, 'de oude ronde blijft ongemoeid');
  assert.equal(rolVan(ja.ronde, A), 'handlanger');
  const nog = antwoordDeal(ja.ronde, A, true, om(DI, 14));
  assert.equal(nog.ok, false);
  assert.equal(nog.ronde, undefined);
  assert.equal(trekDealIn(ja.ronde, om(DI, 14)).ok, false, 'een deal met ja is niet meer in te trekken');
  const ingetrokken = trekDealIn(r, om(DI, 12)).ronde;
  assert.equal(antwoordDeal(ingetrokken, A, true, om(DI, 13)).ok, false);
  assert.equal(ingetrokken.handlanger, null);
  assert.match(geweigerd(ja.ronde, 'verrader', 'handlanger', om(WO, 10), { aan: B }), /al een handlanger/);
});

test('vervalsing: alleen de eerstvolgende hint, niet voor wie al vrij is, ook voor de verrader zelf', () => {
  const r = ronde();
  assert.equal(volgendeHint(r, om(DI, 12)), 3);
  assert.equal(volgendeHint(r, om(WO, 11, 4)), 3);
  assert.equal(volgendeHint(r, om(WO, 11, 5)), 4);
  assert.equal(volgendeHint(r, om(DO, 9, 4)), 4);
  assert.equal(volgendeHint(r, om(DO, 9, 5)), null);
  assert.equal(volgendeHint(ronde({ aanwijzingen: [{ dag: 3, vrij: A }] }), om(DI, 12)), 4, 'de hint van woensdag is er al');
  assert.equal(volgendeHint(ronde({ aanwijzingen: [{ dag: 3, vrij: A }, { dag: 4, vrij: B }] }), om(WO, 12)), null);

  assert.deepEqual(vervalsDoelen(r).sort(), [V, A, B, C, D, E].sort(), 'de verrader zelf staat erbij');
  const vrij = ronde({ aanwijzingen: [{ dag: 3, vrij: A }] });
  assert.equal(vervalsDoelen(vrij).includes(A), false);
  assert.equal(vervalsDoelen(vrij).includes(V), true);

  const na = voer(r, 'verrader', 'vervalsing', om(DI, 12), { vrij: V });
  assert.deepEqual(na.vervalsing, { dag: 3, vrij: V });
  assert.equal(na.sabotages[0].kosten, 2);
  assert.equal(na.sabotages[0].gemeld, true, 'een vervalsing wordt nooit gemeld');
  assert.equal(r.vervalsing, null);
  assert.match(geweigerd(na, 'verrader', 'vervalsing', om(WO, 12), { vrij: B }), /één keer/);
  assert.match(geweigerd(r, 'verrader', 'vervalsing', om(DI, 12), { vrij: 'U0ONBEKEND' }), /niet vrijspreken/);
  assert.match(geweigerd(vrij, 'verrader', 'vervalsing', om(DI, 12), { vrij: A }), /niet vrijspreken/);
  // De hint van donderdag.
  const donderdag = voer(vrij, 'verrader', 'vervalsing', om(WO, 12), { vrij: C });
  assert.deepEqual(donderdag.vervalsing, { dag: 4, vrij: C });
  assert.match(geweigerd(r, 'verrader', 'vervalsing', om(DO, 9, 5), { vrij: C }), /geen hint meer/);
});

test('vervalsing: nooit een lijst van verdachten onder de drie', () => {
  const vijf = ronde({ verdachten: [V, A, B, C, D] });
  assert.equal(vervalsDoelen(vijf).length, 5);
  assert.equal(vervalsDoelen({ ...vijf, aanwijzingen: [{ dag: 3, vrij: A }] }).length, 4, 'van vier naar drie mag nog');
  const drie = { ...vijf, aanwijzingen: [{ dag: 3, vrij: A }, { dag: 4, vrij: B }] };
  assert.deepEqual(vervalsDoelen(drie), []);
  assert.match(geweigerd(drie, 'verrader', 'vervalsing', om(DI, 12), { vrij: C }), /te kort|niet vrijspreken|geen hint/);
  assert.deepEqual(vervalsDoelen(ronde({ verdachten: [V, A, B], aanwijzingen: [] })), []);
});

test('evenement: uren in de toekomst, één per ronde; dinsdag kiest u al voor woensdag', () => {
  const dinsdag = evenementUren(ronde(), om(DI, 12));
  assert.equal(dinsdag.length, 7 + 4);
  assert.equal(dinsdag[0], om(WO, 10));
  assert.equal(dinsdag[6], om(WO, 16));
  assert.equal(dinsdag[7], om(DO, 10));
  assert.equal(dinsdag[10], om(DO, 13));
  // Alleen de toekomst: het uur dat nu begint is al voorbij.
  assert.equal(evenementUren(ronde(), om(WO, 10)).includes(om(WO, 10)), false);
  assert.equal(evenementUren(ronde(), om(WO, 9, 59))[0], om(WO, 10));
  assert.deepEqual(evenementUren(ronde(), om(WO, 16)), [om(DO, 10), om(DO, 11), om(DO, 12), om(DO, 13)]);
  assert.deepEqual(evenementUren(ronde(), om(DO, 13)), []);
  assert.deepEqual(evenementUren(ronde({ evenement: { vorm: 'vetronde', startTs: om(WO, 12) } }), om(DI, 12)), []);

  const r = voer(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(WO, 12), vorm: 'verloting' });
  assert.deepEqual(r.evenement, {
    vorm: 'verloting', startTs: om(WO, 12), gepost: false, ts: null, tot: om(WO, 12, 30), deelnemers: [], afgerond: false, rot: null,
  });
  const s = r.sabotages[0];
  assert.deepEqual([s.soort, s.kosten, s.meldTs, s.gemeld], ['evenement', 2, om(WO, 12), true]);
  assert.match(geweigerd(r, 'verrader', 'evenement', om(DI, 14), { startTs: om(WO, 13), vorm: 'vetronde' }), /geen uur|één keer/);
  assert.match(geweigerd(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(WO, 17), vorm: 'vetronde' }), /niet beschikbaar/);
  assert.match(geweigerd(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(DO, 14), vorm: 'vetronde' }), /niet beschikbaar/);
  assert.match(geweigerd(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(DI, 15), vorm: 'vetronde' }), /niet beschikbaar/);
  assert.match(geweigerd(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(WO, 12, 30), vorm: 'vetronde' }), /niet beschikbaar/);
  assert.match(geweigerd(ronde(), 'verrader', 'evenement', om(DI, 12), { startTs: om(WO, 12), vorm: 'bingo' }), /aankleding/);
  assert.deepEqual(Object.keys(EVENEMENTEN).sort(), ['proeverij', 'verloting', 'vetronde']);
  for (const e of Object.values(EVENEMENTEN)) assert.ok(e.naam && e.oproep);
});

test('evenementVervallen: niet gepost vóór donderdag 14:30, dan komt het nooit meer', () => {
  const r = ronde({ evenement: { vorm: 'vetronde', startTs: om(DO, 13), gepost: false, ts: null, tot: om(DO, 13, 30), deelnemers: [], afgerond: false, rot: null } });
  assert.equal(evenementVervallen(r, om(DO, 14, 29)), false, 'tot 14:30 haalt de klok het nog in');
  assert.equal(evenementVervallen(r, om(DO, 14, 30)), true);
  assert.equal(evenementVervallen({ ...r, evenement: { ...r.evenement, gepost: true } }, om(DO, 15)), false, 'gepost: het ging door');
  assert.equal(evenementVervallen(ronde(), om(DO, 15)), false, 'geen evenement: niets vervallen');
});

test('rondEvenementAf: twee deelnemers niets; drie: één -3, twee +2; de rotte kroket is geloot, ook de verrader kan hem trekken', () => {
  const evenement = (deelnemers) => ({ deelnemers });
  assert.deepEqual(rondEvenementAf(evenement([A, B]), () => 0.5), { rot: null, punten: {} });
  assert.deepEqual(rondEvenementAf(evenement([]), () => 0.5), { rot: null, punten: {} });
  assert.deepEqual(rondEvenementAf(evenement([A, A, B]), () => 0.5), { rot: null, punten: {} }, 'dubbel tellen telt niet');
  assert.deepEqual(rondEvenementAf(evenement([A, B, C]), () => 0), { rot: A, punten: { [A]: -3, [B]: 2, [C]: 2 } });
  assert.deepEqual(rondEvenementAf(evenement([A, B, C]), () => 0.5), { rot: B, punten: { [A]: 2, [B]: -3, [C]: 2 } });
  assert.deepEqual(rondEvenementAf(evenement([A, B, C]), () => 0.9999), { rot: C, punten: { [A]: 2, [B]: 2, [C]: -3 } });
  assert.equal(rondEvenementAf(evenement([A, B, C]), () => 1).rot, C, 'een rng die 1 teruggeeft valt niet buiten de lijst');
  const verrader = rondEvenementAf(evenement([V, A, B, C]), () => 0);
  assert.equal(verrader.rot, V);
  assert.equal(verrader.punten[V], -3);
  const vijf = rondEvenementAf(evenement([V, A, B, C, D]), () => 0.3);
  assert.equal(Object.values(vijf.punten).filter((p) => p === -3).length, 1);
  assert.equal(Object.values(vijf.punten).filter((p) => p === 2).length, 4);
});

test('groot: één per ronde, casino dicht als het casino uit staat wordt geweigerd', () => {
  assert.deepEqual(GROOT.casino, { effect: 'dicht', minuten: 120, botst: ['dicht', 'hogeTafel', 'goudenUur', 'omgekeerdUur'] });
  assert.deepEqual(GROOT.winkel, { effect: 'inflatie', minuten: 120, botst: ['inflatie', 'uitverkoop'] });
  assert.deepEqual(GROOT.duel, { effect: 'omgekeerdUur', minuten: 60, botst: ['duelverbod', 'omgekeerdUur', 'goudenUur', 'dicht'] });
  const r = voer(ronde(), 'verrader', 'groot', om(DI, 11), { keuze: 'winkel' });
  const s = r.sabotages[0];
  assert.deepEqual([s.soort, s.keuze, s.kosten, s.meldTs, s.gemeld], ['groot', 'winkel', 2, om(DI, 12), false]);
  assert.match(geweigerd(r, 'verrader', 'groot', om(WO, 11), { keuze: 'duel' }), /één keer/);
  assert.match(geweigerd(ronde(), 'verrader', 'groot', om(DI, 11), { keuze: 'casino' }, { ...CTX, casinoAan: false }), /casino staat uit/);
  assert.equal(doeActie(ronde(), 'verrader', 'groot', om(DI, 11), CTX, { keuze: 'casino' }).ok, true);
  assert.match(geweigerd(ronde(), 'verrader', 'groot', om(DI, 11), { keuze: 'bom' }), /kent de frituur niet/);
  assert.equal(doeActie(ronde(), 'verrader', 'groot', om(DI, 11), { ...CTX, casinoAan: false }, { keuze: 'duel' }).ok, true);
});

test('schuifGroot: do 13:00 -> 14:00, do 14:00 -> null', () => {
  assert.equal(schuifGroot(om(DO, 13), DO), om(DO, 14));
  assert.equal(schuifGroot(om(DO, 14), DO), null);
  assert.equal(schuifGroot(om(DO, 12), DO), om(DO, 13));
  assert.equal(schuifGroot(om(WO, 17), DO), om(WO, 18));
});

test('doeActie: verandert de meegegeven ronde niet (nieuwe objecten)', () => {
  const diepvries = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === 'object') diepvries(v); }); return Object.freeze(o); };
  const gevallen = [
    ['verrader', 'ranzig', om(DI, 10), undefined],
    ['verrader', 'greep', om(DI, 10), undefined],
    ['verrader', 'gerucht', om(DI, 10), gerucht()],
    ['verrader', 'handlanger', om(DI, 10), { aan: A }],
    ['verrader', 'vervalsing', om(DI, 10), { vrij: C }],
    ['verrader', 'evenement', om(DI, 10), { startTs: om(WO, 12), vorm: 'proeverij' }],
    ['verrader', 'groot', om(DI, 10), { keuze: 'duel' }],
    ['handlanger', 'gerucht', om(DI, 10), gerucht()],
  ];
  for (const [rol, actie, ts, opties] of gevallen) {
    const r = diepvries(ronde({ handlanger: rol === 'handlanger' ? H : null }));
    const kopie = JSON.stringify(r);
    const uit = doeActie(r, rol, actie, ts, CTX, opties);
    assert.equal(uit.ok, true, actie);
    assert.equal(JSON.stringify(r), kopie, `${actie} liet de oude ronde heel`);
    assert.notEqual(uit.ronde, r);
    assert.notEqual(uit.ronde.sabotages, r.sabotages);
    assert.equal(uit.ronde.sabotages.length, 1);
    assert.equal(uit.ronde.sabotages[0], uit.sabotage);
  }
  const afgewezen = doeActie(ronde(), 'verrader', 'gerucht', om(DI, 10), CTX, { tekst: '' });
  assert.equal(afgewezen.ok, false);
  assert.equal(afgewezen.ronde, undefined);
});

test('gerucht: een gesaneerd gerucht en de melding op het eerstvolgende hele uur', () => {
  const r = voer(ronde(), 'verrader', 'gerucht', om(DI, 11, 20), { tekst: '  Het   vet   stinkt <!channel> ' });
  const s = r.sabotages[0];
  assert.equal(s.tekst.includes('<'), false);
  assert.equal(s.tekst.includes('  '), false);
  assert.equal(s.meldTs, meldMoment(om(DI, 11, 20)));
  assert.equal(s.meldTs, om(DI, 12));
  assert.equal(s.gemeld, false);
  assert.match(geweigerd(ronde(), 'verrader', 'gerucht', om(DI, 11), { tekst: 'ab' }), /weinig woorden/);
});

test('weigeringen noemen nooit de naam of het id van een ander lid', () => {
  const rondes = [
    ronde(), ronde({ uitgesloten: true }), ronde({ handlanger: H }), metDeal(A, om(DI, 11)),
    metDeal(A, om(DI, 11), { status: 'ja', handlanger: A }),
  ];
  const opties = [undefined, gerucht(), { aan: A }, { aan: V }, { vrij: A }, { vrij: V }, { startTs: om(WO, 12), vorm: 'vetronde' }, { keuze: 'casino' }];
  for (const r of rondes) for (const rol of ['verrader', 'handlanger', null]) for (const actie of Object.keys(ACTIES)) for (const o of opties) for (const ts of [om(DI, 12), om(DO, 12), om(DO, 14)]) {
    const reden = keukenReden(r, rol, actie, ts, { ...CTX, vijandActief: false, vetpot: 0, casinoAan: false }, o);
    if (reden) for (const id of IDS) assert.equal(reden.includes(id), false, reden);
  }
  for (const reden of [antwoordDeal(ronde(), A, true, om(DI, 12)).reden, antwoordDeal(rondes[3], B, true, om(DI, 12)).reden, trekDealIn(ronde(), om(DI, 12)).reden]) {
    assert.ok(reden);
    for (const id of IDS) assert.equal(reden.includes(id), false, reden);
  }
});

test('antwoordDeal: wie geen deal heeft, merkt niet of er een deal voor een ander openstaat', () => {
  const zonder = ronde();
  const voorAnder = metDeal(A, om(DI, 11));
  const nu = om(DI, 13);
  for (const ja of [true, false]) {
    const uitKaal = antwoordDeal(zonder, B, ja, nu);
    assert.deepEqual(antwoordDeal(voorAnder, B, ja, nu), uitKaal);
    assert.deepEqual(uitKaal, { ok: false, reden: 'Er ligt geen deal meer voor u. Het vet is vergeten wat het bood.' });
    assert.equal(uitKaal.reden, GEEN_DEAL);
    // Ook wie de deal krijgt, merkt vóór de melding niets.
    assert.deepEqual(antwoordDeal(metDeal(A, om(DI, 11), { gemeld: false }), A, ja, nu), uitKaal);
  }
  // Ook nadat de deal beantwoord of ingetrokken is.
  const beantwoord = antwoordDeal(voorAnder, A, false, nu).ronde;
  const ingetrokken = trekDealIn(voorAnder, nu).ronde;
  for (const r of [beantwoord, ingetrokken]) assert.deepEqual(antwoordDeal(r, B, true, nu), antwoordDeal(zonder, B, true, nu));
});
