import { readFile } from "node:fs/promises";
import path from "node:path";

export const SITE_NAME = "Monotes";
export const SITE_PROMISE = "The Vim notepad your coding agent can edit while you type.";
export const SITE_DESCRIPTION =
  "Keep plans in Markdown on your device. Share one note with Claude Code, Codex or Cursor using a one-time code, and its edits land live in the note, labelled and reversible.";

/*
 * Sodium's page, ink, rule and slab colours (src/components/sodium/tokens.css),
 * as literal values for images and browser chrome, which can't read CSS variables.
 */
export const SODIUM = {
  light: { page: "#ffffff", panel: "#fafaf7", text1: "#161512", text2: "#55524a", line: "#e2dfd5", slab: "#ffd400", slabEdge: "#d9b400" },
  dark: { page: "#141412", panel: "#1c1b19", text1: "#f5f3ee", text2: "#c4c0b6", line: "#2c2a25", slab: "#3a3107", slabEdge: "#ffd400" },
} as const;

/*
 * The public address, for absolute links in metadata. MONOTES_SITE_URL wins;
 * on Vercel the production domain it sets is next; otherwise the local server.
 */
export function siteUrl(): URL {
  const configured = process.env.MONOTES_SITE_URL;
  if (configured) return new URL(configured);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return new URL(`https://${vercel}`);
  if (process.env.NODE_ENV === "production") {
    console.warn("MONOTES_SITE_URL is unset, so social cards, robots.txt and the sitemap point at http://localhost:3000.");
  }
  return new URL("http://localhost:3000");
}

/* Commit Mono as TrueType, which the image renderer reads; the app itself loads the woff2. */
export function commitMono(): Promise<Buffer> {
  return readFile(path.join(process.cwd(), "public/fonts/sodium/CommitMono-Regular.ttf"));
}
