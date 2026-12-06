import { expect, test, type Page } from "@playwright/test";
import { capture, createNote, editor, waitForStoredContent } from "./notes-helpers";

/* Screen coordinates of the middle of the first occurrence of `text` in the editor. */
async function pointAt(page: Page, text: string) {
  return page.evaluate((needle) => {
    const content = document.querySelector(".cm-content")!;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(needle);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      const box = range.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }
    throw new Error(`"${needle}" not in the editor`);
  }, text);
}

test("Cmd/Ctrl+click opens a link in a new tab; a plain click places the cursor", async ({ page, context, isMobile }, testInfo) => {
  test.skip(isMobile, "Phones have no modifier key.");
  await context.route(/^https:\/\/(docs|unsafe)\.example\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Opened</title>" }),
  );
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
  const id = await createNote(page);
  const text = "Read [the guide](https://docs.example/guide) or https://docs.example/bare.\n[bad](javascript:alert(1))";
  await editor(page).fill(text);
  await waitForStoredContent(page, id, text);

  // A plain click moves the cursor and opens nothing.
  let opened = 0;
  context.on("page", () => (opened += 1));
  const guide = await pointAt(page, "the guide");
  await page.mouse.click(guide.x, guide.y);
  await expect(editor(page)).toBeFocused();
  const head = await page.evaluate(() => getSelection()?.anchorNode?.textContent);
  expect(head).toContain("the guide");

  // Holding the modifier underlines the link under the pointer.
  await page.keyboard.down("ControlOrMeta");
  await page.mouse.move(guide.x, guide.y);
  await expect(page.locator(".cm-link-hover")).toHaveText("[the guide](https://docs.example/guide)");
  await capture(page, testInfo, "link-hover-with-modifier");

  const [tab] = await Promise.all([context.waitForEvent("page"), page.mouse.click(guide.x, guide.y)]);
  await tab.waitForLoadState();
  expect(tab.url()).toBe("https://docs.example/guide");
  // noreferrer: the new tab gets no opener and no referrer.
  expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, ""]);
  await tab.close();

  const bare = await pointAt(page, "example/bare");
  const [second] = await Promise.all([context.waitForEvent("page"), page.mouse.click(bare.x, bare.y)]);
  expect(second.url()).toBe("https://docs.example/bare");
  await second.close();

  // A javascript: link opens nothing.
  const bad = await pointAt(page, "bad");
  await page.mouse.click(bad.x, bad.y);
  await page.keyboard.up("ControlOrMeta");
  await page.waitForTimeout(300);
  expect(opened).toBe(2);
  await expect(page.locator(".cm-link-hover")).toHaveCount(0);
  await expect(editor(page)).toHaveText(text.replace("\n", ""));
});
