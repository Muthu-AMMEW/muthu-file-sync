// MuthuFileSync — Left Sidebar Configuration Panel (Saved Profiles)
// Mirrors FreeFileSync/Source/ui/cfg_grid.cpp + MainDialog::onCfgGridContext

import { escapeHtml, formatDate, iconUrl, openContextMenu } from './shared.js';

function statusIconForResult(res) {
  if (res === 'success') return 'msg_success.png';
  if (res === 'warning') return 'msg_warning.png';
  if (res === 'error' || res === 'cancelled') return 'msg_error.png';
  return '';
}

export class CfgGrid {
  constructor(tbodyEl, callbacks = {}) {
    this.tbodyEl = tbodyEl;
    this.theadEl = tbodyEl?.closest('table')?.querySelector('thead') || null;
    this.cb = callbacks;
    this.profiles = [];
    this.selectedId = '';
    this.sortCol = 'name';
    this.sortAsc = true;
    this._bindHeader();
    this._updateSortIndicators();
  }

  _bindHeader() {
    if (!this.theadEl) return;
    this.theadEl.querySelectorAll('th[data-sort]').forEach((th) => {
      th.classList.add('sortable');
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (this.sortCol === col) this.sortAsc = !this.sortAsc;
        else {
          this.sortCol = col;
          this.sortAsc = col === 'name';
        }
        this._updateSortIndicators();
        this.render();
      });
    });
    this.theadEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e, [
        {
          label: 'Default',
          icon: 'reset_sicon.png',
          onClick: () => {
            this.sortCol = 'name';
            this.sortAsc = true;
            this._updateSortIndicators();
            this.render();
          },
        },
      ]);
    });
  }

  _updateSortIndicators() {
    if (!this.theadEl) return;
    this.theadEl.querySelectorAll('th .sort-ind').forEach((sp) => { sp.innerHTML = ''; });
    const iconName = this.sortAsc ? 'sort_ascending.png' : 'sort_descending.png';
    const active = this.theadEl.querySelector(`th[data-sort="${this.sortCol}"] .sort-ind`);
    if (active) {
      active.innerHTML = `<img src="${iconUrl(iconName)}" alt="${this.sortAsc ? '▲' : '▼'}" class="hdr-sort-ico">`;
    }
  }

  setProfiles(profiles = [], selectedId = '') {
    this.profiles = Array.isArray(profiles) ? profiles : [];
    this.selectedId = selectedId || '';
    this.render();
  }

  render() {
    if (!this.profiles.length) {
      this.tbodyEl.innerHTML = `<tr class="empty-row"><td colspan="3">No saved profiles</td></tr>`;
      return;
    }

    const sorted = this.profiles.slice().sort((a, b) => {
      let cmp = 0;
      if (this.sortCol === 'lastSync') {
        const ta = a.lastSyncTime ? Date.parse(a.lastSyncTime) || 0 : 0;
        const tb = b.lastSyncTime ? Date.parse(b.lastSyncTime) || 0 : 0;
        cmp = ta - tb;
      } else if (this.sortCol === 'status') {
        const rank = (r) => (r === 'error' || r === 'cancelled' ? 3 : r === 'warning' ? 2 : r === 'success' ? 1 : 0);
        cmp = rank(a.lastSyncResult) - rank(b.lastSyncResult);
      } else {
        cmp = String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' });
      }
      if (cmp === 0) cmp = String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' });
      return this.sortAsc ? cmp : -cmp;
    });

    this.tbodyEl.innerHTML = '';
    for (const p of sorted) {
      const tr = document.createElement('tr');
      if (p.id === this.selectedId) tr.classList.add('selected');
      tr.title = `${p.name} (${p.pairCount || 1} pair(s))`;
      const lastSync = p.lastSyncTime ? formatDate(p.lastSyncTime) : '—';
      const stIcon = statusIconForResult(p.lastSyncResult);
      tr.innerHTML = `
        <td class="col-name">${escapeHtml(p.name)}</td>
        <td class="col-sync" style="color:var(--fg-subtle);font-size:11px">${escapeHtml(lastSync)}</td>
        <td class="col-status" title="${escapeHtml(p.lastSyncResult || 'No log')}">
          ${stIcon ? `<img src="${iconUrl(stIcon)}" alt="">` : ''}
        </td>
      `;
      tr.addEventListener('click', () => {
        this.selectedId = p.id;
        this.render();
        this.cb.onLoadProfile?.(p);
      });
      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openContextMenu(e, [
          { label: 'Open', icon: 'cfg_load.png', onClick: () => this.cb.onLoadProfile?.(p) },
          { label: 'Show log', icon: 'log_file.png', onClick: () => this.cb.onShowLogs?.(p) },
          { separator: true },
          { label: 'Delete', icon: 'delete_permanently.png', onClick: () => this.cb.onDeleteProfile?.(p) },
        ]);
      });
      this.tbodyEl.appendChild(tr);
    }
  }
}
