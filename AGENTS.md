# PearlFileSync — Master Engineering Rules (Strict 1:1 FreeFileSync Port)

## 1. Core Identity & Zero-Dependency Plain Vanilla Stack
- **Product Name:** `PearlFileSync` (rebrand `FreeFileSync` -> `PearlFileSync` everywhere; dynamically track the ported upstream version in `src/version.mjs` as `BASE_FFS_VERSION`).
- **Runtime:** Node.js (Native ES Modules `.mjs`) + `rclone` CLI backend.
- **Frontend:** Pure Vanilla HTML5, CSS3, and Native ES Modules (`<script type="module">`).
- **STRICT BAN:** Zero `npm` runtime dependencies, NO React, NO Vite, NO Next.js, NO TypeScript, NO bundlers.
- **Cross-Platform Target:** Must run identically on Windows 10/11 and Android (Termux) via `node application.mjs`.

## 2. Multi-Version Reference Resolution & Auto-Upgrade Protocol
- Upstream read-only sources live inside `reference/` using the exact upstream extracted folder naming pattern: `reference/FreeFileSync_<MAJOR>.<MINOR>_Source/` (e.g., `reference/FreeFileSync_14.14_Source/`, `reference/FreeFileSync_14.15_Source/`).
- Up to 3 recent upstream versions may coexist in `reference/` at the same time.
- **Active Reference Detection Rule (MANDATORY before reading any upstream file):**
  1. Scan all directories matching `reference/FreeFileSync_*_Source/`.
  2. Determine each folder's exact version by reading `FreeFileSync/Source/version/version.h` (`ffsVersion`) — or parsing `<MAJOR>.<MINOR>` **numerically** (e.g., `14.14` < `14.15` < `15.0`; NEVER use alphabetical string sort).
  3. Always treat the **highest version folder** as `ACTIVE_REF` (current truth).
- **Upgrade / Diff Workflow (when a newer version folder is added to `reference/`):**
  1. Read `BASE_FFS_VERSION` from `src/version.mjs` to identify the previously ported reference folder (`PREV_REF`, e.g., `FreeFileSync_14.14_Source`).
  2. Identify the newest reference folder (`NEW_REF`, e.g., `FreeFileSync_14.15_Source`).
  3. Read `NEW_REF/Changelog.txt` (new entries since `BASE_FFS_VERSION`) and diff `PREV_REF/FreeFileSync/Source/` vs `NEW_REF/FreeFileSync/Source/` (focusing on `ui/`, `base/`, `config.h`, `config.cpp`, `application.cpp`, `log_file.cpp`).
  4. Present a concise change summary first, then port ONLY the relevant upstream UI/logic improvements into `src/` without breaking any `PearlFileSync` customizations (`rclone` backend, cyan `[rclone]` menu/highlights, Own SMTP Email Server, Windows native folder picker, Android portrait/landscape viewport fix, unlocked Donation/Business features).
  5. Sync updated assets (`Icons.zip`, `Languages.zip`, `*.wav`) from `NEW_REF/FreeFileSync/Build/Resources/` into root `resources/` (skipping Linux-only `Gtk3Styles*.css` and `cacert.pem`).
  6. Update `BASE_FFS_VERSION` in `src/version.mjs` to match `NEW_REF`.
- **STRICT READ-ONLY:** NEVER modify, rename, or delete anything inside `reference/`.

## 3. Source of Truth — NEVER Summarize, Skip, or Invent Defaults
- Always inspect `ACTIVE_REF/FreeFileSync/Source/ui/` (`gui_generated.h`, `gui_generated.cpp`, `main_dlg.cpp`, `sync_cfg.cpp`, `small_dlgs.cpp`, `file_grid.cpp`) and `config.h` BEFORE building or modifying any screen or dialog.
- **NO Custom Default Configurations:** Do NOT invent custom default folder pairs, forced archive folders, or opinionated preset profiles. Follow clean FreeFileSync defaults so the user configures paths, versioning, logs, and saves directly in `config.json`.
- **All Donation & Business Edition Features UNLOCKED & FREE:** Remove all "Donation Edition required" / license links and locks. Enable:
  - Parallel file operations (`1–32` mapped to `rclone --transfers` / `--checkers`) in F6 Comparison and Cloud Setup.
  - Portable `config.json` & `Logs/` storage beside `application.mjs`.
  - **Send email notification (Own SMTP Server):** Zero-dependency Node.js SMTP client (`node:net` / `node:tls`, supporting `STARTTLS`, `SMTPS`, `AUTH LOGIN`/`PLAIN`) exposed strictly via the cyan top **`Rclone`** menu (`SMTP Email Server Settings...` -> `src/ui/js/extensions_smtp.js`) with a `Send Test Email` check — NEVER inline inside `Tools -> Options`.
