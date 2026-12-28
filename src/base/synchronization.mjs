// MuthuFileSync — Full Synchronization Engine
// Mirrors FreeFileSync/Source/base/synchronization.cpp
// - Targeted per-file sync (uses comparison rows, versioning & OS Recycle Bin)
// - Native rclone mode (bisync / sync / copy + First Sync --resync baseline)
// - Delete safety lock, auto-retry, post-sync command, log saving & SMTP email notification

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { getDeviceKey, isCloudSpec, joinSpec } from '../afs/abstract.mjs';
import { clampInt, normalizeSlashes } from '../base_tools.mjs';
import { moveToRecycleBin } from '../afs/native.mjs';
import {
  rcloneBisync,
  rcloneCopy,
  rcloneCopyTo,
  rcloneDeleteFile,
  rcloneMkdir,
  rcloneRmdir,
  rcloneSync,
  splitExtraArgs,
} from '../afs/rclone.mjs';
import { DeletionVariant, PostSyncCondition, ResultsNotification, VersioningStyle } from '../config.mjs';
import { getSyncResultLabel, TaskResult } from '../return_codes.mjs';
import { statusHandler } from '../status_handler.mjs';
import { saveLogFile } from '../log_file.mjs';
import { SyncOperation, getSyncVariant } from './algorithm.mjs';
import { loadBaseline, saveBaseline } from './comparison.mjs';
import { buildRcloneFilterArgs, combineFilters, withHardExcludes } from './path_filter.mjs';
import { ensureVersioningFolder, moveFileToVersioning, pruneVersioningFolder } from './versioning.mjs';
import { sendEmail } from './smtp_client.mjs';

function shouldSendEmail(condition, result) {
  if (condition === ResultsNotification.always) return true;
  if (condition === ResultsNotification.errorWarning) {
    return result === TaskResult.warning || result === TaskResult.error;
  }
  if (condition === ResultsNotification.errorOnly) {
    return result === TaskResult.error;
  }
  return false;
}

function shouldRunPostSyncCommand(condition, result) {
  if (condition === PostSyncCondition.completion) return true;
  if (condition === PostSyncCondition.errors) return result === TaskResult.error || result === TaskResult.warning;
  if (condition === PostSyncCondition.success) return result === TaskResult.success;
  return false;
}

function runPostSyncCommand(cmdLine) {
  return new Promise((resolve) => {
    const child = exec(cmdLine, { windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err ? (err.code ?? 1) : 0,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim(),
      });
    });
    statusHandler.registerChild(child);
    child.on('close', () => statusHandler.unregisterChild(child));
  });
}

function buildTargetedRcloneArgs(mainCfg = {}) {
  const args = splitExtraArgs(mainCfg.rcloneExtraArgs);
  if (mainCfg.rcloneModifyWindowSec !== undefined && mainCfg.rcloneModifyWindowSec !== null) {
    const win = Math.max(0, Number(mainCfg.rcloneModifyWindowSec) || 0);
    args.push('--modify-window', `${win}s`);
  }
  return args;
}

async function copyFileAny(srcSpec, dstSpec, { failSafeFileCopy = true, extraArgs = [], preserveSymlink = false } = {}) {
  const srcCloud = isCloudSpec(srcSpec);
  const dstCloud = isCloudSpec(dstSpec);

  if (srcCloud || dstCloud) {
    await rcloneCopyTo(srcSpec, dstSpec, { extraArgs });
    return;
  }

  fs.mkdirSync(path.dirname(dstSpec), { recursive: true });
  const lstat = fs.lstatSync(srcSpec);
  if (preserveSymlink && lstat.isSymbolicLink()) {
    const target = fs.readlinkSync(srcSpec);
    try {
      if (fs.lstatSync(dstSpec)) fs.unlinkSync(dstSpec);
    } catch {
      // destination missing
    }
    fs.symlinkSync(target, dstSpec);
    return;
  }

  const srcStat = fs.statSync(srcSpec);

  if (failSafeFileCopy !== false) {
    const rand = crypto.randomBytes(4).toString('hex');
    const tmpPath = `${dstSpec}.${rand}.ffs_tmp`;
    try {
      fs.copyFileSync(srcSpec, tmpPath);
      fs.utimesSync(tmpPath, srcStat.atime, srcStat.mtime);
      fs.renameSync(tmpPath, dstSpec);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      throw err;
    }
    return;
  }

  fs.copyFileSync(srcSpec, dstSpec);
  fs.utimesSync(dstSpec, srcStat.atime, srcStat.mtime);
}

