// PearlFileSync — Main entry point & localhost HTTP API server
// Mirrors FreeFileSync/Source/application.cpp
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).
// Security: binds strictly to 127.0.0.1 and requires per-session X-PFS-Token on all /api/* endpoints.

import { exec } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL, fileURLToPath } from 'node:url';

import { APP_DISPLAY_NAME, APP_NAME, BASE_FFS_VERSION, getVersionInfo } from './version.mjs';
import { isCloudSpec } from './afs/abstract.mjs';
import {
  LOGS_DIR,
  UI_DIR,
  ensureAppDirs,
  getPlatformInfo,
} from './pfs_paths.mjs';
import {
  createDefaultGlobalConfig,
  createDefaultSmtpConfig,
  deleteProfile,
  listProfiles,
  pushHistory,
  readGlobalConfig,
  readProfile,
  sanitizeMainConfig,
  writeGlobalConfig,
  writeProfile,
} from './config.mjs';
import {
  getFallbackIconSvg,
  getIconBuffer,
  getSoundPath,
  listIcons,
  listSounds,
  loadIcons,
} from './icon_buffer.mjs';
import { statusHandler } from './status_handler.mjs';
import { deleteLog, listLogs, readLog } from './log_file.mjs';
import {
  browseLocalDir,
  createLocalDir,
  detectStorageRoots,
  getLocalDiskSpace,
  getStorageDiagnostics,
  openInFileManager,
  openUrlInBrowser,
  pickNativeFolder,
  statLocalPath,
} from './afs/native.mjs';
import {
  cancelAllRclone,
  rcloneAbout,
  rcloneConfigPaths,
  rcloneMkdir,
  rcloneVersion,
} from './afs/rclone.mjs';
import {
  browseCloudDir,
  cancelAuth,
  createCloudAccount,
  deleteCloudAccount,
  getAuthStatus,
  getCloudProviders,
  listConfiguredAccounts,
  reconnectCloudAccount,
  testCloudAccount,
  updateCloudAccount,
} from './afs/cloud_auth.mjs';
import { compareAllPairs, runBisyncDryRun } from './base/comparison.mjs';
import { runNativeRcloneSync, syncFromComparisonRows } from './base/synchronization.mjs';
import { sendTestEmail } from './base/smtp_client.mjs';

const SESSION_TOKEN = crypto.randomBytes(24).toString('hex');
const SESSION_TOKEN_BUF = Buffer.from(SESSION_TOKEN, 'utf8');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

// In-memory state for latest comparison result
let lastComparison = null;

