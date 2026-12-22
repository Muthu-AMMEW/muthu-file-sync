# Phase 5 Audit Report — MuthuFileSync (FreeFileSync 14.14 1:1 Port)

> [!WARNING]
> **ARCHIVED / SUPERSEDED historical snapshot (Phase 5).** Do NOT treat this file as current rules or defaults. Current engineering rules, upgrade safety markers, and defaults live in `AGENTS.md` and `README.md`.

Completed strict source-verified **Compare View**, **Overview Tree**, **UI/UX parity**, and **repo-wide bug audit** against `reference/FreeFileSync_14.14_Source/FreeFileSync/Source/ui/` (`file_grid.cpp`, `tree_grid.h`, `tree_grid_attr.h`, `tree_grid.cpp`, `main_dlg.cpp`) with zero npm dependencies and strict `[MFS-EXT]` isolation intact.

No `git commit` or `git push` was performed. No real user folders, `config.json`, `Profiles/`, `State/`, or `rclone.conf` were modified.

---

## 1. Bugs Found & Fixed (Grouped by File)

### Compare View (`src/ui/js/file_grid.js`, `src/ui/index.html`, `src/ui/styles/layout.css`)
- **Flat repeating paths replaced with hierarchical folder grouping (`buildGroupedDisplayList`):** When sorted by `name` with `Relative path` (default) or `Full path`, rows group under folder header rows (`parent/\` + folder SVG + bold group name) and child rows show only the short leaf filename indented cleanly. Header right-click exposes `ItemPathFormat` toggles (`Relative path`, `Item name`, `Full path`), `Date`, and `Wrap long names` (ON by default).
- **Fixed `22px` height & ellipsis clipping removed:** `.grid-row`, `.grid-group-row`, `.g-path`, `.g-date`, `.g-size`, `.g-c-chk`, `.g-c-diff`, `.g-c-act` now use `min-height: 22px; height: auto; align-items: stretch;` with `white-space: normal; overflow-wrap: anywhere; word-break: break-word;` so wrapped long names stretch Left, Center, and Right panes identically. Added `.no-wrap` compact single-line mode (including `overflow: hidden;` fix on `.no-wrap .g-path`).
- **Row number gutter & exact bytes:** Added aligned `#` row number gutter (`.hdr-rownum`, `.rail-rownum`, `.g-rownum`). File sizes display exact thousands-separated byte counts (`42,033`) with human-readable tooltip (`formatBytes`), and symlinks show `<Symlink>`.
- **Silent `MAX_RENDER_ROWS = 1500` cutoff removed:** Replaced with progressive chunk rendering (`CHUNK_SIZE = 400`, auto-loading near scroll bottom + explicit `Show more` button) so all compared items remain reachable. `navigateToRows()` automatically loads chunks up to the target row before scrolling.
- **Grid Summary Bar wired:** Added `#gridSummaryBar` (`#gridSummaryLeft` = `X directories | Y files (Z total)`, `#gridSummaryRight` = `Showing A of B items` + search match count).
- **Generic icons:** Replaced nonexistent `folder.png` / `file.png` needs with crisp inline SVGs (`SVG_FOLDER`, `SVG_FILE`, `SVG_LINK`).
- **Sort arrows:** Switched header sort indicators to official `sort_ascending.png` / `sort_descending.png`.
- **Navigation Marker:** Added `.nav-marked` highlight stripe (distinct legible contrast in both Light and Dark themes) for Overview row navigation.

### Overview Panel (`src/ui/js/tree_grid.js`, `src/ui/index.html`, `src/ui/styles/layout.css`, `src/config.mjs`)
- **Flat 1-level list & fake `"All"` row replaced with recursive `TreeView`:**
  - Single non-empty folder pair hides `RootNode` wrapper and shows top-level children at `level = 0` (`tree_grid.cpp:333-336`).
  - Multiple non-empty pairs render `RootNode` wrappers with `root_folder.png` and left/right display path tooltips (`tree_grid.cpp:338-358`, `726-736`).
  - Uses file-browser byte semantics: `Math.max(left?.size || 0, right?.size || 0)` (symlinks count in `itemCountNet` with `0` bytes).
  - Tracks `bytesNet`/`itemCountNet` vs recursive `bytesGross`/`itemCountGross` (including included subfolder rows).
  - Inserts `"Files"` leaf (`FilesNode`) only when a container has both visible subfolders and `itemCountNet > 0` (`compressNode()` hides redundant `"Files"` row when there are no subfolders).
  - Preserves `expandedKeys` (`${pairIndex}:${relPath}`) across filter toggles, direction changes, and re-sorts.
- **Exact `calcPercentage()` & 12-color cycle:** Ported largest-remainder error-minimizing algorithm (`tree_grid.cpp:137-172`) so sibling bars sum to `100%` (or `0%` when empty). Rendered 60px bordered `.ov-pct-box` (`#f8f8f8` / `#c6c6c6` in light mode; legible dark contrast with dark text-shadow in dark mode) and exact 12-color `LEVEL_COLORS[level % 12]` (`tree_grid.cpp:665-684`).
- **Expand/collapse glyphs & keyboard navigation:** Uses `node_expanded.png` / `node_reduced.png` with `_hover` swap, `16px` per-level indent, double-click expand/collapse, and keyboard (`ArrowUp`/`ArrowDown`, `ArrowLeft`/`-`, `ArrowRight`/`+`, `Space`, `Enter`).
- **Columns, sorting & persistence:** Renamed Overview header `"Bytes"` → **`"Size"`**. Default sort is `bytes` (`Size`) descending; `Folder` natural asc default keeps **`Files` node always last** regardless of asc/desc (`tree_grid.cpp:181-185`). Added header right-click menu (`Percentage`, locked `Folder`, `Items`, `Size`, separator, `Default` with `reset_sicon.png`) persisting `showPercentBar`, `showItemsCol`, `showSizeCol`, `lastSortColumn`, and `lastSortAscending` in `globalCfg.mainDlg.overview` via `PUT /api/config` (added `showItemsCol` and `showSizeCol` defaults in `src/config.mjs`).
- **Horizontal scrolling fix:** Overrode `.ffs-table td` `max-width: 160px` cutoff on `.overview-table td` so deeply nested names scroll horizontally cleanly.
- **Click = scroll & highlight (no filtering):** Clicking an Overview row scrolls `#fileGridScroll` (with 1-row top margin) and marks matching rows with `.nav-marked` without hiding other rows (`main_dlg.cpp:2526-2584`).
- **Row right-click menu (`onTreeGridContext`):** Added `Set direction: -> / - / <-`, `Include via filter:` / `Exclude via filter:` submenus (`*.ext`, `*/name/`, `/relPath/`), `Exclude/Include temporarily (Space)`, and `Synchronize selection (Enter)`. Omitted unimplemented Rename/Delete items.

### Shared Helpers, Main Controller & Responsive CSS (`src/ui/js/shared.js`, `src/ui/js/main_dlg.js`, `src/ui/styles/layout.css`, `src/ui/styles/modals.css`)
- **`shared.js`:**
  - Added `formatNumber()` for thousands-separated integers.
  - Upgraded `openContextMenu()` with `checkbox`/`checked`, disabled state styling, viewport height scrolling, and viewport-clamped cascading `submenu` support.
  - Guarded top-level `document.querySelector('meta[name="mfs-token"]')` with `typeof document !== 'undefined'` so pure helpers in `file_grid.js`/`tree_grid.js` can be imported directly in Node.js tests.
- **`main_dlg.js`:**
  - Wired `TreeGrid` & `FileGrid` callbacks (live Overview rebuild on Compare, `Select view` toggle, `F11` mode switch, row checkbox toggle, and manual direction override).
  - Loaded/persisted `globalCfg.mainDlg.overview` preferences.
  - Added missing `Ctrl+O` shortcut in `_bindKeyboard()` and updated `openHelpModal()` (`F11`, `Ctrl+O`).
  - Updated `this.globalCfg.mainDlg` in memory after `Save as default` in `btnViewFilterContext`.
  - Wired `addRawFilterPhrase()` so Overview filter rules (`*/name/`, `*.ext`) are not mangled with a leading `/`.
- **`layout.css`:**
  - Removed dead mobile selectors (`.col-l-date`, `.col-r-date`, `.col-l-name`, `.col-r-name`, `.col-action`, `.col-l-size`, `.col-r-size`) and replaced with working narrow-screen / Android Portrait & Landscape rules (`.hdr-date`/`.g-date` hidden under `720px`, tighter `--rownum-w`/`--sash-w`/`--rim-size-w`, wrapping `.grid-summary-bar`).
- **`modals.css`:**
  - Added `.ctx-chk`, `.ctx-sub-arrow`, `.ctx-label`, `.context-submenu` styles and updated `.browser-list` height to `min(280px, 46vh)` for Android Landscape clearance.

### Backend Fixes (`src/base/comparison.mjs`, `src/base/synchronization.mjs`, `src/application.mjs`)
- **`comparison.mjs`:** Propagated `isSymlink: Boolean(itemRef.isSymlink)` onto compared rows so Compare View & Overview handle symlinks accurately.
- **`synchronization.mjs`:** When deleting a child row is skipped because its parent directory was already deleted (`hasDeletedAncestor`), now calls `succeededRows.add(row)` so `.lst` baseline does not retain orphaned entries for deleted children.
- **`application.mjs` (`expandExternalAppCommand` / `escapeMacroForShell`):** Fixed Windows `cmd.exe` single-quote edge case empirically caught during testing (`echo '%MFS_T%'` split on `&` in `cmd.exe` because `'` is not a quoting delimiter on Windows). Now ignores `'` when tracking quote context on Windows and wraps all non-double-quoted Windows path macros in `"%MFS_EXT_*%"`.

---

## 2. Verification Results

- **Syntax check (`node --check` on all `src/` `.js`/`.mjs`):** `32 files, Failures: 0`.
- **Icons.zip audit (exact name + case sensitivity):** `UI Icons referenced: 93 | Missing: [] | Case mismatches: []`.
- **Native UI purity audit (`options_dlg.js`, `sync_cfg.js`, `file_grid.js`, `tree_grid.js`):** `PASSED (4/4 files clean)` — zero inline SMTP/rclone clutter.
- **Dead CSS selector check (`layout.css`):** `PASSED (0 dead selectors)`.
- **`main_dlg.js` `getElementById` vs `index.html` audit:** `PASSED`.
- **`innerHTML` escaping scan across `src/ui/js/*.js`:** Zero unescaped user paths/filenames found.
- **Automated `os.tmpdir()` test suite (piped via `node --input-type=module`, no temp file left on disk):**
  - `PASS [1]` Core sync (`Two way` baseline delete + orphan child cleanup, `Mirror`, `Update`, `Custom`, `mtime` preservation, zero leftover `.ffs_tmp`).
  - `PASS [2]` `F6` comparison (`timeSize`, `content`, `size`, `ignoreTimeShiftMinutes`, `Mirror` + `Content` → `SO_OVERWRITE_RIGHT`).
  - `PASS [3]` `F7` filters (include/exclude/min-max size/time span).
  - `PASS [4]` Versioning (empty-folder guard refuses permanent delete, `replace` / `timestampFolder` / `timestampFile`, `pruneVersioningFolder`).
  - `PASS [5]` `deviceParallelOps` reset (`4` → `1` removes key) & `deepMergeConfig` sibling preservation.
  - `PASS [6]` `expandExternalAppCommand` escaping (live Windows `cmd.exe` single-quote `&` & `%USERNAME%` safety + POSIX nested `$(dirname "%local_path%")`).
  - `PASS [7]` `log_file.mjs` write & safe cleanup (non-MFS `keep-notes.txt` and `my-report.html` preserved).
  - `PASS [8]` Overview tree math (`calcPercentage()` `[33,33,34]` sum=100 and `[0,0]` for empty, `itemCountGross=4` for `alpha` / `2` for `beta`, `compressNode()`, `Files` node always last on `Folder` sort asc & desc, `expandedKeys` preserved across filter toggle, single-pair hides root vs multi-pair shows roots).
  - `PASS [9]` Compare View grouping (`relative`, `name`, `full`, size sort) & all `2,100` rows preserved without silent 1,500-row cutoff (`42` groups).
- **Cleanup verified:** `State/Baselines/` is `(empty)` (dummy baseline `ac745065b7182437.lst` removed).
- **Build (`node scripts/build.mjs`):** exited `0` (`37 source file(s) and 13 resource asset(s)` copied to `dist/Muthu File Sync/`).
  - Verified exclusions: `hasRef=False`, `hasGtk=0`, `hasCa=0`.
  - Verified inclusions: `hasTree=True`, `hasFile=True`, `hasExt=True` (`extensions_rclone.js`, `extensions_smtp.js`, `extensions.css`).
- **Headless browser note:** Automated headless browser rendering (`chrome_devtools` MCP) is unavailable in this environment, so visual wrapping at wide desktop, ~650px half-width, and 390×844 Android Portrait was verified via static CSS/DOM/layout analysis instead of live screenshots.

---

## 3. Unimplemented Optional Flags & Live Testing Items
- **Optional OS flags stored in `config.json` but not enforced in Node backend (not faked):**
  - `copyLockedFiles` (Windows VSS shadow copy)
  - `copyFilePermissions` (NTFS ACLs / POSIX mode+ownership copy)
  - `verifyFileCopy` (post-copy byte/hash re-read verification)
  - `createLockFile` (`sync.ffs_lock` directory lock)
  - `runWithBackgroundPriority` (OS process priority lowering)
- **Additional noted behavior:**
  - `POST /api/fs/external-app` intentionally rejects `%local_path%` on cloud items (local temp download is not implemented yet).
  - `finalizeSync()` falls back to `globalCfg.smtp.defaultTo` when `globalCfg.smtp.enabled` is `true` and `mainCfg.emailNotifyAddress` is empty.
  - `Rename` / `Delete` items on Overview right-click menu are intentionally omitted (not implemented).
- **Recommended live manual tests:**
  1. Launch `node src/application.mjs` and inspect wide desktop, ~650px half-width, and 390×844 / landscape Android viewport wrapping, `.nav-marked` highlight, percent bar legibility (Light & Dark), and context submenus.
  2. Live Android/Termux test: `pkg install nodejs rclone`, `termux-setup-storage`, `bash install-termux-shortcut.sh`, verify `termux-open` `externalApps` quoting on paths containing spaces/special chars and `visualViewport` height tracking.
  3. Live cloud test: `Access Online Storage` (`Google Drive` OAuth live link popup, `SFTP`, `FTP`, `More Clouds`), `rclone about` quota, cloud versioning & cloud log read/delete, and `First Sync / Resync Baseline`.

---

## 4. Final `git status`
Modified files (uncommitted; no `git commit` / `git push` performed):
- `src/application.mjs`
- `src/base/comparison.mjs`
- `src/base/synchronization.mjs`
- `src/config.mjs`
- `src/ui/index.html`
- `src/ui/js/file_grid.js`
- `src/ui/js/main_dlg.js`
- `src/ui/js/shared.js`
- `src/ui/js/tree_grid.js`
- `src/ui/styles/layout.css`
- `src/ui/styles/modals.css`
- Added: `PHASE5_AUDIT_REPORT.md`
