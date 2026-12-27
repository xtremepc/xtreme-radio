import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createRadioBrowser, normalizeRbStation, colorFor, RadioBrowserUnavailable } = require('../../src/main/radiobrowser.js');

const json = (data, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => data });

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url: String(url), opts });
    for (const [prefix, handler] of routes) {
      if (String(url).startsWith(prefix)) return handler(String(url));
    }
    throw new Error('no route ' + url);
  };
  fn.calls = calls;
  return fn;
}
const SERVERS = 'https://all.api.radio-browser.info/json/servers';
const serversRoute = [SERVERS, () => json([{ name: 'de1.api.radio-browser.info' }, { name: 'de1.api.radio-browser.info' }, { name: 'fi1.api.radio-browser.info' }])];

describe('radiobrowser', () => {
  it('search usa i parametri e lo User-Agent', async () => {
    const f = fakeFetch([serversRoute, ['https://', () => json([{ stationuuid: 'u1', name: 'A', url: 'x' }])]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'XtremeRadio/0.1.0', random: () => 0 });
    const res = await rb.search({ name: 'rtl', countryCode: 'IT', tag: 'pop', language: 'italian', offset: 5, limit: 20 });
    expect(res[0].id).toBe('rb:u1');
    const call = f.calls.find((c) => c.url.includes('/json/stations/search'));
    const u = new URL(call.url);
    expect(u.searchParams.get('hidebroken')).toBe('true');
    expect(u.searchParams.get('order')).toBe('clickcount');
    expect(u.searchParams.get('reverse')).toBe('true');
    expect(u.searchParams.get('name')).toBe('rtl');
    expect(u.searchParams.get('countrycode')).toBe('IT');
    expect(u.searchParams.get('tag')).toBe('pop');
    expect(u.searchParams.get('language')).toBe('italian');
    expect(u.searchParams.get('offset')).toBe('5');
    expect(u.searchParams.get('limit')).toBe('20');
    expect(call.opts.headers['User-Agent']).toBe('XtremeRadio/0.1.0');
  });

  it('default offset 0 e limit 60, niente parametri vuoti', async () => {
    const f = fakeFetch([serversRoute, ['https://', () => json([])]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    await rb.search({});
    const u = new URL(f.calls.find((c) => c.url.includes('/stations/search')).url);
    expect(u.searchParams.get('offset')).toBe('0');
    expect(u.searchParams.get('limit')).toBe('60');
    expect(u.searchParams.has('name')).toBe(false);
    expect(u.searchParams.has('tag')).toBe(false);
  });

  it('elenco server senza doppioni; se manca usa i fallback', async () => {
    const seen = new Set();
    const f = fakeFetch([serversRoute, ['https://', (url) => { seen.add(new URL(url).host); return json([]); }]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    expect(await rb.servers()).toHaveLength(2);

    const f2 = fakeFetch([[SERVERS, () => { throw new Error('down'); }]]);
    const rb2 = createRadioBrowser({ fetch: f2, userAgent: 'x' });
    expect((await rb2.servers()).sort()).toEqual(['de1.api.radio-browser.info', 'fi1.api.radio-browser.info']);
  });

  it('elenco server di riserva tenuto in memoria per 10 minuti, poi richiesto di nuovo', async () => {
    let now = 1_000_000;
    let serverCalls = 0;
    const f = fakeFetch([
      [SERVERS, () => { serverCalls += 1; throw new Error('down'); }],
      ['https://', () => json([])],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x', now: () => now });
    await rb.search({});
    await rb.tags(5);
    expect(serverCalls).toBe(1);
    now += 9 * 60_000;
    await rb.countries();
    expect(serverCalls).toBe(1);
    now += 2 * 60_000;
    await rb.countries();
    expect(serverCalls).toBe(2);
  });

  it('elenco server buono tenuto in memoria per 10 minuti', async () => {
    let now = 0;
    let serverCalls = 0;
    const f = fakeFetch([
      [SERVERS, () => { serverCalls += 1; return json([{ name: 'de1.api.radio-browser.info' }]); }],
      ['https://', () => json([])],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x', now: () => now });
    await rb.servers();
    await rb.servers();
    expect(serverCalls).toBe(1);
    now += 11 * 60_000;
    await rb.servers();
    expect(serverCalls).toBe(2);
  });

  it('risposta 200 che non è un elenco: si prova il server successivo', async () => {
    const f = fakeFetch([
      serversRoute,
      ['https://de1.', () => json({ error: 'maintenance' })],
      ['https://fi1.', () => json([{ stationuuid: 'u5', name: 'E', url: 'e' }])],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x', random: () => 0 });
    const res = await rb.search({ name: 'e' });
    expect(res[0].rbUuid).toBe('u5');
    expect(f.calls.some((c) => c.url.startsWith('https://de1.') && c.url.includes('/stations/search'))).toBe(true);
  });

  it('elenco server che non è un array: si usano i server di riserva', async () => {
    const f = fakeFetch([[SERVERS, () => json({ nope: true })]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    expect((await rb.servers()).sort()).toEqual(['de1.api.radio-browser.info', 'fi1.api.radio-browser.info']);
  });

  it('primo server in errore: riprova sul successivo', async () => {
    const f = fakeFetch([
      serversRoute,
      ['https://de1.', () => { throw new Error('boom'); }],
      ['https://fi1.', () => json([{ stationuuid: 'u2', name: 'B', url: 'y' }])],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    const res = await rb.search({ name: 'b' });
    expect(res[0].rbUuid).toBe('u2');
  });

  it('risposta non ok conta come errore', async () => {
    const f = fakeFetch([
      serversRoute,
      ['https://de1.', () => json({}, false)],
      ['https://fi1.', () => json([])],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    await expect(rb.search({})).resolves.toEqual([]);
  });

  it('tutti i server in errore: RadioBrowserUnavailable', async () => {
    const f = fakeFetch([serversRoute, ['https://', () => { throw new Error('boom'); }]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    const err = await rb.search({}).catch((e) => e);
    expect(err).toBeInstanceOf(RadioBrowserUnavailable);
    expect(err.code).toBe('RB_UNAVAILABLE');
    expect(err.name).toBe('RadioBrowserUnavailable');
  });

  it('tags, countries, byUuid, click', async () => {
    const f = fakeFetch([
      serversRoute,
      ['https://de1.api.radio-browser.info/json/tags', () => json([{ name: 'pop', stationcount: 9 }])],
      ['https://de1.api.radio-browser.info/json/countries', () => json([{ name: 'Italy', iso_3166_1: 'IT', stationcount: 4 }])],
      ['https://de1.api.radio-browser.info/json/stations/byuuid', () => json([{ stationuuid: 'u3', name: 'C', url: 'z' }])],
      ['https://de1.api.radio-browser.info/json/url/', () => json({ ok: true })],
    ]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x', random: () => 0.99 });
    // con random alto l'ordine può variare: forziamo un solo server noto
    expect(await rb.tags(10)).toEqual([{ name: 'pop', count: 9 }]);
    expect(await rb.countries()).toEqual([{ code: 'IT', name: 'Italy', count: 4 }]);
    expect((await rb.byUuid('u3')).id).toBe('rb:u3');
    await rb.click('u3');
    const tagUrl = new URL(f.calls.find((c) => c.url.includes('/json/tags')).url);
    expect(tagUrl.searchParams.get('limit')).toBe('10');
    expect(tagUrl.searchParams.get('order')).toBe('stationcount');
    expect(f.calls.some((c) => c.url.endsWith('/json/url/u3'))).toBe(true);
  });

  it('byUuid restituisce null se assente; click ignora gli errori', async () => {
    const f = fakeFetch([serversRoute, ['https://', (u) => (u.includes('/url/') ? (() => { throw new Error('x'); })() : json([]))]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'x' });
    expect(await rb.byUuid('nope')).toBeNull();
    await expect(rb.click('nope')).resolves.toBeUndefined();
  });
});

describe('normalizeRbStation', () => {
  it('normalizza i campi', () => {
    const s = normalizeRbStation({ stationuuid: 'b16a', name: ' RTL 102.5 ', url: 'u', url_resolved: 'r', favicon: 'f', state: 'Bologna', country: 'Italy', countrycode: 'IT', tags: 'pop,hits' });
    expect(s).toMatchObject({ id: 'rb:b16a', name: 'RTL 102.5', city: 'Bologna', country: 'Italy', countryCode: 'IT', streams: ['r', 'u'], genre: 'pop', favicon: 'f', rbUuid: 'b16a', source: 'rb' });
    expect(s.color).toBe(colorFor('RTL 102.5'));
  });
  it('streams senza doppioni né vuoti', () => {
    expect(normalizeRbStation({ stationuuid: 'a', name: 'n', url: 'u', url_resolved: 'u' }).streams).toEqual(['u']);
    expect(normalizeRbStation({ stationuuid: 'a', name: 'n', url: 'u', url_resolved: '' }).streams).toEqual(['u']);
  });
  it('colorFor è stabile e usa una tavolozza di 8', () => {
    expect(colorFor('x')).toBe(colorFor('x'));
    const set = new Set(Array.from({ length: 200 }, (_, i) => colorFor('n' + i)));
    expect(set.size).toBeLessThanOrEqual(8);
    expect(set.size).toBeGreaterThan(3);
  });
});

describe('radiobrowser con server fissi', () => {
  it('usa gli indirizzi dati così come sono, senza chiedere l\'elenco dei server', async () => {
    const f = fakeFetch([['http://127.0.0.1:9', () => json([{ name: 'pop', stationcount: 3 }])]]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'XtremeRadio/0.1.0', servers: ['http://127.0.0.1:9'] });
    expect(await rb.tags(5)).toEqual([{ name: 'pop', count: 3 }]);
    expect(f.calls.map((c) => c.url)).toEqual(['http://127.0.0.1:9/json/tags?order=stationcount&reverse=true&hidebroken=true&limit=5']);
  });
  it('server fisso irraggiungibile → RB_UNAVAILABLE', async () => {
    const f = fakeFetch([]);
    const rb = createRadioBrowser({ fetch: f, userAgent: 'XtremeRadio/0.1.0', servers: ['http://127.0.0.1:9'] });
    await expect(rb.tags(5)).rejects.toMatchObject({ code: 'RB_UNAVAILABLE' });
    expect(f.calls.some((c) => c.url.includes('all.api'))).toBe(false);
  });
});
