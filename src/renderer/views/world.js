// Scheda Mondo: ricerca su Radio Browser con filtri paese, genere e lingua, a pagine da 60.
import { renderGrid } from './grid.js';

const PAGE_SIZE = 60;

// Lingue proposte: codice ISO (per il nome tradotto) → nome usato da Radio Browser.
const LANGUAGES = {
  it: 'italian', en: 'english', es: 'spanish', fr: 'french', de: 'german', pt: 'portuguese',
  nl: 'dutch', pl: 'polish', el: 'greek', ru: 'russian', tr: 'turkish', ar: 'arabic',
  hi: 'hindi', zh: 'chinese', ja: 'japanese', ko: 'korean',
};

export const isUnavailable = (err) => String(err?.message).includes('RB_UNAVAILABLE');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const capitalize = (s) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);

function displayName(lang, type, code) {
  try {
    return new Intl.DisplayNames([lang], { type }).of(code);
  } catch {
    return '';
  }
}

function option(value, label) {
  const o = el('option', '', label);
  o.value = value;
  return o;
}

function createSelect(name, label, allLabel) {
  const wrap = el('label', 'filter');
  const select = el('select');
  select.name = name;
  select.setAttribute('aria-label', label);
  select.append(option('', allLabel));
  wrap.append(select);
  return { wrap, select };
}

// Sostituisce le opzioni tenendo la prima ("tutti") e il valore scelto, anche se non è in elenco.
function fillSelect(select, items) {
  const keep = select.value;
  const all = select.options[0];
  select.replaceChildren(all, ...items.map(([value, label]) => option(value, label)));
  if (keep && !items.some(([v]) => v === keep)) select.append(option(keep, capitalize(keep)));
  select.value = keep;
}

