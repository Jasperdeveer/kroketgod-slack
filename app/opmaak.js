// Opmaak: Slack-mrkdwn (van leden, de bot en zijn blokken) als veilige HTML-tekst, de tekst die De Tempel verstuurt,
// en het voorlopig zetten van een reactie. Puur: geen DOM, geen netwerk. Werkt in de browser (window.Opmaak) en in
// Node (lib/appopmaak.test.js).
// Gedeeld door blokken.js (de Home, vensters, het postvak) en kanaal.js (Het Kanaal).
// Beveiligingsgrens (spec §12, Review Focus 4): elke tekst gaat door esc() voordat er opmaak bij komt; een link is
// alleen http(s) of mailto; een plaatje alleen https of /app/emoji/<naam>; de naam bij een mention komt alleen uit
// de ledenlijst (ctx.namen), nooit uit het deel |naam dat een lid zelf kan typen.

(function (root, fabriek) {
  'use strict';
  const api = fabriek();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Opmaak = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  // Slack-entiteiten terug naar tekens (eerst &lt; en &gt;, dan &amp;: zo wordt &amp;lt; de tekst "&lt;").
  const ontEsc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const heeft = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

  const EMOJI_NAAM = /^[a-z0-9_+-]{1,64}$/;
  // De interne emoji-URL van de eigen client (emoji.list in stand app): binnen de container, niet voor de telefoon.
  const INTERN_EMOJI = /^http:\/\/127\.0\.0\.1:\d{1,5}\/app\/emoji\/([a-z0-9_+-]{1,64})$/;

  // Een plaatje: https, of een emoji uit de eigen kluis. Anders null.
  function beeldUrl(u) {
    if (typeof u !== 'string') return null;
    if (/^https:\/\/[^\s"'<>]+$/i.test(u)) return u;
    const intern = INTERN_EMOJI.exec(u);
    if (intern) return `/app/emoji/${intern[1]}`;
    if (u.startsWith('/app/emoji/') && EMOJI_NAAM.test(u.slice(11))) return u;
    return null;
  }

  // Een link: http(s) of mailto, zonder spaties of stuurtekens. Anders null.
  const linkUrl = (u) => (typeof u === 'string' && /^(https?:\/\/|mailto:)[^\s\u0000-\u001f]+$/i.test(u) ? u : null);
  const linkHtml = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;

  // ── Standaard-emoji: shortcode → teken, uit app/emoji-namen.json ──
  // In Node laadt hij zichzelf; in de browser zet emojikiezer.js hem met zetTekens zodra het bestand binnen is (121 KB:
  // Het Kanaal haalt het na het eerste beeld, de kiezer als hij opengaat). Zonder kaart blijft :naam: tekst.
  let tekens = null;
  function standaard(ctx) {
    if (ctx && ctx.tekens) return ctx.tekens;
    if (!tekens && typeof module === 'object' && module.exports && typeof require === 'function') {
      try { tekens = require('./emoji-namen.json'); } catch (e) { tekens = {}; }
    }
    return tekens;
  }
  function zetTekens(kaart) { tekens = kaart && typeof kaart === 'object' ? kaart : null; }

  // Het teken bij een naam ('+1', 'wave::skin-tone-3'): een onbekende huidskleur valt terug op het gewone teken.
  function emojiTeken(naam, ctx) {
    const kaart = standaard(ctx);
    if (!kaart || typeof naam !== 'string') return null;
    if (heeft(kaart, naam)) return kaart[naam];
    const basis = naam.replace(/::skin-tone-[2-6]$/, '');
    return basis !== naam && heeft(kaart, basis) ? kaart[basis] : null;
  }

  // Een emoji als HTML: het teken, of het plaatje uit de kluis (ctx.emoji: naam → URL). Onbekend: null.
  function emojiHtml(naam, ctx) {
    const t = emojiTeken(naam, ctx);
    if (t) return esc(t);
    const url = ctx && heeft(ctx.emoji, naam) ? beeldUrl(ctx.emoji[naam]) : null;
    return url ? `<img class="kg-emoji" src="${esc(url)}" alt=":${esc(naam)}:">` : null;
  }

  // ── De tekstlaag (ctx.sier): tekst van de bot als app-tekst ──
  // Alleen voor tekst van de bot (de Home, vensters, het postvak, meldingen, berichten van de Kroket God), nooit voor
  // wat een lid typt. Een balk van blokjes in code wordt een echte balk, een hele regel *IN HOOFDLETTERS* een kopje, een
  // opdrachtregel een taakrij, en een kort cursief regeltje boven een citaat een tussenkopje. Wat niet past, blijft
  // gewone opmaak: er gaat nooit tekst verloren.
  const BALK = /^[▓░█▒]{1,40}$/;
  const SIER_RAND = '(?:\\p{Extended_Pictographic}|\\uFE0F|\\u200D|\\u0001\\d+\\u0002|\\s)*';
  const KOPJE = new RegExp(`^(${SIER_RAND})<strong>([^<]+)</strong>(${SIER_RAND})$`, 'u');
  const TAAK = /^\u0001(\d+)\u0002 <strong>(\d+)\/(\d+)<\/strong> (.+?)(?: — <strong>\+(\d+)<\/strong>(.*))?$/;
  const LOS = /^(.+?) — <strong>\+(\d+)<\/strong>(.*)$/;
  const zonderEntiteiten = (s) => String(s).replace(/&[a-z#0-9]+;/gi, '');
  function isHoofdletters(tekst) {
    const kaal = zonderEntiteiten(tekst);
    return (kaal.match(/\p{L}/gu) || []).length >= 2 && kaal === kaal.toLocaleUpperCase('nl');
  }
  // HOOFDLETTERS → zinsletters ("UW OPDRACHTEN" → "Uw opdrachten", "IJZEREN WET" → "IJzeren wet"). Anders ongewijzigd.
  // Ook op ontsnapte tekst: een entiteit (&quot; &amp; …) blijft heel. namen (een lijst, of ctx.namen) houden hun
  // hoofdletters: "LAATSTE OPROEP AAN BRAVO" → "Laatste oproep aan Bravo". Alleen hele woorden.
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function zinsletters(tekst, namen) {
    const s = String(tekst == null ? '' : tekst);
    if (!isHoofdletters(s)) return s;
    const lijst = (Array.isArray(namen) ? namen : namen && typeof namen === 'object' ? Object.values(namen) : [])
      .filter((n) => typeof n === 'string' && n.trim().length >= 2).map((n) => n.trim());
    let eerste = true;
    return s.split(/(&[a-z#0-9]+;)/gi).map((stuk, i) => {
      if (i % 2) return stuk; // een entiteit
      let t = stuk.toLocaleLowerCase('nl');
      if (eerste && /\p{L}/u.test(t)) {
        eerste = false;
        t = t.replace(/\p{L}/u, (l) => l.toLocaleUpperCase('nl')).replace(/^([^\p{L}]*)Ij/u, '$1IJ');
      }
      for (const naam of lijst) {
        t = t.replace(new RegExp(`(^|[^\\p{L}\\p{N}])(${escRe(naam)})(?![\\p{L}\\p{N}])`, 'giu'), (_, voor) => voor + naam);
      }
      return t;
    }).join('');
  }
  const taakHtml = ({ naam, sub, n, m, plus, klaar }) =>
    `<span class="kg-taak${klaar ? ' kg-taak--klaar' : ''}"><span class="kg-taak-tekst"><span class="kg-taak-naam">${naam}</span>`
    + (sub ? `<small class="kg-taak-sub">${sub}</small>` : '')
    + (m ? `<progress class="kg-balk kg-balk--mini" value="${n}" max="${m}"></progress>` : '')
    + `</span>${plus ? `<span class="kg-beloning">+${plus}</span>` : ''}</span>`;

  // De regels van een citaat als taakrijen. Een regel met een balk is altijd een taak; staat er een in het citaat, dan
  // ook de regels die eindigen op "— *+N*" (een afgevinkte taak, een boete). null: geen taakrij.
  function taakRijen(regels, balken) {
    const metBalk = regels.map((r) => {
      const m = TAAK.exec(r);
      if (!m || !balken.has(Number(m[1]))) return null;
      const rest = (m[6] || '').trim();
      return taakHtml({ naam: m[4], sub: `${m[2]}/${m[3]}${rest ? ` ${rest}` : ''}`, n: m[2], m: m[3], plus: m[5] });
    });
    if (!metBalk.some(Boolean)) return metBalk;
    return metBalk.map((h, i) => {
      if (h) return h;
      const m = LOS.exec(regels[i]);
      if (!m) return null;
      const klaar = /^✅\s*/.test(m[1]);
      return taakHtml({ naam: m[1].replace(/^✅\s*/, ''), sub: m[3].trim(), plus: m[2], klaar });
    });
  }

  // ── mrkdwn → HTML ──
  // Stukken die al af zijn (code, links, mentions, emoji) gaan als plaatsaanduiding \u0001N\u0002 opzij, zodat de
  // opmaakregels er niet in kunnen knoeien. ctx: { namen: id → naam, emoji: naam → URL, ik: userId, tekens, sier }.
  function opmaak(text, ctx) {
    const c = ctx || {};
    const sier = c.sier === true;
    const opzij = [];
    const balken = new Set(); // de plaatsaanduidingen die een balk zijn
    const zet = (html) => `\u0001${opzij.push(html) - 1}\u0002`;
    let t = String(text == null ? '' : text).replace(/[\u0001\u0002]/g, '');

    t = t.replace(/```([\s\S]*?)```/g, (_, code) => {
      let html = esc(ontEsc(code.replace(/^\n/, '')));
      // Met sier worden blokjes (een ranglijst van de bot) effen balkjes: de tekens blijven staan, dus ook de uitlijning.
      if (sier) {
        html = html.replace(/[▓█]+|[░▒]+/g, (b) => `<span class="kg-blok${/[▓█]/.test(b) ? ' kg-blok--vol' : ''}">${b}</span>`);
      }
      return zet(`<pre class="kg-code"><code>${html}</code></pre>`);
    });
    t = t.replace(/`([^`\n]+)`/g, (_, code) => {
      const ruw = ontEsc(code);
      if (!sier || !BALK.test(ruw)) return zet(`<code>${esc(ruw)}</code>`);
      const vol = [...ruw].filter((x) => x === '▓' || x === '█').length;
      const p = zet(`<progress class="kg-balk" value="${vol}" max="${ruw.length}">${vol}/${ruw.length}</progress>`);
      balken.add(opzij.length - 1);
      return p;
    });
    // Met sier ook een balk tussen haken in gewone tekst (hpBalk in lib/blocks.js: "[▓▓░░░░░░░░]").
    if (sier) {
      t = t.replace(/\[([▓░█▒]{2,40})\]/g, (_, b) => {
        const vol = [...b].filter((x) => x === '▓' || x === '█').length;
        return zet(`<progress class="kg-balk" value="${vol}" max="${b.length}">${vol}/${b.length}</progress>`);
      });
    }

    // <…>: een link, mention, kanaalroep of kanaal. Wat een lid zelf als < typt, komt van Slack als &lt;, dus een
    // echte < hier is van Slack of de bot. Iets anders wordt letterlijke tekst.
    t = t.replace(/<([^<>\n]*)>/g, (heel, inhoud) => {
      const i = inhoud.indexOf('|');
      const doel = i < 0 ? inhoud : inhoud.slice(0, i);
      const label = i < 0 ? '' : inhoud.slice(i + 1);
      if (doel[0] === '@') {
        const id = doel.slice(1);
        const ik = c.ik && id === c.ik ? ' kg-noemer--ik' : '';
        const naam = heeft(c.namen, id) && typeof c.namen[id] === 'string' ? c.namen[id] : ontEsc(id);
        return zet(`<span class="kg-noemer${ik}">@${esc(naam)}</span>`);
      }
      if (doel[0] === '!') {
        const soort = doel.slice(1).split('^')[0];
        if (['here', 'channel', 'everyone'].includes(soort)) return zet('<span class="kg-noemer">@iedereen</span>');
        return zet(esc(ontEsc(label || soort)));
      }
      if (doel[0] === '#') return zet(`#${esc(ontEsc(label || doel.slice(1)))}`);
      const url = linkUrl(ontEsc(doel));
      if (url) return zet(linkHtml(url, ontEsc(label || doel)));
      // Een ander schema (javascript:, data:, …): alleen het label, of het doel als tekst. Nooit een link.
      if (/^\s*[a-z][a-z0-9+.\-\s]*:/i.test(doel)) return zet(esc(ontEsc(label || doel)));
      return zet(esc(ontEsc(heel)));
    });

    // Kale links (in de app getypt, of van de bot): tot een spatie, < of >, zonder de leestekens aan het eind.
    t = t.replace(/\bhttps?:\/\/(?:(?!&lt;|&gt;)[^\s<>\u0001\u0002])+/gi, (ruw) => {
      const kern = ruw.replace(/[.,;:!?)*_~'"]+$/, '');
      const url = linkUrl(ontEsc(kern));
      return url ? zet(linkHtml(url, ontEsc(kern))) + ruw.slice(kern.length) : ruw;
    });

    t = t.replace(/:([a-z0-9_+-]{1,64})((?:::skin-tone-[2-6])?):/gi, (heel, naam, tint) => {
      const html = emojiHtml(naam + tint, c);
      return html ? zet(html) : heel;
    });

    t = esc(ontEsc(t)); // de rest: Slack-entiteiten eerst terug naar tekens, esc maakt er weer veilige tekst van
    t = t.replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, '$1<strong>$2</strong>');
    t = t.replace(/(^|[^\w])_(?!\s)([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
    t = t.replace(/(^|[^\w~])~(?!\s)([^~\n]+?)~(?![\w~])/g, '$1<del>$2</del>');

    // Citaten (een regel die met > begint, na het escapen &gt;) en regeleinden. Een blok (een citaat, en met sier een
    // kopje, tussenkopje of taakrij) staat op zijn eigen regel: daaromheen geen <br>.
    const CITAAT = /^&gt; ?/;
    const regels = t.split('\n');
    const uit = []; // { html, blok }
    const voeg = (lijst) => lijst.map((x, k) => (k && !x.blok && !lijst[k - 1].blok ? '<br>' : '') + x.html).join('');
    for (let i = 0; i < regels.length; i++) {
      const regel = regels[i];
      if (CITAAT.test(regel)) {
        const quote = [];
        while (i < regels.length && CITAAT.test(regels[i])) quote.push(regels[i++].replace(CITAAT, ''));
        i--;
        const taken = sier ? taakRijen(quote, balken) : quote.map(() => null);
        const alle = taken.every(Boolean);
        const binnen = voeg(quote.map((q, k) => ({ html: taken[k] || q, blok: !!taken[k] })));
        uit.push({ html: `<blockquote class="kg-citaat${alle ? ' kg-citaat--taken' : ''}">${binnen}</blockquote>`, blok: true });
        continue;
      }
      const kop = sier ? KOPJE.exec(regel) : null;
      if (kop && isHoofdletters(kop[2])) {
        const namen = Object.values(c.namen && typeof c.namen === 'object' ? c.namen : {}).map((n) => esc(n));
        const html = `${kop[1]}${zinsletters(kop[2], namen)}${kop[3]}`.trim();
        uit.push({ html: `<span class="kg-kopje" role="heading" aria-level="3">${html}</span>`, blok: true });
        continue;
      }
      const tussen = sier ? /^<em>([^<]+)<\/em>$/.exec(regel) : null;
      if (tussen && tussen[1].trim().split(/\s+/).length <= 4 && CITAAT.test(regels[i + 1] || '')) {
        uit.push({ html: `<span class="kg-tussenkop">${tussen[1]}</span>`, blok: true });
        continue;
      }
      uit.push({ html: regel, blok: false });
    }
    t = voeg(uit);

    return t.replace(/\u0001(\d+)\u0002/g, (_, n) => opzij[Number(n)]);
  }

  // ── Wat De Tempel verstuurt ──
  // &, < en > ontsnapt zoals Slack. Wat een lid zelf als <@U…> of <!channel> typt, wordt zo letterlijke tekst.
  // Alleen een mention die het lid uit de lijst koos ({ naam, id }), wordt daarna <@ID>; de langste naam eerst.
  const ID = /^[A-Z0-9]{2,32}$/;
  const slackEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function naarSlack(tekst, mentions) {
    let t = slackEsc(tekst);
    const lijst = (Array.isArray(mentions) ? mentions : [])
      .filter((m) => m && typeof m.naam === 'string' && m.naam && typeof m.id === 'string' && ID.test(m.id))
      .sort((a, b) => b.naam.length - a.naam.length);
    for (const m of lijst) t = t.split(`@${slackEsc(m.naam)}`).join(`<@${m.id}>`);
    return t;
  }

  // Een eigen bericht terug naar wat het lid typte: mentions als @Naam (met hun id), links als het adres, en de
  // entiteiten als tekens. Een onbekend id blijft een mention, met het id als naam.
  function vanSlack(text, namen) {
    const mentions = [];
    const tekst = String(text == null ? '' : text).replace(/<([^<>\n]*)>/g, (heel, inhoud) => {
      const doel = inhoud.split('|')[0];
      if (doel[0] === '@' && ID.test(doel.slice(1))) {
        const id = doel.slice(1);
        const naam = heeft(namen, id) && typeof namen[id] === 'string' && namen[id] ? namen[id] : id;
        if (!mentions.some((m) => m.id === id)) mentions.push({ naam, id });
        return `@${naam}`;
      }
      if (linkUrl(ontEsc(doel))) return doel;
      return heel;
    });
    return { tekst: ontEsc(tekst), mentions };
  }

  // ── Reacties (Het Kanaal) ──
  // Een reactie aan of uit in een kopie van de lijst: Het Kanaal toont hem meteen, vóór de server antwoordt. Een
  // bestaande reactie met hetzelfde teken (thumbsup en +1) telt als dezelfde; naam is wat naar de server gaat.
  function wisselReactie(reacties, naam, aan, ik) {
    const lijst = (Array.isArray(reacties) ? reacties : [])
      .map((r) => ({ ...r, users: Array.isArray(r.users) ? [...r.users] : [] }));
    const teken = emojiTeken(naam);
    let r = lijst.find((x) => x.name === naam) || (teken ? lijst.find((x) => emojiTeken(x.name) === teken) : undefined);
    if (aan) {
      if (!r) { r = { name: naam, count: 0, users: [] }; lijst.push(r); }
      if (!r.users.includes(ik)) { r.users.push(ik); r.count += 1; }
    } else if (r && r.users.includes(ik)) {
      r.users = r.users.filter((u) => u !== ik);
      r.count -= 1;
    }
    return { reacties: lijst.filter((x) => x.count > 0), naam: r ? r.name : naam };
  }

  // Wat het antwoord van api/kanaal/reactie betekent. 'goed': gelukt (already_reacted en no_reaction tellen mee: een
  // ander toestel was eerder). Al het andere draait de reactie terug: 'koppel' (Slack ontbreekt of moet opnieuw: het
  // koppelvel), 'stil' (uitgelogd: de app meldt dat zelf) of 'fout' (melden).
  function reactieUitkomst(a) {
    const code = a && a.data && typeof a.data === 'object' ? a.data.fout : undefined;
    if ((a && a.ok) || code === 'already_reacted' || code === 'no_reaction') return 'goed';
    if (a && a.status === 409 && (code === 'geen_slack' || code === 'opnieuw_koppelen')) return 'koppel';
    if (a && a.status === 401) return 'stil';
    return 'fout';
  }

  // Terugdraaien: alleen als het bericht nog de eigen, voorlopige versie is. Kwam er intussen nieuws van de server
  // (sinds), dan klopt dat al en blijft het staan.
  const terugNaar = (nu, voorlopig, oud) => (nu === voorlopig ? oud : nu);

  return { opmaak, esc, beeldUrl, linkUrl, emojiTeken, emojiHtml, zetTekens, naarSlack, vanSlack,
    wisselReactie, reactieUitkomst, terugNaar, zinsletters };
}));
