import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createStore, pushRecent } = require('../../src/main/store.js');

let dir, file;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xr-store-'));
  file = path.join(dir, 'prefs.json');
});
const st = (n) => ({ id: `s${n}`, name: `S${n}` });

describe('store', () => {
  it('default quando il file manca', () => {
    const p = createStore(file).get();
    expect(p.volume).toBe(0.7);
    expect(p.favorites).toEqual([]);
    expect(p.recents).toEqual([]);
    expect(p.lastStation).toBeNull();
    expect(p.language).toBeNull();
    expect(p.lastUpdateCheck).toBe(0);
  });

  it('set unisce e salva su disco', () => {
    createStore(file).set({ volume: 0.3 });
    const again = createStore(file).get();
    expect(again.volume).toBe(0.3);
    expect(again.favorites).toEqual([]);
  });

  it('limita il volume a 0..1', () => {
    const s = createStore(file);
    expect(s.set({ volume: 5 }).volume).toBe(1);
    expect(s.set({ volume: -2 }).volume).toBe(0);
  });

  it('file corrotto: riparte dai default e conserva una copia .bak', () => {
    fs.writeFileSync(file, '{non json');
    const p = createStore(file).get();
    expect(p.volume).toBe(0.7);
    expect(fs.readFileSync(file + '.bak', 'utf8')).toBe('{non json');
  });
});

describe('pushRecent', () => {
  it('porta in cima senza doppioni, massimo 30', () => {
    let r = [];
    for (let i = 0; i < 35; i++) r = pushRecent(r, st(i));
    expect(r).toHaveLength(30);
    expect(r[0].id).toBe('s34');
    r = pushRecent(r, st(10));
    expect(r[0].id).toBe('s10');
    expect(r.filter((x) => x.id === 's10')).toHaveLength(1);
    expect(r).toHaveLength(30);
  });
});
