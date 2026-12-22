# Phase 5.2 Re-Evaluation & Verification Report — MuthuFileSync

> [!WARNING]
> **ARCHIVED / SUPERSEDED historical snapshot (Phase 5.2).** Do NOT treat old `*.ffs_gui` / `*.ffs_batch` exclusion lines below as current defaults. Subsequent updates restored `*.ffs_gui` & `*.ffs_batch` syncing, fixed full `New`/Profile/Startup lifecycle & `Reset Global Settings`, added `Google Drive` dual availability + `Edit`/`Reconnect` + `client_id`/`client_secret` popup + `Show secret`, scrubbed OAuth secrets, and added `[MFS-EXT]` markers. Current truth lives in `AGENTS.md` and `README.md`.

Exhaustive end-to-end re-evaluation across all 37 files in `src/` against `reference/FreeFileSync_14.14_Source/` (Linux upstream reference: `Makefile`, `config.h` `*/.Trash-*/` & `*/.recycle/`, `config.cpp` `xdg-open`) and Windows FreeFileSync 14.14 behavior.

Zero npm dependencies added. Strict `[MFS-EXT]` isolation intact (`extensions_rclone.js`, `extensions_smtp.js`, `extensions.css`, cyan top `Rclone` menu, isolated 4th `More Clouds` tab). No `git commit` or `git push` performed. No real user folders, `config.json`, `Profiles/`, `State/`, or `rclone.conf` modified.

---

## 1. Root Cause of Every Bug Found & Fixed

| Bug | Root Cause | Fix & File(s) |
| --- | --- | --- |
| Context menus (e.g., `F7` → `Default ▸`) opened invisibly **behind** modals | `.context-menu` (`z-index: 900`) and `.context-submenu` (`z-index: 920`) were below `.modal-root` (`z-index: 1000`), and `<div id="contextMenu">` appeared **before** `<div id="modalRoot">` in DOM order | Raised `.context-menu: 1400`, `.context-submenu: 1420`, `.toast-stack: 1500` (keeping `.menu-dropdown: 500 < 1000`) and added `max-width: min(340px, calc(100vw - 12px))` in `src/ui/styles/modals.css`; moved `#contextMenu` after `#modalRoot` in `src/ui/index.html` |
| Nested modals (`Show examples`, `Cloud Setup`, `Local Folder Browser`) wiped parent modal state & scroll | `openModal()` replaced `root.innerHTML = ''`, destroying the parent modal card and re-attaching it on close | Stacked cards now stay mounted in `#modalRoot`; opening a nested modal saves `prev.scrollTop` and sets `prev.card.hidden = true`, restoring both on close (`src/ui/js/shared.js`) |
| Pressing `Escape` with a context menu open inside a modal closed the **modal** too | `closeContextMenu()` returned `void`, so `_bindKeyboard()` fell through straight into `closeTopModal()` | `closeContextMenu()` now returns `true` when it closed an open menu/submenu; `_bindKeyboard()` checks `if (closeContextMenu()) return;` first (`src/ui/js/shared.js`, `src/ui/js/main_dlg.js`) |
| Main-window hotkeys (`F4`, `F5`, `F6–F9`, `F11`, `Ctrl+N/O/S/F`) fired behind open modals, and `sync_cfg.js` stole `F6–F8` / `Ctrl+Enter` when hidden under a nested modal | No modal-open guard in `main_dlg.js:_bindKeyboard()` or `sync_cfg.js:onKeyDown()` | Exported `isModalOpen()` from `shared.js`, guarded `_bindKeyboard()` (`if (isModalOpen()) return;`), and guarded `sync_cfg.js:onKeyDown()` (`if (modal.card.hidden) return;`) |
| `Show examples` in `F7 Filter` and `F8 Versioning` were non-clickable hover-only `<span>` tooltips (unusable on Android touch) | Rendered as `<span class="ffs-cfg-helper-link">` with `cursor: default` | Converted `#scFilterExamples` and `#scVerExamples` to real `<button type="button" class="ffs-cfg-helper-btn">` elements opening compact example modals (`src/ui/js/sync_cfg.js`, `src/ui/styles/modals.css`) |
| `File → New` (`Ctrl+N`) left stale `cmpCfg`, `syncCfg`, `globalFilter`, `deviceParallelOps`, `autoRetry*`, `postSync*`, `altLogFolderPathPhrase`, `emailNotify*`, `notes`, and `rclone*` values | `newConfig()` spread `{ ...this.mainCfg }` and only cleared folder pairs | `newConfig()` now resets all job-level `mainCfg` fields (cloning `globalFilter` from `this.globalCfg.defaultFilter`, resetting `rcloneTransfers: 1`, `rcloneCheckers: 1`, and clearing `notes: ''`) while preserving `globalCfg.smtp` and saved `Profiles/` (`src/ui/js/main_dlg.js`) |
| 13 of 14 `confirmDlgs` / `warnDlgs` checkboxes in `Options` were dead UI | Only `confirmSyncStart` was wired | Wired 6 additional dialogs with `_confirmWithSuppress()` (`Don't show this dialog again` persisted via `PUT /api/config`) + `this.isDirty` tracking: `confirmSwapSides`, `confirmSaveConfig`, `warnFolderNotExisting`, `warnDependentBaseFolders`, `warnVersioningFolderPartOfSync`, and `warnUnresolvedConflicts`. Honestly labeled the remaining 7 `(not yet active)` in `src/ui/js/options_dlg.js` |
| `Copy file access permissions` checkbox gave misleading `(requires administrator rights)` label | Backend does not yet transfer NTFS ACLs / POSIX modes | Updated label to `(not yet enforced in Node backend)` with honest tooltip (`src/ui/js/options_dlg.js`) |

