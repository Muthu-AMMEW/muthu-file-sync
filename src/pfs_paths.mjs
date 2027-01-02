// PearlFileSync — Portable paths & platform detection
// Mirrors FreeFileSync/Source/ffs_paths.cpp
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const IS_WINDOWS = process.platform === 'win32';
export const IS_ANDROID =
  process.platform === 'android' ||
  Boolean(process.env.TERMUX_VERSION) ||
  fs.existsSync('/data/data/com.termux/files/usr');
export const IS_TERMUX = Boolean(process.env.TERMUX_VERSION) || fs.existsSync('/data/data/com.termux/files/home');

// Root folder containing src/, resources/, config.json, Logs/
export const SRC_DIR = __dirname;
export const APP_ROOT = path.resolve(SRC_DIR, '..');
export const UI_DIR = path.join(SRC_DIR, 'ui');
export const RESOURCES_DIR = path.join(APP_ROOT, 'resources');

// Portable storage right beside application root (Donation/Business Edition feature unlocked)
export const CONFIG_DIR = APP_ROOT;
export const GLOBAL_CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
export const PROFILES_DIR = path.join(CONFIG_DIR, 'Profiles');
export const LOGS_DIR = path.join(CONFIG_DIR, 'Logs');
export const STATE_DIR = path.join(CONFIG_DIR, 'State');
export const BASELINE_DIR = path.join(STATE_DIR, 'Baselines');
export const TEMP_DIR = path.join(STATE_DIR, 'Temp');

export const ICONS_ZIP_PATH = path.join(RESOURCES_DIR, 'Icons.zip');
export const LANGUAGES_ZIP_PATH = path.join(RESOURCES_DIR, 'Languages.zip');
export const NOMEDIA_PATH = path.join(RESOURCES_DIR, '.nomedia');

export function ensureDirSync(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return dirPath;
}

export function ensureAppDirs() {
  ensureDirSync(LOGS_DIR);
  ensureDirSync(PROFILES_DIR);
  ensureDirSync(STATE_DIR);
  ensureDirSync(BASELINE_DIR);
  ensureDirSync(TEMP_DIR);
  if (fs.existsSync(RESOURCES_DIR) && !fs.existsSync(NOMEDIA_PATH)) {
    try {
      fs.writeFileSync(NOMEDIA_PATH, '', 'utf8');
    } catch {
      // Non-fatal if resources/ is read-only
    }
  }
}

export function getHomeDir() {
  return process.env.HOME || process.env.USERPROFILE || os.homedir();
}

export function getDefaultRcloneConfigPath() {
  if (process.env.RCLONE_CONFIG) return process.env.RCLONE_CONFIG;
  if (IS_WINDOWS) {
    const appData = process.env.APPDATA || path.join(getHomeDir(), 'AppData', 'Roaming');
    return path.join(appData, 'rclone', 'rclone.conf');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(getHomeDir(), '.config');
  return path.join(xdg, 'rclone', 'rclone.conf');
}

export function getLogFolderDefaultPath() {
  return LOGS_DIR;
}

export function getPlatformInfo() {
  return {
    platform: process.platform,
    arch: process.arch,
    isWindows: IS_WINDOWS,
    isAndroid: IS_ANDROID,
    isTermux: IS_TERMUX,
    nodeVersion: process.version,
    appRoot: APP_ROOT,
    configPath: GLOBAL_CONFIG_PATH,
    logsDir: LOGS_DIR,
    resourcesDir: RESOURCES_DIR,
    rcloneConfigPath: getDefaultRcloneConfigPath(),
  };
}
