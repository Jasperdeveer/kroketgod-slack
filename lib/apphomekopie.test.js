'use strict';

// De kopie van de Home voor zonder netwerk (app/app.js, maakHomeKopie). Hij hoort bij één lid: zonder bekend lid
// wordt er niets bewaard, en een kopie zonder lid of van een ander lid wordt niet getoond maar gewist. Alle
// bewerkingen lopen op volgorde, zodat het wissen bij uitloggen niet wordt ingehaald door een trage bewaaractie.
const test = require('node:test');
const assert = require('node:assert/strict');
const { maakHomeKopie, magKopieTonen } = require('../app/app.js');

// Een nep-CacheStorage met de delen die de kopie gebruikt; elke stap wacht even, zoals de echte.
function nepCaches() {
  const winkels = new Map();
  const log = [];
  const tik = () => new Promise((r) => setTimeout(r, 1));
  return {
    log,
    winkels,
    async has(naam) { await tik(); return winkels.has(naam); },
    async delete(naam) { await tik(); log.push(`delete ${naam}`); return winkels.delete(naam); },
    async open(naam) {
      await tik();
      if (!winkels.has(naam)) winkels.set(naam, new Map());
      const w = winkels.get(naam);
      return {
        async put(sleutel, antwoord) { const t = await antwoord.text(); await tik(); log.push(`put ${sleutel}`); w.set(sleutel, t); },
        async match(sleutel) { await tik(); return w.has(sleutel) ? new Response(w.get(sleutel)) : undefined; },
      };
    },
  };
}
const NAAM = 'tempel-home';
const SLEUTEL = 'https://tempel.voorbeeld/app/laatste-home';
const INHOUD = { ctx: { namen: { U1: 'Bitterbal' } }, effecten: [{ soort: 'home', view: { blocks: [] } }] };

test('bewaren en lezen voor hetzelfde lid; een ander lid krijgt niets en de kopie is weg', async () => {
  const c = nepCaches();
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  assert.equal(await k.bewaar('U1', INHOUD), true);
  assert.deepEqual(await k.lees('U1'), { userId: 'U1', ...INHOUD });
  assert.equal(await k.lees('U2'), null);
  assert.equal(c.winkels.has(NAAM), false, 'de kopie van U1 is gewist');
});

test('zonder bekend lid wordt niets bewaard', async () => {
  const c = nepCaches();
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  assert.equal(await k.bewaar(null, INHOUD), false);
  assert.equal(await k.bewaar(undefined, INHOUD), false);
  assert.equal(c.winkels.has(NAAM), false);
});

test('lezen zonder bekend lid geeft de kopie met zijn lid, zodat de app hem kan nakijken zodra het lid bekend is', async () => {
  const c = nepCaches();
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  await k.bewaar('U1', INHOUD);
  assert.equal((await k.lees(null)).userId, 'U1');
});

test('een kopie zonder lid (van vroeger) wordt nooit getoond en gewist, ook zonder bekend lid', async () => {
  const c = nepCaches();
  const w = new Map([[SLEUTEL, JSON.stringify({ userId: null, ...INHOUD })]]);
  c.winkels.set(NAAM, w);
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  assert.equal(await k.lees(null), null);
  assert.equal(c.winkels.has(NAAM), false);
  c.winkels.set(NAAM, new Map([[SLEUTEL, '{kapot']]));
  assert.equal(await k.lees('U1'), null);
});

test('wordt het lid bekend terwijl de kopie wordt gelezen, dan telt dat lid: een kopie van een ander wordt gewist, niet getoond', async () => {
  const c = nepCaches();
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  await k.bewaar('U1', INHOUD); // de vorige gebruiker van de telefoon
  let ik = null;
  const lezen = k.lees(() => ik); // gestart zonder bekend lid (bijvoorbeeld een verlopen sessie, of zonder netwerk)
  ik = 'U2'; // api/ik antwoordt tijdens het lezen
  assert.equal(await lezen, null);
  assert.equal(c.winkels.has(NAAM), false, 'de kopie van U1 is weg');
  // Hetzelfde lid: gewoon tonen.
  await k.bewaar('U2', INHOUD);
  let wie = null;
  const eigen = k.lees(() => wie);
  wie = 'U2';
  assert.equal((await eigen).userId, 'U2');
});

