#!/usr/bin/env python3
"""Fetch WHO ATC class names (levels 1-4) for the ATC codes in the SA medicine price registry.

Writes src/data/atc-names.json ({"M05BA": "Bisphosphonates", ...}) and
src/data/atc-substances.json ({"M05BA": ["alendronic acid", ...]}: the substances in each level-4
class, which build_medicine_prices.py uses to check the registry's ATC codes) from the WHO
Collaborating Centre's ATC/DDD index (https://atcddd.fhi.no/atc_ddd_index/). Rerun when a new registry file brings new classes:

    python3 scripts/fetch_atc_names.py path/to/Database_Of_Medicine_Prices_<date>.xlsx
"""

import json
import re
from concurrent.futures import ThreadPoolExecutor
import sys
import time
import urllib.request
from pathlib import Path

import openpyxl

DATA = Path(__file__).resolve().parent.parent / "src" / "data"
OUT = DATA / "atc-names.json"
SUBSTANCES = DATA / "atc-substances.json"
INDEX = "https://atcddd.fhi.no/atc_ddd_index/?code={}&showdescription=no"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    wb = openpyxl.load_workbook(sys.argv[1], read_only=True)
    level3 = set()
    for sheet in wb.sheetnames:
        for r in wb[sheet].iter_rows(min_row=2, values_only=True):
            code = re.sub(r"\s", "", str(r[4] or "")).upper() if len(r) > 4 else ""
            if re.match(r"^[A-Z]\d\d[A-Z]", code):
                level3.add(code[:4])
    names = {}
    for code in sorted(level3):
        page = urllib.request.urlopen(INDEX.format(code), timeout=30).read().decode("latin-1")
        for c, name in re.findall(r'code=([A-Z0-9]+)&showdescription=(?:no|yes)">([^<]+)<', page):
            if len(c) <= 5:
                names[c] = name.strip()
        time.sleep(0.2)
    OUT.write_text(json.dumps(dict(sorted(names.items())), ensure_ascii=False, indent=0) + "\n")
    print(f"{len(names)} class names from {len(level3)} level-3 codes -> {OUT}")

    def substances(code):
        page = urllib.request.urlopen(INDEX.format(code), timeout=30).read().decode("latin-1")
        return code, sorted({n.strip() for _, n in re.findall(r'code=([A-Z0-9]{7})&showdescription=yes">([^<]+)<', page)})

    with ThreadPoolExecutor(3) as pool:
        subs = dict(pool.map(substances, sorted(c for c in names if len(c) == 5)))
    SUBSTANCES.write_text(json.dumps(subs, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n")
    print(f"substances for {len(subs)} level-4 classes -> {SUBSTANCES}")


if __name__ == "__main__":
    main()
