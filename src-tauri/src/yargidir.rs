//! Reads the folder where Yargı PRO keeps downloaded cases, e.g.
//!   <root>/Avukat UYAP/<Avukat>/<Hukuk|Ceza|İdari>/<Mahkeme türü>/<Mahkeme Yıl-No>/
//! Each case folder has `uyap-project.json` listing its documents:
//!   { dosyaId, mahkeme, esasNo, evraklar: [{ evrakId, path, tarih "22/10/2026", tur, isEkEvrak, mdPath }] }
//! `path` is the original (under `_kaynak/`); `mdPath` is Yargı PRO's readable copy:
//! a .pdf for TIFFs, a .md text for UDFs and other documents.
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Project {
    pub dosya_id: String,
    pub mahkeme: String,
    pub esas_no: String,
    pub evraklar: Vec<Evrak>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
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

/// Finds case folders up to 7 levels deep. Folders named `_kaynak`, `_ilgili` and
/// dot-folders are not entered: they belong to the case above them.
pub fn find_cases(root: &Path) -> Vec<FoundCase> {
    let mut out = vec![];
    walk(root, 0, &mut out);
    out
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<FoundCase>) {
    let pj = dir.join("uyap-project.json");
    if pj.is_file() {
        if let Some(project) = std::fs::read(&pj).ok().and_then(|b| serde_json::from_slice::<Project>(&b).ok()) {
            if !project.dosya_id.is_empty() {
                let parties = read_parties(&dir.join("dosya-bilgileri.md"));
                out.push(FoundCase { dir: dir.to_path_buf(), project, parties });
            }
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
        walk(&s, depth + 1, out);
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
        let found = find_cases(&root);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].project.esas_no, "2025/322");
        assert_eq!(found[0].parties, "Davacı: A · Davalı: B");
        assert_eq!(iso(&found[0].project.evraklar[0].tarih), "2026-10-22");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn no_parties_note() {
        let d = std::env::temp_dir().join(format!("dm-yp-{}.md", crate::archive::now()));
        std::fs::write(&d, "## Taraflar\n\n> UYAP bu dosyanın taraflarını vermiyor.\n").unwrap();
        assert_eq!(read_parties(&d), "");
        std::fs::remove_file(&d).unwrap();
    }
}
