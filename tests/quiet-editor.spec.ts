import { expect, test, type Page } from "@playwright/test";
import { createNote, editor, toastTitle } from "./notes-helpers";

const navbar = (page: Page) => page.locator("nav").filter({ has: page.getByRole("button", { name: "New note", exact: true }) });

/* Runs an Ex command from Normal mode. */
async function ex(page: Page, command: string) {
  await editor(page).press("Escape");
  await editor(page).pressSequentially(`:${command}`, { delay: 20 });
  await page.keyboard.press("Enter");
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
});

test("the chrome goes quiet while typing and returns by itself after a pause", async ({ page }) => {
  await createNote(page);
  await page.keyboard.type("Typing clears the chrome.", { delay: 20 });
  await expect(navbar(page)).not.toHaveCSS("opacity", "1");
  // Still quiet a second later: the pause is two seconds from the last keystroke.
  await page.waitForTimeout(1000);
  await expect(navbar(page)).not.toHaveCSS("opacity", "1");
  await expect(navbar(page)).toHaveCSS("opacity", "1", { timeout: 3000 });
});

test("a screen reader gets the note's sync state and Vim mode by name", async ({ page, isMobile }) => {
  await createNote(page);
  await expect(page.getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
  const mode = page.getByRole("status", { name: "Vim mode", exact: true });
  if (isMobile) await expect(mode).toHaveCount(0);
  else await expect(mode).toHaveText("Insert");
});

test.describe("Ex commands", () => {
  test.skip(({ isMobile }) => isMobile, "Vim is off on touch devices");

  test(":agents opens Agent access", async ({ page }) => {
    await createNote(page);
    await ex(page, "agents");
    await expect(page.getByRole("dialog", { name: "Agent access" })).toBeVisible();
  });

  test(":sync opens the sync action of a Local only note", async ({ page }) => {
    await createNote(page);
    await ex(page, "sync");
    await expect(page.getByRole("dialog", { name: "Sign in to sync" })).toBeVisible();
  });

  test(":changes says where changes are kept, on a note that isn't connected", async ({ page }) => {
    await createNote(page);
    await ex(page, "changes");
    await expect(toastTitle(page, "Changes are kept for connected notes. Connect this note from Agent access.")).toBeVisible();
  });

  test(":prev opens the preview", async ({ page }) => {
    await createNote(page);
    await editor(page).fill("# Heading");
    await ex(page, "prev");
    await expect(page.getByRole("article", { name: "Note preview" }).getByRole("heading", { name: "Heading" })).toBeVisible();
    await expect(page.getByRole("status", { name: "View", exact: true })).toHaveText("Preview");
  });

  test("Insert mode types a command's letters as text", async ({ page }) => {
    await createNote(page);
    // An empty note opens in Insert mode.
    await page.keyboard.type(":sync :agents :changes", { delay: 20 });
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveText(":sync :agents :changes");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
