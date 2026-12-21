"use client";

import { onSnapshot, setDoc, type Unsubscribe } from "firebase/firestore";
import { currentUid, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import type { Changed } from "@/lib/life/items";
import { watchSharedLists, type SharedRows } from "@/lib/life/shared";
import type { ListKey } from "@/lib/shownList";
import { watchPatients } from "@/lib/ward/client";
import { watchFirms, type Firm } from "@/lib/ward/firms";
import { patientName, type Patient } from "@/lib/ward/types";

/**
 * Notifications: being added to a Life Admin group or a firm, and what others add to them, or change in a group.
 * They aren't stored: they follow from the groups, firms and open work themselves, so one goes when
 * what it's about is done or you leave. Only which ones you've seen is saved: users/{uid}/notifications/seen.
 */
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
export type NoticeLine = Notice & { isNew: boolean };

/** Seen ones to remember; the oldest go first. */
const MAX_SEEN = 2000;
const seenDoc = () => userDoc("notifications", "seen");

const ofFirm = ({ id, name, membership, mine }: Firm, patients: Patient[]): Notice[] => {
  const opens = { key: "ward-list" as const, list: id };
  const work = patients.flatMap((p) =>
    p.work.flatMap((w): Notice[] => {
      // Not your own, nor what was there before you asked to join.
      if (w.doneAt || !w.added || w.added.uid === currentUid() || w.added.at < (membership?.since ?? "")) return [];
      return [{ id: `work:${w.id}`, text: `${w.added.by} added ${w.text}`, detail: `${patientName(p)}, ${p.ward} (${name})`, at: w.added.at, opens }];
    }),
  );
  if (mine) return work;
  return [{ id: `firm:${id}:${membership?.since}`, text: `You're now in ${name}`, detail: "Ward Management", at: null, opens }, ...work];
};

/** Changes from longer ago aren't shown: unlike what was added, they don't go once they're done. */
const CHANGES_DAYS = 14;

/** "#" is what it's about. */
const CHANGE_TEXT: Record<Changed["what"], string> = {
  text: "renamed #",
  date: "changed the date of #",
  picture: "changed the picture of #",
  done: "ticked off #",
  undone: "unticked #",
  permanent: "made # permanent",
  temporary: "made # no longer permanent",
  moved: "moved #",
};

/** What others added to a group (open ones only) and changed in it, after the notice that you were added to it. */
function ofGroup({ list, rows }: SharedRows): Notice[] {
  const uid = currentUid();
  const opens = { key: "life-shown" as const, list: list.name ? list.id : "all" };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const isDone = (id: string | null): boolean => {
    const row = id ? byId.get(id) : undefined;
    return !!row && (!!row.doneAt || isDone(row.parentId));
  };
  const since = new Date(Date.now() - CHANGES_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const detail = list.name ?? "Life Admin";
  const changes = new Map<string, Notice>();
  for (const { id, text, parentId, changed } of rows) {
    if (!changed || changed.uid === uid || changed.at < since) continue;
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
    if (!r.added || r.added.uid === uid || isDone(r.id)) return [];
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
  const all = [...items, ...changes.values()];
  if (list.owner === uid) return all;
  const text = list.name ? `${list.ownerName} added you to ${list.name}` : `${list.ownerName} shared a list with you`;
  return [{ id: `life:${list.id}`, text, detail: "Life Admin", at: null, opens, covers: all.map((i) => i.id) }, ...all];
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
    return { ...line, text: n.fold.into.replace("#", () => String(all.length)), detail: `${all.map((i) => i.fold?.what).join(", ")} (${n.detail})` };
  });
  return [...lines.filter((l) => l.isNew), ...lines.filter((l) => !l.isNew)];
}

/** What there is to notify you of, new and seen, latest first. Null while loading. */
export function useNotices({ ward, life }: { ward: boolean; life: boolean }) {
  return useLive<{ notices: Notice[]; seen: string[] }>(
    (next) => {
      let seen: string[] | null = null;
      let groups: Notice[] = [];
      let firms: Firm[] = [];
      const patients = new Map<string, Patient[]>();
      const listeners = new Map<string, Unsubscribe>();
      const publish = () => {
        if (!seen) return;
        const notices = [...firms.flatMap((f) => ofFirm(f, patients.get(f.id) ?? [])), ...groups];
        next({ notices: notices.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")), seen });
      };
      const quietly = (err: unknown) => console.warn("Firestore: couldn't read for the notifications:", err);

      const stops = [
        onSnapshot(
          seenDoc(),
          (snap) => {
            seen = (snap.data()?.ids as string[] | undefined) ?? [];
            publish();
          },
          (err) => {
            quietly(err);
            seen = [];
            publish();
          },
        ),
      ];
      if (life) {
        stops.push(
          watchSharedLists((lists) => {
            groups = lists.flatMap(ofGroup);
            publish();
          }),
        );
      }
      if (ward) {
        stops.push(
          watchFirms((all) => {
            firms = all.filter((f) => f.membership?.status === "active");
            for (const [id, stop] of listeners) {
              if (firms.some((f) => f.id === id)) continue;
              stop();
              listeners.delete(id);
              patients.delete(id);
            }
            for (const { id } of firms) {
              if (listeners.has(id)) continue;
              const stop = watchPatients(
                id,
                (list) => {
                  patients.set(id, list);
                  publish();
                },
                (err) => {
                  // Taken out of the firm just now.
                  quietly(err);
                  listeners.delete(id);
                  patients.delete(id);
                },
              );
              listeners.set(id, stop);
            }
            publish();
          }, quietly),
        );
      }
      return () => {
        stops.forEach((stop) => stop());
        listeners.forEach((stop) => stop());
      };
    },
    [ward, life],
  );
}

export function markSeen(notices: Notice[], seen: string[]) {
  const now = notices.map((n) => n.id);
  if (now.every((id) => seen.includes(id))) return;
  const ids = [...seen.filter((id) => !now.includes(id)), ...now].slice(-MAX_SEEN);
  setDoc(seenDoc(), { ids }).catch((err: unknown) => console.warn("Firestore: couldn't save the seen notifications:", err));
}
