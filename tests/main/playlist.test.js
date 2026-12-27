import { describe, it, expect, vi } from 'vitest';
import { parsePlaylist, resolveStream } from '../../src/main/playlist.js';

function res(body, contentType = 'text/plain', { endless = false } = {}) {
  const enc = new TextEncoder().encode(body);
  const cancel = vi.fn();
  const stream = new ReadableStream({
    start(c) { c.enqueue(enc); if (!endless) c.close(); },
    cancel,
  });
  return {
    ok: true,
    headers: new Headers({ 'content-type': contentType }),
    body: stream,
    cancel,
  };
}

describe('parsePlaylist', () => {
  it('legge un PLS con due voci in ordine', () => {
    const pls = '[playlist]\nNumberOfEntries=2\nFile1=http://a.example/1\nTitle1=Uno\nFile2=http://b.example/2\nVersion=2\n';
    expect(parsePlaylist(pls, 'http://h/x.pls')).toEqual(['http://a.example/1', 'http://b.example/2']);
  });
  it('legge un M3U ignorando i commenti e risolve gli URL relativi', () => {
    const m3u = '#EXTM3U\n#EXTINF:-1,Radio\nhttp://a.example/live\n\n/rel/stream\n';
    expect(parsePlaylist(m3u, 'http://h.example/dir/x.m3u'))
      .toEqual(['http://a.example/live', 'http://h.example/rel/stream']);
  });
});

describe('parsePlaylist schemi', () => {
  it('tiene solo indirizzi http: e https:', () => {
    const pls = '[playlist]\nFile1=file:///etc/passwd\nFile2=javascript:alert(1)\nFile3=https://ok.example/a\n';
    expect(parsePlaylist(pls, 'http://h/x.pls')).toEqual(['https://ok.example/a']);
    const m3u = 'data:audio/mp3;base64,AAAA\nftp://h/x.mp3\nhttp://ok.example/b\n';
    expect(parsePlaylist(m3u, 'http://h/x.m3u')).toEqual(['http://ok.example/b']);
  });
});

describe('parsePlaylist percorsi con query', () => {
  it('accetta righe M3U relative con query string', () => {
    expect(parsePlaylist('#EXTM3U\n/stream?x=1\n', 'http://h/a.m3u')).toEqual(['http://h/stream?x=1']);
  });
});

describe('resolveStream', () => {
  it('lascia stare .m3u8 senza scaricarlo', async () => {
    const fetch = vi.fn();
    expect(await resolveStream('http://h/live.m3u8?x=1', { fetch })).toEqual(['http://h/live.m3u8?x=1']);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('scarica e legge un .pls', async () => {
    const fetch = vi.fn(async () => res('[playlist]\nFile1=http://a/1\n'));
    expect(await resolveStream('http://h/x.pls', { fetch })).toEqual(['http://a/1']);
  });
  it('riconosce una playlist dal Content-Type', async () => {
    const fetch = vi.fn(async () => res('http://a/1\nhttp://a/2\n', 'audio/x-mpegurl'));
    expect(await resolveStream('http://h/listen', { fetch })).toEqual(['http://a/1', 'http://a/2']);
  });
  it('annulla il corpo se il Content-Type è audio e restituisce l URL', async () => {
    const r = res('xxxx', 'audio/mpeg');
    const fetch = vi.fn(async () => r);
    expect(await resolveStream('http://h/stream', { fetch })).toEqual(['http://h/stream']);
    expect(r.cancel).toHaveBeenCalled();
  });
  it('se la rete fallisce restituisce l URL originale', async () => {
    const fetch = vi.fn(async () => { throw new Error('rete'); });
    expect(await resolveStream('http://h/stream', { fetch })).toEqual(['http://h/stream']);
  });
  it('non confonde un HLS servito come mpegurl', async () => {
    const fetch = vi.fn(async () => res('#EXTM3U\n#EXT-X-VERSION:3\nseg1.ts\n', 'audio/mpegurl'));
    expect(await resolveStream('http://h/hls', { fetch })).toEqual(['http://h/hls']);
  });
  it('limita la lettura a 64 KB', async () => {
    const big = 'http://a/1\n' + '#'.repeat(200000);
    const r = res(big, 'audio/x-mpegurl', { endless: true });
    const fetch = vi.fn(async () => r);
    expect(await resolveStream('http://h/x', { fetch })).toEqual(['http://a/1']);
    expect(r.cancel).toHaveBeenCalled();
  });
});
