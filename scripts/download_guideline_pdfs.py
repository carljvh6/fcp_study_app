#!/usr/bin/env python3
"""
Download the treatment guideline PDFs listed in src/data/guidelines.json into docs/guidelines/,
one file per guideline named <id>.pdf, ready to upload on the Treatment guidelines tab
("Upload PDFs", owner only), which puts them in the private bucket under guidelines/.

Run it on your own computer (the cloud sandbox can't reach most publishers):

    python3 scripts/download_guideline_pdfs.py            # everything not downloaded yet
    python3 scripts/download_guideline_pdfs.py --force    # download again
    python3 scripts/download_guideline_pdfs.py gina-2026  # just these ids

Where a guideline's PDF comes from, in order:
  1. its "pdf" field: a direct PDF link, or {"pages": [...], "match": regex} to find the PDF link on
     the publisher's page (KDIGO, GOLD, GINA, WHO, NICE);
  2. the citation_pdf_url of its article page (Springer and other journals);
  3. Europe PMC / PMC: the open-access copy of the paper (by PMC id, PubMed id, or a title search).
Anything it can't get is listed at the end and in docs/guidelines/_missing.md with its link, so you
can save it by hand as docs/guidelines/<id>.pdf (or attach it to the card in the app).
Downloads use curl, which on a Mac uses the system's certificates.

PDFs are never committed: docs/guidelines/ is git-ignored and the repo is public.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "data" / "guidelines.json"
OUT = ROOT / "docs" / "guidelines"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
STOP = {"the", "and", "for", "with", "from", "into", "update", "guideline", "guidelines", "clinical", "practice", "management", "adults", "patients", "official", "recommendations"}


class FetchError(Exception):
    pass


def get(url: str, accept: str = "*/*", timeout: int = 120, tries: int = 3) -> tuple[bytes, str]:
    """
    Fetch with curl (macOS's curl uses the system certificates; Python's often has none). Busy
    answers (429, 503) are tried again after a pause.
    """
    for attempt in range(tries):
        with tempfile.NamedTemporaryFile() as body:
            res = subprocess.run(
                ["curl", "-sSL", "--fail", "--compressed", "--max-time", str(timeout), "-A", UA, "-H", f"Accept: {accept}",
                 "-o", body.name, "-w", "%{url_effective}", url],
                capture_output=True, text=True,
            )
            if res.returncode == 0:
                return Path(body.name).read_bytes(), res.stdout.strip() or url
            message = res.stderr.strip().splitlines()[-1] if res.stderr.strip() else f"curl exit {res.returncode}"
            if not re.search(r"\b(429|50[234])\b", message) or attempt == tries - 1:
                raise FetchError(message)
            time.sleep(5 * (attempt + 1))
    raise FetchError("unreachable")


def meta_pdf_link(html: bytes, base: str) -> str | None:
    """The citation_pdf_url meta tag most journal and PMC article pages carry."""
    m = re.search(rb'<meta[^>]+name=["\']citation_pdf_url["\'][^>]+content=["\']([^"\']+)', html, re.I) or re.search(
        rb'<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']citation_pdf_url', html, re.I
    )
    return urllib.parse.urljoin(base, m.group(1).decode().replace("&amp;", "&")) if m else None


def from_article_page(url: str) -> bytes | None:
    """The PDF linked from an article page's citation_pdf_url (Springer, Wiley, PMC, ...)."""
    if "pubmed.ncbi.nlm.nih.gov/?term=" in url or url.lower().endswith(".pdf"):
        return None
    try:
        html, final = get(url, "text/html")
    except FetchError as err:
        print(f"      {url}: {err}")
        return None
    if is_pdf(html):
        return html
    link = meta_pdf_link(html, final)
    return try_pdf(link) if link else None


def from_pmc_oa(pmcid: str) -> bytes | None:
    """PMC's open-access service: a PDF on the NCBI FTP site, for articles in the OA subset."""
    try:
        xml, _ = get(f"https://www.ncbi.nlm.nih.gov/pmc/utils/oa/oa.fcgi?id={pmcid}", "application/xml")
    except FetchError as err:
        print(f"      PMC OA service: {err}")
        return None
    m = re.search(rb'format="pdf"[^>]*href="([^"]+)"', xml)
    if not m:
        return None
    return try_pdf(m.group(1).decode().replace("ftp://", "https://"))


def is_pdf(data: bytes) -> bool:
    return data[:1024].lstrip().startswith(b"%PDF") and len(data) > 30_000


def try_pdf(url: str) -> bytes | None:
    try:
        data, _ = get(url, "application/pdf,*/*")
    except FetchError as err:
        print(f"      {url}: {err}")
        return None
    if is_pdf(data):
        return data
    print(f"      {url}: not a PDF")
    return None


