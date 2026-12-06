import { expect, test } from "@playwright/test";
import { createNote, openSidebar } from "./notes-helpers";

test("sign-in page links to the terms and privacy policy", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("link", { name: "Terms of service", exact: true }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page).toHaveTitle("Terms of service · Monotes");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of service");

  await page.goto("/signin");
  await page.getByRole("link", { name: "Privacy policy", exact: true }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page).toHaveTitle("Privacy policy · Monotes");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
});

test("the notes sidebar links to the policies without signing in", async ({ page, isMobile }) => {
  await createNote(page);
  await openSidebar(page, isMobile);
  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacy", exact: true }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
  await page.getByRole("contentinfo").getByRole("link", { name: "Terms", exact: true }).click();
  await expect(page).toHaveURL(/\/terms$/);
});

test("policy pages render on the server without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const [path, heading] of [
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of service"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  }
  await context.close();
});
