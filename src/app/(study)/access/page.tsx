import type { Metadata } from "next";
import { AccessAdmin } from "@/components/access/AccessAdmin";

export const metadata: Metadata = {
  title: "Access",
};

export default function AccessPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Access</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Anyone with the app&apos;s link can sign in with Google and ask for access. Approve them here and they get their
          own private space (reviews, lists, history, uploads): they can&apos;t see yours and you don&apos;t see theirs
          in the app. The textbooks are your copies, so reading them is off for each person until you tick it.
        </p>
      </div>
      <AccessAdmin />
    </div>
  );
}
