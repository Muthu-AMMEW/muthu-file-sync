// MuthuFileSync — Comparison engine (Time+Size / File Content Hash / Size)
// + .lst baseline persistence + rclone bisync --dry-run parser
// Mirrors FreeFileSync/Source/base/comparison.cpp

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BASELINE_DIR, ensureDirSync } from '../mfs_paths.mjs';
import { hashPairKey, normalizeSlashes, parseIsoTimeMs, safeJsonParse, stripAnsi } from '../base_tools.mjs';
import { isCloudSpec } from '../afs/abstract.mjs';
import { rcloneBisync, rcloneLsJson, splitExtraArgs } from '../afs/rclone.mjs';
import { CompareVariant, SymLinkHandling } from '../config.mjs';
import { buildRcloneFilterArgs, combineFilters, createFilterMatcher, withHardExcludes } from './path_filter.mjs';
import { determineRowAction, getSyncVariant, computeComparisonStats } from './algorithm.mjs';
import { statusHandler } from '../status_handler.mjs';

export const CompareResult = Object.freeze({
  EQUAL: 'FILE_EQUAL',
  LEFT_ONLY: 'FILE_LEFT_ONLY',
  RIGHT_ONLY: 'FILE_RIGHT_ONLY',
  LEFT_NEWER: 'FILE_LEFT_NEWER',
  RIGHT_NEWER: 'FILE_RIGHT_NEWER',
  DIFFERENT: 'FILE_DIFFERENT_CONTENT',
  CONFLICT: 'FILE_CONFLICT',
});

// ---------------------------------------------------------------------------
// .lst Baseline database (tracks last synced state for Two-way / Update change detection)
// ---------------------------------------------------------------------------

export function getBaselinePath(leftSpec, rightSpec) {
  ensureDirSync(BASELINE_DIR);
  const key = hashPairKey(leftSpec, rightSpec);
  return path.join(BASELINE_DIR, `${key}.lst`);
}