async function deleteItemAny(targetSpec, relPath, isDir, syncCfg, syncTimestamp, { extraArgs = [] } = {}) {
  const deletion = syncCfg.deletionVariant || DeletionVariant.recycler;
  const isCloud = isCloudSpec(targetSpec);

  if (deletion === DeletionVariant.versioning) {
    if (!String(syncCfg.versioningFolderPhrase || '').trim()) {
      throw new Error(`Versioning folder is not configured; refusing to permanently delete "${relPath}".`);
    }
    if (!isDir) {
      await moveFileToVersioning({
        sourceSpec: targetSpec,
        relPath,
        versioningFolderPhrase: syncCfg.versioningFolderPhrase,
        style: syncCfg.versioningStyle || VersioningStyle.replace,
        syncTimestamp,
        extraArgs,
      });
      return;
    }
    // Versioning mode: NEVER purge directories — only remove empty directory
    if (isCloud) {
      await rcloneRmdir(targetSpec, { purge: false });
    } else if (fs.existsSync(targetSpec)) {
      try {
        fs.rmdirSync(targetSpec);
      } catch (err) {
        if (err.code !== 'ENOENT' && err.code !== 'ENOTEMPTY') throw err;
      }
    }
    return;
  }

  if (deletion === DeletionVariant.recycler && !isCloud) {
    await moveToRecycleBin(targetSpec);
    return;
  }

  // Permanent deletion (or cloud delete when recycler is selected)
  if (isCloud) {
    if (isDir) await rcloneRmdir(targetSpec, { purge: true });
    else await rcloneDeleteFile(targetSpec);
  } else {
    if (fs.existsSync(targetSpec)) {
      fs.rmSync(targetSpec, { recursive: true, force: true });
    }
  }
}

async function backupBeforeOverwrite(targetSpec, relPath, syncCfg, syncTimestamp, { extraArgs = [], onWarn } = {}) {
  if (syncCfg.deletionVariant !== DeletionVariant.versioning) return;
  if (!String(syncCfg.versioningFolderPhrase || '').trim()) {
    const msg = `Versioning backup skipped for "${relPath}": versioning folder is not configured.`;
    if (onWarn) onWarn(msg);
    else statusHandler.log('warning', msg);
    return;
  }
  const exists = isCloudSpec(targetSpec) ? true : fs.existsSync(targetSpec);
  if (!exists) return;
  await moveFileToVersioning({
    sourceSpec: targetSpec,
    relPath,
    versioningFolderPhrase: syncCfg.versioningFolderPhrase,
    style: syncCfg.versioningStyle || VersioningStyle.replace,
    syncTimestamp,
    extraArgs,
  }).catch((err) => {
    const msg = `Versioning backup skipped for "${relPath}": ${err.message}`;
    if (onWarn) onWarn(msg);
    else statusHandler.log('warning', msg);
  });
}

function checkDeleteSafetyLock(selectedRows, totalRows, mainCfg) {
  const mode = mainCfg.rcloneMaxDeleteMode || 'count';
  const limit = Number(mainCfg.rcloneMaxDelete) || 0;
  if (mode === 'off' || limit <= 0) return { ok: true };

  const deleteCount = selectedRows.filter(
    (r) => !r.isDir && (r.action === SyncOperation.DELETE_LEFT || r.action === SyncOperation.DELETE_RIGHT)
  ).length;

  if (deleteCount === 0) return { ok: true, deleteCount: 0 };

  if (mode === 'percent') {
    const base = Math.max(1, totalRows);
    const pct = (deleteCount / base) * 100;
    if (pct > limit) {
      return {
        ok: false,
        deleteCount,
        reason: `Delete safety lock triggered: ${deleteCount} file(s) (${pct.toFixed(1)}%) exceeds threshold of ${limit}%.`,
      };
    }
  } else if (deleteCount > limit) {
    return {
      ok: false,
      deleteCount,
      reason: `Delete safety lock triggered: ${deleteCount} file(s) exceeds maximum threshold of ${limit}.`,
    };
  }
  return { ok: true, deleteCount };
}

