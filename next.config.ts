import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // one instruction file for agents (CLAUDE.md); stop next dev rewriting AGENTS.md
  agentRules: false,
  // the largest action posts two images of up to 2 MB each (an institution's logo and letterhead, M6) with its fields;
  // the admission form posts one photo. The default action limit is 1 MB. Each file is still refused above 2 MB.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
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
