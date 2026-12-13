import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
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
