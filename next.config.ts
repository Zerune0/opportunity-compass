import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security/headers";

// Offline worker version (public/sw.js, lib/pwa-cache.ts): changes on every deploy, so a new worker installs and drops
// the previous deploy's cached shells and static files. Vercel provides a per-deploy id; local builds use the build time.
const swVersion = process.env.NEXT_PUBLIC_SW_VERSION
  || process.env.VERCEL_DEPLOYMENT_ID
  || process.env.VERCEL_GIT_COMMIT_SHA
  || `local-${Date.now().toString(36)}`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SW_VERSION: swVersion },
  // Build output folder. Only the production-mode e2e run changes it (NEXT_DIST_DIR=.next-production-mode, see
  // playwright.config.ts), so that a NEXT_PUBLIC_DEMO_MODE=0 build never mixes with the default one in .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Security headers on every page (launch task L4; rules in lib/security/headers.ts).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
          dev: process.env.NODE_ENV === "development",
        }),
      },
    ];
  },
};

export default nextConfig;
