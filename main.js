'use strict';
const path = require('path');
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, net: enet } = require('electron');
const { net } = require('./lib/util');
const { appDataDir } = require('./lib/system');
const { startServer } = require('./server');

app.setPath('userData', path.join(appDataDir(), 'electron'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;
let tray = null;
let quitting = false;
const ICON = path.join(__dirname, 'assets', 'icon.png');

function show() {
  if (!win) return;
  win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32 }));
    tray.setToolTip('WhatTheLock');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Показать WhatTheLock', click: show },
      { label: 'Выход', click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on('click', show);
  } catch (e) {
    console.error('Трей недоступен:', e.message);
  }
}

async function main() {
  // системный прокси/VPN для API
  net.fetch = (url, opts) => enet.fetch(url, opts);
  net.openPath = async (p) => { const err = await shell.openPath(p); if (err) throw new Error(err); };
  net.openUrl = (u) => shell.openExternal(u);

  const { url } = await startServer();
  win = new BrowserWindow({
    width: 1120, height: 740, minWidth: 940, minHeight: 640,
    frame: false, show: false, backgroundColor: '#0c0a11', icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, webviewTag: true },
  });
  win.once('ready-to-show', show);
  win.on('maximize', () => win.webContents.send('maximized', true));
  win.on('unmaximize', () => win.webContents.send('maximized', false));
  // ✕ и Alt+F4 прячут окно в трей; выход — из меню трея
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    if (tray) win.hide(); else win.minimize();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, to) => { if (!to.startsWith(url)) e.preventDefault(); });

  // во встроенном окне можно открыть только statlocker.gg и Яндекс Погоду, без доступа к приложению
  const embeddable = (u) => {
    try {
      const x = new URL(u);
      if (x.protocol !== 'https:') return false;
      return x.hostname === 'statlocker.gg' || ((x.hostname === 'yandex.ru' || x.hostname === 'www.yandex.ru') && x.pathname.startsWith('/pogoda'));
    } catch { return false; }
  };
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true });
    if (!embeddable(params.src)) e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_e, guest) => {
    guest.setAudioMuted(true);
    guest.session.setPermissionRequestHandler((_w, _p, done) => done(false));
    guest.setWindowOpenHandler(({ url: to }) => { if (to.startsWith('https:')) shell.openExternal(to); return { action: 'deny' }; });
  });

  ipcMain.on('win', (_e, what) => {
    if (what === 'minimize') win.minimize();
    else if (what === 'maximize') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
    else if (what === 'close') win.close();
  });
  createTray();
  await win.loadURL(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(main).catch((e) => { console.error('FATAL:', e); app.exit(1); });
}
