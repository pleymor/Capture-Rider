use ab_glyph::{Font, FontArc, PxScale};
use chrono::Local;
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use imageproc::drawing::draw_text_mut;
use screenshots::Screen;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Cursor;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::env;
use tauri::{
    image::Image,
    menu::{IconMenuItemBuilder, MenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Listener, Manager, Runtime, State, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_store::StoreExt;
use arboard::{Clipboard, ImageData};

mod autostart;
mod desktop;
mod i18n;
#[cfg(test)]
mod identity;

use desktop::{MonitorCapture, MonitorRegion, Rect};


#[cfg(target_os = "windows")]
use winreg::enums::*;
#[cfg(target_os = "windows")]
use winreg::RegKey;

// Global hotkey handler for Windows (Win+Shift+PrintScreen works in fullscreen games)
#[cfg(target_os = "windows")]
mod keyboard_hook {
    use super::*;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, GetMessageW, RegisterClassW,
        TranslateMessage, DispatchMessageW, DestroyWindow, PostMessageW,
        WNDCLASSW, MSG, WM_HOTKEY, WM_QUIT, WINDOW_EX_STYLE, WINDOW_STYLE,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_WIN, MOD_SHIFT, MOD_NOREPEAT,
    };
    use windows::core::PCWSTR;
    use std::sync::OnceLock;
    use std::sync::atomic::{AtomicIsize, Ordering};

    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    static HOOK_HWND: AtomicIsize = AtomicIsize::new(0);

    const VK_SNAPSHOT: u32 = 0x2C;
    const HOTKEY_WIN_SHIFT_PRTSCR: i32 = 1;
    const HOTKEY_PRTSCR: i32 = 2;

    unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if msg == WM_HOTKEY {
            let hotkey_id = wparam.0 as i32;
            if hotkey_id == HOTKEY_WIN_SHIFT_PRTSCR || hotkey_id == HOTKEY_PRTSCR {
                println!("[HOTKEY] Capture hotkey pressed (id={})", hotkey_id);
                if let Some(app) = APP_HANDLE.get() {
                    let _ = app.emit("trigger-capture", ());
                }
            }
            return LRESULT(0);
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    pub fn start_hook(app: AppHandle) {
        let _ = APP_HANDLE.set(app);

        std::thread::spawn(|| {
            unsafe {
                let class_name: Vec<u16> = "CaptureRiderHotkey\0".encode_utf16().collect();
                let wc = WNDCLASSW {
                    lpfnWndProc: Some(wnd_proc),
                    lpszClassName: PCWSTR(class_name.as_ptr()),
                    ..Default::default()
                };
                RegisterClassW(&wc);

                let hwnd = CreateWindowExW(
                    WINDOW_EX_STYLE::default(),
                    PCWSTR(class_name.as_ptr()),
                    PCWSTR::null(),
                    WINDOW_STYLE::default(),
                    0, 0, 0, 0,
                    HWND(-3isize as *mut std::ffi::c_void), // HWND_MESSAGE
                    None,
                    None,
                    None,
                ).unwrap();

                // Store HWND for cleanup
                HOOK_HWND.store(hwnd.0 as isize, Ordering::SeqCst);

                // Win+Shift+PrintScreen (works in fullscreen games)
                if RegisterHotKey(hwnd, HOTKEY_WIN_SHIFT_PRTSCR, MOD_WIN | MOD_SHIFT | MOD_NOREPEAT, VK_SNAPSHOT).is_ok() {
                    println!("[HOTKEY] Win+Shift+PrintScreen registered");
                }

                // PrintScreen alone (for normal desktop use)
                if RegisterHotKey(hwnd, HOTKEY_PRTSCR, MOD_NOREPEAT, VK_SNAPSHOT).is_ok() {
                    println!("[HOTKEY] PrintScreen registered");
                }

                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }

                let _ = UnregisterHotKey(hwnd, HOTKEY_WIN_SHIFT_PRTSCR);
                let _ = UnregisterHotKey(hwnd, HOTKEY_PRTSCR);
                let _ = DestroyWindow(hwnd);
            }
        });
    }

    pub fn stop_hook() {
        let hwnd_val = HOOK_HWND.load(Ordering::SeqCst);
        if hwnd_val != 0 {
            unsafe {
                let hwnd = HWND(hwnd_val as *mut std::ffi::c_void);
                let _ = PostMessageW(hwnd, WM_QUIT, WPARAM(0), LPARAM(0));
            }
        }
    }
}

/// What a click on the tray icon does (the options stay reachable from the
/// right-click menu, "Options").
#[derive(Debug, PartialEq, Eq)]
enum TrayClickAction {
    StartCapture,
}

fn tray_click_action(button: MouseButton, state: MouseButtonState) -> Option<TrayClickAction> {
    match (button, state) {
        (MouseButton::Left, MouseButtonState::Up) => Some(TrayClickAction::StartCapture),
        _ => None,
    }
}

/// One entry of the tray menu (None in TRAY_MENU is a separator).
pub struct TrayEntry {
    pub id: &'static str,
    /// Message key of the label (src/i18n/locales).
    pub key: &'static str,
    pub icon: &'static str,
}

/// Capturer first with its shortcut, then the folder, the settings and Quitter.
pub const TRAY_MENU: [Option<TrayEntry>; 6] = [
    Some(TrayEntry { id: "capture", key: "action.capture", icon: "capture" }),
    Some(TrayEntry { id: "folder", key: "tray.folder", icon: "folder" }),
    None,
    Some(TrayEntry { id: "open", key: "tray.settings", icon: "general" }),
    None,
    Some(TrayEntry { id: "quit", key: "tray.quit", icon: "quit" }),
];

/// Label of a tray entry in `lang`. Text after a tab is drawn by Windows as
/// the shortcut column; it is only a hint (the shortcut is the global hotkey).
fn tray_label(entry: &TrayEntry, lang: &str) -> String {
    let label = i18n::t(lang, entry.key);
    if entry.id == "capture" {
        format!("{}\t{}", label, i18n::t(lang, "key.prtscr"))
    } else {
        label
    }
}

/// The stored language setting: "auto" or a language code.
fn language_setting<R: Runtime>(app: &AppHandle<R>) -> String {
    let stored = app
        .store("settings.json")
        .ok()
        .and_then(|store| store.get("language"))
        .and_then(|v| v.as_str().map(|s| s.to_string()));
    i18n::normalize_setting(stored.as_deref())
}

/// The language the interface shows now.
fn current_language<R: Runtime>(app: &AppHandle<R>) -> &'static str {
    i18n::resolve(&language_setting(app), &i18n::system_languages())
}

/// Strings injected into a new window before its page loads.
fn i18n_script<R: Runtime>(app: &AppHandle<R>) -> String {
    let setting = language_setting(app);
    i18n::boot_script(&i18n::payload(&setting, i18n::resolve(&setting, &i18n::system_languages())))
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
enum TrayIconTheme {
    Light,
    Dark,
}

/// Menu icon colours for the Windows app theme (`AppsUseLightTheme`:
/// 1 light, 0 dark; missing on old Windows, whose menus are light).
fn tray_icon_theme(apps_use_light_theme: Option<u32>) -> TrayIconTheme {
    match apps_use_light_theme {
        Some(0) => TrayIconTheme::Dark,
        _ => TrayIconTheme::Light,
    }
}

static TRAY_THEME_IS_DARK: AtomicBool = AtomicBool::new(false);

fn current_tray_icon_theme() -> TrayIconTheme {
    #[cfg(target_os = "windows")]
    let value = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize")
        .and_then(|key| key.get_value::<u32, _>("AppsUseLightTheme"))
        .ok();
    #[cfg(not(target_os = "windows"))]
    let value = None;
    tray_icon_theme(value)
}

/// Menu icon size in pixels: 16 px scaled to the screen, 16 to 32.
fn tray_icon_size(scale: f64) -> u32 {
    ((16.0 * scale).round() as u32).clamp(16, 32)
}

fn tray_menu_icon(name: &str, theme: TrayIconTheme, scale: f64) -> Option<Image<'static>> {
    let bytes: &[u8] = match (name, theme) {
        ("capture", TrayIconTheme::Light) => include_bytes!("../icons/tray/capture-light.png"),
        ("capture", TrayIconTheme::Dark) => include_bytes!("../icons/tray/capture-dark.png"),
        ("folder", TrayIconTheme::Light) => include_bytes!("../icons/tray/folder-light.png"),
        ("folder", TrayIconTheme::Dark) => include_bytes!("../icons/tray/folder-dark.png"),
        ("general", TrayIconTheme::Light) => include_bytes!("../icons/tray/general-light.png"),
        ("general", TrayIconTheme::Dark) => include_bytes!("../icons/tray/general-dark.png"),
        ("quit", TrayIconTheme::Light) => include_bytes!("../icons/tray/quit-light.png"),
        ("quit", TrayIconTheme::Dark) => include_bytes!("../icons/tray/quit-dark.png"),
        _ => return None,
    };
    let size = tray_icon_size(scale);
    let img = image::load_from_memory(bytes).ok()?
        .resize_exact(size, size, image::imageops::FilterType::Lanczos3)
        .to_rgba8();
    Some(Image::new_owned(img.into_raw(), size, size))
}

