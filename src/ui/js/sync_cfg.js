// MuthuFileSync — Strict 1:1 ConfigDlgGenerated (F6 Comparison / F7 Filter / F8 Synchronization)
// Mirrors FreeFileSync/Source/ui/gui_generated.h/.cpp + ui/sync_cfg.cpp
// All Donation/Business features unlocked (parallel ops 1-32, email notification).
// ZERO inline rclone/SMTP controls — extensions stay isolated in top cyan Rclone menu popups.
// [MFS-EXT:BOUNDARY] Keep parallel ops (1-32) & email notification unlocked; keep rclone/SMTP extras in extensions_*.js.

import {
  api,
  escapeHtml,
  iconUrl,
  isCloudSpec,
  openContextMenu,
  openModal,
  toast,
} from './shared.js';
import { openLocalFolderBrowser } from './folder_selector.js';
import { openCloudSetupDialog } from './cloud_setup.js';

const EMPTY_FILTER = Object.freeze({
  includeFilter: '*',
  excludeFilter: '',
  timeSpan: 0,
  unitTimeSpan: 'none',
  sizeMin: 0,
  unitSizeMin: 'none',
  sizeMax: 0,
  unitSizeMax: 'none',
});

const FACTORY_DEFAULT_FILTER = Object.freeze({
  includeFilter: '*',
  excludeFilter: [
    '\\System Volume Information\\',
    '\\$Recycle.Bin\\',
    '\\RECYCLE?\\',
    '\\Recovery\\',
    '*\\thumbs.db',
    '*/.Trash-*/',
    '*/.recycle/',
  ].join('\n'),
  timeSpan: 0,
  unitTimeSpan: 'none',
  sizeMin: 0,
  unitSizeMin: 'none',
  sizeMax: 0,
  unitSizeMax: 'none',
});

const COMP_DESCRIPTIONS = {
  timeSize: 'Identify equal files by comparing modification time and size.',
  content: 'Identify equal files by comparing the file content.',
  size: 'Identify equal files by comparing their file size.',
};

const SYNC_DESCRIPTIONS = {
  twoWay: 'Identify and propagate changes on both sides. Deletions, moves and conflicts are detected automatically using a database.',
  mirror: 'Create a mirror backup of the left folder by adapting the right folder to match.',
  update: 'Copy new and updated files to the right folder.',
  custom: 'Configure your own synchronization rules.',
};

const DEL_DESCRIPTIONS = {
  recycler: 'Retain deleted and overwritten files in the recycle bin',
  permanent: 'Delete and overwrite files permanently',
};

const VER_TOOLTIPS = {
  replace: 'Move files and replace if existing',
  timestampFolder: 'Move files into a time-stamped subfolder',
  timestampFile: 'Append a time stamp to each file name',
};

const DIR_SETS = {
  twoWay: {
    mode: 'change',
    dirs: {
      left: { create: 'right', update: 'right', delete_: 'right' },
      right: { create: 'left', update: 'left', delete_: 'left' },
    },
  },
  mirror: {
    mode: 'diff',
    dirs: { leftOnly: 'right', rightOnly: 'right', leftNewer: 'right', rightNewer: 'right' },
  },
  update: {
    mode: 'change',
    dirs: {
      left: { create: 'right', update: 'right', delete_: 'none' },
      right: { create: 'none', update: 'none', delete_: 'none' },
    },
  },
  custom: {
    mode: 'diff',
    dirs: { leftOnly: 'right', rightOnly: 'left', leftNewer: 'right', rightNewer: 'left' },
  },
};

const OP_TOOLTIPS = {
  SO_CREATE_LEFT: 'Create item on left side',
  SO_CREATE_RIGHT: 'Create item on right side',
  SO_DELETE_LEFT: 'Delete item on left side',
  SO_DELETE_RIGHT: 'Delete item on right side',
  SO_OVERWRITE_LEFT: 'Update item on left side',
  SO_OVERWRITE_RIGHT: 'Update item on right side',
  SO_DO_NOTHING: 'Do nothing',
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getDiffDirDefault(changeDirs) {
  return {
    leftOnly: changeDirs?.left?.create || 'none',
    rightOnly: changeDirs?.right?.create || 'none',
    leftNewer: changeDirs?.left?.update || 'none',
    rightNewer: changeDirs?.right?.update || 'none',
  };
}

function getChangesDirDefault(diffDirs) {
  return {
    left: {
      create: diffDirs?.leftOnly || 'none',
      update: diffDirs?.leftNewer || 'none',
      delete_: diffDirs?.rightOnly || 'none',
    },
    right: {
      create: diffDirs?.rightOnly || 'none',
      update: diffDirs?.rightNewer || 'none',
      delete_: diffDirs?.leftOnly || 'none',
    },
  };
}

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

function getSyncVariant(directionCfg) {
  if (!directionCfg) return 'twoWay';
  if (directionCfg.mode === 'diff') {
    if (eqObj(directionCfg.dirs, DIR_SETS.mirror.dirs)) return 'mirror';
    if (eqObj(directionCfg.dirs, getDiffDirDefault(DIR_SETS.update.dirs))) return 'update';
    return 'custom';
  }
  const d = directionCfg.dirs;
  if (eqObj(d, DIR_SETS.twoWay.dirs)) return 'twoWay';
  if (eqObj(d, getChangesDirDefault(DIR_SETS.mirror.dirs))) return 'mirror';
  if (eqObj(d, DIR_SETS.update.dirs)) return 'update';
  return 'custom';
}

function toggleSyncDirection(current) {
  if (current === 'right') return 'left';
  if (current === 'left') return 'none';
  return 'right';
}

function normalizeFilterObj(f = {}) {
  return {
    includeFilter: String(f.includeFilter ?? '*').replace(/\u2028|\u2029/g, '\n'),
    excludeFilter: String(f.excludeFilter ?? '').replace(/\u2028|\u2029/g, '\n'),
    timeSpan: Math.max(0, parseInt(f.timeSpan, 10) || 0),
    unitTimeSpan: f.unitTimeSpan || 'none',
    sizeMin: Math.max(0, parseInt(f.sizeMin, 10) || 0),
    unitSizeMin: f.unitSizeMin || 'none',
    sizeMax: Math.max(0, parseInt(f.sizeMax, 10) || 0),
    unitSizeMax: f.unitSizeMax || 'none',
  };
}

function filtersEqual(a, b) {
  const na = normalizeFilterObj(a);
  const nb = normalizeFilterObj(b);
  return eqObj(na, nb);
}

function isNullFilter(f) {
  return filtersEqual(f, EMPTY_FILTER);
}

function isNullInclude(includeFilter) {
  const t = String(includeFilter || '').trim();
  return !t || t === '*';
}

function isNullExclude(excludeFilter) {
  return !String(excludeFilter || '').trim();
}

/**
 * Parse FreeFileSync [hh:mm] time shift list into integer minutes.
 * Example: "1, 2, 4:30" -> [60, 120, 270]
 */
function fromTimeShiftPhrase(str) {
  const out = [];
  const tokens = String(str || '').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  for (const tok of tokens) {
    const m = tok.match(/^([+-]?)(\d+)(?::(\d{1,2}))?$/);
    if (!m) continue;
    const sign = m[1] === '-' ? -1 : 1;
    const hrs = parseInt(m[2], 10) || 0;
    const mins = m[3] !== undefined ? parseInt(m[3], 10) || 0 : 0;
    const total = hrs * 60 + Math.min(59, mins);
    if (total > 0) out.push(sign * total);
  }
  return out;
}

/**
 * Format integer minutes array back to FreeFileSync [hh:mm] display string.
 */
function toTimeShiftPhrase(arr) {
  if (!Array.isArray(arr) || !arr.length) return '';
  return arr
    .map((raw) => {
      const n = parseInt(raw, 10);
      if (!Number.isFinite(n) || n === 0) return '';
      const sign = n < 0 ? '-' : '';
      const abs = Math.abs(n);
      const h = Math.floor(abs / 60);
      const m = abs % 60;
      return m === 0 ? `${sign}${h}` : `${sign}${h}:${String(m).padStart(2, '0')}`;
    })
    .filter(Boolean)
    .join(', ');
}

function getDeviceKeyForPath(spec) {
  const s = String(spec || '').trim();
  if (!s) return '';
  if (isCloudSpec(s)) {
    return `remote:${s.slice(0, s.indexOf(':')).toLowerCase()}`;
  }
  const m = s.match(/^([a-zA-Z]:)/);
  if (m) return `drive:${m[1].toUpperCase()}`;
  return 'local:fs';
}

function getDeviceDisplayPath(spec) {
  const s = String(spec || '').trim();
  if (!s) return '';
  if (isCloudSpec(s)) {
    return `${s.slice(0, s.indexOf(':'))}:`;
  }
  const m = s.match(/^([a-zA-Z]:)/);
  if (m) return `${m[1].toUpperCase()}\\`;
  return '/';
}

function shortLeaf(spec) {
  const clean = String(spec || '').trim().replace(/[\\/]+$/, '');
  if (!clean) return '';
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  if (idx >= 0 && idx < clean.length - 1) return clean.slice(idx + 1);
  return clean;
}

function getShortPairDisplayName(pair) {
  const l = shortLeaf(pair?.folderPathPhraseLeft);
  const r = shortLeaf(pair?.folderPathPhraseRight);
  const joined = [l, r].filter(Boolean).join(' \u2194 ');
  return joined || '<empty>';
}

function isValidEmail(addr) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(addr || '').trim());
}

