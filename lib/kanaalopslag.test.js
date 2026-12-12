// Tests voor de kanaalopslag. KROKET_STATE_DIR wijst naar een tijdelijke map VOORDAT de modules
// geladen worden, zodat er nooit over echte state heen geschreven wordt.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kroket-kanaal-'));
process.env.KROKET_STATE_DIR = TMP;

const { maakKanaalOpslag, vergelijkTs, dagVan } = require('./kanaalopslag');

let teller = 0;
function maak(opties = {}) {
  teller += 1;
  return maakKanaalOpslag({ map: path.join(TMP, `k${teller}`), kanaalId: 'CTEST', ...opties });
}
const sec = (iso) => Math.floor(Date.parse(iso) / 1000);
const tsOp = (iso, us = 0) => `${sec(iso)}.${String(us).padStart(6, '0')}`;
const pick = (o, sleutels) => Object.fromEntries(sleutels.map(k => [k, o[k]]));

test('nieuweTs is strikt stijgend, ook bij dezelfde ms en na een geïmporteerde hogere Slack-ts', () => {
  const o = maak({ nu: () => 1765400000000 });
  o.zet({ ts: '1765400000.999999', bron: 'slack', text: 'x' });
  const a = o.nieuweTs(), b = o.nieuweTs();
  assert.equal(vergelijkTs(a, '1765400000.999999'), 1);
  assert.equal(vergelijkTs(b, a), 1);
  assert.match(a, /^\d{10}\.\d{6}$/);
  assert.equal(a, '1765400001.000000'); // carry over de seconde
});

test('vergelijkTs is numeriek en dagVan is de UTC-dag', () => {
  assert.equal(vergelijkTs('1765400000.000009', '1765400000.000010'), -1);
  assert.equal(vergelijkTs('1765400000.100000', '1765400000.100000'), 0);
  assert.equal(vergelijkTs('1765400010.000000', '1765400009.999999'), 1);
  assert.equal(dagVan(tsOp('2026-12-10T23:59:59Z')), '2026-12-10');
  assert.equal(dagVan(tsOp('2026-12-11T00:00:01Z')), '2026-12-11');
});

test('zet is een upsert: velden die ontbreken blijven staan', () => {
  const o = maak();
  const ts = o.nieuweTs();
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'hoi' } }];
  o.zet({ ts, bron: 'app', bot: { id: 'BKG', naam: 'Bami', icoon: ':x:' }, blocks });
  o.zet({ ts, text: 'nieuw' });
  const m = o.haal(ts);
  assert.equal(m.bot.naam, 'Bami');
  assert.deepEqual(m.blocks, blocks);
  assert.equal(m.text, 'nieuw');
  assert.equal(m.bron, 'app');
  assert.equal(m.kanaal, 'CTEST');
});

test('zet zonder wijziging is een no-op: niet schrijven, geen volg-stap en geen melding', () => {
  const o = maak();
  const T = tsOp('2026-12-10T12:00:00Z', 100);
  const bericht = { ts: T, bron: 'slack', user: 'UA', text: 'Kroket', reacties: [{ name: 'fire', users: ['UB'] }] };
  o.zet(bericht);
  const bestand = path.join(TMP, `k${teller}`, '2026-12-10.json');
  const inode = fs.statSync(bestand).ino;
  const volg = o.volg();
  let meldingen = 0;
  o.op('wijziging', () => { meldingen += 1; });

  assert.equal(o.zet({ ...bericht }).text, 'Kroket');
  o.werkBij(T, { text: 'Kroket', reacties: [{ name: 'fire', users: ['UB'] }] });
  assert.equal(o.volg(), volg);
  assert.equal(meldingen, 0);
  assert.equal(fs.statSync(bestand).ino, inode, 'het dagbestand is niet opnieuw geschreven');

  // Een echte wijziging telt wel.
  o.werkBij(T, { text: 'Bitterbal' });
  assert.equal(o.volg(), volg + 1);
  assert.equal(meldingen, 1);
  assert.notEqual(fs.statSync(bestand).ino, inode);
});

