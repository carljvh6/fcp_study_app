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
    # Added 2026-12-20 in a re-read of the IBCC contents for topics with no chapter.
    13: ["coma"], 18: ["coma"], 162: ["coma"], 17: ["methemoglobinemia", "vbg"], 19: ["cdiff"], 260: ["cdiff"],
    30: ["gi-bleeding"], 287: ["gi-bleeding"], 257: ["gi-bleeding", "gib"], 39: ["gi"], 294: ["gi"],
    45: ["focal-deficit", "nm"], 70: ["focal-deficit"], 57: ["cbc", "transfusion"], 350: ["cbc"], 351: ["transfusion"],
    58: ["svt", "af"], 67: ["status-epilepticus", "sz"], 396: ["sz", "status-epilepticus"],
    75: ["pulmonary-embolism", "heparin", "dvt"], 76: ["move"], 82: ["asthma-2", "asthma"], 83: ["wernicke"],
    207: ["wernicke"], 85: ["rv", "pah"], 38: ["htn", "hypertensive-emergency"], 88: ["htn", "hypertensive-emergency"],
    90: ["troponin", "mi"], 117: ["troponin"], 100: ["bradycardia"], 110: ["bradycardia"],
    177: ["bradycardia", "brash"], 182: ["svt", "storm", "af"], 188: ["af", "svt"], 189: ["post-arrest", "storm"],
    105: ["takotsubo", "lvoto"], 102: ["checkpoint"], 108: ["rhc"], 187: ["rhc"], 194: ["rhc", "fluid"],
    114: ["tamponade"], 115: ["ecg"], 119: ["ecg"], 106: ["cxr"], 118: ["cxr"], 502: ["cxr"], 522: ["cxr"],
    504: ["cxr", "reticular", "ggo"], 477: ["nodule", "cxr"], 488: ["svcs", "lymphadenopathy"],
    493: ["pneumomediastinum"], 129: ["systemic", "ctd-ild"], 140: ["ctd-ild"], 132: ["ctd-ild", "nm"],
    143: ["dah"], 154: ["delirium", "catatonia"], 174: ["airway", "epiglottitis", "angioedema"],
    180: ["myxedema"], 183: ["hypocalcemia"], 212: ["hypercalcemia", "hypocalcemia"],
    219: ["hypercalcemia", "hypocalcemia"], 185: ["tube"], 190: ["line"], 193: ["support", "aprv", "extubation"],
    514: ["support", "aprv", "extubation"], 195: ["adrenal-crisis"], 208: ["adrenal-crisis"], 196: ["glucose", "dka"],
    204: ["hyponatremia"], 211: ["hypernatremia"], 206: ["food", "refeeding"], 311: ["food", "refeeding", "wernicke"],
    326: ["food"], 241: ["biliary"], 266: ["biliary"], 327: ["preoperative"], 332: ["thrombocytopenia"],
    337: ["thrombocytopenia"], 338: ["thrombocytopenia"], 333: ["caps"], 335: ["transfusion", "mtp", "reverse"],
    336: ["coag", "anticoagulant-reversal"], 339: ["sickle-chest"], 352: ["sickle-chest"],
    340: ["apl", "tumor-lysis-syndrome"], 354: ["anaphylaxis", "penicillin"], 359: ["penicillin"],
    356: ["immunosuppression"], 358: ["immunosuppression", "lt"], 372: ["antibiotics", "necfas", "urosepsis"],
    378: ["tick"], 391: ["gbs"], 401: ["nm"], 402: ["nm"], 409: ["nm"], 412: ["myasthenia"], 414: ["rhabdo", "nm"],
    392: ["ais", "ICH", "sah", "cvt", "dissection"], 399: ["id", "cryptococcus"], 404: ["icp"], 411: ["myelin"],
    413: ["myelin"], 417: ["rads"], 420: ["rads"], 425: ["rads"], 423: ["id", "meningitis"], 426: ["id", "meningitis"],
    429: ["acute-kidney-injury"], 433: ["contrast", "acute-kidney-injury"], 432: ["gfr", "pharmacokinetics"],
    248: ["pharmacokinetics"], 449: ["nagma"], 457: ["gfr"], 462: ["gfr"], 475: ["pleural"],
    515: ["pneumothorax", "pleural"], 526: ["pleural"], 503: ["pleural"], 489: ["pneumoconiosis"],
    495: ["eosinophil"], 498: ["ipf", "nsip", "hp", "cop", "ctd-ild", "aeild", "sarcoidosis"],
    507: ["pulmonary-embolism"], 509: ["pulmonary-embolism"], 527: ["pulmonary-embolism"], 510: ["pfts"], 525: ["pfts"],
    512: ["asthma-2"], 523: ["asthma-2"], 518: ["asthma", "AECOPD"], 519: ["vbg", "ph"], 521: ["vbg", "ph"],
    529: ["necfas"], 487: ["dah"],
}
SKIP: set[tuple[int, str]] = {
    (145, "aspiration"), (148, "aspiration"), (384, "aspiration"), (93, "fever"), (381, "fever"), (378, "fever"),
    (417, "cord"), (420, "cord"), (425, "cord"), (242, "chf"), (242, "rv"), (428, "chf"), (428, "rv"),
    (467, "chf"), (467, "rv"), (474, "chf"), (474, "rv"), (487, "gi-bleeding"),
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
