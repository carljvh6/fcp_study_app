import guidelinesJson from "@/data/guidelines.json";

/**
 * Curated treatment guidelines for the FCP(SA) Part II syllabus: the most-cited international
 * guideline for each high-yield topic, plus the South African ones the exam expects. Shown on the
 * Treatment guidelines tab. The list is src/data/guidelines.json (scripts/download_guideline_pdfs.py
 * reads it too), checked against the publishers' sites in December 2026: when a society publishes a
 * new version, update `year`, `title` and `pdf` there, and download and upload the new PDF.
 * `systems` are chapter names from src/data/reference/topics.json, plus "General" for guidelines
 * that cover every system.
 */

export type Guideline = {
  id: string;
  /** What the guideline is about, short ("Heart failure"). Searched and shown as the heading. */
  topic: string;
  /** Full title as published. */
  title: string;
  /** Who wrote it: ESC, KDIGO, SA National Department of Health... */
  body: string;
  /** Year of the current version. */
  year: number;
  systems: string[];
  /** South African guideline (national, or an SA society). */
  sa?: boolean;
  /** Where to read it: the publisher's page, or a PubMed search that finds it first. */
  url: string;
  /** One line on why it matters or what changed. */
  note?: string;
  /**
   * Where scripts/download_guideline_pdfs.py gets the PDF: a direct link, or the publisher's page
   * and a regex for the PDF link on it. Without it, the script looks for an open-access copy on
   * Europe PMC.
   */
  pdf?: string | { pages: string[]; match: string };
};

/** The PDFs are in the private Storage bucket as guidelines/<id>.pdf (storage.rules). */
export const GUIDELINES_FOLDER = "guidelines";

export const guidelines: Guideline[] = guidelinesJson;

