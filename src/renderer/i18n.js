// Traduzioni: dizionari piatti { chiave: testo } con segnaposto {nome}.

const FALLBACK = 'en';

function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars && vars[name] != null ? String(vars[name]) : match));
}

// Chiave mancante nella lingua attiva → testo inglese, poi la chiave stessa.
export function createI18n(dicts, lang) {
  const active = dicts[lang] ? lang : FALLBACK;
  const primary = dicts[active] || {};
  const fallback = dicts[FALLBACK] || {};
  const t = (key, vars) => {
    const text = primary[key] ?? fallback[key];
    return typeof text === 'string' ? fill(text, vars) : key;
  };
  return { t, lang: active };
}

// La preferenza salvata vince; altrimenti la lingua del sistema (it* → it, resto → en).
export function pickLanguage(preference, locale) {
  if (preference === 'it' || preference === 'en') return preference;
  return String(locale || '').toLowerCase().startsWith('it') ? 'it' : 'en';
}

// Applica i testi ai nodi con data-i18n, data-i18n-placeholder, data-i18n-label, data-i18n-title.
export function translateDom(root, t) {
  const attrs = { i18nPlaceholder: 'placeholder', i18nLabel: 'aria-label', i18nTitle: 'title' };
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  for (const [dataKey, attr] of Object.entries(attrs)) {
    const sel = `[data-${dataKey.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`;
    root.querySelectorAll(sel).forEach((el) => el.setAttribute(attr, t(el.dataset[dataKey])));
  }
}