export function createWorldView(container, {
  rb, t = (k) => k, lang = 'en', onPlay = () => {}, onToggleFavorite = () => {}, isFavorite = () => false,
  resolveFavicon, onResults = () => {}, getCurrentId = () => null, debounceMs = 350,
} = {}) {
  const root = el('div', 'world');
  const filters = el('div', 'filters');
  const country = createSelect('country', t('world.country'), t('world.anyCountry'));
  const tag = createSelect('tag', t('world.genre'), t('world.anyGenre'));
  const language = createSelect('language', t('world.language'), t('world.anyLanguage'));
  filters.append(country.wrap, tag.wrap, language.wrap);
  const results = el('div', 'world-results');
  const footer = el('div', 'world-footer');
  root.append(filters, results, footer);

  fillSelect(language.select, Object.entries(LANGUAGES)
    .map(([code, rbName]) => [rbName, capitalize(displayName(lang, 'language', code)) || capitalize(rbName)])
    .sort((a, b) => a[1].localeCompare(b[1], lang)));

  let query = '';
  let stations = [];
  let grid = null;
  let seq = 0; // ogni nuova ricerca invalida le risposte precedenti
  let offset = 0;
  let loading = false;
  let done = false;
  let searched = false;
  let timer = null;
  let optionsState = 'idle'; // idle | loading | ready

  const gridOpts = () => ({
    t, onPlay, onToggleFavorite, isFavorite, resolveFavicon, currentId: getCurrentId(),
  });

  function params(at) {
    const p = { offset: at, limit: PAGE_SIZE };
    if (query.trim()) p.name = query.trim();
    if (country.select.value) p.countryCode = country.select.value;
    if (tag.select.value) p.tag = tag.select.value;
    if (language.select.value) p.language = language.select.value;
    return p;
  }

  function message(target, text, retry) {
    const box = el('div', 'grid-message');
    box.append(document.createTextNode(text));
    if (retry) {
      const button = el('button', 'retry', t('world.retry'));
      button.type = 'button';
      button.addEventListener('click', retry);
      box.append(button);
    }
    target.replaceChildren(box);
  }

  // Sentinella in fondo: quando entra in vista carica la pagina successiva.
  const sentinel = el('div', 'world-sentinel');
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore();
    }, { root: container, rootMargin: '0px 0px 400px 0px' })
    : null;

  // Ri-osservare fa ripartire il controllo: se la pagina non riempie lo spazio, si carica ancora.
  function watchSentinel() {
    if (!observer) return;
    observer.unobserve(sentinel);
    if (!done && stations.length) observer.observe(sentinel);
  }

  async function search() {
    clearTimeout(timer);
    const mine = ++seq;
    searched = true;
    loading = true;
    done = false;
    offset = 0;
    observer?.unobserve(sentinel);
    footer.replaceChildren();
    message(results, t('world.loading'));
    try {
      const page = await rb.search(params(0));
      if (mine !== seq) return;
      stations = page;
      offset = page.length;
      done = page.length < PAGE_SIZE;
      if (!page.length) {
        grid = null;
        message(results, t('world.empty'));
      } else {
        grid = renderGrid(results, page, gridOpts());
        footer.replaceChildren(sentinel);
      }
    } catch (err) {
      if (mine !== seq) return;
      stations = [];
      grid = null;
      message(results, t(isUnavailable(err) ? 'world.unavailable' : 'world.error'), () => search());
    } finally {
      if (mine === seq) loading = false;
    }
    if (mine !== seq) return;
    onResults(stations);
    watchSentinel();
  }

  async function loadMore() {
    if (loading || done || !grid) return;
    const mine = seq;
    loading = true;
    footer.replaceChildren(el('p', 'world-more', t('world.loadingMore')), sentinel);
    try {
      const page = await rb.search(params(offset));
      if (mine !== seq) return;
      const known = new Set(stations.map((s) => s.id));
      const fresh = page.filter((s) => !known.has(s.id));
      stations = stations.concat(fresh);
      offset += page.length;
      done = page.length < PAGE_SIZE;
      grid.append(fresh);
      footer.replaceChildren(sentinel);
      onResults(stations);
    } catch (err) {
      if (mine !== seq) return;
      const box = el('div', 'world-more');
      footer.replaceChildren(box);
      message(box, t(isUnavailable(err) ? 'world.unavailable' : 'world.error'), () => {
        footer.replaceChildren(sentinel);
        loadMore();
      });
      return;
    } finally {
      if (mine === seq) loading = false;
    }
    if (mine === seq) watchSentinel();
  }

  // Paesi e generi si chiedono una volta; se falliscono si riprova alla prossima apertura.
  async function loadOptions() {
    if (optionsState !== 'idle') return;
    optionsState = 'loading';
    const [countries, tags] = await Promise.allSettled([rb.countries(), rb.tags(40)]);
    if (countries.status === 'fulfilled') {
      fillSelect(country.select, countries.value
        .filter((c) => c.code && c.count > 0)
        .map((c) => [c.code, displayName(lang, 'region', c.code) || c.name])
        .sort((a, b) => a[1].localeCompare(b[1], lang)));
    }
    if (tags.status === 'fulfilled') {
      fillSelect(tag.select, tags.value.filter((g) => g.name).map((g) => [g.name, capitalize(g.name)]));
    }
    optionsState = countries.status === 'fulfilled' && tags.status === 'fulfilled' ? 'ready' : 'idle';
  }

  for (const { select } of [country, tag, language]) select.addEventListener('change', () => search());

  return {
    mount() {
      container.replaceChildren(root);
      loadOptions();
      if (!searched) search();
      else {
        grid?.syncFavorites();
        grid?.setCurrent(getCurrentId());
        watchSentinel();
      }
    },
    // Dalla barra in alto: aspetta che si smetta di scrivere.
    setQuery(q) {
      if (q === query) return;
      query = q;
      if (!searched) return; // la prima ricerca parte con mount()
      clearTimeout(timer);
      timer = setTimeout(() => search(), debounceMs);
    },
    // Dalla scheda Generi: solo quel genere, gli altri filtri azzerati.
    setTag(name) {
      query = '';
      country.select.value = '';
      language.select.value = '';
      if (![...tag.select.options].some((o) => o.value === name)) tag.select.append(option(name, capitalize(name)));
      tag.select.value = name;
      search();
    },
    stations: () => stations,
    setCurrent(id) { grid?.setCurrent(id); },
    // Quando la vista viene sostituita (cambio lingua): niente osservatore né risposte orfane.
    destroy() {
      clearTimeout(timer);
      seq += 1;
      observer?.disconnect();
    },
  };
}
