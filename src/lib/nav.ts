/**
 * The app's top-level tabs. Add a new study tool by creating its route under src/app
 * and adding an entry here.
 */
export type NavTab = {
  href: string;
  label: string;
  description: string;
};

export const navTabs: NavTab[] = [
  {
    href: "/topics",
    label: "Part II topics",
    description: "The FCP(SA) Part II core syllabus, by system",
  },
  {
    href: "/priorities",
    label: "Priority topics",
    description: "Your review list of topics to prioritise, with notes",
  },
  {
    href: "/reviews",
    label: "Reviews",
    description: "What you've reviewed, how deeply, and what's due next",
  },
  {
    href: "/podcasts",
    label: "Podcasts",
    description: "Curbsiders, CPSolvers and CardioNerds episodes, by topic, with a player",
  },
  {
    href: "/playlist",
    label: "Playlist",
    description: "Your podcast up-next queue, and where you stopped",
  },
  {
    href: "/textbooks",
    label: "Textbooks",
    description: "Read Kumar & Clark and Harrison's, online or downloaded",
  },
  {
    href: "/history",
    label: "History",
    description: "Every topic, textbook page and podcast you've opened",
  },
  {
    href: "/add-resource",
    label: "Add resource",
    description: "Add a file, photo, link or podcast; topics now or later",
  },
  {
    href: "/inbox",
    label: "Inbox",
    description: "Resources you've added but not sorted under topics yet",
  },
];
