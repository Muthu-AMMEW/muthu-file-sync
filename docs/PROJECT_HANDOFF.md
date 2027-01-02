# Pearl File Sync — Project Handoff & Status

> Use this file as a fast onboarding note when opening a **new chat** in `pearl-file-sync` or on a **new PC**. Always follow [`AGENTS.md`](../AGENTS.md) as the master engineering contract.

## 1. Current Repository State
- **Product Name:** `PearlFileSync` (`Pearl File Sync` / `pearl-file-sync` / prefix `PFS`)
- **Upstream Reference (read-only):** `reference/FreeFileSync_14.14_Source/` (`BASE_FFS_VERSION = '14.14'` in `src/version.mjs`)
- **GitHub Remote (`origin`):** `https://github.com/Muthu-AMMEW/pearl-file-sync.git` (branch `main`)
- **Last Feature/Docs Commit:** `5fd78b9` (`docs: explain 'Why Pearl File Sync?' in README and About dialog`) — see `git log -1` for HEAD.
- **Maintenance Rule:** Keep this file updated in the same turn as any milestone, rule, decision, or pending-task change (see `AGENTS.md` Section 9).
- **Prior Key Commits:**
  - `e8c5c37` — Full rebrand `Muthu File Sync` → `Pearl File Sync` (`MFS` → `PFS`, `src/mfs_paths.mjs` → `src/pfs_paths.mjs`, `[PFS-EXT]`, `X-PFS-Token`, `dist/Pearl File Sync/`, `PearlFileSync.bat`, Termux shortcut `PearlFileSync`)
  - `810228b` — Two-step rename `Resources/` → lowercase `resources/` + folder naming rule + author attribution headers/notes
  - `1ae1c0f` — GNU GPL v3.0 `LICENSE`, `NOTICE.md`, author/open-source credits
- **Author Identity (DO NOT rename):** `Muthu Arivazhagan`, `https://github.com/Muthu-AMMEW`, `https://www.linkedin.com/in/Muthu-AMMEW`, `https://fb.me/Muthu.AMMEW`, `https://t.me/MuthuAMMEW`, `https://wa.me/Muthu.AMMEW`, `https://x.com/MuthuAMMEW`
- **Folder Naming Convention:**
  - Code / repo / internal assets (**lowercase**): `src/`, `scripts/`, `docs/`, `reference/`, `resources/`
  - User-facing runtime dirs (**PascalCase**, gitignored): `Logs/`, `Profiles/`, `State/`, `Baselines/`, `Temp/`
- **Core Rule:** Zero `npm` runtime dependencies (Node.js native `.mjs` + Vanilla HTML5/CSS3/ES Modules). Do NOT rename `src/application.mjs` or core FreeFileSync-mirrored filenames. Never modify `reference/` or `docs/archive/`.

## 2. Completed & Verified
- **1:1 FreeFileSync 14.14 UI + `rclone` Backend + Cyan `[PFS-EXT]` Isolation** (`[PFS-EXT]` markers balanced: `starts=31, ends=31, boundaries=3`; `resources/Icons.zip`: `102/102` PNGs verified, 0 missing).
- **Post-Sync Summary Window** (`SyncProgressPanelGenerated`: result header, `Progress` / `Log` tabs, Bytes/Items stepped SVG graphs, `Auto-close`, `Close` clears synced rows leaving only failed/skipped/conflicted/unselected rows).
- **Locked Custom Size & Mobile UX (`AGENTS.md` Section 8D):**
  - `human-size-display`: compact `KB`/`MB`/`GB`/`TB`/`B` in Size column on Desktop & Mobile (numeric byte sorting preserved).
  - `mobile-portrait-vertical-size`: on `<= 720px` portrait, side Size column hidden; Size stacked below filename (omitted on folders).
  - `grid-tooltip-and-tap`: exact bytes/path/date hover tooltips + center diff/action descriptions + mobile single-tap Size details popup (avoids long-press context menu clash).
