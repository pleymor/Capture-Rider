//! Interface language. The strings are the JSON modules of the frontend
//! (src/i18n/locales/<code>.json, French source, English fallback), embedded
//! here for what the backend shows itself: tray menu and tooltip, the folder
//! dialog, error messages. The same rules as src/ui/i18n.js: a chosen
//! language wins, "auto" follows the Windows display languages, else English.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Language {
    pub code: String,
    /// The language under its own name.
    pub name: String,
    /// "ltr" or "rtl".
    pub dir: String,
    /// chrono pattern of the timestamp drawn on captures.
    pub timestamp: String,
    /// Store / MSIX resource language tag.
    pub store: String,
}

#[derive(Deserialize)]
struct Registry {
    languages: Vec<Language>,
}

const REGISTRY: &str = include_str!("../../src/i18n/languages.json");

const LOCALES: [(&str, &str); 20] = [
    ("en", include_str!("../../src/i18n/locales/en.json")),
    ("zh", include_str!("../../src/i18n/locales/zh.json")),
    ("hi", include_str!("../../src/i18n/locales/hi.json")),
    ("es", include_str!("../../src/i18n/locales/es.json")),
    ("fr", include_str!("../../src/i18n/locales/fr.json")),
    ("ar", include_str!("../../src/i18n/locales/ar.json")),
    ("bn", include_str!("../../src/i18n/locales/bn.json")),
    ("ru", include_str!("../../src/i18n/locales/ru.json")),
    ("pt", include_str!("../../src/i18n/locales/pt.json")),
    ("ur", include_str!("../../src/i18n/locales/ur.json")),
    ("id", include_str!("../../src/i18n/locales/id.json")),
    ("de", include_str!("../../src/i18n/locales/de.json")),
    ("ja", include_str!("../../src/i18n/locales/ja.json")),
    ("sw", include_str!("../../src/i18n/locales/sw.json")),
    ("mr", include_str!("../../src/i18n/locales/mr.json")),
    ("te", include_str!("../../src/i18n/locales/te.json")),
    ("tr", include_str!("../../src/i18n/locales/tr.json")),
    ("ta", include_str!("../../src/i18n/locales/ta.json")),
    ("vi", include_str!("../../src/i18n/locales/vi.json")),
    ("ko", include_str!("../../src/i18n/locales/ko.json")),
];

pub const FALLBACK: &str = "en";

pub fn languages() -> &'static [Language] {
    static L: OnceLock<Vec<Language>> = OnceLock::new();
    L.get_or_init(|| {
        serde_json::from_str::<Registry>(REGISTRY)
            .expect("src/i18n/languages.json")
            .languages
    })
}

fn language(code: &str) -> Option<&'static Language> {
    languages().iter().find(|l| l.code == code)
}

fn locales() -> &'static HashMap<&'static str, Map<String, Value>> {
    static M: OnceLock<HashMap<&'static str, Map<String, Value>>> = OnceLock::new();
    M.get_or_init(|| {
        LOCALES
            .iter()
            .map(|(code, json)| (*code, serde_json::from_str(json).expect("locale JSON")))
            .collect()
    })
}

/// The stored setting: a supported language code, else "auto".
pub fn normalize_setting(value: Option<&str>) -> String {
    match value {
        Some(v) if language(v).is_some() => v.to_string(),
        _ => "auto".to_string(),
    }
}

/// Language shown for `setting`, with `system` the preferred Windows display
/// languages (BCP-47 tags, most preferred first).
pub fn resolve(setting: &str, system: &[String]) -> &'static str {
    if let Some(l) = language(setting) {
        return &l.code;
    }
    for tag in system {
        let primary = tag.to_lowercase().split(['-', '_']).next().unwrap_or("").to_string();
        if let Some(l) = language(&primary) {
            return &l.code;
        }
    }
    &language(FALLBACK).expect("English").code
}

