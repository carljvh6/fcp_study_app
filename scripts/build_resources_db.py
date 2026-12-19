#!/usr/bin/env python3
"""Build or update db/fcp_resources.sqlite, linking each FCP(SA) Part II syllabus topic to its
resources and holding your review history.

Tables
  topics            one row per syllabus topic, with the chapter (system) it falls under
  textbook_refs     one row per Harrison's / Kumar & Clark / SAASP guide / Talley & O'Connor reference for a topic,
                    marked 'chapter' (a whole chapter or dedicated section) or 'mention'
  podcast_episodes  one row per podcast episode (from docs/podcast_topics.md)
  podcast_refs      one row per (topic, episode) where the episode addresses the topic
  review_events     one row per time you reviewed a topic: depth (brief/medium/thorough) and date
  review_schedule   the date you plan to review a topic next, one row per topic that has one

Re-running updates the database in place; it never deletes the file:
- topics keep their ids (matched on syllabus section + name), so links to them stay valid.
  New syllabus topics are added; topics no longer in the syllabus are removed unless you have
  reviews for them (those are kept and reported).
- textbook_refs, podcast_episodes and podcast_refs are rebuilt from docs/. A book's references
  are only replaced when its page map is present, so a missing file never wipes them.
- review_events and review_schedule are yours: the script only creates them if missing.

Sources (all in docs/): fcp-part-2-syllabus.md, fcp-part-2-harrison-pages.md,
fcp-part-2-kumar-clark-pages.md + kumar-clark-9e-contents.md, fcp-part-2-saasp-pages.md
(SAASP antibiotic prescribing guide) and fcp-part-2-talley-pages.md (Talley & O'Connor), both in
the same format as the Harrison map, podcast_topics.md.

Afterwards it exports the reference tables (not your reviews) to JSON in src/data/reference/,
which is what the app reads: see scripts/export_reference_json.py. Commit those JSON files.

Usage: python3 scripts/build_resources_db.py [database path]
"""
import os, re, sqlite3, sys, unicodedata
from export_reference_json import export as export_reference_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "db", "fcp_resources.sqlite")

# Syllabus section -> the chapter (system) label used in the app.
CHAPTERS = {
    "CARDINAL MANIFESTATIONS OF ILLNESS": "Cardinal manifestations",
    "DISORDERS OF THE CARDIOVASCULAR SYSTEM": "Cardiology",
    "DISORDERS OF CONNECTIVE TISSUE, SOFT TISSUE AND JOINTS": "Rheumatology",
    "EMERGENCY CARE AND CRITICAL CARE": "Emergency and critical care",
    "DISORDERS OF THE ENDOCRINE SYSTEM AND METABOLISM": "Endocrinology and metabolism",
    "DISORDERS OF THE GASTROINTESTINAL AND HEPATOBILIARY SYSTEM": "Gastroenterology and hepatology",
    "GERIATRIC MEDICINE": "Geriatric medicine",
    "DISORDERS OF THE HAEMOPOEITIC SYSTEM, INCLUDING ONCOLOGY": "Haematology and oncology",
    "DISORDERS OF THE IMMUNE SYSTEM": "Immunology",
    "INFECTIOUS DISEASES": "Infectious diseases",
    "DISORDERS OF THE NERVOUS SYSTEM": "Neurology",
    "DISORDERS OF THE RENAL SYSTEM, FLUID AND ELECTROLYTE BALANCE": "Nephrology",
    "DISORDERS OF THE RESPIRATORY SYSTEM": "Respiratory",
    "DISORDERS OF THE SKIN": "Dermatology",
    "WOMEN’S HEALTH AND MEN’S HEALTH": "Women’s and men’s health",
    "ETHICAL AND LEGAL ASPECTS OF MEDICAL PRACTICE": "Ethics and law",
}

CATEGORY = {
    "must know": "must_know",
    "must recognise": "must_recognise",
    "diagnostic or therapeutic procedures relevant to the discipline": "procedure",
    "diagnostic or therapeutic procedures relevant to the disciplines": "procedure",
    "interpretation of diagnostic test results": "interpretation",
    "interpretations of diagnostic test results": "interpretation",
    "presentations": "presentation",
    "procedures": "procedure",
    "interpretation": "interpretation",
    "topics": "topic",
}


