// Rooktest: de eigen emoji van de werkruimte (december 2026), in de echte index.js.
// - Een lid schrijft iets waar een eigen emoji bij hoort: de Kroket God zet hem eronder.
// - Een mention: de Kroket God krijgt de emoji aangereikt in zijn prompt.
// - Een gast die een lid antwoordt, krijgt hem in zijn prompt; wie Benito antwoordt :shhhbenito:.
// - Benito die lang doordramt: :shhhbenito: op zijn eigen bericht. Benito zelf krijgt die nooit aangereikt.
// - De slimme laag met opgenomen emoji (Emojigieterij): korte klassen eigen1, eigen2, … terug naar de naam.
// Groq is hier nep (een eigen global fetch, die groq-sdk bij het laden van index.js overneemt), zodat
// we de prompts kunnen lezen. Elk ander verkeer faalt, net als in het harnas.
'use strict';

const verzoeken = []; // { systeem, vraag } per nep-Groq-aanroep
let slimAntwoord = 'geen'; // wat de nep-Groq de slimme laag antwoordt (stap 7 zet er een eigen klasse in)
const BENITO_TEKST = 'Kijk, ik zeg het maar één keer. Wij werken hier met een snackroadmap, met focus en met een strategie ' +
  'die tot ver na het volgende kwartaal reikt. Wie dat niet ziet, mist de grote lijn van dit bedrijf.\n\n— Benito M.';

