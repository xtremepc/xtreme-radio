// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderGrid, textColorOn } from '../../src/renderer/views/grid.js';

const st = (id, name, city, color = '#E30613') => ({
  id, name, city, country: 'Italia', countryCode: 'IT', genre: 'Pop', color,
  streams: ['http://x'], favicon: '', rbUuid: '', source: 'it',
});
const stations = [st('it:rtl', 'RTL 102.5', 'Milano'), st('it:rai1', 'Rai Radio 1', 'Roma', '#F5A400')];
const t = (k, v = {}) => `${k}${v.name ? `:${v.name}` : ''}`;

let container;
beforeEach(() => {
  document.body.innerHTML = '<div id="grid"></div>';
  container = document.getElementById('grid');
});

const opts = (extra = {}) => ({ t, onPlay: vi.fn(), onToggleFavorite: vi.fn(), isFavorite: () => false, currentId: null, ...extra });

describe('renderGrid', () => {
  it('crea una tessera per stazione con nome e città', () => {
    renderGrid(container, stations, opts());
    const tiles = container.querySelectorAll('.tile');
    expect(tiles).toHaveLength(2);
    expect(tiles[0].querySelector('.tile-name').textContent).toBe('RTL 102.5');
    expect(tiles[0].querySelector('.tile-city').textContent).toBe('Milano');
    expect(tiles[1].querySelector('.tile-name').textContent).toBe('Rai Radio 1');
  });

  it('senza logo mostra la tessera colorata con le iniziali, senza immagini', () => {
    renderGrid(container, stations, opts());
    const art = container.querySelector('.tile-art');
    expect(art.style.backgroundColor).toBe('rgb(227, 6, 19)');
    expect(art.textContent).toBe('RTL');
    expect(container.querySelector('img')).toBeNull();
  });

  it('il nome resta testo anche se contiene markup', () => {
    renderGrid(container, [st('x', '<img src=x onerror=alert(1)>', 'Roma')], opts());
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.tile-name').textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('la tessera della stazione corrente ha aria-current="true"', () => {
    renderGrid(container, stations, opts({ currentId: 'it:rai1' }));
    const tiles = container.querySelectorAll('.tile');
    expect(tiles[0].hasAttribute('aria-current')).toBe(false);
    expect(tiles[1].getAttribute('aria-current')).toBe('true');
  });

  it('setCurrent sposta aria-current', () => {
    const grid = renderGrid(container, stations, opts({ currentId: 'it:rai1' }));
    grid.setCurrent('it:rtl');
    const tiles = container.querySelectorAll('.tile');
    expect(tiles[0].getAttribute('aria-current')).toBe('true');
    expect(tiles[1].hasAttribute('aria-current')).toBe(false);
  });

  it('Invio e Spazio sulla tessera chiamano onPlay', () => {
    const o = opts();
    renderGrid(container, stations, o);
    const tile = container.querySelectorAll('.tile')[1];
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    tile.dispatchEvent(space);
    expect(o.onPlay).toHaveBeenCalledTimes(2);
    expect(o.onPlay).toHaveBeenCalledWith(stations[1]);
    expect(space.defaultPrevented).toBe(true);
  });

  it('il clic sulla tessera chiama onPlay, altri tasti no', () => {
    const o = opts();
    renderGrid(container, stations, o);
    const tile = container.querySelector('.tile');
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(o.onPlay).not.toHaveBeenCalled();
    tile.click();
    expect(o.onPlay).toHaveBeenCalledWith(stations[0]);
  });

  it('la tessera è raggiungibile da tastiera e ha un nome accessibile', () => {
    renderGrid(container, stations, opts());
    const tile = container.querySelector('.tile');
    expect(tile.getAttribute('tabindex')).toBe('0');
    expect(tile.getAttribute('role')).toBe('button');
    expect(tile.getAttribute('aria-label')).toBe('grid.play:RTL 102.5');
  });

  it('il pulsante preferito chiama onToggleFavorite e non onPlay', () => {
    const o = opts({ isFavorite: (s) => s.id === 'it:rtl' });
    renderGrid(container, stations, o);
    const favs = container.querySelectorAll('.tile-fav');
    expect(favs[0].getAttribute('aria-pressed')).toBe('true');
    expect(favs[1].getAttribute('aria-pressed')).toBe('false');
    favs[1].click();
    expect(o.onToggleFavorite).toHaveBeenCalledWith(stations[1]);
    expect(o.onPlay).not.toHaveBeenCalled();
  });

  it('elenco vuoto → messaggio', () => {
    renderGrid(container, [], opts());
    expect(container.querySelector('.tile')).toBeNull();
    expect(container.textContent).toContain('grid.empty');
  });

  it('ridisegnando sostituisce le tessere precedenti', () => {
    renderGrid(container, stations, opts());
    renderGrid(container, stations.slice(0, 1), opts());
    expect(container.querySelectorAll('.tile')).toHaveLength(1);
  });
});

describe('append', () => {
  it('aggiunge tessere in coda senza toccare quelle già presenti', () => {
    const grid = renderGrid(container, stations.slice(0, 1), opts({ currentId: 'it:rai1' }));
    const first = container.querySelector('.tile');
    grid.append(stations.slice(1));
    const tiles = container.querySelectorAll('.tile');
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toBe(first);
    expect(tiles[1].getAttribute('aria-current')).toBe('true');
  });
});

describe('syncFavorites', () => {
  it('aggiorna le stelle quando i preferiti cambiano altrove', () => {
    let favs = new Set(['it:rtl']);
    const grid = renderGrid(container, stations, opts({ isFavorite: (s) => favs.has(s.id) }));
    favs = new Set(['it:rai1']);
    grid.syncFavorites();
    const stars = container.querySelectorAll('.tile-fav');
    expect(stars[0].getAttribute('aria-pressed')).toBe('false');
    expect(stars[1].getAttribute('aria-pressed')).toBe('true');
  });
});

describe('textColorOn', () => {
  it('testo chiaro su colori scuri, scuro su colori chiari', () => {
    expect(textColorOn('#0A3D91')).toBe('#FFFFFF');
    expect(textColorOn('#F5A400')).toBe('#1C1D1F');
    expect(textColorOn('nonsense')).toBe('#FFFFFF');
  });
});

describe('filterStations', () => {
  it('cerca in nome, città e genere senza badare a maiuscole e accenti', async () => {
    const { filterStations } = await import('../../src/renderer/views/grid.js');
    const list = [st('a', 'Radio Città', 'Forlì'), st('b', 'RDS', 'Roma')];
    expect(filterStations(list, 'citta').map((s) => s.id)).toEqual(['a']);
    expect(filterStations(list, 'FORLI').map((s) => s.id)).toEqual(['a']);
    expect(filterStations(list, 'pop')).toHaveLength(2);
    expect(filterStations(list, '  ')).toBe(list);
  });
});
