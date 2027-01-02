# PearlFileSync

A **zero-dependency Node.js + Vanilla Web UI** 1:1 port modeled on **FreeFileSync 14.14**, powered by **`rclone`**, running identically on **Windows 10/11** and **Android (Termux)**.

## Why Pearl File Sync?
Your files are as valuable as pearls, so synchronization should never rush blindly at the expense of safety. Pearl File Sync takes a safety-first approach with clear visual previews, giving you full control before any file is copied, updated, or deleted.

The name is also a personal signature: **Muthu** is a Tamil word that means **Pearl** in English. Using the English translation honors the project's creator, **Muthu Arivazhagan**, while keeping the name clear and universally understood.

## Quick Start — Source ZIP vs Portable Build
Before installing, check which folder you downloaded or built:
- **Portable build (`dist/Pearl File Sync/`):** Contains `src/`, required `resources/`, `LICENSE`, `NOTICE.md`, `README.md`, `Logs/`, `Profiles/`, plus the auto-generated launchers **`PearlFileSync.bat`** (Windows) and **`install-termux-shortcut.sh`** (Android/Termux).
- **Raw source code ZIP (cloned/downloaded from GitHub):** Contains `src/`, `scripts/build.mjs`, `resources/`, etc. It does **not** include `PearlFileSync.bat` or `install-termux-shortcut.sh` — start it with `node src/application.mjs`, or run `node scripts/build.mjs` once to generate the clean portable `dist/Pearl File Sync/` folder.

> **Note:** `rclone` is **optional** if you only want local-to-local folder sync. Install `rclone` whenever you want cloud storage (`Google Drive`, `SFTP`, `FTP`, OneDrive, Dropbox, MEGA, WebDAV, S3, etc.).

---

## Windows 10/11 Setup (Step-by-Step)

### Step 1: Install Node.js 18+ and rclone
Pick **Option A** (fastest, using `winget`) **or Option B** (manual downloads):

**Option A — Using `winget` (PowerShell or Command Prompt):**
```powershell
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Rclone.Rclone -e
```
Close and reopen your terminal (or double-click `PearlFileSync.bat` again) so Windows picks up the updated `PATH`.

