// Builds one PDF from a case's documents (date order, optional cover page) for printing.
import { PDFDocument } from "pdf-lib";
import type { CaseDoc, CaseFile } from "./types";
import { readForPreview } from "./api";
import { formatDate, plainText } from "./format";

const A4 = { w: 595.28, h: 841.89 };

/** The cover is drawn on a canvas so Turkish letters render with the system font (pdf-lib's built-in fonts lack ş, ğ, İ). */
function coverPng(c: CaseFile, docs: CaseDoc[]): Promise<Uint8Array> {
  const scale = 2;
  const cv = document.createElement("canvas");
  cv.width = A4.w * scale; cv.height = A4.h * scale;
  const g = cv.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = "#fff"; g.fillRect(0, 0, A4.w, A4.h);
  g.fillStyle = "#111";
  g.font = "bold 18px 'Segoe UI', Arial, sans-serif";
  g.fillText(c.court, 56, 96, A4.w - 112);
  g.font = "14px 'Segoe UI', Arial, sans-serif";
  g.fillText(`Esas: ${c.esas}`, 56, 124);
  g.fillText(c.parties, 56, 146, A4.w - 112);
  g.fillRect(56, 166, A4.w - 112, 1);
  g.font = "bold 12px 'Segoe UI', Arial, sans-serif";
  g.fillText("Evrak listesi", 56, 194);
  g.font = "12px 'Segoe UI', Arial, sans-serif";
  let y = 218;
  docs.forEach((d, i) => {
    if (y > A4.h - 60) return;
    g.fillText(`${i + 1}.  ${formatDate(d.date)}   ${d.name}`, 56, y, A4.w - 112);
    y += 20;
  });
  g.fillStyle = "#777";
  g.font = "10px 'Segoe UI', Arial, sans-serif";
  g.fillText(`Hazırlanma: ${new Date().toLocaleDateString("tr-TR")}`, 56, A4.h - 40);
  return new Promise((res) => cv.toBlob(async (b) => res(new Uint8Array(await b!.arrayBuffer())), "image/png"));
}

async function addImagePage(out: PDFDocument, png: Uint8Array) {
  const img = await out.embedPng(png);
  const s = Math.min(A4.w / img.width, A4.h / img.height);
  const page = out.addPage([A4.w, A4.h]);
  page.drawImage(img, { x: (A4.w - img.width * s) / 2, y: (A4.h - img.height * s) / 2, width: img.width * s, height: img.height * s });
}

/** Lays text out on A4 canvases (Times-like font, 2.5 cm margins) and returns one PNG per page. */
async function textPagesPng(text: string): Promise<Uint8Array[]> {
  const scale = 2, margin = 70, size = 11.5, lh = 17;
  const mk = () => {
    const cv = document.createElement("canvas");
    cv.width = A4.w * scale; cv.height = A4.h * scale;
    const g = cv.getContext("2d")!;
    g.scale(scale, scale);
    g.fillStyle = "#fff"; g.fillRect(0, 0, A4.w, A4.h);
    g.fillStyle = "#111"; g.font = `${size}px 'Times New Roman', serif`;
    return { cv, g };
  };
  const pages: HTMLCanvasElement[] = [];
  let { cv, g } = mk();
  let y = margin;
  const width = A4.w - margin * 2;
  for (const para of plainText(text).split("\n")) {
    const words = para.split(/\s+/);
    let line = "";
    const flush = () => {
      if (y > A4.h - margin) { pages.push(cv); ({ cv, g } = mk()); y = margin; }
      g.fillText(line, margin, y); y += lh; line = "";
    };
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width > width && line) { flush(); line = w; } else line = t;
    }
    flush();
  }
  pages.push(cv);
  return Promise.all(pages.map((c) => new Promise<Uint8Array>((res) => c.toBlob(async (b) => res(new Uint8Array(await b!.arrayBuffer())), "image/png"))));
}

export interface BuildResult { pdf: Uint8Array; skipped: string[] }

/** docs are printed oldest first, the way a physical file is kept. */
export async function buildPrintPdf(c: CaseFile, docs: CaseDoc[], withCover: boolean): Promise<BuildResult> {
  const ordered = [...docs].sort((a, b) => a.date.localeCompare(b.date));
  const out = await PDFDocument.create();
  const skipped: string[] = [];
  if (withCover) await addImagePage(out, await coverPng(c, ordered));
  for (const d of ordered) {
    const r = await readForPreview(d.path);
    if (r.kind === "pdf") {
      const src = await PDFDocument.load(r.bytes, { ignoreEncryption: true });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    } else if (r.kind === "pages") {
      for (const p of r.pages) await addImagePage(out, p);
    } else if (r.kind === "text") {
      for (const p of await textPagesPng(r.text)) await addImagePage(out, p);
    } else {
      skipped.push(d.name);
    }
  }
  return { pdf: await out.save(), skipped };
}
