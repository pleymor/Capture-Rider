<div align="center">

<img src="docs/screenshots/hero.webp" alt="Capture Rider: press PrtScr, draw a zone, it's saved and timestamped" width="100%">

# Capture Rider

**Press PrtScr. Draw a zone. It's saved, timestamped.**<br>
The quiet screenshot tool for Windows: it waits in the notification area, captures any zone of any screen, and stamps the date and time on the image if you want it to. Free, open source, no telemetry.

<sub>Formerly **Smart PrtScr**: same app, new name and new interface. Existing installs update in place.</sub>

<a href="https://apps.microsoft.com/detail/9N6Q62L5FZQF"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" height="52"></a>

[![Latest release](https://img.shields.io/github/v/release/pleymor/Smart-PrtScr?style=flat-square&label=Download&color=2f55d4)](https://github.com/pleymor/Smart-PrtScr/releases/latest)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-1e1823?style=flat-square)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%20v2%20%2B%20Rust-1e1823?style=flat-square)](https://tauri.app)
![License: ISC](https://img.shields.io/badge/license-ISC-1e1823?style=flat-square)

</div>

---

## Features

### Capture in place

Press `PrintScreen` and the whole desktop freezes under an overlay. Draw a zone on any screen, then move it or resize it with its handles: only the outside is dimmed, so the zone keeps its true colours, and a badge shows its size in pixels. A simple click selects the whole screen under the cursor.

The **action bar** sits on the zone: **Annuler** (`Échap`), **Copier** (`Ctrl+C`) and **Enregistrer** (`Entrée`), plus the timestamp toggle and **Options**. The keys work anywhere on the overlay.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/capture-dark.webp">
  <img src="docs/screenshots/capture-light.webp" alt="Capture overlay: a zone drawn over a dashboard, with its size badge, the timestamp banner previewed at the bottom and the action bar with Annuler, Copier and Enregistrer">
</picture>

### Options for this capture

**Options** opens a sheet docked to the screen edge away from the zone: file name, PNG or JPEG, folder, and the timestamp of this capture (display, position, alignment, size, style, colour). The zone stays editable next to it and every change is previewed on it live. `Échap` closes the sheet first, then cancels the capture.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/options-dark.webp">
  <img src="docs/screenshots/options-light.webp" alt="Options de la capture sheet on the left of the screen, next to the selected zone: name, format, folder and timestamp options">
</picture>

### A timestamp you can trust

The date and time banner is previewed on the zone exactly as it will be saved: same text, size, position and colours. Dark or light banner, or text over the image; top or bottom; left, centre or right; 8 to 72 px; nine colours. (Bold, italic and underline show in the preview only; the saved file uses plain text.)

### Confirmation, then out of the way

After a save, a small notification at the screen corner shows a thumbnail with **Ouvrir** and **Afficher dans le dossier**. It can be turned off (the saved file is then shown in Explorer). Clipboard errors show there too, with **Réessayer la copie**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/toast-dark.webp">
  <img src="docs/screenshots/toast-light.webp" alt="Capture enregistrée notification at the bottom right corner of the screen, above the taskbar, with a thumbnail and the Ouvrir and Afficher dans le dossier buttons">
</picture>

### Settings, light or dark

One window with four pages: **Général**, **Enregistrement**, **Horodatage** and **À propos**. Every option applies at once. The theme follows Windows (**Auto**) or stays **Clair** or **Sombre**, and the capture overlay, the sheet and the notification follow it too.

![Settings window, Général page, in the light theme in front of the same page in the dark theme](docs/screenshots/settings-general.webp)

![Horodatage page in the dark theme, with its live preview, in front of the Enregistrement page in the light theme](docs/screenshots/settings-timestamp.webp)

### Lives in the notification area

- **Tray icon**: left-click to capture, right-click for **Capturer**, **Ouvrir le dossier des captures**, **Réglages…** and **Quitter Capture Rider**
- **PrtScr hotkey**: `PrintScreen` captures; Capture Rider can reserve the key so the Windows Snipping Tool no longer takes it (Windows restart required). `Win+Shift+PrintScreen` also works in full-screen games
- **Launch at Windows startup**, optional (Microsoft Store build: a Windows startup task, also listed in Task Manager > Startup apps; installer build: a `HKCU\...\Run` entry)
- **Multi-monitor**: the overlay covers every connected screen, whatever their arrangement, resolution or scaling, and a zone can span several screens; the bar, the sheet and the notification go to the screen that holds the zone

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tray-dark.webp">
  <img src="docs/screenshots/tray-light.webp" alt="Tray menu above the Capture Rider icon in the taskbar: Capturer (Impr), Ouvrir le dossier des captures, Réglages…, Quitter Capture Rider">
</picture>

<sub>Screenshots are renders of the real interface (`src/`) over a fictional desktop, regenerated with `scripts/readme-screenshots/`. Pictures follow your GitHub theme; the settings pictures show both themes.</sub>

---

## Installation

### Microsoft Store (recommended)

**[Get Capture Rider from the Microsoft Store](https://apps.microsoft.com/detail/9N6Q62L5FZQF)**: updates are automatic, and an installed Smart PrtScr updates to Capture Rider in place.

### Installer or portable exe

From the [latest GitHub release](https://github.com/pleymor/Smart-PrtScr/releases/latest):

- `capture-rider-<version>-win-x64-setup.exe`: installer (starts the app once installed; over Smart PrtScr, it closes Smart PrtScr and removes its old install, keeping settings, saved folder and launch at startup)
- `capture-rider-portable-<version>-win-x64.exe`: portable, place it anywhere and double-click it (needs the Microsoft Edge WebView2 runtime, preinstalled on Windows 11)

For v2.0.4: `capture-rider-2.0.4-win-x64-setup.exe`, `capture-rider-portable-2.0.4-win-x64.exe`, and `capture-rider-2.0.4-win-x64.msix` (the Store package).

### Build from source

```bash
npm install          # install dependencies
npm run tauri:dev    # run in development mode
npm run tauri:build  # build for production
npm test             # front-end tests (node --test)
```

## Usage

### Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `PrintScreen` | Start a capture |
| `Win+Shift+PrintScreen` | Start a capture, also in full-screen games (while a capture is open: select the whole screen under the cursor) |
| `Enter` | Save the capture |
| `Ctrl+C` | Copy the capture to the clipboard without saving |
| `Escape` | Close the options sheet, then cancel the capture |

### Capture workflow

1. Press `PrintScreen` (or left-click the tray icon, or **Capturer** in the settings) to start a capture
2. Draw a rectangle on any screen to select the area (a simple click selects the whole screen under the cursor)
3. Adjust the zone with its handles, or drag it; the timestamp is previewed on it as it will be saved (text styles excepted, see above)
4. Use the action bar under the zone: **Enregistrer** (`Enter`), **Copier** (`Ctrl+C`) or **Annuler** (`Escape`)
5. **Options** on the action bar opens the sheet with the file name, format, folder and timestamp options for this capture
6. After saving, a notification at the screen corner offers **Ouvrir** and **Afficher dans le dossier**

### Timestamp options

| Option | Values |
|--------|--------|
| Display | Dark banner, Light banner, Over the image |
| Position | Top, Bottom |
| Font size | 8-72 px |
| Text colour | White, Black, Grey, Red, Green, Blue, Yellow, Cyan, Magenta |
| Alignment | Left, Centre, Right |
| Style | Bold, Italic, Underline (preview only) |

### Settings

The settings window (tray menu > **Réglages…**) has four pages:

- **Général**: shortcuts, launch at Windows startup, reserving the PrintScreen key for Capture Rider (Windows restart required), and the theme (Auto follows Windows, Clair, Sombre)
- **Enregistrement**: save folder (default `Pictures/Screenshots`), PNG (best quality) or JPEG (smaller files), copy to the clipboard, and the confirmation after a capture (with it off, the saved file is shown in Explorer)
- **Horodatage**: the timestamp options with a live preview
- **À propos**: version, privacy policy, licences and source code

![À propos page in the dark theme in front of the same page in the light theme](docs/screenshots/settings-about.webp)

File names are generated from the date and time (`2026-12-01T10-24-03_capture.png`); a custom name can be typed in the capture options.

## Privacy

Capture Rider collects nothing: no account, no analytics, no telemetry, no network connection. Screenshots are saved only in the folder you choose (and copied to the clipboard if you enable it). See [PRIVACY.md](PRIVACY.md).

## Renamed from Smart PrtScr

The app was called Smart PrtScr. Everything users see now says Capture Rider, but these stay as they were on purpose, so that existing installs and the Microsoft Store product keep updating in place:

- MSIX identity `Pleymor.smart-prtscr` and its publisher (the Store product), and the startup task id `SmartPrtScrStartup` (the user's launch-at-startup choice)
- Tauri identifier `com.pleymor.smartprtscr`: settings in `%APPDATA%\com.pleymor.smartprtscr\settings.json`, single instance
- MSI upgrade code, pinned in `tauri.conf.json` to the value derived from the old name
- The `smart-prtscr` value under `HKCU\...\Run` (installer build) and the `smart-prtscr.theme` theme key

The executable is now `capture-rider.exe`. On upgrade, the NSIS installer removes the old Smart PrtScr install (`src-tauri/windows/installer-hooks.nsh`), and the app points an existing launch-at-startup entry at the new executable when it starts.

## Requirements

- Windows 10 or 11

## Releasing

Releases are automated with GitHub Actions, the same way as PDF Rider. The version
lives in the git tag (`vX.Y.Z`); `src-tauri/tauri.conf.json` and `Cargo.toml` are stamped with it in CI
only and are not bumped by a commit.

### Normal path: Bump & Release

GitHub > **Actions** > **Bump & Release** > **Run workflow**, choose `patch`, `minor` or `major`
(`gh workflow run bump.yml -f bump=patch`). The single Windows job (`.github/workflows/bump.yml`):

1. computes the next version from the latest `vX.Y.Z` tag, or from `tauri.conf.json`
   when it is higher (the first run went from 2.0.3 to 2.0.4) (`scripts/release/next-version.sh`);
2. stamps it into `tauri.conf.json` and `Cargo.toml` (`scripts/release/set-version.sh`), builds the app
   (`npm run tauri build -- --bundles nsis`) and the MSIX (`build-msix.ps1 -SkipBuild -Version X.Y.Z`);
3. pushes the tag and creates the GitHub release with generated notes and three assets:
   `capture-rider-portable-X.Y.Z-win-x64.exe`, `capture-rider-X.Y.Z-win-x64-setup.exe`,
   `capture-rider-X.Y.Z-win-x64.msix`;
4. submits the MSIX **and the Store listing** of the 20 languages to the Microsoft Store
   through the submission API (`scripts/store/store-submit.js`): texts, screenshots with
   captions, logos, super hero art, trailers and certification notes from `store/listing/`
   (see [store/listing/README.md](store/listing/README.md)), "What's new" from the release
   notes; it commits the submission and polls it until certification. If it fails, the
   GitHub release stays published but the run ends red: the **Store summary** step writes the
   submission id and status to the job summary (`scripts/store/store-summary.js`); retry with
   Publish to Microsoft Store below. Store warnings (e.g. `SalesUnsupportedWarning`) are
   logged, not fatal: only the submission status decides.

Certification then follows in [Partner Center](https://partner.microsoft.com/dashboard); no
Partner Center step is needed. Edit the listing in `store/listing/`, not in Partner Center: a
submission changed in Partner Center can no longer be committed through the API.

Package only (the listing stays as it is in the Store, `publish-store.ps1` with the msstore
CLI): uncheck `update_listing` when running the workflow, or set the repository variable
`STORE_UPDATE_LISTING` to `false` for every run.

### Other workflows

- **Publish to Microsoft Store** (`.github/workflows/store-publish.yml`): run it by hand with a
  tag (`gh workflow run store-publish.yml -f tag=v2.0.4`) to resubmit the MSIX of an existing
  release. It also runs when a release is published by a person; releases created by the
  workflows themselves (GITHUB_TOKEN) do not trigger it, so nothing is submitted twice.
  Inputs: `update_listing` (default on) and `replace_pending`, which lets it delete a pending
  draft that the pipeline did not create (the run stops and says so otherwise; a submission
  already in certification is never deleted: wait for it, then rerun).
- **Release** (`.github/workflows/release.yml`): pushing a `vX.Y.Z` tag by hand builds the same
  assets and creates the GitHub release, without Store submission (run Publish to Microsoft Store after).

### Repository secrets and variables

Settings > Secrets and variables > Actions. Bump & Release and Publish to Microsoft Store
stop at their first step when `STORE_APP_ID` is missing.

| Name | Kind | Value | Where to find it |
|------|------|-------|------------------|
| `STORE_APP_ID` | Variable | Store ID of Capture Rider (12 characters, `9...`) | Partner Center > Apps and games > Capture Rider > Product management > Product identity > Store ID |
| `MICROSOFT_STORE_TENANT_ID` | Secret | Microsoft Entra (Azure AD) tenant ID | Partner Center > Account settings > User management > Microsoft Entra applications (or Entra admin center > Overview > Tenant ID) |
| `MICROSOFT_STORE_CLIENT_ID` | Secret | Application (client) ID of the Entra app added to Partner Center with the Manager role | same page, the app's Client ID |
| `MICROSOFT_STORE_CLIENT_SECRET` | Secret | A client secret (key) of that Entra app | Partner Center > that app > Add new key, or Entra admin center > App registrations > the app > Certificates & secrets |
| `STORE_SELLER_ID` | Variable, optional | Partner Center seller ID; defaults to `92945690` (PDF Rider's) | Partner Center > Account settings > Legal info > Developer > Seller ID |
| `STORE_UPDATE_LISTING` | Variable, optional | `false` to submit the package only, never the listing | |

The secret names are the ones PDF Rider uses. Both apps' MSIX identity has the same publisher
(`Publisher="CN=B79D1225-9D8B-4940-8036-D7FDBD5EA2D3"`, `PublisherDisplayName` Pleymor), so they
are most likely in the same Partner Center account and PDF Rider's credentials should work here:
confirm it in Partner Center before the first run. The MSIX is unsigned (the Store signs it), so
no signing secret is needed.

### Building the MSIX by hand

Prerequisites: [Windows SDK](https://developer.microsoft.com/windows/downloads/windows-sdk/)
(`makeappx.exe`), and the Store icons in `src-tauri/icons/` (`StoreLogo.png` 50x50,
`Square44x44Logo.png`, `Square71x71Logo.png`, `Square150x150Logo.png`, `Square310x310Logo.png`).

```powershell
.\build-msix.ps1                              # build the app, then the MSIX
.\build-msix.ps1 -SkipBuild -Version 2.0.4    # package an existing build
# Output: msix-output\CaptureRider_2.0.4.0_x64.msix

# Check the Store listing offline (limits, image sizes, payload, zip): no network
node scripts/store/store-submit.js --dry-run --msix .\msix-output\CaptureRider_2.0.4.0_x64.msix --release-notes notes.md --out out

# Manual submission fallback, package only (after `winget install "Microsoft Store Developer CLI"` and `msstore reconfigure`)
.\publish-store.ps1 -MsixPath .\msix-output\CaptureRider_2.0.4.0_x64.msix -AppId <Store ID> [-DryRun]
```

For local testing, sign the MSIX with a self-signed certificate whose subject matches the
manifest publisher, e.g. `signtool sign /fd SHA256 /a /f cert.pfx /p password .\msix-output\CaptureRider_*.msix`.

## Languages

The interface speaks 20 languages, the same as PDF Rider: English, 中文（简体）, हिन्दी, Español, Français, العربية, বাংলা, Русский, Português, اردو, Bahasa Indonesia, Deutsch, 日本語, Kiswahili, मराठी, తెలుగు, Türkçe, தமிழ், Tiếng Việt and 한국어. **Settings** > **General** > **Language**: **Auto** follows the Windows display language (English when Windows uses a language the app does not have), or pick a language under its own name. The change applies at once to every open window and to the tray menu. Arabic and Urdu mirror the layout. The timestamp follows the date order of the language (French `01/12/2026 10:24:03`, English `12/01/2026 10:24:03 AM`, German `01.12.2026 10:24:03`).

- Strings: one JSON module per language in `src/i18n/locales/`, French (`fr.json`) is the source of the wording, English the fallback; `src/i18n/languages.json` lists the languages (own name, direction, timestamp pattern, Store tag). The backend embeds the same files (`src-tauri/src/i18n.rs`) for the tray menu, the folder dialog and its error messages, and injects the current language into each window before it loads; `src/ui/i18n.js` applies them (`data-i18n`, `data-i18n-title`, `data-i18n-aria`, plurals with `Intl.PluralRules`, `<html lang dir>`).
- Adding a string: add the key to every locale; `npm test` checks every key in every language, no unused key, the placeholders and the plural forms.
- Render check: `scripts/i18n-render/check.mjs` renders the action bar, the options sheet, the toast and the settings window in all languages in Chromium and fails when a label overflows (`PLAYWRIGHT_CORE`, `CHROMIUM` and a `FONTCONFIG_FILE` with the Windows fonts; see the header of the script). With those variables set, `npm test` runs it too.
- Screenshots in a given language: outside the app, the pages take the language from `?lang=`, then the `get_language` reply and the browser locale. The Store tools (`UI_LANG=en`) and `scripts/readme-screenshots/` therefore render English with a browser context in `en` and `get_language` answering `en`.

## Tech stack

- **Tauri v2**: lightweight desktop application framework
- **Rust**: screen capture, timestamp drawing and image encoding
- **HTML/CSS/JS**: the overlay, the options sheet, the notification and the settings window, with no front-end framework

## Licences

- Capture Rider: ISC (see `package.json`)
- Bricolage Grotesque, the display typeface (titles, app name), is bundled under the SIL Open Font License 1.1: `src/fonts/OFL.txt`
- Interface text uses Segoe UI Variable, the Windows system font; it is not bundled
- **À propos** > **Licences** shows the font licence in the app; the Rust and npm dependencies keep their own licences (`src-tauri/Cargo.toml`, `package.json`)

## Contributing

Contributions are welcome! Feel free to open an issue or submit a pull request. Run `npm test` before opening one.
