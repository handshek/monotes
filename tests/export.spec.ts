import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { capture, createNote, editor, openSidebar, waitForStoredContent } from "./notes-helpers";

async function writeNote(page: Page, text: string) {
  const id = await createNote(page);
  await editor(page).fill(text);
  await waitForStoredContent(page, id, text);
  return id;
}

async function openBackupSettings(page: Page) {
  await page.getByRole("button", { name: /^settings$/i }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  await settings.getByRole("tab", { name: "Backup" }).click();
  return settings;
}

test("exports every note as Markdown files in one zip", async ({ page }, testInfo) => {
  await writeNote(page, "# Groceries\n- eggs");
  await writeNote(page, "groceries\n- second list");
  await writeNote(page, "Trip/Lisbon: plan\nBook flights");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("monotes-storage-persist-asked")))
    .toBe("1");

  const settings = await openBackupSettings(page);
  await expect(settings.getByText("3 notes as Markdown files in one .zip, named after their first lines.")).toBeVisible();
  await expect(settings.getByText(/^(Persistent|Best effort|Unknown)$/)).toBeVisible();
  await expect(settings.getByText("Export is your backup.", { exact: false })).toBeVisible();
  await capture(page, testInfo, "backup-settings");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    settings.getByRole("button", { name: "Export notes" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^monotes-notes-\d{4}-\d{2}-\d{2}\.zip$/);
  const archive = unzipSync(new Uint8Array(await readFile(await download.path())));
  const files = Object.fromEntries(Object.entries(archive).map(([name, data]) => [name, strFromU8(data)]));
  expect(files).toEqual({
    "Trip Lisbon plan.md": "Trip/Lisbon: plan\nBook flights",
    "groceries.md": "groceries\n- second list",
    "Groceries (2).md": "# Groceries\n- eggs",
  });
});

test("downloads one note as Markdown from its sidebar menu", async ({ page, isMobile, browserName }) => {
  await writeNote(page, "# Trip to Lisbon\n\nBook flights");
  await openSidebar(page, isMobile);
  const row = page.locator('[data-slot="item"]', { has: page.getByRole("link", { name: /^Trip to Lisbon/ }) });
  await row.getByRole("button", { name: /options/i }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Download as Markdown" }).click(),
  ]);
  // WebKit on Linux swaps the spaces in a download's name for underscores; the app names it "Trip to Lisbon.md".
  const name = download.suggestedFilename();
  expect(browserName === "webkit" && process.platform === "linux" ? name.replaceAll("_", " ") : name).toBe("Trip to Lisbon.md");
  expect(await readFile(await download.path(), "utf8")).toBe("# Trip to Lisbon\n\nBook flights");
});
