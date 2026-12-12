// Proef: de bot in stand 'app' (zonder Slack) op deze machine, om in de browser te bekijken.
// Draait via het rooktest-harnas: een tijdelijke statemap met de verzonnen seedleden (UA..UF), geen
// netwerk naar Slack of een LLM, nep-crons. Het proces blijft draaien tot Ctrl-C of kill.
//   node scripts/appmodus-proef.js
//   - de app:      http://localhost:3099/?lid=UA  (maakt een sessie voor dat lid en stuurt door naar :3002/app/)
//   - dashboard:   http://localhost:3001/dashboard (token: nep)
// De hulpserver op 3099 bestaat alleen hier, nooit in productiecode.
'use strict';

const http = require('http');
const path = require('path');

const APP = 'http://localhost:3002';
const HULP_POORT = 3099;

// Wat de bot logt, ook bewaren: de proef stopt als de bot niet in stand 'app' draait.
const regels = [];
const echteLog = console.log;
console.log = (...a) => { regels.push(a.join(' ')); echteLog(...a); };

require('./rooktest/harnas.js')(async (h) => {
  if (!regels.some((r) => r.includes('Stand: app, zonder Slack'))) {
    console.error('✖ De bot draait niet in stand app (de log mist "Stand: app, zonder Slack").');
    process.exit(1);
  }
  h.index.saveInstellingen({ appToegang: 'iedereen' });
  const appSessies = require(path.join(__dirname, '..', 'lib', 'appsessies.js'));
  const leden = h.lees('members.json');

  // GET /?lid=UA: een verse sessie voor dat seedlid als cookie, en door naar de app.
  const hulp = http.createServer((req, res) => {
    const lid = new URL(req.url, 'http://localhost').searchParams.get('lid');
    if (req.method !== 'GET' || !Object.hasOwn(leden, lid || '')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Onbekend lid. Kies een van: ${Object.keys(leden).join(', ')} (bv. /?lid=UA)\n`);
      return;
    }
    const { sessie } = appSessies.maakSessie(lid);
    res.writeHead(302, {
      'Set-Cookie': `kg_sessie=${sessie}; HttpOnly; SameSite=Lax; Path=/; Max-Age=7776000`,
      Location: `${APP}/app/`,
      'Cache-Control': 'no-store',
    });
    res.end();
  });
  hulp.on('error', (err) => { console.error(`✖ Hulpserver op ${HULP_POORT}:`, err.message); process.exit(1); });
  hulp.listen(HULP_POORT, '127.0.0.1', () => {
    console.log(`🔑 Proef klaar. App: http://localhost:${HULP_POORT}/?lid=UA · dashboard: http://localhost:3001/dashboard (token: nep) · stoppen: Ctrl-C`);
  });
}, { stand: 'app', open: true, env: { APP_BASIS_URL: APP } });
