// Niente import di Electron: serve anche agli script Node.
const TIMEOUT_MS = 8000;
const MAX_BYTES = 64 * 1024;
const PLAYLIST_TYPES = ['audio/x-scpls', 'audio/x-mpegurl', 'audio/mpegurl'];

function pathOf(url) {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return '';
  }
}

// Solo indirizzi web: file:, data:, javascript: e simili non arrivano al lettore.
function absolute(ref, baseUrl) {
  try {
    const url = new URL(ref, baseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function parsePlaylist(text, baseUrl) {
  const urls = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('[')) continue;
    const pls = /^file\d+\s*=\s*(.+)$/i.exec(line);
    if (pls) {
      const u = absolute(pls[1].trim(), baseUrl);
      if (u) urls.push(u);
    } else if (!/^[A-Za-z]\w*\s*=/.test(line)) {
      const u = absolute(line, baseUrl);
      if (u) urls.push(u);
    }
  }
  return urls;
}

async function readLimited(res) {
  if (!res.body || !res.body.getReader) return (await res.text()).slice(0, MAX_BYTES);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.length; }
  return new TextDecoder().decode(all.subarray(0, MAX_BYTES));
}

async function cancelBody(res) {
  try {
    if (res.body && res.body.cancel) await res.body.cancel();
  } catch { /* già chiuso */ }
}

async function resolveStream(url, { fetch: doFetch = globalThis.fetch } = {}) {
  const path = pathOf(url);
  if (path.endsWith('.m3u8')) return [url];
  const byExtension = path.endsWith('.pls') || path.endsWith('.m3u');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await doFetch(url, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) { await cancelBody(res); return [url]; }
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!byExtension && !PLAYLIST_TYPES.includes(type)) {
      await cancelBody(res);
      return [url];
    }
    const text = await readLimited(res);
    // Un HLS dichiarato come mpegurl va lasciato al lettore.
    if (/^#EXT-X-/m.test(text)) return [url];
    const urls = parsePlaylist(text, res.url || url);
    return urls.length ? urls : [url];
  } catch {
    return [url];
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { parsePlaylist, resolveStream };
