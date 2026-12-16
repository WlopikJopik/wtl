'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wtlWindow', {
  minimize: () => ipcRenderer.send('win', 'minimize'),
  toggleMaximize: () => ipcRenderer.send('win', 'maximize'),
  close: () => ipcRenderer.send('win', 'close'),
  onMaximized: (cb) => ipcRenderer.on('maximized', (_e, v) => cb(v)),
  setCrossProxy: (rule) => ipcRenderer.invoke('cross-proxy', String(rule || '')),
});

// F12-меню Develop: в обычной сборке wtlDev не создаётся вообще
let devInfo = { dev: false };
try { devInfo = ipcRenderer.sendSync('dev-info') || devInfo; } catch (e) { /* без главного процесса */ }
if (devInfo.dev) {
  contextBridge.exposeInMainWorld('wtlDev', {
    info: devInfo,
    action: (what) => ipcRenderer.invoke('dev-action', String(what)),
    pickDir: () => ipcRenderer.invoke('dev-pick-dir'),
    publish: (op, args) => ipcRenderer.invoke('dev-publish', String(op), args && typeof args === 'object' ? args : {}),
    onPublishLog: (cb) => ipcRenderer.on('dev-publish-log', (_e, line) => cb(String(line))),
    onToggle: (cb) => ipcRenderer.on('dev-toggle', () => cb()),
  });
}
