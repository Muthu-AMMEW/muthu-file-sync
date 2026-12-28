// MuthuFileSync — Center TripleSplitter File Comparison Grid
// Exact 1:1 port of FreeFileSync/Source/ui/file_grid.cpp + triple_splitter.cpp:
// Port & custom extensions ([MFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).
//   Row Number Gutter | Left Rim (Relative path | [Date] | Size) | 10px Sash |
//   Center (Checkbox | Difference | Action) | 10px Sash |
//   Right Rim (Relative path | [Date] | Size)
// Features:
//   - Hierarchical folder group headers + short child names (ItemPathFormat: relative/name/full)
//   - Dynamic row heights with full multi-line path wrapping ("Wrap long names" ON by default)
//   - Exact thousands-separated byte counts with human-readable tooltips
//   - Progressive chunk rendering (NO silent 1,500-row cutoff!)
//   - Overview NavigationMarker (.nav-marked) + scroll-to-node

import { escapeHtml, formatBytes, formatDate, formatDateFull, formatNumber, iconUrl, openContextMenu, openModal } from './shared.js';

export const ACTION_META = {
  SO_CREATE_RIGHT:        { icon: 'so_create_right_sicon.png', label: 'Create right',        desc: 'Create item on right side',        rowClass: 'row-create' },
  SO_CREATE_LEFT:         { icon: 'so_create_left_sicon.png',  label: 'Create left',         desc: 'Create item on left side',         rowClass: 'row-create' },
  SO_OVERWRITE_RIGHT:     { icon: 'so_update_right_sicon.png', label: 'Update right',        desc: 'Update item on right side',        rowClass: 'row-update' },
  SO_OVERWRITE_LEFT:      { icon: 'so_update_left_sicon.png',  label: 'Update left',         desc: 'Update item on left side',         rowClass: 'row-update' },
  SO_DELETE_RIGHT:        { icon: 'so_delete_right_sicon.png', label: 'Delete right',        desc: 'Delete item on right side',        rowClass: 'row-delete' },
  SO_DELETE_LEFT:         { icon: 'so_delete_left_sicon.png',  label: 'Delete left',         desc: 'Delete item on left side',         rowClass: 'row-delete' },
  SO_DO_NOTHING:          { icon: 'so_none_sicon.png',         label: 'Do nothing',          desc: 'Do nothing',                       rowClass: '' },
  SO_EQUAL:               { icon: 'cat_equal_sicon.png',       label: 'Equal',               desc: 'Both sides are equal',             rowClass: 'row-equal' },
  SO_UNRESOLVED_CONFLICT: { icon: 'cat_conflict_small.png',    label: 'Unresolved conflict', desc: 'Conflict — cannot determine sync direction automatically', rowClass: 'row-conflict' },
};

export const CMP_META = {
  FILE_EQUAL:             { icon: 'cat_equal_sicon.png',       label: 'Equal',             desc: 'Both sides are equal' },
  FILE_LEFT_ONLY:         { icon: 'cat_left_only_sicon.png',   label: 'Left only',         desc: 'Item exists on left side only' },
  FILE_RIGHT_ONLY:        { icon: 'cat_right_only_sicon.png',  label: 'Right only',        desc: 'Item exists on right side only' },
  FILE_LEFT_NEWER:        { icon: 'cat_left_newer_sicon.png',  label: 'Left newer',        desc: 'Left side is newer' },
  FILE_RIGHT_NEWER:       { icon: 'cat_right_newer_sicon.png', label: 'Right newer',       desc: 'Right side is newer' },
  FILE_DIFFERENT_CONTENT: { icon: 'cat_different_sicon.png',   label: 'Different content', desc: 'Items have different content' },
  FILE_CONFLICT:          { icon: 'cat_conflict_small.png',    label: 'Conflict',          desc: 'Conflict / ambiguous modification' },
};

// Crisp inline SVGs (Icons.zip has no generic plain file.png or folder.png)
const SVG_FOLDER = `<svg class="g-svg-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4.2l1.4 1.6h7.4v7.9h-13z" fill="#f5c542" stroke="#b38600" stroke-width="1"/></svg>`;
const SVG_FILE = `<svg class="g-svg-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h6.5L13 5v9.5H3z" fill="#f8fafc" stroke="#64748b" stroke-width="1"/><path d="M9.5 1.5V5H13" fill="none" stroke="#64748b" stroke-width="1"/></svg>`;
const SVG_LINK = `<svg class="g-svg-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h6.5L13 5v9.5H3z" fill="#fef3c7" stroke="#b45309" stroke-width="1"/><path d="M5.5 10.5l5-5m0 0H7.5m3 0v3" fill="none" stroke="#0284c7" stroke-width="1.3"/></svg>`;

