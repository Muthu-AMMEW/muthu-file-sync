// MuthuFileSync — Shared backend utilities
// Mirrors FreeFileSync/Source/base_tools.cpp

import crypto from 'node:crypto';
import path from 'node:path';

export const BYTES_PER_KILO = 1024;
export const BYTES_PER_MEGA = 1024 * 1024;
export const BYTES_PER_GIGA = 1024 * 1024 * 1024;
export const FAT_FILE_TIME_PRECISION_SEC = 2;

export function normalizeSlashes(p) {
  return String(p ?? '').replace(/\\/g, '/');
}

export function trimTrailingSlashes(p) {
  const s = String(p ?? '').trim();
  if (/^[a-zA-Z]:[\\/]?$/.test(s)) return s.replace(/\//g, '\\').replace(/\\?$/, '\\');
  if (s === '/' || s === '\\') return '/';
  if (/^[a-zA-Z0-9._-]+:$/.test(s)) return s; // bare rclone remote "gdrive:"
  return s.replace(/[\\/]+$/, '');
}

export function sanitizeFileName(name, fallback = 'item') {
  const cleaned = String(name ?? '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.+$/, '')
    .trim();
  return cleaned || fallback;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(2)} MB`;
  if (n < 1024 ** 4) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  return `${(n / 1024 ** 4).toFixed(2)} TB`;
}

export function formatDurationMs(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatTimestamp(date = new Date(), { fileSafe = false } = {}) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  const y = d.getFullYear();
  const mo = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const h = pad(d.getHours());
  const mi = pad(d.getMinutes());
  const s = pad(d.getSeconds());
  if (fileSafe) return `${y}-${mo}-${day} ${h}${mi}${s}`;
  return `${y}-${mo}-${day} ${h}:${mi}:${s}`;
}

export function formatTimestampShort(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegex(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Convert FreeFileSync / rclone wildcard filter pattern to a RegExp
 * matching normalized relative paths (using forward slashes, no leading slash).
 */
export function compileFilterPattern(rawPattern) {
  let pat = normalizeSlashes(rawPattern).trim();
  if (!pat) return null;

  const isDirOnly = pat.endsWith('/');
  if (isDirOnly) pat = pat.slice(0, -1);

  const anchored = pat.startsWith('/');
  if (anchored) pat = pat.slice(1);

  // Match FreeFileSync path_filter.cpp:87-88: unanchored leading "*/" matches BOTH root and nested paths
  if (!anchored && pat.startsWith('*/')) {
    pat = pat.slice(2);
  }
  if (!pat) return null;

  // Convert glob tokens to regex
  let re = '';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '*') {
      if (pat[i + 1] === '*') {
        re += '.*';
        i++;
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else {
      re += escapeRegex(ch);
    }
  }

  // FFS rules: patterns without leading '/' match at any directory depth
  const prefix = anchored ? '^' : '(?:^|/)';
  const suffix = isDirOnly ? '(?:/.*)?$' : '$';
  try {
    return new RegExp(`${prefix}${re}${suffix}`, 'i');
  } catch {
    return null;
  }
}

export function splitFilterLines(filterText) {
  return String(filterText ?? '')
    .split(/\r?\n|;/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
}

export function parseSizeToBytes(str) {
  const s = String(str ?? '').trim();
  const m = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMGTPE]?i?B?)?$/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  const unit = (m[2] || 'B').toUpperCase();
  const map = {
    B: 1,
    K: 1000, KB: 1000, KI: 1024, KIB: 1024,
    M: 1000 ** 2, MB: 1000 ** 2, MI: 1024 ** 2, MIB: 1024 ** 2,
    G: 1000 ** 3, GB: 1000 ** 3, GI: 1024 ** 3, GIB: 1024 ** 3,
    T: 1000 ** 4, TB: 1000 ** 4, TI: 1024 ** 4, TIB: 1024 ** 4,
    P: 1000 ** 5, PB: 1000 ** 5, PI: 1024 ** 5, PIB: 1024 ** 5,
  };
  return Math.round(val * (map[unit] || 1));
}

export function hashPairKey(leftSpec, rightSpec) {
  return crypto
    .createHash('sha1')
    .update(`${String(leftSpec || '').trim()}||${String(rightSpec || '').trim()}`)
    .digest('hex')
    .slice(0, 16);
}

export function parseIsoTimeMs(isoOrDate) {
  if (!isoOrDate) return 0;
  if (typeof isoOrDate === 'number') return isoOrDate;
  const t = Date.parse(isoOrDate);
  return Number.isFinite(t) ? t : 0;
}

export function expandPathMacros(phrase, context = {}) {
  let out = String(phrase ?? '');
  const now = context.now instanceof Date ? context.now : new Date();
  const pad = (v) => String(v).padStart(2, '0');
  const macros = {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    timestamp: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    yyyy: String(now.getFullYear()),
    mm: pad(now.getMonth() + 1),
    dd: pad(now.getDate()),
    weekday: now.toLocaleDateString('en-US', { weekday: 'long' }),
    ...context,
  };
  out = out.replace(/%([a-zA-Z0-9_]+)%/g, (match, key) => {
    const lk = key.toLowerCase();
    if (lk in macros && typeof macros[lk] === 'string') return macros[lk];
    if (key in process.env) return process.env[key];
    return match;
  });
  return out;
}

export function isSubPath(parentPath, candidatePath) {
  const rel = path.relative(parentPath, candidatePath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function clampInt(val, min, max, fallback = min) {
  const n = parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function stripAnsi(str) {
  return String(str ?? '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}