- **Official Resources (`resources/`):** Read `resources/Icons.zip` into RAM using built-in `node:zlib` (never extract PNGs to disk; provide clean SVG fallback if missing). Serve `.wav` notification sounds from `resources/` and auto-create `resources/.nomedia` to keep Android Gallery clean.
- **Folder Naming Convention:**
  - Repo, code, and internal asset folders stay **lowercase**: `src/`, `scripts/`, `docs/`, `reference/`, `resources/` (identical in repo and `dist/` — NO conditional dev-vs-dist path logic).
  - User-facing runtime folders stay **PascalCase**: `Logs/`, `Profiles/`, `State/`, `Baselines/`, `Temp/`.
  - `reference/` is strictly **read-only**; when syncing assets from a newer upstream `Build/Resources/`, always copy them into lowercase `resources/`.

## 4. Exact 1:1 File Naming (`ACTIVE_REF/FreeFileSync/Source/` -> `src/`)
Map upstream C++ files to lowercase `src/` using `.mjs` for Node.js backend and `.js`/`.html`/`.css` for browser frontend:
- `src/application.mjs` (`application.cpp` — entry point, `127.0.0.1` HTTP server, API router, Windows `--app` / Termux browser opener)
- `src/version.mjs` (`version/version.h` — `APP_NAME = 'PearlFileSync'`, `BASE_FFS_VERSION = '14.14'`)
- `src/config.mjs` (`config.cpp` — portable `config.json` schema incl. global options, profiles, SMTP settings)
- `src/pfs_paths.mjs` (`ffs_paths.cpp` — portable paths for Windows & Termux)
- `src/icon_buffer.mjs` (`icon_buffer.cpp` — in-memory `Icons.zip` parser + `.wav` scanner + `.nomedia`)
- `src/log_file.mjs` (`log_file.cpp` — Local AND Cloud HTML/Text log writer, reader & max-age cleanup)
- `src/status_handler.mjs` (`status_handler.cpp` — live progress state, speed history, multi-process `Set` cancel)
- `src/base_tools.mjs` (`base_tools.cpp` — path, spec, timestamp, filter escape helpers)
- `src/return_codes.mjs` (`return_codes.h` — status constants)
- `src/afs/abstract.mjs` (`afs/abstract.cpp` — unified Local/Cloud spec abstraction)
- `src/afs/native.mjs` (`afs/native.cpp` — Windows Native Folder Picker via PowerShell STA, Windows OS Recycle Bin, Android Internal/SD Card root detection & local folder browser)
- `src/afs/rclone.mjs` (`afs/gdrive.cpp`, `sftp.cpp`, `ftp.cpp` — multi-process `rclone` runner, instant Cancel via `taskkill /T /F` on Windows & `SIGTERM`/`SIGKILL` on Android, `lsjson`, `about` quota)
- `src/afs/cloud_auth.mjs` (`rclone config providers` dynamic discovery for ALL clouds, OAuth, SFTP, FTP, WebDAV account setup)
- `src/base/comparison.mjs` (`base/comparison.cpp` — Time+Size / Content-Hash / Size + `.lst` baseline + `bisync --dry-run` parser)
- `src/base/path_filter.mjs` (`base/path_filter.cpp` — F7 Include, Exclude, Min/Max Size, Time Span -> `rclone` filters)
- `src/base/algorithm.mjs` (`base/algorithm.cpp` — Two-way, Mirror, Update, Custom direction rules & statistics)
- `src/base/synchronization.mjs` (`base/synchronization.cpp` — `rclone bisync` / `sync` / `copy` / targeted per-file ops + delete safety lock + post-sync command + SMTP email trigger)
- `src/base/versioning.mjs` (`base/versioning.cpp` — Local & Cloud Versioning folder: Replace, Time stamp [Folder], Time stamp [File], retention limits)
- `src/base/smtp_client.mjs` (Zero-dependency Node.js `net`/`tls` SMTP sender + Test Email check)
- `src/ui/index.html` + `src/ui/styles/` (`theme.css`, `layout.css`, `modals.css`, **`extensions.css`** [PROTECTED])
- `src/ui/js/` (`shared.js`, `main_dlg.js`, `cfg_grid.js`, `tree_grid.js`, `file_grid.js`, `folder_selector.js`, `sync_cfg.js`, `cloud_setup.js`, `options_dlg.js`, `progress_indicator.js`, `log_panel.js`, **`extensions_rclone.js`** [PROTECTED], **`extensions_smtp.js`** [PROTECTED])
- `scripts/build.mjs` (`Makefile` equivalent — builds clean `dist/Pearl File Sync/` without `reference/`, copying only needed `resources/` assets, plus `PearlFileSync.bat` & `install-termux-shortcut.sh`)
- **Strict Extension Isolation (UI & Code Separation):**
  - Keep ALL native FreeFileSync screens/dialogs 1:1 clean. NEVER mix custom features (`rclone` extras, `Own SMTP`, diagnostics, etc.) directly into native forms or tabs.
  - **UI:** Expose custom features ONLY via a dedicated menu/tab entry (e.g., top `Rclone` menu, `More Clouds` tab, or a single isolated button) that opens its **own separate popup modal** when clicked.
  - **Code:** Place custom feature logic and styles in **separate dedicated files** (e.g., `src/ui/js/extensions_*.js`, `src/ui/styles/extensions.css`) rather than bloating native files. Inside native files, add only minimal marked hook calls (`// [PFS-EXT] ...`) so upstream FreeFileSync upgrades and future edits stay conflict-free.
  