- **FreeFileSync 14.14 Parity Additions:** relative `Last sync` + red overdue (`syncOverdueDays`), `notes.png` + notes tooltip, `lastSyncStats` clickable `Log` column tooltip, `Overview` detailed tooltips, post-Compare error/warning modal + `"No files to synchronize"` toast.
- **Docs, Launchers & Guided Setup:**
  - `README.md`: `"Why Pearl File Sync?"` (Tamil meaning of *Muthu* = *Pearl*, safety-first approach), step-by-step Windows & Android (Termux) guides with verified official links, troubleshooting.
  - `scripts/build.mjs`: builds clean `dist/Pearl File Sync/` (copies `README.md`, `LICENSE`, `NOTICE.md`, generates CRLF `PearlFileSync.bat` & LF `install-termux-shortcut.sh` with interactive `Y/N` dependency prompts).
  - Startup **Environment Setup Helper** popup (`extensions_rclone.js`, `[PFS-EXT:START env-setup-check]`) for missing `rclone` / Android Internal Storage permission (guided copyable commands + official links + `Don't show again`; zero auto-install over HTTP).

## 3. Intentional Decisions & Pending Work
- **Keep per-file `rclone copyto` + default `1` transfer:** Data safety first — do **NOT** switch to `--files-from-raw` batching right now. If thousands of small cloud files ever feel slow after real testing, try `2`–`3` parallel ops first; long-term safer alternative is `rclone rcd` (per-file JSON results without process startup overhead).
- **Manual Dummy-Folder Testing Checklist (Windows & Android Termux):**
  - **Windows:** test `PearlFileSync.bat` interactive `choice` prompts, Chrome `--app` window, native folder picker, Recycle Bin, live cloud sync + post-sync Summary Window.
  - **Android (Termux):** test `bash install-termux-shortcut.sh` (`bash -n` not available on Windows dev PC), `Termux:Widget` launch (`~/.shortcuts/PearlFileSync`), Size single-tap details popup vs row long-press context menu separation, Portrait/Landscape `--app-h`, live cloud sync + Summary Window.
  - *(Note: remove any old `~/.shortcuts/MuthuFileSync` on Termux after creating `PearlFileSync`.)*
- **Planned Next Feature Batch (after dummy testing, before real user data):**
  - `warnNotEnoughDiskSpace`
  - `verifyFileCopy`
  - (Optional) `createLockFile`
- **Optional Future Performance Improvement:**
  - Cold start `/api/bootstrap` took ~7.8s during smoke test because `findRcloneBinary()` in `src/afs/rclone.mjs` calls synchronous `execFileSync('rclone', ['version'])`. Converting it to async with caching would remove startup blocking.

## 4. Workspace Junction Note
- The real project folder is `D:\My Files\Full Stack\Projects\Pearl File Sync\pearl-file-sync`.
- A temporary hidden Windows junction `D:\My Files\Full Stack\Projects\Muthu File Sync\muthu-file-sync` may exist solely to let older Antigravity chats tied to the old path keep opening.
- To remove the junction safely once you work exclusively in `pearl-file-sync`, run in `cmd`:
  ```cmd
  rmdir "D:\My Files\Full Stack\Projects\Muthu File Sync\muthu-file-sync"
  rmdir "D:\My Files\Full Stack\Projects\Muthu File Sync"
  ```
  (`rmdir` unlinks the junction safely without touching real files inside `pearl-file-sync`.)

## 5. Starter Prompt for a Brand-New Chat
Paste this into the first message of a fresh chat opened directly inside `pearl-file-sync`:
> Read `AGENTS.md` and `docs/PROJECT_HANDOFF.md` first so you have the full project rules, `[PFS-EXT]` boundaries, current state (`5fd78b9`), and pending test/feature items. Reply in natural spoken Tamil with English technical terms. Wait for my next instruction before editing any files.
