import { StudyOnly } from "@/components/StudyServices";
import { TopicSidebar, type SidebarTopic } from "@/components/topics/TopicSidebar";
import { part2Topics } from "@/lib/syllabus/part2";

// Every tab except Part II topics shows the syllabus as a collapsible left bar.
const sidebarTopics: SidebarTopic[] = part2Topics.map((t) => ({
  slug: t.slug,
  title: t.title,
  sourceTitle: t.sourceTitle,
  groups: t.groups.map((g) => ({
    kind: g.kind,
    label: g.label,
    items: g.blocks.flatMap((b) => b.items.map((i) => i.text)),
  })),
}));

export default function StudyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <StudyOnly>
        <TopicSidebar topics={sidebarTopics} />
      </StudyOnly>
      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </>
  );
}
