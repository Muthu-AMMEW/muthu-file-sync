// MuthuFileSync — Dynamic rclone cloud provider discovery & account setup
// Supports Google Drive, SFTP, FTP, WebDAV, and ALL providers from `rclone config providers`.

import { rcloneConfigPaths, rcloneListRemotes, rcloneLsJson, rcloneRun } from './rclone.mjs';
import { safeJsonParse, sanitizeFileName } from '../base_tools.mjs';

let cachedProviders = null;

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

  const res = await rcloneRun(args, {
    track: false,
    timeoutMs: allowOAuth ? 180000 : 30000,
  });

  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || res.stdout.trim() || `Failed to create remote "${cleanName}"`);
  }

  return {
    ok: true,
    name: cleanName,
    spec: `${cleanName}:`,
    type,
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
  const res = await rcloneRun(['config', 'reconnect', `${cleanName}:`], {
    track: false,
    timeoutMs: 180000,
  });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `Failed to reconnect remote "${cleanName}"`);
  }
  return { ok: true, name: cleanName, output: res.stdout.trim() };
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
