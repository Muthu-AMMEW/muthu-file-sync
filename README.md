# MuthuFileSync

A **zero-dependency Node.js + Vanilla Web UI** 1:1 port modeled on **FreeFileSync 14.14**, powered by **`rclone`**, running identically on **Windows 10/11** and **Android (Termux)**.

## Features
- **1:1 FreeFileSync 14.14 UI:**
  - Main window with `File`, `Actions`, `Tools`, `Help` menus, 3-group toolbar (`Compare (F5)`, split `F6`/`F7`/`F8`, `Synchronize (F9)`), `Folder Pairs`, `Configuration` & `Overview` sidebar (collapsible with `×`, restorable from `Tools` or left-edge tab), `TripleSplitter` 3-pane comparison grid with full-height vertical sash rails, dynamic `Select view` footer, and recessed vertical `Statistics` panel.
  - **`Access Online Storage (☁)`:** Native `Google Drive`, `SFTP`, and `FTP` tabs + isolated cyan 4th tab **`More Clouds`** discovering all `rclone config providers` dynamically (OneDrive, Dropbox, MEGA, WebDAV, S3, pCloud, Box, etc.). **`Google Drive`** is available in **both** the native tab and `More Clouds` (listed first), with a clean credentials popup (`client_id`, `client_secret` + `Show client secret`, `scope`, and optional `root_folder_id` / `service_account_file`), **Edit** & **Reconnect** actions (via row `⋮` / right-click / double-click on the native tab without cluttering its button bar, and explicit buttons + right-click inside `More Clouds`), plus live OAuth login link popup and Cloud Folder Picker (`+ New Folder`). Non-Google OAuth providers in `More Clouds` also expose optional `client_id` / `client_secret` fields with a `Show secret` toggle.
  - **F6 / F7 / F8 Settings (`ConfigDlg`):** Per-pair overrides, Time+Size / File Content (MD5) / Size comparison, symlink handling, ignore time shift, ignore errors & auto-retry, include/exclude/size/time filters (`*.ffs_gui` & `*.ffs_batch` sync normally; `*.ffs_db`, `*.ffs_lock`, `*.ffs_tmp` are hard-excluded), Two-way / Mirror / Update / Custom directions, Recycle Bin / Permanent / Versioning (`Replace`, `Time stamp [Folder]`, `Time stamp [File]`, retention limits), local/cloud log override, post-sync command, and notes.
  - **Tools → Options (`OptionsDlg`):** Fail-safe atomic copy, System/Light/Dark themes, confirmation & warning dialog toggles, default log folder (Local & Cloud HTML/Text + max-age cleanup), `.wav` notification sounds with preview playback, and customizable context menu (`fileTimeTolerance` remains configurable in `config.json` only).
- **All Edition Features Unlocked & Free:**
  - Parallel file operations (`1–32`) per device (`rclone --transfers` / `--checkers`).
  - Portable `config.json`, `Profiles/`, and `Logs/` stored right beside the app.
  - **Own SMTP Server:** Zero-dependency `node:net` / `node:tls` SMTP client (`STARTTLS`, `SMTPS`, `AUTH PLAIN`/`LOGIN`) with **Send Test Email** (`POST /api/smtp/test`).
- **Isolated Cyan `[Rclone]` Menu:**
  - `Rclone Transfer & Safety Settings...` (delete safety lock threshold, `--modify-window`, `--transfers`, `--checkers`, extra CLI args).
  - `SMTP Email Server Settings...`
  - `First Sync / Resync Baseline (Two-way)` (`rclone bisync --resync`).
  - `Check Cloud Quota (rclone about)`.
  - `Local Storage & SD Card Access` (Android/Termux diagnostics).
  - `rclone Version & Config Paths Info`.
  - `Reset Global Settings to Default...` (resets `config.json` to factory defaults; `Keep saved Profiles/` and `Keep SMTP Email Server settings` are checked by default).
