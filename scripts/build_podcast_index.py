#!/usr/bin/env python3
"""Add or refresh podcasts in docs/podcast_topics.md from their public RSS feeds.

Each show named on the command line gets its own `## Name` section: every episode in its feed,
newest first, tagged by FCP(SA) Part II system from keywords in the title. A show that is already
in the file is replaced in place; a new one is appended. Sections for shows you don't name are
left exactly as they are, so The Curbsiders' hand-built list (from the Audioboom API) is kept.
The summary table at the top is rebuilt from the sections.

WordPress feeds only list the latest few episodes per page, so ?paged=2, 3, ... is followed
until a page adds nothing new.

Each section also records the show's cover art (the feed's <itunes:image>, else <image><url>)
on an `Artwork: <url>` line; the Podcasts tab shows it next to each episode.

Then rebuild the topic links: python3 scripts/build_resources_db.py

Usage: python3 scripts/build_podcast_index.py "Show name=https://feed.url" ...
       python3 scripts/build_podcast_index.py --artwork [Show name ...]
           Only set the Artwork line of the named shows (all shows if none are named), from the
           feed on each section's Feed line. Episode lists are left untouched.
"""
import datetime, html, os, re, subprocess, sys, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, "docs", "podcast_topics.md")

# Tags follow the FCP(SA) Part II syllabus systems, plus a few cross-cutting ones.
TAGS = [
 ("Cardiology", r"cardi|heart|coronary|\bacs\b|stemi|nstemi|myocardial infarct|angina|arrhythm|atrial fib|\bafib\b|\baf\b|flutter|tachycard|bradycard|syncope|valv|aortic|mitral|tricuspid|endocarditis|pericard|tamponade|hypertensi|blood pressure|\bbp\b|lipid|cholesterol|statin|anticoag|\bdoac|warfarin|pacemaker|\bicd\b|\becg\b|\bekg\b|echo|amyloid|\bhfref\b|\bhfpef\b|cardiomyopath|myocarditis|\bpad\b|peripheral arter|vascular|\btavr\b|\bpci\b|cath|shock|congenital|sudden cardiac|cardiac arrest|\bpots\b"),
 ("Respiratory", r"pulmon|lung|asthma|copd|pneumon|pleur|cough|dyspnea|dyspnoea|shortness of breath|bronch|interstitial|\bild\b|sarcoid|sleep apnea|\bosa\b|oxygen|ventilat|\bpe\b|pulmonary embol|hemoptysis|haemoptysis|cystic fibrosis|nodule|respiratory|spirometr|\bpft"),
 ("Gastroenterology & hepatology", r"\bgi\b|gastro|liver|hepat|cirrho|ascites|varice|pancrea|biliar|gallbladder|cholang|chole|bowel|colon|colitis|crohn|\bibd\b|\bibs\b|celiac|coeliac|diarrh|constipat|dyspepsia|\bgerd\b|reflux|esophag|oesophag|dysphag|peptic|ulcer|h\. ?pylori|bleed.*gi|gi bleed|jaundice|\bnafld\b|\bnash\b|\bmasld\b|steato|elevated lft|\blfts?\b|transaminase|bilirubin"),
 ("Nephrology, fluids & electrolytes", r"kidney|renal|nephr|\baki\b|\bckd\b|dialysis|glomerul|proteinuria|hematuria|haematuria|sodium|hyponat|hypernat|potassium|hyperkal|hypokal|calcium|hypercalc|hypocalc|magnesium|phosph|acid.?base|acidosis|alkalosis|electrolyte|fluid|diuretic|stone|nephrolith|\buti\b|urinary|creatinine"),
 ("Endocrinology & metabolism", r"endocrin|diabet|insulin|glucose|glyc|hypoglyc|\bdka\b|thyroid|hyperthyr|hypothyr|adrenal|cortisol|cushing|addison|pituitar|prolactin|testosterone|estrogen|hormone|osteopor|bone health|vitamin d|parathyroid|obes|weight|\bglp|semaglutide|tirzepatide|metabolic|lipodystroph|pheochromo|aldosteron|\bpcos\b|menopaus|gender.affirming|transgender"),
 ("Haematology & oncology", r"hemat|haemat|anemia|anaemia|iron|b12|folate|transfus|platelet|thrombocyt|bleeding|coagul|clot|\bvte\b|\bdvt\b|thrombo|hemoly|haemoly|sickle|thalass|leuk|lymphoma|myeloma|myelo|neutropen|cancer|oncol|tumou?r|malignan|chemo|immunotherap|checkpoint|metasta|screening|\bmgus\b|polycyth|\bttp\b|\bhit\b|\bhlh\b"),
 ("Infectious diseases", r"infect|sepsis|septic|antibiot|antimicrob|stewardship|\bhiv\b|aids|prep\b|tuberc|\btb\b|malaria|pneumon|cellulitis|osteomyel|endocarditis|mening|encephalit|covid|sars|influenza|\bflu\b|vaccin|immuniz|hepatitis [bc]|\bhbv\b|\bhcv\b|syphilis|\bsti\b|sexually transmitted|gonorr|chlamyd|fungal|candid|aspergill|crypto|lyme|tick|parasit|worm|travel|fever|c\.? diff|clostridi|staph|mrsa|strep|bacter|viral|virus|zoster|herpes|\bcmv\b|\bebv\b|mpox|monkeypox|measles|rabies|typhoid|cholera"),
 ("Rheumatology & musculoskeletal", r"rheumat|arthrit|lupus|\bsle\b|gout|pseudogout|vasculit|giant cell|polymyalgia|scleroderma|sclerosis, systemic|sjogren|sjögren|myositis|spondyl|psoriatic|joint|back pain|musculoskeletal|osteoarth|fibromyalg|tendon|shoulder|knee|hip pain|autoimmun|\bana\b|raynaud|sarcoid"),
 ("Neurology", r"neuro|stroke|\btia\b|seizure|epilep|headache|migraine|dementia|alzheimer|parkinson|tremor|movement disorder|multiple sclerosis|\bms\b|myasthen|neuropath|guillain|\bgbs\b|spinal cord|myelopath|vertigo|dizz|weakness|ataxia|delirium|encephalopath|coma|concussion|\bals\b|motor neuron|restless legs"),
 ("Psychiatry & substance use", r"psych|depress|anxiety|bipolar|schizo|psychos|suicid|ptsd|adhd|insomnia|sleep|alcohol|substance|opioid|addiction|buprenorph|methadone|cannabis|marijuana|tobacco|smoking|nicotine|vap|stimulant|cocaine|eating disorder|anorexia nervosa|burnout|wellness|well-being"),
 ("Dermatology", r"derm|\bskin|\brash|eczema|psoria|acne|urticaria|hives|melanoma|alopecia|hair|nail|wound|ulcer, pressure|pressure (ulcer|injur)|stevens|\bsjs\b|\bten\b|pruritus|itch|hidradenitis|rosacea"),
 ("Geriatrics", r"geriatr|older adult|elderly|\baging|\bageing|frailty|falls?\b|polypharm|deprescrib|nursing home|long.term care|cognitive impair|incontinen"),
 ("Women's & men's health", r"women|woman|pregnan|obstet|postpartum|preeclamps|contracept|menstru|menopaus|breast|ovar|cervical|pcos|men's health|\bmen\b|prostat|\bbph\b|erectile|testic|sexual health"),
 ("Emergency & critical care", r"\bicu\b|critical care|intensive care|emergen|resusc|\bcpr\b|cardiac arrest|shock|sepsis|anaphyla|toxicolog|poison|overdose|toxid|tox\b|ventilat|intubat|\bards\b|vasopress|hypotherm|heat stroke|rapid response|code status|\bdka\b|status epilepticus"),
 ("Ethics, communication & practice", r"ethic|consent|capacity|goals of care|code status|end.of.life|palliat|hospice|advance directive|serious illness|communicat|bias|equity|racism|disparit|social determinant|health policy|medical education|teaching|career|leadership|burnout|well.being|diagnostic error|reasoning|cognitive bias|feedback|mentor|interview|negotiat|billing|documentation|value.based|high.value|quality improvement|patient safety"),
 ("Clinical reasoning & cases", r"case|unknown|mystery|clinical reasoning|diagnostic schema|schema|illness script|\bvmr\b|morning report|clinical problem solv|differential|\bddx\b|walkthrough|puzzle"),
 ("Allergy & immunology", r"allerg|immunodefic|immunology|anaphyla|angioedema|mast cell|eosinoph|penicillin allergy|\bige\b|hypersensitiv"),
 ("Perioperative & hospital medicine", r"periop|pre.?op|post.?op|surgical|surgery|hospital medicine|hospitalist|inpatient|discharge|consult|syncope work|admission"),
 ("Nutrition & lifestyle", r"nutrition|diet|vitamin|supplement|exercise|physical activity|lifestyle|fasting|keto|vegan|malnutrition|obesity"),
]
TAG_RES = [(name, re.compile(rx, re.I)) for name, rx in TAGS]
ITUNES = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"