def norm(s):
    s = unicodedata.normalize("NFKC", s).replace("’", "'").lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def read(name):
    path = os.path.join(DOCS, name)
    return open(path, encoding="utf-8").read() if os.path.exists(path) else None


# ---------------------------------------------------------------- topics
def parse_syllabus(md):
    lines = md.split("\n")
    start = next(i for i, l in enumerate(lines) if re.match(r"^###\s+CORE SYLLABUS FOR PART II", l, re.I))
    topics, section, cat, level = [], None, None, None
    for line in lines[start + 1:]:
        if re.match(r"^#{1,3}\s", line):
            break
        m = re.match(r"^####\s+(.+?)\s*$", line)
        if m:
            section = m.group(1)
            cat = "presentation" if section.startswith("CARDINAL") else "topic"
            level = None
            continue
        if not section:
            continue
        t = line.strip()
        b = re.match(r"^\*\*(.+?)\*\*$", t)
        if b:
            cat = CATEGORY.get(b.group(1).strip().lower(), "other")
            level = None
            continue
        it = re.match(r"^\*([^*].*?)\*$", t)
        if it:
            l = it.group(1).lower()
            level = "observed" if "observed" in l else "supervised" if "supervision" in l else "independent" if "independent" in l else None
            continue
        if re.match(r"^\s{2,}[-*]\s", line):
            continue  # nested bullets stay part of their parent item
        bm = re.match(r"^[-*]\s+(.+)$", line)
        if bm:
            topics.append({
                "name": bm.group(1).strip(),
                "chapter": CHAPTERS[section],
                "syllabus_section": section,
                "category": cat,
                "procedure_level": level if cat == "procedure" else None,
            })
    return topics


# ---------------------------------------------------------------- textbooks
def section_key(heading):
    return norm(heading)


def parse_harrison(md):
    """Lines like: - **Item**: Ch 231 *Malaria*, pp. 1760–1775 (PDF 1803–1818); see also p. 2605–2607 (PDF 2648–2650) thiamine"""
    refs, section = {}, None
    for line in md.split("\n"):
        h = re.match(r"^##\s+(.+)$", line)
        if h and not line.startswith("###"):
            section = section_key(h.group(1))
            continue
        m = re.match(r"^- \*\*(.+?)\*\*:\s*(.*)$", line)
        if not m or not section:
            continue
        name, body = m.group(1), m.group(2)
        out = []
        for ch in re.finditer(r"Ch (\d+) \*(.+?)\*, pp\. (\d+)–(\d+) \(PDF (\d+)–(\d+)\)", body):
            out.append(dict(ref_type="chapter", chapter_number=ch.group(1), chapter_title=ch.group(2),
                            book_page_start=int(ch.group(3)), book_page_end=int(ch.group(4)),
                            pdf_page_start=int(ch.group(5)), pdf_page_end=int(ch.group(6)), note=None))
        rest = re.sub(r"Ch \d+ \*.+?\*, pp\. \d+–\d+ \(PDF \d+–\d+\);?", "", body)
        if "Not covered" in rest:
            refs.setdefault((section, norm(name)), [])
            continue
        # The extra pages: "see also p. 394 (PDF 437) alopecia; 2970–2971 (PDF 3013–3014) hypertrophic ..."
        rest = re.sub(r"^\s*(see also|see)?\s*p\.\s*", "", rest.strip())
        for part in re.split(r";\s*", rest):
            pm = re.match(r"^(\d+)(?:–(\d+))?\s*\(PDF (\d+)(?:–(\d+))?\)\s*(.*)$", part.strip())
            if pm:
                a = int(pm.group(1)); b = int(pm.group(2) or a)
                out.append(dict(ref_type="mention", chapter_number=None, chapter_title=None,
                                book_page_start=a, book_page_end=b,
                                pdf_page_start=int(pm.group(3)), pdf_page_end=int(pm.group(4) or pm.group(3)),
                                note=pm.group(5).strip() or None))
            elif part.strip():
                # online-only references such as "A12 (online atlas)"
                out.append(dict(ref_type="mention", chapter_number=None, chapter_title=None,
                                book_page_start=None, book_page_end=None, pdf_page_start=None,
                                pdf_page_end=None, note=part.strip()))
        refs.setdefault((section, norm(name)), []).extend(out)
    return refs


