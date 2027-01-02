// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// Native OS filesystem integration
// Mirrors FreeFileSync/Source/afs/native.cpp
// - Windows Native Folder Picker via PowerShell STA FolderBrowserDialog
// - Windows OS Recycle Bin via PowerShell Microsoft.VisualBasic.FileIO
// - Android Internal/SD Card root detection & Termux storage diagnostics
// - Cross-platform local folder browser

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { IS_ANDROID, IS_TERMUX, IS_WINDOWS, getHomeDir } from '../pfs_paths.mjs';

const execFileAsync = promisify(execFile);

/**
 * Open native Windows FolderBrowserDialog via PowerShell STA.
 * Returns { cancelled: true, path: '' } if cancelled, or { cancelled: false, path: '...' }.
 */
export async function pickNativeFolder({ title = 'Select Folder', initialPath = '' } = {}) {
  if (!IS_WINDOWS) {
    return { supported: false, cancelled: true, path: '', reason: 'Native picker is Windows-only; use built-in folder browser.' };
  }

  const safeTitle = String(title || 'Select Folder').replace(/'/g, "''");
  const safeInit = String(initialPath || '').replace(/'/g, "''");

  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '[System.Windows.Forms.Application]::EnableVisualStyles()',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true',
    '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
    '$owner.Width = 0; $owner.Height = 0; $owner.Opacity = 0; $owner.ShowInTaskbar = $false',
    '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    `$dlg.Description = '${safeTitle}'`,
    '$dlg.ShowNewFolderButton = $true',
    safeInit ? `if (Test-Path -LiteralPath '${safeInit}') { $dlg.SelectedPath = '${safeInit}' }` : '',
    '$result = $dlg.ShowDialog($owner)',
    '$owner.Dispose()',
    'if ($result -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }',
  ].filter(Boolean).join('; ');

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript],
      { windowsHide: false, timeout: 180000, maxBuffer: 1024 * 1024 }
    );
    const chosen = String(stdout || '').trim();
    if (!chosen) return { supported: true, cancelled: true, path: '' };
    return { supported: true, cancelled: false, path: chosen };
  } catch (err) {
    return { supported: true, cancelled: true, path: '', error: err.message };
  }
}

/**
 * Move a local file or directory to the OS Recycle Bin (Windows).
 * On Android/Linux falls back to ~/.local/share/Trash/files or throws if unavailable.
 */
export async function moveToRecycleBin(targetPath) {
  const full = path.resolve(targetPath);
  if (!fs.existsSync(full)) return { ok: true, missing: true };

  if (IS_WINDOWS) {
    const safePath = full.replace(/'/g, "''");
    const isDir = fs.statSync(full).isDirectory();
    const psCmd = isDir
      ? `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('${safePath}', 'OnlyErrorDialogs', 'SendToRecycleBin')`
      : `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${safePath}', 'OnlyErrorDialogs', 'SendToRecycleBin')`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
      windowsHide: true,
      timeout: 30000,
    });
    return { ok: true, method: 'windows-recycle-bin' };
  }

  // Android / Linux trash fallback
  const trashDir = path.join(getHomeDir(), '.local', 'share', 'Trash', 'files');
  fs.mkdirSync(trashDir, { recursive: true });
  const dest = path.join(trashDir, `${Date.now()}_${path.basename(full)}`);
  try {
    fs.renameSync(full, dest);
  } catch {
    fs.cpSync(full, dest, { recursive: true });
    fs.rmSync(full, { recursive: true, force: true });
  }
  return { ok: true, method: 'xdg-trash', trashPath: dest };
}

/**
 * Detect available local filesystem roots (Windows drives, Android Internal/SD Card, Linux /).
 */