export function loadBaseline(leftSpec, rightSpec) {
  const filePath = getBaselinePath(leftSpec, rightSpec);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = safeJsonParse(raw, null);
    if (!parsed || !parsed.entries || typeof parsed.entries !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBaseline(leftSpec, rightSpec, entriesMap) {
  const filePath = getBaselinePath(leftSpec, rightSpec);
  ensureDirSync(BASELINE_DIR);
  const entries = {};
  for (const [relPath, meta] of entriesMap instanceof Map ? entriesMap.entries() : Object.entries(entriesMap || {})) {
    entries[relPath] = {
      isDir: Boolean(meta.isDir),
      size: Number(meta.size) || 0,
      mtimeMs: Number(meta.mtimeMs) || 0,
      hash: meta.hash || '',
    };
  }
  const payload = {
    version: 1,
    leftSpec,
    rightSpec,
    updatedAt: new Date().toISOString(),
    entries,
  };
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
  return { filePath, entryCount: Object.keys(entries).length };
}

export function hasBaseline(leftSpec, rightSpec) {
  return fs.existsSync(getBaselinePath(leftSpec, rightSpec));
}

// ---------------------------------------------------------------------------
// Folder traversal (Local & Cloud)
// ---------------------------------------------------------------------------

function computeFileMd5(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function scanLocalFolder(rootPath, {
  compareVar = CompareVariant.timeSize,
  handleSymlinks = SymLinkHandling.exclude,
  matcher,
  onProgress,
} = {}) {
  const resolvedRoot = path.resolve(rootPath);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`Folder does not exist: ${resolvedRoot}`);
  }

  const map = new Map();
  let count = 0;

  async function walk(dir) {
    if (statusHandler.isCancelled()) return;
    let dirEntries;
    try {
      dirEntries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      statusHandler.log('warning', `Cannot read directory "${dir}": ${err.message}`);
      return;
    }

    for (const ent of dirEntries) {
      if (statusHandler.isCancelled()) return;
      const fullPath = path.join(dir, ent.name);
      const relPath = normalizeSlashes(path.relative(resolvedRoot, fullPath));

      const isLink = ent.isSymbolicLink();
      if (isLink && handleSymlinks === SymLinkHandling.exclude) continue;

      let stat;
      try {
        stat = (isLink && handleSymlinks === SymLinkHandling.asLink)
          ? fs.lstatSync(fullPath)
          : fs.statSync(fullPath);
      } catch {
        continue;
      }

      const isDir = stat.isDirectory();
      if (matcher && !matcher.matchesPath(relPath, isDir)) continue;

      const entry = {
        relPath,
        name: ent.name,
        isDir,
        isSymlink: isLink,
        linkTarget: '',
        size: isDir ? 0 : stat.size,
        mtimeMs: Math.round(stat.mtimeMs),
        hash: '',
      };

      if (isLink && handleSymlinks === SymLinkHandling.asLink) {
        try {
          entry.linkTarget = fs.readlinkSync(fullPath);
        } catch {
          entry.linkTarget = '';
        }
      }

      if (!isDir && compareVar === CompareVariant.content) {
        try {
          entry.hash = await computeFileMd5(fullPath);
        } catch (err) {
          statusHandler.log('warning', `Cannot hash "${fullPath}": ${err.message}`);
        }
      }

      map.set(relPath, entry);
      count++;
      if (onProgress && count % 50 === 0) {
        onProgress(count, relPath);
      }

      if (isDir) {
        await walk(fullPath);
      }
    }
  }

  await walk(resolvedRoot);
  return map;
}

async function scanCloudFolder(spec, {
  compareVar = CompareVariant.timeSize,
  matcher,
  checkers = 1,
  extraArgs = [],
  onProgress,
} = {}) {
  if (onProgress) onProgress(0, `Listing ${spec}...`);
  const wantHash = compareVar === CompareVariant.content;
  const items = await rcloneLsJson(spec, {
    recursive: true,
    hash: wantHash,
    hashType: 'md5',
    checkers,
    extraArgs,
  });

  const map = new Map();
  let count = 0;
  for (const it of items) {
    if (statusHandler.isCancelled()) break;
    const relPath = normalizeSlashes(it.Path || it.Name || '').replace(/^\/+/, '').replace(/\/+$/, '');
    if (!relPath) continue;
    const isDir = Boolean(it.IsDir);
    if (matcher && !matcher.matchesPath(relPath, isDir)) continue;

    const hashVal = (it.Hashes && (it.Hashes.md5 || it.Hashes.MD5 || it.Hashes.sha1 || Object.values(it.Hashes)[0])) || '';
    map.set(relPath, {
      relPath,
      name: it.Name || path.posix.basename(relPath),
      isDir,
      isSymlink: false,
      size: isDir ? 0 : (Number(it.Size) || 0),
      mtimeMs: parseIsoTimeMs(it.ModTime),
      hash: String(hashVal).toLowerCase(),
    });
    count++;
    if (onProgress && count % 100 === 0) {
      onProgress(count, relPath);
    }
  }
  return map;
}

async function scanSide(spec, options) {
  if (isCloudSpec(spec)) {
    return scanCloudFolder(spec, options);
  }
  return scanLocalFolder(spec, options);
}

// ---------------------------------------------------------------------------
// Item comparison rules (Time+Size, Content Hash, Size)
// ---------------------------------------------------------------------------

function timesEqualWithTolerance(msA, msB, toleranceSec = 2, ignoreShiftMinutes = []) {
  const diffMs = Math.abs((Number(msA) || 0) - (Number(msB) || 0));
  const tolMs = Math.max(0, Number(toleranceSec) || 0) * 1000;
  if (diffMs <= tolMs) return true;
  if (Array.isArray(ignoreShiftMinutes)) {
    for (const mins of ignoreShiftMinutes) {
      const shiftMs = Math.abs(Number(mins) || 0) * 60 * 1000;
      if (shiftMs > 0 && Math.abs(diffMs - shiftMs) <= tolMs) return true;
    }
  }
  return false;
}

export function compareItemPair(leftItem, rightItem, {
  compareVar = CompareVariant.timeSize,
  timeToleranceSec = 2,
  ignoreTimeShiftMinutes = [],
} = {}) {
  if (leftItem && !rightItem) return CompareResult.LEFT_ONLY;
  if (!leftItem && rightItem) return CompareResult.RIGHT_ONLY;
  if (!leftItem && !rightItem) return CompareResult.EQUAL;

  if (leftItem.isDir !== rightItem.isDir) return CompareResult.CONFLICT;
  if (leftItem.isDir && rightItem.isDir) return CompareResult.EQUAL;
  if (leftItem.isSymlink && rightItem.isSymlink && (leftItem.linkTarget || rightItem.linkTarget)) {
    if (leftItem.linkTarget === rightItem.linkTarget) return CompareResult.EQUAL;
    const tEq = timesEqualWithTolerance(leftItem.mtimeMs, rightItem.mtimeMs, timeToleranceSec, ignoreTimeShiftMinutes);
    if (tEq) return CompareResult.CONFLICT;
    return leftItem.mtimeMs > rightItem.mtimeMs ? CompareResult.LEFT_NEWER : CompareResult.RIGHT_NEWER;
  }

  if (compareVar === CompareVariant.size) {
    return leftItem.size === rightItem.size ? CompareResult.EQUAL : CompareResult.DIFFERENT;
  }

  if (compareVar === CompareVariant.content) {
    if (leftItem.size !== rightItem.size) return CompareResult.DIFFERENT;
    if (leftItem.hash && rightItem.hash) {
      return leftItem.hash === rightItem.hash ? CompareResult.EQUAL : CompareResult.DIFFERENT;
    }
    // Fallback if one backend lacks MD5 hash
    if (timesEqualWithTolerance(leftItem.mtimeMs, rightItem.mtimeMs, timeToleranceSec, ignoreTimeShiftMinutes)) {
      return CompareResult.EQUAL;
    }
    return CompareResult.DIFFERENT;
  }

  // Default: CompareVariant.timeSize
  const timeEq = timesEqualWithTolerance(leftItem.mtimeMs, rightItem.mtimeMs, timeToleranceSec, ignoreTimeShiftMinutes);
  if (timeEq && leftItem.size === rightItem.size) return CompareResult.EQUAL;
  if (timeEq && leftItem.size !== rightItem.size) return CompareResult.CONFLICT;
  return leftItem.mtimeMs > rightItem.mtimeMs ? CompareResult.LEFT_NEWER : CompareResult.RIGHT_NEWER;
}

// ---------------------------------------------------------------------------
// rclone bisync --dry-run parser
// ---------------------------------------------------------------------------

/**
 * Parse lines emitted by `rclone bisync --dry-run -v` into structured change records.
 */
export function parseBisyncDryRunOutput(outputText) {
  const changes = [];
  const lines = String(outputText ?? '').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // rcloneBisync uses --use-json-log, which wraps bisync notices in JSON with embedded ANSI escapes
    const jsonObj = trimmed.startsWith('{') ? safeJsonParse(trimmed, null) : null;
    const line = stripAnsi(jsonObj?.msg ?? trimmed).trim();
    if (!line) continue;

    // rclone bisync dry-run typical markers:
    // "- Path1    File is new           - foo/bar.txt"
    // "- Path2    File is newer         - foo/bar.txt"
    // "- Path1    File was deleted      - foo/bar.txt"
    const pathMatch = line.match(/^-\s+(Path[12])\s+(.+?)\s+-\s+(.+)$/);
    if (pathMatch) {
      const side = pathMatch[1] === 'Path1' ? 'left' : 'right';
      const detail = pathMatch[2].trim();
      const relPath = normalizeSlashes(pathMatch[3].trim());
      changes.push({ side, detail, relPath, raw: line });
      continue;
    }

    if (jsonObj?.skipped && jsonObj?.object) {
      changes.push({
        side: 'both',
        detail: `dry-run ${String(jsonObj.skipped).toLowerCase()}`,
        relPath: normalizeSlashes(String(jsonObj.object).trim()),
        raw: line,
      });
      continue;
    }

    const dryMatch = line.match(/NOTICE:\s+(.+?):\s+Skipped\s+(copy|delete|move|update)\s+as\s+--dry-run/i);
    if (dryMatch) {
      changes.push({
        side: 'both',
        detail: `dry-run ${dryMatch[2].toLowerCase()}`,
        relPath: normalizeSlashes(dryMatch[1].trim()),
        raw: line,
      });
    }
  }
  return changes;
}