## 5. UI Purity & Cyan `[rclone]` Visual Distinction System
- Keep `File`, `Actions`, `Tools`, `Help` top menus 1:1 with FreeFileSync (including official icons from `Icons.zip`).
- Add ONE dedicated **`Rclone`** top menu styled with the cyan accent so extra backend tools NEVER disturb FreeFileSync's native UI (all 7 items inside `<!-- [PFS-EXT:START rclone-top-menu] -->`):
  1. `Rclone Transfer & Safety Settings...` (`extensions_rclone.js`)
  2. `SMTP Email Server Settings...` (`extensions_smtp.js`)
  3. `First Sync / Resync Baseline (Two-way)`
  4. `Check Cloud Quota (rclone about)`
  5. `Local Storage & SD Card Access (Android Diagnostics)`
  6. `rclone Version & Config Paths Info`
  7. `Reset Global Settings to Default...` (`POST /api/config/reset`, keeping `Profiles/` & `SMTP` checked by default)
- **Visual Color Coding (Cyan Distinction):**
  - Dark theme: `--rc-accent: #22d3ee`, `--rc-bg: rgba(6, 182, 212, 0.10)`, `--rc-bd: rgba(34, 211, 238, 0.42)`
  - Light theme: `--rc-accent: #0891b2`, `--rc-bg: rgba(8, 145, 178, 0.08)`, `--rc-bd: rgba(8, 145, 178, 0.45)`
  - Any non-FFS addition inside shared dialogs (rclone Delete Safety Threshold, Modify Window, More Clouds selector, Google Drive OAuth credentials popup, Own SMTP Server settings) MUST be wrapped in `.rclone-ext` with a compact `.rc-tag` badge (`rclone` or `SMTP`).
- **Cloud Setup (`☁`) Integration:** Clicking ANY `☁` button (Folder Pairs, F8 Versioning, F8 Log Folder, Options Default Log Folder) MUST open the 1:1 `Access Online Storage` dialog showing `Google Drive`, `SFTP`, `FTP`, AND `More Clouds` (all `rclone config providers`) directly inside that same window.
  - **`Google Drive` Dual Availability (CRITICAL):** `Google Drive` (`drive`) MUST appear in **BOTH** the native `Google Drive` tab AND the `More Clouds` provider/remotes list (listed first in `More Clouds`). Clicking `Add connection` on `Google Drive` in EITHER tab opens the shared `openGoogleDriveAddDialog()` popup accepting `Account name`, optional `client_id`, optional `client_secret` (with `Show client secret` toggle), `scope`, and collapsible `root_folder_id` / `service_account_file`. Existing Google Drive remotes support `Edit` (omitting blank secrets to preserve existing) and `Reconnect` (`openOAuthWaitModal`) via right-click / double-click / compact row `⋮` button (native button bar stays pure!). `More Clouds` also provides `Edit` / `Reconnect` and `Show secret` toggles on password/secret inputs. Keep the `userPickedTab` async loading guard so switching to `More Clouds` while `rclone config providers` loads never kicks the user back to `Google Drive`.
