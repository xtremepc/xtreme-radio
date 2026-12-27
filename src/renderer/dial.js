// Scala sintonizzabile: fino a 7 nomi centrati sulla stazione attiva e la lancetta arancione.
// Rotella, trascinamento e frecce ←/→ chiedono di sintonizzare una stazione vicina.

const VISIBLE = 7;
const WHEEL_STEP = 40; // pixel di rotella per uno scatto (il trackpad ne manda pochi alla volta)
const LINE_PIXELS = 40; // rotelle che contano a righe anziché a pixel

// Centri di `count` tacche equidistanti in 0..width, con mezzo passo di margine ai lati.
export function labelPositions(count, width) {
  const step = width / count;
  return Array.from({ length: count }, (_, i) => (i + 0.5) * step);
}

export function nearestIndex(x, positions) {
  let best = -1;
  positions.forEach((p, i) => {
    if (best < 0 || Math.abs(p - x) < Math.abs(positions[best] - x)) best = i;
  });
  return best;
}

export function stepIndex(index, delta, count) {
  if (index < 0) return 0;
  return Math.min(count - 1, Math.max(0, index + delta));
}

// Prima tacca visibile: la finestra resta piena e centrata finché gli estremi lo permettono.
function windowStart(index, count, total) {
  return Math.min(Math.max(0, index - Math.floor(count / 2)), total - count);
}

const sameStations = (a, b) => a.length === b.length && a.every((s, i) => s.id === b[i].id);

export function createDial(el, { stations = [], currentIndex = -1, onTune }) {
  const labels = el.querySelector('.dial-labels');
  const needle = el.querySelector('.dial-needle');
  const strip = document.createElement('div');
  strip.className = 'dial-strip';
  labels.replaceChildren(strip);

  let list = [];
  let current = -1;
  let wheelSum = 0;
  let drag = null;

  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-orientation', 'horizontal');
  el.setAttribute('aria-valuemin', '0');

  const visible = () => Math.min(VISIBLE, list.length);
  const start = () => windowStart(Math.max(0, current), visible(), list.length);
  const setNeedle = (percent) => el.style.setProperty('--needle', `${percent}%`);

  function build() {
    strip.replaceChildren(...list.map((s) => {
      const span = document.createElement('span');
      span.textContent = s.name;
      return span;
    }));
  }

  function paint() {
    const count = visible();
    const first = start();
    [...strip.children].forEach((span, i) => {
      span.classList.toggle('on', i === current);
      span.classList.toggle('off', i < first || i >= first + count);
      span.classList.remove('near');
    });
    // La striscia contiene tutti i nomi e scorre: il cambio di stazione si vede scivolare.
    strip.style.width = `${count ? (list.length / count) * 100 : 100}%`;
    strip.style.transform = `translateX(${list.length ? (-first / list.length) * 100 : 0}%)`;
    needle.hidden = current < 0;
    if (current >= 0) setNeedle(labelPositions(count, 100)[current - first]);
    el.setAttribute('aria-valuemax', String(Math.max(0, list.length - 1)));
    if (current >= 0) {
      el.setAttribute('aria-valuenow', String(current));
      el.setAttribute('aria-valuetext', list[current].name);
    } else {
      el.removeAttribute('aria-valuenow');
      el.removeAttribute('aria-valuetext');
    }
  }

  // Cambio di elenco (scheda, ricerca): niente scivolamento, la scala si ridisegna subito.
  function update({ stations: next = [], currentIndex: index = -1 }) {
    const changed = !sameStations(list, next);
    list = next;
    current = index >= 0 && index < list.length ? index : -1;
    if (!changed) {
      paint();
      return;
    }
    build();
    el.classList.add('dial-instant');
    paint();
    void el.offsetWidth; // applica la posizione prima di riattivare le transizioni
    el.classList.remove('dial-instant');
  }

  function tune(index) {
    if (!list.length || index < 0 || index === current) return;
    onTune?.(index);
  }

  el.addEventListener('keydown', (e) => {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!delta || !list.length) return;
    e.preventDefault();
    tune(stepIndex(current, delta, list.length));
  });

  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!list.length) return;
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    wheelSum += e.deltaMode === 1 ? raw * LINE_PIXELS : raw;
    if (Math.abs(wheelSum) < WHEEL_STEP) return;
    const delta = Math.sign(wheelSum);
    wheelSum = 0;
    tune(stepIndex(current, delta, list.length));
  }, { passive: false });

  // Trascinamento: la lancetta segue il puntatore e al rilascio si ferma sulla tacca più vicina.
  function pointerTarget(e) {
    const rect = el.getBoundingClientRect();
    const count = visible();
    const positions = labelPositions(count, rect.width);
    const x = Math.min(positions[count - 1], Math.max(positions[0], e.clientX - rect.left));
    return { x, width: rect.width, slot: nearestIndex(x, positions) };
  }

  function follow(e) {
    const { x, width, slot } = pointerTarget(e);
    setNeedle((x / width) * 100);
    needle.hidden = false;
    const first = start();
    [...strip.children].forEach((span, i) => span.classList.toggle('near', i === first + slot && i !== current));
  }

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !list.length) return;
    drag = { pointerId: e.pointerId };
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('dragging');
    follow(e);
  });

  el.addEventListener('pointermove', (e) => {
    if (drag?.pointerId === e.pointerId) follow(e);
  });

  function endDrag(e, commit) {
    if (drag?.pointerId !== e.pointerId) return;
    drag = null;
    el.classList.remove('dragging');
    const index = commit ? start() + pointerTarget(e).slot : current;
    paint(); // torna alla stazione attiva finché la nuova non è confermata
    tune(index);
  }

  el.addEventListener('pointerup', (e) => endDrag(e, true));
  el.addEventListener('pointercancel', (e) => endDrag(e, false));

  update({ stations, currentIndex });

  return { update };
}