test('magKopieTonen: alleen een kopie met lid, en bij een bekend lid alleen de zijne', () => {
  const kopie = { userId: 'U1', ...INHOUD };
  assert.equal(magKopieTonen(kopie, 'U1'), true);
  assert.equal(magKopieTonen(kopie, null), true, 'lid nog onbekend: voorlopig, de app kijkt hem na');
  assert.equal(magKopieTonen(kopie, 'U2'), false);
  assert.equal(magKopieTonen({ ...INHOUD }, null), false);
  assert.equal(magKopieTonen({ userId: null, ...INHOUD }, 'U1'), false);
  assert.equal(magKopieTonen(null, 'U1'), false);
});

test('uitloggen tijdens een trage bewaaractie: het wissen komt erna, er blijft niets van het lid achter', async () => {
  const c = nepCaches();
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  const bewaard = k.bewaar('U1', INHOUD); // niet afgewacht, zoals een Home die net binnenkwam
  const weg = k.vergeet(); // meteen daarna: uitloggen
  await Promise.all([bewaard, weg]);
  assert.deepEqual(c.log, [`put ${SLEUTEL}`, `delete ${NAAM}`]);
  assert.equal(c.winkels.has(NAAM), false);
  assert.equal(await k.lees(null), null, 'het volgende lid ziet zonder netwerk niets van U1');
});

test('een fout in de opslag (geen ruimte) breekt de rij niet', async () => {
  const c = nepCaches();
  const echt = c.open;
  c.open = async () => { throw new Error('QuotaExceededError'); };
  const k = maakHomeKopie(c, NAAM, SLEUTEL);
  assert.equal(await k.bewaar('U1', INHOUD), false);
  assert.equal(await k.lees('U1'), null);
  c.open = echt;
  assert.equal(await k.bewaar('U1', INHOUD), true);
  assert.equal((await k.lees('U1')).userId, 'U1');
});

// Wat de app per lid in localStorage zet, gaat bij uitloggen weg (uitgelogd() in app/app.js wist VAN_HET_LID). Elke
// kg_-sleutel in app/ staat in die lijst, of hoort bij de Tempel en niet bij het lid.
test('elke kg_-sleutel in localStorage wordt bij uitloggen gewist, behalve die van de Tempel zelf', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const map = path.join(__dirname, '..', 'app');
  const bron = Object.fromEntries(fs.readdirSync(map).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(path.join(map, f), 'utf8')]));
  const alle = new Set(Object.values(bron).flatMap((t) => t.match(/'kg_[a-z_]+'/g) || []).map((s) => s.slice(1, -1)));
  const regel = bron['app.js'].match(/const VAN_HET_LID = \[([^\]]*)\]/);
  assert.ok(regel, 'app.js heeft VAN_HET_LID');
  const consts = Object.fromEntries([...bron['app.js'].matchAll(/const ([A-Z_]+) = '(kg_[a-z_]+)'/g)].map((m) => [m[1], m[2]]));
  const gewist = regel[1].split(',').map((x) => x.trim()).map((x) => (x.startsWith("'") ? x.slice(1, -1) : consts[x]));
  const VAN_DE_TEMPEL = ['kg_stand', 'kg_poging']; // de stand van de server; een Slack-login die nog loopt
  assert.deepEqual([...alle].filter((k) => !gewist.includes(k) && !VAN_DE_TEMPEL.includes(k)), []);
  assert.deepEqual(gewist.filter((k) => !alle.has(k)), [], 'geen verouderde namen in de lijst');
  assert.ok(gewist.includes('kg_emoji_recent') && gewist.includes('kg_faceid_vraag') && gewist.includes('kg_tab') && gewist.includes('kg_installkaart'));
});
