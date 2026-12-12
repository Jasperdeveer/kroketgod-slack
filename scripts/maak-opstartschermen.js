// Maakt de opstartschermen van De Tempel (app/opstart/<breedte>x<hoogte>.png voor de nachtstand en
// <breedte>x<hoogte>-licht.png voor de dagstand), één paar per iPhone-formaat, en de twee ondoorzichtige iconen:
// app/icoon-apple-180.png (het beginscherm van de iPhone) en app/icoon-maskable-512.png (manifest, purpose maskable).
// Met resvg (al een afhankelijkheid), het lettertype uit app/fonts en app/icoon-512.png. Niets gaat het netwerk op.
// Opnieuw maken na een nieuw icoon of een nieuw iPhone-formaat:
//   node scripts/maak-opstartschermen.js
// Het script schrijft de PNG's en drukt de <link>-regels af voor app/index.html (apple-touch-startup-image).
// De kleuren zijn die van app/app.css: "frituurvet bij nacht" (zoals background_color in het manifest) en het perkament
// van de dagstand.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');

const APP = path.join(__dirname, '..', 'app');
const LETTERTYPE = path.join(APP, 'fonts', 'DMSerifDisplay-Italic.ttf');

// [breedte, hoogte] in punten en de pixeldichtheid, staand.
const FORMATEN = [
  [440, 956, 3], // iPhone 16 Pro Max, 17 Pro Max
  [402, 874, 3], // iPhone 16 Pro, 17, 17 Pro
  [420, 912, 3], // iPhone Air
  [430, 932, 3], // iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // iPhone 12 Pro Max, 13 Pro Max, 14 Plus
  [390, 844, 3], // iPhone 12, 12 Pro, 13, 13 Pro, 14
  [375, 812, 3], // iPhone X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 2], // iPhone XR, 11
];

// De twee standen, met de kleuren van --bg en --titel uit app/app.css.
const STANDEN = [
  { achtervoegsel: '', schema: 'dark', achtergrond: '#120c06', titel: '#f0c060' },
  { achtervoegsel: '-licht', schema: 'light', achtergrond: '#f3e9d2', titel: '#3a210b' },
];

const ICOON_PNG = fs.readFileSync(path.join(APP, 'icoon-512.png'));
const icoon = `data:image/png;base64,${ICOON_PNG.toString('base64')}`;
const OPTIES = { font: { fontFiles: [LETTERTYPE], loadSystemFonts: false, defaultFontFamily: 'DM Serif Display' } };

// In punten getekend en met de dichtheid geschaald: het icoon en de naam staan op elk toestel even groot. Een egale
// achtergrond houdt de bestanden klein (een verloop kost al snel het dubbele).
function opstartSvg(b, h, stand) {
  const maat = 136;
  const x = (b - maat) / 2;
  const y = h * 0.44 - maat / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}" viewBox="0 0 ${b} ${h}">
  <rect width="${b}" height="${h}" fill="${stand.achtergrond}"/>
  <image href="${icoon}" x="${x}" y="${y}" width="${maat}" height="${maat}"/>
  <text x="${b / 2}" y="${y + maat + 48}" text-anchor="middle" font-family="DM Serif Display" font-style="italic"
    font-size="36" fill="${stand.titel}">De Tempel</text>
</svg>`;
}

// ── De ondoorzichtige iconen ──
// icoon-512.png is een uitsnede (doorzichtig om de figuur). iOS vult doorzichtig op het beginscherm zwart en een
// maskable icoon moet tot in de hoeken gevuld zijn: dus de nachtkleur met de gouden gloed van het inlogscherm
// (.poort-icoon in app/app.css) erachter. Het hoofd (rond y = 180 in icoon-512.png) komt in het midden; op schaal 0.86
// blijven hoofd en geheven handen binnen de veilige cirkel van een maskable icoon (straal 40%), en loopt het gewaad
// door tot onder de rand. De iPhone rondt de hoeken veel minder af, dus hetzelfde beeld werkt daar ook.
const SCHAAL = 0.86;
const HOOFD = { x: 255, y: 180 };
const ox = 256 - SCHAAL * HOOFD.x;
const oy = 256 - SCHAAL * HOOFD.y;
const icoonSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><radialGradient id="gloed" cx="256" cy="256" r="300" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#f0aa3c" stop-opacity="0.45"/><stop offset="0.68" stop-color="#f0aa3c" stop-opacity="0"/>
  </radialGradient></defs>
  <rect width="512" height="512" fill="#120c06"/>
  <rect width="512" height="512" fill="url(#gloed)"/>
  <image href="${icoon}" x="${ox}" y="${oy}" width="${512 * SCHAAL}" height="${512 * SCHAAL}"/>
</svg>`;

// Controle: alles van de figuur boven de schouders (y < 260 in icoon-512.png) ligt binnen de veilige cirkel.
function binnenVeiligeCirkel() {
  const px = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><image href="${icoon}" width="512" height="512"/></svg>`).render().pixels;
  let verst = 0;
  for (let y = 0; y < 260; y++) {
    for (let x = 0; x < 512; x++) {
      if (px[(y * 512 + x) * 4 + 3] > 40) verst = Math.max(verst, Math.hypot(ox + SCHAAL * x - 256, oy + SCHAAL * y - 256));
    }
  }
  if (verst > 0.4 * 512) throw new Error(`De figuur steekt buiten de veilige cirkel (${verst.toFixed(1)} px van het midden).`);
}

binnenVeiligeCirkel();
for (const [naam, maat] of [['icoon-maskable-512.png', 512], ['icoon-apple-180.png', 180]]) {
  const png = new Resvg(icoonSvg(), { ...OPTIES, fitTo: { mode: 'width', value: maat } }).render().asPng();
  fs.writeFileSync(path.join(APP, naam), png);
  console.error(`${naam}: ${Math.round(png.length / 1024)} KB`);
}

fs.mkdirSync(path.join(APP, 'opstart'), { recursive: true });
const regels = [];
for (const [b, h, d] of FORMATEN) {
  for (const stand of STANDEN) {
    const naam = `${b * d}x${h * d}${stand.achtervoegsel}.png`;
    const png = new Resvg(opstartSvg(b, h, stand), { ...OPTIES, fitTo: { mode: 'width', value: b * d } }).render().asPng();
    fs.writeFileSync(path.join(APP, 'opstart', naam), png);
    console.error(`${naam}: ${Math.round(png.length / 1024)} KB`);
    regels.push(`<link rel="apple-touch-startup-image" href="opstart/${naam}" media="(device-width: ${b}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait) and (prefers-color-scheme: ${stand.schema})">`);
  }
}
console.log(regels.join('\n'));
