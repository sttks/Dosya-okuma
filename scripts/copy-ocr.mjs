// Copies the offline OCR engine, the Turkish language data and pdf.js font maps into
// public/, so the app reads scanned papers without ever going online.
import { cpSync, existsSync, mkdirSync } from "node:fs";

const out = "public/ocr";
mkdirSync(out, { recursive: true });
const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/tur/4.0.0_best_int/tur.traineddata.gz", "tur.traineddata.gz"],
];
for (const [src, name] of files) {
  if (!existsSync(src)) throw new Error(`Eksik: ${src} (npm install çalıştırın)`);
  cpSync(src, `${out}/${name}`);
}
cpSync("node_modules/pdfjs-dist/cmaps", "public/pdfjs/cmaps", { recursive: true });
cpSync("node_modules/pdfjs-dist/standard_fonts", "public/pdfjs/standard_fonts", { recursive: true });
