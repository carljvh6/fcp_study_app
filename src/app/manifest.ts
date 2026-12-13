import type { MetadataRoute } from "next";
import { navTabs } from "@/lib/nav";

/** The web app manifest (/manifest.webmanifest): lets the app be installed to a home screen or dock. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FCP Study Buddy",
    short_name: "FCP Study",
    description: "Study and revision for the CMSA FCP(SA) examinations",
    start_url: navTabs[0].href,
    scope: "/",
    display: "standalone",
    // zinc-950 and teal-600, as in the app's dark theme.
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
