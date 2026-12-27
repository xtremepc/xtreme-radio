const fs = require('node:fs');
const path = require('node:path');

const MAX_RECENTS = 30;

const DEFAULTS = {
  volume: 0.7,
  lastStation: null,
  favorites: [],
  recents: [],
  language: null,
  lastUpdateCheck: 0,
};

const isStation = (s) => s !== null && typeof s === 'object' && typeof s.id === 'string';

// Porta la stazione in cima, senza doppioni per id, massimo 30.
function pushRecent(recents, station) {
  return [station, ...recents.filter((s) => s.id !== station.id)].slice(0, MAX_RECENTS);
}

function clampVolume(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULTS.volume;
}

// Rende valide le preferenze: scarta i campi di tipo sbagliato.
function sanitize(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    volume: clampVolume(p.volume ?? DEFAULTS.volume),
    lastStation: isStation(p.lastStation) ? p.lastStation : null,
    favorites: Array.isArray(p.favorites) ? p.favorites.filter(isStation) : [],
    recents: Array.isArray(p.recents) ? p.recents.filter(isStation).slice(0, MAX_RECENTS) : [],
    language: p.language === 'it' || p.language === 'en' ? p.language : null,
    lastUpdateCheck: Number.isFinite(p.lastUpdateCheck) ? p.lastUpdateCheck : 0,
  };
}

function load(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    return sanitize(null);
  }
  try {
    return sanitize(JSON.parse(text));
  } catch {
    try { fs.writeFileSync(`${filePath}.bak`, text); } catch { /* copia best effort */ }
    return sanitize(null);
  }
}

// Scrittura atomica: file temporaneo + rename.
function save(filePath, prefs) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(prefs, null, 2));
  fs.renameSync(tmp, filePath);
}

function createStore(filePath) {
  let prefs = load(filePath);
  return {
    get: () => structuredClone(prefs),
    set(patch) {
      prefs = sanitize({ ...prefs, ...patch });
      save(filePath, prefs);
      return structuredClone(prefs);
    },
  };
}

module.exports = { createStore, pushRecent, DEFAULTS, MAX_RECENTS };
