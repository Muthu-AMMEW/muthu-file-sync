// MuthuFileSync — Center TripleSplitter File Comparison Grid
// Exact 1:1 port of FreeFileSync/Source/ui/file_grid.cpp + triple_splitter.cpp:
//   Left Rim (Relative path | [Date] | Size) | 10px Sash |
//   Center (Checkbox | Difference | Action)  | 10px Sash |
//   Right Rim (Relative path | [Date] | Size)

import { escapeHtml, formatBytes, formatDate, iconUrl, openContextMenu } from './shared.js';

export const ACTION_META = {
  SO_CREATE_RIGHT:        { icon: 'so_create_right_sicon.png', label: 'Create right',        rowClass: 'row-create' },
  SO_CREATE_LEFT:         { icon: 'so_create_left_sicon.png',  label: 'Create left',         rowClass: 'row-create' },
  SO_OVERWRITE_RIGHT:     { icon: 'so_update_right_sicon.png', label: 'Update right',        rowClass: 'row-update' },
  SO_OVERWRITE_LEFT:      { icon: 'so_update_left_sicon.png',  label: 'Update left',         rowClass: 'row-update' },
  SO_DELETE_RIGHT:        { icon: 'so_delete_right_sicon.png', label: 'Delete right',        rowClass: 'row-delete' },
  SO_DELETE_LEFT:         { icon: 'so_delete_left_sicon.png',  label: 'Delete left',         rowClass: 'row-delete' },
  SO_DO_NOTHING:          { icon: 'so_none_sicon.png',         label: 'Do nothing',          rowClass: '' },
  SO_EQUAL:               { icon: 'cat_equal_sicon.png',       label: 'Equal',               rowClass: 'row-equal' },
  SO_UNRESOLVED_CONFLICT: { icon: 'cat_conflict_small.png',    label: 'Unresolved conflict', rowClass: 'row-conflict' },
};

export const CMP_META = {
  FILE_EQUAL:             { icon: 'cat_equal_sicon.png',       label: 'Equal' },
  FILE_LEFT_ONLY:         { icon: 'cat_left_only_sicon.png',   label: 'Left only' },
  FILE_RIGHT_ONLY:        { icon: 'cat_right_only_sicon.png',  label: 'Right only' },
  FILE_LEFT_NEWER:        { icon: 'cat_left_newer_sicon.png',  label: 'Left newer' },
  FILE_RIGHT_NEWER:       { icon: 'cat_right_newer_sicon.png', label: 'Right newer' },
  FILE_DIFFERENT_CONTENT: { icon: 'cat_different_sicon.png',   label: 'Different content' },
  FILE_CONFLICT:          { icon: 'cat_conflict_small.png',    label: 'Conflict' },
};

const MAX_RENDER_ROWS = 1500;