function getRelDepth(relPath) {
  const norm = normalizeSlashes(relPath).replace(/^\/+|\/+$/g, '');
  if (!norm) return 0;
  return norm.split('/').length;
}

function hasDeletedAncestor(deletedDirs, pairIndex, side, relPath) {
  const norm = normalizeSlashes(relPath).replace(/^\/+|\/+$/g, '');
  const parts = norm.split('/');
  for (let i = 1; i < parts.length; i++) {
    const ancestor = parts.slice(0, i).join('/');
    if (deletedDirs.has(`${pairIndex}:${side}:${ancestor}`)) {
      return true;
    }
  }
  return false;
}

function resolveFileConcurrency(mainCfg, pairs) {
  const base = clampInt(mainCfg.rcloneTransfers ?? 1, 1, 32, 1);
  const devMap = mainCfg.deviceParallelOps && typeof mainCfg.deviceParallelOps === 'object'
    ? mainCfg.deviceParallelOps
    : {};
  let maxDev = 0;
  for (const p of pairs) {
    for (const spec of [p.folderPathPhraseLeft, p.folderPathPhraseRight]) {
      const key = getDeviceKey(spec);
      const val = clampInt(devMap[key], 1, 32, 0);
      if (val > maxDev) maxDev = val;
    }
  }
  return clampInt(maxDev > 0 ? Math.max(base, maxDev) : base, 1, 32, 1);
}

/**
 * Synchronize using explicit compared rows (supports per-row overrides, versioning, Recycle Bin).
 * Ordering:
 *   1. Create directories shallowest-first.
 *   2. Create / overwrite files with bounded parallel concurrency (1..32).
 *   3. Delete items deepest-path-first (skipping children whose parent dir was already deleted).
 */
