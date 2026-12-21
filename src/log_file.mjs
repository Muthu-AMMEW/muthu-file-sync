// MuthuFileSync — Local & Cloud HTML/Text log writer, reader & max-age cleanup
// Mirrors FreeFileSync/Source/log_file.cpp

import fs from 'node:fs';
import path from 'node:path';
import { LOGS_DIR, TEMP_DIR, ensureDirSync } from './mfs_paths.mjs';
import { escapeHtml, formatBytes, formatDurationMs, formatTimestamp, formatTimestampShort, sanitizeFileName } from './base_tools.mjs';
import { getSyncResultLabel, TaskResult } from './return_codes.mjs';
import { isCloudSpec, joinSpec } from './afs/abstract.mjs';
import { rcloneCat, rcloneCopyTo, rcloneDeleteFile, rcloneLsJson } from './afs/rclone.mjs';

export function generateLogFileName(logFormat = 'html', summary = {}) {
  const jobName = sanitizeFileName(summary.jobName || 'MuthuFileSync', 'MuthuFileSync');
  const startDate = summary.startedAt ? new Date(summary.startedAt) : new Date();
  const stamp = formatTimestampShort(startDate);
  const resultTag = summary.result ? ` [${getSyncResultLabel(summary.result)}]` : '';
  const ext = logFormat === 'text' ? '.log' : '.html';
  return `${jobName} ${stamp}${resultTag}${ext}`;
}

export function renderLogText(summary = {}, entries = []) {
  const lines = [];
  const label = getSyncResultLabel(summary.result || TaskResult.success);
  lines.push(`MuthuFileSync — ${summary.jobName || 'Sync Job'}`);
  lines.push(`Result: ${label}`);
  lines.push(`Start: ${formatTimestamp(summary.startedAt || Date.now())}`);
  lines.push(`Duration: ${formatDurationMs(summary.durationMs || 0)}`);
  lines.push(`Items processed: ${summary.itemsProcessed ?? 0} / ${summary.itemsTotal ?? 0}`);
  lines.push(`Data processed: ${formatBytes(summary.bytesProcessed ?? 0)} / ${formatBytes(summary.bytesTotal ?? 0)}`);
  lines.push(`Errors: ${summary.errors ?? 0} | Warnings: ${summary.warnings ?? 0}`);
  if (Array.isArray(summary.pairs) && summary.pairs.length) {
    lines.push('Folder pairs:');
    for (const p of summary.pairs) {
      lines.push(`  ${p.left}  <->  ${p.right}`);
    }
  }
  lines.push('------------------------------------------------------------------------');
  for (const e of entries) {
    const t = e.time ? formatTimestamp(e.time) : '';
    const lvl = String(e.level || 'info').toUpperCase().padEnd(7);
    lines.push(`[${t}] ${lvl} ${e.text}`);
  }
  return lines.join('\n') + '\n';
}

