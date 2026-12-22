"use client";

import { useEffect, useState } from "react";
import { useModules } from "@/components/auth/AuthGate";
import { ErrorText, useRun } from "@/components/life/SharedWith";
import { choosePush, pushStatus, testPush, turnOffPush, turnOnPush, whyNoPush } from "@/lib/push/client";
import type { PushChoice, PushStatus } from "@/lib/push/types";

const card = "rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const button = "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const muted = "text-sm text-zinc-600 dark:text-zinc-400";

const CHOICES: { choice: PushChoice; module?: "ward" | "life"; label: string }[] = [
  { choice: "added", label: "Someone adds me to a group or firm" },
  { choice: "items", module: "life", label: "Life Admin: something is added in my groups" },
  { choice: "changes", module: "life", label: "Life Admin: something is changed or ticked off in my groups" },
  { choice: "work", module: "ward", label: "Ward Management: work is added in my firms" },
  { choice: "workDone", module: "ward", label: "Ward Management: work is ticked off in my firms" },
];

/** Settings → Notifications: pushes on this device, and which ones, for all your devices. */
export function PushPanel() {
  const modules = useModules();
  if (!modules.ward && !modules.life) return <p className={muted}>Notifications are about Ward Management and Life Admin, which this account doesn&apos;t have.</p>;
  return <Panel ward={modules.ward} life={modules.life} />;
}

function Panel(modules: { ward: boolean; life: boolean }) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tested, setTested] = useState(false);
  const { busy, error, run } = useRun();
  useEffect(() => {
    let gone = false;
    pushStatus().then(
      (s) => !gone && setStatus(s),
      (err: unknown) => !gone && setLoadError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      gone = true;
    };
  }, []);

  if (loadError) return <ErrorText error={loadError} />;
  if (!status) return <p className="text-sm text-zinc-500">Loading…</p>;
  const missing = whyNoPush();
  const here = status.here && !missing;
  const set = (choice: PushChoice, on: boolean) => {
    const choices = { ...status.choices, [choice]: on };
    setStatus({ ...status, choices });
    void run(async () => {
      try {
        await choosePush(choices);
      } catch (err) {
        setStatus(status);
        throw err;
      }
    });
  };

  return (
    <div className="space-y-6">
      <section className={`${card} space-y-3`}>
        <div>
          <h2 className="font-medium">On this device</h2>
          <p className={`mt-0.5 ${muted}`}>{here ? "Notifications are on. Signing out switches them off." : "Notifications are off. Switch them on separately on each phone or computer."}</p>
        </div>
        {missing === "iphone" ? (
          <p className="text-sm">
            On an iPhone or iPad this only works from the Home Screen: open the app in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open it from there and come back to this page.
          </p>
        ) : missing ? (
          <p className="text-sm">This browser can&apos;t show notifications. Try Chrome, Edge, Firefox or Safari.</p>
        ) : here ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setTested(false);
                void run(async () => {
                  await testPush();
                  setTested(true);
                });
              }}
              className={button}
            >
              Send a test
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setTested(false);
                  await turnOffPush();
                  setStatus({ ...status, here: false });
                })
              }
              className={button}
            >
              Turn off
            </button>
            {tested && (
              <p role="status" className={muted}>
                Sent. If nothing shows, check that notifications are allowed for this app or browser in your device&apos;s settings.
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await turnOnPush(status.publicKey);
                setStatus({ ...status, here: true });
              })
            }
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Turn on notifications
          </button>
        )}
        <ErrorText error={error} />
      </section>

      <section className={`${card} space-y-3`}>
        <div>
          <h2 className="font-medium">Notify me when</h2>
          <p className={`mt-0.5 ${muted}`}>For all your devices. You never get one for what you do yourself.</p>
        </div>
        <div className="space-y-1">
          {CHOICES.filter((c) => !c.module || modules[c.module]).map(({ choice, label }) => (
            <label key={choice} className="flex cursor-pointer items-start gap-3 py-1.5 text-sm">
              <input type="checkbox" role="switch" checked={status.choices[choice]} disabled={busy} onChange={(e) => set(choice, e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600" />
              {label}
            </label>
          ))}
        </div>
        {modules.ward && <p className={muted}>For ward work it only says which firm and what kind of work, never which patient: notifications also show on a locked screen.</p>}
      </section>
    </div>
  );
}
