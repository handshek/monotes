import type { MetadataRoute } from "next";
import { crawlablePagePaths } from "@/lib/pages";
import { siteUrl } from "@/lib/site";

/*
 * Notes live at /<id>, so crawling is denied by default. The pages src/lib/pages.ts lets crawlers read are allowed,
 * with the assets they render with.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: [...crawlablePagePaths(), "/_next/", "/fonts/", "/landing/", "/opengraph-image", "/icon", "/apple-icon"],
      disallow: ["/"],
    },
    sitemap: new URL("/sitemap.xml", siteUrl()).href,
  };
}
