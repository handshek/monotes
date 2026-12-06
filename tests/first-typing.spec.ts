import { expect, test } from "@playwright/test";
import { capture, editor, waitForStoredContent } from "./notes-helpers";

test("a newcomer's first words land in the note after the welcome dialog closes", async ({ page, isMobile }, testInfo) => {
  await page.goto("/");
  // A newcomer lands on the landing page and starts a note from it.
  await page.getByRole("link", { name: "Start a note (no sign-up)", exact: true }).first().click();
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Start writing", exact: true }).click();
  await expect(welcome).toBeHidden();

  await page.keyboard.type("Hello world.", { delay: 30 });

  await capture(page, testInfo, "newcomer-typed");
  await expect(editor(page)).toHaveText("Hello world.");

  const mode = page.getByRole("status", { name: "Vim mode", exact: true });
  if (isMobile) {
    await expect(mode).toHaveCount(0);
  } else {
    await expect(mode).toHaveText("Insert");
    await page.keyboard.press("Escape");
    await expect(mode).toHaveText("Normal");
    await page.keyboard.press("v");
    await expect(mode).toHaveText("Visual");
  }
});

test("the welcome dialog shows once per device", async ({ page }) => {
  await page.goto("/");
  // A newcomer lands on the landing page and starts a note from it.
  await page.getByRole("link", { name: "Start a note (no sign-up)", exact: true }).first().click();
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await welcome.press("Escape");
  await expect(welcome).toBeHidden();
  await expect(editor(page)).toBeFocused();

  await page.goto("/");
  await page.getByRole("button", { name: "Create new note", exact: true }).click();
  await expect(editor(page)).toBeFocused();
  await expect(welcome).toHaveCount(0);
});

test("a note with text opens in Normal mode", async ({ page, isMobile }) => {
  test.skip(isMobile, "Vim is off on touch devices");
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
  await page.goto("/");
  // A newcomer lands on the landing page and starts a note from it.
  await page.getByRole("link", { name: "Start a note (no sign-up)", exact: true }).first().click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("Kept line.");
  const mode = page.getByRole("status", { name: "Vim mode", exact: true });
  await expect(mode).toHaveText("Insert");
  await waitForStoredContent(page, new URL(page.url()).pathname.slice(1), "Kept line.");
  await page.reload();
  await expect(editor(page)).toHaveText("Kept line.");
  await expect(mode).toHaveText("Normal");
});