export async function runBisyncDryRun(leftSpec, rightSpec, mainCfg = {}) {
  const filterArgs = buildRcloneFilterArgs(withHardExcludes(mainCfg.globalFilter || {}));
  const extraArgs = splitExtraArgs(mainCfg.rcloneExtraArgs);
  const maxDeletePercent = mainCfg.rcloneMaxDeleteMode === 'off'
    ? null
    : (mainCfg.rcloneMaxDeleteMode === 'percent' ? mainCfg.rcloneMaxDelete : 50);
  const res = await rcloneBisync(leftSpec, rightSpec, {
    dryRun: true,
    filterArgs,
    transfers: mainCfg.rcloneTransfers || 1,
    checkers: mainCfg.rcloneCheckers || 1,
    modifyWindowSec: mainCfg.rcloneModifyWindowSec ?? 1,
    maxDeletePercent,
    extraArgs,
  });
  const combined = `${res.stdout}\n${res.stderr}`;
  return {
    code: res.code,
    changes: parseBisyncDryRunOutput(combined),
    rawOutput: combined,
    needsResync: /cannot find prior Path|bisync aborted.*--resync/i.test(combined),
  };
}

// ---------------------------------------------------------------------------
// Full comparison pipeline across all configured folder pairs
// ---------------------------------------------------------------------------

