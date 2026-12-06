import type { NextConfig } from "next";
import { agentApiPolicy, securityHeaders } from "./src/lib/security-headers";

// Names this build for the service worker, which keeps one set of caches per build.
const build = process.env.VERCEL_GIT_COMMIT_SHA ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_MONOTES_BUILD: build },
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
