#!/usr/bin/env python3
"""Build src/data/ibcc-chapters.json: the chapter list of the Internet Book of Critical Care (IBCC).

Reads IBCC's own contents page (https://emcrit.org/ibcc/toc/) and keeps only the structure: each
system, its headings, and each chapter's title and link. No chapter text is copied; the app opens
chapters on emcrit.org, so they're always the current version.

  python3 scripts/build_ibcc_index.py            # fetch the contents page
  python3 scripts/build_ibcc_index.py toc.html   # or parse a saved copy
"""
import html
import json
import re
import sys
import urllib.request
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

TOC_URL = "https://emcrit.org/ibcc/toc/"
OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "ibcc-chapters.json"
CHAPTER_RE = re.compile(r"^https://emcrit\.org/ibcc/([A-Za-z0-9_-]+)/?(?:#.*)?$")


class TocParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_content = False
        self.depth = 0
        self.systems = []  # [{name, headings: [{name, groups: [{name, chapters}]}]}]
        self.capture = None  # "h3", "h4", "strong", "a"
        self.text = ""
        self.href = None
        self.li_depth = 0
        self.group_li_depth = None  # li depth of the current <strong> group

    # The current place to add chapters.
    def _group(self, create_name=None):
        if not self.systems:
            self.systems.append({"name": "Intro", "headings": []})
        system = self.systems[-1]
        if not system["headings"]:
            system["headings"].append({"name": "", "groups": []})
        heading = system["headings"][-1]
        if create_name is not None or not heading["groups"]:
            heading["groups"].append({"name": create_name or "", "chapters": []})
        return heading["groups"][-1]

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if not self.in_content:
            if tag == "div" and "entry-content" in (a.get("class") or "").split():
                self.in_content = True
                self.depth = 1
            return
        if tag == "div":
            self.depth += 1
        if tag == "li":
            self.li_depth += 1
        if tag in ("h3", "h4") or (tag == "strong" and self.li_depth and self.capture is None):
            self.capture, self.text, self.href = tag, "", None
        elif tag == "a" and self.capture in ("h4", "strong"):
            self.href = a.get("href") or ""  # a heading that is itself a chapter
        elif tag == "a" and self.capture is None:
            self.capture, self.text, self.href = "a", "", a.get("href") or ""

    def handle_endtag(self, tag):
        if not self.in_content:
            return
        if tag == "div":
            self.depth -= 1
            if self.depth == 0:
                self.in_content = False
                return
        if tag == "li":
            if self.group_li_depth == self.li_depth:
                self.group_li_depth = None
                self._group("")  # chapters after the group belong to no group
            self.li_depth -= 1
        if self.capture != tag:
            return
        name = " ".join(self.text.split())
        self.capture = None
        if tag == "h3":
            self.systems.append({"name": name.capitalize(), "headings": []})
            self.group_li_depth = None
        elif tag == "h4":
            if self.systems:
                self.systems[-1]["headings"].append({"name": name, "groups": []})
            self.group_li_depth = None
            self._add_heading_chapter(name)
        elif tag == "strong":
            self.group_li_depth = self.li_depth
            self._group(name)
            self._add_heading_chapter(name)
        elif tag == "a":
            m = CHAPTER_RE.match(self.href)
            if m and m.group(1) not in ("toc",) and name and self.systems:
                self._group()["chapters"].append({"title": name, "slug": m.group(1)})

    def _add_heading_chapter(self, name):
        m = CHAPTER_RE.match(self.href or "")
        if m and m.group(1) != "toc" and name and self.systems:
            self._group()["chapters"].append({"title": name, "slug": m.group(1)})

    def handle_data(self, data):
        if self.capture:
            self.text += data


def main():
    if len(sys.argv) > 1:
        page = Path(sys.argv[1]).read_text(encoding="utf-8")
    else:
        req = urllib.request.Request(TOC_URL, headers={"User-Agent": "fcp-study-app ibcc-index"})
        page = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")
    p = TocParser()
    p.feed(page)
    systems = []
    for s in p.systems:
        headings = []
        for h in s["headings"]:
            groups = [g for g in h["groups"] if g["chapters"]]
            if groups:
                headings.append({"name": h["name"], "groups": groups})
        if headings:
            systems.append({"name": s["name"], "headings": headings})
    slugs = {c["slug"] for s in systems for h in s["headings"] for g in h["groups"] for c in g["chapters"]}
    out = {
        "source": TOC_URL,
        "fetchedOn": date.today().isoformat(),
        "systems": systems,
    }
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(systems)} systems, {len(slugs)} chapters -> {OUT}")


if __name__ == "__main__":
    main()
