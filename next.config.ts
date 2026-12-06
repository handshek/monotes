import type { NextConfig } from "next";
import { agentApiPolicy, securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Always inline the DSN, even when unset, so a build without one drops the
  // browser monitoring import instead of reading it at run time.
  env: { NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "" },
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
