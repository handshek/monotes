import { expect, test } from "@playwright/test";
import { editor } from "./notes-helpers";

test("an address that isn't a note offers a way back to the notes", async ({ page }) => {
  const response = await page.goto("/not-a-note");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Go to notes" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("a note missing from this device offers a new note", async ({ page }) => {
  await page.goto("/AAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "Note not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.getByRole("link", { name: "New note" }).click();
  await expect(page).toHaveURL(/\/[0-9A-Za-z]{10}$/);
  await expect(editor(page)).toBeVisible();
});
