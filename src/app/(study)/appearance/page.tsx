import type { Metadata } from "next";
import { AppearancePanel } from "@/components/appearance/AppearancePanel";

export const metadata: Metadata = {
  title: "Appearance",
};

export default function AppearancePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Appearance</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Light or dark mode, and how big the text is. These settings are for this device only.
        </p>
      </div>
      <AppearancePanel />
    </div>
  );
}
