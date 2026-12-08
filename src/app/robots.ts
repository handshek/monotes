import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/*
 * Notes live at /<id>, so crawling is denied by default and only the public
 * pages and the assets they render with are allowed. "/$" is the landing page alone.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/about", "/agents", "/privacy", "/terms", "/_next/", "/fonts/", "/landing/", "/opengraph-image", "/icon", "/apple-icon"],
      disallow: ["/"],
    },
    sitemap: new URL("/sitemap.xml", siteUrl()).href,
  };
}
