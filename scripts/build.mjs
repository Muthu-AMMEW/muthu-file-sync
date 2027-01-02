// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// Clean portable distribution builder (Makefile equivalent)
// Builds dist/Pearl File Sync/ copying only src/ and needed resources/ assets.
// Excludes reference/, Gtk3Styles*.css, and cacert.pem.
// Auto-generates PearlFileSync.bat (Windows) and install-termux-shortcut.sh (Android/Termux).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const RESOURCES_DIR = path.join(ROOT, 'resources');
const DIST_ROOT = path.join(ROOT, 'dist', 'Pearl File Sync');

const EXCLUDED_RESOURCES = new Set([
  'gtk3styles.css',
  'gtk3styles.old.css',
  'cacert.pem',
]);

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

function copyResources(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (EXCLUDED_RESOURCES.has(ent.name.toLowerCase())) continue;
    fs.copyFileSync(path.join(src, ent.name), path.join(dst, ent.name));
    count++;
  }
  // Keep Android Gallery clean
  fs.writeFileSync(path.join(dst, '.nomedia'), '', 'utf8');
  return count;
}

function writeWindowsLauncher(distRoot) {
  const bat = `@echo off
setlocal
title PearlFileSync
cd /d "%~dp0"

set "HAS_WINGET=0"
where winget >nul 2>nul
if %ERRORLEVEL% EQU 0 set "HAS_WINGET=1"

:CHECK_NODE
where node >nul 2>nul
if %ERRORLEVEL% EQU 0 goto CHECK_NODE_VER

echo.
echo [PearlFileSync] Missing required dependency: Node.js 18+
echo   Manual download: https://nodejs.org/
if "%HAS_WINGET%"=="1" goto OFFER_NODE_INSTALL
echo   Install Node.js 18+ and run PearlFileSync.bat again.
pause
exit /b 1

:OFFER_NODE_INSTALL
choice /c YN /n /m "Install Node.js LTS via winget (OpenJS.NodeJS.LTS) now? [Y/N]: "
if %ERRORLEVEL% NEQ 1 goto NODE_MISSING_EXIT
echo [PearlFileSync] Running: winget install --id OpenJS.NodeJS.LTS -e --source winget
winget install --id OpenJS.NodeJS.LTS -e --source winget
if %ERRORLEVEL% NEQ 0 (
  echo [PearlFileSync] winget installation failed or was cancelled.
  echo   Manual download: https://nodejs.org/
  pause
  exit /b 1
)
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [PearlFileSync] Node.js was installed. Please close this window and re-run PearlFileSync.bat so PATH refreshes.
  pause
  exit /b 0
)
goto CHECK_NODE_VER

:NODE_MISSING_EXIT
echo [PearlFileSync] Node.js 18+ is required to run PearlFileSync.
pause
exit /b 1

:CHECK_NODE_VER
set "NODE_MAJOR=0"
set "NODE_VER="
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODE_VER=%%v"
for /f "tokens=1 delims=v." %%m in ("%NODE_VER%") do set "NODE_MAJOR=%%m"
if %NODE_MAJOR% GEQ 18 goto CHECK_RCLONE

echo.
echo [PearlFileSync] Node.js 18+ is required, found %NODE_VER%.
echo   Manual download: https://nodejs.org/
if "%HAS_WINGET%"=="1" goto OFFER_NODE_UPGRADE
pause
exit /b 1

:OFFER_NODE_UPGRADE
choice /c YN /n /m "Install/upgrade Node.js LTS via winget (OpenJS.NodeJS.LTS) now? [Y/N]: "
if %ERRORLEVEL% NEQ 1 exit /b 1
winget install --id OpenJS.NodeJS.LTS -e --source winget
echo [PearlFileSync] Please close this window and re-run PearlFileSync.bat so PATH refreshes.
pause
exit /b 0

:CHECK_RCLONE
set "RCLONE_FOUND="
where rclone >nul 2>nul
if %ERRORLEVEL% EQU 0 set "RCLONE_FOUND=PATH"
if not defined RCLONE_FOUND if exist "C:\\rclone\\rclone.exe" set "RCLONE_FOUND=C:\\rclone\\rclone.exe"
if not defined RCLONE_FOUND if exist "%LOCALAPPDATA%\\rclone\\rclone.exe" set "RCLONE_FOUND=%LOCALAPPDATA%\\rclone\\rclone.exe"
if defined RCLONE_FOUND goto START_APP

echo.
echo [PearlFileSync] Optional cloud dependency not found: rclone
echo   Checked: PATH, C:\\rclone\\rclone.exe, and %LOCALAPPDATA%\\rclone\\rclone.exe
echo   Manual download: https://rclone.org/downloads/
echo   (Place rclone.exe in C:\\rclone\\ or add its folder to PATH.)
echo   Note: rclone is only needed for cloud storage; local-only sync works without it.
if "%HAS_WINGET%"=="1" goto OFFER_RCLONE_INSTALL
goto ASK_LOCAL_ONLY

:OFFER_RCLONE_INSTALL
choice /c YN /n /m "Install rclone via winget (Rclone.Rclone) now? [Y/N]: "
if %ERRORLEVEL% NEQ 1 goto ASK_LOCAL_ONLY
echo [PearlFileSync] Running: winget install --id Rclone.Rclone -e --source winget
winget install --id Rclone.Rclone -e --source winget
if %ERRORLEVEL% NEQ 0 (
  echo [PearlFileSync] winget installation failed or was cancelled.
  goto ASK_LOCAL_ONLY
)
where rclone >nul 2>nul
if %ERRORLEVEL% EQU 0 goto START_APP
if exist "C:\\rclone\\rclone.exe" goto START_APP
if exist "%LOCALAPPDATA%\\rclone\\rclone.exe" goto START_APP
echo [PearlFileSync] rclone was installed. Close and re-run PearlFileSync.bat if cloud remotes do not detect it immediately.
goto ASK_LOCAL_ONLY

:ASK_LOCAL_ONLY
choice /c YN /n /m "Continue starting PearlFileSync for local-only sync? [Y/N]: "
if %ERRORLEVEL% NEQ 1 exit /b 0

:START_APP
echo.
echo [PearlFileSync] Starting server...
node "src\\application.mjs" %*
endlocal
`;
  fs.writeFileSync(path.join(distRoot, 'PearlFileSync.bat'), bat.replace(/\r?\n/g, '\r\n'), 'utf8');
}

