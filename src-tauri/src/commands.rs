//! Commands the window calls. Long work runs on a worker thread so the window stays responsive.
use crate::archive::{self, Index, IndexCase};
use crate::settings::{self, Settings};
use crate::yargipro::{self as yp, Yp};
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

fn archive_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let s = settings::load(app).unwrap_or_default();
    if s.archive_dir.trim().is_empty() {
        return Err("Arşiv klasörü seçilmemiş. Ayarlar'dan seçin.".into());
    }
    let p = PathBuf::from(s.archive_dir.trim());
    std::fs::create_dir_all(&p).map_err(|e| format!("Arşiv klasörü açılamadı: {e}"))?;
    Ok(p)
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn load_settings(app: AppHandle) -> Value {
    match settings::load(&app) {
        Some(s) => serde_json::to_value(s).unwrap(),
        None => serde_json::json!({ "addCoverPage": true }),
    }
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    settings::save(&app, &settings)
}

#[tauri::command]
pub fn suggest_archive_dir() -> String {
    ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"]
        .iter()
        .find_map(|v| std::env::var(v).ok())
        .map(|od| Path::new(&od).join("Dosya Masası").to_string_lossy().into_owned())
        .unwrap_or_default()
}

#[tauri::command]
pub async fn load_archive(app: AppHandle) -> Result<Vec<archive::ViewCase>, String> {
    let dir = archive_dir(&app)?;
    let seen = settings::seen_file(&app)?;
    blocking(move || archive::view(&dir, &seen)).await
}

#[tauri::command]
pub fn mark_seen(app: AppHandle, case_ref: String) -> Result<(), String> {
    archive::mark_seen(&settings::seen_file(&app)?, &case_ref)
}

