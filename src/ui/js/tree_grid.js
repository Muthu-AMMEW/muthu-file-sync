// MuthuFileSync — Left Sidebar Overview Folder Tree
// Mirrors FreeFileSync/Source/ui/tree_grid.cpp

import { escapeHtml, formatBytes, iconUrl } from './shared.js';

export class TreeGrid {
  constructor(tbodyEl, resetBtnEl, callbacks = {}) {
    this.tbodyEl = tbodyEl;
    this.resetBtnEl = resetBtnEl;
    this.cb = callbacks;
    this.selectedFolder = null; // null = all
    this.nodes = [];

    if (this.resetBtnEl) {
      this.resetBtnEl.addEventListener('click', () => {
        this.selectedFolder = null;
        this.resetBtnEl.hidden = true;
        this.render();
        this.cb.onSelectFolder?.(null);
      });
    }
  }

  updateFromRows(rows = []) {
    if (!rows.length) {
      this.nodes = [];
      this.selectedFolder = null;
      if (this.resetBtnEl) this.resetBtnEl.hidden = true;
      this.render();
      return;
    }

    const stats = new Map(); // folderPath -> { folder, items, bytes }
    let totalItems = 0;
    let totalBytes = 0;

    for (const r of rows) {
      if (r.isDir) continue;
      const size = Math.max(r.left?.size || 0, r.right?.size || 0);
      totalItems++;
      totalBytes += size;

      const rel = String(r.relPath || '').replace(/\\/g, '/');
      const slashIdx = rel.indexOf('/');
      const topFolder = slashIdx > 0 ? rel.slice(0, slashIdx) : '';
      const key = topFolder || '.';

      if (!stats.has(key)) {
        stats.set(key, { key, label: topFolder || '(root files)', items: 0, bytes: 0 });
      }
      const entry = stats.get(key);
      entry.items++;
      entry.bytes += size;
    }

    const list = Array.from(stats.values()).sort((a, b) => b.bytes - a.bytes || b.items - a.items);
    this.nodes = list.map((n) => ({
      ...n,
      pct: totalBytes > 0 ? Math.round((n.bytes / totalBytes) * 100) : (totalItems > 0 ? Math.round((n.items / totalItems) * 100) : 0),
    }));
    this.totalItems = totalItems;
    this.totalBytes = totalBytes;
    this.render();
  }

  render() {
    if (!this.nodes.length) {
      this.tbodyEl.innerHTML = `<tr class="empty-row"><td colspan="3">Run Compare (F5) to view overview</td></tr>`;
      return;
    }

    this.tbodyEl.innerHTML = '';

    // Root "All items" row
    const allTr = document.createElement('tr');
    if (this.selectedFolder === null) allTr.classList.add('selected');
    allTr.innerHTML = `
      <td><div class="overview-folder-cell"><img src="${iconUrl('root_folder.png')}" alt=""><span><strong>All</strong></span></div></td>
      <td class="num"><strong>${this.totalItems || 0}</strong></td>
      <td class="num"><strong>${formatBytes(this.totalBytes || 0)}</strong></td>
    `;
    allTr.addEventListener('click', () => {
      this.selectedFolder = null;
      if (this.resetBtnEl) this.resetBtnEl.hidden = true;
      this.render();
      this.cb.onSelectFolder?.(null);
    });
    this.tbodyEl.appendChild(allTr);

    for (const n of this.nodes) {
      const tr = document.createElement('tr');
      if (this.selectedFolder === n.key) tr.classList.add('selected');
      tr.title = `${n.label}: ${n.items} file(s), ${formatBytes(n.bytes)} (${n.pct}%)`;
      tr.innerHTML = `
        <td class="overview-pct-bar">
          <div class="overview-pct-fill" style="width:${n.pct}%"></div>
          <div class="overview-folder-cell">
            <img src="${iconUrl(n.key === '.' ? 'file_plus_16.png' : 'root_folder.png')}" alt="">
            <span>${escapeHtml(n.label)}</span>
          </div>
        </td>
        <td class="num">${n.items}</td>
        <td class="num">${formatBytes(n.bytes)}</td>
      `;
      tr.addEventListener('click', () => {
        this.selectedFolder = this.selectedFolder === n.key ? null : n.key;
        if (this.resetBtnEl) this.resetBtnEl.hidden = this.selectedFolder === null;
        this.render();
        this.cb.onSelectFolder?.(this.selectedFolder);
      });
      this.tbodyEl.appendChild(tr);
    }
  }
}
