import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import { agentApiPolicy, securityHeaders } from "./src/lib/security-headers";

import { version } from "./package.json";

// The commit a build came from, for feedback emails. Hosts usually provide it;
// otherwise ask git, and fall back to "unknown" outside a checkout.
function buildCommit(): string {
  const fromHost = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (fromHost) return fromHost.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

// Names this build for the service worker, which keeps one set of caches per build.
const build = process.env.VERCEL_GIT_COMMIT_SHA ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  // Always inline the DSN, even when unset, so a build without one drops the
  // browser monitoring import instead of reading it at run time. The version
  // and build commit fill in feedback emails.
  env: {
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "",
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_APP_BUILD: buildCommit(),
    NEXT_PUBLIC_MONOTES_BUILD: build,
  },
  poweredByHeader: false,
  // next dev's "N" badge sits bottom-left by default, over a phone's bottom bar and its sidebar toggle. Dev only.
  devIndicators: { position: "top-right" },
  // `next dev` otherwise writes its own instructions into AGENTS.md on every start, and agents commit them.
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/api/agent/:path*",
        headers: [{ key: "Content-Security-Policy", value: agentApiPolicy }],
      },
    ];
  },
};

export default nextConfig;