export async function syncFromComparisonRows({
  mainCfg,
  globalCfg = {},
  rows = [],
  jobName = 'MuthuFileSync',
  ignoreSafetyLock = false,
}) {
  const startedAt = Date.now();
  const syncTimestamp = new Date(startedAt);
  const pairs = [mainCfg.firstPair, ...(mainCfg.additionalPairs || [])]
    .filter((p) => p && p.folderPathPhraseLeft && p.folderPathPhraseRight);

  const selectedRows = rows.filter(
    (r) => r.selected && !r.excluded &&
      r.action !== SyncOperation.EQUAL &&
      r.action !== SyncOperation.DO_NOTHING &&
      r.action !== SyncOperation.UNRESOLVED_CONFLICT
  );

  if (!ignoreSafetyLock) {
    const safety = checkDeleteSafetyLock(selectedRows, rows.length, mainCfg);
    if (!safety.ok) {
      throw new Error(safety.reason);
    }
  }

  statusHandler.start('syncing', jobName);
  const entries = [];
  const log = (level, text) => {
    entries.push({ time: new Date().toISOString(), level, text });
    statusHandler.log(level, text);
  };

  const concurrency = resolveFileConcurrency(mainCfg, pairs);
  log('info', `Starting synchronization (${selectedRows.length} planned operation(s), parallel=${concurrency})...`);

  const bytesTotal = selectedRows.reduce((acc, r) => {
    if (r.action === SyncOperation.CREATE_RIGHT || r.action === SyncOperation.OVERWRITE_RIGHT) return acc + (r.left?.size || 0);
    if (r.action === SyncOperation.CREATE_LEFT || r.action === SyncOperation.OVERWRITE_LEFT) return acc + (r.right?.size || 0);
    return acc;
  }, 0);

  let itemsProcessed = 0;
  let bytesProcessed = 0;
  let errorCount = 0;
  let warnCount = 0;
  let fatalError = null;
  const maxRetries = Math.max(0, Number(mainCfg.autoRetryCount) || 0);
  const retryDelayMs = Math.max(0, Number(mainCfg.autoRetryDelaySec) || 5) * 1000;
  const failSafeFileCopy = globalCfg.failSafeFileCopy !== false;
  const targetedRcloneArgs = buildTargetedRcloneArgs(mainCfg);
  const succeededRows = new Set();
  const failedRows = new Set();

  statusHandler.update({
    itemsTotal: selectedRows.length,
    bytesTotal,
    itemsProcessed: 0,
    bytesProcessed: 0,
  });

  // Pre-create versioning folders if needed
  const touchedVersioningFolders = new Map();
  for (const p of pairs) {
    const sc = p.localSyncCfg || mainCfg.syncCfg || {};
    if (sc.deletionVariant === DeletionVariant.versioning && sc.versioningFolderPhrase) {
      if (!touchedVersioningFolders.has(sc.versioningFolderPhrase)) {
        touchedVersioningFolders.set(sc.versioningFolderPhrase, sc);
        await ensureVersioningFolder(sc.versioningFolderPhrase).catch(() => {});
      }
    }
  }

  // Partition & sort operations for safe ordering
  const createDirs = [];
  const fileOps = [];
  const deleteOps = [];

  for (const row of selectedRows) {
    if (row.action === SyncOperation.DELETE_LEFT || row.action === SyncOperation.DELETE_RIGHT) {
      deleteOps.push(row);
    } else if (row.isDir && (row.action === SyncOperation.CREATE_LEFT || row.action === SyncOperation.CREATE_RIGHT)) {
      createDirs.push(row);
    } else {
      fileOps.push(row);
    }
  }

  // Shallowest-first for directory creation
  createDirs.sort((a, b) => getRelDepth(a.relPath) - getRelDepth(b.relPath) || String(a.relPath).localeCompare(String(b.relPath)));
  // Deepest-first for deletions (files before parent dirs at deeper depth, parents last)
  deleteOps.sort((a, b) => {
    const d = getRelDepth(b.relPath) - getRelDepth(a.relPath);
    if (d !== 0) return d;
    if (Boolean(a.isDir) !== Boolean(b.isDir)) return a.isDir ? 1 : -1;
    return String(b.relPath).localeCompare(String(a.relPath));
  });

  const recordProgress = (row) => {
    itemsProcessed++;
    if (row.action === SyncOperation.CREATE_RIGHT || row.action === SyncOperation.OVERWRITE_RIGHT) {
      bytesProcessed += row.left?.size || 0;
    } else if (row.action === SyncOperation.CREATE_LEFT || row.action === SyncOperation.OVERWRITE_LEFT) {
      bytesProcessed += row.right?.size || 0;
    }
    const elapsedSec = Math.max(0.1, statusHandler.getElapsedMs() / 1000);
    statusHandler.update({
      itemsProcessed,
      bytesProcessed,
      speedBps: Math.round(bytesProcessed / elapsedSec),
    });
  };

  const executeRow = async (row, deletedDirs = null) => {
    if (statusHandler.isCancelled() || fatalError) return;
    const pair = pairs[row.pairIndex];
    if (!pair) {
      recordProgress(row);
      return;
    }

    const leftSpec = pair.folderPathPhraseLeft.trim();
    const rightSpec = pair.folderPathPhraseRight.trim();
    const cmpCfg = pair.localCmpCfg || mainCfg.cmpCfg || {};
    const preserveSymlink = cmpCfg.handleSymlinks === 'asLink' && Boolean(row.isSymlink);
    const syncCfg = pair.localSyncCfg || mainCfg.syncCfg || {};
    const lTarget = joinSpec(leftSpec, row.relPath);
    const rTarget = joinSpec(rightSpec, row.relPath);

    // Skip child deletions whose parent directory was already deleted/purged
    if (deletedDirs && (row.action === SyncOperation.DELETE_LEFT || row.action === SyncOperation.DELETE_RIGHT)) {
      const side = row.action === SyncOperation.DELETE_LEFT ? 'left' : 'right';
      if (hasDeletedAncestor(deletedDirs, row.pairIndex, side, row.relPath)) {
        log('info', `Skipped child delete (parent already removed): ${row.relPath}`);
        succeededRows.add(row);
        recordProgress(row);
        return;
      }
    }

    statusHandler.update({
      currentItem: row.relPath,
      statusText: `${row.action.replace('SO_', '').replace(/_/g, ' ')}: ${row.relPath}`,
    });

    let attempt = 0;
    let ok = false;
    while (!ok && !statusHandler.isCancelled() && !fatalError) {
      try {
        if (row.action === SyncOperation.CREATE_RIGHT) {
          if (row.isDir) {
            if (isCloudSpec(rTarget)) await rcloneMkdir(rTarget);
            else fs.mkdirSync(rTarget, { recursive: true });
          } else {
            await copyFileAny(lTarget, rTarget, { failSafeFileCopy, extraArgs: targetedRcloneArgs, preserveSymlink });
          }
          log('success', `Created right: ${row.relPath}`);
        } else if (row.action === SyncOperation.CREATE_LEFT) {
          if (row.isDir) {
            if (isCloudSpec(lTarget)) await rcloneMkdir(lTarget);
            else fs.mkdirSync(lTarget, { recursive: true });
          } else {
            await copyFileAny(rTarget, lTarget, { failSafeFileCopy, extraArgs: targetedRcloneArgs, preserveSymlink });
          }
          log('success', `Created left: ${row.relPath}`);
        } else if (row.action === SyncOperation.OVERWRITE_RIGHT) {
          await backupBeforeOverwrite(rTarget, row.relPath, syncCfg, syncTimestamp, {
            extraArgs: targetedRcloneArgs,
            onWarn: (msg) => { warnCount++; log('warning', msg); },
          });
          await copyFileAny(lTarget, rTarget, { failSafeFileCopy, extraArgs: targetedRcloneArgs, preserveSymlink });
          log('success', `Updated right: ${row.relPath}`);
        } else if (row.action === SyncOperation.OVERWRITE_LEFT) {
          await backupBeforeOverwrite(lTarget, row.relPath, syncCfg, syncTimestamp, {
            extraArgs: targetedRcloneArgs,
            onWarn: (msg) => { warnCount++; log('warning', msg); },
          });
          await copyFileAny(rTarget, lTarget, { failSafeFileCopy, extraArgs: targetedRcloneArgs, preserveSymlink });
          log('success', `Updated left: ${row.relPath}`);
        } else if (row.action === SyncOperation.DELETE_RIGHT) {
          await deleteItemAny(rTarget, row.relPath, row.isDir, syncCfg, syncTimestamp, { extraArgs: targetedRcloneArgs });
          if (deletedDirs && row.isDir) {
            deletedDirs.add(`${row.pairIndex}:right:${normalizeSlashes(row.relPath).replace(/^\/+|\/+$/g, '')}`);
          }
          log('info', `Deleted right: ${row.relPath}`);
        } else if (row.action === SyncOperation.DELETE_LEFT) {
          await deleteItemAny(lTarget, row.relPath, row.isDir, syncCfg, syncTimestamp, { extraArgs: targetedRcloneArgs });
          if (deletedDirs && row.isDir) {
            deletedDirs.add(`${row.pairIndex}:left:${normalizeSlashes(row.relPath).replace(/^\/+|\/+$/g, '')}`);
          }
          log('info', `Deleted left: ${row.relPath}`);
        }
        ok = true;
        succeededRows.add(row);
      } catch (err) {
        attempt++;
        if (attempt <= maxRetries && !statusHandler.isCancelled()) {
          log('warning', `Retry ${attempt}/${maxRetries} for "${row.relPath}": ${err.message}`);
          await new Promise((r) => setTimeout(r, retryDelayMs));
        } else {
          errorCount++;
          failedRows.add(row);
          log('error', `Failed "${row.relPath}" (${row.action}): ${err.message}`);
          if (!mainCfg.ignoreErrors) {
            fatalError = err;
          }
          break;
        }
      }
    }

    recordProgress(row);
  };

  try {
    // Stage 1: Create directories shallowest-first (sequential for safe parent creation)
    for (const row of createDirs) {
      if (statusHandler.isCancelled() || fatalError) break;
      await executeRow(row);
    }

    // Stage 2: Create / overwrite files with bounded concurrency (1..32)
    if (!statusHandler.isCancelled() && !fatalError && fileOps.length > 0) {
      let nextIdx = 0;
      const workerCount = Math.min(concurrency, fileOps.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (nextIdx < fileOps.length && !statusHandler.isCancelled() && !fatalError) {
          const idx = nextIdx++;
          const row = fileOps[idx];
          if (!row) break;
          await executeRow(row);
        }
      });
      await Promise.all(workers);
    }

    // Stage 3: Delete items deepest-path-first (tracking deleted parent dirs)
    if (!statusHandler.isCancelled() && !fatalError && deleteOps.length > 0) {
      const deletedDirs = new Set();
      for (const row of deleteOps) {
        if (statusHandler.isCancelled() || fatalError) break;
        await executeRow(row, deletedDirs);
      }
    }

    if (fatalError) {
      throw fatalError;
    }

    // Prune versioning folders according to retention limits
    for (const [folder, sc] of touchedVersioningFolders.entries()) {
      await pruneVersioningFolder({
        versioningFolderPhrase: folder,
        style: sc.versioningStyle || VersioningStyle.replace,
        versionMaxAgeDays: sc.versionMaxAgeDays || 0,
        versionCountMin: sc.versionCountMin || 0,
        versionCountMax: sc.versionCountMax || 0,
        onLog: log,
      });
    }

    // Update .lst baseline accurately: preserve prior entries for unselected, excluded, conflicted, or failed rows
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const leftSpec = pair.folderPathPhraseLeft.trim();
      const rightSpec = pair.folderPathPhraseRight.trim();
      const existing = loadBaseline(leftSpec, rightSpec);
      const map = new Map(Object.entries(existing?.entries || {}));
      let changed = false;

      for (const r of rows) {
        if (r.pairIndex !== i) continue;

        if (r.action === SyncOperation.EQUAL && !r.excluded) {
          const item = r.left || r.right;
          if (item) {
            map.set(r.relPath, {
              isDir: r.isDir,
              size: item.size || 0,
              mtimeMs: item.mtimeMs || 0,
              hash: item.hash || '',
            });
            changed = true;
          }
          continue;
        }

        // Only update/delete baseline for rows that were selected, not excluded, and actually succeeded
        if (!r.selected || r.excluded || !succeededRows.has(r)) continue;

        if (r.action === SyncOperation.DELETE_LEFT || r.action === SyncOperation.DELETE_RIGHT) {
          if (map.delete(r.relPath)) changed = true;
          continue;
        }

        const winner =
          (r.action === SyncOperation.CREATE_RIGHT || r.action === SyncOperation.OVERWRITE_RIGHT) ? r.left :
          (r.action === SyncOperation.CREATE_LEFT || r.action === SyncOperation.OVERWRITE_LEFT) ? r.right :
          null;
        if (winner) {
          map.set(r.relPath, {
            isDir: r.isDir,
            size: winner.size || 0,
            mtimeMs: winner.mtimeMs || 0,
            hash: winner.hash || '',
          });
          changed = true;
        }
      }

      if (changed || !existing) {
        saveBaseline(leftSpec, rightSpec, map);
      }
    }
  } catch (err) {
    if (!entries.some((e) => e.level === 'error')) {
      errorCount++;
      log('error', err.message);
    }
  }

  const cancelled = statusHandler.isCancelled();
  const result = cancelled
    ? TaskResult.cancelled
    : errorCount > 0
      ? TaskResult.error
      : warnCount > 0
        ? TaskResult.warning
        : TaskResult.success;

  const finishedAt = Date.now();
  const summary = {
    jobName,
    result,
    resultLabel: getSyncResultLabel(result),
    startedAt,
    finishedAt,
    durationMs: finishedAt - startedAt,
    itemsTotal: selectedRows.length,
    itemsProcessed,
    bytesTotal,
    bytesProcessed,
    errors: errorCount,
    warnings: warnCount,
    pairs: pairs.map((p) => ({ left: p.folderPathPhraseLeft, right: p.folderPathPhraseRight })),
  };

  const succeededRowIds = Array.from(succeededRows).map((r) => r.id).filter(Boolean);
  const failedRowIds = Array.from(failedRows).map((r) => r.id).filter(Boolean);
  return finalizeSync({ mainCfg, globalCfg, summary, entries, log, succeededRowIds, failedRowIds });
}

