// Scheda Preferiti: due sezioni, i preferiti e le radio ascoltate di recente.
import { renderGrid } from './grid.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function section(id, title, stations, gridOpts, emptyText) {
  const box = el('section', 'library-section');
  const heading = el('h2', 'section-title', title);
  heading.id = id;
  box.setAttribute('aria-labelledby', id);
  const body = el('div');
  box.append(heading, body);
  const grid = stations.length ? renderGrid(body, stations, gridOpts) : null;
  if (!grid) body.append(el('p', 'section-empty', emptyText));
  return { box, grid };
}

// I recenti già tra i preferiti restano in entrambe le sezioni: sono due elenchi diversi.
export function renderLibrary(container, { favorites, recents, t = (k) => k, ...gridOpts }) {
  const opts = { t, ...gridOpts };
  const fav = section('library-favorites', t('library.favorites'), favorites, opts, t('library.favoritesEmpty'));
  const rec = section('library-recents', t('library.recents'), recents, opts, t('library.recentsEmpty'));
  container.replaceChildren(fav.box, rec.box);
  return {
    setCurrent(id) {
      fav.grid?.setCurrent(id);
      rec.grid?.setCurrent(id);
    },
  };
}

// Per la scala: preferiti e poi recenti, senza doppioni.
export function libraryStations(favorites, recents) {
  const seen = new Set();
  return [...favorites, ...recents].filter((s) => (seen.has(s.id) ? false : seen.add(s.id)));
}
