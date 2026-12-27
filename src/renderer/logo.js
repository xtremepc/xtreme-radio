// Loghi delle stazioni: favicon quando c'è e si carica, altrimenti tessera colorata con le iniziali.

const INK = '#1C1D1F';
const WHITE = '#FFFFFF';

// Testo leggibile sul colore della tessera (luminanza relativa WCAG).
export function textColorOn(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex));
  if (!m) return WHITE;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrasto con il bianco contro contrasto con l'inchiostro.
  return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / 0.0687) ? WHITE : INK;
}

// Solo http e https: niente javascript:, data:, file:.
export function safeImageUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const { protocol } = new URL(url.trim());
    return protocol === 'http:' || protocol === 'https:' ? url.trim() : null;
  } catch {
    return null;
  }
}

// "Rai Radio 1" → "RR1", "RTL 102.5" → "RTL": una sigla iniziale (2-4 maiuscole) vale da sola.
export function initials(name) {
  const words = String(name || '').split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  if (!words.length) return '';
  const first = words[0];
  const len = Array.from(first).length;
  if (len >= 2 && len <= 4 && /\p{L}/u.test(first) && first === first.toUpperCase()) {
    return Array.from(first).slice(0, 3).join('');
  }
  return words.slice(0, 3).map((w) => Array.from(w)[0].toUpperCase()).join('');
}

function showImage(el, url) {
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  img.addEventListener('error', () => img.remove());
  img.addEventListener('load', () => {
    img.classList.add('loaded');
  });
  img.src = url;
  el.append(img);
}

// el: il blocco della tessera. Le iniziali restano sotto l'immagine come riserva.
export function renderLogo(el, station, { resolveFavicon } = {}) {
  el.style.backgroundColor = station.color;
  el.style.color = textColorOn(station.color);
  const mark = document.createElement('span');
  mark.className = 'logo-initials';
  mark.textContent = initials(station.name);
  el.replaceChildren(mark);

  const direct = safeImageUrl(station.favicon);
  if (direct) {
    showImage(el, direct);
  } else if (resolveFavicon && station.source === 'it' && station.rbUuid) {
    // Solo le radio italiane (senza logo proprio), e solo quando la tessera entra in vista.
    whenVisible(el, () => {
      resolveFavicon(station).then((url) => {
        const safe = safeImageUrl(url);
        if (safe && !el.querySelector('img')) showImage(el, safe);
      }, () => {});
    });
  }
}

// Un solo osservatore per tutte le tessere; senza IntersectionObserver si parte subito.
let visibility = null;
const pending = new WeakMap();

function whenVisible(el, fn) {
  if (typeof IntersectionObserver !== 'function') {
    fn();
    return;
  }
  if (!visibility) {
    visibility = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        visibility.unobserve(entry.target);
        const run = pending.get(entry.target);
        pending.delete(entry.target);
        run?.();
      }
    }, { rootMargin: '200px' });
  }
  pending.set(el, fn);
  visibility.observe(el);
}

// Logo delle radio italiane (che non ne hanno) letto da Radio Browser: una volta per sessione,
// al massimo `concurrency` richieste insieme.
export function createFaviconResolver({ byUuid, concurrency = 4 }) {
  const cache = new Map();
  const queue = [];
  let active = 0;

  const next = () => {
    while (active < concurrency && queue.length) {
      const { uuid, resolve } = queue.shift();
      active += 1;
      Promise.resolve()
        .then(() => byUuid(uuid))
        .then((s) => (s && typeof s.favicon === 'string' ? s.favicon : ''), () => '')
        .then((favicon) => {
          active -= 1;
          resolve(favicon);
          next();
        });
    }
  };

  return (station) => {
    const uuid = station && station.rbUuid;
    if (!uuid) return Promise.resolve('');
    if (!cache.has(uuid)) {
      cache.set(uuid, new Promise((resolve) => { queue.push({ uuid, resolve }); }));
      next();
    }
    return cache.get(uuid);
  };
}
