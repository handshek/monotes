import { expect, test } from "@playwright/test";
import { capture, editor } from "./notes-helpers";

test("a newcomer's first words land in the note after the welcome dialog closes", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new note", exact: true }).click();
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Okay", exact: true }).click();
  await expect(welcome).toBeHidden();

  await page.keyboard.type("Hello world.", { delay: 30 });

  await capture(page, testInfo, "newcomer-typed");
  await expect(editor(page)).toHaveText("Hello world.");
});
