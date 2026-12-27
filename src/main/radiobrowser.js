// Client dell'API Radio Browser (https://api.radio-browser.info), usato dal processo main.
const SERVERS_URL = 'https://all.api.radio-browser.info/json/servers';
const FALLBACK_SERVERS = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info'];
const TIMEOUT_MS = 8000;

// Otto colori scuri e saturi, scelti con hash stabile dal nome.
const PALETTE = ['#7A1F2B', '#1F4E79', '#2E6B3A', '#6B2E7A', '#8A4B12', '#0F5F62', '#4A3A8C', '#8C2F5A'];

function colorFor(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

class RadioBrowserUnavailable extends Error {
  constructor(message = 'Radio Browser non raggiungibile') {
    super(message);
    this.name = 'RadioBrowserUnavailable';
    this.code = 'RB_UNAVAILABLE';
  }
}

function normalizeRbStation(raw) {
  const name = String(raw.name || '').trim();
  const streams = [];
  for (const u of [raw.url_resolved, raw.url]) {
    if (typeof u === 'string' && u.trim() && !streams.includes(u.trim())) streams.push(u.trim());
  }
  const genre = String(raw.tags || '').split(',')[0].trim();
  return {
    id: `rb:${raw.stationuuid}`,
    name,
    city: String(raw.state || '').trim(),
    country: raw.country || '',
    countryCode: raw.countrycode || '',
    genre,
    color: colorFor(name),
    streams,
    favicon: raw.favicon || '',
    rbUuid: raw.stationuuid,
    source: 'rb',
  };
}

// servers: elenco fisso di indirizzi (es. 'http://127.0.0.1:9' nei test); senza, si chiede a all.api.
function createRadioBrowser({
  fetch: fetchFn = globalThis.fetch, userAgent, fallbackServers = FALLBACK_SERVERS, random = Math.random, servers: fixed = null,
} = {}) {
  const headers = { 'User-Agent': userAgent };
  let serverList = fixed && fixed.length ? [...fixed] : null;

  const request = (url) => fetchFn(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });

  async function servers() {
    if (serverList) return serverList;
    try {
      const res = await request(SERVERS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const names = [...new Set((await res.json()).map((s) => s && s.name).filter(Boolean))];
      if (!names.length) throw new Error('elenco vuoto');
      serverList = names;
    } catch {
      return [...fallbackServers];
    }
    return serverList;
  }

  // Prova i server in ordine casuale finché uno risponde.
  async function get(path, params) {
    const order = [...(await servers())]
      .map((s) => [random(), s])
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
    const qs = params ? `?${new URLSearchParams(params)}` : '';
    for (const host of order) {
      try {
        const base = host.includes('://') ? host : `https://${host}`;
        const res = await request(`${base}${path}${qs}`);
        if (!res.ok) continue;
        return await res.json();
      } catch {
        // prossimo server
      }
    }
    throw new RadioBrowserUnavailable();
  }

  return {
    servers,
    async search({ name, countryCode, tag, language, offset = 0, limit = 60 } = {}) {
      const params = { hidebroken: 'true', order: 'clickcount', reverse: 'true', offset: String(offset), limit: String(limit) };
      if (name) params.name = name;
      if (countryCode) params.countrycode = countryCode;
      if (tag) params.tag = tag;
      if (language) params.language = language;
      return (await get('/json/stations/search', params)).map(normalizeRbStation);
    },
    async tags(limit = 50) {
      const list = await get('/json/tags', { order: 'stationcount', reverse: 'true', hidebroken: 'true', limit: String(limit) });
      return list.map((t) => ({ name: t.name, count: t.stationcount }));
    },
    async countries() {
      const list = await get('/json/countries');
      return list.map((c) => ({ code: c.iso_3166_1, name: c.name, count: c.stationcount }));
    },
    async byUuid(uuid) {
      const list = await get('/json/stations/byuuid', { uuids: uuid });
      return list.length ? normalizeRbStation(list[0]) : null;
    },
    async click(uuid) {
      try {
        await get(`/json/url/${encodeURIComponent(uuid)}`);
      } catch {
        // il conteggio dei click è facoltativo
      }
    },
  };
}

module.exports = { createRadioBrowser, normalizeRbStation, colorFor, RadioBrowserUnavailable, PALETTE };