function writeTermuxInstaller(distRoot) {
  const sh = `#!/data/data/com.termux/files/usr/bin/bash
set -e

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SHORTCUT_DIR="$HOME/.shortcuts"
LAUNCHER="$SHORTCUT_DIR/PearlFileSync"

echo "[PearlFileSync] Checking Termux environment..."

MISSING_PKGS=""
if ! command -v node >/dev/null 2>&1; then
  echo "  [missing] Node.js 18+ (required) — pkg install nodejs"
  MISSING_PKGS="$MISSING_PKGS nodejs"
else
  NODE_MAJOR="$(node -p "parseInt(process.versions.node, 10)" 2>/dev/null || echo 0)"
  if [ "$NODE_MAJOR" -lt 18 ]; then
    echo "  [outdated] Node.js $NODE_MAJOR found (18+ required) — pkg install nodejs"
    MISSING_PKGS="$MISSING_PKGS nodejs"
  else
    echo "  [ok] Node.js $(node -v)"
  fi
fi

if ! command -v rclone >/dev/null 2>&1; then
  echo "  [missing] rclone (needed for cloud storage; optional for local-only sync) — pkg install rclone"
  MISSING_PKGS="$MISSING_PKGS rclone"
else
  echo "  [ok] rclone found"
fi

if [ -n "$MISSING_PKGS" ]; then
  MISSING_PKGS="\${MISSING_PKGS# }"
  if command -v pkg >/dev/null 2>&1; then
    read -r -p "Install missing package(s) [$MISSING_PKGS] via pkg now? [y/n]: " ANS_PKG
    case "$ANS_PKG" in
      y|Y|yes|YES)
        pkg install -y $MISSING_PKGS
        ;;
      *)
        echo "Skipped package install. You can install later with: pkg install $MISSING_PKGS"
        ;;
    esac
  else
    echo "Run in Termux: pkg install $MISSING_PKGS"
    echo "Downloads: https://nodejs.org/  |  https://rclone.org/downloads/"
  fi
fi

if [ -r /storage/emulated/0 ]; then
  echo "  [ok] Internal Storage (/storage/emulated/0) is readable"
else
  echo "  [missing] Internal Storage (/storage/emulated/0) is not readable"
  if command -v termux-setup-storage >/dev/null 2>&1; then
    read -r -p "Run termux-setup-storage now to request Android Files permission? [y/n]: " ANS_ST
    case "$ANS_ST" in
      y|Y|yes|YES)
        termux-setup-storage
        ;;
      *)
        echo "Skipped. Run later when needed: termux-setup-storage"
        ;;
    esac
  else
    echo "Run in Termux: termux-setup-storage"
  fi
fi

echo "[PearlFileSync] Setting up Termux shortcut..."
mkdir -p "$SHORTCUT_DIR"

ESCAPED_DIR="$(printf '%q' "$APP_DIR")"
cat > "$LAUNCHER" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
cd $ESCAPED_DIR
node "src/application.mjs"
EOF

chmod +x "$LAUNCHER"
echo "[PearlFileSync] Created shortcut at: $LAUNCHER"
echo ""
echo "Termux:Widget note:"
echo "  1. Install Termux:Widget from F-Droid: https://f-droid.org/packages/com.termux.widget/"
echo "     (or GitHub: https://github.com/termux/termux-widget — match Termux's install source)."
echo "  2. Add the Termux:Widget widget to your Android home screen."
echo "  3. Tap 'PearlFileSync' to launch in one tap."
echo ""
echo "To run directly in Termux: cd $ESCAPED_DIR && node src/application.mjs"
`;
  const shPath = path.join(distRoot, 'install-termux-shortcut.sh');
  fs.writeFileSync(shPath, sh.replace(/\r\n/g, '\n'), 'utf8');
  try {
    fs.chmodSync(shPath, 0o755);
  } catch {
    // ignore on Windows
  }
}

