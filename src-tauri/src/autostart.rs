//! Launch at Windows startup.
//!
//! Two install flavours need two mechanisms:
//! - MSIX (Microsoft Store) package: writes to `HKCU\...\Run` from a packaged
//!   process are virtualized into the package's private registry hive, so
//!   Windows never sees them at logon. Packaged apps must declare a
//!   `windows.startupTask` extension in `AppxManifest.xml` and toggle it with
//!   the `Windows.ApplicationModel.StartupTask` API.
//! - MSI/NSIS install: a `HKCU\...\Run` value whose executable path is quoted
//!   (the default install folder contains spaces), plus the Task Manager
//!   "StartupApproved" flag.

/// Must match the `TaskId` of the `desktop:StartupTask` in `AppxManifest.xml`.
pub const STARTUP_TASK_ID: &str = "SmartPrtScrStartup";

/// Name of the `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` value.
pub const RUN_VALUE_NAME: &str = "capture-rider";

/// Run value name written before the rename (by Smart PrtScr and by
/// tauri-plugin-autostart). Renamed to `RUN_VALUE_NAME` at startup.
pub const LEGACY_RUN_VALUE_NAME: &str = "smart-prtscr";

/// Argument passed when launched at logon.
pub const STARTUP_ARG: &str = "--autostart";

/// Errors the user can act on, as message keys (src/i18n/locales).
pub const ERR_DISABLED_BY_USER: &str = "autostart.disabledByUser";
pub const ERR_DISABLED_BY_POLICY: &str = "autostart.disabledByPolicy";

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Backend {
    /// MSIX package: `Windows.ApplicationModel.StartupTask`.
    StartupTask,
    /// Classic install: `HKCU\...\Run` registry value.
    RunKey,
}

pub fn backend_for(is_packaged: bool) -> Backend {
    if is_packaged {
        Backend::StartupTask
    } else {
        Backend::RunKey
    }
}

/// Command line stored in the Run key: executable path always quoted.
pub fn run_key_command(exe_path: &str, args: &[&str]) -> String {
    let mut cmd = format!("\"{}\"", exe_path.trim_matches('"'));
    for arg in args {
        cmd.push(' ');
        cmd.push_str(arg);
    }
    cmd
}

/// Executable file name of the app before it became Capture Rider.
pub const LEGACY_EXE_NAME: &str = "smart-prtscr.exe";

/// Executable path at the start of a Run command line, quoted or not
/// (tauri-plugin-autostart wrote it unquoted, spaces included).
pub fn run_command_exe(cmd: &str) -> &str {
    let cmd = cmd.trim();
    if let Some(rest) = cmd.strip_prefix('"') {
        return rest.split('"').next().unwrap_or(rest);
    }
    match cmd.to_ascii_lowercase().find(".exe") {
        Some(i) => &cmd[..i + ".exe".len()],
        None => cmd.split(' ').next().unwrap_or(cmd),
    }
}

/// The command to write back into the Run value when it no longer starts this
/// app: after the rename (`smart-prtscr.exe` in `...\Smart PrtScr\`, or an old
/// `smart-prtscr-portable-*.exe`) or when
/// it points at an executable that no longer exists. A value that starts
/// another existing Capture Rider (an installed copy, while a dev build runs)
/// is left alone. `None` when nothing has to change.
pub fn migrated_run_command(
    stored: &str,
    current_exe: &str,
    stored_exe_exists: bool,
) -> Option<String> {
    let stored_exe = run_command_exe(stored);
    if stored_exe.eq_ignore_ascii_case(current_exe.trim_matches('"')) {
        return None;
    }
    let file_name = stored_exe
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(stored_exe)
        .to_ascii_lowercase();
    // smart-prtscr.exe (installers) or smart-prtscr-portable-<v>-win-x64.exe.
    let legacy = file_name.starts_with(LEGACY_EXE_NAME.trim_end_matches(".exe"))
        && file_name.ends_with(".exe");
    if legacy || !stored_exe_exists {
        Some(run_key_command(current_exe, &[STARTUP_ARG]))
    } else {
        None
    }
}

/// What to do with the Run values at startup.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct RunValueMigration {
    /// Command to write under `RUN_VALUE_NAME`.
    pub write: Option<String>,
    /// Copy the `StartupApproved` flag (the Task Manager on/off choice) of the
    /// legacy value to `RUN_VALUE_NAME`.
    pub move_approved: bool,
    /// Delete the legacy value and its `StartupApproved` flag.
    pub delete_legacy: bool,
}

