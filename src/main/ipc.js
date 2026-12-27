const path = require('node:path');
const { app, ipcMain, shell } = require('electron');
const { createStore } = require('./store');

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
  registerIpc({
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
