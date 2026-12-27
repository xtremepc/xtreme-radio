// Xtreme Radio: avvio della pagina, schede, ricerca e griglia.
import { createI18n, pickLanguage, translateDom } from './i18n.js';
import { renderGrid, filterStations } from './views/grid.js';
import it from './locales/it.json';
import en from './locales/en.json';

const { xr } = window;
const $ = (id) => document.getElementById(id);
const DIAL_LABELS = 7;

const state = {
  tab: 'italy',
  query: '',
  italian: null, // null = in caricamento, [] o elenco = pronto
  italianFailed: false,
  current: null,
  favorites: [],
};

let t = (key) => key;
let grid = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Area "in onda": nome grande, stato, città e genere.
function showStation(station) {
  const name = $('now-name');
  const status = document.querySelector('#now-meta .now-status');
  const detail = document.querySelector('#now-meta .now-detail');
  if (!station) {
    name.textContent = t('now.idle');
    status.textContent = '';
    detail.textContent = t('now.idleHint');
  } else {
    name.textContent = station.name;
    status.textContent = t('now.tuned');
    detail.textContent = station.genre
      ? t('now.meta', { city: station.city, genre: station.genre })
      : t('now.city', { city: station.city });
  }
  name.title = name.textContent;
}

function setOnAir(on) {
  const onair = $('onair');
  onair.dataset.state = on ? 'on' : 'off';
  onair.querySelector('.onair-text').textContent = t(on ? 'onair.on' : 'onair.off');
}

// Anteprima statica della scala: fino a 7 nomi centrati sulla stazione attiva.
// Il Task 8 la sostituisce con la scala che si gira e l'onda.
function renderDial(stations) {
  const labels = document.querySelector('#dial .dial-labels');
  const needle = document.querySelector('#dial .dial-needle');
  labels.replaceChildren();
  if (!stations.length) {
    needle.hidden = true;
    return;
  }
  const index = Math.max(0, stations.findIndex((s) => s.id === state.current?.id));
  const count = Math.min(DIAL_LABELS, stations.length);
  const start = Math.min(Math.max(0, index - Math.floor(count / 2)), stations.length - count);
  stations.slice(start, start + count).forEach((s, i) => {
    const label = el('span', start + i === index && state.current ? 'on' : '', s.name);
    labels.append(label);
  });
  needle.hidden = false;
  needle.parentElement.style.setProperty('--needle', `${((index - start + 0.5) / count) * 100}%`);
}

function isFavorite(station) {
  return state.favorites.some((f) => f.id === station.id);
}

async function toggleFavorite(station) {
  state.favorites = isFavorite(station)
    ? state.favorites.filter((f) => f.id !== station.id)
    : [...state.favorites, station];
  try {
    state.favorites = (await xr.store.set({ favorites: state.favorites })).favorites;
  } catch { /* resta il valore in memoria: si riprova al prossimo cambio */ }
}

function play(station) {
  state.current = station;
  showStation(station);
  grid?.setCurrent(station.id);
  renderDial(visibleStations());
}

function visibleStations() {
  return state.tab === 'italy' && state.italian ? filterStations(state.italian, state.query) : [];
}

function showMessage(title, text) {
  const box = el('div', 'grid-message');
  if (title) box.append(el('b', '', title));
  box.append(document.createTextNode(text));
  $('grid').replaceChildren(box);
  grid = null;
}

function renderView() {
  if (state.tab !== 'italy') {
    showMessage(t(`placeholder.${state.tab}`), t('placeholder.soon'));
    renderDial([]);
    return;
  }
  if (state.italianFailed) {
    showMessage('', t('grid.error'));
  } else if (!state.italian) {
    showMessage('', t('grid.loading'));
  } else {
    const stations = visibleStations();
    grid = renderGrid($('grid'), stations, {
      t,
      onPlay: play,
      onToggleFavorite: toggleFavorite,
      isFavorite,
      currentId: state.current?.id ?? null,
      emptyText: state.query ? t('search.empty', { query: state.query.trim() }) : undefined,
    });
  }
  renderDial(visibleStations());
}

function selectTab(name, { focus = false } = {}) {
  state.tab = name;
  document.querySelectorAll('#tabs [role="tab"]').forEach((tab) => {
    const on = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on) {
      $('grid').setAttribute('aria-labelledby', tab.id);
      if (focus) tab.focus();
    }
  });
  renderView();
}

function setupTabs() {
  const tabs = [...document.querySelectorAll('#tabs [role="tab"]')];
  tabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
  $('tabs').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex((tab) => tab.dataset.tab === state.tab);
    selectTab(tabs[(i + step + tabs.length) % tabs.length].dataset.tab, { focus: true });
  });
}

function setupSearch() {
  $('search').addEventListener('input', (e) => {
    state.query = e.target.value;
    if (state.tab !== 'italy') selectTab('italy');
    else renderView();
  });
}

// Solo l'aspetto del cursore: il lettore (Task 7) collega il volume vero.
function setupVolume(value) {
  const volume = $('volume');
  const paint = () => volume.style.setProperty('--vol', `${volume.value * 100}%`);
  volume.value = String(value);
  volume.addEventListener('input', paint);
  paint();
}

async function init() {
  const [prefs, info] = await Promise.all([xr.store.get(), xr.app.info()]);
  const i18n = createI18n({ it, en }, pickLanguage(prefs.language, info.locale));
  t = i18n.t;
  document.documentElement.lang = i18n.lang;
  translateDom(document, t);
  state.favorites = prefs.favorites;

  setupTabs();
  setupSearch();
  setupVolume(prefs.volume);
  showStation(null);
  setOnAir(false);
  renderView();

  // Una sola volta per sessione: offline può richiedere fino a 5 s.
  try {
    state.italian = (await xr.italian.list()).stations;
  } catch {
    state.italianFailed = true;
  }
  renderView();
}

init();