export class FileGrid {
  constructor(elements, callbacks = {}) {
    this.el = elements;
    this.cb = callbacks;
    this.allRows = [];
    this.filteredRows = [];
    this.viewMode = 'action'; // 'action' | 'diff'
    this.sortCol = 'name';
    this.sortAsc = true;
    this.folderFilter = null;
    this.searchText = '';
    this.searchMatchCase = false;
    this.viewFilter = null;
    this.showDateCol = false;

    this._bindHeaders();
    this._applyDateColVisibility();
    this._updateCenterHeaderIcons();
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
          label: this.showDateCol ? 'Hide Date column' : 'Show Date column',
          icon: 'time.png',
          onClick: () => {
            this.showDateCol = !this.showDateCol;
            this._applyDateColVisibility();
            this.render();
          },
        },
      ]);
    });
  }

  _applyDateColVisibility() {
    if (!this.el.header) return;
    this.el.header.querySelectorAll('.col-opt-date').forEach((el) => {
      el.hidden = !this.showDateCol;
    });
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
    this.el.header.querySelectorAll('.sortable .sort-ind').forEach((sp) => (sp.textContent = ''));
    this.el.header.querySelectorAll(`.sortable[data-sort="${this.sortCol}"] .sort-ind`).forEach((sp) => {
      sp.textContent = this.sortAsc ? '▲' : '▼';
    });
  }

  setData(rows = []) {
    this.allRows = Array.isArray(rows) ? rows : [];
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

  render() {
    const q = this.searchMatchCase ? this.searchText : this.searchText.toLowerCase();

    const visible = this.allRows.filter((row) => {
      if (this.folderFilter) {
        const rel = String(row.relPath || '').replace(/\\/g, '/');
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
        case 'leftSize': cmp = (a.left?.size || -1) - (b.left?.size || -1); break;
        case 'rightSize': cmp = (a.right?.size || -1) - (b.right?.size || -1); break;
        case 'leftDate': cmp = (a.left?.mtimeMs || 0) - (b.left?.mtimeMs || 0); break;
        case 'rightDate': cmp = (a.right?.mtimeMs || 0) - (b.right?.mtimeMs || 0); break;
        case 'name':
        default:
          cmp = String(a.relPath).localeCompare(String(b.relPath), undefined, { sensitivity: 'base' });
      }
      return this.sortAsc ? cmp : -cmp;
    });

    this.filteredRows = visible;
    if (this.el.searchCount) {
      this.el.searchCount.textContent = q ? `${visible.length} match(es)` : '';
    }

    const host = this.el.tbody;
    host.innerHTML = '';

    // Empty grid keeps clean full-height TripleSplitter sash rails visible (matching native FFS)
    if (this.allRows.length === 0 || visible.length === 0) {
      return;
    }

    const slice = visible.slice(0, MAX_RENDER_ROWS);
    const frag = document.createDocumentFragment();

    for (const row of slice) {
      const div = document.createElement('div');
      div.className = 'grid-row';
      const actMeta = ACTION_META[row.action] || ACTION_META.SO_DO_NOTHING;
      const cmpMeta = CMP_META[row.cmpResult] || CMP_META.FILE_EQUAL;

      if (row.excluded) div.classList.add('row-excluded');
      else if (actMeta.rowClass) div.classList.add(actMeta.rowClass);

      const fileIcon = row.isDir ? 'root_folder.png' : 'file_plus_16.png';
      const canCheck = !row.excluded && row.action !== 'SO_EQUAL';
      const isDiffView = this.viewMode === 'diff';

      div.innerHTML = `
        <div class="g-pane g-left${row.left ? '' : ' side-missing'}" title="${escapeHtml(row.relPath)}">
          <div class="g-path">${row.left ? `<img src="${iconUrl(fileIcon)}" alt=""><span>${escapeHtml(row.relPath)}</span>` : ''}</div>
          ${this.showDateCol ? `<div class="g-date">${row.left ? formatDate(row.left.mtimeMs) : ''}</div>` : ''}
          <div class="g-size">${row.left && !row.isDir ? formatBytes(row.left.size) : ''}</div>
        </div>
        <div class="g-sash-gap"></div>
        <div class="g-center" title="${escapeHtml(isDiffView ? cmpMeta.label : actMeta.label)} — Click/Right-click">
          <div class="g-c-chk">${canCheck ? `<input type="checkbox" class="action-chk" ${row.selected ? 'checked' : ''} aria-label="Include item">` : ''}</div>
          <div class="g-c-diff${isDiffView ? '' : ' g-c-dim'}"><img src="${iconUrl(cmpMeta.icon)}" alt="${escapeHtml(cmpMeta.label)}"></div>
          <div class="g-c-act${isDiffView ? ' g-c-dim' : ''}"><img src="${iconUrl(actMeta.icon)}" alt="${escapeHtml(actMeta.label)}"></div>
        </div>
        <div class="g-sash-gap"></div>
        <div class="g-pane g-right${row.right ? '' : ' side-missing'}" title="${escapeHtml(row.relPath)}">
          <div class="g-path">${row.right ? `<img src="${iconUrl(fileIcon)}" alt=""><span>${escapeHtml(row.relPath)}</span>` : ''}</div>
          ${this.showDateCol ? `<div class="g-date">${row.right ? formatDate(row.right.mtimeMs) : ''}</div>` : ''}
          <div class="g-size">${row.right && !row.isDir ? formatBytes(row.right.size) : ''}</div>
        </div>
      `;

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

      frag.appendChild(div);
    }

    host.appendChild(frag);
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