function build() {
  console.log('[build] Cleaning output folder:', DIST_ROOT);
  fs.rmSync(DIST_ROOT, { recursive: true, force: true });
  fs.mkdirSync(DIST_ROOT, { recursive: true });

  const srcCount = copyDirRecursive(SRC_DIR, path.join(DIST_ROOT, 'src'));
  const resCount = copyResources(RESOURCES_DIR, path.join(DIST_ROOT, 'resources'));

  for (const docFile of ['LICENSE', 'NOTICE.md', 'README.md']) {
    const srcDoc = path.join(ROOT, docFile);
    if (fs.existsSync(srcDoc)) {
      fs.copyFileSync(srcDoc, path.join(DIST_ROOT, docFile));
    }
  }

  fs.mkdirSync(path.join(DIST_ROOT, 'Logs'), { recursive: true });
  fs.mkdirSync(path.join(DIST_ROOT, 'Profiles'), { recursive: true });

  writeWindowsLauncher(DIST_ROOT);
  writeTermuxInstaller(DIST_ROOT);

  console.log(`[build] Copied ${srcCount} source file(s) and ${resCount} resource asset(s).`);
  console.log('[build] Generated PearlFileSync.bat and install-termux-shortcut.sh.');
  console.log(`[build] Done -> ${DIST_ROOT}`);
}

build();
