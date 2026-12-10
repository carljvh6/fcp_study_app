import { redirect } from "next/navigation";
import { navTabs } from "@/lib/nav";

// This page only redirects, so there's no UI to validate for instant navigation. Without this,
// next dev logs "Could not validate `instant`... NEXT_REDIRECT" for "/".
export const instant = false;

export default function Home() {
  redirect(navTabs[0].href);
}