function parseCliArgs(argv) {
  const opts = {
    host: '127.0.0.1',
    port: parseInt(process.env.PORT || '8787', 10) || 8787,
    noOpen: process.env.PFS_NO_OPEN === '1',
    appMode: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-open') opts.noOpen = true;
    else if (a === '--no-app') opts.appMode = false;
    else if (a === '--port' && argv[i + 1]) {
      const p = parseInt(argv[++i], 10);
      if (p > 0 && p < 65536) opts.port = p;
    } else if (a.startsWith('--port=')) {
      const p = parseInt(a.slice(7), 10);
      if (p > 0 && p < 65536) opts.port = p;
    }
  }
  return opts;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, statusCode, message, extra = {}) {
  sendJson(res, statusCode, { ok: false, error: String(message || 'Internal error'), ...extra });
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

const REPLACE_WHOLE_KEYS = new Set(['deviceParallelOps', 'activeConfig', 'defaultFilter', 'viewFilterDefault']);

function deepMergeConfig(target, source) {
  if (!isPlainObject(source)) return source !== undefined ? source : target;
  const out = isPlainObject(target) ? { ...target } : {};
  for (const [key, val] of Object.entries(source)) {
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      out[key] = val.slice();
    } else if (REPLACE_WHOLE_KEYS.has(key) && isPlainObject(val)) {
      out[key] = deepMergeConfig({}, val);
    } else if (isPlainObject(val) && isPlainObject(out[key])) {
      out[key] = deepMergeConfig(out[key], val);
    } else if (isPlainObject(val)) {
      out[key] = deepMergeConfig({}, val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function escapeMacroForShell(value, quoteCtx, isWin, envKey, envMap) {
  const raw = String(value ?? '').replace(/[\0\r\n]/g, '');
  if (isWin) {
    // Windows cmd.exe: pass value via env var so %VAR% / & / | / ; / $ / ` are never re-parsed or expanded.
    // Single quotes are NOT quoting delimiters in cmd.exe, so non-double-quoted values must be double-quoted.
    envMap[envKey] = raw.replace(/"/g, '');
    if (quoteCtx === 'double') return `%${envKey}%`;
    return `"%${envKey}%"`;
  }
  // POSIX sh: escape metacharacters inside double quotes, single-quote escape otherwise
  if (quoteCtx === 'double') {
    return raw.replace(/([\\"$`])/g, '\\$1');
  }
  if (quoteCtx === 'single') {
    return raw.replace(/'/g, "'\\''");
  }
  return `'${raw.replace(/'/g, "'\\''")}'`;
}

function expandExternalAppCommand(cmdTemplate, macros, isWin = process.platform === 'win32') {
  const stack = [];
  const envMap = {};
  let out = '';
  let i = 0;

  while (i < cmdTemplate.length) {
    const top = stack[stack.length - 1] || 'none';

    // Handle backslash escape inside POSIX double quotes
    if (!isWin && top === 'double' && cmdTemplate[i] === '\\' && i + 1 < cmdTemplate.length) {
      out += cmdTemplate[i] + cmdTemplate[i + 1];
      i += 2;
      continue;
    }

    // Track nested $(...) subshells inside POSIX double quotes
    if (!isWin && top === 'double' && cmdTemplate[i] === '$' && cmdTemplate[i + 1] === '(') {
      stack.push('subshell');
      out += '$(';
      i += 2;
      continue;
    }
    if (!isWin && top === 'subshell' && cmdTemplate[i] === ')') {
      stack.pop();
      out += ')';
      i += 1;
      continue;
    }

    // Match path macro substitution %item_path%, %local_path%, %item_name%, %parent_path%
    if (cmdTemplate[i] === '%') {
      const m = cmdTemplate.slice(i).match(/^%(item_path|local_path|item_name|parent_path)%/i);
      if (m) {
        const key = m[1].toLowerCase();
        const quoteCtx = top === 'double' ? 'double' : top === 'single' ? 'single' : 'none';
        const envKey = `PFS_EXT_${key.toUpperCase()}`;
        out += escapeMacroForShell(macros[key], quoteCtx, isWin, envKey, envMap);
        i += m[0].length;
        continue;
      }
    }

    const ch = cmdTemplate[i];
    if (ch === '"' && top !== 'single') {
      if (top === 'double') stack.pop();
      else stack.push('double');
    } else if (!isWin && ch === "'" && top !== 'double') {
      if (top === 'single') stack.pop();
      else stack.push('single');
    }
    out += ch;
    i += 1;
  }

  return { cmdLine: out, env: envMap };
}

function readJsonBody(req, limitBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function verifyToken(req) {
  const header = req.headers['x-pfs-token'];
  if (!header || typeof header !== 'string') return false;
  const candidate = Buffer.from(header.trim(), 'utf8');
  if (candidate.length !== SESSION_TOKEN_BUF.length) return false;
  return crypto.timingSafeEqual(candidate, SESSION_TOKEN_BUF);
}

function injectTokenIntoHtml(html) {
  const metaTag = `<meta name="pfs-token" content="${SESSION_TOKEN}">`;
  if (html.includes('name="pfs-token"')) {
    return html.replace(/<meta\s+name="pfs-token"\s+content="[^"]*">/i, metaTag);
  }
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n  ${metaTag}`);
  }
  return `${metaTag}\n${html}`;
}

function renderPlaceholderIndex() {
  const v = getVersionInfo();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="pfs-token" content="${SESSION_TOKEN}">
  <title>${APP_DISPLAY_NAME} — Backend Ready</title>
  <style>
    body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #0f172a; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 560px; background: #1e293b; border: 1px solid rgba(34, 211, 238, 0.42); border-radius: 12px; padding: 28px 32px; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 8px; font-size: 22px; display: flex; align-items: center; gap: 10px; }
    .badge { font-size: 11px; color: #22d3ee; background: rgba(6, 182, 212, 0.14); border: 1px solid rgba(34, 211, 238, 0.42); padding: 2px 8px; border-radius: 999px; font-weight: 600; }
    p { margin: 8px 0; color: #94a3b8; line-height: 1.5; font-size: 14px; }
    code { color: #22d3ee; background: rgba(15, 23, 42, 0.7); padding: 2px 6px; border-radius: 4px; font-size: 12.5px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${APP_NAME} <span class="badge">Phase 1 Backend Active</span></h1>
    <p>Version <code>${v.displayVersion}</code> (Base FreeFileSync <code>${BASE_FFS_VERSION}</code>) is running cleanly on <code>127.0.0.1</code>.</p>
    <p>All <code>/api/*</code> endpoints are secured with per-session <code>X-PFS-Token</code> authentication. The full Vanilla UI (<code>src/ui/</code>) will mount here in Phase 2.</p>
  </div>
</body>
</html>`;
}

function serveStatic(req, res, pathname) {
  // In-memory Icons.zip serving
  if (pathname.startsWith('/resources/icons/')) {
    let iconName;
    try { iconName = decodeURIComponent(pathname.slice('/resources/icons/'.length)); }
    catch { res.writeHead(400); res.end('Bad request'); return true; }
    const hit = getIconBuffer(iconName) || getFallbackIconSvg(iconName);
    res.writeHead(200, {
      'Content-Type': hit.contentType,
      'Cache-Control': 'public, max-age=3600',
      'Content-Length': hit.buffer.length,
    });
    res.end(hit.buffer);
    return true;
  }

  // Notification .wav sounds serving
  if (pathname.startsWith('/resources/sounds/')) {
    let soundName;
    try { soundName = decodeURIComponent(pathname.slice('/resources/sounds/'.length)); }
    catch { res.writeHead(400); res.end('Bad request'); return true; }
    const soundPath = getSoundPath(soundName);
    if (!soundPath) {
      res.writeHead(404);
      res.end('Sound not found');
      return true;
    }
    const stat = fs.statSync(soundPath);
    res.writeHead(200, {
      'Content-Type': 'audio/wav',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=3600',
    });
    fs.createReadStream(soundPath).pipe(res);
    return true;
  }

  // Root / index.html
  if (pathname === '/' || pathname === '/index.html') {
    const indexPath = path.join(UI_DIR, 'index.html');
    const html = fs.existsSync(indexPath)
      ? injectTokenIntoHtml(fs.readFileSync(indexPath, 'utf8'))
      : renderPlaceholderIndex();
    const buf = Buffer.from(html, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': buf.length,
    });
    res.end(buf);
    return true;
  }

  // Static files inside src/ui/
  if (!fs.existsSync(UI_DIR)) return false;
  let rel;
  try { rel = decodeURIComponent(pathname).replace(/^\/+/, ''); }
  catch { res.writeHead(400); res.end('Bad request'); return true; }
  const resolved = path.resolve(UI_DIR, rel);
  if (!resolved.startsWith(path.resolve(UI_DIR) + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return true;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return false;
  }
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(resolved);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

async function handleApi(req, res, urlObj) {
  if (!verifyToken(req)) {
    return sendError(res, 401, 'Missing or invalid X-PFS-Token header');
  }

  const { pathname, searchParams } = urlObj;
  const method = req.method || 'GET';

  try {
    // ------------------------------------------------------------------
    // Bootstrap & Config
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/bootstrap') {
      const cfg = readGlobalConfig();
      const [rcVer, rcPaths] = await Promise.all([rcloneVersion(), rcloneConfigPaths()]);
      return sendJson(res, 200, {
        ok: true,
        version: getVersionInfo(),
        platform: getPlatformInfo(),
        config: cfg,
        profiles: listProfiles(),
        roots: detectStorageRoots(),
        rclone: { ...rcVer, ...rcPaths },
        resources: {
          iconCount: listIcons().length,
          sounds: listSounds(),
        },
        status: statusHandler.getSnapshot(),
      });
    }

    if (method === 'GET' && pathname === '/api/config') {
      return sendJson(res, 200, { ok: true, config: readGlobalConfig() });
    }

    if (method === 'PUT' && pathname === '/api/config') {
      const body = await readJsonBody(req);
      const current = readGlobalConfig();
      const incoming = body.config || body;
      const merged = deepMergeConfig(current, incoming);
      if (isPlainObject(incoming.activeConfig)) {
        merged.activeConfig = sanitizeMainConfig(incoming.activeConfig);
      }
      const saved = writeGlobalConfig(merged);
      return sendJson(res, 200, { ok: true, config: saved });
    }

    // [PFS-EXT:START api-config-reset] Reset Global Settings endpoint — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    if (method === 'POST' && pathname === '/api/config/reset') {
      const body = await readJsonBody(req);
      const keepProfiles = body.keepProfiles !== false;
      const keepSmtp = body.keepSmtp !== false;
      const current = readGlobalConfig();
      const next = createDefaultGlobalConfig();
      if (keepSmtp && isPlainObject(current.smtp)) {
        next.smtp = deepMergeConfig(createDefaultSmtpConfig(), current.smtp);
      }
      const saved = writeGlobalConfig(next);
      if (!keepProfiles) {
        for (const p of listProfiles()) {
          deleteProfile(p.id);
        }
      }
      lastComparison = null;
      return sendJson(res, 200, {
        ok: true,
        config: saved,
        profiles: listProfiles(),
      });
    }
    // [PFS-EXT:END api-config-reset]

    // ------------------------------------------------------------------
    // Profiles
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/profiles') {
      return sendJson(res, 200, { ok: true, profiles: listProfiles() });
    }

    if (method === 'POST' && pathname === '/api/profiles') {
      const body = await readJsonBody(req);
      let existingSyncMeta = {};
      try {
        const prev = readProfile(body.name);
        existingSyncMeta = {
          lastSyncTime: prev.lastSyncTime || null,
          lastSyncResult: prev.lastSyncResult || null,
          lastSyncStats: prev.lastSyncStats || null,
        };
      } catch {
        // new profile
      }
      const profile = writeProfile(body.name, body.mainCfg || readGlobalConfig().activeConfig, {
        ...existingSyncMeta,
        ...body,
      });
      const cfg = readGlobalConfig();
      cfg.mainDlg.config.lastSelectedFile = profile.id;
      cfg.mainDlg.config.lastUsedFiles = pushHistory(cfg.mainDlg.config.lastUsedFiles, profile.id, 100);
      writeGlobalConfig(cfg);
      return sendJson(res, 200, { ok: true, profile });
    }

    if (pathname.startsWith('/api/profiles/')) {
      const id = decodeURIComponent(pathname.slice('/api/profiles/'.length));
      if (method === 'GET') {
        return sendJson(res, 200, { ok: true, profile: readProfile(id) });
      }
      if (method === 'DELETE') {
        const deleted = deleteProfile(id);
        let lastSelectedFile;
        if (deleted) {
          const cfg = readGlobalConfig();
          const curLast = cfg.mainDlg?.config?.lastSelectedFile || '';
          const normId = id.toLowerCase().endsWith('.json') ? path.basename(id) : `${id}.json`;
          if (curLast && (curLast === id || curLast.toLowerCase() === normId.toLowerCase())) {
            cfg.mainDlg.config.lastSelectedFile = '';
          }
          if (Array.isArray(cfg.mainDlg?.config?.lastUsedFiles)) {
            cfg.mainDlg.config.lastUsedFiles = cfg.mainDlg.config.lastUsedFiles.filter(
              (x) => x !== id && String(x || '').toLowerCase() !== normId.toLowerCase()
            );
          }
          writeGlobalConfig(cfg);
          lastSelectedFile = cfg.mainDlg.config.lastSelectedFile;
        }
        return sendJson(res, 200, { ok: true, deleted, lastSelectedFile });
      }
    }

    // ------------------------------------------------------------------
    // Status & Cancellation
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/status') {
      return sendJson(res, 200, { ok: true, status: statusHandler.getSnapshot() });
    }

    if (method === 'POST' && pathname === '/api/cancel') {
      const result = cancelAllRclone();
      return sendJson(res, 200, { ok: true, ...result });
    }

    // ------------------------------------------------------------------
    // Compare & Sync
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/compare/last') {
      return sendJson(res, 200, { ok: true, comparison: lastComparison });
    }

    if (method === 'DELETE' && pathname === '/api/compare/last') {
      lastComparison = null;
      return sendJson(res, 200, { ok: true, cleared: true });
    }

    if (method === 'POST' && pathname === '/api/compare') {
      const body = await readJsonBody(req);
      const globalCfg = readGlobalConfig();
      const mainCfg = sanitizeMainConfig(body.mainCfg || globalCfg.activeConfig);
      const persistFull = body.persist === true && body.persistHistoryOnly !== true;
      const persistHistory = persistFull || body.persistHistoryOnly === true;
      if (persistHistory) {
        if (persistFull) {
          globalCfg.activeConfig = mainCfg;
        }
        if (mainCfg.firstPair.folderPathPhraseLeft) {
          globalCfg.mainDlg.folderHistoryLeft = pushHistory(
            globalCfg.mainDlg.folderHistoryLeft,
            mainCfg.firstPair.folderPathPhraseLeft,
            globalCfg.folderHistoryMax
          );
        }
        if (mainCfg.firstPair.folderPathPhraseRight) {
          globalCfg.mainDlg.folderHistoryRight = pushHistory(
            globalCfg.mainDlg.folderHistoryRight,
            mainCfg.firstPair.folderPathPhraseRight,
            globalCfg.folderHistoryMax
          );
        }
        writeGlobalConfig(globalCfg);
      }
      const comparison = await compareAllPairs(mainCfg, globalCfg);
      lastComparison = comparison;
      return sendJson(res, 200, {
        ok: true,
        comparison,
        soundHint: globalCfg.soundFileCompareFinished || '',
        ...(persistHistory
          ? {
              folderHistoryLeft: globalCfg.mainDlg.folderHistoryLeft,
              folderHistoryRight: globalCfg.mainDlg.folderHistoryRight,
            }
          : {}),
      });
    }

    if (method === 'POST' && pathname === '/api/compare/bisync-dry-run') {
      const body = await readJsonBody(req);
      const globalCfg = readGlobalConfig();
      const mainCfg = sanitizeMainConfig(body.mainCfg || globalCfg.activeConfig);
      const left = body.leftSpec || mainCfg.firstPair.folderPathPhraseLeft;
      const right = body.rightSpec || mainCfg.firstPair.folderPathPhraseRight;
      if (!left || !right) return sendError(res, 400, 'Both left and right paths are required.');
      const resDry = await runBisyncDryRun(left, right, mainCfg);
      return sendJson(res, 200, { ok: true, ...resDry });
    }

    if (method === 'POST' && pathname === '/api/sync') {
      const body = await readJsonBody(req);
      const globalCfg = readGlobalConfig();
      const mainCfg = sanitizeMainConfig(body.mainCfg || globalCfg.activeConfig);
      const mode = body.mode || 'rows'; // 'rows' | 'rclone'

      const result = mode === 'rclone'
        ? await runNativeRcloneSync({
            mainCfg,
            globalCfg,
            resync: Boolean(body.resync),
            dryRun: Boolean(body.dryRun),
            jobName: body.jobName || 'PearlFileSync',
          })
        : await syncFromComparisonRows({
            mainCfg,
            globalCfg,
            rows: Array.isArray(body.rows) ? body.rows : (lastComparison?.rows || []),
            jobName: body.jobName || 'PearlFileSync',
            ignoreSafetyLock: Boolean(body.ignoreSafetyLock),
          });

      if (body.profileId && !body.dryRun) {
        try {
          const prev = readProfile(body.profileId);
          writeProfile(prev.id.replace(/\.json$/i, ''), prev.mainCfg, {
            ...prev,
            name: prev.name,
            lastSyncTime: new Date().toISOString(),
            lastSyncResult: result.summary?.result || null,
            lastSyncStats: {
              errors: result.summary?.errors ?? 0,
              warnings: result.summary?.warnings ?? 0,
              itemsProcessed: result.summary?.itemsProcessed ?? 0,
              bytesProcessed: result.summary?.bytesProcessed ?? 0,
              durationMs: result.summary?.durationMs ?? 0,
              logFileName: result.logFile?.fileName || '',
              logLocation: result.logFile?.location || '',
            },
          });
        } catch {
          // non-fatal if profile was renamed/deleted during sync
        }
      }
      return sendJson(res, 200, { ok: true, ...result });
    }

    // [PFS-EXT:START api-rclone-resync] First Sync / Resync Baseline endpoint — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    if (method === 'POST' && pathname === '/api/sync/resync') {
      const body = await readJsonBody(req);
      const globalCfg = readGlobalConfig();
      const mainCfg = sanitizeMainConfig(body.mainCfg || globalCfg.activeConfig);
      const result = await runNativeRcloneSync({
        mainCfg,
        globalCfg,
        resync: true,
        dryRun: Boolean(body.dryRun),
        jobName: body.jobName || 'First Sync / Resync Baseline',
      });
      if (body.profileId && !body.dryRun) {
        try {
          const prev = readProfile(body.profileId);
          writeProfile(prev.id.replace(/\.json$/i, ''), prev.mainCfg, {
            ...prev,
            name: prev.name,
            lastSyncTime: new Date().toISOString(),
            lastSyncResult: result.summary?.result || null,
            lastSyncStats: {
              errors: result.summary?.errors ?? 0,
              warnings: result.summary?.warnings ?? 0,
              itemsProcessed: result.summary?.itemsProcessed ?? 0,
              bytesProcessed: result.summary?.bytesProcessed ?? 0,
              durationMs: result.summary?.durationMs ?? 0,
              logFileName: result.logFile?.fileName || '',
              logLocation: result.logFile?.location || '',
            },
          });
        } catch {
          // non-fatal
        }
      }
      return sendJson(res, 200, { ok: true, ...result });
    }
    // [PFS-EXT:END api-rclone-resync]

    // ------------------------------------------------------------------
    // Local Filesystem (Windows Native Picker & Android Folder Browser)
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/fs/roots') {
      return sendJson(res, 200, { ok: true, roots: detectStorageRoots() });
    }

    if (method === 'GET' && pathname === '/api/fs/browse') {
      const dirPath = searchParams.get('path') || '';
      const includeFiles = searchParams.get('files') === '1';
      return sendJson(res, 200, { ok: true, ...browseLocalDir(dirPath, { includeFiles }) });
    }

    if (method === 'POST' && pathname === '/api/fs/pick') {
      const body = await readJsonBody(req);
      const picked = await pickNativeFolder({
        title: body.title || 'Select Folder',
        initialPath: body.initialPath || '',
      });
      return sendJson(res, 200, { ok: true, ...picked });
    }

    if (method === 'POST' && pathname === '/api/fs/mkdir') {
      const body = await readJsonBody(req);
      if (!body.path) return sendError(res, 400, 'path is required');
      return sendJson(res, 200, { ok: true, path: createLocalDir(body.path) });
    }

    if (method === 'POST' && pathname === '/api/fs/open') {
      const body = await readJsonBody(req);
      if (!body.path) return sendError(res, 400, 'path is required');
      return sendJson(res, 200, { ok: true, opened: openInFileManager(body.path) });
    }

    if (method === 'POST' && pathname === '/api/fs/external-app') {
      const body = await readJsonBody(req);
      const apps = readGlobalConfig().externalApps || [];
      const appIndex = parseInt(body.appIndex, 10);
      if (!Number.isInteger(appIndex) || appIndex < 0 || appIndex >= apps.length) {
        return sendError(res, 400, 'Invalid external app index');
      }
      const app = apps[appIndex];
      const cmdTemplate = String(app?.cmdLine || '').trim();
      const itemPath = String(body.itemPath || '').trim();
      if (!cmdTemplate || !itemPath) {
        return sendError(res, 400, 'Command line and itemPath are required');
      }
      const isCloud = isCloudSpec(itemPath);
      if (isCloud && /%local_path%/i.test(cmdTemplate)) {
        return sendError(res, 400, 'Cannot expand %local_path% for cloud items without a local download.');
      }
      const normCloud = itemPath.replace(/\\/g, '/');
      const colonIdx = normCloud.indexOf(':');
      const itemName = isCloud
        ? path.posix.basename(normCloud.slice(colonIdx + 1))
        : path.basename(itemPath);
      const parentPath = isCloud
        ? (normCloud.slice(colonIdx + 1).includes('/')
            ? `${normCloud.slice(0, colonIdx + 1)}${path.posix.dirname(normCloud.slice(colonIdx + 1))}`
            : normCloud.slice(0, colonIdx + 1))
        : path.dirname(itemPath);
      const { cmdLine, env: macroEnv } = expandExternalAppCommand(cmdTemplate, {
        item_path: itemPath,
        local_path: isCloud ? itemPath : path.resolve(itemPath),
        item_name: itemName,
        parent_path: parentPath,
      });
      const child = exec(cmdLine, { env: { ...process.env, ...macroEnv }, windowsHide: false });
      child.on('error', () => {});
      child.unref();
      return sendJson(res, 200, { ok: true, description: app.description || cmdTemplate, cmdLine });
    }

    if (method === 'GET' && pathname === '/api/fs/stat') {
      const target = searchParams.get('path') || '';
      return sendJson(res, 200, { ok: true, stat: statLocalPath(target) });
    }

    if (method === 'GET' && pathname === '/api/fs/disk-space') {
      const target = searchParams.get('path') || '';
      return sendJson(res, 200, { ok: true, space: getLocalDiskSpace(target) });
    }

    if (method === 'GET' && pathname === '/api/fs/diagnostics') {
      return sendJson(res, 200, { ok: true, diagnostics: getStorageDiagnostics() });
    }

    // [PFS-EXT:START api-cloud-routes] rclone multi-cloud endpoints — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    // ------------------------------------------------------------------
    // Cloud / rclone
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/cloud/version') {
      return sendJson(res, 200, { ok: true, ...(await rcloneVersion()) });
    }

    if (method === 'GET' && pathname === '/api/cloud/info') {
      const [ver, paths] = await Promise.all([rcloneVersion(), rcloneConfigPaths()]);
      return sendJson(res, 200, { ok: true, version: ver, paths });
    }

    if (method === 'GET' && pathname === '/api/cloud/providers') {
      const refresh = searchParams.get('refresh') === '1';
      return sendJson(res, 200, { ok: true, providers: await getCloudProviders({ forceRefresh: refresh }) });
    }

    if (method === 'GET' && pathname === '/api/cloud/accounts') {
      return sendJson(res, 200, { ok: true, accounts: await listConfiguredAccounts() });
    }

    if (method === 'POST' && pathname === '/api/cloud/accounts') {
      const body = await readJsonBody(req);
      const created = await createCloudAccount(body);
      return sendJson(res, 200, created);
    }

    if (pathname.startsWith('/api/cloud/accounts/')) {
      const rest = decodeURIComponent(pathname.slice('/api/cloud/accounts/'.length));
      if (method === 'POST' && rest.endsWith('/reconnect')) {
        const name = rest.slice(0, -'/reconnect'.length);
        return sendJson(res, 200, await reconnectCloudAccount(name));
      }
      if (method === 'PUT') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await updateCloudAccount({ name: rest, params: body.params || body }));
      }
      if (method === 'DELETE') {
        return sendJson(res, 200, await deleteCloudAccount(rest));
      }
    }

    if (method === 'POST' && pathname === '/api/cloud/test') {
      const body = await readJsonBody(req);
      if (!body.spec) return sendError(res, 400, 'spec is required');
      return sendJson(res, 200, await testCloudAccount(body.spec));
    }

    if (method === 'GET' && pathname === '/api/cloud/browse') {
      const spec = searchParams.get('spec') || '';
      const includeFiles = searchParams.get('files') === '1';
      if (!spec) return sendError(res, 400, 'spec query param is required');
      return sendJson(res, 200, { ok: true, ...(await browseCloudDir(spec, { includeFiles })) });
    }

    if (method === 'GET' && pathname === '/api/cloud/auth-status') {
      return sendJson(res, 200, { ok: true, auth: getAuthStatus() });
    }

    if (method === 'POST' && pathname === '/api/cloud/auth-cancel') {
      return sendJson(res, 200, { ok: true, ...cancelAuth() });
    }

    if (method === 'POST' && pathname === '/api/cloud/mkdir') {
      const body = await readJsonBody(req);
      if (!body.spec) return sendError(res, 400, 'spec is required');
      await rcloneMkdir(body.spec);
      return sendJson(res, 200, { ok: true, spec: body.spec });
    }

    if (method === 'GET' && pathname === '/api/cloud/quota') {
      const spec = searchParams.get('spec') || '';
      if (!spec) return sendError(res, 400, 'spec query param is required');
      return sendJson(res, 200, { ok: true, quota: await rcloneAbout(spec) });
    }
    // [PFS-EXT:END api-cloud-routes]

    // ------------------------------------------------------------------
    // Logs
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/logs') {
      const folder = searchParams.get('folder') || readGlobalConfig().logFolderPhrase || LOGS_DIR;
      return sendJson(res, 200, { ok: true, folder, logs: await listLogs(folder) });
    }

    if (method === 'GET' && pathname === '/api/logs/read') {
      const name = searchParams.get('name') || '';
      const folder = searchParams.get('folder') || readGlobalConfig().logFolderPhrase || LOGS_DIR;
      if (!name) return sendError(res, 400, 'name query param is required');
      return sendJson(res, 200, { ok: true, log: await readLog(name, folder) });
    }

    if (method === 'DELETE' && pathname.startsWith('/api/logs/')) {
      const name = decodeURIComponent(pathname.slice('/api/logs/'.length));
      const folder = searchParams.get('folder') || readGlobalConfig().logFolderPhrase || LOGS_DIR;
      return sendJson(res, 200, { ok: true, deleted: await deleteLog(name, folder) });
    }

    // ------------------------------------------------------------------
    // Resources
    // ------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/resources/icons') {
      return sendJson(res, 200, { ok: true, icons: listIcons() });
    }

    if (method === 'GET' && pathname === '/api/resources/sounds') {
      return sendJson(res, 200, { ok: true, sounds: listSounds() });
    }

    // [PFS-EXT:START api-smtp-test] Own SMTP Server test endpoint — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    // ------------------------------------------------------------------
    // Own SMTP Server Test Email
    // ------------------------------------------------------------------
    if (method === 'POST' && pathname === '/api/smtp/test') {
      const body = await readJsonBody(req);
      const globalCfg = readGlobalConfig();
      const smtpCfg = { ...globalCfg.smtp, ...(body.smtp || {}) };
      const targetEmail = body.to || smtpCfg.defaultTo || smtpCfg.fromAddress || smtpCfg.username;
      const result = await sendTestEmail(smtpCfg, targetEmail);
      return sendJson(res, 200, { ok: true, ...result });
    }
    // [PFS-EXT:END api-smtp-test]

    return sendError(res, 404, `API endpoint not found: ${method} ${pathname}`);
  } catch (err) {
    return sendError(res, 500, err.message);
  }
}

