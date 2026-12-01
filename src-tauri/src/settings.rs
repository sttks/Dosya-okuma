//! Per-computer settings, kept in the app's own config folder (not in OneDrive),
//! because each computer has its own role: only one of them downloads.
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub archive_dir: String,
    pub is_downloader: bool,
    pub yargipro_path: String,
    /// Folder where Yargı PRO keeps downloaded cases (its "Avukat UYAP" folder or the one above it).
    pub yargipro_dir: String,
    pub add_cover_page: bool,
    pub demo: bool,
    /// Folder on this computer with client papers (powers of attorney etc.).
    pub clients_dir: String,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Option<Settings> {
    let p = file(app).ok()?;
    let s = std::fs::read_to_string(p).ok()?;
    serde_json::from_str(&s).ok()
}

pub fn save(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let p = file(app)?;
    std::fs::write(p, serde_json::to_vec_pretty(s).unwrap()).map_err(|e| e.to_string())
}

/// Per-computer "last opened" times, so the "yeni" marks are personal to each computer.
pub fn seen_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(file(app)?.with_file_name("seen.json"))
}
