"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useModules } from "@/components/auth/AuthGate";
import { moduleOfPath, WARD_PATH } from "@/lib/nav";

/** The name at the top left: the module you're in. */
export function AppTitle() {
  return <Title pathname={usePathname()} />;
}

/** Rendered while the current path is not yet known, e.g. under a dynamic route. */
export function AppTitleFallback() {
  return <Title pathname={null} />;
}

function Title({ pathname }: { pathname: string | null }) {
  const { study } = useModules();
  const ward = !study || (!!pathname && moduleOfPath(pathname) === "ward");
  return (
    <Link href={ward ? WARD_PATH : "/"} className="text-lg font-semibold tracking-tight">
      {ward ? "Ward Management" : "FCP Study Buddy"}
    </Link>
  );
}
