import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateItalian, loadItalian } from '../../src/main/italian.js';

const st = (over = {}) => ({
  id: 'rai1', name: 'Rai Radio 1', city: 'Roma',
  genre: { it: 'Notizie', en: 'News' }, color: '#123456',
  streams: ['https://a.example/live'], rbUuid: 'uuid-1', ...over,
});
const doc = (revision, stations = [st()]) => ({ revision, updated: '2026-01-01', stations });

let dir, bundledPath, cachePath;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xr-it-'));
  bundledPath = path.join(dir, 'italiane.json');
  cachePath = path.join(dir, 'cache.json');
  fs.writeFileSync(bundledPath, JSON.stringify(doc(5)));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const remote = (body) => vi.fn(async () => ({ ok: true, json: async () => body }));
const load = (fetch, locale = 'it') =>
  loadItalian({ bundledPath, cachePath, remoteUrl: 'https://r.example/i.json', fetch, locale });

describe('validateItalian', () => {
  it('accetta un file ben formato', () => expect(validateItalian(doc(1))).toBe(true));
  it('rifiuta streams mancanti, revision non numerica, URL non http/https', () => {
    expect(validateItalian(doc(1, [st({ streams: undefined })]))).toBe(false);
    expect(validateItalian(doc(1, [st({ streams: [] })]))).toBe(false);
    expect(validateItalian(doc('2'))).toBe(false);
    expect(validateItalian(doc(1, [st({ streams: ['file:///etc/passwd'] })]))).toBe(false);
    expect(validateItalian(doc(1, [st({ streams: ['javascript:alert(1)'] })]))).toBe(false);
    expect(validateItalian(null)).toBe(false);
  });
});

describe('loadItalian', () => {
  it('remota con revisione più alta: usata e salvata in cache', async () => {
    const r = await load(remote(doc(7, [st({ id: 'x', name: 'Nuova' })])));
    expect(r.revision).toBe(7);
    expect(r.stations[0].name).toBe('Nuova');
    expect(JSON.parse(fs.readFileSync(cachePath, 'utf8')).revision).toBe(7);
  });
  it('remota con revisione più bassa o uguale: ignorata', async () => {
    for (const rev of [4, 5]) {
      const r = await load(remote(doc(rev, [st({ name: 'Remota' })])));
      expect(r.revision).toBe(5);
      expect(r.stations[0].name).toBe('Rai Radio 1');
    }
    expect(fs.existsSync(cachePath)).toBe(false);
  });
  it('remota malformata: ignorata', async () => {
    const r = await load(remote(doc(9, [st({ streams: ['ftp://x'] })])));
    expect(r.revision).toBe(5);
    expect(fs.existsSync(cachePath)).toBe(false);
  });
  it('remota irraggiungibile: usa la cache se valida', async () => {
    fs.writeFileSync(cachePath, JSON.stringify(doc(8, [st({ name: 'Da cache' })])));
    const r = await load(vi.fn(async () => { throw new Error('offline'); }));
    expect(r.revision).toBe(8);
    expect(r.stations[0].name).toBe('Da cache');
  });
  it('remota irraggiungibile e cache non valida: usa il file incluso', async () => {
    fs.writeFileSync(cachePath, '{rotto');
    const r = await load(vi.fn(async () => ({ ok: false, status: 500 })));
    expect(r.revision).toBe(5);
  });
  it('risolve il genere nella lingua e prepara la scheda', async () => {
    const it = await load(remote(doc(1)), 'it');
    expect(it.stations[0]).toEqual({
      id: 'it:rai1', name: 'Rai Radio 1', city: 'Roma', country: 'Italia', countryCode: 'IT',
      genre: 'Notizie', color: '#123456', streams: ['https://a.example/live'],
      favicon: '', rbUuid: 'uuid-1', source: 'it',
    });
    const en = await load(remote(doc(1)), 'en');
    expect(en.stations[0].genre).toBe('News');
    expect(en.stations[0].country).toBe('Italy');
  });
  it('usa il colore di riserva se manca', async () => {
    fs.writeFileSync(bundledPath, JSON.stringify(doc(1, [st({ color: undefined })])));
    const r = await load(remote(doc(0)));
    expect(r.stations[0].color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});

describe('loadItalian offline', () => {
  it('offline: solo il file incluso, niente rete e niente cache', async () => {
    fs.writeFileSync(cachePath, JSON.stringify(doc(50, [st({ id: 'cache', name: 'Cache' })])));
    const fetch = remote(doc(99, [st({ id: 'remota', name: 'Remota' })]));
    const res = await loadItalian({ bundledPath, cachePath, remoteUrl: 'https://r.example/i.json', fetch, offline: true });
    expect(res.revision).toBe(5);
    expect(res.stations.map((s) => s.id)).toEqual(['it:rai1']);
    expect(fetch).not.toHaveBeenCalled();
  });
});
