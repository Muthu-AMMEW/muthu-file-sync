// PearlFileSync — Live Scan/Sync Progress & 1:1 Post-Sync Summary Modal
// Mirrors FreeFileSync/Source/ui/progress_indicator.cpp (SyncProgressPanelGenerated):
// - While running: live progress bar, speed graph, items/bytes/elapsed, Stop / Cancel
// - After sync/resync completes: stays open until Close (unless Auto-close is checked),
//   showing Completed successfully / warning / error / stopped header, Progress & Log tabs,
//   Bytes (green) & Items (blue) graphs, total items + size + duration, Auto-close checkbox, Close button.

import {
  api,
  escapeHtml,
  formatBytes,
  formatDateFull,
  formatDurationFull,
  formatNumber,
  iconUrl,
  openModal,
  toast,
} from './shared.js';

function buildSteppedAreaPoints(samples, valueFn, maxVal, width = 420, height = 96) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { line: `0,${height - 2} ${width},${height - 2}`, area: `M 0,${height} L ${width},${height} Z` };
  }
  const safeMax = Math.max(maxVal || 0, 1);
  const lastT = Math.max(samples[samples.length - 1].elapsedMs || 0, 1);
  const pts = [];

  if (samples.length === 1) {
    const v = Math.max(0, Number(valueFn(samples[0])) || 0);
    const py = height - 4 - (v / safeMax) * (height - 10);
    pts.push([0, height - 2], [width * 0.2, py], [width, py]);
  } else {
    let prevY = height - 2;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const frac = samples.length > 1 ? (s.elapsedMs || 0) / lastT : 1;
      const px = Math.max(0, Math.min(width, (Number.isFinite(frac) && lastT > 1 ? frac : i / (samples.length - 1)) * width));
      const v = Math.max(0, Number(valueFn(s)) || 0);
      const py = Math.max(3, Math.min(height - 2, height - 4 - (v / safeMax) * (height - 10)));
      if (i > 0) pts.push([px, prevY]);
      pts.push([px, py]);
      prevY = py;
    }
  }

  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const firstX = pts[0][0].toFixed(1);
  const lastX = pts[pts.length - 1][0].toFixed(1);
  const area = `M ${firstX},${height} L ${line} L ${lastX},${height} Z`;
  return { line, area };
}