fn build_tray_menu<R: Runtime>(app: &AppHandle<R>, theme: TrayIconTheme, lang: &str) -> tauri::Result<tauri::menu::Menu<R>> {
    let scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);
    let mut menu = MenuBuilder::new(app);
    for entry in TRAY_MENU.iter() {
        menu = match entry {
            None => menu.separator(),
            Some(e) => {
                let item = IconMenuItemBuilder::with_id(e.id, tray_label(e, lang));
                let item = match tray_menu_icon(e.icon, theme, scale) {
                    Some(icon) => item.icon(icon),
                    None => item,
                };
                menu.item(&item.build(app)?)
            }
        };
    }
    menu.build()
}

// State structures
#[derive(Clone)]
pub struct RawScreenshot {
    pub data: Vec<u8>,  // RGBA raw data
    pub width: u32,
    pub height: u32,
}

#[derive(Default)]
pub struct AppState {
    pub current_screenshot: Mutex<Option<RawScreenshot>>,
    pub current_screenshot_path: Mutex<Option<String>>, // Temp file path for quick loading via asset protocol
    pub pending_screenshot: Mutex<Option<PendingScreenshot>>,
    /// Last zone selected in the selection window (None until the user selects one).
    pub selection_bounds: Mutex<Option<SelectionBounds>>,
    /// Virtual-desktop rectangle covered by the current capture and by the
    /// selection window (physical pixels, may have negative coordinates).
    pub desktop_bounds: Mutex<Option<Rect>>,
    /// Monitors inside the current capture (image pixels).
    pub monitors: Mutex<Vec<MonitorRegion>>,
    /// Last saved capture, for the toast's Ouvrir, Afficher dans le dossier
    /// and Réessayer la copie.
    pub last_capture: Mutex<Option<LastCapture>>,
    /// What the confirmation toast shows, and the work area it sits in
    /// (physical pixels) with that monitor's scale factor.
    pub toast: Mutex<Option<ToastInfo>>,
    pub toast_area: Mutex<Option<(Rect, f64)>>,
}

pub struct LastCapture {
    pub path: String,
    pub rgba: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Content of the confirmation toast (see src/ui/toast-content.js).
#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct ToastInfo {
    /// "saved", "clipboard-error" or "copied".
    pub kind: String,
    pub path: Option<String>,
    pub filename: Option<String>,
    pub copied: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ClipboardOutcome {
    Copied,
    Failed,
    Disabled,
}

/// Pixels kept after a save: only "Réessayer la copie" needs them, so a
/// capture whose copy did not fail keeps none (a full multi-monitor capture
/// is hundreds of MB uncompressed).
fn retained_pixels(clipboard: ClipboardOutcome, rgba: Vec<u8>) -> Vec<u8> {
    if clipboard == ClipboardOutcome::Failed {
        rgba
    } else {
        Vec::new()
    }
}

/// Frees the pixels kept for a clipboard retry; the path stays for Ouvrir and
/// Afficher dans le dossier.
fn release_capture_pixels(state: &AppState) {
    if let Some(last) = state.last_capture.lock().unwrap().as_mut() {
        last.rgba = Vec::new();
    }
}

/// Toast after a save: shown when the confirmation is on, and always for a
/// clipboard error (the file is saved, but the user expects the copy).
fn toast_after_save(path: &str, filename: &str, clipboard: ClipboardOutcome, confirm: bool) -> Option<ToastInfo> {
    let kind = match (clipboard, confirm) {
        (ClipboardOutcome::Failed, _) => "clipboard-error",
        (_, true) => "saved",
        (_, false) => return None,
    };
    Some(ToastInfo {
        kind: kind.to_string(),
        path: Some(path.to_string()),
        filename: Some(filename.to_string()),
        copied: clipboard == ClipboardOutcome::Copied,
    })
}

fn toast_after_copy(confirm: bool) -> Option<ToastInfo> {
    confirm.then(|| ToastInfo { kind: "copied".to_string(), path: None, filename: None, copied: true })
}

/// Without the toast, the saved file is shown in Explorer, as before.
fn opens_explorer_after_save(confirm: bool) -> bool {
    !confirm
}

/// Top-left corner of a toast window of `size` (physical pixels) in the
/// bottom-right corner of `work_area`. The page keeps its own margins.
fn toast_position(work_area: Rect, size: (u32, u32)) -> (i32, i32) {
    (
        work_area.x + work_area.width as i32 - size.0 as i32,
        work_area.y + work_area.height as i32 - size.1 as i32,
    )
}

/// Toast window width in logical pixels: a 450 px card plus the page margins.
const TOAST_WIDTH: f64 = 482.0;

#[derive(Clone)]
pub struct PendingScreenshot {
    pub image_data: Vec<u8>,
    pub default_filename: String,
}

// Serializable structures
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct TimestampOptions {
    pub enabled: bool,
    #[serde(rename = "fontSize")]
    pub font_size: u32,
    #[serde(rename = "type")]
    pub display_type: String,
    #[serde(rename = "textColor")]
    pub text_color: String,
    #[serde(rename = "textAlign")]
    pub text_align: String,
    pub position: String,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
}

impl Default for TimestampOptions {
    fn default() -> Self {
        Self {
            enabled: true,
            font_size: 14,
            display_type: "banner-dark".to_string(),
            text_color: "white".to_string(),
            text_align: "center".to_string(),
            position: "bottom".to_string(),
            bold: false,
            italic: false,
            underline: false,
        }
    }
}

/// Zone selected in the selection window, in its CSS pixels, with the size of
/// its viewport (needed to convert to image pixels whatever the DPI scale).
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct SelectionBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    #[serde(rename = "viewportWidth")]
    pub viewport_width: f64,
    #[serde(rename = "viewportHeight")]
    pub viewport_height: f64,
}

impl SelectionBounds {
    /// Crop rectangle in the captured image's pixels.
    fn to_image_rect(&self, image_width: u32, image_height: u32) -> Option<(u32, u32, u32, u32)> {
        desktop::selection_to_image_rect(
            (self.x, self.y, self.width, self.height),
            (self.viewport_width, self.viewport_height),
            (image_width, image_height),
        )
    }
}

