import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parsePart2Topics } from "./parse";

/** The Part II syllabus Markdown, converted from the CMSA FCP(SA) regulations (July 2025). */
export const PART2_SYLLABUS_PATH = path.join(process.cwd(), "docs", "fcp-part-2-syllabus.md");

// Read once at module scope: the file is part of the repo and is the same for every request.
export const part2Topics = parsePart2Topics(readFileSync(PART2_SYLLABUS_PATH, "utf-8"));