function niceSpanLabel(ms) {
  const sec = Math.max(1, Math.round((Number(ms) || 0) / 1000));
  if (sec < 60) return `${sec} sec`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m} min`;
}

function renderDualGraphHtml({ samples, bytesProcessed, itemsProcessed, durationMs }) {
  const durationSec = Math.max(0.05, (Number(durationMs) || 0) / 1000);
  const safeSamples = Array.isArray(samples) && samples.length > 0
    ? samples
    : [
        { elapsedMs: 0, bytes: 0, items: 0 },
        { elapsedMs: Math.max(1000, durationMs || 1000), bytes: bytesProcessed || 0, items: itemsProcessed || 0 },
      ];

  const maxBytesRaw = Math.max(bytesProcessed || 0, ...safeSamples.map((s) => Number(s.bytes) || 0), 1024);
  const maxBytes = maxBytesRaw <= 0 ? 1024 : Math.ceil(maxBytesRaw * 1.15);
  const maxItemsRaw = Math.max(itemsProcessed || 0, ...safeSamples.map((s) => Number(s.items) || 0), 1);
  const maxItems = Math.max(1, Math.ceil(maxItemsRaw * 1.15));

  const bytesGeo = buildSteppedAreaPoints(safeSamples, (s) => s.bytes ?? 0, maxBytes, 420, 96);
  const itemsGeo = buildSteppedAreaPoints(safeSamples, (s) => s.items ?? 0, maxItems, 420, 96);

  const avgBps = Math.round((Number(bytesProcessed) || 0) / durationSec);
  const avgIps = ((Number(itemsProcessed) || 0) / durationSec).toFixed(2);
  const spanLabel = niceSpanLabel(durationMs);

  return `
    <div class="ffs-res-span-lbl">${escapeHtml(spanLabel)}</div>
    <div class="ffs-res-graph-box">
      <svg viewBox="0 0 420 96" preserveAspectRatio="none" aria-label="Bytes graph">
        <line x1="0" y1="48" x2="420" y2="48" class="ffs-res-gridline"/>
        <line x1="210" y1="0" x2="210" y2="96" class="ffs-res-gridline"/>
        <path d="${bytesGeo.area}" class="ffs-res-bytes-area"/>
        <polyline points="${bytesGeo.line}" class="ffs-res-bytes-line"/>
      </svg>
      <div class="ffs-res-corner-tl">${escapeHtml(formatBytes(avgBps))}/sec</div>
      <div class="ffs-res-axis-r">
        <span>${escapeHtml(formatBytes(maxBytes))}</span>
        <span>${escapeHtml(formatBytes(Math.round(maxBytes / 2)))}</span>
      </div>
    </div>

    <div class="ffs-res-mid-bar">
      <div class="ffs-res-legend">
        <span class="ffs-res-leg-item"><i class="ffs-res-swatch-bytes"></i> Bytes</span>
        <span class="ffs-res-leg-item"><i class="ffs-res-swatch-items"></i> Items</span>
      </div>
      <div class="ffs-res-mid-stats">
        <span class="ffs-res-stat-chip" title="Items processed (total data)">
          <img src="${iconUrl('data.png')}" alt="">
          <strong>${formatNumber(itemsProcessed || 0)}</strong>
          <span>(${escapeHtml(formatBytes(bytesProcessed || 0))})</span>
        </span>
        <span class="ffs-res-stat-chip" title="Total elapsed time">
          <img src="${iconUrl('time.png')}" alt="">
          <strong>${escapeHtml(formatDurationFull(durationMs || 0))}</strong>
        </span>
      </div>
    </div>

    <div class="ffs-res-graph-box">
      <svg viewBox="0 0 420 96" preserveAspectRatio="none" aria-label="Items graph">
        <line x1="0" y1="48" x2="420" y2="48" class="ffs-res-gridline"/>
        <line x1="210" y1="0" x2="210" y2="96" class="ffs-res-gridline"/>
        <path d="${itemsGeo.area}" class="ffs-res-items-area"/>
        <polyline points="${itemsGeo.line}" class="ffs-res-items-line"/>
      </svg>
      <div class="ffs-res-corner-tl">${escapeHtml(avgIps)} items/sec</div>
      <div class="ffs-res-axis-r">
        <span>${formatNumber(maxItems)}</span>
        <span>${formatNumber(Math.round(maxItems / 2))}</span>
      </div>
    </div>
    <div class="ffs-res-span-lbl">${escapeHtml(spanLabel)}</div>
  `;
}

export class ProgressIndicator {
  constructor() {
    this.timer = null;
    this.modal = null;
    this.els = null;
    this.lastSnapshot = null;
  }

  open(title = 'Progress') {
    this.close();
    this.lastSnapshot = null;

    const node = document.createElement('div');
    node.innerHTML = `
      <div class="progress-status" id="pgStatus">Starting...</div>
      <div class="progress-item" id="pgItem">&nbsp;</div>
      <div class="progress-bar-track"><div class="progress-bar-fill" id="pgBar"></div></div>
      <div class="progress-stats-grid">
        <div class="p-stat"><b>Items</b><span id="pgItems">0 / 0</span></div>
        <div class="p-stat"><b>Data</b><span id="pgBytes">0 B</span></div>
        <div class="p-stat"><b>Speed</b><span id="pgSpeed">0 B/s</span></div>
        <div class="p-stat"><b>Elapsed</b><span id="pgElapsed">00:00:00</span></div>
      </div>
      <div class="speed-graph-wrap">
        <svg id="pgSvg" viewBox="0 0 400 90" preserveAspectRatio="none">
          <defs>
            <linearGradient id="pgAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#16d202" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#16d202" stop-opacity="0.06"/>
            </linearGradient>
          </defs>
          <path id="pgArea" fill="url(#pgAreaGrad)" d=""></path>
          <polyline id="pgLine" fill="none" stroke="#16a34a" stroke-width="2" points=""></polyline>
        </svg>
      </div>
      <div class="progress-log" id="pgLog"></div>
    `;

    this.els = {
      status: node.querySelector('#pgStatus'),
      item: node.querySelector('#pgItem'),
      bar: node.querySelector('#pgBar'),
      items: node.querySelector('#pgItems'),
      bytes: node.querySelector('#pgBytes'),
      speed: node.querySelector('#pgSpeed'),
      elapsed: node.querySelector('#pgElapsed'),
      area: node.querySelector('#pgArea'),
      line: node.querySelector('#pgLine'),
      log: node.querySelector('#pgLog'),
    };

    this.modal = openModal({
      title,
      icon: 'progress.png',
      bodyNode: node,
      dismissable: false,
      buttons: [
        {
          label: 'Stop / Cancel',
          id: 'pgCancelBtn',
          className: 'btn-danger',
          onClick: async () => {
            try {
              await api.post('/api/cancel');
              toast('Stop signal sent.', 'warn');
            } catch (err) {
              toast(err.message, 'err');
            }
          },
        },
      ],
    });

    this.timer = setInterval(() => this.poll(), 400);
    this.poll();
  }

  async poll() {
    if (!this.modal) return;
    try {
      const { status } = await api.get('/api/status');
      this.lastSnapshot = status;
      this.render(status);
    } catch {
      // ignore transient error
    }
  }

  render(s) {
    if (!this.els || !s) return;
    this.els.status.textContent = s.statusText || s.phase || 'Working...';
    this.els.item.textContent = s.currentItem || ' ';
    const pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
    this.els.bar.style.width = s.running && pct === 0 ? '18%' : `${pct}%`;
    this.els.items.textContent = `${s.itemsProcessed ?? 0} / ${s.itemsTotal ?? 0}`;
    this.els.bytes.textContent = s.bytesTotal > 0
      ? `${formatBytes(s.bytesProcessed)} / ${formatBytes(s.bytesTotal)}`
      : formatBytes(s.bytesProcessed || 0);
    this.els.speed.textContent = `${formatBytes(s.speedBps || 0)}/s`;
    this.els.elapsed.textContent = formatDurationFull(s.elapsedMs || 0);

    const samples = Array.isArray(s.speedHistory) ? s.speedHistory : [];
    if (samples.length >= 2) {
      const maxBps = Math.max(1024, ...samples.map((x) => x.bps || 0));
      const pts = samples.map((x, idx) => {
        const px = (idx / Math.max(1, samples.length - 1)) * 400;
        const py = 86 - ((x.bps || 0) / maxBps) * 78;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      });
      this.els.line.setAttribute('points', pts.join(' '));
      this.els.area.setAttribute('d', `M 0,90 L ${pts.join(' L ')} L 400,90 Z`);
    }

    const msgs = Array.isArray(s.recentMessages) ? s.recentMessages.slice(-25) : [];
    this.els.log.innerHTML = msgs
      .map((m) => {
        const color =
          m.level === 'error' ? 'var(--err-fg)' :
          m.level === 'warning' ? 'var(--warn-fg)' :
          m.level === 'success' ? 'var(--ok-fg)' : 'var(--fg-muted)';
        return `<div style="color:${color}">${escapeHtml(m.text)}</div>`;
      })
      .join('');
    this.els.log.scrollTop = this.els.log.scrollHeight;
  }

  /**
   * 1:1 FreeFileSync SyncProgressPanelGenerated Summary Window.
   * Keeps the live comparison grid visible behind it until Close is clicked (unless autoClose === true).
   */
  showSummary(syncRes, { autoClose = false, onAutoCloseChange, onOpenLogViewer } = {}) {
    this.close();

    const summary = syncRes?.summary || {};
    const entries = Array.isArray(syncRes?.entries) ? syncRes.entries : (this.lastSnapshot?.recentMessages || []);
    const samples = Array.isArray(syncRes?.progressHistory) && syncRes.progressHistory.length
      ? syncRes.progressHistory
      : (this.lastSnapshot?.progressHistory || []);
    const result = summary.result || 'success';
    const titleLabel = summary.resultLabel || (
      result === 'success' ? 'Completed successfully' :
      result === 'warning' ? 'Completed with warnings' :
      result === 'cancelled' ? 'Stopped' : 'Completed with errors'
    );
    const statusIcon =
      result === 'success' ? 'result_success.png' :
      result === 'warning' ? 'result_warning.png' : 'result_error.png';
    const stateClass =
      result === 'success' ? 'is-success' :
      result === 'warning' ? 'is-warning' : 'is-error';

    // If Auto-close is already enabled and user didn't get errors? Mirror FFS: honor Auto-close cleanly
    if (autoClose) {
      return Promise.resolve({ autoClose: true, closedBy: 'auto' });
    }

    const errorsCount = Number(summary.errors) || 0;
    const warningsCount = Number(summary.warnings) || 0;
    const defaultTab = errorsCount > 0 ? 'log' : 'progress';

    return new Promise((resolve) => {
      let settled = false;
      let logFilter = 'all';

      const node = document.createElement('div');
      node.className = `ffs-res-wrap ${stateClass}`;
      node.innerHTML = `
        <div class="ffs-res-banner">
          <img src="${iconUrl(statusIcon)}" alt="">
          <span>${escapeHtml(titleLabel)}</span>
        </div>

        <div class="ffs-res-tabs" role="tablist">
          <button type="button" class="ffs-res-tab${defaultTab === 'progress' ? ' active' : ''}" data-tab="progress">
            <img src="${iconUrl('progress.png')}" alt=""><span>Progress</span>
          </button>
          <button type="button" class="ffs-res-tab${defaultTab === 'log' ? ' active' : ''}" data-tab="log">
            <img src="${iconUrl('log_file.png')}" alt=""><span>Log${(errorsCount + warningsCount) > 0 ? ` (${errorsCount + warningsCount})` : ''}</span>
          </button>
        </div>

        <div class="ffs-res-pane" data-pane="progress" ${defaultTab === 'progress' ? '' : 'hidden'}>
          ${renderDualGraphHtml({
            samples,
            bytesProcessed: summary.bytesProcessed ?? 0,
            itemsProcessed: summary.itemsProcessed ?? 0,
            durationMs: summary.durationMs ?? 0,
          })}
          ${errorsCount > 0 || warningsCount > 0 ? `
            <div class="ffs-res-counts">
              ${errorsCount > 0 ? `<span class="ffs-res-pill err"><img src="${iconUrl('msg_error.png')}" alt="">${errorsCount} error(s)</span>` : ''}
              ${warningsCount > 0 ? `<span class="ffs-res-pill warn"><img src="${iconUrl('msg_warning.png')}" alt="">${warningsCount} warning(s)</span>` : ''}
            </div>` : ''}
        </div>

        <div class="ffs-res-pane ffs-res-log-pane" data-pane="log" ${defaultTab === 'log' ? '' : 'hidden'}>
          <div class="ffs-res-log-tools">
            <button type="button" class="btn ffs-res-flt active" data-flt="all">All (${entries.length})</button>
            <button type="button" class="btn ffs-res-flt" data-flt="error">Errors (${errorsCount})</button>
            <button type="button" class="btn ffs-res-flt" data-flt="warning">Warnings (${warningsCount})</button>
            ${syncRes?.logFile?.fileName ? `<button type="button" class="btn" id="resOpenLogViewer" style="margin-left:auto">Open Log Viewer (F4)</button>` : ''}
          </div>
          <div class="ffs-res-log-list" id="resLogList"></div>
        </div>
      `;

      const logListEl = node.querySelector('#resLogList');
      const renderLogs = () => {
        const filtered = entries.filter((e) => logFilter === 'all' || String(e.level || '').toLowerCase() === logFilter);
        if (!filtered.length) {
          logListEl.innerHTML = `<div class="ffs-res-log-empty">No ${logFilter === 'all' ? '' : `${logFilter} `}entries.</div>`;
          return;
        }
        logListEl.innerHTML = filtered.map((e) => {
          const lvl = String(e.level || 'info').toLowerCase();
          const ico = lvl === 'error' ? 'msg_error.png' : lvl === 'warning' ? 'msg_warning.png' : lvl === 'success' ? 'msg_success.png' : 'msg_info.png';
          return `<div class="ffs-res-log-row lvl-${escapeHtml(lvl)}">
            <img src="${iconUrl(ico)}" alt="">
            <span class="t">${escapeHtml(formatDateFull(e.time))}</span>
            <span class="m">${escapeHtml(e.text)}</span>
          </div>`;
        }).join('');
      };
      renderLogs();

      node.querySelectorAll('.ffs-res-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          const t = btn.dataset.tab;
          node.querySelectorAll('.ffs-res-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
          node.querySelectorAll('.ffs-res-pane').forEach((p) => { p.hidden = p.dataset.pane !== t; });
        });
      });

      node.querySelectorAll('.ffs-res-flt').forEach((btn) => {
        btn.addEventListener('click', () => {
          logFilter = btn.dataset.flt;
          node.querySelectorAll('.ffs-res-flt').forEach((b) => b.classList.toggle('active', b.dataset.flt === logFilter));
          renderLogs();
        });
      });

      const openLogBtn = node.querySelector('#resOpenLogViewer');
      if (openLogBtn && typeof onOpenLogViewer === 'function') {
        openLogBtn.addEventListener('click', () => onOpenLogViewer());
      }

      const footerChk = document.createElement('label');
      footerChk.className = 'ffs-cs-chk';
      footerChk.style.marginRight = 'auto';
      footerChk.innerHTML = `<input type="checkbox" id="resAutoClose"> Auto-close`;
      const autoChk = footerChk.querySelector('#resAutoClose');
      autoChk.checked = Boolean(autoClose);
      autoChk.addEventListener('change', () => {
        if (typeof onAutoCloseChange === 'function') onAutoCloseChange(autoChk.checked);
      });

      const finish = (h) => {
        if (settled) return;
        settled = true;
        const checked = autoChk.checked;
        if (this.modal === h) this.modal = null;
        h.close();
        resolve({ autoClose: checked, closedBy: 'user' });
      };

      const modal = openModal({
        title: titleLabel,
        icon: statusIcon,
        bodyNode: node,
        dismissable: true,
        buttons: [
          { label: 'Close', id: 'resCloseBtn', className: 'btn-primary', onClick: finish },
        ],
        onClose: () => {
          if (!settled) {
            settled = true;
            if (this.modal === modal) this.modal = null;
            resolve({ autoClose: autoChk.checked, closedBy: 'close' });
          }
        },
      });
      modal.card.classList.add('ffs-res-card', stateClass);
      modal.body.classList.add('flush');
      modal.footer.insertBefore(footerChk, modal.footer.firstChild);
      this.modal = modal;
      setTimeout(() => modal.footer.querySelector('#resCloseBtn')?.focus(), 20);
    });
  }

  close() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.modal) {
      const m = this.modal;
      this.modal = null;
      this.els = null;
      m.dismissable = true;
      m.close();
    }
  }
}
