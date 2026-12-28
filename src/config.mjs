// MuthuFileSync — Portable config.json schema & profile manager
// Mirrors FreeFileSync/Source/config.h + config.cpp + base/structures.h
// Port & custom extensions ([MFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).
// All Donation/Business features unlocked (portable config, parallel ops, SMTP email).
// Clean defaults: NO custom default folder pairs or forced archive folders.

import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL_CONFIG_PATH, IS_TERMUX, IS_WINDOWS, PROFILES_DIR, ensureDirSync, getLogFolderDefaultPath } from './mfs_paths.mjs';
import { FAT_FILE_TIME_PRECISION_SEC, clampInt, safeJsonParse, sanitizeFileName } from './base_tools.mjs';
import { BASE_FFS_VERSION } from './version.mjs';

export const CompareVariant = Object.freeze({
  timeSize: 'timeSize',
  content: 'content',
  size: 'size',
});

export const SymLinkHandling = Object.freeze({
  exclude: 'exclude',
  asLink: 'asLink',
  follow: 'follow',
});

export const SyncDirection = Object.freeze({
  none: 'none',
  left: 'left',
  right: 'right',
});

export const SyncVariant = Object.freeze({
  twoWay: 'twoWay',
  mirror: 'mirror',
  update: 'update',
  custom: 'custom',
});

export const DeletionVariant = Object.freeze({
  permanent: 'permanent',
  recycler: 'recycler',
  versioning: 'versioning',
});

export const VersioningStyle = Object.freeze({
  replace: 'replace',
  timestampFolder: 'timestampFolder',
  timestampFile: 'timestampFile',
});

export const UnitSize = Object.freeze({
  none: 'none',
  byte: 'byte',
  kb: 'kb',
  mb: 'mb',
});

export const UnitTime = Object.freeze({
  none: 'none',
  today: 'today',
  thisMonth: 'thisMonth',
  thisYear: 'thisYear',
  lastDays: 'lastDays',
});

export const LogFileFormat = Object.freeze({
  html: 'html',
  text: 'text',
});

export const ResultsNotification = Object.freeze({
  always: 'always',
  errorWarning: 'errorWarning',
  errorOnly: 'errorOnly',
});

export const PostSyncCondition = Object.freeze({
  completion: 'completion',
  errors: 'errors',
  success: 'success',
});

export const ColorTheme = Object.freeze({
  System: 'System',
  Light: 'Light',
  Dark: 'Dark',
});

export function getTwoWayDirSet() {
  return {
    left:  { create: SyncDirection.right, update: SyncDirection.right, delete_: SyncDirection.right },
    right: { create: SyncDirection.left,  update: SyncDirection.left,  delete_: SyncDirection.left },
  };
}

export function getMirrorDirSet() {
  return {
    leftOnly:   SyncDirection.right,
    rightOnly:  SyncDirection.right,
    leftNewer:  SyncDirection.right,
    rightNewer: SyncDirection.right,
  };
}

export function getUpdateDirSet() {
  return {
    left:  { create: SyncDirection.right, update: SyncDirection.right, delete_: SyncDirection.none },
    right: { create: SyncDirection.none,  update: SyncDirection.none,  delete_: SyncDirection.none },
  };
}

export function getDefaultDirectionCfg(syncVar = SyncVariant.twoWay) {
  switch (syncVar) {
    case SyncVariant.twoWay:
      return { mode: 'change', dirs: getTwoWayDirSet() };
    case SyncVariant.mirror:
      return { mode: 'diff', dirs: getMirrorDirSet() };
    case SyncVariant.update:
      return { mode: 'change', dirs: getUpdateDirSet() };
    case SyncVariant.custom:
    default:
      return {
        mode: 'diff',
        dirs: {
          leftOnly: SyncDirection.right,
          rightOnly: SyncDirection.left,
          leftNewer: SyncDirection.right,
          rightNewer: SyncDirection.left,
        },
      };
  }
}

export function createDefaultCompConfig() {
  return {
    compareVar: CompareVariant.timeSize,
    handleSymlinks: SymLinkHandling.exclude,
    ignoreTimeShiftMinutes: [],
  };
}