export function detectStorageRoots() {
  const roots = [];

  if (IS_WINDOWS) {
    for (let code = 65; code <= 90; code++) {
      const drive = `${String.fromCharCode(code)}:\\`;
      try {
        if (fs.existsSync(drive)) {
          roots.push({ id: drive, label: `Drive ${String.fromCharCode(code)}:`, path: drive, kind: 'drive' });
        }
      } catch {
        // drive not ready
      }
    }
    const home = getHomeDir();
    if (home && fs.existsSync(home)) {
      roots.push({ id: 'home', label: 'Home Folder', path: home, kind: 'home' });
    }
    const desktop = path.join(home, 'Desktop');
    if (fs.existsSync(desktop)) {
      roots.push({ id: 'desktop', label: 'Desktop', path: desktop, kind: 'shortcut' });
    }
    const docs = path.join(home, 'Documents');
    if (fs.existsSync(docs)) {
      roots.push({ id: 'documents', label: 'Documents', path: docs, kind: 'shortcut' });
    }
    return roots;
  }

  // Android / Termux root detection
  if (IS_ANDROID || IS_TERMUX) {
    const home = getHomeDir();
    const internalCandidates = ['/storage/emulated/0', '/sdcard', path.join(home, 'storage', 'shared')];
    for (const c of internalCandidates) {
      if (canAccessDir(c)) {
        roots.push({ id: 'internal', label: 'Internal Storage', path: c, kind: 'internal' });
        break;
      }
    }

    // Detect external SD card under /storage/<XXXX-XXXX> or ~/storage/external-1
    if (canAccessDir('/storage')) {
      try {
        for (const ent of fs.readdirSync('/storage', { withFileTypes: true })) {
          if (!ent.isDirectory()) continue;
          if (ent.name === 'emulated' || ent.name === 'self') continue;
          const sdPath = path.join('/storage', ent.name);
          if (canAccessDir(sdPath)) {
            roots.push({ id: `sd-${ent.name}`, label: `SD Card (${ent.name})`, path: sdPath, kind: 'sdcard' });
          }
        }
      } catch {
        // ignore permission denied on /storage listing
      }
    }
    const ext1 = path.join(home, 'storage', 'external-1');
    if (canAccessDir(ext1) && !roots.some((r) => r.kind === 'sdcard')) {
      roots.push({ id: 'sdcard-termux', label: 'SD Card (Termux)', path: ext1, kind: 'sdcard' });
    }
    roots.push({ id: 'termux-home', label: 'Termux Home', path: home, kind: 'home' });
    return roots;
  }

  // Generic Linux / macOS
  const home = getHomeDir();
  if (home && canAccessDir(home)) roots.push({ id: 'home', label: 'Home', path: home, kind: 'home' });
  roots.push({ id: 'root', label: 'Filesystem Root', path: '/', kind: 'drive' });
  return roots;
}

