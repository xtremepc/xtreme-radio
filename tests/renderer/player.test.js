import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createPlayer } from '../../src/renderer/player.js';

// Elemento audio finto: registra src e lascia emettere gli eventi a mano.
class FakeAudio extends EventTarget {
  constructor() {
    super();
    this.crossOrigin = null;
    this.src = '';
    this.volume = 1;
    this.srcHistory = [];
    this.paused = true;
  }

  set src(value) {
    this._src = value;
    if (value) this.srcHistory.push(value);
  }

  get src() { return this._src; }

  play() { this.paused = false; return Promise.resolve(); }

  pause() { this.paused = true; }

  load() {}

  removeAttribute(name) { if (name === 'src') this._src = ''; }

  emit(name) { this.dispatchEvent(new Event(name)); }
}

function fakeHls({ supported = true } = {}) {
  const instances = [];
  class Hls {
    static isSupported() { return supported; }

    constructor(config) {
      this.config = config;
      this.handlers = {};
      this.destroyed = false;
      instances.push(this);
    }

    loadSource(url) { this.url = url; }

    attachMedia(media) { this.media = media; }

    on(name, cb) { this.handlers[name] = cb; }

    destroy() { this.destroyed = true; }

    fatal() { this.handlers[Hls.Events.ERROR]?.('hlsError', { fatal: true, type: 'networkError' }); }
  }
  Hls.Events = { ERROR: 'hlsError' };
  return { Hls, instances };
}

const station = (extra = {}) => ({
  id: 'it:rai1', name: 'Rai Radio 1', city: 'Roma', country: 'Italia', countryCode: 'IT',
  genre: 'News', color: '#F5A400', streams: ['http://a/1.mp3', 'http://b/2.mp3'],
  favicon: '', rbUuid: '', source: 'it', ...extra,
});

// Lascia avanzare le promesse in coda (resolve, byUuid...).
const flush = () => vi.advanceTimersByTimeAsync(0);

let audio;
let states;
let resolve;

function setup(extra = {}) {
  return createPlayer({
    audio,
    Hls: fakeHls({ supported: false }).Hls,
    resolve,
    onState: (s) => states.push(s),
    click: vi.fn(),
    byUuid: vi.fn(async () => null),
    AudioContext: null,
    ...extra,
  });
}

