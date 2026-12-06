import { expect, test, type Page } from "@playwright/test";
import { capture, createNote, editor, openSidebar, toastTitle, waitForStoredContent } from "./notes-helpers";

// Waits until the service worker controls the page and holds this build's shell.
async function waitForOfflineShell(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

function cachedPages(page: Page) {
  return page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("monotes-shell-"));
    const cache = await caches.open(names[0]);
    return { names, pages: (await cache.keys()).map((request) => new URL(request.url).pathname).sort() };
  });
}

test("a returning visitor opens, reloads and edits notes offline", async ({ page, context, isMobile }, testInfo) => {
  const id = await createNote(page);
  await editor(page).fill("Packing list\nWritten while connected.");
  await waitForStoredContent(page, id, "Packing list\nWritten while connected.");
  await waitForOfflineShell(page);

  await context.setOffline(true);
  await page.reload();
  await expect(editor(page)).toHaveText("Packing listWritten while connected.");
  await capture(page, testInfo, "offline-reload-note");

  await page.goto("/");
  await openSidebar(page, isMobile);
  await expect(page.getByText("Written while connected.").first()).toBeVisible();
  await capture(page, testInfo, "offline-start-home");

  await page.goto(`/${id}`);
  await editor(page).fill("Packing list\nWritten while offline.");
  await waitForStoredContent(page, id, "Packing list\nWritten while offline.");

  await page.goto("/new");
  await expect(page).not.toHaveURL(new RegExp(`/(new|${id})$`));
  await expect(editor(page)).toBeVisible();

  // Pages with no offline copy fail as before, rather than showing a stale or wrong page.
  await expect(page.goto("/signin")).rejects.toThrow();

  await context.setOffline(false);
  await page.goto(`/${id}`);
  await expect(editor(page)).toHaveText("Packing listWritten while offline.");
});

test("the worker keeps only the signed-out shell pages", async ({ page }) => {
  const id = await createNote(page);
  await waitForOfflineShell(page);
  await page.goto(`/${id}`);
  await page.goto("/agent-access");
  const { names, pages } = await cachedPages(page);
  expect(names).toHaveLength(1);
  expect(pages).toEqual(["/", "/new", "/offlineApp"]);
});

test("a new build takes over an open tab and offers a reload", async ({ page }) => {
  await createNote(page);
  await waitForOfflineShell(page);
  const before = (await cachedPages(page)).names;

  // What the next deploy's pages do: register the worker under that build's version.
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js?v=next-build", { scope: "/" }));
  await expect(toastTitle(page, "Monotes was updated")).toBeVisible();
  await expect.poll(async () => (await cachedPages(page)).names).toEqual(["monotes-shell-next-build"]);
  expect(before).not.toContain("monotes-shell-next-build");
});
