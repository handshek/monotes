import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Always inline the DSN, even when unset, so a build without one drops the
  // browser monitoring import instead of reading it at run time.
  env: { NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "" },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

export default nextConfig;