/// Returned to the selection window: the screenshot to display and where each
/// monitor is inside it.
#[derive(Clone, Serialize, Debug)]
pub struct CaptureInfo {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub monitors: Vec<MonitorRegion>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct SaveData {
    pub filename: String,
    #[serde(rename = "timestampOptions")]
    pub timestamp_options: TimestampOptions,
    #[serde(rename = "imageFormat")]
    pub image_format: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct AllSettings {
    #[serde(rename = "savePath")]
    pub save_path: String,
    #[serde(rename = "autoStart")]
    pub auto_start: bool,
    #[serde(rename = "imageFormat")]
    pub image_format: String,
    #[serde(rename = "windowsPrtScrDisabled")]
    pub windows_prtscr_disabled: bool,
    #[serde(rename = "timestampOptions")]
    pub timestamp_options: TimestampOptions,
    #[serde(rename = "clipboardCopyEnabled")]
    pub clipboard_copy_enabled: bool,
    /// "auto" (follows Windows), "light" or "dark".
    pub theme: String,
    /// "auto" (follows the Windows display language) or a language code.
    pub language: String,
    #[serde(rename = "confirmCapture")]
    pub confirm_capture: bool,
}

/// Theme settings accepted by the settings window; anything else is "auto".
fn normalize_theme(value: Option<&str>) -> &'static str {
    match value {
        Some("light") => "light",
        Some("dark") => "dark",
        _ => "auto",
    }
}

// Get default screenshot path
fn get_default_screenshot_path() -> PathBuf {
    dirs::picture_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Screenshots")
}

// Generate default filename
fn generate_default_filename() -> String {
    Local::now().format("%Y-%m-%dT%H-%M-%S_capture").to_string()
}

// Get text color from name
fn get_text_color(color_name: &str) -> Rgba<u8> {
    match color_name {
        "white" => Rgba([255, 255, 255, 255]),
        "black" => Rgba([0, 0, 0, 255]),
        "gray" => Rgba([128, 128, 128, 255]),
        "red" => Rgba([255, 0, 0, 255]),
        "green" => Rgba([0, 255, 0, 255]),
        "blue" => Rgba([0, 0, 255, 255]),
        "yellow" => Rgba([255, 255, 0, 255]),
        "cyan" => Rgba([0, 255, 255, 255]),
        "magenta" => Rgba([255, 0, 255, 255]),
        _ => Rgba([255, 255, 255, 255]),
    }
}

// Get banner color
fn get_banner_color(display_type: &str) -> Rgba<u8> {
    if display_type == "banner-light" {
        Rgba([245, 245, 245, 255])
    } else {
        Rgba([51, 51, 51, 255])
    }
}

// Result of timestamp processing: encoded bytes for file + RGBA for clipboard
struct ProcessedImage {
    encoded_bytes: Vec<u8>,
    rgba_pixels: Vec<u8>,
    width: u32,
    height: u32,
}

// Add timestamp to image - returns both encoded format and raw RGBA
/// `pattern`: chrono date format of the interface language
/// (i18n::timestamp_pattern), the one the preview uses.
fn add_timestamp_to_image(
    image_data: &[u8],
    options: &TimestampOptions,
    format: &str,
    pattern: &str,
) -> Result<ProcessedImage, String> {
    let img = image::load_from_memory(image_data).map_err(|e| e.to_string())?;
    let mut rgba_img = img.to_rgba8();
    let (width, height) = rgba_img.dimensions();

    if !options.enabled {
        let rgba_pixels = rgba_img.as_raw().clone();
        let encoded_bytes = encode_image(&DynamicImage::ImageRgba8(rgba_img), format)?;
        return Ok(ProcessedImage { encoded_bytes, rgba_pixels, width, height });
    }

    let timestamp = Local::now().format(pattern).to_string();
    let banner_height = (options.font_size + 20).max(30);
    let text_color = get_text_color(&options.text_color);

    // Load embedded font using ab_glyph
    let font_data = include_bytes!("../fonts/arial.ttf");
    let font = FontArc::try_from_slice(font_data).map_err(|e| e.to_string())?;
    let scale = PxScale::from(options.font_size as f32);

    let is_overlay = options.display_type == "overlay";

    if is_overlay {
        // Overlay mode: draw text directly on image
        let text_y = if options.position == "top" {
            10
        } else {
            (height as i32) - (options.font_size as i32) - 10
        };

        let text_width = get_text_width(&font, scale, &timestamp);
        let text_x = match options.text_align.as_str() {
            "left" => 10,
            "right" => width as i32 - text_width - 10,
            _ => (width as i32 - text_width) / 2,
        };

        draw_text_mut(&mut rgba_img, text_color, text_x, text_y, scale, &font, &timestamp);
        let rgba_pixels = rgba_img.as_raw().clone();
        let encoded_bytes = encode_image(&DynamicImage::ImageRgba8(rgba_img), format)?;
        Ok(ProcessedImage { encoded_bytes, rgba_pixels, width, height })
    } else {
        // Banner mode: add banner above or below image
        let new_height = height + banner_height;
        let mut new_img = RgbaImage::new(width, new_height);

        let banner_color = get_banner_color(&options.display_type);
        let (img_y, banner_y) = if options.position == "top" {
            (banner_height, 0)
        } else {
            (0, height)
        };

        // Draw banner background
        for y in banner_y..(banner_y + banner_height) {
            for x in 0..width {
                new_img.put_pixel(x, y, banner_color);
            }
        }

        // Copy original image
        for y in 0..height {
            for x in 0..width {
                new_img.put_pixel(x, y + img_y, *rgba_img.get_pixel(x, y));
            }
        }

        // Calculate text position
        let text_width = get_text_width(&font, scale, &timestamp);
        let padding = 20;
        let text_x = match options.text_align.as_str() {
            "left" => padding,
            "right" => width as i32 - text_width - padding,
            _ => (width as i32 - text_width) / 2,
        };
        let text_y = banner_y as i32 + (banner_height as i32 - options.font_size as i32) / 2;

        draw_text_mut(&mut new_img, text_color, text_x, text_y, scale, &font, &timestamp);
        let rgba_pixels = new_img.as_raw().clone();
        let encoded_bytes = encode_image(&DynamicImage::ImageRgba8(new_img), format)?;
        Ok(ProcessedImage { encoded_bytes, rgba_pixels, width, height: new_height })
    }
}

fn get_text_width(font: &FontArc, scale: PxScale, text: &str) -> i32 {
    let mut width = 0.0;
    for c in text.chars() {
        let glyph_id = font.glyph_id(c);
        let h_advance = font.h_advance_unscaled(glyph_id);
        width += h_advance * scale.x / font.height_unscaled();
    }
    width as i32
}

fn encode_image(img: &DynamicImage, format: &str) -> Result<Vec<u8>, String> {
    let mut buffer = Cursor::new(Vec::new());
    let img_format = if format == "png" {
        ImageFormat::Png
    } else {
        ImageFormat::Jpeg
    };
    img.write_to(&mut buffer, img_format).map_err(|e| e.to_string())?;
    Ok(buffer.into_inner())
}

// Copy image to system clipboard from raw RGBA data
fn copy_rgba_to_clipboard(pixels: Vec<u8>, width: u32, height: u32) -> Result<(), String> {
    let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
    let img_data = ImageData {
        width: width as usize,
        height: height as usize,
        bytes: std::borrow::Cow::Owned(pixels),
    };
    clipboard.set_image(img_data).map_err(|e| e.to_string())?;
    Ok(())
}

// Tauri commands
#[tauri::command]
async fn get_all_settings(app: AppHandle) -> Result<AllSettings, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    let default_path = get_default_screenshot_path();

    // Save path
    let save_path = store.get("screenshotPath")
        .and_then(|p| p.as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| default_path.to_string_lossy().to_string());

    // Auto start
    let auto_start = autostart::is_enabled().unwrap_or(false);

    // Image format
    let image_format = store.get("imageFormat")
        .and_then(|f| f.as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "jpg".to_string());

    // Windows PrtScr disabled
    #[cfg(target_os = "windows")]
    let windows_prtscr_disabled = {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        hkcu.open_subkey("Control Panel\\Keyboard")
            .and_then(|key| key.get_value::<u32, _>("PrintScreenKeyForSnippingEnabled"))
            .map(|v| v == 0)
            .unwrap_or(false)
    };
    #[cfg(not(target_os = "windows"))]
    let windows_prtscr_disabled = false;

    // Timestamp options
    let timestamp_options = store.get("timestampOptions")
        .and_then(|o| serde_json::from_value(o.clone()).ok())
        .unwrap_or_default();

    // Clipboard copy enabled (default: true)
    let clipboard_copy_enabled = store.get("clipboardCopyEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);

    let theme = normalize_theme(store.get("theme").as_ref().and_then(|v| v.as_str())).to_string();
    let confirm_capture = confirm_capture_enabled(&app);
    let language = language_setting(&app);

    Ok(AllSettings {
        language,
        save_path,
        auto_start,
        image_format,
        windows_prtscr_disabled,
        timestamp_options,
        clipboard_copy_enabled,
        theme,
        confirm_capture,
    })
}

/// "Confirmer l'enregistrement" (default: on).
fn confirm_capture_enabled<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.store("settings.json")
        .ok()
        .and_then(|store| store.get("confirmCapture"))
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

#[tauri::command]
async fn get_confirm_capture(app: AppHandle) -> Result<bool, String> {
    Ok(confirm_capture_enabled(&app))
}

#[tauri::command]
async fn set_confirm_capture(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("confirmCapture", serde_json::json!(enabled));
    store.save().map_err(|e| e.to_string())?;
    Ok(enabled)
}

#[tauri::command]
async fn get_theme(app: AppHandle) -> Result<String, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    Ok(normalize_theme(store.get("theme").as_ref().and_then(|v| v.as_str())).to_string())
}

/// Store the theme and tell every open window (they also cache it locally).
#[tauri::command]
async fn set_theme(app: AppHandle, theme: String) -> Result<String, String> {
    let theme = normalize_theme(Some(&theme)).to_string();
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("theme", serde_json::json!(theme));
    store.save().map_err(|e| e.to_string())?;
    let _ = app.emit("theme-changed", theme.clone());
    Ok(theme)
}

/// The language shown now (a code such as "fr").
#[tauri::command]
async fn get_language(app: AppHandle) -> Result<String, String> {
    Ok(current_language(&app).to_string())
}

/// Store the language setting, rebuild the tray menu and send the new
/// strings to every open window. Returns them for the caller too.
#[tauri::command]
async fn set_language(app: AppHandle, language: String) -> Result<i18n::Payload, String> {
    let setting = i18n::normalize_setting(Some(&language));
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("language", serde_json::json!(setting));
    store.save().map_err(|e| e.to_string())?;
    let lang = i18n::resolve(&setting, &i18n::system_languages());
    apply_tray_language(&app, lang);
    let payload = i18n::payload(&setting, lang);
    let _ = app.emit("language-changed", payload.clone());
    Ok(payload)
}

/// Tray menu and tooltip in `lang`.
fn apply_tray_language<R: Runtime>(app: &AppHandle<R>, lang: &str) {
    if let Some(tray) = app.tray_by_id("main") {
        if let Ok(menu) = build_tray_menu(app, current_tray_icon_theme(), lang) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(i18n::t(lang, "tray.tooltip")));
    }
}

