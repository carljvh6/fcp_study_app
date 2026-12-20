/**
 * The app's top-level tabs. Add a new study tool by creating its route under src/app
 * and adding an entry here.
 */
export type NavTab = {
  href: string;
  label: string;
  description: string;
  /** Only shown to the owner. */
  ownerOnly?: boolean;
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
    description: "Internal medicine, critical care and emergency medicine podcast episodes, by topic, with a player",
  },
  {
    href: "/playlist",
    label: "Playlist",
    description: "Your podcast up-next queue, and where you stopped",
  },
  {
    href: "/textbooks",
    label: "Textbooks",
    description: "Read Kumar & Clark, Harrison's, Talley & O'Connor and the SAASP antibiotic guide, online or downloaded",
  },
  {
    href: "/guidelines",
    label: "Treatment guidelines",
    description: "The leading treatment guidelines for each high-yield topic, by system, including the South African ones",
  },
  {
    href: "/medicines",
    label: "Medicine prices",
    description: "Every medicine registered in South Africa by generic name, with its trade names, forms, prices and sourced adult doses",
  },
  {
    href: "/library",
    label: "Image library",
    description: "All your uploaded images, your ECGs and imaging, and what the community has shared",
  },
  {
    href: "/history",
    label: "History",
    description: "Every topic, textbook page and podcast you've opened",
  },
  {
    href: "/add-resource",
    label: "Add resource",
    description: "Add a file, photo, link, podcast or feature request",
  },
  {
    href: "/inbox",
    label: "Inbox",
    description: "Resources to sort under topics, and your feature requests",
  },
  {
    href: "/offline",
    label: "Offline",
    description: "Keep all your resources on this device, and download podcast episodes",
  },
  {
    href: "/access",
    label: "Access",
    description: "Who has asked to use the app: approve, deny or revoke, and who may read the textbooks",
    ownerOnly: true,
  },
];
