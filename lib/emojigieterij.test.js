const { test } = require('node:test');
const assert = require('node:assert/strict');
const g = require('./emojigieterij.js');

const leden = {
  UA: { naam: 'Alfa Deltahoek', voornaam: 'alfa', bijnaam: 'Kroketkoning Alfa' },
  UB: { naam: 'Bravo van der Charlie', voornaam: 'bravo', bijnaam: 'Bitterbal' },
};
const negeer = new Set(['de', 'het']);

test('toetsZin: een gewone zin gaat door', () => {
  assert.deepEqual(g.toetsZin('  dit gaat   naar HR ', { leden, negeer }), { ok: true, zin: 'dit gaat naar HR', woorden: ['dit', 'gaat', 'naar', 'HR'] });
  assert.equal(g.toetsZin('16:00 paardenstal').ok, true);
  assert.equal(g.toetsZin('da meen jij nië').ok, true);
});
test('toetsZin: weigeringen', () => {
  assert.equal(g.toetsZin('').reden, 'leeg');
  assert.equal(g.toetsZin('   ').reden, 'leeg');
  assert.equal(g.toetsZin('hoi <@U123ABC>').reden, 'opmaak');
  assert.equal(g.toetsZin('kijk <https://x.nl|hier>').reden, 'opmaak');
  assert.equal(g.toetsZin('dat is :kroket_popper:').reden, 'opmaak');
  assert.equal(g.toetsZin('kroket #1 😀').reden, 'tekens');
  assert.equal(g.toetsZin('een twee drie vier vijf zes zeven').reden, 'te_veel_woorden');
  assert.equal(g.toetsZin('aaaaaaaaaaaa bbbbbbbbbbbb cccccccccccc dddd').reden, 'te_lang');
  assert.equal(g.toetsZin('onverbiddelijkheid').reden, 'woord_te_lang');
});
test('toetsZin: zonder letter of cijfer valt er niets te gieten', () => {
  for (const zin of ['-', '!?', '...', "' , -", ': !', '?!?! ...']) assert.equal(g.toetsZin(zin).reden, 'tekens', zin);
  assert.equal(g.toetsZin('1!').ok, true);
  assert.equal(g.toetsZin('é?').ok, true);
  assert.match(g.weigerTekst('tekens'), /letter of cijfer/);
});
test('toetsZin en bevatLedennaam: namen van leden, ruim', () => {
  assert.equal(g.toetsZin('shhh alfa', { leden, negeer }).reden, 'naam');            // voornaam
  assert.equal(g.toetsZin('deltahoek wint', { leden, negeer }).reden, 'naam');       // achternaam
  assert.equal(g.toetsZin('DÉLTAHÖEK!', { leden, negeer }).reden, 'naam');           // accent, leesteken
  assert.equal(g.toetsZin('hoi bravo', { leden, negeer }).reden, 'naam');            // voornaam van een lid met tussenvoegsels
  assert.equal(g.toetsZin('kroketkoning alfa is er', { leden, negeer }).reden, 'naam'); // bijnaam
  assert.equal(g.toetsZin('van de charlie af', { leden, negeer }).reden, 'naam');    // 'charlie' is een naamdeel
  assert.equal(g.bevatLedennaam('van de kaart', leden, negeer), false);              // tussenvoegsels tellen niet
  assert.equal(g.bevatLedennaam('alfabet soep', leden, negeer), false);              // geen heel woord
  assert.equal(g.bevatLedennaam('bitterbal wint', leden, negeer), true);             // hele bijnaam
  assert.equal(g.bevatLedennaam('shhh benito', leden, negeer), false);               // gast, geen lid
});
test('stelNaamVoor', () => {
  assert.equal(g.stelNaamVoor(['dit', 'gaat', 'naar', 'HR'], []), 'ditgaatnaarhr');
  assert.equal(g.stelNaamVoor(['16:00', 'paardenstal'], []), '1600paardenstal');
  assert.equal(g.stelNaamVoor(['dit', 'gaat', 'naar', 'HR'], ['ditgaatnaarhr', 'ditgaatnaarhr2']), 'ditgaatnaarhr3');
  assert.equal(g.stelNaamVoor(['wat', 'is', 'dit', 'nou'], []), 'watisditnou');        // kort genoeg: vulwoorden blijven
  const lang = g.stelNaamVoor(['wat', 'is', 'dit', 'nou', 'weer', 'allemaal'], []);   // 23 tekens
  assert.equal(lang, 'watallemaal');                                                   // vulwoorden eruit
  const kap = g.stelNaamVoor(['frikandellen', 'kaassouffles', 'berenklauwen'], []);
  assert.ok(kap.length <= g.MAX_NAAM && /^[a-z0-9]+$/.test(kap));
  assert.equal(g.stelNaamVoor(['Één', 'café'], []), 'eencafe');
});
test('kiesGenre: trefwoord, niet tweemaal achter elkaar, anders langst ongebruikt', () => {
  const alle = ['wordart', 'foutmelding', 'breakingnews', 'bewaking', 'vechtspel', 'soap', 'gameover', 'mspaint'];
  assert.equal(g.kiesGenre('dit gaat naar hr', { beschikbaar: alle, recent: [] }), 'breakingnews');
  assert.notEqual(g.kiesGenre('dit gaat naar hr', { beschikbaar: alle, recent: ['soap', 'breakingnews'] }), 'breakingnews');
  assert.equal(g.kiesGenre('ff casino', { beschikbaar: [...alle, 'neon'], recent: [] }), 'neon'); // trefwoord casino
  assert.equal(g.kiesGenre('ff casino', { beschikbaar: [...alle, 'neon'], recent: ['neon'] }) === 'neon', false); // niet tweemaal achter elkaar
  const recent = ['wordart', 'foutmelding', 'breakingnews', 'bewaking', 'vechtspel', 'soap', 'gameover'];
  assert.equal(g.kiesGenre('hallo daar', { beschikbaar: alle, recent }), 'mspaint');    // nooit gebruikt wint
  assert.equal(g.kiesGenre('hallo daar', { beschikbaar: alle, recent: [] }), g.kiesGenre('hallo daar', { beschikbaar: alle, recent: [] })); // deterministisch
  assert.ok(Object.keys(g.GENRE_WOORDEN).length === 12);
});
test('legVoorstelVast: laatste, voorstellen en genres', () => {
  let s = g.legVoorstelVast(undefined, { id: 'a1', userId: 'UA', zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', genre: 'breakingnews', url: 'https://r2/emoji/a.gif', ts: 1 });
  assert.equal(s.laatste.UA.naam, 'ditgaatnaarhr');
  assert.equal(s.voorstellen[0].status, 'voorgesteld');
  assert.deepEqual(s.genres, ['breakingnews']);
  for (let i = 0; i < 70; i++) s = g.legVoorstelVast(s, { id: `x${i}`, userId: 'UB', zin: 'z', naam: `n${i}`, genre: 'soap', url: 'u', ts: i + 2 });
  assert.equal(s.voorstellen.length, 60);
  assert.equal(s.voorstellen.at(-1).id, 'x69');
  assert.equal(s.genres.length, 12);
  assert.ok(g.bezetteNamen(s).includes('n69'));
});
test('markeerGevonden, koppelNaam, neemOp, schrapEigen', () => {
  let s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', genre: 'soap', url: 'u', ts: 1 });
  s = g.legVoorstelVast(s, { id: 'a2', userId: 'UB', zin: 'ff casino', naam: 'ffcasino2', genre: 'neon', url: 'u2', ts: 2 });
  assert.equal(g.neemOp([], s, 'a1', 'plagerig melden', 5).reden, 'niet_gevonden');
  const m = g.markeerGevonden(s, new Set(['ditgaatnaarhr']));
  assert.equal(m.gewijzigd, 1);
  assert.equal(g.koppelNaam(m.staat, 'a2', 'ffcasinootje', new Set(['ditgaatnaarhr'])).reden, 'niet_in_slack');
  const k = g.koppelNaam(m.staat, 'a2', 'ffcasinootje', new Set(['ffcasinootje']));
  assert.equal(k.staat.voorstellen[1].naam, 'ffcasinootje');
  assert.equal(k.staat.voorstellen[1].status, 'gevonden');
  assert.equal(g.neemOp([], k.staat, 'a1', '  ', 5).reden, 'geen_betekenis');
  const o = g.neemOp([], k.staat, 'a1', 'plagerig melden', 5);
  assert.deepEqual(o.eigen, [{ naam: 'ditgaatnaarhr', zin: 'dit gaat naar HR', betekenis: 'plagerig melden', ts: 5 }]);
  assert.equal(o.staat.voorstellen[0].status, 'opgenomen');
  assert.equal(g.neemOp(o.eigen, o.staat, 'a1', 'nog eens', 6).reden, 'al_opgenomen');
  assert.deepEqual(g.schrapEigen(o.eigen, 'ditgaatnaarhr'), []);
});
test('de staat van de spot-emoji (spot) blijft bewaard bij elke wijziging van de voorstellen', () => {
  const spot = { week: '2026-W50', aantal: 1, laatsteDoel: 'UB', ts: 1 };
  let s = g.legVoorstelVast({ spot }, { id: 'a1', userId: 'UA', zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', genre: 'soap', url: 'u', ts: 1 });
  assert.deepEqual(s.spot, spot);
  s = g.markeerGevonden(s, new Set(['ditgaatnaarhr'])).staat;
  assert.deepEqual(s.spot, spot);
  s = g.koppelNaam(s, 'a1', 'hr', new Set(['hr'])).staat;
  assert.deepEqual(s.spot, spot);
  s = g.neemOp([], s, 'a1', 'plagerig melden', 2).staat;
  assert.deepEqual(s.spot, spot);
  assert.notEqual(s.spot, spot, 'een kopie, niet hetzelfde object');
  assert.equal(Object.hasOwn(g.legVoorstelVast({}, { id: 'b', userId: 'UA', zin: 'z', naam: 'z', genre: 'soap', url: 'u', ts: 1 }), 'spot'), false);
});
test('antwoordBericht en teksten', () => {
  const a = g.antwoordBericht({ zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif' });
  assert.equal(a.blocks[1].type, 'image');
  assert.equal(a.blocks[1].image_url, 'https://r2/emoji/a.gif');
  assert.match(a.blocks[2].text.text, /`ditgaatnaarhr`/);
  assert.match(a.text, /:ditgaatnaarhr:/);
  assert.match(g.weigerTekst('saldo', { saldo: 2 }), /U heeft er 2/);
  assert.equal(g.weigerTekst('leeg'), g.uitlegTekst());
  assert.match(g.weigerTekst('iets raars'), /niets afgeschreven/);
});
test('antwoordBericht: een herhaling noemt geen kosten, de uitleg blijft', () => {
  const v = { zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif' };
  const kosten = (b) => b.blocks.at(-1).elements[0].text;
  assert.match(kosten(g.antwoordBericht(v)), new RegExp(`−${g.KOSTEN} kroketpunten`));
  const h = g.antwoordBericht(v, { herhaling: true });
  assert.doesNotMatch(JSON.stringify(h), /−\d/);
  assert.match(kosten(h), /Emoji toevoegen → bestand kiezen → naam `ditgaatnaarhr`/);
  assert.match(kosten(h), /zonder zin toont hem opnieuw\.$/);
  assert.equal(h.blocks[1].image_url, v.url);
});

test('antwoordBericht: in het testkanaal gratis, zonder afschrijving', () => {
  const v = { zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif' };
  const t = g.antwoordBericht(v, { gratis: true });
  assert.doesNotMatch(JSON.stringify(t), /−\d/);
  assert.match(t.blocks.at(-1).elements[0].text, /testkanaal: gratis en onbeperkt/);
});
test('publiekBericht: voor iedereen, de maker bij zijn bijnaam, zonder kosten', () => {
  const v = { zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif', verhaal: 'Zeta viel in het vet.', maker: 'Zeta' };
  const p = g.publiekBericht(v);
  assert.match(p.blocks[0].text.text, /De Emojigieterij goot de woorden van Zeta in heet vet\./);
  assert.match(p.blocks[0].text.text, /_«dit gaat naar HR»_/);
  assert.equal(p.blocks[1].type, 'image');
  assert.equal(p.blocks[1].image_url, v.url);
  assert.equal(p.blocks[2].text.verbatim, true);
  assert.match(p.blocks[3].text.text, /`ditgaatnaarhr`[\s\S]*<https:\/\/r2\/emoji\/a\.gif\|ditgaatnaarhr\.gif downloaden>/);
  assert.match(p.blocks.at(-1).elements[0].text, /voegt hem zelf toe: Emoji toevoegen → bestand kiezen → naam `ditgaatnaarhr`/);
  assert.match(p.text, /https:\/\/r2\/emoji\/a\.gif/);
  assert.doesNotMatch(JSON.stringify(p), /−\d|kroketpunten|Kwijt|<@/);
});
test('publiekBericht: een bijnaam met opmaaktekens wordt ontsnapt, zonder verhaal geen verhaalblok', () => {
  const p = g.publiekBericht({ zin: 'a', naam: 'a', url: 'https://r2/emoji/a.gif', maker: 'Zeta <!here> & <@U1>' });
  assert.match(p.blocks[0].text.text, /Zeta &lt;!here&gt; &amp; &lt;@U1&gt;/);
  assert.doesNotMatch(p.text, /<!here>|<@U1>/);
  assert.equal(p.blocks.filter((b) => b.type === 'section').length, 2);
  assert.match(g.publiekBericht({ zin: 'a', naam: 'a', url: 'u' }).blocks[0].text.text, /Ongepaneerde vreemdeling/);
});
test('bevestigTekst: kosten, of gratis in het testkanaal', () => {
  assert.equal(g.bevestigTekst(), `⚜️ _Uw emoji staat in het kanaal (−${g.KOSTEN} kroketpunten). Kwijt? \`/kroketgod paneer\` zonder zin toont hem opnieuw._`);
  assert.match(g.bevestigTekst({ gratis: true }), /staat in het kanaal \(testkanaal: gratis en onbeperkt\)/);
  assert.doesNotMatch(g.bevestigTekst({ gratis: true }), /−\d/);
});
test('stelNaamVoor: de naam is alleen a-z0-9', () => {
  assert.equal(g.stelNaamVoor(['straße', 'øl'], []), 'strasseol');
  assert.equal(g.stelNaamVoor(['Æther', 'łódź', 'đạ', 'þing', 'cœur'], []).match(/^[a-z0-9]+$/) !== null, true);
  assert.equal(g.stelNaamVoor(['日本語'], []), 'emoji');
  assert.equal(g.toetsZin('straße øl').ok, true); // de zin mag het wel
});
test('koppelNaam wijzigt zijn invoer niet', () => {
  const s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'z', naam: 'oud', genre: 'soap', url: 'u', ts: 1 });
  const voor = JSON.stringify(s);
  const k = g.koppelNaam(s, 'a1', 'nieuw', new Set(['nieuw']));
  assert.equal(k.ok, true);
  assert.equal(k.staat.laatste.UA.naam, 'nieuw');
  assert.equal(JSON.stringify(s), voor);
});
test('neemOp: de betekenis hoogstens MAX_BETEKENIS tekens, na het bijknippen van spaties', () => {
  const s = g.markeerGevonden(g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'z', naam: 'n', genre: 'soap', url: 'u', ts: 1 }), new Set(['n'])).staat;
  assert.equal(g.MAX_BETEKENIS, 200);
  assert.deepEqual(g.neemOp([], s, 'a1', 'x'.repeat(201), 2), { ok: false, reden: 'te_lang' });
  assert.equal(g.neemOp([], s, 'a1', `  ${'x'.repeat(200)}  `, 2).eigen[0].betekenis, 'x'.repeat(200));
});
test('geen dubbele namen: koppelNaam weigert de naam van een ander voorstel, neemOp een naam die al in de lijst staat', () => {
  let s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'het vet spat', naam: 'vetspat', genre: 'soap', url: 'u1', ts: 1 });
  s = g.legVoorstelVast(s, { id: 'a2', userId: 'UB', zin: 'vet spat weer', naam: 'vetspatweer', genre: 'neon', url: 'u2', ts: 2 });
  const slack = new Set(['vetspat', 'vetspatweer']);
  s = g.markeerGevonden(s, slack).staat;
  assert.deepEqual(g.koppelNaam(s, 'a2', 'vetspat', slack), { ok: false, reden: 'bezet' });
  assert.equal(g.koppelNaam(s, 'a1', 'vetspat', slack).ok, true); // zijn eigen naam mag
  // Een oud voorstel kan uit de lijst van 60 gevallen zijn terwijl zijn emoji nog in de eigen lijst staat.
  const eigen = [{ naam: 'vetspatweer', zin: 'ouder', betekenis: 'b', ts: 0 }];
  assert.deepEqual(g.neemOp(eigen, s, 'a2', 'het gaat alweer mis', 3), { ok: false, reden: 'al_in_lijst' });
  assert.equal(g.neemOp(eigen, s, 'a1', 'het gaat mis', 3).ok, true);
});
test('koppelNaam laat een opgenomen voorstel met rust', () => {
  let s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'z', naam: 'oud', genre: 'soap', url: 'u', ts: 1 });
  s = g.markeerGevonden(s, new Set(['oud'])).staat;
  const o = g.neemOp([], s, 'a1', 'betekenis', 2);
  const voor = JSON.stringify(o.staat);
  assert.deepEqual(g.koppelNaam(o.staat, 'a1', 'nieuw', new Set(['nieuw'])), { ok: false, reden: 'al_opgenomen' });
  assert.equal(JSON.stringify(o.staat), voor);
  assert.equal(g.neemOp(o.eigen, o.staat, 'a1', 'nog eens', 3).reden, 'al_opgenomen');
});

test('legVoorstelVast bewaart het idee; recenteIdeeen geeft de laatste acht', () => {
  let s = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'z', naam: 'n', genre: 'scene', idee: 'De kroket als inspecteur', url: 'u', ts: 1 });
  assert.equal(s.voorstellen[0].idee, 'De kroket als inspecteur');
  assert.equal(s.laatste.UA.idee, 'De kroket als inspecteur');
  assert.deepEqual(g.recenteIdeeen(s), ['De kroket als inspecteur']);
  for (let i = 0; i < 12; i++) s = g.legVoorstelVast(s, { id: `x${i}`, userId: 'UB', zin: 'z', naam: `n${i}`, genre: 'soap', idee: `idee ${i}`, url: 'u', ts: i + 2 });
  assert.equal(g.recenteIdeeen(s).length, 8);
  assert.equal(g.recenteIdeeen(s).at(-1), 'idee 11');
  assert.equal(g.recenteIdeeen(s)[0], 'idee 4');
  // zonder idee (oude aanroep) komt er niets bij, en een lege staat geeft een lege lijst
  const zonder = g.legVoorstelVast(s, { id: 'y', userId: 'UB', zin: 'z', naam: 'ny', genre: 'soap', url: 'u', ts: 99 });
  assert.equal(g.recenteIdeeen(zonder).at(-1), 'idee 11');
  assert.deepEqual(g.recenteIdeeen(undefined), []);
});
test('soortVan: stijl, scène of tekening, uit de genre van een voorstel', () => {
  assert.equal(g.soortVan('scene'), 'scène');
  assert.equal(g.soortVan('tekening'), 'tekening');
  assert.equal(g.soortVan('neon'), 'stijl');
  assert.equal(g.soortVan(undefined), 'stijl');
});

