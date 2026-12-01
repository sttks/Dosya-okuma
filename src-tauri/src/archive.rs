//! The archive folder (normally inside OneDrive) is the shared source of truth.
//!
//! Layout:
//!   <archive>/index.json        cases and documents; written only by the downloading computer
//!   <archive>/printed.json      ids of documents already printed; merged on every write
//!   <archive>/<Mahkeme - Esas>/<YYYY-MM-DD> <Evrak adı>.<ext>
//!
//! Paths in index.json are relative, because OneDrive sits at a different path on each computer.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IndexDoc {
    pub id: String,
    pub name: String,
    pub date: String,
    pub kind: String,
    pub rel_path: String,
    pub added_at: i64,
    /// Yargı PRO section folder ("02-Dilekceler"); empty when unknown.
    #[serde(default)]
    pub group: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IndexCase {
    #[serde(rename = "ref")]
    pub case_ref: String,
    pub court: String,
    pub esas: String,
    pub parties: String,
    pub docs: Vec<IndexDoc>,
}

#[derive(Serialize, Deserialize, Default, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Index {
    pub version: u32,
    pub last_sync: Option<i64>,
    pub cases: Vec<IndexCase>,
}

/// What the screens receive (matches CaseFile / CaseDoc in src/types.ts).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewDoc {
    id: String,
    name: String,
    date: String,
    kind: String,
    path: String,
    is_new: bool,
    printed: bool,
    group: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewCase {
    #[serde(rename = "ref")]
    case_ref: String,
    court: String,
    esas: String,
    parties: String,
    last_activity: String,
    docs: Vec<ViewDoc>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Seen {
    pub first_run: i64,
    pub cases: HashMap<String, i64>,
}

pub fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

pub(crate) fn read_json<T: for<'de> Deserialize<'de> + Default>(p: &Path) -> Result<T, String> {
    match std::fs::read(p) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("{} bozuk: {e}", p.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(format!("{} okunamadı: {e}", p.display())),
    }
}

/// Write to a temp file then rename, so OneDrive never uploads a half-written file.
pub(crate) fn write_json<T: Serialize>(p: &Path, v: &T) -> Result<(), String> {
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(v).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, p).map_err(|e| e.to_string())
}

pub fn load_index(dir: &Path) -> Result<Index, String> {
    read_json(&dir.join("index.json"))
}

pub fn save_index(dir: &Path, idx: &Index) -> Result<(), String> {
    write_json(&dir.join("index.json"), idx)
}

pub fn load_printed(dir: &Path) -> Result<BTreeMap<String, i64>, String> {
    read_json(&dir.join("printed.json"))
}

pub fn add_printed(dir: &Path, ids: &[String]) -> Result<(), String> {
    let mut m = load_printed(dir)?;
    let t = now();
    for id in ids {
        m.insert(id.clone(), t);
    }
    write_json(&dir.join("printed.json"), &m)
}

pub fn load_seen(p: &Path) -> Seen {
    let mut s: Seen = read_json(p).unwrap_or_default();
    if s.first_run == 0 {
        // On a fresh computer, everything already in the archive counts as seen.
        s.first_run = now();
        let _ = write_json(p, &s);
    }
    s
}

pub fn mark_seen(p: &Path, case_ref: &str) -> Result<(), String> {
    let mut s = load_seen(p);
    s.cases.insert(case_ref.to_string(), now());
    write_json(p, &s)
}

pub fn view(dir: &Path, seen_path: &Path) -> Result<Vec<ViewCase>, String> {
    let idx = load_index(dir)?;
    let printed = load_printed(dir)?;
    let seen = load_seen(seen_path);
    Ok(idx
        .cases
        .into_iter()
        .map(|c| {
            let seen_at = *seen.cases.get(&c.case_ref).unwrap_or(&seen.first_run);
            let last = c.docs.iter().map(|d| d.date.clone()).max().unwrap_or_default();
            ViewCase {
                docs: c
                    .docs
                    .into_iter()
                    .map(|d| ViewDoc {
                        path: dir.join(&d.rel_path).to_string_lossy().into_owned(),
                        is_new: d.added_at > seen_at,
                        printed: printed.contains_key(&d.id),
                        id: d.id,
                        name: d.name,
                        date: d.date,
                        kind: d.kind,
                        group: d.group,
                    })
                    .collect(),
                case_ref: c.case_ref,
                court: c.court,
                esas: c.esas,
                parties: crate::yargidir::tidy_parties(&c.parties),
                last_activity: last,
            }
        })
        .collect())
}

