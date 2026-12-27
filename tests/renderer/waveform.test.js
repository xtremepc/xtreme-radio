// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { waveformPath, isSilent, createWaveform } from '../../src/renderer/waveform.js';

// Tutte le coppie x,y del tracciato, punti di controllo compresi.
const pairs = (d) => {
  const n = d.match(/-?[\d.]+/g).map(Number);
  return n.filter((_, i) => i % 2 === 0).map((x, i) => [x, n[2 * i + 1]]);
};
const ys = (d) => pairs(d).map((p) => p[1]);
const xs = (d) => pairs(d).map((p) => p[0]);
const sine = (n = 2048, amp = 100) => Uint8Array.from({ length: n }, (_, i) => 128 + Math.round(amp * Math.sin(i / 40)));

describe('waveformPath', () => {
  it('campioni tutti a 128 → linea orizzontale a metà altezza', () => {
    const d = waveformPath(new Uint8Array(2048).fill(128), 800, 70);
    const y = ys(d);
    expect(y.length).toBeGreaterThan(1);
    y.forEach((v) => expect(v).toBe(35));
    const x = xs(d);
    expect(x[0]).toBe(0);
    expect(x[x.length - 1]).toBe(800);
  });

  it('un\'onda ampia sale e scende restando dentro l\'altezza', () => {
    const y = ys(waveformPath(sine(), 800, 70));
    expect(Math.min(...y)).toBeLessThan(15);
    expect(Math.max(...y)).toBeGreaterThan(55);
    y.forEach((v) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(70); });
  });

  it('valori alti disegnati in alto', () => {
    const y = ys(waveformPath(new Uint8Array(64).fill(255), 800, 70));
    y.forEach((v) => expect(v).toBeLessThan(35));
  });

  it('senza campioni → linea piatta', () => {
    expect(ys(waveformPath(new Uint8Array(0), 800, 70))).toEqual([35, 35]);
  });
});

describe('isSilent', () => {
  it('vero per campioni tra 127 e 129', () => {
    expect(isSilent(Uint8Array.from([127, 128, 129, 128, 127]))).toBe(true);
  });

  it('falso per un\'onda ampia', () => {
    expect(isSilent(sine())).toBe(false);
  });

  it('soglia personalizzabile', () => {
    expect(isSilent(Uint8Array.from([128, 133]), 5)).toBe(true);
    expect(isSilent(Uint8Array.from([128, 134]), 5)).toBe(false);
  });
});

// Analizzatore finto: restituisce i campioni impostati dal test.
function fakeAudio() {
  const analyser = {
    fftSize: 0,
    samples: new Uint8Array(2048).fill(128),
    getByteTimeDomainData(buf) { buf.set(this.samples.subarray(0, buf.length)); },
    get frequencyBinCount() { return this.fftSize / 2; },
  };
  const context = { createAnalyser: vi.fn(() => analyser) };
  const source = { context, connect: vi.fn() };
  return { analyser, context, source };
}

describe('createWaveform', () => {
  let svg;
  let frames;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<svg class="dial-wave" viewBox="0 0 800 70"></svg>';
    svg = document.querySelector('svg');
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (fn) => { frames.push(fn); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn((id) => { frames[id - 1] = null; }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const tick = (ms = 16) => {
    vi.advanceTimersByTime(ms);
    const pending = frames;
    frames = [];
    pending.forEach((fn) => fn?.(performance.now()));
  };
  const line = () => svg.querySelector('.wave-line').getAttribute('d');
  const flat = (d) => ys(d).every((v) => v === 35);

  it('disegna linea e alone arancioni, piatti finché non suona', () => {
    createWaveform(svg, { getSource: () => null, reducedMotion: false });
    const paths = svg.querySelectorAll('path');
    expect(paths).toHaveLength(2);
    expect(svg.querySelector('.wave-line').getAttribute('stroke')).toBe('#FF5B1F');
    expect(svg.querySelector('.wave-line').getAttribute('stroke-width')).toBe('2');
    expect(flat(line())).toBe(true);
  });

  it('start aggancia un analizzatore fftSize 2048 alla sorgente e segue i campioni veri', () => {
    const { analyser, context, source } = fakeAudio();
    const wave = createWaveform(svg, { getSource: () => source, reducedMotion: false });
    analyser.samples = sine();
    wave.start();
    tick();
    expect(context.createAnalyser).toHaveBeenCalledTimes(1);
    expect(analyser.fftSize).toBe(2048);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(flat(line())).toBe(false);
    expect(svg.querySelector('.wave-glow').getAttribute('d')).toBe(line());
  });

  it('stop torna alla linea piatta e ferma il disegno', () => {
    const { analyser, source } = fakeAudio();
    const wave = createWaveform(svg, { getSource: () => source, reducedMotion: false });
    analyser.samples = sine();
    wave.start();
    tick();
    wave.stop();
    expect(flat(line())).toBe(true);
    tick();
    expect(flat(line())).toBe(true);
  });

  it('un secondo start riusa lo stesso analizzatore', () => {
    const { context, source } = fakeAudio();
    const wave = createWaveform(svg, { getSource: () => source, reducedMotion: false });
    wave.start();
    wave.stop();
    wave.start();
    expect(context.createAnalyser).toHaveBeenCalledTimes(1);
    expect(source.connect).toHaveBeenCalledTimes(1);
  });

  it('senza sorgente resta piatta, e si aggancia appena la sorgente esiste', () => {
    const { analyser, source } = fakeAudio();
    let current = null;
    const wave = createWaveform(svg, { getSource: () => current, reducedMotion: false });
    analyser.samples = sine();
    wave.start();
    tick();
    expect(flat(line())).toBe(true);
    current = source;
    tick();
    expect(flat(line())).toBe(false);
  });

  it('silenzio per più di 2 s → linea piatta', () => {
    const { analyser, source } = fakeAudio();
    const wave = createWaveform(svg, { getSource: () => source, reducedMotion: false });
    analyser.samples = Uint8Array.from({ length: 2048 }, (_, i) => (i < 1024 ? 129 : 127));
    wave.start();
    tick();
    expect(flat(line())).toBe(false); // il silenzio breve si disegna com'è
    for (let i = 0; i < 130; i++) tick(16);
    expect(flat(line())).toBe(true);
    analyser.samples = sine();
    tick();
    expect(flat(line())).toBe(false);
  });

  it('con riduci movimento aggiorna al massimo 4 volte al secondo', () => {
    const { analyser, source } = fakeAudio();
    const spy = vi.spyOn(analyser, 'getByteTimeDomainData');
    const wave = createWaveform(svg, { getSource: () => source, reducedMotion: true });
    wave.start();
    vi.advanceTimersByTime(1000);
    expect(frames).toHaveLength(0);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(5); // il primo subito, poi uno ogni 250 ms
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(4);
    wave.stop();
    const calls = spy.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(spy.mock.calls.length).toBe(calls);
  });
});
