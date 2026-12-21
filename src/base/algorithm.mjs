// MuthuFileSync — Sync direction algorithm & comparison/action statistics
// Mirrors FreeFileSync/Source/base/algorithm.cpp + base/structures.cpp

import {
  SyncDirection,
  SyncVariant,
  getDefaultDirectionCfg,
  getMirrorDirSet,
  getTwoWayDirSet,
  getUpdateDirSet,
} from '../config.mjs';

export const SyncOperation = Object.freeze({
  CREATE_LEFT: 'SO_CREATE_LEFT',
  CREATE_RIGHT: 'SO_CREATE_RIGHT',
  DELETE_LEFT: 'SO_DELETE_LEFT',
  DELETE_RIGHT: 'SO_DELETE_RIGHT',
  OVERWRITE_LEFT: 'SO_OVERWRITE_LEFT',
  OVERWRITE_RIGHT: 'SO_OVERWRITE_RIGHT',
  DO_NOTHING: 'SO_DO_NOTHING',
  EQUAL: 'SO_EQUAL',
  UNRESOLVED_CONFLICT: 'SO_UNRESOLVED_CONFLICT',
});

function eqObj(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aIsArr = Array.isArray(a);
  if (aIsArr !== Array.isArray(b)) return false;
  if (aIsArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!eqObj(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!eqObj(a[k], b[k])) return false;
  }
  return true;
}

export function getDiffDirDefault(changeDirs) {
  return {
    leftOnly: changeDirs?.left?.create || SyncDirection.none,
    rightOnly: changeDirs?.right?.create || SyncDirection.none,
    leftNewer: changeDirs?.left?.update || SyncDirection.none,
    rightNewer: changeDirs?.right?.update || SyncDirection.none,
  };
}

export function getChangesDirDefault(diffDirs) {
  return {
    left: {
      create: diffDirs?.leftOnly || SyncDirection.none,
      update: diffDirs?.leftNewer || SyncDirection.none,
      delete_: diffDirs?.rightOnly || SyncDirection.none,
    },
    right: {
      create: diffDirs?.rightOnly || SyncDirection.none,
      update: diffDirs?.rightNewer || SyncDirection.none,
      delete_: diffDirs?.leftOnly || SyncDirection.none,
    },
  };
}

export function getSyncVariant(directionCfg) {
  if (!directionCfg) return SyncVariant.twoWay;
  if (directionCfg.mode === 'diff') {
    if (eqObj(directionCfg.dirs, getMirrorDirSet())) return SyncVariant.mirror;
    if (eqObj(directionCfg.dirs, getDiffDirDefault(getUpdateDirSet()))) return SyncVariant.update;
    return SyncVariant.custom;
  }
  const d = directionCfg.dirs;
  if (eqObj(d, getTwoWayDirSet())) return SyncVariant.twoWay;
  if (eqObj(d, getChangesDirDefault(getMirrorDirSet()))) return SyncVariant.mirror;
  if (eqObj(d, getUpdateDirSet())) return SyncVariant.update;
  return SyncVariant.custom;
}

function directionToAction(cmpResult, dir) {
  if (dir === SyncDirection.right) {
    if (cmpResult === 'FILE_LEFT_ONLY') return SyncOperation.CREATE_RIGHT;
    if (cmpResult === 'FILE_RIGHT_ONLY') return SyncOperation.DELETE_RIGHT;
    if (cmpResult === 'FILE_LEFT_NEWER' || cmpResult === 'FILE_RIGHT_NEWER' || cmpResult === 'FILE_DIFFERENT_CONTENT') {
      return SyncOperation.OVERWRITE_RIGHT;
    }
  } else if (dir === SyncDirection.left) {
    if (cmpResult === 'FILE_RIGHT_ONLY') return SyncOperation.CREATE_LEFT;
    if (cmpResult === 'FILE_LEFT_ONLY') return SyncOperation.DELETE_LEFT;
    if (cmpResult === 'FILE_LEFT_NEWER' || cmpResult === 'FILE_RIGHT_NEWER' || cmpResult === 'FILE_DIFFERENT_CONTENT') {
      return SyncOperation.OVERWRITE_LEFT;
    }
  }
  return SyncOperation.DO_NOTHING;
}