test('wijziging zegt nieuw alleen als zet een ts schrijft die de opslag nog niet kende', () => {
  const o = maak();
  const gezien = [];
  o.op('wijziging', ({ soort, nieuw, bericht }) => gezien.push([soort, nieuw, bericht.ts]));
  const T = tsOp('2026-12-10T12:00:00Z', 7);
  o.zet({ ts: T, bron: 'slack', user: 'UA', text: 'Kroket' });
  o.zet({ ts: T, bron: 'slack', user: 'UA', text: 'Kroket (bewerkt)' });
  o.werkBij(T, { text: 'Bitterbal' });
  o.reageer(T, 'fire', 'UB', true);
  o.markeerWeg(T);
  assert.deepEqual(gezien, [['bericht', true, T], ['bericht', false, T], ['bericht', false, T], ['reactie', false, T], ['weg', false, T]]);
});

test('zet zonder bron of met ongeldige ts wordt geweigerd', () => {
  const o = maak();
  assert.throws(() => o.zet({ ts: o.nieuweTs() }), /bron/);
  assert.throws(() => o.zet({ ts: '123', bron: 'app' }), /ongeldige_ts/);
});

test('antwoord op een andere dag komt in antwoorden van het hoofdbericht', () => {
  const o = maak();
  const hoofd = tsOp('2026-12-10T23:59:59Z', 1);
  const antw = tsOp('2026-12-11T00:00:01Z', 2);
  o.zet({ ts: hoofd, bron: 'slack', text: 'hoofd' });
  o.zet({ ts: antw, bron: 'slack', text: 'antwoord', thread_ts: hoofd });
  const d = o.draad(hoofd);
  assert.deepEqual(d.map(m => m.text), ['hoofd', 'antwoord']);
  assert.deepEqual(o.draad(antw).map(m => m.ts), [hoofd, antw]);
  const dagbestand = JSON.parse(fs.readFileSync(path.join(TMP, `k${teller}`, '2026-12-11.json'), 'utf8'));
  assert.ok(dagbestand.berichten[antw]);
  assert.equal(Object.keys(dagbestand.berichten).length, 1);
  // Opnieuw zetten voegt het antwoord niet dubbel toe.
  o.zet({ ts: antw, text: 'bewerkt' });
  assert.deepEqual(o.haal(hoofd).antwoorden, [antw]);
});

test('geschiedenis: nieuwste eerst, zonder antwoorden, grenzen en cursor over dagen', () => {
  const o = maak();
  const dagen = ['2026-12-08T12:00:00Z', '2026-12-09T12:00:00Z', '2026-12-10T12:00:00Z'];
  const alle = [];
  for (const dag of dagen) for (let i = 0; i < 40; i++) {
    const ts = tsOp(dag, i + 1);
    o.zet({ ts, bron: 'slack', text: `m${alle.length}` });
    alle.push(ts);
  }
  // Een antwoord telt niet mee.
  o.zet({ ts: tsOp('2026-12-10T12:30:00Z'), bron: 'slack', text: 'antw', thread_ts: alle[alle.length - 1] });

  const gezien = [];
  let cursor;
  const meer = [], groottes = [];
  for (;;) {
    const p = o.geschiedenis({ limit: 50, cursor });
    groottes.push(p.berichten.length); meer.push(p.meer);
    gezien.push(...p.berichten.map(m => m.ts));
    if (!p.meer) { assert.equal(p.volgende, null); break; }
    assert.ok(p.volgende);
    cursor = p.volgende;
  }
  assert.deepEqual(groottes, [50, 50, 20]);
  assert.deepEqual(meer, [true, true, false]);
  assert.equal(new Set(gezien).size, 120);
  assert.deepEqual(gezien, [...alle].reverse());

  // Grenzen: exclusief, tenzij inclusive.
  const oud = alle[10], nieuw = alle[20];
  const excl = o.geschiedenis({ oldest: oud, latest: nieuw }).berichten.map(m => m.ts);
  assert.equal(excl.length, 9);
  assert.ok(!excl.includes(oud) && !excl.includes(nieuw));
  const incl = o.geschiedenis({ oldest: oud, latest: nieuw, inclusive: true }).berichten.map(m => m.ts);
  assert.equal(incl.length, 11);
  assert.equal(incl[0], nieuw);
  assert.equal(incl[10], oud);
  // Grenzen over een dagwisseling heen.
  const over = o.geschiedenis({ oldest: alle[35], latest: alle[45] }).berichten;
  assert.equal(over.length, 9);
  // limit is hoogstens 999.
  assert.equal(o.geschiedenis({ limit: 5000 }).berichten.length, 120);
});

