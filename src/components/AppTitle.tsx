"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useModules } from "@/components/auth/AuthGate";
import { moduleOfPath, modules } from "@/lib/nav";

/** The name at the top left: the module you're in. */
export function AppTitle() {
  return <Title pathname={usePathname()} />;
}

/** Rendered while the current path is not yet known, e.g. under a dynamic route. */
export function AppTitleFallback() {
  return <Title pathname={null} />;
}

function Title({ pathname }: { pathname: string | null }) {
  const allowed = useModules();
  const page = pathname && moduleOfPath(pathname);
  const current = modules.find((m) => (page ? m.module === page : allowed[m.module])) ?? modules[0];
  return (
    <Link href={current.href} className="text-lg font-semibold tracking-tight">
      {current.title}
    </Link>
  );
}
