// MuthuFileSync — Unified Local & Cloud (rclone) Abstract File System helpers
// Mirrors FreeFileSync/Source/afs/abstract.cpp

import path from 'node:path';
import { expandPathMacros, normalizeSlashes, trimTrailingSlashes } from '../base_tools.mjs';
import { IS_WINDOWS } from '../mfs_paths.mjs';

/**
 * Determine whether a folder/file spec refers to an rclone cloud remote.
 * Matches e.g. "gdrive:", "gdrive:My Folder", "sftp-srv:/var/www".
 * Excludes Windows drive letters like "C:\" or "D:/foo".
 */
export function isCloudSpec(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return false;
  // Windows drive letter (single alpha char followed by colon)
  if (/^[a-zA-Z]:([\\/]|$)/.test(s)) return false;
  // Local absolute Unix path or UNC path
  if (s.startsWith('/') || s.startsWith('\\\\') || s.startsWith('./') || s.startsWith('../')) return false;
  // rclone remote syntax: "<name>:<path>" where remote name >= 2 chars (or contains non-alpha)
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*:/.test(s);
}

/**
 * Parse a cloud spec into { remote, relPath, full }.
 */
export function parseCloudSpec(spec) {
  const s = String(spec ?? '').trim();
  const colonIdx = s.indexOf(':');
  if (colonIdx === -1) return { remote: '', relPath: normalizeSlashes(s), full: s };
  const remote = s.slice(0, colonIdx);
  const relPath = normalizeSlashes(s.slice(colonIdx + 1)).replace(/^\/+/, '').replace(/\/+$/, '');
  return {
    remote,
    relPath,
    full: relPath ? `${remote}:${relPath}` : `${remote}:`,
  };
}

/**
 * Resolve macros & normalize a local or cloud spec.
 */
export function resolveSpec(spec, context = {}) {
  const expanded = expandPathMacros(String(spec ?? '').trim(), context);
  if (!expanded) return '';
  if (isCloudSpec(expanded)) {
    const parsed = parseCloudSpec(expanded);
    return parsed.full;
  }
  return trimTrailingSlashes(path.resolve(expanded));
}

/**
 * Join a base local or cloud spec with a relative path.
 */
export function joinSpec(baseSpec, relPath) {
  const base = String(baseSpec ?? '').trim();
  const rel = normalizeSlashes(relPath).replace(/^\/+/, '');
  if (!rel) return base;

  if (isCloudSpec(base)) {
    const parsed = parseCloudSpec(base);
    const combined = parsed.relPath ? `${parsed.relPath}/${rel}` : rel;
    return `${parsed.remote}:${combined}`;
  }

  return path.join(base, ...rel.split('/').filter(Boolean));
}

/**
 * Return parent folder spec of a local or cloud spec.
 */
export function parentSpec(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return '';
  if (isCloudSpec(s)) {
    const parsed = parseCloudSpec(s);
    if (!parsed.relPath) return `${parsed.remote}:`;
    const parts = parsed.relPath.split('/').filter(Boolean);
    parts.pop();
    return parts.length ? `${parsed.remote}:${parts.join('/')}` : `${parsed.remote}:`;
  }
  return path.dirname(s);
}

/**
 * Derive a device grouping key for per-device parallel operations (F6 / F8).
 */
export function getDeviceKey(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return 'unknown';
  if (isCloudSpec(s)) {
    return `remote:${parseCloudSpec(s).remote.toLowerCase()}`;
  }
  if (IS_WINDOWS) {
    const m = s.match(/^([a-zA-Z]:)/);
    if (m) return `drive:${m[1].toUpperCase()}`;
    if (s.startsWith('\\\\')) {
      const parts = s.slice(2).split('\\').filter(Boolean);
      return `unc:${(parts[0] || '').toLowerCase()}`;
    }
  }
  return 'local:fs';
}

/**
 * Human-friendly display name for a spec.
 */
export function getDisplayPath(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return '';
  if (isCloudSpec(s)) {
    return parseCloudSpec(s).full;
  }
  return path.normalize(s);
}

export function getSpecKind(spec) {
  if (!String(spec ?? '').trim()) return 'empty';
  return isCloudSpec(spec) ? 'cloud' : 'local';
}

export function getBaseName(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return '';
  if (isCloudSpec(s)) {
    const { remote, relPath } = parseCloudSpec(s);
    return relPath ? path.posix.basename(relPath) : `${remote}:`;
  }
  return path.basename(s);
}

/**
 * Check if two local/cloud paths overlap (parent/child or identical).
 */
export function areSpecsDependent(specA, specB) {
  const a = String(specA ?? '').trim();
  const b = String(specB ?? '').trim();
  if (!a || !b) return false;

  const aCloud = isCloudSpec(a);
  const bCloud = isCloudSpec(b);
  if (aCloud !== bCloud) return false;

  if (aCloud) {
    const pa = parseCloudSpec(a);
    const pb = parseCloudSpec(b);
    if (pa.remote.toLowerCase() !== pb.remote.toLowerCase()) return false;
    const ra = pa.relPath.toLowerCase();
    const rb = pb.relPath.toLowerCase();
    if (!ra || !rb) return true;
    return ra === rb || ra.startsWith(rb + '/') || rb.startsWith(ra + '/');
  }

  const na = normalizeSlashes(path.resolve(a)).toLowerCase().replace(/\/+$/, '');
  const nb = normalizeSlashes(path.resolve(b)).toLowerCase().replace(/\/+$/, '');
  return na === nb || na.startsWith(nb + '/') || nb.startsWith(na + '/');
}

export function getRelativePath(baseSpec, fullSpec) {
  if (isCloudSpec(baseSpec) && isCloudSpec(fullSpec)) {
    const pb = parseCloudSpec(baseSpec);
    const pf = parseCloudSpec(fullSpec);
    if (pb.remote !== pf.remote) return pf.relPath;
    if (!pb.relPath) return pf.relPath;
    if (pf.relPath.startsWith(pb.relPath + '/')) {
      return pf.relPath.slice(pb.relPath.length + 1);
    }
    return '';
  }
  return normalizeSlashes(path.relative(baseSpec, fullSpec));
}
