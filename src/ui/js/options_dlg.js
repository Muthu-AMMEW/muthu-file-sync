// MuthuFileSync — Strict 1:1 OptionsDlgGenerated & OptionsDlg (Tools -> Options)
// Exact port of FreeFileSync/Source/ui/gui_generated.h/.cpp (lines 4781-5425)
//   and FreeFileSync/Source/ui/small_dlgs.cpp (lines 1468-2007).
// ZERO non-native additions: NO inline SMTP button and NO File time tolerance field.
// [MFS-EXT:BOUNDARY] Keep Own SMTP settings strictly in cyan top Rclone menu (extensions_smtp.js).

import { api, escapeHtml, iconUrl, isCloudSpec, openModal, playSound, toast } from './shared.js';
import { openLocalFolderBrowser } from './folder_selector.js';
import { openCloudSetupDialog } from './cloud_setup.js';

const HIDDEN_DIALOG_DEFS = [
  { group: 'confirmDlgs', key: 'confirmSaveConfig', label: 'Confirm saving modified configuration' },
  { group: 'confirmDlgs', key: 'confirmSyncStart', label: 'Confirm before start of synchronization' },
  { group: 'confirmDlgs', key: 'confirmCommandMassInvoke', label: 'Confirm mass invocation of external commands (not yet active)' },
  { group: 'confirmDlgs', key: 'confirmSwapSides', label: 'Confirm swapping sides' },
  { group: 'warnDlgs', key: 'warnFolderNotExisting', label: 'Warn if folder does not exist' },
  { group: 'warnDlgs', key: 'warnFoldersDifferInCase', label: 'Warn if folders differ only in case (not yet active)' },
  { group: 'warnDlgs', key: 'warnDependentFolderPair', label: 'Warn about dependent folder pairs (not yet active)' },
  { group: 'warnDlgs', key: 'warnDependentBaseFolders', label: 'Warn about dependent base folders' },
  { group: 'warnDlgs', key: 'warnSignificantDifference', label: 'Warn on significant folder difference (not yet active)' },
  { group: 'warnDlgs', key: 'warnNotEnoughDiskSpace', label: 'Warn if not enough disk space (not yet active)' },
  { group: 'warnDlgs', key: 'warnUnresolvedConflicts', label: 'Warn about unresolved conflicts' },
  { group: 'warnDlgs', key: 'warnRecyclerMissing', label: 'Warn if Recycle Bin is unavailable (not yet active)' },
  { group: 'warnDlgs', key: 'warnDirectoryLockFailed', label: 'Warn if directory lock fails (not yet active)' },
  { group: 'warnDlgs', key: 'warnVersioningFolderPartOfSync', label: 'Warn if versioning folder is inside sync pair' },
];

function getDefaultExternalApps({ isWindows = false, isTermux = false } = {}) {
  if (isWindows) {
    return [
      { description: 'Show in Explorer', cmdLine: 'explorer.exe /select, "%local_path%"' },
      { description: 'Open with default application', cmdLine: '"%local_path%"' },
    ];
  }
  if (isTermux) {
    return [
      { description: 'Show in file manager', cmdLine: 'termux-open "$(dirname "%local_path%")"' },
      { description: 'Open with default application', cmdLine: 'termux-open "%local_path%"' },
    ];
  }
  return [
    { description: 'Show in file manager', cmdLine: 'xdg-open "$(dirname "%local_path%")"' },
    { description: 'Open with default application', cmdLine: 'xdg-open "%local_path%"' },
  ];
}

function getThemeIcon(themeVal) {
  if (themeVal === 'Dark') return 'theme-dark.png';
  if (themeVal === 'Light') return 'theme-light.png';
  return 'theme-default.png';
}

