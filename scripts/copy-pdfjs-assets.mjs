// Copies PDF.js's worker and data files (character maps, standard fonts, image decoders) from
// node_modules/pdfjs-dist to public/pdfjs/, where the reader loads them from. Runs after npm
// install and before dev/build, so they always match the installed pdfjs-dist. public/pdfjs/ is
// git-ignored.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve("pdfjs-dist/package.json"));
const out = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "pdfjs");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(path.join(root, "build", "pdf.worker.min.mjs"), path.join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
console.log(`Copied PDF.js assets to ${path.relative(process.cwd(), out)}/`);
