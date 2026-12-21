// MuthuFileSync — Dynamic rclone cloud provider discovery & account setup
// Supports Google Drive, SFTP, FTP, WebDAV, and ALL providers from `rclone config providers`.

import { rcloneConfigPaths, rcloneListRemotes, rcloneLsJson, rcloneRun } from './rclone.mjs';
import { safeJsonParse, sanitizeFileName } from '../base_tools.mjs';

let cachedProviders = null;

// Live OAuth setup state polled by GET /api/cloud/auth-status
const MAX_AUTH_LOGS = 120;
const authState = {
  running: false,
  action: '',      // 'create' | 'reconnect'
  remoteName: '',
  type: '',
  authUrl: '',
  logs: [],
  error: null,
  done: false,
  startedAt: null,
  finishedAt: null,
};

function startAuthTracking(action, remoteName, type = '') {
  authState.running = true;
  authState.action = action;
  authState.remoteName = remoteName;
  authState.type = type;
  authState.authUrl = '';
  authState.logs = [];
  authState.error = null;
  authState.done = false;
  authState.startedAt = new Date().toISOString();
  authState.finishedAt = null;
}

function recordAuthLine(line) {
  const clean = String(line ?? '').trim();
  if (!clean) return;
  authState.logs.push({ time: new Date().toISOString(), text: clean });
  if (authState.logs.length > MAX_AUTH_LOGS) {
    authState.logs.shift();
  }
  const localMatch = clean.match(/http:\/\/127\.0\.0\.1:\d+\/auth\S*/i);
  const httpsMatch = !localMatch ? clean.match(/https:\/\/\S+/i) : null;
  const rawUrl = localMatch?.[0] || httpsMatch?.[0] || '';
  if (rawUrl) {
    const cleanedUrl = rawUrl.replace(/[).,;"'\]>]+$/, '');
    // Prefer local rclone auth link if found, otherwise keep latest HTTPS link
    if (localMatch || !authState.authUrl) {
      authState.authUrl = cleanedUrl;
    }
  }
}

function finishAuthTracking(error = null) {
  authState.running = false;
  authState.done = !error;
  authState.error = error ? String(error.message || error) : null;
  authState.finishedAt = new Date().toISOString();
}

export function getAuthStatus() {
  return {
    running: authState.running,
    action: authState.action,
    remoteName: authState.remoteName,
    type: authState.type,
    authUrl: authState.authUrl,
    logs: authState.logs.slice(-MAX_AUTH_LOGS),
    error: authState.error,
    done: authState.done,
    startedAt: authState.startedAt,
    finishedAt: authState.finishedAt,
  };
}

// Primary quick-access providers shown alongside "More Clouds" in Access Online Storage dialog
const PRIMARY_TYPES = new Set(['drive', 'sftp', 'ftp']);

/**
 * Fetch and cache all cloud providers dynamically from `rclone config providers`.
 */
export async function getCloudProviders({ forceRefresh = false } = {}) {
  if (cachedProviders && !forceRefresh) return cachedProviders;

  const res = await rcloneRun(['config', 'providers'], { track: false, timeoutMs: 30000 });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || 'Failed to read rclone config providers');
  }

  const rawList = safeJsonParse(res.stdout, []);
  if (!Array.isArray(rawList)) {
    throw new Error('Invalid JSON returned by rclone config providers');
  }

  const providers = rawList.map((p) => {
    const options = Array.isArray(p.Options) ? p.Options : [];
    const basicOptions = options
      .filter((o) => !o.Advanced)
      .map((o) => ({
        name: o.Name,
        help: o.Help || '',
        defaultVal: o.DefaultStr ?? o.Default ?? '',
        required: Boolean(o.Required),
        isPassword: Boolean(o.IsPassword),
        type: o.Type || 'string',
        examples: Array.isArray(o.Examples)
          ? o.Examples.map((ex) => ({ value: ex.Value, help: ex.Help || '' }))
          : [],
      }));

    return {
      name: p.Name,
      prefix: p.Prefix || p.Name,
      description: p.Description || p.Name,
      isPrimary: PRIMARY_TYPES.has(p.Name),
      options: basicOptions,
      hasOAuth: ['drive', 'dropbox', 'onedrive', 'box', 'pcloud', 'yandex', 'google photos', 'sharepoint'].includes(p.Name),
    };
  });

  providers.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.description.localeCompare(b.description);
  });

  cachedProviders = providers;
  return providers;
}

/**
 * Return configured rclone remotes enriched with their config dump (passwords redacted).
 */
export async function listConfiguredAccounts() {
  const remotes = await rcloneListRemotes();
  let dump = {};
  try {
    const res = await rcloneRun(['config', 'dump'], { track: false, timeoutMs: 15000 });
    if (res.code === 0) dump = safeJsonParse(res.stdout, {}) || {};
  } catch {
    // non-fatal
  }

  return remotes.map((r) => {
    const cfg = dump[r.name] || {};
    const safeCfg = {};
    for (const [k, v] of Object.entries(cfg)) {
      if (/pass|secret|token|key_file_data/i.test(k)) {
        safeCfg[k] = v ? '********' : '';
      } else {
        safeCfg[k] = v;
      }
    }
    return {
      ...r,
      config: safeCfg,
      user: cfg.user || cfg.account || cfg.email || '',
      host: cfg.host || '',
      port: cfg.port || '',
    };
  });
}

