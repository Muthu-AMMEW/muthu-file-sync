// PearlFileSync — Left Sidebar Overview Recursive Folder Tree
// Strict 1:1 port of FreeFileSync/Source/ui/tree_grid.h, tree_grid_attr.h, tree_grid.cpp
// + MainDialog::onTreeGridSelection (scroll + .nav-marked) & onTreeGridContext (no fake Rename/Delete).

import { escapeHtml, formatBytes, formatNumber, iconUrl, openContextMenu } from './shared.js';

// Exact 12-color level cycle from tree_grid.cpp:665-684
export const LEVEL_COLORS = Object.freeze([
  '#ccccff', '#ccffcc', '#ffff99', '#dddddd',
  '#ffccff', '#99ffcc', '#cccc99', '#ffcccc',
  '#ccff99', '#ffffcc', '#ccffff', '#ffcc99',
]);

// Crisp inline SVGs (Icons.zip has no generic plain folder.png / file.png)
const SVG_DIR = `<svg class="ov-svg-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4.2l1.4 1.6h7.4v7.9h-13z" fill="#f5c542" stroke="#b38600" stroke-width="1"/></svg>`;
const SVG_FILE = `<svg class="ov-svg-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h6.5L13 5v9.5H3z" fill="#f8fafc" stroke="#64748b" stroke-width="1"/><path d="M9.5 1.5V5H13" fill="none" stroke="#64748b" stroke-width="1"/></svg>`;