const lastState = () => states[states.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  audio = new FakeAudio();
  states = [];
  resolve = vi.fn(async (url) => [url]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createPlayer', () => {
  it('imposta crossOrigin anonymous, risolve il primo stream e passa a playing', async () => {
    const player = setup();
    const st = station();
    player.play(st);
    expect(audio.crossOrigin).toBe('anonymous');
    expect(lastState()).toMatchObject({ state: 'loading', station: st });
    await flush();
    expect(resolve).toHaveBeenCalledWith('http://a/1.mp3');
    expect(audio.src).toBe('http://a/1.mp3');
    audio.emit('playing');
    expect(lastState()).toMatchObject({ state: 'playing', station: st });
  });

  it('usa il primo indirizzo restituito da una playlist risolta', async () => {
    resolve = vi.fn(async () => ['http://real/a', 'http://real/b']);
    const player = setup();
    player.play(station({ streams: ['http://x/list.pls'] }));
    await flush();
    expect(audio.src).toBe('http://real/a');
    audio.emit('error');
    await flush();
    expect(audio.src).toBe('http://real/b');
  });

  it('errore sul primo stream → prova il secondo', async () => {
    const player = setup();
    player.play(station());
    await flush();
    audio.emit('error');
    await flush();
    expect(audio.src).toBe('http://b/2.mp3');
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('se la risoluzione di uno stream fallisce passa al successivo', async () => {
    resolve = vi.fn(async (url) => {
      if (url.includes('/1')) throw new Error('offline');
      return [url];
    });
    const player = setup();
    player.play(station());
    await flush();
    expect(audio.src).toBe('http://b/2.mp3');
  });

  it('tutti falliscono → stato error', async () => {
    const player = setup();
    const st = station();
    player.play(st);
    await flush();
    audio.emit('error');
    await flush();
    audio.emit('error');
    await flush();
    expect(lastState()).toMatchObject({ state: 'error', station: st });
    expect(lastState().error).toBeInstanceOf(Error);
  });

  it('stazione rb senza stream funzionanti: chiede a byUuid un indirizzo aggiornato', async () => {
    const byUuid = vi.fn(async () => station({ streams: ['http://new/live'] }));
    const player = setup({ byUuid });
    player.play(station({ source: 'rb', rbUuid: 'u-1', streams: ['http://old/live'] }));
    await flush();
    audio.emit('error');
    await flush();
    expect(byUuid).toHaveBeenCalledWith('u-1');
    expect(audio.src).toBe('http://new/live');
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('stazione rb: se byUuid non porta indirizzi nuovi si arrende', async () => {
    const byUuid = vi.fn(async () => station({ streams: ['http://old/live'] }));
    const player = setup({ byUuid });
    player.play(station({ source: 'rb', rbUuid: 'u-1', streams: ['http://old/live'] }));
    await flush();
    audio.emit('error');
    await flush();
    expect(byUuid).toHaveBeenCalledTimes(1);
    expect(audio.srcHistory).toEqual(['http://old/live']);
    expect(lastState().state).toBe('error');
  });

  it('stazione it con rbUuid: se tutti gli indirizzi falliscono, byUuid ne dà uno funzionante', async () => {
    const byUuid = vi.fn(async () => station({ source: 'rb', streams: ['http://rb/fresh'] }));
    const player = setup({ byUuid });
    player.play(station({ rbUuid: 'u-it', streams: ['http://a/1.mp3'] }));
    await flush();
    audio.emit('error');
    await flush();
    expect(byUuid).toHaveBeenCalledWith('u-it');
    expect(audio.src).toBe('http://rb/fresh');
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('stazione senza rbUuid: non chiede byUuid', async () => {
    const byUuid = vi.fn(async () => null);
    const player = setup({ byUuid });
    player.play(station({ streams: ['http://a/1.mp3'] }));
    await flush();
    audio.emit('error');
    await flush();
    expect(byUuid).not.toHaveBeenCalled();
    expect(lastState().state).toBe('error');
  });

  it('nessun evento playing entro 15 s → errore e si passa al successivo', async () => {
    const player = setup();
    player.play(station());
    await flush();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(audio.src).toBe('http://a/1.mp3');
    await vi.advanceTimersByTimeAsync(1);
    expect(audio.src).toBe('http://b/2.mp3');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(lastState().state).toBe('error');
  });

  it('i tempi di attesa si possono cambiare dal costruttore', async () => {
    const player = setup({ startTimeout: 1000 });
    player.play(station());
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(audio.src).toBe('http://b/2.mp3');
  });

  it('interruzione con evento error → un nuovo tentativo sullo stesso stream, poi il successivo', async () => {
    const player = setup();
    player.play(station());
    await flush();
    audio.emit('playing');
    await flush();
    audio.emit('error');
    await flush();
    expect(lastState().state).toBe('loading');
    expect(audio.srcHistory).toEqual(['http://a/1.mp3', 'http://a/1.mp3']);
    audio.emit('error');
    await flush();
    expect(audio.srcHistory).toEqual(['http://a/1.mp3', 'http://a/1.mp3', 'http://b/2.mp3']);
  });

  it('interruzione con stalled per 10 s → nuovo tentativo sullo stesso stream', async () => {
    const player = setup();
    player.play(station());
    await flush();
    audio.emit('playing');
    await flush();
    audio.emit('stalled');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(audio.srcHistory).toEqual(['http://a/1.mp3']);
    expect(lastState().state).toBe('playing');
    await vi.advanceTimersByTimeAsync(1);
    expect(audio.srcHistory).toEqual(['http://a/1.mp3', 'http://a/1.mp3']);
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('stalled seguito dalla ripresa entro 10 s non interrompe', async () => {
    const player = setup();
    player.play(station());
    await flush();
    audio.emit('playing');
    await flush();
    audio.emit('stalled');
    await vi.advanceTimersByTimeAsync(5_000);
    audio.emit('timeupdate');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(audio.srcHistory).toEqual(['http://a/1.mp3']);
    expect(lastState().state).toBe('playing');
  });

  it('dopo una ripresa riuscita un nuovo guasto ha di nuovo un tentativo sullo stesso stream', async () => {
    const player = setup();
    player.play(station());
    await flush();
    audio.emit('playing');
    await flush();
    audio.emit('error');
    await flush();
    audio.emit('playing');
    await flush();
    audio.emit('error');
    await flush();
    expect(audio.srcHistory).toEqual(['http://a/1.mp3', 'http://a/1.mp3', 'http://a/1.mp3']);
  });

  it('.m3u8 con Hls.isSupported() → usa hls.js', async () => {
    const { Hls, instances } = fakeHls({ supported: true });
    const player = setup({ Hls });
    player.play(station({ streams: ['https://x/live/index.m3u8?token=1'] }));
    await flush();
    expect(instances).toHaveLength(1);
    expect(instances[0].url).toBe('https://x/live/index.m3u8?token=1');
    expect(instances[0].media).toBe(audio);
    expect(instances[0].config.enableWorker).toBe(false); // la CSP non ammette worker da blob:
    expect(audio.srcHistory).toEqual([]);
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('errore fatale di hls.js → passa al successivo e libera hls.js', async () => {
    const { Hls, instances } = fakeHls({ supported: true });
    const player = setup({ Hls });
    player.play(station({ streams: ['https://x/a.m3u8', 'http://b/2.mp3'] }));
    await flush();
    instances[0].fatal();
    await flush();
    expect(instances[0].destroyed).toBe(true);
    expect(audio.src).toBe('http://b/2.mp3');
  });

  it('.m3u8 senza supporto hls.js → audio.src', async () => {
    const { Hls, instances } = fakeHls({ supported: false });
    const player = setup({ Hls });
    player.play(station({ streams: ['https://x/live.m3u8'] }));
    await flush();
    expect(instances).toHaveLength(0);
    expect(audio.src).toBe('https://x/live.m3u8');
  });

  it('stream normale con hls.js disponibile → audio.src', async () => {
    const { Hls, instances } = fakeHls({ supported: true });
    const player = setup({ Hls });
    player.play(station({ streams: ['http://a/1.mp3'] }));
    await flush();
    expect(instances).toHaveLength(0);
    expect(audio.src).toBe('http://a/1.mp3');
  });

  it('stazione rb: click(rbUuid) una volta sola, quando arriva il suono', async () => {
    const click = vi.fn(async () => {});
    const player = setup({ click });
    player.play(station({ source: 'rb', rbUuid: 'u-9' }));
    await flush();
    expect(click).not.toHaveBeenCalled();
    audio.emit('error');
    await flush();
    expect(click).not.toHaveBeenCalled();
    audio.emit('playing');
    expect(click).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledWith('u-9');
    audio.emit('error'); // interruzione: nuovo tentativo sullo stesso stream
    await flush();
    audio.emit('playing');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('stazione rb che non suona mai: nessun click', async () => {
    const click = vi.fn(async () => {});
    const player = setup({ click });
    player.play(station({ source: 'rb', rbUuid: 'u-9' }));
    await flush();
    audio.emit('error');
    await flush();
    audio.emit('error');
    await flush();
    expect(lastState().state).toBe('error');
    expect(click).not.toHaveBeenCalled();
  });

  it('un errore imprevisto nei tentativi porta a error, non resta in loading', async () => {
    class BrokenHls {
      static isSupported() { return true; }

      constructor() { throw new Error('hls rotto'); }
    }
    BrokenHls.Events = { ERROR: 'hlsError' };
    const player = setup({ Hls: BrokenHls });
    player.play(station({ streams: ['http://a/live.m3u8'] }));
    await flush();
    expect(lastState().state).toBe('error');
    expect(lastState().error).toBeInstanceOf(Error);
  });

  it('un click che fallisce non ferma la riproduzione', async () => {
    const click = vi.fn(async () => { throw new Error('offline'); });
    const player = setup({ click });
    player.play(station({ source: 'rb', rbUuid: 'u-9' }));
    await flush();
    audio.emit('playing');
    expect(lastState().state).toBe('playing');
  });

  it('stop ferma il suono, passa a idle e ignora gli eventi successivi', async () => {
    const player = setup();
    const st = station();
    player.play(st);
    await flush();
    audio.emit('playing');
    player.stop();
    expect(audio.paused).toBe(true);
    expect(audio.src).toBe('');
    expect(lastState()).toMatchObject({ state: 'idle', station: st });
    const count = states.length;
    audio.emit('error');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(states).toHaveLength(count);
  });

  it('una nuova stazione annulla i tentativi della precedente', async () => {
    let release;
    resolve = vi.fn((url) => (url.includes('slow')
      ? new Promise((r) => { release = () => r([url]); })
      : Promise.resolve([url])));
    const player = setup();
    player.play(station({ id: 'a', streams: ['http://slow/1'] }));
    await flush();
    const second = station({ id: 'b', streams: ['http://fast/1'] });
    player.play(second);
    await flush();
    release();
    await flush();
    expect(audio.src).toBe('http://fast/1');
    audio.emit('playing');
    expect(lastState()).toMatchObject({ state: 'playing', station: second });
  });

  it('toggle ferma se suona e riparte con la stessa stazione se ferma', async () => {
    const player = setup();
    const st = station();
    player.toggle(); // nessuna stazione: non fa nulla
    expect(states).toHaveLength(0);
    player.play(st);
    await flush();
    audio.emit('playing');
    player.toggle();
    expect(lastState().state).toBe('idle');
    player.toggle();
    expect(lastState()).toMatchObject({ state: 'loading', station: st });
  });

  it('toggle dopo un errore riprova', async () => {
    const player = setup();
    player.play(station({ streams: ['http://a/1.mp3'] }));
    await flush();
    audio.emit('error');
    await flush();
    expect(lastState().state).toBe('error');
    player.toggle();
    expect(lastState().state).toBe('loading');
  });

  it('setVolume limita il valore tra 0 e 1', () => {
    const player = setup();
    player.setVolume(0.4);
    expect(audio.volume).toBe(0.4);
    player.setVolume(3);
    expect(audio.volume).toBe(1);
    player.setVolume(-1);
    expect(audio.volume).toBe(0);
  });

  // Contesto audio finto: sorgente → guadagno → uscita.
  function fakeContext() {
    const source = { connect: vi.fn() };
    const gain = { gain: { value: 1 }, connect: vi.fn() };
    const ctx = {
      destination: {},
      state: 'suspended',
      resume: vi.fn(async () => {}),
      createMediaElementSource: vi.fn(() => source),
      createGain: vi.fn(() => gain),
    };
    source.context = ctx;
    const AudioContext = vi.fn(function FakeContext() { return ctx; });
    return { source, gain, ctx, AudioContext };
  }

  it('analyserSource nasce al primo play, una volta sola, collegato all\'uscita tramite il volume', async () => {
    const { source, gain, ctx, AudioContext } = fakeContext();
    const player = setup({ AudioContext });
    expect(player.analyserSource).toBeNull();
    expect(AudioContext).not.toHaveBeenCalled();
    player.play(station());
    expect(player.analyserSource).toBe(source);
    expect(ctx.createMediaElementSource).toHaveBeenCalledWith(audio);
    expect(source.connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
    expect(ctx.resume).toHaveBeenCalled();
    player.play(station({ id: 'other' }));
    expect(AudioContext).toHaveBeenCalledTimes(1);
    expect(ctx.createMediaElementSource).toHaveBeenCalledTimes(1);
  });

  it('con il grafo audio il volume passa al guadagno: l\'onda non dipende dal volume', () => {
    const { gain, AudioContext } = fakeContext();
    const player = setup({ AudioContext });
    player.setVolume(0.3);
    expect(audio.volume).toBe(0.3); // prima del grafo vale l'elemento audio
    player.play(station());
    expect(audio.volume).toBe(1);
    expect(gain.gain.value).toBe(0.3); // il volume scelto prima resta
    player.setVolume(0.8);
    expect(gain.gain.value).toBe(0.8);
    expect(audio.volume).toBe(1);
    player.setVolume(5);
    expect(gain.gain.value).toBe(1);
  });

  it('senza AudioContext analyserSource resta null e il suono va comunque', async () => {
    const player = setup({ AudioContext: null });
    player.play(station());
    await flush();
    audio.emit('playing');
    expect(player.analyserSource).toBeNull();
    expect(lastState().state).toBe('playing');
  });
});
