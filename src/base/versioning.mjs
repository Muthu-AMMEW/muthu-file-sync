// MuthuFileSync — Local & Cloud Versioning engine
// Mirrors FreeFileSync/Source/base/versioning.cpp
// Styles: replace, timestampFolder, timestampFile + retention limits (maxAgeDays, countMin, countMax).

import fs from 'node:fs';
import path from 'node:path';
import { expandPathMacros, formatTimestampShort, normalizeSlashes } from '../base_tools.mjs';
import { isCloudSpec, joinSpec } from '../afs/abstract.mjs';
import { rcloneDeleteFile, rcloneLsJson, rcloneMkdir, rcloneMoveTo } from '../afs/rclone.mjs';
import { VersioningStyle } from '../config.mjs';

/**
 * Compute destination spec inside the versioning folder for a replaced/deleted file.
 */
export function buildVersionTargetSpec({
  versioningFolderPhrase,
  relPath,
  style = VersioningStyle.replace,
  syncTimestamp = new Date(),
}) {
  const baseSpec = expandPathMacros(String(versioningFolderPhrase || '').trim(), { now: syncTimestamp });
  if (!baseSpec) throw new Error('Versioning folder path is not configured.');

  const cleanRel = normalizeSlashes(relPath).replace(/^\/+/, '');
  const stamp = formatTimestampShort(syncTimestamp); // YYYY-MM-DD HHMMSS

  if (style === VersioningStyle.timestampFolder) {
    return joinSpec(baseSpec, `${stamp}/${cleanRel}`);
  }

  if (style === VersioningStyle.timestampFile) {
    // Match FreeFileSync versioning.cpp:91 ("Sample.txt YYYY-MM-DD HHMMSS.txt")
    const base = path.posix.basename(cleanRel);
    const ext = path.posix.extname(base);
    return joinSpec(baseSpec, `${cleanRel} ${stamp}${ext}`);
  }

  // VersioningStyle.replace
  return joinSpec(baseSpec, cleanRel);
}

/**
 * Move an existing local or cloud file to the configured versioning folder before overwrite/delete.
 */
export async function moveFileToVersioning({
  sourceSpec,
  relPath,
  versioningFolderPhrase,
  style = VersioningStyle.replace,
  syncTimestamp = new Date(),
  extraArgs = [],
}) {
  const targetSpec = buildVersionTargetSpec({
    versioningFolderPhrase,
    relPath,
    style,
    syncTimestamp,
  });

  const srcCloud = isCloudSpec(sourceSpec);
  const dstCloud = isCloudSpec(targetSpec);

  if (srcCloud || dstCloud) {
    // rclone handles cloud<->cloud, local->cloud, cloud->local seamlessly
    await rcloneMoveTo(sourceSpec, targetSpec, { extraArgs });
    return { moved: true, targetSpec, mode: 'rclone' };
  }

  // Pure local-to-local move
  if (!fs.existsSync(sourceSpec)) return { moved: false, missing: true };
  fs.mkdirSync(path.dirname(targetSpec), { recursive: true });
  try {
    fs.renameSync(sourceSpec, targetSpec);
  } catch {
    // Cross-device move fallback
    fs.copyFileSync(sourceSpec, targetSpec);
    fs.unlinkSync(sourceSpec);
  }
  return { moved: true, targetSpec, mode: 'local' };
}

/**
 * Ensure versioning folder exists (local or cloud).
 */
export async function ensureVersioningFolder(versioningFolderPhrase) {
  const baseSpec = expandPathMacros(String(versioningFolderPhrase || '').trim());
  if (!baseSpec) return;
  if (isCloudSpec(baseSpec)) {
    await rcloneMkdir(baseSpec);
  } else {
    fs.mkdirSync(baseSpec, { recursive: true });
  }
}

function parseStampToLocalMs(stamp) {
  const m = String(stamp || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2})(\d{2})(\d{2})$/);
  if (!m) return 0;
  const d = new Date(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
    parseInt(m[4], 10),
    parseInt(m[5], 10),
    parseInt(m[6], 10)
  );
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

/**
 * Parse timestamp suffix inserted by timestampFile style:
 *   - Upstream FFS format: "<name>.<ext> YYYY-MM-DD HHMMSS.<ext>" (or "<name> YYYY-MM-DD HHMMSS" without ext)
 *   - Legacy MFS format:   "<stem> YYYY-MM-DD HHMMSS.<ext>"
 */
