import "server-only";
import { gunzipSync } from "node:zlib";
import type { Guideline } from "./data";

/**
 * Finds and downloads a guideline's PDF on the server (App Hosting can reach publishers that
 * browsers' sandboxes and the owner's network can't always). The same steps as
 * scripts/download_guideline_pdfs.py:
 *   1. the guideline's `pdf` field: a direct link, or the publisher's page and a regex for the link;
 *   2. the citation_pdf_url of its article page;
 *   3. the open-access copy on PMC (OA service) or Europe PMC, by PMC id, PubMed id or title.
 */

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const MAX_BYTES = 150 * 1024 * 1024;
const STOP = new Set(
  "the and for with from into update guideline guidelines clinical practice management adults patients official recommendations".split(" "),
);

export type Found = { data: Uint8Array; source: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string, accept = "*/*"): Promise<{ body: Uint8Array; url: string; type: string }> {
  let res: Response | null = null;
  // Busy answers (429, 503) are tried again after a pause.
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: accept },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
    if (res.status !== 429 && res.status !== 503) break;
    await sleep(4000 * (attempt + 1));
  }
  if (!res) throw new Error("no response");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const size = Number(res.headers.get("content-length") ?? 0);
  if (size > MAX_BYTES) throw new Error(`too big (${Math.round(size / 1e6)} MB)`);
  const body = new Uint8Array(await res.arrayBuffer());
  if (body.byteLength > MAX_BYTES) throw new Error("too big");
  return { body, url: res.url || url, type: res.headers.get("content-type") ?? "" };
}

export const isPdf = (data: Uint8Array) =>
  data.byteLength > 30_000 && new TextDecoder().decode(data.subarray(0, 1024)).trimStart().startsWith("%PDF");

const text = (data: Uint8Array) => new TextDecoder().decode(data);

