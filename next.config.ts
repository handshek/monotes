import type { NextConfig } from "next";
import { agentApiPolicy, securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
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
