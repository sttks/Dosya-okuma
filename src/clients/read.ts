// Gets the text out of a client paper, entirely on this computer:
// PDFs with a text layer are read directly; scans and photos go through
// Tesseract OCR (Turkish), whose engine and language data ship with the app.
import * as pdfjs from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker, type Worker } from "tesseract.js";
import { readForPreview } from "../api";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
const base = () => new URL("./", document.baseURI).href;

let ocr: Promise<Worker> | null = null;
function ocrWorker(): Promise<Worker> {
  ocr ??= createWorker("tur", 1, {
    workerPath: `${base()}ocr/worker.min.js`,
    corePath: `${base()}ocr/`,
    langPath: `${base()}ocr/`,
    workerBlobURL: false,
    gzip: true,
    cacheMethod: "none",
  });
  return ocr;
}

export async function stopOcr() {
  const w = ocr;
  ocr = null;
  if (w) await (await w).terminate();
}

/** OCR wants upright, reasonably large, grey pages. */
async function ocrImage(src: Blob | HTMLCanvasElement): Promise<string> {
  const w = await ocrWorker();
  const { data } = await w.recognize(src, { rotateAuto: true });
  return data.text;
}

const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

export async function pdfText(bytes: Uint8Array, maxPages = 2): Promise<string> {
  const doc = await pdfjs.getDocument({
    data: bytes,
    cMapUrl: `${base()}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base()}pdfjs/standard_fonts/`,
    isEvalSupported: false,
  }).promise;
  try {
    const n = Math.min(doc.numPages, maxPages);
    let text = "";
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      for (const it of tc.items) if ("str" in it) text += it.str + (it.hasEOL ? "\n" : " ");
      text += "\n";
    }
    if (letters(text) >= 80) return text;
    // A scan inside a PDF: draw each page and read it.
    let out = "";
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(3, 2200 / v1.width) });
      const cv = document.createElement("canvas");
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      await page.render({ canvasContext: cv.getContext("2d")!, viewport: vp }).promise;
      out += (await ocrImage(cv)) + "\n";
    }
    return out;
  } finally {
    await doc.destroy();
  }
}

export async function imageText(png: Uint8Array): Promise<string> {
  return ocrImage(new Blob([png], { type: "image/png" }));
}

/** Text of the first pages of any supported paper on disk. */
export async function paperText(path: string): Promise<string> {
  const r = await readForPreview(path);
  if (r.kind === "pdf") return pdfText(r.bytes);
  if (r.kind === "pages") {
    let t = "";
    for (const p of r.pages.slice(0, 2)) t += (await imageText(p)) + "\n";
    return t;
  }
  return "";
}
