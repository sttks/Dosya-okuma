//! Turns an archived document into something the window can show and print.
use serde::Serialize;
use std::io::Cursor;
use std::path::Path;

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Preview {
    Pdf { bytes: Vec<u8> },
    Pages { pages: Vec<Vec<u8>> },
    Text { text: String },
    Unsupported { reason: String },
}

pub fn read(path: &Path) -> Result<Preview, String> {
    match crate::archive::kind_of(path) {
        "pdf" => Ok(Preview::Pdf { bytes: std::fs::read(path).map_err(|e| e.to_string())? }),
        "tiff" => {
            // Yargı PRO's PDF copy of the TIFF, when we stored one next to it.
            let pdf = path.with_extension("pdf");
            if pdf.is_file() {
                return Ok(Preview::Pdf { bytes: std::fs::read(pdf).map_err(|e| e.to_string())? });
            }
            tiff_pages(path).map(|pages| Preview::Pages { pages })
        }
        "image" => {
            let img = image::open(path).map_err(|e| e.to_string())?;
            let mut out = Vec::new();
            img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png).map_err(|e| e.to_string())?;
            Ok(Preview::Pages { pages: vec![out] })
        }
        "udf" => {
            // If a PDF copy sits next to the UDF (same name), show that.
            let pdf = path.with_extension("pdf");
            if pdf.is_file() {
                return Ok(Preview::Pdf { bytes: std::fs::read(pdf).map_err(|e| e.to_string())? });
            }
            // Yargı PRO's text copy of the UDF.
            let md = path.with_extension("md");
            if md.is_file() {
                return Ok(Preview::Text { text: std::fs::read_to_string(md).map_err(|e| e.to_string())? });
            }
            Ok(Preview::Unsupported {
                reason: "UDF evrakları bu sürümde henüz önizlenemiyor. \"Varsayılan programda aç\" ile UYAP Doküman Editörü'nde açabilirsiniz.".into(),
            })
        }
        _ => other(path),
    }
}

/// Documents with an unfamiliar extension (UYAP forms, receipts, files with no extension):
/// use Yargı PRO's readable copy when there is one, else look at the content itself.
fn other(path: &Path) -> Result<Preview, String> {
    let pdf = path.with_extension("pdf");
    if pdf.is_file() && pdf != path {
        return Ok(Preview::Pdf { bytes: std::fs::read(pdf).map_err(|e| e.to_string())? });
    }
    let md = path.with_extension("md");
    if md.is_file() && md != path {
        return Ok(Preview::Text { text: std::fs::read_to_string(md).map_err(|e| e.to_string())? });
    }
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    sniff(path, bytes)
}

fn sniff(path: &Path, bytes: Vec<u8>) -> Result<Preview, String> {
    let head = &bytes[..bytes.len().min(16)];
    if head.starts_with(b"%PDF") {
        return Ok(Preview::Pdf { bytes });
    }
    if head.starts_with(b"II*\0") || head.starts_with(b"MM\0*") {
        return tiff_pages(path).map(|pages| Preview::Pages { pages });
    }
    if head.starts_with(b"\x89PNG") || head.starts_with(b"\xFF\xD8\xFF") {
        let img = image::load_from_memory(&bytes).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png).map_err(|e| e.to_string())?;
        return Ok(Preview::Pages { pages: vec![out] });
    }
    let text = match String::from_utf8(bytes) {
        Ok(t) => t,
        Err(e) => {
            // UYAP's older files are often Windows-1254 (Turkish); accept them if they look like text.
            let b = e.into_bytes();
            if b.iter().filter(|&&c| c < 9 || (c > 13 && c < 32)).count() > b.len() / 100 {
                return Ok(Preview::Unsupported { reason: "Bu evrak türü önizlenemiyor.".into() });
            }
            b.iter().map(|&c| cp1254(c)).collect()
        }
    };
    let t = text.trim_start_matches('\u{feff}').trim_start();
    if t.starts_with('<') {
        return Ok(Preview::Text { text: html_to_text(t) });
    }
    if t.chars().take(2000).any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t')) {
        return Ok(Preview::Unsupported { reason: "Bu evrak türü önizlenemiyor.".into() });
    }
    Ok(Preview::Text { text: t.to_string() })
}