export function startServer(opts = {}) {
  ensureAppDirs();
  const iconCount = loadIcons();
  const config = parseCliArgs(process.argv.slice(2));
  const host = '127.0.0.1'; // strict loopback binding
  const port = opts.port ?? config.port;
  const noOpen = opts.noOpen ?? config.noOpen;
  const appMode = opts.appMode ?? config.appMode;

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', `http://${host}:${port}`);
    if (urlObj.pathname.startsWith('/api/')) {
      handleApi(req, res, urlObj);
      return;
    }
    if (serveStatic(req, res, urlObj.pathname)) {
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  server.listen(port, host, () => {
    const url = `http://${host}:${port}/`;
    console.log(`[${APP_NAME}] v${getVersionInfo().displayVersion}`);
    console.log(`[${APP_NAME}] Listening on ${url} (strictly 127.0.0.1)`);
    console.log(`[${APP_NAME}] Loaded ${iconCount} icon entries into RAM from resources/Icons.zip`);
    console.log(`[${APP_NAME}] Found ${listSounds().length} notification sound(s)`);
    if (!noOpen) {
      const opened = openUrlInBrowser(url, { appMode });
      console.log(`[${APP_NAME}] Browser launch: ${opened.method}`);
    }
  });

  const shutdown = () => {
    cancelAllRclone();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return { server, token: SESSION_TOKEN, port, host };
}

// Run directly when executed via `node src/application.mjs`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  startServer();
}