/// Plans the rename of the pre-rename Run value (`legacy`) to `RUN_VALUE_NAME`
/// (`current`, if already there), and the repair of the command it holds
/// (see `migrated_run_command`). Launch at startup stays on when it was on.
pub fn plan_run_value_migration(
    legacy: Option<&str>,
    current: Option<&str>,
    current_exe: &str,
    exe_exists: impl Fn(&str) -> bool,
) -> RunValueMigration {
    let repaired =
        |cmd: &str| migrated_run_command(cmd, current_exe, exe_exists(run_command_exe(cmd)));
    match (legacy, current) {
        (Some(old), None) => RunValueMigration {
            write: Some(repaired(old).unwrap_or_else(|| old.to_string())),
            move_approved: true,
            delete_legacy: true,
        },
        // Both present: the new value is the one the app maintains.
        (Some(_), Some(cmd)) => RunValueMigration {
            write: repaired(cmd),
            move_approved: false,
            delete_legacy: true,
        },
        (None, Some(cmd)) => RunValueMigration {
            write: repaired(cmd),
            ..Default::default()
        },
        (None, None) => RunValueMigration::default(),
    }
}

/// `StartupApproved\Run` binary value: first byte even (02) = enabled,
/// odd (03) = disabled by the user in Task Manager.
pub fn startup_approved_is_enabled(bytes: &[u8]) -> bool {
    bytes.first().map(|b| b % 2 == 0).unwrap_or(true)
}

