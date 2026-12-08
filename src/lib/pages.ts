/**
 * Every page under src/app, and who may find it. robots.ts and sitemap.ts are built from this, and
 * tests/unit/pages.test.ts fails when a page is missing, so a new page is classified here and nowhere else.
 *
 * - listed: in the sitemap, and crawlers may read it.
 * - crawlable: crawlers may read it, but the sitemap lists its canonical address instead.
 * - private: crawlers are kept out. Notes live at /<id>, so this is the default in robots.txt.
 */
export const PAGES = {
  "/": "listed",
  // The landing page `/` serves to newcomers. Its canonical address is `/`.
  "/about": "crawlable",
  "/agents": "listed",
  "/privacy": "listed",
  "/terms": "listed",
  "/signin": "private",
  "/new": "private",
  "/trash": "private",
  "/agent-access": "private",
  "/[id]": "private",
} as const satisfies Record<string, "listed" | "crawlable" | "private">;

type Page = keyof typeof PAGES;

const pagesThat = (keep: (visibility: (typeof PAGES)[Page]) => boolean) =>
  (Object.keys(PAGES) as Page[]).filter((page) => keep(PAGES[page]));

/** The pages the sitemap lists. */
export const listedPages = () => pagesThat((visibility) => visibility === "listed");

/** robots.txt rules for the pages crawlers may read. "/$" is the landing page alone, not every path under it. */
export const crawlablePagePaths = () =>
  pagesThat((visibility) => visibility !== "private").map((page) => (page === "/" ? "/$" : page));
