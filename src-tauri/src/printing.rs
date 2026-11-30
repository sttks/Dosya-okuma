//! Sends a finished PDF straight to the default printer, without a preview window.
use std::path::PathBuf;
use std::process::Command;

fn sumatra() -> Option<PathBuf> {
    let mut c = vec![];
    for var in ["LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(base) = std::env::var(var) {
            c.push(PathBuf::from(base).join(r"SumatraPDF\SumatraPDF.exe"));
        }
    }
    c.into_iter().find(|p| p.is_file())
}

pub fn print(bytes: &[u8]) -> Result<(), String> {
    let file = std::env::temp_dir().join(format!("dosya-masasi-baski-{}.pdf", crate::archive::now()));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    // SumatraPDF prints silently and reliably; it is the recommended companion (see README).
    if let Some(exe) = sumatra() {
        let mut c = Command::new(exe);
        c.args(["-print-to-default", "-silent"]).arg(&file);
        let st = crate::sys::hidden(&mut c).status().map_err(|e| e.to_string())?;
        return if st.success() { Ok(()) } else { Err("Yazıcıya gönderilemedi (SumatraPDF hata verdi).".into()) };
    }
    // Fallback: ask Windows' default PDF program to print the file.
    let out = crate::sys::powershell(&format!("Start-Process -FilePath {} -Verb Print", crate::sys::ps_quote(&file.to_string_lossy())))
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err("Varsayılan PDF programı yazdırmayı desteklemiyor. SumatraPDF kurulursa yazdırma doğrudan çalışır.".into())
    }
}
