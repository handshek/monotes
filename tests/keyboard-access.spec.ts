import { expect, test, type Page } from "@playwright/test";
import { createNote, editor } from "./notes-helpers";

const navbar = (page: Page) => page.locator("nav").filter({ has: page.getByRole("button", { name: "New note", exact: true }) });
const phoneBar = (page: Page) => page.locator('[data-slot="thumb-bar"]');

// Typing fades the navbar to 15%.
async function typeToFade(page: Page, text: string) {
  await editor(page).fill(text);
  await expect(navbar(page)).toHaveCSS("opacity", "0.15");
}

test("Escape, Tab and focus bring the faded navbar back", async ({ page, isMobile }) => {
  test.skip(isMobile, "A note on a phone has no top bar; its bottom bar is checked below and in phone-bar.spec.ts");
  await createNote(page);
  await typeToFade(page, "Draft");
  await page.keyboard.press("Escape");
  await expect(navbar(page)).toHaveCSS("opacity", "1");

  await typeToFade(page, "Draft two");
  await page.keyboard.press("Tab");
  await expect(navbar(page)).toHaveCSS("opacity", "1");

  await typeToFade(page, "Draft three");
  await page.getByRole("button", { name: "New note", exact: true }).focus();
  await expect(navbar(page)).toHaveCSS("opacity", "1");
});

test("a tap brings the muted bar back", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch only");
  await createNote(page);
  await editor(page).fill("Draft");
  await expect(phoneBar(page)).toHaveAttribute("data-muted", "true");
  await editor(page).tap();
  await expect(phoneBar(page)).not.toHaveAttribute("data-muted", "true");
});

test("Tab indents and Escape then Tab leaves the note, with Vim off", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("monotes-editor-settings", JSON.stringify({ vimMode: false })));
  await createNote(page);
  await editor(page).fill("one");
  await editor(page).press("End");
  await editor(page).press("Tab");
  await expect(editor(page)).toBeFocused();
  // toHaveText trims, so the indent is read from the raw text.
  await expect.poll(() => editor(page).textContent()).toMatch(/^\s+one$/);
  await editor(page).press("Escape");
  await page.keyboard.press("Tab");
  await expect(editor(page)).not.toBeFocused();
});

test("with Vim on, one Escape leaves Insert mode and the next Tab leaves the note", async ({ page, isMobile }) => {
  test.skip(isMobile, "Vim is off on touch devices");
  await createNote(page);
  await editor(page).fill("one");
  // Whatever mode the note opened in: Escape reaches Normal mode, A appends in Insert mode.
  await editor(page).press("Escape");
  await editor(page).press("A");
  await editor(page).press("Tab");
  await expect(editor(page)).toBeFocused();
  // toHaveText trims, so the indent is read from the raw text.
  await expect.poll(() => editor(page).textContent()).toMatch(/^\s+one$/);
  await editor(page).press("Escape");
  await page.keyboard.press("Tab");
  await expect(editor(page)).not.toBeFocused();
});

test("the note page has one main landmark and its bar is opaque", async ({ page, isMobile }) => {
  await createNote(page);
  await expect(page.getByRole("main")).toHaveCount(1);
  // The top bar, or on a phone the bottom bar: text scrolls under it, not through it.
  const background = await (isMobile ? phoneBar(page) : navbar(page)).evaluate((bar) => getComputedStyle(bar).backgroundColor);
  expect(background).not.toBe("rgba(0, 0, 0, 0)");
});

test("the navbar doesn't animate its fade under reduced motion", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createNote(page);
  await expect(isMobile ? phoneBar(page) : navbar(page)).toHaveCSS("transition-duration", "0s");
});