#[cfg(target_os = "windows")]
mod imp {
    use super::*;
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE};
    use winreg::{RegKey, RegValue};

    const RUN_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const APPROVED_KEY: &str =
        "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

    pub fn is_packaged() -> bool {
        use windows::Win32::Foundation::APPMODEL_ERROR_NO_PACKAGE;
        use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
        let mut len: u32 = 0;
        let rc = unsafe { GetCurrentPackageFullName(&mut len, windows::core::PWSTR::null()) };
        rc != APPMODEL_ERROR_NO_PACKAGE
    }

    // ---- MSIX StartupTask -------------------------------------------------

    /// WinRT calls need an initialized apartment: run them on a dedicated MTA thread.
    fn with_startup_task<T: Send + 'static>(
        f: impl FnOnce(&windows::ApplicationModel::StartupTask) -> windows::core::Result<T>
            + Send
            + 'static,
    ) -> Result<T, String> {
        std::thread::spawn(move || -> Result<T, String> {
            use windows::ApplicationModel::StartupTask;
            use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
            unsafe {
                let _ = RoInitialize(RO_INIT_MULTITHREADED);
            }
            let task = StartupTask::GetAsync(&windows::core::HSTRING::from(STARTUP_TASK_ID))
                .and_then(|op| op.get())
                .map_err(|e| format!("StartupTask '{}' unavailable: {}", STARTUP_TASK_ID, e))?;
            f(&task).map_err(|e| e.to_string())
        })
        .join()
        .map_err(|_| "StartupTask thread panicked".to_string())?
    }

    fn task_enabled(state: windows::ApplicationModel::StartupTaskState) -> bool {
        use windows::ApplicationModel::StartupTaskState;
        state == StartupTaskState::Enabled || state == StartupTaskState::EnabledByPolicy
    }

    fn startup_task_set(enabled: bool) -> Result<bool, String> {
        use windows::ApplicationModel::StartupTaskState;
        let state = with_startup_task(move |task| {
            if enabled {
                task.RequestEnableAsync()?.get()
            } else {
                task.Disable()?;
                task.State()
            }
        })?;
        if enabled && state == StartupTaskState::DisabledByUser {
            // Message keys, translated by the caller (i18n::localize_error).
            return Err(ERR_DISABLED_BY_USER.to_string());
        }
        if enabled && state == StartupTaskState::DisabledByPolicy {
            return Err(ERR_DISABLED_BY_POLICY.to_string());
        }
        Ok(task_enabled(state))
    }

    // ---- Run key ------------------------------------------------------------

    pub(crate) fn run_key_is_enabled() -> Result<bool, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let present = hkcu
            .open_subkey_with_flags(RUN_KEY, KEY_READ)
            .map_err(|e| e.to_string())?
            .get_value::<String, _>(RUN_VALUE_NAME)
            .is_ok();
        let approved = hkcu
            .open_subkey_with_flags(APPROVED_KEY, KEY_READ)
            .ok()
            .and_then(|k| k.get_raw_value(RUN_VALUE_NAME).ok())
            .map(|v| startup_approved_is_enabled(&v.bytes))
            .unwrap_or(true);
        Ok(present && approved)
    }

    pub(crate) fn run_key_set(enabled: bool) -> Result<bool, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let run = hkcu
            .open_subkey_with_flags(RUN_KEY, KEY_SET_VALUE)
            .map_err(|e| e.to_string())?;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let cmd = run_key_command(&exe.to_string_lossy(), &[STARTUP_ARG]);
            run.set_value(RUN_VALUE_NAME, &cmd)
                .map_err(|e| e.to_string())?;
            // Clear a previous "disabled in Task Manager" flag.
            if let Ok(approved) = hkcu.open_subkey_with_flags(APPROVED_KEY, KEY_SET_VALUE) {
                let mut bytes = vec![0u8; 12];
                bytes[0] = 0x02;
                let _ = approved.set_raw_value(
                    RUN_VALUE_NAME,
                    &RegValue {
                        vtype: winreg::enums::RegType::REG_BINARY,
                        bytes,
                    },
                );
            }
        } else {
            match run.delete_value(RUN_VALUE_NAME) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.to_string()),
            }
            // A pre-rename value would still start the app at logon.
            let _ = run.delete_value(LEGACY_RUN_VALUE_NAME);
            if let Ok(approved) = hkcu.open_subkey_with_flags(APPROVED_KEY, KEY_SET_VALUE) {
                let _ = approved.delete_value(RUN_VALUE_NAME);
                let _ = approved.delete_value(LEGACY_RUN_VALUE_NAME);
            }
        }
        run_key_is_enabled()
    }

    /// Renames the pre-rename Run value to `RUN_VALUE_NAME`, moving its
    /// `StartupApproved` flag (enabled or disabled in Task Manager) with it,
    /// and points the value at this executable when it still starts the
    /// pre-rename `smart-prtscr.exe` or a missing file (see
    /// `plan_run_value_migration`). Returns true when it changed anything.
    pub(crate) fn migrate_run_value_to(current_exe: &str) -> Result<bool, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let run = hkcu
            .open_subkey_with_flags(RUN_KEY, KEY_READ | KEY_SET_VALUE)
            .map_err(|e| e.to_string())?;
        let legacy = run.get_value::<String, _>(LEGACY_RUN_VALUE_NAME).ok();
        let current = run.get_value::<String, _>(RUN_VALUE_NAME).ok();
        let plan = plan_run_value_migration(legacy.as_deref(), current.as_deref(), current_exe, |p| {
            std::path::Path::new(p).exists()
        });
        // New value first: launch at startup is never lost halfway.
        if let Some(cmd) = &plan.write {
            run.set_value(RUN_VALUE_NAME, cmd).map_err(|e| e.to_string())?;
        }
        if plan.delete_legacy {
            if let Ok(approved) = hkcu.open_subkey_with_flags(APPROVED_KEY, KEY_READ | KEY_SET_VALUE) {
                if plan.move_approved {
                    match approved.get_raw_value(LEGACY_RUN_VALUE_NAME) {
                        Ok(flag) => approved
                            .set_raw_value(RUN_VALUE_NAME, &flag)
                            .map_err(|e| e.to_string())?,
                        // No flag: enabled. Drop any stale one under the new name.
                        Err(_) => {
                            let _ = approved.delete_value(RUN_VALUE_NAME);
                        }
                    }
                }
                let _ = approved.delete_value(LEGACY_RUN_VALUE_NAME);
            }
            match run.delete_value(LEGACY_RUN_VALUE_NAME) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.to_string()),
            }
        }
        Ok(plan != RunValueMigration::default())
    }

    /// Startup step for installer builds (the Store build uses its
    /// StartupTask, which survives the update by its TaskId).
    pub fn migrate_run_value() -> Result<bool, String> {
        if is_packaged() {
            return Ok(false);
        }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        migrate_run_value_to(&exe.to_string_lossy())
    }

    // ---- Public API -----------------------------------------------------------

    pub fn is_enabled() -> Result<bool, String> {
        match backend_for(is_packaged()) {
            Backend::StartupTask => with_startup_task(|task| task.State()).map(task_enabled),
            Backend::RunKey => run_key_is_enabled(),
        }
    }

    /// Returns the effective state after the change.
    pub fn set_enabled(enabled: bool) -> Result<bool, String> {
        match backend_for(is_packaged()) {
            Backend::StartupTask => startup_task_set(enabled),
            Backend::RunKey => run_key_set(enabled),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn is_packaged() -> bool {
        false
    }

    pub fn is_enabled() -> Result<bool, String> {
        Ok(false)
    }

    pub fn set_enabled(_enabled: bool) -> Result<bool, String> {
        Err("Launch at startup is only supported on Windows".to_string())
    }

    pub fn migrate_run_value() -> Result<bool, String> {
        Ok(false)
    }
}

pub use imp::{is_enabled, is_packaged, migrate_run_value, set_enabled};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packaged_app_uses_startup_task_not_run_key() {
        assert_eq!(backend_for(true), Backend::StartupTask);
        assert_eq!(backend_for(false), Backend::RunKey);
    }

    #[test]
    fn run_key_command_quotes_paths_with_spaces() {
        assert_eq!(
            run_key_command(
                r"C:\Program Files\Smart PrtScr\smart-prtscr.exe",
                &[STARTUP_ARG]
            ),
            r#""C:\Program Files\Smart PrtScr\smart-prtscr.exe" --autostart"#
        );
        // Already-quoted input is not double-quoted.
        assert_eq!(
            run_key_command(r#""C:\a b\x.exe""#, &[]),
            r#""C:\a b\x.exe""#
        );
    }

    const NEW_EXE: &str = r"C:\Users\u\AppData\Local\Capture Rider\capture-rider.exe";

    #[test]
    fn run_command_exe_reads_quoted_and_unquoted_commands() {
        assert_eq!(
            run_command_exe(r#""C:\Program Files\Smart PrtScr\smart-prtscr.exe" --autostart"#),
            r"C:\Program Files\Smart PrtScr\smart-prtscr.exe"
        );
        // tauri-plugin-autostart wrote the path unquoted, spaces included.
        assert_eq!(
            run_command_exe(r"C:\Program Files\Smart PrtScr\smart-prtscr.exe --autostart"),
            r"C:\Program Files\Smart PrtScr\smart-prtscr.exe"
        );
        assert_eq!(run_command_exe(r"C:\a\B.EXE"), r"C:\a\B.EXE");
    }

    #[test]
    fn run_value_of_the_old_install_is_pointed_at_the_new_executable() {
        // Upgrade over Smart PrtScr: the old exe is gone (NSIS hook or MSI upgrade).
        let stored = r#""C:\Users\u\AppData\Local\Smart PrtScr\smart-prtscr.exe" --autostart"#;
        assert_eq!(
            migrated_run_command(stored, NEW_EXE, false),
            Some(run_key_command(NEW_EXE, &[STARTUP_ARG]))
        );
        // Old exe still on disk (legacy install not removed): migrate anyway,
        // otherwise the old app starts at logon and holds the single instance.
        assert_eq!(
            migrated_run_command(stored, NEW_EXE, true),
            Some(run_key_command(NEW_EXE, &[STARTUP_ARG]))
        );
        // Old portable build, still on disk (release asset name).
        let portable = r#""C:\Users\u\Downloads\smart-prtscr-portable-2.0.3-win-x64.exe" --autostart"#;
        assert_eq!(
            migrated_run_command(portable, NEW_EXE, true),
            Some(run_key_command(NEW_EXE, &[STARTUP_ARG]))
        );
        // Unquoted command written by tauri-plugin-autostart.
        let unquoted = r"C:\Program Files\Smart PrtScr\smart-prtscr.exe";
        assert_eq!(
            migrated_run_command(unquoted, NEW_EXE, false),
            Some(run_key_command(NEW_EXE, &[STARTUP_ARG]))
        );
    }

    #[test]
    fn run_value_pointing_at_a_missing_executable_is_repaired() {
        let stored = r#""D:\Moved\Capture Rider\capture-rider.exe" --autostart"#;
        assert_eq!(
            migrated_run_command(stored, NEW_EXE, false),
            Some(run_key_command(NEW_EXE, &[STARTUP_ARG]))
        );
    }

    #[test]
    fn run_value_is_left_alone_when_it_already_starts_a_live_capture_rider() {
        // Already current (case-insensitive, Windows paths).
        let current = run_key_command(&NEW_EXE.to_uppercase(), &[STARTUP_ARG]);
        assert_eq!(migrated_run_command(&current, NEW_EXE, true), None);
        // Another existing Capture Rider (a dev build must not steal the value
        // from the installed app).
        let installed = run_key_command(NEW_EXE, &[STARTUP_ARG]);
        let dev = r"C:\src\capture-rider\target\debug\capture-rider.exe";
        assert_eq!(migrated_run_command(&installed, dev, true), None);
    }

    const OLD_CMD: &str = r#""C:\Users\u\AppData\Local\Smart PrtScr\smart-prtscr.exe" --autostart"#;

    #[test]
    fn legacy_run_value_is_renamed_and_keeps_launch_at_startup_on() {
        let plan = plan_run_value_migration(Some(OLD_CMD), None, NEW_EXE, |_| false);
        assert_eq!(
            plan,
            RunValueMigration {
                write: Some(run_key_command(NEW_EXE, &[STARTUP_ARG])),
                move_approved: true,
                delete_legacy: true,
            }
        );
        // A legacy value that already starts this executable (the NSIS hook
        // rewrote it) is renamed as is.
        let rewritten = run_key_command(NEW_EXE, &[STARTUP_ARG]);
        let plan = plan_run_value_migration(Some(&rewritten), None, NEW_EXE, |_| true);
        assert_eq!(plan.write, Some(rewritten));
        assert!(plan.move_approved && plan.delete_legacy);
    }

    #[test]
    fn legacy_run_value_is_dropped_when_the_new_one_exists() {
        let current = run_key_command(NEW_EXE, &[STARTUP_ARG]);
        let plan = plan_run_value_migration(Some(OLD_CMD), Some(&current), NEW_EXE, |_| true);
        assert_eq!(
            plan,
            RunValueMigration { write: None, move_approved: false, delete_legacy: true }
        );
    }

    #[test]
    fn without_a_legacy_value_only_the_command_is_repaired() {
        assert_eq!(
            plan_run_value_migration(None, None, NEW_EXE, |_| true),
            RunValueMigration::default(),
            "launch at startup off: nothing is written"
        );
        let current = run_key_command(NEW_EXE, &[STARTUP_ARG]);
        assert_eq!(
            plan_run_value_migration(None, Some(&current), NEW_EXE, |_| true),
            RunValueMigration::default()
        );
        let moved = r#""D:\Moved\Capture Rider\capture-rider.exe" --autostart"#;
        assert_eq!(
            plan_run_value_migration(None, Some(moved), NEW_EXE, |_| false).write,
            Some(current)
        );
    }

    #[test]
    fn run_value_names() {
        assert_eq!(RUN_VALUE_NAME, "capture-rider");
        assert_eq!(LEGACY_RUN_VALUE_NAME, "smart-prtscr");
    }

    #[test]
    fn startup_approved_flag_is_decoded() {
        assert!(startup_approved_is_enabled(&[
            0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
        ]));
        assert!(!startup_approved_is_enabled(&[
            0x03, 0, 0, 0, 0x10, 0x20, 0, 0, 0, 0, 0, 0
        ]));
        assert!(startup_approved_is_enabled(&[]));
    }

    /// Real registry round-trip for the MSI/NSIS flavour. Writes then removes the
    /// `capture-rider` value under HKCU\...\Run. Run explicitly:
    /// `cargo test --lib -- --ignored run_key_roundtrip`
    #[cfg(target_os = "windows")]
    #[test]
    #[ignore = "modifies HKCU Run of the current user"]
    fn run_key_roundtrip_on_this_machine() {
        use winreg::enums::HKEY_CURRENT_USER;
        let run = winreg::RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
            .unwrap();
        assert!(
            run.get_value::<String, _>(RUN_VALUE_NAME).is_err(),
            "precondition: no existing '{}' Run value",
            RUN_VALUE_NAME
        );

        assert!(imp::run_key_set(true).unwrap());
        let value: String = run.get_value(RUN_VALUE_NAME).unwrap();
        println!("Run value written: {}", value);
        let exe = std::env::current_exe().unwrap();
        assert_eq!(
            value,
            run_key_command(&exe.to_string_lossy(), &[STARTUP_ARG])
        );
        assert!(value.starts_with('"'));
        assert!(imp::run_key_is_enabled().unwrap());

        assert!(!imp::run_key_set(false).unwrap());
        assert!(run.get_value::<String, _>(RUN_VALUE_NAME).is_err());
        assert!(!imp::run_key_is_enabled().unwrap());
    }

    /// Real registry migration of a pre-rename Run value, keeping a "disabled
    /// in Task Manager" flag. Writes then removes the `smart-prtscr` and
    /// `capture-rider` values.
    /// Run explicitly: `cargo test --lib -- --ignored run_value_migration`
    #[cfg(target_os = "windows")]
    #[test]
    #[ignore = "modifies HKCU Run of the current user"]
    fn run_value_migration_on_this_machine() {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_ALL_ACCESS};
        use winreg::{RegKey, RegValue};
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let run = hkcu
            .open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Run", KEY_ALL_ACCESS)
            .unwrap();
        for name in [RUN_VALUE_NAME, LEGACY_RUN_VALUE_NAME] {
            assert!(
                run.get_value::<String, _>(name).is_err(),
                "precondition: no existing '{}' Run value",
                name
            );
        }
        let (approved, _) = hkcu
            .create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run")
            .unwrap();
        let disabled = vec![0x03u8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

        run.set_value(LEGACY_RUN_VALUE_NAME, &OLD_CMD).unwrap();
        approved
            .set_raw_value(
                LEGACY_RUN_VALUE_NAME,
                &RegValue { vtype: winreg::enums::RegType::REG_BINARY, bytes: disabled.clone() },
            )
            .unwrap();

        let exe = NEW_EXE;
        let migrated = imp::migrate_run_value_to(exe);
        let value: Result<String, _> = run.get_value(RUN_VALUE_NAME);
        let legacy: Result<String, _> = run.get_value(LEGACY_RUN_VALUE_NAME);
        let flag = approved.get_raw_value(RUN_VALUE_NAME).map(|v| v.bytes);
        let legacy_flag = approved.get_raw_value(LEGACY_RUN_VALUE_NAME);
        let again = imp::migrate_run_value_to(exe);
        for name in [RUN_VALUE_NAME, LEGACY_RUN_VALUE_NAME] {
            let _ = run.delete_value(name);
            let _ = approved.delete_value(name);
        }

        assert!(migrated.unwrap());
        assert_eq!(value.unwrap(), run_key_command(exe, &[STARTUP_ARG]));
        assert!(legacy.is_err(), "the legacy value is removed");
        assert_eq!(flag.unwrap(), disabled, "the Task Manager choice is kept");
        assert!(legacy_flag.is_err(), "the legacy flag is removed");
        assert!(!again.unwrap(), "a migrated value is left alone");
    }

    #[test]
    fn nsis_hooks_remove_the_legacy_install_and_migrate_the_run_value() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(
            conf["bundle"]["windows"]["nsis"]["installerHooks"],
            "windows/installer-hooks.nsh"
        );
        let hooks = include_str!("../windows/installer-hooks.nsh");
        assert!(hooks.contains(&format!(r#"!define RUN_VALUE_NAME "{}""#, RUN_VALUE_NAME)));
        assert!(hooks.contains(&format!(
            r#"!define LEGACY_RUN_VALUE_NAME "{}""#,
            LEGACY_RUN_VALUE_NAME
        )));
        assert!(hooks.contains(&format!(r#"!define LEGACY_EXE "{}""#, LEGACY_EXE_NAME)));
        assert!(hooks.contains(r#"--autostart'"#));
        assert_eq!(STARTUP_ARG, "--autostart");
        for hook in ["NSIS_HOOK_PREINSTALL", "NSIS_HOOK_POSTINSTALL", "NSIS_HOOK_POSTUNINSTALL"] {
            assert!(hooks.contains(&format!("!macro {}", hook)), "missing {}", hook);
        }
    }

    #[test]
    fn msix_manifest_declares_the_startup_task() {
        let manifest = include_str!("../AppxManifest.xml");
        assert!(
            manifest.contains(r#"Category="windows.startupTask""#),
            "AppxManifest.xml must declare a windows.startupTask extension, otherwise the \
             Store build can never start with Windows"
        );
        assert!(
            manifest.contains(&format!(r#"TaskId="{}""#, STARTUP_TASK_ID)),
            "StartupTask TaskId in AppxManifest.xml must equal STARTUP_TASK_ID"
        );
        // Startup task kept: the user's on/off choice is attached to the TaskId.
        assert_eq!(STARTUP_TASK_ID, "SmartPrtScrStartup");
        assert!(manifest.contains(r#"DisplayName="Capture Rider" />"#));
        assert_eq!(manifest.matches(r#"Executable="capture-rider.exe""#).count(), 2);
        assert!(!manifest.contains(LEGACY_EXE_NAME));
    }
}
