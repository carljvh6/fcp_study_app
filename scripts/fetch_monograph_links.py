#!/usr/bin/env python3
"""Link each generic on the Medicines tab to free drug monographs, instead of SAMF (paid).

  python3 scripts/fetch_monograph_links.py

Writes src/data/monograph-links.json:
  msf:    {generic: [[route, title, url], ...]}  MSF "Essential drugs" pages (medicalguidelines.msf.org)
  sahpra: {generic: [[title, id], ...]}         SAHPRA MedsInfo products (medsinfo.sahpra.org.za/medicine/<id>),
                                                each with its official package insert (PI) and patient leaflet (PIL)

Only names, ids and URLs are stored: the monographs themselves stay on MSF's and SAHPRA's sites
and are opened live (neither grants reuse of its text).

SAHPRA products are matched to a generic through the price registry's trade names
(src/data/medicine-prices.json, built by build_medicine_prices.py), so combination products land
on the combination generic. Run it after build_medicine_prices.py.
"""

import html
import json
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "src/data/medicine-prices.json"
OUT = ROOT / "src/data/monograph-links.json"

MSF = "https://medicalguidelines.msf.org"
MSF_SECTIONS = {
    "Oral": "oral-drugs-16682382",
    "Injection": "injectable-drugs-16682404",
    "Infusion": "infusion-fluids-16688110",
    "Vaccine": "vaccines-immunoglobulins-and-antisera-16688228",
    "External": "drugs-for-external-use-antiseptics-and-disinfectants-16688511",
}
SAHPRA = "https://medsinfo.sahpra.org.za"
UA = {"User-Agent": "fcp-study-app link builder"}


def get(url: str) -> str:
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    return ""


