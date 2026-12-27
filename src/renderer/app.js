// Xtreme Radio: avvio della pagina, schede, ricerca, griglia e lettore.
import Hls from 'hls.js';
import { createI18n, pickLanguage, translateDom } from './i18n.js';
import { renderGrid, filterStations } from './views/grid.js';
import { createPlayer } from './player.js';
import it from './locales/it.json';
import en from './locales/en.json';

const { xr } = window;
const $ = (id) => document.getElementById(id);
const DIAL_LABELS = 7;
const MAX_RECENTS = 30;

const state = {
  tab: 'italy',
  query: '',
  italian: null, // null = in caricamento, [] o elenco = pronto
  italianFailed: false,
  current: null,
  favorites: [],
  recents: [],
  playback: { state: 'idle', station: null },
};

let t = (key) => key;
let grid = null;
let player = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const STATUS_KEYS = { idle: 'now.tuned', loading: 'now.loading', playing: 'now.live', error: 'now.error' };

// Area "in onda": nome grande, stato, città e genere; in errore il motivo.
function showStation(station, playback = 'idle') {
  const name = $('now-name');
  const status = document.querySelector('#now-meta .now-status');
  const detail = document.querySelector('#now-meta .now-detail');
  const report = $('report');
  if (!station) {
    name.textContent = t('now.idle');
    status.textContent = '';
    detail.textContent = t('now.idleHint');
  } else {
    name.textContent = station.name;
    status.textContent = t(STATUS_KEYS[playback]);
    if (playback === 'error') detail.textContent = t('now.errorHint');
    else if (station.genre) detail.textContent = t('now.meta', { city: station.city, genre: station.genre });
    else detail.textContent = t('now.city', { city: station.city });
  }
  report.hidden = !(station && playback === 'error' && station.source === 'it');
  if (!report.hidden) report.setAttribute('aria-label', t('now.reportLabel', { name: station.name }));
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
  const found = stations.findIndex((s) => s.id === state.current?.id);
  const index = Math.max(0, found);
  const count = Math.min(DIAL_LABELS, stations.length);
  const start = Math.min(Math.max(0, index - Math.floor(count / 2)), stations.length - count);
  stations.slice(start, start + count).forEach((s, i) => {
    const label = el('span', start + i === found ? 'on' : '', s.name);
    labels.append(label);
  });
  needle.hidden = found < 0; // la stazione attiva può non essere in questo elenco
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
  grid?.setCurrent(station.id);
  renderDial(visibleStations());
  player.play(station);
  state.recents = [station, ...state.recents.filter((s) => s.id !== station.id)].slice(0, MAX_RECENTS);
  xr.store.set({ lastStation: station, recents: state.recents }).catch(() => {});
}

// Il Task 10 collega qui l'invio della segnalazione di una radio italiana che non va.
function onReport(_station, _error) {}

function onPlayerState(playback) {
  state.playback = playback;
  const { state: now, station } = playback;
  showStation(station, now);
  const active = isActive();
  setOnAir(now === 'playing');
  const knob = $('play');
  knob.dataset.state = active ? 'playing' : 'paused';
  knob.setAttribute('aria-label', t(active ? 'controls.pause' : 'controls.play'));
  updateMediaSession(station, active);
}

// Comandi di sistema (tasti multimediali, Centro di controllo): titolo e play/pausa.
function updateMediaSession(station, active) {
  const session = navigator.mediaSession;
  if (!session) return;
  if (station && session.metadata?.title !== station.name) {
    session.metadata = new MediaMetadata({ title: station.name, artist: t('app.name') });
  }
  session.playbackState = active ? 'playing' : 'paused';
}

function togglePlayback() {
  if (state.playback.station) player.toggle();
  else if (state.current) play(state.current);
}

function setupPlayer(volume) {
  const audio = document.createElement('audio');
  audio.id = 'audio';
  audio.hidden = true;
  document.body.append(audio);
  player = createPlayer({
    audio,
    Hls,
    resolve: xr.resolve,
    click: xr.rb.click,
    byUuid: xr.rb.byUuid,
    onState: onPlayerState,
  });
  player.setVolume(volume);
  $('play').addEventListener('click', togglePlayback);
  $('report').addEventListener('click', () => {
    const { station, error } = state.playback;
    if (station) onReport(station, error);
  });
  const session = navigator.mediaSession;
  if (session) {
    session.setActionHandler('play', () => { if (!isActive()) togglePlayback(); });
    session.setActionHandler('pause', () => { if (isActive()) togglePlayback(); });
  }
}

function isActive() {
  return state.playback.state === 'loading' || state.playback.state === 'playing';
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

// Il volume cambia subito mentre si trascina; si salva quando si rilascia.
function setupVolume(value) {
  const volume = $('volume');
  const paint = () => volume.style.setProperty('--vol', `${volume.value * 100}%`);
  volume.value = String(value);
  volume.addEventListener('input', () => {
    paint();
    player.setVolume(Number(volume.value));
  });
  volume.addEventListener('change', () => {
    xr.store.set({ volume: Number(volume.value) }).catch(() => {});
  });
  paint();
}

async function init() {
  const [prefs, info] = await Promise.all([xr.store.get(), xr.app.info()]);
  const i18n = createI18n({ it, en }, pickLanguage(prefs.language, info.locale));
  t = i18n.t;
  document.documentElement.lang = i18n.lang;
  translateDom(document, t);
  state.favorites = prefs.favorites;
  state.recents = prefs.recents;
  state.current = prefs.lastStation; // mostrata, non fatta partire

  setupTabs();
  setupSearch();
  setupPlayer(prefs.volume);
  setupVolume(prefs.volume);
  showStation(state.current);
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
