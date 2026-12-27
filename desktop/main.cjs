// The web app in a window of its own. It has no access to the computer beyond
// what a web page has, except to update the app (preload.cjs): no Node in the
// page, and links open in the browser.
const { app, BrowserWindow, Menu, nativeTheme, net, protocol, shell } = require('electron');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { startUpdates } = require('./updates.cjs');

const ROOT = path.join(__dirname, 'app');
const HOME = 'app://spendwell/index.html';
/** As high as the app's own top bar, in src/ui/pc.css. */
const TITLE_BAR = 48;
const windowFile = () => path.join(app.getPath('userData'), 'window.json');

// A secure address of its own, because the budget is kept in browser storage that file:// pages do not get.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

function serve(request) {
  const { pathname } = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
  const isInside = file.startsWith(ROOT + path.sep);
  if (!isInside || !existsSync(file)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

function savedWindow() {
  try {
    return JSON.parse(readFileSync(windowFile(), 'utf8'));
  } catch {
    return { width: 1240, height: 820 };
  }
}

/** The window's buttons sit on the app's top bar, so they take its colour. */
function titleBar(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return { color, symbolColor: r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#1d1b20' : '#e6e0e9', height: TITLE_BAR };
}

function open() {
  const { isMaximized, ...bounds } = savedWindow();
  const background = nativeTheme.shouldUseDarkColors ? '#141218' : '#f8f2fa';
  const window = new BrowserWindow({
    ...bounds,
    minWidth: 880,
    minHeight: 560,
    show: false,
    backgroundColor: background,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBar(background),
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  if (isMaximized) window.maximize();
  window.once('ready-to-show', () => window.show());
  window.on('close', () => {
    writeFileSync(windowFile(), JSON.stringify({ ...window.getNormalBounds(), isMaximized: window.isMaximized() }));
  });
  // The page names its colour in <meta name="theme-color">, which changes with the look picked in Settings.
  window.webContents.on('did-change-theme-color', (_event, color) => {
    if (!color || process.platform === 'darwin') return;
    window.setTitleBarOverlay(titleBar(color));
    window.setBackgroundColor(color);
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://spendwell/')) event.preventDefault();
  });
  startUpdates(window);
  void window.loadURL(HOME);
}

// Two copies cannot use the same budget, so a second start brings the first one forward.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    protocol.handle('app', serve);
    // Keeps the usual shortcuts for copying, zooming and reloading, without showing a menu.
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
    open();
  });
}
