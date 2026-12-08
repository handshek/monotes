import type { MetadataRoute } from "next";
import { listedPages } from "@/lib/pages";
import { siteUrl } from "@/lib/site";

// Notes are private and never listed. To list a page, mark it "listed" in src/lib/pages.ts.
export default function sitemap(): MetadataRoute.Sitemap {
  return listedPages().map((path) => ({ url: new URL(path, siteUrl()).href }));
}
