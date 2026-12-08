import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNote, editor, markReturning, openSidebar, waitForStoredContent } from "./notes-helpers";

// Apple's minimum for a fingertip; globals.css raises touch controls to it.
const TOUCH_TARGET = 44;

async function size(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("The control has no box");
  return box;
}

async function expectTouchTarget(target: Locator, { width = true } = {}) {
  const box = await size(target);
  // Rounded: a drawer still sliding in reports its boxes a hair under their size.
  expect(Math.round(box.height)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  if (width) expect(Math.round(box.width)).toBeGreaterThanOrEqual(TOUCH_TARGET);
}

async function noteWithText(page: Page, text: string) {
  const id = await createNote(page);
  await editor(page).fill(text);
  await waitForStoredContent(page, id, text);
  return id;
}

test("the note's text area and its page heading are named for a screen reader", async ({ page }) => {
  await noteWithText(page, "# Trip to Lisbon\nflights, hotel");
  await expect(page.getByRole("textbox", { name: "Note text", exact: true })).toBeVisible();
  // The heading names the note as the lists do, without the Markdown that starts the line.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Trip to Lisbon");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("Vim's command line is named and set in the note's typeface", async ({ page, isMobile }) => {
  test.skip(isMobile, "Vim is off on touch devices");
  await noteWithText(page, "Draft");
  await editor(page).press("Escape");
  await editor(page).press(":");
  const commandLine = page.getByRole("textbox", { name: "Vim command line", exact: true });
  await expect(commandLine).toBeFocused();
  await commandLine.pressSequentially("changes");

  const noteFont = await editor(page).evaluate((element) => getComputedStyle(element).fontFamily);
  expect(noteFont).toContain("Commit Mono");
  await expect(commandLine).toHaveCSS("font-family", noteFont);
  // The `:` before the field is codemirror-vim's, set to the browser's `monospace` inline.
  await expect(commandLine.locator("xpath=..")).toHaveCSS("font-family", noteFont);

  // Search opens the same line again, with a field made afresh.
  await commandLine.press("Escape");
  await editor(page).press("/");
  await expect(page.getByRole("textbox", { name: "Vim command line", exact: true })).toBeFocused();
});

test("the first Tab offers a way past the sidebar's notes", async ({ page, context, baseURL, isMobile }) => {
  test.skip(isMobile, "A phone has no Tab key, and its sidebar is a closed drawer");
  await noteWithText(page, "First note");
  await noteWithText(page, "Second note");
  await markReturning(context, baseURL);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Monotes" })).toBeVisible();

  const skip = page.getByRole("link", { name: "Skip to content", exact: true });
  // Out of sight until the keyboard reaches it.
  await expect(skip).not.toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();

  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();
  // The next stop is the page's own first control, not the sidebar's.
  await page.keyboard.press("Tab");
  await expect(page.locator("#content").locator(":focus")).toHaveCount(1);
  await expect(page.getByRole("complementary", { name: "Sidebar" }).locator(":focus")).toHaveCount(0);
});

test("the docked sidebar is a named landmark", async ({ page, isMobile }) => {
  test.skip(isMobile, "On a phone the sidebar is a dialog");
  await noteWithText(page, "Landmark note");
  const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
  await expect(sidebar.getByRole("link", { name: "Landmark note", exact: true })).toBeVisible();
});

test("an empty Trash keeps its headings in order", async ({ page }) => {
  await page.goto("/trash");
  await expect(page.getByRole("heading", { level: 1, name: "Trash", exact: true })).toBeVisible();
  // Sodium's empty state sets its title as an h3. The level is corrected with aria-level, which Playwright's role
  // engine doesn't read on a native heading, so the attribute is checked itself.
  await expect(page.getByRole("heading", { name: "Trash is empty", exact: true })).toHaveAttribute("aria-level", "2");
});

test.describe("touch", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "touch only");
  });

  test("the drawer's rows and controls are fingertip sized", async ({ page }) => {
    await noteWithText(page, "Trip to Lisbon");
    await openSidebar(page, true);
    const drawer = page.getByRole("dialog", { name: "Sidebar", exact: true });
    await expectTouchTarget(drawer.getByRole("button", { name: "Toggle sidebar", exact: true }));
    await expectTouchTarget(drawer.getByRole("button", { name: "Options for Trip to Lisbon", exact: true }));
    await expectTouchTarget(drawer.getByRole("button", { name: "New Note", exact: true }));
    await expectTouchTarget(drawer.getByRole("button", { name: "Trash", exact: true }));
    // The whole row opens the note, so the row is the target.
    const row = drawer.locator('[data-slot="item"]').filter({ hasText: "Trip to Lisbon" });
    await expectTouchTarget(row);
    // The options button stays inside the drawer beside the title.
    const options = await size(drawer.getByRole("button", { name: "Options for Trip to Lisbon", exact: true }));
    const edge = await size(drawer);
    expect(options.x + options.width).toBeLessThanOrEqual(edge.x + edge.width);
  });

  test("the buttons that close search and settings are fingertip sized", async ({ page }) => {
    await noteWithText(page, "Trip to Lisbon");
    await openSidebar(page, true);
    await page.getByRole("dialog", { name: "Sidebar", exact: true }).getByRole("button", { name: /^Search/ }).click();
    const search = page.getByRole("dialog", { name: "Search notes" });
    await expectTouchTarget(search.getByRole("button", { name: "Close", exact: true }));
    await search.getByRole("button", { name: "Close", exact: true }).click();
    await expect(search).toBeHidden();

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expectTouchTarget(settings.getByRole("button", { name: "Close", exact: true }));
  });

  test("Trash's Restore and Delete forever are fingertip tall", async ({ page }) => {
    await noteWithText(page, "Old draft");
    await openSidebar(page, true);
    await page.getByRole("button", { name: "Options for Old draft", exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete note", exact: true }).click();
    // Deleting the open note goes back to the list; Trash is reached from there as a person would.
    await expect(page.getByText("Moved “Old draft” to Trash.")).toBeVisible();
    await openSidebar(page, true);
    await page.getByRole("dialog", { name: "Sidebar", exact: true }).getByRole("button", { name: "Trash", exact: true }).click();
    await expect(page).toHaveURL(/\/trash$/);
    const row = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem").first();
    await expectTouchTarget(row.getByRole("button", { name: "Restore", exact: true }), { width: false });
    await expectTouchTarget(row.getByRole("button", { name: "Delete forever", exact: true }), { width: false });
  });

  test.describe("turned sideways", () => {
    // Wide enough for the docked sidebar, on a device that can't hover.
    test.use({ viewport: { width: 844, height: 390 } });

    test("a note's options show without a hover", async ({ page }) => {
      await noteWithText(page, "Trip to Lisbon");
      const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
      const options = sidebar.getByRole("button", { name: "Options for Trip to Lisbon", exact: true });
      await expect(options).toBeVisible();
      await expect(options).toHaveCSS("opacity", "1");
    });
  });
});

test("with a mouse, a note's options stay hidden until the row is hovered or focused", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a pointer that hovers");
  await noteWithText(page, "Trip to Lisbon");
  const options = page.getByRole("button", { name: "Options for Trip to Lisbon", exact: true });
  await page.mouse.move(900, 500);
  await expect(options).toHaveCSS("opacity", "0");
  await page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Trip to Lisbon", exact: true }).hover();
  await expect(options).toHaveCSS("opacity", "1");
});
