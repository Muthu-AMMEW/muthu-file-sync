// MuthuFileSync — Clean portable distribution builder (Makefile equivalent)
// Builds dist/Muthu File Sync/ copying only src/ and needed Resources/ assets.
// Excludes reference/, Gtk3Styles*.css, and cacert.pem.
// Auto-generates MuthuFileSync.bat (Windows) and install-termux-shortcut.sh (Android/Termux).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const RESOURCES_DIR = path.join(ROOT, 'Resources');
const DIST_ROOT = path.join(ROOT, 'dist', 'Muthu File Sync');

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
title MuthuFileSync
cd /d "%~dp0"

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [MuthuFileSync] Node.js is not installed or not in PATH.
  echo Please install Node.js 18+ from https://nodejs.org/
  pause
  exit /b 1
)

echo [MuthuFileSync] Starting server...
node "src\\application.mjs" %*
endlocal
`;
  fs.writeFileSync(path.join(distRoot, 'MuthuFileSync.bat'), bat.replace(/\n/g, '\r\n'), 'utf8');
}

function writeTermuxInstaller(distRoot) {
  const sh = `#!/data/data/com.termux/files/usr/bin/bash
set -e

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SHORTCUT_DIR="$HOME/.shortcuts"
LAUNCHER="$SHORTCUT_DIR/MuthuFileSync"

echo "[MuthuFileSync] Setting up Termux shortcut..."
mkdir -p "$SHORTCUT_DIR"

ESCAPED_DIR="$(printf '%q' "$APP_DIR")"
cat > "$LAUNCHER" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
cd $ESCAPED_DIR
node "src/application.mjs"
EOF

chmod +x "$LAUNCHER"
echo "[MuthuFileSync] Created shortcut at: $LAUNCHER"
echo "Ensure Node.js and rclone are installed: pkg install nodejs rclone"
echo "To allow Internal Storage access, run: termux-setup-storage"
`;
  const shPath = path.join(distRoot, 'install-termux-shortcut.sh');
  fs.writeFileSync(shPath, sh, 'utf8');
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
  const resCount = copyResources(RESOURCES_DIR, path.join(DIST_ROOT, 'Resources'));

  for (const docFile of ['LICENSE', 'NOTICE.md']) {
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
  console.log('[build] Generated MuthuFileSync.bat and install-termux-shortcut.sh.');
  console.log(`[build] Done -> ${DIST_ROOT}`);
}

build();
