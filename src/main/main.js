const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { resolveDataDir } = require('./paths');

// Punto di estensione: i task successivi registrano qui i gestori IPC.
function registerIpcHandlers() {}

app.setPath('userData', resolveDataDir({
  platform: process.platform,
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
  registerIpcHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