def kc_chapters(contents_md):
    """Chapter and section start pages from kumar-clark-9e-contents.md, to label references."""
    starts = []
    for line in (contents_md or "").split("\n"):
        # Only numbered chapters ("**12 Cardiology**"), not their sub-sections.
        m = re.match(r"^\s*- \*\*(\d+ .+?)\*\* — book p\. (\d+)", line)
        if m:
            starts.append((int(m.group(2)), m.group(1).strip()))
    return sorted(starts)


def parse_kumar_clark(md, chapter_starts):
    """Lines like: - Item — book pp. 980–991 (PDF p. 2464); book p. 55 (PDF p. 177), indexed as X"""
    refs, section = {}, None
    for line in md.split("\n"):
        h = re.match(r"^##\s+(.+)$", line)
        if h and not line.startswith("###"):
            section = section_key(h.group(1))
            continue
        m = re.match(r"^- (.+?) — (.*)$", line)
        if not m or not section:
            continue
        name, body = m.group(1), m.group(2)
        indexed = re.search(r", indexed as (.+)$", body)
        note = f"indexed as {indexed.group(1)}" if indexed else None
        out = []
        for r in re.finditer(r"book pp?\. (\d+)(?:–(\d+))? \(PDF p\. (\d+)\)", body):
            a = int(r.group(1)); b = int(r.group(2) or a); pdf = int(r.group(3))
            # A reference spanning 3+ pages is a dedicated chapter or section; shorter ones are mentions.
            kind = "chapter" if b - a >= 2 else "mention"
            title = None
            for start, t in chapter_starts:
                if start <= a:
                    title = t
                else:
                    break
            out.append(dict(ref_type=kind, chapter_number=None, chapter_title=title,
                            book_page_start=a, book_page_end=b, pdf_page_start=pdf,
                            pdf_page_end=pdf + (b - a), note=note))
        refs.setdefault((section, norm(name)), []).extend(out)
    return refs


# ---------------------------------------------------------------- podcasts
def parse_podcasts(md):
    eps, show = [], None
    row = re.compile(r"^\|\s*([^|]*?)\s*\|\s*\[(.*)\]\((https?://[^)\s]+)\)\s*\|\s*(.*?)\s*\|\s*$")
    for line in md.split("\n"):
        h = re.match(r"^##\s+(.+?)\s*$", line)
        if h:
            show = h.group(1)
            continue
        m = row.match(line)
        if m and show:
            tags = [] if m.group(4) == "—" else [t.strip() for t in re.split(r",\s*(?=[A-Z])", m.group(4))]
            eps.append(dict(podcast=show, date=m.group(1), title=m.group(2).replace("\\|", "|"),
                            url=m.group(3), tags=", ".join(tags)))
    return eps


SPELLING = [  # British -> American, so terms match US podcast titles too
    ("haem", "hem"), ("aem", "em"), ("oedema", "edema"), ("oesophag", "esophag"), ("oeso", "eso"),
    ("diarrhoea", "diarrhea"), ("dyspnoea", "dyspnea"), ("tachypnoea", "tachypnea"), ("apnoea", "apnea"),
    ("paed", "ped"), ("isation", "ization"), ("ise", "ize"), ("coeliac", "celiac"), ("faec", "fec"),
    ("oestrogen", "estrogen"), ("gynaecomastia", "gynecomastia"), ("galactorrhoea", "galactorrhea"),
    ("leukaemia", "leukemia"), ("anaemia", "anemia"), ("tumour", "tumor"), ("ischaem", "ischem"),
    ("dyslipidaemia", "dyslipidemia"), ("hypoglycaemia", "hypoglycemia"), ("goitre", "goiter"),
]

