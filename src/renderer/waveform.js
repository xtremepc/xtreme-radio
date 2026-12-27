// Onda del suono nella scala: campioni veri dall'analizzatore, mai simulati.

const SVG_NS = 'http://www.w3.org/2000/svg';
const COLOR = '#FF5B1F';
const MAX_POINTS = 200; // punti del tracciato: abbastanza per la forma, leggeri da disegnare
const SILENCE_MS = 2000; // dopo tanto silenzio la linea torna piatta
const REDUCED_INTERVAL = 250; // "riduci movimento": al massimo 4 aggiornamenti al secondo
// Ingrandimento del disegno: la radio raramente arriva al fondo scala, così l'onda si vede.
// I picchi si arrotondano (tanh) invece di uscire dalla scala; il silenzio resta piatto.
const DISPLAY_GAIN = 3;
const HEADROOM = 0.92;

const round = (n) => Math.round(n * 10) / 10;

// Tracciato SVG dei campioni (0..255, 128 = silenzio): da sinistra a destra, valori alti in alto.
// Ogni punto è la media di un gruppo di campioni; le curve tra i punti rendono la linea morbida.
// La forma resta quella del suono: solo ingrandita e con i picchi arrotondati.
export function waveformPath(samples, width, height) {
  const mid = height / 2;
  const n = samples.length;
  if (!n) return `M0 ${round(mid)} L${round(width)} ${round(mid)}`;
  const points = Math.max(2, Math.min(n, MAX_POINTS));
  const xy = [];
  for (let i = 0; i < points; i++) {
    const from = Math.floor((i * n) / points);
    const to = Math.max(from + 1, Math.floor(((i + 1) * n) / points));
    let sum = 0;
    for (let k = from; k < to; k++) sum += samples[k];
    const level = Math.tanh(((sum / (to - from) - 128) / 128) * DISPLAY_GAIN) * HEADROOM;
    xy.push([round((i / (points - 1)) * width), round(mid - level * mid)]);
  }
  // Curve morbide: ogni punto fa da controllo, la linea passa per i punti medi.
  const parts = [`M${xy[0][0]} ${xy[0][1]}`];
  for (let i = 1; i < points - 1; i++) {
    const [x, y] = xy[i];
    const [nx, ny] = xy[i + 1];
    parts.push(`Q${x} ${y} ${round((x + nx) / 2)} ${round((y + ny) / 2)}`);
  }
  const [lx, ly] = xy[points - 1];
  parts.push(`L${lx} ${ly}`);
  return parts.join(' ');
}

export function isSilent(samples, threshold = 2) {
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i] - 128) > threshold) return false;
  }
  return true;
}

function viewBoxSize(svgEl) {
  const [, , w, h] = (svgEl.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  return { width: w > 0 ? w : 800, height: h > 0 ? h : 70 };
}

function addPath(svgEl, className, attrs) {
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('class', className);
  const all = { fill: 'none', stroke: COLOR, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke', ...attrs };
  Object.entries(all).forEach(([name, value]) => path.setAttribute(name, value));
  svgEl.append(path);
  return path;
}

export function createWaveform(svgEl, { getSource, reducedMotion = false }) {
  const { width, height } = viewBoxSize(svgEl);
  const flat = waveformPath(new Uint8Array(0), width, height);
  svgEl.replaceChildren();
  const glow = addPath(svgEl, 'wave-glow', { 'stroke-width': '6', opacity: '.15' });
  const line = addPath(svgEl, 'wave-line', { 'stroke-width': '2', opacity: '.95' });

  let analyser = null;
  let attached = null;
  let buffer = null;
  let running = false;
  let pending = null;
  let silentSince = null;

  const draw = (d) => {
    line.setAttribute('d', d);
    glow.setAttribute('d', d);
  };

  // La sorgente nasce al primo play: ci si aggancia appena esiste, una volta sola.
  function attach() {
    const source = getSource();
    if (!source || source === attached) return;
    try {
      const node = source.context.createAnalyser();
      node.fftSize = 2048;
      source.connect(node);
      analyser = node;
      attached = source;
      buffer = new Uint8Array(node.fftSize);
    } catch {
      analyser = null;
    }
  }

  function render() {
    attach();
    if (!analyser) return draw(flat);
    analyser.getByteTimeDomainData(buffer);
    if (isSilent(buffer)) {
      silentSince ??= Date.now();
      if (Date.now() - silentSince > SILENCE_MS) return draw(flat);
    } else {
      silentSince = null;
    }
    return draw(waveformPath(buffer, width, height));
  }

  function frame() {
    pending = null;
    if (!running) return;
    render();
    pending = reducedMotion
      ? { timer: setTimeout(frame, REDUCED_INTERVAL) }
      : { raf: requestAnimationFrame(frame) };
  }

  function cancel() {
    if (pending?.timer != null) clearTimeout(pending.timer);
    if (pending?.raf != null) cancelAnimationFrame(pending.raf);
    pending = null;
  }

  draw(flat);

  return {
    start() {
      if (running) return;
      running = true;
      silentSince = null;
      frame();
    },
    stop() {
      running = false;
      cancel();
      draw(flat);
    },
  };
}
