import { expect, test } from "@playwright/test";
import { editor, markReturning } from "./notes-helpers";

const promise = "The Vim notepad your coding agent can edit while you type.";

test("a first visit to / shows the landing page, and the note list once a note exists", async ({ page }) => {
  const response = await page.goto("/");
  // Server-rendered, so the promise is in the HTML before any script runs.
  expect(await response?.text()).toContain(promise);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(promise);
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "Start a note (no sign-up)", exact: true }).first().click();
  await expect(page).toHaveURL(/\/[0-9A-Za-z]{10}$/);
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Start writing", exact: true }).click();
  await expect(editor(page)).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("region", { name: "Your Notes", exact: true }).getByRole("link")).toHaveCount(1);
  await page.getByRole("link", { name: "About Monotes", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(promise);
});

test("a returning browser sees its notes at /, not the landing page", async ({ page, context, baseURL }) => {
  await markReturning(context, baseURL);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Create new note", exact: true })).toBeVisible();
  await expect(page.getByText(promise)).toHaveCount(0);
});

test("notes stored before the returning cookie existed bring the list back", async ({ page, context }) => {
  await page.goto("/new");
  await expect(page).toHaveURL(/\/[0-9A-Za-z]{10}$/);
  await context.clearCookies();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Create new note", exact: true })).toBeVisible();
});

test("the demo and the footer links point at real paths", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See an agent edit live", exact: true }).click();
  await expect(page).toHaveURL(/#demo$/);
  const video = page.locator("#demo video");
  await expect(video).toHaveAttribute("poster", "/demo/agent-edit-demo-poster.jpg");
  for (const path of ["/demo/agent-edit-demo.mp4", "/demo/agent-edit-demo-poster.jpg"]) {
    expect((await request.get(path)).status()).toBe(200);
  }
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
});
