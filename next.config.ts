import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Scraper Hyperplanning : Playwright reste un module Node chargé à l'exécution, jamais bundlé.
  serverExternalPackages: ["playwright", "playwright-core"],
  partialPrefetching: true,
  // AGENTS.md est rédigé à la main : on empêche `next dev` d'y injecter ses blocs.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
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
