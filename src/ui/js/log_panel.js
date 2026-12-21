// MuthuFileSync — Log Viewer Modal (F4) supporting Local & Cloud logs
// Uses GET /api/logs, GET /api/logs/read, and DELETE /api/logs/:name.

import { api, confirmDialog, escapeHtml, formatBytes, formatDate, openModal, toast } from './shared.js';

export async function openLogViewer({ logFolder = '' } = {}) {
  let logs = [];
  let selectedName = '';
  let activeFolder = logFolder || '';

  const node = document.createElement('div');
  node.innerHTML = `
    <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
      <span style="font-size:12px;color:var(--fg-muted);font-weight:600">Log Folder:</span>
      <code id="lvFolder" style="font-size:11.5px;flex:1;word-break:break-all">${escapeHtml(activeFolder || 'Default Logs/')}</code>
      <button type="button" class="btn" id="lvRefreshBtn" style="height:26px">Refresh</button>
      <button type="button" class="btn btn-danger" id="lvDeleteBtn" style="height:26px" disabled>Delete</button>
    </div>
    <div class="log-viewer-layout">
      <div class="log-list-pane">
        <div class="log-list-scroll" id="lvList"></div>
      </div>
      <div class="log-content-pane" id="lvContent">
        <div style="padding:16px;color:var(--fg-subtle)">Select a log file to inspect.</div>
      </div>
    </div>
  `;

  const listEl = node.querySelector('#lvList');
  const contentEl = node.querySelector('#lvContent');
  const folderEl = node.querySelector('#lvFolder');
  const refreshBtn = node.querySelector('#lvRefreshBtn');
  const deleteBtn = node.querySelector('#lvDeleteBtn');

  const renderList = () => {
    if (!logs.length) {
      listEl.innerHTML = `<div style="padding:14px;color:var(--fg-subtle)">No log files found.</div>`;
      deleteBtn.disabled = true;
      return;
    }
    listEl.innerHTML = '';
    for (const item of logs) {
      const div = document.createElement('div');
      div.className = `log-entry${item.name === selectedName ? ' active' : ''}`;
      div.innerHTML = `
        <div class="log-entry-name">${item.isCloud ? '<span class="rc-tag">cloud</span> ' : ''}${escapeHtml(item.name)}</div>
        <div class="log-entry-meta">
          <span>${escapeHtml(formatDate(item.modifiedAt))}</span>
          <span>${formatBytes(item.size)}</span>
        </div>
      `;
      div.addEventListener('click', () => loadContent(item));
      listEl.appendChild(div);
    }
  };

  const loadContent = async (item) => {
    selectedName = item.name;
    deleteBtn.disabled = false;
    renderList();
    contentEl.innerHTML = `<div style="padding:16px;color:var(--fg-subtle)">Loading ${escapeHtml(item.name)}...</div>`;
    try {
      const q = new URLSearchParams({ name: item.name });
      if (activeFolder) q.set('folder', activeFolder);
      const res = await api.get(`/api/logs/read?${q.toString()}`);
      const log = res.log;
      if (log.format === 'html') {
        const iframe = document.createElement('iframe');
        iframe.className = 'log-iframe';
        iframe.sandbox = 'allow-same-origin';
        iframe.srcdoc = log.content;
        contentEl.innerHTML = '';
        contentEl.appendChild(iframe);
      } else {
        contentEl.innerHTML = `<pre class="log-pre">${escapeHtml(log.content)}</pre>`;
      }
    } catch (err) {
      contentEl.innerHTML = `<div style="padding:16px;color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
    }
  };

  const loadList = async () => {
    listEl.innerHTML = `<div style="padding:14px;color:var(--fg-subtle)">Loading logs...</div>`;
    try {
      const q = activeFolder ? `?folder=${encodeURIComponent(activeFolder)}` : '';
      const res = await api.get(`/api/logs${q}`);
      activeFolder = res.folder || activeFolder;
      folderEl.textContent = activeFolder;
      logs = res.logs || [];
      renderList();
      if (logs.length > 0 && !selectedName) {
        loadContent(logs[0]);
      }
    } catch (err) {
      listEl.innerHTML = `<div style="padding:14px;color:var(--err-fg)">${escapeHtml(err.message)}</div>`;
    }
  };

  refreshBtn.addEventListener('click', loadList);
  deleteBtn.addEventListener('click', async () => {
    if (!selectedName) return;
    const ok = await confirmDialog({
      title: 'Delete Log File',
      message: `Delete "${selectedName}"?`,
      okLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const q = activeFolder ? `?folder=${encodeURIComponent(activeFolder)}` : '';
      await api.del(`/api/logs/${encodeURIComponent(selectedName)}${q}`);
      toast(`Deleted log: ${selectedName}`, 'ok');
      selectedName = '';
      contentEl.innerHTML = `<div style="padding:16px;color:var(--fg-subtle)">Select a log file to inspect.</div>`;
      loadList();
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  openModal({
    title: 'Log Viewer (F4)',
    icon: 'log_file.png',
    size: 'wide',
    bodyNode: node,
    buttons: [{ label: 'Close' }],
  });

  loadList();
}
