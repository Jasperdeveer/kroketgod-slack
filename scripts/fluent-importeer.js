#!/usr/bin/env node
// ── Eenmalige (herhaalbare) import van Microsoft Fluent Emoji (plat, MIT) ────
//
// Gebruik: node scripts/fluent-importeer.js <bronmap>
// De bronmap is een kloon van github.com/microsoft/fluentui-emoji met een map `assets/`. Per emoji
// staat daar `assets/<Naam>/metadata.json` en de platte SVG in `Flat/*.svg` (of `Default/Flat/*.svg`
// bij emoji met huidtinten). Het script schrijft `assets/fluent/<sleutel>.svg` en `index.json`.
// De bron is onvertrouwde data: alleen lezen, niets eruit uitvoeren. Een SVG met script, plaatjes,
// foreignObject, externe verwijzingen of on…-attributen wordt geweigerd (exit 1).

'use strict';

const fs = require('fs');
const path = require('path');

const ONVEILIG = [
  /<\s*script/i,
  /<\s*image/i,
  /<\s*foreignObject/i,
  /href\s*=\s*["']\s*(?:https?:|\/\/|data:|javascript:)/i,
  /url\(\s*["']?\s*(?:https?:|\/\/|data:)/i,
  /<\s*!ENTITY/i,
  /\son[a-z]+\s*=/i,
];

function onveiligPatroon(svg) {
  for (const re of ONVEILIG) if (re.test(svg)) return String(re);
  return null;
}

// "1f468 200d 1f4bc" -> "1f468-200d-1f4bc"; zonder fe0f en huidtint (1f3fb-1f3ff).
function sleutelUitUnicode(unicode) {
  return String(unicode).toLowerCase().split(/\s+/).filter(Boolean)
    .filter((h) => h !== 'fe0f' && !(h >= '1f3fb' && h <= '1f3ff'))
    .join('-');
}

function vindSvg(map) {
  for (const sub of ['Flat', path.join('Default', 'Flat')]) {
    const dir = path.join(map, sub);
    if (!fs.existsSync(dir)) continue;
    const bestand = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()[0];
    if (bestand) return path.join(dir, bestand);
  }
  return null;
}

function importeer(bron, doel) {
  const assets = path.join(bron, 'assets');
  const index = {};
  const overgeslagen = [];
  for (const naam of fs.readdirSync(assets).sort()) {
    const map = path.join(assets, naam);
    const metaPad = path.join(map, 'metadata.json');
    if (!fs.existsSync(metaPad)) { overgeslagen.push([naam, 'geen metadata']); continue; }
    const meta = JSON.parse(fs.readFileSync(metaPad, 'utf8'));
    const svgPad = vindSvg(map);
    if (!svgPad) { overgeslagen.push([naam, 'geen platte svg']); continue; }
    const sleutel = sleutelUitUnicode(meta.unicode);
    if (!/^[0-9a-f]+(-[0-9a-f]+)*$/.test(sleutel)) { overgeslagen.push([naam, 'ongeldige sleutel']); continue; }
    if (index[sleutel]) { overgeslagen.push([naam, `dubbele sleutel ${sleutel}`]); continue; }
    const svg = fs.readFileSync(svgPad, 'utf8');
    const slecht = onveiligPatroon(svg);
    if (slecht) throw new Error(`Onveilige SVG geweigerd: ${naam} (${slecht})`);
    fs.writeFileSync(path.join(doel, `${sleutel}.svg`), svg);
    index[sleutel] = { naam: String(meta.cldr || naam), groep: String(meta.group || '') };
  }
  const gesorteerd = Object.fromEntries(Object.entries(index).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(path.join(doel, 'index.json'), JSON.stringify(gesorteerd, null, 0) + '\n');
  return { aantal: Object.keys(index).length, overgeslagen };
}

module.exports = { onveiligPatroon, sleutelUitUnicode, importeer };

if (require.main === module) {
  const bron = process.argv[2];
  if (!bron || !fs.existsSync(path.join(bron, 'assets'))) {
    console.error('Gebruik: node scripts/fluent-importeer.js <bronmap met assets/>');
    process.exit(1);
  }
  const doel = path.join(__dirname, '..', 'assets', 'fluent');
  fs.mkdirSync(doel, { recursive: true });
  try {
    const { aantal, overgeslagen } = importeer(bron, doel);
    const lic = path.join(bron, 'LICENSE');
    if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(doel, 'LICENSE'));
    console.log(`${aantal} figuren geschreven, ${overgeslagen.length} overgeslagen`);
    for (const [n, r] of overgeslagen) console.log(`  overgeslagen: ${n} (${r})`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
