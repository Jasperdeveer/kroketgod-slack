// De Tempel: de commandohulp in Het Kanaal, het pure deel. Rekent uit wat er op de plek van de cursor past:
// - na /, /k, …: /kroketgod
// - na "/kroketgod ": de commando's (eerst de laatst gebruikte), gefilterd op wat er getypt is, ook met een tikfout
// - daarna stap voor stap: een vast woord, een keuze, een lid (de bijnaam; bij fluister een noeming @Naam met het id),
//   "en … (nog iemand)" bij meer leden, of een hint als het lid zelf tekst typt
// De regels komen uit de stand (stand.commandoregels, lib/commandoregels.js), de leden ook (stand.leden: de bijnamen,
// die de handlers met getMemberByNaam vinden). parseSjabloon is een kopie van die in lib/homecommandos.js; een test
// houdt de twee voor elk echt sjabloon gelijk, en MET_NOEMING ook.
// Geen DOM en geen localStorage: kanaal-invoer.js tekent de lijst en bewaart de laatst gebruikte. Draait ook in Node
// (lib/appcommandohulp.test.js).
(function (root, fabriek) {
  'use strict';
  const api = fabriek();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CommandoHulp = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MET_NOEMING = ['fluister'];
  const RECENT_SLEUTEL = 'kg_cmd_recent';
  const SLASH = '/kroketgod';
  const VRIJE_VRAAG = 'Geen commando: de Kroket God leest dit als vrije vraag.';

  // ── Het sjabloon (kopie van lib/homecommandos.js) ──
  const VELD_SOORT = { naam: 'lid', namen: 'leden' };
  const normaliseer = (sjabloon) => sjabloon.replace(/^\/kroketgod\s*/, '').trim();

  function parseSjabloon(sjabloon) {
    const delen = [];
    const re = /\(([^)]*)\)|\[([^\]]+)\]|(\S+)/g;
    let m;
    while ((m = re.exec(normaliseer(sjabloon)))) {
      if (m[1] !== undefined) {
        const binnen = m[1].match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
        if (binnen) delen.push({ soort: 'tekst', label: binnen[2], optioneel: true, voorvoegsel: binnen[1].trim() });
        else delen.push({ soort: 'lit', tekst: m[1] });
      } else if (m[2] !== undefined) {
        delen.push({ soort: VELD_SOORT[m[2]] || 'tekst', label: m[2], optioneel: false });
      } else if (m[3].includes('|') && m[3] !== '|') {
        delen.push({ soort: 'keuze', label: 'keuze', opties: m[3].split('|'), optioneel: false });
      } else {
        delen.push({ soort: 'lit', tekst: m[3] });
      }
    }
    return delen;
  }

  // ── Kleine hulpjes ──
  // Kleine letters, zonder accenten: "Zoë" vindt u ook met "zoe".
  const normaal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const WIT = /\s/;
  const slaWitOver = (s, p) => { while (p < s.length && WIT.test(s[p])) p += 1; return p; };
  const woordEind = (s, p) => { while (p < s.length && !WIT.test(s[p])) p += 1; return p; };

  // Optimal string alignment: een verwisseling van twee letters telt als één fout.
  function afstand(a, b) {
    a = String(a); b = String(b);
    const d = [];
    for (let i = 0; i <= a.length; i += 1) { d[i] = [i]; }
    for (let j = 0; j <= b.length; j += 1) d[0][j] = j;
    for (let i = 1; i <= a.length; i += 1) {
      for (let j = 1; j <= b.length; j += 1) {
        const k = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + k);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  const geldigeRegels = (regels) => (Array.isArray(regels) ? regels : [])
    .filter((r) => r && typeof r.gebruik === 'string' && r.gebruik.trim())
    .map((r) => ({ gebruik: r.gebruik, uitleg: typeof r.uitleg === 'string' ? r.uitleg : '', delen: parseSjabloon(r.gebruik) }))
    .filter((r) => r.delen.length && r.delen[0].soort === 'lit');
  const geldigeLeden = (leden) => (Array.isArray(leden) ? leden : [])
    .filter((l) => l && typeof l.id === 'string' && typeof l.naam === 'string' && l.naam.trim())
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));

  // Wat een commando bij een tik neerzet: de vaste woorden tot het eerste veld, met een spatie als er meer komt.
  function beginVan(delen) {
    const woorden = [];
    let i = 0;
    while (i < delen.length && delen[i].soort === 'lit') { woorden.push(delen[i].tekst); i += 1; }
    return woorden.join(' ') + (i < delen.length ? ' ' : '');
  }

  // ── De commando's na "/kroketgod " ──
  function commandoLijst(q, regels, recent) {
    const opVolgorde = (r) => ({ soort: 'keuze', rol: 'commando', label: r.gebruik, uitleg: r.uitleg, invoeg: beginVan(r.delen) });
    const recentGebruik = (Array.isArray(recent) ? recent : []).filter((x) => typeof x === 'string');
    const plekRecent = (r) => { const i = recentGebruik.indexOf(r.gebruik); return i < 0 ? Infinity : i; };
    if (!q) {
      const eerst = recentGebruik.map((g) => regels.find((r) => r.gebruik === g)).filter(Boolean);
      const rest = regels.filter((r) => !eerst.includes(r));
      if (!eerst.length) return rest.map(opVolgorde);
      return [{ soort: 'kop', tekst: 'Laatst gebruikt' }, ...eerst.map(opVolgorde),
        { soort: 'kop', tekst: "Alle commando's" }, ...rest.map(opVolgorde)];
    }
    const grens = q.length >= 6 ? 2 : 1;
    const rang = (r) => {
      const woord = normaal(r.delen[0].tekst);
      if (woord.startsWith(q)) return 0;
      if (q.length >= 2 && normaal(r.gebruik.replace(/\[[^\]]*\]/g, ' ')).includes(q)) return 1;
      if (q.length >= 3) {
        let min = Infinity;
        for (let l = q.length - 1; l <= q.length + 1; l += 1) if (l >= 1) min = Math.min(min, afstand(q, woord.slice(0, l)));
        if (min <= grens) return 2;
        if (normaal(r.uitleg).includes(q)) return 3;
      }
      return -1;
    };
    const treffers = regels.map((r, i) => ({ r, i, rang: rang(r), recent: plekRecent(r) })).filter((t) => t.rang >= 0)
      .sort((a, b) => (a.rang - b.rang) || (a.recent - b.recent) || (a.i - b.i));
    if (!treffers.length) return [{ soort: 'hint', tekst: VRIJE_VRAAG }];
    return treffers.map((t) => opVolgorde(t.r));
  }

  // ── Stap voor stap na het eerste woord ──
  // Loopt één sjabloon deel voor deel over de tekst s (tot de cursor), vanaf positie p, en legt wat er nu kan in uit.
  function stap(delen, di, s, p, uit) {
    if (di >= delen.length) return;
    const d = delen[di];
    const meer = di + 1 < delen.length;
    if (d.soort === 'lit' || d.soort === 'keuze') {
      const opties = d.soort === 'lit' ? [d.tekst] : d.opties;
      const e = woordEind(s, p);
      if (e < s.length) {
        const woord = normaal(s.slice(p, e));
        if (opties.some((o) => normaal(o) === woord)) stap(delen, di + 1, s, slaWitOver(s, e), uit);
        return;
      }
      const getypt = s.slice(p);
      for (const o of opties) {
        if (!normaal(o).startsWith(normaal(getypt))) continue;
        const invoeg = o + (meer ? ' ' : '');
        if (invoeg !== getypt) uit.keuze({ soort: 'keuze', rol: d.soort === 'lit' ? 'woord' : 'optie', label: o, invoeg, van: p });
      }
      return;
    }
    if (d.soort === 'lid' || d.soort === 'leden') { lidStap(delen, di, s, p, uit, []); return; }
    // Tekst: een optioneel voorvoegsel ("voor [reden]") eerst als gewone woorden.
    if (d.optioneel && d.voorvoegsel) {
      const vast = d.voorvoegsel.split(/\s+/).map((w) => ({ soort: 'lit', tekst: w }));
      stap([...vast, { soort: 'tekst', label: d.label, optioneel: false }, ...delen.slice(di + 1)], 0, s, p, uit);
      return;
    }
    if (p >= s.length) uit.hint(`Typ zelf: ${d.label}${d.optioneel ? ' (mag leeg)' : ''}`);
    // Is er al tekst getypt, dan is dit sjabloon af: vrije tekst loopt tot het eind.
  }

  function lidStap(delen, di, s, p, uit, gekozen) {
    const d = delen[di];
    const meer = di + 1 < delen.length || d.soort === 'leden';
    const q = s[p] === '@' ? p + 1 : p;
    const vrij = uit.leden.filter((l) => !gekozen.includes(l.id));
    // Een lid dat al helemaal getypt is (en daarna een spatie of een komma): verder met wat volgt.
    for (const l of vrij) {
      const e = q + l.naam.length;
      if (e >= s.length || normaal(s.slice(q, e)) !== normaal(l.naam)) continue;
      if (d.soort === 'leden' && s[e] === ',') { lidStap(delen, di, s, slaWitOver(s, e + 1), uit, [...gekozen, l.id]); continue; }
      if (!WIT.test(s[e])) continue;
      const v = slaWitOver(s, e);
      stap(delen, di + 1, s, v, uit);
      if (d.soort === 'leden') {
        const w = woordEind(s, v);
        if (w < s.length) {
          if (normaal(s.slice(v, w)) === 'en') lidStap(delen, di, s, slaWitOver(s, w), uit, [...gekozen, l.id]);
        } else if ('en'.startsWith(normaal(s.slice(v)))) {
          uit.keuze({ soort: 'keuze', rol: 'en', label: 'en … (nog iemand)', invoeg: 'en ', van: v });
        }
      }
    }
    // Een half getypte naam: wie ermee begint, dan wie hem bevat.
    const deel = normaal(s.slice(q));
    const begint = vrij.filter((l) => normaal(l.naam).startsWith(deel));
    const bevat = deel.length >= 2 ? vrij.filter((l) => !begint.includes(l) && normaal(l.naam).includes(deel)) : [];
    for (const l of [...begint, ...bevat]) {
      const invoeg = (uit.noeming ? '@' : '') + l.naam + (meer ? ' ' : '');
      if (invoeg === s.slice(p)) continue;
      uit.lid({ soort: 'keuze', rol: 'lid', label: l.naam, id: l.id, invoeg, van: p, ...(uit.noeming && { noeming: { naam: l.naam, id: l.id } }) });
    }
  }

  function vervolg(s, start, eerste, regels, leden) {
    const kandidaten = regels.filter((r) => normaal(r.delen[0].tekst) === normaal(eerste));
    const woorden = [];
    const ledenUit = [];
    const hints = [];
    const gezien = new Set();
    const uit = {
      leden,
      noeming: MET_NOEMING.includes(normaal(eerste)),
      keuze(k) { const s2 = `${k.van}|${k.invoeg}`; if (!gezien.has(s2)) { gezien.add(s2); woorden.push(k); } },
      lid(k) { const s2 = `${k.van}|${k.invoeg}`; if (!gezien.has(s2)) { gezien.add(s2); ledenUit.push(k); } },
      hint(t) { if (!hints.includes(t)) hints.push(t); },
    };
    for (const r of kandidaten) stap(r.delen, 1, s, start, uit);
    return [...woorden, ...(ledenUit.length ? [{ soort: 'kop', tekst: 'Leden' }, ...ledenUit] : []),
      ...hints.map((tekst) => ({ soort: 'hint', tekst }))];
  }

  // ── Wat er op de plek van de cursor past ──
  function analyseer(tekst, cursor, { regels, leden, recent } = {}) {
    const t = String(tekst ?? '');
    const c = Math.max(0, Math.min(Number.isInteger(cursor) ? cursor : t.length, t.length));
    const voor = t.slice(0, c);
    if (!voor.startsWith('/')) return { items: [] };
    const tot = c + (/^\S*/.exec(t.slice(c))[0].length);
    // Staat de cursor midden in een naam van meer woorden ("De Gr|ote Bal"), dan vervangt dat lid ook de rest van
    // die naam; anders blijft "Bal" achter en staat er "De Grote Bal Bal".
    const totVan = (i) => {
      if (i.rol !== 'lid') return tot;
      const naam = i.invoeg.trimEnd();
      const getypt = t.slice(i.van, c);
      if (!normaal(naam).startsWith(normaal(getypt))) return tot;
      const rest = naam.slice(getypt.length);
      const e = c + rest.length;
      if (rest && normaal(t.slice(c, e)) === normaal(rest) && (e >= t.length || /[\s,]/.test(t[e]))) return Math.max(tot, e);
      return tot;
    };
    const metBereik = (items) => ({ items: items.map((i) => (i.soort === 'keuze' ? { ...i, tot: totVan(i) } : i)) });

    const begin = /^\/(\S*)$/.exec(voor);
    if (begin) {
      if (!'kroketgod'.startsWith(normaal(begin[1]))) return { items: [] };
      return metBereik([{ soort: 'keuze', rol: 'slash', label: SLASH, uitleg: 'een commando voor de Kroket God', invoeg: `${SLASH} `, van: 0 }]);
    }
    const na = /^\/kroketgod\s+/i.exec(voor);
    if (!na) return { items: [] };
    const goed = geldigeRegels(regels);
    if (!goed.length) return { items: [] };
    const start = na[0].length;
    const eersteEind = woordEind(voor, start);
    if (eersteEind >= voor.length) {
      return metBereik(commandoLijst(normaal(voor.slice(start)), goed, recent).map((i) => (i.soort === 'keuze' ? { ...i, van: start } : i)));
    }
    return metBereik(vervolg(voor, slaWitOver(voor, eersteEind), voor.slice(start, eersteEind), goed, geldigeLeden(leden)));
  }

  // De keuze invullen: het stuk van van tot tot wordt de invoeg; staat er al een spatie, dan niet nog een.
  function kies(tekst, item) {
    const t = String(tekst ?? '');
    let invoeg = item.invoeg;
    let cursor = item.van + invoeg.length;
    if (invoeg.endsWith(' ') && WIT.test(t[item.tot] || '')) { invoeg = invoeg.slice(0, -1); cursor = item.van + invoeg.length + 1; }
    return { tekst: t.slice(0, item.van) + invoeg + t.slice(item.tot), cursor };
  }

  // Het sjabloon van een verstuurd commando, voor "Laatst gebruikt": bij hetzelfde eerste woord het sjabloon waarvan
  // de meeste vaste woorden kloppen (troon uitdagen boven troon), bij gelijkspel het eerste.
  function sjabloonVan(tekst, regels) {
    const m = /^\s*\/kroketgod\s+([\s\S]*)$/i.exec(String(tekst ?? ''));
    if (!m) return null;
    const woorden = m[1].trim().split(/\s+/).map(normaal);
    if (!woorden[0]) return null;
    let beste = null;
    let score = -1;
    for (const r of geldigeRegels(regels)) {
      if (normaal(r.delen[0].tekst) !== woorden[0]) continue;
      let n = 0;
      let past = true;
      for (let i = 1; i < r.delen.length && (r.delen[i].soort === 'lit' || r.delen[i].soort === 'keuze'); i += 1) {
        const d = r.delen[i];
        const opties = d.soort === 'lit' ? [d.tekst] : d.opties;
        if (!opties.some((o) => normaal(o) === woorden[i])) { past = false; break; }
        n += 1;
      }
      if (past && n > score) { beste = r.gebruik; score = n; }
    }
    return beste;
  }

  function onthoud(recent, gebruik, max = 6) {
    const oud = (Array.isArray(recent) ? recent : []).filter((x) => typeof x === 'string' && x);
    if (typeof gebruik !== 'string' || !gebruik) return oud.slice(0, max);
    return [gebruik, ...oud.filter((x) => x !== gebruik)].slice(0, max);
  }

  // iOS opent het toetsenbord soms met de hoofdlettertoets aan ("/kroketgod Ranglijst"), en de bot kent alleen kleine
  // commandowoorden. Alleen het eerste woord, en alleen met bewijs dat het een commando is: het kale woord van een
  // sjabloon dat niets meer eist, of daarna het vaste woord of de keuze die het sjabloon eist, of een lid. Een vrije
  // vraag die toevallig met een commandowoord begint ("Frituur jij ook zelf?") blijft een vrije vraag: anders maakt de
  // app een openbaar beeld of verbruikt hij een dagbeurt die niemand vroeg.
  function kleinCommando(tekst, regels, leden) {
    const t = typeof tekst === 'string' ? tekst : '';
    const m = /^(\s*\/kroketgod\s+)(\S+)/i.exec(t);
    if (!m) return t;
    const woord = m[2].toLowerCase();
    if (woord === m[2]) return t;
    const rest = t.slice(m[0].length).trim();
    const namen = (Array.isArray(leden) ? leden : []).map((l) => normaal(l && l.naam).trim()).filter(Boolean);
    const isLid = (r) => {
      const z = normaal(r.replace(/^@/, ''));
      return namen.some((n) => z === n || (z.startsWith(n) && /[\s,]/.test(z[n.length])));
    };
    const bewezen = (Array.isArray(regels) ? regels : []).some((r) => {
      if (!r || typeof r.gebruik !== 'string') return false;
      const delen = parseSjabloon(r.gebruik);
      if (!delen.length || delen[0].soort !== 'lit' || normaal(delen[0].tekst) !== normaal(woord)) return false;
      const volgend = delen[1];
      if (!rest) return !volgend || !!volgend.optioneel;
      if (!volgend) return false;
      if (volgend.soort === 'lit' || volgend.soort === 'keuze') {
        const opties = volgend.soort === 'lit' ? [volgend.tekst] : volgend.opties;
        return opties.some((o) => normaal(o) === normaal(rest.split(/\s+/)[0]));
      }
      if (volgend.soort === 'lid' || volgend.soort === 'leden') return isLid(rest);
      return false; // vrije tekst direct na het woord: geen bewijs
    });
    return bewezen ? m[1] + woord + t.slice(m[0].length) : t;
  }

  // Anonieme commando's (fluister anoniem, klacht) komen nooit in "Laatst gebruikt": wie over uw schouder meekijkt,
  // zou anders zien dat u net iets anoniem deed. Het sjabloon moet bestaan; de uitleg zegt of het anoniem is.
  function onthoudbaar(gebruik, regels) {
    const r = (Array.isArray(regels) ? regels : []).find((x) => x && x.gebruik === gebruik);
    return !!r && !normaal(`${r.gebruik} ${r.uitleg || ''}`).includes('anoniem');
  }

  return { MET_NOEMING, RECENT_SLEUTEL, parseSjabloon, normaal, afstand, analyseer, kies, sjabloonVan, onthoud, kleinCommando, onthoudbaar };
}));