export async function compareAllPairs(mainCfg, globalCfg = {}) {
  const pairs = [mainCfg.firstPair, ...(mainCfg.additionalPairs || [])]
    .filter((p) => p && p.folderPathPhraseLeft && p.folderPathPhraseRight);

  if (pairs.length === 0) {
    throw new Error('Please configure at least one folder pair (left and right paths).');
  }

  const timeToleranceSec = globalCfg.fileTimeTolerance ?? 2;
  const extraArgs = splitExtraArgs(mainCfg.rcloneExtraArgs);
  const pairResults = [];
  const allRows = [];

  statusHandler.start('comparing', 'Compare');
  statusHandler.log('info', `Starting comparison of ${pairs.length} folder pair(s)...`);

  try {
    for (let pairIdx = 0; pairIdx < pairs.length; pairIdx++) {
      if (statusHandler.isCancelled()) break;
      const pair = pairs[pairIdx];
      const leftSpec = pair.folderPathPhraseLeft.trim();
      const rightSpec = pair.folderPathPhraseRight.trim();
      const cmpCfg = pair.localCmpCfg || mainCfg.cmpCfg || {};
      const syncCfg = pair.localSyncCfg || mainCfg.syncCfg || {};
      const mergedFilter = withHardExcludes(combineFilters(mainCfg.globalFilter, pair.localFilter));
      const matcher = createFilterMatcher(mergedFilter);
      const compareVar = cmpCfg.compareVar || CompareVariant.timeSize;
      const baseline = loadBaseline(leftSpec, rightSpec);

      statusHandler.update({
        phase: 'comparing',
        statusText: `Scanning pair ${pairIdx + 1}/${pairs.length}: ${leftSpec}`,
      });

      const [leftMap, rightMap] = await Promise.all([
        scanSide(leftSpec, {
          compareVar,
          handleSymlinks: cmpCfg.handleSymlinks || SymLinkHandling.exclude,
          matcher,
          checkers: mainCfg.rcloneCheckers || 1,
          extraArgs,
          onProgress: (count, rel) => statusHandler.update({
            currentItem: `L: ${rel}`,
            itemsProcessed: count,
          }),
        }),
        scanSide(rightSpec, {
          compareVar,
          handleSymlinks: cmpCfg.handleSymlinks || SymLinkHandling.exclude,
          matcher,
          checkers: mainCfg.rcloneCheckers || 1,
          extraArgs,
          onProgress: (count, rel) => statusHandler.update({
            currentItem: `R: ${rel}`,
            itemsProcessed: count,
          }),
        }),
      ]);

      if (statusHandler.isCancelled()) break;

      const keys = new Set([...leftMap.keys(), ...rightMap.keys()]);
      const rows = [];
      let rowNum = 0;

      for (const relPath of Array.from(keys).sort((a, b) => a.localeCompare(b))) {
        const leftItem = leftMap.get(relPath) || null;
        const rightItem = rightMap.get(relPath) || null;
        const itemRef = leftItem || rightItem;

        // Soft filter check (time span / size min / size max)
        const softPassLeft = !leftItem || matcher.matchesSoft(leftItem);
        const softPassRight = !rightItem || matcher.matchesSoft(rightItem);
        const excludedBySoft = !softPassLeft && !softPassRight;

        const cmpResult = compareItemPair(leftItem, rightItem, {
          compareVar,
          timeToleranceSec,
          ignoreTimeShiftMinutes: cmpCfg.ignoreTimeShiftMinutes || [],
        });

        const baseEntry = baseline?.entries?.[relPath] || null;
        const action = excludedBySoft
          ? 'SO_DO_NOTHING'
          : determineRowAction({
              cmpResult,
              leftItem,
              rightItem,
              baseEntry,
              directionCfg: syncCfg.directionCfg,
              hasBaselineDb: Boolean(baseline),
              timeToleranceSec,
              ignoreTimeShiftMinutes: cmpCfg.ignoreTimeShiftMinutes || [],
            });

        const row = {
          id: `${pairIdx}:${rowNum++}`,
          pairIndex: pairIdx,
          relPath,
          name: itemRef.name,
          isDir: Boolean(itemRef.isDir),
          isSymlink: Boolean(itemRef.isSymlink),
          left: leftItem ? { size: leftItem.size, mtimeMs: leftItem.mtimeMs, hash: leftItem.hash } : null,
          right: rightItem ? { size: rightItem.size, mtimeMs: rightItem.mtimeMs, hash: rightItem.hash } : null,
          cmpResult,
          action,
          selected: !excludedBySoft && action !== 'SO_EQUAL' && action !== 'SO_DO_NOTHING' && action !== 'SO_UNRESOLVED_CONFLICT',
          excluded: excludedBySoft,
        };

        rows.push(row);
        allRows.push(row);
      }

      pairResults.push({
        pairIndex: pairIdx,
        leftSpec,
        rightSpec,
        compareVar,
        syncVariant: getSyncVariant(syncCfg.directionCfg),
        hasBaseline: Boolean(baseline),
        baselineUpdatedAt: baseline?.updatedAt || null,
        itemCount: rows.length,
        isCloudPair: isCloudSpec(leftSpec) || isCloudSpec(rightSpec),
      });
    }

    const stats = computeComparisonStats(allRows);
    const cancelled = statusHandler.isCancelled();
    statusHandler.finish(
      cancelled ? 'cancelled' : 'done',
      cancelled ? 'Comparison stopped' : `Compared ${allRows.length} item(s)`
    );

    return {
      cancelled,
      comparedAt: new Date().toISOString(),
      pairs: pairResults,
      rows: allRows,
      stats,
      errors: statusHandler.errors,
      warnings: statusHandler.warnings,
      messages: statusHandler.messages.slice(-100),
    };
  } catch (err) {
    statusHandler.log('error', err.message);
    statusHandler.finish('error', err.message);
    throw err;
  }
}
