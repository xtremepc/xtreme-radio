import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SITE = resolve(__dirname, '../../site/radio');
const hasPhp = spawnSync('php', ['-v']).status === 0;
if (!hasPhp) console.warn('[segnala.test] php non trovato: salto i test di segnala.php');

const payload = (over = {}) => ({
  stationId: 'it:rai1', stationName: 'Rai Radio 1', streamUrl: 'https://example.com/live',
  error: 'no-working-stream', appVersion: '0.1.0', os: 'darwin 25.0', ...over,
});

const freePort = () => new Promise((ok, ko) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  s.on('error', ko);
});

async function startServer() {
  const d = mkdtempSync(join(tmpdir(), 'xr-site-'));
  cpSync(SITE, d, { recursive: true });
  const port = await freePort();
  const p = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', d], { stdio: 'ignore' });
  const b = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) { try { await fetch(`${b}/version.json`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return { dir: d, base: b, stop: () => { p.kill(); rmSync(d, { recursive: true, force: true }); } };
}

describe('file del sito', () => {
  it('italiane.json è uguale a data/italiane.json', () => {
    expect(readFileSync(join(SITE, 'italiane.json')).equals(readFileSync(resolve(__dirname, '../../data/italiane.json')))).toBe(true);
  });
  it('version.json è valido', () => {
    expect(JSON.parse(readFileSync(join(SITE, 'version.json'), 'utf8'))).toEqual({ version: '0.1.1', url: 'https://xtremepc.it/download#xtreme-radio' });
  });
});

describe.skipIf(!hasPhp)('segnala.php', () => {
  let dir, proc, base;
  const post = (body, headers = { 'Content-Type': 'application/json' }) =>
    fetch(`${base}/segnala.php`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const lines = () => {
    const d = join(dir, 'segnalazioni');
    return readdirSync(d).filter((f) => f.endsWith('.jsonl.php'))
      .flatMap((f) => readFileSync(join(d, f), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => JSON.parse(l)));
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'xr-site-'));
    cpSync(SITE, dir, { recursive: true });
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    proc = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', dir], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
      try { await fetch(`${base}/version.json`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
  });
  afterAll(() => { proc?.kill(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  it('GET → 405 JSON', async () => {
    const r = await fetch(`${base}/segnala.php`);
    expect(r.status).toBe(405);
    expect(r.headers.get('content-type')).toContain('application/json');
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('Content-Type sbagliato → 400', async () => {
    expect((await post(payload(), { 'Content-Type': 'text/plain' })).status).toBe(400);
  });

  it('JSON non valido o non oggetto → 400', async () => {
    expect((await post('{non json')).status).toBe(400);
    expect((await post('[1,2]')).status).toBe(400);
    expect((await post(payload({ stationId: 5 }))).status).toBe(400);
    expect((await post(payload({ stationName: 'x'.repeat(500) }))).status).toBe(400);
  });

  it('corpo oltre 8 KB → 400', async () => {
    const r = await post(JSON.stringify(payload({ error: 'x'.repeat(9000) })));
    expect(r.status).toBe(400);
  });

  it('POST valido → 200 {ok:true} e riga in AAAA-MM.jsonl, solo campi ammessi, senza IP', async () => {
    const r = await post(payload({ extra: 'scartato' }), { 'Content-Type': 'application/json; charset=utf-8' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('application/json');
    expect(await r.json()).toEqual({ ok: true });
    const file = readdirSync(join(dir, 'segnalazioni')).find((f) => /^\d{4}-\d{2}\.jsonl\.php$/.test(f));
    expect(file).toBeTruthy();
    const rows = lines();
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(['appVersion', 'date', 'error', 'os', 'stationId', 'stationName', 'streamUrl']);
    expect(rows[0].date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(rows[0].stationId).toBe('it:rai1');
    const all = readdirSync(join(dir, 'segnalazioni')).map((f) => { try { return readFileSync(join(dir, 'segnalazioni', f), 'utf8'); } catch { return ''; } }).join('\n');
    expect(all).not.toContain('127.0.0.1');
  });

  it('campi al massimo con caratteri non ASCII scritti come \\uXXXX (oltre 4 KB) → 200', async () => {
    const full = payload({
      stationId: '€'.repeat(100), stationName: '€'.repeat(200), streamUrl: '€'.repeat(500),
      error: '€'.repeat(200), appVersion: '€'.repeat(30), os: '€'.repeat(100),
    });
    const body = JSON.stringify(full).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    expect(body.length).toBeGreaterThan(4096);
    expect(body.length).toBeLessThanOrEqual(8192);
    expect((await post(body)).status).toBe(200);
  });

  it('oltre 20 segnalazioni in un’ora dallo stesso IP → 429 (server nuovo)', async () => {
    const f = await startServer();
    try {
      const codes = [];
      for (let i = 0; i < 22; i++) {
        codes.push((await fetch(`${f.base}/segnala.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload({ stationId: `it:s${i}` })) })).status);
      }
      expect(codes.filter((c) => c === 200)).toHaveLength(20);
      expect(codes.slice(-2)).toEqual([429, 429]);
    } finally { f.stop(); }
  });

  it('dietro il proxy conta l\'IP vero (X-Forwarded-For), non quello del proxy', async () => {
    const f = await startServer();
    const send = (ip, i) => fetch(`${f.base}/segnala.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(payload({ stationId: `it:p${i}` })),
    }).then((r) => r.status);
    try {
      const a = [];
      for (let i = 0; i < 21; i++) a.push(await send('203.0.113.7', i));
      expect(a.slice(0, 20).every((c) => c === 200)).toBe(true);
      expect(a[20]).toBe(429);
      // un altro visitatore dietro lo stesso proxy non è bloccato
      expect(await send('198.51.100.9', 99)).toBe(200);
      // un indirizzo inventato a sinistra non aggira il limite: conta l'ultimo pubblico, aggiunto dal proxy
      expect(await send('192.0.2.1, 203.0.113.7', 100)).toBe(429);
    } finally { f.stop(); }
  });

  it('i file privati non mostrano nulla via HTTP (anche senza .htaccess)', async () => {
    await post(payload({ stationName: 'SEGRETO-NOME' }));
    const names = readdirSync(join(dir, 'segnalazioni')).filter((n) => n !== '.htaccess');
    expect(names).toEqual(expect.arrayContaining(['.sale.php', 'limiti.php']));
    expect(names.some((n) => n.endsWith('.jsonl.php'))).toBe(true);
    const salt = readFileSync(join(dir, 'segnalazioni', '.sale.php'), 'utf8').split('\n')[1];
    expect(salt.length).toBeGreaterThanOrEqual(32);
    for (const n of names) {
      const r = await fetch(`${base}/segnalazioni/${n}`);
      const t = await r.text();
      expect(t).not.toContain(salt);
      expect(t).not.toContain('SEGRETO-NOME');
      expect(t).not.toContain('stationId');
      expect(t).not.toContain('127.0.0.1');
    }
  });

  it('accetta il payload esatto di report.js, con valori al massimo e campi vuoti', async () => {
    const { sendReport } = require('../../src/main/report.js');
    let sent;
    await sendReport({
      fetch: async (url, init) => { sent = init; const r = await fetch(`${base}/segnala.php`, init); return r; },
      station: { id: 'i'.repeat(150), name: 'n'.repeat(300) }, streamUrl: 'u'.repeat(900),
      error: 'e'.repeat(300), appVersion: 'v'.repeat(50), os: 'o'.repeat(200),
    });
    expect(JSON.parse(sent.body).stationId).toHaveLength(100);
    await sendReport({
      fetch: (url, init) => fetch(`${base}/segnala.php`, init),
      station: { id: 'it:rai1' }, streamUrl: undefined, error: '', appVersion: '0.1.0', os: 'darwin',
    });
  });

  it('cartella non scrivibile → 500 senza avvisi PHP', async () => {
    const d2 = mkdtempSync(join(tmpdir(), 'xr-site-ro-'));
    cpSync(SITE, d2, { recursive: true });
    rmSync(join(d2, 'segnalazioni'), { recursive: true, force: true });
    const port = await freePort();
    const p = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', d2], { stdio: 'ignore' });
    try {
      for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/version.json`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
      // senza la cartella, lo script non deve crearla: fallisce chiuso
      const r = await fetch(`http://127.0.0.1:${port}/segnala.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) });
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ ok: false, error: 'storage' });
      expect(existsSync(join(d2, 'segnalazioni'))).toBe(false);
    } finally { p.kill(); rmSync(d2, { recursive: true, force: true }); }
  });
});
