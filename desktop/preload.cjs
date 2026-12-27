// The only thing the page can ask of the computer: news about updates, and to install one.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopUpdates', {
  ask: (name, value) => ipcRenderer.invoke('updates', name, value),
  onChange: listener => { ipcRenderer.on('updates:change', (_event, view) => listener(view)); },
});
