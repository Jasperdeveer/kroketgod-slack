// Rooktest: de Meme van de Dag (december 2026), in de echte index.js.
// - Een werkdag om 15:30: één GIF in het kanaal plus de emoji in de draad eronder.
// - Opnieuw starten (herstart, nog een cron): geen tweede meme.
// - Niets in het weekend, op een feestdag, op een stille dag of als de instelling uit staat.
// - Inhalen bij de opstart: tussen 15:30 en 17:00 wel, ervoor en erna niet.
// - Een upload die eenmaal faalt: de herkansing plaatst hem, zonder dubbele meme. Faalt hij twee
//   keer, of keurt de tweede keuring hem af: geen meme, wel een fout in meme.json en het auditlog.
// Groq is hier nep (een eigen global fetch, die groq-sdk bij het laden van index.js overneemt).
'use strict';

const path = require('path');
const fs = require('fs');

const verzoeken = []; // { systeem, vraag } per nep-Groq-aanroep
let veiligAntwoord = 'NEE';
// Per dag een eigen moment, zodat de herhalingscontrole niet in de weg zit.
const MOMENTEN = {
  koffiezetapparaat: 'DIT WAS GEEN KOFFIE',
  magnetron: 'DRIE UUR ONTDOOIEN',
  printer: 'DE PRINTER WINT WEER',
  parkeerplaats: 'WIE STAAT ER NOU',
  kerstmuts: 'DE MUTS BLIJFT OP',
  vergaderzaal: 'TOCH WEER BEZET',
};

function memeAntwoord(vraag) {
  const regels = vraag.split('\n');
  for (const [woord, woorden] of Object.entries(MOMENTEN)) {
    const regel = regels.find((r) => /^K\d+ \[\d\d:\d\d\] /.test(r) && r.includes(woord));
    if (!regel) continue;
    const [, bron, naam] = regel.match(/^(K\d+) \[\d\d:\d\d\] ([^:]+):/);
    const genre = (vraag.match(/Genres die nu mogen:\n- ([a-z]+):/) || [])[1] || 'wordart';
    return JSON.stringify({ bron, moment: `${naam} en de ${woord}`, waarom: 'herkenbaar', genre, woorden, caption: `De ${woord} versloeg ${naam} vandaag glansrijk.` });
  }
  // Geen moment van de dag meer over (afgekeurd in de eerste poging): dan maar het eerste bericht.
  const eerste = regels.find((r) => /^K\d+ \[\d\d:\d\d\] /.test(r));
  if (!eerste) return '{"geen":true}';
  const [, bron, naam] = eerste.match(/^(K\d+) \[\d\d:\d\d\] ([^:]+):/);
  return JSON.stringify({ bron, moment: 'een bericht', waarom: 'zomaar', genre: 'wordart', woorden: 'GEWOON EEN BERICHT', caption: `${naam} schreef gewoon een bericht.` });
}

