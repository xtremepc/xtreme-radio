// Il preload è in sandbox: può richiedere solo 'electron'.
const { contextBridge, ipcRenderer } = require('electron');

const call = (name, ...args) => ipcRenderer.invoke(`xr:${name}`, ...args);

// La pagina vede solo window.xr. I task successivi aggiungono qui i metodi.
contextBridge.exposeInMainWorld('xr', {
  store: {
    get: () => call('store:get'),
    set: (patch) => call('store:set', patch),
  },
  app: {
    info: () => call('app:info'),
  },
  rb: {
    search: (q) => call('rb:search', q),
    tags: (limit) => call('rb:tags', limit),
    countries: () => call('rb:countries'),
    byUuid: (uuid) => call('rb:byUuid', uuid),
    click: (uuid) => call('rb:click', uuid),
  },
  italian: {
    list: (lang) => call('italian:list', lang),
  },
  update: {
    check: () => call('update:check'),
  },
  report: (payload) => call('report', payload),
  resolve: (url) => call('resolve', url),
  openExternal: (url) => call('openExternal', url),
});