def fetch(url):
    # curl rather than urllib: python.org builds of Python on macOS often can't verify TLS certificates.
    return subprocess.run(["curl", "-sSfL", "--max-time", "60", "-A", "Mozilla/5.0 (FCP study app podcast index)", url],
                          check=True, capture_output=True).stdout


def strip_html(s):
    s = re.sub(r"<[^>]+>", " ", s or "")
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def tags_for(title, desc):
    # Tag from the title first; fall back to the first 400 characters of the show notes.
    tags = [n for n, rx in TAG_RES if rx.search(title)]
    return tags or [n for n, rx in TAG_RES if rx.search(desc[:400])][:3]


def channel_artwork(root):
    channel = root.find("channel")
    if channel is None:
        return ""
    image = channel.find(ITUNES + "image")
    url = (image.get("href") if image is not None else "") or channel.findtext("image/url") or ""
    return url.strip()


def parse_items(xml_bytes):
    root = ET.fromstring(xml_bytes)
    is_wordpress = "wordpress" in (root.findtext("channel/generator") or "").lower()
    out = []
    for it in root.iter("item"):
        title = strip_html(it.findtext("title"))
        if not title:
            continue
        enclosure = it.find("enclosure")
        audio = (enclosure.get("url") if enclosure is not None else "") or ""
        link = (it.findtext("link") or "").strip() or audio.strip()
        link = re.sub(r"[\s\u200b-\u200f\u2060\ufeff]+", "", link)  # stray spaces and invisible marks
        if not link.startswith("http"):
            continue  # the app needs a link to identify and play the episode
        desc = strip_html(it.findtext(ITUNES + "summary") or it.findtext("description") or "")
        try:
            date = parsedate_to_datetime(it.findtext("pubDate")).date().isoformat()
        except Exception:
            date = ""
        out.append((date, title, link, tags_for(title, desc)))
    return out, is_wordpress, channel_artwork(root)


