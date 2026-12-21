"use client";

import type { ReactNode } from "react";
import { useModules } from "@/components/auth/AuthGate";
import { OfflineSync } from "@/components/offline/OfflineSync";
import { PlayerProvider } from "@/components/podcasts/PlayerProvider";

/** Renders its children only for people who have FCP Study. */
export function StudyOnly({ children }: { children: ReactNode }) {
  return useModules().study ? children : null;
}

/** The podcast player and offline downloads around the app, for people who have FCP Study. */
export function StudyServices({ children }: { children: ReactNode }) {
  if (!useModules().study) return children;
  return (
    <PlayerProvider>
      <OfflineSync />
      {children}
    </PlayerProvider>
  );
}
