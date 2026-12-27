const os = require('node:os');
const path = require('node:path');
const { app, ipcMain, shell } = require('electron');
const { createStore } = require('./store');
const { createRadioBrowser } = require('./radiobrowser');
const { resolveStream } = require('./playlist');
const { loadItalian } = require('./italian');
const { checkUpdate } = require('./updates');
const { sendReport } = require('./report');

// Lega ogni funzione al canale `xr:<nome>`.
function registerIpc(handlers) {
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(`xr:${name}`, (_event, ...args) => fn(...args));
  }
}

function isHttps(url) {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function registerAppIpc() {
  const store = createStore(path.join(app.getPath('userData'), 'prefs.json'));
  // Variabili solo per i test: XR_OFFLINE=1 niente rete verso il sito, XR_RB_SERVERS server Radio Browser fissi.
  const offline = process.env.XR_OFFLINE === '1';
  const rbServers = (process.env.XR_RB_SERVERS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const rb = createRadioBrowser({ userAgent: `XtremeRadio/${app.getVersion()}`, servers: rbServers });
  // L'errore perde la classe passando da IPC: il codice resta nel messaggio.
  const rbCall = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err && err.code === 'RB_UNAVAILABLE') throw new Error('RB_UNAVAILABLE');
      throw err;
    }
  };
  const userAgent = `XtremeRadio/${app.getVersion()}`;
  const fetchWithAgent = (url, init = {}) => fetch(url, { ...init, headers: { 'User-Agent': userAgent, ...init.headers } });
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
  registerIpc({
    'rb:search': rbCall((q) => rb.search(q && typeof q === 'object' ? q : {})),
    'rb:tags': rbCall((limit) => rb.tags(limit)),
    'rb:countries': rbCall(() => rb.countries()),
    'rb:byUuid': rbCall((uuid) => rb.byUuid(String(uuid))),
    'rb:click': (uuid) => rb.click(String(uuid)),
    resolve: async (url) => {
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return [];
      return resolveStream(url);
    },
    // Il file incluso sta in data/ (dentro l'asar quando l'app è impacchettata).
    'italian:list': (lang) => loadItalian({
      bundledPath: path.join(__dirname, '../../data/italiane.json'),
      cachePath: path.join(app.getPath('userData'), 'italiane-cache.json'),
      // La lingua scelta nelle impostazioni vince su quella del sistema.
      locale: lang === 'it' || lang === 'en' ? lang : app.getLocale(),
      offline,
    }),
    'update:check': async () => {
      const { lastUpdateCheck } = store.get();
      return checkUpdate({
        fetch: fetchWithAgent,
        currentVersion: app.getVersion(),
        lastCheck: lastUpdateCheck,
        now: Date.now(),
        onChecked: () => store.set({ lastUpdateCheck: Date.now() }),
        offline,
      });
    },
    // Il sistema operativo lo decide il processo principale, non la pagina.
    report: async (payload) => {
      const p = payload && typeof payload === 'object' ? payload : {};
      const station = p.station && typeof p.station === 'object' ? p.station : {};
      try {
        await sendReport({
          fetch: fetchWithAgent,
          station: { id: text(station.id, 100), name: text(station.name, 200) },
          streamUrl: text(p.streamUrl, 500),
          error: text(p.error, 200),
          appVersion: app.getVersion(),
          os: `${process.platform} ${os.release()}`,
        });
      } catch {
        throw new Error('REPORT_FAILED');
      }
      return true;
    },
    'store:get': () => store.get(),
    'store:set': (patch) => store.set(patch && typeof patch === 'object' ? patch : {}),
    'app:info': () => ({ version: app.getVersion(), locale: app.getLocale() }),
    openExternal: async (url) => {
      if (typeof url !== 'string' || !isHttps(url)) return false;
      await shell.openExternal(url);
      return true;
    },
  });
}

module.exports = { registerIpc, registerAppIpc, isHttps };
