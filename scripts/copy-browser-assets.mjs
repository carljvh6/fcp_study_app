// Copies files the browser loads at run time from node_modules to public/, so they always match
// the installed packages: PDF.js's worker and data files (character maps, standard fonts, image
// decoders) to public/pdfjs/, and SQLite's WebAssembly build (for on-device textbook search) to
// public/sqlite-wasm/. Runs after npm install and before dev/build. Both folders are git-ignored.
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

console.log("Copied PDF.js and SQLite browser files to public/pdfjs/ and public/sqlite-wasm/");