fn cp1254(c: u8) -> char {
    match c {
        0xD0 => 'Ğ', 0xDD => 'İ', 0xDE => 'Ş', 0xF0 => 'ğ', 0xFD => 'ı', 0xFE => 'ş',
        _ => c as char, // the rest of the Turkish letters match Latin-1
    }
}

/// Readable text from an HTML or XML page: tags dropped, block tags become line breaks.
pub fn html_to_text(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(i) = rest.find('<') {
        out.push_str(&rest[..i]);
        let after = &rest[i..];
        let lower: String = after.chars().take(10).collect::<String>().to_lowercase();
        // Skip whole <script>/<style>/<head> blocks.
        let mut skipped = false;
        for tag in ["script", "style", "head"] {
            if lower.starts_with(&format!("<{tag}")) {
                let close = format!("</{tag}>");
                let low_all = after.to_lowercase();
                rest = match low_all.find(&close) { Some(j) => &after[j + close.len()..], None => "" };
                skipped = true;
                break;
            }
        }
        if skipped {
            continue;
        }
        let end = after.find('>').map(|j| j + 1).unwrap_or(after.len());
        let tag = after[..end].to_lowercase();
        if ["<br", "<p", "</p", "<div", "</div", "<tr", "</tr", "<li", "<h", "</h", "<table", "</table"].iter().any(|t| tag.starts_with(t)) {
            out.push('\n');
        } else if tag.starts_with("<td") || tag.starts_with("<th") {
            out.push_str("    ");
        }
        rest = &after[end..];
    }
    out.push_str(rest);
    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    let lines: Vec<&str> = decoded.lines().map(str::trim_end).collect();
    let mut text = String::new();
    let mut blank = 0;
    for l in lines {
        if l.trim().is_empty() {
            blank += 1;
            if blank > 1 { continue; }
        } else {
            blank = 0;
        }
        text.push_str(l);
        text.push('\n');
    }
    text.trim().to_string()
}

/// Multi-page TIFFs from UYAP are often CCITT fax-compressed. Windows' own imaging
/// (System.Drawing / GDI+) reads those reliably, so we let it split the pages into PNGs.
fn tiff_pages(path: &Path) -> Result<Vec<Vec<u8>>, String> {
    let out_dir = std::env::temp_dir().join(format!("dosya-masasi-tiff-{}", crate::archive::now()));
    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let script = format!(
        "Add-Type -AssemblyName System.Drawing; \
         $img = [System.Drawing.Image]::FromFile({src}); \
         $dim = New-Object System.Drawing.Imaging.FrameDimension($img.FrameDimensionsList[0]); \
         $n = $img.GetFrameCount($dim); \
         for ($i = 0; $i -lt $n; $i++) {{ [void]$img.SelectActiveFrame($dim, $i); $img.Save((Join-Path {dst} ('{{0:D4}}.png' -f $i)), [System.Drawing.Imaging.ImageFormat]::Png) }}; \
         $img.Dispose()",
        src = crate::sys::ps_quote(&path.to_string_lossy()),
        dst = crate::sys::ps_quote(&out_dir.to_string_lossy()),
    );
    let res = crate::sys::powershell(&script).map_err(|e| e.to_string())?;
    let mut files: Vec<_> = std::fs::read_dir(&out_dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().map(|x| x == "png").unwrap_or(false))
        .collect();
    files.sort();
    let pages: Vec<Vec<u8>> = files.iter().filter_map(|p| std::fs::read(p).ok()).collect();
    let _ = std::fs::remove_dir_all(&out_dir);
    if pages.is_empty() {
        return Err(format!("TIFF açılamadı: {}", String::from_utf8_lossy(&res.stderr).trim()));
    }
    Ok(pages)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn html_becomes_text() {
        let t = html_to_text("<html><head><style>p{}</style></head><body><p>İstinaf &amp; Formu</p><table><tr><td>Esas</td><td>2026/1</td></tr></table></body></html>");
        assert!(t.starts_with("İstinaf & Formu"), "{t}");
        assert!(t.contains("Esas") && t.contains("2026/1"));
        assert!(!t.contains("p{}"));
    }
}
