"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionResult } from "@/lib/priorities/types";
import { usePriorityTopics } from "@/lib/priorities/client";
import { reviewKey } from "@/lib/priorities/types";
import type { GroupKind, Topic, TopicGroup } from "@/lib/syllabus/types";
import { AddToReviewList } from "./AddToReviewList";
import { TopicResourcesDialog, type SelectedEntry } from "./TopicResourcesDialog";

const GROUP_STYLES: Record<GroupKind, string> = {
  presentations: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  "must-know": "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  "must-recognise": "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  procedures: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  interpretation: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  other: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

function matches(text: string, query: string) {
  return text.toLowerCase().includes(query);
}

/** Keep only the items (and topics) that match the search. A topic title match keeps the whole topic. */
function filterTopics(topics: Topic[], query: string): Topic[] {
  if (!query) return topics;
  return topics.flatMap((topic) => {
    if (matches(topic.title, query)) return [topic];
    const groups = topic.groups.flatMap((group): TopicGroup[] => {
      const blocks = group.blocks
        .map((block) => ({
          ...block,
          items: block.items.filter(
            (item) => matches(item.text, query) || item.children.some((c) => matches(c, query)),
          ),
        }))
        .filter((block) => block.items.length > 0);
      return blocks.length ? [{ ...group, blocks }] : [];
    });
    return groups.length ? [{ ...topic, groups }] : [];
  });
}

function countConditions(topic: Topic, kind: GroupKind) {
  return topic.groups
    .filter((g) => g.kind === kind)
    .reduce((n, g) => n + g.blocks.reduce((m, b) => m + b.items.length, 0), 0);
}

type ReviewProps = {
  /** reviewKey()s of the syllabus entries already on the review list. */
  inList: Set<string>;
  onResult: (result: ActionResult) => void;
  /** Open the resources box for a syllabus entry. */
  onSelect: (entry: SelectedEntry) => void;
};

export function TopicsBrowser({ topics }: { topics: Topic[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ActionResult | null>(null);
  // Marks the entries already on your review list, live from Firestore.
  const { data: reviewList } = usePriorityTopics();
  const inListSet = useMemo(
    () => new Set((reviewList ?? []).map((i) => reviewKey(i.title, i.syllabusTopic))),
    [reviewList],
  );
  // Each click opens a fresh box (a new id), so a late close event from the previous box
  // can't close the new one.
  const [selected, setSelected] = useState<(SelectedEntry & { id: number }) | null>(null);
  const nextId = useRef(0);
  const onSelect = (entry: SelectedEntry) => setSelected({ ...entry, id: ++nextId.current });
  const review: ReviewProps = { inList: inListSet, onResult: setStatus, onSelect };

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const q = query.trim().toLowerCase();
  const visible = useMemo(() => filterTopics(topics, q), [topics, q]);

  const toggle = (slug: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  const allOpen = visible.length > 0 && visible.every((t) => open.has(t.slug));

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <aside className="hidden lg:block">
        <div className="sticky top-28">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
            {topics.length} topics
          </h2>
          <ul className="space-y-0.5 text-sm">
            {topics.map((t) => (
              <li key={t.slug}>
                <a
                  href={`#${t.slug}`}
                  onClick={() => setOpen((prev) => new Set(prev).add(t.slug))}
                  className="block rounded px-2 py-1 text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  {t.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search topics and conditions, e.g. malaria"
            aria-label="Search topics and conditions"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={() => setOpen(allOpen ? new Set() : new Set(visible.map((t) => t.slug)))}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>

        {visible.length === 0 && (
          <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            Nothing in the Part II syllabus matches “{query.trim()}”.
          </p>
        )}

        {visible.map((topic) => (
          <TopicCard
            key={topic.slug}
            topic={topic}
            review={review}
            expanded={q !== "" || open.has(topic.slug)}
            onToggle={() => toggle(topic.slug)}
          />
        ))}
      </section>

      {selected && (
        <TopicResourcesDialog
          key={selected.id}
          entry={{ ...selected, inList: inListSet.has(reviewKey(selected.name, selected.syllabusTopic)) }}
          onClose={() => setSelected((s) => (s?.id === selected.id ? null : s))}
          onResult={setStatus}
        />
      )}

      {status && (
        <div
          role="status"
          className={`fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-md px-4 py-2 text-sm text-white shadow-lg ${
            status.ok ? "bg-zinc-900 dark:bg-zinc-700" : "bg-rose-600"
          }`}
        >
          {status.ok ? status.message : status.error}{" "}
          {status.ok && (
            <a href="/priorities" className="ml-2 font-medium text-teal-300 hover:underline">
              View list
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function TopicCard({
  topic,
  review,
  expanded,
  onToggle,
}: {
  topic: Topic;
  review: ReviewProps;
  expanded: boolean;
  onToggle: () => void;
}) {
  const mustKnow = countConditions(topic, "must-know");
  const mustRecognise = countConditions(topic, "must-recognise");
  const presentations = countConditions(topic, "presentations");

  return (
    <article
      id={topic.slug}
      className="scroll-mt-28 rounded-lg border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex w-full items-center gap-3 px-4 py-3 text-left"
        >
          <span
            aria-hidden
            className={`text-zinc-400 transition-transform ${expanded ? "rotate-90" : ""}`}
          >
            ▶
          </span>
          <span className="flex-1 font-medium">{topic.title}</span>
          <span className="hidden gap-1.5 text-xs sm:flex">
            {presentations > 0 && (
              <span className={`rounded-full px-2 py-0.5 ${GROUP_STYLES.presentations}`}>
                {presentations} presentations
              </span>
            )}
            {mustKnow > 0 && (
              <span className={`rounded-full px-2 py-0.5 ${GROUP_STYLES["must-know"]}`}>
                {mustKnow} must know
              </span>
            )}
            {mustRecognise > 0 && (
              <span className={`rounded-full px-2 py-0.5 ${GROUP_STYLES["must-recognise"]}`}>
                {mustRecognise} must recognise
              </span>
            )}
          </span>
        </button>
      </h2>

      {expanded && (
        <div className="space-y-5 border-t border-zinc-200 px-4 py-4 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">
            Click any condition to see its textbook chapters and podcast episodes, or to add it to
            your review list. Or{" "}
            <AddToReviewList
              title={topic.title}
              syllabusTopic={topic.slug}
              inList={review.inList.has(reviewKey(topic.title, topic.slug))}
              onResult={review.onResult}
              className="font-medium text-zinc-700 dark:text-zinc-300"
            >
              add this whole topic
            </AddToReviewList>
            .
          </p>
          {topic.notes.map((note) => (
            <p key={note} className="text-sm italic text-zinc-600 dark:text-zinc-400">
              {note}
            </p>
          ))}
          {topic.groups.map((group) => (
            <GroupSection key={group.label} group={group} topic={topic} review={review} />
          ))}
        </div>
      )}
    </article>
  );
}

function GroupSection({
  group,
  topic,
  review,
}: {
  group: TopicGroup;
  topic: Topic;
  review: ReviewProps;
}) {
  return (
    <div>
      <h3 className="mb-2">
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${GROUP_STYLES[group.kind]}`}>
          {group.label}
        </span>
      </h3>
      {group.notes.map((note) => (
        <p key={note} className="mb-2 text-sm italic text-zinc-600 dark:text-zinc-400">
          {note}
        </p>
      ))}
      <div className="space-y-3">
        {group.blocks.map((block, i) => (
          <div key={block.label ?? i}>
            {block.label && (
              <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">
                {block.label}
              </h4>
            )}
            <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
              {block.items.map((item) => (
                <li key={item.text} className="flex gap-2">
                  <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-zinc-400" />
                  <span>
                    <button
                      type="button"
                      onClick={() =>
                        review.onSelect({
                          name: item.text,
                          section: topic.sourceTitle,
                          kind: group.kind,
                          syllabusTopic: topic.slug,
                          inList: review.inList.has(reviewKey(item.text, topic.slug)),
                        })
                      }
                      title="Show textbook chapters and podcasts"
                      className={`rounded text-left underline-offset-2 hover:text-teal-700 hover:underline dark:hover:text-teal-300 ${
                        review.inList.has(reviewKey(item.text, topic.slug)) ? "text-teal-700 dark:text-teal-300" : ""
                      }`}
                    >
                      {item.text}
                      {review.inList.has(reviewKey(item.text, topic.slug)) && (
                        <span aria-label="on review list" className="ml-1 text-xs">
                          ✓
                        </span>
                      )}
                    </button>
                    {item.children.length > 0 && (
                      <span className="block text-xs text-zinc-500">
                        {item.children.join(" · ")}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