def text(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


# ---------- generics and their brand names (mirrors brand() in src/lib/medicines/data.ts) ----------
FORM_WORDS = re.compile(
    r"\b(tablets?|tabets|tabs?|capsules?|caps|suspension|syrup|injection|infusion|solution|cream|ointment|drops|"
    r"sachets?|granules|powder|iv|im|vials?|ampoules?)\b",
    re.I,
)


def brand(trade: str) -> str:
    b = re.split(r"\s+(?=[\d,.]*\d)", trade.strip())[0]
    b = re.sub(r"\s+", " ", FORM_WORDS.sub("", b)).strip()
    return b or trade.strip()


def norm(s: str) -> str:
    s = s.lower().replace("®", " ").replace("™", " ")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


registry = json.loads(REGISTRY.read_text())
generics = [g["name"] for g in registry["generics"]]
brand_to_generics: dict[str, set[str]] = {}
for g in registry["generics"]:
    for p in g["products"]:
        b = norm(brand(p[0]))
        if len(b) >= 3 and re.search(r"[a-z]", b):
            brand_to_generics.setdefault(b, set()).add(g["name"])

# ---------- MSF Essential drugs ----------
ROUTE_WORDS = re.compile(
    r"\s+(oral|injectable|injection|aerosol|nebuliser solution|metered dose inhaler|inhaler|infusion|vaginal|rectal|"
    r"dermal|cream|ointment|eye drops|eye ointment|ear drops|solution|powder|gel|patch|implant|lotion|tincture|"
    r"shampoo|suppository|ovule|tablet|vaccine|transdermal)\b.*$",
    re.I,
)


def msf_aliases(title: str) -> list[str]:
    out = []
    for part in title.split(" = "):
        part = ROUTE_WORDS.sub("", part).strip()
        part = re.sub(r"\(.*?\)", "", part)
        out.append(part.replace("/", "+").strip())
    return [a for a in out if a]


def generic_key(name: str) -> str:
    """Components sorted, so "levodopa/carbidopa" finds "Carbidopa + levodopa"."""
    parts = [norm(p) for p in name.replace("/", "+").split("+")]
    return " + ".join(sorted(p for p in parts if p))


def lookup(alias: str) -> str | None:
    """The generic for an MSF name, dropping trailing qualifiers: "heparin sodium", "amphotericin b liposomal"."""
    key = generic_key(alias)
    while key:
        if key in by_key:
            return by_key[key]
        if " + " in key or " " not in key:
            return None
        key = key.rsplit(" ", 1)[0]
    return None


def route_label(title: str, section: str) -> str:
    """ "SALBUTAMOL metered dose inhaler" -> "Metered dose inhaler"; "oral"/"injectable" -> the section name."""
    m = ROUTE_WORDS.search(title)
    words = m.group(0).strip() if m else ""
    if not words or words.lower().split()[0] in ("oral", "injectable", "injection", "infusion", "vaccine"):
        return section
    return words[0].upper() + words[1:].lower()


by_key = {generic_key(g): g for g in generics}
# MSF lists alternative names as one-line pages that only point to the main entry.
STUBS = {"acetaminophen", "albuterol", "butylscopolamine", "nitroglycerin", "trinitrin", "vitamin k1", "co amoxiclav", "co artemether", "aspirin"}
msf: dict[str, list[list[str]]] = {}
for route, slug in MSF_SECTIONS.items():
    page = get(f"{MSF}/en/viewport/EssDr/english/{slug}.html")
    seen = set()
    for href, label in re.findall(r'<a[^>]*href="(/en/viewport/EssDr/english/[^"]+\.html)"[^>]*>(.*?)</a>', page, re.S):
        title = text(label)
        if href in seen or href.endswith(f"{slug}.html") or not title or title.upper() == title.lower():
            continue
        seen.add(href)
        if not re.match(r"^[A-Z][A-Z]", title.split(" ", 1)[0].strip("-")) and not re.match(r"^\w+ [A-Z]{3}", title):
            continue  # section headings, not drugs
        if norm(ROUTE_WORDS.sub("", title)) in STUBS:
            continue  # a cross-reference page ("ALBUTEROL aerosol" -> see SALBUTAMOL)
        for alias in msf_aliases(title):
            g = lookup(alias)
            if g is None:
                continue
            rows = msf.setdefault(g, [])
            if all(r[2] != MSF + href for r in rows):
                rows.append([route_label(title, route), title, MSF + href])
    time.sleep(0.5)

# ---------- SAHPRA MedsInfo ----------
companies = sorted(set(re.findall(r'href="/company/([^"]+)"', get(f"{SAHPRA}/companies"))))
sahpra: dict[str, list[list[str]]] = {}
brands_by_len = sorted(brand_to_generics, key=len, reverse=True)
for cid in companies:
    page = get(f"{SAHPRA}/company/{cid}")
    for mid, title in re.findall(r'<a[^>]*href="/medicine/([^"]+)"[^>]*>(.*?)</a>', page, re.S):
        title = text(title)
        t = norm(title)
        for b in brands_by_len:
            if t == b or t.startswith(b + " "):
                for g in brand_to_generics[b]:
                    rows = sahpra.setdefault(g, [])
                    if all(r[1] != mid for r in rows):
                        rows.append([title, mid])
                break
    time.sleep(0.3)

for rows in sahpra.values():
    rows.sort(key=lambda r: r[0].lower())

OUT.write_text(
    json.dumps(
        {
            "msfSource": "MSF Essential drugs: practical guidelines",
            "msfUrl": f"{MSF}/en/viewport/EssDr/english/essential-drugs-16682376.html",
            "sahpraSource": "SAHPRA Medicines Online Directory (MedsInfo)",
            "sahpraUrl": f"{SAHPRA}/home",
            "fetched": time.strftime("%Y-%m-%d"),
            "msf": dict(sorted(msf.items())),
            "sahpra": dict(sorted(sahpra.items())),
        },
        ensure_ascii=False,
        separators=(",", ":"),
    )
)
print(f"MSF: {len(msf)} generics; SAHPRA: {len(sahpra)} generics, {sum(map(len, sahpra.values()))} products, {len(companies)} companies")
