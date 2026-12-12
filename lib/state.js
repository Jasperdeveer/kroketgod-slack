// ── State: JSON-bestanden lezen en schrijven ───────────────────────────────────
// Alle spelstaat leeft in losse JSON-bestanden naast index.js. Deze module is bewust vrij van
// projectkennis: geen bestandsnamen, geen schema's — alleen robuust lezen en schrijven.
// Paden worden opgelost t.o.v. de projectmap (de map boven lib/).

const fs = require('fs');
const path = require('path');

// Standaard de projectmap (de map boven lib/). KROKET_STATE_DIR is er voor de tests, die naar een
// tijdelijke map moeten schrijven in plaats van over de echte spelstaat heen — en meteen ook voor
// een verhuizing van de state naar een andere schijf zonder codewijziging.
const PROJECT_DIR = process.env.KROKET_STATE_DIR || path.join(__dirname, '..');

const fileCache = new Map();

// `opties.cache === false`: dit bestand niet in de module-brede cache bewaren (en een oude
// cache-ingang wissen). Voor grote reeksen bestanden, zoals de dagbestanden van het kanaal.
function readJSON(filename, fallback = undefined, opties = {}) {
  const filePath = path.join(PROJECT_DIR, filename);
  const metCache = opties.cache !== false;
  if (!metCache) fileCache.delete(filename);
  try {
    const stat = fs.statSync(filePath);
    const cached = metCache && fileCache.get(filename);
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached.data;
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (metCache) fileCache.set(filename, { mtimeMs: stat.mtimeMs, data });
    return data;
  } catch (err) {
    // `undefined` = geen fallback opgegeven → gooien. Een expliciete `null` is een geldige
    // fallback (bv. loadMissie: "geen actieve missie") en wordt gewoon teruggegeven.
    if (err.code === 'ENOENT' && fallback !== undefined) return fallback;
    // Corrupt JSON (bv. afgekapt bij stroomuitval op de server): bestand veiligstellen en met de
    // fallback door — anders blijft élke read op dit bestand crashen tot iemand handmatig ingrijpt.
    if (err instanceof SyntaxError && fallback !== undefined) {
      try { fs.renameSync(filePath, `${filePath}.corrupt.${Date.now()}`); } catch (_) {}
      console.error(`⚠️ ${filename} corrupt — veiliggesteld als .corrupt-bestand, fallback gebruikt.`);
      return fallback;
    }
    throw err;
  }
}

// `mode` (optioneel, bv. 0o600 voor geheimen): het tmp-bestand krijgt die rechten vóór er iets in
// staat, ook als er al een ruimer tmp-bestand lag. Zonder mode blijft het gedrag ongewijzigd.
function writeJSON(filename, data, mode, opties = {}) {
  const filePath = path.join(PROJECT_DIR, filename);
  const tmpPath  = `${filePath}.tmp`;
  // Atomic write: schrijf naar temp, fsync (anders kan een stroomuitval op de server een leeg
  // bestand achterlaten ondanks de rename), hernoem (rename is atomic op POSIX).
  const fd = mode === undefined ? fs.openSync(tmpPath, 'w') : fs.openSync(tmpPath, 'w', mode);
  try {
    if (mode !== undefined) fs.fchmodSync(fd, mode);
    fs.writeSync(fd, JSON.stringify(data, null, 2));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
  if (opties.cache === false) { fileCache.delete(filename); return; }
  // Cache direct bijwerken zodat de volgende read niet onnodig van disk leest
  try {
    const stat = fs.statSync(filePath);
    fileCache.set(filename, { mtimeMs: stat.mtimeMs, data });
  } catch (_) {}
}

module.exports = { readJSON, writeJSON };
