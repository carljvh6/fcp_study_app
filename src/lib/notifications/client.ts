"use client";

import { onSnapshot, setDoc, type Unsubscribe } from "firebase/firestore";
import { currentUid, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { watchSharedLists, type SharedRows } from "@/lib/life/shared";
import { watchPatients } from "@/lib/ward/client";
import { watchFirms, type Firm } from "@/lib/ward/firms";
import { FOLLOW_UPS, markedDone, patientName, type DoneRecord, type Patient } from "@/lib/ward/types";
import { changesSince, groupNotices, opensGroup, type Notice } from "./describe";

/**
 * Notifications: being added to a Life Admin group or a firm, and what others add to them, tick off in a firm, or change in a group.
 * They aren't stored: they follow from the groups, firms and open work themselves, so one goes when
 * what it's about is done or you leave. Only which ones you've seen is saved: users/{uid}/notifications/seen.
 */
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
  const since = [membership?.since ?? "", changesSince()].sort().at(-1)!;
  const done = patients.flatMap((p) => {
    const about = (record: DoneRecord, key: string, what: string): Notice[] => {
      const marked = markedDone(record);
      if (!marked || marked.uid === currentUid() || marked.at < since || marked.at < (p.movedAt ?? "")) return [];
      const by = marked.by ?? "Someone";
      const other = record.doneBy && record.doneBy !== marked.by ? `, done by ${record.doneBy}` : "";
      return [
        {
          id: `done:${key}:${marked.at}`,
          text: `${by} ticked off ${what}${other}`,
          detail: `${patientName(p)}, ${p.ward} (${name})`,
          at: marked.at,
          opens,
          fold: { key: `done:${p.id}:${marked.uid}`, what: `${what}${other}`, into: `${by} ticked off # things` },
        },
      ];
    };
    const followUp = p.left?.followUp;
    return [
      ...p.work.flatMap((w) => about(w, w.id, w.text)),
      ...(followUp ? about(followUp, `${p.id}:follow-up`, FOLLOW_UPS.find((f) => f.kind === followUp.kind)?.label ?? "the follow-up") : []),
    ];
  });
  const all = [...work, ...done];
  if (mine) return all;
  return [{ id: `firm:${id}:${membership?.since}`, text: `You're now in ${name}`, detail: "Ward Management", at: null, opens }, ...all];
};

/** What others did in a group, after the notice that you were added to it. */
function ofGroup(shared: SharedRows): Notice[] {
  const uid = currentUid();
  const { list } = shared;
  const all = groupNotices(shared, uid);
  if (list.owner === uid) return all;
  const text = list.name ? `${list.ownerName} added you to ${list.name}` : `${list.ownerName} shared a list with you`;
  return [{ id: `life:${list.id}`, text, detail: "Life Admin", at: null, opens: opensGroup(list), covers: all.map((i) => i.id) }, ...all];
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
            groups = lists.filter(({ list }) => !list.archived).flatMap(ofGroup);
            publish();
          }),
        );
      }
      if (ward) {
        stops.push(
          watchFirms((all) => {
            firms = all.filter((f) => f.membership?.status === "active" && !f.archived);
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
                  patients.set(id, list.filter((p) => !p.deleted));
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
