import type { NextConfig } from "next";

// No `cacheComponents` or `partialPrefetching`: every page is rendered on
// request from live API data, and what a person gets back on return is restored
// explicitly by the trail (see docs/decisions.md, "Front end").
const nextConfig: NextConfig = {
  // The dev badge sits where the link readout is drawn.
  devIndicators: false,
  // `next dev` would otherwise write an instruction file for coding tools
  // into this folder. It is not part of the product.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // No page of this app may be shown inside a frame, its own page view included. An author's
  // page is drawn in a frame from a document assembled in the browser (`srcdoc`), which is not a
  // response of ours; if that frame were ever steered to one of our URLs, the browser would
  // refuse to draw it. See `components/page-view/SandboxedPage.tsx`.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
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
