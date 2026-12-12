// Testhulp: een nep-Slack op 127.0.0.1 voor een echte WebClient (`new WebClient(token, { slackApiUrl: nep.url })`).
// Elke aanroep komt in `aanroepen` als { methode, args, token }; ook de upload van files.uploadV2 (methode 'upload').
// Het antwoord per methode stel je in met zet(methode, object | (args) => object), anders { ok: true }.
// files.getUploadURLExternal en files.completeUploadExternal werken vanzelf, zodat files.uploadV2 slaagt.
// metHttp(antwoord, { status, headers }) geeft een antwoord een eigen HTTP-status en headers, bv. een 429 met
// Retry-After of de x-oauth-scopes die de WebClient in response_metadata.scopes zet.

'use strict';

const http = require('node:http');

const HTTP = Symbol('http');
const metHttp = (antwoord, { status = 200, headers = {} } = {}) => ({ ...antwoord, [HTTP]: { status, headers } });

function leesArgs(tekst) {
  const args = {};
  for (const [k, v] of new URLSearchParams(tekst)) {
    try { args[k] = /^[[{]/.test(v) ? JSON.parse(v) : v; } catch (_) { args[k] = v; }
  }
  return args;
}

async function startNepSlack() {
  const aanroepen = [];
  const antwoorden = new Map();
  let bestanden = 0;
  let basis;

  const standaard = (methode, args) => {
    if (methode === 'files.getUploadURLExternal') {
      const id = `FNEP${++bestanden}`;
      return { ok: true, upload_url: `${basis}/upload/${id}`, file_id: id };
    }
    if (methode === 'files.completeUploadExternal') {
      return { ok: true, files: (args.files || []).map((f) => ({ id: f.id, title: f.title })) };
    }
    return { ok: true };
  };

  const server = http.createServer((req, res) => {
    const delen = [];
    req.on('data', (d) => delen.push(d));
    req.on('end', () => {
      const token = (req.headers.authorization || '').replace(/^Bearer /, '') || null;
      if (req.url.startsWith('/upload/')) {
        aanroepen.push({ methode: 'upload', args: {}, token });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
        return;
      }
      const methode = req.url.replace(/^\/api\//, '').split('?')[0];
      const args = leesArgs(Buffer.concat(delen).toString('utf8'));
      aanroepen.push({ methode, args, token });
      const a = antwoorden.has(methode) ? antwoorden.get(methode) : standaard(methode, args);
      const uit = typeof a === 'function' ? a(args) : a;
      const { status = 200, headers = {} } = uit?.[HTTP] || {};
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(uit));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  basis = `http://127.0.0.1:${server.address().port}`;

  return {
    url: `${basis}/api/`,
    aanroepen,
    zet(methode, antwoord) { antwoorden.set(methode, antwoord); },
    tel: (methode) => aanroepen.filter((a) => a.methode === methode).length,
    stop: () => new Promise((r) => server.close(r)),
  };
}

module.exports = { startNepSlack, metHttp };
