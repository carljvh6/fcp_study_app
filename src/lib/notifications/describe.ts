import type { Changed } from "@/lib/life/items";
import type { SharedList, SharedRows } from "@/lib/life/shared";
import type { ListKey } from "@/lib/shownList";

/** What a notification says, for the list in the app (client.ts) and for a push (src/lib/push/server.ts). */
export type Notice = {
  id: string;
  text: string;
  detail: string | null;
  /** ISO time, where it's known. */
  at: string | null;
  /** The list it's about, to open. */
  opens: { key: ListKey; list: string };
  /** What gets no notification of its own while this one is new: what was in a group you're added to, changes someone makes to what they just added. */
  covers?: string[];
  /** Things one person added to the same list, shown as one. */
  fold?: { key: string; what: string; into: string };
};

/** One line in the list, for one or more notices. */
export type NoticeLine = Notice & { isNew: boolean; /** What they're about, where it's more than one. */ names?: string };

/** Changes from longer ago aren't shown: unlike what was added, they don't go once they're done. */
const CHANGES_DAYS = 14;
export const changesSince = () => new Date(Date.now() - CHANGES_DAYS * 24 * 60 * 60 * 1000).toISOString();

/** "#" is what it's about. */
const CHANGE_TEXT: Record<Changed["what"], string> = {
  text: "renamed #",
  date: "changed the date or time of #",
  picture: "changed the picture of #",
  done: "ticked off #",
  undone: "unticked #",
  permanent: "made # permanent",
  temporary: "made # no longer permanent",
  moved: "moved #",
};

/** Where in Life Admin a shared list is. */
export const opensGroup = (list: SharedList) => ({ key: "life-shown" as const, list: list.name ? list.id : "all" });

/** What others than `uid` added to a group (open ones only) and changed in it. */
export function groupNotices({ list, rows }: SharedRows, uid: string): Notice[] {
  const opens = opensGroup(list);
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Deleted, or in something that is.
  const isGone = (id: string | null): boolean => {
    const row = id ? byId.get(id) : undefined;
    return !!row && (!!row.deleted || isGone(row.parentId));
  };
  const isDone = (id: string | null): boolean => {
    const row = id ? byId.get(id) : undefined;
    return !!row && (!!row.doneAt || isDone(row.parentId));
  };
  const since = changesSince();
  const detail = list.name ?? "Life Admin";
  const changes = new Map<string, Notice>();
  for (const { id, text, parentId, changed } of rows) {
    if (!changed || changed.uid === uid || changed.at < since || isGone(id)) continue;
    const parent = byId.get(parentId ?? "");
    const say = (what: string) => `${changed.by} ${CHANGE_TEXT[changed.what].replace("#", () => what)}`;
    const into = parent ? ` ${changed.what === "moved" ? "to" : "in"} ${parent.text}` : "";
    const from = changed.from ?? (changed.what === "moved" ? "another list" : "an item");
    const about = changed.what === "text" ? `${from} to ${text}` : changed.what === "moved" ? `${text} from ${from}` : text;
    changes.set(id, {
      id: `change:${id}:${changed.at}`,
      text: `${say(about)}${into}`,
      detail,
      at: changed.at,
      opens,
      fold: parent && { key: `${parent.id}:${changed.uid}:${changed.what}`, what: text, into: `${say("# items")}${into}` },
    });
  }
  const items = rows.flatMap((r): Notice[] => {
    if (!r.added || r.added.uid === uid || isDone(r.id) || isGone(r.id)) return [];
    const parent = byId.get(r.parentId ?? "");
    const change = changes.get(r.id);
    return [
      {
        id: `item:${r.id}:${r.added.at}`,
        text: `${r.added.by} added ${r.text}${parent ? ` to ${parent.text}` : ""}`,
        detail,
        at: r.added.at,
        opens,
        covers: change && r.changed?.uid === r.added.uid ? [change.id] : [],
        fold: parent && { key: `${parent.id}:${r.added.uid}`, what: r.text, into: `${r.added.by} added # items to ${parent.text}` },
      },
    ];
  });
  return [...items, ...changes.values()];
}

/** The lines to show, new ones first. A shopping list someone fills in is one line, not one per item. */
export function toLines(notices: Notice[], seen: string[]): NoticeLine[] {
  const known = new Set(seen);
  const covered = new Set(notices.flatMap((n) => (known.has(n.id) ? [] : (n.covers ?? []))));
  const folded = new Map<string, Notice[]>();
  for (const n of notices) {
    if (covered.has(n.id)) continue;
    const key = n.fold ? `${n.fold.key}:${known.has(n.id)}` : n.id;
    folded.set(key, [...(folded.get(key) ?? []), n]);
  }
  const lines = [...folded.values()].map((all): NoticeLine => {
    const [n] = all;
    const line = { ...n, isNew: !known.has(n.id) };
    if (all.length === 1 || !n.fold) return line;
    const names = all.map((i) => i.fold?.what).join(", ");
    return { ...line, text: n.fold.into.replace("#", () => String(all.length)), detail: `${names} (${n.detail})`, names };
  });
  return [...lines.filter((l) => l.isNew), ...lines.filter((l) => !l.isNew)];
}
