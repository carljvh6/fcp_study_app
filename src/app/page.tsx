import { redirect } from "next/navigation";
import { navTabs } from "@/lib/nav";

export default function Home() {
  redirect(navTabs[0].href);
}
