const path = require('node:path');
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const { resolveDataDir } = require('./paths');

const { registerAppIpc, isHttps } = require('./ipc');
const { withCors } = require('./cors');

app.setPath('userData', resolveDataDir({
  platform: process.platform,
  isPackaged: app.isPackaged,
  env: process.env,
  execPath: process.execPath,
  defaultUserData: app.getPath('userData'),
}));

// Una sola copia dell'app per cartella dati: la seconda riporta in primo piano la prima.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

const INDEX_HTML = path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html');

// Menu dell'app: su Windows nessuno (niente File/Modifica/Visualizza né link a electronjs.org);
// su Mac il minimo: app, Modifica (per la ricerca) e Finestra. Niente ricarica né strumenti di sviluppo.
function setupMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      role: 'appMenu',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      role: 'editMenu',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    { role: 'windowMenu' },
  ]));
}

// Nell'app distribuita: niente ricarica (Ctrl/Cmd+R, F5) né strumenti di sviluppo.
function isBlockedShortcut(input) {
  if (input.type !== 'keyDown') return false;
  const key = String(input.key || '').toLowerCase();
  const mod = input.control || input.meta;
  if (key === 'f5' || key === 'f12') return true;
  if (mod && key === 'r') return true;
  if (mod && (input.shift || input.alt) && ['i', 'j', 'c'].includes(key)) return true;
  return false;
}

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
  const { webContents } = win;
  // Nessuna nuova finestra (window.open, clic centrale, Maiusc+clic): i link https vanno al browser.
  webContents.setWindowOpenHandler(({ url }) => {
    if (isHttps(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  // La pagina resta sempre l'app: un link o un file trascinato non la sostituisce.
  webContents.on('will-navigate', (e) => e.preventDefault());
  webContents.on('will-redirect', (e) => e.preventDefault());
  if (app.isPackaged) {
    webContents.on('before-input-event', (e, input) => { if (isBlockedShortcut(input)) e.preventDefault(); });
  }
  // file:// di proposito: gli stream http:// non devono contare come contenuto misto.
  win.loadFile(INDEX_HTML);
  win.on('page-title-updated', (e) => e.preventDefault());
  return win;
}

function start() {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    setupMenu();
    registerAppIpc();
    // Nessun permesso alla pagina (microfono, posizione, notifiche...): non ne serve nessuno.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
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
}
