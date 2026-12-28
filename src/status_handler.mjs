// MuthuFileSync — Live operation progress, speed history & multi-process cancel handler
// Mirrors FreeFileSync/Source/status_handler.cpp

import { EventEmitter } from 'node:events';

const MAX_SPEED_SAMPLES = 120;
const MAX_MESSAGES = 500;

export class StatusHandler extends EventEmitter {
  constructor() {
    super();
    this.activeChildren = new Set(); // tracked ChildProcess instances for instant cancel
    this.reset();
  }

  reset() {
    this.running = false;
    this.phase = 'idle'; // 'idle' | 'comparing' | 'syncing' | 'logging' | 'emailing' | 'done' | 'cancelled' | 'error'
    this.taskName = '';
    this.cancelRequested = false;
    this.startedAt = 0;
    this.finishedAt = 0;
    this.itemsTotal = 0;
    this.itemsProcessed = 0;
    this.bytesTotal = 0;
    this.bytesProcessed = 0;
    this.currentItem = '';
    this.statusText = 'Ready';
    this.speedBps = 0;
    this.itemsPerSec = 0;
    this.etaSeconds = null;
    this.errors = 0;
    this.warnings = 0;
    this.speedHistory = [];    // [{ t, bps }]
    this.progressHistory = []; // [{ t, elapsedMs, bytes, items, bps, ips }]
    this.messages = [];        // [{ time, level, text }]
  }

  _recordSample() {
    if (!this.startedAt) return;
    const now = Date.now();
    const elapsedMs = Math.max(0, now - this.startedAt);
    const elapsedSec = Math.max(0.05, elapsedMs / 1000);
    const bps = this.speedBps > 0 ? this.speedBps : Math.round(this.bytesProcessed / elapsedSec);
    const ips = Math.round((this.itemsProcessed / elapsedSec) * 100) / 100;
    this.itemsPerSec = ips;
    this.progressHistory.push({
      t: now,
      elapsedMs,
      bytes: this.bytesProcessed,
      items: this.itemsProcessed,
      bps,
      ips,
    });
    if (this.progressHistory.length > MAX_SPEED_SAMPLES) {
      this.progressHistory.shift();
    }
  }

  start(phase, taskName = '') {
    this.reset();
    this.running = true;
    this.phase = phase;
    this.taskName = taskName;
    this.startedAt = Date.now();
    this.statusText = phase === 'comparing' ? 'Comparing folders...' : 'Synchronizing...';
    this.progressHistory.push({ t: this.startedAt, elapsedMs: 0, bytes: 0, items: 0, bps: 0, ips: 0 });
    this.emitUpdate();
  }

  update({ phase, statusText, currentItem, itemsTotal, itemsProcessed, bytesTotal, bytesProcessed, speedBps, etaSeconds } = {}) {
    if (phase !== undefined) this.phase = phase;
    if (statusText !== undefined) this.statusText = statusText;
    if (currentItem !== undefined) this.currentItem = currentItem;
    if (itemsTotal !== undefined) this.itemsTotal = itemsTotal;
    if (itemsProcessed !== undefined) this.itemsProcessed = itemsProcessed;
    if (bytesTotal !== undefined) this.bytesTotal = bytesTotal;
    if (bytesProcessed !== undefined) this.bytesProcessed = bytesProcessed;
    if (speedBps !== undefined) {
      this.speedBps = Number(speedBps) || 0;
      this.speedHistory.push({ t: Date.now(), bps: this.speedBps });
      if (this.speedHistory.length > MAX_SPEED_SAMPLES) {
        this.speedHistory.shift();
      }
      this._recordSample();
    } else if (itemsProcessed !== undefined || bytesProcessed !== undefined) {
      this._recordSample();
    }
    if (etaSeconds !== undefined) this.etaSeconds = etaSeconds;
    this.emitUpdate();
  }

  log(level, text) {
    const clean = String(text ?? '').trim();
    if (!clean) return;
    if (level === 'error') this.errors++;
    if (level === 'warning') this.warnings++;
    this.messages.push({
      time: new Date().toISOString(),
      level,
      text: clean,
    });
    if (this.messages.length > MAX_MESSAGES) {
      this.messages.shift();
    }
    this.emitUpdate();
  }

  finish(phase = 'done', statusText = 'Completed') {
    this._recordSample();
    this.running = false;
    this.phase = this.cancelRequested ? 'cancelled' : phase;
    this.finishedAt = Date.now();
    this.statusText = this.cancelRequested ? 'Stopped' : statusText;
    this.currentItem = '';
    this.etaSeconds = 0;
    this.emitUpdate();
  }

  registerChild(child) {
    if (child) this.activeChildren.add(child);
  }

  unregisterChild(child) {
    if (child) this.activeChildren.delete(child);
  }

  requestCancel(killFn) {
    this.cancelRequested = true;
    this.statusText = 'Stopping...';
    let killed = 0;
    for (const child of Array.from(this.activeChildren)) {
      try {
        if (typeof killFn === 'function') {
          killFn(child);
        } else {
          child.kill('SIGTERM');
        }
        killed++;
      } catch {
        // already exited
      }
    }
    this.activeChildren.clear();
    this.log('warning', `Stop requested (${killed} active process(es) terminated).`);
    this.emitUpdate();
    return { cancelRequested: true, killedProcesses: killed };
  }

  isCancelled() {
    return this.cancelRequested;
  }

  getElapsedMs() {
    if (!this.startedAt) return 0;
    const end = this.running ? Date.now() : (this.finishedAt || Date.now());
    return Math.max(0, end - this.startedAt);
  }

  getSnapshot() {
    const pct =
      this.bytesTotal > 0
        ? Math.min(100, Math.round((this.bytesProcessed / this.bytesTotal) * 1000) / 10)
        : this.itemsTotal > 0
          ? Math.min(100, Math.round((this.itemsProcessed / this.itemsTotal) * 1000) / 10)
          : 0;

    return {
      running: this.running,
      phase: this.phase,
      taskName: this.taskName,
      cancelRequested: this.cancelRequested,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      elapsedMs: this.getElapsedMs(),
      itemsTotal: this.itemsTotal,
      itemsProcessed: this.itemsProcessed,
      bytesTotal: this.bytesTotal,
      bytesProcessed: this.bytesProcessed,
      percent: pct,
      currentItem: this.currentItem,
      statusText: this.statusText,
      speedBps: this.speedBps,
      itemsPerSec: this.itemsPerSec,
      etaSeconds: this.etaSeconds,
      errors: this.errors,
      warnings: this.warnings,
      activeProcessCount: this.activeChildren.size,
      speedHistory: this.speedHistory.slice(-MAX_SPEED_SAMPLES),
      progressHistory: this.progressHistory.slice(-MAX_SPEED_SAMPLES),
      recentMessages: this.messages.slice(-100),
    };
  }

  emitUpdate() {
    this.emit('update', this.getSnapshot());
  }
}

export const statusHandler = new StatusHandler();