test('weg met antwoorden wordt een grafsteen, zonder antwoorden verdwijnt het', () => {
  const o = maak();
  const hoofd = o.nieuweTs();
  o.zet({ ts: hoofd, bron: 'app', text: 'geheim', user: 'U1' });
  const antw = o.nieuweTs();
  o.zet({ ts: antw, bron: 'app', text: 'ja', user: 'U2', thread_ts: hoofd });
  const los = o.nieuweTs();
  o.zet({ ts: los, bron: 'app', text: 'los' });

  assert.equal(o.markeerWeg(hoofd), true);
  assert.equal(o.markeerWeg(hoofd), false);
  assert.equal(o.markeerWeg(los), true);
  assert.equal(o.haal(los), null);
  assert.equal(o.markeerWeg(los), false);

  const g = o.geschiedenis({}).berichten;
  assert.equal(g.length, 1);
  assert.equal(g[0].ts, hoofd);
  assert.equal(g[0].subtype, 'tombstone');
  assert.equal(g[0].text, 'Dit bericht is verwijderd.');
  assert.equal(o.slackVorm(g[0]).subtype, 'tombstone');
  assert.equal(o.draad(hoofd).length, 2);

  // Een antwoord dat verdwijnt, gaat ook uit de lijst van het hoofdbericht.
  assert.equal(o.markeerWeg(antw), true);
  assert.deepEqual(o.haal(hoofd).antwoorden, []);
});

test('reageer: already_reacted, no_reaction en de volgorde van de eerste keer', () => {
  const o = maak();
  const ts = o.nieuweTs();
  o.zet({ ts, bron: 'app', text: 'x' });
  assert.deepEqual(o.reageer(ts, 'a', 'U1', true), { ok: true });
  assert.deepEqual(o.reageer(ts, 'b', 'U1', true), { ok: true });
  assert.deepEqual(o.reageer(ts, 'a', 'U2', true), { ok: true });
  assert.deepEqual(o.reageer(ts, 'a', 'U1', true), { ok: false, fout: 'already_reacted' });
  assert.deepEqual(o.reageer(ts, 'c', 'U1', false), { ok: false, fout: 'no_reaction' });
  assert.deepEqual(o.reageer(ts, 'a', 'U3', false), { ok: false, fout: 'no_reaction' });
  assert.deepEqual(o.reageer(tsOp('2020-01-01T00:00:00Z'), 'a', 'U1', true), { ok: false, fout: 'message_not_found' });
  assert.deepEqual(o.haal(ts).reacties, [{ name: 'a', users: ['U1', 'U2'] }, { name: 'b', users: ['U1'] }]);
  // Weghalen en opnieuw toevoegen: 'a' blijft eerste, een lege reactie verdwijnt.
  o.reageer(ts, 'a', 'U1', false);
  o.reageer(ts, 'a', 'U2', false);
  assert.deepEqual(o.haal(ts).reacties.map(r => r.name), ['b']);
});

