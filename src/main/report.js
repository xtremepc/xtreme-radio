// Segnalazione di una radio italiana che non risponde.
const REPORT_URL = 'https://www.xtremepc.it/radio/segnala.php';
const TIMEOUT_MS = 8000;

const text = (value, max) => String(value ?? '').slice(0, max);

// Invia solo i campi previsti. Lancia REPORT_FAILED se non arriva a destinazione.
async function sendReport({
  fetch: doFetch = globalThis.fetch, station, streamUrl, error, appVersion, os, url = REPORT_URL,
}) {
  if (!station || typeof station.id !== 'string' || !station.id) throw new Error('REPORT_FAILED');
  const body = JSON.stringify({
    stationId: text(station.id, 100),
    stationName: text(station.name, 200),
    streamUrl: text(streamUrl, 500),
    error: text(error, 200),
    appVersion: text(appVersion, 30),
    os: text(os, 100),
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('http');
  } catch {
    throw new Error('REPORT_FAILED');
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { sendReport, REPORT_URL };
