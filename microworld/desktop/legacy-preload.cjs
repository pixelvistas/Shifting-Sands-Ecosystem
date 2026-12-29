// SILT: the hidden page that reads the storage kept before the rename (legacy.js) hands it to the shell here.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('siltLegacyDump', { done: (data) => ipcRenderer.invoke('legacy:dumped', data) });
