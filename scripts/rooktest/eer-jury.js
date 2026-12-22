// Rooktest: de eer-jury weegt een daad, een band en een vondst, en het kanaal kraakt een gewone reden
// niet af. Een eigen webserver speelt het model, zodat jury en aankondiging per stap vastliggen.
const http = require('http');

const model = { jury: '', legende: 'NEE', post: '', vragen: 0 };
const server = http.createServer((req, res) => {
  let ruw = '';
  req.on('data', (d) => { ruw += d; });
  req.on('end', () => {
    const systeem = JSON.parse(ruw || '{}').messages?.[0]?.content || '';
    const isJury = systeem.includes('DAAD, BAND en VONDST');
    if (isJury) model.vragen += 1;
    const content = isJury ? model.jury : systeem.startsWith('Antwoord ALLEEN met JA of NEE') ? model.legende : model.post;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'nep', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }], usage: {} }));
  });
});

server.listen(0, '127.0.0.1', () => {
  const env = { GROQ_BASE_URL: `http://127.0.0.1:${server.address().port}` };
  require('./harnas.js')(async (h) => {
    const SPOT = /schra(al|le)|schamel|karig/i;
    const eer = async (gever, ontvangers, reden, opties) => {
      const vanaf = h.posts.length;
      const uitkomst = await h.index.voerEer(h.client, gever, ontvangers, reden, 'CKANAAL', opties);
      return { ...uitkomst, kanaal: h.posts.slice(vanaf).map((p) => p.text).join('\n') };
    };

    // 1. Drie keer nee: een groet. Het kanaal zwijgt over de reden, de gever krijgt een tip.
    model.jury = 'DAAD: NEE BAND: NEE VONDST: NEE';
    model.post = 'Bravo ontvangt zijn kroketpunten van Alfa. De frituur gloeit.\n\n— De Almachtige Kroket God';
    const groet = await eer('UA', ['UB'], 'nog maar eens een keertje dan');
    h.ok(groet.ok && groet.klasse === 'groet', `drie keer nee is een groet (${groet.klasse})`);
    h.ok([1, 2].includes(groet.punten.UB), `een groet geeft 1 of 2 punten (${groet.punten.UB})`);
    h.ok(groet.kanaal.includes('De frituur gloeit') && !SPOT.test(groet.kanaal), 'het kanaal krijgt de gewone aankondiging');
    h.ok(/losse groet/.test(groet.tekst) && /goede grap/.test(groet.tekst), 'de gever krijgt privé een tip');

    // 2. Het model spot toch: de vaste tekst neemt het over.
    model.post = 'Twee schamele punten voor deze schrale reden van Alfa aan Bravo!';
    const spot = await eer('UA', ['UB', 'UC'], 'en nu nog eentje erbij');
    h.ok(!SPOT.test(spot.kanaal) && spot.kanaal.includes('EER GEWOGEN'), 'spot van het model gaat het kanaal niet in');
    h.ok(!/De Raad weegt de reden/.test(spot.kanaal), 'de vaste tekst zwijgt ook over een groet');

    // 3. Een grap telt even zwaar als een daad, en de Raad zegt wat hij goed vond.
    model.jury = 'DAAD: NEE BAND: NEE VONDST: JA';
    const grap = await eer('UB', ['UC'], 'zijn sokken verdienen een eigen museum');
    h.ok(grap.klasse === 'degelijk' && /een goede vondst/.test(grap.tekst), `alleen een vondst is deugdelijk (${grap.klasse})`);
    h.ok(/een goede vondst/.test(grap.kanaal), 'de vaste tekst noemt de vondst');

    // 4. Twee keer ja is sterk; legendarisch vraagt een daad.
    model.legende = 'JA';
    model.jury = 'DAAD: NEE BAND: JA VONDST: JA';
    h.ok((await eer('UC', ['UD'], 'mijn trouwste bondgenoot met de mooiste snor')).klasse === 'sterk', 'zonder daad blijft het sterk');
    model.jury = 'DAAD: JA BAND: JA VONDST: NEE';
    h.ok((await eer('UC', ['UD'], 'schrobde een jaar lang elke week de frituur')).klasse === 'legendarisch', 'met een daad kan het legendarisch worden');
    model.legende = 'NEE';

    // 5. Een onleesbaar antwoord zet niemand stil onderaan.
    model.jury = 'DAAD: JA BAND:';
    h.ok((await eer('UD', ['UE'], 'hielp mij met de verhuizing')).klasse === 'degelijk', 'een afgekapt antwoord valt terug op deugdelijk');

    // 6. Een herhaalde reden: geen jury, en de spot mag blijven.
    model.post = 'Wat een schrale herhaling van Delta aan Echo!';
    const vragen = model.vragen;
    const weer = await eer('UD', ['UE'], 'hielp mij met de verhuizing!');
    h.ok(weer.herhaald && weer.klasse === 'herhaald' && model.vragen === vragen, 'een herhaalde reden gaat niet langs de jury');
    h.ok(/schrale herhaling/.test(weer.kanaal), 'bij een herhaalde reden mag de Kroket God spotten');

    // 7. Een te korte reden kost niets en legt uit wat wel telt.
    const kort = await h.commando('UE', 'eer Foxtrot voor top');
    h.ok(/jullie band/.test(kort) && !SPOT.test(kort), 'het commando legt uit wat de Raad weegt');
    server.close();
  }, { env });
});