/**
 * Open the 1:1 FreeFileSync ConfigDlgGenerated (F6 / F7 / F8).
 * Returns updated mainCfg on OK, or null on Cancel.
 */
export function openSyncConfigDialog({
  mainCfg,
  globalCfg,
  platform,
  initialTab = 'cmp', // 'cmp' | 'filter' | 'sync'
  initialPairIndex = -1, // -1 = All folder pairs, >= 0 = specific pair
  notes = '',
  onSaveNotes,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const draft = clone(mainCfg);
    if (!draft.firstPair) draft.firstPair = { folderPathPhraseLeft: '', folderPathPhraseRight: '', localCmpCfg: null, localSyncCfg: null, localFilter: clone(EMPTY_FILTER) };
    if (!Array.isArray(draft.additionalPairs)) draft.additionalPairs = [];
    if (!draft.deviceParallelOps || typeof draft.deviceParallelOps !== 'object') draft.deviceParallelOps = {};
    if (!draft.globalFilter) draft.globalFilter = clone(FACTORY_DEFAULT_FILTER);
    if (!draft.cmpCfg) draft.cmpCfg = { compareVar: 'timeSize', handleSymlinks: 'exclude', ignoreTimeShiftMinutes: [] };
    if (!draft.syncCfg) draft.syncCfg = { directionCfg: clone(DIR_SETS.twoWay), deletionVariant: 'recycler', versioningFolderPhrase: '', versioningStyle: 'replace', versionMaxAgeDays: 0, versionCountMin: 0, versionCountMax: 0 };

    // Build unified localPairCfg list matching sync_cfg.cpp (firstPair + additionalPairs)
    const showMultipleCfgs = draft.additionalPairs.length > 0;
    const allPairs = [draft.firstPair, ...draft.additionalPairs];
    const globalLogFolder = String(globalCfg?.logFolderPhrase || '').trim();

    let defaultFilterOut = normalizeFilterObj(globalCfg?.defaultFilter || FACTORY_DEFAULT_FILTER);
    let draftNotes = String(notes || '');
    let showNotesPanel = Boolean(draftNotes.trim());

    let activeTab = initialTab === 'filter' || initialTab === 'sync' ? initialTab : 'cmp';
    let selectedPairIdx = showMultipleCfgs
      ? Math.max(-1, Math.min(allPairs.length - 1, initialPairIndex))
      : -1;

    // Working copy of current pair's state (ownership NOT on raw DOM controls)
    let useLocalCmp = true;
    let localCmpVar = 'timeSize';
    let useLocalSync = true;
    let directionsCfg = clone(DIR_SETS.twoWay);
    let deletionVariant = 'recycler';
    let emailNotifyCondition = draft.emailNotifyCondition || 'always';
    let devicesForEdit = []; // [{ key, label }]

    const node = document.createElement('div');
    node.className = 'ffs-cfg-dialog';
    node.innerHTML = `
      <div class="ffs-cfg-body">
        <div class="ffs-cfg-pairs" id="scPairsPanel" hidden>
          <div class="ffs-cfg-pairs-lbl">Folder pair:</div>
          <select class="ffs-cfg-pairs-list" id="scPairsList" size="8"></select>
        </div>

        <div class="ffs-cfg-notebook">
          <div class="ffs-cfg-tabs" role="tablist">
            <button type="button" class="ffs-cfg-tab" data-tab="cmp" id="scTabCmp">
              <img id="scTabCmpIco" src="${iconUrl('options_compare.png')}" alt=""><span>Comparison (F6)</span>
            </button>
            <button type="button" class="ffs-cfg-tab" data-tab="filter" id="scTabFilter">
              <img id="scTabFilterIco" src="${iconUrl('options_filter.png')}" alt=""><span>Filter (F7)</span>
            </button>
            <button type="button" class="ffs-cfg-tab" data-tab="sync" id="scTabSync">
              <img id="scTabSyncIco" src="${iconUrl('options_sync.png')}" alt=""><span>Synchronization (F8)</span>
            </button>
          </div>

          <!-- ==================== TAB 1: COMPARISON (F6) ==================== -->
          <div class="ffs-cfg-tabpage" data-pane="cmp" id="scPaneCmp">
            <div class="ffs-cfg-scope-hdr" id="scCmpScopeHdr" hidden>
              <div id="scCmpMainLbl" class="ffs-cfg-scope-lbl">Common settings:</div>
              <label id="scCmpUseLocalLbl" class="ffs-cfg-chk" hidden><input type="checkbox" id="scUseLocalCmp"> Use local settings:</label>
            </div>

            <div class="ffs-cfg-cmp-grid" id="scCmpPanel">
              <div class="ffs-cfg-cmp-left">
                <div class="ffs-cfg-var-section">
                  <div class="ffs-cfg-var-col">
                    <div class="ffs-cfg-sub-lbl">Select a variant:</div>
                    <button type="button" class="ffs-cfg-toggle-btn align-left" data-cmp="timeSize" title="${escapeHtml(COMP_DESCRIPTIONS.timeSize)}">
                      <img src="${iconUrl('cmp_time.png')}" alt=""><span>File time and size</span>
                    </button>
                    <button type="button" class="ffs-cfg-toggle-btn align-left" data-cmp="content" title="${escapeHtml(COMP_DESCRIPTIONS.content)}">
                      <img src="${iconUrl('cmp_content.png')}" alt=""><span>File content</span>
                    </button>
                    <button type="button" class="ffs-cfg-toggle-btn align-left" data-cmp="size" title="${escapeHtml(COMP_DESCRIPTIONS.size)}">
                      <img src="${iconUrl('cmp_size.png')}" alt=""><span>File size</span>
                    </button>
                  </div>
                  <div class="ffs-cfg-var-desc">
                    <img id="scCmpVarIco" src="${iconUrl('cmp_time.png')}" alt="">
                    <div id="scCmpVarDesc" class="ffs-cfg-desc-text"></div>
                  </div>
                </div>

                <div class="ffs-cfg-hline"></div>

                <div class="ffs-cfg-cmp-mid">
                  <div class="ffs-cfg-cmp-mid-col">
                    <label class="ffs-cfg-chk"><input type="checkbox" id="scSymlinksInclude"> Include symbolic links:</label>
                    <div class="ffs-cfg-radio-indent">
                      <label class="ffs-cfg-chk"><input type="radio" name="scSymlinkMode" id="scSymlinkFollow" value="follow"> Follow</label>
                      <label class="ffs-cfg-chk"><input type="radio" name="scSymlinkMode" id="scSymlinkDirect" value="asLink"> As link</label>
                    </div>
                    <div class="ffs-cfg-helper-link" title="Comparison settings reference">More information</div>
                  </div>
                  <div class="ffs-cfg-vline"></div>
                  <div class="ffs-cfg-cmp-mid-col">
                    <label class="ffs-cfg-sub-lbl" for="scTimeShift">Ignore exact time shift [hh:mm]</label>
                    <input type="text" class="text-input" id="scTimeShift" title="List of file time offsets to ignore" placeholder="">
                    <div class="ffs-cfg-example">Example: 1, 2, 4:30</div>
                    <div class="ffs-cfg-helper-link" title="Handle daylight saving time shifts">Handle daylight saving time</div>
                  </div>
                </div>

                <div class="ffs-cfg-comp-misc" id="scCompMisc">
                  <div class="ffs-cfg-hline"></div>
                  <div class="ffs-cfg-misc-inner">
                    <div class="ffs-cfg-misc-checks">
                      <img id="scIcoIgnoreErr" src="${iconUrl('error_ignore_active.png')}" alt="">
                      <label class="ffs-cfg-chk"><input type="checkbox" id="scIgnoreErrors"> Ignore errors</label>
                      <img id="scIcoRetryErr" src="${iconUrl('error_retry.png')}" alt="">
                      <label class="ffs-cfg-chk"><input type="checkbox" id="scAutoRetry"> Automatic retry</label>
                    </div>
                    <div class="ffs-cfg-retry-grid" id="scAutoRetryFields" hidden>
                      <label for="scRetryCount">Retry count:</label>
                      <label for="scRetryDelay">Delay (in seconds):</label>
                      <input type="number" class="ffs-cfg-spin" id="scRetryCount" min="1" max="100" value="1">
                      <input type="number" class="ffs-cfg-spin" id="scRetryDelay" min="0" max="3600" value="5">
                    </div>
                  </div>
                </div>
              </div>

              <div class="ffs-cfg-vline" id="scPerfVline"></div>

              <div class="ffs-cfg-perf-pane" id="scPerfPane">
                <div class="ffs-cfg-perf-hdr">
                  <img src="${iconUrl('speed.png')}" alt="">
                  <span>Performance improvements:</span>
                </div>
                <div class="ffs-cfg-perf-body">
                  <div class="ffs-cfg-sub-lbl" id="scPerfLbl">Parallel file operations:</div>
                  <div class="ffs-cfg-perf-scroll" id="scPerfList"></div>
                  <div class="ffs-cfg-helper-link" title="Adjust parallel file operations per storage device">How to get the best performance?</div>
                </div>
              </div>
            </div>
          </div>

          <!-- ==================== TAB 2: FILTER (F7) ==================== -->
          <div class="ffs-cfg-tabpage" data-pane="filter" id="scPaneFilter" hidden>
            <div class="ffs-cfg-scope-hdr" id="scFilterScopeHdr" hidden>
              <div id="scFilterMainLbl" class="ffs-cfg-scope-lbl">Common settings:</div>
              <div id="scFilterLocalLbl" class="ffs-cfg-scope-lbl" hidden>Local settings:</div>
            </div>

            <div class="ffs-cfg-filter-body">
              <div class="ffs-cfg-filter-top">
                <div class="ffs-cfg-filter-left">
                  <div class="ffs-cfg-filter-row ffs-cfg-f-inc">
                    <img id="scIcoInclude" src="${iconUrl('filter_include.png')}" alt="">
                    <div class="ffs-cfg-filter-col">
                      <label class="ffs-cfg-sub-lbl" for="scInclude">Include:</label>
                      <textarea class="ffs-cfg-textarea" id="scInclude" spellcheck="false"></textarea>
                    </div>
                  </div>
                  <div class="ffs-cfg-filter-row ffs-cfg-f-exc">
                    <img id="scIcoExclude" src="${iconUrl('filter_exclude.png')}" alt="">
                    <div class="ffs-cfg-filter-col">
                      <div class="ffs-cfg-row-between">
                        <label class="ffs-cfg-sub-lbl" for="scExclude">Exclude:</label>
                        <button type="button" class="ffs-cfg-helper-btn" id="scFilterExamples">Show examples</button>
                      </div>
                      <textarea class="ffs-cfg-textarea" id="scExclude" spellcheck="false"></textarea>
                    </div>
                  </div>
                </div>

                <div class="ffs-cfg-vline"></div>

                <div class="ffs-cfg-filter-right">
                  <div class="ffs-cfg-filter-side-blk">
                    <img id="scIcoFilterSize" src="${iconUrl('cmp_size.png')}" alt="">
                    <div class="ffs-cfg-filter-side-fields">
                      <div class="ffs-cfg-sub-lbl">File size:</div>
                      <label class="ffs-cfg-tiny-lbl" for="scMinSize">Minimum:</label>
                      <input type="number" class="ffs-cfg-spin-full" id="scMinSize" min="0" value="0">
                      <select class="select-input" id="scMinSizeUnit">
                        <option value="none">(None)</option>
                        <option value="byte">Byte</option>
                        <option value="kb">KB</option>
                        <option value="mb">MB</option>
                      </select>
                      <label class="ffs-cfg-tiny-lbl" for="scMaxSize" style="margin-top:6px">Maximum:</label>
                      <input type="number" class="ffs-cfg-spin-full" id="scMaxSize" min="0" value="0">
                      <select class="select-input" id="scMaxSizeUnit">
                        <option value="none">(None)</option>
                        <option value="byte">Byte</option>
                        <option value="kb">KB</option>
                        <option value="mb">MB</option>
                      </select>
                    </div>
                  </div>

                  <div class="ffs-cfg-hline"></div>

                  <div class="ffs-cfg-filter-side-blk">
                    <img id="scIcoFilterDate" src="${iconUrl('cmp_time.png')}" alt="">
                    <div class="ffs-cfg-filter-side-fields">
                      <div class="ffs-cfg-sub-lbl">Time span:</div>
                      <select class="select-input" id="scTimeUnit">
                        <option value="none">(None)</option>
                        <option value="today">Today</option>
                        <option value="thisMonth">This month</option>
                        <option value="thisYear">This year</option>
                        <option value="lastDays">Last x days:</option>
                      </select>
                      <input type="number" class="ffs-cfg-spin-full" id="scTimeSpan" min="0" value="0">
                    </div>
                  </div>
                </div>
              </div>

              <div class="ffs-cfg-filter-foot">
                <div class="ffs-cfg-desc-text">
                  Select filter rules to exclude certain files from synchronization.<br>
                  Enter file paths relative to their corresponding folder pair.
                </div>
                <div class="ffs-cfg-filter-actions">
                  <div class="ffs-cfg-split">
                    <button type="button" class="btn" id="scFilterDefault">Default</button>
                    <button type="button" class="btn ffs-cfg-split-arrow" id="scFilterDefaultCtx" title="Default filter options">
                      <img src="${iconUrl('button_arrow_right.png')}" alt="▸">
                    </button>
                  </div>
                  <button type="button" class="btn" id="scFilterClear">Clear</button>
                </div>
              </div>
            </div>
          </div>

          <!-- ==================== TAB 3: SYNCHRONIZATION (F8) ==================== -->
          <div class="ffs-cfg-tabpage" data-pane="sync" id="scPaneSync" hidden>
            <div class="ffs-cfg-scope-hdr" id="scSyncScopeHdr" hidden>
              <div id="scSyncMainLbl" class="ffs-cfg-scope-lbl">Common settings:</div>
              <label id="scSyncUseLocalLbl" class="ffs-cfg-chk" hidden><input type="checkbox" id="scUseLocalSync"> Use local settings:</label>
            </div>

            <div class="ffs-cfg-sync-panel" id="scSyncPanel">
              <!-- Row 1: Sync Variant + Database + Interactive Direction Grid -->
              <div class="ffs-cfg-sync-top">
                <div class="ffs-cfg-var-col">
                  <div class="ffs-cfg-sub-lbl">Select a variant:</div>
                  <button type="button" class="ffs-cfg-toggle-btn align-right" data-sync="twoWay" title="${escapeHtml(SYNC_DESCRIPTIONS.twoWay)}">
                    <span>Two way</span><img src="${iconUrl('sync_twoway.png')}" alt="">
                  </button>
                  <button type="button" class="ffs-cfg-toggle-btn align-right" data-sync="mirror" title="${escapeHtml(SYNC_DESCRIPTIONS.mirror)}">
                    <span>Mirror</span><img src="${iconUrl('sync_mirror.png')}" alt="">
                  </button>
                  <button type="button" class="ffs-cfg-toggle-btn align-right" data-sync="update" title="${escapeHtml(SYNC_DESCRIPTIONS.update)}">
                    <span>Update</span><img src="${iconUrl('sync_update.png')}" alt="">
                  </button>
                  <button type="button" class="ffs-cfg-toggle-btn align-right" data-sync="custom" title="${escapeHtml(SYNC_DESCRIPTIONS.custom)}">
                    <span>Custom</span><img src="${iconUrl('sync_custom.png')}" alt="">
                  </button>
                </div>

                <div class="ffs-cfg-sync-mid">
                  <div class="ffs-cfg-db-row">
                    <img id="scIcoDatabase" src="${iconUrl('database.png')}" alt="" title="sync.ffs_db / .lst baseline">
                    <label class="ffs-cfg-chk"><input type="checkbox" id="scUseDatabase"> Use database file to detect changes</label>
                  </div>
                  <div class="ffs-cfg-desc-text" id="scSyncVarDesc"></div>
                  <div class="ffs-cfg-detect-move" title="- Available not before the *second* synchronization&#10;- Not supported by all file systems">
                    <img id="scIcoMoveLeft" src="${iconUrl('so_move_left.png')}" alt="">
                    <img id="scIcoMoveRight" src="${iconUrl('so_move_right.png')}" alt="">
                    <span id="scDetectMoveLbl">Detect moved files</span>
                    <span class="ffs-cfg-helper-link" style="margin-left:6px">More information</span>
                  </div>
                </div>

                <div class="ffs-cfg-dir-holder">
                  <!-- Difference-based directions (5 or 4 buttons) -->
                  <div id="scDirsDiff" class="ffs-cfg-dirs-diff" hidden>
                    <div class="ffs-cfg-dir-cap">Difference</div>
                    <div class="ffs-cfg-diff-grid">
                      <div class="ffs-cfg-diff-cell" data-cat="leftOnly">
                        <img class="ffs-cfg-cat-ico" src="${iconUrl('cat_left_only.png')}" alt="" title="Item exists on left side only">
                        <button type="button" class="ffs-cfg-dir-btn" id="scDirLeftOnly"><img alt=""></button>
                      </div>
                      <div class="ffs-cfg-diff-cell" data-cat="leftNewer" id="scCellLeftNewer">
                        <img class="ffs-cfg-cat-ico" src="${iconUrl('cat_left_newer.png')}" alt="" title="Left side is newer">
                        <button type="button" class="ffs-cfg-dir-btn" id="scDirLeftNewer"><img alt=""></button>
                      </div>
                      <div class="ffs-cfg-diff-cell" data-cat="different" id="scCellDifferent" hidden>
                        <img class="ffs-cfg-cat-ico" src="${iconUrl('cat_different.png')}" alt="" title="Items have different content">
                        <button type="button" class="ffs-cfg-dir-btn" id="scDirDifferent"><img alt=""></button>
                      </div>
                      <div class="ffs-cfg-diff-cell" data-cat="rightNewer" id="scCellRightNewer">
                        <img class="ffs-cfg-cat-ico" src="${iconUrl('cat_right_newer.png')}" alt="" title="Right side is newer">
                        <button type="button" class="ffs-cfg-dir-btn" id="scDirRightNewer"><img alt=""></button>
                      </div>
                      <div class="ffs-cfg-diff-cell" data-cat="rightOnly">
                        <img class="ffs-cfg-cat-ico" src="${iconUrl('cat_right_only.png')}" alt="" title="Item exists on right side only">
                        <button type="button" class="ffs-cfg-dir-btn" id="scDirRightOnly"><img alt=""></button>
                      </div>
                    </div>
                    <div class="ffs-cfg-dir-cap">Action</div>
                  </div>

                  <!-- Change-based directions (Created/Updated/Deleted x Left/Right) -->
                  <div id="scDirsChanges" class="ffs-cfg-dirs-changes" hidden>
                    <div class="ffs-cfg-chg-lbl">Created:</div>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirLeftCreate"><img alt=""></button>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirRightCreate"><img alt=""></button>
                    <div class="ffs-cfg-chg-lbl">Updated:</div>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirLeftUpdate"><img alt=""></button>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirRightUpdate"><img alt=""></button>
                    <div class="ffs-cfg-chg-lbl">Deleted:</div>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirLeftDelete"><img alt=""></button>
                    <button type="button" class="ffs-cfg-dir-btn" id="scDirRightDelete"><img alt=""></button>
                    <div></div>
                    <div class="ffs-cfg-dir-cap">Left</div>
                    <div class="ffs-cfg-dir-cap">Right</div>
                  </div>
                </div>
              </div>

              <div class="ffs-cfg-hline"></div>

              <!-- Row 2: Delete and overwrite -->
              <div class="ffs-cfg-del-row">
                <div class="ffs-cfg-var-col">
                  <div class="ffs-cfg-sub-lbl">Delete and overwrite:</div>
                  <button type="button" class="ffs-cfg-toggle-btn align-left" data-del="recycler" title="${escapeHtml(DEL_DESCRIPTIONS.recycler)}">
                    <img src="${iconUrl('delete_recycler.png')}" alt=""><span>Recycle bin</span>
                  </button>
                  <button type="button" class="ffs-cfg-toggle-btn align-left" data-del="permanent" title="${escapeHtml(DEL_DESCRIPTIONS.permanent)}">
                    <img src="${iconUrl('delete_permanently.png')}" alt=""><span>Permanent</span>
                  </button>
                  <button type="button" class="ffs-cfg-toggle-btn align-left" data-del="versioning" title="Move files to a user-defined folder">
                    <img src="${iconUrl('delete_versioning.png')}" alt=""><span>Versioning</span>
                  </button>
                </div>

                <div class="ffs-cfg-del-right">
                  <div id="scDelSimple" class="ffs-cfg-del-simple">
                    <img id="scDelTypeIco" src="${iconUrl('delete_recycler.png')}" alt="">
                    <div id="scDelTypeDesc" class="ffs-cfg-desc-text"></div>
                  </div>

                  <div id="scVersioningPanel" class="ffs-cfg-ver-panel" hidden>
                    <div class="ffs-cfg-ver-top">
                      <img id="scIcoVersioning" src="${iconUrl('delete_versioning.png')}" alt="">
                      <div class="ffs-cfg-ver-path-col">
                        <div class="ffs-cfg-row-between">
                          <span class="ffs-cfg-desc-text">Move files to a user-defined folder</span>
                          <button type="button" class="ffs-cfg-helper-btn" id="scVerExamples">Show examples</button>
                        </div>
                        <div class="ffs-cfg-joined-path">
                          <input type="text" class="text-input" id="scVerFolder" placeholder="Local or cloud versioning folder">
                          <button type="button" class="btn" id="scVerBrowse" title="Select a folder">Browse</button>
                          <button type="button" class="btn btn-icon" id="scVerCloud" title="Access online storage">
                            <img src="${iconUrl('cloud_small.png')}" alt="Cloud">
                          </button>
                        </div>
                      </div>
                    </div>

                    <div class="ffs-cfg-ver-bottom">
                      <div class="ffs-cfg-ver-naming">
                        <div class="ffs-cfg-inline">
                          <label for="scVerStyle">Naming convention:</label>
                          <select class="select-input" id="scVerStyle">
                            <option value="replace">Replace</option>
                            <option value="timestampFolder">Time stamp [Folder]</option>
                            <option value="timestampFile">Time stamp [File]</option>
                          </select>
                        </div>
                        <div class="ffs-cfg-ver-preview">
                          <span id="scVerPrev1"></span><strong id="scVerPrev2"></strong><span id="scVerPrev3"></span>
                        </div>
                      </div>

                      <div class="ffs-cfg-vline"></div>

                      <div class="ffs-cfg-ver-limits">
                        <div class="ffs-cfg-sub-lbl" id="scVerLimitsLbl">Limit file versions:</div>
                        <div class="ffs-cfg-ver-limit-grid">
                          <label class="ffs-cfg-chk"><input type="checkbox" id="scChkVerMaxDays"> Last x days:</label>
                          <label class="ffs-cfg-chk"><input type="checkbox" id="scChkVerMin"> Minimum:</label>
                          <label class="ffs-cfg-chk"><input type="checkbox" id="scChkVerMax"> Maximum:</label>
                          <input type="number" class="ffs-cfg-spin" id="scVerMaxDays" min="1" value="30" hidden>
                          <input type="number" class="ffs-cfg-spin" id="scVerMin" min="1" value="1" hidden>
                          <input type="number" class="ffs-cfg-spin" id="scVerMax" min="1" value="1" hidden>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Row 3: Misc (Global-only: Send email notification, Change log folder, Run a command) -->
              <div id="scSyncMisc" class="ffs-cfg-sync-misc">
                <div class="ffs-cfg-hline"></div>
                <div class="ffs-cfg-sync-misc-grid">
                  <div class="ffs-cfg-email-col">
                    <div class="ffs-cfg-email-head">
                      <img id="scIcoEmail" src="${iconUrl('email.png')}" alt="">
                      <label class="ffs-cfg-chk"><input type="checkbox" id="scSendEmail"> Send email notification:</label>
                    </div>
                    <div class="ffs-cfg-email-controls" id="scEmailControls" hidden>
                      <input type="email" class="text-input" id="scEmailAddr" placeholder="john.doe@example.com">
                      <div class="ffs-cfg-email-conds">
                        <button type="button" class="ffs-cfg-cond-btn" data-cond="always" title="Error | Warning | Success">
                          <img src="${iconUrl('msg_error.png')}" alt=""><img src="${iconUrl('msg_warning.png')}" alt=""><img src="${iconUrl('msg_success.png')}" alt="">
                        </button>
                        <button type="button" class="ffs-cfg-cond-btn" data-cond="errorWarning" title="Error | Warning">
                          <img src="${iconUrl('msg_error.png')}" alt=""><img src="${iconUrl('msg_warning.png')}" alt="">
                        </button>
                        <button type="button" class="ffs-cfg-cond-btn" data-cond="errorOnly" title="Error">
                          <img src="${iconUrl('msg_error.png')}" alt="">
                        </button>
                      </div>
                    </div>
                  </div>

                  <div class="ffs-cfg-vline"></div>

                  <div class="ffs-cfg-log-cmd-col">
                    <div class="ffs-cfg-log-blk">
                      <div class="ffs-cfg-row-between">
                        <div class="ffs-cfg-inline">
                          <img id="scIcoLogFile" src="${iconUrl('log_file.png')}" alt="">
                          <label class="ffs-cfg-chk"><input type="checkbox" id="scOverrideLog"> Change log folder:</label>
                        </div>
                        <button type="button" class="btn btn-icon" id="scShowLogFolder" title="Show log folder">
                          <img src="${iconUrl('file_manager.png')}" alt="">
                        </button>
                      </div>
                      <div class="ffs-cfg-joined-path">
                        <input type="text" class="text-input" id="scAltLog" placeholder="${escapeHtml(globalLogFolder)}">
                        <button type="button" class="btn" id="scLogBrowse" title="Select a folder">Browse</button>
                        <button type="button" class="btn btn-icon" id="scLogCloud" title="Access online storage">
                          <img src="${iconUrl('cloud_small.png')}" alt="Cloud">
                        </button>
                      </div>
                    </div>

                    <div class="ffs-cfg-hline"></div>

                    <div class="ffs-cfg-cmd-blk">
                      <label for="scPostCond">Run a command:</label>
                      <select class="select-input" id="scPostCond">
                        <option value="completion">On completion:</option>
                        <option value="errors">On errors:</option>
                        <option value="success">On success:</option>
                      </select>
                      <input type="text" class="text-input" id="scPostCmd" placeholder="Example: systemctl poweroff">
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Notes panel (m_panelNotes) -->
      <div class="ffs-cfg-notes-panel" id="scNotesPanel" hidden>
        <img src="${iconUrl('notes.png')}" alt="">
        <label for="scNotesText">Notes:</label>
        <textarea class="ffs-cfg-textarea" id="scNotesText" rows="3"></textarea>
      </div>
    `;

    // ----- Helpers -----
    const $ = (sel) => node.querySelector(sel);

    const setImgState = (imgEl, iconName, enabled = true) => {
      if (!imgEl) return;
      imgEl.src = iconUrl(iconName);
      imgEl.classList.toggle('is-grey', !enabled);
    };

    const populatePairsList = () => {
      const sel = $('#scPairsList');
      sel.innerHTML = '';
      const addOpt = (val, text) => {
        const opt = document.createElement('option');
        opt.value = String(val);
        opt.textContent = text;
        sel.appendChild(opt);
      };
      addOpt(-1, 'All folder pairs');
      allPairs.forEach((p, idx) => {
        addOpt(idx, `\u00A0\u00A0\u00A0\u00A0${getShortPairDisplayName(p)}`);
      });
      sel.value = String(selectedPairIdx);
    };

    const collectDevicesForEdit = () => {
      const map = new Map();
      const add = (p) => {
        const key = getDeviceKeyForPath(p);
        if (!key) return;
        if (!map.has(key)) map.set(key, getDeviceDisplayPath(p));
      };
      for (const p of allPairs) {
        add(p.folderPathPhraseLeft);
        add(p.folderPathPhraseRight);
        if (p.localSyncCfg && p.localSyncCfg.deletionVariant === 'versioning') {
          add(p.localSyncCfg.versioningFolderPhrase);
        }
      }
      if (draft.syncCfg?.deletionVariant === 'versioning') {
        add(draft.syncCfg.versioningFolderPhrase);
      }
      devicesForEdit = Array.from(map.entries()).map(([key, label]) => ({ key, label }));
    };

    const renderPerfList = () => {
      const host = $('#scPerfList');
      host.innerHTML = '';
      if (!devicesForEdit.length) {
        const empty = document.createElement('div');
        empty.className = 'ffs-cfg-example';
        empty.textContent = '(No folders configured yet)';
        host.appendChild(empty);
        return;
      }
      for (const dev of devicesForEdit) {
        const val = Math.max(1, Math.min(32, parseInt(draft.deviceParallelOps?.[dev.key], 10) || 1));
        const row = document.createElement('div');
        row.className = 'ffs-cfg-perf-row';
        row.innerHTML = `
          <input type="number" class="ffs-cfg-spin" min="1" max="32" value="${val}" data-devkey="${escapeHtml(dev.key)}">
          <span class="ffs-cfg-perf-dev" title="${escapeHtml(dev.label)}">${escapeHtml(dev.label)}</span>
        `;
        host.appendChild(row);
      }
    };

    const readFilterFromDom = () => normalizeFilterObj({
      includeFilter: $('#scInclude').value,
      excludeFilter: $('#scExclude').value,
      unitTimeSpan: $('#scTimeUnit').value,
      timeSpan: $('#scTimeSpan').value,
      unitSizeMin: $('#scMinSizeUnit').value,
      sizeMin: $('#scMinSize').value,
      unitSizeMax: $('#scMaxSizeUnit').value,
      sizeMax: $('#scMaxSize').value,
    });

    const writeFilterToDom = (f) => {
      const nf = normalizeFilterObj(f);
      $('#scInclude').value = nf.includeFilter;
      $('#scExclude').value = nf.excludeFilter;
      $('#scTimeUnit').value = nf.unitTimeSpan;
      $('#scTimeSpan').value = String(nf.timeSpan);
      $('#scMinSizeUnit').value = nf.unitSizeMin;
      $('#scMinSize').value = String(nf.sizeMin);
      $('#scMaxSizeUnit').value = nf.unitSizeMax;
      $('#scMaxSize').value = String(nf.sizeMax);
      updateFilterGui();
    };

    const readMiscFromDom = () => {
      // Save deviceParallelOps without storing parallel ops == 1
      node.querySelectorAll('#scPerfList input[data-devkey]').forEach((inp) => {
        const key = inp.dataset.devkey;
        const n = Math.max(1, Math.min(32, parseInt(inp.value, 10) || 1));
        if (n > 1) draft.deviceParallelOps[key] = n;
        else delete draft.deviceParallelOps[key];
      });
      draft.ignoreErrors = $('#scIgnoreErrors').checked;
      draft.autoRetryCount = $('#scAutoRetry').checked ? Math.max(1, parseInt($('#scRetryCount').value, 10) || 1) : 0;
      draft.autoRetryDelaySec = Math.max(0, parseInt($('#scRetryDelay').value, 10) || 0);
      draft.postSyncCommand = $('#scPostCmd').value;
      draft.postSyncCondition = $('#scPostCond').value;
      draft.altLogFolderPathPhrase = $('#scOverrideLog').checked ? ($('#scAltLog').value.trim() || ' ') : '';
      draft.emailNotifyAddress = $('#scSendEmail').checked ? ($('#scEmailAddr').value.trim() || ' ') : '';
      draft.emailNotifyCondition = emailNotifyCondition;
      draftNotes = $('#scNotesText').value.trim();
    };

    const readCompFromDom = () => {
      if (!useLocalCmp) return null;
      const includeLinks = $('#scSymlinksInclude').checked;
      const handleSymlinks = !includeLinks ? 'exclude' : ($('#scSymlinkDirect').checked ? 'asLink' : 'follow');
      return {
        compareVar: localCmpVar,
        handleSymlinks,
        ignoreTimeShiftMinutes: fromTimeShiftPhrase($('#scTimeShift').value),
      };
    };

    const readSyncFromDom = () => {
      if (!useLocalSync) return null;
      const style = $('#scVerStyle').value;
      const out = {
        directionCfg: clone(directionsCfg),
        deletionVariant,
        versioningFolderPhrase: $('#scVerFolder').value.trim(),
        versioningStyle: style,
        versionMaxAgeDays: 0,
        versionCountMin: 0,
        versionCountMax: 0,
      };
      if (style !== 'replace') {
        const useMaxDays = $('#scChkVerMaxDays').checked;
        const useMin = useMaxDays && $('#scChkVerMin').checked;
        const useMax = $('#scChkVerMax').checked;
        out.versionMaxAgeDays = useMaxDays ? Math.max(1, parseInt($('#scVerMaxDays').value, 10) || 30) : 0;
        out.versionCountMin = useMin ? Math.max(1, parseInt($('#scVerMin').value, 10) || 1) : 0;
        out.versionCountMax = useMax ? Math.max(1, parseInt($('#scVerMax').value, 10) || 1) : 0;
      }
      if (out.directionCfg.mode === 'diff' && leftRightNewerCombined()) {
        out.directionCfg.dirs.rightNewer = out.directionCfg.dirs.leftNewer;
      }
      return out;
    };

    const leftRightNewerCombined = () => {
      const activeCmp = useLocalCmp ? localCmpVar : (draft.cmpCfg?.compareVar || 'timeSize');
      return activeCmp === 'content' || activeCmp === 'size';
    };

    const setDirButton = (btnEl, dir, imgL, imgN, imgR, opL, opN, opR, enabled) => {
      if (!btnEl) return;
      const img = btnEl.querySelector('img');
      if (dir === 'left') {
        img.src = iconUrl(`${imgL}.png`);
        btnEl.title = OP_TOOLTIPS[opL] || '';
      } else if (dir === 'right') {
        img.src = iconUrl(`${imgR}.png`);
        btnEl.title = OP_TOOLTIPS[opR] || '';
      } else {
        img.src = iconUrl(`${imgN}.png`);
        btnEl.title = OP_TOOLTIPS[opN] || '';
      }
      img.classList.toggle('is-grey', !enabled);
      btnEl.disabled = !enabled;
    };

    // ----- Update functions mirroring sync_cfg.cpp -----
    const updateCompGui = () => {
      const enabled = selectedPairIdx < 0 ? true : $('#scUseLocalCmp').checked;
      useLocalCmp = enabled;
      $('#scCmpPanel').classList.toggle('is-disabled', !enabled);
      setImgState($('#scTabCmpIco'), 'options_compare.png', enabled);

      node.querySelectorAll('[data-cmp]').forEach((btn) => {
        const active = btn.dataset.cmp === localCmpVar && enabled;
        btn.classList.toggle('active', active);
        btn.querySelector('img').classList.toggle('is-grey', !active);
        btn.disabled = !enabled;
      });

      const varImgName = localCmpVar === 'content' ? 'cmp_content.png' : localCmpVar === 'size' ? 'cmp_size.png' : 'cmp_time.png';
      setImgState($('#scCmpVarIco'), varImgName, enabled);
      $('#scCmpVarDesc').textContent = COMP_DESCRIPTIONS[localCmpVar] || '';

      const incSym = $('#scSymlinksInclude').checked;
      $('#scSymlinksInclude').disabled = !enabled;
      $('#scSymlinkFollow').disabled = !(enabled && incSym);
      $('#scSymlinkDirect').disabled = !(enabled && incSym);
      $('#scTimeShift').disabled = !enabled;
    };

    const updateFilterGui = () => {
      const activeCfg = readFilterFromDom();
      setImgState($('#scTabFilterIco'), 'options_filter.png', !isNullFilter(activeCfg));
      setImgState($('#scIcoInclude'), 'filter_include.png', !isNullInclude(activeCfg.includeFilter));
      setImgState($('#scIcoExclude'), 'filter_exclude.png', !isNullExclude(activeCfg.excludeFilter));
      setImgState($('#scIcoFilterDate'), 'cmp_time.png', activeCfg.unitTimeSpan !== 'none');
      setImgState($('#scIcoFilterSize'), 'cmp_size.png', activeCfg.unitSizeMin !== 'none' || activeCfg.unitSizeMax !== 'none');

      $('#scTimeSpan').disabled = activeCfg.unitTimeSpan !== 'lastDays';
      $('#scMinSize').disabled = activeCfg.unitSizeMin === 'none';
      $('#scMaxSize').disabled = activeCfg.unitSizeMax === 'none';

      $('#scFilterDefault').disabled = filtersEqual(activeCfg, defaultFilterOut);
      $('#scFilterClear').disabled = isNullFilter(activeCfg);
    };

    const updateSyncGui = () => {
      const enabled = selectedPairIdx < 0 ? true : $('#scUseLocalSync').checked;
      useLocalSync = enabled;
      $('#scSyncPanel').classList.toggle('is-disabled', !enabled);
      setImgState($('#scTabSyncIco'), 'options_sync.png', enabled);

      const isDiff = directionsCfg.mode === 'diff';
      $('#scUseDatabase').checked = !isDiff;
      $('#scUseDatabase').disabled = !enabled;
      $('#scDirsDiff').hidden = !isDiff;
      $('#scDirsChanges').hidden = isDiff;

      if (isDiff) {
        const d = directionsCfg.dirs || {};
        setDirButton($('#scDirLeftOnly'), d.leftOnly, 'so_delete_left', 'so_none', 'so_create_right', 'SO_DELETE_LEFT', 'SO_DO_NOTHING', 'SO_CREATE_RIGHT', enabled);
        setDirButton($('#scDirRightOnly'), d.rightOnly, 'so_create_left', 'so_none', 'so_delete_right', 'SO_CREATE_LEFT', 'SO_DO_NOTHING', 'SO_DELETE_RIGHT', enabled);
        setDirButton($('#scDirLeftNewer'), d.leftNewer, 'so_update_left', 'so_none', 'so_update_right', 'SO_OVERWRITE_LEFT', 'SO_DO_NOTHING', 'SO_OVERWRITE_RIGHT', enabled);
        setDirButton($('#scDirRightNewer'), d.rightNewer, 'so_update_left', 'so_none', 'so_update_right', 'SO_OVERWRITE_LEFT', 'SO_DO_NOTHING', 'SO_OVERWRITE_RIGHT', enabled);
        setDirButton($('#scDirDifferent'), d.leftNewer, 'so_update_left', 'so_none', 'so_update_right', 'SO_OVERWRITE_LEFT', 'SO_DO_NOTHING', 'SO_OVERWRITE_RIGHT', enabled);

        const combined = leftRightNewerCombined();
        $('#scCellLeftNewer').hidden = combined;
        $('#scCellRightNewer').hidden = combined;
        $('#scCellDifferent').hidden = !combined;
      } else {
        const l = directionsCfg.dirs?.left || {};
        const r = directionsCfg.dirs?.right || {};
        setDirButton($('#scDirLeftCreate'), l.create, 'so_delete_left', 'so_none', 'so_create_right', 'SO_DELETE_LEFT', 'SO_DO_NOTHING', 'SO_CREATE_RIGHT', enabled);
        setDirButton($('#scDirLeftUpdate'), l.update, 'so_update_left', 'so_none', 'so_update_right', 'SO_OVERWRITE_LEFT', 'SO_DO_NOTHING', 'SO_OVERWRITE_RIGHT', enabled);
        setDirButton($('#scDirLeftDelete'), l.delete_, 'so_create_left', 'so_none', 'so_delete_right', 'SO_CREATE_LEFT', 'SO_DO_NOTHING', 'SO_DELETE_RIGHT', enabled);

        setDirButton($('#scDirRightCreate'), r.create, 'so_create_left', 'so_none', 'so_delete_right', 'SO_CREATE_LEFT', 'SO_DO_NOTHING', 'SO_DELETE_RIGHT', enabled);
        setDirButton($('#scDirRightUpdate'), r.update, 'so_update_left', 'so_none', 'so_update_right', 'SO_OVERWRITE_LEFT', 'SO_DO_NOTHING', 'SO_OVERWRITE_RIGHT', enabled);
        setDirButton($('#scDirRightDelete'), r.delete_, 'so_delete_left', 'so_none', 'so_create_right', 'SO_DELETE_LEFT', 'SO_DO_NOTHING', 'SO_CREATE_RIGHT', enabled);
      }

      const useDb = !isDiff;
      setImgState($('#scIcoDatabase'), 'database.png', useDb && enabled);
      setImgState($('#scIcoMoveLeft'), 'so_move_left.png', useDb && enabled);
      setImgState($('#scIcoMoveRight'), 'so_move_right.png', useDb && enabled);
      $('#scDetectMoveLbl').classList.toggle('is-dim-text', !(useDb && enabled));

      const syncVar = getSyncVariant(directionsCfg);
      $('#scSyncVarDesc').textContent = SYNC_DESCRIPTIONS[syncVar] || '';
      node.querySelectorAll('[data-sync]').forEach((btn) => {
        const active = btn.dataset.sync === syncVar && enabled;
        btn.classList.toggle('active', active);
        btn.querySelector('img').classList.toggle('is-grey', !active);
        btn.disabled = !enabled;
      });

      node.querySelectorAll('[data-del]').forEach((btn) => {
        const active = btn.dataset.del === deletionVariant && enabled;
        btn.classList.toggle('active', active);
        btn.querySelector('img').classList.toggle('is-grey', !active);
        btn.disabled = !enabled;
      });

      const verSelected = deletionVariant === 'versioning';
      $('#scDelSimple').hidden = verSelected;
      $('#scVersioningPanel').hidden = !verSelected;

      if (!verSelected) {
        const dImg = deletionVariant === 'permanent' ? 'delete_permanently.png' : 'delete_recycler.png';
        setImgState($('#scDelTypeIco'), dImg, enabled);
        $('#scDelTypeDesc').textContent = DEL_DESCRIPTIONS[deletionVariant] || '';
      } else {
        setImgState($('#scIcoVersioning'), 'delete_versioning.png', enabled);
        const style = $('#scVerStyle').value;
        $('#scVerStyle').title = VER_TOOLTIPS[style] || '';
        const sep = platform?.isWindows ? '\\' : '/';
        if (style === 'replace') {
          $('#scVerPrev1').textContent = `${sep}Folder${sep}File.doc`;
          $('#scVerPrev2').textContent = '';
          $('#scVerPrev3').textContent = '';
        } else if (style === 'timestampFolder') {
          $('#scVerPrev1').textContent = sep;
          $('#scVerPrev2').textContent = 'YYYY-MM-DD hhmmss';
          $('#scVerPrev3').textContent = `${sep}Folder${sep}File.doc`;
        } else {
          $('#scVerPrev1').textContent = `${sep}Folder${sep}File.doc `;
          $('#scVerPrev2').textContent = 'YYYY-MM-DD hhmmss';
          $('#scVerPrev3').textContent = '.doc';
        }

        const enableLimits = enabled && style !== 'replace';
        if (!$('#scChkVerMaxDays').checked) $('#scChkVerMin').checked = false;
        const showSpins = $('#scChkVerMaxDays').checked || $('#scChkVerMax').checked;

        $('#scVerLimitsLbl').classList.toggle('is-dim-text', !enableLimits);
        $('#scChkVerMaxDays').disabled = !enableLimits;
        $('#scChkVerMin').disabled = !(enableLimits && $('#scChkVerMaxDays').checked);
        $('#scChkVerMax').disabled = !enableLimits;

        $('#scVerMaxDays').hidden = !showSpins;
        $('#scVerMin').hidden = !showSpins;
        $('#scVerMax').hidden = !showSpins;

        $('#scVerMaxDays').disabled = !(enableLimits && $('#scChkVerMaxDays').checked);
        $('#scVerMin').disabled = !(enableLimits && $('#scChkVerMaxDays').checked && $('#scChkVerMin').checked);
        $('#scVerMax').disabled = !(enableLimits && $('#scChkVerMax').checked);

        $('#scVerFolder').disabled = !enabled;
        $('#scVerBrowse').disabled = !enabled;
        $('#scVerCloud').disabled = !enabled;
        $('#scVerStyle').disabled = !enabled;
      }
    };

    const updateMiscGui = () => {
      if (selectedPairIdx < 0) {
        const ignErr = $('#scIgnoreErrors').checked;
        const retryOn = $('#scAutoRetry').checked;
        setImgState($('#scIcoIgnoreErr'), 'error_ignore_active.png', ignErr);
        setImgState($('#scIcoRetryErr'), 'error_retry.png', retryOn);
        $('#scAutoRetryFields').hidden = !retryOn;

        const emailOn = $('#scSendEmail').checked;
        setImgState($('#scIcoEmail'), 'email.png', emailOn);
        $('#scEmailControls').hidden = !emailOn;
        node.querySelectorAll('.ffs-cfg-cond-btn').forEach((btn) => {
          const active = btn.dataset.cond === emailNotifyCondition && emailOn;
          btn.classList.toggle('active', active);
          btn.querySelectorAll('img').forEach((img) => img.classList.toggle('is-grey', !active));
        });

        const logOn = $('#scOverrideLog').checked;
        setImgState($('#scIcoLogFile'), 'log_file.png', logOn);
        $('#scAltLog').disabled = !logOn;
        $('#scLogBrowse').hidden = !logOn;
        $('#scLogCloud').hidden = !logOn;
      }

      $('#scNotesPanel').hidden = !showNotesPanel;
      const addNotesBtn = modal?.footer?.querySelector('#scBtnAddNotes');
      if (addNotesBtn) addNotesBtn.hidden = showNotesPanel;
    };

    const setActiveTab = (tab) => {
      activeTab = tab;
      node.querySelectorAll('.ffs-cfg-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tab);
      });
      node.querySelectorAll('.ffs-cfg-tabpage').forEach((p) => {
        p.hidden = p.dataset.pane !== tab;
      });
    };

    const selectFolderPairConfig = (idx) => {
      selectedPairIdx = idx;
      const isMain = idx < 0;
      $('#scPairsList').value = String(idx);

      // Header scope strips visible only when multiple pairs exist
      $('#scCmpScopeHdr').hidden = !showMultipleCfgs;
      $('#scFilterScopeHdr').hidden = !showMultipleCfgs;
      $('#scSyncScopeHdr').hidden = !showMultipleCfgs;

      $('#scCmpMainLbl').hidden = !(isMain && showMultipleCfgs);
      $('#scCmpUseLocalLbl').hidden = !(!isMain && showMultipleCfgs);
      $('#scFilterMainLbl').hidden = !(isMain && showMultipleCfgs);
      $('#scFilterLocalLbl').hidden = !(!isMain && showMultipleCfgs);
      $('#scSyncMainLbl').hidden = !(isMain && showMultipleCfgs);
      $('#scSyncUseLocalLbl').hidden = !(!isMain && showMultipleCfgs);

      // Global-only sections hidden when editing local pair override
      $('#scCompMisc').hidden = !isMain;
      $('#scPerfVline').hidden = !isMain;
      $('#scPerfPane').hidden = !isMain;
      $('#scSyncMisc').hidden = !isMain;

      if (isMain) {
        collectDevicesForEdit();
        renderPerfList();
      }

      const cmpObj = isMain ? draft.cmpCfg : allPairs[idx].localCmpCfg;
      const syncObj = isMain ? draft.syncCfg : allPairs[idx].localSyncCfg;
      const filterObj = isMain ? draft.globalFilter : allPairs[idx].localFilter;

      // Load comparison
      $('#scUseLocalCmp').checked = isMain ? true : Boolean(cmpObj);
      const effCmp = cmpObj || draft.cmpCfg;
      localCmpVar = effCmp.compareVar || 'timeSize';
      if (effCmp.handleSymlinks === 'asLink') {
        $('#scSymlinksInclude').checked = true;
        $('#scSymlinkDirect').checked = true;
      } else if (effCmp.handleSymlinks === 'follow') {
        $('#scSymlinksInclude').checked = true;
        $('#scSymlinkFollow').checked = true;
      } else {
        $('#scSymlinksInclude').checked = false;
        $('#scSymlinkFollow').checked = true;
      }
      $('#scTimeShift').value = toTimeShiftPhrase(effCmp.ignoreTimeShiftMinutes);
      updateCompGui();

      // Load filter
      writeFilterToDom(filterObj);

      // Load sync
      $('#scUseLocalSync').checked = isMain ? true : Boolean(syncObj);
      const effSync = syncObj || draft.syncCfg;
      directionsCfg = clone(effSync.directionCfg || DIR_SETS.twoWay);
      deletionVariant = effSync.deletionVariant || 'recycler';
      $('#scVerFolder').value = effSync.versioningFolderPhrase || '';
      $('#scVerStyle').value = effSync.versioningStyle || 'replace';
      const useLimits = effSync.versioningStyle && effSync.versioningStyle !== 'replace';
      $('#scChkVerMaxDays').checked = Boolean(useLimits && effSync.versionMaxAgeDays > 0);
      $('#scChkVerMin').checked = Boolean(useLimits && effSync.versionCountMin > 0 && effSync.versionMaxAgeDays > 0);
      $('#scChkVerMax').checked = Boolean(useLimits && effSync.versionCountMax > 0);
      $('#scVerMaxDays').value = String($('#scChkVerMaxDays').checked ? effSync.versionMaxAgeDays : 30);
      $('#scVerMin').value = String($('#scChkVerMin').checked ? effSync.versionCountMin : 1);
      $('#scVerMax').value = String($('#scChkVerMax').checked ? effSync.versionCountMax : 1);
      updateSyncGui();

      // Load misc
      $('#scIgnoreErrors').checked = Boolean(draft.ignoreErrors);
      const retryCnt = parseInt(draft.autoRetryCount, 10) || 0;
      $('#scAutoRetry').checked = retryCnt > 0;
      $('#scRetryCount').value = String(retryCnt > 0 ? retryCnt : 1);
      $('#scRetryDelay').value = String(Math.max(0, parseInt(draft.autoRetryDelaySec, 10) || 5));
      $('#scPostCmd').value = draft.postSyncCommand || '';
      $('#scPostCond').value = draft.postSyncCondition || 'completion';
      const hasAltLog = Boolean(String(draft.altLogFolderPathPhrase || '').length);
      $('#scOverrideLog').checked = hasAltLog;
      $('#scAltLog').value = hasAltLog ? draft.altLogFolderPathPhrase.trim() : globalLogFolder;
      const hasEmail = Boolean(String(draft.emailNotifyAddress || '').trim());
      $('#scSendEmail').checked = hasEmail;
      $('#scEmailAddr').value = hasEmail ? draft.emailNotifyAddress.trim() : '';
      emailNotifyCondition = draft.emailNotifyCondition || 'always';
      $('#scNotesText').value = draftNotes;
      updateMiscGui();
    };

    const unselectFolderPairConfig = (validateParams) => {
      const compCfg = readCompFromDom();
      const syncCfg = readSyncFromDom();
      const filterCfg = readFilterFromDom();
      if (!filterCfg.includeFilter.trim()) filterCfg.includeFilter = '*';

      if (validateParams) {
        if (syncCfg && syncCfg.deletionVariant === 'versioning') {
          if (!syncCfg.versioningFolderPhrase) {
            setActiveTab('sync');
            toast('Please enter a target folder.', 'info');
            $('#scVerFolder').focus();
            return false;
          }
          if (
            syncCfg.versioningStyle !== 'replace' &&
            syncCfg.versionMaxAgeDays > 0 &&
            syncCfg.versionCountMin > 0 &&
            syncCfg.versionCountMax > 0 &&
            syncCfg.versionCountMin >= syncCfg.versionCountMax
          ) {
            setActiveTab('sync');
            toast('Minimum version count must be smaller than maximum count.', 'info');
            $('#scVerMin').focus();
            return false;
          }
        }

        if (selectedPairIdx < 0) {
          if ($('#scOverrideLog').checked && !$('#scAltLog').value.trim()) {
            setActiveTab('sync');
            toast('Please enter a folder path.', 'info');
            $('#scAltLog').focus();
            return false;
          }
          if ($('#scSendEmail').checked && !isValidEmail($('#scEmailAddr').value)) {
            setActiveTab('sync');
            toast('Please enter a valid email address.', 'info');
            $('#scEmailAddr').focus();
            return false;
          }
        }
      }

      if (selectedPairIdx < 0) {
        draft.cmpCfg = compCfg;
        draft.syncCfg = syncCfg;
        draft.globalFilter = filterCfg;
        readMiscFromDom();
      } else {
        allPairs[selectedPairIdx].localCmpCfg = compCfg;
        allPairs[selectedPairIdx].localSyncCfg = syncCfg;
        allPairs[selectedPairIdx].localFilter = filterCfg;
        draftNotes = $('#scNotesText').value.trim();
      }
      return true;
    };

    const finish = (val, h) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('keydown', onKeyDown);
      h.close();
      resolve(val);
    };

    const submitOk = () => {
      if (!unselectFolderPairConfig(true)) return;
      draft.firstPair = allPairs[0];
      draft.additionalPairs = allPairs.slice(1);
      // Do NOT overwrite globalCfg.defaultFilter or globalCfg.notes here;
      // defaultFilter saves ONLY via "Default ▸ -> Save", and notes stay per-session/profile.
      if (typeof onSaveNotes === 'function') onSaveNotes(draftNotes);
      finish(draft, modal);
    };

    // ----- Modal Creation -----
    const modal = openModal({
      title: 'Synchronization Settings',
      icon: initialTab === 'filter' ? 'options_filter.png' : initialTab === 'sync' ? 'options_sync.png' : 'options_compare.png',
      size: 'wide',
      bodyNode: node,
      buttons: [
        {
          id: 'scBtnAddNotes',
          label: 'Add notes',
          className: 'ffs-cfg-notes-btn',
          onClick: () => {
            showNotesPanel = true;
            updateMiscGui();
            $('#scNotesText').focus();
          },
        },
        { label: 'OK', className: 'btn-primary ffs-cfg-ok-btn', onClick: () => submitOk() },
        { label: 'Cancel', onClick: (h) => finish(null, h) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          window.removeEventListener('keydown', onKeyDown);
          resolve(null);
        }
      },
    });
    modal.body.classList.add('flush');

    // Enhance Add notes button with exact notes.png icon & left footer alignment
    const addNotesBtn = modal.footer.querySelector('#scBtnAddNotes');
    if (addNotesBtn) {
      addNotesBtn.innerHTML = `<img src="${iconUrl('notes.png')}" alt="" class="inline-ico"><span>Add notes</span>`;
    }

    // Keyboard shortcuts matching ConfigDialog::onLocalKeyEvent (ignore while nested modal is on top)
    const onKeyDown = (e) => {
      if (modal.card.hidden) return;
      if (e.key === 'F6') { e.preventDefault(); setActiveTab('cmp'); return; }
      if (e.key === 'F7') { e.preventDefault(); setActiveTab('filter'); return; }
      if (e.key === 'F8') { e.preventDefault(); setActiveTab('sync'); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitOk(); }
    };
    window.addEventListener('keydown', onKeyDown);

    // Touch-friendly clickable "Show examples" dialogs (Filter & Versioning)
    $('#scFilterExamples').addEventListener('click', () => {
      openModal({
        title: 'Filter Rules — Examples',
        icon: 'options_filter.png',
        size: 'narrow',
        bodyHtml: `
          <table class="kv-table">
            <tr><td><code>*</code></td><td>Match all files and folders</td></tr>
            <tr><td><code>*.tmp</code></td><td>Match files ending in <code>.tmp</code> anywhere</td></tr>
            <tr><td><code>*/.Trash-*/</code></td><td>Trash folders at root and any subfolder depth</td></tr>
            <tr><td><code>*/thumbs.db</code></td><td><code>thumbs.db</code> at root and any subfolder depth</td></tr>
            <tr><td><code>\\System Volume Information\\</code></td><td>Specific folder anchored at sync root</td></tr>
            <tr><td><code>/build/</code></td><td><code>build</code> folder at sync root only</td></tr>
            <tr><td><code>*.bak</code></td><td>Match files ending in <code>.bak</code> anywhere</td></tr>
          </table>
          <p class="ffs-cfg-desc-text" style="margin:8px 0 0">Note: <code>*.ffs_db</code>, <code>*.ffs_lock</code>, and <code>*.ffs_tmp</code> are always excluded automatically during comparison &amp; sync.</p>`,
        buttons: [{ label: 'Close', className: 'btn-primary' }],
      });
    });
    $('#scVerExamples').addEventListener('click', () => {
      const sep = platform?.isWindows ? '\\' : '/';
      openModal({
        title: 'Versioning — Naming Examples',
        icon: 'delete_versioning.png',
        size: 'narrow',
        bodyHtml: `
          <table class="kv-table">
            <tr><td><strong>Replace</strong></td><td><code>${sep}Folder${sep}File.doc</code><br><span class="ffs-cfg-example">Overwrites the previous archived copy</span></td></tr>
            <tr><td><strong>Time stamp [Folder]</strong></td><td><code>${sep}2026-12-22 143005${sep}Folder${sep}File.doc</code><br><span class="ffs-cfg-example">Groups all versions from one sync run together</span></td></tr>
            <tr><td><strong>Time stamp [File]</strong></td><td><code>${sep}Folder${sep}File 2026-12-22 143005.doc</code><br><span class="ffs-cfg-example">Keeps all versions of a file side by side</span></td></tr>
          </table>`,
        buttons: [{ label: 'Close', className: 'btn-primary' }],
      });
    });

    // ----- Event Wiring -----
    $('#scPairsPanel').hidden = !showMultipleCfgs;
    if (showMultipleCfgs) populatePairsList();

    $('#scPairsList').addEventListener('change', (e) => {
      const next = parseInt(e.target.value, 10);
      if (!unselectFolderPairConfig(true)) {
        e.target.value = String(selectedPairIdx);
        return;
      }
      selectFolderPairConfig(next);
    });

    $('#scPairsList').addEventListener('keydown', (e) => {
      const order = ['cmp', 'filter', 'sync'];
      const cur = order.indexOf(activeTab);
      if (e.key === 'ArrowRight' && cur < 2) { e.preventDefault(); setActiveTab(order[cur + 1]); $('#scPairsList').focus(); }
      if (e.key === 'ArrowLeft' && cur > 0) { e.preventDefault(); setActiveTab(order[cur - 1]); $('#scPairsList').focus(); }
    });

    node.querySelectorAll('.ffs-cfg-tab').forEach((btn) => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
    });

    // Comparison handlers
    $('#scUseLocalCmp').addEventListener('change', () => { updateCompGui(); updateSyncGui(); });
    node.querySelectorAll('[data-cmp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        localCmpVar = btn.dataset.cmp;
        updateCompGui();
        updateSyncGui();
      });
      btn.addEventListener('dblclick', () => {
        localCmpVar = btn.dataset.cmp;
        updateCompGui();
        updateSyncGui();
        submitOk();
      });
    });
    $('#scSymlinksInclude').addEventListener('change', updateCompGui);
    $('#scTimeShift').addEventListener('input', (e) => {
      const cleaned = e.target.value.replace(/[^0-9+\-;,:\s]/g, '');
      if (cleaned !== e.target.value) e.target.value = cleaned;
    });
    $('#scIgnoreErrors').addEventListener('change', updateMiscGui);
    $('#scAutoRetry').addEventListener('change', updateMiscGui);

    // Filter handlers
    ['#scInclude', '#scExclude', '#scTimeUnit', '#scTimeSpan', '#scMinSizeUnit', '#scMinSize', '#scMaxSizeUnit', '#scMaxSize'].forEach((sel) => {
      $(sel).addEventListener('input', updateFilterGui);
      $(sel).addEventListener('change', updateFilterGui);
    });
    $('#scFilterDefault').addEventListener('click', () => writeFilterToDom(defaultFilterOut));
    $('#scFilterClear').addEventListener('click', () => writeFilterToDom(EMPTY_FILTER));
    $('#scFilterDefaultCtx').addEventListener('click', (e) => {
      const activeCfg = readFilterFromDom();
      openContextMenu(e.currentTarget, [
        {
          label: 'Save',
          icon: 'cfg_save.png',
          disabled: filtersEqual(defaultFilterOut, activeCfg),
          onClick: async () => {
            defaultFilterOut = clone(activeCfg);
            updateFilterGui();
            try {
              await api.put('/api/config', { config: { defaultFilter: defaultFilterOut } });
              if (globalCfg) globalCfg.defaultFilter = clone(defaultFilterOut);
              toast('Default filter saved.', 'ok');
            } catch (err) {
              toast(err.message, 'err');
            }
          },
        },
        {
          label: 'Load factory default',
          disabled: filtersEqual(activeCfg, FACTORY_DEFAULT_FILTER),
          onClick: () => writeFilterToDom(FACTORY_DEFAULT_FILTER),
        },
      ]);
    });

    // Sync handlers
    $('#scUseLocalSync').addEventListener('change', updateSyncGui);
    node.querySelectorAll('[data-sync]').forEach((btn) => {
      btn.addEventListener('click', () => {
        directionsCfg = clone(DIR_SETS[btn.dataset.sync] || DIR_SETS.custom);
        updateSyncGui();
      });
      btn.addEventListener('dblclick', () => {
        directionsCfg = clone(DIR_SETS[btn.dataset.sync] || DIR_SETS.custom);
        updateSyncGui();
        submitOk();
      });
    });

    $('#scUseDatabase').addEventListener('change', () => {
      if (directionsCfg.mode === 'diff') {
        directionsCfg = { mode: 'change', dirs: getChangesDirDefault(directionsCfg.dirs) };
      } else {
        directionsCfg = { mode: 'diff', dirs: getDiffDirDefault(directionsCfg.dirs) };
      }
      updateSyncGui();
    });

    const bindDiffBtn = (sel, key, syncRightNewer = false) => {
      $(sel).addEventListener('click', () => {
        if (directionsCfg.mode !== 'diff') return;
        directionsCfg.dirs[key] = toggleSyncDirection(directionsCfg.dirs[key]);
        if (syncRightNewer) directionsCfg.dirs.rightNewer = directionsCfg.dirs.leftNewer;
        updateSyncGui();
      });
    };
    bindDiffBtn('#scDirLeftOnly', 'leftOnly');
    bindDiffBtn('#scDirRightOnly', 'rightOnly');
    bindDiffBtn('#scDirLeftNewer', 'leftNewer');
    bindDiffBtn('#scDirRightNewer', 'rightNewer');
    bindDiffBtn('#scDirDifferent', 'leftNewer', true);

    const bindChangeBtn = (sel, side, key) => {
      $(sel).addEventListener('click', () => {
        if (directionsCfg.mode !== 'change') return;
        directionsCfg.dirs[side][key] = toggleSyncDirection(directionsCfg.dirs[side][key]);
        updateSyncGui();
      });
    };
    bindChangeBtn('#scDirLeftCreate', 'left', 'create');
    bindChangeBtn('#scDirLeftUpdate', 'left', 'update');
    bindChangeBtn('#scDirLeftDelete', 'left', 'delete_');
    bindChangeBtn('#scDirRightCreate', 'right', 'create');
    bindChangeBtn('#scDirRightUpdate', 'right', 'update');
    bindChangeBtn('#scDirRightDelete', 'right', 'delete_');

    node.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deletionVariant = btn.dataset.del;
        updateSyncGui();
      });
    });

    $('#scVerStyle').addEventListener('change', updateSyncGui);
    $('#scChkVerMaxDays').addEventListener('change', updateSyncGui);
    $('#scChkVerMin').addEventListener('change', updateSyncGui);
    $('#scChkVerMax').addEventListener('change', updateSyncGui);

    // Email & Log misc handlers
    $('#scSendEmail').addEventListener('change', (e) => {
      updateMiscGui();
      if (e.target.checked) $('#scEmailAddr').focus();
    });
    node.querySelectorAll('.ffs-cfg-cond-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        emailNotifyCondition = btn.dataset.cond;
        updateMiscGui();
      });
    });
    $('#scOverrideLog').addEventListener('change', updateMiscGui);
    $('#scShowLogFolder').addEventListener('click', async () => {
      const target = ($('#scOverrideLog').checked ? $('#scAltLog').value.trim() : '') || globalLogFolder;
      if (!target) return toast('No log folder configured.', 'info');
      if (isCloudSpec(target)) return toast(`Cloud log folder: ${target}`, 'info');
      try {
        await api.post('/api/fs/open', { path: target });
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    const pickLocalOrCloud = async (inputEl, isCloud) => {
      if (isCloud) {
        const res = await openCloudSetupDialog({
          initialSpec: isCloudSpec(inputEl.value) ? inputEl.value : '',
          title: 'Access Online Storage',
          parallelOps: draft.rcloneTransfers || 1,
        });
        if (res?.spec) inputEl.value = res.spec;
        return;
      }
      if (platform?.isWindows) {
        const res = await api.post('/api/fs/pick', {
          title: 'Select Folder',
          initialPath: isCloudSpec(inputEl.value) ? '' : inputEl.value,
        }).catch(() => null);
        if (res?.supported && !res.cancelled && res.path) { inputEl.value = res.path; return; }
        if (res?.supported && res.cancelled && !res.error) return;
      }
      const picked = await openLocalFolderBrowser({ initialPath: isCloudSpec(inputEl.value) ? '' : inputEl.value });
      if (picked) inputEl.value = picked;
    };

    $('#scVerBrowse').addEventListener('click', () => pickLocalOrCloud($('#scVerFolder'), false));
    $('#scVerCloud').addEventListener('click', () => pickLocalOrCloud($('#scVerFolder'), true));
    $('#scLogBrowse').addEventListener('click', () => pickLocalOrCloud($('#scAltLog'), false));
    $('#scLogCloud').addEventListener('click', () => pickLocalOrCloud($('#scAltLog'), true));

    // Initial render
    selectFolderPairConfig(selectedPairIdx);
    setActiveTab(activeTab);
    return modal;
  });
}