# Extra search terms for topics whose syllabus wording rarely appears in episode titles.
EXTRA_TERMS = {
    "acute envenomation: snake bites, spider bites, scorpion stings, bee and wasp stings": ["snake", "envenomation", "spider bite", "scorpion"],
    "acute coronary syndrome": ["acs", "stemi", "nstemi", "myocardial infarction", "chest pain"],
    "ischaemic heart disease": ["coronary artery disease", "cad", "angina", "chronic coronary"],
    "chronic atrial fibrillation": ["atrial fibrillation", "afib", "af"],
    "heart failure": ["hfref", "hfpef"],
    "valvular heart disease": ["aortic stenosis", "mitral regurgitation", "mitral stenosis", "aortic regurgitation", "valve", "tavr"],
    "peripheral vascular disease": ["peripheral artery disease", "pad"],
    "pericardial disease": ["pericarditis", "pericardial", "tamponade"],
    "dyslipidaemia": ["cholesterol", "lipid", "statin", "lipoprotein"],
    "diabetes mellitus": ["diabetes", "insulin", "glp-1", "sglt2"],
    "diabetic emergencies": ["dka", "diabetic ketoacidosis", "hhs"],
    "viral hepatitis": ["hepatitis b", "hepatitis c", "hepatitis a", "hbv", "hcv"],
    "hiv infection / aids": ["hiv", "aids", "prep"],
    "tuberculosis": ["tb", "tuberculosis", "latent tb"],
    "pulmonary tuberculosis": ["tb", "tuberculosis"],
    "sexually transmitted infections": ["sti", "syphilis", "gonorrhea", "chlamydia"],
    "chronic kidney disease": ["ckd"],
    "acute renal failure": ["aki", "acute kidney injury"],
    "acute tubular necrosis": ["aki", "acute kidney injury", "atn"],
    "fluid and electrolyte disturbances": ["hyponatremia", "hypernatremia", "hyperkalemia", "hypokalemia", "electrolyte", "sodium", "potassium"],
    "severe electrolyte disturbances": ["hyponatremia", "hyperkalemia", "hypercalcemia"],
    "electrolyte disturbances": ["hyponatremia", "hyperkalemia", "electrolyte"],
    "acid-base disturbances": ["acid base", "acidosis", "alkalosis", "anion gap"],
    "chronic obstructive pulmonary disease": ["copd"],
    "pulmonary thromboembolic disease": ["pulmonary embolism", "pe", "vte"],
    "cerebrovascular disease": ["stroke", "tia"],
    "chronic headache syndromes": ["headache", "migraine"],
    "gastro-oeosphageal reflux disease": ["gerd", "reflux"],
    "inflammatory bowel disease": ["ibd", "crohn", "ulcerative colitis"],
    "functional bowel syndrome": ["ibs", "irritable bowel"],
    "non-alcoholic steatohepatitis": ["nafld", "nash", "masld", "fatty liver"],
    "alcohol-related liver disease": ["alcohol associated hepatitis", "alcoholic hepatitis", "alcohol related liver"],
    "chronic liver disease": ["cirrhosis"],
    "pseudomembranous colitis": ["c diff", "c. diff", "clostridioides difficile"],
    "systemic lupus erythematosus": ["lupus", "sle"],
    "systemic vasculitis": ["vasculitis"],
    "spondyloarthropathies": ["spondyloarthritis", "ankylosing spondylitis"],
    "septic arthritis": ["septic joint"],
    "thrombophilia": ["hypercoagulable"],
    "thrombotic microangiopathies": ["ttp", "hus", "thrombotic microangiopathy"],
    "use of blood products": ["transfusion"],
    "care of the neutropaenic patient": ["neutropenic fever", "febrile neutropenia"],
    "leukaemias": ["leukemia", "aml", "cll", "all", "cml"],
    "lymphomas": ["lymphoma"],
    "myeloma": ["multiple myeloma", "mgus"],
    "anaphylaxis": ["anaphylaxis"],
    "suspected poisoning or drug overdose": ["overdose", "poisoning", "toxicology", "toxidrome"],
    "alcohol-related toxicity": ["alcohol withdrawal", "alcohol use disorder"],
    "acute and chronic alcohol- induced nervous system injury /toxicity": ["alcohol withdrawal", "wernicke"],
    "status epilepticus": ["status epilepticus"],
    "epilepsy": ["seizure", "epilepsy"],
    "dementia": ["dementia", "alzheimer"],
    "confusional states (delirium, depression, dementia)": ["delirium", "dementia", "depression"],
    "parkinson's disease": ["parkinson"],
    "multiple sclerosis": ["ms"],
    "myasthenia gravis": ["myasthenia"],
    "motor neurone disease": ["als", "motor neuron"],
    "acute polyneuropathy": ["guillain", "gbs"],
    "obesity": ["obesity", "weight loss", "anti obesity"],
    "osteoporosis": ["osteoporosis", "bone health"],
    "undernutrition": ["malnutrition"],
    "hyperthyroidism": ["hyperthyroidism", "thyrotoxicosis", "graves"],
    "hypothyroidism": ["hypothyroidism"],
    "thyroid nodule": ["thyroid nodule"],
    "adrenocortical disorders": ["adrenal insufficiency", "cushing", "adrenal incidentaloma", "hyperaldosteronism", "aldosteronism"],
    "adrenomedullary disorders": ["pheochromocytoma"],
    "pituitary disorders": ["pituitary", "prolactinoma"],
    "hypogonadism": ["testosterone", "hypogonadism"],
    "disorders of calcium metabolism": ["hypercalcemia", "hypocalcemia", "calcium"],
    "parathyroid disorders": ["hyperparathyroidism", "parathyroid"],
    "medical issues relevant to use of hormone replacement therapy": ["menopause", "hormone therapy"],
    "medical issues relevant to use of oral contraception": ["contraception"],
    "medical complications of pregnancy": ["pregnancy", "preeclampsia"],
    "medical diseases in pregnancy": ["pregnancy"],
    "prostatism": ["bph", "benign prostatic"],
    "pneumonia": ["pneumonia", "cap"],
    "pulmonary hypertension": ["pulmonary hypertension"],
    "sleep apnoea": ["osa", "sleep apnea"],
    "diffuse parenchymal lung disease": ["interstitial lung disease", "ild"],
    "drug induced reactions – local and systemic": ["drug reaction", "dress", "sjs"],
    "stevens-johnson syndrome": ["sjs", "stevens johnson"],
    "toxic epidermal necrolysis": ["ten", "toxic epidermal"],
    "eczema / dermatitis": ["eczema", "dermatitis"],
    "immunisation and vaccines": ["vaccine", "vaccines", "vaccination", "immunization"],
    "opportunistic infections": ["opportunistic"],
    "nosocomial infections": ["hospital acquired", "nosocomial"],
    "sepsis": ["sepsis", "septic shock"],
    "fever of unknown origin": ["fuo"],
    "worm infestations": ["helminth", "strongyloides", "worm"],
    "end-of-life decisions, including “living will”": ["end of life", "goals of care", "advance directive", "advance care planning", "hospice"],
    "informed consent": ["consent", "capacity"],
    "falls": ["falls"],
    "frailty": ["frailty"],
    "insomnia and sleep hygiene": ["insomnia", "sleep"],
    "multimorbidity": ["multimorbidity", "polypharmacy", "deprescribing"],
    "abuse of the elderly": ["elder abuse"],
    "alzheimer's disease": ["alzheimer", "dementia"],
    "pre-operative risk assessment": ["preoperative", "perioperative", "pre op"],
    "spontaneous hypoglycaemia": ["hypoglycemia"],
    "chest x-ray": ["chest x ray", "cxr"],
    "electrocardiography": ["ecg", "ekg"],
    "echocardiography": ["echo", "echocardiography"],
    "arterial blood gas": ["abg", "blood gas"],
    "lumbar puncture": ["lumbar puncture"],
    "mechanical ventilation": ["mechanical ventilation", "ventilator"],
    "cardiopulmonary resuscitation": ["cpr", "resuscitation", "cardiac arrest"],
}

