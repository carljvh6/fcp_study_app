import type { Metadata } from "next";
import { PushPanel } from "@/components/notifications/PushPanel";

export const metadata: Metadata = {
  title: "Notifications",
};

export default function NotificationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Get a notification on your phone or computer, also when the app is closed. Everything also shows in the app, under 🔔.
        </p>
      </div>
      <PushPanel />
    </div>
  );
}
