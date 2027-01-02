// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// Multi-process rclone runner & cloud primitives
// Mirrors FreeFileSync/Source/afs/gdrive.cpp, sftp.cpp, ftp.cpp
// Supports instant Cancel via activeChildren Set (taskkill /T /F on Windows, SIGTERM/SIGKILL on Android).

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { IS_WINDOWS, getDefaultRcloneConfigPath } from '../pfs_paths.mjs';
import { safeJsonParse, stripAnsi } from '../base_tools.mjs';
import { statusHandler } from '../status_handler.mjs';

let cachedRclonePath = null;

/**
 * Locate the rclone executable across Windows and Android/Termux.
 */
export function findRcloneBinary() {
  if (cachedRclonePath && fs.existsSync(cachedRclonePath)) return cachedRclonePath;

  const candidates = [
    process.env.RCLONE_BIN,
    'rclone',
    ...(IS_WINDOWS
      ? ['C:\\rclone\\rclone.exe', path.join(process.env.LOCALAPPDATA || '', 'rclone', 'rclone.exe')]
      : ['/data/data/com.termux/files/usr/bin/rclone', '/usr/local/bin/rclone', '/usr/bin/rclone']),
  ].filter(Boolean);

  for (const c of candidates) {
    if (c === 'rclone') {
      try {
        execFileSync('rclone', ['version'], { stdio: 'ignore', timeout: 5000, windowsHide: true });
        cachedRclonePath = 'rclone';
        return 'rclone';
      } catch {
        continue;
      }
    }
    if (fs.existsSync(c)) {
      cachedRclonePath = c;
      return c;
    }
  }
  return 'rclone';
}

/**
 * Kill a child process tree immediately (Windows taskkill /T /F, Unix SIGTERM -> SIGKILL).
 */
export function killChildProcess(child) {
  if (!child || child.killed) return;
  const pid = child.pid;
  if (!pid) return;

  if (IS_WINDOWS) {
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      try { child.kill('SIGKILL'); } catch {}
    }
  } else {
    try { child.kill('SIGTERM'); } catch {}
    const timer = setTimeout(() => {
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {}
    }, 1500);
    if (typeof timer.unref === 'function') timer.unref();
  }
}

/**
 * Cancel all tracked rclone processes via statusHandler.
 */
export function cancelAllRclone() {
  return statusHandler.requestCancel(killChildProcess);
}

/**
 * Run rclone with arguments, tracking the ChildProcess for instant cancellation.
 */
export function rcloneRun(args, {
  timeoutMs = 0,
  track = true,
  onSpawn,
  onStdoutLine,
  onStderrLine,
  stdinData,
  env,
} = {}) {
  return new Promise((resolve, reject) => {
    const bin = findRcloneBinary();
    const child = spawn(bin, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: env ? { ...process.env, ...env } : process.env,
    });

    if (track) statusHandler.registerChild(child);
    if (typeof onSpawn === 'function') onSpawn(child);

    let stdout = '';
    let stderr = '';
    let outBuf = '';
    let errBuf = '';
    let settled = false;
    let timer = null;

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (!settled) {
          killChildProcess(child);
          settled = true;
          if (track) statusHandler.unregisterChild(child);
          reject(new Error(`rclone timed out after ${timeoutMs} ms`));
        }
      }, timeoutMs);
    }

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      if (onStdoutLine) {
        outBuf += text;
        const lines = outBuf.split(/\r?\n/);
        outBuf = lines.pop() ?? '';
        for (const line of lines) {
          if (line.trim()) onStdoutLine(stripAnsi(line));
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      if (onStderrLine) {
        errBuf += text;
        const lines = errBuf.split(/\r?\n/);
        errBuf = lines.pop() ?? '';
        for (const line of lines) {
          if (line.trim()) onStderrLine(stripAnsi(line));
        }
      }
    });

    if (stdinData !== undefined && stdinData !== null) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (track) statusHandler.unregisterChild(child);
      if (settled) return;
      settled = true;
      reject(new Error(`Failed to launch rclone (${bin}): ${err.message}`));
    });

    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      if (track) statusHandler.unregisterChild(child);
      if (onStdoutLine && outBuf.trim()) onStdoutLine(stripAnsi(outBuf));
      if (onStderrLine && errBuf.trim()) onStderrLine(stripAnsi(errBuf));
      if (settled) return;
      settled = true;
      resolve({
        code: code ?? (signal ? 130 : 1),
        signal,
        stdout: stripAnsi(stdout),
        stderr: stripAnsi(stderr),
      });
    });
  });
}