/// Windows-safe file or folder name.
pub fn safe_name(s: &str, max: usize) -> String {
    let cleaned: String = s
        .chars()
        .map(|ch| if "<>:\"/\\|?*".contains(ch) || ch.is_control() { '-' } else { ch })
        .collect();
    let t: String = cleaned.trim().trim_end_matches(['.', ' ']).chars().take(max).collect();
    if t.is_empty() { "adsiz".into() } else { t }
}

pub fn kind_of(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("pdf") => "pdf",
        Some("udf") => "udf",
        Some("tif") | Some("tiff") => "tiff",
        Some("jpg") | Some("jpeg") | Some("png") => "image",
        _ => "other",
    }
}

/// Copies one downloaded document into the archive and returns its index entry.
/// Existing files are left alone, so re-running a sync never duplicates anything.
/// `readable` is an optional companion (Yargı PRO's .pdf for a TIFF, .md text for a UDF); it is
/// stored next to the document under the same name, where the preview looks for it.
pub fn place(dir: &Path, c: &IndexCase, id: &str, name: &str, date: &str, src: &Path, readable: Option<&Path>) -> Result<IndexDoc, String> {
    let folder = safe_name(&format!("{} - {}", c.court, c.esas), 120);
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("bin").to_ascii_lowercase();
    let short_id: String = sha1_smol::Sha1::from(id).digest().to_string().chars().take(6).collect();
    let file = safe_name(&format!("{} {} [{}]", date, name, short_id), 150) + "." + &ext;
    let rel: PathBuf = [folder.as_str(), file.as_str()].iter().collect();
    let dst = dir.join(&rel);
    if !dst.exists() {
        std::fs::create_dir_all(dst.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::copy(src, &dst).map_err(|e| format!("{} kopyalanamadı: {e}", src.display()))?;
    }
    if let Some(r) = readable.filter(|r| r.is_file() && r.extension() != src.extension()) {
        if let Some(ext) = r.extension().and_then(|e| e.to_str()) {
            let cdst = dst.with_extension(ext.to_ascii_lowercase());
            if !cdst.exists() {
                std::fs::copy(r, &cdst).map_err(|e| format!("{} kopyalanamadı: {e}", r.display()))?;
            }
        }
    }
    Ok(IndexDoc {
        id: id.to_string(),
        name: name.to_string(),
        date: date.to_string(),
        kind: kind_of(src).to_string(),
        rel_path: rel.to_string_lossy().into_owned(),
        added_at: now(),
        group: String::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_names() {
        assert_eq!(safe_name("İstanbul 14. Asliye: 2025/412 E.", 200), "İstanbul 14. Asliye- 2025-412 E");
        assert_eq!(safe_name("   ", 10), "adsiz");
    }

    #[test]
    fn place_is_idempotent_and_view_marks_new() {
        let dir = std::env::temp_dir().join(format!("dm-test-{}", now()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("x.pdf");
        std::fs::write(&src, b"%PDF-1.4").unwrap();
        let mut c = IndexCase { case_ref: "r1".into(), court: "Ankara 3. İş".into(), esas: "2026/88 E.".into(), parties: "A – B".into(), docs: vec![] };
        let seen = dir.join("seen.json");
        let _ = load_seen(&seen); // first run happens before the document arrives
        std::thread::sleep(std::time::Duration::from_secs(1));
        let d1 = place(&dir, &c, "abc123", "Zapt", "2026-11-20", &src, None).unwrap();
        let d2 = place(&dir, &c, "abc123", "Zapt", "2026-11-20", &src, None).unwrap();
        assert_eq!(d1.rel_path, d2.rel_path);
        c.docs.push(d1);
        save_index(&dir, &Index { version: 1, last_sync: Some(now()), cases: vec![c] }).unwrap();
        let v = view(&dir, &seen).unwrap();
        assert!(v[0].docs[0].is_new);
        mark_seen(&seen, "r1").unwrap();
        add_printed(&dir, &["abc123".into()]).unwrap();
        let v = view(&dir, &seen).unwrap();
        assert!(!v[0].docs[0].is_new);
        assert!(v[0].docs[0].printed);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
