// MuthuFileSync — Main Window Controller
// Mirrors FreeFileSync/Source/ui/main_dlg.cpp

import {
  api,
  closeContextMenu,
  closeTopModal,
  confirmDialog,
  escapeHtml,
  formatBytes,
  iconUrl,
  isCloudSpec,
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

class MainDialog {
  constructor() {
    this.platform = {};
    this.version = {};
    this.globalCfg = null;
    this.mainCfg = null;
    this.profiles = [];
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
    this._loadPanelVisibility();
  }

  _loadPanelVisibility() {
    try {
      const saved = JSON.parse(localStorage.getItem('mfs_panel_visibility') || 'null');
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
      localStorage.setItem('mfs_panel_visibility', JSON.stringify({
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
      document.getElementById('overviewTableBody'),
      document.getElementById('btnOverviewReset'),
      {
        onSelectFolder: (folderKey) => this.fileGrid.setFolderFilter(folderKey),
      }
    );

    this.fileGrid = new FileGrid(
      {
        header: document.getElementById('fileGridHeader'),
        tbody: document.getElementById('fileGridBody'),
        searchCount: document.getElementById('searchCount'),
      },
      {
        onRowChanged: () => this.refreshDerivedStats(),
        onFilterPhrase: (relPath, include) => this.addFilterPhrase(relPath, include),
        onSyncSelection: (subset) => this.runSync(subset),
        onSetViewMode: (mode) => {
          this.viewMode = mode;
          this.fileGrid.setViewMode(mode);
          this._updateViewModeIcon();
          this.refreshDerivedStats();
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
      this.mainCfg = data.config.activeConfig;
      this.profiles = data.profiles || [];
      this.activeProfileId = data.config?.mainDlg?.config?.lastSelectedFile || '';
      this.viewMode = data.config?.mainDlg?.gridViewType || 'action';
      this.viewFilter = { ...DEFAULT_VIEW_FILTER, ...(data.config?.mainDlg?.viewFilterDefault || {}) };

      this.folderSelector.setPlatform(this.platform);
      this.folderSelector.setHistory(
        data.config?.mainDlg?.folderHistoryLeft || [],
        data.config?.mainDlg?.folderHistoryRight || []
      );
      this.applyTheme(this.globalCfg.appColorTheme || 'System');
      this.folderSelector.render(this.mainCfg);
      this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
      this.fileGrid.setViewMode(this.viewMode);
      this.fileGrid.setViewFilter(this.viewFilter);
      this._updateSideHeaders();
      this._updateViewModeIcon();
      this._updateVariantLabels();
      this.refreshDerivedStats();
      this._updateJobBadge();

      // Restore last comparison if present in backend memory
      const last = await api.get('/api/compare/last').catch(() => null);
      if (last?.comparison?.rows?.length) {
        this.rows = last.comparison.rows;
        this.fileGrid.setData(this.rows);
        this.treeGrid.updateFromRows(this.rows);
        this.refreshDerivedStats();
      }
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
      case 'rclone-resync': this.runRcloneResync(); break;
      case 'rclone-quota': this.openCloudQuotaDialog(); break;
      case 'rclone-storage-diag': this.openStorageDiagnostics(); break;
      case 'rclone-info': this.openRcloneInfo(); break;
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
      else if (dcfg.mode === 'diff' && dcfg.dirs?.leftOnly === 'right' && dcfg.dirs?.rightOnly === 'right' && dcfg.dirs?.leftNewer === 'right' && dcfg.dirs?.rightNewer === 'right') {
        syncLbl.textContent = 'Mirror →';
      } else if (dcfg.mode === 'change' && dcfg.dirs?.left?.delete_ === 'none' && dcfg.dirs?.right?.create === 'none') {
        syncLbl.textContent = 'Update >';
      } else if (dcfg.mode === 'change' && dcfg.dirs?.left?.delete_ === 'right' && dcfg.dirs?.right?.delete_ === 'left') {
        syncLbl.textContent = 'Two way';
      } else {
        syncLbl.textContent = 'Custom';
      }
    }
  }

  addFilterPhrase(relPath, include) {
    const phrase = `/${String(relPath || '').replace(/\\/g, '/')}`;
    const key = include ? 'includeFilter' : 'excludeFilter';
    const cur = String(this.mainCfg.globalFilter[key] || '').trim();
    this.mainCfg.globalFilter[key] = cur && cur !== '*' ? `${cur}\n${phrase}` : phrase;
    this.persistActiveConfig();
    toast(`${include ? 'Included' : 'Excluded'}: ${phrase}`, 'info');
  }

  setCompareVariant(compareVar) {
    this.mainCfg.cmpCfg.compareVar = compareVar;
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
    this._updateVariantLabels();
    this.persistActiveConfig();
  }

  // -------------------------------------------------------------------------
  // Folder Pairs Management
  // -------------------------------------------------------------------------
  onPairPathChange(idx, side, value) {
    const target = idx === 0 ? this.mainCfg.firstPair : this.mainCfg.additionalPairs[idx - 1];
    if (!target) return;
    if (side === 'left') target.folderPathPhraseLeft = value;
    else target.folderPathPhraseRight = value;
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
    this.folderSelector.render(this.mainCfg);
    this._updateSideHeaders();
    this.persistActiveConfig();
  }

  swapFolderPair(idx) {
    const target = idx === 0 ? this.mainCfg.firstPair : this.mainCfg.additionalPairs[idx - 1];
    if (!target) return;
    const tmp = target.folderPathPhraseLeft;
    target.folderPathPhraseLeft = target.folderPathPhraseRight;
    target.folderPathPhraseRight = tmp;
    this.folderSelector.render(this.mainCfg);
    this._updateSideHeaders();
    this.persistActiveConfig();
  }

  _updateSideHeaders() {
    // Single-row 3-zone header uses "Relative path" | "Size" matching FreeFileSync 14.14
  }

  _schedulePersistConfig() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistActiveConfig(), 500);
  }

  async persistActiveConfig() {
    if (!this.globalCfg || !this.mainCfg) return;
    this.globalCfg.activeConfig = this.mainCfg;
    try {
      await api.put('/api/config', { config: { activeConfig: this.mainCfg } });
    } catch {
      // non-fatal background save
    }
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
    const ok = await confirmDialog({
      title: 'New Configuration',
      message: 'Clear current folder pairs and comparison results?',
      okLabel: 'New',
    });
    if (!ok) return;
    this.mainCfg = {
      ...this.mainCfg,
      firstPair: {
        folderPathPhraseLeft: '',
        folderPathPhraseRight: '',
        localCmpCfg: null,
        localSyncCfg: null,
        localFilter: { includeFilter: '*', excludeFilter: '', timeSpan: 0, unitTimeSpan: 'none', sizeMin: 0, unitSizeMin: 'none', sizeMax: 0, unitSizeMax: 'none' },
      },
      additionalPairs: [],
    };
    this.activeProfileId = '';
    this.activeProfileName = '';
    this.rows = [];
    this.folderSelector.render(this.mainCfg);
    this.fileGrid.setData([]);
    this.treeGrid.updateFromRows([]);
    this.cfgGrid.setProfiles(this.profiles, '');
    this._updateSideHeaders();
    this._updateJobBadge();
    this.refreshDerivedStats();
    this.persistActiveConfig();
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
      const res = await api.post('/api/profiles', { name, mainCfg: this.mainCfg, isBatch });
      this.activeProfileId = res.profile.id;
      this.activeProfileName = res.profile.name;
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
    try {
      const res = await api.get(`/api/profiles/${encodeURIComponent(id)}`);
      const p = res.profile;
      this.mainCfg = p.mainCfg;
      this.activeProfileId = p.id;
      this.activeProfileName = p.name;
      this.rows = [];
      this.folderSelector.render(this.mainCfg);
      this.fileGrid.setData([]);
      this.treeGrid.updateFromRows([]);
      this._updateSideHeaders();
      this._updateJobBadge();
      this.refreshDerivedStats();
      this.persistActiveConfig();
      this.toggleMobileSidebar(false);
      toast(`Loaded "${p.name}"`, 'info');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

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

    this._setBusy(true);
    this.progress.open('Comparing Folders (F5)');
    try {
      const res = await api.post('/api/compare', { mainCfg: this.mainCfg, persist: true });
      this.rows = res.comparison?.rows || [];
      this.fileGrid.setData(this.rows);
      this.treeGrid.updateFromRows(this.rows);
      this.refreshDerivedStats();
      if (res.soundHint) playSound(res.soundHint);
      if (res.comparison?.cancelled) toast('Comparison stopped.', 'warn');
      else toast(`Compared ${this.rows.length} item(s).`, 'ok');
    } catch (err) {
      toast(`Compare failed: ${err.message}`, 'err', 5000);
    } finally {
      this.progress.close();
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

    if (this.globalCfg?.confirmDlgs?.confirmSyncStart !== false) {
      const ok = await confirmDialog({
        title: 'Start Synchronization (F9)',
        message: `Execute ${opsCount} planned operation(s) (${formatBytes(stats.totalBytes)})?`,
        okLabel: 'Start',
      });
      if (!ok) return;
    }

    this._setBusy(true);
    this.progress.open('Synchronizing (F9)');
    try {
      const res = await api.post('/api/sync', {
        mainCfg: this.mainCfg,
        rows: targetRows,
        jobName: this.activeProfileName || 'MuthuFileSync',
      });
      if (res.soundHint) playSound(res.soundHint);
      const label = res.summary?.resultLabel || 'Completed';
      const kind = res.summary?.result === 'success' ? 'ok' : res.summary?.result === 'error' ? 'err' : 'warn';
      toast(`${label} (${res.summary?.itemsProcessed ?? 0}/${res.summary?.itemsTotal ?? 0} items)`, kind, 4500);
    } catch (err) {
      toast(`Sync failed: ${err.message}`, 'err', 5500);
    } finally {
      this.progress.close();
      this._setBusy(false);
    }
  }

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
      const res = await api.post('/api/sync/resync', { mainCfg: this.mainCfg });
      toast(res.summary?.resultLabel || 'Resync completed', res.summary?.result === 'success' ? 'rc' : 'warn', 4500);
    } catch (err) {
      toast(`Resync failed: ${err.message}`, 'err', 5500);
    } finally {
      this.progress.close();
      this._setBusy(false);
    }
  }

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
        } },
        { label: 'Action\tF11', icon: 'start_sync.png', active: this.viewMode === 'action', onClick: () => {
          this.viewMode = 'action';
          this.fileGrid.setViewMode('action');
          this._updateViewModeIcon();
          this.refreshDerivedStats();
        } },
      ]);
    });

    // Exact MainDialog::onViewFilterContext entry: Save as default
    document.getElementById('btnViewFilterContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Save as default', icon: 'cfg_save.png', onClick: async () => {
          try {
            await api.put('/api/config', {
              config: {
                mainDlg: {
                  ...this.globalCfg.mainDlg,
                  gridViewType: this.viewMode,
                  viewFilterDefault: { ...this.viewFilter },
                },
              },
            });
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
    a.download = `${(this.activeProfileName || 'MuthuFileSync').replace(/[^a-zA-Z0-9_-]/g, '_')}_comparison.csv`;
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
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeContextMenu();
        if (closeTopModal()) return;
        const bar = document.getElementById('searchBar');
        if (!bar.hidden) this.toggleSearchBar(false);
        return;
      }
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
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); this.toggleSearchBar(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); this.saveConfig(false); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); this.newConfig(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); this.openOptionsPlaceholder(); return; }
    });
  }

  // -------------------------------------------------------------------------
  // Logs & Cyan Rclone Menu Dialogs
  // -------------------------------------------------------------------------
  openLogs() {
    const folder = this.mainCfg?.altLogFolderPathPhrase?.trim() || this.globalCfg?.logFolderPhrase || '';
    openLogViewer({ logFolder: folder });
  }

  async openCloudQuotaDialog() {
    const node = document.createElement('div');
    node.innerHTML = `<div style="color:var(--fg-subtle)">Loading configured remotes...</div>`;
    openModal({
      title: 'Check Cloud Quota (rclone about)',
      icon: 'cloud_small.png',
      rclone: true,
      bodyNode: node,
      buttons: [{ label: 'Close' }],
    });

    try {
      const { accounts } = await api.get('/api/cloud/accounts');
      if (!accounts?.length) {
        node.innerHTML = `<div class="rclone-ext">No rclone cloud remotes configured yet. Use the <strong>&#9729;</strong> button on a folder pair to connect a cloud account.</div>`;
        return;
      }

      node.innerHTML = `
        <div class="field-row">
          <label>Select remote</label>
          <div style="display:flex;gap:6px">
            <select id="qRemoteSel" class="select-input" style="flex:1">
              ${accounts.map((a) => `<option value="${escapeHtml(a.spec)}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`).join('')}
            </select>
            <button type="button" class="btn btn-rclone" id="qCheckBtn">Check Quota</button>
          </div>
        </div>
        <div id="qResult" class="rclone-ext" style="margin-top:8px">Click <strong>Check Quota</strong> to run <code>rclone about</code>.</div>
      `;

      const sel = node.querySelector('#qRemoteSel');
      const resEl = node.querySelector('#qResult');
      const run = async () => {
        resEl.textContent = `Querying ${sel.value}...`;
        try {
          const { quota } = await api.get(`/api/cloud/quota?spec=${encodeURIComponent(sel.value)}`);
          resEl.innerHTML = `
            <table class="kv-table">
              <tr><td>Remote</td><td><code>${escapeHtml(quota.spec)}</code></td></tr>
              <tr><td>Total</td><td>${quota.total !== null ? formatBytes(quota.total) : 'Unlimited / N/A'}</td></tr>
              <tr><td>Used</td><td>${quota.used !== null ? formatBytes(quota.used) : 'N/A'}</td></tr>
              <tr><td>Free</td><td>${quota.free !== null ? formatBytes(quota.free) : 'N/A'}</td></tr>
              <tr><td>Trashed</td><td>${quota.trashed !== null ? formatBytes(quota.trashed) : 'N/A'}</td></tr>
            </table>`;
        } catch (err) {
          resEl.innerHTML = `<span style="color:var(--err-fg)">${escapeHtml(err.message)}</span>`;
        }
      };
      node.querySelector('#qCheckBtn').addEventListener('click', run);
      run();
    } catch (err) {
      node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
    }
  }

  async openStorageDiagnostics() {
    const node = document.createElement('div');
    node.innerHTML = `<div>Checking storage roots &amp; permissions...</div>`;
    openModal({
      title: 'Local Storage & SD Card Access',
      icon: 'drive.png',
      rclone: true,
      bodyNode: node,
      buttons: [{ label: 'Close' }],
    });

    try {
      const { diagnostics: d } = await api.get('/api/fs/diagnostics');
      const rows = (d.checks || []).map((c) => `
        <tr>
          <td>${escapeHtml(c.label)}<br><code>${escapeHtml(c.path)}</code></td>
          <td>
            <span class="status-pill ${c.readable ? 'status-ok' : c.exists ? 'status-warn' : 'status-err'}">
              ${c.readable ? (c.writable ? 'Read/Write' : 'Read Only') : c.exists ? 'No Permission' : 'Missing'}
            </span>
          </td>
        </tr>`).join('');
      node.innerHTML = `
        <div class="rclone-ext" style="margin-bottom:10px">${escapeHtml(d.hint)}</div>
        <table class="kv-table">
          <tr><td>Platform</td><td><code>${escapeHtml(d.platform)} (${escapeHtml(d.arch)})${d.isTermux ? ' — Termux' : ''}</code></td></tr>
          ${rows}
        </table>`;
    } catch (err) {
      node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
    }
  }

  async openRcloneInfo() {
    const node = document.createElement('div');
    node.innerHTML = `<div>Querying rclone...</div>`;
    openModal({
      title: 'rclone Version & Config Paths Info',
      icon: 'command_line.png',
      rclone: true,
      bodyNode: node,
      buttons: [{ label: 'Close' }],
    });

    try {
      const info = await api.get('/api/cloud/info');
      node.innerHTML = `
        <table class="kv-table">
          <tr><td>Available</td><td><span class="status-pill ${info.version?.available ? 'status-ok' : 'status-err'}">${info.version?.available ? 'Yes' : 'Not Found'}</span></td></tr>
          <tr><td>Version</td><td><code>${escapeHtml(info.version?.version || 'N/A')}</code></td></tr>
          <tr><td>Binary</td><td><code>${escapeHtml(info.version?.binary || 'N/A')}</code></td></tr>
          <tr><td>Config file</td><td><code>${escapeHtml(info.paths?.configFile || 'N/A')}</code></td></tr>
          <tr><td>Cache dir</td><td><code>${escapeHtml(info.paths?.cacheDir || 'N/A')}</code></td></tr>
          <tr><td>Temp dir</td><td><code>${escapeHtml(info.paths?.tempDir || 'N/A')}</code></td></tr>
        </table>`;
    } catch (err) {
      node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
    }
  }

  // -------------------------------------------------------------------------
  // Help, About & Phase 3 / Phase 4 Placeholder Hooks
  // -------------------------------------------------------------------------
  openHelpModal() {
    openModal({
      title: 'MuthuFileSync — Keyboard Shortcuts',
      icon: 'help.png',
      bodyHtml: `
        <table class="kv-table">
          <tr><td><code>F4</code></td><td>Open Log Viewer (Local &amp; Cloud)</td></tr>
          <tr><td><code>F5</code></td><td>Compare folders</td></tr>
          <tr><td><code>F6</code> / <code>F7</code> / <code>F8</code></td><td>Comparison / Filter / Synchronization settings</td></tr>
          <tr><td><code>F9</code></td><td>Start synchronization</td></tr>
          <tr><td><code>Ctrl+F</code></td><td>Find files in comparison grid</td></tr>
          <tr><td><code>Ctrl+N</code> / <code>Ctrl+S</code></td><td>New / Save configuration profile</td></tr>
          <tr><td><code>Shift+F1</code></td><td>About MuthuFileSync</td></tr>
        </table>`,
      buttons: [{ label: 'Close', className: 'btn-primary' }],
    });
  }

  openAboutModal() {
    openModal({
      title: 'About MuthuFileSync',
      icon: 'about.png',
      size: 'narrow',
      bodyHtml: `
        <div style="text-align:center;padding:8px 0">
          <img src="${iconUrl('FreeFileSync.png')}" alt="" style="width:56px;height:56px;margin-bottom:8px">
          <h2 style="margin:0 0 4px">MuthuFileSync</h2>
          <div style="color:var(--fg-muted);font-size:12.5px;margin-bottom:10px">
            Version <strong>${escapeHtml(this.version.displayVersion || '1.0.0')}</strong>
          </div>
          <div class="rclone-ext" style="text-align:left;font-size:12px">
            Zero-dependency Node.js + Vanilla Web UI port modeled 1:1 on FreeFileSync <strong>${escapeHtml(this.version.baseFfsVersion || '14.14')}</strong>, powered by <code>rclone</code>.<br>
            All Edition features unlocked (parallel ops, portable config, Own SMTP Server).
          </div>
        </div>`,
      buttons: [{ label: 'OK', className: 'btn-primary' }],
    });
  }

  openSettingsPlaceholder(tab = 'cmp', pairIndex = null) {
    const labels = { cmp: 'Comparison Settings (F6)', filter: 'Filter Settings (F7)', sync: 'Synchronization Settings (F8)' };
    openModal({
      title: `${labels[tab] || 'Settings'}${pairIndex !== null ? ` — Pair #${pairIndex + 1}` : ''}`,
      icon: tab === 'cmp' ? 'options_compare.png' : tab === 'filter' ? 'options_filter.png' : 'options_sync.png',
      size: 'narrow',
      bodyHtml: `<p style="margin:0;line-height:1.5">The full 1:1 <strong>${escapeHtml(labels[tab])}</strong> dialog (<code>src/ui/js/sync_cfg.js</code>) mounts here in <strong>Phase 3</strong>.<br><br>You can already use the split dropdown arrows (<code>&#9662;</code>) on the toolbar to switch Compare variant and Sync mode right now.</p>`,
      buttons: [{ label: 'OK', className: 'btn-primary' }],
    });
  }

  async openCloudSetupPlaceholder(pairIdx, side, currentVal) {
    const res = await openCloudSetupDialog({
      initialSpec: currentVal || '',
      title: `Access Online Storage — Pair #${pairIdx + 1} (${side === 'left' ? 'Left' : 'Right'})`,
      parallelOps: this.mainCfg?.rcloneTransfers ?? 4,
    });
    if (!res) return;

    this.onPairPathChange(pairIdx, side, res.spec);
    if (res.parallelOps && res.parallelOps >= 1 && res.parallelOps <= 32) {
      this.mainCfg.rcloneTransfers = res.parallelOps;
      const remoteName = res.spec.includes(':') ? res.spec.slice(0, res.spec.indexOf(':')).toLowerCase() : '';
      if (remoteName) {
        this.mainCfg.deviceParallelOps = this.mainCfg.deviceParallelOps || {};
        if (res.parallelOps > 1) this.mainCfg.deviceParallelOps[`remote:${remoteName}`] = res.parallelOps;
        else delete this.mainCfg.deviceParallelOps[`remote:${remoteName}`];
      }
    }
    this.folderSelector.render(this.mainCfg);
    this.persistActiveConfig();
    toast(`Selected cloud path: ${res.spec}`, 'rc');
  }

  openOptionsPlaceholder() {
    openModal({
      title: 'Options',
      icon: 'settings.png',
      size: 'narrow',
      bodyHtml: `<p style="margin:0;line-height:1.5">The full <strong>Tools → Options</strong> dialog (<code>src/ui/js/options_dlg.js</code>) including sounds, default log folder, confirmation toggles, and <strong>Own SMTP Server</strong> settings mounts here in <strong>Phase 4</strong>.</p>`,
      buttons: [{ label: 'OK', className: 'btn-primary' }],
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new MainDialog();
  window.__mfsApp = app;
  app.init();
});
