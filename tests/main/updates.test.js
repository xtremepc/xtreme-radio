import { describe, it, expect, vi } from 'vitest';
import { isNewer, checkUpdate } from '../../src/main/updates.js';

const DAY = 86400000;
const reply = (body, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));
const run = (fetch, over = {}) => checkUpdate({
  fetch, currentVersion: '0.1.0', lastCheck: 0, now: 10 * DAY, ...over,
});

describe('isNewer', () => {
  it('confronta numero per numero', () => {
    expect(isNewer('0.2.0', '0.1.9')).toBe(true);
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
    expect(isNewer('1.0.0', '0.99.99')).toBe(true);
  });
  it('uguale o più vecchia → falso', () => {
    expect(isNewer('0.1.0', '0.1.0')).toBe(false);
    expect(isNewer('0.1.0', '0.1.1')).toBe(false);
  });
  it('versioni malformate → falso', () => {
    expect(isNewer('abc', '0.1.0')).toBe(false);
    expect(isNewer('1.2', '0.1.0')).toBe(false);
    expect(isNewer(undefined, '0.1.0')).toBe(false);
  });
});

describe('checkUpdate', () => {
  it('salta se controllato meno di 24 ore fa', async () => {
    const fetch = reply({ version: '9.0.0' });
    expect(await run(fetch, { lastCheck: 10 * DAY - DAY + 1 })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('controlla se è passato un giorno', async () => {
    const out = await run(reply({ version: '0.2.0', url: 'https://xtremepc.it/download#xtreme-radio' }), { lastCheck: 9 * DAY });
    expect(out).toEqual({ available: true, version: '0.2.0', url: 'https://xtremepc.it/download#xtreme-radio' });
  });
  it('nessuna novità → available false', async () => {
    const out = await run(reply({ version: '0.1.0', url: 'https://xtremepc.it/download#xtreme-radio' }));
    expect(out.available).toBe(false);
  });
  it('un url fuori dal dominio viene sostituito con la pagina ufficiale', async () => {
    const out = await run(reply({ version: '0.2.0', url: 'https://evil.example/x' }));
    expect(out).toEqual({ available: true, version: '0.2.0', url: 'https://xtremepc.it/download#xtreme-radio' });
    const http = await run(reply({ version: '0.2.0', url: 'http://xtremepc.it/download#xtreme-radio' }));
    expect(http.url).toBe('https://xtremepc.it/download#xtreme-radio');
  });
  it('risposta malformata, errore HTTP o di rete → null', async () => {
    expect(await run(reply({ nope: 1 }))).toBeNull();
    expect(await run(reply(null))).toBeNull();
    expect(await run(reply({ version: '0.2.0' }, false))).toBeNull();
    expect(await run(vi.fn(async () => { throw new Error('offline'); }))).toBeNull();
  });
  it('segnala il controllo riuscito solo dopo una risposta valida', async () => {
    const onChecked = vi.fn();
    await run(vi.fn(async () => { throw new Error('offline'); }), { onChecked });
    await run(reply({ nope: 1 }), { onChecked });
    expect(onChecked).not.toHaveBeenCalled();
    await run(reply({ version: '0.1.0' }), { onChecked });
    expect(onChecked).toHaveBeenCalledTimes(1);
  });
});

describe('checkUpdate offline', () => {
  it('offline: null senza alcuna richiesta e senza segnare il controllo', async () => {
    const fetch = reply({ version: '9.9.9' });
    const onChecked = vi.fn();
    expect(await run(fetch, { offline: true, onChecked })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(onChecked).not.toHaveBeenCalled();
  });
});