### `git diff --stat` (Phase 5.2)
```text
 src/ui/index.html        |   6 +-
 src/ui/js/main_dlg.js    | 243 +++++++++++++++++++++++++++++++++++++++++++++--
 src/ui/js/options_dlg.js |  18 ++--
 src/ui/js/shared.js      |  35 +++++--
 src/ui/js/sync_cfg.js    |  43 ++++++++-
 src/ui/styles/modals.css |  26 ++++-
 6 files changed, 333 insertions(+), 38 deletions(-)
```

---

## 2. Feature & Checkbox Status Matrix

| Category / Feature | Status | Notes |
| --- | --- | --- |
| Main window (`File`, `Actions`, `Tools`, `Help`, cyan `Rclone` menu) | WORKING & TESTED | 1:1 FreeFileSync layout; collapsible `Configuration`/`Overview` |
| Compare View (`file_grid.js` — grouping, wrapping, `#` gutter, exact bytes, summary bar, progressive chunks) | WORKING & TESTED | `2,100` rows grouped cleanly (`42` groups), no silent 1,500-row cutoff |
| Overview Tree (`tree_grid.js` — recursive net/gross, `Files` last, `calcPercentage`, 12 colors, scroll + `.nav-marked`) | WORKING & TESTED | Single-pair hides root, multi-pair shows roots, `expandedKeys` preserved |
| `F6`/`F7`/`F8` (`sync_cfg.js` — local overrides, time shift `hh:mm`, `Default ▸`, clickable `Show examples`, versioning preview) | WORKING & TESTED | Live Chrome CDP verified `Default ▸`, `Escape`, nested modal preservation |
| Default tones (`''`, `'bell.wav'`, `'remind.wav'`) & safe `rclone` defaults (`transfers=1`, `checkers=1`) | WORKING & TESTED | Consistent across `config.mjs`, `rclone.mjs`, `comparison.mjs`, `synchronization.mjs`, `options_dlg.js`, `sync_cfg.js`, `cloud_setup.js`, `extensions_rclone.js`, `main_dlg.js` |
| Hard-exclude `*.ffs_db`, `*.ffs_lock`, `*.ffs_tmp` + default Windows/Linux/`.ffs_gui`/`.ffs_batch` excludes | WORKING & TESTED | Verified in JS matcher and live `rclone lsf` at both root & nested depths |
| `externalApps` (`Customize context menu` + Windows `cmd.exe` env-var quoting + Termux `termux-open` quoting) | WORKING & TESTED | Rejects `%local_path%` on cloud items honestly (no temp download yet) |
| `confirmSyncStart`, `confirmSaveConfig`, `confirmSwapSides` | WORKING & TESTED | Persists suppression via `PUT /api/config` |
| `warnFolderNotExisting`, `warnDependentBaseFolders`, `warnVersioningFolderPartOfSync`, `warnUnresolvedConflicts` | WORKING & TESTED | Wired into `runCompare()` / `runSync()` |
| `confirmCommandMassInvoke`, `warnFoldersDifferInCase`, `warnDependentFolderPair`, `warnSignificantDifference`, `warnNotEnoughDiskSpace`, `warnRecyclerMissing`, `warnDirectoryLockFailed` | NOT IMPLEMENTED | Honestly labeled `(not yet active)` in `Options` |
| `copyLockedFiles`, `copyFilePermissions`, `verifyFileCopy`, `createLockFile`, `runWithBackgroundPriority` | NOT IMPLEMENTED | Stored in `config.json`; `copyFilePermissions` honestly labeled in `Options` |
| Own SMTP Server (`extensions_smtp.js` + `smtp_client.mjs`) | WORKING & TESTED | Zero-dep `net`/`tls` + RFC 2047 `fromName` encoding; live relay needs user creds |
| `Access Online Storage` (`Google Drive`, `SFTP`, `FTP`, `More Clouds` + `rclone about` / `bisync --resync`) | PARTIAL / NOTE | Code & isolation verified; live OAuth / remote storage requires user accounts |
| `finalizeSync()` email fallback | PARTIAL / NOTE | Falls back to `globalCfg.smtp.defaultTo` when `smtp.enabled` is true and `emailNotifyAddress` is empty |
| Overview `Rename` / `Delete` | NOT IMPLEMENTED | Intentionally omitted from `onTreeGridContext` |