**Option B — Manual download:**
1. **Node.js 18+ (LTS):** Download and install from [nodejs.org](https://nodejs.org/).
2. **rclone (optional for local-only sync):** Download the Windows zip from [rclone.org/downloads](https://rclone.org/downloads/), extract `rclone.exe`, and place it in `C:\rclone\rclone.exe` (or any folder added to your Windows `PATH`).
   - PearlFileSync automatically detects `rclone` in `PATH`, `C:\rclone\rclone.exe`, and `%LOCALAPPDATA%\rclone\rclone.exe`.

Verify both in Command Prompt or PowerShell:
```powershell
node -v
rclone version
```

### Step 2: First Launch
- **From portable `dist/Pearl File Sync/`:** Double-click **`PearlFileSync.bat`**.
  - It checks `Node.js 18+` and `rclone`, offers to install missing tools via `winget` (only after asking `Y/N`), allows continuing for local-only sync if `rclone` is absent, and starts the app.
- **From raw source folder:**
  ```powershell
  node src/application.mjs
  ```
- PearlFileSync starts a local server on `http://127.0.0.1:8787/` and automatically opens in **Chrome/Edge `--app` desktop window mode** (falling back to your default browser via `cmd start` / `rundll32`).
- Native Windows `FolderBrowserDialog` (`Browse`) and the Windows OS Recycle Bin work out of the box.

### Step 3: Add Google Drive or Other Cloud Storage
1. Click the **`☁`** button next to either Left or Right folder path (or inside F8 Versioning / Log folder).
2. The **`Access Online Storage`** window opens:
   - **`Google Drive` tab:** Click **`Add connection`** to enter your account name and optional `client_id` / `client_secret` (with `Show client secret`), `scope`, and collapsible `root_folder_id` / `service_account_file`. Click OK and finish login through the live OAuth browser link popup (existing accounts support **Edit** / **Reconnect** via the row `⋮` menu, right-click, or double-click).
   - **`SFTP` / `FTP` tabs:** Configure host, port, username, password/key file, encryption, and timeout directly.
   - **Cyan `More Clouds` tab:** Add OneDrive, Dropbox, MEGA, WebDAV, S3, pCloud, Box, and other `rclone` providers (Google Drive is listed first here as well).
3. Browse or type the server directory, click **`OK`**, then run **`Compare (F5)`** and **`Synchronize (F9)`**.

---

## Android (Termux) Setup (Step-by-Step)

### Official Termux Links (Important!)
Install Termux from **F-Droid** or **GitHub Releases** — **do NOT use the Google Play Store build** for this setup:
- **Termux:** [F-Droid (`com.termux`)](https://f-droid.org/packages/com.termux/) | [GitHub (`termux/termux-app`)](https://github.com/termux/termux-app) | [GitHub Releases](https://github.com/termux/termux-app/releases)
- **Termux:Widget (optional home-screen shortcut):** [F-Droid (`com.termux.widget`)](https://f-droid.org/packages/com.termux.widget/) | [GitHub (`termux/termux-widget`)](https://github.com/termux/termux-widget)

> **Play Store vs F-Droid / GitHub:** The core Termux team marks Play Store builds as deprecated/diverged — they are signed with a different key (cannot update/mix with F-Droid or GitHub APKs), have restricted permissions (e.g. missing `RUN_COMMAND` intent), and may hit package update issues. Always install Termux and Termux:Widget from the same source (**F-Droid** or **GitHub Releases**).

### Step 1: Update Termux Packages
Updates the package list and upgrades installed Termux packages so installs stay current:
```bash
pkg update && pkg upgrade
```
*(If a mirror fails to connect, run `termux-change-repo` and pick a closer mirror.)*

### Step 2: Install Node.js and rclone
Installs the Node.js runtime (required) and the `rclone` CLI (needed for cloud storage; optional if you only sync local folders):
```bash
pkg install nodejs rclone
```

### Step 3: Grant Internal Storage Permission
Shows Android's Files/Storage permission popup and creates `~/storage/` symlinks so PearlFileSync can read and write `/storage/emulated/0` (and detect SD cards):
```bash
termux-setup-storage
```
Tap **Allow** when Android asks for storage access.

### Step 4: Extract the App and Enter the Folder
Unzip the downloaded build (for example, inside `~/storage/downloads/` or your Termux home folder) and enter the folder:
```bash
unzip "Pearl File Sync.zip" -d "$HOME/"
cd "$HOME/Pearl File Sync"
```
*(Replace the zip filename/path with wherever you saved it. If you extracted the raw source ZIP instead of the portable `dist/Pearl File Sync/` build, run `node scripts/build.mjs` first if you want `install-termux-shortcut.sh`.)*

### Step 5: Optional Home-Screen Shortcut (`Termux:Widget`)
Checks `node`, `rclone`, and `/storage/emulated/0` access (prompting `y/n` before installing anything missing), then creates `~/.shortcuts/PearlFileSync`:
```bash
bash install-termux-shortcut.sh
```
Once **Termux:Widget** is installed, add its widget to your Android home screen and tap **`PearlFileSync`** to launch in one tap.

### Step 6: Start PearlFileSync
Starts the local server on `http://127.0.0.1:8787/` and opens your phone browser automatically via `termux-open-url`:
```bash
node src/application.mjs
```
On Android, `Browse` opens the built-in Local Folder Browser with **`Internal Storage`**, **`SD Card`**, and **`Termux Home`** root switchers. The viewport tracks `window.visualViewport.height` (`--app-h`) across Portrait and Landscape with zero bottom gap or footer clipping.

### Battery Optimization Tip (Long Cloud Syncs)
Android may stop Termux in the background during large uploads/downloads. Open **Android Settings → Apps → Termux → Battery** and select **Unrestricted** (or **Don't optimize** / allow background activity on your phone brand).

---

## Troubleshooting

- **`rclone not found` (or cloud operations fail):**
  - **Windows:** Install via `winget install --id Rclone.Rclone -e`, or download from [rclone.org/downloads](https://rclone.org/downloads/) and place `rclone.exe` in `C:\rclone\rclone.exe` (or add to `PATH`). Restart the app/terminal afterward.
  - **Android (Termux):** Run `pkg install rclone`.
  - Check status inside the app via cyan **`Rclone` → `rclone Version & Config Paths Info`**. If you only sync local folders, click **`Continue for local-only sync`** in the startup popup.
- **`Internal Storage` shows `No Permission` on Android:**
  - Run `termux-setup-storage` in Termux and grant Files permission (also verify Android Settings → Apps → Termux → Permissions → Files/Storage).
  - Verify via cyan **`Rclone` → `Local Storage & SD Card Access`**.
- **Port `8787` is already in use:**
  - PearlFileSync may already be running in another terminal/window — close it, or launch on a different port:
    - Windows PowerShell: `node src/application.mjs --port=8788`
    - Termux / Bash: `PORT=8788 node src/application.mjs`
- **Termux `pkg update` fails with repository/mirror errors:**
  - Make sure you installed Termux from **F-Droid** or **GitHub Releases** (not Play Store), then run `termux-change-repo` and choose another mirror.

---

## Features
- **1:1 FreeFileSync 14.14 UI:**
  - Main window with `File`, `Actions`, `Tools`, `Help` menus, 3-group toolbar (`Compare (F5)`, split `F6`/`F7`/`F8`, `Synchronize (F9)`), `Folder Pairs`, `Configuration` & `Overview` sidebar (collapsible with `×`, restorable from `Tools` or left-edge tab), `TripleSplitter` 3-pane comparison grid with full-height vertical sash rails, dynamic `Select view` footer, and recessed vertical `Statistics` panel.
  - **`Access Online Storage (☁)`:** Native `Google Drive`, `SFTP`, and `FTP` tabs + isolated cyan 4th tab **`More Clouds`** discovering all `rclone config providers` dynamically (OneDrive, Dropbox, MEGA, WebDAV, S3, pCloud, Box, etc.). **`Google Drive`** is available in **both** the native tab and `More Clouds` (listed first), with a clean credentials popup (`client_id`, `client_secret` + `Show client secret`, `scope`, and optional `root_folder_id` / `service_account_file`), **Edit** & **Reconnect** actions (via row `⋮` / right-click / double-click on the native tab without cluttering its button bar, and explicit buttons + right-click inside `More Clouds`), cancellable live OAuth login link popup (`POST /api/cloud/auth-cancel`), and Cloud Folder Picker (`+ New Folder`). Native `SFTP` / `FTP` tabs wire `host`, `port`, `user`, `pass`, `key_file`, `key_file_pass`, `key_use_agent` (SSH agent), `explicit_tls` (`true`/`false`), and `idle_timeout` (`Access timeout`) directly to `rclone.conf`. Non-Google OAuth providers in `More Clouds` also expose optional `client_id` / `client_secret` fields with a `Show secret` toggle.
  - **F6 / F7 / F8 Settings (`ConfigDlg`):** Per-pair overrides, Time+Size / File Content (MD5) / Size comparison, symlink handling (incl. local `asLink` target comparison & symlink copy), ignore time shift, ignore errors & auto-retry, include/exclude/size/time filters (`*.ffs_gui` & `*.ffs_batch` sync normally; `*.ffs_db`, `*.ffs_lock`, `*.ffs_tmp` are hard-excluded; mixed include+exclude rules emit ordered `rclone --filter` flags and second-precision `--max-age`), Two-way / Mirror / Update / Custom directions, Recycle Bin / Permanent / Versioning (`Replace`, `Time stamp [Folder]`, `Time stamp [File]` matching FFS `File.doc YYYY-MM-DD hhmmss.doc`, midnight/version-timestamp retention pruning & empty-dir cleanup), local/cloud log override, post-sync command, and notes. Saved profiles track `lastSyncTime` and `lastSyncResult` automatically after sync/resync.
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
- **Official Assets:** Reads `resources/Icons.zip` directly into RAM via `node:zlib` (zero disk extraction) and auto-creates `resources/.nomedia` to keep Android Gallery clean.

## Prerequisites
- **Node.js 18+** (native ES Modules, zero `npm install` required) — [nodejs.org](https://nodejs.org/)
- **`rclone`** (optional for local-only sync; required for cloud storage) — [rclone.org/downloads](https://rclone.org/downloads/)

## Security
- HTTP server binds strictly to **`127.0.0.1`** (default port `8787`, override with `--port=XXXX` or `PORT`).
- Every `/api/*` endpoint requires the per-session **`X-PFS-Token`** header (checked via `crypto.timingSafeEqual`).
- The startup **Environment Setup Helper** popup only shows guided install commands and official links — it never runs auto-install shell commands over HTTP.

## Known Unimplemented Optional Flags (Honest Status)
Some upstream FreeFileSync optional toggles are stored in `config.json` but not enforced in the Node.js/`rclone` backend yet:
- **Options toggles:** `copyLockedFiles`, `copyFilePermissions` (labeled in `Options`), `verifyFileCopy`, `createLockFile`, `runWithBackgroundPriority`.
- **Confirmation / Warning toggles (labeled `(not yet active)` in `Options`):** `confirmCommandMassInvoke`, `warnFoldersDifferInCase`, `warnDependentFolderPair`, `warnSignificantDifference`, `warnNotEnoughDiskSpace`, `warnRecyclerMissing`, `warnDirectoryLockFailed`.
- **Other intentional omissions:** `Overview` context menu omits unimplemented `Rename` / `Delete`; `Customize context menu` rejects `%local_path%` on cloud items without a local download; `Access Online Storage` disables `Prompt during login`, `SFTP channels per connection`, and `Enable compression (zlib)` (not supported by `rclone` SFTP/FTP backends; `Access timeout` maps to `idle_timeout` on SFTP/FTP and is hidden on Google Drive).

## Upgrade Safety & `[PFS-EXT]` Extension Boundary
All `rclone`, `Own SMTP`, multi-cloud, Windows native picker, and Android viewport customizations are strictly isolated from native 1:1 FreeFileSync code:
- **Dedicated extension files:** `src/ui/js/extensions_rclone.js`, `src/ui/js/extensions_smtp.js`, `src/ui/styles/extensions.css`, `src/afs/rclone.mjs`, `src/afs/cloud_auth.mjs`, `src/afs/native.mjs`, `src/base/smtp_client.mjs`.
- **Marked inline hooks:** Every custom hook inside shared/native files is wrapped with `[PFS-EXT:START <name>]` ... `[PFS-EXT:END <name>]` (or `[PFS-EXT:BOUNDARY]`) so future FreeFileSync `reference/` upgrades never delete or overwrite them. See **Section 8 of `AGENTS.md`** for the full protected matrix and pre/post-merge checklist.

## Build Portable Distribution
```bash
node scripts/build.mjs
```
Outputs a clean standalone folder at `dist/Pearl File Sync/` containing only `src/`, required `resources/` assets (excluding `reference/`, `Gtk3Styles*.css`, and `cacert.pem`), `LICENSE`, `NOTICE.md`, `README.md`, `Logs/`, `Profiles/`, `PearlFileSync.bat`, and `install-termux-shortcut.sh`.

## Author & Contact
**Copyright © 2026 Muthu Arivazhagan** (`Full-Stack MERN Developer`)

- **GitHub:** [Muthu-AMMEW](https://github.com/Muthu-AMMEW)
- **Repository:** [Muthu-AMMEW/pearl-file-sync](https://github.com/Muthu-AMMEW/pearl-file-sync)
- **Bug Reports / Support:** [GitHub Issues](https://github.com/Muthu-AMMEW/pearl-file-sync/issues)
- **LinkedIn:** [linkedin.com/in/Muthu-AMMEW](https://www.linkedin.com/in/Muthu-AMMEW)
- **Facebook:** [fb.me/Muthu.AMMEW](https://fb.me/Muthu.AMMEW)
- **Telegram:** [t.me/MuthuAMMEW](https://t.me/MuthuAMMEW)
- **WhatsApp:** [wa.me/Muthu.AMMEW](https://wa.me/Muthu.AMMEW)
- **X (Twitter):** [x.com/MuthuAMMEW](https://x.com/MuthuAMMEW)

## License & Open-Source Credits
- **License:** [GNU General Public License v3.0 (GPLv3)](LICENSE) — distributed **without any warranty** (see Sections 15–16 of `LICENSE`).
- **Third-Party Attribution & Legal Notices:** See [NOTICE.md](NOTICE.md).
- **Direct / Runtime Credits:**
  - **[FreeFileSync 14.14](https://freefilesync.org/)** — © Zenju (**GNU GPL v3.0**) — 1:1 UI/logic reference and `resources/` assets (`Icons.zip`, `Languages.zip`, `*.wav`). PearlFileSync is an independent, unofficial port (not affiliated with Zenju / FreeFileSync). Upstream `License.txt` notes Standard/Donation private use vs Business Edition commercial use.
  - **[rclone](https://rclone.org/)** — © Nick Craig-Wood and contributors (**MIT License**) — external multi-cloud CLI backend (installed separately, not bundled).
  - **[Node.js](https://nodejs.org/)** — © OpenJS Foundation and contributors (**MIT License**) — zero-dependency runtime.
- **Upstream FreeFileSync Reference Notices (not linked at runtime):** `wxWidgets` (wxWindows Library Licence v3.1), `OpenSSL` (Apache 2.0), `curl` (curl License), `libssh2` (libssh2 License), `PuTTY` (PuTTY License) — full notices in [NOTICE.md](NOTICE.md).
