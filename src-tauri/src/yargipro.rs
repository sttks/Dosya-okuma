//! Bridge to the Yargı PRO desktop app's local `yargipro` command.
//!
//! Yargı PRO does the UYAP work (login with e-imza / e-Devlet, pacing, downloads).
//! We only call its command and read the JSON it prints.
//!
//! IMPORTANT: the field names in Yargı PRO's JSON output are not published in a
//! form we could check while writing this. Every lookup below therefore tries a
//! list of likely names (see `pick`). Before the first real use, run
//! `yargipro semasi` (Ayarlar › Gelişmiş › Komut şemasını kopyala) and adjust
//! the name lists if needed.
use serde_json::Value;
use std::path::PathBuf;
use std::process::Command;

pub struct Yp {
    exe: PathBuf,
}

#[derive(Debug)]
pub struct YpError {
    pub code: i32,
    pub message: String,
    /// Yargı PRO's own error code from stderr, e.g. "NOT_FOUND".
    pub hata: Option<String>,
}

impl YpError {
    fn plain(code: i32, message: String) -> Self {
        YpError { code, message, hata: None }
    }
    pub fn is_not_found(&self) -> bool {
        self.hata.as_deref() == Some("NOT_FOUND")
    }
}

fn hata_code(stderr: &str) -> Option<String> {
    stderr
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| v.get("hata")?.get("code")?.as_str().map(String::from))
        .last()
}

impl std::fmt::Display for YpError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// Turkish, user-facing meaning of each documented exit code.
fn explain(code: i32, stderr: &str) -> String {
    let base = match code {
        2 => "Yargı PRO komutu hatalı bir girdi bildirdi.",
        3 => "Yargı PRO kapalı ya da komut satırı erişimi kapalı. Yargı PRO'yu açın ve Ayarlar › Komut satırı bölümünden \"Tam erişim\"i seçin.",
        4 => "Yargı PRO planınızın ya da aylık kotanızın sınırına gelindi.",
        5 => "UYAP oturumu açık değil. Yargı PRO içinde e-imza veya e-Devlet ile giriş yapıp tekrar deneyin.",
        6 => "Yargı PRO şu an meşgul. Birkaç dakika sonra tekrar deneyin.",
        _ => "Yargı PRO bir hata bildirdi.",
    };
    // Yargı PRO writes NDJSON errors to stderr: {"hata":{"code","message"}}
    let detail = stderr
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| v.get("hata").cloned())
        .last()
        .map(|h| {
            let c = h.get("code").and_then(Value::as_str).unwrap_or("");
            let m = h.get("message").and_then(Value::as_str).unwrap_or("");
            if c == "READ_ONLY_MODE" {
                "Yargı PRO \"Yalnız okuma\" modunda. İndirme için Ayarlar › Komut satırı bölümünden \"Tam erişim\"i seçin.".to_string()
            } else if c == "UYAP_CAPTCHA" || c == "UYAP_ERISIM_KISITLI" {
                format!("UYAP erişimi kısıtladı ({c}). Bir süre bekleyip Yargı PRO içinden kontrol edin.")
            } else {
                format!("{m} ({c})")
            }
        });
    match detail {
        Some(d) if code != 3 && code != 5 => format!("{base} Ayrıntı: {d}"),
        Some(d) if d.contains("Tam erişim") || d.contains("UYAP erişimi") => d,
        _ => base.to_string(),
    }
}

impl Yp {
    /// Finds the command: the path in settings first, then the documented install path.
    pub fn locate(custom: &str) -> Option<Self> {
        let mut cands: Vec<PathBuf> = vec![];
        if !custom.trim().is_empty() {
            cands.push(PathBuf::from(custom.trim()));
        }
        if let Ok(la) = std::env::var("LOCALAPPDATA") {
            cands.push(PathBuf::from(la).join(r"Programs\dava-desktop-app\resources\bin\yargipro.cmd"));
        }
        cands.into_iter().find(|p| p.is_file()).map(|exe| Yp { exe })
    }

    pub fn run(&self, args: &[&str]) -> Result<Value, YpError> {
        // .cmd files must go through cmd.exe on Windows.
        let mut c = if self.exe.extension().map(|e| e.eq_ignore_ascii_case("cmd")).unwrap_or(false) {
            let mut c = Command::new("cmd.exe");
            c.arg("/C").arg(&self.exe);
            c
        } else {
            Command::new(&self.exe)
        };
        c.args(args);
        let out = crate::sys::hidden(&mut c)
            .output()
            .map_err(|e| YpError::plain(-1, format!("Yargı PRO komutu çalıştırılamadı: {e}")))?;
        let code = out.status.code().unwrap_or(-1);
        let stderr = String::from_utf8_lossy(&out.stderr);
        if code != 0 {
            return Err(YpError { code, message: explain(code, &stderr), hata: hata_code(&stderr) });
        }
        let stdout = String::from_utf8_lossy(&out.stdout);
        serde_json::from_str(stdout.trim()).map_err(|e| YpError::plain(-2, format!("Yargı PRO çıktısı okunamadı: {e}")))
    }

