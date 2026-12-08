import { expect, test } from "@playwright/test";
import { capture, createNote, editor, markReturning, readStoredNote, toastTitle, waitForStoredContent } from "./notes-helpers";

test("the direct new-note route saves exactly one note, once the person types", async ({ page }, testInfo) => {
  await page.goto("/new");
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Start writing", exact: true }).click();
  await expect(editor(page)).toBeVisible();
  const notePath = new URL(page.url()).pathname;
  expect(notePath).not.toBe("/new");
  expect(await readStoredNote(page, notePath.slice(1))).toBeNull();
  await editor(page).fill("Written in a new note.");
  await waitForStoredContent(page, notePath.slice(1), "Written in a new note.");
  await page.goto("/");
  const notes = page.getByRole("region", { name: "Your Notes", exact: true });
  await capture(page, testInfo, "notes-after-direct-creation");
  await expect(notes.getByRole("link")).toHaveCount(1);
  await expect(notes.getByRole("link")).toHaveAttribute("href", notePath);
});

for (const entry of ["home", "direct"] as const) {
  test(`a failed ${entry} note creation reports the failure`, async ({ page, context, baseURL }, testInfo) => {
    if (entry === "home") await markReturning(context, baseURL);
    // The home page writes the note at once; the direct route only has to remember it until the person types.
    await page.addInitScript((home) => {
      if (home) {
        const originalAdd = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
          const request = originalAdd.call(this, value, key);
          if (this.name === "notes") this.transaction.abort();
          return request;
        };
      } else {
        const originalSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith("monotes-unwritten:")) throw new DOMException("refused", "QuotaExceededError");
          return originalSetItem.call(this, key, value);
        };
      }
    }, entry === "home");
    await page.goto(entry === "home" ? "/" : "/new");
    if (entry === "home") {
      await page.getByRole("button", { name: "Create new note", exact: true }).click();
    }
    // The home page reports the failure in a toast; the direct route shows it on the page.
    const message = "Could not create note. Please try again.";
    await expect(entry === "home" ? toastTitle(page, message) : page.getByText(message, { exact: true })).toBeVisible();
    if (entry === "direct") {
      await page.getByRole("link", { name: "Back to notes", exact: true }).click();
    }
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("region", { name: "Your Notes", exact: true }).getByRole("link")).toHaveCount(0);
    await capture(page, testInfo, "failed-creation-keeps-list-intact");
  });
}

test("leaving a note before typing in it leaves nothing behind", async ({ page }, testInfo) => {
  const empty = await createNote(page);
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp(`/${empty}$`));
  await expect(editor(page)).toBeVisible();
  const written = new URL(page.url()).pathname.slice(1);
  await expect.poll(() => readStoredNote(page, empty)).toBeNull();
  await editor(page).fill("The note with words stays.");
  await waitForStoredContent(page, written, "The note with words stays.");
  await page.goto("/");
  const notes = page.getByRole("region", { name: "Your Notes", exact: true });
  await expect(notes.getByRole("link")).toHaveCount(1);
  await expect(notes.getByRole("link")).toHaveAttribute("href", `/${written}`);
  await capture(page, testInfo, "home-after-leaving-an-empty-note");
});

test("typing done just before leaving a note is kept", async ({ page }) => {
  const id = await createNote(page);
  await editor(page).fill("Typed, then gone at once.");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp(`/${id}$`));
  await page.reload();
  await waitForStoredContent(page, id, "Typed, then gone at once.");
});

test("an empty note open in another tab survives leaving it here, and keeps that tab's typing", async ({ page, context }) => {
  const id = await createNote(page);
  const otherTab = await context.newPage();
  await otherTab.goto(`/${id}`);
  await expect(editor(otherTab)).toBeVisible();
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp(`/${id}$`));
  await page.waitForTimeout(500);
  // Nothing was typed yet, so nothing is stored, but the other tab keeps the note open.
  expect(await readStoredNote(page, id)).toBeNull();
  await expect(editor(otherTab)).toBeVisible();
  await editor(otherTab).fill("Written in the tab that stayed.");
  await waitForStoredContent(otherTab, id, "Written in the tab that stayed.");
});