/**
 * Execute native rclone sync / bisync / copy (used for fast bulk cloud sync & First Sync --resync).
 */
export async function runNativeRcloneSync({
  mainCfg,
  globalCfg = {},
  resync = false,
  dryRun = false,
  jobName = resync ? 'First Sync / Resync Baseline' : 'MuthuFileSync (rclone)',
}) {
  const startedAt = Date.now();
  const pairs = [mainCfg.firstPair, ...(mainCfg.additionalPairs || [])]
    .filter((p) => p && p.folderPathPhraseLeft && p.folderPathPhraseRight);

  if (!pairs.length) {
    throw new Error('Please configure at least one folder pair.');
  }

  statusHandler.start('syncing', jobName);
  const entries = [];
  const log = (level, text) => {
    entries.push({ time: new Date().toISOString(), level, text });
    statusHandler.log(level, text);
  };

  let errorCount = 0;
  let warnCount = 0;
  let lastProgress = { itemsProcessed: 0, itemsTotal: 0, bytesProcessed: 0, bytesTotal: 0 };

  const onProgress = (p) => {
    lastProgress = { ...lastProgress, ...p };
    statusHandler.update(p);
  };

  const onLog = (level, msg) => {
    if (level === 'error') errorCount++;
    if (level === 'warning') warnCount++;
    log(level, msg);
  };

  try {
    for (const pair of pairs) {
      if (statusHandler.isCancelled()) break;
      const leftSpec = pair.folderPathPhraseLeft.trim();
      const rightSpec = pair.folderPathPhraseRight.trim();
      const syncCfg = pair.localSyncCfg || mainCfg.syncCfg || {};
      const variant = resync ? 'twoWay' : getSyncVariant(syncCfg.directionCfg);
      const filterArgs = buildRcloneFilterArgs(withHardExcludes(combineFilters(mainCfg.globalFilter, pair.localFilter)));
      const extraArgs = splitExtraArgs(mainCfg.rcloneExtraArgs);
      const transfers = mainCfg.rcloneTransfers || 1;
      const checkers = mainCfg.rcloneCheckers || 1;
      const modifyWindowSec = mainCfg.rcloneModifyWindowSec ?? 1;

      log('info', `Running rclone (${variant}${resync ? ' --resync' : ''}${dryRun ? ' --dry-run' : ''}): ${leftSpec} <-> ${rightSpec}`);

      let res;
      if (variant === 'twoWay' || resync) {
        const maxDel = mainCfg.rcloneMaxDeleteMode === 'percent' ? mainCfg.rcloneMaxDelete : 50;
        res = await rcloneBisync(leftSpec, rightSpec, {
          resync, dryRun, filterArgs, transfers, checkers, modifyWindowSec,
          maxDeletePercent: mainCfg.rcloneMaxDeleteMode === 'off' ? null : maxDel,
          extraArgs, onProgress, onLog,
        });
      } else if (variant === 'mirror') {
        const maxDel = mainCfg.rcloneMaxDeleteMode === 'count' ? mainCfg.rcloneMaxDelete : null;
        res = await rcloneSync(leftSpec, rightSpec, {
          dryRun, filterArgs, transfers, checkers, modifyWindowSec,
          maxDelete: maxDel, extraArgs, onProgress, onLog,
        });
      } else {
        res = await rcloneCopy(leftSpec, rightSpec, {
          dryRun, filterArgs, transfers, checkers, modifyWindowSec,
          updateOnly: true, extraArgs, onProgress, onLog,
        });
      }

      if (res.code !== 0 && !statusHandler.isCancelled()) {
        if (errorCount === 0) errorCount++;
        log('error', res.stderr.trim() || `rclone exited with code ${res.code}`);
      }
    }
  } catch (err) {
    errorCount++;
    log('error', err.message);
  }

  const cancelled = statusHandler.isCancelled();
  const result = cancelled ? TaskResult.cancelled : errorCount > 0 ? TaskResult.error : warnCount > 0 ? TaskResult.warning : TaskResult.success;
  const finishedAt = Date.now();
  const summary = {
    jobName,
    result,
    resultLabel: getSyncResultLabel(result),
    startedAt,
    finishedAt,
    durationMs: finishedAt - startedAt,
    itemsTotal: lastProgress.itemsTotal,
    itemsProcessed: lastProgress.itemsProcessed,
    bytesTotal: lastProgress.bytesTotal,
    bytesProcessed: lastProgress.bytesProcessed,
    errors: errorCount,
    warnings: warnCount,
    pairs: pairs.map((p) => ({ left: p.folderPathPhraseLeft, right: p.folderPathPhraseRight })),
  };

  return finalizeSync({ mainCfg, globalCfg, summary, entries, log, succeededRowIds: [], failedRowIds: [] });
}

