// MuthuFileSync — Live Scan & Sync Progress Modal with SVG Speed Graph & Instant Cancel
// Polls GET /api/status and cancels via POST /api/cancel.

import { api, escapeHtml, formatBytes, formatDuration, openModal, toast } from './shared.js';

export class ProgressIndicator {
  constructor() {
    this.timer = null;
    this.modal = null;
  }

  open(title = 'Progress') {
    this.close();

    const node = document.createElement('div');
    node.innerHTML = `
      <div class="progress-status" id="pgStatus">Starting...</div>
      <div class="progress-item" id="pgItem">&nbsp;</div>
      <div class="progress-bar-track"><div class="progress-bar-fill" id="pgBar"></div></div>
      <div class="progress-stats-grid">
        <div class="p-stat"><b>Items</b><span id="pgItems">0 / 0</span></div>
        <div class="p-stat"><b>Data</b><span id="pgBytes">0 B</span></div>
        <div class="p-stat"><b>Speed</b><span id="pgSpeed">0 B/s</span></div>
        <div class="p-stat"><b>Elapsed</b><span id="pgElapsed">00:00</span></div>
      </div>
      <div class="speed-graph-wrap">
        <svg id="pgSvg" viewBox="0 0 400 90" preserveAspectRatio="none">
          <defs>
            <linearGradient id="pgAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#22d3ee" stop-opacity="0.03"/>
            </linearGradient>
          </defs>
          <path id="pgArea" fill="url(#pgAreaGrad)" d=""></path>
          <polyline id="pgLine" fill="none" stroke="#0891b2" stroke-width="2" points=""></polyline>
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
    this.els.elapsed.textContent = formatDuration(s.elapsedMs || 0);

    // Real-time SVG speed graph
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