function timesEqualWithTolerance(msA, msB, timeToleranceSec = 2, ignoreTimeShiftMinutes = []) {
  const diffMs = Math.abs((Number(msA) || 0) - (Number(msB) || 0));
  const tolMs = Math.max(0, Number(timeToleranceSec) || 0) * 1000;
  if (diffMs <= tolMs) return true;
  if (Array.isArray(ignoreTimeShiftMinutes)) {
    for (const mins of ignoreTimeShiftMinutes) {
      const shiftMs = Math.abs(Number(mins) || 0) * 60 * 1000;
      if (shiftMs > 0 && Math.abs(diffMs - shiftMs) <= tolMs) return true;
    }
  }
  return false;
}

function changedSinceBaseline(item, baseEntry, { timeToleranceSec = 2, ignoreTimeShiftMinutes = [] } = {}) {
  if (!item && !baseEntry) return 'noChange';
  if (item && !baseEntry) return 'create';
  if (!item && baseEntry) return 'delete_';
  if (item.isDir && baseEntry.isDir) return 'noChange';
  if (item.size !== baseEntry.size) return 'update';
  if (item.hash && baseEntry.hash && item.hash !== baseEntry.hash) return 'update';
  if (!timesEqualWithTolerance(item.mtimeMs, baseEntry.mtimeMs, timeToleranceSec, ignoreTimeShiftMinutes)) return 'update';
  return 'noChange';
}

/**
 * Determine the exact SyncOperation for a compared row.
 */
export function determineRowAction({
  cmpResult,
  leftItem,
  rightItem,
  baseEntry,
  directionCfg,
  hasBaselineDb = false,
  timeToleranceSec = 2,
  ignoreTimeShiftMinutes = [],
}) {
  if (cmpResult === 'FILE_EQUAL') return SyncOperation.EQUAL;
  if (cmpResult === 'FILE_CONFLICT') return SyncOperation.UNRESOLVED_CONFLICT;

  const cfg = directionCfg || getDefaultDirectionCfg(SyncVariant.twoWay);

  // Use DirectionByChange when baseline DB is available
  if (cfg.mode === 'change' && hasBaselineDb) {
    const timeOpts = { timeToleranceSec, ignoreTimeShiftMinutes };
    const cLeft = changedSinceBaseline(leftItem, baseEntry, timeOpts);
    const cRight = changedSinceBaseline(rightItem, baseEntry, timeOpts);

    if (cLeft === 'noChange' && cRight === 'noChange') {
      // Fallback to diff if both appear unchanged vs DB but actually differ
      const diffDirs = getDiffDirDefault(cfg.dirs);
      return determineByDiff(cmpResult, diffDirs);
    }

    const dirL = cLeft !== 'noChange' ? cfg.dirs.left?.[cLeft] : SyncDirection.none;
    const dirR = cRight !== 'noChange' ? cfg.dirs.right?.[cRight] : SyncDirection.none;

    if (cLeft !== 'noChange' && cRight !== 'noChange') {
      // Both sides changed since baseline
      if (dirL === SyncDirection.none && dirR !== SyncDirection.none) return directionToAction(cmpResult, dirR);
      if (dirR === SyncDirection.none && dirL !== SyncDirection.none) return directionToAction(cmpResult, dirL);
      return SyncOperation.UNRESOLVED_CONFLICT;
    }

    if (cLeft !== 'noChange') {
      if (dirL === SyncDirection.right) {
        if (cLeft === 'create') return SyncOperation.CREATE_RIGHT;
        if (cLeft === 'update') return SyncOperation.OVERWRITE_RIGHT;
        if (cLeft === 'delete_') return SyncOperation.DELETE_RIGHT;
      }
      if (dirL === SyncDirection.left) {
        if (cLeft === 'create') return SyncOperation.DELETE_LEFT;
        if (cLeft === 'update') return SyncOperation.OVERWRITE_LEFT;
        if (cLeft === 'delete_') return SyncOperation.CREATE_LEFT;
      }
      return SyncOperation.DO_NOTHING;
    }

    if (cRight !== 'noChange') {
      if (dirR === SyncDirection.left) {
        if (cRight === 'create') return SyncOperation.CREATE_LEFT;
        if (cRight === 'update') return SyncOperation.OVERWRITE_LEFT;
        if (cRight === 'delete_') return SyncOperation.DELETE_LEFT;
      }
      if (dirR === SyncDirection.right) {
        if (cRight === 'create') return SyncOperation.DELETE_RIGHT;
        if (cRight === 'update') return SyncOperation.OVERWRITE_RIGHT;
        if (cRight === 'delete_') return SyncOperation.CREATE_RIGHT;
      }
      return SyncOperation.DO_NOTHING;
    }
  }

  // Fallback to DirectionByDiff when no baseline DB exists yet or mode === 'diff'
  const diffDirs = cfg.mode === 'change' ? getDiffDirDefault(cfg.dirs) : cfg.dirs;
  return determineByDiff(cmpResult, diffDirs);
}

