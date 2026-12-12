// Tests voor compose.yml: de Cloudflare Tunnel naar De Tempel (spec §13). Tekstcontroles, zonder YAML-dependency.
// Run: `npm test`.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const TEKST = fs.readFileSync(path.join(__dirname, '..', 'compose.yml'), 'utf8');
// Zonder commentaar: een regel die met # begint, of wat na ' #' staat.
const ZONDER_COMMENTAAR = TEKST.split('\n').map((r) => r.replace(/(^|\s)#.*$/, '')).join('\n');

// De regels van één service: van `  <naam>:` tot de volgende service (twee spaties inspringen) of het eind.
function service(naam) {
  const regels = ZONDER_COMMENTAAR.split('\n');
  const start = regels.findIndex((r) => r === `  ${naam}:`);
  assert.ok(start >= 0, `service ${naam} bestaat`);
  const eind = regels.findIndex((r, i) => i > start && /^ {2}\S/.test(r));
  return regels.slice(start + 1, eind < 0 ? undefined : eind).filter((r) => r.trim());
}
const sleutel = (regels, k) => regels.find((r) => r.trim().startsWith(`${k}:`))?.trim().slice(k.length + 1).trim();

test('cloudflared: een vaste image-tag, het profiel tempel, en de vaste instellingen', () => {
  const s = service('cloudflared');
  const image = sleutel(s, 'image');
  assert.match(image, /^cloudflare\/cloudflared:\d{4}\.\d{1,2}\.\d+$/, 'een vaste versie');
  assert.doesNotMatch(image, /latest/);
  assert.match(sleutel(s, 'profiles'), /^\[\s*"tempel"\s*\]$/);
  assert.equal(sleutel(s, 'container_name'), 'kroketgod-tunnel');
  assert.equal(sleutel(s, 'restart'), 'unless-stopped');
  assert.equal(sleutel(s, 'command'), 'tunnel --no-autoupdate run');
  assert.equal(sleutel(s, 'mem_limit'), '128m');
  assert.equal(sleutel(s, 'logging'), '*logging');
  assert.ok(s.some((r) => r.trim() === '- TUNNEL_TOKEN=${TUNNEL_TOKEN:-}'), 'TUNNEL_TOKEN uit de omgeving');
  // Over het compose-netwerk naar http://kroketgod:3002: geen eigen poorten, en beide op het standaardnetwerk.
  for (const k of ['ports', 'expose', 'network_mode', 'networks']) assert.equal(sleutel(s, k), undefined, `cloudflared zonder ${k}`);
  for (const k of ['network_mode', 'networks']) assert.equal(sleutel(service('kroketgod'), k), undefined, `kroketgod zonder ${k}`);
});

test('TUNNEL_TOKEN komt alleen als ${TUNNEL_TOKEN} uit de omgeving, nooit met een letterlijke waarde', () => {
  const waarden = [...TEKST.matchAll(/TUNNEL_TOKEN\s*[:=]\s*(\S*)/g)].map((m) => m[1]); // ook in het commentaar
  assert.ok(waarden.length >= 1);
  for (const w of waarden) assert.match(w, /^"?\$\{TUNNEL_TOKEN(:-)?\}"?$/, w);
  assert.equal((ZONDER_COMMENTAAR.match(/TUNNEL_TOKEN/g) || []).length, waarden.length * 2, 'geen losse TUNNEL_TOKEN elders');
  // Ook niet in het commentaar: een tunneltoken is base64 van JSON (begint met eyJ).
  assert.doesNotMatch(TEKST, /eyJ[A-Za-z0-9_-]{20,}/);
});

test('poort 3002 staat op de host alleen aan 127.0.0.1', () => {
  assert.match(ZONDER_COMMENTAAR, /- "127\.0\.0\.1:3002:3002"/);
  assert.doesNotMatch(ZONDER_COMMENTAAR.replaceAll('127.0.0.1:3002:3002', ''), /3002/, '3002 nergens zonder 127.0.0.1: ervoor');
});

test('het commentaar noemt de tunnel en het profiel, en niet meer Tailscale Funnel', () => {
  assert.doesNotMatch(TEKST, /Funnel/i);
  const kop = TEKST.slice(0, TEKST.indexOf('x-logging'));
  assert.match(kop, /Cloudflare Tunnel/);
  assert.match(kop, /tempel/);
  assert.match(TEKST, /http:\/\/kroketgod:3002/, 'de service-URL voor het Cloudflare-dashboard');
});
