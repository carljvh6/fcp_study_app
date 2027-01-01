import type { ModuleName } from "@/lib/access/types";

/**
 * The app's navigation. Add a new study tool by creating its route under src/app and adding an
 * entry here: a top-level tab, a page inside a section (Resources, Settings), or a section of a
 * combined page (FCP Part II, Podcasts).
 */
export type NavTab = {
  href: string;
  label: string;
  description: string;
  /** Only shown to the owner. */
  ownerOnly?: boolean;
  /** Hidden in visitor mode (no Google account). */
  noVisitors?: boolean;
  /** Not part of FCP Study: also for people who only have Ward Management. */
  anyModule?: boolean;
};

/** A top-level tab. With `pages`, it opens its first page and shows the rest as sub-tabs. */
export type NavSection = NavTab & {
  pages?: NavTab[];
  /** Other paths that count as this tab, e.g. pages that now redirect into it. */
  alsoActiveOn?: string[];
};

export const navTabs: NavSection[] = [
  {
    href: "/topics",
    label: "Part II topics",
    description: "The FCP(SA) Part II core syllabus, by system",
  },
  {
    href: "/study",
    label: "FCP Part II",
    description: "Your priority topics, your reviews and what's due, and your history",
    alsoActiveOn: ["/priorities", "/reviews", "/history"],
  },
  {
    href: "/podcasts",
    label: "Podcasts",
    description: "Your playlist, then internal medicine, critical care and emergency medicine podcast episodes, by topic",
    alsoActiveOn: ["/playlist"],
  },
  {
    href: "/textbooks",
    label: "Textbooks",
    description: "Read Kumar & Clark, Harrison's, Talley & O'Connor and the SAASP antibiotic guide, online or downloaded",
  },
  {
    href: "/guidelines",
    label: "Resources",
    description: "Treatment guidelines, medicines, your image library, AHA resuscitation algorithms, and adding resources",
    pages: [
      {
        href: "/guidelines",
        label: "Treatment guidelines",
        description: "The leading treatment guidelines for each high-yield topic, by system, including the South African ones",
      },
      {
        href: "/medicines",
        label: "Medicines",
        description: "Every medicine registered in South Africa by generic name, with its trade names, forms, prices and sourced adult doses",
      },
      {
        href: "/library",
        label: "Image library",
        noVisitors: true,
        description: "All your uploaded images, your ECGs and imaging, and what the community has shared",
      },
      {
        href: "/algorithms",
        label: "AHA algorithms",
        description: "Every 2025 AHA resuscitation algorithm (BLS, ACLS, special circumstances, pediatric, neonatal), opened from cpr.heart.org",
      },
      {
        href: "/add-resource",
        label: "Add resource",
        description: "Add a file, photo, link, podcast or feature request",
      },
    ],
  },
];

/** The app's modules, switched between in the header. The tabs above are all FCP Study. */
export type AppModule = NavTab & { module: ModuleName; /** Shown at the top left. */ title: string };
export const modules: AppModule[] = [
  {
    module: "study",
    href: navTabs[0].href,
    label: "FCP Study",
    title: "FCP Study Buddy",
    description: "Topics, podcasts, textbooks and resources",
  },
  {
    module: "ward",
    href: "/ward",
    label: "Ward Management",
    title: "Ward Management",
    description: "Your patients by ward, and the work to do for them",
  },
  {
    module: "life",
    href: "/life",
    label: "Life Admin",
    title: "Life Admin",
    description: "Your own to-do list, with lists inside lists",
  },
];

/** Opened from the Settings button in the header, not the tab bar. */
export const settingsPages: NavTab[] = [
  {
    href: "/access",
    label: "Access",
    description: "Who has asked to use the app: approve, deny or revoke, and who may read the textbooks",
    ownerOnly: true,
  },
  {
    href: "/appearance",
    label: "Appearance",
    anyModule: true,
    description: "Light or dark mode, text size, and how the wards are arranged, on this device",
  },
  {
    href: "/notifications",
    label: "Notifications",
    noVisitors: true,
    anyModule: true,
    description: "Get notifications on this phone or computer, and choose which",
  },
  {
    href: "/offline",
    label: "Offline",
    noVisitors: true,
    description: "Keep all your resources on this device, and download podcast episodes",
  },
  {
    href: "/inbox",
    label: "Inbox",
    description: "Resources to sort under topics, and your feature requests",
  },
];

/** The module a path belongs to, or null for the pages that belong to neither. */
export function moduleOfPath(pathname: string): ModuleName | null {
  const own = modules.find((m) => m.module !== "study" && isOnPath(pathname, m.href));
  if (own) return own.module;
  return settingsPages.some((p) => p.anyModule && isOnPath(pathname, p.href)) ? null : "study";
}

export const isOnPath = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