async function finalizeSync({ mainCfg, globalCfg, summary, entries, log, succeededRowIds = [], failedRowIds = [] }) {
  // 1. Save log file (Local or Cloud)
  let logInfo = null;
  try {
    statusHandler.update({ phase: 'logging', statusText: 'Saving log file...' });
    const logFolder = (mainCfg.altLogFolderPathPhrase && mainCfg.altLogFolderPathPhrase.trim()) || globalCfg.logFolderPhrase;
    logInfo = await saveLogFile({
      logFolderPhrase: logFolder,
      summary,
      entries,
      logFormat: globalCfg.logFormat || 'html',
      logfilesMaxAgeDays: globalCfg.logfilesMaxAgeDays ?? 30,
      onStatus: (msg) => statusHandler.update({ statusText: msg }),
    });
  } catch (err) {
    log('warning', `Could not save log file: ${err.message}`);
  }

  // 2. Post-sync command
  let postCmdResult = null;
  if (mainCfg.postSyncCommand && shouldRunPostSyncCommand(mainCfg.postSyncCondition, summary.result)) {
    statusHandler.update({ statusText: `Running post-sync command...` });
    postCmdResult = await runPostSyncCommand(mainCfg.postSyncCommand);
    log(postCmdResult.ok ? 'info' : 'warning', `Post-sync command exited with code ${postCmdResult.code}`);
  }

  // 3. Send email notification (Own SMTP Server)
  let emailResult = null;
  const targetEmail = String(mainCfg.emailNotifyAddress || globalCfg.smtp?.defaultTo || '').trim();
  if (globalCfg.smtp?.enabled && targetEmail && shouldSendEmail(mainCfg.emailNotifyCondition, summary.result)) {
    try {
      statusHandler.update({ phase: 'emailing', statusText: `Sending email notification to ${targetEmail}...` });
      emailResult = await sendEmail(globalCfg.smtp, {
        to: targetEmail,
        subject: `[MuthuFileSync] ${summary.jobName} — ${summary.resultLabel}`,
        text: `${summary.jobName}: ${summary.resultLabel}\nItems: ${summary.itemsProcessed}/${summary.itemsTotal}\nErrors: ${summary.errors}, Warnings: ${summary.warnings}`,
        html: globalCfg.logFormat === 'text' ? null : logInfo?.content,
      });
      log('info', `Email notification sent to ${targetEmail}`);
    } catch (err) {
      log('warning', `Failed to send email notification: ${err.message}`);
      emailResult = { ok: false, error: err.message };
    }
  }

  const finalPhase =
    summary.result === TaskResult.cancelled ? 'cancelled' :
    summary.result === TaskResult.error ? 'error' : 'done';
  statusHandler.finish(finalPhase, summary.resultLabel);

  const progressHistory = statusHandler.progressHistory.slice();
  return {
    summary,
    entries: entries.slice(-500),
    progressHistory,
    succeededRowIds,
    failedRowIds,
    logFile: logInfo ? { location: logInfo.location, fileName: logInfo.fileName, isCloud: logInfo.isCloud } : null,
    postSyncCommand: postCmdResult,
    emailNotification: emailResult,
    soundHint:
      summary.result === TaskResult.error
        ? globalCfg.soundFileAlertPending || ''
        : globalCfg.soundFileSyncFinished || '',
  };
}
