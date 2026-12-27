// Updates from inside the app. electron-updater reads the newest release of the
// public updates repository (set in build.cjs), which holds installers and no source.
const { app, ipcMain, shell } = require('electron');
const { CancellationToken, autoUpdater } = require('electron-updater');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const EVERY = 4 * 60 * 60_000;
const DOWNLOAD_PAGE = 'https://github.com/igobyharshy/spendwell-updates/releases/latest';
// The portable app is one file the user put somewhere, so there is no installer to run for it.
const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
const settingsFile = () => path.join(app.getPath('userData'), 'updates.json');

let window = null;
let token = null;
/** Someone is waiting for the answer, so a failure is worth saying. */
let isAsked = false;
let installsWhenReady = false;
const view = {
  kind: isPortable ? 'portable' : 'installed',
  automatic: true,
  status: 'idle',
  latest: null,
  progress: 0,
  isQuiet: false,
  error: null,
  checkedAt: null,
};

function set(change) {
  Object.assign(view, change);
  if (window && !window.isDestroyed()) window.webContents.send('updates:change', view);
}

function fail(error) {
  if (view.status === 'idle') return; // Cancelled.
  const wasDownloading = view.status === 'downloading';
  const message = String(error?.message ?? error);
  console.error('Update failed:', message);
  if (!isAsked) return set({ status: 'idle', isQuiet: false });
  set({
    status: 'failed',
    isQuiet: false,
    error: /ENOSPC/.test(message)
      ? { title: 'Not enough space', hint: 'Free some up on this computer' }
      : { title: wasDownloading ? 'Download stopped' : 'Couldn’t check for updates', hint: 'Check your connection' },
  });
}

function check(isByHand) {
  if (view.status !== 'idle' && view.status !== 'failed') return;
  isAsked = isByHand;
  set({ status: 'checking', error: null });
  autoUpdater.checkForUpdates().catch(() => {}); // The 'error' event reports it.
}

function download(isQuiet) {
  isAsked = !isQuiet;
  installsWhenReady = !isQuiet;
  token = new CancellationToken();
  set({ status: 'downloading', progress: 0, isQuiet, error: null });
  autoUpdater.downloadUpdate(token).catch(() => {});
}

function install() {
  set({ status: 'installing', isQuiet: false });
  // Long enough to read that it is about to close. Then the installer opens the new version.
  setTimeout(() => autoUpdater.quitAndInstall(false, true), 1200);
}

const actions = {
  view: () => view,
  check: () => check(true),
  update() {
    if (!view.latest) return;
    if (isPortable) return void shell.openExternal(DOWNLOAD_PAGE);
    if (view.status === 'ready') install();
    else if (view.status === 'downloading') {
      isAsked = true;
      installsWhenReady = true;
      set({ isQuiet: false });
    } else if (view.status === 'idle' || view.status === 'failed') download(false);
  },
  cancel() {
    if (view.status !== 'downloading') return;
    set({ status: 'idle', isQuiet: false });
    token?.cancel();
  },
  setAutomatic(automatic) {
    writeFileSync(settingsFile(), JSON.stringify({ automatic: automatic === true }));
    set({ automatic: automatic === true });
    if (view.automatic && view.latest && view.status === 'idle' && !isPortable) download(true);
  },
};

exports.startUpdates = function startUpdates(mainWindow) {
  window = mainWindow;
  // Run from source there is nothing to update, and the page shows no update settings.
  if (!app.isPackaged) return;
  try {
    view.automatic = JSON.parse(readFileSync(settingsFile(), 'utf8')).automatic !== false;
  } catch { /* Not chosen yet. */ }

  ipcMain.handle('updates', (event, name, value) => {
    if (!event.senderFrame?.url.startsWith('app://spendwell/') || !Object.hasOwn(actions, name)) return undefined;
    return actions[name](value);
  });

  autoUpdater.autoDownload = false;
  // Left on while downloading, because electron-updater only then prepares to install on closing.
  autoUpdater.autoInstallOnAppQuit = true;
  app.on('before-quit', () => { autoUpdater.autoInstallOnAppQuit = view.automatic; });

  autoUpdater.on('update-not-available', () => set({ status: 'idle', latest: null, checkedAt: Date.now() }));
  autoUpdater.on('update-available', ({ version, files }) => {
    set({ status: 'idle', latest: { version, size: isPortable ? null : files?.[0]?.size ?? null }, checkedAt: Date.now() });
    if (view.automatic && !isPortable) download(true);
  });
  autoUpdater.on('download-progress', ({ percent }) => {
    const progress = percent / 100;
    if (view.status === 'downloading' && (progress - view.progress >= 0.02 || progress >= 1)) set({ progress });
  });
  autoUpdater.on('update-downloaded', () => {
    if (view.status !== 'downloading') return;
    if (installsWhenReady) install();
    else set({ status: 'ready', isQuiet: false });
  });
  autoUpdater.on('error', fail);

  setTimeout(() => check(false), 3000);
  setInterval(() => check(false), EVERY);
};
