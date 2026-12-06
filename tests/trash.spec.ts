import { expect, test, type Page } from "@playwright/test";
import { capture, createNote, editor, openSidebar, readStoredNote, waitForStoredContent } from "./notes-helpers";

async function deleteFromSidebar(page: Page, isMobile: boolean, title: string) {
  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: `Options for ${title}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", { name: `Delete “${title}”?` });
  await confirmation.getByRole("button", { name: "Delete note", exact: true }).click();
  await expect(confirmation).toBeHidden();
}

test("Undo brings a deleted Local only note straight back", async ({ page, isMobile }) => {
  const id = await createNote(page);
  await editor(page).fill("Trip to Lisbon\nflights, hotel");
  await waitForStoredContent(page, id, "Trip to Lisbon\nflights, hotel");

  await deleteFromSidebar(page, isMobile, "Trip to Lisbon");
  await expect.poll(() => readStoredNote(page, id)).toBeNull();
  const toast = page.getByText("Moved “Trip to Lisbon” to Trash.");
  await expect(toast).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();

  await expect(page.getByText("Restored “Trip to Lisbon”.")).toBeVisible();
  await expect.poll(async () => (await readStoredNote(page, id))?.content).toBe("Trip to Lisbon\nflights, hotel");
});

test("Trash lists a deleted note, restores it, and deletes another forever", async ({ page, isMobile }, testInfo) => {
  const kept = await createNote(page);
  await editor(page).fill("Reading list\nDune");
  await waitForStoredContent(page, kept, "Reading list\nDune");
  await deleteFromSidebar(page, isMobile, "Reading list");
  const gone = await createNote(page);
  await editor(page).fill("Old draft\nscrap");
  await waitForStoredContent(page, gone, "Old draft\nscrap");
  await deleteFromSidebar(page, isMobile, "Old draft");

  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page).toHaveURL(/\/trash$/);
  const rows = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Old draft");
  await expect(rows.first()).toContainText("Local only");
  await expect(rows.first()).toContainText(/Deleted .* · erased /);
  await capture(page, testInfo, "trash-two-notes");

  await rows.filter({ hasText: "Reading list" }).getByRole("button", { name: "Restore", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect.poll(async () => (await readStoredNote(page, kept))?.content).toBe("Reading list\nDune");

  await rows.first().getByRole("button", { name: "Delete forever", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete “Old draft” forever?" });
  await expect(confirmation).toContainText("This can’t be undone.");
  await capture(page, testInfo, "trash-delete-forever-dialog");
  await confirmation.getByRole("button", { name: "Delete forever", exact: true }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await capture(page, testInfo, "trash-empty");
  expect(await readStoredNote(page, gone)).toBeNull();
});