async function tryPdf(url: string, log: string[]): Promise<Found | null> {
  try {
    const { body } = await get(url, "application/pdf,*/*");
    if (isPdf(body)) return { data: body, source: url };
    log.push(`${url}: not a PDF`);
  } catch (err) {
    log.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return null;
}

function metaPdfLink(html: string, base: string): string | null {
  const m =
    html.match(/<meta[^>]+name=["']citation_pdf_url["'][^>]+content=["']([^"']+)/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']citation_pdf_url/i);
  return m ? new URL(m[1].replace(/&amp;/g, "&"), base).href : null;
}

async function fromPage(pages: string[], pattern: string, log: string[]): Promise<Found | null> {
  const rx = new RegExp(pattern, "gi");
  for (const page of pages) {
    let html: string, final: string;
    try {
      const res = await get(page, "text/html");
      html = text(res.body);
      final = res.url;
    } catch (err) {
      log.push(`${page}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    const links = [...new Set([...html.matchAll(rx)].map((m) => new URL(m[0].replace(/&amp;/g, "&"), final).href))];
    if (!links.length) log.push(`${page}: no link matching ${pattern}`);
    for (const link of links) {
      const found = await tryPdf(link, log);
      if (found) return found;
    }
  }
  return null;
}

/** A direct PDF, or the PDF an article page names in citation_pdf_url. */
export async function fromArticlePage(url: string, log: string[]): Promise<Found | null> {
  if (url.includes("pubmed.ncbi.nlm.nih.gov/?term=")) return null;
  try {
    const res = await get(url, "text/html,application/pdf");
    if (isPdf(res.body)) return { data: res.body, source: url };
    const link = metaPdfLink(text(res.body), res.url);
    if (link) return tryPdf(link, log);
    log.push(`${url}: no PDF link on the page`);
  } catch (err) {
    log.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return null;
}

type EpmcHit = { pmcid?: string; title?: string };

async function epmcSearch(query: string, log: string[]): Promise<EpmcHit[]> {
  try {
    const params = new URLSearchParams({ query, format: "json", resultType: "lite", pageSize: "15" });
    const { body } = await get(`${EPMC}?${params}`, "application/json");
    return (JSON.parse(text(body)) as { resultList?: { result?: EpmcHit[] } }).resultList?.result ?? [];
  } catch (err) {
    log.push(`Europe PMC search: ${err instanceof Error ? err.message : String(err)}`);
    return [];
  }
}

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w)));

async function findPmcid(g: Guideline, log: string[]): Promise<string | null> {
  const pmc = g.url.match(/PMC\d+/);
  if (pmc) return pmc[0];
  const pmid = g.url.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/);
  if (pmid) return (await epmcSearch(`EXT_ID:${pmid[1]} AND SRC:MED`, log)).find((h) => h.pmcid)?.pmcid ?? null;
  const want = words(g.title.replace(/\(.*?\)/g, ""));
  const terms = [...want].sort((a, b) => b.length - a.length).slice(0, 8);
  if (!terms.length) return null;
  const query = `${terms.map((t) => `TITLE:${t}`).join(" AND ")} AND PUB_YEAR:[${g.year - 2} TO ${g.year + 1}] AND HAS_FT:Y`;
  let best: string | null = null;
  let bestScore = 0;
  for (const h of await epmcSearch(query, log)) {
    if (!h.pmcid) continue;
    const got = words(h.title ?? "");
    const score = [...want].filter((w) => got.has(w)).length / Math.max(want.size, 1);
    if (score > bestScore) [best, bestScore] = [h.pmcid, score];
  }
  return bestScore >= 0.6 ? best : null;
}

/** The largest PDF inside a .tar.gz (PMC's open-access package). */
function pdfFromTarGz(gz: Uint8Array): Uint8Array | null {
  const tar = gunzipSync(gz);
  const str = (a: number, b: number) => new TextDecoder().decode(tar.subarray(a, b)).replace(/\0[\s\S]*$/, "");
  let best: Uint8Array | null = null;
  for (let off = 0; off + 512 <= tar.length; ) {
    const name = str(off, off + 100);
    if (!name) break;
    const size = parseInt(str(off + 124, off + 136).trim() || "0", 8);
    const full = `${str(off + 345, off + 500)}${name}`;
    const start = off + 512;
    if (/\.pdf$/i.test(full) && (!best || size > best.byteLength)) best = tar.subarray(start, start + size);
    off = start + Math.ceil(size / 512) * 512;
  }
  return best && isPdf(best) ? new Uint8Array(best) : null;
}

async function fromPmc(g: Guideline, log: string[]): Promise<Found | null> {
  const pmcid = await findPmcid(g, log);
  if (!pmcid) {
    log.push("no open-access copy found on Europe PMC");
    return null;
  }
  try {
    const { body } = await get(`https://www.ncbi.nlm.nih.gov/pmc/utils/oa/oa.fcgi?id=${pmcid}`, "application/xml");
    const xml = text(body);
    const https = (href: string) => href.replace(/^ftp:\/\//, "https://");
    const pdfHref = xml.match(/format="pdf"[^>]*href="([^"]+)"/)?.[1];
    if (pdfHref) {
      const found = await tryPdf(https(pdfHref), log);
      if (found) return found;
    }
    // Most open-access articles come only as a package (.tar.gz) that holds the PDF.
    const tgzHref = xml.match(/format="tgz"[^>]*href="([^"]+)"/)?.[1];
    if (tgzHref) {
      const { body: gz } = await get(https(tgzHref));
      const pdf = pdfFromTarGz(gz);
      if (pdf) return { data: pdf, source: https(tgzHref) };
      log.push(`${pmcid}: no PDF in the open-access package`);
    } else if (!pdfHref) {
      log.push(`${pmcid}: not in PMC's open-access set`);
    }
  } catch (err) {
    log.push(`PMC OA service: ${err instanceof Error ? err.message : String(err)}`);
  }
  for (const url of [
    `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf`,
    `https://europepmc.org/articles/${pmcid}?pdf=render`,
  ]) {
    const found = await tryPdf(url, log);
    if (found) return found;
  }
  return fromArticlePage(`https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`, log);
}

export async function findGuidelinePdf(g: Guideline, log: string[]): Promise<Found | null> {
  if (typeof g.pdf === "string") {
    const found = await tryPdf(g.pdf, log);
    if (found) return found;
  } else if (g.pdf) {
    const found = await fromPage(g.pdf.pages, g.pdf.match, log);
    if (found) return found;
  }
  return (await fromArticlePage(g.url, log)) ?? (await fromPmc(g, log));
}