globalThis.fetch = async (url, opts = {}) => {
  const adres = String(url?.url ?? url);
  if (!adres.startsWith('http://127.0.0.1:9')) throw new Error('geen netwerk in de rooktest');
  const body = JSON.parse(opts.body || '{}');
  const systeem = body.messages?.find((m) => m.role === 'system')?.content || '';
  const vraag = body.messages?.filter((m) => m.role === 'user').map((m) => m.content).join('\n') || '';
  verzoeken.push({ systeem, vraag });
  const inhoud = /meme-redacteur/.test(systeem) ? memeAntwoord(vraag)
    : /Is deze meme kwetsend of ongepast\?/.test(vraag) ? veiligAntwoord
      : 'Zo spreekt de Kroket God: genoteerd, en vergeten.';
  return new Response(JSON.stringify({
    id: 'nep', object: 'chat.completion', created: 0, model: body.model,
    choices: [{ index: 0, message: { role: 'assistant', content: inhoud }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

require('./harnas.js')(async (h) => {
  const { amsMoment } = require('../../lib/rottekroket.js');
  const { gifInfo } = require('../../lib/memebeeld.js');
  const uitMap = process.env.MEME_UIT || null; // zet dit om de GIF's na afloop te bekijken
  h.schrijf('instellingen.json', { stilModus: false, weekendRust: true, alleenTestkanaal: false, memeVanDeDag: true });
  const leden = { UA: 'Alfa', UB: 'Bravo', UC: 'Charlie', UD: 'Delta', UE: 'Echo', UF: 'Foxtrot' };
  const ids = Object.keys(leden);
  // Een dag vol berichten: `aantal` stuks tussen 09:00 en 15:00, met het moment van de dag erin.
  const vulDag = (dag, aantal, moment = null) => {
    for (let i = 0; i < aantal; i++) {
      const id = ids[i % ids.length];
      const tekst = i === 2 && moment ? `Ik heb vandaag echt gedoe gehad met de ${moment}, niet te geloven`
        : i === 3 && moment ? 'hahaha nee toch, dat meen je niet'
          : `Bericht ${i} van ${leden[id]} over de lunch en de planning van vandaag`;
      h.index.voegToeAanArchief({ soort: 'lid', spreker: leden[id], sprekerId: id, tekst, ts: amsMoment(dag, 9, 0) + i * 20 * 60 * 1000 });
    }
  };
  const meme = (dag, uur, minuut, modus = 'cron') => h.index.memeVanDeDag(h.client, { nu: amsMoment(dag, uur, minuut), modus });
  const memeVan = (dag) => h.lees('meme.json').dagen?.[dag] || null;
  const bewaar = (u) => { if (uitMap) { fs.mkdirSync(uitMap, { recursive: true }); fs.writeFileSync(path.join(uitMap, `${u.id}-${u.filename}`), u.buf); } };

  // 1. Maandag 16 november, 15:30: één meme met de emoji in de draad.
  const MA = '2026-11-16';
  vulDag(MA, 12, 'koffiezetapparaat');
  h.index.voegToeAanArchief({ soort: 'lid', spreker: 'Bravo', sprekerId: 'UB', tekst: 'Volgens mij is Charlie de verrader van deze week', ts: amsMoment(MA, 11, 5) });
  h.index.voegToeAanArchief({ soort: 'lid', spreker: 'Charlie', sprekerId: 'UC', tekst: 'NA-AFKAP: dit kwam pas om kwart voor vier', ts: amsMoment(MA, 15, 45) });
  // Slack kent het koffiebericht met vier reacties (één van de bot zelf telt niet).
  const koffieMs = amsMoment(MA, 9, 0) + 2 * 20 * 60 * 1000;
  h.schakel.historie = (fn, args) => (fn === 'history' && args.oldest && args.latest ? {
    ok: true, response_metadata: {},
    messages: [{ ts: `${koffieMs / 1000}`, user: 'UC', text: 'Ik heb vandaag echt gedoe gehad met de koffiezetapparaat, niet te geloven',
      reactions: [{ name: 'joy', count: 4, users: ['UA', 'UB', 'UD', 'UBOT'] }] }],
  } : null);
  const voor = verzoeken.length;
  const uit1 = await meme(MA, 15, 30);
  h.schakel.historie = null;
  h.ok(uit1.ok && uit1.status === 'geplaatst', `maandag 15:30: geplaatst (${uit1.status} ${uit1.fout || ''})`);
  h.ok(h.uploads.length === 2, `twee uploads: de meme en de emoji (${h.uploads.length})`);
  const [hoofd, emoji] = h.uploads;
  const hi = hoofd && gifInfo(hoofd.buf);
  const ei = emoji && gifInfo(emoji.buf);
  h.ok(hoofd?.kanaal === 'CKANAAL' && !hoofd.thread && hoofd.filename === `meme-van-de-dag-${MA}.gif`, 'de meme staat in het hoofdkanaal, niet in een draad');
  h.ok(hi && hi.breedte === 480 && hi.bytes < 2 * 1024 * 1024 && hi.lus === 0 && hi.duurMs < 10_000, `kanaal-GIF: 480 px, ${hi?.bytes} bytes, ${hi?.duurMs} ms, eindeloos`);
  h.ok(emoji?.thread === hoofd?.ts, 'de emoji staat in de draad onder de meme');
  h.ok(ei && ei.breedte === 128 && ei.hoogte === 128 && ei.bytes < 128 * 1024 && ei.lus === 0, `emoji-GIF: 128×128, ${ei?.bytes} bytes`);
  h.ok(emoji?.filename === 'dit-was-geen-koffie.gif' && /`dit-was-geen-koffie`/.test(emoji.tekst), 'de emoji heeft een voorgestelde naam');
  h.ok(/Charlie/.test(hoofd?.tekst || '') && !/<@/.test(hoofd?.tekst || ''), 'onderschrift met de bijnaam, zonder tag');
  const keuzePrompt = verzoeken.slice(voor).find((v) => /meme-redacteur/.test(v.systeem));
  h.ok(!!keuzePrompt, 'het model kreeg de keuzeprompt');
  h.ok(keuzePrompt && /koffiezetapparaat/.test(keuzePrompt.vraag) && /\(3 reacties\)/.test(keuzePrompt.vraag), 'de reacties uit Slack staan erbij (zonder die van de bot)');
  h.ok(keuzePrompt && !/verrader van deze week/.test(keuzePrompt.vraag), 'de verrader komt nooit in de prompt');
  h.ok(keuzePrompt && !/NA-AFKAP/.test(keuzePrompt.vraag), 'berichten na 15:30 tellen niet mee');
  h.ok(keuzePrompt && keuzePrompt.systeem.length + keuzePrompt.vraag.length < 16_000, `korte prompt (${keuzePrompt ? keuzePrompt.systeem.length + keuzePrompt.vraag.length : '?'} tekens)`);
  h.ok(verzoeken.slice(voor).some((v) => /Is deze meme kwetsend of ongepast\?/.test(v.vraag)), 'de tweede keuring draaide');
  h.ok(memeVan(MA)?.status === 'geplaatst' && memeVan(MA)?.genre, `meme.json: geplaatst, genre ${memeVan(MA)?.genre}`);
  h.uploads.forEach(bewaar);

  // 2. Opnieuw starten op dezelfde dag: geen tweede meme.
  const herstart = await meme(MA, 16, 0, 'inhaal');
  const nogEens = await meme(MA, 15, 30, 'cron');
  h.ok(!herstart.ok && herstart.reden === 'al geplaatst' && !nogEens.ok, 'een herstart en een tweede cron doen niets');
  h.ok(h.uploads.length === 2, 'nog steeds twee uploads');

  // 3. Weekend, feestdag, instelling uit: niets.
  const za = await meme('2026-11-21', 15, 30);
  h.ok(!za.ok && za.reden === 'weekend', `zaterdag: ${za.reden}`);
  h.schakel.fetch = async (url) => (/date\.nager\.at/.test(url)
    ? { ok: true, status: 200, json: async () => [{ date: '2026-12-25', localName: 'Eerste Kerstdag' }] } : null);
  await h.index.laadNederlandseFeestdagen();
  h.schakel.fetch = null;
  vulDag('2026-12-25', 12, 'kerstmuts');
  const kerst = await meme('2026-12-25', 15, 30);
  h.ok(!kerst.ok && kerst.reden === 'feestdag', `eerste kerstdag: ${kerst.reden}`);
  h.index.saveInstellingen({ memeVanDeDag: false });
  vulDag('2026-11-24', 12, 'parkeerplaats');
  const uitgezet = await meme('2026-11-24', 15, 30);
  h.ok(!uitgezet.ok && uitgezet.reden === 'uit', `instelling uit: ${uitgezet.reden}`);
  h.index.saveInstellingen({ memeVanDeDag: true });
  h.ok(h.uploads.length === 2, 'weekend, feestdag en uit: geen uploads');

  // 4. Een stille dinsdag: geen meme, wel vastgelegd.
  vulDag('2026-11-17', 4);
  const stil = await meme('2026-11-17', 15, 30);
  h.ok(!stil.ok && stil.status === 'stil' && memeVan('2026-11-17')?.status === 'stil', `stille dag: ${stil.status}`);
  h.ok(h.uploads.length === 2, 'stille dag: geen uploads');

  // 5. Inhalen op woensdag: 15:00 te vroeg, 17:10 te laat, 16:10 wel.
  const WO = '2026-11-18';
  vulDag(WO, 10, 'magnetron');
  const vroeg = await meme(WO, 15, 0, 'inhaal');
  const laat = await meme(WO, 17, 10, 'inhaal');
  h.ok(!vroeg.ok && vroeg.reden === 'te vroeg' && !laat.ok && laat.reden === 'te laat', `inhalen: ${vroeg.reden}, ${laat.reden}`);
  const inhaal = await meme(WO, 16, 10, 'inhaal');
  h.ok(inhaal.ok && h.uploads.length === 4, `inhalen om 16:10: geplaatst (${h.uploads.length} uploads)`);
  h.ok(memeVan(WO)?.genre !== memeVan(MA)?.genre, 'een ander genre dan maandag');
  h.uploads.slice(2).forEach(bewaar);

  // 6. Een upload die één keer faalt: de herkansing plaatst hem, zonder dubbele meme.
  const DO = '2026-11-19';
  vulDag(DO, 10, 'printer');
  let fouten = 0;
  h.schakel.faalUpload = () => (fouten++ === 0);
  const herkans = await meme(DO, 15, 30);
  h.schakel.faalUpload = false;
  h.ok(herkans.ok && h.uploads.length === 6, `herkansing na één mislukte upload: geplaatst (${h.uploads.length} uploads)`);

  // 7. Uploads die blijven falen: niets geplaatst, de fout staat in meme.json en het auditlog.
  const VR = '2026-11-20';
  vulDag(VR, 10, 'parkeerplaats');
  h.schakel.faalUpload = true;
  const mislukt = await meme(VR, 15, 30);
  h.schakel.faalUpload = false;
  h.ok(!mislukt.ok && memeVan(VR)?.status === 'mislukt' && /upload mislukt/.test(memeVan(VR)?.fout || ''), `twee mislukte uploads: ${memeVan(VR)?.status} (${memeVan(VR)?.fout})`);
  h.ok(h.uploads.length === 6, 'geen extra uploads');
  const audit = (h.lees('auditlog.json').items || []).filter((a) => a.endpoint === 'meme');
  h.ok(audit.some((a) => /mislukt/.test(a.samenvatting)), 'de fout staat in het auditlog');
  const daarna = await meme(VR, 16, 0, 'inhaal');
  h.ok(!daarna.ok && daarna.reden === 'al mislukt', 'een mislukte dag probeert de klok niet opnieuw');

  // 8. De tweede keuring keurt alles af: geen meme.
  const MA2 = '2026-11-23';
  vulDag(MA2, 10, 'vergaderzaal');
  veiligAntwoord = 'JA';
  const voorKeuring = verzoeken.length;
  const afgekeurd = await meme(MA2, 15, 30);
  veiligAntwoord = 'NEE';
  h.ok(!afgekeurd.ok && memeVan(MA2)?.status === 'mislukt' && /tweede keuring/.test(memeVan(MA2)?.fout || ''), `tweede keuring zegt ja: ${memeVan(MA2)?.status} (${memeVan(MA2)?.fout})`);
  const keuzes = verzoeken.slice(voorKeuring).filter((v) => /meme-redacteur/.test(v.systeem));
  h.ok(keuzes.length >= 2 && !/^K\d+ .*vergaderzaal/m.test(keuzes.at(-1).vraag), 'de herkansing kon het afgekeurde bericht niet meer kiezen');
  h.ok(keuzes.length >= 2 && /Je vorige voorstel ging niet door \(tweede keuring/.test(keuzes.at(-1).vraag), 'en hoorde waarom het eerste voorstel niet doorging');
  h.ok(h.uploads.length === 6, 'afgekeurd: geen uploads');

  // 9. Het dashboard ziet de laatste dag en de week.
  const data = await h.index.bouwDashboardData();
  if (uitMap) fs.writeFileSync(path.join(uitMap, 'dashboard.json'), JSON.stringify(data));
  h.ok(data.meme && data.meme.aan === true && data.meme.laatste?.dag === MA2 && data.meme.week.length >= 5, `dashboard: laatste ${data.meme?.laatste?.dag}, ${data.meme?.week?.length} dagen`);
  h.ok(h.index.CRON_LABELS['30 15 * * 1-5']?.label === 'Meme van de Dag', 'de cron staat in de takenlijst (en is over te slaan)');
});
