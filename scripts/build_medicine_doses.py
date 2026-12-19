#!/usr/bin/env python3
"""Build src/data/medicine-doses.json: adult and children's doses for the Medicine prices tab, each with its source.

Sources, in the order the tab shows them:
  1. src/data/medicine-doses-curated.tsv: doses summarised by hand from the SAASP antibiotic guide
     (2026, its dosing is in flowchart images, so it can't be parsed) and from guideline dosing
     tables (ESC heart failure, AF and ACS; SA ART and RR-TB; ADA/EASD hyperglycaemic crises; WAO
     anaphylaxis; GINA). Columns: drug, route, dose, for, page (PDF page), source key.
  2. The National Department of Health's Standard Treatment Guidelines and Essential Medicines List
     (STGs/EML): Hospital Level Adults and Primary Healthcare. Every "• Drug, route, dose." line
     in the treatment sections is taken, with its section heading and PDF page.
  3. Children: the Paediatric Hospital STGs/EML (every dose line), the PHC lines under a "Children"
     label (or weight-based with a dosing-table note), and the PHC "Standard paediatric dosing
     tables" (Appendix IV), whose weight bands (weight, dose, usual age) are kept with the dose.

Download the newest PDFs from https://www.health.gov.za/nhi-edp-stgs-eml/ and run:

    python3 scripts/build_medicine_doses.py --hospital Hospital-Level-....pdf --phc Primary-Healthcare-....pdf \
        --paed Paediatric-STGs-and-EML-....pdf --paed-tables Appendix-IV-Standard-Paediatric-Dosing-Tables-....pdf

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
    "eml-paed": "SA EML Paediatric Hospital 2025–29 (Jul 2026)",
    "eml-phc-tables": "SA EML PHC paediatric dosing tables (Aug 2026)",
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

CHILD_LABEL = re.compile(r"^(children|child|infants?|neonates?|babies|adolescents?)\b(?!.*\badults?\b)", re.I)
ADULT_LABEL = re.compile(r"^(adults?\b|.*\band adults\b)", re.I)

HEAD = re.compile(r"^\s*(\d+(?:\.\d+)+)\s+([A-Z][A-Z0-9 ,’'()/&:\-–]+[A-Z)])\s*$")
BULLET = re.compile(r"^\s*•\s+(.*)$")
ROUTE = r"(oral|IV|IM|SC|slow IV|IV infusion|IV bolus|inhaled|inhalation|nebulised|rectal|sublingual|topical|PV|intranasal|SL)"
DRUG = re.compile(r"^([A-Z][A-Za-z0-9 /()+\-]{2,60}?),\s*" + ROUTE + r"\b[ ,:]*(.*)$")
LOE = re.compile(r"\s*LoE:?\s?(?:[IVX]+[a-z]?\d*|\S+)(\s[ivxlc]+\b)?")
# "Ceftriaxone, IM, /IV, ..." and "Lorazepam, IM, or buccal, ...": the rest of the route.
MORE_ROUTE = re.compile(r"^(/\s*(?:IV|IM|IO|oral|SC|NG)|or (?:IV|IM|IO|buccal|oral|SC|intranasal))\b\s*,?\s*(.*)$")


def pdf_text(pdf: Path) -> str:
    return subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True).stdout


def stg_doses(pdf: Path):
    """Every '• Drug, route, dose.' line in an STG/EML PDF, up to its appendices, with who it is for:
    "child" or "adult" when a label such as "Children" or "Adults" comes before it in its section."""
    text = pdf_text(pdf)
    heading, out, who = "", [], None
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
                refs, who = False, None
            label = line.strip()
            if label and len(label) < 70 and not BULLET.match(line):
                if CHILD_LABEL.match(label):
                    who = "child"
                elif ADULT_LABEL.match(label):
                    who = "adult"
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
                route, dose = m.group(2), m.group(3).strip()
                while (more := MORE_ROUTE.match(dose)):
                    route += more.group(1).replace(" ", "") if more.group(1).startswith("/") else f" {more.group(1)}"
                    dose = more.group(2)
                dose = re.sub(r"\.\s+\d+(?:\.\d+)*$", "", dose)  # trailing footnote numbers
                out.append((m.group(1).strip(), route, dose.rstrip(". "), heading, page_no, who))
    return out


WEIGHT = r"[>˃≥<]?\s*[\d.,]+\s*(?:kg)?\s*(?:[–-]\s*[\d.,]+\s*)?(?:kg)?"
AMOUNT = r"[\d.,½¼¾]+(?:\s*[–-]\s*[\d.,]+)?\s*(?:mg|g|mL|mcg|micrograms|units|IU|mmol)\b"
AGE = re.compile(r"(months?|years?|weeks?|birth)", re.I)


def band_row(line: str):
    """A row of a dosing table: [weight, dose, age]. Some tables go by age only (weight "")."""
    cells = [c.strip() for c in re.split(r"\s{2,}", line.strip()) if c.strip()]
    if len(cells) < 2:
        return None
    clean = lambda c: re.sub(r"\s+", " ", c.replace("˃", ">")).strip()
    age = clean(cells[-1]) if AGE.search(cells[-1]) and not re.search(r"\d\s*(mg|mL)\b", cells[-1]) else ""
    if re.fullmatch(WEIGHT, cells[0]) and re.search(r"\d", cells[0]) and re.fullmatch(AMOUNT, cells[1]):
        weight = clean(cells[0])
        return [weight if "kg" in weight else weight + " kg", clean(cells[1]), age]
    if AGE.search(cells[0]) and re.fullmatch(AMOUNT, cells[1]):
        return ["", clean(cells[1]), clean(cells[0])]
    return None


def appendix_doses(pdf: Path):
    """The PHC "Standard paediatric dosing tables" (Appendix IV): for each medicine its dose line,
    the conditions it is for and the weight bands (weight, dose, usual age)."""
    out, drug_for, cur = [], "", None
    for page_no, page in enumerate(pdf_text(pdf).split("\f"), start=1):
        lines = page.split("\n")
        for i, line in enumerate(lines):
            if re.match(r"^[A-Z][A-Z /,()+\-]{3,}\.?$", line.strip()) and not line.startswith(" "):
                cur, drug_for = None, ""
                continue
            if re.match(r"^\d+(?:\.\d+)+:?\s", line.strip()) and not drug_for:
                j, text_for = i, line.strip()
                while j + 1 < len(lines) and lines[j + 1].strip() and not BULLET.match(lines[j + 1]) and not lines[j + 1].startswith("The "):
                    j += 1
                    text_for += " " + lines[j].strip()
                drug_for = text_for
                continue
            b = BULLET.match(line)
            if b:
                dose_text = b.group(1)
                j = i + 1
                while j < len(lines) and lines[j].startswith("     ") and lines[j].strip() and not band_row(lines[j]) and len(dose_text) < 250:
                    if re.search(r"\b(Weight|Dose|Age|kg)\b", lines[j]) and re.search(r"\s{4,}", lines[j].strip()):
                        break
                    dose_text += " " + lines[j].strip()
                    j += 1
                m = DRUG.match(re.sub(r"\s+", " ", dose_text).strip())
                cur = None
                if m and re.search(r"\d", m.group(3)):
                    conditions = [re.sub(r"^\d+(?:\.\d+)+:?\s*", "", c).strip(" .") for c in re.split(r";\s*|,\s*(?=\d+(?:\.\d+)+\s)", drug_for) if c.strip(" ,")]
                    cur = {"drug": m.group(1).strip(), "route": m.group(2), "dose": re.sub(r"\s*Dose \(.*$", "", m.group(3)).strip().rstrip(". "),
                           "for": conditions, "page": page_no, "bands": []}
                    out.append(cur)
                continue
            row = band_row(line) if cur else None
            if row:
                cur["bands"].append(row)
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
    "clavulanate": "clavulanic acid",
    "phenobarbitone": "phenobarbital",
    "piperacillin-tazobactam": "piperacillin + tazobactam",
    "amphotericin b deoxycolate": "amphotericin b",
    "aspirin soluble": "aspirin",
    "sodium polystyrene sulphonate": "sodium polystyrene sulfonate",
    "immunoglobulin": "human immunoglobulin",
    "ors": "oral rehydration solution",
    "packed red blood cells": "packed red cells",
    "fresh frozen plasma or freeze dried plasma": "fresh frozen plasma",
    "fresh frozen plasma or lyophilised plasma": "fresh frozen plasma",
    "ffp": "fresh frozen plasma",
    "freeze dried plasma": "freeze-dried plasma",
    "supplement with potassium chloride": "potassium chloride",
    "salbutamol nebulisation or salbutamol": "salbutamol",
    "pneumococcus conjugate vaccine -13": "pcv",
}
# Bullet lines that aren't a medicine.
NOT_MEDICINES = {"placebo", "pre-treat with adrenaline", "len", "high potency sunblock", "in severe cases of mucositis", "sugar solution"}


# STG lines aimed at children ("10–15 mg/kg/dose ... See dosing table"), when no "Children" label says so.
PAEDIATRIC = re.compile(r"dosing( \d+)? tables?|mg/kg/dose\b.*as required", re.I)


def is_child(src: str, who, dose: str) -> bool:
    if src in ("eml-paed", "eml-phc-tables"):
        return True
    if src == "eml-hosp":  # the adult book: only weight-based doses under a children's label
        return (who == "child" or bool(PAEDIATRIC.search(dose))) and "/kg" in dose.replace(" ", "")
    if who:
        return who == "child"
    return bool(PAEDIATRIC.search(dose)) or (src == "eml-phc" and "/kg" in dose.replace(" ", ""))


def tidy_dose(dose: str) -> str:
    """One wording for the same dose, so repeats across sections and sources merge."""
    d = dose.replace("\uf0a7", " ").replace("\uf0b7", " ")
    d = re.split(r"\s(?:OR|AND ADD|AND)\b(?=\s|$)|\s+e\.g\.:?\s*$|\.?\s*\(?\s*see (?:the )?(?:dosing\b|section\b|annexure\b|appendix\b)|\.?\s*(?:\d+\s+)?use one of the following|\.?\s+Weight\s+Dose\b|\s+»", d, flags=re.I)[0]
    d = re.sub(r"(\d)\s*mg/\s*kg/\s*dose", r"\1 mg/kg/dose", d)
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
    ap.add_argument("--paed", type=Path, required=True, help="Paediatric Hospital STGs and EML")
    ap.add_argument("--paed-tables", type=Path, required=True, help="PHC Appendix IV standard paediatric dosing tables")
    args = ap.parse_args()

    rows = []
    with CURATED.open() as f:
        for r in csv.DictReader(f, delimiter="\t"):
            rows.append((r["drug"], r["route"], r["dose"], r["for"], int(r["page"]), "adult", r["source"], None))
    for src, pdf in (("eml-hosp", args.hospital), ("eml-phc", args.phc), ("eml-paed", args.paed)):
        for drug, route, dose, for_, page, who in stg_doses(pdf):
            child = is_child(src, who, dose)
            if src == "eml-paed" and who == "adult":
                continue
            rows.append((drug, route, dose, for_, page, "child" if child else "adult", src, None))
    for d in appendix_doses(args.paed_tables):
        rows.append((d["drug"], d["route"], d["dose"], d["for"], d["page"], "child", "eml-phc-tables", d["bands"]))

    names = {g["name"].lower(): g["name"] for g in json.loads(PRICES.read_text())["generics"]}
    # One entry per generic, route and dose wording, however many sources and conditions give it.
    tables: dict[str, dict[str, OrderedDict]] = {"adult": {}, "child": {}}
    for drug, route, dose, for_, page, who, src, bands in rows:
        doses = tables[who]
        key = generic_key(drug)
        if not key or key in NOT_MEDICINES:
            continue
        if key not in names and key.replace(" disoproxil", "") in names:
            key = key.replace(" disoproxil", "")
        dose = tidy_dose(dose)
        if not dose:
            continue
        entry = doses.setdefault(key, OrderedDict())
        k = (route.lower(), re.sub(r"\W+", " ", dose.lower()).strip())
        e = entry.setdefault(k, {"route": route, "dose": dose, "for": [], "refs": []})
        for f in for_ if isinstance(for_, list) else [for_]:
            f = re.sub(r"\s+", " ", f or "").strip()
            if f and f not in e["for"]:
                e["for"].append(f)
        if bands and not e.get("bands"):
            e["bands"] = bands
        if [src, page] not in e["refs"]:
            e["refs"].append([src, page])

    def table(doses):
        out = {}
        for key, entry in doses.items():
            items = sorted(entry.values(), key=lambda e: (min(ORDER.index(r[0]) for r in e["refs"]), -len(e["refs"])))
            for e in items:
                e["refs"].sort(key=lambda r: (ORDER.index(r[0]), r[1]))
            name = names.get(key, key[:1].upper() + key[1:])
            out[name] = [[e["route"], e["dose"], e["for"], e["refs"], *([e["bands"]] if e.get("bands") else [])] for e in items]
        return dict(sorted(out.items()))

    adult, child = table(tables["adult"]), table(tables["child"])
    data = {
        "sources": SOURCES,
        "columns": ["route", "dose", "for (conditions)", "refs ([source, page])", "weight bands ([weight, dose, age]), when there is a dosing table"],
        "doses": adult,
        "childDoses": child,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    for label, out in (("adult", adult), ("children's", child)):
        matched = sum(1 for n in out if n.lower() in names)
        print(f"{sum(len(v) for v in out.values())} {label} doses for {len(out)} generics ({matched} in the price registry)")
    missing = sorted({n for n in [*adult, *child] if n.lower() not in names})
    print("Not in the price registry:", ", ".join(missing))


if __name__ == "__main__":
    main()
