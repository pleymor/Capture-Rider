- write commit messages and code in english
- don't mention claude in commit messages
- the app is called Capture Rider (formerly Smart PrtScr). Never change the identity values kept from the old name (MSIX Identity and Publisher, Tauri identifier, WiX upgradeCode, StartupTask TaskId, the `smart-prtscr` Run value, the `smart-prtscr.theme` key): existing installs and the Store product depend on them. See src-tauri/src/identity.rs

## Release

- Releases go through GitHub Actions (see README "Releasing"): run **Bump & Release**
  (`.github/workflows/bump.yml`, input `bump` = patch|minor|major). It tags `vX.Y.Z`, builds
  portable exe + NSIS setup + MSIX on Windows, creates the GitHub release and submits the MSIX
  to the Microsoft Store. Retry a Store submission with **Publish to Microsoft Store**
  (`store-publish.yml`, input `tag`).
- The version source of truth is the git tag; `src-tauri/tauri.conf.json` and `Cargo.toml` are stamped in CI only
  (`scripts/release/set-version.sh`), do not bump versions in commits. `AppxManifest.xml`
  keeps `Version="0.0.0.0"`, stamped by `build-msix.ps1`.
- Don't push, tag or run release workflows without explicit demand.
- Secrets: `MICROSOFT_STORE_TENANT_ID`, `MICROSOFT_STORE_CLIENT_ID`, `MICROSOFT_STORE_CLIENT_SECRET`;
  variables: `STORE_APP_ID` (required), `STORE_SELLER_ID` (optional). The Store ID is never hardcoded.
