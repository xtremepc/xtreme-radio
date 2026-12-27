// Radio italiane curate: file incluso, cache locale e aggiornamento remoto.
const fs = require('node:fs');
const path = require('node:path');
const { colorFor } = require('./radiobrowser');

const REMOTE_URL = 'https://www.xtremepc.it/radio/italiane.json';
const TIMEOUT_MS = 5000;

const isHttpUrl = (u) => {
  try {
    return ['http:', 'https:'].includes(new URL(u).protocol);
  } catch {
    return false;
  }
};

function validStation(s) {
  return !!s && typeof s === 'object'
    && typeof s.id === 'string' && s.id
    && typeof s.name === 'string' && s.name
    && Array.isArray(s.streams) && s.streams.length > 0
    && s.streams.every((u) => typeof u === 'string' && isHttpUrl(u))
    && typeof s.rbUuid === 'string'
    && (s.genre === undefined || (s.genre && typeof s.genre === 'object'));
}

function validateItalian(json) {
  return !!json && typeof json === 'object'
    && typeof json.revision === 'number' && Number.isFinite(json.revision)
    && Array.isArray(json.stations) && json.stations.length > 0
    && json.stations.every(validStation);
}

function readJson(file) {
  try {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    return validateItalian(json) ? json : null;
  } catch {
    return null;
  }
}

async function fetchRemote(remoteUrl, doFetch) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await doFetch(remoteUrl, { signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    return validateItalian(json) ? json : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function saveCache(cachePath, json) {
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(json));
    fs.renameSync(tmp, cachePath);
  } catch { /* la cache è facoltativa */ }
}

function toStation(s, lang) {
  const genre = s.genre || {};
  return {
    id: `it:${s.id}`,
    name: s.name,
    city: s.city || '',
    country: lang === 'it' ? 'Italia' : 'Italy',
    countryCode: 'IT',
    genre: String(genre[lang] || genre.it || genre.en || ''),
    color: typeof s.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(s.color) ? s.color : colorFor(s.name),
    streams: [...s.streams],
    favicon: '',
    rbUuid: s.rbUuid,
    source: 'it',
  };
}

// offline (XR_OFFLINE=1, test di fumo): solo il file incluso, senza rete né cache.
async function loadItalian({
  bundledPath, cachePath, remoteUrl = REMOTE_URL, fetch: doFetch = globalThis.fetch, locale = 'it', offline = false,
}) {
  const lang = String(locale).toLowerCase().startsWith('it') ? 'it' : 'en';
  let best = readJson(bundledPath);
  if (!offline) {
    const cached = readJson(cachePath);
    if (cached && (!best || cached.revision > best.revision)) best = cached;
    const remote = await fetchRemote(remoteUrl, doFetch);
    if (remote && (!best || remote.revision > best.revision)) {
      best = remote;
      saveCache(cachePath, remote);
    }
  }
  if (!best) throw new Error('ITALIAN_UNAVAILABLE');
  return { revision: best.revision, stations: best.stations.map((s) => toStation(s, lang)) };
}

module.exports = { validateItalian, loadItalian, REMOTE_URL };