- **STRICT Native Tab Purity (Zero Clutter Rule):** Inside any native FreeFileSync screen or tab (`Google Drive`, `SFTP`, `FTP`, `F6`, `F7`, `F8`, `Options`), NEVER invent extra management buttons (`Edit`, `Test Connection`, `Check Quota`, `Reconnect`, `Refresh`, etc.) or leave status banners (`Waiting for authorization...`) permanently visible. Native tabs MUST contain ONLY FreeFileSync's native controls (with Donation locks removed). Any multi-cloud / `rclone`-only UI MUST stay strictly isolated inside its own dedicated tab (`More Clouds`) or the top `Rclone` menu and MUST remain completely hidden when native tabs are active.

## 6. Platform, Security & Mobile Viewport Rules
- **Security:** Bind strictly to `127.0.0.1` and require per-session `X-PFS-Token` header on all `/api/*` endpoints.
- **Windows PC `Browse`:** Launch real native Windows `FolderBrowserDialog` via PowerShell STA (`src/afs/native.mjs`).
- **Android (Termux) `Browse`:** Open clean built-in folder browser with root switcher (`Internal Storage`, `SD Card`, `Termux Home`).
- **Android Portrait & Landscape Viewport Fix:** Sync `.app` height dynamically to `window.visualViewport.height` (`--app-h`) on `resize` and `orientationchange` so there is ZERO bottom black space and ZERO footer clipping.
- **Browser Auto-Open:** On Windows prefer Chrome/Edge `--app=<url>` desktop window mode (fallback to `cmd.exe /d /s /c start "" <url>` and `rundll32.exe`); on Termux use `termux-open-url`.


## 7. Mandatory Backend & UI Source-Verification Gate (ZERO Guessing)
NEVER implement or modify backend sync logic or UI components from memory. Because upstream C++ files are large (`gui_generated.cpp` ~296 KB, `main_dlg.cpp` ~296 KB, `synchronization.cpp` ~145 KB), you MUST read the exact upstream C++ blocks in `ACTIVE_REF/FreeFileSync/Source/` BEFORE coding:

### A. Backend C++ Logic & `rclone` Translation Rules (MANDATORY)
Always verify exact behavior against `ACTIVE_REF/FreeFileSync/Source/base/`:
1. **Direction & Conflict Resolution (`base/algorithm.cpp`, `base/structures.cpp`):**
   - `FILE_DIFFERENT_CONTENT` (from `File content` or `File size` comparison) MUST apply `dirs_.leftNewer` whenever `dirs_.leftNewer == dirs_.rightNewer` (e.g., `Mirror` -> `OVERWRITE_RIGHT`), and ONLY become `UNRESOLVED_CONFLICT` when directions differ.
   - `changedSinceBaseline()` MUST respect `globalCfg.fileTimeTolerance` and `cmpCfg.ignoreTimeShiftMinutes` (never hardcode `2000 ms`).
2. **File Copy, Timestamp Preservation & Fail-Safe Copy (`base/synchronization.cpp`):**
   - Local file copies MUST preserve source `mtime`/`atime` (`fs.utimesSync`), otherwise the next `File time and size` comparison will falsely detect copied files as newer.
   - When `globalCfg.failSafeFileCopy` is enabled, local copies MUST write to a temporary `.ffs_tmp` file in the destination folder and atomically rename (`fs.renameSync`) on completion (cleaning up `.ffs_tmp` on failure).
   - Every targeted `rcloneCopyTo` / `rcloneMoveTo` call MUST forward `mainCfg.rcloneExtraArgs` and `--modify-window <rcloneModifyWindowSec>s` (when configured).
3. **Safe Deletion, Versioning & Baseline Integrity (`base/synchronization.cpp`, `base/versioning.cpp`):**
   - In `Versioning` mode, NEVER call `rcloneRmdir(..., { purge: true })` on folders — move files to versioning deepest-first and only remove empty directories (`purge: false`).
   - `.lst` baseline updates after sync MUST preserve the previous baseline entry for any row that was **unselected (`!r.selected`)**, **excluded (`r.excluded`)**, **unresolved conflict**, or **failed during sync** — NEVER mark unexecuted rows as synced or deleted.