/// The user's preferred Windows display languages.
#[cfg(target_os = "windows")]
pub fn system_languages() -> Vec<String> {
    use windows::core::PWSTR;
    use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
    let mut count = 0u32;
    let mut len = 0u32;
    unsafe {
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, PWSTR::null(), &mut len).is_err() || len == 0 {
            return Vec::new();
        }
        let mut buf = vec![0u16; len as usize];
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, PWSTR(buf.as_mut_ptr()), &mut len).is_err() {
            return Vec::new();
        }
        parse_multi_sz(&buf)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn system_languages() -> Vec<String> {
    ["LANGUAGE", "LC_ALL", "LANG"]
        .iter()
        .filter_map(|v| std::env::var(v).ok())
        .flat_map(|v| v.split(':').map(|s| s.split('.').next().unwrap_or("").to_string()).collect::<Vec<_>>())
        .filter(|s| !s.is_empty() && s != "C" && s != "POSIX")
        .collect()
}

/// "fr-FR\0en-US\0\0" -> ["fr-FR", "en-US"].
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn parse_multi_sz(buf: &[u16]) -> Vec<String> {
    buf.split(|c| *c == 0)
        .filter(|s| !s.is_empty())
        .map(String::from_utf16_lossy)
        .collect()
}

fn message(lang: &str, key: &str) -> Option<&'static str> {
    let get = |code: &str| locales().get(code).and_then(|m| m.get(key)).and_then(|v| v.as_str());
    get(lang).or_else(|| get(FALLBACK))
}

/// The message `key` in `lang` (English when missing there, the key itself
/// when missing everywhere).
pub fn t(lang: &str, key: &str) -> String {
    message(lang, key).unwrap_or(key).to_string()
}

/// `t` with {name} placeholders filled.
#[cfg(test)]
pub fn tf(lang: &str, key: &str, vars: &[(&str, &str)]) -> String {
    let mut s = t(lang, key);
    for (name, value) in vars {
        s = s.replace(&format!("{{{}}}", name), value);
    }
    s
}

/// A backend error that is a message key (e.g. from autostart) in `lang`;
/// any other text is returned as is.
pub fn localize_error(lang: &str, error: String) -> String {
    match message(lang, &error) {
        Some(m) => m.to_string(),
        None => error,
    }
}

/// Timestamp pattern (chrono) of `lang`.
pub fn timestamp_pattern(lang: &str) -> &'static str {
    language(lang).map(|l| l.timestamp.as_str()).unwrap_or("%d/%m/%Y %H:%M:%S")
}

/// What a window needs to show `lang`: sent with "language-changed" and
/// injected before each page loads (window.__CAPTURE_RIDER_I18N__).
#[derive(Clone, Debug, Serialize)]
pub struct Payload {
    pub setting: String,
    pub lang: String,
    pub dir: String,
    pub languages: Vec<Language>,
    pub messages: Map<String, Value>,
    pub fallback: Map<String, Value>,
}

pub fn payload(setting: &str, lang: &str) -> Payload {
    let l = language(lang).or_else(|| language(FALLBACK)).expect("English");
    Payload {
        setting: normalize_setting(Some(setting)),
        lang: l.code.clone(),
        dir: l.dir.clone(),
        languages: languages().to_vec(),
        messages: locales().get(l.code.as_str()).cloned().unwrap_or_default(),
        fallback: if l.code == FALLBACK { Map::new() } else { locales()[FALLBACK].clone() },
    }
}

