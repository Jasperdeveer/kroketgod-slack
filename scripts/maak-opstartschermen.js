// Maakt de opstartschermen van De Tempel (app/opstart/<breedte>x<hoogte>.png), één per iPhone-formaat, met resvg
// (al een afhankelijkheid) en het lettertype uit app/fonts. Niets gaat het netwerk op. Opnieuw maken na een nieuw
// icoon of een nieuw iPhone-formaat:
//   node scripts/maak-opstartschermen.js
// Het script schrijft de PNG's en drukt de <link>-regels af voor app/index.html (apple-touch-startup-image).
// De kleuren zijn die van de nachtstand ("frituurvet bij nacht"), zoals background_color in het manifest.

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

const icoon = `data:image/png;base64,${fs.readFileSync(path.join(APP, 'icoon-512.png')).toString('base64')}`;

// In punten getekend en met de dichtheid geschaald: het icoon en de naam staan op elk toestel even groot. Een egale
// achtergrond houdt de bestanden klein (een verloop kost al snel het dubbele).
function svg(b, h) {
  const maat = 136;
  const x = (b - maat) / 2;
  const y = h * 0.44 - maat / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}" viewBox="0 0 ${b} ${h}">
  <rect width="${b}" height="${h}" fill="#120c06"/>
  <image href="${icoon}" x="${x}" y="${y}" width="${maat}" height="${maat}"/>
  <text x="${b / 2}" y="${y + maat + 48}" text-anchor="middle" font-family="DM Serif Display" font-style="italic"
    font-size="36" fill="#f0c060">De Tempel</text>
</svg>`;
}

fs.mkdirSync(path.join(APP, 'opstart'), { recursive: true });
const regels = [];
for (const [b, h, d] of FORMATEN) {
  const naam = `${b * d}x${h * d}.png`;
  const png = new Resvg(svg(b, h), {
    fitTo: { mode: 'width', value: b * d },
    font: { fontFiles: [LETTERTYPE], loadSystemFonts: false, defaultFontFamily: 'DM Serif Display' },
  }).render().asPng();
  fs.writeFileSync(path.join(APP, 'opstart', naam), png);
  console.error(`${naam}: ${Math.round(png.length / 1024)} KB`);
  regels.push(`<link rel="apple-touch-startup-image" href="opstart/${naam}" media="(device-width: ${b}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)">`);
}
console.log(regels.join('\n'));
