//! Reads the folder where Yargı PRO keeps downloaded cases, e.g.
//!   <root>/Avukat UYAP/<Avukat>/<Hukuk|Ceza|İdari>/<Mahkeme türü>/<Mahkeme Yıl-No>/
//! Each case folder has `uyap-project.json` listing its documents:
//!   { dosyaId, mahkeme, esasNo, evraklar: [{ evrakId, path, tarih "22/10/2026", tur, isEkEvrak, mdPath }] }
//! `path` is the original (under `_kaynak/`); `mdPath` is Yargı PRO's readable copy:
//! a .pdf for TIFFs, a .md text for UDFs and other documents.
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Default)]
pub struct Project {
    pub dosya_id: String,
    pub mahkeme: String,
    pub esas_no: String,
    pub evraklar: Vec<Evrak>,
}

#[derive(Default, Clone)]
pub struct Evrak {
    pub evrak_id: String,
    /// Unique per document; attachments share their parent's evrakId but not this.
    pub stable_key: String,
    pub path: String,
    pub tarih: String,
    pub tur: String,
    pub is_ek_evrak: bool,
    pub md_path: String,
}

pub struct FoundCase {
    pub dir: PathBuf,
    pub project: Project,
    pub parties: String,
}

/// A string field that may also arrive as a number, null or be missing.
fn text(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// Parses uyap-project.json leniently: unknown fields, nulls, numbers-as-ids and a BOM are all fine.
pub fn parse_project(bytes: &[u8]) -> Result<Project, String> {
    let b = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    let v: Value = serde_json::from_slice(b).map_err(|e| format!("JSON okunamadı: {e}"))?;
    let evraklar = v
        .get("evraklar")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|e| Evrak {
                    evrak_id: text(e, "evrakId"),
                    stable_key: text(e, "stableKey"),
                    path: text(e, "path"),
                    tarih: text(e, "tarih"),
                    tur: text(e, "tur"),
                    is_ek_evrak: e.get("isEkEvrak").and_then(Value::as_bool).unwrap_or(false),
                    md_path: text(e, "mdPath"),
                })
                .collect()
        })
        .unwrap_or_default();
    let p = Project { dosya_id: text(&v, "dosyaId"), mahkeme: text(&v, "mahkeme"), esas_no: text(&v, "esasNo"), evraklar };
    if p.dosya_id.is_empty() {
        return Err("dosyaId alanı boş".into());
    }
    Ok(p)
}

/// Finds case folders up to 7 levels deep. Folders named `_kaynak`, `_ilgili` and
/// dot-folders are not entered: they belong to the case above them.
/// Returns the cases plus one line per case folder that could not be read.
pub fn find_cases(root: &Path) -> (Vec<FoundCase>, Vec<String>) {
    let mut out = vec![];
    let mut bad = vec![];
    walk(root, 0, &mut out, &mut bad);
    (out, bad)
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<FoundCase>, bad: &mut Vec<String>) {
    let pj = dir.join("uyap-project.json");
    if pj.is_file() {
        let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        match std::fs::read(&pj).map_err(|e| e.to_string()).and_then(|b| parse_project(&b)) {
            Ok(project) => {
                let parties = read_parties(&dir.join("dosya-bilgileri.md"));
                out.push(FoundCase { dir: dir.to_path_buf(), project, parties });
            }
            Err(e) => bad.push(format!("{name}: {e}")),
        }
        return;
    }
    if depth >= 7 {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut subs: Vec<PathBuf> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| {
            let n = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
            !(n.starts_with('_') || n.starts_with('.'))
        })
        .collect();
    subs.sort();
    for s in subs {
        walk(&s, depth + 1, out, bad);
    }
}

/// Lines under "## Taraflar" in dosya-bilgileri.md, unless Yargı PRO noted that UYAP gave none.
fn read_parties(p: &Path) -> String {
    let Ok(s) = std::fs::read_to_string(p) else { return String::new() };
    let mut inside = false;
    let mut names = vec![];
    for line in s.lines() {
        let t = line.trim();
        if t.starts_with("## ") {
            inside = t.eq_ignore_ascii_case("## Taraflar");
            continue;
        }
        if inside && !t.is_empty() && !t.starts_with('>') && !t.starts_with('|') || (inside && t.starts_with('|') && !t.contains("---")) {
            let clean = t.trim_start_matches(['-', '*', ' ']).replace("**", "");
            if !clean.is_empty() && names.len() < 4 {
                names.push(clean);
            }
        }
    }
    names.join(" · ")
}

/// "22/10/2026" → "2026-10-22"
pub fn iso(tarih: &str) -> String {
    let p: Vec<&str> = tarih.trim().split(['/', '.']).collect();
    if p.len() == 3 && p[2].len() == 4 {
        format!("{}-{:0>2}-{:0>2}", p[2], p[1], p[0])
    } else {
        crate::yargipro::iso_date(tarih)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_case_and_skips_kaynak() {
        let root = std::env::temp_dir().join(format!("dm-yd-{}", crate::archive::now()));
        let case = root.join("Avukat UYAP/AV/Hukuk/İŞ MAHKEMESİ/Bursa 1. İş Mahkemesi 2025-322");
        std::fs::create_dir_all(case.join("_kaynak/02-Dilekceler")).unwrap();
        std::fs::write(case.join("_kaynak/uyap-project.json"), "{}").unwrap();
        std::fs::write(
            case.join("uyap-project.json"),
            r#"{"dosyaId":"D1","mahkeme":"Bursa 1. İş Mahkemesi","esasNo":"2025/322",
               "evraklar":[{"evrakId":"9","path":"_kaynak/02-Dilekceler/2026-10-22_Dilekçe_9.udf","tarih":"22/10/2026","tur":"Dilekçe","isEkEvrak":false,"mdPath":"02-Dilekceler/2026-10-22_Dilekçe_9.md"}]}"#,
        )
        .unwrap();
        std::fs::write(case.join("dosya-bilgileri.md"), "# Dosya Bilgileri\n\n## Taraflar\n\n- Davacı: A\n- Davalı: B\n\n## Diğer\nx\n").unwrap();
        let (found, bad) = find_cases(&root);
        assert!(bad.is_empty());
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].project.esas_no, "2025/322");
        assert_eq!(found[0].parties, "Davacı: A · Davalı: B");
        assert_eq!(iso(&found[0].project.evraklar[0].tarih), "2026-10-22");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn lenient_parse() {
        let p = parse_project("\u{feff}{\"dosyaId\":123,\"mahkeme\":null,\"evraklar\":[{\"evrakId\":5,\"mdPath\":null,\"isEkEvrak\":null}]}".as_bytes()).unwrap();
        assert_eq!(p.dosya_id, "123");
        assert_eq!(p.evraklar[0].evrak_id, "5");
        assert_eq!(p.evraklar[0].md_path, "");
        assert!(parse_project(b"{}").is_err());
    }

    #[test]
    fn no_parties_note() {
        let d = std::env::temp_dir().join(format!("dm-yp-{}.md", crate::archive::now()));
        std::fs::write(&d, "## Taraflar\n\n> UYAP bu dosyanın taraflarını vermiyor.\n").unwrap();
        assert_eq!(read_parties(&d), "");
        std::fs::remove_file(&d).unwrap();
    }
}
