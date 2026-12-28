// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// [MFS-EXT] Isolated rclone Extension Popups
// Launched ONLY from the cyan top "Rclone" menu so native FreeFileSync dialogs stay 1:1 pure.

import { api, escapeHtml, formatBytes, openModal, toast } from './shared.js';

/**
 * Rclone Transfer & Safety Settings popup modal.
 * Updates rcloneMaxDeleteMode, rcloneMaxDelete, rcloneModifyWindowSec,
 * rcloneTransfers, rcloneCheckers, and rcloneExtraArgs in memory as per-profile
 * job settings (caller marks isDirty = true; saved via Ctrl+S / Save profile).
 */
export function openRcloneSettingsDialog(mainCfg, { onSave } = {}) {
  const cur = {
    rcloneMaxDeleteMode: mainCfg?.rcloneMaxDeleteMode || 'count',
    rcloneMaxDelete: mainCfg?.rcloneMaxDelete ?? 50,
    rcloneModifyWindowSec: mainCfg?.rcloneModifyWindowSec ?? 1,
    rcloneTransfers: mainCfg?.rcloneTransfers ?? 1,
    rcloneCheckers: mainCfg?.rcloneCheckers ?? 1,
    rcloneExtraArgs: mainCfg?.rcloneExtraArgs || '',
  };

  const node = document.createElement('div');
  node.className = 'rclone-ext';
  node.innerHTML = `
    <div class="ext-form-grid">
      <div class="field-row">
        <label for="rcDelMode">Delete safety lock mode</label>
        <select id="rcDelMode" class="select-input">
          <option value="count" ${cur.rcloneMaxDeleteMode === 'count' ? 'selected' : ''}>Max deleted file count (sync / row sync)</option>
          <option value="percent" ${cur.rcloneMaxDeleteMode === 'percent' ? 'selected' : ''}>Max deleted percentage % (bisync / row sync)</option>
          <option value="off" ${cur.rcloneMaxDeleteMode === 'off' ? 'selected' : ''}>Disabled (no limit / --force on bisync)</option>
        </select>
      </div>
      <div class="field-row">
        <label for="rcDelLimit">Delete threshold</label>
        <input id="rcDelLimit" type="number" min="0" max="1000000" class="text-input" value="${escapeHtml(cur.rcloneMaxDelete)}">
      </div>
      <div class="field-row">
        <label for="rcTransfers">Parallel transfers (<code>--transfers</code>, 1–32)</label>
        <input id="rcTransfers" type="number" min="1" max="32" class="text-input" value="${escapeHtml(cur.rcloneTransfers)}">
      </div>
      <div class="field-row">
        <label for="rcCheckers">Parallel checkers (<code>--checkers</code>, scans &amp; sync, 1–32)</label>
        <input id="rcCheckers" type="number" min="1" max="32" class="text-input" value="${escapeHtml(cur.rcloneCheckers)}">
      </div>
      <div class="field-row">
        <label for="rcModWin">Modify time window (seconds, <code>--modify-window</code>)</label>
        <input id="rcModWin" type="number" min="0" max="86400" class="text-input" value="${escapeHtml(cur.rcloneModifyWindowSec)}">
      </div>
      <div class="field-row ext-form-full">
        <label for="rcExtraArgs">Extra rclone CLI arguments</label>
        <input id="rcExtraArgs" type="text" class="text-input" value="${escapeHtml(cur.rcloneExtraArgs)}" placeholder="e.g. --bwlimit 10M --drive-chunk-size 64M">
      </div>
    </div>
    <p style="margin:6px 0 0;font-size:11.5px;color:var(--fg-muted)">
      Applies to targeted <code>rclone copyto/moveto</code> calls as well as native <code>bisync/sync/copy</code> runs. Stored per configuration profile — click <strong>Save</strong> (<code>Ctrl+S</code>) to keep across restarts.
    </p>
  `;

  const modeEl = node.querySelector('#rcDelMode');
  const limitEl = node.querySelector('#rcDelLimit');
  const syncLimitState = () => { limitEl.disabled = modeEl.value === 'off'; };
  modeEl.addEventListener('change', syncLimitState);
  syncLimitState();

  openModal({
    title: 'Rclone Transfer & Safety Settings',
    icon: 'command_line.png',
    rclone: true,
    bodyNode: node,
    buttons: [
      {
        label: 'OK',
        className: 'btn-primary',
        onClick: (h) => {
          const clamp = (v, lo, hi, fb) => {
            const n = parseInt(v, 10);
            return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb;
          };
          const patch = {
            rcloneMaxDeleteMode: modeEl.value,
            rcloneMaxDelete: clamp(limitEl.value, 0, 1000000, 50),
            rcloneModifyWindowSec: clamp(node.querySelector('#rcModWin').value, 0, 86400, 1),
            rcloneTransfers: clamp(node.querySelector('#rcTransfers').value, 1, 32, 1),
            rcloneCheckers: clamp(node.querySelector('#rcCheckers').value, 1, 32, 1),
            rcloneExtraArgs: node.querySelector('#rcExtraArgs').value.trim(),
          };
          // Per-profile job setting: do NOT silently overwrite config.json activeConfig here.
          // Caller marks isDirty = true so Save (Ctrl+S) persists it into the profile and confirmSaveConfig warns.
          Object.assign(mainCfg, patch);
          if (typeof onSave === 'function') onSave(mainCfg);
          toast('Applied rclone transfer & safety settings (save profile to persist).', 'rc');
          h.close();
        },
      },
      { label: 'Cancel' },
    ],
  });
}

