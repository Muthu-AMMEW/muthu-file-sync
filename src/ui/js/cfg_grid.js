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
    this.cb = callbacks;
    this.profiles = [];
    this.selectedId = '';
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

    this.tbodyEl.innerHTML = '';
    for (const p of this.profiles) {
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
