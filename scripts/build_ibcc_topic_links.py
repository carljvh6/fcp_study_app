#!/usr/bin/env python3
"""Match syllabus topics (src/data/reference/topics.json) to IBCC chapters (src/data/ibcc-chapters.json)
by name, and write src/data/ibcc-topic-links.json: {topic id: [chapter slug, ...]}.

A chapter matches a topic when, after dropping filler words, every word of the chapter's title is in
the topic's name or every word of the topic's name is in the chapter's title. Run it again after
scripts/build_ibcc_index.py. Fix single matches by hand in EXTRA / SKIP below.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOPICS = ROOT / "src/data/reference/topics.json"
CHAPTERS = ROOT / "src/data/ibcc-chapters.json"
OUT = ROOT / "src/data/ibcc-topic-links.json"

STOP = set("""a an and the of in to for with without or on by at from as its icu critical care
patient patients management approach acute chronic disease disorder disorders syndrome syndromes
including incl e g eg vs other overview basics related induced associated severe""".split())
SYN = {"haemorrhage": "hemorrhage", "anaemia": "anemia", "oedema": "edema", "haemoptysis": "hemoptysis",
       "oesophageal": "esophageal", "haematology": "hematology", "haemolysis": "hemolysis", "haemolytic": "hemolytic",
       "paediatric": "pediatric", "ischaemia": "ischemia", "ischaemic": "ischemic", "leukaemia": "leukemia",
       "hyperkalaemia": "hyperkalemia", "hypokalaemia": "hypokalemia", "hyponatraemia": "hyponatremia",
       "hypernatraemia": "hypernatremia", "hypercalcaemia": "hypercalcemia", "hypocalcaemia": "hypocalcemia",
       "hypomagnesaemia": "hypomagnesemia", "hypoglycaemia": "hypoglycemia", "hyperglycaemia": "hyperglycemia",
       "septicaemia": "septicemia", "diarrhoea": "diarrhea", "oesophagus": "esophagus", "tumour": "tumor",
       "tumours": "tumors", "caesarean": "cesarean", "foetal": "fetal", "haem": "hem"}
# Hand fixes: topic id -> chapter slugs to add, and (topic id, slug) pairs to drop.
EXTRA: dict[int, list[str]] = {
    84: ["af"], 152: ["mi"], 155: ["ards"], 486: ["ards"], 173: ["status-epilepticus", "ncse"],
    181: ["hyponatremia", "hypernatremia", "hyperkalemia", "hypokalemia"], 244: ["cirrhosis", "sbp"],
    272: ["pancreatitis"], 299: ["coma"], 394: ["coma"], 375: ["sepsis"], 397: ["meningitis"], 398: ["meningitis"],
    428: ["acute-kidney-injury"], 66: ["gi-bleeding"], 175: ["tox"], 473: ["copd", "AECOPD"], 164: ["hyperthermia"],
    # Added 2026-12-20 after Carl noticed Hyperthyroidism had no IBCC link.
    199: ["thyroid-storm"], 200: ["myxedema"], 50: ["antiemetic"], 73: ["svt", "storm"], 104: ["svt", "storm"],
    91: ["tamponade"], 161: ["tamponade"], 96: ["valves"], 111: ["aortic-dissection"], 159: ["angioedema"],
    157: ["etoh", "alcohols"], 390: ["etoh"], 163: ["dka", "hhs", "hypoglycemia"], 165: ["hypertensive-emergency"],
    170: ["chf"], 86: ["chf"], 171: ["hypercapnia", "support"], 467: ["hypercapnia", "support"], 474: ["hypercapnia"],
    176: ["adrenal-crisis"], 191: ["post-arrest"], 243: ["alcoholic-hepatitis", "cirrhosis", "HE"],
    246: ["cirrhosis", "HE", "aclf"], 258: ["cirrhosis", "gi-bleeding"], 249: ["alf"],
    349: ["coag", "dic"], 297: ["transfusion"], 328: ["transfusion"], 479: ["pneumonia", "pjp", "vap"],
    480: ["pneumothorax"], 484: ["pulmonary-embolism"], 490: ["cystic-fibrosis"], 491: ["sleep"], 506: ["sleep"],
    516: ["vbg"], 524: ["vbg"], 513: ["pleural"], 517: ["pleural"], 472: ["cavitation"], 441: ["urosepsis", "cauti"],
    370: ["line", "vap", "cauti"], 366: ["pulm-id", "id"], 371: ["pulm-id", "id"], 554: ["ob", "preg"], 555: ["ob", "preg"],
    302: ["hyponatremia", "hyperkalemia", "hypercalcemia"], 435: ["hyponatremia", "hyperkalemia", "fluid"],
    427: ["ph"], 334: ["tma"],
}
SKIP: set[tuple[int, str]] = {
    (145, "aspiration"), (148, "aspiration"), (384, "aspiration"), (93, "fever"), (381, "fever"), (378, "fever"),
    (417, "cord"), (420, "cord"), (425, "cord"), (242, "chf"), (242, "rv"), (428, "chf"), (428, "rv"),
    (467, "chf"), (467, "rv"), (474, "chf"), (474, "rv"),
}


def words(s: str) -> set[str]:
    s = re.sub(r"\(.*?\)", " ", s.lower())
    out = set()
    for w in re.findall(r"[a-z0-9]+", s):
        w = SYN.get(w, w)
        if w in STOP or len(w) < 3:
            continue
        out.add(w[:-1] if w.endswith("s") and len(w) > 4 else w)
    return out


def main():
    topics = json.loads(TOPICS.read_text())
    toc = json.loads(CHAPTERS.read_text())
    chapters = {}
    for s in toc["systems"]:
        for h in s["headings"]:
            for g in h["groups"]:
                for c in g["chapters"]:
                    chapters.setdefault(c["slug"], c["title"])
    chap_words = {slug: words(t) for slug, t in chapters.items()}
    links = {}
    for t in topics:
        tw = words(t["name"])
        if not tw:
            continue
        hits = [slug for slug, cw in chap_words.items() if cw and cw <= tw and (t["id"], slug) not in SKIP]
        hits += [s for s in EXTRA.get(t["id"], []) if s not in hits]
        if hits:
            links[str(t["id"])] = hits
    OUT.write_text(json.dumps(links, indent=0, sort_keys=True) + "\n")
    print(f"{len(links)} of {len(topics)} topics linked to IBCC chapters -> {OUT}")


if __name__ == "__main__":
    main()
