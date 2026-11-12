import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // one instruction file for agents (CLAUDE.md); stop next dev rewriting AGENTS.md
  agentRules: false,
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
