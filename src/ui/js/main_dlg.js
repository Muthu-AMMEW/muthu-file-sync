// PearlFileSync — Main Window Controller
// Mirrors FreeFileSync/Source/ui/main_dlg.cpp
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).

import {
  api,
  closeContextMenu,
  closeTopModal,
  confirmDialog,
  escapeHtml,
  formatBytes,
  iconUrl,
  isCloudSpec,
  isModalOpen,
  openContextMenu,
  openModal,
  playSound,
  promptDialog,
  syncViewportHeight,
  toast,
} from './shared.js';
import { FolderSelector } from './folder_selector.js';
import { CfgGrid } from './cfg_grid.js';
import { TreeGrid } from './tree_grid.js';
import { FileGrid } from './file_grid.js';
import { ProgressIndicator } from './progress_indicator.js';
import { openLogViewer } from './log_panel.js';
import { openCloudSetupDialog } from './cloud_setup.js';
import { openSyncConfigDialog } from './sync_cfg.js';
import { openOptionsDialog } from './options_dlg.js';
// [PFS-EXT:START ext-imports] Strictly isolated rclone & SMTP popup modules — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
import {
  openRcloneSettingsDialog,
  openCloudQuotaDialog,
  openStorageDiagnostics,
  openRcloneInfo,
  openResetGlobalConfigDialog,
  maybeShowEnvSetupHelper,
} from './extensions_rclone.js';
import { openSmtpSettingsDialog } from './extensions_smtp.js';
// [PFS-EXT:END ext-imports]

const DEFAULT_VIEW_FILTER = {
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
};

const ACTION_VIEW_BUTTONS = [
  { key: 'excluded',    icon: 'cat_excluded.png',         label: 'Excluded items' },
  { key: 'deleteLeft',  icon: 'so_delete_left_sicon.png', label: 'Delete left' },
  { key: 'updateLeft',  icon: 'so_update_left_sicon.png', label: 'Update left' },
  { key: 'createLeft',  icon: 'so_create_left_sicon.png', label: 'Create left' },
  { key: 'equal',       icon: 'cat_equal_sicon.png',      label: 'Equal' },
  { key: 'doNothing',   icon: 'so_none_sicon.png',        label: 'Do nothing' },
  { key: 'conflict',    icon: 'cat_conflict_small.png',   label: 'Conflicts' },
  { key: 'createRight', icon: 'so_create_right_sicon.png',label: 'Create right' },
  { key: 'updateRight', icon: 'so_update_right_sicon.png',label: 'Update right' },
  { key: 'deleteRight', icon: 'so_delete_right_sicon.png',label: 'Delete right' },
];

const DIFF_VIEW_BUTTONS = [
  { key: 'excluded',   icon: 'cat_excluded.png',       label: 'Excluded items' },
  { key: 'leftOnly',   icon: 'cat_left_only_sicon.png',label: 'Left only' },
  { key: 'leftNewer',  icon: 'cat_left_newer_sicon.png',label: 'Left newer' },
  { key: 'equal',      icon: 'cat_equal_sicon.png',    label: 'Equal' },
  { key: 'different',  icon: 'cat_different_sicon.png',label: 'Different content' },
  { key: 'conflict',   icon: 'cat_conflict_small.png', label: 'Conflicts' },
  { key: 'rightNewer', icon: 'cat_right_newer_sicon.png',label: 'Right newer' },
  { key: 'rightOnly',  icon: 'cat_right_only_sicon.png',label: 'Right only' },
];

const FACTORY_DEFAULT_EXCLUDES = [
  '\\System Volume Information\\',
  '\\$Recycle.Bin\\',
  '\\RECYCLE?\\',
  '\\Recovery\\',
  '*\\thumbs.db',
  '*/.Trash-*/',
  '*/.recycle/',
].join('\n');

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function buildCleanMainConfig(defaultFilter = null) {
  const filterSrc = defaultFilter && typeof defaultFilter === 'object'
    ? deepClone(defaultFilter)
    : {
        includeFilter: '*',
        excludeFilter: FACTORY_DEFAULT_EXCLUDES,
        timeSpan: 0,
        unitTimeSpan: 'none',
        sizeMin: 0,
        unitSizeMin: 'none',
        sizeMax: 0,
        unitSizeMax: 'none',
      };
  return {
    cmpCfg: { compareVar: 'timeSize', handleSymlinks: 'exclude', ignoreTimeShiftMinutes: [] },
    syncCfg: {
      directionCfg: {
        mode: 'change',
        dirs: {
          left: { create: 'right', update: 'right', delete_: 'right' },
          right: { create: 'left', update: 'left', delete_: 'left' },
        },
      },
      deletionVariant: 'recycler',
      versioningFolderPhrase: '',
      versioningStyle: 'replace',
      versionMaxAgeDays: 0,
      versionCountMin: 0,
      versionCountMax: 0,
    },
    globalFilter: filterSrc,
    firstPair: {
      folderPathPhraseLeft: '',
      folderPathPhraseRight: '',
      localCmpCfg: null,
      localSyncCfg: null,
      localFilter: { includeFilter: '*', excludeFilter: '', timeSpan: 0, unitTimeSpan: 'none', sizeMin: 0, unitSizeMin: 'none', sizeMax: 0, unitSizeMax: 'none' },
    },
    additionalPairs: [],
    deviceParallelOps: {},
    ignoreErrors: false,
    autoRetryCount: 0,
    autoRetryDelaySec: 5,
    postSyncCommand: '',
    postSyncCondition: 'completion',
    altLogFolderPathPhrase: '',
    emailNotifyAddress: '',
    emailNotifyCondition: 'always',
    rcloneMaxDelete: 50,
    rcloneMaxDeleteMode: 'count',
    rcloneModifyWindowSec: 1,
    rcloneTransfers: 1,
    rcloneCheckers: 1,
    rcloneExtraArgs: '',
  };
}

class MainDialog {
  constructor() {
    this.platform = {};
    this.version = {};
    this.globalCfg = null;
    this.mainCfg = null;
    this.profiles = [];
    this.activeNotes = '';
    this.activeProfileName = '';
    this.activeProfileId = '';
    this.rows = [];
    this.viewMode = 'action';
    this.viewFilter = { ...DEFAULT_VIEW_FILTER };
    this.busy = false;
    this.progress = new ProgressIndicator();
    this.saveTimer = null;
    this.showConfig = true;
    this.showOverview = true;
    this.isDirty = false;
    this._loadPanelVisibility();
  }

