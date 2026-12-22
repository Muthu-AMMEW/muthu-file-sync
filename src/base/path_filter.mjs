// MuthuFileSync — F7 Path & soft filter engine -> JS matcher + rclone filter args
// Mirrors FreeFileSync/Source/base/path_filter.cpp

import {
  BYTES_PER_KILO,
  BYTES_PER_MEGA,
  compileFilterPattern,
  normalizeSlashes,
  splitFilterLines,
} from '../base_tools.mjs';
import { UnitSize, UnitTime } from '../config.mjs';

// Hard-excluded FreeFileSync internal files (comparison.cpp:39-41, db_file.h:15, dir_lock.h:25, synchronization.cpp:923)
export const HARD_EXCLUDED_PATTERNS = Object.freeze(['*.ffs_db', '*.ffs_lock', '*.ffs_tmp']);

/**
 * Append mandatory FreeFileSync internal file exclusions regardless of user F7 filter rules.
 */
export function withHardExcludes(filterCfg = {}) {
  const existing = splitFilterLines(filterCfg.excludeFilter || '');
  const merged = Array.from(new Set([...existing, ...HARD_EXCLUDED_PATTERNS]));
  return {
    ...filterCfg,
    excludeFilter: merged.join('\n'),
  };
}

/**
 * Resolve FreeFileSync UnitTime / UnitSize into absolute timestamps and byte limits.
 * Mirrors resolveUnits() from FreeFileSync/Source/base/structures.cpp.
 */
export function resolveFilterUnits(filterCfg = {}, now = new Date()) {
  let timeFromMs = 0;
  const timeSpan = Math.max(0, parseInt(filterCfg.timeSpan, 10) || 0);
  const unitTime = filterCfg.unitTimeSpan || UnitTime.none;

  if (unitTime !== UnitTime.none) {
    const d = new Date(now.getTime());
    d.setHours(0, 0, 0, 0);
    if (unitTime === UnitTime.today) {
      timeFromMs = d.getTime();
    } else if (unitTime === UnitTime.lastDays) {
      timeFromMs = d.getTime() - timeSpan * 86400 * 1000;
    } else if (unitTime === UnitTime.thisMonth) {
      d.setDate(1);
      timeFromMs = d.getTime();
    } else if (unitTime === UnitTime.thisYear) {
      d.setMonth(0, 1);
      timeFromMs = d.getTime();
    }
  }

  const resolveSize = (val, unit, defaultVal) => {
    const n = Math.max(0, Number(val) || 0);
    if (unit === UnitSize.byte) return n;
    if (unit === UnitSize.kb) return n * BYTES_PER_KILO;
    if (unit === UnitSize.mb) return n * BYTES_PER_MEGA;
    return defaultVal;
  };

  const sizeMinBytes = resolveSize(filterCfg.sizeMin, filterCfg.unitSizeMin || UnitSize.none, 0);
  const sizeMaxBytes = resolveSize(filterCfg.sizeMax, filterCfg.unitSizeMax || UnitSize.none, Number.POSITIVE_INFINITY);

  return { timeFromMs, sizeMinBytes, sizeMaxBytes };
}

/**
 * Merge global filter with optional folder-pair local filter.
 */
export function combineFilters(globalFilter = {}, localFilter = {}) {
  const gInc = splitFilterLines(globalFilter.includeFilter || '*');
  const lInc = splitFilterLines(localFilter.includeFilter || '*');
  const gExc = splitFilterLines(globalFilter.excludeFilter || '');
  const lExc = splitFilterLines(localFilter.excludeFilter || '');

  const includeFilter = (lInc.length && !(lInc.length === 1 && lInc[0] === '*'))
    ? lInc.join('\n')
    : gInc.join('\n') || '*';

  const excludeFilter = Array.from(new Set([...gExc, ...lExc])).join('\n');

  const hasLocalTime = localFilter.unitTimeSpan && localFilter.unitTimeSpan !== UnitTime.none;
  const hasLocalMin = localFilter.unitSizeMin && localFilter.unitSizeMin !== UnitSize.none;
  const hasLocalMax = localFilter.unitSizeMax && localFilter.unitSizeMax !== UnitSize.none;

  return {
    includeFilter,
    excludeFilter,
    timeSpan: hasLocalTime ? localFilter.timeSpan : (globalFilter.timeSpan || 0),
    unitTimeSpan: hasLocalTime ? localFilter.unitTimeSpan : (globalFilter.unitTimeSpan || UnitTime.none),
    sizeMin: hasLocalMin ? localFilter.sizeMin : (globalFilter.sizeMin || 0),
    unitSizeMin: hasLocalMin ? localFilter.unitSizeMin : (globalFilter.unitSizeMin || UnitSize.none),
    sizeMax: hasLocalMax ? localFilter.sizeMax : (globalFilter.sizeMax || 0),
    unitSizeMax: hasLocalMax ? localFilter.unitSizeMax : (globalFilter.unitSizeMax || UnitSize.none),
  };
}

