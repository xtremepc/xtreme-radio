// Xtreme Radio: avvio della pagina, schede, ricerca, viste e lettore.
import Hls from 'hls.js';
import { createI18n, pickLanguage, translateDom } from './i18n.js';
import { renderGrid, filterStations } from './views/grid.js';
import { createWorldView } from './views/world.js';
import { createGenresView } from './views/genres.js';
import { renderLibrary, libraryStations } from './views/library.js';
import { createFaviconResolver } from './logo.js';
import { createSettingsDialog, createUpdateNotice } from './views/dialogs.js';
import licenseText from './fonts/OFL.txt';
import appLicenseText from '../../LICENZA.txt';
import { createPlayer } from './player.js';
import { createDial } from './dial.js';
import { createWaveform } from './waveform.js';
import it from './locales/it.json';
import en from './locales/en.json';

const { xr } = window;
const $ = (id) => document.getElementById(id);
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
  reports: new Map(), // id stazione → 'sending' | 'sent' | 'failed'
};

let t = (key) => key;
let view = null; // la vista mostrata ora: espone setCurrent(id)
let world = null;
let genres = null;
let resolveFavicon = null;
let player = null;
let dial = null;
let wave = null;
let i18n = null;
let languagePref = null; // 'it' | 'en' | null (automatica)
let systemLocale = '';
let settingsDialog = null;
let updateNotice = null;
let italianToken = 0; // scarta le risposte di un elenco chiesto in un'altra lingua
let dialStations = []; // l'elenco mostrato nella scala: lo stesso della griglia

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
    else {
      // Le radio del mondo spesso non hanno città: si mostra il paese, e si salta ciò che manca.
      const city = station.city || station.country || '';
      if (city && station.genre) detail.textContent = t('now.meta', { city, genre: station.genre });
      else detail.textContent = t('now.city', { city: city || station.genre || '' });
    }
  }
  report.hidden = !(station && playback === 'error' && station.source === 'it');
  paintReport(station);
  name.title = name.textContent;
}

// Pulsante "Segnala": si disattiva durante l'invio e dopo l'esito positivo.
function paintReport(station) {
  const report = $('report');
  const status = $('report-status');
  const outcome = station && state.reports.get(station.id);
  report.disabled = outcome === 'sending' || outcome === 'sent';
  report.textContent = t(outcome === 'sending' ? 'report.sending' : 'now.report');
  if (!report.hidden) report.setAttribute('aria-label', t('now.reportLabel', { name: station.name }));
  const message = report.hidden ? '' : { sent: 'report.sent', failed: 'report.failed' }[outcome];
  status.textContent = message ? t(message) : '';
  status.dataset.kind = outcome ?? '';
}

function setOnAir(on) {
  const onair = $('onair');
  onair.dataset.state = on ? 'on' : 'off';
  onair.querySelector('.onair-text').textContent = t(on ? 'onair.on' : 'onair.off');
}

// Scala: le stazioni della griglia, centrate su quella attiva (se è in questo elenco).
function renderDial(stations) {
  dialStations = stations;
  dial.update({ stations, currentIndex: stations.findIndex((s) => s.id === state.current?.id) });
}