export function createDefaultSyncConfig() {
  return {
    directionCfg: getDefaultDirectionCfg(SyncVariant.twoWay),
    deletionVariant: DeletionVariant.recycler,
    versioningFolderPhrase: '',
    versioningStyle: VersioningStyle.replace,
    versionMaxAgeDays: 0,
    versionCountMin: 0,
    versionCountMax: 0,
  };
}

export function createDefaultFilterConfig() {
  return {
    includeFilter: '*',
    excludeFilter: '',
    timeSpan: 0,
    unitTimeSpan: UnitTime.none,
    sizeMin: 0,
    unitSizeMin: UnitSize.none,
    sizeMax: 0,
    unitSizeMax: UnitSize.none,
  };
}

export const DEFAULT_GLOBAL_EXCLUDES = [
  '\\System Volume Information\\',
  '\\$Recycle.Bin\\',
  '\\RECYCLE?\\',
  '\\Recovery\\',
  '*\\thumbs.db',
  '*/.Trash-*/',
  '*/.recycle/',
].join('\n');

export function createDefaultGlobalFilterConfig() {
  return {
    ...createDefaultFilterConfig(),
    // Editable upstream FreeFileSync default excludes from config.h
    excludeFilter: DEFAULT_GLOBAL_EXCLUDES,
  };
}

export function createDefaultPairConfig() {
  return {
    folderPathPhraseLeft: '',
    folderPathPhraseRight: '',
    localCmpCfg: null,
    localSyncCfg: null,
    localFilter: createDefaultFilterConfig(),
  };
}

export function createDefaultMainConfig() {
  return {
    cmpCfg: createDefaultCompConfig(),
    syncCfg: createDefaultSyncConfig(),
    globalFilter: createDefaultGlobalFilterConfig(),
    firstPair: createDefaultPairConfig(),
    additionalPairs: [],
    deviceParallelOps: {}, // { deviceKey: 1..32 }
    ignoreErrors: false,
    autoRetryCount: 0,
    autoRetryDelaySec: 5,
    postSyncCommand: '',
    postSyncCondition: PostSyncCondition.completion,
    altLogFolderPathPhrase: '',
    emailNotifyAddress: '',
    emailNotifyCondition: ResultsNotification.always,
    // [MFS-EXT:START rclone-config-keys] MuthuFileSync rclone extensions — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    rcloneMaxDelete: 50,      // Delete safety lock (% or count threshold)
    rcloneMaxDeleteMode: 'count', // 'count' | 'percent' | 'off'
    rcloneModifyWindowSec: 1, // rclone --modify-window
    rcloneTransfers: 1,       // safe default parallel transfers (1..32, matching FFS default = 1)
    rcloneCheckers: 1,        // safe default parallel checkers (1..32, matching FFS default = 1)
    rcloneExtraArgs: '',
    // [MFS-EXT:END rclone-config-keys]
  };
}

// [MFS-EXT:START smtp-config] Own SMTP Server settings (unlocked) — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
export function createDefaultSmtpConfig() {
  return {
    enabled: false,
    host: '',
    port: 587,
    security: 'starttls', // 'starttls' | 'ssl' | 'none'
    authMethod: 'auto',   // 'auto' | 'plain' | 'login' | 'none'
    username: '',
    password: '',
    fromAddress: '',
    fromName: 'MuthuFileSync',
    defaultTo: '',
    rejectUnauthorized: true,
    timeoutMs: 15000,
  };
}
// [MFS-EXT:END smtp-config]

export function getDefaultExternalApps() {
  if (IS_WINDOWS) {
    return [
      { description: 'Show in Explorer', cmdLine: 'explorer.exe /select, "%local_path%"' },
      { description: 'Open with default application', cmdLine: '"%local_path%"' },
    ];
  }
  if (IS_TERMUX) {
    return [
      { description: 'Show in file manager', cmdLine: 'termux-open "$(dirname "%local_path%")"' },
      { description: 'Open with default application', cmdLine: 'termux-open "%local_path%"' },
    ];
  }
  return [
    { description: 'Show in file manager', cmdLine: 'xdg-open "$(dirname "%local_path%")"' },
    { description: 'Open with default application', cmdLine: 'xdg-open "%local_path%"' },
  ];
}