test('wijzigingenSinds: dedupliceert, geeft null buiten de ringbuffer', () => {
  const o = maak({ ringGrootte: 20 }); // de echte buffer is 2.000; kleiner houdt de test snel
  const eerste = o.nieuweTs();
  o.zet({ ts: eerste, bron: 'app', text: 'a' });
  const v0 = o.volg();
  assert.deepEqual(o.wijzigingenSinds(v0), { berichten: [], volg: v0 });
  o.reageer(eerste, 'x', 'U1', true);
  o.werkBij(eerste, { text: 'b' });
  const r = o.wijzigingenSinds(v0);
  assert.equal(r.berichten.length, 1);
  assert.equal(r.berichten[0].text, 'b');
  assert.equal(r.volg, o.volg());
  assert.equal(o.wijzigingenSinds(o.volg() + 5), null); // uit de toekomst (na herstart)

  const v1 = o.volg();
  for (let i = 0; i < 21; i++) o.werkBij(eerste, { text: `t${i}` });
  assert.equal(o.wijzigingenSinds(v1), null);
  assert.equal(o.wijzigingenSinds(0), null);
  assert.ok(o.wijzigingenSinds(o.volg() - 10));
});

test('luisteraars krijgen soort, bericht en volg', () => {
  const o = maak();
  const gebeurtenissen = [];
  o.op('wijziging', e => gebeurtenissen.push(e));
  const ts = o.nieuweTs();
  o.zet({ ts, bron: 'app', text: 'x' });
  o.reageer(ts, 'a', 'U1', true);
  o.markeerWeg(ts);
  assert.deepEqual(gebeurtenissen.map(e => e.soort), ['bericht', 'reactie', 'weg']);
  const b0 = gebeurtenissen[0].volg;
  assert.deepEqual(gebeurtenissen.map(e => e.volg), [b0, b0 + 1, b0 + 2]);
  assert.equal(gebeurtenissen[2].bericht.weg, true);
});

test('herladen uit de bestanden geeft dezelfde berichten', () => {
  const map = path.join(TMP, 'herlaad');
  const a = maakKanaalOpslag({ map, kanaalId: 'CTEST' });
  const hoofd = tsOp('2026-12-10T23:59:59Z', 5);
  const antw = tsOp('2026-12-11T00:00:01Z', 6);
  a.zet({ ts: hoofd, bron: 'slack', text: 'h', bot: { naam: 'Bami' } });
  a.zet({ ts: antw, bron: 'app', text: 'a', thread_ts: hoofd });
  a.reageer(hoofd, 'x', 'U1', true);
  a.zetMeta({ onderwerp: 'frituur' });
  const b = maakKanaalOpslag({ map, kanaalId: 'CTEST' });
  assert.deepEqual(b.haal(hoofd), a.haal(hoofd));
  assert.deepEqual(b.haal(antw), a.haal(antw));
  assert.deepEqual(b.geschiedenis({}), a.geschiedenis({}));
  assert.equal(b.meta().onderwerp, 'frituur');
  assert.equal(b.hoogsteSlackTs(), hoofd);
  assert.ok(vergelijkTs(b.nieuweTs(), antw) === 1);
  assert.equal(b.alleenApp(antw), true);
  assert.equal(b.alleenApp(hoofd), false);
});

test('cacheDagen: oude dagen worden uit het geheugen gegooid en weer geladen', () => {
  const o = maak({ cacheDagen: 2 });
  const tsen = [];
  for (let d = 1; d <= 5; d++) {
    const ts = tsOp(`2026-12-0${d}T12:00:00Z`);
    o.zet({ ts, bron: 'slack', text: `dag${d}` });
    tsen.push(ts);
  }
  assert.equal(o.haal(tsen[0]).text, 'dag1');
  assert.equal(o.geschiedenis({}).berichten.length, 5);
});

test('bewaarBestand weigert boven 10 MB en bewaart anders met id, pad en info', () => {
  const o = maak();
  assert.throws(() => o.bewaarBestand({ buf: Buffer.alloc(10 * 1024 * 1024 + 1), naam: 'x', mime: 'image/png' }), { message: 'te_groot' });
  const r = o.bewaarBestand({ buf: Buffer.from('abc'), naam: 'a.txt', mime: 'text/plain' });
  assert.match(r.id, /^F[A-Z0-9]{10}$/);
  assert.deepEqual(pick(r, ['naam', 'mime', 'bytes']), { naam: 'a.txt', mime: 'text/plain', bytes: 3 });
  assert.equal(fs.readFileSync(o.bestandPad(r.id), 'utf8'), 'abc');
  assert.deepEqual(o.bestandInfo(r.id), r);
  assert.equal(o.bestandPad('FONBEKEND'), null);
  assert.equal(o.bestandPad('../meta'), null);
  const eigen = o.bewaarBestand({ buf: Buffer.from('z'), naam: 'z', mime: 'image/gif', id: 'FSLACK1' });
  assert.equal(eigen.id, 'FSLACK1');
});

