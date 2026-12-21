// MuthuFileSync — Left Sidebar Configuration Panel (Saved Profiles)
// Mirrors FreeFileSync/Source/ui/cfg_grid.cpp

import { escapeHtml, formatDate, openContextMenu } from './shared.js';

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
      this.tbodyEl.innerHTML = `<tr class="empty-row"><td colspan="2">No saved profiles</td></tr>`;
      return;
    }

    this.tbodyEl.innerHTML = '';
    for (const p of this.profiles) {
      const tr = document.createElement('tr');
      if (p.id === this.selectedId) tr.classList.add('selected');
      tr.title = `${p.name} (${p.pairCount || 1} pair(s))`;
      const lastSync = p.lastSyncTime ? formatDate(p.lastSyncTime) : '—';
      tr.innerHTML = `
        <td class="col-name">${escapeHtml(p.name)}</td>
        <td class="col-sync" style="color:var(--fg-subtle);font-size:11px">${escapeHtml(lastSync)}</td>
      `;
      tr.addEventListener('click', () => {
        this.selectedId = p.id;
        this.render();
        this.cb.onLoadProfile?.(p);
      });
      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openContextMenu(e, [
          { label: 'Open profile', icon: 'cfg_load.png', onClick: () => this.cb.onLoadProfile?.(p) },
          { separator: true },
          { label: 'Delete profile', icon: 'delete_permanently.png', onClick: () => this.cb.onDeleteProfile?.(p) },
        ]);
      });
      this.tbodyEl.appendChild(tr);
    }
  }
}
