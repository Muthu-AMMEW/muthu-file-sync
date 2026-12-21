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
        table: document.getElementById('fileGrid'),
        tbody: document.getElementById('fileGridBody'),
        leftSideHeader: document.getElementById('leftSideHeader'),
        rightSideHeader: document.getElementById('rightSideHeader'),
        sumLeftDirs: document.getElementById('sumLeftDirs'),
        sumLeftFiles: document.getElementById('sumLeftFiles'),
        sumLeftBytes: document.getElementById('sumLeftBytes'),
        sumRightDirs: document.getElementById('sumRightDirs'),
        sumRightFiles: document.getElementById('sumRightFiles'),
        sumRightBytes: document.getElementById('sumRightBytes'),
        sumCenterText: document.getElementById('sumCenterText'),
        searchCount: document.getElementById('searchCount'),
      },
      {
        onRowChanged: () => this.refreshDerivedStats(),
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
      this.applyTheme(this.globalCfg.appColorTheme || 'System');
      this.folderSelector.render(this.mainCfg);
      this.cfgGrid.setProfiles(this.profiles, this.activeProfileId);
      this.fileGrid.setViewMode(this.viewMode);
      this.fileGrid.setViewFilter(this.viewFilter);
      this._updateSideHeaders();
      this._updateViewModeIcon();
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
      case 'toggle-sidebar': this.toggleDesktopSidebar(); break;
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
    document.getElementById('btnTopCancel').addEventListener('click', async () => {
      await api.post('/api/cancel').catch(() => {});
      toast('Stop signal sent.', 'warn');
    });

    document.getElementById('btnCmpSettings').addEventListener('click', () => this.openSettingsPlaceholder('cmp'));
    document.getElementById('btnFilterSettings').addEventListener('click', () => this.openSettingsPlaceholder('filter'));
    document.getElementById('btnSyncSettings').addEventListener('click', () => this.openSettingsPlaceholder('sync'));

    document.getElementById('btnCmpContext').addEventListener('click', (e) => {
      const cur = this.mainCfg?.cmpCfg?.compareVar || 'timeSize';
      openContextMenu(e.currentTarget, [
        { label: 'File time and size', icon: 'cmp_time.png', active: cur === 'timeSize', onClick: () => this.setCompareVariant('timeSize') },
        { label: 'File content', icon: 'cmp_content.png', active: cur === 'content', onClick: () => this.setCompareVariant('content') },
        { label: 'File size', icon: 'cmp_size.png', active: cur === 'size', onClick: () => this.setCompareVariant('size') },
      ]);
    });

    document.getElementById('btnFilterContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Configure filter settings (F7)...', icon: 'options_filter.png', onClick: () => this.openSettingsPlaceholder('filter') },
        { separator: true },
        { label: 'Clear global exclusions', icon: 'reset_sicon.png', onClick: () => {
          this.mainCfg.globalFilter.excludeFilter = '';
          this.persistActiveConfig();
          toast('Cleared global exclude filter.', 'info');
        } },
      ]);
    });

    document.getElementById('btnSyncContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Two way', icon: 'sync_twoway.png', onClick: () => this.setSyncVariant('twoWay') },
        { label: 'Mirror →', icon: 'sync_mirror.png', onClick: () => this.setSyncVariant('mirror') },
        { label: 'Update >', icon: 'sync_update.png', onClick: () => this.setSyncVariant('update') },
        { separator: true },
        { label: 'First Sync / Resync Baseline', icon: 'sync_twoway.png', tag: 'rclone', onClick: () => this.runRcloneResync() },
      ]);
    });
  }

  setCompareVariant(compareVar) {
    this.mainCfg.cmpCfg.compareVar = compareVar;
    this.persistActiveConfig();
    toast(`Compare variant set to: ${compareVar === 'timeSize' ? 'File time and size' : compareVar === 'content' ? 'File content' : 'File size'}`, 'info');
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
    this.persistActiveConfig();
    toast(`Sync mode set to: ${variant === 'twoWay' ? 'Two way' : variant === 'mirror' ? 'Mirror' : 'Update'}`, 'info');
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
    const l = this.mainCfg?.firstPair?.folderPathPhraseLeft?.trim() || 'Left Folder';
    const r = this.mainCfg?.firstPair?.folderPathPhraseRight?.trim() || 'Right Folder';
    this.fileGrid.setSideHeaders(l, r);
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
    document.getElementById('btnCompare').hidden = isBusy;
    document.getElementById('btnTopCancel').hidden = !isBusy;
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

  async runSync() {
    if (this.busy) return;
    if (!this.rows.length) {
      toast('Run Compare (F5) before synchronizing.', 'warn');
      return;
    }

    const stats = this._computeStats();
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
        rows: this.rows,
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

    document.getElementById('btnViewFilterContext').addEventListener('click', (e) => {
      openContextMenu(e.currentTarget, [
        { label: 'Show all categories', icon: 'viewtype_sync_action.png', onClick: () => {
          Object.keys(this.viewFilter).forEach((k) => (this.viewFilter[k] = true));
          this.fileGrid.setViewFilter(this.viewFilter);
          this.refreshDerivedStats();
        } },
        { label: 'Hide equal & excluded', icon: 'cat_equal_sicon.png', onClick: () => {
          this.viewFilter.equal = false;
          this.viewFilter.excluded = false;
          this.fileGrid.setViewFilter(this.viewFilter);
          this.refreshDerivedStats();
        } },
        { separator: true },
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
            toast('Saved current view filter as default.', 'ok');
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

  _computeCountsAndStats() {
    const counts = {
      excluded: 0, equal: 0, conflict: 0,
      leftOnly: 0, rightOnly: 0, leftNewer: 0, rightNewer: 0, different: 0,
      createLeft: 0, createRight: 0, updateLeft: 0, updateRight: 0, deleteLeft: 0, deleteRight: 0, doNothing: 0,
    };
    const stats = { deleteLeft: 0, updateLeft: 0, createLeft: 0, createRight: 0, updateRight: 0, deleteRight: 0, totalBytes: 0 };

    for (const r of this.rows) {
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

  _computeStats() {
    return this._computeCountsAndStats().stats;
  }

  refreshDerivedStats() {
    const { counts, stats } = this._computeCountsAndStats();

    // Update static 7-column symmetric Statistics panel
    document.getElementById('statDelL').textContent = String(stats.deleteLeft);
    document.getElementById('statUpdL').textContent = String(stats.updateLeft);
    document.getElementById('statCreL').textContent = String(stats.createLeft);
    document.getElementById('statData').textContent = formatBytes(stats.totalBytes);
    document.getElementById('statCreR').textContent = String(stats.createRight);
    document.getElementById('statUpdR').textContent = String(stats.updateRight);
    document.getElementById('statDelR').textContent = String(stats.deleteRight);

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
    document.getElementById('btnCloseSidebar').addEventListener('click', () => this.toggleMobileSidebar(false));
    document.getElementById('sidebarBackdrop').addEventListener('click', () => this.toggleMobileSidebar(false));
  }

  toggleMobileSidebar(force) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const open = force !== undefined ? force : !sidebar.classList.contains('mobile-open');
    sidebar.classList.toggle('mobile-open', open);
    backdrop.classList.toggle('active', open);
  }

  toggleDesktopSidebar() {
    if (window.innerWidth <= 960) {
      this.toggleMobileSidebar();
      return;
    }
    document.getElementById('sidebar').classList.toggle('collapsed');
    document.getElementById('mainVSplitter').classList.toggle('hidden');
  }

  resetLayout() {
    const sidebar = document.getElementById('sidebar');
    sidebar.classList.remove('collapsed');
    sidebar.style.width = '270px';
    document.getElementById('mainVSplitter').classList.remove('hidden');
    document.getElementById('panelConfig').style.flex = '0 0 42%';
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

  openCloudSetupPlaceholder(pairIdx, side, currentVal) {
    openModal({
      title: 'Access Online Storage',
      icon: 'cloud.png',
      rclone: true,
      size: 'narrow',
      bodyHtml: `<p style="margin:0 0 8px;line-height:1.5">The full <strong>Access Online Storage</strong> dialog (<code>src/ui/js/cloud_setup.js</code>) with Google Drive, SFTP, FTP, and More Clouds (all <code>rclone config providers</code>) mounts here in <strong>Phase 3</strong>.</p><div class="rclone-ext">Target: Pair #${pairIdx + 1} (${escapeHtml(side)})<br>Current: <code>${escapeHtml(currentVal || '(empty)')}</code><br><br>Tip: You can already type any remote path directly (e.g. <code>gdrive:Backup</code>).</div>`,
      buttons: [{ label: 'OK', className: 'btn-rclone' }],
    });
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
