#!/usr/bin/env python3
"""Build src/data/medicine-prices.json from the SA Database of Medicine Prices (SEP registry).

The National Department of Health publishes the registry as an Excel file on
https://www.health.gov.za/nhi-pee/ ("Database_Of_Medicine_Prices_<date>.xlsx"), several times a
year. Download the newest one and run:

    python3 scripts/build_medicine_prices.py path/to/Database_Of_Medicine_Prices_11_December_2026.xlsx

Needs openpyxl (pip install openpyxl). The data is public, so the JSON is committed.

Products with more than one active ingredient list the extra ingredients on the rows that follow,
with the NAPPI code blank; they are joined into one generic name ("Articaine hydrochloride +
Adrenaline"). Discontinued products are left out.
"""

import datetime
import json
import re
import sys
from pathlib import Path

import openpyxl

OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "medicine-prices.json"
ATC_SUBSTANCES = OUT.parent / "atc-substances.json"
STOP = {"and", "acid", "combinations", "with", "other", "in", "of", "excl", "incl", "various", "sodium", "potassium",
        "calcium", "magnesium", "hydrochloride", "human", "vaccine", "toxoid"}


def stems(text: str) -> set[str]:
    """Word stems that tie a generic to WHO substance names: 'risedronate' and 'risedronic acid' share 'risedro'."""
    words = re.findall(r"[a-z][a-z-]{3,}", text.lower())
    return {w[:7] for w in words if w not in STOP}


def atc_index():
    """Level-4 ATC class -> stems of its substances, and stem -> classes."""
    subs = json.loads(ATC_SUBSTANCES.read_text()) if ATC_SUBSTANCES.exists() else {}
    by_class = {code: set().union(*(stems(n) for n in names)) if names else set() for code, names in subs.items()}
    by_stem: dict[str, set[str]] = {}
    for code, st in by_class.items():
        for s_ in st:
            by_stem.setdefault(s_, set()).add(code)
    return by_class, by_stem


def classify(name: str, counts: dict[str, int], by_class, by_stem) -> list[str]:
    """The generic's ATC level-4 classes: the registry's codes that WHO lists one of its ingredients
    under (the registry has mis-coded products: cabazitaxel as a bisphosphonate), or, when none
    check out, the classes WHO lists its single ingredient under."""
    own = stems(name)
    if not by_class:  # no WHO data: trust the registry's most common code
        return sorted(c for c, n in counts.items() if n == max(counts.values()))
    checked = sorted(c for c in counts if by_class.get(c, set()) & own)
    if checked:
        return checked
    # A combination WHO files elsewhere in the same group (aspirin + clopidogrel under B01AC).
    group = lambda c: set().union(*(st for k, st in by_class.items() if k[:4] == c[:4]))
    checked = sorted(c for c in counts if group(c) & own and " + " in name)
    if checked:
        return checked
    if " + " not in name:
        found = set().union(*(by_stem.get(s_, set()) for s_ in own)) if own else set()
        if 0 < len(found) <= 6:
            return sorted(found)
    return []
SHEETS = ["Database_Of_Medicine_Prices", "New_Medicine_Launch_2026"]


def text(v) -> str:
    return re.sub(r"\s+", " ", str(v)).strip() if v is not None else ""


def number(v) -> str:
    """Strength as text, with a decimal point instead of the registry's comma."""
    if v is None or v == "":
        return ""
    if isinstance(v, float):
        return f"{v:g}"
    return text(v).replace(",", ".")


def money(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


# Salt and hydrate words dropped from the end of an ingredient, so "Amlodipine besilate",
# "Amlodipine besylate" and "Amlodipine" are one generic. Esters that make a different drug
# (fluticasone propionate vs furoate) are kept.
SALTS = {
    "hydrochloride", "hcl", "hydrobromide", "dihydrochloride", "besilate", "besylate", "mesilate",
    "mesylate", "maleate", "fumarate", "hemifumarate", "succinate", "tartrate", "bitartrate",
    "citrate", "sulphate", "sulfate", "phosphate", "acetate", "bromide", "calcium", "potassium",
    "sodium", "magnesium", "monohydrate", "dihydrate", "trihydrate", "hemihydrate",
    "sesquihydrate", "anhydrous", "hyclate", "tosylate", "tosilate", "arginine", "erbumine",
    "tert-butylamine", "medoxomil", "hemicalcium", "trometamol", "lysinate", "dipotassium",
    "disodium", "nitrate", "lactate", "gluconate", "malate", "oxalate", "napadisilate", "embonate", "etexilate",
}
# A name that is only these after the salt goes ("sodium phosphate", "ferrous sulphate") is kept whole.
KEEP_STEMS = {
    "sodium", "potassium", "calcium", "magnesium", "ferrous", "ferric", "zinc", "copper", "lithium",
    "aluminium", "ammonium", "iron", "silver", "manganese", "chromium", "barium", "strontium",
}
DOSE = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|\?g|ug|g|ml|iu|u|units?|%|mmol)\b(?:\s+of\b)?", re.I)


# Spelling slips in the registry that would otherwise split a generic in two.
SPELLING = {
    "paracetemol": "paracetamol",
    "hydrochlorathiazide": "hydrochlorothiazide",
    "proprionate": "propionate",
    "cromoglycate": "cromoglicate",
    "amoxycillin": "amoxicillin",
    "amoxicilin": "amoxicillin",
    "potassium clavulanate": "clavulanic acid",
    "trimethoprin": "trimethoprim",
    "benzathine penicillin": "benzathine benzylpenicillin",
    "hydrochoride": "hydrochloride",
    "acyclovir": "aciclovir",
    "lignocaine": "lidocaine",
    "clopidrogel": "clopidogrel",
    "azithyromycin": "azithromycin",
    "dapaglifozin": "dapagliflozin",
}


