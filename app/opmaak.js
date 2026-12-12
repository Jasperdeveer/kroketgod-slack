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

  // ── mrkdwn → HTML ──
  // Stukken die al af zijn (code, links, mentions, emoji) gaan als plaatsaanduiding \u0001N\u0002 opzij, zodat de
  // opmaakregels er niet in kunnen knoeien. ctx: { namen: id → naam, emoji: naam → URL, ik: userId, tekens }.
  function opmaak(text, ctx) {
    const c = ctx || {};
    const opzij = [];
    const zet = (html) => `\u0001${opzij.push(html) - 1}\u0002`;
    let t = String(text == null ? '' : text).replace(/[\u0001\u0002]/g, '');

    t = t.replace(/```([\s\S]*?)```/g, (_, code) => zet(`<pre class="kg-code"><code>${esc(ontEsc(code.replace(/^\n/, '')))}</code></pre>`));
    t = t.replace(/`([^`\n]+)`/g, (_, code) => zet(`<code>${esc(ontEsc(code))}</code>`));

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

    // Citaten (een regel die met > begint, na het escapen &gt;) en regeleinden.
    const regels = t.split('\n');
    const uit = [];
    for (let i = 0; i < regels.length; i++) {
      if (/^&gt; ?/.test(regels[i])) {
        const quote = [];
        while (i < regels.length && /^&gt; ?/.test(regels[i])) quote.push(regels[i++].replace(/^&gt; ?/, ''));
        i--;
        uit.push(`<blockquote class="kg-citaat">${quote.join('<br>')}</blockquote>`);
      } else uit.push(regels[i]);
    }
    t = uit.join('\n').replace(/(<\/blockquote>)\n/g, '$1').replace(/\n(<blockquote)/g, '$1').replace(/\n/g, '<br>');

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
    wisselReactie, reactieUitkomst, terugNaar };
}));