export async function rcloneVersion() {
  try {
    const res = await rcloneRun(['version'], { track: false, timeoutMs: 10000 });
    if (res.code !== 0) {
      return { available: false, version: null, binary: findRcloneBinary(), raw: res.stderr };
    }
    const firstLine = res.stdout.split(/\r?\n/)[0] || '';
    const match = firstLine.match(/rclone\s+(v?[\d.]+[^\s]*)/i);
    return {
      available: true,
      version: match ? match[1] : firstLine.trim(),
      binary: findRcloneBinary(),
      raw: res.stdout.trim(),
    };
  } catch (err) {
    return { available: false, version: null, binary: findRcloneBinary(), error: err.message };
  }
}

export async function rcloneConfigPaths() {
  try {
    const res = await rcloneRun(['config', 'paths'], { track: false, timeoutMs: 10000 });
    const lines = res.stdout.split(/\r?\n/).filter(Boolean);
    const paths = {};
    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        paths[line.slice(0, idx).trim().toLowerCase().replace(/\s+/g, '_')] = line.slice(idx + 1).trim();
      }
    }
    return {
      configFile: paths.config_file || getDefaultRcloneConfigPath(),
      cacheDir: paths.cache_dir || '',
      tempDir: paths.temp_dir || '',
      raw: res.stdout.trim(),
    };
  } catch {
    return { configFile: getDefaultRcloneConfigPath(), cacheDir: '', tempDir: '', raw: '' };
  }
}

export async function rcloneListRemotes() {
  const res = await rcloneRun(['listremotes', '--long'], { track: false, timeoutMs: 15000 });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || 'Failed to list rclone remotes');
  }
  const remotes = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^([^:\s]+):\s*(.*)$/);
    if (m) {
      remotes.push({ name: m[1], spec: `${m[1]}:`, type: m[2].trim() || 'unknown' });
    }
  }
  return remotes;
}

export async function rcloneLsJson(spec, {
  recursive = false,
  filesOnly = false,
  dirsOnly = false,
  hash = false,
  hashType = 'md5',
  checkers = 0,
  extraArgs = [],
  timeoutMs = 180000,
  track = true,
} = {}) {
  const args = ['lsjson', spec];
  if (recursive) args.push('--recursive');
  if (filesOnly) args.push('--files-only');
  if (dirsOnly) args.push('--dirs-only');
  if (hash) {
    args.push('--hash');
    if (hashType) args.push('--hash-type', hashType);
  }
  if (Number(checkers) >= 1) {
    args.push('--checkers', String(Math.max(1, Math.min(32, parseInt(checkers, 10) || 1))));
  }
  if (extraArgs.length) args.push(...extraArgs);

  const res = await rcloneRun(args, { track, timeoutMs });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `rclone lsjson failed (exit ${res.code})`);
  }
  const data = safeJsonParse(res.stdout, null);
  return Array.isArray(data) ? data : [];
}

export async function rcloneAbout(remoteSpec) {
  const spec = remoteSpec.includes(':') ? remoteSpec : `${remoteSpec}:`;
  const res = await rcloneRun(['about', spec, '--json'], { track: false, timeoutMs: 30000 });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `rclone about failed for ${spec}`);
  }
  const data = safeJsonParse(res.stdout, null);
  if (!data) throw new Error('Invalid JSON returned by rclone about');
  return {
    spec,
    total: data.total ?? null,
    used: data.used ?? null,
    trashed: data.trashed ?? null,
    other: data.other ?? null,
    free: data.free ?? null,
  };
}

export async function rcloneCopyTo(src, dst, { extraArgs = [], onProgress } = {}) {
  const args = ['copyto', src, dst, '--stats=1s', '--use-json-log', ...extraArgs];
  const res = await rcloneRun(args, {
    onStderrLine: (line) => {
      if (onProgress) parseRcloneJsonLogLine(line, onProgress);
    },
  });
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone copyto failed (exit ${res.code})`);
  return res;
}

export async function rcloneMoveTo(src, dst, { extraArgs = [], onProgress } = {}) {
  const args = ['moveto', src, dst, '--stats=1s', '--use-json-log', ...extraArgs];
  const res = await rcloneRun(args, {
    onStderrLine: (line) => {
      if (onProgress) parseRcloneJsonLogLine(line, onProgress);
    },
  });
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone moveto failed (exit ${res.code})`);
  return res;
}

export async function rcloneDeleteFile(targetSpec, { extraArgs = [] } = {}) {
  const args = ['deletefile', targetSpec, ...extraArgs];
  const res = await rcloneRun(args);
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone deletefile failed (exit ${res.code})`);
  return res;
}

export async function rcloneRmdir(targetSpec, { purge = false } = {}) {
  const args = [purge ? 'purge' : 'rmdir', targetSpec];
  const res = await rcloneRun(args);
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone ${args[0]} failed (exit ${res.code})`);
  return res;
}

