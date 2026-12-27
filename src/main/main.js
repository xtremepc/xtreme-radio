const path = require('node:path');
const { app, BrowserWindow, session } = require('electron');
const { resolveDataDir } = require('./paths');

const { registerAppIpc } = require('./ipc');
const { withCors } = require('./cors');

app.setPath('userData', resolveDataDir({
  platform: process.platform,
  isPackaged: app.isPackaged,
  env: process.env,
  execPath: process.execPath,
  defaultUserData: app.getPath('userData'),
}));

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#D7DADD',
    title: 'Xtreme Radio',
    webPreferences: {
      preload: path.join(__dirname, '..', '..', 'dist', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  // file:// di proposito: gli stream http:// non devono contare come contenuto misto.
  win.loadFile(path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html'));
  win.on('page-title-updated', (e) => e.preventDefault());
  return win;
}

app.whenReady().then(() => {
  registerAppIpc();
  // L'onda legge il suono degli stream: serve il permesso CORS su media e xhr.
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const open = details.resourceType === 'media' || details.resourceType === 'xhr';
    callback({ responseHeaders: open ? withCors(details.responseHeaders) : details.responseHeaders });
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
