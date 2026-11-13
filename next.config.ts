import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // one instruction file for agents (CLAUDE.md); stop next dev rewriting AGENTS.md
  agentRules: false,
  // the admission form posts a photo (up to 2 MB) with the fields; the default action limit is 1 MB
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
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