pub fn boot_script(p: &Payload) -> String {
    format!(
        "window.__CAPTURE_RIDER_I18N__ = {};",
        serde_json::to_string(p).expect("payload JSON")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sys(tags: &[&str]) -> Vec<String> {
        tags.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn the_twenty_languages_of_pdf_rider_load() {
        let codes: Vec<&str> = languages().iter().map(|l| l.code.as_str()).collect();
        assert_eq!(
            codes,
            ["en", "zh", "hi", "es", "fr", "ar", "bn", "ru", "pt", "ur", "id", "de", "ja", "sw", "mr", "te", "tr", "ta", "vi", "ko"]
        );
        for code in codes {
            assert!(locales().contains_key(code), "{code}");
        }
    }

    #[test]
    fn every_locale_has_the_keys_of_the_french_source() {
        let fr = &locales()["fr"];
        for (code, m) in locales() {
            for key in fr.keys() {
                assert!(m.contains_key(key), "{code}: {key}");
            }
            assert_eq!(m.len(), fr.len(), "{code}");
        }
    }

    #[test]
    fn auto_follows_windows_then_english() {
        assert_eq!(resolve("auto", &sys(&["fr-FR"])), "fr");
        assert_eq!(resolve("auto", &sys(&["fr-CA", "en-US"])), "fr");
        assert_eq!(resolve("auto", &sys(&["nl-NL"])), "en");
        assert_eq!(resolve("auto", &sys(&["nl-NL", "de-DE"])), "de");
        assert_eq!(resolve("auto", &sys(&[])), "en");
        assert_eq!(resolve("auto", &sys(&["zh-Hans-CN"])), "zh");
        assert_eq!(resolve("auto", &sys(&["pt-BR"])), "pt");
        assert_eq!(resolve("ja", &sys(&["fr-FR"])), "ja");
        assert_eq!(resolve("klingon", &sys(&["ru-RU"])), "ru");
    }

    #[test]
    fn the_setting_is_auto_or_a_supported_language() {
        assert_eq!(normalize_setting(None), "auto");
        assert_eq!(normalize_setting(Some("auto")), "auto");
        assert_eq!(normalize_setting(Some("xx")), "auto");
        assert_eq!(normalize_setting(Some("ar")), "ar");
    }

    #[test]
    fn windows_language_lists_are_split() {
        let buf: Vec<u16> = "fr-FR\0en-US\0\0".encode_utf16().collect();
        assert_eq!(parse_multi_sz(&buf), vec!["fr-FR".to_string(), "en-US".to_string()]);
    }

    #[test]
    fn messages_fall_back_to_english_then_the_key() {
        assert_eq!(t("fr", "action.save"), "Enregistrer");
        assert_eq!(t("en", "action.save"), "Save");
        assert_eq!(t("xx", "action.save"), "Save");
        assert_eq!(t("fr", "no.such.key"), "no.such.key");
        assert_eq!(tf("en", "settings.error.notSaved", &[("error", "disk full")]), "The setting could not be saved: disk full");
    }

    #[test]
    fn autostart_error_keys_are_translated() {
        assert_eq!(
            localize_error("fr", "autostart.disabledByPolicy".into()),
            "Le démarrage automatique est bloqué par une stratégie système."
        );
        assert_eq!(localize_error("fr", "Access denied (os error 5)".into()), "Access denied (os error 5)");
    }

    #[test]
    fn the_payload_carries_direction_and_fallback() {
        let p = payload("auto", "ar");
        assert_eq!((p.setting.as_str(), p.lang.as_str(), p.dir.as_str()), ("auto", "ar", "rtl"));
        assert!(p.messages.contains_key("action.save"));
        assert!(p.fallback.contains_key("action.save"));
        let p = payload("en", "en");
        assert_eq!(p.dir, "ltr");
        assert!(p.fallback.is_empty());
        assert!(boot_script(&p).starts_with("window.__CAPTURE_RIDER_I18N__ = {"));
    }

    #[test]
    fn timestamps_follow_the_language() {
        assert_eq!(timestamp_pattern("fr"), "%d/%m/%Y %H:%M:%S");
        assert_eq!(timestamp_pattern("de"), "%d.%m.%Y %H:%M:%S");
        assert_eq!(timestamp_pattern("en"), "%m/%d/%Y %I:%M:%S %p");
    }
}