test('slackVorm van een persona-bericht', () => {
  const o = maak();
  const ts = o.nieuweTs();
  const b = o.zet({ ts, bron: 'app', text: 'hap', bot: { id: 'BKG', naam: 'Bami', icoon: ':bami:' },
    blocks: [{ type: 'divider' }], bewerkt: ts, bestanden: [{ id: 'F1', naam: 'a.gif', mime: 'image/gif', bytes: 7 }] });
  const r = o.nieuweTs();
  o.zet({ ts: r, bron: 'app', user: 'U9', text: 'terug', thread_ts: ts });
  o.reageer(ts, 'x', 'U1', true);
  const s = o.slackVorm(o.haal(ts));
  assert.deepEqual(pick(s, ['bot_id', 'username']), { bot_id: 'BKG', username: 'Bami' });
  assert.deepEqual(s.bot_profile, { name: 'Bami' });
  assert.deepEqual(s.icons, { emoji: ':bami:' });
  assert.equal(s.type, 'message');
  assert.equal(s.reply_count, 1);
  assert.deepEqual(s.reply_users, ['U9']);
  assert.equal(s.latest_reply, r);
  assert.equal(s.thread_ts, ts);
  assert.deepEqual(s.reactions, [{ name: 'x', count: 1, users: ['U1'] }]);
  assert.deepEqual(s.files, [{ id: 'F1', name: 'a.gif', mimetype: 'image/gif', size: 7 }]);
  assert.deepEqual(s.edited, { ts });
  assert.equal(s.user, undefined);
  assert.ok(b);
});

test('backupBestanden bevat kanaal/meta.json en de dagbestanden, niet kanaal/bestanden', () => {
  const o = maakKanaalOpslag({ kanaalId: 'CTEST' }); // standaardmap: <state>/kanaal
  o.zet({ ts: tsOp('2026-12-10T10:00:00Z', 1), bron: 'slack', text: 'x' });
  o.bewaarBestand({ buf: Buffer.from('1'), naam: 'a', mime: 'text/plain' });
  const { backupBestanden } = require('./backup');
  const lijst = backupBestanden();
  assert.ok(lijst.includes('kanaal/meta.json'));
  assert.ok(lijst.includes('kanaal/2026-12-10.json'));
  assert.ok(!lijst.some(f => f.startsWith('kanaal/bestanden')));
});

test('een antwoord dat vóór zijn hoofdbericht binnenkomt, sluit later aan (ook over dagen en herladen)', () => {
  const map = path.join(TMP, 'wezen');
  const a = maakKanaalOpslag({ map, kanaalId: 'CTEST' });
  const hoofd = tsOp('2026-12-10T23:59:59Z', 1);
  const antw = tsOp('2026-12-11T00:00:01Z', 2);
  a.zet({ ts: antw, bron: 'slack', user: 'U2', text: 'antwoord', thread_ts: hoofd });
  assert.deepEqual(a.meta().wezen, { [hoofd]: [antw] });
  const b = maakKanaalOpslag({ map, kanaalId: 'CTEST' }); // herladen: de wees is bewaard
  b.zet({ ts: hoofd, bron: 'slack', text: 'hoofd' });
  assert.equal(b.meta().wezen[hoofd], undefined);
  assert.deepEqual(b.haal(hoofd).antwoorden, [antw]);
  assert.deepEqual(b.draad(hoofd).map(m => m.text), ['hoofd', 'antwoord']);
  assert.equal(b.slackVorm(b.haal(hoofd)).reply_count, 1);
  assert.equal(b.geschiedenis({}).berichten.length, 1);
  assert.equal(b.markeerWeg(hoofd), true);
  assert.equal(b.geschiedenis({}).berichten[0].subtype, 'tombstone');
  assert.ok(b.haal(hoofd));
  // Een wees die weggehaald wordt vóór het hoofd er is, verdwijnt uit de index.
  const c = maak();
  c.zet({ ts: antw, bron: 'slack', text: 'x', thread_ts: hoofd });
  c.markeerWeg(antw);
  assert.equal(c.meta().wezen[hoofd], undefined);
});

