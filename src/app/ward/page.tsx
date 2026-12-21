import type { Metadata } from "next";
import { WardBoard } from "@/components/ward/WardBoard";

export const metadata: Metadata = {
  title: { absolute: "Ward Management" },
  description: "Your patients by ward, and the work to do for them",
  applicationName: "Ward Management",
  appleWebApp: { capable: true, title: "Ward", statusBarStyle: "black-translucent" },
  // Installs as its own app, opening on the ward list.
  manifest: "/ward.webmanifest",
};

export default function WardPage() {
  return <WardBoard />;
}
