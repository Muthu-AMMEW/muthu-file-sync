// MuthuFileSync — Folder Pairs Bar & Local Folder Picker (Windows Native + Android Built-in Browser)
// Mirrors FreeFileSync/Source/ui/folder_selector.cpp

import { api, escapeHtml, iconUrl, isCloudSpec, openModal, promptDialog, toast } from './shared.js';

/**
 * Built-in Local Folder Browser modal (used on Android/Termux and as Windows fallback).
 * Uses GET /api/fs/roots, GET /api/fs/browse, and POST /api/fs/mkdir.
 */
export async function openLocalFolderBrowser({ initialPath = '', title = 'Select Local Folder' } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let currentPath = initialPath || '';
    let parentPath = null;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="browser-roots" id="lbRoots"></div>
      <div class="browser-path-bar">
        <button type="button" class="btn" id="lbUpBtn" title="Parent folder">&#8593; Up</button>
        <input type="text" class="text-input" id="lbPathInput" placeholder="Enter folder path...">
        <button type="button" class="btn" id="lbGoBtn">Go</button>
        <button type="button" class="btn" id="lbMkdirBtn">+ New</button>
      </div>
      <div class="browser-list" id="lbList"></div>
    `;

    const rootsEl = wrap.querySelector('#lbRoots');
    const upBtn = wrap.querySelector('#lbUpBtn');
    const pathInput = wrap.querySelector('#lbPathInput');
    const goBtn = wrap.querySelector('#lbGoBtn');
    const mkdirBtn = wrap.querySelector('#lbMkdirBtn');
    const listEl = wrap.querySelector('#lbList');

    const finish = (val, h) => {
      if (settled) return;
      settled = true;
      h.close();
      resolve(val);
    };

    const loadDir = async (dirPath = '') => {
      listEl.innerHTML = `<div style="padding:12px;color:var(--fg-subtle)">Loading...</div>`;
      try {
        const res = await api.get(`/api/fs/browse?path=${encodeURIComponent(dirPath)}`);
        currentPath = res.currentPath;
        parentPath = res.parentPath;
        pathInput.value = currentPath;
        upBtn.disabled = !parentPath;

        rootsEl.innerHTML = '';
        for (const r of (res.roots || [])) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn';
          b.style.height = '26px';
          b.style.fontSize = '11.5px';
          b.textContent = r.label;
          b.addEventListener('click', () => loadDir(r.path));
          rootsEl.appendChild(b);
        }

        if (!res.entries?.length) {
          listEl.innerHTML = `<div style="padding:14px;color:var(--fg-subtle)">Empty folder</div>`;
          return;
        }
        listEl.innerHTML = '';
        for (const ent of res.entries) {
          const row = document.createElement('div');
          row.className = 'browser-item';
          row.innerHTML = `<img src="${iconUrl('root_folder.png')}" alt=""><span>${escapeHtml(ent.name)}</span>`;
          row.addEventListener('click', () => loadDir(ent.path));
          listEl.appendChild(row);
        }
      } catch (err) {
        listEl.innerHTML = `<div style="padding:14px;color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
      }
    };

    const modal = openModal({
      title,
      icon: 'root_folder.png',
      bodyNode: wrap,
      buttons: [
        { label: 'Cancel', onClick: (h) => finish(null, h) },
        { label: 'Select This Folder', className: 'btn-primary', onClick: (h) => finish(pathInput.value.trim() || currentPath, h) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });

    upBtn.addEventListener('click', () => {
      if (parentPath) loadDir(parentPath);
    });
    goBtn.addEventListener('click', () => loadDir(pathInput.value.trim()));
    pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadDir(pathInput.value.trim());
    });
    mkdirBtn.addEventListener('click', async () => {
      const name = await promptDialog({
        title: 'Create New Folder',
        label: `New folder inside "${currentPath}"`,
        placeholder: 'Folder name',
        okLabel: 'Create',
      });
      if (!name) return;
      const sep = currentPath.includes('\\') ? '\\' : '/';
      const newPath = currentPath.endsWith(sep) ? `${currentPath}${name}` : `${currentPath}${sep}${name}`;
      try {
        await api.post('/api/fs/mkdir', { path: newPath });
        toast(`Created folder: ${name}`, 'ok');
        loadDir(currentPath);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    loadDir(currentPath);
    return modal;
  });
}

/**
 * Folder Pair Rows Renderer & Controller.
 */
export class FolderSelector {
  constructor(containerEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.cb = callbacks;
    this.isWindows = false;
  }

  setPlatform(platform) {
    this.isWindows = Boolean(platform?.isWindows);
  }

  getPairs(mainCfg) {
    return [mainCfg.firstPair, ...(mainCfg.additionalPairs || [])];
  }