#[tauri::command]
async fn get_save_path(app: AppHandle) -> Result<String, String> {
    println!("[LOG] {} get_save_path called", Local::now().format("%H:%M:%S%.3f"));
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    let default_path = get_default_screenshot_path();

    if let Some(path) = store.get("screenshotPath") {
        if let Some(path_str) = path.as_str() {
            return Ok(path_str.to_string());
        }
    }

    Ok(default_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn set_save_path(app: AppHandle) -> Result<Option<String>, String> {
    // Parent: the capture overlay (always on top) during a capture, else the settings.
    let parent_window = app.get_webview_window("selection")
        .or_else(|| app.get_webview_window("main"));

    // Open folder picker dialog (blocking)
    let mut builder = app.dialog()
        .file()
        .set_title(i18n::t(current_language(&app), "dialog.chooseFolder"));

    // Set parent window if available
    if let Some(ref window) = parent_window {
        builder = builder.set_parent(window);
    }

    let folder = builder.blocking_pick_folder();

    if let Some(path) = folder {
        let path_str = path.to_string();
        let store = app.store("settings.json").map_err(|e| e.to_string())?;
        store.set("screenshotPath", serde_json::json!(path_str));
        store.save().map_err(|e| e.to_string())?;
        Ok(Some(path_str))
    } else {
        Ok(None)
    }
}

#[tauri::command]
async fn reset_save_path(app: AppHandle) -> Result<String, String> {
    let default_path = get_default_screenshot_path();
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    let path_str = default_path.to_string_lossy().to_string();
    store.set("screenshotPath", serde_json::json!(path_str));
    store.save().map_err(|e| e.to_string())?;
    Ok(path_str)
}

#[tauri::command]
async fn get_timestamp_options(app: AppHandle) -> Result<TimestampOptions, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;

    if let Some(options) = store.get("timestampOptions") {
        if let Ok(opts) = serde_json::from_value(options.clone()) {
            return Ok(opts);
        }
    }

    Ok(TimestampOptions::default())
}

#[tauri::command]
async fn set_timestamp_options(app: AppHandle, options: TimestampOptions) -> Result<TimestampOptions, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("timestampOptions", serde_json::to_value(&options).unwrap());
    store.save().map_err(|e| e.to_string())?;
    Ok(options)
}

#[tauri::command]
async fn reset_timestamp_options(app: AppHandle) -> Result<TimestampOptions, String> {
    let defaults = TimestampOptions::default();
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("timestampOptions", serde_json::to_value(&defaults).unwrap());
    store.save().map_err(|e| e.to_string())?;
    Ok(defaults)
}

#[tauri::command]
async fn get_image_format(app: AppHandle) -> Result<String, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;

    if let Some(format) = store.get("imageFormat") {
        if let Some(fmt) = format.as_str() {
            return Ok(fmt.to_string());
        }
    }

    Ok("jpg".to_string())
}

#[tauri::command]
async fn set_image_format(app: AppHandle, format: String) -> Result<String, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("imageFormat", serde_json::json!(format));
    store.save().map_err(|e| e.to_string())?;
    Ok(format)
}

#[tauri::command]
async fn get_clipboard_copy_enabled(app: AppHandle) -> Result<bool, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    Ok(store.get("clipboardCopyEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(true)) // Default: enabled (FR-003)
}

#[tauri::command]
async fn set_clipboard_copy_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("clipboardCopyEnabled", serde_json::json!(enabled));
    store.save().map_err(|e| e.to_string())?;
    Ok(enabled)
}

#[tauri::command]
async fn get_auto_start() -> Result<bool, String> {
    autostart::is_enabled()
}

#[tauri::command]
async fn set_auto_start(app: AppHandle, enabled: bool) -> Result<bool, String> {
    // Returns the effective state, so the checkbox reflects what Windows will do.
    autostart::set_enabled(enabled).map_err(|e| i18n::localize_error(current_language(&app), e))
}

#[cfg(target_os = "windows")]
#[tauri::command]
async fn get_windows_prtscr_disabled() -> Result<bool, String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    match hkcu.open_subkey("Control Panel\\Keyboard") {
        Ok(key) => {
            match key.get_value::<u32, _>("PrintScreenKeyForSnippingEnabled") {
                Ok(value) => Ok(value == 0),
                Err(_) => Ok(false),
            }
        }
        Err(_) => Ok(false),
    }
}

