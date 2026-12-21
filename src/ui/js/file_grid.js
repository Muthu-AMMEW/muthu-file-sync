// MuthuFileSync — Center 7-Column Symmetric File Comparison Grid
// Mirrors FreeFileSync/Source/ui/file_grid.cpp

import { escapeHtml, formatBytes, formatDate, iconUrl, openContextMenu } from './shared.js';

export const ACTION_META = {
  SO_CREATE_RIGHT:       { icon: 'so_create_right_sicon.png', label: 'Create right',       rowClass: 'row-create' },
  SO_CREATE_LEFT:        { icon: 'so_create_left_sicon.png',  label: 'Create left',        rowClass: 'row-create' },
  SO_OVERWRITE_RIGHT:    { icon: 'so_update_right_sicon.png', label: 'Update right',       rowClass: 'row-update' },
  SO_OVERWRITE_LEFT:     { icon: 'so_update_left_sicon.png',  label: 'Update left',        rowClass: 'row-update' },
  SO_DELETE_RIGHT:       { icon: 'so_delete_right_sicon.png', label: 'Delete right',       rowClass: 'row-delete' },
  SO_DELETE_LEFT:        { icon: 'so_delete_left_sicon.png',  label: 'Delete left',        rowClass: 'row-delete' },
  SO_DO_NOTHING:         { icon: 'so_none_sicon.png',         label: 'Do nothing',         rowClass: '' },
  SO_EQUAL:              { icon: 'cat_equal_sicon.png',       label: 'Equal',              rowClass: 'row-equal' },
  SO_UNRESOLVED_CONFLICT:{ icon: 'cat_conflict_small.png',    label: 'Unresolved conflict',rowClass: 'row-conflict' },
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

    this._bindHeaders();
  }

  _bindHeaders() {
    const thead = this.el.table.querySelector('thead');
    thead.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (this.sortCol === col) this.sortAsc = !this.sortAsc;
        else {
          this.sortCol = col;
          this.sortAsc = true;
        }
        this._updateSortIndicators();
        this.render();
      });
    });
  }

  _updateSortIndicators() {
    const thead = this.el.table.querySelector('thead');
    thead.querySelectorAll('th.sortable .sort-ind').forEach((sp) => (sp.textContent = ''));
    thead.querySelectorAll(`th.sortable[data-sort="${this.sortCol}"] .sort-ind`).forEach((sp) => {
      sp.textContent = this.sortAsc ? '▲' : '▼';
    });
  }

  setSideHeaders(leftLabel, rightLabel) {
    if (this.el.leftSideHeader) this.el.leftSideHeader.textContent = leftLabel || 'Left Folder';
    if (this.el.rightSideHeader) this.el.rightSideHeader.textContent = rightLabel || 'Right Folder';
  }

  setData(rows = []) {
    this.allRows = Array.isArray(rows) ? rows : [];
    this.render();
  }

  setViewMode(mode) {
    this.viewMode = mode === 'diff' ? 'diff' : 'action';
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

    // Sort
    visible.sort((a, b) => {
      let cmp = 0;
      switch (this.sortCol) {
        case 'leftSize': cmp = (a.left?.size || -1) - (b.left?.size || -1); break;
        case 'rightSize': cmp = (a.right?.size || -1) - (b.right?.size || -1); break;
        case 'leftDate': cmp = (a.left?.mtimeMs || 0) - (b.left?.mtimeMs || 0); break;
        case 'rightDate': cmp = (a.right?.mtimeMs || 0) - (b.right?.mtimeMs || 0); break;
        case 'action': cmp = String(a.action).localeCompare(String(b.action)); break;
        case 'name':
        default:
          cmp = String(a.relPath).localeCompare(String(b.relPath), undefined, { sensitivity: 'base' });
      }
      return this.sortAsc ? cmp : -cmp;
    });

    this.filteredRows = visible;
    this._updateSummaryBar(visible);

    if (this.el.searchCount) {
      this.el.searchCount.textContent = q ? `${visible.length} match(es)` : '';
    }

    const tbody = this.el.tbody;
    tbody.innerHTML = '';

    if (this.allRows.length === 0) {
      tbody.innerHTML = `
        <tr class="grid-empty-row">
          <td colspan="7">
            <div class="empty-state">
              <img src="${iconUrl('FreeFileSync.png')}" alt="">
              <div>Select left and right folders above, then press <strong>Compare (F5)</strong>.</div>
            </div>
          </td>
        </tr>`;
      return;
    }

    if (visible.length === 0) {
      tbody.innerHTML = `
        <tr class="grid-empty-row">
          <td colspan="7">
            <div class="empty-state">
              <div>No items match the current view or search filter.</div>
            </div>
          </td>
        </tr>`;
      return;
    }

    const slice = visible.slice(0, MAX_RENDER_ROWS);
    const frag = document.createDocumentFragment();

    for (const row of slice) {
      const tr = document.createElement('tr');
      const actMeta = ACTION_META[row.action] || ACTION_META.SO_DO_NOTHING;
      const cmpMeta = CMP_META[row.cmpResult] || CMP_META.FILE_EQUAL;

      if (row.excluded) tr.classList.add('row-excluded');
      else if (actMeta.rowClass) tr.classList.add(actMeta.rowClass);
      if (!row.left || !row.right) tr.classList.add('row-missing');

      const fileIcon = row.isDir ? 'root_folder.png' : 'file_plus_16.png';
      const centerIcon = this.viewMode === 'diff' ? cmpMeta.icon : actMeta.icon;
      const centerTip = this.viewMode === 'diff' ? cmpMeta.label : actMeta.label;
      const canCheck = !row.excluded && row.action !== 'SO_EQUAL';

      tr.innerHTML = `
        <td class="${row.left ? '' : 'cell-side-missing'}" title="${escapeHtml(row.relPath)}">
          ${row.left ? `<div class="cell-name"><img src="${iconUrl(fileIcon)}" alt=""><span>${escapeHtml(row.relPath)}</span></div>` : ''}
        </td>
        <td class="num ${row.left ? '' : 'cell-side-missing'}">${row.left && !row.isDir ? formatBytes(row.left.size) : ''}</td>
        <td class="num col-l-date ${row.left ? '' : 'cell-side-missing'}">${row.left ? formatDate(row.left.mtimeMs) : ''}</td>
        <td class="cell-action" title="${escapeHtml(centerTip)} — Click for action menu">
          <div class="action-pill">
            ${canCheck ? `<input type="checkbox" class="action-chk" ${row.selected ? 'checked' : ''} aria-label="Include item">` : ''}
            <img src="${iconUrl(centerIcon)}" alt="${escapeHtml(centerTip)}">
          </div>
        </td>
        <td class="${row.right ? '' : 'cell-side-missing'}" title="${escapeHtml(row.relPath)}">
          ${row.right ? `<div class="cell-name"><img src="${iconUrl(fileIcon)}" alt=""><span>${escapeHtml(row.relPath)}</span></div>` : ''}
        </td>
        <td class="num ${row.right ? '' : 'cell-side-missing'}">${row.right && !row.isDir ? formatBytes(row.right.size) : ''}</td>
        <td class="num col-r-date ${row.right ? '' : 'cell-side-missing'}">${row.right ? formatDate(row.right.mtimeMs) : ''}</td>
      `;

      const chk = tr.querySelector('.action-chk');
      if (chk) {
        chk.addEventListener('click', (e) => {
          e.stopPropagation();
          row.selected = chk.checked;
          this.cb.onRowChanged?.(row);
        });
      }

      tr.querySelector('.cell-action').addEventListener('click', (e) => {
        if (e.target === chk) return;
        this._openRowActionMenu(e, row);
      });

      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._openRowActionMenu(e, row);
      });

      frag.appendChild(tr);
    }

    tbody.appendChild(frag);

    if (visible.length > MAX_RENDER_ROWS) {
      const note = document.createElement('tr');
      note.innerHTML = `<td colspan="7" style="text-align:center;color:var(--fg-subtle);padding:8px">Showing first ${MAX_RENDER_ROWS} of ${visible.length} rows. Use Overview or Find (Ctrl+F) to narrow results.</td>`;
      tbody.appendChild(note);
    }
  }

  _openRowActionMenu(event, row) {
    const setAct = (action) => {
      row.action = action;
      row.excluded = false;
      row.selected = action !== 'SO_DO_NOTHING' && action !== 'SO_EQUAL' && action !== 'SO_UNRESOLVED_CONFLICT';
      this.cb.onRowChanged?.(row);
      this.render();
    };

    const items = [];
    if (row.left) {
      items.push({ label: 'Copy / Update → Right', icon: row.right ? 'so_update_right_sicon.png' : 'so_create_right_sicon.png', active: row.action === 'SO_CREATE_RIGHT' || row.action === 'SO_OVERWRITE_RIGHT', onClick: () => setAct(row.right ? 'SO_OVERWRITE_RIGHT' : 'SO_CREATE_RIGHT') });
    }
    if (row.right) {
      items.push({ label: 'Copy / Update ← Left', icon: row.left ? 'so_update_left_sicon.png' : 'so_create_left_sicon.png', active: row.action === 'SO_CREATE_LEFT' || row.action === 'SO_OVERWRITE_LEFT', onClick: () => setAct(row.left ? 'SO_OVERWRITE_LEFT' : 'SO_CREATE_LEFT') });
    }
    items.push({ separator: true });
    if (row.left) {
      items.push({ label: 'Delete Left', icon: 'so_delete_left_sicon.png', active: row.action === 'SO_DELETE_LEFT', onClick: () => setAct('SO_DELETE_LEFT') });
    }
    if (row.right) {
      items.push({ label: 'Delete Right', icon: 'so_delete_right_sicon.png', active: row.action === 'SO_DELETE_RIGHT', onClick: () => setAct('SO_DELETE_RIGHT') });
    }
    items.push({ separator: true });
    items.push({ label: 'Do nothing', icon: 'so_none_sicon.png', active: row.action === 'SO_DO_NOTHING', onClick: () => setAct('SO_DO_NOTHING') });
    items.push({
      label: row.selected ? 'Deselect item' : 'Select item',
      icon: row.selected ? 'checkbox_false.png' : 'checkbox_true.png',
      onClick: () => {
        row.selected = !row.selected;
        this.cb.onRowChanged?.(row);
        this.render();
      },
    });
    openContextMenu(event, items);
  }

  _updateSummaryBar(visibleRows) {
    let lDirs = 0, lFiles = 0, lBytes = 0;
    let rDirs = 0, rFiles = 0, rBytes = 0;
    for (const r of visibleRows) {
      if (r.left) {
        if (r.isDir) lDirs++;
        else { lFiles++; lBytes += r.left.size || 0; }
      }
      if (r.right) {
        if (r.isDir) rDirs++;
        else { rFiles++; rBytes += r.right.size || 0; }
      }
    }
    if (this.el.sumLeftDirs) this.el.sumLeftDirs.textContent = String(lDirs);
    if (this.el.sumLeftFiles) this.el.sumLeftFiles.textContent = String(lFiles);
    if (this.el.sumLeftBytes) this.el.sumLeftBytes.textContent = formatBytes(lBytes);
    if (this.el.sumRightDirs) this.el.sumRightDirs.textContent = String(rDirs);
    if (this.el.sumRightFiles) this.el.sumRightFiles.textContent = String(rFiles);
    if (this.el.sumRightBytes) this.el.sumRightBytes.textContent = formatBytes(rBytes);
    if (this.el.sumCenterText) {
      this.el.sumCenterText.textContent = this.allRows.length
        ? `${visibleRows.length} / ${this.allRows.length} items shown`
        : 'Ready';
    }
  }
}
