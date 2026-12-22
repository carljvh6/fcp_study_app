import type { NextConfig } from "next";

// Addresses such as ward.example.com or ward-something.example.com open on Ward Management, and
// life.example.com or life-something.example.com on Life Admin.
const moduleHost = (name: string) => `${name}(?:-[^.]+)?\\..+`;

// Different for every build. In the environment, so that the build's other processes, which read this file again, get the same.
process.env.NEXT_PUBLIC_APP_VERSION ??= Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION },
  /* config options here */
  cacheComponents: true,
  // The backup's fonts, which it reads as files (src/lib/backup/pdf.ts).
  outputFileTracingIncludes: { "/api/backup": ["./src/lib/backup/fonts/*.ttf"], "/api/backup/run": ["./src/lib/backup/fonts/*.ttf"] },
  // Files named *.dev.tsx are pages only under `next dev`: the one-time import at /dev/import
  // (src/app/dev/import/page.dev.tsx) doesn't exist in production builds.
  pageExtensions: process.env.NODE_ENV === "development" ? ["dev.tsx", "tsx", "ts", "jsx", "js"] : ["tsx", "ts", "jsx", "js"],
  partialPrefetching: true,
  experimental: {
    instantInsights: {
      // The root layout's AuthGate (src/components/auth/AuthGate.tsx) only renders the pages once
      // Firebase Auth has signed someone in, in the browser. The server render never contains the
      // page segments, so default validation would flag every route as "dropped". Validate only
      // segments that export `instant` explicitly. Revisit once auth is checked on the server.
      validationLevel: "manual-warning",
    },
  },
  async redirects() {
    // App Hosting may pass the address the browser used in X-Forwarded-Host instead of Host.
    return ["ward", "life"].flatMap((name) => [
      { source: "/", has: [{ type: "host" as const, value: moduleHost(name) }], destination: `/${name}`, permanent: false },
      { source: "/", has: [{ type: "header" as const, key: "x-forwarded-host", value: moduleHost(name) }], destination: `/${name}`, permanent: false },
    ]);
  },
  async headers() {
    return [
      {
        // The service worker: always check for a new version, and keep it on this origin's terms.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