export function renderLogHtml(summary = {}, entries = []) {
  const result = summary.result || TaskResult.success;
  const label = getSyncResultLabel(result);
  const badgeColor =
    result === TaskResult.success ? '#16a34a' :
    result === TaskResult.warning ? '#d97706' :
    result === TaskResult.cancelled ? '#64748b' : '#dc2626';

  const rows = entries.map((e) => {
    const lvl = String(e.level || 'info').toLowerCase();
    const color =
      lvl === 'error' ? '#dc2626' :
      lvl === 'warning' ? '#b45309' :
      lvl === 'success' ? '#15803d' : '#334155';
    return `<tr><td class="t">${escapeHtml(formatTimestamp(e.time || Date.now()))}</td>` +
           `<td class="l" style="color:${color}">${escapeHtml(lvl.toUpperCase())}</td>` +
           `<td class="m">${escapeHtml(e.text)}</td></tr>`;
  }).join('\n');

  const pairsHtml = (summary.pairs || [])
    .map((p) => `<div class="pair">${escapeHtml(p.left)} &nbsp;&#8644;&nbsp; ${escapeHtml(p.right)}</div>`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(summary.jobName || 'MuthuFileSync')} — ${escapeHtml(label)}</title>
<style>
  body { font-family: "Segoe UI", system-ui, sans-serif; margin: 20px; background: #f8fafc; color: #0f172a; }
  .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px 20px; margin-bottom: 16px; }
  h1 { margin: 0 0 8px; font-size: 20px; display: flex; align-items: center; gap: 10px; }
  .badge { font-size: 12px; color: #fff; background: ${badgeColor}; padding: 3px 10px; border-radius: 999px; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-top: 12px; font-size: 13px; }
  .stat { background: #f1f5f9; border-radius: 6px; padding: 8px 10px; }
  .stat b { display: block; color: #475569; font-size: 11px; text-transform: uppercase; margin-bottom: 2px; }
  .pair { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #334155; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; background: #fff; border: 1px solid #cbd5e1; }
  th, td { padding: 6px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; color: #334155; }
  td.t { white-space: nowrap; color: #64748b; font-family: ui-monospace, Consolas, monospace; width: 160px; }
  td.l { white-space: nowrap; font-weight: 700; width: 80px; }
  td.m { word-break: break-word; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(summary.jobName || 'MuthuFileSync')} <span class="badge">${escapeHtml(label)}</span></h1>
    ${pairsHtml}
    <div class="stats">
      <div class="stat"><b>Started</b>${escapeHtml(formatTimestamp(summary.startedAt || Date.now()))}</div>
      <div class="stat"><b>Duration</b>${escapeHtml(formatDurationMs(summary.durationMs || 0))}</div>
      <div class="stat"><b>Items Processed</b>${summary.itemsProcessed ?? 0} / ${summary.itemsTotal ?? 0}</div>
      <div class="stat"><b>Data Processed</b>${escapeHtml(formatBytes(summary.bytesProcessed ?? 0))} / ${escapeHtml(formatBytes(summary.bytesTotal ?? 0))}</div>
      <div class="stat"><b>Warnings</b>${summary.warnings ?? 0}</div>
      <div class="stat"><b>Errors</b>${summary.errors ?? 0}</div>
    </div>
  </div>
  <table>
    <thead><tr><th>Time</th><th>Level</th><th>Message</th></tr></thead>
    <tbody>
      ${rows || '<tr><td colspan="3">No log entries recorded.</td></tr>'}
    </tbody>
  </table>
</body>
</html>
`;
}

export async function saveLogFile({
  logFolderPhrase,
  summary,
  entries = [],
  logFormat = 'html',
  logfilesMaxAgeDays = 30,
  onStatus,
}) {
  const folderSpec = (logFolderPhrase && String(logFolderPhrase).trim()) || LOGS_DIR;
  const fileName = generateLogFileName(logFormat, summary);
  const content = logFormat === 'text' ? renderLogText(summary, entries) : renderLogHtml(summary, entries);

  if (isCloudSpec(folderSpec)) {
    ensureDirSync(TEMP_DIR);
    const tempFile = path.join(TEMP_DIR, fileName);
    fs.writeFileSync(tempFile, content, 'utf8');
    const remoteFile = joinSpec(folderSpec, fileName);
    try {
      if (onStatus) onStatus(`Saving log file to cloud: ${remoteFile}`);
      await rcloneCopyTo(tempFile, remoteFile);
    } finally {
      try { fs.unlinkSync(tempFile); } catch {}
    }
    if (logfilesMaxAgeDays > 0) {
      await cleanupCloudLogs(folderSpec, logfilesMaxAgeDays, fileName).catch(() => {});
    }
    return { location: remoteFile, fileName, isCloud: true, content };
  }

  ensureDirSync(folderSpec);
  const fullPath = path.join(folderSpec, fileName);
  fs.writeFileSync(fullPath, content, 'utf8');
  if (logfilesMaxAgeDays > 0) {
    cleanupLocalLogs(folderSpec, logfilesMaxAgeDays, fileName);
  }
  return { location: fullPath, fileName, isCloud: false, content };
}

function isGeneratedLogFileName(name) {
  return /\d{4}-\d{2}-\d{2}\s+\d{6}(?:\s+\[[^\]]+\])?\.(?:html|log)$/i.test(String(name || ''));
}

export function cleanupLocalLogs(folderPath, maxAgeDays, keepFileName = '') {
  if (!maxAgeDays || maxAgeDays <= 0 || !fs.existsSync(folderPath)) return 0;
  const cutoff = Date.now() - maxAgeDays * 86400 * 1000;
  let removed = 0;
  for (const ent of fs.readdirSync(folderPath, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (ent.name === keepFileName) continue;
    if (!isGeneratedLogFileName(ent.name)) continue;
    const full = path.join(folderPath, ent.name);
    try {
      const stat = fs.statSync(full);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(full);
        removed++;
      }
    } catch {
      // ignore
    }
  }
  return removed;
}

export async function cleanupCloudLogs(folderSpec, maxAgeDays, keepFileName = '') {
  if (!maxAgeDays || maxAgeDays <= 0) return 0;
  const cutoff = Date.now() - maxAgeDays * 86400 * 1000;
  const items = await rcloneLsJson(folderSpec, { recursive: false, filesOnly: true });
  let removed = 0;
  for (const item of items) {
    const name = item.Name || item.Path;
    if (!name || name === keepFileName) continue;
    if (!isGeneratedLogFileName(name)) continue;
    const modMs = item.ModTime ? Date.parse(item.ModTime) : 0;
    if (modMs > 0 && modMs < cutoff) {
      await rcloneDeleteFile(joinSpec(folderSpec, name)).catch(() => {});
      removed++;
    }
  }
  return removed;
}

export async function listLogs(folderSpec = LOGS_DIR) {
  const target = (folderSpec && String(folderSpec).trim()) || LOGS_DIR;
  if (isCloudSpec(target)) {
    const items = await rcloneLsJson(target, { recursive: false, filesOnly: true });
    return items
      .filter((it) => /\.(html|log|txt)$/i.test(it.Name || it.Path || ''))
      .map((it) => ({
        name: it.Name || it.Path,
        path: joinSpec(target, it.Name || it.Path),
        size: Number(it.Size) || 0,
        modifiedAt: it.ModTime || null,
        isCloud: true,
        format: (it.Name || '').toLowerCase().endsWith('.html') ? 'html' : 'text',
      }))
      .sort((a, b) => String(b.modifiedAt || '').localeCompare(String(a.modifiedAt || '')));
  }

  if (!fs.existsSync(target)) return [];
  const results = [];
  for (const ent of fs.readdirSync(target, { withFileTypes: true })) {
    if (!ent.isFile() || !/\.(html|log|txt)$/i.test(ent.name)) continue;
    const full = path.join(target, ent.name);
    try {
      const stat = fs.statSync(full);
      results.push({
        name: ent.name,
        path: full,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        isCloud: false,
        format: ent.name.toLowerCase().endsWith('.html') ? 'html' : 'text',
      });
    } catch {
      // ignore
    }
  }
  return results.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function readLocalLog(logFileNameOrPath, folderPath = LOGS_DIR) {
  const safeBase = path.basename(String(logFileNameOrPath || ''));
  const target = path.isAbsolute(logFileNameOrPath) && logFileNameOrPath.startsWith(path.resolve(folderPath))
    ? logFileNameOrPath
    : path.join(folderPath, safeBase);
  const resolved = path.resolve(target);
  if (!resolved.startsWith(path.resolve(folderPath) + path.sep)) {
    throw new Error('Invalid log file path');
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`Log file not found: ${safeBase}`);
  }
  return {
    name: path.basename(resolved),
    path: resolved,
    content: fs.readFileSync(resolved, 'utf8'),
    format: resolved.toLowerCase().endsWith('.html') ? 'html' : 'text',
  };
}

export function deleteLocalLog(logFileNameOrPath, folderPath = LOGS_DIR) {
  const safeBase = path.basename(String(logFileNameOrPath || ''));
  const resolved = path.resolve(path.join(folderPath, safeBase));
  if (!resolved.startsWith(path.resolve(folderPath) + path.sep)) {
    throw new Error('Invalid log file path');
  }
  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
    return true;
  }
  return false;
}

/**
 * Unified log reader supporting both local folders and rclone cloud specs.
 */
export async function readLog(nameOrPath, folderSpec = LOGS_DIR) {
  const folder = (folderSpec && String(folderSpec).trim()) || LOGS_DIR;
  if (isCloudSpec(folder) || isCloudSpec(nameOrPath)) {
    const target = isCloudSpec(nameOrPath)
      ? String(nameOrPath).trim()
      : joinSpec(folder, path.posix.basename(String(nameOrPath || '').replace(/\\/g, '/')));
    const name = path.posix.basename(target.replace(/\\/g, '/').replace(/^[^:]+:/, ''));
    const content = await rcloneCat(target);
    return {
      name,
      path: target,
      content,
      format: name.toLowerCase().endsWith('.html') ? 'html' : 'text',
      isCloud: true,
    };
  }
  return { ...readLocalLog(nameOrPath, folder), isCloud: false };
}

/**
 * Unified log deleter supporting both local folders and rclone cloud specs.
 */
export async function deleteLog(nameOrPath, folderSpec = LOGS_DIR) {
  const folder = (folderSpec && String(folderSpec).trim()) || LOGS_DIR;
  if (isCloudSpec(folder) || isCloudSpec(nameOrPath)) {
    const target = isCloudSpec(nameOrPath)
      ? String(nameOrPath).trim()
      : joinSpec(folder, path.posix.basename(String(nameOrPath || '').replace(/\\/g, '/')));
    await rcloneDeleteFile(target);
    return true;
  }
  return deleteLocalLog(nameOrPath, folder);
}
