# Changelog

All notable changes to this project will be documented in this file.

## [2.6] - 2027-01-01

### Added
- **Pebble Round 2 (`gabbro`) Platform Support (US-37):** Added `"gabbro"` to `pebble.targetPlatforms` in `package.json` and adapted circular 260×260 (`PBL_ROUND`) layout metrics across Classic Reminder, Quote Reminder, Quick-Log Feedback, Number Picker, Quick Log, and Confirmation Dialog in `src/c/main.c` (leaving `chalk` and rectangular platforms unchanged). Verified resource loading (`IMAGE_MENU_ICON`, `QUOTES_DE`, `QUOTES_EN`) and visual rendering via headless `gabbro` emulator screenshots (`pebble install --emulator gabbro --vnc` + `pebble screenshot`).
- **Pebble 2 Duo (`flint`) Platform Support (US-36):** Added `"flint"` to `pebble.targetPlatforms` in `package.json`, guarded all color-only constants in `src/c/main.c` via semantic `PBL_IF_COLOR_ELSE` macros for crisp, high-contrast monochrome rendering across all watch screens, verified resource bundling (`IMAGE_MENU_ICON`, `QUOTES_DE`, `QUOTES_EN`) across all 4 platforms (`basalt`, `chalk`, `emery`, `flint`), and resolved the GCC 14 `-Wzero-length-bounds` warning in `tuple_to_int()`.
- **Full JSON Backup & File-Based Restore (US-31):** Added a dedicated **Backup & Restore (JSON)** section in the smartphone settings alongside the existing CSV export.
  - **Export:** Download a compact, versioned `pushups-backup-YYYY-MM-DD.json` file containing app settings, complete workout history (`[timestamp, count]`), and cached adaptive watch state (with a **Copy JSON** fallback textarea for WebViews that block downloads).
  - **File-Based Restore:** Select a `.json` backup file directly via file picker (`<input type="file">` + `FileReader`, max. 2 MB), always accessible even when local history is empty after a reinstall. Strictly validates JSON backups (version 1) and shows a preview summary or clear error message before restoring.
  - **Merge & Replace Modes:** Choose **Merge** (combines workout history with deduplication, keeps current settings and adaptive goal, and raises today's watch count only if higher) or **Replace** (overwrites history, settings, and adaptive watch state after explicit confirmation).
- **Two-Way Watch State Sync (US-31):** Added `WATCH_STATE_SYNC` (`10012`) and `RESTORE_WATCH_STATE` (`10013`) AppMessages (and increased `app_message_open` buffers to `512`/`256`). Restores performed while the watch is disconnected are queued in `pending_watch_restore` and applied automatically on next connection before `REQUEST_SYNC` runs.

### Changed
- **Pebble Manifest v2 & Zero-Permissions Model (US-35):** Migrated `package.json` to `"manifestVersion": 2` and `"usesPermissions": []` (retaining `"capabilities": ["configurable"]`, offline `data:text/html` config page, and Gadgetbridge dual-key compatibility) so the latest Pebble mobile app transparently shows zero required permissions instead of treating the app as a legacy v1 app.
- **Local Offline Canvas Bar Chart (US-34):** Removed the external `cdn.jsdelivr.net/npm/chart.js` dependency and obsolete offline fallback from the smartphone settings page (`src/config-page/`), replacing it with a lightweight, ES5-compatible HTML5 `<canvas>` bar chart. Supports high-DPI rendering (`devicePixelRatio`), automatic X-axis label skipping, clean integer Y-axis ticks, Light/Dark mode theming (`#FF5500` accent), bilingual readout, and interactive tap-to-inspect details across all timeframes (`7`, `30`, `365`, `all`).
- **Modern Pebble SDK Build Toolchain (US-33):** Added a self-contained repository [`Dockerfile`](Dockerfile) installing Python 3.12, `pebble-tool` 5.5.x, Node.js, and Pebble SDK 4.44+ (with `.dockerignore` and `.gitattributes` enforcing LF endings for shell scripts). Updated `docker_build.sh` to build cleanly without the legacy Python 2.7 `rebble/pebble-sdk` image or the `report_memory_usage.py` patch, and updated `README.md` build instructions accordingly.
- **Modern Custom Offline Settings Page (US-32):** Replaced `pebble-clay` (`config.js` / `custom-clay.js`) with a self-contained, framework-free offline configuration page (`src/config-page/` bundled via `scripts/build_config_page.js` into `src/pkjs/config-page.generated.js`).
  - **Modern Visual Design:** Card-based layout inspired by modern Pebble config pages (e.g. Halcyon) with automatic Light & Dark mode (`prefers-color-scheme`), sticky top header with persistent **Save** button, animated toggle switch for Strict Mode, and consistent `#FF5500` accent styling.
  - **Full Dynamic Bilingual Support:** All headings, labels, descriptions, options, buttons, dashboard labels, status banners, and modal texts dynamically switch between German and English (while keeping `Language / Sprache` bilingual).
  - **Cleaner Architecture:** Removed the legacy `data:text/html` `<iframe>` + `postMessage` workaround for Chart.js, reused `src/pkjs/backup-utils.js` directly without code duplication, and replaced `window.confirm()` for Replace-mode backup restore with a styled confirmation modal.
  - **Zero Runtime Dependencies & Full Backwards Compatibility:** Removed `pebble-clay` from `package.json`, preserved `localStorage` keys (`clay-settings`, `pushup_history`, `watch_state`, `pending_watch_restore`) and Gadgetbridge dual-key AppMessages, and left all watch-side C code (`src/c/`) untouched.

### Fixed
- **SDK 4.44 Compiler Compatibility (US-33):** Fixed a `-Werror=address` build error in `tuple_to_int()` (`src/c/main.c`) triggered by the newer ARM GCC 14 toolchain by checking `t->length > 0 && t->value->cstring[0] != '\0'` instead of comparing the flexible array address to `NULL`.

## [2.5] - 2026-12-30

### Added
- **Context-Aware Reminder Quotes (US-28):** Added an opt-in **Reminder Style** (`Erinnerungs-Stil`) setting with three modes: **Classic** (default, unchanged), **Motivator**, and **Passive-Aggressive** (Duolingo-style), configurable both on the smartphone (Clay) and directly in the watch Settings menu without phone reconnects overwriting watch-side changes.
- **Curated Bilingual Quote Sets & Flash Storage (US-28):** Bundled 440 offline UTF-8 quotes (220 DE + 220 EN; 110 per active style) as raw Pebble Flash resources (`QUOTES_DE`, `QUOTES_EN`) generated and validated via `scripts/generate_quotes.js`, loaded one quote at a time with minimal RAM usage and persistent non-repeating shuffle rotation.
- **Context & Escalation Engine (US-28):** Reminders adapt to daily progress (`start`, `in_progress`, `final_stretch` with remaining count), evening streak warnings (within 2 hours of `ACTIVE_END_HOUR` for streaks ≥ 2), and a daily ignore/snooze escalation counter that resets on day rollover or successful logging.
- **Quote-Focused Reminder & Post-Log Feedback UI (US-28):** Active quote modes display compact progress in the header and center the wrapped quote across `basalt`, `chalk`, and `emery`. Logging pushups via Quick Log displays a brief style-matching confirmation quote (partial progress vs. goal reached) that auto-closes after 3 seconds or on any button press.

### Changed
- **Scroll-Safe Smartphone Settings (US-29):** Replaced all five configuration sliders (`Minimum Goal`, `Reminder Interval`, `Active Start/End Hour`, `Auto-Dismiss Duration`) in the `pebble-clay` settings page with scroll-safe native dropdowns and a validated numeric input field (`5–500`), preventing accidental value changes while scrolling (with seamless migration of existing saved settings and `start < end` hour validation).
- **Consistent Minimum Goal Range (US-27):** Aligned the minimum selectable daily goal to `5` pushups (in steps of 5 up to 500) across both the watch settings picker and the smartphone configuration page.
- **Repository & Documentation Cleanup (US-27):** Removed obsolete temporary files and one-off scripts from the project root, moved asset generator scripts to `scripts/`, untracked `.lock-waf_linux2_build`, and updated `README.md` and `coding_guidelines.md` to match the current feature set and `<major>.<minor>` Pebble versioning convention.

### Fixed
- **Smartphone Settings Integer Parsing & Self-Healing (US-30):** Fixed a bug where saving settings from the new scroll-safe smartphone controls sent string values (e.g., `"30"`) that were misinterpreted as ASCII bytes on the watch (e.g., `12339`). `src/pkjs/index.js` now extracts named Clay keys (`getSettings(response, false)`) and converts all numeric values to validated integers, while `src/c/main.c` parses all numeric tuples via `tuple_to_int()` and automatically heals out-of-range persisted values on startup.
- **Snooze Menu Localization (US-27):** Localized all Snooze duration options on the watch (`1 Stunde` / `1 Hour`, `4 Stunden` / `4 Hours`, `8 Stunden` / `8 Hours`, `Bis morgen` / `Until Tomorrow`) so they respect the selected app language.
- **Snooze Window Memory Cleanup (US-27):** Added missing `window_destroy(s_snooze_menu_window)` in `deinit()` on watchapp exit.
- **Docker Build Script Resources (US-27):** Fixed `docker_build.sh` to copy the `resources/` directory into the build container so `IMAGE_MENU_ICON` is included reliably during builds.

## [2.4] - 2026-10-24

### Added
- **Watch App Drawer Menu Icon (US-26):** Added a dedicated 25×25 px pushup icon (`IMAGE_MENU_ICON`) so the app is now visually represented in the Pebble system launcher across all platforms (`basalt`, `chalk`, `emery`).

### Fixed
- **Strict Mode Persistence & Goal Reduction (US-25):** Fixed a bug where disabling "Strict Mode" in the settings page was overridden on every app start due to a message key collision between `REQUEST_SYNC` and `STRICT_MODE` in the phone-to-watch communication layer. The daily goal now properly reduces (deloads) and schedules rest days when Strict Mode is disabled.

## [2.3] - 2026-09-27

### Added
- **Snooze Function (US-24):** You can now snooze reminder notifications for 1 hour, 4 hours, 8 hours, or until the next day by pressing the Up button directly on the reminder screen. The main menu also features a new Snooze option to let you manually pause or resume your reminders at any time.

## [2.2] - 2026-09-11

### Fixed
- **Settings Page CSV Export (US-23):** Fixed an issue where the "Export CSV" button produced no response. Due to file download restrictions in mobile WebViews, clicking the button now displays the CSV data directly within the page so it can be easily copied to the clipboard.

## [2.1.0] - 2026-09-09

### Fixed
- **History Chart Timeline (US-22):** Fixed a bug in the settings page dashboard where days without pushups were entirely skipped in the timeline. The chart now explicitly displays inactive days (0 pushups) and generates a correct, continuous calendar timeline for "Last 7 Days", "Last 30 Days", and "Last Year" views.

## [2.0.0] - 2026-09-09

### Added
- **Extended History Dashboard (US-21):** The history dashboard in the settings page now allows you to change the timeframe (7 Days, 30 Days, 1 Year, All Time) and toggle between the Bar Chart and a Data Table view. Your preferences are saved automatically.

## [1.9.0] - 2026-09-09

### Fixed
- **Settings Page History Dashboard:** Fixed an issue where the history dashboard on the settings page would display "No history available yet." despite existing records. This was caused by the Webview (Clay UI) not having access to the watchapp's internal local storage. Data is now injected into the Webview upon loading.

## [1.8.0] - 2026-09-08

### Added
- **Interactive History Chart (US-20):** Replaced the static HTML bar chart in the settings page with a fully interactive Chart.js diagram using an iframe wrapper. This allows for better visualization of your pushup progress over time without conflicting with the Clay UI.
- **Offline Sync (US-19):** Pushups logged on the watch while disconnected from the phone will now automatically sync to the phone's dashboard once the connection is restored (e.g. by opening the settings page).

### Fixed
- **Settings Page History (US-18):** Fixed a bug where the Settings Page history would show up as empty due to unsupported key formats from third-party connections like Gadgetbridge.

## [1.7.0] - 2026-09-07

### Added
- **Direct Reminder Logging (US-17):** You can now directly open the Quick Log screen straight from a reminder notification by pressing the Select button. This makes logging much faster and avoids having to open the main menu first. The notification hint text has been updated to reflect this change.

## [1.6.0] - 2026-08-23

### Added
- **Strict Mode (US-16):** Added a new setting "Strict Mode (Prevent Goal Reduction)" to the app's configuration on the phone. When enabled, your daily goal will never automatically decrease (no deloads and no scheduled rest days), ensuring your progression only moves forward.
- **Configurable Auto-Dismiss (US-15):** Reminder notifications on the watch will now automatically dismiss themselves after a configurable duration (default: 20 seconds). You can adjust this duration or disable the feature entirely in the app's settings on your phone.
- **User-defined Minimum Goal (US-14):** The adaptive algorithm now respects your configured minimum target. Your daily goal will never drop below this baseline during deloads.
- **Smartwatch Confirmation Dialog (US-14):** When you lower your minimum goal directly on the smartwatch, you will now be prompted whether you want to reset your current adaptive progress to this new minimum, or keep your progress.
- **Terminology Updates (US-14):** Renamed "Tagesziel (Manuell)" / "Manual Target" to "Minimalziel" / "Minimum Goal" across the UI to clarify its behavior.

## [1.5.0] - 2026-07-10

### Added
- **Rest Day Performance Tracking (US-13):** Pushups logged on a rest day now count! If you meet or exceed the target of your last training day on a rest day, it triggers progressive overload. If you do fewer pushups, there is no penalty (no deload), respecting your rest day.

## [1.4.0] - 2026-06-28

### Fixed
- **Reliable Daily Reminders (US-12):** Fixed a bug where the background wakeup timer would not schedule a wakeup for the next day once the daily goal was reached or on a rest day. Reminders now correctly start each morning without requiring a manual app launch.

## [1.3.0] - 2026-06-25

### Added
- **Hold-to-Repeat (US-04):** You can now hold down the Up or Down button in the pushup logging view to continuously increase or decrease the pushup count. This allows for much faster logging of large sets.

## [1.2.0] - 2026-06-21

### Fixed
- **Language Persistence**: Fixed an issue where changing the language in the Settings page was not correctly saved and applied due to incorrect string-to-integer conversion (US-11).

## [1.1.0] - 2026-06-17

### Added
- **Manual Override for Adaptive Goals**: Added the ability to instantly override the daily target. When you change your "Manual Target" in the settings, the app now adopts this immediately for the current day and resets the adaptive streak.
- **Main Screen Indicators**: The main menu now provides visual indicators (`[+]`, `[-]`, `[Zzz]`) next to your progress to immediately see if today's goal was scaled up, down, or if you're on a rest day.

### Changed
- **Streamlined Workflow**: Made "Quick Log" the primary action from the main menu, providing a one-click entry to log your pushups.
- **UI Rename**: Renamed "Baseline Goal" to "Manual Target" ("Tagesziel (Manuell)" in German) to clarify its purpose.

### Removed
- **Auto-Tracking Sensor Logic**: Removed the experimental accelerometer-based automatic pushup counting feature. This dramatically reduces the app size, saves battery life, and ensures users no longer encounter frustrating counting errors due to sensor inaccuracies. All tracking is now handled reliably through the Quick Log menu.

### Fixed
- **Missing Glyphs Bug**: Fixed an issue where "min" and other non-number characters were rendered as blocky placeholders across the app interface (Settings, Main Screen). All texts are now cleanly rendered using a bold system font (`BITHAM_42_BOLD`).

## [1.0.0] - Initial Release
- Basic goal setting, reminders, smartphone history export, and first stable build for all platforms.
