import { expect, test } from "@playwright/test";
import { capture } from "./notes-helpers";

test("the agents page explains connecting an agent without signing in", async ({ page }, testInfo) => {
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1, name: "Work on a note with your coding agent" })).toBeVisible();
  for (const heading of ["Which agents can connect", "What the access file holds", "Remove an agent’s access", "Limits"]) {
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
  }
  await expect(page.getByText("200,000 characters")).toBeVisible();
  await expect(page.getByRole("link", { name: "Agent access page" })).toHaveAttribute("href", "/agent-access");
  await capture(page, testInfo, "agents-page");
});

test("Agent access links to the agents page", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
  await page.goto("/new");
  await page.getByRole("button", { name: "Agent access" }).click();
  const link = page.getByRole("dialog", { name: "Agent access" }).getByRole("link", { name: "How this works" });
  await expect(link).toHaveAttribute("href", "/agents");
  await expect(link).toHaveAttribute("target", "_blank");
});
