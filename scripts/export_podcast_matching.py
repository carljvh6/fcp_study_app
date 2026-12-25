#!/usr/bin/env python3
"""Export how podcast episodes are tagged and matched to topics, to src/data/podcast-matching.json.

The Podcasts tab's Refresh button finds episodes newer than docs/podcast_topics.md on the server
(src/lib/podcasts/refresh.ts). This file lets it give them the same system tags (TAGS in
build_podcast_index.py) and topic links (terms_for etc. in build_resources_db.py) as the index.

scripts/build_resources_db.py runs this after every build. To run it on its own:
Usage: python3 scripts/export_podcast_matching.py
"""
import json, os

import build_podcast_index
import build_resources_db as rdb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOPICS = os.path.join(ROOT, "src", "data", "reference", "topics.json")
OUT = os.path.join(ROOT, "src", "data", "podcast-matching.json")


def export():
    with open(TOPICS, encoding="utf-8") as f:
        topics = json.load(f)
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    tags = [line({"tag": name, "pattern": rx}) for name, rx in build_podcast_index.TAGS]
    entries = []
    for t in topics:
        entry = {"topicId": t["id"], "terms": rdb.terms_for(t["name"])}
        exclude = [rdb.norm(x) for x in rdb.EXCLUDE_IN_TITLE.get(t["name"].strip().lower(), [])]
        if exclude:
            entry["exclude"] = exclude
        entries.append(line(entry))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write('{\n"tags":[\n' + ",\n".join(tags) + '\n],\n"acronyms":' + line(sorted(rdb.WORD_ACRONYMS))
                + ',\n"topics":[\n' + ",\n".join(entries) + "\n]\n}\n")
    print(f"wrote {os.path.relpath(OUT, ROOT)}: {len(entries)} topics, {os.path.getsize(OUT):,} bytes")


if __name__ == "__main__":
    export()