function normRel(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

function getFileExt(relPath) {
  const base = normRel(relPath).split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 && dot < base.length - 1 ? base.slice(dot + 1) : '';
}

function getLeafName(p) {
  const cleaned = String(p || '').trim().replace(/[\\/]+$/, '');
  if (!cleaned) return '';
  const idx = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  return idx >= 0 && idx < cleaned.length - 1 ? cleaned.slice(idx + 1) : cleaned;
}

function shortPairDisplayName(pair, pairIndex) {
  const l = getLeafName(pair?.folderPathPhraseLeft);
  const r = getLeafName(pair?.folderPathPhraseRight);
  if (l && r) return l.toLowerCase() === r.toLowerCase() ? l : `${l} | ${r}`;
  return l || r || `Pair ${pairIndex + 1}`;
}

export function naturalCompare(a, b) {
  return String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Exact port of calcPercentage() from tree_grid.cpp:137-172:
 * distributes integer remainder to items with largest fractional remainders
 * so sibling percentages always sum to 100 (or all 0 when bytesTotal === 0).
 */
export function calcPercentage(workList) {
  if (!Array.isArray(workList) || workList.length === 0) return;
  let bytesTotal = 0;
  for (const item of workList) bytesTotal += Math.max(0, Number(item.bytes) || 0);

  if (bytesTotal === 0) {
    for (const item of workList) item.percent = 0;
    return;
  }

  let remaining = 100;
  for (const item of workList) {
    const b = Math.max(0, Number(item.bytes) || 0);
    item.percent = Math.floor((b * 100) / bytesTotal);
    remaining -= item.percent;
  }

  const count = Math.min(Math.max(0, remaining), workList.length);
  if (count > 0) {
    const indexed = workList.map((item, idx) => ({
      idx,
      rem: (Math.max(0, Number(item.bytes) || 0) * 100) % bytesTotal,
    }));
    indexed.sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; i < count; i++) {
      workList[indexed[i].idx].percent += 1;
    }
  }
}

function makeContainer(pairIndex, relPath, name) {
  return {
    pairIndex,
    relPath,
    name,
    bytesGross: 0,
    bytesNet: 0,
    itemCountGross: 0,
    itemCountNet: 0,
    filesAndLinks: [],
    dirRow: null,
    subDirs: new Map(), // childName -> Container
    showFilesNode: false,
    isActive: true,
    nodeKey: `${pairIndex}:${relPath}`,
  };
}

function getAllContainerRows(cont, out = []) {
  if (cont.dirRow) out.push(cont.dirRow);
  for (const f of cont.filesAndLinks) out.push(f);
  for (const sub of cont.subDirs.values()) getAllContainerRows(sub, out);
  return out;
}

/**
 * Exact recursive build matching TreeView::extractVisibleSubtree, compressNode,
 * getChildren, and applySubView from tree_grid.cpp.
 */
export function buildTreeModel(rows = [], pairs = [], {
  matchesFilter = () => true,
  sortCol = 'bytes', // 'folder' | 'itemCount' | 'bytes'
  sortAsc = false,
  expandedKeys = new Set(),
} = {}) {
  // Determine non-empty folder pairs
  const pairIndicesWithPaths = [];
  if (Array.isArray(pairs) && pairs.length > 0) {
    pairs.forEach((p, idx) => {
      if (p && (String(p.folderPathPhraseLeft || '').trim() || String(p.folderPathPhraseRight || '').trim())) {
        pairIndicesWithPaths.push(idx);
      }
    });
  }
  const nonEmptyPairSet = new Set(pairIndicesWithPaths);
  for (const r of rows) {
    nonEmptyPairSet.add(Number(r.pairIndex) || 0);
  }
  const nonEmptyPairIndices = Array.from(nonEmptyPairSet).sort((a, b) => a - b);
  const isSinglePair = nonEmptyPairIndices.length <= 1;

  // Build raw container hierarchy per pair
  const rawRoots = new Map();
  for (const pIdx of nonEmptyPairIndices) {
    const pObj = pairs[pIdx] || {};
    const root = makeContainer(pIdx, '', shortPairDisplayName(pObj, pIdx));
    root.leftPath = pObj.folderPathPhraseLeft || '';
    root.rightPath = pObj.folderPathPhraseRight || '';
    rawRoots.set(pIdx, root);
  }

  for (const r of rows) {
    const pIdx = Number(r.pairIndex) || 0;
    if (!rawRoots.has(pIdx)) rawRoots.set(pIdx, makeContainer(pIdx, '', `Pair ${pIdx + 1}`));
    const root = rawRoots.get(pIdx);
    const rel = normRel(r.relPath);
    if (!rel) continue;
    const parts = rel.split('/');

    let cur = root;
    let accPath = '';
    const dirDepth = r.isDir ? parts.length : parts.length - 1;
    for (let i = 0; i < dirDepth; i++) {
      const seg = parts[i];
      accPath = accPath ? `${accPath}/${seg}` : seg;
      if (!cur.subDirs.has(seg)) {
        cur.subDirs.set(seg, makeContainer(pIdx, accPath, seg));
      }
      cur = cur.subDirs.get(seg);
    }

    if (r.isDir) {
      cur.dirRow = r;
      cur.isActive = !r.excluded && r.action !== 'SO_DO_NOTHING';
    } else {
      cur.filesAndLinks.push(r);
    }
  }

  // Recursive extractVisibleSubtree + compressNode
  function extract(cont) {
    let bytesNet = 0;
    let itemCountNet = 0;
    const visibleFiles = [];

    for (const f of cont.filesAndLinks) {
      if (matchesFilter(f)) {
        if (!f.isSymlink) {
          bytesNet += Math.max(f.left?.size || 0, f.right?.size || 0);
        }
        itemCountNet++;
        visibleFiles.push(f);
      }
    }

    let bytesGross = bytesNet;
    let itemCountGross = itemCountNet;
    const visibleSubDirs = [];

    for (const sub of cont.subDirs.values()) {
      const included = sub.dirRow ? matchesFilter(sub.dirRow) : false;
      const pruned = extract(sub);
      if (included) pruned.itemCountGross += 1;

      if (!included && pruned.subDirs.length === 0 && !pruned.showFilesNode) {
        continue;
      }

      bytesGross += pruned.bytesGross;
      itemCountGross += pruned.itemCountGross;
      visibleSubDirs.push(pruned);
    }

    // compressNode(): hide redundant Files leaf when there are no visible subfolders
    const showFilesNode = visibleSubDirs.length > 0 && itemCountNet > 0;

    return {
      pairIndex: cont.pairIndex,
      relPath: cont.relPath,
      name: cont.name,
      leftPath: cont.leftPath || '',
      rightPath: cont.rightPath || '',
      nodeKey: cont.nodeKey,
      dirRow: cont.dirRow,
      isActive: cont.dirRow ? (!cont.dirRow.excluded && cont.dirRow.selected !== false) : true,
      bytesNet,
      bytesGross,
      itemCountNet,
      itemCountGross,
      visibleFiles,
      subDirs: visibleSubDirs,
      showFilesNode,
      allVisibleRows() {
        const list = [];
        if (this.dirRow && matchesFilter(this.dirRow)) list.push(this.dirRow);
        for (const f of this.visibleFiles) list.push(f);
        for (const s of this.subDirs) list.push(...s.allVisibleRows());
        return list;
      },
      allDescendantRows() {
        return getAllContainerRows(cont, []);
      },
    };
  }

  const sortLevel = (list) => {
    list.sort((lhs, rhs) => {
      if (sortCol === 'folder') {
        // Exact tree_grid.cpp:181-185: Files node ALWAYS LAST regardless of asc/desc
        if (lhs.type === 'files' && rhs.type !== 'files') return 1;
        if (rhs.type === 'files' && lhs.type !== 'files') return -1;
        const cmp = naturalCompare(lhs.label, rhs.label);
        return sortAsc ? cmp : -cmp;
      }
      if (sortCol === 'itemCount') {
        const cmp = lhs.itemCount - rhs.itemCount;
        return cmp !== 0 ? (sortAsc ? cmp : -cmp) : naturalCompare(lhs.label, rhs.label);
      }
      // bytes (Size)
      const cmp = lhs.bytes - rhs.bytes;
      return cmp !== 0 ? (sortAsc ? cmp : -cmp) : naturalCompare(lhs.label, rhs.label);
    });
  };

  function getChildren(nodeCont, level) {
    const out = [];
    for (const sub of nodeCont.subDirs) {
      const hasChildren = sub.subDirs.length > 0 || sub.showFilesNode;
      out.push({
        type: 'folder',
        level,
        key: sub.nodeKey,
        label: sub.name,
        pairIndex: sub.pairIndex,
        relPath: sub.relPath,
        bytes: sub.bytesGross,
        itemCount: sub.itemCountGross,
        percent: 0,
        status: !hasChildren ? 'empty' : (expandedKeys.has(sub.nodeKey) ? 'expanded' : 'reduced'),
        isActive: sub.isActive,
        cont: sub,
      });
    }
    if (nodeCont.showFilesNode) {
      out.push({
        type: 'files',
        level,
        key: `${nodeCont.nodeKey}::files`,
        label: 'Files',
        pairIndex: nodeCont.pairIndex,
        relPath: nodeCont.relPath,
        bytes: nodeCont.bytesNet,
        itemCount: nodeCont.itemCountNet,
        percent: 0,
        status: 'empty',
        isActive: true,
        files: nodeCont.visibleFiles,
        cont: nodeCont,
      });
    }
    calcPercentage(out);
    sortLevel(out);
    return out;
  }

  const visibleRoots = [];
  for (const pIdx of nonEmptyPairIndices) {
    const r = extract(rawRoots.get(pIdx));
    if (r.subDirs.length > 0 || r.showFilesNode || r.visibleFiles.length > 0) {
      visibleRoots.push(r);
    }
  }

  const flat = [];
  if (isSinglePair) {
    if (visibleRoots.length === 1) {
      flat.push(...getChildren(visibleRoots[0], 0));
    }
  } else {
    for (const r of visibleRoots) {
      const hasChildren = r.subDirs.length > 0 || r.showFilesNode;
      flat.push({
        type: 'root',
        level: 0,
        key: r.nodeKey,
        label: r.name,
        pairIndex: r.pairIndex,
        relPath: '',
        leftPath: r.leftPath,
        rightPath: r.rightPath,
        bytes: r.bytesGross,
        itemCount: r.itemCountGross,
        percent: 0,
        status: !hasChildren ? 'empty' : (expandedKeys.has(r.nodeKey) ? 'expanded' : 'reduced'),
        isActive: true,
        cont: r,
      });
    }
    calcPercentage(flat);
    sortLevel(flat);
  }

  // Expand nodes whose keys are in expandedKeys (preserving state across updates!)
  for (let i = 0; i < flat.length; i++) {
    const line = flat[i];
    if ((line.type === 'root' || line.type === 'folder') && line.status === 'expanded') {
      const kids = getChildren(line.cont, line.level + 1);
      if (kids.length > 0) {
        flat.splice(i + 1, 0, ...kids);
      } else {
        line.status = 'empty';
      }
    }
  }

  return flat;
}

export class TreeGrid {
  constructor(tableEl, tbodyEl, resetBtnEl, callbacks = {}) {
    this.tableEl = tableEl;
    this.tbodyEl = tbodyEl;
    this.resetBtnEl = resetBtnEl;
    this.cb = callbacks;

    this.rows = [];
    this.pairs = [];
    this.matchesFilter = () => true;
    this.flatNodes = [];
    this.expandedKeys = new Set();
    this.selectedKey = null;

    // Overview preferences matching tree_grid_attr.h defaults
    this.showPercentBar = true;
    this.showItemsCol = true;
    this.showSizeCol = true;
    this.sortCol = 'bytes';
    this.sortAsc = false;

    if (this.resetBtnEl) {
      this.resetBtnEl.hidden = true;
      this.resetBtnEl.addEventListener('click', () => {
        this.selectedKey = null;
        this.resetBtnEl.hidden = true;
        this.render();
        this.cb.onClearSelection?.();
      });
    }

    this._bindHeaders();
    this._bindKeyboard();
    this._applyColumnVisibility();
    this._updateSortIndicators();
  }

  applyPrefs(prefs = {}) {
    if (typeof prefs.showPercentBar === 'boolean') this.showPercentBar = prefs.showPercentBar;
    if (typeof prefs.showItemsCol === 'boolean') this.showItemsCol = prefs.showItemsCol;
    if (typeof prefs.showSizeCol === 'boolean') this.showSizeCol = prefs.showSizeCol;
    if (prefs.lastSortColumn === 'folder' || prefs.lastSortColumn === 'itemCount' || prefs.lastSortColumn === 'bytes') {
      this.sortCol = prefs.lastSortColumn;
    }
    if (typeof prefs.lastSortAscending === 'boolean') this.sortAsc = prefs.lastSortAscending;
    this._applyColumnVisibility();
    this._updateSortIndicators();
  }

  getPrefs() {
    return {
      showPercentBar: this.showPercentBar,
      showItemsCol: this.showItemsCol,
      showSizeCol: this.showSizeCol,
      lastSortColumn: this.sortCol,
      lastSortAscending: this.sortAsc,
    };
  }

  _emitPrefs() {
    this.cb.onPrefsChange?.(this.getPrefs());
  }

  _bindHeaders() {
    const thead = this.tableEl?.querySelector('thead');
    if (!thead) return;

    thead.querySelectorAll('th[data-sort]').forEach((th) => {
      th.classList.add('sortable');
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (this.sortCol === col) {
          this.sortAsc = !this.sortAsc;
        } else {
          this.sortCol = col;
          this.sortAsc = col === 'folder'; // exact getDefaultSortDirection()
        }
        this._updateSortIndicators();
        this._rebuildAndRender();
        this._emitPrefs();
      });
    });

    thead.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e, [
        {
          label: 'Percentage',
          checkbox: true,
          checked: this.showPercentBar,
          onClick: () => {
            this.showPercentBar = !this.showPercentBar;
            this.render();
            this._emitPrefs();
          },
        },
        {
          label: 'Folder',
          checkbox: true,
          checked: true,
          disabled: true,
        },
        {
          label: 'Items',
          checkbox: true,
          checked: this.showItemsCol,
          onClick: () => {
            this.showItemsCol = !this.showItemsCol;
            this._applyColumnVisibility();
            this._emitPrefs();
          },
        },
        {
          label: 'Size',
          checkbox: true,
          checked: this.showSizeCol,
          onClick: () => {
            this.showSizeCol = !this.showSizeCol;
            this._applyColumnVisibility();
            this._emitPrefs();
          },
        },
        { separator: true },
        {
          label: 'Default',
          icon: 'reset_sicon.png',
          onClick: () => {
            this.showPercentBar = true;
            this.showItemsCol = true;
            this.showSizeCol = true;
            this.sortCol = 'bytes';
            this.sortAsc = false;
            this._applyColumnVisibility();
            this._updateSortIndicators();
            this._rebuildAndRender();
            this._emitPrefs();
          },
        },
      ]);
    });
  }

  _bindKeyboard() {
    if (!this.tableEl) return;
    this.tableEl.setAttribute('tabindex', '0');
    this.tableEl.addEventListener('keydown', (e) => {
      if (!this.flatNodes.length) return;
      const idx = this.flatNodes.findIndex((n) => n.key === this.selectedKey);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.min(this.flatNodes.length - 1, idx < 0 ? 0 : idx + 1);
        this._selectIndex(next, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = Math.max(0, idx < 0 ? 0 : idx - 1);
        this._selectIndex(prev, true);
      } else if (e.key === 'ArrowLeft' || e.key === '-') {
        if (idx < 0) return;
        e.preventDefault();
        const cur = this.flatNodes[idx];
        if (cur.status === 'expanded') {
          this.expandedKeys.delete(cur.key);
          this._rebuildAndRender();
        } else {
          // Move to parent
          for (let j = idx - 1; j >= 0; j--) {
            if (this.flatNodes[j].level < cur.level) {
              this._selectIndex(j, true);
              break;
            }
          }
        }
      } else if (e.key === 'ArrowRight' || e.key === '+') {
        if (idx < 0) return;
        e.preventDefault();
        const cur = this.flatNodes[idx];
        if (cur.status === 'reduced') {
          this.expandedKeys.add(cur.key);
          this._rebuildAndRender();
        } else if (cur.status === 'expanded' && idx + 1 < this.flatNodes.length) {
          this._selectIndex(idx + 1, true);
        }
      } else if (e.key === ' ') {
        if (idx < 0) return;
        e.preventDefault();
        const cur = this.flatNodes[idx];
        const rows = this._rowsForNode(cur);
        if (!rows.length) return;
        const anySelected = rows.some((r) => r.selected);
        this.cb.onSetTempIncluded?.(rows, !anySelected);
      } else if (e.key === 'Enter') {
        if (idx < 0) return;
        e.preventDefault();
        const cur = this.flatNodes[idx];
        const rows = this._rowsForNode(cur).filter((r) => r.selected && r.action !== 'SO_EQUAL' && r.action !== 'SO_DO_NOTHING');
        if (rows.length) this.cb.onSyncSelection?.(rows);
      }
    });
  }

  _applyColumnVisibility() {
    if (!this.tableEl) return;
    this.tableEl.querySelectorAll('.col-items').forEach((el) => { el.hidden = !this.showItemsCol; });
    this.tableEl.querySelectorAll('.col-bytes').forEach((el) => { el.hidden = !this.showSizeCol; });
  }

  _updateSortIndicators() {
    if (!this.tableEl) return;
    this.tableEl.querySelectorAll('thead .sort-ind').forEach((sp) => { sp.innerHTML = ''; });
    const iconName = this.sortAsc ? 'sort_ascending.png' : 'sort_descending.png';
    const target = this.tableEl.querySelector(`thead th[data-sort="${this.sortCol}"] .sort-ind`);
    if (target) {
      target.innerHTML = `<img src="${iconUrl(iconName)}" alt="${this.sortAsc ? '▲' : '▼'}" class="hdr-sort-ico">`;
    }
  }

  _rowsForNode(node) {
    if (node.type === 'files') return node.files || [];
    return node.cont ? node.cont.allDescendantRows() : [];
  }

  _selectIndex(idx, scrollMain = true) {
    const node = this.flatNodes[idx];
    if (!node) return;
    this.selectedKey = node.key;
    this.tbodyEl.querySelectorAll('tr.selected').forEach((tr) => tr.classList.remove('selected'));
    const tr = this.tbodyEl.querySelector(`tr[data-nodekey="${CSS.escape(node.key)}"]`);
    if (tr) {
      tr.classList.add('selected');
      tr.scrollIntoView({ block: 'nearest' });
    }
    if (scrollMain) {
      const targetRows = node.type === 'files'
        ? (node.files || [])
        : (node.cont ? node.cont.allVisibleRows() : []);
      const ids = new Set(targetRows.map((r) => r.id));
      let leadId = null;
      if (node.type === 'files' && node.files?.length) {
        leadId = node.files[0].id;
      } else if (node.cont?.dirRow && ids.has(node.cont.dirRow.id)) {
        leadId = node.cont.dirRow.id;
      }
      this.cb.onSelectNode?.(node, ids, leadId);
    }
  }

  updateFromRows(rows = [], pairs = [], matchesFilter = null) {
    this.rows = Array.isArray(rows) ? rows : [];
    this.pairs = Array.isArray(pairs) ? pairs : [];
    if (typeof matchesFilter === 'function') this.matchesFilter = matchesFilter;
    this._rebuildAndRender();
  }

  _rebuildAndRender() {
    this.flatNodes = buildTreeModel(this.rows, this.pairs, {
      matchesFilter: this.matchesFilter,
      sortCol: this.sortCol,
      sortAsc: this.sortAsc,
      expandedKeys: this.expandedKeys,
    });
    if (this.selectedKey && !this.flatNodes.some((n) => n.key === this.selectedKey)) {
      this.selectedKey = null;
    }
    this.render();
  }

  render() {
    if (!this.tbodyEl) return;
    const colSpan = 1 + (this.showItemsCol ? 1 : 0) + (this.showSizeCol ? 1 : 0);

    if (!this.flatNodes.length) {
      this.tbodyEl.innerHTML = `<tr class="empty-row"><td colspan="${colSpan}">&nbsp;</td></tr>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (let idx = 0; idx < this.flatNodes.length; idx++) {
      const node = this.flatNodes[idx];
      const tr = document.createElement('tr');
      tr.dataset.nodekey = node.key;
      if (node.key === this.selectedKey) tr.classList.add('selected');
      if (!node.isActive) tr.classList.add('ov-inactive');

      if (node.type === 'root') {
        const l = node.leftPath || '';
        const r = node.rightPath || '';
        tr.title = l && r ? `${l}\n${r}` : (l || r || node.label);
      } else {
        const pathHdr = node.relPath ? `${node.relPath}\n` : '';
        tr.title = `${pathHdr}${node.label}\n  Items: ${formatNumber(node.itemCount)}\n  Size: ${formatBytes(node.bytes)} (${formatNumber(node.bytes)} bytes) — ${node.percent}%`;
      }

      const indentPx = node.level * 16;
      const pctColor = LEVEL_COLORS[node.level % 12];
      const pctHtml = this.showPercentBar
        ? `<span class="ov-pct-box"><span class="ov-pct-fill" style="width:${node.percent}%;background:${pctColor}"></span><span class="ov-pct-txt">${node.percent}%</span></span>`
        : '';

      const toggleHtml = node.status === 'empty'
        ? `<span class="ov-toggle-spacer"></span>`
        : `<button type="button" class="ov-toggle-btn" data-status="${node.status}" aria-label="${node.status === 'expanded' ? 'Collapse' : 'Expand'}"><img src="${iconUrl(node.status === 'expanded' ? 'node_expanded.png' : 'node_reduced.png')}" alt=""></button>`;

      const iconHtml = node.type === 'root'
        ? `<img class="ov-node-ico" src="${iconUrl('root_folder.png')}" alt="">`
        : node.type === 'folder'
          ? SVG_DIR
          : SVG_FILE;

      tr.innerHTML = `
        <td class="col-folder">
          <div class="ov-folder-cell" style="padding-left:${indentPx}px">
            ${pctHtml}
            ${toggleHtml}
            ${iconHtml}
            <span class="ov-label">${escapeHtml(node.label)}</span>
          </div>
        </td>
        <td class="col-items num"${this.showItemsCol ? '' : ' hidden'}>${formatNumber(node.itemCount)}</td>
        <td class="col-bytes num"${this.showSizeCol ? '' : ' hidden'}>${formatBytes(node.bytes)}</td>
      `;

      const toggleBtn = tr.querySelector('.ov-toggle-btn');
      if (toggleBtn) {
        const img = toggleBtn.querySelector('img');
        const normal = node.status === 'expanded' ? 'node_expanded.png' : 'node_reduced.png';
        const hover = node.status === 'expanded' ? 'node_expanded_hover.png' : 'node_reduced_hover.png';
        toggleBtn.addEventListener('mouseenter', () => { img.src = iconUrl(hover); });
        toggleBtn.addEventListener('mouseleave', () => { img.src = iconUrl(normal); });
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (node.status === 'expanded') this.expandedKeys.delete(node.key);
          else this.expandedKeys.add(node.key);
          this._rebuildAndRender();
        });
      }

      tr.addEventListener('click', () => {
        this._selectIndex(idx, true);
      });

      tr.addEventListener('dblclick', () => {
        if (node.status === 'empty') return;
        if (node.status === 'expanded') this.expandedKeys.delete(node.key);
        else this.expandedKeys.add(node.key);
        this._rebuildAndRender();
      });

      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._selectIndex(idx, false);
        this._openContextMenu(e, node);
      });

      frag.appendChild(tr);
    }

    this.tbodyEl.innerHTML = '';
    this.tbodyEl.appendChild(frag);
  }

  // Exact MainDialog::onTreeGridContext (excluding unimplemented Rename/Delete)
  _openContextMenu(event, node) {
    const targetRows = this._rowsForNode(node);
    const nonEqual = targetRows.some((r) => r.action !== 'SO_EQUAL');
    const canSync = targetRows.some((r) => r.selected && r.action !== 'SO_EQUAL' && r.action !== 'SO_DO_NOTHING');
    const anyExcluded = targetRows.some((r) => !r.selected);

    const buildFilterSubmenu = (include) => {
      if (node.type === 'root') {
        return [{ label: '(Select a subfolder or file node)', disabled: true }];
      }
      const rel = normRel(node.relPath);
      const isFolder = node.type === 'folder';
      const sub = [];

      if (node.type === 'files') {
        const exts = Array.from(new Set((node.files || []).map((f) => getFileExt(f.relPath)).filter(Boolean))).slice(0, 6);
        for (const ext of exts) {
          sub.push({ label: `*.${ext}`, onClick: () => this.cb.onAddFilterPhrase?.(`*.${ext}`, include) });
        }
        const filesRel = (node.files || []).map((f) => `/${normRel(f.relPath)}`);
        if (filesRel.length) {
          sub.push({
            label: filesRel.length === 1 ? filesRel[0] : `<${filesRel.length} files>`,
            onClick: () => this.cb.onAddFilterPhrase?.(filesRel.join('\n'), include),
          });
        }
        return sub.length ? sub : [{ label: '(No filterable files)', disabled: true }];
      }

      // Single folder node: *\name\, \relPath\
      const byName = `*/${node.name}${isFolder ? '/' : ''}`;
      const byRel = `/${rel}${isFolder ? '/' : ''}`;
      sub.push({ label: byName, onClick: () => this.cb.onAddFilterPhrase?.(byName, include) });
      if (byRel.toLowerCase() !== byName.toLowerCase()) {
        sub.push({ label: byRel, onClick: () => this.cb.onAddFilterPhrase?.(byRel, include) });
      }
      return sub;
    };

    const items = [
      {
        label: 'Set direction: ->\tAlt+Right',
        icon: 'so_update_right_sicon.png',
        disabled: !nonEqual,
        onClick: () => this.cb.onSetDirection?.(targetRows, 'right'),
      },
      {
        label: 'Set direction: -\tAlt+Down',
        icon: 'so_none_sicon.png',
        disabled: !nonEqual,
        onClick: () => this.cb.onSetDirection?.(targetRows, 'none'),
      },
      {
        label: 'Set direction: <-\tAlt+Left',
        icon: 'so_update_left_sicon.png',
        disabled: !nonEqual,
        onClick: () => this.cb.onSetDirection?.(targetRows, 'left'),
      },
      { separator: true },
      {
        label: 'Include via filter:',
        icon: 'filter_include.png',
        disabled: node.type === 'root',
        submenu: buildFilterSubmenu(true),
      },
      {
        label: 'Exclude via filter:',
        icon: 'filter_exclude.png',
        disabled: node.type === 'root',
        submenu: buildFilterSubmenu(false),
      },
      {
        label: anyExcluded ? 'Include temporarily\tSpace' : 'Exclude temporarily\tSpace',
        icon: anyExcluded ? 'checkbox_true.png' : 'checkbox_false.png',
        disabled: targetRows.length === 0,
        onClick: () => this.cb.onSetTempIncluded?.(targetRows, anyExcluded),
      },
      { separator: true },
      {
        label: 'Synchronize selection\tEnter',
        icon: 'start_sync_selection.png',
        disabled: !canSync,
        onClick: () => this.cb.onSyncSelection?.(targetRows.filter((r) => r.selected && r.action !== 'SO_EQUAL' && r.action !== 'SO_DO_NOTHING')),
      },
    ];

    openContextMenu(event, items);
  }
}