export function createDefaultGlobalConfig() {
  return {
    schemaVersion: 1,
    baseFfsVersion: BASE_FFS_VERSION,
    // Shared (GUI/BATCH) settings from config.h
    programLanguage: 'en',
    appColorTheme: ColorTheme.System,
    failSafeFileCopy: true,
    copyLockedFiles: false,
    copyFilePermissions: false,
    fileTimeTolerance: FAT_FILE_TIME_PRECISION_SEC,
    runWithBackgroundPriority: false,
    createLockFile: true,
    verifyFileCopy: false,
    logfilesMaxAgeDays: 30,
    logFormat: LogFileFormat.html,
    soundFileCompareFinished: '',
    soundFileSyncFinished: 'bell.wav',
    soundFileAlertPending: 'remind.wav',
    confirmDlgs: {
      confirmSaveConfig: true,
      confirmSyncStart: true,
      confirmCommandMassInvoke: true,
      confirmSwapSides: true,
    },
    warnDlgs: {
      warnFolderNotExisting: true,
      warnFoldersDifferInCase: true,
      warnDependentFolderPair: true,
      warnDependentBaseFolders: true,
      warnSignificantDifference: true,
      warnNotEnoughDiskSpace: true,
      warnUnresolvedConflicts: true,
      warnRecyclerMissing: true,
      warnDirectoryLockFailed: true,
      warnVersioningFolderPartOfSync: true,
    },
    mainDlg: {
      textSearchRespectCase: false,
      folderPairsVisibleMax: 6,
      showIcons: true,
      iconSize: 'small',
      sashOffset: 0,
      gridViewType: 'action',
      config: {
        syncOverdueDays: 7,
        lastSortColumn: 'name',
        lastSortAscending: true,
        histItemsMax: 100,
        lastSelectedFile: '',
        fileHistory: [],
        lastUsedFiles: [],
      },
      overview: {
        showPercentBar: true,
        showItemsCol: true,
        showSizeCol: true,
        lastSortColumn: 'bytes',
        lastSortAscending: false,
      },
      folderHistoryLeft: [],
      folderHistoryRight: [],
      folderLastSelectedLeft: '',
      folderLastSelectedRight: '',
      viewFilterDefault: {
        equal: false,
        conflict: true,
        excluded: false,
        leftOnly: true,
        rightOnly: true,
        leftNewer: true,
        rightNewer: true,
        different: true,
        createLeft: true,
        createRight: true,
        updateLeft: true,
        updateRight: true,
        deleteLeft: true,
        deleteRight: true,
        doNothing: true,
      },
    },
    progressDlgAutoClose: false,
    defaultFilter: createDefaultGlobalFilterConfig(),
    folderHistoryMax: 20,
    versioningFolderHistory: [],
    versioningFolderLastSelected: '',
    logFolderPhrase: getLogFolderDefaultPath(),
    logFolderHistory: [],
    logFolderLastSelected: '',
    emailHistory: [],
    emailHistoryMax: 10,
    commandHistory: [],
    commandHistoryMax: 10,
    externalApps: getDefaultExternalApps(),
    // MuthuFileSync Own SMTP Server settings (unlocked!)
    smtp: createDefaultSmtpConfig(),
    // Current active workspace config (clean empty pair — no forced defaults)
    activeConfig: createDefaultMainConfig(),
    notes: '',
    lastUpdateCheck: 0,
  };
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const out = Array.isArray(target) ? [...target] : { ...target };
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeDirectionCfg(dirCfg, fallback) {
  if (!dirCfg || typeof dirCfg !== 'object' || Array.isArray(dirCfg)) {
    return fallback ? deepMerge({}, fallback) : getDefaultDirectionCfg(SyncVariant.twoWay);
  }
  const mode = dirCfg.mode === 'diff' ? 'diff' : 'change';
  if (mode === 'diff') {
    const base = getMirrorDirSet();
    const d = dirCfg.dirs && typeof dirCfg.dirs === 'object' ? dirCfg.dirs : {};
    return {
      mode: 'diff',
      dirs: {
        leftOnly:   d.leftOnly   || base.leftOnly,
        rightOnly:  d.rightOnly  || base.rightOnly,
        leftNewer:  d.leftNewer  || base.leftNewer,
        rightNewer: d.rightNewer || base.rightNewer,
      },
    };
  }
  const base = getTwoWayDirSet();
  const d = dirCfg.dirs && typeof dirCfg.dirs === 'object' ? dirCfg.dirs : {};
  const l = d.left && typeof d.left === 'object' ? d.left : {};
  const r = d.right && typeof d.right === 'object' ? d.right : {};
  return {
    mode: 'change',
    dirs: {
      left: {
        create:  l.create  || base.left.create,
        update:  l.update  || base.left.update,
        delete_: l.delete_ || base.left.delete_,
      },
      right: {
        create:  r.create  || base.right.create,
        update:  r.update  || base.right.update,
        delete_: r.delete_ || base.right.delete_,
      },
    },
  };
}

function sanitizePairConfig(pairCfg) {
  const base = createDefaultPairConfig();
  const src = pairCfg && typeof pairCfg === 'object' ? pairCfg : {};
  const localCmpCfg = src.localCmpCfg && typeof src.localCmpCfg === 'object'
    ? deepMerge(createDefaultCompConfig(), src.localCmpCfg)
    : null;
  let localSyncCfg = null;
  if (src.localSyncCfg && typeof src.localSyncCfg === 'object') {
    localSyncCfg = deepMerge(createDefaultSyncConfig(), src.localSyncCfg);
    localSyncCfg.directionCfg = sanitizeDirectionCfg(src.localSyncCfg.directionCfg, localSyncCfg.directionCfg);
  }
  return {
    folderPathPhraseLeft: typeof src.folderPathPhraseLeft === 'string' ? src.folderPathPhraseLeft : base.folderPathPhraseLeft,
    folderPathPhraseRight: typeof src.folderPathPhraseRight === 'string' ? src.folderPathPhraseRight : base.folderPathPhraseRight,
    localCmpCfg,
    localSyncCfg,
    localFilter: deepMerge(createDefaultFilterConfig(), src.localFilter || {}),
  };
}

export function sanitizeMainConfig(cfg) {
  const raw = cfg && typeof cfg === 'object' ? cfg : {};
  const merged = deepMerge(createDefaultMainConfig(), raw);
  merged.syncCfg.directionCfg = sanitizeDirectionCfg(raw.syncCfg?.directionCfg, merged.syncCfg.directionCfg);
  if (raw.globalFilter && typeof raw.globalFilter === 'object') {
    merged.globalFilter = deepMerge(createDefaultFilterConfig(), raw.globalFilter);
  }
  merged.autoRetryCount = clampInt(merged.autoRetryCount, 0, 100, 0);
  merged.autoRetryDelaySec = clampInt(merged.autoRetryDelaySec, 0, 3600, 5);
  merged.rcloneTransfers = clampInt(merged.rcloneTransfers, 1, 32, 1);
  merged.rcloneCheckers = clampInt(merged.rcloneCheckers, 1, 32, 1);
  merged.rcloneMaxDelete = clampInt(merged.rcloneMaxDelete, 0, 1000000, 50);
  merged.rcloneModifyWindowSec = clampInt(merged.rcloneModifyWindowSec, 0, 86400, 1);

  if (raw.deviceParallelOps && typeof raw.deviceParallelOps === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(raw.deviceParallelOps)) {
      const n = clampInt(v, 1, 32, 1);
      if (n > 1) clean[k] = n;
    }
    merged.deviceParallelOps = clean;
  } else {
    merged.deviceParallelOps = {};
  }

  merged.firstPair = sanitizePairConfig(raw.firstPair);
  merged.additionalPairs = Array.isArray(raw.additionalPairs)
    ? raw.additionalPairs.map((p) => sanitizePairConfig(p))
    : [];
  return merged;
}

