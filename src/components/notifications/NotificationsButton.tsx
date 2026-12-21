"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useModules } from "@/components/auth/AuthGate";
import { Modal } from "@/components/Modal";
import { CountBadge } from "@/components/TabNav";
import { markSeen, useNotices } from "@/lib/notifications/client";
import { modules } from "@/lib/nav";
import { showList } from "@/lib/shownList";

const time = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** In the header, for people with Ward Management or Life Admin: who added them, and new work in their firms. */
export function NotificationsButton() {
  const { ward, life } = useModules();
  return ward || life ? <Button ward={ward} life={life} /> : null;
}

function Button({ ward, life }: { ward: boolean; life: boolean }) {
  const { data } = useNotices({ ward, life });
  const router = useRouter();
  /** While it's open: the ones you had seen before, so the new ones stay marked. */
  const [before, setBefore] = useState<string[] | null>(null);
  const notices = data?.notices ?? [];
  const seen = data?.seen ?? [];
  const fresh = notices.filter((n) => !seen.includes(n.id)).length;

  const close = () => {
    // Again: some may have come in while it was open.
    markSeen(notices, seen);
    setBefore(null);
  };

  return (
    <>
      <button
        type="button"
        disabled={!data}
        onClick={() => {
          setBefore(seen);
          markSeen(notices, seen);
        }}
        aria-label={fresh ? `Notifications, ${fresh} new` : "Notifications"}
        title="Notifications"
        className="flex items-center rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <span aria-hidden>🔔</span>
        <span className="ml-1 hidden lg:inline">Notifications</span>
        <CountBadge count={fresh} label="new" tone="amber" />
      </button>
      {before && (
        <Modal title="Notifications" onClose={close}>
          {notices.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing yet. You&apos;ll see it here when someone adds you to a Life Admin group, accepts you into a firm or adds ward work in your firm.</p>
          ) : (
            <ul className="-mx-2 max-h-[60vh] overflow-y-auto text-sm">
              {/* New ones first; otherwise as they come, latest first. */}
              {[...notices.filter((n) => !before.includes(n.id)), ...notices.filter((n) => before.includes(n.id))].map((n) => {
                const isNew = !before.includes(n.id);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        showList(n.opens.key, n.opens.list);
                        router.push(modules.find((m) => m.module === (n.opens.key === "ward-list" ? "ward" : "life"))!.href);
                        close();
                      }}
                      className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <span className="min-w-0 flex-1 break-words">
                        <span className={isNew ? "font-semibold" : ""}>{n.text}</span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          {n.detail}
                          {n.at && ` · ${time(n.at)}`}
                        </span>
                      </span>
                      {isNew && <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-semibold text-white">New</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}