# Too generic to match on their own name; they only match through EXTRA_TERMS (if any).
NO_NAME_MATCH = {"pain", "shock" , "skin lesions", "other arrhythmias", "other cardiomyopathies",
                 "other muscle disorders", "other chronic hepatitis", "other common infections in adults",
                 "other acquired immunodeficiency syndromes", "paraneoplastic syndromes", "anaemia",
                 "movement disorders", "hypertension", "syncope", "fatigue", "weight loss", "cough"}


def us_variants(term):
    out = {term}
    t = term
    for a, b in SPELLING:
        t = t.replace(a, b)
    out.add(t)
    return out


def terms_for(name):
    key = name.strip().lower()
    base = []
    if norm(name) not in {norm(x) for x in NO_NAME_MATCH}:
        # split compound names: "Haematemesis, and/or melaena", "Eczema / dermatitis"
        for part in re.split(r"\s*(?:/|,|\band/or\b|\(|\)|:|–)\s*", key):
            part = re.sub(r"^(and|or|the|of|acute|chronic|severe|other)\s+", "", part.strip())
            if len(part) >= 4 and part not in {"aids", "and", "with"}:
                base.append(part)
        if len(key) <= 60:
            base.append(key)
    base += EXTRA_TERMS.get(key, []) + EXTRA_TERMS.get(key.replace("’", "'"), [])
    terms = set()
    for t in base:
        for v in us_variants(t):
            v = norm(v)
            if v:
                terms.add(v)
    return sorted(terms, key=lambda t: (-len(t), t))  # longest first; ties alphabetical, so runs are reproducible