function determineByDiff(cmpResult, diffDirs) {
  switch (cmpResult) {
    case 'FILE_LEFT_ONLY':
      return directionToAction(cmpResult, diffDirs?.leftOnly || SyncDirection.none);
    case 'FILE_RIGHT_ONLY':
      return directionToAction(cmpResult, diffDirs?.rightOnly || SyncDirection.none);
    case 'FILE_LEFT_NEWER':
      return directionToAction(cmpResult, diffDirs?.leftNewer || SyncDirection.none);
    case 'FILE_RIGHT_NEWER':
      return directionToAction(cmpResult, diffDirs?.rightNewer || SyncDirection.none);
    case 'FILE_DIFFERENT_CONTENT': {
      // Match algorithm.cpp: apply leftNewer whenever leftNewer == rightNewer (e.g. Mirror -> OVERWRITE_RIGHT)
      const ln = diffDirs?.leftNewer || SyncDirection.none;
      const rn = diffDirs?.rightNewer || SyncDirection.none;
      if (ln === rn) return directionToAction(cmpResult, ln);
      return SyncOperation.UNRESOLVED_CONFLICT;
    }
    default:
      return SyncOperation.DO_NOTHING;
  }
}

/**
 * Compute overview/footer statistics matching FreeFileSync overview panel & status bar.
 */
export function computeComparisonStats(rows = []) {
  const s = {
    totalItems: rows.length,
    totalFiles: 0,
    totalDirs: 0,
    equal: 0,
    leftOnly: 0,
    rightOnly: 0,
    leftNewer: 0,
    rightNewer: 0,
    different: 0,
    conflicts: 0,
    excluded: 0,
    createLeft: 0,
    createRight: 0,
    updateLeft: 0,
    updateRight: 0,
    deleteLeft: 0,
    deleteRight: 0,
    doNothing: 0,
    bytesCreateLeft: 0,
    bytesCreateRight: 0,
    bytesUpdateLeft: 0,
    bytesUpdateRight: 0,
    bytesDeleteLeft: 0,
    bytesDeleteRight: 0,
    totalBytesToTransfer: 0,
    selectedCount: 0,
  };

  for (const r of rows) {
    if (r.isDir) s.totalDirs++;
    else s.totalFiles++;

    if (r.excluded) {
      s.excluded++;
      continue;
    }

    switch (r.cmpResult) {
      case 'FILE_EQUAL': s.equal++; break;
      case 'FILE_LEFT_ONLY': s.leftOnly++; break;
      case 'FILE_RIGHT_ONLY': s.rightOnly++; break;
      case 'FILE_LEFT_NEWER': s.leftNewer++; break;
      case 'FILE_RIGHT_NEWER': s.rightNewer++; break;
      case 'FILE_DIFFERENT_CONTENT': s.different++; break;
      case 'FILE_CONFLICT': s.conflicts++; break;
    }

    if (!r.selected) continue;
    s.selectedCount++;
    const lSize = r.left?.size || 0;
    const rSize = r.right?.size || 0;

    switch (r.action) {
      case SyncOperation.CREATE_LEFT:
        s.createLeft++;
        s.bytesCreateLeft += rSize;
        s.totalBytesToTransfer += rSize;
        break;
      case SyncOperation.CREATE_RIGHT:
        s.createRight++;
        s.bytesCreateRight += lSize;
        s.totalBytesToTransfer += lSize;
        break;
      case SyncOperation.OVERWRITE_LEFT:
        s.updateLeft++;
        s.bytesUpdateLeft += rSize;
        s.totalBytesToTransfer += rSize;
        break;
      case SyncOperation.OVERWRITE_RIGHT:
        s.updateRight++;
        s.bytesUpdateRight += lSize;
        s.totalBytesToTransfer += lSize;
        break;
      case SyncOperation.DELETE_LEFT:
        s.deleteLeft++;
        s.bytesDeleteLeft += lSize;
        break;
      case SyncOperation.DELETE_RIGHT:
        s.deleteRight++;
        s.bytesDeleteRight += rSize;
        break;
      case SyncOperation.DO_NOTHING:
        s.doNothing++;
        break;
    }
  }

  return s;
}