4. **Filter, Defaults & Compare Parity (`base/path_filter.cpp`, `base/comparison.cpp`):**
   - Verify include/exclude, soft time/size filters, and symlink rules match upstream semantics across both JS scan and `rclone` CLI filter args (`*/` leading-wildcard patterns must match both root and nested depths).
   - Keep `*.ffs_gui` and `*.ffs_batch` **synced normally** (NOT in `DEFAULT_GLOBAL_EXCLUDES` or `HARD_EXCLUDED_PATTERNS`). Keep `*.ffs_db`, `*.ffs_lock`, and `*.ffs_tmp` hard-excluded (note: upstream `algorithm.cpp` schedules orphaned `*.ffs_tmp` files/dirs for permanent deletion).
   - Keep safe default concurrency (`rcloneTransfers = 1`, `rcloneCheckers = 1`) and upstream default notification tones (`''`, `'bell.wav'`, `'remind.wav'`).

### B. UI C++ Class, Handler & Icon Verification Rules (MANDATORY)
1. **Exact C++ Class & Handler Map (MUST read exact blocks before coding):**
   - **Main Window:** `MainDialogGenerated` & `FolderPairPanelGenerated` (`gui_generated.h/.cpp`), `MainDialog` (`main_dlg.cpp`), `folder_selector.cpp`, `file_grid.cpp`, `cfg_grid.cpp`, `tree_grid.cpp`.
   - **All Main Window Context / Split (`▸`) Menus (`main_dlg.cpp`):** MUST read exact entries in `onCompSettingsContext`, `onGlobalFilterContext`, `onSyncSettingsContext`, `onViewFilterContext`, `onViewTypeContextMouse`, `onCfgGridContext`, `onTreeGridContext`, `onGridContextRim`.
   - **Access Online Storage (`☁`):** `CloudSetupDlgGenerated` & `AbstractFolderPickerGenerated` (`gui_generated.h/.cpp`, `small_dlgs.cpp`, `abstract_folder_picker.cpp`).
   - **F6 / F7 / F8 Settings:** `ConfigDlgGenerated` (`gui_generated.h/.cpp`, `sync_cfg.cpp`).
   - **Options / Progress / Log:** `OptionsDlgGenerated`, `CompareProgressDlgGenerated`, `SyncProgressPanelGenerated`, `LogPanelGenerated` (`gui_generated.h/.cpp`, `small_dlgs.cpp`, `progress_indicator.cpp`, `log_panel.cpp`).
2. **Strict `Icons.zip` Verification Rule (NO Guessed Icon Names):**
   - Extract exact icon names from `loadImage("...")` in C++ (e.g., `folder_selector.cpp` uses `cloud_small` -> `cloud_small.png`).
   - Before finishing any UI task, run a Node check verifying every `/resources/icons/<name>.png` referenced in `src/ui/` exists in `resources/Icons.zip` (zero unintended fallback SVGs).
3. **Two-Layer Discipline (Native Base First, Extensions On Top):**
   - Build the native FreeFileSync 1:1 layer first without inventing extra toolbars, permanent Cancel buttons, extra grid headers, or custom menu text.
   - Layer PearlFileSync extensions (`Rclone` top menu, `.rclone-ext` / `.rc-tag` controls, Own SMTP Server, unlocked parallel ops) cleanly on top.

### C. Mandatory Double-Check Self-Audit Before Reporting Done
- Re-audit every modified backend & UI file against the exact C++ references above, fix any mismatch immediately, verify `node --check` + zero browser console errors, and finish with a concise **Source-Verified Audit Checklist** citing the exact C++ files/classes/handlers verified.

## 8. Protected Extension Boundary & Upstream Upgrade Safety Matrix
All standalone custom files listed in Section 8A and all `[PFS-EXT]` custom extensions covered by Sections 8B and 8D (cyan `Rclone` menu/tab, `More Clouds`, `Own SMTP`, human-readable size UX, Android viewport fix, etc.) are original work authored by **Muthu Arivazhagan** (`https://github.com/Muthu-AMMEW`, `GPL-3.0-or-later`). Preserve both the attribution headers/notes and the custom behaviors intact across any future project rename or upstream FreeFileSync merge.

