'use strict';
// electron-builder с signAndEditExecutable:false не вшивает иконку в .exe, и ярлык «WTLock» получает
// стандартный значок Electron. Вшиваем иконку и данные о версии сами: rcedit лежит в npm-пакете, winCodeSign не нужен.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const root = ctx.packager.projectDir;
  const info = ctx.packager.appInfo;
  const exe = path.join(ctx.appOutDir, `${info.productFilename}.exe`);
  const rcedit = path.join(root, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
  const ico = path.join(root, 'assets', 'icon.ico');
  if (process.platform !== 'win32') {
    console.warn('  • иконка в .exe не вшита: rcedit работает только в Windows (сборка на Linux/macOS)');
    return;
  }
  if (!fs.existsSync(rcedit) || !fs.existsSync(ico)) throw new Error(`afterPack: нет ${rcedit} или ${ico}`);
  const v = info.version;
  execFileSync(rcedit, [
    exe,
    '--set-icon', ico,
    '--set-file-version', v,
    '--set-product-version', v,
    '--set-version-string', 'ProductName', info.productName,
    '--set-version-string', 'FileDescription', info.productName,
    '--set-version-string', 'InternalName', info.productFilename,
    '--set-version-string', 'OriginalFilename', `${info.productFilename}.exe`,
    '--set-version-string', 'CompanyName', 'WhatTheLock',
  ], { stdio: 'inherit' });
  console.log(`  • иконка и версия вшиты в ${path.basename(exe)}`);
};
