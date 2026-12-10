import type { GroupKind, ItemBlock, Topic, TopicGroup } from "./types";

const SMALL_WORDS = new Set(["of", "the", "and", "in", "to", "for", "a", "an", "including", "or"]);

/** "DISORDERS OF THE SKIN" -> "Disorders of the Skin" */
export function toTitleCase(heading: string): string {
  return heading
    .toLowerCase()
    .split(/\s+/)
    .map((word, i) =>
      i > 0 && SMALL_WORDS.has(word.replace(/[^a-z]/g, ""))
        ? word
        : word.replace(/^([^a-z]*)([a-z])/, (_, pre: string, c: string) => pre + c.toUpperCase()),
    )
    .join(" ");
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function groupKind(label: string): GroupKind {
  const l = label.toLowerCase();
  if (l.startsWith("must know")) return "must-know";
  if (l.startsWith("must recognise")) return "must-recognise";
  if (l.startsWith("diagnostic or therapeutic procedures")) return "procedures";
  if (l.startsWith("interpretation")) return "interpretation";
  return "other";
}

const CANONICAL_GROUP_LABELS: Record<GroupKind, string | undefined> = {
  presentations: "Presentations",
  "must-know": "Must know",
  "must-recognise": "Must recognise",
  procedures: "Diagnostic or therapeutic procedures",
  interpretation: "Interpretation of diagnostic test results",
  other: undefined,
};

/** Tidy the italic sub-headings, which vary slightly in punctuation across sections. */
function blockLabel(raw: string): string {
  const l = raw.replace(/\.$/, "").trim().toLowerCase();
  if (l.includes("observed")) return "Have observed, where possible";
  if (l.includes("under supervision")) return "Have performed under supervision";
  if (l.includes("independently")) return "Can perform independently";
  return raw.replace(/\.$/, "").trim();
}

/**
 * Parse the topic lists of the Part II core syllabus from docs/fcp-part-2-syllabus.md.
 *
 * Topics are the `####` headings under "### CORE SYLLABUS FOR PART II", up to the next `###` heading.
 * Inside a topic, `**bold**` lines start a group, `*italic*` lines start a sub-list,
 * and `- ` bullets (with two-space nested bullets) are the items.
 */
export function parsePart2Topics(markdown: string): Topic[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => /^###\s+CORE SYLLABUS FOR PART II/i.test(l));
  if (start === -1) throw new Error("Part II syllabus: could not find the core syllabus heading");

  const topics: Topic[] = [];
  let topic: Topic | undefined;
  let group: TopicGroup | undefined;
  let block: ItemBlock | undefined;

  const ensureGroup = (): TopicGroup => {
    if (!group) {
      // Sections such as "Cardinal manifestations" list items without a bold heading.
      const kind: GroupKind = topic!.slug === "cardinal-manifestations-of-illness" ? "presentations" : "other";
      group = { kind, label: CANONICAL_GROUP_LABELS[kind] ?? "Topics", notes: [], blocks: [] };
      topic!.groups.push(group);
    }
    return group;
  };
  const ensureBlock = (): ItemBlock => {
    if (!block) {
      block = { items: [] };
      ensureGroup().blocks.push(block);
    }
    return block;
  };

  for (const line of lines.slice(start + 1)) {
    if (/^#{1,3}\s/.test(line)) break; // end of the core syllabus

    const h4 = line.match(/^####\s+(.+?)\s*$/);
    if (h4) {
      const title = toTitleCase(h4[1]);
      topic = { slug: slugify(title), title, sourceTitle: h4[1], notes: [], groups: [] };
      topics.push(topic);
      group = undefined;
      block = undefined;
      continue;
    }
    if (!topic) continue; // preamble before the first topic

    const trimmed = line.trim();
    if (trimmed === "" || trimmed === "---" || /^_\(none listed\)_$/.test(trimmed)) continue;

    const bold = trimmed.match(/^\*\*(.+?)\*\*$/);
    if (bold) {
      const kind = groupKind(bold[1]);
      group = { kind, label: CANONICAL_GROUP_LABELS[kind] ?? bold[1], notes: [], blocks: [] };
      topic.groups.push(group);
      block = undefined;
      continue;
    }

    const italic = trimmed.match(/^\*([^*].*?)\*$/);
    if (italic) {
      block = { label: blockLabel(italic[1]), items: [] };
      ensureGroup().blocks.push(block);
      continue;
    }

    const nested = line.match(/^\s{2,}[-*]\s+(.+)$/);
    if (nested) {
      const items = ensureBlock().items;
      const parent = items[items.length - 1];
      if (parent) parent.children.push(nested[1].trim());
      else items.push({ text: nested[1].trim(), children: [] });
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      ensureBlock().items.push({ text: bullet[1].trim(), children: [] });
      continue;
    }

    if (group) group.notes.push(trimmed);
    else topic.notes.push(trimmed);
  }

  if (topics.length === 0) throw new Error("Part II syllabus: no topics found under the core syllabus heading");

  // Drop sub-lists that the syllabus marks as "(none listed)".
  for (const t of topics) {
    for (const g of t.groups) g.blocks = g.blocks.filter((b) => b.items.length > 0);
  }
  return topics;
}

export function countItems(group: TopicGroup): number {
  return group.blocks.reduce((n, b) => n + b.items.length, 0);
}