test('volg is niet vergelijkbaar tussen processen: een oude volg geeft null', () => {
  const map = path.join(TMP, 'volg');
  const oud = maakKanaalOpslag({ map, kanaalId: 'CTEST', nu: () => 1765400000000 });
  const ts = oud.nieuweTs();
  oud.zet({ ts, bron: 'app', text: 'a' });
  oud.zet({ ts, text: 'b' });
  const oudeVolg = oud.volg();
  const nieuw = maakKanaalOpslag({ map, kanaalId: 'CTEST', nu: () => 1765400900000 });
  assert.equal(nieuw.wijzigingenSinds(oudeVolg), null);
  assert.equal(nieuw.wijzigingenSinds(5), null);
  const mijn = nieuw.volg();
  nieuw.zet({ ts: nieuw.nieuweTs(), bron: 'app', text: 'c' });
  const r = nieuw.wijzigingenSinds(mijn);
  assert.equal(r.berichten.length, 1);
  assert.equal(r.berichten[0].text, 'c');
  assert.equal(r.volg, mijn + 1);
});

test('dagbestanden blijven buiten de state-cache', () => {
  const o = maak();
  const ts = tsOp('2026-12-10T10:00:00Z', 1);
  o.zet({ ts, bron: 'slack', text: 'x' });
  const { readJSON } = require('./state');
  const pad = path.join(`k${teller}`, '2026-12-10.json');
  const bestand = path.join(TMP, pad);
  const vast = fs.statSync(bestand);
  const d = JSON.parse(fs.readFileSync(bestand, 'utf8'));
  d.berichten[ts].text = 'extern';
  fs.writeFileSync(bestand, JSON.stringify(d, null, 2));
  fs.utimesSync(bestand, vast.atime, vast.mtime); // zelfde mtime: een cache zou het missen
  assert.equal(readJSON(pad, null, { cache: false }).berichten[ts].text, 'extern');
});

test('geschiedenis toont een thread_broadcast ook in het kanaal; een gewoon antwoord niet', () => {
  const o = maak();
  const hoofd = o.nieuweTs();
  o.zet({ ts: hoofd, bron: 'slack', text: 'hoofd' });
  const stil = o.nieuweTs();
  o.zet({ ts: stil, bron: 'slack', text: 'stil', thread_ts: hoofd });
  const breed = o.nieuweTs();
  o.zet({ ts: breed, bron: 'slack', text: 'breed', thread_ts: hoofd, subtype: 'thread_broadcast' });
  assert.deepEqual(o.geschiedenis().berichten.map(m => m.text), ['breed', 'hoofd']);
  assert.deepEqual(o.haal(hoofd).antwoorden, [stil, breed]);
  assert.deepEqual(o.draad(hoofd).map(m => m.text), ['hoofd', 'stil', 'breed']);
});

test('op geeft een afmelder', () => {
  const o = maak();
  const gezien = [];
  const af = o.op('wijziging', e => gezien.push(e.soort));
  assert.equal(typeof af, 'function');
  o.zet({ ts: o.nieuweTs(), bron: 'app', text: 'a' });
  af();
  af(); // tweemaal mag
  o.zet({ ts: o.nieuweTs(), bron: 'app', text: 'b' });
  assert.deepEqual(gezien, ['bericht']);
});

test('avatarPad geeft het pad van een bewaarde avatar, of null', () => {
  const o = maak();
  const buf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  o.bewaarAvatar('UA', buf);
  assert.ok(fs.readFileSync(o.avatarPad('UA')).equals(buf));
  for (const id of ['UB', '../UA', 'UA.jpg', '', null]) assert.equal(o.avatarPad(id), null, String(id));
});