#[cfg(target_os = "windows")]
#[tauri::command]
async fn set_windows_prtscr_disabled(disabled: bool) -> Result<bool, String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu
        .open_subkey_with_flags("Control Panel\\Keyboard", KEY_SET_VALUE)
        .map_err(|e| e.to_string())?;

    let value: u32 = if disabled { 0 } else { 1 };
    key.set_value("PrintScreenKeyForSnippingEnabled", &value)
        .map_err(|e| e.to_string())?;

    Ok(disabled)
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
async fn get_windows_prtscr_disabled() -> Result<bool, String> {
    Ok(false)
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
async fn set_windows_prtscr_disabled(_disabled: bool) -> Result<bool, String> {
    Ok(false)
}

#[tauri::command]
async fn capture_screen(_app: AppHandle, state: State<'_, AppState>) -> Result<CaptureInfo, String> {
    println!("[PERF] {} capture_screen command called", Local::now().format("%H:%M:%S%.3f"));
    // Return the temp file path for asset protocol loading
    let path = state
        .current_screenshot_path
        .lock()
        .unwrap()
        .clone()
        .ok_or("No screenshot available. Capture was not performed before opening selection window.")?;
    let (width, height) = state
        .current_screenshot
        .lock()
        .unwrap()
        .as_ref()
        .map(|r| (r.width, r.height))
        .ok_or("No screenshot available")?;
    let monitors = state.monitors.lock().unwrap().clone();
    println!("[PERF] {} Returning path: {} ({}x{}, {} monitor(s))", Local::now().format("%H:%M:%S%.3f"), path, width, height, monitors.len());
    Ok(CaptureInfo { path, width, height, monitors })
}

#[tauri::command]
async fn process_selection(
    _app: AppHandle,
    state: State<'_, AppState>,
    bounds: SelectionBounds,
) -> Result<(), String> {
    println!("[LOG] {} process_selection called with bounds: {:?}", Local::now().format("%H:%M:%S%.3f"), bounds);
    let current = state.current_screenshot.lock().unwrap();
    let raw = current.as_ref().ok_or("No screenshot available")?;

    // Create image from raw RGBA data
    let img = RgbaImage::from_raw(raw.width, raw.height, raw.data.clone())
        .ok_or("Failed to create image from raw data")?;
    let dynamic_img = DynamicImage::ImageRgba8(img);

    // Crop the image (selection is in CSS pixels of the selection window)
    let (crop_x, crop_y, crop_w, crop_h) = bounds
        .to_image_rect(raw.width, raw.height)
        .ok_or("Empty selection")?;
    let cropped = dynamic_img.crop_imm(crop_x, crop_y, crop_w, crop_h);

    // Convert to PNG bytes for final storage (quality matters here)
    let mut buffer = Cursor::new(Vec::new());
    cropped.write_to(&mut buffer, ImageFormat::Png).map_err(|e| e.to_string())?;
    let cropped_data = buffer.into_inner();

    // Store pending screenshot
    drop(current); // Release lock before acquiring another
    let mut pending = state.pending_screenshot.lock().unwrap();
    *pending = Some(PendingScreenshot {
        image_data: cropped_data,
        default_filename: generate_default_filename(),
    });
    drop(pending); // Release lock

    // Saved or copied next by the overlay (save_screenshot / copy_to_clipboard_only).

    Ok(())
}

#[tauri::command]
async fn save_screenshot(
    app: AppHandle,
    state: State<'_, AppState>,
    data: SaveData,
) -> Result<String, String> {
    println!("[LOG] {} save_screenshot called", Local::now().format("%H:%M:%S%.3f"));
    let pending = {
        let mut lock = state.pending_screenshot.lock().unwrap();
        lock.take()
    };

    let screenshot = pending.ok_or("No pending screenshot")?;

    // Get save path
    let save_path = get_save_path(app.clone()).await?;
    let save_dir = PathBuf::from(&save_path);

    // Create directory if needed
    if !save_dir.exists() {
        fs::create_dir_all(&save_dir).map_err(|e| e.to_string())?;
    }

    // Get timestamp options and format
    let extension = if data.image_format == "png" { "png" } else { "jpg" };
    let filename = format!("{}.{}", data.filename, extension);
    let full_path = save_dir.join(&filename);

    // Apply timestamp
    let processed = add_timestamp_to_image(
        &screenshot.image_data,
        &data.timestamp_options,
        &data.image_format,
        i18n::timestamp_pattern(current_language(&app)),
    )?;

    // Save file
    fs::write(&full_path, &processed.encoded_bytes).map_err(|e| e.to_string())?;
    let full_path_str = full_path.to_string_lossy().to_string();

    // Copy to clipboard if enabled (after successful file save per FR-006)
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    let clipboard_enabled = store.get("clipboardCopyEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(true); // Default: enabled (FR-003)

    let clipboard = if clipboard_enabled {
        // Use raw RGBA directly - no re-decoding needed
        match copy_rgba_to_clipboard(processed.rgba_pixels.clone(), processed.width, processed.height) {
            Ok(()) => {
                println!("[LOG] {} Screenshot copied to clipboard", Local::now().format("%H:%M:%S%.3f"));
                ClipboardOutcome::Copied
            }
            Err(e) => {
                // FR-005: the file is saved; the toast reports the copy error.
                println!("[LOG] {} Clipboard copy failed: {}", Local::now().format("%H:%M:%S%.3f"), e);
                ClipboardOutcome::Failed
            }
        }
    } else {
        ClipboardOutcome::Disabled
    };

    *state.last_capture.lock().unwrap() = Some(LastCapture {
        path: full_path_str.clone(),
        rgba: retained_pixels(clipboard, processed.rgba_pixels),
        width: processed.width,
        height: processed.height,
    });

    // Save settings
    set_timestamp_options(app.clone(), data.timestamp_options).await?;
    set_image_format(app.clone(), data.image_format).await?;

    let confirm = confirm_capture_enabled(&app);
    if let Some(toast) = toast_after_save(&full_path_str, &filename, clipboard, confirm) {
        if let Err(e) = show_toast(&app, toast) {
            println!("[LOG] toast failed: {}", e);
        }
    }

    // Without the toast, show the file in Explorer as before.
    #[cfg(target_os = "windows")]
    if opens_explorer_after_save(confirm) {
        let _ = std::process::Command::new("explorer")
            .args(["/select,", &full_path_str])
            .spawn();
    }

    Ok(full_path_str)
}

// Copy to clipboard only (without saving to disk)
#[tauri::command]
async fn copy_to_clipboard_only(
    app: AppHandle,
    state: State<'_, AppState>,
    timestamp_options: TimestampOptions,
    image_format: String,
) -> Result<(), String> {
    println!("[LOG] {} copy_to_clipboard_only called", Local::now().format("%H:%M:%S%.3f"));

    // Get pending screenshot (don't take ownership yet in case of failure)
    let image_data = {
        let pending = state.pending_screenshot.lock().unwrap();
        let screenshot = pending.as_ref().ok_or("No pending screenshot")?;
        screenshot.image_data.clone()
    };

    // Apply timestamp if enabled (FR-009)
    let pattern = i18n::timestamp_pattern(current_language(&app));
    let processed = add_timestamp_to_image(&image_data, &timestamp_options, &image_format, pattern)?;

    // Copy to clipboard - use raw RGBA directly
    copy_rgba_to_clipboard(processed.rgba_pixels, processed.width, processed.height)?;

    // Success: clear pending screenshot
    {
        let mut pending = state.pending_screenshot.lock().unwrap();
        *pending = None;
    }

    // Save timestamp options for next time
    set_timestamp_options(app.clone(), timestamp_options).await?;
    set_image_format(app.clone(), image_format).await?;

    println!("[LOG] {} Screenshot copied to clipboard (no file saved)", Local::now().format("%H:%M:%S%.3f"));
    if let Some(toast) = toast_after_copy(confirm_capture_enabled(&app)) {
        if let Err(e) = show_toast(&app, toast) {
            println!("[LOG] toast failed: {}", e);
        }
    }
    Ok(())
}

// ── Confirmation toast ──────────────────────────────────────────────────────

/// Work area (physical pixels) and scale of the monitor holding the zone of
/// the current capture, else of the primary monitor.
fn toast_work_area<R: Runtime>(app: &AppHandle<R>) -> Option<(Rect, f64)> {
    let zone_monitor = {
        let state = app.state::<AppState>();
        let bounds = state.selection_bounds.lock().unwrap().clone();
        let desktop = *state.desktop_bounds.lock().unwrap();
        let monitors = state.monitors.lock().unwrap();
        match (bounds, desktop) {
            (Some(b), Some(d)) => b
                .to_image_rect(d.width, d.height)
                .and_then(|crop| desktop::monitor_for_selection(&d, &monitors, crop)),
            _ => None,
        }
    };
    let all = app.available_monitors().unwrap_or_default();
    let found = zone_monitor.and_then(|z| {
        all.into_iter().find(|m| m.position().x == z.x && m.position().y == z.y)
    });
    let monitor = match found {
        Some(m) => m,
        None => app.primary_monitor().ok().flatten()?,
    };
    let area = monitor.work_area();
    Some((
        Rect::new(area.position.x, area.position.y, area.size.width, area.size.height),
        monitor.scale_factor(),
    ))
}

/// Size and place the toast window (height in CSS pixels).
fn place_toast<R: Runtime>(window: &tauri::WebviewWindow<R>, area: (Rect, f64), height: f64) -> Result<(), String> {
    let (work_area, scale) = area;
    let size = ((TOAST_WIDTH * scale).round() as u32, (height * scale).round() as u32);
    let (x, y) = toast_position(work_area, size);
    place_window(window, Rect::new(x, y, size.0, size.1))?;
    // Moving to a monitor with another DPI rescales the window: place it again.
    place_window(window, Rect::new(x, y, size.0, size.1))
}

/// Show (or update) the toast at the corner of the zone's monitor. It never
/// takes the focus and stays out of the taskbar.
fn show_toast<R: Runtime>(app: &AppHandle<R>, info: ToastInfo) -> Result<(), String> {
    let area = toast_work_area(app);
    {
        let state = app.state::<AppState>();
        *state.toast.lock().unwrap() = Some(info.clone());
        *state.toast_area.lock().unwrap() = area;
    }
    if app.get_webview_window("toast").is_some() {
        // The page refits itself (fit_toast) after the update.
        return app.emit_to("toast", "toast-update", info).map_err(|e| e.to_string());
    }
    let window = WebviewWindowBuilder::new(app, "toast", WebviewUrl::App("toast.html".into()))
        .title(format!("Capture Rider · {}", i18n::t(current_language(app), "toast.title")))
        .initialization_script(i18n_script(app))
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .inner_size(TOAST_WIDTH, 150.0)
        // Created off-screen, then moved into place once its height is known.
        .position(-32000.0, -32000.0)
        .build()
        .map_err(|e| e.to_string())?;
    exclude_from_capture(&window);
    Ok(())
}

/// Keep the toast out of screenshots: a capture started while it is shown
/// must not contain it (Windows 10 2004 and later; ignored before).
fn exclude_from_capture<R: Runtime>(window: &tauri::WebviewWindow<R>) {
    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = window.hwnd() {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE};
        unsafe {
            let _ = SetWindowDisplayAffinity(HWND(hwnd.0), WDA_EXCLUDEFROMCAPTURE);
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = window;
}

#[tauri::command]
async fn get_toast(state: State<'_, AppState>) -> Result<Option<ToastInfo>, String> {
    Ok(state.toast.lock().unwrap().clone())
}

/// Called by the toast page once laid out, with its height in CSS pixels.
#[tauri::command]
async fn fit_toast(app: AppHandle, state: State<'_, AppState>, height: f64) -> Result<(), String> {
    let area = *state.toast_area.lock().unwrap();
    let area = match area {
        Some(a) => a,
        None => return Ok(()),
    };
    if let Some(window) = app.get_webview_window("toast") {
        place_toast(&window, area, height.clamp(60.0, 400.0))?;
    }
    Ok(())
}

#[tauri::command]
async fn close_toast(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    *state.toast.lock().unwrap() = None;
    release_capture_pixels(&state);
    if let Some(window) = app.get_webview_window("toast") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn last_capture_path(app: &AppHandle, state: &State<'_, AppState>) -> Result<String, String> {
    state
        .last_capture
        .lock()
        .unwrap()
        .as_ref()
        .map(|c| c.path.clone())
        .ok_or_else(|| i18n::t(current_language(app), "error.noCapture"))
}

/// "Ouvrir": the last saved capture, in the default image viewer.
#[tauri::command]
async fn open_last_capture(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let path = last_capture_path(&app, &state)?;
    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer").arg(&path).spawn().map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "windows"))]
    let _ = path;
    Ok(())
}

/// "Afficher dans le dossier": Explorer with the last capture selected.
#[tauri::command]
async fn show_last_capture_in_folder(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let path = last_capture_path(&app, &state)?;
    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer")
        .args(["/select,", &path])
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "windows"))]
    let _ = path;
    Ok(())
}

/// "Réessayer la copie": copy the last saved capture again. On success the
/// toast becomes the success toast.
#[tauri::command]
async fn retry_clipboard_copy(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let lang = current_language(&app);
    let (pixels, width, height, path) = {
        let last = state.last_capture.lock().unwrap();
        let c = last.as_ref().ok_or_else(|| i18n::t(lang, "error.noCapture"))?;
        if c.rgba.is_empty() {
            return Err(i18n::t(lang, "error.captureGone"));
        }
        (c.rgba.clone(), c.width, c.height, c.path.clone())
    };
    copy_rgba_to_clipboard(pixels, width, height)
        .map_err(|_| i18n::t(lang, "error.clipboardBusy"))?;
    release_capture_pixels(&state);
    let filename = PathBuf::from(&path)
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_default();
    let info = ToastInfo { kind: "saved".to_string(), path: Some(path), filename: Some(filename), copied: true };
    *state.toast.lock().unwrap() = Some(info.clone());
    app.emit_to("toast", "toast-update", info).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_default_filename(state: State<'_, AppState>) -> Result<String, String> {
    println!("[LOG] {} get_default_filename called", Local::now().format("%H:%M:%S%.3f"));
    let pending = state.pending_screenshot.lock().unwrap();
    if let Some(p) = pending.as_ref() {
        Ok(p.default_filename.clone())
    } else {
        Ok(generate_default_filename())
    }
}

#[tauri::command]
async fn get_preview_image(state: State<'_, AppState>) -> Result<String, String> {
    println!("[LOG] {} get_preview_image called", Local::now().format("%H:%M:%S%.3f"));
    let pending = state.pending_screenshot.lock().unwrap();
    let screenshot = pending.as_ref().ok_or("No pending screenshot")?;

    use base64::{Engine as _, engine::general_purpose};
    Ok(general_purpose::STANDARD.encode(&screenshot.image_data))
}

#[tauri::command]
async fn cancel_screenshot(state: State<'_, AppState>) -> Result<(), String> {
    println!("[LOG] {} cancel_screenshot called", Local::now().format("%H:%M:%S%.3f"));
    let mut pending = state.pending_screenshot.lock().unwrap();
    *pending = None;
    drop(pending);
    let mut current = state.current_screenshot.lock().unwrap();
    *current = None;
    drop(current);
    let mut path_cache = state.current_screenshot_path.lock().unwrap();
    *path_cache = None;
    drop(path_cache);
    *state.selection_bounds.lock().unwrap() = None;
    Ok(())
}

/// Capture every connected monitor and compose them into one image covering
/// the whole virtual desktop.
fn capture_desktop() -> Result<desktop::ComposedDesktop, String> {
    let screens = Screen::all().map_err(|e| e.to_string())?;
    let mut captures = Vec::with_capacity(screens.len());
    for screen in &screens {
        let info = screen.display_info;
        let capture = screen.capture().map_err(|e| e.to_string())?;
        let (w, h) = (capture.width(), capture.height());
        let image = RgbaImage::from_raw(w, h, capture.as_raw().to_vec())
            .ok_or("Failed to create image from raw data")?;
        println!(
            "[CAPTURE] monitor id={} at ({}, {}) {}x{} scale={} primary={}",
            info.id, info.x, info.y, w, h, info.scale_factor, info.is_primary
        );
        captures.push(MonitorCapture {
            // Position from the monitor rectangle, size from the actual capture
            // (both physical pixels for a per-monitor DPI aware process).
            rect: Rect::new(info.x, info.y, w, h),
            is_primary: info.is_primary,
            image,
        });
    }
    desktop::compose(&captures).ok_or_else(|| "No screen found".to_string())
}

fn open_selection_window(app: &AppHandle, state: &State<'_, AppState>) -> Result<(), String> {
    use std::time::Instant;
    let start = Instant::now();
    println!("[PERF] {} open_selection_window START", Local::now().format("%H:%M:%S%.3f"));

    let existing = app.get_webview_window("selection");
    if existing.is_some() {
        return Ok(());
    }

    // Capture all screens BEFORE opening the selection window
    let t1 = Instant::now();
    let composed = capture_desktop()?;
    println!("[PERF] {} capture_desktop() took {:?}", Local::now().format("%H:%M:%S%.3f"), t1.elapsed());

    let width = composed.image.width();
    let height = composed.image.height();

    // Write BMP to temp file for fast loading via asset protocol
    let t4 = Instant::now();
    let temp_path = std::env::temp_dir().join("capture-rider-preview.bmp");
    composed.image.save(&temp_path).map_err(|e| e.to_string())?;
    let temp_path_str = temp_path.to_string_lossy().to_string();
    println!("[PERF] {} BMP save to temp file took {:?}", Local::now().format("%H:%M:%S%.3f"), t4.elapsed());

    // Store the screenshot data in state
    {
        let mut current = state.current_screenshot.lock().unwrap();
        *current = Some(RawScreenshot {
            data: composed.image.into_raw(),
            width,
            height,
        });
    }
    {
        let mut path_cache = state.current_screenshot_path.lock().unwrap();
        *path_cache = Some(temp_path_str);
    }
    *state.monitors.lock().unwrap() = composed.monitors;
    println!("[PERF] {} Total before window creation: {:?}", Local::now().format("%H:%M:%S%.3f"), start.elapsed());

    let t6 = Instant::now();
    create_selection_window(app, composed.bounds)?;
    println!("[PERF] {} Window creation took {:?}", Local::now().format("%H:%M:%S%.3f"), t6.elapsed());

    println!("[PERF] {} TOTAL open_selection_window: {:?}", Local::now().format("%H:%M:%S%.3f"), start.elapsed());

    // Window will be shown by frontend after image is loaded (via show_selection_window command)

    Ok(())
}

/// Place a window exactly over `bounds` (physical pixels). Size is applied
/// after the position: moving onto a monitor with another DPI makes Windows
/// rescale the window, which the second call corrects.
fn place_window<R: Runtime>(window: &tauri::WebviewWindow<R>, bounds: Rect) -> Result<(), String> {
    window
        .set_position(tauri::PhysicalPosition::new(bounds.x, bounds.y))
        .map_err(|e| e.to_string())?;
    window
        .set_size(tauri::PhysicalSize::new(bounds.width, bounds.height))
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Create the (hidden) selection window; the frontend shows it once the
/// screenshot is loaded (show_selection_window).
/// The window spans the whole virtual desktop (all monitors), so it is a
/// borderless window placed in physical pixels rather than a fullscreen
/// window, which would only cover one monitor.
fn create_selection_window<R: Runtime>(app: &AppHandle<R>, bounds: Rect) -> Result<(), String> {
    {
        let state = app.state::<AppState>();
        *state.selection_bounds.lock().unwrap() = None;
        *state.desktop_bounds.lock().unwrap() = Some(bounds);
    }
    let window = WebviewWindowBuilder::new(app, "selection", WebviewUrl::App("selection.html".into()))
        .title(format!("Capture Rider · {}", i18n::t(current_language(app), "overlay.title")))
        .initialization_script(i18n_script(app))
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?;
    place_window(&window, bounds)?;

    Ok(())
}

/// Called each time the user selects, moves or resizes the zone: the backend
/// keeps it (the confirmation toast goes to the monitor holding it).
fn on_selection_ready<R: Runtime>(app: &AppHandle<R>, bounds: SelectionBounds) {
    let state = app.state::<AppState>();
    *state.selection_bounds.lock().unwrap() = Some(bounds);
}

#[tauri::command]
async fn selection_ready(app: AppHandle, bounds: SelectionBounds) -> Result<(), String> {
    on_selection_ready(&app, bounds);
    Ok(())
}

/// Logical size of the settings window: 880 x 660 as designed, shrunk to fit
/// the work area (keeping 40 px free), never below 640 x 480. Pages scroll.
fn settings_window_size(work_width: f64, work_height: f64) -> (f64, f64) {
    const MARGIN: f64 = 40.0;
    let w = (work_width - MARGIN).clamp(640.0, 880.0);
    let h = (work_height - MARGIN).clamp(480.0, 660.0);
    (w, h)
}

fn open_main_window(app: &AppHandle) -> Result<(), String> {
    println!("[LOG] {} open_main_window called", Local::now().format("%H:%M:%S%.3f"));
    if let Some(window) = app.get_webview_window("main") {
        window.unminimize().map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let icon_bytes = include_bytes!("../icons/32x32.png");
    let icon = Image::from_bytes(icon_bytes).map_err(|e| e.to_string())?;

    let (width, height) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let area = m.work_area();
            let scale = m.scale_factor();
            settings_window_size(area.size.width as f64 / scale, area.size.height as f64 / scale)
        })
        .unwrap_or((880.0, 660.0));

    // Frameless: the page draws its own title bar (drag region, Réduire,
    // Fermer, which hides the window to the tray).
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Capture Rider")
        .initialization_script(i18n_script(app))
        .icon(icon).map_err(|e| e.to_string())?
        .inner_size(width, height)
        .min_inner_size(640.0, 480.0)
        .resizable(true)
        .decorations(false)
        .center()
        .build()
        .map_err(|e| e.to_string())?;

    Ok(())
}

/// Version and install flavour, for the About page.
#[derive(Clone, Serialize, Debug)]
pub struct AppInfo {
    pub version: String,
    /// Installed from the Microsoft Store (MSIX package).
    pub store: bool,
}

#[tauri::command]
async fn get_app_info(app: AppHandle) -> Result<AppInfo, String> {
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        store: autostart::is_packaged(),
    })
}