# Acronyms that are also everyday words ("All things phosphate", "Top Ten", "Bowel Prep"):
# these match only when written with at least two capitals, as in ALL, PrEP or PE.
WORD_ACRONYMS = {"all", "ten", "cap", "prep", "pad", "pe", "af"}


def written_as_acronym(term, title):
    return any(sum(c.isupper() for c in m.group(0)) >= 2
               for m in re.finditer(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", title, re.I))


def match_podcasts(topics, episodes):
    norm_titles = [" " + norm(e["title"]) + " " for e in episodes]
    pairs = []
    for ti, t in enumerate(topics):
        for term in terms_for(t["name"]):
            needle = f" {term} "
            # Very short terms (acronyms) must match exactly as words; longer ones may be plural.
            for ei, title in enumerate(norm_titles):
                if needle in title or (len(term) >= 5 and f" {term}s " in title):
                    if term in WORD_ACRONYMS and not written_as_acronym(term, episodes[ei]["title"]):
                        continue
                    pairs.append((ti, ei, term))
    seen, out = set(), []
    for ti, ei, term in pairs:
        if (ti, ei) not in seen:
            seen.add((ti, ei))
            out.append((ti, ei, term))
    return out


# ---------------------------------------------------------------- build
# Created once and then kept: topics (ids are stable) and your review tables.
KEPT_SCHEMA = """
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  chapter TEXT NOT NULL,            -- system the topic falls under, e.g. 'Cardiology'
  category TEXT NOT NULL,           -- presentation | must_know | must_recognise | procedure | interpretation | topic
  procedure_level TEXT,             -- for procedures: observed | supervised | independent
  syllabus_section TEXT NOT NULL,   -- heading as written in the syllabus
  sort_order INTEGER NOT NULL
);
-- A topic is identified by section + category + name: some tests appear twice in a section, once
-- as a procedure and once under interpretation of results.
CREATE UNIQUE INDEX IF NOT EXISTS topics_key ON topics(syllabus_section, category, name);

CREATE TABLE IF NOT EXISTS review_events (
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES topics(id),
  depth TEXT NOT NULL CHECK (depth IN ('brief', 'medium', 'thorough')),
  reviewed_on TEXT NOT NULL,        -- YYYY-MM-DD
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS review_events_topic ON review_events(topic_id);

CREATE TABLE IF NOT EXISTS review_schedule (
  topic_id INTEGER PRIMARY KEY REFERENCES topics(id),
  next_review_on TEXT NOT NULL,     -- YYYY-MM-DD
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""

# Derived from docs/ and rebuilt on every run (views are recreated so their definitions stay current).
DERIVED_SCHEMA = """
CREATE TABLE IF NOT EXISTS textbook_refs (
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES topics(id),
  book TEXT NOT NULL,               -- 'Harrison 22e' | 'Kumar & Clark 9e' | 'SAASP 2026' | 'Talley & O''Connor 9e'
  ref_type TEXT NOT NULL CHECK (ref_type IN ('chapter', 'mention')),
  chapter_number TEXT,
  chapter_title TEXT,
  book_page_start INTEGER,
  book_page_end INTEGER,
  pdf_page_start INTEGER,
  pdf_page_end INTEGER,
  note TEXT
);
CREATE TABLE IF NOT EXISTS podcast_episodes (
  id INTEGER PRIMARY KEY,
  podcast TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT,
  url TEXT NOT NULL UNIQUE,
  tags TEXT                          -- comma-separated system tags from docs/podcast_topics.md
);
CREATE TABLE IF NOT EXISTS podcast_refs (
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES topics(id),
  episode_id INTEGER NOT NULL REFERENCES podcast_episodes(id),
  matched_term TEXT NOT NULL,        -- the word or phrase in the episode title that matched
  UNIQUE (topic_id, episode_id)
);
CREATE INDEX IF NOT EXISTS textbook_refs_topic ON textbook_refs(topic_id);
CREATE INDEX IF NOT EXISTS podcast_refs_topic ON podcast_refs(topic_id);
CREATE INDEX IF NOT EXISTS podcast_refs_episode ON podcast_refs(episode_id);

DROP VIEW IF EXISTS topic_resource_counts;
CREATE VIEW topic_resource_counts AS
SELECT t.id, t.chapter, t.category, t.name,
  (SELECT count(*) FROM textbook_refs r WHERE r.topic_id = t.id AND r.book LIKE 'Harrison%') AS harrison_refs,
  (SELECT count(*) FROM textbook_refs r WHERE r.topic_id = t.id AND r.book LIKE 'Kumar%') AS kumar_clark_refs,
  (SELECT count(*) FROM textbook_refs r WHERE r.topic_id = t.id AND r.book LIKE 'SAASP%') AS saasp_refs,
  (SELECT count(*) FROM textbook_refs r WHERE r.topic_id = t.id AND r.book LIKE 'Talley%') AS talley_refs,
  (SELECT count(*) FROM podcast_refs p WHERE p.topic_id = t.id) AS podcast_episodes
FROM topics t;

-- Per topic: how many reviews, the last one and its depth, and the planned next one.
DROP VIEW IF EXISTS topic_review_status;
CREATE VIEW topic_review_status AS
SELECT t.id AS topic_id, t.chapter, t.category, t.name,
  (SELECT count(*) FROM review_events e WHERE e.topic_id = t.id) AS review_count,
  (SELECT max(reviewed_on) FROM review_events e WHERE e.topic_id = t.id) AS last_reviewed_on,
  (SELECT depth FROM review_events e WHERE e.topic_id = t.id
     ORDER BY reviewed_on DESC, id DESC LIMIT 1) AS last_depth,
  (SELECT next_review_on FROM review_schedule s WHERE s.topic_id = t.id) AS next_review_on
FROM topics t;
"""


def sync_topics(db, topics):
    """Upsert topics keyed on (section, category, name), keeping existing ids. Returns {list index: id}."""
    existing = {(sec, cat, name): tid for tid, sec, cat, name in
                db.execute("SELECT id, syllabus_section, category, name FROM topics")}
    ids, added = {}, 0
    for i, t in enumerate(topics, 1):
        key = (t["syllabus_section"], t["category"], t["name"])
        if key in existing:
            tid = existing.pop(key)
            db.execute("UPDATE topics SET chapter=?, procedure_level=?, sort_order=? WHERE id=?",
                       (t["chapter"], t["procedure_level"], i, tid))
        else:
            tid = db.execute("""INSERT INTO topics (name, chapter, category, procedure_level, syllabus_section,
                                sort_order) VALUES (?,?,?,?,?,?)""",
                             (t["name"], t["chapter"], t["category"], t["procedure_level"],
                              t["syllabus_section"], i)).lastrowid
            added += 1
        ids[i - 1] = tid
    removed, kept = 0, []
    for (sec, cat, name), tid in existing.items():  # no longer in the syllabus
        reviewed = db.execute("""SELECT (SELECT count(*) FROM review_events WHERE topic_id=?)
                                      + (SELECT count(*) FROM review_schedule WHERE topic_id=?)""",
                              (tid, tid)).fetchone()[0]
        if reviewed:
            kept.append(name)
        else:
            db.execute("DELETE FROM textbook_refs WHERE topic_id=?", (tid,))
            db.execute("DELETE FROM podcast_refs WHERE topic_id=?", (tid,))
            db.execute("DELETE FROM topics WHERE id=?", (tid,))
            removed += 1
    return ids, added, removed, kept


def main():
    topics = parse_syllabus(read("fcp-part-2-syllabus.md"))
    harrison_md = read("fcp-part-2-harrison-pages.md")
    kc_md, kc_contents = read("fcp-part-2-kumar-clark-pages.md"), read("kumar-clark-9e-contents.md")
    saasp_md = read("fcp-part-2-saasp-pages.md")
    talley_md = read("fcp-part-2-talley-pages.md")
    podcasts_md = read("podcast_topics.md")
    books = {}
    if harrison_md:
        books["Harrison 22e"] = parse_harrison(harrison_md)
    if kc_md and kc_contents:
        books["Kumar & Clark 9e"] = parse_kumar_clark(kc_md, kc_chapters(kc_contents))
    if saasp_md:
        books["SAASP 2026"] = parse_harrison(saasp_md)  # same entry format as the Harrison map
    if talley_md:
        books["Talley & O'Connor 9e"] = parse_harrison(talley_md)  # same entry format too
    episodes = parse_podcasts(podcasts_md) if podcasts_md else None

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    db = sqlite3.connect(OUT)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(KEPT_SCHEMA + DERIVED_SCHEMA)
    with db:  # one transaction: all or nothing
        ids, added, removed, kept = sync_topics(db, topics)

        unmatched = {}
        for book, refs in books.items():
            db.execute("DELETE FROM textbook_refs WHERE book = ?", (book,))
            unmatched[book] = 0
            for i, t in enumerate(topics):
                found = refs.get((norm(t["syllabus_section"]), norm(t["name"])))
                if found is None:
                    unmatched[book] += 1
                    continue
                for r in found:
                    db.execute("""INSERT INTO textbook_refs (topic_id, book, ref_type, chapter_number,
                                  chapter_title, book_page_start, book_page_end, pdf_page_start, pdf_page_end, note)
                                  VALUES (?,?,?,?,?,?,?,?,?,?)""",
                               (ids[i], book, r["ref_type"], r["chapter_number"], r["chapter_title"],
                                r["book_page_start"], r["book_page_end"], r["pdf_page_start"],
                                r["pdf_page_end"], r["note"]))

        if episodes is not None:
            db.execute("DELETE FROM podcast_refs")
            db.execute("DELETE FROM podcast_episodes")
            for j, e in enumerate(episodes, 1):
                db.execute("INSERT INTO podcast_episodes VALUES (?,?,?,?,?,?)",
                           (j, e["podcast"], e["title"], e["date"], e["url"], e["tags"]))
            for ti, ei, term in match_podcasts(topics, episodes):
                db.execute("INSERT INTO podcast_refs (topic_id, episode_id, matched_term) VALUES (?,?,?)",
                           (ids[ti], ei + 1, term))
    db.execute("VACUUM")  # keep the committed file compact

    q = lambda sql: db.execute(sql).fetchall()
    print(f"updated {OUT}")
    print(f"topics: {q('SELECT count(*) FROM topics')[0][0]} ({added} added, {removed} removed)")
    if kept:
        print("  kept because you have reviews for them, though they're no longer in the syllabus:", kept)
    print("textbook_refs:", q("SELECT book, ref_type, count(*) FROM textbook_refs GROUP BY 1, 2"))
    skipped = [b for b in ("Harrison 22e", "Kumar & Clark 9e", "SAASP 2026", "Talley & O'Connor 9e") if b not in books]
    if skipped:
        print("  page map missing, existing references kept for:", skipped)
    print("topics without an entry in the page maps:", unmatched)
    if episodes is None:
        print("podcast_topics.md missing: existing podcast tables kept")
    print("podcast_episodes:", q("SELECT count(*) FROM podcast_episodes")[0][0])
    print("podcast_refs:", q("SELECT count(*) FROM podcast_refs")[0][0],
          "| topics with ≥1 episode:", q("SELECT count(DISTINCT topic_id) FROM podcast_refs")[0][0])
    print("review_events:", q("SELECT count(*) FROM review_events")[0][0],
          "| review_schedule:", q("SELECT count(*) FROM review_schedule")[0][0])
    db.close()
    export_reference_json(OUT)


if __name__ == "__main__":
    main()
