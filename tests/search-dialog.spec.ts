import { expect, test } from "@playwright/test";
import { capture, createNote, editor, openSidebar, waitForStoredContent } from "./notes-helpers";

test("search stays inside the current note and dismisses without losing edits", async ({ page, isMobile }, testInfo) => {
  const id = await createNote(page);
  const content = "Cobalt lighthouse. My latest sentence stays here.";
  await editor(page).fill(content);
  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await capture(page, testInfo, "search-opening");
  await expect(page).toHaveURL(new RegExp(`/${id}$`));
  const dialog = page.getByRole("dialog", { name: "Search notes", exact: true });
  const search = dialog.getByRole("combobox", { name: "Search notes", exact: true });
  await expect(dialog).toBeVisible();
  if (isMobile) await expect(page.getByRole("dialog", { name: "Sidebar", exact: true })).toBeHidden();
  await expect(search).toBeFocused();
  await search.fill("LIGHTHOUSE");
  await expect(dialog.getByRole("option")).toHaveCount(1);
  await expect(dialog.getByRole("option")).toContainText(content);
  await expect(dialog.locator("mark")).toHaveText("lighthouse");
  await capture(page, testInfo, "search-matches-with-note-open");
  await search.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${id}$`));
  await expect(editor(page)).toHaveText(content);
  await waitForStoredContent(page, id, content);
  const returnTarget = isMobile
    ? page.locator('[data-slot="thumb-bar"]').getByRole("button", { name: "Toggle sidebar", exact: true })
    : page.getByRole("button", { name: "Search", exact: true });
  await expect(returnTarget).toBeFocused();
  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  // An empty search also lists the open note's actions, after the notes.
  await dialog.getByRole("option").first().click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${id}$`));
  await expect(editor(page)).toHaveText(content);
  await expect(editor(page)).toBeFocused();
});

test("search filters local notes offline and opens a result with keyboard or touch", async ({ page, context, isMobile }, testInfo) => {
  const targetId = await createNote(page);
  await editor(page).fill("Morning atlas\nA copper canyon destination.");
  await waitForStoredContent(page, targetId, "Morning atlas\nA copper canyon destination.");
  const currentId = await createNote(page);
  await editor(page).fill("Current notebook. Keep this thought.");
  await waitForStoredContent(page, currentId, "Current notebook. Keep this thought.");
  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search notes", exact: true });
  const search = dialog.getByRole("combobox", { name: "Search notes", exact: true });
  await expect(search).toBeFocused();
  await context.setOffline(true);
  await search.fill("not-found-cobalt");
  await expect(dialog.getByText('No notes matching "not-found-cobalt".', { exact: true })).toBeVisible();
  await expect(dialog.getByRole("option")).toHaveCount(0);
  await search.fill("   ");
  await expect(dialog.getByRole("option").filter({ has: page.locator("a") })).toHaveCount(2);
  await search.press("ArrowDown");
  await expect(dialog.getByRole("option", { selected: true })).toContainText("A copper canyon destination.");
  await search.press("ArrowUp");
  await expect(dialog.getByRole("option", { selected: true })).toContainText("Current notebook.");
  await search.fill("COPPER canyon");
  await expect(dialog.getByRole("option")).toHaveCount(1);
  await expect(dialog.getByRole("option")).toContainText("A copper canyon destination.");
  await expect(dialog.getByRole("option")).toContainText("Morning atlas");
  await expect(dialog.locator("mark")).toHaveText("copper canyon");
  await expect(page).toHaveURL(new RegExp(`/${currentId}$`));
  await capture(page, testInfo, "offline-search-result");
  await context.setOffline(false);
  if (isMobile) {
    await dialog.getByRole("option").tap();
  } else {
    const newTabPromise = context.waitForEvent("page");
    await dialog.getByRole("option").click({ modifiers: ["ControlOrMeta"] });
    const newTab = await newTabPromise;
    await expect(newTab).toHaveURL(new RegExp(`/${targetId}$`));
    await expect(editor(newTab)).toHaveText("Morning atlasA copper canyon destination.");
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${currentId}$`));
    await expect(editor(page)).toHaveText("Current notebook. Keep this thought.");
    await newTab.close();
    await search.focus();
    await expect(dialog.getByRole("option", { selected: true })).toContainText("A copper canyon destination.");
    await search.press("Enter");
  }
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${targetId}$`));
  await expect(editor(page)).toHaveText("Morning atlasA copper canyon destination.");
  await waitForStoredContent(page, currentId, "Current notebook. Keep this thought.");
});

for (const opener of ["click", "shortcut"] as const) {
  test(`search opened by ${opener} returns focus to the Search button after the sidebar is rebuilt`, async ({ page, isMobile }) => {
    test.skip(isMobile, "The desktop sidebar is rebuilt when the window crosses the phone breakpoint.");
    await createNote(page);
    const searchButton = page.getByRole("button", { name: "Search", exact: true });
    if (opener === "click") {
      await searchButton.click();
    } else {
      await searchButton.focus();
      await page.keyboard.press("ControlOrMeta+k");
    }
    const dialog = page.getByRole("dialog", { name: "Search notes", exact: true });
    await expect(dialog).toBeVisible();
    const desktop = page.viewportSize()!;
    await page.setViewportSize({ width: 600, height: desktop.height });
    // The open dialog makes the page inert, which hides it from role queries. Only the phone layout has this button.
    const phoneToggle = page.locator("nav").getByRole("button", { name: "Toggle sidebar", exact: true, includeHidden: true });
    await expect(phoneToggle).toBeAttached();
    await page.setViewportSize(desktop);
    await expect(phoneToggle).not.toBeAttached();
    await dialog.getByRole("combobox", { name: "Search notes", exact: true }).press("Escape");
    await expect(dialog).toBeHidden();
    await expect(searchButton).toBeFocused();
  });
}
