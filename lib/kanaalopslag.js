// ── Kanaalopslag: het eigen kanaal van de Kroket God ──────────────────────────
// Berichten staan per dag in kanaal/<JJJJ-MM-DD>.json (UTC-datum van de ts). Dezelfde opslag wordt
// gevuld door de Slack-spiegel (bron 'slack', met Slack's eigen ts) en door de eigen client in stand
// 'app' (bron 'app', ts uit nieuweTs). Alles schrijft met upsert op ts, dus dubbel binnenkomen kan
// geen kwaad. Zie docs/superpowers/specs/2026-12-11-zonder-slack-design.md, §2.

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { readJSON, writeJSON } = require('./state.js');

const STATE_DIR = process.env.KROKET_STATE_DIR || path.join(__dirname, '..');
const TS_RE = /^\d{10}\.\d{6}$/;
const DAG_BESTAND_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;
const MAX_BESTAND = 10 * 1024 * 1024;
const RING_GROOTTE = 2000;
const ID_ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const GRAFSTEEN_TEKST = 'Dit bericht is verwijderd.';

// ── ts-hulpen ─────────────────────────────────────────────────────────────────
function splitTs(ts) {
  const [sec, frac = ''] = String(ts).split('.');
  return [Number(sec), Number(frac.padEnd(6, '0').slice(0, 6))];
}

function vergelijkTs(a, b) {
  const [sa, ua] = splitTs(a);
  const [sb, ub] = splitTs(b);
  if (sa !== sb) return sa < sb ? -1 : 1;
  if (ua !== ub) return ua < ub ? -1 : 1;
  return 0;
}

function maakTs(sec, us) {
  return `${sec}.${String(us).padStart(6, '0')}`;
}

function plusEenMicro(ts) {
  const [sec, us] = splitTs(ts);
  return us >= 999999 ? maakTs(sec + 1, 0) : maakTs(sec, us + 1);
}

function dagVan(ts) {
  return new Date(splitTs(ts)[0] * 1000).toISOString().slice(0, 10);
}

function kopie(x) {
  return x == null ? x : JSON.parse(JSON.stringify(x));
}

