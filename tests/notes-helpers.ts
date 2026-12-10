import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

export const editor = (page: Page) => page.locator('.cm-content[contenteditable="true"]');

// The editor's Mod-s is Cmd+S on the emulated iPhone, while Playwright's
// ControlOrMeta follows the host and means Ctrl on Linux.
export const saveShortcut = (isMobile: boolean) => (isMobile ? "Meta+s" : "ControlOrMeta+s");

// A toast's visible title. Failure toasts are also announced through a separate role="alert" element, so the
// lookup stays inside the visible stack.
export const toastTitle = (page: Page, title: string) =>
  page.getByRole("region", { name: "Notifications" }).getByText(title, { exact: true });

/* Mark the browser as having used the app, so `/` shows the note list instead of the landing page. */
export async function markReturning(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([{ name: "monotes-returning", value: "1", url: baseURL ?? "http://127.0.0.1:3107" }]);
}

export async function createNote(page: Page) {
  await page.goto("/");
  // A first visit shows the landing page; later visits show the note list.
  await page
    .getByRole("link", { name: "Open a blank note", exact: true })
    .first()
    .or(page.getByRole("button", { name: "Create new note", exact: true }))
    .click();
  await expect(page).toHaveURL(/\/[a-zA-Z0-9_-]+$/);
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  if (!(await page.evaluate(() => localStorage.getItem("monotes-welcome-dismissed")))) {
    await expect(welcome).toBeVisible();
    await welcome.getByRole("button", { name: "Start writing", exact: true }).click();
    // Until its exit animation ends, the dialog still traps Tab and then hands focus back to the note, which can
    // undo a test's own focus moves.
    await expect(welcome).toBeHidden();
  }
  await expect(editor(page)).toBeVisible();
  return new URL(page.url()).pathname.slice(1);
}

export async function readStoredNote(page: Page, id: string) {
  return page.evaluate(async (noteId) => {
    return new Promise<{ id: string; content: string; cloudStatus: string } | null>(
      (resolve, reject) => {
        const request = indexedDB.open("monotes-db");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction("notes", "readonly");
          const get = transaction.objectStore("notes").get(noteId);
          get.onsuccess = () => resolve(get.result ?? null);
          get.onerror = () => reject(get.error);
          transaction.oncomplete = () => db.close();
        };
      },
    );
  }, id);
}

export async function waitForStoredContent(page: Page, id: string, content: string) {
  await expect.poll(async () => (await readStoredNote(page, id))?.content).toBe(content);
}

export async function openSidebar(page: Page, isMobile: boolean) {
  if (isMobile) {
    // A drawer that was just dismissed stays on the page until its exit transition ends.
    await expect(page.getByRole("dialog", { name: "Sidebar", exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Sidebar", exact: true })).toBeVisible();
  }
}

/* Opens Settings: from the top bar, or on a phone, where a note has no top bar, from the sidebar's foot. */
export async function openSettings(page: Page, isMobile: boolean) {
  await openSidebar(page, isMobile);
  const from = isMobile ? page.getByRole("dialog", { name: "Sidebar", exact: true }) : page.locator('[data-slot="app-bar"]');
  await from.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  return settings;
}

export async function capture(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
}
