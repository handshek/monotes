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

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: version, NEXT_PUBLIC_APP_BUILD: buildCommit() },
  poweredByHeader: false,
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