When a newer FreeFileSync version arrives in `reference/FreeFileSync_<NEW>_Source/`, use this matrix as the **hard protection contract** so NO `PearlFileSync` customization is ever deleted or overwritten during diff/merge.

### A. Strictly Protected PFS-Only Files (DO NOT DELETE / DO NOT OVERWRITE)
| File | Purpose |
| --- | --- |
| `src/afs/rclone.mjs` | Multi-process `rclone` runner, instant Cancel (`taskkill /T /F` / `SIGTERM`), `lsjson`, `about`, `cat`, `bisync` |
| `src/afs/cloud_auth.mjs` | Dynamic `rclone config providers` discovery, OAuth tracking (`getAuthStatus` / `cancelAuth`), secret redaction, account CRUD |
| `src/afs/native.mjs` | Windows STA `FolderBrowserDialog`, Recycle Bin, Android Internal/SD Card roots & Termux browser |
| `src/base/smtp_client.mjs` | Zero-dependency `node:net`/`node:tls` SMTP sender + Test Email check |
| `src/ui/js/extensions_rclone.js` | Cyan `Rclone` menu popups: Transfer/Safety Settings, Cloud Quota, Storage Diagnostics, rclone Info, Reset Global Settings |
| `src/ui/js/extensions_smtp.js` | Isolated Own SMTP Server popup modal |
| `src/ui/styles/extensions.css` | All cyan `--rc-*`, `.rclone-ext`, `.rc-tag`, `.gd-cred-*`, and `.ext-*` styles |
| `scripts/build.mjs` | Portable `dist/Pearl File Sync/` builder + `PearlFileSync.bat` & `install-termux-shortcut.sh` |

### B. Hybrid Native + Marked `[PFS-EXT]` Hook Files (Merge ONLY Outside Markers)
Every inline custom block in native files is wrapped in `[PFS-EXT:START <name>]` ... `[PFS-EXT:END <name>]` (or carries `[PFS-EXT:BOUNDARY]`):

| File | Protected Marker / Hook(s) |
| --- | --- |
| `src/ui/index.html` | `extensions-css`, `rclone-top-menu` (all 7 cyan menu items) |
| `src/ui/js/main_dlg.js` | `ext-imports`, `env-setup-check` (startup missing-dependency Environment Setup Helper), `rclone-menu-actions`, `rclone-resync`, `global-reset-handler`, `rclone-parallel-sync` |
| `src/ui/js/cloud_setup.js` | `gdrive-credentials-popup` (`openGoogleDriveAddDialog`), `gdrive-row-actions` (compact `⋮` / right-click / dblclick Edit & Reconnect), `oauth-wait-popup`, `more-clouds-tab`, `more-clouds-pane`, `more-clouds-handlers` (incl. Google Drive in BOTH tabs, Edit/Reconnect, `Show secret`, `userPickedTab` race guard) |
| `src/ui/styles/modals.css` | `more-clouds-css`, `more-clouds-panel-css`, `oauth-log-css`, `more-clouds-mobile-css` |
| `src/ui/js/shared.js` | `cloud-spec-helper` (`isCloudSpec`), `mobile-viewport-fix` (`syncViewportHeight` / `--app-h`) + `X-PFS-Token` API client |
| `src/ui/js/file_grid.js` | `human-size-display` (`KB`/`MB`/`GB` display in Size column, numeric sorting kept), `grid-tooltip-and-tap` (exact bytes/path/date hover tooltip, center diff/action descriptions, & mobile single-tap Size details popup) |
| `src/ui/styles/layout.css` | `mobile-portrait-vertical-size` (stack Size vertically underneath filenames on mobile portrait `<= 720px`, hidden on folders, side Size column hidden on portrait) |
| `src/ui/js/folder_selector.js` | `[PFS-EXT:BOUNDARY]` Windows native picker, Android Termux Local Folder Browser, `☁` hook |
| `src/ui/js/options_dlg.js` | `[PFS-EXT:BOUNDARY]` Pure native; NO inline SMTP/rclone controls |
| `src/ui/js/sync_cfg.js` | `[PFS-EXT:BOUNDARY]` Unlocked parallel ops (1–32) & email notify; NO inline SMTP/rclone extras |
| `src/config.mjs` | `rclone-config-keys`, `smtp-config`, `IS_TERMUX` `externalApps`, `sanitizeDirectionCfg`, `DEFAULT_GLOBAL_EXCLUDES` (7 rules, NO `*.ffs_gui`/`*.ffs_batch`) |
| `src/application.mjs` | `api-config-reset`, `api-rclone-resync`, `api-cloud-routes` (incl. `POST /api/cloud/auth-cancel`), `api-smtp-test`, `REPLACE_WHOLE_KEYS`, `DELETE /api/compare/last`, profile `lastSyncTime`/`lastSyncResult` tracking, `127.0.0.1` + `X-PFS-Token` |