function fout(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

function maakKanaalOpslag({ map = path.join(STATE_DIR, 'kanaal'), kanaalId = null, nu = Date.now, cacheDagen = 14, ringGrootte = RING_GROOTTE } = {}) {
  // writeJSON/readJSON werken relatief aan de state-map.
  const rel = (...delen) => path.relative(STATE_DIR, path.join(map, ...delen));
  for (const sub of ['', 'bestanden', 'emoji', 'avatars']) fs.mkdirSync(path.join(map, sub), { recursive: true });

  const dagen = new Map();                 // 'JJJJ-MM-DD' → { berichten: {ts: Bericht} }, LRU
  const dagenOpSchijf = new Set(fs.readdirSync(map).map(f => (DAG_BESTAND_RE.exec(f) || [])[1]).filter(Boolean));
  const luisteraars = [];
  const ring = [];                         // { n, ts } — de laatste RING_GROOTTE wijzigingen
  // De teller begint bij de starttijd (ms): een volg uit een eerder proces ligt daar altijd onder
  // en krijgt null, zodat een telefoon na een herstart nooit stilletjes wijzigingen mist.
  const basis = Number(nu());
  let teller = basis;
  let uitgegeven = null;                   // hoogste ts die nieuweTs heeft uitgedeeld

  let meta = readJSON(rel('meta.json'), {});
  meta = kopie(meta);

  function schrijfMeta() { writeJSON(rel('meta.json'), meta); }

  // ── dagbestanden ────────────────────────────────────────────────────────────
  function laadDag(dag) {
    let d = dagen.get(dag);
    if (d) {
      dagen.delete(dag); dagen.set(dag, d);   // LRU: verversen
      return d;
    }
    d = kopie(readJSON(rel(`${dag}.json`), { berichten: {} }, { cache: false }));
    if (!d || typeof d.berichten !== 'object') d = { berichten: {} };
    dagen.set(dag, d);
    while (dagen.size > cacheDagen) dagen.delete(dagen.keys().next().value);
    return d;
  }

  function schrijfDag(dag, d) {
    writeJSON(rel(`${dag}.json`), d, undefined, { cache: false });
    dagenOpSchijf.add(dag);
  }

  function dagenAflopend() {
    return [...dagenOpSchijf].sort().reverse();
  }

  // Een meta zonder hoogsteTs (bv. dagbestanden zonder meta) wordt eenmalig uit de bestanden afgeleid.
  if (!meta.hoogsteTs && dagenOpSchijf.size) {
    const nieuwste = dagenAflopend()[0];
    const tsen = Object.keys(laadDag(nieuwste).berichten).sort(vergelijkTs);
    if (tsen.length) { meta.hoogsteTs = tsen[tsen.length - 1]; schrijfMeta(); }
  }

  // ── gebeurtenissen ──────────────────────────────────────────────────────────
  // { soort: 'bericht' | 'weg' | 'reactie', bericht, volg, nieuw }. nieuw is alleen true als zet een ts schreef die de
  // opslag nog niet kende (geen bewerking of herhaalde upsert); de pushmeldingen (lib/apppush.js) kijken daarnaar.
  function meld(soort, ts, bericht, nieuw = false) {
    teller += 1;
    ring.push({ n: teller, ts });
    if (ring.length > ringGrootte) ring.shift();
    for (const fn of luisteraars.slice()) {
      try { fn({ soort, bericht: kopie(bericht), volg: teller, nieuw }); } catch (e) { console.error('kanaalopslag-luisteraar:', e.message); }
    }
  }

  // ── lezen ───────────────────────────────────────────────────────────────────
  function haal(ts) {
    if (!TS_RE.test(String(ts))) return null;
    return kopie(laadDag(dagVan(ts)).berichten[ts] || null);
  }

  function hoogste() {
    const kandidaten = [meta.hoogsteTs, uitgegeven].filter(Boolean);
    return kandidaten.sort(vergelijkTs).pop() || null;
  }

  function nieuweTs() {
    const ms = nu();
    let ts = maakTs(Math.floor(ms / 1000), (ms % 1000) * 1000);
    const top = hoogste();
    if (top && vergelijkTs(ts, top) <= 0) ts = plusEenMicro(top);
    uitgegeven = ts;
    return ts;
  }

  // ── schrijven ───────────────────────────────────────────────────────────────
  function nieuw(ts, velden) {
    return {
      ts, kanaal: kanaalId, user: null, bot: null, text: '', blocks: null,
      thread_ts: null, antwoorden: [], reacties: [], bestanden: [],
      subtype: null, bewerkt: null, weg: false, bron: velden.bron,
    };
  }

  function zetIntern(bericht, soort) {
    if (!bericht || !TS_RE.test(String(bericht.ts))) throw fout('ongeldige_ts');
    const { ts } = bericht;
    const dag = dagVan(ts);
    const d = laadDag(dag);
    const bestaand = d.berichten[ts];
    if (!bestaand && !bericht.bron) throw fout('bron_ontbreekt');
    const samen = bestaand || nieuw(ts, bericht);
    // Verandert de upsert niets aan een bestaand bericht, dan is hij een no-op: niet schrijven, geen volg-stap en
    // geen melding. Het herstel elke 10 minuten zet zo honderden ongewijzigde berichten zonder kosten.
    const voor = bestaand ? JSON.stringify(bestaand) : null;
    let metaGewijzigd = false;
    if (!bestaand && meta.wezen && meta.wezen[ts]) {
      // Antwoorden die vóór dit hoofdbericht binnenkwamen, sluiten nu aan.
      samen.antwoorden = [...new Set([...(bericht.antwoorden || []), ...meta.wezen[ts]])];
      delete meta.wezen[ts];
      metaGewijzigd = true;
    }
    for (const [k, v] of Object.entries(bericht)) if (v !== undefined) samen[k] = kopie(v);
    if (!['slack', 'app'].includes(samen.bron)) throw fout('bron_ongeldig');
    if (voor !== null && JSON.stringify(samen) === voor) return kopie(samen);
    d.berichten[ts] = samen;
    schrijfDag(dag, d);

    // Een antwoord hoort in de lijst van zijn hoofdbericht, ook op een andere dag.
    if (samen.thread_ts && samen.thread_ts !== ts) {
      const hdag = dagVan(samen.thread_ts);
      const hd = laadDag(hdag);
      const hoofd = hd.berichten[samen.thread_ts];
      if (hoofd) {
        if (!hoofd.antwoorden.includes(ts)) {
          hoofd.antwoorden.push(ts);
          hoofd.antwoorden.sort(vergelijkTs);
          schrijfDag(hdag, hd);
        }
      } else {
        // Hoofdbericht nog onbekend: onthoud het antwoord als wees (persistent).
        meta.wezen = meta.wezen || {};
        const lijst = meta.wezen[samen.thread_ts] = meta.wezen[samen.thread_ts] || [];
        if (!lijst.includes(ts)) { lijst.push(ts); lijst.sort(vergelijkTs); metaGewijzigd = true; }
      }
    }

    if (!meta.hoogsteTs || vergelijkTs(ts, meta.hoogsteTs) > 0) { meta.hoogsteTs = ts; metaGewijzigd = true; }
    if (samen.bron === 'slack' && (!meta.hoogsteSlackTs || vergelijkTs(ts, meta.hoogsteSlackTs) > 0)) {
      meta.hoogsteSlackTs = ts; metaGewijzigd = true;
    }
    if (metaGewijzigd) schrijfMeta();

    meld(soort, ts, samen, !bestaand);
    return kopie(samen);
  }

  function zet(bericht) { return zetIntern(bericht, 'bericht'); }

  function werkBij(ts, velden) {
    if (!haal(ts)) return null;
    return zetIntern({ ...velden, ts }, 'bericht');
  }

  function markeerWeg(ts) {
    if (!TS_RE.test(String(ts))) return false;
    const dag = dagVan(ts);
    const d = laadDag(dag);
    const m = d.berichten[ts];
    if (!m || m.weg) return false;
    if (m.antwoorden.length) {
      m.weg = true;                       // grafsteen: de draad eronder blijft leesbaar
    } else {
      delete d.berichten[ts];
      if (m.thread_ts && m.thread_ts !== ts) {
        const hdag = dagVan(m.thread_ts);
        const hd = laadDag(hdag);
        const hoofd = hd.berichten[m.thread_ts];
        if (hoofd) {
          hoofd.antwoorden = hoofd.antwoorden.filter(t => t !== ts);
          schrijfDag(hdag, hd);
        } else if (meta.wezen && meta.wezen[m.thread_ts]) {
          meta.wezen[m.thread_ts] = meta.wezen[m.thread_ts].filter(t => t !== ts);
          if (!meta.wezen[m.thread_ts].length) delete meta.wezen[m.thread_ts];
          schrijfMeta();
        }
      }
    }
    schrijfDag(dag, d);
    meld('weg', ts, { ...m, weg: true });
    return true;
  }

  function reageer(ts, naam, userId, aan) {
    const dag = TS_RE.test(String(ts)) ? dagVan(ts) : null;
    const m = dag && laadDag(dag).berichten[ts];
    if (!m || m.weg) return { ok: false, fout: 'message_not_found' };
    let r = m.reacties.find(x => x.name === naam);
    if (aan) {
      if (r && r.users.includes(userId)) return { ok: false, fout: 'already_reacted' };
      if (!r) { r = { name: naam, users: [] }; m.reacties.push(r); }
      r.users.push(userId);
    } else {
      if (!r || !r.users.includes(userId)) return { ok: false, fout: 'no_reaction' };
      r.users = r.users.filter(u => u !== userId);
      if (!r.users.length) m.reacties = m.reacties.filter(x => x !== r);
    }
    schrijfDag(dag, laadDag(dag));
    meld('reactie', ts, m);
    return { ok: true };
  }

  // ── geschiedenis en draden ──────────────────────────────────────────────────
  function grafsteen(m) {
    return { ...m, subtype: 'tombstone', text: GRAFSTEEN_TEKST, blocks: null, bestanden: [], reacties: [] };
  }

  function geschiedenis({ oldest, latest, inclusive = false, limit = 100, cursor } = {}) {
    const max = Math.min(Math.max(1, Number(limit) || 100), 999);
    const bovenGrens = cursor ? { ts: cursor, incl: false } : (latest ? { ts: latest, incl: inclusive } : null);
    const ondergrens = oldest ? { ts: oldest, incl: inclusive } : null;
    const uit = [];
    for (const dag of dagenAflopend()) {
      if (bovenGrens && dag > dagVan(bovenGrens.ts)) continue;
      if (ondergrens && dag < dagVan(ondergrens.ts)) break;
      const berichten = laadDag(dag).berichten;
      const tsen = Object.keys(berichten).sort((a, b) => vergelijkTs(b, a));
      for (const ts of tsen) {
        if (bovenGrens) { const c = vergelijkTs(ts, bovenGrens.ts); if (c > 0 || (c === 0 && !bovenGrens.incl)) continue; }
        if (ondergrens) { const c = vergelijkTs(ts, ondergrens.ts); if (c < 0 || (c === 0 && !ondergrens.incl)) continue; }
        const m = berichten[ts];
        // Een antwoord staat alleen in zijn draad, behalve een antwoord dat ook naar het kanaal ging (zoals Slack).
        if (m.thread_ts && m.thread_ts !== ts && m.subtype !== 'thread_broadcast') continue;
        uit.push(m.weg ? grafsteen(m) : kopie(m));
        if (uit.length > max) break;
      }
      if (uit.length > max) break;
    }
    const meer = uit.length > max;
    const berichten = uit.slice(0, max);
    return { berichten, meer, volgende: meer ? berichten[berichten.length - 1].ts : null };
  }

  function draad(ts) {
    const m = haal(ts);
    if (!m) return [];
    const kop = m.thread_ts && m.thread_ts !== m.ts ? haal(m.thread_ts) : m;
    if (!kop) return [m];
    const antwoorden = kop.antwoorden.map(haal).filter(a => a && !a.weg);
    return [kop, ...antwoorden].sort((a, b) => vergelijkTs(a.ts, b.ts));
  }

  function volg() { return teller; }

  function wijzigingenSinds(sinds) {
    if (!Number.isInteger(sinds) || sinds < basis || sinds > teller) return null;
    if (sinds < teller - ring.length) return null;      // ouder dan de ringbuffer
    const gezien = new Set();
    const berichten = [];
    for (const { n, ts } of ring) {
      if (n <= sinds || gezien.has(ts)) continue;
      gezien.add(ts);
    }
    for (const ts of gezien) berichten.push(haal(ts) || { ts, weg: true });
    return { berichten, volg: teller };
  }

  // ── meta ────────────────────────────────────────────────────────────────────
  function zetMeta(velden) {
    Object.assign(meta, kopie(velden));
    schrijfMeta();
    return kopie(meta);
  }

  // ── bestanden ───────────────────────────────────────────────────────────────
  function bestandsId() {
    for (;;) {
      const bytes = crypto.randomBytes(10);
      let id = 'F';
      for (const b of bytes) id += ID_ALFABET[b % ID_ALFABET.length];
      if (!fs.existsSync(path.join(map, 'bestanden', id))) return id;
    }
  }

  function bewaarBestand({ buf, naam, mime, id }) {
    if (!Buffer.isBuffer(buf)) throw fout('geen_buffer');
    if (buf.length > MAX_BESTAND) throw fout('te_groot');
    if (id !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw fout('ongeldig_id');
    id = id || bestandsId();
    const doel = path.join(map, 'bestanden', id);
    const tmp = `${doel}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, doel);
    const info = { id, naam, mime, bytes: buf.length };
    writeJSON(rel('bestanden', `${id}.json`), info);
    return { ...info };
  }

  function bestandInfo(id) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) return null;
    return kopie(readJSON(rel('bestanden', `${id}.json`), null));
  }

  function bestandPad(id) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) return null;
    const p = path.join(map, 'bestanden', id);
    return fs.existsSync(p) ? p : null;
  }

  // De profielfoto van een lid in avatars/<userId>.jpg. Geeft false als precies deze foto er al staat.
  function bewaarAvatar(userId, buf) {
    if (!Buffer.isBuffer(buf)) throw fout('geen_buffer');
    if (buf.length > MAX_BESTAND) throw fout('te_groot');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(userId))) throw fout('ongeldig_id');
    const doel = path.join(map, 'avatars', `${userId}.jpg`);
    if (fs.existsSync(doel) && fs.readFileSync(doel).equals(buf)) return false;
    fs.writeFileSync(`${doel}.tmp`, buf);
    fs.renameSync(`${doel}.tmp`, doel);
    return true;
  }

  function avatarPad(userId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(userId))) return null;
    const p = path.join(map, 'avatars', `${userId}.jpg`);
    return fs.existsSync(p) ? p : null;
  }

  // ── Slack-vorm ──────────────────────────────────────────────────────────────
  function slackVorm(b) {
    const m = b.weg ? grafsteen(b) : b;
    const uit = { type: 'message', ts: m.ts, text: m.text };
    if (m.user) uit.user = m.user;
    if (m.blocks) uit.blocks = kopie(m.blocks);
    if (m.subtype) uit.subtype = m.subtype;
    if (m.bot) {
      uit.bot_id = m.bot.id || 'BKG';
      uit.bot_profile = { name: m.bot.naam };
      uit.username = m.bot.naam;
      if (m.bot.icoon) uit.icons = /^:.+:$/.test(m.bot.icoon) ? { emoji: m.bot.icoon } : { image_64: m.bot.icoon };
    }
    if (m.thread_ts && m.thread_ts !== m.ts) uit.thread_ts = m.thread_ts;
    const antwoorden = (m.antwoorden || []).map(haal).filter(a => a && !a.weg);
    if (antwoorden.length) {
      uit.thread_ts = m.ts;
      uit.reply_count = antwoorden.length;
      uit.reply_users = [...new Set(antwoorden.map(a => a.user).filter(Boolean))];
      uit.latest_reply = antwoorden[antwoorden.length - 1].ts;
    }
    if (m.reacties && m.reacties.length) {
      uit.reactions = m.reacties.map(r => ({ name: r.name, count: r.users.length, users: [...r.users] }));
    }
    if (m.bestanden && m.bestanden.length) {
      uit.files = m.bestanden.map(f => ({ id: f.id, name: f.naam, mimetype: f.mime, size: f.bytes }));
    }
    if (m.bewerkt) uit.edited = { ts: m.bewerkt };
    return uit;
  }

  return {
    nieuweTs, zet, haal, werkBij, markeerWeg, reageer, geschiedenis, draad,
    wijzigingenSinds, volg,
    meta: () => kopie(meta), zetMeta,
    bewaarBestand, bestandPad, bestandInfo, bewaarAvatar, avatarPad,
    // Geeft een afmelder terug (de stroom van de app-server meldt zich af als de verbinding sluit).
    op(soort, fn) {
      if (soort !== 'wijziging') return () => {};
      luisteraars.push(fn);
      return () => { const i = luisteraars.indexOf(fn); if (i >= 0) luisteraars.splice(i, 1); };
    },
    hoogsteSlackTs: () => meta.hoogsteSlackTs || null,
    alleenApp(ts) { const m = haal(ts); return !!m && m.bron === 'app'; },
    slackVorm,
  };
}

module.exports = { maakKanaalOpslag, vergelijkTs, dagVan };