  render(mainCfg) {
    const pairs = this.getPairs(mainCfg);
    this.containerEl.innerHTML = '';

    pairs.forEach((pair, idx) => {
      const row = document.createElement('div');
      row.className = 'pair-row';
      row.dataset.pairIndex = String(idx);

      const leftVal = pair.folderPathPhraseLeft || '';
      const rightVal = pair.folderPathPhraseRight || '';
      const leftCloud = isCloudSpec(leftVal);
      const rightCloud = isCloudSpec(rightVal);
      const canRemove = pairs.length > 1;

      row.innerHTML = `
        <div class="pair-edge-btns">
          <button type="button" class="pair-mini-btn" data-act="add" title="Add folder pair">
            <img src="${iconUrl('item_add.png')}" alt="+">
          </button>
          <button type="button" class="pair-mini-btn" data-act="remove" title="Remove folder pair" ${canRemove ? '' : 'disabled style="opacity:0.4;cursor:default"'}>
            <img src="${iconUrl('item_remove.png')}" alt="-">
          </button>
        </div>

        <div class="pair-side pair-side-left">
          <input type="text" class="pair-input${leftCloud ? ' is-cloud' : ''}" data-side="left" value="${escapeHtml(leftVal)}" placeholder="Left folder path or remote:path" autocomplete="off">
          <button type="button" class="browse-btn" data-act="browse-left" title="Select left folder">Browse</button>
          <button type="button" class="cloud-btn" data-act="cloud-left" title="Access online storage (rclone)">
            <img src="${iconUrl('cloud_small.png')}" alt="Cloud">
          </button>
        </div>

        <div class="pair-center">
          <button type="button" class="swap-btn" data-act="swap" title="Swap left and right sides">
            <img src="${iconUrl('swap_slim.png')}" alt="Swap">
          </button>
          ${pairs.length > 1 ? `
          <div class="pair-local-cfg">
            <button type="button" class="local-gear-btn${pair.localCmpCfg ? ' active' : ''}" data-act="local-cmp" title="Local comparison settings">
              <img src="${iconUrl('options_compare.png')}" alt="">
            </button>
            <button type="button" class="local-gear-btn${pair.localFilter?.excludeFilter || (pair.localFilter?.includeFilter && pair.localFilter.includeFilter !== '*') ? ' active' : ''}" data-act="local-filter" title="Local filter settings">
              <img src="${iconUrl('options_filter.png')}" alt="">
            </button>
            <button type="button" class="local-gear-btn${pair.localSyncCfg ? ' active' : ''}" data-act="local-sync" title="Local sync settings">
              <img src="${iconUrl('options_sync.png')}" alt="">
            </button>
          </div>` : ''}
        </div>

        <div class="pair-side pair-side-right">
          <input type="text" class="pair-input${rightCloud ? ' is-cloud' : ''}" data-side="right" value="${escapeHtml(rightVal)}" placeholder="Right folder path or remote:path" autocomplete="off">
          <button type="button" class="browse-btn" data-act="browse-right" title="Select right folder">Browse</button>
          <button type="button" class="cloud-btn" data-act="cloud-right" title="Access online storage (rclone)">
            <img src="${iconUrl('cloud_small.png')}" alt="Cloud">
          </button>
        </div>
      `;

      const leftInput = row.querySelector('[data-side="left"]');
      const rightInput = row.querySelector('[data-side="right"]');

      const updateSide = (side, val) => {
        if (side === 'left') leftInput.classList.toggle('is-cloud', isCloudSpec(val));
        else rightInput.classList.toggle('is-cloud', isCloudSpec(val));
        if (this.cb.onChangePath) this.cb.onChangePath(idx, side, val);
      };

      leftInput.addEventListener('input', () => updateSide('left', leftInput.value));
      rightInput.addEventListener('input', () => updateSide('right', rightInput.value));

      row.querySelector('[data-act="add"]').addEventListener('click', () => this.cb.onAddPair?.(idx));
      row.querySelector('[data-act="remove"]').addEventListener('click', () => {
        if (canRemove) this.cb.onRemovePair?.(idx);
      });
      row.querySelector('[data-act="swap"]').addEventListener('click', () => this.cb.onSwapPair?.(idx));

      row.querySelector('[data-act="browse-left"]').addEventListener('click', () => this.browseLocal(idx, 'left', leftInput));
      row.querySelector('[data-act="browse-right"]').addEventListener('click', () => this.browseLocal(idx, 'right', rightInput));

      row.querySelector('[data-act="cloud-left"]').addEventListener('click', () => this.cb.onOpenCloud?.(idx, 'left', leftInput.value));
      row.querySelector('[data-act="cloud-right"]').addEventListener('click', () => this.cb.onOpenCloud?.(idx, 'right', rightInput.value));

      const lc = row.querySelector('[data-act="local-cmp"]');
      const lf = row.querySelector('[data-act="local-filter"]');
      const ls = row.querySelector('[data-act="local-sync"]');
      if (lc) lc.addEventListener('click', () => this.cb.onLocalSettings?.(idx, 'cmp'));
      if (lf) lf.addEventListener('click', () => this.cb.onLocalSettings?.(idx, 'filter'));
      if (ls) ls.addEventListener('click', () => this.cb.onLocalSettings?.(idx, 'sync'));

      this.containerEl.appendChild(row);
    });
  }

  async browseLocal(pairIdx, side, inputEl) {
    const initialPath = isCloudSpec(inputEl.value) ? '' : inputEl.value.trim();

    if (this.isWindows) {
      try {
        const res = await api.post('/api/fs/pick', {
          title: `Select ${side === 'left' ? 'Left' : 'Right'} Folder`,
          initialPath,
        });
        if (res.supported && !res.cancelled && res.path) {
          inputEl.value = res.path;
          inputEl.classList.toggle('is-cloud', isCloudSpec(res.path));
          this.cb.onChangePath?.(pairIdx, side, res.path);
          return;
        }
        if (res.supported && res.cancelled && !res.error) return;
      } catch {
        // fallback to built-in browser
      }
    }

    const picked = await openLocalFolderBrowser({
      initialPath,
      title: `Select ${side === 'left' ? 'Left' : 'Right'} Folder`,
    });
    if (picked) {
      inputEl.value = picked;
      inputEl.classList.toggle('is-cloud', isCloudSpec(picked));
      this.cb.onChangePath?.(pairIdx, side, picked);
    }
  }
}
