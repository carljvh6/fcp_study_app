"use client";

import Link from "next/link";
import { useModules } from "@/components/auth/AuthGate";
import { moduleOfPath, modules } from "@/lib/nav";

/** Switches between the modules you have (FCP Study, Ward Management, Life Admin), if there's more than one. */
export function ModuleSwitch({ pathname }: { pathname: string | null }) {
  const allowed = useModules();
  const mine = modules.filter((m) => allowed[m.module]);
  if (mine.length < 2) return null;
  const current = pathname && (moduleOfPath(pathname) ?? "study");
  return (
    <nav aria-label="Module" className="flex overflow-x-auto rounded-lg bg-zinc-100 p-0.5 text-sm font-medium dark:bg-zinc-800">
      {mine.map((m) => {
        const active = m.module === current;
        return (
          <Link
            key={m.href}
            href={m.href}
            title={m.description}
            aria-current={active ? "true" : undefined}
            className={`flex-1 whitespace-nowrap rounded-md px-2 py-1 sm:px-3 text-center transition-colors ${
              active
                ? "bg-white text-teal-700 shadow-sm dark:bg-zinc-950 dark:text-teal-300"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