export function sanitizeGlobalConfig(cfg) {
  const defaults = createDefaultGlobalConfig();
  const merged = deepMerge(defaults, cfg || {});
  merged.fileTimeTolerance = clampInt(merged.fileTimeTolerance, 0, 86400, FAT_FILE_TIME_PRECISION_SEC);
  merged.logfilesMaxAgeDays = clampInt(merged.logfilesMaxAgeDays, -1, 3650, 30);
  merged.activeConfig = sanitizeMainConfig(merged.activeConfig);
  if (merged.smtp) {
    merged.smtp = deepMerge(createDefaultSmtpConfig(), merged.smtp);
    merged.smtp.port = clampInt(merged.smtp.port, 1, 65535, 587);
    merged.smtp.timeoutMs = clampInt(merged.smtp.timeoutMs, 1000, 120000, 15000);
  }
  if (!Array.isArray(merged.externalApps)) {
    merged.externalApps = getDefaultExternalApps();
  }
  if (!merged.logFolderPhrase) {
    merged.logFolderPhrase = getLogFolderDefaultPath();
  }
  return merged;
}

export function readGlobalConfig(filePath = GLOBAL_CONFIG_PATH) {
  if (!fs.existsSync(filePath)) {
    return createDefaultGlobalConfig();
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = safeJsonParse(raw, null);
    if (!parsed) return createDefaultGlobalConfig();
    return sanitizeGlobalConfig(parsed);
  } catch {
    return createDefaultGlobalConfig();
  }
}

