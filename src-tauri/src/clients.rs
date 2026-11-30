//! Müvekkiller: the folder on this computer that holds client papers (powers of attorney,
//! ID copies, contracts...). Rust only lists the files and stores what the window extracted;
//! reading the papers (PDF text and OCR) happens in the window, entirely on this computer.
//!
//! The extracted list lives in <archive>/muvekkiller.json so both computers share it.
//! Paths in it are relative to the client folder, because that folder sits at a
//! different place on each computer (OneDrive path differs).
use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClientFile {
    /// Relative to the client folder, always with "/" separators.
    pub rel: String,
    /// First folder under the client folder ("" for files lying directly in it).
    pub group: String,
    pub name: String,
    pub kind: String,
    pub size: u64,
    pub mtime: i64,
}

const MAX_FILES: usize = 20_000;
const MAX_DEPTH: usize = 8;

/// Lists every PDF, image and TIFF under `root`, skipping hidden and temporary files.
pub fn list(root: &Path) -> Result<Vec<ClientFile>, String> {
    if !root.is_dir() {
        return Err(format!("Müvekkil klasörü bulunamadı: {}", root.display()));
    }
    let mut out = Vec::new();
    walk(root, root, 0, &mut out);
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    Ok(out)
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Vec<ClientFile>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name.starts_with("~$") || name.eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        let Ok(md) = e.metadata() else { continue };
        if md.is_dir() {
            walk(root, &p, depth + 1, out);
            continue;
        }
        let kind = crate::archive::kind_of(&p);
        if !matches!(kind, "pdf" | "image" | "tiff") {
            continue;
        }
        let Ok(rel) = p.strip_prefix(root) else { continue };
        let parts: Vec<String> = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
        let group = if parts.len() > 1 { parts[0].clone() } else { String::new() };
        let mtime = md
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        out.push(ClientFile { rel: parts.join("/"), group, name, kind: kind.into(), size: md.len(), mtime });
        if out.len() >= MAX_FILES {
            return;
        }
    }
}

pub fn load(archive: &Path) -> Result<Value, String> {
    crate::archive::read_json(&archive.join("muvekkiller.json"))
}

pub fn save(archive: &Path, v: &Value) -> Result<(), String> {
    crate::archive::write_json(&archive.join("muvekkiller.json"), v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_supported_files_with_their_client_folder() {
        let root = std::env::temp_dir().join(format!("dm-clients-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("Ahmet Yılmaz/Eski")).unwrap();
        std::fs::write(root.join("Ahmet Yılmaz/vekaletname.pdf"), b"x").unwrap();
        std::fs::write(root.join("Ahmet Yılmaz/Eski/kimlik.JPG"), b"x").unwrap();
        std::fs::write(root.join("Ahmet Yılmaz/not.docx"), b"x").unwrap();
        std::fs::write(root.join("tarama.tif"), b"x").unwrap();
        std::fs::write(root.join("~$gecici.pdf"), b"x").unwrap();
        let files = list(&root).unwrap();
        let rels: Vec<(&str, &str, &str)> = files.iter().map(|f| (f.rel.as_str(), f.group.as_str(), f.kind.as_str())).collect();
        assert_eq!(
            rels,
            vec![
                ("Ahmet Yılmaz/Eski/kimlik.JPG", "Ahmet Yılmaz", "image"),
                ("Ahmet Yılmaz/vekaletname.pdf", "Ahmet Yılmaz", "pdf"),
                ("tarama.tif", "", "tiff"),
            ]
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
