//! What ties existing installs and the Microsoft Store product to this app.
//!
//! These values must never change, whatever the product is called: changing
//! one would turn an update into a new, side-by-side install.
//! - Tauri `identifier`: settings path (`%APPDATA%\<identifier>`), WebView2
//!   data folder and single-instance key.
//! - WiX `upgradeCode`: lets a new MSI replace the installed one. Tauri derives
//!   its default from `productName`, so it is pinned to the value derived
//!   from the original name.
//! - MSIX `Identity` (name and publisher): set by Partner Center for the Store
//!   product; a package with another identity is a different product.
//! - MSIX `StartupTask` `TaskId`: the user's launch-at-startup choice is
//!   attached to it.

/// Tauri `identifier`.
pub const BUNDLE_IDENTIFIER: &str = "com.pleymor.smartprtscr";

/// WiX upgrade code, derived from the original product name "Smart PrtScr"
/// (`tauri inspect wix-upgrade-code` before the rename).
pub const WIX_UPGRADE_CODE: &str = "1dc4af90-4d16-540c-b843-3fcec5fa2703";

/// MSIX package identity name, reserved in Partner Center.
pub const MSIX_IDENTITY_NAME: &str = "Pleymor.smart-prtscr";

/// MSIX package publisher, assigned by Partner Center.
pub const MSIX_PUBLISHER: &str = "CN=B79D1225-9D8B-4940-8036-D7FDBD5EA2D3";

#[cfg(test)]
mod tests {
    use super::*;

    fn tauri_conf() -> serde_json::Value {
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap()
    }

    const MANIFEST: &str = include_str!("../AppxManifest.xml");

    #[test]
    fn tauri_identifier_is_kept_so_settings_and_single_instance_survive() {
        assert_eq!(tauri_conf()["identifier"], BUNDLE_IDENTIFIER);
    }

    #[test]
    fn msi_upgrade_code_is_pinned_so_the_new_msi_replaces_the_old_one() {
        assert_eq!(
            tauri_conf()["bundle"]["windows"]["wix"]["upgradeCode"],
            WIX_UPGRADE_CODE,
            "without a pinned upgradeCode, renaming productName makes the MSI \
             install next to the existing one"
        );
    }

    #[test]
    fn msix_identity_is_kept_so_the_store_update_reaches_existing_users() {
        assert!(MANIFEST.contains(&format!(r#"Name="{}""#, MSIX_IDENTITY_NAME)));
        assert!(MANIFEST.contains(&format!(r#"Publisher="{}""#, MSIX_PUBLISHER)));
    }
}
