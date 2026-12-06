import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  // Add pages here as they ship; notes are private and never listed.
  return ["/", "/agents", "/privacy", "/terms"].map((path) => ({ url: new URL(path, siteUrl()).href }));
}