/**
 * Build a JS matcher for path filtering (hard filter) and time/size filtering (soft filter).
 */
export function createFilterMatcher(filterCfg = {}, now = new Date()) {
  const includeLines = splitFilterLines(filterCfg.includeFilter || '*');
  const excludeLines = splitFilterLines(filterCfg.excludeFilter || '');

  const includeRegexes = includeLines.map(compileFilterPattern).filter(Boolean);
  const excludeRegexes = excludeLines.map(compileFilterPattern).filter(Boolean);
  const includeAll = includeLines.length === 0 || (includeLines.length === 1 && includeLines[0] === '*');

  const { timeFromMs, sizeMinBytes, sizeMaxBytes } = resolveFilterUnits(filterCfg, now);

  function matchesPath(relPath, isDir = false) {
    const clean = normalizeSlashes(relPath).replace(/^\/+/, '').replace(/\/+$/, '');
    if (!clean) return true;
    const candidate = isDir ? `${clean}/` : clean;

    // Exclude rules always win
    for (const re of excludeRegexes) {
      if (re.test(clean) || (isDir && re.test(candidate))) return false;
    }

    if (includeAll || includeRegexes.length === 0) return true;
    // Directories pass through so children can still match include rules
    if (isDir) return true;

    for (const re of includeRegexes) {
      if (re.test(clean)) return true;
    }
    return false;
  }

  function matchesSoft(item = {}) {
    if (item.isDir) return true;
    if (timeFromMs > 0) {
      const mtime = Number(item.mtimeMs) || 0;
      if (mtime > 0 && mtime < timeFromMs) return false;
    }
    const size = Number(item.size) || 0;
    if (size < sizeMinBytes) return false;
    if (Number.isFinite(sizeMaxBytes) && size > sizeMaxBytes) return false;
    return true;
  }

  return {
    matchesPath,
    matchesSoft,
    matchesAll(relPath, item = {}) {
      return matchesPath(relPath, Boolean(item.isDir)) && matchesSoft(item);
    },
    limits: { timeFromMs, sizeMinBytes, sizeMaxBytes },
  };
}

/**
 * Translate FreeFileSync FilterConfig into rclone CLI filter arguments.
 */
export function buildRcloneFilterArgs(filterCfg = {}) {
  const args = [];
  const excludeLines = splitFilterLines(filterCfg.excludeFilter || '');
  const includeLines = splitFilterLines(filterCfg.includeFilter || '*');
  const isDefaultAll = includeLines.length === 0 || (includeLines.length === 1 && includeLines[0] === '*');

  if (!isDefaultAll) {
    // Live rclone requires ordered --filter rules when mixing excludes and includes
    // (mixing --exclude and --include has indeterminate order and leaks excluded files).
    for (const pat of excludeLines) {
      const rp = toRclonePattern(pat);
      if (rp) args.push('--filter', `- ${rp}`);
    }
    for (const pat of includeLines) {
      const rp = toRclonePattern(pat);
      if (rp) args.push('--filter', `+ ${rp}`);
    }
    args.push('--filter', '- *');
  } else {
    for (const pat of excludeLines) {
      const rp = toRclonePattern(pat);
      if (rp) args.push('--exclude', rp);
    }
  }

  const { timeFromMs, sizeMinBytes, sizeMaxBytes } = resolveFilterUnits(filterCfg);
  if (timeFromMs > 0) {
    const ageSec = Math.max(1, Math.ceil((Date.now() - timeFromMs) / 1000));
    args.push('--max-age', `${ageSec}s`);
  }
  if (sizeMinBytes > 0) {
    args.push('--min-size', `${Math.round(sizeMinBytes)}B`);
  }
  if (Number.isFinite(sizeMaxBytes) && sizeMaxBytes < Number.MAX_SAFE_INTEGER) {
    args.push('--max-size', `${Math.round(sizeMaxBytes)}B`);
  }

  return args;
}

function toRclonePattern(ffsPattern) {
  let p = normalizeSlashes(ffsPattern).trim();
  if (!p) return '';

  const anchored = p.startsWith('/');
  const isDir = p.endsWith('/');
  if (anchored) p = p.slice(1);
  if (isDir) p = p.slice(0, -1);

  // Match FreeFileSync path_filter.cpp:87-88: unanchored leading "*/" matches both root and nested depths.
  // In rclone, omitting leading "/" matches both root and nested paths (e.g., ".Trash-*/**", "thumbs.db").
  if (!anchored && p.startsWith('*/')) {
    p = p.slice(2);
  }
  if (!p) return '';

  const tail = isDir ? '/**' : '';
  return anchored ? `/${p}${tail}` : `${p}${tail}`;
}