export async function openOptionsDialog({ globalCfg, platform = {}, onApply } = {}) {
  const isWindows = Boolean(platform?.isWindows);
  const draft = JSON.parse(JSON.stringify(globalCfg || {}));
  const defaultLogFolder = platform?.logsDir || draft.logFolderPhrase || '';

  let sounds = [];
  try {
    const sRes = await api.get('/api/resources/sounds');
    sounds = sRes.sounds || [];
  } catch {
    sounds = [];
  }

  let extApps = Array.isArray(draft.externalApps) && draft.externalApps.length
    ? draft.externalApps.map((a) => ({ description: a.description || '', cmdLine: a.cmdLine || '' }))
    : getDefaultExternalApps(platform);

  // Track which collapsible area is expanded ('none' | 'hidden' | 'context') — mutually exclusive per expandConfigArea()
  let expandedArea = 'none';
  let selectedExtRow = -1;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, h) => {
      if (settled) return;
      settled = true;
      h.close();
      resolve(val);
    };

    const soundSelectOptions = (selected) => {
      const opts = ['<option value=""></option>'];
      for (const s of sounds) {
        opts.push(`<option value="${escapeHtml(s)}"${selected === s ? ' selected' : ''}>${escapeHtml(s)}</option>`);
      }
      return opts.join('');
    };

    // Match small_dlgs.cpp:1544 stable_partition — unchecked (hidden) dialogs sorted to top
    const orderedDialogs = [...HIDDEN_DIALOG_DEFS].sort((a, b) => {
      const aShown = draft[a.group]?.[a.key] !== false;
      const bShown = draft[b.group]?.[b.key] !== false;
      if (aShown === bShown) return 0;
      return aShown ? 1 : -1;
    });

    const node = document.createElement('div');
    node.className = 'ffs-opt-dialog';
    node.innerHTML = `
      <!-- Top Header Strip (bSizer72) -->
      <div class="ffs-opt-top">
        <img src="${iconUrl('settings.png')}" alt="">
        <span>The following settings are used for all synchronization jobs.</span>
      </div>

      <!-- Main White Panel (m_panel39) -->
      <div class="ffs-opt-panel">
        <!-- Row 1: General checkboxes | vertical line | Color theme (bSizer186) -->
        <div class="ffs-opt-row1">
          <div class="ffs-opt-gen-checks">
            <label class="ffs-opt-chk-row" title="Copy to a temporary file (*.ffs_tmp) before overwriting target.&#10;This guarantees a consistent state even in case of a serious error.">
              <input type="checkbox" id="optFailSafe" ${draft.failSafeFileCopy !== false ? 'checked' : ''}>
              <span>Fail-safe file copy</span>
              <span class="ffs-opt-note">(recommended)</span>
            </label>
            <label class="ffs-opt-chk-row" title="Stored in config.json; NTFS ACL / POSIX permission transfer is not yet implemented in the Node backend.">
              <input type="checkbox" id="optCopyPerm" ${draft.copyFilePermissions ? 'checked' : ''}>
              <span>Copy file access permissions</span>
              <span class="ffs-opt-note">(not yet enforced in Node backend)</span>
            </label>
          </div>
          <div class="ffs-cs-vline"></div>
          <div class="ffs-opt-theme-box">
            <img id="optThemeIcon" src="${iconUrl(getThemeIcon(draft.appColorTheme))}" alt="">
            <div class="ffs-opt-theme-stack">
              <label for="optTheme">Color theme:</label>
              <select class="select-input" id="optTheme">
                <option value="System" ${(draft.appColorTheme || 'System') === 'System' ? 'selected' : ''}>System default</option>
                <option value="Light" ${draft.appColorTheme === 'Light' ? 'selected' : ''}>Light</option>
                <option value="Dark" ${draft.appColorTheme === 'Dark' ? 'selected' : ''}>Dark</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Row 2: Hidden dialogs & warnings (bSizer292 + m_checkListHiddenDialogs) -->
        <div class="ffs-opt-sec">
          <div class="ffs-opt-sec-row">
            <img src="${iconUrl('msg_warning.png')}" alt="">
            <span>Show hidden dialogs and warning messages again:</span>
            <span class="ffs-opt-note" id="optHiddenCount"></span>
            <button type="button" class="btn" id="optBtnShowHidden">Show details</button>
          </div>
          <div class="ffs-opt-hidden-list" id="optHiddenList" hidden>
            ${orderedDialogs.map((d) => {
              const checked = draft[d.group]?.[d.key] !== false;
              return `<label class="ffs-opt-list-chk"><input type="checkbox" data-grp="${d.group}" data-key="${d.key}" ${checked ? 'checked' : ''}> <span>${escapeHtml(d.label)}</span></label>`;
            }).join('')}
          </div>
        </div>

        <!-- Row 3: Default log folder (fgSizer25111) -->
        <div class="ffs-opt-sec">
          <div class="ffs-opt-icon-grid">
            <img src="${iconUrl('log_file.png')}" alt="" class="ffs-opt-sec-ico">
            <div class="ffs-opt-sec-content">
              <div class="ffs-opt-log-head">
                <span>Default log folder:</span>
                <button type="button" class="ffs-opt-ico-btn" id="optShowLogFolder" title="${escapeHtml(isWindows ? 'Show in Explorer' : 'Show in file manager')}">
                  <img src="${iconUrl('file_manager.png')}" alt="">
                </button>
              </div>
              <div class="ffs-cfg-path-row">
                <input type="text" class="text-input" id="optLogFolder" value="${escapeHtml(draft.logFolderPhrase || '')}" placeholder="${escapeHtml(defaultLogFolder)}">
                <button type="button" class="btn" id="optLogBrowse" title="Select a folder">Browse</button>
                <button type="button" class="cloud-btn" id="optLogCloud" title="Access online storage">
                  <img src="${iconUrl('cloud_small.png')}" alt="">
                </button>
              </div>
              <div class="ffs-opt-log-bottom">
                <label class="ffs-cs-chk">
                  <input type="checkbox" id="optLogAgeChk" ${(draft.logfilesMaxAgeDays ?? 30) > 0 ? 'checked' : ''}>
                  <span>Delete logs after x days:</span>
                </label>
                <input type="number" class="ffs-cs-spin" id="optLogAgeVal" min="1" max="3650" value="${(draft.logfilesMaxAgeDays ?? 30) > 0 ? draft.logfilesMaxAgeDays : 30}">
                <span class="ffs-opt-vsep"></span>
                <span>Log file format:</span>
                <div class="ffs-opt-log-fmts">
                  <label class="ffs-cs-radio"><input type="radio" name="optLogFmt" value="html" ${draft.logFormat !== 'text' ? 'checked' : ''}> HTML</label>
                  <label class="ffs-cs-radio"><input type="radio" name="optLogFmt" value="text" ${draft.logFormat === 'text' ? 'checked' : ''}> Plain text</label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Row 4: Notification sounds (fgSizer251111 + ffgSizer11) -->
        <div class="ffs-opt-sec">
          <div class="ffs-opt-icon-grid">
            <img src="${iconUrl('notification_sounds.png')}" alt="" class="ffs-opt-sec-ico">
            <div class="ffs-opt-sec-content">
              <div style="margin-bottom:6px">Notification sounds:</div>
              <div class="ffs-opt-sounds-grid">
                <span class="ffs-opt-snd-lbl">Comparison finished:</span>
                <img src="${iconUrl('compare.png')}" alt="">
                <div class="ffs-opt-snd-ctrl">
                  <button type="button" class="ffs-opt-ico-btn" id="optPlayCmp" title="Play"><img src="${iconUrl('play_sound.png')}" alt=""></button>
                  <select class="select-input" id="optSndCmp">${soundSelectOptions(draft.soundFileCompareFinished || '')}</select>
                </div>

                <span class="ffs-opt-snd-lbl">Synchronization finished:</span>
                <img src="${iconUrl('start_sync.png')}" alt="">
                <div class="ffs-opt-snd-ctrl">
                  <button type="button" class="ffs-opt-ico-btn" id="optPlaySync" title="Play"><img src="${iconUrl('play_sound.png')}" alt=""></button>
                  <select class="select-input" id="optSndSync">${soundSelectOptions(draft.soundFileSyncFinished || '')}</select>
                </div>

                <span class="ffs-opt-snd-lbl">Unattended error message:</span>
                <img src="${iconUrl('msg_error.png')}" alt="">
                <div class="ffs-opt-snd-ctrl">
                  <button type="button" class="ffs-opt-ico-btn" id="optPlayAlert" title="Play"><img src="${iconUrl('play_sound.png')}" alt=""></button>
                  <select class="select-input" id="optSndAlert">${soundSelectOptions(draft.soundFileAlertPending || '')}</select>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Row 5: Customize context menu (bSizer2971 + bSizerContextCustomize) -->
        <div class="ffs-opt-sec ffs-opt-sec-last">
          <div class="ffs-opt-sec-row">
            <img src="${iconUrl('command_line.png')}" alt="">
            <span>Customize context menu:</span>
            <button type="button" class="btn" id="optBtnShowCtx">Show details</button>
          </div>
          <div id="optCtxArea" class="ffs-opt-ctx-area" hidden>
            <div class="ffs-opt-ctx-top">
              <div class="ffs-opt-ctx-btns">
                <button type="button" class="ffs-opt-ico-btn" id="optCtxAdd" title="Add row"><img src="${iconUrl('item_add.png')}" alt="+"></button>
                <button type="button" class="ffs-opt-ico-btn" id="optCtxRemove" title="Remove row"><img src="${iconUrl('item_remove.png')}" alt="-"></button>
              </div>
              <div class="ffs-opt-macros">
                <code>%item_path%</code><span>Full file or folder path</span>
                <code>%local_path%</code><span>Temporary local copy for SFTP and MTP storage</span>
                <code>%item_name%</code><span>File or folder name</span>
                <code>%parent_path%</code><span>Parent folder path</span>
              </div>
            </div>
            <div class="ffs-opt-ctx-grid-wrap">
              <table class="ffs-opt-ctx-grid">
                <thead>
                  <tr>
                    <th class="col-desc">Description</th>
                    <th class="col-cmd">Command line</th>
                  </tr>
                </thead>
                <tbody id="optCtxBody"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    // Refs
    const themeSel = node.querySelector('#optTheme');
    const themeIcon = node.querySelector('#optThemeIcon');
    const hiddenCountEl = node.querySelector('#optHiddenCount');
    const btnShowHidden = node.querySelector('#optBtnShowHidden');
    const hiddenListEl = node.querySelector('#optHiddenList');
    const logInput = node.querySelector('#optLogFolder');
    const logAgeChk = node.querySelector('#optLogAgeChk');
    const logAgeVal = node.querySelector('#optLogAgeVal');
    const sndCmp = node.querySelector('#optSndCmp');
    const sndSync = node.querySelector('#optSndSync');
    const sndAlert = node.querySelector('#optSndAlert');
    const playCmp = node.querySelector('#optPlayCmp');
    const playSync = node.querySelector('#optPlaySync');
    const playAlert = node.querySelector('#optPlayAlert');
    const btnShowCtx = node.querySelector('#optBtnShowCtx');
    const ctxAreaEl = node.querySelector('#optCtxArea');
    const ctxBodyEl = node.querySelector('#optCtxBody');

    const renderExtApps = () => {
      // Match small_dlgs.cpp::setExtApp() — append one empty trailing row for easy entry
      const rows = [...extApps, { description: '', cmdLine: '' }];
      ctxBodyEl.innerHTML = '';
      rows.forEach((app, idx) => {
        const tr = document.createElement('tr');
        if (idx === selectedExtRow) tr.classList.add('selected');
        tr.innerHTML = `
          <td><input type="text" class="ffs-opt-cell-input" data-idx="${idx}" data-field="description" value="${escapeHtml(app.description)}"></td>
          <td><input type="text" class="ffs-opt-cell-input mono" data-idx="${idx}" data-field="cmdLine" value="${escapeHtml(app.cmdLine)}"></td>
        `;
        tr.querySelectorAll('input').forEach((inp) => {
          inp.addEventListener('focus', () => {
            selectedExtRow = idx;
            ctxBodyEl.querySelectorAll('tr').forEach((r, i) => r.classList.toggle('selected', i === idx));
          });
          inp.addEventListener('input', () => {
            while (extApps.length <= idx) extApps.push({ description: '', cmdLine: '' });
            extApps[idx][inp.dataset.field] = inp.value;
          });
        });
        ctxBodyEl.appendChild(tr);
      });
    };

    const collectExtApps = () =>
      extApps
        .map((a) => ({ description: String(a.description || '').trim(), cmdLine: String(a.cmdLine || '').trim() }))
        .filter((a) => a.description || a.cmdLine);

    // Match OptionsDlg::updateGui()
    const updateGui = () => {
      themeIcon.src = iconUrl(getThemeIcon(themeSel.value));
      logAgeVal.disabled = !logAgeChk.checked;
      playCmp.disabled = !sndCmp.value.trim();
      playSync.disabled = !sndSync.value.trim();
      playAlert.disabled = !sndAlert.value.trim();

      const chks = Array.from(hiddenListEl.querySelectorAll('input[type="checkbox"]'));
      const hiddenCount = chks.filter((c) => !c.checked).length;
      if (hiddenCount === 0) hiddenCountEl.textContent = '(No dialogs hidden)';
      else if (hiddenCount === 1) hiddenCountEl.textContent = '(1 dialog hidden)';
      else hiddenCountEl.textContent = `(${hiddenCount} dialogs hidden)`;
    };

    // Match OptionsDlg::expandConfigArea() — only one expanded area visible at a time
    const expandArea = (area) => {
      expandedArea = area;
      btnShowHidden.hidden = area === 'hidden';
      hiddenListEl.hidden = area !== 'hidden';
      btnShowCtx.hidden = area === 'context';
      ctxAreaEl.hidden = area !== 'context';
    };

    const applyDefaults = () => {
      node.querySelector('#optFailSafe').checked = true;
      node.querySelector('#optCopyPerm').checked = false;
      themeSel.value = 'System';
      hiddenListEl.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = true; });
      logInput.value = defaultLogFolder;
      logAgeChk.checked = true;
      logAgeVal.value = '30';
      const htmlRadio = node.querySelector('input[name="optLogFmt"][value="html"]');
      if (htmlRadio) htmlRadio.checked = true;
      sndCmp.value = '';
      sndSync.value = 'bell.wav';
      sndAlert.value = 'remind.wav';
      extApps = getDefaultExternalApps(platform);
      selectedExtRow = -1;
      renderExtApps();
      updateGui();
    };

    // Wire events
    themeSel.addEventListener('change', updateGui);
    logAgeChk.addEventListener('change', updateGui);
    sndCmp.addEventListener('change', updateGui);
    sndSync.addEventListener('change', updateGui);
    sndAlert.addEventListener('change', updateGui);

    btnShowHidden.addEventListener('click', () => expandArea('hidden'));
    btnShowCtx.addEventListener('click', () => expandArea('context'));

    hiddenListEl.querySelectorAll('input[type="checkbox"]').forEach((c) => {
      c.addEventListener('change', updateGui);
    });

    node.querySelector('#optShowLogFolder').addEventListener('click', async () => {
      const folder = logInput.value.trim() || defaultLogFolder;
      if (!folder || isCloudSpec(folder)) {
        toast('Cannot open a cloud folder in local file manager.', 'info');
        return;
      }
      try {
        await api.post('/api/fs/open', { path: folder });
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    node.querySelector('#optLogBrowse').addEventListener('click', async () => {
      if (isWindows) {
        const res = await api.post('/api/fs/pick', { title: 'Select Log Folder', initialPath: isCloudSpec(logInput.value) ? '' : logInput.value }).catch(() => null);
        if (res?.supported && !res.cancelled && res.path) { logInput.value = res.path; return; }
        if (res?.supported && res.cancelled && !res.error) return;
      }
      const picked = await openLocalFolderBrowser({ initialPath: isCloudSpec(logInput.value) ? '' : logInput.value });
      if (picked) logInput.value = picked;
    });

    node.querySelector('#optLogCloud').addEventListener('click', async () => {
      const res = await openCloudSetupDialog({
        initialSpec: isCloudSpec(logInput.value) ? logInput.value : '',
        title: 'Access Online Storage',
      });
      if (res?.spec) logInput.value = res.spec;
    });

    playCmp.addEventListener('click', () => playSound(sndCmp.value));
    playSync.addEventListener('click', () => playSound(sndSync.value));
    playAlert.addEventListener('click', () => playSound(sndAlert.value));

    node.querySelector('#optCtxAdd').addEventListener('click', () => {
      if (selectedExtRow >= 0 && selectedExtRow < extApps.length) {
        extApps.splice(selectedExtRow, 0, { description: '', cmdLine: '' });
      } else {
        extApps.push({ description: '', cmdLine: '' });
      }
      renderExtApps();
    });
    node.querySelector('#optCtxRemove').addEventListener('click', () => {
      if (!extApps.length) return;
      const idx = selectedExtRow >= 0 && selectedExtRow < extApps.length ? selectedExtRow : extApps.length - 1;
      extApps.splice(idx, 1);
      selectedExtRow = Math.min(idx, extApps.length - 1);
      renderExtApps();
    });

    const modal = openModal({
      title: 'Options',
      icon: 'settings.png',
      size: 'wide',
      bodyNode: node,
      buttons: [
        { label: 'Default', id: 'optDefaultBtn', onClick: applyDefaults },
        {
          label: 'OK',
          className: 'btn-primary',
          onClick: async (h) => {
            draft.failSafeFileCopy = node.querySelector('#optFailSafe').checked;
            draft.copyFilePermissions = node.querySelector('#optCopyPerm').checked;
            draft.appColorTheme = themeSel.value;
            draft.logFolderPhrase = logInput.value.trim() || defaultLogFolder;
            draft.logfilesMaxAgeDays = logAgeChk.checked
              ? Math.max(1, parseInt(logAgeVal.value, 10) || 30)
              : -1;
            draft.logFormat = node.querySelector('input[name="optLogFmt"]:checked')?.value || 'html';
            draft.soundFileCompareFinished = sndCmp.value.trim();
            draft.soundFileSyncFinished = sndSync.value.trim();
            draft.soundFileAlertPending = sndAlert.value.trim();
            draft.externalApps = collectExtApps();

            hiddenListEl.querySelectorAll('input[type="checkbox"]').forEach((c) => {
              draft[c.dataset.grp] = draft[c.dataset.grp] || {};
              draft[c.dataset.grp][c.dataset.key] = c.checked;
            });

            try {
              const res = await api.put('/api/config', { config: draft });
              if (typeof onApply === 'function') onApply(res.config || draft);
              toast('Options saved.', 'ok');
              finish(res.config || draft, h);
            } catch (err) {
              toast(err.message, 'err');
            }
          },
        },
        { label: 'Cancel', onClick: (h) => finish(null, h) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });
    modal.body.classList.add('flush');

    // Bottom-left "Default" button matching OptionsDlgGenerated bSizerStdButtons
    const defBtn = modal.footer.querySelector('#optDefaultBtn');
    if (defBtn) defBtn.style.marginRight = 'auto';

    renderExtApps();
    expandArea('none');
    updateGui();
    return modal;
  });
}