/**
 * Create a new rclone remote (supports OAuth browser auth, SFTP, FTP, WebDAV, or any provider).
 */
export async function createCloudAccount({ name, type, params = {}, allowOAuth = true }) {
  const cleanName = sanitizeFileName(String(name || '').replace(/[:\s]/g, '_'), '').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleanName) throw new Error('Remote name is required.');
  if (!type) throw new Error('Cloud provider type is required.');

  const args = ['config', 'create', cleanName, type];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    args.push(String(k), String(v));
  }

  // For non-OAuth or explicit params, avoid interactive browser wait
  if (!allowOAuth) {
    args.push('--non-interactive');
  }

  startAuthTracking('create', cleanName, type);
  let res;
  try {
    res = await rcloneRun(args, {
      track: false,
      timeoutMs: allowOAuth ? 180000 : 30000,
      onStdoutLine: recordAuthLine,
      onStderrLine: recordAuthLine,
    });
  } catch (err) {
    finishAuthTracking(err);
    throw err;
  }

  if (res.code !== 0) {
    const msg = res.stderr.trim() || res.stdout.trim() || `Failed to create remote "${cleanName}"`;
    finishAuthTracking(new Error(msg));
    throw new Error(msg);
  }

  finishAuthTracking(null);
  return {
    ok: true,
    name: cleanName,
    spec: `${cleanName}:`,
    type,
    authUrl: authState.authUrl,
    output: res.stdout.trim(),
  };
}

/**
 * Update an existing rclone remote.
 */
export async function updateCloudAccount({ name, params = {} }) {
  const cleanName = String(name || '').replace(/:$/, '').trim();
  if (!cleanName) throw new Error('Remote name is required.');

  const args = ['config', 'update', cleanName];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue;
    args.push(String(k), String(v));
  }

  const res = await rcloneRun(args, { track: false, timeoutMs: 120000 });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `Failed to update remote "${cleanName}"`);
  }
  return { ok: true, name: cleanName, spec: `${cleanName}:`, output: res.stdout.trim() };
}

/**
 * Delete an rclone remote from rclone.conf.
 */
export async function deleteCloudAccount(name) {
  const cleanName = String(name || '').replace(/:$/, '').trim();
  if (!cleanName) throw new Error('Remote name is required.');
  const res = await rcloneRun(['config', 'delete', cleanName], { track: false, timeoutMs: 15000 });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `Failed to delete remote "${cleanName}"`);
  }
  return { ok: true, name: cleanName };
}

/**
 * Reconnect / refresh OAuth token for an existing remote.
 */
export async function reconnectCloudAccount(name) {
  const cleanName = String(name || '').replace(/:$/, '').trim();
  if (!cleanName) throw new Error('Remote name is required.');
  startAuthTracking('reconnect', cleanName);
  let res;
  try {
    res = await rcloneRun(['config', 'reconnect', `${cleanName}:`], {
      track: false,
      timeoutMs: 180000,
      onStdoutLine: recordAuthLine,
      onStderrLine: recordAuthLine,
    });
  } catch (err) {
    finishAuthTracking(err);
    throw err;
  }
  if (res.code !== 0) {
    const msg = res.stderr.trim() || `Failed to reconnect remote "${cleanName}"`;
    finishAuthTracking(new Error(msg));
    throw new Error(msg);
  }
  finishAuthTracking(null);
  return { ok: true, name: cleanName, authUrl: authState.authUrl, output: res.stdout.trim() };
}

/**
 * Test connectivity to a cloud remote by listing its top-level entries.
 */
export async function testCloudAccount(spec) {
  const target = spec.includes(':') ? spec : `${spec}:`;
  const entries = await rcloneLsJson(target, { recursive: false, timeoutMs: 30000, track: false });
  return {
    ok: true,
    spec: target,
    entryCount: entries.length,
    sample: entries.slice(0, 10).map((e) => ({ name: e.Name, isDir: Boolean(e.IsDir) })),
  };
}

/**
 * Browse folders/files inside a cloud remote (used by Access Online Storage dialog).
 */
export async function browseCloudDir(spec, { includeFiles = false } = {}) {
  const target = spec.includes(':') ? spec : `${spec}:`;
  const entries = await rcloneLsJson(target, { recursive: false, timeoutMs: 60000, track: false });
  const mapped = entries
    .filter((e) => includeFiles || e.IsDir)
    .map((e) => ({
      name: e.Name,
      path: `${target.replace(/\/+$/, '')}${target.endsWith(':') ? '' : '/'}${e.Name}`,
      isDir: Boolean(e.IsDir),
      size: Number(e.Size) || 0,
      modifiedAt: e.ModTime || null,
    }))
    .sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

  return {
    currentPath: target,
    entries: mapped,
  };
}

export async function getCloudInfo() {
  const paths = await rcloneConfigPaths();
  return paths;
}