def base_ingredient(name: str) -> str:
    name = name.lower().replace("_x000d_", " ")
    if "equivalent to " in name:  # "amlodipine besilate equivalent to amlodipine"
        name = name.split("equivalent to ")[-1]
    name = DOSE.sub(" ", name)
    for wrong, right in SPELLING.items():
        name = name.replace(wrong, right)
    name = re.sub(r"\s+", " ", name).strip(" ,;-")
    words = name.split(" ")
    while len(words) > 1 and words[-1] in SALTS and not all(w in KEEP_STEMS for w in words[:-1]):
        words.pop()
    return " ".join(words)


def generic_name(ingredients: list[str]) -> str:
    parts = sorted({b for b in (base_ingredient(i) for i in ingredients if i) if b})
    name = " + ".join(parts)
    return name[:1].upper() + name[1:]


CO_AMOXICLAV = re.compile(r"augm|clav|amoclan", re.I)


def strength(r) -> str:
    unit = re.sub(r"\biu\b", "IU", text(r[9]).lower())
    return " ".join(x for x in (number(r[8]), unit) if x)


def read(path: Path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    products: dict[int, dict] = {}
    for sheet in SHEETS:
        if sheet not in wb.sheetnames:
            continue
        current = None
        for r in wb[sheet].iter_rows(min_row=2, values_only=True):
            code = text(r[3])
            if code:  # a new product (it has a NAPPI code)
                current = None
                if not code.isdigit():
                    continue
                nappi = int(code)
                if "disc" in text(r[19]).lower() or nappi in products:
                    continue
                kind = text(r[20]).lower()
                current = {
                    "ingredients": [text(r[7])],
                    "strengths": [strength(r)],
                    "trade": text(r[6]),
                    "form": text(r[10]).upper(),
                    "pack": r[11],
                    "qty": r[12],
                    "sep": money(r[16]),
                    "unit": money(r[17]),
                    "type": "O" if kind.startswith("or") else "G" if kind.startswith("gen") else "",
                    "schedule": text(r[5]).upper(),
                    "nappi": nappi,
                    "company": text(r[1]),
                    "atc": re.sub(r"\s", "", text(r[4])).upper(),
                }
                products[nappi] = current
            elif current and text(r[7]) and not text(r[6]):  # an extra ingredient of the product above
                current["ingredients"].append(text(r[7]))
                current["strengths"].append(strength(r))
    return products


def leading_number(s: str) -> float:
    m = re.match(r"\s*(\d+(?:\.\d+)?)", s)
    return float(m.group(1)) if m else 1e12


def pack_text(pack, qty) -> str:
    pack = "" if pack in (None, "") else f"{pack:g}" if isinstance(pack, float) else text(pack)
    qty = "" if qty in (None, "", 1) else f"{qty:g}" if isinstance(qty, float) else text(qty)
    return f"{qty} x {pack}" if pack and qty else pack


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    path = Path(sys.argv[1])
    m = re.search(r"(\d{1,2})[_ -]+([A-Za-z]+)[_ -]+(\d{4})", path.stem)
    published = datetime.datetime.strptime(" ".join(m.groups()), "%d %B %Y").date().isoformat() if m else None

    generics: dict[str, dict] = {}
    for p in read(path).values():
        name = generic_name(p["ingredients"])
        if not name:
            continue
        if name == "Amoxicillin" and (p["atc"].startswith("J01CR") or CO_AMOXICLAV.search(p["trade"])):
            # The registry lists some co-amoxiclav products (Augmentin, Augmaxcil...) with the
            # amoxicillin row only, so they would be filed under plain amoxicillin.
            name = "Amoxicillin + clavulanic acid"
            p["atc"] = "J01CR02"
            p["ingredients"].append("clavulanic acid (not listed in the registry)")
        g = generics.setdefault(name.lower(), {"name": name, "products": [], "atcCounts": {}})
        if re.match(r"^[A-Z]\d\d[A-Z][A-Z]", p["atc"]):
            code = p["atc"][:5]
            g["atcCounts"][code] = g["atcCounts"].get(code, 0) + 1
        g["products"].append([
            p["trade"],
            " + ".join(i for i in p["ingredients"] if i),
            " + ".join(s for s in p["strengths"] if s),
            p["form"],
            pack_text(p["pack"], p["qty"]),
            p["sep"],
            p["unit"],
            p["type"],
            p["schedule"],
            p["nappi"],
            p["company"],
        ])

    by_class, by_stem = atc_index()
    out = sorted(generics.values(), key=lambda g: re.sub(r"[^a-z0-9]", "", g["name"].lower()))
    for g in out:
        g["atc"] = classify(g["name"], g.pop("atcCounts"), by_class, by_stem)
        g["products"].sort(key=lambda f: (f[3], leading_number(f[2]), f[2].lower(), f[6] if f[6] is not None else 1e12, f[0].lower()))
    data = {
        "source": "SA National Department of Health, Database of Medicine Prices (Single Exit Price)",
        "sourceUrl": "https://www.health.gov.za/nhi-pee/",
        "file": path.name,
        "published": published,
        "columns": ["trade", "ingredients", "strength", "form", "pack", "sep", "unitPrice", "type", "schedule", "nappi", "company"],
        "generics": out,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(out)} generics, {sum(len(g['products']) for g in out)} products -> {OUT}")


if __name__ == "__main__":
    main()