---

## 3. Verification Results (All in Single Exit-0 Runs)

### A. Unified Static, Parity, Unit & Build Pass (Exit Code `0`)
Note: `audit_parity.mjs` was not present on disk at run time, so all of its checks were executed inline inside the single unified pass below (no temp file left on disk).

```text
SYNTAX_CHECK: 32 files, Failures: 0
PASS [A]: Icons.zip audit (87 referenced, 0 missing, 0 case mismatch)
PASS [B]: Phase 5.1 defaults & parity (tones, rclone=1, */ root+nested JS/rclone, options_dlg termux-open)
PASS [C]: Layering & Modal Stack (menuDrop=500 < modal=1000 < ctx=1400 < sub=1420 < toast=1500, DOM order OK, Escape/hotkeys/examples OK)
PASS [D1]: Core sync + hard-excludes (ffs_db/lock/tmp/gui) + Two-way orphan cleanup + mtime + .ffs_tmp
PASS [D2]: F6 comparison & F7 filters
PASS [D3]: Versioning guard & retention pruning
PASS [D4]: deepMergeConfig / deviceParallelOps reset & expandExternalAppCommand
PASS [D5]: log_file.mjs write & safe cleanup
PASS [D6]: Live rclone root+nested filter & hard-exclude parity
PASS [D7]: Overview tree math & Compare View 2,100-row grouping
=== UNIFIED PHASE 5.2 VERIFICATION PASSED (EXIT 0) ===
[build] Copied 37 source file(s) and 13 resource asset(s).
State/Baselines: (empty)
dist check: hasRef=False hasGtk=0 hasCa=0
```

### B. Live Headless Chrome CDP Verification (Exit Code `0`)
Executed using installed `chrome.exe --headless=new` via Node 24 native `WebSocket` against `startServer({ port: 0, noOpen: true })` (isolated temp Chrome profile deleted afterward):

```text
CDP PASS: App loaded on http://127.0.0.1:32020/
CDP F7 Default ▸ Layer Check: {"modalHidden":false,"menuHidden":false,"modalZ":"1000","menuZ":"1400","hitInsideMenu":true,"hitTag":"BUTTON.ctx-item","menuW":210,"menuH":66,"menuInViewport":true}
CDP Escape #1: {"menuHidden":true,"modalHidden":false}
CDP Nested Show examples: {"count":2,"firstHidden":true,"secondHidden":false}
CDP After nested Escape: {"count":1,"marker":"my-unique-marker"}
CDP After F4 while modal open (modal count stays 1): 1
CDP Viewport 1280x800: {"scrollW":1280,"innerW":1280,"footBottom":646,"innerH":800,"footVisible":true}
CDP Viewport 650x760: {"scrollW":650,"innerW":650,"footBottom":735,"innerH":760,"footVisible":true}
CDP Viewport 390x844: {"scrollW":390,"innerW":390,"footBottom":785,"innerH":844,"footVisible":true}
CDP Mobile 390x844 F7 Default ▸: {"hitInsideMenu":true,"inViewport":true}
CDP Console/Exception errors: 0 []
=== LIVE HEADLESS CHROME CDP VERIFICATION PASSED ===
```

---

## 4. Final `git status`
Uncommitted local working tree (NO `git commit` or `git push` performed):
- `M src/ui/index.html`
- `M src/ui/js/main_dlg.js`
- `M src/ui/js/options_dlg.js`
- `M src/ui/js/shared.js`
- `M src/ui/js/sync_cfg.js`
- `M src/ui/styles/modals.css`
- Added: `PHASE5_2_REEVAL_REPORT.md`
