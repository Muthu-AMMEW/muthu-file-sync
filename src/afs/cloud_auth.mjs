// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// Dynamic rclone cloud provider discovery & account setup
// Supports Google Drive, SFTP, FTP, WebDAV, and ALL providers from `rclone config providers`.

import { killChildProcess, rcloneConfigPaths, rcloneListRemotes, rcloneLsJson, rcloneRun } from './rclone.mjs';
import { safeJsonParse, sanitizeFileName } from '../base_tools.mjs';

let cachedProviders = null;
let activeAuthChild = null;
let authCancelledByUser = false;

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

const SECRET_KEY_RE = /pass|secret|token|key_file_data/i;
let activeAuthSecrets = [];

/**
 * Redact sensitive values (client_secret, access_token, refresh_token, id_token,
 * token, pass/password, secret_access_key, key_file_data) from rclone log lines
 * and error strings while preserving OAuth authorization URLs (e.g. ?state=...).
 */
export function redactSecrets(input, extraSecrets = []) {
  let out = String(input ?? '');
  if (!out) return out;

  // 1. Replace any exact known secret values submitted by the caller
  const literals = Array.from(
    new Set(
      [...extraSecrets, ...activeAuthSecrets]
        .map((s) => String(s ?? '').trim())
        .filter((s) => s.length >= 3 && s !== '********')
    )
  ).sort((a, b) => b.length - a.length);
  for (const secret of literals) {
    out = out.split(secret).join('********');
  }

  // 2. Redact JSON-formatted secrets (skip token_type / token_url / token_uri / token_expiry)
  out = out.replace(
    /("(?:client_secret|access_token|refresh_token|id_token|secret_access_key|key_file_data|pass(?:word)?|token)"\s*:\s*")([^"]*)(")/gi,
    (m, pre, val, post) => (!val || val === '********' ? m : `${pre}********${post}`)
  );

  // 3. Redact CLI / INI / query key=value or key: value forms
  out = out.replace(
    /(\b(?:client_secret|access_token|refresh_token|id_token|secret_access_key|key_file_data|pass(?:word)?|token)(?!_type|_url|_uri|_expiry)\b\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s&,;}\]]+)/gi,
    (m, pre, rawVal) => {
      if (!rawVal || rawVal === '********' || rawVal === '""' || rawVal === "''") return m;
      if ((rawVal.startsWith('"') && rawVal.endsWith('"')) || (rawVal.startsWith("'") && rawVal.endsWith("'"))) {
        const q = rawVal[0];
        return rawVal.slice(1, -1) === '********' ? m : `${pre}${q}********${q}`;
      }
      return `${pre}********`;
    }
  );

  return out;
}

function collectParamSecrets(params) {
  if (!params || typeof params !== 'object') return [];
  const out = [];
  for (const [k, v] of Object.entries(params)) {
    if (SECRET_KEY_RE.test(k) && v !== undefined && v !== null && String(v).trim()) {
      out.push(String(v));
    }
  }
  return out;
}

function startAuthTracking(action, remoteName, type = '', secrets = []) {
  authCancelledByUser = false;
  activeAuthSecrets = Array.isArray(secrets) ? secrets : [];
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

export function recordAuthLine(line) {
  const clean = String(line ?? '').trim();
  if (!clean) return;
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
  authState.logs.push({ time: new Date().toISOString(), text: redactSecrets(clean) });
  if (authState.logs.length > MAX_AUTH_LOGS) {
    authState.logs.shift();
  }
}

function finishAuthTracking(error = null) {
  activeAuthChild = null;
  authState.running = false;
  authState.done = !error;
  authState.error = error ? redactSecrets(error.message || error) : null;
  authState.finishedAt = new Date().toISOString();
  activeAuthSecrets = [];
}

/**
 * Cancel any currently running OAuth config create / reconnect child process
 * so the local callback server (127.0.0.1:53682) is released immediately.
 */
export function cancelAuth() {
  if (!activeAuthChild) {
    return { cancelled: false };
  }
  const child = activeAuthChild;
  activeAuthChild = null;
  authCancelledByUser = true;
  killChildProcess(child);
  authState.running = false;
  authState.done = false;
  authState.error = 'Authorization cancelled by user.';
  authState.finishedAt = new Date().toISOString();
  activeAuthSecrets = [];
  return { cancelled: true };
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

  const paramSecrets = collectParamSecrets(params);
  startAuthTracking('create', cleanName, type, paramSecrets);
  let res;
  try {
    res = await rcloneRun(args, {
      track: false,
      timeoutMs: allowOAuth ? 180000 : 30000,
      onSpawn: (child) => { activeAuthChild = child; },
      onStdoutLine: recordAuthLine,
      onStderrLine: recordAuthLine,
    });
  } catch (err) {
    const safeErr = new Error(redactSecrets(err.message || err, paramSecrets));
    finishAuthTracking(safeErr);
    throw safeErr;
  }

  if (res.code !== 0) {
    const msg = authCancelledByUser
      ? 'Authorization cancelled by user.'
      : redactSecrets(res.stderr.trim() || res.stdout.trim() || `Failed to create remote "${cleanName}"`, paramSecrets);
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
    output: redactSecrets(res.stdout.trim(), paramSecrets),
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

  const paramSecrets = collectParamSecrets(params);
  const res = await rcloneRun(args, { track: false, timeoutMs: 120000 });
  if (res.code !== 0) {
    throw new Error(redactSecrets(res.stderr.trim() || res.stdout.trim() || `Failed to update remote "${cleanName}"`, paramSecrets));
  }
  return { ok: true, name: cleanName, spec: `${cleanName}:`, output: redactSecrets(res.stdout.trim(), paramSecrets) };
}

/**
 * Delete an rclone remote from rclone.conf.
 */
export async function deleteCloudAccount(name) {
  const cleanName = String(name || '').replace(/:$/, '').trim();
  if (!cleanName) throw new Error('Remote name is required.');
  const res = await rcloneRun(['config', 'delete', cleanName], { track: false, timeoutMs: 15000 });
  if (res.code !== 0) {
    throw new Error(redactSecrets(res.stderr.trim() || `Failed to delete remote "${cleanName}"`));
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
      onSpawn: (child) => { activeAuthChild = child; },
      onStdoutLine: recordAuthLine,
      onStderrLine: recordAuthLine,
    });
  } catch (err) {
    const safeErr = new Error(redactSecrets(err.message || err));
    finishAuthTracking(safeErr);
    throw safeErr;
  }
  if (res.code !== 0) {
    const msg = authCancelledByUser
      ? 'Authorization cancelled by user.'
      : redactSecrets(res.stderr.trim() || res.stdout.trim() || `Failed to reconnect remote "${cleanName}"`);
    finishAuthTracking(new Error(msg));
    throw new Error(msg);
  }
  finishAuthTracking(null);
  return { ok: true, name: cleanName, authUrl: authState.authUrl, output: redactSecrets(res.stdout.trim()) };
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
