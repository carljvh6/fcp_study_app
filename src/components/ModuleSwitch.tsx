"use client";

import Link from "next/link";
import { useModules } from "@/components/auth/AuthGate";
import { moduleOfPath, modules } from "@/lib/nav";

/** Switches between FCP Study and Ward Management, for people who have both. */
export function ModuleSwitch({ pathname }: { pathname: string | null }) {
  const { study, ward } = useModules();
  if (!study || !ward) return null;
  const current = pathname && (moduleOfPath(pathname) ?? "study");
  return (
    <nav aria-label="Module" className="flex rounded-lg bg-zinc-100 p-0.5 text-sm font-medium dark:bg-zinc-800">
      {modules.map((m) => {
        const active = m.module === current;
        return (
          <Link
            key={m.href}
            href={m.href}
            title={m.description}
            aria-current={active ? "true" : undefined}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1 text-center transition-colors ${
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
