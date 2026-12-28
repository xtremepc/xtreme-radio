// Controllo delle nuove versioni: un piccolo file sul sito, al massimo una volta al giorno.
// Il certificato del sito copre solo xtremepc.it: con www l'HTTPS non funziona.
const VERSION_URL = 'https://xtremepc.it/radio/version.json';
const SITE_PREFIX = 'https://xtremepc.it/';
const DEFAULT_PAGE = 'https://xtremepc.it/download#xtreme-radio';
const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

function parse(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// Versioni x.y.z, confronto numero per numero ("0.10.0" è più nuova di "0.9.0").
function isNewer(remote, local) {
  const a = parse(remote);
  const b = parse(local);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

// null = niente da dire (controllato da poco, offline o risposta non valida).
// onChecked scatta solo dopo una risposta valida: così un errore non "consuma" il giorno.
// offline (XR_OFFLINE=1, test di fumo): nessuna richiesta.
async function checkUpdate({
  fetch: doFetch = globalThis.fetch, currentVersion, lastCheck = 0, now = Date.now(), onChecked, url = VERSION_URL,
  offline = false,
}) {
  if (offline || now - lastCheck < DAY_MS) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await doFetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || typeof json !== 'object' || !parse(json.version)) return null;
    onChecked?.();
    const page = typeof json.url === 'string' && json.url.startsWith(SITE_PREFIX) ? json.url : DEFAULT_PAGE;
    return { available: isNewer(json.version, currentVersion), version: json.version, url: page };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { isNewer, checkUpdate, VERSION_URL };
