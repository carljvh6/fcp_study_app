import type { Metadata } from "next";
import { GuidelineImport } from "@/components/guidelines/GuidelineImport";
import { guidelines } from "@/lib/guidelines/data";

export const metadata: Metadata = {
  title: "Import guideline PDFs",
};

export default function GuidelineImportPage() {
  return <GuidelineImport guidelines={guidelines.map(({ id, topic, body, year }) => ({ id, topic, body, year }))} />;
}
