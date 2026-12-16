// ── De Rotte Kroket 2: kring, snippers en alibi's ─────────────────────────────
//
// Bij de trekking kiest de bot naast de verrader twee andere verdachten: samen de kring van drie. Geen enkele ware hint
// of snipper noemt een lid van de kring, dus er blijven altijd minstens drie verdachten over, hoe de groep de
// informatie ook combineert. Deze module legt dat plan vast en kiest de alibi-zinnen.
//
// Puur: geen I/O en geen klok; de aanroeper geeft `rng` mee. Zie rottehints.test.js.

'use strict';

const GEHEUGEN = 12;
const ALIBI_TELLERS = { visioen: 'visioen', roofGepleegd: 'roof_poging', geboden: 'veiling_bod', gegund: 'gunst' };

// Per feit [onware vorm, ware vorm]; elke zin bevat {naam}.
const HINTZINNEN = {
  duelGewonnen: [[
    '{naam} won sinds de trekking geen enkel duel. De frituur ziet een slachtoffer, geen complot.',
    '{naam} heeft sinds de trekking geen duel op zijn naam. Zo weinig dreiging ziet het vet zelden.',
    'Van {naam} is sinds de trekking geen duelzege bekend. Het vet haalde er zijn schouders over op.',
  ], [
    '{naam} won sinds de trekking een duel, in het volle licht. Wie zo opvalt, sluipt niet.',
    '{naam} sloeg sinds de trekking een medelid in het stof. Luidruchtig, plomp en volkomen eerlijk.',
    'Sinds de trekking won {naam} een duel. Het vet rook zweet, maar geen bederf.',
  ]],
  weekvijandAangevallen: [[
    '{naam} liet de weekvijand sinds de trekking met rust. Lui is het wel, rot is het niet.',
    '{naam} hief sinds de trekking geen wapen tegen de weekvijand. Het vet noteert lafheid en spreekt vrij.',
    'De weekvijand heeft {naam} sinds de trekking niet gezien. De frituur wel: slapend, en onschuldig.',
  ], [
    '{naam} ging sinds de trekking de weekvijand te lijf. De korst zat scheef, het hart zat goed.',
    '{naam} sloeg sinds de trekking op de weekvijand in. Het vet telde de spetters en vond ze zuiver.',
    'Sinds de trekking stond {naam} oog in oog met de weekvijand. Daar ruikt men een verrader meteen.',
  ]],
  geofferd: [[
    '{naam} offerde sinds de trekking niets. Gierig, oordeelt het vet, en verder niets.',
    'Het Vetbad wacht sinds de trekking vergeefs op {naam}. Een krent dus. Geen verrader.',
    '{naam} hield sinds de trekking de hand op de knip. Het vet kent dat soort, en het is ongevaarlijk.',
  ], [
    '{naam} offerde sinds de trekking in het Vetbad. Wie offert, heeft een schoon geweten.',
    '{naam} wierp sinds de trekking kroketpunten in het vet. Het vet onthoudt wie het voedt.',
    'Sinds de trekking druipt er een offer van {naam} in het Vetbad. Het smaakte naar onschuld en een beetje naar mosterd.',
  ]],
  casinoGespeeld: [[
    '{naam} is deze ronde het casino niet binnengegaan. Zoveel deugd is verdacht, maar niet strafbaar.',
    'De croupier heeft {naam} deze ronde niet gezien. Het vet noemt dat saai en spreekt vrij.',
    '{naam} bleef deze ronde weg van de speeltafels. Wie zo voorzichtig leeft, bederft niets.',
  ], [
    '{naam} zat deze ronde in het casino. Iemand met een geheim plan had betere dingen te doen.',
    'De croupier zweert dat {naam} deze ronde aan zijn tafel zat. Het vet gelooft de croupier.',
    '{naam} gokte deze ronde in het casino. Dwaas, meent het vet, maar niet bedorven.',
  ]],
  heeftVerbond: [[
    '{naam} staat in geen enkel verbond. Eenzaam, zegt het vet, en dat is geen misdaad.',
    'Niemand deelt een verbond met {naam}. Het vet heeft medelijden en geen argwaan.',
    '{naam} heeft geen bondgenoten. Het vet zocht naar een complot en vond een lege stoel.',
  ], [
    '{naam} heeft een verbond. De bondgenoten staan in, en het vet neemt daar genoegen mee.',
    'Er staat een verbond op naam van {naam}. Wie al zoveel namen moet onthouden, houdt geen geheim vol.',
    '{naam} is gebonden aan een verbond. Het vet woog de eed en vond hem knapperig.',
  ]],
  heeftTitel: [[
    '{naam} draagt geen titel van het Rijk. Voor verraad is enige ambitie vereist.',
    'In het register der titels ontbreekt {naam}. Het vet bladerde twee keer en sloeg het boek dicht.',
    '{naam} bezit geen titel. Het vet zag een gewone kroket, en die was gaar.',
  ], [
    '{naam} draagt een titel van het Rijk. Het vet controleerde de oorkonde: vlekken, maar echt.',
    'Het Rijk gaf {naam} een titel. Wie zo graag bewonderd wordt, werkt niet in het donker.',
    '{naam} loopt rond met een titel. Het vet hoorde hem al van ver aankomen.',
  ]],
  bovenMidden: [[
    '{naam} staat niet in de bovenste helft van de verdachten. Zo weinig buit past bij geen enkel plan.',
    'De buidel van {naam} is niet zwaarder dan die van de meesten. Het vet voelde eraan en gaf hem terug.',
    '{naam} bungelt niet bovenaan. Het vet herkent pech als het pech ziet.',
  ], [
    '{naam} staat in de bovenste helft van de verdachten. Wie wint, hoeft niet te bederven.',
    'De buidel van {naam} is zwaarder dan die van de meesten. Het vet telde na en vond geen vreemde munt.',
    '{naam} doet het beter dan de helft van de verdachten. Het vet is jaloers, niet achterdochtig.',
  ]],
  visioen: [[
    '{naam} vroeg sinds de trekking geen visioen aan de frituur. Geen fantasie, geen verraad.',
    'De frituur toonde {naam} sinds de trekking geen enkel visioen. Er werd ook niet om gevraagd.',
    '{naam} liet de visioenen sinds de trekking aan anderen over. Het vet waardeert een nuchter lid.',
  ], [
    '{naam} riep sinds de trekking een visioen op. Het vet keek mee en zag niets verdachts, wel iets lelijks.',
    'Sinds de trekking staarde {naam} in het vet en kreeg een visioen. Het vet staarde terug en was gerust.',
    '{naam} vroeg de frituur sinds de trekking om een visioen. Wie iets verbergt, klopt niet bij het vet aan.',
  ]],
  roofGepleegd: [[
    '{naam} beroofde sinds de trekking niemand. Netjes. Bijna te netjes, maar het vet laat het erbij.',
    'Er is sinds de trekking geen kluis geplunderd door {naam}. De frituur zag schone handen.',
    '{naam} waagde sinds de trekking geen rooftocht. Het vet noemt dat braaf en kijkt verder.',
  ], [
    '{naam} ging sinds de trekking op rooftocht, met naam en toenaam. Een dief dus. Geen verrader.',
    'Sinds de trekking stond {naam} met een koevoet bij andermans kluis. Het vet kent het verschil tussen gulzig en rot.',
    '{naam} waagde sinds de trekking een roof. Wie zo openlijk steelt, heeft voor de rest geen tijd.',
  ]],
  geboden: [[
    '{naam} bood sinds de trekking op geen enkele veiling. Het vet zag een dichte beurs en een open gezicht.',
    'De veilingmeester hoorde sinds de trekking niets van {naam}. Het vet hoorde ook niets, en dat is een goed teken.',
    '{naam} liet de veiling sinds de trekking voorbijgaan. Geen hebzucht, geen motief.',
  ], [
    '{naam} bood sinds de trekking mee op de veiling. Het vet zag begeerte, en die was eerlijk.',
    'Sinds de trekking stak {naam} de hand op bij de veiling. Die hand was vet, maar niet van bederf.',
    '{naam} deed sinds de trekking een bod. Wie koopt, is van plan te blijven.',
  ]],
  gegund: [[
    '{naam} gunde sinds de trekking niemand een punt. Krenterig, en dat is al straf genoeg.',
    'Sinds de trekking gaf {naam} niets weg. Het vet had een verrader guller verwacht.',
    'Geen gunst van {naam} sinds de trekking. Het vet zucht, en spreekt vrij.',
  ], [
    '{naam} gunde sinds de trekking een medelid een punt uit eigen beurs. Het vet kreeg er een brok van in de keel.',
    'Sinds de trekking gaf {naam} een kroketpunt weg. Het vet zocht naar de bijbedoeling en vond er geen.',
    '{naam} was sinds de trekking vrijgevig. Verraders tellen hun punten, weggeven doen ze niet.',
  ]],
};

