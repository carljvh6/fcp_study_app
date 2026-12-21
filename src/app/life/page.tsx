import type { Metadata } from "next";
import { LifeAdmin } from "@/components/life/LifeAdmin";

export const metadata: Metadata = {
  title: { absolute: "Life Admin" },
  description: "Your own to-do list, with lists inside lists",
  applicationName: "Life Admin",
  appleWebApp: { capable: true, title: "Life", statusBarStyle: "black-translucent" },
  // Installs as its own app, opening on the list.
  manifest: "/life.webmanifest",
};

export default function LifePage() {
  return <LifeAdmin />;
}
