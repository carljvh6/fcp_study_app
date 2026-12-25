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
    """Lines like: - Item — book pp. 980–991 (PDF p. 2464); book p. 55 (PDF p. 177), indexed as X
    or, for test interpretation: - Item — book pp. 730–733 (PDF p. 1824), section: Clinical Approach ..."""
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
        for r in re.finditer(r"book pp?\. (\d+)(?:–(\d+))? \(PDF p\. (\d+)\)(?:, section: ([^;]+))?", body):
            a = int(r.group(1)); b = int(r.group(2) or a); pdf = int(r.group(3))
            # Test-interpretation entries name the contents section they point to, one per reference.
            ref_note = f"section: {r.group(4).strip()}" if r.group(4) else note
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
                            pdf_page_end=pdf + (b - a), note=ref_note))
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
    "opportunistic infections": ["opportunistic", "invasive fungal", "fungal infections"],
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
                 "movement disorders", "weight loss"}

# Added in the Dec 2026 re-read of every episode title: terms for topics that had no episode, or
# whose syllabus wording rarely appears in titles. Merged with EXTRA_TERMS in terms_for().
MORE_TERMS = {
    # Cardinal manifestations
    "alopecia": ["hair loss"],
    "alteration in bowel habits": ["diarrhoea", "constipation", "bowel habits"],
    "ataxia": ["cerebellar"],
    "bruising and easy bleeding": ["bleeding disorder", "bleeding disorders", "easy bruising", "bleeding diathesis", "von willebrand"],
    "co-ordination impairment": ["ataxia", "cerebellar"],
    "cough": ["chronic cough"],
    "cyanosis": ["methaemoglobinaemia"],
    "depressed level of consciousness": ["coma", "altered mental status", "unresponsive", "decreased level of consciousness"],
    "fever and rigors": ["fever", "febrile"],
    "flushing": ["carcinoid"],
    "gait disturbances": ["gait"],
    "galactorrhoea": ["prolactin", "prolactinoma", "hyperprolactinaemia"],
    "gaze disturbances": ["diplopia", "double vision", "nystagmus", "eye movements"],
    "haematemesis, and/or melaena": ["gi bleed", "gi bleeding", "upper gi bleed", "upper gi bleeding", "gastrointestinal bleeding", "variceal bleeding", "variceal bleed"],
    "hearing disturbances": ["hearing loss", "tinnitus"],
    "hirsutism": ["pcos", "polycystic ovary syndrome", "hyperandrogenism"],
    "hypertension": ["hypertensive", "blood pressure", "htn"],
    "memory impairment": ["memory loss", "cognitive impairment", "dementia"],
    "meningism": ["meningitis"],
    "menstrual disturbances": ["menstrual", "amenorrhoea", "heavy menstrual bleeding", "abnormal uterine bleeding"],
    "mono-, hemi-, para-, quadriparesis": ["weakness", "hemiparesis", "paraparesis", "paraplegia", "quadriplegia", "tetraplegia"],
    "movement disorders": ["movement disorder", "tremor", "parkinson", "parkinsonism", "chorea", "dystonia", "huntington"],
    "muscle cramps": ["cramps", "cramping"],
    "muscle weakness": ["weakness", "myopathy", "myositis"],
    "musculoskeletal aches and pains": ["musculoskeletal", "joint pain", "arthralgia", "myalgia", "fibromyalgia"],
    "nausea and vomiting": ["nausea", "vomiting", "hyperemesis", "gastroparesis", "cyclic vomiting"],
    "oral manifestations of illness": ["oral ulcers", "mouth ulcers", "oral health"],
    "pain": ["chronic pain", "pain management", "analgesia", "pain control", "opioid", "opioids"],
    "pallor": ["anaemia"],
    "paraesthesia": ["paraesthesias", "numbness", "tingling", "neuropathy"],
    "pigmentary changes of skin": ["hyperpigmentation", "pigmentation", "vitiligo"],
    "polydipsia": ["polyuria", "diabetes insipidus"],
    "proptosis": ["thyroid eye disease", "exophthalmos", "orbital cellulitis"],
    "proteinuria": ["nephrotic", "albuminuria"],
    "rectal bleeding": ["lower gi bleed", "lower gi bleeding", "haematochezia", "lgib"],
    "shock": ["cardiogenic shock", "septic shock", "vasopressor", "vasopressors", "pressors"],
    "skin lesions": ["rash", "rashes", "skin findings"],
    "speech disturbances": ["aphasia", "dysarthria"],
    "tachypnoea": ["respiratory distress"],
    "visual disturbances": ["vision loss", "visual loss", "blurry vision", "blurred vision", "diplopia", "red eye"],
    "weight loss": ["unintentional weight loss", "unexplained weight loss", "cachexia"],
    "wheezing": ["wheeze", "asthma"],
    # Cardiology
    "beri-beri": ["beriberi", "thiamine", "wernicke"],
    "cor pulmonale": ["right heart failure", "right ventricular failure", "rv failure"],
    "dilated cardiomyopathy": ["cardiomyopathy", "peripartum cardiomyopathy"],
    "rheumatic fever": ["rheumatic heart disease"],
    "acute peripheral arterial occlusion": ["acute limb ischaemia", "limb ischaemia"],
    "atrial myxoma": ["myxoma", "cardiac tumour", "cardiac tumours", "cardiac mass"],
    "conduction disturbances": ["heart block", "av block", "bundle branch block", "conduction system", "bradycardia", "bradyarrhythmias"],
    "congenital heart disease in adults": ["congenital heart disease", "adult congenital", "achd", "patent foramen ovale", "pfo", "bicuspid aortic valve", "tetralogy", "fontan"],
    "drug-induced cardiac injury": ["cardiotoxicity", "cardio oncology", "anthracycline", "qt prolongation"],
    "other arrhythmias": ["arrhythmia", "arrhythmias", "svt", "supraventricular tachycardia", "ventricular tachycardia", "wpw", "wolff parkinson white", "pvc", "pvcs", "atrial flutter", "long qt", "brugada", "tachyarrhythmias"],
    "other cardiomyopathies": ["hypertrophic cardiomyopathy", "hcm", "cardiac amyloid", "cardiac amyloidosis", "amyloidosis", "cardiac sarcoidosis", "takotsubo", "myocarditis", "restrictive cardiomyopathy", "arvc"],
    "cardiac catheterisation": ["cardiac catheterization", "cath lab", "right heart cath", "right heart catheterization", "coronary angiography", "pci"],
    "radionuclide studies": ["nuclear cardiology", "spect", "myocardial perfusion imaging", "nuclear stress"],
    "pacemaker insertion": ["pacemaker", "pacemakers", "transvenous pacing", "pacing", "leadless pacemaker", "cied"],
    "venous doppler studies": ["dvt", "deep vein thrombosis"],
    "arterial doppler studies": ["peripheral artery disease", "ankle brachial index"],
    "exercise stress test": ["stress test", "stress testing", "exercise testing", "treadmill"],
    "biomarkers of cardiac disease": ["troponin", "troponins", "bnp", "natriuretic peptide", "cardiac biomarkers"],
    # Rheumatology
    "mechanical back pain": ["back pain", "low back pain"],
    "raynaud’s phenomenon": ["raynaud", "raynaud s"],
    "soft tissue rheumatism": ["tendinopathy", "bursitis", "shoulder pain", "knee pain", "hip pain", "plantar fasciitis", "rotator cuff", "fibromyalgia"],
    "hereditary connective tissue disorders": ["ehlers danlos", "marfan", "hypermobility"],
    "inflammatory myositis": ["myositis", "dermatomyositis", "polymyositis", "inflammatory myopathy"],
    "neuropathic arthritis": ["charcot"],
    "osteonecrosis": ["avascular necrosis"],
    "polymyalgia rheumatica": ["pmr", "polymyalgia", "giant cell arteritis"],
    "pseudogout": ["cppd", "calcium pyrophosphate", "crystal arthritis"],
    "scleroderma": ["systemic sclerosis"],
    "sicca syndrome": ["sjogren", "sjögren", "sjogren s", "sjögren s"],
    "spondyloarthropathies": ["spondyloarthropathy", "axial spondyloarthritis", "psoriatic arthritis", "sacroiliitis"],
    "undifferentiated / mixed connective tissue disorders": ["mixed connective tissue disease", "mctd", "connective tissue disease"],
    "injection and / or aspiration of knee": ["arthrocentesis", "joint aspiration", "joint injection"],
    "autoimmune serology": ["ana", "antinuclear antibody", "autoantibodies", "anca"],
    "synovial fluid analysis": ["synovial fluid", "arthrocentesis", "joint aspiration"],
    # Emergency and critical care
    "acute psychosis": ["psychosis", "agitation", "agitated patient", "schizophrenia", "antipsychotics"],
    "acute respiratory distress": ["respiratory failure", "hypoxaemic respiratory failure", "shortness of breath", "dyspnoea", "high flow nasal cannula", "niv", "bipap"],
    "angio-oedema": ["angioedema", "hereditary angioedema"],
    "heat exhaustion and heat stroke": ["heat stroke", "heatstroke", "heat illness", "hyperthermia"],
    "lightning strike or electrocution": ["electrical injury", "electrical injuries", "lightning", "electrocution"],
    "near drowning": ["drowning"],
    "respiratory arrest": ["airway management", "difficult airway", "respiratory failure"],
    "stridor": ["upper airway obstruction", "epiglottitis", "angioedema"],
    "addisonian crisis": ["adrenal crisis", "adrenal insufficiency", "addison", "addison s"],
    "bradyarrhythmias": ["bradycardia", "heart block", "transvenous pacing"],
    "myasthenic crisis": ["myasthenia", "myasthenia gravis"],
    "tetany": ["hypocalcaemia"],
    "emergency cricothyroidotomy": ["cricothyrotomy", "cric", "surgical airway", "front of neck access"],
    "arterial line insertion": ["arterial line", "arterial lines"],
    "swan ganz catheter insertion": ["swan ganz", "pulmonary artery catheter", "right heart catheterization"],
    "central venous line insertion": ["central line", "central lines", "central venous catheter", "vascular access"],
    "endotracheal intubation": ["intubation", "rsi", "rapid sequence intubation", "laryngoscopy", "airway management", "peri intubation"],
    "central venous pressure monitoring": ["cvp", "central venous pressure", "fluid responsiveness"],
    # Endocrinology
    "goitre": ["thyroid nodule", "thyroid nodules"],
    "syndrome of inappropriate adh": ["siadh", "hyponatraemia"],
    "undernutrition": ["malnutrition", "refeeding", "enteral nutrition", "tube feeding"],
    "vitamin deficiencies": ["vitamin b12", "b12", "vitamin d", "thiamine", "scurvy", "folate"],
    "diabetes insipidus": ["polyuria", "arginine vasopressin"],
    "iron overload": ["haemochromatosis"],
    "lipodystrophies": ["lipodystrophy"],
    "metabolic bone disease": ["osteoporosis", "osteomalacia", "bone health", "bone density"],
    "paget’s disease": ["paget s disease"],
    "paraneoplastic syndromes": ["paraneoplastic"],
    "sexual differentiation disorders": ["differences of sex development", "intersex"],
    "syndromes of multiple endocrine dysfunction": ["multiple endocrine neoplasia", "men1", "men2", "polyglandular"],
    "virilisation": ["hyperandrogenism", "pcos"],
    "bone mass measurement (dexa)": ["dxa", "bone density", "osteoporosis"],
    "ct / mri of pituitary fossa, adrenal glands": ["adrenal incidentaloma", "pituitary incidentaloma", "incidentaloma", "incidentalomas"],
    "dynamic endocrine tests": ["dexamethasone suppression", "cosyntropin", "stimulation test"],
    "fnab of thyroid": ["thyroid nodule", "thyroid nodules", "thyroid biopsy"],
    "thyroid isotope scan": ["hyperthyroidism", "thyrotoxicosis", "thyroiditis"],
    "thyroid ultrasound": ["thyroid nodule", "thyroid nodules"],
    "glucose tolerance test": ["prediabetes", "gestational diabetes", "ogtt", "diabetes screening"],
    "fasting lipid profile": ["lipids", "lipid", "cholesterol", "lipoprotein", "ldl", "triglycerides", "hypertriglyceridaemia"],
    "glycated haemoglobin": ["a1c", "hba1c", "prediabetes"],
    "microalbuminuria": ["albuminuria", "diabetic kidney disease"],
    # Gastroenterology and hepatology
    "diverticular disease": ["diverticulitis", "diverticulosis"],
    "drug handling in liver disease": ["drugs and the liver", "prescribing in cirrhosis"],
    "drug-induced liver injury": ["dili", "drug induced liver injury", "hepatotoxicity", "acetaminophen", "paracetamol", "tylenol"],
    "dysentry": ["dysentery", "bloody diarrhoea", "shigella", "infectious diarrhoea", "gastroenteritis"],
    "gastrointestinal tuberculosis": ["abdominal tb", "abdominal tuberculosis", "intestinal tb"],
    "liver abscess": ["hepatic abscess"],
    "peptic ulcer disease": ["peptic ulcer", "pud", "h pylori", "helicobacter", "dyspepsia"],
    "portal hypertension": ["varices", "variceal", "ascites", "hepatorenal", "cirrhosis"],
    "primary liver cancer": ["hepatocellular carcinoma", "hcc", "liver cancer"],
    "ano-rectal disorders": ["haemorrhoids", "anal fissure", "anorectal", "pruritus ani"],
    "cancer of the colon": ["colon cancer", "colorectal cancer", "colorectal cancer screening", "crc", "colonoscopy"],
    "cancer of the oesophagus": ["oesophageal cancer", "barrett", "barrett s"],
    "coeliac disease": ["coeliac"],
    "gall stones": ["gallstone", "gallstones", "cholecystitis", "biliary colic", "choledocholithiasis", "ascending cholangitis", "biliary sepsis", "biliary testing", "gallbladder"],
    "malabsorption syndromes": ["malabsorption", "coeliac", "sibo", "bacterial overgrowth", "exocrine pancreatic insufficiency"],
    "metastatic liver cancer": ["liver mass", "liver lesion", "liver lesions"],
    "oesophageal dysmotility": ["achalasia", "dysphagia", "oesophageal motility", "eosinophilic oesophagitis"],
    "other chronic hepatitis": ["autoimmune hepatitis", "wilson disease", "wilson s disease", "alpha 1 antitrypsin", "hepatitis e", "hepatitis d", "primary biliary cholangitis"],
    "sclerosing cholangitis": ["primary sclerosing cholangitis", "psc", "primary biliary cholangitis", "pbc"],
    "stomach cancer": ["gastric cancer"],
    "vascular abnormalities of liver": ["budd chiari", "portal vein thrombosis"],
    "vascular abnormalities of git": ["mesenteric ischaemia", "ischaemic colitis", "angiodysplasia"],
    "24-hour oesophageal ph monitoring": ["gerd", "reflux"],
    "ercp / mrcp": ["ercp", "mrcp"],
    "evaluation of h. pylori infection": ["h pylori", "helicobacter", "pylori"],
    "evaluation of malabsorption": ["malabsorption", "coeliac", "sibo", "steatorrhoea"],
    "evaluation of oesophageal reflux": ["gerd", "reflux"],
    "lower git endoscopy": ["colonoscopy", "sigmoidoscopy"],
    "ultrasound of the abdomen": ["abdominal ultrasound", "right upper quadrant ultrasound", "ruq ultrasound"],
    "upper git endoscopy": ["endoscopy", "egd"],
    "percutaneous liver biopsy": ["liver biopsy"],
    "72-hour stool collection for faecal fat": ["steatorrhoea", "faecal fat", "malabsorption"],
    "liver enzymes and synthetic function": ["liver enzymes", "lfts", "lft", "liver tests", "liver function tests", "abnormal liver tests", "transaminases", "elevated liver enzymes"],
    "stool occult blood test": ["fit test", "fobt", "faecal occult blood", "colorectal cancer screening", "colon cancer screening", "cologuard"],
    "viral hepatitis serology": ["hepatitis b", "hepatitis c", "hbv", "hcv", "hepatitis serology"],
    # Geriatric medicine
    "anaemia": ["anaemia", "iron deficiency"],
    "dermatological: pressure ulcers, leg ulcers, pruritis, dermatitis and skin neoplasms": ["pressure ulcer", "pressure injury", "pressure injuries", "leg ulcer", "pruritus", "itch", "itching", "skin cancer"],
    "dizzy spells and syncope": ["dizziness", "dizzy", "vertigo", "syncope"],
    "frailty": ["frail"],
    "functional assessment": ["functional status", "activities of daily living", "geriatric assessment"],
    "immunosenescence and infections": ["vaccines for older adults", "infections in older adults"],
    "legal and ethical issues": ["decision making capacity", "capacity", "guardianship", "advance care planning"],
    "nutritional deficiencies": ["malnutrition", "vitamin b12", "b12", "vitamin d", "nutrition"],
    "faecal incontinence": ["incontinence"],
    "assessment of elder abuse": ["elder abuse", "elder mistreatment"],
    "cognitive tests": ["cognitive impairment", "cognitive screening", "dementia", "moca", "mmse"],
    "cognitive assessment – mmse": ["cognitive impairment", "cognitive screening", "dementia", "moca"],
    "driving safety assessment": ["driving"],
    "evaluation of carer stress and burnout.": ["caregiver", "caregivers", "caregiving"],
    "tilt table testing": ["pots", "postural orthostatic tachycardia", "orthostatic hypotension", "dysautonomia"],
    "clinical assessment of frailty": ["frailty", "frail"],
    "comprehensive geriatric assessment": ["geriatric assessment", "geriatrics"],
    "geriatric depression scale.": ["depression in older adults", "late life depression", "geriatric depression"],
    "nutritional assessment – mini-nutritional assessment.": ["malnutrition"],
    # Haematology and oncology
    "polycythaemia": ["erythrocytosis", "polycythaemia vera"],
    "thrombocytopaenia": ["itp", "hit", "heparin induced thrombocytopenia", "low platelets"],
    "clotting factor disorders": ["haemophilia", "von willebrand", "bleeding disorder", "bleeding disorders", "coagulopathy"],
    "disorders of platelets": ["itp", "platelet disorders", "thrombocytopenia", "thrombocytosis"],
    "drug-induced haemopoietic injury": ["agranulocytosis", "hit", "heparin induced thrombocytopenia"],
    "haemoglobinopathies": ["sickle cell", "thalassaemia", "haemoglobinopathy"],
    "lymphomas": ["hodgkin", "non hodgkin"],
    "myelodysplasic syndromes": ["myelodysplastic", "mds"],
    "myeloproliferative disorders": ["myeloproliferative", "polycythaemia vera", "essential thrombocythaemia", "myelofibrosis", "cml", "mpn"],
    "excision lymph node biopsy": ["lymphadenopathy"],
    "plasmapheresis": ["plasma exchange", "plex"],
    "bone marrow aspirate and trephine": ["bone marrow"],
    "coagulation profile": ["coagulation", "coagulopathy", "inr", "coags", "dic"],
    "full blood count and smear": ["cbc", "complete blood count", "blood smear", "peripheral smear", "cytopenia", "cytopenias", "pancytopenia", "leukocytosis", "eosinophilia", "neutropenia"],
    "haematinic markers": ["iron deficiency", "ferritin", "b12", "folate", "iron studies"],
    "haemoglobin electrophoresis": ["sickle cell", "thalassaemia"],
    "protein electrophoresis": ["mgus", "myeloma", "multiple myeloma", "paraprotein", "spep"],
    # Immunology
    "hypersensitivity reactions": ["allergy", "allergies", "allergic", "drug allergy", "penicillin allergy", "hypersensitivity", "anaphylaxis"],
    "graft vs host diseases": ["graft versus host", "gvhd", "stem cell transplant", "bone marrow transplant"],
    "other acquired immunodeficiency syndromes": ["immunocompromised", "immunosuppressed", "asplenia"],
    "primary immunodeficiency syndrome": ["primary immunodeficiency", "cvid", "immunodeficiency"],
    "transplant rejection": ["transplant", "transplantation", "kidney transplant", "liver transplant", "rejection", "allograft"],
    "skin prick tests": ["allergy testing", "penicillin allergy"],
    "complement assays": ["complement"],
    "immunoglobulin assays": ["immunoglobulin", "ivig", "igg4", "hypogammaglobulinaemia"],
    # Infectious diseases
    "amoebiasis": ["amoebic", "amebic", "amebiasis", "entamoeba"],
    "cysticercosis": ["neurocysticercosis", "taenia"],
    "fever of unknown origin": ["fever of unknown origin", "pyrexia of unknown origin", "fuo"],
    "hydatid disease": ["echinococcus", "echinococcosis", "hydatid"],
    "nosocomial infections": ["hospital acquired", "healthcare associated", "cauti", "clabsi", "vap", "ventilator associated", "c diff", "c difficile"],
    "opportunistic infections": ["pneumocystis", "cryptococcal", "cryptococcus", "toxoplasmosis", "cmv", "immunocompromised"],
    "other common infections in adults": ["cellulitis", "uti", "utis", "urinary tract infection", "pyelonephritis", "skin and soft tissue infection", "osteomyelitis", "influenza"],
    "schistosomiasis": ["bilharzia"],
    "tick bite fever": ["tick", "ticks", "tick borne", "rickettsia", "rickettsial"],
    "typhoid": ["enteric fever", "salmonella"],
    "viral hemorrhagic fevers": ["ebola", "lassa", "marburg", "dengue", "haemorrhagic fever", "viral haemorrhagic"],
    "cd 4 count": ["cd4"],
    "hiv viral load": ["viral load", "hiv testing"],
    "immunoglobulin and complement assays": ["complement", "immunoglobulin", "hypogammaglobulinaemia"],
    "microscopy and culture of body fluids and tissue samples": ["blood culture", "blood cultures", "gram stain", "microbiology", "cultures"],
    "serological tests": ["serology", "serologies", "serologic"],
    # Neurology
    "meningo-encephalitis": ["meningitis", "encephalitis", "meningoencephalitis"],
    "neurological manifestations of hiv infection / aids": ["cryptococcal meningitis", "pml", "progressive multifocal"],
    "peripheral neuropathy": ["neuropathy", "polyneuropathy", "neuropathies"],
    "proximal myopathy": ["myopathy", "myositis"],
    "spinal cord syndromes": ["spinal cord", "cord compression", "myelopathy", "transverse myelitis", "cauda equina", "epidural abscess"],
    "benign intracranial hypertension": ["idiopathic intracranial hypertension", "iih", "pseudotumor cerebri"],
    "cerebellar disorders": ["ataxia", "cerebellar"],
    "cranial nerve palsies": ["bell s palsy", "bells palsy", "facial palsy", "facial nerve palsy", "cranial nerve", "cranial neuropathy"],
    "mononeuropathy": ["carpal tunnel", "foot drop", "wrist drop", "ulnar neuropathy"],
    "optic neuritis": ["neuromyelitis optica", "vision loss"],
    "other muscle disorders": ["myopathy", "muscular dystrophy", "rhabdomyolysis", "rhabdo", "myositis"],
    "cerebral angiography": ["thrombectomy", "cerebral angiography"],
    "eeg study": ["eeg", "nonconvulsive"],
    "emg study": ["emg", "electromyography"],
    "nerve conduction study": ["nerve conduction", "emg"],
    "bedside autonomic function testing": ["autonomic", "dysautonomia", "orthostatic hypotension", "pots"],
    "ct and mri of the brain and spinal cord": ["neuroimaging", "head ct", "ct head", "brain mri", "mri brain", "neuroradiology"],
    # Nephrology
    "diabetic renal disease": ["diabetic kidney disease", "dkd", "diabetic nephropathy"],
    "drug handling in renal disease": ["renal dosing", "drug dosing in ckd"],
    "drug-induced renal injury": ["nephrotoxicity", "nephrotoxic", "contrast nephropathy", "contrast induced", "contrast associated", "acute interstitial nephritis"],
    "end stage renal disease": ["esrd", "eskd", "end stage kidney disease", "dialysis", "kidney failure"],
    "hypertensive renal disease": ["hypertensive nephrosclerosis", "hypertension and the kidney"],
    "interstitial nephritis": ["ain", "acute interstitial nephritis"],
    "renal manifestations of hiv infection / aids": ["hivan"],
    "athero-embolic renal disease": ["cholesterol emboli", "atheroembolic", "cholesterol embolization"],
    "autosomal dominant polycystic kidney disease": ["polycystic kidney", "adpkd"],
    "kidney stones": ["kidney stone", "nephrolithiasis", "renal colic", "urolithiasis"],
    "obstructive uropathy": ["urinary retention", "hydronephrosis", "bph"],
    "patients on renal replacement therapy": ["dialysis", "haemodialysis", "peritoneal dialysis", "crrt", "renal replacement therapy", "kidney transplant"],
    "renal and bladder cancer": ["bladder cancer", "kidney cancer", "renal cell carcinoma"],
    "renal artery stenosis": ["renovascular"],
    "captopril renogram": ["renal artery stenosis", "renovascular"],
    "haemodialysis": ["dialysis", "crrt"],
    "renal biopsy": ["kidney biopsy", "glomerulonephritis"],
    "renal ultrasound": ["kidney ultrasound", "hydronephrosis"],
    "peritoneal dialysis": ["dialysis"],
    "glomerular filtration rate calculation": ["egfr", "gfr", "creatinine", "cystatin", "kidney function"],
    "microscopy of urine sediment": ["urine sediment", "urine microscopy", "urinalysis", "haematuria"],
    "urine dipstick examination": ["urinalysis", "dipstick", "haematuria"],
    "electrolytes, urea, creatinine and osmolality of blood and urine": ["electrolytes", "electrolyte", "hyponatraemia", "hypernatraemia", "hyperkalaemia", "hypokalaemia", "osmolality", "osmolar gap", "urine electrolytes"],
    "urine protein estimation (24-hour collection)": ["proteinuria", "albuminuria", "nephrotic"],
    "urine protein estimation (spot sample)": ["proteinuria", "albuminuria", "nephrotic"],
    # Respiratory
    "atopy": ["atopic", "allergic rhinitis", "allergy", "allergies"],
    "cavitating pulmonary lesion(s)": ["cavitary", "cavitation", "lung cavity"],
    "empyema": ["pleural infection", "parapneumonic"],
    "mass lesion(s) on chest x- ray": ["lung nodule", "lung nodules", "pulmonary nodule", "pulmonary nodules", "lung mass", "lung cancer"],
    "primary lung cancer": ["lung cancer", "lung cancer screening", "nsclc"],
    "pulmonary manifestations of hiv infection /aids": ["pneumocystis"],
    "adult respiratory distress syndrome": ["ards", "acute respiratory distress syndrome"],
    "pulmonary vasculitic / haemorrhage syndromes": ["diffuse alveolar haemorrhage", "haemoptysis", "goodpasture", "anti gbm"],
    "mediastinal mass lesion(s)": ["mediastinal", "thymoma"],
    "occupational lung disease": ["occupational lung", "silicosis", "asbestos", "pneumoconiosis"],
    "acute mediastinitis": ["mediastinitis", "oesophageal perforation", "boerhaave"],
    "drug-induced lung injury": ["pneumonitis", "amiodarone toxicity", "amiodarone lung"],
    "pulmonary eosinophilia": ["eosinophilic pneumonia", "eosinophilia", "abpa", "aspergillosis", "egpa"],
    "metastatic lung cancer": ["lung cancer"],
    "restrictive chest wall disease": ["kyphoscoliosis", "obesity hypoventilation", "chest wall"],
    "mesothelioma": ["asbestos"],
    "closed thoracoscopy": ["thoracoscopy", "pleural effusion", "pleural effusions"],
    "high-resolution ct of lungs": ["interstitial lung disease", "ild", "hrct"],
    "sleep study": ["sleep apnoea", "osa", "polysomnography"],
    "spiral ct of lungs": ["ctpa", "ct pulmonary angiogram", "pulmonary embolism", "lung cancer screening"],
    "ventilation-perfusion scan": ["v q scan", "vq scan", "pulmonary embolism"],
    "spirometry and flow volume loop": ["pft", "pfts", "pulmonary function tests", "pulmonary function testing", "spirometry"],
    "induced sputum sample collection": ["sputum"],
    "peak flow measurement": ["peak flow", "asthma"],
    "closed pleural biopsy": ["pleural effusion", "pleural effusions"],
    "insertion of intercostal drain": ["chest tube", "chest tubes", "chest drain", "pneumothorax", "pleural effusion"],
    "pleural aspirate": ["thoracentesis", "pleural effusion", "pleural effusions", "pleural fluid"],
    "thoracocentesis": ["thoracentesis", "pleural effusion", "pleural effusions", "pleural fluid"],
    "administration of nebulised medication": ["nebulizer", "nebulized", "asthma exacerbation", "copd exacerbation"],
    "demonstration of correct inhaler technique": ["inhaler", "inhalers"],
    # Dermatology
    "drug induced reactions – local and systemic": ["drug eruption", "drug rash", "drug allergy", "drug reactions", "adverse drug reaction", "adverse drug reactions"],
    "herpes simplex": ["hsv", "herpes"],
    "herpes zoster": ["shingles", "zoster", "vzv", "varicella"],
    "impetigo": ["skin infection", "skin infections"],
    "tinea": ["dermatophyte", "ringworm", "onychomycosis", "fungal skin"],
    "cutaneous phakomatoses": ["neurofibromatosis", "tuberous sclerosis"],
    "discoid lupus erythematosus": ["cutaneous lupus", "discoid"],
    "leprosy": ["hansen s disease"],
    "mucocutaneous manifestations of systemic disease": ["skin manifestations", "cutaneous manifestations", "skin signs"],
    "panniculitis": ["erythema nodosum"],
    "psoriasis": ["psoriatic"],
    "skin cancer": ["melanoma", "basal cell carcinoma", "squamous cell carcinoma", "skin cancers"],
    "viral warts": ["warts", "wart"],
    "skin scraping for fungal infections": ["tinea", "dermatophyte", "fungal skin"],
    # Imaging and end of life
    "x-ray of peripheral joints, sacroiliac joints and spine": ["x rays", "msk x rays"],
    "interpretation of x-rays of peripheral joints": ["x rays", "msk x rays"],
    "end-of-life decisions, including “living will”": ["palliative care", "end of life symptoms"],
    # Women's and men's health
    "medical issues relevant to use of oral contraception": ["contraceptive", "contraceptives", "birth control"],
        "scrotal mass": ["testicular", "scrotal", "testicular torsion"],
    "mammography": ["mammogram", "mammograms", "breast cancer screening", "breast cancer"],
    "psa levels": ["psa", "prostate cancer", "prostate cancer screening"],
    # Ethics and law
    "allocation of scarce resources": ["scarce resources", "rationing", "crisis standards of care"],
    "assessment of brain death": ["brain death", "death by neurologic criteria", "brain dead"],
    "brain death assessment": ["brain death", "death by neurologic criteria", "brain dead"],
    "basic human rights": ["human rights", "health inequities", "health equity", "antiracism", "anti racism"],
    "euthanasia": ["medical aid in dying", "maid", "assisted dying", "physician assisted"],
    "organ and tissue donation": ["organ donation", "organ donor", "organ donors"],
    "patient autonomy": ["autonomy", "shared decision making", "informed consent"],
    "patient confidentiality": ["confidentiality", "privacy", "hipaa"],
    "perverse incentives": ["incentives"],
    "principles of ethics": ["ethics", "ethical", "bioethics"],
    "professional conflict of interest": ["conflict of interest", "conflicts of interest"],
    "religious customs relevant to end-of-life context": ["religion", "spirituality", "spiritual care", "chaplain"],
    "religious customs relevant to tissue/blood product use": ["jehovah", "jehovah s witness", "bloodless medicine"],
    "research on human subjects": ["research ethics", "clinical trials", "clinical trial"],
    "the impaired practitioner": ["burnout", "physician wellness", "physician wellbeing", "physician well being", "moral injury", "impaired physician", "physician health"],
    "unnatural causes of death": ["coroner", "forensic", "death certificate"],
    "assault form completion": ["sexual assault", "intimate partner violence", "domestic violence"],
    "medico-legal reporting": ["malpractice", "medicolegal", "medical legal", "lawsuit", "legal protection", "medicolegal myths"],
    "consent form completion": ["consent", "informed consent"],
    "death certificate completion": ["death certificate", "death certificates", "death pronouncement", "pronouncing death"],
    "post-mortem request form": ["autopsy"],
}

