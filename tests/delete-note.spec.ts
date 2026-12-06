import { expect, test, type Page } from "@playwright/test";
import { capture, createNote, editor, openSidebar, readStoredNote, waitForStoredContent } from "./notes-helpers";

/* Kept text rows for a note, read straight from the device's database. */
async function keptTextFor(page: Page, id: string) {
  return page.evaluate(async (noteId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("monotes-db");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const get = db.transaction("recoveries").objectStore("recoveries").index("noteId").getAll(noteId);
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    db.close();
    return rows.length;
  }, id);
}

async function keepText(page: Page, id: string, text: string) {
  await page.evaluate(
    async ({ noteId, text }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("monotes-db");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("recoveries", "readwrite");
        transaction.objectStore("recoveries").add({ noteId, text, reason: "unmerged", createdAt: Date.now() });
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
    },
    { noteId: id, text },
  );
}

test("deleting a Local only note names it and takes its Kept text with it", async ({ page, isMobile }, testInfo) => {
  const id = await createNote(page);
  await editor(page).fill("Groceries for Sunday\nmilk, eggs");
  await waitForStoredContent(page, id, "Groceries for Sunday\nmilk, eggs");
  await keepText(page, id, "an older draft");
  expect(await keptTextFor(page, id)).toBe(1);

  await openSidebar(page, isMobile);
  await page.getByRole("button", { name: "Options for Groceries for Sunday", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete “Groceries for Sunday”?" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText("It moves to Trash on this device, with any text Monotes kept for it, and is erased 30 days later.");
  await capture(page, testInfo, "delete-local-note-dialog");

  await confirmation.getByRole("button", { name: "Delete note", exact: true }).click();
  await expect(confirmation).toBeHidden();
  await expect.poll(() => readStoredNote(page, id)).toBeNull();
  expect(await keptTextFor(page, id)).toBe(0);
  await expect(page).toHaveURL(/\/$/);
});