- **Official Assets:** Reads `Resources/Icons.zip` directly into RAM via `node:zlib` (zero disk extraction) and auto-creates `Resources/.nomedia` to keep Android Gallery clean.

## Prerequisites
- **Node.js 18+** (native ES Modules, zero `npm install` required)
- **`rclone`** available on `PATH` (or `C:\rclone\rclone.exe` on Windows / `pkg install rclone` on Termux)

## Windows 10/11 Launch
Run directly from source:
```powershell
node src/application.mjs
```
Or build the portable distribution and double-click `MuthuFileSync.bat`:
```powershell
node scripts/build.mjs
```
On Windows, `MuthuFileSync` opens in Chrome/Edge `--app` desktop window mode automatically (with `cmd start` / `rundll32` fallback), uses the native Windows `FolderBrowserDialog`, and supports the Windows OS Recycle Bin.

## Android (Termux) Setup
```bash
pkg update && pkg install nodejs rclone
termux-setup-storage
cd "dist/Muthu File Sync"
bash install-termux-shortcut.sh
node src/application.mjs
```
Termux opens the UI via `termux-open-url`. On Android, `Browse` opens the built-in Local Folder Browser with `Internal Storage`, `SD Card`, and `Termux Home` root switchers, and the viewport tracks `window.visualViewport.height` (`--app-h`) across Portrait and Landscape with zero bottom gap or footer clipping.

## Security
- HTTP server binds strictly to **`127.0.0.1`** (default port `8787`, override with `--port=XXXX` or `PORT`).
- Every `/api/*` endpoint requires the per-session **`X-MFS-Token`** header (checked via `crypto.timingSafeEqual`).

## Known Unimplemented Optional Flags (Honest Status)
Some upstream FreeFileSync optional toggles are stored in `config.json` but not enforced in the Node.js/`rclone` backend yet:
- **Options toggles:** `copyLockedFiles`, `copyFilePermissions` (labeled in `Options`), `verifyFileCopy`, `createLockFile`, `runWithBackgroundPriority`.
- **Confirmation / Warning toggles (labeled `(not yet active)` in `Options`):** `confirmCommandMassInvoke`, `warnFoldersDifferInCase`, `warnDependentFolderPair`, `warnSignificantDifference`, `warnNotEnoughDiskSpace`, `warnRecyclerMissing`, `warnDirectoryLockFailed`.
- **Other intentional omissions:** `Overview` context menu omits unimplemented `Rename` / `Delete`; `Customize context menu` rejects `%local_path%` on cloud items without a local download.

## Upgrade Safety & `[MFS-EXT]` Extension Boundary
All `rclone`, `Own SMTP`, multi-cloud, Windows native picker, and Android viewport customizations are strictly isolated from native 1:1 FreeFileSync code:
- **Dedicated extension files:** `src/ui/js/extensions_rclone.js`, `src/ui/js/extensions_smtp.js`, `src/ui/styles/extensions.css`, `src/afs/rclone.mjs`, `src/afs/cloud_auth.mjs`, `src/afs/native.mjs`, `src/base/smtp_client.mjs`.
- **Marked inline hooks:** Every custom hook inside shared/native files is wrapped with `[MFS-EXT:START <name>]` ... `[MFS-EXT:END <name>]` (or `[MFS-EXT:BOUNDARY]`) so future FreeFileSync `reference/` upgrades never delete or overwrite them. See **Section 8 of `AGENTS.md`** for the full protected matrix and pre/post-merge checklist.

## Build Portable Distribution
```bash
node scripts/build.mjs
```
Outputs a clean standalone folder at `dist/Muthu File Sync/` containing only `src/`, required `Resources/` assets (excluding `reference/`, `Gtk3Styles*.css`, and `cacert.pem`), `Logs/`, `Profiles/`, `MuthuFileSync.bat`, and `install-termux-shortcut.sh`.