# Titles that a topic's terms match but that are about something else: a term listed here for a
# topic is ignored in titles that contain any of these phrases.
EXCLUDE_IN_TITLE = {
    "hypertension": ["pulmonary hypertension", "portal hypertension", "intracranial hypertension"],
    "shock": ["electric shock", "shock wave", "shockable"],
    "legal and ethical issues": ["surge capacity"],
    "fever and rigors": ["rheumatic fever", "tick bite fever", "scarlet fever", "hay fever"],
}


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
    for k in {key, key.replace("’", "'")}:
        base += EXTRA_TERMS.get(k, []) + MORE_TERMS.get(k, [])
    terms = set()
    for t in base:
        for v in us_variants(t):
            v = norm(v)
            if v:
                terms.add(v)
    return sorted(terms, key=lambda t: (-len(t), t))  # longest first; ties alphabetical, so runs are reproducible


# Acronyms that are also everyday words ("All things phosphate", "Top Ten", "Bowel Prep"):
# these match only when written with at least two capitals, as in ALL, PrEP or PE.
WORD_ACRONYMS = {"all", "ten", "cap", "prep", "pad", "pe", "af",
                 "hit", "ana", "ain", "maid", "pots", "cric", "plex", "pud", "dic", "inr"}


def written_as_acronym(term, title):
    return any(sum(c.isupper() for c in m.group(0)) >= 2
               for m in re.finditer(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", title, re.I))


def match_podcasts(topics, episodes):
    norm_titles = [" " + norm(e["title"]) + " " for e in episodes]
    pairs = []
    for ti, t in enumerate(topics):
        excluded = [f" {norm(x)} " for x in EXCLUDE_IN_TITLE.get(t["name"].strip().lower(), [])]
        for term in terms_for(t["name"]):
            needle = f" {term} "
            # Very short terms (acronyms) must match exactly as words; longer ones may be plural.
            for ei, title in enumerate(norm_titles):
                if needle in title or (len(term) >= 5 and f" {term}s " in title):
                    if term in WORD_ACRONYMS and not written_as_acronym(term, episodes[ei]["title"]):
                        continue
                    if any(x in title for x in excluded):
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
                # A test listed twice in one section (as a procedure and under interpretation) shares
                # one key, so its references arrive twice: keep each once.
                for r in {tuple(sorted(r.items())): r for r in found}.values():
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
    from export_podcast_matching import export as export_podcast_matching  # it imports this script
    export_podcast_matching()


if __name__ == "__main__":
    main()
