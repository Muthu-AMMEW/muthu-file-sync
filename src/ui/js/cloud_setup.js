// PearlFileSync — Strict 1:1 Access Online Storage Dialog & Cloud Folder Picker
// Exact port of FreeFileSync/Source/ui/gui_generated.h/.cpp:
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).
//   - CloudSetupDlgGenerated (Google Drive, SFTP, FTP native tabs — ZERO clutter!)
//   - AbstractFolderPickerGenerated (Cloud folder picker modal)
// Plus strictly isolated 4th cyan tab "More Clouds" for all other rclone providers.
// Live OAuth link appears ONLY inside a temporary authorization modal while OAuth runs.

import {
  api,
  confirmDialog,
  escapeHtml,
  iconUrl,
  isCloudSpec,
  openContextMenu,
  openModal,
  promptDialog,
  toast,
} from './shared.js';

function parseSpecParts(spec) {
  const s = String(spec || '').trim();
  if (!isCloudSpec(s)) return { remote: '', path: '' };
  const idx = s.indexOf(':');
  return {
    remote: s.slice(0, idx),
    path: s.slice(idx + 1).replace(/^\/+/, '').replace(/\/+$/, ''),
  };
}

function buildSpec(remote, relPath = '') {
  const r = String(remote || '').replace(/:$/, '').trim();
  if (!r) return '';
  const p = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  return p ? `${r}:${p}` : `${r}:`;
}

function parentCloudSpec(spec) {
  const { remote, path } = parseSpecParts(spec);
  if (!remote) return '';
  if (!path) return `${remote}:`;
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return parts.length ? `${remote}:${parts.join('/')}` : `${remote}:`;
}

function clampParallel(val) {
  const n = parseInt(val, 10);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(32, n));
}