function canAccessDir(dirPath) {
  try {
    fs.accessSync(dirPath, fs.constants.R_OK);
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Built-in local directory browser (used on Android/Termux and as fallback).
 */
export function browseLocalDir(dirPath = '', { includeFiles = false } = {}) {
  const roots = detectStorageRoots();
  let target = String(dirPath || '').trim();
  if (!target) {
    target = roots[0]?.path || getHomeDir();
  }
  const resolved = path.resolve(target);

  if (!fs.existsSync(resolved)) {
    throw new Error(`Folder does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Not a folder: ${resolved}`);
  }

  const entries = [];
  for (const ent of fs.readdirSync(resolved, { withFileTypes: true })) {
    let isDir = ent.isDirectory();
    let isSymlink = ent.isSymbolicLink();
    const full = path.join(resolved, ent.name);
    let size = 0;
    let mtime = null;
    try {
      const s = fs.statSync(full);
      isDir = s.isDirectory();
      size = s.size;
      mtime = s.mtime.toISOString();
    } catch {
      if (isSymlink) continue;
    }
    if (!isDir && !includeFiles) continue;
    entries.push({
      name: ent.name,
      path: full,
      isDir,
      isSymlink,
      size: isDir ? 0 : size,
      modifiedAt: mtime,
    });
  }

  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const parent = path.dirname(resolved);
  return {
    currentPath: resolved,
    parentPath: parent !== resolved ? parent : null,
    roots,
    entries,
  };
}

/**
 * Android / Termux storage & permissions diagnostic info.
 */
export function getStorageDiagnostics() {
  const roots = detectStorageRoots();
  const home = getHomeDir();
  const checks = [];
  const candidates = IS_WINDOWS
    ? roots.map((r) => ({ label: r.label, path: r.path }))
    : [
        { label: 'Termux Home', path: home },
        { label: 'Termux storage symlink', path: path.join(home, 'storage') },
        { label: 'Internal Storage (/storage/emulated/0)', path: '/storage/emulated/0' },
        { label: 'SD Card mount dir (/storage)', path: '/storage' },
        ...roots.filter((r) => r.kind === 'sdcard').map((r) => ({ label: r.label, path: r.path })),
      ];

  for (const c of candidates) {
    let exists = false;
    let readable = false;
    let writable = false;
    let error = null;
    try {
      exists = fs.existsSync(c.path);
      if (exists) {
        fs.accessSync(c.path, fs.constants.R_OK);
        readable = true;
        try {
          fs.accessSync(c.path, fs.constants.W_OK);
          writable = true;
        } catch {
          writable = false;
        }
      }
    } catch (err) {
      error = err.code || err.message;
    }
    checks.push({ ...c, exists, readable, writable, error });
  }

  return {
    platform: process.platform,
    isWindows: IS_WINDOWS,
    isAndroid: IS_ANDROID,
    isTermux: IS_TERMUX,
    termuxVersion: process.env.TERMUX_VERSION || null,
    arch: os.arch(),
    roots,
    checks,
    hint: IS_ANDROID || IS_TERMUX
      ? 'If Internal Storage is not readable, run "termux-setup-storage" in Termux and grant Files permission.'
      : 'Running on desktop OS; native folder picker and Recycle Bin are available.',
  };
}

/**
 * Check if a local directory exists and return basic info.
 */
export function statLocalPath(localPath) {
  try {
    const resolved = path.resolve(localPath);
    if (!fs.existsSync(resolved)) return { exists: false, path: resolved };
    const st = fs.statSync(resolved);
    return {
      exists: true,
      path: resolved,
      isDir: st.isDirectory(),
      isFile: st.isFile(),
      size: st.size,
      mtimeMs: st.mtimeMs,
      modifiedAt: st.mtime.toISOString(),
    };
  } catch (err) {
    return { exists: false, path: localPath, error: err.message };
  }
}

export function createLocalDir(dirPath) {
  const resolved = path.resolve(dirPath);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

/**
 * Get free disk space for a local path (Node 18.15+ fs.statfsSync).
 */
export function getLocalDiskSpace(localPath) {
  try {
    const resolved = path.resolve(localPath || getHomeDir());
    const target = fs.existsSync(resolved) ? resolved : path.dirname(resolved);
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(target);
      const total = Number(s.blocks) * Number(s.bsize);
      const free = Number(s.bavail) * Number(s.bsize);
      return { total, free, used: Math.max(0, total - free) };
    }
  } catch {
    // unsupported
  }
  return null;
}

/**
 * Open a local path in the OS file manager (Explorer on Windows).
 */
export function openInFileManager(targetPath) {
  const resolved = path.resolve(targetPath);
  if (IS_WINDOWS) {
    const isFile = fs.existsSync(resolved) && fs.statSync(resolved).isFile();
    const args = isFile ? [`/select,${resolved}`] : [resolved];
    const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  }
  if (IS_TERMUX) {
    const child = spawn('termux-open', [resolved], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return true;
  }
  const child = spawn('xdg-open', [resolved], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return true;
}

/**
 * Open a URL in browser (prefers Chrome/Edge --app mode on Windows, termux-open-url on Termux).
 */
export function openUrlInBrowser(url, { appMode = true } = {}) {
  if (IS_WINDOWS) {
    if (appMode) {
      const candidates = [
        path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ];
      const browserExe = candidates.find((p) => p && fs.existsSync(p));
      if (browserExe) {
        const child = spawn(browserExe, [`--app=${url}`, '--new-window'], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.on('error', () => {});
        child.unref();
        return { opened: true, method: path.basename(browserExe) };
      }
    }
    try {
      const child = spawn('cmd.exe', ['/d', '/s', '/c', 'start', '""', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.on('error', () => {
        const fallback = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
          detached: true,
          stdio: 'ignore',
        });
        fallback.on('error', () => {});
        fallback.unref();
      });
      child.unref();
      return { opened: true, method: 'cmd-start' };
    } catch {
      return { opened: false, method: 'failed' };
    }
  }

  if (IS_TERMUX) {
    const child = spawn('termux-open-url', [url], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return { opened: true, method: 'termux-open-url' };
  }

  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return { opened: true, method: opener };
}