### C. Mandatory Pre-Merge & Post-Merge Upgrade Checklist
1. **Check marker balance BEFORE and AFTER merging:** verify every `[PFS-EXT:START <name>]` under `src/` has a matching `[PFS-EXT:END <name>]` (0 orphaned/deleted markers).
2. **Never copy `reference/` files into `dist/`**; never modify anything inside `reference/`.
3. **Syntax check:** `node --check` on every `.js` and `.mjs` file under `src/`.
4. **Icon check:** verify every `/resources/icons/*.png` referenced in `src/ui/` exists in `resources/Icons.zip` (exact case-sensitive match).
5. **Functional smoke checks (in `os.tmpdir()` sandbox, NEVER touching real user `config.json`/`Profiles/`/`State/`/`rclone.conf`):**
   - `New` → `F7 Filter` loads `defaultFilter` cleanly; `*.ffs_gui` & `*.ffs_batch` sync; `*.ffs_db`, `*.ffs_lock`, `*.ffs_tmp` hard-excluded.
   - `Access Online Storage (☁)`: native `Google Drive` tab stays clean when idle, `Add connection` opens `openGoogleDriveAddDialog()` (`client_id`/`client_secret`/`scope`), `More Clouds` lists `Google Drive` first + stays selected during async load (`userPickedTab`).
   - Cyan top `Rclone` menu has all 7 items; `Reset Global Settings` keeps `Profiles/` & `SMTP` checked by default.
   - Android Portrait (`390×844`) & Landscape viewport (`--app-h`) show zero overflow and zero console errors.
   - `node scripts/build.mjs` succeeds cleanly without `reference/`, `Gtk3Styles*.css`, or `cacert.pem`.

### D. Locked Custom UI/UX Behaviors (NEVER Revert During Upstream Upgrades)
When merging a newer FreeFileSync source version from `reference/`, **DO NOT** revert the following `PearlFileSync` custom behaviors back to FreeFileSync's original raw-bytes or desktop-only logic — always preserve them intact inside their `[PFS-EXT]` markers:
1. **Human-Readable Size Column + Exact Bytes Tooltip (`human-size-display`, `grid-tooltip-and-tap` in `src/ui/js/file_grid.js`):** Always show compact `KB` / `MB` / `GB` / `TB` / `B` in the Size column on both Desktop and Mobile while keeping numeric sorting in exact bytes and showing exact byte counts inside hover tooltips (`Size: 44.2 KB (45,267 bytes)`).
2. **Mobile Portrait Vertical Size Stack (`mobile-portrait-vertical-size` in `src/ui/styles/layout.css` & `file_grid.js`):** On narrow mobile portrait viewports (`<= 720px`), always hide the side `.hdr-size` / `.g-size` column and display `.g-mobile-size` vertically underneath filenames (omitted on folder rows so zero empty lines appear). Desktop layout (`> 720px`) stays 1:1 unchanged.
3. **Mobile Single-Tap Size Details Popup (`grid-tooltip-and-tap` in `src/ui/js/file_grid.js`):** Keep single-tap on `.g-mobile-size` / mobile `.g-size` opening the compact item details popup (full path, exact bytes size, modified date & time, difference, action) so it never collides with long-press row context menus.

## 9. Living Handoff & Status Rule (`docs/PROJECT_HANDOFF.md`)
- Always keep [`docs/PROJECT_HANDOFF.md`](docs/PROJECT_HANDOFF.md) up to date **in the same task/turn** whenever a milestone finishes, an engineering rule or architectural decision changes, a known limitation/optimization is noted, or the pending testing/feature checklist changes — so any new AI session or human contributor opening this repo immediately understands the full current state without relying on chat history.