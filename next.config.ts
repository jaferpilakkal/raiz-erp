import type { NextConfig } from "next";
import { parseEnv } from "./lib/env";

// A production build on Vercel must have every variable: a missing one fails the build, so the previous deployment
// keeps serving instead of a broken one going live. Local and CI builds stay free of secrets.
if (process.env.VERCEL_ENV === "production") parseEnv(process.env);

const nextConfig: NextConfig = {
  // one instruction file for agents (CLAUDE.md); stop next dev rewriting AGENTS.md
  agentRules: false,
  // the largest action posts two images of up to 2 MB each (an institution's logo and letterhead, M6) with its fields;
  // the admission form posts one photo. The default action limit is 1 MB. Each file is still refused above 2 MB.
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
    // every release is built fresh: on 27 Dec 2026 Vercel's kept cache put a new release live with the old globals.css
    turbopackFileSystemCacheForBuild: false,
  },
  // the PDF renderers read Poppins, the root mark and the letter's pale mark from disk (lib/documents/pdf/brand.ts), which tracing cannot see
  outputFileTracingIncludes: Object.fromEntries(
    [
      "/api/documents/[id]",
      "/api/divisions/[id]/cards/[kind]",
      // a list's PDF (ADR-041) is set in the same fonts
      "/api/submissions/export",
      "/api/students/export",
      "/api/fee-collection/export",
      "/api/fee-collection/payments/export",
    ].map((r) => [
      r,
      [
        "./lib/documents/pdf/fonts/*.ttf",
        "./public/brand/mark-white.png",
        "./public/brand/mark-watermark.png",
        "./app/icon.png",
      ],
    ]),
  ),
  // no other site may show a page of this one in a frame (PrintButton's own frame is this site's), and a file is only
  // ever what its type says
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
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