def from_page(pages: list[str], pattern: str) -> bytes | None:
    rx = re.compile(pattern, re.I)
    for page in pages:
        try:
            html, final = get(page, "text/html")
        except FetchError as err:
            print(f"      {page}: {err}")
            continue
        seen = []
        for m in rx.finditer(html.decode("utf-8", "replace")):
            link = urllib.parse.urljoin(final, m.group(0).replace("&amp;", "&"))
            if link in seen:
                continue
            seen.append(link)
            data = try_pdf(link)
            if data:
                return data
        if not seen:
            print(f"      {page}: no link matching {pattern}")
    return None


def epmc_search(query: str) -> list[dict]:
    url = f"{EPMC}?{urllib.parse.urlencode({'query': query, 'format': 'json', 'resultType': 'core', 'pageSize': 15})}"
    try:
        data, _ = get(url, "application/json")
    except FetchError as err:
        print(f"      Europe PMC search failed: {err}")
        return []
    return json.loads(data).get("resultList", {}).get("result", [])


def words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2 and w not in STOP}


def find_pmcid(g: dict) -> str | None:
    url = g["url"]
    m = re.search(r"PMC\d+", url)
    if m:
        return m.group(0)
    m = re.search(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", url)
    if m:
        hits = epmc_search(f"EXT_ID:{m.group(1)} AND SRC:MED")
        return next((h["pmcid"] for h in hits if h.get("pmcid")), None)
    # Title search: the published title shares most of its words with ours.
    title = re.sub(r"\(.*?\)", "", g["title"])
    want = words(title)
    terms = sorted(want, key=len, reverse=True)[:8]
    if not terms:
        return None
    year = g["year"]
    query = " AND ".join(f"TITLE:{t}" for t in terms) + f" AND PUB_YEAR:[{year - 2} TO {year + 1}] AND HAS_FT:Y"
    best, best_score = None, 0.0
    for h in epmc_search(query):
        if not h.get("pmcid"):
            continue
        score = len(want & words(h.get("title", ""))) / max(len(want), 1)
        if score > best_score:
            best, best_score = h["pmcid"], score
    return best if best_score >= 0.6 else None


def from_epmc(g: dict) -> bytes | None:
    pmcid = find_pmcid(g)
    if not pmcid:
        print("      no open-access copy found on Europe PMC")
        return None
    print(f"      {pmcid}")
    data = from_pmc_oa(pmcid)
    if data:
        return data
    for url in (
        f"https://europepmc.org/backend/ptpmcrender.fcgi?accid={pmcid}&blobtype=pdf",
        f"https://europepmc.org/articles/{pmcid}?pdf=render",
    ):
        data = try_pdf(url)
        if data:
            return data
    return from_article_page(f"https://pmc.ncbi.nlm.nih.gov/articles/{pmcid}/")


def fetch(g: dict) -> bytes | None:
    pdf = g.get("pdf")
    if isinstance(pdf, str):
        data = try_pdf(pdf)
        if data:
            return data
    elif isinstance(pdf, dict):
        data = from_page(pdf["pages"], pdf["match"])
        if data:
            return data
    return from_article_page(g["url"]) or from_epmc(g)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ids", nargs="*", help="only these guideline ids")
    ap.add_argument("--force", action="store_true", help="download again even if the file exists")
    args = ap.parse_args()
    if not shutil.which("curl"):
        print("This script needs curl.")
        return 1

    guidelines = json.loads(DATA.read_text())
    if args.ids:
        guidelines = [g for g in guidelines if g["id"] in set(args.ids)]
    OUT.mkdir(parents=True, exist_ok=True)

    got, had, missing = [], [], []
    for i, g in enumerate(guidelines, 1):
        target = OUT / f"{g['id']}.pdf"
        if target.exists() and not args.force:
            had.append(g)
            continue
        print(f"[{i}/{len(guidelines)}] {g['id']}: {g['topic']} ({g['body']} {g['year']})")
        data = fetch(g)
        if data:
            target.write_bytes(data)
            got.append(g)
            print(f"      saved {target.relative_to(ROOT)} ({len(data) / 1e6:.1f} MB)")
        else:
            missing.append(g)
        time.sleep(1.5)

    lines = [
        "# Guideline PDFs to get by hand",
        "",
        "Open the link, download the PDF and save it here as `<id>.pdf` (or attach it to the card on the Treatment guidelines tab).",
        "",
        *(f"- `{g['id']}.pdf`: {g['title']} ({g['body']} {g['year']}) {g['url']}" for g in missing),
        "",
    ]
    (OUT / "_missing.md").write_text("\n".join(lines))

    print(f"\nDownloaded {len(got)}, already had {len(had)}, missing {len(missing)}.")
    if missing:
        print(f"Missing (also in {(OUT / '_missing.md').relative_to(ROOT)}):")
        for g in missing:
            print(f"  {g['id']}: {g['url']}")
    print(f"\nNext: on the Treatment guidelines tab, press 'Upload PDFs' and pick everything in {OUT.relative_to(ROOT)}/.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