const ENV_SETUP_HIDE_KEY = 'mfs_hide_env_setup_helper';

const OFFICIAL_LINKS = Object.freeze({
  rcloneDownloads: 'https://rclone.org/downloads/',
  nodejs: 'https://nodejs.org/',
  termuxFdroid: 'https://f-droid.org/packages/com.termux/',
  termuxGithub: 'https://github.com/termux/termux-app',
  termuxWidgetFdroid: 'https://f-droid.org/packages/com.termux.widget/',
  termuxWidgetGithub: 'https://github.com/termux/termux-widget',
});

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function getRcloneInstallCommand(platform = {}) {
  if (platform.isTermux || platform.isAndroid) return 'pkg install rclone';
  if (platform.isWindows) return 'winget install --id Rclone.Rclone -e';
  if (platform.os === 'darwin' || platform.platform === 'darwin') return 'brew install rclone';
  return 'rclone version';
}

function buildCmdCopyRow(cmdText) {
  const row = document.createElement('div');
  row.className = 'ext-cmd-row';
  const code = document.createElement('code');
  code.className = 'ext-cmd-code';
  code.textContent = cmdText;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ext-copy-btn';
  btn.textContent = 'Copy';
  btn.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(cmdText);
    if (ok) {
      btn.textContent = 'Copied!';
      toast(`Copied: ${cmdText}`, 'rc', 2200);
      setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
    } else {
      toast('Could not copy automatically — please select and copy the command.', 'warn', 3500);
    }
  });
  row.appendChild(code);
  row.appendChild(btn);
  return row;
}

function buildLinkRow(links = []) {
  const wrap = document.createElement('div');
  wrap.className = 'ext-link-row';
  for (const l of links) {
    const a = document.createElement('a');
    a.className = 'ext-link-pill';
    a.href = l.href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = l.label;
    wrap.appendChild(a);
  }
  return wrap;
}

/**
 * Startup Environment Setup Helper popup (strictly guided — NEVER runs auto-install over HTTP).
 * Checks bootstrap rclone availability and, on Android/Termux, /api/fs/diagnostics Internal Storage read access.
 */
export async function maybeShowEnvSetupHelper({ rclone = {}, platform = {} } = {}) {
  try {
    if (localStorage.getItem(ENV_SETUP_HIDE_KEY) === '1') return false;
  } catch {
    // ignore storage errors
  }

  const missingRclone = rclone?.available === false;
  let missingInternalStorage = false;

  if (platform.isTermux || platform.isAndroid) {
    try {
      const { diagnostics } = await api.get('/api/fs/diagnostics');
      const internal = (diagnostics?.checks || []).find((c) => c.path === '/storage/emulated/0');
      if (internal && !internal.readable) {
        missingInternalStorage = true;
      }
    } catch {
      // ignore transient diagnostics errors during startup
    }
  }

  if (!missingRclone && !missingInternalStorage) return false;
  openEnvSetupHelperDialog({ missingRclone, missingInternalStorage, platform });
  return true;
}

