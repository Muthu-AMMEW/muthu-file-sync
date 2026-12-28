// MuthuFileSync — Left Sidebar Configuration Panel (Saved Profiles)
// Mirrors FreeFileSync/Source/ui/cfg_grid.cpp + MainDialog::onCfgGridContext
// Includes: relative "Last sync" (HH:MM today / N days), overdue red highlight,
// notes icon & tooltip, rich Log column tooltip, and clickable Log status icon.

import { escapeHtml, formatBytes, formatDurationFull, formatNumber, iconUrl, openContextMenu } from './shared.js';

function statusIconForResult(res) {
  if (res === 'success') return 'msg_success.png';
  if (res === 'warning') return 'msg_warning.png';
  if (res === 'error' || res === 'cancelled') return 'msg_error.png';
  return '';
}

function getResultLabel(res) {
  if (res === 'success') return 'Completed successfully';
  if (res === 'warning') return 'Completed with warnings';
  if (res === 'error') return 'Completed with errors';
  if (res === 'cancelled') return 'Stopped';
  return '';
}

// Exact port of GridDataCfg::getDaysPast() (cfg_grid.cpp:349-368)
function getDaysPast(isoOrMs) {
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return 0;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const last = new Date(d.getTime());
  last.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((now.getTime() - last.getTime()) / 86400000));
}

function formatLastSyncShort(isoOrMs) {
  if (!isoOrMs) return { text: '—', daysPast: -1 };
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return { text: '—', daysPast: -1 };
  const daysPast = getDaysPast(d);
  if (daysPast === 0) {
    const pad = (v) => String(v).padStart(2, '0');
    return { text: `${pad(d.getHours())}:${pad(d.getMinutes())}`, daysPast: 0 };
  }
  return { text: daysPast === 1 ? '1 day' : `${daysPast} days`, daysPast };
}

function buildLogTooltip(p) {
  if (!p?.lastSyncResult) return 'No sync log yet';
  const lines = [getResultLabel(p.lastSyncResult) || p.lastSyncResult];
  const st = p.lastSyncStats;
  if (st && typeof st === 'object') {
    if (st.errors > 0) lines.push(`  Errors: ${formatNumber(st.errors)}`);
    if (st.warnings > 0) lines.push(`  Warnings: ${formatNumber(st.warnings)}`);
    lines.push(`  Items processed: ${formatNumber(st.itemsProcessed || 0)} (${formatBytes(st.bytesProcessed || 0)})`);
    lines.push(`  Total time: ${formatDurationFull(st.durationMs || 0)}`);
    if (st.logFileName) lines.push(`  Log: ${st.logFileName}`);
  }
  return lines.join('\n');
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
    this.syncOverdueDays = 7;
    this._bindHeader();
    this._updateSortIndicators();
  }

  setSyncOverdueDays(days) {
    const n = parseInt(days, 10);
    if (Number.isFinite(n) && n >= 0) this.syncOverdueDays = n;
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

      const nameTip = p.notes ? `${p.name} (${p.pairCount || 1} pair(s))\n${p.notes}` : `${p.name} (${p.pairCount || 1} pair(s))`;
      const syncInfo = formatLastSyncShort(p.lastSyncTime);
      const isOverdue = this.syncOverdueDays > 0 && syncInfo.daysPast >= this.syncOverdueDays;
      const syncTip = p.lastSyncTime ? new Date(p.lastSyncTime).toLocaleString() : 'Never synced';
      const stIcon = statusIconForResult(p.lastSyncResult);
      const logTip = buildLogTooltip(p);
      const notesHtml = p.notes ? `<img src="${iconUrl('notes.png')}" alt="" class="cfg-notes-ico" title="${escapeHtml(p.notes)}">` : '';

      tr.innerHTML = `
        <td class="col-name" title="${escapeHtml(nameTip)}">${escapeHtml(p.name)}${notesHtml}</td>
        <td class="col-sync${isOverdue ? ' cfg-overdue' : ''}" title="${escapeHtml(syncTip)}" style="font-size:11px;${isOverdue ? '' : 'color:var(--fg-subtle)'}">${escapeHtml(syncInfo.text)}</td>
        <td class="col-status${stIcon ? ' clickable' : ''}" title="${escapeHtml(logTip)}">
          ${stIcon ? `<img src="${iconUrl(stIcon)}" alt="">` : ''}
        </td>
      `;

      const statusTd = tr.querySelector('.col-status');
      if (stIcon && statusTd) {
        statusTd.addEventListener('click', (e) => {
          e.stopPropagation();
          this.cb.onShowLogs?.(p);
        });
      }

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
