import type { NextConfig } from "next";

// No `cacheComponents` or `partialPrefetching`: every page is rendered on
// request from live API data, and what a person gets back on return is restored
// explicitly by the trail (see docs/decisions.md, "Front end").
const nextConfig: NextConfig = {
  // The dev badge sits where the link readout is drawn.
  devIndicators: false,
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
