#!/usr/bin/env python3
"""Build src/data/medicine-doses.json: adult doses for the Medicine prices tab, each with its source.

Sources, in the order the tab shows them:
  1. src/data/medicine-doses-curated.tsv: doses summarised by hand from the SAASP antibiotic guide
     (2026, its dosing is in flowchart images, so it can't be parsed) and from guideline dosing
     tables (ESC heart failure, AF and ACS; SA ART and RR-TB; ADA/EASD hyperglycaemic crises; WAO
     anaphylaxis; GINA). Columns: drug, route, dose, for, page (PDF page), source key.
  2. The National Department of Health's Standard Treatment Guidelines and Essential Medicines List
     (STGs/EML): Hospital Level Adults and Primary Healthcare. Every "• Drug, route, dose." line
     in the treatment sections is taken, with its section heading and PDF page. Download the
     newest PDFs from https://www.health.gov.za/nhi-edp-stgs-eml/ and run:

    python3 scripts/build_medicine_doses.py --hospital Hospital-Level-....pdf --phc Primary-Healthcare-....pdf

Needs pdftotext (poppler). Doses are matched to generic names with the same rules as
build_medicine_prices.py, so run that first when the price registry changes.
"""

import argparse
import csv
import json
import re
import subprocess
import sys
from collections import OrderedDict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_medicine_prices import base_ingredient  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CURATED = ROOT / "src" / "data" / "medicine-doses-curated.tsv"
PRICES = ROOT / "src" / "data" / "medicine-prices.json"
OUT = ROOT / "src" / "data" / "medicine-doses.json"

SOURCES = {
    "saasp": "SAASP Antibiotic Guide 2026",
    "eml-hosp": "SA EML Hospital Adults 2024 (Sep 2026)",
    "eml-phc": "SA EML Primary Healthcare 2024 (Sep 2026)",
    "esc-hf": "ESC Heart Failure guideline",
    "esc-af": "ESC Atrial Fibrillation 2024",
    "esc-acs": "ESC ACS 2023",
    "sa-art": "SA ART guideline 2023",
    "sa-rrtb": "SA RR-TB guideline 2023",
    "ada-dka": "ADA/EASD Hyperglycaemic Crises 2024",
    "wao-ana": "WAO Anaphylaxis 2020",
    "gina": "GINA 2026",
}
ORDER = list(SOURCES)

HEAD = re.compile(r"^\s*(\d+(?:\.\d+)+)\s+([A-Z][A-Z0-9 ,’'()/&:\-–]+[A-Z)])\s*$")
BULLET = re.compile(r"^\s*•\s+(.*)$")
ROUTE = r"(oral|IV|IM|SC|slow IV|IV infusion|IV bolus|inhaled|inhalation|nebulised|rectal|sublingual|topical|PV|intranasal|SL)"
DRUG = re.compile(r"^([A-Z][A-Za-z0-9 /()+\-]{2,60}?),\s*" + ROUTE + r"\b[ ,:]*(.*)$")
LOE = re.compile(r"\s*LoE:\s?\S+(\s[ivxlc]+\b)?")


def stg_doses(pdf: Path):
    """Every '• Drug, route, dose.' line in an STG/EML PDF, up to its appendices."""
    text = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True).stdout
    heading, out = "", []
    for page_no, page in enumerate(text.split("\f"), start=1):
        lines = page.split("\n")
        first = next((l.strip() for l in lines if l.strip()), "")
        if page_no > 30 and re.match(r"^(APPENDIX|INDEX|ABBREVIATIONS)", first):
            break
        refs = False
        for i, line in enumerate(lines):
            h = HEAD.match(line)
            if h and len(h.group(2)) > 3:
                title = re.sub(r"\(([a-z]{2,6})\)", lambda m: f"({m.group(1).upper()})", h.group(2).capitalize())
                heading = f"{h.group(1)} {title}"
                refs = False
            if re.match(r"^\s*References\s*$", line, re.I):
                refs = True
            b = BULLET.match(line)
            if not b or refs:
                continue
            dose_text = b.group(1)
            j = i + 1
            while (j < len(lines) and lines[j].strip() and lines[j].startswith("  ") and len(dose_text) < 300
                   and not BULLET.match(lines[j]) and not HEAD.match(lines[j]) and not re.match(r"^\s*(o|–|-)\s", lines[j])):
                dose_text += " " + lines[j].strip()
                j += 1
            dose_text = re.sub(r"\s+", " ", LOE.sub("", dose_text)).strip()
            m = DRUG.match(dose_text)
            if m and re.search(r"\d", m.group(3)):
                dose = re.sub(r"\.\s+\d+(?:\.\d+)*$", "", m.group(3).strip())  # trailing footnote numbers
                out.append((m.group(1).strip(), m.group(2), dose.rstrip(". "), heading, page_no))
    return out


# Names the STGs and guidelines use for a generic the price registry spells differently.
ALIASES = {
    "cotrimoxazole": "sulfamethoxazole + trimethoprim",
    "unfractionated heparin": "heparin",
    "beclomethasone": "beclometasone",
    "magnesium sulphate": "magnesium sulfate",
    "valproate": "sodium valproate",
    "vitamin k": "phytomenadione",
    "vitamin k1": "phytomenadione",
    "sulfasalazine": "sulphasalazine",
    "rosuvastain": "rosuvastatin",
    "abc": "abacavir",
    "dtg": "dolutegravir",
    "tdf": "tenofovir disoproxil",
    "nvp": "nevirapine",
    "amphotericin b deoxycholate": "amphotericin b",
    "conjugated estrogens": "conjugated oestrogen",
    "fluticasone + salmeterol": "fluticasone propionate + salmeterol",
    "albumin": "human albumin",
    "flupenthixol decanoate": "flupenthixol",
}
# Bullet lines that aren't a medicine.
NOT_MEDICINES = {"placebo", "pre-treat with adrenaline", "len", "high potency sunblock"}