// Girare la scala fa partire la stazione come un clic sulla tessera.
function setupDial() {
  dial = createDial($('dial'), {
    onTune: (index) => {
      const station = dialStations[index];
      if (station) play(station);
    },
  });
  wave = createWaveform(document.querySelector('#dial .dial-wave'), {
    getSource: () => player?.analyserSource ?? null,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
}

function isFavorite(station) {
  return state.favorites.some((f) => f.id === station.id);
}

async function toggleFavorite(station) {
  state.favorites = isFavorite(station)
    ? state.favorites.filter((f) => f.id !== station.id)
    : [...state.favorites, station];
  if (state.tab === 'favorites') renderView();
  try {
    state.favorites = (await xr.store.set({ favorites: state.favorites })).favorites;
  } catch { /* resta il valore in memoria: si riprova al prossimo cambio */ }
}

// Le radio italiane salvate (preferite, recenti, ultima) possono avere indirizzi vecchi:
// vale sempre la versione dell'elenco caricato, che può essere stato corretto da remoto.
function freshStation(station) {
  if (station?.source !== 'it') return station;
  return state.italian?.find((s) => s.id === station.id) ?? station;
}

function play(station) {
  station = freshStation(station);
  state.current = station;
  view?.setCurrent(station.id);
  renderDial(visibleStations());
  player.play(station);
}

// Recenti e ultima stazione si aggiornano solo quando la radio suona davvero,
// non mentre si gira la scala passando sopra le stazioni.
function remember(station) {
  state.recents = [station, ...state.recents.filter((s) => s.id !== station.id)].slice(0, MAX_RECENTS);
  xr.store.set({ lastStation: station, recents: state.recents }).catch(() => {});
}

// Segnalazione di una radio italiana che non risponde (il sistema operativo lo aggiunge il main).
async function onReport(station) {
  if (['sending', 'sent'].includes(state.reports.get(station.id))) return;
  state.reports.set(station.id, 'sending');
  paintReport(station);
  try {
    await xr.report({
      station: { id: station.id, name: station.name },
      streamUrl: player.lastUrl || station.streams?.[0] || '',
      error: 'no-working-stream',
    });
    state.reports.set(station.id, 'sent');
  } catch {
    state.reports.set(station.id, 'failed');
  }
  if (state.playback.station?.id === station.id) paintReport(station);
}

function onPlayerState(playback) {
  const before = state.playback;
  state.playback = playback;
  const { state: now, station } = playback;
  if (now === 'playing' && !(before.state === 'playing' && before.station === station)) remember(station);
  showStation(station, now);
  const active = isActive();
  setOnAir(now === 'playing');
  if (now === 'playing') wave.start();
  else wave.stop();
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
    const { station } = state.playback;
    if (station) onReport(station);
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

// Le stazioni mostrate nella scheda corrente: la scala segue sempre questo elenco.
function visibleStations() {
  switch (state.tab) {
    case 'italy': return state.italian ? filterStations(state.italian, state.query) : [];
    case 'world': return world.stations();
    case 'favorites': return libraryStations(state.favorites, state.recents);
    default: return [];
  }
}

const gridOptions = () => ({
  t,
  onPlay: play,
  onToggleFavorite: toggleFavorite,
  isFavorite,
  resolveFavicon,
  currentId: state.current?.id ?? null,
});

function showMessage(title, text) {
  const box = el('div', 'grid-message');
  if (title) box.append(el('b', '', title));
  box.append(document.createTextNode(text));
  $('grid').replaceChildren(box);
  view = null;
}

function renderView() {
  if (state.tab === 'world') {
    world.setQuery(state.query);
    world.mount();
    view = world;
  } else if (state.tab === 'genres') {
    genres.mount();
    view = null;
  } else if (state.tab === 'favorites') {
    view = renderLibrary($('grid'), { ...gridOptions(), favorites: state.favorites, recents: state.recents });
  } else if (state.italianFailed) {
    showMessage('', t('grid.error'));
  } else if (!state.italian) {
    showMessage('', t('grid.loading'));
  } else {
    view = renderGrid($('grid'), visibleStations(), {
      ...gridOptions(),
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

// La barra in alto cerca nella scheda corrente: Italia filtra l'elenco, le altre chiedono a Radio Browser.
function setupSearch() {
  $('search').addEventListener('input', (e) => {
    state.query = e.target.value;
    if (state.tab === 'italy') renderView();
    else if (state.tab === 'world') world.setQuery(state.query);
    else selectTab('world');
  });
}

// Un genere apre Mondo con quel filtro e la ricerca vuota.
function openGenre(name) {
  state.query = '';
  $('search').value = '';
  world.setTag(name);
  selectTab('world');
}

function setupViews(lang) {
  world?.destroy();
  resolveFavicon = createFaviconResolver({ byUuid: xr.rb.byUuid, concurrency: 4 });
  world = createWorldView($('grid'), {
    rb: xr.rb,
    t,
    lang,
    onPlay: play,
    onToggleFavorite: toggleFavorite,
    isFavorite,
    resolveFavicon,
    getCurrentId: () => state.current?.id ?? null,
    onResults: (stations) => { if (state.tab === 'world') renderDial(stations); },
  });
  genres = createGenresView($('grid'), { rb: xr.rb, t, lang, onPick: openGenre });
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

// Applica la lingua a tutta la pagina. Le viste con filtri propri si ricreano.
function applyLanguage() {
  i18n = createI18n({ it, en }, pickLanguage(languagePref, systemLocale));
  t = i18n.t;
  document.documentElement.lang = i18n.lang;
  translateDom(document, t);
}

// Carica l'elenco italiano nella lingua attiva: i generi seguono la lingua scelta.
async function loadItalian() {
  const token = (italianToken += 1);
  const lang = i18n.lang;
  state.italian = null;
  state.italianFailed = false;
  if (state.tab === 'italy') renderView();
  try {
    const list = (await xr.italian.list(lang)).stations;
    if (token === italianToken) {
      state.italian = list;
      state.current = freshStation(state.current);
      if (!state.playback.station) showStation(state.current);
    }
  } catch {
    if (token === italianToken) state.italianFailed = true;
  }
  if (token === italianToken) renderView();
}

async function changeLanguage(pref) {
  const before = i18n.lang;
  languagePref = pref;
  xr.store.set({ language: pref }).catch(() => {});
  applyLanguage();
  setupViews(i18n.lang);
  settingsDialog.refresh(t);
  updateNotice.refresh(t);
  showStation(state.playback.station ?? state.current, state.playback.station ? state.playback.state : 'idle');
  setOnAir(state.playback.state === 'playing');
  $('play').setAttribute('aria-label', t(isActive() ? 'controls.pause' : 'controls.play'));
  renderView();
  if (i18n.lang !== before) await loadItalian();
}

// Controllo discreto all'avvio: offline o in errore non si vede nulla.
async function checkForUpdate() {
  try {
    const result = await xr.update.check();
    if (result?.available) updateNotice.show(result, t);
  } catch { /* nessun avviso */ }
}

async function init() {
  const [prefs, info] = await Promise.all([xr.store.get(), xr.app.info()]);
  languagePref = prefs.language;
  systemLocale = info.locale;
  applyLanguage();
  state.favorites = prefs.favorites;
  state.recents = prefs.recents;
  state.current = prefs.lastStation; // mostrata, non fatta partire

  setupViews(i18n.lang);
  setupTabs();
  setupSearch();
  setupDial();
  setupPlayer(prefs.volume);
  setupVolume(prefs.volume);
  settingsDialog = createSettingsDialog({
    t,
    openExternal: xr.openExternal,
    version: info.version,
    licenseText,
    appLicenseText,
    getPreference: () => languagePref,
    onLanguage: changeLanguage,
  });
  updateNotice = createUpdateNotice({ openExternal: xr.openExternal });
  showStation(state.current);
  setOnAir(false);
  renderView();

  checkForUpdate();
  // Una sola volta per sessione (e di nuovo se cambia la lingua): offline può richiedere fino a 5 s.
  await loadItalian();
}

init();
