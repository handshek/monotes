import { expect, test, type Page } from "@playwright/test";
import {
  capture,
  createNote,
  editor,
  markReturning,
  openSidebar,
  readStoredNote,
  toastTitle,
  waitForStoredContent,
} from "./notes-helpers";

const vimMode = (page: Page) => page.getByRole("status", { name: "Vim mode", exact: true });

/* Every note this device has stored, whoever owns it. */
const storedNoteIds = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const request = indexedDB.open("monotes-db");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const keys = db.transaction("notes", "readonly").objectStore("notes").getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve((keys.result as string[]).sort());
          };
          keys.onerror = () => reject(keys.error);
        };
      }),
  );

/* Addresses of new notes still waiting for their first keystroke. */
const unwrittenMarkers = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("monotes-unwritten:")));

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
    // Every way of starting a note only has to remember its address until the person types; refuse that.
    await page.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith("monotes-unwritten:")) throw new DOMException("refused", "QuotaExceededError");
        return originalSetItem.call(this, key, value);
      };
    });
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

/* Every way to start a note, from the home page, where each is on offer. */
const entryPoints = {
  // The top bar's, or on a phone, where there is no top bar, the bottom bar's: a note's, or another page's.
  "navbar button": (page: Page) =>
    page
      .locator('[data-slot="app-bar"], [data-slot="thumb-bar"], [data-slot="page-bar"]')
      .getByRole("button", { name: "New note", exact: true }),
  "sidebar NEW NOTE": (page: Page) => page.getByRole("button", { name: "New Note", exact: true }),
  "note list button": (page: Page) => page.getByRole("button", { name: "Create new note", exact: true }),
  "empty list button": (page: Page) => page.getByRole("button", { name: "Create your first note", exact: true }),
} as const;

for (const [entry, button] of Object.entries(entryPoints)) {
  test(`the ${entry} saves nothing until the person types, and leaving leaves no trace`, async (
    { page, context, baseURL, isMobile },
    testInfo,
  ) => {
    await markReturning(context, baseURL);
    await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const start = async () => {
      if (entry === "sidebar NEW NOTE") await openSidebar(page, isMobile);
      const before = page.url();
      await button(page).click();
      await expect(page).not.toHaveURL(before);
      await expect(page).toHaveURL(/\/[a-zA-Z0-9_-]+$/);
      await expect(editor(page)).toBeFocused();
      if (!isMobile) await expect(vimMode(page)).toHaveText("Insert");
      return new URL(page.url()).pathname.slice(1);
    };

    // Opened, then left with Back: nothing stored, nothing listed.
    await page.goto("/");
    const left = await start();
    expect(await storedNoteIds(page)).toEqual([]);
    await expect(page.locator(`a[href="/${left}"]`)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("No notes yet.", { exact: true })).toBeVisible();
    await expect.poll(() => unwrittenMarkers(page)).toEqual([]);

    // Opened, then replaced by another new note: still nothing.
    const replaced = await start();
    expect(replaced).not.toBe(left);
    if (entry === "navbar button" || entry === "sidebar NEW NOTE") {
      const next = await start();
      expect(next).not.toBe(replaced);
      await expect.poll(() => unwrittenMarkers(page)).toEqual([`monotes-unwritten:${next}`]);
    }
    expect(await storedNoteIds(page)).toEqual([]);

    // The first keystroke writes it, Local only.
    const written = new URL(page.url()).pathname.slice(1);
    await page.keyboard.type("Kept.");
    await waitForStoredContent(page, written, "Kept.");
    expect(await readStoredNote(page, written)).toMatchObject({ cloudStatus: "local" });
    await page.goto("/");
    const notes = page.getByRole("region", { name: "Your Notes", exact: true });
    await expect(notes.getByRole("link")).toHaveCount(1);
    await expect(notes.getByRole("link")).toHaveAttribute("href", `/${written}`);
    expect(await storedNoteIds(page)).toEqual([written]);
    await capture(page, testInfo, `after-${entry.replaceAll(" ", "-")}`);
  });
}

test("a new note nothing is typed into shows up neither in the sidebar nor in search", async ({ page, context, baseURL, isMobile }) => {
  await markReturning(context, baseURL);
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
  const kept = await createNote(page);
  await editor(page).fill("Already written.");
  await waitForStoredContent(page, kept, "Already written.");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp(`/${kept}$`));
  await expect(editor(page)).toBeFocused();
  const fresh = new URL(page.url()).pathname.slice(1);

  await openSidebar(page, isMobile);
  await expect(page.locator(`a[href="/${kept}"]`).first()).toBeVisible();
  await expect(page.locator(`a[href="/${fresh}"]`)).toHaveCount(0);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search notes", exact: true });
  await expect(dialog.locator(`a[href="/${kept}"]`)).toBeVisible();
  await expect(dialog.locator("a")).toHaveCount(1);
  expect(await storedNoteIds(page)).toEqual([kept]);
});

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
