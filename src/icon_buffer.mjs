// PearlFileSync — In-memory resources/Icons.zip loader (node:zlib, zero disk extraction)
// + .wav notification sound discovery + Android .nomedia creation
// Mirrors FreeFileSync/Source/icon_buffer.cpp
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ICONS_ZIP_PATH, NOMEDIA_PATH, RESOURCES_DIR } from './pfs_paths.mjs';

const iconMap = new Map(); // filename -> Buffer
let loaded = false;

/**
 * Pure Node.js ZIP reader using node:zlib (supports STORE=0 and DEFLATE=8).
 * Never extracts PNGs to disk.
 */
function readZipToMemory(zipPath) {
  const map = new Map();
  if (!fs.existsSync(zipPath)) return map;

  const buf = fs.readFileSync(zipPath);
  if (buf.length < 22) return map;

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from end
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return map;

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length) break;
    if (buf.readUInt32LE(pos) !== 0x02014b50) break; // Central Directory header

    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);

    const entryName = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    if (entryName.endsWith('/')) continue; // skip directories
    if (localHeaderOffset + 30 > buf.length) continue;
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) continue;

    const compressed = buf.subarray(dataStart, dataEnd);
    let data;
    try {
      if (method === 0) {
        data = Buffer.from(compressed);
      } else if (method === 8) {
        data = zlib.inflateRawSync(compressed);
      } else {
        continue;
      }
    } catch {
      continue;
    }

    const baseName = path.posix.basename(entryName.replace(/\\/g, '/'));
    map.set(baseName, data);
    map.set(entryName.replace(/\\/g, '/'), data);
  }

  return map;
}

export function ensureNoMedia() {
  try {
    if (fs.existsSync(RESOURCES_DIR) && !fs.existsSync(NOMEDIA_PATH)) {
      fs.writeFileSync(NOMEDIA_PATH, '', 'utf8');
    }
  } catch {
    // ignore read-only resources/
  }
}

export function loadIcons() {
  ensureNoMedia();
  iconMap.clear();
  try {
    const parsed = readZipToMemory(ICONS_ZIP_PATH);
    for (const [k, v] of parsed.entries()) {
      iconMap.set(k, v);
    }
  } catch {
    // Fallback SVGs will be served cleanly
  }
  loaded = true;
  return iconMap.size;
}

export function getIconBuffer(name) {
  if (!loaded) loadIcons();
  const safeName = path.posix.basename(String(name ?? '').replace(/\\/g, '/'));
  if (!safeName || safeName.includes('..')) return null;

  const data = iconMap.get(safeName);
  if (data) return { buffer: data, contentType: guessImageMime(safeName) };

  // Also try adding .png if caller omitted extension
  if (!safeName.includes('.')) {
    const withPng = iconMap.get(`${safeName}.png`);
    if (withPng) return { buffer: withPng, contentType: 'image/png' };
  }

  return null;
}

export function getFallbackIconSvg(name = 'icon') {
  const label = String(name || 'icon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 2).toUpperCase() || 'FS';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
    `<rect x="1" y="1" width="22" height="22" rx="4" fill="#334155" stroke="#64748b" stroke-width="1"/>` +
    `<text x="12" y="15.5" font-family="sans-serif" font-size="9" font-weight="600" fill="#e2e8f0" text-anchor="middle">${label}</text>` +
    `</svg>`;
  return { buffer: Buffer.from(svg, 'utf8'), contentType: 'image/svg+xml' };
}

export function listIcons() {
  if (!loaded) loadIcons();
  const names = new Set();
  for (const k of iconMap.keys()) {
    if (!k.includes('/')) names.add(k);
  }
  return Array.from(names).sort();
}

export function listSounds() {
  ensureNoMedia();
  if (!fs.existsSync(RESOURCES_DIR)) return [];
  try {
    return fs
      .readdirSync(RESOURCES_DIR, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.wav'))
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export function getSoundPath(name) {
  const safeName = path.basename(String(name ?? ''));
  if (!safeName || !safeName.toLowerCase().endsWith('.wav')) return null;
  const full = path.join(RESOURCES_DIR, safeName);
  const resolved = path.resolve(full);
  if (!resolved.startsWith(path.resolve(RESOURCES_DIR) + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

function guessImageMime(name) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}