  _loadPanelVisibility() {
    try {
      const saved = JSON.parse(localStorage.getItem('pfs_panel_visibility') || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.showConfig === 'boolean') this.showConfig = saved.showConfig;
        if (typeof saved.showOverview === 'boolean') this.showOverview = saved.showOverview;
      }
    } catch {
      // ignore storage errors
    }
  }

  _savePanelVisibility() {
    try {
      localStorage.setItem('pfs_panel_visibility', JSON.stringify({
        showConfig: this.showConfig,
        showOverview: this.showOverview,
      }));
    } catch {
      // ignore storage errors
    }
  }

  applySidebarVisibility() {
    const sidebar = document.getElementById('sidebar');
    const vSplit = document.getElementById('mainVSplitter');
    const hSplit = document.getElementById('sidebarHSplitter');
    const cfgPanel = document.getElementById('panelConfig');
    const ovPanel = document.getElementById('panelOverview');
    const restoreBtn = document.getElementById('btnRestoreSidebar');
    const cfgLbl = document.getElementById('menuShowConfigLabel');
    const ovLbl = document.getElementById('menuShowOverviewLabel');

    const isMobile = window.innerWidth <= 960;
    const anyVisible = this.showConfig || this.showOverview;

    if (cfgPanel) {
      cfgPanel.hidden = !this.showConfig;
      cfgPanel.classList.toggle('expand-solo', this.showConfig && !this.showOverview);
    }
    if (ovPanel) {
      ovPanel.hidden = !this.showOverview;
    }
    if (hSplit) {
      hSplit.hidden = !(this.showConfig && this.showOverview);
    }
    if (sidebar) {
      sidebar.classList.toggle('collapsed', !anyVisible && !isMobile);
    }
    if (vSplit) {
      vSplit.classList.toggle('hidden', !anyVisible || isMobile);
    }
    if (restoreBtn) {
      restoreBtn.hidden = anyVisible || isMobile;
    }
    if (cfgLbl) {
      cfgLbl.textContent = this.showConfig ? 'Hide Configuration' : 'Show Configuration';
    }
    if (ovLbl) {
      ovLbl.textContent = this.showOverview ? 'Hide Overview' : 'Show Overview';
    }
  }

  async init() {
    syncViewportHeight();

    this.folderSelector = new FolderSelector(document.getElementById('folderPairsList'), {
      onChangePath: (idx, side, val) => this.onPairPathChange(idx, side, val),
      onAddPair: (idx) => this.addFolderPair(idx),
      onRemovePair: (idx) => this.removeFolderPair(idx),
      onSwapPair: (idx) => this.swapFolderPair(idx),
      onOpenCloud: (idx, side, currentVal) => this.openCloudSetupPlaceholder(idx, side, currentVal),
      onLocalSettings: (idx, tab) => this.openSettingsPlaceholder(tab, idx),
    });

    this.cfgGrid = new CfgGrid(document.getElementById('cfgTableBody'), {
      onLoadProfile: (p) => this.loadProfile(p.id),
      onShowLogs: () => this.openLogs(),
      onDeleteProfile: (p) => this.deleteProfile(p),
    });

    this.treeGrid = new TreeGrid(
      document.getElementById('overviewTable'),
      document.getElementById('overviewTableBody'),
      document.getElementById('btnOverviewReset'),
      {
        onSelectNode: (_node, ids, leadId) => {
          this.fileGrid.navigateToRows(ids, leadId);
        },
        onClearSelection: () => {
          this.fileGrid.clearNavMarker();
        },
        onSetDirection: (targetRows, dir) => this.setDirectionForRows(targetRows, dir),
        onAddFilterPhrase: (phrase, include) => this.addRawFilterPhrase(phrase, include),
        onSetTempIncluded: (targetRows, included) => this.setTempIncludedForRows(targetRows, included),
        onSyncSelection: (subset) => this.runSync(subset),
        onPrefsChange: (prefs) => this.saveOverviewPrefs(prefs),
      }
    );

    this.fileGrid = new FileGrid(
      {
        header: document.getElementById('fileGridHeader'),
        scroll: document.getElementById('fileGridScroll'),
        tbody: document.getElementById('fileGridBody'),
        summaryLeft: document.getElementById('gridSummaryLeft'),
        summaryRight: document.getElementById('gridSummaryRight'),
        searchCount: document.getElementById('searchCount'),
      },
      {
        onRowChanged: () => {
          this.refreshDerivedStats();
          this._refreshOverview();
        },
        onFilterPhrase: (relPath, include) => this.addFilterPhrase(relPath, include),
        onSyncSelection: (subset) => this.runSync(subset),
        getExternalApps: () => this.globalCfg?.externalApps || [],
        onRunExternalApp: (appIndex, row, side) => this.runExternalApp(appIndex, row, side),
        onSetViewMode: (mode) => {
          this.viewMode = mode;
          this.fileGrid.setViewMode(mode);
          this._updateViewModeIcon();
          this.refreshDerivedStats();
          this._refreshOverview();
        },
      }
    );

    this._bindMenuBar();
    this._bindToolbar();
    this._bindCfgButtons();
    this._bindSearchBar();
    this._bindFooter();
    this._bindSplitters();
    this._bindMobileDrawer();
    this._bindKeyboard();
    this.applySidebarVisibility();

    await this.bootstrap();
  }

  async bootstrap() {
    try {
      const data = await api.get('/api/bootstrap');
      this.platform = data.platform || {};
      this.version = data.version || {};
      this.globalCfg = data.config;
      // Always start clean on "Untitled" with defaultFilter (do NOT leak unsaved activeConfig or stale lastSelectedFile)
      this.mainCfg = buildCleanMainConfig(data.config?.defaultFilter);
      this.profiles = data.profiles || [];
      this.activeNotes = '';
      this.activeProfileId = '';
      this.activeProfileName = '';
      this.isDirty = false;
      this.rows = [];
      this.viewMode = data.config?.mainDlg?.gridViewType || 'action';
      this.viewFilter = { ...DEFAULT_VIEW_FILTER, ...(data.config?.mainDlg?.viewFilterDefault || {}) };

      this.folderSelector.setPlatform(this.platform);
      this.cfgGrid.setSyncOverdueDays(data.config?.mainDlg?.config?.syncOverdueDays ?? 7);
      this.folderSelector.setHistory(
        data.config?.mainDlg?.folderHistoryLeft || [],
        data.config?.mainDlg?.folderHistoryRight || []
      );
      if (data.config?.mainDlg?.overview) {
        this.treeGrid.applyPrefs(data.config.mainDlg.overview);
      }
      this.applyTheme(this.globalCfg.appColorTheme || 'System');
      this.folderSelector.render(this.mainCfg);
      this.cfgGrid.setProfiles(this.profiles, '');
      this.fileGrid.setViewMode(this.viewMode);
      this.fileGrid.setViewFilter(this.viewFilter);
      this.fileGrid.setData([], this._getActivePairs());
      this._refreshOverview();
      this._updateSideHeaders();
      this._updateViewModeIcon();
      this._updateVariantLabels();
      this.refreshDerivedStats();
      this._updateJobBadge();
      // [PFS-EXT:START env-setup-check] Guided missing rclone / Android Internal Storage helper popup
      maybeShowEnvSetupHelper({ rclone: data.rclone, platform: this.platform });
      // [PFS-EXT:END env-setup-check]
    } catch (err) {
      toast(`Failed to initialize: ${err.message}`, 'err', 6000);
    }
  }

  // -------------------------------------------------------------------------
  // Theme handling (System / Light / Dark)
  // -------------------------------------------------------------------------
  applyTheme(themeName = 'System') {
    let effective = 'light';
    if (themeName === 'Dark') effective = 'dark';
    else if (themeName === 'Light') effective = 'light';
    else effective = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

    document.documentElement.setAttribute('data-theme', effective);
    const chipIcon = document.getElementById('themeChipIcon');
    const menuLabel = document.getElementById('menuThemeLabel');
    if (chipIcon) {
      chipIcon.src = iconUrl(effective === 'dark' ? 'theme-dark.png' : 'theme-light.png');
    }
    if (menuLabel) {
      menuLabel.textContent = effective === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme';
    }
  }

  async toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'Light' : 'Dark';
    this.globalCfg.appColorTheme = next;
    this.applyTheme(next);
    await api.put('/api/config', { config: { appColorTheme: next } }).catch(() => {});
  }

  // -------------------------------------------------------------------------
  // Menu Bar
  // -------------------------------------------------------------------------
  _bindMenuBar() {
    const menubar = document.getElementById('menubar');
    const roots = Array.from(menubar.querySelectorAll('.menu-root'));

    const closeAllMenus = () => roots.forEach((r) => r.classList.remove('open'));

    roots.forEach((root) => {
      const trigger = root.querySelector('.menu-trigger');
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = root.classList.contains('open');
        closeAllMenus();
        if (!wasOpen) root.classList.add('open');
      });
      trigger.addEventListener('mouseenter', () => {
        if (roots.some((r) => r.classList.contains('open'))) {
          closeAllMenus();
          root.classList.add('open');
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (!menubar.contains(e.target)) closeAllMenus();
    });

    menubar.querySelectorAll('.menu-item[data-action]').forEach((item) => {
      item.addEventListener('click', () => {
        const act = item.dataset.action;
        closeAllMenus();
        this.dispatchAction(act);
      });
    });
  }

  dispatchAction(act) {
    switch (act) {
      case 'cfg-new': this.newConfig(); break;
      case 'cfg-open': this.toggleMobileSidebar(true); toast('Select a profile from the Configuration list.', 'info'); break;
      case 'cfg-save': this.saveConfig(false); break;
      case 'cfg-save-as': this.saveConfig(true); break;
      case 'cfg-save-batch': this.saveConfig(true, true); break;
      case 'file-exit': toast('Close the browser tab/window or press Ctrl+C in terminal to stop server.', 'info'); break;
      case 'toggle-log': this.openLogs(); break;
      case 'compare': this.runCompare(); break;
      case 'cfg-cmp': this.openSettingsPlaceholder('cmp'); break;
      case 'cfg-filter': this.openSettingsPlaceholder('filter'); break;
      case 'cfg-sync': this.openSettingsPlaceholder('sync'); break;
      case 'sync': this.runSync(); break;
      case 'options': this.openOptionsPlaceholder(); break;
      case 'find': this.toggleSearchBar(true); break;
      case 'export-csv': this.exportCsv(); break;
      case 'toggle-theme': this.toggleTheme(); break;
      case 'toggle-config':
        this.showConfig = !this.showConfig;
        this._savePanelVisibility();
        this.applySidebarVisibility();
        break;
      case 'toggle-overview':
        this.showOverview = !this.showOverview;
        this._savePanelVisibility();
        this.applySidebarVisibility();
        break;
      case 'reset-layout': this.resetLayout(); break;
      case 'help': this.openHelpModal(); break;
      case 'about': this.openAboutModal(); break;
      // [PFS-EXT:START rclone-menu-actions] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
      case 'rclone-settings':
        openRcloneSettingsDialog(this.mainCfg, {
          onSave: (cfg) => {
            this.mainCfg = cfg;
            this.isDirty = true;
          },
        });
        break;
      case 'ext-smtp':
        openSmtpSettingsDialog(this.globalCfg);
        break;
      case 'rclone-resync': this.runRcloneResync(); break;
      case 'rclone-quota': openCloudQuotaDialog(); break;
      case 'rclone-storage-diag': openStorageDiagnostics(); break;
      case 'rclone-info': openRcloneInfo(this.platform); break;
      case 'rclone-reset-config':
        openResetGlobalConfigDialog({ onReset: (res) => this._applyResetGlobalConfig(res) });
        break;
      // [PFS-EXT:END rclone-menu-actions]
    }
  }

  // -------------------------------------------------------------------------
  // Top Toolbar & Split Context Menus
  // -------------------------------------------------------------------------
  _bindToolbar() {
    document.getElementById('btnThemeToggle').addEventListener('click', () => this.toggleTheme());
    document.getElementById('btnCompare').addEventListener('click', () => this.runCompare());
    document.getElementById('btnSync').addEventListener('click', () => this.runSync());

    document.getElementById('btnCmpSettings').addEventListener('click', () => this.openSettingsPlaceholder('cmp'));
    document.getElementById('btnFilterSettings').addEventListener('click', () => this.openSettingsPlaceholder('filter'));
    document.getElementById('btnSyncSettings').addEventListener('click', () => this.openSettingsPlaceholder('sync'));

    // Exact MainDialog::onCompSettingsContext entries
    document.getElementById('btnCmpContext').addEventListener('click', (e) => {
      const cur = this.mainCfg?.cmpCfg?.compareVar || 'timeSize';
      openContextMenu(e.currentTarget, [
        { label: 'File time and size', icon: 'cmp_time.png', active: cur === 'timeSize', onClick: () => this.setCompareVariant('timeSize') },
        { label: 'File content', icon: 'cmp_content.png', active: cur === 'content', onClick: () => this.setCompareVariant('content') },
        { label: 'File size', icon: 'cmp_size.png', active: cur === 'size', onClick: () => this.setCompareVariant('size') },
      ]);
    });

    // Exact MainDialog::onGlobalFilterContext entries: Copy, Paste, sep, Cut
    document.getElementById('btnFilterContext').addEventListener('click', async (e) => {
      const anchor = e.currentTarget;
      const gf = this.mainCfg?.globalFilter || {};
      const hasFilter = Boolean((gf.includeFilter && gf.includeFilter !== '*') || gf.excludeFilter || gf.unitTimeSpan !== 'none' || gf.unitSizeMin !== 'none' || gf.unitSizeMax !== 'none');
      let clipObj = null;
      try {
        const txt = await navigator.clipboard.readText();
        const parsed = JSON.parse(txt);
        if (parsed && typeof parsed === 'object' && ('includeFilter' in parsed || 'excludeFilter' in parsed)) clipObj = parsed;
      } catch {
        // clipboard unavailable or non-JSON
      }
      openContextMenu(anchor, [
        {
          label: 'Copy',
          icon: 'item_copy_sicon.png',
          disabled: !hasFilter,
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(JSON.stringify(this.mainCfg.globalFilter));
              toast('Copied filter settings to clipboard.', 'info');
            } catch {
              toast('Clipboard write unavailable.', 'warn');
            }
          },
        },
        {
          label: 'Paste',
          icon: 'item_paste_sicon.png',
          disabled: !clipObj,
          onClick: () => {
            this.mainCfg.globalFilter = { ...this.mainCfg.globalFilter, ...clipObj };
            this.isDirty = true;
            this.persistActiveConfig();
            toast('Pasted filter settings.', 'ok');
          },
        },
        { separator: true },
        {
          label: 'Cut',
          icon: 'item_cut_sicon.png',
          disabled: !hasFilter,
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(JSON.stringify(this.mainCfg.globalFilter));
            } catch { /* ignore */ }
            this.mainCfg.globalFilter = { includeFilter: '*', excludeFilter: '', timeSpan: 0, unitTimeSpan: 'none', sizeMin: 0, unitSizeMin: 'none', sizeMax: 0, unitSizeMax: 'none' };
            this.isDirty = true;
            this.persistActiveConfig();
            toast('Cut global filter settings.', 'info');
          },
        },
      ]);
    });

    // Exact MainDialog::onSyncSettingsContext entries: Two way, Mirror, Update
    document.getElementById('btnSyncContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Two way', icon: 'sync_twoway.png', onClick: () => this.setSyncVariant('twoWay') },
        { label: 'Mirror', icon: 'sync_mirror.png', onClick: () => this.setSyncVariant('mirror') },
        { label: 'Update', icon: 'sync_update.png', onClick: () => this.setSyncVariant('update') },
      ]);
    });
  }

  _updateVariantLabels() {
    const cmpLbl = document.getElementById('compareVariantLbl');
    if (cmpLbl) {
      const v = this.mainCfg?.cmpCfg?.compareVar || 'timeSize';
      cmpLbl.textContent = v === 'content' ? 'File content' : v === 'size' ? 'File size' : 'Time and size';
    }
    const syncLbl = document.getElementById('syncVariantLbl');
    if (syncLbl) {
      const dcfg = this.mainCfg?.syncCfg?.directionCfg;
      if (!dcfg) syncLbl.textContent = 'Two way';
      else if (dcfg.mode === 'diff') {
        const d = dcfg.dirs || {};
        if (d.leftOnly === 'right' && d.rightOnly === 'right' && d.leftNewer === 'right' && d.rightNewer === 'right') {
          syncLbl.textContent = 'Mirror →';
        } else if (d.leftOnly === 'right' && d.rightOnly === 'none' && d.leftNewer === 'right' && d.rightNewer === 'none') {
          syncLbl.textContent = 'Update >';
        } else {
          syncLbl.textContent = 'Custom';
        }
      } else {
        const l = dcfg.dirs?.left || {};
        const r = dcfg.dirs?.right || {};
        if (l.create === 'right' && l.update === 'right' && l.delete_ === 'right' && r.create === 'left' && r.update === 'left' && r.delete_ === 'left') {
          syncLbl.textContent = 'Two way';
        } else if (l.create === 'right' && l.update === 'right' && l.delete_ === 'none' && r.create === 'none' && r.update === 'none' && r.delete_ === 'none') {
          syncLbl.textContent = 'Update >';
        } else if (l.create === 'right' && l.update === 'right' && l.delete_ === 'right' && r.create === 'right' && r.update === 'right' && r.delete_ === 'right') {
          syncLbl.textContent = 'Mirror →';
        } else {
          syncLbl.textContent = 'Custom';
        }
      }
    }
  }

  _getActivePairs() {
    if (!this.mainCfg) return [];
    return [this.mainCfg.firstPair, ...(this.mainCfg.additionalPairs || [])].filter(Boolean);
  }

  _refreshOverview() {
    this.treeGrid.updateFromRows(
      this.rows,
      this._getActivePairs(),
      (row) => this.fileGrid.matchesViewFilter(row)
    );
  }

  async saveOverviewPrefs(prefs) {
    if (!this.globalCfg) return;
    this.globalCfg.mainDlg = this.globalCfg.mainDlg || {};
    this.globalCfg.mainDlg.overview = { ...(this.globalCfg.mainDlg.overview || {}), ...prefs };
    try {
      await api.put('/api/config', { config: { mainDlg: { overview: this.globalCfg.mainDlg.overview } } });
    } catch {
      // non-fatal preference save
    }
  }

  setDirectionForRows(targetRows = [], dir = 'none') {
    for (const row of targetRows) {
      if (row.action === 'SO_EQUAL') continue;
      if (dir === 'right') {
        row.action = row.left ? (row.right ? 'SO_OVERWRITE_RIGHT' : 'SO_CREATE_RIGHT') : 'SO_DELETE_RIGHT';
      } else if (dir === 'left') {
        row.action = row.right ? (row.left ? 'SO_OVERWRITE_LEFT' : 'SO_CREATE_LEFT') : 'SO_DELETE_LEFT';
      } else {
        row.action = 'SO_DO_NOTHING';
      }
      row.excluded = false;
      row.selected = row.action !== 'SO_DO_NOTHING' && row.action !== 'SO_EQUAL' && row.action !== 'SO_UNRESOLVED_CONFLICT';
    }
    this.fileGrid.render();
    this.refreshDerivedStats();
    this._refreshOverview();
  }

  setTempIncludedForRows(targetRows = [], included = true) {
    for (const row of targetRows) {
      if (row.action === 'SO_EQUAL' || row.action === 'SO_DO_NOTHING') continue;
      row.selected = Boolean(included);
    }
    this.fileGrid.render();
    this.refreshDerivedStats();
    this._refreshOverview();
  }

  addRawFilterPhrase(rawPhrase, include) {
    const phrase = String(rawPhrase || '').trim();
    if (!phrase) return;
    const key = include ? 'includeFilter' : 'excludeFilter';
    const cur = String(this.mainCfg.globalFilter[key] || '').trim();
    this.mainCfg.globalFilter[key] = cur && cur !== '*' ? `${cur}\n${phrase}` : phrase;
    this.isDirty = true;
    this.persistActiveConfig();
    toast(`${include ? 'Included' : 'Excluded'}: ${phrase.replace(/\n/g, ', ')}`, 'info');
  }

  addFilterPhrase(relPath, include) {
    this.addRawFilterPhrase(`/${String(relPath || '').replace(/\\/g, '/')}`, include);
  }

  async runExternalApp(appIndex, row, side) {
    const pairs = [this.mainCfg?.firstPair, ...(this.mainCfg?.additionalPairs || [])];
    const pair = pairs[row.pairIndex];
    if (!pair) return toast('Folder pair not found for this item.', 'err');
    const rootSpec = String(side === 'right' ? pair.folderPathPhraseRight : pair.folderPathPhraseLeft || '').trim();
    if (!rootSpec) return toast('Target folder path is empty.', 'err');
    const rel = String(row.relPath || '').replace(/^[/\\]+/, '');
    const itemPath = isCloudSpec(rootSpec)
      ? `${rootSpec.replace(/\/+$/, '')}${rootSpec.endsWith(':') ? '' : '/'}${rel.replace(/\\/g, '/')}`
      : `${rootSpec.replace(/[/\\]+$/, '')}${this.platform?.isWindows ? '\\' : '/'}${this.platform?.isWindows ? rel.replace(/\//g, '\\') : rel.replace(/\\/g, '/')}`;
    try {
      await api.post('/api/fs/external-app', { appIndex, itemPath, side });
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  setCompareVariant(compareVar) {
    this.mainCfg.cmpCfg.compareVar = compareVar;
    this.isDirty = true;
    this._updateVariantLabels();
    this.persistActiveConfig();
  }

  setSyncVariant(variant) {
    const dirSets = {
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
    };
    this.mainCfg.syncCfg.directionCfg = dirSets[variant] || dirSets.twoWay;
    this.isDirty = true;
    this._updateVariantLabels();
    this.persistActiveConfig();
  }

  // -------------------------------------------------------------------------
  // Confirmation / Warning dialog helper honoring Options -> confirmDlgs/warnDlgs
  // -------------------------------------------------------------------------
  _confirmWithSuppress(group, key, { title, message, okLabel = 'Continue', cancelLabel = 'Cancel', danger = false }) {
    if (this.globalCfg?.[group]?.[key] === false) return Promise.resolve(true);
    return new Promise((resolve) => {
      let settled = false;
      const node = document.createElement('div');
      node.innerHTML = `
        <p style="margin:0 0 10px;line-height:1.45">${escapeHtml(message)}</p>
        <label class="ffs-cs-chk"><input type="checkbox" id="cwDontShowAgain"> Don't show this dialog again</label>
      `;
      const finish = async (val, h) => {
        if (settled) return;
        settled = true;
        if (val && node.querySelector('#cwDontShowAgain').checked) {
          this.globalCfg[group] = this.globalCfg[group] || {};
          this.globalCfg[group][key] = false;
          await api.put('/api/config', { config: { [group]: { [key]: false } } }).catch(() => {});
        }
        h.close();
        resolve(val);
      };
      openModal({
        title,
        icon: danger ? 'msg_warning.png' : 'msg_info.png',
        size: 'narrow',
        bodyNode: node,
        buttons: [
          { label: cancelLabel, onClick: (h) => finish(false, h) },
          { label: okLabel, className: danger ? 'btn-danger' : 'btn-primary', onClick: (h) => finish(true, h) },
        ],
        onClose: () => { if (!settled) { settled = true; resolve(false); } },
      });
    });
  }

  _normLocalPath(p) {
    let s = String(p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
    if (this.platform?.isWindows) s = s.toLowerCase();
    return s;
  }

  _pathsOverlap(a, b) {
    if (!a || !b || isCloudSpec(a) || isCloudSpec(b)) return false;
    const na = this._normLocalPath(a);
    const nb = this._normLocalPath(b);
    if (!na || !nb) return false;
    return na === nb || na.startsWith(`${nb}/`) || nb.startsWith(`${na}/`);
  }

  _isSubPath(child, parent) {
    if (!child || !parent || isCloudSpec(child) || isCloudSpec(parent)) return false;
    const nc = this._normLocalPath(child);
    const np = this._normLocalPath(parent);
    if (!nc || !np) return false;
    return nc === np || nc.startsWith(`${np}/`);
  }

  async _checkPreCompareWarnings() {
    const pairs = this._getActivePairs().filter((p) => p.folderPathPhraseLeft?.trim() && p.folderPathPhraseRight?.trim());
    if (this.globalCfg?.warnDlgs?.warnFolderNotExisting !== false) {
      const missing = [];
      for (const p of pairs) {
        for (const side of ['folderPathPhraseLeft', 'folderPathPhraseRight']) {
          const val = p[side].trim();
          if (isCloudSpec(val)) continue;
          const st = await api.get(`/api/fs/stat?path=${encodeURIComponent(val)}`).catch(() => null);
          if (st && st.stat && !st.stat.exists) missing.push(val);
        }
      }
      if (missing.length) {
        const ok = await this._confirmWithSuppress('warnDlgs', 'warnFolderNotExisting', {
          title: 'Warning — Folder Does Not Exist',
          message: `The following folder(s) do not exist yet:\n${missing.join('\n')}\nContinue anyway?`,
          okLabel: 'Ignore',
          danger: true,
        });
        if (!ok) return false;
      }
    }

    if (this.globalCfg?.warnDlgs?.warnDependentBaseFolders !== false) {
      for (const p of pairs) {
        if (this._pathsOverlap(p.folderPathPhraseLeft, p.folderPathPhraseRight)) {
          const ok = await this._confirmWithSuppress('warnDlgs', 'warnDependentBaseFolders', {
            title: 'Warning — Overlapping Folders',
            message: `Left and Right folders overlap:\n${p.folderPathPhraseLeft}\n${p.folderPathPhraseRight}\nThis can cause recursive copying. Continue?`,
            okLabel: 'Ignore',
            danger: true,
          });
          if (!ok) return false;
          break;
        }
      }
    }
    return true;
  }

  async _checkPreSyncWarnings(targetRows) {
    const pairs = this._getActivePairs().filter((p) => p.folderPathPhraseLeft?.trim() && p.folderPathPhraseRight?.trim());
    if (this.globalCfg?.warnDlgs?.warnVersioningFolderPartOfSync !== false) {
      for (const p of pairs) {
        const sc = p.localSyncCfg || this.mainCfg.syncCfg || {};
        if (sc.deletionVariant === 'versioning' && sc.versioningFolderPhrase?.trim()) {
          const vf = sc.versioningFolderPhrase.trim();
          if (this._isSubPath(vf, p.folderPathPhraseLeft) || this._isSubPath(vf, p.folderPathPhraseRight)) {
            const ok = await this._confirmWithSuppress('warnDlgs', 'warnVersioningFolderPartOfSync', {
              title: 'Warning — Versioning Folder Inside Sync Pair',
              message: `The versioning folder "${vf}" is located inside a synchronized folder. Continue anyway?`,
              okLabel: 'Ignore',
              danger: true,
            });
            if (!ok) return false;
            break;
          }
        }
      }
    }

    const conflicts = targetRows.filter((r) => r.cmpResult === 'FILE_CONFLICT' || r.action === 'SO_UNRESOLVED_CONFLICT').length;
    if (conflicts > 0 && this.globalCfg?.warnDlgs?.warnUnresolvedConflicts !== false) {
      const ok = await this._confirmWithSuppress('warnDlgs', 'warnUnresolvedConflicts', {
        title: 'Warning — Unresolved Conflicts',
        message: `${conflicts} unresolved conflict(s) were found and will be skipped during synchronization. Continue?`,
        okLabel: 'Ignore',
        danger: true,
      });
      if (!ok) return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Folder Pairs Management
  // -------------------------------------------------------------------------
  onPairPathChange(idx, side, value) {
    const target = idx === 0 ? this.mainCfg.firstPair : this.mainCfg.additionalPairs[idx - 1];
    if (!target) return;
    if (side === 'left') target.folderPathPhraseLeft = value;
    else target.folderPathPhraseRight = value;
    this.isDirty = true;
    this._updateSideHeaders();
    this._schedulePersistConfig();
  }

  addFolderPair(afterIdx) {
    const empty = {
      folderPathPhraseLeft: '',
      folderPathPhraseRight: '',
      localCmpCfg: null,
      localSyncCfg: null,
      localFilter: { includeFilter: '*', excludeFilter: '', timeSpan: 0, unitTimeSpan: 'none', sizeMin: 0, unitSizeMin: 'none', sizeMax: 0, unitSizeMax: 'none' },
    };
    this.mainCfg.additionalPairs = this.mainCfg.additionalPairs || [];
    this.mainCfg.additionalPairs.splice(afterIdx, 0, empty);
    this.isDirty = true;
    this.folderSelector.render(this.mainCfg);
    this.persistActiveConfig();
  }

  removeFolderPair(idx) {
    if (idx === 0) {
      if (!this.mainCfg.additionalPairs?.length) return;
      this.mainCfg.firstPair = this.mainCfg.additionalPairs.shift();
    } else {
      this.mainCfg.additionalPairs.splice(idx - 1, 1);
    }
    this.isDirty = true;
    this.folderSelector.render(this.mainCfg);
    this._updateSideHeaders();
    this.persistActiveConfig();
  }

  async swapFolderPair(idx) {
    const target = idx === 0 ? this.mainCfg.firstPair : this.mainCfg.additionalPairs[idx - 1];
    if (!target) return;
    if ((target.folderPathPhraseLeft || target.folderPathPhraseRight) && this.globalCfg?.confirmDlgs?.confirmSwapSides !== false) {
      const ok = await this._confirmWithSuppress('confirmDlgs', 'confirmSwapSides', {
        title: 'Swap Sides',
        message: 'Swap Left and Right folder paths for this pair?',
        okLabel: 'Swap',
      });
      if (!ok) return;
    }
    const tmp = target.folderPathPhraseLeft;
    target.folderPathPhraseLeft = target.folderPathPhraseRight;
    target.folderPathPhraseRight = tmp;
    this.isDirty = true;
    this.folderSelector.render(this.mainCfg);
    this._updateSideHeaders();
    this.persistActiveConfig();
  }

  _updateSideHeaders() {
    // Single-row 3-zone header uses "Relative path" | "Size" matching FreeFileSync 14.14
  }

  _schedulePersistConfig() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  async persistActiveConfig() {
    // Do NOT silently persist unsaved job edits or overwrite defaultFilter in config.json.
    // Global preferences (theme, defaultFilter, overview, viewFilterDefault, smtp, externalApps,
    // logFolderPhrase, folder history) are persisted explicitly by their own handlers.
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  // -------------------------------------------------------------------------
  // Configuration Profiles (Sidebar)
  // -------------------------------------------------------------------------
  _bindCfgButtons() {
    document.getElementById('btnCfgNew').addEventListener('click', () => this.newConfig());
    document.getElementById('btnCfgOpen').addEventListener('click', () => {
      this.toggleMobileSidebar(true);
      toast('Click a profile in Configuration to load it.', 'info');
    });
    document.getElementById('btnCfgSave').addEventListener('click', () => this.saveConfig(false));
    document.getElementById('btnCfgSaveAs').addEventListener('click', () => this.saveConfig(true));
    document.getElementById('btnCfgSaveBatch').addEventListener('click', () => this.saveConfig(true, true));
    document.getElementById('btnCloseConfig').addEventListener('click', () => {
      if (window.innerWidth <= 960) {
        this.toggleMobileSidebar(false);
        return;
      }
      this.showConfig = false;
      this._savePanelVisibility();
      this.applySidebarVisibility();
    });
    document.getElementById('btnCloseOverview').addEventListener('click', () => {
      if (window.innerWidth <= 960) {
        this.toggleMobileSidebar(false);
        return;
      }
      this.showOverview = false;
      this._savePanelVisibility();
      this.applySidebarVisibility();
    });
    document.getElementById('btnRestoreSidebar')?.addEventListener('click', () => {
      this.showConfig = true;
      this.showOverview = true;
      this._savePanelVisibility();
      this.applySidebarVisibility();
    });
  }

  _updateJobBadge() {
    const el = document.getElementById('activeJobBadge');
    if (el) el.textContent = this.activeProfileName || 'Untitled';
  }

  async newConfig() {
    if (this.isDirty && this.globalCfg?.confirmDlgs?.confirmSaveConfig !== false) {
      const ok = await this._confirmWithSuppress('confirmDlgs', 'confirmSaveConfig', {
        title: 'New Configuration',
        message: 'Current configuration has unsaved changes. Discard and start a new configuration?',
        okLabel: 'Discard & New',
      });
      if (!ok) return;
    } else {
      const ok = await confirmDialog({
        title: 'New Configuration',
        message: 'Clear current configuration and comparison results?',
        okLabel: 'New',
      });
      if (!ok) return;
    }

    this.mainCfg = buildCleanMainConfig(this.globalCfg?.defaultFilter);
    this.activeNotes = '';
    this.activeProfileId = '';
    this.activeProfileName = '';
    this.isDirty = false;
    this.rows = [];
    if (this.globalCfg) {
      this.globalCfg.activeConfig = deepClone(this.mainCfg);
      this.globalCfg.notes = '';
      if (this.globalCfg.mainDlg?.config) this.globalCfg.mainDlg.config.lastSelectedFile = '';
    }
    this.folderSelector.render(this.mainCfg);
    this.fileGrid.setData([], this._getActivePairs());
    this._refreshOverview();
    this.cfgGrid.setProfiles(this.profiles, '');
    this._updateVariantLabels();
    this._updateSideHeaders();
    this._updateJobBadge();
    this.refreshDerivedStats();
    await Promise.all([
      api.put('/api/config', { config: { activeConfig: this.mainCfg, notes: '', mainDlg: { config: { lastSelectedFile: '' } } } }).catch(() => {}),
      api.del('/api/compare/last').catch(() => {}),
    ]);
  }

  async saveConfig(forceSaveAs = false, isBatch = false) {
    let name = this.activeProfileName;
    if (forceSaveAs || !name) {
      name = await promptDialog({
        title: isBatch ? 'Save as Batch Job' : 'Save Configuration',
        label: 'Profile name:',
        defaultValue: this.activeProfileName || '',
        placeholder: 'e.g. Photos Backup',
        okLabel: 'Save',
      });
      if (!name) return;
    }

    try {
      const res = await api.post('/api/profiles', {
        name,
        mainCfg: this.mainCfg,
        notes: this.activeNotes || '',
        gridViewType: this.viewMode,
        isBatch,
      });
      this.activeProfileId = res.profile.id;
      this.activeProfileName = res.profile.name;
      this.isDirty = false;
      if (this.globalCfg?.mainDlg?.config) {
        this.globalCfg.mainDlg.config.lastSelectedFile = res.profile.id;
      }
      const listRes = await api.get('/api/profiles');
      this.profiles = listRes.profiles || [];
      this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
      this._updateJobBadge();
      toast(`Saved profile "${res.profile.name}"`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  async loadProfile(id) {
    if (this.isDirty && this.globalCfg?.confirmDlgs?.confirmSaveConfig !== false) {
      const ok = await this._confirmWithSuppress('confirmDlgs', 'confirmSaveConfig', {
        title: 'Load Configuration',
        message: 'Current configuration has unsaved changes. Discard and load the selected profile?',
        okLabel: 'Discard & Load',
      });
      if (!ok) return;
    }
    try {
      const res = await api.get(`/api/profiles/${encodeURIComponent(id)}`);
      const p = res.profile;
      this.mainCfg = deepClone(p.mainCfg);
      this.activeNotes = p.notes || '';
      this.viewMode = p.gridViewType || 'action';
      this.activeProfileId = p.id;
      this.activeProfileName = p.name;
      this.isDirty = false;
      this.rows = [];
      if (this.globalCfg?.mainDlg?.config) {
        this.globalCfg.mainDlg.config.lastSelectedFile = p.id;
      }
      this.fileGrid.setViewMode(this.viewMode);
      this._updateViewModeIcon();
      this.folderSelector.render(this.mainCfg);
      this.fileGrid.setData([], this._getActivePairs());
      this._refreshOverview();
      this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
      this._updateVariantLabels();
      this._updateSideHeaders();
      this._updateJobBadge();
      this.refreshDerivedStats();
      await Promise.all([
        api.del('/api/compare/last').catch(() => {}),
        api.put('/api/config', { config: { mainDlg: { config: { lastSelectedFile: p.id } } } }).catch(() => {}),
      ]);
      this.toggleMobileSidebar(false);
      toast(`Loaded "${p.name}"`, 'info');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  // [PFS-EXT:START global-reset-handler] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
  _applyResetGlobalConfig(res) {
    this.globalCfg = res?.config || this.globalCfg;
    this.profiles = Array.isArray(res?.profiles) ? res.profiles : [];
    this.mainCfg = buildCleanMainConfig(this.globalCfg?.defaultFilter);
    this.activeNotes = '';
    this.activeProfileId = '';
    this.activeProfileName = '';
    this.isDirty = false;
    this.rows = [];
    this.viewMode = this.globalCfg?.mainDlg?.gridViewType || 'action';
    this.viewFilter = { ...DEFAULT_VIEW_FILTER, ...(this.globalCfg?.mainDlg?.viewFilterDefault || {}) };
    this.showConfig = true;
    this.showOverview = true;
    this._savePanelVisibility();
    this.applySidebarVisibility();

    this.folderSelector.setHistory([], []);
    if (this.globalCfg?.mainDlg?.overview) {
      this.treeGrid.applyPrefs(this.globalCfg.mainDlg.overview);
    }
    this.applyTheme(this.globalCfg?.appColorTheme || 'System');
    this.folderSelector.render(this.mainCfg);
    this.cfgGrid.setProfiles(this.profiles, '');
    this.fileGrid.setViewMode(this.viewMode);
    this.fileGrid.setViewFilter(this.viewFilter);
    this.fileGrid.setData([], this._getActivePairs());
    this._refreshOverview();
    this._updateViewModeIcon();
    this._updateVariantLabels();
    this._updateSideHeaders();
    this._updateJobBadge();
    this.refreshDerivedStats();
  }
  // [PFS-EXT:END global-reset-handler]

  async deleteProfile(p) {
    const ok = await confirmDialog({
      title: 'Delete Profile',
      message: `Delete saved profile "${p.name}"?`,
      okLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/profiles/${encodeURIComponent(p.id)}`);
      if (this.activeProfileId === p.id) {
        this.activeProfileId = '';
        this.activeProfileName = '';
        this._updateJobBadge();
      }
      if (this.globalCfg?.mainDlg?.config?.lastSelectedFile === p.id) {
        this.globalCfg.mainDlg.config.lastSelectedFile = '';
      }
      const listRes = await api.get('/api/profiles');
      this.profiles = listRes.profiles || [];
      this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
      toast(`Deleted profile "${p.name}"`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  // -------------------------------------------------------------------------
  // Compare (F5), Synchronize (F9) & Rclone First Sync / Resync
  // -------------------------------------------------------------------------
  _setBusy(isBusy) {
    this.busy = isBusy;
    document.getElementById('btnCompare').disabled = isBusy;
    document.getElementById('btnSync').disabled = isBusy;
  }

  async runCompare() {
    if (this.busy) return;
    const left = this.mainCfg?.firstPair?.folderPathPhraseLeft?.trim();
    const right = this.mainCfg?.firstPair?.folderPathPhraseRight?.trim();
    if (!left || !right) {
      toast('Please specify both Left and Right folder paths first.', 'warn');
      return;
    }

    if (!(await this._checkPreCompareWarnings())) return;

    this._setBusy(true);
    this.progress.open('Comparing Folders (F5)');
    try {
      const res = await api.post('/api/compare', {
        mainCfg: this.mainCfg,
        persist: false,
        persistHistoryOnly: true,
      });
      if (res.folderHistoryLeft || res.folderHistoryRight) {
        if (this.globalCfg?.mainDlg) {
          if (Array.isArray(res.folderHistoryLeft)) this.globalCfg.mainDlg.folderHistoryLeft = res.folderHistoryLeft;
          if (Array.isArray(res.folderHistoryRight)) this.globalCfg.mainDlg.folderHistoryRight = res.folderHistoryRight;
        }
        this.folderSelector.setHistory(
          this.globalCfg?.mainDlg?.folderHistoryLeft || [],
          this.globalCfg?.mainDlg?.folderHistoryRight || []
        );
      }
      this.rows = res.comparison?.rows || [];
      this.fileGrid.setData(this.rows, this._getActivePairs());
      this._refreshOverview();
      this.refreshDerivedStats();
      if (res.soundHint) playSound(res.soundHint);
      const cmpErrors = Number(res.comparison?.errors) || 0;
      const cmpWarnings = Number(res.comparison?.warnings) || 0;
      const cmpStats = res.comparison?.stats || this._computeStats(this.rows);
      const hasChanges = (cmpStats.createLeft + cmpStats.createRight + cmpStats.updateLeft + cmpStats.updateRight + cmpStats.deleteLeft + cmpStats.deleteRight) > 0;
      this.progress.close();
      if (res.comparison?.cancelled) {
        toast('Comparison stopped.', 'warn');
      } else if (cmpErrors > 0 || cmpWarnings > 0) {
        const msgs = (res.comparison?.messages || [])
          .filter((m) => m.level === 'error' || m.level === 'warning')
          .slice(-20)
          .map((m) => `<div style="margin-bottom:4px;color:${m.level === 'error' ? 'var(--err-fg)' : 'var(--warn-fg)'}">${escapeHtml(m.text)}</div>`)
          .join('');
        openModal({
          title: cmpErrors > 0 ? 'Comparison Completed with Errors' : 'Comparison Completed with Warnings',
          icon: cmpErrors > 0 ? 'msg_error.png' : 'msg_warning.png',
          size: 'narrow',
          bodyHtml: `<div style="font-size:12px;margin-bottom:8px">Errors: <strong>${cmpErrors}</strong> &nbsp;|&nbsp; Warnings: <strong>${cmpWarnings}</strong></div><div class="ffs-res-log-list" style="padding:8px;max-height:200px">${msgs || 'See log for details.'}</div>`,
          buttons: [{ label: 'Close', className: 'btn-primary' }],
        });
      } else if (!hasChanges) {
        toast('No files to synchronize', 'info');
      } else {
        toast(`Compared ${this.rows.length} item(s).`, 'ok');
      }
    } catch (err) {
      this.progress.close();
      toast(`Compare failed: ${err.message}`, 'err', 5000);
    } finally {
      this._setBusy(false);
    }
  }

  async runSync(subsetRows = null) {
    if (this.busy) return;
    const targetRows = Array.isArray(subsetRows) ? subsetRows : this.rows;
    if (!targetRows.length) {
      toast('Run Compare (F5) before synchronizing.', 'warn');
      return;
    }

    const stats = this._computeStats(targetRows);
    const opsCount = stats.createLeft + stats.createRight + stats.updateLeft + stats.updateRight + stats.deleteLeft + stats.deleteRight;
    if (opsCount === 0) {
      toast('Nothing to synchronize — folders are already in sync.', 'info');
      return;
    }

    if (!(await this._checkPreSyncWarnings(targetRows))) return;

    // SyncConfirmationDlgGenerated popup showing 7-column action counts & "Don't show again"
    if (this.globalCfg?.confirmDlgs?.confirmSyncStart !== false) {
      const ok = await this.openSyncConfirmDialog(stats);
      if (!ok) return;
    }

    this._setBusy(true);
    this.progress.open('Synchronizing (F9)');
    try {
      const res = await api.post('/api/sync', {
        mainCfg: this.mainCfg,
        rows: targetRows,
        jobName: this.activeProfileName || 'PearlFileSync',
        profileId: this.activeProfileId || '',
      });
      if (this.activeProfileId) {
        const listRes = await api.get('/api/profiles').catch(() => null);
        if (listRes?.profiles) {
          this.profiles = listRes.profiles;
          this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
        }
      }
      if (res.soundHint) playSound(res.soundHint);

      // Keep synced file list visible behind the summary window until Close (or Auto-close)
      await this.progress.showSummary(res, {
        autoClose: Boolean(this.globalCfg?.progressDlgAutoClose),
        onAutoCloseChange: (val) => {
          if (this.globalCfg) this.globalCfg.progressDlgAutoClose = Boolean(val);
          api.put('/api/config', { config: { progressDlgAutoClose: Boolean(val) } }).catch(() => {});
        },
        onOpenLogViewer: () => this.openLogs(),
      });

      // Clear synced rows after summary closes; keep ONLY errored / skipped / conflicted / unselected rows
      const succeededSet = new Set(Array.isArray(res.succeededRowIds) ? res.succeededRowIds : []);
      const failedSet = new Set(Array.isArray(res.failedRowIds) ? res.failedRowIds : []);
      const targetIdSet = new Set(targetRows.map((r) => r.id));
      if (succeededSet.size > 0 || res.summary?.result === 'success') {
        this.rows = this.rows.filter((r) => {
          if (failedSet.has(r.id)) return true;
          if (succeededSet.has(r.id)) return false;
          // For rows that were Equal / already in sync in this batch, clear on clean success; keep skipped/unselected/conflicted
          if (r.action === 'SO_EQUAL' && targetIdSet.has(r.id) && res.summary?.result === 'success') return false;
          if (r.action === 'SO_DO_NOTHING' && targetIdSet.has(r.id) && !r.selected) return true;
          return true;
        });
        // If no errors/warnings/unresolved/skipped action items remain, reset cleanly
        const hasPendingOrProblem = this.rows.some((r) =>
          failedSet.has(r.id) ||
          r.cmpResult === 'FILE_CONFLICT' ||
          r.action === 'SO_UNRESOLVED_CONFLICT' ||
          (r.action !== 'SO_EQUAL' && r.action !== 'SO_DO_NOTHING' && !succeededSet.has(r.id))
        );
        if (!hasPendingOrProblem && res.summary?.result === 'success') {
          this.rows = [];
        }
        this.fileGrid.setData(this.rows, this._getActivePairs());
        this._refreshOverview();
        this.refreshDerivedStats();
      }
    } catch (err) {
      this.progress.close();
      toast(`Sync failed: ${err.message}`, 'err', 5500);
    } finally {
      this._setBusy(false);
    }
  }

  // [PFS-EXT:START rclone-resync] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
  async runRcloneResync() {
    if (this.busy) return;
    const left = this.mainCfg?.firstPair?.folderPathPhraseLeft?.trim();
    const right = this.mainCfg?.firstPair?.folderPathPhraseRight?.trim();
    if (!left || !right) {
      toast('Configure Left and Right folder paths before running First Sync / Resync.', 'warn');
      return;
    }
    const ok = await confirmDialog({
      title: 'First Sync / Resync Baseline (rclone bisync)',
      message: `Run "rclone bisync --resync" between "${left}" and "${right}" to establish a fresh two-way baseline?`,
      okLabel: 'Run Resync',
    });
    if (!ok) return;

    this._setBusy(true);
    this.progress.open('rclone bisync --resync');
    try {
      const res = await api.post('/api/sync/resync', {
        mainCfg: this.mainCfg,
        profileId: this.activeProfileId || '',
      });
      if (this.activeProfileId) {
        const listRes = await api.get('/api/profiles').catch(() => null);
        if (listRes?.profiles) {
          this.profiles = listRes.profiles;
          this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
        }
      }
      if (res.soundHint) playSound(res.soundHint);

      await this.progress.showSummary(res, {
        autoClose: Boolean(this.globalCfg?.progressDlgAutoClose),
        onAutoCloseChange: (val) => {
          if (this.globalCfg) this.globalCfg.progressDlgAutoClose = Boolean(val);
          api.put('/api/config', { config: { progressDlgAutoClose: Boolean(val) } }).catch(() => {});
        },
        onOpenLogViewer: () => this.openLogs(),
      });

      if (res.summary?.result === 'success' && this.rows.length > 0) {
        this.rows = [];
        this.fileGrid.setData([], this._getActivePairs());
        this._refreshOverview();
        this.refreshDerivedStats();
      }
    } catch (err) {
      this.progress.close();
      toast(`Resync failed: ${err.message}`, 'err', 5500);
    } finally {
      this._setBusy(false);
    }
  }
  // [PFS-EXT:END rclone-resync]

  // -------------------------------------------------------------------------
  // Footer: Select View Dynamic Buttons + Static 7-Column Statistics Panel
  // -------------------------------------------------------------------------
  _bindFooter() {
    document.getElementById('btnToggleLog').addEventListener('click', () => this.openLogs());

    document.getElementById('btnViewType').addEventListener('click', () => {
      this.viewMode = this.viewMode === 'action' ? 'diff' : 'action';
      this.fileGrid.setViewMode(this.viewMode);
      this._updateViewModeIcon();
      this.refreshDerivedStats();
      this._refreshOverview();
    });

    // Exact MainDialog::onViewTypeContextMouse on right-click
    document.getElementById('btnViewType').addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e, [
        { label: 'Difference\tF11', icon: 'compare.png', active: this.viewMode === 'diff', onClick: () => {
          this.viewMode = 'diff';
          this.fileGrid.setViewMode('diff');
          this._updateViewModeIcon();
          this.refreshDerivedStats();
          this._refreshOverview();
        } },
        { label: 'Action\tF11', icon: 'start_sync.png', active: this.viewMode === 'action', onClick: () => {
          this.viewMode = 'action';
          this.fileGrid.setViewMode('action');
          this._updateViewModeIcon();
          this.refreshDerivedStats();
          this._refreshOverview();
        } },
      ]);
    });

    // Exact MainDialog::onViewFilterContext entry: Save as default
    document.getElementById('btnViewFilterContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Save as default', icon: 'cfg_save.png', onClick: async () => {
          try {
            const patch = {
              gridViewType: this.viewMode,
              viewFilterDefault: { ...this.viewFilter },
            };
            await api.put('/api/config', { config: { mainDlg: patch } });
            if (this.globalCfg?.mainDlg) Object.assign(this.globalCfg.mainDlg, patch);
            toast('View settings saved', 'ok');
          } catch (err) {
            toast(err.message, 'err');
          }
        } },
      ]);
    });
  }

  _updateViewModeIcon() {
    const img = document.querySelector('#btnViewType img');
    if (img) {
      img.src = iconUrl(this.viewMode === 'diff' ? 'viewtype_cmp_result.png' : 'viewtype_sync_action.png');
    }
  }

  _computeCountsAndStats(sourceRows = null) {
    const rows = Array.isArray(sourceRows) ? sourceRows : this.rows;
    const counts = {
      excluded: 0, equal: 0, conflict: 0,
      leftOnly: 0, rightOnly: 0, leftNewer: 0, rightNewer: 0, different: 0,
      createLeft: 0, createRight: 0, updateLeft: 0, updateRight: 0, deleteLeft: 0, deleteRight: 0, doNothing: 0,
    };
    const stats = { deleteLeft: 0, updateLeft: 0, createLeft: 0, createRight: 0, updateRight: 0, deleteRight: 0, totalBytes: 0 };

    for (const r of rows) {
      if (r.excluded) { counts.excluded++; continue; }
      if (r.cmpResult === 'FILE_EQUAL') counts.equal++;
      else if (r.cmpResult === 'FILE_LEFT_ONLY') counts.leftOnly++;
      else if (r.cmpResult === 'FILE_RIGHT_ONLY') counts.rightOnly++;
      else if (r.cmpResult === 'FILE_LEFT_NEWER') counts.leftNewer++;
      else if (r.cmpResult === 'FILE_RIGHT_NEWER') counts.rightNewer++;
      else if (r.cmpResult === 'FILE_DIFFERENT_CONTENT') counts.different++;
      else if (r.cmpResult === 'FILE_CONFLICT') counts.conflict++;

      switch (r.action) {
        case 'SO_CREATE_LEFT': counts.createLeft++; break;
        case 'SO_CREATE_RIGHT': counts.createRight++; break;
        case 'SO_OVERWRITE_LEFT': counts.updateLeft++; break;
        case 'SO_OVERWRITE_RIGHT': counts.updateRight++; break;
        case 'SO_DELETE_LEFT': counts.deleteLeft++; break;
        case 'SO_DELETE_RIGHT': counts.deleteRight++; break;
        case 'SO_DO_NOTHING': counts.doNothing++; break;
      }

      if (!r.selected) continue;
      if (r.action === 'SO_CREATE_LEFT') { stats.createLeft++; stats.totalBytes += r.right?.size || 0; }
      else if (r.action === 'SO_CREATE_RIGHT') { stats.createRight++; stats.totalBytes += r.left?.size || 0; }
      else if (r.action === 'SO_OVERWRITE_LEFT') { stats.updateLeft++; stats.totalBytes += r.right?.size || 0; }
      else if (r.action === 'SO_OVERWRITE_RIGHT') { stats.updateRight++; stats.totalBytes += r.left?.size || 0; }
      else if (r.action === 'SO_DELETE_LEFT') { stats.deleteLeft++; }
      else if (r.action === 'SO_DELETE_RIGHT') { stats.deleteRight++; }
    }
    return { counts, stats };
  }

  _computeStats(sourceRows = null) {
    return this._computeCountsAndStats(sourceRows).stats;
  }

  refreshDerivedStats() {
    const { counts, stats } = this._computeCountsAndStats();

    // Exact MainDialog::updateStatistics() (main_dlg.cpp:4760-4788):
    // zero values => normal font weight + greyscaled icon; non-zero => bold + colored icon
    const setStat = (cellId, txtId, val, isZero) => {
      const cell = document.getElementById(cellId);
      const txt = document.getElementById(txtId);
      if (txt) txt.textContent = val;
      if (cell) cell.classList.toggle('is-zero', Boolean(isZero));
    };

    setStat('statCellDelL', 'statDelL', String(stats.deleteLeft), stats.deleteLeft === 0);
    setStat('statCellUpdL', 'statUpdL', String(stats.updateLeft), stats.updateLeft === 0);
    setStat('statCellCreL', 'statCreL', String(stats.createLeft), stats.createLeft === 0);
    setStat('statCellData', 'statData', formatBytes(stats.totalBytes), stats.totalBytes === 0);
    setStat('statCellCreR', 'statCreR', String(stats.createRight), stats.createRight === 0);
    setStat('statCellUpdR', 'statUpdR', String(stats.updateRight), stats.updateRight === 0);
    setStat('statCellDelR', 'statDelR', String(stats.deleteRight), stats.deleteRight === 0);

    // Dynamic Select View buttons: ONLY display categories where count > 0
    const defs = this.viewMode === 'diff' ? DIFF_VIEW_BUTTONS : ACTION_VIEW_BUTTONS;
    const host = document.getElementById('vfButtons');
    host.innerHTML = '';

    for (const def of defs) {
      const cnt = counts[def.key] || 0;
      if (cnt <= 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vf-btn${this.viewFilter[def.key] ? ' active' : ''}`;
      btn.title = `${def.label} (${cnt})`;
      btn.innerHTML = `<img src="${iconUrl(def.icon)}" alt=""><span class="vf-cnt">${cnt}</span>`;
      btn.addEventListener('click', () => {
        this.viewFilter[def.key] = !this.viewFilter[def.key];
        btn.classList.toggle('active', Boolean(this.viewFilter[def.key]));
        this.fileGrid.setViewFilter(this.viewFilter);
        this._refreshOverview();
      });
      host.appendChild(btn);
    }
  }

  // -------------------------------------------------------------------------
  // Find Bar (Ctrl+F) & CSV Export
  // -------------------------------------------------------------------------
  _bindSearchBar() {
    const bar = document.getElementById('searchBar');
    const input = document.getElementById('searchInput');
    const match = document.getElementById('searchMatchCase');
    const hide = document.getElementById('btnHideSearch');

    const apply = () => this.fileGrid.setSearch(input.value, match.checked);
    input.addEventListener('input', apply);
    match.addEventListener('change', apply);
    hide.addEventListener('click', () => this.toggleSearchBar(false));
    bar.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.toggleSearchBar(false);
    });
  }

  toggleSearchBar(show) {
    const bar = document.getElementById('searchBar');
    const input = document.getElementById('searchInput');
    bar.hidden = !show;
    if (show) {
      setTimeout(() => { input.focus(); input.select(); }, 10);
    } else {
      input.value = '';
      this.fileGrid.setSearch('', false);
    }
  }

  exportCsv() {
    if (!this.rows.length) {
      toast('No comparison results to export.', 'warn');
      return;
    }
    const header = ['Path', 'Left Size', 'Left Date', 'Compare Result', 'Action', 'Selected', 'Right Size', 'Right Date'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [header.map(esc).join(',')];
    for (const r of this.rows) {
      lines.push([
        r.relPath,
        r.left?.size ?? '',
        r.left?.mtimeMs ? new Date(r.left.mtimeMs).toISOString() : '',
        r.cmpResult,
        r.action,
        r.selected ? 'yes' : 'no',
        r.right?.size ?? '',
        r.right?.mtimeMs ? new Date(r.right.mtimeMs).toISOString() : '',
      ].map(esc).join(','));
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(this.activeProfileName || 'PearlFileSync').replace(/[^a-zA-Z0-9_-]/g, '_')}_comparison.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Exported CSV file list.', 'ok');
  }

  // -------------------------------------------------------------------------
  // Splitters, Sidebar Drawer & Keyboard Shortcuts
  // -------------------------------------------------------------------------
  _bindSplitters() {
    const vSplit = document.getElementById('mainVSplitter');
    const sidebar = document.getElementById('sidebar');
    let draggingV = false;

    vSplit.addEventListener('mousedown', (e) => {
      e.preventDefault();
      draggingV = true;
      document.body.style.cursor = 'col-resize';
    });

    const hSplit = document.getElementById('sidebarHSplitter');
    const cfgPanel = document.getElementById('panelConfig');
    let draggingH = false;

    hSplit.addEventListener('mousedown', (e) => {
      e.preventDefault();
      draggingH = true;
      document.body.style.cursor = 'row-resize';
    });

    window.addEventListener('mousemove', (e) => {
      if (draggingV) {
        const w = Math.max(180, Math.min(window.innerWidth * 0.48, e.clientX));
        sidebar.style.width = `${w}px`;
      } else if (draggingH) {
        const rect = sidebar.getBoundingClientRect();
        const h = Math.max(130, Math.min(rect.height - 110, e.clientY - rect.top));
        cfgPanel.style.flex = `0 0 ${h}px`;
      }
    });

    window.addEventListener('mouseup', () => {
      if (draggingV || draggingH) {
        draggingV = false;
        draggingH = false;
        document.body.style.cursor = '';
      }
    });
  }

  _bindMobileDrawer() {
    document.getElementById('btnMobileSidebar').addEventListener('click', () => this.toggleMobileSidebar());
    document.getElementById('sidebarBackdrop').addEventListener('click', () => this.toggleMobileSidebar(false));
    window.addEventListener('resize', () => this.applySidebarVisibility());
  }

  toggleMobileSidebar(force) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const open = force !== undefined ? force : !sidebar.classList.contains('mobile-open');
    if (open && !this.showConfig && !this.showOverview) {
      this.showConfig = true;
      this.showOverview = true;
      this._savePanelVisibility();
      this.applySidebarVisibility();
    }
    sidebar.classList.toggle('mobile-open', open);
    backdrop.classList.toggle('active', open);
  }

  resetLayout() {
    const sidebar = document.getElementById('sidebar');
    sidebar.style.width = '270px';
    document.getElementById('panelConfig').style.flex = '0 0 42%';
    this.showConfig = true;
    this.showOverview = true;
    this._savePanelVisibility();
    this.applySidebarVisibility();
    toast('Layout reset to defaults.', 'info');
  }

  _bindKeyboard() {
    window.addEventListener('beforeunload', (e) => {
      if (this.isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (closeContextMenu()) return;
        if (closeTopModal()) return;
        const bar = document.getElementById('searchBar');
        if (!bar.hidden) this.toggleSearchBar(false);
        return;
      }
      // Block main-window hotkeys while any modal is open (nested F6/F7/F8 inside sync_cfg.js handle themselves)
      if (isModalOpen()) return;
      if (e.key === 'F1' && e.shiftKey) { e.preventDefault(); this.openAboutModal(); return; }
      if (e.key === 'F1') { e.preventDefault(); this.openHelpModal(); return; }
      if (e.key === 'F4') { e.preventDefault(); this.openLogs(); return; }
      if (e.key === 'F5') { e.preventDefault(); this.runCompare(); return; }
      if (e.key === 'F6') { e.preventDefault(); this.openSettingsPlaceholder('cmp'); return; }
      if (e.key === 'F7') { e.preventDefault(); this.openSettingsPlaceholder('filter'); return; }
      if (e.key === 'F8') { e.preventDefault(); this.openSettingsPlaceholder('sync'); return; }
      if (e.key === 'F9') { e.preventDefault(); this.runSync(); return; }
      if (e.key === 'F11') {
        e.preventDefault();
        this.viewMode = this.viewMode === 'action' ? 'diff' : 'action';
        this.fileGrid.setViewMode(this.viewMode);
        this._updateViewModeIcon();
        this.refreshDerivedStats();
        this._refreshOverview();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); this.toggleSearchBar(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); this.dispatchAction('cfg-open'); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); this.saveConfig(false); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); this.newConfig(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); this.openOptionsPlaceholder(); return; }
    });
  }

  // -------------------------------------------------------------------------
  // Logs (F4) — Cyan Rclone & SMTP popups live in isolated extensions_*.js
  // -------------------------------------------------------------------------
  openLogs() {
    const folder = this.mainCfg?.altLogFolderPathPhrase?.trim() || this.globalCfg?.logFolderPhrase || '';
    openLogViewer({ logFolder: folder });
  }

  // -------------------------------------------------------------------------
  // Help, About & Settings Dialogs
  // -------------------------------------------------------------------------
  openHelpModal() {
    openModal({
      title: 'PearlFileSync — Keyboard Shortcuts',
      icon: 'help.png',
      bodyHtml: `
        <table class="kv-table">
          <tr><td><code>F4</code></td><td>Open Log Viewer (Local &amp; Cloud)</td></tr>
          <tr><td><code>F5</code></td><td>Compare folders</td></tr>
          <tr><td><code>F6</code> / <code>F7</code> / <code>F8</code></td><td>Comparison / Filter / Synchronization settings</td></tr>
          <tr><td><code>F9</code></td><td>Start synchronization</td></tr>
          <tr><td><code>F11</code></td><td>Toggle Difference / Action view</td></tr>
          <tr><td><code>Ctrl+F</code></td><td>Find files in comparison grid</td></tr>
          <tr><td><code>Ctrl+N</code> / <code>Ctrl+O</code> / <code>Ctrl+S</code></td><td>New / Open / Save configuration profile</td></tr>
          <tr><td><code>Shift+F1</code></td><td>About PearlFileSync</td></tr>
        </table>`,
      buttons: [{ label: 'Close', className: 'btn-primary' }],
    });
  }

  // Native SyncConfirmationDlgGenerated
  openSyncConfirmDialog(stats) {
    return new Promise((resolve) => {
      let settled = false;
      const node = document.createElement('div');
      const colHtml = (icon, val, label) => `
        <div class="stat-col${val === 0 || val === '0 B' ? ' is-zero' : ''}" title="${escapeHtml(label)}">
          <img src="${iconUrl(icon)}" alt="">
          <span>${escapeHtml(String(val))}</span>
        </div>`;
      node.innerHTML = `
        <p style="margin:0 0 6px;line-height:1.45">Start synchronization with the following changes?</p>
        <div class="ffs-sync-confirm-stats">
          ${colHtml('so_delete_left_sicon.png', stats.deleteLeft, 'Delete left')}
          ${colHtml('so_update_left_sicon.png', stats.updateLeft, 'Update left')}
          ${colHtml('so_create_left_sicon.png', stats.createLeft, 'Create left')}
          ${colHtml('data.png', formatBytes(stats.totalBytes), 'Total bytes to copy')}
          ${colHtml('so_create_right_sicon.png', stats.createRight, 'Create right')}
          ${colHtml('so_update_right_sicon.png', stats.updateRight, 'Update right')}
          ${colHtml('so_delete_right_sicon.png', stats.deleteRight, 'Delete right')}
        </div>
        <label class="ffs-cs-chk"><input type="checkbox" id="scDontShowAgain"> Don't show this dialog again</label>
      `;

      const finish = async (val, h) => {
        if (settled) return;
        settled = true;
        if (val && node.querySelector('#scDontShowAgain').checked) {
          this.globalCfg.confirmDlgs = this.globalCfg.confirmDlgs || {};
          this.globalCfg.confirmDlgs.confirmSyncStart = false;
          await api.put('/api/config', { config: { confirmDlgs: this.globalCfg.confirmDlgs } }).catch(() => {});
        }
        h.close();
        resolve(val);
      };

      openModal({
        title: 'Start Synchronization?',
        icon: 'start_sync.png',
        size: 'narrow',
        bodyNode: node,
        buttons: [
          { label: 'Start', className: 'btn-primary', onClick: (h) => finish(true, h) },
          { label: 'Cancel', onClick: (h) => finish(false, h) },
        ],
        onClose: () => { if (!settled) { settled = true; resolve(false); } },
      });
    });
  }

  // Native AboutDlgGenerated (zero Donation/activation nagging)
  openAboutModal() {
    const linkStyle = 'display:inline-flex;align-items:center;padding:3px 8px;border:1px solid var(--border);border-radius:4px;background:var(--bg-btn);color:var(--fg-text);text-decoration:none;font-size:11.5px;white-space:nowrap;';
    const links = [
      { label: 'GitHub', href: 'https://github.com/Muthu-AMMEW' },
      { label: 'Repository', href: 'https://github.com/Muthu-AMMEW/pearl-file-sync' },
      { label: 'GitHub Issues', href: 'https://github.com/Muthu-AMMEW/pearl-file-sync/issues' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/in/Muthu-AMMEW' },
      { label: 'Facebook', href: 'https://fb.me/Muthu.AMMEW' },
      { label: 'Telegram', href: 'https://t.me/MuthuAMMEW' },
      { label: 'WhatsApp', href: 'https://wa.me/Muthu.AMMEW' },
      { label: 'X', href: 'https://x.com/MuthuAMMEW' },
    ];
    const linksHtml = links
      .map((l) => `<a href="${escapeHtml(l.href)}" target="_blank" rel="noopener" style="${linkStyle}">${escapeHtml(l.label)}</a>`)
      .join('');
    openModal({
      title: 'About PearlFileSync',
      icon: 'about.png',
      size: 'narrow',
      bodyHtml: `
        <div style="text-align:center;padding:6px 0 8px">
          <img src="${iconUrl('FreeFileSync.png')}" alt="" style="width:52px;height:52px;margin-bottom:6px">
          <h2 style="margin:0 0 4px;font-size:19px">PearlFileSync</h2>
          <div style="color:var(--fg-muted);font-size:12.5px;margin-bottom:8px">
            Version <strong>${escapeHtml(this.version.appVersion || '1.0.0')}</strong> (Base FreeFileSync <strong>${escapeHtml(this.version.baseFfsVersion || '14.14')}</strong>)
          </div>
          <p style="margin:0 0 6px;font-size:12px;color:var(--fg-muted);line-height:1.45">
            Zero-dependency Node.js + Vanilla Web UI port powered by <code>rclone</code>.<br>
            Portable config, parallel file operations (1–32), and Own SMTP Server are all unlocked and free.
          </p>
          <p style="margin:0 0 4px;font-size:11.5px;color:var(--fg-subtle);font-style:italic;line-height:1.4">
            Named after &ldquo;Muthu&rdquo; (Tamil for Pearl) &mdash; built to handle your valuable files with care, never blind speed.
          </p>
        </div>
        <div style="border-top:1px solid var(--border-light);padding:8px 0;font-size:12px;line-height:1.45">
          <div style="font-weight:700;margin-bottom:2px">Copyright &copy; 2026 Muthu Arivazhagan</div>
          <div style="color:var(--fg-muted);font-size:11.5px;margin-bottom:7px">Full-Stack MERN Developer</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">${linksHtml}</div>
        </div>
        <div style="border-top:1px solid var(--border-light);padding:8px 0 2px;font-size:11.5px;color:var(--fg-muted);line-height:1.45">
          <div style="font-weight:700;color:var(--fg-text);margin-bottom:3px">License &amp; Open-Source Credits</div>
          <div>Licensed under <strong>GNU GPL v3.0</strong> &mdash; provided <strong>without any warranty</strong> (see <code>LICENSE</code> and <code>NOTICE.md</code>).</div>
          <ul style="margin:5px 0 4px;padding-left:18px">
            <li><a href="https://freefilesync.org/" target="_blank" rel="noopener" style="color:inherit"><strong>FreeFileSync 14.14</strong></a> &copy; Zenju (GNU GPL v3.0) &mdash; UI/logic reference &amp; <code>resources/</code> assets (unofficial independent port).</li>
            <li><a href="https://rclone.org/" target="_blank" rel="noopener" style="color:inherit"><strong>rclone</strong></a> &copy; Nick Craig-Wood &amp; contributors (MIT) &mdash; external multi-cloud CLI backend (not bundled).</li>
            <li><a href="https://nodejs.org/" target="_blank" rel="noopener" style="color:inherit"><strong>Node.js</strong></a> &copy; OpenJS Foundation &amp; contributors (MIT) &mdash; runtime.</li>
          </ul>
          <div style="font-size:11px;color:var(--fg-subtle)">Upstream FreeFileSync <code>License.txt</code> reference notices (not linked at runtime): wxWidgets, OpenSSL (Apache 2.0), curl, libssh2, PuTTY.</div>
        </div>`,
      buttons: [{ label: 'OK', className: 'btn-primary' }],
    });
  }

  async openSettingsPlaceholder(tab = 'cmp', pairIndex = -1) {
    const updated = await openSyncConfigDialog({
      mainCfg: this.mainCfg,
      globalCfg: this.globalCfg,
      platform: this.platform,
      initialTab: tab,
      initialPairIndex: pairIndex === null ? -1 : pairIndex,
      notes: this.activeNotes || '',
      onSaveNotes: (n) => { this.activeNotes = String(n || ''); },
    });
    if (!updated) return;
    this.mainCfg = updated;
    this.isDirty = true;
    this._updateVariantLabels();
    this.folderSelector.render(this.mainCfg);
    this.refreshDerivedStats();
    toast('Settings saved.', 'ok');
  }

  async openCloudSetupPlaceholder(pairIdx, side, currentVal) {
    const res = await openCloudSetupDialog({
      initialSpec: currentVal || '',
      title: `Access Online Storage — Pair #${pairIdx + 1} (${side === 'left' ? 'Left' : 'Right'})`,
      parallelOps: this.mainCfg?.rcloneTransfers ?? 1,
    });
    if (!res) return;

    this.onPairPathChange(pairIdx, side, res.spec);
    if (res.parallelOps && res.parallelOps >= 1 && res.parallelOps <= 32) {
      // [PFS-EXT:START rclone-parallel-sync] Map Cloud Setup parallel ops to rcloneTransfers + deviceParallelOps
      this.mainCfg.rcloneTransfers = res.parallelOps;
      const remoteName = res.spec.includes(':') ? res.spec.slice(0, res.spec.indexOf(':')).toLowerCase() : '';
      if (remoteName) {
        this.mainCfg.deviceParallelOps = this.mainCfg.deviceParallelOps || {};
        if (res.parallelOps > 1) this.mainCfg.deviceParallelOps[`remote:${remoteName}`] = res.parallelOps;
        else delete this.mainCfg.deviceParallelOps[`remote:${remoteName}`];
      }
      this.isDirty = true;
      // [PFS-EXT:END rclone-parallel-sync]
    }
    this.folderSelector.render(this.mainCfg);
    this.persistActiveConfig();
    toast(`Selected cloud path: ${res.spec}`, 'rc');
  }

  async openOptionsPlaceholder() {
    const updated = await openOptionsDialog({
      globalCfg: this.globalCfg,
      platform: this.platform,
      onApply: (cfg) => {
        this.globalCfg = cfg;
        this.applyTheme(cfg.appColorTheme || 'System');
      },
    });
    if (updated) {
      this.globalCfg = updated;
      this.applyTheme(updated.appColorTheme || 'System');
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new MainDialog();
  window.__pfsApp = app;
  app.init();
});