/// The only pages the About page may open in the browser.
fn link_url(target: &str) -> Option<&'static str> {
    match target {
        "privacy" => Some("https://github.com/pleymor/Capture-Rider/blob/main/PRIVACY.md"),
        "source" => Some("https://github.com/pleymor/Capture-Rider"),
        _ => None,
    }
}

#[tauri::command]
async fn open_link(app: AppHandle, target: String) -> Result<(), String> {
    let url = link_url(&target).ok_or_else(|| i18n::t(current_language(&app), "error.unknownLink"))?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    let _ = url;
    Ok(())
}

/// "Capturer" in the settings rail: hide the settings first so they are not
/// in the screenshot, then start the capture.
#[tauri::command]
async fn capture_from_settings(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.hide().map_err(|e| e.to_string())?;
        // Let the compositor repaint the desktop without the window.
        tokio_sleep_ms(250).await;
    }
    let result = open_selection_window(&app, &state);
    if result.is_err() {
        // No overlay came up: bring the settings back so the error can show.
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
        }
    }
    result
}

async fn tokio_sleep_ms(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(std::time::Duration::from_millis(ms))
    })
    .await;
}

#[tauri::command]
async fn start_capture(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    println!("[LOG] {} start_capture called", Local::now().format("%H:%M:%S%.3f"));
    open_selection_window(&app, &state)
}

