// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { safeImageUrl, initials, renderLogo, createFaviconResolver } from '../../src/renderer/logo.js';

const st = (extra = {}) => ({
  id: 'rb:1', name: 'Rai Radio 1', city: 'Roma', country: 'Italia', countryCode: 'IT', genre: 'News',
  color: '#1F4E79', streams: ['http://x'], favicon: '', rbUuid: '', source: 'rb', ...extra,
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('safeImageUrl', () => {
  it('accetta solo http e https', () => {
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(safeImageUrl('file:///etc/passwd')).toBeNull();
    expect(safeImageUrl('')).toBeNull();
    expect(safeImageUrl(null)).toBeNull();
    expect(safeImageUrl('non un indirizzo')).toBeNull();
    expect(safeImageUrl('https://x/f.png')).toBe('https://x/f.png');
    expect(safeImageUrl('http://x/f.png')).toBe('http://x/f.png');
  });
});

describe('initials', () => {
  it('prende le iniziali, al massimo tre caratteri', () => {
    expect(initials('Rai Radio 1')).toBe('RR1');
    expect(initials('RTL 102.5')).toBe('RTL');
    expect(initials('Radio Deejay')).toBe('RD');
    expect(initials('Radio Italia Solo Musica Italiana')).toBe('RIS');
    expect(initials('m2o')).toBe('M');
    expect(initials('SMOOTH JAZZ 24/7')).toBe('SJ2');
    expect(initials('  ')).toBe('');
    expect(initials('<img src=x onerror=alert(1)>').length).toBeLessThanOrEqual(3);
  });
});

describe('renderLogo', () => {
  it('senza logo mostra la tessera colorata con le iniziali', () => {
    const el = document.createElement('div');
    renderLogo(el, st());
    expect(el.style.backgroundColor).toBe('rgb(31, 78, 121)');
    expect(el.textContent).toBe('RR1');
    expect(el.querySelector('img')).toBeNull();
  });

  it('con un logo sicuro aggiunge un img senza referrer, pigro e asincrono', () => {
    const el = document.createElement('div');
    renderLogo(el, st({ favicon: 'https://x/f.png' }));
    const img = el.querySelector('img');
    expect(img.getAttribute('src')).toBe('https://x/f.png');
    expect(img.referrerPolicy).toBe('no-referrer');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.getAttribute('alt')).toBe('');
  });

  it('logo non sicuro → niente img', () => {
    const el = document.createElement('div');
    renderLogo(el, st({ favicon: 'javascript:alert(1)' }));
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('RR1');
  });

  it('se il logo non si carica torna alla tessera con le iniziali', () => {
    const el = document.createElement('div');
    renderLogo(el, st({ favicon: 'https://x/rotto.png' }));
    el.querySelector('img').dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('RR1');
  });

  it('il nome con markup resta testo: nessun img creato dal nome', () => {
    const el = document.createElement('div');
    renderLogo(el, st({ name: '<img src=x onerror=alert(1)>' }));
    expect(el.querySelector('img')).toBeNull();
  });

  it('chiede il logo al risolutore quando la stazione non ne ha', async () => {
    const el = document.createElement('div');
    const resolveFavicon = vi.fn().mockResolvedValue('https://x/rai.png');
    renderLogo(el, st({ source: 'it', rbUuid: 'u1' }), { resolveFavicon });
    expect(el.querySelector('img')).toBeNull();
    await flush();
    expect(resolveFavicon).toHaveBeenCalled();
    expect(el.querySelector('img').getAttribute('src')).toBe('https://x/rai.png');
  });
});

describe('renderLogo: ricerca del logo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('una radio del mondo con uuid ma senza logo non chiede nulla al risolutore', async () => {
    const el = document.createElement('div');
    const resolveFavicon = vi.fn().mockResolvedValue('https://x/f.png');
    renderLogo(el, st({ source: 'rb', rbUuid: 'u1' }), { resolveFavicon });
    await flush();
    expect(resolveFavicon).not.toHaveBeenCalled();
    expect(el.textContent).toBe('RR1');
  });

  it('chiede il logo di una radio italiana solo quando la tessera entra in vista', async () => {
    const observers = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb) { this.cb = cb; this.targets = new Set(); observers.push(this); }
      observe(target) { this.targets.add(target); }
      unobserve(target) { this.targets.delete(target); }
      disconnect() { this.targets.clear(); }
    });
    vi.resetModules();
    const fresh = await import('../../src/renderer/logo.js');
    const el = document.createElement('div');
    const resolveFavicon = vi.fn().mockResolvedValue('https://x/rai.png');
    fresh.renderLogo(el, st({ source: 'it', rbUuid: 'u1' }), { resolveFavicon });
    await flush();
    expect(resolveFavicon).not.toHaveBeenCalled();
    const [io] = observers;
    io.cb([{ target: el, isIntersecting: true }]);
    await flush();
    expect(resolveFavicon).toHaveBeenCalledTimes(1);
    expect(el.querySelector('img').getAttribute('src')).toBe('https://x/rai.png');
    expect(io.targets.has(el)).toBe(false);
  });
});

describe('renderLogo: immagini piccole', () => {
  it('un logo piccolo che si carica resta visibile', () => {
    const el = document.createElement('div');
    renderLogo(el, st({ favicon: 'https://x/16.png' }));
    const img = el.querySelector('img');
    Object.defineProperty(img, 'naturalWidth', { value: 16 });
    img.dispatchEvent(new Event('load'));
    expect(el.querySelector('img')).toBe(img);
    expect(img.classList.contains('loaded')).toBe(true);
  });
});

describe('createFaviconResolver', () => {
  it('ricorda il risultato per uuid e limita le richieste parallele', async () => {
    const pending = [];
    let active = 0;
    let peak = 0;
    const byUuid = vi.fn((uuid) => {
      active += 1;
      peak = Math.max(peak, active);
      return new Promise((resolve) => pending.push(() => { active -= 1; resolve({ favicon: `https://x/${uuid}.png` }); }));
    });
    const resolve = createFaviconResolver({ byUuid, concurrency: 4 });
    const results = Array.from({ length: 10 }, (_, i) => resolve(st({ rbUuid: `u${i}` })));
    resolve(st({ rbUuid: 'u0' }));
    await flush();
    expect(byUuid).toHaveBeenCalledTimes(4);
    while (pending.length) { pending.shift()(); await flush(); }
    expect(await Promise.all(results)).toEqual(Array.from({ length: 10 }, (_, i) => `https://x/u${i}.png`));
    expect(byUuid).toHaveBeenCalledTimes(10);
    expect(peak).toBe(4);
  });

  it('errori e stazioni senza uuid → stringa vuota', async () => {
    const resolve = createFaviconResolver({ byUuid: vi.fn().mockRejectedValue(new Error('RB_UNAVAILABLE')) });
    expect(await resolve(st({ rbUuid: 'u1' }))).toBe('');
    expect(await resolve(st())).toBe('');
  });
});
