const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');

const brandConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'brand.json'), 'utf8')
);

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    title: brandConfig.windowTitle || `${brandConfig.name} POS`,
    backgroundColor: brandConfig.backgroundColor || '#1a1a1a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Security: restrict navigation and block external popups
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const isDev = Boolean(process.env.VITE_DEV_SERVER_URL) && targetUrl.startsWith(process.env.VITE_DEV_SERVER_URL);
    const isLocalFile = targetUrl.startsWith('file://');
    if (!isDev && !isLocalFile) {
      event.preventDefault();
    }
  });
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' file:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co wss://*.supabase.co;",
        ],
      },
    });
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ─── IPC: Automatic Daily Local JSON Backup ───────────────────────────────────
ipcMain.handle('save-daily-backup', async (_event, payload) => {
  const backupDir = path.join(
    app.getPath('documents'),
    `${brandConfig.name.replace(/\s+/g, '')}POS-Backups`
  );
  fs.mkdirSync(backupDir, { recursive: true });
  const dateStr = new Date().toISOString().slice(0, 10);
  const filePath = path.join(backupDir, `backup-${dateStr}.json`);
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return { ok: true, path: filePath };
});

// ─── IPC: Thermal Silent Print & Printer List ─────────────────────────────────
ipcMain.handle('get-printers', async () => {
  if (!mainWindow) return [];
  return mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle('print-silent', async (_event, options = {}) => {
  if (!mainWindow) return { ok: false, error: 'no_window' };
  return new Promise((resolve) => {
    mainWindow.webContents.print(
      {
        silent: true,
        printBackground: true,
        deviceName: options.deviceName || '',
      },
      (success, failureReason) => {
        resolve({ ok: success, error: failureReason || null });
      }
    );
  });
});
