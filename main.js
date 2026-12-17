'use strict';
const path = require('path');
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, session, dialog, net: enet } = require('electron');
const { net } = require('./lib/util');
const { appDataDir } = require('./lib/system');
const info = require('./lib/appinfo');
const { startServer } = require('./server');
const xproxy = require('./lib/xproxy');
const publish = require('./lib/publish');

const DEV = info.isDev;
// у dev-сборки свои данные Electron: её можно запускать рядом с обычной версией
app.setPath('userData', path.join(appDataDir(), DEV ? 'electron-dev' : 'electron'));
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
    tray.setToolTip(DEV ? 'WhatTheLock Dev' : 'WhatTheLock');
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

// F12-меню «Develop» (только dev-сборка): окно в интерфейсе, а действия выполняет главный процесс
function setupDev(url) {
  ipcMain.on('dev-info', (e) => {
    e.returnValue = {
      dev: true, url, version: info.version, repo: info.repo, electron: process.versions.electron,
      chrome: process.versions.chrome, node: process.versions.node, platform: process.platform,
      userData: app.getPath('userData'), data: appDataDir(),
    };
  });
  ipcMain.handle('dev-action', async (_e, what) => {
    const wc = win.webContents;
    switch (what) {
      case 'devtools': if (wc.isDevToolsOpened()) wc.closeDevTools(); else wc.openDevTools({ mode: 'detach' }); break;
      case 'reload': wc.reload(); break;
      case 'hardreload':
        await session.defaultSession.clearCache();
        wc.reloadIgnoringCache();
        break;
      case 'open-data': await shell.openPath(appDataDir()); break;
      case 'open-userdata': await shell.openPath(app.getPath('userData')); break;
      case 'open-browser': await shell.openExternal(url); break;
      case 'relaunch': quitting = true; app.relaunch(); app.quit(); break;
      case 'crash-test': wc.forcefullyCrashRenderer(); break;
      default: return false;
    }
    return true;
  });
  // «Выложить апдейт» (только dev-сборка): папка исходника → репозиторий GitHub → тег релиза
  ipcMain.handle('dev-pick-dir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Папка с распакованным исходником', properties: ['openDirectory'] });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  ipcMain.handle('dev-publish', async (e, op, a = {}) => {
    const opts = { src: String(a.src || ''), release: a.release !== false, updateReadme: Boolean(a.updateReadme), message: String(a.message || ''), onLog: (l) => { try { e.sender.send('dev-publish-log', String(l)); } catch { /* окно закрыто */ } } };
    try {
      if (op === 'check') return { ok: true, ...(await publish.check(opts)) };
      if (op === 'run') return { ok: true, ...(await publish.run(opts)) };
      return { ok: false, error: 'unknown' };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') { e.preventDefault(); win.webContents.send('dev-toggle'); }
    else if (input.control && input.shift && input.key.toLowerCase() === 'i') { e.preventDefault(); win.webContents.toggleDevTools(); }
    else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) { e.preventDefault(); win.webContents.reloadIgnoringCache(); }
  });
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

  ipcMain.handle('cross-proxy', (_e, rule) => setCrossProxy(String(rule || '').trim()));
  ipcMain.on('win', (_e, what) => {
    if (what === 'minimize') win.minimize();
    else if (what === 'maximize') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
    else if (what === 'close') win.close();
  });
  if (DEV) setupDev(url);
  else ipcMain.on('dev-info', (e) => { e.returnValue = { dev: false }; });
  createTray();
  await win.loadURL(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(main).catch((e) => { console.error('FATAL:', e); app.exit(1); });
}
