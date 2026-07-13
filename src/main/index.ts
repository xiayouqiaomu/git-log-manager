import { app, BrowserWindow, ipcMain, Menu, shell, dialog } from 'electron';
import * as path from 'path';
import * as url from 'url';
import Store from 'electron-store';

const store = new Store();

let mainWindow: BrowserWindow | null = null;

const isDev = process.argv.includes('--dev');

function createWindow(): void {
  const isDark = store.get('app:theme', false) as boolean;
  // 应用图标：开发环境从项目根 assets 取，生产从 asar 内 assets 取
  const iconPath = isDev
    ? path.join(__dirname, '../../assets/icon.png')
    : path.join(__dirname, '../../assets/icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    title: '码记',
    icon: iconPath,
    backgroundColor: isDark ? '#1A1816' : '#F5F0E8',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      // 加载本地 file:// 的 ES Module bundle 需要，桌面应用加载受信任本地代码
      webSecurity: false,
      allowRunningInsecureContent: true,
    },
    show: false,
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    if (process.env.DEBUG) {
      mainWindow.webContents.openDevTools();
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Notify renderer when maximize state changes
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximize-change', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximize-change', false);
  });
}

app.whenReady().then(() => {
  createWindow();
  Menu.setApplicationMenu(null);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC: Window controls
ipcMain.handle('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.handle('window:close', () => {
  mainWindow?.close();
});

ipcMain.handle('window:is-maximized', () => {
  return mainWindow?.isMaximized() || false;
});

// IPC: Store
ipcMain.handle('store:get', (_event, key: string) => {
  return store.get(key);
});

ipcMain.handle('store:set', (_event, key: string, value: unknown) => {
  store.set(key, value);
});

ipcMain.handle('store:delete', (_event, key: string) => {
  store.delete(key);
});

// IPC: Shell
ipcMain.handle('shell:open-external', (_event, url: string) => {
  shell.openExternal(url);
});

// IPC: Dialog - open directory picker
ipcMain.handle('dialog:open-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: '选择要扫描的目录',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return '';
  }
  return result.filePaths[0];
});

// Load IPC handlers
require('./ipc/git');
require('./ipc/project');
require('./ipc/database');
require('./ipc/snippets');
require('./ipc/report');