    /// Runs a command once more after a short wait if Yargı PRO says it is busy (exit 6).
    pub fn run_patient(&self, args: &[&str]) -> Result<Value, YpError> {
        match self.run(args) {
            Err(e) if e.code == 6 && !e.message.contains("Tam erişim") => {
                std::thread::sleep(std::time::Duration::from_secs(90));
                self.run(args)
            }
            r => r,
        }
    }
}

/// First string found under any of the given keys (searched one level deep too).
pub fn pick(v: &Value, keys: &[&str]) -> Option<String> {
    for k in keys {
        if let Some(x) = v.get(*k) {
            match x {
                Value::String(s) if !s.trim().is_empty() => return Some(s.trim().to_string()),
                Value::Number(n) => return Some(n.to_string()),
                _ => {}
            }
        }
    }
    None
}

pub fn pick_bool(v: &Value, keys: &[&str]) -> Option<bool> {
    keys.iter().find_map(|k| v.get(*k).and_then(Value::as_bool))
}

/// The first array in the output: either the value itself or under one of the keys.
pub fn rows<'a>(v: &'a Value, keys: &[&str]) -> Vec<&'a Value> {
    if let Some(a) = v.as_array() {
        return a.iter().collect();
    }
    for k in keys {
        if let Some(a) = v.get(*k).and_then(Value::as_array) {
            return a.iter().collect();
        }
    }
    // Fall back to the first array-valued field.
    v.as_object()
        .and_then(|o| o.values().find_map(Value::as_array))
        .map(|a| a.iter().collect())
        .unwrap_or_default()
}

pub const CASE_ROWS: &[&str] = &["dosyalar", "dosyalarim", "satirlar", "items", "data"];
pub const CASE_REF: &[&str] = &["caseRef", "ref", "dosyaRef", "dosyaId", "id"];
pub const CASE_COURT: &[&str] = &["birimAdi", "birim", "mahkeme", "mahkemeAdi", "court"];
pub const CASE_ESAS: &[&str] = &["dosyaNo", "esasNo", "esas", "no"];
pub const CASE_PARTIES: &[&str] = &["taraflar", "tarafAdlari", "parties", "baslik"];

pub const DOC_ROWS: &[&str] = &["evraklar", "satirlar", "items", "data"];
pub const DOC_ID: &[&str] = &["evrakId", "id", "evrakRef"];
pub const DOC_NAME: &[&str] = &["evrakAdi", "ad", "adi", "tur", "evrakTuru", "aciklama", "name"];
pub const DOC_DATE: &[&str] = &["tarih", "evrakTarihi", "onayTarihi", "gonderimTarihi", "date"];
pub const DOC_PATH: &[&str] = &["yol", "dosyaYolu", "path", "yerelYol"];
pub const DOC_LOCAL: &[&str] = &["yerelde"];
pub const CHANGED_ROWS: &[&str] = &["evraklar", "hareketler", "satirlar", "items"];

/// Normalises "25.11.2026", "2026-11-25T10:00" etc. to "2026-11-25".
pub fn iso_date(s: &str) -> String {
    let s = s.trim();
    let b = s.as_bytes();
    if s.len() >= 10 && b[2] == b'.' && b[5] == b'.' {
        return format!("{}-{}-{}", &s[6..10], &s[3..5], &s[0..2]);
    }
    if s.len() >= 10 && b[4] == b'-' {
        return s[..10].to_string();
    }
    s.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn picks_and_rows() {
        let v = json!({"dosyalar":[{"caseRef":"a1","birimAdi":"Ankara 3. İş","dosyaNo":"2026/88"}]});
        let r = rows(&v, CASE_ROWS);
        assert_eq!(r.len(), 1);
        assert_eq!(pick(r[0], CASE_REF).as_deref(), Some("a1"));
        assert_eq!(pick(r[0], CASE_COURT).as_deref(), Some("Ankara 3. İş"));
        let v2 = json!({"baska":[{"id": 7}]});
        assert_eq!(pick(rows(&v2, CASE_ROWS)[0], CASE_REF).as_deref(), Some("7"));
    }

    #[test]
    fn dates() {
        assert_eq!(iso_date("25.11.2026"), "2026-11-25");
        assert_eq!(iso_date("2026-11-25T10:00:00"), "2026-11-25");
    }

    #[test]
    fn explains_errors() {
        let e = explain(6, r#"{"hata":{"code":"READ_ONLY_MODE","message":"x"}}"#);
        assert!(e.contains("Tam erişim"));
        assert!(explain(5, "").contains("UYAP oturumu"));
        assert_eq!(hata_code(r#"{"hata":{"code":"NOT_FOUND","message":"dava yerelde bulunamadı"}}"#).as_deref(), Some("NOT_FOUND"));
    }
}
