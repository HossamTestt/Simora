const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('simoraElectron', {
  saveDailyBackup: (payload) => ipcRenderer.invoke('save-daily-backup', payload),
  getPrinters: () => ipcRenderer.invoke('get-printers'),
  printSilent: (options) => ipcRenderer.invoke('print-silent', options),
});
