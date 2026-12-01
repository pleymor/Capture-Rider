# Capture Rider

Formerly **Smart PrtScr**.

A lightweight screenshot tool for Windows with real-time timestamp preview, multi-monitor support, and system tray integration.

## Features

- **Capture in place**: Draw a zone on any screen, resize it with its handles; only the outside of the zone is dimmed, so the zone keeps its true colours
- **Action bar on the zone**: Annuler, Copier and Enregistrer sit next to the zone, with Échap, Ctrl+C and Entrée
- **Options de la capture**: A sheet docked to the screen edge for the file name, format, folder and timestamp of this capture, with a live preview on the zone
- **Real-time Timestamp Preview**: The banner is previewed as it will be saved (same text, size, position and colours; bold, italic and underline show in the preview only, the saved file uses plain text)
- **Multi-monitor Support**: The selection covers every connected screen (any arrangement, resolution or scaling), and a selection can span several screens; the bars, the sheet and the confirmation go to the screen that holds the zone
- **Confirmation after a capture**: A small notification at the screen corner with Ouvrir and Afficher dans le dossier (can be turned off); clipboard errors show there, with Réessayer la copie
- **Customizable Timestamp**: Banner (dark/light) or overlay mode, position, font size, color, alignment, and text styles
- **Settings window**: Général, Enregistrement, Horodatage and À propos, with a light, dark or automatic theme
- **System Tray**: Runs quietly in the background with quick access menu
- **Auto-start**: Optional launch at Windows startup (Microsoft Store build: a Windows startup task, also visible in Task Manager > Startup apps; installer build: a `HKCU\...\Run` entry)
- **Configurable Output**: PNG or JPEG format, custom save folder

## Demo

[![Demo Video](https://img.youtube.com/vi/dIJptb2p3BU/maxresdefault.jpg)](https://www.youtube.com/watch?v=dIJptb2p3BU)

## Installation

### Option 1: Microsoft Store (Recommended)

Install **Capture Rider** from the Microsoft Store: updates are automatic (an installed Smart PrtScr updates to Capture Rider in place).

### Option 2: Installer or portable exe

From the [latest GitHub release](https://github.com/pleymor/Smart-PrtScr/releases/latest):

- `capture-rider-<version>-win-x64-setup.exe`: installer (starts the app once installed; over Smart PrtScr, it closes Smart PrtScr and removes its old install, keeping settings, saved folder and launch at startup)
- `capture-rider-portable-<version>-win-x64.exe`: portable, place it anywhere and double-click it (needs the Microsoft Edge WebView2 runtime, preinstalled on Windows 11)

### Option 3: Build from Source

```bash
# Install dependencies
npm install

# Run in development mode
npm run tauri:dev

# Build for production
npm run tauri:build
```

## Usage

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `PrintScreen` | Start a capture |
| `Win+Shift+PrintScreen` | Start a capture, also in full-screen games (while a capture is open: select the whole screen under the cursor) |
| `Enter` | Save the capture |
| `Ctrl+C` | Copy the capture to the clipboard without saving |
| `Escape` | Close the options sheet, then cancel the capture |

### Capture Workflow

1. Press `PrintScreen` (or left-click the tray icon, or **Capturer** in the settings) to start a capture
2. Draw a rectangle on any screen to select the area (a simple click selects the whole screen under the cursor)
3. Adjust the zone with its handles, or drag it; the timestamp is previewed on it as it will be saved (text styles excepted, see above)
4. Use the action bar under the zone: **Enregistrer** (`Enter`), **Copier** (`Ctrl+C`) or **Annuler** (`Escape`)
5. **Options** on the action bar opens the sheet with the file name, format, folder and timestamp options for this capture
6. After saving, a notification at the screen corner offers **Ouvrir** and **Afficher dans le dossier**

### System Tray

Left-click the tray icon to start a capture.

Right-click the tray icon to:
- Start a capture (**Capturer**)
- Open the screenshots folder
- Open the settings (**Réglages…**)
- Quit the application

## Timestamp Options

| Option | Values |
|--------|--------|
| Type | Banner Dark, Banner Light, Overlay |
| Position | Top, Bottom |
| Font Size | 8-72px |
| Text Color | White, Black, Gray, Red, Green, Blue, Yellow, Cyan, Magenta |
| Alignment | Left, Center, Right |
| Style | Bold, Italic, Underline |

## Configuration

The settings window (tray menu > **Réglages…**) has four pages:

- **Général**: shortcuts, launch at Windows startup, reserving the PrintScreen key for Capture Rider (Windows restart required), and the theme (Auto follows Windows, Clair, Sombre)
- **Enregistrement**: save folder (default `Pictures/Screenshots`), PNG (best quality) or JPEG (smaller files), copy to the clipboard, and the confirmation after a capture (with it off, the saved file is shown in Explorer)
- **Horodatage**: the timestamp options with a live preview
- **À propos**: version, privacy policy, licences and source code

File names are generated from the date and time (`2026-12-01T10-24-03_capture.png`); a custom name can be typed in the capture options.

The display typeface, Bricolage Grotesque, is bundled under the SIL Open Font License 1.1 (`src/fonts/OFL.txt`).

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
   when it is higher (the first run goes from 2.0.3 to 2.0.4) (`scripts/release/next-version.sh`);
2. stamps it into `tauri.conf.json` and `Cargo.toml` (`scripts/release/set-version.sh`), builds the app
   (`npm run tauri build -- --bundles nsis`) and the MSIX (`build-msix.ps1 -SkipBuild -Version X.Y.Z`);
3. pushes the tag and creates the GitHub release with generated notes and three assets:
   `capture-rider-portable-X.Y.Z-win-x64.exe`, `capture-rider-X.Y.Z-win-x64-setup.exe`,
   `capture-rider-X.Y.Z-win-x64.msix`;
4. submits the MSIX to the Microsoft Store (`publish-store.ps1`, msstore CLI). This step is
   non-blocking: if it fails the release stays published and the submission is retried below.

Certification then follows in [Partner Center](https://partner.microsoft.com/dashboard).
The listing (description, screenshots, release notes) is
kept from the previous submission; edit it in Partner Center when needed.

### Other workflows

- **Publish to Microsoft Store** (`.github/workflows/store-publish.yml`): run it by hand with a
  tag (`gh workflow run store-publish.yml -f tag=v2.0.4`) to resubmit the MSIX of an existing
  release. It also runs when a release is published by a person; releases created by the
  workflows themselves (GITHUB_TOKEN) do not trigger it, so nothing is submitted twice.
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

# Manual submission fallback (after `winget install "Microsoft Store Developer CLI"` and `msstore reconfigure`)
.\publish-store.ps1 -MsixPath .\msix-output\CaptureRider_2.0.4.0_x64.msix -AppId <Store ID> [-DryRun]
```

For local testing, sign the MSIX with a self-signed certificate whose subject matches the
manifest publisher, e.g. `signtool sign /fd SHA256 /a /f cert.pfx /p password .\msix-output\CaptureRider_*.msix`.

## Tech Stack

- **Tauri v2**: Lightweight desktop application framework
- **Rust**: Backend for screen capture and image processing
- **HTML/CSS/JS**: Simple frontend UI

## License

ISC

## Contributing

Contributions are welcome! Feel free to open an issue or submit a pull request.
