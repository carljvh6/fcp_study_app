// Copies files the browser loads at run time from node_modules to public/, so they always match
// the installed packages: PDF.js's worker and data files (character maps, standard fonts, image
// decoders) to public/pdfjs/, SQLite's WebAssembly build (for on-device textbook search) to
// public/sqlite-wasm/, and ONNX Runtime's (for reading photos of patient lists) to public/ocr/.
// Runs after npm install and before dev/build. The folders are git-ignored.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const pub = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public");
const fresh = (dir) => {
  const out = path.join(pub, dir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  return out;
};

const pdfjs = path.dirname(require.resolve("pdfjs-dist/package.json"));
const pdfOut = fresh("pdfjs");
cpSync(path.join(pdfjs, "build", "pdf.worker.min.mjs"), path.join(pdfOut, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(path.join(pdfjs, dir), path.join(pdfOut, dir), { recursive: true });

const sqlite = path.dirname(require.resolve("@sqlite.org/sqlite-wasm/package.json"));
cpSync(path.join(sqlite, "dist", "sqlite3.wasm"), path.join(fresh("sqlite-wasm"), "sqlite3.wasm"));

const ort = path.dirname(require.resolve("onnxruntime-web/wasm"));
cpSync(path.join(ort, "ort-wasm-simd-threaded.wasm"), path.join(fresh("ocr"), "ort-wasm-simd-threaded.wasm"));

console.log("Copied the PDF.js, SQLite and ONNX Runtime browser files to public/pdfjs/, public/sqlite-wasm/ and public/ocr/");