# STG lines aimed at children ("10–15 mg/kg/dose ... See dosing table") are left out: the tab is for adults.
PAEDIATRIC = re.compile(r"dosing( \d+)? tables?|mg/kg/dose\b.*as required", re.I)


def tidy_dose(dose: str) -> str:
    """One wording for the same dose, so repeats across sections and sources merge."""
    d = dose.replace("\uf0a7", " ").replace("\uf0b7", " ")
    d = re.split(r"\s(?:OR|AND ADD|AND)\b(?=\s|$)|\s+e\.g\.:?\s*$", d)[0]
    d = re.sub(r"(\d)\s*(mg|g|mcg|µg|mL|mmol|units?|U|MU|IU)\b", r"\1 \2", d)
    d = re.sub(r"\bto(\d)", r"to \1", d)
    d = re.sub(r"(\d[\d.,]*)\s*(mg|g|mcg|µg)?\s+to\s+(\d)", lambda m: f"{m.group(1)} {m.group(2)}–{m.group(3)}" if m.group(2) else f"{m.group(1)}–{m.group(3)}", d)
    d = d.replace(" –", "–") if re.search(r"\d –\d", d) else d
    d = re.sub(r"\bonce daily\b", "daily", d)
    d = re.sub(r"\bwhen required\b", "as required", d)
    d = re.sub(r"\(maximum of", "(to a maximum of", d)
    d = re.sub(r"(\d),\s+(\d)", r"\1 \2", d)  # "500 mg–1 g, 4–6 hourly"
    d = re.sub(r"(g|mg),\s+(\d)", r"\1 \2", d)
    d = re.sub(r"\bas a single dose\b", "single dose", d)
    d = re.sub(r"\btwice daily\b", "12 hourly", d)
    d = re.sub(r"^(?:start|initiate)(?: with| at)?\s+", "start ", d, flags=re.I)
    d = re.sub(r"^target dose,?\s+", "target ", d, flags=re.I)
    d = re.sub(r"\s+", " ", d).strip(" .,;")
    d = re.sub(r"\.\s*\d+$", "", d)  # a footnote number left at the end
    return d


def generic_key(drug: str) -> str:
    drug = re.sub(r"\(.*?\)", " ", drug)
    drug = re.sub(r"\s\d[\d.,]*\b.*$", "", drug)  # "Cotrimoxazole 160/800" -> "Cotrimoxazole"
    parts = [base_ingredient(p) for p in re.split(r"\s*(?:/|\+)\s*", drug) if p.strip()]
    parts = [ALIASES.get(p, p) for p in parts if p]
    key = " + ".join(sorted(set(parts)))
    return ALIASES.get(key, key)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--hospital", type=Path, required=True)
    ap.add_argument("--phc", type=Path, required=True)
    args = ap.parse_args()

    rows = []
    with CURATED.open() as f:
        for r in csv.DictReader(f, delimiter="\t"):
            rows.append((r["drug"], r["route"], r["dose"], r["for"], int(r["page"]), r["source"]))
    for src, pdf in (("eml-hosp", args.hospital), ("eml-phc", args.phc)):
        rows += [(*d, src) for d in stg_doses(pdf)]

    names = {g["name"].lower(): g["name"] for g in json.loads(PRICES.read_text())["generics"]}
    # One entry per generic, route and dose wording, however many sources and conditions give it.
    doses: dict[str, OrderedDict] = {}
    for drug, route, dose, for_, page, src in rows:
        key = generic_key(drug)
        if not key or key in NOT_MEDICINES:
            continue
        if key not in names and key.replace(" disoproxil", "") in names:
            key = key.replace(" disoproxil", "")
        dose = tidy_dose(dose)
        if not dose or (src.startswith("eml") and PAEDIATRIC.search(dose)):
            continue
        entry = doses.setdefault(key, OrderedDict())
        k = (route.lower(), re.sub(r"\W+", " ", dose.lower()).strip())
        e = entry.setdefault(k, {"route": route, "dose": dose, "for": [], "refs": []})
        for_ = re.sub(r"\s+", " ", for_ or "").strip()
        if for_ and for_ not in e["for"]:
            e["for"].append(for_)
        if [src, page] not in e["refs"]:
            e["refs"].append([src, page])

    out = {}
    for key, entry in doses.items():
        items = sorted(entry.values(), key=lambda e: (min(ORDER.index(r[0]) for r in e["refs"]), -len(e["refs"])))
        for e in items:
            e["refs"].sort(key=lambda r: (ORDER.index(r[0]), r[1]))
        name = names.get(key, key[:1].upper() + key[1:])
        out[name] = [[e["route"], e["dose"], e["for"], e["refs"]] for e in items]
    data = {"sources": SOURCES, "columns": ["route", "dose", "for (conditions)", "refs ([source, page])"], "doses": dict(sorted(out.items()))}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    matched = sum(1 for n in out if n.lower() in names)
    print(f"{sum(len(v) for v in out.values())} doses for {len(out)} generics ({matched} in the price registry) -> {OUT}")
    missing = sorted(n for n in out if n.lower() not in names)
    print("Not in the price registry:", ", ".join(missing))


if __name__ == "__main__":
    main()
