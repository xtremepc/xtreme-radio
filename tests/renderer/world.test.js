// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createWorldView } from '../../src/renderer/views/world.js';

const t = (k, v = {}) => `${k}${v.query ? `:${v.query}` : ''}`;
const page = (offset, n = 60) => Array.from({ length: n }, (_, i) => ({
  id: `rb:${offset + i}`, name: `Radio ${offset + i}`, city: '', country: 'Italy', countryCode: 'IT', genre: 'jazz',
  color: '#1F4E79', streams: ['http://x'], favicon: '', rbUuid: `${offset + i}`, source: 'rb',
}));
const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0)); };

// IntersectionObserver finto: il test decide quando la sentinella è in vista.
let observers;
class FakeObserver {
  constructor(cb) { this.cb = cb; this.targets = new Set(); observers.push(this); }
  observe(el) { this.targets.add(el); }
  unobserve(el) { this.targets.delete(el); }
  disconnect() { this.targets.clear(); this.disconnected = true; }
  fire() { this.cb([...this.targets].map((target) => ({ target, isIntersecting: true }))); }
}
const scrollToEnd = () => observers.forEach((o) => o.fire());

let container;
beforeEach(() => {
  observers = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  document.body.innerHTML = '<main id="grid"></main>';
  container = document.getElementById('grid');
});
afterEach(() => vi.unstubAllGlobals());

const makeRb = (search) => ({
  search: vi.fn(search),
  tags: vi.fn().mockResolvedValue([{ name: 'jazz', count: 900 }, { name: 'pop', count: 800 }]),
  countries: vi.fn().mockResolvedValue([{ code: 'IT', name: 'Italy', count: 10 }]),
});
const make = (rb, extra = {}) => createWorldView(container, { rb, t, onPlay: vi.fn(), debounceMs: 0, ...extra });

describe('createWorldView', () => {
  it('destroy() scollega la sentinella e ignora le risposte in arrivo', async () => {
    let release;
    const rb = makeRb(async ({ offset }) => (offset === 0 ? page(0) : new Promise((r) => { release = () => r(page(offset)); })));
    const onResults = vi.fn();
    const view = make(rb, { onResults });
    view.mount();
    await flush();
    const [observer] = observers;
    expect(observer.targets.size).toBe(1);
    scrollToEnd();
    await flush();
    view.destroy();
    expect(observer.targets.size).toBe(0);
    expect(observer.disconnected).toBe(true);
    const calls = onResults.mock.calls.length;
    release();
    await flush();
    expect(onResults).toHaveBeenCalledTimes(calls);
  });

  it('mostra i risultati nella griglia', async () => {
    const rb = makeRb(async ({ offset }) => page(offset, 3));
    const view = make(rb);
    view.mount();
    await flush();
    expect(container.querySelectorAll('.tile')).toHaveLength(3);
    expect(view.stations()).toHaveLength(3);
    expect(rb.search).toHaveBeenCalledWith(expect.objectContaining({ offset: 0, limit: 60 }));
  });

  it('Radio Browser non raggiungibile → messaggio e pulsante Riprova', async () => {
    let fail = true;
    const rb = makeRb(async ({ offset }) => {
      if (fail) throw new Error("Error invoking remote method 'xr:rb:search': Error: RB_UNAVAILABLE");
      return page(offset, 2);
    });
    const view = make(rb);
    view.mount();
    await flush();
    expect(container.textContent).toContain('world.unavailable');
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'world.retry');
    expect(retry).toBeTruthy();
    fail = false;
    retry.click();
    await flush();
    expect(container.textContent).not.toContain('world.unavailable');
    expect(container.querySelectorAll('.tile')).toHaveLength(2);
  });

  it('nessun risultato → world.empty', async () => {
    const view = make(makeRb(async () => []));
    view.mount();
    await flush();
    expect(container.textContent).toContain('world.empty');
    expect(container.querySelector('.tile')).toBeNull();
  });

  it('scorrendo in fondo carica la pagina successiva (offset += 60), senza doppioni', async () => {
    const rb = makeRb(async ({ offset }) => page(offset));
    const view = make(rb);
    view.mount();
    await flush();
    scrollToEnd();
    scrollToEnd(); // un secondo segnale mentre carica non fa una richiesta in più
    await flush();
    expect(rb.search).toHaveBeenCalledTimes(2);
    expect(rb.search).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 60, limit: 60 }));
    expect(container.querySelectorAll('.tile')).toHaveLength(120);
    expect(view.stations()).toHaveLength(120);
  });

  it('pagina incompleta → non chiede altro', async () => {
    const rb = makeRb(async ({ offset }) => page(offset, 10));
    const view = make(rb);
    view.mount();
    await flush();
    scrollToEnd();
    await flush();
    expect(rb.search).toHaveBeenCalledTimes(1);
  });

  it('la ricerca passa nome e filtri; una risposta vecchia non sovrascrive la nuova', async () => {
    const resolvers = {};
    const rb = makeRb((q) => new Promise((resolve) => { resolvers[q.name || ''] = () => resolve(page(0, q.name === 'jazz' ? 2 : 5)); }));
    const view = make(rb);
    view.mount();
    await flush();
    view.setQuery('rock');
    await flush();
    view.setQuery('jazz');
    await flush();
    resolvers.jazz();
    await flush();
    resolvers.rock();
    await flush();
    expect(container.querySelectorAll('.tile')).toHaveLength(2);
    expect(rb.search).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'jazz', offset: 0 }));
  });

  it('setTag filtra per genere e lo seleziona nel menu', async () => {
    const rb = makeRb(async ({ offset }) => page(offset, 1));
    const view = make(rb);
    view.mount();
    await flush();
    view.setTag('jazz');
    await flush();
    expect(rb.search).toHaveBeenLastCalledWith(expect.objectContaining({ tag: 'jazz', offset: 0 }));
    expect(container.querySelector('select[name="tag"]').value).toBe('jazz');
  });

  it('cambiare un filtro rifà la ricerca', async () => {
    const rb = makeRb(async ({ offset }) => page(offset, 1));
    make(rb).mount();
    await flush();
    const country = container.querySelector('select[name="country"]');
    country.value = 'IT';
    country.dispatchEvent(new Event('change'));
    await flush();
    expect(rb.search).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'IT', offset: 0 }));
  });

  it('i nomi restano testo', async () => {
    const rb = makeRb(async () => [{ ...page(0, 1)[0], name: '<img src=x onerror=alert(1)>' }]);
    make(rb).mount();
    await flush();
    expect(container.querySelector('.tiles img')).toBeNull();
    expect(container.querySelector('.tile-name').textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
