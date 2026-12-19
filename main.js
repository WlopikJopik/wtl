'use strict';
require('./lib/logs').init();
const path = require('path');
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, session, net: enet } = require('electron');
const { net } = require('./lib/util');
const { appDataDir } = require('./lib/system');
const info = require('./lib/appinfo');
const { startServer } = require('./server');
const xproxy = require('./lib/xproxy');
app.setPath('userData', path.join(appDataDir(), 'electron'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// DevTools только при запуске из исходников (npm start) или с WTL_DEV=1; в обычной установке их нет
const DEV = !app.isPackaged || process.env.WTL_DEV === '1';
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

// во встроенном окне можно открыть только эти сайты, без доступа к приложению
const EMBED_HOSTS = ['statlocker.gg', 'deadlockit.com', 'www.deadlockit.com'];
function embeddable(u) {
  try {
    if (u === 'about:blank') return true; // пустая заготовка, адрес выставляет интерфейс
    const x = new URL(u);
    if (x.protocol === 'https:' && EMBED_HOSTS.includes(x.hostname)) return true;
    // локальный прокси прицелов (lib/xproxy.js) — только его порт
    const px = xproxy.info();
    return Boolean(px) && x.protocol === 'http:' && x.hostname === '127.0.0.1' && Number(x.port) === px.port;
  } catch { return false; }
}

// свой прокси для встроенного сайта прицелов; пустая строка — без прокси
const PROXY_RE = /^(https?|socks4|socks5):\/\/[A-Za-z0-9.-]+:\d{1,5}$/;
async function setCrossProxy(rule) {
  if (rule && !PROXY_RE.test(rule)) return false;
  const ses = session.fromPartition('persist:deadlockit');
  await ses.setProxy(rule ? { proxyRules: rule } : { mode: 'system' });
  await ses.closeAllConnections();
  return true;
}

async function main() {
  // системный прокси/VPN для API
  net.fetch = (url, opts) => enet.fetch(url, opts);
  net.openPath = async (p) => { const err = await shell.openPath(p); if (err) throw new Error(err); };
  net.openUrl = (u) => shell.openExternal(u);
  net.quitApp = () => { quitting = true; app.quit(); };

  const { url } = await startServer();
  win = new BrowserWindow({
    width: 1120, height: 740, minWidth: 940, minHeight: 640,
    frame: false, show: false, backgroundColor: '#0c0a11', icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, webviewTag: true, devTools: DEV },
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

  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true });
    if (!embeddable(params.src)) e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_e, guest) => {
    guest.setAudioMuted(true);
    guest.session.setPermissionRequestHandler((_w, p, done) => done(p === 'clipboard-sanitized-write')); // кнопка Copy на сайтах
    guest.setWindowOpenHandler(({ url: to }) => { if (to.startsWith('https:')) shell.openExternal(to); return { action: 'deny' }; });
  });

  ipcMain.on('bg-music', (_e, on) => { try { win.webContents.setBackgroundThrottling(!on); } catch { /* окно закрыто */ } });
  ipcMain.handle('cross-proxy', (_e, rule) => setCrossProxy(String(rule || '').trim()));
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
