const path = require('node:path');
const { app, ipcMain, shell } = require('electron');
const { createStore } = require('./store');
const { createRadioBrowser } = require('./radiobrowser');
const { resolveStream } = require('./playlist');
const { loadItalian } = require('./italian');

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
  const rb = createRadioBrowser({ userAgent: `XtremeRadio/${app.getVersion()}` });
  // L'errore perde la classe passando da IPC: il codice resta nel messaggio.
  const rbCall = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err && err.code === 'RB_UNAVAILABLE') throw new Error('RB_UNAVAILABLE');
      throw err;
    }
  };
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
    'italian:list': () => loadItalian({
      bundledPath: path.join(__dirname, '../../data/italiane.json'),
      cachePath: path.join(app.getPath('userData'), 'italiane-cache.json'),
      locale: app.getLocale(),
    }),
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
