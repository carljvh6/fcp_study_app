"use client";

import { onSnapshot, setDoc, type Unsubscribe } from "firebase/firestore";
import { currentUid, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { watchSharedLists } from "@/lib/life/shared";
import type { ListKey } from "@/lib/shownList";
import { watchPatients } from "@/lib/ward/client";
import { watchFirms, type Firm } from "@/lib/ward/firms";
import { patientName, type Patient } from "@/lib/ward/types";

/**
 * Notifications: being added to a Life Admin group or a firm, and work others add to your firms.
 * They aren't stored: they follow from the groups, firms and open work themselves, so one goes when
 * its work is done or you leave. Only which ones you've seen is saved: users/{uid}/notifications/seen.
 */
export type Notice = {
  id: string;
  text: string;
  detail: string | null;
  /** ISO time, where it's known. */
  at: string | null;
  /** The list it's about, to open. */
  opens: { key: ListKey; list: string };
};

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

/** What there is to notify you of, new and seen, latest first. Null while loading. */
export function useNotices({ ward, life }: { ward: boolean; life: boolean }) {
  return useLive<{ notices: Notice[]; seen: string[] }>(
    (next) => {
      const uid = currentUid();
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
            groups = lists.flatMap(({ list }) =>
              list.owner === uid
                ? []
                : [
                    {
                      id: `life:${list.id}`,
                      text: list.name ? `${list.ownerName} added you to ${list.name}` : `${list.ownerName} shared a list with you`,
                      detail: "Life Admin",
                      at: null,
                      opens: { key: "life-shown", list: list.name ? list.id : "all" },
                    },
                  ],
            );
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
