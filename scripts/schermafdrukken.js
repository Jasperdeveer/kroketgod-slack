// Schermafdrukken van De Tempel en het dashboard als echte PNG-bestanden, met de lokaal geïnstalleerde Google Chrome
// (headless) via het Chrome DevTools Protocol. Er wordt niets gedownload of geïnstalleerd: Node 22+ heeft een
// globale WebSocket en fetch.
//
//   node scripts/schermafdrukken.js <draaiboek.json> <uitmap> [--profiel <map>]
//
// Het draaiboek staat niet in git: het bevat de proefsessie (zie scripts/appmodus-proef.js). Vorm:
//   {
//     "cookies": [{ "name": "kg_sessie", "value": "…", "url": "http://localhost:3002/" }],
//     "opnames": [{
//       "naam": "01-kanaal-iphone-licht",        // wordt <uitmap>/<naam>.png
//       "url": "http://localhost:3002/app/",
//       "toestel": "iphone",                      // iphone (390×844, dpr 3) | smal (320×640, dpr 2) | android (412×915, dpr 2.625) | desktop (1280×900, dpr 2)
//       "schema": "licht",                        // licht | donker (prefers-color-scheme)
//       "zonderCookies": false,                   // true: deze opname zonder de cookies (bv. de uitnodiging)
//       "opslag": { "sleutel": "waarde" },        // localStorage, gezet vóór de scripts van de pagina draaien
//       "stappen": [                              // na het laden, in volgorde
//         { "wachtOp": ".kanaal .bericht" },      //   wacht tot dit element er is (standaard hoogstens 10 s)
//         { "klik": "[data-tab=heiligdom]" },     //   klik op het eerste element dat past
//         { "js": "document.body.dataset.x = 1" },//   een stukje JavaScript (mag een promise geven)
//         { "wacht": 500 }                        //   even wachten
//       ],
//       "element": "section:has(#r-stand)",       // optioneel: alleen dit element (anders het scherm)
//       "rust": 800                               // ms na het laden en na de stappen (standaard 800)
//     }]
//   }
//
// Zonder --profiel komt het Chrome-profiel in een tijdelijke map. Een profielmap die het script zelf aanmaakt, gaat
// na afloop weg. Chrome wordt altijd gesloten, ook bij een fout. CHROME=<pad> kiest een andere Chrome.
'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const TOESTELLEN = {
  iphone: {
    width: 390, height: 844, deviceScaleFactor: 3, mobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  },
  smal: { // het smalste scherm dat we steunen (iPhone SE van de eerste generatie)
    width: 320, height: 640, deviceScaleFactor: 2, mobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  },
  android: {
    width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  },
  desktop: { width: 1280, height: 900, deviceScaleFactor: 2, mobile: false, userAgent: null },
};
const SCHEMA = { licht: 'light', donker: 'dark' };

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

function vrijePoort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

// Een CDP-verbinding in "flat" modus: commando's voor een pagina gaan met hun sessionId over de browserverbinding.
function verbind(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const wachtend = new Map();
  const luisteraars = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wachtend.has(m.id)) {
      const { resolve, reject, methode } = wachtend.get(m.id);
      wachtend.delete(m.id);
      if (m.error) reject(new Error(`${methode}: ${m.error.message}`));
      else resolve(m.result);
    } else if (m.method) {
      for (const l of luisteraars.splice(0)) if (!l(m)) luisteraars.push(l);
    }
  });
  const open = new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  return {
    open,
    stuur(methode, params = {}, sessionId) {
      const nr = ++id;
      return new Promise((resolve, reject) => {
        wachtend.set(nr, { resolve, reject, methode });
        ws.send(JSON.stringify({ id: nr, method: methode, params, ...(sessionId && { sessionId }) }));
      });
    },
    // Wacht op een gebeurtenis (methode, en eventueel van deze sessie), hoogstens `ms`.
    gebeurtenis(methode, sessionId, ms = 20_000) {
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`geen ${methode} binnen ${ms} ms`)), ms);
        luisteraars.push((m) => {
          if (m.method !== methode || (sessionId && m.sessionId !== sessionId)) return false;
          clearTimeout(t);
          resolve(m.params);
          return true;
        });
      });
    },
    sluit() { try { ws.close(); } catch { /* al dicht */ } },
  };
}

async function startChrome(profiel) {
  const poort = await vrijePoort();
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${poort}`, `--user-data-dir=${profiel}`, '--no-first-run',
    '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-extensions', 'about:blank',
  ], { stdio: 'ignore' });
  const weg = new Promise((r) => chrome.once('exit', r));
  for (let i = 0; i < 100; i++) {
    try {
      const v = await (await fetch(`http://127.0.0.1:${poort}/json/version`)).json();
      return { chrome, weg, ws: v.webSocketDebuggerUrl };
    } catch { await wacht(100); }
  }
  chrome.kill();
  throw new Error('Chrome start niet (geen DevTools-poort)');
}

async function evalueer(cdp, sessie, expressie) {
  const r = await cdp.stuur('Runtime.evaluate', { expression: expressie, awaitPromise: true, returnByValue: true }, sessie);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

async function wachtOpElement(cdp, sessie, selector, ms = 10_000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await evalueer(cdp, sessie, `!!document.querySelector(${JSON.stringify(selector)})`)) return;
    await wacht(150);
  }
  throw new Error(`element ${selector} niet gevonden binnen ${ms} ms`);
}