export async function rcloneMkdir(targetSpec) {
  const res = await rcloneRun(['mkdir', targetSpec], { timeoutMs: 30000 });
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone mkdir failed (exit ${res.code})`);
  return res;
}

export async function rcloneCat(targetSpec, { timeoutMs = 60000, track = false } = {}) {
  const res = await rcloneRun(['cat', targetSpec], { track, timeoutMs });
  if (res.code !== 0) throw new Error(res.stderr.trim() || `rclone cat failed (exit ${res.code})`);
  return res.stdout;
}

export async function rcloneSync(src, dst, {
  dryRun = false,
  filterArgs = [],
  transfers = 1,
  checkers = 1,
  modifyWindowSec = 1,
  maxDelete = null,
  extraArgs = [],
  onProgress,
  onLog,
} = {}) {
  const args = [
    'sync', src, dst,
    '--transfers', String(transfers),
    '--checkers', String(checkers),
    '--stats=1s',
    '--use-json-log',
    '-v',
  ];
  if (modifyWindowSec !== null && modifyWindowSec !== undefined) {
    args.push('--modify-window', `${modifyWindowSec}s`);
  }
  if (maxDelete !== null && maxDelete >= 0) {
    args.push('--max-delete', String(maxDelete));
  }
  if (dryRun) args.push('--dry-run');
  args.push(...filterArgs, ...extraArgs);

  const res = await rcloneRun(args, {
    onStderrLine: (line) => parseRcloneJsonLogLine(line, onProgress, onLog),
  });
  return res;
}

export async function rcloneCopy(src, dst, {
  dryRun = false,
  filterArgs = [],
  transfers = 1,
  checkers = 1,
  modifyWindowSec = 1,
  updateOnly = false,
  extraArgs = [],
  onProgress,
  onLog,
} = {}) {
  const args = [
    'copy', src, dst,
    '--transfers', String(transfers),
    '--checkers', String(checkers),
    '--stats=1s',
    '--use-json-log',
    '-v',
  ];
  if (updateOnly) args.push('--update');
  if (modifyWindowSec !== null && modifyWindowSec !== undefined) {
    args.push('--modify-window', `${modifyWindowSec}s`);
  }
  if (dryRun) args.push('--dry-run');
  args.push(...filterArgs, ...extraArgs);

  const res = await rcloneRun(args, {
    onStderrLine: (line) => parseRcloneJsonLogLine(line, onProgress, onLog),
  });
  return res;
}

export async function rcloneBisync(leftSpec, rightSpec, {
  resync = false,
  dryRun = false,
  filterArgs = [],
  transfers = 1,
  checkers = 1,
  modifyWindowSec = 1,
  maxDeletePercent = 50,
  extraArgs = [],
  onProgress,
  onLog,
} = {}) {
  const args = [
    'bisync', leftSpec, rightSpec,
    '--create-empty-src-dirs',
    '--transfers', String(transfers),
    '--checkers', String(checkers),
    '--stats=1s',
    '--use-json-log',
    '-v',
  ];
  if (resync) args.push('--resync');
  if (dryRun) args.push('--dry-run');
  if (modifyWindowSec !== null && modifyWindowSec !== undefined) {
    args.push('--modify-window', `${modifyWindowSec}s`);
  }
  if (maxDeletePercent === null) {
    args.push('--force');
  } else if (maxDeletePercent >= 0 && maxDeletePercent <= 100) {
    args.push('--max-delete', String(maxDeletePercent));
  }
  args.push(...filterArgs, ...extraArgs);

  const res = await rcloneRun(args, {
    onStderrLine: (line) => parseRcloneJsonLogLine(line, onProgress, onLog),
  });
  return res;
}

export function parseRcloneJsonLogLine(line, onProgress, onLog) {
  const obj = safeJsonParse(line, null);
  if (!obj) {
    if (onLog) onLog('info', line);
    return;
  }
  if (obj.stats && onProgress) {
    const s = obj.stats;
    onProgress({
      bytesProcessed: s.bytes ?? 0,
      bytesTotal: s.totalBytes ?? 0,
      itemsProcessed: s.transfers ?? 0,
      itemsTotal: s.totalTransfers ?? 0,
      speedBps: s.speed ?? 0,
      etaSeconds: s.eta ?? null,
      currentItem: Array.isArray(s.transferring) && s.transferring[0]?.name ? s.transferring[0].name : '',
    });
  }
  if (obj.msg && onLog) {
    const lvl =
      obj.level === 'error' || obj.level === 'critical' ? 'error' :
      obj.level === 'warning' ? 'warning' : 'info';
    onLog(lvl, obj.object ? `${obj.object}: ${obj.msg}` : obj.msg);
  }
}

export function splitExtraArgs(extraArgsStr) {
  const s = String(extraArgsStr || '').trim();
  if (!s) return [];
  const args = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) args.push(current);
  return args;
}