function sanitizeRemoteName(raw, fallback = 'remote') {
  const s = String(raw || '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '');
  return s || fallback;
}

function suggestRemoteName(base, accounts = []) {
  const used = new Set((accounts || []).map((a) => String(a.name || '').toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}${i}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${base}_${Date.now()}`;
}

// [PFS-EXT:START gdrive-credentials-popup] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
// ---------------------------------------------------------------------------
// Google Drive Credentials Popup (rclone client_id / client_secret / scope)
// Used by BOTH the native "Google Drive" tab and "More Clouds" tab so the
// native tab stays 1:1 clean when idle while supporting custom OAuth creds.
// ---------------------------------------------------------------------------
export function openGoogleDriveAddDialog({ accounts = [], defaultName = '', existing = null } = {}) {
  const isEdit = Boolean(existing?.name);
  const existingCfg = existing?.config || {};
  const hasSavedSecret = Boolean(existingCfg.client_secret);
  const initialName = isEdit ? existing.name : (defaultName || suggestRemoteName('gdrive', accounts));
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, h) => {
      if (settled) return;
      settled = true;
      h.close();
      resolve(val);
    };

    const node = document.createElement('div');
    node.className = 'rclone-ext gd-cred-form';
    node.innerHTML = `
      <div class="field-row">
        <label for="gdName">Account name (<code>rclone</code> remote name):</label>
        <input type="text" class="text-input" id="gdName" value="${escapeHtml(initialName)}" placeholder="gdrive" autocomplete="off" ${isEdit ? 'disabled' : ''}>
      </div>
      <div class="field-row">
        <label for="gdClientId">Google OAuth Client ID (<code>client_id</code>) <span class="gd-cred-opt">optional</span>:</label>
        <input type="text" class="text-input" id="gdClientId" value="${escapeHtml(isEdit ? (existingCfg.client_id || '') : '')}" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off">
      </div>
      <div class="field-row">
        <label for="gdClientSecret">Google OAuth Client Secret (<code>client_secret</code>) <span class="gd-cred-opt">${isEdit && hasSavedSecret ? 'leave blank to keep existing' : 'optional'}</span>:</label>
        <input type="password" class="text-input" id="gdClientSecret" placeholder="${isEdit && hasSavedSecret ? 'Leave blank to keep existing secret' : 'GOCSPX-...'}" autocomplete="new-password">
        <label class="ffs-cs-chk" style="margin-top:4px"><input type="checkbox" id="gdShowSecret"> Show client secret</label>
      </div>
      <div class="field-row">
        <label for="gdScope">Access scope (<code>scope</code>):</label>
        <select class="select-input" id="gdScope">
          <option value="">Default (full Google Drive access)</option>
          <option value="drive">drive — Full access (excluding App Data)</option>
          <option value="drive.file">drive.file — Only files created by rclone</option>
          <option value="drive.readonly">drive.readonly — Read-only access</option>
          <option value="drive.appfolder">drive.appfolder — App Data folder only</option>
          <option value="drive.metadata.readonly">drive.metadata.readonly — Metadata read-only</option>
        </select>
      </div>
      <details class="gd-cred-adv" ${isEdit && (existingCfg.root_folder_id || existingCfg.service_account_file) ? 'open' : ''}>
        <summary>Advanced options (optional)</summary>
        <div class="field-row" style="margin-top:8px">
          <label for="gdRootFolderId">Root folder ID (<code>root_folder_id</code>):</label>
          <input type="text" class="text-input" id="gdRootFolderId" value="${escapeHtml(isEdit ? (existingCfg.root_folder_id || '') : '')}" placeholder="Optional Google Drive folder ID" autocomplete="off">
        </div>
        <div class="field-row" style="margin-bottom:0">
          <label for="gdServiceAcct">Service account JSON path (<code>service_account_file</code>):</label>
          <input type="text" class="text-input" id="gdServiceAcct" value="${escapeHtml(isEdit ? (existingCfg.service_account_file || '') : '')}" placeholder="Leave blank for browser OAuth login" autocomplete="off">
        </div>
      </details>
      <p class="gd-cred-hint">
        ${isEdit
          ? 'Updates this <code>rclone</code> remote without disconnecting it. After changing OAuth credentials or scope, run <strong>Reconnect</strong> to refresh the token.'
          : 'Leave <code>client_id</code> and <code>client_secret</code> blank to use <code>rclone</code>\'s built-in shared credentials, or enter your own Google Cloud OAuth credentials for faster and more reliable access.'}
      </p>
    `;

    if (isEdit && existingCfg.scope) {
      const scopeSel = node.querySelector('#gdScope');
      if (Array.from(scopeSel.options).some((o) => o.value === existingCfg.scope)) {
        scopeSel.value = existingCfg.scope;
      }
    }

    const secretInput = node.querySelector('#gdClientSecret');
    node.querySelector('#gdShowSecret').addEventListener('change', (e) => {
      secretInput.type = e.target.checked ? 'text' : 'password';
    });

    const nameInput = node.querySelector('#gdName');
    const submit = (h) => {
      const name = isEdit ? existing.name : sanitizeRemoteName(nameInput.value.trim(), '');
      if (!name) {
        toast('Please enter a valid account name.', 'warn');
        nameInput.focus();
        return;
      }
      const clientId = node.querySelector('#gdClientId').value.trim();
      const clientSecret = secretInput.value.trim();
      const secretAvailable = Boolean(clientSecret) || (isEdit && hasSavedSecret);
      if ((clientId && !secretAvailable) || (!clientId && clientSecret)) {
        toast('Enter both client_id and client_secret, or leave both blank.', 'warn');
        (clientId ? secretInput : node.querySelector('#gdClientId')).focus();
        return;
      }
      const scope = node.querySelector('#gdScope').value;
      const rootFolderId = node.querySelector('#gdRootFolderId').value.trim();
      const serviceAccountFile = node.querySelector('#gdServiceAcct').value.trim();

      const params = {};
      if (isEdit) {
        // Send explicit empty string for cleared non-secret fields; omit blank secret to preserve existing
        params.client_id = clientId;
        if (clientSecret) params.client_secret = clientSecret;
        params.scope = scope;
        params.root_folder_id = rootFolderId;
        params.service_account_file = serviceAccountFile;
      } else {
        if (clientId) params.client_id = clientId;
        if (clientSecret) params.client_secret = clientSecret;
        if (scope) params.scope = scope;
        if (rootFolderId) params.root_folder_id = rootFolderId;
        if (serviceAccountFile) params.service_account_file = serviceAccountFile;
      }

      finish({ mode: isEdit ? 'edit' : 'create', name, type: 'drive', params, allowOAuth: !isEdit && !serviceAccountFile }, h);
    };

    const modal = openModal({
      title: isEdit ? 'Edit Google Drive Connection' : 'Add Google Drive Connection',
      icon: 'google_drive.png',
      rclone: true,
      bodyNode: node,
      buttons: [
        { label: isEdit ? 'Save Changes' : 'Connect / Authorize', className: 'btn-primary', onClick: submit },
        { label: 'Cancel', onClick: (h) => finish(null, h) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit(modal);
    });
    setTimeout(() => {
      const focusEl = isEdit ? node.querySelector('#gdClientId') : nameInput;
      focusEl.focus();
      focusEl.select();
    }, 20);
  });
}

// [PFS-EXT:END gdrive-credentials-popup]

// [PFS-EXT:START oauth-wait-popup] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
// ---------------------------------------------------------------------------
// Temporary OAuth Progress Popup (shown ONLY while Add Connection OAuth runs!)
// ---------------------------------------------------------------------------
function openOAuthWaitModal(remoteName, { icon = 'google_drive.png', onCancel } = {}) {
  const node = document.createElement('div');
  node.innerHTML = `
    <div style="font-weight:600;margin-bottom:8px" id="oaState">Waiting for authorization for "${escapeHtml(remoteName)}"...</div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <a id="oaLink" class="btn btn-rclone" href="#" target="_blank" rel="noopener" hidden>Open Authorization Link</a>
      <button type="button" class="btn" id="oaCopy" hidden>Copy URL</button>
    </div>
    <pre class="cs-oauth-log" id="oaLog"></pre>
  `;
  const stateEl = node.querySelector('#oaState');
  const linkEl = node.querySelector('#oaLink');
  const copyEl = node.querySelector('#oaCopy');
  const logEl = node.querySelector('#oaLog');

  let timer = null;
  let finished = false;
  let cancelSent = false;
  const stop = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };
  const triggerCancel = () => {
    if (finished || cancelSent) return;
    cancelSent = true;
    api.post('/api/cloud/auth-cancel').catch(() => {});
    if (typeof onCancel === 'function') onCancel();
  };

  const modal = openModal({
    title: 'Authorize Account',
    icon,
    rclone: true,
    size: 'narrow',
    bodyNode: node,
    buttons: [
      {
        label: 'Cancel',
        onClick: (h) => {
          stop();
          triggerCancel();
          h.close();
        },
      },
    ],
    onClose: () => {
      stop();
      triggerCancel();
    },
  });

  const poll = async () => {
    try {
      const { auth } = await api.get('/api/cloud/auth-status');
      if (!auth) return;
      if (auth.authUrl) {
        linkEl.href = auth.authUrl;
        linkEl.hidden = false;
        copyEl.hidden = false;
        copyEl.onclick = async () => {
          try {
            await navigator.clipboard.writeText(auth.authUrl);
            toast('Copied authorization URL.', 'rc');
          } catch {
            toast(auth.authUrl, 'info', 6000);
          }
        };
      }
      if (Array.isArray(auth.logs) && auth.logs.length) {
        logEl.textContent = auth.logs.map((l) => l.text).join('\n');
        logEl.scrollTop = logEl.scrollHeight;
      }
      if (auth.done) {
        finished = true;
        stateEl.textContent = `Authorized "${auth.remoteName}".`;
        stop();
      } else if (auth.error) {
        finished = true;
        stateEl.textContent = `Error: ${auth.error}`;
        stop();
      }
    } catch {
      // ignore transient error
    }
  };

  poll();
  timer = setInterval(poll, 700);
  return {
    close: () => {
      finished = true;
      stop();
      modal.close();
    },
  };
}
// [PFS-EXT:END oauth-wait-popup]

// ---------------------------------------------------------------------------
// 1:1 AbstractFolderPickerGenerated — Cloud Folder Picker Modal
// ---------------------------------------------------------------------------
export async function openCloudFolderPicker({ spec = '', title = 'Select Cloud Folder' } = {}) {
  const startParts = parseSpecParts(spec);
  if (!startParts.remote) {
    toast('Select or configure a connection first.', 'warn');
    return null;
  }

  let currentSpec = buildSpec(startParts.remote, startParts.path);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, handle) => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(val);
    };

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="browser-path-bar">
        <button type="button" class="btn" id="cfUpBtn" title="Parent folder">&#8593; Up</button>
        <input type="text" class="text-input" id="cfPathInput" value="${escapeHtml(currentSpec)}" placeholder="remote:path">
        <button type="button" class="btn" id="cfGoBtn">Go</button>
        <button type="button" class="btn" id="cfMkdirBtn">+ New Folder</button>
      </div>
      <div class="cf-breadcrumb" id="cfBreadcrumb"></div>
      <div class="browser-list" id="cfList"></div>
      <div class="cf-status" id="cfStatus"></div>
    `;

    const upBtn = wrap.querySelector('#cfUpBtn');
    const pathInput = wrap.querySelector('#cfPathInput');
    const goBtn = wrap.querySelector('#cfGoBtn');
    const mkdirBtn = wrap.querySelector('#cfMkdirBtn');
    const breadEl = wrap.querySelector('#cfBreadcrumb');
    const listEl = wrap.querySelector('#cfList');
    const statusEl = wrap.querySelector('#cfStatus');

    const renderBreadcrumbs = (targetSpec) => {
      const { remote, path } = parseSpecParts(targetSpec);
      breadEl.innerHTML = '';
      const rootBtn = document.createElement('button');
      rootBtn.type = 'button';
      rootBtn.className = 'cf-crumb';
      rootBtn.textContent = `${remote}:/`;
      rootBtn.addEventListener('click', () => loadDir(`${remote}:`));
      breadEl.appendChild(rootBtn);

      const parts = path ? path.split('/').filter(Boolean) : [];
      let accum = '';
      parts.forEach((seg, idx) => {
        accum = accum ? `${accum}/${seg}` : seg;
        const target = buildSpec(remote, accum);
        const sep = document.createElement('span');
        sep.className = 'cf-crumb-sep';
        sep.textContent = '/';
        breadEl.appendChild(sep);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cf-crumb${idx === parts.length - 1 ? ' active' : ''}`;
        btn.textContent = seg;
        btn.addEventListener('click', () => loadDir(target));
        breadEl.appendChild(btn);
      });
    };

    const loadDir = async (targetSpec) => {
      currentSpec = targetSpec.includes(':') ? targetSpec : `${startParts.remote}:${targetSpec}`;
      pathInput.value = currentSpec;
      const { path } = parseSpecParts(currentSpec);
      upBtn.disabled = !path;
      renderBreadcrumbs(currentSpec);
      statusEl.textContent = `Loading ${currentSpec}...`;
      listEl.innerHTML = `<div class="ffs-cs-list-empty">Loading folders...</div>`;

      try {
        const res = await api.get(`/api/cloud/browse?spec=${encodeURIComponent(currentSpec)}`);
        const entries = res.entries || [];
        statusEl.textContent = `${entries.length} folder(s)`;
        if (!entries.length) {
          listEl.innerHTML = `<div class="ffs-cs-list-empty">No subfolders found.</div>`;
          return;
        }
        listEl.innerHTML = '';
        for (const ent of entries) {
          const row = document.createElement('div');
          row.className = 'browser-item';
          row.innerHTML = `<img src="${iconUrl('root_folder.png')}" alt=""><span>${escapeHtml(ent.name)}</span>`;
          row.addEventListener('click', () => loadDir(ent.path));
          listEl.appendChild(row);
        }
      } catch (err) {
        statusEl.textContent = 'Error';
        listEl.innerHTML = `<div class="ffs-cs-list-empty" style="color:var(--err-fg)"><img src="${iconUrl('msg_error.png')}" alt="" style="width:14px;height:14px;vertical-align:middle;margin-right:6px">${escapeHtml(err.message)}</div>`;
      }
    };

    const modal = openModal({
      title,
      icon: 'server.png',
      bodyNode: wrap,
      buttons: [
        { label: 'OK', className: 'btn-primary', onClick: (h) => finish(pathInput.value.trim() || currentSpec, h) },
        { label: 'Cancel', onClick: (h) => finish(null, h) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });

    upBtn.addEventListener('click', () => loadDir(parentCloudSpec(currentSpec)));
    goBtn.addEventListener('click', () => loadDir(pathInput.value.trim()));
    pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadDir(pathInput.value.trim());
    });
    mkdirBtn.addEventListener('click', async () => {
      const folderName = await promptDialog({
        title: 'Create Folder',
        label: `New folder inside "${currentSpec}":`,
        placeholder: 'Folder name',
        okLabel: 'Create',
      });
      if (!folderName) return;
      const base = parseSpecParts(currentSpec);
      const newSpec = buildSpec(base.remote, base.path ? `${base.path}/${folderName}` : folderName);
      try {
        await api.post('/api/cloud/mkdir', { spec: newSpec });
        toast(`Created folder: ${folderName}`, 'ok');
        loadDir(currentSpec);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    loadDir(currentSpec);
    return modal;
  });
}

// ---------------------------------------------------------------------------
// 1:1 CloudSetupDlgGenerated — Access Online Storage Dialog
// ---------------------------------------------------------------------------
export async function openCloudSetupDialog({
  initialSpec = '',
  title = 'Access Online Storage',
  parallelOps = 1,
} = {}) {
  const initParts = parseSpecParts(initialSpec);

  let providers = [];
  let accounts = [];
  let activeTab = 'drive'; // 'drive' | 'sftp' | 'ftp' | 'more'
  let selectedGdriveName = '';
  let selectedMoreName = '';
  let selectedMoreProvider = '';
  let addingMore = false;
  let userPickedTab = false;
  let dataLoading = true;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, handle) => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(val);
    };

    const node = document.createElement('div');
    node.className = 'ffs-cs-dialog';
    node.innerHTML = `
      <!-- Top Strip: Cloud icon + Connection type toggles -->
      <div class="ffs-cs-top">
        <img src="${iconUrl('cloud.png')}" alt="" class="ffs-cs-cloud-ico">
        <div class="ffs-cs-type-wrap">
          <div class="ffs-cs-type-label">Connection type:</div>
          <div class="ffs-cs-tabs">
            <button type="button" class="ffs-cs-tab" data-tab="drive">
              <img src="${iconUrl('google_drive.png')}" alt="">
              <span>Google Drive</span>
            </button>
            <button type="button" class="ffs-cs-tab" data-tab="sftp">
              <span>SFTP</span>
            </button>
            <button type="button" class="ffs-cs-tab" data-tab="ftp">
              <span>FTP</span>
            </button>
            <!-- [PFS-EXT:START more-clouds-tab] DO NOT DELETE/OVERWRITE during FreeFileSync upgrade -->
            <button type="button" class="ffs-cs-tab ffs-cs-tab-more" data-tab="more">
              <img src="${iconUrl('cloud_small.png')}" alt="">
              <span>More Clouds</span>
              <span class="rc-tag">rclone</span>
            </button>
            <!-- [PFS-EXT:END more-clouds-tab] -->
          </div>
        </div>
      </div>

      <!-- Main white panel (m_panel41) -->
      <div class="ffs-cs-panel">
        <!-- 1. Google Drive Native 2-Column Layout (bSizerGdrive) -->
        <div class="ffs-cs-gdrive" id="csPaneGdrive">
          <div class="ffs-cs-col">
            <div class="ffs-cs-col-head">
              <img src="${iconUrl('user.png')}" alt="">
              <span>Connected user accounts:</span>
            </div>
            <div class="ffs-cs-listbox" id="csGdriveUsers"></div>
            <div class="ffs-cs-btn-pair">
              <button type="button" class="btn" id="csGdriveAdd">
                <img src="${iconUrl('user_add.png')}" alt="">
                <span>Add connection</span>
              </button>
              <button type="button" class="btn" id="csGdriveRemove" disabled>
                <img src="${iconUrl('user_remove.png')}" alt="">
                <span>Disconnect</span>
              </button>
            </div>
          </div>
          <div class="ffs-cs-vline"></div>
          <div class="ffs-cs-col">
            <div class="ffs-cs-col-head">
              <img src="${iconUrl('drive.png')}" alt="">
              <span>Select drive:</span>
            </div>
            <div class="ffs-cs-listbox" id="csGdriveDrives"></div>
          </div>
        </div>

        <!-- 2 & 3. Native Server Bar (bSizerServer — SFTP & FTP) -->
        <div class="ffs-cs-server-row" id="csPaneServer" hidden>
          <img src="${iconUrl('server.png')}" alt="">
          <label for="csServerHost">Server name or IP address:</label>
          <input type="text" class="text-input ffs-cs-server-input" id="csServerHost" placeholder="website.com">
          <label for="csServerPort">Port:</label>
          <input type="text" class="text-input ffs-cs-port-input" id="csServerPort" value="22">
        </div>

        <!-- 2 & 3. Native Auth / Encryption Row (bSizerAuth — SFTP & FTP) -->
        <div class="ffs-cs-auth-row" id="csPaneAuth" hidden>
          <!-- FTP Encryption -->
          <div class="ffs-cs-radio-col" id="csFtpEncrypt" hidden>
            <div class="ffs-cs-radio-title">Encryption:</div>
            <label class="ffs-cs-radio"><input type="radio" name="csFtpEnc" value="none" checked> Disabled</label>
            <label class="ffs-cs-radio"><input type="radio" name="csFtpEnc" value="ssl"> Explicit SSL/TLS</label>
          </div>
          <!-- SFTP Auth -->
          <div class="ffs-cs-radio-col" id="csSftpAuth">
            <div class="ffs-cs-radio-title">Authentication:</div>
            <label class="ffs-cs-radio"><input type="radio" name="csSftpAuth" value="password" checked> Password</label>
            <label class="ffs-cs-radio"><input type="radio" name="csSftpAuth" value="keyfile"> Key file</label>
            <label class="ffs-cs-radio"><input type="radio" name="csSftpAuth" value="agent"> SSH agent</label>
          </div>
          <div class="ffs-cs-vline"></div>
          <div class="ffs-cs-auth-fields">
            <label for="csAuthUser">Username:</label>
            <input type="text" class="text-input" id="csAuthUser" autocomplete="off">

            <label for="csKeyFile" id="csKeyFileLbl" hidden>Private key file:</label>
            <div class="ffs-cs-inline-group" id="csKeyFileRow" hidden>
              <input type="text" class="text-input" id="csKeyFile" placeholder="~/.ssh/id_ed25519">
            </div>

            <label for="csAuthPass" id="csAuthPassLbl">Password:</label>
            <input type="password" class="text-input" id="csAuthPass" autocomplete="new-password">

            <div class="ffs-cs-pw-opts">
              <label class="ffs-cs-chk"><input type="checkbox" id="csShowPass"> Show password</label>
              <label class="ffs-cs-chk" title="Not supported by rclone backend (credentials are stored obscured in rclone.conf)"><input type="checkbox" id="csPromptPass" disabled> Prompt during login</label>
            </div>
          </div>
        </div>

        <!-- [PFS-EXT:START more-clouds-pane] Strictly isolated More Clouds Tab — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade -->
        <div class="ffs-cs-more" id="csPaneMore" hidden>
          <div class="ffs-cs-more-grid">
            <div class="ffs-cs-more-box">
              <label class="ffs-cs-col-head"><span>Configured remotes:</span></label>
              <div class="ffs-cs-listbox" id="csMoreList"></div>
              <div class="ffs-cs-btn-pair ext-more-btn-row">
                <button type="button" class="btn btn-rclone" id="csMoreAdd">
                  <img src="${iconUrl('user_add.png')}" alt="">
                  <span>Add connection</span>
                </button>
                <button type="button" class="btn" id="csMoreEdit" disabled>
                  <span>Edit</span>
                </button>
                <button type="button" class="btn" id="csMoreReconnect" disabled>
                  <span>Reconnect</span>
                </button>
                <button type="button" class="btn" id="csMoreRemove" disabled>
                  <img src="${iconUrl('user_remove.png')}" alt="">
                  <span>Disconnect</span>
                </button>
              </div>
            </div>
            <div class="ffs-cs-more-box">
              <label class="ffs-cs-col-head"><span>Provider (rclone):</span></label>
              <input type="text" class="text-input" id="csMoreSearch" placeholder="Filter (OneDrive, Dropbox, MEGA, WebDAV, S3...)">
              <select class="select-input" id="csMoreProvider" size="5" style="height:auto;min-height:92px"></select>
            </div>
          </div>
          <div class="ffs-cs-more-form" id="csMoreForm" hidden></div>
        </div>
        <!-- [PFS-EXT:END more-clouds-pane] -->

        <!-- Shared Directory on server + top-right Access timeout -->
        <div class="ffs-cs-dir-section">
          <div class="ffs-cs-dir-top">
            <div class="ffs-cs-dir-label">
              <img src="${iconUrl('root_folder.png')}" alt="">
              <span>Directory on server:</span>
            </div>
            <div class="ffs-cs-timeout-box" id="csTimeoutBox">
              <label for="csTimeout">Access timeout (in seconds):</label>
              <input type="number" class="ffs-cs-spin" id="csTimeout" min="1" max="3600" value="20">
            </div>
          </div>
          <div class="ffs-cs-dir-input-row">
            <input type="text" class="text-input" id="csServerPath" value="${escapeHtml(initParts.path ? `/${initParts.path}` : '/')}" placeholder="/">
            <button type="button" class="btn" id="csBtnBrowse">Browse</button>
          </div>
        </div>
      </div>

      <!-- Performance improvements strip (native FFS layout, Donation locks removed!) -->
      <div class="ffs-cs-perf-head">
        <img src="${iconUrl('speed.png')}" alt="">
        <span>Performance improvements:</span>
      </div>
      <div class="ffs-cs-perf-body">
        <div class="ffs-cs-perf-lbl">
          Parallel file operations:
          <small>(Connections)</small>
        </div>
        <div class="ffs-cs-perf-ctrl">
          <input type="number" class="ffs-cs-spin" id="csParallelOps" min="1" max="32" value="${clampParallel(parallelOps)}">
          <span class="ffs-cs-perf-hint">(1–32 concurrent transfers)</span>
        </div>

        <div class="ffs-cs-perf-lbl" id="csSftpChanLbl" hidden>SFTP channels per connection:</div>
        <div class="ffs-cs-perf-ctrl" id="csSftpChanCtrl" hidden>
          <input type="number" class="ffs-cs-spin" id="csSftpChan" min="1" max="32" value="1" disabled title="Not supported by rclone SFTP backend (use Parallel file operations above)">
          <span class="ffs-cs-perf-hint">(not used by rclone)</span>
        </div>

        <div class="ffs-cs-perf-lbl" id="csSftpZlibLbl" hidden></div>
        <div class="ffs-cs-perf-ctrl" id="csSftpZlibCtrl" hidden>
          <label class="ffs-cs-chk" title="Not supported by rclone SFTP backend"><input type="checkbox" id="csAllowZlib" disabled> Enable compression <span class="ffs-cs-perf-hint">(zlib — not used by rclone)</span></label>
        </div>
      </div>
    `;

    // Element references
    const tabs = Array.from(node.querySelectorAll('.ffs-cs-tab'));
    const paneGdrive = node.querySelector('#csPaneGdrive');
    const paneServer = node.querySelector('#csPaneServer');
    const paneAuth = node.querySelector('#csPaneAuth');
    const paneMore = node.querySelector('#csPaneMore');
    const timeoutBox = node.querySelector('#csTimeoutBox');

    const gdriveUsersEl = node.querySelector('#csGdriveUsers');
    const gdriveDrivesEl = node.querySelector('#csGdriveDrives');
    const gdriveAddBtn = node.querySelector('#csGdriveAdd');
    const gdriveRemoveBtn = node.querySelector('#csGdriveRemove');

    const serverHostInput = node.querySelector('#csServerHost');
    const serverPortInput = node.querySelector('#csServerPort');
    const ftpEncryptEl = node.querySelector('#csFtpEncrypt');
    const sftpAuthEl = node.querySelector('#csSftpAuth');
    const authUserInput = node.querySelector('#csAuthUser');
    const keyFileLbl = node.querySelector('#csKeyFileLbl');
    const keyFileRow = node.querySelector('#csKeyFileRow');
    const keyFileInput = node.querySelector('#csKeyFile');
    const authPassLbl = node.querySelector('#csAuthPassLbl');
    const authPassInput = node.querySelector('#csAuthPass');
    const showPassChk = node.querySelector('#csShowPass');
    const promptPassChk = node.querySelector('#csPromptPass');

    const moreListEl = node.querySelector('#csMoreList');
    const moreAddBtn = node.querySelector('#csMoreAdd');
    const moreEditBtn = node.querySelector('#csMoreEdit');
    const moreReconnectBtn = node.querySelector('#csMoreReconnect');
    const moreRemoveBtn = node.querySelector('#csMoreRemove');
    const moreSearchInput = node.querySelector('#csMoreSearch');
    const moreProviderSel = node.querySelector('#csMoreProvider');
    const moreFormEl = node.querySelector('#csMoreForm');

    const serverPathInput = node.querySelector('#csServerPath');
    const timeoutInput = node.querySelector('#csTimeout');
    const browseBtn = node.querySelector('#csBtnBrowse');
    const parallelInput = node.querySelector('#csParallelOps');

    const sftpChanLbl = node.querySelector('#csSftpChanLbl');
    const sftpChanCtrl = node.querySelector('#csSftpChanCtrl');
    const sftpZlibLbl = node.querySelector('#csSftpZlibLbl');
    const sftpZlibCtrl = node.querySelector('#csSftpZlibCtrl');

    const updateSftpAuthFields = () => {
      if (activeTab !== 'sftp') {
        keyFileLbl.hidden = true;
        keyFileRow.hidden = true;
        authPassLbl.textContent = 'Password:';
        authPassLbl.hidden = false;
        authPassInput.hidden = false;
        return;
      }
      const mode = node.querySelector('input[name="csSftpAuth"]:checked')?.value || 'password';
      keyFileLbl.hidden = mode !== 'keyfile';
      keyFileRow.hidden = mode !== 'keyfile';
      authPassLbl.hidden = mode === 'agent';
      authPassInput.hidden = mode === 'agent';
      authPassLbl.textContent = mode === 'keyfile' ? 'Key passphrase:' : 'Password:';
    };

    const renderGdriveLists = () => {
      const gAccounts = accounts.filter((a) => a.type === 'drive');
      if (!gAccounts.length) {
        gdriveUsersEl.innerHTML = `<div class="ffs-cs-list-empty">No connected accounts</div>`;
        gdriveDrivesEl.innerHTML = '';
        gdriveRemoveBtn.disabled = true;
        return;
      }
      if (!selectedGdriveName || !gAccounts.some((a) => a.name === selectedGdriveName)) {
        selectedGdriveName = gAccounts[0].name;
      }
      gdriveUsersEl.innerHTML = '';
      for (const acc of gAccounts) {
        const div = document.createElement('div');
        div.className = `ffs-cs-list-item ext-acc-row${acc.name === selectedGdriveName ? ' selected' : ''}`;
        const label = acc.user ? `${acc.name} (${acc.user})` : acc.name;
        div.innerHTML = `<span class="ext-acc-lbl">${escapeHtml(label)}</span><button type="button" class="ext-row-menu-btn" title="Edit / Reconnect" aria-label="Manage ${escapeHtml(acc.name)}">&#8942;</button>`;
        div.addEventListener('click', () => {
          selectedGdriveName = acc.name;
          renderGdriveLists();
        });
        // [PFS-EXT:START gdrive-row-actions] Right-click / dblclick / compact ⋮ popup for Edit & Reconnect (keeps native button bar pure)
        const openRowMenu = (anchorOrEvt) => {
          selectedGdriveName = acc.name;
          openContextMenu(anchorOrEvt, [
            { label: 'Edit credentials...', icon: 'settings.png', onClick: () => editGoogleDrive(acc) },
            { label: 'Reconnect / Re-authorize', icon: 'google_drive.png', onClick: () => reconnectRemote(acc) },
            { separator: true },
            { label: 'Disconnect', icon: 'user_remove.png', onClick: () => disconnectRemote(acc.name) },
          ]);
        };
        div.addEventListener('contextmenu', (e) => { e.preventDefault(); openRowMenu(e); });
        div.addEventListener('dblclick', () => editGoogleDrive(acc));
        div.querySelector('.ext-row-menu-btn').addEventListener('click', (e) => {
          e.stopPropagation();
          openRowMenu(e.currentTarget);
        });
        // [PFS-EXT:END gdrive-row-actions]
        gdriveUsersEl.appendChild(div);
      }
      gdriveRemoveBtn.disabled = !selectedGdriveName;
      gdriveDrivesEl.innerHTML = `<div class="ffs-cs-list-item selected">My Drive (${escapeHtml(selectedGdriveName)}:)</div>`;
    };

    const renderMoreProviders = () => {
      const q = moreSearchInput.value.trim().toLowerCase();
      if (dataLoading && !providers.length) {
        moreProviderSel.innerHTML = `<option disabled value="">Loading providers...</option>`;
        return;
      }
      // Include Google Drive ("drive") in More Clouds as well as the native Google Drive tab
      const extra = providers.filter(
        (p) => (p.name === 'drive' || !p.isPrimary) && (!q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
      );
      extra.sort((a, b) => {
        if (a.name === 'drive' && b.name !== 'drive') return -1;
        if (b.name === 'drive' && a.name !== 'drive') return 1;
        return a.description.localeCompare(b.description);
      });
      moreProviderSel.innerHTML = '';
      for (const p of extra) {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = `${p.description} (${p.name})`;
        if (p.name === selectedMoreProvider) opt.selected = true;
        moreProviderSel.appendChild(opt);
      }
      if (!selectedMoreProvider && extra.length) {
        selectedMoreProvider = extra[0].name;
        moreProviderSel.value = selectedMoreProvider;
      } else if (selectedMoreProvider && !extra.some((p) => p.name === selectedMoreProvider) && extra.length) {
        selectedMoreProvider = extra[0].name;
        moreProviderSel.value = selectedMoreProvider;
      }
    };

    const renderMoreAccounts = () => {
      // Include Google Drive remotes in More Clouds alongside non-SFTP/FTP remotes
      const extraAccounts = accounts.filter((a) => a.type === 'drive' || (a.type !== 'sftp' && a.type !== 'ftp'));
      if (!extraAccounts.length) {
        moreListEl.innerHTML = `<div class="ffs-cs-list-empty">No cloud remotes yet</div>`;
        moreEditBtn.disabled = true;
        moreReconnectBtn.disabled = true;
        moreRemoveBtn.disabled = true;
        return;
      }
      if (!selectedMoreName || !extraAccounts.some((a) => a.name === selectedMoreName)) {
        selectedMoreName = extraAccounts[0].name;
      }
      moreListEl.innerHTML = '';
      for (const acc of extraAccounts) {
        const div = document.createElement('div');
        div.className = `ffs-cs-list-item${acc.name === selectedMoreName ? ' selected' : ''}`;
        div.textContent = `${acc.name}: (${acc.type})`;
        div.addEventListener('click', () => {
          selectedMoreName = acc.name;
          renderMoreAccounts();
        });
        div.addEventListener('dblclick', () => {
          selectedMoreName = acc.name;
          openMoreAddForm(acc);
        });
        div.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          selectedMoreName = acc.name;
          renderMoreAccounts();
          openContextMenu(e, [
            { label: 'Edit...', icon: 'settings.png', onClick: () => openMoreAddForm(acc) },
            { label: 'Reconnect / Re-authorize', icon: acc.type === 'drive' ? 'google_drive.png' : 'cloud_small.png', onClick: () => reconnectRemote(acc) },
            { separator: true },
            { label: 'Disconnect', icon: 'user_remove.png', onClick: () => disconnectRemote(acc.name) },
          ]);
        });
        moreListEl.appendChild(div);
      }
      moreEditBtn.disabled = !selectedMoreName;
      moreReconnectBtn.disabled = !selectedMoreName;
      moreRemoveBtn.disabled = !selectedMoreName;
    };

    const loadSftpFtpFieldsFromExisting = (type) => {
      const match =
        (initParts.remote ? accounts.find((a) => a.name === initParts.remote && a.type === type) : null) ||
        accounts.find((a) => a.type === type);
      if (!match) {
        serverPortInput.value = type === 'sftp' ? '22' : '21';
        timeoutInput.value = '20';
        return;
      }
      const cfg = match.config || {};
      serverHostInput.value = cfg.host || '';
      serverPortInput.value = cfg.port || (type === 'sftp' ? '22' : '21');
      authUserInput.value = cfg.user || '';
      if (cfg.idle_timeout) {
        const m = String(cfg.idle_timeout).match(/^(\d+)s?$/i);
        if (m) timeoutInput.value = m[1];
      }
      if (type === 'sftp') {
        const modeVal = cfg.key_use_agent === 'true' ? 'agent' : (cfg.key_file ? 'keyfile' : 'password');
        const r = node.querySelector(`input[name="csSftpAuth"][value="${modeVal}"]`);
        if (r) r.checked = true;
        keyFileInput.value = cfg.key_file || '';
      }
      if (type === 'ftp') {
        const enc = cfg.explicit_tls === 'true' ? 'ssl' : 'none';
        const r = node.querySelector(`input[name="csFtpEnc"][value="${enc}"]`);
        if (r) r.checked = true;
      }
      updateSftpAuthFields();
    };

    const setTab = (tabName) => {
      activeTab = tabName;
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));

      paneGdrive.hidden = tabName !== 'drive';
      paneServer.hidden = tabName !== 'sftp' && tabName !== 'ftp';
      paneAuth.hidden = tabName !== 'sftp' && tabName !== 'ftp';
      ftpEncryptEl.hidden = tabName !== 'ftp';
      sftpAuthEl.hidden = tabName !== 'sftp';
      paneMore.hidden = tabName !== 'more';
      timeoutBox.hidden = tabName !== 'sftp' && tabName !== 'ftp';

      const isSftp = tabName === 'sftp';
      sftpChanLbl.hidden = !isSftp;
      sftpChanCtrl.hidden = !isSftp;
      sftpZlibLbl.hidden = !isSftp;
      sftpZlibCtrl.hidden = !isSftp;

      addingMore = false;
      moreFormEl.hidden = true;

      if (tabName === 'drive') {
        renderGdriveLists();
      } else if (tabName === 'sftp' || tabName === 'ftp') {
        loadSftpFtpFieldsFromExisting(tabName);
      } else {
        renderMoreProviders();
        renderMoreAccounts();
      }
    };

    const refreshAccounts = async () => {
      const res = await api.get('/api/cloud/accounts');
      accounts = res.accounts || [];
      if (activeTab === 'drive') renderGdriveLists();
      else if (activeTab === 'more') renderMoreAccounts();
    };

    // Ensure SFTP/FTP remote exists in rclone.conf before Browse or OK
    const ensureServerRemote = async () => {
      const host = serverHostInput.value.trim();
      const port = serverPortInput.value.trim() || (activeTab === 'sftp' ? '22' : '21');
      const user = authUserInput.value.trim();
      const pass = authPassInput.value;
      const idleSec = Math.max(1, Math.min(3600, parseInt(timeoutInput.value, 10) || 20));
      if (!host) {
        toast('Please enter a server name or IP address.', 'warn');
        return null;
      }

      const existing = accounts.find(
        (a) => a.type === activeTab && String(a.host || '').toLowerCase() === host.toLowerCase() && String(a.user || '') === user
      );
      const baseName = sanitizeRemoteName(`${activeTab}_${host}`, activeTab);
      const remoteName = existing?.name || suggestRemoteName(baseName, accounts);
      const params = { host, port, idle_timeout: `${idleSec}s` };
      if (user) params.user = user;
      if (activeTab === 'sftp') {
        const mode = node.querySelector('input[name="csSftpAuth"]:checked')?.value || 'password';
        params.key_use_agent = mode === 'agent' ? 'true' : 'false';
        if (mode === 'keyfile') {
          if (keyFileInput.value.trim()) params.key_file = keyFileInput.value.trim();
          if (pass) params.key_file_pass = pass;
        } else if (mode === 'password') {
          if (pass) params.pass = pass;
        }
      } else if (activeTab === 'ftp') {
        if (pass) params.pass = pass;
        const enc = node.querySelector('input[name="csFtpEnc"]:checked')?.value || 'none';
        params.explicit_tls = enc === 'ssl' ? 'true' : 'false';
      }

      if (existing) {
        await api.put(`/api/cloud/accounts/${encodeURIComponent(remoteName)}`, { params });
      } else {
        await api.post('/api/cloud/accounts', {
          name: remoteName,
          type: activeTab,
          params,
          allowOAuth: false,
        });
        await refreshAccounts();
      }
      return remoteName;
    };

    // [PFS-EXT:START more-clouds-handlers] Google Drive + multi-cloud rclone connect/edit/reconnect handlers — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
    const connectGoogleDrive = async () => {
      const cfg = await openGoogleDriveAddDialog({ accounts });
      if (!cfg) return;
      const oauthPopup = cfg.allowOAuth ? openOAuthWaitModal(cfg.name, { icon: 'google_drive.png' }) : null;
      try {
        const created = await api.post('/api/cloud/accounts', cfg);
        selectedGdriveName = created.name;
        selectedMoreName = created.name;
        await refreshAccounts();
        toast(`Connected Google Drive account "${created.name}:".`, 'ok');
      } catch (err) {
        toast(err.message, 'err', 5000);
      } finally {
        if (oauthPopup) oauthPopup.close();
      }
    };

    const editGoogleDrive = async (acc) => {
      if (!acc?.name) return;
      const cfg = await openGoogleDriveAddDialog({ accounts, existing: acc });
      if (!cfg) return;
      try {
        await api.put(`/api/cloud/accounts/${encodeURIComponent(acc.name)}`, { params: cfg.params });
        await refreshAccounts();
        toast(`Updated Google Drive account "${acc.name}:".`, 'ok');
      } catch (err) {
        toast(err.message, 'err', 5000);
      }
    };

    const reconnectRemote = async (acc) => {
      if (!acc?.name) return;
      const oauthPopup = openOAuthWaitModal(acc.name, {
        icon: acc.type === 'drive' ? 'google_drive.png' : 'cloud_small.png',
      });
      try {
        await api.post(`/api/cloud/accounts/${encodeURIComponent(acc.name)}/reconnect`);
        await refreshAccounts();
        toast(`Reconnected "${acc.name}:".`, 'rc');
      } catch (err) {
        toast(err.message, 'err', 5000);
      } finally {
        oauthPopup.close();
      }
    };

    const disconnectRemote = async (remoteName) => {
      if (!remoteName) return;
      const ok = await confirmDialog({
        title: 'Confirm',
        message: `Do you really want to disconnect from user account "${remoteName}"?`,
        okLabel: 'Disconnect',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.del(`/api/cloud/accounts/${encodeURIComponent(remoteName)}`);
        if (selectedGdriveName === remoteName) selectedGdriveName = '';
        if (selectedMoreName === remoteName) selectedMoreName = '';
        await refreshAccounts();
      } catch (err) {
        toast(err.message, 'err');
      }
    };

    const openMoreAddForm = (existing = null) => {
      const isEdit = Boolean(existing?.name);
      const type = isEdit ? existing.type : (moreProviderSel.value || selectedMoreProvider);
      if (!type) {
        toast('Select a provider first.', 'warn');
        return;
      }
      if (type === 'drive') {
        moreFormEl.hidden = true;
        addingMore = false;
        if (isEdit) editGoogleDrive(existing);
        else connectGoogleDrive();
        return;
      }
      const pDef = providers.find((p) => p.name === type);
      const isOAuth = Boolean(pDef?.hasOAuth);
      const existingCfg = existing?.config || {};
      addingMore = true;

      const allOpts = pDef?.options || [];
      const credOpts = isOAuth
        ? allOpts.filter((o) => /client_id|client_secret|scope/i.test(o.name))
        : allOpts.slice(0, 6);

      moreFormEl.innerHTML = `
        <div class="field-row" style="grid-column:1/-1;margin:0">
          <label>${isEdit ? 'Edit remote' : 'Remote name'} (${escapeHtml(pDef?.description || type)}):</label>
          <input type="text" class="text-input" id="mfName" value="${escapeHtml(isEdit ? existing.name : suggestRemoteName(`my_${type.replace(/\s+/g, '_')}`, accounts))}" ${isEdit ? 'disabled' : ''}>
        </div>
        ${credOpts.map((o) => {
          const isSecret = Boolean(o.isPassword || /secret|pass|token/i.test(o.name));
          const hasSaved = isEdit && isSecret && Boolean(existingCfg[o.name]);
          const initVal = !isEdit || isSecret ? '' : (existingCfg[o.name] ?? '');
          const ph = hasSaved ? 'Leave blank to keep existing' : String(o.defaultVal || '');
          return `
          <div class="field-row" style="margin:0">
            <label>${escapeHtml(o.name)}${o.required && !hasSaved ? ' *' : isOAuth ? ' <span class="gd-cred-opt">optional</span>' : ''}</label>
            <input type="${isSecret ? 'password' : 'text'}" class="text-input" data-opt="${escapeHtml(o.name)}" data-secret="${isSecret ? '1' : '0'}" value="${escapeHtml(String(initVal))}" placeholder="${escapeHtml(ph)}" autocomplete="${isSecret ? 'new-password' : 'off'}">
            ${isSecret ? `<label class="ffs-cs-chk mf-show-secret-lbl"><input type="checkbox" class="mf-show-secret"> Show secret</label>` : ''}
          </div>`;
        }).join('')}
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:6px">
          <button type="button" class="btn" id="mfCancel">Cancel</button>
          <button type="button" class="btn btn-rclone" id="mfSubmit">${isEdit ? 'Save Changes' : (isOAuth ? 'Authorize' : 'Create')}</button>
        </div>
      `;
      moreFormEl.hidden = false;

      moreFormEl.querySelectorAll('.mf-show-secret').forEach((chk) => {
        chk.addEventListener('change', () => {
          const inp = chk.closest('.field-row')?.querySelector('input[data-opt]');
          if (inp) inp.type = chk.checked ? 'text' : 'password';
        });
      });

      moreFormEl.querySelector('#mfCancel').addEventListener('click', () => {
        addingMore = false;
        moreFormEl.hidden = true;
      });

      moreFormEl.querySelector('#mfSubmit').addEventListener('click', async () => {
        const name = isEdit ? existing.name : sanitizeRemoteName(moreFormEl.querySelector('#mfName').value.trim());
        if (!name) return;
        const params = {};
        moreFormEl.querySelectorAll('[data-opt]').forEach((el) => {
          const isSecret = el.dataset.secret === '1';
          if (isEdit) {
            if (isSecret) {
              if (el.value !== '') params[el.dataset.opt] = el.value;
            } else {
              params[el.dataset.opt] = el.value;
            }
          } else if (el.value !== '') {
            params[el.dataset.opt] = el.value;
          }
        });
        let oauthPopup = null;
        try {
          if (isEdit) {
            await api.put(`/api/cloud/accounts/${encodeURIComponent(name)}`, { params });
            toast(`Updated "${name}:".`, 'rc');
          } else {
            if (isOAuth) oauthPopup = openOAuthWaitModal(name, { icon: 'cloud_small.png' });
            const created = await api.post('/api/cloud/accounts', { name, type, params, allowOAuth: isOAuth });
            selectedMoreName = created.name;
            toast(`Connected "${created.name}:".`, 'rc');
          }
          moreFormEl.hidden = true;
          addingMore = false;
          await refreshAccounts();
        } catch (err) {
          toast(err.message, 'err', 5000);
        } finally {
          if (oauthPopup) oauthPopup.close();
        }
      });
    };
    // [PFS-EXT:END more-clouds-handlers]

    // Wire events
    tabs.forEach((t) => t.addEventListener('click', () => {
      userPickedTab = true;
      setTab(t.dataset.tab);
    }));
    node.querySelectorAll('input[name="csSftpAuth"]').forEach((r) => r.addEventListener('change', updateSftpAuthFields));

    showPassChk.addEventListener('change', () => {
      authPassInput.type = showPassChk.checked ? 'text' : 'password';
    });
    promptPassChk.addEventListener('change', () => {
      authPassInput.disabled = promptPassChk.checked;
      if (promptPassChk.checked) authPassInput.value = '';
    });

    gdriveAddBtn.addEventListener('click', connectGoogleDrive);
    gdriveRemoveBtn.addEventListener('click', () => disconnectRemote(selectedGdriveName));

    moreSearchInput.addEventListener('input', renderMoreProviders);
    moreProviderSel.addEventListener('change', () => { selectedMoreProvider = moreProviderSel.value; });
    moreProviderSel.addEventListener('dblclick', () => openMoreAddForm(null));
    moreAddBtn.addEventListener('click', () => openMoreAddForm(null));
    moreEditBtn.addEventListener('click', () => {
      const acc = accounts.find((a) => a.name === selectedMoreName);
      if (acc) openMoreAddForm(acc);
    });
    moreReconnectBtn.addEventListener('click', () => {
      const acc = accounts.find((a) => a.name === selectedMoreName);
      if (acc) reconnectRemote(acc);
    });
    moreRemoveBtn.addEventListener('click', () => disconnectRemote(selectedMoreName));

    browseBtn.addEventListener('click', async () => {
      let remoteName = '';
      if (activeTab === 'drive') remoteName = selectedGdriveName;
      else if (activeTab === 'more') remoteName = selectedMoreName;
      else remoteName = await ensureServerRemote().catch((err) => { toast(err.message, 'err'); return null; });

      if (!remoteName) {
        if (activeTab === 'drive' || activeTab === 'more') toast('Select or add a connection first.', 'warn');
        return;
      }
      const picked = await openCloudFolderPicker({
        spec: buildSpec(remoteName, serverPathInput.value),
        title: `Select folder on ${remoteName}:`,
      });
      if (picked) {
        const parts = parseSpecParts(picked);
        serverPathInput.value = parts.path ? `/${parts.path}` : '/';
      }
    });

    const modal = openModal({
      title,
      icon: 'cloud.png',
      size: 'wide',
      bodyNode: node,
      buttons: [
        {
          label: 'OK',
          className: 'btn-primary',
          onClick: async (h) => {
            let remoteName = '';
            if (activeTab === 'drive') remoteName = selectedGdriveName;
            else if (activeTab === 'more') remoteName = selectedMoreName;
            else {
              try {
                remoteName = await ensureServerRemote();
              } catch (err) {
                toast(err.message, 'err');
                return;
              }
            }
            if (!remoteName) {
              if (activeTab === 'drive' || activeTab === 'more') {
                toast('Please select or add a connection first.', 'warn');
              }
              return;
            }
            const spec = buildSpec(remoteName, serverPathInput.value);
            finish({ spec, parallelOps: clampParallel(parallelInput.value) }, h);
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

    // Initial data load
    (async () => {
      try {
        const [pRes, aRes] = await Promise.all([
          api.get('/api/cloud/providers'),
          api.get('/api/cloud/accounts'),
        ]);
        providers = pRes.providers || [];
        accounts = aRes.accounts || [];
      } catch (err) {
        toast(`Could not load cloud config: ${err.message}`, 'err');
      } finally {
        dataLoading = false;
      }

      if (userPickedTab) {
        setTab(activeTab);
        return;
      }

      if (initParts.remote) {
        const found = accounts.find((a) => a.name === initParts.remote);
        if (found) {
          if (found.type === 'drive') {
            selectedGdriveName = found.name;
            setTab('drive');
          } else if (found.type === 'sftp' || found.type === 'ftp') {
            setTab(found.type);
          } else {
            selectedMoreName = found.name;
            selectedMoreProvider = found.type;
            setTab('more');
          }
          return;
        }
      }
      setTab('drive');
    })();

    return modal;
  });
}
