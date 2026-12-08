// @vitest-environment node
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import robots from "../../src/app/robots";
import sitemap from "../../src/app/sitemap";
import { PAGES } from "../../src/lib/pages";

const APP = path.join(__dirname, "../../src/app");

/** The address of every page.tsx under src/app, with route groups such as (notes) dropped. */
function pageRoutes(): string[] {
  return readdirSync(APP, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => {
      const segments = path.dirname(file).split(path.sep).filter((s) => s !== "." && !/^\(.+\)$/.test(s));
      return `/${segments.join("/")}`;
    })
    .sort();
}

describe("PAGES", () => {
  it("classifies every page under src/app, and nothing else", () => {
    // A failure here means a page was added or removed: mark it listed, crawlable or private in src/lib/pages.ts.
    expect(Object.keys(PAGES).sort()).toEqual(pageRoutes());
  });

  it("builds the sitemap and robots.txt from it", () => {
    const pages = Object.entries(PAGES);
    const urls = sitemap().map((entry) => new URL(entry.url).pathname);
    expect(urls).toEqual(pages.filter(([, visibility]) => visibility === "listed").map(([page]) => page));
    const rules = robots().rules;
    const allow = (Array.isArray(rules) ? rules[0] : rules).allow;
    for (const [page, visibility] of pages) {
      const rule = page === "/" ? "/$" : page;
      if (visibility === "private") expect(allow).not.toContain(rule);
      else expect(allow).toContain(rule);
    }
  });
});
