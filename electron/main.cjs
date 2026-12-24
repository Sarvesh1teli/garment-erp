const { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { startLocalApi } = require('./local-api.cjs');

require('./garment-sms-ipc.cjs').setupGarmentSmsIpc(ipcMain);
let mainWindow;
let desktopLocalApi;
require('./teli-admin.cjs').setupTeliAdmin({app,ipcMain,safeStorage,getWindow:()=>mainWindow,getSubscriptionSync:()=>desktopLocalApi?.subscriptionSync,ownerPassword:require('./license-config.cjs').SOFTWARE_OWNER_PASSWORD,openExternal:url=>shell.openExternal(url)});
require('./garment-cloud.cjs').setupGarmentCloud({app,ipcMain,dialog,safeStorage,getWindow:()=>mainWindow});
const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
  return;
}

if (process.env.VITE_HTTPS === 'true') {
  app.commandLine.appendSwitch('ignore-certificate-errors');
}

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#f4f7f5',
    title: 'Teli ThreadFlow Garment',
    icon: path.join(__dirname, '../build/icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    mainWindow.show();
    dialog.showErrorBox('Teli ThreadFlow ERP', `Unable to load the application (${code}): ${description}`);
  });
  const showFallback = setTimeout(() => { if (mainWindow && !mainWindow.isVisible()) mainWindow.show(); }, 5000);
  mainWindow.once('show', () => clearTimeout(showFallback));
  const useDevServer = process.env.THREADFLOW_DEV_SERVER === 'true';
  const devUrl = process.env.VITE_HTTPS === 'true' ? 'https://localhost:5173' : 'http://localhost:5173';
  useDevServer ? mainWindow.loadURL(devUrl) : mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
};

ipcMain.handle('save-pdf', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) throw new Error('Print window unavailable');
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Save PDF',
    defaultPath: `ThreadFlow-${new Date().toISOString().slice(0, 10)}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return { saved: false };

  try {
    try { await win.webContents.emulateMediaType('print'); } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
    const data = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      printHeaderFooter: false,
    });
    fs.writeFileSync(filePath, data);
    return { saved: true, filePath };
  } finally {
    try { await win.webContents.emulateMediaType(null); } catch {}
    if (win && !win.isDestroyed()) {
      win.focus();
    }
  }
});

ipcMain.handle('share-pdf-whatsapp', async (event, payload = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) throw new Error('Print window unavailable');
  const rawName = String(payload?.filename || `ThreadFlow-${new Date().toISOString().slice(0, 10)}.pdf`);
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const finalName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  const outDir = path.join(app.getPath('temp'), 'ThreadFlow-PDFs');
  fs.mkdirSync(outDir, { recursive: true });
  const filePath = path.join(outDir, finalName);

  try {
    try { await win.webContents.emulateMediaType('print'); } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
    const data = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      printHeaderFooter: false,
    });
    fs.writeFileSync(filePath, data);

    const digits = String(payload?.phone || '').replace(/\D/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
    const msg = String(payload?.message || 'Please find the attached PDF from Teli ThreadFlow.');
    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;

    await shell.openExternal(waUrl);
    shell.showItemInFolder(filePath);
    return { shared: true, filePath };
  } finally {
    try { await win.webContents.emulateMediaType(null); } catch {}
    if (win && !win.isDestroyed()) {
      win.focus();
    }
  }
});

if (hasLock) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    if (app.isPackaged) app.setAppUserModelId('in.teli.threadflow');
    try {
      desktopLocalApi = await startLocalApi({ dataDirectory: app.getPath('userData') });
      createWindow();
    } catch (error) {
      try {
        const response = await fetch('http://127.0.0.1:47831/api/health');
        const health = await response.json();
        if (response.ok && health?.status === 'ok' && health?.database === 'sqlite') {
          createWindow();
          return;
        }
      } catch { /* API not active */ }

      const isPortInUse = error?.code === 'EADDRINUSE';
      const isDiskIoErr = String(error?.message || error).toLowerCase().includes('disk i/o');
      const errorDetail = isPortInUse || isDiskIoErr
        ? 'Another instance of Teli ThreadFlow ERP is already running in the background.\n\nPlease open Task Manager (Ctrl + Shift + Esc), close any lingering ThreadFlow / electron.exe processes, and open ThreadFlow again.'
        : String(error?.message || error);

      dialog.showErrorBox('Teli ThreadFlow ERP could not start', errorDetail);
      app.quit();
    }
  });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
