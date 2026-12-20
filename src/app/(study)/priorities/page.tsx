import { redirect } from "next/navigation";

// priorities now lives on the FCP Part II page; this keeps old links and bookmarks working.
export const instant = false;

export default function Page() {
  redirect("/study#priorities");
}
