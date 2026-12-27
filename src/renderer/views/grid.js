// Griglia delle stazioni: tessera colorata con il nome (il logo arriva più avanti), nome e città.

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

// Filtro locale per nome, città e genere; ignora maiuscole e accenti.
export function filterStations(stations, query) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(query).trim();
  if (!q) return stations;
  return stations.filter((s) => norm(`${s.name} ${s.city} ${s.genre}`).includes(q));
}

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.6l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/></svg>';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function createTile(station, { t, onPlay, onToggleFavorite, isFavorite }) {
  const item = el('li', 'tile-item');

  const tile = el('div', 'tile');
  tile.setAttribute('role', 'button');
  tile.tabIndex = 0;
  tile.dataset.id = station.id;
  tile.setAttribute('aria-label', t('grid.play', { name: station.name }));
  tile.addEventListener('click', () => onPlay(station));
  tile.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onPlay(station);
  });

  // Il blocco colorato ospiterà il logo (un <img>) quando arriverà.
  const art = el('div', 'tile-art');
  art.style.backgroundColor = station.color;
  art.style.color = textColorOn(station.color);
  art.append(el('span', 'tile-art-name', station.name));

  tile.append(art, el('span', 'tile-name', station.name), el('span', 'tile-city', station.city));

  const fav = el('button', 'tile-fav');
  fav.type = 'button';
  fav.innerHTML = STAR;
  const setFav = (on) => {
    fav.setAttribute('aria-pressed', String(on));
    fav.setAttribute('aria-label', t(on ? 'grid.favoriteRemove' : 'grid.favoriteAdd'));
    fav.title = fav.getAttribute('aria-label');
  };
  setFav(!!isFavorite(station));
  fav.addEventListener('click', (e) => {
    e.stopPropagation();
    onToggleFavorite(station);
    setFav(!!isFavorite(station));
  });

  item.append(tile, fav);
  return item;
}

export function renderGrid(container, stations, {
  t = (k) => k, onPlay = () => {}, onToggleFavorite = () => {}, isFavorite = () => false, currentId = null,
  emptyText,
} = {}) {
  container.replaceChildren();
  if (!stations.length) {
    container.append(el('p', 'grid-message', emptyText || t('grid.empty')));
    return { setCurrent() {} };
  }
  const list = el('ul', 'tiles');
  list.setAttribute('aria-label', t('grid.label'));
  for (const s of stations) list.append(createTile(s, { t, onPlay, onToggleFavorite, isFavorite }));
  container.append(list);

  const setCurrent = (id) => {
    list.querySelectorAll('.tile').forEach((tile) => {
      if (tile.dataset.id === id) tile.setAttribute('aria-current', 'true');
      else tile.removeAttribute('aria-current');
    });
  };
  setCurrent(currentId);
  return { setCurrent };
}