export function writeGlobalConfig(cfg, filePath = GLOBAL_CONFIG_PATH) {
  const clean = sanitizeGlobalConfig(cfg);
  ensureDirSync(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(clean, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return clean;
}

export function pushHistory(list, item, maxItems = 20) {
  const value = String(item ?? '').trim();
  if (!value) return Array.isArray(list) ? list : [];
  const next = [value, ...(Array.isArray(list) ? list : []).filter((x) => x !== value)];
  return next.slice(0, clampInt(maxItems, 1, 500, 20));
}

export function listProfiles() {
  ensureDirSync(PROFILES_DIR);
  const items = [];
  for (const ent of fs.readdirSync(PROFILES_DIR, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.json')) continue;
    const fullPath = path.join(PROFILES_DIR, ent.name);
    try {
      const stat = fs.statSync(fullPath);
      const data = safeJsonParse(fs.readFileSync(fullPath, 'utf8'), {}) || {};
      items.push({
        id: ent.name,
        name: data.name || ent.name.replace(/\.json$/i, ''),
        filePath: fullPath,
        modifiedAt: stat.mtime.toISOString(),
        lastSyncTime: data.lastSyncTime || null,
        lastSyncResult: data.lastSyncResult || null,
        lastSyncStats: data.lastSyncStats || null,
        pairCount: 1 + (Array.isArray(data.mainCfg?.additionalPairs) ? data.mainCfg.additionalPairs.length : 0),
        notes: data.notes || '',
      });
    } catch {
      // skip corrupt file
    }
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

export function readProfile(nameOrFile) {
  ensureDirSync(PROFILES_DIR);
  const fileName = nameOrFile.toLowerCase().endsWith('.json')
    ? path.basename(nameOrFile)
    : `${sanitizeFileName(nameOrFile)}.json`;
  const fullPath = path.join(PROFILES_DIR, fileName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Profile not found: ${fileName}`);
  }
  const data = safeJsonParse(fs.readFileSync(fullPath, 'utf8'), null);
  if (!data) throw new Error(`Invalid profile JSON: ${fileName}`);
  return {
    ...data,
    id: fileName,
    name: data.name || fileName.replace(/\.json$/i, ''),
    mainCfg: sanitizeMainConfig(data.mainCfg),
    filePath: fullPath,
  };
}

export function writeProfile(name, mainCfg, extra = {}) {
  ensureDirSync(PROFILES_DIR);
  const cleanName = sanitizeFileName(name, 'Untitled');
  const fileName = `${cleanName}.json`;
  const fullPath = path.join(PROFILES_DIR, fileName);
  const payload = {
    name: extra.name || cleanName,
    schemaVersion: 1,
    baseFfsVersion: BASE_FFS_VERSION,
    notes: extra.notes || '',
    gridViewType: extra.gridViewType || 'action',
    isBatch: Boolean(extra.isBatch),
    lastSyncTime: extra.lastSyncTime || null,
    lastSyncResult: extra.lastSyncResult || null,
    lastSyncStats: extra.lastSyncStats || null,
    mainCfg: sanitizeMainConfig(mainCfg),
    savedAt: new Date().toISOString(),
  };
  const tmpPath = `${fullPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, fullPath);
  return { ...payload, id: fileName, filePath: fullPath };
}

export function deleteProfile(nameOrFile) {
  ensureDirSync(PROFILES_DIR);
  const fileName = nameOrFile.toLowerCase().endsWith('.json')
    ? path.basename(nameOrFile)
    : `${sanitizeFileName(nameOrFile)}.json`;
  const fullPath = path.join(PROFILES_DIR, fileName);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
    return true;
  }
  return false;
}