#[tauri::command]
async fn close_window(app: AppHandle, label: String) -> Result<(), String> {
    println!("[LOG] {} close_window called for: {}", Local::now().format("%H:%M:%S%.3f"), label);
    if let Some(window) = app.get_webview_window(&label) {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn hide_window(app: AppHandle, label: String) -> Result<(), String> {
    println!("[LOG] {} hide_window called for: {}", Local::now().format("%H:%M:%S%.3f"), label);
    if let Some(window) = app.get_webview_window(&label) {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn log_message(message: String) -> Result<(), String> {
    println!("[FRONTEND] {} {}", Local::now().format("%H:%M:%S%.3f"), message);
    Ok(())
}

#[tauri::command]
async fn show_selection_window(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    println!("[LOG] {} show_selection_window called", Local::now().format("%H:%M:%S%.3f"));
    if let Some(window) = app.get_webview_window("selection") {
        let bounds = *state.desktop_bounds.lock().unwrap();
        if let Some(bounds) = bounds {
            place_window(&window, bounds)?;
        }
        window.show().map_err(|e| e.to_string())?;
        // Showing can trigger a DPI change; make sure every monitor is still covered.
        if let Some(bounds) = bounds {
            place_window(&window, bounds)?;
        }
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn open_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = open_main_window(app);
        }))
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_all_settings,
            get_theme,
            set_theme,
            get_language,
            set_language,
            get_app_info,
            open_link,
            capture_from_settings,
            get_confirm_capture,
            set_confirm_capture,
            get_toast,
            fit_toast,
            close_toast,
            open_last_capture,
            show_last_capture_in_folder,
            retry_clipboard_copy,
            get_save_path,
            set_save_path,
            reset_save_path,
            get_timestamp_options,
            set_timestamp_options,
            reset_timestamp_options,
            get_image_format,
            set_image_format,
            get_clipboard_copy_enabled,
            set_clipboard_copy_enabled,
            get_auto_start,
            set_auto_start,
            get_windows_prtscr_disabled,
            set_windows_prtscr_disabled,
            capture_screen,
            process_selection,
            save_screenshot,
            copy_to_clipboard_only,
            get_default_filename,
            get_preview_image,
            cancel_screenshot,
            start_capture,
            close_window,
            hide_window,
            open_folder,
            log_message,
            show_selection_window,
            selection_ready,
        ])
        .setup(|app| {
            // Upgrade over Smart PrtScr: keep launch at startup pointing at
            // this executable (installer builds only).
            if let Err(e) = autostart::migrate_run_value() {
                eprintln!("[AUTOSTART] Run value migration failed: {}", e);
            }

            // System tray: left click captures, right click opens the menu.
            let lang = current_language(app.handle());
            let menu = build_tray_menu(app.handle(), current_tray_icon_theme(), lang)?;
            TRAY_THEME_IS_DARK.store(current_tray_icon_theme() == TrayIconTheme::Dark, Ordering::Relaxed);

            let icon_bytes = include_bytes!("../icons/icon.ico");
            let icon = Image::from_bytes(icon_bytes).unwrap();

            let _tray = TrayIconBuilder::with_id("main")
                .icon(icon)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip(i18n::t(lang, "tray.tooltip"))
                .on_menu_event(move |app, event| {
                    match event.id().as_ref() {
                        "open" => {
                            let _ = open_main_window(app);
                        }
                        "capture" => {
                            let state: State<'_, AppState> = app.state();
                            let _ = open_selection_window(app, &state);
                        }
                        "folder" => {
                            let app_clone = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Ok(path) = get_save_path(app_clone).await {
                                    #[cfg(target_os = "windows")]
                                    let _ = std::process::Command::new("explorer")
                                        .arg(&path)
                                        .spawn();
                                    #[cfg(not(target_os = "windows"))]
                                    let _ = path;
                                }
                            });
                        }
                        "quit" => {
                            #[cfg(target_os = "windows")]
                            keyboard_hook::stop_hook();
                            std::process::exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    // The menu follows the Windows theme: refresh its icons
                    // when the pointer reaches the icon, before any click.
                    if let TrayIconEvent::Enter { .. } = event {
                        let theme = current_tray_icon_theme();
                        let dark = theme == TrayIconTheme::Dark;
                        if TRAY_THEME_IS_DARK.swap(dark, Ordering::Relaxed) != dark {
                            if let Ok(menu) = build_tray_menu(tray.app_handle(), theme, current_language(tray.app_handle())) {
                                let _ = tray.set_menu(Some(menu));
                            }
                        }
                    }
                    if let TrayIconEvent::Click { button, button_state, .. } = event {
                        let app = tray.app_handle();
                        if let Some(TrayClickAction::StartCapture) = tray_click_action(button, button_state) {
                            let state: State<'_, AppState> = app.state();
                            let _ = open_selection_window(app, &state);
                        }
                    }
                })
                .build(app)?;

            // Event listener for capture hotkey
            let app_handle = app.handle().clone();
            app.listen("trigger-capture", move |_event| {
                println!("[EVENT] trigger-capture received");
                let state: State<'_, AppState> = app_handle.state();
                if let Some(window) = app_handle.get_webview_window("selection") {
                    let _ = window.emit("capture-full-screen", ());
                } else {
                    let _ = open_selection_window(&app_handle, &state);
                }
            });

            // Start global hotkey handler
            #[cfg(target_os = "windows")]
            keyboard_hook::start_hook(app.handle().clone());

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app_handle, event| {
            // Prevent app from exiting when all windows are closed
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                api.prevent_exit();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_app() -> tauri::App<tauri::test::MockRuntime> {
        tauri::test::mock_builder()
            .plugin(tauri_plugin_store::Builder::default().build())
            .manage(AppState::default())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("mock app")
    }

    #[test]
    fn capture_pixels_are_kept_only_for_a_clipboard_retry() {
        let rgba = vec![1u8; 16];
        assert_eq!(retained_pixels(ClipboardOutcome::Failed, rgba.clone()), rgba);
        assert!(retained_pixels(ClipboardOutcome::Copied, rgba.clone()).is_empty());
        assert!(retained_pixels(ClipboardOutcome::Disabled, rgba).is_empty());
    }

    #[test]
    fn closing_the_toast_releases_the_kept_pixels_but_not_the_path() {
        let app = mock_app();
        let state: State<'_, AppState> = app.state();
        *state.last_capture.lock().unwrap() = Some(LastCapture {
            path: r"C:\shots\a.png".into(), rgba: vec![0u8; 64], width: 4, height: 4,
        });
        release_capture_pixels(&state);
        let last = state.last_capture.lock().unwrap();
        let last = last.as_ref().unwrap();
        assert!(last.rgba.is_empty() && last.rgba.capacity() == 0);
        assert_eq!(last.path, r"C:\shots\a.png");
    }

    /// Real capture on this machine, compared with Windows' virtual-screen
    /// metrics. Run explicitly: `cargo test --lib -- --ignored capture_desktop`
    #[cfg(target_os = "windows")]
    #[test]
    #[ignore = "captures the real screens"]
    fn capture_desktop_covers_the_whole_virtual_screen() {
        use windows::Win32::UI::HiDpi::{
            SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SM_CMONITORS, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN,
            SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
        };
        // Same DPI awareness as the app (set by Tauri at startup).
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        let expected = unsafe {
            Rect::new(
                GetSystemMetrics(SM_XVIRTUALSCREEN),
                GetSystemMetrics(SM_YVIRTUALSCREEN),
                GetSystemMetrics(SM_CXVIRTUALSCREEN) as u32,
                GetSystemMetrics(SM_CYVIRTUALSCREEN) as u32,
            )
        };
        let monitor_count = unsafe { GetSystemMetrics(SM_CMONITORS) } as usize;

        let desktop = capture_desktop().expect("capture");
        println!("virtual screen {:?}, monitors {:?}", desktop.bounds, desktop.monitors);
        assert_eq!(desktop.bounds, expected);
        assert_eq!(desktop.image.dimensions(), (expected.width, expected.height));
        assert_eq!(desktop.monitors.len(), monitor_count);
        assert_eq!(desktop.monitors.iter().filter(|m| m.primary).count(), 1);
    }

    #[test]
    fn selecting_a_zone_stores_it_and_opens_no_other_window() {
        let app = mock_app();
        let handle = app.handle();

        create_selection_window(handle, Rect::new(0, 0, 1920, 1080)).unwrap();
        assert!(handle.get_webview_window("selection").is_some());

        let bounds = SelectionBounds {
            x: 10.0,
            y: 20.0,
            width: 300.0,
            height: 200.0,
            viewport_width: 1920.0,
            viewport_height: 1080.0,
        };
        on_selection_ready(handle, bounds);
        // The capture options live in the overlay: no second window any more.
        assert_eq!(handle.webview_windows().len(), 1);
        let stored = handle.state::<AppState>().selection_bounds.lock().unwrap().clone();
        assert_eq!(stored.map(|b| (b.x, b.y, b.width, b.height)), Some((10.0, 20.0, 300.0, 200.0)));
    }

    #[test]
    fn theme_setting_defaults_to_auto_and_rejects_unknown_values() {
        assert_eq!(normalize_theme(None), "auto");
        assert_eq!(normalize_theme(Some("purple")), "auto");
        assert_eq!(normalize_theme(Some("light")), "light");
        assert_eq!(normalize_theme(Some("dark")), "dark");
        assert_eq!(normalize_theme(Some("auto")), "auto");
    }

    #[test]
    fn a_saved_capture_is_confirmed_when_the_setting_is_on() {
        let toast = toast_after_save("C:\\shots\\a.png", "a.png", ClipboardOutcome::Copied, true).unwrap();
        assert_eq!((toast.kind.as_str(), toast.copied), ("saved", true));
        assert_eq!(toast.path.as_deref(), Some("C:\\shots\\a.png"));
        assert_eq!(toast.filename.as_deref(), Some("a.png"));
        let toast = toast_after_save("C:\\shots\\a.png", "a.png", ClipboardOutcome::Disabled, true).unwrap();
        assert_eq!((toast.kind.as_str(), toast.copied), ("saved", false));
    }

    #[test]
    fn no_toast_when_the_setting_is_off_but_clipboard_errors_are_always_shown() {
        assert!(toast_after_save("a.png", "a.png", ClipboardOutcome::Copied, false).is_none());
        let toast = toast_after_save("a.png", "a.png", ClipboardOutcome::Failed, false).unwrap();
        assert_eq!(toast.kind, "clipboard-error");
        assert_eq!(toast_after_save("a.png", "a.png", ClipboardOutcome::Failed, true).unwrap().kind, "clipboard-error");
    }

    #[test]
    fn explorer_opens_after_saving_only_when_there_is_no_toast() {
        assert!(!opens_explorer_after_save(true));
        assert!(opens_explorer_after_save(false));
    }

    #[test]
    fn a_copy_without_saving_is_confirmed_when_the_setting_is_on() {
        assert_eq!(toast_after_copy(true).map(|t| t.kind), Some("copied".to_string()));
        assert!(toast_after_copy(false).is_none());
    }

    #[test]
    fn the_toast_sits_in_the_bottom_right_corner_of_the_work_area() {
        // Secondary monitor left of the primary, taskbar 48 px at the bottom.
        let work_area = Rect::new(-1920, 0, 1920, 1032);
        assert_eq!(toast_position(work_area, (500, 140)), (-500, 892));
    }

    #[test]
    fn settings_window_is_880_by_660_when_the_screen_allows_it() {
        assert_eq!(settings_window_size(1920.0, 1032.0), (880.0, 660.0));
    }

    #[test]
    fn settings_window_shrinks_on_small_screens_but_keeps_a_usable_minimum() {
        // 1366x768 at 125 %: about 1093x582 logical pixels of work area.
        assert_eq!(settings_window_size(1093.0, 582.0), (880.0, 542.0));
        assert_eq!(settings_window_size(600.0, 400.0), (640.0, 480.0));
    }

    #[test]
    fn only_known_links_can_be_opened_from_the_about_page() {
        assert_eq!(
            link_url("privacy"),
            Some("https://github.com/pleymor/Capture-Rider/blob/main/PRIVACY.md")
        );
        assert_eq!(link_url("source"), Some("https://github.com/pleymor/Capture-Rider"));
        assert_eq!(link_url("file:///C:/Windows/System32/cmd.exe"), None);
    }

    #[test]
    fn tray_menu_puts_capture_first_then_folder_settings_and_quit() {
        let ids: Vec<Option<&str>> = TRAY_MENU.iter().map(|e| e.as_ref().map(|i| i.id)).collect();
        assert_eq!(ids, vec![Some("capture"), Some("folder"), None, Some("open"), None, Some("quit")]);
    }

    fn tray_labels(lang: &str) -> Vec<String> {
        TRAY_MENU.iter().flatten().map(|e| tray_label(e, lang)).collect()
    }

    #[test]
    fn tray_menu_labels_follow_the_interface_language() {
        assert_eq!(
            tray_labels("fr"),
            ["Capturer\tImpr", "Ouvrir le dossier des captures", "Réglages…", "Quitter Capture Rider"]
        );
        assert_eq!(
            tray_labels("en"),
            ["Capture\tPrtScn", "Open the captures folder", "Settings…", "Quit Capture Rider"]
        );
        assert!(tray_labels("de")[0].ends_with("\tDruck"));
        for lang in i18n::languages().iter().map(|l| l.code.as_str()) {
            let labels = tray_labels(lang);
            // Translated (not a key), with the shortcut column and the brand.
            assert!(labels.iter().all(|l| !l.is_empty() && !l.starts_with("tray.")), "{lang}");
            assert!(labels[0].contains('\t'), "{lang}");
            assert!(labels[3].contains("Capture Rider"), "{lang}");
            assert!(i18n::t(lang, "tray.tooltip").starts_with("Capture Rider"), "{lang}");
        }
        assert_ne!(tray_labels("ru"), tray_labels("en"));
    }

    #[test]
    fn the_language_setting_defaults_to_auto() {
        let app = mock_app();
        assert_eq!(language_setting(app.handle()), "auto");
        assert!(i18n_script(app.handle()).contains("\"setting\":\"auto\""));
    }

    #[test]
    fn the_banner_uses_the_date_format_it_is_given() {
        let mut png = Vec::new();
        DynamicImage::ImageRgba8(RgbaImage::new(400, 100))
            .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
            .unwrap();
        let out = add_timestamp_to_image(&png, &TimestampOptions::default(), "png", "%d.%m.%Y %H:%M:%S").unwrap();
        assert_eq!((out.width, out.height), (400, 134));
    }

    #[test]
    fn tray_menu_icons_follow_the_windows_app_theme() {
        assert_eq!(tray_icon_theme(Some(1)), TrayIconTheme::Light);
        assert_eq!(tray_icon_theme(Some(0)), TrayIconTheme::Dark);
        // Unknown (older Windows): menus are light.
        assert_eq!(tray_icon_theme(None), TrayIconTheme::Light);
    }

    #[test]
    fn tray_menu_icons_are_scaled_to_the_screen() {
        assert_eq!(tray_icon_size(1.0), 16);
        assert_eq!(tray_icon_size(1.5), 24);
        assert_eq!(tray_icon_size(2.0), 32);
        assert_eq!(tray_icon_size(3.0), 32);
    }

    #[test]
    fn every_tray_menu_icon_decodes_in_both_themes() {
        for item in TRAY_MENU.iter().flatten() {
            for theme in [TrayIconTheme::Light, TrayIconTheme::Dark] {
                let icon = tray_menu_icon(item.icon, theme, 1.5).expect("icon");
                assert_eq!((icon.width(), icon.height()), (24, 24));
            }
        }
    }

    #[test]
    fn tray_left_click_starts_a_capture() {
        assert_eq!(
            tray_click_action(MouseButton::Left, MouseButtonState::Up),
            Some(TrayClickAction::StartCapture)
        );
    }

    #[test]
    fn tray_other_clicks_do_nothing_so_the_right_click_menu_shows() {
        assert_eq!(tray_click_action(MouseButton::Left, MouseButtonState::Down), None);
        assert_eq!(tray_click_action(MouseButton::Right, MouseButtonState::Up), None);
        assert_eq!(tray_click_action(MouseButton::Middle, MouseButtonState::Up), None);
    }
}
