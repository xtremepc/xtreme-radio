// Griglia delle stazioni: logo (o tessera colorata con le iniziali), nome e città.
import { renderLogo, textColorOn } from '../logo.js';

export { textColorOn };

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

function createTile(station, { t, onPlay, onToggleFavorite, isFavorite, resolveFavicon }) {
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

  const art = el('div', 'tile-art');
  renderLogo(art, station, { resolveFavicon });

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
  return { item, syncFavorite: () => setFav(!!isFavorite(station)) };
}

export function renderGrid(container, stations, {
  t = (k) => k, onPlay = () => {}, onToggleFavorite = () => {}, isFavorite = () => false, currentId = null,
  emptyText, resolveFavicon,
} = {}) {
  const tileOpts = { t, onPlay, onToggleFavorite, isFavorite, resolveFavicon };
  container.replaceChildren();
  if (!stations.length) {
    container.append(el('p', 'grid-message', emptyText || t('grid.empty')));
    return { setCurrent() {}, append() {}, syncFavorites() {} };
  }
  const list = el('ul', 'tiles');
  list.setAttribute('aria-label', t('grid.label'));
  const syncs = [];
  const add = (s) => {
    const { item, syncFavorite } = createTile(s, tileOpts);
    syncs.push(syncFavorite);
    list.append(item);
    return item;
  };
  for (const s of stations) add(s);
  container.append(list);

  const setCurrent = (id) => {
    list.querySelectorAll('.tile').forEach((tile) => {
      if (tile.dataset.id === id) tile.setAttribute('aria-current', 'true');
      else tile.removeAttribute('aria-current');
    });
  };
  setCurrent(currentId);

  // Aggiunge in coda (pagine successive) senza ridisegnare le tessere già presenti.
  const append = (more) => {
    for (const s of more) {
      const item = add(s);
      if (s.id === currentId) item.querySelector('.tile').setAttribute('aria-current', 'true');
    }
  };
  // Le stelle si aggiornano se i preferiti cambiano da un'altra scheda.
  const syncFavorites = () => syncs.forEach((sync) => sync());
  return { setCurrent: (id) => { currentId = id; setCurrent(id); }, append, syncFavorites };
}