const CHUNK_SIZE = 400;

function normRel(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

function splitParentAndName(relPath) {
  const norm = normRel(relPath);
  const idx = norm.lastIndexOf('/');
  if (idx === -1) return { parent: '', name: norm };
  return { parent: norm.slice(0, idx), name: norm.slice(idx + 1) };
}

function joinDisplayRoot(root, relPart) {
  const r = String(root || '').trim();
  const rel = normRel(relPart);
  if (!r) return rel;
  if (!rel) return r;
  const isWin = /^[a-zA-Z]:/.test(r) || r.includes('\\');
  const sep = isWin ? '\\' : '/';
  const cleanedRoot = r.replace(/[\\/]+$/, '');
  const formattedRel = isWin ? rel.replace(/\//g, '\\') : rel;
  if (cleanedRoot.endsWith(':')) return `${cleanedRoot}${formattedRel}`;
  return `${cleanedRoot}${sep}${formattedRel}`;
}

function formatGroupParentPrefix(parentDir, baseRoot, useFullPath) {
  const { parent } = splitParentAndName(parentDir);
  if (useFullPath) {
    const full = joinDisplayRoot(baseRoot, parent);
    if (!full) return '';
    const sep = (full.includes('\\') && !full.includes('/')) ? '\\' : '/';
    return full.endsWith(sep) || full.endsWith(':') ? full : `${full}${sep}`;
  }
  if (!parent) return '';
  return `${parent}/`;
}

/**
 * Pure helper: transform filtered & sorted rows into display items
 * (group headers + numbered item rows) matching FreeFileSync ItemPathFormat.
 */
export function buildGroupedDisplayList(sortedRows = [], {
  sortCol = 'name',
  itemPathFormat = 'relative', // 'relative' | 'name' | 'full'
  pairs = [],
} = {}) {
  const useGrouping = sortCol === 'name' && itemPathFormat !== 'name';
  const multiPair = Array.isArray(pairs) && pairs.filter((p) => p && (p.folderPathPhraseLeft || p.folderPathPhraseRight)).length > 1;
  const items = [];

  if (!useGrouping) {
    for (let i = 0; i < sortedRows.length; i++) {
      const row = sortedRows[i];
      const pair = pairs[row.pairIndex] || {};
      const { name } = splitParentAndName(row.relPath);
      const dispL = itemPathFormat === 'name'
        ? name
        : itemPathFormat === 'full'
          ? joinDisplayRoot(pair.folderPathPhraseLeft, row.relPath)
          : normRel(row.relPath);
      const dispR = itemPathFormat === 'name'
        ? name
        : itemPathFormat === 'full'
          ? joinDisplayRoot(pair.folderPathPhraseRight, row.relPath)
          : normRel(row.relPath);
      items.push({
        kind: 'row',
        rowIndex: i + 1,
        row,
        labelLeft: dispL,
        labelRight: dispR,
        grouped: false,
      });
    }
    return items;
  }

  let prevKey = null;
  let groupIdx = -1;

  for (let i = 0; i < sortedRows.length; i++) {
    const row = sortedRows[i];
    const { parent, name } = splitParentAndName(row.relPath);
    const pairIdx = Number(row.pairIndex) || 0;
    const groupKey = `${pairIdx}:${parent}`;
    const pair = pairs[pairIdx] || {};

    if (groupKey !== prevKey) {
      prevKey = groupKey;
      groupIdx++;
      const showGroupHeader = Boolean(parent) || multiPair || itemPathFormat === 'full';
      if (showGroupHeader) {
        const { name: groupLeaf } = parent ? splitParentAndName(parent) : { name: '' };
        const useFull = itemPathFormat === 'full';
        const leftPrefix = formatGroupParentPrefix(parent, pair.folderPathPhraseLeft, useFull);
        const rightPrefix = formatGroupParentPrefix(parent, pair.folderPathPhraseRight, useFull);
        items.push({
          kind: 'group',
          groupKey,
          groupIdx,
          pairIndex: pairIdx,
          parentDir: parent,
          groupName: groupLeaf,
          leftPrefix,
          rightPrefix,
          hasLeft: Boolean(row.left) || !parent,
          hasRight: Boolean(row.right) || !parent,
        });
      }
    }

    items.push({
      kind: 'row',
      rowIndex: i + 1,
      row,
      groupIdx,
      labelLeft: name,
      labelRight: name,
      grouped: Boolean(parent) || multiPair || itemPathFormat === 'full',
    });
  }

  return items;
}

export class FileGrid {
  constructor(elements, callbacks = {}) {
    this.el = elements;
    this.cb = callbacks;
    this.allRows = [];
    this.filteredRows = [];
    this.displayItems = [];
    this.renderedRowCount = 0;
    this.renderedDisplayIdx = 0;
    this.pairs = [];

    this.viewMode = 'action'; // 'action' | 'diff'
    this.itemPathFormat = 'relative'; // 'relative' | 'name' | 'full'
    this.wrapLongNames = true;
    this.sortCol = 'name';
    this.sortAsc = true;
    this.folderFilter = null;
    this.searchText = '';
    this.searchMatchCase = false;
    this.viewFilter = null;
    this.showDateCol = false;
    this.navMarkedIds = new Set();

    this._bindHeaders();
    this._bindScrollProgressive();
    this._applyDateColVisibility();
    this._applyWrapClass();
    this._updateCenterHeaderIcons();
    this._updateSortIndicators();
  }

  _bindHeaders() {
    const hdr = this.el.header;
    if (!hdr) return;

    hdr.querySelectorAll('.sortable').forEach((cell) => {
      cell.addEventListener('click', () => {
        const col = cell.dataset.sort;
        if (this.sortCol === col) this.sortAsc = !this.sortAsc;
        else {
          this.sortCol = col;
          this.sortAsc = col === 'name';
        }
        this._updateSortIndicators();
        this.render();
      });
    });

    const diffHdr = hdr.querySelector('#hdrDiffMode');
    const actHdr = hdr.querySelector('#hdrActionMode');
    if (diffHdr) diffHdr.addEventListener('click', () => this.cb.onSetViewMode?.('diff'));
    if (actHdr) actHdr.addEventListener('click', () => this.cb.onSetViewMode?.('action'));

    hdr.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e, [
        {
          label: 'Relative path',
          checkbox: true,
          checked: this.itemPathFormat === 'relative',
          onClick: () => { this.itemPathFormat = 'relative'; this.render(); },
        },
        {
          label: 'Item name',
          checkbox: true,
          checked: this.itemPathFormat === 'name',
          onClick: () => { this.itemPathFormat = 'name'; this.render(); },
        },
        {
          label: 'Full path',
          checkbox: true,
          checked: this.itemPathFormat === 'full',
          onClick: () => { this.itemPathFormat = 'full'; this.render(); },
        },
        { separator: true },
        {
          label: 'Date',
          checkbox: true,
          checked: this.showDateCol,
          icon: 'time.png',
          onClick: () => {
            this.showDateCol = !this.showDateCol;
            this._applyDateColVisibility();
            this.render();
          },
        },
        {
          label: 'Wrap long names',
          checkbox: true,
          checked: this.wrapLongNames,
          onClick: () => {
            this.wrapLongNames = !this.wrapLongNames;
            this._applyWrapClass();
          },
        },
        { separator: true },
        {
          label: 'Default',
          icon: 'reset_sicon.png',
          onClick: () => {
            this.itemPathFormat = 'relative';
            this.showDateCol = false;
            this.wrapLongNames = true;
            this.sortCol = 'name';
            this.sortAsc = true;
            this._applyDateColVisibility();
            this._applyWrapClass();
            this._updateSortIndicators();
            this.render();
          },
        },
      ]);
    });
  }

  _bindScrollProgressive() {
    const sc = this.el.scroll;
    if (!sc) return;
    sc.addEventListener('scroll', () => {
      if (this.renderedDisplayIdx >= this.displayItems.length) return;
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 320) {
        this._appendChunk(CHUNK_SIZE);
      }
    });
  }

  _applyDateColVisibility() {
    if (!this.el.header) return;
    this.el.header.querySelectorAll('.col-opt-date').forEach((el) => {
      el.hidden = !this.showDateCol;
    });
  }

  _applyWrapClass() {
    if (!this.el.tbody) return;
    this.el.tbody.classList.toggle('no-wrap', !this.wrapLongNames);
  }

  _updateCenterHeaderIcons() {
    if (!this.el.header) return;
    const diffHdr = this.el.header.querySelector('#hdrDiffMode');
    const actHdr = this.el.header.querySelector('#hdrActionMode');
    if (diffHdr) diffHdr.classList.toggle('hdr-inactive', this.viewMode !== 'diff');
    if (actHdr) actHdr.classList.toggle('hdr-inactive', this.viewMode !== 'action');
  }

  _updateSortIndicators() {
    if (!this.el.header) return;
    this.el.header.querySelectorAll('.sortable .sort-ind').forEach((sp) => {
      sp.innerHTML = '';
    });
    const iconName = this.sortAsc ? 'sort_ascending.png' : 'sort_descending.png';
    this.el.header.querySelectorAll(`.sortable[data-sort="${this.sortCol}"] .sort-ind`).forEach((sp) => {
      sp.innerHTML = `<img src="${iconUrl(iconName)}" alt="${this.sortAsc ? '▲' : '▼'}" class="hdr-sort-ico">`;
    });
  }

  setData(rows = [], pairs = []) {
    this.allRows = Array.isArray(rows) ? rows : [];
    this.pairs = Array.isArray(pairs) ? pairs : [];
    this.navMarkedIds.clear();
    this.render();
  }

  setViewMode(mode) {
    this.viewMode = mode === 'diff' ? 'diff' : 'action';
    this._updateCenterHeaderIcons();
    this.render();
  }

  setViewFilter(vf) {
    this.viewFilter = vf;
    this.render();
  }

  setFolderFilter(folderKey) {
    this.folderFilter = folderKey;
    this.render();
  }

  setSearch(text, matchCase = false) {
    this.searchText = String(text || '');
    this.searchMatchCase = Boolean(matchCase);
    this.render();
  }

  clearNavMarker() {
    this.navMarkedIds.clear();
    if (this.el.tbody) {
      this.el.tbody.querySelectorAll('.nav-marked').forEach((el) => el.classList.remove('nav-marked'));
    }
  }

  /**
   * Exact MainDialog::onTreeGridSelection behavior:
   * highlight matching rows with .nav-marked and scroll smoothly (1-row top margin)
   * WITHOUT hiding any other rows.
   */
  navigateToRows(matchingIds = new Set(), leadRowId = null) {
    this.navMarkedIds = matchingIds instanceof Set ? matchingIds : new Set(matchingIds);
    if (!this.el.tbody) return;

    // Locate target display index so progressive rendering loads up to it first
    const targetId = leadRowId || (this.filteredRows.find((r) => this.navMarkedIds.has(r.id))?.id ?? null);
    if (targetId !== null) {
      const targetIdx = this.displayItems.findIndex((it) => it.kind === 'row' && it.row.id === targetId);
      if (targetIdx >= 0 && targetIdx >= this.renderedDisplayIdx) {
        this._appendChunk(targetIdx - this.renderedDisplayIdx + Math.ceil(CHUNK_SIZE / 2));
      }
    }

    // Apply .nav-marked classes on currently rendered rows
    this.el.tbody.querySelectorAll('.grid-row[data-rowid]').forEach((el) => {
      el.classList.toggle('nav-marked', this.navMarkedIds.has(el.dataset.rowid));
    });

    if (targetId !== null && this.el.scroll) {
      const rowEl = this.el.tbody.querySelector(`.grid-row[data-rowid="${CSS.escape(targetId)}"]`);
      if (rowEl) {
        const prev = rowEl.previousElementSibling;
        const marginPx = prev ? Math.min(prev.offsetHeight || 24, 34) : 0;
        const top = Math.max(0, rowEl.offsetTop - marginPx);
        this.el.scroll.scrollTop = top;
      }
    }
  }

  matchesViewFilter(row) {
    const vf = this.viewFilter;
    if (!vf) return true;
    if (row.excluded) return Boolean(vf.excluded);
    if (row.cmpResult === 'FILE_EQUAL') return Boolean(vf.equal);
    if (row.cmpResult === 'FILE_CONFLICT' || row.action === 'SO_UNRESOLVED_CONFLICT') return Boolean(vf.conflict);

    if (this.viewMode === 'diff') {
      switch (row.cmpResult) {
        case 'FILE_LEFT_ONLY': return Boolean(vf.leftOnly);
        case 'FILE_RIGHT_ONLY': return Boolean(vf.rightOnly);
        case 'FILE_LEFT_NEWER': return Boolean(vf.leftNewer);
        case 'FILE_RIGHT_NEWER': return Boolean(vf.rightNewer);
        case 'FILE_DIFFERENT_CONTENT': return Boolean(vf.different);
        default: return true;
      }
    }

    switch (row.action) {
      case 'SO_CREATE_LEFT': return Boolean(vf.createLeft);
      case 'SO_CREATE_RIGHT': return Boolean(vf.createRight);
      case 'SO_OVERWRITE_LEFT': return Boolean(vf.updateLeft);
      case 'SO_OVERWRITE_RIGHT': return Boolean(vf.updateRight);
      case 'SO_DELETE_LEFT': return Boolean(vf.deleteLeft);
      case 'SO_DELETE_RIGHT': return Boolean(vf.deleteRight);
      case 'SO_DO_NOTHING': return Boolean(vf.doNothing);
      default: return true;
    }
  }

  _updateSummaryBar(visible, q) {
    const sumL = this.el.summaryLeft;
    const sumR = this.el.summaryRight;
    let dirs = 0;
    let files = 0;
    for (const r of visible) {
      if (r.isDir) dirs++;
      else files++;
    }
    if (sumL) {
      sumL.textContent = `${formatNumber(dirs)} ${dirs === 1 ? 'directory' : 'directories'} | ${formatNumber(files)} ${files === 1 ? 'file' : 'files'} (${formatNumber(visible.length)} total)`;
    }
    if (sumR) {
      const base = `Showing ${formatNumber(visible.length)} of ${formatNumber(this.allRows.length)} items`;
      sumR.textContent = q ? `${base} (${formatNumber(visible.length)} match${visible.length === 1 ? '' : 'es'})` : base;
    }
    if (this.el.searchCount) {
      this.el.searchCount.textContent = q ? `${formatNumber(visible.length)} match(es)` : '';
    }
  }

  _createGroupElement(item) {
    const div = document.createElement('div');
    div.className = `grid-group-row${item.groupIdx % 2 === 1 ? ' grp-alt' : ''}`;
    div.dataset.groupKey = item.groupKey;

    const buildGroupPane = (prefix, side) => {
      const title = `${prefix}${item.groupName}`;
      return `
        <div class="g-group-pane g-group-${side}" title="${escapeHtml(title)}">
          ${prefix ? `<span class="g-group-parent">${escapeHtml(prefix)}</span>` : ''}
          ${item.groupName ? `${SVG_FOLDER}<span class="g-group-name">${escapeHtml(item.groupName)}</span>` : ''}
        </div>
      `;
    };

    div.innerHTML = `
      <div class="g-rownum g-rownum-grp" aria-hidden="true"></div>
      ${buildGroupPane(item.leftPrefix, 'left')}
      <div class="g-sash-gap"></div>
      <div class="g-group-center"></div>
      <div class="g-sash-gap"></div>
      ${buildGroupPane(item.rightPrefix, 'right')}
    `;
    return div;
  }

  _createRowElement(item) {
    const row = item.row;
    const div = document.createElement('div');
    div.className = 'grid-row';
    div.dataset.rowid = row.id;

    const actMeta = ACTION_META[row.action] || ACTION_META.SO_DO_NOTHING;
    const cmpMeta = CMP_META[row.cmpResult] || CMP_META.FILE_EQUAL;

    if (row.excluded) div.classList.add('row-excluded');
    else if (actMeta.rowClass) div.classList.add(actMeta.rowClass);
    if (this.navMarkedIds.has(row.id)) div.classList.add('nav-marked');
    if (item.grouped) div.classList.add('is-grouped-child');
    if (item.groupIdx !== undefined && item.groupIdx % 2 === 1) div.classList.add('grp-alt');

    const itemSvg = row.isDir ? SVG_FOLDER : row.isSymlink ? SVG_LINK : SVG_FILE;
    const canCheck = !row.excluded && row.action !== 'SO_EQUAL';
    const isDiffView = this.viewMode === 'diff';

    // [MFS-EXT:START human-size-display] Compact KB/MB/GB in Size column (numeric sorting preserved) — DO NOT revert to raw bytes on FreeFileSync upgrade
    const leftSizeTxt = row.left ? (row.isDir ? '' : row.isSymlink ? '<Symlink>' : formatBytes(row.left.size)) : '';
    const rightSizeTxt = row.right ? (row.isDir ? '' : row.isSymlink ? '<Symlink>' : formatBytes(row.right.size)) : '';
    // [MFS-EXT:END human-size-display]

    // [MFS-EXT:START grid-tooltip-and-tap] Exact bytes/path/date hover tooltip + Mobile single-tap Size details popup — DO NOT remove on FreeFileSync upgrade
    const pair = this.pairs[row.pairIndex] || {};
    const buildSideDetails = (side) => {
      const root = side === 'right' ? pair.folderPathPhraseRight : pair.folderPathPhraseLeft;
      const meta = side === 'right' ? row.right : row.left;
      const fullPath = joinDisplayRoot(root, row.relPath) || row.relPath;
      if (!meta) {
        return { fullPath, lines: ['<Item not existing>'], status: 'missing', exactBytes: '', shortSize: '', dateStr: '' };
      }
      if (row.isSymlink) {
        const dateStr = meta.mtimeMs ? formatDateFull(meta.mtimeMs) : '';
        return { fullPath, lines: ['<Symlink>', ...(dateStr ? [`Date: ${dateStr}`] : [])], status: 'symlink', exactBytes: '', shortSize: '<Symlink>', dateStr };
      }
      if (row.isDir) {
        const dateStr = meta.mtimeMs ? formatDateFull(meta.mtimeMs) : '';
        return { fullPath, lines: ['<Folder>', ...(dateStr ? [`Date: ${dateStr}`] : [])], status: 'dir', exactBytes: '', shortSize: '', dateStr };
      }
      const shortSize = formatBytes(meta.size);
      const exactBytes = `${formatNumber(meta.size)} bytes`;
      const dateStr = meta.mtimeMs ? formatDateFull(meta.mtimeMs) : '';
      return {
        fullPath,
        lines: [`Size: ${shortSize} (${exactBytes})`, ...(dateStr ? [`Date: ${dateStr}`] : [])],
        status: 'file',
        exactBytes,
        shortSize,
        dateStr,
      };
    };
    const leftDet = buildSideDetails('left');
    const rightDet = buildSideDetails('right');
    const leftTip = `${leftDet.fullPath}\n  ${leftDet.lines.join('\n  ')}`;
    const rightTip = `${rightDet.fullPath}\n  ${rightDet.lines.join('\n  ')}`;

    const showDetailsPopup = (side) => {
      const det = side === 'right' ? rightDet : leftDet;
      const sideLabel = side === 'right' ? 'Right' : 'Left';
      openModal({
        title: `${sideLabel} Item Details`,
        icon: row.isDir ? 'root_folder.png' : 'data.png',
        size: 'narrow',
        bodyHtml: `
          <div class="mfs-item-detail-box">
            <table class="kv-table">
              <tr><td>Full path</td><td><code>${escapeHtml(det.fullPath)}</code></td></tr>
              ${det.status === 'missing'
                ? `<tr><td>Status</td><td>&lt;Item not existing&gt;</td></tr>`
                : det.status === 'symlink'
                  ? `<tr><td>Type</td><td>&lt;Symlink&gt;</td></tr>${det.dateStr ? `<tr><td>Modified</td><td>${escapeHtml(det.dateStr)}</td></tr>` : ''}`
                  : det.status === 'dir'
                    ? `<tr><td>Type</td><td>Folder</td></tr>${det.dateStr ? `<tr><td>Modified</td><td>${escapeHtml(det.dateStr)}</td></tr>` : ''}`
                    : `<tr><td>Size</td><td><strong>${escapeHtml(det.shortSize)}</strong> (${escapeHtml(det.exactBytes)})</td></tr>
                       ${det.dateStr ? `<tr><td>Modified</td><td>${escapeHtml(det.dateStr)}</td></tr>` : ''}`}
              <tr><td>Difference</td><td>${escapeHtml(cmpMeta.desc || cmpMeta.label)}</td></tr>
              <tr><td>Action</td><td>${escapeHtml(actMeta.desc || actMeta.label)}</td></tr>
            </table>
          </div>`,
        buttons: [{ label: 'Close', className: 'btn-primary' }],
      });
    };

    const mobileLeftSizeHtml = row.left && !row.isDir ? `<div class="g-mobile-size" data-side="left">${escapeHtml(leftSizeTxt)}</div>` : '';
    const mobileRightSizeHtml = row.right && !row.isDir ? `<div class="g-mobile-size" data-side="right">${escapeHtml(rightSizeTxt)}</div>` : '';
    // [MFS-EXT:END grid-tooltip-and-tap]

    div.innerHTML = `
      <div class="g-rownum">${item.rowIndex}</div>
      <div class="g-pane g-left${row.left ? '' : ' side-missing'}" title="${escapeHtml(leftTip)}">
        <div class="g-path">${row.left ? `${itemSvg}<div class="g-path-text"><span>${escapeHtml(item.labelLeft)}</span>${mobileLeftSizeHtml}</div>` : ''}</div>
        ${this.showDateCol ? `<div class="g-date">${row.left && !row.isDir ? escapeHtml(formatDate(row.left.mtimeMs)) : ''}</div>` : ''}
        <div class="g-size" data-side="left" title="${escapeHtml(leftTip)}">${escapeHtml(leftSizeTxt)}</div>
      </div>
      <div class="g-sash-gap"></div>
      <div class="g-center">
        <div class="g-c-chk" title="Include / Exclude item">${canCheck ? `<input type="checkbox" class="action-chk" ${row.selected ? 'checked' : ''} aria-label="Include item">` : ''}</div>
        <div class="g-c-diff${isDiffView ? '' : ' g-c-dim'}" title="${escapeHtml(cmpMeta.desc || cmpMeta.label)}"><img src="${iconUrl(cmpMeta.icon)}" alt="${escapeHtml(cmpMeta.label)}"></div>
        <div class="g-c-act${isDiffView ? ' g-c-dim' : ''}" title="${escapeHtml(actMeta.desc || actMeta.label)}"><img src="${iconUrl(actMeta.icon)}" alt="${escapeHtml(actMeta.label)}"></div>
      </div>
      <div class="g-sash-gap"></div>
      <div class="g-pane g-right${row.right ? '' : ' side-missing'}" title="${escapeHtml(rightTip)}">
        <div class="g-path">${row.right ? `${itemSvg}<div class="g-path-text"><span>${escapeHtml(item.labelRight)}</span>${mobileRightSizeHtml}</div>` : ''}</div>
        ${this.showDateCol ? `<div class="g-date">${row.right && !row.isDir ? escapeHtml(formatDate(row.right.mtimeMs)) : ''}</div>` : ''}
        <div class="g-size" data-side="right" title="${escapeHtml(rightTip)}">${escapeHtml(rightSizeTxt)}</div>
      </div>
    `;

    // [MFS-EXT:START grid-tooltip-and-tap] Single-tap Size opens details popup (no long-press context-menu conflict)
    div.querySelectorAll('.g-mobile-size, .g-size').forEach((sizeEl) => {
      sizeEl.addEventListener('click', (e) => {
        if (window.innerWidth > 720 && sizeEl.classList.contains('g-size')) return;
        const side = sizeEl.dataset.side === 'right' ? 'right' : 'left';
        const meta = side === 'right' ? row.right : row.left;
        if (!meta || row.isDir) return;
        e.stopPropagation();
        showDetailsPopup(side);
      });
    });
    // [MFS-EXT:END grid-tooltip-and-tap]

    const chk = div.querySelector('.action-chk');
    if (chk) {
      chk.addEventListener('click', (e) => {
        e.stopPropagation();
        row.selected = chk.checked;
        this.cb.onRowChanged?.(row);
      });
    }

    div.querySelector('.g-center').addEventListener('click', (e) => {
      if (e.target === chk) return;
      this._openRowActionMenu(e, row, row.left ? 'left' : 'right');
    });
    div.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const clickedRight = Boolean(e.target.closest('.g-right'));
      const clickedLeft = Boolean(e.target.closest('.g-left'));
      const side = clickedRight ? 'right' : clickedLeft ? 'left' : (row.left ? 'left' : 'right');
      this._openRowActionMenu(e, row, side);
    });

    return div;
  }

  _appendChunk(count = CHUNK_SIZE) {
    const host = this.el.tbody;
    if (!host) return;
    const oldMore = host.querySelector('.grid-load-more');
    if (oldMore) oldMore.remove();

    const end = Math.min(this.displayItems.length, this.renderedDisplayIdx + count);
    const frag = document.createDocumentFragment();
    for (let i = this.renderedDisplayIdx; i < end; i++) {
      const it = this.displayItems[i];
      if (it.kind === 'group') {
        frag.appendChild(this._createGroupElement(it));
      } else {
        frag.appendChild(this._createRowElement(it));
        this.renderedRowCount++;
      }
    }
    this.renderedDisplayIdx = end;
    host.appendChild(frag);

    if (this.renderedDisplayIdx < this.displayItems.length) {
      const rem = this.filteredRows.length - this.renderedRowCount;
      const moreBtn = document.createElement('div');
      moreBtn.className = 'grid-load-more';
      moreBtn.innerHTML = `<button type="button" class="btn">Showing ${formatNumber(this.renderedRowCount)} of ${formatNumber(this.filteredRows.length)} items — Show more (${formatNumber(rem)} left)</button>`;
      moreBtn.querySelector('button').addEventListener('click', () => this._appendChunk(CHUNK_SIZE * 2));
      host.appendChild(moreBtn);
    }
  }

  render() {
    const q = this.searchMatchCase ? this.searchText : this.searchText.toLowerCase();

    const visible = this.allRows.filter((row) => {
      if (this.folderFilter) {
        const rel = normRel(row.relPath);
        if (this.folderFilter === '.') {
          if (rel.includes('/')) return false;
        } else if (rel !== this.folderFilter && !rel.startsWith(`${this.folderFilter}/`)) {
          return false;
        }
      }
      if (!this.matchesViewFilter(row)) return false;
      if (q) {
        const hay = this.searchMatchCase ? row.relPath : row.relPath.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    visible.sort((a, b) => {
      let cmp = 0;
      switch (this.sortCol) {
        case 'leftSize': cmp = (a.left?.size ?? -1) - (b.left?.size ?? -1); break;
        case 'rightSize': cmp = (a.right?.size ?? -1) - (b.right?.size ?? -1); break;
        case 'leftDate': cmp = (a.left?.mtimeMs || 0) - (b.left?.mtimeMs || 0); break;
        case 'rightDate': cmp = (a.right?.mtimeMs || 0) - (b.right?.mtimeMs || 0); break;
        case 'name':
        default: {
          const pCmp = (Number(a.pairIndex) || 0) - (Number(b.pairIndex) || 0);
          if (pCmp !== 0) { cmp = pCmp; break; }
          const pa = splitParentAndName(a.relPath);
          const pb = splitParentAndName(b.relPath);
          const dCmp = pa.parent.localeCompare(pb.parent, undefined, { numeric: true, sensitivity: 'base' });
          cmp = dCmp !== 0 ? dCmp : pa.name.localeCompare(pb.name, undefined, { numeric: true, sensitivity: 'base' });
          break;
        }
      }
      return this.sortAsc ? cmp : -cmp;
    });

    this.filteredRows = visible;
    this.displayItems = buildGroupedDisplayList(visible, {
      sortCol: this.sortCol,
      itemPathFormat: this.itemPathFormat,
      pairs: this.pairs,
    });
    this.renderedRowCount = 0;
    this.renderedDisplayIdx = 0;

    this._updateSummaryBar(visible, q);

    const host = this.el.tbody;
    if (!host) return;
    host.innerHTML = '';
    this._applyWrapClass();

    // Empty grid keeps full-height TripleSplitter sash rails visible (matching native FFS)
    if (this.allRows.length === 0 || visible.length === 0) {
      return;
    }

    this._appendChunk(CHUNK_SIZE);
  }

  // Exact MainDialog::onGridContextRim entries + Customize context menu externalApps
  _openRowActionMenu(event, row, preferredSide = 'left') {
    const setAct = (action) => {
      row.action = action;
      row.excluded = false;
      row.selected = action !== 'SO_DO_NOTHING' && action !== 'SO_EQUAL' && action !== 'SO_UNRESOLVED_CONFLICT';
      this.cb.onRowChanged?.(row);
      this.render();
    };

    const items = [];
    const rightAct = row.left ? (row.right ? 'SO_OVERWRITE_RIGHT' : 'SO_CREATE_RIGHT') : 'SO_DELETE_RIGHT';
    const leftAct = row.right ? (row.left ? 'SO_OVERWRITE_LEFT' : 'SO_CREATE_LEFT') : 'SO_DELETE_LEFT';
    const nonEqual = row.action !== 'SO_EQUAL';

    items.push({ label: 'Set direction: ->\tAlt+Right', icon: ACTION_META[rightAct].icon, disabled: !nonEqual, active: row.action === rightAct, onClick: () => setAct(rightAct) });
    items.push({ label: 'Set direction: -\tAlt+Down', icon: 'so_none_sicon.png', disabled: !nonEqual, active: row.action === 'SO_DO_NOTHING', onClick: () => setAct('SO_DO_NOTHING') });
    items.push({ label: 'Set direction: <-\tAlt+Left', icon: ACTION_META[leftAct].icon, disabled: !nonEqual, active: row.action === leftAct, onClick: () => setAct(leftAct) });
    items.push({ separator: true });
    items.push({ label: 'Include via filter', icon: 'filter_include.png', onClick: () => this.cb.onFilterPhrase?.(row.relPath, true) });
    items.push({ label: 'Exclude via filter', icon: 'filter_exclude.png', onClick: () => this.cb.onFilterPhrase?.(row.relPath, false) });
    items.push({
      label: row.selected ? 'Exclude temporarily\tSpace' : 'Include temporarily\tSpace',
      icon: row.selected ? 'checkbox_false.png' : 'checkbox_true.png',
      onClick: () => {
        row.selected = !row.selected;
        this.cb.onRowChanged?.(row);
        this.render();
      },
    });
    items.push({ separator: true });
    items.push({
      label: 'Synchronize selection\tEnter',
      icon: 'start_sync_selection.png',
      disabled: !row.selected || row.action === 'SO_EQUAL' || row.action === 'SO_DO_NOTHING',
      onClick: () => this.cb.onSyncSelection?.([row]),
    });

    const extApps = this.cb.getExternalApps?.() || [];
    const targetSide = (preferredSide === 'right' && row.right) ? 'right' : (row.left ? 'left' : (row.right ? 'right' : null));
    if (extApps.length > 0) {
      items.push({ separator: true });
      extApps.forEach((app, idx) => {
        const label = String(app?.description || '').trim() || String(app?.cmdLine || '').trim();
        if (!label) return;
        items.push({
          label,
          icon: idx === 0 ? 'file_manager.png' : 'command_line.png',
          disabled: !targetSide,
          onClick: () => this.cb.onRunExternalApp?.(idx, row, targetSide),
        });
      });
    }
    openContextMenu(event, items);
  }
}
