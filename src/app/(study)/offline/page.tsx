import type { Metadata } from "next";
import { NoVisitors } from "@/components/auth/NoVisitors";
import { OfflinePanel } from "@/components/offline/OfflinePanel";

export const metadata: Metadata = {
  title: "Offline",
};

export default function OfflinePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Offline</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Keep your resources on this phone or computer, so they open without a connection. These settings are for
          this device only.
        </p>
      </div>
      <NoVisitors what="Keeping everything on this device">
        <OfflinePanel />
      </NoVisitors>
    </div>
  );
}