def episodes(feed_url):
    """The feed's episodes, newest first, and the show's cover art URL."""
    items, paged, artwork = parse_items(fetch(feed_url))
    seen = {e[2] for e in items}
    page = 2
    while paged:
        sep = "&" if "?" in feed_url else "?"
        try:
            more, _, _ = parse_items(fetch(f"{feed_url}{sep}paged={page}"))
        except (subprocess.CalledProcessError, ET.ParseError):
            break
        new = [e for e in more if e[2] not in seen]
        if not new:
            break
        seen.update(e[2] for e in new)
        items += new
        page += 1
    # Feeds repeat episodes (reruns, re-posts): keep the first of each link, and of each date + title.
    unique, keys = [], set()
    for e in items:
        key2 = (e[0], e[1].lower())
        if e[2] in keys or key2 in keys:
            continue
        keys.update((e[2], key2))
        unique.append(e)
    unique.sort(key=lambda e: e[0], reverse=True)
    return unique, artwork


def md_escape(s):
    return s.replace("|", "\\|")


def section(name, feed_url, eps, artwork):
    lines = [f"## {name}", "", f"Feed: <{feed_url}>"]
    if artwork:
        lines.append(f"Artwork: <{artwork}>")
    lines += ["", "| Date | Episode | Tags |", "|---|---|---|"]
    for d, t, link, tags in eps:
        lines.append(f"| {d} | [{md_escape(t)}]({link}) | {', '.join(tags) if tags else '—'} |")
    return "\n".join(lines)


ROW = re.compile(r"^\|\s*(\d{4}-\d\d-\d\d|)\s*\|\s*\[")


def set_artwork(body, artwork):
    body = re.sub(r"(?m)^Artwork: .*\n", "", body)
    return re.sub(r"(?m)^(Feed: .*)$", lambda m: f"{m.group(1)}\nArtwork: <{artwork}>", body, count=1)


def update_artwork(sections, names):
    for name in names or list(sections):
        if name not in sections:
            sys.exit(f"{name}: no such show in {os.path.relpath(INDEX, ROOT)}")
        feed = re.search(r"(?m)^Feed: <([^>]+)>", sections[name])
        if not feed:
            print(f"{name}: no Feed line, skipped")
            continue
        try:
            artwork = channel_artwork(ET.fromstring(fetch(feed.group(1))))
        except (subprocess.CalledProcessError, ET.ParseError) as err:
            print(f"{name}: could not read {feed.group(1)} ({err}), skipped")
            continue
        if not artwork:
            print(f"{name}: the feed has no cover art, skipped")
            continue
        sections[name] = set_artwork(sections[name], artwork)
        print(f"{name}: {artwork}")


def main(specs):
    text = open(INDEX, encoding="utf-8").read()
    head, *rest = re.split(r"(?m)^(?=## )", text)
    sections = {s.split("\n", 1)[0][3:].strip(): s.rstrip("\n") for s in rest}

    if specs[0] == "--artwork":
        update_artwork(sections, specs[1:])
        specs = []
    for spec in specs:
        name, url = spec.split("=", 1)
        eps, artwork = episodes(url)
        if not eps:
            sys.exit(f"{name}: no episodes found in {url}")
        sections[name] = section(name, url, eps, artwork)  # replaces in place, or appends
        print(f"{name}: {len(eps)} episodes, {eps[-1][0]} – {eps[0][0]}")

    summary = ["| Podcast | Episodes | Date range |", "|---|---|---|"]
    for name, body in sections.items():
        dates = sorted(m.group(1) for m in map(ROW.match, body.split("\n")) if m and m.group(1))
        count = sum(1 for line in body.split("\n") if ROW.match(line))
        summary.append(f"| {name} | {count} | {dates[0] if dates else ''} – {dates[-1] if dates else ''} |")
    head = re.sub(r"(?ms)^\| Podcast \| Episodes \| Date range \|\n.*?\n\n", "\n".join(summary) + "\n\n", head)
    head = re.sub(r"(?m)^Retrieved: .*$", f"Retrieved: {datetime.date.today().isoformat()}", head)

    out = head.rstrip("\n") + "\n\n" + "\n\n".join(sections.values()) + "\n"
    open(INDEX, "w", encoding="utf-8").write(out)
    print("wrote", os.path.relpath(INDEX, ROOT))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