#[tauri::command]
pub fn mark_printed(app: AppHandle, doc_ids: Vec<String>) -> Result<(), String> {
    archive::add_printed(&archive_dir(&app)?, &doc_ids)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStatus {
    found: bool,
    app_open: bool,
    logged_in: bool,
    full_access: bool,
    detail: String,
}

#[tauri::command]
pub async fn bridge_status(app: AppHandle) -> BridgeStatus {
    let s = settings::load(&app).unwrap_or_default();
    blocking(move || {
        let Some(y) = Yp::locate(&s.yargipro_path) else {
            return Ok(BridgeStatus { found: false, app_open: false, logged_in: false, full_access: false,
                detail: "Yargı PRO bu bilgisayarda bulunamadı. Kuruluysa Gelişmiş bölümüne komut yolunu girin (Yargı PRO › Ayarlar › Komut satırı).".into() });
        };
        Ok(match y.run(&["durum"]) {
            Ok(v) => {
                let full = yp::pick(&v, &["modu"]).map(|m| m == "tam").unwrap_or(false);
                let logged = yp::pick_bool(&v, &["avukatOturumu", "oturum", "girisYapildi"])
                    .or_else(|| v.get("avukat").and_then(|a| yp::pick_bool(a, &["aktif", "oturum"])))
                    .unwrap_or(true);
                let detail = match (full, logged) {
                    (true, true) => "Yargı PRO hazır: açık, UYAP oturumu var, tam erişim açık.".to_string(),
                    (false, _) => "Yargı PRO açık ama \"Yalnız okuma\" modunda. İndirme için Ayarlar › Komut satırı › \"Tam erişim\"i seçin.".to_string(),
                    (true, false) => "Yargı PRO açık ama UYAP oturumu yok. Yargı PRO içinde giriş yapın.".to_string(),
                };
                BridgeStatus { found: true, app_open: true, logged_in: logged, full_access: full, detail }
            }
            Err(e) => BridgeStatus { found: true, app_open: e.code != 3, logged_in: e.code != 5, full_access: false, detail: e.message },
        })
    })
    .await
    .unwrap_or_else(|e| BridgeStatus { found: false, app_open: false, logged_in: false, full_access: false, detail: e })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    new_docs: usize,
    cases_with_new: usize,
    /// Cases Yargı PRO has not downloaded to this computer yet (skipped).
    not_local: usize,
    /// Folder import only: case folders found, documents that could not be copied, and why.
    cases_found: usize,
    skipped_docs: usize,
    problems: Vec<String>,
}

#[tauri::command]
pub async fn sync_from_uyap(app: AppHandle, local_only: Option<bool>) -> Result<SyncResult, String> {
    let s = settings::load(&app).unwrap_or_default();
    let folder_import = local_only.unwrap_or(false) && !s.yargipro_dir.trim().is_empty();
    if !s.is_downloader && !folder_import {
        return Err("Bu bilgisayar indirme için ayarlanmamış.".into());
    }
    let dir = archive_dir(&app)?;
    let local_only = local_only.unwrap_or(false);
    blocking(move || sync(&app, &s, &dir, local_only)).await
}

/// `local_only`: take only what Yargı PRO has already downloaded. No UYAP sweep, no downloads,
/// so it also works when Yargı PRO is in "Yalnız okuma" mode.
fn sync(app: &AppHandle, s: &Settings, dir: &Path, local_only: bool) -> Result<SyncResult, String> {
    let step = |i: u32| {
        let _ = app.emit("sync-progress", i);
    };
    let e2s = |e: yp::YpError| e.message;

    // Importing from Yargı PRO's folder needs neither the app nor its command.
    if local_only && !s.yargipro_dir.trim().is_empty() {
        step(2);
        let mut idx: Index = archive::load_index(dir)?;
        idx.version = 1;
        step(3);
        let r = import_folder(Path::new(s.yargipro_dir.trim()), dir, &mut idx)?;
        archive::save_index(dir, &idx)?;
        step(4);
        return Ok(r);
    }

    step(0);
    let y = Yp::locate(&s.yargipro_path).ok_or("Yargı PRO bu bilgisayarda bulunamadı.")?;
    let durum = y.run(&["durum"]).map_err(e2s)?;
    if !local_only && yp::pick(&durum, &["modu"]).as_deref() != Some("tam") {
        return Err("Yargı PRO \"Yalnız okuma\" modunda. İndirme için Yargı PRO › Ayarlar › Komut satırı › \"Tam erişim\"i seçin.".into());
    }

    step(1);
    if !local_only {
        y.run_patient(&["supur"]).map_err(e2s)?;
    }

    step(2);
    let mut idx: Index = archive::load_index(dir)?;
    idx.version = 1;

    // Preferred path: read Yargı PRO's own case folders directly.
    if !s.yargipro_dir.trim().is_empty() {
        if !local_only && idx.last_sync.is_some() {
            refresh_changed_cases(&y, &idx)?;
        }
        step(3);
        let r = import_folder(Path::new(s.yargipro_dir.trim()), dir, &mut idx)?;
        if !local_only {
            idx.last_sync = Some(archive::now());
        }
        archive::save_index(dir, &idx)?;
        step(4);
        return Ok(r);
    }

    // Case details for every open lawyer-portal case (read-only, quick).
    let all = y.run(&["dosyalarim", "--portal", "avukat"]).map_err(e2s)?;
    let mut meta: HashMap<String, (String, String, String)> = HashMap::new();
    for r in yp::rows(&all, yp::CASE_ROWS) {
        if let Some(rf) = yp::pick(r, yp::CASE_REF) {
            meta.insert(
                rf,
                (
                    yp::pick(r, yp::CASE_COURT).unwrap_or_else(|| "Bilinmeyen birim".into()),
                    yp::pick(r, yp::CASE_ESAS).map(|e| if e.ends_with('.') { e } else { format!("{e} E.") }).unwrap_or_default(),
                    yp::pick(r, yp::CASE_PARTIES).unwrap_or_default(),
                ),
            );
        }
    }

    // Which cases to look into: everything on the first run, afterwards only cases with movements.
    let targets: Vec<String> = match idx.last_sync {
        _ if local_only => meta.keys().cloned().collect(),
        None => meta.keys().cloned().collect(),
        Some(t) => {
            let days = (((archive::now() - t) / 86_400) + 1).clamp(1, 30).to_string();
            let mut set: HashSet<String> = HashSet::new();
            for cmd in ["gelen-evraklar", "hareketler"] {
                let v = y.run(&[cmd, "--gun", &days]).map_err(e2s)?;
                for r in yp::rows(&v, yp::CHANGED_ROWS) {
                    if let Some(rf) = yp::pick(r, yp::CASE_REF) {
                        set.insert(rf);
                    }
                }
            }
            set.into_iter().collect()
        }
    };

    let known: HashSet<String> = idx.cases.iter().flat_map(|c| c.docs.iter().map(|d| d.id.clone())).collect();
    let (mut new_docs, mut cases_with_new, mut not_local) = (0usize, 0usize, 0usize);
    // Clone a case Yargı PRO has never downloaded only when it had a movement since the last sync;
    // on an import or a first run, cases that are not on this computer are skipped.
    let may_clone = !local_only && idx.last_sync.is_some();

    for rf in targets {
        let docs_v = match y.run(&["evraklar", &rf]) {
            Ok(v) => v,
            Err(e) if e.is_not_found() && may_clone => {
                y.run_patient(&["klonla", &rf]).map_err(e2s)?;
                y.run(&["evraklar", &rf]).map_err(e2s)?
            }
            Err(e) if e.is_not_found() => {
                not_local += 1;
                continue;
            }
            Err(e) => return Err(e.message),
        };
        let docs: Vec<Value> = yp::rows(&docs_v, yp::DOC_ROWS).into_iter().cloned().collect();
        let fresh: Vec<&Value> = docs.iter().filter(|d| yp::pick(d, yp::DOC_ID).map(|id| !known.contains(&id)).unwrap_or(false)).collect();
        if fresh.is_empty() {
            continue;
        }
        // Download the case if any new document is not on disk yet.
        let docs = if !local_only && fresh.iter().any(|d| yp::pick_bool(d, yp::DOC_LOCAL) == Some(false)) {
            y.run_patient(&["esitle", &rf]).map_err(e2s)?;
            let v = y.run(&["evraklar", &rf]).map_err(e2s)?;
            yp::rows(&v, yp::DOC_ROWS).into_iter().cloned().collect()
        } else {
            docs
        };
        // Local paths: from the document rows, or from `yol` when the rows do not carry them.
        let mut paths: HashMap<String, String> = HashMap::new();
        for d in &docs {
            if let (Some(id), Some(p)) = (yp::pick(d, yp::DOC_ID), yp::pick(d, yp::DOC_PATH)) {
                paths.insert(id, p);
            }
        }
        if paths.is_empty() {
            if let Ok(v) = y.run(&["yol", &rf]) {
                for r in yp::rows(&v, &["evraklar", "yollar", "satirlar"]) {
                    if let (Some(id), Some(p)) = (yp::pick(r, yp::DOC_ID), yp::pick(r, yp::DOC_PATH)) {
                        paths.insert(id, p);
                    }
                }
            }
        }

        let (court, esas, parties) = meta.get(&rf).cloned().unwrap_or_else(|| ("Bilinmeyen birim".into(), String::new(), String::new()));
        let pos = match idx.cases.iter().position(|c| c.case_ref == rf) {
            Some(p) => p,
            None => {
                idx.cases.push(IndexCase { case_ref: rf.clone(), court, esas, parties, docs: vec![] });
                idx.cases.len() - 1
            }
        };
        let before = idx.cases[pos].docs.len();
        for d in &docs {
            let Some(id) = yp::pick(d, yp::DOC_ID) else { continue };
            if known.contains(&id) || idx.cases[pos].docs.iter().any(|x| x.id == id) {
                continue;
            }
            let Some(src) = paths.get(&id).map(PathBuf::from).filter(|p| p.is_file()) else { continue };
            let name = yp::pick(d, yp::DOC_NAME).unwrap_or_else(|| "Evrak".into());
            let date = yp::pick(d, yp::DOC_DATE).map(|x| yp::iso_date(&x)).unwrap_or_default();
            step(3);
            let entry = archive::place(dir, &idx.cases[pos], &id, &name, &date, &src, None)?;
            idx.cases[pos].docs.push(entry);
        }
        let added = idx.cases[pos].docs.len() - before;
        if added > 0 {
            new_docs += added;
            cases_with_new += 1;
        }
        // Save after every case so an interrupted sync keeps what it already placed.
        archive::save_index(dir, &idx)?;
    }

    step(3);
    if !local_only {
        idx.last_sync = Some(archive::now());
    }
    archive::save_index(dir, &idx)?;
    step(4);
    Ok(SyncResult { new_docs, cases_with_new, not_local, cases_found: 0, skipped_docs: 0, problems: vec![] })
}

/// Asks Yargı PRO to bring cases with movements since the last sync up to date on disk.
fn refresh_changed_cases(y: &Yp, idx: &Index) -> Result<(), String> {
    let days = (((archive::now() - idx.last_sync.unwrap_or(0)) / 86_400) + 1).clamp(1, 30).to_string();
    let mut refs: HashSet<String> = HashSet::new();
    for cmd in ["gelen-evraklar", "hareketler"] {
        let v = y.run(&[cmd, "--gun", &days]).map_err(|e| e.message)?;
        for r in yp::rows(&v, yp::CHANGED_ROWS) {
            if let Some(rf) = yp::pick(r, yp::CASE_REF) {
                refs.insert(rf);
            }
        }
    }
    for rf in refs {
        match y.run_patient(&["esitle", &rf]) {
            Ok(_) => {}
            Err(e) if e.is_not_found() => {
                y.run_patient(&["klonla", &rf]).map_err(|e| e.message)?;
            }
            Err(e) => return Err(e.message),
        }
    }
    Ok(())
}

/// Copies every document found in Yargı PRO's case folders into the archive (once).
fn import_folder(root: &Path, dir: &Path, idx: &mut Index) -> Result<SyncResult, String> {
    if !root.is_dir() {
        return Err(format!("Yargı PRO klasörü bulunamadı: {}", root.display()));
    }
    let (found, bad) = crate::yargidir::find_cases(root);
    let mut problems: Vec<String> = bad.iter().map(|b| format!("Dava klasörü okunamadı: {b}")).collect();
    if found.is_empty() {
        let mut msg = format!("{} içinde Yargı PRO dava klasörü (uyap-project.json) bulunamadı.", root.display());
        if let Some(first) = problems.first() {
            msg.push_str(&format!(" {first}"));
        }
        return Err(msg);
    }
    let cases_found = found.len();
    // The very first import brings in years of documents; none of them is "new" to the user.
    let first_import = idx.cases.iter().all(|c| c.docs.is_empty());
    let mut touched = false;
    let (mut new_docs, mut cases_with_new, mut skipped_docs) = (0usize, 0usize, 0usize);
    for fc in found {
        let p = &fc.project;
        let esas = if p.esas_no.is_empty() { String::new() } else { format!("{} E.", p.esas_no) };
        let pos = match idx.cases.iter().position(|c| c.case_ref == p.dosya_id) {
            Some(i) => {
                if !fc.parties.is_empty() {
                    idx.cases[i].parties = fc.parties.clone();
                }
                i
            }
            None => {
                idx.cases.push(IndexCase { case_ref: p.dosya_id.clone(), court: p.mahkeme.clone(), esas, parties: fc.parties.clone(), docs: vec![] });
                idx.cases.len() - 1
            }
        };
        let before = idx.cases[pos].docs.len();
        for ev in &p.evraklar {
            let key = if ev.stable_key.is_empty() { &ev.evrak_id } else { &ev.stable_key };
            if key.is_empty() {
                continue;
            }
            // Ids must be unique across cases too (printed.json is shared by all cases).
            let id = format!("{}/{}", p.dosya_id, key);
            if let Some(d) = idx.cases[pos].docs.iter_mut().find(|d| d.id == id) {
                // Fill in the section for documents imported by an earlier version.
                if d.group.is_empty() && !ev.category.is_empty() {
                    d.group = ev.category.clone();
                    touched = true;
                }
                continue;
            }
            if ev.path.is_empty() {
                continue;
            }
            let src = fc.dir.join(&ev.path);
            if !src.is_file() {
                // Listed but not on disk (Yargı PRO could not download it); nothing to copy.
                continue;
            }
            let readable = (!ev.md_path.is_empty()).then(|| fc.dir.join(&ev.md_path));
            let name = if ev.is_ek_evrak { format!("Ek: {}", ev.tur) } else { ev.tur.clone() };
            // One unreadable document must not stop the whole import.
            match archive::place(dir, &idx.cases[pos], &id, &name, &crate::yargidir::iso(&ev.tarih), &src, readable.as_deref()) {
                Ok(mut entry) => {
                    entry.group = ev.category.clone();
                    if first_import {
                        entry.added_at = 0;
                    }
                    idx.cases[pos].docs.push(entry)
                }
                Err(e) => {
                    skipped_docs += 1;
                    if problems.len() < 20 {
                        problems.push(e);
                    }
                }
            }
        }
        let added = idx.cases[pos].docs.len() - before;
        if added > 0 {
            new_docs += added;
            cases_with_new += 1;
            archive::save_index(dir, idx)?;
        }
    }
    // Saves the filled-in sections and tidied party names even when nothing new arrived.
    if touched || new_docs == 0 {
        archive::save_index(dir, idx)?;
    }
    Ok(SyncResult { new_docs, cases_with_new, not_local: 0, cases_found, skipped_docs, problems })
}

#[tauri::command]
pub async fn read_for_preview(path: String) -> Result<crate::preview::Preview, String> {
    blocking(move || crate::preview::read(Path::new(&path))).await
}

#[tauri::command]
pub async fn print_pdf(bytes: Vec<u8>) -> Result<(), String> {
    blocking(move || crate::printing::print(&bytes)).await
}

#[tauri::command]
pub fn open_externally(path: String) -> Result<(), String> {
    let mut c = std::process::Command::new("explorer.exe");
    c.arg(&path);
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn yargipro_schema(app: AppHandle) -> Result<String, String> {
    let s = settings::load(&app).unwrap_or_default();
    blocking(move || {
        let y = Yp::locate(&s.yargipro_path).ok_or("Yargı PRO bulunamadı.")?;
        let v = y.run(&["semasi"]).map_err(|e| e.message)?;
        Ok(serde_json::to_string_pretty(&v).unwrap())
    })
    .await
}

/// Files in the client folder. Returns the folder too, so the window can build full paths.
#[tauri::command]
pub async fn list_client_files(app: AppHandle) -> Result<Vec<crate::clients::ClientFile>, String> {
    let s = settings::load(&app).unwrap_or_default();
    if s.clients_dir.trim().is_empty() {
        return Err("Müvekkil klasörü seçilmemiş.".into());
    }
    let root = PathBuf::from(s.clients_dir.trim());
    blocking(move || crate::clients::list(&root)).await
}

#[tauri::command]
pub fn load_clients(app: AppHandle) -> Result<Value, String> {
    crate::clients::load(&archive_dir(&app)?)
}

#[tauri::command]
pub fn save_clients(app: AppHandle, data: Value) -> Result<(), String> {
    crate::clients::save(&archive_dir(&app)?, &data)
}
