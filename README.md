# Pebble Pushups ⌚💪
*A 100% Vibe Coding Project - built entirely with AI!*

Get stronger every day right from your wrist! **Pebble Pushups** is your ultimate personal trainer for the Pebble Smartwatch. Whether you are stuck at a desk or working from home, this app ensures you stay active by gently reminding you to knock out a set of pushups at custom intervals.

## 🚀 Features
- **Adaptive Daily Goals**: The app intelligently learns from your performance while always respecting your configured minimum target (5–500 pushups)! Crush your goals to trigger an 'Overload' day with a higher target, or get a 'Deload/Recovery' day if you need a break. Pushups done on a rest day also count and can trigger an 'Overload'. You can always set a new minimum goal manually!
- **Strict Mode**: Prevent your daily goal from ever being automatically reduced. For those who want to ensure their progression only moves forward, you can toggle Strict Mode in the settings.
- **Smart Reminders**: Set your active time window and reminder intervals. Reminders can automatically dismiss themselves after a configurable duration if you can't respond immediately. You can instantly **Snooze** reminders for a set duration (1h, 4h, 8h, or until tomorrow) directly from the watch, or pause them manually from the main menu at any time. The app uses the reliable Pebble Wakeup API so it doesn't drain your battery while waiting in the background. You can also log pushups directly from the reminder notification with a single button press.
- **Context-Aware Reminder Quotes (Opt-In)**: Keep reminders fresh by switching from the unchanged **Classic** view (default) to **Motivator** or Duolingo-style **Passive-Aggressive** quotes—configurable both on the watch and in smartphone settings. Includes 440 curated offline bilingual quotes (220 DE + 220 EN) stored in Pebble Flash with non-repeating rotation, reacting to your daily progress (start, in progress, final stretch), evening streak warnings, repeated dismissals/snoozes (escalation), and showing brief confirmation feedback after Quick Log.
- **Quick Log**: Easily and reliably log your completed pushups. Supports **Hold-to-Repeat**: hold down the up/down buttons to continuously and quickly increase or decrease the pushup count!
- **Smartphone History Dashboard**: Dive into your workout history right inside the Pebble app settings on your phone! Switch between a built-in, 100% offline **Bar Chart** (with interactive tap-to-inspect details) and a **Data Table** view across multiple timeframes (**Last 7 Days**, **Last 30 Days**, **Last Year**, **All Time**), and export your full history as **CSV** to the clipboard.
- **Full JSON Backup & File-Based Restore**: Export a versioned `.json` backup file containing your complete workout history, smartphone settings, and adaptive watch state (including a **Copy JSON** fallback if a mobile WebView blocks downloads). Restore anytime—even on a fresh reinstall—by picking a `.json` file and choosing **Merge** (combine history only, keep current settings and adaptive goal) or **Replace** (full overwrite including syncing state back to the watch).
- **Offline Sync**: Logged pushups while disconnected from your phone will automatically synchronize the next time you connect!
- **Local-First, Zero Permissions & Bilingual**: Built with **Pebble Manifest v2** (`manifestVersion: 2`, `usesPermissions: []`), the app transparently declares **zero permissions** in the Pebble mobile app (no internet, location, health, or microphone access). The entire watchapp and custom smartphone settings UI (including the interactive history bar chart, automatic Light/Dark mode, and live DE/EN switching) work completely offline with zero external network requests, CDN dependencies, accounts, or cloud backends. Available in English and German.
- **Native Watch Launcher Integration**: Includes a custom high-contrast menu icon in the Pebble app drawer across `basalt`, `chalk`, `emery`, `flint` (Pebble 2 Duo), and `gabbro` (Pebble Round 2) smartwatches.

## 🛠️ Build Instructions
This repository includes a self-contained [`Dockerfile`](Dockerfile) running the modern Pebble SDK (4.44+ via `pebble-tool` 5.x on Python 3.12) together with [`docker_build.sh`](docker_build.sh), replacing the legacy Python 2.7 `rebble/pebble-sdk` image.

1. Ensure you have [Docker](https://www.docker.com/) installed and running on your machine.
2. Clone this repository and open a terminal in the project root folder.
3. *(One-time setup, or when updating the `Dockerfile`)* Build the local Pebble SDK Docker image:
   ```bash
   docker build -t pebble-sdk-modern .
   ```
4. *(Optional, after editing `src/config-page/` or `src/pkjs/backup-utils.js`)* Rebuild the single-file offline settings bundle:
   ```bash
   npm run build:config
   ```
5. Run the build script inside the Pebble SDK container:
   ```bash
   docker run --rm -v "%cd%:/app" -w /app pebble-sdk-modern bash /app/docker_build.sh
   ```
   *(On macOS/Linux/PowerShell, replace `%cd%` with `$(pwd)` or `${PWD}`)*
6. The compiled app will be generated at `build/app.pbw`.

## 📱 Installation (Sideloading)
1. Transfer the compiled `.pbw` file from `build/` to your smartphone (e.g., via Google Drive, Dropbox, or local file transfer).
2. Open the file on your phone using the **Pebble App** (Rebble) or **Gadgetbridge**.
3. Confirm the installation when prompted.

## 📝 Changelog
See [CHANGELOG.md](CHANGELOG.md) for the latest updates.

## 📜 License
This project is open-source. Feel free to fork and modify!