test('paneer: de teksten noemen /kroketgod paneer, nooit emoji', () => {
  const v = { zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif' };
  const alles = [g.uitlegTekst(), JSON.stringify(g.antwoordBericht(v)), JSON.stringify(g.antwoordBericht(v, { herhaling: true })), ...g.RITUEEL,
    ...['leeg', 'te_veel_woorden', 'te_lang', 'opmaak', 'tekens', 'naam', 'limiet', 'saldo', 'bezig', 'uit', 'fout'].map((r) => g.weigerTekst(r, { saldo: 1 }))].join('\n');
  assert.match(g.uitlegTekst(), /`\/kroketgod paneer dit gaat naar HR`/);
  assert.match(JSON.stringify(g.antwoordBericht(v)), /\/kroketgod paneer` zonder zin/);
  assert.doesNotMatch(alles, /kroketgod emoji/);
});

test('RITUEEL: het wachtbericht en twee stappen: met het eindantwoord vier, dus één over voor de herhaling (M2)', () => {
  assert.equal(g.RITUEEL.length, 3);
  assert.ok(Object.isFrozen(g.RITUEEL));
  const kaal = g.RITUEEL.map((t) => t.replace(/[_*]/g, ''));
  for (const [i, woord] of ['Het vet borrelt…', 'De ragout wordt gekneed…', 'Het paneermeel valt…'].entries()) assert.ok(kaal[i].includes(woord), woord);
  for (const t of g.RITUEEL) assert.ok(typeof t === 'string' && t.length > 0 && t.length <= 80, t);
});

test('antwoordBericht: het verhaal staat onder de GIF, niet in de naam', () => {
  const verhaal = 'De Kroket God doopte Bitterbal in het vet. Bitterbal kwam er knapperig uit.';
  const a = g.antwoordBericht({ zin: 'dit gaat naar HR', naam: 'ditgaatnaarhr', url: 'https://r2/emoji/a.gif', verhaal });
  const beeld = a.blocks.findIndex((b) => b.type === 'image');
  const verhaalBlok = a.blocks.findIndex((b) => JSON.stringify(b).includes(verhaal));
  assert.ok(verhaalBlok === beeld + 1, `verhaal in blok ${verhaalBlok}, beeld in ${beeld}`);
  // verbatim: Slack maakt van tekst in het verhaal geen links of vermeldingen.
  assert.equal(a.blocks[verhaalBlok].text.type, 'mrkdwn');
  assert.equal(a.blocks[verhaalBlok].text.verbatim, true);
  assert.doesNotMatch(a.blocks[beeld].alt_text, /Bitterbal/);
  assert.match(JSON.stringify(a.blocks), /`ditgaatnaarhr`/);
  // Zonder verhaal (of een leeg verhaal, of een herhaling zonder verhaal) geen leeg blok.
  for (const zonder of [undefined, '', '   ']) {
    const b = g.antwoordBericht({ zin: 'z', naam: 'n', url: 'https://r2/emoji/b.gif', verhaal: zonder });
    assert.equal(b.blocks.length, 4);
  }
});

// I2: een ledennaam in vermomming. Een lid "Alfa" met de bijnaam "Snackbaron".
const vermomd = { UA: { naam: 'Alfa', voornaam: 'alfa', bijnaam: 'Snackbaron' } };
test('toetsZin: een ledennaam in vermomming wordt geweigerd', () => {
  for (const zin of [
    'al-fa is loco', 'a.l.f.a is loco', "al'fa is loco", 'al fa is loco', 'A L F A!',  // streepjes, puntjes, losse letters
    'ＡＬＦＡ is loco', '𝐀𝐥𝐟𝐚 is loco',                                                // breedletters, wiskundeletters
    'Аlfa is loco', 'Αlfa is loco', 'ΑLFΑ',                                          // Cyrillische en Griekse A
    'SNACK BARON!', 'SNACK-BARON', 'snack baron rules', 'Ѕnackbaron',               // de bijnaam in stukken, Cyrillische S
    'al日fa is loco',                                                                // een letter die de emojinaam niet haalt
    'al de fa en zonneschijnen',                                                     // de emojinaam laat vulwoorden weg: alfazonneschijnen
  ]) {
    assert.equal(g.toetsZin(zin, { leden: vermomd, negeer }).reden, 'naam', zin);
  }
});
test('toetsZin: gewone zinnen komen er nog door', () => {
  for (const zin of ['dit gaat naar HR', 'alfabet soep', 'het vet spat', 'snack time', 'baron von snack', 'al het vet', 'fa la la', 'een snackbar', 'привет мир', 'Ωmega kroket']) {
    assert.equal(g.toetsZin(zin, { leden: vermomd, negeer }).ok, true, zin);
  }
});
// Go-live 2: gewone woorden uit een bijnaam (bitterbal, blauwe, lang) mogen, de bijnaam als geheel niet.
const STOPWOORDEN = new Set('de het een en van in op aan met voor door om bij is was wel niet dat dit die er te of als maar mr mevr dr sir prof'.split(' '));
const echte = {
  UA: { naam: 'De Blauwe Bitterbal', voornaam: '', bijnaam: 'De Blauwe Bitterbal' },
  UB: { naam: 'Mr. Frikandelpet', voornaam: '', bijnaam: 'Mr. Frikandelpet' },
  UC: { naam: 'Pim Pietersen', voornaam: 'Pim', bijnaam: 'Snackbaron' },
  UD: { naam: 'Te Lang Gebakken Bal', voornaam: '', bijnaam: 'Te Lang Gebakken Bal' },
};
test('naamdelen: bijnaamwoorden zijn geen naamdelen, de bijnaam zonder stopwoorden wel', () => {
  const d = (lid) => [...g.naamdelen(lid, STOPWOORDEN)];
  assert.ok(d(echte.UA).includes('blauwebitterbal'));
  assert.ok(!d(echte.UA).includes('bitterbal'));
  assert.ok(d(echte.UB).includes('frikandelpet'));
  assert.ok(d(echte.UD).includes('langgebakkenbal'));
  assert.ok(!d(echte.UD).includes('lang'));
  assert.ok(d(echte.UC).includes('pietersen'));   // echte naam naast bijnaam: gesplitst
  assert.ok(d(echte.UC).includes('pim'));         // voornaam heel
});
test('toetsZin: gewone woorden uit een bijnaam mogen, de bijnaam zelf niet', () => {
  for (const zin of ['pak een bitterbal', 'bitterbal of frikandel', 'blauwe thee', 'dit duurt lang', 'bitterbal met mosterd', 'gebakken ei', 'een bal']) {
    assert.equal(g.toetsZin(zin, { leden: echte, negeer: STOPWOORDEN }).ok, true, zin);
  }
  for (const zin of [
    'blauwe bitterbal is loco', 'de blauwe bitterbal', 'frikandelpet is loco', 'mr frikandelpet', 'MR. FRIKANDELPET',
    'lang gebakken bal', 'te lang gebakken bal',
    'pietersen is loco', 'pim is loco', 'snackbaron', 'snack-baron', 'Ѕnackbaron', 'ＳＮＡＣＫＢＡＲＯＮ', 'p.i.m is loco',
  ]) {
    assert.equal(g.toetsZin(zin, { leden: echte, negeer: STOPWOORDEN }).reden, 'naam', zin);
  }
});
test('stelNaamVoor: breedletters, wiskundeletters en Cyrillische lookalikes worden gewone letters', () => {
  assert.equal(g.stelNaamVoor(['ＨＲ', 'ｋｒｏｋｅｔ'], []), 'hrkroket');
  assert.equal(g.stelNaamVoor(['𝐕𝐞𝐭'], []), 'vet');
  assert.equal(g.stelNaamVoor(['Кроket'], []), 'kpoket'); // К en р lijken op K en p
});

// ── Eén per uur ─────────────────────────────────────────────────────────────
const T0 = Date.UTC(2026, 11, 11, 10, 0);
const MIN = 60_000;
test('magGieten: zonder eerdere emoji mag het, daarna pas als de vorige een uur oud is', () => {
  assert.equal(g.UUR_MS, 60 * MIN);
  assert.deepEqual(g.magGieten(undefined, 'UA', T0), { ok: true });
  assert.deepEqual(g.magGieten({}, 'UA', T0), { ok: true });
  const s = g.boekGiet({}, 'UA', T0);
  assert.deepEqual(g.magGieten(s, 'UA', T0 + MIN), { ok: false, wachtMs: 59 * MIN });
  assert.deepEqual(g.magGieten(s, 'UA', T0 + 60 * MIN - 1), { ok: false, wachtMs: 1 });
  assert.deepEqual(g.magGieten(s, 'UA', T0 + 60 * MIN), { ok: true }, 'precies een uur later mag het');
  assert.deepEqual(g.magGieten(s, 'UA', T0 + 61 * MIN), { ok: true });
  assert.deepEqual(g.magGieten(s, 'UB', T0 + MIN), { ok: true }, 'per lid');
});
test('boekGiet: legt het moment vast onder gegoten, de oude staat blijft heel', () => {
  const oud = g.legVoorstelVast({}, { id: 'a1', userId: 'UA', zin: 'z', naam: 'n', genre: 'soap', url: 'u', ts: T0 });
  const voor = JSON.stringify(oud);
  const s = g.boekGiet(oud, 'UA', T0);
  assert.deepEqual(s.gegoten, { UA: T0 });
  assert.equal(JSON.stringify(oud), voor);
  assert.equal(s.voorstellen.length, 1, 'de voorstellen blijven');
  const s2 = g.boekGiet(s, 'UB', T0 + 5 * MIN);
  assert.deepEqual(s2.gegoten, { UA: T0, UB: T0 + 5 * MIN });
  assert.deepEqual(s.gegoten, { UA: T0 }, 'ook de vorige staat blijft heel');
  assert.deepEqual(g.boekGiet(s2, 'UA', T0 + 70 * MIN).gegoten.UA, T0 + 70 * MIN);
});
test('kopie (M10): een onbekende sleutel en gegoten overleven elke wijziging van de voorstellen', () => {
  const extra = { nieuwVeld: { a: 1 }, gegoten: { UA: T0 } };
  let s = g.legVoorstelVast(extra, { id: 'a1', userId: 'UA', zin: 'z', naam: 'n', genre: 'soap', url: 'u', ts: 1 });
  assert.deepEqual([s.nieuwVeld, s.gegoten], [extra.nieuwVeld, extra.gegoten]);
  s = g.markeerGevonden(s, new Set(['n'])).staat;
  assert.deepEqual([s.nieuwVeld, s.gegoten], [extra.nieuwVeld, extra.gegoten]);
  s = g.koppelNaam(s, 'a1', 'm', new Set(['m'])).staat;
  assert.deepEqual([s.nieuwVeld, s.gegoten], [extra.nieuwVeld, extra.gegoten]);
  s = g.neemOp([], s, 'a1', 'betekenis', 2).staat;
  assert.deepEqual([s.nieuwVeld, s.gegoten], [extra.nieuwVeld, extra.gegoten]);
  assert.notEqual(s.gegoten, extra.gegoten, 'gegoten is een kopie');
});
test('weigerTekst limiet: over hoeveel minuten, naar boven afgerond, minstens 1', () => {
  assert.match(g.weigerTekst('limiet', { wachtMs: 59 * MIN + 1 }), /Over 60 minuten/);
  assert.match(g.weigerTekst('limiet', { wachtMs: 30 * MIN }), /Over 30 minuten/);
  assert.match(g.weigerTekst('limiet', { wachtMs: 1 }), /Over 1 minuut\b/);
  assert.match(g.weigerTekst('limiet', { wachtMs: 0 }), /Over 1 minuut\b/);
  assert.match(g.weigerTekst('limiet'), /Over 1 minuut\b/);
  const t = g.weigerTekst('limiet', { wachtMs: 12 * MIN });
  assert.match(t, /^_.*koelt af.*_$/);
  assert.ok(!t.includes('\n') && !/[Mm]orgen/.test(t), t);
});
test('uitlegTekst: één per uur', () => {
  assert.match(g.uitlegTekst(), /Eén per uur/);
  assert.doesNotMatch(g.uitlegTekst(), /per dag/);
});
