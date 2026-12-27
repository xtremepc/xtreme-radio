// Verifica che ogni radio in data/italiane.json abbia almeno uno stream che suona.
// Uso: npm run check-streams [-- id1 id2 ...]   (esce con 1 se qualcuna non suona)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { resolveStream } = require('../src/main/playlist.js');

const UA = 'XtremeRadio/0.1.0';
const TIMEOUT_MS = 10000;
const MIN_BYTES = 32 * 1024;
const CONCURRENCY = 6;

const dataFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/italiane.json');

async function getBytes(url, { max, timeout = TIMEOUT_MS }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA, 'Icy-MetaData': '0' } });
    if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new Error(`HTTP ${res.status}`); }
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    while (size < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel().catch(() => {});
    return { type, bytes: Buffer.concat(chunks), finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeAudio(b) {
  if (b.length < 4) return false;
  if (b.toString('latin1', 0, 4) === 'OggS' || b.toString('latin1', 0, 3) === 'ID3') return true;
  for (let i = 0; i < Math.min(b.length - 1, 4096); i++) {
    if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) return true; // sync MP3/AAC (ADTS)
  }
  return false;
}

const isAudioType = (t) => t.startsWith('audio/') || t === 'application/ogg';

async function checkPlain(url) {
  const { type, bytes } = await getBytes(url, { max: MIN_BYTES });
  if (bytes.length < MIN_BYTES) throw new Error(`solo ${bytes.length} byte`);
  if (isAudioType(type) || (type === 'application/octet-stream' && looksLikeAudio(bytes))) return type;
  throw new Error(`tipo ${type || 'assente'}`);
}

async function checkHls(url, depth = 0) {
  const { bytes, finalUrl } = await getBytes(url, { max: 512 * 1024 });
  const text = bytes.toString('utf8');
  if (!text.startsWith('#EXTM3U')) throw new Error('non è una playlist HLS');
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const refs = lines.filter((l) => l && !l.startsWith('#')).map((l) => new URL(l, finalUrl).href);
  if (!refs.length) throw new Error('playlist vuota');
  if (/#EXT-X-STREAM-INF/.test(text)) {
    if (depth > 1) throw new Error('troppi livelli');
    return checkHls(refs[0], depth + 1);
  }
  // Playlist di segmenti: scarica l'ultimo segmento (il più recente).
  const seg = await getBytes(refs[refs.length - 1], { max: 16 * 1024 });
  if (seg.bytes.length < 1024) throw new Error('segmento vuoto');
  return 'hls';
}

async function checkStream(url) {
  if (new URL(url).pathname.toLowerCase().endsWith('.m3u8')) return checkHls(url);
  const urls = await resolveStream(url);
  let last;
  for (const u of urls) {
    try {
      return new URL(u).pathname.toLowerCase().endsWith('.m3u8') ? await checkHls(u) : await checkPlain(u);
    } catch (e) { last = e; }
  }
  throw last || new Error('nessuno stream');
}

async function checkStation(st) {
  const results = [];
  for (const url of st.streams) {
    try {
      results.push({ url, ok: true, info: await checkStream(url) });
    } catch (e) {
      results.push({ url, ok: false, info: e.name === 'AbortError' ? 'timeout' : e.message });
    }
  }
  return { st, results, ok: results.some((r) => r.ok) };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const only = process.argv.slice(2);
const stations = only.length ? data.stations.filter((s) => only.includes(s.id)) : data.stations;
const results = await pool(stations, CONCURRENCY, checkStation);

let bad = 0;
for (const { st, results: rs, ok } of results) {
  console.log(`${ok ? 'suona ' : 'MUTA  '} ${st.name}`);
  for (const r of rs) console.log(`         ${r.ok ? 'ok ' : 'no '} ${r.url}  (${r.info})`);
  if (!ok) bad++;
}
console.log(`\n${results.length - bad}/${results.length} radio suonano`);
process.exit(bad || !results.length ? 1 : 0);