async function opname(cdp, sessie, o, cookies, uitmap) {
  const toestel = TOESTELLEN[o.toestel || 'iphone'];
  if (!toestel) throw new Error(`onbekend toestel: ${o.toestel}`);
  const schema = SCHEMA[o.schema || 'licht'];
  if (!schema) throw new Error(`onbekend schema: ${o.schema}`);

  await cdp.stuur('Emulation.setDeviceMetricsOverride', {
    width: toestel.width, height: toestel.height, deviceScaleFactor: toestel.deviceScaleFactor, mobile: toestel.mobile,
  }, sessie);
  await cdp.stuur('Emulation.setTouchEmulationEnabled', { enabled: toestel.mobile, maxTouchPoints: toestel.mobile ? 5 : 1 }, sessie);
  if (toestel.userAgent) await cdp.stuur('Emulation.setUserAgentOverride', { userAgent: toestel.userAgent }, sessie);
  await cdp.stuur('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: schema }] }, sessie);

  // Eerst naar een lege pagina: dezelfde URL nog eens openen (alleen een andere #) laadt anders niet opnieuw.
  const leeg = cdp.gebeurtenis('Page.loadEventFired', sessie);
  await cdp.stuur('Page.navigate', { url: 'about:blank' }, sessie);
  await leeg;

  await cdp.stuur('Network.clearBrowserCookies', {}, sessie);
  if (!o.zonderCookies) for (const c of cookies) await cdp.stuur('Network.setCookie', c, sessie);

  let script = null;
  if (o.opslag) {
    const bron = `try { for (const [k, v] of Object.entries(${JSON.stringify(o.opslag)})) localStorage.setItem(k, v); } catch (_) {}`;
    script = (await cdp.stuur('Page.addScriptToEvaluateOnNewDocument', { source: bron }, sessie)).identifier;
  }
  const geladen = cdp.gebeurtenis('Page.loadEventFired', sessie);
  const nav = await cdp.stuur('Page.navigate', { url: o.url }, sessie);
  if (nav.errorText) throw new Error(`${o.url}: ${nav.errorText}`);
  await geladen;
  if (script) await cdp.stuur('Page.removeScriptToEvaluateOnNewDocument', { identifier: script }, sessie);
  await wacht(o.rust ?? 800);

  for (const stap of o.stappen || []) {
    if (stap.wachtOp) await wachtOpElement(cdp, sessie, stap.wachtOp, stap.max);
    if (stap.klik) {
      await wachtOpElement(cdp, sessie, stap.klik, stap.max);
      await evalueer(cdp, sessie, `document.querySelector(${JSON.stringify(stap.klik)}).click()`);
    }
    if (stap.js) await evalueer(cdp, sessie, stap.js);
    await wacht(stap.wacht ?? 300);
  }
  await wacht(o.rust ?? 800);

  let clip;
  if (o.element) {
    await wachtOpElement(cdp, sessie, o.element);
    const r = await evalueer(cdp, sessie, `(() => { const e = document.querySelector(${JSON.stringify(o.element)}); e.scrollIntoView({ block: 'start' });
      const b = e.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }; })()`);
    await wacht(300);
    clip = { ...r, scale: 1 };
  }
  const { data } = await cdp.stuur('Page.captureScreenshot', { format: 'png', ...(clip && { clip, captureBeyondViewport: true }) }, sessie);
  const bestand = path.join(uitmap, `${o.naam}.png`);
  fs.writeFileSync(bestand, Buffer.from(data, 'base64'));
  return bestand;
}

async function main() {
  const args = process.argv.slice(2);
  const p = args.indexOf('--profiel');
  const gekozenProfiel = p >= 0 ? args.splice(p, 2)[1] : null;
  const [draaiboekPad, uitmap] = args;
  if (!draaiboekPad || !uitmap) {
    console.error('Gebruik: node scripts/schermafdrukken.js <draaiboek.json> <uitmap> [--profiel <map>]');
    process.exit(2);
  }
  const draaiboek = JSON.parse(fs.readFileSync(draaiboekPad, 'utf8'));
  fs.mkdirSync(uitmap, { recursive: true });
  const zelfGemaakt = !gekozenProfiel || !fs.existsSync(gekozenProfiel);
  const profiel = gekozenProfiel || fs.mkdtempSync(path.join(os.tmpdir(), 'schermafdrukken-'));
  fs.mkdirSync(profiel, { recursive: true });

  let gestart;
  try { gestart = await startChrome(profiel); }
  catch (err) { if (zelfGemaakt) fs.rmSync(profiel, { recursive: true, force: true }); throw err; }
  const { chrome, weg, ws } = gestart;
  const cdp = verbind(ws);
  let fouten = 0;
  try {
    await cdp.open;
    const { targetId } = await cdp.stuur('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.stuur('Target.attachToTarget', { targetId, flatten: true });
    await cdp.stuur('Page.enable', {}, sessionId);
    await cdp.stuur('Network.enable', {}, sessionId);
    await cdp.stuur('Runtime.enable', {}, sessionId);
    // De service worker van De Tempel zou een oudere schil kunnen tonen; de opnames willen wat de server nu geeft.
    await cdp.stuur('Network.setBypassServiceWorker', { bypass: true }, sessionId);
    for (const o of draaiboek.opnames || []) {
      try { console.log(`✔ ${await opname(cdp, sessionId, o, draaiboek.cookies || [], uitmap)}`); }
      catch (err) { fouten += 1; console.error(`✖ ${o.naam}: ${err.message}`); }
    }
  } finally {
    await cdp.stuur('Browser.close').catch(() => {});
    cdp.sluit();
    await Promise.race([weg, wacht(5000)]);
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
    if (zelfGemaakt) fs.rmSync(profiel, { recursive: true, force: true });
  }
  process.exitCode = fouten ? 1 : 0;
}

main().catch((err) => { console.error('✖', err.message); process.exitCode = 1; });
