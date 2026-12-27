// Test di fumo: l'app vera, senza rete (XR_OFFLINE=1) e con una cartella dati temporanea.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { test, expect, _electron: electron } = require('@playwright/test');

const ROOT = path.join(__dirname, '..', '..');
const BUNDLED_COUNT = require('../../data/italiane.json').stations.length;

// Un WAV di 0,1 s di silenzio: basta per provare la lettura del suono da un altro indirizzo.
function silentWav(seconds = 0.1, rate = 8000) {
  const samples = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf;
}

let app;
let page;
let userData;
let server;
let audioUrl;

test.beforeAll(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'xr-smoke-'));
  // Lingua fissata a italiano; una cache con revisione altissima che in offline va ignorata.
  fs.writeFileSync(path.join(userData, 'prefs.json'), JSON.stringify({ language: 'it' }));
  fs.writeFileSync(path.join(userData, 'italiane-cache.json'), JSON.stringify({
    revision: 999999,
    stations: [{ id: 'cache', name: 'Solo cache', streams: ['https://cache.example/live'], rbUuid: '' }],
  }));

  // Server locale che risponde SENZA intestazioni CORS.
  const wav = silentWav();
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
    res.end(wav);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  audioUrl = `http://127.0.0.1:${server.address().port}/silenzio.wav`;

  const env = { ...process.env, XR_OFFLINE: '1', XR_USER_DATA: userData, XR_RB_SERVERS: 'http://127.0.0.1:9' };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: [ROOT], env });
  page = await app.firstWindow();
});

test.afterAll(async () => {
  await app?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  fs.rmSync(userData, { recursive: true, force: true });
});

test('la finestra si chiama Xtreme Radio', async () => {
  await expect(page).toHaveTitle('Xtreme Radio');
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
  expect(title).toBe('Xtreme Radio');
});

test('la pagina vede window.xr e le preferenze passano dal preload in sandbox', async () => {
  const prefs = await page.evaluate(async () => ({
    keys: Object.keys(window.xr).sort(),
    prefs: await window.xr.store.get(),
    node: typeof window.require,
  }));
  expect(prefs.keys).toContain('store');
  expect(prefs.node).toBe('undefined');
  expect(prefs.prefs.language).toBe('it');
  expect(prefs.prefs.volume).toBeGreaterThanOrEqual(0);
});

test('offline: la scheda Italia mostra solo le radio incluse, senza richieste remote', async () => {
  // Registra ogni fetch del processo principale, poi ricarica la pagina.
  await app.evaluate(() => {
    globalThis.__xrRequests = [];
    if (!globalThis.__xrFetch) {
      globalThis.__xrFetch = globalThis.fetch;
      globalThis.fetch = (url, init) => {
        globalThis.__xrRequests.push(String(url));
        return globalThis.__xrFetch(url, init);
      };
    }
  });
  await page.reload();
  await expect(page.locator('#grid .tile')).toHaveCount(BUNDLED_COUNT);
  expect(BUNDLED_COUNT).toBe(21);
  expect(await page.evaluate(() => window.xr.update.check())).toBeNull();
  const requests = await app.evaluate(() => globalThis.__xrRequests);
  expect(requests.filter((u) => !u.startsWith('http://127.0.0.1:'))).toEqual([]);
});

test('la scala ha la lancetta', async () => {
  await expect(page.locator('#dial .dial-needle')).toHaveCount(1);
});

test('Radio Browser irraggiungibile: errore RB_UNAVAILABLE', async () => {
  const message = await page.evaluate(() => window.xr.rb.tags(5).then(() => 'ok', (err) => String(err.message)));
  expect(message).toContain('RB_UNAVAILABLE');
});

test('il suono di un server senza CORS si legge lo stesso', async () => {
  const result = await page.evaluate(async (url) => {
    const res = await fetch(url, { mode: 'cors' });
    const bytes = (await res.arrayBuffer()).byteLength;
    const media = await new Promise((resolve) => {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.oncanplay = () => resolve('canplay');
      audio.onerror = () => resolve(`error ${audio.error?.code}`);
      audio.src = `${url}?media`;
    });
    return { status: res.status, cors: res.headers.get('access-control-allow-origin'), bytes, media };
  }, audioUrl);
  expect(result).toEqual({ status: 200, cors: '*', bytes: 44 + 1600, media: 'canplay' });
});

test('in inglese la scheda diventa Italy', async () => {
  await expect(page.locator('#tab-italy')).toHaveText('Italia');
  await page.click('#settings');
  await page.locator('#settings-dialog label', { hasText: 'English' }).click();
  await expect(page.locator('#tab-italy')).toHaveText('Italy');
  await expect(page.locator('#grid .tile')).toHaveCount(21);
});

// Ultimo test: dopo una navigazione bloccata Playwright resta in attesa che "finisca".
test('la pagina non apre finestre né cambia indirizzo', async () => {
  // I link https vanno al browser di sistema: qui si registrano invece di aprirli.
  await app.evaluate(({ shell }) => {
    globalThis.__xrOpened = [];
    shell.openExternal = async (url) => { globalThis.__xrOpened.push(url); };
  });
  const before = page.url();
  expect(before).toMatch(/^file:\/\/.*\/index\.html$/);
  const opened = await page.evaluate(() => window.open('https://example.com/') === null);
  expect(opened).toBe(true);
  await page.evaluate(() => window.open('file:///etc/hosts'));
  await page.evaluate(() => { location.href = 'https://example.com/'; });
  await page.evaluate(() => { location.href = 'file:///etc/hosts'; });
  await page.waitForTimeout(500);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  expect(page.url()).toBe(before);
  expect(await page.evaluate(() => typeof window.xr)).toBe('object');
  expect(await app.evaluate(() => globalThis.__xrOpened)).toEqual(['https://example.com/']);
});
