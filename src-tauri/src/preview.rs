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
        _ => Ok(Preview::Unsupported { reason: "Bu evrak türü önizlenemiyor.".into() }),
    }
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
