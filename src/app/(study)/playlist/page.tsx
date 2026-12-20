import { redirect } from "next/navigation";

// The playlist now sits at the top of the Podcasts page; this keeps old links and bookmarks working.
export const instant = false;

export default function Page() {
  redirect("/podcasts#playlist");
}