globalThis.fetch = async (url, opts = {}) => {
  const adres = String(url?.url ?? url);
  if (!adres.startsWith('http://127.0.0.1:9')) throw new Error('geen netwerk in de rooktest');
  const body = JSON.parse(opts.body || '{}');
  const systeem = body.messages?.find(m => m.role === 'system')?.content || '';
  const vraag = body.messages?.filter(m => m.role === 'user').map(m => m.content).join('\n') || '';
  verzoeken.push({ systeem, vraag });
  const inhoud = /Welke reactie\? Eén woord\./.test(vraag) ? slimAntwoord
    : /Jij bent Benito M\./.test(systeem) ? BENITO_TEKST
      : /Jij bent Delta-gast\./.test(systeem) ? 'Benito, het is goed zo. Even ademhalen.\n\n— Delta-gast'
        : 'Zo spreekt de Kroket God: genoteerd, en vergeten.';
  return new Response(JSON.stringify({
    id: 'nep', object: 'chat.completion', created: 0, model: body.model,
    choices: [{ index: 0, message: { role: 'assistant', content: inhoud }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

// Wat de bot logt: zo zien we welke emoji er gezet en aangereikt worden (het harnas legt reactions.add niet vast).
const regels = [];
const echtLog = console.log;
console.log = (...a) => { regels.push(a.map(String).join(' ')); echtLog(...a); };
const gelogd = (patroon) => regels.some(r => patroon.test(r));

require('./harnas.js')(async (h) => {
  h.schrijf('instellingen.json', { stilModus: false, weekendRust: false, alleenTestkanaal: false, emojiRegels: true, emojiSlim: true, emojiFrequentie: 'hoog' });
  // De volgorde telt: het eerste trefwoord dat voorkomt, wint. "deltagast ... benito" is dus voor de Delta-gast.
  h.schrijf('personas.json', {
    delta: { naam: 'Delta-gast', systemPrompt: 'Een rustige gast die anderen kalmeert.', trefwoord: 'deltagast', actief: true, ongevraagd: false, icoon: ':dove_of_peace:' },
    benito: { naam: 'Benito M.', systemPrompt: 'Een manager die overal een strategie in ziet en graag lang praat.', trefwoord: 'benito', actief: true, ongevraagd: false, icoon: ':briefcase:' },
  });
  // Elke kans valt raak (alles ligt onder 0,05, onder elke kans hieronder) en een loting kiest de eerste.
  // Niet steeds hetzelfde getal: Bottleneck maakt er job-id's van, en die moeten verschillen.
  const echtRandom = Math.random;
  let worp = 0;
  Math.random = () => 0.05 * ((++worp % 99_991) + 1) / 100_000;
  let ts = 5000;
  const bericht = async (user, text) => { await h.gebeurtenis('message', { user, text, channel: 'CKANAAL', ts: String(++ts) }); await h.wacht(300); };

  // 1. Reacties op leden: één lid per bericht, want per persoon geldt een eigen rem. De Slack-limiter laat
  //    één aanroep per 1,2 seconde door, dus eerst alles versturen en dan wachten.
  await bericht('UA', 'nou nou, dit gaat naar HR');
  await bericht('UB', 'jij en ik, 16:00 paardenstal');
  await bericht('UC', ':hihi: :hihi: :huilie: :hihi: :hihi:');
  await bericht('UD', 'de kroket haat mij weer');
  await bericht('UE', 'wie ben jij nou weer');
  await bericht('UF', 'ff casino dan maar');
  const reacties = () => regels.filter(r => /🙂 Emoji :/.test(r)).length;
  for (let i = 0; i < 60 && reacties() < 6; i++) await h.wacht(500); // hoogstens een halve minuut
  h.ok(gelogd(/Emoji :naarhr: op een bericht \(regel hr\)/), 'ongepast: :naarhr:');
  h.ok(gelogd(/Emoji :paardenstal: op een bericht \(regel uitdaging\)/), 'een uitdaging: :paardenstal:');
  h.ok(gelogd(/Emoji :nuttigbestede: op een bericht \(regel emojispam\)/), 'alleen emoji: :nuttigbestede:');
  h.ok(gelogd(/Emoji :krokethaatmij: op een bericht \(regel pech\)/), 'pech: :krokethaatmij:');
  h.ok(gelogd(/Emoji :wiebenjij: op een bericht \(regel onbekende\)/), 'een onbekende: :wiebenjij:');
  h.ok(gelogd(/Emoji :ffcasino: op een bericht \(regel casino\)/), 'gokken: :ffcasino:');
  const reactiesNaLeden = reacties();
  h.ok(reactiesNaLeden === 6, `zes berichten, zes reacties (${reactiesNaLeden})`);

  // 2. Een mention: de emoji-tip staat in wat de Kroket God te lezen krijgt, niet in de vaste systeemprompt.
  const voorMention = verzoeken.length;
  await h.gebeurtenis('app_mention', { user: 'UA', text: '<@UBOT> ik ga dit echt naar HR sturen', channel: 'CKANAAL', ts: String(++ts) });
  await h.wacht(1500);
  h.ok(gelogd(/Emoji-tip :naarhr: voor Kroket God/), 'mention: de Kroket God krijgt :naarhr: aangereikt');
  const mentionVerzoeken = verzoeken.slice(voorMention).filter(v => /:naarhr:/.test(v.systeem + v.vraag));
  h.ok(mentionVerzoeken.length > 0 && /EIGEN EMOJI \(mag, hoeft niet\)/.test(mentionVerzoeken[0].systeem + mentionVerzoeken[0].vraag),
    'de tip zit in het verzoek aan het model');

  // 3. Een gast die bij naam genoemd wordt, antwoordt het lid en krijgt een passende emoji aangereikt.
  //    Benito draaft daarbij lang door: :shhhbenito: op zijn eigen bericht.
  const postsVoor = h.posts.length;
  await bericht('UB', 'benito, wat een plezier weer');
  await h.wacht(4000); // zijn post, en daarna de reactie, gaan allebei door de limiter
  h.ok(gelogd(/Emoji-tip :watplezier: voor Benito M\./), 'Benito krijgt :watplezier: aangereikt bij "wat een plezier"');
  const benitoPrompt = verzoeken.find(v => /Jij bent Benito M\./.test(v.systeem));
  h.ok(benitoPrompt && /:watplezier:/.test(benitoPrompt.systeem), 'de tip staat in Benito zijn systeemprompt');
  h.ok(!verzoeken.some(v => /Jij bent Benito M\./.test(v.systeem) && /:shhhbenito:/.test(v.systeem)), 'Benito krijgt :shhhbenito: nooit aangereikt');
  h.ok(h.posts.slice(postsVoor).some(p => /snackroadmap/.test(p.text || '')), 'Benito heeft gesproken');
  h.ok(gelogd(/Emoji :shhhbenito: op een bericht van Benito/), 'lang doorgedraafd: :shhhbenito: op zijn bericht');

  // 4. Een andere gast die over Benito wordt aangesproken, krijgt :shhhbenito: aangereikt. (Het antwoord van
  //    een gast óp Benito, via de gastenkring, wacht een halve minuut en hoogstens eens per drie uur: dat
  //    pad dekken de unittests van kiesSchrijfEmoji met vorigeSpreker.)
  await bericht('UC', 'deltagast, wat vind jij van het verhaal van benito?');
  await h.wacht(1500);
  const deltaPrompt = verzoeken.find(v => /Jij bent Delta-gast\./.test(v.systeem));
  h.ok(deltaPrompt && /:shhhbenito:/.test(deltaPrompt.systeem), 'wie het over Benito heeft, krijgt :shhhbenito: aangereikt');

  // 5. De rem: bij "hoog" hoogstens acht tips per uur, en elke tip staat in de log.
  const tips = regels.filter(r => /Emoji-tip :/.test(r)).length;
  h.ok(tips >= 3 && tips <= 8, `aantal tips binnen de rem (${tips})`);

  // 6. Alles uit: geen reacties en geen tips meer.
  h.schrijf('instellingen.json', { stilModus: false, weekendRust: false, alleenTestkanaal: false, emojiRegels: false, emojiSlim: false, emojiFrequentie: 'hoog' });
  const voorUit = regels.length;
  const verzoekenVoorUit = verzoeken.length;
  await h.gebeurtenis('app_mention', { user: 'UD', text: '<@UBOT> dit gaat naar HR', channel: 'CKANAAL', ts: String(++ts) });
  await h.wacht(500);
  const naUit = verzoeken.slice(verzoekenVoorUit);
  h.ok(naUit.length > 0 && !naUit.some(v => /EIGEN EMOJI/.test(v.systeem + v.vraag)), 'schakelaar uit: de Kroket God krijgt geen emoji aangereikt');
  h.ok(!regels.slice(voorUit).some(r => /🙂 Emoji/.test(r)), 'schakelaar uit: geen tip en geen reactie in de log');

  // 7. De slimme laag met opgenomen emoji (de Emojigieterij), los van de klok: slimmeEmoji zelf. Elke opgenomen
  //    emoji is een korte klasse eigen1, eigen2, … met de betekenis van de eigenaar, en het antwoord van het
  //    model gaat terug naar de emojinaam, ook als twee namen alleen in - en _ verschillen.
  h.schrijf('eigenemoji.json', { lijst: [
    { naam: 'vet-spat', zin: 'het vet spat', betekenis: 'het gaat mis in de frituur', ts: 1 },
    { naam: 'vet_spat', zin: 'vet spat weer', betekenis: 'het gaat alweer mis', ts: 2 },
  ] });
  const slimVoor = verzoeken.length;
  slimAntwoord = 'eigen2';
  const gekozen = await h.index.slimmeEmoji('de friteuse vliegt bijna in brand');
  const slimVraag = verzoeken.slice(slimVoor).find(v => /Welke reactie\? Eén woord\./.test(v.vraag));
  h.ok(slimVraag && /- eigen1: het gaat mis in de frituur\n- eigen2: het gaat alweer mis\n- geen:/.test(slimVraag.systeem) && /- sarcasme: /.test(slimVraag.systeem),
    'slimme laag: de opgenomen emoji staan als eigen1 en eigen2 in het palet, met hun betekenis');
  h.ok(gekozen === 'vet_spat', `slimme laag: het antwoord eigen2 wordt :vet_spat: (${gekozen})`);
  slimAntwoord = 'eigen1';
  h.ok(await h.index.slimmeEmoji('de friteuse vliegt bijna in brand') === 'vet-spat', 'slimme laag: het antwoord eigen1 wordt :vet-spat:');
  slimAntwoord = 'geen';
  h.ok(await h.index.slimmeEmoji('de friteuse vliegt bijna in brand') === null, 'slimme laag: geen blijft niets');
  Math.random = echtRandom;
});