function extractVersionGroupKey(relPath, style) {
  const norm = normalizeSlashes(relPath);
  if (style === VersioningStyle.timestampFolder) {
    const m = norm.match(/^(\d{4}-\d{2}-\d{2} \d{6})\/(.+)$/);
    if (m) return { key: m[2], stamp: m[1], versionTimeMs: parseStampToLocalMs(m[1]) };
    return null;
  }
  if (style === VersioningStyle.timestampFile) {
    const dir = path.posix.dirname(norm);
    const base = path.posix.basename(norm);
    const ext = path.posix.extname(base);
    const stem = ext ? base.slice(0, -ext.length) : base;

    // 1. Upstream FFS format: "<origName> YYYY-MM-DD HHMMSS<ext>" where origName ends with ext
    const mFfs = stem.match(/^(.+)\s(\d{4}-\d{2}-\d{2} \d{6})$/);
    if (mFfs) {
      const candidate = mFfs[1];
      const origName = (ext && candidate.toLowerCase().endsWith(ext.toLowerCase()))
        ? candidate
        : `${candidate}${ext}`;
      const key = dir && dir !== '.' ? `${dir}/${origName}` : origName;
      return { key, stamp: mFfs[2], versionTimeMs: parseStampToLocalMs(mFfs[2]) };
    }
    return null;
  }
  return null;
}

function removeEmptyDirsLocal(baseDir, currentDir = baseDir) {
  if (!fs.existsSync(currentDir)) return;
  for (const ent of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      removeEmptyDirsLocal(baseDir, path.join(currentDir, ent.name));
    }
  }
  if (path.resolve(currentDir) !== path.resolve(baseDir)) {
    try {
      if (fs.readdirSync(currentDir).length === 0) fs.rmdirSync(currentDir);
    } catch {
      // ignore non-empty or permission error
    }
  }
}

/**
 * Enforce retention limits (versionMaxAgeDays, versionCountMin, versionCountMax) on versioning folder.
 * Matches versioning.cpp:506-530: age cutoff uses local midnight against the version timestamp
 * (NOT file mtimeMs, so archiving an older file today does not immediately delete the new backup).
 */
export async function pruneVersioningFolder({
  versioningFolderPhrase,
  style = VersioningStyle.replace,
  versionMaxAgeDays = 0,
  versionCountMin = 0,
  versionCountMax = 0,
  onLog,
}) {
  if (style === VersioningStyle.replace) return { removed: 0 };
  if (versionMaxAgeDays <= 0 && versionCountMax <= 0) return { removed: 0 };

  const baseSpec = expandPathMacros(String(versioningFolderPhrase || '').trim());
  if (!baseSpec) return { removed: 0 };

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const cutoffMs = versionMaxAgeDays > 0 ? midnight.getTime() - versionMaxAgeDays * 86400 * 1000 : 0;
  const groups = new Map(); // origRelPath -> [{ spec, versionTimeMs, stamp, isCloud }]

  if (isCloudSpec(baseSpec)) {
    let items = [];
    try {
      items = await rcloneLsJson(baseSpec, { recursive: true, filesOnly: true, track: false });
    } catch {
      return { removed: 0 };
    }
    for (const it of items) {
      const rel = normalizeSlashes(it.Path || it.Name || '');
      const parsed = extractVersionGroupKey(rel, style);
      if (!parsed) continue;
      if (!groups.has(parsed.key)) groups.set(parsed.key, []);
      groups.get(parsed.key).push({
        spec: joinSpec(baseSpec, rel),
        versionTimeMs: parsed.versionTimeMs || (it.ModTime ? Date.parse(it.ModTime) : 0),
        stamp: parsed.stamp,
        isCloud: true,
      });
    }
  } else {
    if (!fs.existsSync(baseSpec)) return { removed: 0 };
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          walk(full);
        } else if (ent.isFile()) {
          const rel = normalizeSlashes(path.relative(baseSpec, full));
          const parsed = extractVersionGroupKey(rel, style);
          if (!parsed) continue;
          const st = fs.statSync(full);
          if (!groups.has(parsed.key)) groups.set(parsed.key, []);
          groups.get(parsed.key).push({
            spec: full,
            versionTimeMs: parsed.versionTimeMs || st.mtimeMs,
            stamp: parsed.stamp,
            isCloud: false,
          });
        }
      }
    };
    walk(baseSpec);
  }

  let removed = 0;
  for (const [, versions] of groups.entries()) {
    // Newest first
    versions.sort((a, b) => b.stamp.localeCompare(a.stamp));

    for (let idx = 0; idx < versions.length; idx++) {
      const v = versions[idx];
      const rank = idx + 1; // 1 = newest
      const overMaxCount = versionCountMax > 0 && rank > versionCountMax;
      const expiredByAge = cutoffMs > 0 && v.versionTimeMs > 0 && v.versionTimeMs < cutoffMs && rank > Math.max(0, versionCountMin);

      if (overMaxCount || expiredByAge) {
        try {
          if (v.isCloud) await rcloneDeleteFile(v.spec);
          else fs.unlinkSync(v.spec);
          removed++;
          if (onLog) onLog('info', `Pruned old version: ${v.spec}`);
        } catch (err) {
          if (onLog) onLog('warning', `Failed to prune version ${v.spec}: ${err.message}`);
        }
      }
    }
  }

  if (removed > 0 && !isCloudSpec(baseSpec)) {
    removeEmptyDirsLocal(baseSpec);
  }

  return { removed };
}