export function openEnvSetupHelperDialog({ missingRclone = false, missingInternalStorage = false, platform = {} } = {}) {
  const isMobileAndroid = Boolean(platform.isTermux || platform.isAndroid);
  const node = document.createElement('div');
  node.className = 'ext-setup-list';

  const intro = document.createElement('p');
  intro.className = 'ext-setup-note';
  intro.innerHTML = 'Some optional components are not ready yet. MuthuFileSync never runs auto-install commands from the browser — run the command manually in your terminal (or use the launcher <code>Y/N</code> prompt).';
  node.appendChild(intro);

  if (missingRclone) {
    const card = document.createElement('div');
    card.className = 'rclone-ext ext-setup-card';
    card.innerHTML = `
      <div class="ext-setup-head">
        <span>Cloud backend missing: <code>rclone</code></span>
        <span class="status-pill status-warn">Optional for local</span>
      </div>
      <p class="ext-setup-note">
        Required for Google Drive, SFTP, FTP, and More Clouds. Local-to-local folder sync works without it.
        ${platform.isWindows ? 'Manual zip: place <code>rclone.exe</code> in <code>C:\\rclone\\</code> or add it to <code>PATH</code>.' : ''}
      </p>
    `;
    const rcloneCmd = getRcloneInstallCommand(platform);
    if (rcloneCmd !== 'rclone version') {
      card.appendChild(buildCmdCopyRow(rcloneCmd));
    }
    const links = [{ label: 'rclone Downloads', href: OFFICIAL_LINKS.rcloneDownloads }];
    if (isMobileAndroid) {
      links.push({ label: 'Termux (F-Droid)', href: OFFICIAL_LINKS.termuxFdroid });
    }
    card.appendChild(buildLinkRow(links));
    node.appendChild(card);
  }

  if (missingInternalStorage) {
    const card = document.createElement('div');
    card.className = 'rclone-ext ext-setup-card';
    card.innerHTML = `
      <div class="ext-setup-head">
        <span>Android Internal Storage: No Permission</span>
        <span class="status-pill status-err">Permission needed</span>
      </div>
      <p class="ext-setup-note">
        <code>/storage/emulated/0</code> is not readable yet. Run this command in Termux and tap <strong>Allow</strong> on Android&rsquo;s Files permission popup.
      </p>
    `;
    card.appendChild(buildCmdCopyRow('termux-setup-storage'));
    card.appendChild(buildLinkRow([
      { label: 'Termux (F-Droid)', href: OFFICIAL_LINKS.termuxFdroid },
      { label: 'Termux (GitHub)', href: OFFICIAL_LINKS.termuxGithub },
      { label: 'Termux:Widget (F-Droid)', href: OFFICIAL_LINKS.termuxWidgetFdroid },
    ]));
    node.appendChild(card);
  }

  const hideLabel = document.createElement('label');
  hideLabel.className = 'ffs-cs-chk';
  hideLabel.style.marginTop = '2px';
  const hideChk = document.createElement('input');
  hideChk.type = 'checkbox';
  hideChk.id = 'envSetupDontShowAgain';
  hideLabel.appendChild(hideChk);
  hideLabel.appendChild(document.createTextNode(" Don't show again"));
  node.appendChild(hideLabel);

  const persistHide = () => {
    if (!hideChk.checked) return;
    try {
      localStorage.setItem(ENV_SETUP_HIDE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  openModal({
    title: 'Environment Setup Helper',
    icon: 'msg_warning.png',
    rclone: true,
    size: 'narrow',
    bodyNode: node,
    buttons: [
      {
        label: 'Continue for local-only sync',
        className: 'btn-primary',
        onClick: (h) => {
          persistHide();
          h.close();
        },
      },
    ],
    onClose: persistHide,
  });
}

/**
 * Check Cloud Quota (rclone about) popup modal.
 */
export async function openCloudQuotaDialog() {
  const node = document.createElement('div');
  node.innerHTML = `<div style="color:var(--fg-subtle)">Loading configured remotes...</div>`;
  openModal({
    title: 'Check Cloud Quota (rclone about)',
    icon: 'cloud_small.png',
    rclone: true,
    bodyNode: node,
    buttons: [{ label: 'Close' }],
  });

  try {
    const { accounts } = await api.get('/api/cloud/accounts');
    if (!accounts?.length) {
      node.innerHTML = `<div class="rclone-ext">No rclone cloud remotes configured yet. Use the <strong>&#9729;</strong> button on a folder pair to connect a cloud account.</div>`;
      return;
    }

    node.innerHTML = `
      <div class="field-row">
        <label>Select remote</label>
        <div style="display:flex;gap:6px">
          <select id="qRemoteSel" class="select-input" style="flex:1">
            ${accounts.map((a) => `<option value="${escapeHtml(a.spec)}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`).join('')}
          </select>
          <button type="button" class="btn btn-rclone" id="qCheckBtn">Check Quota</button>
        </div>
      </div>
      <div id="qResult" class="rclone-ext" style="margin-top:8px">Click <strong>Check Quota</strong> to run <code>rclone about</code>.</div>
    `;

    const sel = node.querySelector('#qRemoteSel');
    const resEl = node.querySelector('#qResult');
    const run = async () => {
      resEl.textContent = `Querying ${sel.value}...`;
      try {
        const { quota } = await api.get(`/api/cloud/quota?spec=${encodeURIComponent(sel.value)}`);
        resEl.innerHTML = `
          <table class="kv-table">
            <tr><td>Remote</td><td><code>${escapeHtml(quota.spec)}</code></td></tr>
            <tr><td>Total</td><td>${quota.total !== null ? formatBytes(quota.total) : 'Unlimited / N/A'}</td></tr>
            <tr><td>Used</td><td>${quota.used !== null ? formatBytes(quota.used) : 'N/A'}</td></tr>
            <tr><td>Free</td><td>${quota.free !== null ? formatBytes(quota.free) : 'N/A'}</td></tr>
            <tr><td>Trashed</td><td>${quota.trashed !== null ? formatBytes(quota.trashed) : 'N/A'}</td></tr>
          </table>`;
      } catch (err) {
        resEl.innerHTML = `<span style="color:var(--err-fg)">${escapeHtml(err.message)}</span>`;
      }
    };
    node.querySelector('#qCheckBtn').addEventListener('click', run);
    run();
  } catch (err) {
    node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
  }
}

/**
 * Local Storage & SD Card Access (Android / Termux & Desktop diagnostics).
 */
export async function openStorageDiagnostics() {
  const node = document.createElement('div');
  node.innerHTML = `<div>Checking storage roots &amp; permissions...</div>`;
  openModal({
    title: 'Local Storage & SD Card Access',
    icon: 'drive.png',
    rclone: true,
    bodyNode: node,
    buttons: [{ label: 'Close' }],
  });

  try {
    const { diagnostics: d } = await api.get('/api/fs/diagnostics');
    const rows = (d.checks || []).map((c) => `
      <tr>
        <td>${escapeHtml(c.label)}<br><code>${escapeHtml(c.path)}</code></td>
        <td>
          <span class="status-pill ${c.readable ? 'status-ok' : c.exists ? 'status-warn' : 'status-err'}">
            ${c.readable ? (c.writable ? 'Read/Write' : 'Read Only') : c.exists ? 'No Permission' : 'Missing'}
          </span>
        </td>
      </tr>`).join('');
    const isMobileAndroid = Boolean(d.isTermux || d.isAndroid);
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="rclone-ext" style="margin-bottom:10px">${escapeHtml(d.hint)}</div>
      <table class="kv-table">
        <tr><td>Platform</td><td><code>${escapeHtml(d.platform)} (${escapeHtml(d.arch)})${d.isTermux ? ' — Termux' : ''}</code></td></tr>
        ${rows}
      </table>`;
    if (isMobileAndroid) {
      const setup = document.createElement('div');
      setup.className = 'rclone-ext ext-setup-card';
      setup.style.marginTop = '10px';
      setup.innerHTML = `<p class="ext-setup-note">Grant Android Files access in Termux:</p>`;
      setup.appendChild(buildCmdCopyRow('termux-setup-storage'));
      setup.appendChild(buildLinkRow([
        { label: 'Termux (F-Droid)', href: OFFICIAL_LINKS.termuxFdroid },
        { label: 'Termux (GitHub)', href: OFFICIAL_LINKS.termuxGithub },
        { label: 'Termux:Widget (F-Droid)', href: OFFICIAL_LINKS.termuxWidgetFdroid },
        { label: 'Termux:Widget (GitHub)', href: OFFICIAL_LINKS.termuxWidgetGithub },
      ]));
      body.appendChild(setup);
    }
    node.innerHTML = '';
    node.appendChild(body);
  } catch (err) {
    node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
  }
}

/**
 * rclone Version & Config Paths Info popup modal.
 */
export async function openRcloneInfo(platform = {}) {
  const node = document.createElement('div');
  node.innerHTML = `<div>Querying rclone...</div>`;
  openModal({
    title: 'rclone Version & Config Paths Info',
    icon: 'command_line.png',
    rclone: true,
    bodyNode: node,
    buttons: [{ label: 'Close' }],
  });

  try {
    const info = await api.get('/api/cloud/info');
    const body = document.createElement('div');
    body.innerHTML = `
      <table class="kv-table">
        <tr><td>Available</td><td><span class="status-pill ${info.version?.available ? 'status-ok' : 'status-err'}">${info.version?.available ? 'Yes' : 'Not Found'}</span></td></tr>
        <tr><td>Version</td><td><code>${escapeHtml(info.version?.version || 'N/A')}</code></td></tr>
        <tr><td>Binary</td><td><code>${escapeHtml(info.version?.binary || 'N/A')}</code></td></tr>
        <tr><td>Config file</td><td><code>${escapeHtml(info.paths?.configFile || 'N/A')}</code></td></tr>
        <tr><td>Cache dir</td><td><code>${escapeHtml(info.paths?.cacheDir || 'N/A')}</code></td></tr>
        <tr><td>Temp dir</td><td><code>${escapeHtml(info.paths?.tempDir || 'N/A')}</code></td></tr>
      </table>`;
    const linksWrap = document.createElement('div');
    linksWrap.className = 'rclone-ext ext-setup-card';
    linksWrap.style.marginTop = '10px';
    const cmd = getRcloneInstallCommand(platform);
    linksWrap.innerHTML = `<p class="ext-setup-note">${info.version?.available ? 'Official downloads &amp; documentation:' : 'Install <code>rclone</code> manually to enable cloud storage:'}</p>`;
    if (cmd !== 'rclone version') {
      linksWrap.appendChild(buildCmdCopyRow(cmd));
    }
    const links = [
      { label: 'rclone Downloads', href: OFFICIAL_LINKS.rcloneDownloads },
      { label: 'Node.js Official', href: OFFICIAL_LINKS.nodejs },
    ];
    if (platform.isTermux || platform.isAndroid) {
      links.push({ label: 'Termux (F-Droid)', href: OFFICIAL_LINKS.termuxFdroid });
    }
    linksWrap.appendChild(buildLinkRow(links));
    body.appendChild(linksWrap);
    node.innerHTML = '';
    node.appendChild(body);
  } catch (err) {
    node.innerHTML = `<div style="color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
  }
}

/**
 * Reset Global Settings to Default... popup modal.
 * Calls POST /api/config/reset with keepProfiles & keepSmtp checkboxes (both checked by default).
 */
export function openResetGlobalConfigDialog({ onReset } = {}) {
  const node = document.createElement('div');
  node.className = 'rclone-ext';
  node.innerHTML = `
    <p style="margin:0 0 10px;line-height:1.45">
      Reset <code>config.json</code> back to clean factory defaults (notification tones, default excludes, view preferences, folder history, active job settings, and cached comparison results).
    </p>
    <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:6px">
      <label class="ffs-cs-chk"><input type="checkbox" id="rcResetKeepProfiles" checked> Keep saved <code>Profiles/</code></label>
      <label class="ffs-cs-chk"><input type="checkbox" id="rcResetKeepSmtp" checked> Keep SMTP Email Server settings</label>
    </div>
    <p style="margin:8px 0 0;font-size:11.5px;color:var(--fg-muted)">
      Unchecking <strong>Keep saved Profiles/</strong> permanently deletes all saved profile JSON files.
    </p>
  `;

  openModal({
    title: 'Reset Global Settings to Default',
    icon: 'reset_sicon.png',
    size: 'narrow',
    rclone: true,
    bodyNode: node,
    buttons: [
      {
        label: 'Reset to Default',
        className: 'btn-danger',
        onClick: async (h) => {
          const keepProfiles = node.querySelector('#rcResetKeepProfiles').checked;
          const keepSmtp = node.querySelector('#rcResetKeepSmtp').checked;
          try {
            const res = await api.post('/api/config/reset', { keepProfiles, keepSmtp });
            if (typeof onReset === 'function') onReset(res);
            toast('Global settings reset to defaults.', 'rc');
            h.close();
          } catch (err) {
            toast(err.message, 'err');
          }
        },
      },
      { label: 'Cancel' },
    ],
  });
}