const kies = (lijst, rng) => lijst[Math.min(lijst.length - 1, Math.floor(rng() * lijst.length))];

function schud(lijst, rng) {
  const a = [...lijst];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Het plan ligt vast bij de trekking. Snippers noemen alleen buitenstaanders, nooit de woensdagnaam en nooit het lid zelf.
// Eén gewoon lid heeft altijd een aangebrande snipper: bij vijf verdachten het lid voor wie niemand over is, anders een geloot lid.
function maakHintplan({ verrader, verdachten, rng }) {
  const anderen = schud(verdachten.filter((id) => id !== verrader), rng);
  const kring = [verrader, anderen[0], anderen[1]];
  const buiten = schud(verdachten.filter((id) => !kring.includes(id)), rng);
  const woensdag = buiten[0];
  const doelen = buiten.slice(1);

  const doelenVoor = (id) => doelen.filter((d) => d !== id);
  const gewoon = schud(verdachten.filter((id) => id !== verrader), rng);
  const aangebrand = gewoon.find((id) => doelenVoor(id).length === 0) || gewoon[0];
  // Leden die zelf een genoemde buitenstaander zijn hebben minder keus: die eerst, dan de vrije leden.
  const leden = [...gewoon.filter((id) => doelen.includes(id)), ...gewoon.filter((id) => !doelen.includes(id))];

  const snippers = { [verrader]: { soort: 'leeg' }, [aangebrand]: { soort: 'aangebrand' } };
  const genoemd = Object.fromEntries(doelen.map((d) => [d, 0]));
  for (const id of leden) {
    if (id === aangebrand) continue;
    const mogelijk = doelenVoor(id);
    const minst = Math.min(...mogelijk.map((d) => genoemd[d]));
    const over = kies(mogelijk.filter((d) => genoemd[d] === minst), rng);
    genoemd[over]++;
    snippers[id] = { soort: 'niet', over };
  }
  const donderdag = kies(doelen.filter((d) => genoemd[d] > 0), rng);
  return { kring, hints: { 3: woensdag, 4: donderdag }, snippers };
}

// Wie spreekt deze weekdag vrij? Een vervalsing gaat voor het plan. Sprak een vervalsing woensdag al de geplande
// donderdagnaam vrij, dan spreekt donderdag de geplande woensdagnaam vrij.
function hintVoor(ronde, weekdag) {
  const hints = ronde.hints || {};
  if (ronde.vervalsing && ronde.vervalsing.dag === weekdag) return { vrij: ronde.vervalsing.vrij, vervalst: true };
  if (weekdag === 4 && hints[4]) {
    const woensdag = (ronde.aanwijzingen || []).find((a) => a.dag === 3) || hintVoor(ronde, 3);
    if (woensdag.vrij === hints[4]) return { vrij: hints[3] || null, vervalst: false };
  }
  return { vrij: hints[weekdag] || null, vervalst: false };
}

function vrijgesproken(ronde) {
  return [...new Set((ronde.aanwijzingen || []).map((a) => a.vrij).filter(Boolean))];
}

function nogVerdacht(ronde) {
  const vrij = new Set(vrijgesproken(ronde));
  return ronde.verdachten.filter((id) => !vrij.has(id));
}

// Eerst een daad die wel gebeurde (ware feiten), dan pas een die niet gebeurde; binnen die groep een zin die nog niet
// in het geheugen staat. Is alles gebruikt, dan toch een zin uit de eerste groep. Geen bekende feiten: null.
function kiesAlibi({ feiten, geheugen, rng }) {
  const gebruikt = new Set(geheugen || []);
  const opties = (waar) => Object.keys(feiten || {})
    .filter((feit) => HINTZINNEN[feit] && Boolean(feiten[feit]) === waar)
    .flatMap((feit) => HINTZINNEN[feit][waar ? 1 : 0].map((zin, i) => ({ sleutel: `${feit}:${waar ? 'waar' : 'onwaar'}:${i}`, zin })));
  const groepen = [opties(true), opties(false)].filter((g) => g.length);
  if (!groepen.length) return null;
  for (const groep of groepen) {
    const vers = groep.filter((o) => !gebruikt.has(o.sleutel));
    if (vers.length) return kies(vers, rng);
  }
  return kies(groepen[0], rng);
}

function onthoud(geheugen, sleutel) {
  return [...(geheugen || []), sleutel].slice(-GEHEUGEN);
}

module.exports = { maakHintplan, hintVoor, vrijgesproken, nogVerdacht, kiesAlibi, onthoud, HINTZINNEN, ALIBI_TELLERS, GEHEUGEN };
